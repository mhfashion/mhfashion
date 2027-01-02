import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { cleanSvg } from "@/lib/asset-file-type";
import { writeAssetCatalogue } from "@/lib/asset-catalogue";
import { assetCacheControl } from "@/lib/asset-store";
import { resolveAssetBuckets } from "@/lib/asset-store-r2";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { R2_ASSET_BASE, isSafeR2Segment, r2Slug } from "@/lib/r2-assets";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_SVG_BYTES = 2 * 1024 * 1024;

/**
 * A design uploaded in the admin is written straight into the public bucket at the canonical
 * `designs/<slug>/design.svg` plus `meta.json`, then the private JSON catalogue is rebuilt. Consumers do
 * not list R2 or guess keys; they read `/api/assets/designs`.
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
  const slug = r2Slug(name);
  if (!slug) return NextResponse.json({ error: "invalid_design", issues: ["The design name must contain letters or numbers."] }, { status: 422, headers: NO_STORE });
  const key = `designs/${slug}/design.svg`;
  const metaKey = `designs/${slug}/meta.json`;
  const meta = {
    slug,
    name,
    files: [key],
    family,
    tags: [],
    uploadedBy: decision.via,
  };
  const hadDesign = Boolean(await buckets.public.head(key));
  const hadMeta = Boolean(await buckets.public.head(metaKey));
  try {
    await buckets.public.putObject(key, cleaned.svg, {
      contentType: "image/svg+xml",
      cacheControl: assetCacheControl(key),
      customMetadata: { uploadedBy: "admin" },
    });
    await buckets.public.put(metaKey, JSON.stringify(meta, null, 2));
    const catalogue = await writeAssetCatalogue(buckets.public, buckets.private, "designs");
    const item = catalogue.catalogue.items.find((entry) => (entry as { slug?: string }).slug === slug);
    return NextResponse.json({
      key,
      metaKey,
      url: `${R2_ASSET_BASE}/${key.split("/").map(encodeURIComponent).join("/")}`,
      size: new TextEncoder().encode(cleaned.svg).byteLength,
      removed: cleaned.removed,
      catalogueWritten: catalogue.written,
      item: item ?? null,
    }, { headers: NO_STORE });
  } catch (cause) {
    // Never remove an older version while recovering a failed replacement. Only clean objects that this
    // request created in an empty slot; the next scheduled catalogue rebuild can then report any issue.
    if (!hadMeta) await buckets.public.delete(metaKey).catch(() => undefined);
    if (!hadDesign) await buckets.public.delete(key).catch(() => undefined);
    return NextResponse.json({
      error: "write_failed",
      phase: "r2_write_or_catalogue_rebuild",
      message: cause instanceof Error ? cause.message : String(cause),
    }, { status: 502, headers: NO_STORE });
  }

}
