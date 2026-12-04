import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { mapTilerStyleURL } from '../data/map';
import { applyBasemapTheme } from '../data/basemapTheme';
import { useAppTheme } from '../theme/appTheme';
import { ChevronDown, RotateCcw } from 'lucide-react';
import LegendInfo from './LegendInfo';
import LegendDropdown from './LegendDropdown';
import PalettePicker from './PalettePicker';
import SeasonalScaleLimits from './SeasonalScaleLimits';
import { seasonalMapScale, seasonalPalettes, seasonalScaleModes, type SeasonalColorSettings, type SeasonalScaleMode } from '../data/seasonalMapScale';
import { metricLabels, metricUnits, periodLabel, weightPercent, type Granularity, type MapSlice, type MapWeights, type Metric } from '../data/seasonal';
maplibre.setWorkerUrl(workerUrl);
const defaultCamera = {center: [-123.5, 48.7], zoom: 6.3, bearing: 0, pitch: 0} satisfies maplibre.CameraOptions;
const sequentialPalettes = {
  teal:seasonalPalettes.teal, ocean:seasonalPalettes.ocean, viridis:seasonalPalettes.viridis, warm:seasonalPalettes.warm,
};
const differencePalettes = { coast:seasonalPalettes.coast, balance:seasonalPalettes.balance };
const defaultColors: SeasonalColorSettings = {palette:'teal',mode:'year'};
const defaultDifferenceColors: SeasonalColorSettings = {palette:'coast',mode:'year'};
const scaleNumber = new Intl.NumberFormat(undefined,{ maximumSignificantDigits:4 });
const smallValue = new Intl.NumberFormat(undefined, { notation: 'scientific', maximumSignificantDigits: 4 });
const scaleNotes: Record<SeasonalScaleMode, string> = {
  year: 'Colors use the same limits for every period in this forecast year.',
  period: 'Limits follow the current period. The same color can represent a different value in another period.',
  quantile: 'Classes use the current period. Ties share a color and may leave some classes empty.',
  log: 'Log(1 + magnitude) makes smaller values easier to distinguish while keeping zero. Limits are fixed for the forecast year.',
  custom: 'Values beyond the limits use the end colors.',
};

