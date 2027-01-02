import type { EditorProduct } from "@/lib/editor-product";

/**
 * The shop's R2 asset layout (owner, 2026-12-17):
 *
 *   GLB/<Family>/<series>/<model>/<file>.glb
 *   mockups/<Family>/<series>/<model>/<file>.svg
 *   designs/<Family>/<design name>.svg
 *
 * One pack ties a product to the three files that make its mockup: the print-area SVG, the authored
 * GLB and (optionally) a sample design. The folders are the owner's own names — `Phones`, `iphones`,
 * `iphone6` — so the segments keep their case and spaces and are only percent-encoded, never
 * slugified: a renamed folder must not silently point at a different object.
 */

export const R2_DEFAULT_PUBLIC_URL = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev";

export const R2_ASSET_BASE = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? R2_DEFAULT_PUBLIC_URL)
  .trim()
  .replace(/\/+$/, "");

export type R2AssetPack = {
  /** The editor product this pack dresses. */
  product: EditorProduct;
  /** The shelf variant it dresses, when it is one of several (`crew-neck`, `samsung/galaxy-s24`). */
  variant?: string;
  /** `Phones`, `T-Shirts`. */
  family: string;
  /** `iphones`, `tees`. */
  series: string;
  /** The model folder: `iphone6`. */
  model: string;
  /** The file stem: `iphone-6` → `iphone-6.glb`, `iphone-6.svg`. */
  file: string;
  /** The mockup folder, when the 2D SVG has not been redrawn for the newer model yet. */
  mockupModel?: string;
  /** The mockup file stem, likewise. */
  mockupFile?: string;
  /** The design SVG stem under `designs/<family>/`: `iphone-6 Design 1`. */
  design?: string;
  /**
   * Why the pack is not final yet (owner, 2026-12-20): the iPhone 17 Pro Max GLB is paired with the
   * iPhone 6 print-area SVG and design until its own pair is uploaded. The pack check prints it.
   */
  provisional?: string;
  /** Explicit URLs for a file that predates the folder layout (the shipped T-shirt pair). */
  mockupUrl?: string;
  modelUrl?: string;
};

export type R2AssetUrls = {
  mockupSvgUrl: string;
  modelUrl: string;
  designSvgUrl?: string;
};

const SEGMENT = /^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,63})$/;

/**
 * A folder or file name the shop may type: letters, digits, spaces, `.`, `_` and `-`. No `/`, no
 * `..`, no leading dot and no URL syntax, so a pack can never address another host or escape its
 * prefix.
 */
export function isSafeR2Segment(segment: string): boolean {
  return SEGMENT.test(segment) && !segment.includes("..") && !/[ .]$/.test(segment);
}

/** Stable folder slug for catalogue assets; unlike pack names, library slugs are lowercase and URL-safe. */
export function r2Slug(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/** `iphone-6 Design 1` → `iphone-6%20Design%201`; a slash or `..` is refused outright. */
export function r2EncodeSegment(segment: string): string {
  if (!isSafeR2Segment(segment)) throw new Error(`Unsafe R2 segment: ${segment}`);
  return encodeURIComponent(segment);
}

function assetUrl(base: string, segments: string[], file: string): string {
  const path = segments.map(r2EncodeSegment).join("/");
  return `${base}/${path}/${encodeURIComponent(file)}`;
}

/** The three URLs a pack resolves to, under `base` (the public bucket origin). */
export function r2PackUrls(pack: R2AssetPack, base: string = R2_ASSET_BASE): R2AssetUrls {
  const folder = [pack.family, pack.series, pack.model];
  const mockupFolder = [pack.family, pack.series, pack.mockupModel ?? pack.model];
  return {
    mockupSvgUrl: pack.mockupUrl ?? assetUrl(base, ["mockups", ...mockupFolder], `${pack.mockupFile ?? pack.file}.svg`),
    modelUrl: pack.modelUrl ?? assetUrl(base, ["GLB", ...folder], `${pack.file}.glb`),
    designSvgUrl: pack.design
      ? `${base}/designs/${r2EncodeSegment(pack.family)}/${encodeURIComponent(`${pack.design}.svg`)}`
      : undefined,
  };
}

/**
 * The packs the shop has uploaded. Every completed pack points at a versioned 2D/3D bundle so a
 * future cutting can be added without changing an older product's URLs.
 */
export const R2_ASSET_PACKS: R2AssetPack[] = [
  {
    product: "Phone",
    variant: "apple/iphone-17-pro-max",
    family: "Phones",
    series: "iphones",
    model: "iphone17promax",
    file: "iphone-17-pro-max",
    provisional: "borrowed print area: the iPhone 6 SVG and design stand in until the 17 Pro Max pair is uploaded",
    // The 17 Pro Max GLB is the newest model; its 2D print-area SVG is not uploaded yet, so the
    // iphone-6 drawing stays on the flat card until `mockups/.../iphone17promax/` lands.
    mockupModel: "iphone6",
    mockupFile: "iphone-6",
    design: "iphone-6 Design 1",
  },
  {
    product: "Bag",
    variant: "tote-bag",
    family: "Bags",
    series: "totes",
    model: "tote-bag",
    file: "tote-bag",
    mockupUrl: "/editor/mockups/2d/tote-bag.svg",
    modelUrl: `${R2_ASSET_BASE}/GLB/Bags/tote-bag.glb`,
  },
  {
    product: "T-Shirt",
    variant: "oversized-crew-neck",
    family: "tshirt",
    series: "oversized",
    model: "v1",
    file: "t-shirt",
    mockupUrl: `${R2_ASSET_BASE}/mockups/tshirt/oversized/v1/2d/pattern.svg`,
    modelUrl: `${R2_ASSET_BASE}/mockups/tshirt/oversized/v1/3d/garment.glb`,
  },
];

/**
 * The pack that dresses a product: the exact variant first, then a pack that declares none, then the
 * product's first pack. `lib/asset-pack.ts` is the resolver every surface asks; this is its older
 * two-argument form, kept for callers that only need the URLs.
 */
export function r2AssetPackFor(product: EditorProduct, variant?: string | null): R2AssetPack | null {
  const packs = R2_ASSET_PACKS.filter((pack) => pack.product === product);
  if (!packs.length) return null;
  if (variant) {
    const exact = packs.find((pack) => pack.variant === variant);
    if (exact) return exact;
  }
  return packs.find((pack) => !pack.variant) ?? packs[0] ?? null;
}

/** The URLs a product's mockup loads, or null when the shop has uploaded nothing for it. */
export function r2AssetsFor(product: EditorProduct, variant?: string | null): R2AssetUrls | null {
  const pack = r2AssetPackFor(product, variant);
  return pack ? r2PackUrls(pack) : null;
}
