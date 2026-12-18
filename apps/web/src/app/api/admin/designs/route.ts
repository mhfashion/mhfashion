import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { cleanSvg } from "@/lib/asset-file-type";
import { assetCacheControl } from "@/lib/asset-store";
import { resolveAssetBuckets } from "@/lib/asset-store-r2";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { R2_ASSET_BASE, isSafeR2Segment } from "@/lib/r2-assets";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_SVG_BYTES = 2 * 1024 * 1024;

/**
 * A design uploaded in the admin is written straight into the public bucket at
 * `designs/<Family>/<Name>.svg` — the folder the product page and the editor read from. The answer is
 * the public URL, which the admin stores as the design's artwork.
 *
 * `authorizeAdmin` runs before the body is read, so an anonymous caller never reaches the bucket.
 */
export async function POST(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/designs", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400, headers: NO_STORE });
  }

  const family = typeof body.family === "string" ? body.family.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const svg = typeof body.svg === "string" ? body.svg : "";

  const issues: string[] = [];
  if (!isSafeR2Segment(family)) issues.push("The family must be letters, digits, spaces, . _ or -.");
  if (!isSafeR2Segment(name)) issues.push("The name must be letters, digits, spaces, . _ or -.");
  if (!/<svg[\s>]/i.test(svg)) issues.push("That file is not an SVG drawing.");
  if (new TextEncoder().encode(svg).byteLength > MAX_SVG_BYTES) issues.push("The SVG must stay under 2 MB.");
  if (issues.length) return NextResponse.json({ error: "invalid_design", issues }, { status: 422, headers: NO_STORE });

  const buckets = await resolveAssetBuckets();
  if (!buckets) {
    return NextResponse.json({
      error: "r2_not_configured",
      hint: "Bind MH_FASHION_ASSETS and MH_FASHION_PRIVATE to the site Worker to save into R2.",
    }, { status: 503, headers: NO_STORE });
  }

  const cleaned = cleanSvg(svg);
  const key = `designs/${family}/${name}.svg`;
  try {
    await buckets.public.putObject(key, cleaned.svg, {
      contentType: "image/svg+xml",
      cacheControl: assetCacheControl(key),
      customMetadata: { uploadedBy: "admin" },
    });
  } catch (cause) {
    return NextResponse.json({
      error: "write_failed",
      message: cause instanceof Error ? cause.message : String(cause),
    }, { status: 502, headers: NO_STORE });
  }

  const url = `${R2_ASSET_BASE}/${key.split("/").map(encodeURIComponent).join("/")}`;
  return NextResponse.json({ key, url, size: new TextEncoder().encode(cleaned.svg).byteLength, removed: cleaned.removed }, { headers: NO_STORE });
}
