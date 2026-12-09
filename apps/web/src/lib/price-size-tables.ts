import {
  specPresetKeysForProduct,
  type AdminAvailability, type AdminDemoData, type AdminPriceHistoryEntry, type AdminProduct,
  type AdminProductPriceRow, type AdminStock, type AdminVariantStatus,
} from "@/lib/admin-demo-data";
import { isValidCombination, type PricingAttribute } from "@/lib/pricing-combinations";
import { DEFAULT_CASCADE_RULES } from "@/lib/attribute-rules";
import { pricingAttributes, productPricingAttributes } from "@/lib/pricing-variants";

/**
 * One table per size (owner, 2026-12-08): a T-shirt gets an "S size" table, an "M size" table and so on.
 * A table's columns are the product's spec — Print Method (DTF), Fabric Type, Knit Structure, MH Cuttings,
 * GSM, Color — and each row is one combination the shop sells in that size, with its own prices.
 *
 * The rows are the stored price rows, not the whole cartesian product: a row exists because someone added
 * it, and deleting it removes it. A table therefore shows what is actually on sale, and the shop's option
 * boxes follow the same rows.
 */

export type SizeTableRow = {
  /** `attr=value|…` over the table's own columns plus the size. */
  key: string;
  size: string;
  options: Record<string, string>;
  priceKs: number | null;
  priceUsd: number | null;
  availability: AdminAvailability;
  status: AdminVariantStatus;
  version: number;
  stock: AdminStock | null;
};

export type SizeTable = {
  size: string;
  rows: SizeTableRow[];
  open: number;
  closed: number;
  priced: number;
  missing: number;
  /** At least one row is open, so the customer is offered this size. */
  enabled: boolean;
};

/**
 * The columns of a table, in the order the owner reads them: Print Method (DTF), Fabric Type, Knit Structure,
 * MH Cuttings, GSM, Color. That is the product's spec preset order, not the attribute chain's order.
 */
export function sizeTableColumns(data: AdminDemoData, product: AdminProduct): PricingAttribute[] {
  const chain = pricingAttributes(data);
  const ofKey = (key: string) => chain.find((attribute) => attribute.key === key);
  const preset = specPresetKeysForProduct(product).filter((key) => key !== "size");
  const ordered: PricingAttribute[] = [];
  for (const key of preset) {
    const attribute = ofKey(key);
    if (!attribute) continue;
    ordered.push({
      key: attribute.key,
      label: attribute.label,
      options: attribute.key === "color" ? product.colors ?? [...attribute.options] : attribute.options,
    });
  }
  if (ordered.length) return ordered;
  return productPricingAttributes(data, product).filter((attribute) => attribute.key !== "size");
}

const tableKeys = (columns: readonly PricingAttribute[]) => [...columns.map((column) => column.key), "size"];

function rowKeyOf(options: Record<string, string>, size: string, keys: readonly string[]): string {
  return keys.map((key) => `${key}=${key === "size" ? size : options[key] ?? ""}`).join("|");
}

export function sizeTableRows(data: AdminDemoData, product: AdminProduct, size: string): SizeTableRow[] {
  const keys = tableKeys(sizeTableColumns(data, product));
  return data.productPrices
    .filter((row) => row.productId === product.id && row.size === size)
    .map((row) => ({
      key: rowKeyOf(row.options ?? {}, size, keys),
      size,
      options: { ...(row.options ?? {}) },
      priceKs: row.priceKs > 0 ? row.priceKs : null,
      priceUsd: row.priceUsd ?? null,
      availability: row.availability ?? "Available",
      status: row.status ?? "Active",
      version: row.version,
      stock: row.stock ?? null,
    }));
}

export function sizeTables(data: AdminDemoData, product: AdminProduct): SizeTable[] {
  return product.sizes.map((size) => {
    const rows = sizeTableRows(data, product, size);
    const open = rows.filter((row) => row.availability === "Available").length;
    const priced = rows.filter((row) => row.priceKs !== null && row.priceUsd !== null).length;
    return { size, rows, open, closed: rows.length - open, priced, missing: rows.length - priced, enabled: open > 0 };
  });
}

/** The first spec combination the table does not hold yet, so Add row can offer a starting point. */
export function nextSizeRowOptions(
  data: AdminDemoData,
  product: AdminProduct,
  size: string,
): Record<string, string> | null {
  const columns = sizeTableColumns(data, product);
  if (!columns.length || columns.some((column) => !column.options.length)) return null;
  const keys = tableKeys(columns);
  const taken = new Set(sizeTableRows(data, product, size).map((row) => row.key));
  const walk = (index: number, current: Record<string, string>): Record<string, string> | null => {
    if (index === columns.length) return taken.has(rowKeyOf(current, size, keys)) ? null : { ...current };
    for (const option of columns[index].options) {
      const next = walk(index + 1, { ...current, [columns[index].key]: option });
      if (next) return next;
    }
    return null;
  };
  return walk(0, {});
}

