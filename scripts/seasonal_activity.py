"""Read-only consumer of OrcaCast seasonal_reporting.v1, without model imports."""
from collections import OrderedDict
from datetime import date, timedelta
from hashlib import sha256
from io import BytesIO
import json
import re
from pathlib import Path
from threading import RLock
from typing import Literal

import h3
import numpy as np
import pandas as pd
from fastapi import APIRouter, HTTPException
from seasonal_blend import (DISTRIBUTION_FILE, METHOD as BLEND_INTERVAL_METHOD, blend_interval_rows,
                            validate_distributions, validate_research_distributions)
from seasonal_diagnostics import (monthly_shape_errors, add_count_rmse, INTERVAL_COUNTS, SCORE_KEYS, observed_interval_coverage, positive_week_scores,
                                  research_calibration, study_peak_diagnostics, weekly_diagnostics,
                                  weighted_weekly, weighted_period_scores)
import seasonal_research
import seasonal_classical
import seasonal_generated
from seasonal_outlook import read_whole_area

SCHEMA = 'orcacast.seasonal_reporting.v1'
ECOTYPE_SCHEMA = 'orcacast.seasonal_reporting.v2'
CHANNEL_SCHEMAS = {'all_reports': SCHEMA, 'known_srkw': ECOTYPE_SCHEMA, 'known_transient': ECOTYPE_SCHEMA}
METRICS = {'expected_rate', 'seasonal_index', 'interval_width', 'support',
           'positive_week_probability', 'conditional_positive_count'}
BLEND_METRICS = {'expected_rate', 'seasonal_index', 'positive_week_probability'}
REQUIRED = {'catalog.json', 'predictions.parquet', 'support.geojson', 'metrics.csv'}


def stamp(path):
    s = path.stat()
    return (s.st_mtime_ns, s.st_size)


def records(frame):
    # Preserve IEEE-754 source values: DataFrame.to_json defaults to decimal rounding.
    result=frame.astype(object).where(pd.notna(frame), None).to_dict(orient='records')
    for row in result:
        for key,value in row.items():
            if isinstance(value,pd.Timestamp): row[key]=value.isoformat()
            elif isinstance(value,np.generic): row[key]=value.item()
    return result


def map_weights(blend):
    """Normalize relative weights without overflowing when the inputs are large."""
    weights = {}
    for item in blend.split(','):
        model, delimiter, weight = item.partition(':')
        if not delimiter or not model or model in weights:
            raise ValueError('Use one weight per model, in the form A0:1,A5:3')
        weights[model] = float(weight)
    if len(weights) < 2 or any(not np.isfinite(w) or w < 0 for w in weights.values()):
        raise ValueError('A weighted map needs at least two models with finite, nonnegative weights')
    largest = max(weights.values())
    if largest == 0:
        raise ValueError('At least one model weight must be positive')
    scaled = {model: weight / largest for model, weight in weights.items()}
    total = sum(scaled.values())
    return {model: weight / total for model, weight in scaled.items()}


PERIOD_METHOD = 'central_predictive_independent_weeks_uniform_day_allocation'
AGGREGATE_METRICS = {'expected_rate', 'seasonal_index', 'support'}


def summarize_periods(table, granularity='weekly'):
    """Day-weighted display fallback; never reconstruct quantiles from endpoints."""
    if granularity not in {'weekly','monthly','yearly'}: raise ValueError('Unknown granularity')
    if granularity=='weekly': return table
    keys=['model_id','forecast_origin','scope','region']
    output=[]
    for origin, part in table.groupby('forecast_origin',sort=False):
        year=pd.Timestamp(origin).year
        start,stop=pd.Timestamp(year,1,1),pd.Timestamp(year+1,1,1)
        groups=part.sort_values('valid_start').groupby(keys,sort=True)
        base=groups.first()
        totals=groups[['expected_count','calendar_days']].sum()
        if not groups.valid_start.min().eq(start).all() or not groups.valid_end.max().eq(stop).all() or not totals.calendar_days.eq((stop-start).days).all():
            raise ValueError('Period summaries require a complete forecast year')
        annual_rate=totals.expected_count/totals.calendar_days
        observations=groups.observed_count.sum().where(groups.observed_count.count().eq(groups.size()))
        edges=pd.date_range(start,stop,freq='MS' if granularity=='monthly' else 'YS')
        for left,right in zip(edges[:-1],edges[1:]):
            overlaps=(part.valid_end.clip(upper=right)-part.valid_start.clip(lower=left)).dt.days.clip(lower=0)
            days=(right-left).days
            weighted=part[keys].copy()
            weighted['count']=part.expected_rate*overlaps
            weighted['days']=overlaps
            sums=weighted.groupby(keys).sum().reindex(base.index)
            if not sums.days.eq(days).all(): raise ValueError('Period summary has missing or overlapping days')
            rows=base.copy()
            count=totals.expected_count if granularity=='yearly' else sums['count']
            rows['valid_start'],rows['valid_end'],rows['calendar_days']=left,right,days
            rows['expected_count'],rows['expected_rate']=count,count/days
            rows['seasonal_index']=rows.expected_rate/annual_rate.replace(0,np.nan)
            rows['observed_count']=observations if granularity=='yearly' else np.nan
            for field in ['lower_count','upper_count','lower_rate','upper_rate','interval_coverage','positive_week_probability','conditional_positive_count']:
                rows[field]=np.nan
            rows['interval_type']='unavailable_without_joint_period_distribution'
            rows['granularity']=granularity
            rows['aggregation_method']='day_weighted_weekly_rate_approximation' if granularity=='monthly' else 'complete_year_expected_count_sum'
            output.append(rows.reset_index())
    return pd.concat(output,ignore_index=True)


def validate_periods(periods, weekly, catalog, run):
    contract=catalog.get('period_intervals')
    if not contract or contract.get('schema')!='orcacast.seasonal_periods.v1' or contract.get('method')!=PERIOD_METHOD or contract.get('file')!='period-predictions.parquet' or contract.get('granularities')!=['monthly','yearly']:
        raise ValueError('Unsupported period interval contract')
    expected=pd.concat([summarize_periods(weekly,g) for g in ['monthly','yearly']],ignore_index=True)
    key=['model_id','forecast_origin','scope','region','granularity','valid_start']
    if (set(expected.columns)|{'probability_mass_error'})-set(periods) or len(periods)!=len(expected) or periods[key].isna().any().any() or periods.duplicated(key).any():
        raise ValueError('Invalid period forecast inventory')
    if not periods.aggregation_method.eq('independent_week_count_convolution_uniform_day_allocation').all(): raise ValueError('Unknown period aggregation')
    if not periods.run_id.eq(run).all() or not periods.interval_type.eq(PERIOD_METHOD).all() or not periods.interval_coverage.eq(.9).all():
        raise ValueError('Invalid period interval identity')
    a=periods.set_index(key).sort_index();b=expected.set_index(key).sort_index()
    if not a.index.equals(b.index): raise ValueError('Period support differs from weekly forecasts')
    for field in ['expected_count','expected_rate','seasonal_index']:
        if not np.allclose(a[field],b[field],rtol=1e-9,atol=1e-10,equal_nan=True): raise ValueError('Period mean differs from weekly forecast')
    for field in ['valid_end','calendar_days','training_cutoff','channel','prediction_kind','support_group_days','history_years','coverage_status','support_status']:
        if not a[field].equals(b[field]): raise ValueError('Period provenance/support differs')
    for field in ['lower_count','upper_count','lower_rate','upper_rate','probability_mass_error']:
        if not np.isfinite(periods[field]).all() or (periods[field]<0).any(): raise ValueError('Invalid period bounds')
    if (periods.probability_mass_error>1e-8).any() or (periods.lower_count>periods.upper_count).any(): raise ValueError('Invalid period quantile/mass')
    for kind in ['lower','upper']:
        if not np.allclose(periods[kind+'_count']/periods.calendar_days,periods[kind+'_rate']) or not (periods[kind+'_count']%1==0).all():
            raise ValueError('Period interval count/rate mismatch')
    if periods[['positive_week_probability','conditional_positive_count']].notna().any().any(): raise ValueError('Unsupported aggregate hurdle output')
    observed=periods.observed_count.dropna()
    if not np.isfinite(observed).all() or (observed<0).any() or (observed%1!=0).any(): raise ValueError('Invalid period outcomes')
    if periods.loc[periods.prediction_kind.eq('research_projection'),'observed_count'].notna().any(): raise ValueError('Future period outcomes present')
    groups = ['model_id', 'forecast_origin', 'scope', 'region']
    annual_observed = periods.loc[periods.granularity.eq('yearly')].set_index(groups).observed_count.dropna()
    monthly = periods.loc[periods.granularity.eq('monthly')].groupby(groups, observed=True).observed_count
    # The inventory above requires twelve distinct months for every complete year.
    if not monthly.sum(min_count=12).reindex(annual_observed.index).eq(annual_observed).all():
        raise ValueError('Period observed totals disagree')
    annual=a[a.index.get_level_values('granularity')=='yearly'].observed_count
    expected_annual=b[b.index.get_level_values('granularity')=='yearly'].observed_count
    if not np.allclose(annual,expected_annual,equal_nan=True): raise ValueError('Annual outcomes differ from weekly archive')



