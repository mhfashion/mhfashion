"use client";

import { useMemo, useRef, useState } from "react";
import {
  EyeOff, ImagePlus, Pencil, Plus, RotateCcw, Search, ShieldAlert, Trash2,
} from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import {
  AdminBadge, AdminButton, AdminCard, AdminCardHeader, AdminDrawer, AdminEmpty, AdminField, AdminInput,
  AdminSelect, AdminStat, AdminTextarea,
} from "@/components/admin/AdminUi";
import { updateAdminData, useAdminDemoData } from "@/lib/admin-demo-store";
import {
  ADMIN_BRANDS, formatAdminDate, productTypesForBrand, recordDesignTakedown, setDesignStatus,
  type AdminDesign, type AdminDesignStatus,
} from "@/lib/admin-demo-data";
import {
  designDraftFrom, designDraftIssues, designFromDraft, designTagsFromInput, designUsage, deleteDesignById,
  emptyDesignDraft, readDesignSvg, upsertDesign, type AdminDesignDraft,
} from "@/lib/admin-designs";

const STATUS_TONES: Record<AdminDesignStatus, "green" | "amber" | "slate"> = {
  Published: "green", Draft: "amber", Hidden: "slate",
};

const bytes = (size: number) => `${Math.max(1, Math.round(size / 1024))} KB`;

/**
 * Designs: upload the artwork as an SVG, then tick the product types it prints on. It is the old post upload
 * with the parts that module could not answer — several product types per design, the tags the search reads,
 * a press note, and the priced variants each type already holds (the link into Options & Prices).
 */
