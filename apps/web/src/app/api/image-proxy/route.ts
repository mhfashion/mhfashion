import { NextResponse } from "next/server";

import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

/**
 * The 3D decal is an SVG loaded as a texture, and a texture cannot load an external picture.
 * This proxy fetches an allow-listed image so the editor can embed its bytes as a data URL.
 * The allow-list keeps the route from becoming an SSRF hop: only the placeholder photo host and
 * public R2 are accepted. `*.r2.dev` is Cloudflare's public R2 domain, so only public bucket
 * objects are reachable; a custom R2 domain still needs its origin in `NEXT_PUBLIC_R2_PUBLIC_URL`.
 */
function isAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "picsum.photos" || host === "fastly.picsum.photos") return true;
  if (host.endsWith(".r2.dev")) return true;
  const base = process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  if (!base) return false;
  try {
    return new URL(base).hostname.toLowerCase() === host;
  } catch {
    return false;
  }
}

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, "image-proxy", RATE_LIMITS.imageProxy);
  if (limited) return limited;

  const raw = new URL(request.url).searchParams.get("url") ?? "";
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return fail("bad_url", 400);
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") return fail("bad_protocol", 400);
  if (!isAllowedHost(target.hostname)) return fail("host_not_allowed", 403);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(target.toString(), {
      redirect: "follow",
      signal: controller.signal,
      headers: { accept: "image/*" },
    });
    if (!response.ok) return fail("upstream_failed", 502);
    const finalUrl = response.url ? new URL(response.url) : target;
    if (!isAllowedHost(finalUrl.hostname)) return fail("host_not_allowed", 403);
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) return fail("not_an_image", 415);
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > MAX_BYTES) return fail("too_large", 413);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_BYTES) return fail("too_large", 413);
    return new Response(bytes, {
      headers: {
        "content-type": contentType,
        "cache-control": "public, max-age=86400, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return fail("upstream_unreachable", 502);
  } finally {
    clearTimeout(timer);
  }
}
