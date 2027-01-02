import type { EditorProduct } from "@/lib/editor-product";
import type { R2AssetPack } from "@/lib/r2-assets";

/**
 * The bucket is the source of truth for a pack; the code only knows the folder convention:
 *
 *   GLB/<Family>/<series>/<model>/<file>.glb      the authored model
 *   mockups/<Family>/<series>/<model>/<file>.svg  its print-area drawing
 *   designs/<Family>/<design name>.svg            a sample design
 *
 * The `mhfashionwk` listing Worker answers the bucket as JSON (Doc/R2-LIST-WORKER.md). This module
 * turns that JSON into packs without touching the network, so the pack check, a test and a future
 * build step all read the same list. `R2_ASSET_PACKS` stays the built-in fallback for a shop whose
 * Worker is not deployed or is down.
 */

export const R2_LISTING_URL = (process.env.NEXT_PUBLIC_R2_LISTING_URL ?? "https://mhfashionwk.mhfashionmm.workers.dev").replace(/\/+$/, "");

export type R2ListingFile = { key: string; size?: number };

export type R2Listing = { glb: R2ListingFile[]; mockups: R2ListingFile[]; designs: R2ListingFile[] };

const FAMILY_PRODUCTS: { pattern: RegExp; product: EditorProduct }[] = [
  { pattern: /phone|iphone|case/i, product: "Phone" },
  { pattern: /bag|tote/i, product: "Bag" },
  { pattern: /shirt|tee|jersey|hoodie|polo/i, product: "T-Shirt" },
];

/** `Phones` → Phone, `T-Shirts` → T-Shirt; an unknown family is reported instead of guessed. */
export function productForFamily(family: string): EditorProduct | null {
  return FAMILY_PRODUCTS.find((row) => row.pattern.test(family))?.product ?? null;
}

function segments(key: string): string[] {
  return key.split("/").filter(Boolean);
}

function stem(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}

export type PackListingResult = { packs: R2AssetPack[]; issues: string[]; listingOk: boolean };

/**
 * Build one pack per `GLB/<Family>/<series>/<model>/<file>.glb`. The mockup is the same folder's
 * `.svg`; when that folder has none, a drawing from another model of the same series is used and
 * the pack is marked provisional ("borrowed print area") — the iPhone 17 Pro Max case today.
 */
export function packsFromListing(listing: R2Listing | null): PackListingResult {
  const issues: string[] = [];
  if (!listing) return { packs: [], issues: ["the listing Worker did not answer"], listingOk: false };
  const packs: R2AssetPack[] = [];
  const seen = new Set<string>();
  for (const file of listing.glb) {
    const parts = segments(file.key);
    if (parts.length !== 5 || parts[0] !== "GLB" || !/\.glb$/i.test(parts[4])) {
      issues.push(`${file.key}: a model must sit at GLB/<Family>/<series>/<model>/<file>.glb`);
      continue;
    }
    const [, family, series, model] = parts;
    const product = productForFamily(family);
    if (!product) {
      issues.push(`${file.key}: no editor product for the ${family} family`);
      continue;
    }
    const fileStem = stem(parts[4]);
    const id = `${family}/${series}/${model}/${fileStem}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const mockupKey = `mockups/${family}/${series}/${model}/${fileStem}.svg`;
    const ownMockup = listing.mockups.find((row) => row.key === mockupKey);
    const borrowed = ownMockup ? null : listing.mockups.find((row) => {
      const mockup = segments(row.key);
      return mockup.length === 5 && mockup[0] === "mockups" && mockup[1] === family && mockup[2] === series && /\.svg$/i.test(mockup[4]);
    }) ?? null;
    const mockup = ownMockup ?? borrowed;
    const design = listing.designs.find((row) => {
      const candidate = segments(row.key);
      return candidate.length === 3 && candidate[0] === "designs" && candidate[1] === family && /\.svg$/i.test(candidate[2]);
    }) ?? null;
    const mockupParts = mockup ? segments(mockup.key) : null;
    packs.push({
      product,
      family,
      series,
      model,
      file: fileStem,
      ...(product === "Bag" && !mockup ? { mockupUrl: "/editor/mockups/2d/tote-bag.svg" } : {}),
      ...(mockupParts ? { mockupModel: mockupParts[3], mockupFile: stem(mockupParts[4]) } : {}),
      ...(design ? { design: stem(segments(design.key)[2]) } : {}),
      ...(borrowed
        ? { provisional: `borrowed print area: ${segments(borrowed.key)[3]}/${segments(borrowed.key)[4]} stands in for ${model}` }
        : {}),
    });
  }
  if (!packs.length) issues.push("the bucket lists no GLB pack");
  return { packs, issues, listingOk: true };
}

/** Ask the listing Worker for the three groups; a failure is returned, never thrown. */
export async function fetchPackListing(base: string = R2_LISTING_URL, timeoutMs = 8000): Promise<{ listing: R2Listing | null; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${base}/?group=glb`, { signal: controller.signal, headers: { accept: "application/json" } });
    if (!response.ok) {
      // The Worker explains itself (`no_bucket` + the binding hint), and the owner needs that sentence.
      const detail = await response.json().catch(() => null) as { error?: string; hint?: string } | null;
      const reason = [detail?.error, detail?.hint].filter(Boolean).join(": ");
      return { listing: null, error: `the listing Worker answered ${response.status}${reason ? ` (${reason})` : ""}` };
    }
    const body = (await response.json()) as Partial<R2Listing>;
    return {
      listing: {
        glb: Array.isArray(body.glb) ? body.glb : [],
        mockups: Array.isArray(body.mockups) ? body.mockups : [],
        designs: Array.isArray(body.designs) ? body.designs : [],
      },
    };
  } catch {
    return { listing: null, error: "the listing Worker is unreachable" };
  } finally {
    clearTimeout(timer);
  }
}
