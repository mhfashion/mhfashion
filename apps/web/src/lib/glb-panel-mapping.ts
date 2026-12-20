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
  /** Sleeves are tubes: their vertical axis wraps around the arm instead of running up the torso. */
  sleeve?: GlbSleeveProfile;
};

export type SleeveProfileSample = {
  /** Signed garment x at the sample. */
  x: number;
  /** Tube centre in the YZ plane. */
  centerY: number;
  centerZ: number;
  /** Tube radius. */
  radius: number;
};

export type GlbSleeveProfile = {
  /** Samples sorted by signed x, so the placement's x can be interpolated directly. */
  samples: SleeveProfileSample[];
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
  /** Exact surface point for a sleeve tube; the torso still finds z with a ray cast. */
  surface?: Vec3;
  /** Outward normal at `surface`; absent for the torso. */
  normalVector?: Vec3;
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

export type PrintMeshSelection = { geometry: MeshGeometryData; panel: GlbPanelId };

/**
 * A purpose-built GLB names the surface that prints (`Print_Back`), and that name is a better
 * orientation cue than a garment silhouette: the neckline heuristic reads a phone case as a shirt
 * and happens to return 0 because both sides tie.
 *
 * The model is turned so the named plane's outward normal lands on +Z (a front print faces the
 * viewer) or -Z (a back print faces away), with the plane's long axis upright. Four quarter turns
 * are scored rather than solved, so a plane authored on any axis lands the same way.
 */
export function printMeshOrientation({ geometry, panel }: PrintMeshSelection): number {
  const bounds = boundsOf(geometry.positions);
  const size = {
    x: bounds.maxX - bounds.minX,
    y: bounds.maxY - bounds.minY,
    z: bounds.maxZ - bounds.minZ,
  };
  const axes: { axis: Vec3; size: number }[] = [
    { axis: { x: 1, y: 0, z: 0 }, size: size.x },
    { axis: { x: 0, y: 1, z: 0 }, size: size.y },
    { axis: { x: 0, y: 0, z: 1 }, size: size.z },
  ];
  const longAxis = axes.reduce((left, right) => (right.size > left.size ? right : left)).axis;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let at = 0; at + 2 < geometry.normals.length; at += 3) {
    nx += geometry.normals[at];
    ny += geometry.normals[at + 1];
    nz += geometry.normals[at + 2];
  }
  const length = Math.hypot(nx, ny, nz);
  // A plane whose normals cancel (a closed slab) falls back to its thinnest axis.
  const normal = length > 1e-6
    ? { x: nx / length, y: ny / length, z: nz / length }
    : axes.reduce((left, right) => (right.size < left.size ? right : left)).axis;
  const want = panel === "back-body" ? -1 : 1;
  let best = { score: -Infinity, yaw: 0 };
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const turned = rotateY(normal.x, normal.y, normal.z, yaw);
    const up = rotateY(longAxis.x, longAxis.y, longAxis.z, yaw);
    // The plane must look along ±Z and stand upright; a tie is broken by the smaller yaw.
    const score = turned.z * want + Math.abs(up.y) - (Math.abs(turned.x) + Math.abs(turned.y)) - Math.abs(yaw) * 1e-6;
    if (score > best.score) best = { score, yaw };
  }
  return best.yaw;
}

