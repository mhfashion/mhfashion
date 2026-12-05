import type { DesignMockupPlacement } from "@/lib/design-draft";

export type MockupPanelTransform = { x: number; y: number; scaleX: number; scaleY: number };
export type MockupPlacementFrame = {
  baseCenter: { x: number; y: number };
  center: { x: number; y: number };
  width: number;
  height: number;
  rotation: number;
};

export function mockupPlacementFrame(
  placement: Pick<DesignMockupPlacement, "bounds" | "offsetX" | "offsetY" | "scale" | "rotation">,
  transform: MockupPanelTransform,
): MockupPlacementFrame {
  const baseCenter = {
    x: transform.x + (placement.bounds.x + placement.bounds.width / 2) * transform.scaleX,
    y: transform.y + (placement.bounds.y + placement.bounds.height / 2) * transform.scaleY,
  };
  return {
    baseCenter,
    center: { x: baseCenter.x + placement.offsetX, y: baseCenter.y + placement.offsetY },
    width: placement.bounds.width * transform.scaleX * placement.scale.x,
    height: placement.bounds.height * transform.scaleY * placement.scale.y,
    rotation: placement.rotation,
  };
}

/** Keep a selected placement's centre reachable on the SVG workspace, not inside the print path. */
export function clampMockupPlacementOffset(
  offset: { x: number; y: number },
  baseCenter: { x: number; y: number },
): { x: number; y: number } {
  return {
    x: Math.min(3000 - baseCenter.x, Math.max(-baseCenter.x, offset.x)),
    y: Math.min(3500 - baseCenter.y, Math.max(-baseCenter.y, offset.y)),
  };
}

/** Transform artwork about its own centre, then move it on the full mockup workspace. */
export function mockupPlacementOuterTransform(
  placement: Pick<DesignMockupPlacement, "bounds" | "offsetX" | "offsetY" | "scale" | "rotation">,
  transform: MockupPanelTransform,
): string {
  const { baseCenter } = mockupPlacementFrame(placement, transform);
  return `translate(${placement.offsetX} ${placement.offsetY}) translate(${baseCenter.x} ${baseCenter.y}) rotate(${placement.rotation}) scale(${placement.scale.x} ${placement.scale.y}) translate(${-baseCenter.x} ${-baseCenter.y})`;
}
