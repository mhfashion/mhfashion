/**
 * Realistic SVG garment appearance.
 *
 * The original SVG paths stay the only geometry: this module only derives colour and shading
 * descriptions (palette, volume, wrinkle zones) from a component's own bounds. Nothing here
 * rewrites a path, so the editable source of truth is preserved.
 */

export type GarmentBounds = { x: number; y: number; width: number; height: number };

export type GarmentRole = "body" | "sleeve" | "neck";

export type GarmentComponent = {
  id: string;
  path: string;
  role: GarmentRole;
  bounds: GarmentBounds;
};

export type GarmentPalette = {
  base: string;
  shadow: string;
  deep: string;
  highlight: string;
  rim: string;
  ambient: string;
  /** 0.35 (white) .. 1 (black): how strongly shadow passes are applied. */
  shade: number;
};

export type GarmentZoneKind = "fold" | "crease" | "stretch";

export type GarmentZone = {
  id: string;
  kind: GarmentZoneKind;
  /** Centre and radii in the component's own user units. */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Degrees, clockwise, in the SVG coordinate system. */
  rotation: number;
  /** 0..1; drives stroke opacity and width. */
  strength: number;
};

export type GarmentStroke = {
  d: string;
  width: number;
  opacity: number;
};

type Rgb = { r: number; g: number; b: number };
type Hsl = { h: number; s: number; l: number };

export function parseHexColor(value: string): Rgb | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) hex = hex.split("").map((part) => part + part).join("");
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return { h, s, l };
}

function hslToHex({ h, s, l }: Hsl): string {
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const hue = ((h % 1) + 1) % 1;
  const sat = clamp(s);
  const light = clamp(l);
  if (sat === 0) {
    const channel = Math.round(light * 255).toString(16).padStart(2, "0");
    return `#${channel}${channel}${channel}`;
  }
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const channel = (t: number) => {
    let value = t;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) return p + (q - p) * 6 * value;
    if (value < 1 / 2) return q;
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
    return p;
  };
  const toHex = (value: number) => Math.round(value * 255).toString(16).padStart(2, "0");
  return `#${toHex(channel(hue + 1 / 3))}${toHex(channel(hue))}${toHex(channel(hue - 1 / 3))}`;
}

/**
 * Fabric shading palette for one garment colour. Lightness moves; hue stays, so a black shirt
 * shades to charcoal and a white shirt to grey instead of turning grey-blue.
 */
export function garmentPalette(color: string): GarmentPalette {
  const rgb = parseHexColor(color) ?? { r: 237, g: 30, b: 36 };
  const { h, s, l } = rgbToHsl(rgb);
  const lighten = (amount: number) => l + (1 - l) * amount;
  const darken = (amount: number) => l * (1 - amount);
  return {
    base: hslToHex({ h, s, l }),
    shadow: hslToHex({ h, s: Math.min(1, s + 0.02), l: darken(0.3) }),
    deep: hslToHex({ h, s, l: darken(0.52) }),
    highlight: hslToHex({ h, s: Math.max(0, s - 0.04), l: lighten(0.28) }),
    rim: hslToHex({ h, s: Math.max(0, s - 0.1), l: lighten(0.55) }),
    ambient: hslToHex({ h, s, l: darken(0.16) }),
    shade: Math.min(1, Math.max(0.35, 1 - l * 0.65)),
  };
}

type ZoneSeed = {
  kind: GarmentZoneKind;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotation: number;
  strength: number;
};

