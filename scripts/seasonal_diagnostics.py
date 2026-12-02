"""Aggregate diagnostics over the retained, scored seasonal forecast cases."""

from functools import lru_cache

import numpy as np
import pandas as pd
from scipy.stats import nbinom

from seasonal_blend import MAX_SUPPORT, PERIOD, WEEK, blend_interval_rows

WEIGHTED_MODEL = 'weighted-average'
SCORE_KEYS = ['model_id','forecast_origin','scope']
INTERVAL_COUNTS = ['interval_cases', 'interval_hits', 'positive_cases', 'positive_hits']
PEAK_BANDWIDTH_DAYS = 28


def monthly_shape_errors(periods):
    """Study-wide mean absolute difference between twelve monthly shares, in percentage points."""
    if periods is None:
        return pd.Series(dtype=float, name='monthly_share_mae_pp')
    months = periods.loc[periods.scope.eq('study') & periods.granularity.eq('monthly') &
                         periods.prediction_kind.eq('retrospective_backtest')].copy()
    counts = months.groupby(SCORE_KEYS)[['expected_count','observed_count']]
    totals = counts.transform('sum').replace(0,np.nan)
    shares = months[['expected_count','observed_count']] / totals
    months['gap'] = 100*(shares.expected_count-shares.observed_count).abs()
    groups = months.groupby(SCORE_KEYS).gap
    return groups.mean().where(groups.count().eq(12)).rename('monthly_share_mae_pp')


def add_count_rmse(metrics, predictions, keys):
    """Within-year count RMSE across matched backtest cases."""
    if predictions is None or metrics.empty or not set(keys).issubset(metrics.columns):
        return metrics
    cases = predictions.loc[predictions.prediction_kind.eq('retrospective_backtest') &
                            predictions.observed_count.notna()]
    square = (cases.expected_count - cases.observed_count) ** 2
    rmse = cases.assign(square=square).groupby(keys).square.mean().pow(.5)
    index = metrics[keys].assign(forecast_origin=pd.to_datetime(metrics.forecast_origin))
    return metrics.assign(count_rmse=rmse.reindex(pd.MultiIndex.from_frame(index)).to_numpy())


def interval_counts(cases):
    """Count observed cases with available bounds, overall and on positive outcomes."""
    cases = cases.loc[cases.covered.notna() & cases.observed_count.notna()].copy()
    positive = cases.observed_count.gt(0)
    covered = cases.covered.astype(bool)
    return cases.assign(covered=covered, positive=positive, positive_covered=positive & covered).groupby(
        SCORE_KEYS, as_index=False).agg(
        interval_cases=('covered', 'size'), interval_hits=('covered', 'sum'),
        positive_cases=('positive', 'sum'), positive_hits=('positive_covered', 'sum'))


def observed_interval_coverage(table, granularity):
    scored = table.loc[table.prediction_kind.eq('retrospective_backtest') &
                       table.lower_count.notna() & table.upper_count.notna()]
    covered = scored.observed_count.between(scored.lower_count, scored.upper_count)
    return interval_counts(scored[SCORE_KEYS + ['observed_count']].assign(covered=covered)).assign(
        granularity=granularity)


def positive_probability(mu, size, hurdle):
    # Stable NB2 survival at zero, including tiny means and point masses at zero.
    nb = -np.expm1(-size * np.log1p(mu / size))
    return np.where(np.isfinite(hurdle), hurdle, nb)


def positive_week_scores(table, parameters):
    scored = table.loc[table.prediction_kind.eq('retrospective_backtest') & table.observed_count.notna(),
                       WEEK + ['observed_count', 'positive_week_probability']].copy()
    probability = scored.positive_week_probability
    if parameters is not None and not scored.empty:
        components = scored[WEEK].merge(parameters, on=WEEK, validate='one_to_many')
        pooled = components.assign(probability=components.component_weight * positive_probability(
            components.mu, components['size'], components.positive)).groupby(WEEK).probability.sum()
        derived = scored.join(pooled, on=WEEK, validate='one_to_one').probability
        probability = probability.fillna(derived.clip(0, 1))
    scored['brier'] = (probability - scored.observed_count.gt(0)) ** 2
    # Keep the stored equal-region metric. A partially supported fold stays unavailable.
    regions = scored.groupby(SCORE_KEYS + ['region']).brier.agg(['mean', 'count', 'size'])
    regions['score'] = regions['mean'].where(regions['count'].eq(regions['size']))
    folds = regions.groupby(level=SCORE_KEYS).score.agg(['mean', 'count', 'size'])
    return folds['mean'].where(folds['count'].eq(folds['size'])).rename('positive_week_brier').reset_index()