ARCHIVE_FILE = 'archive-observations.parquet'
ARCHIVE_SCHEMA = 'orcacast.seasonal_archive_observations.v1'
ARCHIVE_KEY = ['forecast_origin', 'scope', 'region', 'granularity', 'valid_start']


def validate_archive(archive, weekly, periods, contract):
    origin = pd.Timestamp(date.fromisoformat(contract['origin']))
    end = pd.Timestamp(date.fromisoformat(contract['through'])) + pd.Timedelta(days=1)
    if origin != pd.Timestamp(origin.year, 1, 1) or not origin < end < pd.Timestamp(origin.year+1, 1, 1):
        raise ValueError('Invalid archive cutoff')
    keys = ARCHIVE_KEY
    fields = ['archive_valid_end', 'archive_calendar_days', 'archive_observed_count']
    if periods is None or set(keys+fields) != set(archive) or archive.isna().any().any() or archive.duplicated(keys).any():
        raise ValueError('Invalid archive observation inventory')
    support = pd.concat([weekly.assign(granularity='weekly'), periods], ignore_index=True)
    support = support.loc[
        support.forecast_origin.eq(origin) & support.valid_start.lt(end),
        keys + ['valid_end', 'prediction_kind'],
    ].drop_duplicates()
    if set(support.granularity) != {'weekly', 'monthly', 'yearly'} or not support.prediction_kind.eq('research_projection').all():
        raise ValueError('Archive overlay requires projection support')
    expected = support.set_index(keys).sort_index()
    actual = archive.set_index(keys).sort_index()
    if not actual.index.equals(expected.index):
        raise ValueError('Archive overlay differs from forecast support')
    bounded = expected.valid_end.clip(upper=end)
    durations = (bounded-bounded.index.get_level_values('valid_start')).dt.days
    if not actual.archive_valid_end.eq(bounded).all() or not actual.archive_calendar_days.eq(durations).all():
        raise ValueError('Invalid archive date support')
    counts = actual.archive_observed_count
    if not np.isfinite(counts).all() or (counts<0).any() or (counts%1!=0).any():
        raise ValueError('Invalid archive counts')
    totals = archive.groupby(['scope','region','granularity']).archive_observed_count.sum().unstack()
    if not totals.weekly.eq(totals.monthly).all() or not totals.weekly.eq(totals.yearly).all():
        raise ValueError('Archive totals disagree across granularities')


MATCHED_FILE = 'archive-matched-forecasts.parquet'
MATCHED_SCHEMA = 'orcacast.seasonal_archive_matched_forecasts.v1'
MATCHED_KEY = ARCHIVE_KEY + ['model_id']
MATCHED_FIELDS = ['valid_end','calendar_days','expected_count','expected_rate','lower_count',
                  'lower_rate','upper_count','upper_rate','seasonal_index','probability_mass_error']


def validate_matched(matched, weekly, periods, archive):
    if set(matched) != set(MATCHED_KEY+MATCHED_FIELDS) or matched[MATCHED_KEY].isna().any().any() or matched.duplicated(MATCHED_KEY).any():
        raise ValueError('Invalid matched forecast inventory')
    support = periods.merge(archive, on=ARCHIVE_KEY, how='inner', validate='many_to_one')
    support = support[support.archive_valid_end.lt(support.valid_end)]
    expected = support.set_index(MATCHED_KEY).sort_index()
    actual = matched.set_index(MATCHED_KEY).sort_index()
    if not len(actual) or not actual.index.equals(expected.index):
        raise ValueError('Matched forecast coverage differs from the partial archive windows')
    if not actual.valid_end.eq(expected.archive_valid_end).all() or not actual.calendar_days.eq(expected.archive_calendar_days).all():
        raise ValueError('Matched forecast dates differ from archive support')
    finite = actual.drop(columns=['valid_end','seasonal_index'])
    if not np.isfinite(finite).all().all() or (finite<0).any().any() or (actual.probability_mass_error>1e-8).any():
        raise ValueError('Invalid matched forecast values')
    if (actual.lower_count>actual.upper_count).any() or (actual[['lower_count','upper_count']]%1!=0).any().any():
        raise ValueError('Invalid matched forecast bounds')
    for kind in ('expected','lower','upper'):
        if not np.allclose(actual[kind+'_count']/actual.calendar_days, actual[kind+'_rate']):
            raise ValueError('Matched count/rate mismatch')
    keys = ['model_id','forecast_origin','region','scope']
    for (origin,left,right), window in matched.groupby(['forecast_origin','valid_start','valid_end']):
        native = weekly[weekly.forecast_origin.eq(origin)]
        overlap = (native.valid_end.clip(upper=right)-native.valid_start.clip(lower=left)).dt.days.clip(lower=0)
        weighted = native.assign(matched_count=native.expected_rate*overlap).groupby(keys).matched_count.sum()
        expected_counts = weighted.reindex(window.set_index(keys).index)
        if not np.allclose(window.expected_count, expected_counts):
            raise ValueError('Matched forecasts disagree with the native weekly means')

ForecastWindow = Literal['archive', 'full']


def temporal_rows(data, table, granularity, window='archive'):
    if granularity not in {'weekly','monthly','yearly'}: raise ValueError('Unknown granularity')
    if granularity=='weekly' or data.get('periods') is None:
        return summarize_periods(table,granularity)
    p=data['periods']
    rows = p[p.granularity.eq(granularity)&p.model_id.isin(table.model_id.unique())&p.forecast_origin.isin(table.forecast_origin.unique())&p.region.isin(table.region.unique())&p.scope.isin(table.scope.unique())].copy()
    matched = data.get('matched')
    if matched is None or window == 'full':
        return rows
    contract = data['catalog']['archive_observations']
    origin, through = pd.Timestamp(contract['origin']), pd.Timestamp(contract['through'])
    rows = rows.loc[~(rows.forecast_origin.eq(origin) & rows.valid_start.gt(through))]
    rows = rows.merge(matched, on=MATCHED_KEY, how='left', suffixes=('', '_matched'), validate='one_to_one')
    overlay = rows.valid_end_matched.notna()
    rows['archive_matched'] = overlay
    for field in MATCHED_FIELDS:
        rows[field] = rows[field].where(~overlay, rows.pop(field+'_matched'))
    return rows


