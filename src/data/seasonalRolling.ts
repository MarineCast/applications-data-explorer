import type { ForecastRow, Granularity, PeriodEvaluation, SeasonalModel, WeeklyEvaluation } from './seasonal';
import type { RollingResult } from '../components/RollingForecasts';

export const matchedBlend = {id:'blend-a3-rolling-4w',name:'50/50 recent-year A3 + rolling four-week mean',point_only:true,metrics:['expected_rate']} satisfies SeasonalModel;

export const srkwOutlookId = 'srkw-weekly-outlook';
export const biggsOutlookId = 'biggs-weekly-outlook';
export const allOrcasOutlookId = 'all-orcas-weekly-outlook';
export const allOrcasAdjustmentId = 'all-orcas-seasonal-adjustment';
export function outlookSources(id: string, lead: number) {
  if (id===allOrcasOutlookId || id===allOrcasAdjustmentId) {
    const count = id===allOrcasAdjustmentId ? 'Seasonal adjustment' : lead===1 ? 'Split recent counts' : 'Recent counts';
    return {chance:'Rolling two-part', active:'Rolling two-part', count};
  }
  if (id!==srkwOutlookId && id!==biggsOutlookId) return undefined;
  const rolling = 'Full rolling two-part';
  if (lead===1) return {chance:rolling, active:rolling, count:rolling};
  return {chance:id===biggsOutlookId ? 'Rolling two-part' : 'January A5', active:'Rolling two-part',
    count:id===biggsOutlookId ? '50/50 blend · recent-year A3 + rolling four-week mean' : 'Seasonal adjustment'};
}
const variants = [
  [allOrcasOutlookId,'All orcas weekly outlook'],
  [allOrcasAdjustmentId,'All orcas seasonal-adjustment outlook'],
  [biggsOutlookId,'Bigg’s weekly outlook'],
  [srkwOutlookId,'Southern Resident weekly outlook'],
  ['rolling-prophet','Rolling Prophet'],
  ['rolling-mean','Rolling four-week mean'],
  ['january-expanding','January Prophet · expanding history'],
  [matchedBlend.id,matchedBlend.name],
] as const;
export function rollingTimeline(data:RollingResult|undefined, years:string[], lead:number, grain:Granularity) {
  const models:SeasonalModel[]=[], rows:ForecastRow[]=[], scores:WeeklyEvaluation[]=[], periodScores:PeriodEvaluation[]=[];
  if (!data?.history?.length) return {models,rows,scores,periodScores};
  for (const [id,name] of variants) {
    // The January control is issued once. Lead 1 covers its complete retained target weeks.
    const targetLead=id==='january-expanding'?1:lead;
    const history=data.history.filter(r=>r.model===name&&r.lead===targetLead);
    const current=data.current.filter(r=>r.model===name&&r.lead===targetLead);
    if(!history.length&&!current.length)continue;
    const dates=[...new Set([...history,...current].map(r=>r.target_start.slice(0,4)+'-01-01'))];
    const calendar=(data.calendar??[]).filter(r=>r.model===name&&r.lead===targetLead);
    const grains:Granularity[]=['weekly',...new Set(calendar.map(r=>r.granularity))];
    const sources = outlookSources(id,lead);
    const label = sources ? (id===allOrcasAdjustmentId ? 'All orcas outlook' : name.replace(' weekly outlook',' outlook'))+' · '+sources.count+(lead===1?'':' for expected counts') : name;
    models.push({id,name:label,point_only:true,metrics:sources ? ['expected_rate','positive_week_probability','conditional_positive_count'] : ['expected_rate'],availability:{study:grains,regional:[],origins:dates}});
    for(const r of grain==='weekly'?[...history,...current]:calendar.filter(r=>r.granularity===grain)) {
      if (!years.includes(r.target_start.slice(0,4)+'-01-01')) continue;
      const end=new Date(Date.parse(r.target_end)+86400000).toISOString().slice(0,10);
      const days='calendar_days' in r?Number(r.calendar_days):7;
      rows.push({model_id:id,region:'study',valid_start:r.target_start+'T00:00:00',valid_end:end+'T00:00:00',calendar_days:days,
        issued_rolling:!('observed_count' in r),expected_count:r.expected_count,expected_rate:r.expected_count == null ? null : r.expected_count/days,observed_count:'observed_count' in r?r.observed_count as number:null,
        lower_rate:null,upper_rate:null,seasonal_index:null,positive_week_probability:r.positive_week_probability??null,
        conditional_positive_count:r.conditional_positive_count??null,
        support_group_days:null,history_years:null,support_status:'unavailable',coverage_status:'unavailable'});
    }
    for(const period of ['monthly','yearly'] as const){
      const periods=calendar.filter(r=>r.granularity===period);
      for(const year of new Set(periods.map(r=>r.year))){
        const errors=periods.filter(r=>r.year===year).map(r=>r.expected_count-r.observed_count);
        periodScores.push({model_id:id,scope:'study',forecast_origin:year+'-01-01',granularity:period,periods:errors.length,
          coverage:null,count_mae:errors.reduce((a,e)=>a+Math.abs(e),0)/errors.length,
          count_rmse:Math.sqrt(errors.reduce((a,e)=>a+e*e,0)/errors.length)});
      }
    }
    for(const r of data.scores.filter(r=>r.model===name&&r.lead===targetLead))
      scores.push({model_id:id,scope:'study',forecast_origin:r.year+'-01-01',mae:r.mae,count_rmse:r.rmse});
  }
  return {models,rows,scores,periodScores};
}
