import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import ModelsPage from './ModelsPage';
import SeasonalForecastPage from './SeasonalForecastPage';
vi.mock('../components/SeasonalMap',()=>({default:({onSelect}:{onSelect:(id:string)=>void})=><button onClick={()=>onSelect('r2')}>Select second map region</button>}));
afterEach(()=>vi.unstubAllGlobals());
const catalog={runs:[{run_id:'run',models:[{id:'A0',name:'Baseline',metrics:['expected_rate']},{id:'A5',name:'Hurdle',metrics:['expected_rate','positive_week_probability']}],origins:[{date:'2027-01-01',kind:'research_projection',trainingCutoff:'2026-01-01',weeks:['2027-01-01','2027-01-08']}],regions:['r1','r2'],projection_issue_time:'2026-11-17',qualifications:[],manifestSha256:'abc',predictionSha256:'def'}],unavailable:[]};
const requestedGranularity = (url:string) => new URL(url,'http://localhost').searchParams.get('granularity') ?? 'weekly';
const row={model_id:'A0',region:'study',valid_start:'2027-01-01',valid_end:'2027-01-08',calendar_days:7,expected_rate:1,lower_rate:0,upper_rate:2,observed_count:null,support_group_days:20,history_years:5,support_status:'archive_reports_only'};

it('stars the issued whole-area model, opens its forecast year and keeps it off the grid', async()=>{
  const history={date:'2025-01-01',kind:'retrospective_backtest',trainingCutoff:'2025-01-01',weeks:['2025-01-01']};
  const base={...catalog.runs[0],origins:[history,...catalog.runs[0].origins]};
  const id='november-whole-area';
  const week={...row,model_id:id,expected_rate:2};
  const runs=[base,{...base,channel:'known_srkw',run_id:'srkw'},{...base,channel:'known_transient',run_id:'biggs'}];
  const mock=vi.fn(async(url:string)=>({ok:true,json:async()=>{
    if(url.endsWith('/catalog')) return {runs,unavailable:[]};
    if(url.includes('/whole-area-outlook?')) return {outlook:{
      year:2027,issue:'2026-11-24',data_through:'2026-11-06',mae:35.77,reference_mae:45.34,weeks:312,
      method:url.endsWith('known_srkw')?'Recent seasonal shape with partial-year level':'Five-model average',
      series:{weekly:[week,{...week,valid_start:'2027-01-08',valid_end:'2027-01-15'},
        {...week,valid_start:'2027-12-31',valid_end:'2028-01-01',calendar_days:1,upper_rate:null,lower_rate:null}],
        monthly:[],yearly:[{...week,valid_end:'2028-01-01',calendar_days:365}]},
      coverage:{weekly:{hits:275,cases:312},yearly:{hits:4,cases:6}},
      evaluation:{rows:[],period_rows:[]},
      seasons:[{season:'winter',start:'2026-12-01',through:'2027-02-28',method:'Trailing-year level',expected:843,lower:183,upper:2178,covered:21,targets:24}],
    }};
    if(url.includes('/map?')) return {rows:[],geometry:{type:'FeatureCollection',features:[]},scale:[0,1]};
    return {rows:[],granularity:requestedGranularity(url)};
  }}));
  vi.stubGlobal('fetch',mock);
  const {rerender}=render(<SeasonalForecastPage view="series"/>);
  const open=async()=>fireEvent.click(await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/}));
  await open();
  fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
  const check=await screen.findByRole('checkbox',{name:'Five-model average · November outlook'});
  expect(check).toHaveAccessibleDescription(expect.stringContaining('Recommended for 2027 whole-area counts'));
  expect(check.closest('label')?.querySelector('svg.seasonal-recommendation-star')).toBeInTheDocument();
  expect(screen.getByRole('group',{name:'Forecast models'}).querySelectorAll('.seasonal-recommendation-star')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'Show 2027 recommendation'}));
  expect(check).toBeChecked();
  expect(screen.getByRole('checkbox',{name:'A0 - Baseline'})).not.toBeChecked();
  expect(screen.getByRole('button',{name:'Forecast Year'})).toHaveAccessibleDescription('2027');
  fireEvent.click(screen.getByLabelText('Show uncertainty bands'));
  fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
  const plot=await screen.findByRole('img',{name:/Study-wide seasonal curve.*Five-model average/});
  expect(plot.querySelector(`path[data-model="${id}"]`)).toBeInTheDocument();
  expect(plot.querySelector(`polygon[data-model="${id}"]`)?.getAttribute('points')?.split(' ')).toHaveLength(4);
  expect(await screen.findByText(/88.1% \(275\/312\)/)).toBeVisible();
  fireEvent.click(screen.getByText(/Four-season outlook/));
  expect(screen.getByRole('cell',{name:'Trailing-year level'})).toBeVisible();
  expect(screen.getByRole('rowheader',{name:/Winter.*Dec 2026.*Feb 2027/})).toBeVisible();
  fireEvent.change(screen.getByRole('combobox',{name:'Ecotype'}),{target:{value:'known_srkw'}});
  await open();
  fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
  expect(await screen.findByRole('checkbox',{name:/Recent seasonal shape/})).toHaveAccessibleDescription(expect.stringContaining('Recommended'));
  fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
  rerender(<SeasonalForecastPage view="grid"/>);
  await open();
  fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
  expect(screen.getByRole('group',{name:'Forecast models'}).querySelector('.seasonal-recommendation-star')).toBeNull();
  expect(mock.mock.calls.some(([url])=>url.includes('/series?')&&url.includes(id))).toBe(false);
});

