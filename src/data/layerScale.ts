import { createColorScale, createCategoryScale } from "./colorScale";
import type { PaletteId, ScaleMode } from "./colorScale";
import { membershipCategoryScale } from "./governancePatterns";
import { populationScaleValues } from "./humanPopulation";
import { waterAssignmentFamily, geographicWaterColors } from "./waterAssignments";
import { isRiverInfluenceFeature } from "./riverInfluence";
import type { MapLayer } from "./map";
import type { SeascapeFeature, SeascapeLayer } from "./seascape";

export function isDepth(feature?: SeascapeFeature) {
  return feature?.measurement?.quantity === "depth" && feature.unit === "m" && feature.measurement.positiveDirection === "down";
}
export function displayScale(layer: MapLayer | undefined, field: SeascapeFeature | undefined, palette: PaletteId, mode: ScaleMode | undefined, standardized: boolean) {
  if (!layer) return undefined;
  if (layer.categoryMemberships) {
    const scale = membershipCategoryScale(layer, palette);
    return waterAssignmentFamily(field?.column) ? { ...scale, colors: geographicWaterColors.slice(0, layer.categories?.length ?? 0) } : scale;
  }
  if (field?.tideEvents) return {...createCategoryScale(layer.values,layer.categories??[],palette),colors:["#287f9d"]};
  if (layer.categories) return createCategoryScale(layer.values, layer.categories, palette);
  const effectiveMode = !mode || mode === "depth" ? isDepth(field) && !standardized ? "depth" : "equal" : mode;
  if ((field?.dataset === "oceanography" || field?.dataset === "meteorology" || field?.dataset === "hydrology"&&!isRiverInfluenceFeature(field)) && !standardized && effectiveMode !== "quantile") {
    const extent = Math.max(...layer.range.map(Math.abs));
    const range = field.signed ? [-extent, extent] : field.circular ? [0, 360] : layer.range;
    const fixed = createColorScale(new Map([["min", range[0]], ["max", range[1]]]), field.signed && palette === "ocean" ? "balance" : palette, effectiveMode);
    return { ...fixed, count: [...layer.values.values()].filter(value => value !== null).length };
  }
  const populationValues = !standardized && field?.dataset === "human" ? populationScaleValues(layer as SeascapeLayer) : undefined;
  const scale = createColorScale(populationValues ?? layer.values, palette, effectiveMode);
  return populationValues ? { ...scale, count: [...layer.values.values()].filter(value => value !== null && Number.isFinite(value)).length } : scale;
}
