# Seasonal reporting forecasts: consumer contract and QA

Implemented and checked 2026-11-17. Open **Models → Forecasts** (`#models?view=forecasts`; legacy `#forecasts` redirects). The view consumes
retained all-report research products; it does not fit models, read class labels,
modify source outputs or publish a forecast.

## Generated forecast bundles

The read-only endpoints under `/api/seasonal-activity/generated` list named runs, `/models` accepts `run` and `channel`, and `/series` also accepts `family`, `model`, `grain`, `scope` and an optional H3 `region`. Artifacts are checked against their manifest hashes. Date intervals have an exclusive end. The app reads only the selected series and shows unavailable estimates as a dash. [Producer workflow and model catalog](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/generate-forecasts.md)

Checked November 26, 2026 against the generated November 27 bundle. The API returned all 672 catalog entries and matched dates, counts, bounds and supported probabilities from Parquet for a series from each of the 92 available models. A Chromium check opened the 12 Southern Resident monthly estimates, then selected a regional A5 cell from the 67-cell list and displayed its 53 January-anchored weekly periods. The two registered autumn onset methods were outside their issue window.

## Observed backtest coverage and positive-week scores

On 2026-11-19, desktop Safari confirmed that the study-wide forecast shows
recent-year A3 as the reference, with 95 of 106 weekly all-report outcomes inside
the range. The coverage disclosure showed each displayed model. Model scores
showed Positive-week Brier and identified the study-wide reference.

On the weekly grid, choosing recent-year A3 and Southern Resident showed
7,063 of 7,102 covered cell-weeks overall and 197 of 236 with recorded reports.
The retained-product API check returned coverage at all three granularities and
a Brier score for every supported model and scope across all three ecotypes. The
weekly A3 grid counts matched the retained rows for each ecotype. The API check
also covered weekly grid, monthly study-wide and monthly grid weighted ranges.

## Observed seasonal index

With **Relative seasonal index**, the study-wide and selected-cell plots show
a dotted **Observed seasonal index** wherever the archive covers a full
calendar year with at least one report-group-day. Divide the observed count
for each period by its actual days, then divide that rate by the annual
observed count per calendar day for the same area and reporting channel.
Each model uses its own annual forecast average. The completed annual indices
are 1 by construction.

Missing counts, calendar gaps, and zero annual counts leave the index
unavailable. Observed zero counts in a year with reports give an index of
zero for their period. The archive through November 6, 2026 stays available in
Expected reporting rate. Explorer calculates the indices from the existing
forecast series rows for the selected granularity.

## Sorting Model scores

Model scores uses Forecast Year, Granularity, the model selection and the
weighted forecast settings. Multiple selected backtest years count equally.
Projection years have no backtest scores.

Select a metric header to rank models by it, then select it again to reverse
the row order. Coverage ranks by distance from the nominal 90%. Rank and Model
headers sort by the current rank and model label, respectively. The information
buttons show definitions. Diagnostics uses its own Test period selector.

## Model selection and plot legends

Seasonal Activity and Spatiotemporal Activity initially check all models
available for their respective scopes. Unchecking a model in Forecast settings
also excludes its scores, loss and calibration curves, and applicable peak
errors. The weighted forecast appears in evaluation when enabled and scored
for the requested scope and time scale.

Model scores and forecasts share the Weekly, Monthly or Yearly setting.
Predictive loss, calibration and peak estimates use native weekly backtests.
Click or keyboard-activate a legend entry in the study-wide forecast or the
diagnostic plots to hide its line and hover readings. Crossed-out entries
remain available to restore. The study-wide forecast legend also controls
visibility of the observed series, the weighted forecast and their plot
annotations or predictive ranges. Tables and blend weights use the settings
selection regardless of plot visibility. The grid forecast legend selects the
model shown on the map.

## Seasonal Activity typography

The study-wide tabs use 14 px equivalent text for controls, legends and table
values, 12 px for chart labels and supporting details, and 16 px for section
headings at the browser's default text size. Diagnostic chart labels retain
their size as the plot resizes. The forecast plot supports the same pointer and
keyboard controls with keyboard instructions in its accessible description.

## Seasonal peak diagnostics

On 2026-11-19, the study-wide **Diagnostics** tab gained a **Seasonal peak
errors** table. It follows the full-width loss and calibration plots in a
single scrolling page. All three use the same ecotype, model selection and
Test period. Expanding either plot makes it taller in place.
For a single year, the table shows the archived and forecast maxima, their
dates, timing error and signed size error. The all-backtests view averages
the absolute errors with equal weight per year and requires each selected year
to have a defined error for that metric. Forecast and archive rates use
report-group-days per calendar day.

The Explorer API adds `peak_rows` to `/diagnostics` and the study-wide weekly
`/blend-evaluation` response. Fields include forecast origin and model ID, the
observed and forecast peak dates and rates, `timing_error_days` and
`size_error_pct`. Each row uses a complete calendar year of native weekly
backtest counts. The calculation expands each bin's count uniformly across
its actual calendar days, including the short final bin, then applies
circular Gaussian smoothing with a 28-day standard deviation. Timing measures
the shorter distance around the year. Size equals the forecast maximum divided
by the archive maximum, minus one, expressed as a percentage. A flat series
has no distinct peak date. Size error is unavailable if the archive maximum
is zero. Weighted peaks use the blended weekly expected counts and require
every contributing model for the full year. Grid rows and projections are
excluded.

Live API checks reproduced 54 model-year results from the previous peak
comparison across the three reporting channels. A separate convolution
reproduced both weighted peak dates and rates for an A0/A5 blend. Fixtures
cover year boundaries, missing weighted support and zero archives.

## Seasonal Activity page tabs

On 2026-11-19, the study-wide workspace gained **Time series**, **Model scores**
and **Diagnostics** in a top tab bar with a shared ecotype selector and
**Forecast settings** beside it. Time series
opens by default and keeps the workspace-sized chart. Model scores shows the
backtest rankings and definitions. Diagnostics shows loss and calibration for
the selected test period and lists models with a visible trace. Time series
shows the forecast chart and its hover and keyboard readouts. Spatiotemporal
Activity offers Plot and Table views in its grid timeline and a Model
information dialog.

Local Safari loaded the study-wide forecast, ranked scores and both diagnostic
plots from the saved data. Frontend checks cover keyboard tab navigation,
selection retention, tooltip definitions, and diagnostic hover and expand.

## Time series and Grid

On 2026-11-19, **Seasonal Activity** and **Spatiotemporal Activity** became
sibling tabs beside Imputation. Seasonal Activity uses a workspace-sized
chart to compare saved study-wide forecasts and the observed archive rate in
report-group-days per calendar day. Spatiotemporal Activity loads the map and
selected H3 cell series on demand. Its date slider updates the map period.
Clicking a hexagon or using **Cell** updates the selected-cell curve.
The tabs share ecotype, time scale and highlighted date. Each tab keeps its
own model selection and weights. The picker lists models that cover the current
tab's scope and labels known limits. Model information uses study-wide scores
in Seasonal Activity and across-cell scores in Spatiotemporal Activity.
The observations and forecast support come from the same API products.

Before the split into sibling tabs, desktop Safari verified the full-sized
study-wide plot with observed archive data and the live Grid view. Jumping to
2025 updated both the Grid slider and map legend. The current frontend tests
exercise direct routes and browser history,
scope-specific requests and selections, legacy coverage limits and shared
ecotype and period selection.

## Layout update — 2026-11-18

Forecasts now shares the imputation map-centered design: floating control panel,
bottom week slider and a switchable study-wide/regional curve. Map or selector
region changes open the regional curve. The Model fit & information dialog holds
development comparisons, definitions and provenance. On small screens the panels
stack around the map. Source requests, metric definitions and model outputs are
unchanged. See [current layout QA](models-navigation.md).

## How to use

Choose a run and forecast origin, then a selected model and optional reference model.
The first retained run contains six candidates, 2024/2025 retrospective backtests and a
2027 research projection. Origins, training cutoff and issue-time qualifications stay
visible. Backtests are simulated, not historical issued forecasts. General activity is
read directly from study-wide rows and never reconstructed by summing regional counts.

The general curve and linked regional curve show exact saved expected reporting rates
and central 90% predictive bands. Matched archive observations appear only in backtest
rate charts. Exact-value tables preserve null outcomes for projections. The week slider,
previous/next controls and date selector update the native R4 map. Click a region or use
its selector/table alternative to inspect the regional curve and historical support.

Choose **Map selected − reference** for a signed expected-value difference. This is not
a significance test, and prediction intervals are not subtracted to imply uncertainty
on differences. Scales stay fixed over the selected year. Relative indices, interval
width and historical support are separate metrics with explicit units. Hurdle probability
and positive-week conditional counts appear only when every selected model supports
them; remove the reference model to inspect A5's exclusive capabilities.

The map uses the existing MapTiler basemap and app theme. Missing basemap configuration
still permits native H3 geometry with an explicit notice; unavailable values use gray.
The default region is geographically near the initial map center, selected without
looking at forecast outcomes. Full H3 boundaries are not clipped habitat or within-cell
density. Calendar bins begin January 1 and span seven native dates; the final bin has
one or two days. These are not ISO/UTC weeks. Unknown source coverage is not zero effort.

## Adapter and API

`scripts/seasonal_activity.py` consumes the versioned artifact contract directly, without
sibling Python imports or unpickling. `MARINECAST_SEASONAL_ROOT` optionally points to the
retained output root; default is `../../Modeling/OrcaCast/outputs/seasonal-activity`.
Restart the backend after adapter changes. Both Vite development and preview proxy:

