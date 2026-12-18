"use client";

import { useId } from "react";
import { parseHexColor } from "@/lib/garment-appearance";
import type { Product } from "@/lib/types";

/**
 * Illustrated product image used when a catalogue row has no photo and the R2 mockup bucket has no
 * look for it. It draws the product's own type (tee, hoodie, cap, cup, bag, phone case, ball), so a
 * card never shows a garment the shop does not sell, and prints the product name as the artwork.
 * Deterministic: the colour comes from the slug, so a product keeps the same picture everywhere.
 */

export type ProductArtKind = "tee" | "hoodie" | "polo" | "jersey" | "cap" | "cup" | "bag" | "phone" | "ball";

const GARMENT_COLORS = [
  "#161b22",
  "#f4f2ec",
  "#d8c7a4",
  "#3f5a3a",
  "#22364f",
  "#7a1f2b",
  "#95a2ab",
  "#c06a3c",
  "#2f6f63",
  "#4b3f72",
] as const;

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  return hash;
}

function mixHex(hex: string, target: string, amount: number): string {
  const from = parseHexColor(hex);
  const to = parseHexColor(target);
  if (!from || !to) return hex;
  const channel = (a: number, b: number) => Math.round(a + (b - a) * amount).toString(16).padStart(2, "0");
  return `#${channel(from.r, to.r)}${channel(from.g, to.g)}${channel(from.b, to.b)}`;
}

function luminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0.5;
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
}

export function productArtKind(productType?: string | null, name?: string | null): ProductArtKind {
  const text = `${productType ?? ""} ${name ?? ""}`.toLowerCase();
  if (/phone|cover|case/.test(text)) return "phone";
  if (/cup|mug|bottle|tumbler/.test(text)) return "cup";
  if (/bag|tote|sack|backpack/.test(text)) return "bag";
  if (/cap|hat|beanie/.test(text)) return "cap";
  // Garments before the ball: a "Football Jersey" is a jersey, not a ball.
  if (/hoodie|sweatshirt|sweater/.test(text)) return "hoodie";
  if (/polo/.test(text)) return "polo";
  if (/jersey/.test(text)) return "jersey";
  if (/football|soccer|ball/.test(text)) return "ball";
  return "tee";
}

export function productArtColor(slug: string, name: string): string {
  return GARMENT_COLORS[hashString(`${slug}|${name}`) % GARMENT_COLORS.length];
}

/** The print colour that stays legible on that garment: dark ink on a light shirt, off-white on a dark one. */
export function productArtInk(slug: string, name: string): string {
  const base = productArtColor(slug, name);
  return luminance(base) > 0.62 ? mixHex(base, "#000000", 0.82) : "#f8f7f2";
}

function escapeXmlText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * The artwork the card's 3D garment wears: the product's own design file when it has one, else the
 * name set the way the flat illustration prints it. The 3D decal maps this 1000 x 1200 space onto the
 * chest, so the text is positioned in artwork units, not in the flat SVG's 196 x 198 viewBox.
 */
/** The product name as an artwork fragment in the 1000 x 1200 print space (no `<svg>` wrapper). */
export function productNameArtworkFragment(product: { slug: string; name: string }, inkOverride?: string): string {
  const lines = productArtLines(product.name);
  // The 3D surface passes its own ink: the case is white, while the flat illustration's garment
  // colour (and therefore its ink) has nothing to do with the model.
  const ink = inkOverride ?? productArtInk(product.slug, product.name);
  // The chest print is a small part of the shirt, so the name is set to span the artwork width
  // instead of the card's own type scale.
  const longest = Math.max(...lines.map((line) => line.length), 1);
  const fontSize = Math.min(220, Math.round(700 / (0.62 * longest)));
  const lineHeight = fontSize * 1.06;
  const firstBaseline = 600 - ((lines.length - 1) * lineHeight) / 2;
  return lines
    .map((line, index) => `<text x="500" y="${Math.round(firstBaseline + index * lineHeight)}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-weight="900" font-size="${fontSize}" letter-spacing="2" fill="${ink}">${escapeXmlText(line)}</text>`)
    .join("");
}

