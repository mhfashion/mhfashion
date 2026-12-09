"use client";

import { useMemo, useState } from "react";
import { Coffee, Crown, Plus, Save, Search, Shirt, ShoppingBag, Smartphone, Trash2, TriangleAlert, Volleyball } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminButton, AdminCard, AdminCardHeader, AdminEmpty } from "@/components/admin/AdminUi";
import { updateAdminData, useAdminDemoData } from "@/lib/admin-demo-store";
import {
  ADMIN_BRANDS, SPEC_PRESETS, brandOf, productTypeIdFor, specPresetForProduct,
  type AdminBrand, type AdminProduct, type AdminProductType,
} from "@/lib/admin-demo-data";
import { applyChainPatch } from "@/lib/admin-attributes";
import { productArtKind } from "@/components/ProductArtwork";
import { formatPriceInput, parsePriceInput } from "@/lib/pricing-combinations";
import {
  formatUsdInput, parseUsdInput, pricingAttributes, productAttributeKeys, setProductAttributes,
} from "@/lib/pricing-variants";
import {
  addSizeRow, deleteSizeRow, nextSizeRowOptions, saveSizeRowPrices, setSizeRowsAvailability, sizeTableColumns,
  sizeTableTitle, sizeTables, updateSizeRowOption,
  type SizeTableRow,
} from "@/lib/price-size-tables";

/**
 * One screen for "what does this product sell, and what does each combination cost".
 *
 * The old workspace split this over five screens (types, attributes, a library, a config screen and a
 * price sheet). It is one product at a time here: tick the options, see the combinations, type the
 * price of each. Everything else is a detail of those three answers.
 */

type Draft = { ks: string; usd: string; stock: string };

function productTypeName(entry: AdminProduct, types: AdminProductType[] | undefined): string {
  const list = types ?? [];
  const type = list.find((candidate) => candidate.id === productTypeIdFor(entry, list));
  return type ? `${brandOf(type)} ${type.name}` : entry.category;
}

/** The line a product belongs to; a product with no type record stays on the MH Fashion line. */
function productBrand(entry: AdminProduct, types: AdminProductType[] | undefined): AdminBrand {
  const list = types ?? [];
  const type = list.find((candidate) => candidate.id === productTypeIdFor(entry, list));
  return type ? brandOf(type) : "MH Fashion";
}

/** The product's own garment icon, so the strip reads like the shop's category row. */
const PRODUCT_ICONS = {
  tee: Shirt, polo: Shirt, jersey: Shirt, hoodie: Shirt,
  cap: Crown, cup: Coffee, bag: ShoppingBag, phone: Smartphone, ball: Volleyball,
} as const;

const rowStock = (row: SizeTableRow) => (row.stock ? String(row.stock.quantity) : "");

