/**
 * The option boxes a product page shows: Size, Color, Material, Fit Type, Sleeve, GSM, and any further
 * attribute the admin ticks for that post (Print Method, Knit Structure, MH Cuttings).
 *
 * The admin's choice is the truth. A product with attribute rows shows exactly the groups it was sold
 * in, so a drop with no colour choice simply has no colour box; a drop with one option shows that option
 * already chosen. Only a product with no attribute rows at all falls back to the shop's defaults, so an
 * unconfigured catalogue still sells.
 */
export type ProductOptionGroup = {
  key: string;
  label: string;
  options: string[];
};

export const SIZE_OPTIONS_FOR_SALE = ["S", "M", "L", "XL", "XXL"] as const;

/** Shown while a design-editable product has no attribute rows in the catalogue yet. */
export const DEFAULT_PRODUCT_OPTION_GROUPS: ProductOptionGroup[] = [
  { key: "size", label: "Size", options: [...SIZE_OPTIONS_FOR_SALE] },
  { key: "color", label: "Color", options: ["Black", "White", "Green", "Sand", "Red", "Navy"] },
  { key: "material", label: "Material", options: ["Cotton", "Premium Cotton", "Polyester", "Blend"] },
  { key: "fit", label: "Fit Type", options: ["Oversized", "Regular", "Slim Fit", "Loose Fit"] },
  { key: "sleeve", label: "Sleeve", options: ["Short Sleeve", "Long Sleeve"] },
  { key: "gsm", label: "GSM", options: ["160 GSM", "180 GSM", "200 GSM", "240 GSM"] },
];

/**
 * A ready-made piece is printed as shown, so nothing varies except the size the customer wears. The
 * admin's own rows replace this list whenever they exist.
 */
export const READY_MADE_PRODUCT_OPTION_GROUPS: ProductOptionGroup[] = [
  { key: "size", label: "Size", options: [...SIZE_OPTIONS_FOR_SALE] },
];

/** Attribute keys the cart already stores as named fields. */
export const CART_VARIANT_KEYS = ["size", "color", "material", "gsm", "fit", "sleeve"] as const;

function cleanOptions(options: readonly string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const option of options) {
    const value = option.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    cleaned.push(value);
  }
  return cleaned;
}

/** Drops blank options and empty groups, and narrows duplicate option values to one. */
export function normalizeProductOptionGroups(groups: readonly ProductOptionGroup[] | null | undefined): ProductOptionGroup[] {
  if (!groups?.length) return [];
  const seen = new Set<string>();
  const normalized: ProductOptionGroup[] = [];
  for (const group of groups) {
    const key = group.key.trim().toLowerCase();
    const label = group.label.trim();
    if (!key || !label || seen.has(key)) continue;
    const options = cleanOptions(group.options ?? []);
    if (!options.length) continue;
    seen.add(key);
    normalized.push({ key, label, options });
  }
  return normalized;
}

/**
 * The groups the page renders. `configured` is the product's attribute rows: `null` means the catalogue
 * has none, and only then does a default list stand in.
 */
export function resolveProductOptionGroups(
  configured: readonly ProductOptionGroup[] | null | undefined,
  options: { readyMade?: boolean } = {},
): ProductOptionGroup[] {
  const fromCatalogue = normalizeProductOptionGroups(configured);
  if (fromCatalogue.length) return fromCatalogue;
  return options.readyMade ? READY_MADE_PRODUCT_OPTION_GROUPS : DEFAULT_PRODUCT_OPTION_GROUPS;
}

/** A one-option group is not a choice: it opens with that option chosen. */
export function defaultOptionSelection(groups: readonly ProductOptionGroup[]): Record<string, string> {
  const selection: Record<string, string> = {};
  for (const group of groups) {
    if (group.options.length === 1) selection[group.key] = group.options[0];
  }
  return selection;
}

/** The groups the shopper still has to answer. Only configured groups are ever required. */
export function missingOptionKeys(groups: readonly ProductOptionGroup[], selection: Record<string, string | null | undefined>): string[] {
  return groups
    .filter((group) => group.options.length > 1)
    .filter((group) => {
      const chosen = selection[group.key];
      return !chosen || !group.options.includes(chosen);
    })
    .map((group) => group.key);
}

/** "Color: Black · Size: M" for a summary line; skips groups without a choice. */
export function optionSelectionLabel(groups: readonly ProductOptionGroup[], selection: Record<string, string | null | undefined>): string {
  return groups
    .map((group) => [group, selection[group.key]?.trim()] as const)
    .filter(([, value]) => Boolean(value))
    .map(([group, value]) => `${group.label}: ${value}`)
    .join(" · ");
}

