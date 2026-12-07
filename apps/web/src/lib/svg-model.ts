import type { EditorMockupDefinition, MockupPanelBounds, MockupPanelId } from "./editor-mockups";
import type { MockupPlacementFrame } from "./mockup-transform";

/**
 * Turns the flat SVG mockup into a 3D garment: every named panel path is extruded into its own
 * piece, and the pieces are assembled around the body. Artwork is placed relative to the panel it
 * belongs to, so the 3D print is the SVG print — same centre, same size, same rotation.
 *
 * The mapping is pure geometry and is covered by `tests/svg-model.test.cjs`; the renderer only
 * extrudes the paths and draws the planes.
 */

export type SvgModelPanelLayout = {
  panel: MockupPanelId;
  /** The SVG box the panel was measured from. */
  bounds: MockupPanelBounds;
  /** Model-space position of the panel's own centre. */
  position: { x: number; y: number; z: number };
  /** Extrusion depth in model units. */
  depth: number;
  /** Y rotation: 0 for a +Z-facing panel, Math.PI for the far-side panel. */
  facing: number;
  /** SVG units to model units. */
  scale: number;
};

export type SvgModelAssembly = {
  scale: number;
  bodyDepth: number;
  panels: Partial<Record<MockupPanelId, SvgModelPanelLayout>>;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
};

export type SvgModelPlacement = {
  /** Position inside the panel group: x right, y up, z toward the panel's own face. */
  position: { x: number; y: number; z: number };
  width: number;
  height: number;
  /** Clockwise rotation in degrees, as the SVG mockup draws it. */
  rotation: number;
};

/** The garment's model height. The camera fits it, so the number only sets the working scale. */
export const SVG_MODEL_TARGET_HEIGHT = 1.2;
/** Body thickness as a fraction of the body panel's height. */
export const SVG_MODEL_DEPTH_RATIO = 0.28;
/** Distance between the artwork plane and the panel face, so the print never z-fights the body. */
export const SVG_MODEL_SURFACE_GAP = 0.004;

const SLEEVE_PANELS: readonly MockupPanelId[] = ["left-sleeve", "right-sleeve"];

function centreOf(bounds: MockupPanelBounds) {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

function defaultPanelFor(config: Pick<EditorMockupDefinition, "panels" | "defaultPanel">): MockupPanelId | null {
  const panels = config.panels;
  if (config.defaultPanel && panels[config.defaultPanel]) return config.defaultPanel;
  if (panels["front-body"]) return "front-body";
  if (panels["back-body"]) return "back-body";
  return (Object.keys(panels) as MockupPanelId[])[0] ?? null;
}

/**
 * Attach a sleeve to the default body's side. The sleeve's shoulder edge meets the body's side
 * edge, and its centre sits at shoulder height. The offset is in SVG units.
 */
function sleeveOffset(
  panel: MockupPanelId,
  sleeve: MockupPanelBounds,
  body: MockupPanelBounds,
): { x: number; y: number } {
  const overlap = body.width * 0.06;
  const x = panel === "left-sleeve"
    ? body.x + overlap - (sleeve.x + sleeve.width)
    : body.x + body.width - overlap - sleeve.x;
  const shoulderY = body.y + body.height * 0.12;
  const y = shoulderY - (sleeve.y + sleeve.height / 2);
  return { x, y };
}

/**
 * Assemble every panel of the mockup around the default body. The default body is the near face
 * (the one shown at 0 degrees); the other body panel sits behind it and is turned to face away.
 * Sleeves are attached to the default body's sides.
 */
export function buildSvgModelAssembly(
  config: Pick<EditorMockupDefinition, "panels" | "defaultPanel">,
  targetHeight = SVG_MODEL_TARGET_HEIGHT,
): SvgModelAssembly {
  const defaultPanel = defaultPanelFor(config);
  const body = defaultPanel ? config.panels[defaultPanel] : undefined;
  const empty: SvgModelAssembly = {
    scale: 1,
    bodyDepth: 0,
    panels: {},
    bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 },
  };
  if (!defaultPanel || !body) return empty;

  const scale = targetHeight / Math.max(body.bounds.height, 1);
  const bodyDepth = body.bounds.height * SVG_MODEL_DEPTH_RATIO * scale;
  const gap = SVG_MODEL_SURFACE_GAP;
  const nearZ = gap / 2 + bodyDepth / 2;
  const farZ = -nearZ;
  const bodyCentre = centreOf(body.bounds);

  const panels: Partial<Record<MockupPanelId, SvgModelPanelLayout>> = {};
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const panel of Object.keys(config.panels) as MockupPanelId[]) {
    const definition = config.panels[panel];
    if (!definition) continue;
    const sleeve = SLEEVE_PANELS.includes(panel);
    const isDefault = panel === defaultPanel;
    const centre = centreOf(definition.bounds);
    // The far-side body panel is laid over the near one: its own box is centred on the same point.
    const offset = sleeve
      ? sleeveOffset(panel, definition.bounds, body.bounds)
      : isDefault
        ? { x: 0, y: 0 }
        : { x: bodyCentre.x - centre.x, y: bodyCentre.y - centre.y };
    const position = {
      x: (centre.x + offset.x - bodyCentre.x) * scale,
      y: -(centre.y + offset.y - bodyCentre.y) * scale,
      z: sleeve || isDefault ? nearZ : farZ,
    };
    const layout: SvgModelPanelLayout = {
      panel,
      bounds: definition.bounds,
      position,
      depth: bodyDepth,
      facing: sleeve || isDefault ? 0 : Math.PI,
      scale,
    };
    panels[panel] = layout;

    const halfWidth = (definition.bounds.width / 2) * scale;
    const halfHeight = (definition.bounds.height / 2) * scale;
    minX = Math.min(minX, position.x - halfWidth);
    maxX = Math.max(maxX, position.x + halfWidth);
    minY = Math.min(minY, position.y - halfHeight);
    maxY = Math.max(maxY, position.y + halfHeight);
    minZ = Math.min(minZ, position.z - bodyDepth / 2);
    maxZ = Math.max(maxZ, position.z + bodyDepth / 2);
  }

  return {
    scale,
    bodyDepth,
    panels,
    bounds: Number.isFinite(minX)
      ? { minX, maxX, minY, maxY, minZ, maxZ }
      : empty.bounds,
  };
}

/**
 * Map a placement frame (measured in the 3000 x 3500 SVG mockup) onto its panel group. The frame
 * centre is kept relative to the panel's own box, and the size and rotation are the SVG values
 * scaled uniformly, so the 3D print sits exactly where the SVG mockup draws it.
 */
export function svgModelPlacementFor(
  panelBounds: MockupPanelBounds,
  frame: Pick<MockupPlacementFrame, "center" | "width" | "height" | "rotation">,
  layout: SvgModelPanelLayout,
): SvgModelPlacement {
  const centre = centreOf(panelBounds);
  return {
    position: {
      x: (frame.center.x - centre.x) * layout.scale,
      y: -(frame.center.y - centre.y) * layout.scale,
      z: layout.depth / 2 + SVG_MODEL_SURFACE_GAP,
    },
    width: Math.max(frame.width * layout.scale, 1e-4),
    height: Math.max(frame.height * layout.scale, 1e-4),
    rotation: frame.rotation,
  };
}