- `GET /api/seasonal-activity/catalog`: completed run metadata and unavailable-run reasons.
- `GET /api/seasonal-activity/series?run=…&model=…&origin=…&region=study&compare=…`:
  selected annual study or region series; comparison is optional.
- `GET /api/seasonal-activity/map?run=…&model=…&origin=…&week=…&metric=expected_rate`:
  selected regional slice, native geometry and annual display scale. Optional
  `compare` and `difference=true` require a distinct compatible model.
  For a weighted map, pass `blend=A0:1,A5:3` with `model` set to one member.
  The response provides normalized weights under `blend` and the weighted
  values and native region/period keys in `rows`.
- `GET /api/seasonal-activity/blend-intervals?run=…&origin=…&region=study&granularity=weekly&blend=A0:1,A5:3`:
  central 90% bounds in expected reporting rate units, keyed by region and
  exact period. Accepts comma-separated origins. The response reports the
  method, normalized weights and the distribution companion's SHA-256.
- `GET /api/seasonal-activity/evaluation?run=…`: saved development metrics.

Map comparisons and weighted averages use models from a single run.
Run IDs are constrained to safe immediate directories. Symlink artifacts, path escapes,
incomplete runs, hash mismatches, mismatched geometry/keys, invalid probabilities,
count/rate inconsistencies, partial annual supports and incompatible model support fail
closed. The catalog reads only small bound metadata/geometry; predictions are read and
validated on first selected-run access. A lock protects the bounded two-run cache,
whose manifest/artifact stat signatures invalidate changed sources. Reads are checked
for source changes before/after validation. No durable browser encoding or bulk archive
copy is created. Catalog discovery is bounded to 100 directory entries.

Weekly JSON preserves source floating-point values without decimal truncation. NaNs become
JSON null, never zero. The browser aborts superseded requests and keys results to the
current selection; previous data cannot overwrite new selections. The existing map stays
mounted while a new slice loads, with stale values removed. Empty/error states offer
refresh/retry and never substitute synthetic forecasts.

## Validation evidence

- **552 frontend tests across 102 files pass.** New page tests cover region/week changes,
  compatible metrics, model differences, empty catalogs and API errors. Existing navigation
  tests now expect the implemented forecast page.
- **197 Python tests pass**, including six new consumer tests for selected reads, deferred
  prediction loading, full float precision, null/zero semantics, difference sign/scales,
  unsupported capabilities, invalid values, checksum invalidation and safe paths/API errors.
- Typecheck, lint, production build and `git diff --check` pass. Build retains the existing
  large-chunk warning. Python emits environment CPU-detection and TestClient deprecation
  warnings; these did not fail the suites.
- [Real API round-trip receipt](seasonal-roundtrip.json): the complete 64,872-row product
  passed consumer validation; 4,320 selected API rows yielded **19,584 exact numeric/null
  checks** against producer Parquet values across six models and three origins. This was
  an in-process FastAPI TestClient run, not network latency measurement. Catalog took
  about 13 ms, total check about 1.60 s; largest selected JSON response was 89,517 bytes.
- Browser QA on the actual local API verified 2027 projection loading, 2024 backtest
  selection, A3/A5 comparison, difference mode, next-week stepping, map-click selection,
  A5-only probability display, and keyboard focus. A 390×844 viewport had no horizontal
  page overflow; the temporary viewport and theme were restored. Desktop/light and
  compact views were inspected; night mode was checked as well. This is not an exhaustive
  accessibility audit or every-model/every-week visual review.
- [Retained preview](seasonal-forecast-preview.jpg) shows the real 2027 regional map with
  A3 selected and A5 as curve reference. Basemap cartography loaded successfully.

Reproduce the real-product check from the Explorer checkout:

```sh
python scripts/check_seasonal_roundtrip.py \
  --root ../../Modeling/OrcaCast/outputs/seasonal-activity \
  --run comparison-20261117 --receipt docs/qa/seasonal-roundtrip.json
```

Producer scientific limitations remain in force: all-report only; no operational forecast
validation, no model promotion, no source-effort correction and no natural-Unknown label
truth. The 2024 study-wide intervals under-cover observed archive counts. UI integration
does not resolve that model limitation. No deployment or public sharing occurred.


## Collapsible controls — 2026-11-18

