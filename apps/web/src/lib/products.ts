import { createClient } from "@supabase/supabase-js";
import type { ProductOptionGroup } from "./product-options";
import { optionGroupsFromEngine, optionKeyForAttributeName, type EngineOptionRow, type ProductOptionRule } from "./product-options";
import { rankSearchResults } from "./search-rank";
import { likePattern, normalizeSearchQuery, normalizeSearchText } from "./search-text";
import type { Product } from "./types";
import type { ProductVariantPrice } from "./variant-price";

// Server-side client — safe to use the anon key here since catalog data
// (products, pricing) has no RLS restriction; it's meant to be public.
function getServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return createClient(url, anonKey);
}

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
  is_new: boolean;
  product_type?: string | null;
  sub_brand?: string | null;
  is_customizable?: "full" | "partial" | "none" | null;
  /** Free words the owner types when posting the product; migration 0009 folds them into `search_text`. */
  tags?: string[] | null;
  /** The artwork the 3D mockup prints; migration 0014 adds the column. */
  design_svg_url?: string | null;
};

type AttributeLinkRow = { attribute_type_id: string };
type AttributeTypeRow = { id: string; name: string; display_order: number };
type AttributeValueRow = { attribute_type_id: string; value: string };

type PriceRangeRow = {
  product_id: string;
  price_min_ks: number;
  price_max_ks: number;
};

// product_price_ranges is a plain view (no FK to products), so PostgREST
// can't reliably auto-embed it in a single `select`. Fetch separately and
// merge in JS instead — simpler and works regardless of relationship
// detection.
async function getPriceRanges(productIds: string[]): Promise<Map<string, PriceRangeRow>> {
  if (productIds.length === 0) return new Map();
  const supabase = getServerSupabase();
  if (!supabase) return new Map();
  const { data, error } = await supabase
    .from("product_price_ranges")
    .select("product_id, price_min_ks, price_max_ks")
    .in("product_id", productIds);

  if (error) {
    console.error("getPriceRanges failed:", error.message);
    return new Map();
  }
  return new Map((data ?? []).map((r) => [r.product_id, r]));
}

function toProduct(row: ProductRow, ranges: Map<string, PriceRangeRow>): Product {
  const range = ranges.get(row.id);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    imageUrl: row.image_url ?? undefined,
    isNew: row.is_new,
    productType: row.product_type ?? undefined,
    tags: row.tags?.length ? row.tags : undefined,
    subBrand: row.sub_brand ?? undefined,
    isCustomizable: row.is_customizable ?? undefined,
    designSvgUrl: row.design_svg_url ?? undefined,
    priceMinKs: range?.price_min_ks ?? 0,
    priceMaxKs: range?.price_max_ks ?? 0,
  };
}

/**
 * The option boxes a post sells on, straight from the admin's ticked attributes. `null` means the
 * catalogue carries no attribute rows for this product, so the shop's defaults stand in.
 */
export async function getProductOptionGroups(productId: string): Promise<ProductOptionGroup[] | null> {
  const supabase = getServerSupabase();
  if (!supabase || !productId) return null;

  // The engine first: one call answers the product's attributes, their offered values and the legacy
  // rows, so a migrated catalogue and an un-migrated one both work (SQL/0016).
  const engine = await supabase.rpc("product_option_groups", { p_product_id: productId });
  if (!engine.error) {
    const groups = optionGroupsFromEngine(engine.data as EngineOptionRow[] | null);
    if (groups.length) return groups;
    return null;
  }

  const { data: links, error: linkError } = await supabase
    .from("product_attribute_types")
    .select("attribute_type_id")
    .eq("product_id", productId);
  if (linkError) {
    console.error("getProductOptionGroups failed:", linkError.message);
    return null;
  }
  const typeIds = ((links ?? []) as AttributeLinkRow[]).map((row) => row.attribute_type_id);
  if (!typeIds.length) return null;

  const [typesResult, valuesResult] = await Promise.all([
    supabase.from("attribute_types").select("id, name, display_order").in("id", typeIds),
    supabase.from("attribute_values").select("attribute_type_id, value").in("attribute_type_id", typeIds).order("created_at"),
  ]);
  if (typesResult.error || valuesResult.error) {
    console.error("getProductOptionGroups failed:", typesResult.error?.message ?? valuesResult.error?.message);
    return null;
  }

  const valuesByType = new Map<string, string[]>();
  for (const row of (valuesResult.data ?? []) as AttributeValueRow[]) {
    valuesByType.set(row.attribute_type_id, [...(valuesByType.get(row.attribute_type_id) ?? []), row.value]);
  }

  return ((typesResult.data ?? []) as AttributeTypeRow[])
    .sort((left, right) => left.display_order - right.display_order || left.name.localeCompare(right.name))
    .map((type) => ({
      key: optionKeyForAttributeName(type.name),
      label: type.name,
      options: valuesByType.get(type.id) ?? [],
    }));
}

