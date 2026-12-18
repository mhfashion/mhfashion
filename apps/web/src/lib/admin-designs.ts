import {
  normalizeDesign, parseProductTags,
  type AdminDemoData, type AdminDesign, type AdminDesignStatus, type AdminDesignSvg, type AdminProductType,
} from "@/lib/admin-demo-data";
import { GLB_MODELS, glbModelKey, glbVariantLabel, type GlbBrand, type GlbModelEntry } from "@/lib/glb-models";

/**
 * A design is the artwork the shop prints, uploaded as an SVG and filed against the product types it can be
 * printed on. It is the successor of the old post upload — the SVG and the product selection are the same
 * idea — with the parts that module could not answer: several product types per design, the tags the search
 * reads, a note for the press, and the priced variants each type already holds.
 */

export const DESIGN_SVG_MAX_BYTES = 2 * 1024 * 1024;
export const DESIGN_TAG_LIMIT = 8;
export const DESIGN_TAG_MAX_LENGTH = 24;

export type AdminDesignDraft = {
  id: string | null;
  name: string;
  author: string;
  status: AdminDesignStatus;
  svg: AdminDesignSvg | null;
  productTypes: string[];
  /** The shelf row this design is photographed on, picked in three steps: brand → product → variant. */
  glbBrand: GlbBrand | "";
  glbProduct: string;
  glbVariant: string;
  /** The composed shelf key (`mh-fashion/t-shirt/crew-neck`); stored on the design. */
  glbModel: string;
  tags: string[];
  notes: string;
};

export function emptyDesignDraft(): AdminDesignDraft {
  return {
    id: null, name: "", author: "", status: "Published", svg: null, productTypes: [],
    glbBrand: "", glbProduct: "", glbVariant: "", glbModel: "", tags: [], notes: "",
  };
}

export function designDraftFrom(design: AdminDesign): AdminDesignDraft {
  const shelf = design.glbModel ? GLB_MODELS[design.glbModel] : undefined;
  return {
    id: design.id,
    name: design.name,
    author: design.author,
    status: design.status,
    svg: design.svg ?? null,
    productTypes: [...design.productTypes],
    glbBrand: shelf?.brand ?? "",
    glbProduct: shelf?.product ?? "",
    glbVariant: shelf?.variant ?? "",
    glbModel: design.glbModel ?? "",
    tags: [...design.tags],
    notes: design.notes ?? "",
  };
}

/** Every problem in one pass, so the drawer marks all of them instead of one at a time. */
export function designDraftIssues(
  draft: AdminDesignDraft,
  models: Record<string, GlbModelEntry> = GLB_MODELS,
): string[] {
  const issues: string[] = [];
  if (!draft.name.trim()) issues.push("Give the design a name.");
  if (!draft.svg) issues.push("Upload the design SVG.");
  if (draft.productTypes.length === 0) issues.push("Choose at least one product type to print it on.");
  if (!draft.glbProduct) issues.push("Choose the product this design's model is for.");
  else if (!draft.glbVariant) issues.push(`Choose the ${glbVariantLabel(draft.glbProduct).toLowerCase()} for this design.`);
  else if (!models[draft.glbModel]) issues.push(`"${draft.glbModel}" is not a model on the GLB shelf.`);
  if (draft.tags.length > DESIGN_TAG_LIMIT) issues.push(`Keep the tags to ${DESIGN_TAG_LIMIT}.`);
  if (draft.tags.some((tag) => tag.length > DESIGN_TAG_MAX_LENGTH)) {
    issues.push(`A tag can be at most ${DESIGN_TAG_MAX_LENGTH} characters.`);
  }
  return issues;
}

export function designFromDraft(draft: AdminDesignDraft, data: AdminDemoData, now: string): AdminDesign {
  const allTypes = data.productTypes ?? [];
  const types = allTypes.filter((type) => draft.productTypes.includes(type.id));
  const primary = types[0] ?? allTypes[0];
  const product = data.products.find((entry) => entry.category === primary?.category);
  return {
    id: draft.id ?? `design-${now.replace(/\D/g, "").slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`,
    name: draft.name.trim(),
    author: draft.author.trim() || "MH Fashion",
    product: product?.name ?? primary?.name ?? "",
    createdAt: data.designs.find((entry) => entry.id === draft.id)?.createdAt ?? now,
    status: draft.status,
    downloads: data.designs.find((entry) => entry.id === draft.id)?.downloads ?? 0,
    svg: draft.svg,
    productTypes: types.map((type) => type.id),
    glbModel: draft.glbModel || glbModelKey({ brand: (draft.glbBrand || "MH Fashion") as GlbBrand, product: draft.glbProduct as never, variant: draft.glbVariant }),
    tags: [...draft.tags],
    notes: draft.notes.trim(),
    updatedAt: now,
  };
}