export type SizeRowResult = {
  data: AdminDemoData;
  key?: string;
  issue?: string;
};

function historyEntry(
  product: AdminProduct, options: Record<string, string>, size: string,
  previous: { priceKs: number | null; priceUsd: number | null; availability: AdminAvailability },
  next: { priceKs: number | null; priceUsd: number | null; availability: AdminAvailability },
  actor: string, at: string,
): AdminPriceHistoryEntry {
  return {
    id: `price-history-product-${product.id}-${size}-${at}-${Math.random().toString(36).slice(2, 7)}`,
    scopeKind: "product",
    scopeId: product.id,
    options: { ...options, size },
    oldPriceKs: previous.priceKs,
    newPriceKs: next.priceKs ?? 0,
    oldPriceUsd: previous.priceUsd,
    newPriceUsd: next.priceUsd,
    oldAvailability: previous.availability,
    newAvailability: next.availability,
    actor,
    at,
  };
}

/** Add row: one stored row for a combination the table does not hold, unpriced until the owner types it. */
export function addSizeRow(
  data: AdminDemoData,
  product: AdminProduct,
  size: string,
  options: Record<string, string>,
  actor: string,
  at: string,
): SizeRowResult {
  const keys = tableKeys(sizeTableColumns(data, product));
  const key = rowKeyOf(options, size, keys);
  if (sizeTableRows(data, product, size).some((row) => row.key === key)) {
    return { data, issue: "That combination already has a row in this size." };
  }
  const row: AdminProductPriceRow = {
    productId: product.id,
    size,
    priceKs: 0,
    priceUsd: null,
    availability: "Available",
    status: "Active",
    options: { ...options, size },
    version: 1,
    updatedBy: actor,
    updatedAt: at,
  };
  return {
    data: {
      ...data,
      productPrices: [...data.productPrices, row],
      priceHistory: [...data.priceHistory, historyEntry(
        product, options, size,
        { priceKs: null, priceUsd: null, availability: "Available" },
        { priceKs: null, priceUsd: null, availability: "Available" },
        actor, at,
      )],
    },
    key,
  };
}

/**
 * Edit one cell of a row: choose another Print Method / Fabric Type / Knit Structure / MH Cuttings / GSM /
 * Color for a combination that is already on sale. The price, stock and switch travel with the row; an
 * option the chain forbids, or one another row already holds, is refused and nothing is written.
 */
export function updateSizeRowOption(
  data: AdminDemoData,
  product: AdminProduct,
  row: SizeTableRow,
  key: string,
  value: string,
  actor: string,
  at: string,
): SizeRowResult {
  const columns = sizeTableColumns(data, product);
  const column = columns.find((entry) => entry.key === key);
  if (!column) return { data, issue: `${key} is not a column of this table.` };
  if (value && !column.options.includes(value)) {
    return { data, issue: `${value} is not one of the ${column.label} values.` };
  }
  const options: Record<string, string> = { ...row.options };
  if (value) options[key] = value;
  else delete options[key];
  delete options.size;
  if (!isValidCombination(options, data.attributeCascade ?? DEFAULT_CASCADE_RULES)) {
    return { data, issue: `${column.label} ${value} does not go with the row's other options.` };
  }
  const keys = tableKeys(columns);
  const nextKey = rowKeyOf(options, row.size, keys);
  if (sizeTableRows(data, product, row.size).some((entry) => entry.key === nextKey && entry.key !== row.key)) {
    return { data, issue: "That combination already has a row in this size." };
  }
  const previousKey = row.key;
  let matched = false;
  const productPrices = data.productPrices.map((entry) => {
    if (entry.productId !== product.id) return entry;
    if (rowKeyOf(entry.options ?? {}, entry.size, keys) !== previousKey) return entry;
    matched = true;
    return { ...entry, options: { ...options, size: row.size }, version: entry.version + 1, updatedBy: actor, updatedAt: at };
  });
  if (!matched) return { data, issue: "That row is no longer in the store. Reload the screen." };
  return {
    data: {
      ...data,
      productPrices,
      priceHistory: [...data.priceHistory, historyEntry(
        product, options, row.size,
        { priceKs: row.priceKs, priceUsd: row.priceUsd, availability: row.availability },
        { priceKs: row.priceKs, priceUsd: row.priceUsd, availability: row.availability },
        actor, at,
      )],
    },
    key: nextKey,
  };
}