class SeasonalStore:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.cache = OrderedDict()
        self.lock = RLock()

    def directory(self, run):
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,95}', run):
            raise KeyError('Unknown seasonal run')
        path = self.root / run
        if path.is_symlink() or path.resolve().parent != self.root or not (path/'manifest.json').is_file():
            raise KeyError('Unknown seasonal run')
        return path

    def catalog(self):
        runs, unavailable = [], []
        if not self.root.exists():
            return dict(runs=[], unavailable=[])
        for directory in sorted(self.root.iterdir())[:100]:
            if directory.name.startswith('rolling-origin-') or not directory.is_dir() or not (directory/'manifest.json').exists():
                continue
            try:
                runs.append(self.metadata(directory.name))
            except (ValueError, KeyError, OSError) as error:
                unavailable.append(dict(run=directory.name, reason=str(error)))
        return dict(runs=runs, unavailable=unavailable)

    def metadata(self, run):
        """Small catalog/geometry read only; prediction validation waits for selection."""
        directory=self.directory(run); mp=directory/'manifest.json'
        if mp.is_symlink(): raise ValueError('Symlink manifest rejected')
        before=stamp(mp); raw=mp.read_bytes(); manifest=json.loads(raw)
        if manifest.get('schema') not in CHANNEL_SCHEMAS.values() or manifest.get('status')!='complete' or manifest.get('run_id')!=run:
            raise ValueError('Incomplete or unsupported seasonal product')
        entries=manifest['artifacts']; names=[x['name'] for x in entries]
        if len(names)!=len(set(names)) or not REQUIRED.issubset(names): raise ValueError('Incomplete artifact inventory')
        for name in names:
            if Path(name).name!=name or name in ('.','..') or (directory/name).is_symlink(): raise ValueError('Unsafe seasonal artifact path')
        contents={}
        for name in ['catalog.json','support.geojson']:
            path=directory/name; signature=stamp(path); blob=path.read_bytes()
            if sha256(blob).hexdigest()!=next(x['sha256'] for x in entries if x['name']==name) or stamp(path)!=signature:
                raise ValueError('Catalog checksum mismatch')
            contents[name]=json.loads(blob)
        c=contents['catalog.json']
        if c.get('period_intervals') and 'period-predictions.parquet' not in names: raise ValueError('Missing period interval artifact')
        if 'archive_observations' in c:
            overlay=c['archive_observations']
            if not isinstance(overlay,dict) or overlay.get('schema')!=ARCHIVE_SCHEMA or overlay.get('file')!=ARCHIVE_FILE or ARCHIVE_FILE not in names:
                raise ValueError('Unsupported archive observation contract')
        if 'archive_matched_forecasts' in c:
            contract = c['archive_matched_forecasts']
            if not isinstance(contract,dict) or contract != {'schema': MATCHED_SCHEMA, 'file': MATCHED_FILE} or MATCHED_FILE not in names or 'archive_observations' not in c:
                raise ValueError('Unsupported archive-matched forecast contract')
        if c.get('schema')!=manifest['schema'] or CHANNEL_SCHEMAS.get(c.get('channel'))!=manifest['schema'] or c.get('run_id')!=run:
            raise ValueError('Unsupported catalog schema or channel')
        origins=[]
        projections={c['projection_origin']:c['projection_training_cutoff']}
        for item in c.get('additional_projections',[]):
            if item['origin'] in projections or item['origin'] in c['backtest_origins']: raise ValueError('Duplicate origin')
            projections[item['origin']]=item['training_cutoff']
        for value in sorted(c['backtest_origins']+list(projections)):
            start=date.fromisoformat(value); stop=date(start.year+1,1,1)
            if start!=date(start.year,1,1): raise ValueError('Unsupported origin calendar')
            weeks=[]; day=start
            while day<stop: weeks.append(day.isoformat()); day+=timedelta(days=7)
            projection=value in projections
            origins.append(dict(date=value,kind='research_projection' if projection else 'retrospective_backtest',
                trainingCutoff=projections[value] if projection else value,weeks=weeks))
        if stamp(mp)!=before: raise ValueError('Catalog changed during read')
        research = seasonal_research.descriptor(self.root, run, sha256(raw).hexdigest())
        if research:
            weighted = seasonal_research.distribution_descriptor(self.root,run,research) is not None
            c['models'] = [*c['models'], *(dict(model,weighted_intervals=weighted) for model in research[2])]
        classical = seasonal_classical.descriptor(self.root,run,sha256(raw).hexdigest())
        if classical:
            c['models'].extend(classical[2])
        regions=sorted(f['properties']['region'] for f in contents['support.geojson']['features'])
        if not regions or any(not h3.is_valid_cell(x) or h3.get_resolution(x)!=4 for x in regions): raise ValueError('Invalid region inventory')
        default_region=min(regions,key=lambda x:(h3.cell_to_latlng(x)[0]-48.7)**2+(h3.cell_to_latlng(x)[1]+123.5)**2)
        return {**c,'origins':origins,'regions':regions,'defaultRegion':default_region,
                'manifestSha256':sha256(raw).hexdigest(),
                'predictionSha256':next(x['sha256'] for x in entries if x['name']=='predictions.parquet')}

    def load(self, run):
        with self.lock:
            directory = self.directory(run)
            mp = directory/'manifest.json'
            if mp.is_symlink(): raise ValueError('Symlink manifest rejected')
            ms = stamp(mp)
            raw = mp.read_bytes()
            manifest = json.loads(raw)
            if manifest.get('schema') not in CHANNEL_SCHEMAS.values() or manifest.get('status') != 'complete' or manifest.get('run_id') != run:
                raise ValueError('Incomplete or unsupported seasonal product')
            entries = manifest.get('artifacts', [])
            names = [x['name'] for x in entries]
            if len(names) != len(set(names)) or not REQUIRED.issubset(names):
                raise ValueError('Incomplete or duplicate artifact inventory')
            for name in names:
                if Path(name).name != name or name in ('.','..') or (directory/name).is_symlink():
                    raise ValueError('Unsafe seasonal artifact path')
            research = seasonal_research.descriptor(self.root, run, sha256(raw).hexdigest())
            research_signature = seasonal_research.signature(research, stamp)
            research_distributions = seasonal_research.distribution_descriptor(self.root,run,research)
            distribution_signature = ((*research_distributions,stamp(research_distributions[0]))
                                      if research_distributions else None)
            classical = seasonal_classical.descriptor(self.root,run,sha256(raw).hexdigest())
            classical_signature = (classical[1],stamp(classical[0]),stamp(classical[0].parent/'catalog.json')) if classical else None
            signature = (ms, tuple((name, stamp(directory/name)) for name in names), research_signature, distribution_signature, classical_signature)
            if run in self.cache and self.cache[run][0] == signature:
                self.cache.move_to_end(run)
                return self.cache[run][1]
            self.cache.pop(run, None)
            for item in entries:
                if sha256((directory/item['name']).read_bytes()).hexdigest() != item['sha256']:
                    raise ValueError('Seasonal artifact checksum mismatch')
            catalog = json.loads((directory/'catalog.json').read_text())
            geometry = json.loads((directory/'support.geojson').read_text())
            table = pd.read_parquet(directory/'predictions.parquet')
            metrics = pd.read_csv(directory/'metrics.csv')
            self.validate(table, catalog, geometry, run)
            periods=None
            period_metrics=pd.DataFrame()
            if catalog.get('period_intervals'):
                if 'period-predictions.parquet' not in names: raise ValueError('Missing period interval artifact')
                periods=pd.read_parquet(directory/'period-predictions.parquet')
                validate_periods(periods,table,catalog,run)
                if 'period-metrics.csv' not in names: raise ValueError('Missing period diagnostics')
                period_metrics=pd.read_csv(directory/'period-metrics.csv')
                if set(['model_id','forecast_origin','scope','granularity','periods','coverage','count_mae'])-set(period_metrics): raise ValueError('Invalid period diagnostic schema')
                if not period_metrics.coverage.between(0,1).all() or not np.isfinite(period_metrics[['periods','count_mae']]).all().all(): raise ValueError('Invalid period diagnostics')
            if signature[:2] != (stamp(mp), tuple((name, stamp(directory/name)) for name in names)):
                raise ValueError('Seasonal source changed during read; retry')
            origins = []
            for origin, part in table.groupby('forecast_origin', sort=True):
                if part.prediction_kind.nunique()!=1 or part.training_cutoff.nunique()!=1:
                    raise ValueError('Mixed origin semantics')
                origins.append(dict(date=origin.strftime('%Y-%m-%d'),kind=part.prediction_kind.iloc[0],
                    trainingCutoff=part.training_cutoff.iloc[0].strftime('%Y-%m-%d'),
                    weeks=sorted(part.valid_start.dt.strftime('%Y-%m-%d').unique().tolist())))
            metadata=self.metadata(run)
            if origins!=metadata['origins']: raise ValueError('Catalog origin/cutoff differs from predictions')
            catalog = {**catalog, 'origins':origins, 'regions':sorted(table.loc[table.scope.eq('regional'),'region'].unique()),
                       'manifestSha256':sha256(raw).hexdigest(), 'predictionSha256':next(x['sha256'] for x in entries if x['name']=='predictions.parquet')}
            archive=None
            if 'archive_observations' in catalog:
                archive=pd.read_parquet(directory/ARCHIVE_FILE)
                validate_archive(archive,table,periods,catalog['archive_observations'])
            matched=None
            if 'archive_matched_forecasts' in catalog:
                matched=pd.read_parquet(directory/MATCHED_FILE)
                validate_matched(matched,table,periods,archive)
            result = dict(matched=matched,catalog=catalog,table=table,geometry=geometry,metrics=metrics,periods=periods,period_metrics=period_metrics,archive=archive)
            if research:
                if periods is None:
                    raise ValueError('Research companion requires retained period forecasts')
                extra, extra_periods, extra_metrics, extra_period_metrics, extra_matched = seasonal_research.read(research,table,periods)
                grid_periods = extra_periods[extra_periods.scope.eq('regional')]
                if not grid_periods.empty:
                    grid_weeks = extra[extra.scope.eq('regional')]
                    for grain, retained in grid_periods.groupby('granularity'):
                        key = ['model_id','forecast_origin','region','valid_start']
                        expected = summarize_periods(grid_weeks,grain).set_index(key).sort_index()
                        actual = retained.set_index(key).sort_index()
                        if not expected.index.equals(actual.index) or not np.allclose(expected.expected_count,actual.expected_count):
                            raise ValueError('Research grid period means differ from the native weekly forecasts')
                if extra_matched is not None:
                    if matched is None or archive is None:
                        raise ValueError('Research archive matches require a base archive contract')
                    validate_matched(extra_matched,extra,extra_periods,archive)
                    result['matched'] = pd.concat([matched,extra_matched],ignore_index=True)
                if research_signature != seasonal_research.signature(research, stamp):
                    raise ValueError('Research companion changed during read; retry')
                result.update(
                    catalog={**catalog,'models':metadata['models']},
                    table=pd.concat([table,extra],ignore_index=True),
                    periods=pd.concat([periods,extra_periods],ignore_index=True),
                    metrics=pd.concat([metrics,extra_metrics],ignore_index=True),
                    period_metrics=pd.concat([period_metrics,extra_period_metrics],ignore_index=True),
                    base_table=table,
                    research_table=extra,
                    research_distributions=research_distributions,
                )
            if classical:
                seasonal_classical.integrate(result,classical)
                result['classical_path'] = classical[0]
                result['catalog'] = {**catalog,'models':metadata['models']}
            result['distribution_sha256'] = next((item['sha256'] for item in entries if item['name'] == DISTRIBUTION_FILE), None)
            self.cache[run] = (signature,result)
            while len(self.cache)>2: self.cache.popitem(last=False)
            return result

    @staticmethod
    def validate(t, c, geometry, run):
        key = ['run_id','model_id','forecast_origin','channel','scope','region','valid_start']
        numeric = ['expected_count','expected_rate','lower_count','upper_count','lower_rate','upper_rate','calendar_days',
                   'interval_coverage','support_group_days','history_years']
        required = key+numeric+['valid_end','training_cutoff','prediction_kind','observed_count','seasonal_index',
            'positive_week_probability','conditional_positive_count','coverage_status','support_status','interval_type']
        if set(required)-set(t) or t.empty or t[key].isna().any().any() or t.duplicated(key).any():
            raise ValueError('Invalid seasonal identity/schema')
        if c.get('schema') not in CHANNEL_SCHEMAS.values() or c.get('run_id')!=run or not t.run_id.eq(run).all():
            raise ValueError('Catalog/run identity mismatch')
        if CHANNEL_SCHEMAS.get(c.get('channel'))!=c['schema'] or not t.channel.eq(c['channel']).all():
            raise ValueError('Unsupported seasonal channel')
        if not t.scope.isin(['study','regional']).all() or not t.loc[t.scope.eq('study'),'region'].eq('study').all():
            raise ValueError('Invalid scope')
        regions = set(t.loc[t.scope.eq('regional'),'region'])
        if any(not h3.is_valid_cell(x) or h3.get_resolution(x)!=4 for x in regions):
            raise ValueError('Expected native R4 regions')
        features=geometry.get('features',[])
        if geometry.get('type')!='FeatureCollection' or len(features)!=len(regions) or {f['properties']['region'] for f in features}!=regions:
            raise ValueError('Geometry support differs')
        for f in features:
            cell=f['properties']['region']; boundary=h3.cell_to_boundary(cell)
            expected=[[[lon,lat] for lat,lon in (*boundary,boundary[0])]]
            if f['geometry'].get('type')!='Polygon' or not np.allclose(f['geometry']['coordinates'], expected):
                raise ValueError('Geometry does not match native H3')
        if set(t.model_id)!={x['id'] for x in c['models']}:
            raise ValueError('Model inventory differs')
        for col in ['forecast_origin','training_cutoff','valid_start','valid_end']:
            t[col]=pd.to_datetime(t[col],errors='raise')
            if t[col].isna().any() or t[col].dt.tz is not None or not t[col].eq(t[col].dt.normalize()).all():
                raise ValueError('Expected native date-only support')
        if not ((t.valid_end>t.valid_start)&(t.valid_start>=t.forecast_origin)&(t.training_cutoff<=t.forecast_origin)).all():
            raise ValueError('Invalid chronology')
        if not t.calendar_days.between(1,7).all() or not t.calendar_days.eq((t.valid_end-t.valid_start).dt.days).all():
            raise ValueError('Duration mismatch')
        if not np.isfinite(t[numeric].to_numpy(float)).all() or (t[numeric]<0).any().any():
            raise ValueError('Invalid forecast values')
        for count,rate in [('expected_count','expected_rate'),('lower_count','lower_rate'),('upper_count','upper_rate')]:
            if not np.allclose(t[count]/t.calendar_days,t[rate]): raise ValueError('Count/rate mismatch')
        if not t.lower_count.le(t.upper_count).all() or not t.interval_coverage.eq(.9).all():
            raise ValueError('Invalid predictive interval')
        if not t.prediction_kind.isin(['retrospective_backtest','research_projection']).all(): raise ValueError('Unknown prediction kind')
        if t.loc[t.prediction_kind.eq('research_projection'),'observed_count'].notna().any(): raise ValueError('Future observations forbidden')
        if not t.coverage_status.eq('source_availability_unverified').all(): raise ValueError('Coverage claim differs')
        for field in ['observed_count','seasonal_index','positive_week_probability','conditional_positive_count']:
            v=t[field].dropna()
            if not np.isfinite(v).all() or (v<0).any(): raise ValueError('Invalid optional values')
        h=t.model_id.eq('A5')
        if t.loc[h,['positive_week_probability','conditional_positive_count']].isna().any().any() or not t.positive_week_probability.dropna().between(0,1).all():
            raise ValueError('Invalid hurdle capability')
        if not t.loc[~h,['positive_week_probability','conditional_positive_count']].isna().all().all(): raise ValueError('Unsupported hurdle values')
        if not np.allclose(t.loc[h,'expected_count'], t.loc[h,'positive_week_probability']*t.loc[h,'conditional_positive_count']): raise ValueError('Hurdle identity differs')
        # Require complete matched annual support for comparison and index normalization.
        groups = ['model_id', 'forecast_origin', 'scope', 'region']
        ordered = t.sort_values([*groups, 'valid_start'])
        annual = ordered.groupby(groups, sort=False, observed=True)
        bounds = annual.agg(start=('valid_start', 'first'), end=('valid_end', 'last'))
        years = bounds.start.dt.to_period('Y')
        next_start = annual.valid_start.shift(-1)
        interior = next_start.notna()
        if (not bounds.start.eq(years.dt.start_time).all()
                or not bounds.end.eq((years + 1).dt.start_time).all()
                or not ordered.valid_end[interior].eq(next_start[interior]).all()):
            raise ValueError('Incomplete/overlapping annual support')
        mean = annual.expected_count.transform('sum') / annual.calendar_days.transform('sum')
        positive = mean.gt(0)
        if not np.allclose(ordered.seasonal_index[positive], ordered.expected_rate[positive] / mean[positive]):
            raise ValueError('Invalid seasonal index')
        # Model identity is unique per interval above. Every interval must occur for every model.
        intervals = ['forecast_origin', 'scope', 'region', 'valid_start', 'valid_end']
        if not t.groupby(intervals, sort=False, observed=True).size().eq(t.model_id.nunique()).all():
            raise ValueError('Model supports are incompatible')

    def selected(self, run, model, origin, compare=None, multiple=False, models=None):
        data=self.load(run); c=data['catalog']
        ids={m['id'] for m in c['models']}
        origins=origin.split(',') if multiple else [origin]
        model_ids=models.split(',') if models is not None else [model]+([compare] if compare and compare!=model else [])
        if not model_ids or len(set(model_ids))!=len(model_ids) or not set(model_ids).issubset(ids):
            raise KeyError('Unknown model or origin')
        if not origins or len(set(origins))!=len(origins) or model not in ids or (compare and compare not in ids) or not set(origins).issubset({x['date'] for x in c['origins']}):
            raise KeyError('Unknown model or origin')
        t=data['table']; t=t[t.model_id.isin(model_ids)&t.forecast_origin.isin(pd.to_datetime(origins))]
        return data,t

    def series(self, run, model, origin, region='study', compare=None, granularity='weekly', models=None, window='archive'):
        data,t=self.selected(run,model,origin,compare,multiple=True,models=models)
        if region!='study' and region not in data['catalog']['regions']: raise KeyError('Unknown region')
        rows=temporal_rows(data,t[t.region.eq(region)],granularity,window)
        if data['archive'] is not None:
            keys=[key for key in ARCHIVE_KEY if key!='granularity']
            archive=data['archive'].loc[data['archive'].granularity.eq(granularity)].drop(columns='granularity')
            rows=rows.merge(archive,on=keys,how='left',validate='many_to_one')
        return dict(run=run,model=model,compare=compare,origin=origin,region=region,
                    granularity=granularity, rows=records(rows.sort_values(['model_id','valid_start'])))

    def blend_intervals(self, run, origin, blend, region='study', granularity='weekly', window='archive'):
        weights = map_weights(blend)
        data, table = self.selected(run, next(iter(weights)), origin, multiple=True, models=','.join(weights))
        if region != 'study' and region not in data['catalog']['regions']:
            raise KeyError('Unknown region')
        contributing = {model: weight for model, weight in weights.items() if weight > 0}
        weekly = table[table.region.eq(region) & table.model_id.isin(contributing)]
        periods = temporal_rows(data, weekly, granularity, window)
        digest = data['distribution_sha256']
        result = dict(run=run, origin=origin, region=region, granularity=granularity, blend=weights,
                      method=BLEND_INTERVAL_METHOD, coverage=.9, distribution_sha256=digest, rows=[])
        parameters = self.blend_parameters(run,data,contributing)
        if parameters is None:
            return result
        bound = data.get('research_distributions')
        if bound is not None and contributing.keys() & set(data['research_table'].model_id.unique()):
            result['research_distribution_sha256'] = bound[1]
        selected = parameters[parameters.region.eq(region) & parameters.forecast_origin.isin(weekly.forecast_origin.unique())]
        result['rows'] = records(blend_interval_rows(weekly, selected, periods, contributing))
        return result

    def blend_parameters(self,run,data,contributing):
        sources = []
        original = {m['id'] for m in data['catalog']['models'] if not m.get('availability')}
        if original & contributing.keys():
            base = self.distributions(run,data)
            if base is None:
                return None
            sources.append(base[base.model_id.isin(contributing)].assign(component=0,component_weight=1.))
        if contributing.keys()-original:
            research = self.research_parameters(data)
            if research is None:
                return None
            sources.append(research[research.model_id.isin(contributing)])
        return pd.concat(sources,ignore_index=True)

    def research_parameters(self, data):
        bound = data.get('research_distributions')
        if bound is None:
            return None
        with self.lock:
            if 'research_parameters' not in data:
                data['research_parameters'] = validate_research_distributions(
                    seasonal_research.artifact(*bound), data['research_table'])
            return data['research_parameters']

    def blend_evaluation(self,run,blend,scope,granularity):
        weights = map_weights(blend)
        data = self.load(run)
        if not weights.keys()<={model['id'] for model in data['catalog']['models']}:
            raise KeyError('Unknown model for weighted backtest')
        contributing = {model:weight for model,weight in weights.items() if weight>0}
        response = dict(run=run,blend=weights,rows=[],period_rows=[],loss_rows=[],calibration_rows=[],peak_rows=[],coverage_rows=[])
        table = data['table']
        weekly = table[table.scope.eq(scope) & table.prediction_kind.eq('retrospective_backtest') &
                       table.model_id.isin(contributing)]
        if scope=='study' and granularity=='weekly':
            response['peak_rows'] = records(pd.DataFrame(study_peak_diagnostics(weekly,contributing)))
        params = self.blend_parameters(run,data,contributing)
        if params is None:
            return response
        params = params[params.scope.eq(scope) & params.forecast_origin.isin(weekly.forecast_origin.unique())]
        scores = pd.DataFrame()
        if granularity=='weekly':
            scores,loss,calibration = weighted_weekly(weekly,params,contributing)
            response.update(rows=records(scores),loss_rows=records(pd.DataFrame(loss)),
                            calibration_rows=records(pd.DataFrame(calibration)))
        elif not weekly.empty and data['periods'] is not None:
            periods = temporal_rows(data,weekly,granularity,'full')
            scores = weighted_period_scores(weekly,params,periods,contributing,granularity)
            response['period_rows'] = records(scores)
        if not scores.empty:
            counts = scores.loc[scores.interval_cases.notna(), SCORE_KEYS + INTERVAL_COUNTS]
            response['coverage_rows'] = records(counts.assign(granularity=granularity))
        return response

    def distributions(self, run, data):
        """Read the optional manifest-bound parameters only when needed."""
        digest = data['distribution_sha256']
        if digest is None:
            return None
        with self.lock:
            if 'distributions' not in data:
                path = self.directory(run) / DISTRIBUTION_FILE
                if path.is_symlink():
                    raise ValueError('Unsafe weekly distribution artifact path')
                blob = path.read_bytes()
                if sha256(blob).hexdigest() != digest:
                    raise ValueError('Weekly distribution checksum mismatch')
                data['distributions'] = validate_distributions(pd.read_parquet(BytesIO(blob)), data.get('base_table',data['table']))
            return data['distributions']

    def map(self, run, model, origin, week, metric='expected_rate', compare=None, difference=False, granularity='weekly', blend=None, window='archive'):
        weights = map_weights(blend) if blend is not None else None
        if weights is not None:
            if difference or compare or model not in weights:
                raise ValueError('Choose either a weighted map or a model comparison')
            if metric not in BLEND_METRICS:
                raise ValueError('Metric unavailable for a weighted map')
        data,t=self.selected(run,model,origin,compare,models=','.join(weights) if weights is not None else None)
        if metric not in METRICS: raise KeyError('Unknown metric')
        contributing = {id: weight for id, weight in weights.items() if weight > 0} if weights is not None else None
        metric_models = contributing if contributing is not None else (model, compare)
        for m in data['catalog']['models']:
            if m['id'] in metric_models and metric not in m['metrics']: raise ValueError('Metric unavailable for selected model')
        if difference and (not compare or compare==model): raise ValueError('Difference requires two distinct models')
        if granularity!='weekly' and metric not in (AGGREGATE_METRICS|({'interval_width'} if data.get('periods') is not None else set())): raise ValueError('Metric unavailable at this granularity')
        t=temporal_rows(data,t[t.scope.eq('regional')],granularity,window)
        if week not in set(t.valid_start.dt.strftime('%Y-%m-%d')): raise KeyError('Unknown week')
        t=t[t.scope.eq('regional')].copy()
        t['value']=t.upper_rate-t.lower_rate if metric=='interval_width' else t.support_group_days if metric=='support' else t[metric]
        a=t[t.model_id.eq(model)].set_index(['region','valid_start'])
        if contributing is not None:
            # Join native regional periods and require every contributing value.
            aligned = t[t.model_id.isin(contributing)].pivot(index=['region','valid_start'],columns='model_id',values='value')
            combined = aligned.reindex(columns=list(contributing)).mul(contributing, axis='columns').sum(axis=1,min_count=len(contributing))
            a = a[['valid_end', 'calendar_days']].assign(value=combined)
        elif difference:
            b=t[t.model_id.eq(compare)].set_index(['region','valid_start'])
            a['value']=a.value-b.value
        values=a.value.dropna()
        extent=float(values.abs().max()) if difference and len(values) else float(values.max()) if len(values) else 0
        cells=a.reset_index(); cells=cells[cells.valid_start.eq(pd.Timestamp(week))]
        result = dict(run=run,origin=origin,week=week,model=model,compare=compare,metric=metric,difference=difference,
                      granularity=granularity,scale=[-extent,extent] if difference else [0,extent],rows=records(cells),geometry=data['geometry'])
        if weights is not None:
            result.update(model=None, blend=weights)
        return result

    def coverage(self, run):
        data = self.load(run)
        with self.lock:
            if 'coverage' not in data:
                weekly = observed_interval_coverage(data['table'], 'weekly')
                periods = data['periods']
                counts = [weekly]
                if periods is not None:
                    counts.extend(observed_interval_coverage(rows, grain) for grain, rows in periods.groupby('granularity'))
                data['coverage'] = dict(run=run, rows=records(pd.concat(counts, ignore_index=True)))
            return data['coverage']

    def evaluation(self, run):
        data=self.load(run)
        with self.lock:
            if 'evaluation' not in data:
                base = self.distributions(run, data)
                research = self.research_parameters(data)
                parameters = [p for p in (base.assign(component_weight=1.) if base is not None else None, research)
                              if p is not None]
                brier = positive_week_scores(data['table'], pd.concat(parameters, ignore_index=True) if parameters else None)
                metrics = add_count_rmse(data['metrics'], data['table'], SCORE_KEYS)
                period_metrics = add_count_rmse(data['period_metrics'], data['periods'], SCORE_KEYS + ['granularity'])
                shape = monthly_shape_errors(data['periods'])
                if not shape.empty:
                    for frame in (metrics,period_metrics):
                        if not frame.empty:
                            index = frame[SCORE_KEYS].assign(forecast_origin=pd.to_datetime(frame.forecast_origin))
                            frame['monthly_share_mae_pp'] = shape.reindex(pd.MultiIndex.from_frame(index)).to_numpy()
                if not brier.empty and set(SCORE_KEYS).issubset(metrics.columns):
                    keys = metrics[SCORE_KEYS].assign(forecast_origin=pd.to_datetime(metrics.forecast_origin))
                    aligned = brier.set_index(SCORE_KEYS).positive_week_brier.reindex(pd.MultiIndex.from_frame(keys))
                    metrics = metrics.assign(positive_week_brier=aligned.to_numpy())
                data['evaluation'] = dict(run=run, rows=records(metrics), period_rows=records(period_metrics),
                    qualification='Saved development backtests and positive-week scores from retained probabilities or distributions.')
            return data['evaluation']

    def diagnostics(self, run):
        data = self.load(run)
        with self.lock:
            companion = seasonal_classical.calibration_descriptor(self.root, data.get('classical_path'))
            signature = (*companion, stamp(companion[0])) if companion else None
            if 'diagnostics' not in data or data.get('calibration_signature') != signature:
                loss, _ = weekly_diagnostics(data['table'], None)
                _, calibration = weekly_diagnostics(data.get('base_table',data['table']), self.distributions(run, data))
                if data.get('research_distributions'):
                    models = dict.fromkeys(data['research_table'].model_id.unique(),1.)
                    calibration.extend(research_calibration(data['research_table'],self.blend_parameters(run,data,models)))
                if companion:
                    calibration.extend(seasonal_classical.read_calibration(companion, run))
                data['calibration_signature'] = signature
                data['diagnostics'] = dict(
                    run=run, loss_rows=records(pd.DataFrame(loss)),
                    calibration_rows=records(pd.DataFrame(calibration)),
                    peak_rows=records(pd.DataFrame(study_peak_diagnostics(data['table']))),
                    distribution_sha256=data['distribution_sha256'],
                )
            return data['diagnostics']


