import type { NativeProduct, SlicedProduct } from "../data/seascape";

export default function NativeSlicePicker({ product, value, onChange, rightSide = false }: {
  product?: NativeProduct | SlicedProduct;
  value?: string;
  onChange: (value: string) => void;
  rightSide?: boolean;
}) {
  if (!product || !("slices" in product)) return null;
  return <label className="field">{rightSide ? `Right ${product.axis.toLowerCase()}` : product.axis}
    <select value={value && value in product.slices ? value : product.defaultSlice} onChange={event => onChange(event.target.value)}>
      {Object.entries(product.slices).map(([key, slice]) => <option key={key} value={key}>{slice.label ?? key}</option>)}
    </select>
  </label>;
}
