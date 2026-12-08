"use client";

import { Heart } from "lucide-react";
import ProductCard3D from "@/components/ProductCard3D";
import type { Product } from "@/lib/types";
import { useCurrency } from "@/lib/currency-context";
import { useI18n } from "@/lib/i18n";
import { useWishlist } from "@/lib/wishlist-context";

export default function ProductCard({ product, boxed = false, href }: { product: Product; boxed?: boolean; href?: string }) {
  const wishlist = useWishlist();
  const favorited = wishlist.has(product.id);
  const { formatRangeKs } = useCurrency();
  const { t } = useI18n();
  const productUrl = href ?? `/products/${product.slug}`;

  return (
    <article className={`group flex h-full aspect-square min-h-0 w-full min-w-0 flex-col ${boxed ? "rounded-xl border border-border/70 bg-bg p-2 shadow-sm transition-colors hover:border-accent/50 sm:p-2.5" : ""}`}>
      <a href={productUrl} className={`relative block min-h-0 flex-1 overflow-hidden rounded-lg ${boxed ? "border border-border/60 bg-bg-surface" : "bg-bg-surface"}`}>
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.imageUrl} alt={product.name} className="h-full w-full object-cover" />
        ) : (
          <ProductCard3D product={product} />
        )}

        {product.isNew && (
          <span className="absolute left-1.5 top-1.5 rounded bg-accent px-1 py-0.5 text-[6px] font-bold text-accent-foreground sm:text-[7px]">{t("nav.new")}</span>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            wishlist.toggle(product);
          }}
          aria-label={favorited ? "Remove from wishlist" : "Save to wishlist"}
          aria-pressed={favorited}
          data-wishlist-toggle={product.id}
          data-wishlisted={favorited ? "true" : "false"}
          className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/85 text-[#1a1f16] shadow-sm backdrop-blur-[2px]"
        >
          <Heart size={13} className={favorited ? "text-accent" : ""} fill={favorited ? "currentColor" : "none"} />
        </button>
      </a>

      <a href={productUrl} className="mt-0.5 block shrink-0 truncate text-[9px] sm:mt-1 sm:text-[10px]">{product.name}</a>
      <div className={`mt-1 shrink-0 ${boxed ? "" : "rounded-md border border-border bg-bg-surface p-1 shadow-sm sm:mt-1.5 sm:p-1.5"}`}>
        <span className="block truncate px-0.5 text-[8px] font-semibold text-text-primary sm:px-1 sm:text-[10px]">
          {formatRangeKs(product.priceMinKs, product.priceMaxKs)}
        </span>
        <a href={productUrl} className="mt-1 block rounded-md bg-accent px-1.5 py-1 text-center text-[8px] font-bold text-accent-foreground transition-opacity hover:opacity-85 sm:mt-1.5 sm:px-2 sm:py-1.5 sm:text-[10px]">
          {t("product.buy")}
        </a>
      </div>
    </article>
  );
}