it('shows the reference backtest coverage beside projection bands and includes positive grid weeks', async()=>{
 const backtest = {date:'2025-01-01', kind:'retrospective_backtest', trainingCutoff:'2025-01-01', weeks:['2025-01-01']};
 const reference = {id:'A3-recency',name:'Recent-year circular kernel',metrics:['expected_rate']};
 const run = {...catalog.runs[0],models:[reference, ...catalog.runs[0].models],origins:[backtest,...catalog.runs[0].origins]};
 const coverage = (scope: string, interval_hits: number, interval_cases: number, positive_hits: number, positive_cases: number) =>
   ({model_id:reference.id,forecast_origin:backtest.date,granularity:'weekly',scope,interval_cases,interval_hits,positive_cases,positive_hits});
 const mock = vi.fn(async(url:string)=>({ok:true,json:async()=>{
   if (url.endsWith('/catalog')) return {runs:[run],unavailable:[]};
   if (url.includes('/coverage?')) return {rows:[coverage('study',48,53,30,33),coverage('regional',950,1000,50,100)]};
   if (url.includes('/evaluation?')) return {rows:[{model_id:reference.id,forecast_origin:backtest.date,scope:'study',positive_week_brier:.02843}]};
   if (url.includes('/map?')) return {rows:[],geometry:{type:'FeatureCollection',features:[]},scale:[0,1]};
   const region = new URL(url,'http://localhost').searchParams.get('region');
   return {rows:run.models.map(model=>({...row,region,model_id:model.id})),granularity:'weekly'};
 }}));
 vi.stubGlobal('fetch',mock);
 const {rerender}=render(<SeasonalForecastPage view="series"/>);
 fireEvent.click(await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.click(screen.getByLabelText('Show uncertainty bands'));
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 expect(await screen.findByText('Recent-year A3 reference 90.6% (48/53)')).toBeVisible();
 expect(screen.getByText('(2025)')).toBeVisible();
 await userEvent.click(screen.getByText('90% model-based ranges'));
 expect(screen.getByText('90% model-based ranges').closest('details')).toHaveAttribute('open');
 fireEvent.click(screen.getByRole('tab',{name:'Performance'}));
 const rankings = await screen.findByRole('table',{name:'Backtest model rankings'});
 expect(within(rankings).getByText('Positive-week Brier')).toBeVisible();
 expect(within(rankings).getByText('0.02843')).toBeVisible();
 expect(within(rankings).getByText('Study-wide reference')).toBeVisible();
 rerender(<SeasonalForecastPage view="grid"/>);
 expect(await screen.findByText('A3-recency all 95% (950/1,000)')).toBeVisible();
 expect(screen.getByText(/With reports 50% \(50\/100\)/)).toBeVisible();
 expect(screen.queryByText('Recent-year A3 reference 90.6% (48/53)')).not.toBeInTheDocument();
});

it('opens study-wide forecasts first and shares ecotype while keeping model selections separate',async()=>{
 const base={...catalog.runs[0],origins:[{date:'2024-01-01',kind:'retrospective_backtest',trainingCutoff:'2024-01-01',weeks:['2024-01-01']}]};
 const scored={...row,valid_start:'2024-01-01',valid_end:'2024-01-08',observed_count:14};
 const runs=[{...base,run_id:'transient',channel:'known_transient'},
   {...base,run_id:'southern',channel:'known_srkw'},base];
 const fetch=vi.fn(async(url:string)=>({ok:true,json:async()=>{
   if (url.endsWith('/catalog')) return {runs,unavailable:[]};
   if (url.includes('/map?')) return {rows:[],geometry:{type:'FeatureCollection',features:[]},scale:[0,1]};
   if (url.includes('/series?')) return {rows:[scored,{...scored,model_id:'A5'}],granularity:'weekly'};
   return {rows:[]};
 }}));
 vi.stubGlobal('fetch',fetch);
 window.history.replaceState(null,'','/#models?view=forecasts');
 const user = userEvent.setup();
 render(<ModelsPage/>);
 const selector=await screen.findByRole('combobox',{name:'Ecotype'});
 expect(screen.queryByRole('dialog',{name:'Forecast settings'})).not.toBeInTheDocument();
 expect(selector).toHaveValue('all_reports');
 const seriesTab=screen.getByRole('link',{name:'Seasonal Activity'});
 const gridTab=screen.getByRole('link',{name:'Spatiotemporal Activity'});
 expect(seriesTab).toHaveAttribute('aria-current','page');
 const legend=within(await screen.findByRole('group',{name:'Plot legend'}));
 expect(screen.queryByRole('region',{name:'Region-wide activity outlook'})).not.toBeInTheDocument();
 expect(legend.getByText('A0 - Baseline')).toBeVisible();
 expect(legend.getByText('A5 - Hurdle')).toBeVisible();
 expect(legend.getByText(/Observed archive rate/)).toBeVisible();
 expect(screen.queryByRole('tablist',{name:'Forecast display'})).toBeNull();
 expect(screen.queryByRole('region',{name:'All forecast periods'})).not.toBeInTheDocument();
 expect(screen.queryByRole('slider')).not.toBeInTheDocument();
 expect(fetch.mock.calls.filter(([url])=>url.includes('/series?')).every(([url])=>url.includes('region=study'))).toBe(true);
 const lastRun = (route: string) => {
   const path=fetch.mock.calls.filter(([url])=>url.includes(`/${route}?`)).at(-1)?.[0];
   return path && new URL(path,'http://localhost').searchParams.get('run');
 };
 expect(lastRun('series')).toBe('run');
 fireEvent.change(selector,{target:{value:'known_srkw'}});
 await waitFor(()=>expect(lastRun('series')).toBe('southern'));
 expect(lastRun('map')).toBeUndefined();
 fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
 fireEvent.click(screen.getByRole('checkbox',{name:'A5 - Hurdle'}));
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 await user.click(gridTab);
 expect(await screen.findByRole('heading',{name:'Spatiotemporal reporting activity'})).toBeVisible();
 expect(gridTab).toHaveAttribute('aria-current','page');
 await waitFor(()=>expect(lastRun('map')).toBe('southern'));
 const gridEcotype=screen.getByRole('combobox',{name:'Ecotype'});
 expect(gridEcotype).toHaveValue('known_srkw');
 expect(await screen.findByRole('button',{name:'A5 - Hurdle'})).toBeVisible();
 fireEvent.change(gridEcotype,{target:{value:'known_transient'}});
 await waitFor(()=>expect(lastRun('series')).toBe('transient'));
 expect(lastRun('map')).toBe('transient');
 fireEvent.click(screen.getByRole('button',{name:'Model information'}));
 await waitFor(()=>expect(lastRun('evaluation')).toBe('transient'));
 fireEvent.click(screen.getByRole('button',{name:'Close model information'}));
 await user.click(seriesTab);
 expect(await screen.findByRole('combobox',{name:'Ecotype'})).toHaveValue('known_transient');
 const studyLegend=within(await screen.findByRole('group',{name:'Plot legend'}));
 expect(studyLegend.getByText('A0 - Baseline')).toBeVisible();
 expect(studyLegend.queryByText('A5 - Hurdle')).toBeNull();
});

it('chooses a map model and applies relative weights without changing the comparison series', async () => {
 const params = (url: string) => new URL(url, 'http://localhost').searchParams;
 const fetch = vi.fn(async (url: string) => ({ ok: true, json: async () => {
   if (url.includes('catalog')) return catalog;
   if (url.includes('/map?')) return {
     rows: [], geometry: {type:'FeatureCollection',features:[]}, scale:[0,2],
     blend: params(url).has('blend') ? { A0: .25, A5: .75 } : undefined,
   };
   if (url.includes('/blend-intervals?')) return { rows: [{
     region: 'r1', valid_start: row.valid_start, valid_end: row.valid_end,
     calendar_days: row.calendar_days, lower_rate: 0, upper_rate: 6,
   }] };
   return url.includes('/series?') ? {rows:[{...row,region:'r1'},{...row,region:'r1',model_id:'A5',expected_rate:3}],granularity:'weekly'} : {rows:[]};
 } }));
 vi.stubGlobal('fetch', fetch);
 render(<SeasonalForecastPage view="grid"/>);
 fireEvent.click(await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/}));
 await screen.findByRole('button',{name:'Select second map region'});
 const mapModel = screen.getByLabelText('Model shown on map');
 const mapParams = () => params(fetch.mock.calls.filter(([url])=>url.includes('/map?')).at(-1)![0]);
 const seriesRequests = fetch.mock.calls.filter(([url])=>url.includes('/series?')).length;

 fireEvent.change(mapModel,{target:{value:'A5'}});
 await waitFor(()=>expect(mapParams().get('model')).toBe('A5'));
 fireEvent.change(mapModel,{target:{value:'weighted'}});
 await waitFor(()=>expect(mapParams().get('blend')).toBe('A0:1,A5:1'));
 expect(screen.getByRole('checkbox',{name:'Show weighted average'})).toBeChecked();
 const baseline = screen.getByRole('spinbutton',{name:'A0 weight'});
 const hurdle = screen.getByRole('spinbutton',{name:'A5 weight'});
 const apply = screen.getByRole('button',{name:'Apply weights'});
 fireEvent.change(baseline,{target:{value:'0'}});
 fireEvent.change(hurdle,{target:{value:'0'}});
 expect(apply).toBeDisabled();
 fireEvent.change(baseline,{target:{value:'1'}});
 fireEvent.change(hurdle,{target:{value:'3'}});
 expect(mapParams().get('blend')).toBe('A0:1,A5:1');
 fireEvent.click(apply);
 await waitFor(()=>expect(mapParams().get('blend')).toBe('A0:1,A5:3'));
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/blend-intervals?')&&params(url).get('blend')==='A0:1,A5:3')).toBe(true));
 expect(fetch.mock.calls.filter(([url])=>url.includes('/series?'))).toHaveLength(seriesRequests);
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 const weightedLegend = screen.getByRole('button',{name:'Weighted average'});
 expect(weightedLegend).toHaveAttribute('aria-pressed','true');
 fireEvent.click(screen.getByRole('button',{name:'A5 - Hurdle'}));
 await waitFor(()=>{
   expect(mapParams().get('model')).toBe('A5');
   expect(mapParams().has('blend')).toBe(false);
 });
 expect(weightedLegend).toHaveAttribute('aria-pressed','false');
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getByRole('columnheader',{name:'Weighted average'})).toBeVisible();
 expect(await screen.findByRole('cell',{name:/2.5.*0 – 6/})).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.click(screen.getByRole('checkbox',{name:'Show weighted average'}));
 expect(screen.queryByRole('columnheader',{name:'Weighted average'})).not.toBeInTheDocument();
});