@lru_cache(maxsize=2)
def _seasonal_kernel(year_days):
    days = np.arange(year_days)
    distance = np.abs(days[:, None] - days)
    distance = np.minimum(distance, year_days - distance)
    return np.exp(-.5 * (distance / PEAK_BANDWIDTH_DAYS) ** 2)


def _smoothed_peak(rates, durations, kernel):
    if np.allclose(rates, rates[0], rtol=1e-12, atol=0):
        return None, float(rates[0])
    smoothed = kernel @ np.repeat(rates, durations)
    peak = int(smoothed.argmax())
    return peak, float(smoothed[peak] / kernel[peak].sum())


def study_peak_diagnostics(weekly, weights=None):
    """Compare peak dates and rates on complete native calendar-year backtests."""
    scored = weekly.loc[
        weekly.scope.eq('study') & weekly.prediction_kind.eq('retrospective_backtest')
        & weekly.observed_count.notna()
    ]
    if weights is not None and not scored.empty:
        scored = weighted_cases(scored, weights).rename(columns={'count':'observed_count', 'mean':'expected_count'})
    peaks = []
    for (model, origin, scope), group in scored.groupby(SCORE_KEYS):
        group = group.sort_values('valid_start')
        start, end = pd.Timestamp(origin.year, 1, 1), pd.Timestamp(origin.year + 1, 1, 1)
        starts = pd.date_range(start, end, freq='7D', inclusive='left')
        stops = (starts + pd.Timedelta(days=7)).to_series(index=starts).clip(upper=end)
        if origin != start or not np.array_equal(group.valid_start, starts) or not np.array_equal(group.valid_end, stops):
            continue
        durations = group.calendar_days.to_numpy(dtype=int)
        year_days = (end - start).days
        kernel = _seasonal_kernel(year_days)
        observed_day, observed_rate = _smoothed_peak(group.observed_count.to_numpy() / durations, durations, kernel)
        forecast_day, forecast_rate = _smoothed_peak(group.expected_count.to_numpy() / durations, durations, kernel)
        timing_error = None
        if observed_day is not None and forecast_day is not None:
            distance = abs(forecast_day - observed_day)
            timing_error = min(distance, year_days - distance)
        peaks.append(dict(model_id=model, forecast_origin=origin, scope=scope,
            observed_peak_date=None if observed_day is None else (start + pd.Timedelta(days=observed_day)).date().isoformat(),
            forecast_peak_date=None if forecast_day is None else (start + pd.Timedelta(days=forecast_day)).date().isoformat(),
            observed_peak_rate=observed_rate, forecast_peak_rate=forecast_rate, timing_error_days=timing_error,
            size_error_pct=100 * (forecast_rate / observed_rate - 1) if observed_rate > 0 else None))
    return peaks


def count_cdf(counts, mu, size, positive):
    probability = size / (size + mu)
    cdf = nbinom.cdf(counts, size, probability)
    hurdle = np.isfinite(positive)
    survival = nbinom.sf(counts[hurdle], size[hurdle], probability[hurdle])
    nonzero = nbinom.sf(0, size[hurdle], probability[hurdle])
    cdf[hurdle] = 1. - positive[hurdle] * survival / np.maximum(nonzero, 1e-12)
    return np.where(counts < 0, 0., np.clip(cdf, 0., 1.))


