import { Download } from "lucide-react";
import AtlasDialog from "./AtlasDialog";
import FeatureDetailsStatus from "./FeatureDetailsStatus";
import { featureDisplayName } from "../data/sourcePicker";
import type { SeascapeFeature, SeascapeLayer } from "../data/seascape";
interface Props {
  current?: SeascapeLayer;
  compare: boolean;
  exportSide: "left" | "right";
  setExportSide: (side: "left" | "right") => void;
  field?: SeascapeFeature;
  otherField?: SeascapeFeature;
  error?: string;
  onRetry: () => void;
  onDownload: () => void;
  onClose: () => void;
}
export default function FeatureExportDialog({ current, compare, exportSide, setExportSide, field, otherField, error, onRetry, onDownload, onClose }: Props) {
  return <AtlasDialog title="Export local layer" onClose={onClose}>
    {compare && <label className="field">Export map<select aria-label="Export map" value={exportSide} onChange={event=>setExportSide(event.target.value as "left"|"right")}><option value="left">Left · {featureDisplayName(field)}</option><option value="right">Right · {featureDisplayName(otherField)}</option></select></label>}
    {current?.field.dataset === "marine-mammals" && <p>Exports native H3 reported-record counts for this side’s filters and period. Point-marker geometry is not included.</p>}
    <p>
      {current?.humanGeometry ? "Download the filtered source geometry as GeoJSON, preserving record identities, access restrictions and original attributes." : <>Download the full native {current?.name} layer as JSON,
      including exact values, nulls, H3 IDs, units, source bindings
      and row qualifiers. The file is created locally. Display
      standardization does not replace the original exported values.</>}
    </p>
    <FeatureDetailsStatus layer={current} error={error} onRetry={onRetry} />
    <button
      className="button"
      onClick={onDownload}
      disabled={!current || current.qualifiersPending}
    >
      <Download size={16} /> {current?.humanGeometry ? "Download source GeoJSON" : "Download layer JSON"}
    </button>

  </AtlasDialog>;
}
