export type Granularity = 'weekly' | 'monthly' | 'yearly';
export const seasonalChannels = {
  all_reports: 'All reports',
  known_srkw: 'Southern Resident',
  known_transient: 'Bigg’s (transient)',
} as const;
export type SeasonalChannel = keyof typeof seasonalChannels;
export type Metric = 'expected_rate' | 'seasonal_index' | 'interval_width' | 'support' | 'positive_week_probability' | 'conditional_positive_count';
export const metricLabels: Record<Metric, string> = { expected_rate: 'Expected reporting rate', seasonal_index: 'Relative seasonal index', interval_width: 'Predictive interval width', support: 'Historical support', positive_week_probability: 'Positive-reporting-week probability', conditional_positive_count: 'Group-days in a positive week' };
export const metricUnits: Record<Metric, string> = { expected_rate: 'report-group-days / calendar day', seasonal_index: 'relative to annual mean', interval_width: 'report-group-days / calendar day', support: 'historical report-group-days', positive_week_probability: 'probability of recorded reporting', conditional_positive_count: 'report-group-days / positive week' };
export const blendMetrics: ReadonlySet<Metric> = new Set(['expected_rate', 'seasonal_index', 'positive_week_probability']);
export type MapWeights = Record<string, number>;
export function normalizeMapWeights(weights: MapWeights): MapWeights | null {
  const entries = Object.entries(weights);
  const largest = Math.max(...Object.values(weights));
  if (!(largest > 0) || entries.some(([, weight]) => !Number.isFinite(weight) || weight < 0)) return null;
  const total = entries.reduce((sum, [, weight]) => sum + weight / largest, 0);
  return Object.fromEntries(entries.map(([id, weight]) => [id, (weight / largest) / total]));
}
export const weightPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumSignificantDigits: 3 });
export interface ForecastRow { issued_rolling?: boolean; model_id: string; region: string; valid_start: string; valid_end: string; calendar_days: number; expected_rate: number | null; lower_rate: number | null; upper_rate: number | null; expected_count: number | null; observed_count: number | null; archive_observed_count?: number | null; archive_calendar_days?: number | null; archive_valid_end?: string | null; archive_matched?: boolean; seasonal_index: number | null; positive_week_probability: number | null; conditional_positive_count: number | null; support_group_days: number | null; history_years: number | null; support_status: string; coverage_status: string; value?: number | null }
export interface SeasonalModel {
  id: string; name: string; metrics: Metric[];
  weighted_intervals?: boolean;
  point_only?: boolean;
  availability?: { study: Granularity[]; regional: Granularity[]; origins: string[] }
}
export const weightedModelId = 'weighted-average';
export const seasonalReferenceId = 'A3-recency';
export const wholeAreaOutlookId = 'november-whole-area';
export const modelLabel = (model: SeasonalModel) => model.id===weightedModelId || model.id===wholeAreaOutlookId || model.point_only ? model.name : `${model.id} - ${model.name}`;
export function supportsForecast(model: SeasonalModel, scope: EvaluationScope, grain: Granularity, origins: string[]) {
  return !model.availability || (
    model.availability[scope].includes(grain) && origins.some(o => model.availability?.origins.includes(o))
  );
}
const styles = [
  { color: '#07818d', dash: undefined },
  { color: '#9066c5', dash: '8 4' },
  { color: '#3c78ce', dash: '2 3' },
  { color: '#c05483', dash: '10 3 2 3' },
  { color: '#bb6c35', dash: '6 3' },
  { color: '#6d8d35', dash: '5 3 1 3' },
  { color: '#276691', dash: '13 3' },
  { color: '#387a58', dash: '2 2 7 3' },
  { color: '#a45870', dash: '12 3 3 3' },
  { color: '#a44e1d', dash: '4 3' },
  { color: '#78630b', dash: '8 3 2 3 2 3' },
  { color: '#457d40', dash: '9 4' },
  { color: '#805528', dash: '3 3' },
  { color: '#9f486a', dash: '6 2' },
  { color: '#5865a7', dash: '10 2 2 2' },
  { color: '#377669', dash: '12 5' },
  { color: '#76648d', dash: '3 2 1 2' },
  { color: '#996d1c', dash: '7 4' },
  { color: '#2b6483', dash: undefined },
  { color: '#9c493d', dash: '4 2' },
  { color: '#735487', dash: '10 4' },
  { color: '#135c55', dash: '11 3' },
  { color: '#034883', dash: '6 4 1 4' },
  { color: '#884300', dash: '11 4 2 4' },
  { color: '#52497a', dash: '2 4' },
  { color: '#b13a36', dash: '7 3 2 3' },
  { color: '#207953', dash: '14 5' },
  { color: '#5a6597', dash: '3 3' },
  { color: '#94627e', dash: '6 2 1 2' },
];
export function modelLineStyle(id: string, index: number) {
  if (id==='blend-a3-rolling-4w') return {color:'#964363',dash:'9 2 2 2'};
  if (id===weightedModelId) return {color:'#51328f',dash:'8 3 2 3'};
  const fixedIndex = ['A0','A1','A2','A3','A5','A6','A3-recency','cell-only','A7','A8','A9',
    'seasonal-1y','seasonal-2y','seasonal-3y','seasonal-5y','trailing-4w','trailing-13w',
    'damped-ETS','Fourier-AutoARIMA','Prophet-flat','Prophet-linear','Prophet-A3-level',
    'mix-trailing-4w','mix-seasonal-2y','mix-Fourier-AutoARIMA','shape-28d','shape-mid','shape-k2','shape-k6','rolling-prophet','rolling-mean','january-expanding'].indexOf(id);
  return styles[(fixedIndex < 0 ? index : fixedIndex) % styles.length];
}
export interface Origin { date: string; kind: 'retrospective_backtest' | 'research_projection'; trainingCutoff: string; weeks: string[] }
export interface SeasonalRun { channel?: SeasonalChannel; archive_observations?: { origin: string; through: string }; archive_matched_forecasts?: { file: string; schema: string }; period_intervals?: { method: string; granularities: string[]; assumptions: string[] }; run_id: string; models: SeasonalModel[]; origins: Origin[]; regions: string[]; defaultRegion?: string; projection_issue_time: string; coverage: string; qualifications: string[]; manifestSha256: string; predictionSha256: string }
export interface Catalog { runs: SeasonalRun[]; unavailable: { run: string; reason: string }[] }
export interface Series { rows: ForecastRow[]; granularity?: Granularity }
export interface WholeAreaOutlook {
  year: number; issue: string; data_through: string; method: string;
  mae: number; reference_mae: number; weeks: number;
  series: Record<Granularity, ForecastRow[]>;
  coverage: Record<Granularity, {hits:number; cases:number}>;
  evaluation: Evaluation;
  seasons: {season: string; start: string; through: string; method: string; expected: number;
    lower: number; upper: number; covered: number; targets: number}[];
}
export interface BlendInterval {
  region: string;
  valid_start: string;
  valid_end: string;
  calendar_days: number;
  lower_rate: number | null;
  upper_rate: number | null;
}
export interface BlendIntervals { rows: BlendInterval[] }
export type MapRow = Pick<ForecastRow, 'region'|'value'> &
  Partial<Pick<ForecastRow, 'expected_rate'|'support_group_days'|'history_years'|'support_status'>>;