export default function AdminOptionsPricing() {
  const data = useAdminDemoData();
  const products = useMemo(
    () => [...data.products].sort((left, right) => left.name.localeCompare(right.name)),
    [data.products],
  );
  const [brand, setBrand] = useState<AdminBrand>("MH Fashion");
  const [productId, setProductId] = useState(() => products[0]?.id ?? "");
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [notice, setNotice] = useState("");
  const [issues, setIssues] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [adding, setAdding] = useState<{ size: string; options: Record<string, string> } | null>(null);
  const [confirmRow, setConfirmRow] = useState<string | null>(null);

  const types = data.productTypes;
  const typeLabel = (entry: AdminProduct) => {
    const type = (types ?? []).find((candidate) => candidate.id === productTypeIdFor(entry, types ?? []));
    return type ? `${brandOf(type)} · ${type.name}` : entry.category;
  };
  const brandFor = (entry: AdminProduct) => productBrand(entry, types);
  const productList = useMemo(() => {
    const term = productSearch.trim().toLowerCase();
    if (!term) return products;
    return products.filter((entry) => `${entry.name} ${entry.category} ${productTypeName(entry, types)}`.toLowerCase().includes(term));
  }, [products, productSearch, types]);
  const brandProducts = useMemo(() => productList.filter((entry) => productBrand(entry, types) === brand), [productList, brand, types]);
  const brandCounts = useMemo(() => ADMIN_BRANDS.map((entry) => ({
    ...entry,
    count: products.filter((candidate) => productBrand(candidate, types) === entry.id).length,
  })), [products, types]);
  // The chosen product follows the brand: switching to a line that does not hold it opens its first product.
  const product = useMemo(() => {
    const ofBrand = products.filter((entry) => productBrand(entry, types) === brand);
    if (ofBrand.length === 0) return undefined;
    return ofBrand.find((entry) => entry.id === productId) ?? ofBrand[0];
  }, [products, productId, brand, types]);
  const chain = useMemo(() => pricingAttributes(data), [data]);
  const ticked = useMemo(() => (product ? productAttributeKeys(data, product) : []), [data, product]);
  const tables = useMemo(() => (product ? sizeTables(data, product) : []), [data, product]);
  const columns = useMemo(() => (product ? sizeTableColumns(data, product) : []), [data, product]);
  const rows = useMemo(() => tables.flatMap((table) => table.rows), [tables]);
  // Only the attributes this product actually sells are shown; the rest of the chain is behind one toggle.
  const relevant = useMemo(() => {
    if (!product) return chain;
    const preset = new Set<string>(SPEC_PRESETS[specPresetForProduct(product)].keys);
    return chain.filter((attribute) => preset.has(attribute.key) || ticked.includes(attribute.key));
  }, [chain, product, ticked]);
  const shown = showAll ? chain : relevant;
  const hiddenCount = chain.length - relevant.length;

  const cell = (row: SizeTableRow): Draft =>
    draft[row.key] ?? { ks: formatPriceInput(row.priceKs), usd: formatUsdInput(row.priceUsd), stock: rowStock(row) };
  const isDirty = (row: SizeTableRow) => Boolean(draft[row.key]);

  function chooseProduct(id: string) {
    setProductId(id);
    setDraft({});
    setNotice("");
    setIssues([]);
    setAdding(null);
    setConfirmRow(null);
  }

  /** A line switch opens that line's first product, and drops the previous product's drafts. */
  function switchBrand(next: AdminBrand) {
    setBrand(next);
    const current = products.find((entry) => entry.id === productId);
    const first = products.find((entry) => brandFor(entry) === next);
    if (!first) return;
    if (!current || brandFor(current) !== next) chooseProduct(first.id);
  }

  function typeCell(row: SizeTableRow, field: keyof Draft, value: string) {
    setDraft((current) => ({ ...current, [row.key]: { ...cell(row), [field]: value } }));
    setNotice("");
  }

  /** A spec cell is a select: the row is re-keyed, so its typed prices follow it to the new key. */
  function changeRowOption(row: SizeTableRow, key: string, value: string) {
    if (!product) return;
    const result = updateSizeRowOption(data, product, row, key, value, "Admin", new Date().toISOString());
    setNotice("");
    if (result.issue || !result.key) {
      setIssues(result.issue ? [result.issue] : []);
      return;
    }
    setIssues([]);
    updateAdminData(() => result.data);
    if (result.key !== row.key) {
      setDraft((current) => {
        if (!current[row.key]) return current;
        const next = { ...current };
        next[result.key as string] = current[row.key];
        delete next[row.key];
        return next;
      });
      setConfirmRow((current) => (current === row.key ? null : current));
    }
  }

  function toggleOption(key: string) {
    if (!product) return;
    const next = ticked.includes(key) ? ticked.filter((entry) => entry !== key) : [...ticked, key];
    if (!next.includes("size")) next.push("size");
    updateAdminData((current) => setProductAttributes(current, product.id, next));
    setDraft({});
    setAdding(null);
    setNotice(`Options saved for ${product.name}.`);
  }

  function addValue(key: string, value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    const attribute = chain.find((entry) => entry.key === key);
    if (!attribute) return;
    if (attribute.options.some((option) => option.toLowerCase() === trimmed.toLowerCase())) {
      setIssues([`"${trimmed}" is already a ${attribute.label} option.`]);
      return;
    }
    const result = applyChainPatch(data, key as Parameters<typeof applyChainPatch>[1], {
      options: [...attribute.options, trimmed],
    });
    if (result.issues.length) {
      setIssues(result.issues);
      return;
    }
    updateAdminData(() => result.data);
    setIssues([]);
    setNotice(`${attribute.label} now offers "${trimmed}".`);
  }

  /** The size switch opens or closes every row of that table, and the shop follows at once. */
  function toggleSize(size: string, open: boolean) {
    if (!product) return;
    const table = tables.find((entry) => entry.size === size);
    if (!table) return;
    const result = setSizeRowsAvailability(data, product, table.rows, open ? "Available" : "Disabled", "Admin", new Date().toISOString());
    updateAdminData(() => result.data);
    setNotice(`${sizeTableTitle(size)} ${open ? "opened" : "closed"}${result.conflicts.length ? ` — ${result.conflicts.length} row${result.conflicts.length === 1 ? "" : "s"} changed elsewhere` : ""}.`);
    setDraft({});
  }

  function toggleRow(row: SizeTableRow, open: boolean) {
    if (!product) return;
    const result = setSizeRowsAvailability(data, product, [row], open ? "Available" : "Disabled", "Admin", new Date().toISOString());
    updateAdminData(() => result.data);
    setNotice(`${row.options.color ?? row.options.size ?? ""} ${open ? "opened" : "closed"}.`);
    setDraft({});
  }

  function confirmAdd(size: string) {
    if (!product || adding?.size !== size) return;
    const result = addSizeRow(data, product, size, adding.options, "Admin", new Date().toISOString());
    if (result.issue) {
      setIssues([result.issue]);
      return;
    }
    updateAdminData(() => result.data);
    setIssues([]);
    setAdding(null);
    setNotice(`Row added to ${sizeTableTitle(size)}. Type its prices, then Save.`);
  }

  function removeRow(row: SizeTableRow) {
    if (!product) return;
    updateAdminData((current) => deleteSizeRow(current, product, row));
    setConfirmRow(null);
    setDraft({});
    setNotice(`${row.options.color ?? row.options.size ?? ""} removed from ${sizeTableTitle(row.options.size ?? "")}.`);
  }

  function save() {
    if (!product) return;
    const patches: { row: SizeTableRow; priceKs: number | null; priceUsd: number | null; stock: SizeTableRow["stock"] }[] = [];
    const problems: string[] = [];
    for (const row of rows) {
      if (!isDirty(row)) continue;
      const current = cell(row);
      const ks = current.ks.trim() === "" ? null : parsePriceInput(current.ks);
      const usd = current.usd.trim() === "" ? null : parseUsdInput(current.usd);
      const stock = current.stock.trim() === "" ? null : Number(current.stock);
      if (ks && !ks.ok) problems.push(`${row.options.size ?? ""}: ${ks.error}`);
      if (usd && !usd.ok) problems.push(`${row.options.size ?? ""}: ${usd.error}`);
      if (stock !== null && (!Number.isInteger(stock) || stock < 0)) problems.push(`${row.options.size ?? ""}: stock must be a whole number, 0 or more.`);
      if (problems.length) continue;
      patches.push({
        row,
        priceKs: ks && ks.ok ? ks.value : null,
        priceUsd: usd && usd.ok ? usd.value : null,
        stock: row.stock || stock !== null
          ? { ...(row.stock ?? { tracking: true, lowThreshold: 5, restockQuantity: 10 }), quantity: stock ?? row.stock?.quantity ?? 0 }
          : null,
      });
    }
    if (problems.length) {
      setIssues(problems);
      return;
    }
    if (!patches.length) {
      setNotice("Nothing changed yet.");
      return;
    }
    const at = new Date().toISOString();
    updateAdminData((current) => patches.reduce(
      (next, patch) => saveSizeRowPrices(next, product, patch.row, patch, "Admin", at),
      current,
    ));
    setDraft({});
    setIssues([]);
    setNotice(`${patches.length} row${patches.length === 1 ? "" : "s"} saved.`);
  }

  const priced = rows.filter((row) => row.priceKs !== null && row.priceUsd !== null).length;
  const missing = rows.length - priced;

  return (
    <AdminShell
      active="pricing"
      title="Options & Prices"
      description="Pick a line, then a product; tick what it sells, then type the price of each combination."
    >
      <div className="space-y-3" data-options-pricing>
        <AdminCard>
          <AdminCardHeader
            title="Products"
            description="Pick a line, then its product. The product's tables sit right below."
          />
          <div role="tablist" aria-label="Brand" className="mb-3 flex flex-wrap items-center gap-1.5" data-options-brand-row>
            {brandCounts.map((entry) => {
              const selected = entry.id === brand;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-options-brand={entry.id}
                  onClick={() => switchBrand(entry.id)}
                  className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition-colors ${selected ? "border-[#4cae22] bg-[#4cae22] text-white" : "border-[#e6e9ed] bg-white text-[#38414c] hover:border-[#c9dfae]"}`}
                >
                  {entry.label}
                  <span className={`rounded-full px-1.5 text-[9px] ${selected ? "bg-white/25 text-white" : "bg-[#f1f4f7] text-[#7b8794]"}`}>{entry.count}</span>
                </button>
              );
            })}
          </div>
          <label className="mb-3 flex h-9 w-full max-w-[360px] items-center gap-2 rounded-full border border-[#e6e9ed] bg-[#f8f9fb] px-3 text-[#8c95a1] focus-within:border-[#a5d972] focus-within:bg-white">
            <Search size={14} className="shrink-0" />
            <input
              value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
              aria-label="Search products"
              placeholder="Search a product or a type..."
              className="min-w-0 flex-1 bg-transparent text-[11px] text-[#252c37] outline-none placeholder:text-[#9da5af]"
            />
          </label>
          <div data-options-product className="flex flex-wrap gap-1.5">
            {brandProducts.map((entry) => {
              const selected = entry.id === product?.id;
              const Icon = PRODUCT_ICONS[productArtKind(entry.category, entry.name)];
              return (
                <button
                  key={entry.id}
                  type="button"
                  data-options-product-item={entry.id}
                  aria-pressed={selected}
                  title={`${entry.name} · ${entry.sizes.length} size${entry.sizes.length === 1 ? "" : "s"}`}
                  onClick={() => chooseProduct(entry.id)}
                  className={`flex w-[92px] shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-2 transition-colors ${selected ? "bg-[#f3faee] ring-1 ring-[#bcd9a0]" : "hover:bg-[#fafbfc]"}`}
                >
                  <span className={`flex h-11 w-11 items-center justify-center rounded-full ${selected ? "bg-[#4cae22] text-white" : "bg-[#f1f4f7] text-[#3b4652]"}`}>
                    <Icon size={18} />
                  </span>
                  <span className={`w-full truncate text-center text-[9px] font-bold ${selected ? "text-[#2f6d1f]" : "text-[#202733]"}`}>{entry.name}</span>
                  <span className="text-[8px] text-[#8a939c]">{entry.sizes.length} size{entry.sizes.length === 1 ? "" : "s"}</span>
                </button>
              );
            })}
          </div>
          {brandProducts.length === 0 ? (
            <p className="py-2 text-[11px] text-[#5c6873]" data-options-empty>
              {productSearch.trim()
                ? "No product of this line matches. Clear the search to see the rest."
                : `${brand} has no product yet. Create one in Products and its icon appears here.`}
            </p>
          ) : null}
          <p className="mt-2 text-[11px] text-[#5c6873]" data-options-summary>
            {!product
              ? "No product yet."
              : `${product.name} · ${typeLabel(product)} · ${rows.length === 0
                ? "no row yet"
                : `${rows.length} row${rows.length === 1 ? "" : "s"} · ${priced} priced${missing ? ` · ${missing} missing a price` : ""}${tables.length ? ` · ${tables.map((table) => `${table.size} ${table.priced}/${table.rows.length}`).join(" · ")}` : ""}`}`}
          </p>
        </AdminCard>


        {notice && <p role="status" data-options-notice className="rounded-lg border border-[#d9e9c8] bg-[#f7fbf3] px-3 py-2 text-[11px] font-semibold text-[#3d5a2a]">{notice}</p>}
        {issues.length > 0 && (
          <ul role="alert" data-options-issues className="space-y-1 rounded-lg border border-[#f2c9c9] bg-[#fff5f5] px-3 py-2 text-[11px] text-[#a63a3a]">
            {issues.map((issue) => <li key={issue} className="flex items-start gap-1.5"><TriangleAlert size={12} className="mt-0.5" />{issue}</li>)}
          </ul>
        )}

        {!product ? null : (
        <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[12px] font-bold text-[#202733]">Prices</h2>
            <p className="text-[10px] text-[#7b8794]">
              One table per size. A row is a combination the shop sells in that size; both currencies are typed by hand.
            </p>
          </div>
          <AdminButton onClick={save} data-options-save><Save size={14} /> Save prices</AdminButton>
        </div>

        {!product ? (
          <AdminCard>
            <AdminEmpty title="No product on this line yet" description="Create one in Products and its icon, tables and prices appear here." />
          </AdminCard>
        ) : tables.length === 0 ? (
          <AdminCard>
            <AdminEmpty title="No size yet" description="Give the product a size in Products; each size gets its own table." />
          </AdminCard>
        ) : tables.map((table) => {
          const allOpen = table.rows.length > 0 && table.closed === 0;
          const next = nextSizeRowOptions(data, product, table.size);
          return (
            <AdminCard key={table.size} data-price-size-table={table.size}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-[12px] font-bold text-[#202733]">{sizeTableTitle(table.size)}</h3>
                  <span className="text-[10px] text-[#7b8794]">
                    {table.rows.length} row{table.rows.length === 1 ? "" : "s"} · {table.open} open
                    {table.missing ? ` · ${table.missing} missing a price` : ""}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allOpen}
                    aria-label={`${sizeTableTitle(table.size)} ${allOpen ? "open" : "closed"}`}
                    data-price-size-toggle={table.size}
                    onClick={() => toggleSize(table.size, !allOpen)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-bold transition-colors ${allOpen ? "border-[#4cae22] bg-[#eef8e6] text-[#3f8c22]" : "border-[#dfe4ea] bg-white text-[#7b8794]"}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${allOpen ? "bg-[#4cae22]" : "bg-[#c3cad2]"}`} />
                    {allOpen ? "Open" : "Closed"}
                  </button>
                  <AdminButton
                    compact
                    variant="secondary"
                    data-price-size-add={table.size}
                    disabled={!next}
                    onClick={() => next && setAdding({ size: table.size, options: next })}
                  >
                    <Plus size={12} /> Add row
                  </AdminButton>
                </div>
              </div>

              {table.rows.length === 0 ? (
                <p className="mt-3 text-[10px] text-[#8c95a1]">No row in this size yet. Add one to start pricing it.</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-[11px]">
                    <thead className="text-[10px] uppercase tracking-wide text-[#7b8794]">
                      <tr>
                        {columns.map((column) => <th key={column.key} className="py-2 pr-3">{column.label}</th>)}
                        <th className="py-2 pr-3">Price (Ks)</th>
                        <th className="py-2 pr-3">Price (USD)</th>
                        <th className="py-2 pr-3">Stock</th>
                        <th className="py-2 pr-3">Open</th>
                        <th className="py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((row) => {
                        const current = cell(row);
                        const ksInvalid = current.ks.trim() !== "" && !parsePriceInput(current.ks).ok;
                        const usdInvalid = current.usd.trim() !== "" && !parseUsdInput(current.usd).ok;
                        const open = row.availability === "Available";
                        return (
                          <tr key={row.key} data-options-row={row.key} className={`border-t border-[#edf0f3] ${isDirty(row) ? "bg-[#fbfdf7]" : ""} ${open ? "" : "opacity-60"}`}>
                            {columns.map((column) => (
                              <td key={column.key} className="py-1.5 pr-3 font-semibold text-[#333c49]">
                                <select
                                  value={row.options[column.key] ?? ""}
                                  onChange={(event) => changeRowOption(row, column.key, event.target.value)}
                                  aria-label={`${row.size} ${column.label} of this row`}
                                  data-options-row-option={`${row.key}:${column.key}`}
                                  title={`${column.label}: ${row.options[column.key] ?? "Any"}`}
                                  className={`h-8 w-full max-w-[150px] rounded-md border px-1.5 text-[11px] font-semibold outline-none ${row.options[column.key] ? "border-[#e6e9ed] bg-white text-[#333c49]" : "border-dashed border-[#cfd6dd] bg-white text-[#a2aab4]"}`}
                                >
                                  <option value="">Any</option>
                                  {column.options.map((option) => <option key={option} value={option}>{option}</option>)}
                                </select>
                              </td>
                            ))}
                            <td className="py-1.5 pr-3">
                              <input
                                inputMode="numeric"
                                value={current.ks}
                                onChange={(event) => typeCell(row, "ks", event.target.value)}
                                aria-invalid={ksInvalid || undefined}
                                aria-label={`${row.size} ${row.options.color ?? ""} price in Ks`.replace(/\s+/g, " ")}
                                placeholder={row.priceKs === null ? "Missing price" : undefined}
                                data-options-ks={row.key}
                                className={`h-8 w-24 rounded-md border px-2 text-right tabular-nums outline-none ${ksInvalid ? "border-[#e05252] bg-[#fdf1f1]" : "border-[#e6e9ed] bg-white"}`}
                              />
                            </td>
                            <td className="py-1.5 pr-3">
                              <input
                                inputMode="decimal"
                                value={current.usd}
                                onChange={(event) => typeCell(row, "usd", event.target.value)}
                                aria-invalid={usdInvalid || undefined}
                                aria-label={`${row.size} ${row.options.color ?? ""} price in USD`.replace(/\s+/g, " ")}
                                data-options-usd={row.key}
                                className={`h-8 w-20 rounded-md border px-2 text-right tabular-nums outline-none ${usdInvalid ? "border-[#e05252] bg-[#fdf1f1]" : "border-[#e6e9ed] bg-white"}`}
                              />
                            </td>
                            <td className="py-1.5 pr-3">
                              <input
                                inputMode="numeric"
                                value={current.stock}
                                onChange={(event) => typeCell(row, "stock", event.target.value)}
                                aria-label={`${row.size} stock`}
                                data-options-stock={row.key}
                                className="h-8 w-16 rounded-md border border-[#e6e9ed] bg-white px-2 text-right tabular-nums outline-none"
                              />
                            </td>
                            <td className="py-1.5 pr-3">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={open}
                                aria-label={`${row.options.color ?? row.size} ${open ? "open" : "closed"}`}
                                data-price-row-toggle={row.key}
                                onClick={() => toggleRow(row, !open)}
                                className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[9px] font-bold ${open ? "border-[#4cae22] bg-[#eef8e6] text-[#3f8c22]" : "border-[#dfe4ea] bg-white text-[#7b8794]"}`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${open ? "bg-[#4cae22]" : "bg-[#c3cad2]"}`} />
                                {open ? "Open" : "Closed"}
                              </button>
                            </td>
                            <td className="py-1.5 text-right">
                              <button
                                type="button"
                                data-price-row-delete={row.key}
                                aria-label={confirmRow === row.key ? `Confirm delete ${row.options.color ?? row.size}` : `Delete ${row.options.color ?? row.size}`}
                                onClick={() => (confirmRow === row.key ? removeRow(row) : setConfirmRow(row.key))}
                                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[9px] font-bold ${confirmRow === row.key ? "border-[#e05252] bg-[#fdf1f1] text-[#a63a3a]" : "border-[#e6e9ed] text-[#7b8794] hover:border-[#e05252] hover:text-[#a63a3a]"}`}
                              >
                                <Trash2 size={11} /> {confirmRow === row.key ? "Confirm" : ""}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {adding?.size === table.size ? (
                <div data-price-size-add-panel={table.size} className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-[#d9e9c8] bg-[#f7fbf3] p-2.5">
                  {columns.map((column) => (
                    <label key={column.key} className="min-w-[110px]">
                      <span className="mb-0.5 block text-[9px] font-bold uppercase tracking-wide text-[#7b8794]">{column.label}</span>
                      <select
                        value={adding.options[column.key] ?? column.options[0] ?? ""}
                        onChange={(event) => setAdding({ size: table.size, options: { ...adding.options, [column.key]: event.target.value } })}
                        data-price-add-option={column.key}
                        className="h-8 w-full rounded-md border border-[#e6e9ed] bg-white px-2 text-[11px] outline-none"
                      >
                        {column.options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    </label>
                  ))}
                  <AdminButton
                    data-price-add-confirm={table.size}
                    onClick={() => confirmAdd(table.size)}
                  >
                    <Plus size={12} /> Add
                  </AdminButton>
                  <AdminButton compact variant="secondary" data-price-add-cancel onClick={() => setAdding(null)}>Cancel</AdminButton>
                </div>
              ) : null}
            </AdminCard>
          );
        })}
        <AdminCard>
          <AdminCardHeader
            title="What this product sells"
            description="Tick an option to sell it. Its values are the ones the customer picks from."
          />
          <ul className="divide-y divide-[#eef0f3]">
            {shown.map((attribute) => {
              const on = ticked.includes(attribute.key);
              const isSize = attribute.key === "size";
              return (
                <li key={attribute.key} data-option-row={attribute.key} className="flex flex-wrap items-center gap-2 py-2">
                  <label className="flex w-[150px] shrink-0 items-center gap-2 text-[11px] font-bold text-[#202733]">
                    <input
                      type="checkbox"
                      className="[color-scheme:light] accent-[#4cae22]"
                      checked={on}
                      disabled={isSize}
                      onChange={() => toggleOption(attribute.key)}
                      aria-label={`Sell ${attribute.label}`}
                    />
                    {attribute.label}
                  </label>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                    {(isSize ? (product?.sizes ?? []) : attribute.options).map((option) => (
                      <span key={option} className="rounded-full bg-[#f2f5f8] px-2 py-0.5 text-[10px] font-semibold text-[#4a5663]">{option}</span>
                    ))}
                    {isSize ? (
                      <span className="text-[9px] text-[#8a939c]">from the product</span>
                    ) : (
                      <AddValue onAdd={(value) => addValue(attribute.key, value)} label={attribute.label} />
                    )}
                  </div>
                  {on ? <AdminBadge tone="green">Sold</AdminBadge> : <span className="text-[9px] text-[#a0a8b2]">not sold</span>}
                </li>
              );
            })}
          </ul>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAll((current) => !current)}
              data-options-more
              className="mt-2 text-[10px] font-semibold text-[#397d27] underline-offset-2 hover:underline"
            >
              {showAll ? "Show only this product's options" : `Show ${hiddenCount} more option${hiddenCount === 1 ? "" : "s"} (other product types)`}
            </button>
          )}
        </AdminCard>
        </>
        )}
      </div>
    </AdminShell>
  );
}

function AddValue({ onAdd, label }: { onAdd: (value: string) => void; label: string }) {
  const [value, setValue] = useState("");
  return (
    <form
      onSubmit={(event) => { event.preventDefault(); onAdd(value); setValue(""); }}
      className="flex items-center gap-1"
    >
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="add value"
        aria-label={`Add a ${label} value`}
        data-option-add={label}
        className="h-6 w-[86px] rounded-full border border-dashed border-[#cfd6dd] bg-white px-2 text-[10px] outline-none focus:border-[#8bcf4c]"
      />
      <button type="submit" aria-label={`Add ${label} value`} className="rounded-full border border-[#cfd6dd] p-0.5 text-[#5c6873] hover:border-[#8bcf4c] hover:text-[#397d27]"><Plus size={11} /></button>
    </form>
  );
}
