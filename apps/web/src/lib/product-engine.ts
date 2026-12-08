/**
 * The Universal Product Configuration Engine, as pure rules.
 *
 * The database is the source of truth (SQL/0015): a product type declares its capabilities, the
 * attribute library holds attributes and values, and compatibility rules narrow a child attribute from
 * its parents. This module mirrors those rules for the admin screens, the storefront and the tests, so
 * a selection filters the same way everywhere — and nothing here knows what a T-shirt, a phone cover or
 * a cup is.
 */

/** Every capability a product type can declare. A new one is a key here, never a migration. */
export const PRODUCT_CAPABILITY_KEYS = [
  "supports_customization",
  "supports_editor",
  "supports_mockup",
  "supports_3d_preview",
  "supports_variants",
  "supports_inventory",
  "supports_print_areas",
  "supports_svg",
  "supports_image_upload",
  "supports_multiple_views",
  "supports_custom_dimensions",
] as const;

export type ProductCapabilityKey = (typeof PRODUCT_CAPABILITY_KEYS)[number];
export type ProductCapabilities = Partial<Record<ProductCapabilityKey, boolean>>;

/** The systems a product type can be wired into (the integration registry). */
export const INTEGRATION_TARGETS = [
  "website",
  "product_detail",
  "listing",
  "cart",
  "checkout",
  "pricing",
  "inventory",
  "editor",
  "mockup",
  "canvas",
  "orders",
  "admin",
  "preview",
] as const;

export type IntegrationTarget = (typeof INTEGRATION_TARGETS)[number];

/** Input types the attribute library offers; the value model is the same for all of them. */
export const ENGINE_INPUT_TYPES = [
  "dropdown",
  "single_select",
  "multi_select",
  "color_selector",
  "image_selector",
  "button_selector",
  "toggle",
  "text",
  "number",
] as const;

export type EngineInputType = (typeof ENGINE_INPUT_TYPES)[number];

/** Custom-field types (SQL/0015 section 5). */
export const ENGINE_FIELD_TYPES = [
  "text",
  "long_text",
  "number",
  "decimal",
  "boolean",
  "date",
  "dropdown",
  "multi_select",
  "image",
  "file",
  "url",
  "json",
] as const;

export type EngineFieldType = (typeof ENGINE_FIELD_TYPES)[number];

export type AttributeMode = "required" | "optional" | "hidden";
export type AvailabilityStatus = "Available" | "Out of Stock" | "Temporarily Unavailable" | "Disabled";

export type EngineValue = {
  id?: string;
  value: string;
  code?: string | null;
  hex?: string | null;
  imageUrl?: string | null;
  availability?: AvailabilityStatus;
  sortOrder?: number;
  enabled?: boolean;
  archivedAt?: string | null;
};

export type EngineAttribute = {
  id: string;
  key: string;
  label: string;
  inputType?: EngineInputType;
  displayType?: string;
  multiSelect?: boolean;
  defaultValue?: string | null;
  sortOrder?: number;
  mode?: AttributeMode;
  customerVisible?: boolean;
  values: EngineValue[];
};

export type CompatibilityRule = {
  id: string;
  /** Attribute key that decides, e.g. `material`. */
  parent: string;
  /** Attribute key being narrowed, e.g. `gsm`. */
  child: string;
  logic?: "and" | "or";
  mode?: "restrict" | "require" | "hide";
  enabled?: boolean;
  priority?: number;
  values: { side: "parent" | "child"; value: string; allowed?: boolean }[];
};

export type EngineSelection = Record<string, string | string[] | undefined>;

export type EnginePricing = {
  mode: "fixed" | "rule";
  basePriceKs?: number | null;
  basePriceUsd?: number | null;
  rounding?: "none" | "nearest_100" | "nearest_500" | "nearest_1000" | "ceil_100";
  exchangeRate?: number | null;
  convertCurrency?: boolean;
};

export type EnginePriceRule = {
  attribute: string;
  value: string;
  surchargeKs?: number;
  surchargeUsd?: number;
  enabled?: boolean;
};

