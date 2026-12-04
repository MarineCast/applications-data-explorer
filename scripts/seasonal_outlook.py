"""Read the sealed November whole-area issue from the OrcaCast output store."""
from datetime import date, timedelta
from hashlib import sha256
from io import BytesIO
import json
from math import isfinite

import pandas as pd


ISSUE_FOLDER = 'whole-area-outlook-20261124'
METHODS = {
    'partial_level': 'Recent seasonal shape with partial-year level',
    'fixed_average': 'Fixed model average',
    'trailing_level': 'Trailing-year level',
    'periodic_gp': 'Periodic Gaussian process',
    'direct_ridge': 'Direct ridge regression',
    'stack': 'Convex ensemble',
    'adaptive_average': 'Adaptive model average',
}
GRAINS = {'week': 'weekly', 'month': 'monthly', 'year': 'yearly'}


def read_whole_area(root, channel):
    folder = root / 'experiments' / ISSUE_FOLDER
    if folder.resolve() != folder:
        raise ValueError('Unsafe whole-area outlook directory')
    if not folder.exists():
        return {'outlook': None}
    manifest = folder / 'manifest.json'
    if manifest.is_symlink():
        raise ValueError('Unsafe whole-area outlook manifest')
    receipt = json.loads(manifest.read_bytes())
    issue = date.fromisoformat(receipt['issue'])
    cutoff = date.fromisoformat(receipt['data_through'])
    year = issue.year + 1
    if issue.isoformat() != '2026-11-24' or cutoff > issue:
        raise ValueError('Unexpected whole-area outlook issue or archive cutoff')

    def verified(name):
        path = folder / name
        if path.is_symlink():
            raise ValueError('Unsafe whole-area outlook artifact')
        raw = path.read_bytes()
        if sha256(raw).hexdigest() != receipt['outputs'][name]:
            raise ValueError('Whole-area outlook checksum mismatch')
        return BytesIO(raw)

    def read_rows(name):
        frame = pd.read_csv(verified(name), float_precision='round_trip')
        return frame.loc[frame.channel.eq(channel)]

    decisions = read_rows('annual-decisions.csv')
    decisions = decisions.loc[decisions.vintage.eq('November')].set_index('model', verify_integrity=True)
    if decisions.choice.nunique() != 1:
        raise ValueError('Missing or inconsistent November model selection')
    model = decisions.choice.iloc[0]
    selected = decisions.loc[model]
    reference = decisions.loc['recent_A3']
    replay = pd.read_parquet(verified('annual-replay.parquet'),
        columns=['support', 'year', 'days', 'actual', model],
        filters=[('channel', '=', channel), ('vintage', '=', 'November'), ('year', '>=', 2020), ('year', '<', year)])
    # The comparison uses only complete observed periods and excludes the year-end weekly stub.
    replay = replay.loc[replay.actual.notna() & (~replay.support.eq('week') | replay.days.eq(7))]
    weekly_scores, period_scores = [], []
    for (support, target_year), group in replay.loc[replay.support.isin(GRAINS)].groupby(['support', 'year']):
        error = group[model] - group.actual
        base = dict(model_id='november-whole-area', scope='study', forecast_origin=f'{target_year}-01-01',
                    count_rmse=float((error ** 2).mean() ** .5))
        if support == 'week':
            weekly_scores.append(dict(base, mae=float(error.abs().mean()), bias=float(error.mean())))
        else:
            period_scores.append(dict(base, granularity=GRAINS[support], periods=len(error),
                                      count_mae=float(error.abs().mean()), coverage=None))
    calendar = read_rows('outlook-2027.csv')
    seasons = read_rows('four-seasons.csv').sort_values('lead')
    for frame in (calendar, seasons):
        if frame.empty or not (frame.issue.eq(str(issue)) & frame.data_through.eq(str(cutoff))).all():
            raise ValueError('Forecast issue does not match manifest')
        if not frame.expected_group_days.map(lambda value: isfinite(value) and value >= 0).all():
            raise ValueError('Invalid expected report-group-days')
        days = (pd.to_datetime(frame.end) - pd.to_datetime(frame.start)).dt.days
        if not (days.eq(frame.days) & days.gt(0)).all():
            raise ValueError('Invalid whole-area forecast date support')
    if not (calendar.model.eq(model) & calendar.year.eq(year) & calendar.vintage.eq('November')).all():
        raise ValueError('Forecast disagrees with November selection')
    if seasons.lead.tolist() != [1, 2, 3, 4] or seasons.season.tolist() != ['winter', 'spring', 'summer', 'fall']:
        raise ValueError('Incomplete four-season outlook')

    def rate(value, days):
        return None if pd.isna(value) else value / days

    series, coverage = {}, {}
    for support, grain in GRAINS.items():
        periods = calendar.loc[calendar.support.eq(support)].sort_values('start')
        starts, ends = periods.start.tolist(), periods.end.tolist()
        if (len(periods) != {'week': 53, 'month': 12, 'year': 1}[support]
                or starts[0] != f'{year}-01-01' or ends[-1] != f'{year + 1}-01-01'
                or ends[:-1] != starts[1:]):
            raise ValueError('Incomplete calendar forecast')
        observed = periods[['historical_coverage', 'historical_targets']].dropna().drop_duplicates()
        if len(observed) != 1:
            raise ValueError('Inconsistent range evaluation for calendar periods')
        fraction, targets = observed.iloc[0]
        coverage[grain] = dict(hits=round(fraction * targets), cases=int(targets))
        series[grain] = [dict(
            model_id='november-whole-area', region='study', valid_start=r.start + 'T00:00:00',
            valid_end=r.end + 'T00:00:00', calendar_days=r.days, expected_count=r.expected_group_days,
            expected_rate=r.expected_group_days / r.days, lower_rate=rate(r.lower_90, r.days),
            upper_rate=rate(r.upper_90, r.days), seasonal_index=r.seasonal_index,
            positive_week_probability=None if pd.isna(r.p_any_report) else r.p_any_report,
            conditional_positive_count=None if pd.isna(r.expected_if_active) else r.expected_if_active,
            observed_count=None, support_group_days=None, history_years=None,
            support_status='unavailable', coverage_status='unavailable',
        ) for r in periods.itertuples()]
    return {'outlook': dict(
        year=year, issue=str(issue), data_through=str(cutoff),
        method='Five-model average' if model == 'fixed_average' else METHODS[model],
        mae=float(selected.mae), reference_mae=float(reference.mae), weeks=int(selected.evaluation_targets),
        series=series, coverage=coverage, evaluation=dict(rows=weekly_scores, period_rows=period_scores), seasons=[dict(
            season=r.season, start=r.start, through=str(date.fromisoformat(r.end) - timedelta(days=1)),
            method=METHODS[r.model], expected=r.expected_group_days, lower=r.lower_90, upper=r.upper_90,
            covered=round(r.historical_coverage * r.historical_targets), targets=r.historical_targets,
        ) for r in seasons.itertuples()],
    )}
