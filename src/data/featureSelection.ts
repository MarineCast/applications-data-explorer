import { savedPortFeature } from "./humanPorts";
import { savedCriticalHabitat } from "./criticalHabitat";
import { savedExclusionZone } from "./exclusionZones";
import { savedVesselRouting } from "./vesselRouting";
import { savedConservation } from "./marineConservation";
import { savedCoastGuard } from "./coastGuard";
import { savedRegionalBoundary } from "./regionalBoundaries";
import { savedWaterAssignment } from "./waterAssignments";
import { tribalAreaColumn, tribalAssignmentColumn } from "./tribalAreas";
import { managementAreaCountColumn } from "./managementAreas";
import type { SeascapeCatalog, NativeResolution } from "./seascape";

// Flat products retain their namespaced source columns; legacy aliases remain supported.
export function selectFeature(catalog: SeascapeCatalog | undefined, resolution: NativeResolution, dataset: string, preferred = "BATHYMETRY") {
  const migratedPort = dataset === "governance" ? savedPortFeature(catalog?.features ?? [], preferred) : undefined;
  if (migratedPort) return migratedPort;
  const candidates = catalog?.features.filter(f => f.resolution === resolution && (f.dataset ?? "seascape") === dataset) ?? [];
  const aliases: Record<string, readonly string[]> = {
    BATHYMETRY: ["BATHYMETRY__BATHYMETRY", "bathymetry__BATHYMETRY"],
    BATHYMETRY_LOCAL_ANOMALY: ["WATERGRAPH_ANOMALY__BATHYMETRY_LOCAL_ANOMALY", "bathymetry__BATHYMETRY_LOCAL_ANOMALY"],
  };
  return candidates.find(f => f.id === preferred) ??
    (dataset === "governance" ? savedCriticalHabitat(candidates, preferred) : undefined) ??
    (dataset === "governance" ? savedExclusionZone(candidates, preferred) : undefined) ??
    (dataset === "governance" ? savedVesselRouting(candidates, preferred) : undefined) ??
    (dataset === "governance" ? savedConservation(candidates, preferred) : undefined) ??
    (dataset === "governance" ? savedCoastGuard(candidates, preferred) : undefined) ??
    (dataset === "governance" ? savedRegionalBoundary(candidates, preferred) : undefined) ??
    (dataset === "governance" ? savedWaterAssignment(candidates, preferred) : undefined) ??
    candidates.find(f => dataset === "governance" && /^GOVERNANCE__(?:dynamic__)?tribal_first_nations_areas__/.test(preferred) && f.column === (preferred.endsWith("__feature_memberships_v1") ? tribalAssignmentColumn : tribalAreaColumn)) ??
    candidates.find(f => dataset === "governance" && /^GOVERNANCE__(?:dynamic__)?wildlife_refuges__/.test(preferred) && f.column === "wildlife_refuges__recorded_feature_count") ??
    candidates.find(f => dataset === "governance" && /^GOVERNANCE__(?:dynamic__)?management_areas__/.test(preferred) && (f.column ?? f.id.replace(/^GOVERNANCE__(?:dynamic__)?/, "")) === managementAreaCountColumn) ??
    candidates.find(f => f.productId === `seascape-bathymetry-static-r${resolution}` && aliases[preferred]?.includes(f.column ?? "")) ??
    candidates.find(f => dataset === "human" && f.column === "population_within_100km_collected") ??
    candidates.find(f => f.id === "BATHYMETRY" || (f.productId === `seascape-bathymetry-static-r${resolution}` && aliases.BATHYMETRY.includes(f.column ?? ""))) ??
    candidates.find(f => f.available > 0 && f.kind !== "categorical" && f.range[0] !== f.range[1] && !/quality|context|processing/.test(f.role) && !/status|qualification/i.test(f.name) && (dataset !== "governance" || !/count/i.test(f.name))) ??
    candidates.find(f => f.available > 0 && f.kind !== "categorical" && !/quality|context|processing/.test(f.role)) ?? candidates.find(f => f.available > 0) ?? candidates[0];
}
