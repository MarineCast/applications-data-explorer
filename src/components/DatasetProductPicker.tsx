import SourcePicker from "./SourcePicker";
import { datasetRegistry } from "../data/datasetRegistry";
import type { NativeResolution, SeascapeCatalog } from "../data/seascape";

/** Discover unloaded domains without pretending their source availability is known. */
export default function DatasetProductPicker({ catalog, resolution, value, label, onChange }: {
  catalog?: SeascapeCatalog;
  resolution: NativeResolution;
  value: string;
  label: string;
  onChange: (domain: string) => void;
}) {
  const known = {
    ...datasetRegistry,
    ...Object.fromEntries(Object.entries(catalog?.datasets ?? {}).map(([id, info]) => [id, {
      name: info.name, resolutions: catalog?.features.filter(f => f.dataset === id).map(f => f.resolution) ?? [],
    }])),
  };
  return <SourcePicker label={label} value={value} onChange={onChange}
    items={Object.entries(known).map(([id, definition]) => {
      const info = catalog?.datasets?.[id] ?? {
        name: definition.name, limitations: "Select to load and validate this local dataset.", status: "Not loaded",
      };
      const available = catalog?.datasets?.[id]
        ? catalog.features.some(f => (f.dataset ?? "seascape") === id && f.resolution === resolution)
        : definition.resolutions.includes(resolution);
      return { id, name: info.name, group: "Data products", summary: info.limitations,
        details: [{ label: "Source status", value: info.status }, ...(!available ? [{ label: "Availability",
          value: `No layers at H3 R${resolution}. Choose this product from the product dock to use its native grid.` }] : [])],
        unavailable: !available, disabled: !available };
    })} />;
}
