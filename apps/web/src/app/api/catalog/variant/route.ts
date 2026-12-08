import { NextResponse } from "next/server";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { getProductVariants } from "@/lib/products";
import { checkVariant, isCatalogProductId, type VariantCheck } from "@/lib/variant-validate";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_ITEMS = 50;

/**
 * What each cart line costs in the catalogue *now*. Public and read-only: the storefront has no session,
 * and the answer is the same data the product page already shows.
 *
 * `configured: false` means this deployment has no catalogue, so the caller must not treat the empty
 * `checks` list as "everything is fine" — the checkout skips the re-check and says nothing it cannot prove.
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, "catalog/variant", RATE_LIMITS.catalogVariant);
  if (limited) return limited;

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    return NextResponse.json({ configured: false, checks: [] }, { headers: NO_STORE });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400, headers: NO_STORE });
  }

  const rawItems = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [];
  const items = rawItems
    .filter((item) => typeof item.productId === "string" && isCatalogProductId(item.productId))
    .slice(0, MAX_ITEMS)
    .map((item) => ({
      productId: String(item.productId),
      options: (item.options && typeof item.options === "object" ? item.options : {}) as Record<string, string | null>,
      unitPriceKs: typeof item.unitPriceKs === "number" ? item.unitPriceKs : null,
    }));

  if (items.length === 0) {
    return NextResponse.json({ configured: true, checks: [] }, { headers: NO_STORE });
  }

  const ids = [...new Set(items.map((item) => item.productId))];
  const rows = new Map<string, Awaited<ReturnType<typeof getProductVariants>>>();
  for (const id of ids) rows.set(id, await getProductVariants(id));

  const checks: VariantCheck[] = items.map((item) =>
    checkVariant(item.productId, item.options, item.unitPriceKs, rows.get(item.productId) ?? []),
  );

  return NextResponse.json({ configured: true, checks }, { headers: NO_STORE });
}
