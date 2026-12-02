import { useState } from 'react';
import { modelLabel, modelLineStyle, numberText, type SeasonalModel } from '../data/seasonal';
import { EvaluationPlot } from './SeasonalEvaluationCharts';

export type CountCase = {id:string; date:string; observed:number; expected:number};
const week=7*86400000;
function line(model:SeasonalModel,index:number,points:{x:number;y:number}[]) {
  const segments:{x:number;y:number}[][]=[];
  for(const point of points){
    const part=segments.at(-1);
    if(part&&point.x-part[part.length-1].x===week)part.push(point);
    else segments.push([point]);
  }
  return {model,style:modelLineStyle(model.id,index),segments};
}
function peakWeeks(rows:CountCase[],field:'observed'|'expected') {
  const max=Math.max(...rows.map(r=>r[field]));
  return rows.filter(r=>r[field]===max).map(r=>r.date).join(', ');
}
export default function DiagnosticWeeklyCounts({cases,models,peak}:{cases:CountCase[];models:SeasonalModel[];peak:boolean}) {
  const [expanded,setExpanded]=useState(false);
  const dates=[...new Set(cases.map(r=>r.date))].sort();
  const traces=models.map((model,index)=>line(model,index,cases.filter(r=>r.id===model.id).sort((a,b)=>a.date.localeCompare(b.date))
    .map(r=>({x:Date.parse(r.date),y:peak?r.expected:r.expected-r.observed}))));
  if(peak&&dates.length){
    const observed=new Map(cases.map(r=>[r.date,r.observed]));
    const actual=line({id:'actual',name:'Actual reports',point_only:true,metrics:[]},0,dates.map(date=>({x:Date.parse(date),y:observed.get(date)!})));
    actual.style={color:'var(--sf-ink)',dash:'3 3'};
    traces.push(actual);
  }
  const present=traces.filter(t=>t.segments.length);
  const unavailable=traces.filter(t=>!t.segments.length);
  const top=Math.max(4,Math.ceil(Math.max(...present.flatMap(t=>t.segments.flat().map(p=>Math.abs(p.y))))/4)*4);
  const ticks=dates.filter((d,i)=>!i||d.slice(0,7)!==dates[i-1].slice(0,7)).filter((_,i)=>i%2===0)
    .map(d=>({value:Date.parse(d),label:new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'}).format(Date.parse(d))}));
  return <div className="diagnostic-counts">
    {unavailable.length>0&&<p>No matched weekly counts for {unavailable.map(t=>modelLabel(t.model)).join(', ')}.</p>}
    {present.length>0&&<>
      <div className="actuals-key">{present.map(t=><span key={t.model.id}><svg width="28" height="8" aria-hidden="true"><line y1="4" y2="4" x2="28" stroke={t.style.color} strokeWidth="3" strokeDasharray={t.style.dash}/></svg>{modelLabel(t.model)}</span>)}</div>
      <EvaluationPlot title={peak?'Peak reporting weeks':'Forecast minus actual'} description={peak?'Compare the highest weekly counts within the available holdout. The table lists all weeks tied for a peak.':'Above zero, the forecast was too high. Below zero, it was too low. Each line uses weeks with both a forecast and an archived count.'}
        traces={present} ticks={ticks} xLabel="Week starting" yLabel={peak?'Report-group-days':'Error (report-group-days)'} readingLabel={peak?'Report-group-days':'Forecast minus actual'}
        xMin={Date.parse(dates[0])} xMax={Math.max(Date.parse(dates[0])+week,Date.parse(dates[dates.length-1]))}
        yMin={peak?0:-top} yMax={top} stacked compactHeight={320} expanded={expanded} hidden={false} onToggleExpand={()=>setExpanded(!expanded)}/>
      {peak?<div className="seasonal-number-tables"><table><caption>Peak weeks on matched dates</caption><thead><tr><th>Model</th><th>Weeks compared</th><th>Archived peak week</th><th>Forecast peak week</th></tr></thead><tbody>
        {models.map(m=>{const rows=cases.filter(r=>r.id===m.id);return rows.length?<tr key={m.id}><th scope="row">{modelLabel(m)}</th><td>{rows.length}</td><td>{peakWeeks(rows,'observed')}</td><td>{peakWeeks(rows,'expected')}</td></tr>:null;})}</tbody></table></div>
      :<details className="seasonal-data-details"><summary>Show weekly values</summary><div className="seasonal-number-tables"><table><caption>Weekly forecast errors in report-group-days</caption><thead><tr><th>Week starting</th><th>Model</th><th>Forecast</th><th>Actual</th><th>Error</th></tr></thead><tbody>
        {[...cases].sort((a,b)=>a.date.localeCompare(b.date)).map(r=><tr key={r.id+r.date}><th scope="row">{r.date}</th><td>{modelLabel(models.find(m=>m.id===r.id)!)}</td><td>{numberText(r.expected)}</td><td>{numberText(r.observed)}</td><td>{numberText(r.expected-r.observed)}</td></tr>)}</tbody></table></div></details>}
    </>}
  </div>;
}
