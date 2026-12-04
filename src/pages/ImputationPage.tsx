import ModelOverlay from '../components/ModelOverlay';
import { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, X, RotateCcw, Info } from 'lucide-react';
import ImputationTimeStepper from '../components/ImputationTimeStepper';
import ImputationFitDialog from '../components/ImputationFitDialog';
import { dateNumber, dateText, timeSlice, type TimeGrain } from '../data/imputationTime';
import ImputationMap from '../components/ImputationMap';
import { category, colors, fetchImputation, type Focus, type ImputationModel, type Observation, type WeightResult } from '../data/imputation';
import './ImputationPage.css';
const percent = (value: number | null | undefined) => value == null ? 'Unavailable' : `${(value * 100).toFixed(1)}%`;
export default function ImputationPage() {
  const [controlsCollapsed,setControlsCollapsed]=useState(false);
  const [timelineCollapsed,setTimelineCollapsed]=useState(false);
  const [models, setModels] = useState<ImputationModel[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [model, setModel] = useState('hourly-context:hourly_layered');
  const [result, setResult] = useState<WeightResult | null>(null);
  const [baseError, setBaseError] = useState('');
  const [weightError, setWeightError] = useState('');
  const error = baseError || weightError;
  const [retry, setRetry] = useState(0);
  const [focus, setFocus] = useState<Focus>('both');
  const [source, setSource] = useState('all');
  const [unknownOnly, setUnknownOnly] = useState(false);
  const [showFit, setShowFit] = useState(false);
  const [grain, setGrain] = useState<TimeGrain>('range');
  const [cursor, setCursor] = useState<number | null>(null);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchImputation<{ models: ImputationModel[]; default: string }>('catalog', controller.signal), fetchImputation<{ rows: Observation[] }>('observations', controller.signal)])
      .then(([catalog, data]) => { setModels(catalog.models); setObservations(data.rows); setBaseError(''); })
      .catch(e => { if (!controller.signal.aborted) setBaseError(String(e.message)); });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    const controller = new AbortController();
    fetchImputation<WeightResult>(`weights?model=${encodeURIComponent(model)}`, controller.signal)
      .then(value => { setResult(value); setWeightError(''); })
      .catch(e => { if (!controller.signal.aborted) setWeightError(String(e.message)); });
    return () => controller.abort();
  }, [model, retry]);
  const active = models.find(m => m.id === model);
  const weights = useMemo(() => new Map((result?.model === model ? result.rows : []).map(r => [r.event_id, r])), [result, model]);
  const extent = useMemo(() => {
    const dates = observations.flatMap(r => r.native_date ? [dateNumber(r.native_date)] : []).filter(Number.isFinite);
    return dates.length ? [Math.min(...dates), Math.max(...dates)] as const : [dateNumber('2009-01-01'), dateNumber('2026-11-06')] as const;
  }, [observations]);
  const start = Math.max(extent[0], range?.[0] ?? extent[0]), end = Math.min(extent[1], range?.[1] ?? extent[1]);
  const slice = timeSlice(cursor ?? start, grain, start, end);
  const [viewStart, viewEnd] = slice;
  const rows = useMemo(() => observations.filter(r => r.native_date && dateNumber(r.native_date) >= viewStart && dateNumber(r.native_date) <= viewEnd && (source === 'all' || r.source === source) && (!unknownOnly || r.ecotype_detail === 'UNKNOWN')), [observations, viewStart, viewEnd, source, unknownOnly]);
  const counts = useMemo(() => {
    let known = 0, predicted = 0, uncertain = 0, unscored = 0;
    for (const r of rows) {
      if (r.ecotype_detail !== 'UNKNOWN') known++;
      else if (category(r, weights.get(r.event_id)) === 'unknown') unscored++;
      else { predicted++; if (category(r, weights.get(r.event_id)) === 'uncertain') uncertain++; }
    }
    return { known, predicted, uncertain, unscored };
  }, [rows, weights]);
  const point = rows.find(r => r.event_id === selected);
  const weight = point?.ecotype_detail === 'UNKNOWN' ? weights.get(point.event_id) : undefined;
  const ready = result?.model === model;
  const sources = [...new Set(observations.map(r => r.source))].sort();
  const undated = observations.filter(r => !r.native_date).length;
  return <main className="imputation-page" data-controls-collapsed={controlsCollapsed} data-timeline-collapsed={timelineCollapsed}>
    <ImputationMap rows={rows} weights={weights} focus={focus} onSelect={setSelected} />
    <ModelOverlay kind="controls" className="imputation-panel" collapsed={controlsCollapsed} onToggle={()=>setControlsCollapsed(v=>!v)}>
      <div className="imputation-kicker"><SlidersHorizontal size={15} /> MODEL EXPLORER <span>RESEARCH</span></div>
      <h1>Ecotype imputation</h1>
      <p className="imputation-intro">Explore what the unknown reports might be.</p>
      <label className="imputation-label" htmlFor="imputation-model">Imputation model</label>
      <select id="imputation-model" value={model} onChange={e => setModel(e.target.value)}>
        {!models.length && <option value={model}>Loading models…</option>}
        {[...new Set(models.map(m => m.family))].map(family => <optgroup key={family} label={family.replaceAll('-', ' ')}>{models.filter(m => m.family === family).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>)}
      </select>
      <button className="imputation-fit-button" onClick={() => setShowFit(true)}><Info size={14} /> Model fit & information</button>
      <div className="imputation-run">{active?.run.replace('run-', '')} · {active?.scope === 'independent' ? 'Independent scores' : 'SRKW / transient weights'}</div>
      <label className="imputation-label" htmlFor="imputation-source">Source</label>
      <select id="imputation-source" value={source} onChange={e => setSource(e.target.value)}><option value="all">All sources</option>{sources.map(s => <option key={s}>{s}</option>)}</select>
      {ready && result.outputBinding !== 'verified' && <p className="imputation-note">Unverified weights. This run has no recorded output checksum.</p>}
      {ready && result.sightingsSnapshotMatches === false && <p className="imputation-note">Earlier or unverified input snapshot. Matching unknown reports retain saved weights; unmatched reports stay unknown.</p>}
      <span className="imputation-label">Map emphasis</span>
      <div className="imputation-tabs" role="group" aria-label="Map emphasis">{(['both', 'srkw', 'transient', 'uncertain'] as const).map(f => <button key={f} aria-pressed={focus === f} onClick={() => setFocus(f)}>{ {both: 'All', srkw: 'SRKW', transient: 'Transient', uncertain: 'Uncertain'}[f]}</button>)}</div>
      <label className="imputation-check"><input type="checkbox" checked={unknownOnly} onChange={e => setUnknownOnly(e.target.checked)} /> Only originally unknown reports</label>
      <div className="imputation-stats"><div><strong>{rows.length.toLocaleString()}</strong><span>{grain === 'range' ? 'reports in range' : 'reports in period'}</span></div><div><strong>{ready ? counts.predicted.toLocaleString() : '…'}</strong><span>with imputed weights</span></div></div>
      <div className="imputation-legend">{([['srkw', 'SRKW'], ['transient', 'Transient'], ['uncertain', 'Uncertain prediction'], ['unknown', 'Unknown · no weight'], ['other', 'Observed NRKW / mixed']] as const).map(([key, label]) => <span key={key}><i style={{ background: colors[key] }} />{label}</span>)}</div>
      <div className="imputation-symbols"><span>● Observed</span><span>◯ Predicted · original label unknown</span></div>
      <p className="imputation-note">Uncertain: either weight is 40–60%, or independent scores conflict. Emphasis fades other reports; it does not remove them.</p>
      <details><summary><Info size={14} /> About these results</summary><p>Retrospective imputation of unknown reports, not presence forecasts or held-out test cases. Saved ensemble means span the available history; this page does not refit models.</p><p>Conditional weights sum to one across SRKW and transient. Independent specialist scores need not. Other ecotypes are not inferred. Uncertain predictions are distinct from observed mixed reports.</p><p>{undated} undated reports are excluded from the timeline. {counts.unscored.toLocaleString()} unknown reports in range have no weights in this run. Source reports may describe the same encounter. Reports without valid coordinates cannot be mapped.</p>{ready && <><p>Run status: {result.runStatus}</p><code>{result.file}</code><p>{result.outputBinding === 'verified' ? 'Output SHA-256 verified against run manifest' : 'Local output SHA-256'}</p><code>{result.sha256}</code></>}</details>
    </ModelOverlay>
    {!ready && !error && <div className="imputation-status" role="status">Loading model weights…</div>}
    {error && <div className="imputation-status" role="alert">{error}<button onClick={() => setRetry(v => v + 1)}>Retry</button></div>}
    {point && <aside className="imputation-inspector"><button className="imputation-close" aria-label="Close report details" onClick={() => setSelected(null)}><X size={18} /></button><span className="imputation-kicker">REPORT DETAILS</span><h2>{point.source}</h2><p>{point.native_date}</p><div className="imputation-observed">Observed label <strong>{point.ecotype_detail}</strong></div>{point.ecotype_detail === 'UNKNOWN' && <><div className="imputation-probability"><span>SRKW <strong>{percent(weight?.srkw)}</strong></span><span>Transient <strong>{percent(weight?.transient)}</strong></span></div>{weight && <div className="imputation-bars"><div style={{ width: `${(weight.srkw ?? 0) * 100}%`, background: colors.srkw }} /><div style={{ width: `${(weight.transient ?? 0) * 100}%`, background: colors.transient }} /></div>}<p className="imputation-note">{active?.scope === 'independent' ? 'Independent one-vs-rest scores. These are not complementary probabilities.' : 'Conditional SRKW / transient weights. The observed label remains unknown.'}</p></>}<p className="imputation-note">{point.latitude?.toFixed(4)}, {point.longitude?.toFixed(4)}</p><code>{point.event_id}</code></aside>}
    {showFit && <ImputationFitDialog models={models} selected={model} onSelect={setModel} onClose={() => setShowFit(false)} />}
    <ModelOverlay kind="timeline" className="imputation-timeline" collapsed={timelineCollapsed} onToggle={()=>setTimelineCollapsed(v=>!v)}>
      <div className="imputation-timeline-title"><span className="imputation-kicker">OBSERVATION WINDOW</span><button onClick={() => { setRange(null); setGrain('range'); setCursor(null); }} title="Reset to full history"><RotateCcw size={13} /> All time</button></div>
      <div className="imputation-dates"><label>Start <input aria-label="Start date" type="date" min={dateText(extent[0])} max={dateText(end)} value={dateText(start)} onChange={e => { if(e.target.value) setRange([Math.min(dateNumber(e.target.value), end), end]); }} /></label><span>{Math.round(end - start + 1).toLocaleString()} days · inclusive</span><label>End <input aria-label="End date" type="date" min={dateText(start)} max={dateText(extent[1])} value={dateText(end)} onChange={e => { if(e.target.value) setRange([start, Math.max(start, dateNumber(e.target.value))]); }} /></label></div>
      <div className="imputation-slider"><div className="imputation-track" /><div className="imputation-selected-track" style={{ left: `${100 * (start - extent[0]) / Math.max(1, extent[1] - extent[0])}%`, right: `${100 * (extent[1] - end) / Math.max(1, extent[1] - extent[0])}%` }} /><input type="range" aria-label="Range start" min={extent[0]} max={extent[1]} value={start} onChange={e => setRange([Math.min(Number(e.target.value), end), end])} /><input type="range" aria-label="Range end" min={extent[0]} max={extent[1]} value={end} onChange={e => setRange([start, Math.max(start, Number(e.target.value))])} /></div>
      <ImputationTimeStepper key={`${grain}:${start}:${end}`} grain={grain} window={[start, end]} slice={slice} onGrain={value => { setGrain(value); setCursor(start); }} onCursor={setCursor} />
      <div className="imputation-ticks"><span>{dateText(extent[0]).slice(0, 4)}</span><span>Drag either handle to pin your date range</span><span>{dateText(extent[1]).slice(0, 4)}</span></div>
    </ModelOverlay>
  </main>;
}
