import { resolveNativeProduct } from "./nativeProduct";
import { AsyncCache } from "./asyncCache";
import { biogenicHabitatFeatures, anthropogenicPublicValues } from "./biogenicHabitats";
import { kelpFeatures } from "./kelp";
import { seagrassFeatures } from "./seagrass";
import { criticalHabitatFeatures } from "./criticalHabitat";
import { exclusionZoneFeatures } from "./exclusionZones";
import { vesselRoutingFeatures } from "./vesselRouting";
import { humanPortFeatures } from "./humanPorts";
import { isPercentCoverage, marineConservationFeatures } from "./marineConservation";
import { waterAssignmentFeatures, waterAssignmentFamily, waterAssignmentView } from "./waterAssignments";
import { regionalBoundaryFeatures } from "./regionalBoundaries";
import { coastGuardFeatures } from "./coastGuard";
import { administrativeBoundaryFeatures } from "./administrativeBoundaries";
import { managementAreaFeatures } from "./managementAreas";
import { tribalAreaColumn, tribalAssignmentColumn, tribalAreaFeatures } from "./tribalAreas";
import { wildlifeRefugeFeatures } from "./wildlifeRefuges";
import { decodeHumanGeometry } from "./humanGeometry";
import type { HumanGeometryData } from "./humanGeometry";
import type { RiverInfluenceData, InfluenceFrame } from "./riverInfluence";
import type { HydrologyData } from "./hydrology";
import type { OrcaData } from "./orca";
import { decodeGovernanceMemberships, governanceIdentityView } from "./governanceMemberships";
import type { GovernanceMembershipData, MembershipBinding } from "./governanceMemberships";
import { cellToLatLng, getResolution, isValidCell } from "h3-js";
import type { Cell } from "./map";
import type { MapLayer } from "./map";
import type { MeteorologyCatalog } from "./meteorology";
export type NativeResolution = 5 | 6 | 7 | 8;
export interface Asset {
  url: string;
  sha256: string;
}
export interface SeascapeFeature {
  id: string;
  resolution: NativeResolution;
  name: string;
  family: string;
  unit: string;
  range: [number, number];
  available: number;
  rows: number;
  role: string;
  qualifiers: string[];
  sourceRelease: string;
  sourcePath: string;
  sourceSha256: string;
  definition: string;
  modelingEligibility: string;
  aliasOf?: string;
  arrowType: string;
  column?: string;
  productId?: string;
  dataset?: string;
  kind?: "numeric" | "categorical";
  circular?: boolean;
  signed?: boolean;
  seasonalContext?: {periods:Record<string,{season:string;period_start:string;period_end:string;issue_date:null}>;publicationLag:string};
  sourceTemporalSupport?: string;
  tideEvents?: {stations:Record<string,{id:string;name:string;provider:string;timezone:string}>;mapping:Record<string,{station:string;distance_km:number;water_target_r8:string}>};
  categories?: (string | boolean | number)[];
  membershipColumn?: string;
  supportLimitation?: string;
  supportMembershipColumn?: string;
  assignmentSemantics?: "geographic" | "conservation_status";
  sourceRecordContext?: Record<string, Record<string, string | null>>;
  sourceContext?: Record<string, {country: string; agency: string; boundary_type: string; classification?: string; scope?: string}>;
  geometryGroup?: string;
  populationEvidence?: { method: string; auditReceipt: boolean; supportInAudit?: boolean; supportAvailable?: boolean; auditFields?: Record<string, string> };
  measurement?: { quantity: "depth"; statistic: "mean"; positiveDirection: "down" };
}
export interface NativeProduct {
  deferred?: { version: 1; snapshot: string; product: string; slice: string | null; columns: string[] };
  calendar?: Asset;
  nativeFeatures?: Asset;
  nativeGroups?: Record<string, {records:number;context_features:number}>;
  rows: number;
  cells?: Asset;
  columns: Record<string, Asset>;
  memberships?: Record<string, MembershipBinding & { asset: Asset }>;
  sourceSha256: string;
  sourcePath: string;
  label?: string;
}
export interface SlicedProduct {
  axis: string;
  defaultSlice: string;
  slices: Record<string, NativeProduct>;
}
export interface SeascapeCatalog {
  meteorology?: MeteorologyCatalog;
  orca?: OrcaData;
  hydrology?: HydrologyData;
  riverInfluence?: RiverInfluenceData;
  version: number;
  release: string;
  artifact: string;
  manifestSha256: string;
  receiptStatus: string;
  publishedAt: string;
  sourceCompleteness: string;
  features: SeascapeFeature[];
  products?: Record<string, NativeProduct | SlicedProduct>;
  datasets?: Record<string, {
    name: string; release: string; status: string; limitations: string;
    manifestSha256?: string; publishedAt?: string; companions?: string[];
  }>;
  unavailableProducts?: { name: string; reason: string }[];
  resolutions: Record<
    string,
    {
      rows: number;
      cells: Asset;
      columns: Record<string, Asset>;
      memberships?: Record<string, MembershipBinding & { asset: Asset }>;
      sourceSha256: string;
      sourcePath: string;
    }
  >;
}
export type SourceValue = string | boolean | number | null;
interface Packed {
  values?: SourceValue[];
  dictionary?: SourceValue[];
  indices?: number[];
}
export interface SeascapeLayer extends MapLayer {
  qualifiersPending?: boolean;
  field: SeascapeFeature;
  catalog: SeascapeCatalog;
  qualifiers: Record<string, SourceValue[]>;
  index: Map<string, number>;
  tideEvents?: Record<string,Record<string,string[]|null>>;
  rawValues?: ReadonlyMap<string, SourceValue>;
  governanceMemberships?: GovernanceMembershipData;
  governanceSourceContext?: SeascapeFeature["sourceContext"];
  humanGeometry?: HumanGeometryData;
  riverInfluence?: InfluenceFrame;
  slice?: { axis: string; value: string; label: string };
}
type CachedAsset = { value: unknown; bytes: number };
const assets = new AsyncCache<CachedAsset>(96, 64 * 1024 * 1024, entry => entry.bytes);
const oceanAssets = new AsyncCache<CachedAsset>(12, 16 * 1024 * 1024, entry => entry.bytes);
export async function checkedAsset(asset: Asset): Promise<unknown> {
  const key = `${asset.url}:${asset.sha256}`;
  const cache = asset.url.startsWith("/local-data/seascape/ocean-") || asset.url.startsWith("/api/datasets/oceanography/") ? oceanAssets : assets;
  const result = await cache.get(key, async () => {
    const response = await fetch(asset.url);
    if (!response.ok) throw new Error(`Cannot read local data (${response.status}).`);
    const bytes = await response.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), v => v.toString(16).padStart(2, "0")).join("");
    if (hash !== asset.sha256) throw new Error("Local data checksum mismatch. Retry the current files.");
    return { value: JSON.parse(new TextDecoder().decode(bytes)), bytes: bytes.byteLength };
  });
  return result.value;
}
export function decodeColumn(packed: Packed, rows: number): SourceValue[] {
  const values =
    packed.values ??
    packed.indices?.map((i) => {
      if (
        !Number.isInteger(i) ||
        i < 0 ||
        !packed.dictionary ||
        i >= packed.dictionary.length
      )
        throw new Error("Invalid categorical index.");
      return packed.dictionary[i];
    });
  if (
    !values ||
    values.length !== rows ||
    values.some(
      (v) => v === undefined || (v !== null && !["string", "boolean", "number"].includes(typeof v)) || (typeof v === "number" && !Number.isFinite(v)),
    )
  )
    throw new Error("Invalid source column or row count.");
  return values;
}
export type NativeDataset = "seascape" | "governance" | "human" | "oceanography";
export function loadSeascapeCatalog(signal?: AbortSignal): Promise<SeascapeCatalog> {
  return loadDatasetCatalog("seascape", signal);
}
export async function loadDatasetCatalog(domain: NativeDataset, signal?: AbortSignal): Promise<SeascapeCatalog> {
  const response = await fetch(`/api/datasets/${domain}/catalog`, { cache: "no-store", signal });
  if (!response.ok || !response.headers.get("content-type")?.includes("json"))
    throw new Error(
      `Current ${domain} files could not be read. Check the local API and retry.`,
    );
  const catalog = (await response.json()) as (SeascapeCatalog & { datasetApi?: {version: number; domain: string} }) | null;
  // The flat exporter has no publication receipt: this is a current source
  // snapshot, not a promoted release. Recognize its exact v2 contract only.
  const component = domain !== "seascape" && catalog?.datasetApi?.version === 1 && catalog.datasetApi.domain === domain &&
    catalog.receiptStatus === "validated local dataset" && Object.keys(catalog.datasets ?? {}).length === 1 && Boolean(catalog.datasets?.[domain]);
  const flat = catalog?.version === 2 &&
    catalog.receiptStatus === "current flat data" &&
    catalog.release === "current" && catalog.artifact === "Seascape area Parquets" &&
    catalog.datasets?.seascape?.status === "current area Parquets";
  if (
    !catalog || ![1, 2].includes(catalog.version) ||
    (!component && (!catalog.resolutions?.["6"] || !catalog.resolutions?.["8"])) ||
    !Array.isArray(catalog.features) ||
    !(component || flat || catalog.receiptStatus?.startsWith("published_") ||
      (catalog.version === 2 && catalog.receiptStatus?.startsWith("PASS_atomic_immutable_"))) ||
    (catalog.version === 2 && (!catalog.products || !catalog.datasets ||
      catalog.features.some((f) => !f.productId || !catalog.products?.[f.productId] ||
        !f.dataset || !catalog.datasets?.[f.dataset] || (component && f.dataset !== domain))))
  )
    throw new Error("Unsupported seascape catalog.");
  if (catalog.version === 2) {
    for (const field of catalog.features) {
      const base = catalog.products![field.productId!];
      const products = "slices" in base ? Object.values(base.slices ?? {}) : [base];
      if (!(field.dataset === "human" ? [7] : field.dataset === "oceanography" ? [5, 6] : [6, 8]).includes(field.resolution) || !Array.isArray(field.qualifiers) ||
        !products.length || ("slices" in base && !base.slices?.[base.defaultSlice]) ||
        products.some(product => !product || !Number.isInteger(product.rows) || product.rows < 1 ||
          !product.sourceSha256 || (product.deferred ?
            domain !== "seascape" || field.dataset !== "seascape" || product.deferred.version !== 1 ||
            product.deferred.snapshot !== catalog.manifestSha256 || !/^[0-9a-f]{64}$/.test(product.deferred.snapshot) ||
            product.deferred.product !== field.productId ||
            ("slices" in base ? base.slices[product.deferred.slice ?? ""] !== product : product.deferred.slice !== null) ||
            !Array.isArray(product.deferred.columns) ||
            [field.column ?? field.id, ...field.qualifiers].some(column => !product.deferred!.columns.includes(column))
          : !product.cells?.url || !product.cells?.sha256 ||
          (field.geometryGroup ? [] : field.membershipColumn ? [...field.qualifiers] : [field.column ?? field.id, ...field.qualifiers]).some(column =>
            !product.columns?.[column]?.url || !product.columns?.[column]?.sha256))))
        throw new Error(`Invalid native product or column binding for ${field.id}. Check the current source product and retry.`);
      if (field.geometryGroup && (field.dataset !== "human" || field.kind !== "categorical" ||
          products.some(p => !p.nativeFeatures?.url || !p.nativeFeatures.sha256 || p.nativeGroups?.[field.geometryGroup!]?.records !== field.rows)))
        throw new Error(`Invalid Human native geometry binding for ${field.id}.`);
      if (field.membershipColumn && (field.dataset !== "governance" || field.kind !== "categorical" ||
        products.some(product => {
          const binding = product.memberships?.[field.membershipColumn!];
          return !binding || binding.rows !== product.rows || binding.column !== field.membershipColumn ||
            binding.column !== `${binding.group}__feature_memberships_v1` || binding.countColumn !== `${binding.group}__recorded_feature_count` ||
            binding.statusColumn !== `${binding.column}_status` || !binding.asset?.url || !binding.asset?.sha256 ||
            !product.columns[binding.countColumn] || !product.columns[binding.statusColumn] || !product.columns[`${binding.countColumn}_status`];
        }))) throw new Error(`Invalid Governance membership binding for ${field.id}.`);
    }
  }
  for (const field of catalog.features) {
    if (!field.unit || field.unit === "source units") field.unit = "Units unavailable";
  }
  catalog.features = exclusionZoneFeatures(criticalHabitatFeatures(vesselRoutingFeatures(humanPortFeatures(marineConservationFeatures(coastGuardFeatures(managementAreaFeatures(administrativeBoundaryFeatures(regionalBoundaryFeatures(waterAssignmentFeatures(tribalAreaFeatures(wildlifeRefugeFeatures(catalog.features))))))))))));
  catalog.features = kelpFeatures(catalog.features);
  catalog.features = seagrassFeatures(catalog.features);
  catalog.features = biogenicHabitatFeatures(catalog.features);
  return catalog;
}
const supports = new AsyncCache<Cell[]>(16);
async function loadCells(
  product: NativeProduct,
  res: NativeResolution,
): Promise<Cell[]> {
  if (!product.cells) throw new Error("Native support has not been loaded.");
  const cellAsset = product.cells;
  const key = `${cellAsset.sha256}:${res}:${product.sourceSha256}:${product.rows}`;
  return supports.get(key, async () => {
      const data = (await checkedAsset(cellAsset)) as {
        ids: string[];
        resolution: number;
        sourceSha256: string;
      };
      if (
        data.resolution !== res ||
        data.sourceSha256 !== product.sourceSha256 ||
        data.ids.length !== product.rows ||
        new Set(data.ids).size !== data.ids.length
      )
        throw new Error("Invalid native H3 support.");
      return data.ids.map((id) => {
        if (!isValidCell(id) || getResolution(id) !== res)
          throw new Error("Invalid H3 cell/resolution.");
        const [lat, lon] = cellToLatLng(id);
        // Geometry is generated lazily for visible cells, never aggregated.
        return {
          id,
          lat,
          lon,
          boundary: [],
          zone: lat >= 48.5 ? ("north" as const) : ("south" as const),
        };
      });
    });
}
/** Original source column only, for temporal summaries; same checked native support. */
export async function loadSeascapeValues(catalog: SeascapeCatalog, field: SeascapeFeature, selectedSlice?: string): Promise<ReadonlyMap<string, SourceValue>> {
  if (field.membershipColumn || field.geometryGroup || field.tideEvents) {
    const layer = await loadSeascapeLayer(catalog, field, selectedSlice);
    return layer.rawValues!;
  }
  const base = field.productId ? catalog.products?.[field.productId] : catalog.resolutions[String(field.resolution)];
  if (!base) throw new Error("Missing native product binding.");
  const metadata = "slices" in base ? base.slices[selectedSlice ?? base.defaultSlice] : base;
  if (!metadata) throw new Error("Unavailable source slice.");
  const product = await resolveNativeProduct(metadata, field, false);
  if (!product) throw new Error("Unavailable source slice.");
  const asset = product.columns[field.column ?? field.id];
  if (!asset) throw new Error("Missing source column binding.");
  const [cells, payload] = await Promise.all([loadCells(product, field.resolution), checkedAsset(asset)]);
  const raw = anthropogenicPublicValues(field, decodeColumn(payload as Packed, product.rows));
  if (field.kind === "categorical" ? raw.some(v => v !== null && !field.categories?.includes(v as string | boolean | number))
    : raw.some(v => v !== null && typeof v !== "number")) throw new Error("Invalid source metric values.");
  return new Map(cells.map((cell, i) => [cell.id, raw[i]]));
}

