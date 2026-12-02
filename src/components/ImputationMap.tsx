import { useEffect, useRef, useState } from 'react';
import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { mapTilerStyleURL } from '../data/map';
import { applyBasemapTheme } from '../data/basemapTheme';
import { useAppTheme } from '../theme/appTheme';
import { category, colors, type Observation, type Weight, type Focus } from '../data/imputation';
maplibre.setWorkerUrl(workerUrl);
interface Props { rows: Observation[]; weights: Map<string, Weight>; focus: Focus; onSelect: (id: string) => void }
export default function ImputationMap({ rows, weights, focus, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<maplibre.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [theme] = useAppTheme();
  const base = useRef<maplibre.StyleSpecification['layers']>([]);
  const select = useRef(onSelect);
  useEffect(() => { select.current = onSelect; }, [onSelect]);
  useEffect(() => {
    const key = import.meta.env.VITE_MAPTILER_KEY;
    if (!key || !host.current) return;
    const instance = new maplibre.Map({ container: host.current, style: mapTilerStyleURL(key, import.meta.env.VITE_MAPTILER_MAP_ID || 'outdoor-v4')!, center: [-123.3, 48.35], zoom: 7 });
    map.current = instance;
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(host.current);
    instance.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
    instance.on('error', () => setError('Some map tiles could not load. Check your connection or map configuration.'));
    instance.on('load', () => {
      base.current = instance.getStyle().layers;
      instance.addSource('imputation', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      instance.addLayer({ id: 'reports', type: 'circle', source: 'imputation', paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 3, 11, 7],
        'circle-color': ['get', 'color'], 'circle-opacity': ['get', 'opacity'],
        'circle-stroke-width': ['case', ['get', 'predicted'], 2, .7],
        'circle-stroke-color': ['case', ['get', 'predicted'], ['get', 'color'], '#ffffff'],
        'circle-stroke-opacity': ['get', 'stroke'],
      } });
      instance.on('click', 'reports', event => { const id = event.features?.[0]?.properties?.id; if (id) select.current(id); });
      instance.on('mouseenter', 'reports', () => { instance.getCanvas().style.cursor = 'pointer'; });
      instance.on('mouseleave', 'reports', () => { instance.getCanvas().style.cursor = ''; });
      setReady(true);
    });
    return () => { resize.disconnect(); instance.remove(); map.current = null; };
  }, []);
  useEffect(() => { if (ready && map.current) applyBasemapTheme(map.current, base.current, theme); }, [ready, theme]);
  useEffect(() => {
    if (!ready || !map.current) return;
    const features: GeoJSON.Feature<GeoJSON.Point>[] = rows.filter(r => r.latitude != null && r.longitude != null && Math.abs(r.latitude) <= 90 && Math.abs(r.longitude) <= 180).map(row => {
      const weight = weights.get(row.event_id), kind = category(row, weight);
      const predicted = row.ecotype_detail === 'UNKNOWN' && kind !== 'unknown';
      const emphasize = focus === 'both' || focus === kind;
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [row.longitude!, row.latitude!] }, properties: { id: row.event_id, color: colors[kind], predicted, opacity: emphasize ? predicted ? .25 : .85 : .08, stroke: emphasize ? .95 : .2 } };
    });
    (map.current.getSource('imputation') as maplibre.GeoJSONSource).setData({ type: 'FeatureCollection', features });
  }, [ready, rows, weights, focus]);
  return <><div className="imputation-map" ref={host} aria-label="Ecotype report map" />{!import.meta.env.VITE_MAPTILER_KEY && <div className="imputation-map-error" role="alert">Configure VITE_MAPTILER_KEY to display the basemap.</div>}{error && <div className="imputation-map-error" role="status">{error}</div>}</>;
}
