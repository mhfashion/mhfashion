/**
 * The admin's product-configuration repository.
 *
 * The rules live in `lib/product-engine.ts` and the database in `SQL/0015` + `SQL/0016`. This module is
 * the one place that reads and writes them for the Product Management screens: product types, the
 * attribute library, per-product assignment and the compatibility matrix. Every multi-row write goes
 * through a database function (`save_product_attributes`, `save_compatibility_rule`,
 * `archive_attribute`), so it is one transaction and a change that would orphan a priced variant is
 * refused with a count instead of applied silently.
 *
 * Server only: it needs the service-role key, so it must never be imported from a client component.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { engineCode, type EngineAttribute, type EngineInputType } from "./product-engine";

export type CatalogIssue = { field: string; message: string };

export type CatalogProductType = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  displayOrder: number;
  active: boolean;
  archivedAt: string | null;
  capabilities: Record<string, boolean>;
  pricingMode: "fixed" | "rule";
};

export type CatalogValue = {
  id: string;
  value: string;
  code: string | null;
  hex: string | null;
  imageUrl: string | null;
  sortOrder: number;
  enabled: boolean;
  availability: string;
  archivedAt: string | null;
};

export type CatalogAttribute = {
  id: string;
  key: string;
  label: string;
  description: string | null;
  inputType: EngineInputType | string;
  displayType: string;
  required: boolean;
  multiSelect: boolean;
  defaultValue: string | null;
  sortOrder: number;
  enabled: boolean;
  customerVisible: boolean;
  archivedAt: string | null;
  values: CatalogValue[];
};

export type CatalogAssignment = {
  key: string;
  mode: "required" | "optional" | "hidden";
  sortOrder: number;
  defaultValue: string | null;
  customerVisible: boolean;
};

export type CatalogRule = {
  id: string;
  parent: string;
  child: string;
  logic: "and" | "or";
  mode: "restrict" | "require" | "hide";
  enabled: boolean;
  values: { side: "parent" | "child"; value: string; allowed: boolean }[];
};

export type CatalogResult<T> = { ok: true; data: T } | { ok: false; issues: CatalogIssue[]; error?: string };

/* ------------------------------------------------------------------ */
/* Pure validation — no database, so the screens and the tests share it */
/* ------------------------------------------------------------------ */

/** A stable machine code from a label. Same rule as `lib/product-engine.ts#engineCode`. */
export function catalogKey(label: string): string {
  return engineCode(label);
}

export function validateProductTypeDraft(
  draft: { code?: string; name?: string; displayOrder?: number },
  existingCodes: string[] = [],
): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const code = (draft.code ?? "").trim();
  const name = (draft.name ?? "").trim();
  if (!name) issues.push({ field: "name", message: "A product type needs a name." });
  if (name.length > 80) issues.push({ field: "name", message: "Keep the name under 80 characters." });
  if (!code) issues.push({ field: "code", message: "A product type needs a stable code." });
  else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(code)) {
    issues.push({ field: "code", message: "The code is lower-case letters, digits and dashes (t-shirt)." });
  } else if (existingCodes.includes(code)) {
    issues.push({ field: "code", message: `The code "${code}" is already used by another type.` });
  }
  if (draft.displayOrder !== undefined && !Number.isFinite(draft.displayOrder)) {
    issues.push({ field: "displayOrder", message: "The display order must be a number." });
  }
  return issues;
}

export function validateAttributeDraft(
  draft: { key?: string; label?: string; inputType?: string },
  existingKeys: string[] = [],
  inputTypes: readonly string[] = [],
): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const key = (draft.key ?? "").trim();
  const label = (draft.label ?? "").trim();
  if (!label) issues.push({ field: "label", message: "An attribute needs a label." });
  if (!key) issues.push({ field: "key", message: "An attribute needs a stable key." });
  else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key)) {
    issues.push({ field: "key", message: "The key is lower-case letters, digits and dashes (fabric-type)." });
  } else if (existingKeys.includes(key)) {
    issues.push({ field: "key", message: `The key "${key}" already exists; edit that attribute instead.` });
  }
  if (draft.inputType && inputTypes.length > 0 && !inputTypes.includes(draft.inputType)) {
    issues.push({ field: "inputType", message: `Unknown input type "${draft.inputType}".` });
  }
  return issues;
}

