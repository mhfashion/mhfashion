import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import type { MockupPanelBounds, MockupPanelId } from "./editor-mockups";
import type { MockupPlacementFrame } from "./mockup-transform";

/**
 * Builds the T-shirt as a real garment from the SVG mockup's own panel paths. The body is lofted
 * from the front-body silhouette, the sleeves are tubes built from the flat sleeve patterns, and
 * the neck opening follows the front/back necklines. Wrinkles are optional; the shape is the SVG.
 */

type Point2 = { x: number; y: number };

export type SvgGarmentBodySlice = {
  /** Model-space Y (up is positive). */
  y: number;
  halfWidth: number;
  halfDepth: number;
  centerX: number;
};

export type SvgGarmentBody = {
  profile: SvgGarmentBodySlice[];
  side: THREE.BufferGeometry;
  bottomCap: THREE.BufferGeometry;
  shoulderBand: THREE.BufferGeometry;
  collar: THREE.BufferGeometry;
  neckRing: THREE.Vector3[];
  topY: number;
  topHalfWidth: number;
  topHalfDepth: number;
  neckFrontY: number;
  neckBackY: number;
};

export type SvgGarmentSleeveSlice = {
  /** Distance along the arm from the cap, in model units. */
  s: number;
  radius: number;
  /** The flat pattern's own y (SVG units), used to map artwork. */
  svgY: number;
  centerX: number;
  width: number;
};

export type SvgGarmentSleeve = {
  side: "left" | "right";
  profile: SvgGarmentSleeveSlice[];
  geometry: THREE.BufferGeometry;
  cap: THREE.BufferGeometry;
  cuff: THREE.BufferGeometry;
  length: number;
  /** -1 for the left sleeve (the arm points to -X), +1 for the right. */
  dir: 1 | -1;
};

export type SvgGarmentAssembly = {
  scale: number;
  body: SvgGarmentBody;
  sleeves: SvgGarmentSleeve[];
  /** The body paths' own bounds (SVG units), used to map artwork onto the torso. */
  panelBounds: Record<"front-body" | "back-body", MockupPanelBounds>;
};

export type SvgGarmentPlacement = {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  width: number;
  height: number;
};

/** The authored T-shirt target height in model units; the camera fits the result. */
export const SVG_GARMENT_TARGET_HEIGHT = 1.2;

const BODY_SEGMENTS = 96;
const BODY_SLICES = 56;
const SLEEVE_SEGMENTS = 48;
const SLEEVE_SLICES = 40;
const DEPTH_RATIO = 0.32;
const SECTION_POWER = 2.0;
const CAP_COMPRESSION = 0.4;
const SURFACE_GAP = 0.004;
const COLLAR_RADIUS = 0.022;

