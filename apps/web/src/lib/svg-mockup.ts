import { transformPathData } from "./editor-svg-shapes";
import type { EditorMockupDefinition, EditorMockupPanel, MockupPanelBounds, MockupPanelId, MockupPanelTransform } from "./editor-mockups";

/**
 * The SVG mockup the shop uploads to R2 is a flat pattern: one layer per body panel or sleeve,
 * plus one layer per printable area. The editor needs the print areas as first-class regions:
 * they are the frame the artwork is placed in, not the whole panel.
 *
 * Layer names are read from `id`, `inkscape:label` or `data-name`, case-insensitively:
 * - `front-body` / `back-body`, `left-sleeve` / `right-sleeve` (the existing panel ids),
 * - `print-area-front` / `print-area-back` (a T-shirt), or `print-area` (one wrap print).
 * A print layer may be a `<path>` or a `<g>` whose first descendant path is the area.
 * A single print area is a wrap print: the artwork continues onto the paths it overlaps.
 */

export type SvgMockupLayerKind = "body" | "sleeve" | "print" | "other";

export type SvgMockupLayer = {
  id: string;
  kind: SvgMockupLayerKind;
  path: string;
  bounds: MockupPanelBounds;
};

export type SvgMockupPrintArea = {
  id: string;
  side: "front" | "back";
  path: string;
  bounds: MockupPanelBounds;
  /** Maps the 1000 x 1200 artwork canvas onto the print area. */
  artwork: MockupPanelTransform;
  /** A single print area is a wrap print; the artwork is not clipped and continues on the connected paths. */
  continuation: boolean;
  /** `config` is the built-in fallback (the whole panel); `svg` is a real print layer. */
  source?: "config" | "svg";
  /** The print area's position inside its body panel, as 0..1 of the panel. Scale-invariant. */
  relative?: { x: number; y: number; width: number; height: number };
};

export type SvgMockupReading = {
  viewBox: { x: number; y: number; width: number; height: number };
  layers: SvgMockupLayer[];
  panels: Partial<Record<MockupPanelId, EditorMockupPanel>>;
  printAreas: SvgMockupPrintArea[];
  issues: string[];
  /**
   * The file is a print-area drawing (`print-area-back` plus its guides) rather than a flat
   * garment pattern: the print area is the whole surface, so it doubles as the body panel and the
   * file itself must not be painted (its guides are not product art).
   */
  printOnly?: boolean;
};

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

function numbers(value: string): number[] {
  return (value.match(NUMBER) ?? []).map(Number);
}

