import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import RegionalViewshedLayer from "./RegionalViewshedLayer";
import type { RegionalMap } from "./RegionalViewshedLayer";
import type { RegionalCatalog } from "../data/regionalViewshed";

const target = "87129ac56ffffff";
const source = "87129ac42ffffff";
const stats = { rows: 1, targets: 1, sources: 1, observers: 3 };
const catalog: RegionalCatalog = {
  contract: "regional_static_viewshed_v1", snapshot: "a".repeat(64), study_id: "test",
  h3_resolution: 7, raster_resolution_m: 30, max_distance_m: 30000,
  validated_at_utc: "2026-11-05T12:00:00Z", roles: { land: stats, water: stats },
};

afterEach(() => vi.unstubAllGlobals());

it("uses regional role-specific map and pair data without loading every pair", async () => {
  const fetch = vi.fn(async (url: string) => {
    const role = url.includes("/water/") ? "water" : "land";
    const axis = url.includes("/target/") ? "target" : url.includes("/source/") ? "source" : null;
    const row = { target_h3: target, weight_static_viewability: 0, weight_terrain: 0, weight_distance: .5 };
    return Response.json({ snapshot: catalog.snapshot, role, axis, cell: axis === "target" ? target : axis === "source" ? source : null,
      rows: axis ? [{ ...row, source_h3: source, source_type: role, weight_vegetation: 1, distance_km: 5,
        line_of_sight_support: 0, vegetation_attenuation: role === "water" ? null : 1,
        vegetation_state: role === "water" ? "not_applicable" : "positive" }]
        : [{ ...row, pair_count: 1, ...(role === "land" ? { weight_vegetation: 1 } : {}) }],
    });
  });
  vi.stubGlobal("fetch", fetch);
  const update = vi.fn<(map: RegionalMap | undefined) => void>();
  const user = userEvent.setup();
  render(<RegionalViewshedLayer catalog={catalog} integration={{
    available: ["seascape"], names: {}, onSelect: vi.fn(), onMapChange: vi.fn(), onRegionalMapChange: update,
  }} />);
  const map = () => update.mock.lastCall?.[0];
  await waitFor(() => expect(map()?.layer?.values.get(target)).toBe(0));
  expect(fetch).toHaveBeenCalledTimes(1);
  await user.selectOptions(screen.getByLabelText("Source role"), "water");
  await waitFor(() => expect(map()?.layer?.id).toBe("regional-viewshed-water"));
  expect(screen.queryByRole("option", { name: "Vegetation factor" })).toBeNull();
  act(() => map()!.onSelect!(map()!.layer!.cells[0]));
  await screen.findByText("N/A");
  await user.click(screen.getByRole("button", { name: source }));
  await screen.findByRole("heading", { name: "Source coverage" });
  await waitFor(() => expect(fetch.mock.calls.some(([url]) => url.endsWith(`/water/source/${source}.json`))).toBe(true));
});
