# Selected loading — 2026-11-06

## Implemented contract

The current flat Seascape reader validates source hashes, external audits, public
projections, H3 identities, native resolutions and field metadata before returning
its catalog. It generates **no value assets during catalog construction**. Feature
metadata is calculated with Arrow operations and matches the full offline exporter.
Validation still reads across the domain; this is not a metadata-only filesystem scan.

`GET`/`HEAD /api/datasets/seascape/product` accepts:

| Parameter | Meaning |
| --- | --- |
| `snapshot` | Exact catalog manifest SHA-256 |
| `product` | Registered product ID, including its native resolution |
| `column` | Registered selectable metric |
| `slice` | Exact native date/survey key, only for a sliced product |
| `details` | `false` (default): cells and metric; `true`: also original qualifier columns |

The returned manifest binds selection, row count, original source path/hash and
content-hashed assets. The browser verifies this binding and each asset checksum.
Unknown/duplicate query parameters are rejected. Unsupported products/slices,
stale snapshots, missing audits and invalid sources fail instead of serving an old
generation as current. Only registered asset URLs can be served. Evicted assets
regenerate from their registered source selection, retaining their exact hashes.

The service enforces one million native rows per product/slice, 32 MiB per encoded
asset and 128 MiB total encoded assets per selected response. Generated Seascape
assets retain at most 128 MiB on disk; one decoded source table retains at most
64 MiB. Annual catalog validation reuses at most 128 MiB of dictionary-encoded
Arrow batches, falling back to native filtered scans above that threshold. These
are retention/response limits, not a total process or browser memory guarantee.
Exceeding a limit fails explicitly; the service never samples or truncates support.

The normal map requests cells and one metric. An open selected-cell inspector,
source dialog or export requests qualifiers. Closing/reopening details reuses a
completed layer; superseded selections cannot replace the current one. Detail
failures keep the map usable with a retry action. Download remains disabled until
all original qualifiers are ready. The export builder independently rejects
incomplete qualifiers. Nulls and original values remain distinct from display
conversion, smoothing and standardization.

`FeatureSourceDialog`, `FeatureExportDialog`, `FeatureHelpDialog`,
`FeatureComparisonControls`, `FeatureDetailsStatus` and `NativeSlicePicker` now
own those UI responsibilities; `layerExport.ts` owns the export recipes. Source,
export and help dialogs and Viewshed controls are loaded as separate chunks. The
Features page decreased from approximately 1,080 to 800 lines. Domain-specific
legend/inspector/timeline composition remains in the page.

## Local measurements

One sequential fresh-encoding run on the configured machine, referencing the
same retained Data in place, produced:

| Work | Wall time / bytes |
| --- | --- |
| Eager catalog before annual-read optimization | 44.485 s |
| Selected catalog before annual-read optimization | 22.766 s |
| Selected catalog after bounded annual-read reuse | 5.508 s |
| Full eager catalog with the same annual-read optimization | 26.551 s |
| Selected R6 bathymetry manifest/encoding after catalog | 0.018 s |
| First map: 2,445 native cells and one metric | 84,629 bytes of assets |
| Same product including all 28 qualifier/metric columns | 710,065 bytes of assets |
| Selected catalog, before the small API envelope | 485,512 bytes |
| Full eager catalog, before scoped URL rebinding | 834,187 bytes |
| Full eager retained encoding | 293,886,350 bytes |

These are process wall times with existing filesystem caches, not full browser
load times or cold-disk guarantees. The source catalog SHA-256 was
`82881803853163999df62369698eaabd79cf02e3c3e1bd1062771f65ae7b9700`.
All 173 feature metadata records matched the eager exporter; selected native
cell and all bathymetry column hashes also matched exactly.

For a repeatable selected-loading measurement, activate the configured scientific
Python environment and run from this checkout:

```sh
python scripts/benchmark_seascape.py --seascape ../../Data/Seascape
# Optional full encoding/parity comparison: allow about 300 MB temporary disk.
python scripts/benchmark_seascape.py --seascape ../../Data/Seascape --eager
```

The benchmark cleans its own temporary encodings on exit and prints a small JSON
report. It requires the current flat bathymetry R6 product; it performs no source
acquisition or delivered Data writes.

## Verification and limits

- Full frontend regression, Python suite, typecheck, ESLint and production build
  passed; final counts and closeout are recorded below.
