import type { Product } from "@/lib/types";

const typeOf = (product: Product) => (product.productType ?? "").trim().toLowerCase() || "other";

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

const isTeeType = (type: string) => /(?:^|[^a-z])(?:t-?shirts?|tees?)(?:$|[^a-z])/.test(type.toLowerCase());

/**
 * One row per product kind, in catalogue order. The tee kinds are left out: Popular Products and New Arrivals
 * already lead with them, and the owner wants the rows below those to be the other categories — Phone Cover,
 * Bag, Mug, Hoodie (2026-12-08).
 */
export function shelfRowsByType(products: Product[]): { type: string; products: Product[] }[] {
  const rows = new Map<string, Product[]>();
  for (const product of products) {
    const type = (product.productType ?? "").trim();
    if (!type || isTeeType(type)) continue;
    rows.set(type, [...(rows.get(type) ?? []), product]);
  }
  return [...rows].map(([type, items]) => ({ type, products: items }));
}
