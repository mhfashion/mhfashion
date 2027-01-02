import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { isGlbBytes, glbModelKey, glbSegment, isSafeModelVariant, type GlbModelEntry } from "@/lib/glb-models";
import { assetCacheControl } from "@/lib/asset-store";
import { resolveAssetBuckets } from "@/lib/asset-store-r2";
import { R2_ASSET_BASE } from "@/lib/r2-assets";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_GLB_BYTES = 50 * 1024 * 1024;

function json(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: NO_STORE });
}

function parseManifest(raw: string | null): { version: number; note?: string; models: GlbModelEntry[] } | null {
  if (!raw) return { version: 1, models: [] };
  try {
    const value = JSON.parse(raw) as Partial<{ version: number; note: string; models: GlbModelEntry[] }>;
    return {
      version: Number.isFinite(value.version) ? Number(value.version) : 1,
      ...(typeof value.note === "string" ? { note: value.note } : {}),
      models: Array.isArray(value.models) ? value.models : [],
    };
  } catch {
    return null;
  }
}

/** Upload one authored garment into R2 and make it discoverable only through the JSON shelf manifest. */
export async function POST(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);
  const limited = await enforceRateLimit(request, "admin/glb", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: "missing_file", message: "Choose a GLB file first." }, 400);

  const brand = String(form.get("brand") ?? "MH Fashion").trim();
  const product = String(form.get("product") ?? "").trim();
  const variant = String(form.get("variant") ?? "").trim();
  const name = String(form.get("name") ?? `${product} ${variant}`).trim();
  if (!/^(MH Fashion|Nyein)$/.test(brand) || !product || !variant || !isSafeModelVariant(variant)) {
    return json({ error: "invalid_model", message: "Choose a valid brand, product and lowercase dashed variant." }, 422);
  }
  const brandSegment = glbSegment(brand);
  const productSegment = glbSegment(product);
  if (!brandSegment || !productSegment) return json({ error: "invalid_model", message: "The brand and product must contain letters or numbers." }, 422);

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_GLB_BYTES) return json({ error: "file_too_large", message: "Keep the GLB under 50 MB." }, 422);
  if (!isGlbBytes(bytes)) return json({ error: "invalid_glb", message: "The file is not a binary GLB (glTF) model." }, 422);

  const buckets = await resolveAssetBuckets();
  if (!buckets) return json({ error: "r2_not_configured", message: "Bind MH_FASHION_ASSETS and MH_FASHION_PRIVATE to the site Worker." }, 503);

  const key = `glb/${brandSegment}/${productSegment}/${variant}/model.glb`;
  const url = `${R2_ASSET_BASE}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const entry: GlbModelEntry = {
    brand: brand as GlbModelEntry["brand"],
    product: product as GlbModelEntry["product"],
    variant,
    name: name || `${product} · ${variant}`,
    url,
    fallback: `/glb/${glbModelKey({ brand: brand as GlbModelEntry["brand"], product: product as GlbModelEntry["product"], variant })}/model.glb`,
  };
  const hadModel = Boolean(await buckets.public.head(key));
  const manifestKey = "glb/manifest.json";

  try {
    await buckets.public.putObject(key, bytes, {
      contentType: "model/gltf-binary",
      cacheControl: assetCacheControl(key),
      customMetadata: { uploadedBy: decision.via, originalName: file.name || "model.glb" },
    });
    const manifest = parseManifest(await buckets.public.get(manifestKey));
    if (!manifest) {
      if (!hadModel) await buckets.public.delete(key).catch(() => undefined);
      return json({ error: "manifest_invalid", phase: "manifest_read", message: "The existing GLB manifest is invalid JSON; upload refused to protect the catalogue." }, 502);
    }
    const models = manifest.models.filter((model) => glbModelKey(model) !== glbModelKey(entry));
    models.push(entry);
    models.sort((left, right) => glbModelKey(left).localeCompare(glbModelKey(right)));
    await buckets.public.put(manifestKey, JSON.stringify({ ...manifest, version: Math.max(1, manifest.version), models }, null, 2));
    return json({ key, url, manifestKey, model: entry });
  } catch (cause) {
    if (!hadModel) await buckets.public.delete(key).catch(() => undefined);
    return json({ error: "write_failed", message: cause instanceof Error ? cause.message : String(cause) }, 502);
  }
}