export async function getNewArrivals(limit = 6): Promise<Product[]> {
  const supabase = getServerSupabase();
  if (!supabase) return [];
  const { data, error } = await withDesignColumn((columns) => supabase
    .from("products")
    .select(columns)
    .eq("is_new", true)
    .order("created_at", { ascending: false })
    .limit(limit));

  if (error) {
    console.error("getNewArrivals failed:", error.message);
    return [];
  }
  const rows = (data ?? []) as ProductRow[];
  const ranges = await getPriceRanges(rows.map((r) => r.id));
  return rows.map((r) => toProduct(r, ranges));
}

export async function getBestSellers(limit = 6): Promise<Product[]> {
  const supabase = getServerSupabase();
  if (!supabase) return [];
  // No sales-count metric yet — placeholder: non-"new" products, oldest first.
  const { data, error } = await withDesignColumn((columns) => supabase
    .from("products")
    .select(columns)
    .eq("is_new", false)
    .order("created_at", { ascending: true })
    .limit(limit));

  if (error) {
    console.error("getBestSellers failed:", error.message);
    return [];
  }
  const rows = (data ?? []) as ProductRow[];
  const ranges = await getPriceRanges(rows.map((r) => r.id));
  return rows.map((r) => toProduct(r, ranges));
}

export async function getAllProducts(limit = 60): Promise<Product[]> {
  const supabase = getServerSupabase();
  if (!supabase) return [];
  const { data, error } = await withDesignColumn((columns) => supabase
    .from("products")
    .select(columns)
    .order("created_at", { ascending: false })
    .limit(limit));

  if (error) {
    console.error("getAllProducts failed:", error.message);
    return [];
  }
  const rows = (data ?? []) as ProductRow[];
  const ranges = await getPriceRanges(rows.map((r) => r.id));
  return rows.map((r) => toProduct(r, ranges));
}

/**
 * PostgREST splits `or()` on commas and treats `%`, `_`, `*` and brackets as syntax, so a search
 * term is reduced to letters, digits, spaces and a few safe marks before it reaches the query.
 */
export { normalizeSearchQuery } from "./search-text";

/** The widest page a search fetches before ranking (Plan §17 S2: 80 rows in, 40 out). */
export const SEARCH_FETCH_LIMIT = 80;

const PRODUCT_COLUMNS_BASE = "id, name, slug, image_url, is_new, product_type, sub_brand, is_customizable";
/** `design_svg_url` arrives with migration 0014; PostgREST rejects an unknown column, so the retry matters. */
const PRODUCT_COLUMNS = `${PRODUCT_COLUMNS_BASE}, design_svg_url`;

type ProductListResult = { data: ProductRow[] | null; error: { code?: string; message?: string } | null };

function isMissingDesignColumn(error: { code?: string; message?: string } | null): boolean {
  return Boolean(error) && (error!.code === "42703" || /design_svg_url/i.test(error!.message ?? ""));
}

/**
 * A shop that has not run migration 0014 has no `design_svg_url`, and asking for it fails the whole
 * listing. The retry drops it, so the storefront keeps working between a deploy and a migration.
 */
async function withDesignColumn(
  build: (columns: string) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>,
): Promise<ProductListResult> {
  const run = async (columns: string): Promise<ProductListResult> => {
    const result = await build(columns);
    return { data: (result.data as ProductRow[] | null) ?? null, error: result.error };
  };
  const first = await run(PRODUCT_COLUMNS);
  if (isMissingDesignColumn(first.error)) return run(PRODUCT_COLUMNS_BASE);
  return first;
}