export function panelPolygon(path: string, divisions = 96): Point2[] {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><path d="${path}"/></svg>`;
  const data = new SVGLoader().parse(svg);
  const shape = data.paths[0]?.toShapes()[0];
  if (!shape) return [];
  return shape.getPoints(divisions).map((point) => ({ x: point.x, y: point.y }));
}

function intervalAtY(points: Point2[], y: number): { minX: number; maxX: number } | null {
  let minX = Infinity;
  let maxX = -Infinity;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    if ((a.y <= y && b.y >= y) || (b.y <= y && a.y >= y)) {
      const delta = b.y - a.y;
      const t = Math.abs(delta) < 1e-6 ? 0 : (y - a.y) / delta;
      const x = a.x + (b.x - a.x) * t;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
  }
  return Number.isFinite(minX) ? { minX, maxX } : null;
}

function spansAtY(points: Point2[], y: number): Array<[number, number]> {
  const crossings: number[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    if ((a.y <= y && b.y >= y) || (b.y <= y && a.y >= y)) {
      const delta = b.y - a.y;
      const t = Math.abs(delta) < 1e-6 ? 0 : (y - a.y) / delta;
      crossings.push(a.x + (b.x - a.x) * t);
    }
  }
  crossings.sort((a, b) => a - b);
  const spans: Array<[number, number]> = [];
  for (let index = 0; index + 1 < crossings.length; index += 2) {
    spans.push([crossings[index], crossings[index + 1]]);
  }
  return spans;
}

function boundsOf(points: Point2[]): MockupPanelBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function superPoint(theta: number, rx: number, rz: number): { x: number; z: number } {
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const exponent = 2 / SECTION_POWER;
  return {
    x: Math.sign(cos) * Math.pow(Math.abs(cos), exponent) * rx,
    z: Math.sign(sin) * Math.pow(Math.abs(sin), exponent) * rz,
  };
}

function foldScale(y: number, theta: number): number {
  return 1
    + 0.011 * Math.sin(y * 8.5 + theta * 3.1)
    + 0.007 * Math.sin(y * 15.0 - theta * 2.0 + 1.7)
    + 0.004 * Math.cos(theta * 7.0 + y * 3.0);
}

function ring(slice: SvgGarmentBodySlice, segments = BODY_SEGMENTS): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  for (let segment = 0; segment < segments; segment += 1) {
    const theta = (segment / segments) * Math.PI * 2;
    const fold = foldScale(slice.y, theta);
    const point = superPoint(theta, slice.halfWidth * fold, slice.halfDepth * fold);
    points.push(new THREE.Vector3(slice.centerX + point.x, slice.y, point.z));
  }
  return points;
}

function stitch(rings: THREE.Vector3[][]): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const segments = rings[0]?.length ?? 0;
  rings.forEach((points, row) => {
    points.forEach((point, segment) => {
      positions.push(point.x, point.y, point.z);
      uvs.push(segment / segments, row / Math.max(rings.length - 1, 1));
    });
  });
  for (let row = 0; row < rings.length - 1; row += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const a = row * segments + segment;
      const b = row * segments + ((segment + 1) % segments);
      const c = (row + 1) * segments + segment;
      const d = (row + 1) * segments + ((segment + 1) % segments);
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function fan(slice: SvgGarmentBodySlice, segments = BODY_SEGMENTS): THREE.BufferGeometry {
  const positions: number[] = [slice.centerX, slice.y, 0];
  const indices: number[] = [];
  for (let segment = 0; segment < segments; segment += 1) {
    const theta = (segment / segments) * Math.PI * 2;
    const point = superPoint(theta, slice.halfWidth, slice.halfDepth);
    positions.push(slice.centerX + point.x, slice.y, point.z);
  }
  for (let segment = 0; segment < segments; segment += 1) {
    indices.push(0, 1 + segment, 1 + ((segment + 1) % segments));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function shoulderLine(points: Point2[], bounds: MockupPanelBounds): number {
  const searchEnd = bounds.y + bounds.height * 0.18;
  let shoulderY = bounds.y;
  let shoulderWidth = 0;
  for (let index = 0; index <= 200; index += 1) {
    const y = bounds.y + ((searchEnd - bounds.y) * index) / 200;
    const interval = intervalAtY(points, y);
    if (interval && interval.maxX - interval.minX > shoulderWidth) {
      shoulderWidth = interval.maxX - interval.minX;
      shoulderY = y;
    }
  }
  return shoulderY;
}

function frontScoopLine(points: Point2[], bounds: MockupPanelBounds, shoulderY: number): number {
  const end = bounds.y + bounds.height;
  for (let index = 0; index <= 400; index += 1) {
    const y = shoulderY + ((end - shoulderY) * index) / 400;
    if (spansAtY(points, y).length === 1) return y;
  }
  return shoulderY;
}

export function bodyProfile(
  points: Point2[],
  bounds: MockupPanelBounds,
  scale: number,
  slices = BODY_SLICES,
): SvgGarmentBodySlice[] {
  const shoulderY = shoulderLine(points, bounds);
  const bottom = bounds.y + bounds.height;
  const centreX = bounds.x + bounds.width / 2;
  const centreY = bounds.y + bounds.height / 2;
  const result: SvgGarmentBodySlice[] = [];
  for (let index = 0; index <= slices; index += 1) {
    const svgY = shoulderY + ((bottom - shoulderY) * index) / slices;
    const interval = intervalAtY(points, svgY);
    if (!interval) continue;
    const t = (svgY - shoulderY) / Math.max(bottom - shoulderY, 1e-6);
    // The pattern carries seam allowance; a worn shirt narrows slightly into the hem.
    const worn = 1.0 * (1 - 0.03 * t);
    const halfWidth = ((interval.maxX - interval.minX) / 2) * scale * worn;
    if (halfWidth < 1e-4) continue;
    result.push({
      y: (centreY - svgY) * scale,
      halfWidth,
      halfDepth: halfWidth * DEPTH_RATIO,
      centerX: ((interval.minX + interval.maxX) / 2 - centreX) * scale,
    });
  }
  return result;
}

export function buildBody(
  profile: SvgGarmentBodySlice[],
  frontPoints: Point2[],
  backPoints: Point2[],
  frontBounds: MockupPanelBounds,
  backBounds: MockupPanelBounds,
  scale: number,
): SvgGarmentBody {
  const top = profile[0];
  const bottom = profile[profile.length - 1];
  const side = stitch(profile.map((slice) => ring(slice)));
  const bottomCap = fan(bottom);

  const centreY = frontBounds.y + frontBounds.height / 2;
  const frontScoopY = frontScoopLine(frontPoints, frontBounds, shoulderLine(frontPoints, frontBounds));
  const neckSpans = spansAtY(frontPoints, frontBounds.y + 1e-3);
  const measuredNeck = neckSpans.length >= 2
    ? neckSpans[neckSpans.length - 1][1] - neckSpans[0][0]
    : 0;
  const neckWidth = Math.max(measuredNeck, frontBounds.width * 0.34);
  const neckHalfWidth = (neckWidth / 2) * scale;
  const neckHalfDepth = neckHalfWidth * 0.62;
  const neckFrontY = (centreY - frontScoopY) * scale;
  const neckBackY = (centreY - backBounds.y) * scale;
  // The shoulder seam slopes up from the shoulder tip to the neck base, so the band is not a shelf.
  const neckSideY = neckBackY;

  const neckRing: THREE.Vector3[] = [];
  for (let segment = 0; segment < BODY_SEGMENTS; segment += 1) {
    const theta = (segment / BODY_SEGMENTS) * Math.PI * 2;
    const sin = Math.sin(theta);
    const y = sin >= 0
      ? neckSideY + (neckFrontY - neckSideY) * sin
      : neckSideY + (neckBackY - neckSideY) * (-sin);
    neckRing.push(new THREE.Vector3(neckHalfWidth * Math.cos(theta), y, neckHalfDepth * sin));
  }

  const shoulderPositions: number[] = [];
  const shoulderIndices: number[] = [];
  const topRing = ring(top);
  for (let segment = 0; segment < BODY_SEGMENTS; segment += 1) {
    const outer = topRing[segment];
    const inner = neckRing[segment];
    shoulderPositions.push(outer.x, outer.y, outer.z, inner.x, inner.y, inner.z);
  }
  for (let segment = 0; segment < BODY_SEGMENTS; segment += 1) {
    const a = segment * 2;
    const b = ((segment + 1) % BODY_SEGMENTS) * 2;
    shoulderIndices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const shoulderBand = new THREE.BufferGeometry();
  shoulderBand.setAttribute("position", new THREE.Float32BufferAttribute(shoulderPositions, 3));
  shoulderBand.setIndex(shoulderIndices);
  shoulderBand.computeVertexNormals();

  const collar = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(neckRing, true, "centripetal"),
    72,
    COLLAR_RADIUS,
    8,
    true,
  );

  return {
    profile,
    side,
    bottomCap,
    shoulderBand,
    collar,
    neckRing,
    topY: top.y,
    topHalfWidth: top.halfWidth,
    topHalfDepth: top.halfDepth,
    neckFrontY,
    neckBackY,
  };
}

export function sleeveProfile(
  points: Point2[],
  bounds: MockupPanelBounds,
  scale: number,
  slices = SLEEVE_SLICES,
): { slices: SvgGarmentSleeveSlice[]; startY: number } {
  const topY = bounds.y;
  const bottomY = bounds.y + bounds.height;
  let capBaseY = topY;
  let capWidth = 0;
  for (let index = 0; index <= 160; index += 1) {
    const y = topY + ((bottomY - topY) * index) / 160;
    const interval = intervalAtY(points, y);
    if (interval && interval.maxX - interval.minX > capWidth) {
      capWidth = interval.maxX - interval.minX;
      capBaseY = y;
    }
  }
  const startY = topY + (capBaseY - topY) * 0.08;
  const result: SvgGarmentSleeveSlice[] = [];
  for (let index = 0; index <= slices; index += 1) {
    const svgY = startY + ((bottomY - startY) * index) / slices;
    const interval = intervalAtY(points, svgY);
    if (!interval) continue;
    const width = interval.maxX - interval.minX;
    const radius = (width / (Math.PI * 2)) * scale * 1.5;
    if (radius < 1e-4) continue;
    const raw = (svgY - startY) * scale;
    // The cap is compressed along the arm so it tucks inside the shoulder instead of forming a pad.
    const s = svgY < capBaseY
      ? raw * CAP_COMPRESSION
      : (capBaseY - startY) * scale * CAP_COMPRESSION + (svgY - capBaseY) * scale;
    result.push({
      s,
      radius,
      svgY,
      centerX: (interval.minX + interval.maxX) / 2,
      width,
    });
  }
  return { slices: result, startY };
}

export function buildSleeve(
  profile: SvgGarmentSleeveSlice[],
  side: "left" | "right",
): SvgGarmentSleeve {
  const dir: 1 | -1 = side === "left" ? -1 : 1;
  const rings = profile.map((slice) => {
    const points: THREE.Vector3[] = [];
    for (let segment = 0; segment < SLEEVE_SEGMENTS; segment += 1) {
      const phi = (segment / SLEEVE_SEGMENTS) * Math.PI * 2;
      const fold = 1 + 0.02 * Math.sin(slice.s * 22 + phi * 3) + 0.012 * Math.cos(phi * 5 - slice.s * 9);
      points.push(new THREE.Vector3(
        dir * slice.s,
        slice.radius * fold * Math.cos(phi),
        slice.radius * fold * Math.sin(phi),
      ));
    }
    return points;
  });
  const geometry = stitch(rings);
  const first = profile[0];
  const last = profile[profile.length - 1];

  const capPositions: number[] = [0, 0, 0];
  const capIndices: number[] = [];
  for (let segment = 0; segment < 40; segment += 1) {
    const phi = (segment / 40) * Math.PI * 2;
    capPositions.push(0, first.radius * Math.cos(phi), first.radius * Math.sin(phi));
  }
  for (let segment = 0; segment < 40; segment += 1) {
    capIndices.push(0, 1 + segment, 1 + ((segment + 1) % 40));
  }
  const cap = new THREE.BufferGeometry();
  cap.setAttribute("position", new THREE.Float32BufferAttribute(capPositions, 3));
  cap.setIndex(capIndices);
  cap.computeVertexNormals();

  const cuffPoints: THREE.Vector3[] = [];
  for (let segment = 0; segment < 40; segment += 1) {
    const phi = (segment / 40) * Math.PI * 2;
    cuffPoints.push(new THREE.Vector3(
      dir * last.s,
      last.radius * Math.cos(phi),
      last.radius * Math.sin(phi),
    ));
  }
  const cuff = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(cuffPoints, true, "centripetal"),
    48,
    0.011,
    8,
    true,
  );

  return { side, profile, geometry, cap, cuff, length: last.s, dir };
}

export function buildSvgGarment(
  panels: Partial<Record<MockupPanelId, { path: string; bounds: MockupPanelBounds }>>,
  targetHeight = SVG_GARMENT_TARGET_HEIGHT,
): SvgGarmentAssembly | null {
  const frontPanel = panels["front-body"];
  const backPanel = panels["back-body"];
  const leftPanel = panels["left-sleeve"];
  const rightPanel = panels["right-sleeve"];
  if (!frontPanel || !backPanel || !leftPanel || !rightPanel) return null;

  const frontPoints = panelPolygon(frontPanel.path);
  const backPoints = panelPolygon(backPanel.path);
  const leftPoints = panelPolygon(leftPanel.path);
  const rightPoints = panelPolygon(rightPanel.path);
  if (!frontPoints.length || !backPoints.length || !leftPoints.length || !rightPoints.length) return null;

  const frontBounds = boundsOf(frontPoints);
  const backBounds = boundsOf(backPoints);
  const scale = targetHeight / Math.max(frontBounds.height, 1);
  const profile = bodyProfile(frontPoints, frontBounds, scale);
  if (profile.length < 2) return null;
  const body = buildBody(profile, frontPoints, backPoints, frontBounds, backBounds, scale);

  const left = sleeveProfile(leftPoints, leftPanel.bounds, scale);
  const right = sleeveProfile(rightPoints, rightPanel.bounds, scale);
  if (left.slices.length < 2 || right.slices.length < 2) return null;

  return {
    scale,
    body,
    sleeves: [
      buildSleeve(left.slices, "left"),
      buildSleeve(right.slices, "right"),
    ],
    panelBounds: { "front-body": frontBounds, "back-body": backBounds },
  };
}

export function bodyPlacement(
  frame: MockupPlacementFrame,
  panelBounds: MockupPanelBounds,
  body: SvgGarmentBody,
  side: "front" | "back",
  scale: number,
): SvgGarmentPlacement {
  const centreX = panelBounds.x + panelBounds.width / 2;
  const centreY = panelBounds.y + panelBounds.height / 2;
  const x = (frame.center.x - centreX) * scale;
  const y = (centreY - frame.center.y) * scale;
  let slice = body.profile[0];
  let bestDistance = Infinity;
  for (const candidate of body.profile) {
    const distance = Math.abs(candidate.y - y);
    if (distance < bestDistance) {
      slice = candidate;
      bestDistance = distance;
    }
  }
  const u = THREE.MathUtils.clamp((x - slice.centerX) / Math.max(slice.halfWidth, 1e-4), -0.96, 0.96);
  const sign = side === "front" ? 1 : -1;
  const z = sign * slice.halfDepth
    * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), SECTION_POWER)), 1 / SECTION_POWER);
  const dx = Math.sign(u) * Math.pow(Math.abs(u), SECTION_POWER - 1) / Math.max(slice.halfWidth, 1e-4);
  const dz = sign * Math.pow(Math.max(Math.abs(z) / Math.max(slice.halfDepth, 1e-4), 1e-6), SECTION_POWER - 1)
    / Math.max(slice.halfDepth, 1e-4);
  const normal = new THREE.Vector3(dx, 0, dz).normalize();
  const position = new THREE.Vector3(x, y, z).addScaledVector(normal, SURFACE_GAP);
  const quaternion = new THREE.Quaternion()
    .setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(-frame.rotation)));
  return {
    position,
    quaternion,
    width: Math.max(frame.width * scale, 1e-4),
    height: Math.max(frame.height * scale, 1e-4),
  };
}

export function sleevePlacement(
  frame: MockupPlacementFrame,
  sleeve: SvgGarmentSleeve,
  scale: number,
): SvgGarmentPlacement {
  let slice = sleeve.profile[0];
  let bestDistance = Infinity;
  for (const candidate of sleeve.profile) {
    const distance = Math.abs(candidate.svgY - frame.center.y);
    if (distance < bestDistance) {
      slice = candidate;
      bestDistance = distance;
    }
  }
  const u = THREE.MathUtils.clamp((frame.center.x - slice.centerX) / Math.max(slice.width, 1e-4), -0.5, 0.5);
  const phi = u * Math.PI * 2;
  const normal = new THREE.Vector3(0, Math.sin(phi), Math.cos(phi)).normalize();
  const position = new THREE.Vector3(
    sleeve.dir * slice.s,
    slice.radius * Math.sin(phi),
    slice.radius * Math.cos(phi),
  ).addScaledVector(normal, SURFACE_GAP);
  const quaternion = new THREE.Quaternion()
    .setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(-frame.rotation)));
  return {
    position,
    quaternion,
    width: Math.max(frame.width * scale, 1e-4),
    height: Math.max(frame.height * scale, 1e-4),
  };
}
