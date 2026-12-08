"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, X } from "lucide-react";
import EditorArtworkLayers from "@/components/EditorArtworkLayers";
import { Product3DMockup, ProductRotation3DIcon } from "@/components/EditorMockupPreview";
import { useModalFocus } from "@/lib/use-modal-focus";
import type { DesignOverlay } from "@/lib/design-draft";
import {
  PRODUCT_PRINT_AREA, isTshirtProductType, mockupCandidates, selectionLabel, type ProductSelection,
} from "@/lib/product-mockup";

type Colour = { name: string; className?: string };

type Props = {
  slug: string;
  name: string;
  productType?: string;
  imageUrl?: string;
  selection: ProductSelection;
  design: DesignOverlay | null;
  colours?: Colour[];
  onSelectColour?: (name: string) => void;
  className?: string;
};

const ZOOM_SCALE = 2.4;
const LOST_IN_SPACE_SAMPLE_SVG = "/editor/mockups/designs/lost-in-space-sample.svg";
const PRODUCT_GARMENT_COLORS: Record<string, string> = {
  Black: "#101214",
  White: "#f5f6f7",
  Green: "#236b42",
  Sand: "#d4b78b",
  Red: "#b83219",
  Navy: "#203459",
  Blue: "#2563eb",
  Grey: "#6b7280",
  Gray: "#6b7280",
  Yellow: "#facc15",
};

function escapeXmlAttribute(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// The mockup chain 404s whenever a look has no photo in the bucket, and an <img> that fails
// before hydration never fires onError, so the settled image is checked once it is on screen.
function useFallbackImage(candidates: string[]) {
  const key = candidates.join("|");
  const [cursor, setCursor] = useState({ key, index: 0 });
  const index = cursor.key === key ? cursor.index : 0;
  const imgRef = useRef<HTMLImageElement | null>(null);

  const advance = useCallback(() => {
    setCursor((current) => {
      const base = current.key === key ? current.index : 0;
      return { key, index: Math.min(base + 1, candidates.length) };
    });
  }, [key, candidates.length]);

  const src = index < candidates.length ? candidates[index] : null;
  useEffect(() => {
    const image = imgRef.current;
    if (image && image.complete && image.naturalWidth === 0) advance();
  }, [src, advance]);

  return { src, advance, imgRef };
}

function Artwork({
  src, design, alt, imageRef, onError,
}: {
  src: string;
  design: DesignOverlay | null;
  alt: string;
  imageRef?: React.Ref<HTMLImageElement>;
  onError?: () => void;
}) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imageRef}
        src={src}
        alt={alt}
        data-product-mockup={src}
        onError={onError}
        className="h-full w-full object-contain"
      />
      {design ? (
        <div
          data-design-overlay={design.kind}
          className="pointer-events-none absolute"
          style={{
            left: `${PRODUCT_PRINT_AREA.left * 100}%`,
            top: `${PRODUCT_PRINT_AREA.top * 100}%`,
            width: `${PRODUCT_PRINT_AREA.width * 100}%`,
            height: `${PRODUCT_PRINT_AREA.height * 100}%`,
          }}
        >
          {design.kind === "svg" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={design.url} alt="" className="h-full w-full object-contain" />
          ) : (
            <svg viewBox="0 0 1000 1200" preserveAspectRatio="xMidYMid meet" className="h-full w-full">
              <EditorArtworkLayers layers={design.layers} />
            </svg>
          )}
        </div>
      ) : null}
    </>
  );
}

// Each tile walks the same look chain as the main image; when no photo resolves it shows the
// colour swatch, so the strip still reads as colours before the bucket has mockups.
function ColourTile({
  name, className, candidates, selected, onSelect,
}: {
  name: string;
  className?: string;
  candidates: string[];
  selected: boolean;
  onSelect: () => void;
}) {
  const { src, advance, imgRef } = useFallbackImage(candidates);

  return (
    <button
      type="button"
      data-product-thumb={name}
      aria-label={`Show ${name}`}
      aria-pressed={selected}
      title={name}
      onClick={onSelect}
      className={`relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border-2 bg-bg sm:h-14 sm:w-14 ${selected ? "border-accent" : "border-border/60 hover:border-accent/50"}`}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={src}
          alt=""
          data-thumb-photo={name}
          onError={advance}
          className="h-full w-full object-contain"
        />
      ) : (
        <span data-thumb-swatch={name} className={`block h-full w-full ${className ?? "bg-bg-surface"}`} />
      )}
      <span className="absolute inset-x-0 bottom-0 truncate bg-white/85 px-1 py-0.5 text-[8px] font-bold text-text-secondary">
        {name}
      </span>
    </button>
  );
}