export function validateValueDraft(
  draft: { value?: string; hex?: string | null },
  existingValues: string[] = [],
): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const value = (draft.value ?? "").trim();
  if (!value) issues.push({ field: "value", message: "A value needs a name." });
  else if (value.length > 60) issues.push({ field: "value", message: "Keep the value under 60 characters." });
  else if (existingValues.includes(value)) {
    issues.push({ field: "value", message: `"${value}" is already offered by this attribute.` });
  }
  if (draft.hex && !/^#[0-9a-fA-F]{6}$/.test(draft.hex)) {
    issues.push({ field: "hex", message: "A colour is #RRGGBB." });
  }
  return issues;
}

/** The assignment rows a product may hold: no unknown key, no duplicate, no hidden default. */
export function validateAssignment(rows: CatalogAssignment[], knownKeys: string[]): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!knownKeys.includes(row.key)) {
      issues.push({ field: row.key, message: `Unknown attribute "${row.key}".` });
      continue;
    }
    if (seen.has(row.key)) issues.push({ field: row.key, message: `"${row.key}" is assigned twice.` });
    seen.add(row.key);
    if (row.mode === "hidden" && row.defaultValue) {
      issues.push({ field: row.key, message: "A hidden attribute cannot take a customer default." });
    }
  }
  if (rows.length === 0) issues.push({ field: "rows", message: "A product needs at least one attribute." });
  return issues;
}

/** A rule may not point at itself, and the parent/child chain must not loop. */
export function detectCompatibilityCycle(edges: { parent: string; child: string }[]): string | null {
  const graph = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.parent === edge.child) return edge.parent;
    graph.set(edge.parent, [...(graph.get(edge.parent) ?? []), edge.child]);
  }
  const visiting = new Set<string>();
  const done = new Set<string>();
  const walk = (node: string): string | null => {
    if (visiting.has(node)) return node;
    if (done.has(node)) return null;
    visiting.add(node);
    for (const next of graph.get(node) ?? []) {
      const found = walk(next);
      if (found) return found;
    }
    visiting.delete(node);
    done.add(node);
    return null;
  };
  for (const node of graph.keys()) {
    const found = walk(node);
    if (found) return found;
  }
  return null;
}

export function validateCompatibilityDraft(input: {
  parent: string;
  child: string;
  logic?: "and" | "or";
  mode?: "restrict" | "require" | "hide";
  values: { side: "parent" | "child"; value: string; allowed?: boolean }[];
  existingEdges?: { parent: string; child: string }[];
  parentValues?: string[];
  childValues?: string[];
}): CatalogIssue[] {
  const issues: CatalogIssue[] = [];
  const parentValues = input.values.filter((entry) => entry.side === "parent");
  const childValues = input.values.filter((entry) => entry.side === "child");
  if (!input.parent || !input.child) {
    issues.push({ field: "pair", message: "Choose both a parent and a child attribute." });
  }
  if (input.parent === input.child) {
    issues.push({ field: "pair", message: "An attribute cannot depend on itself." });
  }
  if (parentValues.length === 0) {
    issues.push({ field: "parentValues", message: "Tick at least one parent value." });
  }
  if (childValues.length === 0) {
    issues.push({ field: "childValues", message: "Tick at least one child value." });
  }
  if ((input.mode ?? "restrict") === "restrict" && childValues.every((entry) => entry.allowed === false)) {
    issues.push({ field: "childValues", message: "A restrict rule that allows nothing would hide the attribute." });
  }
  if (input.logic && input.logic !== "and" && input.logic !== "or") {
    issues.push({ field: "logic", message: "The logic is AND or OR." });
  }
  if (input.parentValues) {
    const unknown = parentValues.filter((entry) => !input.parentValues!.includes(entry.value));
    if (unknown.length) {
      issues.push({ field: "parentValues", message: `Not a parent value: ${unknown.map((entry) => entry.value).join(", ")}.` });
    }
  }
  if (input.childValues) {
    const unknown = childValues.filter((entry) => !input.childValues!.includes(entry.value));
    if (unknown.length) {
      issues.push({ field: "childValues", message: `Not a child value: ${unknown.map((entry) => entry.value).join(", ")}.` });
    }
  }
  const edges = (input.existingEdges ?? []).filter(
    (edge) => !(edge.parent === input.parent && edge.child === input.child),
  );
  const cycle = detectCompatibilityCycle([...edges, { parent: input.parent, child: input.child }]);
  if (cycle) issues.push({ field: "pair", message: `That rule would make a loop through "${cycle}".` });
  return issues;
}

