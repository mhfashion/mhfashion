import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { createR2AssetStore, type R2BucketLike } from "@/lib/asset-store-r2";

export const dynamic = "force-dynamic";

const MAX_POST_SVG_BYTES = 2 * 1024 * 1024;

async function resolveArtworkStore() {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const context = (await getCloudflareContext({ async: true })) as unknown as { env?: Record<string, unknown> };
    const bucket = context?.env?.MH_FASHION_ASSETS;
    return bucket ? createR2AssetStore(bucket as R2BucketLike, "public") : null;
  } catch {
    return null;
  }
}

function postKeyPart(value: string | null) {
  const normalized = (value ?? "").trim();
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(normalized) ? normalized : crypto.randomUUID();
}

/** Upload one admin product-post SVG to the public R2 bucket under posts/<post-id>.svg. */
export async function POST(request: Request) {
  const decision = await authorizeAdmin(request, {
    ...adminGuardOptionsFromProcess(),
    allowedRoles: ["super_admin", "admin", "post_admin"],
  });
  if (!decision.allowed) return unauthorizedResponse(decision);

  const store = await resolveArtworkStore();
  if (!store) {
    return NextResponse.json({ error: "assets_unbound", reason: "the R2 asset bucket is not bound" }, { status: 503 });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!file || typeof file !== "object" || !("arrayBuffer" in file)) {
    return NextResponse.json({ error: "bad_request", reason: "a file is required" }, { status: 400 });
  }

  const blob = file as File;
  if (blob.size === 0) {
    return NextResponse.json({ error: "bad_request", reason: "the SVG file is empty" }, { status: 400 });
  }
  if (blob.size > MAX_POST_SVG_BYTES) {
    return NextResponse.json({ error: "too_large", reason: "SVG must stay under 2 MB" }, { status: 413 });
  }

  const id = postKeyPart(typeof form.get("postId") === "string" ? String(form.get("postId")) : null);
  const key = `posts/${id}.svg`;
  const data = new Uint8Array(await blob.arrayBuffer());
  await store.putObject(key, data, {
    contentType: "image/svg+xml",
    customMetadata: { uploader: decision.via, originalName: blob.name || "artwork.svg" },
  });

  return NextResponse.json({
    key,
    url: `/api/assets/posts/${id}.svg`,
    fileName: blob.name || "artwork.svg",
    sizeBytes: blob.size,
  });
}
