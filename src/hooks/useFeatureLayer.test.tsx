import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import useFeatureLayer from "./useFeatureLayer";
import * as data from "../data/seascape";
import type { SeascapeCatalog, SeascapeFeature, SeascapeLayer } from "../data/seascape";

afterEach(() => vi.restoreAllMocks());

it("retains a ready map while details load or fail, and reuses completed details", async () => {
  const catalog = {} as SeascapeCatalog;
  const field = { id: "depth", dataset: "seascape" } as SeascapeFeature;
  const layer = { field, catalog, qualifiersPending: true } as SeascapeLayer;
  let finish: (value: SeascapeLayer) => void = () => {};
  const load = vi.spyOn(data, "loadSeascapeLayer").mockResolvedValueOnce(layer)
    .mockRejectedValueOnce(new Error("detail source unavailable"))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { result, rerender } = renderHook(({ details }) => useFeatureLayer(catalog, field, undefined, details), { initialProps: { details: false } });
  await waitFor(() => expect(result.current.layer).toBe(layer));
  rerender({ details: true });
  await waitFor(() => expect(result.current.detailsError).toBe("detail source unavailable"));
  expect(result.current.layer).toBe(layer);
  act(() => result.current.retry());
  const complete = { ...layer, qualifiersPending: false };
  await act(async () => finish(complete));
  expect(result.current.layer).toBe(complete);
  rerender({ details: false });
  rerender({ details: true });
  expect(load).toHaveBeenCalledTimes(3);
  expect(result.current.layer).toBe(complete);
});

it("aborts superseded selections and cannot display their late details", async () => {
  const catalog = {} as SeascapeCatalog;
  const first = { id: "first", dataset: "seascape" } as SeascapeFeature;
  const second = { id: "second", dataset: "seascape" } as SeascapeFeature;
  let finish: (value: SeascapeLayer) => void = () => {};
  const load = vi.spyOn(data, "loadSeascapeLayer").mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ field: second, catalog } as SeascapeLayer);
  const { result, rerender } = renderHook(({ field }) => useFeatureLayer(catalog, field, undefined, true), { initialProps: { field: first } });
  const signal = load.mock.calls[0][3]?.signal;
  rerender({ field: second });
  expect(signal?.aborted).toBe(true);
  await waitFor(() => expect(result.current.layer?.field).toBe(second));
  await act(async () => finish({ field: first, catalog } as SeascapeLayer));
  expect(result.current.layer?.field).toBe(second);
});

it("restores the last successful selection after another field fails", async () => {
  const catalog = {} as SeascapeCatalog;
  const first = { id: "first", dataset: "seascape" } as SeascapeFeature;
  const second = { id: "second", dataset: "seascape" } as SeascapeFeature;
  const layer = { field: first, catalog } as SeascapeLayer;
  vi.spyOn(data, "loadSeascapeLayer").mockResolvedValueOnce(layer).mockRejectedValueOnce(new Error("bad source"));
  const { result, rerender } = renderHook(({ field }) => useFeatureLayer(catalog, field), { initialProps: { field: first } });
  await waitFor(() => expect(result.current.layer).toBe(layer));
  rerender({ field: second });
  await waitFor(() => expect(result.current.error).toBe("bad source"));
  rerender({ field: first });
  await waitFor(() => expect(result.current.layer).toBe(layer));
  expect(result.current.error).toBeUndefined();
});