export default function SeasonalMap({ data, selected, modelId, modelName, comparisonId, difference, blend, metric, period, granularity, ecotypeLabel, onSelect }: {
  data: MapSlice; selected: string; modelId: string; modelName: string; comparisonId?: string; difference: boolean;
  blend?: MapWeights; metric: Metric; period: string; granularity: Granularity; ecotypeLabel?: string; onSelect: (id: string)=>void;
}) {
  const host=useRef<HTMLDivElement>(null), map=useRef<maplibre.Map|null>(null), select=useRef(onSelect);
  const base=useRef<maplibre.StyleSpecification['layers']>([]);
  const [ready,setReady]=useState(false), [error,setError]=useState(''), [retry,setRetry]=useState(0);
  const [colorSettings,setColorSettings]=useState<Record<string, SeasonalColorSettings>>({});
  const scaleKey = `${metric}:${difference}`;
  const settings = colorSettings[scaleKey] ?? (difference ? defaultDifferenceColors : defaultColors);
  const values=useMemo(()=>new Map(data.rows.map(row=>[row.region,row.value??null])),[data.rows]);
  const scale=useMemo(()=>seasonalMapScale(values,data.scale,difference,settings),[values,data.scale,difference,settings]);
  const updateSettings = (update: Partial<SeasonalColorSettings>) =>
    setColorSettings(previous=>({...previous,[scaleKey]:{...settings,...update}}));
  const setScaleMode = (mode: SeasonalScaleMode) => {
    if (mode!=='custom'||settings.limits) {
      updateSettings({mode});
      return;
    }
    const upper = data.scale[1]>0 ? data.scale[1] : 1;
    updateSettings({mode,limits:[difference?-upper:0,upper]});
  };
  const blendLabel = blend ? Object.entries(blend).filter(([, weight])=>weight>0)
    .map(([id, weight])=>`${id} ${weightPercent.format(weight)}`).join(' · ') : '';
  const modelTag = difference ? `${modelId} − ${comparisonId}` : blend?'Weighted average':modelId;
  const legendTitle = difference ? modelTag : `${modelTag} · ${metricLabels[metric]}`;
  const tooltipModel = blend ? `Weighted average · ${blendLabel}` : difference ? legendTitle : modelName;
  const tooltipPeriod = (granularity === 'weekly' ? 'Week of ' : '') + periodLabel(period, granularity);
  const limits = scale.limits.map(value => (value !== 0 && Math.abs(value) < 0.001 ? smallValue : scaleNumber).format(value));
  const scaleNote = scaleNotes[settings.mode] + (difference && settings.mode==='quantile' ? ' Positive and negative differences share magnitude thresholds.' : '');
  const [theme]=useAppTheme();
  useEffect(()=>{select.current=onSelect;},[onSelect]);
  useEffect(()=>{
    if(!host.current) return;
    const key=import.meta.env.VITE_MAPTILER_KEY;
    let instance: maplibre.Map;
    try {
      const blank: maplibre.StyleSpecification = {
        version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#d9e4e4' } }],
      };
      instance = new maplibre.Map({
        container: host.current,
        style: (key && mapTilerStyleURL(key, import.meta.env.VITE_MAPTILER_MAP_ID || 'outdoor-v4')) || blank,
        ...defaultCamera,
        minZoom: 4, maxZoom: 13,
        boxZoom: false, doubleClickZoom: false, touchZoomRotate: false,
        attributionControl: key ? { compact: false, customAttribution: '' } : false,
      });
    } catch(e) { queueMicrotask(()=>setError(String(e))); return; }
    map.current=instance;
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(host.current);
    instance.on('error',()=>setError('Basemap tiles unavailable. Forecast values remain available below.'));
    instance.on('load',()=>{
      base.current=instance.getStyle().layers;
      instance.addSource('seasonal',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      instance.addLayer({id:'seasonal-fill',type:'fill',source:'seasonal',paint:{'fill-color':['get','color'],'fill-opacity':.65}});
      instance.addLayer({id:'seasonal-outline',type:'line',source:'seasonal',paint:{'line-color':['case',['get','selected'],'#ed8f31','#31535e'],'line-width':['case',['get','selected'],3, .7]}});
      instance.on('click','seasonal-fill',e=>{const region=e.features?.[0]?.properties?.region;if(region)select.current(region);});
      instance.on('mouseenter','seasonal-fill',()=>{instance.getCanvas().style.cursor='pointer';});
      instance.on('mouseleave','seasonal-fill',()=>{instance.getCanvas().style.cursor='';});
      setReady(true);
    });
    return ()=>{resize.disconnect();instance.remove();map.current=null;};
  },[retry]);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const popup = new maplibre.Popup({
      className: 'seasonal-region-tooltip', closeButton: false, closeOnClick: false,
      focusAfterOpen: false, offset: 14, maxWidth: '250px',
    });
    let hoveredRegion: string | undefined;
    const hide = () => {
      hoveredRegion = undefined;
      popup.remove();
    };
    const hover = instance.on('mousemove', 'seasonal-fill', event => {
      const properties = event.features?.[0]?.properties;
      const region = properties?.region;
      if (!region || instance.isMoving()) return;
      if (region !== hoveredRegion) {
        hoveredRegion = region;
        const value = values.get(region);
        const content = document.createElement('div');
        content.setAttribute('role', 'tooltip');
        const title = document.createElement('strong');
        title.textContent = properties.name || `Region ${region}`;
        const detail = document.createElement('small');
        detail.textContent = `${tooltipPeriod} · ${tooltipModel}`;
        const metricValue = document.createElement('div');
        const formattedValue = value == null ? 'Unavailable' :
          `${(value !== 0 && Math.abs(value) < 0.001 ? smallValue : scaleNumber).format(value)} ${metricUnits[metric]}`;
        metricValue.textContent = `${metricLabels[metric]}: ${formattedValue}`;
        content.append(title, detail, metricValue);
        popup.setDOMContent(content).setLngLat(event.lngLat).addTo(instance);
      } else {
        popup.setLngLat(event.lngLat);
      }
    });
    const leave = instance.on('mouseleave', 'seasonal-fill', hide);
    const move = instance.on('movestart', hide);
    return () => {
      hover.unsubscribe();
      leave.unsubscribe();
      move.unsubscribe();
      hide();
    };
  }, [ready, values, tooltipPeriod, tooltipModel, metric]);
  useEffect(()=>{if(ready&&map.current)applyBasemapTheme(map.current,base.current,theme);},[ready,theme]);
  useEffect(()=>{
    if(!ready||!map.current?.getSource('seasonal'))return;
    const geometry: GeoJSON.FeatureCollection<GeoJSON.Polygon>={type:'FeatureCollection',features:data.geometry.features.map(f=>{
      const id=String(f.properties?.region);
      return {...f,properties:{region:id,name:f.properties?.name,selected:id===selected,color:scale.color(values.get(id))}};
    })};
    (map.current.getSource('seasonal') as maplibre.GeoJSONSource).setData(geometry);
  },[data.geometry,ready,selected,scale,values]);
  return <div className="seasonal-map-wrap"><div ref={host} className="seasonal-map" aria-label="Native R4 seasonal reporting regions"/>
    <div className="seasonal-map-key">
      {!import.meta.env.VITE_MAPTILER_KEY&&<p className="seasonal-map-notice">Basemap not configured. Native region geometry is shown.</p>}
      {error&&<div className="seasonal-map-notice" role="status">{error} <button onClick={()=>{setReady(false);setError('');setRetry(x=>x+1);}}>Retry map</button></div>}
      <LegendDropdown className="seasonal-map-legend" popupClassName="seasonal-legend-settings"
        label="Seasonal map legend" buttonLabel={['Map colors', ecotypeLabel, legendTitle, tooltipPeriod].filter(Boolean).join(' · ')} popupLabel="Seasonal map colors"
        title="Change map colors and scaling or reset the map view"
        preview={<>
          <span className="seasonal-map-legend-heading">
            <span><strong>{modelTag}</strong><span className="seasonal-legend-period"> · {periodLabel(period,granularity)}</span></span>
            <ChevronDown size={13} aria-hidden="true"/>
          </span>
          <span className="seasonal-legend-metric">{ecotypeLabel&&`${ecotypeLabel} · `}{metricLabels[metric]}</span>
          <span className="seasonal-gradient" style={{background:scale.gradient}} aria-hidden="true"/>
          {scale.count>0&&<span className="seasonal-legend-values" aria-hidden="true">
            <span>{limits[0]}</span>{difference&&<span>0</span>}<span>{limits[1]}</span>
          </span>}
        </>}
        info={<LegendInfo label="About map legend">
          <p>{blend ? `Weighted average · ${blendLabel}` : difference ? `${modelId} minus ${comparisonId}. ${metricLabels[metric]}.` : `${modelName} in each native H3 R4 region.`}</p>
          <p>{scale.count ? `${limits[0]} to ${limits[1]} · ${metricUnits[metric]}` : 'No available values in this period.'}</p>
          <p>{scaleNote} Gray means unavailable.</p>
        </LegendInfo>}>
        <button className="seasonal-reset-map-view" type="button" disabled={!ready}
          onClick={()=>map.current?.jumpTo(defaultCamera)}>
          <RotateCcw size={14} aria-hidden="true"/> Reset map view
        </button>
        {difference
          ? <PalettePicker options={differencePalettes} value={settings.palette} onChange={palette=>updateSettings({palette})}/>
          : <PalettePicker options={sequentialPalettes} value={settings.palette} onChange={palette=>updateSettings({palette})}/>}
        <label className="seasonal-scaling-field">Scaling
          <select value={settings.mode} onChange={event=>setScaleMode(event.target.value as SeasonalScaleMode)}>
            {Object.entries(seasonalScaleModes).map(([mode,label])=><option key={mode} value={mode}>{label}</option>)}
          </select>
        </label>
        {settings.mode==='custom'&&settings.limits&&<SeasonalScaleLimits key={scaleKey} limits={settings.limits}
          difference={difference} onApply={limits=>updateSettings({limits})}/>}
        <p className="seasonal-scale-note">{scaleNote}</p>
        <div className="seasonal-scale-preview">
          <div className="seasonal-gradient" style={{background:scale.gradient}} aria-hidden="true"/>
          {scale.count ? <div><span>{limits[0]}</span>{difference&&<span>0</span>}<span>{limits[1]}</span></div>
            : <small>No available values in this period.</small>}
          <small>{metricUnits[metric]}</small>
        </div>
      </LegendDropdown>
    </div>
  </div>;
}