/** The same name print, wrapped as a standalone document for a caller that needs a whole SVG. */
export function productCardDesignSvg(product: Product, ink?: string): string {
  if (product.designSvgUrl) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1200"><image href="${escapeXmlText(product.designSvgUrl)}" x="0" y="0" width="1000" height="1200" preserveAspectRatio="xMidYMid meet" /></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1200">${productNameArtworkFragment(product, ink)}</svg>`;
}

/** Splits a product name into at most two short lines so it fits the chest print. */
export function productArtLines(name: string): string[] {
  const words = name.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (!words.length) return ["MH FASHION"];
  if (words.length === 1) return [words[0].length > 13 ? `${words[0].slice(0, 12)}…` : words[0]];
  const joined = words.join(" ");
  if (joined.length <= 8) return [joined];
  let best = { width: Number.POSITIVE_INFINITY, lines: [joined, ""] };
  for (let index = 1; index < words.length; index += 1) {
    const first = words.slice(0, index).join(" ");
    const second = words.slice(index).join(" ");
    const width = Math.max(first.length, second.length);
    if (width < best.width) best = { width, lines: [first, second] };
  }
  return best.lines.map((line) => (line.length > 13 ? `${line.slice(0, 12)}…` : line));
}

const TEE_BODY =
  "M 80 46 Q 120 66 160 46 L 184 52 L 212 82 L 198 120 L 176 110 L 176 196 Q 176 204 168 204 L 72 204 Q 64 204 64 196 L 64 110 L 42 120 L 28 82 L 56 52 Z";
const HOOD = "M 80 48 Q 120 96 160 48 Q 150 82 120 86 Q 90 82 80 48 Z";
const POCKET = "M 88 158 Q 120 168 152 158 L 152 186 Q 120 194 88 186 Z";
const CAP_CROWN = "M 58 130 C 58 88 80 62 110 62 C 142 62 164 88 166 130 Z";
const CAP_BRIM = "M 160 120 C 188 116 210 124 210 132 C 210 140 184 145 156 140 Z";
const CUP_BODY = "M 84 80 L 92 168 Q 93 176 102 176 L 138 176 Q 147 176 148 168 L 156 80 Z";
const BAG_BODY = "M 68 98 H 172 L 164 190 Q 163 196 157 196 H 83 Q 77 196 76 190 Z";
const BALL_SEAMS = [
  "M120 98 L120 74",
  "M140.9 113.2 L163.8 105.8",
  "M132.9 137.8 L147 157.2",
  "M107.1 137.8 L93 157.2",
  "M99.1 113.2 L76.2 105.8",
].join(" ");

const PRINT_AREA: Record<ProductArtKind, { x: number; y: number; width: number }> = {
  tee: { x: 120, y: 126, width: 92 },
  hoodie: { x: 120, y: 132, width: 88 },
  polo: { x: 120, y: 136, width: 84 },
  jersey: { x: 120, y: 128, width: 92 },
  cap: { x: 108, y: 98, width: 62 },
  cup: { x: 120, y: 126, width: 54 },
  bag: { x: 120, y: 144, width: 84 },
  phone: { x: 120, y: 124, width: 58 },
  ball: { x: 120, y: 120, width: 0 },
};

function GarmentShape({ kind, fill, edge, ink, uid }: { kind: ProductArtKind; fill: string; edge: string; ink: string; uid: string }) {
  const fabric = `url(#${uid}-fabric)`;
  if (kind === "cap") {
    return (
      <g>
        <path d={CAP_BRIM} fill={mixHex(fill, "#000000", 0.22)} stroke={edge} strokeWidth={1.5} />
        <path d={CAP_CROWN} fill={fabric} stroke={edge} strokeWidth={1.5} />
        <path d="M110 62 C 110 82 110 106 110 130" stroke={edge} strokeWidth={1.1} opacity={0.45} />
        <circle cx={110} cy={61} r={3.6} fill={mixHex(fill, "#000000", 0.26)} />
      </g>
    );
  }
  if (kind === "cup") {
    return (
      <g>
        <path d="M 152 100 C 186 100 186 148 149 150" fill="none" stroke={mixHex(fill, "#000000", 0.12)} strokeWidth={9} strokeLinecap="round" />
        <path d={CUP_BODY} fill={fabric} stroke={edge} strokeWidth={1.5} />
        <ellipse cx={120} cy={80} rx={36} ry={8} fill={mixHex(fill, "#ffffff", 0.35)} stroke={edge} strokeWidth={1.2} />
        <ellipse cx={120} cy={80} rx={28} ry={5} fill={mixHex(fill, "#000000", 0.22)} opacity={0.5} />
      </g>
    );
  }
  if (kind === "bag") {
    return (
      <g>
        <path d="M 92 102 C 92 62 148 62 148 102" fill="none" stroke={mixHex(fill, "#000000", 0.16)} strokeWidth={8} strokeLinecap="round" />
        <path d={BAG_BODY} fill={fabric} stroke={edge} strokeWidth={1.5} />
        <path d="M 76 108 H 164" stroke={mixHex(fill, "#000000", 0.16)} strokeWidth={1.2} opacity={0.6} />
      </g>
    );
  }
  if (kind === "phone") {
    return (
      <g>
        <rect x={82} y={44} width={76} height={152} rx={15} fill={fabric} stroke={edge} strokeWidth={1.5} />
        <rect x={89} y={52} width={32} height={30} rx={8} fill={mixHex(fill, "#000000", 0.18)} />
        <circle cx={99} cy={63} r={5.2} fill={mixHex(fill, "#000000", 0.42)} stroke={mixHex(fill, "#ffffff", 0.25)} strokeWidth={1} />
        <circle cx={112} cy={73} r={5.2} fill={mixHex(fill, "#000000", 0.42)} stroke={mixHex(fill, "#ffffff", 0.25)} strokeWidth={1} />
        <circle cx={112} cy={60} r={2.4} fill="#f7f2d8" opacity={0.9} />
        <rect x={89} y={182} width={62} height={2.4} rx={1.2} fill={edge} opacity={0.35} />
      </g>
    );
  }
  if (kind === "ball") {
    return (
      <g>
        <circle cx={120} cy={120} r={48} fill={fabric} stroke={edge} strokeWidth={1.6} />
        <path d="M120 98 L140.9 113.2 L132.9 137.8 L107.1 137.8 L99.1 113.2 Z" fill={mixHex(fill, "#000000", 0.24)} stroke={edge} strokeWidth={1} />
        <path d={BALL_SEAMS} fill="none" stroke={edge} strokeWidth={2.4} strokeLinecap="round" opacity={0.75} />
      </g>
    );
  }
  return (
    <g>
      <path d={TEE_BODY} fill={fabric} stroke={edge} strokeWidth={1.5} />
      <path d="M 84 50 Q 120 72 156 50" fill="none" stroke={edge} strokeWidth={2.4} strokeLinecap="round" opacity={0.7} />
      {kind === "hoodie" ? (
        <>
          <path d={HOOD} fill={mixHex(fill, "#000000", 0.16)} stroke={edge} strokeWidth={1.2} />
          <path d={POCKET} fill={mixHex(fill, "#000000", 0.1)} stroke={edge} strokeWidth={1.3} opacity={0.9} />
          <path d="M 102 78 V 116 M 138 78 V 116" stroke={ink} strokeWidth={2.2} strokeLinecap="round" opacity={0.5} />
        </>
      ) : null}
      {kind === "polo" ? (
        <>
          <path d="M 88 48 L 120 88 L 112 48 Z" fill={mixHex(fill, "#000000", 0.14)} stroke={edge} strokeWidth={1.1} />
          <path d="M 152 48 L 120 88 L 128 48 Z" fill={mixHex(fill, "#000000", 0.14)} stroke={edge} strokeWidth={1.1} />
          <path d="M 120 88 V 126" stroke={edge} strokeWidth={1.1} opacity={0.7} />
          <circle cx={120} cy={98} r={1.8} fill={edge} opacity={0.7} />
          <circle cx={120} cy={110} r={1.8} fill={edge} opacity={0.7} />
        </>
      ) : null}
      {kind === "jersey" ? (
        <>
          <path d="M 42 100 L 34 118" stroke={ink} strokeWidth={4} opacity={0.5} strokeLinecap="round" />
          <path d="M 198 100 L 206 118" stroke={ink} strokeWidth={4} opacity={0.5} strokeLinecap="round" />
        </>
      ) : null}
    </g>
  );
}

export default function ProductArtwork({ product, className = "" }: { product: Product; className?: string }) {
  const rawId = useId();
  const uid = `art-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const kind = productArtKind(product.productType, product.name);
  const base = productArtColor(product.slug, product.name);
  const edge = mixHex(base, "#000000", 0.3);
  const ink = productArtInk(product.slug, product.name);
  const lines = productArtLines(product.name);
  const area = PRINT_AREA[kind];
  const longest = Math.max(...lines.map((line) => line.length), 1);
  // 0.72em is the widest uppercase advance in the bold system stack; sizing from it keeps the
  // print inside the chest instead of running off the shoulders.
  const fontSize = area.width ? Math.max(7, Math.min(21, area.width / (0.72 * longest))) : 0;
  const lineHeight = fontSize * 1.14;
  const firstBaseline = area.y - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.35;

  return (
    <span
      className={`block h-full w-full ${className}`}
      // The studio backdrop lives on the wrapper, so the square artwork can letterbox inside a wide
      // card photo box without showing a seam.
      style={{
        background:
          "radial-gradient(circle at 50% 28%, #ffffff 0%, rgba(255,255,255,0) 60%), linear-gradient(180deg, #fbfcf9 0%, #e9ece4 100%)",
      }}
    >
      <svg
        viewBox="22 26 196 198"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={product.name}
        data-product-artwork={kind}
        className="h-full w-full"
      >
        <defs>
          <linearGradient id={`${uid}-fabric`} x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0" stopColor={mixHex(base, "#ffffff", 0.18)} />
            <stop offset="0.5" stopColor={base} />
            <stop offset="1" stopColor={mixHex(base, "#000000", 0.22)} />
          </linearGradient>
          <filter id={`${uid}-blur`} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>

        <ellipse cx={120} cy={kind === "ball" ? 182 : 208} rx={kind === "phone" || kind === "cup" ? 44 : 62} ry={9} fill="#0b1220" opacity="0.14" filter={`url(#${uid}-blur)`} />

        <GarmentShape kind={kind} fill={base} edge={edge} ink={ink} uid={uid} />

        {area.width ? (
          <g data-product-artwork-print="true" fill={ink} textAnchor="middle" fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif" fontWeight={900}>
            {lines.map((line, index) => (
              <text key={`${line}-${index}`} x={area.x} y={firstBaseline + index * lineHeight} fontSize={fontSize} letterSpacing={fontSize * 0.02}>
                {line}
              </text>
            ))}
            <rect x={area.x - Math.min(24, area.width * 0.24)} y={firstBaseline + (lines.length - 1) * lineHeight + fontSize * 0.5} width={Math.min(48, area.width * 0.48)} height={2.6} rx={1.3} opacity={0.85} />
          </g>
        ) : null}
      </svg>
    </span>
  );
}
