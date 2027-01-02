import type { EditorProduct } from "@/lib/editor-product";
import type { SvgMockupPrintArea } from "./svg-mockup";

/**
 * The four panel ids the SVG mockup model exposes. Every product's mockup uses the same ids so a
 * placement can move between products; a product simply omits the panels it does not have (a phone
 * cover has no sleeves).
 */
export type MockupPanelId = "front-body" | "back-body" | "left-sleeve" | "right-sleeve";

export type MockupPanelTransform = { x: number; y: number; scaleX: number; scaleY: number };
export type MockupPanelBounds = { x: number; y: number; width: number; height: number };

export type EditorMockupPanel = {
  /** The SVG path from the product's SVG mockup. The 3D model is built from these paths. */
  path: string;
  /** Maps the 1000 x 1200 artwork canvas onto this panel. */
  artwork: MockupPanelTransform;
  /** The panel's own box in the 3000 x 3500 SVG canvas. */
  bounds: MockupPanelBounds;
};

export type EditorMockupDefinition = {
  product: EditorProduct;
  /** Accessible name for the SVG mockup surface. */
  label: string;
  svgUrl: string;
  svgFallback: string;
  /** The SVG paths that make up the mockup, and therefore the 3D model. */
  panels: Partial<Record<MockupPanelId, EditorMockupPanel>>;
  /** The SVG's own viewBox; the 2D surface draws the mockup in these coordinates. */
  viewBox?: { x: number; y: number; width: number; height: number };
  /** Printable areas read from the SVG mockup's print layers. */
  printAreas?: readonly SvgMockupPrintArea[];
  /** An authored GLB, when one exists. Without it the panels are extruded into a 3D model. */
  modelUrl?: string;
  modelFallback?: string;
  /**
   * The mockup SVG is a print-area drawing (its own guides, no body panels), so the card must not
   * paint the file itself: the panel paths are filled with the case colour instead.
   */
  hideSourceImage?: boolean;
  /** A design the shop uploaded beside the model, shown while the canvas is still empty. */
  sampleDesignUrl?: string;
  modelColor: string;
  /** The source mockup's case gradient, baked into an SVG-extruded body. */
  caseGradient?: readonly { at: number; color: string }[];
  fitMargin: number;
};

/** Where one artwork placement sits on the SVG-extruded 3D body, in model units. */
export type SvgPanelModelPlacement = {
  position: { x: number; y: number; z: number };
  width: number;
  height: number;
  /** The placement's own rotation in degrees, about the panel centre. */
  rotation: number;
  /** Y rotation of the textured plane: PI for the front face, 0 for the back face. */
  facing: number;
};

/**
 * Map a placement onto the extruded body. Both front and back panels are the same silhouette in
 * the source SVG, so each is measured from its **own** box centre rather than the model centre.
 * The front face is mirrored in X: a viewer at -Z sees the model's -X on their right.
 */
export function svgPanelModelPlacement(
  panel: MockupPanelId,
  frame: { center: { x: number; y: number }; width: number; height: number; rotation: number },
  panelBounds: MockupPanelBounds,
  scale: number,
  halfDepth: number,
  surfaceGap = 0.002,
): SvgPanelModelPlacement {
  const panelCenterX = panelBounds.x + panelBounds.width / 2;
  const panelCenterY = panelBounds.y + panelBounds.height / 2;
  const front = panel === "front-body";
  return {
    position: {
      x: (front ? -1 : 1) * (frame.center.x - panelCenterX) * scale,
      y: -(frame.center.y - panelCenterY) * scale,
      z: (front ? -1 : 1) * (halfDepth + surfaceGap),
    },
    width: frame.width * scale,
    height: frame.height * scale,
    rotation: frame.rotation,
    facing: front ? Math.PI : 0,
  };
}

function rectPathFromBounds(bounds: MockupPanelBounds): string {
  return `M ${bounds.x} ${bounds.y} H ${bounds.x + bounds.width} V ${bounds.y + bounds.height} H ${bounds.x} Z`;
}

export function printAreaFromArtwork(
  side: "front" | "back",
  artwork: MockupPanelTransform,
  id = `print-area-${side}`,
): SvgMockupPrintArea {
  const bounds = { x: artwork.x, y: artwork.y, width: artwork.scaleX * 1000, height: artwork.scaleY * 1200 };
  return { id, side, path: rectPathFromBounds(bounds), bounds, artwork, continuation: false, source: "config" };
}

export const PHONE_MOCKUP_SVG_URL = "/editor/mockups/2d/phone-cover.svg";
export const PHONE_MOCKUP_SVG_FALLBACK = PHONE_MOCKUP_SVG_URL;

// Both paths are rounded rectangles in the 3000 x 3500 SVG canvas: the screen side at x=300 and
// the printable case back at x=1700. The camera cutout lives in the artwork, not the silhouette.
export const PHONE_FRONT_PATH = "M300 850 Q300 700 450 700 H1150 Q1300 700 1300 850 V2650 Q1300 2800 1150 2800 H450 Q300 2800 300 2650 Z";
export const PHONE_BACK_PATH = "M1700 850 Q1700 700 1850 700 H2550 Q2700 700 2700 850 V2650 Q2700 2800 2550 2800 H1850 Q1700 2800 1700 2650 Z";

