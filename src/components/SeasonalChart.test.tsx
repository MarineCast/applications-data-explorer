import { render, screen, fireEvent, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import SeasonalChart from './SeasonalChart';
import type { ForecastRow, Origin, SeasonalModel } from '../data/seasonal';
const models = (...ids: string[]): SeasonalModel[] => ids.map(id=>({id,name:id==='A0'?'Baseline':id==='A5'?'Hurdle':'Harmonic',metrics:['expected_rate']}));
const openSettings = () => {
 fireEvent.click(screen.getByRole('button',{name:/^(Forecast settings|More settings)$/}));
 return within(screen.getByRole('dialog',{name:'Forecast settings'}));
};
const closeSettings = () => fireEvent.click(screen.getByRole('button',{name:'Close forecast settings'}));

it('plots and reads the observed seasonal index for complete years, with a gap for the partial archive',()=>{
 const base = {
   model_id:'A0',region:'study',expected_rate:2,lower_rate:1,upper_rate:3,seasonal_index:1,
   positive_week_probability:null,conditional_positive_count:null,support_group_days:10,
   history_years:5,support_status:'archive_reports_only',coverage_status:'unknown',
 };
 const edges = Array.from({length:13},(_,month)=>new Date(Date.UTC(2024,month,1)));
 const months: ForecastRow[] = edges.slice(0,-1).map((start,index)=>{
   const end = edges[index+1];
   const calendar_days = (end.getTime()-start.getTime()) / 86_400_000;
   const observedRate = index===0 ? 3 : index===2 ? 1 : 2;
   return {...base,valid_start:start.toISOString().slice(0,10),valid_end:end.toISOString().slice(0,10),
     calendar_days,expected_count:2*calendar_days,observed_count:observedRate*calendar_days};
 });
 const partial: ForecastRow = {...base,valid_start:'2026-11-01',valid_end:'2026-12-01',
   calendar_days:30,expected_count:60,observed_count:null,
   archive_valid_end:'2026-11-07',archive_calendar_days:6,archive_observed_count:18};
 const props = {rows:[...months,partial],models:models('A0'),title:'Seasonal index',
   showTable:false,metric:'seasonal_index',granularity:'monthly',archiveThrough:'2026-11-06',onWeek:()=>{}} as const;
 const {rerender} = render(<SeasonalChart {...props} week="2024-01-01"/>);
 const chart = screen.getByRole('img');
 expect(chart.querySelector('path.seasonal-observed')).toHaveAttribute('d',expect.stringContaining('L'));
 const legend = within(screen.getByRole('group',{name:'Plot legend'}));
 const observed = legend.getByRole('button',{name:'Observed seasonal index',pressed:true});
 fireEvent.focus(chart);
 expect(screen.getByRole('tooltip')).toHaveTextContent('Observed seasonal index1.5');
 fireEvent.click(observed);
 expect(chart.querySelector('path.seasonal-observed')).not.toBeInTheDocument();
 fireEvent.click(observed);
 rerender(<SeasonalChart {...props} week="2026-11-01"/>);
 fireEvent.focus(chart);
 expect(screen.getByRole('tooltip')).toHaveTextContent('Observed seasonal index requires a complete archive year');
 expect(chart.querySelector('.seasonal-cutoff')).not.toBeInTheDocument();
});


it('hides weekly bands while retaining the observed line, scale, and tooltip ranges',()=>{
 const base={region:'study',valid_start:'2027-01-01',valid_end:'2027-01-08',calendar_days:7,expected_rate:2,lower_rate:0.5,upper_rate:20,expected_count:14,observed_count:49,seasonal_index:1,positive_week_probability:null,conditional_positive_count:null,support_group_days:10,history_years:5,support_status:'archive_reports_only',coverage_status:'unknown'};
 const rows:ForecastRow[]=[{...base,model_id:'A0'},{...base,model_id:'A5',expected_rate:3,lower_rate:1,upper_rate:30},{...base,model_id:'A0',valid_start:'2027-01-08',valid_end:'2027-01-15',expected_rate:4}];
 const onWeek=vi.fn();
 render(<SeasonalChart onModelSelect={()=>{}} rows={rows} models={models('A0','A5')} metric="expected_rate" title="Seasonal curve" week="2027-01-01" onWeek={onWeek}/>);
 const chart=screen.getByRole('img');fireEvent.focus(chart);
 expect(chart).toHaveAccessibleDescription(expect.stringContaining('Press Enter to select a period.'));
 expect(screen.queryByText(/Hover or use.*to preview/)).not.toBeInTheDocument();
 expect(screen.getByRole('tooltip')).toHaveTextContent('90% predictive range: 0.5 – 20');
 expect(screen.getByRole('tooltip')).toHaveTextContent('90% predictive range: 1 – 30');
 expect(chart.querySelectorAll('polygon').length).toBeGreaterThan(0);
 expect(screen.queryByRole('checkbox',{name:'Show uncertainty bands'})).not.toBeInTheDocument();
 const toggle=openSettings().getByRole('checkbox',{name:'Show uncertainty bands'});
 fireEvent.click(toggle);
 expect(toggle).not.toBeChecked();
 closeSettings();
 fireEvent.focus(chart);
 expect(chart.querySelectorAll('polygon')).toHaveLength(0);
 expect(chart.querySelector('path.seasonal-observed')).toHaveAttribute('d',expect.stringContaining('L'));
 expect(within(chart).getByText('7',{exact:true})).toBeInTheDocument();
 expect(screen.getByText('··· Observed archive rate')).toBeVisible();
 expect(screen.getByRole('tooltip')).toHaveTextContent('90% predictive range: 1 – 30');
 fireEvent.keyDown(chart,{key:'ArrowRight'});
 expect(screen.getByRole('tooltip')).toHaveTextContent('Week of 2027-01-08');
 expect(screen.getByRole('tooltip')).toHaveTextContent('Unavailable');
 fireEvent.keyDown(chart,{key:'Escape'});
 expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getByRole('table')).toBeVisible();
 expect(screen.getByRole('button',{name:'2027-01-01'})).toHaveAttribute('aria-current','date');
 expect(screen.getByRole('button',{name:'2027-01-01'}).closest('tr')).toHaveTextContent('90% range 0.5 – 20');
 expect(within(screen.getByRole('table')).getByText('1 – 30')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'2027-01-08'}));
 expect(onWeek).toHaveBeenCalledWith('2027-01-08');

 expect(screen.queryByRole('img')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('tab',{name:'Plot'}));
 expect(screen.queryByRole('table')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Expand seasonal curve'}));
 expect(screen.getByRole('dialog',{name:'Seasonal curve'})).toBeVisible();
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getByRole('table')).toBeVisible();
 fireEvent.click(screen.getByRole('tab',{name:'Plot'}));
 expect(openSettings().getByRole('checkbox',{name:'Show uncertainty bands'})).not.toBeChecked();
 closeSettings();
 fireEvent.focus(screen.getByRole('img'));
 expect(screen.getByRole('tooltip')).toHaveTextContent('90% predictive range: 1 – 30');
 fireEvent.click(screen.getByRole('button',{name:'Close seasonal curve'}));
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Expand seasonal curve'})).toBeVisible();
 expect(openSettings().getByRole('checkbox',{name:'Show uncertainty bands'})).not.toBeChecked();
 closeSettings();
});