export interface MapSlice { rows: MapRow[]; geometry: GeoJSON.FeatureCollection<GeoJSON.Polygon>; scale: [number, number]; blend?: MapWeights }
export type EvaluationScope = 'study' | 'regional';
interface EvaluationKey { monthly_share_mae_pp?: number | null; count_rmse?: number | null; model_id: string; forecast_origin: string; scope: EvaluationScope }
export interface WeeklyEvaluation extends EvaluationKey {
  bias?:number;
  mean_nll?: number | null;
  mae?: number | null;
  interval_coverage?: number | null;
  mean_interval_width?: number | null;
  hurdle_brier?: number | null;
  positive_week_brier?: number | null;
}
export interface PeriodEvaluation extends EvaluationKey {
  granularity: 'monthly' | 'yearly';
  periods: number;
  coverage: number | null;
  count_mae: number;
}
export interface Evaluation { rows: WeeklyEvaluation[]; period_rows?: PeriodEvaluation[] }
export interface IntervalCoverage extends EvaluationKey {
  granularity: Granularity;
  interval_cases: number;
  interval_hits: number;
  positive_cases: number;
  positive_hits: number;
}
export interface SeasonalCoverage { rows: IntervalCoverage[] }
export interface PeakEvaluation extends EvaluationKey {
  observed_peak_date: string | null;
  forecast_peak_date: string | null;
  observed_peak_rate: number;
  forecast_peak_rate: number;
  timing_error_days: number | null;
  size_error_pct: number | null;
}
export interface SeasonalDiagnostics {
  loss_rows: (EvaluationKey & { valid_start: string; mean_nll: number; cases: number })[];
  calibration_rows: (EvaluationKey & { nominal: number; observed: number; cases?: number })[];
  peak_rows?: PeakEvaluation[];
  distribution_sha256: string | null;
}
export type BlendEvaluation = Evaluation & Pick<SeasonalDiagnostics,'loss_rows'|'calibration_rows'|'peak_rows'> & {
  coverage_rows?: IntervalCoverage[];
};
export function observedRate(row: ForecastRow): number | null {
  if (row.archive_observed_count != null && row.archive_calendar_days) {
    return row.archive_observed_count / row.archive_calendar_days;
  }
  return row.observed_count == null ? null : row.observed_count / row.calendar_days;
}