/** One compatibility rule as `product_configuration(product_id)` returns it. */
export type ProductOptionRule = {
  parent: string;
  child: string;
  logic?: "and" | "or" | string;
  mode?: string;
  values: { side: "parent" | "child"; value: string; allowed: boolean }[];
};

/**
 * The boxes with the compatibility rules applied. A rule narrows its child attribute's options once its
 * parent has a value: the child may only offer the values the rule allows. Two rules on the same child
 * combine as their logic says — `and` intersects, `or` unions — and a rule that would empty a box is
 * ignored, because a blank box cannot be answered.
 */
export function narrowOptionGroups(
  groups: readonly ProductOptionGroup[],
  rules: readonly ProductOptionRule[] | null | undefined,
  selection: Record<string, string | null | undefined>,
): ProductOptionGroup[] {
  if (!rules?.length) return [...groups];
  return groups.map((group) => {
    const applicable = rules.filter((rule) => rule.child === group.key);
    if (!applicable.length) return group;

    const allowedSets: { logic: "and" | "or"; allowed: Set<string> }[] = [];
    for (const rule of applicable) {
      const chosen = selection[rule.parent];
      if (!chosen) continue;
      const parentValues = rule.values.filter((entry) => entry.side === "parent" && entry.allowed).map((entry) => entry.value);
      if (parentValues.length > 0 && !parentValues.includes(chosen)) continue;
      const childValues = rule.values.filter((entry) => entry.side === "child" && entry.allowed).map((entry) => entry.value);
      if (!childValues.length) continue;
      allowedSets.push({ logic: rule.logic === "or" ? "or" : "and", allowed: new Set(childValues) });
    }
    if (!allowedSets.length) return group;

    let allowed: Set<string>;
    if (allowedSets.some((entry) => entry.logic === "or")) {
      allowed = new Set(allowedSets.flatMap((entry) => [...entry.allowed]));
    } else {
      allowed = new Set(allowedSets[0].allowed);
      for (const entry of allowedSets.slice(1)) {
        allowed = new Set([...allowed].filter((value) => entry.allowed.has(value)));
      }
    }

    const options = group.options.filter((option) => allowed.has(option));
    return options.length ? { ...group, options } : group;
  });
}

/** The chosen values a rule has just made impossible, so the page can clear them. */
export function invalidSelectionKeys(
  groups: readonly ProductOptionGroup[],
  selection: Record<string, string | null | undefined>,
): string[] {
  return groups
    .filter((group) => {
      const chosen = selection[group.key];
      return Boolean(chosen) && !group.options.includes(chosen as string);
    })
    .map((group) => group.key);
}

/** One row of `product_option_groups(product_id)` from the engine (SQL/0016). */
export type EngineOptionRow = {
  attribute_key?: string | null;
  label?: string | null;
  option_values?: { value?: string | null }[] | null;
};

/**
 * The engine's option rows as page groups. The key is the attribute's own key, so a product priced on
 * Brand / Model / Case Type shows those boxes without a code change; a row with no key falls back to the
 * name mapping the shop already used.
 */
export function optionGroupsFromEngine(rows: readonly EngineOptionRow[] | null | undefined): ProductOptionGroup[] {
  if (!rows?.length) return [];
  return normalizeProductOptionGroups(
    rows.map((row) => {
      const label = (row.label ?? "").trim();
      const key = (row.attribute_key ?? "").trim() || optionKeyForAttributeName(label);
      return {
        key,
        label: label || key,
        options: (row.option_values ?? [])
          .map((entry) => (entry?.value ?? "").trim())
          .filter(Boolean),
      };
    }),
  );
}

/**
 * The cart and the page key size, color, material, fit, sleeve and gsm by name; an attribute the admin
 * named differently ("Fabric Type", "MH Cuttings") still becomes that key so the page has one vocabulary.
 */
export function optionKeyForAttributeName(name: string): string {
  const normalized = name.trim().toLowerCase();
  if (normalized.startsWith("size")) return "size";
  if (normalized.startsWith("col")) return "color";
  if (normalized.startsWith("fabric") || normalized.startsWith("material")) return "material";
  if (normalized.startsWith("fit")) return "fit";
  if (normalized.startsWith("sleeve")) return "sleeve";
  if (normalized.includes("gsm")) return "gsm";
  if (normalized.startsWith("print")) return "print";
  if (normalized.startsWith("knit")) return "knit";
  if (normalized.includes("cutting")) return "cutting";
  return normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "option";
}
