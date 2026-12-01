import { NextResponse } from "next/server";
import { createR2AssetStore, type R2BucketLike } from "@/lib/asset-store-r2";
import { isSafeAssetKey } from "@/lib/asset-store";

export const dynamic = "force-dynamic";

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

export async function GET(_request: Request, context: { params: Promise<{ key: string[] }> }) {
  const { key: parts } = await context.params;
  const key = ["posts", ...parts].join("/");
  if (!isSafeAssetKey(key, "public") || !key.startsWith("posts/") || !key.endsWith(".svg")) {
    return NextResponse.json({ error: "invalid_asset_key" }, { status: 400 });
  }

  const store = await resolveArtworkStore();
  const object = store ? await store.getObject(key) : null;
  if (!object) return NextResponse.json({ error: "not_found" }, { status: 404 });

  return new Response(object.body as unknown as BodyInit, {
    status: 200,
    headers: {
      "content-type": object.contentType || "image/svg+xml",
      "cache-control": "no-cache",
      "content-length": String(object.size),
      ...(object.etag ? { etag: object.etag } : {}),
    },
  });
}
