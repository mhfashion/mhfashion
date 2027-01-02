"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  EyeOff, ImagePlus, Pencil, Plus, RotateCcw, Search, Trash2,
} from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import {
  AdminBadge, AdminButton, AdminCard, AdminCardHeader, AdminDrawer, AdminEmpty, AdminField, AdminInput,
  AdminSelect, AdminStat, AdminTextarea,
} from "@/components/admin/AdminUi";
import { updateAdminData, useAdminDemoData } from "@/lib/admin-demo-store";
import {
  GLB_MODELS, glbManifestUrl, glbModelKey, glbSegment, glbShelf, glbVariantLabel, parseGlbModelManifest,
  type GlbModelEntry,
} from "@/lib/glb-models";
import { MH_CUTTINGS_OPTIONS } from "@/lib/editor-attributes";
import {
  ADMIN_BRANDS, formatAdminDate, productTypesForBrand, setDesignStatus,
  type AdminDesign, type AdminDesignStatus,
} from "@/lib/admin-demo-data";
import {
  designDraftFrom, designDraftIssues, designFamilyForTypes, designFromDraft, designTagsFromInput, designUsage,
  deleteDesignById, emptyDesignDraft, readDesignSvg, svgTextFromDataUrl, upsertDesign, type AdminDesignDraft,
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
  // The list follows the manifest, so a model uploaded to R2 shows up here without a code change; the
  // shipped shelf is the baseline and stays usable while the bucket is not configured.
  const [bucketModels, setBucketModels] = useState<Record<string, GlbModelEntry> | null>(null);
  useEffect(() => {
    let live = true;
    fetch(glbManifestUrl(), { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        if (!live || !json) return;
        const { manifest } = parseGlbModelManifest(json);
        setBucketModels(Object.fromEntries(manifest.models.map((model) => [glbModelKey(model), model])));
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  const glbModels = useMemo(() => ({ ...GLB_MODELS, ...(bucketModels ?? {}) }), [bucketModels]);
  const shelf = useMemo(() => glbShelf(glbModels), [glbModels]);
  // Every cutting of a product wants its own model; the picker says which folders are still empty.
  const missingCuttingModels = useMemo(
    () => MH_CUTTINGS_OPTIONS
      .map((cutting) => ({ cutting, key: glbModelKey({ brand: "MH Fashion", product: "T-Shirt", variant: glbSegment(cutting) }) }))
      .filter((entry) => !glbModels[entry.key])
      .map((entry) => entry.cutting),
    [glbModels],
  );
  const [issues, setIssues] = useState<string[]>([]);
  const [tagText, setTagText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [glbUploading, setGlbUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const glbFileRef = useRef<HTMLInputElement | null>(null);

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

  async function uploadGlb(file: File | null) {
    if (!file || !draft || !draft.glbProduct || !draft.glbVariant) {
      setIssues(["Choose the GLB product and variant before uploading the model."]);
      return;
    }
    setGlbUploading(true);
    setIssues([]);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("brand", draft.glbBrand || "MH Fashion");
      form.set("product", draft.glbProduct);
      form.set("variant", draft.glbVariant);
      form.set("name", file.name.replace(/\.glb$/i, ""));
      const response = await fetch("/api/admin/glb", { method: "POST", body: form });
      const payload = (await response.json().catch(() => ({}))) as { model?: GlbModelEntry; error?: string; message?: string };
      if (!response.ok || !payload.model) {
        setIssues([payload.message ?? payload.error ?? "The GLB could not be uploaded to R2."]);
        return;
      }
      const entry = payload.model;
      setBucketModels((current) => ({ ...(current ?? GLB_MODELS), [glbModelKey(entry)]: entry }));
      setDraft((current) => current ? { ...current, glbModel: glbModelKey(entry) } : current);
      setNotice(`Saved GLB to R2: ${glbModelKey(entry)}/model.glb`);
    } catch {
      setIssues(["The GLB upload could not be reached. Try again."]);
    } finally {
      setGlbUploading(false);
      if (glbFileRef.current) glbFileRef.current.value = "";
    }
  }

  function toggleType(id: string) {
    if (!draft) return;
    const chosen = draft.productTypes.includes(id)
      ? draft.productTypes.filter((entry) => entry !== id)
      : [...draft.productTypes, id];
    setDraft({ ...draft, productTypes: chosen });
  }

  /**
   * The artwork goes into R2 first, at `designs/<Family>/<Name>.svg`, and the record keeps the public
   * URL. A deployment without the bucket binding keeps the data URL and says so, so a design is never
   * lost silently.
   */
  async function save() {
    if (!draft) return;
    const found = designDraftIssues(draft, glbModels);
    if (found.length) {
      setIssues(found);
      return;
    }
    setSaving(true);
    setIssues([]);
    setNotice(null);
    let next = draft;
    let message: string | null = null;
    const svgText = draft.svg ? svgTextFromDataUrl(draft.svg.url) : "";
    if (svgText) {
      const chosen = types.filter((type) => draft.productTypes.includes(type.id));
      try {
        const response = await fetch("/api/admin/designs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            family: designFamilyForTypes(chosen),
            name: draft.name.trim(),
            svg: svgText,
          }),
        });
        const payload = (await response.json().catch(() => ({}))) as { url?: string; key?: string; error?: string; issues?: string[]; message?: string };
        if (response.ok && typeof payload.url === "string") {
          next = { ...draft, svg: { ...draft.svg!, url: payload.url } };
          message = `Saved to R2: ${payload.key ?? "designs"}`;
        } else if (payload.error === "r2_not_configured") {
          message = "R2 is not bound to this deployment yet, so the design is kept in this browser only.";
        } else if (payload.error === "unauthorized") {
          setIssues(["Sign in with an admin account to save the design into R2."]);
          setSaving(false);
          return;
        } else {
          setIssues(payload.issues ?? [payload.message ?? "The design could not be saved to R2."]);
          setSaving(false);
          return;
        }
      } catch {
        message = "The R2 upload could not be reached, so the design is kept in this browser only.";
      }
    }
    const now = new Date().toISOString();
    const design = designFromDraft(next, data, now);
    updateAdminData((current) => upsertDesign(current, design));
    setDraft(null);
    setIssues([]);
    setNotice(message);
    setSaving(false);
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
          description="Each design is an SVG plus the product types it prints on. Hide takes it out of the shop without deleting the artwork."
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
          <a
            href="/admin/pack-check"
            data-design-pack-check
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e6e9ed] px-3 text-[11px] font-bold text-[#5c6673] hover:bg-[#f8f9fb]"
          >
            Pack check
          </a>
        </div>

        {designs.length === 0 ? (
          <AdminEmpty title="No design matches" description="Try another word, or upload a design with New design." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-design-grid>
            {designs.map((design) => {
              const usage = designUsage(data, design);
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

      {notice ? (
        <p role="status" data-designs-notice className="mb-3 rounded-lg bg-[#f2f8ea] px-3 py-2 text-[11px] font-semibold text-[#3f6b1f]">
          {notice}
        </p>
      ) : null}

      <AdminDrawer
        open={Boolean(draft)}
        title={draft?.id ? `Edit ${draft.name || "design"}` : "New design"}
        description="Upload the design SVG, then tick every product type it may be printed on."
        onClose={() => setDraft(null)}
        footer={(
          <div className="flex justify-end gap-2">
            <AdminButton variant="secondary" onClick={() => setDraft(null)}>Cancel</AdminButton>
            <AdminButton data-design-save onClick={save} disabled={saving}>
              {saving ? "Saving…" : draft?.id ? "Save design" : "Add design"}
            </AdminButton>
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

            <AdminField
              label="Model GLB (required)"
              hint="Product first, then the variant that product actually differs by: a cutting for a T-shirt, a phone model for a phone cover."
            >
              <div className="grid gap-2 sm:grid-cols-3">
                <AdminSelect
                  value={draft.glbProduct}
                  onChange={(event) => {
                    const glbProduct = event.target.value;
                    setDraft({ ...draft, glbProduct, glbVariant: "", glbModel: "" });
                    setIssues((current) => current.filter((issue) => !/model is for|for this design|GLB shelf/.test(issue)));
                  }}
                  aria-label="Model product"
                  data-design-glb-product
                  aria-invalid={!draft.glbProduct}
                  className={!draft.glbProduct ? "!border-[#d98b8b]" : undefined}
                >
                  <option value="">Choose a product…</option>
                  {shelf.map((row) => (
                    <option key={`${row.brand}/${row.product}`} value={row.product}>{row.brand} · {row.product}</option>
                  ))}
                </AdminSelect>
                <AdminSelect
                  value={draft.glbVariant}
                  onChange={(event) => {
                    const glbVariant = event.target.value;
                    const row = shelf.find((entry) => entry.product === draft.glbProduct);
                    const match = row?.variants.find((variant) => variant.variant === glbVariant);
                    setDraft({ ...draft, glbVariant, glbModel: match?.key ?? "" });
                    setIssues((current) => current.filter((issue) => !/for this design|GLB shelf/.test(issue)));
                  }}
                  aria-label={draft.glbProduct ? `${glbVariantLabel(draft.glbProduct)} model` : "Model variant"}
                  data-design-glb-variant
                  disabled={!draft.glbProduct}
                  aria-invalid={Boolean(draft.glbProduct) && !draft.glbVariant}
                  className={draft.glbProduct && !draft.glbVariant ? "!border-[#d98b8b]" : undefined}
                >
                  <option value="">
                    {draft.glbProduct ? `Choose a ${glbVariantLabel(draft.glbProduct).toLowerCase()}…` : "Choose a product first"}
                  </option>
                  {(shelf.find((entry) => entry.product === draft.glbProduct)?.variants ?? []).map((variant) => (
                    <option key={variant.key} value={variant.variant}>{variant.label}</option>
                  ))}
                </AdminSelect>
                <p className="flex items-center rounded-lg bg-[#f7f9fb] px-2.5 text-[9px] font-semibold text-[#5e6b77]" data-design-glb-note>
                  {draft.glbModel
                    ? `/glb/${draft.glbModel}/model.glb`
                    : "A design cannot be posted until its model is chosen."}
                </p>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <AdminButton compact variant="secondary" onClick={() => glbFileRef.current?.click()} disabled={glbUploading} data-design-glb-upload>
                  <ImagePlus size={12} /> {glbUploading ? "Uploading GLB…" : "Upload GLB to R2"}
                </AdminButton>
                <input
                  ref={glbFileRef}
                  type="file"
                  accept="model/gltf-binary,.glb"
                  className="sr-only"
                  aria-label="Model GLB file"
                  onChange={(event) => void uploadGlb(event.target.files?.[0] ?? null)}
                />
                <span className="text-[9px] text-[#7b8794]">The upload updates <code>glb/manifest.json</code> automatically.</span>
              </div>
              {missingCuttingModels.length ? (
                <p className="mt-1 text-[9px] font-semibold text-[#a2701e]" data-design-glb-missing>
                  No model yet for {missingCuttingModels.join(", ")} — each cutting needs its own
                  {" "}<code>glb/mh-fashion/t-shirt/&lt;cutting&gt;/model.glb</code>.
                </p>
              ) : null}
            </AdminField>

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

    </AdminShell>
  );
}
