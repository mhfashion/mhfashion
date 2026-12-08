import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { archiveProductType, listProductTypes, saveProductType } from "@/lib/product-catalog";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Product types for the admin. A type is a row, not a code change, which is what lets the shop add a
 * capability, a pricing mode or a whole new category without a release.
 *
 * `authorizeAdmin` runs before the body is read, so an anonymous caller never reaches a query.
 */
export async function GET(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/product-types", RATE_LIMITS.adminRead);
  if (limited) return limited;

  const result = await listProductTypes();
  if (!result.ok) {
    const status = result.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: result.error ?? "failed" }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ productTypes: result.data }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/product-types", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400, headers: NO_STORE });
  }

  const result = await saveProductType({
    code: typeof body.code === "string" ? body.code : undefined,
    name: typeof body.name === "string" ? body.name : undefined,
    description: typeof body.description === "string" ? body.description : null,
    displayOrder: typeof body.displayOrder === "number" ? body.displayOrder : undefined,
    active: typeof body.active === "boolean" ? body.active : undefined,
    capabilities:
      body.capabilities && typeof body.capabilities === "object"
        ? (body.capabilities as Record<string, boolean>)
        : undefined,
    pricingMode: body.pricingMode === "rule" ? "rule" : body.pricingMode === "fixed" ? "fixed" : undefined,
  });

  if (!result.ok) {
    const status = result.issues.length > 0 ? 422 : result.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: result.error ?? "invalid", issues: result.issues }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ productType: result.data }, { status: 201, headers: NO_STORE });
}

export async function PATCH(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/product-types", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400, headers: NO_STORE });
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "missing_id" }, { status: 400, headers: NO_STORE });

  const result = await saveProductType({
    id,
    code: typeof body.code === "string" ? body.code : undefined,
    name: typeof body.name === "string" ? body.name : undefined,
    description: typeof body.description === "string" ? body.description : null,
    displayOrder: typeof body.displayOrder === "number" ? body.displayOrder : undefined,
    active: typeof body.active === "boolean" ? body.active : undefined,
    capabilities:
      body.capabilities && typeof body.capabilities === "object"
        ? (body.capabilities as Record<string, boolean>)
        : undefined,
    pricingMode: body.pricingMode === "rule" ? "rule" : body.pricingMode === "fixed" ? "fixed" : undefined,
  });

  if (!result.ok) {
    const status = result.issues.length > 0 ? 422 : result.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: result.error ?? "invalid", issues: result.issues }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ productType: result.data }, { headers: NO_STORE });
}

/** Archive, never delete: a type that products reference keeps its row. */
export async function DELETE(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/product-types", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return NextResponse.json({ error: "missing_id" }, { status: 400, headers: NO_STORE });

  const result = await archiveProductType(id);
  if (!result.ok) {
    const status = result.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: result.error ?? "failed" }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ archived: result.data.id }, { headers: NO_STORE });
}