- Store tests compare eager metadata/asset hashes, zero/null/category/date values,
  dynamic slices, bounded-history fallback, response budgets, cache eviction and
  exact regeneration. HTTP tests cover selection parameters, HEAD, source
  replacement and stale asset rejection in addition to existing service checks.
- Frontend checks cover demand-driven details, complete exports, retained maps
  during detail failures, retry, cancellation and late response isolation.
- Built-browser checks rendered actual native R6 bathymetry, exact selected-cell
  qualifiers, source/export dialogs and bathymetry/anomaly comparison. Service
  logs showed a selected `details=false` request plus only two initial assets;
  qualifiers arrived with `details=true`. No other dataset was prepared on entry.
- The build excludes bulk local Data. MapLibre and decorative Three.js chunks
  still exceed Vite's advisory threshold. This repository has no configured docs
  build. Other domains have regression coverage, not new source certification.

Remaining work: other large domain payloads, per-row qualifier requests, broader
load/heap measurements, further domain composition extraction, Python dependency
locking, CI and a supported built-app launcher. The selected Seascape map retains
full native support for accurate scales and summaries; viewport-based truncation
has not been introduced. Legacy full-export routes remain compatible.

Small evidence lives in `/tmp/marinecast-explorer-demand-20261106/`; the existing
`dist` directory is reused. No bulk source copy, publication or hosted deployment
occurred. Source products and scientific meanings remain unchanged.

Final checks: **540 frontend tests in 96 files**, **186 Python tests**, ESLint,
typecheck and production build passed. The 14 HTTP tests were rerun after the
final registered-route guard. The repository benchmark command was also exercised
against the actual source (5.821 s catalog; same 84,629 / 710,065 asset bytes).
A real HTTP smoke verified the 485,559-byte scoped catalog and exact selected
asset hashes/HEAD lengths. The final built browser confirmed that selecting a
cell with Insights closed issued no qualifier request; opening Insights displayed
the pending state and then the original qualifiers.

The task preview tab and both local test services were closed; FastAPI completed
graceful shutdown and its own encoding cleanup. Benchmark temporary encodings
were verified removed by their owning lifecycle. Free disk remained about 20 GiB.
Affected local documentation links, Knowledge properties/links and
`git diff --check` passed. An obsolete README notebook link was removed after its
target could not be found; the existing integration QA remains the reference.
No installed-app launcher, full device matrix, remote hosting, producer rebuild
or new end-to-end source validation of other domains was run.

## Explorer load review — 2026-11-25

Local production-build measurements used the retained Data and OrcaCast products
in place. Each before/after entry below is a single observation on the same Mac.
The browser ran headless Chromium at 1280 × 800 against Vite preview and FastAPI
over loopback. Browser runs used fresh contexts, reduced motion and blocked remote
cartography. Filesystem caches remained available.

| Measurement | Before | After |
| --- | ---: | ---: |
| Relationships, first R6 Seascape picker catalog, service wall time | 30.43 s | 4.23 s |
| Temporary value files generated for that picker, total bytes | 293,886,350 | 0 |
| Features, first Seascape catalog construction, service wall time | 5.89 s | 4.01 s |
| Seasonal Activity, navigation to plotted default weekly timeline | 3.72 s | 1.67 s |
| Imputation, navigation to populated report counts | 1.07 s | 0.76 s |
| Home, local resource body bytes on light/reduced-motion entry | 4,851,144 | 2,659,215 |

The Relationships comparison ran the previous eager consumer and the selected
consumer in separate fresh processes against the same checkout and sources.
The complete R6 picker response matched, including all 64 available fields.
The static aquaculture/disposal-site comparison and a comparison using the
2024 survey slice matched for the full pair result, correlation matrix,
cohort and quality counts. The catalog SHA-256 over sorted JSON was
`cc8656b44824a458b322c005f8c1cecb792f52c0585c459e96871975657be75f`.

Features now compares the ordered H3 identity and resolution columns with
previously validated columns before repeating per-cell checks. Catalog preparation
retains at most two such Arrow tables, each with at most 8 MiB of buffers, then
releases both. The reader also uses the schema already decoded with each public
table. All 173 feature metadata records, the 2,445 native R6 bathymetry keys and
all 28 bathymetry column hashes matched. The final browser displayed the R6 legend
at 4.84 s. The baseline browser probe looked for an older legend label, so the
paired Features timing above uses the server catalog operation.

