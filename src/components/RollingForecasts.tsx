import { useState } from 'react';
import { modelLineStyle } from '../data/seasonal';
import { EvaluationPlot } from './SeasonalEvaluationCharts';

type Forecast = {model:string; lead:number; target_start:string; target_end:string; expected_count:number; positive_week_probability?:number|null; conditional_positive_count?:number|null};
type HistoricalForecast = Forecast & {year:number; observed_count:number};
type Score = {model:string; lead:number; year:number; cases:number; mae:number; rmse:number; bias:number};
type Metric = 'mae' | 'rmse' | 'bias';
export type MatchedWeekScore = {model:string; year:number; lead:number; weeks:number; first_week:string; last_week:string; mae:number; rmse:number; bias:number};
export type RollingResult = {matched_scores?:MatchedWeekScore[]; issue:string; archive_through:string; training_start:string; current:(Omit<Forecast,'expected_count'> & {expected_count:number|null})[]; scores:Score[]; history:HistoricalForecast[]; calendar?:(HistoricalForecast & {granularity:'monthly'|'yearly';calendar_days:number})[]};

const week = 7 * 86400000;
const observed = 'Observed archive';
const scoreValue = (row:Score, metric:Metric) => metric === 'bias' ? Math.abs(row.bias) : row[metric];
type Point = {x:number; y:number};
function weeklySegments(points:Point[]) {
  const segments:Point[][] = [];
  for (const point of points.sort((a,b)=>a.x-b.x)) {
    const segment = segments.at(-1);
    if (segment && point.x - segment[segment.length-1].x === week) segment.push(point);
    else segments.push([point]);
  }
  return segments;
}

