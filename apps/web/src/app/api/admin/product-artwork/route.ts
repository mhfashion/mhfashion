import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { createR2AssetStore, type R2BucketLike } from "@/lib/asset-store-r2";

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

/**
 * Direct admin-to-R2 bridge for product artwork. The owner requested no extension, MIME, byte-content
 * or size validation here; the browser still presents an SVG file picker and R2 credentials stay server-side.
 */
export async function POST(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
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

  const designId = crypto.randomUUID();
  const key = `designs/${designId}/original.svg`;
  const data = new Uint8Array(await (file as Blob).arrayBuffer());
  await store.putObject(key, data, {
    contentType: "image/svg+xml",
    customMetadata: { uploader: decision.via, originalName: (file as File).name || "artwork.svg" },
  });

  return NextResponse.json({ key, url: `/api/assets/designs/${designId}/original.svg` });
}
