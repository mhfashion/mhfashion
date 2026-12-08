import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { listAttributes, saveAttribute, saveAttributeValue } from "@/lib/product-catalog";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** The shared attribute library: one row per attribute, one row per value. */
export async function GET(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/attributes", RATE_LIMITS.adminRead);
  if (limited) return limited;

  const result = await listAttributes();
  if (!result.ok) {
    const status = result.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: result.error ?? "failed" }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ attributes: result.data }, { headers: NO_STORE });
}

/**
 * Create an attribute (`kind: "attribute"`) or one of its values (`kind: "value"`). A value needs the
 * attribute id, so the two are one endpoint: the screen adds a value from the attribute's own row.
 */
export async function POST(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/attributes", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400, headers: NO_STORE });
  }

  const kind = body.kind === "value" ? "value" : "attribute";
  const result =
    kind === "value"
      ? await saveAttributeValue({
          attributeId: typeof body.attributeId === "string" ? body.attributeId : "",
          value: typeof body.value === "string" ? body.value : undefined,
          hex: typeof body.hex === "string" ? body.hex : null,
          imageUrl: typeof body.imageUrl === "string" ? body.imageUrl : null,
          sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : undefined,
          enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
        })
      : await saveAttribute({
          key: typeof body.key === "string" ? body.key : undefined,
          label: typeof body.label === "string" ? body.label : undefined,
          description: typeof body.description === "string" ? body.description : null,
          inputType: typeof body.inputType === "string" ? body.inputType : undefined,
          required: typeof body.required === "boolean" ? body.required : undefined,
          multiSelect: typeof body.multiSelect === "boolean" ? body.multiSelect : undefined,
          sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : undefined,
          customerVisible: typeof body.customerVisible === "boolean" ? body.customerVisible : undefined,
        });

  if (!result.ok) {
    const status = result.issues.length > 0 ? 422 : result.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: result.error ?? "invalid", issues: result.issues }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ [kind]: result.data }, { status: 201, headers: NO_STORE });
}

export async function PATCH(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/attributes", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400, headers: NO_STORE });
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "missing_id" }, { status: 400, headers: NO_STORE });

  const result = await saveAttribute({
    id,
    key: typeof body.key === "string" ? body.key : undefined,
    label: typeof body.label === "string" ? body.label : undefined,
    description: typeof body.description === "string" ? body.description : null,
    inputType: typeof body.inputType === "string" ? body.inputType : undefined,
    required: typeof body.required === "boolean" ? body.required : undefined,
    multiSelect: typeof body.multiSelect === "boolean" ? body.multiSelect : undefined,
    sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : undefined,
    enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
    customerVisible: typeof body.customerVisible === "boolean" ? body.customerVisible : undefined,
  });

  if (!result.ok) {
    const status = result.issues.length > 0 ? 422 : result.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: result.error ?? "invalid", issues: result.issues }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ attribute: result.data }, { headers: NO_STORE });
}