/** Delete row: the combination is no longer sold, so the row and its price leave the store. */
export function deleteSizeRow(data: AdminDemoData, product: AdminProduct, row: SizeTableRow): AdminDemoData {
  const keys = tableKeys(sizeTableColumns(data, product));
  const key = rowKeyOf(row.options, row.size, keys);
  return {
    ...data,
    productPrices: data.productPrices.filter((entry) => !(
      entry.productId === product.id && rowKeyOf(entry.options ?? {}, entry.size, keys) === key
    )),
  };
}

/**
 * Open or close rows without touching their prices. Closing a size closes every row in it, and each switch
 * is recorded in the price history so the change is not invisible.
 */
export function setSizeRowsAvailability(
  data: AdminDemoData,
  product: AdminProduct,
  rows: readonly SizeTableRow[],
  availability: AdminAvailability,
  actor: string,
  at: string,
): { data: AdminDemoData; applied: number; conflicts: string[] } {
  const keys = tableKeys(sizeTableColumns(data, product));
  const wanted = new Set(rows.map((row) => rowKeyOf(row.options, row.size, keys)));
  const history: AdminPriceHistoryEntry[] = [];
  let applied = 0;
  const productPrices = data.productPrices.map((entry) => {
    if (entry.productId !== product.id) return entry;
    if (!wanted.has(rowKeyOf(entry.options ?? {}, entry.size, keys))) return entry;
    const current = entry.availability ?? "Available";
    if (current === availability) return entry;
    applied += 1;
    const price = { priceKs: entry.priceKs > 0 ? entry.priceKs : null, priceUsd: entry.priceUsd ?? null };
    history.push(historyEntry(product, entry.options ?? {}, entry.size,
      { ...price, availability: current }, { ...price, availability }, actor, at));
    return { ...entry, availability, version: entry.version + 1, updatedBy: actor, updatedAt: at };
  });
  if (!applied) return { data, applied: 0, conflicts: [] };
  return { data: { ...data, productPrices, priceHistory: [...data.priceHistory, ...history] }, applied, conflicts: [] };
}

export type SizePricePatch = {
  priceKs: number | null;
  priceUsd: number | null;
  stock: AdminStock | null;
};

/**
 * Write one table row's prices. The row is matched on the table's own columns plus the size, not on the
 * product's size-only pricing keys: two spec rows of one size share those keys, so the generic writer would
 * overwrite the first of them and turn the base row into a spec row.
 */
export function saveSizeRowPrices(
  data: AdminDemoData,
  product: AdminProduct,
  row: SizeTableRow,
  patch: SizePricePatch,
  actor: string,
  at: string,
): AdminDemoData {
  const keys = tableKeys(sizeTableColumns(data, product));
  const index = data.productPrices.findIndex((entry) => (
    entry.productId === product.id
    && entry.size === row.size
    && rowKeyOf(entry.options ?? {}, entry.size, keys) === row.key
  ));
  if (index === -1) return data;
  const previous = data.productPrices[index];
  const nextPriceKs = patch.priceKs ?? 0;
  const nextPriceUsd = patch.priceUsd ?? null;
  const stockChanged = JSON.stringify(patch.stock ?? null) !== JSON.stringify(previous.stock ?? null);
  if (nextPriceKs === previous.priceKs && nextPriceUsd === (previous.priceUsd ?? null) && !stockChanged) return data;
  const updated = {
    ...previous,
    priceKs: nextPriceKs,
    priceUsd: nextPriceUsd,
    stock: patch.stock ?? undefined,
    version: previous.version + 1,
    updatedBy: actor,
    updatedAt: at,
  };
  const productPrices = data.productPrices.map((entry, at2) => (at2 === index ? updated : entry));
  const sellable = productPrices
    .filter((entry) => entry.productId === product.id)
    .filter((entry) => (entry.availability ?? "Available") === "Available" && entry.priceKs > 0)
    .map((entry) => entry.priceKs);
  const products = sellable.length
    ? data.products.map((entry) => (entry.id === product.id ? { ...entry, priceKs: Math.min(...sellable) } : entry))
    : data.products;
  return {
    ...data,
    products,
    productPrices,
    priceHistory: [...data.priceHistory, historyEntry(
      product, previous.options ?? {}, previous.size,
      { priceKs: previous.priceKs > 0 ? previous.priceKs : null, priceUsd: previous.priceUsd ?? null, availability: previous.availability ?? "Available" },
      { priceKs: patch.priceKs, priceUsd: patch.priceUsd, availability: previous.availability ?? "Available" },
      actor, at,
    )],
  };
}

/** "S size", "One size", … — the table heading the owner asked for. */
export function sizeTableTitle(size: string): string {
  return /size/i.test(size) ? size : `${size} size`;
}