it('retains the annual observed marker when hiding the error bar',()=>{
 const row={model_id:'A0',region:'study',valid_start:'2027-01-01',valid_end:'2028-01-01',calendar_days:365,expected_rate:2,lower_rate:1,upper_rate:3,expected_count:730,observed_count:2920,seasonal_index:1,positive_week_probability:null,conditional_positive_count:null,support_group_days:10,history_years:5,support_status:'archive_reports_only',coverage_status:'unknown'};
 render(<SeasonalChart onModelSelect={()=>{}} rows={[row]} models={models('A0')} granularity="yearly" metric="expected_rate" title="Annual forecast" week="2027-01-01" onWeek={()=>{}}/>);
 const toggle=openSettings().getByRole('checkbox',{name:'Show uncertainty bands'});
 expect(toggle).toBeChecked();
 expect(screen.getByRole('img').querySelectorAll('circle').length).toBeGreaterThan(0);
 fireEvent.click(toggle);
 closeSettings();
 expect(screen.getByRole('img').querySelector('circle[fill="currentColor"]')).toBeInTheDocument();
 expect(within(screen.getByRole('img')).getByText('8',{exact:true})).toBeInTheDocument();
 fireEvent.focus(screen.getByRole('img'));
 expect(screen.getByRole('tooltip')).toHaveTextContent('90% predictive range: 1 – 3');
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getByRole('table')).toHaveTextContent('90% range 1 – 3');
});

