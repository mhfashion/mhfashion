/**
 * Maps a placement on the flat SVG cutting mockup onto the assembled GLB garment.
 *
 * The supplied GLB has one mesh and no authored print-area/UV metadata, so the
 * panel regions are measured from the mesh itself: the front/back torso and the
 * two sleeves are separated by the garment's own silhouette and normals. The
 * model is first canonicalised (arms along X, front facing +Z) so the viewer,
 * the decal projector and the SVG panel axes all agree.
 *
 * Keep this module free of three.js and DOM imports: it is pure geometry and is
 * covered directly by tests.
 */

export type GlbPanelId = "front-body" | "back-body" | "left-sleeve" | "right-sleeve";

export const GLB_PANEL_IDS: readonly GlbPanelId[] = [
  "front-body",
  "back-body",
  "left-sleeve",
  "right-sleeve",
];

export type Vec3 = { x: number; y: number; z: number };
export type Bounds2 = { x: number; y: number; width: number; height: number };

export type MeshGeometryData = {
  /** Flat xyz triples. */
  positions: ArrayLike<number>;
  /** Flat xyz triples, one per position. */
  normals: ArrayLike<number>;
  /** Triangle indices into the position list. */
  indices: ArrayLike<number>;
};

export type CanonicalModel = {
  /** Yaw, in radians, applied to the model root so the front faces +Z and the arms run along X. */
  yaw: number;
  positions: number[];
  normals: number[];
  indices: number[];
  /** Bounding size after scaling; the longest axis is `targetSize`. */
  size: Vec3;
  /** Model centre before scaling (in the yaw-rotated frame). */
  center: Vec3;
  scale: number;
  /** Half the torso width, measured from the lower part of the garment. */
  torsoHalfX: number;
};

export type GlbPanelRegion = {
  /** The SVG panel's horizontal axis in garment space. */
  horizontalAxis: "x" | "-x";
  /** Horizontal mapping: u = 0 lands on `from`, u = 1 on `to`. */
  horizontal: { from: number; to: number };
  /** Vertical mapping: v = 0 lands on `top`, v = 1 on `bottom` (top > bottom). */
  vertical: { top: number; bottom: number };
  /** +1 for a front-facing surface, -1 for the back. */
  normal: 1 | -1;
  /** Decal projection half-depth, as a fraction of the model's depth. */
  depth: number;
};

export type GlbPanelRegions = Record<GlbPanelId, GlbPanelRegion>;

/**
 * Panel bounds measured from `public/editor/mockups/2d/tshirtpatten.svg` with
 * `getBBox()`. The browser re-measures the real paths at runtime; these values
 * are the SSR/test fallback and the single documented copy of the geometry.
 */
export const MOCKUP_PANEL_BOUNDS: Record<GlbPanelId, Bounds2> = {
  "front-body": { x: 152.4, y: 1395, width: 1242.9, height: 1710.8 },
  "back-body": { x: 1618.1, y: 1390.8, width: 1246.3, height: 1719.3 },
  "left-sleeve": { x: 325.6, y: 409.5, width: 1001.1, height: 599.9 },
  "right-sleeve": { x: 1644.7, y: 409.4, width: 1001.2, height: 600 },
};

export type PanelPlacementFrame = {
  center: { x: number; y: number };
  width: number;
  height: number;
  rotation: number;
};

export type GlbPlacementProjection = {
  /** Garment-space x/y of the placement centre. z is found by a ray cast. */
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  /** Orthonormal decal basis: +X is texture right, +Y texture up. */
  basis: { x: Vec3; y: Vec3; z: Vec3 };
  /** Outward surface direction (+1 front, -1 back). */
  normal: 1 | -1;
};

const TORSO_DEPTH = 0.32;
const SLEEVE_DEPTH = 0.28;
const TORSO_TOLERANCE = 1.02;

function boundsOf(positions: ArrayLike<number>) {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

function percentile(values: number[], fraction: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * fraction)));
  return sorted[index];
}