function multiply(left: Matrix, right: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = left;
  const [a2, b2, c2, d2, e2, f2] = right;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

/** The transforms an SVG mockup uses: translate, scale and matrix. A rotation is reported. */
function parseTransform(value: string): { matrix: Matrix; issues: string[] } {
  let matrix: Matrix = IDENTITY;
  const issues: string[] = [];
  for (const call of value.matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const name = call[1];
    const args = numbers(call[2]);
    if (name === "translate") {
      matrix = multiply(matrix, [1, 0, 0, 1, args[0] ?? 0, args[1] ?? 0]);
    } else if (name === "scale") {
      const sx = args[0] ?? 1;
      matrix = multiply(matrix, [sx, 0, 0, args[1] ?? sx, 0, 0]);
    } else if (name === "matrix" && args.length === 6) {
      matrix = multiply(matrix, args as Matrix);
    } else if (name === "rotate" || name === "skewX" || name === "skewY") {
      issues.push(`<transform> ${name}() cannot be applied to a print area; flatten it in the SVG`);
    }
  }
  return { matrix, issues };
}

function readAttributes(raw: string): Map<string, string> {
  const attrs = new Map<string, string>();
  for (const match of raw.matchAll(/([a-zA-Z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs.set(match[1], match[2] ?? match[3] ?? "");
  }
  const style = attrs.get("style");
  if (style) {
    for (const declaration of style.split(";")) {
      const [name, ...rest] = declaration.split(":");
      if (name && rest.length) attrs.set(name.trim(), rest.join(":").trim());
    }
  }
  return attrs;
}

function rectPath(attrs: Map<string, string>): string | null {
  const x = Number(attrs.get("x") ?? 0);
  const y = Number(attrs.get("y") ?? 0);
  const width = Number(attrs.get("width") ?? 0);
  const height = Number(attrs.get("height") ?? 0);
  if (!(width > 0 && height > 0)) return null;
  const rx = Math.min(Number(attrs.get("rx") ?? attrs.get("ry") ?? 0), width / 2, height / 2);
  if (!(rx > 0)) return `M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z`;
  const k = rx * 0.5523;
  return [
    `M ${x + rx} ${y}`,
    `H ${x + width - rx}`,
    `C ${x + width - rx + k} ${y} ${x + width} ${y + rx - k} ${x + width} ${y + rx}`,
    `V ${y + height - rx}`,
    `C ${x + width} ${y + height - rx + k} ${x + width - rx + k} ${y + height} ${x + width - rx} ${y + height}`,
    `H ${x + rx}`,
    `C ${x + rx - k} ${y + height} ${x} ${y + height - rx + k} ${x} ${y + height - rx}`,
    `V ${y + rx}`,
    `C ${x} ${y + rx - k} ${x + rx - k} ${y} ${x + rx} ${y}`,
    "Z",
  ].join(" ");
}

function elementPath(tag: string, attrs: Map<string, string>): string | null {
  if (tag === "path") return attrs.get("d")?.trim() || null;
  if (tag === "rect") return rectPath(attrs);
  if (tag === "polygon" || tag === "polyline") {
    const points = numbers(attrs.get("points") ?? "");
    if (points.length < 4) return null;
    const pairs: string[] = [];
    for (let at = 0; at + 1 < points.length; at += 2) pairs.push(`${points[at]} ${points[at + 1]}`);
    return `M ${pairs.join(" L ")}${tag === "polygon" ? " Z" : ""}`;
  }
  return null;
}

/**
 * A bounding box for a path `d`. Curves are sampled, and control points are included, so the box
 * is a safe outer bound for a print area (slightly larger than the painted ink on a curve).
 */
export function svgPathBounds(d: string): MockupPanelBounds {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  let at = 0;
  let command = "";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (px: number, py: number) => {
    if (!Number.isFinite(px) || !Number.isFinite(py)) return;
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);
  };
  const number = () => Number(tokens[at++]);
  const curve = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    for (let step = 0; step <= 12; step += 1) {
      const t = step / 12;
      const u = 1 - t;
      add(
        u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
        u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
      );
    }
  };
  while (at < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[at])) {
      command = tokens[at++];
    }
    if (!command) break;
    const upper = command.toUpperCase();
    const relative = command !== upper;
    if (upper === "Z") {
      x = startX;
      y = startY;
      continue;
    }
    if (upper === "M" || upper === "L" || upper === "T") {
      const nx = number() + (relative ? x : 0);
      const ny = number() + (relative ? y : 0);
      if (upper === "M") {
        startX = nx;
        startY = ny;
        command = relative ? "l" : "L";
      }
      add(nx, ny);
      x = nx;
      y = ny;
      continue;
    }
    if (upper === "H") {
      const nx = number() + (relative ? x : 0);
      add(nx, y);
      x = nx;
      continue;
    }
    if (upper === "V") {
      const ny = number() + (relative ? y : 0);
      add(x, ny);
      y = ny;
      continue;
    }
    if (upper === "C") {
      const x1 = number() + (relative ? x : 0);
      const y1 = number() + (relative ? y : 0);
      const x2 = number() + (relative ? x : 0);
      const y2 = number() + (relative ? y : 0);
      const nx = number() + (relative ? x : 0);
      const ny = number() + (relative ? y : 0);
      add(x1, y1);
      add(x2, y2);
      curve(x, y, x1, y1, x2, y2, nx, ny);
      x = nx;
      y = ny;
      continue;
    }
    if (upper === "Q" || upper === "S") {
      const x1 = number() + (relative ? x : 0);
      const y1 = number() + (relative ? y : 0);
      const nx = number() + (relative ? x : 0);
      const ny = number() + (relative ? y : 0);
      add(x1, y1);
      // A quadratic is sampled through its cubic equivalent.
      curve(x, y, x + (2 / 3) * (x1 - x), y + (2 / 3) * (y1 - y), nx + (2 / 3) * (x1 - nx), ny + (2 / 3) * (y1 - ny), nx, ny);
      x = nx;
      y = ny;
      continue;
    }
    if (upper === "A") {
      // Arc flags and radii are not geometry we need: keep both endpoints in the box.
      number();
      number();
      number();
      number();
      number();
      const nx = number() + (relative ? x : 0);
      const ny = number() + (relative ? y : 0);
      add(nx, ny);
      x = nx;
      y = ny;
      continue;
    }
    // An unknown command would desynchronise the numbers; stop rather than read them as points.
    break;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function artworkFor(bounds: MockupPanelBounds): MockupPanelTransform {
  return {
    x: bounds.x,
    y: bounds.y,
    scaleX: bounds.width / 1000,
    scaleY: bounds.height / 1200,
  };
}

function panelIdFor(id: string): MockupPanelId | null {
  const name = id.toLowerCase();
  if (name.includes("sleeve") || name.includes("arm")) {
    if (name.includes("right")) return "right-sleeve";
    if (name.includes("left")) return "left-sleeve";
    return null;
  }
  if (name.includes("front")) return "front-body";
  if (name.includes("back")) return "back-body";
  return null;
}

/**
 * Read the SVG mockup's flat pattern into the editor's panel/print-area model. The returned paths
 * are in the SVG's own `viewBox` coordinates, so the 2D surface and the 3D mapping agree.
 */
export function parseSvgMockup(svg: string): SvgMockupReading {
  const source = svg.replace(/<!--[\s\S]*?-->/g, "").replace(/<\?[\s\S]*?\?>/g, "");
  const root = /<svg\b([^>]*)>/i.exec(source);
  const rootAttrs = readAttributes(root?.[1] ?? "");
  const viewBox = numbers(rootAttrs.get("viewBox") ?? "");
  const view = viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0
    ? { x: viewBox[0], y: viewBox[1], width: viewBox[2], height: viewBox[3] }
    : { x: 0, y: 0, width: 3000, height: 3500 };
  const issues: string[] = [];
  const layers: SvgMockupLayer[] = [];
  const stack: { id: string; matrix: Matrix }[] = [{ id: "", matrix: IDENTITY }];

  for (const match of source.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)) {
    const closing = match[1] === "/";
    const tag = match[2].toLowerCase();
    const selfClosing = match[4] === "/";
    if (closing) {
      for (let at = stack.length - 1; at > 0; at -= 1) {
        if (tag === "g") {
          stack.length = at;
          break;
        }
      }
      continue;
    }
    const attrs = readAttributes(match[3]);
    const parent = stack[stack.length - 1];
    const transform = attrs.get("transform");
    let matrix = parent.matrix;
    if (transform) {
      const parsed = parseTransform(transform);
      issues.push(...parsed.issues);
      matrix = multiply(parent.matrix, parsed.matrix);
    }
    const ownId = attrs.get("id") ?? attrs.get("inkscape:label") ?? attrs.get("data-name") ?? "";
    if (tag === "g") {
      if (!selfClosing) stack.push({ id: ownId || parent.id, matrix });
      continue;
    }
    if (tag !== "path" && tag !== "rect" && tag !== "polygon" && tag !== "polyline") continue;
    const d = elementPath(tag, attrs);
    if (!d) continue;
    const layerId = ownId || parent.id;
    if (!layerId) continue;
    const path = transformPathData(d, matrix);
    const bounds = svgPathBounds(path);
    if (!(bounds.width > 0 && bounds.height > 0)) continue;
    const name = layerId.toLowerCase();
    const kind: SvgMockupLayerKind = name.includes("print")
      ? "print"
      : name.includes("sleeve") || name.includes("arm")
        ? "sleeve"
        : name.includes("front") || name.includes("back")
          ? "body"
          : "other";
    layers.push({ id: layerId, kind, path, bounds });
  }

  const panels: Partial<Record<MockupPanelId, EditorMockupPanel>> = {};
  for (const layer of layers) {
    if (layer.kind !== "body" && layer.kind !== "sleeve") continue;
    const panel = panelIdFor(layer.id);
    if (!panel || panels[panel]) continue;
    panels[panel] = { path: layer.path, bounds: layer.bounds, artwork: artworkFor(layer.bounds) };
  }

  const prints = layers.filter((layer) => layer.kind === "print");
  const printAreas: SvgMockupPrintArea[] = [];
  prints.forEach((layer, index) => {
    const name = layer.id.toLowerCase();
    const side: "front" | "back" = name.includes("back") ? "back" : name.includes("front") ? "front" : index === 0 ? "front" : "back";
    const continuation = prints.length === 1 || name.includes("wrap") || name.includes("continu");
    printAreas.push({ id: layer.id, side, path: layer.path, bounds: layer.bounds, artwork: artworkFor(layer.bounds), continuation, source: "svg" });
  });

  for (const [panelId, panel] of Object.entries(panels) as [MockupPanelId, EditorMockupPanel][]) {
    const area = printAreas.find((print) => print.side === (panelId === "back-body" ? "back" : "front"));
    if (area) panel.artwork = area.artwork;
  }
  // A print-area drawing has no body layer of its own: the area is the surface (a phone case back),
  // so it becomes the panel and the file's guides stay out of the product art.
  const printOnly = Object.keys(panels).length === 0 && printAreas.length > 0;
  if (printOnly) {
    for (const area of printAreas) {
      const panel: MockupPanelId = area.side === "back" ? "back-body" : "front-body";
      panels[panel] = { path: area.path, bounds: area.bounds, artwork: area.artwork };
      // The area is the whole panel, so it is not a wrap print that continues onto a garment.
      area.continuation = false;
      area.relative = { x: 0, y: 0, width: 1, height: 1 };
    }
  }
  for (const area of printAreas) {
    const body = panels[area.side === "front" ? "front-body" : "back-body"];
    if (!body) continue;
    area.relative = {
      x: (area.bounds.x - body.bounds.x) / Math.max(body.bounds.width, 1e-6),
      y: (area.bounds.y - body.bounds.y) / Math.max(body.bounds.height, 1e-6),
      width: area.bounds.width / Math.max(body.bounds.width, 1e-6),
      height: area.bounds.height / Math.max(body.bounds.height, 1e-6),
    };
  }

  return { viewBox: view, layers, panels, printAreas, issues, printOnly };
}

/** The print area a placement on `panel` belongs to, if the mockup has one. */
export function printAreaForPanel(
  printAreas: readonly SvgMockupPrintArea[] | undefined,
  panel: MockupPanelId,
): SvgMockupPrintArea | null {
  if (!printAreas?.length) return null;
  const side = panel === "back-body" ? "back" : "front";
  return printAreas.find((area) => area.side === side) ?? null;
}

/**
 * Overlay a parsed R2 SVG mockup on the built-in definition. The parsed panels bring the real paths
 * and bounds; a panel with a print layer takes that layer's artwork box. An SVG without print layers
 * keeps the built-in print areas (the current T-shirt/phone fallback), so nothing moves until the
 * shop uploads a mockup that actually declares print areas.
 */
export function mergeSvgMockupConfig(
  config: EditorMockupDefinition,
  reading: SvgMockupReading | null,
): EditorMockupDefinition {
  if (!reading) return config;
  if (reading.printOnly) {
    // The file declares only the printed surface (a phone case back). Its panels replace the
    // product's own, and the card fills them instead of painting the drawing's guides.
    return {
      ...config,
      viewBox: reading.viewBox,
      panels: { ...reading.panels },
      printAreas: reading.printAreas,
      hideSourceImage: true,
    };
  }
  const panels = { ...config.panels };
  for (const [id, panel] of Object.entries(reading.panels) as [MockupPanelId, EditorMockupPanel][]) {
    const area = reading.printAreas.find((print) => print.side === (id === "back-body" ? "back" : "front"));
    panels[id] = { ...panel, artwork: area?.artwork ?? config.panels[id]?.artwork ?? panel.artwork };
  }
  return {
    ...config,
    viewBox: reading.viewBox,
    panels,
    printAreas: reading.printAreas.length ? reading.printAreas : config.printAreas,
  };
}
