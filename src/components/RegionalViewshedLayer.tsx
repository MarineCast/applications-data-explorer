import { cellToLatLng } from "h3-js";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import DataDomainDock from "./DataDomainDock";
import WarningNotice from "./WarningNotice";
import { createColorScale } from "../data/colorScale";
import { loadRegionalOverview, loadRegionalPairs, nativeR7 } from "../data/regionalViewshed";
import type { RegionalAverage, RegionalCatalog, RegionalMetric, RegionalPair, RegionalRole } from "../data/regionalViewshed";
import type { MapCanvasProps, MapLayer } from "../data/map";
import type { ViewshedIntegration } from "./ViewshedLayer";

export type RegionalMap = Pick<MapCanvasProps, "layer" | "colorScale" | "selected" | "onSelect">;
const labels: Record<RegionalMetric, string> = {
  weight_static_viewability: "Static viewability",
  weight_terrain: "Distance-weighted LOS",
  weight_distance: "Centroid distance weight",
  weight_vegetation: "Vegetation factor",
};
const display = (value: number | null | undefined) => value == null ? "Unavailable" : value.toPrecision(4);
type Result<T> = { key: string; rows?: T[]; error?: string };

/** Map modeled-pair means by target and fetch pair details for the selected H3 cell. */
export default function RegionalViewshedLayer({ catalog, integration }: {
  catalog: RegionalCatalog; integration: ViewshedIntegration;
}) {
  const [role, setRole] = useState<RegionalRole>("land");
  const [metric, setMetric] = useState<RegionalMetric>("weight_static_viewability");
  const [source, setSource] = useState("");
  const [draft, setDraft] = useState("");
  const [target, setTarget] = useState("");
  const [open, setOpen] = useState(true);
  const [limit, setLimit] = useState(20);
  const [attempt, setAttempt] = useState(0);
  const [overview, setOverview] = useState<Result<RegionalAverage>>();
  const [pairs, setPairs] = useState<Result<RegionalPair>>();
  const dockButton = useRef<HTMLButtonElement>(null);
  const overviewKey = `${role}:${attempt}`;
  const cell = source || target;
  const axis = source ? "source" : "target";
  const pairKey = `${role}:${axis}:${cell}:${attempt}`;
  useEffect(() => {
    let current = true;
    loadRegionalOverview(catalog, role).then(rows => {
      if (current) setOverview({ key: overviewKey, rows });
    }).catch(error => {
      if (current) setOverview({ key: overviewKey, error: error.message });
    });
    return () => { current = false; };
  }, [catalog, role, overviewKey]);
  useEffect(() => {
    if (!cell) return;
    let current = true;
    loadRegionalPairs(catalog, role, axis, cell).then(rows => {
      if (current) setPairs({ key: pairKey, rows });
    }).catch(error => {
      if (current) setPairs({ key: pairKey, error: error.message });
    });
    return () => { current = false; };
  }, [catalog, role, axis, cell, pairKey]);

  const activeOverview = overview?.key === overviewKey ? overview : undefined;
  const activePairs = pairs?.key === pairKey ? pairs : undefined;
  const scores = source ? activePairs?.rows : activeOverview?.rows;
  const layer = useMemo<MapLayer | undefined>(() => scores && ({
    id: `regional-viewshed-${role}`, name: labels[metric], unit: "Weight (0–1)", range: [0, 1], resolution: 7,
    sourceLabel: "Validated Vancouver Island–Columbia regional viewshed",
    cells: scores.map(row => {
      const [lat, lon] = cellToLatLng(row.target_h3);
      return { id: row.target_h3, lat, lon, boundary: [], zone: lat >= 49 ? "north" : "south" };
    }),
    values: new Map(scores.map(row => [row.target_h3, row[metric] ?? null])),
  }), [scores, role, metric]);
  const palette = integration.display?.value.palette ?? "balance";
  const scale = useMemo(() => layer && createColorScale(layer.values, palette, "equal"), [layer, palette]);
  const onRegionalMapChange = integration.onRegionalMapChange;
  useEffect(() => {
    onRegionalMapChange?.({ layer, colorScale: scale, selected: target, onSelect: cell => { setTarget(cell.id); setLimit(20); } });
  }, [onRegionalMapChange, layer, scale, target]);
  useEffect(() => () => onRegionalMapChange?.(undefined), [onRegionalMapChange]);
  const changeRole = (next: RegionalRole) => {
    setRole(next); setSource(""); setDraft(""); setTarget("");
    if (next === "water" && metric === "weight_vegetation") setMetric("weight_static_viewability");
  };
  const overviewRow = activeOverview?.rows?.find(row => row.target_h3 === target);
  const displayed = source && target ? activePairs?.rows?.filter(row => row.target_h3 === target) : activePairs?.rows;
  const header = <div className="data-map-topbar"><div className="active-layer-breadcrumb" aria-label="Active layer">
    <span>Viewshed</span><span aria-hidden="true">/</span><strong>Regional {role}</strong>
  </div></div>;

  return <div className="viewshed-page hosted-viewshed integrated-viewshed">
    {integration.headerHost ? createPortal(header, integration.headerHost) : header}
    <div className="domain-layer-controls"><DataDomainDock active="viewshed" open={open} activeButton={dockButton}
      available={[...integration.available.filter(item => item !== "viewshed"), "viewshed"]}
      names={integration.names} onSelect={domain => domain === "viewshed" ? setOpen(!open) : integration.onSelect(domain)}
      onCollapse={() => setOpen(false)}>
      {open && <section className="viewshed-controls panel regional-viewshed-controls" id="domain-layer-panel" aria-label="Regional Viewshed layers">
        <h2>Regional Viewshed</h2>
        <label>Source role<select value={role} onChange={event => changeRole(event.target.value as RegionalRole)}>
          <option value="land">Land observers</option><option value="water">Water observers</option>
        </select></label>
        <label>Metric<select value={metric} onChange={event => setMetric(event.target.value as RegionalMetric)}>
          {(Object.keys(labels) as RegionalMetric[]).filter(key => role === "land" || key !== "weight_vegetation")
            .map(key => <option key={key} value={key}>{labels[key]}</option>)}
        </select></label>
        <p>{catalog.roles[role].targets.toLocaleString()} targets · native R7 · {catalog.raster_resolution_m} m inputs</p>
        <p>{source ? "Weights from the selected source." : "Mean over modeled source pairs for each target."} Colors mark native target hexes.</p>
        {scale && <div aria-label="Displayed weight scale">
          <div className="regional-viewshed-ramp" style={{ background: `linear-gradient(to right,${scale.colors.join(",")})` }} />
          <span>{display(scale.edges[0])} – {display(scale.edges.at(-1))}</span>
        </div>}
        <form onSubmit={event => { event.preventDefault(); if (nativeR7(draft.trim())) { setSource(draft.trim()); setTarget(""); setLimit(20); } }}>
          <label>Source H3<input value={draft} onChange={event => setDraft(event.target.value)} placeholder="Native R7 cell ID" /></label>
          <button type="submit" disabled={!nativeR7(draft.trim())}>Show source coverage</button>
          {source && <button type="button" onClick={() => { setSource(""); setTarget(""); }}>Target overview</button>}
        </form>
        {!activeOverview && <p role="status">Loading regional overview…</p>}
        {activeOverview?.error && <WarningNotice title="Regional overview unavailable" message={activeOverview.error} onRetry={() => setAttempt(attempt + 1)} />}
      </section>}
    </DataDomainDock></div>
    {cell && <section className="viewshed-inspector panel regional-viewshed-inspector" aria-label="Regional Viewshed pair details">
      <header><h2>{target ? "Target details" : "Source coverage"}</h2>
        <button onClick={() => { if (target) setTarget(""); else setSource(""); }} aria-label="Close pair details">×</button></header>
      <p><code>{target || source}</code></p>
      {overviewRow && !source && <p>{overviewRow.pair_count.toLocaleString()} modeled source pairs · {labels[metric]} {display(overviewRow[metric])}</p>}
      {source && target && <button onClick={() => { setSource(""); setLimit(20); }}>Show all sources for target</button>}
      {!activePairs && <p role="status">Loading modeled pairs…</p>}
      {activePairs?.error && <WarningNotice title="Pairs unavailable" message={activePairs.error} onRetry={() => setAttempt(attempt + 1)} />}
      {displayed?.length === 0 && <p>No modeled pair for this selection.</p>}
      {!!displayed?.length && <><p>{displayed.length.toLocaleString()} pairs · highest static viewability first</p>
        <table><thead><tr><th>{source ? "Target H3" : "Source H3"}</th><th>Static</th><th>LOS support</th><th>Vegetation</th></tr></thead>
          <tbody>{displayed.slice(0, limit).map(row => <tr key={source ? row.target_h3 : row.source_h3}>
            <td><button title={source ? "Inspect target" : "Show source coverage"} onClick={() => {
              if (source) setTarget(row.target_h3);
              else { setSource(row.source_h3); setDraft(row.source_h3); setTarget(""); }
              setLimit(20);
            }}>{source ? row.target_h3 : row.source_h3}</button></td>
            <td>{display(row.weight_static_viewability)}</td><td>{display(row.line_of_sight_support)}</td>
            <td>{row.vegetation_state === "not_applicable" ? "N/A" : display(row.vegetation_attenuation)}</td>
          </tr>)}</tbody>
        </table>
        {limit < displayed.length && <button onClick={() => setLimit(limit + 20)}>Show more pairs</button>}
      </>}
    </section>}
  </div>;
}
