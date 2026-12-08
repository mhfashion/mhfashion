import type { ProductVariantPrice } from "./variant-price";
import { findVariant, variantIsSellable, variantNotice } from "./variant-price";

/**
 * Checkout re-checks every line against the catalogue before an order is accepted.
 *
 * The cart is a browser snapshot: its price was computed when the shopper picked the options, and the
 * catalogue may have moved since (a price edited, a combination disabled). The server answers what the
 * combination costs *now*, and the checkout refuses the order rather than charging a number the customer
 * never saw.
 */

export const CATALOG_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCatalogProductId(id: string | null | undefined): boolean {
  return Boolean(id && CATALOG_UUID.test(id));
}

export type VariantCheck = {
  productId: string;
  signature: string | null;
  priceKs: number | null;
  priceUsd: number | null;
  availability: string | null;
  sellable: boolean;
  notice: string | null;
  /** True when the cart's own price differs from the catalogue's (or the cart had none). */
  priceChanged: boolean;
};

/** What one line's answer means for the customer. Null when the line may be ordered. */
export function variantCheckIssue(check: VariantCheck, label: string): string | null {
  if (!check.sellable) {
    return `${label}: ${check.notice ?? "this combination cannot be ordered right now."}`;
  }
  if (check.priceChanged) {
    return `${label}: the price changed while you were shopping. Open the product and add it again.`;
  }
  return null;
}

export function variantCheckIssues(
  checks: readonly VariantCheck[],
  labelFor: (productId: string) => string,
): string[] {
  return checks
    .map((check) => variantCheckIssue(check, labelFor(check.productId)))
    .filter((issue): issue is string => Boolean(issue));
}

/** One line's check, from the catalogue rows the server already fetched. */
export function checkVariant(
  productId: string,
  options: Record<string, string | null | undefined>,
  cartPriceKs: number | null | undefined,
  variants: readonly ProductVariantPrice[],
): VariantCheck {
  const match = findVariant(variants as ProductVariantPrice[], options);
  const sellable = variantIsSellable(match);
  const priceKs = match?.priceKs ?? null;
  const priceChanged = cartPriceKs === null || cartPriceKs === undefined
    ? false
    : priceKs !== null && priceKs !== cartPriceKs;
  return {
    productId,
    signature: match?.signature ?? null,
    priceKs,
    priceUsd: match?.priceUsd ?? null,
    availability: match?.availability ?? null,
    sellable,
    notice: match ? variantNotice(match) : "this combination is not offered any more.",
    priceChanged,
  };
}

export type VariantCheckResponse = { configured: boolean; checks: VariantCheck[] };

/** Ask the catalogue what the cart costs now. Null means the question could not be asked at all. */
export async function requestVariantChecks(
  items: { productId: string; options: Record<string, string | null>; unitPriceKs: number | null }[],
): Promise<VariantCheckResponse | null> {
  try {
    const response = await fetch("/api/catalog/variant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as Partial<VariantCheckResponse>;
    return {
      configured: Boolean(body.configured),
      checks: Array.isArray(body.checks) ? body.checks : [],
    };
  } catch {
    return null;
  }
}

/** The cart line's option map: every chosen value, including the extra attributes. */
export function variantOptions(variant: {
  size?: string | null; color?: string | null; material?: string | null; gsm?: string | null;
  fit?: string | null; sleeve?: string | null; extras?: Record<string, string>;
}): Record<string, string | null> {
  const options: Record<string, string | null> = {
    size: variant.size ?? null,
    color: variant.color ?? null,
    material: variant.material ?? null,
    gsm: variant.gsm ?? null,
    fit: variant.fit ?? null,
    sleeve: variant.sleeve ?? null,
  };
  for (const [key, value] of Object.entries(variant.extras ?? {})) options[key] = value;
  return options;
}
