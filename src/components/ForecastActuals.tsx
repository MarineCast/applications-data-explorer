import ForecastComparisonSettings from './ForecastComparisonSettings';
import { useState } from 'react';
import { EvaluationPlot } from './SeasonalEvaluationCharts';
import type { RollingResult } from './RollingForecasts';

const januaryModel = 'January Prophet · existing five-year fit';
const week = 7 * 86400000;
const actual = {name:'Actual reports',color:'var(--sf-ink)',dash:undefined};
const january = {name:'January forecast',color:'#91622d',dash:'8 4'};
const rolling = {name:'Rolling forecast',color:'#07818d',dash:'3 2'};
type Point = {x:number;y:number};
function segments(points:Point[]) {
  const groups:Point[][]=[];
  for (const point of points) {
    const last=groups.at(-1);
    if (last && point.x-last[last.length-1].x===week) last.push(point);
    else groups.push([point]);
  }
  return groups;
}

export default function ForecastActuals({data,diagnostic,year,setYear,lead,setLead,rollingModel,setRollingModel,onPerformance}:{
  data:RollingResult; diagnostic:boolean; year:number; setYear:(v:number)=>void; lead:number; setLead:(v:number)=>void;
  rollingModel:string; setRollingModel:(v:string)=>void; onPerformance:()=>void;
}) {
  const [expanded,setExpanded]=useState(false);
  const [table,setTable]=useState(false);
  const years=[...new Set(data.history.map(r=>r.year))].sort().reverse();
  const selectedYear=years.includes(year)?year:years[0];
  const rows=data.history.filter(r=>r.year===selectedYear&&r.lead===lead);
  const januaryByWeek=new Map(rows.filter(r=>r.model===januaryModel).map(r=>[r.target_start,r]));
  const pairs=rows.filter(r=>r.model===rollingModel).flatMap(r=>{
    const fixed=januaryByWeek.get(r.target_start);
    return fixed && fixed.target_end===r.target_end && fixed.observed_count===r.observed_count
      ? [{date:r.target_start,x:Date.parse(r.target_start),actual:r.observed_count,january:fixed.expected_count,rolling:r.expected_count}] : [];
  }).sort((a,b)=>a.x-b.x);
  const lines=diagnostic?[january,rolling]:[january,rolling,actual];
  const traces=lines.map(line=>({
    model:{id:line.name,name:line.name,point_only:true,metrics:[]},style:line,
    segments:segments(pairs.map(p=>({x:p.x,y:line===actual?p.actual:(line===january?p.january:p.rolling)-(diagnostic?p.actual:0)})))
  }));
  const extent=Math.max(1,...traces.flatMap(t=>t.segments.flat().map(p=>Math.abs(p.y))));
  const top=Math.ceil(extent/4)*4;
  const dates=[...new Set(pairs.map(p=>p.date.slice(0,7)))];
  const ticks=dates.filter((_,i)=>i%2===0).map(month=>({value:pairs.find(p=>p.date.startsWith(month))!.x,
    label:new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'}).format(new Date(month+'-01'))}));
  const through=pairs.at(-1);
  const title=diagnostic?'Weekly forecast error':'Forecasts vs actuals';
  return <section className="actuals-workspace" aria-label={title}>
    <header><div><h2>{title}</h2><p>{diagnostic?'Above zero means the model forecast too many reports. Below zero means it forecast too few.':
      'Compare what was reported each week with the forecast fixed in January and the forecast updated during the year.'}</p></div>
      <label>Year <select aria-label="Year" value={selectedYear} onChange={e=>setYear(Number(e.target.value))}>{years.map(y=><option key={y}>{y}</option>)}</select></label></header>
    {diagnostic&&<ForecastComparisonSettings rollingModel={rollingModel} setRollingModel={setRollingModel} lead={lead} setLead={setLead}/>}
    <div className="actuals-key">{[actual,january,rolling].filter(l=>!diagnostic||l!==actual).map(l=><span key={l.name}>
      <svg width="28" height="8" aria-hidden="true"><line y1="4" y2="4" x2="28" stroke={l.color} strokeWidth="3" strokeDasharray={l.dash}/></svg>{l.name}</span>)}</div>
    {pairs.length ? <EvaluationPlot title={diagnostic?'Forecast minus actual':'Weekly report-group-days'}
      description={`${pairs.length} matched weeks${through?' through '+januaryByWeek.get(through.date)?.target_end:''} · January Prophet and ${rollingModel} · week ${lead} ahead`} traces={traces}
      xMin={pairs[0].x} xMax={Math.max(pairs[0].x+week,pairs[pairs.length-1].x)} yMin={diagnostic?-top:0} yMax={top} ticks={ticks}
      xLabel="Target week" yLabel={diagnostic?'Error (report-group-days)':'Report-group-days'} readingLabel="Report-group-days"
      stacked compactHeight={300} expanded={expanded} hidden={false} onToggleExpand={()=>setExpanded(v=>!v)}/> : <p>No matched target weeks for this selection.</p>}
    <div className="actuals-footer">{!diagnostic&&<button onClick={onPerformance}>Compare performance for these weeks</button>}<button aria-expanded={table} onClick={()=>setTable(v=>!v)}>{table?'Hide':'Show'} weekly values</button></div>
    {table&&<div className="seasonal-number-tables"><table><caption>{diagnostic?'Weekly forecast errors':'Matched weekly counts'}</caption><thead><tr><th>Week starting</th><th>Actual</th><th>{diagnostic?'January error':'January'}</th><th>{diagnostic?'Rolling error':'Rolling'}</th></tr></thead><tbody>
      {pairs.map(p=><tr key={p.date}><th scope="row">{p.date}</th><td>{p.actual}</td><td>{(p.january-(diagnostic?p.actual:0)).toFixed(1)}</td><td>{(p.rolling-(diagnostic?p.actual:0)).toFixed(1)}</td></tr>)}</tbody></table></div>}
  </section>;
}
