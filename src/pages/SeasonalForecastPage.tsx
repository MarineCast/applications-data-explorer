import { forecastPeriods, seasonalChannels, seasonalReferenceId, wholeAreaOutlookId, type Granularity, type SeasonalChannel, type SeasonalCoverage, type SeasonalModel, type WholeAreaOutlook } from '../data/seasonal';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import LegendInfo from '../components/LegendInfo';
import ModelOverlay from '../components/ModelOverlay';
import { lazy, Suspense, useId, useRef, useState } from 'react';
import SeasonalChart from '../components/SeasonalChart';
import SeasonalMapWeights from '../components/SeasonalMapWeights';
import SeasonalModelEvaluation, { type EvaluationTab, type ScoreSort } from '../components/SeasonalModelEvaluation';
import SeasonalPeriodSlider from '../components/SeasonalPeriodSlider';
import SeasonalSelectionPicker from '../components/SeasonalSelectionPicker';
import SeasonalYearPicker from '../components/SeasonalYearPicker';
import SeasonalIssuedSeasons from '../components/SeasonalIssuedSeasons';
import SeasonalBusyWarnings, {type WarningWeek} from '../components/SeasonalBusyWarnings';
import useSeasonalTimelineResize from '../components/useSeasonalTimelineResize';
import { blendMetrics, fetchSeasonalDiagnostics, fetchSeasonalMap, fetchSeasonalSeries, normalizeMapWeights, query, modelLabel, metricLabels, supportsForecast, type BlendEvaluation, type BlendIntervals, type Catalog, type Series, type MapSlice, type Evaluation, type MapWeights, type Metric } from '../data/seasonal';
import { earlyClassicalYears } from '../data/seasonalEarlyYears';
import type { ClassicalResult } from '../components/ClassicalBacktests';
import { rollingTimeline, outlookSources } from '../data/seasonalRolling';
import { evaluationScores, replayScoreYears, evaluationMetrics } from '../data/seasonalEvaluation';
import SeasonalStudyDiagnostics, { type DiagnosticSelection } from '../components/SeasonalStudyDiagnostics';
import GeneratedSeasonalForecasts from '../components/GeneratedSeasonalForecasts';
import useProduct from '../hooks/useSeasonalProduct';
import type { RollingResult } from '../components/RollingForecasts';
import './SeasonalForecastPage.css';

const SeasonalMap = lazy(() => import('../components/SeasonalMap'));

type ActivityView = 'series' | 'grid';
type StudyTab = 'series' | EvaluationTab;
const studyTabs = [
  {id:'series',label:'Forecasts'},
  {id:'scores',label:'Performance'},
  {id:'diagnostics',label:'Diagnostics'},
] as const;
interface ModelComparison {
  modelIds: string[] | null;
  modelWeights: MapWeights;
  showWeightedAverage: boolean;
}
const defaultComparison: ModelComparison = {modelIds:null, modelWeights:{}, showWeightedAverage:false};

