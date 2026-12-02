"""Read the manifest-bound, scope-specific OrcaCast research companion."""
from hashlib import sha256
from io import BytesIO
import json

import numpy as np
import pandas as pd

DIRECTORIES = ('research-grid-periods-20261119','research-projections-20261119','research-comparison-20261119')
CATALOG = 'catalog.json'
KEYS = ['scope','region','forecast_origin','valid_start','valid_end']
PERIODS = ('weekly','monthly','yearly')
BASE_METRICS = ['expected_rate','seasonal_index','interval_width','support']
SCOPES = {'A3-recency': (PERIODS, ('weekly',)), 'A7': ((), ('weekly',)),
          'cell-only': ((), ('weekly',)), 'A8': (PERIODS, ()), 'A9': (PERIODS, ())}
HURDLE = {'A7','cell-only'}
DISTRIBUTIONS = 'research-distributions-20261119'


def descriptor(root, run, base_digest):
    for name in DIRECTORIES:
        directory = root/name
        path = directory/CATALOG
        if not path.is_file():
            continue
        if path.is_symlink() or directory.is_symlink():
            raise ValueError('Unsafe seasonal research catalog')
        data = json.loads(path.read_bytes())
        entry = data['channels'].get(run)
        if entry and entry['base_sha256']==base_digest:
            break
    else:
        return None
    schema = data['schema']
    if schema not in ('orcacast.seasonal_research.v1','orcacast.seasonal_research.v2','orcacast.seasonal_research.v3') or data['status']!='complete':
        raise ValueError('Invalid seasonal research catalog')
    channel = entry['channel']
    if channel not in ('all_reports','known_srkw','known_transient') or entry['file']!=f'{channel}.parquet':
        raise ValueError('Invalid seasonal research file')
    projected = schema!='orcacast.seasonal_research.v1'
    if projected and entry.get('matched_file')!=f'{channel}-matched.parquet':
        raise ValueError('Invalid seasonal research archive match file')
    origins = data['origins']
    expected = ['2024-01-01','2025-01-01'] + (['2026-01-01','2027-01-01'] if projected else [])
    if origins!=expected or {m['id'] for m in data['models']}!=SCOPES.keys() or len(data['models'])!=len(SCOPES):
        raise ValueError('Invalid seasonal research inventory')
    models = []
    for m in data['models']:
        model = m['id']
        study, grid = SCOPES[model]
        if grid and schema=='orcacast.seasonal_research.v3':
            grid = PERIODS
        if (tuple(m['study']),tuple(m['regional']))!=(study,grid) or bool(m.get('hurdle'))!=(model in HURDLE):
            raise ValueError('Invalid seasonal research capabilities')
        models.append(dict(id=model,name=m['name'],metrics=BASE_METRICS+(
            ['positive_week_probability','conditional_positive_count'] if model in HURDLE else []),
            availability=dict(study=m['study'],regional=m['regional'],origins=origins)))
    return directory/entry['file'],entry,models


def signature(research, stamp):
    if research is None:
        return None
    path,entry,_ = research
    matched = ((entry['matched_sha256'],stamp(path.parent/entry['matched_file']))
               if 'matched_file' in entry else None)
    return (entry['sha256'],stamp(path.parent/CATALOG),stamp(path),matched)


def distribution_descriptor(root, run, research):
    if research is None:
        return None
    catalog = root/DISTRIBUTIONS/CATALOG
    if not catalog.is_file():
        return None
    if catalog.is_symlink() or catalog.parent.is_symlink():
        raise ValueError('Unsafe research distribution catalog')
    data = json.loads(catalog.read_bytes())
    forecast,entry,_ = research
    artifact = data['channels'].get(run)
    if not artifact or data['forecast_catalog_sha256']!=sha256((forecast.parent/CATALOG).read_bytes()).hexdigest() or artifact['forecast_sha256']!=entry['sha256']:
        return None
    if (data['schema']!='orcacast.seasonal_research_distributions.v1' or data['status']!='complete'
        or artifact['file']!=entry['file']):
        raise ValueError('Invalid research distribution catalog')
    return catalog.parent/artifact['file'],artifact['sha256']


def artifact(path, digest):
    if path.is_symlink():
        raise ValueError('Unsafe seasonal research artifact')
    blob = path.read_bytes()
    if sha256(blob).hexdigest()!=digest:
        raise ValueError('Seasonal research checksum mismatch')
    return pd.read_parquet(BytesIO(blob))


