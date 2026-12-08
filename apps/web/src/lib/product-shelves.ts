import type { Product } from "@/lib/types";

/**
 * A shelf is a row of five cards, but a young catalogue can be short of one kind (only one product
 * flagged new, say). Fill the row with the next candidates instead of leaving it half empty — the
 * preferred items keep their place and no product appears twice.
 */
export function fillShelf(primary: Product[], extra: Product[], limit = 5): Product[] {
  const seen = new Set<string>();
  const shelf: Product[] = [];
  for (const product of [...primary, ...extra]) {
    if (shelf.length >= limit) break;
    if (!product?.id || seen.has(product.id)) continue;
    seen.add(product.id);
    shelf.push(product);
  }
  return shelf;
}