def outlook_product(root, run):
    directory = root/'experiments'/run
    manifest = directory/'manifest.json'
    if not manifest.is_file():
        return None
    artifact = directory/'weeks.parquet'
    if directory.resolve()!=directory or manifest.is_symlink() or artifact.is_symlink():
        raise ValueError('Unsafe weekly outlook path')
    receipt = json.loads(manifest.read_bytes())
    raw = artifact.read_bytes()
    if sha256(raw).hexdigest()!=receipt['outputs']['weeks.parquet']:
        raise ValueError('Invalid weekly outlook product')
    return receipt, pd.read_parquet(BytesIO(raw))


def rolling_component_outlook(root, channel):
    frames = []
    if channel=='all_reports':
        earlier = 'all-orcas-history-20261121'
        recipes = [('All orcas weekly outlook', [1], 'split_recent'),
                   ('All orcas weekly outlook', [2,4], 'recent_only'),
                   ('All orcas seasonal-adjustment outlook', [2,4], 'seasonal_adjustment')]
    else:
        earlier = 'biggs-history-20261121'
        recipes = [('Bigg’s weekly outlook', [1], 'rolling_two_part'),
                   ('Bigg’s weekly outlook', [2,4], 'blend')]
    for run in [earlier,'rolling-two-part-20261121']:
        product = outlook_product(root,run)
        if product is None:
            continue
        _, data = product
        data = data[data.channel.eq(channel)]
        keys = ['year','lead','issue','target_start','target_end','actual']
        rolling = data[data.model.eq('rolling_two_part')].set_index(keys).sort_index()
        for label, leads, count_model in recipes:
            points = rolling[rolling.index.get_level_values('lead').isin(leads)][['probability','if_active']].copy()
            counts = data[data.model.eq(count_model) & data.lead.isin(leads)].set_index(keys).sort_index()
            if not points.index.equals(counts.index):
                raise ValueError(f'Unmatched {channel} {count_model} targets')
            frames.append(points.assign(expected=counts.expected, model=label).reset_index())
    if not frames:
        return pd.DataFrame()
    points = pd.concat(frames,ignore_index=True).rename(columns={
        'expected':'expected_count','actual':'observed_count','probability':'positive_week_probability',
        'if_active':'conditional_positive_count'})
    if (points.duplicated(['model','lead','issue']).any() or set(points.lead.unique())!={1,2,4}
            or not (points.target_start-points.issue).dt.days.eq(7*(points.lead-1)).all()
            or not (points.target_end-points.target_start).dt.days.eq(6).all()
            or not points.positive_week_probability.between(0,1).all()
            or not np.isfinite(points[['expected_count','observed_count','conditional_positive_count']]).all().all()):
        raise ValueError('Invalid rolling outlook values or dates')
    for col in ['target_start','target_end']:
        points[col] = points[col].dt.strftime('%Y-%m-%d')
    return points.drop(columns='issue')