function ForecastField({label, help, children, withinPopover}: {label: string; help: ReactNode; children: ReactNode; withinPopover?: boolean}) {
  const id = `seasonal-${label.toLowerCase().replaceAll(' ', '-')}`;
  return <div className="seasonal-field"><div className="seasonal-field-heading"><label id={id}>{label}</label><LegendInfo label={`About ${label}`} withinPopover={withinPopover}>{help}</LegendInfo></div>{children}</div>;
}
export default function SeasonalForecastPage({view}: {view: ActivityView}){
  const [timelineCollapsed,setTimelineCollapsed]=useState(false);
  const isGrid = view === 'grid';
  const evaluationScope = isGrid ? 'regional' : 'study';
  const [retry,setRetry]=useState(0),[originIds,setOriginIds]=useState<string[]>([]);
  const [channel, setChannel] = useState<SeasonalChannel>('all_reports');
  const [comparisons,setComparisons]=useState<Record<ActivityView,ModelComparison>>({
    series: defaultComparison, grid: defaultComparison,
  });
  const {modelIds,modelWeights,showWeightedAverage} = comparisons[view];
  const updateComparison = (update: (previous: ModelComparison) => Partial<ModelComparison>) => {
    setComparisons(previous=>({...previous,[view]:{...previous[view],...update(previous[view])}}));
  };
  const setShowWeightedAverage = (show: boolean) => updateComparison(()=>({showWeightedAverage:show}));
  const [mapChoice,setMapChoice]=useState<string>();
  const [regionId,setRegionId]=useState(''),[weekId,setWeekId]=useState(''),[metric,setMetric]=useState<Metric>('expected_rate');
  const [sortModels,setSortModels]=useState<'catalog'|'error'|'rmse'|'loss'|'shape'>('catalog');
  const [granularity,setGranularity]=useState<Granularity>('weekly');
  const [forecastWindow, setForecastWindow] = useState<'full' | 'archive'>('full');
  const [informationView,setInformationView]=useState<EvaluationTab>('scores');
  const [matchedView,setMatchedView]=useState(false);
  const [studySort,setStudySort]=useState<ScoreSort>({column:'error',metric:'error',descending:false});
  const [diagnosticSelection,setDiagnosticSelection]=useState<DiagnosticSelection>({family:'january',check:'error',chosenYear:'',choices:{}});
  const [studyTab,setStudyTab]=useState<StudyTab>('series');
  const [matchLead,setMatchLead]=useState(1);
  const [studySettingsHost,setStudySettingsHost]=useState<HTMLDivElement|null>(null);
  const studyTabId = useId();
  const [diagnosticsRetry, setDiagnosticsRetry] = useState(0);
  const [showFit,setShowFit]=useState(false);
  const showEvaluation = isGrid ? showFit : studyTab === 'scores' || studyTab === 'diagnostics';
  const evaluationTab = isGrid ? informationView : studyTab === 'diagnostics' ? 'diagnostics' : 'scores';
  const refreshData = () => setRetry(value=>value+1);
  const cat=useProduct<Catalog>('catalog',retry);
  const catalog = cat.data ?? cat.previous;
  const refreshing = !cat.data && !cat.error;
  const availableChannels = new Set(catalog?.runs.map(run=>run.channel??'all_reports'));
  const activeChannel = availableChannels.has(channel) ? channel
    : availableChannels.has('all_reports') ? 'all_reports' : catalog?.runs[0]?.channel??'all_reports';
  const showWarnings=!isGrid && activeChannel==='known_srkw' && granularity==='weekly' && studyTab==='series';
  const warnings=useProduct<{rows:WarningWeek[]}>(showWarnings && matchLead!==1 ? 'srkw-warnings' : null,retry);
  const rolling=useProduct<RollingResult>(isGrid?null:'rolling?channel='+activeChannel,retry);
  const runs=catalog?.runs.filter(run=>(run.channel??'all_reports')===activeChannel)??[];
  const run=runs.find(r=>r.archive_matched_forecasts)??runs.find(r=>r.archive_observations)??runs.find(r=>r.origins.some(o=>o.date==='2026-01-01')&&r.period_intervals)??runs.find(r=>r.period_intervals)??runs[0];
  const issued=useProduct<{outlook:WholeAreaOutlook|null}>(!isGrid&&run?'whole-area-outlook?channel='+activeChannel:null,retry);
  const outlook=issued.data?.outlook;
  const outlookDate=outlook ? outlook.year+'-01-01' : undefined;
  const issuedModel: SeasonalModel | undefined = outlook && outlookDate ? {
    id:wholeAreaOutlookId, name:outlook.method+' · November outlook',
    metrics:['expected_rate','seasonal_index','interval_width','positive_week_probability','conditional_positive_count'],
    availability:{study:['weekly','monthly','yearly'],regional:[],origins:[outlookDate]},
  } : undefined;
  const ecotypeLabel = activeChannel === 'all_reports' ? undefined : seasonalChannels[activeChannel];
  const archive=run?.archive_observations;
  const archiveThrough=archive?new Date(archive.through+'T12:00:00Z').toLocaleDateString('en-US',{month:'long',day:'numeric',timeZone:'UTC'}):'';
  const classical=useProduct<ClassicalResult>(isGrid?null:'classical-backtests?channel='+activeChannel,retry);
  const early=earlyClassicalYears(classical.data,run?.origins??[],granularity);
  const yearOptions=[...early.origins,...(run?.origins??[])].sort((a,b)=>a.date.localeCompare(b.date));
  if (outlook && outlookDate && !yearOptions.some(o=>o.date===outlookDate)) {
    yearOptions.push({date:outlookDate,kind:'research_projection',trainingCutoff:outlook.data_through,
      weeks:outlook.series.weekly.map(row=>row.valid_start.slice(0,10))});
    yearOptions.sort((a,b)=>a.date.localeCompare(b.date));
  }
  if (!isGrid && granularity==='weekly') {
    const history = rolling.data?.history?.filter(r => r.model===(activeChannel==='all_reports'?'All orcas weekly outlook':activeChannel==='known_srkw'?'Southern Resident weekly outlook':'Bigg’s weekly outlook') && r.lead===matchLead) ?? [];
    for (const year of new Set(history.map(r=>r.year))) {
      const date = year+'-01-01';
      if (!yearOptions.some(origin=>origin.date===date)) yearOptions.push({date,kind:'retrospective_backtest',
        trainingCutoff:date,weeks:history.filter(r=>r.year===year).map(r=>r.target_start).sort()});
    }
    yearOptions.sort((a,b)=>a.date.localeCompare(b.date));
  }
  const chosen=yearOptions.filter(o=>originIds.includes(o.date));
  const historical=(run?.origins??[]).filter(o=>o.kind==='retrospective_backtest').sort((a,b)=>a.date.localeCompare(b.date));
  const defaultOrigin=historical.at(-1)??run?.origins[0];
  const origins=(chosen.length?chosen:isGrid?run?.origins??[]:defaultOrigin?[defaultOrigin]:[]).slice().sort((a,b)=>a.date.localeCompare(b.date));
  const rollingSeries=rollingTimeline(rolling.data,origins.map(o=>o.date),matchLead,granularity);
  const catalogModels=run?.models.filter(model=>!model.availability||model.availability[evaluationScope].length>0)??[];
  const availableModels=[...catalogModels,...rollingSeries.models,...(issuedModel?[issuedModel]:[])];
  const chosenModels = modelIds?.flatMap(id=>availableModels.filter(candidate=>candidate.id===id));
  const models = chosenModels??availableModels;
  const selectedModelIds = models.map(candidate=>candidate.id);
  const firstModel = models[0];
  const originDates = origins.map(o=>o.date);
  const showsOutlook=Boolean(outlookDate && originDates.includes(outlookDate));
  const earlyRows=early.rows.filter(r=>originDates.includes(r.valid_start.slice(0,4)+'-01-01'));
  const earlyIds=new Set(earlyRows.map(r=>r.model_id));
  const curveModels=models.filter(m=>supportsForecast(m,evaluationScope,granularity,originDates)||earlyIds.has(m.id));
  const storedWeights = Object.fromEntries(selectedModelIds.map(id => [id, modelWeights[id] ?? 1]));
  const weights = Object.values(storedWeights).some(weight => weight > 0) ? storedWeights :
    Object.fromEntries(selectedModelIds.map(id => [id, 1]));
  const forBlend = (candidate: typeof models[number])=>!candidate.availability || candidate.weighted_intervals;
  const curveWeights = Object.fromEntries(curveModels.filter(forBlend).map(({id})=>[id,weights[id]]));
  const curveNormalized = normalizeMapWeights(curveWeights);
  const canShowBlend = Object.keys(curveWeights).length>1 && Boolean(curveNormalized);
  const showBlend = showWeightedAverage && canShowBlend;
  const blendQuery = (entries: MapWeights)=>Object.entries(entries).map(([id, weight])=>`${id}:${weight}`).join(',');
  const changeModels = (ids: string[]) => {
    updateComparison(()=>({modelIds:ids.length===availableModels.length?null:ids}));
    if (isGrid && (mapChoice === 'weighted' ? ids.length < 2 : !ids.includes(mapChoice ?? ''))) setMapChoice(undefined);
  };
  const changeMapChoice = (choice: string) => {
    setMapChoice(choice);
    if (choice === 'weighted') setShowWeightedAverage(true);
  };
  const metricModels = curveModels.length ? curveModels : models;
  const metrics=metricModels[0]?.metrics.filter(m=>metricModels.every(candidate=>candidate.metrics.includes(m))&&(granularity==='weekly'||['expected_rate','seasonal_index','support',...(run?.period_intervals?['interval_width']:[])].includes(m)))??[];
  const activeMetric=metrics.includes(metric)?metric:'expected_rate';
  const selectMapRegion = (id: string) => {
    setRegionId(id);
    setTimelineCollapsed(false);
  };
  const region=run?.regions.includes(regionId)?regionId:run?.defaultRegion??run?.regions[0]??'';
  const archiveWindow = run?.archive_matched_forecasts && granularity !== 'weekly' && origins.some(o => o.date === archive?.origin) ? archive : undefined;
  const matchArchive = archiveWindow && forecastWindow === 'archive';
  const periods=origins.flatMap(o=>forecastPeriods(o,granularity).filter(period=>!matchArchive || !archive || o.date!==archive.origin || period<=archive.through));
  const periodName=granularity==='monthly'?'month':granularity==='yearly'?'year':'week';
  const aligned=granularity==='monthly'?`${weekId.slice(0,7)}-01`:granularity==='yearly'?`${weekId.slice(0,4)}-01-01`:([...periods].reverse().find(p=>p<=weekId)??'');
  const lastInYear=[...periods].reverse().find(period=>period.startsWith(aligned.slice(0,4)));
  const week=periods.includes(aligned)?aligned:(aligned&&lastInYear)||periods[0]||'';
  const changeGranularity = (grain: Granularity) => {
    setGranularity(grain);
    setWeekId(weekId || week);
  };
  const periodIndex=periods.indexOf(week);
  const origin=origins.find(o=>o.date.slice(0,4)===week.slice(0,4))??origins[0];
  const mapModels = isGrid && origin ? models.filter(candidate=>supportsForecast(candidate,'regional',granularity,[origin.date])) : [];
  const compare = mapModels.length===2 ? mapModels[1] : undefined;
  const mapDifference = mapChoice==='difference' && Boolean(compare);
  const mapBlendModels = mapModels.filter(forBlend);
  const gridWeights = Object.fromEntries(mapBlendModels.map(({id})=>[id,weights[id]]));
  const gridNormalized = normalizeMapWeights(gridWeights);
  const canMapBlend = mapBlendModels.length>1 && Boolean(gridNormalized);
  const mapBlend = mapChoice==='weighted' && canMapBlend;
  const model = mapModels.find(candidate=>candidate.id===mapChoice) ?? mapModels[0];
  const mapMetric = Boolean(model?.metrics.includes(activeMetric)) &&
    (!mapDifference || compare?.metrics.includes(activeMetric)) &&
    (!mapBlend || blendMetrics.has(activeMetric)) ? activeMetric : 'expected_rate';
  const common = run&&origin ? {run:run.run_id,granularity,window:archiveWindow?forecastWindow:undefined} : null;
  const nativeOrigins=originDates.filter(d=>run?.origins.some(o=>o.date===d));
  const apiModels=models.filter(m=>catalogModels.some(c=>c.id===m.id));
  const seriesParams = common&&apiModels.length&&nativeOrigins.length
    ? {...common,model:apiModels[0].id,origin:nativeOrigins.join(','),compare:!models.some(candidate=>candidate.availability)&&models.length===2?models[1].id:undefined,models:apiModels.map(m=>m.id).join(',')}
    : null;
  const comparisonRegion = isGrid ? region : 'study';
  const curve=useProduct<Series>(seriesParams&&comparisonRegion?`series?${query({...seriesParams,region:comparisonRegion})}`:null,retry,fetchSeasonalSeries);
  const blendPath = common && nativeOrigins.length===origins.length && showBlend && activeMetric==='expected_rate' ? `blend-intervals?${query({
    ...common, origin:nativeOrigins.join(','), blend:blendQuery(curveWeights), region:comparisonRegion,
  })}` : null;
  const blendIntervals = useProduct<BlendIntervals>(blendPath, retry);
  const compareArchive = archiveWindow && !matchArchive && activeMetric === 'expected_rate';
  const archiveSeries = useProduct<Series>(compareArchive && seriesParams ? `series?${query({
    ...seriesParams, window:'archive', origin:archiveWindow.origin, region:comparisonRegion,
  })}` : null, retry, fetchSeasonalSeries);
  const archiveBlendPath = compareArchive && blendPath && common ? `blend-intervals?${query({
    ...common, window:'archive', origin:archiveWindow.origin, blend:blendQuery(curveWeights), region:comparisonRegion,
  })}` : null;
  const archiveBlend = useProduct<BlendIntervals>(archiveBlendPath, retry);
  const map=useProduct<MapSlice>(common&&model?`map?${query({...common,model:mapBlend?mapBlendModels[0].id:model.id,origin:origin.date,
    compare:mapDifference?compare?.id:undefined,week,metric:mapMetric,difference:mapDifference,
    blend:mapBlend?blendQuery(gridWeights):undefined,
  })}`:null,retry,fetchSeasonalMap);
  const displayedWeights = mapBlend ? map.data?.blend ?? gridNormalized ?? undefined : undefined;
  const evaluation=useProduct<Evaluation>((showEvaluation||sortModels!=='catalog')&&run?`evaluation?${query({run:run.run_id})}`:null,retry);
  const evaluationData=evaluation.data&&{...evaluation.data,rows:[...evaluation.data.rows,...early.weekly],period_rows:[...(evaluation.data.period_rows??[]),...early.aggregated]};
  const diagnostics=useProduct(showEvaluation&&run&&evaluationTab==='diagnostics'
    ?`diagnostics?${query({run:run.run_id})}`:null,retry+diagnosticsRetry,fetchSeasonalDiagnostics);
  const scoreGrain=evaluationTab==='diagnostics'?'weekly':granularity;
  const scorePeriods = origins.filter(origin=>origin.kind==='retrospective_backtest').map(origin=>origin.date);
  const backtestDates = evaluationTab==='scores' ? scorePeriods
    : run?.origins.filter(origin=>origin.kind==='retrospective_backtest').map(origin=>origin.date)??[];
  const backtestWeights=Object.fromEntries(models.filter(candidate=>forBlend(candidate)&&
    supportsForecast(candidate,evaluationScope,scoreGrain,backtestDates)).map(({id})=>[id,weights[id]]));
  const scoreWeights=showWeightedAverage && Object.keys(backtestWeights).length>1 && backtestDates.length
    ? normalizeMapWeights(backtestWeights) : null;
  const scoreBlendPath = showEvaluation && run && scoreWeights
    ? `blend-evaluation?${query({run:run.run_id,scope:evaluationScope,granularity:scoreGrain,blend:blendQuery(backtestWeights)})}` : null;
  const blendEvaluation = useProduct<BlendEvaluation>(scoreBlendPath, retry+diagnosticsRetry);
  const coveragePath = run && activeMetric==='expected_rate' && (isGrid ? !timelineCollapsed : studyTab==='series')
    ? `coverage?${query({run:run.run_id})}` : null;
  const intervalCoverage = useProduct<SeasonalCoverage>(coveragePath, retry);
  const coverageBlendPath = coveragePath && blendPath && run
    ? `blend-evaluation?${query({run:run.run_id,scope:evaluationScope,granularity,blend:blendQuery(curveWeights)})}` : null;
  const coverageBlend = useProduct<BlendEvaluation>(coverageBlendPath===scoreBlendPath ? null : coverageBlendPath, retry+diagnosticsRetry);
  const weightedCoverage = coverageBlendPath===scoreBlendPath ? blendEvaluation : coverageBlend;
  const error=cat.error||curve.error||map.error||blendIntervals.error||archiveBlend.error;
  const timelinePanel = useRef<HTMLElement>(null);
  const timelineBody = useRef<HTMLDivElement>(null);
  const timelineResize = useSeasonalTimelineResize(Boolean(isGrid && run && origin && firstModel && !timelineCollapsed), {
    panel: timelinePanel,
    body: timelineBody,
  });
  const unavailableRuns = catalog?.unavailable.length ? (
    <details className="seasonal-unavailable">
      <summary>Unavailable runs ({catalog.unavailable.length})</summary>
      {catalog.unavailable.map(item=><p key={item.run}>{item.run}: {item.reason}</p>)}
    </details>
  ) : null;
  const pickerMetric = (sortModels==='loss' && granularity!=='weekly') || (sortModels==='shape' && isGrid) ? 'error' : sortModels;
  const replayEvaluation={rows:[...rollingSeries.scores,...(outlook?.evaluation.rows??[])],
    period_rows:[...rollingSeries.periodScores,...(outlook?.evaluation.period_rows??[])]};
  const selectedReplayYears=replayScoreYears(replayEvaluation,granularity,originDates);
  const useHistoricalScores=!scorePeriods.length&&!selectedReplayYears.length;
  const pickerYears=useHistoricalScores?historical.map(o=>o.date):scorePeriods;
  const replayYears=useHistoricalScores?replayScoreYears(replayEvaluation,granularity,pickerYears):selectedReplayYears;
  const pickerRows=[
    ...evaluationScores(outlook?.evaluation,issuedModel?[issuedModel]:[],evaluationScope,granularity,replayYears),
    ...evaluationScores(pickerMetric==='catalog'?undefined:evaluationData,catalogModels,evaluationScope,granularity,pickerYears),
    ...evaluationScores(replayEvaluation,rollingSeries.models,evaluationScope,granularity,replayYears),
  ];
  const scoredYears=[...new Set([...pickerYears,...replayYears])].sort();
  if (pickerMetric!=='catalog') pickerRows.sort((a,b)=>
    (a.values[pickerMetric]??Infinity)-(b.values[pickerMetric]??Infinity));
  const forecastSettings = run ? (
    <>
      <div className="seasonal-controls">
        <ForecastField withinPopover label="Forecast Year" help={<><p>Select one or more years to see a chronological comparison. Catalog backtests have recorded outcomes. For projection years, the picker indicates when the separate replay has scored targets.</p>{run.origins.map(o=><p key={o.date}><strong>{o.date.slice(0,4)} catalog</strong> · Training before {o.trainingCutoff}.{o.date.startsWith('2026')?` Uses 2021–2025 reports. Unscored January catalog projection.${archive?` Archive observations through ${archiveThrough} are shown separately.`:''}`:o.date.startsWith('2027')?' Uses complete 2021–2025 reports.':` Compared with recorded ${o.date.slice(0,4)} reports.`}</p>)}{outlook&&<p>The {outlook.year} November outlook uses reports through {outlook.data_through}.</p>}</>}>
          <SeasonalYearPicker origins={yearOptions} selected={origins} replayYears={replayScoreYears(replayEvaluation,granularity,yearOptions.map(o=>o.date))} onChange={setOriginIds}/>
        </ForecastField>
        <ForecastField withinPopover label="Models to compare" help={<>
          <p>Choose the models drawn on the forecast timeline. Each option shows where and when its forecasts apply.</p>
          {outlook&&<p>The star marks the {outlook.year} whole-area count forecast issued {outlook.issue} with sightings through {outlook.data_through}. Its weekly mean absolute error was {outlook.mae.toFixed(2)} reported group-days, compared with {outlook.reference_mae.toFixed(2)} for recent-year A3 across {outlook.weeks} complete backtest weeks in 2020–2025.</p>}
        </>}>
          <SeasonalSelectionPicker className="seasonal-model-picker"
            allowEmpty controls={<div className="seasonal-picker-order">
              {outlook && outlookDate && <button type="button" onClick={()=>{
                changeModels([wholeAreaOutlookId]); setOriginIds([outlookDate]); setWeekId(outlookDate); setMetric('expected_rate');
              }}>Show {outlook.year} recommendation</button>}
              <label>Sort models <select value={pickerMetric} onChange={e=>setSortModels(e.target.value as typeof sortModels)}>
                <option value="catalog">Catalog order</option>
                <option value="error">Count MAE</option><option value="rmse">Count RMSE</option>
                {!isGrid&&<option value="shape">Monthly share MAE (pp)</option>}
                {granularity==='weekly'&&<option value="loss">Predictive loss</option>}
              </select></label>
              {pickerMetric!=='catalog'&&<small>{evaluation.error ? <>{evaluation.error} <button type="button" onClick={refreshData}>Retry scores</button></>
                : !evaluation.data ? 'Loading scores…' : scoredYears.length ? `${pickerMetric==='shape'?'Monthly shares':granularity} · ${scoredYears.map(date=>date.slice(0,4)).join(', ')} ${useHistoricalScores?'historical backtests':'available backtests'} · lowest first` : 'No scored backtests'}</small>}
            </div>}
            options={pickerRows.map(({model:candidate,values})=>{
              const {availability} = candidate;
              // Original catalog models cover both scopes, including catalogs without explicit availability.
              const study = !availability || availability.study.length > 0;
              const grid = !availability || availability.regional.length > 0;
              const scope = study && grid ? 'Study-wide + grid' : study ? 'Study-wide' : 'Grid';
              const name = modelLabel(candidate);
              const recommended=candidate.id===wholeAreaOutlookId ? outlook : undefined;
              const years = availability && run.origins.some(origin=>!availability.origins.includes(origin.date))
                ? [...new Set(availability.origins.map(date=>date.slice(0,4)))].join(', ') : '';
              const gridLimit = availability?.regional.length === 1 && availability.regional[0] === 'weekly'
                ? (study ? 'Grid is weekly only' : 'Weekly only') : '';
              const coverage = [availability?.study.length===1&&availability.study[0]==='weekly'?'Weekly only':candidate.point_only ? 'Point forecast' : '', gridLimit, years].filter(Boolean).join(' · ');
              return {id:candidate.id, name, content:<span>{recommended&&<Star className="seasonal-recommendation-star" size={15} fill="currentColor" aria-hidden="true"/>}{name}</span>, description:<>
                {recommended&&<small className="seasonal-recommendation-copy">Recommended for {recommended.year} whole-area counts<br/>Weekly MAE {recommended.mae.toFixed(2)} · A3 {recommended.reference_mae.toFixed(2)}</small>}
                <span className="seasonal-model-scope">{!isGrid&&candidate.id===seasonalReferenceId?'Study-wide reference · ':''}{scope}</span>{' '}
                {pickerMetric!=='catalog'&&evaluation.data&&<span>{evaluationMetrics[pickerMetric].label} {values[pickerMetric]?.toFixed(2)??'unavailable'} </span>}
                {coverage && <span className="seasonal-model-coverage">{coverage}</span>}
              </>};
            })}
            selected={selectedModelIds}
            summary={!models.length?'No models':models.length===1?modelLabel(firstModel):models.length===availableModels.length?'All models':`${models.length} of ${availableModels.length} models`}
            labelId="seasonal-models-to-compare" groupLabel="Forecast models" selectAllLabel="Select all models" onChange={changeModels}/>
        </ForecastField>
        <ForecastField withinPopover label="Granularity"
          help="Weekly uses native forecast bins. Classical monthly and annual counts sum daily forecasts. Other models use their saved period aggregation and uncertainty methods.">
          <select aria-labelledby="seasonal-granularity" value={granularity} onChange={e=>changeGranularity(e.target.value as Granularity)}>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </ForecastField>
        {archiveWindow&&<ForecastField withinPopover label={`${archiveWindow.origin.slice(0,4)} forecast window`}
          help={`Full calendar shows forecasts through December and archive observations through ${archiveThrough}. Match observed dates limits the forecasts to the same dates as the archive.`}>
          <select aria-labelledby={`seasonal-${archiveWindow.origin.slice(0,4)}-forecast-window`} value={forecastWindow}
            onChange={e=>setForecastWindow(e.target.value as typeof forecastWindow)}>
            <option value="full">Full calendar</option>
            <option value="archive">Match observed dates</option>
          </select>
        </ForecastField>}
        <ForecastField withinPopover label="Display metric" help={'Expected reporting rate is group-days per calendar day. Seasonal index divides each forecast or observed rate by its own annual mean for the area. The observed index requires a complete archive year with reports. Interval width shows predictive uncertainty. Historical support shows archive group-days. Hurdle probability and positive-week counts appear when all checked models support them.'}><select aria-labelledby="seasonal-display-metric" value={activeMetric} onChange={e=>setMetric(e.target.value as Metric)}>{metrics.map(m=><option key={m} value={m}>{metricLabels[m]}</option>)}</select></ForecastField>
        {isGrid&&<ForecastField withinPopover label="Model shown on map" help={<>
          <p>Show one checked model, the first minus the second, or a weighted average of the checked models. Averages start with equal weights.</p>
          <p>Each view scales the weights of the models available for its scope and time scale. The plot and table show predictive ranges for the weighted comparison.</p>
        </>}>
          <select aria-labelledby="seasonal-model-shown-on-map" value={mapBlend?'weighted':mapDifference?'difference':model?.id??''}
            onChange={event=>changeMapChoice(event.target.value)}>
            {!model&&<option value="">No grid forecast for this period</option>}
            {mapModels.map(candidate=><option key={candidate.id} value={candidate.id}>{modelLabel(candidate)}</option>)}
            <option value="weighted" disabled={!canMapBlend}>Weighted average</option>
            <option value="difference" disabled={!compare}>Model difference{compare?` (${mapModels[0].id} − ${compare.id})`:''}</option>
          </select>
        </ForecastField>}
        <label className="seasonal-toggle" title="Show weighted forecasts for the checked models that apply to this view.">
          <input type="checkbox" checked={showBlend} disabled={!canShowBlend}
            onChange={event=>setShowWeightedAverage(event.target.checked)}/>
          Show weighted average
        </label>
        {(mapBlend||showBlend)&&<SeasonalMapWeights key={selectedModelIds.join(',')} models={models.filter(forBlend)} weights={weights}
          onApply={next=>updateComparison(previous=>({modelWeights:{...previous.modelWeights,...next}}))}/>}
      </div>
      {!isGrid&&rollingSeries.models.length>0&&<label>Rolling forecast lead <select value={matchLead} onChange={e=>setMatchLead(Number(e.target.value))}>{[1,2,4].map(n=><option key={n} value={n}>Week {n}</option>)}</select></label>}
      {unavailableRuns}
    </>
  ) : undefined;
  const timelineRows = [...(curve.data?.rows??[]),...earlyRows,...rollingSeries.rows,
    ...(showsOutlook && outlook && selectedModelIds.includes(wholeAreaOutlookId) ? outlook.series[granularity] : [])];
  const firstOutlookDate = models.some(m=>outlookSources(m.id,matchLead))
    ? rollingSeries.rows.find(row=>outlookSources(row.model_id,matchLead))?.valid_start.slice(0,10) : undefined;
  const studyDate = !isGrid && weekId && timelineRows.some(row => row.valid_start.startsWith(weekId)) ? weekId : (!weekId && firstOutlookDate) || week;
  const renderChart = (collapseAction?: ReactNode) => <SeasonalChart
    initialBands={isGrid} canExpand={isGrid} showTable={isGrid} visible={isGrid || studyTab==='series'}
    settingsHost={isGrid ? undefined : studySettingsHost}
    sizeReset={isGrid ? timelineResize.sizeReset : undefined}
    granularity={granularity} rows={timelineRows} loading={Boolean(seriesParams)&&!curve.data&&!curve.error}
    settings={forecastSettings} collapseAction={collapseAction} ecotypeLabel={isGrid ? ecotypeLabel : undefined}
    archiveComparison={compareArchive?{
      rows:archiveSeries.data?.rows, loading:!archiveSeries.data&&!archiveSeries.error,
      intervals:archiveBlend.data?.rows, intervalsLoading:Boolean(archiveBlendPath&&!archiveBlend.data&&!archiveBlend.error),
    }:undefined}
    periodIntervalsAvailable={Boolean(run?.period_intervals)}
    coverage={coveragePath ? {
      scope:evaluationScope, rows:intervalCoverage.data?.rows, outlook:outlook?.coverage[granularity],
      weightedRows:weightedCoverage.data?.coverage_rows,
      loading:!intervalCoverage.data&&!intervalCoverage.error,
      weightedLoading:Boolean(coverageBlendPath&&!weightedCoverage.data&&!weightedCoverage.error),
    } : undefined}
    settingsAction={<button type="button" className="seasonal-refresh" aria-disabled={refreshing}
      onClick={()=>{if (!refreshing) refreshData();}}>{refreshing?'Refreshing…':'Refresh data'}</button>}
    models={curveModels} origins={origins} archiveThrough={archive?.through}
    mapModelId={mapDifference||mapBlend?undefined:model?.id} mapModelIds={mapModels.map(candidate=>candidate.id)}
    onModelSelect={isGrid ? setMapChoice : undefined} metric={activeMetric}
    weightedAverage={showBlend&&curveNormalized?{
      weights:curveNormalized, onMap:mapBlend&&blendQuery(curveWeights)===blendQuery(gridWeights),
      selectOnMap:canMapBlend?()=>changeMapChoice('weighted'):undefined,
      intervals:blendIntervals.data?.rows, intervalsLoading:Boolean(blendPath&&!blendIntervals.data&&!blendIntervals.error),
    }:undefined}
    title={isGrid ? `Cell seasonal curve · ${region}` : 'Study-wide seasonal curve'} week={isGrid ? week : studyDate} onWeek={setWeekId}/>;
  const informationButton = <button type="button" className="seasonal-information-button"
    onClick={()=>{setInformationView('scores');setShowFit(true);}}>Model information</button>;
  const modelEvaluation = run && <SeasonalModelEvaluation run={run} scope={evaluationScope}
    matchedWeeks={!isGrid&&matchedView&&rolling.data?.matched_scores?.length?rolling.data.matched_scores:undefined}
    rollingLead={isGrid?undefined:matchLead} sortPreference={isGrid?undefined:studySort} onSortChange={isGrid?undefined:setStudySort}
    tab={evaluationTab} evaluation={evaluationData} evaluationError={evaluation.error}
    dialog={isGrid?{onTab:setInformationView,onClose:()=>setShowFit(false)}:undefined}
    granularity={granularity} scorePeriods={scorePeriods}
    extraModels={[...rollingSeries.models,...(issuedModel?[issuedModel]:[])]} extraScores={replayEvaluation.rows} extraPeriodScores={replayEvaluation.period_rows} selectedYears={originDates}
    diagnostics={diagnostics.data} diagnosticsError={diagnostics.error} selectedModels={selectedModelIds}
    weighted={scoreWeights?{weights:scoreWeights,data:blendEvaluation.data,error:blendEvaluation.error}:undefined}
    onRetryDiagnostics={()=>setDiagnosticsRetry(value=>value+1)}
  />;
  const ecotypeControl = <label className="seasonal-ecotype-control">Ecotype
    <select value={activeChannel}
      title="Known ecotypes use preprocessing labels. All reports includes unlabeled, mixed and other reports."
      onChange={event=>setChannel(event.currentTarget.value as SeasonalChannel)}>
      {Object.entries(seasonalChannels).map(([key,label])=><option key={key} value={key}
        disabled={!availableChannels.has(key as SeasonalChannel)}>{label}</option>)}
    </select>
  </label>;

  return <main className="seasonal-page seasonal-workspace" aria-labelledby="seasonal-page-title"
    data-view={view} data-timeline-collapsed={timelineCollapsed}>
    <h1 id="seasonal-page-title" className="seasonal-page-title">
      {isGrid ? 'Spatiotemporal reporting activity' : 'Seasonal reporting activity'}
    </h1>
    {!isGrid && <GeneratedSeasonalForecasts key={activeChannel} channel={activeChannel} retry={retry}/>}
    {isGrid&&run&&origin&&<div className="seasonal-forecast-controls">{ecotypeControl}</div>}
    {(error||!run)&&<div className="seasonal-data-notice">
      {error&&<div role="alert">{error} <button type="button" onClick={refreshData}>Retry</button></div>}
      {!run&&refreshing&&<p role="status">Loading seasonal model catalog…</p>}
      {!run&&cat.data&&<>
        <h2>No validated seasonal runs available</h2>
        <p>The local API needs a completed OrcaCast seasonal product.</p>
        {unavailableRuns}
        <button type="button" onClick={refreshData}>Refresh data</button>
      </>}
    </div>}
    {run&&origin&&<>
      {!isGrid&&<>
        <div className="seasonal-study-toolbar">
          <div className="seasonal-evaluation-tabs" role="tablist" aria-label="Seasonal Activity views">
            {studyTabs.map(({id,label},index)=><button type="button" key={id} id={`${studyTabId}-${id}`} role="tab"
              aria-selected={studyTab===id} tabIndex={studyTab===id?0:-1}
              aria-controls={`${studyTabId}-${id}-panel`}
              onClick={()=>setStudyTab(id)} onKeyDown={event=>{
                const {key} = event;
                if (!['ArrowLeft','ArrowRight','Home','End'].includes(key)) return;
                event.preventDefault();
                const nextIndex = key==='Home' ? 0 : key==='End' ? studyTabs.length-1
                  : (index + (key==='ArrowRight' ? 1 : -1) + studyTabs.length) % studyTabs.length;
                const next = studyTabs[nextIndex].id;
                setStudyTab(next);
                document.getElementById(`${studyTabId}-${next}`)?.focus();
              }}>{label}</button>)}
          </div>
          <div className="seasonal-study-controls">
            {studyTab==='series'&&ecotypeControl}
            <div hidden={studyTab!=='series'} ref={setStudySettingsHost}/>
          </div>
        </div>
        <div className="seasonal-task-panel" role="tabpanel" id={`${studyTabId}-${studyTab}-panel`} aria-labelledby={`${studyTabId}-${studyTab}`}>
          {(rolling.error||classical.error)&&<p role="alert">{rolling.error?'Rolling forecasts unavailable. ':''}{classical.error?'Early classical backtests unavailable. ':''}<button onClick={refreshData}>Retry</button></p>}
          <div hidden={studyTab!=='series'} className="seasonal-series-panel">
            {renderChart()}
            {issued.error&&<p role="alert">Whole-area outlook unavailable. <button type="button" onClick={refreshData}>Retry</button></p>}
            {showsOutlook&&outlook&&<SeasonalIssuedSeasons outlook={outlook}/>}
            {showWarnings&&<SeasonalBusyWarnings weeks={warnings.data?.rows} years={originDates} lead={matchLead} setLead={setMatchLead}
              selected={weekId} onSelect={setWeekId} showYear={year=>setOriginIds([year+'-01-01'])} error={warnings.error} retry={refreshData}/>}
          </div>
          {studyTab==='diagnostics'&&run&&<SeasonalStudyDiagnostics selection={diagnosticSelection} onChange={setDiagnosticSelection} run={run} rolling={rolling.data} classical={classical.data}
            diagnostics={diagnostics.data} error={diagnostics.error} retry={()=>setDiagnosticsRetry(n=>n+1)}
            blend={scoreWeights?blendEvaluation.data:undefined} weights={scoreWeights??undefined} initialYear={originDates.at(-1)} lead={matchLead} setLead={setMatchLead}/>}
          {studyTab==='scores'&&<div className="seasonal-study-evaluation">
            {Boolean(rolling.data?.matched_scores?.length)&&<div className="seasonal-score-modes">
              <div role="group" aria-label="Score comparison">
                <button type="button" aria-pressed={!matchedView} onClick={()=>setMatchedView(false)}>Model scores</button>
                <button type="button" aria-pressed={matchedView} onClick={()=>setMatchedView(true)}>Matched weeks</button>
              </div>
              {matchedView&&<div role="group" aria-label="Forecast lead">{[1,2,4].map(n=>
                <button key={n} type="button" aria-pressed={matchLead===n} onClick={()=>setMatchLead(n)}>{n} {n===1?'week':'weeks'} ahead</button>)}</div>}
            </div>}
            <p className="seasonal-score-reading">Use positive-week Brier for the chance of any report, count MAE for magnitude, and coverage with interval width for uncertainty. Matched weeks compares count errors at one lead.</p>
            {modelEvaluation}
          </div>}
        </div>
      </>}
      {isGrid&&<div className="seasonal-grid-panel">
          <div className="seasonal-map-canvas">
            {model?<>
              <Suspense fallback={<div className="seasonal-map-loading" role="status">Opening forecast map…</div>}>
              {(map.data||map.previous)?<SeasonalMap data={map.data??{...map.previous!,rows:[],scale:[0,0]}}
                selected={region} modelId={model.id} modelName={modelLabel(model)} comparisonId={mapDifference?compare?.id:undefined}
                metric={mapMetric} difference={mapDifference} blend={displayedWeights} ecotypeLabel={ecotypeLabel}
                period={week} granularity={granularity} onSelect={selectMapRegion}
              />:<div className="seasonal-map-loading" role="status">Loading selected forecast map…</div>}
              </Suspense>
              {!map.data&&map.previous&&<p role="status">Updating forecast map…</p>}
            </>:<div className="seasonal-map-loading" role="status">No selected model has a grid forecast for this period.</div>}
          </div>
          <ModelOverlay kind="timeline" className="seasonal-timeline" collapsed={timelineCollapsed}
            onToggle={()=>setTimelineCollapsed(v=>!v)} panelRef={timelinePanel} style={timelineResize.style}>
            {collapseAction=><>
              {!timelineCollapsed&&timelineResize.canResize&&<div className="seasonal-timeline-resize-corner"
                role="group" tabIndex={0} aria-label="Resize timeline" aria-controls="seasonal-timeline-body"
                data-resize-width={timelineResize.canResizeWidth}
                title="Drag or use the arrow keys to resize. Double-click or press Home to reset."
                {...timelineResize.handle}/>}
              <div id="seasonal-timeline-body" ref={timelineBody}>
                {renderChart(collapseAction)}
                <div className="seasonal-timeline-footer">
                  <div className="seasonal-timeline-actions">
                    <label className="seasonal-cell-control">Cell
                      <select value={region} onChange={event=>setRegionId(event.target.value)}>
                        {run.regions.map(id=><option key={id}>{id}</option>)}
                      </select>
                    </label>
                    {informationButton}
                  </div>
                  <div className="seasonal-timeline-navigation">
                    <button className="seasonal-week-arrow" aria-label={`Previous ${periodName}`}
                      disabled={periodIndex<=0} onClick={()=>setWeekId(periods[periodIndex-1])}><ChevronLeft size={16} aria-hidden="true"/></button>
                    <div className="seasonal-week-scrubber">
                      <SeasonalPeriodSlider periods={periods} granularity={granularity} periodName={periodName}
                        archiveThrough={matchArchive?archive?.through:undefined}
                        selectedIndex={periodIndex} onSelect={setWeekId}/>
                    </div>
                    <button className="seasonal-week-arrow" aria-label={`Next ${periodName}`}
                      disabled={periodIndex>=periods.length-1} onClick={()=>setWeekId(periods[periodIndex+1])}><ChevronRight size={16} aria-hidden="true"/></button>
                  </div>
                </div>
              </div>
            </>}
          </ModelOverlay>
      </div>}
      {isGrid&&showFit&&modelEvaluation}
    </>}
  </main>;
}