Seasonal validation now checks annual continuity, model support, index normalization
and observed monthly totals with grouped column operations. The all-reports 2025
weekly series for all catalog models and the interval-coverage response matched
by complete JSON hash. First series preparation took 3.03 s before and 1.14 s
after. Deferring the grid component reduced the timeline's non-API resource
bodies from 503,449 to 147,704 bytes. Opening the grid still loaded the R4 view.

Imputation decodes six of 44 observation columns and four of 36 default weight
columns on this delivery. Source digests still cover the entire files. Both
decoded HTTP response bodies matched byte-for-byte across 73,105 observations
and 9,649 default weight rows. A same-browser revisit revalidated the observations
with HTTP 304 and transferred zero observation body bytes. An unchanged source
can reuse up to 32 MiB of encoded observations server-side. Source replacement
and invalid updated data are covered by HTTP regression tests.

Home fetched only the selected photograph on entry. Both theme sweeps and manual
Play/Pause worked in Chromium. The local time to the first photograph was 105 ms
before and 120 ms after in this sample. The measured Home gain was transfer size.
Data Health rendered its fixture shell. External tile latency, end-user devices,
hosted performance and other regional products were outside these timings.

The full Explorer suites passed with 595 frontend and 222 Python tests, along
with typecheck, ESLint and the production build. The build still reports size
advisories for the optional map and coastal animation bundles. To repeat the
local measurements, start the API in a fresh process, serve the production build
with Vite preview, and use the destinations and readiness markers in the table.
The [Seascape benchmark](../../scripts/benchmark_seascape.py) also times fresh
catalog preparation independently. The task's compact browser/request timings,
response hashes, scripts and environment record are in
`/private/tmp/marinecast-load-review-20261125` on the review machine.

## Initial Seascape validation

On 2026-11-25, the first `GET /api/datasets/seascape/catalog` took **2.08 s**
after the reader change, down from **4.08 s**. These are medians of five fresh
local FastAPI processes per version, alternating the two readers on the same
delivery. The ranges were 2.07–2.15 s and 4.07–4.23 s respectively. Each trial
started with an empty application cache and the operating system's file cache
available. A subsequent catalog request took 4.3 ms versus 3.3 ms before.
These timings cover the HTTP handler through response serialization.

For the Relationships R6 Seascape picker, the median first request fell from
4.07 s to 2.18 s over three fresh processes per version. The complete 64-field
response had the same SHA-256 in every run.

The reader now hashes each public Parquet and reads its embedded review receipt
from the same open file. For files up to 16 MiB, an exact SHA-256 match permits
reuse of the embedded receipt. The process holds at most 64 receipts of up to
64 KiB each. Larger files use a streaming hash and fresh schema inspection.
Static tables and audits use a single-file Parquet read. The dataset reader
still supplies partition columns for Hive-style paths.

Catalog preparation verifies the public roster, catalog bytes, public hashes
and external audit hashes at the start and end. It also rechecks each external
audit before comparing its native values with the public projection. Both
versions hashed each of the 27 external audits three times. Explicit Arrow
schema reads fell from 89 to 31 on this delivery.

Each slice checks its declared resolution. Changed cell vectors are checked for
nulls and duplicates, and each previously unseen H3 ID is checked for validity
and native resolution. A verified ID can be reused at the same resolution when
it shows up in a different order or subset. The reader retains at most two
verified cell vectors of up to 8 MiB each and releases them at the end of the
build. Calls to validate an individual H3 ID fell from 1,120,522 to 624,528.

The complete catalog matched across 29 products and 173 feature records after
normalizing the generation ID, which intentionally includes the reader's code
hash. The native cells and all 28 detail columns matched by asset SHA-256 for
R6 bathymetry (2,445 rows). The cells, annual extent and qualifiers also matched
for 1989 and 2024 kelp at both R6 (2,628 rows per year) and R8 (88,743).
Regression fixtures replaced public, external audit and catalog bytes between
validation passes while preserving file size and modification time. Each
replacement prevented the reader from returning a catalog. Other fixtures cover
invalid H3 keys, incorrect resolutions, reordered or overlapping grids, and the
streaming fallback.

The Explorer passed 242 Python tests under pytest, 595 frontend tests,
typecheck and ESLint. The documented unittest command also passed its 228
discovered tests. To repeat the HTTP timing, start a fresh Python process per
trial, create a FastAPI test client with identity encoding and time its first
catalog GET. The compact timings, body fingerprints, audit counts and runtime
versions are in `/private/tmp/marinecast-seascape-validation-20261125/summary.json`
on the review machine. Browser rendering, cold-disk latency and the production
build were outside this backend follow-up.