type ObservationPeriod = Pick<ForecastRow, 'valid_start' | 'valid_end' | 'calendar_days' | 'observed_count'
  | 'archive_valid_end' | 'archive_calendar_days' | 'archive_observed_count'>;

/** Calendar-year indices for a single area's unique, chronological forecast periods. */
export function observedSeasonalIndices(periods: readonly ObservationPeriod[]): Map<string, number> {
  const byYear = new Map<string, ObservationPeriod[]>();
  for (const period of periods) {
    const year = period.valid_start.slice(0, 4);
    const group = byYear.get(year);
    if (group) group.push(period);
    else byYear.set(year, [period]);
  }

  const indices = new Map<string, number>();
  for (const [year, group] of byYear) {
    const yearStart = Date.parse(`${year}-01-01`);
    const yearEnd = Date.parse(`${Number(year)+1}-01-01`);
    const observations = group.map(row => ({
      key: row.valid_start,
      start: Date.parse(row.valid_start.slice(0, 10)),
      end: Date.parse((row.archive_valid_end ?? row.valid_end).slice(0, 10)),
      days: row.archive_calendar_days ?? row.calendar_days,
      count: row.archive_observed_count ?? row.observed_count,
    }));
    const complete = observations.every(({start, end, days, count}, index) =>
      start === (index === 0 ? yearStart : observations[index-1].end)
      && days > 0 && end - start === days * 86_400_000
      && count != null && Number.isFinite(count) && count >= 0);
    if (!complete || observations.at(-1)?.end !== yearEnd) continue;

    const annualCount = observations.reduce((sum, row) => sum + (row.count ?? 0), 0);
    if (annualCount <= 0) continue;
    const annualRate = annualCount / ((yearEnd - yearStart) / 86_400_000);
    for (const row of observations) {
      if (row.count != null) indices.set(row.key, (row.count / row.days) / annualRate);
    }
  }
  return indices;
}

