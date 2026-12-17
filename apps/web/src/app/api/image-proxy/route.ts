import { NextResponse } from "next/server";

import { isAllowedAssetHost } from "@/lib/asset-host";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;
const MODEL_MAX_BYTES = 32 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

/**
 * The 3D decal is an SVG loaded as a texture, and a texture cannot load an external picture.
 * This proxy fetches an allow-listed image so the editor can embed its bytes as a data URL.
 * The allow-list keeps the route from becoming an SSRF hop: only the placeholder photo host and
 * public R2 are accepted. `*.r2.dev` is Cloudflare's public R2 domain, so only public bucket
 * objects are reachable; a custom R2 domain still needs its origin in `NEXT_PUBLIC_R2_PUBLIC_URL`.
 */
const isAllowedHost = isAllowedAssetHost;

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/**
 * The shop's authored GLB sits on R2 too, and the bucket answers no CORS header, so a browser
 * cannot fetch it directly. `type=model` streams a `.glb` whose bytes start with `glTF`, which is
 * the same gate the shelf checker uses.
 */
const GLB_MAGIC = [0x67, 0x6c, 0x54, 0x46];

export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, "image-proxy", RATE_LIMITS.imageProxy);
  if (limited) return limited;

  const params = new URL(request.url).searchParams;
  const wantModel = params.get("type") === "model";
  const raw = params.get("url") ?? "";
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
    if (!wantModel && !contentType.startsWith("image/")) return fail("not_an_image", 415);
    if (wantModel && !/\.glb$/i.test(target.pathname)) return fail("not_a_model", 415);
    const limit = wantModel ? MODEL_MAX_BYTES : MAX_BYTES;
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > limit) return fail("too_large", 413);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > limit) return fail("too_large", 413);
    if (wantModel && !GLB_MAGIC.every((byte, index) => bytes[index] === byte)) return fail("not_a_model", 415);
    return new Response(bytes, {
      headers: {
        "content-type": wantModel ? "model/gltf-binary" : contentType,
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
