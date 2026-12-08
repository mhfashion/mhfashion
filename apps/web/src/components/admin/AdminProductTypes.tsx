"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, Boxes, Loader2, Pencil, Plus, Save, TriangleAlert } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminButton, AdminCard, AdminCardHeader, AdminDrawer, AdminEmpty, AdminField, AdminInput, AdminSelect } from "@/components/admin/AdminUi";
import {
  archiveProductType, loadProductTypes, saveProductType,
  type ApiProductType, type CatalogIssue,
} from "@/lib/catalog-client";

/**
 * Product types are rows, not a TypeScript union: this screen is how the shop adds a hoodie, a cap or a
 * category nobody has thought of yet, with the capabilities the storefront and the editor read.
 */
const CAPABILITIES: { key: string; label: string }[] = [
  { key: "supports_customization", label: "Customer can design it" },
  { key: "supports_editor", label: "Opens in the editor" },
  { key: "supports_mockup", label: "Shows a mockup" },
  { key: "supports_3d_preview", label: "3D preview" },
  { key: "supports_variants", label: "Sold in variants" },
  { key: "supports_inventory", label: "Stock is tracked" },
  { key: "supports_print_areas", label: "Has print areas" },
  { key: "supports_svg", label: "Accepts SVG artwork" },
  { key: "supports_image_upload", label: "Accepts a photo" },
  { key: "supports_multiple_views", label: "Multiple views" },
  { key: "supports_custom_dimensions", label: "Custom size" },
];

type Draft = {
  id?: string;
  code: string;
  name: string;
  description: string;
  displayOrder: number;
  pricingMode: "fixed" | "rule";
  capabilities: Record<string, boolean>;
};

function emptyDraft(): Draft {
  const capabilities: Record<string, boolean> = {};
  for (const entry of CAPABILITIES) capabilities[entry.key] = false;
  capabilities.supports_variants = true;
  capabilities.supports_inventory = true;
  return { code: "", name: "", description: "", displayOrder: 0, pricingMode: "fixed", capabilities };
}

function draftFrom(row: ApiProductType): Draft {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? "",
    displayOrder: row.displayOrder,
    pricingMode: row.pricingMode,
    capabilities: { ...row.capabilities },
  };
}

function localIssues(draft: Draft): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  if (!draft.name.trim()) issues.push({ field: "name", message: "A product type needs a name." });
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(draft.code.trim())) {
    issues.push({ field: "code", message: "The code is lower-case letters, digits and dashes (cap, kids-t-shirt)." });
  }
  return issues;
}