it('connects adjacent months across years and breaks at a missing period',()=>{
 const periods = [ ['2025-12-01','2026-01-01',31], ['2026-01-01','2026-02-01',31],
   ['2026-11-01','2026-12-01',30], ['2026-12-01','2027-01-01',31], ['2027-01-01','2027-02-01',31] ] as const;
 const rows: ForecastRow[] = periods.map(([valid_start,valid_end,calendar_days])=>({
   model_id:'A0', region:'study', valid_start, valid_end, calendar_days,
   expected_rate:2, lower_rate:1, upper_rate:3, expected_count:2*calendar_days, observed_count:null,
   seasonal_index:1, positive_week_probability:null, conditional_positive_count:null,
   support_group_days:10, history_years:5, support_status:'archive_reports_only', coverage_status:'unknown',
 }));
 rows[2] = {...rows[2], archive_valid_end:'2026-11-07', archive_calendar_days:6, archive_observed_count:12};
 render(<SeasonalChart rows={rows} models={models('A0')} granularity="monthly" metric="expected_rate"
   title="Monthly forecast" week="2026-11-01" archiveThrough="2026-11-06" onWeek={()=>{}} onModelSelect={()=>{}}/>);
 const chart = screen.getByRole('img');
 expect(chart.querySelector('.seasonal-line')?.getAttribute('d')?.match(/[ML]/g)).toEqual(['M','L','M','L','L']);
 expect(chart.querySelectorAll('.seasonal-predictive-band')).toHaveLength(2);
 fireEvent.focus(chart);
 expect(screen.getByRole('tooltip')).toHaveTextContent('Full month forecast · Archive through Nov 6');
 fireEvent.keyDown(chart,{key:'ArrowRight'});
 expect(screen.getByRole('tooltip')).toHaveTextContent('Dec 2026');
 expect(screen.getByRole('tooltip')).not.toHaveTextContent('Observed archive rate');
});

