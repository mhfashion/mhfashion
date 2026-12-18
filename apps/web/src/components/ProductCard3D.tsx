"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import ProductArtwork, { productArtColor, productArtKind, productCardDesignSvg } from "@/components/ProductArtwork";
import { useTheme } from "@/lib/theme-context";
import type { Product } from "@/lib/types";

// The card picture is the 3D garment with the product's design on it, not a flat drawing. Rendering
// a live WebGL scene per card would blow the browser's context limit on a grid of forty, so each card
// borrows the renderer for one frame, keeps the canvas as an image and gives the context back.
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
// What the card keeps between visits: a downscaled copy is ~15 KB, so forty of them fit in storage.
const STORAGE_KEY = "mh-fashion-card-3d-v4";
const STORAGE_LIMIT = 40;
const STORE_WIDTH = 560;
const CARD_BACKDROP = { light: "#f7f8fa", dark: "#1a1a1a" } as const;

const snapshots = new Map<string, string>();
const failed = new Set<string>();
let active = 0;
const waiting: (() => void)[] = [];

type StoredCard = { key: string; image: string };

function readStoredCards(): StoredCard[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { items?: unknown };
    if (!Array.isArray(parsed.items)) return [];
    return parsed.items.filter((item): item is StoredCard => {
      const entry = item as StoredCard | null;
      return typeof entry?.key === "string" && typeof entry?.image === "string"
        && entry.image.startsWith("data:image/") && entry.image.length > 3000;
    });
  } catch {
    return [];
  }
}

let storedCards: StoredCard[] | null = null;

function storedList(): StoredCard[] {
  if (!storedCards) storedCards = readStoredCards();
  return storedCards;
}

function writeStoredCards(items: StoredCard[]): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, items }));
    storedCards = items;
    return true;
  } catch {
    return false;
  }
}

/** A returning visitor sees the same picture on the first paint, so the card never changes shape on them. */
function persistCard(key: string, image: string) {
  const items = [{ key, image }, ...storedList().filter((item) => item.key !== key)];
  // A full storage drops the older half rather than losing the picture on screen.
  if (!writeStoredCards(items.slice(0, STORAGE_LIMIT))) writeStoredCards(items.slice(0, Math.floor(STORAGE_LIMIT / 2)));
}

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

/**
 * How much of the frame the garment covers, and how wide it is: a snapshot taken before the model was
 * framed comes out as a bare backdrop with a speck in the middle, and caching that would leave the card
 * empty forever (which is exactly what the owner saw on the live shop).
 */
function garmentCoverage(context: CanvasRenderingContext2D, width: number, height: number) {
  try {
    const { data } = context.getImageData(0, 0, width, height);
    let painted = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        const distance = Math.abs(data[offset] - 0xf7) + Math.abs(data[offset + 1] - 0xf8) + Math.abs(data[offset + 2] - 0xfa);
        if (distance <= 18) continue;
        painted += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    return {
      share: painted / (width * height),
      widthShare: maxX >= minX ? (maxX - minX + 1) / width : 0,
      heightShare: maxY >= minY ? (maxY - minY + 1) / height : 0,
    };
  } catch {
    return { share: 0, widthShare: 0, heightShare: 0 };
  }
}

/** The rendered frame at card size: the picture is shown at ~266 px, so 560 is already retina. */
function cardImage(canvas: HTMLCanvasElement): string {
  try {
    const small = document.createElement("canvas");
    small.width = STORE_WIDTH;
    small.height = Math.max(1, Math.round((canvas.height / canvas.width) * STORE_WIDTH));
    const context = small.getContext("2d");
    if (!context) return "";
    context.drawImage(canvas, 0, 0, small.width, small.height);
    const coverage = garmentCoverage(context, small.width, small.height);
    // Judge the painted box, not the pixel count: a phone case is a light, narrow shape on a light
    // backdrop, so most of its own body reads as backdrop and only the outline is "painted". A speck in
    // an otherwise empty frame is what must never be cached — it would leave the card empty for good.
    if (coverage.widthShare < 0.12 || coverage.heightShare < 0.12) return "";
    if (coverage.widthShare * coverage.heightShare < 0.04) return "";
    return small.toDataURL("image/jpeg", 0.86);
  } catch {
    return "";
  }
}

