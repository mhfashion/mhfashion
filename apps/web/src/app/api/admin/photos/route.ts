import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { writeAssetCatalogue } from "@/lib/asset-catalogue";
import { imageSize, sniffAssetType } from "@/lib/asset-file-type";
import { checkAssetContent } from "@/lib/asset-keys";
import { resolveAssetBuckets } from "@/lib/asset-store-r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_NAME_LENGTH = 80;
const OWNER_UPLOADED_PDF = "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF";

function slugify(value: string): string {
  return value
    .replace(/\.png$/i, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function displayName(value: string, slug: string): string {
  const cleaned = value.trim().replace(/\.png$/i, "").replace(/[-_]+/g, " ").slice(0, MAX_NAME_LENGTH);
  return cleaned || slug.replace(/-/g, " ") || "Uploaded photo";
}

export async function POST(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const form = await request.formData();
  const file = form.get("file");
  const thumbnail = form.get("thumbnail");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "missing_file", reason: "Choose a PNG photo first." }, { status: 400 });
  }
  if (!(thumbnail instanceof File)) {
    return NextResponse.json({ error: "missing_thumbnail", reason: "The photo preview could not be generated." }, { status: 400 });
  }

  const requestedSlug = String(form.get("slug") ?? "");
  const slug = slugify(requestedSlug || file.name);
  if (!slug) return NextResponse.json({ error: "bad_name", reason: "The PNG filename must contain letters or numbers." }, { status: 400 });

  const photoBytes = new Uint8Array(await file.arrayBuffer());
  const photoKey = `photos/${slug}/photo.png`;
  const photoCheck = checkAssetContent(photoKey, photoBytes);
  if (!photoCheck.ok || photoCheck.type !== "png") {
    return NextResponse.json({ error: "refused_file", reason: photoCheck.ok ? "Only PNG photos are accepted here." : photoCheck.reason }, { status: 400 });
  }
  const size = imageSize(photoBytes, "png");
  if (!size) return NextResponse.json({ error: "bad_dimensions", reason: "The PNG pixel size could not be read." }, { status: 400 });

  const thumbnailBytes = new Uint8Array(await thumbnail.arrayBuffer());
  const thumbKey = `photos/${slug}/thumb.webp`;
  const thumbCheck = checkAssetContent(thumbKey, thumbnailBytes);
  if (!thumbCheck.ok || sniffAssetType(thumbnailBytes) !== "webp") {
    return NextResponse.json({ error: "bad_thumbnail", reason: "The generated preview must be a valid WebP image." }, { status: 400 });
  }

  const buckets = await resolveAssetBuckets();
  if (!buckets) return NextResponse.json({ error: "assets_unbound", reason: "The R2 asset bucket is not bound." }, { status: 503 });

  const name = displayName(String(form.get("name") ?? ""), slug);
  const metaKey = `photos/${slug}/meta.json`;
  const licenceKey = `licences/photos/${slug}/owner-uploaded.pdf`;
  const meta = {
    slug,
    name,
    nameMy: "",
    width: size.width,
    height: size.height,
    transparent: true,
    tags: [],
    aliases: [],
    licence: {
      name: "Owner uploaded",
      source: "Admin photo library",
      commercialPrintAllowed: true,
      credit: "MH Fashion",
    },
  };

  await buckets.public.putObject(photoKey, photoBytes, {
    contentType: "image/png",
    customMetadata: { uploader: decision.via, originalName: file.name || "photo.png" },
  });
  await buckets.public.putObject(thumbKey, thumbnailBytes, {
    contentType: "image/webp",
    customMetadata: { uploader: decision.via, originalName: "thumb.webp" },
  });
  await buckets.public.put(metaKey, JSON.stringify(meta, null, 2));
  await buckets.private.putObject(licenceKey, new TextEncoder().encode(OWNER_UPLOADED_PDF), {
    contentType: "application/pdf",
    customMetadata: { uploader: decision.via, originalName: "owner-uploaded.pdf" },
  });
  const snapshot = await writeAssetCatalogue(buckets.public, buckets.private, "photos");

  return NextResponse.json({
    slug,
    name,
    photoKey,
    thumbKey,
    catalogueWritten: snapshot.written,
    item: snapshot.catalogue.items.find((entry) => (entry as { slug?: string }).slug === slug) ?? null,
  });
}