function isMissingSearchText(error: { code?: string; message?: string }): boolean {
  return error.code === "42703" || /search_text/i.test(error.message ?? "");
}

function isMissingTags(error: { code?: string; message?: string }): boolean {
  return error.code === "42703" || /tags/i.test(error.message ?? "");
}

export type SearchOutcome = {
  products: Product[];
  /** True when the exact search found nothing and these are the close matches a typo search returned. */
  approximate: boolean;
};

/**
 * Plan §17 S8: a search that found nothing is worth knowing about. The row holds the folded term and a
 * count — no user, no address — and the database drops it after 90 days. A shop that has not run migration
 * 0011 has no such function; the failure is expected and swallowed.
 */
export async function recordSearchMiss(term: string): Promise<void> {
  const client = getServerSupabase();
  if (!client) return;
  const folded = normalizeSearchText(term);
  if (folded.length < 2 || folded.length > 60) return;
  try {
    await client.rpc("record_search_miss", { p_term: folded });
  } catch (error) {
    console.warn("record_search_miss failed:", error);
  }
}

export async function searchProducts(query: string, limit = 40): Promise<Product[]> {
  return (await searchCatalog(query, limit)).products;
}

export async function searchCatalog(query: string, limit = 40): Promise<SearchOutcome> {
  const term = normalizeSearchQuery(query);
  const supabase = getServerSupabase();
  if (!supabase || term.length < 2) return { products: [], approximate: false };
  const pattern = likePattern(term);
  // Plan §17 S2: fetch a wider page than the answer, rank it here, return the best `limit`.
  const fetchLimit = Math.min(SEARCH_FETCH_LIMIT, Math.max(limit, limit * 2));
  // Migration 0009 puts every searchable field in `search_text` and adds `tags`; a shop that has not run it
  // yet still searches the three old columns without tags, so the storefront keeps working between a deploy
  // and the migration.
  const attempts: { columns: string; searchText: boolean }[] = [PRODUCT_COLUMNS, PRODUCT_COLUMNS_BASE].flatMap((columns) => [
    { columns: `${columns}, tags`, searchText: true },
    { columns, searchText: true },
    { columns: `${columns}, tags`, searchText: false },
    { columns, searchText: false },
  ]);
  let rows: ProductRow[] = [];
  let failure: { code?: string; message?: string } | null = null;
  for (const attempt of attempts) {
    const query = supabase.from("products").select(attempt.columns);
    const result = attempt.searchText
      ? await query.ilike("search_text", pattern).limit(fetchLimit)
      : await query.or(`name.ilike.${pattern},sub_brand.ilike.${pattern},product_type.ilike.${pattern}`).limit(fetchLimit);
    if (!result.error) {
      rows = (result.data ?? []) as unknown as ProductRow[];
      failure = null;
      break;
    }
    failure = result.error;
    if (!isMissingSearchText(result.error) && !isMissingTags(result.error) && !isMissingDesignColumn(result.error)) break;
  }

  if (failure) {
    console.error("searchProducts failed:", failure.message);
    return { products: [], approximate: false };
  }
  let approximate = false;
  // Plan §17 S3: nothing exact, so ask the trigram fallback. A shop that has not run migration 0010 has no
  // such function; the error is expected there and simply leaves the answer empty.
  if (!rows.length && term.length >= 3) {
    const fuzzy = await supabase.rpc("search_products_fuzzy", { p_term: term, p_limit: fetchLimit });
    if (!fuzzy.error && Array.isArray(fuzzy.data) && fuzzy.data.length) {
      rows = fuzzy.data as ProductRow[];
      approximate = true;
    }
  }
  const ranked = rankSearchResults(
    rows.map((row) => ({
      row,
      name: row.name,
      text: [row.name, row.sub_brand, row.product_type, row.slug, ...(row.tags ?? [])].filter(Boolean).join(" "),
      popularity: row.is_new ? 1 : 0,
    })),
    term,
    limit,
    { keepUnmatched: approximate },
  );
  const products = ranked.map((entry) => entry.row);
  const ranges = await getPriceRanges(products.map((r) => r.id));
  return { products: products.map((r) => toProduct(r, ranges)), approximate };
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const supabase = getServerSupabase();
  if (!supabase) return null;
  const { data, error } = await withDesignColumn((columns) => supabase
    .from("products")
    .select(columns)
    .eq("slug", slug));

  const row = data?.[0];
  if (error || !row) {
    if (error) console.error("getProductBySlug failed:", error.message);
    return null;
  }
  const [ranges, variants] = await Promise.all([getPriceRanges([row.id]), getProductVariants(row.id)]);
  return { ...toProduct(row, ranges), ...(variants.length ? { variants } : {}) };
}

