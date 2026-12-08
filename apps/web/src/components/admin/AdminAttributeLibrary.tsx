"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, Eye, Info, Loader2, Plus, Save, SlidersHorizontal, TriangleAlert } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { AdminBadge, AdminButton, AdminCard, AdminCardHeader, AdminDrawer, AdminEmpty, AdminField, AdminInput, AdminSelect } from "@/components/admin/AdminUi";
import {
  archiveAttribute, loadAttributeUsage, loadAttributes, saveAttribute, saveAttributeValue,
  type ApiAttribute, type CatalogIssue,
} from "@/lib/catalog-client";

/**
 * The shared attribute library: one row per attribute, one row per value, both stored in Supabase.
 *
 * Deleting an attribute would break orders, prices and history, so the screen offers **archive** and shows
 * what the change touches first (`attribute_usage`). An attribute that still prices a variant is refused
 * until the admin confirms the counts it was shown.
 */

const INPUT_TYPES = [
  { value: "dropdown", label: "Dropdown" },
  { value: "color_selector", label: "Colour swatches" },
  { value: "button_group", label: "Buttons" },
  { value: "checkbox", label: "Checkbox" },
  { value: "radio", label: "Radio" },
  { value: "size_chart", label: "Size chart" },
  { value: "text_input", label: "Text" },
  { value: "number_input", label: "Number" },
  { value: "image_selector", label: "Images" },
];

type Usage = Record<string, number>;

