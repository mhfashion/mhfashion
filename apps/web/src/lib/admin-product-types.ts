import {
  POST_CATEGORIES, brandOf, productTypeIdFor, seedPriceForCategory, sizesForCategory, specPresetKeysForProduct,
  type AdminBrand, type AdminDemoData, type AdminProduct, type AdminProductCategory, type AdminProductType,
} from "@/lib/admin-demo-data";
import { variantRows } from "@/lib/pricing-variants";

/**
 * The rules behind Admin → Products, which adds a **type** of thing (T-Shirt, Cup, Bag, Phone Cover) rather
 * than one detailed catalogue row (owner decision 2026-12-08). Adding a type creates the one product row the
 * pricing engine needs, so Options & Prices has something to price; the screen itself keeps no product form.
 */
export const PRODUCT_TYPE_NAME_MIN = 2;
export const PRODUCT_TYPE_NAME_MAX = 32;

export type AdminProductTypeDraft = {
  id: string;
  name: string;
  brand: AdminBrand;
  category: AdminProductCategory;
  note: string;
};

export function productTypeSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export function emptyProductTypeDraft(brand: AdminBrand = "MH Fashion"): AdminProductTypeDraft {
  return { id: "", name: "", brand, category: "T-Shirt", note: "" };
}

export function productTypeDraftFrom(type: AdminProductType): AdminProductTypeDraft {
  return { id: type.id, name: type.name, brand: brandOf(type), category: type.category, note: type.note ?? "" };
}

/** Every rule in one pass, keyed to the field it belongs to. */
export function productTypeIssues(
  draft: AdminProductTypeDraft,
  types: AdminProductType[],
): Record<string, string> {
  const issues: Record<string, string> = {};
  const name = draft.name.trim();
  if (name.length < PRODUCT_TYPE_NAME_MIN) issues.name = "Give the type a name (2 characters or more).";
  else if (name.length > PRODUCT_TYPE_NAME_MAX) issues.name = `Keep the name under ${PRODUCT_TYPE_NAME_MAX} characters.`;
  else if (types.some((type) => type.id !== draft.id && brandOf(type) === draft.brand && type.name.toLowerCase() === name.toLowerCase())) {
    issues.name = `"${name}" is already a ${draft.brand} product type.`;
  }
  if (!POST_CATEGORIES.includes(draft.category)) issues.category = "Pick what this type is priced as.";
  return issues;
}

export type ProductTypeStats = {
  products: number;
  variants: number;
  priced: number;
  missing: number;
  live: number;
};

/** The work behind a type card: how many products, how many variants, how many still need a price. */
export function productTypeStats(data: AdminDemoData, type: AdminProductType): ProductTypeStats {
  const types = data.productTypes ?? [];
  const products = data.products.filter((product) => productTypeIdFor(product, types) === type.id);
  let variants = 0;
  let priced = 0;
  for (const product of products) {
    for (const row of variantRows(data, product)) {
      variants += 1;
      if ((row.priceKs ?? 0) > 0) priced += 1;
    }
  }
  return {
    products: products.length,
    variants,
    priced,
    missing: variants - priced,
    live: products.filter((product) => product.status === "Active").length,
  };
}

export function productTypeSearchText(type: AdminProductType, data: AdminDemoData): string {
  const types = data.productTypes ?? [];
  const names = data.products
    .filter((product) => productTypeIdFor(product, types) === type.id)
    .map((product) => product.name);
  return [type.name, brandOf(type), type.category, type.note ?? "", ...names].join(" ");
}

/**
 * One product row per type plus one price row per combination its preset sells, so Options & Prices opens
 * on a priced grid instead of a wall of Missing price. The dollar side stays null: it is typed, never guessed.
 */
