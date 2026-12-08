"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpRight, Newspaper, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import {
  AdminBadge, AdminButton, AdminCard, AdminDrawer, AdminEmpty, AdminField,
  AdminInput, AdminSelect, AdminTextarea, type AdminTone,
} from "@/components/admin/AdminUi";
import { updateAdminData, useAdminDemoData } from "@/lib/admin-demo-store";
import {
  POST_TAG_LIMIT, formatAdminDate, postTagErrors,
  type AdminGuidePost, type AdminGuideSection, type AdminPostStatus, type AdminPostTag,
} from "@/lib/admin-demo-data";
import {
  GUIDE_CATEGORIES, GUIDE_EXCERPT_MAX, GUIDE_EXCERPT_MIN, GUIDE_SECTION_LIMIT, GUIDE_SEO_DESCRIPTION_MAX,
  GUIDE_SEO_TITLE_MAX, emptyGuidePostDraft, emptyGuideSection, guideCategoryName, guideDraftIssues,
  guidePostFromDraft, guidePostSearchText, guideReadingMinutes, guideSlugTaken, removeGuidePost,
  slugifyGuideTitle, upsertGuidePost,
} from "@/lib/admin-guide-posts";
import { GUIDE_STARTER_CATALOG } from "@/lib/guide-starter";
import { matchesSearchQuery } from "@/lib/search-text";

const STATUSES: AdminPostStatus[] = ["Draft", "Published"];

const STATUS_TONES: Record<AdminPostStatus, AdminTone> = {
  Draft: "amber",
  Published: "green",
};

/** Paragraphs and bullets are edited as one text box each, one line per paragraph. */
function linesToText(lines: string[]): string {
  return lines.join("\n");
}