def srkw_outlook_history(root):
    """Read the selected one-week and longer-lead SRKW recipes from matched replays."""
    frames = []
    for run, one_week in [('srkw-hybrid-20261121', True), ('srkw-hybrid-leads-20261121', False)]:
        product = outlook_product(root,run)
        if product is None:
            continue
        receipt, data = product
        if receipt['channel']!='known_srkw':
            raise ValueError('Invalid Southern Resident outlook channel')
        if one_week:
            data = data.assign(lead=1, target_start=data.issue)
        leads = {1} if one_week else {2, 4}
        if (set(data.lead.unique())!=leads or data.duplicated(['issue','lead']).any()
                or not (data.target_start-data.issue).dt.days.eq(7*(data.lead-1)).all()
                or not (data.target_end-data.target_start).dt.days.eq(6).all()):
            raise ValueError('Invalid Southern Resident outlook target dates')
        fields = {'actual':'observed_count', 'rolling_positive':'conditional_positive_count',
                  ('rolling_two_part' if one_week else 'seasonal_adjustment'):'expected_count',
                  ('rolling_p' if one_week else 'a5_p'):'positive_week_probability'}
        points = data.rename(columns=fields)[['lead','year','target_start','target_end',*fields.values()]].copy()
        if (not np.isfinite(points[list(fields.values())]).all().all()
                or not points.positive_week_probability.between(0,1).all()):
            raise ValueError('Invalid Southern Resident outlook estimates')
        for col in ['target_start','target_end']:
            points[col] = points[col].dt.strftime('%Y-%m-%d')
        frames.append(points)
    return pd.concat(frames,ignore_index=True) if frames else pd.DataFrame()


