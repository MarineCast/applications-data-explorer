"""Read manifest-bound study-wide classical point forecasts."""
from hashlib import sha256
import json

import numpy as np
import pandas as pd

from seasonal_research import PERIODS, artifact


def descriptor(root, run, base_digest):
    for name in ('level-ensembles-20261120','classical-scored-20261120','classical-forecasts-20261120'):
        directory = root / name
        catalog = directory / 'catalog.json'
        if catalog.is_file():
            break
    else:
        return None
    if directory.is_symlink() or catalog.is_symlink():
        raise ValueError('Unsafe classical forecast catalog')
    data = json.loads(catalog.read_bytes())
    entry = data['channels'].get(run)
    if not entry or entry['base_sha256'] != base_digest:
        return None
    if data['schema'] != 'orcacast.classical_points.v1' or entry['channel'] not in ('all_reports','known_srkw','known_transient'):
        raise ValueError('Invalid classical forecast contract')
    models = [dict(id=key,name=name,metrics=['expected_rate','seasonal_index'],point_only=True,weighted_intervals=False,
                   availability=dict(study=list(PERIODS),regional=[],origins=[f'{y}-01-01' for y in range(2024,2028)]))
              for key,name in data['models'].items()]
    return directory / (entry['channel']+'.parquet'), entry['sha256'], models


def integrate(result, descriptor):
    path, digest, models = descriptor
    frame = artifact(path,digest).rename(columns={'model':'model_id'})
    if set(frame.model_id)!={model['id'] for model in models} or not np.isfinite(frame.expected_count).all() or frame.expected_count.lt(0).any():
        raise ValueError('Invalid classical point forecasts')
    frame['forecast_origin'] = pd.to_datetime(frame.year.astype(str)+'-01-01')
    frame['scope'] = frame['region'] = 'study'
    frame['calendar_days'] = (frame.valid_end-frame.valid_start).dt.days
    frame['expected_rate'] = frame.expected_count/frame.calendar_days
    keys = ['model_id','year']
    annual = frame[frame.granularity.eq('yearly') & ~frame.partial].set_index(keys).expected_rate
    frame['seasonal_index'] = frame.expected_rate / annual.replace(0,np.nan).reindex(pd.MultiIndex.from_frame(frame[keys])).to_numpy()
    frame['prediction_kind'] = np.where(frame.year<2026,'retrospective_backtest','research_projection')
    frame['interval_type'] = 'point_forecast_only'
    if 'negative_log_score' in frame:
        scored = frame.observed_count.notna()
        fields = ['negative_log_score','lower_count','upper_count']
        if (not np.isfinite(frame.loc[scored,fields]).all().all()
            or frame.loc[~scored,fields].notna().any().any()
            or not frame.loc[scored,'lower_count'].le(frame.loc[scored,'upper_count']).all()):
            raise ValueError('Invalid classical backtest distribution scores')
        frame.loc[scored,'interval_type'] = 'past_backtest_negative_binomial_90'
        for bound in ('lower','upper'):
            frame[bound+'_rate'] = frame[bound+'_count']/frame.calendar_days
    complete = frame[~frame.partial]
    totals = complete.groupby(keys+['granularity']).expected_count.sum().unstack()
    if not all(np.allclose(totals.weekly,totals[g]) for g in ('monthly','yearly')):
        raise ValueError('Classical period totals disagree')
    for grain in PERIODS:
        base = result['table'] if grain=='weekly' else result['periods'].query('granularity==@grain')
        reference = base.query("model_id=='A5' and scope=='study'").set_index(['valid_start','valid_end']).observed_count.sort_index()
        rows = complete[complete.granularity.eq(grain)]
        for _, values in rows.groupby('model_id'):
            observed = values.set_index(['valid_start','valid_end']).observed_count.sort_index()
            if not observed.index.equals(reference.index) or not np.array_equal(observed,reference,equal_nan=True):
                raise ValueError('Classical dates or observations differ from forecast run')
    weekly = complete.granularity.eq('weekly')
    result.setdefault('base_table',result['table'])
    result['table'] = pd.concat([result['table'],complete[weekly]],ignore_index=True)
    result['periods'] = pd.concat([result['periods'],complete[~weekly]],ignore_index=True)
    partial = frame[frame.partial].copy()
    # The base matched product identifies exactly which windows end at the archive cutoff.
    match_keys = ['forecast_origin','granularity','valid_start','valid_end']
    expected = result['matched'].query("model_id=='A5' and scope=='study'")[match_keys]
    expected = pd.MultiIndex.from_frame(expected).sort_values()
    for _, rows in partial.groupby('model_id'):
        if not pd.MultiIndex.from_frame(rows[match_keys]).sort_values().equals(expected):
            raise ValueError('Classical archive window mismatch')
    result['matched'] = pd.concat([result['matched'],partial.reindex(columns=result['matched'].columns)],ignore_index=True)
    scored = complete[complete.observed_count.notna()].copy()
    scored['mae'] = (scored.expected_count-scored.observed_count).abs()
    keys = ['model_id','forecast_origin','scope','granularity']
    if 'negative_log_score' in scored:
        scored['hit'] = scored.observed_count.between(scored.lower_count,scored.upper_count)
        scored['width'] = scored.upper_count-scored.lower_count
        scores = scored.groupby(keys,as_index=False).agg(mae=('mae','mean'),mean_nll=('negative_log_score','mean'),
            interval_coverage=('hit','mean'),mean_interval_width=('width','mean'),periods=('mae','size'))
        scores['coverage'] = scores.interval_coverage
    else:
        scores = scored.groupby(keys,as_index=False).mae.mean()
    result['metrics'] = pd.concat([result['metrics'],scores[scores.granularity.eq('weekly')]],ignore_index=True)
    result['period_metrics'] = pd.concat([result['period_metrics'],scores[~scores.granularity.eq('weekly')].rename(columns={'mae':'count_mae'})],ignore_index=True)


def calibration_descriptor(root, classical_path):
    if classical_path is None or classical_path.parent.name != 'level-ensembles-20261120':
        return None
    directory = root/'experiments'/'january-calibration-20261120'
    manifest = directory/'manifest.json'
    if not manifest.exists():
        return None
    if directory.resolve()!=directory or manifest.is_symlink():
        raise ValueError('Unsafe January calibration path')
    receipt = json.loads(manifest.read_bytes())
    if receipt.get('schema') != 'orcacast.january-calibration.v1':
        raise ValueError('Invalid January calibration schema')
    for source in (classical_path.parent/'catalog.json',root/'rolling-origin-20261120'/'manifest.json'):
        key = 'outputs/seasonal-activity/'+source.relative_to(root).as_posix()
        if source.resolve()!=source or sha256(source.read_bytes()).hexdigest()!=receipt['inputs'][key]:
            raise ValueError('January calibration forecast binding mismatch')
    return directory/'calibration.parquet', receipt['outputs']['calibration.parquet']


def read_calibration(descriptor, run):
    frame = artifact(*descriptor)
    rows = frame.loc[frame.run.eq(run)].drop(columns='run')
    for _, group in rows.groupby(['model_id','forecast_origin']):
        curve = group.sort_values('nominal')
        if (len(curve)!=21 or not np.allclose(curve.nominal,np.linspace(0,1,21))
                or not curve.observed.between(0,1).all() or not curve.observed.is_monotonic_increasing
                or not np.allclose(curve.observed.iloc[[0,-1]],[0,1])
                or curve.cases.nunique()!=1 or curve.cases.iloc[0]<=0 or not curve.scope.eq('study').all()):
            raise ValueError('Invalid weekly January calibration curve')
    return rows.to_dict('records')