/** Rotate, scale and centre the mesh, and measure the torso width. */
export function canonicalizeModel(mesh: MeshGeometryData, targetSize = 1.35, printMesh?: PrintMeshSelection | null): CanonicalModel {
  // A named print plane decides the facing; the neckline heuristic is for a garment without one.
  const yaw = printMesh ? printMeshOrientation(printMesh) : modelOrientationYaw(mesh);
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

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * A sleeve is a tapered tube: the flat panel's vertical axis wraps around the
 * arm, so a plain world-y projection puts artwork above the sleeve surface.
 * Sample the tube's centre and radius along the arm so the decal can follow it.
 */
function buildSleeveProfile(
  vertices: Vec3[],
  inner: number,
  outer: number,
): GlbSleeveProfile | undefined {
  const sign = Math.sign(inner) || 1;
  const absInner = Math.min(Math.abs(inner), Math.abs(outer));
  const absOuter = Math.max(Math.abs(inner), Math.abs(outer));
  const span = absOuter - absInner;
  if (span <= 1e-4 || vertices.length < 12) return undefined;
  const samples: SleeveProfileSample[] = [];
  const binCount = 8;
  for (let bin = 0; bin < binCount; bin += 1) {
    const start = absInner + span * (bin / binCount);
    const end = absInner + span * ((bin + 1) / binCount);
    const points = vertices.filter((vertex) => {
      const distance = Math.abs(vertex.x);
      return distance >= start && distance < end;
    });
    if (points.length < 3) continue;
    const centerY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
    const centerZ = points.reduce((sum, point) => sum + point.z, 0) / points.length;
    const radius = median(
      points.map((point) => Math.hypot(point.y - centerY, point.z - centerZ)),
    );
    if (radius > span * 0.9) continue;
    samples.push({ x: sign * ((start + end) / 2), centerY, centerZ, radius });
  }
  if (samples.length < 2) return undefined;
  const smoothed = samples.map((sample, index) => {
    const window = samples.slice(Math.max(0, index - 1), Math.min(samples.length, index + 2));
    return {
      ...sample,
      radius: window.reduce((sum, item) => sum + item.radius, 0) / window.length,
    };
  });
  return { samples: smoothed.sort((a, b) => a.x - b.x) };
}

function sampleSleeveProfile(profile: GlbSleeveProfile, x: number): SleeveProfileSample {
  const samples = profile.samples;
  if (x <= samples[0].x) return samples[0];
  const last = samples[samples.length - 1];
  if (x >= last.x) return last;
  for (let index = 1; index < samples.length; index += 1) {
    const before = samples[index - 1];
    const after = samples[index];
    if (x <= after.x) {
      const t = (x - before.x) / Math.max(after.x - before.x, 1e-6);
      return {
        x,
        centerY: before.centerY + t * (after.centerY - before.centerY),
        centerZ: before.centerZ + t * (after.centerZ - before.centerZ),
        radius: before.radius + t * (after.radius - before.radius),
      };
    }
  }
  return last;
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
  const leftSleeveVertices: Vec3[] = [];
  const rightSleeveVertices: Vec3[] = [];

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
    } else {
      const target = cx > 0 ? leftSleeveVertices : rightSleeveVertices;
      for (const index of triangle) {
        const offset = index * 3;
        target.push({
          x: positions[offset],
          y: positions[offset + 1],
          z: positions[offset + 2],
        });
      }
      if (cx > 0 && nz > 0.25) addTriangle(left, positions, triangle, (x) => x);
      else if (cx < 0 && nz > 0.25) addTriangle(right, positions, triangle, (x) => x);
    }
  }

  const frontBounds = accumulatorBounds(front);
  const backBounds = accumulatorBounds(back);
  const leftBounds = accumulatorBounds(left);
  const rightBounds = accumulatorBounds(right);
  const leftSleeve = buildSleeveProfile(
    leftSleeveVertices,
    leftBounds.minX,
    leftBounds.maxX,
  );
  const rightSleeve = buildSleeveProfile(
    rightSleeveVertices,
    rightBounds.minX,
    rightBounds.maxX,
  );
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
      // The SVG's left sleeve patch sits on the viewer's left when the shirt is
      // seen from the front, i.e. it is the garment's -X sleeve. Pairing the
      // left patch with the right mesh side also keeps its upright texture on a
      // right-handed basis; pairing it with +X mirrored the artwork.
      horizontalAxis: "x",
      horizontal: { from: rightBounds.minX, to: rightBounds.maxX },
      vertical: { top: rightBounds.maxY, bottom: rightBounds.minY },
      normal: 1,
      depth: SLEEVE_DEPTH,
      sleeve: rightSleeve,
    },
    "right-sleeve": {
      horizontalAxis: "x",
      horizontal: { from: leftBounds.minX, to: leftBounds.maxX },
      vertical: { top: leftBounds.maxY, bottom: leftBounds.minY },
      normal: 1,
      depth: SLEEVE_DEPTH,
      sleeve: leftSleeve,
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
  const horizontalDirection = Math.sign(region.horizontal.to - region.horizontal.from) || 1;
  const localDirection = region.horizontalAxis === "-x" ? -horizontalDirection : horizontalDirection;

  // SVG rotation is clockwise on screen; a positive rotation is negative about
  // the outward surface normal (right-hand rule).
  const spin = -(frame.rotation * Math.PI) / 180;

  if (region.sleeve && region.sleeve.samples.length >= 2) {
    const sample = sampleSleeveProfile(region.sleeve, x);
    // The flat sleeve panel's vertical axis wraps around the arm: v = 0 is the
    // sleeve cap (top), v = 1 the underarm seam, so it sweeps the front half.
    const theta = Math.PI / 2 - v * Math.PI;
    const sin = Math.sin(theta);
    const cos = Math.cos(theta);
    const normal: Vec3 = { x: 0, y: sin, z: cos };
    const basisX = normalize(rotateAroundAxis({ x: localDirection, y: 0, z: 0 }, normal, spin));
    const basisY = normalize(cross(normal, basisX));
    const surface = {
      x,
      y: sample.centerY + sample.radius * sin,
      z: sample.centerZ + sample.radius * cos,
    };
    return {
      x,
      y: surface.y,
      width: Math.max(
        Math.abs(region.horizontal.to - region.horizontal.from) *
          (frame.width / Math.max(panelBounds.width, 1e-6)),
        1e-4,
      ),
      height: Math.max(
        sample.radius *
          (frame.height / Math.max(panelBounds.height, 1e-6)) *
          Math.PI,
        1e-4,
      ),
      depth: Math.max(sample.radius * 0.8, 1e-4),
      basis: { x: basisX, y: basisY, z: normal },
      normal: 1,
      surface,
      normalVector: normal,
    };
  }

  const y = region.vertical.top + v * (region.vertical.bottom - region.vertical.top);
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

/**
 * A purpose-built GLB can name its printed surface: a mesh called `Print_Back` (or `Print_Front`,
 * `Print_Left_Sleeve`) is the rectangle the artwork belongs on, and the shop's exporter measures it
 * in the product's own millimetres. The plane is read from the mesh itself, so a new product needs
 * no mapping constants — the model carries its print area.
 */
export type GlbPrintPlane = {
  panel: GlbPanelId;
  /** Plane centre in the canonical model space (the frame the renderer draws in). */
  center: Vec3;
  axisX: Vec3;
  axisY: Vec3;
  normal: Vec3;
  width: number;
  height: number;
};

export type GlbPrintPlaneGeometry = Omit<GlbPrintPlane, "panel">;

/** `Print_Back` → back-body, `Print_Front` → front-body, `Print_Left_Sleeve` → left-sleeve. */
export function printPanelForMeshName(name: string): GlbPanelId | null {
  if (!/print/i.test(name)) return null;
  if (/sleeve|arm/i.test(name)) {
    if (/left/i.test(name)) return "left-sleeve";
    if (/right/i.test(name)) return "right-sleeve";
    return null;
  }
  if (/back/i.test(name)) return "back-body";
  if (/front/i.test(name)) return "front-body";
  return null;
}

/**
 * The rectangle a named print mesh covers, in the canonical model frame: the thinnest axis is the
 * surface normal, and the sign comes from the mesh's own normals so a back print faces the viewer.
 */
export function printPlaneFromGeometry(
  geometry: MeshGeometryData,
  canonical: CanonicalModel,
): GlbPrintPlaneGeometry | null {
  const { yaw, center, scale } = canonical;
  const positions: number[] = [];
  for (let i = 0; i + 2 < geometry.positions.length; i += 3) {
    const point = rotateY(geometry.positions[i], geometry.positions[i + 1], geometry.positions[i + 2], yaw);
    positions.push((point.x - center.x) * scale, (point.y - center.y) * scale, (point.z - center.z) * scale);
  }
  if (!positions.length) return null;
  const bounds = boundsOf(positions);
  const size = {
    x: bounds.maxX - bounds.minX,
    y: bounds.maxY - bounds.minY,
    z: bounds.maxZ - bounds.minZ,
  };
  const normalAxis: "x" | "y" | "z" = size.x <= size.y && size.x <= size.z ? "x" : size.y <= size.z ? "y" : "z";
  let facing = 0;
  for (let i = 0; i + 2 < geometry.normals.length; i += 3) {
    const normal = rotateY(geometry.normals[i], geometry.normals[i + 1], geometry.normals[i + 2], yaw);
    facing += normalAxis === "x" ? normal.x : normalAxis === "y" ? normal.y : normal.z;
  }
  const sign = facing >= 0 ? 1 : -1;
  const planeCenter = {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    z: (bounds.minZ + bounds.maxZ) / 2,
  };
  if (normalAxis === "z") {
    return {
      center: planeCenter,
      // A plane that faces -Z is seen from behind, so its right edge is the model's -X.
      axisX: { x: sign, y: 0, z: 0 },
      axisY: { x: 0, y: 1, z: 0 },
      normal: { x: 0, y: 0, z: sign },
      width: Math.max(size.x, 1e-4),
      height: Math.max(size.y, 1e-4),
    };
  }
  if (normalAxis === "y") {
    return {
      center: planeCenter,
      axisX: { x: 1, y: 0, z: 0 },
      axisY: { x: 0, y: 0, z: -sign },
      normal: { x: 0, y: sign, z: 0 },
      width: Math.max(size.x, 1e-4),
      height: Math.max(size.z, 1e-4),
    };
  }
  return {
    center: planeCenter,
    axisX: { x: 0, y: 0, z: -sign },
    axisY: { x: 0, y: 1, z: 0 },
    normal: { x: sign, y: 0, z: 0 },
    width: Math.max(size.z, 1e-4),
    height: Math.max(size.y, 1e-4),
  };
}

export type GlbPrintPlanePlacement = {
  position: Vec3;
  width: number;
  height: number;
  /** Orthonormal decal basis: +X texture right, +Y texture up, +Z the outward normal. */
  basis: { x: Vec3; y: Vec3; z: Vec3 };
};

/** Map a placement's frame inside the print area onto the plane's rectangle. */
export function projectPlacementToPrintPlane(
  frame: PanelPlacementFrame,
  areaBounds: Bounds2,
  plane: GlbPrintPlaneGeometry,
  surfaceGap = 0.001,
): GlbPrintPlanePlacement {
  const u = (frame.center.x - areaBounds.x) / Math.max(areaBounds.width, 1e-6);
  const v = (frame.center.y - areaBounds.y) / Math.max(areaBounds.height, 1e-6);
  // SVG rotation is clockwise on screen; a positive rotation is negative about the outward normal.
  const spin = -(frame.rotation * Math.PI) / 180;
  const basisX = normalize(rotateAroundAxis(plane.axisX, plane.normal, spin));
  const basisY = normalize(rotateAroundAxis(plane.axisY, plane.normal, spin));
  const offsetX = (u - 0.5) * plane.width;
  const offsetY = (0.5 - v) * plane.height;
  const cos = Math.cos(spin);
  const sin = Math.sin(spin);
  const localX = offsetX * cos - offsetY * sin;
  const localY = offsetX * sin + offsetY * cos;
  return {
    position: {
      x: plane.center.x + plane.axisX.x * localX + plane.axisY.x * localY + plane.normal.x * surfaceGap,
      y: plane.center.y + plane.axisX.y * localX + plane.axisY.y * localY + plane.normal.y * surfaceGap,
      z: plane.center.z + plane.axisX.z * localX + plane.axisY.z * localY + plane.normal.z * surfaceGap,
    },
    width: Math.max((frame.width / Math.max(areaBounds.width, 1e-6)) * plane.width, 1e-4),
    height: Math.max((frame.height / Math.max(areaBounds.height, 1e-6)) * plane.height, 1e-4),
    basis: { x: basisX, y: basisY, z: plane.normal },
  };
}

/** Crop the serialized artwork to the placement bounds before it becomes a decal texture. */
export function artworkTextureDocument(artworkSvg: string, bounds: Bounds2, maxPixels = 2048): string {
  // Three pixels per artwork unit keeps text and vector edges crisp at the card's size; the cap
  // keeps a full-canvas placement inside GPU memory. A tiny crop stays small instead of being
  // blown up to the cap, which would waste a texture per placement.
  const scale = Math.min(maxPixels / Math.max(bounds.width, bounds.height, 1e-6), 3);
  const width = Math.max(1, Math.round(bounds.width * scale));
  const height = Math.max(1, Math.round(bounds.height * scale));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}">${artworkSvg}</svg>`;
}