it('selects regions/weeks, compares compatible models and keeps projection outcomes unavailable',async()=>{
 const fetch=vi.fn(async(url:string)=>({ok:true,json:async()=>url.includes('catalog')?catalog:url.includes('/map?')?{rows:[{...row,region:'r1',value:1}],geometry:{type:'FeatureCollection',features:[]},scale:[0,2]}:url.includes('evaluation')?{rows:[]}:{rows:[row,{...row,model_id:'A5'},
   {...row,valid_start:'2027-01-08',valid_end:'2027-01-15'},
   {...row,model_id:'A5',valid_start:'2027-01-08',valid_end:'2027-01-15'}],
   granularity:requestedGranularity(url)}}));vi.stubGlobal('fetch',fetch);
 const {rerender}=render(<SeasonalForecastPage view="grid"/>);
 const settings=await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/});
 expect(screen.queryByRole('button',{name:'Forecast Year'})).not.toBeInTheDocument();
 fireEvent.click(settings);
 await screen.findByRole('button',{name:'Select second map region'});
 expect(screen.getByLabelText('Display metric').textContent).not.toContain('Positive-reporting');
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 fireEvent.click(screen.getByRole('button',{name:'Select second map region'}));
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('region=r2'))).toBe(true));
 expect(await screen.findByRole('region',{name:'Cell seasonal curve · r2'})).toBeVisible();
 const regionPicker=screen.getByRole('combobox',{name:'Cell'});
 expect(regionPicker).toHaveValue('r2');
 fireEvent.change(regionPicker,{target:{value:'r1'}});
 expect(await screen.findByRole('region',{name:'Cell seasonal curve · r1'})).toBeVisible();
 fireEvent.change(regionPicker,{target:{value:'r2'}});
 rerender(<SeasonalForecastPage view="series"/>);
 expect(await screen.findByRole('region',{name:'Study-wide seasonal curve'})).toBeVisible();
 expect(screen.queryByRole('combobox',{name:'Cell'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Model information'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Expand seasonal curve'})).not.toBeInTheDocument();
 expect(screen.queryByRole('heading',{name:'Study-wide reporting'})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('tab',{name:'Performance'}));
 const information = within(screen.getByRole('tabpanel',{name:'Performance'}));
 expect(await information.findByRole('table',{name:'Backtest model rankings'})).toBeVisible();
 fireEvent.click(screen.getByRole('tab',{name:'Forecasts'}));
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
 const firstModel = screen.getByRole('checkbox',{name:'A5 - Hurdle'});
 fireEvent.click(firstModel);
 fireEvent.click(firstModel);
 fireEvent.click(screen.getByRole('button',{name:'Done'}));
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 const plot=await screen.findByRole('img',{name:/Study-wide seasonal curve/});
 vi.spyOn(plot,'getBoundingClientRect').mockReturnValue(new DOMRect(0,0,720,170));
 fireEvent.click(plot,{clientX:700});
 rerender(<SeasonalForecastPage view="grid"/>);
 expect(screen.getByRole('button',{name:'Expand seasonal curve'})).toBeVisible();
 expect(screen.getByRole('slider',{name:'Forecast week slider'})).toHaveAttribute('aria-valuetext','2027-01-08');
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/map?')&&url.includes('week=2027-01-08'))).toBe(true));
 const mapButton=screen.getByRole('button',{name:'Select second map region'});
 fireEvent.click(screen.getByRole('button',{name:'Collapse timeline'}));
 expect(screen.getByRole('button',{name:'Expand timeline'})).toHaveFocus();
 expect(screen.queryByRole('slider',{name:'Forecast week slider'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:/^(Forecast settings|More settings)$/})).not.toBeInTheDocument();
 expect(mapButton).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Expand timeline'}));
 expect(screen.getByRole('button',{name:'Collapse timeline'})).toHaveFocus();
 expect(screen.getByRole('slider',{name:'Forecast week slider'})).toHaveAttribute('aria-valuetext','2027-01-08');
 expect(screen.queryByRole('combobox',{name:'Valid week'})).not.toBeInTheDocument();
 expect(screen.getByRole('combobox',{name:'Cell'})).toHaveValue('r2');
 fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.change(screen.getByLabelText('Model shown on map'),{target:{value:'difference'}});
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('difference=true'))).toBe(true));
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 const firstEntry=await screen.findByRole('button',{name:'A0 - Baseline'});
 const secondEntry=screen.getByRole('button',{name:'A5 - Hurdle'});
 const curve=screen.getByRole('img',{name:/A0 compared with A5/});
 const seriesRequests=fetch.mock.calls.filter(([url])=>url.includes('/series?')).length;
 expect(firstEntry).toHaveAttribute('aria-pressed','false');
 fireEvent.click(secondEntry);
 expect(secondEntry).toHaveAttribute('aria-pressed','true');
 await waitFor(()=>{
   const mapRequests=fetch.mock.calls.filter(([url])=>url.includes('/map?'));
   expect(mapRequests.at(-1)?.[0]).toMatch(/model=A5.*difference=false/);
 });
 expect(fetch.mock.calls.filter(([url])=>url.includes('/series?'))).toHaveLength(seriesRequests);
 expect(screen.getByRole('img',{name:/A0 compared with A5/})).toBe(curve);
 fireEvent.click(firstEntry);
 expect(firstEntry).toHaveAttribute('aria-pressed','true');

 fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
 expect(screen.getByLabelText('Model shown on map')).toHaveValue('A0');
 const modelPicker=screen.getByRole('button',{name:'Models to compare'});
 fireEvent.click(modelPicker);
 fireEvent.click(screen.getByRole('checkbox',{name:'A0 - Baseline'}));
 expect(modelPicker).toHaveTextContent('A5 - Hurdle');
 fireEvent.click(screen.getByRole('button',{name:'Done'}));
 expect(screen.getByLabelText('Display metric').textContent).toContain('Positive-reporting');
 fireEvent.change(screen.getByLabelText('Granularity'),{target:{value:'monthly'}});
 expect(screen.getByRole('slider',{name:'Forecast month slider'})).toHaveAttribute('max','11');
 expect(screen.getByLabelText('Display metric').textContent).not.toContain('Positive-reporting');
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('granularity=monthly'))).toBe(true));
 fireEvent.click(screen.getByRole('button',{name:'Next month'}));
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('week=2027-02-01'))).toBe(true));
 fireEvent.change(screen.getByLabelText('Granularity'),{target:{value:'yearly'}});
 expect(screen.getByRole('slider',{name:'Forecast year slider'})).toBeDisabled();
 expect(screen.getByRole('button',{name:'Next year'})).toBeDisabled();
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('granularity=yearly'))).toBe(true));

});