export async function loadSeascapeLayer(
  catalog: SeascapeCatalog,
  field: SeascapeFeature,
  selectedSlice?: string,
  options: { details?: boolean; signal?: AbortSignal } = {},
): Promise<SeascapeLayer> {
  const base: NativeProduct | SlicedProduct | undefined = field.productId ? catalog.products?.[field.productId] : catalog.resolutions[String(field.resolution)];
  if (!base) throw new Error("Missing native product binding.");
  const sliceValue = "slices" in base ? selectedSlice ?? base.defaultSlice : undefined;
  const metadata = "slices" in base ? base.slices[sliceValue!] : base;
  if (!metadata) throw new Error("Unavailable source slice.");
  const details = !metadata.deferred || options.details !== false;
  const product = await resolveNativeProduct(metadata, field, details, options.signal);
  if (field.geometryGroup) {
    if (!product.nativeFeatures || product.nativeGroups?.[field.geometryGroup]?.records !== field.rows) throw new Error("Missing Human native geometry binding.");
    const humanGeometry = decodeHumanGeometry(await checkedAsset(product.nativeFeatures), field.geometryGroup, field.rows);
    return {id:field.id, name:field.name, unit:field.unit, range:field.range, resolution:field.resolution,
      cells:[], values:new Map(), rawValues:new Map(humanGeometry.records.map(f=>[f.properties.record_id,f.properties.category])),
      sourceLabel:"Human · retained partial source inventory",categories:humanGeometry.categories,field,catalog,index:new Map(),qualifiers:{},humanGeometry};
  }
  if (field.membershipColumn) return loadGovernanceIdentity(catalog, field, product,
    "slices" in base ? { axis: base.axis, value: sliceValue!, label: product.label ?? sliceValue! } : undefined);
  if (field.tideEvents) {
    const columns=["high_tide_times_utc","low_tide_times_utc","high_tide_local_times","low_tide_local_times"];
    const [cells,payloads]=await Promise.all([loadCells(product,field.resolution),Promise.all(columns.map(m=>checkedAsset(product.columns[m])))]);
    const tideEvents:Record<string,Record<string,string[]|null>>={};
    columns.forEach((m,j)=>{
      const values=(payloads[j] as {values:unknown[]}).values;
      if(!Array.isArray(values)||values.length!==cells.length||values.some(v=>v!==null&&(!Array.isArray(v)||v.some(t=>typeof t!=="string"||!Number.isFinite(Date.parse(t))))))throw new Error("Invalid tide event lists");
      cells.forEach((c,i)=>{(tideEvents[c.id]??={})[m]=values[i] as string[]|null;});
    });
    cells.forEach(c=>{const row=tideEvents[c.id];const mapped=field.tideEvents!.mapping[c.id];
      if(mapped?columns.some(m=>row[m]===null):columns.some(m=>row[m]!==null))throw new Error("Tide mapping/list mismatch");
      for(const [u,l] of [[columns[0],columns[2]],[columns[1],columns[3]]])if(row[u]&&row[l]&&(row[u]!.length!==row[l]!.length||row[u]!.some((t,i)=>Date.parse(t)!==Date.parse(row[l]![i])||t.slice(0,10)!==sliceValue)))throw new Error("Tide event pairing mismatch");
    });
    const available=(id:string)=>tideEvents[id].high_tide_times_utc!==null;
    return {id:field.id,name:field.name,unit:field.unit,range:[0,1],resolution:field.resolution,cells,
      values:new Map(cells.map(c=>[c.id,available(c.id)?0:null])),rawValues:new Map(cells.map(c=>[c.id,available(c.id)?"Station predictions available":null])),
      categories:["Station predictions available"],sourceLabel:field.sourceRelease,field,catalog,index:new Map(cells.map((c,i)=>[c.id,i])),qualifiers:{},tideEvents,
      slice:{axis:"UTC event day",value:sliceValue!,label:product.label??sliceValue!}};
  }
  const column = field.column ?? field.id;
  const columns = [column, ...(details ? field.qualifiers.filter((q) => q !== column) : [])];
  if (columns.some((q) => !product.columns[q])) throw new Error("Missing source column binding.");
  const [cells, payloads] = await Promise.all([
    loadCells(product, field.resolution),
    Promise.all(columns.map((q) => checkedAsset(product.columns[q]))),
  ]);
  const decoded = Object.fromEntries(
    columns.map((q, i) => [
      q,
      decodeColumn(payloads[i] as Packed, product.rows),
    ]),
  );
  const raw = anthropogenicPublicValues(field, decoded[column]);
  const categorical = field.kind === "categorical";
  const categories = field.categories ?? [];
  if (categorical && raw.some((v) => v !== null && !categories.includes(v as string | boolean | number)))
    throw new Error("Unregistered source category.");
  if (!categorical && raw.some((v) => v !== null && typeof v !== "number"))
    throw new Error("Non-numeric map metric.");
  const percent = isPercentCoverage(field);
  const values = new Map(cells.map((c, i) => [c.id,
    raw[i] === null ? null : categorical ? categories.indexOf(raw[i] as string | boolean | number) : (raw[i] as number) * (percent ? 100 : 1)]));
  const dataset = catalog.datasets?.[field.dataset ?? "seascape"];
  const assignment = field.dataset === "governance" && column === tribalAreaColumn
    ? catalog.features.find(candidate => candidate.productId === field.productId && candidate.resolution === field.resolution && candidate.column === tribalAssignmentColumn)
    : undefined;
  const supportField = field.supportMembershipColumn
    ? { ...field, column: field.supportMembershipColumn, membershipColumn: field.supportMembershipColumn }
    : assignment;
  const support = supportField ? await loadGovernanceIdentity(catalog, supportField, product) : undefined;
  if (field.supportMembershipColumn && support?.governanceMemberships?.cells.some((row, i) =>
    raw[i] !== (row === null ? null : row.length > 0))) throw new Error("Boundary boolean/membership support mismatch.");
  return {
    id: field.id,
    name: field.name,
    unit: percent ? "%" : field.unit,
    range: percent ? [field.range[0] * 100, field.range[1] * 100] : field.range,
    resolution: field.resolution,
    cells,
    values,
    sourceLabel: dataset ? `${dataset.name} · ${dataset.status}` : "Local seascape · partial source coverage",
    categories: categorical ? categories.map(String) : undefined,
    rawValues: new Map(cells.map((c, i) => [c.id, raw[i]])),
    slice: "slices" in base ? { axis: base.axis, value: sliceValue!, label: product.label ?? sliceValue! } : undefined,
    field,
    governanceSourceContext: assignment?.sourceContext,
    catalog,
    governanceMemberships: support?.governanceMemberships,
    index: new Map(cells.map((c, i) => [c.id, i])),
    qualifiersPending: !details && field.qualifiers.some(q => q !== column),
    qualifiers: Object.fromEntries(
      field.qualifiers.filter(q => q in decoded).map((q) => [q, decoded[q]]),
    ),
  };
}
export function sourceValue(value: SourceValue | undefined): string {
  if (value === null || value === undefined) return "Unavailable / unknown";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  return value;
}