def read(research, weekly, periods):
    path,entry,models = research
    rows = artifact(path,entry['sha256'])
    rows['forecast_origin'] = pd.to_datetime(rows.year.astype(str)+'-01-01')
    if not rows.channel.eq(entry['channel']).all() or rows.duplicated(['model_id','granularity',*KEYS]).any():
        raise ValueError('Invalid research identity')
    values = ['expected_count','lower_count','upper_count','observed_count']
    required = rows[['expected_count','lower_count','upper_count']]
    if not np.isfinite(required).all().all() or required.lt(0).any().any() or not rows.lower_count.le(rows.upper_count).all():
        raise ValueError('Invalid research forecast values')
    if not rows[['lower_count','upper_count']].mod(1).eq(0).all().all() or not rows.observed_count.dropna().mod(1).eq(0).all():
        raise ValueError('Invalid research count bounds or observations')
    scored_weeks = rows.granularity.eq('weekly') & rows.observed_count.notna()
    scores = rows.loc[scored_weeks,'negative_log_score']
    if not np.isfinite(scores).all() or scores.lt(0).any() or rows.loc[~scored_weeks,'negative_log_score'].notna().any():
        raise ValueError('Invalid research weekly log score')
    hurdle = rows.model_id.isin(HURDLE) & rows.granularity.eq('weekly')
    if (not rows.loc[hurdle,'positive_week_probability'].between(0,1).all()
        or not rows.loc[hurdle,'conditional_positive_count'].ge(1).all()
        or not np.allclose(rows.loc[hurdle,'expected_count'],rows.loc[hurdle,'positive_week_probability']*rows.loc[hurdle,'conditional_positive_count'])
        or rows.loc[~hurdle,['positive_week_probability','conditional_positive_count']].notna().any().any()):
        raise ValueError('Invalid research hurdle forecast')

    templates = {'weekly':weekly,'monthly':periods[periods.granularity.eq('monthly')],
                 'yearly':periods[periods.granularity.eq('yearly')]}
    results = {}
    for grain,template in templates.items():
        template = template[template.model_id.eq('A5')].set_index(KEYS)
        aligned = []
        for model in models:
            availability = model['availability']
            for scope in ('study','regional'):
                if grain not in availability[scope]:
                    continue
                expected = template[(template.index.get_level_values('scope')==scope)&
                                    template.index.get_level_values('forecast_origin').isin(pd.to_datetime(availability['origins']))]
                actual = rows[rows.model_id.eq(model['id'])&rows.scope.eq(scope)&rows.granularity.eq(grain)].set_index(KEYS)
                expected,actual = expected.sort_index(),actual.sort_index()
                if expected.empty or not expected.index.equals(actual.index) or not np.array_equal(expected.observed_count,actual.observed_count,equal_nan=True):
                    raise ValueError('Research rows differ from base forecast support or archive')
                aligned.append(expected.assign(**{c:actual[c] for c in [
                    'model_id',*values,'negative_log_score','positive_week_probability','conditional_positive_count'
                ]}).reset_index())
        result = pd.concat(aligned,ignore_index=True)
        for kind in ('expected','lower','upper'):
            result[kind+'_rate'] = result[kind+'_count']/result.calendar_days
        if grain!='weekly':
            # The companion reports its numerical checks separately from the base A5 rows.
            result['probability_mass_error'] = np.nan
            result.loc[result.model_id.eq('A8'),'aggregation_method'] = 'mixture_over_annual_timing_shifts'
        results[grain] = result.assign(granularity=grain)
    if len(rows)!=sum(map(len,results.values())):
        raise ValueError('Unexpected research rows')
    native = results['weekly']
    keys = ['model_id','scope','region','forecast_origin']
    totals = native.groupby(keys)[['expected_count','calendar_days']].sum()
    for table in results.values():
        count = table.join(totals,on=keys,rsuffix='_annual')
        table['seasonal_index'] = table.expected_rate/(count.expected_count_annual/count.calendar_days_annual).replace(0,np.nan)
        table['interval_type'] = 'retained_research_central_predictive_90'
    for grain in ('monthly','yearly'):
        aggregate = results[grain].groupby(keys).expected_count.sum()
        if not np.allclose(aggregate,totals.loc[aggregate.index,'expected_count'],rtol=1e-9):
            raise ValueError('Research period totals differ from weekly forecasts')

    def metrics(frame):
        return frame.assign(covered=frame.observed_count.between(frame.lower_count,frame.upper_count),
                            error=(frame.expected_count-frame.observed_count).abs(),
                            width=frame.upper_count-frame.lower_count,
                            brier=(frame.positive_week_probability-frame.observed_count.gt(0))**2)
    grouping = ['model_id','forecast_origin','scope']
    scores = metrics(native[native.observed_count.notna()]).groupby(grouping,as_index=False).agg(mean_nll=('negative_log_score','mean'),
        mae=('error','mean'),interval_coverage=('covered','mean'),mean_interval_width=('width','mean'),hurdle_brier=('brier','mean'))
    aggregate = pd.concat([results['monthly'],results['yearly']],ignore_index=True)
    period_scores = metrics(aggregate[aggregate.observed_count.notna()]).groupby(grouping+['granularity'],as_index=False).agg(
        periods=('error','size'),coverage=('covered','mean'),count_mae=('error','mean'))
    matched = artifact(path.parent/entry['matched_file'],entry['matched_sha256']) if 'matched_file' in entry else None
    return native,aggregate,scores,period_scores,matched