it('ranks all models overall and by backtest, then loads loss and calibration on demand', async()=>{
 const backtest = (year: number) => ({
   date:`${year}-01-01`,kind:'retrospective_backtest',trainingCutoff:`${year}-01-01`,weeks:[`${year}-01-01`],
 });
 const studyModels = [...catalog.runs[0].models,{id:'A3',name:'Kernel',metrics:['expected_rate']}];
 const run = {...catalog.runs[0], origins:[backtest(2024),backtest(2025),...catalog.runs[0].origins],
   models:[...studyModels,{id:'A7',name:'Shared grid seasonal shapes',metrics:['expected_rate'],
     availability:{study:[],regional:['weekly'],origins:['2024-01-01','2025-01-01']}}]};
 const losses = [[2,4,1],[3,1,2]];
 const rows = [2024,2025].flatMap((year,index)=>studyModels.map((model,modelIndex)=>({
   model_id:model.id,forecast_origin:`${year}-01-01`,scope:'study',mean_nll:losses[index][modelIndex],
   mae:1+modelIndex,interval_coverage:[.96,.9,.7][modelIndex],
 })));
 const blendRows = [2024,2025].map(year=>({
   model_id:'weighted-average',forecast_origin:`${year}-01-01`,scope:'study',mean_nll:2.75,mae:2.5,interval_coverage:.95,
 }));
 const peakRows = [2024,2025].map(year=>({
   model_id:'A0',forecast_origin:`${year}-01-01`,scope:'study',observed_peak_date:`${year}-04-03`,
   forecast_peak_date:year===2024?'2024-03-20':'2025-03-12',observed_peak_rate:10,
   forecast_peak_rate:year===2024?14:8,timing_error_days:year===2024?14:22,size_error_pct:year===2024?40:-20,
 }));
 const periodRows = rows.map(item=>({...item,granularity:'monthly',count_mae:item.mae,coverage:item.interval_coverage}));
 let diagnosticsAttempts = 0;
 const fetch = vi.fn(async (url: string)=>{
   if (url.includes('/diagnostics?') && ++diagnosticsAttempts===1) {
     return {ok:false,status:404,json:async()=>({detail:'Not Found'})};
   }
   return {ok:true,json:async()=>{
   if (url.includes('catalog')) return {...catalog,runs:[run]};
   if (url.includes('/blend-evaluation?')) return {
     rows:blendRows,period_rows:[],
     loss_rows:blendRows.map(item=>({...item,valid_start:item.forecast_origin,cases:1})),
     calibration_rows:blendRows.flatMap(item=>[0,.5,1].map(nominal=>({...item,nominal,observed:nominal}))),
     peak_rows:peakRows.map(item=>({...item,model_id:'weighted-average'})),
   };
   if (url.includes('/evaluation?')) return {rows,period_rows:periodRows};
   if (url.includes('/diagnostics?')) return {
     loss_rows:rows.flatMap(item=>[{...item,valid_start:item.forecast_origin,cases:1},
       {...item,valid_start:item.forecast_origin.replace('01-01','01-08'),cases:1}]),
     calibration_rows:rows.flatMap(item=>[0,.5,1].map(nominal=>({...item,nominal,observed:nominal}))),
     peak_rows:[...peakRows,...peakRows.map(item=>({...item,model_id:'A3'}))],
   };
   return {rows:[]};
   }};
 });
 vi.stubGlobal('fetch',fetch);
 render(<SeasonalForecastPage view="series"/>);
 fireEvent.click(await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.click(screen.getByRole('checkbox',{name:'Show weighted average'}));
 fireEvent.change(screen.getByRole('spinbutton',{name:'A5 weight'}),{target:{value:'3'}});
 fireEvent.change(screen.getByRole('spinbutton',{name:'A3 weight'}),{target:{value:'0'}});
 fireEvent.click(screen.getByRole('button',{name:'Apply weights'}));
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 const nav=within(screen.getByRole('tablist',{name:'Seasonal Activity views'}));
 const forecastTab=nav.getByRole('tab',{name:'Forecasts'});
 expect(forecastTab).toHaveAttribute('aria-selected','true');
 fireEvent.keyDown(forecastTab,{key:'ArrowRight'});
 expect(nav.getByRole('tab',{name:'Performance'})).toHaveFocus();
 expect(screen.queryByRole('tabpanel',{name:'Forecasts'})).not.toBeInTheDocument();
 let pane=within(screen.getByRole('tabpanel',{name:'Performance'}));
 const table=await pane.findByRole('table',{name:'Backtest model rankings'});
 expect(await within(table).findByRole('row',{name:/Weighted average.*2.75/})).toBeVisible();
 expect(pane.queryByRole('combobox')).toBeNull();
 expect(fetch.mock.calls.some(([url])=>url.includes('/blend-evaluation?')&&
   new URL(url,'http://localhost').searchParams.get('blend')==='A0:1,A5:3,A3:0')).toBe(true);
 const tableRegion = pane.getByRole('region',{name:'Ranked backtest scores'});
 expect(tableRegion.nextElementSibling).toHaveTextContent('↑ Better and ↓ worse than the peer median. Heavier arrows indicate a larger gap. Overall scores weight backtest years equally.');
 expect(tableRegion.nextElementSibling?.nextElementSibling).toBeNull();
 expect(pane.queryByLabelText('Scope')).not.toBeInTheDocument();
 const first = () => within(table).getAllByRole('row')[1];
 expect(first()).toHaveTextContent('A0 - Baseline');
 expect(pane.getByRole('button',{name:'Sort by Count MAE'}).closest('th')).toHaveAttribute('aria-sort','ascending');
 const sortBy = (label:string) => fireEvent.click(pane.getByRole('button',{name:`Sort by ${label}`}));
 sortBy('Count MAE');
 expect(first()).toHaveTextContent('A3 - Kernel');
 expect(pane.getByRole('button',{name:'Sort by Count MAE'}).closest('th')).toHaveAttribute('aria-sort','descending');

 sortBy('Model');
 expect(first()).toHaveTextContent('A0 - Baseline');
 sortBy('Rank');
 expect(first()).toHaveTextContent('A0 - Baseline');
 sortBy('90% coverage');
 expect(first()).toHaveTextContent('A5 - Hurdle');
 expect(pane.getByRole('button',{name:'Sort by 90% coverage'}).closest('th')).toHaveAttribute('aria-sort','other');
 fireEvent.focus(pane.getByRole('button',{name:'About 90% coverage'}));
 expect(screen.getByRole('tooltip')).toHaveTextContent('closer to 90% is better');
 expect(pane.queryByRole('checkbox')).toBeNull();
 expect(fetch.mock.calls.some(([url])=>url.includes('/diagnostics?'))).toBe(false);
 fireEvent.click(nav.getByRole('tab',{name:'Diagnostics'}));
 pane=within(screen.getByRole('tabpanel',{name:'Diagnostics'}));
 fireEvent.click(pane.getByRole('button',{name:'Peak timing'}));
 expect(await pane.findByRole('alert')).toHaveTextContent('Diagnostics needs the current Explorer API');
 fireEvent.click(pane.getByRole('button',{name:'Retry diagnostics'}));
 const peakTable=await pane.findByRole('table',{name:'Seasonal peak errors'});
 expect(peakTable).toHaveTextContent('22 days');
 fireEvent.click(pane.getByRole('button',{name:'Models to compare'}));
 const diagnosticPicker=within(pane.getByRole('group',{name:'Diagnostic models'}));
 fireEvent.click(diagnosticPicker.getByRole('checkbox',{name:'A5 - Hurdle'}));
 fireEvent.click(diagnosticPicker.getByRole('button',{name:'Done'}));
 expect(pane.getByRole('button',{name:'Models to compare'})).toHaveTextContent('2 models selected');
 fireEvent.click(pane.getByRole('button',{name:'Weekly surprises'}));
 const lossPlot=await pane.findByRole('img',{name:'Weekly predictive loss'});
 fireEvent.focus(lossPlot);
 expect(pane.getByRole('tooltip')).toHaveTextContent('Week of 2025-01-01');
 fireEvent.click(pane.getByRole('button',{name:'Probability calibration'}));
 expect(pane.getByRole('img',{name:'Weekly distribution calibration'})).toBeVisible();
 expect(pane.queryByRole('img',{name:'Weekly predictive loss'})).toBeNull();
 fireEvent.click(nav.getByRole('tab',{name:'Performance'}));
 expect((await screen.findByRole('button',{name:'Sort by 90% coverage'})).closest('th')).toHaveAttribute('aria-sort','other');
 fireEvent.click(nav.getByRole('tab',{name:'Diagnostics'}));
 expect(screen.getByRole('button',{name:'Probability calibration'})).toHaveAttribute('aria-pressed','true');
 expect(within(screen.getByRole('tabpanel',{name:'Diagnostics'})).getByRole('button',{name:'Models to compare'})).toHaveTextContent('2 models selected');
 fireEvent.click(forecastTab);
 const timeSeries = within(screen.getByRole('tabpanel',{name:'Forecasts'}));
 expect(await timeSeries.findByRole('img',{name:/Study-wide seasonal curve/})).toBeVisible();
 expect(timeSeries.queryByRole('tablist',{name:'Forecast display'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.change(within(screen.getByRole('dialog',{name:'Forecast settings'})).getByLabelText('Granularity'),
   {target:{value:'monthly'}});
 fireEvent.click(screen.getByRole('checkbox',{name:'Show weighted average'}));
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 fireEvent.click(nav.getByRole('tab',{name:'Performance'}));
 pane=within(screen.getByRole('tabpanel',{name:'Performance'}));
 expect(pane.queryByRole('combobox')).toBeNull();
 expect(await pane.findByRole('button',{name:'Sort by Count MAE'})).toBeVisible();
 expect(pane.queryByRole('button',{name:'Sort by Predictive loss'})).not.toBeInTheDocument();
 expect(pane.queryByRole('button',{name:'Weighted average'})).not.toBeInTheDocument();
 fireEvent.click(forecastTab);
 expect(screen.getByRole('tabpanel',{name:'Forecasts'})).toBeVisible();
});
it('shows a real empty state without sample forecasts',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({runs:[],unavailable:[]})})));
 render(<SeasonalForecastPage view="series"/>);await screen.findByText('No validated seasonal runs available');
 expect(screen.getByRole('button',{name:'Refresh data'})).toBeVisible();
});
it('offers retry when the API fails',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:false,status:503,json:async()=>({detail:'Checksum mismatch'})})));
 render(<SeasonalForecastPage view="series"/>);await screen.findByRole('alert');expect(screen.getByRole('button',{name:'Retry'})).toBeInTheDocument();
});

