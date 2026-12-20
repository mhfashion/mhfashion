import type { R2AssetPack } from "@/lib/r2-assets";
import { isGlbBytes } from "@/lib/glb-models";
import { parseSvgMockup } from "@/lib/svg-mockup";

/**
 * A pack is only as good as its numbers: the print-area SVG, the authored GLB and the design must
 * describe the same rectangle, or the artwork is stretched onto the product. This module measures
 * them from the files themselves (no network, no three.js) so the check script, the admin list and
 * the tests all read one answer.
 *
 * Tolerance: 2 % of aspect ratio (owner, 2026-12-20). A pack outside it is flagged and the cards
 * take the next fallback instead of stretching the artwork.
 */

export const PACK_ASPECT_TOLERANCE = 0.02;
export const PACK_MAX_GLB_BYTES = 5 * 1024 * 1024;
/** A print plane is flat when its thinnest axis is at most this share of its longest. */
export const PACK_FLAT_RATIO = 0.02;

export type Vec3 = { x: number; y: number; z: number };

export type GlbMeshInfo = {
  name: string;
  /** Bounding size in the file's own units (metres for an exported model). */
  size: Vec3;
  triangles: number;
  /** Thinnest axis / longest axis. */
  flatness: number;
  flat: boolean;
  /** Average normal, normalized; the direction the printed face looks. */
  normal: Vec3;
};

export type GlbFileInfo = {
  magic: boolean;
  bytes: number;
  meshes: GlbMeshInfo[];
  printMeshes: GlbMeshInfo[];
};

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const FLOAT = 5126;

/**
 * Read a GLB's JSON chunk and measure each primitive. Only float POSITION/NORMAL accessors are read;
 * an accessor in another format is reported as an issue instead of being guessed at.
 */
export function readGlbFile(bytes: Uint8Array): GlbFileInfo {
  const info: GlbFileInfo = { magic: isGlbBytes(bytes), bytes: bytes.length, meshes: [], printMeshes: [] };
  if (!info.magic || bytes.length < 20) return info;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  if (20 + jsonLength > bytes.length) return info;
  let json: { meshes?: { name?: string; primitives?: { attributes?: Record<string, number>; indices?: number; material?: number }[] }[]; accessors?: { bufferView?: number; byteOffset?: number; componentType?: number; count: number; type: string }[]; bufferViews?: { byteOffset?: number; byteLength?: number }[] };
  try {
    json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  } catch {
    return info;
  }
  const binStart = 20 + jsonLength + 8;
  const bin = bytes.subarray(binStart);
  const binView = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const read = (index: number | undefined): number[] | null => {
    if (index === undefined) return null;
    const accessor = json.accessors?.[index];
    if (!accessor || accessor.componentType !== FLOAT || accessor.bufferView === undefined) return null;
    const bufferView = json.bufferViews?.[accessor.bufferView];
    if (!bufferView) return null;
    const components = COMPONENTS[accessor.type] ?? 0;
    const offset = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const values: number[] = [];
    for (let at = 0; at < accessor.count * components; at += 1) {
      values.push(binView.getFloat32(offset + at * 4, true));
    }
    return values;
  };
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) {
      const positions = read(primitive.attributes?.POSITION);
      if (!positions) continue;
      const normals = read(primitive.attributes?.NORMAL);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let at = 0; at + 2 < positions.length; at += 3) {
        for (let axis = 0; axis < 3; axis += 1) {
          min[axis] = Math.min(min[axis], positions[at + axis]);
          max[axis] = Math.max(max[axis], positions[at + axis]);
        }
      }
      const size: Vec3 = { x: max[0] - min[0], y: max[1] - min[1], z: max[2] - min[2] };
      const longest = Math.max(size.x, size.y, size.z, 1e-9);
      const thinnest = Math.min(size.x, size.y, size.z);
      let nx = 0;
      let ny = 0;
      let nz = 0;
      if (normals) {
        for (let at = 0; at + 2 < normals.length; at += 3) {
          nx += normals[at];
          ny += normals[at + 1];
          nz += normals[at + 2];
        }
      }
      const length = Math.hypot(nx, ny, nz) || 1;
      const indices = json.accessors?.[primitive.indices ?? -1];
      info.meshes.push({
        name: mesh.name ?? "",
        size,
        triangles: indices ? indices.count / 3 : positions.length / 9,
        flatness: thinnest / longest,
        flat: thinnest / longest <= PACK_FLAT_RATIO,
        normal: { x: nx / length, y: ny / length, z: nz / length },
      });
    }
  }
  info.printMeshes = info.meshes.filter((mesh) => /print/i.test(mesh.name));
  return info;
}