def srkw_warning_timeline(root):
    rows = []
    replay = outlook_product(root, 'srkw-busy-warnings-20261124')
    if replay:
        _, weeks = replay
        for r in weeks.itertuples():
            flag = {2: r.calendar_gap_past_alert, 4: r.calendar_past_alert}[r.lead]
            rows.append(dict(source='replay', issue=str(r.issue.date()), lead=r.lead,
                             start=str(r.target_start.date()), end=str(r.target_end.date()),
                             candidate=bool(flag), reference=bool(r.high or r.rising), actual=int(r.actual)))

    def artifact(folder, receipt, name):
        path = folder/name
        if path.is_symlink():
            raise ValueError('Unsafe warning artifact')
        raw = path.read_bytes()
        if sha256(raw).hexdigest() != receipt['outputs'][name]:
            raise ValueError('Warning artifact digest mismatch')
        return pd.read_parquet(BytesIO(raw), filters=[('channel', '=', 'known_srkw')])

    issues = root/'rolling-issues'
    if issues.is_symlink():
        raise ValueError('Unsafe warning issue directory')
    actuals = {}
    receipts = []
    for path in sorted(issues.glob('[0-9]'*8+'/manifest.json')):
        if path.is_symlink() or path.parent.is_symlink():
            raise ValueError('Unsafe warning receipt')
        receipt = json.loads(path.read_bytes())
        if 'srkw-paired-busy-warnings.csv' not in receipt['outputs']:
            continue
        issue = pd.Timestamp(receipt['issue'])
        if issue.strftime('%Y%m%d') != path.parent.name:
            raise ValueError('Warning issue mismatch')
        receipts.append((path.parent, receipt))
        if pd.Timestamp(receipt['saved_at_utc']) >= issue.tz_localize('UTC'):
            continue
        current = artifact(path.parent, receipt, 'current.parquet').dropna(subset=['warning_model'])
        if current.lead.duplicated().any():
            raise ValueError('Duplicate Southern Resident warnings')
        for r in current.itertuples():
            start = issue + pd.Timedelta(weeks=int(r.lead)-1)
            if (r.warning_model != {2:'calendar_gap', 4:'calendar'}[r.lead] or r.busy_group_days != 56
                    or r.target_start != str(start.date()) or r.target_end != str((start+pd.Timedelta(days=6)).date())):
                raise ValueError('Unexpected Southern Resident warning support')
            rows.append(dict(source='issued', issue=receipt['issue'], lead=r.lead, start=r.target_start,
                             end=r.target_end, candidate=None if pd.isna(r.busy_warning) else bool(r.busy_warning),
                             reference=None if pd.isna(r.high_or_rising_warning) else bool(r.high_or_rising_warning),
                             actual=None))
    if receipts:
        directory, receipt = receipts[-1]
        scored = artifact(directory, receipt, 'outlook-weeks.parquet').dropna(subset=['warning_model','actual'])
        for r in scored.itertuples():
            actuals[str(pd.Timestamp(r.issue).date()), r.lead, r.target_start, r.target_end] = int(r.actual)
        for row in rows:
            if row['source']=='issued':
                row['actual'] = actuals.get((row['issue'],row['lead'],row['start'],row['end']))
    return dict(rows=rows)


