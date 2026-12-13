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