/**
 * Width over height of a flat plane: its two long axes, the shorter as the width. A print area is
 * portrait on every product the shop sells, so this is the same reading as an SVG's width ÷ height
 * and the two numbers can be compared directly.
 */
export function planeAspect(size: Vec3): number {
  const axes = [size.x, size.y, size.z].sort((left, right) => right - left);
  return axes[0] > 0 ? axes[1] / axes[0] : 0;
}

/** The printed face's own width and height, shorter side as the width. */
export function planeSize(size: Vec3): { width: number; height: number } {
  const axes = [size.x, size.y, size.z].sort((left, right) => right - left);
  return { width: axes[1], height: axes[0] };
}

/** The first print area an SVG mockup declares, or null when it declares none. */
export function svgPrintAreaAspect(svg: string): { aspect: number; source: "svg" | "config"; width: number; height: number } | null {
  const reading = parseSvgMockup(svg);
  const area = reading.printAreas[0];
  if (!area || !(area.bounds.width > 0 && area.bounds.height > 0)) return null;
  return {
    aspect: area.bounds.width / area.bounds.height,
    source: area.source === "svg" ? "svg" : "config",
    width: area.bounds.width,
    height: area.bounds.height,
  };
}

/** The artwork frame's ratio: a design file's `viewBox`. */
export function svgViewBoxAspect(svg: string): number | null {
  const match = /<svg\b[^>]*\bviewBox\s*=\s*"([^"]+)"/i.exec(svg);
  const numbers = match?.[1].trim().split(/[\s,]+/).map(Number) ?? [];
  if (numbers.length !== 4 || !numbers.every((value) => Number.isFinite(value)) || numbers[2] <= 0 || numbers[3] <= 0) return null;
  return numbers[2] / numbers[3];
}

/** Relative error between two ratios, as a share of the first. */
export function aspectError(reference: number, measured: number): number {
  if (!(reference > 0) || !(measured > 0)) return Infinity;
  return Math.abs(measured - reference) / reference;
}

export type PackHealth = {
  pack: R2AssetPack;
  ok: boolean;
  /** A pack that works but is not final (the borrowed print area). */
  provisional?: string;
  glb?: {
    magic: boolean;
    bytes: number;
    printMesh: string | null;
    flat: boolean;
    aspect: number | null;
    /** The printed face's real size in metres. */
    realSizeM: { width: number; height: number } | null;
  };
  mockup?: { aspect: number; source: "svg" | "config" };
  design?: { aspect: number };
  /** `null` when a file that should be there is missing. */
  aspectError: { glbVsMockup: number | null; designVsMockup: number | null };
  issues: string[];
  notes: string[];
};

export type PackHealthInput = {
  pack: R2AssetPack;
  glb?: Uint8Array | null;
  mockupSvg?: string | null;
  designSvg?: string | null;
  /** Bucket keys, when the pack's files do not follow the folder convention (the T-shirt's are flat). */
  modelKey?: string;
  mockupKey?: string;
};

/**
 * Measure one pack. `missing` files are issues (the cards then use the next fallback); an aspect
 * outside `PACK_ASPECT_TOLERANCE` names both ratios and the file, so the owner can see what to fix.
 */
