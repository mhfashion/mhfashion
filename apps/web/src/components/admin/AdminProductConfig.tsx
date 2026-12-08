"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Layers, Loader2, Save, ShieldCheck, SlidersHorizontal, TriangleAlert } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminButton, AdminCard, AdminCardHeader, AdminEmpty, AdminField, AdminSelect } from "@/components/admin/AdminUi";
import {
  adjustStock, generateVariants, loadAdminProducts, loadProductConfig, publishConfiguration,
  saveAssignments, saveRule,
  type ApiAssignment, type ApiAttribute, type ApiProductSummary, type ApiRule, type ApiStock,
  type ApiVariant, type CatalogIssue,
} from "@/lib/catalog-client";

/**
 * One product's configuration: the attributes it sells (and how each behaves) and the compatibility rules
 * between them. Both saves are database functions, so a change that would orphan a priced variant comes
 * back as a refusal with a count instead of half-applying.
 */

type AssignmentDraft = ApiAssignment & { selected: boolean };

function draftFromLibrary(library: ApiAttribute[], assignments: ApiAssignment[]): AssignmentDraft[] {
  const byKey = new Map(assignments.map((row) => [row.key, row]));
  const rows = library
    .filter((attribute) => !attribute.archivedAt)
    .map((attribute) => {
      const saved = byKey.get(attribute.key);
      return {
        attributeId: attribute.id,
        key: attribute.key,
        label: attribute.label,
        mode: saved?.mode ?? "required",
        sortOrder: saved?.sortOrder ?? attribute.sortOrder,
        defaultValue: saved?.defaultValue ?? null,
        customerVisible: saved?.customerVisible ?? true,
        values: attribute.values.filter((value) => value.enabled && !value.archivedAt).map((value) => value.value),
        selected: Boolean(saved),
      };
    });
  const known = new Set(rows.map((row) => row.key));
  for (const saved of assignments) {
    if (known.has(saved.key)) continue;
    rows.push({ ...saved, selected: true });
  }
  return rows.sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
}

