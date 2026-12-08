import { NextResponse } from "next/server";
import { adminGuardOptionsFromProcess, authorizeAdmin, unauthorizedResponse } from "@/lib/admin-api-guard";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import {
  adjustVariantStock, generateVariants, listAdminProducts, listAttributes, listCompatibilityRules,
  listProductAssignments, listVariantStock, productConfiguration, publishProductConfiguration,
  saveCompatibilityRule, saveProductAttributes,
} from "@/lib/product-catalog";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One product's configuration: which attributes it sells, how each one behaves, and the compatibility
 * rules between them. Reads are cheap; both writes are single database functions, so a save is one
 * transaction and a change that would orphan a priced variant is refused with a count.
 */
export async function GET(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/product-config", RATE_LIMITS.adminRead);
  if (limited) return limited;

  const productId = new URL(request.url).searchParams.get("product") ?? "";

  if (!productId) {
    const products = await listAdminProducts();
    if (!products.ok) {
      const status = products.error === "not-configured" ? 503 : 500;
      return NextResponse.json({ error: products.error ?? "failed" }, { status, headers: NO_STORE });
    }
    return NextResponse.json({ products: products.data }, { headers: NO_STORE });
  }

  if (!UUID.test(productId)) {
    return NextResponse.json({ error: "invalid_product" }, { status: 400, headers: NO_STORE });
  }

  const [assignments, rules, library, snapshot, stock] = await Promise.all([
    listProductAssignments(productId),
    listCompatibilityRules(productId),
    listAttributes(),
    productConfiguration(productId),
    listVariantStock(productId),
  ]);
  const failure = [assignments, rules, library, snapshot].find((result) => !result.ok);
  if (failure && !failure.ok) {
    const status = failure.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: failure.error ?? "failed" }, { status, headers: NO_STORE });
  }

  return NextResponse.json(
    {
      productId,
      assignments: assignments.ok ? assignments.data : [],
      rules: rules.ok ? rules.data : [],
      library: library.ok ? library.data : [],
      variants: snapshot.ok ? snapshot.data.variants : [],
      stock: stock.ok ? stock.data : [],
      stockError: stock.ok ? null : stock.error ?? "failed",
    },
    { headers: NO_STORE },
  );
}

/** Replace the product's attribute assignment. `save_product_attributes` refuses to drop a priced attribute. */
export async function PUT(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/product-config", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400, headers: NO_STORE });
  }

  const productId = typeof body.productId === "string" ? body.productId : "";
  if (!UUID.test(productId)) {
    return NextResponse.json({ error: "invalid_product" }, { status: 400, headers: NO_STORE });
  }
  const rows = Array.isArray(body.rows) ? (body.rows as Record<string, unknown>[]) : [];
  const library = await listAttributes();
  if (!library.ok) {
    const status = library.error === "not-configured" ? 503 : 500;
    return NextResponse.json({ error: library.error ?? "failed" }, { status, headers: NO_STORE });
  }

  const result = await saveProductAttributes(
    productId,
    rows.map((row) => ({
      key: String(row.key ?? ""),
      mode: row.mode === "optional" || row.mode === "hidden" ? row.mode : "required",
      sortOrder: typeof row.sortOrder === "number" ? row.sortOrder : 0,
      defaultValue: typeof row.defaultValue === "string" && row.defaultValue ? row.defaultValue : null,
      customerVisible: row.customerVisible !== false,
    })),
    library.data.map((attribute) => attribute.key),
    decision.role,
  );

  if (!result.ok) {
    const status = result.issues.length > 0 ? 422 : 409;
    return NextResponse.json({ error: result.error ?? "invalid", issues: result.issues }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ applied: result.data.applied }, { headers: NO_STORE });
}

/** Save one compatibility rule (parent attribute, child attribute, allowed pairs). */
export async function POST(request: Request) {
  const decision = await authorizeAdmin(request, adminGuardOptionsFromProcess());
  if (!decision.allowed) return unauthorizedResponse(decision);

  const limited = await enforceRateLimit(request, "admin/product-config", RATE_LIMITS.adminWrite);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400, headers: NO_STORE });
  }

  const productId = typeof body.productId === "string" ? body.productId : "";
  const action = typeof body.action === "string" ? body.action : "rule";

  if (action === "stock") {
    const variantId = typeof body.variantId === "string" ? body.variantId : "";
    const delta = typeof body.delta === "number" ? body.delta : Number(body.delta);
    if (!UUID.test(variantId) || !Number.isInteger(delta) || delta === 0) {
      return NextResponse.json({ error: "invalid_stock_change" }, { status: 400, headers: NO_STORE });
    }
    const adjusted = await adjustVariantStock(
      variantId,
      delta,
      String(body.reason ?? "adjustment"),
      typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
      decision.role,
    );
    if (!adjusted.ok) {
      const status = adjusted.issues.length > 0 ? 422 : adjusted.error === "not-configured" ? 503 : 409;
      return NextResponse.json(
        { error: adjusted.error ?? "invalid", issues: adjusted.issues },
        { status, headers: NO_STORE },
      );
    }
    return NextResponse.json({ stockQuantity: adjusted.data.stockQuantity }, { headers: NO_STORE });
  }

  if (action === "generate" || action === "publish") {
    if (!UUID.test(productId)) {
      return NextResponse.json({ error: "invalid_product" }, { status: 400, headers: NO_STORE });
    }
    if (action === "generate") {
      const generated = await generateVariants(productId, decision.role);
      if (!generated.ok) {
        const status = generated.error === "not-configured" ? 503 : 409;
        return NextResponse.json({ error: generated.error ?? "failed" }, { status, headers: NO_STORE });
      }
      return NextResponse.json({ created: generated.data.created }, { headers: NO_STORE });
    }
    const published = await publishProductConfiguration(productId, decision.role);
    if (!published.ok) {
      const status = published.error === "not-configured" ? 503 : 409;
      return NextResponse.json({ error: published.error ?? "failed" }, { status, headers: NO_STORE });
    }
    return NextResponse.json({ version: published.data.version }, { headers: NO_STORE });
  }

  const parent = typeof body.parent === "string" ? body.parent : "";
  const child = typeof body.child === "string" ? body.child : "";
  if (!UUID.test(productId) || !parent || !child) {
    return NextResponse.json({ error: "invalid_rule" }, { status: 400, headers: NO_STORE });
  }

  const values = Array.isArray(body.values) ? (body.values as Record<string, unknown>[]) : [];
  const existing = await listCompatibilityRules(productId);
  const result = await saveCompatibilityRule(
    {
      productId,
      parent,
      child,
      logic: body.logic === "or" ? "or" : "and",
      mode: body.mode === "require" || body.mode === "hide" ? body.mode : "restrict",
      values: values.map((entry) => ({
        side: entry.side === "parent" ? "parent" : "child",
        value: String(entry.value ?? ""),
        allowed: entry.allowed !== false,
      })),
    },
    {
      actor: decision.role,
      existingEdges: existing.ok ? existing.data.map((rule) => ({ parent: rule.parent, child: rule.child })) : [],
    },
  );

  if (!result.ok) {
    const status = result.issues.length > 0 ? 422 : 409;
    return NextResponse.json({ error: result.error ?? "invalid", issues: result.issues }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ ruleId: result.data.ruleId }, { status: 201, headers: NO_STORE });
}