export default function ProductCard3D({ product }: { product: Product }) {
  const { theme } = useTheme();
  const backdrop = CARD_BACKDROP[theme];
  // The snapshot bakes the scene colour, so each theme keeps its own picture.
  const key = `${product.id}|${product.designSvgUrl ?? ""}|${theme}`;
  // Only a product with a model of its own wears one: a tee gets the T-shirt, a phone cover the case.
  // A cup or a tote keeps its drawn garment rather than being dressed in another product's model.
  const kind = productArtKind(product.productType, product.name);
  const editorProduct = kind === "tee" ? ("T-Shirt" as const) : kind === "phone" ? ("Phone" as const) : null;
  const threeDimensional = editorProduct !== null;
  const [image, setImage] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "rendering" | "failed">("idle");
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

  // A theme toggle changes the key, so the picture on screen belongs to the other theme: drop it and
  // let the snapshot render again rather than showing the light studio on a dark page.
  const keyRef = useRef(key);
  useEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    startedRef.current = false;
    setImage(null);
    setPhase("idle");
  }, [key]);

  useEffect(() => {
    if (!threeDimensional || startedRef.current) return;
    const cached = snapshots.get(key) ?? storedList().find((item) => item.key === key)?.image;
    if (cached) {
      remember(key, cached);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setImage(cached);
      return;
    }
    if (failed.has(key)) {
      setPhase("failed");
      return;
    }
    const node = boxRef.current;
    if (!node) return;
    let cancelled = false;

    const start = async () => {
      if (startedRef.current || cancelled) return;
      startedRef.current = true;
      if (!webglAvailable()) {
        failed.add(key);
        setPhase("failed");
        return;
      }
      await takeSlot();
      if (cancelled || !mountedRef.current) {
        releaseSlot();
        return;
      }
      slotRef.current = true;
      setPhase("rendering");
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
  }, [key, threeDimensional]);

  // A model that never loads falls back to the flat artwork; the slot must not stay taken.
  useEffect(() => {
    if (phase !== "rendering") return;
    const timer = window.setTimeout(() => {
      failed.add(key);
      setPhase("failed");
      if (slotRef.current) {
        slotRef.current = false;
        releaseSlot();
      }
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [phase, key]);

  function finish() {
    setPhase((current) => (current === "failed" ? current : "idle"));
    if (slotRef.current) {
      slotRef.current = false;
      releaseSlot();
    }
  }

  function handleReady(canvas: HTMLCanvasElement, attempt = 0) {
    const url = cardImage(canvas);
    if (url) {
      remember(key, url);
      persistCard(key, url);
      setImage(url);
      finish();
      return;
    }
    // An empty frame right after the model appears is normal; a blank picture kept in storage is not.
    if (attempt < 2) {
      window.setTimeout(() => {
        if (mountedRef.current) handleReady(canvas, attempt + 1);
      }, 250);
      return;
    }
    failed.add(key);
    setPhase("failed");
    finish();
  }

  return (
    <span
      ref={boxRef}
      data-product-card-3d={image ? "snapshot" : !threeDimensional || phase === "failed" ? "artwork" : phase === "rendering" ? "rendering" : "loading"}
      className="relative block h-full w-full"
    >
      {/* The drawing is always the base layer, so the box shows a garment from the first paint even
          where WebGL is unavailable or the 3D frame is still on its way. */}
      <span className="absolute inset-0" aria-hidden={image ? true : undefined}>
        <ProductArtwork product={product} />
      </span>
      {image ? (
        // The render is landscape and the card box is too, so the garment is fitted rather than cropped.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt={product.name}
          onError={() => {
            failed.add(key);
            setImage(null);
          }}
          className="absolute inset-0 h-full w-full object-contain"
          style={{ background: backdrop }}
        />
      ) : null}
      {threeDimensional && phase === "rendering" ? (
        <span
          className="pointer-events-none absolute left-0 top-0 opacity-0"
          aria-hidden="true"
          style={{ width: RENDER_WIDTH, height: RENDER_HEIGHT }}
        >
          <Product3DMockup
            capture
            product={editorProduct ?? "T-Shirt"}
            onReady={handleReady}
            garmentColor={editorProduct === "Phone" ? undefined : productArtColor(product.slug, product.name)}
            artworkSvg={productCardDesignSvg(product, editorProduct === "Phone" ? "#161b22" : undefined)}
            showControls={false}
            fitMargin={0.82}
            initialRotation={0}
            backdrop={backdrop}
          />
        </span>
      ) : null}
    </span>
  );
}
