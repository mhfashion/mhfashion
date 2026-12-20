import type { EditorProduct } from "@/lib/editor-product";
import { GLB_MODELS, glbModelFor, glbSegment, isSafeModelVariant, type GlbModelEntry } from "@/lib/glb-models";
import { R2_ASSET_PACKS, r2PackUrls, type R2AssetPack } from "@/lib/r2-assets";

/**
 * One resolver for the three files that dress a product: the authored GLB, the print-area SVG mockup
 * and the sample design. Every surface (the 2D card, the 3D card, the product page, the admin picker)
 * asks this module, so they cannot disagree about which file a product wears.
 *
 * The order is fixed (owner, 2026-12-20):
 *   1. the R2 pack — the shop's own folder layout, exact variant first, then its parents;
 *   2. the shipped GLB shelf (`public/glb/…`) for a product the bucket has no file for;
 *   3. the SVG-extruded surface when neither exists (no GLB URL at all).
 * The mockup SVG follows the same rule: the pack's print-area SVG, else the built-in definition.
 */

export type GlbSource = "r2" | "shelf" | "svg";
export type MockupSource = "r2" | "builtin";

export type ResolvedGlb = {
  /** `null` means "no authored model": the product's own SVG panels are extruded. */
  url: string | null;
  fallback?: string;
  source: GlbSource;
};

export type ResolvedMockup = { url: string | null; source: MockupSource };

export type ResolvedAssetPack = {
  product: EditorProduct;
  /** The variant asked for, as the caller gave it (`crew-neck`, `samsung/galaxy-s24`). */
  variant: string | null;
  pack: R2AssetPack | null;
  glb: ResolvedGlb;
  mockup: ResolvedMockup;
  designSvgUrl?: string;
  /** Why a file came from a fallback instead of the pack (shown by the pack check). */
  issues: string[];
};

/** The dashed form the shelf and the pack compare: `Samsung/Galaxy S24` → `samsung/galaxy-s24`. */
export function packVariantKey(variant: string): string {
  return variant
    .split("/")
    .map((segment) => glbSegment(segment))
    .filter(Boolean)
    .join("/");
}

/** The variant a pack declares, dashed; a pack with no `variant` dresses the whole product. */
export function packDeclaredVariant(pack: R2AssetPack): string | null {
  return pack.variant ? packVariantKey(pack.variant) : null;
}

/**
 * The pack that dresses a variant: the exact one, then each parent (`samsung/galaxy-s24` →
 * `samsung`), then a pack whose folder or file names the variant's last segment (the bucket
 * folders are the owner's names: `iphones/iphone17promax/iphone-17-pro-max.glb`), then the
 * product-level pack.
 */
export function packForVariant(
  product: EditorProduct,
  variant: string | null | undefined,
  packs: R2AssetPack[] = R2_ASSET_PACKS,
): R2AssetPack | null {
  const own = packs.filter((pack) => pack.product === product);
  if (!own.length) return null;
  const wanted = variant ? packVariantKey(variant) : "";
  const segments = wanted ? wanted.split("/") : [];
  for (let length = segments.length; length > 0; length -= 1) {
    const key = segments.slice(0, length).join("/");
    const exact = own.find((pack) => packDeclaredVariant(pack) === key);
    if (exact) return exact;
  }
  const last = segments[segments.length - 1];
  if (last) {
    const byFolder = own.find((pack) => [pack.model, pack.file, pack.mockupModel, pack.mockupFile]
      .some((name) => name && glbSegment(name) === last));
    if (byFolder) return byFolder;
  }
  return own.find((pack) => !pack.variant) ?? own[0] ?? null;
}

export type AssetPackRequest = {
  product: EditorProduct;
  variant?: string | null;
  packs?: R2AssetPack[];
  shelf?: Record<string, GlbModelEntry>;
  /** The built-in definition's own files, used when the bucket and the shelf have nothing. */
  builtin?: { mockupUrl?: string | null; modelUrl?: string | null; modelFallback?: string | null };
};

export function resolveAssetPack({
  product,
  variant,
  packs = R2_ASSET_PACKS,
  shelf = GLB_MODELS,
  builtin,
}: AssetPackRequest): ResolvedAssetPack {
  const issues: string[] = [];
  const pack = packForVariant(product, variant, packs);
  const urls = pack ? r2PackUrls(pack) : null;
  const asked = variant ? packVariantKey(variant) : null;

  let glb: ResolvedGlb;
  if (urls?.modelUrl) {
    glb = { url: urls.modelUrl, source: "r2" };
    const declared = pack ? packDeclaredVariant(pack) : null;
    if (asked && declared && declared !== asked) {
      issues.push(`the ${declared} pack is standing in for ${asked}`);
    } else if (asked && !declared) {
      issues.push(`the ${pack?.model ?? "product"} pack is standing in for ${asked}`);
    }
  } else {
    const shelfVariant = asked && isSafeModelVariant(asked) ? asked : null;
    const model = glbModelFor({ product, variant: shelfVariant }, shelf);
    glb = model
      ? { url: model.url, fallback: model.fallback, source: "shelf" }
      : { url: builtin?.modelUrl ?? null, fallback: builtin?.modelFallback ?? undefined, source: "svg" };
    if (model) issues.push("the bucket has no pack model; the shipped GLB shelf is used");
  }

  const mockup: ResolvedMockup = urls?.mockupSvgUrl
    ? { url: urls.mockupSvgUrl, source: "r2" }
    : { url: builtin?.mockupUrl ?? null, source: "builtin" };
  if (pack && !urls?.mockupSvgUrl) issues.push("the pack has no print-area SVG");

  return {
    product,
    variant: variant ?? null,
    pack,
    glb,
    mockup,
    designSvgUrl: urls?.designSvgUrl,
    issues,
  };
}