/**
 * The printed surface as an alpha map: the print area's own path, white on black, in the plane's
 * 0..1 space. A print-area mockup's shape is the case — rounded corners and the camera hole — so the
 * artwork has to be cut by it, or the 3D card paints a rectangle where the 2D card shows the case.
 */
export function printAreaAlphaDocument(printArea: { path: string; bounds: Bounds2 }, pixels = 512): string {
  const { x, y, width, height } = printArea.bounds;
  const scaleX = pixels / Math.max(width, 1e-6);
  const scaleY = pixels / Math.max(height, 1e-6);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="0 0 ${pixels} ${pixels}">`
    + `<rect width="${pixels}" height="${pixels}" fill="#000"/>`
    + `<path d="${printArea.path}" fill="#fff" fill-rule="evenodd" transform="scale(${scaleX} ${scaleY}) translate(${-x} ${-y})"/>`
    + `</svg>`;
}

const EXTERNAL_IMAGE_HREF = /<image\b[^>]*?\bhref="(https?:\/\/[^"]+)"/g;

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`;
}

/**
 * A texture is an SVG loaded as an image, and the browser refuses external resources inside one.
 * A photo referenced by URL therefore paints as the broken-image glyph on the 3D decal while the
 * inline SVG mockup shows it. Fetch each external `<image href>` through the same-origin proxy and
 * embed the bytes as a data URL. A photo that cannot be fetched keeps its URL: the decal is then
 * incomplete, but the rest of the artwork and the 2D mockup still paint.
 */
