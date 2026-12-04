import type { NativeProduct, SeascapeFeature } from "./seascape";

/** Hydrate only the selected native column; the returned assets retain content checksums. */
export async function resolveNativeProduct(product: NativeProduct, field: SeascapeFeature, details: boolean, signal?: AbortSignal): Promise<NativeProduct> {
  if (!product.deferred) return product;
  const source = product.deferred;
  const column = field.column ?? field.id;
  const parameters = new URLSearchParams({ snapshot: source.snapshot, product: source.product, column, details: String(details) });
  if (source.slice != null) parameters.set("slice", source.slice);
  const response = await fetch(`/api/datasets/seascape/product?${parameters}`, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`Cannot read selected source data (${response.status}). Retry the current catalog.`);
  const value = await response.json() as NativeProduct & { selection?: { snapshot: string; product: string; column: string; slice: string | null } };
  const selection = value.selection;
  const names = [column, ...(details ? field.qualifiers : [])];
  if (selection?.snapshot !== source.snapshot || selection.product !== source.product || selection.column !== column || selection.slice !== source.slice ||
      value.rows !== product.rows || value.sourceSha256 !== product.sourceSha256 || value.sourcePath !== product.sourcePath ||
      !value.cells?.url || !value.cells.sha256 || names.some(name => !value.columns?.[name]?.url || !value.columns[name].sha256)) {
    throw new Error("Selected product does not match its validated source catalog.");
  }
  return { ...value, label: product.label };
}
