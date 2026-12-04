import { useState } from 'react';
import useProduct from '../hooks/useSeasonalProduct';
import { seasonalChannels, type SeasonalChannel } from '../data/seasonal';

type Run = { id: string; issue: string; through: string; year: number };
type Model = { family: string; model_id: string; scope: string; granularity: string };
type Point = {
  valid_start: string; valid_end: string; data_through: string;
  expected_count: number | null; lower_count: number | null; upper_count: number | null;
  srkw_lower: number | null; srkw_upper: number | null; positive_week_probability: number | null;
  conditional_positive_count: number | null;
  warning_probability: number | null; onset_warning: boolean | null; busy_warning: boolean | null;
  calendar_fallback: boolean | null;
};
const count = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const show = (value: number | null, formatter = count) => value == null ? '—' : formatter.format(value);
const identity = (model: Model) => JSON.stringify([model.family, model.model_id, model.scope, model.granularity]);

function ForecastTable({ rows, family }: { rows: Point[]; family: string }) {
  const hasRange = rows.some(row => row.lower_count != null || row.srkw_lower != null);
  const hasProbability = rows.some(row => row.positive_week_probability != null);
  const hasConditionalCount = rows.some(row => row.conditional_positive_count != null);
  const hasWarning = rows.some(row => row.onset_warning != null || row.busy_warning != null);
  return <>
    <p>Model data through {rows[0]?.data_through}. A dash means the estimate is unavailable.</p>
    <table><thead><tr>
      <th>Start</th><th>End (exclusive)</th>
      {family !== 'surge' && <th>Expected report-group-days</th>}
      {hasRange && <th>Predictive range</th>}
      {hasProbability && <th>Chance of a reported week</th>}
      {hasConditionalCount && <th>Group-days if reports occur</th>}
      {hasWarning && <th>{family === 'surge' ? 'Surge start warning' : 'Busy week warning'}</th>}
    </tr></thead><tbody>{rows.map(row => {
      const lower = row.lower_count ?? row.srkw_lower;
      const upper = row.upper_count ?? row.srkw_upper;
      const warning = row.onset_warning ?? row.busy_warning;
      return <tr key={row.valid_start}>
        <td>{row.valid_start}</td><td>{row.valid_end}</td>
        {family !== 'surge' && <td>{show(row.expected_count)}</td>}
        {hasRange && <td>{lower == null || upper == null ? '—' : [show(lower), show(upper)].join('–')}</td>}
        {hasProbability && <td>{show(row.positive_week_probability, percent)}</td>}
        {hasConditionalCount && <td>{show(row.conditional_positive_count)}</td>}
        {hasWarning && <td>{warning == null ? '—' : warning ? 'Yes' : 'No'}
          {row.warning_probability != null && ' (' + show(row.warning_probability, percent) + ')'}
          {row.calendar_fallback && ' · calendar fallback'}
        </td>}
      </tr>;
    })}</tbody></table>
  </>;
}

export default function GeneratedSeasonalForecasts({ channel, retry }: { channel: SeasonalChannel; retry: number }) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(channel);
  const [selection, setSelection] = useState({ run: '', model: '', region: '' });
  const catalog = useProduct<{ runs: Run[]; unavailable?: string[] }>(open ? 'generated' : null, retry);
  const run = catalog.data?.runs.find(r => r.id === selection.run) ?? catalog.data?.runs[0];
  const params = new URLSearchParams({ run: run?.id ?? '', channel: group });
  const models = useProduct<{ models: Model[] }>(run ? 'generated/models?' + params : null, retry);
  const model = models.data?.models.find(m => identity(m) === selection.model) ?? models.data?.models[0];
  if (model) {
    for (const [key, value] of Object.entries({ family: model.family, model: model.model_id, scope: model.scope, grain: model.granularity }))
      params.set(key, value);
    if (selection.region) params.set('region', selection.region);
  }
  const series = useProduct<{ region: string; regions: string[]; rows: Point[] }>(model ? 'generated/series?' + params : null, retry);
  const error = catalog.error ?? models.error ?? series.error;
  return <details className="seasonal-generated" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Generated forecasts</summary>
    {open && <>
      {error && <p role="alert">{error}</p>}
      {!!catalog.data?.unavailable?.length && <p role="status">Unavailable bundles: {catalog.data.unavailable.join(', ')}</p>}
      {!error && (!catalog.data || (run && !models.data) || (model && !series.data)) && <p role="status">Loading forecasts…</p>}
      {catalog.data && !run && <p>No generated forecast bundles are available.</p>}
      {run && <>
        <label>Forecast bundle <select value={run.id} onChange={e => setSelection({ run: e.target.value, model: '', region: '' })}>
          {catalog.data?.runs.map(r => <option key={r.id}>{r.id}</option>)}
        </select></label>
        <label>Report group <select value={group} onChange={e => {
          setGroup(e.target.value as SeasonalChannel);
          setSelection({ ...selection, model: '', region: '' });
        }}>
          {Object.entries(seasonalChannels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <p>Archive through {run.through}. Calendar target {run.year}. Rolling issue {run.issue}.</p>
      </>}
      {model && <label>Forecast series <select value={identity(model)} onChange={e => setSelection({ ...selection, model: e.target.value, region: '' })}>
        {models.data?.models.map(m => <option key={identity(m)} value={identity(m)}>{m.model_id} · {m.family} · {m.scope} · {m.granularity}</option>)}
      </select></label>}
      {models.data && !model && <p>This bundle has no forecasts for the selected group.</p>}
      {model?.scope === 'regional' && series.data && <label>H3 cell <select value={series.data.region} onChange={e => setSelection({ ...selection, region: e.target.value })}>
        {series.data.regions.map(cell => <option key={cell}>{cell}</option>)}
      </select></label>}
      {model && series.data && <ForecastTable rows={series.data.rows} family={model.family}/>}
    </>}
  </details>;
}