def seasonal_router(root):
    router=APIRouter(prefix='/api/seasonal-activity'); store=SeasonalStore(root)
    def read(fn,**kwargs):
        try: return fn(**kwargs)
        except KeyError as e: raise HTTPException(404,str(e)) from e
        except (OSError,ValueError,TypeError,IndexError) as e: raise HTTPException(503,'Seasonal product unavailable: '+str(e)) from e
    @router.get('/catalog')
    def catalog(): return read(store.catalog)
    @router.get('/generated')
    def generated(): return read(seasonal_generated.bundles,root=store.root)
    @router.get('/generated/models')
    def generated_models(run: str, channel: str):
        return read(seasonal_generated.models,root=store.root,run=run,channel=channel)
    @router.get('/generated/series')
    def generated_series(run: str, channel: str, family: str, model: str, grain: str,
                         scope: Literal['study','regional']='study', region: str | None=None):
        return read(seasonal_generated.series,root=store.root,run=run,channel=channel,family=family,
                    model=model,grain=grain,scope=scope,region=region)
    @router.get('/whole-area-outlook')
    def whole_area_outlook(channel: Literal['all_reports', 'known_srkw', 'known_transient']):
        return read(read_whole_area, root=store.root, channel=channel)
    @router.get('/srkw-warnings')
    def srkw_warnings(): return read(srkw_warning_timeline,root=store.root)
    @router.get('/rolling')
    def rolling(channel: Literal['all_reports', 'known_srkw', 'known_transient']):
        def load():
            directory = store.directory('rolling-origin-20261120')
            receipt = json.loads((directory/'manifest.json').read_bytes())
            def verified(name, directory=directory, receipt=receipt):
                path = directory/name
                if path.is_symlink():
                    raise ValueError('Unsafe rolling artifact')
                raw = path.read_bytes()
                if sha256(raw).hexdigest()!=receipt['outputs'][name]:
                    raise ValueError('Rolling artifact digest mismatch')
                return BytesIO(raw)
            scores = pd.read_csv(verified('scores.csv'),float_precision='round_trip')
            forecasts = pd.read_parquet(verified('forecasts.parquet'), filters=[('channel', '=', channel)])
            current = forecasts.loc[forecasts.kind.eq('current')]
            history = forecasts.loc[forecasts.kind.eq('backtest'), [
                'model', 'lead', 'year', 'target_start', 'target_end', 'expected_count', 'observed_count']]
            calendar = []
            companion = store.root/'experiments'/'rolling-calendar-20261120'
            if (companion/'manifest.json').is_file():
                if companion.resolve() != companion or (companion/'manifest.json').is_symlink():
                    raise ValueError('Unsafe rolling calendar path')
                calendar_receipt = json.loads((companion/'manifest.json').read_bytes())
                if calendar_receipt['base_sha256'] != sha256((directory/'manifest.json').read_bytes()).hexdigest():
                    raise ValueError('Rolling calendar source mismatch')
                calendar = records(pd.read_parquet(verified('periods.parquet', companion, calendar_receipt),
                                                   filters=[('channel', '=', channel)]))
            matched_scores = []
            matched_dir = store.root/'experiments'/'matched-weeks-explorer-20261120'
            matched_manifest = matched_dir/'manifest.json'
            if matched_manifest.is_file():
                if matched_dir.resolve()!=matched_dir or matched_manifest.is_symlink():
                    raise ValueError('Unsafe matched-week product path')
                matched = json.loads(matched_manifest.read_bytes())
                replay_key = 'outputs/seasonal-activity/rolling-origin-20261120/manifest.json'
                if matched['inputs'][replay_key]!=sha256((directory/'manifest.json').read_bytes()).hexdigest():
                    raise ValueError('Matched-week replay source mismatch')
                rows = pd.read_csv(verified('scores.csv',matched_dir,matched),float_precision='round_trip')
                rows = rows.loc[rows.channel.eq(channel)]
                points = pd.read_parquet(verified('blend-weeks.parquet',matched_dir,matched),filters=[('channel','=',channel)])
                blend_scores = rows.loc[rows.model.eq('50/50 recent-year A3 + rolling four-week mean')]
                if (points.empty or len(blend_scores)!=len(points.groupby(['year','lead'])) or
                        points.duplicated(['year','lead','target_start']).any()):
                    raise ValueError('Invalid matched-week blend support')
                history = pd.concat([history,points[history.columns]],ignore_index=True)
                scores = pd.concat([scores,blend_scores.rename(columns={'weeks':'cases'})[scores.columns]],ignore_index=True)
                matched_scores = records(rows.drop(columns='channel'))
            if channel=='known_srkw':
                outlook = srkw_outlook_history(store.root)
                outlook['model'] = 'Southern Resident weekly outlook'
            else:
                outlook = rolling_component_outlook(store.root,channel)
            if not outlook.empty:
                errors = outlook.expected_count-outlook.observed_count
                annual = outlook.assign(channel=channel, absolute=errors.abs(), squared=errors**2, error=errors).groupby(
                    ['channel','model','year','lead'],as_index=False).agg(
                    cases=('error','size'), mae=('absolute','mean'), rmse=('squared','mean'), bias=('error','mean'))
                annual['rmse'] = np.sqrt(annual.rmse)
                scores = pd.concat([scores,annual],ignore_index=True)
                history = pd.concat([history,outlook],ignore_index=True)
            issues = store.root / 'rolling-issues'
            if issues.is_dir() and not issues.is_symlink():
                complete = sorted(p for p in issues.iterdir() if re.fullmatch(r'[0-9]{8}', p.name)
                                  and p.is_dir() and not p.is_symlink() and (p/'manifest.json').is_file())
                if complete and complete[-1].name >= receipt['issue'].replace('-', ''):
                    latest = complete[-1]
                    if (latest/'manifest.json').is_symlink():
                        raise ValueError('Unsafe rolling receipt')
                    receipt = json.loads((latest/'manifest.json').read_bytes())
                    if latest.name != receipt['issue'].replace('-', ''):
                        raise ValueError('Rolling issue date mismatch')
                    current = pd.read_parquet(verified('current.parquet', latest, receipt),
                                              filters=[('channel', '=', channel)])
            return dict(issue=receipt['issue'],archive_through=receipt['archive_through'],training_start=receipt['training_start'],
                        scores=records(scores[scores.channel.eq(channel)]),current=records(current), history=records(history), calendar=calendar, matched_scores=matched_scores)
        return read(load)

    @router.get('/classical-backtests')
    def classical_backtests(channel: Literal['all_reports', 'known_srkw', 'known_transient']):
        def load():
            run = 'classical-signal-20261120'
            directory = store.root / 'experiments' / run
            manifest = json.loads((directory / 'manifest.json').read_bytes())

            def verified(name):
                raw = (directory / name).read_bytes()
                if sha256(raw).hexdigest() != manifest.get('outputs', {}).get(name):
                    raise ValueError(f'Unexpected digest for {name}')
                return BytesIO(raw)

            scores = pd.read_csv(verified('scores.csv'), float_precision='round_trip')
            periods = pd.read_parquet(verified('periods.parquet'), filters=[('channel', '=', channel)],
                                      columns=['year','model','granularity','valid_start','observed_count','expected_count'])
            periods['valid_start'] = periods.valid_start.dt.strftime('%Y-%m-%d')
            return dict(run=run, scores=records(scores.loc[scores.channel.eq(channel)]), periods=records(periods))
        return read(load)

    @router.get('/series')
    def series(run:str,model:str,origin:str,region:str='study',compare:str|None=None,granularity:str='weekly',models:str|None=None,window:ForecastWindow='archive'):
        return read(store.series,run=run,model=model,origin=origin,region=region,compare=compare,granularity=granularity,models=models,window=window)
    @router.get('/map')
    def map_slice(run:str,model:str,origin:str,week:str,metric:str='expected_rate',compare:str|None=None,difference:bool=False,granularity:str='weekly',blend:str|None=None,window:ForecastWindow='archive'):
        return read(store.map,run=run,model=model,origin=origin,week=week,metric=metric,compare=compare,difference=difference,granularity=granularity,blend=blend,window=window)
    @router.get('/blend-intervals')
    def blend_intervals(run: str, origin: str, blend: str, region: str = 'study', granularity: str = 'weekly', window: ForecastWindow = 'archive'):
        return read(store.blend_intervals,run=run,origin=origin,blend=blend,region=region,granularity=granularity,window=window)
    @router.get('/evaluation')
    def evaluation(run:str): return read(store.evaluation,run=run)
    @router.get('/coverage')
    def coverage(run: str): return read(store.coverage, run=run)
    @router.get('/blend-evaluation')
    def blend_evaluation(run:str,blend:str,scope:Literal['study','regional']='study',
                         granularity:Literal['weekly','monthly','yearly']='weekly'):
        return read(store.blend_evaluation,run=run,blend=blend,scope=scope,granularity=granularity)
    @router.get('/diagnostics')
    def diagnostics(run: str): return read(store.diagnostics, run=run)
    return router