it('opens with every year selected, follows the highlighted year on the map, and allows deselection',async()=>{
 const origins=[2024,2025,2026,2027].map(year=>({date:`${year}-01-01`,kind:year<2026?'retrospective_backtest':'research_projection',trainingCutoff:`${Math.min(year,2026)}-01-01`,weeks:[`${year}-01-01`]}));
 const multi={...catalog,runs:[{...catalog.runs[0],origins,models:[...catalog.runs[0].models,{id:'A1',name:'Harmonic',metrics:['expected_rate']}],archive_observations:{origin:'2026-01-01',through:'2026-11-06'},archive_matched_forecasts:{file:'match.parquet',schema:'test'},period_intervals:{method:'conditional',granularities:['monthly','yearly'],assumptions:[]}},catalog.runs[0]]};
 const fetch=vi.fn(async(url:string)=>({ok:true,json:async()=>url.includes('catalog')?multi:url.includes('/map?')?{rows:[],geometry:{type:'FeatureCollection',features:[]},scale:[0,2]}:url.includes('evaluation')?{rows:[]}:{rows:[row],granularity:requestedGranularity(url)}}));vi.stubGlobal('fetch',fetch);
 render(<SeasonalForecastPage view="grid"/>);
 const settings=await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/});
 fireEvent.click(settings);
 const picker=screen.getByRole('button',{name:'Forecast Year'});
 expect(picker).toHaveTextContent('All years');
 const modelPicker=screen.getByRole('button',{name:'Models to compare'});
 fireEvent.click(modelPicker);
 expect(screen.getByRole('checkbox',{name:'A1 - Harmonic'})).toBeChecked();
 expect(modelPicker).toHaveTextContent('All models');
 expect(within(screen.getByLabelText('Model shown on map')).getByRole('option',{name:/Model difference/})).toBeDisabled();
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/series?')&&new URL(url,'http://localhost').searchParams.get('models')==='A0,A5,A1')).toBe(true));
 fireEvent.click(screen.getByRole('button',{name:'Done'}));
 expect(screen.queryByLabelText('Run',{exact:true})).not.toBeInTheDocument();
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/series?')&&requestedGranularity(url)==='weekly'&&
   new URL(url,'http://localhost').searchParams.get('origin')==='2024-01-01,2025-01-01,2026-01-01,2027-01-01')).toBe(true));
 fireEvent.click(picker);
 expect(screen.getAllByRole('checkbox',{name:/^202[4-7] /})).toHaveLength(4);
 for (const checkbox of screen.getAllByRole('checkbox',{name:/^202[4-7] /})) expect(checkbox).toBeChecked();
 fireEvent.click(screen.getByRole('button',{name:'Done'}));
 fireEvent.change(screen.getByLabelText('Granularity'),{target:{value:'yearly'}});
 const yearSlider=screen.getByRole('slider',{name:'Forecast year slider'});
 expect(yearSlider).toHaveAttribute('max','3');
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>new URL(url,'http://localhost').searchParams.get('origin')==='2024-01-01,2025-01-01,2026-01-01,2027-01-01')).toBe(true));
 fireEvent.change(yearSlider,{target:{value:'2'}});
 expect(yearSlider).toHaveAttribute('aria-valuetext','2026');
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/map?')&&url.includes('origin=2026-01-01')&&url.includes('week=2026-01-01'))).toBe(true));
 fireEvent.change(screen.getByLabelText('Granularity'),{target:{value:'monthly'}});
 const monthSlider=screen.getByRole('slider',{name:'Forecast month slider'});
 expect(monthSlider).toHaveAttribute('max','47');
 const forecastWindow=screen.getByLabelText('2026 forecast window');
 expect(forecastWindow).toHaveValue('full');
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/series?')&&requestedGranularity(url)==='monthly'&&
   url.includes('origin=2026-01-01&')&&url.includes('window=archive'))).toBe(true));
 fireEvent.change(monthSlider,{target:{value:'35'}});
 expect(monthSlider).toHaveAttribute('aria-valuetext','Dec 2026');
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/map?')&&url.includes('week=2026-12-01')&&url.includes('window=full'))).toBe(true));
 fireEvent.change(forecastWindow,{target:{value:'archive'}});
 expect(monthSlider).toHaveAttribute('max','46');
 expect(monthSlider).toHaveAttribute('aria-valuetext','Nov 2026');
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/series?')&&requestedGranularity(url)==='monthly'&&
   url.includes('origin=2024-01-01%2C2025-01-01%2C2026-01-01%2C2027-01-01')&&url.includes('window=archive'))).toBe(true));
 expect(screen.queryByText(/2026 is an unscored projection/)).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 fireEvent.click(screen.getByRole('button',{name:'Jump to 2027'}));
 expect(monthSlider).toHaveAttribute('aria-valuetext','Jan 2027');
 fireEvent.click(screen.getByRole('button',{name:'Jump to date'}));
 const dateInput=screen.getByLabelText('Forecast date');
 fireEvent.change(dateInput,{target:{value:'2026-11-07'}});
 fireEvent.click(screen.getByRole('button',{name:'Go to date'}));
 expect(dateInput).toHaveAttribute('aria-invalid','true');
 expect(monthSlider).toHaveAttribute('aria-valuetext','Jan 2027');
 fireEvent.change(dateInput,{target:{value:'2026-11-06'}});
 fireEvent.click(screen.getByRole('button',{name:'Go to date'}));
 expect(screen.queryByRole('dialog',{name:'Jump to date'})).not.toBeInTheDocument();
 expect(monthSlider).toHaveAttribute('aria-valuetext','Nov 2026');
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/map?')&&url.includes('week=2026-11-01'))).toBe(true));
 fireEvent.click(settings);
 fireEvent.click(screen.getByRole('button',{name:'Forecast Year'}));
 fireEvent.click(screen.getByRole('checkbox',{name:'2026 Unscored projection'}));
 expect(screen.getByRole('button',{name:'Forecast Year'})).toHaveTextContent('2024, 2025, 2027');
 fireEvent.click(screen.getByRole('button',{name:'Select all years'}));
 expect(screen.getByRole('button',{name:'Forecast Year'})).toHaveTextContent('All years');
});

