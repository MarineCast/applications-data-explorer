import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadDatasetCatalog, loadSeascapeCatalog } from "../data/seascape";
import { loadMeteorologyCatalog } from "../data/meteorology";
import { loadOrcaData } from "../data/orca";
import { loadHydrologyData } from "../data/hydrology";
import { loadRiverInfluence } from "../data/riverInfluence";
import type { SeascapeCatalog } from "../data/seascape";
import useFeatureCatalog from "./useFeatureCatalog";
vi.mock("../data/seascape", () => ({ loadSeascapeCatalog: vi.fn(), loadDatasetCatalog: vi.fn() }));
vi.mock("../data/meteorology", () => ({ loadMeteorologyCatalog: vi.fn(), withMeteorology: (value: unknown) => value }));
vi.mock("../data/orca", () => ({ loadOrcaData: vi.fn(), withOrca: (value: unknown) => value }));
vi.mock("../data/hydrology", () => ({ loadHydrologyData: vi.fn(), withHydrology: (value: unknown) => value }));
vi.mock("../data/riverInfluence", () => ({ loadRiverInfluence: vi.fn(), withRiverInfluence: (value: unknown) => value }));
const base = { features: [], products: {}, datasets: {} } as unknown as SeascapeCatalog;
class Source extends EventTarget {
  static instances: Source[] = [];
  close = vi.fn();
  constructor() { super(); Source.instances.push(this); }
  update(data: unknown) { this.dispatchEvent(new MessageEvent("sources", { data: JSON.stringify(data) })); }
}
beforeEach(() => { vi.resetAllMocks(); vi.mocked(loadSeascapeCatalog).mockResolvedValue(base); });
afterEach(() => { vi.unstubAllGlobals(); Source.instances = []; });
it("loads only the selected domain, adds a comparison on demand, and reuses a previous selection", async () => {
  vi.mocked(loadMeteorologyCatalog).mockResolvedValue({} as Awaited<ReturnType<typeof loadMeteorologyCatalog>>);
  const { result, rerender } = renderHook(({ selected }) => useFeatureCatalog(0, selected), { initialProps: { selected: ["seascape"] } });
  await waitFor(() => expect(result.current.catalog).toBe(base));
  for (const load of [loadDatasetCatalog, loadMeteorologyCatalog, loadOrcaData, loadHydrologyData, loadRiverInfluence]) expect(load).not.toHaveBeenCalled();
  rerender({ selected: ["seascape", "meteorology"] });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(loadMeteorologyCatalog).toHaveBeenCalledOnce();
  expect(loadSeascapeCatalog).toHaveBeenCalledOnce();
  rerender({ selected: ["meteorology"] });
  rerender({ selected: ["seascape"] });
  expect(loadSeascapeCatalog).toHaveBeenCalledOnce();
});
it("ignores a late result after switching domains and allows optional domains without Seascape", async () => {
  let resolve!: (value: SeascapeCatalog) => void;
  vi.mocked(loadSeascapeCatalog).mockReturnValue(new Promise(r => { resolve = r; }));
  const human = { ...base, features: [{ id: "population", dataset: "human" }] } as SeascapeCatalog;
  vi.mocked(loadDatasetCatalog).mockResolvedValue(human);
  const { result, rerender } = renderHook(({ selected }) => useFeatureCatalog(0, selected), { initialProps: { selected: ["seascape"] } });
  await waitFor(() => expect(loadSeascapeCatalog).toHaveBeenCalled());
  rerender({ selected: ["human"] });
  await waitFor(() => expect(result.current.catalog?.features).toEqual(human.features));
  const current = result.current.catalog;
  await act(async () => resolve(base));
  expect(result.current.catalog).toBe(current);
  expect(vi.mocked(loadSeascapeCatalog).mock.calls[0][0]?.aborted).toBe(true);
});
it("removes a failed replacement and retries explicitly", async () => {
  vi.mocked(loadSeascapeCatalog).mockResolvedValueOnce(base).mockRejectedValueOnce(new Error("Replacement is invalid")).mockResolvedValue(base);
  const { result, rerender } = renderHook(({ attempt }) => useFeatureCatalog(attempt), { initialProps: { attempt: 0 } });
  await waitFor(() => expect(result.current.catalog).toBe(base));
  rerender({ attempt: 1 });
  expect(result.current.catalog).toBeUndefined();
  await waitFor(() => expect(result.current.errors.seascape).toBe("Replacement is invalid"));
  rerender({ attempt: 2 });
  await waitFor(() => expect(result.current.catalog).toBe(base));
  expect(result.current.errors.seascape).toBeUndefined();
});
it("uses one source stream and reloads only the changed active domain", async () => {
  vi.stubGlobal("EventSource", Source);
  vi.mocked(loadMeteorologyCatalog).mockResolvedValue({} as Awaited<ReturnType<typeof loadMeteorologyCatalog>>);
  const { result, unmount } = renderHook(() => useFeatureCatalog(0, ["seascape", "meteorology"]));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(Source.instances).toHaveLength(1);
  act(() => Source.instances[0].update({ seascape: "one", meteorology: "one", orca: "one" }));
  await waitFor(() => expect(result.current.loading).toBe(false));
  vi.mocked(loadSeascapeCatalog).mockClear(); vi.mocked(loadMeteorologyCatalog).mockClear();
  act(() => Source.instances[0].update({ seascape: "one", meteorology: "two", orca: "two" }));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(loadSeascapeCatalog).not.toHaveBeenCalled();
  expect(loadMeteorologyCatalog).toHaveBeenCalledOnce();
  expect(loadOrcaData).not.toHaveBeenCalled();
  unmount(); expect(Source.instances[0].close).toHaveBeenCalledOnce();
});
it("does not load catalogs when opening the independent Viewshed layer", () => {
  renderHook(() => useFeatureCatalog(0, []));
  expect(loadSeascapeCatalog).not.toHaveBeenCalled();
  expect(loadDatasetCatalog).not.toHaveBeenCalled();
});