/* ------------------------------------------------------------------ */
/* Supabase repository                                                 */
/* ------------------------------------------------------------------ */

type Row = Record<string, unknown>;

function serverClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function toProductType(row: Row): CatalogProductType {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    description: (row.description as string | null) ?? null,
    imageUrl: (row.image_url as string | null) ?? null,
    displayOrder: Number(row.display_order ?? 0),
    active: row.active !== false,
    archivedAt: (row.archived_at as string | null) ?? null,
    capabilities: (row.capabilities as Record<string, boolean> | null) ?? {},
    pricingMode: (row.pricing_mode as "fixed" | "rule" | null) ?? "fixed",
  };
}

function toValue(row: Row): CatalogValue {
  return {
    id: String(row.id),
    value: String(row.value),
    code: (row.code as string | null) ?? null,
    hex: (row.hex as string | null) ?? null,
    imageUrl: (row.image_url as string | null) ?? null,
    sortOrder: Number(row.sort_order ?? 0),
    enabled: row.enabled !== false,
    availability: (row.availability as string | null) ?? "Available",
    archivedAt: (row.archived_at as string | null) ?? null,
  };
}

function toAttribute(row: Row, values: Row[]): CatalogAttribute {
  return {
    id: String(row.id),
    key: String(row.key),
    label: String(row.label),
    description: (row.description as string | null) ?? null,
    inputType: (row.input_type as string | null) ?? "dropdown",
    displayType: (row.display_type as string | null) ?? "pill",
    required: row.required !== false,
    multiSelect: row.multi_select === true,
    defaultValue: (row.default_value as string | null) ?? null,
    sortOrder: Number(row.sort_order ?? 0),
    enabled: row.enabled !== false,
    customerVisible: row.customer_visible !== false,
    archivedAt: (row.archived_at as string | null) ?? null,
    values: values.map(toValue),
  };
}

export async function listProductTypes(): Promise<CatalogResult<CatalogProductType[]>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client
    .from("product_types")
    .select("id, code, name, description, image_url, display_order, active, archived_at, capabilities, pricing_mode")
    .order("display_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: ((data ?? []) as Row[]).map(toProductType) };
}

export async function saveProductType(input: {
  id?: string;
  code?: string;
  name?: string;
  description?: string | null;
  displayOrder?: number;
  active?: boolean;
  capabilities?: Record<string, boolean>;
  pricingMode?: "fixed" | "rule";
}): Promise<CatalogResult<CatalogProductType>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };

  const { data: existing } = await client.from("product_types").select("id, code");
  const codes = ((existing ?? []) as Row[])
    .filter((row) => row.id !== input.id)
    .map((row) => String(row.code));
  const issues = validateProductTypeDraft(input, codes);
  if (issues.length > 0) return { ok: false, issues };

  const payload = {
    code: input.code?.trim(),
    name: input.name?.trim(),
    description: input.description ?? null,
    display_order: input.displayOrder ?? 0,
    active: input.active ?? true,
    ...(input.capabilities ? { capabilities: input.capabilities } : {}),
    ...(input.pricingMode ? { pricing_mode: input.pricingMode } : {}),
  };

  if (input.id) {
    const { data, error } = await client
      .from("product_types")
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq("id", input.id)
      .select()
      .single();
    if (error) return { ok: false, issues: [], error: error.message };
    return { ok: true, data: toProductType(data as Row) };
  }

  const { data, error } = await client.from("product_types").insert(payload).select().single();
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: toProductType(data as Row) };
}

