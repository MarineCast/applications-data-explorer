import type { Evaluation, EvaluationScope, Granularity, SeasonalModel } from './seasonal';

const coverageTarget = .9;
export const evaluationMetrics = {
  loss: { label: 'Predictive loss', help: 'Mean negative log probability of the observed weekly count. Lower is better.' },
  error: { label: 'Count MAE', help: 'Mean absolute error in report-group-days per period. Lower is better.' },
  bias: { label: 'Count bias', help: 'Forecast minus observed, in report-group-days per week. Positive means overforecasting. Values closest to zero rank first.' },
  rmse: { label: 'Count RMSE', help: 'Root mean squared count error per period. Large misses carry more weight. Lower is better.' },
  shape: { label: 'Monthly share MAE (pp)', help: 'Average absolute difference between forecast and observed shares of the annual total across twelve months, in percentage points. Lower is better.' },
  coverage: { label: '90% coverage', help: 'Share of observations inside the central 90% predictive interval. For the arrows and ranking, closer to 90% is better. Discrete counts can produce coverage above 90%.' },
  width: { label: 'Interval width', help: 'Mean width of the weekly 90% range in report-group-days. Smaller is sharper. Read alongside coverage.' },
  brier: { label: 'Positive-week Brier', help: 'Mean squared error of the forecast probability of any recorded reports in a week. Uses the saved hurdle probability or the probability of a positive count under the saved distribution. Lower is better.' },
} as const;
export type ScoreMetric = keyof typeof evaluationMetrics;
export type ScoreValues = Record<ScoreMetric, number | null>;

export function metricDistance(metric: ScoreMetric, value: number) {
  if (metric==='bias') return Math.abs(value);
  return metric === 'coverage' ? Math.abs(value - coverageTarget) : value;
}

export function evaluationScores(evaluation: Evaluation | undefined, models: SeasonalModel[],
  scope: EvaluationScope, grain: Granularity, origins: string[]) {
  const periods = grain === 'weekly'
    ? (evaluation?.rows ?? []).map(row => ({
        ...row, values: {bias: row.bias, loss: row.mean_nll, error: row.mae, rmse: row.count_rmse ?? null, shape: row.monthly_share_mae_pp ?? null, coverage: row.interval_coverage,
          width: row.mean_interval_width, brier: row.positive_week_brier ?? row.hurdle_brier},
      }))
    : (evaluation?.period_rows ?? []).filter(row => row.granularity === grain).map(row => ({
        ...row, values: {bias: null, loss: null, error: row.count_mae, rmse: row.count_rmse ?? null, shape: row.monthly_share_mae_pp ?? null, coverage: row.coverage, width: null, brier: null},
      }));
  return models.map(model => {
    const valuesByOrigin = new Map(periods.filter(row => row.model_id === model.id && row.scope === scope)
      .map(row => [row.forecast_origin.slice(0, 10), row.values]));
    const values = {} as ScoreValues;
    for (const metric of Object.keys(evaluationMetrics) as ScoreMetric[]) {
      const scores = origins.map(origin => valuesByOrigin.get(origin)?.[metric]);
      values[metric] = scores.length && scores.every((value): value is number => value != null && Number.isFinite(value))
        ? scores.reduce((total, value) => total + value, 0) / scores.length
        : null;
    }
    return {model, values};
  });
}

export function replayScoreYears(evaluation:Evaluation, grain:Granularity, years:string[]) {
  const rows=grain==='weekly'?evaluation.rows:evaluation.period_rows?.filter(row=>row.granularity===grain)??[];
  const available=new Set(rows.map(row=>row.forecast_origin.slice(0,10)));
  return years.filter(year=>available.has(year));
}

export function peerComparison(metric: ScoreMetric, values: (number | null)[]) {
  const peers = values.filter((value): value is number => value != null).map(value => metricDistance(metric, value))
    .sort((a, b) => a - b);
  if (peers.length < 2) return () => null;
  const middle = Math.floor(peers.length / 2);
  const median = (peers[middle] + peers[Math.floor((peers.length - 1) / 2)]) / 2;
  const spread = Math.max(median - peers[0], peers[peers.length - 1] - median);
  return (value: number) => {
    const gap = median - metricDistance(metric, value);
    if (Math.abs(gap) < 1e-12) return null;
    return { better: gap > 0, strength: Math.abs(gap) / spread };
  };
}
