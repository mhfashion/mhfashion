"use client";

import { supabase } from "./supabase";

/**
 * The browser side of the product catalogue API.
 *
 * Every call carries the signed-in staff member's Supabase access token, because the routes authorize from
 * `public.user_roles` on the server. Without a session the routes answer 401 and the screens say so
 * instead of pretending to save.
 */

export type CatalogIssue = { field: string; message: string };

export type CatalogApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; issues: CatalogIssue[] };

export type ApiProductType = {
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

export type ApiValue = {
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

export type ApiAttribute = {
  id: string;
  key: string;
  label: string;
  description: string | null;
  inputType: string;
  displayType: string;
  required: boolean;
  multiSelect: boolean;
  defaultValue: string | null;
  sortOrder: number;
  enabled: boolean;
  customerVisible: boolean;
  archivedAt: string | null;
  values: ApiValue[];
};

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function call<T>(path: string, init: RequestInit = {}): Promise<CatalogApiResult<T>> {
  const headers = { ...(await authHeaders()), ...(init.body ? { "Content-Type": "application/json" } : {}) };
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers: { ...headers, ...(init.headers ?? {}) }, cache: "no-store" });
  } catch {
    return { ok: false, status: 0, message: "The admin API could not be reached.", issues: [] };
  }
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const issues = Array.isArray(body.issues) ? (body.issues as CatalogIssue[]) : [];
    const message =
      response.status === 401
        ? "Sign in with a staff Supabase account to change the catalogue."
        : response.status === 503
          ? "The catalogue database is not configured on this deployment."
          : String(body.error ?? `The request failed (${response.status}).`);
    return { ok: false, status: response.status, message, issues };
  }
  return { ok: true, data: body as T };
}

export function loadProductTypes(): Promise<CatalogApiResult<{ productTypes: ApiProductType[] }>> {
  return call("/api/admin/product-types");
}

export function saveProductType(input: Partial<ApiProductType> & { id?: string }): Promise<CatalogApiResult<{ productType: ApiProductType }>> {
  return call("/api/admin/product-types", {
    method: input.id ? "PATCH" : "POST",
    body: JSON.stringify(input),
  });
}

export function archiveProductType(id: string): Promise<CatalogApiResult<{ archived: string }>> {
  return call(`/api/admin/product-types?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function loadAttributes(): Promise<CatalogApiResult<{ attributes: ApiAttribute[] }>> {
  return call("/api/admin/attributes");
}

export function saveAttribute(input: Partial<ApiAttribute> & { id?: string }): Promise<CatalogApiResult<{ attribute: ApiAttribute }>> {
  return call("/api/admin/attributes", { method: input.id ? "PATCH" : "POST", body: JSON.stringify(input) });
}

export function saveAttributeValue(input: {
  attributeId: string;
  value: string;
  hex?: string | null;
  sortOrder?: number;
}): Promise<CatalogApiResult<{ value: ApiValue }>> {
  return call("/api/admin/attributes", {
    method: "POST",
    body: JSON.stringify({ kind: "value", ...input }),
  });
}

export function loadAttributeUsage(id: string): Promise<CatalogApiResult<{ usage: Record<string, number> }>> {
  return call(`/api/admin/attributes/usage?id=${encodeURIComponent(id)}`);
}

export function archiveAttribute(
  id: string,
  force = false,
): Promise<CatalogApiResult<{ usage: Record<string, number> }>> {
  return call(`/api/admin/attributes/usage?id=${encodeURIComponent(id)}&force=${force ? "1" : "0"}`, {
    method: "DELETE",
  });
}

export type ApiProductSummary = {
  id: string;
  slug: string;
  name: string;
  typeCode: string | null;
  typeName: string | null;
  publicationStatus: string;
};

export type ApiAssignment = {
  attributeId: string;
  key: string;
  label: string;
  mode: "required" | "optional" | "hidden";
  sortOrder: number;
  defaultValue: string | null;
  customerVisible: boolean;
  values: string[];
};

export type ApiRule = {
  id: string;
  parent: string;
  child: string;
  logic: "and" | "or";
  mode: "restrict" | "require" | "hide";
  enabled: boolean;
  values: { side: "parent" | "child"; value: string; allowed: boolean }[];
};

export type ApiVariant = {
  id: string;
  signature: string;
  sku: string | null;
  status: string | null;
  options: Record<string, string>;
  priceKs: number | null;
  priceUsd: number | null;
  availability: string;
};

export type ApiStock = {
  id: string;
  stockQuantity: number;
  tracking: boolean;
  threshold: number | null;
};

export type ProductConfigPayload = {
  productId: string;
  assignments: ApiAssignment[];
  rules: ApiRule[];
  library: ApiAttribute[];
  variants: ApiVariant[];
  stock: ApiStock[];
  stockError: string | null;
};

export function loadAdminProducts(): Promise<CatalogApiResult<{ products: ApiProductSummary[] }>> {
  return call("/api/admin/product-config");
}

export function loadProductConfig(productId: string): Promise<CatalogApiResult<ProductConfigPayload>> {
  return call(`/api/admin/product-config?product=${encodeURIComponent(productId)}`);
}

export function saveAssignments(
  productId: string,
  rows: { key: string; mode: string; sortOrder: number; defaultValue: string | null; customerVisible: boolean }[],
): Promise<CatalogApiResult<{ applied: number }>> {
  return call("/api/admin/product-config", { method: "PUT", body: JSON.stringify({ productId, rows }) });
}

export function saveRule(input: {
  productId: string;
  parent: string;
  child: string;
  logic: "and" | "or";
  mode: "restrict" | "require" | "hide";
  values: { side: "parent" | "child"; value: string; allowed: boolean }[];
}): Promise<CatalogApiResult<{ ruleId: string }>> {
  return call("/api/admin/product-config", { method: "POST", body: JSON.stringify(input) });
}

export function generateVariants(productId: string): Promise<CatalogApiResult<{ created: number }>> {
  return call("/api/admin/product-config", {
    method: "POST",
    body: JSON.stringify({ action: "generate", productId }),
  });
}

export function publishConfiguration(productId: string): Promise<CatalogApiResult<{ version: number }>> {
  return call("/api/admin/product-config", {
    method: "POST",
    body: JSON.stringify({ action: "publish", productId }),
  });
}

export function adjustStock(
  variantId: string,
  delta: number,
  reason: string,
  note: string | null = null,
): Promise<CatalogApiResult<{ stockQuantity: number }>> {
  return call("/api/admin/product-config", {
    method: "POST",
    body: JSON.stringify({ action: "stock", variantId, delta, reason, note }),
  });
}
