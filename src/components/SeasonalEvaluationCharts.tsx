import { Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { modelLabel, modelLineStyle, numberText, type EvaluationScope, type SeasonalDiagnostics, type SeasonalModel } from '../data/seasonal';

type Point = { x: number; y: number };
type Trace = { model: SeasonalModel; style: ReturnType<typeof modelLineStyle>; segments: Point[][] };
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });

export function EvaluationPlot({ title, description, traces, ticks, xLabel, yLabel, xMin, xMax, yMax, yMin=0, compactHeight,
  readingLabel, periodLabel = 'Week of', calibration = false, stacked, expanded, hidden, onToggleExpand }: {
  title: string; description: string; traces: Trace[]; ticks: {value: number; label: string}[];
  xLabel: string; yLabel: string; xMin: number; xMax: number; yMax: number; yMin?:number; compactHeight?:number; calibration?: boolean; readingLabel?: string; periodLabel?: string;
  stacked: boolean; expanded: boolean; hidden: boolean; onToggleExpand: () => void;
}) {
  const id = useId();
  const expandButton = useRef<HTMLButtonElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const ExpandIcon = expanded ? Minimize2 : Maximize2;
  const [activeX, setActiveX] = useState<number | null>(null);
  const [plotWidth, setPlotWidth] = useState(600);
  useEffect(() => {
    if (!plot.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0) setPlotWidth(width);
    });
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, []);
  const narrow = plotWidth < 360;
  const naturalHeight = Math.max(220, Math.round(plotWidth * 244 / 600));
  const plotHeight = stacked && expanded
    ? Math.min(680, Math.max(420, naturalHeight + 150))
    : stacked ? Math.min(compactHeight??520, naturalHeight) : naturalHeight;
  const frame = { left: narrow ? 61 : 82, right: plotWidth - 20, top: 15, bottom: plotHeight - 49 };
  const visibleTicks = narrow && ticks.length > 3 ? ticks.filter((_, index) => index % 2 === 0) : ticks;
  const x = (value: number) => frame.left + (value - xMin) / (xMax - xMin) * (frame.right - frame.left);
  const y = (value: number) => frame.bottom - (value-yMin) / (yMax-yMin) * (frame.bottom - frame.top);
  const format = calibration ? (value: number) => percent.format(value) : numberText;
  const positions = Array.from(new Set(traces.flatMap(trace=>trace.segments.flatMap(part=>part.map(point=>point.x)))))
    .sort((left, right)=>left-right);
  const activeIndex = activeX == null ? -1 : positions.indexOf(activeX);
  const selected = activeIndex < 0 ? null : positions[activeIndex];
  const readings = selected == null ? [] : traces.map(({model,segments,style})=>({
    model, color: style.color,
    point: segments.flat().find(point=>point.x===selected),
  }));
  const readPointer = (target: SVGSVGElement, clientX: number) => {
    const rect = target.getBoundingClientRect();
    if (rect.width === 0 || positions.length === 0) return;
    const plotX = (clientX - rect.left) * plotWidth / rect.width;
    if (plotX < frame.left || plotX > frame.right) {
      setActiveX(null);
      return;
    }
    setActiveX(positions.reduce((nearest, value)=>
      Math.abs(x(value)-plotX) < Math.abs(x(nearest)-plotX) ? value : nearest));
  };
  const readKeyboard = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'Escape' && selected != null) {
      event.preventDefault();
      event.stopPropagation();
      setActiveX(null);
      return;
    }
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const last = positions.length - 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
      : event.key === 'ArrowLeft' ? Math.max(0, activeIndex - 1) : Math.min(last, activeIndex + 1);
    setActiveX(positions[next] ?? null);
  };
  return <figure className="seasonal-diagnostic-figure" hidden={hidden} onKeyDown={event=>{
    if (!expanded || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    onToggleExpand();
    expandButton.current?.focus();
  }}>
    <figcaption>
      <div className="seasonal-diagnostic-heading">
        <h3>{title}</h3>
        <button type="button" ref={expandButton} className="seasonal-diagnostic-expand"
          aria-expanded={expanded} aria-controls={`${id}-plot`}
          aria-label={`${expanded?'Restore':'Expand'} ${title.toLowerCase()}`} onClick={onToggleExpand}>
          <ExpandIcon size={14} aria-hidden="true"/> {expanded?'Restore':'Expand'}
        </button>
      </div>
      <p id={`${id}-caption`}>{description}</p>
    </figcaption>
    <span id={`${id}-controls`} className="seasonal-page-title">Use left and right arrow keys to inspect values.</span>
    <div ref={plot} id={`${id}-plot`} className="seasonal-diagnostic-plot">
    <svg viewBox={`0 0 ${plotWidth} ${plotHeight}`} role="img" tabIndex={0} aria-label={title}
      aria-describedby={`${id}-caption ${id}-controls${selected==null?'':` ${id}-reading`}`}
      onPointerMove={event=>{if(event.pointerType!=='touch') readPointer(event.currentTarget,event.clientX);}}
      onPointerLeave={event=>{if(event.pointerType!=='touch') setActiveX(null);}}
      onClick={event=>readPointer(event.currentTarget,event.clientX)}
      onFocus={()=>setActiveX(value=>value??positions[0]??null)}
      onBlur={()=>setActiveX(null)} onKeyDown={readKeyboard}>
      {[0, .25, .5, .75, 1].map(fraction => <g key={fraction}>
        <line className="seasonal-diagnostic-grid" x1={frame.left} x2={frame.right} y1={y(yMin+(yMax-yMin)*fraction)} y2={y(yMin+(yMax-yMin)*fraction)}/>
        <text x={frame.left - 6} y={y(yMin+(yMax-yMin)*fraction) + 4} textAnchor="end">{format(yMin+(yMax-yMin)*fraction)}</text>
      </g>)}
      {visibleTicks.map(({value,label}) => <text key={value} x={x(value)} y={frame.bottom + 18}
        textAnchor={value===xMin ? 'start' : value===xMax ? 'end' : 'middle'}>{label}</text>)}
      <text x={(frame.left + frame.right) / 2} y={plotHeight - 6} textAnchor="middle">{xLabel}</text>
      <text transform={`translate(13 ${(frame.top + frame.bottom) / 2}) rotate(-90)`} textAnchor="middle">{yLabel}</text>
      {yMin<0&&yMax>0&&<line className="seasonal-error-baseline" x1={frame.left} x2={frame.right} y1={y(0)} y2={y(0)}/>}
      {calibration&&<line x1={x(0)} x2={x(1)} y1={y(0)} y2={y(1)} className="seasonal-calibration-reference"/>}
      {traces.map(({model,segments,style:{color,dash}}) => {
        return <g key={model.id} aria-label={modelLabel(model)} stroke={color}>
          {segments.map(part => part.length === 1
            ? <circle key={part[0].x} cx={x(part[0].x)} cy={y(part[0].y)} r={3} fill={color}/>
            : <polyline key={part[0].x} points={part.map(point=>`${x(point.x)},${y(point.y)}`).join(' ')}
              fill="none" strokeDasharray={dash} strokeWidth={2} vectorEffect="non-scaling-stroke"/>)}
        </g>;
      })}
      {selected!=null&&<g aria-hidden="true" pointerEvents="none">
        <line className="seasonal-diagnostic-cursor" x1={x(selected)} x2={x(selected)}
          y1={frame.top} y2={frame.bottom}/>
        {readings.map(({model,color,point})=>point&&
          <circle key={model.id} className="seasonal-diagnostic-dot" fill={color} cx={x(selected)} cy={y(point.y)} r={3.5}/>)}
      </g>}
    </svg>
    {selected!=null&&<div id={`${id}-reading`} role="tooltip" className="seasonal-diagnostic-tooltip"
      data-side={x(selected)<(frame.left+frame.right)/2?'right':'left'}>
      <strong>{calibration ? `Expected share ${percent.format(selected)}` : `${periodLabel} ${new Date(selected).toISOString().slice(0,10)}`}</strong>
      <small>{readingLabel ?? (calibration ? 'Observed cumulative share' : 'Mean predictive loss')}</small>
      <dl>{readings.map(({model,color,point})=><div key={model.id}>
        <dt><span aria-hidden="true" style={{backgroundColor:color}}/>{modelLabel(model)}</dt>
        <dd>{point ? format(point.y) : 'Unavailable'}</dd>
      </div>)}</dl>
    </div>}
    </div>
  </figure>;
}