/** Insert or replace by id, so the drawer serves both New and Edit. */
export function upsertDesign(data: AdminDemoData, design: AdminDesign): AdminDemoData {
  const exists = data.designs.some((entry) => entry.id === design.id);
  return {
    ...data,
    designs: exists
      ? data.designs.map((entry) => (entry.id === design.id ? design : entry))
      : [design, ...data.designs],
  };
}

export function deleteDesignById(data: AdminDemoData, designId: string): AdminDemoData {
  return { ...data, designs: data.designs.filter((entry) => entry.id !== designId) };
}

export type DesignUsage = {
  types: AdminProductType[];
  products: { id: string; name: string }[];
  /** Priced variants of those products, i.e. the rows a customer can actually order the design on. */
  variants: number;
};

/**
 * What the design is connected to: the product types it was filed on, the products those types own and how
 * many priced variants exist. This is the link into Options & Prices — a design with no priced variant can be
 * uploaded but not sold, and the card says so.
 */
export function designUsage(data: AdminDemoData, design: AdminDesign): DesignUsage {
  const types = (data.productTypes ?? []).filter((type) => design.productTypes.includes(type.id));
  const products = data.products.filter((product) => types.some((type) => type.category === product.category));
  const variants = data.productPrices.filter((row) => (
    products.some((product) => product.id === row.productId) && row.priceKs > 0
  )).length;
  return { types, products: products.map((product) => ({ id: product.id, name: product.name })), variants };
}

/** Read a picked file as a data URL, the same shape the posts module stores until R2 is provisioned. */
export async function readDesignSvg(file: File): Promise<AdminDesignSvg> {
  if (!/\.svg$/i.test(file.name) && file.type !== "image/svg+xml") {
    throw new Error("Choose an .svg file.");
  }
  if (file.size > DESIGN_SVG_MAX_BYTES) throw new Error("SVG must stay under 2 MB.");
  const source = await file.text();
  if (!source.trim()) throw new Error("That SVG file is empty.");
  if (!/<svg[\s>]/i.test(source)) throw new Error("That file is not an SVG drawing.");
  return {
    url: `data:image/svg+xml;utf8,${encodeURIComponent(source)}`,
    fileName: file.name,
    sizeBytes: file.size,
  };
}

/** The R2 folder a design is filed under: the phone and bag packs live in their own folders. */
export const DESIGN_FAMILY_BY_CATEGORY: Record<string, string> = {
  "T-Shirt": "T-Shirts",
  "Kids T-Shirt": "T-Shirts",
  Hoodie: "Hoodies",
  Polo: "Polos",
  Jersey: "Jerseys",
  Cap: "Caps",
  Cup: "Cups",
  Accessory: "Accessories",
};

/** `Phone Cover` → `Phones`, `Tote Bag` → `Bags`, else the category's folder (`T-Shirts`). */
export function designFamilyForTypes(types: { name: string; category: string }[]): string {
  const first = types[0];
  if (!first) return "Designs";
  if (/phone/i.test(first.name)) return "Phones";
  if (/bag|tote/i.test(first.name)) return "Bags";
  return DESIGN_FAMILY_BY_CATEGORY[first.category] ?? "Designs";
}

/** The uploaded artwork as text, from the data URL the picker builds. */
export function svgTextFromDataUrl(url: string): string {
  const prefix = "data:image/svg+xml;utf8,";
  if (!url.startsWith(prefix)) return "";
  try {
    return decodeURIComponent(url.slice(prefix.length));
  } catch {
    return "";
  }
}

export function designTagsFromInput(input: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of input.split(/[,\n]/)) {
    const tag = part.trim().replace(/\s+/g, " ").slice(0, DESIGN_TAG_MAX_LENGTH);
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
    if (tags.length === DESIGN_TAG_LIMIT) break;
  }
  return tags;
}

export { normalizeDesign, parseProductTags };
