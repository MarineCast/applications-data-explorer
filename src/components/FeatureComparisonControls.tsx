import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { ArrowLeftRight, Pencil, X } from "lucide-react";
import AtlasDialog from "./AtlasDialog";
import WarningNotice from "./WarningNotice";
import { featureDisplayName } from "../data/sourcePicker";
import type { SeascapeFeature } from "../data/seascape";

type Side = "left" | "right";
export function FeatureComparisonBar({ layers, notice, onEdit, onSwap, onExit }: {
  layers: Record<Side, { dataset: string; field?: SeascapeFeature }>;
  notice?: string;
  onEdit: (side: Side) => void;
  onSwap: () => void;
  onExit: () => void;
}) {
  return <div className="comparison-toolbar panel" aria-label="Comparison controls">
    {(["left", "right"] as const).map(side => <button key={side} className="comparison-layer-chip"
      aria-label={`Edit ${side} comparison layer`} onClick={() => onEdit(side)}>
      <span>{side === "left" ? "Left" : "Right"} · {layers[side].dataset}</span>
      <strong title={layers[side].field?.name}>{featureDisplayName(layers[side].field)}</strong><Pencil size={14} />
    </button>)}
    <button className="comparison-swap" aria-label="Swap comparison layers" title="Swap layers" onClick={onSwap}><ArrowLeftRight size={17} /></button>
    <button className="comparison-exit" aria-label="Exit comparison" title="Exit comparison" onClick={onExit}><X size={18} /></button>
    {notice && <WarningNotice title="Comparison warning" role="status" message={notice} />}
  </div>;
}

export function FeatureComparisonSetup({ children, focus, notice, nativeGeometry, resolution, linked, onLink, onSwap, onClose }: {
  children: ReactNode;
  focus?: Side;
  notice?: string;
  nativeGeometry: boolean;
  resolution: number;
  linked: boolean;
  onLink: (linked: boolean) => void;
  onSwap: () => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) root.current?.querySelector<HTMLButtonElement>(`button[aria-label="${focus === "right" ? "Right" : "Left"} map feature"]`)?.focus();
  }, [focus]);
  return <AtlasDialog title="Compare layers" onClose={onClose}>
    <div className="comparison-setup-scroll" ref={root}>
      <div className="comparison-setup">{children}</div>
      {notice && <WarningNotice inline title="Comparison warning" role="status" message={notice} />}
      <p className="comparison-grid-note">{nativeGeometry
        ? "Native source geometry is compared visually. Record locations are not paired or aggregated as H3 cells."
        : `Native H3 R${resolution} · Products must share this grid to compare cells. Change the native grid in the product settings.`}</p>
      <label className="comparison-appearance-link"><input type="checkbox" checked={linked} onChange={event => onLink(event.target.checked)} />Link appearance between maps</label>
      <p className="comparison-grid-note">{linked ? "Changes in either legend apply to both maps." : "Each legend changes only its own map."}</p>
    </div>
    <div className="comparison-setup-actions">
      <button className="button" onClick={onSwap}><ArrowLeftRight size={16} />Swap layers</button>
      <button className="button" onClick={onClose}>Show maps</button>
    </div>
  </AtlasDialog>;
}
