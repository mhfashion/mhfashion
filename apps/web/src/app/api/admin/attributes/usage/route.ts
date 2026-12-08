import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { archiveAttribute, attributeUsage } from "@/lib/product-catalog";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * What a change would touch, and the archive itself. The counts come from the database function
 * (`attribute_usage`), so the screen and the guard cannot disagree about what is priced or sold.
 */
export async function GET(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/attribute-usage", RATE_LIMITS.adminRead);
  if (limited) return limited;

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return NextResponse.json({ error: "missing_id" }, { status: 400, headers: NO_STORE });

  const result = await attributeUsage(id);
  if (!result.ok) {
    const status = result.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: result.error ?? "failed" }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ usage: result.data }, { headers: NO_STORE });
}

/** `force=0` refuses an attribute that still prices a variant; the answer carries the counts. */
export async function DELETE(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/attribute-usage", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  const params = new URL(request.url).searchParams;
  const id = params.get("id") ?? "";
  if (!id) return NextResponse.json({ error: "missing_id" }, { status: 400, headers: NO_STORE });
  const force = params.get("force") === "1";

  const result = await archiveAttribute(id, decision.via === "supabase" ? decision.role : "admin", force);
  if (!result.ok) {
    const status = result.error === "not-configured" ? 503 : 409;
    return NextResponse.json({ error: result.error ?? "failed" }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ archived: id, usage: result.data }, { headers: NO_STORE });
}