/**
 * The variants the Price Table holds for a product, with both stored currencies. A product with no
 * rows comes back empty, so the shop falls back to its catalogue range instead of inventing a price.
 */
export async function getProductVariants(productId: string): Promise<ProductVariantPrice[]> {
  const supabase = getServerSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("product_variant_prices", { p_product_id: productId });
  if (error || !data) {
    if (error) console.error("product_variant_prices failed:", error.message);
    return [];
  }
  return (data as { signature: string; options: Record<string, string> | null; price_ks: number | null; price_usd: number | null; availability: string }[])
    .map((row) => ({
      signature: row.signature,
      options: row.options ?? {},
      size: row.options?.size ?? "",
      priceKs: row.price_ks,
      priceUsd: row.price_usd === null ? null : Number(row.price_usd),
      availability: row.availability,
    }));
}

/**
 * One round trip for several slugs, in the order asked. A post that names six products must not cost six
 * queries, and a slug the catalogue no longer holds simply comes back missing.
 */
export async function getProductsBySlugs(slugs: string[]): Promise<Product[]> {
  const wanted = [...new Set(slugs.map((slug) => slug.trim()).filter(Boolean))];
  if (wanted.length === 0) return [];
  const supabase = getServerSupabase();
  if (!supabase) return [];
  const { data, error } = await withDesignColumn((columns) => supabase
    .from("products")
    .select(columns)
    .in("slug", wanted));
  if (error || !data) {
    if (error) console.error("getProductsBySlugs failed:", error.message);
    return [];
  }
  const rows = data;
  const ranges = await getPriceRanges(rows.map((row) => row.id));
  const products = rows.map((row) => toProduct(row, ranges));
  return wanted.flatMap((slug) => products.filter((product) => product.slug === slug));
}

/**
 * Products of one catalogue line (the `sub_brand` column). Nyein is a ready-made line: it is
 * sold as shown, so those products never offer the design editor.
 */
export async function getProductsBySubBrand(subBrand: string, limit = 24): Promise<Product[]> {
  const supabase = getServerSupabase();
  if (!supabase) return [];
  const { data, error } = await withDesignColumn((columns) => supabase
    .from("products")
    .select(columns)
    .ilike("sub_brand", subBrand)
    .order("created_at", { ascending: false })
    .limit(limit));

  if (error) {
    console.error("getProductsBySubBrand failed:", error.message);
    return [];
  }
  const rows = (data ?? []) as ProductRow[];
  const ranges = await getPriceRanges(rows.map((r) => r.id));
  return rows.map((r) => toProduct(r, ranges));
}

/**
 * The compatibility rules the product page narrows its boxes with. One call answers the whole
 * configuration; a database without the engine simply has no rules, and the page shows every option.
 */
export async function getProductOptionRules(productId: string): Promise<ProductOptionRule[]> {
  const supabase = getServerSupabase();
  if (!supabase || !productId) return [];
  const { data, error } = await supabase.rpc("product_configuration", { p_product_id: productId });
  if (error || !data) {
    if (error) console.error("product_configuration failed:", error.message);
    return [];
  }
  const rules = (data as { rules?: unknown }).rules;
  if (!Array.isArray(rules)) return [];
  return (rules as { parent?: string; child?: string; logic?: string; mode?: string; values?: { side?: string; value?: string; allowed?: boolean }[] }[])
    .filter((rule) => typeof rule.parent === "string" && typeof rule.child === "string")
    .map((rule) => ({
      parent: String(rule.parent),
      child: String(rule.child),
      logic: rule.logic === "or" ? "or" : "and",
      mode: rule.mode ?? "restrict",
      values: (rule.values ?? []).map((entry) => ({
        side: entry.side === "parent" ? "parent" : "child",
        value: String(entry.value ?? ""),
        allowed: entry.allowed !== false,
      })),
    }));
}