export async function archiveProductType(id: string): Promise<CatalogResult<{ id: string }>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { error } = await client
    .from("product_types")
    .update({ active: false, archived_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: { id } };
}

export async function listAttributes(): Promise<CatalogResult<CatalogAttribute[]>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const [attributes, values] = await Promise.all([
    client
      .from("attributes")
      .select("id, key, label, description, input_type, display_type, required, multi_select, default_value, sort_order, enabled, customer_visible, archived_at")
      .order("sort_order", { ascending: true })
      .order("label", { ascending: true }),
    client
      .from("attribute_values")
      .select("id, attribute_id, value, code, hex, image_url, sort_order, enabled, availability, archived_at")
      .order("sort_order", { ascending: true })
      .order("value", { ascending: true }),
  ]);
  if (attributes.error) return { ok: false, issues: [], error: attributes.error.message };
  if (values.error) return { ok: false, issues: [], error: values.error.message };

  const byAttribute = new Map<string, Row[]>();
  for (const row of (values.data ?? []) as Row[]) {
    const id = String(row.attribute_id ?? "");
    if (!id) continue;
    byAttribute.set(id, [...(byAttribute.get(id) ?? []), row]);
  }
  return {
    ok: true,
    data: ((attributes.data ?? []) as Row[]).map((row) => toAttribute(row, byAttribute.get(String(row.id)) ?? [])),
  };
}

export async function saveAttribute(input: {
  id?: string;
  key?: string;
  label?: string;
  description?: string | null;
  inputType?: string;
  required?: boolean;
  multiSelect?: boolean;
  sortOrder?: number;
  enabled?: boolean;
  customerVisible?: boolean;
}): Promise<CatalogResult<CatalogAttribute>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };

  const { data: existing } = await client.from("attributes").select("id, key");
  const keys = ((existing ?? []) as Row[])
    .filter((row) => row.id !== input.id)
    .map((row) => String(row.key));
  const issues = validateAttributeDraft(input, keys);
  if (issues.length > 0) return { ok: false, issues };

  const payload = {
    key: input.key?.trim(),
    label: input.label?.trim(),
    description: input.description ?? null,
    sort_order: input.sortOrder ?? 0,
    ...(input.inputType ? { input_type: input.inputType } : {}),
    ...(input.required !== undefined ? { required: input.required } : {}),
    ...(input.multiSelect !== undefined ? { multi_select: input.multiSelect } : {}),
    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
    ...(input.customerVisible !== undefined ? { customer_visible: input.customerVisible } : {}),
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await client.from("attributes").update(payload).eq("id", input.id).select().single();
    if (error) return { ok: false, issues: [], error: error.message };
    return { ok: true, data: toAttribute(data as Row, []) };
  }
  const { data, error } = await client.from("attributes").insert(payload).select().single();
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: toAttribute(data as Row, []) };
}

export async function saveAttributeValue(input: {
  attributeId: string;
  value?: string;
  hex?: string | null;
  imageUrl?: string | null;
  sortOrder?: number;
  enabled?: boolean;
}): Promise<CatalogResult<CatalogValue>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };

  const { data: existing } = await client
    .from("attribute_values")
    .select("value")
    .eq("attribute_id", input.attributeId);
  const issues = validateValueDraft(input, ((existing ?? []) as Row[]).map((row) => String(row.value)));
  if (issues.length > 0) return { ok: false, issues };

  const { data, error } = await client
    .from("attribute_values")
    .insert({
      attribute_id: input.attributeId,
      value: input.value?.trim(),
      hex: input.hex ?? null,
      image_url: input.imageUrl ?? null,
      sort_order: input.sortOrder ?? 0,
      enabled: input.enabled ?? true,
    })
    .select()
    .single();
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: toValue(data as Row) };
}

