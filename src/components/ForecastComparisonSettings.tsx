export default function ForecastComparisonSettings({rollingModel,setRollingModel,lead,setLead}:{
  rollingModel:string; setRollingModel:(value:string)=>void; lead:number; setLead:(value:number)=>void;
}) {
  return <div className="seasonal-controls">
      <label>Rolling model <select value={rollingModel} onChange={e=>setRollingModel(e.target.value)}>
        <option>Rolling Prophet</option><option>Rolling four-week mean</option></select></label>
      <label>Forecast lead <select value={lead} onChange={e=>setLead(Number(e.target.value))}>{[1,2,4].map(v=><option key={v} value={v}>Week {v}</option>)}</select></label>
      <details><summary>How the forecasts are made</summary><p>January Prophet uses the five preceding years. {rollingModel==='Rolling Prophet'?'Rolling Prophet refits each week using earlier sighting dates.':'The rolling four-week mean uses the previous four weeks.'} This historical replay uses the retained archive.</p></details>
  </div>;
}
