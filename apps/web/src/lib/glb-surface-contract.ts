import type { DesignMockupPlacement } from "@/lib/design-draft";
import { mockupPlacementFrame, type MockupPanelTransform } from "@/lib/mockup-transform";

export type GlbSurfaceRegion = {
  id: string;
  /** Region bounds in the SVG mockup's 3000 x 3500 source coordinate space. */
  sourceBounds: { x: number; y: number; width: number; height: number };
  /** Centre and printable span as fractions of the fitted GLB bounds. */
  surfaceCenter: { x: number; y: number; z: number };
  surfaceSize: { x: number; y: number };
  /** Half-depth of the decal volume, as a fraction of the fitted GLB depth. */
  depth: number;
  /** Face orientation in radians around the garment's vertical axis. */
  yaw: number;
};

/**
 * The current supplied GLB has no authored PRINT_AREA metadata. This explicit
 * contract is the compatibility layer until an authored GLB can carry the
 * same regions in extras/UV metadata. New SVG paths can register a region
 * without changing the decal renderer.
 */
export const GLB_SURFACE_REGIONS: Record<string, GlbSurfaceRegion> = {
  "front-body": {
    id: "front-body",
    sourceBounds: { x: 152, y: 1475, width: 1245, height: 1635 },
    surfaceCenter: { x: 0, y: -0.01, z: 0.5 },
    surfaceSize: { x: 0.78, y: 0.88 },
    // Projection volume only; the generated front is curved and needs a wider
    // intersection box to produce a conforming decal rather than a floating card.
    depth: 0.18,
    yaw: 0,
  },
  "back-body": {
    id: "back-body",
    sourceBounds: { x: 1618, y: 1477, width: 1245, height: 1632 },
    surfaceCenter: { x: 0, y: -0.01, z: -0.5 },
    surfaceSize: { x: 0.78, y: 0.88 },
    // Projection volume only; the generated front is curved and needs a wider
    // intersection box to produce a conforming decal rather than a floating card.
    depth: 0.18,
    yaw: Math.PI,
  },
  "left-sleeve": {
    id: "left-sleeve",
    sourceBounds: { x: 325, y: 330, width: 930, height: 685 },
    surfaceCenter: { x: -0.39, y: 0.12, z: 0.16 },
    surfaceSize: { x: 0.34, y: 0.38 },
    depth: 0.12,
    yaw: 0,
  },
  "right-sleeve": {
    id: "right-sleeve",
    sourceBounds: { x: 1645, y: 330, width: 1015, height: 685 },
    surfaceCenter: { x: 0.39, y: 0.12, z: 0.16 },
    surfaceSize: { x: 0.34, y: 0.38 },
    depth: 0.12,
    yaw: 0,
  },
};

export type GlbPlacementProjection = {
  position: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
  yaw: number;
  roll: number;
};

/** Convert the same SVG placement frame used by the 2D mockup into GLB-local coordinates. */
export function projectSvgPlacementToGlb(
  placement: Pick<DesignMockupPlacement, "panel" | "bounds" | "offsetX" | "offsetY" | "scale" | "rotation">,
  panelTransform: MockupPanelTransform,
  modelSize: { x: number; y: number; z: number },
  regions: Record<string, GlbSurfaceRegion> = GLB_SURFACE_REGIONS,
): GlbPlacementProjection | null {
  const region = regions[placement.panel];
  if (!region) return null;
  const frame = mockupPlacementFrame(placement, panelTransform);
  const nx = (frame.center.x - region.sourceBounds.x) / region.sourceBounds.width;
  const ny = (frame.center.y - region.sourceBounds.y) / region.sourceBounds.height;
  const widthRatio = frame.width / region.sourceBounds.width;
  const heightRatio = frame.height / region.sourceBounds.height;
  return {
    position: {
      x: (region.surfaceCenter.x + (nx - 0.5) * region.surfaceSize.x) * modelSize.x,
      y: (region.surfaceCenter.y - (ny - 0.5) * region.surfaceSize.y) * modelSize.y,
      z: region.surfaceCenter.z * modelSize.z,
    },
    size: {
      x: Math.max(modelSize.x * region.surfaceSize.x * widthRatio, 0.002),
      y: Math.max(modelSize.y * region.surfaceSize.y * heightRatio, 0.002),
      z: Math.max(modelSize.z * region.depth, 0.012),
    },
    yaw: region.yaw,
    roll: (placement.rotation * Math.PI) / 180,
  };
}
