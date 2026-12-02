import AtlasDialog from "./AtlasDialog";
export default function FeatureHelpDialog({ onClose }: { onClose: () => void }) {
  return <AtlasDialog title="Explore the data atlas" onClose={onClose}>
    <p>
      Explore the local seascape, governance, annual kelp and directional coastal products across their native areas.
      Choose a data product, variable and native resolution in Layers. Annual kelp and coastal rays also require a survey year or bearing; adjust its
      palette, scale, and opacity by clicking the colorbar.
      Standardize in the legend popup displays dimensionless z-scores using the
      full-area mean and population standard deviation; original
      source values stay available in the inspector and export.
    </p>
    <p>
      Click a cell for its source value. Compare links both layers to the same geographic view. Drag the
      divider to reveal each layer; pan and zoom move them together.
      Each variable keeps its own legend and native resolution. R8
      cells load at the current zoom.
    </p>
    <p>
      Basemap credits: <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">© MapTiler</a>{" "}
      · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>.
    </p>
    <p>
      Values may be missing and source inventories are partial.
      Historic records and mapped intersections do not establish
      current habitat presence or absence.
    </p>

  </AtlasDialog>;
}