export default function AdminProductConfig() {
  const [products, setProducts] = useState<ApiProductSummary[]>([]);
  const [productId, setProductId] = useState("");
  const [assignments, setAssignments] = useState<AssignmentDraft[]>([]);
  const [rules, setRules] = useState<ApiRule[]>([]);
  const [variants, setVariants] = useState<ApiVariant[]>([]);
  const [stock, setStock] = useState<ApiStock[]>([]);
  const [stockError, setStockError] = useState<string | null>(null);
  const [stockDrafts, setStockDrafts] = useState<Record<string, { delta: string; reason: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [issues, setIssues] = useState<CatalogIssue[]>([]);
  const [parent, setParent] = useState("");
  const [child, setChild] = useState("");
  const [mode, setMode] = useState<"restrict" | "require" | "hide">("restrict");
  const [logic, setLogic] = useState<"and" | "or">("and");
  const [allowed, setAllowed] = useState<Record<string, boolean>>({});

  const loadProducts = useCallback(async () => {
    const result = await loadAdminProducts();
    if (result.ok) setProducts(result.data.products);
    else setNotice(result.message);
    setLoading(false);
  }, []);

  const loadConfig = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    const result = await loadProductConfig(id);
    if (!result.ok) {
      setNotice(result.message);
      setLoading(false);
      return;
    }
    setAssignments(draftFromLibrary(result.data.library, result.data.assignments));
    setRules(result.data.rules);
    setVariants(result.data.variants);
    setStock(result.data.stock);
    setStockError(result.data.stockError);
    setParent("");
    setChild("");
    setAllowed({});
    setNotice("");
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the product list arrives after mount
    void loadProducts();
  }, [loadProducts]);

  const selected = assignments.filter((row) => row.selected);
  const parentRow = selected.find((row) => row.key === parent) ?? null;
  const childRow = selected.find((row) => row.key === child) ?? null;

  const pairRules = useMemo(
    () => rules.filter((rule) => rule.parent === parent && rule.child === child),
    [rules, parent, child],
  );

  function update(key: string, patch: Partial<AssignmentDraft>) {
    setAssignments((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function persist() {
    if (!productId) return;
    setSaving(true);
    const result = await saveAssignments(
      productId,
      selected.map((row, index) => ({
        key: row.key,
        mode: row.mode,
        sortOrder: index * 10,
        defaultValue: row.defaultValue,
        customerVisible: row.customerVisible,
      })),
    );
    setSaving(false);
    if (!result.ok) {
      setIssues(result.issues.length ? result.issues : [{ field: "save", message: result.message }]);
      return;
    }
    setIssues([]);
    setNotice(`${result.data.applied} attributes saved. The product page shows them in this order.`);
    await loadConfig(productId);
  }

  async function applyStock(variant: ApiVariant) {
    const draft = stockDrafts[variant.id] ?? { delta: "", reason: "restock" };
    const delta = Number(draft.delta);
    if (!Number.isInteger(delta) || delta === 0) {
      setIssues([{ field: "stock", message: "Type a whole number of pieces to add or remove (10 or -3)." }]);
      return;
    }
    setSaving(true);
    const result = await adjustStock(variant.id, delta, draft.reason);
    setSaving(false);
    if (!result.ok) {
      setIssues(result.issues.length ? result.issues : [{ field: "stock", message: result.message }]);
      return;
    }
    setIssues([]);
    setStockDrafts((current) => ({ ...current, [variant.id]: { delta: "", reason: draft.reason } }));
    setNotice(`Stock is now ${result.data.stockQuantity} for ${Object.values(variant.options).join(" / ") || variant.signature}.`);
    await loadConfig(productId);
  }

  async function generate() {
    if (!productId) return;
    setSaving(true);
    const result = await generateVariants(productId);
    setSaving(false);
    if (!result.ok) {
      setIssues([{ field: "variants", message: result.message }]);
      return;
    }
    setIssues([]);
    setNotice(`${result.data.created} variants created from the ticked attributes.`);
    await loadConfig(productId);
  }

  async function publish() {
    if (!productId) return;
    setSaving(true);
    const result = await publishConfiguration(productId);
    setSaving(false);
    if (!result.ok) {
      setIssues([{ field: "publish", message: result.message }]);
      return;
    }
    setIssues([]);
    setNotice(`Configuration published as version ${result.data.version}.`);
    await loadConfig(productId);
  }

  async function persistRule() {
    if (!productId || !parentRow || !childRow) return;
    setSaving(true);
    const values = [
      ...parentRow.values.map((value) => ({ side: "parent" as const, value, allowed: allowed[`p:${value}`] !== false })),
      ...childRow.values.map((value) => ({ side: "child" as const, value, allowed: allowed[`c:${value}`] !== false })),
    ];
    const result = await saveRule({ productId, parent, child, logic, mode, values });
    setSaving(false);
    if (!result.ok) {
      setIssues(result.issues.length ? result.issues : [{ field: "rule", message: result.message }]);
      return;
    }
    setIssues([]);
    setNotice(`${parentRow.label} → ${childRow.label} saved. Priced combinations outside the rule are refused.`);
    await loadConfig(productId);
    setParent(parentRow.key);
    setChild(childRow.key);
  }

  return (
    <AdminShell
      active="product-config"
      title="Product Configuration"
      description="Which attributes a product sells, how each behaves, and which combinations are allowed."
    >
      <div className="space-y-4" data-product-config>
        <AdminCard>
          <AdminCardHeader title="Product" description="Pick the catalogue product you are configuring." />
          <AdminField label="Catalogue product" hint="Read from Supabase; the browser demo products are not listed.">
            <AdminSelect
              value={productId}
              data-config-product
              onChange={(event) => {
                setProductId(event.target.value);
                void loadConfig(event.target.value);
              }}
            >
              <option value="">Choose a product…</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}{product.typeName ? ` · ${product.typeName}` : ""}{product.publicationStatus !== "published" ? " (draft)" : ""}
                </option>
              ))}
            </AdminSelect>
          </AdminField>
          {notice && (
            <p role="status" data-config-notice className="mt-3 rounded-lg border border-[#dfe5ea] bg-[#f6f8fa] px-3 py-2 text-[11px] text-[#43505d]">
              {notice}
            </p>
          )}
          {issues.length > 0 && (
            <ul role="alert" data-config-issues className="mt-3 space-y-1 rounded-lg border border-[#f2c9c9] bg-[#fff5f5] px-3 py-2 text-[11px] text-[#a63a3a]">
              {issues.map((issue) => (
                <li key={`${issue.field}-${issue.message}`} className="flex items-start gap-1.5"><TriangleAlert size={12} className="mt-0.5" />{issue.message}</li>
              ))}
            </ul>
          )}
        </AdminCard>

        {loading ? (
          <p className="flex items-center gap-2 px-1 py-4 text-[11px] text-[#6b7682]"><Loader2 size={14} className="animate-spin" /> Loading the configuration…</p>
        ) : !productId ? (
          <AdminEmpty title="Choose a product" description="The attribute assignment and the compatibility rules belong to one product." />
        ) : (
          <>
            <AdminCard>
              <AdminCardHeader
                title="Attributes this product sells"
                description="Tick an attribute, then choose how it behaves. The order here is the order on the product page."
                actions={
                  <AdminButton onClick={() => void persist()} disabled={saving} data-config-save>
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save assignment
                  </AdminButton>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-[11px]">
                  <thead className="text-[10px] uppercase tracking-wide text-[#7b8794]">
                    <tr>
                      <th className="py-2 pr-3">Sell</th>
                      <th className="py-2 pr-3">Attribute</th>
                      <th className="py-2 pr-3">Behaviour</th>
                      <th className="py-2 pr-3">Default</th>
                      <th className="py-2 pr-3">Shown</th>
                      <th className="py-2 pr-3">Values</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignments.map((row) => (
                      <tr key={row.key} data-config-attribute={row.key} className="border-t border-[#edf0f3]">
                        <td className="py-2 pr-3">
                          <input
                            type="checkbox"
                            className="[color-scheme:light] accent-[#4cae22]"
                            checked={row.selected}
                            onChange={(event) => update(row.key, { selected: event.target.checked })}
                            aria-label={`Sell ${row.label}`}
                          />
                        </td>
                        <td className="py-2 pr-3">
                          <span className="font-semibold text-[#1d2733]">{row.label}</span>
                          <span className="ml-1.5 font-mono text-[10px] text-[#7b8794]">{row.key}</span>
                        </td>
                        <td className="py-2 pr-3">
                          <AdminSelect
                            value={row.mode}
                            data-config-mode={row.key}
                            aria-label={`${row.label} behaviour`}
                            disabled={!row.selected}
                            onChange={(event) => update(row.key, { mode: event.target.value as AssignmentDraft["mode"] })}
                            className="!w-[130px]"
                          >
                            <option value="required">Required</option>
                            <option value="optional">Optional</option>
                            <option value="hidden">Hidden</option>
                          </AdminSelect>
                        </td>
                        <td className="py-2 pr-3">
                          <AdminSelect
                            value={row.defaultValue ?? ""}
                            aria-label={`${row.label} default`}
                            disabled={!row.selected || row.values.length === 0}
                            onChange={(event) => update(row.key, { defaultValue: event.target.value || null })}
                            className="!w-[130px]"
                          >
                            <option value="">No default</option>
                            {row.values.map((value) => <option key={value} value={value}>{value}</option>)}
                          </AdminSelect>
                        </td>
                        <td className="py-2 pr-3">
                          <input
                            type="checkbox"
                            className="[color-scheme:light] accent-[#4cae22]"
                            checked={row.customerVisible}
                            disabled={!row.selected}
                            onChange={(event) => update(row.key, { customerVisible: event.target.checked })}
                            aria-label={`Show ${row.label} to customers`}
                          />
                        </td>
                        <td className="py-2 pr-3 text-[10px] text-[#5c6873]">
                          {row.values.length ? row.values.slice(0, 6).join(", ") + (row.values.length > 6 ? "…" : "") : "no values yet"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {selected.length === 0 && (
                <p className="mt-2 text-[10px] text-[#8a939c]">Nothing ticked: the product falls back to the shop defaults until you save at least one attribute.</p>
              )}
            </AdminCard>

            <AdminCard>
              <AdminCardHeader
                title="Compatibility"
                description="Which parent values may sit beside which child values. Restrict hides the disallowed pairs on the product page and refuses a priced variant outside the rule."
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <AdminField label="Parent attribute">
                  <AdminSelect value={parent} data-config-parent onChange={(event) => { setParent(event.target.value); setAllowed({}); }}>
                    <option value="">Choose…</option>
                    {selected.map((row) => <option key={row.key} value={row.key}>{row.label}</option>)}
                  </AdminSelect>
                </AdminField>
                <AdminField label="Child attribute">
                  <AdminSelect value={child} data-config-child onChange={(event) => { setChild(event.target.value); setAllowed({}); }}>
                    <option value="">Choose…</option>
                    {selected.filter((row) => row.key !== parent).map((row) => <option key={row.key} value={row.key}>{row.label}</option>)}
                  </AdminSelect>
                </AdminField>
                <div className="grid grid-cols-2 gap-2">
                  <AdminField label="Logic">
                    <AdminSelect value={logic} onChange={(event) => setLogic(event.target.value === "or" ? "or" : "and")}>
                      <option value="and">All must match</option>
                      <option value="or">Any may match</option>
                    </AdminSelect>
                  </AdminField>
                  <AdminField label="When broken">
                    <AdminSelect value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
                      <option value="restrict">Restrict</option>
                      <option value="require">Require</option>
                      <option value="hide">Hide</option>
                    </AdminSelect>
                  </AdminField>
                </div>
              </div>

              {parentRow && childRow && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <fieldset className="rounded-xl border border-[#e6eaee] p-3">
                    <legend className="px-1 text-[10px] font-semibold uppercase tracking-wide text-[#6b7682]">{parentRow.label} values</legend>
                    <div className="grid gap-1.5">
                      {parentRow.values.map((value) => (
                        <label key={value} className="flex items-center gap-2 text-[11px]">
                          <input
                            type="checkbox"
                            className="[color-scheme:light] accent-[#4cae22]"
                            checked={allowed[`p:${value}`] !== false}
                            onChange={(event) => setAllowed((current) => ({ ...current, [`p:${value}`]: event.target.checked }))}
                            data-config-value={`parent:${value}`}
                          />
                          {value}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="rounded-xl border border-[#e6eaee] p-3">
                    <legend className="px-1 text-[10px] font-semibold uppercase tracking-wide text-[#6b7682]">{childRow.label} values</legend>
                    <div className="grid gap-1.5">
                      {childRow.values.map((value) => (
                        <label key={value} className="flex items-center gap-2 text-[11px]">
                          <input
                            type="checkbox"
                            className="[color-scheme:light] accent-[#4cae22]"
                            checked={allowed[`c:${value}`] !== false}
                            onChange={(event) => setAllowed((current) => ({ ...current, [`c:${value}`]: event.target.checked }))}
                            data-config-value={`child:${value}`}
                          />
                          {value}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] text-[#7b8794]">{pairRules.length ? `${pairRules.length} saved rule${pairRules.length === 1 ? "" : "s"} for this pair.` : "No rule for this pair yet."}</p>
                <AdminButton onClick={() => void persistRule()} disabled={saving || !parentRow || !childRow} data-config-rule-save>
                  <ShieldCheck size={14} /> Save rule
                </AdminButton>
              </div>

              {rules.length > 0 && (
                <ul className="mt-3 space-y-1" data-config-rules>
                  {rules.map((rule) => (
                    <li key={rule.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[#f7f9fb] px-2.5 py-1.5 text-[10px] text-[#4a5663]">
                      <AdminBadge tone="slate">{rule.mode}</AdminBadge>
                      <span className="font-semibold">{rule.parent}</span>
                      <span aria-hidden>→</span>
                      <span className="font-semibold">{rule.child}</span>
                      <span className="text-[#7b8794]">{rule.logic === "and" ? "all must match" : "any may match"}</span>
                      <span className="flex items-center gap-1 text-[#3d5a2a]"><Check size={11} />{rule.values.filter((value) => value.allowed).length} allowed</span>
                    </li>
                  ))}
                </ul>
              )}
            </AdminCard>

            <AdminCard>
              <AdminCardHeader
                title="Variants"
                description="One row per sellable combination. Generate reads the ticked attributes; publish makes this configuration the live version."
                actions={
                  <div className="flex gap-1.5">
                    <AdminButton variant="ghost" onClick={() => void generate()} disabled={saving} data-config-generate>
                      {saving ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />} Generate
                    </AdminButton>
                    <AdminButton onClick={() => void publish()} disabled={saving} data-config-publish>
                      <ShieldCheck size={14} /> Publish
                    </AdminButton>
                  </div>
                }
              />
              {variants.length === 0 ? (
                <AdminEmpty title="No variants yet" description="Generate them from the attributes this product sells, then price them in the Price Table." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-[11px]">
                    <thead className="text-[10px] uppercase tracking-wide text-[#7b8794]">
                      <tr>
                        <th className="py-2 pr-3">Combination</th>
                        <th className="py-2 pr-3">SKU</th>
                        <th className="py-2 pr-3">Price (Ks)</th>
                        <th className="py-2 pr-3">Price (USD)</th>
                        <th className="py-2 pr-3">Availability</th>
                      </tr>
                    </thead>
                    <tbody>
                      {variants.map((variant) => (
                        <tr key={variant.id} data-config-variant={variant.signature} className="border-t border-[#edf0f3]">
                          <td className="py-2 pr-3 text-[#1d2733]">
                            {Object.entries(variant.options).map(([key, value]) => `${key}: ${value}`).join(" · ") || variant.signature}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[10px] text-[#5c6873]">{variant.sku ?? "—"}</td>
                          <td className="py-2 pr-3">{variant.priceKs === null ? <span className="text-[#a63a3a]">Missing</span> : variant.priceKs.toLocaleString()}</td>
                          <td className="py-2 pr-3">{variant.priceUsd === null ? <span className="text-[#a63a3a]">Missing</span> : variant.priceUsd.toFixed(2)}</td>
                          <td className="py-2 pr-3">{variant.availability}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminCard>

            <AdminCard>
              <AdminCardHeader
                title="Stock"
                description="The level lives on the variant; every change writes an inventory movement, so the history explains the number."
              />
              {stockError === "stock-not-installed" ? (
                <p role="status" data-config-stock-missing className="rounded-lg border border-[#f0e0bd] bg-[#fdf8ec] px-3 py-2 text-[11px] text-[#7a5a13]">
                  Stock needs `SQL/0017_variant_stock.sql`. Run it in the Supabase SQL Editor, then reload this screen.
                </p>
              ) : stockError ? (
                <p role="alert" className="rounded-lg border border-[#f2c9c9] bg-[#fff5f5] px-3 py-2 text-[11px] text-[#a63a3a]">{stockError}</p>
              ) : variants.length === 0 ? (
                <AdminEmpty title="Nothing to stock yet" description="Generate the variants first; each one gets its own level." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-[11px]">
                    <thead className="text-[10px] uppercase tracking-wide text-[#7b8794]">
                      <tr>
                        <th className="py-2 pr-3">Combination</th>
                        <th className="py-2 pr-3">On hand</th>
                        <th className="py-2 pr-3">Change</th>
                        <th className="py-2 pr-3">Reason</th>
                        <th className="py-2 text-right">Apply</th>
                      </tr>
                    </thead>
                    <tbody>
                      {variants.map((variant) => {
                        const level = stock.find((row) => row.id === variant.id);
                        const draft = stockDrafts[variant.id] ?? { delta: "", reason: "restock" };
                        return (
                          <tr key={`stock-${variant.id}`} data-config-stock={variant.signature} className="border-t border-[#edf0f3]">
                            <td className="py-2 pr-3 text-[#1d2733]">
                              {Object.values(variant.options).join(" / ") || variant.signature}
                            </td>
                            <td className="py-2 pr-3">
                              {level ? (
                                <span className={level.tracking && level.stockQuantity <= 0 ? "font-semibold text-[#a63a3a]" : "font-semibold"}>
                                  {level.tracking ? level.stockQuantity : "Not tracked"}
                                </span>
                              ) : "—"}
                            </td>
                            <td className="py-2 pr-3">
                              <input
                                type="number"
                                value={draft.delta}
                                onChange={(event) => setStockDrafts((current) => ({ ...current, [variant.id]: { ...draft, delta: event.target.value } }))}
                                placeholder="10 or -3"
                                aria-label={`Change stock for ${Object.values(variant.options).join(" ") || variant.signature}`}
                                data-config-stock-delta={variant.signature}
                                className="h-7 w-[80px] rounded-md border border-[#dfe4e9] bg-white px-2 text-[11px]"
                              />
                            </td>
                            <td className="py-2 pr-3">
                              <AdminSelect
                                value={draft.reason}
                                aria-label={`Stock reason for ${Object.values(variant.options).join(" ") || variant.signature}`}
                                onChange={(event) => setStockDrafts((current) => ({ ...current, [variant.id]: { ...draft, reason: event.target.value } }))}
                                className="!w-[120px]"
                              >
                                <option value="restock">Restock</option>
                                <option value="adjustment">Adjustment</option>
                                <option value="return">Return</option>
                                <option value="sale">Sale</option>
                                <option value="cancellation">Cancellation</option>
                                <option value="correction">Correction</option>
                              </AdminSelect>
                            </td>
                            <td className="py-2 text-right">
                              <AdminButton variant="ghost" onClick={() => void applyStock(variant)} disabled={saving} data-config-stock-apply={variant.signature}>
                                Apply
                              </AdminButton>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminCard>
          </>
        )}
        <p className="flex items-center gap-1.5 text-[10px] text-[#7b8794]">
          <SlidersHorizontal size={12} /> Saves go through `save_product_attributes` and `save_compatibility_rule`; a change that would orphan a priced variant is refused with a count.
        </p>
      </div>
    </AdminShell>
  );
}