export async function saveProductAttributes(
  productId: string,
  rows: CatalogAssignment[],
  knownKeys: string[],
  actor: string,
): Promise<CatalogResult<{ applied: number }>> {
  const issues = validateAssignment(rows, knownKeys);
  if (issues.length > 0) return { ok: false, issues };
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client.rpc("save_product_attributes", {
    p_product_id: productId,
    p_rows: rows,
    p_actor: actor,
  });
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: { applied: Number(data ?? 0) } };
}

export async function saveCompatibilityRule(
  input: {
    productId: string;
    parent: string;
    child: string;
    logic?: "and" | "or";
    mode?: "restrict" | "require" | "hide";
    values: { side: "parent" | "child"; value: string; allowed?: boolean }[];
  },
  context: {
    actor: string;
    existingEdges?: { parent: string; child: string }[];
    parentValues?: string[];
    childValues?: string[];
  },
): Promise<CatalogResult<{ ruleId: string }>> {
  const issues = validateCompatibilityDraft({ ...input, ...context });
  if (issues.length > 0) return { ok: false, issues };
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client.rpc("save_compatibility_rule", {
    p_product_id: input.productId,
    p_parent_key: input.parent,
    p_child_key: input.child,
    p_logic: input.logic ?? "and",
    p_mode: input.mode ?? "restrict",
    p_pairs: input.values.map((entry) => ({ ...entry, allowed: entry.allowed ?? true })),
    p_actor: context.actor,
  });
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: { ruleId: String(data) } };
}

export async function listCompatibilityRules(productId: string): Promise<CatalogResult<CatalogRule[]>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client
    .from("attribute_compatibility_rules")
    .select("id, parent_attribute_id, child_attribute_id, logic, mode, enabled, attribute_compatibility_values(side, value, allowed)")
    .or(`product_id.eq.${productId},product_id.is.null`);
  if (error) return { ok: false, issues: [], error: error.message };
  const { data: attributes } = await client.from("attributes").select("id, key");
  const keyById = new Map(((attributes ?? []) as Row[]).map((row) => [String(row.id), String(row.key)]));
  return {
    ok: true,
    data: ((data ?? []) as Row[]).map((row) => ({
      id: String(row.id),
      parent: keyById.get(String(row.parent_attribute_id)) ?? "",
      child: keyById.get(String(row.child_attribute_id)) ?? "",
      logic: (row.logic as "and" | "or" | null) ?? "and",
      mode: (row.mode as "restrict" | "require" | "hide" | null) ?? "restrict",
      enabled: row.enabled !== false,
      values: (((row.attribute_compatibility_values as Row[] | null) ?? []) as Row[]).map((entry) => ({
        side: entry.side as "parent" | "child",
        value: String(entry.value),
        allowed: entry.allowed !== false,
      })),
    })),
  };
}

export async function attributeUsage(attributeId: string): Promise<CatalogResult<Record<string, number>>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client.rpc("attribute_usage", { p_attribute_id: attributeId });
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: (data ?? {}) as Record<string, number> };
}

export async function archiveAttribute(
  attributeId: string,
  actor: string,
  force = false,
): Promise<CatalogResult<Record<string, number>>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client.rpc("archive_attribute", {
    p_attribute_id: attributeId,
    p_actor: actor,
    p_force: force,
  });
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: (data ?? {}) as Record<string, number> };
}

export async function generateVariants(
  productId: string,
  actor: string,
): Promise<CatalogResult<{ created: number }>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client.rpc("generate_product_variants", {
    p_product_id: productId,
    p_actor: actor,
  });
  if (error) return { ok: false, issues: [], error: error.message };
  return { ok: true, data: { created: Number(data ?? 0) } };
}

