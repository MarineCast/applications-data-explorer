import type { SeascapeCatalog, SeascapeLayer } from "./seascape";
import type { StandardizedLayer } from "./standardize";
import type { MapAppearance } from "../hooks/useComparisonAppearance";
import type { HumanGeometryView } from "./humanGeometry";
import { humanVisibleFeatures } from "./humanGeometry";
import { isPercentCoverage } from "./marineConservation";

export const originalValue = (layer: SeascapeLayer | undefined, cell: string) =>
  layer?.rawValues ? layer.rawValues.get(cell) ?? null : layer?.values.get(cell) ?? null;

interface ExportContext {
  current: SeascapeLayer;
  currentAppearance: MapAppearance;
  currentStandardized?: StandardizedLayer;
  currentDataset?: NonNullable<SeascapeCatalog["datasets"]>[string];
  catalog?: SeascapeCatalog;
  resolution: number;
  hydro?: SeascapeCatalog["hydrology"];
}
export function nativeLayerExport({ current, currentAppearance, currentStandardized, currentDataset, catalog, resolution, hydro }: ExportContext) {
  if (current.qualifiersPending) throw new Error("Original row qualifiers are still loading.");
  return {
    release: currentDataset?.release ?? catalog?.release,
    manifest_sha256: currentDataset?.manifestSha256 ?? catalog?.manifestSha256,
    dataset: current.field.dataset ?? "seascape",
    slice: current.slice,
    source_release: current.field.sourceRelease,
    source_path: current.field.sourcePath,
    source_sha256: current.field.sourceSha256,
    source_record_context: current.field.sourceRecordContext,
    column: current.field.column ?? current.id,
    display_smoothing: !["hydrology","marine-mammals","river-influence","oceanography"].includes(current.field.dataset??"") && currentAppearance.smoothing.enabled && !current.categories && !current.field.circular ? {
      requested: true, method: "normalized Gaussian blend of native-cell values", sigma_cell_widths: currentAppearance.smoothing.radius, contours: currentAppearance.smoothing.contours, visualization_only: true,
    } : undefined,
    display_standardization: !["hydrology","marine-mammals","river-influence","oceanography"].includes(current.field.dataset??"") && currentAppearance.standardize && !current.categories && !current.field.circular
      ? {
          formula: isPercentCoverage(current.field) ? "(value * 100 - mean) / std" : "(value - mean) / std",
          ...(isPercentCoverage(current.field) ? { input_unit: current.field.unit, mean_unit: "%", std_unit: "%" } : {}),
          scope: "full native layer, non-null cells, unweighted",
          ddof: 0,
          count: currentStandardized?.count,
          mean: currentStandardized?.mean,
          std: currentStandardized?.std,
          unavailable: currentStandardized?.unavailable,
        }
      : undefined,
    unit: current.field.unit,
    display_conversion: isPercentCoverage(current.field) ? { unit: "%", scale: 100, formula: "fraction * 100" } : undefined,
    h3_resolution: resolution,
    scope:
      currentDataset?.limitations ?? "Full native area; published partial source coverage; not an ecological qualification",
    modeling_eligibility: current.field.modelingEligibility,
    river_influence: current.riverInfluence?{settings:current.riverInfluence.settings,recipe:current.riverInfluence.recipe,contributions:Object.fromEntries(current.riverInfluence.contributions)}:undefined,
    hydrology_high_flow_definitions: current.field.dataset==="hydrology"&&current.field.column==="high_flow_duration"?hydro?.rivers.map(r=>({river_id:r.id,definition:r.highFlowDefinition})):undefined,
    hydrology_flow_pulse_definitions: current.field.dataset==="hydrology"&&current.field.column==="days_since_flow_pulse"?hydro?.rivers.map(r=>({river_id:r.id,definition:r.flowPulseDefinition})):undefined,
    hydrology_low_flow_definitions: current.field.dataset==="hydrology"&&current.field.column==="low_flow_duration"?hydro?.rivers.map(r=>({river_id:r.id,definition:r.lowFlowDefinition})):undefined,
    cells: current.cells.map((c) => ({
      h3_index: c.id,
      value: originalValue(current, c.id),
      ...(current.governanceMemberships ? { memberships: current.governanceMemberships.cells[current.index.get(c.id)!], membership_count: current.governanceMemberships.counts[current.index.get(c.id)!], membership_status: current.governanceMemberships.statuses[current.index.get(c.id)!] } : {}),
    })),
    qualifiers: current.qualifiers,
  };
}

export function sourceGeometryExport(current: SeascapeLayer, view: HumanGeometryView) {
  const visible = humanVisibleFeatures(view);
  return { type: "FeatureCollection", features: [...visible.records, ...visible.footprints],
    source_path: current.field.sourcePath, source_sha256: current.field.sourceSha256, source_release: current.field.sourceRelease,
    filters: view.filter, limitations: current.field.definition,
    scope: "Filtered original source geometry; no H3 aggregation; record count is not unique physical sites." };
}
export function downloadLayer(payload: unknown, filename: string, mediaType = "application/json") {
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: mediaType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  const revoke = URL.revokeObjectURL.bind(URL);
  window.setTimeout(() => revoke(url), 1000);
}
