import { NextResponse } from "next/server";

import { isAllowedAssetHost } from "@/lib/asset-host";
import { sanitizeDesignSvg, stripDesignGuides, withIntrinsicSize } from "@/lib/design-svg";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 16 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

/**
 * The shop's design files carry the print-area shape and its guides beside the artwork, and a
 * public R2 object is not CORS-readable as text. This route returns the artwork alone, on this
 * origin, so the mockup and its decal texture can show the design without printing a guide.
 */
function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, "design-svg", RATE_LIMITS.imageProxy);
  if (limited) return limited;

  let target: URL;
  try {
    target = new URL(new URL(request.url).searchParams.get("url") ?? "");
  } catch {
    return fail("bad_url", 400);
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") return fail("bad_protocol", 400);
  if (!isAllowedAssetHost(target.hostname)) return fail("host_not_allowed", 403);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(target.toString(), { redirect: "follow", signal: controller.signal });
    if (!response.ok) return fail("upstream_failed", 502);
    const finalUrl = response.url ? new URL(response.url) : target;
    if (!isAllowedAssetHost(finalUrl.hostname)) return fail("host_not_allowed", 403);
    const contentType = response.headers.get("content-type") ?? "";
    if (!/svg/i.test(contentType)) return fail("not_an_svg", 415);
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > MAX_BYTES) return fail("too_large", 413);
    const text = await response.text();
    if (text.length > MAX_BYTES) return fail("too_large", 413);
    // A design file is untrusted: it is uploaded by an admin, but the route still serves it to every
    // visitor, so scripts, handlers and external references are removed before anything is returned.
    const safe = sanitizeDesignSvg(text);
    if (!safe.svg) return fail(safe.reason ?? "unsafe_svg", 422);
    const cleaned = stripDesignGuides(safe.svg);
    if (!/<svg[\s>]/i.test(cleaned)) return fail("not_an_svg", 422);
    return new Response(withIntrinsicSize(cleaned), {
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=86400",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return fail("upstream_unreachable", 502);
  } finally {
    clearTimeout(timer);
  }
}
