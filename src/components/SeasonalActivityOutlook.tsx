import { useState } from 'react';
import { modelLabel, numberText, type ForecastRow, type Granularity, type SeasonalModel } from '../data/seasonal';

import { allOrcasAdjustmentId, allOrcasOutlookId, outlookSources } from '../data/seasonalRolling';

interface Props {
  models: SeasonalModel[];
  rows: ForecastRow[];
  date: string;
  onDate: (date: string) => void;
  granularity: Granularity;
  channel: string;
  lead: number;
  onLead?: (lead:number) => void;
}

export default function SeasonalActivityOutlook({models, rows, date, onDate, granularity, channel, lead, onLead}: Props) {
  const [preferred, setPreferred] = useState('');
  const ids = new Set(models.map(model => model.id));
  const supported = rows.filter(row => ids.has(row.model_id) && row.region === 'study');
  const dates = [...new Set(supported.map(row => row.valid_start.slice(0, 10)))].sort();
  if (!dates.length) return null;
  const selectedDate = dates.includes(date) ? date : dates[0];
  const period = supported.filter(row => row.valid_start.startsWith(selectedDate));
  const available = models.filter(model => supported.some(row => row.model_id === model.id));
  const selected = available.find(model => model.id === preferred)?.id
    ?? available.find(model => outlookSources(model.id,lead))?.id
    ?? period.find(row => row.positive_week_probability != null)?.model_id ?? period[0].model_id;
  const row = period.find(item => item.model_id === selected);
  const weekly = granularity === 'weekly';
  const probability = weekly ? row?.positive_week_probability : null;
  const observed = row?.archive_observed_count ?? row?.observed_count;
  const observedDays = row?.archive_calendar_days ?? row?.calendar_days;
  const range = row && row.lower_rate != null && row.upper_rate != null
    ? `${numberText(row.lower_rate * row.calendar_days)}–${numberText(row.upper_rate * row.calendar_days)}` : 'Unavailable';
  const sources = outlookSources(selected,lead);
  const compareCounts = lead!==1 && (selected===allOrcasOutlookId || selected===allOrcasAdjustmentId);
  const otherId = selected===allOrcasOutlookId ? allOrcasAdjustmentId : allOrcasOutlookId;
  const other = compareCounts ? period.find(item=>item.model_id===otherId) : undefined;
  const source = (field: 'chance' | 'count' | 'active') => sources && <small className="seasonal-outlook-source">{sources[field]}</small>;
  const rolling = selected.startsWith('rolling-') || selected === 'blend-a3-rolling-4w';
  return <section className="seasonal-outlook" aria-label="Region-wide activity outlook">
    <header><h2>Region-wide activity outlook</h2>
      <label>Forecast model <select value={selected} onChange={event => setPreferred(event.target.value)}>
        {available.map(model => <option key={model.id} value={model.id}>{modelLabel(model)}</option>)}
      </select></label>
      {onLead && <label>Outlook lead <select value={lead} onChange={event=>onLead(Number(event.target.value))}>
        {[1,2,4].map(n=><option key={n} value={n}>{n} {n===1?'week':'weeks'} ahead</option>)}
      </select></label>}
      <label>Period starting <select value={selectedDate} onChange={event => onDate(event.target.value)}>
        {dates.map(day => <option key={day}>{day}</option>)}
      </select></label>
    </header>
    <p>{channel} · {sources ? `${row?.issued_rolling ? 'Issued forecast' : 'Historical replay'} · Week ${lead}` : rolling ? `Rolling forecast · Week ${lead}` : 'January outlook'}{row ? ` · ${row.calendar_days} calendar days` : ''}</p>
    {row ? <dl>
      <div><dt>Chance of any report</dt><dd>{probability == null ? 'Unavailable' : new Intl.NumberFormat(undefined, {style:'percent', maximumFractionDigits:1}).format(probability)}{source('chance')}</dd></div>
      <div><dt>Expected group-days</dt><dd>{numberText(row.expected_count)}{source('count')}</dd></div>
      {other && <div><dt>Expected group-days</dt><dd>{numberText(other.expected_count)}<small className="seasonal-outlook-source">{outlookSources(otherId,lead)?.count}</small></dd></div>}
      <div><dt>Group-days if active</dt><dd>{numberText(weekly ? row.conditional_positive_count : null)}{source('active')}</dd></div>
      <div><dt>90% predictive range</dt><dd>{range}</dd></div>
      <div><dt>Observed group-days</dt><dd>{numberText(observed)}{observed != null && observedDays !== row.calendar_days && <small> over {observedDays} days</small>}</dd></div>
    </dl> : <p>This model has no saved forecast for this period.</p>}
    <small>A group reported on one day counts once across the whole region. {other ? 'The two expected counts forecast the same target week.' : sources && lead!==1 ? `The expected count comes directly from the ${sources.count.split(' · ')[0].toLowerCase()}.` : 'Chance and active-week counts require a weekly model with saved probabilities.'}</small>
  </section>;
}