def weekly_diagnostics(weekly, parameters):
    # The archive overlay is a display companion. Only native retrospective
    # outcomes contribute here, including scored zero counts and short final bins.
    scored = weekly.loc[
        weekly.prediction_kind.eq('retrospective_backtest') & weekly.observed_count.notna()
    ]
    keys = ['model_id', 'forecast_origin', 'scope']
    loss = []
    if 'negative_log_score' in scored:
        finite = scored[np.isfinite(scored.negative_log_score)]
        loss = (finite.groupby(keys + ['valid_start'], as_index=False)
                .agg(mean_nll=('negative_log_score', 'mean'), cases=('negative_log_score', 'size'))
                .to_dict('records'))

    calibration = []
    if parameters is None or scored.empty:
        return loss, calibration

    cases = scored[WEEK + ['observed_count']].merge(parameters, on=WEEK, validate='one_to_one')
    count, mu, size, positive = (cases[field].to_numpy(dtype=float)
                                 for field in ('observed_count', 'mu', 'size', 'positive'))
    lower = count_cdf(count - 1, mu, size, positive)
    upper = count_cdf(count, mu, size, positive)
    calibration = pit_calibration(cases,lower,upper)
    return loss, calibration


def pit_calibration(cases, lower, upper):
    calibration = []
    width = upper - lower
    for threshold in np.linspace(0., 1., 21):
        # Integrate over the randomized PIT interval analytically, avoiding
        # random changes to displayed calibration on refresh.
        share = np.divide(threshold - lower, width, out=(threshold >= upper).astype(float),
                          where=width > 0)
        region_means = cases.assign(share=np.clip(share, 0., 1.)).groupby(SCORE_KEYS + ['region']).share.mean()
        pooled = region_means.groupby(level=SCORE_KEYS).mean().rename('observed').reset_index()
        calibration.extend(pooled.assign(nominal=threshold).to_dict('records'))
    return calibration


def research_calibration(table, parameters):
    cases = table.loc[table.prediction_kind.eq('retrospective_backtest') & table.observed_count.notna(),
                      WEEK+['observed_count']].reset_index(drop=True)
    if cases.empty:
        return []
    components = cases.assign(case=cases.index).merge(parameters,on=WEEK,validate='one_to_many')
    y,mu,size,positive = (components[name].to_numpy(float) for name in ('observed_count','mu','size','positive'))
    weights = components.component_weight.to_numpy()
    index = components.case.to_numpy()
    lo,hi = (np.bincount(index,weights=weights*count_cdf(count,mu,size,positive),minlength=len(cases))
             for count in (y-1,y))
    return pit_calibration(cases,lo,hi)


def weighted_cases(rows, weights):
    """Keep observed periods with the full, fixed set of contributing models."""
    rows = rows[rows.observed_count.notna()].copy()
    rows['weighted_count'] = rows.expected_count*rows.model_id.map(weights)
    cases = rows.groupby(PERIOD,sort=True).agg(models=('model_id','nunique'),
        outcomes=('observed_count','nunique'),count=('observed_count','first'),mean=('weighted_count','sum')).reset_index()
    if cases.outcomes.ne(1).any():
        raise ValueError('Weighted backtest observations differ between models')
    return cases[cases.models.eq(len(weights))].reset_index(drop=True).assign(model_id=WEIGHTED_MODEL)