export default function AdminProductTypes() {
  const [rows, setRows] = useState<ApiProductType[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [issues, setIssues] = useState<CatalogIssue[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await loadProductTypes();
    if (result.ok) {
      setRows(result.data.productTypes);
      setNotice("");
    } else {
      setNotice(result.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the catalogue arrives after mount; the first paint must match the server
    void load();
  }, [load]);

  async function save() {
    if (!draft) return;
    const problems = localIssues(draft);
    setIssues(problems);
    if (problems.length) return;
    setSaving(true);
    const result = await saveProductType({
      id: draft.id,
      code: draft.code.trim(),
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      displayOrder: draft.displayOrder,
      pricingMode: draft.pricingMode,
      capabilities: draft.capabilities,
    });
    setSaving(false);
    if (!result.ok) {
      setIssues(result.issues.length ? result.issues : [{ field: "save", message: result.message }]);
      return;
    }
    setDraft(null);
    setIssues([]);
    await load();
    setNotice(`${result.data.productType.name} saved.`);
  }

  async function archive(row: ApiProductType) {
    if (confirmId !== row.id) {
      setConfirmId(row.id);
      return;
    }
    setConfirmId(null);
    const result = await archiveProductType(row.id);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    await load();
    setNotice(`${row.name} archived. It stays readable for orders and history.`);
  }

  return (
    <AdminShell active="product-types" title="Product Types" description="Manage the product types the catalogue sells, and the capabilities each one unlocks.">
      <div className="space-y-4" data-product-types>
        <AdminCard>
          <AdminCardHeader
            title="Types the shop sells"
            description="A type carries the capabilities the storefront and the editor read, and the pricing mode the Price Table uses."
            actions={
              <AdminButton onClick={() => { setDraft(emptyDraft()); setIssues([]); }} data-product-type-new>
                <Plus size={14} /> New type
              </AdminButton>
            }
          />
          {notice && (
            <p role="status" data-product-type-notice className="mb-3 rounded-lg border border-[#dfe5ea] bg-[#f6f8fa] px-3 py-2 text-[11px] text-[#43505d]">
              {notice}
            </p>
          )}
          {loading ? (
            <p className="flex items-center gap-2 py-6 text-[11px] text-[#6b7682]"><Loader2 size={14} className="animate-spin" /> Loading the catalogue…</p>
          ) : rows.length === 0 ? (
            <AdminEmpty title="No product types yet" description="Create one, or run SQL/0015 to seed the ten the catalogue already sells." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[11px]">
                <thead className="text-[10px] uppercase tracking-wide text-[#7b8794]">
                  <tr>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Pricing</th>
                    <th className="py-2 pr-3">Capabilities</th>
                    <th className="py-2 pr-3">State</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const on = CAPABILITIES.filter((entry) => row.capabilities[entry.key]);
                    return (
                      <tr key={row.id} data-product-type-row={row.code} className="border-t border-[#edf0f3]">
                        <td className="py-2.5 pr-3 font-semibold text-[#1d2733]">{row.name}</td>
                        <td className="py-2.5 pr-3 font-mono text-[10px] text-[#5c6873]">{row.code}</td>
                        <td className="py-2.5 pr-3">{row.pricingMode === "rule" ? "Rule-based" : "Fixed price"}</td>
                        <td className="py-2.5 pr-3 text-[10px] text-[#5c6873]">{on.length} of {CAPABILITIES.length}</td>
                        <td className="py-2.5 pr-3">
                          {row.archivedAt ? <AdminBadge tone="slate">Archived</AdminBadge> : row.active ? <AdminBadge tone="green">Active</AdminBadge> : <AdminBadge tone="amber">Paused</AdminBadge>}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex gap-1.5">
                            <AdminButton variant="ghost" onClick={() => { setDraft(draftFrom(row)); setIssues([]); }} data-product-type-edit={row.code} aria-label={`Edit ${row.name}`}>
                              <Pencil size={13} />
                            </AdminButton>
                            <AdminButton
                              variant="ghost"
                              onClick={() => void archive(row)}
                              data-product-type-archive={row.code}
                              aria-label={confirmId === row.id ? `Confirm archiving ${row.name}` : `Archive ${row.name}`}
                            >
                              <Archive size={13} />{confirmId === row.id ? "Confirm" : null}
                            </AdminButton>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>

        <AdminDrawer open={Boolean(draft)} onClose={() => { setDraft(null); setIssues([]); }} title={draft?.id ? "Edit product type" : "New product type"}>
          {draft && (
            <div className="space-y-3" data-product-type-form>
              <AdminField label="Name" hint="What the admin and the shop call it.">
                <AdminInput value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={80} />
              </AdminField>
              <AdminField label="Code" hint="Stable machine name; it cannot be changed later without a migration.">
                <AdminInput value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} placeholder="kids-t-shirt" />
              </AdminField>
              <AdminField label="Description">
                <AdminInput value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
              </AdminField>
              <div className="grid grid-cols-2 gap-3">
                <AdminField label="Display order">
                  <AdminInput type="number" value={draft.displayOrder} onChange={(event) => setDraft({ ...draft, displayOrder: Number(event.target.value) || 0 })} />
                </AdminField>
                <AdminField label="Pricing mode" hint="Fixed reads a price row; rule computes base + surcharges.">
                  <AdminSelect value={draft.pricingMode} onChange={(event) => setDraft({ ...draft, pricingMode: event.target.value === "rule" ? "rule" : "fixed" })}>
                    <option value="fixed">Fixed price</option>
                    <option value="rule">Rule-based</option>
                  </AdminSelect>
                </AdminField>
              </div>
              <fieldset className="rounded-xl border border-[#e6eaee] p-3">
                <legend className="px-1 text-[10px] font-semibold uppercase tracking-wide text-[#6b7682]">Capabilities</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {CAPABILITIES.map((entry) => (
                    <label key={entry.key} className="flex items-center gap-2 text-[11px] text-[#33404d]">
                      <input
                        type="checkbox"
                        className="[color-scheme:light] accent-[#4cae22]"
                        checked={Boolean(draft.capabilities[entry.key])}
                        onChange={(event) => setDraft({ ...draft, capabilities: { ...draft.capabilities, [entry.key]: event.target.checked } })}
                        data-product-type-capability={entry.key}
                      />
                      {entry.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {issues.length > 0 && (
                <ul role="alert" data-product-type-issues className="space-y-1 rounded-lg border border-[#f2c9c9] bg-[#fff5f5] px-3 py-2 text-[11px] text-[#a63a3a]">
                  {issues.map((issue) => <li key={`${issue.field}-${issue.message}`} className="flex items-start gap-1.5"><TriangleAlert size={12} className="mt-0.5" />{issue.message}</li>)}
                </ul>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <AdminButton variant="ghost" onClick={() => { setDraft(null); setIssues([]); }}>Cancel</AdminButton>
                <AdminButton onClick={() => void save()} disabled={saving} data-product-type-save>
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save type
                </AdminButton>
              </div>
            </div>
          )}
        </AdminDrawer>
        <p className="flex items-center gap-1.5 text-[10px] text-[#7b8794]"><Boxes size={12} /> These rows live in Supabase; the storefront reads them through the catalogue API.</p>
      </div>
    </AdminShell>
  );
}
