"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Package, Pencil, Plus, Search, Trash2 } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import {
  AdminBadge, AdminButton, AdminCard, AdminDrawer, AdminEmpty, AdminField, AdminInput, AdminSelect,
} from "@/components/admin/AdminUi";
import { updateAdminData, useAdminDemoData } from "@/lib/admin-demo-store";
import {
  ADMIN_BRANDS, POST_CATEGORIES, brandOf, productTypeIdFor,
  type AdminBrand, type AdminDemoData, type AdminProductCategory, type AdminProductType,
} from "@/lib/admin-demo-data";
import {
  PRODUCT_TYPE_NAME_MAX, addProductType, emptyProductTypeDraft, productTypeDraftFrom, productTypeIssues,
  productTypeSearchText, productTypeStats, removeProductType, renameProductType,
  type AdminProductTypeDraft,
} from "@/lib/admin-product-types";
import { matchesSearchQuery } from "@/lib/search-text";

/** The work a type card shows: its products, and how many of their variants still need a price. */
function TypeCard({
  type, data, onRename, onRemove, confirmId,
}: {
  type: AdminProductType;
  data: AdminDemoData;
  onRename: (type: AdminProductType) => void;
  onRemove: (type: AdminProductType) => void;
  confirmId: string | null;
}) {
  const stats = productTypeStats(data, type);
  const products = data.products.filter((product) => productTypeIdFor(product, data.productTypes ?? []) === type.id);
  return (
    <AdminCard className="flex flex-col p-3.5" >
      <div className="flex items-start gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eef1f5]"><Package size={16} className="text-[#5e6b77]" /></span>
        <span className="min-w-0 flex-1">
          <span data-product-type-name={type.id} className="block truncate text-[12px] font-bold text-[#303844]">{type.name}</span>
          <span className="mt-0.5 block text-[8px] font-semibold uppercase tracking-wide text-[#8c95a1]">priced as {type.category}</span>
        </span>
        <AdminBadge tone={stats.missing ? "amber" : "green"}>{stats.missing ? "Needs price" : "Priced"}</AdminBadge>
      </div>

      {type.note ? <p className="mt-2 text-[9px] text-[#7b8492]">{type.note}</p> : null}

      <dl className="mt-2.5 grid grid-cols-3 gap-1.5 text-center" data-product-type-stats={type.id}>
        {[
          ["Products", stats.products],
          ["Variants", stats.variants],
          ["Missing", stats.missing],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-lg bg-[#f7f9fb] px-1.5 py-1.5">
            <dt className="text-[8px] font-semibold uppercase tracking-wide text-[#919aa6]">{label}</dt>
            <dd className="text-[11px] font-black text-[#303844]">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-2 flex flex-wrap gap-1">
        {products.length
          ? products.map((product) => (
            <span key={product.id} data-product-type-product={product.id} className="rounded-full bg-[#eef1f5] px-1.5 py-0.5 text-[8px] font-bold text-[#4a5462]">{product.name}</span>
          ))
          : <span className="text-[8px] text-[#a2aab4]">No product rows yet.</span>}
      </div>

      <div className="mt-auto flex items-center gap-1.5 pt-3">
        <Link href="/admin/pricing" data-product-type-prices={type.id} className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#4cae22] px-2.5 text-[10px] font-bold text-white hover:bg-[#429a1d]">
          Prices <ArrowUpRight size={11} />
        </Link>
        <AdminButton compact variant="secondary" onClick={() => onRename(type)} data-product-type-edit={type.id} aria-label={`Rename ${type.name}`}><Pencil size={12} /> Rename</AdminButton>
        <AdminButton compact variant="danger" onClick={() => onRemove(type)} data-product-type-remove={type.id} aria-label={confirmId === type.id ? `Confirm delete ${type.name}` : `Delete ${type.name}`}>
          <Trash2 size={12} /> {confirmId === type.id ? "Confirm" : "Delete"}
        </AdminButton>
      </div>
    </AdminCard>
  );
}

export default function AdminProducts() {
  const data = useAdminDemoData();
  const types = useMemo(() => data.productTypes ?? [], [data.productTypes]);
  const [brand, setBrand] = useState<AdminBrand>("MH Fashion");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminProductTypeDraft | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [refusal, setRefusal] = useState("");

  const brandTypes = useMemo(() => types.filter((type) => brandOf(type) === brand), [types, brand]);
  const filtered = useMemo(() => brandTypes.filter((type) => matchesSearchQuery(productTypeSearchText(type, data), search)), [brandTypes, data, search]);
  const editing = editingId && editingId !== "new" ? types.find((type) => type.id === editingId) ?? null : null;

  function startCreate() {
    setEditingId("new");
    setDraft(emptyProductTypeDraft(brand));
    setIssues({});
    setRefusal("");
    setNotice("");
  }

  function startRename(type: AdminProductType) {
    setEditingId(type.id);
    setDraft(productTypeDraftFrom(type));
    setIssues({});
    setRefusal("");
    setNotice("");
  }

  function closeEditor() {
    setEditingId(null);
    setDraft(null);
    setIssues({});
  }

  function patch(next: Partial<AdminProductTypeDraft>) {
    setDraft((current) => (current ? { ...current, ...next } : current));
  }

  function save() {
    if (!draft) return;
    const now = new Date().toISOString();
    if (editing) {
      const result = renameProductType(data, draft);
      if (Object.keys(result.issues).length) {
        setIssues(result.issues);
        return;
      }
      updateAdminData(() => result.data);
      closeEditor();
      setNotice(`"${draft.name.trim()}" renamed.`);
      return;
    }
    const result = addProductType(data, draft, now);
    if (Object.keys(result.issues).length) {
      setIssues(result.issues);
      return;
    }
    updateAdminData(() => result.data);
    closeEditor();
    setNotice(`"${result.type?.name}" added. Its prices and options are set in Options & Prices.`);
  }

  function remove(type: AdminProductType) {
    if (confirmId !== type.id) {
      setConfirmId(type.id);
      setRefusal("");
      return;
    }
    const result = removeProductType(data, type.id);
    setConfirmId(null);
    if (result.issues.length) {
      setRefusal(result.issues[0]);
      return;
    }
    updateAdminData(() => result.data);
    setNotice(`"${type.name}" removed.`);
  }

  // Live rules: the Save button and the marks follow the draft, not only a failed save.
  const liveIssues = draft ? { ...issues, ...productTypeIssues(draft, types) } : issues;
  const issueList = Object.values(liveIssues);

  return (
    <AdminShell
      active="products"
      title="Product types"
      description="Two lines: MH Fashion and Nyein. A type (T-Shirt, Cup, Bag, Phone Cover) is priced in Options & Prices."
      actions={<AdminButton onClick={startCreate} data-product-type-new><Plus size={14} /> New product type</AdminButton>}
      search={(
        <label className="flex h-10 w-full max-w-[420px] items-center gap-2.5 rounded-full border border-[#e6e9ed] bg-[#f8f9fb] px-3.5 text-[#8c95a1] focus-within:border-[#a5d972] focus-within:bg-white">
          <Search size={16} className="shrink-0" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search product types" placeholder="Search a type or a product under it..." className="min-w-0 flex-1 bg-transparent text-[11px] text-[#252c37] outline-none placeholder:text-[#9da5af]" />
        </label>
      )}
    >
      <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Choose the shop line">
        {ADMIN_BRANDS.map((line) => {
          const count = types.filter((type) => brandOf(type) === line.id).length;
          return (
            <button
              key={line.id}
              type="button"
              data-product-type-brand={line.id}
              aria-pressed={brand === line.id}
              onClick={() => { setBrand(line.id); setConfirmId(null); setRefusal(""); }}
              className={`rounded-full border px-3 py-1.5 text-[10px] font-bold transition-colors ${brand === line.id ? "border-[#4cae22] bg-[#eef8e6] text-[#3f8c22]" : "border-[#e4e8ed] bg-white text-[#6c7683] hover:bg-[#f7f9fb]"}`}
            >
              {line.label} <span className="ml-1 text-[9px] opacity-70">{count}</span>
            </button>
          );
        })}
        <span className="self-center text-[9px] text-[#919aa6]">{ADMIN_BRANDS.find((line) => line.id === brand)?.note}</span>
      </div>

      {notice ? <p role="status" data-product-type-notice className="rounded-lg bg-[#f7fbf3] px-3 py-2 text-[10px] font-semibold text-[#4a6b33]">{notice}</p> : null}
      {refusal ? <p role="alert" data-product-type-refusal className="mt-2 rounded-lg bg-[#fdf1f1] px-3 py-2 text-[10px] font-semibold text-[#a63b3b]">{refusal}</p> : null}

      {filtered.length ? (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((type) => (
            <TypeCard
              key={type.id}
              type={type}
              data={data}
              confirmId={confirmId}
              onRename={startRename}
              onRemove={remove}
            />
          ))}
        </div>
      ) : (
        <AdminCard className="mt-3">
          <AdminEmpty
            title={search ? "No product type matches" : `No ${brand} product type yet`}
            description={search ? "Try another word, or add the type with “New product type”." : `Add the first ${brand} type with “New product type”.`}
          />
        </AdminCard>
      )}

      <AdminDrawer
        open={Boolean(draft)}
        title={editing ? `Rename ${editing.name}` : "New product type"}
        description="A name and what it is priced as. Sizes, options and prices are set in Options & Prices."
        onClose={closeEditor}
        footer={(
          <div className="flex items-center justify-end gap-2">
            <AdminButton variant="secondary" onClick={closeEditor}>Cancel</AdminButton>
            <AdminButton onClick={save} data-product-type-save disabled={issueList.length > 0}>{editing ? "Save name" : "Add type"}</AdminButton>
          </div>
        )}
      >
        {draft ? (
          <div className="flex flex-col gap-3">
            {issueList.length ? (
              <ul role="alert" data-product-type-issues className="flex flex-col gap-1 rounded-lg bg-[#fdf1f1] px-3 py-2 text-[9px] font-semibold text-[#a63b3b]">
                {issueList.map((issue) => <li key={issue}>{issue}</li>)}
              </ul>
            ) : null}
            <p data-product-type-brand-note className="rounded-lg bg-[#f7f9fb] px-3 py-2 text-[9px] font-semibold text-[#5e6b77]">
              {editing ? "Line" : "Adding to"} <strong>{draft.brand}</strong>
            </p>
            <AdminField label="Name" hint={`What the shop calls it, e.g. T-Shirt, Cup, Bag, Phone Cover. Up to ${PRODUCT_TYPE_NAME_MAX} characters.`}>
              <AdminInput
                value={draft.name}
                data-product-type-name-input
                aria-label="Type name"
                aria-invalid={Boolean(liveIssues.name)}
                placeholder="Phone Cover"
                onChange={(event) => patch({ name: event.target.value })}
              />
            </AdminField>
            <AdminField label="Priced as" hint="The sizes, options and price seed the engine uses for this type.">
              <AdminSelect
                value={draft.category}
                data-product-type-category
                aria-label="Priced as"
                aria-invalid={Boolean(liveIssues.category)}
                onChange={(event) => patch({ category: event.target.value as AdminProductCategory })}
              >
                {POST_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
              </AdminSelect>
            </AdminField>
            <AdminField label="Note" hint="Optional. One line for the shop, e.g. “soft-touch case, print wraps the edge”.">
              <AdminInput value={draft.note} data-product-type-note aria-label="Type note" onChange={(event) => patch({ note: event.target.value })} />
            </AdminField>
          </div>
        ) : null}
      </AdminDrawer>
    </AdminShell>
  );
}
