import { useState } from "react";
import { Check, Copy, ChevronLeft, ChevronRight } from "lucide-react";
import AtlasDialog from "./AtlasDialog";
import FeatureDetailsStatus from "./FeatureDetailsStatus";
import { sourceValue } from "../data/seascape";
import { originalValue } from "../data/layerExport";
import type { Cell, MapLayer } from "../data/map";
import type { SeascapeCatalog, SeascapeLayer } from "../data/seascape";
import type { MapAppearance } from "../hooks/useComparisonAppearance";
import type { StandardizedLayer } from "../data/standardize";

interface Props {
  current?: SeascapeLayer;
  selected?: { cell: Cell; right: boolean };
  currentDisplay?: MapLayer;
  currentStandardized?: StandardizedLayer;
  currentAppearance: MapAppearance;
  currentDataset?: NonNullable<SeascapeCatalog["datasets"]>[string];
  catalog: SeascapeCatalog;
  resolution: number;
  error?: string;
  onRetry: () => void;
  onClose: () => void;
  step: (direction: number) => void;
}
export default function FeatureSourceDialog({ current, selected, currentDisplay, currentStandardized, currentAppearance, currentDataset, catalog, resolution, error, onRetry, onClose, step }: Props) {
  const [copied, setCopied] = useState<string>();
  const row = selected && current ? current.index.get(selected.cell.id) : undefined;
  return <AtlasDialog title="Source & quality" onClose={onClose}>
    <div className="atlas-source-inspector">
      <div className="atlas-cell-detail">
        {selected && current ? (
          <>
            <h3>Selected native H3 R{resolution} cell</h3>
            <dl>
              <div>
                <dt>ID</dt>
                <dd>
                  <code>{selected.cell.id}</code>
                </dd>
              </div>
              <div>
                <dt>Exact stored value</dt>
                <dd>
                  {sourceValue(originalValue(current, selected.cell.id))}{" "}
                  {current.field.unit}
                </dd>
              </div>
              {currentAppearance.standardize && !current?.categories && (
                <div>
                  <dt>Standardized value</dt>
                  <dd>
                    {sourceValue(
                      currentDisplay?.values.get(selected.cell.id),
                    )}{" "}
                    z
                  </dd>
                </div>
              )}
              <div>
                <dt>Cell center</dt>
                <dd>
                  {selected.cell.lat.toFixed(5)}°,{" "}
                  {selected.cell.lon.toFixed(5)}°
                </dd>
              </div>
              <div>
                <dt>Data status</dt>
                <dd>
                  {current.values.get(selected.cell.id) == null
                    ? "Unavailable"
                    : "Available"}
                </dd>
              </div>
            </dl>
            <div className="atlas-cell-actions">
              <button
                className="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      selected.cell.id,
                    );
                    setCopied(selected.cell.id);
                  } catch {
                    setCopied(undefined);
                  }
                }}
              >
                {copied === selected.cell.id ? (
                  <Check size={15} />
                ) : (
                  <Copy size={15} />
                )}{" "}
                {copied === selected.cell.id ? "Copied" : "Copy ID"}
              </button>
              <button className="button" onClick={() => step(-1)}>
                <ChevronLeft size={16} /> Previous cell
              </button>
              <button className="button" onClick={() => step(1)}>
                Next cell <ChevronRight size={16} />
              </button>
            </div>
            <p className="source-note">
              Full native H3 cell geometry. See Source & quality for
              original row qualifiers and provenance.
            </p>
          </>
        ) : (
          <p className="detail-note">
            Click a map cell to inspect its exact source value.
          </p>
        )}
      </div>
      <div className="environment-context source-quality">
        <p>
          <strong>Column</strong> <code>{current?.id}</code>
        </p>
        {selected && (
          <p>
            <strong>Exact stored value</strong>{" "}
            {sourceValue(originalValue(current, selected.cell.id))}{" "}
            {current?.field.unit}
          </p>
        )}
        {currentAppearance.standardize && !current?.categories && (
          <p>
            <strong>Display standardization</strong>(value − mean) / std
            · population std · full native area, non-null cells,
            unweighted. Mean: {sourceValue(currentStandardized?.mean)}{" "}
            {current?.unit}; std:{" "}
            {sourceValue(currentStandardized?.std)} {current?.unit}.
          </p>
        )}
        <p>
          <strong>Source release</strong> {current?.field.sourceRelease}
        </p>
        <p>
          <strong>Source artifact</strong> {current?.field.sourcePath}
        </p>
        <p>
          <strong>Source SHA-256</strong>{" "}
          <code>{current?.field.sourceSha256}</code>
        </p>
        <p>
          <strong>Data updated</strong> {currentDataset?.publishedAt ?? catalog.publishedAt}
        </p>
        <p>
          <strong>Source status</strong> {currentDataset?.status ?? catalog.receiptStatus} · {currentDataset ? currentDataset.publishedAt ?? "source observation dates retained below" : catalog.publishedAt}
        </p>
        <p>
          <strong>Definition</strong> {current?.field.definition}{" "}
          {current?.unit === "source units" &&
            "This field's unit is not encoded by the adapter; consult its source definition."}
        </p>
        <p>
          <strong>Modeling eligibility</strong>{" "}
          {current?.field.modelingEligibility}
        </p>
        <p>
          <strong>Scope</strong>{" "}
          {currentDataset?.limitations}
          {current?.slice && <span> {current.slice.axis}: {current.slice.label}. </span>}
          {current?.field.dataset === "governance" ? <span> Original dataset shapes and attributes are retained under Governance/OriginalData.</span> : null}{" "}
          · Source observation dates may be unknown. Static history does
          not establish current presence.
        </p>
        <FeatureDetailsStatus layer={current} error={error} onRetry={onRetry} />
        {row !== undefined ? (
          Object.entries(current?.qualifiers ?? {}).map(
            ([name, column]) => (
              <p key={name}>
                <strong>{name}</strong> {sourceValue(column[row])}
              </p>
            ),
          )
        ) : (
          <p>
            Select a cell to see its original status, coverage, and
            observation-date fields.
          </p>
        )}
      </div>
    </div>
  </AtlasDialog>;
}
