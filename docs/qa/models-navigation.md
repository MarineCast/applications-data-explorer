# Models folder tabs and shared forecast design

Implemented and reviewed locally 2026-11-18.

## Activity tabs

On 2026-11-19, Models gained three sibling tabs. **Imputation** remains the default.
**Seasonal Activity** opens the study-wide forecast at `#models?view=forecasts`.
**Spatiotemporal Activity** opens the H3 map, date slider and selected-cell
forecast at `#models?view=spatiotemporal`. The two activity tabs share ecotype
and date and retain their own model selections and blend settings when switching
between them. Both routes work with browser history. Legacy `#forecasts` links
continue to open Seasonal Activity. [Activity view QA](seasonal-forecasts.md#time-series-and-grid).

## Original folder layout — 2026-11-18

Models (`#models`) opens Imputation by default. Right-edge folder tabs switch
between Imputation and Seasonal Activity; the active tab joins the content edge and has a
teal accent. The earlier chooser and top switcher have been replaced. Narrow
screens retain a compact, fixed right-side rail with space reserved beside the
content. Home and main navigation have one Models destination. The views use
`#models?view=imputation` and `#models?view=forecasts`; `#forecasts` redirects to the
latter. Browser history and
direct links select the corresponding view. Leaving a view resets its local
controls on re-entry; selections are not persisted across view changes.

Seasonal Activity puts its settings in a horizontal row across the top of the map.
The timeline sits at the lower left, with its map legend at the lower right above
attribution. The timeline switches between study-wide and selected-region curves.
Model information opens development scores, model details and provenance. On narrow
screens, the settings wrap and the settings, map and timeline stack vertically.

No adapter, source data, forecast calculation or model fitting changed. Saved
predictive intervals, native dates, R4 spatial support, null values and units remain
intact. Forecasts describe research reporting activity, not whale presence or
abundance. See [seasonal contract](seasonal-forecasts.md) and
[imputation contract](imputation.md).

## Collapsible panels — 2026-11-18

Both views now use a shared ModelOverlay component. Model controls and the timeline each collapse independently to an icon. Imputation
places the calendar icon at the lower right. Seasonal Activity places both restore
icons on the left. The same focused toggle remains mounted and exposes
its expanded state, control relationship and accessible expand/collapse name.
Hidden content is removed from keyboard navigation and the accessibility tree.
The controls remain mounted, preserving selected model, source/filter, region,
week/date range, curve scope and playback settings. Running imputation playback
continues while its timeline is hidden. Leaving a view still resets its local state.

Map instances remain mounted. Resize observers keep the canvases aligned when
collapsing controls frees mobile map space; they disconnect with the map. Desktop
timelines extend leftward when the side panel is hidden. Small-screen layouts keep
both restore icons reachable and preserve the right-side folder rail.

Seven focused tests across Models, Imputation and Forecasts passed, including
hidden controls, independent collapse/restore and preserved selected values.
TypeScript/build, lint and diff checks passed (existing bundle-size warning).
Browser checks covered collapse/expand on both views, map pan while hidden,
desktop and 390px layouts. The compact forecast map and canvas both measured
624px high; document and scroll widths were both 390px. Viewport override restored.
No backend/producer tests or full frontend suite rerun for this UI-only follow-up.

[Collapsed map preview](models-collapsed-preview.jpg).

## Folder-tab follow-up validation — 2026-11-18

- 20 focused Models, Home and App tests passed, covering default selection,
  switching, direct links and history. TypeScript/build, lint and diff checks pass.
- Browser confirmed default Imputation, switching to Forecasts, active tab styling
  and desktop/narrow layouts. At 390 CSS px, document scroll width was also 390 px.
  Viewport restored. No backend or scientific behavior changed.
- [Current folder-tab preview](models-folder-tabs-preview.jpg).

## Earlier shared-layout validation

The following checks preceded the folder-tab follow-up; they are not a fresh full
suite run for that follow-up.


- Full frontend suite: 555 tests across 103 files passed. Includes chooser routing,
  direct links, history, legacy forecasts, home navigation, week/region changes,
  compatible metrics, comparison, curve switching, model dialog and API failures.
- TypeScript production build and ESLint passed; the build retains its existing
  warning about JavaScript chunks larger than 500 kB. Vitest reports the existing
  environment warning about a localstorage-file option.
- Browser review used the running local API: chooser, both view links, imputation
  map, loaded seasonal polygons/curves, next-week changes, fit dialog open/close,
  and region-selector changes. Light and dark desktop layouts and narrow stacked
  layout were inspected. At the narrow browser viewport the document width equaled
  its scroll width (354 CSS px); no horizontal page overflow was observed.
- Viewport override and the original dark theme were restored. These are local
  browser checks, not exhaustive accessibility, every-model or native-device QA.
- No Python/producer tests or full data round-trip rerun: backend and scientific
  contracts were unchanged. No deployment or publication performed.
- README and the relevant Knowledge architecture note were updated. Affected
  relative documentation links and vault properties were checked; no standalone
  documentation build is configured in this app.

## Evidence and task storage

- [Superseded Models chooser](models-chooser-preview.jpg)
- [Forecast workspace](models-forecast-preview.jpg)
- [Task manifest](models-ui-task-manifest.json)

The pre-existing dirty checkout and unrelated changes were preserved. Retained
source products were read through the already-running API; none were copied into
this task. The existing `dist/` build destination was reused, with 11 GiB free
before the build. Small temporary script/log paths are recorded in the manifest;
no broader cleanup was attempted.
