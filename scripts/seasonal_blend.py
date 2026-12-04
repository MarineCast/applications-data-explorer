"""Weighted count-distribution intervals from the bound OrcaCast weekly parameters."""
import numpy as np
import pandas as pd
from scipy.signal import fftconvolve
from scipy.stats import nbinom

DISTRIBUTION_FILE = 'weekly-distributions.parquet'
METHOD = 'linear_pool_of_period_count_distributions'
GROUP = ['model_id', 'forecast_origin', 'scope', 'region']
WEEK = GROUP + ['valid_start']
PERIOD = ['forecast_origin', 'scope', 'region', 'valid_start', 'valid_end', 'calendar_days']
COMPONENT = ['component','component_weight']
TAIL = 1e-12
MAX_SUPPORT = 1_000_000


def validate_distributions(parameters, weekly):
    """Check one parameter row per native forecast and reproduce the saved means."""
    if set(parameters) != set(WEEK + ['mu', 'size', 'positive']):
        raise ValueError('Invalid weekly distribution schema')
    data = parameters.copy()
    for col in ['forecast_origin', 'valid_start']:
        data[col] = pd.to_datetime(data[col], errors='raise')
    if data[WEEK].isna().any().any() or data.duplicated(WEEK).any() or len(data) != len(weekly):
        raise ValueError('Invalid weekly distribution keys')
    ordered = data.set_index(WEEK).reindex(weekly.set_index(WEEK).index)
    mu, size, positive = (ordered[field].to_numpy(dtype=float) for field in ('mu', 'size', 'positive'))
    hurdle = ~np.isnan(positive)
    if not np.isfinite(mu).all() or not np.isfinite(size).all() or (mu < 0).any() or (size <= 0).any():
        raise ValueError('Invalid weekly count distribution')
    if not ((positive[hurdle] >= 0) & (positive[hurdle] <= 1)).all() or ((mu == 0) & (positive > 0)).any():
        raise ValueError('Invalid weekly hurdle probability')
    if not np.allclose(positive, weekly.positive_week_probability, equal_nan=True):
        raise ValueError('Weekly hurdle probabilities differ from predictions')
    # Match the producer's NB2 and hurdle-NB2 parameter semantics.
    base_zero = (size / (size + mu)) ** size
    mean = mu.copy()
    mean[hurdle] *= positive[hurdle] / np.maximum(1 - base_zero[hurdle], 1e-12)
    if not np.allclose(mean, weekly.expected_count, rtol=1e-8, atol=1e-8):
        raise ValueError('Weekly distribution means differ from predictions')
    return data


def validate_research_distributions(parameters, weekly):
    """Verify complete timing components and match the retained weekly expectations."""
    if set(parameters)!=set(WEEK+['mu','size','positive']+COMPONENT):
        raise ValueError('Invalid research distribution schema')
    timing = parameters.model_id.eq('A8')
    regular = parameters.loc[~timing]
    if not regular.component.eq(0).all() or not regular.component_weight.eq(1).all():
        raise ValueError('Invalid single-component weights')
    validate_distributions(regular.drop(columns=COMPONENT),weekly.loc[~weekly.model_id.eq('A8')])
    data = parameters.loc[timing]
    base = weekly[weekly.model_id.eq('A8')].set_index(WEEK).sort_index()
    if (data[WEEK+COMPONENT].isna().any().any() or data.duplicated(WEEK+['component']).any()
        or not np.isfinite(data[['mu','size','component_weight']]).all().all()
        or data.mu.lt(0).any() or data['size'].le(0).any()
        or not data.component_weight.between(np.finfo(float).tiny,1).all()
        or data.positive.notna().any() or base.positive_week_probability.notna().any()):
        raise ValueError('Invalid timing-shift distributions')
    groups = data.groupby(GROUP+['component'])
    weeks = data.groupby(GROUP+['valid_start']).size().groupby(level=GROUP).size()
    if not groups.component_weight.nunique().eq(1).all() or not groups.size().eq(weeks).all():
        raise ValueError('Timing components must span the year at constant weights')
    pooled = data.assign(mean=data.mu*data.component_weight).groupby(WEEK).agg(
        mean=('mean','sum'),weight=('component_weight','sum')).sort_index()
    if not pooled.index.equals(base.index) or not np.allclose(pooled.weight,1,atol=1e-10,rtol=0):
        raise ValueError('Timing mixture support differs from forecasts')
    if not np.allclose(pooled['mean'],base.expected_count,atol=1e-8,rtol=1e-8):
        raise ValueError('Timing mixture means differ from forecasts')
    return parameters