const PHONE_PANEL_BOUNDS = { x: 1700, y: 700, width: 1000, height: 2100 } as const;

export const PHONE_MOCKUP: EditorMockupDefinition = {
  product: "Phone",
  label: "Phone cover SVG mockup",
  svgUrl: PHONE_MOCKUP_SVG_URL,
  svgFallback: PHONE_MOCKUP_SVG_FALLBACK,
  panels: {
    "front-body": {
      path: PHONE_FRONT_PATH,
      // The 1000 x 1200 artwork canvas sits centred on the 1000 x 2100 panel.
      artwork: { x: 300, y: 1150, scaleX: 1, scaleY: 1 },
      bounds: { x: 300, y: 700, width: 1000, height: 2100 },
    },
    "back-body": {
      path: PHONE_BACK_PATH,
      artwork: { x: PHONE_PANEL_BOUNDS.x, y: 1150, scaleX: 1, scaleY: 1 },
      bounds: { ...PHONE_PANEL_BOUNDS },
    },
  },
  viewBox: { x: 0, y: 0, width: 3000, height: 3500 },
  printAreas: [
    printAreaFromArtwork("front", { x: 300, y: 1150, scaleX: 1, scaleY: 1 }, "print-area-front"),
    printAreaFromArtwork("back", { x: 1700, y: 1150, scaleX: 1, scaleY: 1 }, "print-area-back"),
  ],
  modelColor: "#dfe4e8",
  // The phone case's own gradient, so the extruded body keeps the SVG mockup's colour.
  caseGradient: [
    { at: 0, color: "#eef1f4" },
    { at: 0.55, color: "#d5dade" },
    { at: 1, color: "#b7bec4" },
  ],
  // The phone is taller than the T-shirt; leaving the bottom clear keeps the in-card rotate icon
  // off the case.
  fitMargin: 0.95,
};

const BAG_FRONT_PATH = "M280 720 Q280 620 380 620 H1220 Q1320 620 1320 720 V2820 Q1320 2920 1220 2920 H380 Q280 2920 280 2820 Z";
const BAG_BACK_PATH = "M1680 720 Q1680 620 1780 620 H2620 Q2720 620 2720 720 V2820 Q2720 2920 2620 2920 H1780 Q1680 2920 1680 2820 Z";
const BAG_FRONT_BOUNDS = { x: 280, y: 620, width: 1040, height: 2300 } as const;
const BAG_BACK_BOUNDS = { x: 1680, y: 620, width: 1040, height: 2300 } as const;
const BAG_FRONT_ARTWORK = { x: 420, y: 1050, scaleX: 0.76, scaleY: 0.9833333333 } as const;
const BAG_BACK_ARTWORK = { x: 1820, y: 1050, scaleX: 0.76, scaleY: 0.9833333333 } as const;

export const BAG_MOCKUP: EditorMockupDefinition = {
  product: "Bag",
  label: "Tote bag SVG mockup",
  svgUrl: "/editor/mockups/2d/tote-bag.svg",
  svgFallback: "/editor/mockups/2d/tote-bag.svg",
  panels: {
    "front-body": { path: BAG_FRONT_PATH, artwork: BAG_FRONT_ARTWORK, bounds: BAG_FRONT_BOUNDS },
    "back-body": { path: BAG_BACK_PATH, artwork: BAG_BACK_ARTWORK, bounds: BAG_BACK_BOUNDS },
  },
  viewBox: { x: 0, y: 0, width: 3000, height: 3500 },
  printAreas: [
    printAreaFromArtwork("front", BAG_FRONT_ARTWORK, "print-area-front"),
    printAreaFromArtwork("back", BAG_BACK_ARTWORK, "print-area-back"),
  ],
  modelColor: "#eadfbd",
  fitMargin: 1.1,
};

/**
 * The panel the canvas mirrors: the printed front when the mockup has one, else the surface the
 * file declares (a phone case's back).
 */
export function liveMockupPanel(config: Pick<EditorMockupDefinition, "panels" | "printAreas">): MockupPanelId {
  const panels = Object.keys(config.panels) as MockupPanelId[];
  const printed = panels.filter((panel) => mockupPrintAreaFor(config, panel));
  return printed.find((panel) => mockupPrintAreaFor(config, panel)?.side === "front") ?? printed[0] ?? panels[0] ?? "front-body";
}

/** The print area a placement on `panel` belongs to, if the mockup has one. */
export function mockupPrintAreaFor(
  config: Pick<EditorMockupDefinition, "printAreas">,
  panel: MockupPanelId,
): SvgMockupPrintArea | null {
  if (!config.printAreas?.length) return null;
  const side = panel === "back-body" ? "back" : "front";
  return config.printAreas.find((area) => area.side === side) ?? null;
}
