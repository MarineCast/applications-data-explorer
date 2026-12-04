import { useEffect, useState } from 'react';
import AtlasDialog from './AtlasDialog';
import { fetchImputation, type ImputationModel } from '../data/imputation';
interface Score { model: string; source: string; target: string; logLoss: number | null; brier: number | null; bias: number | null; records: number | null; dates: number | null; srkw: number | null; transient: number | null; file: string; sha256: string }
interface Fit { rows: Score[]; scope: string }
const summaries: Record<string, string> = {
  'hourly-context': 'Daily context plus known sightings at elapsed-hour and distance windows. Layered context includes 1–72 hours and 2–60 km, before and after the report.',
  'catalog-hourly': 'Hourly context with retained weather/light, ocean or viewshed predictors, or a blended prediction. Missing predictor support is preserved.',
  'specialists': 'Separate SRKW and transient specialists, matched binary controls, and normalized or learned combinations. Raw specialists have separate targets and must not be ranked as a combined probability model.',
  'pooled-improvements': 'Pooled daily-neighbor, contributor/time and boosted model comparisons.',
  'contributor-evidence': 'Source versus contributor context and nearby-sighting comparisons; tentative evidence does not become a known label.',
  'nearby-evidence': 'Known sightings before and after reports, with timing-gap sensitivity comparisons.',
  'historical-regimes': 'Source/time observation regimes, including historical assumed-odds evidence variants. Those multipliers are not empirically calibrated evidence.',
  'rebuilt-viewshed': 'Earlier rebuilt-data baseline and viewshed comparison. Matching evaluation summaries are not available in this table format.',
};
const number = (value: number | null | undefined, digits = 4) => value == null ? '—' : value.toFixed(digits);
type SortKey = 'name' | 'family' | 'run' | 'logLoss' | 'brier' | 'bias' | 'records' | 'dates' | 'srkw' | 'transient';
const columns: [SortKey, string][] = [['name','Model'],['family','Experiment'],['run','Run'],['logLoss','Log loss'],['brier','Brier'],['bias','Bias (pp)'],['records','Reports'],['dates','Dates'],['srkw','SRKW'],['transient','Transient']];
interface Entry { model: ImputationModel; score?: Score }
export default function ImputationFitDialog({models, selected, onSelect, onClose}: {models: ImputationModel[]; selected: string; onSelect: (id:string)=>void; onClose:()=>void}) {
  const [fit, setFit] = useState<Fit | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [source, setSource] = useState('Overall');
  const [sort, setSort] = useState<SortKey>('logLoss');
  const [descending, setDescending] = useState(false);
  const [detail, setDetail] = useState<Entry | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchImputation<Fit>('fit', controller.signal).then(data => {setFit(data); setError('');}).catch(e => {if (!controller.signal.aborted) setError(e.message);});
    return () => controller.abort();
  }, [retry]);
  const entries: Entry[] = models.flatMap(model => {
    const scores = fit?.rows.filter(r=>r.model === model.id && r.source === source) ?? [];
    return (scores.length ? scores : [undefined]).map(score=>({model,score}));
  }).sort((a,b) => {
    const value = ({model,score}: Entry) => sort === 'name' || sort === 'family' || sort === 'run' ? model[sort] : score?.[sort];
    const av = value(a), bv = value(b);
    if (av == null) return bv == null ? 0 : 1;
    if (bv == null) return -1;
    const order = typeof av === 'string' && typeof bv === 'string' ? av.localeCompare(bv) : Number(av) - Number(bv);
    return descending ? -order : order;
  });
  const changeSort = (key: SortKey) => { if (sort === key) setDescending(v=>!v); else {setSort(key);setDescending(false);} };
  return <AtlasDialog title={detail ? 'Model details' : 'Model fit & information'} onClose={onClose}><div className="imputation-fit">
    {detail ? <>
      <button className="imputation-fit-back" onClick={()=>setDetail(null)}>← Back to models</button>
      <h3>{detail.model.name}</h3><p>{summaries[detail.model.family]}</p>
      <p className="imputation-note">{detail.model.family} · {detail.model.run} · {detail.model.scope === 'independent' ? 'Independent one-vs-rest scores' : 'Conditional SRKW / transient weights'}</p>
      <button className="imputation-use-model" onClick={()=>{onSelect(detail.model.id);onClose();}}>Use this model on the map</button>
      <dl className="imputation-fit-facts"><dt>Evaluation source</dt><dd>{source}</dd><dt>Target</dt><dd>{detail.score?.target ?? 'No matching evaluation'}</dd><dt>Log loss</dt><dd>{number(detail.score?.logLoss)}</dd><dt>Brier score</dt><dd>{number(detail.score?.brier)}</dd><dt>Bias (percentage points)</dt><dd>{detail.score?.bias == null ? '—' : number(detail.score.bias * 100,2)}</dd><dt>Reports / dates</dt><dd>{detail.score?.records?.toLocaleString() ?? '—'} / {detail.score?.dates?.toLocaleString() ?? '—'}</dd></dl>
      <p className="imputation-note">Log loss and Brier: lower is better. Bias is signed mean prediction minus observed positive fraction, not a full calibration test. Cross-experiment differences are descriptive; cohorts and validation designs differ.</p>
      {detail.score && <details><summary>Evaluation provenance</summary><p>{fit?.scope}</p><code>{detail.score.file}</code><code>SHA-256 {detail.score.sha256}</code></details>}
    </> : <>
      <div className="imputation-fit-controls"><label>Evaluation source<select aria-label="Evaluation source" value={source} onChange={e=>setSource(e.target.value)}>{['Overall', ...new Set(fit?.rows.map(r=>r.source).filter(s=>s !== 'Overall') ?? [])].map(s=><option key={s}>{s}</option>)}</select></label><span className="imputation-note">Click a column to sort; select a row for model details.</span></div>
      {error ? <p role="alert">{error} <button onClick={()=>setRetry(v=>v+1)}>Retry evaluation</button></p> : !fit ? <p role="status">Loading saved evaluation…</p> : <div className="imputation-fit-scroll"><table><caption>Saved validation · {source}. Cross-experiment comparisons are descriptive. Missing scores: —.</caption><thead><tr>{columns.map(([key,label])=><th key={key} aria-sort={sort === key ? descending ? 'descending' : 'ascending' : 'none'}><button onClick={()=>changeSort(key)}>{label}{sort === key ? descending ? ' ↓' : ' ↑' : ' ↕'}</button></th>)}</tr></thead><tbody>{entries.map(entry=>{const {model,score}=entry;return <tr key={`${model.id}:${score?.target ?? 'missing'}`} aria-selected={model.id === selected} onClick={()=>setDetail(entry)}><td><button onClick={e=>{e.stopPropagation();setDetail(entry);}} aria-label={`Details for ${model.name}`}>{model.name}{model.id === selected ? ' •' : ''}</button><small>{score?.target ?? 'No matching evaluation'}</small></td><td>{model.family}</td><td>{model.run.replace('run-','')}</td><td>{number(score?.logLoss)}</td><td>{number(score?.brier)}</td><td>{score?.bias == null ? '—' : number(score.bias * 100,2)}</td><td>{score?.records?.toLocaleString() ?? '—'}</td><td>{score?.dates?.toLocaleString() ?? '—'}</td><td>{score?.srkw?.toLocaleString() ?? '—'}</td><td>{score?.transient?.toLocaleString() ?? '—'}</td></tr>;})}</tbody></table></div>}
    </>}
  </div></AtlasDialog>;
}
