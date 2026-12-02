import { Activity, CalendarDays, ChartNoAxesCombined, Target } from 'lucide-react';
import { useId, useState } from 'react';
import { fetchSeasonalSeries, modelLabel, query, seasonalChannels, supportsForecast, weightedModelId, type BlendEvaluation, type MapWeights, type SeasonalDiagnostics, type SeasonalModel, type SeasonalRun } from '../data/seasonal';
import { matchedBlend } from '../data/seasonalRolling';
import type { RollingResult } from './RollingForecasts';
import type { ClassicalResult } from './ClassicalBacktests';
import useProduct from '../hooks/useSeasonalProduct';
import SeasonalSelectionPicker from './SeasonalSelectionPicker';
import SeasonalEvaluationCharts from './SeasonalEvaluationCharts';
import SeasonalPeakDiagnostics from './SeasonalPeakDiagnostics';
import DiagnosticWeeklyCounts, { type CountCase } from './DiagnosticWeeklyCounts';

const diagnosticChecks = [
  {id:'error',label:'Weekly error',icon:Activity},
  {id:'loss',label:'Weekly surprises',icon:ChartNoAxesCombined},
  {id:'calibration',label:'Probability calibration',icon:Target},
  {id:'peak',label:'Peak timing',icon:CalendarDays},
] as const;
type DiagnosticCheck = typeof diagnosticChecks[number]['id'];

const expanding: SeasonalModel = {id:'january-expanding',name:'January Prophet · expanding history',point_only:true,metrics:[]};
const weighted: SeasonalModel = {id:weightedModelId,name:'Weighted average',metrics:[]};
const rollingModels: SeasonalModel[] = [
  {id:'rolling-prophet',name:'Rolling Prophet',point_only:true,metrics:[]},
  {id:'rolling-mean',name:'Rolling four-week mean',point_only:true,metrics:[]},
  matchedBlend,
];
type Family = 'january'|'rolling';
export type DiagnosticSelection = {
  family:Family; check:DiagnosticCheck; chosenYear:string; choices:Partial<Record<Family,string[]>>;
};