export default function ProductMockupPreview({
  slug, name, productType, imageUrl, selection, design, colours = [], onSelectColour, className = "",
}: Props) {
  const { color, fit, sleeve, size } = selection;
  const normalizedSlug = slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const useProduct3DMockup = isTshirtProductType(productType) || (!productType?.trim() && normalizedSlug === "lost-in-space");
  // The 3D garment is the default view; picking a colour photo shows that close-up, and the rotate
  // button brings the garment back. A look with no photo keeps the 3D view, and a T-shirt asks the
  // bucket for nothing until a photo is picked.
  const [show3d, setShow3d] = useState(true);
  const candidates = useMemo(
    () => (useProduct3DMockup && show3d
      ? []
      : mockupCandidates(slug, { color, fit, sleeve }, { set: "product", fallback: imageUrl ?? null })),
    [slug, color, fit, sleeve, imageUrl, show3d, useProduct3DMockup],
  );
  const { src, advance, imgRef } = useFallbackImage(candidates);
  const show3dView = useProduct3DMockup && (show3d || !src);
  const status = show3dView ? "3d" : !src ? "empty" : src === imageUrl ? "catalog" : "mockup";
  const label = selectionLabel({ color, fit, sleeve });
  // The 3D surface reloads its artwork when this string changes, so keep it stable across the
  // rotation/zoom renders of the same design.
  const designSvgUrl = design?.kind === "svg" ? design.url : undefined;
  const productArtworkSvg = useMemo(
    () => designSvgUrl
      ? `<image href="${escapeXmlAttribute(designSvgUrl)}" x="0" y="0" width="1000" height="1200" preserveAspectRatio="xMidYMid meet" />`
      : undefined,
    [designSvgUrl],
  );
  const [sampleArtwork, setSampleArtwork] = useState<{ front: string; back: string } | null>(null);

  useEffect(() => {
    if (!useProduct3DMockup || design) return;
    let active = true;
    fetch(LOST_IN_SPACE_SAMPLE_SVG)
      .then((response) => {
        if (!response.ok) throw new Error("Sample design SVG is unavailable");
        return response.text();
      })
      .then((source) => {
        const document = new DOMParser().parseFromString(source, "image/svg+xml");
        const sourceSvg = document.documentElement;
        if (document.querySelector("parsererror")) throw new Error("Sample design SVG is invalid");
        const extract = (id: string) => {
          const group = sourceSvg.querySelector(`[id="${id}"]`);
          if (!group) return "";
          const output = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          output.setAttribute("xmlns", "http://www.w3.org/2000/svg");
          output.setAttribute("viewBox", sourceSvg.getAttribute("viewBox") ?? "0 0 3000 3500");
          for (const child of Array.from(sourceSvg.children)) {
            if (["style", "defs", "pattern"].includes(child.tagName.toLowerCase())) {
              output.appendChild(child.cloneNode(true));
            }
          }
          const artwork = document.createElementNS("http://www.w3.org/2000/svg", "g");
          artwork.setAttribute("transform", "scale(0.3333333)");
          artwork.appendChild(group.cloneNode(true));
          output.appendChild(artwork);
          return Array.from(output.childNodes).map((node) => new XMLSerializer().serializeToString(node)).join("");
        };
        const front = extract("Font_Design");
        const back = extract("Back_Design");
        if (active && front && back) setSampleArtwork({ front, back });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [useProduct3DMockup, design]);

  const frontArtwork = productArtworkSvg ?? (!design && useProduct3DMockup ? sampleArtwork?.front : undefined);
  const backArtwork = !design && useProduct3DMockup ? sampleArtwork?.back : undefined;

  const [zoom, setZoom] = useState({ active: false, x: 50, y: 50 });
  const [lightbox, setLightbox] = useState(false);
  // Escape, the focus and the hand-back to the zoom button all come from the shared modal hook.
  const lightboxRef = useModalFocus(lightbox, () => setLightbox(false));

  function trackZoom(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    setZoom({
      active: true,
      x: ((event.clientX - box.left) / box.width) * 100,
      y: ((event.clientY - box.top) / box.height) * 100,
    });
  }

  // One tile per colour: its look photo when the bucket has one, its swatch otherwise, so the
  // strip never collapses to nothing while the R2 mockups are still being uploaded. The rail also
  // stays beside the 3D garment, so the product photos and the 3D preview are visible together.
  const thumbs = colours.map((colour) => ({
    name: colour.name,
    className: colour.className,
    candidates: mockupCandidates(slug, { color: colour.name, fit, sleeve }, { set: "product", includeDefault: false }),
  }));
  // The thumbnails ride in a rail beside the photo instead of under it, so the media block costs
  // only the photo's own height. The rail is pinned to the photo's box and scrolls internally.
  const rail = thumbs.length ? (
    <div
      data-product-thumbs
      // scrollbar hidden: a classic scrollbar would narrow the rail and shrink the square tiles
      className="absolute inset-y-0 left-0 flex w-11 flex-col gap-1.5 overflow-y-auto [scrollbar-width:none] sm:w-14 sm:gap-2"
    >
      {thumbs.map((thumb) => (
        <ColourTile
          key={thumb.name}
          name={thumb.name}
          className={thumb.className}
          candidates={thumb.candidates}
          selected={color === thumb.name}
          onSelect={() => {
            onSelectColour?.(thumb.name);
            // The rail is the product's close-ups: picking one shows that photo in the media box.
            setShow3d(false);
          }}
        />
      ))}
    </div>
  ) : null;

  return (
    <div className={className}>
      <div className="relative">
        {rail}
        <div
          data-product-preview
          data-mockup-status={status}
          onPointerMove={trackZoom}
          onPointerLeave={() => setZoom((current) => ({ ...current, active: false }))}
          // Mockup photos ship on a white background, so the box is white while one is showing and the
          // letterbox bars disappear into the photo.
          className={`group relative h-[170px] overflow-hidden rounded-2xl border border-border/70 sm:aspect-[16/10] sm:h-auto ${src ? "bg-white" : "bg-bg"} ${rail ? "ml-12 sm:ml-16" : ""}`}
        >
          {show3dView ? (
            <div data-product-3d-viewer className="h-full w-full">
              <Product3DMockup
                garmentColor={PRODUCT_GARMENT_COLORS[color ?? ""] ?? "#ed1e24"}
                garmentSize={size ?? undefined}
                showControls={false}
                showRotationControl
                scaleMultiplier={1}
                artworkSvg={frontArtwork}
                backArtworkSvg={backArtwork}
              />
              <button
                type="button"
                aria-label="Zoom product image"
                data-product-zoom
                onClick={() => setLightbox(true)}
                className="absolute right-2 top-2 z-20 flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[9px] font-bold text-white shadow-sm"
              >
                <Maximize2 size={10} /> Zoom
              </button>
            </div>
          ) : src ? (
            <>
              <button
                type="button"
                aria-label="Zoom product image"
                data-product-zoom
                onClick={() => setLightbox(true)}
                className="block h-full w-full cursor-zoom-in"
              >
                <span
                  data-product-zoom-layer
                  className="relative block h-full w-full transition-transform duration-300 ease-out"
                  style={{
                    transform: zoom.active ? `scale(${ZOOM_SCALE})` : "scale(1)",
                    transformOrigin: `${zoom.x}% ${zoom.y}%`,
                  }}
                >
                  <Artwork src={src} design={design} alt={label ? `${name} — ${label}` : name} imageRef={imgRef} onError={advance} />
                </span>
              </button>
              <span className="pointer-events-none absolute bottom-2 right-2 hidden items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[9px] font-bold text-white shadow-sm group-hover:flex">
                <Maximize2 size={10} /> Zoom
              </span>
              {useProduct3DMockup ? (
                <button
                  type="button"
                  aria-label="Show 3D mockup"
                  title="Show the 3D mockup"
                  data-product-3d-switch
                  onClick={() => setShow3d(true)}
                  className="absolute bottom-3 left-1/2 z-20 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-white/95 text-text-primary shadow-md ring-1 ring-border/70 backdrop-blur [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                >
                  <ProductRotation3DIcon marker={false} />
                </button>
              ) : null}
            </>
          ) : (
            <div data-product-preview-empty role="status" className="flex h-full w-full items-center justify-center text-xs text-text-muted">
              Product image unavailable
            </div>
          )}
        </div>
      </div>

      {lightbox && (src || useProduct3DMockup) ? (
        <div
          ref={lightboxRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={`${name} enlarged`}
          data-product-lightbox
          onClick={() => setLightbox(false)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 outline-none"
        >
          <button
            type="button"
            aria-label="Close enlarged image"
            onClick={() => setLightbox(false)}
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-text-primary"
          >
            <X size={16} />
          </button>
          <div className="relative aspect-square w-full max-w-[min(92vw,640px)]">
            {show3dView ? (
              <Product3DMockup
                garmentColor={PRODUCT_GARMENT_COLORS[color ?? ""] ?? "#ed1e24"}
                garmentSize={size ?? undefined}
                showControls={false}
                scaleMultiplier={1}
                artworkSvg={frontArtwork}
                backArtworkSvg={backArtwork}
              />
            ) : src ? <Artwork src={src} design={design} alt={label ? `${name} — ${label}` : name} /> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
