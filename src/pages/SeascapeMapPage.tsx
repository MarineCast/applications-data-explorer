import { FeatureComparisonBar, FeatureComparisonSetup } from "../components/FeatureComparisonControls";
import NativeSlicePicker from "../components/NativeSlicePicker";
import FeatureDetailsStatus from "../components/FeatureDetailsStatus";
import { downloadLayer, nativeLayerExport, originalValue, sourceGeometryExport } from "../data/layerExport";
import DatasetProductPicker from "../components/DatasetProductPicker";
import { displayScale, isDepth } from "../data/layerScale";
import { selectFeature } from "../data/featureSelection";
import TideEventInsights from "../components/TideEventInsights";
import StationTemperaturePanel from "../components/StationTemperaturePanel";
import { vesselRoutingRecorded } from "../data/vesselRouting";
import { savedPortFeature } from "../data/humanPorts";
import { isPercentCoverage } from "../data/marineConservation";
import { waterAssignmentFamily, internationalBoundaryColumn } from "../data/waterAssignments";
import GovernanceOverview from "../components/GovernanceOverview";
import SourceWarning from "../components/SourceWarning";
import WarningNotice from "../components/WarningNotice";
import { MapWarningsProvider, MapWarningsRegion } from "../components/MapWarnings";
import {filterCategoryLayer} from "../data/categoryVisibility";
import useFeatureLayer from "../hooks/useFeatureLayer";
import { datasetNames, datasetRegistry } from "../data/datasetRegistry";
import useFeatureCatalog from "../hooks/useFeatureCatalog";
import useComparisonAppearance from "../hooks/useComparisonAppearance";
import {HumanGeometryLegend,HumanGeometryInspector,HumanGeometryOverview,HumanGeometryPopup} from "../components/HumanGeometryControls";
import {defaultHumanFilter,filteredHumanRecords} from "../data/humanGeometry";
import type {HumanGeometryFilter,HumanGeometryView} from "../data/humanGeometry";
import {RiverInfluenceSettings,RiverInfluenceInsights} from "../components/RiverInfluenceControls";
import {defaultInfluenceSettings,isRiverInfluenceFeature,riverInfluenceDatasetInfo} from "../data/riverInfluence";
import type {InfluenceSettings} from "../data/riverInfluence";
import HydrologyHistory from "../components/HydrologyHistory";
import OceanHistory from "../components/OceanHistory";
import HumanCalendar from "../components/HumanCalendar";
import HumanPopulationInsights, { HumanPopulationCoverage } from "../components/HumanPopulationInsights";
import { populationSupport, samePopulationQuantity, populationLegendContext } from "../data/humanPopulation";
import { hydrologyLayer, hydrologyCaveat } from "../data/hydrology";
import type { HydrologyMetricId } from "../data/hydrology";
import { HydrologyLegend, HydrologyOverview } from "../components/HydrologyControls";
import HydrologyInsights from "../components/HydrologyInsights";
import { defaultOrcaState, orcaPeriods, currentOrcaPeriod, filterOrcaFrame, orcaCountLayer, orcaCaveat } from "../data/orca";
import type { OrcaState } from "../data/orca";
import { OrcaControls, OrcaTimeline, OrcaPointLegend, OrcaDemography, OrcaOverview } from "../components/OrcaControls";
import OrcaInspector, { OrcaSourceCoverage } from "../components/OrcaInspector";
import CategoricalCellPopup from "../components/CategoricalCellPopup";
import GovernanceMembershipInspector from "../components/GovernanceMembershipInspector";
import type { ViewshedMapProps } from "../data/viewshedMap";
import type { RegionalMap } from "../components/RegionalViewshedLayer";
import { createPortal } from "react-dom";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Layers3,
  Download,
  GitCompareArrows,
  CircleHelp,
  X,
} from "lucide-react";
import MapCanvas from "../components/MapCanvas";
import MapSwipeCompare from "../components/MapSwipeCompare";
import { createMapCameraLink } from "../data/mapCamera";
import MapLegend from "../components/MapLegend";
import DataDomainDock from "../components/DataDomainDock";
import { tribalAreaColumn, tribalAssignmentColumn } from "../data/tribalAreas";
import { refugePercent } from "../data/wildlifeRefuges";
import { featureDisplayName } from "../data/sourcePicker";
import FamilyFeaturePicker from "../components/FamilyFeaturePicker";
import TimelineControls from "../components/TimelineControls";
import WeatherTimeSlider from "../components/WeatherTimeSlider";
import WeatherInsights from "../components/WeatherInsights";
import { loadMeteorologyLayer } from "../data/meteorology";
import DatasetInsights from "../components/DatasetInsights";
import type { InsightDataset } from "../components/DatasetInsights";
import { useComparisonTimeline } from "../components/useComparisonTimeline";
import { createColorScale, palettes } from "../data/colorScale";
import { standardizeLayer } from "../data/standardize";
import type { MapBounds } from "../data/map";

import type { Cell } from "../data/map";
import {
  sourceValue,
} from "../data/seascape";
import type {
  NativeResolution,
  SeascapeFeature,
  SeascapeLayer,
} from "../data/seascape";
const ViewshedLayer = lazy(() => import("../components/ViewshedLayer"));
const FeatureSourceDialog = lazy(() => import("../components/FeatureSourceDialog"));
const FeatureExportDialog = lazy(() => import("../components/FeatureExportDialog"));
const FeatureHelpDialog = lazy(() => import("../components/FeatureHelpDialog"));

