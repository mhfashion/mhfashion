"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import ProductArtwork, { productArtColor, productCardDesignSvg } from "@/components/ProductArtwork";
import type { Product } from "@/lib/types";

// The card picture is the 3D garment with the product's design on it, not a flat drawing. Rendering
// a live WebGL scene per card would blow the browser's context limit on a grid of forty, so each card
// borrows the renderer for one frame, keeps the canvas as a PNG and gives the context back.
const Product3DMockup = dynamic(
  () => import("@/components/EditorMockupPreview").then((module) => module.Product3DMockup),
  { ssr: false },
);

const SNAPSHOT_LIMIT = 60;
const MAX_CONCURRENT = 2;
// A card photo box is landscape; rendering at that aspect and a fixed size keeps the snapshot sharp
// on a retina screen without letting the box's own size decide the picture.
const RENDER_WIDTH = 680;
const RENDER_HEIGHT = 400;

const snapshots = new Map<string, string>();
const failed = new Set<string>();
let active = 0;
const waiting: (() => void)[] = [];

function takeSlot(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function releaseSlot() {
  const next = waiting.shift();
  if (next) {
    next();
    return;
  }
  active = Math.max(0, active - 1);
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function remember(key: string, url: string) {
  snapshots.set(key, url);
  while (snapshots.size > SNAPSHOT_LIMIT) {
    const oldest = snapshots.keys().next().value;
    if (oldest === undefined) break;
    snapshots.delete(oldest);
  }
}

export default function ProductCard3D({ product }: { product: Product }) {
  const key = `${product.id}|${product.designSvgUrl ?? ""}`;
  const [image, setImage] = useState<string | null>(() => snapshots.get(key) ?? null);
  const [rendering, setRendering] = useState(false);
  const boxRef = useRef<HTMLSpanElement | null>(null);
  const startedRef = useRef(false);
  const slotRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (slotRef.current) {
        slotRef.current = false;
        releaseSlot();
      }
    };
  }, []);

  useEffect(() => {
    if (image || startedRef.current || failed.has(key)) return;
    const node = boxRef.current;
    if (!node) return;
    let cancelled = false;

    const start = async () => {
      if (startedRef.current || cancelled) return;
      startedRef.current = true;
      if (!webglAvailable()) {
        failed.add(key);
        return;
      }
      await takeSlot();
      if (cancelled || !mountedRef.current) {
        releaseSlot();
        return;
      }
      slotRef.current = true;
      setRendering(true);
    };

    if (typeof IntersectionObserver === "undefined") {
      void start();
      return () => {
        cancelled = true;
      };
    }
    // Only cards near the viewport pay for a render, so a long grid does not work through itself.
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void start();
      },
      { rootMargin: "240px" },
    );
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [image, key]);

  // A model that never loads leaves the flat artwork in place; the slot must not stay taken.
  useEffect(() => {
    if (!rendering) return;
    const timer = window.setTimeout(() => {
      failed.add(key);
      setRendering(false);
      if (slotRef.current) {
        slotRef.current = false;
        releaseSlot();
      }
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [rendering, key]);

  function finish() {
    setRendering(false);
    if (slotRef.current) {
      slotRef.current = false;
      releaseSlot();
    }
  }

  function handleReady(canvas: HTMLCanvasElement) {
    let url = "";
    try {
      url = canvas.toDataURL("image/png");
    } catch {
      url = "";
    }
    if (url) {
      remember(key, url);
      setImage(url);
    } else {
      failed.add(key);
    }
    finish();
  }


  return (
    <span
      ref={boxRef}
      data-product-card-3d={image ? "snapshot" : rendering ? "rendering" : "artwork"}
      className="relative block h-full w-full"
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        // The render is square and the card box is landscape, so the garment is fitted rather than
        // cropped; the scene's own backdrop matches the card surface.
        <img src={image} alt={product.name} className="h-full w-full object-contain" style={{ background: "#f7f8fa" }} />
      ) : (
        <ProductArtwork product={product} />
      )}
      {rendering ? (
        <span
          className="pointer-events-none absolute left-0 top-0 opacity-0"
          aria-hidden="true"
          style={{ width: RENDER_WIDTH, height: RENDER_HEIGHT }}
        >
          <Product3DMockup
            capture
            onReady={handleReady}
            garmentColor={productArtColor(product.slug, product.name)}
            artworkSvg={productCardDesignSvg(product)}
            showControls={false}
            fitMargin={0.82}
            initialRotation={0}
          />
        </span>
      ) : null}
    </span>
  );
}