export default function AdminDesigns() {
  const data = useAdminDemoData();
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<"All" | AdminDesignStatus>("All");
  const [draft, setDraft] = useState<AdminDesignDraft | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [tagText, setTagText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [claim, setClaim] = useState<{ designId: string; designName: string } | null>(null);
  const [claimant, setClaimant] = useState("");
  const [note, setNote] = useState("");
  const [claimIssue, setClaimIssue] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const designs = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return data.designs
      .filter((design) => status === "All" || design.status === status)
      .filter((design) => !needle || `${design.name} ${design.author} ${design.product} ${design.tags.join(" ")}`.toLowerCase().includes(needle))
      .slice()
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }, [data.designs, term, status]);

  const published = data.designs.filter((design) => design.status === "Published").length;
  const hidden = data.designs.filter((design) => design.status === "Hidden").length;
  const types = data.productTypes ?? [];

  function openNew() {
    setDraft(emptyDesignDraft());
    setIssues([]);
    setTagText("");
  }

  function openEdit(design: AdminDesign) {
    setDraft(designDraftFrom(design));
    setIssues([]);
    setTagText(design.tags.join(", "));
  }

  async function pickSvg(file: File | null) {
    if (!file || !draft) return;
    setUploading(true);
    setIssues([]);
    try {
      const svg = await readDesignSvg(file);
      setDraft({ ...draft, svg, name: draft.name || file.name.replace(/\.svg$/i, "") });
    } catch (cause) {
      setIssues([cause instanceof Error ? cause.message : "That SVG could not be read."]);
    } finally {
      setUploading(false);
    }
  }

  function toggleType(id: string) {
    if (!draft) return;
    const chosen = draft.productTypes.includes(id)
      ? draft.productTypes.filter((entry) => entry !== id)
      : [...draft.productTypes, id];
    setDraft({ ...draft, productTypes: chosen });
  }

  function save() {
    if (!draft) return;
    const found = designDraftIssues(draft);
    if (found.length) {
      setIssues(found);
      return;
    }
    const now = new Date().toISOString();
    const design = designFromDraft(draft, data, now);
    updateAdminData((current) => upsertDesign(current, design));
    setDraft(null);
    setIssues([]);
  }

  function openClaim(designId: string, designName: string) {
    setClaim({ designId, designName });
    setClaimant("");
    setNote("");
    setClaimIssue("");
  }

  function takeDown() {
    if (!claim) return;
    if (!claimant.trim()) {
      setClaimIssue("Name the claimant: a takedown without a record cannot be answered.");
      return;
    }
    if (!note.trim()) {
      setClaimIssue("Write what was claimed, so the shop can answer it later.");
      return;
    }
    const at = new Date().toISOString();
    updateAdminData((current) => recordDesignTakedown(current, {
      designId: claim.designId, claimant, note, admin: "Admin", at,
    }));
    setClaim(null);
  }

  return (
    <AdminShell
      active="designs"
      title="Designs"
      description="Upload the design SVG, choose the product types it prints on, and see what it is connected to."
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminStat label="Designs" value={String(data.designs.length)} hint="In the library" />
        <AdminStat label="Published" value={String(published)} hint="Shown to shoppers" />
        <AdminStat label="Hidden" value={String(hidden)} hint="Taken down or retired" />
      </div>

      <AdminCard>
        <AdminCardHeader
          title="Design library"
          description="Each design is an SVG plus the product types it prints on. A takedown hides it and keeps the claim; orders already placed are never changed."
        />
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-[#e6e9ed] bg-[#f8f9fb] px-3 text-[#8c95a1] focus-within:border-[#a5d972] focus-within:bg-white">
            <Search size={14} className="shrink-0" />
            <input
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              aria-label="Search designs"
              placeholder="Search a design, an author, a product or a tag..."
              className="min-w-0 flex-1 bg-transparent text-[11px] text-[#252c37] outline-none placeholder:text-[#9da5af]"
            />
          </label>
          <AdminSelect
            value={status}
            onChange={(event) => setStatus(event.target.value as "All" | AdminDesignStatus)}
            aria-label="Filter by status"
            data-design-status-filter
            className="!w-[140px]"
          >
            <option value="All">All designs</option>
            <option value="Published">Published</option>
            <option value="Draft">Draft</option>
            <option value="Hidden">Hidden</option>
          </AdminSelect>
          <AdminButton data-design-new onClick={openNew}><Plus size={14} /> New design</AdminButton>
        </div>

        {designs.length === 0 ? (
          <AdminEmpty title="No design matches" description="Try another word, or upload a design with New design." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-design-grid>
            {designs.map((design) => {
              const usage = designUsage(data, design);
              const claims = data.designTakedowns.filter((entry) => entry.designId === design.id).length;
              return (
                <li key={design.id} data-design-row={design.id} className="flex flex-col rounded-xl border border-[#e6e9ed] bg-white p-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#eef0f3] bg-[#f8f9fb]">
                      {design.svg ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={design.svg.url} alt={`${design.name} artwork`} className="h-full w-full object-contain" />
                      ) : (
                        <span className="text-[9px] font-bold text-[#a2aab4]">No SVG</span>
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="truncate text-[12px] font-bold text-[#202733]">{design.name}</span>
                        <AdminBadge tone={STATUS_TONES[design.status]}>{design.status}</AdminBadge>
                      </div>
                      <span className="block truncate text-[10px] text-[#7b8794]">{design.author} · {formatAdminDate(design.createdAt)}</span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        {usage.types.length ? usage.types.map((type) => (
                          <AdminBadge key={type.id} tone="blue">{type.name}</AdminBadge>
                        )) : <AdminBadge tone="amber">No product type</AdminBadge>}
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 text-[9px] text-[#7b8794]" data-design-usage={design.id}>
                    {usage.products.length} product{usage.products.length === 1 ? "" : "s"} · {usage.variants} priced variant{usage.variants === 1 ? "" : "s"}
                    {claims ? ` · ${claims} claim${claims === 1 ? "" : "s"}` : ""}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                    <AdminButton compact variant="secondary" data-design-edit={design.id} onClick={() => openEdit(design)}>
                      <Pencil size={12} /> Edit
                    </AdminButton>
                    {design.status !== "Hidden" ? (
                      <AdminButton
                        compact variant="secondary" data-design-hide={design.id}
                        onClick={() => updateAdminData((current) => setDesignStatus(current, design.id, "Hidden"))}
                      >
                        <EyeOff size={12} /> Hide
                      </AdminButton>
                    ) : (
                      <AdminButton
                        compact variant="secondary" data-design-restore={design.id}
                        onClick={() => updateAdminData((current) => setDesignStatus(current, design.id, "Published"))}
                      >
                        <RotateCcw size={12} /> Restore
                      </AdminButton>
                    )}
                    <AdminButton compact variant="danger" data-design-claim={design.id} onClick={() => openClaim(design.id, design.name)}>
                      <ShieldAlert size={12} /> Take down
                    </AdminButton>
                    <AdminButton
                      compact
                      variant={confirmDelete === design.id ? "danger" : "secondary"}
                      data-design-delete={design.id}
                      onClick={() => {
                        if (confirmDelete !== design.id) {
                          setConfirmDelete(design.id);
                          return;
                        }
                        updateAdminData((current) => deleteDesignById(current, design.id));
                        setConfirmDelete(null);
                      }}
                    >
                      <Trash2 size={12} /> {confirmDelete === design.id ? "Confirm" : ""}
                    </AdminButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </AdminCard>

      <AdminCard>
        <AdminCardHeader
          title="Takedown record"
          description="Plan §8.1: the shop sells the design, it does not own it. Every claim keeps the claimant, the note and who filed it."
        />
        {data.designTakedowns.length === 0 ? (
          <AdminEmpty title="No takedown yet" description="A claim recorded here hides the design and leaves every order untouched." />
        ) : (
          <ul className="divide-y divide-[#eef0f3]" data-design-claims>
            {data.designTakedowns.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-[11px]">
                <span className="min-w-0">
                  <span className="block font-bold text-[#202733]">{entry.designName}</span>
                  <span className="block text-[10px] text-[#5c6873]">{entry.note}</span>
                </span>
                <span className="text-right text-[9px] text-[#7b8794]">
                  {entry.claimant} · {entry.admin} · {formatAdminDate(entry.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      <AdminDrawer
        open={Boolean(draft)}
        title={draft?.id ? `Edit ${draft.name || "design"}` : "New design"}
        description="Upload the design SVG, then tick every product type it may be printed on."
        onClose={() => setDraft(null)}
        footer={(
          <div className="flex justify-end gap-2">
            <AdminButton variant="secondary" onClick={() => setDraft(null)}>Cancel</AdminButton>
            <AdminButton data-design-save onClick={save}>{draft?.id ? "Save design" : "Add design"}</AdminButton>
          </div>
        )}
      >
        {draft ? (
          <div className="space-y-3">
            <div>
              <span className="mb-1 block text-[10px] font-bold text-[#596574]">Design SVG</span>
              <div className="flex items-start gap-3 rounded-xl border border-dashed border-[#b9d99c] bg-[#f7fbf3] p-3">
                <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white">
                  {draft.svg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={draft.svg.url} alt="Uploaded design preview" className="h-full w-full object-contain" data-design-svg-preview />
                  ) : (
                    <ImagePlus size={22} className="text-[#6aa53f]" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[10px] font-semibold text-[#3f8c22]">
                    {draft.svg ? draft.svg.fileName : "Choose an .svg file (under 2 MB)"}
                  </p>
                  <p className="mt-0.5 text-[9px] text-[#7b8794]">
                    {draft.svg ? bytes(draft.svg.sizeBytes) : "The artwork is stored with the design, so the press opens exactly what you uploaded."}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <AdminButton compact variant="secondary" onClick={() => fileRef.current?.click()} data-design-upload>
                      <ImagePlus size={12} /> {draft.svg ? "Replace SVG" : "Choose SVG"}
                    </AdminButton>
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/svg+xml,.svg"
                    className="sr-only"
                    aria-label="Design SVG file"
                    onChange={(event) => {
                      void pickSvg(event.target.files?.[0] ?? null);
                      event.target.value = "";
                    }}
                  />
                  {uploading ? <p className="mt-1 text-[9px] text-[#7b8794]">Reading the SVG…</p> : null}
                </div>
              </div>
            </div>

            <AdminField label="Design name">
              <AdminInput
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                data-design-name
                aria-label="Design name"
                placeholder="Street Vibes"
              />
            </AdminField>

            <div className="grid gap-3 sm:grid-cols-2">
              <AdminField label="Author">
                <AdminInput
                  value={draft.author}
                  onChange={(event) => setDraft({ ...draft, author: event.target.value })}
                  data-design-author
                  aria-label="Design author"
                  placeholder="MH Fashion"
                />
              </AdminField>
              <AdminField label="Status">
                <AdminSelect
                  value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: event.target.value as AdminDesignStatus })}
                  data-design-state
                  aria-label="Design status"
                >
                  <option value="Published">Published</option>
                  <option value="Draft">Draft</option>
                  <option value="Hidden">Hidden</option>
                </AdminSelect>
              </AdminField>
            </div>

            <div>
              <span className="mb-1 block text-[10px] font-bold text-[#596574]">Product types</span>
              <div className="space-y-2">
                {ADMIN_BRANDS.map((brand) => {
                  const brandTypes = productTypesForBrand(types, brand.id);
                  if (!brandTypes.length) return null;
                  return (
                    <div key={brand.id} data-design-brand={brand.id} className="rounded-lg border border-[#e6e9ed] p-2">
                      <span className="block text-[9px] font-bold uppercase tracking-wide text-[#7b8794]">{brand.label}</span>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {brandTypes.map((type) => {
                          const checked = draft.productTypes.includes(type.id);
                          return (
                            <label
                              key={type.id}
                              data-design-type={type.id}
                              className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${checked ? "border-[#4cae22] bg-[#eef8e6] text-[#3f8c22]" : "border-[#e6e9ed] bg-white text-[#5c6873]"}`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleType(type.id)}
                                aria-label={`Print on ${type.name}`}
                                className="h-3 w-3 [color-scheme:light] accent-[#4cae22]"
                              />
                              {type.name}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-1 text-[9px] text-[#7b8794]">
                The design is offered on the priced variants of these types. Prices live in Options &amp; Prices.
              </p>
            </div>

            <AdminField label="Tags" hint="Comma separated. The shop search reads them.">
              <AdminInput
                value={tagText}
                onChange={(event) => {
                  setTagText(event.target.value);
                  setDraft({ ...draft, tags: designTagsFromInput(event.target.value) });
                }}
                data-design-tags
                aria-label="Design tags"
                placeholder="T-Shirt, Front, Street"
              />
            </AdminField>

            <AdminField label="Press note" hint="Placement, print size, anything the print desk must know.">
              <AdminTextarea
                value={draft.notes}
                onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                data-design-notes
                aria-label="Press note"
                rows={3}
              />
            </AdminField>

            {issues.length ? (
              <ul role="alert" data-design-issues className="space-y-1 rounded-lg bg-[#fdf1f1] px-3 py-2 text-[10px] font-semibold text-[#a63b3b]">
                {issues.map((issue) => <li key={issue}>{issue}</li>)}
              </ul>
            ) : null}
          </div>
        ) : null}
      </AdminDrawer>

      <AdminDrawer
        open={Boolean(claim)}
        title={claim ? `Take down ${claim.designName}` : "Take down a design"}
        description="The design is hidden and the claim is recorded. Orders that already carry it are produced as paid."
        onClose={() => setClaim(null)}
        footer={(
          <div className="flex justify-end gap-2">
            <AdminButton variant="secondary" onClick={() => setClaim(null)}>Cancel</AdminButton>
            <AdminButton variant="danger" data-design-claim-confirm onClick={takeDown}>Take down</AdminButton>
          </div>
        )}
      >
        <div className="space-y-3">
          <AdminField label="Claimant" hint="The person or company making the claim.">
            <AdminInput value={claimant} onChange={(event) => setClaimant(event.target.value)} data-design-claimant aria-label="Claimant" />
          </AdminField>
          <AdminField label="What was claimed" hint="The reference the shop can answer later (a ticket, a message, a rights notice).">
            <AdminTextarea value={note} onChange={(event) => setNote(event.target.value)} data-design-claim-note aria-label="Claim note" rows={4} />
          </AdminField>
          {claimIssue ? <p role="alert" data-design-claim-issue className="rounded-lg bg-[#fdf1f1] px-3 py-2 text-[10px] font-semibold text-[#a63b3b]">{claimIssue}</p> : null}
        </div>
      </AdminDrawer>
    </AdminShell>
  );
}