export function archiveThroughLabel(row: ForecastRow): string | null {
  if (!row.archive_valid_end || (!row.archive_matched && row.archive_calendar_days === row.calendar_days)) return null;
  const inclusiveEnd = new Date(Date.parse(row.archive_valid_end.slice(0, 10) + 'T00:00:00Z') - 86_400_000);
  return inclusiveEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function valueFor(row: ForecastRow, metric: Metric): number | null {
  return metric === 'interval_width' ? (row.upper_rate == null || row.lower_rate == null ? null : row.upper_rate - row.lower_rate) : metric === 'support' ? row.support_group_days : row[metric];
}
class SeasonalRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export async function fetchSeasonal<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/seasonal-activity/${path}`, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new SeasonalRequestError(body.detail || `Seasonal data unavailable (${response.status}).`, response.status);
  }
  return response.json();
}

export async function fetchSeasonalMap(path: string, signal: AbortSignal): Promise<MapSlice> {
  const map = await fetchSeasonal<MapSlice>(path, signal);
  if (new URLSearchParams(path.slice('map?'.length)).has('blend') && !map.blend) {
    throw new Error('Restart the local Explorer API to load weighted map forecasts.');
  }
  return map;
}

export async function fetchSeasonalDiagnostics(path: string, signal: AbortSignal): Promise<SeasonalDiagnostics> {
  try {
    const diagnostics = await fetchSeasonal<SeasonalDiagnostics>(path, signal);
    if (!Array.isArray(diagnostics?.loss_rows) || !Array.isArray(diagnostics?.calibration_rows) ||
      (diagnostics.peak_rows !== undefined && !Array.isArray(diagnostics.peak_rows))) {
      throw new Error('The Explorer API returned an invalid diagnostics response.');
    }
    return diagnostics;
  } catch (error) {
    if (error instanceof SeasonalRequestError && error.status === 404 && error.message === 'Not Found') {
      throw new Error('Diagnostics needs the current Explorer API. Restart the local server, then retry.');
    }
    throw error;
  }
}

export async function fetchSeasonalSeries(path: string, signal: AbortSignal): Promise<Series> {
  const params = new URLSearchParams(path.slice('series?'.length));
  const years = (params.get('origin') ?? '').split(',');
  const granularity = params.get('granularity') ?? 'weekly';
  const checkGranularity = (series: Series) => {
    if ((series.granularity ?? 'weekly') !== granularity) {
      throw new Error('Restart the local Explorer API to load this forecast granularity.');
    }
    if (params.get('window') === 'full' && series.rows.some(row => row.archive_matched)) {
      throw new Error('Restart the local Explorer API to load full-calendar forecasts.');
    }
    return series;
  };

  try {
    return checkGranularity(await fetchSeasonal<Series>(path, signal));
  } catch (error) {
    if (years.length <= 1 || !(error instanceof SeasonalRequestError) || error.status !== 404 ||
      error.message.replace(/^['"]|['"]$/g, '') !== 'Unknown model or origin') throw error;
  }

  // Older local API processes only accept one origin at a time.
  const series = await Promise.all(years.map(async year => {
    const query = new URLSearchParams(params);
    query.set('origin', year);
    return checkGranularity(await fetchSeasonal<Series>(`series?${query}`, signal));
  }));
  return { rows: series.flatMap(item => item.rows) };
}
export function query(values: Record<string, string | boolean | undefined>) {
  return new URLSearchParams(Object.entries(values).filter(([,v]) => v !== undefined && v !== '').map(([k,v]) => [k,String(v)])).toString();
}
export const numberText = (n: number | null | undefined) => n == null ? 'Unavailable' : n.toLocaleString(undefined, { maximumFractionDigits: 3 });

export function forecastPeriods(origin: Origin | undefined, granularity: Granularity): string[] {
  if (!origin) return [];
  if (granularity === 'weekly') return origin.weeks;
  const year = origin.date.slice(0, 4);
  return granularity === 'yearly' ? [`${year}-01-01`] : Array.from({length:12}, (_,i)=>`${year}-${String(i+1).padStart(2,'0')}-01`);
}
export function periodLabel(date: string, granularity: Granularity): string {
  return granularity === 'yearly' ? date.slice(0,4) : granularity === 'monthly' ? new Date(`${date.slice(0,10)}T12:00:00Z`).toLocaleDateString('en-US',{month:'short',year:'numeric',timeZone:'UTC'}) : date.slice(0,10);
}