function textToLines(text: string): string[] {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

/**
 * The catalogue address a guide link stores. The demo products carry no slug column, so it is derived
 * from the name; a link to a product that is not in the live catalogue is dropped on read anyway.
 */
function guideProductSlug(name: string): string {
  return slugifyGuideTitle(name);
}

export default function AdminPosts() {
  const data = useAdminDemoData();
  const posts = useMemo(() => data.guidePosts ?? [], [data.guidePosts]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AdminPostStatus | "All">("All");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminGuidePost | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  const [tagEn, setTagEn] = useState("");
  const [tagMy, setTagMy] = useState("");
  const [tagError, setTagError] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const editing = editingId && editingId !== "new" ? posts.find((post) => post.id === editingId) ?? null : null;
  const filtered = useMemo(() => posts.filter((post) => (
    (statusFilter === "All" || post.status === statusFilter)
    && matchesSearchQuery(guidePostSearchText(post), search)
  )), [posts, statusFilter, search]);
  const livePosts = GUIDE_STARTER_CATALOG.posts;
  const issues = draft ? guideDraftIssues(draft) : {};
  const slugTaken = draft ? guideSlugTaken(posts, draft.slug, draft.id || undefined) : false;
  const readingMinutes = draft ? guideReadingMinutes(draft.title, draft.sections) : 0;

  function startCreate() {
    setEditingId("new");
    setDraft(emptyGuidePostDraft());
    setSlugEdited(false);
    setTagEn("");
    setTagMy("");
    setTagError("");
    setNotice("");
  }

  function startEdit(post: AdminGuidePost) {
    setEditingId(post.id);
    setDraft({
      ...post,
      sections: post.sections.map((section) => ({ ...section, paragraphs: [...section.paragraphs], bullets: [...section.bullets] })),
    });
    setSlugEdited(true);
    setTagEn("");
    setTagMy("");
    setTagError("");
    setNotice("");
  }

  function closeEditor() {
    setEditingId(null);
    setDraft(null);
    setTagError("");
  }

  function patch(next: Partial<AdminGuidePost>) {
    setDraft((current) => (current ? { ...current, ...next } : current));
  }

  function patchSection(id: string, next: Partial<AdminGuideSection>) {
    setDraft((current) => (current
      ? { ...current, sections: current.sections.map((section) => (section.id === id ? { ...section, ...next } : section)) }
      : current));
  }

  function moveSection(index: number, direction: -1 | 1) {
    setDraft((current) => {
      if (!current) return current;
      const target = index + direction;
      if (target < 0 || target >= current.sections.length) return current;
      const sections = [...current.sections];
      const [moved] = sections.splice(index, 1);
      sections.splice(target, 0, moved);
      return { ...current, sections };
    });
  }

  function addSection() {
    setDraft((current) => {
      if (!current || current.sections.length >= GUIDE_SECTION_LIMIT) return current;
      return { ...current, sections: [...current.sections, emptyGuideSection()] };
    });
  }

  function removeSection(id: string) {
    setDraft((current) => (current ? { ...current, sections: current.sections.filter((section) => section.id !== id) } : current));
  }

  function attachTag() {
    if (!draft) return;
    const tag: AdminPostTag = { en: tagEn.trim(), my: (tagMy || tagEn).trim() };
    if (draft.tags.length >= POST_TAG_LIMIT) {
      setTagError(`A post carries up to ${POST_TAG_LIMIT} tags.`);
      return;
    }
    const found = postTagErrors(tag);
    if (found.length) {
      setTagError(found[0]);
      return;
    }
    if (draft.tags.some((entry) => entry.en.toLowerCase() === tag.en.toLowerCase())) {
      setTagError("That tag is already on the post.");
      return;
    }
    patch({ tags: [...draft.tags, tag] });
    setTagEn("");
    setTagMy("");
    setTagError("");
  }

  function toggleProduct(slug: string) {
    if (!draft) return;
    patch({
      productSlugs: draft.productSlugs.includes(slug)
        ? draft.productSlugs.filter((entry) => entry !== slug)
        : [...draft.productSlugs, slug],
    });
  }

  function save() {
    if (!draft || Object.keys(guideDraftIssues(draft)).length || slugTaken) return;
    const post = guidePostFromDraft(draft, editing ?? undefined, new Date().toISOString());
    updateAdminData((current) => ({ ...current, guidePosts: upsertGuidePost(current.guidePosts ?? [], post) }));
    closeEditor();
    setNotice(post.status === "Published"
      ? `"${post.title}" is saved as published. The storefront reads the guide table, so it appears at /guide/${post.slug} once that write path is connected.`
      : `"${post.title}" is saved as a draft.`);
  }

  function remove(post: AdminGuidePost) {
    if (confirmId !== post.id) {
      setConfirmId(post.id);
      return;
    }
    updateAdminData((current) => ({ ...current, guidePosts: removeGuidePost(current.guidePosts ?? [], post.id) }));
    setConfirmId(null);
    setNotice(`"${post.title}" was deleted.`);
  }

  const issueList = Object.values(issues);

  return (
    <AdminShell
      active="posts"
      title="Guide posts"
      description="Write and publish the shop's guide articles. Posts holds Guide articles only."
      actions={<AdminButton onClick={startCreate} data-guide-post-new><Plus size={14} /> New guide post</AdminButton>}
      search={(
        <label className="flex h-10 w-full max-w-[420px] items-center gap-2.5 rounded-full border border-[#e6e9ed] bg-[#f8f9fb] px-3.5 text-[#8c95a1] focus-within:border-[#a5d972] focus-within:bg-white">
          <Search size={16} className="shrink-0" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search guide posts" placeholder="Search guide posts, categories or tags..." className="min-w-0 flex-1 bg-transparent text-[11px] text-[#252c37] outline-none placeholder:text-[#9da5af]" />
        </label>
      )}
    >
      {notice ? <p role="status" data-guide-post-notice className="rounded-lg bg-[#f7fbf3] px-3 py-2 text-[10px] font-semibold text-[#4a6b33]">{notice}</p> : null}

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter guide posts by status">
        {(["All", ...STATUSES] as (AdminPostStatus | "All")[]).map((status) => {
          const count = status === "All" ? posts.length : posts.filter((post) => post.status === status).length;
          return (
            <button
              key={status}
              type="button"
              data-guide-post-status-filter={status}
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
        {filtered.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[10px]">
              <thead className="bg-[#fafbfc] text-[9px] font-semibold text-[#828c99]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold sm:px-5">Post</th>
                  <th className="px-3 py-2.5 font-semibold">Category</th>
                  <th className="px-3 py-2.5 font-semibold">Tags</th>
                  <th className="px-3 py-2.5 font-semibold">Read</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Updated</th>
                  <th className="px-4 py-2.5 text-right font-semibold sm:px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f2f4]">
                {filtered.map((post) => (
                  <tr key={post.id} data-guide-post-row={post.id} className="hover:bg-[#fafbfc]">
                    <td className="px-4 py-2.5 sm:px-5">
                      <span className="flex items-center gap-2">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef1f5]"><Newspaper size={14} className="text-[#5e6b77]" /></span>
                        <span className="min-w-0">
                          <span className="block font-bold text-[#303844]">{post.title}</span>
                          <span className="mt-0.5 block max-w-[260px] truncate text-[8px] text-[#919aa6]">/guide/{post.slug}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[#4a5462]">{guideCategoryName(post.categorySlug)}</td>
                    <td className="px-3 py-2.5">
                      <span className="flex flex-wrap gap-1">
                        {post.tags.length
                          ? post.tags.map((tag) => <span key={tag.en} className="rounded-full bg-[#eef1f5] px-1.5 py-0.5 text-[8px] font-bold text-[#4a5462]">{tag.en}</span>)
                          : <span className="text-[8px] text-[#a2aab4]">—</span>}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[#6c7683]">{post.readingMinutes} min</td>
                    <td className="px-3 py-2.5"><AdminBadge tone={STATUS_TONES[post.status]}>{post.status}</AdminBadge></td>
                    <td className="px-3 py-2.5 text-[#87909b]">{post.updatedAt ? formatAdminDate(post.updatedAt) : "—"}</td>
                    <td className="px-4 py-2.5 sm:px-5">
                      <span className="flex justify-end gap-1">
                        <button type="button" onClick={() => startEdit(post)} data-guide-post-edit={post.id} aria-label={`Edit ${post.title}`} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#e4e8ed] text-[#5e6b77] hover:bg-[#f4f6f8]"><Pencil size={12} /></button>
                        <Link href={`/guide/${post.slug}`} aria-label={`Read ${post.title}`} className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#e4e8ed] text-[#5e6b77] hover:bg-[#f4f6f8]"><ArrowUpRight size={12} /></Link>
                        <button type="button" onClick={() => remove(post)} data-guide-post-remove={post.id} aria-label={confirmId === post.id ? `Confirm delete ${post.title}` : `Delete ${post.title}`} className={`inline-flex h-7 items-center justify-center rounded-lg border px-2 text-[8px] font-bold ${confirmId === post.id ? "border-[#e0b4b4] bg-[#fdf1f1] text-[#a63b3b]" : "border-[#e4e8ed] text-[#5e6b77] hover:bg-[#f4f6f8]"}`}>
                          {confirmId === post.id ? "Confirm" : <Trash2 size={12} />}
                        </button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <AdminEmpty title="No guide posts yet" description="A guide post is a title, a short summary and a few sections. Press “New guide post” to write the first one." />
        )}
      </AdminCard>

      <AdminCard className="mt-3">
        <p className="px-4 pt-3 text-[9px] font-bold uppercase tracking-wide text-[#828c99] sm:px-5">On the site now</p>
        <p className="px-4 pt-1 text-[9px] text-[#919aa6] sm:px-5">
          These {livePosts.length} articles come from the guide table. They are read-only here.
        </p>
        <ul className="mt-2 divide-y divide-[#f0f2f4]">
          {livePosts.map((post) => (
            <li key={post.slug} className="flex flex-wrap items-center gap-2 px-4 py-2 sm:px-5">
              <span className="min-w-0 flex-1 truncate text-[10px] font-semibold text-[#303844]">{post.title}</span>
              <span className="text-[8px] font-bold text-[#6c7683]">{post.readingMinutes} min</span>
              <Link href={`/guide/${post.slug}`} className="inline-flex items-center gap-1 text-[9px] font-bold text-[#3f8c22] hover:underline">Read <ArrowUpRight size={11} /></Link>
            </li>
          ))}
        </ul>
      </AdminCard>

      <AdminDrawer
        open={Boolean(draft)}
        title={editing ? "Edit guide post" : "New guide post"}
        description="Title, summary, sections and the products it points at. Save keeps the article in this admin."
        onClose={closeEditor}
        footer={(
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] text-[#919aa6]">{readingMinutes} min read · {draft?.status ?? "Draft"}</span>
            <span className="flex gap-2">
              <AdminButton variant="ghost" onClick={closeEditor}>Cancel</AdminButton>
              <AdminButton onClick={save} data-guide-post-save disabled={issueList.length > 0 || slugTaken}>Save post</AdminButton>
            </span>
          </div>
        )}
      >
        {draft ? (
          <div className="flex flex-col gap-3">
            {issueList.length || slugTaken ? (
              <ul role="alert" data-guide-post-issues className="flex flex-col gap-1 rounded-lg bg-[#fdf1f1] px-3 py-2 text-[9px] font-semibold text-[#a63b3b]">
                {issueList.map((issue) => <li key={issue}>{issue}</li>)}
                {slugTaken ? <li>Another post already uses /guide/{draft.slug}.</li> : null}
              </ul>
            ) : null}

            <AdminField label="Title" hint="The headline on the guide card and the article.">
              <AdminInput
                value={draft.title}
                data-guide-post-title
                aria-label="Post title"
                aria-invalid={Boolean(issues.title)}
                onChange={(event) => {
                  const title = event.target.value;
                  setDraft((current) => (current
                    ? { ...current, title, slug: slugEdited ? current.slug : slugifyGuideTitle(title) }
                    : current));
                }}
              />
            </AdminField>

            <div className="grid gap-3 sm:grid-cols-2">
              <AdminField label="Address" hint={`/guide/${draft.slug || "…"}`}>
                <AdminInput
                  value={draft.slug}
                  data-guide-post-slug
                  aria-label="Post address"
                  aria-invalid={Boolean(issues.slug) || slugTaken}
                  onChange={(event) => {
                    setSlugEdited(true);
                    patch({ slug: slugifyGuideTitle(event.target.value) });
                  }}
                />
              </AdminField>
              <AdminField label="Category">
                <AdminSelect value={draft.categorySlug} data-guide-post-category aria-label="Post category" onChange={(event) => patch({ categorySlug: event.target.value })}>
                  {GUIDE_CATEGORIES.map((category) => <option key={category.slug} value={category.slug}>{category.name}</option>)}
                </AdminSelect>
              </AdminField>
              <AdminField label="Status">
                <AdminSelect value={draft.status} data-guide-post-status aria-label="Post status" onChange={(event) => patch({ status: event.target.value as AdminPostStatus })}>
                  {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                </AdminSelect>
              </AdminField>
              <AdminField label="Featured">
                <label className="flex h-9 items-center gap-2 text-[10px] text-[#4a5462]">
                  <input type="checkbox" checked={draft.featured} data-guide-post-featured aria-label="Featured on the guide page" onChange={(event) => patch({ featured: event.target.checked })} className="h-4 w-4 [color-scheme:light] accent-[#4cae22]" />
                  Pin to the top of the guide page
                </label>
              </AdminField>
            </div>

            <AdminField label="Summary" hint={`${draft.excerpt.length}/${GUIDE_EXCERPT_MAX} characters — ${GUIDE_EXCERPT_MIN} or more.`}>
              <AdminTextarea
                value={draft.excerpt}
                rows={2}
                data-guide-post-excerpt
                aria-label="Post summary"
                aria-invalid={Boolean(issues.excerpt)}
                onChange={(event) => patch({ excerpt: event.target.value })}
              />
            </AdminField>

            <AdminField label="Cover photo URL" hint="A public https:// image, or a /path inside the site.">
              <AdminInput value={draft.coverImageUrl} data-guide-post-cover aria-label="Cover photo URL" onChange={(event) => patch({ coverImageUrl: event.target.value })} />
            </AdminField>

            <div className="rounded-xl border border-[#eef1f4]">
              <div className="flex items-center justify-between gap-2 border-b border-[#eef1f4] px-3 py-2">
                <span className="text-[10px] font-bold text-[#303844]">Sections</span>
                <AdminButton variant="ghost" onClick={addSection} data-guide-section-add disabled={draft.sections.length >= GUIDE_SECTION_LIMIT}><Plus size={12} /> Add section</AdminButton>
              </div>
              <div className="flex flex-col divide-y divide-[#f4f6f8]">
                {draft.sections.map((section, index) => (
                  <div key={section.id} data-guide-section={section.id} className="flex flex-col gap-2 px-3 py-2.5">
                    <div className="flex items-center gap-1">
                      <AdminInput
                        value={section.heading}
                        aria-label={`Section ${index + 1} heading`}
                        placeholder={`Section ${index + 1} heading`}
                        onChange={(event) => patchSection(section.id, { heading: event.target.value })}
                      />
                      <button type="button" onClick={() => moveSection(index, -1)} disabled={index === 0} aria-label={`Move section ${index + 1} up`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e4e8ed] text-[#5e6b77] disabled:opacity-40"><ArrowUp size={12} /></button>
                      <button type="button" onClick={() => moveSection(index, 1)} disabled={index === draft.sections.length - 1} aria-label={`Move section ${index + 1} down`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e4e8ed] text-[#5e6b77] disabled:opacity-40"><ArrowDown size={12} /></button>
                      <button type="button" onClick={() => removeSection(section.id)} aria-label={`Remove section ${index + 1}`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e4e8ed] text-[#5e6b77] hover:bg-[#f4f6f8]"><X size={12} /></button>
                    </div>
                    <AdminTextarea
                      value={linesToText(section.paragraphs)}
                      rows={4}
                      aria-label={`Section ${index + 1} paragraphs`}
                      placeholder="One paragraph per line"
                      onChange={(event) => patchSection(section.id, { paragraphs: textToLines(event.target.value) })}
                    />
                    <AdminTextarea
                      value={linesToText(section.bullets)}
                      rows={2}
                      aria-label={`Section ${index + 1} bullet points`}
                      placeholder="One bullet point per line (optional)"
                      onChange={(event) => patchSection(section.id, { bullets: textToLines(event.target.value) })}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#eef1f4] px-3 py-2.5">
              <p className="text-[10px] font-bold text-[#303844]">Tags <span className="font-normal text-[#919aa6]">({draft.tags.length}/{POST_TAG_LIMIT})</span></p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {draft.tags.length
                  ? draft.tags.map((tag) => (
                    <span key={tag.en} className="inline-flex items-center gap-1 rounded-full bg-[#eef1f5] px-2 py-0.5 text-[8px] font-bold text-[#4a5462]">
                      {tag.en}{tag.my && tag.my !== tag.en ? ` · ${tag.my}` : ""}
                      <button type="button" aria-label={`Remove tag ${tag.en}`} onClick={() => patch({ tags: draft.tags.filter((entry) => entry.en !== tag.en) })}><X size={10} /></button>
                    </span>
                  ))
                  : <span className="text-[8px] text-[#a2aab4]">No tags yet.</span>}
              </div>
              <div className="mt-2 flex flex-wrap items-end gap-1.5">
                <AdminInput value={tagEn} data-guide-tag-en aria-label="Tag in English" placeholder="English" onChange={(event) => setTagEn(event.target.value)} className="!w-28" />
                <AdminInput value={tagMy} data-guide-tag-my aria-label="Tag in Myanmar" placeholder="မြန်မာ" onChange={(event) => setTagMy(event.target.value)} className="!w-28" />
                <AdminButton variant="ghost" onClick={attachTag} data-guide-tag-add disabled={!tagEn.trim()}>Add tag</AdminButton>
              </div>
              {tagError ? <p className="mt-1 text-[9px] font-semibold text-[#a63b3b]" role="alert">{tagError}</p> : null}
            </div>

            <div className="rounded-xl border border-[#eef1f4] px-3 py-2.5">
              <p className="text-[10px] font-bold text-[#303844]">Products this post points at</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {data.products.map((product) => {
                  const slug = guideProductSlug(product.name);
                  const on = draft.productSlugs.includes(slug);
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => toggleProduct(slug)}
                      data-guide-product-link={slug}
                      aria-pressed={on}
                      className={`rounded-full border px-2 py-0.5 text-[8px] font-bold ${on ? "border-[#4cae22] bg-[#eef8e6] text-[#3f8c22]" : "border-[#e4e8ed] bg-white text-[#6c7683]"}`}
                    >
                      {product.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <AdminField label="SEO title" hint={`${draft.seoTitle.length}/${GUIDE_SEO_TITLE_MAX}`}>
                <AdminInput value={draft.seoTitle} data-guide-post-seo-title aria-label="SEO title" aria-invalid={Boolean(issues.seoTitle)} onChange={(event) => patch({ seoTitle: event.target.value })} />
              </AdminField>
              <AdminField label="SEO description" hint={`${draft.seoDescription.length}/${GUIDE_SEO_DESCRIPTION_MAX}`}>
                <AdminInput value={draft.seoDescription} data-guide-post-seo-description aria-label="SEO description" aria-invalid={Boolean(issues.seoDescription)} onChange={(event) => patch({ seoDescription: event.target.value })} />
              </AdminField>
            </div>
          </div>
        ) : null}
      </AdminDrawer>
    </AdminShell>
  );
}