it('opens settings beside Ecotype, keeps them open during updates, and restores focus on dismissal',async()=>{
 const fetch=vi.fn(async(url:string)=>({ok:true,json:async()=>url.includes('catalog')?catalog:url.includes('/map?')?{rows:[],geometry:{type:'FeatureCollection',features:[]},scale:[0,2]}:url.includes('evaluation')?{rows:[]}:{rows:[row,{...row,model_id:'A5'}],granularity:requestedGranularity(url)}}));vi.stubGlobal('fetch',fetch);
 render(<SeasonalForecastPage view="series"/>);
 const settings=await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/});
 const toolbar=screen.getByRole('tablist',{name:'Seasonal Activity views'}).parentElement;
 expect(toolbar).toContainElement(settings);
 expect(toolbar).toContainElement(screen.getByRole('combobox',{name:'Ecotype'}));
 expect(screen.getByRole('region',{name:'Study-wide seasonal curve'})).not.toContainElement(settings);
 await screen.findByRole('img',{name:/Study-wide seasonal curve/});
 expect(screen.queryByRole('region',{name:'model explorer'})).not.toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Refresh data'})).not.toBeInTheDocument();
 expect(screen.queryByRole('combobox',{name:'Granularity'})).not.toBeInTheDocument();
 fireEvent.click(settings);
 expect(settings).toHaveAttribute('aria-expanded','true');
 const popup=screen.getByRole('dialog',{name:'Forecast settings'});
 const countCatalogRequests=()=>fetch.mock.calls.filter(([url])=>url.endsWith('/catalog')).length;
 expect(countCatalogRequests()).toBe(1);
 fireEvent.click(within(popup).getByRole('button',{name:'Refresh data'}));
 expect(screen.getByRole('dialog',{name:'Forecast settings'})).toBe(popup);
 await waitFor(()=>expect(countCatalogRequests()).toBe(2));
 expect(await screen.findByRole('img',{name:/Study-wide seasonal curve/})).toBeVisible();
 expect(within(popup).getByRole('button',{name:'Forecast Year'})).toBeVisible();
 expect(within(popup).getByRole('combobox',{name:'Display metric'})).toBeVisible();
 expect(within(popup).getByRole('combobox',{name:'Granularity'})).toHaveValue('weekly');
 expect(within(popup).getByRole('checkbox',{name:'Show uncertainty bands'})).not.toBeChecked();
 fireEvent.click(within(popup).getByRole('button',{name:'Models to compare'}));
 const baseline=within(popup).getByRole('checkbox',{name:'A0 - Baseline'});
 fireEvent.click(baseline);
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/series?')&&url.includes('models=A5'))).toBe(true));
 expect(screen.getByRole('dialog',{name:'Forecast settings'})).toBe(popup);
 expect(await screen.findByRole('img',{name:'Study-wide seasonal curve: A5'})).toBeVisible();
 fireEvent.keyDown(baseline,{key:'Escape'});
 expect(within(popup).queryByRole('group',{name:'Forecast models'})).not.toBeInTheDocument();
 expect(popup).toBeVisible();
 fireEvent.keyDown(within(popup).getByRole('button',{name:'Models to compare'}),{key:'Escape'});
 expect(settings).toHaveFocus();
 expect(settings).toHaveAttribute('aria-expanded','false');
 fireEvent.click(settings);
 fireEvent.pointerDown(screen.getByRole('main'));
 expect(screen.queryByRole('dialog',{name:'Forecast settings'})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('tab',{name:'Diagnostics'}));
 expect(settings).not.toBeVisible();
 expect(screen.getByLabelText('Diagnostic check')).toBeVisible();
});

