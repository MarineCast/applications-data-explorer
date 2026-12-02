# Explorer architecture review — 2026-11-06

## Assessment

Keep React for presentation and the existing read-only FastAPI service for data.
A second backend or a separate service for every dataset is unnecessary. Dataset
routes should isolate source validation and loading; item/time/viewport queries
should then bound the work inside large datasets. The application is closer to a
maintainable local product after this change, but is not certified for unattended
or network-facing production deployment.

The existing strengths are typed source adapters, reusable controls and maps,
checksum-bound assets, explicit native support and missingness, localhost host/
origin restrictions, serialized readers, request queue limits, and extensive
synthetic regression coverage. Health remains a synthetic demonstration; its
screen is not an operational health assessment. API health identifies a ready
process, not validated source products.

## Findings and changes

| Finding before this review | Implemented change |
| --- | --- |
| Features started Seascape, weather, Orca, Hydrology and river-influence loads on entry. Several loaders downloaded complete histories. | `useFeatureCatalog` requests selected domains; selecting Hydrology requests its gauge and influence products. Comparison can request a second compatible domain. Viewshed entry starts its own reader without loading Seascape. |
| The Seascape catalog also validated/encoded Governance, Human and Oceanography. Assets could search these unrelated readers. | `/api/datasets/{domain}/catalog` and `/api/datasets/{domain}/assets/{asset}` isolate one dataset and one worker. No new scientific calculations. Existing routes remain compatible. |
| Any watched source revision refetched every catalog. | One catalog source subscription supplies independent revision keys. Only changed active resources reload; invalidated data is removed while it revalidates. Older asynchronous results cannot replace newer state. |
| Shared asset and cell-support caches grew across selections/generations. | Reusable LRU request cache: 96 ordinary assets / 64 MiB serialized bytes, 12 Oceanography assets / 16 MiB, and 16 decoded support entries. Failed requests are retryable. These are cache-retention budgets, not a total JavaScript heap limit. |
| Every analytical page was imported by the initial app bundle. | Features, Relationships and Health use React lazy imports with loading and page-error boundaries. Map renderer preloading begins on Features entry. |
| The map page owned source-loading lifecycle, feature migration, scale construction and product-picker presentation. | Extracted `useFeatureLayer`, `featureSelection`, `layerScale`, and `DatasetProductPicker`; the page coordinates their state and existing domain components. |
| Current `bathymetry__BATHYMETRY` names missed the initial-selection aliases and selected aquaculture instead. | Explicit current and historical bathymetry/anomaly aliases select the intended native metric at R6/R8. Source values, labels, elevation/depth direction and units are unchanged. |

The selected-loading follow-up adds Seascape product/metric/slice encoding,
qualifiers on inspector/export demand, bounded server retention and bounded Arrow
reuse for annual catalog validation. Dialogs, comparison controls, native slice
selection and export recipes have separate owners. The Features page is now
about 800 lines, down from 1,080 after the first review pass.

## Module ownership

- `src/components/`: reusable presentation and interaction, including the product
  picker and page failure boundary. Components take typed data and callbacks.
- `src/hooks/useFeatureCatalog.ts`: request lifecycle, selected domains,
  cancellation, retry and catalog composition.
- `src/hooks/useSourceVersions.ts`: source notification transport.
- `src/hooks/useFeatureLayer.ts`: layer request lifecycle, including the existing
  weather playback behavior.
- `src/data/`: typed adapters, selection compatibility, display-only scales and
  bounded caching. Scientific meanings remain in the producer contracts.
- `scripts/dataset_routes.py`: the dataset route contract and URL rebinding.
- `scripts/seascape_store.py`: validated metadata, selected metric encoding and
  bounded retention; `src/data/nativeProduct.ts` resolves those manifests.
- `src/components/Feature*Dialog.tsx`, `FeatureComparisonControls.tsx` and
  `NativeSlicePicker.tsx`: reusable interaction surfaces.
- `src/data/layerExport.ts`: exact source export recipes and local download.
- `scripts/data_api.py`: service lifecycle, reader scheduling and HTTP responses.
- `scripts/local_data.py`: current-source validation and registered-asset access.
  Producer-specific reader modules retain their existing scientific contracts.