export type EngineVariant = {
  id?: string;
  signature: string;
  sku?: string | null;
  status?: "active" | "inactive" | "out_of_stock" | "archived";
  options: Record<string, string>;
  priceKs?: number | null;
  priceUsd?: number | null;
  availability?: AvailabilityStatus;
  stockQuantity?: number | null;
  stockTracking?: boolean;
};

export type ReadinessStatus = "ready" | "warning" | "missing" | "unsupported" | "error";

export type ReadinessIssue = {
  area: string;
  status: ReadinessStatus;
  message: string;
};

/** A stable machine code from a display label: "Fabric Type" -> "fabric-type". */
export function engineCode(label: string): string {
  return label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The canonical variant fingerprint. Must match SQL `variant_signature`: sorted `key=value`, `|` joined. */
export function variantSignature(options: Record<string, string>): string {
  return Object.keys(options)
    .filter((key) => options[key] !== undefined && options[key] !== null && options[key] !== "")
    .sort()
    .map((key) => `${key}=${options[key]}`)
    .join("|");
}

/** A value is offered when it is enabled, not archived and not marked unavailable. */
export function valueIsOffered(value: EngineValue): boolean {
  if (value.enabled === false) return false;
  if (value.archivedAt) return false;
  return (value.availability ?? "Available") === "Available";
}

function selectedValues(selection: EngineSelection, key: string): string[] {
  const raw = selection[key];
  if (raw === undefined || raw === null || raw === "") return [];
  return Array.isArray(raw) ? raw.filter(Boolean) : [raw];
}

function ruleMatches(rule: CompatibilityRule, selection: EngineSelection): boolean {
  const parents = rule.values.filter((entry) => entry.side === "parent" && entry.allowed !== false);
  if (parents.length === 0) return false;
  const chosen = selectedValues(selection, rule.parent);
  if (chosen.length === 0) return false;
  const matches = parents.filter((entry) => chosen.includes(entry.value)).length;
  return (rule.logic ?? "and") === "or" ? matches > 0 : matches === parents.length;
}

/**
 * The values a child attribute may still offer for the current selection. A `restrict` rule keeps only
 * the values it lists, a `hide` rule removes the values it lists, and `require` never removes anything
 * (it only insists the attribute is answered).
 */
export function compatibleValues(
  attribute: EngineAttribute,
  rules: CompatibilityRule[],
  selection: EngineSelection,
): EngineValue[] {
  const offered = attribute.values.filter(valueIsOffered);
  const applicable = rules.filter(
    (rule) =>
      rule.enabled !== false &&
      rule.child === attribute.key &&
      rule.values.some((entry) => entry.side === "child"),
  );
  if (applicable.length === 0) return offered;

  return offered.filter((value) => {
    for (const rule of applicable) {
      if (!ruleMatches(rule, selection)) continue;
      const listed = rule.values.filter((entry) => entry.side === "child");
      const allowed = listed.filter((entry) => entry.allowed !== false).map((entry) => entry.value);
      const mode = rule.mode ?? "restrict";
      if (mode === "restrict" && !allowed.includes(value.value)) return false;
      if (mode === "hide" && allowed.includes(value.value)) return false;
    }
    return true;
  });
}

/** Drop a selection a rule no longer allows, so a changed parent never leaves a stale child behind. */
export function reconcileSelection(
  attributes: EngineAttribute[],
  rules: CompatibilityRule[],
  selection: EngineSelection,
): EngineSelection {
  const next: EngineSelection = { ...selection };
  for (const attribute of attributes) {
    const chosen = selectedValues(next, attribute.key);
    if (chosen.length === 0) continue;
    const allowed = new Set(compatibleValues(attribute, rules, next).map((value) => value.value));
    const kept = chosen.filter((value) => allowed.has(value));
    if (kept.length === 0) delete next[attribute.key];
    else next[attribute.key] = Array.isArray(next[attribute.key]) ? kept : kept[0];
  }
  return next;
}

export type CombinationOptions = {
  /** Stop after this many combinations, so a large matrix cannot freeze a screen. */
  limit?: number;
  /** Include combinations that leave an optional attribute unanswered (default true). */
  includeOptionalGaps?: boolean;
};

/**
 * Every valid combination of the product's attributes: only offered values, only values the rules still
 * allow, no duplicate signatures. Attributes are read in their own order (last fastest), which is the
 * order the price table and the variant list show.
 */
export function generateCombinations(
  attributes: EngineAttribute[],
  rules: CompatibilityRule[],
  options: CombinationOptions = {},
): Record<string, string>[] {
  const limit = options.limit ?? 5000;
  const ordered = attributes.filter((attribute) => (attribute.mode ?? "required") !== "hidden");
  let combinations: Record<string, string>[] = [{}];
  for (const attribute of ordered) {
    const next: Record<string, string>[] = [];
    for (const combination of combinations) {
      for (const value of compatibleValues(attribute, rules, combination)) {
        next.push({ ...combination, [attribute.key]: value.value });
        if (next.length >= limit) break;
      }
      if (next.length >= limit) break;
      if ((attribute.mode ?? "required") === "optional" && options.includeOptionalGaps !== false) {
        next.push({ ...combination });
      }
    }
    combinations = next.slice(0, limit);
    if (combinations.length === 0) break;
  }
  const seen = new Set<string>();
  return combinations.filter((combination) => {
    const signature = variantSignature(combination);
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
}

export function applyRounding(amount: number, rounding: EnginePricing["rounding"] = "none"): number {
  switch (rounding) {
    case "nearest_100":
      return Math.round(amount / 100) * 100;
    case "nearest_500":
      return Math.round(amount / 500) * 500;
    case "nearest_1000":
      return Math.round(amount / 1000) * 1000;
    case "ceil_100":
      return Math.ceil(amount / 100) * 100;
    default:
      return Math.round(amount);
  }
}

/**
 * What a variant costs. A fixed price always wins; otherwise Base + the surcharges of its own values.
 * The two currencies are computed independently and never converted unless the product enabled the
 * exchange-rate policy — the shop rejected silent conversion.
 */
export function resolveVariantPrice(input: {
  pricing: EnginePricing;
  options: Record<string, string>;
  rules?: EnginePriceRule[];
  fixed?: { priceKs?: number | null; priceUsd?: number | null };
}): { priceKs: number | null; priceUsd: number | null } {
  const fixedKs = input.fixed?.priceKs ?? null;
  const fixedUsd = input.fixed?.priceUsd ?? null;
  if (fixedKs !== null || fixedUsd !== null || input.pricing.mode !== "rule") {
    return { priceKs: fixedKs, priceUsd: fixedUsd };
  }
  const rules = (input.rules ?? []).filter((rule) => rule.enabled !== false);
  let ks = input.pricing.basePriceKs ?? 0;
  let usd = input.pricing.basePriceUsd ?? 0;
  for (const [attribute, value] of Object.entries(input.options)) {
    for (const rule of rules) {
      if (rule.attribute !== attribute || rule.value !== value) continue;
      ks += rule.surchargeKs ?? 0;
      usd += rule.surchargeUsd ?? 0;
    }
  }
  let priceKs: number | null = applyRounding(ks, input.pricing.rounding);
  let priceUsd: number | null = Math.round(usd * 100) / 100;
  const rate = input.pricing.exchangeRate;
  if (input.pricing.convertCurrency && rate && rate > 0) {
    if (priceKs !== null) priceUsd = Math.round((priceKs / rate) * 100) / 100;
    else if (priceUsd !== null) priceKs = Math.round(priceUsd * rate);
  }
  return { priceKs, priceUsd };
}

/** A variant is sellable only when it is active, priced in both currencies and available. */
export function variantIsSellable(variant: EngineVariant): boolean {
  if (variant.status && variant.status !== "active") return false;
  if (variant.priceKs === null || variant.priceKs === undefined) return false;
  if (variant.priceUsd === null || variant.priceUsd === undefined) return false;
  if ((variant.availability ?? "Available") !== "Available") return false;
  if (variant.stockTracking && (variant.stockQuantity ?? 0) <= 0) return false;
  return true;
}

export function productSupports(
  capabilities: ProductCapabilities | null | undefined,
  key: ProductCapabilityKey,
): boolean {
  return capabilities?.[key] === true;
}

/**
 * The readiness checker. Every area reports one status, so the publish screen can name what is missing
 * instead of failing silently. An editor capability that is switched off is `unsupported` (fine), not
 * `missing` (blocking).
 */
export function readinessReport(input: {
  product: { name?: string | null; status?: string | null; archivedAt?: string | null };
  capabilities?: ProductCapabilities | null;
  attributes?: EngineAttribute[];
  variants?: EngineVariant[];
  pricing?: EnginePricing | null;
  hasMockup?: boolean;
  editorConfigured?: boolean;
}): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];
  const capabilities = input.capabilities ?? {};
  const attributes = input.attributes ?? [];
  const variants = input.variants ?? [];

  if (!input.product.name?.trim()) {
    issues.push({ area: "product", status: "missing", message: "The product needs a name." });
  } else {
    issues.push({ area: "product", status: "ready", message: "Product information is complete." });
  }

  if (input.product.archivedAt) {
    issues.push({ area: "lifecycle", status: "warning", message: "An archived product cannot be published." });
  }

  const visible = attributes.filter((attribute) => (attribute.mode ?? "required") !== "hidden");
  const empty = visible.filter((attribute) => attribute.values.filter(valueIsOffered).length === 0);
  if (visible.length === 0) {
    issues.push({ area: "attributes", status: "missing", message: "Assign at least one attribute." });
  } else if (empty.length > 0) {
    issues.push({
      area: "attributes",
      status: "missing",
      message: `No offered value for ${empty.map((attribute) => attribute.label).join(", ")}.`,
    });
  } else {
    issues.push({ area: "attributes", status: "ready", message: `${visible.length} attributes are configured.` });
  }

  if (variants.length === 0) {
    issues.push({ area: "variants", status: "missing", message: "Generate the variants before publishing." });
  } else {
    const unpriced = variants.filter((variant) => !variant.priceKs || !variant.priceUsd);
    if (unpriced.length > 0) {
      issues.push({
        area: "pricing",
        status: "missing",
        message: `${unpriced.length} variants need both an MMK and a USD price.`,
      });
    } else {
      issues.push({ area: "pricing", status: "ready", message: "Every variant has both prices." });
    }
    const sellable = variants.filter(variantIsSellable).length;
    if (sellable === 0) {
      issues.push({ area: "variants", status: "warning", message: "No variant is sellable yet." });
    } else {
      issues.push({ area: "variants", status: "ready", message: `${sellable} sellable variants.` });
    }
  }

  if (capabilities.supports_inventory) {
    const short = variants.filter((variant) => variant.stockTracking && (variant.stockQuantity ?? 0) <= 0);
    if (short.length > 0) {
      issues.push({ area: "inventory", status: "warning", message: `${short.length} tracked variants are out of stock.` });
    } else {
      issues.push({ area: "inventory", status: "ready", message: "Stock tracking is configured." });
    }
  }

  if (capabilities.supports_editor) {
    if (!input.editorConfigured) {
      issues.push({ area: "editor", status: "missing", message: "The editor profile is not configured." });
    } else if (capabilities.supports_print_areas && !input.hasMockup) {
      issues.push({ area: "mockup", status: "missing", message: "A print area needs a mockup." });
    } else {
      issues.push({ area: "editor", status: "ready", message: "The editor can load this product." });
    }
  } else {
    issues.push({ area: "editor", status: "unsupported", message: "This type is sold as shown; the editor stays off." });
  }

  return issues;
}

/** The blocking issues only; `unsupported` and `warning` never stop a publish. */
export function blockingIssues(issues: ReadinessIssue[]): ReadinessIssue[] {
  return issues.filter((issue) => issue.status === "missing" || issue.status === "error");
}

export function canPublish(issues: ReadinessIssue[]): boolean {
  return blockingIssues(issues).length === 0;
}