function productForType(
  type: AdminProductType,
  now: string,
  chain: AdminDemoData["attributeChain"],
): { product: AdminProduct; prices: AdminDemoData["productPrices"] } {
  const sizes = sizesForCategory(type.category);
  const product: AdminProduct = {
    id: `product-${productTypeSlug(type.name) || type.id}`,
    name: type.name,
    category: type.category,
    typeId: type.id,
    brand: brandOf(type),
    designName: "",
    tags: [],
    fabric: "",
    gsm: null,
    priceKs: seedPriceForCategory(type.category, sizes[0]) ?? 0,
    sizes,
    status: "Draft",
    sizeChart: {},
  };
  const keys = specPresetKeysForProduct(product).filter((key) => key !== "size" && chain.some((attribute) => attribute.key === key));
  let combos: Record<string, string>[] = [{}];
  for (const key of keys) {
    const options = chain.find((attribute) => attribute.key === key)?.options ?? [];
    if (!options.length) continue;
    combos = combos.flatMap((combo) => options.map((option) => ({ ...combo, [key]: option })));
  }
  const prices = combos.flatMap((combo, index) => sizes.map((size) => ({
    productId: product.id,
    size,
    priceKs: (seedPriceForCategory(type.category, size) ?? 0) + index * 500,
    priceUsd: null,
    availability: "Available" as const,
    version: 1,
    updatedBy: "Admin",
    updatedAt: now,
    options: { ...combo, size },
  })));
  product.priceKs = Math.min(...prices.map((row) => row.priceKs));
  return { product, prices };
}

export function addProductType(
  data: AdminDemoData,
  draft: AdminProductTypeDraft,
  now: string,
): { data: AdminDemoData; type: AdminProductType | null; issues: Record<string, string> } {
  const types = data.productTypes ?? [];
  const issues = productTypeIssues(draft, types);
  if (Object.keys(issues).length) return { data, type: null, issues };
  const name = draft.name.trim();
  const type: AdminProductType = {
    id: `type-${productTypeSlug(draft.brand === "Nyein" ? `nyein-${name}` : name) || Date.now().toString(36)}`,
    name,
    brand: draft.brand,
    category: draft.category,
    note: draft.note.trim() || undefined,
    createdAt: now,
  };
  const { product, prices } = productForType(type, now, data.attributeChain);
  const chain = data.attributeChain.map((attribute) => attribute.key);
  return {
    data: {
      ...data,
      productTypes: [...types, type],
      products: [...data.products, product],
      productPrices: [...data.productPrices, ...prices],
      productPricingAttributes: {
        ...(data.productPricingAttributes ?? {}),
        [product.id]: specPresetKeysForProduct(product).filter((key) => key === "size" || chain.includes(key)),
      },
    },
    type,
    issues: {},
  };
}

export function renameProductType(
  data: AdminDemoData,
  draft: AdminProductTypeDraft,
): { data: AdminDemoData; issues: Record<string, string> } {
  const types = data.productTypes ?? [];
  const issues = productTypeIssues(draft, types);
  if (Object.keys(issues).length) return { data, issues };
  const name = draft.name.trim();
  const renamed: AdminProductType = {
    ...types.find((type) => type.id === draft.id)!,
    name,
    brand: draft.brand,
    category: draft.category,
    note: draft.note.trim() || undefined,
  };
  return {
    data: {
      ...data,
      productTypes: types.map((type) => (type.id === draft.id ? renamed : type)),
      products: data.products.map((product) => (
        productTypeIdFor(product, types) === draft.id ? { ...product, name } : product
      )),
    },
    issues: {},
  };
}

/**
 * Deleting a type takes the product rows and prices it created with it, so the owner is never stuck with a
 * type he cannot remove. An order that already carries one of those products is the one refusal: the paid
 * work must keep the product it names.
 */
export function removeProductType(
  data: AdminDemoData,
  id: string,
): { data: AdminDemoData; issues: string[] } {
  const types = data.productTypes ?? [];
  const type = types.find((entry) => entry.id === id);
  if (!type) return { data, issues: ["That type is not in the list."] };
  if (types.length === 1) return { data, issues: ["The shop needs at least one product type."] };

  const productIds = data.products.filter((product) => productTypeIdFor(product, types) === id).map((product) => product.id);
  const ordered = data.orders.filter((order) => order.items.some((item) => productIds.includes(item.productId)));
  if (ordered.length) {
    return {
      data,
      issues: [`${type.name} is on ${ordered.length} order${ordered.length === 1 ? "" : "s"} (${ordered[0].id}); it cannot be deleted.`],
    };
  }

  const stock = { ...data.stock };
  const pricingAttributes = { ...(data.productPricingAttributes ?? {}) };
  for (const productId of productIds) {
    delete stock[productId];
    delete pricingAttributes[productId];
  }
  return {
    data: {
      ...data,
      productTypes: types.filter((entry) => entry.id !== id),
      products: data.products.filter((product) => !productIds.includes(product.id)),
      productPrices: data.productPrices.filter((row) => !productIds.includes(row.productId)),
      stock,
      productPricingAttributes: pricingAttributes,
    },
    issues: [],
  };
}