The small frontend registry describes implemented UI capabilities, not verified
source availability. Selecting an unloaded domain attempts validation; missing or
invalid sources produce retryable errors. Loaded source catalogs remain authoritative
for actual features and native resolutions. Discovery of extra source-backed
families such as annual Kelp remains supported.

## Dataset API contract

`GET` and `HEAD` are supported. Domains are `seascape`, `governance`, `human`,
`oceanography`, `meteorology`, `orca`, `hydrology`, `river-influence`, and `viewshed`.
A catalog carries `datasetApi: {version: 1, domain}` and URLs scoped to that domain.
URLs identify only registered assets; this is not a filesystem-serving endpoint.
The rewritten URLs retain original asset hashes. Source bytes, exact values,
null/zero distinctions, native H3 IDs, units, source status and provenance remain
unchanged. Non-Seascape native catalog envelopes say `validated local dataset`;
that service status does not assert publication or a scientific approval.

The Features client uses the new routes for Seascape, Governance, Human and
Oceanography. Weather, Orca, Hydrology, influence and Viewshed retain their
existing specialized contracts, now invoked on selection. Legacy combined
`/local-data/seascape/catalog.json` remains available for existing consumers; it
still loads the combined domains. It is no longer the default Features request.
Vite dev and built preview proxy `/api/datasets` to the same local API.

Seascape additionally exposes `/api/datasets/seascape/product` with `snapshot`,
`product`, `column`, optional native `slice`, and `details=true|false`. Deferred
catalog descriptors identify these selections; only the returned registered
assets are readable. Selected manifests bind the catalog snapshot, original
source hash/path and native row count. `details=false` returns cells and the
metric; `details=true` includes original qualifier columns. Other dataset adapters
retain their ready-asset contracts. See [selected-loading QA](qa/selected-loading.md)
for limits, evidence and a reproducible measurement command.

Independent domains have independent workers; requests within a domain retain
existing serialization and a 32-request queue limit. Catalogs cache only while
source versions match. Asset transmission holds the owning reader lock through
completion. A changed or invalid source cannot revive old values as current.
Source watches still inspect delivery metadata across the configured domains;
selection-driven loading avoids unrequested validation/encoding and value fetches,
not all filesystem metadata inspection.

## Remaining work, in priority order

1. **Extend selected queries to the remaining large products.** Seascape now
   encodes selected product/metric/slice assets with row/byte budgets, but its cold
   catalog still validates metadata across the domain. Governance and Human still
   encode their domain on first selection; Orca and Hydrology still send their
   retained histories when selected. Add date intervals and item detail queries
   there. Seascape inspectors currently load the selected product's full qualifier
   arrays, rather than only one row. Native support remains complete; viewport
   truncation must not silently change quantiles, summaries or exports.
2. **Continue separating domain composition.** Dialogs, comparison controls, slice
   selection, export recipes and request lifecycle are extracted. The approximately
   800-line page still composes domain-specific legends, timelines and inspectors.
   Preserve differences among native cells, gauges, points and viewsheds.
3. **Make installations reproducible.** Add a tested Python lock/constraints set
   and automated frontend/Python checks in repository CI. Current Python dependency
   ranges are broad; this review tested the existing configured environment only.
4. **Package the built local application.** The documented built workflow still
   uses an API plus Vite preview. Define a supported static-serving/launcher
   lifecycle, startup diagnostics and process ownership before treating this as an
   installed production application. Remote hosting is a separate scope.
5. **Measure total memory and broader first loads.** The map renderer and
   decorative Three.js animation still produce chunks over 500 kB. The new
   Seascape benchmark measures encoding work and bytes, not total browser heap or
   cold-disk startup. Broader datasets/devices still need measurement.

These items are planned, not implemented or validated here.

## Validation on 2026-11-06

The [selected-loading QA](qa/selected-loading.md) records the current checks,
source scope, API contract, benchmark and remaining limits. Earlier in this review,
533 frontend / 180 Python tests and an actual-source Seascape/Human smoke passed.
The follow-up extends that coverage and supersedes the initial Seascape loading
performance evidence. No producer acquisition, regional rebuild, Data publication
or hosted deployment is included.

Design references: [React lazy](https://react.dev/reference/react/lazy),
[React Suspense](https://react.dev/reference/react/Suspense), and
[FastAPI routers](https://fastapi.tiangolo.com/tutorial/bigger-applications/).
