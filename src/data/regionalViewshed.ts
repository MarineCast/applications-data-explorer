import { getResolution, isValidCell } from "h3-js";

export const regionalViewshedContract = "regional_static_viewshed_v1";
export type RegionalRole = "land" | "water";
export type RegionalMetric = "weight_static_viewability" | "weight_terrain" | "weight_distance" | "weight_vegetation";
export interface RegionalCatalog {
  contract: typeof regionalViewshedContract;
  snapshot: string;
  study_id: string;
  validated_at_utc: string;
  h3_resolution: 7;
  raster_resolution_m: number;
  max_distance_m: number;
  roles: Record<RegionalRole, { rows: number; sources: number; targets: number; observers: number }>;
}
export interface RegionalScore {
  target_h3: string;
  weight_static_viewability: number;
  weight_terrain: number;
  weight_distance: number;
  weight_vegetation?: number;
}
export interface RegionalAverage extends RegionalScore { pair_count: number }
export interface RegionalPair extends RegionalScore {
  source_h3: string;
  source_type: RegionalRole;
  distance_km: number;
  line_of_sight_support: number | null;
  line_of_sight_state: string;
  vegetation_attenuation: number | null;
  vegetation_state: string;
  physical_viewability: number | null;
  physical_viewability_state: string;
  distance_adjusted_viewability: number;
}
export function nativeR7(id: string) { return isValidCell(id) && getResolution(id) === 7; }
const positiveInteger = (value: number) => Number.isInteger(value) && value > 0;
const fraction = (value: number | undefined) => value !== undefined && Number.isFinite(value) && value >= 0 && value <= 1;

export function validateRegionalCatalog(catalog: RegionalCatalog): RegionalCatalog {
  if (catalog.contract !== regionalViewshedContract || !/^[a-f0-9]{64}$/.test(catalog.snapshot) ||
      catalog.h3_resolution !== 7 || !positiveInteger(catalog.raster_resolution_m) ||
      !positiveInteger(catalog.max_distance_m) || !["land", "water"].every(role => {
        const stats = catalog.roles?.[role as RegionalRole];
        return stats && [stats.rows, stats.sources, stats.targets, stats.observers].every(positiveInteger);
      })) throw new Error("Invalid regional Viewshed catalog.");
  return catalog;
}

async function readRegional<T>(catalog: RegionalCatalog, role: RegionalRole, axis?: "source" | "target", cell?: string): Promise<T[]> {
  const route = axis ? `${axis}/${cell}.json` : "overview.json";
  const response = await fetch(`/local-data/viewshed/${catalog.snapshot}/${role}/${route}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Regional Viewshed data could not be loaded (${response.status}).`);
  const data = await response.json();
  if (data.snapshot !== catalog.snapshot || data.role !== role || data.axis !== (axis ?? null) ||
      data.cell !== (cell ?? null) || !Array.isArray(data.rows))
    throw new Error("Regional Viewshed response does not match this selection.");
  return data.rows;
}

function validScore(row: RegionalScore) {
  return nativeR7(row.target_h3) && fraction(row.weight_static_viewability) &&
    fraction(row.weight_terrain) && fraction(row.weight_distance);
}

/** Validate target means and reconcile modeled pair counts with the role catalog. */
export async function loadRegionalOverview(catalog: RegionalCatalog, role: RegionalRole) {
  const rows = await readRegional<RegionalAverage>(catalog, role);
  if (rows.length !== catalog.roles[role].targets || new Set(rows.map(row => row.target_h3)).size !== rows.length ||
      rows.some(row => !validScore(row) || !positiveInteger(row.pair_count) ||
        (role === "land" ? !fraction(row.weight_vegetation) : row.weight_vegetation !== undefined)) ||
      rows.reduce((sum, row) => sum + row.pair_count, 0) !== catalog.roles[role].rows)
    throw new Error("Invalid regional Viewshed overview.");
  return rows;
}

/** Read one native R7 partition, preserving the water role's not-applicable vegetation state. */
export async function loadRegionalPairs(catalog: RegionalCatalog, role: RegionalRole, axis: "source" | "target", cell: string) {
  if (!nativeR7(cell)) throw new Error("Enter a native R7 cell ID.");
  const rows = await readRegional<RegionalPair>(catalog, role, axis, cell);
  if (new Set(rows.map(row => axis === "source" ? row.target_h3 : row.source_h3)).size !== rows.length ||
      rows.some(row => !validScore(row) || !fraction(row.weight_vegetation) || !nativeR7(row.source_h3) ||
        row.source_type !== role || (axis === "source" ? row.source_h3 : row.target_h3) !== cell ||
        !Number.isFinite(row.distance_km) || row.distance_km < 0 ||
        (role === "water" && (row.vegetation_attenuation !== null || row.vegetation_state !== "not_applicable"))))
    throw new Error("Invalid regional Viewshed pair data.");
  return rows;
}
