import { useEffect, useMemo, useState } from "react";
import { datasetRegistry } from "../data/datasetRegistry";
import useSourceVersions from "./useSourceVersions";
import { loadDatasetCatalog, loadSeascapeCatalog } from "../data/seascape";
import type { SeascapeCatalog } from "../data/seascape";
import { loadMeteorologyCatalog, withMeteorology } from "../data/meteorology";
import { loadOrcaData, withOrca } from "../data/orca";
import { loadHydrologyData, withHydrology } from "../data/hydrology";
import { loadRiverInfluence, withRiverInfluence } from "../data/riverInfluence";

const governance = (signal: AbortSignal) => loadDatasetCatalog("governance", signal);
const human = (signal: AbortSignal) => loadDatasetCatalog("human", signal);
const oceanography = (signal: AbortSignal) => loadDatasetCatalog("oceanography", signal);
const orca = (signal: AbortSignal) => loadOrcaData(import.meta.env.MODE === "orca-fixture", signal);

function useResource<T>(enabled: boolean, key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!enabled || state?.key === key) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => controller.signal.aborted ? undefined : load(controller.signal)).then(data => {
      if (!controller.signal.aborted) setState({ key, data, error: data == null ? "No validated local dataset is available." : undefined });
    }, (error: unknown) => {
      if (!controller.signal.aborted) setState({ key, error: error instanceof Error ? error.message : String(error) });
    });
    return () => controller.abort();
  }, [enabled, key, load, state]);
  // Never present the previous source generation as current during revalidation.
  return state?.key === key ? state : undefined;
}

const emptyCatalog: SeascapeCatalog = {
  version: 2, release: "current", artifact: "Selected local datasets", manifestSha256: "",
  receiptStatus: "See dataset source status", publishedAt: "", sourceCompleteness: "See each dataset",
  features: [], products: {}, datasets: {}, resolutions: {},
};

/** Fetch only selected domains. Cached selections invalidate independently on source changes. */
export default function useFeatureCatalog(attempt: number, selected: readonly string[] = ["seascape"]) {
  const { versions, focus } = useSourceVersions();
  const key = (domain: string) => `${attempt}:${focus}:${versions[domain] ?? ""}`;
  const base = useResource(selected.includes("seascape") || selected.some(domain => !(domain in datasetRegistry)), key("seascape"), loadSeascapeCatalog);
  const governanceData = useResource(selected.includes("governance"), key("governance"), governance);
  const humanData = useResource(selected.includes("human"), key("human"), human);
  const oceanData = useResource(selected.includes("oceanography"), key("oceanography"), oceanography);
  const weather = useResource(selected.includes("meteorology"), key("meteorology"), loadMeteorologyCatalog);
  const mammals = useResource(selected.includes("marine-mammals"), key("orca"), orca);
  const hydro = useResource(selected.includes("hydrology"), key("hydrology"), loadHydrologyData);
  const influence = useResource(selected.includes("hydrology"), key("river-influence"), loadRiverInfluence);
  const catalog = useMemo(() => {
    const components = [governanceData?.data, humanData?.data, oceanData?.data].filter((value): value is SeascapeCatalog => Boolean(value));
    if (!base?.data && !components.length && !weather?.data && !mammals?.data && !hydro?.data && !influence?.data) return undefined;
    let result = base?.data ?? emptyCatalog;
    for (const component of components) result = {
      ...result, products: { ...result.products, ...component.products }, datasets: { ...result.datasets, ...component.datasets },
      features: [...result.features.filter(field => !component.features.some(next => next.dataset === field.dataset && next.id === field.id && next.resolution === field.resolution)), ...component.features],
    };
    if (weather?.data) result = withMeteorology(result, weather.data);
    if (mammals?.data) result = withOrca(result, mammals.data);
    if (hydro?.data) result = withHydrology(result, hydro.data);
    if (influence?.data) result = withRiverInfluence(result, influence.data);
    return result;
  }, [base, governanceData, humanData, oceanData, weather, mammals, hydro, influence]);
  const resources = { seascape: base, governance: governanceData, human: humanData, oceanography: oceanData,
    meteorology: weather, "marine-mammals": mammals, hydrology: hydro };
  const errors = Object.fromEntries(Object.entries(resources).filter(([domain]) => selected.includes(domain)).map(([domain, resource]) => [domain, resource?.error]));
  if (selected.includes("hydrology")) errors.riverInfluence = influence?.error;
  return { catalog, errors, loading: selected.some(domain => domain in resources && !resources[domain as keyof typeof resources]) };
}
