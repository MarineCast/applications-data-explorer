# Regional Viewshed

Checked locally on 2026-11-05. Features → Viewshed reads the generation bound by
`Data/Viewshed/regional-delivery.json` through the local FastAPI service. Select land or water
observers, choose a metric, and click a target cell to inspect the modeled pairs. Select a
listed source or enter a native R7 source ID to show that source's target footprint.

The overview shows each target's mean over its modeled source pairs. Pair details preserve
modeled zeros, and a source with no modeled pairs gets an empty result. Water vegetation is
not applicable. The distance-weighted LOS and centroid distance weight are separate saved
quantities. The map uses native R7 target hexes and the producer's unchanged 30 m input and
sampling support.

| Source role | Sources | Targets | Modeled pairs |
| --- | ---: | ---: | ---: |
| Land | 26,094 | 13,461 | 5,555,318 |
| Water | 20,323 | 13,461 | 7,026,773 |

The in-process HTTP check read the actual delivered catalog, both complete overview responses,
and one source and target partition for each role. The selected pair matched in both lookup
directions for each role. The API rejected a stale snapshot. Component tests exercised role
switching, target selection, source footprints, zero weights, and water vegetation.

A separate Chromium 149 check loaded the live MapTiler basemap at 1500 × 950. Switching the
source role reused the same map canvas and changed the fill at the two checked R7 targets.
Clicking each target in both roles opened its inspector. All 2,012 returned pairs matched
independent reads of the delivered Parquets. The displayed target means, pair counts, and
first 20 rows per selection matched those reads, including water vegetation marked N/A.
The check passed again after the directory rename and CSS cleanup. A separate browser check
loaded the prepared pilot with an empty alternate Data root and exercised its map help.

The workspace evidence is under `Reports/viewshed-app-delivery-2026-11-05`, with file hashes in
`promotion.json`, HTTP readback in `explorer-validation.json`, and browser results and screenshots
in `browser-validation.json`, `browser-land.png`, and `browser-water.png`. The follow-up is in
`browser-cleanup-validation.json`, and `directory-rename.json` records checksums across the move.
The producer's full validation is under `Reports/viewshed-full-regional-2026-11-05`.