export async function inlineArtworkImages(
  artworkSvg: string,
  fetcher: (url: string) => Promise<Response> = (url) => fetch(url),
): Promise<string> {
  const hrefs = new Set<string>();
  for (const match of artworkSvg.matchAll(EXTERNAL_IMAGE_HREF)) hrefs.add(match[1].replace(/&amp;/g, "&"));
  if (hrefs.size === 0) return artworkSvg;
  const replacements = new Map<string, string>();
  await Promise.all([...hrefs].map(async (href) => {
    try {
      const response = await fetcher(`/api/image-proxy?url=${encodeURIComponent(href)}`);
      if (!response.ok) return;
      const contentType = response.headers.get("content-type") ?? "";
      if (contentType && !contentType.startsWith("image/")) return;
      replacements.set(href, await blobToDataUrl(await response.blob()));
    } catch {
      // Keep the original href; the 2D mockup still has the picture.
    }
  }));
  if (replacements.size === 0) return artworkSvg;
  return artworkSvg.replace(/<image\b[^>]*?\bhref="([^"]+)"/g, (tag, href: string) => {
    const dataUrl = replacements.get(href.replace(/&amp;/g, "&"));
    return dataUrl ? tag.replace(`href="${href}"`, `href="${dataUrl}"`) : tag;
  });
}