function rotateY(x: number, y: number, z: number, yaw: number): Vec3 {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return { x: x * cos + z * sin, y, z: -x * sin + z * cos };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

/** Rodrigues rotation of `v` around a unit `axis`. */
function rotateAroundAxis(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dot = v.x * axis.x + v.y * axis.y + v.z * axis.z;
  const cx = axis.y * v.z - axis.z * v.y;
  const cy = axis.z * v.x - axis.x * v.z;
  const cz = axis.x * v.y - axis.y * v.x;
  return {
    x: v.x * cos + cx * sin + axis.x * dot * (1 - cos),
    y: v.y * cos + cy * sin + axis.y * dot * (1 - cos),
    z: v.z * cos + cz * sin + axis.z * dot * (1 - cos),
  };
}

/**
 * Yaw that turns the authored model so its arms run along X and its front faces
 * +Z. The arm axis is the longer horizontal extent; the front is the side whose
 * neck opening dips lower.
 */
export function modelOrientationYaw(mesh: MeshGeometryData): number {
  const bounds = boundsOf(mesh.positions);
  const sizeX = bounds.maxX - bounds.minX;
  const sizeY = bounds.maxY - bounds.minY;
  const sizeZ = bounds.maxZ - bounds.minZ;
  const armAxis = sizeX >= sizeZ ? "x" : "z";
  const armIndex = armAxis === "x" ? 0 : 2;
  const depthIndex = armAxis === "x" ? 2 : 0;
  const armMin = armAxis === "x" ? bounds.minX : bounds.minZ;
  const armMax = armAxis === "x" ? bounds.maxX : bounds.maxZ;
  const armCenter = (armMin + armMax) / 2;
  const armSpan = Math.max(armMax - armMin, 1e-6);
  const neckFloor = bounds.maxY - sizeY * 0.2;
  const lowestNeck: Record<1 | -1, number> = { 1: Infinity, [-1]: Infinity };

  for (let i = 0; i + 2 < mesh.positions.length; i += 3) {
    const point = [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]];
    if (point[1] < neckFloor) continue;
    if (Math.abs(point[armIndex] - armCenter) > armSpan * 0.12) continue;
    const side: 1 | -1 = point[depthIndex] >= 0 ? 1 : -1;
    lowestNeck[side] = Math.min(lowestNeck[side], point[1]);
  }

  const front: 1 | -1 = lowestNeck[-1] < lowestNeck[1] ? -1 : 1;
  if (armAxis === "z") return front === 1 ? -Math.PI / 2 : Math.PI / 2;
  return front === 1 ? 0 : Math.PI;
}

/** Rotate, scale and centre the mesh, and measure the torso width. */
export function canonicalizeModel(mesh: MeshGeometryData, targetSize = 1.35): CanonicalModel {
  const yaw = modelOrientationYaw(mesh);
  const positions: number[] = [];
  const normals: number[] = [];
  for (let i = 0; i + 2 < mesh.positions.length; i += 3) {
    const point = rotateY(mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2], yaw);
    positions.push(point.x, point.y, point.z);
    const normal = rotateY(mesh.normals[i] ?? 0, mesh.normals[i + 1] ?? 0, mesh.normals[i + 2] ?? 0, yaw);
    normals.push(normal.x, normal.y, normal.z);
  }
  const bounds = boundsOf(positions);
  const center = {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    z: (bounds.minZ + bounds.maxZ) / 2,
  };
  const extent = {
    x: bounds.maxX - bounds.minX,
    y: bounds.maxY - bounds.minY,
    z: bounds.maxZ - bounds.minZ,
  };
  const scale = targetSize / Math.max(extent.x, extent.y, extent.z, 1e-6);
  for (let i = 0; i + 2 < positions.length; i += 3) {
    positions[i] = (positions[i] - center.x) * scale;
    positions[i + 1] = (positions[i + 1] - center.y) * scale;
    positions[i + 2] = (positions[i + 2] - center.z) * scale;
  }
  const size = { x: extent.x * scale, y: extent.y * scale, z: extent.z * scale };
  const torsoHalfX = measureTorsoHalfX(positions, size);
  return {
    yaw,
    positions,
    normals,
    indices: Array.from(mesh.indices),
    size,
    center,
    scale,
    torsoHalfX,
  };
}

function measureTorsoHalfX(positions: number[], size: Vec3): number {
  const floor = -size.y / 2 + size.y * 0.3;
  const widths: number[] = [];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    if (positions[i + 1] > floor) continue;
    widths.push(Math.abs(positions[i]));
  }
  return percentile(widths, 0.98) || size.x * 0.28;
}

type ProjectionAccumulator = { xs: number[]; ys: number[] };

function addTriangle(
  accumulator: ProjectionAccumulator,
  positions: number[],
  triangle: [number, number, number],
  horizontal: (x: number, z: number) => number,
) {
  for (const index of triangle) {
    const offset = index * 3;
    accumulator.xs.push(horizontal(positions[offset], positions[offset + 2]));
    accumulator.ys.push(positions[offset + 1]);
  }
}

function accumulatorBounds(accumulator: ProjectionAccumulator) {
  return {
    minX: percentile(accumulator.xs, 0.01),
    maxX: percentile(accumulator.xs, 0.99),
    minY: percentile(accumulator.ys, 0.01),
    maxY: percentile(accumulator.ys, 0.99),
  };
}

/**
 * Split the canonical mesh into the four cutting-panel surfaces. The torso is
 * everything inside the measured torso half-width; the sleeves are the rest.
 */
