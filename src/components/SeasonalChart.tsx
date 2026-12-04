import { ChevronDown, Maximize2 } from 'lucide-react';
import AtlasDialog from './AtlasDialog';
import SeasonalBandCoverage, { type BandCoverage } from './SeasonalBandCoverage';
import SeasonalChartSettings from './SeasonalChartSettings';
import SeasonalDisplayTabs, { type SeasonalDisplay } from './SeasonalDisplayTabs';
import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { archiveThroughLabel, blendMetrics, metricUnits, modelLabel, modelLineStyle, numberText, observedRate, observedSeasonalIndices, valueFor, weightedModelId, wholeAreaOutlookId, weightPercent, type BlendInterval, type ForecastRow, type MapWeights, type Metric, type Origin, type SeasonalModel, periodLabel, type Granularity } from '../data/seasonal';

const weightedLine = { color: 'var(--seasonal-weighted-stroke)', dash: '8 3 2 3' };
const weightedKey = <><svg aria-hidden="true" viewBox="0 0 24 8" width="24" height="8">
  <line x1="0" x2="24" y1="4" y2="4" stroke={weightedLine.color} strokeWidth="2.5" strokeDasharray={weightedLine.dash}/>
</svg> Weighted average</>;
type RateRange = { valid_start: string; lower_rate: number; upper_rate: number };
type PeriodSupport = Pick<ForecastRow, 'region' | 'valid_start' | 'valid_end' | 'calendar_days'>;

function samePeriod(row: PeriodSupport | undefined, period: PeriodSupport) {
  return row?.region === period.region && row.valid_start === period.valid_start &&
    row.valid_end === period.valid_end && row.calendar_days === period.calendar_days;
}

