// The shop reads the owner's stored prices. A variant carries MMK and USD as typed in the Price
// Table, so the currency toggle picks a column and never converts one amount into the other.

export type ProductVariantPrice = {
  signature: string;
  options: Record<string, string>;
  size: string;
  priceKs: number | null;
  priceUsd: number | null;
  availability: string;
};

/** The variant a shopper picked: every option they chose must name the same value in the row. */
export function findVariant(
  variants: ProductVariantPrice[] | null | undefined,
  selection: Record<string, string | null | undefined>,
): ProductVariantPrice | null {
  if (!variants?.length) return null;
  const chosen = Object.entries(selection)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([key, value]) => [key, value as string] as const);
  if (!chosen.length) return null;

  const matches = variants.filter((variant) => chosen.every(([key, value]) => variant.options[key] === value));
  if (!matches.length) return null;
  // A row that names exactly the chosen options wins; otherwise the nearest (most specific) one does.
  const exact = matches.find((variant) => Object.keys(variant.options).length === chosen.length);
  return exact ?? matches.sort((a, b) => Object.keys(b.options).length - Object.keys(a.options).length)[0];
}

/** Only a variant priced in both currencies, marked Available, may be bought. */
export function variantIsSellable(variant: ProductVariantPrice | null): variant is ProductVariantPrice & { priceKs: number; priceUsd: number } {
  return Boolean(variant && variant.priceKs !== null && variant.priceUsd !== null && variant.availability === "Available");
}

/** What the shop says when the picked combination cannot be sold. */
export function variantNotice(variant: ProductVariantPrice | null): string | null {
  if (!variant) return "This combination is not offered.";
  if (variant.availability !== "Available") return `This combination is ${variant.availability.toLowerCase()}.`;
  if (variant.priceKs === null || variant.priceUsd === null) return "This combination is not priced yet.";
  return null;
}

/**
 * The option values the shop may still offer (owner, 2026-12-08): a value survives only while at least one
 * sellable variant carries it, so closing or deleting a row in Options & Prices removes that size, colour,
 * fabric, knit, cutting or GSM from the product page. A product with nothing sellable keeps every value —
 * an unpriced catalogue must still show its boxes instead of an empty page.
 */
export function availableOptionValues(
  variants: ProductVariantPrice[] | null | undefined,
): Record<string, string[]> | null {
  if (!variants?.length) return null;
  const sellable = variants.filter((variant) => variantIsSellable(variant));
  if (!sellable.length) return null;
  const values: Record<string, string[]> = {};
  for (const variant of sellable) {
    for (const [key, value] of Object.entries(variant.options)) {
      if (!value) continue;
      const list = values[key] ?? (values[key] = []);
      if (!list.includes(value)) list.push(value);
    }
  }
  return values;
}

/** Keeps a value that is still offered, or the group itself when the filter would empty it. */
export function filterOptionGroups(
  groups: { key: string; label: string; options: string[] }[],
  available: Record<string, string[]> | null,
): { key: string; label: string; options: string[] }[] {
  if (!available) return groups;
  return groups.map((group) => {
    const keep = available[group.key];
    if (!keep) return group;
    const options = group.options.filter((option) => keep.includes(option));
    return options.length ? { ...group, options } : group;
  });
}