export function buildGlbPanelRegions(model: CanonicalModel): GlbPanelRegions {
  const { positions, normals, indices, torsoHalfX } = model;
  const torsoLimit = torsoHalfX * TORSO_TOLERANCE;
  const front: ProjectionAccumulator = { xs: [], ys: [] };
  const back: ProjectionAccumulator = { xs: [], ys: [] };
  const left: ProjectionAccumulator = { xs: [], ys: [] };
  const right: ProjectionAccumulator = { xs: [], ys: [] };

  for (let i = 0; i + 2 < indices.length; i += 3) {
    const triangle: [number, number, number] = [indices[i], indices[i + 1], indices[i + 2]];
    let cx = 0;
    let nz = 0;
    for (const index of triangle) {
      const offset = index * 3;
      cx += positions[offset] / 3;
      nz += (normals[offset + 2] ?? 0) / 3;
    }
    if (Math.abs(cx) <= torsoLimit) {
      if (nz > 0.25) addTriangle(front, positions, triangle, (x) => x);
      else if (nz < -0.25) addTriangle(back, positions, triangle, (x) => -x);
    } else if (cx > 0 && nz > 0.25) {
      addTriangle(left, positions, triangle, (x) => x);
    } else if (cx < 0 && nz > 0.25) {
      addTriangle(right, positions, triangle, (x) => x);
    }
  }

  const frontBounds = accumulatorBounds(front);
  const backBounds = accumulatorBounds(back);
  const leftBounds = accumulatorBounds(left);
  const rightBounds = accumulatorBounds(right);
  // The torso piece starts at the shoulder seam, not at the collar top: use the
  // sleeve cap's top as the torso's top edge so artwork does not drift upward.
  const hasLeft = left.xs.length > 0;
  const hasRight = right.xs.length > 0;
  const sleeveTop = Math.max(
    hasLeft ? leftBounds.maxY : -Infinity,
    hasRight ? rightBounds.maxY : -Infinity,
  );
  const torsoTop = Number.isFinite(sleeveTop) ? sleeveTop : frontBounds.maxY;

  return {
    "front-body": {
      horizontalAxis: "x",
      horizontal: { from: frontBounds.minX, to: frontBounds.maxX },
      vertical: { top: torsoTop, bottom: frontBounds.minY },
      normal: 1,
      depth: TORSO_DEPTH,
    },
    "back-body": {
      horizontalAxis: "-x",
      horizontal: { from: backBounds.minX, to: backBounds.maxX },
      vertical: { top: torsoTop, bottom: backBounds.minY },
      normal: -1,
      depth: TORSO_DEPTH,
    },
    "left-sleeve": {
      horizontalAxis: "x",
      horizontal: { from: leftBounds.maxX, to: leftBounds.minX },
      vertical: { top: leftBounds.maxY, bottom: leftBounds.minY },
      normal: 1,
      depth: SLEEVE_DEPTH,
    },
    "right-sleeve": {
      horizontalAxis: "x",
      horizontal: { from: rightBounds.minX, to: rightBounds.maxX },
      vertical: { top: rightBounds.maxY, bottom: rightBounds.minY },
      normal: 1,
      depth: SLEEVE_DEPTH,
    },
  };
}

/**
 * Project a placement frame measured in the 3000 x 3500 SVG mockup space onto
 * its garment region. The centre is in garment coordinates; the caller finds z
 * with a ray cast along `normal`.
 */
export function projectSvgPlacementToGlb(
  frame: PanelPlacementFrame,
  panelBounds: Bounds2,
  region: GlbPanelRegion,
  modelDepth: number,
): GlbPlacementProjection {
  const u = (frame.center.x - panelBounds.x) / Math.max(panelBounds.width, 1e-6);
  const v = (frame.center.y - panelBounds.y) / Math.max(panelBounds.height, 1e-6);
  const horizontal = region.horizontal.from + u * (region.horizontal.to - region.horizontal.from);
  const x = region.horizontalAxis === "-x" ? -horizontal : horizontal;
  const y = region.vertical.top + v * (region.vertical.bottom - region.vertical.top);
  const horizontalDirection = Math.sign(region.horizontal.to - region.horizontal.from) || 1;
  const localDirection = region.horizontalAxis === "-x" ? -horizontalDirection : horizontalDirection;

  // SVG rotation is clockwise on screen; a positive rotation is negative about
  // the outward surface normal (right-hand rule).
  const spin = -(frame.rotation * Math.PI) / 180;
  const outside: Vec3 = { x: 0, y: 0, z: region.normal };
  const basisX = normalize(rotateAroundAxis({ x: localDirection, y: 0, z: 0 }, outside, spin));
  const basisY = normalize(rotateAroundAxis({ x: 0, y: 1, z: 0 }, outside, spin));
  const basisZ = normalize(cross(basisX, basisY));

  return {
    x,
    y,
    width: Math.max(
      Math.abs(region.horizontal.to - region.horizontal.from) *
        (frame.width / Math.max(panelBounds.width, 1e-6)),
      1e-4,
    ),
    height: Math.max(
      Math.abs(region.vertical.bottom - region.vertical.top) *
        (frame.height / Math.max(panelBounds.height, 1e-6)),
      1e-4,
    ),
    depth: Math.max(modelDepth * region.depth, 1e-4),
    basis: { x: basisX, y: basisY, z: basisZ },
    normal: region.normal,
  };
}

/** Crop the serialized artwork to the placement bounds before it becomes a decal texture. */
export function artworkTextureDocument(artworkSvg: string, bounds: Bounds2, maxPixels = 1024): string {
  const scale = maxPixels / Math.max(bounds.width, bounds.height, 1e-6);
  const width = Math.max(1, Math.round(bounds.width * scale));
  const height = Math.max(1, Math.round(bounds.height * scale));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}">${artworkSvg}</svg>`;
}
