import { NextResponse } from "next/server";

import { packHealth, type PackHealth } from "@/lib/pack-health";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { R2_ASSET_BASE, R2_ASSET_PACKS, r2PackUrls, type R2AssetPack } from "@/lib/r2-assets";
import { fetchPackListing, packsFromListing } from "@/lib/r2-pack-listing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_GLB_BYTES = 6 * 1024 * 1024;
const MAX_SVG_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;

export type PackCheckRow = PackHealth & {
  urls: { model: string | null; mockup: string | null; design: string | null };
};

export type PackCheckAnswer = {
  /** Where the list came from: the listing Worker, or the built-in packs when it is down. */
  source: "listing" | "builtin";
  listingError?: string;
  rows: PackCheckRow[];
  issues: string[];
};

async function read(url: string | undefined, limit: number, origin: string): Promise<Uint8Array | null> {
  if (!url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    // A shipped model is a site path (`/glb/...`), so it resolves against this deployment.
    const response = await fetch(new URL(url, origin), { signal: controller.signal });
    if (!response.ok) return null;
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > limit) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length > limit ? null : bytes;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const text = (bytes: Uint8Array | null) => (bytes ? new TextDecoder().decode(bytes) : null);

/**
 * The pack check: which GLB, print-area SVG and design each product's pack holds, and whether their
 * numbers agree (Doc/GLB-MODELS.md). It is public on purpose — every file it reads is in the public
 * bucket — so the preview workspace (no Supabase staff session) can run it too. The bucket is read
 * here, on the server, so the browser never needs bucket CORS and never sees a credential.
 */
export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, "pack-check", RATE_LIMITS.adminRead);
  if (limited) return limited;

  const { listing, error } = await fetchPackListing();
  const fromListing = packsFromListing(listing);
  const packs: R2AssetPack[] = fromListing.packs.length ? fromListing.packs : R2_ASSET_PACKS;
  const source: PackCheckAnswer["source"] = fromListing.packs.length ? "listing" : "builtin";
  const issues = [...fromListing.issues];

  const rows: PackCheckRow[] = [];
  for (const pack of packs) {
    const urls = r2PackUrls(pack, R2_ASSET_BASE);
    const [glb, mockup, design] = await Promise.all([
      read(urls.modelUrl, MAX_GLB_BYTES, request.url),
      read(urls.mockupSvgUrl, MAX_SVG_BYTES, request.url),
      read(urls.designSvgUrl, MAX_SVG_BYTES, request.url),
    ]);
    // The T-shirt's files sit flat in the bucket, so its keys come from the URLs, not the folders.
    const keyOf = (url: string | undefined) => (url?.startsWith(`${R2_ASSET_BASE}/`) ? decodeURIComponent(url.slice(R2_ASSET_BASE.length + 1)) : undefined);
    const report = packHealth({
      pack,
      glb,
      mockupSvg: text(mockup),
      designSvg: text(design),
      modelKey: keyOf(urls.modelUrl),
      mockupKey: keyOf(urls.mockupSvgUrl),
    });
    rows.push({ ...report, urls: { model: urls.modelUrl, mockup: urls.mockupSvgUrl, design: urls.designSvgUrl ?? null } });
  }

  const answer: PackCheckAnswer = {
    source,
    listingError: error ?? (fromListing.packs.length ? undefined : fromListing.issues[0]),
    rows,
    issues,
  };
  return NextResponse.json(answer, { headers: { "cache-control": "no-store" } });
}