/** The engine's attribute view, for a screen that already holds the catalogue. */
export function toEngineAttribute(attribute: CatalogAttribute): EngineAttribute {
  return {
    id: attribute.id,
    key: attribute.key,
    label: attribute.label,
    inputType: attribute.inputType as EngineAttribute["inputType"],
    displayType: attribute.displayType,
    multiSelect: attribute.multiSelect,
    defaultValue: attribute.defaultValue,
    sortOrder: attribute.sortOrder,
    values: attribute.values.map((value) => ({
      id: value.id,
      value: value.value,
      code: value.code,
      hex: value.hex,
      imageUrl: value.imageUrl,
      availability: value.availability as EngineAttribute["values"][number]["availability"],
      sortOrder: value.sortOrder,
      enabled: value.enabled,
      archivedAt: value.archivedAt,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Product configuration: the picker, the assignment and the matrix     */
/* ------------------------------------------------------------------ */

export type AdminProductSummary = {
  id: string;
  slug: string;
  name: string;
  typeCode: string | null;
  typeName: string | null;
  publicationStatus: string;
};

export type ProductAssignmentRow = {
  attributeId: string;
  key: string;
  label: string;
  mode: "required" | "optional" | "hidden";
  sortOrder: number;
  defaultValue: string | null;
  customerVisible: boolean;
  values: string[];
};

export async function listAdminProducts(): Promise<CatalogResult<AdminProductSummary[]>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client
    .from("products")
    .select("id, slug, name, publication_status, product_types (code, name)")
    .order("name", { ascending: true })
    .limit(500);
  if (error) return { ok: false, issues: [], error: error.message };
  return {
    ok: true,
    data: ((data ?? []) as Row[]).map((row) => {
      const type = (row.product_types as { code?: string; name?: string } | null) ?? null;
      return {
        id: String(row.id),
        slug: String(row.slug ?? ""),
        name: String(row.name ?? ""),
        typeCode: type?.code ?? null,
        typeName: type?.name ?? null,
        publicationStatus: String(row.publication_status ?? "draft"),
      };
    }),
  };
}

/** The attributes a product sells, in the order the page shows them, with their offered values. */
export async function listProductAssignments(productId: string): Promise<CatalogResult<ProductAssignmentRow[]>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client
    .from("product_attributes")
    .select("attribute_id, sort_order, mode, default_value, customer_visible, attributes (key, label)")
    .eq("product_id", productId)
    .order("sort_order", { ascending: true });
  if (error) return { ok: false, issues: [], error: error.message };

  const attributeIds = ((data ?? []) as Row[]).map((row) => String(row.attribute_id));
  if (attributeIds.length === 0) return { ok: true, data: [] };

  const { data: values, error: valueError } = await client
    .from("attribute_values")
    .select("attribute_id, value, sort_order")
    .in("attribute_id", attributeIds)
    .eq("enabled", true)
    .is("archived_at", null)
    .order("sort_order", { ascending: true });
  if (valueError) return { ok: false, issues: [], error: valueError.message };

  const byAttribute = new Map<string, string[]>();
  for (const row of (values ?? []) as Row[]) {
    const id = String(row.attribute_id);
    byAttribute.set(id, [...(byAttribute.get(id) ?? []), String(row.value)]);
  }

  return {
    ok: true,
    data: ((data ?? []) as Row[]).map((row) => {
      const attribute = (row.attributes as { key?: string; label?: string } | null) ?? null;
      return {
        attributeId: String(row.attribute_id),
        key: attribute?.key ?? "",
        label: attribute?.label ?? "",
        mode: (row.mode as ProductAssignmentRow["mode"] | null) ?? "required",
        sortOrder: Number(row.sort_order ?? 0),
        defaultValue: (row.default_value as string | null) ?? null,
        customerVisible: row.customer_visible !== false,
        values: byAttribute.get(String(row.attribute_id)) ?? [],
      };
    }),
  };
}

export type ConfigurationVariant = {
  id: string;
  signature: string;
  sku: string | null;
  status: string | null;
  options: Record<string, string>;
  priceKs: number | null;
  priceUsd: number | null;
  availability: string;
};

export type ProductConfigurationSnapshot = {
  variants: ConfigurationVariant[];
  attributes: { attribute_id: string; sort_order: number; mode: string }[];
  values: { attribute_id: string; value: string }[];
};

/** The engine's own view of a product: its attributes, offered values and variants with prices. */
export async function productConfiguration(productId: string): Promise<CatalogResult<ProductConfigurationSnapshot>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client.rpc("product_configuration", { p_product_id: productId });
  if (error) return { ok: false, issues: [], error: error.message };
  const snapshot = (data ?? {}) as Record<string, unknown>;
  const variants = Array.isArray(snapshot.variants) ? (snapshot.variants as Row[]) : [];
  return {
    ok: true,
    data: {
      variants: variants.map((row) => ({
        id: String(row.id),
        signature: String(row.signature ?? ""),
        sku: (row.sku as string | null) ?? null,
        status: (row.status as string | null) ?? null,
        options: (row.options as Record<string, string> | null) ?? {},
        priceKs: row.price_ks === null || row.price_ks === undefined ? null : Number(row.price_ks),
        priceUsd: row.price_usd === null || row.price_usd === undefined ? null : Number(row.price_usd),
        availability: String(row.availability ?? "Available"),
      })),
      attributes: Array.isArray(snapshot.attributes) ? (snapshot.attributes as ProductConfigurationSnapshot["attributes"]) : [],
      values: Array.isArray(snapshot.values) ? (snapshot.values as ProductConfigurationSnapshot["values"]) : [],
    },
  };
}

/** Publish the current configuration as a version, which is what makes it the live one. */
export async function publishProductConfiguration(
  productId: string,
  actor: string,
): Promise<CatalogResult<{ version: number }>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client.rpc("publish_product_configuration", {
    p_product_id: productId,
    p_actor: actor,
  });
  if (error) return { ok: false, issues: [], error: error.message };
  const row = (data ?? {}) as Row;
  return { ok: true, data: { version: Number(row.version ?? 0) } };
}

export type VariantStockRow = {
  id: string;
  stockQuantity: number;
  tracking: boolean;
  threshold: number | null;
};

/**
 * The stock level per variant. The columns arrive with `SQL/0017`; a database without it answers
 * `stock-not-installed` so the screen can say so instead of showing every variant as empty.
 */
export async function listVariantStock(productId: string): Promise<CatalogResult<VariantStockRow[]>> {
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client
    .from("product_variants")
    .select("id, stock_quantity, stock_tracking, low_stock_threshold")
    .eq("product_id", productId);
  if (error) {
    return { ok: false, issues: [], error: error.code === "42703" ? "stock-not-installed" : error.message };
  }
  return {
    ok: true,
    data: ((data ?? []) as Row[]).map((row) => ({
      id: String(row.id),
      stockQuantity: Number(row.stock_quantity ?? 0),
      tracking: row.stock_tracking !== false,
      threshold: row.low_stock_threshold === null || row.low_stock_threshold === undefined
        ? null
        : Number(row.low_stock_threshold),
    })),
  };
}

const STOCK_REASONS = ["restock", "sale", "return", "adjustment", "cancellation", "correction"] as const;

export async function adjustVariantStock(
  variantId: string,
  delta: number,
  reason: string,
  note: string | null,
  actor: string,
): Promise<CatalogResult<{ stockQuantity: number }>> {
  if (!Number.isInteger(delta) || delta === 0) {
    return { ok: false, issues: [{ field: "delta", message: "The stock change must be a whole number other than zero." }] };
  }
  if (!STOCK_REASONS.includes(reason as (typeof STOCK_REASONS)[number])) {
    return { ok: false, issues: [{ field: "reason", message: "Choose why the stock changed." }] };
  }
  const client = serverClient();
  if (!client) return { ok: false, issues: [], error: "not-configured" };
  const { data, error } = await client.rpc("adjust_variant_stock", {
    p_variant_id: variantId,
    p_delta: delta,
    p_reason: reason,
    p_note: note,
    p_actor: actor,
  });
  if (error) {
    return { ok: false, issues: [], error: error.code === "42883" ? "stock-not-installed" : error.message };
  }
  const row = Array.isArray(data) ? ((data[0] ?? {}) as Row) : ((data ?? {}) as Row);
  return { ok: true, data: { stockQuantity: Number(row.stock_quantity ?? 0) } };
}