it('preserves calendar gaps and exposes each selected annual range',()=>{
 const rows=[2024,2025,2027].flatMap(year=>['A0','A5'].map(model_id=>({model_id,region:'study',valid_start:`${year}-01-01`,valid_end:`${year+1}-01-01`,calendar_days:365,expected_rate:2,lower_rate:1,upper_rate:3,expected_count:730,observed_count:null,seasonal_index:1,positive_week_probability:null,conditional_positive_count:null,support_group_days:10,history_years:5,support_status:'archive_reports_only',coverage_status:'unknown'})));
 const onWeek=vi.fn();
 const origins: Origin[] = [2024,2025,2027].map(year=>({
   date:`${year}-01-01`,kind:year<2026?'retrospective_backtest':'research_projection',
   trainingCutoff:`${Math.min(year,2026)}-01-01`,weeks:[`${year}-01-01`],
 }));
 render(<SeasonalChart onModelSelect={()=>{}} rows={rows} models={models('A0','A5')} origins={origins}
   archiveThrough="2026-11-06" granularity="yearly" metric="expected_rate" title="Years" week="2025-01-01" onWeek={onWeek}/>);
 const chart=screen.getByRole('img');const dots=Array.from(chart.querySelectorAll('circle'));
 expect(dots).toHaveLength(6);
 expect(within(chart).getByText('Backtests')).toBeInTheDocument();
 expect(within(chart).getByText('Projections')).toBeInTheDocument();
 expect(chart.querySelectorAll('.seasonal-projection-span')).toHaveLength(1);
 expect(chart).toHaveAccessibleDescription(expect.stringContaining('Backtests for 2024, 2025. Projections for 2027.'));
 expect(within(chart).queryByText('Nov 6, 2026',{exact:true})).not.toBeInTheDocument();
 const positions=dots.filter((_,i)=>i%2===0).map(dot=>Number(dot.getAttribute('cx')));
 expect(positions[2]-positions[1]).toBeGreaterThan((positions[1]-positions[0])*1.9);
 expect(Number(chart.querySelector('.seasonal-projection-span')?.getAttribute('x')))
   .toBeGreaterThan((positions[1]+positions[2])/2);
 fireEvent.focus(chart);expect(screen.getByRole('tooltip')).toHaveTextContent('Year of 2025');
 fireEvent.keyDown(chart,{key:'ArrowRight'});expect(screen.getByRole('tooltip')).toHaveTextContent('Year of 2027');
 expect(onWeek).not.toHaveBeenCalled();
 fireEvent.keyDown(chart,{key:'Enter'});expect(onWeek).toHaveBeenCalledWith('2027-01-01');
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getByRole('button',{name:'2025'})).toHaveAttribute('aria-current','date');
 fireEvent.click(screen.getByRole('button',{name:'2024'}));expect(onWeek).toHaveBeenCalledWith('2024-01-01');
});

it('uses the included days for a partial observation and keeps later counts unavailable',()=>{
 const common={model_id:'A0',region:'study',calendar_days:7,expected_rate:2,lower_rate:1,upper_rate:3,expected_count:14,observed_count:null,seasonal_index:1,positive_week_probability:null,conditional_positive_count:null,support_group_days:10,history_years:5,support_status:'archive_reports_only',coverage_status:'unknown'};
 const rows=[
   {...common,valid_start:'2026-11-05',valid_end:'2026-11-12',archive_observed_count:27,archive_calendar_days:2,archive_valid_end:'2026-11-07T00:00:00'},
   {...common,valid_start:'2026-11-12',valid_end:'2026-11-19'},
 ];
 render(<SeasonalChart onModelSelect={()=>{}} rows={rows} models={models('A0')} archiveThrough="2026-11-06" metric="expected_rate" title="Archive overlay" week="2026-11-05" onWeek={()=>{}}/>);
 const chart=screen.getByRole('img');
 expect(within(chart).getByText('13.5',{exact:true})).toBeInTheDocument();
 expect(within(chart).getByText('Nov 6, 2026',{exact:true})).toBeInTheDocument();
 expect(chart).toHaveAccessibleDescription(expect.stringContaining('Observed archive through Nov 6, 2026.'));
 const cutoffLeader = chart.querySelector('.seasonal-cutoff line');
 const marker = chart.querySelector('.seasonal-observed-marker');
 expect(cutoffLeader).toHaveAttribute('x1',marker!.getAttribute('cx'));
 expect(cutoffLeader).toHaveAttribute('y1',marker!.getAttribute('cy'));
 const cutoffLabel = within(chart).getByText('Nov 6, 2026',{exact:true});
 const gridTop = Math.min(...Array.from(chart.querySelectorAll('.seasonal-grid'),line=>Number(line.getAttribute('y1'))));
 expect(Number(cutoffLabel.getAttribute('y'))).toBeLessThan(gridTop);
 fireEvent.focus(chart);
 expect(screen.getByRole('tooltip')).toHaveTextContent('Through Nov 6 · 2 calendar days');
 fireEvent.keyDown(chart,{key:'ArrowRight'});
 expect(screen.getByRole('tooltip')).not.toHaveTextContent('Observed archive rate');
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getByRole('button',{name:'2026-11-05'}).closest('tr')).toHaveTextContent('27 group-daysThrough Nov 6 · 2 days');
 expect(screen.getByRole('button',{name:'2026-11-12'}).closest('tr')).toHaveTextContent('Unavailable');
});

