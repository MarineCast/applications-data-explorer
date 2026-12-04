import type { ClassicalResult } from '../components/ClassicalBacktests';
import type { ForecastRow, Granularity, Origin, PeriodEvaluation, WeeklyEvaluation } from './seasonal';

// The regular catalog owns overlapping years. Earlier classical holdouts supply only point forecasts.
export function earlyClassicalYears(data:ClassicalResult|undefined, catalog:Origin[], grain:Granularity) {
  const known=new Set(catalog.map(o=>o.date.slice(0,4)));
  const periods=(data?.periods??[]).filter(r=>!known.has(String(r.year)));
  const origins:Origin[]=[], rows:ForecastRow[]=[], weekly:WeeklyEvaluation[]=[], aggregated:PeriodEvaluation[]=[];
  for(const year of new Set(periods.map(r=>r.year))){
    const annual=periods.filter(r=>r.year===year);
    const date=year+'-01-01';
    origins.push({date,kind:'retrospective_backtest',trainingCutoff:date,weeks:[...new Set(annual.filter(r=>r.granularity==='weekly').map(r=>r.valid_start))].sort()});
    for(const model of new Set(annual.map(r=>r.model))){
      const group=annual.filter(r=>r.model===model&&r.granularity===grain);
      if(!group.length)continue;
      const errors=group.map(r=>r.expected_count-r.observed_count);
      const mae=errors.reduce((a,e)=>a+Math.abs(e),0)/errors.length;
      const rmse=Math.sqrt(errors.reduce((a,e)=>a+e*e,0)/errors.length);
      const identity={model_id:model,forecast_origin:date,scope:'study' as const,count_rmse:rmse};
      if(grain==='weekly')weekly.push({...identity,mae});
      else aggregated.push({...identity,granularity:grain,count_mae:mae,periods:group.length,coverage:null});
      for(const r of group){
        const start=new Date(r.valid_start);const millis=start.valueOf();
        const stop=grain==='yearly'?Date.UTC(year+1,0,1):grain==='monthly'?Date.UTC(year,start.getUTCMonth()+1,1):Math.min(millis+7*86400000,Date.UTC(year+1,0,1));
        const days=(stop-millis)/86400000;
        rows.push({model_id:model,region:'study',valid_start:start.toISOString().slice(0,19),valid_end:new Date(stop).toISOString().slice(0,19),
          calendar_days:days,expected_count:r.expected_count,expected_rate:r.expected_count/days,observed_count:r.observed_count,
          lower_rate:null,upper_rate:null,seasonal_index:null,positive_week_probability:null,conditional_positive_count:null,
          support_group_days:null,history_years:null,support_status:'unavailable',coverage_status:'unavailable'});
      }
    }
  }
  return {origins,rows,weekly,aggregated};
}