function metric(value: number | null | undefined, unit: string, precision = 7) {
  return value == null
    ? "Unavailable"
    : `${value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 1e7) ? value.toExponential(3) : value.toLocaleString(undefined, { maximumSignificantDigits: precision })} ${unit}`;
}
export default function SeascapeMapPage({ headerHost, initialDomain }: { headerHost?: HTMLElement | null; initialDomain?: string }) {
  const [viewshedOverlay, setViewshedOverlay] = useState<ViewshedMapProps>();
  const [regionalViewshed, setRegionalViewshed] = useState<RegionalMap>();
  const [viewshedActive, setViewshedActive] = useState(initialDomain === "viewshed");
  const [hydrologyDay, setHydrologyDay] = useState<string>();
  const [temperatureStation, setTemperatureStation] = useState<string>();
  const [stationDay, setStationDay] = useState<string>();
  const [hydrologyRiver, setHydrologyRiver] = useState<string>();

  const [orcaState, setOrcaState] = useState<OrcaState>(defaultOrcaState);
  const [rightOrcaState, setRightOrcaState] = useState<OrcaState>(defaultOrcaState);
  const [selectedEvent, setSelectedEvent] = useState<{id:string;right:boolean}>();
  const [attempt, setAttempt] = useState(0);
  const [dataset, setDataset] = useState("seascape");
  const [otherDataset, setOtherDataset] = useState("seascape");
  const [compare, setCompare] = useState(false);
  const {catalog, errors: catalogErrors, loading: catalogLoading} = useFeatureCatalog(attempt, viewshedActive ? [] : [dataset, ...(compare ? [otherDataset] : [])]);
  const error = catalogErrors[dataset];
  const sourceNames = { ...datasetNames, riverInfluence: 'River influence' };
  const sourceIssues = [
    ...Object.entries(catalogErrors).flatMap(([domain, message]) => message ? [{ name: sourceNames[domain as keyof typeof sourceNames], message }] : []),
    ...(catalog?.unavailableProducts ?? []).map(source => ({ name: source.name, message: source.reason })),
  ];
  const [resolution, setResolution] = useState<NativeResolution>(6);
  const [slice, setSlice] = useState<string>();
  const [otherSlice, setOtherSlice] = useState<string>();
  const [id, setId] = useState("BATHYMETRY");
  const [otherId, setOtherId] = useState("BATHYMETRY_LOCAL_ANOMALY");
  const [selectedLocation,setSelectedLocation] = useState<{id:string;right:boolean;field:string}>();
  const [locationFilters,setLocationFilters] = useState<Record<string,HumanGeometryFilter>>({});
  const [selected, setSelected] = useState<{ cell: Cell; right: boolean }>();
  const [leftBounds, setLeftBounds] = useState<MapBounds>();
  const [rightBounds, setRightBounds] = useState<MapBounds>();

  const [comparisonSetup, setComparisonSetup] = useState(false);
  const [comparisonFocus, setComparisonFocus] = useState<"left" | "right">();
  const [selectionNotice, setSelectionNotice] = useState("");
  const appearanceState = useComparisonAppearance();
  const { left: appearance, right: rightStyle, linked: linkedAppearance, link: changeAppearanceLink } = appearanceState;
  const { palette, scaleMode, opacity, outlines, smoothing, standardize, hydrology: hydrologyAppearance } = appearance;
  const setPalette = (value: typeof palette) => appearanceState.change("left", "palette", value);
  const setScaleMode = (value: typeof scaleMode) => appearanceState.change("left", "scaleMode", value);
  const setOpacity = (value: number) => appearanceState.change("left", "opacity", value);
  const setOutlines = (value: boolean) => appearanceState.change("left", "outlines", value);
  const setSmoothing = (value: typeof smoothing) => appearanceState.change("left", "smoothing", value);
  const setStandardize = (value: boolean) => appearanceState.change("left", "standardize", value);
  const setHydrologyAppearance = (value: typeof hydrologyAppearance) => appearanceState.change("left", "hydrology", value);
  const changeRightAppearance = <K extends keyof typeof appearance>(key: K, value: (typeof appearance)[K]) => appearanceState.change("right", key, value);
  const [cameraLink] = useState(createMapCameraLink);
  const [overlayHost, setOverlayHost] = useState<HTMLDivElement | null>(null);
  const [layers, setLayers] = useState(false);
  const [domainsOpen, setDomainsOpen] = useState(true);
  const domainsButton = useRef<HTMLButtonElement>(null);
  const layersButton = useRef<HTMLButtonElement>(null);
  const layersRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!domainsOpen) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (layers) { setLayers(false); layersButton.current?.focus(); }
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !layersRoot.current?.contains(event.target) && !domainsButton.current?.contains(event.target)
        && !(event.target instanceof Element && event.target.closest('.dataset-insights'))) {
        setLayers(false);
      }
    };
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", outside);
    };
  }, [layers, domainsOpen]);
  const [dialog, setDialog] = useState<"export" | "help" | "source">();
  const [insightsOpen, setInsightsOpen] = useState(false);
  useEffect(() => {
    if (!insightsOpen) return;
    const viewport = window.matchMedia?.('(min-width: 1100px)');
    const onResize = (event: MediaQueryListEvent) => { if (!event.matches) setLayers(false); };
    viewport?.addEventListener('change', onResize);
    return () => viewport?.removeEventListener('change', onResize);
  }, [insightsOpen]);
  const [insightsSide, setInsightsSide] = useState<"left" | "right">("left");
  const [legendSide, setLegendSide] = useState<"left" | "right">();
  const setLegendOpen = useCallback((side: "left" | "right" | undefined) => {
    setLegendSide(side);
    if (side) {
      setLayers(false);
      setDialog(undefined);
    }
  }, []);
  const setLeftLegendOpen = useCallback((open: boolean) => setLegendOpen(open ? "left" : undefined), [setLegendOpen]);
  const setRightLegendOpen = useCallback((open: boolean) => setLegendOpen(open ? "right" : undefined), [setLegendOpen]);
  const [exportSide, setExportSide] = useState<"left" | "right">("left");
  const field = selectFeature(catalog, resolution, dataset, id);
  const otherField = compare
    ? selectFeature(catalog, resolution, otherDataset, otherId)
    : undefined;
  const influence=catalog?.riverInfluence;
  const [savedInfluenceLeft,setInfluenceLeft]=useState<InfluenceSettings>();
  const [savedInfluenceRight,setInfluenceRight]=useState<InfluenceSettings>();
  const influenceSettings=(saved:InfluenceSettings|undefined)=>{if(!influence)return undefined;const defaults=defaultInfluenceSettings(influence);return{date:saved&&influence.recipe.dates.includes(saved.date)?saved.date:defaults.date,distance:saved&&influence.recipe.config.distance_profiles.some(p=>p.id===saved.distance)?saved.distance:defaults.distance,lag:saved&&influence.recipe.config.lag_profiles.some(p=>p.id===saved.lag)?saved.lag:defaults.lag};};
  const influenceLeft=influenceSettings(savedInfluenceLeft),influenceRight=influenceSettings(savedInfluenceRight);
  const leftInfluence=isRiverInfluenceFeature(field),rightInfluence=isRiverInfluenceFeature(otherField);
  const influenceActive=Boolean(!viewshedActive&&influence&&(leftInfluence||rightInfluence));
  const hydro=catalog?.hydrology;
  const hydroDay=hydro?.dates.includes(hydrologyDay??"")?hydrologyDay!:hydro?.dates.at(-1);
  const leftHydro=field?.dataset==="hydrology"&&!leftInfluence,rightHydro=otherField?.dataset==="hydrology"&&!rightInfluence;
  const hydroActive=Boolean(!viewshedActive&&hydro&&(leftHydro||rightHydro));
  const leftHydroLayer=useMemo(()=>catalog&&field&&leftHydro&&hydroDay?hydrologyLayer(catalog,field,hydroDay):undefined,[catalog,field,leftHydro,hydroDay]);
  const rightHydroLayer=useMemo(()=>catalog&&otherField&&rightHydro&&hydroDay?hydrologyLayer(catalog,otherField,hydroDay):undefined,[catalog,otherField,rightHydro,hydroDay]);
  const orca=catalog?.orca;
  const orcaActive=Boolean(!viewshedActive&&orca&&(field?.dataset==="marine-mammals"||otherField?.dataset==="marine-mammals"));
  const periods=useMemo(()=>orca?orcaPeriods(orca,orcaState.granularity):[],[orca,orcaState.granularity]);
  const orcaFrame=useMemo(()=>orca?filterOrcaFrame(orca,{categories:orcaState.categories,granularity:orcaState.granularity,anchor:orcaState.anchor},currentOrcaPeriod(periods,orcaState.anchor)):undefined,[orca,periods,orcaState.categories,orcaState.granularity,orcaState.anchor]);
  const rightPeriods = useMemo(() => orca ? orcaPeriods(orca, rightOrcaState.granularity) : [], [orca, rightOrcaState.granularity]);
  const rightOrcaFrame = useMemo(() => orca ? filterOrcaFrame(orca, rightOrcaState, currentOrcaPeriod(rightPeriods, rightOrcaState.anchor)) : undefined, [orca, rightOrcaState, rightPeriods]);
  const leftOrca=field?.dataset==="marine-mammals",rightOrca=otherField?.dataset==="marine-mammals";
  const detailSide = dialog === "export" ? exportSide : selected?.right ? "right" : "left";
  const leftDetails = Boolean(selected && insightsOpen || (dialog === "export" || dialog === "source") && detailSide === "left");
  const rightDetails = Boolean(compare && (selected && insightsOpen || (dialog === "export" || dialog === "source") && detailSide === "right"));
  const leftAsync = useFeatureLayer(catalog, leftOrca || leftHydro ? undefined : field, leftInfluence ? JSON.stringify(influenceLeft) : slice, leftDetails);
  const rightAsync = useFeatureLayer(catalog, rightOrca || rightHydro ? undefined : otherField, rightInfluence ? JSON.stringify(influenceRight) : otherSlice, rightDetails);
  const leftOrcaLayer=useMemo(()=>catalog&&field&&leftOrca&&orcaFrame?orcaCountLayer(catalog,field,orcaFrame):undefined,[catalog,field,leftOrca,orcaFrame]);
  const rightOrcaLayer=useMemo(()=>catalog&&otherField&&rightOrca&&rightOrcaFrame?orcaCountLayer(catalog,otherField,rightOrcaFrame):undefined,[catalog,otherField,rightOrca,rightOrcaFrame]);
  const left=leftOrca?{...leftAsync,layer:leftOrcaLayer,loading:false,error:undefined}:leftHydro?{...leftAsync,layer:leftHydroLayer,loading:false,error:undefined}:leftAsync;
  const right=rightOrca?{...rightAsync,layer:rightOrcaLayer,loading:false,error:undefined}:rightHydro?{...rightAsync,layer:rightHydroLayer,loading:false,error:undefined}:rightAsync;
  const leftPoints=leftOrca&&orcaState.representation==="points",rightPoints=rightOrca&&rightOrcaState.representation==="points";
  const nativeViews=useMemo(()=>([false,true] as const).map(rightSide=>{
    const layer=rightSide?right.layer:left.layer;
    if(!layer?.humanGeometry || viewshedActive || rightSide&&!compare)return undefined;
    const savedFilter=locationFilters[`${rightSide}:${layer.field.id}`]??defaultHumanFilter;
    const filter=savedFilter.search ? {...savedFilter,search:""} : savedFilter;
    const selection=selectedLocation?.field===layer.field.id&&selectedLocation.right===rightSide?selectedLocation.id:undefined;
    const record=filteredHumanRecords(layer.humanGeometry,filter).find(f=>f.properties.record_id===selection);
    const clear=()=>setSelectedLocation(undefined);
    return {data:layer.humanGeometry,filter,selected:record?.properties.record_id,opacity:rightSide?rightStyle.opacity:opacity,
      onSelect:(id:string)=>{setSelectedLocation({id,right:rightSide,field:layer.field.id});setSelected(undefined);setSelectedEvent(undefined);setInsightsSide(rightSide?"right":"left");setLayers(false);setLegendSide(undefined);},
      onBackground:clear,popup:record&&(filter.showRecords||filter.showFootprints&&layer.humanGeometry.footprints.some(f=>f.properties.record_id===record.properties.record_id))?<HumanGeometryPopup feature={record} onClose={clear}/>:undefined} satisfies HumanGeometryView;
  }),[left.layer,right.layer,viewshedActive,compare,locationFilters,selectedLocation,rightStyle.opacity,opacity]);
  const leftNative=nativeViews[0],rightNative=nativeViews[1];
  const changeLocationFilter=(rightSide:boolean,filter:HumanGeometryFilter)=>{const layer=rightSide?right.layer:left.layer;if(layer)setLocationFilters(old=>({...old,[`${rightSide}:${layer.field.id}`]:filter}));};

  const changeOrca=(state:OrcaState,rightSide=false)=>{setSelectedLocation(undefined);(rightSide?setRightOrcaState:setOrcaState)(state);setSelected(undefined);setSelectedEvent(undefined);};
  const selectEvent=useCallback((id:string,right:boolean)=>{setSelectedLocation(undefined);setSelectedEvent({id,right});setSelected(undefined);setInsightsSide(right?"right":"left");setLayers(false);setLegendSide(undefined);},[]);
  const pointOverlays=useMemo(()=>([false,true] as const).map(right=> {
    const frame=right?rightOrcaFrame:orcaFrame, state=right?rightOrcaState:orcaState;
    return frame?{records:frame.points,selected:selectedEvent?.right===right?selectedEvent.id:undefined,whaleMarkers:state.whaleMarkers,onSelect:(id:string)=>selectEvent(id,right)}:undefined;
  }),[orcaFrame,rightOrcaFrame,selectedEvent,orcaState,rightOrcaState,selectEvent]);
  const sameComparison = compare && (!leftOrca || JSON.stringify(orcaState) === JSON.stringify(rightOrcaState)) && field?.id === otherField?.id && dataset === otherDataset && (left.layer?.slice?.value ?? slice ?? "") === (right.layer?.slice?.value ?? otherSlice ?? "");
  const leftStandardized = useMemo(
    () => (standardize && left.layer && !left.layer.categories ? standardizeLayer(left.layer) : undefined),
    [left.layer, standardize],
  );
  const rightStandardized = useMemo(
    () => (rightStyle.standardize && right.layer && !right.layer.categories ? standardizeLayer(right.layer) : undefined),
    [right.layer, rightStyle.standardize],
  );
  const leftDisplay = !leftOrca && !leftHydro && standardize && !left.layer?.categories && !field?.circular ? leftStandardized?.layer : left.layer;
  const rightDisplay = !rightOrca && !rightHydro && rightStyle.standardize && !right.layer?.categories && !otherField?.circular ? rightStandardized?.layer : right.layer;
  const [hiddenCategories,setHiddenCategories]=useState<Record<string,string[]>>({});
  const leftCategoryKey=`left:${dataset}:${field?.id}:${resolution}`,rightCategoryKey=`right:${otherDataset}:${otherField?.id}:${resolution}`;
  const leftHidden=hiddenCategories[leftCategoryKey],rightHidden=hiddenCategories[rightCategoryKey];
  const changeHiddenCategories=(rightSide:boolean,keys:string[])=>{const id=rightSide?rightCategoryKey:leftCategoryKey;setHiddenCategories(prior=>({...prior,[id]:keys}));};
  const leftMapDisplay=useMemo(()=>filterCategoryLayer(leftDisplay,leftHidden??[]),[leftDisplay,leftHidden]);
  const rightMapDisplay=useMemo(()=>filterCategoryLayer(rightDisplay,rightHidden??[]),[rightDisplay,rightHidden]);
  const leftIndividualScale = useMemo(
    () => displayScale(leftDisplay, field, palette, scaleMode, standardize && !leftHydro && !leftOrca && !field?.circular),
    [leftDisplay, palette, scaleMode, field, standardize,leftHydro,leftOrca],
  );
  const rightIndividualScale = useMemo(
    () => displayScale(rightDisplay, otherField, rightStyle.palette, rightStyle.scaleMode, rightStyle.standardize && !rightHydro && !rightOrca && !otherField?.circular),
    [rightDisplay, rightStyle.palette, rightStyle.scaleMode, otherField, rightStyle.standardize,rightHydro,rightOrca],
  );
  // Comparing the same metric uses one pooled classification, including across slices.
  const sharedScale = useMemo(() => {
    if (!compare || !linkedAppearance || !leftDisplay || !rightDisplay || (field?.id !== otherField?.id && !(samePopulationQuantity(field, otherField) && !standardize)) || dataset !== otherDataset || leftDisplay.unit !== rightDisplay.unit || leftDisplay.categories || rightDisplay.categories) return undefined;
    if (field?.dataset === "hydrology"&&!leftInfluence || field?.dataset === "meteorology" && !standardize) return leftIndividualScale;
    if (samePopulationQuantity(field, otherField) && !standardize) return leftIndividualScale;
    const values = new Map([...leftDisplay.values].map(([key, value]) => [`left:${key}`, value]));
    for (const [key, value] of rightDisplay.values) values.set(`right:${key}`, value);
    return createColorScale(values, palette, leftIndividualScale!.mode);
  }, [compare, linkedAppearance, dataset, otherDataset, leftDisplay, rightDisplay, field, otherField, palette, leftIndividualScale, standardize,leftInfluence]);
  const leftScale = useMemo(() => sharedScale && leftIndividualScale ? { ...sharedScale, count: leftIndividualScale.count } : leftIndividualScale, [sharedScale, leftIndividualScale]);
  const rightScale = useMemo(() => sharedScale && rightIndividualScale ? { ...sharedScale, count: rightIndividualScale.count } : rightIndividualScale, [sharedScale, rightIndividualScale]);
  const currentAppearance = (dialog === "export" ? exportSide === "right" : selectedLocation?.right ?? selectedEvent?.right ?? selected?.right) && compare ? rightStyle : appearance;
  const currentDisplay =
    (dialog === "export" ? exportSide === "right" : selectedLocation?.right ?? selectedEvent?.right ?? selected?.right) && compare ? rightDisplay : leftDisplay;
  const currentStandardized =
    (dialog === "export" ? exportSide === "right" : selectedLocation?.right ?? selectedEvent?.right ?? selected?.right) && compare ? rightStandardized : leftStandardized;
  const current = (dialog === "export" ? exportSide === "right" : selectedLocation?.right ?? selectedEvent?.right ?? selected?.right) && compare ? right.layer : left.layer;
  const detailAsync = detailSide === "right" && compare ? right : left;
  const visible = useMemo(() => current?.cells ?? [], [current]);
  const currentDataset = riverInfluenceDatasetInfo(current) ?? catalog?.datasets?.[current?.field.dataset ?? "seascape"];
  const insightsRight = compare && insightsSide === "right";
  const [timelineSide, setTimelineSide] = useState<"left"|"right">("left");
  const timelineRight = compare && (rightOrca || rightHydro) && (timelineSide === "right" || !(leftOrca || leftHydro));
  const activeOrcaFrame = timelineRight ? rightOrcaFrame : orcaFrame;
  const insightOrcaFrame = insightsRight ? rightOrcaFrame : orcaFrame;
  const insightOrcaState = insightsRight ? rightOrcaState : orcaState;
  const insightHydrologyAppearance = insightsRight ? rightStyle.hydrology : hydrologyAppearance;
  const insightLayer = insightsRight ? right.layer : left.layer;
  const insightNative=insightsRight?rightNative:leftNative;
  const insightNativeRecord=insightNative?.data.records.find(f=>f.properties.record_id===insightNative.selected);
  const prefetchWeather = useCallback(async (frames: readonly string[], signal: AbortSignal) => {
    if (!catalog) return;
    const fields = [field, ...(compare ? [otherField] : [])].filter((item): item is SeascapeFeature => item?.dataset === "meteorology");
    for (const frame of frames) for (const item of fields) {
      if (signal.aborted) return;
      await loadMeteorologyLayer(catalog, item, frame, signal);
    }
  }, [catalog, field, otherField, compare]);
  const weather = catalog?.meteorology;
  const weatherActive = Boolean(!hydroActive && !orcaActive && !viewshedActive && weather && (field?.dataset === "meteorology" || otherField?.dataset === "meteorology"));
  const weatherDay = (field?.dataset === "meteorology" ? slice : otherSlice) ?? weather?.dates.at(-1);
  const changeWeatherDate = useCallback((value: string) => {
    if (dataset === "meteorology") setSlice(value);
    if (compare && otherDataset === "meteorology") setOtherSlice(value);
  }, [dataset, compare, otherDataset]);
  const insightRow = selected && insightLayer ? insightLayer.index.get(selected.cell.id) : undefined;
  const timeline = useComparisonTimeline(catalog, field, otherField, compare && insightsOpen);
  const describeLayer = (rightSide: boolean): InsightDataset => {
    const layer = rightSide ? right.layer : left.layer;
    const displayLayer = rightSide ? rightMapDisplay : leftMapDisplay;
    const feature = rightSide ? otherField : field;
    const info = riverInfluenceDatasetInfo(layer) ?? catalog?.datasets?.[feature?.dataset ?? "seascape"];
    const published = info ? info.publishedAt : catalog?.publishedAt;
    const standardized = rightSide ? rightStandardized : leftStandardized;
    const style = rightSide ? rightStyle : appearance;
    return {
      supportLabel: feature?.geometryGroup ? "Source records" : feature?.dataset==="hydrology"&&!isRiverInfluenceFeature(feature)?"River gauges":undefined,
      name: feature?.dataset === "meteorology" ? layer?.name ?? featureDisplayName(feature) : featureDisplayName(feature), unit: isPercentCoverage(feature) ? "%" : feature?.unit ?? "", formatValue: isPercentCoverage(feature) ? refugePercent : undefined, resolution, circular: feature?.circular,
      slice: layer?.slice,
      scope: feature?.geometryGroup ? "Retained source records · partial inventory · original geometry" : feature?.dataset === "hydrology"&&!isRiverInfluenceFeature(feature) ? "Unique upstream river gauges · native provider date · no mouth allocation" : "Full native area · non-null cells · unweighted",
      visibleValues: insightsOpen && (feature?.dataset !== "hydrology"||isRiverInfluenceFeature(feature)) && layer && (rightSide ? rightBounds : leftBounds) ? new Map((displayLayer?.cells??layer.cells).filter(c => {
        const b = (rightSide ? rightBounds : leftBounds)!;
        return c.lon >= b[0] && c.lon <= b[2] && c.lat >= b[1] && c.lat <= b[3];
      }).map(c => [c.id, originalValue(layer, c.id)])) : undefined,
      values: feature?.dataset === "hydrology"&&!isRiverInfluenceFeature(feature) && hydro && hydroDay ? new Map(hydro.rivers.map(r=>[r.id,r.series[feature.column as HydrologyMetricId].values[hydro.dates.indexOf(hydroDay)]])) : layer?.rawValues ?? layer?.values, categorical: Boolean(layer?.categories ?? feature?.kind === "categorical"),
      colors: palettes[style.palette].colors, error: rightSide ? right.error : left.error,
      categoryColors: layer?.categories ? new Map((feature?.membershipColumn ? layer.categories : feature?.categories ?? layer.categories).map((value, i) => [value, (rightSide ? rightScale : leftScale)?.colors[i] ?? palettes[style.palette].colors[0]])) : undefined,
      note: [feature?.dataset === "oceanography" ? feature.definition : undefined, layer?.riverInfluence?.recipe.qualification,feature?.dataset === "hydrology"&&!isRiverInfluenceFeature(feature) ? hydrologyCaveat : undefined, feature?.dataset === "marine-mammals" ? orcaCaveat : undefined, feature?.membershipColumn ? "Recorded membership categories; overlapping features are retained in full. Stripe widths do not indicate area shares." : undefined, feature?.dataset === "meteorology" ? `ERA5 reanalysis · UTC calendar periods · ~31 km source. ${feature.circular ? "Direction is circular; scalar mean, median, smoothing and z-scores are omitted." : "Default colors use the full-record range, so playback colors stay comparable."}` : undefined,
        !(["hydrology","marine-mammals","river-influence","oceanography"].includes(feature?.dataset??"")) && style.smoothing.enabled && !layer?.categories && !feature?.circular ? "Map: Gaussian blended display. Insights: original source cells." : undefined,
        !(["hydrology","marine-mammals","river-influence","oceanography"].includes(feature?.dataset??"")) && style.standardize && !layer?.categories && !feature?.circular ? standardized?.unavailable ? "Standardization is unavailable. Insights retains original values." : "Map: z-scores. Insights: original source values." : undefined].filter(Boolean).join(" ") || undefined,
      metadata: [
        { label: "Original variable", value: feature?.name ?? "Unavailable" },
        { label: "Family", value: feature?.family ?? "Unavailable" },
        { label: "Product", value: info?.name ?? "Seascape" },
        { label: layer?.riverInfluence ? "Method" : "Release", value: info?.release ?? catalog?.release ?? "Unavailable" },
        ...(feature?.sourceRelease ? [{ label: "Source release", value: feature.sourceRelease }] : []),
        ...(layer?.slice ? [{ label: layer.slice.axis, value: layer.slice.label }] : []),
        ...(published ? [{ label: catalog?.receiptStatus === "current flat data" ? "Snapshot timestamp" : "Published", value: published }] : []),
        { label: "Source", value: feature?.sourcePath ?? "Unavailable" },
        { label: "Coverage", value: info?.limitations ?? catalog?.sourceCompleteness ?? "Source coverage retained" },
      ],
    };
  };
  const selectedQualifiers = (layer?: SeascapeLayer) => Object.entries(layer?.qualifiers ?? {}).map(([label, values]) => {
    const index = selected ? layer?.index.get(selected.cell.id) : undefined;
    return { label, value: sourceValue(index == null ? null : values[index]) };
  });
  const toggleCompare = () => {
    if (!compare && field && !catalog?.features.some(f => f.resolution === resolution && (f.dataset ?? "seascape") === otherDataset && f.id === otherId)) {
      const preferred = selectFeature(catalog, resolution, dataset, otherId);
      setOtherDataset(dataset); setOtherId(preferred?.id ?? field.id); setOtherSlice(slice);
    }
    setLegendSide(undefined);
    setLayers(false);
    setCompare(!compare);
    setComparisonFocus(undefined);
    setComparisonSetup(!compare);
    setSelectedLocation(undefined); setSelected(undefined); setSelectedEvent(undefined);
  };
  const swapLayers = () => {
    setDataset(otherDataset); setOtherDataset(dataset);
    setId(otherField?.id ?? otherId); setOtherId(field?.id ?? id);
    setSlice(otherSlice); setOtherSlice(slice);
    appearanceState.swap();
    setInfluenceLeft(influenceRight);setInfluenceRight(influenceLeft);
    setOrcaState(rightOrcaState); setRightOrcaState(orcaState);
    setSelectedLocation(undefined); setSelected(undefined); setSelectedEvent(undefined); setSelectionNotice("");
  };
  const exportLayer = () => {
    if (!current || current.qualifiersPending) return;
    if (current.humanGeometry) {
      const view = exportSide === "right" && compare ? rightNative : leftNative;
      if (!view) return;
      downloadLayer(sourceGeometryExport(current, view), `human-${current.field.geometryGroup}.geojson`, "application/geo+json");
    } else {
      downloadLayer(nativeLayerExport({ current, currentAppearance, currentStandardized, currentDataset, catalog, resolution, hydro }),
        `${current.field.dataset ?? "seascape"}-${current.id}-R${resolution}${current.slice ? `-${current.slice.value}` : ""}.json`);
    }
    setDialog(undefined);
  };
  const changeField = (value: string) => {
    setSelectedLocation(undefined);
    setId(value);
    const nextField = catalog?.features.find(f => f.id === value);
    setSelectionNotice("");
    if (nextField?.dataset === "oceanography") {
      setResolution(nextField.resolution);
      const nextProduct = catalog?.products?.[nextField.productId ?? ""];
      if (slice && nextProduct && "slices" in nextProduct && !nextProduct.slices[slice]) {
        setSlice(nextProduct.defaultSlice);
        const dates = Object.keys(nextProduct.slices);
        setSelectionNotice(`Date switched to ${nextProduct.defaultSlice}; this product covers ${dates[0]}–${dates.at(-1)}.`);
      }
    }
    if(dataset!=="hydrology"||isRiverInfluenceFeature(catalog?.features.find(f=>f.id===value))!==leftInfluence)setSelected(undefined);
    setSelectedEvent(undefined);
  };
  const changeResolution = (res: NativeResolution) => {
    setResolution(res);
    setSelectedLocation(undefined); setSelected(undefined); setSelectedEvent(undefined);
    const pick = (domain: string, chosen: string) => {
      return selectFeature(catalog, res, domain, chosen) ?? catalog?.features.find(feature => feature.resolution === res);
    };
    const chosen = pick(dataset, id);
    const other = pick(otherDataset, otherId);
    setDataset(chosen?.dataset ?? "seascape");
    setId(chosen?.id ?? "BATHYMETRY");
    setOtherDataset(other?.dataset ?? "seascape");
    setOtherId(other?.id ?? "BATHYMETRY");
    if (compare && other?.id !== otherId) setSelectionNotice(`The right variable is unavailable at H3 R${res}. Review the updated comparison.`);
    setSlice(undefined);
    setOtherSlice(undefined);
  };
  useEffect(() => {
    if (!catalog) return;
    const leftPort = dataset === "governance" ? savedPortFeature(catalog.features, id) : undefined;
    const rightPort = otherDataset === "governance" ? savedPortFeature(catalog.features, otherId) : undefined;
    if (!leftPort && !rightPort) return;
    // Port point locations use the Human product's native R7 context. No R6/R8
    // cell reassignment or count conversion occurs when restoring a legacy choice.
    let active = true;
    queueMicrotask(() => {
    if (!active) return;
    setResolution(7);
    const left = leftPort ?? selectFeature(catalog, 7, dataset, id) ?? catalog.features.find(f => f.resolution === 7);
    const right = rightPort ?? selectFeature(catalog, 7, otherDataset, otherId) ?? catalog.features.find(f => f.resolution === 7);
    if (left) { setDataset(left.dataset ?? "seascape"); setId(left.id); }
    if (right) { setOtherDataset(right.dataset ?? "seascape"); setOtherId(right.id); }
    setSelected(undefined); setSelectedLocation(undefined); setSelectedEvent(undefined);
    setSlice(undefined); setOtherSlice(undefined);
    setSelectionNotice("Ports moved to Human → Port Locations. Original source points are retained; comparison choices use the available R7 context.");
    });
    return () => { active = false; };
  }, [catalog, dataset, id, otherDataset, otherId]);
  const openDomain = (domain: string) => {
    setSelectedLocation(undefined);
    if (domain === "viewshed") { window.history.replaceState(null, "", "#map?layer=viewshed"); setViewshedActive(true); setLayers(false); setCompare(false); setComparisonSetup(false); setInsightsOpen(false); setLegendSide(undefined); setDialog(undefined); return; }
    if (domain === dataset && layers) { setLayers(false); return; }
    const nextResolution = catalog?.features.some(f => (f.dataset ?? "seascape") === domain && f.resolution === resolution)
      ? resolution : catalog?.features.find(f => (f.dataset ?? "seascape") === domain)?.resolution ?? datasetRegistry[domain]?.resolutions[0] as NativeResolution | undefined;
    if (!nextResolution) return;
    const next = selectFeature(catalog, nextResolution, domain, domain === dataset ? id : "BATHYMETRY");
    if (nextResolution !== resolution) changeResolution(nextResolution);
    setDataset(domain);
    setId(next?.id ?? "BATHYMETRY");
    if (domain !== dataset) setSlice(undefined);
    setLayers(true);
    if (window.matchMedia?.('(min-width: 1100px)').matches === false) setInsightsOpen(false);

    setLegendSide(undefined);
    setSelectedLocation(undefined); setSelected(undefined); setSelectedEvent(undefined);
    setDialog(undefined);
  };
  const productSelect = (rightSide: boolean) => (
    <DatasetProductPicker catalog={catalog} resolution={resolution}
      label={rightSide ? "Right data product" : compare ? "Left data product" : "Data product"}
      value={rightSide ? otherDataset : dataset} onChange={domain => {
        if (domain === (rightSide ? otherDataset : dataset)) return;
        setSelectionNotice("");
        const first = selectFeature(catalog, resolution, domain);
        if (rightSide) { setOtherDataset(domain); setOtherId(first?.id ?? "BATHYMETRY"); setOtherSlice(undefined); }
        else { setDataset(domain); setId(first?.id ?? "BATHYMETRY"); setSlice(undefined); }
        setSelectedLocation(undefined); setSelected(undefined); setSelectedEvent(undefined);
      }} />
  );
  const sliceSelect = (feature: SeascapeFeature | undefined, value: string | undefined, change: (v: string) => void, rightSide = false) =>
    <NativeSlicePicker product={catalog?.products?.[feature?.productId ?? ""]} value={value} rightSide={rightSide}
      onChange={value => { change(value); setSelected(undefined); }} />;
  const inspectHydrology=(riverId:string,rightSide=false,focus=true)=>{
    const river=hydro?.rivers.find(r=>r.id===riverId),layer=rightSide?right.layer:left.layer;
    const mouth=river?.mouths[0],cell=mouth&&layer?.cells.find(c=>c.id===mouth.cell);
    if(!mouth||!cell)return;
    setSelectedLocation(undefined);setHydrologyRiver(riverId);setSelected({cell,right:rightSide});setSelectedEvent(undefined);setInsightsSide(rightSide?"right":"left");setLayers(false);setLegendSide(undefined);
    if(focus) { setComparisonSetup(false); setInsightsOpen(true); }
    if(focus)cameraLink.publish({setCamera:()=>{},finishMove:()=>{}},{...cameraLink.getCamera(),center:[mouth.longitude,mouth.latitude],zoom:Math.max(8.8,cameraLink.getCamera().zoom)},false);
  };
  const step = (direction: number) => {
    const i = visible.findIndex((c) => c.id === selected?.cell.id);
    if (visible.length)
      setSelected({
        cell: visible[(i + direction + visible.length) % visible.length],
        right: selected?.right ?? false,
      });
  };
  const cellPopup = (layer: SeascapeLayer | undefined, rightSide: boolean) =>
    !viewshedActive && selected && selected.right === rightSide && layer?.field.kind === "categorical" && layer.index.has(selected.cell.id)
      ? <CategoricalCellPopup layer={layer} cell={selected.cell} onClose={() => setSelected(undefined)} /> : undefined;
  const leftMap = (
    <div className="map-layer-frame">
      <MapCanvas
        onBoundsChange={setLeftBounds}
        cameraLink={cameraLink}
        overlayHost={overlayHost}
        humanGeometry={viewshedActive ? undefined : leftNative}
        layer={viewshedActive ? regionalViewshed?.layer : leftPoints || leftNative ? undefined : leftMapDisplay}
        orcaPoints={!viewshedActive && leftPoints ? pointOverlays[0] : undefined}
        hydrologyPoints={!viewshedActive && leftHydro && hydro && hydroDay ? {data:hydro,metric:field!.column as HydrologyMetricId,day:hydroDay,appearance:hydrologyAppearance,stationDay:stationDay??hydroDay,selectedStation:temperatureStation,onSelectStation:setTemperatureStation,selected:hydrologyRiver,onSelect:id=>inspectHydrology(id,false,false)} : undefined}
        viewshed={viewshedActive ? viewshedOverlay : undefined}
        colorScale={viewshedActive ? regionalViewshed?.colorScale : leftScale}
        showGrid={viewshedActive || (!leftPoints && !leftHydro && !leftNative)}
        outlines={leftHydro?false:outlines}
        smoothing={viewshedActive || leftNative || leftOrca || leftHydro || leftInfluence || field?.dataset === "oceanography" || field?.circular ? { ...smoothing, enabled: false } : smoothing}
        opacity={opacity}
        selected={viewshedActive ? regionalViewshed?.selected : selected?.right === false ? selected.cell.id : undefined}
        popup={viewshedActive ? undefined : cellPopup(left.layer, false)}
        onSelect={(cell) => {
          if (viewshedActive) { regionalViewshed?.onSelect?.(cell); return; }
          setLegendSide(undefined);
          setSelectedLocation(undefined);
          setSelected({ cell, right: false });
          setSelectedEvent(undefined);
          setLayers(false);
          setInsightsSide("left");
        }}
      />
      {!viewshedActive && !left.layer && !left.error && !error && <div className="map-layer-status" role="status">
        {catalog ? "Loading native source values…" : "Loading layer…"}
      </div>}
      {!viewshedActive && !catalog && error && <WarningNotice title="Feature data unavailable" message={error} onRetry={() => setAttempt(value => value + 1)} retryLabel="Retry local data" />}
      {!viewshedActive && left.error && <WarningNotice title={compare ? "Left layer unavailable" : "Layer unavailable"} message={left.error} onRetry={left.retry} retryLabel="Retry layer" />}
    </div>
  );
  const rightMap = (
    <div className="map-layer-frame">
      <MapCanvas
        onBoundsChange={setRightBounds}
        cameraLink={cameraLink}
        overlayHost={overlayHost}
        showControls={false}
        humanGeometry={rightNative}
        layer={rightPoints || rightNative ? undefined : rightMapDisplay}
        orcaPoints={rightPoints ? pointOverlays[1] : undefined}
        hydrologyPoints={rightHydro && hydro && hydroDay ? {data:hydro,metric:otherField!.column as HydrologyMetricId,day:hydroDay,appearance:rightStyle.hydrology,stationDay:stationDay??hydroDay,selectedStation:temperatureStation,onSelectStation:setTemperatureStation,selected:hydrologyRiver,onSelect:id=>inspectHydrology(id,true,false)} : undefined}
        colorScale={rightScale}
        showGrid={!rightPoints && !rightHydro && !rightNative}
        outlines={rightHydro?false:rightStyle.outlines}
        smoothing={rightNative || rightOrca || rightHydro || rightInfluence || otherField?.dataset === "oceanography" || otherField?.circular ? { ...rightStyle.smoothing, enabled: false } : rightStyle.smoothing}
        opacity={rightStyle.opacity}
        selected={selected?.right === true ? selected.cell.id : undefined}
        popup={cellPopup(right.layer, true)}
        onSelect={(cell) => {
          setLegendSide(undefined);
          setSelectedLocation(undefined);
          setSelected({ cell, right: true });
          setSelectedEvent(undefined);
          setLayers(false);
          setInsightsSide("right");
        }}
      />
      {!right.layer && !right.error && <div className="map-layer-status" role="status">Loading comparison…</div>}
      {right.error && <WarningNotice title="Comparison layer unavailable" message={right.error} onRetry={right.retry} retryLabel="Retry comparison" />}
    </div>
  );
  const mapHeader = (
      <div className="data-map-topbar">
        <div className="active-layer-breadcrumb" aria-label="Active layer"><span>{catalog?.datasets?.[dataset]?.name ?? "Seascape"}</span><span aria-hidden="true">/</span><strong>{field ? featureDisplayName(field) : catalog ? "No prepared layer" : "Bathymetry"}</strong>{standardize && !leftHydro && !leftOrca && field?.kind !== "categorical" && <em>z-scores</em>}</div>
        <nav className="data-map-actions" aria-label="Map actions">
          <button aria-label="Compare" title="Compare layers" disabled={!field} aria-pressed={compare} onClick={toggleCompare}><GitCompareArrows size={17} /><span>Compare</span></button>
          <button aria-label="Export" title="Export layer" disabled={!current} onClick={() => { setLegendSide(undefined); setLayers(false); setDialog("export"); }}><Download size={17} /><span>Export</span></button>
          <button aria-label="Map help" title="Map help" disabled={!catalog} onClick={() => { setLayers(false); setLegendSide(undefined); setDialog("help"); }}><CircleHelp size={18} /></button>
        </nav>
      </div>
  );
  return (
    <MapWarningsProvider><main
      id="features-explorer"
      aria-label="Features explorer"
      className={`map-page ${viewshedActive ? "viewshed-open" : ""} reference-map seascape-map atlas-map colorbar-map drawer-map ${weatherActive || orcaActive || hydroActive || influenceActive || field?.dataset === "oceanography" ? "has-weather-timeline" : ""} ${hydroActive ? "has-hydrology-timeline" : ""} ${orcaActive ? "has-orca-timeline" : ""} ${legendSide ? "appearance-open" : ""} ${layers ? "layers-open" : ""} ${compare ? "comparing swipe-comparing" : ""} ${insightsOpen ? "insights-open" : ""}`}
    >
      <MapWarningsRegion />
      {catalog && <SourceWarning issues={sourceIssues} onRetry={() => setAttempt(value => value + 1)} />}
      <h1 className="sr-only">Features</h1>
      {!viewshedActive && <>{headerHost ? createPortal(mapHeader, headerHost) : mapHeader}
      <DatasetInsights selectionStatus={selected && <FeatureDetailsStatus layer={insightLayer} error={(insightsRight ? right : left).detailsError} onRetry={(insightsRight ? right : left).retry} />} selectionName={insightNative||selectedEvent?"record":"cell"} focusSelection persistentTrigger selectionToken={selectedLocation ?? selectedEvent ?? selected} onSourceDetails={insightNative||["marine-mammals","hydrology"].includes(insightLayer?.field.dataset??"")?undefined:()=>setDialog("source")} open={insightsOpen} onOpenChange={open => {
        setInsightsOpen(open);
        if (open) {
          setLegendSide(undefined); setDialog(undefined);
          if (window.matchMedia?.('(min-width: 1100px)').matches === false) setLayers(false);
        }
      }} dataset={describeLayer(insightsRight)} overviewNote={insightLayer?.field.dataset === "human" ? <HumanPopulationCoverage layer={insightLayer}/> : undefined} overviewContent={insightLayer?.riverInfluence?<RiverInfluenceInsights layer={insightLayer}/>:insightLayer?.categoryMemberships?<GovernanceOverview layer={(insightsRight?rightMapDisplay:leftMapDisplay)!} colors={(insightsRight?rightScale:leftScale)?.colors??[]}/>:insightOrcaFrame&&insightLayer?.field.dataset==="marine-mammals"?<OrcaOverview frame={insightOrcaFrame}/>:insightNative?<HumanGeometryOverview data={insightNative.data} filter={insightNative.filter}/>:hydro&&hydroDay&&insightLayer?.field.dataset==="hydrology"?<HydrologyOverview data={hydro} metric={insightLayer.field.column as HydrologyMetricId} day={hydroDay} onInspect={id=>inspectHydrology(id,insightsRight)}/>:undefined} selectedContent={insightLayer?.tideEvents?<TideEventInsights layer={insightLayer} cell={selected?.right===insightsRight?selected.cell.id:undefined}/>:insightLayer?.riverInfluence?<RiverInfluenceInsights layer={insightLayer} cell={selected?.right===insightsRight?selected.cell.id:undefined}/>:insightNative?<HumanGeometryInspector feature={insightNativeRecord} footprints={insightNative.data.footprints}/>:populationSupport(insightLayer?.field) && insightLayer ? <HumanPopulationInsights layer={insightLayer} cell={selected?.right===insightsRight?selected.cell.id:undefined} /> : hydro && hydroDay && insightLayer?.field.dataset==="hydrology" ? <HydrologyInsights appearance={insightHydrologyAppearance} riverId={hydrologyRiver} data={hydro} metric={insightLayer.field.column as HydrologyMetricId} day={hydroDay} cell={selected?.right===insightsRight?selected.cell.id:undefined} onDate={setHydrologyDay} onMetric={value=>{if(insightsRight)setOtherId(`HYDROLOGY__${value}`);else setId(`HYDROLOGY__${value}`);}} onRiver={river=>inspectHydrology(river,insightsRight)}/> : insightOrcaFrame && insightLayer?.field.dataset === "marine-mammals" ? <OrcaInspector data={orca!} records={insightOrcaFrame.records} eventId={selectedEvent?.right===insightsRight?selectedEvent.id:undefined} cell={selected?.right===insightsRight?selected.cell.id:undefined} /> : selected && insightLayer?.field.membershipColumn && selected.right === insightsRight && insightRow !== undefined ? <><dl className="insights-cell-details"><div><dt>H3 index</dt><dd><code>{selected.cell.id}</code></dd></div><div><dt>Latitude / longitude</dt><dd>{selected.cell.lat.toFixed(6)}, {selected.cell.lon.toFixed(6)}</dd></div></dl><GovernanceMembershipInspector
        sourceContext={insightLayer.field.sourceContext} sourceRecordContext={insightLayer.field.sourceRecordContext}
        memberships={insightLayer.governanceMemberships?.cells[insightRow]}
        countLabel={insightLayer.field.assignmentSemantics === "conservation_status" ? "Assignment entries" : undefined}
        count={insightLayer.governanceMemberships?.counts[insightRow]} status={insightLayer.governanceMemberships?.statuses[insightRow]} /></> : undefined} temporalLabel={insightLayer?.field.dataset === "human" ? "Civil calendar" : "Time history"} temporalContent={insightsOpen && insightLayer?.field.tideEvents ? <p>Choose a UTC event day on the timeline. Select a cell for every high and low event with its local offset.</p> : insightsOpen && insightLayer?.field.dataset === "oceanography" ? <OceanHistory catalog={catalog!} field={insightLayer.field} day={insightLayer.slice!.value} cell={selected?.right===insightsRight?selected.cell.id:undefined} onDate={insightsRight?setOtherSlice:setSlice}/> : insightsOpen && insightLayer?.field.dataset === "human" ? <HumanCalendar product={catalog?.products?.["human-population-r7"]}/> : insightsOpen && insightLayer?.field.dataset === "marine-mammals" && orca ? <><OrcaDemography data={orca} state={insightOrcaState} /><OrcaSourceCoverage data={orca} /></> : insightsOpen && weather && insightLayer?.field.dataset === "meteorology" && <WeatherInsights
        catalog={weather} metric={insightLayer.field.column!} day={insightLayer.slice!.value}
        cell={selected && selected.right === insightsRight ? selected.cell.id : undefined} />} cell={insightNativeRecord?{id:insightNativeRecord.properties.record_id,value:insightNativeRecord.properties.category,coordinates:[insightNativeRecord.properties.label_point[1],insightNativeRecord.properties.label_point[0]],details:[],qualifiers:[]}:selectedEvent && selectedEvent.right===insightsRight && insightOrcaFrame?.points.find(r=>r.event_id===selectedEvent.id) ? (()=>{const r=insightOrcaFrame.points.find(r=>r.event_id===selectedEvent.id)!;return{id:r.event_id,value:1,coordinates:[r.latitude!,r.longitude!] as [number,number],details:[],qualifiers:[]};})() : selected && insightLayer && selected.right === insightsRight ? {
        id: selected.cell.id, value: originalValue(insightLayer, selected.cell.id), coordinates: [selected.cell.lat, selected.cell.lon],
        details: [
          ...((insightsRight ? rightStyle.standardize : standardize) && !insightLayer.categories && !insightLayer.field.circular ? [{ label: "Map z-score", value: metric((insightsRight ? rightDisplay : leftDisplay)?.values.get(selected.cell.id), "z", 4) }] : []),
        ],
        qualifiers: Object.entries(insightLayer.qualifiers).map(([label, values]) => ({ label, value: sourceValue(insightRow == null ? null : values[insightRow]) })),
      } : undefined} comparison={compare ? {
        referenceOnly:Boolean(leftNative||rightNative||leftHydro||rightHydro), referenceNote:leftNative||rightNative?"Native Human points, source lines and areas retain original record identities. Spatial cell correlations and pooled H3 summaries are omitted; these records are not a common sampled cell surface.":undefined, left: describeLayer(false), right: describeLayer(true), temporal: timeline, sameLayer: sameComparison,
        cell: selected ? { id: selected.cell.id, coordinates: [selected.cell.lat, selected.cell.lon],
          leftQualifiers: selectedQualifiers(left.layer), rightQualifiers: selectedQualifiers(right.layer) } : undefined,
      } : undefined} />
      </>}
      <div className="maps">
        {compare ? <MapSwipeCompare left={leftMap} right={rightMap} onDragStart={() => {
          setLegendSide(undefined);
          setLayers(false);
          setSelected(undefined);setSelectedLocation(undefined);
        }} /> : leftMap}
      </div>
      <div className="map-overlay-host" ref={setOverlayHost} />
      {viewshedActive && <Suspense fallback={<div role="status">Loading viewshed controls…</div>}><ViewshedLayer integration={{ headerHost, onMapChange: setViewshedOverlay, onRegionalMapChange: setRegionalViewshed,
        display: {value:appearance,onChange:value=>{
          if(value.palette!==undefined)setPalette(value.palette);
          if(value.opacity!==undefined)setOpacity(value.opacity);
          if(value.outlines!==undefined)setOutlines(value.outlines);
          if(value.smoothing!==undefined)setSmoothing(value.smoothing);
        }},
        available: [...new Set([...Object.keys(datasetRegistry), ...(catalog?.features.map(f => f.dataset ?? "seascape") ?? [])])],
        names: {...datasetNames, ...Object.fromEntries(Object.entries(catalog?.datasets ?? {}).map(([key, info]) => [key, info.name]))},
        onSelect: domain => { window.history.replaceState(null, "", "#map"); setViewshedActive(false); setViewshedOverlay(undefined); openDomain(domain); },
      }} /></Suspense>}
      {!viewshedActive && <>
      {!domainsOpen && <button className="panel collapsed-product-dock" ref={domainsButton} aria-label="Map layers" aria-expanded={false} onClick={() => setDomainsOpen(true)} title="Show data products"><Layers3 size={21} /></button>}
      {domainsOpen && <div className="domain-layer-controls" ref={layersRoot}>
        <DataDomainDock active={dataset} open={layers} activeButton={layersButton}
          available={[...new Set([...Object.keys(datasetRegistry), ...(catalog?.features.map(f => f.dataset ?? "seascape") ?? []), "viewshed"])]}
          availabilityStatus={!catalog ? error ? "error" : "loading" : undefined}
          names={{...datasetNames, ...Object.fromEntries(Object.entries(catalog?.datasets ?? {}).map(([key, info]) => [key, info.name]))}}
          onSelect={openDomain} onCollapse={() => { setLayers(false); setDomainsOpen(false); }}>
            {layers && catalogLoading && <div className="panel layer-panel" role="status">Loading {datasetNames[dataset]} layers…</div>}
            {layers && catalog && !catalogLoading && (
              <section className={`panel layer-panel domain-layer-panel ${leftInfluence?"river-influence-panel":""}`} id="domain-layer-panel" aria-label="Map layers">
                <div className="panel-title">
                  <h2>{compare ? "Left · " : ""}{catalog.datasets?.[dataset]?.name ?? datasetNames[dataset] ?? "Seascape"}</h2>
                  <button
                    aria-label="Close map layers"
                    onClick={() => { setLayers(false); layersButton.current?.focus(); }}
                  >
                    <X size={19} />
                  </button>
                </div>
                <div className="layer-body">
                  <FamilyFeaturePicker
                    showFeature={!leftOrca}
                    allowNativeSwitch={!compare}
                    label="Feature"
                    catalog={catalog}
                    resolution={resolution}
                    dataset={dataset}
                    value={field?.id ?? ""}
                    onChange={changeField}
                  />
                  {leftHydro&&hydro&&<div className="station-temperature-control"><strong>Independent water-temperature stations</strong>{hydro.stationTemperatureUnavailable&&<p role="alert">{hydro.stationTemperatureUnavailable}</p>}{hydro.stationTemperature&&Object.values(hydro.stationTemperature.stations).map(s=><button key={s.station_id} onClick={()=>{setTemperatureStation(s.station_id);cameraLink.publish({setCamera:()=>{},finishMove:()=>{}},{...cameraLink.getCamera(),center:[s.longitude,s.latitude],zoom:8.8},false);}}>Orange station · {s.provider_station_name} · daily mean °C</button>)}<p>Actual measured locations, separate from river-mouth markers. Hollow orange = unavailable on selected date.</p></div>}
                  {leftInfluence&&influence&&influenceLeft&&<RiverInfluenceSettings data={influence} value={influenceLeft} onChange={setInfluenceLeft}/>}
                  {leftOrca && orca && <OrcaControls data={orca} state={orcaState} onChange={changeOrca} />}
                  {sliceSelect(field, slice, setSlice)}
                  {field?.seasonalContext&&<p role="note">Regional three-month ENSO context; repeated across the study area, not local daily measurements. Period end is not publication date. {field.seasonalContext.publicationLag}. Historical issue dates unknown; retrospective only, not forecast eligible.</p>}
                  {field?.tideEvents&&<p role="note">Map color marks station prediction support, not tide height or phase. Select a cell for all high/low UTC and local event times. Unsupported cells remain unavailable.</p>}
                  {field?.sourceTemporalSupport && <p role="note">{field.sourceTemporalSupport}. Model output for retrospective research.</p>}
                  {field?.populationEvidence?.auditReceipt === false && <p role="note">Population preview. The original receipt and cell audit are unavailable. Infrastructure and the calendar require the verified delivery.</p>}
                  {field?.dataset === "oceanography" && selectionNotice.startsWith("Date switched") && <p role="status">{selectionNotice}</p>}
                  {dataset !== "oceanography" && new Set(catalog.features.filter(f => (f.dataset ?? "seascape") === dataset).map(f => f.resolution)).size > 1 ? (
                  <label className="field">
                    Native H3 resolution
                    <select
                      aria-label="Native H3 resolution"
                      value={resolution}
                      onChange={(e) =>
                        changeResolution(Number(e.target.value) as NativeResolution)
                      }
                    >
                      <option value="6" disabled={!catalog.features.some(f => (f.dataset ?? "seascape") === dataset && f.resolution === 6)}>
                        R6 ·{" "}
                        {catalog.resolutions?.["6"]?.rows.toLocaleString() ??
                          "native"}{" "}
                        cells
                      </option>
                      <option value="8" disabled={!catalog.features.some(f => (f.dataset ?? "seascape") === dataset && f.resolution === 8)}>
                        R8 ·{" "}
                        {catalog.resolutions?.["8"]?.rows.toLocaleString() ??
                          "native"}{" "}
                        cells
                      </option>
                    </select>
                  </label>
                  ) : leftNative ? null : leftHydro && hydro ? <p className="native-resolution">{hydro.rivers.length} rivers · {hydro.rivers.reduce((n,r)=>n+r.mouths.length,0)} approximate mouth references</p> : <p className="native-resolution">Native grid <strong>H3 R{resolution}</strong></p>}

                </div>
              </section>
            )}
        </DataDomainDock>
      </div>}
      </>}
      {temperatureStation&&hydro?.stationTemperature?.stations[temperatureStation]&&<StationTemperaturePanel data={hydro.stationTemperature} stationId={temperatureStation} day={stationDay??hydroDay!} onDate={setStationDay} onClose={()=>setTemperatureStation(undefined)}/> }
      {!viewshedActive && catalog && <>
      <div className="map-bottom-controls">
      {compare && (leftOrca && rightOrca || leftHydro && rightHydro || leftInfluence && rightInfluence) && <label className="timeline-side-control panel">Timeline map<select aria-label="Timeline map" value={timelineSide} onChange={e=>setTimelineSide(e.target.value as "left"|"right")}><option value="left">Left map</option><option value="right">Right map</option></select></label>}
      {hydroActive && hydro && hydroDay && <HydrologyHistory appearance={timelineRight?rightStyle.hydrology:hydrologyAppearance} data={hydro} metric={(timelineRight?otherField:field)!.column as HydrologyMetricId} day={hydroDay} onDate={setHydrologyDay}/>}
      {!hydroActive && orcaActive && activeOrcaFrame && <OrcaTimeline state={timelineRight?rightOrcaState:orcaState} periods={timelineRight?rightPeriods:periods} frame={activeOrcaFrame} onChange={value=>changeOrca(value,timelineRight)} />}
      {influenceActive&&!weatherActive&&!hydroActive&&!orcaActive&&influence&&<TimelineControls startDate={influence.recipe.dates[0]} endDate={influence.recipe.dates.at(-1)!} increment={{unit:"day"}} values={influence.recipe.dates} value={(rightInfluence&&(!leftInfluence||timelineSide==="right")?influenceRight:influenceLeft)!.date} onChange={date=>rightInfluence&&(!leftInfluence||timelineSide==="right")?setInfluenceRight({...influenceRight!,date}):setInfluenceLeft({...influenceLeft!,date})} format={value=>value} basisLabel="provider date" label="River influence timeline" rangeLabel="River influence provider date" stepLabel="river influence day" playbackLabel="river influence playback" caption="Provider dates · exploratory lag scenarios"/>}
      {field?.dataset === "oceanography" && field.productId && (() => { const p = catalog.products?.[field.productId]; if (!p || !("slices" in p)) return null; const days = Object.keys(p.slices); return <TimelineControls startDate={days[0]} endDate={days.at(-1)!} increment={{unit:field.seasonalContext?"month":"day"}} values={days} value={slice ?? p.defaultSlice} onChange={setSlice} format={v=>field.seasonalContext?`${field.seasonalContext.periods[v]?.season} · ends ${v}`:v} basisLabel={field.seasonalContext?"season end":field.tideEvents?"UTC event day":field.sourceTemporalSupport?"source noon label":"source date"} label="Oceanography timeline" rangeLabel="Oceanography date" stepLabel={field.seasonalContext?"ENSO period":"oceanography day"} playbackLabel="oceanography playback" caption={field.seasonalContext?"Season end ≠ issue date · historical availability unknown · retrospective context only":field.tideEvents?"UTC event day · local events can fall on the previous date · station timing proxy":!left.loading && left.layer?.slice?.value === (slice ?? p.defaultSlice) && [...left.layer.values.values()].every(v=>v===null) ? "No qualified values on this date · unavailable, not zero · no date substitution" : field.sourceTemporalSupport ?? "Native daily source date · no app gap filling"}/>; })()}
      {weatherActive && weather && weatherDay && <WeatherTimeSlider onPrefetch={prefetchWeather} dates={weather.dates} value={weatherDay} onChange={changeWeatherDate}
        busy={Boolean((field?.dataset === "meteorology" && left.loading) || (otherField?.dataset === "meteorology" && right.loading))}
        error={left.error ?? right.error} />}
      <div className={`map-legends ${compare ? "two-legends" : ""}`}>
        <div className="map-legend-tools">
          {leftNative ? <HumanGeometryLegend appearanceScope={compare?{linked:linkedAppearance,onChange:changeAppearanceLink}:undefined} open={legendSide==="left"} onOpenChange={setLeftLegendOpen} view={leftNative} onFilterChange={filter=>changeLocationFilter(false,filter)} name={field!.name} side={compare?"Left":undefined} onOpacity={setOpacity}/> : leftHydro && hydro && hydroDay ? <HydrologyLegend appearanceScope={compare?{linked:linkedAppearance,onChange:changeAppearanceLink}:undefined} appearance={hydrologyAppearance} onAppearanceChange={setHydrologyAppearance} open={legendSide==="left"} onOpenChange={setLeftLegendOpen} data={hydro} metric={field!.column as HydrologyMetricId} day={hydroDay} side={compare?"Left":undefined} onInspect={id=>inspectHydrology(id)}/> : leftPoints && orcaFrame ? <OrcaPointLegend side={compare?"Left":undefined} open={legendSide==="left"} onOpenChange={setLeftLegendOpen} state={orcaState} onChange={changeOrca} /> : left.layer && leftScale && (
            <MapLegend
              layer={{ ...leftDisplay!, name: field?.dataset === "meteorology" ? leftDisplay!.name : featureDisplayName(field) }}
              hiddenCategories={leftHidden} onHiddenCategoriesChange={keys=>changeHiddenCategories(false,keys)}
              scale={leftScale}
              categoricalCounts={field?.dataset==="governance" && ([tribalAreaColumn,tribalAssignmentColumn,internationalBoundaryColumn,vesselRoutingRecorded].includes(field.column??"") || !!waterAssignmentFamily(field.column))}
              missingLabel={field?.column===vesselRoutingRecorded?"Unknown routing / regulation coverage":field?.column===internationalBoundaryColumn?"Unknown boundary support":waterAssignmentFamily(field?.column)?"Unknown water assignment support":field?.column===tribalAssignmentColumn?"Unknown membership support":field?.column===tribalAreaColumn?"Unknown overlap support":populationSupport(field)?.coverageIndicator?`Missing status · ${left.layer.field.rows-left.layer.field.available} cells`:leftOrca?"No assigned reports · effort unknown":undefined}
              side={compare ? "Left" : undefined}
              appearanceScope={compare ? { linked: linkedAppearance, onChange: changeAppearanceLink } : undefined}
              opacity={opacity}
              depthBands={isDepth(field) && !standardize}
              outlines={leftHydro?undefined:outlines} onOutlines={leftHydro?undefined:setOutlines}
              smoothing={leftOrca||leftHydro||leftInfluence?undefined:smoothing} onSmoothing={setSmoothing}
              context={`${leftHydro&&hydroDay?`${hydroDay} · provider date · upstream gauge proxy · `:""}${leftOrca&&orcaFrame?`${orcaFrame.period.label} · ${orcaFrame.records.length.toLocaleString()} reported records · blank cells: no assigned reports; effort unknown · `:""}${isDepth(field) ? "Mean depth · " : ""}${leftDisplay!.unit} · H3 R${resolution}${isDepth(field) && !standardize ? " · positive down" : ""}${field?.dataset === "meteorology" ? ` · ${left.layer.slice!.label} UTC` : ""}${populationLegendContext(field, standardize)}`}
              onPalette={setPalette}
              onScaleMode={setScaleMode}
              onOpacity={setOpacity}
              standardization={leftOrca||leftHydro?undefined:{ enabled: standardize, onChange: setStandardize, unavailable: leftStandardized?.unavailable }}
              open={legendSide === "left"}
              onOpenChange={setLeftLegendOpen}
            />
          )}
        </div>
        {compare && rightNative ? <div className="comparison-legend"><HumanGeometryLegend appearanceScope={compare?{linked:linkedAppearance,onChange:changeAppearanceLink}:undefined} open={legendSide==="right"} onOpenChange={setRightLegendOpen} view={rightNative} onFilterChange={filter=>changeLocationFilter(true,filter)} name={otherField!.name} side="Right" onOpacity={value=>changeRightAppearance("opacity",value)}/></div> : compare && rightHydro && hydro && hydroDay ? <div className="comparison-legend"><HydrologyLegend appearanceScope={compare?{linked:linkedAppearance,onChange:changeAppearanceLink}:undefined} appearance={rightStyle.hydrology} onAppearanceChange={value=>changeRightAppearance("hydrology",value)} open={legendSide==="right"} onOpenChange={setRightLegendOpen} data={hydro} metric={otherField!.column as HydrologyMetricId} day={hydroDay} side="Right" onInspect={id=>inspectHydrology(id,true)}/></div> : compare && rightPoints && rightOrcaFrame ? <div className="comparison-legend"><OrcaPointLegend side="Right" open={legendSide==="right"} onOpenChange={setRightLegendOpen} state={rightOrcaState} onChange={value=>changeOrca(value,true)} /></div> : compare && right.layer && rightScale && (
          <div className="comparison-legend">
            <MapLegend
              layer={{ ...rightDisplay!, name: otherField?.dataset === "meteorology" ? rightDisplay!.name : featureDisplayName(otherField) }}
              hiddenCategories={rightHidden} onHiddenCategoriesChange={keys=>changeHiddenCategories(true,keys)}
              scale={rightScale}
              categoricalCounts={otherField?.dataset==="governance" && ([tribalAreaColumn,tribalAssignmentColumn,internationalBoundaryColumn,vesselRoutingRecorded].includes(otherField.column??"") || !!waterAssignmentFamily(otherField.column))}
              missingLabel={otherField?.column===vesselRoutingRecorded?"Unknown routing / regulation coverage":otherField?.column===internationalBoundaryColumn?"Unknown boundary support":waterAssignmentFamily(otherField?.column)?"Unknown water assignment support":otherField?.column===tribalAssignmentColumn?"Unknown membership support":otherField?.column===tribalAreaColumn?"Unknown overlap support":populationSupport(otherField)?.coverageIndicator?`Missing status · ${right.layer.field.rows-right.layer.field.available} cells`:rightOrca?"No assigned reports · effort unknown":undefined}
              side="Right"
              appearanceScope={{ linked: linkedAppearance, onChange: changeAppearanceLink }}
              opacity={rightStyle.opacity}
              depthBands={isDepth(otherField) && !rightStyle.standardize}
              outlines={rightHydro?undefined:rightStyle.outlines} onOutlines={rightHydro?undefined:value => changeRightAppearance("outlines", value)}
              smoothing={rightOrca||rightHydro||rightInfluence?undefined:rightStyle.smoothing} onSmoothing={value => changeRightAppearance("smoothing", value)}
              onPalette={value => changeRightAppearance("palette", value)}
              onScaleMode={value => changeRightAppearance("scaleMode", value)}
              onOpacity={value => changeRightAppearance("opacity", value)}
              standardization={rightOrca||rightHydro?undefined:{ enabled: rightStyle.standardize, onChange: value => changeRightAppearance("standardize", value), unavailable: rightStandardized?.unavailable }}
              context={`${rightHydro&&hydroDay?`${hydroDay} · provider date · upstream gauge proxy · `:""}${rightOrca&&rightOrcaFrame?`${rightOrcaFrame.period.label} · ${rightOrcaFrame.records.length.toLocaleString()} reported records · `:""}${rightDisplay!.unit} · H3 R${resolution}${otherField?.dataset === "meteorology" ? ` · ${right.layer.slice!.label} UTC` : ""}${populationLegendContext(otherField, rightStyle.standardize)}`}
              open={legendSide === "right"}
              onOpenChange={setRightLegendOpen}
            />
          </div>
        )}
      </div>
      </div>
      {compare && <FeatureComparisonBar layers={{ left: { dataset: catalog.datasets?.[dataset]?.name ?? "Seascape", field },
        right: { dataset: catalog.datasets?.[otherDataset]?.name ?? "Seascape", field: otherField } }}
        notice={selectionNotice || (sameComparison ? "Both maps show the same variable and slice. Choose another variable to compare." : undefined)}
        onEdit={side => { setComparisonFocus(side); setComparisonSetup(true); setLayers(false); setLegendSide(undefined); }} onSwap={swapLayers} onExit={toggleCompare} />}
      {compare && comparisonSetup && <FeatureComparisonSetup focus={comparisonFocus} nativeGeometry={Boolean(leftNative || rightNative)} resolution={resolution}
        notice={selectionNotice || (sameComparison ? "Both maps show the same variable and slice. Choose another variable to compare." : undefined)}
        linked={linkedAppearance} onLink={changeAppearanceLink} onSwap={swapLayers} onClose={() => setComparisonSetup(false)}>
          {([false, true] as const).map(rightSide => <section key={String(rightSide)} aria-label={`${rightSide ? "Right" : "Left"} layer settings`}>
            <h3>{rightSide ? "Right" : "Left"} map</h3>
            {productSelect(rightSide)}
            <FamilyFeaturePicker showFeature={!(rightSide ? rightOrca : leftOrca)} label={`${rightSide ? "Right" : "Left"} map feature`} familyLabel={`${rightSide ? "Right" : "Left"} map family`} catalog={catalog} resolution={resolution}
              dataset={rightSide ? otherDataset : dataset} value={(rightSide ? otherField : field)?.id ?? ""}
              onChange={value => {
                if (!rightSide) { changeField(value); return; }
                setOtherId(value); setSelectedLocation(undefined); setSelected(undefined); setSelectionNotice("");
                const next = catalog.features.find(f=>f.id===value);
                const product = catalog.products?.[next?.productId??""];
                if (next?.dataset==="oceanography" && otherSlice && product && "slices" in product && !product.slices[otherSlice]) {
                  setOtherSlice(product.defaultSlice);
                  setSelectionNotice(`Right map date switched to ${product.defaultSlice}; the previous date is outside this product's range.`);
                }
              }} />
            {(rightSide?rightInfluence:leftInfluence)&&influence&&<RiverInfluenceSettings data={influence} value={(rightSide?influenceRight:influenceLeft)!} onChange={rightSide?setInfluenceRight:setInfluenceLeft}/>}
            {(rightSide ? rightOrca : leftOrca) && orca && <OrcaControls data={orca} state={rightSide?rightOrcaState:orcaState} onChange={value=>changeOrca(value,rightSide)} />}
            {sliceSelect(rightSide ? otherField : field, rightSide ? otherSlice : slice, rightSide ? setOtherSlice : setSlice, rightSide)}
          </section>)}
      </FeatureComparisonSetup>}
      <Suspense fallback={<div role="status">Opening dialog…</div>}>
        {dialog === "source" && <FeatureSourceDialog current={current} selected={selected} currentDisplay={currentDisplay}
          currentStandardized={currentStandardized} currentAppearance={currentAppearance} currentDataset={currentDataset}
          catalog={catalog} resolution={resolution} step={step} error={detailAsync.detailsError ?? detailAsync.error} onRetry={detailAsync.retry} onClose={() => setDialog(undefined)} />}
        {dialog === "export" && <FeatureExportDialog current={current} compare={compare} exportSide={exportSide} setExportSide={setExportSide}
          field={field} otherField={otherField} error={detailAsync.detailsError ?? detailAsync.error} onRetry={detailAsync.retry} onDownload={exportLayer} onClose={() => setDialog(undefined)} />}
        {dialog === "help" && <FeatureHelpDialog onClose={() => setDialog(undefined)} />}
      </Suspense>
      </>}
    </main></MapWarningsProvider>
  );
}