it('compares a weighted point forecast, the individual models and the archive over the same days',()=>{
 const base: ForecastRow={model_id:'A0',region:'study',valid_start:'2026-01-01',valid_end:'2026-11-07',
   calendar_days:310,expected_rate:2,lower_rate:1,upper_rate:3,expected_count:620,observed_count:null,
   archive_valid_end:'2026-11-07',archive_calendar_days:310,archive_observed_count:930,archive_matched:true,
   seasonal_index:1,positive_week_probability:null,conditional_positive_count:null,support_group_days:10,
   history_years:5,support_status:'archive_reports_only',coverage_status:'unknown'};
 const rows=[base,{...base,model_id:'A5',expected_rate:2.2},{...base,model_id:'A1',expected_rate:2.8}];
 const selectOnMap=vi.fn();
 const interval={region:base.region,valid_start:base.valid_start,valid_end:base.valid_end,
   calendar_days:base.calendar_days,lower_rate:1.3,upper_rate:4.2};
 const props={onModelSelect:()=>{},models:models('A0','A5','A1'),archiveThrough:'2026-11-06',
   granularity:'yearly',metric:'expected_rate',title:'Annual forecast',week:'2026-01-01',onWeek:()=>{},
   weightedAverage:{weights:{A0:.25,A5:.75,A1:0},onMap:false,selectOnMap,intervals:[interval]}} as const;
 const {rerender} = render(<SeasonalChart rows={rows} {...props}/>);
 const chart=screen.getByRole('img');
 const lines=Array.from(chart.querySelectorAll('.seasonal-line'));
 expect(new Set(lines.map(line=>line.getAttribute('stroke'))).size).toBe(4);
 expect(new Set(lines.map(line=>line.getAttribute('stroke-dasharray'))).size).toBe(4);
 expect(chart.querySelector('.seasonal-weighted-marker')).toBeInTheDocument();
 expect(chart.querySelectorAll('.seasonal-weighted-interval line')).toHaveLength(3);
 const forecastMarkers=Array.from(chart.querySelectorAll('circle:not(.seasonal-observed-marker)'));
 expect(new Set(forecastMarkers.map(marker=>marker.getAttribute('cx'))).size).toBe(4);
 expect(chart.querySelectorAll('.seasonal-predictive-interval')).toHaveLength(4);
 rerender(<SeasonalChart rows={rows} {...props} weightedAverage={{...props.weightedAverage,onMap:true}}/>);
 expect(chart.querySelectorAll('.seasonal-predictive-interval')).toHaveLength(1);
 expect(chart.querySelector('.seasonal-weighted-interval')).toHaveAttribute('data-emphasized','true');
 expect(chart.querySelectorAll('.seasonal-line')).toHaveLength(4);
 expect(chart.querySelectorAll('circle:not(.seasonal-observed-marker)')).toHaveLength(4);
 expect(screen.getByText('A1 - Harmonic')).toBeVisible();
 expect(within(chart).getByText('Nov 6, 2026',{exact:true})).toBeVisible();
 fireEvent.focus(chart);
 expect(screen.getByRole('tooltip')).toHaveTextContent('Year of 2026 through Nov 6');
 expect(screen.getByRole('tooltip')).toHaveTextContent('A1 - Harmonic2.8');
 expect(screen.getByRole('tooltip')).toHaveTextContent('Weighted average2.1590% predictive range: 1.3 – 4.2A0 25% · A5 75%');
 expect(screen.getByRole('tooltip')).toHaveTextContent('Observed archive rate3');
 fireEvent.click(screen.getByRole('button',{name:'Weighted average'}));
 expect(selectOnMap).toHaveBeenCalledOnce();
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getByRole('columnheader',{name:'A1 - Harmonic'})).toBeVisible();
 expect(screen.getByRole('columnheader',{name:'Observed archive rate'})).toBeVisible();
 expect(screen.getByRole('columnheader',{name:'Weighted average'})).toBeVisible();
 expect(screen.getByRole('cell',{name:/2.15.*1.3 – 4.2/})).toBeVisible();
 const comparison = within(screen.getByRole('region',{name:'Selected period comparison'}));
 expect(comparison.getByRole('heading',{name:'2026'})).toBeVisible();
 expect(comparison.getByText('Weighted average')).toBeVisible();
 expect(comparison.getByText('1.3 – 4.2')).toBeVisible();
 expect(comparison.getByText('Observed archive rate')).toBeVisible();
 const browse = screen.getByRole('button',{name:'All periods'});
 expect(browse).toHaveAttribute('aria-expanded','false');
 fireEvent.click(browse);
 expect(browse).toHaveAttribute('aria-expanded','true');
 expect(screen.getByRole('row',{name:/2026/})).toHaveTextContent('3930 group-daysThrough Nov 6 · 310 days');
 rerender(<SeasonalChart rows={[base,{...rows[1],valid_end:'2027-01-01'},rows[2]]} {...props}/>);
 expect(screen.getByRole('cell',{name:/Unavailable.*90% range.*Unavailable/})).toBeVisible();
 expect(screen.getByRole('row',{name:/2026/})).toHaveTextContent('3930 group-daysThrough Nov 6 · 310 days');

 const fullRows = rows.map(row => ({...row, valid_end:'2027-01-01', calendar_days:365,
   expected_rate:row.expected_rate == null ? null : row.expected_rate+1, archive_matched:false}));
 const fullInterval = {...interval, valid_end:'2027-01-01', calendar_days:365, lower_rate:2, upper_rate:5};
 rerender(<SeasonalChart {...props} rows={fullRows} weightedAverage={{...props.weightedAverage,intervals:[fullInterval]}}
   archiveComparison={{rows, intervals:[interval], loading:false, intervalsLoading:false}}/>);
 expect(screen.getByRole('cell',{name:/3.15.*90% range 2 – 5.*Through Nov 6: 2.15 · 90% range 1.3 – 4.2/})).toBeVisible();
 expect(comparison.getByText('2.15',{selector:'.seasonal-matched-forecast b'})).toBeVisible();
 fireEvent.click(screen.getByRole('tab',{name:'Plot'}));
 fireEvent.focus(screen.getByRole('img'));
 const tooltip = screen.getByRole('tooltip');
 expect(tooltip).toHaveTextContent('Weighted average3.1590% predictive range: 2 – 5');
 const cutoffComparison = within(tooltip).getByRole('region',{name:'Comparison through Nov 6'});
 expect(cutoffComparison).toHaveTextContent('Observed archive rate3');
 expect(cutoffComparison).toHaveTextContent('A0 forecast290% range 1 – 3');
 expect(cutoffComparison).toHaveTextContent('Weighted average2.1590% range 1.3 – 4.2');

 rerender(<SeasonalChart {...props} onModelSelect={undefined} rows={fullRows}
   weightedAverage={{...props.weightedAverage,intervals:[fullInterval]}}
   archiveComparison={{rows, intervals:[interval], loading:false, intervalsLoading:false}}/>);
 const legend = within(screen.getByRole('group',{name:'Plot legend'}));
 const studyChart = screen.getByRole('img');
 const baseline = legend.getByRole('button',{name:'A0 - Baseline',pressed:true});
 fireEvent.click(baseline);
 expect(baseline).toHaveAttribute('aria-pressed','false');
 expect(studyChart.querySelector('.seasonal-line[data-model="A0"]')).not.toBeInTheDocument();
 expect(studyChart.querySelector('.seasonal-predictive-interval[data-model="A0"]')).not.toBeInTheDocument();
 fireEvent.focus(studyChart);
 expect(screen.getByRole('tooltip')).not.toHaveTextContent('A0 forecast');
 expect(screen.getByRole('tooltip')).toHaveTextContent('Weighted average3.15');
 fireEvent.click(legend.getByRole('button',{name:'Weighted average'}));
 fireEvent.click(legend.getByRole('button',{name:'Observed archive rate'}));
 expect(studyChart.querySelector('.seasonal-weighted-line')).not.toBeInTheDocument();
 expect(studyChart.querySelector('.seasonal-observed')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getByRole('columnheader',{name:'A0 - Baseline'})).toBeVisible();
 fireEvent.click(screen.getByRole('tab',{name:'Plot'}));
 fireEvent.click(screen.getByRole('button',{name:'A0 - Baseline',pressed:false}));
 expect(screen.getByRole('img').querySelector('.seasonal-line[data-model="A0"]')).toBeInTheDocument();
});