async function loadGovernanceIdentity(catalog: SeascapeCatalog, field: SeascapeFeature, product: NativeProduct, slice?: SeascapeLayer["slice"]): Promise<SeascapeLayer> {
  const binding = product.memberships?.[field.membershipColumn!];
  if (!binding || binding.rows !== product.rows) throw new Error("Missing or misaligned Governance membership binding.");
  const columns = [...new Set([...field.qualifiers, binding.countColumn, binding.statusColumn, `${binding.countColumn}_status`])];
  if (columns.some(column => !product.columns[column])) throw new Error("Missing Governance support binding.");
  const [cells, payload, scalarPayloads] = await Promise.all([
    loadCells(product, field.resolution), checkedAsset(binding.asset),
    Promise.all(columns.map(column => checkedAsset(product.columns[column]))),
  ]);
  const data = decodeGovernanceMemberships(payload, binding);
  const qualifiers = Object.fromEntries(columns.map((column, i) => [column, decodeColumn(scalarPayloads[i] as Packed, product.rows)]));
  if (data.counts.some((count, i) => count !== qualifiers[binding.countColumn][i]) ||
    data.statuses.some((status, i) => status !== qualifiers[binding.statusColumn][i] || status !== qualifiers[`${binding.countColumn}_status`][i]))
    throw new Error("Governance membership/scalar support mismatch.");
  const waterFamily = waterAssignmentFamily(field.column);
  const view = waterFamily ? waterAssignmentView(data, cells.map(cell => cell.id), waterFamily, field.supportLimitation) : governanceIdentityView(data, cells.map(cell => cell.id));
  return { id: field.id, name: field.name, unit: field.unit, range: [0, Math.max(1, view.categories.length - 1)],
    resolution: field.resolution, cells, values: view.values, categories: view.categories, categoryKeys: view.categoryKeys,
    categoryMemberships: view.categoryMemberships, membershipLegend: view.legend,
    rawValues: new Map(cells.map((cell,i) => [cell.id, data.cells[i]?.length === 0 ? "No recorded features · verified empty support" : view.values.get(cell.id) == null ? null : view.categories[view.values.get(cell.id)!]])),
    governanceMemberships: data, field, catalog, qualifiers, index: new Map(cells.map((cell, i) => [cell.id, i])), slice,
    sourceLabel: "Governance · recorded inventory memberships · research only" };
}