Model explorer and timeline panels independently collapse to restore icons. Controls
and the map remain mounted, retaining selections and camera position. See the
[current shared UI QA](models-navigation.md#collapsible-panels--2026-11-18) for
interaction checks and mobile resize behavior.

## Model explanations and presentation — 2026-11-18

Preserved the revised Models folder tabs, map workspace and independently collapsible
controls/timeline. Added a selected-model explanation and a six-method guide with
implementation-specific assumptions, cautions and model selection. The information
dialog separates the guide from evaluation/provenance, is centered and keeps its close
control accessible while scrolling. Training details are expandable; the reporting-only
qualification remains visible. Spacing, section labels and statistics use a quieter hierarchy.

Six focused forecast/navigation tests, typecheck, lint, production build and diff whitespace checks pass.
The existing large-bundle warning remains. Browser checks cover
the real retained API, selecting A3 from the guide, switching evaluation/guide views,
1280×900 desktop, 390×844 mobile (no horizontal page overflow), and dark theme.
Temporary viewport and theme settings were restored. Screenshots: [workspace](seasonal-polish-preview.jpg)
and [model guide](seasonal-model-guide.jpg). Source explanations were checked against
OrcaCast's retained estimator implementations and comparison results. API, model fits,
scientific outputs and ecotype imputation were unchanged. Full Python/model suites were
not rerun for this presentation-only change.

### Selector help — 2026-11-18

Renamed Forecast origin to Forecast Year. Every forecast dropdown now has an information
icon using the existing hover/focus/tap tooltip component, including Run when present,
Selected model, Reference model, Display metric, Valid week and Region. The first-run
year explanation lists 2019–2023 → 2024, 2020–2024 → 2025 and 2021–2025 → 2027, explicitly
excluding incomplete 2026. Other runs use their catalog training cutoffs rather than
assuming the same windows. Accessible selector names exclude tooltip text. Browser
verification confirmed year explanations and Escape dismissal; [preview](seasonal-selector-help.jpg).
Typecheck, lint and six existing forecast/navigation tests passed. No API or model changes.

### Settings-only dock — 2026-11-18

The left dock now contains settings, selector help and Refresh data. The bottom panel's
**Model information** button opens Model guide, Current forecast, and Evaluation &
provenance views. Current forecast retains the training context, reporting qualifications,
weekly statistics and accessible exact regional map values previously in the left dock.
No source values or model behavior changed. Six focused forecast/navigation tests,
typecheck and lint passed; browser checks confirmed the bottom button, dialog and
current forecast details on the retained run, plus the compact settings layout.
[Workspace preview](seasonal-settings-preview.jpg).

### Compact timeline and expanded curve — 2026-11-18

Week navigation now uses accessible previous/next arrow buttons, an inline date selector
and a slim full-width slider with week position. Region selection shares the desktop
toolbar and wraps on narrow screens. The curve grows from 140px to 240px and measures
its available width with ResizeObserver, keeping SVG labels legible and using the full
plot area. Solid/dashed model lines retain their identities and predictive bands.
Browser checks confirmed week changes, the expanded desktop curve and 390px layout
without horizontal overflow; viewport override restored. [Preview](seasonal-timeline-preview.jpg).
Scientific values, API and model outputs are unchanged.

### Curve inspection and scale — 2026-11-18

Curve hover/tap and keyboard focus/arrow keys inspect weekly values for the selected
and reference model, matched by valid_start. Tooltips show native start/end boundaries,
metric units, and central 90% predictive rate ranges. Other metrics explicitly report
that no predictive range is supplied. Missing reference rows display Unavailable;
Escape/blur/pointer leave dismiss the tooltip. Inspection does not change the map week.

Show uncertainty bands defaults on. Turning it off hides both bands and archive
observations and rescales to forecast values, retaining a zero baseline and exact
ranges in tooltips. The display is explicitly labelled forecast-only. Retained 2027
study-wide A3 rates span 7.794–12.011 and A5 4.970–13.741, while upper bounds reach
36.714: wide bands can visually compress seasonal variation. This is a display option,
not recalibration or modification of source forecasts.

Browser checks verified keyboard and pointer inspection on the real API and the
forecast-only scale. A focused chart test checks both intervals, week matching,
missing-reference handling and Escape. [Tooltip preview](seasonal-curve-tooltip.jpg).

### Compact study-wide view — 2026-11-18

Removed the repeated curve heading and units/bands subtitle. The chart retains its
accessible name; units and predictive ranges remain in inspection tooltips, and the
band toggle explains the forecast-only scale in its title. Region selection is rendered
only in Selected region scope, preserving the selected region when switching scopes.
Browser checks verified absence in Study-wide and availability in Selected region.
[Compact preview](seasonal-study-compact.jpg).

### Compact and expanded plot — 2026-11-18

Embedded plot height is now 170px maximum, reducing on shorter desktop windows. Expand
opens a 94vw / 90dvh dialog (96vw on mobile), with responsive chart dimensions, the
same uncertainty-toggle state, tooltips and exact-value selection. Closing restores
the compact chart and focus to Expand. Native dialog dismissal supports Escape.

Seven focused tests, typecheck and lint passed; the chart test additionally checks
expansion, retained band settings, tooltip ranges and closing. Browser checks verified
the expanded chart and tooltip, 1280×720 embedded panel with matching 368px content/client
height (no internal overflow), and a 390px mobile expanded dialog within the viewport.
Temporary viewport settings restored. [Compact](seasonal-compact-expand.jpg) and
[expanded](seasonal-expanded-plot.jpg) evidence retained. No API or source model changes.

### Plot/Table tabs — 2026-11-18

Replaced the table disclosure beneath the chart with Plot and Table tabs sharing one
panel in compact and expanded views. Tabs support arrow/Home/End keyboard navigation.
Switching preserves uncertainty settings; table week buttons still update the map.
Reference table values are matched by week, preserving missingness. Browser checks
confirmed mutually exclusive views and expanded switching. Focused chart tests cover
tab replacement and preserved settings. [Preview](seasonal-view-tabs.jpg).

### Table ranges and selected week — 2026-11-18

Expected-rate cells now show each model's central 90% predictive range below its
forecast, irrespective of the plot band toggle. Other metrics explicitly state that
no predictive range is supplied. Reference values and ranges match by native week;
missing values stay Unavailable. The selected week has a tinted row, left-edge marker,
Selected label and aria-current date button. Table-local scrolling brings an offscreen
selected week into view on tab/open/selection changes without scrolling the page.

Browser checks verified week selection updates and the expanded comparison table.
The focused chart test verifies both supplied ranges, selected-date semantics and
week callback; navigation tests also pass. [Preview](seasonal-table-ranges.jpg).
No API or model output changes.

## Calendar display summaries — 2026-11-18

**Granularity** beside the period controls selects Weekly, Monthly or Yearly for the
map, general/regional curves and tables. Forecast Year still selects the projection or
backtest origin. Yearly displays one annual value per model for that selected year,
with disabled period stepping and visible point markers. Switching back to weekly
aligns to the native bin containing the selected calendar period start.

`series` and `map` accept optional `granularity=weekly|monthly|yearly`, default weekly.
For map requests, the existing `week` parameter names the selected period's start date
(month/year first day for those modes). Responses include granularity; summary rows
carry `aggregation_method`. The native producer schema/artifacts remain unchanged.
For the original `comparison-20261117` run these are consumer display summaries,
not new producer fits or exact-source rows. The period-enabled extension below supersedes
the unavailable-range/monthly-outcome behavior only when its validated companion exists.

- Weekly preserves the retained native rows and intervals.
- Monthly uses calendar-month boundaries and **assumes the forecast rate is constant
  within each native weekly bin**. Expected count is the sum of weekly expected rate
  times days overlapping the month; expected rate divides that count by calendar days.
  Weeks crossing month boundaries are split by day support. This is explicitly labelled
  an approximation, not an exact monthly model forecast.
- Yearly sums expected counts over the complete forecast year and divides by 365/366.
  Monthly expected counts sum back to this annual count. Rates remain group-days per
  calendar day; rates are not summed and each scope is aggregated independently.
- Seasonal index uses the scope's annual daily mean; yearly nonzero indices are 1.
  Historical support is retained once, not multiplied by weeks. Native geometry stays
  unchanged and map color scales remain fixed over the selected year's periods.
- Period predictive quantiles, interval coverage, interval width and hurdle outputs
  cannot be recovered from marginal weekly distributions; ranges/hurdle fields are
  null and unsupported metrics are hidden/rejected. No independence assumption or
  sum of interval endpoints is introduced. Plot band toggles are weekly-only.
- Annual observed counts are summed only if every weekly count is known. Monthly
  observed counts remain null: exact calendar-month counts cannot be recovered from
  cross-boundary weekly counts. Projection outcomes remain null.

Validation: 556 frontend tests across 104 files and 200 Python tests pass, including
calendar overlap, annual conservation, leap years, null uncertainty/outcomes, period
API/map agreement, invalid support and monthly/yearly UI navigation. Typecheck and
lint pass. [Retained-source check](seasonal-periods.json) validates 468 summary rows
across six models, three origins and study/default-region scopes, with six map-series
agreement checks. Replay with `scripts/check_seasonal_periods.py --root
../../Modeling/OrcaCast/outputs/seasonal-activity --run comparison-20261117 --receipt
docs/qa/seasonal-periods.json` from this checkout.

Browser checks on the restarted local API covered monthly controls/table, yearly
values, monthly stepping/map refresh, regional selection and a 390px viewport without
horizontal overflow. The 1280×800 monthly timeline fit without internal scrolling.
[Monthly preview](seasonal-monthly-preview.jpg). No model refit, source mutation,
promotion, deployment or dataset copy occurred.


## Monthly/yearly predictive ranges — 2026-11-18

The default run is now `comparison-20261118-periods`. Its producer replays the saved
settings and verifies the original weekly predictions before computing 15,912 monthly
and yearly rows. The original run remains selectable and unchanged. See the canonical
[producer method](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/period-uncertainty.md).

The optional catalog `period_intervals` contract names the hash-bound
`period-predictions.parquet` (`orcacast.seasonal_periods.v1`). The reader checks identity,
calendar support, expected means against weekly summaries, count/rate endpoint agreement,
finite numerical mass error and annual outcome conservation. Missing companions keep the
original null-interval fallback; invalid declared companions fail validation.
`evaluation` additionally returns `period_rows` from `period-metrics.csv`.

The producer convolves weekly count distributions, with binomial day allocation for
weeks split across months. It does not add weekly quantile endpoints. Ranges are
conditional on independent weeks, uniform within-week reporting dates and fitted
parameters. They omit parameter uncertainty and temporal dependence. A6 retains its
pooled negative-binomial working distribution. Monthly backtest observations are now
reconstructed from exact archive dates; research-projection outcomes remain null.

Plot bands, annual point/error bars, hover/keyboard tooltips, tables and interval-width
maps consume the supplied ranges. Rates and their intervals retain report-group-days
per calendar day. Model information → Evaluation & provenance shows period coverage.
Backtests **under-cover**: study monthly coverage is 33.3–75.0%, regional monthly
83.2–93.3%, and regional annual 55.2–82.1% across model/origin combinations. Study annual
results have only one outcome per origin. These are explicitly uncalibrated research
ranges, not a validated claim of 90% future coverage.

Validation: 404 OrcaCast tests, 557 frontend tests across 104 files and 201 Explorer
Python tests passed; TypeScript, lint and production build passed. After vectorizing
calendar validation, all 10 seasonal adapter tests and the retained-source check passed
again. The [readback receipt](seasonal-period-intervals.json) checks 468 period rows,
source bounds, and map/series agreement across all six models and three origins.
Browser verification covered monthly model-specific table ranges and keyboard tooltip,
yearly table ranges and visible error bars, and period coverage diagnostics at 1280×800.
[Monthly uncertainty preview](seasonal-period-uncertainty.jpg). Expanded/mobile layouts
were not rechecked in this interval-specific pass. No promotion or deployment occurred.


## Multi-year comparison — 2026-11-18

Forecast Year is now a checkbox picker with Select all years and at least one selection.
The Run setting is removed: the UI automatically prefers the validated period-enabled
comparison containing 2026, then a period-enabled comparison, then the catalog fallback.
The current retained product is `comparison-20261118-window`; prior immutable products
remain available to the read-only API, not as user-facing settings.

Series accepts comma-separated `origin` dates, rejecting unknown or duplicate years.
Map continues to accept one origin, derived from the highlighted period. Selected years
are sorted chronologically across weekly, monthly and yearly views, tables and navigation.
The horizontal axis uses actual dates, preserving omitted-year gaps. Weekly/monthly
paths and bands break at model-year boundaries; yearly comparisons show individual
error bars. Table/view and band settings survive year/granularity changes.

2026 is an **unscored retrospective research projection** fitted using complete
2021–2025 archive years and the already selected projection settings. It is not an
as-of-issued forecast or a full-year performance test. 2026 observations stay null;
no partial year is filled with zeros or added to evaluation scores. These stationary
seasonal methods use the same training for 2026 and 2027, so their forecasts match for
these two non-leap calendars. 2024–2025 retain their original scored backtests.

Validation: 7 focused UI tests, 11 seasonal API tests, TypeScript, lint and build passed.
The real product readback validated all 86,496 weekly and 21,216 period rows and served
424 weekly / 96 monthly / 8 yearly rows for a four-year A0/A5 study comparison, retaining
intervals and null 2026 observations. Browser checks verified all-year selection, annual
plot/table bounds, highlighted 2026 selection and regional monthly comparison.
[Four-year preview](seasonal-multi-year.jpg). Mobile/expanded layouts were not rechecked
for this change. Original products were preserved; no deployment or promotion occurred.


## Seasonal Activity workspace layout (2026-11-18)

The Models tab is labelled **Seasonal Activity**. The existing forecast links still
open it. Forecast Year, Selected model, Reference model and Display metric share the
top panel. On desktop the timeline sits at the lower left, and the map legend and
basemap notices stack at the lower right above attribution. Narrow screens wrap the
settings and stack the map and timeline below them.

Eleven focused frontend tests, lint and production build passed. Browser checks
covered the four-year comparison at 1280px, keyboard access to the forecast-year
picker and panel collapse/restore, and the two-column settings at 390px without
horizontal overflow. [Desktop preview](seasonal-top-settings.jpg).


## Compact seasonal workspace (2026-11-18)

The top bar uses tighter control spacing. The lower-left timeline has a narrower
desktop footprint, a shorter plot and a scrollable compact table. Expand opens
the near-full-screen view and carries the selected Plot or Table tab back on close.

At 1280 × 820 with all four forecast years selected, the settings bar went from
127 px to 101 px tall, and the timeline from about 927 × 432 px to 780 × 354 px.
Browser checks covered plot and table expansion, keyboard tooltip fit at 1280 × 690,
and the 390px layout without horizontal overflow. Seven focused frontend tests,
lint and build passed. [Compact workspace preview](seasonal-compact-workspace.jpg).


## Resizable timeline (2026-11-18)

The desktop timeline starts at its compact height. Dragging the top grip changes
the space for the plot or table while the bottom stays anchored. The height is
limited by the settings panel and viewport. The grip supports Up and Down to resize,
Shift for larger steps, End for maximum height, and Home or double-click to reset.
Expand still opens the separate near-full-screen view. Narrow screens use the
stacked layout and retain Expand.

Browser checks at 1280 × 820 verified that dragging grew the timeline from 308 to
461 px while its bottom stayed at 776 px. Keyboard resizing, reset, table growth,
Expand and the settings clearance at 1280 × 690 were checked. The 390px layout
retained Expand and fit the viewport. Eight focused frontend tests, lint and build
passed. [Resized timeline preview](seasonal-timeline-resize.jpg).


## Timeline width (2026-11-18)

The compact desktop timeline widens from its right grip while its left edge stays
anchored. The limit leaves room for the map legend. The grip appears when there is
room to widen. Left and Right adjust width, Shift takes larger steps, End goes to
the limit, and Home or a double-click resets the width. The height grip and Expand
work with the selected width.

At 1280 × 820, a horizontal drag widened the panel from 780 px to 895 px with its
bottom and height fixed. The maximum was 927 px, leaving a 20 px gap beside the
legend. Browser checks also covered resetting width after changing height,
returning from the expanded Table view, and the narrower 980px and 390px layouts.
Eight focused frontend tests, lint and build passed.
[Widened timeline preview](seasonal-timeline-width.jpg).


## Timeline corner grip (2026-11-18)

Drag the desktop timeline's top-right grip diagonally to adjust width and height
together. The corner grip supports arrow keys, End to reach both limits, and Home
or double-click to reset both dimensions. The independent edge grips and Expand
remain available. The corner grip appears where the layout has room to widen.

At 1280 × 820, one drag took the timeline from 780 × 308 px to 900 × 421 px with its
bottom-left corner fixed. Browser checks covered diagonal shrink, End at both
limits, Expand and Home reset, collapse, and the 390px layout. Eight focused
frontend tests, lint and the production build passed.
[Corner resize preview](seasonal-timeline-corner.jpg).


## Reset timeline size (2026-11-18)

Reset size sits beside Expand in the desktop Plot and Table toolbar. It enables
after resizing and restores both compact dimensions while retaining the active
tab and focus. Expand remains available in the narrow layout.

Browser verification at 1280 × 820 grew both dimensions, switched to Table and
restored the compact 780 × 301 px table panel using Reset size. The Table tab and
focus were retained. Expand and the 390px layout were also checked. Seven focused
frontend tests, lint and the build passed. [Reset size preview](seasonal-reset-size.jpg).


On 2026-11-18, the Seasonal Activity map removed its on-screen zoom buttons and
gave the settings bar equal side margins. Browser verification found no zoom
buttons and confirmed the map canvas, attribution and 20 px desktop margins.


## Timeline footer and corner-only resize (2026-11-18)

The timeline uses one resize grip in its top-right corner. Its time slider sits
below the Plot or Table view alongside Model information on the left. Granularity,
period selection and scope stay above the plot or table.

Browser checks at 1280 × 820 verified the single grip, diagonal drag, Reset size,
slider navigation and Model information dialog. At 390 px the footer fit the
viewport, with the slider after Model information and below the plot. Seven focused
frontend tests, lint and production build passed. [Timeline footer preview](seasonal-timeline-footer.jpg).


## Timeline period markers (2026-11-18)

Granularity sits immediately left of the time slider and the valid period selector
with its previous/next arrows sits to the right. Model information remains at the
left end of the footer. The slider marks each selectable period and announces the
selected date or period label. The footer wraps when space is tight.

Desktop browser checks at 1280 × 820 verified 53 dots for one weekly forecast
year, 12 for its months and four when comparing 2024–2027 by year. Clicking a
weekly dot and using the yearly slider keyboard controls updated the valid period
selector. At 390 px the footer fit the viewport with 212 weekly dots across the
selected four-year window. Seven focused frontend tests, lint and build passed.
[Period dots preview](seasonal-period-dots.jpg).


## Slider period previews (2026-11-18)

Hovering along the slider previews the nearest period dot. The tooltip uses the
same date or period label as the selector. Pointer movement only previews the
period, and the slider keeps its selected value and accessible value text. Escape
and pointer exit dismiss the tooltip.

Browser checks at 1280 × 820 verified a July week preview while January remained
selected, a December tooltip that fit at the end of the rail, and a label on the
single-year slider. Seven focused frontend tests, lint and build passed.
[Slider hover preview](seasonal-period-tooltip.jpg).


## Condensed map legend and timeline (2026-11-18)

The Seasonal Activity map pans at its fixed initial zoom. The legend shows the
metric title, color bar and info button. The info popup carries scale endpoints,
units, region grain and missing-value context. Visible source credits are a slim
line. The separate attribution toggle and MapLibre badge are absent.

The timeline shows the active date above its dot slider. Previous and next arrows
flank the slider in place of the valid-period dropdown. Slider hover and keyboard
navigation remain available.

Browser checks verified the 190 × 45 px main legend, info popup and visible
MapTiler/OpenStreetMap links, and a stable map extent after wheel input. The arrows
and slider advanced the selected week. At 390 px the credits and timeline fit the
viewport. Seven focused frontend tests, lint and build passed.
[Condensed view preview](seasonal-condensed-controls.jpg).


## Forecast Year picker and API compatibility (2026-11-18)

The year picker displays a selection count, checked rows, forecast type labels,
and an All years summary. Done or Escape closes it and restores trigger focus.
Clicking elsewhere dismisses it. At least one year remains selected.

The stale API on port 8001 returned HTTP 404 for a list of origins and ignored
granularity in a single-year request. Its preview on port 5173 was restarted with
the current API. Series requests still use the combined endpoint first. The
specific legacy 404 triggers individual requests when the API accepts only one
origin at a time. Granularity is checked so weekly rows cannot appear as monthly
or yearly forecasts. The map still requests one origin for its selected date.

Verified 212 weekly stops and four yearly rows for both study and regional scopes
on the refreshed preview. At 390 px the dropdown fit the viewport, and Escape
restored focus. Nine focused frontend tests, 11 seasonal API tests, lint and build
passed. [Year picker preview](seasonal-year-picker.jpg).


## Default forecast window (2026-11-18)

Seasonal Activity opens with all available forecast years selected and starts at
the earliest period. Browser verification on a clean load confirmed all four
checkboxes, 212 weekly stops and January 1, 2024 selected. The focused frontend
suite, lint and production build passed.

For 2026, the frozen report Parquet date maximum is November 6, 2026. The
four-year product has null observed counts on all 21,624 weekly and 5,304 period
rows for that projection. The archived reports are partial-year input coverage,
and the retained projection excludes outcomes. The plot uses the saved outcome
fields, so it has no 2026 observed-rate trace.


## Keep archive observations visible (2026-11-18)

Show uncertainty bands controls only the bands and annual error bars. The
observed archive line, markers, legend and scale support stay visible wherever
matched observations exist. Tooltips and tables still report predictive ranges.

Browser checks on the four-year view verified the weekly archive line and both
annual observed markers with bands off, including in Expand. Nine focused
frontend tests, lint and the production build passed.


## 2026 archive overlay (2026-11-18)

Explorer prefers the new retained archive companion. The series API merges the
validated archive counts, dates and day support into independent display fields.
Forecast values, intervals and evaluation remain bound to the original model
results. See the [producer contract](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/forecast-product.md#partial-archive-overlay-2026-11-18).

Readback and browser checks confirmed 45 observed weekly rows followed by eight
blank weeks and 11 monthly rows followed by blank December. The study-wide
final week contains 27 report-group-days in two calendar days (13.5/day).
November contains 85 group-days in six days. The 2026 yearly observation is
3,446 group-days over 310 days. The selected regional view has its own count.
Partial rows show the cutoff and day count. The annual plot draws a separate
year-to-date marker. Ten focused frontend tests, 12 seasonal API tests, lint
and build passed. [Archive cutoff preview](seasonal-2026-archive.jpg).

## Matched 2026 forecasts and model picker (2026-11-18)

Explorer prefers `comparison-20261118-matched`. The read-only series and map
use the retained interval estimates for November 1–6 and January 1–November 6,
and the 2026 monthly slider ends at November. Weekly forecasts remain on
their native bins. The archive is a display field and the 2026 projection
remains unscored. See the
[producer contract](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/forecast-product.md#forecasts-on-the-same-archive-dates-2026-11-18).

The Models picker supports one to six checked models. The chart, hover
details, table and development comparisons follow the checked set. The
`models` series parameter takes comma-separated catalog IDs. The map uses the
first checked model, with the difference available for exactly two models.
Distinct colors, dash patterns and full model labels identify plot series.

The browser check selected all six models, inspected annual forecast ranges
against the 310-day observed rate, and opened the November table on the
study-wide and selected-region curves. November used 6 matched days and
December 2026 was absent. Study-wide archive counts were 3,446 for the 310-day
window and 85 for the 6-day window. Direct product readback covered both scopes,
all six models, three granularities and the regional map slice. OrcaCast passed
406 tests and its CLI smoke check. Explorer passed 13 seasonal API tests, 11
focused frontend tests, lint and build.

## Plot legend and full-width timeline (2026-11-18)

Selecting a model in the plot legend updates the map and highlights that entry.
The same checked series and their plot settings stay in view. Selecting an
entry while the map shows a model difference returns to that single model.
The map defaults to the first checked model when its current model is removed.

The footer places the study-wide and selected-region toggle before Model
information. The Region selector appears when Selected region is active.
The desktop timeline opens at compact height and fills the available width to
the map legend. The top-right grip can narrow the panel or increase its height.
Reset size restores the full default width and compact height. The standalone
2026 status text was removed. Cutoff dates remain available in forecast
details and on the matched plot points and table rows.

Local browser checks covered six plotted models, single-model map selection
from the embedded and expanded plots, and the tooltip at desktop and 390 px
viewport widths. At 1,280 px the timeline stopped 20 px from the map legend.
Keyboard resizing changed both dimensions, and Reset size restored them.
All 563 frontend tests passed, along with lint and the production build.

## Timeline forecast settings (2026-11-18)

The gear beside Plot and Table opens Forecast Year, Models, Display metric
and Map model difference. The top bar retains the view title and Refresh
data. The settings panel opens above the embedded timeline when space
allows. Expanded charts use the available side of the toolbar. The same
settings and current view stay in place while forecast data reloads.

The browser check covered the year and model pickers, model difference,
metric updates, and the Forecast Year help. It verified the popup in
Plot, Table and the expanded chart, and confirmed the model list fit a
390 px viewport. Escape dismissed the nested model list first, then
closed the settings and returned focus to the gear.
All 564 frontend tests, lint and the production build passed.

The **Show uncertainty bands** toggle also lives in Forecast settings and can
be changed from Plot or Table. It is available when the expected reporting
rate has predictive ranges. Browser verification showed the bands disappear
and return with the toggle while the archive curve remains visible.

## Refresh without a top bar (2026-11-18)

**Refresh data** is in Forecast settings. The map starts at the top of the
workspace, and loading, empty catalogs and errors use a compact notice.
An empty catalog offers Refresh data, and failed requests offer Retry. When
a catalog loads some runs and reports other runs as unavailable, Forecast
settings shows those details. The browser check confirmed that refreshing from
Table preserves the selected week, display tab and open settings. It also
verified the menu at 390 px and the timeline's 16 px top clearance at its
maximum desktop height.
All 564 frontend tests, lint and the production build passed.

## Granularity in Forecast settings (2026-11-18)

Forecast settings now contains the Weekly, Monthly and Yearly selector. The
timeline footer gives the slider the space beside the scope and Model
information controls. At narrow widths the slider spans its own row.
Browser checks changed granularity with settings open and stepped the weekly
slider with the keyboard at a 390 px viewport.

The page review covered the default four-year weekly plot, the settings
panel and the narrow layout. The weekly dots merge visually at both widths
and the slider has no year labels. The active granularity is visible in
settings. The weekly plot shows the archive line end without a labeled
cutoff. These observations support adding year landmarks and date jumps,
a compact current-view summary, and clearer archive and projection markers.

All 564 frontend tests passed. Lint and the production build passed.

## Year markers and date navigation (2026-11-18)

The timeline keeps its period dots and hover labels. Labeled year markers
jump to the first available period of each selected forecast year. The
date dialog maps a calendar date to the displayed week, month or year.
Dates outside selected years or beyond the matched 2026 cutoff in monthly
and yearly views are unavailable.

Clicking or tapping the plot selects the nearest period on the horizontal axis.
Hover and arrow keys preview values. Enter commits the preview and updates
the same slider and map selection. Safari verified the year jump, native date
entry, plot selection and tooltip. The live map API returned the corresponding
regional slices. Automated checks cover the November 6 cutoff and the plot
and date selection paths.

All 564 frontend tests, lint and the production build passed.

## Archive endpoint and forecast types (2026-11-18)

The plot labels the observed archive endpoint with the inclusive cutoff
from the run catalog. The annotation connects to the plotted aggregate
for that date. Forecast years are labeled by the catalog's forecast type.
The projection shading follows the displayed periods and leaves omitted
periods clear. This keeps the annotations inside the plot.

Focused frontend checks verified the endpoint against the weekly marker,
the yearly archive marker, the accessible chart description and projection
shading when 2026 is excluded. Live visual inspection was unavailable
because the browser preview could not be opened.

The final focused frontend checks, lint and build passed. Retained output
readback identified one cutoff endpoint per granularity in both scopes.

## Compact cutoff label review (2026-11-18)

Chrome showed the cutoff text overlapping part of the dotted archive curve
at a 390 px emulated viewport. The cutoff now gets a 14 px row inside the
plot above the grid, and a dotted guide draws behind the curves to connect
the label with the same observed endpoint. The compact SVG grows by the
height of the row when the cutoff is visible to keep the space for curves.

The default weekly comparison was checked in the compact desktop plot and
at emulated widths of 390 px and 320 px. The date and forecast group labels
were clear of the data strokes in all three views. The projection tint
remained visible with predictive bands enabled. The regression check places
the cutoff label above the highest grid line and keeps the guide anchored
to the endpoint.

## Compact region picker (2026-11-18)

The region dropdown is now the chevron on the active Selected region
control in the timeline footer. Study-wide hides the dropdown and
reserves the same scope control width so the footer keeps its layout.
Map selection and the native dropdown both update the regional curve.

Chrome showed the compact plot at the same height when switching between
study-wide and regional scope, including at a 320 px emulated viewport.
The desktop chevron opened the native region list. Frontend checks cover
choosing a different region through the footer and picker visibility in
study-wide mode.

## Seasonal map color controls (2026-11-18)

The compact map legend opens palette and scaling controls. The default
limits are fixed per forecast year, model and metric. Period min–max and
quantiles use available native H3 R4 values for the selected period. Quantile
classes keep ties together. Log scaling uses log(1 + magnitude) and preserves
sign and zero. Custom limits use the metric's original units and clamp only
the display colors. Difference maps center diverging palettes on zero and
use shared magnitude thresholds for both signs. Missing regions stay gray.

In desktop Chrome, choosing Viridis and period quantiles updated the map
fills and legend together. Custom limits accepted a new maximum. The
popup opened inside a 390 × 615 px emulated viewport, where the additional
custom controls are in the scrollable panel. Scale tests cover fixed and
period ranges, custom clamping, quantile ties, missing values and signed log
scaling. All 568 frontend tests, lint and the production build passed.

## Seasonal map wheel zoom (2026-11-18)

The Seasonal Activity map responds to the scroll wheel, using the same
zoom limits as the Features map (4–13). The initial zoom is 6.3.
Desktop Chrome verified zooming in and out over the map and scrolling
over the forecast table and legend without changing the map zoom.
Ten focused frontend tests, lint and the production build passed.

## Reset map view (2026-11-18)

**Reset map view** in the map legend restores the camera used when the
Seasonal Activity map opens. In desktop Chrome, the button restored the
starting center and zoom after panning and zooming, and retained the
selected week and Viridis palette. Ten focused frontend tests, lint and
the production build passed.

## Regional map hover tooltip (2026-11-18)

The Seasonal Activity map tooltip shows the region label, selected period,
displayed model or model difference, and the map's metric value and units.
The current forecast geometry supplies native H3 R4 IDs as region labels.
The tooltip uses the source value before applying the display scale. Missing
values read **Unavailable**, and small nonzero values retain their sign
and magnitude in scientific notation.

Desktop Chrome verified a weekly A0 value, a monthly A5 value and a signed
yearly A0 − A5 difference. Moving off the colored regions cleared the tooltip.
The map regression test covers named and ID-only cells, zero and unavailable
values, and clearing the old value when a period or model changes. All 15
focused frontend tests, lint and the production build passed.

## Map model selection and weighted average (2026-11-18)

**Map model** offers the checked models, their weighted average, or a
first-minus-second difference when exactly two models are checked. The blend
uses nonnegative relative weights, normalized to sum to one. Zero-weight models
are excluded and a missing contributing value leaves the result unavailable.
The forecast-year color range comes from the blended regional values for that
origin and granularity. The weighted map supports expected reporting rate,
relative seasonal index and positive-week probability where compatible. The
average of relative indices retains each model's original annual reference.
The blend provides point values and preserves native temporal support.

Desktop Chrome verified changing the default equal weights to 1:3, the resulting
25%/75% tooltip and regional value, and switching back to a single model from the
plot legend. Retained-run readback matched the 25%/75% formula for 67 regions per
selected weekly, monthly and yearly period in 2026. November and the 2026 yearly
period retained November 7 as the exclusive end. All 570 frontend tests, 15
seasonal API tests, lint and the production build passed.

## Weighted average in the plot and table (2026-11-18)

**Show weighted average** displays a purple point-forecast line and a table
column for compatible metrics. Selecting **Weighted average** under **Map model**
also enables the comparison. The line and column use the applied weights for
the checked models and the active scope and granularity. They require a
forecast from every positive-weight model on the same region and date
window. The chart tooltip lists the applied weights. Predictive ranges are
shown for the individual models and the observed archive remains its own series.

Desktop Chrome verified the purple line and a weekly weighted rate of 4.333
with the 25% A0 and 75% A5 configuration. The 2026 study-wide annual table
showed the weighted 9.823 and observed 11.116 report-group-days per calendar
day through November 6. The regional table also exposed the weighted and
observed columns. Regression checks cover changing weights, switching map
models while the comparison is visible, and mismatched period support.
All 570 frontend tests, lint and the production build passed.

## Weighted forecast predictive ranges (2026-11-18)

For expected reporting rate, the weighted series takes the 5th and 95th percentiles
of a linear pool of the model count distributions. The applied weights determine
each component's probability in the mixture for the entire period. The saved
weekly NB2 and hurdle-NB2 parameters are hash-bound to the selected run. The
adapter validates native forecast keys, hurdle probabilities and expected counts
before using them. [Combining Predictive Distributions](https://arxiv.org/abs/1106.1638).

Monthly and yearly ranges convolve the count distributions across weeks within
each model first. The calculation uses each week's fraction of included days
and the same assumptions as the saved period forecasts, including independent
weeks, uniform day allocation and fixed fitted parameters. The monthly and yearly
2026 comparisons preserve the exact forecast periods through November 6. Count
quantiles are divided by the selected period's calendar days. Unavailable
companions and numerically unresolved endpoints leave range values unavailable.
The resulting ranges are model-conditional. Ensemble coverage is unmeasured.
[OrcaCast period uncertainty](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/period-uncertainty.md).

The plot shows the weighted band for weekly and monthly periods and separate
purple interval bars for yearly points. The tooltip and table show numeric
bounds independently of plot shading. Desktop Chrome verified a weekly range
of 0.143–6.429 in both the tooltip and table and a November 2026 range of
3–28.833 for its six-day window. With the same 25% A0 and 75% A5 weights, the
2026 study-wide yearly range is 7.806–12.045 through November 6. The annual
display was checked with the component test and retained data after the
Chrome control timed out.

All six positive-weight models returned all 212 weeks, 47 months and four years
for both the study area and the default H3 R4 region. Giving each model 100% of
the weight in turn reproduced 3,156 stored model/scope/period intervals exactly.
All 572 frontend tests passed on the documented single-worker run after a
Seascape test timed out in the parallel run. All 17 seasonal API tests, lint
and the production build passed.

## Seasonal Activity layout updates (2026-11-18)

On narrow screens, **Map** and **Comparison** switch between the map and the
forecast controls. Tapping a region brings its comparison forward. The
comparison's **Table** stacks the selected period's point forecasts, predictive
ranges and observed archive rate. **All periods** opens the scrollable table.
The table keeps its units outside the scroll area and uses opaque sticky
column headers. On desktop, the collapse button has its own place beside
**Expand**. Monthly and yearly methods are available in a disclosure below
the toolbar.

The settings use **Models to compare** and **Model shown on map**. The legend
shows the active model or blend, date, metric, and the scale endpoints. For
differences, the legend also marks zero.

Chrome checks covered the desktop toolbar and legend, then the map switch
and table at an emulated 390 × 615 viewport. The November 2026 comparison
showed the individual and weighted forecasts, their 90% ranges, and the
observed archive rate for the same six days through November 6. **All
periods** exposed the full table. Component checks cover collapse focus,
model labels, map scale limits, and the selected-period table.
All 572 frontend tests, lint, type checking, and the production build passed.

## Map-linked uncertainty emphasis (2026-11-18)

With uncertainty enabled, the weekly and monthly charts shade the central
90% predictive range for the single model or weighted forecast shown on the map.
The same selection emphasizes its yearly error bars. Every checked forecast
and the available observed archive stay visible. Difference maps show muted
forecast ranges for the comparison. Y-axis limits follow the visible values
and bounds. Tooltips and tables retain every available numeric range,
including when plot shading is disabled.

Desktop Chrome verified the compact weekly plot with all six models and
their weighted average. Switching the map from the hurdle model to the
weighted average changed the highlighted band from orange to purple while
the forecast lines and observations stayed visible. Component tests cover
weekly and monthly band selection, yearly error bars, and range readouts.
All 572 frontend tests, lint, and the production build passed.

## Ranked model scores and diagnostics (2026-11-18)

**Model scores** compares all retained candidates on the selected scope and
backtest year. All backtests gives each year equal weight and requires a
score for every included year before pooling a model metric. Weekly regional
scores retain the producer's equal-region weighting. Monthly and yearly
scores use saved period count MAE and 90% interval coverage. Weekly scores
include mean predictive loss, count MAE, coverage, interval width, and the
positive-week Brier score where available. Ranking defaults to weekly
predictive loss. Coverage ranks by distance to 90%. Arrows compare each
metric against its scored cohort median, with stroke weight scaled to the
largest absolute gap in that metric. Missing scores and a metric with a
single scored model have no comparison arrow. Hover, focus or tap table
headings and model names for definitions. Plot checkboxes affect the
main comparison. Provenance and accessible regional values remain in
disclosures below the ranking.

**Diagnostics** requests `GET /api/seasonal-activity/diagnostics?run=<run_id>`
when opened. `loss_rows` aggregates saved negative log scores by model,
scope, backtest origin, and native week start. It includes the mean and
scored case count. `calibration_rows` reports the cumulative randomized
probability integral transform (PIT) at 21 thresholds for each model,
scope, and backtest origin. The calculation integrates the uniform
distribution over `[F(y−1), F(y)]` analytically. It uses observed backtest
counts and the manifest-bound NB2 or hurdle NB2 parameters, weights regions
equally, and averages selected backtest years equally in the chart. The
diagonal describes perfect calibration. A run without the distribution
companion can still supply loss curves. Archive-matched projection values
and unscored 2026 and 2027 projections are excluded. The weighted forecast
has no retained backtest scores.

For `comparison-20261118-matched`, all 1,272 weekly loss points reproduced
the 24 saved model/scope/year mean losses within 10⁻¹². The API returned
504 calibration coordinates. A3 led study-wide overall and in each of
2024 and 2025. A5 led across regions for those same comparisons. Overall
mean predictive loss was 5.847 for A3 study-wide and 0.808 for A5 across
regions. These scores describe the saved development backtests.

Desktop Chrome verified the opening ranking, metric help, the 2024 filter,
and both diagnostics figures. All 573 frontend tests, 18 seasonal API
tests, 14 local data API tests, lint and the production build passed.

## Model score footer and diagnostics recovery (2026-11-18)

The arrow key appears immediately below the score table. Both evaluation
tabs inherit the timeline's scope and show its label. The Rank tooltip
provides development-backtest context and the run ID.

The default API process on port 8001 predated the diagnostics route.
The previews on ports 5173 and 5174 returned 404 for that request while
the current API returned the saved diagnostics. The default API and
preview were restarted. Both original preview ports returned HTTP 200
with 1,272 loss points and 504 calibration points for the retained run.
Desktop Chrome opened both plots on the default preview and confirmed
the new score footer. The frontend now explains the older API response
and offers a retry. A regression test verifies recovery from that 404.
All 17 focused frontend tests, lint and the production build passed.

## Compact model evaluation and diagnostic readouts (2026-11-18)

The evaluation dialog places **Model scores**, **Diagnostics**, the scope
label and the close button in one header. Its accessible name is Model
information. The score table begins at its column headings and takes up
the available dialog width.

Moving the pointer or tapping a diagnostics plot selects the nearest
displayed week or calibration threshold. A guide line marks the selection,
and the readout lists each model's mean predictive loss or observed
cumulative share. Focus either plot and use the arrow keys to inspect
the same values. Missing values are shown as unavailable.

Desktop Chrome verified the compact score table, weekly and calibration
readouts from pointer selection, and arrow-key navigation. The component
check covers mouse hover, pointer leave and Escape.
All 573 frontend tests, lint and the production build passed.

## Expandable diagnostic plots (2026-11-18)

Each diagnostic plot can expand within the evaluation dialog. The chosen
test period, model legend, and point readouts remain available. **Restore**
returns to the two-plot view. Escape from the expanded plot first dismisses
any open readout, then restores the layout and returns focus to **Expand**.

Desktop Chrome verified expansion and restoration for both plots. The loss
plot's axes fit in the expanded viewport, and the calibration readout worked
with the arrow keys. All 17 focused frontend tests, lint and the production
build passed.

## Ecotype forecasts (2026-11-18)

**Forecast settings → Ecotype** selects All reports, Southern Resident, or
Bigg’s (transient). All reports uses the existing v1 product. Each known
channel uses a separate v2 run with a catalog and forecast rows that agree
on channel. The same run supplies the curve, map, archive, scores, and
diagnostics. Weighted comparisons combine models within the selected
channel. The active ecotype appears on the curve, map legend, and scores.

Readback checked four years, six models, three granularities and 67 native
R4 regions for all three channels. Each had 24 weekly score summaries
and 504 calibration coordinates. Monthly and yearly 2026 comparisons
matched the archive cutoff through November 6. Known-channel study totals
were independently reproduced from original preprocessing labels and
group-day keys. Chrome verified the default choice, both ecotype switches,
and Bigg’s scores and diagnostics. All 574 frontend tests, 19 seasonal
API tests, lint, and the production build passed. OrcaCast passed 407
tests and verified both completed product manifests.

## Visible ecotype control and diagnostic sizing (2026-11-18)

The Ecotype selector sits at the upper left of the Seasonal Activity map.
At narrow widths it stays above the Map and Comparison controls. Diagnostic
chart sizing now applies only to the plot SVGs, and Expand and Restore use
14-pixel icons.

Desktop Chrome confirmed the Ecotype switch updates the map and diagnostics.
Both charts expanded and restored using their own buttons. Chrome’s
390-pixel-wide mobile emulation confirmed the selector stays available in
both Map and Comparison and retains the current ecotype.
All 574 frontend tests, lint, and the production build passed.

## Seasonal plot tooltip clipping (2026-11-18)

The forecast tooltip now uses the browser’s top layer so it can extend
beyond the scrollable timeline. Placement uses the measured tooltip size
and flips horizontally when there is less room on the right.

Desktop Chrome confirmed the full date, two model forecasts and 90% ranges,
and observed rate are visible in the compact Southern Resident plot. A click
near the right edge selected its week on the map. Keyboard preview also
worked in the expanded plot. All 574 frontend tests, lint, and build passed.

## Full 2026 forecast calendar (2026-11-18)

Contiguous forecast periods now share a line and uncertainty band across
calendar-year boundaries. Missing or deselected periods break the line.
Monthly and yearly views default to **Full calendar** under **2026 forecast
window**. **Match observed dates** switches the plot, table, map and weighted
intervals to the original archive-matched periods. The observed line still
ends November 6, and the full-window tooltip and table label observations
that cover only part of a month or year.

Desktop Chrome showed 48 months, continuous forecast lines and bands,
and December 2026 on the map. Retained-product readback checked 624 monthly
and yearly summaries per channel, both window modes, the December map's
67 regions, and matching individual and weighted uncertainty support for
all reports, Southern Resident and Bigg’s. All 575 frontend tests, 19
seasonal API tests, lint, and the production build passed.

## Same-date comparisons on the full calendar (2026-11-18)

In **Full calendar**, the expected reporting rate tooltip groups matched
forecasts and the observed rate through November 6. The table adds the
matched forecast beneath each full-calendar value. November compares six
days and the 2026 annual view compares 310 days. Forecast intervals retain
their respective window and the weighted comparison uses the selected model
weights with the archive-window predictive mixture.

Desktop Chrome verified the November tooltip and table, and the 2026 yearly
table, against the running retained-product API. Frontend checks cover the
separate full and matched weighted forecasts and ranges in the tooltip and
both table layouts. All 575 frontend tests, lint, and production build passed.

## Research backtest comparison

The November 19, 2026 Explorer reads an optional `orcacast.seasonal_research.v3`
companion for the three archive-matched runs. It compares the existing models and
five research candidates on the common 2024–2025 backtests and the 2026–2027 projections.
The reader also accepts the earlier weekly-grid companions. The companion records
the parent run's manifest digest and the channel Parquet checksum. The API checks
that each candidate matches the base run's model-independent periods, observed
counts and H3 support. The scope and granularity roster is part of the catalog.

The two activity tabs expose the full 11-model catalog for each archive-matched
reporting channel. **Forecast settings → Models to compare** shows the roster for
the current scope. The picker shows the selected and available counts when
expanded and scrolls within the settings panel.
Each option shows **Study-wide**, **Grid**, or **Study-wide + grid** before
selection, including the original models. Where older research outputs only
cover some years or provide weekly grid predictions, the option shows those
limits. Screen readers receive the scope and limits with the checkbox.

| Model | Study-wide | Grid |
| --- | --- | --- |
| Recent-year A3 | Week, month, year | Week, month, year |
| Cell-only seasonal smoother | | Week, month, year |
| A7 shared grid seasonal shapes | | Week, month, year |
| A8 shifting seasonal timing | Week, month, year | |
| A9 seasonal dispersion | Week, month, year | |

The projection fits use the 2021–2025 archive. The 2026–2027 expected count curves and
predictive ranges repeat because both years use the same training and non-leap calendar phase.
The map lists checked models
with regional forecasts for the highlighted week and granularity. Model Information
counts compatible forecasts in the selected scope and period. The research candidates
supply weekly loss curves while the original models supply distribution calibration.
Weighted forecasts can include recent-year A3, cell-only and A7–A9 wherever their
distributions apply. The study-wide plot uses study-wide models, and the
grid plot and table use regional models. Each view scales the applicable weights to sum to one.
The 90% range takes the 5th and 95th percentiles of the weighted mixture of
complete-period count distributions. A8's timing-shift component applies across
the entire period before mixing with the other models. The API uses the same
calculation for the November 6 matched dates.
Study-wide A8 ranges mix timing shifts that apply to the entire year. The three
research grid models use the same period method as the original grid models.
For each hex cell, convolve its weekly count distributions conditional on the
fitted parameters. At month boundaries, allocate weekly counts in proportion
to the number of calendar days in the period. The hurdle models retain their
weekly zero-count probabilities in the convolution. The 2026
monthly and yearly tooltips and grid forecast table include forecasts through November 6 alongside
the observed archive rates for matching dates. Model scores use 2024–2025 outcomes.

Validation used the retained all-report, Southern Resident and Bigg’s products
through FastAPI. The checks exercised mixed-year responses at all study-wide granularities,
67-cell monthly and yearly maps for all four years, model scores and November 6
archive matching. Readback confirmed that map interval widths match the selected-cell
series ranges. Page regression tests check period availability, legend map selection,
and ranges in the selected-period table for the new grid forecasts. Weighted QA
checked mixed original and research models and the single-positive-weight case at
both scopes, across all years and granularities. The selected research model's
range was reproduced exactly when its weight was 100%. A synthetic two-week
check verifies that the A8 timing scenario persists across weeks.

[OrcaCast export and artifact contract](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/forecast-product.md#research-comparison-companion)

## Weighted model scores and diagnostics

Model Information shows the current weighted forecast in the ranked table and on both
weekly diagnostic plots. The row shows the weights normalized for the scope and
granularity in the dialog. Regional evaluation weights all 67 cells equally.
Overall scores and calibration curves weight the 2024 and 2025 backtests equally.
The Plot checkbox controls the weighted line on the Seasonal Activity timeline.

`GET /api/seasonal-activity/blend-evaluation` accepts `run`, `blend`, `scope` and
`granularity`. Weekly scores evaluate the weighted count distribution on each
observed case. Predictive loss uses the log of the pooled probability of the observed
count. Calibration integrates the randomized PIT interval from the pooled CDF.
Weekly MAE uses the weighted expected count and Brier score uses pooled positive-week
probability. Monthly and annual MAE and coverage use the same period distributions
and exact calendar support as the weighted forecast ranges. Research individual model
calibration uses their validated native distributions, including the A8 timing mixture.

Fixture checks cover a nonuniform selection in the score row and both diagnostic
tooltips, and an analytic two-component predictive score. Retained-product checks
covered both scopes and all three channels, the monthly and annual score inventories,
and agreement with an individual model when its weight is 100%.

## Classical backtests

Checked November 20, 2026. The app reads `experiments/classical-signal-20261120` below the configured seasonal root. Both retained files are verified against the producer manifest. A real-output API check compared the model, year, period length, start date, expected count and observed count on all 8,712 rows and reproduced the three weekly MAE leaders. A localhost Vite proxy check returned 132 score rows and 2,904 forecast periods for Bigg’s. The UI regression covers selecting the tab, equal-year averaging, switching to the separate 2022 sensitivity check and inspecting observed counts. Visual browser inspection was unavailable.

The Explorer task reuses the repository's configured build destination. Source products remain at the OrcaCast run above with checksums in its manifest. Task-owned temporary test logs are `/private/tmp/classical-explorer-python.log`, `/private/tmp/classical-explorer-focused.log`, `/private/tmp/classical-explorer-vitest.log` and `/private/tmp/classical-explorer-vitest-final.log` (under 1 MB combined, retained for debugging). The local development preview uses port 5173.

## Classical models in the forecast picker

On November 20, 2026 the normal study-wide catalog and series APIs gained ten classical models per matched run. Weekly, monthly and yearly point curves work with the native year selector, visible model checkboxes, seasonal index and archive-window controls. Each model has a persistent line style. The scored years contribute count MAE and peak diagnostics. Point-only models have no predictive bands or distribution weights.

Verified each channel against its bound forecast Parquet for both window modes, all four displayed years and all three granularities. The comparison requested every classical model alongside A8. The UI test selects and deselects Prophet using Forecast settings and checks the forecast paths. The frontend reuses its standard build destination. [Producer methods and retained outputs](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/classical-signal-backtest.md).

## Model picker sorting and empty selection

On November 20, 2026, Forecast settings gained a model-only **Deselect all** action and a sort control. Clearing selection keeps the picker available. Sorts apply to every available model at the current scope. Count RMSE is the square root of mean squared differences between expected and observed report-group-day counts within each retrospective origin and scope at the requested granularity. For the grid, cases are cell-periods. The picker and Model scores use an arithmetic mean of the available per-origin scores only when all requested backtest origins have a score. The picker uses all available development origins when only projections are selected, and labels the scoring years. Predictive loss requires a weekly predictive distribution. The UI regression covers clearing, reselecting and reordering with unavailable scores. No additional model fitting is involved.

## Common weekly scores and monthly share ranking

Verified November 20, 2026 through the live Explorer proxy. Every one of the 20 study-wide models in each reporting channel had finite predictive loss, count MAE, RMSE, 90% coverage and width, positive-week Brier and monthly share MAE on both 2024 and 2025. All 66 classical model-year-channel weekly loss averages matched an independent calculation from the retained predictions and past-only dispersion parameters. The scored classical companion is preferred when installed. Older classical products retain their original capabilities.

Both Forecast settings and Model scores offer monthly share MAE for the study area. Divide each monthly total by its own series' annual total, take twelve absolute forecast versus archive differences and average in percentage points. Selected backtest years receive equal weight. A missing month or zero annual denominator leaves the shape score unavailable. [Model methods and experiment](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/classical-signal-backtest.md#scored-classical-forecasts-and-prophet-shape-experiment).

## Rolling forecasts

In Models → Forecasts → Seasonal Activity, select the study-wide Rolling forecasts tab. The channel, lead and holdout year determine the comparison. The current table gives the issue date, archive cutoff and target dates. The holdout table orders weekly count errors by MAE. The read-only endpoint `/api/seasonal-activity/rolling?channel=all_reports` uses the retained walk-forward evaluation and the latest completed dated issue, verifying output digests. No fitting occurs during page loads.

The rolling view ranks the selected year and lead by MAE, RMSE or absolute bias. Each ranked row toggles its forecast on the target-week timeline. The archive is independently selectable. Latest-issue points are separate from the historical lines, and the chart supports pointer and keyboard readings.

## Reading the study-wide comparisons

Time series offers Plot and Table views and a shortcut to compare recent-year A3, Prophet and the four-week trailing average. Model scores shows the leading five available models for the active ranking metric alongside the full table. Coverage ranks by absolute distance from 90%. Diagnostics exposes weekly loss and calibration values for a selected model, using the same filtered points as the charts. Classical backtests compares the selected January model with observations on a chart and in a period table. Rolling forecasts includes a weekly count and signed-error table for the checked models, year and lead. Signed error is forecast minus observed. Future target weeks have no measured error.

## Study-wide task tabs

Forecasts opens on the latest retained backtest year with the reference, piecewise Prophet and four-week average. Uncertainty bands can be enabled under More settings. Model comparison starts with count MAE and ranks eligible January models independently of which curves are checked. View selected forecasts carries the model selection and period into the chart. Extended classical backtests retains its five-year fits, development years and 2022 sensitivity check. Updated weekly has separate holdout rankings and historical/latest chart and table views. Lead and year persist between these views. Diagnostics starts with peak timing and offers single-model weekly loss and calibration checks when the requisite distributions are available.

Local Chromium checks on 2026-11-20 verified the 2025 three-model landing view, all 27 January ranking rows, a two-model ranking-to-table comparison, individual diagnostic checks and the extended 2022 classical table. Week-four rolling forecasts retained the 2025 evaluation year across tabs and displayed the December 11–17 target for the November 20 issue in all three ecotypes. The three task tabs fit a 390-pixel viewport without document-level horizontal overflow.

## Forecasts against actual reports

The opening chart uses the matched rolling-origin archive. The solid line shows observed report-group-days per target week, the dashed line is the existing five-year January Prophet fit, and the dotted line defaults to one-week-ahead rolling Prophet. The year defaults to the latest scored year. Each pair must share both target dates and its observed count. Gaps break the line. Comparison settings also offers the four-week mean and leads of two and four weeks. Future forecasts remain under Explore other models and future forecasts.

The performance shortcut retains the chart year and lead for the rolling vs January scorecard. The main Performance tab offers the sortable January model table, matched rolling scorecard and extended classical comparison. Diagnostics uses the same paired weeks for signed forecast errors (forecast minus actual) and separately presents the catalog model probability and seasonal peak diagnostics.

The opening Forecasts vs actuals view exposes **More settings** beside **Ecotype**. Rolling model and forecast lead apply directly to the opening plot. **Open full model settings** opens the catalog chart and keeps the settings panel available for model selection, granularity, uncertainty bands and blends.

## Unified timeline and performance table

The default study-wide timeline renders all 27 catalog models plus rolling Prophet, the rolling four-week mean and the expanding-history January Prophet. The existing five-year January Prophet is already in the catalog. Model selection affects the timeline. Performance uses all study-wide models, column sorting and peer-median arrows, inheriting ecotype, granularity and years. The footer identifies the available score periods for each evaluation. Early classical years use retained period counts. Rolling month/year counts require complete daily coverage. No observation or metric is inferred for an unsupported period.

### Diagnostic plot navigation

The study-wide Diagnostics tab shows one check at a time. Forecast type and the checkbox model picker apply across all four checks. Each forecast type keeps its own selection while switching checks or types. January models use retained weekly catalog rows, early classical backtests or the January expanding-history replay. Weekly errors use forecast and archived counts for the same period. Rolling models share the selected forecast lead. Their Peak timing check compares the largest counts among matched target weeks, including ties and partial-year holdouts. January peak diagnostics use the saved smoothed complete-year calculation. Predictive loss and calibration need saved count distributions. Missing diagnostics are identified for the selected models.

### January calibration coverage

The diagnostics endpoint reads the optional OrcaCast January calibration companion alongside its existing native and research distributions. The companion is bound to the installed level-ensemble catalog and rolling replay manifest. The study-wide plot and values table use the same 21 cumulative probability thresholds. In 2025 the classical and ensemble curves use 53 scored calendar periods, including the final one-day period. Expanding-history January Prophet uses the 52 complete seven-day targets. [Distribution reconstruction and holdouts](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/level-ensemble-results.md#weekly-january-calibration)

### Returning to a comparison

Switching among Forecasts, Performance and Diagnostics preserves the Performance column and sort direction, and the diagnostic check, forecast type, model selection and chosen year for this visit. Rolling lead applies to forecasts updated during the year. The expanding-history January control always uses the full set of retained fixed-origin target periods. The model picker and Performance use the same eligible replay years when sorting on selected holdouts. If none of the selected years has holdout data, the picker labels the historical backtests used to help choose projection models.

### Fixed 50/50 blend on matched weeks

The optional matched-week companion adds the blend to Forecasts, the rolling Diagnostics picker, and Performance. The timeline displays expected and observed group-days per calendar day on each saved seven-day target. The matched table reports count errors in group-days per week for every model independently of timeline selection. Lead buttons share the rolling lead with Forecasts. Year-specific week counts and target dates identify the common support; multi-year scores average the available annual metrics equally. The ordinary Model scores view retains its existing evaluation cohorts. The fixed ensemble has weekly retrospective point estimates only.

## Forecast timeline entry

As of November 24, 2026 the Forecasts tab opens on the timeline beneath Ecotype and More settings. The regional summary card and its separate model, lead and date controls were removed from this page. The rolling lead is available in More settings. A local Chromium check verified the plot legend, absence of the card and access to settings through the Models route.

## Region-wide activity outlook

The following November 21 checks describe the former summary card and its source data.

The Forecasts tab links the timeline to a model and period readout for the selected ecotype or all orcas. Counts represent distinct report groups per day across the study region. The readout shows expected group-days, observed group-days and the saved central 90% predictive range in count units. For weekly hurdle forecasts it also shows the probability of any report and the expected count conditional on activity. Point-only rolling forecasts expose expected counts. Missing fields display as unavailable. Partial observations identify their day count. Performance provides available positive-week Brier scores, count error, interval coverage and width. The Diagnostics calibration view checks saved predictive distributions.

On 2026-11-21 a local Chromium check read the A5 probability, expected count, active-week count, range and observation for all three channels. Switching to the rolling mean showed its saved point and observation with unavailable probability and range. The component check also covered an observed zero and period selection.

### Southern Resident weekly outlook

On the Forecasts tab, select Southern Resident and Weekly. The region-wide outlook defaults to the saved Southern Resident replay when its timeline model is selected and supported. Outlook lead and the rolling lead in settings control the same selection. At one week, full rolling two-part supplies all three metrics. At two and four weeks, January A5 supplies the event probability, rolling two-part supplies the active-week conditional mean, and the fixed seasonal adjustment supplies the unconditional expected count. Each estimate identifies its source. The count timeline and count performance rows use that lead’s unconditional estimate. This replay supplies no predictive range.

On 2026-11-21 an API check matched all four output fields (including observed group-days) against both checked producer artifacts on 408, 400 and 384 target weeks at leads 1, 2 and 4. A Chromium check selected Southern Residents, switched leads on February 5, 2025 and verified each model attribution. These are retrospective target weeks from 2019 through November 4, 2026.

### Bigg’s weekly outlook

Choose Bigg’s (transient) and Weekly in Seasonal Activity. The outlook labels all three one-week estimates as full rolling two-part. At leads two and four it shows rolling two-part probability and conditional magnitude. The expected count, timeline and annual count-error scores use the saved 50/50 blend of January recent-year A3 and the rolling four-week mean. No predictive range is supplied for this combination.

On 2026-11-21 the local API matched probability, conditional count, unconditional count and observed group-days against the saved 2019–2024 and 2025–partial 2026 replays for 408, 400 and 384 target weeks by lead. A Chromium check switched between all three leads on the February 5, 2025 target and verified each source label.

### All-orca weekly outlook

Select the all-reports channel and Weekly. At each lead, rolling two-part supplies the chance of any report and group-days if active. Split recent counts supplies expected group-days one week ahead. At two and four weeks, select both all-orca outlooks to see recent counts and seasonal adjustment side by side for the same target week. Each estimate names its source. The two expected-count forecasts also have separate timeline series and count-performance rows. Predictive ranges are unavailable for these combinations.

On 2026-11-21 the local API matched all four fields, including actuals, to the saved replays on 408 one-week, 400 two-week and 384 four-week targets. Both longer-lead alternatives covered identical weeks. Chromium verified the displayed source labels at all three leads for the week starting February 5, 2025.

The weekly outlook also reads the latest sealed issue for each group. A prospective target is labeled “Issued forecast.” Recent-history gaps can leave individual estimates unavailable. A saved January A5 probability or blend count can still be displayed when another component is missing. [Weekly model selection and scoring](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/rolling-origin.md#selected-regional-outlooks).

### November whole-area recommendations

On November 25, 2026 the local Explorer API reproduced the November 24 issue for all three reporting groups. For each group, 53 weekly bins, 12 months and one year matched the producer counts, boundaries, daily rates, intervals and available weekly probability estimates. The four direct season counts matched their separate December–November targets. Weekly scoring excluded the short year-end bin and recovered the published six-year mean absolute errors from the per-year replay. Annual 90% intervals covered six of six historical Southern Resident years, five of six Bigg’s years and four of six all-orca years. [Issued forecasts and evaluation methods](../../../../Modeling/OrcaCast/notebooks/modeling/models/seasonal-activity/docs/whole-area-outlook.md)

Chrome displayed the gold star beside the all-reports five-model average and the 2027 shortcut selected its curve alone. Expanding the four-season table showed the winter count of 843, the trailing-year method and historical interval coverage of 21 of 24 seasons. The component regression checks the screen-reader description, switching to Southern Residents, the missing year-end range and exclusion from the grid picker. These checks cover internal local rendering of the saved issue. Future target errors remain pending.
