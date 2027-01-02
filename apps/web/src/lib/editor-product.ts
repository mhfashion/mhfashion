export type EditorProduct = "T-Shirt" | "Phone" | "Bag";

export const DEFAULT_EDITOR_PRODUCT: EditorProduct = "T-Shirt";
export const DEFAULT_EDITOR_GSM = "160 GSM";

/**
 * Which editor mockup a catalogue product wears. The editor sells two shapes, so a phone case reads
 * as `Phone` and everything else keeps the T-shirt surface.
 */
export function editorProductForProduct(productType?: string | null, name?: string | null): EditorProduct {
  const text = `${productType ?? ""} ${name ?? ""}`.toLowerCase();
  if (/bag|tote/.test(text)) return "Bag";
  return /phone|cover|case/.test(text) ? "Phone" : "T-Shirt";
}
