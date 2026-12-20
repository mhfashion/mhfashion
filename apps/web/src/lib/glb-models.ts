import type { EditorProduct } from "@/lib/editor-product";

/**
 * The GLB shelf: `public/glb/<brand>/<product>/<variant>/model.glb`, listed in `public/glb/manifest.json`.
 *
 * Brand → product → variant mirrors how the shop actually differs: a T-shirt changes with its cutting
 * (Crew Neck, V-Neck, Polo, Round Neck), a phone cover with the phone it fits (Samsung → Galaxy S24).
 * A product with no model is not an error — the editor extrudes the product's own SVG panels — so adding a
 * model is a folder plus a manifest row, and the editor falls back down the chain by itself.
 */

export const GLB_MODEL_ROOT = "/glb";
export const GLB_MODEL_FILE = "model.glb";
export const GLB_MAGIC = "glTF";
export const GLB_BRANDS = ["MH Fashion", "Nyein"] as const;
export type GlbBrand = (typeof GLB_BRANDS)[number];

export type GlbModelEntry = {
  brand: GlbBrand;
  /** The editor product it dresses. */
  product: EditorProduct;
  /** One or more dashed segments below the product: `crew-neck`, `samsung/galaxy-s24`. */
  variant: string;
  name: string;
  /** Public URL, normally `/glb/<brand>/<product>/<variant>/model.glb`. */
  url: string;
  /** Tried when `url` fails (an R2 copy, a previous revision). */
  fallback?: string;
  note?: string;
};

export type GlbModelManifest = { version: number; note?: string; models: GlbModelEntry[] };

/** The folder name a brand or product uses: `MH Fashion` → `mh-fashion`. */
export function glbSegment(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const isSafeModelSegment = (segment: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(segment);

/** `samsung/galaxy-s24` is safe; `../etc`, `/abs` and `Samsung` are not. */
export function isSafeModelVariant(variant: string): boolean {
  const segments = variant.split("/");
  return segments.length > 0 && segments.every(isSafeModelSegment);
}

/** `mh-fashion/t-shirt/crew-neck` — the shelf key of a model. */
export function glbModelKey(entry: Pick<GlbModelEntry, "brand" | "product" | "variant">): string {
  return [glbSegment(entry.brand), glbSegment(entry.product), entry.variant].join("/");
}

export function glbModelPath(key: string): string {
  return `${GLB_MODEL_ROOT}/${key}/${GLB_MODEL_FILE}`;
}

export type GlbModelSelection = { brand?: GlbBrand; product: EditorProduct; variant?: string | null };

/**
 * The chain the editor walks: the exact variant, then its parents (`samsung/galaxy-s24` → `samsung`),
 * then the product-level model, then nothing (the SVG-extruded surface).
 */
export function glbModelCandidates({ brand = "MH Fashion", product, variant }: GlbModelSelection): string[] {
  const head = `${glbSegment(brand)}/${glbSegment(product)}`;
  const keys: string[] = [];
  if (variant && isSafeModelVariant(variant)) {
    const segments = variant.split("/");
    for (let length = segments.length; length > 0; length -= 1) keys.push(`${head}/${segments.slice(0, length).join("/")}`);
  }
  keys.push(`${head}/default`, head);
  return keys;
}

/** The models the editor ships with, keyed by shelf key. */
export const GLB_MODELS: Record<string, GlbModelEntry> = {
  "mh-fashion/t-shirt/crew-neck": {
    brand: "MH Fashion",
    product: "T-Shirt",
    variant: "crew-neck",
    name: "T-shirt · Oversized · Crew Neck",
    url: glbModelPath("mh-fashion/t-shirt/crew-neck"),
  },
};

/** Where the manifest is read from: the R2 copy when the bucket is configured, else the shipped file. */
export function glbManifestUrl(): string {
  const base = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? "").replace(/\/+$/, "");
  return base ? `${base}/glb/manifest.json` : `${GLB_MODEL_ROOT}/manifest.json`;
}

/** The word a product's third select uses: a T-shirt has cuttings, a phone cover has phone models. */
export function glbVariantLabel(product: string): string {
  if (/t-?shirt|jersey|hoodie|polo/i.test(product)) return "Cutting";
  if (/phone/i.test(product)) return "Phone model";
  if (/bag|tote/i.test(product)) return "Size";
  if (/cup|mug/i.test(product)) return "Type";
  return "Variant";
}

/** `samsung/galaxy-s24` → `Samsung · Galaxy S24`, so a phone reads as a phone. */
export function glbVariantDisplay(variant: string): string {
  return variant
    .split("/")
    .map((segment) => segment.split("-").map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word)).join(" "))
    .join(" · ");
}

export type GlbShelfProduct = {
  brand: GlbBrand;
  product: EditorProduct;
  variants: { key: string; variant: string; label: string }[];
};

/**
 * The shelf as the admin picks it: product first, then its own variants. Order follows the list it is
 * given, so the manifest (or `GLB_MODELS`) decides the reading order and nothing is sorted by accident.
 */
export function glbShelf(models: Record<string, GlbModelEntry> = GLB_MODELS): GlbShelfProduct[] {
  const shelf: GlbShelfProduct[] = [];
  for (const [key, entry] of Object.entries(models)) {
    const product = shelf.find((row) => row.brand === entry.brand && row.product === entry.product);
    const target = product ?? { brand: entry.brand, product: entry.product, variants: [] };
    if (!product) shelf.push(target);
    target.variants.push({ key, variant: entry.variant, label: glbVariantDisplay(entry.variant) });
  }
  return shelf;
}

/** The first shelf row the chain names; `models` lets a caller pass the manifest's merged list. */
export function glbModelFor(selection: GlbModelSelection, models: Record<string, GlbModelEntry> = GLB_MODELS): GlbModelEntry | null {
  for (const key of glbModelCandidates(selection)) {
    const entry = models[key];
    if (entry) return entry;
  }
  return null;
}

/**
 * The manifest is the shop's own list: it can name a model the code does not know yet (a bag arrives before
 * its product definition). A malformed row is dropped rather than throwing, so one bad entry cannot take the
 * shelf down; the reason is reported so the check script and a test can name it.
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
    const brand = GLB_BRANDS.find((candidate) => candidate === raw?.brand);
    const product = typeof raw?.product === "string" ? raw.product.trim() : "";
    const variant = typeof raw?.variant === "string" ? raw.variant.trim() : "";
    const url = typeof raw?.url === "string" ? raw.url.trim() : "";
    if (!brand) {
      issues.push(`"${variant || product || "?"}": the brand must be one of ${GLB_BRANDS.join(", ")}`);
      continue;
    }
    if (!product) {
      issues.push(`"${variant || "?"}": no product named`);
      continue;
    }
    if (!variant || !isSafeModelVariant(variant)) {
      issues.push(`"${variant || "?"}": the variant must be lowercase, dashed and slash-separated`);
      continue;
    }
    if (!url.startsWith("/") && !/^https?:\/\//.test(url)) {
      issues.push(`"${variant}": the url must be a path or an https address`);
      continue;
    }
    const key = glbModelKey({ brand, product: product as EditorProduct, variant });
    if (seen.has(key)) {
      issues.push(`"${key}": listed twice`);
      continue;
    }
    seen.add(key);
    models.push({
      brand,
      product: product as EditorProduct,
      variant,
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : key,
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
