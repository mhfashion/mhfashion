"use client";

import { Fragment, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, FileUp, Newspaper, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import {
  AdminBadge, AdminButton, AdminCard, AdminDrawer, AdminEmpty, AdminField,
  AdminInput, AdminSelect, AdminTextarea, type AdminTone,
} from "@/components/admin/AdminUi";
import { readAdminDemoData, updateAdminData, useAdminDemoData } from "@/lib/admin-demo-store";
import {
  POST_CATEGORIES, POST_TAG_LIMIT, POST_TAG_SUGGESTIONS, addPostTag, emptyTshirtPriceRow,
  formatAdminDate, formatKs, groupPostsByCategory, postTagErrors, postTagsText,
  reconcileTshirtPriceRows, removePostTag, removeTshirtPost, tshirtCombinationLabel,
  tshirtDraftAttributes, tshirtPostDraftFrom, tshirtPostFromDraft, tshirtPostFromPriceKs,
  upsertTshirtPost, validateTshirtPostDraft,
  type AdminPostStatus, type AdminPostTag, type AdminProductCategory, type AdminTshirtPost,
  type AdminTshirtPostAttributeKey, type AdminTshirtPostDraft,
} from "@/lib/admin-demo-data";
import { chainAsPostAttributes } from "@/lib/admin-attributes";
import { productAttributeKeys, syncPostPricing, variantRows } from "@/lib/pricing-variants";
import { GUIDE_STARTER_CATALOG } from "@/lib/guide-starter";
import { guideProductLinkSummary } from "@/lib/guide-products";
import { PostAssetUploadError, storePostSvg } from "@/lib/post-assets";
import { matchesSearchQuery } from "@/lib/search-text";

type PostTab = "guide" | "tshirt" | "nyein";

const TABS: { id: PostTab; label: string }[] = [
  { id: "guide", label: "Guide posts" },
  { id: "tshirt", label: "Product posts" },
  { id: "nyein", label: "Nyein posts" },
];

function isPostTab(value: string | null): value is PostTab {
  return value === "guide" || value === "tshirt" || value === "nyein";
}

const STATUSES: AdminPostStatus[] = ["Draft", "Published"];

const STATUS_TONES: Record<AdminPostStatus, AdminTone> = {
  Draft: "amber",
  Published: "green",
};

export default function AdminPosts() {
  const data = useAdminDemoData();
  const requestedTab = useSearchParams().get("tab");
  const [tab, setTab] = useState<PostTab>(isPostTab(requestedTab) ? requestedTab : "tshirt");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AdminPostStatus | "All">("All");
  const [categoryFilter, setCategoryFilter] = useState<AdminProductCategory | "All">("All");
  const [tagEn, setTagEn] = useState("");
  const [tagMy, setTagMy] = useState("");
  const [tagError, setTagError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminTshirtPostDraft | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [svgError, setSvgError] = useState<string | null>(null);
  const [uploadingSvg, setUploadingSvg] = useState(false);
  const [lastSvgFile, setLastSvgFile] = useState<File | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const query = search;
  const editing = editingId ? data.tshirtPosts.find((post) => post.id === editingId) ?? null : null;
  const filtered = useMemo(() => data.tshirtPosts.filter((post) => (
    (statusFilter === "All" || post.status === statusFilter)
    && (categoryFilter === "All" || post.category === categoryFilter)
    && matchesSearchQuery(`${post.title} ${post.description} ${post.category} ${postTagsText(post)}`, query)
  )), [data.tshirtPosts, statusFilter, categoryFilter, query]);
  const groups = useMemo(() => groupPostsByCategory(filtered, data.products), [filtered, data.products]);
  const guidePosts = GUIDE_STARTER_CATALOG.posts;
  const activeAttributes = draft ? tshirtDraftAttributes(draft) : [];

  /** A new post starts on the category's first product, so its specs match the Price Table at once. */
  function startCreate(category: AdminProductCategory = "T-Shirt") {
    setEditingId("new");
    const base = tshirtPostDraftFrom(undefined, chainAsPostAttributes(data));
    const product = data.products.find((entry) => entry.category === category) ?? null;
    if (!product) {
      setDraft({ ...base, category });
    } else {
      const keys = new Set(productAttributeKeys(data, product));
      const attributes = base.attributes.map((attribute) => ({
        ...attribute,
        enabled: attribute.key === "size" ? true : keys.has(attribute.key),
      }));
      const active = attributes.filter((attribute) => attribute.enabled && attribute.options.length > 0);
      setDraft({ ...base, category, productId: product.id, attributes, prices: reconcileTshirtPriceRows(active, base.prices) });
    }
    setErrors([]);
    setSvgError(null);
    setTagEn("");
    setTagMy("");
    setTagError("");
    setNotice("");
  }

  /** Picking the product this drop is sold as turns on exactly the specifications its Price Table prices. */
  function chooseProduct(productId: string) {
    if (!draft) return;
    const product = data.products.find((entry) => entry.id === productId);
    if (!product) {
      setDraft({ ...draft, productId: "" });
      return;
    }
    const keys = new Set(productAttributeKeys(data, product));
    const attributes = draft.attributes.map((attribute) => ({
      ...attribute,
      enabled: attribute.key === "size" ? true : keys.has(attribute.key),
    }));
    const active = attributes.filter((attribute) => attribute.enabled && attribute.options.length > 0);
    setDraft({
      ...draft,
      productId,
      attributes,
      prices: reconcileTshirtPriceRows(active, draft.prices),
    });
  }

  const linkedProduct = data.products.find((entry) => entry.id === draft?.productId) ?? null;
  const linkedRows = linkedProduct ? variantRows(data, linkedProduct) : [];
  const linkedMissingUsd = linkedRows.filter((row) => row.priceUsd === null).length;

  function startEdit(post: AdminTshirtPost) {
    setEditingId(post.id);
    setDraft(tshirtPostDraftFrom(post, chainAsPostAttributes(data)));
    setErrors([]);
    setSvgError(null);
    setTagEn("");
    setTagMy("");
    setTagError("");
    setNotice("");
  }

  function closeEditor() {
    setEditingId(null);
    setDraft(null);
    setErrors([]);
    setSvgError(null);
    setTagError("");
  }

  /** Changing the category drops a linked product that belongs to another category. */
  function chooseCategory(category: AdminProductCategory) {
    if (!draft) return;
    const product = data.products.find((entry) => entry.id === draft.productId);
    if (product && product.category !== category) {
      setDraft({ ...draft, category, productId: "" });
      return;
    }
    setDraft({ ...draft, category });
  }

  function attachTag(tag: AdminPostTag) {
    if (!draft) return;
    if (draft.tags.length >= POST_TAG_LIMIT) {
      setTagError(`A post carries up to ${POST_TAG_LIMIT} tags.`);
      return;
    }
    const found = postTagErrors(tag);
    if (found.length) {
      setTagError(found[0]);
      return;
    }
    setDraft({ ...draft, tags: addPostTag(draft.tags, tag) });
    setTagError("");
    setTagEn("");
    setTagMy("");
  }

  function save() {
    if (!draft) return;
    const found = validateTshirtPostDraft(draft);
    if (found.length) {
      setErrors(found);
      return;
    }
    const post = tshirtPostFromDraft(draft, editing ?? undefined);
    const current = readAdminDemoData();
    const saved = upsertTshirtPost(current, post);
    const sync = syncPostPricing(saved, {
      productId: post.productId,
      status: post.status,
      attributes: post.attributes.map((attribute) => ({
        key: attribute.key,
        label: attribute.label,
        options: attribute.options,
        enabled: attribute.options.length > 0 && draft.attributes.some((entry) => entry.key === attribute.key && entry.enabled),
      })),
      prices: post.prices.map((row) => ({ options: row.options, priceKs: row.priceKs })),
    });
    updateAdminData(() => sync.data);
    closeEditor();
    setNotice(post.status === "Published"
      ? (post.productId
        ? `Published and connected to the Price Table: ${sync.seeded} variant${sync.seeded === 1 ? "" : "s"} seeded${sync.issues.length ? ` — ${sync.issues.join(" ")}` : ""}. Set the USD price there.`
        : "Published. Pick the product it is sold as to price it in the Price Table.")
      : "Saved as a draft; the Price Table is untouched until it is published.");
  }

  function remove(post: AdminTshirtPost) {
    if (confirmId !== post.id) {
      setConfirmId(post.id);
      return;
    }
    updateAdminData((current) => removeTshirtPost(current, post.id));
    setConfirmId(null);
  }

  async function attachSvg(file: File | undefined) {
    if (!file || !draft) return;
    setLastSvgFile(file);
    setUploadingSvg(true);
    setSvgError(null);
    try {
      const stored = await storePostSvg(file, editingId && editingId !== "new" ? editingId : undefined);
      setDraft((current) => (current ? { ...current, svg: stored } : current));
    } catch (error) {
      setSvgError(error instanceof PostAssetUploadError
        ? error.message
        : error instanceof Error ? error.message : "That file could not be uploaded.");
    } finally {
      setUploadingSvg(false);
    }
  }

  // Every attribute or option change re-checks the price rows, so a row never keeps a value
  // that is no longer offered and each combination stays complete.
  function updateAttributes(next: AdminTshirtPostDraft["attributes"]) {
    if (!draft) return;
    const attributes = next.filter((attribute) => attribute.enabled && attribute.options.length > 0);
    setDraft({ ...draft, attributes: next, prices: reconcileTshirtPriceRows(attributes, draft.prices) });
  }

  function toggleAttribute(key: AdminTshirtPostAttributeKey) {
    if (!draft) return;
    updateAttributes(draft.attributes.map((attribute) => (
      attribute.key === key ? { ...attribute, enabled: !attribute.enabled } : attribute
    )));
  }

  function toggleOption(key: AdminTshirtPostAttributeKey, option: string) {
    if (!draft) return;
    updateAttributes(draft.attributes.map((attribute) => {
      if (attribute.key !== key) return attribute;
      const ticked = attribute.options.includes(option);
      const options = ticked ? attribute.options.filter((entry) => entry !== option) : [...attribute.options, option];
      return { ...attribute, options: options.length ? options : attribute.options };
    }));
  }

  function setRowOption(rowId: string, key: AdminTshirtPostAttributeKey, value: string) {
    if (!draft) return;
    setDraft({
      ...draft,
      prices: draft.prices.map((row) => (row.id === rowId ? { ...row, options: { ...row.options, [key]: value } } : row)),
    });
  }

  function setRowPrice(rowId: string, priceKs: string) {
    if (!draft) return;
    setDraft({ ...draft, prices: draft.prices.map((row) => (row.id === rowId ? { ...row, priceKs } : row)) });
  }

  function addRow() {
    if (!draft || !activeAttributes.length) return;
    setDraft({ ...draft, prices: [...draft.prices, emptyTshirtPriceRow(activeAttributes)] });
  }

  function removeRow(rowId: string) {
    if (!draft) return;
    setDraft({ ...draft, prices: draft.prices.filter((row) => row.id !== rowId) });
  }

  return (
    <AdminShell
      active="posts"
      title="Posts"
      description="Guide articles, product posts for every category, and the Nyein collection, from one place."
      actions={tab === "tshirt" ? <AdminButton onClick={() => startCreate()}><Plus size={14} /> New product post</AdminButton> : undefined}
      search={tab === "tshirt" ? (
        <label className="flex h-10 w-full max-w-[420px] items-center gap-2.5 rounded-full border border-[#e6e9ed] bg-[#f8f9fb] px-3.5 text-[#8c95a1] focus-within:border-[#a5d972] focus-within:bg-white">
          <Search size={16} className="shrink-0" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search posts" placeholder="Search posts, categories or tags (EN / မြန်မာ)..." className="min-w-0 flex-1 bg-transparent text-[11px] text-[#252c37] outline-none placeholder:text-[#9da5af]" />
        </label>
      ) : undefined}
    >
      {notice ? <p role="status" data-post-notice className="rounded-lg bg-[#f7fbf3] px-3 py-2 text-[10px] font-semibold text-[#4a6b33]">{notice}</p> : null}

      <div role="tablist" aria-label="Post types" className="flex flex-wrap gap-1.5">
        {TABS.map((entry) => {
          const count = entry.id === "guide"
            ? guidePosts.length
            : entry.id === "tshirt"
              ? data.tshirtPosts.length
              : 0;
          const selected = tab === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={selected}
              data-post-tab={entry.id}
              onClick={() => setTab(entry.id)}
              className={`rounded-full border px-3 py-1.5 text-[10px] font-bold transition-colors ${selected ? "border-[#4cae22] bg-[#eef8e6] text-[#3f8c22]" : "border-[#e4e8ed] bg-white text-[#6c7683] hover:bg-[#f7f9fb]"}`}
            >
              {entry.label} <span className="ml-1 text-[8px] opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {tab === "guide" ? (
        <AdminCard className="mt-3 overflow-hidden">
          <ul className="divide-y divide-[#f0f2f4]">
            {guidePosts.map((post) => (
              <li key={post.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eef1f5]"><Newspaper size={16} className="text-[#5e6b77]" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-bold text-[#303844]">{post.title}</span>
                  <span className="mt-0.5 block truncate text-[9px] text-[#919aa6]">{post.excerpt}</span>
                  <span className="mt-0.5 block truncate text-[9px] font-semibold text-[#6c7683]" data-guide-products>{guideProductLinkSummary(post.productLinks)}</span>
                </span>
                <span className="text-[9px] text-[#87909b]">{post.publishedAt ? formatAdminDate(post.publishedAt) : "Unpublished"}</span>
                <AdminBadge tone={post.featured ? "green" : "slate"}>{post.featured ? "Featured" : "Guide"}</AdminBadge>
                <Link href={`/guide/${post.slug}`} className="inline-flex items-center gap-1 text-[9px] font-bold text-[#3f8c22] hover:underline">
                  Read <ArrowUpRight size={11} />
                </Link>
              </li>
            ))}
          </ul>
        </AdminCard>
      ) : null}

      {tab === "tshirt" ? (
        <>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter posts by category">
            {(["All", ...POST_CATEGORIES] as (AdminProductCategory | "All")[]).map((category) => {
              const count = category === "All"
                ? data.tshirtPosts.length
                : data.tshirtPosts.filter((post) => post.category === category).length;
              return (
                <button
                  key={category}
                  type="button"
                  data-post-category-filter={category}
                  aria-pressed={categoryFilter === category}
                  onClick={() => setCategoryFilter(category)}
                  className={`rounded-full border px-2.5 py-1 text-[9px] font-bold transition-colors ${categoryFilter === category ? "border-[#4cae22] bg-[#eef8e6] text-[#3f8c22]" : "border-[#e4e8ed] bg-white text-[#6c7683] hover:bg-[#f7f9fb]"}`}
                >
                  {category} <span className="ml-1 text-[8px] opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Filter posts by status">
            {(["All", ...STATUSES] as (AdminPostStatus | "All")[]).map((status) => {
              const count = status === "All" ? data.tshirtPosts.length : data.tshirtPosts.filter((post) => post.status === status).length;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={statusFilter === status}
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-full border px-2.5 py-1 text-[9px] font-bold transition-colors ${statusFilter === status ? "border-[#4cae22] bg-[#eef8e6] text-[#3f8c22]" : "border-[#e4e8ed] bg-white text-[#6c7683] hover:bg-[#f7f9fb]"}`}
                >
                  {status} <span className="ml-1 text-[8px] opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          <AdminCard className="mt-3 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-[10px]">
                <thead className="bg-[#fafbfc] text-[9px] font-semibold text-[#828c99]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold sm:px-5">Post</th>
                    <th className="px-3 py-2.5 font-semibold">SVG</th>
                    <th className="px-3 py-2.5 font-semibold">Attributes</th>
                    <th className="px-3 py-2.5 font-semibold">Tags</th>
                    <th className="px-3 py-2.5 font-semibold">Price combinations</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 text-right font-semibold sm:px-5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f2f4]">
                  {groups.length ? groups.map((group) => (
                    <Fragment key={group.category}>
                      <tr data-post-category-group={group.category} className="bg-[#f6f8fa]">
                        <td colSpan={8} className="px-4 py-1.5 sm:px-5">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[9px] font-black uppercase tracking-wide text-[#4a5462]">{group.category}</span>
                            <span className="text-[8px] font-semibold text-[#919aa6]">{group.posts.length} post{group.posts.length === 1 ? "" : "s"}</span>
                            <button type="button" data-post-category-new={group.category} onClick={() => startCreate(group.category)} className="ml-auto inline-flex items-center gap-1 rounded-full border border-[#cfe3bd] bg-white px-2 py-0.5 text-[8px] font-bold text-[#3f8c22] hover:bg-[#f3faea]">
                              <Plus size={10} /> New in {group.category}
                            </button>
                          </span>
                        </td>
                      </tr>
                      {group.posts.map((post) => (
                    <tr key={post.id} className="hover:bg-[#fafbfc]">
                      <td className="px-4 py-2.5 sm:px-5">
                        <span className="mb-0.5 inline-flex rounded-full bg-[#eef1f5] px-1.5 py-0.5 text-[8px] font-bold text-[#4a5462]" data-post-row-category={post.id}>{post.category}</span>
                        <span className="block font-bold text-[#303844]">{post.title}</span>
                        <span className="mt-0.5 block max-w-[240px] truncate text-[8px] text-[#919aa6]">{post.description || post.id}</span>
                        {(() => {
                          const linked = data.products.find((entry) => entry.id === post.productId);
                          if (!linked) return <span className="mt-0.5 block text-[8px] font-bold text-[#c58a2a]">Not linked to a product</span>;
                          const rowCount = variantRows(data, linked).length;
                          return (
                            <span data-post-product-link={post.id} className="mt-0.5 block text-[8px] font-bold text-[#3f8c22]">
                              {linked.category} · {linked.name} · {rowCount} variant{rowCount === 1 ? "" : "s"} priced
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2.5">
                        {post.svg ? (
                          <span className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={post.svg.url} alt="" className="h-8 w-8 shrink-0 rounded border border-[#e6e9ed] bg-white object-contain" />
                            <span className="min-w-0">
                              <span className="block max-w-[120px] truncate text-[9px] font-semibold text-[#4a5462]">{post.svg.fileName}</span>
                              <span className="block text-[8px] text-[#919aa6]">{Math.max(1, Math.round(post.svg.sizeBytes / 1024))} KB</span>
                            </span>
                          </span>
                        ) : <span className="text-[9px] text-[#a2aab4]">No file</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="flex max-w-[260px] flex-wrap gap-1">
                          {post.attributes.filter((attribute) => attribute.options.length).map((attribute) => (
                            <span key={attribute.key} title={`${attribute.label}: ${attribute.options.join(", ")}`} className="rounded-full border border-[#e6e9ed] bg-white px-1.5 py-0.5 text-[8px] font-semibold text-[#4a5462]">
                              {attribute.label}: {attribute.options.join(", ")}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="flex max-w-[220px] flex-wrap gap-1" data-post-row-tags={post.id}>
                          {post.tags.length ? post.tags.map((tag) => (
                            <span key={tag.en} title={`${tag.en} · ${tag.my}`} className="rounded-full bg-[#f3f5f7] px-1.5 py-0.5 text-[8px] font-semibold text-[#4a5462]">
                              {tag.en} · {tag.my}
                            </span>
                          )) : <span className="text-[8px] text-[#a2aab4]">No tags</span>}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="block text-[9px] font-semibold text-[#4a5462]">{post.prices.length} combination{post.prices.length === 1 ? "" : "s"}</span>
                        <span className="mt-0.5 block text-[8px] text-[#919aa6]">from {formatKs(tshirtPostFromPriceKs(post))}</span>
                      </td>
                      <td className="px-3 py-2.5"><AdminBadge tone={STATUS_TONES[post.status]}>{post.status}</AdminBadge></td>
                      <td className="px-4 py-2.5 text-right sm:px-5">
                        <div className="flex items-center justify-end gap-1">
                          <AdminButton compact variant="secondary" onClick={() => startEdit(post)} aria-label={`Edit ${post.title}`}><Pencil size={12} /> Edit</AdminButton>
                          <AdminButton compact variant="danger" onClick={() => remove(post)} aria-label={`Delete ${post.title}`}><Trash2 size={12} /> {confirmId === post.id ? "Confirm" : "Delete"}</AdminButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                    </Fragment>
                  )) : <tr><td colSpan={8}><AdminEmpty title="No product posts match this filter" description="Try another search, another category, or create the first post." /></td></tr>}
                </tbody>
              </table>
            </div>
          </AdminCard>
        </>
      ) : null}

      {tab === "nyein" ? (
        <AdminCard className="mt-3">
          <AdminEmpty title="Nyein posts" description="The Nyein post fields will be added once the Nyein brief is ready." />
        </AdminCard>
      ) : null}

      <AdminDrawer
        open={Boolean(editingId && draft)}
        title={editingId === "new" ? `New ${draft?.category ?? "product"} post` : `Edit ${editing?.title ?? "product post"}`}
        description="Pick the category and product, attach the print SVG, add bilingual tags, then price each combination."
        onClose={closeEditor}
        footer={(
          <div className="flex items-center justify-end gap-2">
            <AdminButton variant="secondary" onClick={closeEditor}>Cancel</AdminButton>
            <AdminButton onClick={save}>{editingId === "new" ? "Create post" : "Save changes"}</AdminButton>
          </div>
        )}
      >
        {draft ? (
          <div className="space-y-4">
            {errors.length ? (
              <ul className="space-y-1 rounded-xl border border-[#f3d2d4] bg-[#fff6f6] px-3 py-2 text-[9px] font-semibold text-[#c9424a]">
                {errors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            ) : null}

            <AdminField label="Category" hint="Posts are filed and listed under this category, so every product type has its own board.">
              <AdminSelect
                aria-label="Post category"
                data-post-category
                value={draft.category}
                onChange={(event) => chooseCategory(event.target.value as AdminProductCategory)}
              >
                {POST_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </AdminSelect>
            </AdminField>

            <AdminField label="Sold as" hint="The product this design is priced as. Its Price Table supplies the specifications and the shop price.">
              <div className="space-y-1.5">
                <AdminSelect
                  aria-label="Product this post is sold as"
                  data-post-product
                  value={draft.productId}
                  onChange={(event) => chooseProduct(event.target.value)}
                >
                  <option value="">Not linked yet</option>
                  {data.products.filter((entry) => entry.category === draft.category).map((entry) => (
                    <option key={entry.id} value={entry.id}>{entry.name} · {entry.category}</option>
                  ))}
                </AdminSelect>
                <p data-post-pricing className="rounded-lg bg-[#f7fbf3] px-2 py-1.5 text-[9px] font-semibold text-[#4a6b33]">
                  {linkedProduct ? (
                    <>
                      {linkedProduct.category} · {linkedRows.length} variant{linkedRows.length === 1 ? "" : "s"} in the Price Table,{" "}
                      {linkedMissingUsd} missing a USD price.{" "}
                      <Link href="/admin/pricing" className="font-bold text-[#3f8c22] hover:underline">Open the Price Table →</Link>
                    </>
                  ) : (
                    <>Pick the product to connect this drop to the Price Table. Specifications come from Attribute Management.</>
                  )}
                </p>
              </div>
            </AdminField>

            <AdminField label="Post title">
              <AdminInput value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="Peacock Line Tee" aria-label="Post title" />
            </AdminField>

            <AdminField label="Description">
              <AdminTextarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} rows={3} placeholder="Single-colour line art on combed cotton." aria-label="Post description" />
            </AdminField>

            <AdminField label="Tags" hint={`Up to ${POST_TAG_LIMIT} tags. Write each tag in English and in Burmese; both are searched and shown.`}>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1" data-post-tags>
                  {draft.tags.length ? draft.tags.map((tag) => (
                    <span key={tag.en} data-post-tag={tag.en} className="inline-flex items-center gap-1 rounded-full border border-[#cfe3bd] bg-[#f6fbf1] px-2 py-0.5 text-[9px] font-bold text-[#3f8c22]">
                      <span data-post-tag-en>{tag.en}</span>
                      <span aria-hidden className="text-[#93a0ad]">·</span>
                      <span data-post-tag-my lang="my">{tag.my}</span>
                      <button
                        type="button"
                        aria-label={`Remove tag ${tag.en}`}
                        onClick={() => setDraft({ ...draft, tags: removePostTag(draft.tags, tag.en) })}
                        className="text-[#87909b] hover:text-[#c9424a]"
                      >
                        <X size={9} />
                      </button>
                    </span>
                  )) : <span className="text-[9px] text-[#919aa6]">No tags yet.</span>}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <label className="min-w-0">
                    <span className="block text-[8px] font-bold uppercase tracking-wide text-[#9aa3ad]">English</span>
                    <input
                      value={tagEn}
                      onChange={(event) => { setTagEn(event.target.value); setTagError(""); }}
                      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); attachTag({ en: tagEn, my: tagMy || tagEn }); } }}
                      aria-label="Tag in English"
                      data-post-tag-en-input
                      placeholder="New arrival"
                      className="h-8 w-full min-w-0 rounded border border-[#e6e9ed] bg-white px-2 text-[10px] text-[#252c37] outline-none focus:border-[#a5d972]"
                    />
                  </label>
                  <label className="min-w-0">
                    <span className="block text-[8px] font-bold uppercase tracking-wide text-[#9aa3ad]">မြန်မာ</span>
                    <input
                      value={tagMy}
                      onChange={(event) => { setTagMy(event.target.value); setTagError(""); }}
                      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); attachTag({ en: tagEn, my: tagMy || tagEn }); } }}
                      aria-label="Tag in Burmese"
                      data-post-tag-my-input
                      lang="my"
                      placeholder="အသစ်ရောက်"
                      className="h-8 w-full min-w-0 rounded border border-[#e6e9ed] bg-white px-2 text-[10px] text-[#252c37] outline-none focus:border-[#a5d972]"
                    />
                  </label>
                </div>
                <AdminButton
                  compact
                  variant="secondary"
                  onClick={() => attachTag({ en: tagEn, my: tagMy || tagEn })}
                  disabled={!tagEn.trim()}
                  data-post-tag-add
                >
                  <Plus size={12} /> Add tag
                </AdminButton>
                {tagError ? <p className="text-[9px] font-semibold text-[#c9424a]" data-post-tag-error>{tagError}</p> : null}

                <div className="flex flex-wrap gap-1" aria-label="Suggested tags">
                  {POST_TAG_SUGGESTIONS.filter((tag) => !draft.tags.some((entry) => entry.en.toLowerCase() === tag.en.toLowerCase())).map((tag) => (
                    <button
                      key={tag.en}
                      type="button"
                      data-post-tag-suggest={tag.en}
                      onClick={() => attachTag(tag)}
                      className="rounded-full border border-dashed border-[#cfd6dd] bg-white px-1.5 py-0.5 text-[8px] font-semibold text-[#4a5462] hover:border-[#a5d972] hover:text-[#3f8c22]"
                    >
                      + {tag.en} · {tag.my}
                    </button>
                  ))}
                </div>
              </div>
            </AdminField>

            <AdminField label="SVG file" hint="Uploaded to Cloudflare R2 under posts/ when you choose it. SVG must stay under 2 MB.">
              <div className="space-y-2">
                <label className={`flex h-10 items-center gap-2 rounded-lg border border-dashed px-3 text-[10px] font-semibold ${uploadingSvg ? "cursor-wait border-[#dfe5eb] bg-[#f7f9fb] text-[#9aa3ad]" : "cursor-pointer border-[#b9d99c] bg-[#f7fbf3] text-[#3f8c22] hover:border-[#a5d972] hover:bg-white"}`}>
                  <FileUp size={14} />
                  {uploadingSvg ? "Uploading to R2…" : draft.svg ? "Replace SVG" : "Choose SVG"}
                  <input
                    type="file"
                    accept=".svg,image/svg+xml"
                    aria-label="T-shirt post SVG file"
                    className="sr-only"
                    disabled={uploadingSvg}
                    onChange={(event) => {
                      void attachSvg(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
                {svgError ? (
                  <div className="flex flex-wrap items-center gap-2 text-[9px] font-semibold text-[#c9424a]" role="alert" data-post-svg-error>
                    <span>{svgError}</span>
                    {lastSvgFile && !uploadingSvg ? <button type="button" data-post-svg-retry onClick={() => void attachSvg(lastSvgFile)} className="rounded-full border border-[#e6b9bb] bg-white px-2 py-1 font-bold text-[#b23a3a] hover:bg-[#fff6f6]">Retry upload</button> : null}
                  </div>
                ) : null}
                {draft.svg ? (
                  <div className="flex items-center gap-3 rounded-lg border border-[#e6e9ed] bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={draft.svg.url} alt="" className="h-12 w-12 shrink-0 rounded border border-[#eef1f4] bg-white object-contain" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-bold text-[#303844]">{draft.svg.fileName}</span>
                      <span className="block text-[8px] text-[#919aa6]">{Math.max(1, Math.round(draft.svg.sizeBytes / 1024))} KB</span>
                    </span>
                    <button type="button" aria-label="Remove SVG" onClick={() => setDraft({ ...draft, svg: null })} className="rounded p-1 text-[#87909b] hover:bg-[#f2f5f8] hover:text-[#c9424a]"><X size={13} /></button>
                  </div>
                ) : null}
              </div>
            </AdminField>

            <AdminField label="Attributes" hint="Tick the attributes and options this drop is sold in. Untick what does not vary.">
              <div className="space-y-1.5" data-post-attributes>
                {draft.attributes.map((attribute) => (
                  <div key={attribute.key} className={`rounded-lg border p-1.5 ${attribute.enabled ? "border-[#a5d972] bg-[#f6fbf1]" : "border-[#e6e9ed] bg-white"}`}>
                    <label className="flex items-center gap-2 text-[10px] font-bold text-[#3b4552]">
                      <input
                        type="checkbox"
                        checked={attribute.enabled}
                        onChange={() => toggleAttribute(attribute.key)}
                        aria-label={`Use ${attribute.label}`}
                        data-post-attribute={attribute.key}
                        className="h-3.5 w-3.5 accent-[#4cae22]"
                      />
                      {attribute.label}
                      <span className="ml-auto text-[8px] font-semibold text-[#919aa6]">{attribute.options.length} option{attribute.options.length === 1 ? "" : "s"}</span>
                    </label>
                    {attribute.enabled ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {attribute.options.map((option) => (
                          <button
                            key={option}
                            type="button"
                            data-post-option={`${attribute.key}:${option}`}
                            onClick={() => toggleOption(attribute.key, option)}
                            className="rounded-full border border-[#cfe3bd] bg-white px-1.5 py-0.5 text-[8px] font-semibold text-[#3f8c22] hover:border-[#c9424a] hover:text-[#c9424a]"
                            title={`Remove ${option}`}
                          >
                            {option} ×
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </AdminField>

            <AdminField
              label="Price combinations"
              hint="Each row is one full combination with its own price. Combinations without a row are not sold."
            >
              <div className="space-y-1.5" data-post-prices>
                {draft.prices.length ? draft.prices.map((row, index) => (
                  <div key={row.id} data-post-price-row={row.id} className="rounded-lg border border-[#e6e9ed] bg-white p-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[8px] font-bold text-[#919aa6]">#{index + 1}</span>
                      <button type="button" aria-label={`Remove combination ${index + 1}`} onClick={() => removeRow(row.id)} className="ml-auto rounded p-0.5 text-[#87909b] hover:bg-[#f2f5f8] hover:text-[#c9424a]"><X size={12} /></button>
                    </div>
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {activeAttributes.map((attribute) => (
                        <label key={attribute.key} className="min-w-0">
                          <span className="block text-[7px] font-bold uppercase tracking-wide text-[#9aa3ad]">{attribute.label}</span>
                          <select
                            value={row.options[attribute.key] ?? attribute.options[0]}
                            onChange={(event) => setRowOption(row.id, attribute.key, event.target.value)}
                            aria-label={`Row ${index + 1} ${attribute.label}`}
                            className="h-7 w-full min-w-0 rounded border border-[#e6e9ed] bg-white px-1 text-[9px] text-[#252c37] outline-none focus:border-[#a5d972]"
                          >
                            {attribute.options.map((option) => <option key={option} value={option}>{option}</option>)}
                          </select>
                        </label>
                      ))}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        value={row.priceKs}
                        onChange={(event) => setRowPrice(row.id, event.target.value)}
                        inputMode="numeric"
                        placeholder="Price in Ks"
                        aria-label={`Row ${index + 1} price`}
                        className="h-7 min-w-0 flex-1 rounded border border-[#e6e9ed] bg-white px-2 text-[9px] text-[#252c37] outline-none focus:border-[#a5d972]"
                      />
                      <span className="shrink-0 text-[8px] text-[#919aa6]">{row.priceKs ? formatKs(Number(row.priceKs) || 0) : "—"}</span>
                    </div>
                    <p className="mt-1 truncate text-[8px] text-[#87909b]">{tshirtCombinationLabel(activeAttributes, row.options)}</p>
                  </div>
                )) : <p className="rounded-lg bg-[#f7f9fb] px-2.5 py-2 text-[9px] text-[#87909b]">No combinations yet.</p>}
                <AdminButton compact variant="secondary" onClick={addRow} aria-label="Add combination"><Plus size={12} /> Add combination</AdminButton>
              </div>
            </AdminField>

            <AdminField label="Status">
              <AdminSelect value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as AdminPostStatus })} aria-label="Post status">
                {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
              </AdminSelect>
            </AdminField>
          </div>
        ) : null}
      </AdminDrawer>
    </AdminShell>
  );
}
