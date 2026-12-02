import { expect, it } from "vitest";
import { selectFeature } from "./featureSelection";
import type { SeascapeCatalog, SeascapeFeature } from "./seascape";
it.each([6, 8] as const)("opens current native R%s bathymetry and anomaly instead of the first unrelated metric", resolution => {
  const feature = (column: string): SeascapeFeature => ({ id: `bathymetry_static__${column}`, column,
    resolution, dataset: "seascape", productId: `seascape-bathymetry-static-r${resolution}` } as SeascapeFeature);
  const depth = feature("bathymetry__BATHYMETRY");
  const anomaly = feature("bathymetry__BATHYMETRY_LOCAL_ANOMALY");
  const catalog = { features: [feature("has_mapped_aquaculture"), depth, anomaly] } as SeascapeCatalog;
  expect(selectFeature(catalog, resolution, "seascape", "BATHYMETRY")).toBe(depth);
  expect(selectFeature(catalog, resolution, "seascape", "BATHYMETRY_LOCAL_ANOMALY")).toBe(anomaly);
});