function usageSentence(usage: Usage): string {
  const parts: string[] = [];
  if (usage.products) parts.push(`${usage.products} product${usage.products === 1 ? "" : "s"}`);
  if (usage.values) parts.push(`${usage.values} value${usage.values === 1 ? "" : "s"}`);
  if (usage.variants) parts.push(`${usage.variants} variant${usage.variants === 1 ? "" : "s"}`);
  if (usage.priced_variants) parts.push(`${usage.priced_variants} priced`);
  if (usage.priced_rows) parts.push(`${usage.priced_rows} price rule${usage.priced_rows === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : "Nothing uses it yet.";
}

export default function AdminAttributeLibrary() {
  const [rows, setRows] = useState<ApiAttribute[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [issues, setIssues] = useState<CatalogIssue[]>([]);
  const [draft, setDraft] = useState<{ label: string; key: string; inputType: string; required: boolean } | null>(null);
  const [valueDrafts, setValueDrafts] = useState<Record<string, string>>({});
  const [usage, setUsage] = useState<Record<string, Usage>>({});
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await loadAttributes();
    if (result.ok) {
      setRows(result.data.attributes);
      setNotice("");
    } else {
      setNotice(result.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the library arrives after mount; the first paint must match the server
    void load();
  }, [load]);

  async function addAttribute() {
    if (!draft) return;
    setSaving(true);
    const result = await saveAttribute({
      label: draft.label,
      key: draft.key || draft.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      inputType: draft.inputType,
      required: draft.required,
    });
    setSaving(false);
    if (!result.ok) {
      setIssues(result.issues.length ? result.issues : [{ field: "save", message: result.message }]);
      return;
    }
    setDraft(null);
    setIssues([]);
    await load();
    setNotice(`${result.data.attribute.label} added to the library.`);
  }

  async function addValue(attribute: ApiAttribute) {
    const value = (valueDrafts[attribute.id] ?? "").trim();
    if (!value) return;
    const result = await saveAttributeValue({ attributeId: attribute.id, value });
    if (!result.ok) {
      setNotice(result.issues[0]?.message ?? result.message);
      return;
    }
    setValueDrafts((current) => ({ ...current, [attribute.id]: "" }));
    await load();
    setNotice(`${value} added to ${attribute.label}.`);
  }

  async function toggleAttribute(attribute: ApiAttribute) {
    const result = await saveAttribute({ id: attribute.id, key: attribute.key, label: attribute.label, enabled: !attribute.enabled });
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    await load();
    setNotice(`${attribute.label} ${attribute.enabled ? "paused" : "enabled"}.`);
  }

  async function showUsage(attribute: ApiAttribute) {
    const result = await loadAttributeUsage(attribute.id);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setUsage((current) => ({ ...current, [attribute.id]: result.data.usage }));
  }

  async function archive(attribute: ApiAttribute) {
    if (confirmId !== attribute.id) {
      setConfirmId(attribute.id);
      await showUsage(attribute);
      return;
    }
    setConfirmId(null);
    const known = usage[attribute.id] ?? {};
    const needsForce = Boolean(known.variants || known.priced_variants || known.priced_rows);
    const result = await archiveAttribute(attribute.id, needsForce);
    if (!result.ok) {
      setNotice(`${result.message} Check the usage counts, then confirm again.`);
      return;
    }
    await load();
    setNotice(`${attribute.label} archived. Orders, prices and history keep their rows.`);
  }

  return (
    <AdminShell
      active="attribute-library"
      title="Attribute Library"
      description="The attributes and values every product prices from. Archive keeps the history readable; it never deletes."
    >
      <div className="space-y-4" data-attribute-library>
        <AdminCard>
          <AdminCardHeader
            title="Library"
            description="An attribute is offered to a product here once; the product screen decides which ones it sells."
            actions={
              <AdminButton onClick={() => { setDraft({ label: "", key: "", inputType: "dropdown", required: true }); setIssues([]); }} data-attribute-new>
                <Plus size={14} /> New attribute
              </AdminButton>
            }
          />
          {notice && (
            <p role="status" data-attribute-notice className="mb-3 rounded-lg border border-[#dfe5ea] bg-[#f6f8fa] px-3 py-2 text-[11px] text-[#43505d]">
              {notice}
            </p>
          )}
          {loading ? (
            <p className="flex items-center gap-2 py-6 text-[11px] text-[#6b7682]"><Loader2 size={14} className="animate-spin" /> Loading the library…</p>
          ) : rows.length === 0 ? (
            <AdminEmpty title="No attributes yet" description="Create one, or run SQL/0016 to bring the existing Size / Colour / Fabric attributes across." />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {rows.map((attribute) => {
                const counts = usage[attribute.id];
                const active = attribute.values.filter((value) => value.enabled && !value.archivedAt);
                return (
                  <section
                    key={attribute.id}
                    data-attribute-card={attribute.key}
                    className="rounded-xl border border-[#e6eaee] bg-white p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-[12px] font-bold text-[#1d2733]">{attribute.label}</h2>
                        <p className="font-mono text-[10px] text-[#7b8794]">{attribute.key} · {INPUT_TYPES.find((type) => type.value === attribute.inputType)?.label ?? attribute.inputType}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {attribute.archivedAt ? <AdminBadge tone="slate">Archived</AdminBadge> : attribute.enabled ? <AdminBadge tone="green">Enabled</AdminBadge> : <AdminBadge tone="amber">Paused</AdminBadge>}
                        <AdminBadge tone="slate">{active.length} values</AdminBadge>
                      </div>
                    </div>

                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {attribute.values.filter((value) => !value.archivedAt).map((value) => (
                        <li key={value.id} data-attribute-value={value.value}>
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] ${value.enabled ? "border-[#dbe6d2] bg-[#f7fbf3] text-[#3d5a2a]" : "border-[#e6eaee] bg-[#f7f8fa] text-[#8a939c]"}`}>
                            {value.hex && <span aria-hidden className="h-2.5 w-2.5 rounded-full border border-black/10" style={{ backgroundColor: value.hex }} />}
                            {value.value}
                            {value.availability !== "Available" && <span className="text-[9px] uppercase">{value.availability}</span>}
                          </span>
                        </li>
                      ))}
                      {attribute.values.filter((value) => !value.archivedAt).length === 0 && (
                        <li className="text-[10px] text-[#8a939c]">No values yet — the product screen cannot offer this attribute until it has one.</li>
                      )}
                    </ul>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <AdminInput
                        value={valueDrafts[attribute.id] ?? ""}
                        onChange={(event) => setValueDrafts((current) => ({ ...current, [attribute.id]: event.target.value }))}
                        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addValue(attribute); } }}
                        placeholder="Add a value (CVC, 180 GSM, Navy)"
                        aria-label={`Add a value to ${attribute.label}`}
                        data-attribute-value-input={attribute.key}
                        className="!w-[190px]"
                      />
                      <AdminButton variant="ghost" onClick={() => void addValue(attribute)} data-attribute-add-value={attribute.key}>
                        <Plus size={13} /> Add
                      </AdminButton>
                      <AdminButton variant="ghost" onClick={() => void showUsage(attribute)} data-attribute-usage={attribute.key}>
                        <Eye size={13} /> Usage
                      </AdminButton>
                      <AdminButton variant="ghost" onClick={() => void toggleAttribute(attribute)} data-attribute-toggle={attribute.key}>
                        {attribute.enabled ? "Pause" : "Enable"}
                      </AdminButton>
                      <AdminButton
                        variant="ghost"
                        onClick={() => void archive(attribute)}
                        data-attribute-archive={attribute.key}
                        aria-label={confirmId === attribute.id ? `Confirm archiving ${attribute.label}` : `Archive ${attribute.label}`}
                      >
                        <Archive size={13} />{confirmId === attribute.id ? "Confirm" : null}
                      </AdminButton>
                    </div>

                    {counts && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#f7f9fb] px-2.5 py-1.5 text-[10px] text-[#4a5663]" data-attribute-usage-counts={attribute.key}>
                        <Info size={12} className="mt-0.5 shrink-0" />
                        <span>{usageSentence(counts)}. An attribute that prices a variant is refused until you confirm.</span>
                      </p>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </AdminCard>

        <AdminDrawer open={Boolean(draft)} onClose={() => { setDraft(null); setIssues([]); }} title="New attribute">
          {draft && (
            <div className="space-y-3" data-attribute-form>
              <AdminField label="Label" hint="What the product page shows (Fabric Type).">
                <AdminInput value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} maxLength={60} />
              </AdminField>
              <AdminField label="Key" hint="Leave blank to derive it from the label.">
                <AdminInput value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} placeholder="fabric-type" />
              </AdminField>
              <AdminField label="Input type">
                <AdminSelect value={draft.inputType} onChange={(event) => setDraft({ ...draft, inputType: event.target.value })}>
                  {INPUT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </AdminSelect>
              </AdminField>
              <label className="flex items-center gap-2 text-[11px] text-[#33404d]">
                <input type="checkbox" className="[color-scheme:light] accent-[#4cae22]" checked={draft.required} onChange={(event) => setDraft({ ...draft, required: event.target.checked })} />
                The customer must choose a value
              </label>
              {issues.length > 0 && (
                <ul role="alert" data-attribute-issues className="space-y-1 rounded-lg border border-[#f2c9c9] bg-[#fff5f5] px-3 py-2 text-[11px] text-[#a63a3a]">
                  {issues.map((issue) => <li key={`${issue.field}-${issue.message}`} className="flex items-start gap-1.5"><TriangleAlert size={12} className="mt-0.5" />{issue.message}</li>)}
                </ul>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <AdminButton variant="ghost" onClick={() => { setDraft(null); setIssues([]); }}>Cancel</AdminButton>
                <AdminButton onClick={() => void addAttribute()} disabled={saving} data-attribute-save>
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Add attribute
                </AdminButton>
              </div>
            </div>
          )}
        </AdminDrawer>
        <p className="flex items-center gap-1.5 text-[10px] text-[#7b8794]"><SlidersHorizontal size={12} /> Values are the only thing a price row may reference; a value that is paused stops being offered.</p>
      </div>
    </AdminShell>
  );
}
