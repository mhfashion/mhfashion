import type { Product } from "@/lib/types";

const typeOf = (product: Product) => (product.productType ?? "").trim().toLowerCase() || "other";

/**
 * Tees — "T-Shirt", "Kids T-Shirt", "Tee" — are the shop's main line and fill both shelves. Everything
 * else (phone cover, bag, cup, ...) is the "other products" the home page lists one per row.
 */
export function isTeeProduct(product: Product): boolean {
  return /(?:^|[^a-z])(?:t-?shirts?|tees?)(?:$|[^a-z])/.test(typeOf(product));
}

/**
 * A shelf is a row of five cards, but a young catalogue can be short of one kind (only one product
 * flagged new, say). Fill the row with the next candidates instead of leaving it half empty — the
 * preferred items keep their place and no product appears twice.
 *
 * The row must also not become a wall of T-shirts: when the catalogue holds a phone cover, a bag or a
 * cup, the row makes room for one of each kind by dropping its last repeat (owner, 2026-12-08).
 */
export function fillShelf(primary: Product[], extra: Product[], limit = 5): Product[] {
  const ordered: Product[] = [];
  const seen = new Set<string>();
  for (const product of [...primary, ...extra]) {
    if (!product?.id || seen.has(product.id)) continue;
    seen.add(product.id);
    ordered.push(product);
  }

  const shelf = ordered.slice(0, limit);
  for (const type of [...new Set(ordered.map(typeOf))]) {
    if (shelf.some((product) => typeOf(product) === type)) continue;
    const candidate = ordered.find((product) => typeOf(product) === type);
    if (!candidate) continue;
    let drop = -1;
    for (let index = shelf.length - 1; index >= 0; index -= 1) {
      const product = shelf[index];
      if (shelf.filter((other) => typeOf(other) === typeOf(product)).length > 1) {
        drop = index;
        break;
      }
    }
    if (drop < 0) {
      if (shelf.length >= limit) continue;
    } else {
      shelf.splice(drop, 1);
    }
    shelf.push(candidate);
  }
  return shelf.slice(0, limit);
}