interface Props {
  initialBands?: boolean;
  granularity?: Granularity;
  rows: readonly ForecastRow[];
  loading?: boolean;
  canExpand?: boolean;
  showTable?: boolean;
  visible?: boolean;
  settings?: ReactNode;
  settingsAction?: ReactNode;
  comparisonSettings?: ReactNode;
  settingsHost?: HTMLElement | null;
  collapseAction?: ReactNode;
  ecotypeLabel?: string;
  periodIntervalsAvailable?: boolean;
  coverage?: BandCoverage;
  models: SeasonalModel[];
  origins?: Origin[];
  archiveThrough?: string;
  archiveComparison?: { rows?: readonly ForecastRow[]; loading: boolean; intervals?: readonly BlendInterval[]; intervalsLoading: boolean };
  mapModelId?: string;
  weightedAverage?: {
    weights: MapWeights; onMap: boolean; selectOnMap?: () => void;
    intervals?: readonly BlendInterval[]; intervalsLoading?: boolean;
  };
  onModelSelect?: (modelId: string) => void;
  mapModelIds?: string[];
  metric: Metric;
  title: string;
  week: string;
  onWeek: (week: string) => void;
  sizeReset?: { enabled: boolean; onReset: () => void };
}
export default function SeasonalChart({ initialBands=true, granularity = 'weekly', rows, loading = false, canExpand = true, showTable = true, visible = true, comparisonSettings, settings, settingsAction, settingsHost, collapseAction, ecotypeLabel, periodIntervalsAvailable, coverage, models, origins = [], archiveThrough, archiveComparison, mapModelId, mapModelIds, weightedAverage, onModelSelect, metric, title, week, onWeek, sizeReset }: Props) {
  const viewId = useId();
  const [display, setDisplay] = useState<SeasonalDisplay>('plot');
  const view = showTable ? display : 'plot';
  const [expanded, setExpanded] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  const [plotHeight, setPlotHeight] = useState(170);
  const [hovered, setHovered] = useState<number | null>(null);
  const [showBands, setShowBands] = useState(initialBands);
  const [hiddenLines, setHiddenLines] = useState<string[]>([]);
  const toggleLine = (id: string) => {
    setHovered(null);
    setHiddenLines(current=>current.includes(id)?current.filter(line=>line!==id):[...current,id]);
  };
  const [allPeriodsOpen, setAllPeriodsOpen] = useState(false);
  const tableScroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = tableScroll.current;
    const row = container?.querySelector<HTMLElement>('[data-current="true"]');
    if (!container?.clientHeight || !row) return;
    const headerHeight = container.querySelector('thead')?.offsetHeight ?? 0;
    const top = row.getBoundingClientRect().top - container.getBoundingClientRect().top;
    if (top < headerHeight || top + row.offsetHeight > container.clientHeight) container.scrollTop += top - headerHeight;
  }, [view, week, expanded, loading, allPeriodsOpen, rows]);
  const plot = useRef<SVGSVGElement>(null);
  const curveTooltip = useRef<HTMLDivElement>(null);
  const [plotWidth, setPlotWidth] = useState(720);
  useEffect(() => {
    if (!plot.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setPlotWidth(entry.contentRect.width);
      if (entry.contentRect.height > 0) setPlotHeight(entry.contentRect.height);
    });
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, [expanded, view, loading]);
  const periodName=granularity==='monthly'?'month':granularity==='yearly'?'year':'week';
  const series = models.map((model,index)=>{
    const values = rows.filter(row=>row.model_id===model.id).sort((a,b)=>a.valid_start.localeCompare(b.valid_start));
    return { ...model, ...modelLineStyle(model.id,index), values, byStart: new Map(values.map(row=>[row.valid_start,row])) };
  });
  const primaryByDate = new Map<string, ForecastRow>();
  for (const item of series) for (const row of item.values) {
    if (!primaryByDate.has(row.valid_start)) primaryByDate.set(row.valid_start,row);
  }
  const primary = [...primaryByDate.values()].sort((a,b)=>a.valid_start.localeCompare(b.valid_start));
  const contributors = series.flatMap(({ id, byStart }) => {
    const weight = weightedAverage?.weights[id] ?? 0;
    return weight > 0 ? [{ id, byStart, weight }] : [];
  });
  const blendValue = (period: PeriodSupport, lookup: (contributor: typeof contributors[number]) => ForecastRow | undefined) => {
    let value = 0;
    for (const contributor of contributors) {
      const row = lookup(contributor);
      if (!row || !samePeriod(row, period)) return null;
      const component = valueFor(row, metric);
      if (component == null || !Number.isFinite(component)) return null;
      value += component * contributor.weight;
    }
    return value;
  };
  const blended = contributors.length > 0 && blendMetrics.has(metric) ? new Map(primary.map(period => [
    period.valid_start, blendValue(period, ({ byStart }) => byStart.get(period.valid_start)),
  ])) : null;
  const blendLabel = contributors.map(({ id, weight })=>`${id} ${weightPercent.format(weight)}`).join(' · ');
  const weightedRanges = new Map<string, RateRange>();
  if (blended && metric === 'expected_rate' && weightedAverage?.intervals) {
    const intervals = new Map(weightedAverage.intervals.map(interval => [interval.valid_start, interval]));
    for (const period of primary) {
      const interval = intervals.get(period.valid_start);
      if (blended.get(period.valid_start) != null && interval &&
          interval.region === period.region && interval.valid_end === period.valid_end &&
          interval.calendar_days === period.calendar_days &&
          interval.lower_rate != null && interval.upper_rate != null) {
        weightedRanges.set(period.valid_start, {
          valid_start: period.valid_start, lower_rate: interval.lower_rate, upper_rate: interval.upper_rate,
        });
      }
    }
  }
  const weightedRangeText = (period: string) => {
    const range = weightedRanges.get(period);
    if (range) return `${numberText(range.lower_rate)} – ${numberText(range.upper_rate)}`;
    return weightedAverage?.intervalsLoading ? 'Loading…' : 'Unavailable';
  };
  const plotSeries = series.filter(model=>!hiddenLines.includes(model.id));
  const plotBlend = Boolean(blended) && !hiddenLines.includes(weightedModelId);
  const manyModels = plotSeries.length + (plotBlend ? 1 : 0) > 2;
  const plotLabels = [...plotSeries.map(model=>model.id===wholeAreaOutlookId?model.name:model.id),...(plotBlend?['weighted average']:[])];
  const plotName = plotLabels.length ? `${title}: ${plotLabels.join(' compared with ')}` : title;
  const years=[...new Set(primary.map(r=>r.valid_start.slice(0,4)))];
  const dateKey = (date: string) => date.slice(0, 10);
  const segments = <T extends ForecastRow,>(data: T[]) => {
    const parts: T[][] = [];
    for (const row of data) {
      const current = parts.at(-1);
      const previous = current?.at(-1);
      if (current && previous && dateKey(previous.valid_end) === dateKey(row.valid_start)) current.push(row);
      else parts.push([row]);
    }
    return parts;
  };
  const stamp=(row:ForecastRow)=>Date.parse(row.valid_start);
  const start=primary.length?stamp(primary[0]):0, end=primary.length?stamp(primary[primary.length-1]):1;
  const observedIndices = metric === 'seasonal_index' ? observedSeasonalIndices(primary) : undefined;
  const observedValue = metric === 'expected_rate' ? observedRate
    : (row: ForecastRow) => observedIndices?.get(row.valid_start) ?? null;
  const observedSeriesLabel = metric === 'seasonal_index' ? 'Observed seasonal index' : 'Observed archive rate';
  const hasObservations = primary.some(row => observedValue(row) != null);
  const plotObservations = hasObservations && !hiddenLines.includes('observed');
  const pointIntervals = primary.length === 1 || granularity === 'yearly';
  const hasBounds = (row: ForecastRow): row is ForecastRow & RateRange => row.lower_rate != null && row.upper_rate != null;
  const modelsWithRanges = series.filter(({values})=>values.some(hasBounds));
  const hasNovemberOutlook = series.some(item=>item.id===wholeAreaOutlookId);
  const canShowBands = metric === 'expected_rate' && (modelsWithRanges.length > 0 || weightedRanges.size > 0);
  const showUncertainty = canShowBands && showBands;
  const weightedOnMap = Boolean(weightedAverage?.onMap);
  const rangeFollowsMap = Boolean(mapModelId || weightedOnMap);
  const shownModelRanges = showUncertainty
    ? modelsWithRanges.filter(model=>!hiddenLines.includes(model.id)&&(!rangeFollowsMap || model.id === mapModelId))
    : [];
  const showModelRange = (id: string) => shownModelRanges.some(model=>model.id===id);
  const showWeightedRange = showUncertainty && plotBlend && (!rangeFollowsMap || weightedOnMap);
  const coverageModels = (view==='table' && canShowBands ? modelsWithRanges : shownModelRanges)
    .map(item => ({ id: item.id, label: modelLabel(item) }));
  if (weightedRanges.size && (view==='table' || showWeightedRange)) {
    coverageModels.push({ id: weightedModelId, label: 'Weighted average' });
  }
  const values = [
    ...plotSeries.flatMap(model=>model.values.map(row=>valueFor(row,metric))),
    ...(plotBlend && blended ? blended.values() : []),
    ...shownModelRanges.flatMap(model=>model.values.filter(hasBounds).map(row=>row.upper_rate)),
    ...(showWeightedRange ? Array.from(weightedRanges.values(), range => range.upper_rate) : []),
    ...(plotObservations ? primary.map(observedValue) : []),
  ].filter((value): value is number => value != null);
  const cutoffTime = archiveThrough ? Date.parse(`${archiveThrough}T00:00:00Z`) : NaN;
  const cutoffEnd = Number.isFinite(cutoffTime) ? new Date(cutoffTime + 86_400_000).toISOString().slice(0,10) : null;
  const cutoffIndex = plotObservations && cutoffEnd
    ? primary.findIndex(row=>row.archive_valid_end?.slice(0,10)===cutoffEnd && observedValue(row)!=null)
    : -1;
  const max = Math.max(...values, .01), W = plotWidth, H = plotHeight, left = 55;
  const right = W - 20;
  const labelTop = expanded ? 25 : 17;
  const cutoffLane = cutoffIndex>=0?14:0;
  const top = labelTop + cutoffLane;
  const bottom = H - (expanded ? 35 : 23);
  const timeX = (time: number) => start===end ? (left+right)/2 : left + (time-start)/(end-start)*(right-left);
  const x = (i: number) => timeX(stamp(primary[i]));
  const y = (v: number) => bottom - v / max * (bottom - top);
  const pointX = (period: number, model: number) => {
    const count = plotSeries.length + (plotBlend ? 1 : 0);
    return x(period) + (model - (count - 1)/2) * (plotBlend ? 6 : 7);
  };
  const line = (data: ForecastRow[], measure: (row: ForecastRow) => number | null, endDate = (row: ForecastRow) => row.valid_end) => {
    let previousEnd: string | undefined;
    return data.map(row => {
      const value = measure(row);
      const command = previousEnd === dateKey(row.valid_start) ? 'L' : 'M';
      previousEnd = value == null ? undefined : dateKey(endDate(row));
      return value == null ? '' : `${command}${timeX(stamp(row))},${y(value)}`;
    }).join(' ');
  };
  const band = (data: Pick<ForecastRow, 'valid_start'|'lower_rate'|'upper_rate'>[]) => [
    ...data.map(r => `${timeX(Date.parse(r.valid_start))},${y(r.upper_rate??0)}`),
    ...data.map(r => `${timeX(Date.parse(r.valid_start))},${y(r.lower_rate??0)}`).reverse(),
  ].join(' ');
  const intervalWhiskers = (position: number, lower: number, upper: number) => <>
    <line x1={position} x2={position} y1={y(lower)} y2={y(upper)}/>
    <line x1={position-3} x2={position+3} y1={y(lower)} y2={y(lower)}/>
    <line x1={position-3} x2={position+3} y1={y(upper)} y2={y(upper)}/>
  </>;
  const weightedBands: RateRange[][] = [];
  if (showWeightedRange && !pointIntervals) {
    for (const part of segments(primary)) {
      let contiguous: RateRange[] = [];
      for (const period of part) {
        const range = weightedRanges.get(period.valid_start);
        if (!range) {
          contiguous = [];
          continue;
        }
        if (!contiguous.length) weightedBands.push(contiguous);
        contiguous.push(range);
      }
    }
  }
  const originSpans = origins.flatMap(({date,kind})=>{
    const year = date.slice(0,4);
    const first = primary.findIndex(row=>row.valid_start.startsWith(year));
    if (first<0) return [];
    if (start===end) return [{kind,year,from:left,to:right}];
    if (granularity==='yearly') {
      // Annual points use half-year bands so omitted years stay visible as gaps.
      const point = stamp(primary[first]);
      const halfYear = (Date.parse(`${Number(year)+1}-01-01`)-point)/2;
      return [{kind,year,from:Math.max(left,timeX(point-halfYear)),to:Math.min(right,timeX(point+halfYear))}];
    }
    const last = primary.filter(row=>row.valid_start.startsWith(year)).at(-1)!;
    return [{kind,year,from:x(first),to:Math.min(right,timeX(Date.parse(last.valid_end)))}];
  });
  const kinds = [
    {kind:'retrospective_backtest',label:'Backtests'},
    {kind:'research_projection',label:'Projections'},
  ];
  const originLabels = kinds.flatMap(({kind,label})=>{
    const spans = originSpans.filter(span=>span.kind===kind);
    if (!spans.length) return [];
    return [{kind,label,years:spans.map(span=>span.year).join(', '),center:(spans[0].from+spans.at(-1)!.to)/2}];
  });
  const cutoffValue = cutoffIndex>=0?observedValue(primary[cutoffIndex]):null;
  const cutoff = cutoffValue == null ? null : {
    x:x(cutoffIndex), y:y(cutoffValue),
    date:new Date(cutoffTime).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}),
  };
  const cutoffLabelX = cutoff && Math.max(40, Math.min(W-40, cutoff.x));
  const focusedModel = shownModelRanges.find(item => item.id === mapModelId);
  const focusedRangeLabel = weightedOnMap && showWeightedRange && weightedRanges.size > 0 ? 'the weighted average'
    : focusedModel ? modelLabel(focusedModel) : '';
  const chartDescription = [
    'Use the left and right arrow keys to inspect periods. Press Enter to select a period.',
    ...originLabels.map(({label,years})=>`${label} for ${years}.`),
    cutoff?`Observed archive through ${cutoff.date}.`:'',
    focusedRangeLabel?`90% predictive range shown for ${focusedRangeLabel}. Compare available ranges in the tooltip${showTable?' and table':''}.`:'',
  ].filter(Boolean).join(' ');
  const selected = primary.findIndex(r => r.valid_start.slice(0,10) === week);
  const selectedPeriod = primary[selected];
  const active = hovered == null ? undefined : primary[hovered];
  const tooltipAnchor = visible && active && hovered != null ? x(hovered) / W : null;
  useLayoutEffect(() => {
    const chart = plot.current;
    const tooltip = curveTooltip.current;
    if (!chart || !tooltip || tooltipAnchor == null) return;

    // Keep the readout outside the timeline and dialog scroll clips.
    tooltip.showPopover?.();
    const place = () => {
      const bounds = chart.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = tooltip;
      const margin = 8;
      const gap = 12;
      const anchor = bounds.left + bounds.width * tooltipAnchor;
      const right = anchor + gap;
      const left = right + width <= window.innerWidth - margin ? right : anchor - gap - width;
      const top = expanded ? bounds.top + margin : bounds.bottom - height;
      tooltip.style.left = `${Math.max(margin, Math.min(left, window.innerWidth - width - margin))}px`;
      tooltip.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - height - margin))}px`;
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place);
    observer?.observe(tooltip);
    observer?.observe(chart);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [tooltipAnchor, expanded, view, loading]);
  const activeObservedValue = active ? observedValue(active) : null;
  const activeThrough = active ? archiveThroughLabel(active) : null;
  const forecastSupportLabel = (row: ForecastRow) => {
    const through = archiveThroughLabel(row);
    if (!through || granularity === 'weekly') return undefined;
    return row.archive_matched ? `Forecast through ${through}` : `Full ${periodName} forecast · Archive through ${through}`;
  };
  const matchedComparison = (period: ForecastRow) => {
    const through = archiveThroughLabel(period);
    const observed = observedRate(period);
    if (!archiveComparison || metric !== 'expected_rate' || period.archive_matched || !through || observed == null ||
        !period.archive_valid_end || !period.archive_calendar_days) return;
    const days = period.archive_calendar_days;
    const support = { ...period, valid_end: period.archive_valid_end, calendar_days: days };
    const matchedRows = new Map(archiveComparison.rows?.filter(row => row.archive_matched && samePeriod(row, support))
      .map(row => [row.model_id, row]));
    const range = (row?: Pick<ForecastRow, 'lower_rate' | 'upper_rate'>) => row?.lower_rate != null && row.upper_rate != null
      ? `${numberText(row.lower_rate)} – ${numberText(row.upper_rate)}` : undefined;
    const display = (value: number | null | undefined) => archiveComparison.loading ? 'Loading…' : numberText(value);
    const entries = series.map(item => {
      const row = matchedRows.get(item.id);
      return { id:item.id, label:modelLabel(item), value:display(row?.expected_rate), range:range(row) };
    });
    if (blended) {
      const mean = blendValue(support, ({ id }) => matchedRows.get(id));
      const interval = mean == null ? undefined : archiveComparison.intervals?.find(row => samePeriod(row, support));
      entries.push({ id:'weighted', label:'Weighted average', value:display(mean),
        range:range(interval) ?? (mean != null && archiveComparison.intervalsLoading ? 'Loading…' : undefined) });
    }
    return { through, days, observed, entries };
  };
  const matched = active ? matchedComparison(active) : undefined;
  const visibleMatched = matched?.entries.filter(entry=>entry.id==='weighted'?plotBlend:!hiddenLines.includes(entry.id));
  const activeComparison = matched && (plotObservations || visibleMatched?.length) ? matched : undefined;
  const findPeriodAt = (clientX: number) => {
    const rect = plot.current?.getBoundingClientRect();
    if (!rect?.width || !primary.length) return null;
    const position = (clientX - rect.left) * W / rect.width;
    return primary.reduce((best,_,i)=>Math.abs(x(i)-position)<Math.abs(x(best)-position)?i:best,0);
  };
  const selectPeriod = (index: number | null) => {
    if (index==null || !primary[index]) return;
    setHovered(index);
    onWeek(primary[index].valid_start.slice(0,10));
  };
  const observedLabel = metric==='seasonal_index'?'Observed seasonal index':metric==='expected_rate'?'Observed archive rate':'Observed count (group-days)';
  const comparisonEntries = (period: ForecastRow) => {
    const matched = matchedComparison(period);
    const matchedDetail = (id: string) => {
      const entry = matched?.entries.find(item => item.id === id);
      return entry && matched && <small className="seasonal-table-range seasonal-matched-forecast">
        Through {matched.through}: <b>{entry.value}</b>{entry.range && ` · 90% range ${entry.range}`}
      </small>;
    };
    const entries = series.map(item=>{
      const row = item.byStart.get(period.valid_start);
      const range = row?.lower_rate!=null && row?.upper_rate!=null
        ? `${numberText(row.lower_rate)} – ${numberText(row.upper_rate)}` : 'Unavailable';
      return {
        id:item.id, label:modelLabel(item), value:row?valueFor(row,metric):null,
        detail:metric==='expected_rate' ? <><small className="seasonal-table-range"><span>90% range</span> {range}</small>{matchedDetail(item.id)}</> : null,
      };
    });
    if (blended) entries.push({
      id:'weighted', label:'Weighted average', value:blended.get(period.valid_start)??null,
      detail:metric==='expected_rate' ? <><small className="seasonal-table-range"><span>90% range</span> {weightedRangeText(period.valid_start)}</small>{matchedDetail('weighted')}</> : null,
    });
    const rate = observedRate(period);
    const through = archiveThroughLabel(period);
    return [...entries, {
      id:'observed', label:observedLabel, value:metric==='seasonal_index'?observedValue(period):metric==='expected_rate'?rate:period.archive_observed_count??period.observed_count,
      detail:<>
        {metric==='expected_rate'&&rate!=null&&<small className="seasonal-table-range">{numberText(period.archive_observed_count ?? period.observed_count)} group-days</small>}
        {through&&<small className="seasonal-table-range">Through {through} · {period.archive_calendar_days} days</small>}
      </>,
    }];
  };
  const settingsControl = <SeasonalChartSettings align={settingsHost===undefined?'start':'end'}>
      {comparisonSettings??<>{settings}
      <div className="seasonal-chart-settings-footer">
        <label className="seasonal-toggle seasonal-band-toggle" title={canShowBands
          ? onModelSelect
            ? 'Show the central 90% predictive range for the forecast on the map. With a difference map, ranges describe the individual forecasts.'
            : 'Show the central 90% predictive ranges for the study-wide forecasts.'
          : 'Available when the expected reporting rate has predictive ranges.'}>
          <input type="checkbox" checked={showBands} disabled={!canShowBands}
            onChange={e=>setShowBands(e.target.checked)}/>
          Show uncertainty bands
        </label>
        {settingsAction}
      </div></>}
  </SeasonalChartSettings>;
  const showActions = !expanded && Boolean(canExpand||sizeReset||collapseAction);
  const inlineSettings = settingsHost===undefined && visible;
  const chart = <section className={`seasonal-card seasonal-chart${expanded ? ' seasonal-chart-expanded' : ''}`} aria-label={title}>
    {settingsHost&&createPortal(settingsControl,settingsHost)}
    {(showTable||inlineSettings||ecotypeLabel||showActions)&&<div className="seasonal-chart-toolbar">
    <div className="seasonal-chart-view">
    {showTable&&<SeasonalDisplayTabs id={viewId} label="Forecast display" view={view}
      onChange={mode=>{setHovered(null);setDisplay(mode);}}/>}
    {inlineSettings&&settingsControl}
    {ecotypeLabel&&<span className="seasonal-chart-ecotype">{ecotypeLabel}</span>}
    </div>
    {showActions&&<div className="seasonal-chart-actions">
      {sizeReset&&<button type="button" className="seasonal-reset-size" aria-disabled={!sizeReset.enabled}
        onClick={()=>{if(sizeReset.enabled)sizeReset.onReset();}}>Reset size</button>}
      {canExpand&&<button ref={expandButton} className="seasonal-expand-button" onClick={()=>{setHovered(null);setExpanded(true);}} aria-label="Expand seasonal curve"><Maximize2 size={14} aria-hidden="true"/> Expand</button>}
      {collapseAction}
    </div>}
    </div>}
    <div className="seasonal-chart-content" role={showTable?'tabpanel':undefined}
      id={showTable?`${viewId}-panel`:undefined} aria-labelledby={showTable?`${viewId}-${view}`:undefined}>
    {coverage && !loading && <SeasonalBandCoverage coverage={coverage} granularity={granularity} models={coverageModels}/>}
    {granularity!=='weekly'&&<details className="seasonal-period-note">
      <summary>{hasNovemberOutlook?'How calendar-period rates and ranges are calculated':granularity==='monthly'?'Monthly rates use day-weighted weeks':'Yearly rates combine the weekly forecasts'}</summary>
      {hasNovemberOutlook&&<p>The November outlook divides the saved count by the calendar days in the period. Its 90% ranges use historical forecast errors for that period length.</p>}
      {series.some(item=>item.id!==wholeAreaOutlookId)&&<p>{(periodIntervalsAvailable??modelsWithRanges.length>0)
        ? 'The 90% ranges use uniform allocation within each week. For A8, each timing shift applies across the full year.'
        : 'Period uncertainty is unavailable for this run.'}</p>}
    </details>}
    {loading?<p className="seasonal-chart-loading" role="status">Loading seasonal curve…</p>:models.length===0?<p className="seasonal-chart-loading" role="status">Choose a model with forecasts for this view, time scale, and year.</p>:view==='plot'?<>
    <div className="seasonal-plot" style={{'--seasonal-cutoff-height':`${cutoffLane}px`} as CSSProperties}
      onPointerLeave={()=>setHovered(null)}>
    <svg ref={plot} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0}
      onPointerMove={e=>{if(e.pointerType!=='touch')setHovered(findPeriodAt(e.clientX));}}
      onClick={e=>selectPeriod(findPeriodAt(e.clientX))}
      onFocus={()=>setHovered(Math.max(0,selected))} onBlur={()=>setHovered(null)} onKeyDown={e=>{
        if(e.key==='Escape'){setHovered(null);return;}
        const current = hovered??Math.max(0,selected);
        if(e.key==='Enter'||e.key===' '){e.preventDefault();selectPeriod(current);}
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
          e.preventDefault();
          setHovered(Math.max(0,Math.min(primary.length-1,current+(e.key==='ArrowRight'?1:-1))));
        }
      }} aria-label={plotName} aria-describedby={`${viewId}-plot-context`}>
      <desc id={`${viewId}-plot-context`}>{chartDescription}</desc>
      {originSpans.filter(span=>span.kind==='research_projection').map(({year,from,to})=>
        <rect key={year} x={from} y={top} width={Math.max(0,to-from)} height={bottom-top}
          className="seasonal-projection-span"/>)}
      {originLabels.map(({kind,label,center})=>
        <text key={kind} x={center} y={labelTop-5} textAnchor="middle" className="seasonal-origin-label">{label}</text>)}
      {[0, .5, 1].map(f => <g key={f}><line x1={left} x2={W-20} y1={y(max*f)} y2={y(max*f)} className="seasonal-grid"/><text x={left-8} y={y(max*f)+4} textAnchor="end">{numberText(max*f)}</text></g>)}
      {cutoff&&cutoffLabelX!=null&&<g className="seasonal-cutoff">
        <line x1={cutoff.x} y1={cutoff.y} x2={cutoffLabelX} y2={top-2}/>
        <text x={cutoffLabelX} y={top-5} textAnchor="middle">{cutoff.date}</text>
      </g>}
      {!pointIntervals && shownModelRanges.map(item=>segments(item.values.filter(hasBounds)).map((part,i)=>part.length>1
        ? <polygon key={`${item.id}-${i}`} points={band(part)} fill={item.color} stroke={item.color}
            className="seasonal-predictive-band" data-model={item.id} data-emphasized={item.id===mapModelId}/>
        : <g key={`${item.id}-${i}`} stroke={item.color} className="seasonal-predictive-interval" data-model={item.id}>
            {intervalWhiskers(timeX(stamp(part[0])),part[0].lower_rate,part[0].upper_rate)}
          </g>))}
      {weightedBands.map(part=>part.length>1
        ? <polygon key={part[0].valid_start} points={band(part)} fill={weightedLine.color} stroke={weightedLine.color}
            className="seasonal-predictive-band seasonal-weighted-band" data-emphasized={weightedOnMap}/>
        : <g key={part[0].valid_start} stroke={weightedLine.color} className="seasonal-predictive-interval seasonal-weighted-interval"
            data-emphasized={weightedOnMap}>
          {intervalWhiskers(timeX(Date.parse(part[0].valid_start)),part[0].lower_rate,part[0].upper_rate)}
        </g>)}
      {plotSeries.map(item=><path key={item.id} d={line(item.values,r=>valueFor(r,metric))}
        stroke={item.color} strokeDasharray={item.dash} vectorEffect="non-scaling-stroke" className="seasonal-line" data-model={item.id}/>)}
      {!pointIntervals&&plotSeries.flatMap(item=>segments(item.values).filter(part=>part.length===1).map(([row])=>{
        const value=valueFor(row,metric);
        return value==null?null:<circle key={item.id+row.valid_start} cx={timeX(stamp(row))} cy={y(value)} r={3} fill={item.color}/>;
      }))}
      {plotBlend&&blended&&<path d={line(primary,row=>blended.get(row.valid_start)??null)}
        stroke={weightedLine.color} strokeDasharray={weightedLine.dash}
        vectorEffect="non-scaling-stroke" className="seasonal-line seasonal-weighted-line"/>}
      {plotObservations && <path d={line(primary,row=>granularity==='yearly'&&archiveThroughLabel(row)?null:observedValue(row),
        row=>row.archive_valid_end??row.valid_end)} className="seasonal-observed"/>}
      {plotObservations && primary.map((row,i)=>{
        const value = observedValue(row);
        const through = archiveThroughLabel(row);
        if (value==null || (!through && i!==cutoffIndex && granularity!=='yearly' && primary.length!==1)) return null;
        return <circle key={row.valid_start} className="seasonal-observed-marker" cx={x(i)} cy={y(value)}
          r={3} fill={through||i===cutoffIndex?'none':'currentColor'} stroke="currentColor"/>;
      })}
      {pointIntervals&&primary.map((point,i)=>{
        const weightedValue = blended?.get(point.valid_start);
        const weightedRange = weightedRanges.get(point.valid_start);
        const weightedPosition = pointX(i, plotSeries.length);
        return <g key={point.valid_start}>
          {plotSeries.map((item,index)=>{
            const row=item.byStart.get(point.valid_start);
            const value=row?valueFor(row,metric):null;
            if (!row || value==null) return null;
            const pos=pointX(i,index);
            return <g key={item.id} stroke={item.color}>
              {showModelRange(item.id)&&row.lower_rate!=null&&row.upper_rate!=null&&
                <g className="seasonal-predictive-interval" data-model={item.id} data-emphasized={item.id===mapModelId}>
                  {intervalWhiskers(pos,row.lower_rate,row.upper_rate)}
                </g>}
              <circle cx={pos} cy={y(value)} r={3} fill={item.color}/>
            </g>;
          })}
          {plotBlend&&weightedValue!=null&&<>
            {showWeightedRange&&weightedRange&&<g stroke={weightedLine.color}
              className="seasonal-predictive-interval seasonal-weighted-interval" data-emphasized={weightedOnMap}>
              {intervalWhiskers(weightedPosition,weightedRange.lower_rate,weightedRange.upper_rate)}
            </g>}
            <circle className="seasonal-weighted-marker" cx={weightedPosition} cy={y(weightedValue)} r={3} fill={weightedLine.color}/>
          </>}
        </g>;
      })}
      {selected>=0 && <line x1={x(selected)} x2={x(selected)} y1={top} y2={bottom} stroke="currentColor" strokeDasharray="2 5" opacity=".4"/>}
      {hovered!=null && active && <line x1={x(hovered)} x2={x(hovered)} y1={top} y2={bottom} stroke="currentColor" opacity=".6"/>}
      {(years.length>1?years.map(year=>primary.findIndex(r=>r.valid_start.startsWith(year))):granularity==='weekly'?[0,13,26,39,52]:granularity==='monthly'?[0,3,6,9,11]:[0]).filter(i=>i<primary.length).map(i=><text key={i} x={x(i)} y={bottom+17} textAnchor="middle">{granularity==='yearly'||years.length>1?primary[i].valid_start.slice(0,4):primary[i].valid_start.slice(5,10)}</text>)}
    </svg>
    {visible && active && <div ref={curveTooltip} popover="manual" className="seasonal-curve-tooltip" data-many-models={manyModels} role="tooltip">
      <strong>{periodName[0].toUpperCase()+periodName.slice(1)} of {periodLabel(active.valid_start,granularity)}{active.archive_matched&&` through ${activeThrough}`}</strong><small>{metricUnits[metric]}</small>
      {activeThrough&&!active.archive_matched&&granularity!=='weekly'&&<small>{forecastSupportLabel(active)}</small>}
      {plotSeries.map(item=>{
        const row=item.byStart.get(active.valid_start);
        return <div key={item.id}><b>{modelLabel(item)}</b><span>{numberText(row?valueFor(row,metric):null)}</span>
          {metric==='expected_rate'&&<small>90% predictive range: {row?.lower_rate!=null&&row?.upper_rate!=null?`${numberText(row.lower_rate)} – ${numberText(row.upper_rate)}`:'Unavailable'}</small>}
        </div>;
      })}
      {plotBlend&&blended&&<div><b>Weighted average</b><span>{numberText(blended.get(active.valid_start))}</span>
        {metric==='expected_rate'&&<small>90% predictive range: {weightedRangeText(active.valid_start)}</small>}
        <small>{blendLabel}</small></div>}
      {activeComparison ? <section className="seasonal-archive-comparison" aria-label={`Comparison through ${activeComparison.through}`}>
        <b>Through {activeComparison.through} · {activeComparison.days} days</b>
        <dl>
          {plotObservations&&<div className="seasonal-archive-observed"><dt>Observed archive rate</dt><dd><b>{numberText(activeComparison.observed)}</b></dd></div>}
          {visibleMatched?.map(entry=><div key={entry.id}>
            <dt title={entry.label}>{entry.id === 'weighted' ? entry.label : `${entry.id} forecast`}</dt>
            <dd><b>{entry.value}</b>{entry.range&&<small>90% range {entry.range}</small>}</dd>
          </div>)}
        </dl>
      </section> : plotObservations&&activeObservedValue!=null&&<div><b>{observedSeriesLabel}</b><span>{numberText(activeObservedValue)}</span>
        {activeThrough&&<small>Through {activeThrough} · {active.archive_calendar_days} calendar days</small>}
      </div>}
      {metric==='seasonal_index'&&activeObservedValue==null&&observedRate(active)!=null&&
        <small>Observed seasonal index requires a complete archive year with reports.</small>}
      {metric!=='expected_rate'&&<small>No predictive range is supplied for this metric.</small>}
    </div>}
    </div>
    <div className="seasonal-chart-key" role="group" aria-label="Plot legend">
      {series.map(item=>{
        const label = <><svg aria-hidden="true" viewBox="0 0 24 8" width="24" height="8">
          <line x1="0" x2="24" y1="4" y2="4" stroke={item.color} strokeWidth="2.3" strokeDasharray={item.dash}/>
        </svg> {modelLabel(item)}</>;
        if (!onModelSelect) return <button type="button" className="seasonal-legend-toggle" key={item.id}
          aria-pressed={!hiddenLines.includes(item.id)} onClick={()=>toggleLine(item.id)}>{label}</button>;
        const availableOnMap = mapModelIds?.includes(item.id) ?? true;
        return <button type="button" key={item.id} aria-pressed={item.id===mapModelId} disabled={!availableOnMap}
          title={availableOnMap ? `Show ${modelLabel(item)} on the map` : 'Grid forecast unavailable for this period'}
          onClick={()=>onModelSelect(item.id)}>{label}</button>;
      })}
      {blended&&weightedAverage&&(onModelSelect
        ? <button type="button" aria-pressed={weightedAverage.onMap} disabled={!weightedAverage.selectOnMap}
            title={weightedAverage.selectOnMap?'Show the weighted average on the map':'Select two grid models to show a weighted map'}
            onClick={weightedAverage.selectOnMap}>{weightedKey}</button>
        : <button type="button" className="seasonal-legend-toggle" aria-pressed={plotBlend}
            onClick={()=>toggleLine(weightedModelId)}>{weightedKey}</button>)}
      {hasObservations&&(onModelSelect ? <span>··· {observedSeriesLabel}</span>
        : <button type="button" className="seasonal-legend-toggle" aria-pressed={plotObservations}
            onClick={()=>toggleLine('observed')}><span aria-hidden="true">··· </span>{observedSeriesLabel}</button>)}
    </div>
    </>:<div className="seasonal-table-comparison">
      <p id={`${viewId}-table-units`} className="seasonal-table-units">{metricUnits[metric]}
        {metric==='expected_rate'&&(canShowBands?' · central 90% predictive ranges':' · predictive ranges unavailable')}
      </p>
      {selectedPeriod&&<section className="seasonal-selected-period" aria-label="Selected period comparison" aria-describedby={`${viewId}-table-units`}>
        <header>
          <h3>{periodLabel(selectedPeriod.valid_start,granularity)}</h3>
          {forecastSupportLabel(selectedPeriod)&&<small>{forecastSupportLabel(selectedPeriod)}</small>}
        </header>
        <dl>
          {comparisonEntries(selectedPeriod).map(entry=><div key={entry.id} data-comparison-entry={entry.id}>
            <dt>{entry.label}</dt>
            <dd><strong className="seasonal-table-forecast">{numberText(entry.value)}</strong>{entry.detail}</dd>
          </div>)}
        </dl>
      </section>}
      <button type="button" className="seasonal-all-periods-toggle" aria-expanded={allPeriodsOpen} aria-controls={`${viewId}-all-periods`}
        onClick={()=>setAllPeriodsOpen(open=>!open)}>All periods <ChevronDown size={14} aria-hidden="true"/></button>
      {allPeriodsOpen&&<p className="seasonal-table-scroll-hint">Scroll sideways to compare model columns.</p>}
      <div id={`${viewId}-all-periods`} ref={tableScroll} className="seasonal-table-scroll seasonal-values-view"
        data-mobile-open={allPeriodsOpen} role="region" aria-label="All forecast periods" tabIndex={0}>
        <table aria-describedby={`${viewId}-table-units`}>
        <thead><tr><th scope="col">{periodName[0].toUpperCase()+periodName.slice(1)}</th>{series.map(item=><th scope="col" key={item.id}>{modelLabel(item)}</th>)}{blended&&<th scope="col" title={blendLabel}>Weighted average</th>}<th scope="col">{observedLabel}</th></tr></thead>
        <tbody>{primary.map(r=>{
        const current = r.valid_start.slice(0,10)===week;
        return <tr key={r.valid_start} data-current={current}>
          <th scope="row"><button aria-current={current?'date':undefined} onClick={()=>onWeek(r.valid_start.slice(0,10))}>{periodLabel(r.valid_start,granularity)}</button>{forecastSupportLabel(r)&&<small className="seasonal-table-range">{forecastSupportLabel(r)}</small>}{current&&<small className="seasonal-current-week">Selected</small>}</th>
          {comparisonEntries(r).map(entry=><td key={entry.id}>
            <strong className={entry.id==='observed'?undefined:'seasonal-table-forecast'}>{numberText(entry.value)}</strong>{entry.detail}
          </td>)}
        </tr>;
        })}</tbody></table>
      </div>
    </div>}
    </div>
  </section>;
  return expanded ? <AtlasDialog title={title} onClose={()=>{setHovered(null);setExpanded(false);requestAnimationFrame(()=>expandButton.current?.focus());}}>{chart}</AtlasDialog> : chart;
}
