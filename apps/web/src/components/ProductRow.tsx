"use client";

import ProductCard3D from "@/components/ProductCard3D";
import type { Product } from "@/lib/types";
import { useCurrency } from "@/lib/currency-context";
import { useI18n } from "@/lib/i18n";

export default function ProductRow({ product }: { product: Product }) {
  const { formatRangeKs } = useCurrency();
  const { t } = useI18n();
  const href = `/products/${product.slug}`;

  return (
    <article data-product-row={product.id} className="flex items-center gap-3 border-b border-border py-3 last:border-0 sm:gap-5">
      <a href={href} className="block h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-border bg-bg-surface sm:h-20 sm:w-20">
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.imageUrl} alt={product.name} className="h-full w-full object-cover" />
        ) : (
          <ProductCard3D product={product} />
        )}
      </a>
      <div className="min-w-0 flex-1">
        <a href={href} className="block truncate text-sm font-bold">{product.name}</a>
        <p className="mt-1 truncate text-xs text-text-muted">{formatRangeKs(product.priceMinKs, product.priceMaxKs)}</p>
      </div>
      <a href={href} className="inline-flex h-8 min-w-[86px] shrink-0 items-center justify-center rounded-md bg-accent px-3 text-[11px] font-bold text-accent-foreground sm:min-w-[104px] sm:text-xs">
        {t("product.buy")}
      </a>
    </article>
  );
}