export default function SeasonalEvaluationCharts({ diagnostics, models, scope, origins, only }: {
  diagnostics: SeasonalDiagnostics; models: SeasonalModel[]; scope: EvaluationScope; origins: string[]; only?:'loss'|'calibration';
}) {
  const [expanded, setExpanded] = useState<'loss' | 'calibration' | null>(null);
  const [inspectModel,setInspectModel]=useState('');
  const [hiddenModels, setHiddenModels] = useState<string[]>([]);
  const toggleModel = (id: string) =>
    setHiddenModels(current=>current.includes(id)?current.filter(model=>model!==id):[...current,id]);
  const loss = diagnostics.loss_rows.filter(row => row.scope===scope);
  const calibration = diagnostics.calibration_rows.filter(row => row.scope===scope);
  const traces = models.map((model,index) => ({
    model,
    style: modelLineStyle(model.id,index),
    segments: origins.map(origin => loss.filter(row=>row.model_id===model.id && row.forecast_origin.slice(0,10)===origin)
      .map(row=>({x:Date.parse(row.valid_start),y:row.mean_nll})).sort((a,b)=>a.x-b.x))
      .filter(part=>part.length),
  }));
  const values = traces.flatMap(trace=>trace.segments.flat());
  const maxLoss = Math.max(...values.map(point=>point.y),.01);
  const lossStep = 10 ** Math.floor(Math.log10(maxLoss / 4));
  const lossCeiling = Math.ceil(maxLoss / (4 * lossStep)) * 4 * lossStep;
  const xMin = Math.min(...origins.map(origin=>Date.parse(origin)));
  const xMax = Math.max(...values.map(point=>point.x), xMin + 7*86400000);
  const ticks = origins.flatMap(origin => [
    { value: Date.parse(origin), label: `Jan ${origin.slice(0,4)}` },
    { value: Date.parse(`${origin.slice(0,4)}-07-01`), label: `Jul ${origin.slice(0,4)}` },
  ]).filter(tick=>tick.value<=xMax);
  const curves = models.map((model,index) => {
    const byThreshold = new Map<number, Map<string, number>>();
    for (const row of calibration) {
      const origin = row.forecast_origin.slice(0,10);
      if (row.model_id!==model.id || !origins.includes(origin)) continue;
      const valuesByOrigin = byThreshold.get(row.nominal) ?? new Map();
      valuesByOrigin.set(origin,row.observed);
      byThreshold.set(row.nominal,valuesByOrigin);
    }
    const points = Array.from(byThreshold).filter(([,observed])=>observed.size===origins.length)
      .map(([x,observed])=>({x,y:Array.from(observed.values()).reduce((total,value)=>total+value,0)/observed.size}))
      .sort((a,b)=>a.x-b.x);
    return {model,style:modelLineStyle(model.id,index),segments:points.length?[points]:[]};
  });
  const hasCalibration = curves.some(trace=>trace.segments.length);
  const plottedModels = new Set((only==='loss'?traces:only==='calibration'?curves:[...traces,...curves]).filter(trace=>trace.segments.length).map(trace=>trace.model.id));
  const inspected = models.find(m=>m.id===inspectModel && plottedModels.has(m.id)) ?? models.find(m=>plottedModels.has(m.id));
  const calibrationWeeks = origins.length===1 ? calibration.find(row=>row.model_id===inspected?.id&&row.forecast_origin.slice(0,10)===origins[0])?.cases : undefined;
  const available = {loss: values.length > 0, calibration: hasCalibration};
  const stacked = scope === 'study';
  const expandedPlot = expanded && available[expanded] ? expanded : null;
  const hideLoss = only==='calibration' || !stacked && expandedPlot==='calibration';
  const hideCalibration = only==='loss' || !stacked && expandedPlot==='loss';
  return <>
    {(!stacked||models.length>1)&&plottedModels.size>0&&<ul className="seasonal-diagnostic-key" aria-label="Model colors and line styles">
      {models.map((model,index) => {
        if (!plottedModels.has(model.id)) return null;
        const {color,dash}=modelLineStyle(model.id,index);
        return <li key={model.id}><button type="button" className="seasonal-legend-toggle"
          aria-pressed={!hiddenModels.includes(model.id)} onClick={()=>toggleModel(model.id)}>
          <svg width="25" height="9" aria-hidden="true">
            <line x1="0" x2="25" y1="4" y2="4" stroke={color} strokeDasharray={dash} strokeWidth="2"/>
          </svg>{modelLabel(model)}
        </button></li>;
      })}
    </ul>}
    <div className="seasonal-diagnostic-layout" data-stacked={stacked} data-expanded={expandedPlot != null}>
      {available.loss ? <EvaluationPlot title="Weekly predictive loss"
        description="Spikes mark weeks when the model assigned little probability to the actual count. Lower values mean the count was easier for the model to anticipate."
        traces={traces.filter(({model})=>!hiddenModels.includes(model.id))}
        ticks={ticks} xLabel="Backtest date" yLabel="Mean log loss" xMin={xMin} xMax={xMax}
        yMax={lossCeiling} compactHeight={320} stacked={stacked} expanded={expandedPlot==='loss'} hidden={hideLoss}
        onToggleExpand={()=>setExpanded(value=>value==='loss'?null:'loss')}/>
        : <p role="status" hidden={hideLoss}>Weekly predictive loss is unavailable for these backtests.</p>}
      {available.calibration ? <EvaluationPlot title="Weekly distribution calibration"
        description="A model that assigns reliable probabilities follows the dashed diagonal. At 50% on the horizontal axis, look for an observed share near 50%."
        traces={curves.filter(({model})=>!hiddenModels.includes(model.id))}
        ticks={[0,.25,.5,.75,1].map(value=>({value,label:percent.format(value)}))}
        xLabel="Expected cumulative share" yLabel="Observed share" xMin={0} xMax={1} yMax={1} calibration
        compactHeight={320} stacked={stacked} expanded={expandedPlot==='calibration'} hidden={hideCalibration}
        onToggleExpand={()=>setExpanded(value=>value==='calibration'?null:'calibration')}/>
        : <p role="status" hidden={hideCalibration}>Calibration needs the saved weekly count distributions for these backtests.</p>}
    </div>
    {stacked&&inspected&&<details className="seasonal-data-details"><summary>Inspect diagnostic values</summary>
      {models.length>1&&<label>Diagnostic model <select value={inspected.id} onChange={e=>setInspectModel(e.target.value)}>
        {models.filter(m=>plottedModels.has(m.id)).map(m=><option key={m.id} value={m.id}>{modelLabel(m)}</option>)}
      </select></label>}
      <div className="seasonal-number-tables">
        <table hidden={hideLoss}><caption>Weekly predictive loss</caption><thead><tr><th>Week starting</th><th>Loss</th></tr></thead><tbody>
          {traces.find(t=>t.model.id===inspected.id)?.segments.flat().map(p=><tr key={p.x}><th scope="row">{new Date(p.x).toISOString().slice(0,10)}</th><td>{numberText(p.y)}</td></tr>)}</tbody></table>
        <table hidden={hideCalibration}><caption>Distribution calibration{calibrationWeeks!=null&&` · ${calibrationWeeks} observed periods`}</caption><thead><tr><th>Expected share</th><th>Observed share</th></tr></thead><tbody>
          {curves.find(t=>t.model.id===inspected.id)?.segments.flat().map(p=><tr key={p.x}><th scope="row">{percent.format(p.x)}</th><td>{percent.format(p.y)}</td></tr>)}</tbody></table>
      </div></details>}
  </>;
}