it.each(['backtests','projections','grid periods'])('shows research models in their supported scopes for %s', async (version) => {
 const dates = ['2024-01-01','2027-01-01'];
 const projected = version!=='backtests';
 const gridPeriods = version==='grid periods';
 const researchDates = projected ? dates : dates.slice(0,1);
 const origins = dates.map((date, i) => ({
   date, weeks:[date], trainingCutoff:date, kind:i ? 'research_projection' : 'retrospective_backtest',
 }));
 const run = {...catalog.runs[0],origins,models:[...catalog.runs[0].models,
   {id:'A7',name:'Shared grid seasonal shapes',metrics:['expected_rate'],
     weighted_intervals:gridPeriods,availability:{study:[],regional:gridPeriods?['weekly','monthly','yearly']:['weekly'],origins:researchDates}},
   {id:'A8',name:'Shifting seasonal timing',metrics:['expected_rate'],
     weighted_intervals:gridPeriods,availability:{study:['weekly','monthly','yearly'],regional:[],origins:researchDates}},
 ]};
 const fetch = vi.fn(async (url: string) => ({ok:true,json:async()=>{
   if (url.endsWith('/catalog')) return {runs:[run],unavailable:[]};
   if (url.includes('/map?')) return {rows:[],geometry:{type:'FeatureCollection',features:[]},scale:[0,1]};
   const region = new URL(url,'http://localhost').searchParams.get('region') ?? 'study';
   if (url.includes('/blend-intervals?')) return {rows:[{
     region,valid_start:dates[1],valid_end:'2028-01-01',calendar_days:365,lower_rate:.25,upper_rate:3.5,
   }]};
   const granularity = requestedGranularity(url);
   const model = region==='study'?'A8':'A7';
   const end = granularity==='yearly'?'2028-01-01':granularity==='monthly'?'2027-02-01':'2027-01-08';
   const days = granularity==='yearly'?365:granularity==='monthly'?31:7;
   return {granularity,rows:[{...row,region,valid_end:end,calendar_days:days},
     {...row,region,model_id:'A5',valid_end:end,calendar_days:days},
     {...row,region,model_id:model,valid_start:dates[0],valid_end:'2024-01-08'},
     ...(projected?[{...row,region,model_id:model,valid_end:end,calendar_days:days,lower_rate:0.125,upper_rate:4.25}]:[])]};
 }}));
 vi.stubGlobal('fetch',fetch);
 const {rerender}=render(<SeasonalForecastPage view="series"/>);
 fireEvent.click(await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
 expect(screen.queryByRole('checkbox',{name:/^A7 - Shared/})).not.toBeInTheDocument();
 const studyOption = screen.getByRole('checkbox',{name:/^A8 - Shifting/});
 expect(screen.getByRole('checkbox',{name:'A0 - Baseline'})).toHaveAccessibleDescription('Study-wide + grid');
 expect(studyOption).toHaveAccessibleDescription(projected ? 'Study-wide' : 'Study-wide 2024');
 expect(studyOption).toBeChecked();
 fireEvent.click(screen.getByRole('button',{name:'Done'}));
 expect(screen.queryByLabelText('Model shown on map')).not.toBeInTheDocument();
 const blendRequests = () => fetch.mock.calls.filter(([url])=>url.includes('/blend-intervals?'))
   .map(([url])=>new URL(url,'http://localhost').searchParams);
 if (gridPeriods) {
   fireEvent.click(screen.getByRole('checkbox',{name:'Show weighted average'}));
   await waitFor(()=>expect(blendRequests().some(p=>p.get('region')==='study'&&p.get('blend')==='A0:1,A5:1,A8:1')).toBe(true));
 }
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 const studyLegend = within(await screen.findByRole('group',{name:'Plot legend'}));
 expect(studyLegend.getByText(/^A8 - Shifting/)).toBeVisible();
 expect(studyLegend.queryByText(/^A7 - Shared/)).toBeNull();
 rerender(<SeasonalForecastPage view="grid"/>);
 fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
 fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
 expect(screen.queryByRole('checkbox',{name:/^A8 - Shifting/})).not.toBeInTheDocument();
 const gridOption = screen.getByRole('checkbox',{name:/^A7 - Shared/});
 expect(gridOption).toHaveAccessibleDescription(
   gridPeriods ? 'Grid' : projected ? 'Grid Weekly only' : 'Grid Weekly only · 2024');
 expect(gridOption).toBeChecked();
 fireEvent.click(screen.getByRole('button',{name:'Done'}));
 if (gridPeriods) {
   const weightedToggle = screen.getByRole('checkbox',{name:'Show weighted average'});
   expect(weightedToggle).not.toBeChecked();
   fireEvent.click(weightedToggle);
 }
 const map = screen.getByLabelText('Model shown on map');
 expect(within(map).getByRole('option',{name:/^A7 - Shared/})).toBeInTheDocument();
 expect(within(map).queryByRole('option',{name:/^A8 - Shifting/})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
 fireEvent.click(await screen.findByRole('button',{name:'Select second map region'}));
 await waitFor(()=>expect(screen.getByRole('button',{name:/^A7 - Shared/})).toBeEnabled());
 const legend = within(screen.getByRole('group',{name:'Plot legend'}));
 expect(legend.queryByRole('button',{name:/^A8 - Shifting/})).toBeNull();
 fireEvent.click(legend.getByRole('button',{name:/^A7 - Shared/}));
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/map?')&&url.includes('model=A7'))).toBe(true));
 fireEvent.change(screen.getByRole('slider',{name:'Forecast week slider'}),{target:{value:'1'}});
 if (projected) {
   expect(legend.getByRole('button',{name:/^A7 - Shared/})).toBeEnabled();
   await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/map?')&&url.includes('model=A7')&&url.includes('origin=2027-01-01'))).toBe(true));
 } else {
   expect(legend.getByRole('button',{name:/^A7 - Shared/})).toBeDisabled();
 }
 if (gridPeriods) {
   fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
   const timeScale = screen.getByLabelText('Granularity');
   for (const grain of ['monthly','yearly']) {
     fireEvent.change(timeScale,{target:{value:grain}});
     await waitFor(()=>expect(fetch.mock.calls.some(([url])=>url.includes('/map?')&&url.includes('model=A7')&&
       url.includes('origin=2027-01-01')&&requestedGranularity(url)===grain)).toBe(true));
     await waitFor(()=>expect(blendRequests().some(p=>p.get('region')==='r2'&&p.get('granularity')===grain&&
       p.get('blend')==='A0:1,A5:1,A7:1')).toBe(true));
   }
   fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
   fireEvent.click(screen.getByRole('tab',{name:'Table'}));
   const comparison = await screen.findByRole('region',{name:'Selected period comparison'});
   expect(comparison).toHaveTextContent('A7 - Shared grid seasonal shapes');
   expect(comparison).toHaveTextContent('90% range 0.125 – 4.25');
   expect(comparison).toHaveTextContent('Weighted average');
   expect(comparison).toHaveTextContent('90% range 0.25 – 3.5');
 }
});

it('shows the scope-specific roster total and selects every study-wide model',async()=>{
 const studyModels = [...catalog.runs[0].models,
   ...['A1','A2','A3','A6','A3-recency','A8','A9'].map(id=>({id,name:id,metrics:['expected_rate']})),
 ];
 const gridOnly = ['cell-only','A7'].map(id=>({id,name:id,metrics:['expected_rate'],
   availability:{study:[],regional:['weekly'],origins:['2027-01-01']}}));
 const run = {...catalog.runs[0],models:[...studyModels,...gridOnly]};
 const fetch = vi.fn(async (url:string)=>({ok:true,json:async()=>{
   if (url.endsWith('/catalog')) return {runs:[run],unavailable:[]};
   if (url.includes('/map?')) return {rows:[],geometry:{type:'FeatureCollection',features:[]},scale:[0,1]};
   return {rows:[row],granularity:'weekly'};
 }}));
 vi.stubGlobal('fetch',fetch);
 render(<SeasonalForecastPage view="series"/>);
 fireEvent.click(await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/}));
 const picker = screen.getByRole('button',{name:'Models to compare'});
 expect(picker).toHaveTextContent('All models');
 fireEvent.click(picker);
 fireEvent.click(screen.getByRole('button',{name:'Select all models'}));
 const list = within(screen.getByRole('group',{name:'Forecast models'}));
 expect(list.getByText('9 of 9 selected')).toBeVisible();
 expect(list.getAllByRole('checkbox')).toHaveLength(9);
 fireEvent.click(list.getByRole('checkbox',{name:'A0 - Baseline'}));
 expect(list.getByText('8 of 9 selected')).toBeVisible();
 fireEvent.click(list.getByRole('button',{name:'Select all models'}));
 expect(list.getByText('9 of 9 selected')).toBeVisible();
 expect(list.getAllByRole('checkbox',{checked:true})).toHaveLength(9);
 await waitFor(()=>expect(fetch.mock.calls.some(([url])=>{
   if (!url.includes('/series?')) return false;
   const ids=new URL(url,'http://localhost').searchParams.get('models')?.split(',');
   return ids?.length===9&&studyModels.every(model=>ids.includes(model.id));
 })).toBe(true));
});