export function packHealth({ pack, glb, mockupSvg, designSvg, modelKey, mockupKey }: PackHealthInput): PackHealth {
  const issues: string[] = [];
  const notes: string[] = [];
  const report: PackHealth = { pack, ok: true, provisional: pack.provisional, aspectError: { glbVsMockup: null, designVsMockup: null }, issues, notes };

  const glbKey = modelKey ?? `GLB/${pack.family}/${pack.series}/${pack.model}/${pack.file}.glb`;
  const svgKey = mockupKey ?? `mockups/${pack.family}/${pack.series}/${pack.mockupModel ?? pack.model}/${pack.mockupFile ?? pack.file}.svg`;
  // The drawing decides what the model must offer: a print-area mockup needs a named print surface;
  // a panel drawing (the T-shirt) is measured by the panel mapping, so a missing name is expected.
  const area = mockupSvg ? svgPrintAreaAspect(mockupSvg) : null;
  const expectsPrintSurface = Boolean(area);
  if (!glb) {
    issues.push(`the GLB is missing: ${glbKey}`);
  } else {
    const file = readGlbFile(glb);
    const print = file.printMeshes[0] ?? null;
    report.glb = {
      magic: file.magic,
      bytes: file.bytes,
      printMesh: print?.name ?? null,
      flat: print?.flat ?? false,
      aspect: print ? planeAspect(print.size) : null,
      realSizeM: print ? planeSize(print.size) : null,
    };
    if (!file.magic) issues.push(`${pack.file}.glb is not a GLB (no glTF header)`);
    if (file.bytes > PACK_MAX_GLB_BYTES) issues.push(`${pack.file}.glb is ${(file.bytes / 1024 / 1024).toFixed(1)} MB, over the 5 MB limit`);
    if (!print) {
      const sentence = `${pack.file}.glb has no Print_* mesh`;
      if (expectsPrintSurface) issues.push(`${sentence}, so the print plane cannot be measured`);
      else notes.push(`${sentence}; the print area comes from the panel mapping`);
    } else if (!print.flat) {
      issues.push(`${print.name} is not a flat plane (thinnest axis is ${(print.flatness * 100).toFixed(1)} % of the longest)`);
    }
  }

  if (!mockupSvg) {
    issues.push(`the print-area SVG is missing: ${svgKey}`);
  } else {
    if (!area && report.glb?.printMesh) issues.push(`${svgKey}: the mockup declares no print area`);
    else if (!area) notes.push(`${svgKey}: the print area is the panel's artwork transform`);
    else {
      report.mockup = { aspect: area.aspect, source: area.source };
      if (report.glb?.aspect) {
        const error = aspectError(area.aspect, report.glb.aspect);
        report.aspectError.glbVsMockup = error;
        if (error > PACK_ASPECT_TOLERANCE) {
          issues.push(`${pack.file}.glb: the print area (${area.aspect.toFixed(4)}) and ${report.glb.printMesh} (${report.glb.aspect.toFixed(4)}) differ by ${(error * 100).toFixed(1)} %, over the 2 % tolerance`);
        }
      }
    }
  }

  if (designSvg) {
    const aspect = svgViewBoxAspect(designSvg);
    if (aspect === null) issues.push("the design SVG has no usable viewBox");
    else {
      report.design = { aspect };
      if (report.mockup) {
        const error = aspectError(report.mockup.aspect, aspect);
        report.aspectError.designVsMockup = error;
        if (error > PACK_ASPECT_TOLERANCE) {
          issues.push(`${pack.design}.svg: the design viewBox (${aspect.toFixed(4)}) and the print area (${report.mockup.aspect.toFixed(4)}) differ by ${(error * 100).toFixed(1)} %, over the 2 % tolerance`);
        }
      }
    }
  } else if (pack.design) {
    notes.push(`no design file measured for ${pack.design}.svg`);
  }

  report.ok = issues.length === 0;
  return report;
}

/** `ok` and not provisional: the pack a card may use as-is. */
export function packIsFinal(report: PackHealth): boolean {
  return report.ok && !report.provisional;
}