// Fractions of a component's bounds. Bodies read as a worn front/back (chest, waist, hem),
// sleeves as a tube (cap, elbow, underarm). The same table drives front and back, which keeps
// the two views consistent without storing anything per side.
const ZONE_TABLE: Record<GarmentRole, ZoneSeed[]> = {
  body: [
    { kind: "fold", cx: 0.62, cy: 0.3, rx: 0.24, ry: 0.045, rotation: -14, strength: 0.75 },
    { kind: "fold", cx: 0.37, cy: 0.36, rx: 0.2, ry: 0.04, rotation: 9, strength: 0.55 },
    { kind: "crease", cx: 0.13, cy: 0.19, rx: 0.09, ry: 0.13, rotation: 32, strength: 0.6 },
    { kind: "crease", cx: 0.87, cy: 0.19, rx: 0.09, ry: 0.13, rotation: -32, strength: 0.6 },
    { kind: "fold", cx: 0.5, cy: 0.6, rx: 0.3, ry: 0.04, rotation: -4, strength: 0.5 },
    { kind: "stretch", cx: 0.5, cy: 0.72, rx: 0.26, ry: 0.05, rotation: 6, strength: 0.42 },
    { kind: "fold", cx: 0.5, cy: 0.87, rx: 0.34, ry: 0.045, rotation: 2, strength: 0.68 },
    { kind: "fold", cx: 0.42, cy: 0.94, rx: 0.2, ry: 0.03, rotation: -7, strength: 0.44 },
    { kind: "stretch", cx: 0.72, cy: 0.8, rx: 0.16, ry: 0.03, rotation: -10, strength: 0.34 },
  ],
  sleeve: [
    { kind: "fold", cx: 0.52, cy: 0.5, rx: 0.28, ry: 0.1, rotation: 22, strength: 0.6 },
    { kind: "fold", cx: 0.5, cy: 0.68, rx: 0.26, ry: 0.08, rotation: -18, strength: 0.5 },
    { kind: "crease", cx: 0.3, cy: 0.76, rx: 0.2, ry: 0.07, rotation: -26, strength: 0.42 },
    { kind: "stretch", cx: 0.5, cy: 0.17, rx: 0.3, ry: 0.07, rotation: 0, strength: 0.38 },
    { kind: "fold", cx: 0.76, cy: 0.36, rx: 0.16, ry: 0.05, rotation: 40, strength: 0.34 },
  ],
  neck: [
    { kind: "fold", cx: 0.5, cy: 0.5, rx: 0.42, ry: 0.12, rotation: 0, strength: 0.55 },
    { kind: "crease", cx: 0.5, cy: 0.72, rx: 0.3, ry: 0.08, rotation: 8, strength: 0.4 },
  ],
};

/** Wrinkle zones for one component, in the component's own user units. */
export function garmentZones(role: GarmentRole, bounds: GarmentBounds): GarmentZone[] {
  const seeds = ZONE_TABLE[role] ?? ZONE_TABLE.body;
  return seeds.map((seed, index) => ({
    id: `${role}-zone-${index}`,
    kind: seed.kind,
    cx: bounds.x + bounds.width * seed.cx,
    cy: bounds.y + bounds.height * seed.cy,
    rx: Math.max(1, bounds.width * seed.rx),
    ry: Math.max(1, bounds.height * seed.ry),
    rotation: seed.rotation,
    strength: seed.strength,
  }));
}

function rotatePoint(x: number, y: number, radians: number) {
  return { x: x * Math.cos(radians) - y * Math.sin(radians), y: x * Math.sin(radians) + y * Math.cos(radians) };
}

/**
 * Two curved strokes per zone: a shadow crease and a thinner highlight just above it. They are
 * quadratic curves across the zone's ellipse, so the crease follows the garment's construction
 * instead of random noise.
 */
export function zoneStrokes(zone: GarmentZone): GarmentStroke[] {
  const radians = (zone.rotation * Math.PI) / 180;
  const along = rotatePoint(zone.rx, 0, radians);
  const across = rotatePoint(0, zone.ry, radians);
  const start = { x: zone.cx - along.x, y: zone.cy - along.y };
  const end = { x: zone.cx + along.x, y: zone.cy + along.y };
  const width = Math.max(6, zone.ry * 0.55);
  const bend = across.y !== 0 || across.x !== 0 ? across : { x: 0, y: zone.ry };
  const control = { x: zone.cx + bend.x * 1.4, y: zone.cy + bend.y * 1.4 };
  const highlightControl = { x: zone.cx + bend.x * 1.1 - bend.x * 0.2, y: zone.cy + bend.y * 1.1 - bend.y * 0.2 };
  const shadowOpacity = 0.08 + zone.strength * 0.22;
  const highlightOpacity = 0.05 + zone.strength * 0.1;
  return [
    {
      d: `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} Q ${control.x.toFixed(2)} ${control.y.toFixed(2)} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
      width,
      opacity: shadowOpacity,
    },
    {
      d: `M ${(start.x + bend.x * 0.35).toFixed(2)} ${(start.y + bend.y * 0.35).toFixed(2)} Q ${highlightControl.x.toFixed(2)} ${highlightControl.y.toFixed(2)} ${(end.x + bend.x * 0.35).toFixed(2)} ${(end.y + bend.y * 0.35).toFixed(2)}`,
      width: width * 0.45,
      opacity: highlightOpacity,
    },
  ];
}

/** Normalised light direction used by every gradient, so colour changes never move the light. */
export const GARMENT_LIGHT = {
  key: { x: 0.28, y: 0.16 },
  fill: { x: 0.82, y: 0.7 },
  rim: { x: 0.5, y: 0.02 },
} as const;

/** Deterministic 0..1 sequence, so the same garment renders identically on every device. */
export function seededNoise(seed: number): number {
  let value = Math.floor(seed) + 0x6d2b79f5;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}