def weighted_weekly(weekly, parameters, weights):
    cases = weighted_cases(weekly,weights)
    if cases.empty:
        return pd.DataFrame(),[],[]
    cases['case'] = cases.index
    keys = PERIOD[:4]
    components = cases[keys+['case','count']].merge(parameters,on=keys)
    index = components.case.to_numpy()
    y,mu,size,positive = (components[name].to_numpy(float) for name in ('count','mu','size','positive'))
    weight = (components.model_id.map(weights)*components.component_weight).to_numpy()
    def pool(values):
        return np.bincount(index,weights=weight*values,minlength=len(cases))
    if not np.allclose(pool(np.ones(len(weight))),1.,atol=1e-10,rtol=0):
        raise ValueError('Incomplete weighted distribution support')
    probability = size/(size+mu)
    hurdle = np.isfinite(positive)
    survives = np.maximum(nbinom.sf(0,size,probability),1e-12)
    logmass = nbinom.logpmf(y,size,probability)
    with np.errstate(divide='ignore'):
        logmass[hurdle] = np.where(y[hurdle]==0,np.log1p(-positive[hurdle]),
            logmass[hurdle]+np.log(positive[hurdle])-np.log(survives[hurdle]))
    pooled_log = np.full(len(cases),-np.inf)
    np.logaddexp.at(pooled_log,index,logmass+np.log(weight))
    lower = pool(count_cdf(y-1,mu,size,positive))
    upper = pool(count_cdf(y,mu,size,positive))
    event_probability = pool(positive_probability(mu,size,positive)).clip(0,1)
    def quantile(q):
        # The largest conditional-component quantile bounds the mixture quantile.
        tail = np.where(hurdle,(1-q)*survives,1-q)
        # A hurdle with zero probability is a point mass at zero.
        endpoints = np.where(hurdle & (positive==0),0,nbinom.isf(tail,size,probability))
        if not np.isfinite(endpoints).all() or (endpoints>MAX_SUPPORT).any():
            raise ValueError('Weighted backtest count exceeds interval budget')
        hi = np.zeros(len(cases),dtype=int)
        np.maximum.at(hi,index,endpoints.astype(int))
        lo = np.full(len(cases),-1)
        while (hi-lo>1).any():
            mid = (hi+lo)//2
            reached = pool(count_cdf(mid[index],mu,size,positive))>=q
            hi,lo = np.where(reached,mid,hi),np.where(reached,lo,mid)
        return hi
    lo,hi = quantile(.05),quantile(.95)
    # JSON uses null for the infinite loss of a genuinely impossible observation.
    cases['negative_log_score'] = np.where(np.isfinite(pooled_log),-pooled_log,np.nan)
    cases['mae'] = (cases['mean']-cases['count']).abs()
    cases['coverage'] = cases['count'].between(lo,hi)
    cases['width'] = hi-lo
    cases['brier'] = (event_probability-cases['count'].gt(0))**2
    def complete_loss(values):
        return values.mean(skipna=False)
    scores = cases.groupby(SCORE_KEYS,as_index=False).agg(mean_nll=('negative_log_score',complete_loss),
        mae=('mae','mean'),interval_coverage=('coverage','mean'),mean_interval_width=('width','mean'),hurdle_brier=('brier','mean'))
    counts = interval_counts(cases.rename(columns={'coverage':'covered','count':'observed_count'}))
    scores = scores.merge(counts,on=SCORE_KEYS,validate='one_to_one').assign(
        positive_week_brier=lambda rows: rows.hurdle_brier)
    loss = cases.groupby(SCORE_KEYS+['valid_start'],as_index=False).agg(
        mean_nll=('negative_log_score',complete_loss),cases=('negative_log_score','size')).dropna(subset=['mean_nll']).to_dict('records')
    return scores,loss,pit_calibration(cases,lower,upper)


def weighted_period_scores(weekly, parameters, periods, weights, granularity):
    cases = weighted_cases(periods,weights)
    if cases.empty:
        return pd.DataFrame()
    bounds = blend_interval_rows(weekly,parameters,periods,weights)
    evaluated = cases.merge(bounds,on=PERIOD,validate='one_to_one')
    days = evaluated.calendar_days
    evaluated['covered'] = evaluated['count'].between(evaluated.lower_rate*days-1e-9,evaluated.upper_rate*days+1e-9).where(
        evaluated.lower_rate.notna() & evaluated.upper_rate.notna())
    evaluated['error'] = (evaluated['mean']-evaluated['count']).abs()
    scores = evaluated.groupby(SCORE_KEYS,as_index=False).agg(
        periods=('error','size'),coverage=('covered','mean'),count_mae=('error','mean'))
    counts = interval_counts(evaluated.rename(columns={'count':'observed_count'}))
    return scores.merge(counts,on=SCORE_KEYS,how='left',validate='one_to_one').assign(granularity=granularity)
