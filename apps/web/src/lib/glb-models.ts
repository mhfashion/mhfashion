import type { EditorProduct } from "@/lib/editor-product";

/**
 * The GLB shelf. One folder per product: `public/glb/<slug>/model.glb`, listed in `public/glb/manifest.json`.
 * A product with no model is not an error — the editor extrudes the product's own SVG panels into a 3D
 * surface — so adding a model is a folder plus a manifest row, and nothing in the editor changes.
 */

export const GLB_MODEL_ROOT = "/glb";
export const GLB_MODEL_FILE = "model.glb";
export const GLB_MAGIC = "glTF";

export type GlbModelEntry = {
  /** Folder name under `public/glb/`; lowercase and dashed so it is safe in a URL. */
  slug: string;
  /** The editor product it dresses. */
  product: EditorProduct;
  name: string;
  /** Public URL, normally `/glb/<slug>/model.glb`. */
  url: string;
  /** Tried when `url` fails (an R2 copy, a previous revision). */
  fallback?: string;
  note?: string;
};

export type GlbModelManifest = { version: number; note?: string; models: GlbModelEntry[] };

export const isSafeModelSlug = (slug: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);

export function glbModelPath(slug: string): string {
  return `${GLB_MODEL_ROOT}/${slug}/${GLB_MODEL_FILE}`;
}

/** The models the editor knows without reading the manifest, keyed by product. */
export const GLB_MODELS: Partial<Record<EditorProduct, GlbModelEntry>> = {
  "T-Shirt": {
    slug: "t-shirt",
    product: "T-Shirt",
    name: "T-shirt, oversized base",
    url: glbModelPath("t-shirt"),
  },
};

export function glbModelFor(product: EditorProduct): GlbModelEntry | null {
  return GLB_MODELS[product] ?? null;
}

/**
 * The manifest is the shop's own list: it can name a model the code does not know yet (a bag arrives
 * before its product definition). A malformed row is dropped rather than throwing, so one bad entry cannot
 * take the shelf down; the reason is reported so the check script and a test can name it.
 */
export function parseGlbModelManifest(input: unknown): { manifest: GlbModelManifest; issues: string[] } {
  const issues: string[] = [];
  const source = (input ?? {}) as Partial<GlbModelManifest>;
  if (!Array.isArray(source.models)) {
    return { manifest: { version: 1, models: [] }, issues: ["manifest has no models list"] };
  }
  const seen = new Set<string>();
  const models: GlbModelEntry[] = [];
  for (const raw of source.models as Partial<GlbModelEntry>[]) {
    const slug = typeof raw?.slug === "string" ? raw.slug.trim() : "";
    const product = typeof raw?.product === "string" ? raw.product.trim() : "";
    const url = typeof raw?.url === "string" ? raw.url.trim() : "";
    if (!slug || !isSafeModelSlug(slug)) {
      issues.push(`"${slug || "?"}": the slug must be lowercase and dashed`);
      continue;
    }
    if (seen.has(slug)) {
      issues.push(`"${slug}": listed twice`);
      continue;
    }
    if (!product) {
      issues.push(`"${slug}": no product named`);
      continue;
    }
    if (!url.startsWith("/") && !/^https?:\/\//.test(url)) {
      issues.push(`"${slug}": the url must be a path or an https address`);
      continue;
    }
    seen.add(slug);
    models.push({
      slug,
      product: product as EditorProduct,
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : slug,
      url,
      fallback: typeof raw.fallback === "string" && raw.fallback.trim() ? raw.fallback.trim() : undefined,
      note: typeof raw.note === "string" ? raw.note : undefined,
    });
  }
  return { manifest: { version: Number.isFinite(source.version) ? Number(source.version) : 1, note: source.note, models }, issues };
}

/** A GLB starts with the four ASCII bytes `glTF`; anything else is a mislabelled file. */
export function isGlbBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  return String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === GLB_MAGIC;
}