export default function RollingForecasts({data,mode,onOpen,selection}:{data:RollingResult;mode:'history'|'latest'|'compare';onOpen:()=>void;selection?:{lead:number;year:number;setLead:(v:number)=>void;setYear:(v:number)=>void}}) {
  const [localLead,setLocalLead]=useState(1);
  const lead=selection?.lead??localLead;
  const setLead=selection?.setLead??setLocalLead;
  const [metric,setMetric]=useState<Metric>('mae');
  const [hidden,setHidden]=useState<string[]>([]);
  const [expanded,setExpanded]=useState(false);
  const [display,setDisplay]=useState('Chart');
  const latest=mode==='latest';
  const holdoutYears=[...new Set(data.scores.map(r=>r.year))].sort();
  const years=holdoutYears;
  const [localYear,setLocalYear]=useState<number>();
  const chosenYear=selection?.year??localYear;
  const year=chosenYear&&years.includes(chosenYear)?chosenYear:years.at(-1);
  const setYear=selection?.setYear??setLocalYear;
  const scoreYear=year!==undefined&&holdoutYears.includes(year)?year:holdoutYears.at(-1);
  const scores=data.scores.filter(r=>r.lead===lead&&r.year===scoreYear)
    .sort((a,b)=>scoreValue(a,metric)-scoreValue(b,metric)||a.model.localeCompare(b.model));
  const history=latest?[]:data.history.filter(r=>r.lead===lead&&r.year===year);
  const current=data.current.filter(r=>r.lead===lead);
  const names=[...new Set(data.scores.map(r=>r.model))].sort();
  const style=(name:string)=>name===observed ? {color:'#505762',dash:'3 3'} : modelLineStyle(name,names.indexOf(name));
  const selected=(name:string)=>!hidden.includes(name);
  const toggle=(name:string)=>setHidden(prev=>prev.includes(name)?prev.filter(n=>n!==name):[...prev,name]);
  const observedByDate=new Map(history.map(r=>[r.target_start,r.observed_count]));
  const traces=[observed,...scores.map(r=>r.model)].filter(selected).map(name=>{
    const points=name===observed ? [...observedByDate].map(([date,y])=>({x:Date.parse(date),y}))
      : history.filter(r=>r.model===name).map(r=>({x:Date.parse(r.target_start),y:r.expected_count}));
    const segments=weeklySegments(points);
    for (const r of current.filter(r=>r.model===name && latest))
      if (r.expected_count != null)
      segments.push([{x:Date.parse(r.target_start),y:r.expected_count}]);
    return {model:{id:name,name,metrics:[],point_only:true},style:style(name),segments};
  });
  const dates=[...observedByDate.keys(),...(latest?current.map(r=>r.target_start):[])].sort();
  const tickDates=[...new Set(Array.from({length:5},(_,i)=>dates[Math.round((dates.length-1)*i/4)]))].filter(Boolean);
  const ticks=tickDates.map(date=>({value:Date.parse(date),label:date.slice(5)}));
  const swatch=(name:string)=><svg width="22" height="8" aria-hidden="true"><line x2="22" y1="4" y2="4"
    stroke={style(name).color} strokeDasharray={style(name).dash} strokeWidth="3"/></svg>;
  return <>
    <h2>{mode==='compare'?'Walk-forward model comparison':latest?'Latest weekly forecast':'Weekly forecasts and observed reports'}</h2>
    <p>Issued {data.issue} using archived reports through {data.archive_through}. Week 1 starts on the issue date. Week 2 starts seven days later, and week 4 starts 21 days later. Each target covers seven days.</p>
    <div className="classical-filters">
      <label>Forecast lead <select aria-label="Forecast lead" value={lead} onChange={e=>setLead(Number(e.target.value))}>
        {[1,2,4].map(n=><option key={n} value={n}>Week {n}</option>)}</select></label>
      {!latest&&<label>Evaluation year <select aria-label="Evaluation year" value={year} onChange={e=>setYear(Number(e.target.value))}>
        {years.map(y=><option key={y}>{y}</option>)}</select></label>}
      {mode==='compare'&&<label>Sort forecasts <select aria-label="Sort forecasts" value={metric} onChange={e=>setMetric(e.target.value as Metric)}>
        <option value="mae">Lowest MAE</option><option value="rmse">Lowest RMSE</option>
        <option value="bias">Bias closest to zero</option></select></label>}
    </div>
    {mode==='compare'?<>
    <h3>Walk-forward holdout · {scoreYear}</h3>
    <p>Each week is forecast using earlier sighting dates. Compare the updated models with the fixed January forecasts on the same weeks. MAE is the average size of a miss. Bias shows whether a model usually forecasts too high (+) or too low (−).</p>
    <button onClick={()=>setHidden([])}>Select all</button>{' '}
    <button onClick={()=>setHidden([...names,observed])}>Deselect all</button>
    <table aria-label="Walk-forward count errors"><thead><tr><th>Show on timeline</th><th>Weeks</th><th>MAE</th><th>RMSE</th><th>Bias</th></tr></thead>
      <tbody>{scores.map(r=><tr key={r.model}><th scope="row"><label><input type="checkbox" checked={selected(r.model)}
        onChange={()=>toggle(r.model)}/> {swatch(r.model)} {r.model}</label></th><td>{r.cases}</td><td>{r.mae.toFixed(2)}</td>
        <td>{r.rmse.toFixed(2)}</td><td>{r.bias.toFixed(2)}</td></tr>)}</tbody></table>
    {scores[0]&&<p>{scores[0].model} leads on {metric==='bias'?'absolute bias':metric.toUpperCase()} across {scores[0].cases} target weeks.</p>}
    <button disabled={!scores.some(r=>selected(r.model))} onClick={onOpen}>View selected forecasts</button>
    </>:<>
    <div className="seasonal-context-controls">{['Chart','Table'].map(v=><button key={v} aria-pressed={v===display} onClick={()=>setDisplay(v)}>{v}</button>)}</div>
    <details><summary>Models</summary>{names.filter(n=>!latest||current.some(r=>r.model===n)).map(n=><label key={n}><input type="checkbox" checked={selected(n)} onChange={()=>toggle(n)}/>{swatch(n)} {n}</label>)}
    {!latest&&<label><input type="checkbox" checked={selected(observed)} onChange={()=>toggle(observed)}/> {swatch(observed)} {observed}</label>}</details>
    {latest&&current[0]&&<p>Target week · {current[0].target_start} to {current[0].target_end}</p>}
    {display==='Chart'&&(traces.some(t=>t.segments.length)&&dates.length>0 ? <EvaluationPlot title="Rolling forecast timeline"
      description={latest?'Each point is the forecast for the selected target week.':`Forecasts and archived counts for the same target weeks in ${year}.`}
      traces={traces} ticks={ticks} xLabel="Target week start (month-day)" yLabel="Report-group-days" readingLabel="Report-group-days"
      xMin={Date.parse(dates[0])} xMax={Math.max(Date.parse(dates[0])+week,Date.parse(dates[dates.length-1]))}
      yMax={Math.max(1,...traces.flatMap(t=>t.segments.flat().map(p=>p.y)))} hidden={false}
      stacked expanded={expanded} onToggleExpand={()=>setExpanded(v=>!v)}/> : <p>Select a series to show it on the timeline.</p>)}
    {display==='Table'&&!latest&&<>
      <div className="seasonal-number-tables"><table aria-label="Weekly holdout counts"><thead><tr><th>Week starting</th><th>Model</th><th>Forecast</th><th>Observed</th><th>Forecast minus observed</th></tr></thead><tbody>
        {history.filter(r=>selected(r.model)).sort((a,b)=>a.target_start.localeCompare(b.target_start)||a.model.localeCompare(b.model)).map(r=><tr key={r.target_start+r.model}>
          <th scope="row">{r.target_start}</th><td>{r.model}</td><td>{r.expected_count.toFixed(1)}</td><td>{r.observed_count}</td><td>{(r.expected_count-r.observed_count).toFixed(1)}</td></tr>)}
      </tbody></table></div></>}
    {latest&&display==='Table'&&<>
    <h3>Current issue · {data.issue}</h3>
    <table aria-label="Current rolling forecast"><thead><tr><th>Model</th><th>Target dates</th><th>Expected report-group-days</th></tr></thead>
      <tbody>{scores.flatMap(s=>current.filter(r=>r.model===s.model&&selected(s.model))).map(r=><tr key={r.model}><th scope="row">{r.model}</th><td>{r.target_start} – {r.target_end}</td><td>{r.expected_count?.toFixed(1) ?? 'Unavailable'}</td></tr>)}</tbody></table>
    </>}</>}
    <p>Each week, Prophet refits on earlier sighting dates from {data.training_start}. January forecasts stay fixed.
      Historical retrieval vintages are unavailable for this replay. Errors are report-group-days per target week. Positive bias means overprediction.</p>
  </>;
}
