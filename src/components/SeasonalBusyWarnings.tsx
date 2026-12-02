import { useState } from 'react';

export type WarningWeek = {source:'issued'|'replay'; issue:string; lead:number; start:string; end:string;
  candidate:boolean|null; reference:boolean|null; actual:number|null};

const labels = {caught:'Caught busy week', falseAlarm:'False alarm', missed:'Missed busy week',
  quiet:'Correct quiet week', pending:'Warning · pending', waiting:'No warning · pending', missing:'Unavailable'};
const symbols = {caught:'✓',falseAlarm:'!',missed:'×',quiet:'·',pending:'⚑',waiting:'–',missing:'?'};
function outcome(flag:boolean|null, actual:number|null) {
  if (flag==null) return 'missing';
  if (actual==null) return flag?'pending':'waiting';
  return actual>=56 ? flag?'caught':'missed' : flag?'falseAlarm':'quiet';
}
function dateLabel(date:string) {
  return new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
}

export default function SeasonalBusyWarnings({weeks,years,lead,setLead,selected,onSelect,showYear,error,retry}:{
  weeks?:WarningWeek[];years:string[];lead:number;setLead:(lead:number)=>void;selected:string;
  onSelect:(date:string)=>void;showYear:(year:string)=>void;error?:string;retry:()=>void
}) {
  const [choice,setChoice]=useState<WarningWeek['source']>();
  const available=(weeks??[]).filter(r=>r.lead===lead && years.includes(r.start.slice(0,4)+'-01-01'));
  const source=choice??(available.some(r=>r.source==='issued')?'issued':'replay');
  const rows=available.filter(r=>r.source===source).sort((a,b)=>a.start.localeCompare(b.start));
  const latestYear=(weeks??[]).filter(r=>r.source===source && r.lead===lead).map(r=>r.start.slice(0,4)).sort().at(-1);
  const current=rows.find(r=>r.start===selected)??rows.at(-1);
  const methods=[['candidate',lead===2?'Season + days since last report':'Season alone'],['reference','High-or-rising']] as const;
  const paired=rows.filter(r=>r.candidate!==null && r.reference!==null && r.actual!==null);
  const busy=paired.filter(r=>r.actual!>=56);
  const ordinary=paired.filter(r=>r.actual!<56);
  return <section className="seasonal-warnings" aria-label="Southern Resident busy-week warnings">
    <header><h3>Busy-week warnings</h3><div role="group" aria-label="Busy-week warning lead">
      {[2,4].map(n=><button key={n} type="button" aria-pressed={lead===n} onClick={()=>setLead(n)}>{n} weeks ahead</button>)}
    </div></header>
    {lead===1?<p>Select a warning lead to compare forecasts for weeks with 56 or more reported group-days.</p>:
      <><label>Forecast history <select value={source} onChange={e=>setChoice(e.target.value as WarningWeek['source'])}>
        <option value="issued">Saved ahead of time</option><option value="replay">Historical replay</option></select></label>
      {error?<p role="alert">Warnings could not load. <button onClick={retry}>Retry</button></p>:!weeks?<p role="status">Loading warnings…</p>:
      !current?<p>No {source==='issued'?'saved':'replay'} warnings for the selected years. {latestYear&&<button type="button" onClick={()=>showYear(latestYear)}>Show {latestYear}</button>}</p>:<>
        <p>Busy weeks have at least 56 reported group-days. Select a week to inspect both decisions.</p>
        <div className="warning-scroll" tabIndex={0} aria-label="Warnings by target week">
          <table><caption>Target weeks · {source==='issued'?'Saved ahead of time':'Historical replay with past-only cutoffs'}</caption>
          <thead><tr><th scope="col">Warning method</th>{rows.map(r=><th key={r.issue} scope="col">{r.start.slice(0,4)}<br/>{dateLabel(r.start)}</th>)}</tr></thead>
          <tbody>{methods.map(([key,name])=><tr key={key}><th scope="row">{name}</th>{rows.map(r=>{
            const status=outcome(r[key],r.actual);
            const title=name+' · '+r.start+' · '+labels[status];
            return <td key={r.issue}><button type="button" className={'warning-cell '+status}
              aria-pressed={r===current} aria-label={title} title={title} onClick={()=>onSelect(r.start)}>{symbols[status]}</button></td>;
          })}</tr>)}</tbody></table>
        </div>
        <p className="warning-legend">{Object.entries(labels).filter(([key])=>rows.some(r=>methods.some(([m])=>outcome(r[m],r.actual)===key)))
          .map(([key,label])=><span key={key}><b>{symbols[key as keyof typeof symbols]}</b> {label}</span>)}</p>
        <p><strong>{dateLabel(current.start)}–{dateLabel(current.end)}, {current.end.slice(0,4)}</strong> · Issue {current.issue} · {current.actual===null?'Actuals pending':current.actual+' observed group-days'}<br/>
          {methods.map(([key,name])=><span className="warning-detail" key={key}>{name} — {labels[outcome(current[key],current.actual)]}</span>)}</p>
        {paired.length ? <table><caption>Matched results · {paired.length} completed {paired.length===1?'week':'weeks'}</caption>
          <thead><tr><th>Method</th><th>Busy weeks caught</th><th>False alarms on ordinary weeks</th></tr></thead>
          <tbody>{methods.map(([key,name])=><tr key={key}><th scope="row">{name}</th>
            <td>{busy.filter(r=>r[key]).length} / {busy.length}</td><td>{ordinary.filter(r=>r[key]).length} / {ordinary.length}</td></tr>)}</tbody></table>:
          <p>No completed weeks with both decisions available.</p>}
      </>}</>}
  </section>;
}