it.each(['weekly','monthly'] as const)('emphasizes the %s range for the map forecast and keeps every line', granularity=>{
 const edges = granularity==='monthly' ? ['2025-01-01','2025-02-01','2025-03-01'] : ['2025-01-01','2025-01-08','2025-01-15'];
 const periods = edges.slice(0,2).map((valid_start,index)=>({
   region:'study',valid_start,valid_end:edges[index+1],
   calendar_days:granularity==='monthly'?(index===0?31:28):7,
 }));
 const rows: ForecastRow[]=periods.flatMap(period=>['A0','A5'].map((model_id,index)=>({
   ...period,model_id,expected_rate:index+1,expected_count:(index+1)*period.calendar_days,
   observed_count:period.calendar_days,lower_rate:0,upper_rate:4,seasonal_index:1,
   positive_week_probability:null,conditional_positive_count:null,support_group_days:10,
   history_years:5,support_status:'archive_reports_only',coverage_status:'unknown',
 })));
 const intervals=periods.map(period=>({...period,lower_rate:.8,upper_rate:5}));
 const props = {granularity,rows,models:models('A0','A5'),onModelSelect:()=>{},
   metric:'expected_rate',title:'Seasonal curve',week:edges[0],onWeek:()=>{}} as const;
 const weightedAverage = {weights:{A0:.5,A5:.5},intervals,onMap:false,selectOnMap:()=>{}};
 const {rerender} = render(<SeasonalChart {...props} weightedAverage={weightedAverage} mapModelId="A5"/>);
 const chart=screen.getByRole('img');
 expect(chart.querySelectorAll('.seasonal-predictive-band')).toHaveLength(1);
 expect(chart.querySelector('.seasonal-predictive-band')).toHaveAttribute('data-model','A5');
 expect(chart.querySelector('.seasonal-predictive-band')).toHaveAttribute('data-emphasized','true');
 expect(chart.querySelectorAll('.seasonal-line')).toHaveLength(3);
 expect(chart).toHaveAccessibleDescription(expect.stringContaining('90% predictive range shown for A5 - Hurdle.'));
 rerender(<SeasonalChart {...props} weightedAverage={{...weightedAverage,onMap:true}}/>);
 expect(chart.querySelectorAll('.seasonal-predictive-band')).toHaveLength(1);
 expect(chart.querySelector('.seasonal-weighted-band')).toHaveAttribute('data-emphasized','true');
 expect(chart.querySelectorAll('.seasonal-line')).toHaveLength(3);
 expect(within(chart).getByText('5',{exact:true})).toBeInTheDocument();
 rerender(<SeasonalChart {...props} weightedAverage={weightedAverage}/>);
 expect(chart.querySelectorAll('.seasonal-predictive-band')).toHaveLength(3);
 expect(chart.querySelector('.seasonal-predictive-band[data-emphasized=true]')).not.toBeInTheDocument();
 fireEvent.click(openSettings().getByRole('checkbox',{name:'Show uncertainty bands'}));
 closeSettings();
 expect(chart.querySelector('.seasonal-weighted-band')).not.toBeInTheDocument();
 expect(chart.querySelector('.seasonal-observed')).toBeInTheDocument();
 fireEvent.focus(chart);
 expect(screen.getByRole('tooltip')).toHaveTextContent('Weighted average1.590% predictive range: 0.8 – 5');
 fireEvent.click(screen.getByRole('tab',{name:'Table'}));
 expect(screen.getAllByRole('cell',{name:/1.5.*0.8 – 5/})).toHaveLength(2);
});