it('keeps unchecked models and weekly-only forecasts in the monthly performance table',async()=>{
  const mock=vi.fn(async(url:string)=>({ok:true,json:async()=>{
    if(url.endsWith('/catalog'))return catalog;
    if(url.includes('/rolling?'))return {history:[{year:2025,lead:1,target_start:'2025-01-01',target_end:'2025-01-07',model:'Rolling Prophet',expected_count:14,observed_count:7}],scores:[],current:[]};
    return {rows:[],granularity:requestedGranularity(url)};
  }}));
  vi.stubGlobal('fetch',mock);
  render(<SeasonalForecastPage view="series"/>);
  fireEvent.click(await screen.findByRole('button',{name:'More settings'}));
  fireEvent.change(screen.getByLabelText('Granularity'),{target:{value:'monthly'}});
  fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
  fireEvent.click(screen.getByRole('button',{name:'Deselect all'}));
  fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));
  fireEvent.click(screen.getByRole('tab',{name:'Performance'}));
  const table=within(await screen.findByRole('table',{name:'Backtest model rankings'}));
  expect(table.getByRole('row',{name:/Rolling Prophet/})).toHaveTextContent('—');
  expect(table.getByRole('row',{name:/A0 - Baseline/})).toBeVisible();
  expect(screen.queryByRole('combobox')).toBeNull();
});

it('selects a classical projection beside A8 through the time series model picker',async()=>{
  const models=['A8','Prophet-flat'].map(id=>({id,name:id==='A8'?'Shifting timing':'Prophet · flat trend',
    point_only:id!=='A8',metrics:['expected_rate'],availability:{study:['weekly'],regional:[],origins:['2027-01-01']}}));
  const mock=vi.fn(async(url:string)=>({ok:true,json:async()=>{
    if(url.endsWith('/catalog')) return {...catalog,runs:[{...catalog.runs[0],models}]};
    if(url.includes('/series?')) {
      const ids=new URL(url,'http://localhost').searchParams.get('models')!.split(',');
      return {granularity:'weekly',rows:ids.flatMap(model_id=>['2027-01-01','2027-01-08'].map(valid_start=>({
        ...row,model_id,valid_start,lower_rate:null,upper_rate:null})))};
    }
    return {rows:[]};
  }}));
  vi.stubGlobal('fetch',mock);
  const {container}=render(<SeasonalForecastPage view="series"/>);
  await waitFor(()=>expect(container.querySelector('path.seasonal-line[data-model="Prophet-flat"]')).toBeTruthy());
  fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
  fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
  const classic=screen.getByRole('checkbox',{name:'Prophet · flat trend'});
  fireEvent.click(classic);
  await waitFor(()=>expect(container.querySelector('path.seasonal-line[data-model="Prophet-flat"]')).toBeNull());
  fireEvent.click(classic);
  await waitFor(()=>expect(container.querySelector('path.seasonal-line[data-model="Prophet-flat"]')).toBeTruthy());
  expect(container.querySelector('path.seasonal-line[data-model="A8"]')).toBeTruthy();
});

it('clears the model selection and lets a projection viewer pick by backtest error',async()=>{
  const run={...catalog.runs[0],origins:[{...catalog.runs[0].origins[0],date:'2025-01-01',kind:'retrospective_backtest'},...catalog.runs[0].origins]};
  const fetch=vi.fn(async(url:string)=>({ok:true,json:async()=>{
    if(url.endsWith('/catalog')) return {runs:[run],unavailable:[]};
    if(url.includes('/evaluation?')) return {rows:['A0','A5'].map((model_id,i)=>({
      model_id,scope:'study',forecast_origin:'2025-01-01',mae:2+i,count_rmse:8-i,mean_nll:i?null:2,
    }))};
    return {rows:[row],granularity:'weekly'};
  }}));
  vi.stubGlobal('fetch',fetch);
  render(<SeasonalForecastPage view="series"/>);
  fireEvent.click(await screen.findByRole('button',{name:/^(Forecast settings|More settings)$/}));
  fireEvent.click(screen.getByRole('button',{name:'Models to compare'}));
  const list=within(screen.getByRole('group',{name:'Forecast models'}));
  fireEvent.click(list.getByRole('button',{name:'Deselect all'}));
  expect(list.queryAllByRole('checkbox',{checked:true})).toHaveLength(0);
  expect(screen.getByText('0 of 2 selected')).toBeVisible();
  fireEvent.change(list.getByLabelText('Sort models'),{target:{value:'rmse'}});
  await waitFor(()=>expect(list.getAllByRole('checkbox')[0]).toHaveAccessibleName('A5 - Hurdle'));
  fireEvent.click(list.getAllByRole('checkbox')[0]);
  expect(list.getByText('1 of 2 selected')).toBeVisible();
  fireEvent.change(list.getByLabelText('Sort models'),{target:{value:'loss'}});
  expect(list.getAllByRole('checkbox')[0]).toHaveAccessibleName('A0 - Baseline');
  expect(list.getByText(/Predictive loss unavailable/)).toBeVisible();
  expect(list.getByRole('checkbox',{name:'A5 - Hurdle'})).toBeChecked();
});

it('compares the fixed A3 rolling blend and catalog models on the same lead-specific holdout', async()=>{
 const name='50/50 recent-year A3 + rolling four-week mean';
 const run={...catalog.runs[0],origins:[{date:'2025-01-01',kind:'retrospective_backtest',weeks:['2025-01-01'],trainingCutoff:'2025-01-01'}]};
 const history=[1,4].map(lead=>({model:name,year:2025,lead,target_start:'2025-01-22',target_end:'2025-01-28',observed_count:14,expected_count:14+lead}));
 const matched_scores=history.flatMap(r=>[r.model,'A0','A5'].map((model,i)=>({model,year:r.year,lead:r.lead,weeks:1,
   first_week:r.target_start,last_week:r.target_start,mae:r.lead+i,rmse:r.lead+i,bias:r.lead+i})));
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>({ok:true,json:async()=>{
   if(url.endsWith('/catalog'))return {runs:[run],unavailable:[]};
   if(url.includes('/rolling?'))return {history,current:[],scores:[],matched_scores};
   if(url.includes('/evaluation?'))return {rows:[{model_id:'A0',forecast_origin:'2025-01-01',scope:'study',mae:99}]};
   return {rows:[],granularity:'weekly'};
 }})));
 const {container}=render(<SeasonalForecastPage view="series"/>);
 await waitFor(()=>expect(container.querySelector('path[data-model="blend-a3-rolling-4w"]')).toBeTruthy());
 fireEvent.click(screen.getByRole('tab',{name:'Performance'}));
 fireEvent.click(await screen.findByRole('button',{name:'Matched weeks'}));
 const scores=within(screen.getByRole('table',{name:'Backtest model rankings'}));
 const first=()=>scores.getAllByRole('row')[1];
 expect(first()).toHaveTextContent(name);
 expect(first().querySelectorAll('td')[1]).toHaveTextContent('1');
 fireEvent.click(screen.getByRole('button',{name:'4 weeks ahead'}));
 expect(first().querySelectorAll('td')[1]).toHaveTextContent('4');
 expect(scores.getByRole('row',{name:/A0 - Baseline/})).toHaveTextContent('5');
 expect(scores.queryByText('99')).toBeNull();
});