export default function SeasonalStudyDiagnostics({run,rolling,classical,diagnostics,error,retry,blend,weights,initialYear,lead,setLead,selection,onChange}:{
  run:SeasonalRun; rolling?:RollingResult; classical?:ClassicalResult; diagnostics?:SeasonalDiagnostics; error?:string;
  retry:()=>void; blend?:BlendEvaluation; weights?:MapWeights; initialYear?:string; selection:DiagnosticSelection; onChange:(selection:DiagnosticSelection)=>void; lead:number; setLead:(n:number)=>void;
}) {
  const label=useId();
  const {family,check,chosenYear,choices}=selection;
  const [seriesRetry,setSeriesRetry]=useState(0);
  const january=family==='january';
  const rollingHistory=rolling?.history??[];
  const catalogYears=run.origins.filter(o=>o.kind==='retrospective_backtest'||o.date===run.archive_observations?.origin).map(o=>o.date.slice(0,4));
  const classicalWeeks=classical?.periods?.filter(r=>r.granularity==='weekly')??[];
  const years=[...new Set(january?[...catalogYears,...classicalWeeks.map(r=>String(r.year))]:rollingHistory.map(r=>String(r.year)))].sort().reverse();
  const preferred=chosenYear||initialYear?.slice(0,4);
  const year=preferred&&years.includes(preferred)?preferred:years[0];
  const origin=year+'-01-01';
  const native=catalogYears.includes(year);
  const early=classicalWeeks.filter(r=>String(r.year)===year);
  const roster=january?[
    ...run.models.filter(m=>native?supportsForecast(m,'study','weekly',[origin]):early.some(r=>r.model===m.id)),
    ...(rollingHistory.some(r=>r.model===expanding.name&&String(r.year)===year)?[expanding]:[]),
    ...(weights&&native?[weighted]:[]),
  ]:rollingModels.filter(m=>rollingHistory.some(r=>r.model===m.name&&String(r.year)===year&&r.lead===lead));
  const ids=choices[family];
  const models=ids===undefined?roster.slice(0,1):roster.filter(m=>ids.includes(m.id));
  const catalogIds=models.filter(m=>run.models.some(candidate=>candidate.id===m.id)).map(m=>m.id);
  const contributors=models.some(m=>m.id===weightedModelId)?Object.entries(weights??{}).filter(([,w])=>w>0):[];
  const requestIds=[...new Set([...catalogIds,...contributors.map(([id])=>id)])];
  const path=check==='error'&&january&&native&&requestIds.length?`series?${query({run:run.run_id,region:'study',granularity:'weekly',origin,model:requestIds[0],models:requestIds.join(',')})}`:null;
  const series=useProduct(path,seriesRetry,fetchSeasonalSeries);
  const cases:CountCase[]=[];
  const byPeriod=new Map<string,Map<string,CountCase>>();
  for(const r of series.data?.rows??[]){
    const observed=r.observed_count??(r.archive_calendar_days===r.calendar_days?r.archive_observed_count:null);
    if(observed==null||r.expected_count==null||!r.valid_start.startsWith(year))continue;
    const point={id:r.model_id,date:r.valid_start.slice(0,10),observed,expected:r.expected_count};
    if(catalogIds.includes(r.model_id))cases.push(point);
    if(contributors.length){
      const key=r.valid_start+'/'+r.valid_end;
      const group=byPeriod.get(key)??new Map<string,CountCase>();
      group.set(r.model_id,point);
      byPeriod.set(key,group);
    }
  }
  for(const group of byPeriod.values()){
    const first=group.get(contributors[0][0]);
    if(first&&contributors.every(([id])=>group.get(id)?.observed===first.observed)){
      cases.push({...first,id:weightedModelId,expected:contributors.reduce((sum,[id,w])=>sum+w*group.get(id)!.expected,0)});
    }
  }
  if(january&&!native)for(const r of early)if(catalogIds.includes(r.model))
    cases.push({id:r.model,date:r.valid_start.slice(0,10),observed:r.observed_count,expected:r.expected_count});
  for(const model of models.filter(m=>m.id===expanding.id||!january)){
    for(const r of rollingHistory.filter(r=>r.model===model.name&&r.lead===(january?1:lead)&&String(r.year)===year))
      cases.push({id:model.id,date:r.target_start,observed:r.observed_count,expected:r.expected_count});
  }
  const distributions=diagnostics&&{...diagnostics,loss_rows:[...diagnostics.loss_rows,...(blend?.loss_rows??[])],
    calibration_rows:[...diagnostics.calibration_rows,...(blend?.calibration_rows??[])],peak_rows:[...(diagnostics.peak_rows??[]),...(blend?.peak_rows??[])]};
  const saved=check==='peak'?distributions?.peak_rows:check==='loss'?distributions?.loss_rows:distributions?.calibration_rows;
  const missing=models.filter(m=>!saved?.some(r=>r.scope==='study'&&r.model_id===m.id&&r.forecast_origin.slice(0,10)===origin));
  return <section className="study-diagnostics" aria-label="Forecast diagnostics">
    <header className="study-diagnostics-header"><h2>Forecast diagnostics</h2><span>{seasonalChannels[run.channel??'all_reports']}</span></header>
    <div className="study-diagnostic-choices" role="group" aria-label="Diagnostic check">
      {diagnosticChecks.map(({id,label,icon:Icon})=><button key={id} type="button" aria-pressed={check===id} onClick={()=>onChange({...selection,check:id})}><Icon size={17} aria-hidden="true"/>{label}</button>)}
    </div>
    <div className="study-diagnostic-controls">
      <label>Forecast type<select value={family} onChange={e=>onChange({...selection,family:e.target.value as Family})}><option value="january">January forecast</option><option value="rolling">Rolling forecast</option></select></label>
      <div className="diagnostic-model-field"><span id={label}>Models to compare</span>
        <SeasonalSelectionPicker labelId={label} groupLabel="Diagnostic models" selectAllLabel="Select all" allowEmpty
          selected={models.map(m=>m.id)} options={roster.map(m=>({id:m.id,name:modelLabel(m),content:modelLabel(m)}))}
          summary={models.length===1?modelLabel(models[0]):models.length?models.length+' models selected':'Choose models'}
          onChange={next=>onChange({...selection,choices:{...choices,[family]:next}})}/>
      </div>
      <label>Year<select value={year??''} onChange={e=>onChange({...selection,chosenYear:e.target.value})}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
      {!january&&<label>Forecast lead<select value={lead} onChange={e=>setLead(Number(e.target.value))}>{[1,2,4].map(n=><option key={n} value={n}>{n} {n===1?'week':'weeks'} ahead</option>)}</select></label>}
    </div>
    {!roster.length?<p role="status">No saved models for this selection.</p>:!models.length?<p>Choose one or more models to see this check.</p>
      :check==='error'||(!january&&check==='peak')?<>{path&&series.error?<p role="alert">{series.error} <button onClick={()=>setSeriesRetry(n=>n+1)}>Retry weekly errors</button></p>
        :path&&!series.data?<p role="status">Loading weekly errors…</p>:<DiagnosticWeeklyCounts cases={cases} models={models} peak={check==='peak'}/>}</>
      :!january?<p>Rolling forecasts retain weekly point estimates. {check==='loss'?'Weekly surprises':'Probability calibration'} requires a saved count distribution. Weekly error and Peak timing are available for rolling models.</p>
      :error?<p role="alert">{error} <button onClick={retry}>Retry diagnostics</button></p>
      :!distributions?<p role="status">Loading backtest diagnostics…</p>:<>
        {missing.length>0&&<p>No saved {check==='peak'?'peak timing':check==='loss'?'predictive loss':'calibration'} for {missing.map(modelLabel).join(', ')} in {year}.</p>}
        {missing.length<models.length&&(check==='peak'?<SeasonalPeakDiagnostics rows={distributions.peak_rows} models={models} origins={[origin]}/>:
          <SeasonalEvaluationCharts key={family+check} only={check} diagnostics={distributions} models={models} scope="study" origins={[origin]}/>)}
      </>}
  </section>;
}
