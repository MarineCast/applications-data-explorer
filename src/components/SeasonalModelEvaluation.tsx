import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown, ChevronUp, Info } from 'lucide-react';
import { useId, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import AtlasDialog from './AtlasDialog';
import LegendInfo from './LegendInfo';
import SeasonalEvaluationCharts from './SeasonalEvaluationCharts';
import SeasonalPeakDiagnostics from './SeasonalPeakDiagnostics';
import { modelLabel, numberText, seasonalChannels, seasonalReferenceId, weightedModelId, weightPercent, type BlendEvaluation,
  type Evaluation, type EvaluationScope, type Granularity, type MapWeights,
  type SeasonalModel, type WeeklyEvaluation, type PeriodEvaluation, type SeasonalDiagnostics, type SeasonalRun } from '../data/seasonal';
import { evaluationMetrics, evaluationScores, replayScoreYears, metricDistance, peerComparison, type ScoreMetric } from '../data/seasonalEvaluation';
import type { MatchedWeekScore } from './RollingForecasts';
import { seasonalGuide } from '../data/seasonalGuide';

const tabs = ['scores', 'diagnostics'] as const;
export type EvaluationTab = typeof tabs[number];
const scoreMetrics = Object.keys(evaluationMetrics) as ScoreMetric[];
const percent = new Intl.NumberFormat(undefined, {style:'percent', maximumFractionDigits:1});
const smallScore = new Intl.NumberFormat(undefined, {notation:'scientific', maximumSignificantDigits:3});
const brierScore = new Intl.NumberFormat(undefined, {maximumFractionDigits:5});
const scopeLabels = {study:'Study-wide', regional:'Across regions'};
const weightedModel = {id:weightedModelId,name:'Weighted average',metrics:[]};
type ScoreColumn = ScoreMetric | 'rank' | 'model';

export type ScoreSort = {column:ScoreColumn; metric:ScoreMetric; descending:boolean};

function ColumnHelp({ label, children }: { label: string; children: ReactNode }) {
  return <LegendInfo label={label} trigger={<>{label}<Info size={13} aria-hidden="true"/></>}>{children}</LegendInfo>;
}

function SortHeader({ label, order, byCoverage, disabled, onSort, children }: {
  label: string; order?: 'ascending' | 'descending'; byCoverage?: boolean; disabled?: boolean;
  onSort: () => void; children?: ReactNode;
}) {
  const Icon = order==='ascending' ? ChevronUp : order==='descending' ? ChevronDown : ChevronsUpDown;
  const description = byCoverage && order
    ? (order==='ascending' ? 'Closest to 90% first' : 'Farthest from 90% first') : undefined;
  return <th scope="col" aria-sort={byCoverage&&order?'other':order}>
    <div className="seasonal-score-header">
      <button type="button" className="seasonal-score-sort" aria-label={`Sort by ${label}`} aria-description={description}
        disabled={disabled} onClick={onSort}>
        {label}<Icon size={14} aria-hidden="true" data-sorted={Boolean(order)}/>
      </button>
      {children&&<LegendInfo label={`About ${label}`}>{children}</LegendInfo>}
    </div>
  </th>;
}

function formatScore(metric:ScoreMetric,value:number) {
  if (metric==='coverage') return percent.format(value);
  if (value>0&&value<.001) return smallScore.format(value);
  return metric==='brier'?brierScore.format(value):numberText(value);
}

function ScoreCell({ metric, value, comparison }: {
  metric: ScoreMetric; value: number | null; comparison: ReturnType<typeof peerComparison>;
}) {
  if (value == null) return <td><span aria-label="Unavailable">—</span></td>;
  const peer = comparison(value);
  const Icon = peer?.better ? ArrowUp : ArrowDown;
  return <td>
    <span className="seasonal-score-value">
      {formatScore(metric,value)}
      {peer && <Icon size={14} strokeWidth={1.5 + 2.5 * peer.strength}
        className={peer.better?'seasonal-score-better':'seasonal-score-worse'} aria-hidden="true"/>}
      {peer && <span className="seasonal-page-title">{peer.better?'Better':'Worse'} than peer median</span>}
    </span>
  </td>;
}

export default function SeasonalModelEvaluation({ run, evaluation, evaluationError, diagnostics, diagnosticsError,
  onRetryDiagnostics, scope, tab, check, dialog, sortPreference, onSortChange, selectedModels, granularity, scorePeriods, weighted, extraModels=[], extraScores=[], extraPeriodScores=[], selectedYears=scorePeriods, rollingLead, matchedWeeks }: {
  run: SeasonalRun; evaluation?: Evaluation; evaluationError?: string;
  diagnostics?: SeasonalDiagnostics; diagnosticsError?: string;
  onRetryDiagnostics: () => void; scope: EvaluationScope;
  matchedWeeks?:MatchedWeekScore[]; rollingLead?:number; sortPreference?:ScoreSort; onSortChange?:(sort:ScoreSort)=>void;
  tab: EvaluationTab; check?: 'peak'|'loss'|'calibration';
  dialog?: {onTab: (tab: EvaluationTab)=>void; onClose: ()=>void};
  granularity: Granularity; scorePeriods: string[];
  weighted?: {weights: MapWeights; data?: BlendEvaluation; error?: string};
  selectedModels: string[]; extraModels?:SeasonalModel[]; extraScores?:WeeklyEvaluation[]; extraPeriodScores?:PeriodEvaluation[]; selectedYears?:string[];
}) {
  const id = useId();
  const [testPeriod, setTestPeriod] = useState('');
  const [inspect,setInspect]=useState('');
  const [localSort, setLocalSort] = useState<ScoreSort>({
    column:scope==='study'?'error':'loss', metric:scope==='study'?'error':'loss', descending:false,
  });
  const sort=sortPreference??localSort;
  const setSort=onSortChange??setLocalSort;
  const hasDiagnosticsTable = scope === 'study';
  const backtests = run.origins.filter(origin=>origin.kind==='retrospective_backtest');
  const activePeriod=backtests.some(o=>o.date===testPeriod)?testPeriod:(scope==='study'?(backtests.filter(o=>scorePeriods.includes(o.date)).at(-1)?.date??backtests.at(-1)?.date):'');
  const diagnosticPeriods = backtests.filter(origin=>!activePeriod || origin.date===activePeriod).map(origin=>origin.date);
  const models = run.models.filter(model=>selectedModels.includes(model.id));
  const applicable = (scope==='study'?run.models:models).filter(model=>!model.availability||(scope==='study'?model.availability.study.length>0:model.availability[scope].includes(granularity)));
  const blend = weighted?.data;
  const scoredModels = weighted ? [...applicable,weightedModel] : applicable;
  const standardScores = evaluationScores(evaluation&&{
    rows:[...evaluation.rows,...(blend?.rows??[])],
    period_rows:[...(evaluation.period_rows??[]),...(blend?.period_rows??[])],
  }, scoredModels, scope, granularity, scorePeriods);
  const replayEvaluation={rows:extraScores,period_rows:extraPeriodScores};
  const rollingYears=replayScoreYears(replayEvaluation,granularity,selectedYears);
  standardScores.push(...evaluationScores(replayEvaluation,extraModels,scope,granularity,rollingYears));
  const matched=(matchedWeeks??[]).filter(r=>r.lead===rollingLead&&selectedYears.includes(r.year+'-01-01'));
  const byYear=new Map(matched.map(r=>[r.year,r]));
  const matchedYears=[...byYear.keys()].sort();
  const roster=[...applicable,...extraModels];
  const replayIds=new Map(extraModels.map(model=>[model.name,model.id]));
  const scores=matchedWeeks?evaluationScores({rows:matched.map(r=>({
    model_id:replayIds.get(r.model)??r.model,scope:'study',forecast_origin:r.year+'-01-01',mae:r.mae,count_rmse:r.rmse,bias:r.bias,
  }))},roster,scope,'weekly',matchedYears.map(y=>y+'-01-01')):standardScores;
  const plotDiagnostics = diagnostics&&{...diagnostics,
    loss_rows:[...diagnostics.loss_rows,...(blend?.loss_rows??[])],
    calibration_rows:[...diagnostics.calibration_rows,...(blend?.calibration_rows??[])],
  };
  const diagnosticRoster=[...run.models.filter(m=>!m.availability||m.availability[scope].includes('weekly')),...(weighted?[weightedModel]:[])];
  const inspected=diagnosticRoster.find(m=>m.id===inspect)??diagnosticRoster.find(m=>selectedModels.includes(m.id))??diagnosticRoster[0];
  const diagnosticModels = scope==='study'?(inspected?[inspected]:[]):weighted ? [...models,weightedModel] : models;
  const metrics = scoreMetrics.filter(metric=>scores.some(row=>row.values[metric] != null) || (scope==='study'&&['error','rmse'].includes(metric)));
  const rankMetric = metrics.includes(sort.metric) ? sort.metric : metrics[0];
  const rankLabel = rankMetric && evaluationMetrics[rankMetric].label.toLowerCase();
  const orderColumn = sort.column==='rank' || sort.column==='model' ? sort.column : rankMetric;
  const descending = sort.column===orderColumn && sort.descending;
  const direction = descending ? -1 : 1;
  const orderFor = (column: ScoreColumn) =>
    orderColumn===column ? (descending?'descending':'ascending') : undefined;
  const sortBy = (column: ScoreColumn) => setSort({
    column, descending: column===orderColumn && !descending,
    metric: column==='rank' || column==='model' ? sort.metric : column,
  });
  const distances = scores.map(({values})=>{
    const score = rankMetric ? values[rankMetric] : null;
    return score == null ? Infinity : metricDistance(rankMetric, score);
  });
  const ranked = scores.map((row,index)=>({
    ...row, distance:distances[index],
    rank:Number.isFinite(distances[index]) ? 1+distances.filter(value=>value<distances[index]-1e-12).length : null,
  })).sort((a,b)=>{
    const byName = modelLabel(a.model).localeCompare(modelLabel(b.model));
    if (orderColumn==='model') return direction*byName;
    if (a.rank==null || b.rank==null) return Number(a.rank==null)-Number(b.rank==null) || byName;
    const gap = orderColumn==='rank' ? a.rank-b.rank : a.distance-b.distance;
    return direction*gap || byName;
  });
  const comparisons = Object.fromEntries(metrics.map(metric=>[metric,peerComparison(metric,scores.map(row=>row.values[metric]))]));
  const scoredCount = ranked.filter(row=>row.rank != null).length;
  const leaders = ranked.filter(row=>row.rank===1);
  const changeTab = (event: KeyboardEvent<HTMLButtonElement>) => {
    const {key} = event;
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(key)) return;
    event.preventDefault();
    const next = key==='Home' ? tabs[0] : key==='End' ? tabs[1] : tab==='scores' ? tabs[1] : tabs[0];
    dialog?.onTab(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };

  const header =
    <div className="seasonal-evaluation-nav">
      <div className="seasonal-evaluation-tabs" role="tablist" aria-label="Model evaluation">
        {tabs.map(item=><button type="button" key={item} id={`${id}-${item}`} role="tab"
          aria-controls={`${id}-panel`} aria-selected={tab===item} tabIndex={tab===item?0:-1}
          onClick={()=>dialog?.onTab(item)} onKeyDown={changeTab}>{item==='scores'?'Model scores':'Diagnostics'}</button>)}
      </div>
      <span className="seasonal-evaluation-scope">{run.channel&&run.channel!=='all_reports'&&`${seasonalChannels[run.channel]} · `}{scopeLabels[scope]}</span>
    </div>;
  const content = <div className="seasonal-evaluation" id={`${id}-panel`}
    role={dialog?'tabpanel':undefined} aria-labelledby={dialog?`${id}-${tab}`:undefined}>
      {tab==='diagnostics'&&<div className="seasonal-diagnostics-filters">
        <label>Test period
          <select value={activePeriod} onChange={event=>setTestPeriod(event.currentTarget.value)}>
            {scope!=='study'&&<option value="">All backtests</option>}
            {backtests.map(origin=><option key={origin.date} value={origin.date}>{origin.date.slice(0,4)}</option>)}
          </select>
        </label>
        {scope==='study'&&<>
          <label>Inspect model <select aria-label="Inspect model" value={inspected?.id??''} onChange={e=>setInspect(e.target.value)}>{diagnosticRoster.map(m=><option key={m.id} value={m.id}>{modelLabel(m)}</option>)}</select></label>

        </>}
      </div>}
      {tab==='diagnostics'&&granularity!=='weekly'&&<p className="seasonal-evaluation-note">
        Loss, calibration, and seasonal peak estimates use the native weekly backtests.
      </p>}
      {weighted&&(scope!=='study'||tab==='diagnostics')&&<p className="seasonal-evaluation-note">
        <strong>Weighted average</strong> · {Object.entries(weighted.weights).filter(([,weight])=>weight>0)
          .map(([model,weight])=>`${model} ${weightPercent.format(weight)}`).join(' · ')}
        {!blend&&!weighted.error&&<span role="status"> · Scoring weighted forecast…</span>}
        {weighted.error&&<span role="alert"> · {weighted.error}</span>}
      </p>}
      {tab==='scores'?<>
        {!matchedWeeks&&evaluationError&&<p role="alert">{evaluationError}</p>}
        {!matchedWeeks&&!evaluation&&!evaluationError&&<p role="status">Loading backtest scores…</p>}
        {(matchedWeeks||evaluation)&&<>
          {scope!=='study'&&<p className="seasonal-evaluation-summary" aria-live="polite">
            {scorePeriods.length===0 ? 'The selected forecast years have no scored backtests.'
              : scoredCount===1 ? <><strong>{modelLabel(leaders[0].model)}</strong> is the only model scored on {rankLabel}.</>
              : leaders.length===1 ? <><strong>{modelLabel(leaders[0].model)}</strong> leads on {rankLabel}.</>
              : leaders.length>1 ? <>Tied on {rankLabel}. <strong>{leaders.map(row=>row.model.id).join(', ')}</strong></>
              : 'No matching backtest scores are available.'}

          </p>}
          {(scope==='study'||scorePeriods.length>0)&&<div className="seasonal-evaluation-scroll" role="region" aria-label="Ranked backtest scores" tabIndex={0}>
            <table aria-label="Backtest model rankings" aria-describedby={metrics.length>0?`${id}-peer`:undefined}>
              {scope==='study'&&<caption>{seasonalChannels[run.channel??'all_reports']} · {matchedWeeks?`Matched weeks · ${rollingLead}-week lead`:granularity} · {selectedYears.map(y=>y.slice(0,4)).join(', ')}</caption>}
              <thead><tr>
                <SortHeader label="Rank" order={orderFor('rank')} disabled={!rankMetric} onSort={()=>sortBy('rank')}>
                  <p>{matchedWeeks?'Ranks use the selected metric on identical target weeks at the chosen forecast lead.':'Ranks use the selected metric on the saved development backtests. Projections are unscored.'}</p>
                  <p>{scope==='regional'?'Weekly regional scores weight each region equally. ':'Study-wide counts deduplicate report group-days across the study area. '}Run <code>{run.run_id}</code></p>
                </SortHeader>
                <SortHeader label="Model" order={orderFor('model')} onSort={()=>sortBy('model')}/>
                {metrics.map(metric=><SortHeader key={metric} label={evaluationMetrics[metric].label}
                  order={orderFor(metric)} byCoverage={metric==='coverage'} onSort={()=>sortBy(metric)}>
                  {evaluationMetrics[metric].help}
                </SortHeader>)}
              </tr></thead>
              <tbody>{ranked.map(({model,values,rank})=>{
                const guide = seasonalGuide[model.id];
                const isWeighted = model.id===weightedModelId;
                return <tr key={model.id} data-leader={rank===1}>
                  <td>{rank ?? '—'}</td>
                  <th scope="row"><ColumnHelp label={modelLabel(model)}>
                    {guide&&<><strong>{guide.title}</strong><p>{guide.detail}</p><p>{guide.caution}</p></>}
                    {isWeighted&&<p>Uses the selected weights to combine count distributions, then scores the combined forecast against the archive.</p>}
                    {!guide&&!isWeighted&&<p>{model.name}</p>}
                  </ColumnHelp>{scope==='study'&&model.id===seasonalReferenceId&&
                    <small className="seasonal-reference-label">Study-wide reference</small>}</th>
                  {metrics.map(metric=><ScoreCell key={metric} metric={metric} value={values[metric]} comparison={comparisons[metric]}/>)}
                </tr>;
              })}</tbody>
            </table>
          </div>}
          {metrics.length>0&&<p className="seasonal-evaluation-note" id={`${id}-peer`}>
            <span className="seasonal-score-better">↑</span> Better and <span className="seasonal-score-worse">↓</span> worse than the peer median. Heavier arrows indicate a larger gap. Overall scores weight backtest years equally. {matchedWeeks&&<>All models use the same complete target weeks at this lead. {matchedYears.map(y=>{
              const fold=byYear.get(y)!;
              return <span key={y}>{y} · {fold.weeks} weeks ({fold.first_week} to {fold.last_week}, week starting). </span>;
            })}{selectedYears.filter(y=>!byYear.has(Number(y.slice(0,4)))).map(y=><span key={y}>No matched weeks for {y.slice(0,4)}. </span>)}</>}
            {!matchedWeeks&&scope==='study'&&extraModels.length>0&&<>January catalog scores use {scorePeriods.map(y=>y.slice(0,4)).join(', ')||'no selected backtests'}. Replay scores use {rollingYears.map(y=>y.slice(0,4)).join(', ')||'no selected backtests'} and complete target periods. {rollingLead!=null&&<>Rolling models forecast {rollingLead} {rollingLead===1?'week':'weeks'} ahead. </>}A dash means no retained score.</>}
          </p>}
        </>}
      </>:<>
        {diagnosticsError&&<div className="seasonal-diagnostics-error">
          <p role="alert">{diagnosticsError}</p>
          <button type="button" onClick={onRetryDiagnostics}>Retry diagnostics</button>
        </div>}
        {!diagnostics&&!diagnosticsError&&<p role="status">Loading backtest diagnostics…</p>}
        {scope==='study'&&inspected&&check==='loss'&&<p className="seasonal-evaluation-note">Weekly count MAE · {numberText((inspected.id===weightedModelId?blend:evaluation)?.rows.find(r=>r.scope===scope&&r.model_id===inspected.id&&r.forecast_origin.slice(0,10)===activePeriod)?.mae??null)} report-group-days. Probability checks require a retained count distribution.</p>}
        {plotDiagnostics&&<>
          {(!hasDiagnosticsTable||check!=='peak')&&<SeasonalEvaluationCharts only={hasDiagnosticsTable&&(check==='loss'||check==='calibration')?check:undefined} diagnostics={plotDiagnostics} models={diagnosticModels} scope={scope} origins={diagnosticPeriods}/>}
          {hasDiagnosticsTable&&(check==='peak'||!check)&&<SeasonalPeakDiagnostics models={diagnosticModels} origins={diagnosticPeriods}
            rows={plotDiagnostics.peak_rows && [...plotDiagnostics.peak_rows,...(blend?.peak_rows??[])]}/>}
        </>}
      </>}
  </div>;
  return dialog
    ? <AtlasDialog title="Model information" onClose={dialog.onClose} header={header}>{content}</AtlasDialog>
    : content;
}