def weekly_mass(mu, size, positive, fraction):
    """Binomial allocation over the included days of a native week."""
    if mu == 0 or positive == 0:
        return np.array([1.])
    probability = size / (size + mu * fraction)
    base_zero = (size / (size + mu)) ** size
    hurdle = not np.isnan(positive)
    factor = positive / max(1 - base_zero, 1e-12) if hurdle else 1.
    cutoff = nbinom.isf(max(TAIL / max(factor, 1.), np.finfo(float).eps), size, probability)
    if not np.isfinite(cutoff) or cutoff >= MAX_SUPPORT:
        raise ValueError('Weekly count support exceeds interval budget')
    mass = factor * nbinom.pmf(np.arange(int(cutoff) + 1), size, probability)
    if hurdle:
        mass[0] += 1 - positive - factor * base_zero
    mass = np.maximum(mass, 0.)
    if abs(1 - mass.sum()) > 1e-9:
        raise ValueError('Weekly probability mass not conserved')
    return mass


def period_mass(native, start, end, days):
    overlaps = (native.valid_end.clip(upper=end) - native.valid_start.clip(lower=start)).dt.days.clip(lower=0)
    if overlaps.sum() != days or days != (end - start).days:
        raise ValueError('Incomplete distribution support for period')
    included = native.loc[overlaps.gt(0)]
    fractions = overlaps.loc[included.index] / included.calendar_days
    mass = np.array([1.])
    for row, fraction in zip(included.itertuples(), fractions, strict=True):
        week = weekly_mass(row.mu, row.size, row.positive, float(fraction))
        if len(mass) + len(week) - 1 > MAX_SUPPORT:
            raise ValueError('Period count support exceeds interval budget')
        mass = np.maximum(fftconvolve(mass, week), 0.)
    if abs(1 - mass.sum()) > 1e-8:
        raise ValueError('Period probability mass not conserved')
    return mass


def mixture_quantiles(distributions):
    """Central count quantiles of a linear pool. Return null for ambiguous endpoints."""
    mass = np.zeros(max(len(component) for _, component in distributions))
    error = 1e-10
    for weight, component in distributions:
        mass[:len(component)] += weight * component
        error += weight * abs(1 - component.sum())
    cdf = np.cumsum(mass)
    quantiles = np.array([.05, .95])
    lower = np.searchsorted(cdf, quantiles - error)
    upper = np.searchsorted(cdf, quantiles + error)
    return lower.tolist() if np.array_equal(lower, upper) else (None, None)


def blend_interval_rows(weekly, parameters, periods, weights):
    """Pool each model's complete period distribution on the same calendar window."""
    columns = WEEK + ['valid_end', 'calendar_days']
    if 'component' not in parameters:
        parameters = parameters.assign(component=0,component_weight=1.)
    native = weekly[columns].merge(parameters, on=WEEK, validate='one_to_many')
    groups = {key: [(group.component_weight.iloc[0],group) for _,group in rows.groupby('component',sort=False)]
              for key, rows in native.groupby(GROUP,sort=False)}
    result = []
    for period, rows in periods.groupby(PERIOD, sort=True):
        origin, scope, region, start, end, days = period
        if set(rows.model_id) != weights.keys() or any((m,origin,scope,region) not in groups for m in weights):
            continue
        distributions = [
            (weight * chance, period_mass(component,start,end,days))
            for model, weight in weights.items()
            for chance,component in groups[(model,origin,scope,region)]
        ]
        lower, upper = mixture_quantiles(distributions)
        result.append(dict(zip(PERIOD, period, strict=True),
                           lower_rate=lower / days if lower is not None else None,
                           upper_rate=upper / days if upper is not None else None))
    return pd.DataFrame(result, columns=PERIOD+['lower_rate', 'upper_rate'])
