"use client";

import { useEffect, useRef, useState } from "react";
import ProductCard from "@/components/ProductCard";
import type { Product } from "@/lib/types";
import { useI18n } from "@/lib/i18n";

const ROWS = 2;
const DEFAULT_COLUMNS = 5;

/** A listing page shows two rows and a More button; each press reveals two more rows (owner, 2026-12-08). */
export default function ProductGridMore({ products, ranked = false }: { products: Product[]; ranked?: boolean }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(DEFAULT_COLUMNS);
  const [pages, setPages] = useState(1);
  const { t } = useI18n();

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => {
      const count = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
      if (count > 0) setColumns(count);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const perPage = Math.max(1, columns * ROWS);
  const shown = Math.min(products.length, perPage * pages);
  const remaining = products.length - shown;

  return (
    <>
      <div ref={gridRef} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {products.slice(0, shown).map((product, index) => (
          <div key={product.id} className="relative flex aspect-square min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-bg-surface p-1.5 shadow-sm sm:p-2.5">
            {ranked ? (
              <span className="absolute left-2 top-2 z-10 rounded-full bg-accent px-1.5 py-0.5 text-[7px] font-black text-accent-foreground sm:left-3 sm:top-3 sm:px-2 sm:py-1 sm:text-[9px]">#{index + 1}</span>
            ) : null}
            <ProductCard product={product} />
          </div>
        ))}
      </div>
      {remaining > 0 ? (
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            data-products-more
            onClick={() => setPages((value) => value + 1)}
            className="inline-flex h-10 min-w-[150px] items-center justify-center rounded-full border border-accent px-5 text-xs font-bold text-accent [@media(pointer:coarse)]:h-11"
          >
            {t("products.more")} <span className="ml-1.5 font-semibold text-text-muted">({remaining})</span>
          </button>
        </div>
      ) : null}
    </>
  );
}
