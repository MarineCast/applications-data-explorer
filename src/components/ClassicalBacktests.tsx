import { useState } from 'react';
import { EvaluationPlot } from './SeasonalEvaluationCharts';
import { modelLineStyle, type Granularity } from '../data/seasonal';

type Score = {year:number; model:string; granularity:Granularity; absolute_error:number; absolute_share_error:number};
type Period = {year:number; model:string; granularity:Granularity; valid_start:string; expected_count:number; observed_count:number};
export type ClassicalResult = {run:string; scores:Score[]; periods:Period[]};

const names:Record<string,string> = {
  'A3-recency':'Recent-year A3 (reference)', 'seasonal-1y':'Seasonal naïve',
  'seasonal-2y':'Two-year seasonal window', 'seasonal-3y':'Three-year seasonal window',
  'seasonal-5y':'Five-year seasonal window', 'trailing-4w':'Four-week trailing average',
  'trailing-13w':'Thirteen-week trailing average', 'damped-ETS':'Damped ETS',
  'Fourier-AutoARIMA':'Fourier–AutoARIMA', 'Prophet-flat':'Prophet · flat trend',
  'Prophet-linear':'Prophet · piecewise trend',
};
export default function ClassicalBacktests({data,comparison,onOpen}:{data:ClassicalResult;comparison:boolean;onOpen:()=>void}) {
  const [display,setDisplay]=useState('Chart');
  const [expanded,setExpanded]=useState(false);
  const [year,setYear]=useState(0);
  const [grain,setGrain]=useState<Granularity>('weekly');
  const [selected,setSelected]=useState('A3-recency');
  const matchesYear=(value:number)=>year===0 ? value>=2023 && value<=2025 : value===year;
  const groups=new Map<string,Score[]>();
  for (const row of data.scores.filter(r=>matchesYear(r.year)&&r.granularity===grain)) {
    const group=groups.get(row.model)??[];
    group.push(row);
    groups.set(row.model,group);
  }
  const ranked=Array.from(groups,([model,rows])=>({
    model, mae:rows.reduce((sum,r)=>sum+r.absolute_error,0)/rows.length,
    share:rows.reduce((sum,r)=>sum+r.absolute_share_error,0)/rows.length,
  })).sort((a,b)=>a.mae-b.mae);
  const periods=data.periods.filter(r=>matchesYear(r.year)&&r.model===selected&&r.granularity===grain)
    .sort((a,b)=>a.valid_start.localeCompare(b.valid_start));
  const dates=periods.map(r=>Date.parse(r.valid_start));
  const ticks=[...new Set(Array.from({length:4},(_,i)=>dates[Math.round((dates.length-1)*i/3)]))].filter(Number.isFinite)
    .map(value=>({value,label:new Date(value).toISOString().slice(0,7)}));
  const traces=(['expected_count','observed_count'] as const).map((key,i)=>{
    const name=i?'Observed archive':names[selected]??selected;
    return {model:{id:key,name,metrics:[],point_only:true},style:i?{color:'var(--sf-ink)',dash:'4 3'}:{color:modelLineStyle(selected,0).color,dash:undefined},
      segments:[...new Set(periods.map(r=>r.year))].map(y=>periods.filter(r=>r.year===y).map(r=>({x:Date.parse(r.valid_start),y:r[key]})))};
  });
  return <>
    <h2>How well did a January forecast predict the following year?</h2>
    <p>Compare a forecast made from five prior years with the reports recorded afterward. The ranking shows the average size of a miss per period. Each development year counts equally.</p>
    <div className="classical-filters">
      <label>Backtest period <select aria-label="Backtest period" value={year} onChange={e=>setYear(Number(e.target.value))}>
        <option value={0}>2023–2025 average</option>
        {[2025,2024,2023,2022].map(y=><option key={y} value={y}>{y}{y===2022?' · sensitivity check':''}</option>)}
      </select></label>
      <label>Period length <select aria-label="Period length" value={grain} onChange={e=>setGrain(e.target.value as Granularity)}>
        <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Annual</option>
      </select></label>
      <label>Forecast model <select aria-label="Forecast model" value={selected} onChange={e=>setSelected(e.target.value)}>
        {ranked.map(r=><option key={r.model} value={r.model}>{names[r.model]??r.model}</option>)}
      </select></label>
    </div>
    {!comparison&&<div className="seasonal-context-controls">{['Chart','Table'].map(v=><button key={v} aria-pressed={display===v} onClick={()=>setDisplay(v)}>{v}</button>)}</div>}
    {!comparison&&display==='Chart'&&periods.length>0&&<EvaluationPlot title="Forecast and observed counts"
      description={`The solid forecast curve shows ${names[selected]??selected}. The dashed curve shows archived report-group-days for the same periods.`}
      traces={traces} ticks={ticks} xLabel="Target period start" yLabel="Report-group-days" readingLabel="Report-group-days" periodLabel="Period starting"
      xMin={dates[0]} xMax={Math.max(dates[dates.length-1],dates[0]+86400000)} yMax={Math.max(1,...periods.flatMap(r=>[r.expected_count,r.observed_count]))}
      stacked expanded={expanded} hidden={false} onToggleExpand={()=>setExpanded(v=>!v)}/>}
    {comparison&&<><h3>Model ranking · lowest average error first</h3>
    <table aria-label="Classical point forecast scores"><thead><tr><th>Model</th><th>Periods</th><th>Mean absolute error<br/>(report-group-days)</th>
      {grain==='monthly'&&<th>Mean absolute error in share of annual reports<br/>(percentage points)</th>}</tr></thead>
      <tbody>{ranked.map(r=><tr key={r.model}><th scope="row"><button onClick={()=>{setSelected(r.model);onOpen();}}>{names[r.model]??r.model}</button></th><td>{data.periods.filter(p=>p.model===r.model&&matchesYear(p.year)&&p.granularity===grain).length}</td><td>{r.mae.toFixed(2)}</td>
        {grain==='monthly'&&<td>{(100*r.share).toFixed(2)}</td>}</tr>)}</tbody></table>
    </>}
    {!comparison&&display==='Table'&&<div className="seasonal-number-tables">
      <table aria-label="Forecast and observed report-group-days"><thead><tr><th>Period start</th><th>Expected count</th><th>Observed count</th><th>Forecast minus observed</th></tr></thead>
        <tbody>{periods.map(r=><tr key={r.valid_start}><th scope="row">{r.valid_start}</th><td>{r.expected_count.toFixed(2)}</td><td>{r.observed_count}</td><td>{(r.expected_count-r.observed_count).toFixed(2)}</td></tr>)}</tbody></table>
    </div>}
  </>;
}
