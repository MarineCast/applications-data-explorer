# Ecotype imputation map review

Implemented and checked locally on 2026-11-07. This is a read-only research viewer,
not a forecast product or model promotion.

## Navigation update — 2026-11-18

Models opens Imputation by default, with Imputation and Forecasts folder tabs
along the right edge. Imputation is directly addressable at
`#models?view=imputation`; the tabs link both views. Its map, report semantics and controls are unchanged.
See [Models navigation and forecast layout QA](models-navigation.md).

## Consumer contract

`/api/imputation/catalog` inventories 38 variants in eight explicitly named retained
runs. It reads only `unknown-weights.parquet` (or the rebuilt-viewshed
`unknown-ecotype-weights.parquet`); fold predictions and held-out known cases are
excluded. Repeated hourly baselines in catalog/specialist exports are deduplicated.
Historical odds-multiplier variants are retained for review, not endorsed as calibrated
probabilities. Saved ensemble means are used directly; no new full-data refit occurs.

`/observations` returns immutable source-report identity, native date, observed
ecotype and coordinates from the configured sightings delivery. `/weights` returns
one selected model's exported scores and SHA-256 provenance. Reads are stat-keyed,
checked for changes during reading, and retained in a bounded 12-entry Arrow cache.
Unknown model IDs cannot become paths. Duplicate identities, non-unknown export
labels, invalid probabilities and noncomplementary conditional pairs fail closed.

As of December 3, 2026, `/weights` compares the selected file's SHA-256 and any
recorded byte count with its run manifest. The reader accepts the older
`retained_files` inventory and the rebuilt Viewshed run's `staging-manifest.json`.
An inventory must identify exactly one matching export. An absent entry, duplicate,
invalid record or mismatch returns HTTP 503 before scores reach the browser.
A legacy copy without an output inventory remains readable with
`outputBinding=unrecorded` and a visible warning. A verified output has
`outputBinding=verified`. The sightings input is checked independently.

The browser joins by event_id and only applies weights to currently UNKNOWN reports.
Known SRKW, transient, NRKW and observed mixed labels remain untouched. Missing
weights remain unknown. Older/unverified input snapshots are explicitly identified;
a shared identity does not prove a historical run used the current predictors.
The UI never invents Other probability from a specialist score deficit.

## Display

Solid circles identify observed labels; outlined, lightly filled rings identify
imputed unknowns. Teal is SRKW, orange transient, purple uncertain prediction,
gray unscored unknown, and ochre observed NRKW/mixed. Uncertain means either score
is within the inclusive 0.4–0.6 interval or independent specialists both exceed 0.6
or neither exceeds 0.6. These are display categories, not new assignments or
confidence intervals. Exact scores remain inspectable. Focus modes fade other
categories; the checkbox actually filters to originally unknown reports.

Date endpoints are inclusive native dates. Undated records cannot enter the slider;
invalid/missing coordinates cannot enter the map. Counts refer to reports in the
selected dates/source, not independent encounters or latent whale occurrence.
The initial map centers the Salish Sea; pan/zoom can inspect other source locations.
The basemap uses existing MapTiler configuration and theme, and data remain local.

## Validation and limits

Actual-source readback found 73,105 observations, 73,104 dated reports spanning
2009-01-01 through 2026-11-06, and 9,649 current unknown reports. All 38 variants
read successfully; modern exports have 9,649 rows and older exports 9,641.
Backend tests cover immutable unknown-only export semantics, exact score readback,
invalid probabilities and pairs, path rejection, source-change invalidation, missing
weights and unnormalized specialist scores. UI tests cover category semantics,
source/date filtering, identity join and observed-label preservation in the inspector.
Navigation tests were updated for the live Models page. Existing API tests passed.

Browser review checked real source points, model/source changes, unknown-only and
uncertainty views, both keyboard slider handles, range-dependent counts, and a
clicked TWM report's exact weights and unchanged UNKNOWN label. Native date-field
automation did not commit values reliably; slider keyboard operation was verified.
Mobile CSS is provided but a mobile-device browser was not validated. The dense
all-time view intentionally overlaps reports; narrow the date range or select
unknown-only for interpretation. No performance benchmark or external deployment
is claimed. Source products and retained models were not modified.

The task staging/replay record is [imputation-review.json](imputation-review.json).

## Optional calendar stepping and fit table — 2026-11-08

Time grain defaults to Off and preserves the existing slider window. Daily,
Monday–Sunday weekly, calendar-monthly and calendar-yearly stepping selects one
period inside that window. Previous/Next clamp to the first/last period; partial
edge periods are clipped. Turning stepping off restores the whole selected window.
All time resets both the window and stepping. Points remain individual reports,
not daily/weekly aggregates. Empty periods remain empty rather than being skipped.

Model fit & information opens an accessible modal next to model selection. It
loads `/api/imputation/fit` on demand and sorts saved known-label validation log
loss, Brier score, or absolute mean-probability bias. Source selection is independent
of the map filters. Reports, dates, class counts, target, run and score-file SHA-256
remain visible or inspectable. A model row selects that model for the map.

Defaults compare within the selected experiment. Cross-experiment comparisons are
opt-in and descriptive: cohort equality alone does not establish matched splits or
validation guards. Scores average within source/date, then dates, then sources.
Bias is mean prediction minus observed positive fraction, not a full calibration
curve or ECE. Independent specialist targets stay separate, with no invented
combined overall score. No matching score is shown as a dash. Current readback
found 215 saved score rows for 30 of the 38 selectable variants; eight older/odds
variants lack matching summaries in this adapter. Map weights remain unchanged.

Validation: calendar tests include leap February, Monday weeks, clipped year/month
edges and cursor clamping; UI tests verify switching stepping off, empty-period
navigation, ranking, missing metrics and model selection. Python tests verify exact
arm/source score matching, probability bias, missing counts and changed-file reads.
The production build, typecheck, lint, 25 focused frontend tests and five adapter
tests passed. Live browser checks verified monthly stepping, preserved full-range
endpoints, the modal and TWM-specific sorting in the current narrow viewport.

### Playback and table-first selection — 2026-11-08

Play/Pause advances one selected calendar period per timer tick. Speeds are 0.5×,
1×, 2× and 4× (2, 1, 0.5 and 0.25 seconds per period). Playback stops on the last
period; Play there restarts at the first period. Manual stepping, grain/window
changes and hiding the browser tab pause playback. Single-period windows disable
Play. Timers are canceled on pause/unmount and reset on speed changes.

The model popup now starts with all model rows and an evaluation-source selector.
Each column header toggles ascending/descending order; absent metrics stay last in
both directions. Bias sorting uses its displayed signed value. Row selection opens
a model-detail view; Use this model on the map applies it and closes the dialog.
Back to models preserves the table source and sort. Model names remain pinned during
horizontal scrolling. The previous rank dropdown and experiment checkbox are removed;
the table caption retains the qualification that cross-experiment ranks are descriptive.

Four focused component/integration tests, typecheck, lint and build passed. Tests
cover speed, pause/resume, automatic stop/restart, single-period disabling, header
sort reversal, missing-last ordering and explicit model application. Live browser
checks confirmed animated monthly advancement, pause, column sorting and details.


## Collapsible controls — 2026-11-18

Model explorer and timeline panels independently collapse to restore icons. Controls
and the map remain mounted, retaining selections and camera position. See the
[current shared UI QA](models-navigation.md#collapsible-panels--2026-11-18) for
interaction checks and mobile resize behavior.
