/**
 * The shop's design files are Illustrator exports: a `Layer_1` holding the print-area shape and its
 * red/blue guides, a `Layer_2` holding the artwork, and a C2PA `<metadata>` blob. Only the artwork
 * may reach the phone: a guide that prints is a misprint, so the design is stripped before it is
 * shown on the mockup or used as a decal texture.
 *
 * A design file is untrusted input — an admin uploads it, the site fetches it and a page paints it —
 * so `sanitizeDesignSvg` removes everything executable before the route hands it out.
 */
const DOCTYPE = /<!DOCTYPE[\s\S]*?\]>/i;
const XML_DECLARATION = /<\?xml[\s\S]*?\?>/i;
const METADATA = /<metadata[\s\S]*?<\/metadata>/gi;
/**
 * Illustrator declares `xmlns:x="&ns_extend;"`, entities that lived in the removed DOCTYPE. An
 * undefined entity is a fatal XML error, so an SVG loaded as an image (the 3D decal texture) fails
 * to decode while the 2D `<image>` may still paint from cache. The prefixes are unused.
 */
const ENTITY_NAMESPACE = /\s+xmlns:[\w.-]+="&[\w.-]+;"/g;

/** `guides`, `guide`, `guide-outline`, `print-area`, `print-area-back` … */
export function isGuideGroupId(id: string): boolean {
  const name = id.trim().toLowerCase();
  if (!name) return false;
  if (name === "layer_1" || name === "guides" || name === "guide" || name === "print-area") return true;
  return name.startsWith("guide-") || name.startsWith("guides-") || name.startsWith("print-area-");
}

/** Remove the `<g …>…</g>` block that opens at `start`, counting nested groups. */
function removeGroupAt(svg: string, start: number): string {
  const tag = /<g\b[^>]*\/?>|<\/g>/gi;
  tag.lastIndex = start;
  let depth = 0;
  for (let match = tag.exec(svg); match; match = tag.exec(svg)) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) return `${svg.slice(0, start)}${svg.slice(match.index + match[0].length)}`;
    } else if (!match[0].endsWith("/>")) {
      depth += 1;
    }
  }
  return svg;
}

/** Remove one `<g …>…</g>` block by id, counting nested groups so the artwork layer survives. */
export function removeSvgGroupById(svg: string, id: string): string {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = svg.search(new RegExp(`<g\\b[^>]*\\bid\\s*=\\s*"${escaped}"`, "i"));
  return start < 0 ? svg : removeGroupAt(svg, start);
}

function groupId(tag: string): string {
  return /\bid\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? "";
}

const DRAWABLE = /<(?:path|rect|circle|ellipse|polygon|polyline|line|text|image|use)\b/i;

/** The `</g>` that closes the group opening at `start`, or the document length. */
function groupEnd(svg: string, start: number): number {
  const tag = /<g\b[^>]*\/?>|<\/g>/gi;
  tag.lastIndex = start;
  let depth = 0;
  for (let match = tag.exec(svg); match; match = tag.exec(svg)) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) return match.index + match[0].length;
    } else if (!match[0].endsWith("/>")) {
      depth += 1;
    }
  }
  return svg.length;
}

/** A group that marks the print area rather than the artwork. */
function isGuideOpening(svg: string, tag: string, index: number): boolean {
  if (/\bdata-guide\s*=\s*"(?:true|1|yes)"/i.test(tag)) return true;
  const id = groupId(tag);
  if (!isGuideGroupId(id)) return false;
  // `Layer_1` is the Illustrator export's guide layer (the Plan names it a guide group), but an export
  // whose first layer is the artwork must not be blanked: it is guides only when it holds a print
  // area or a guide, or when the file has drawable artwork outside it.
  if (/^layer_1$/i.test(id)) {
    const end = groupEnd(svg, index);
    const block = svg.slice(index, end);
    if (/print-area|guide/i.test(block)) return true;
    const outside = `${svg.slice(0, index)}${svg.slice(end)}`;
    return DRAWABLE.test(outside);
  }
  return true;
}

/**
 * The artwork alone, in the file's own `viewBox`: no DTD, no metadata, no print-area guides.
 *
 * A guide group is `guides`, `guide`, `print-area`, `guide-*`, `print-area-*`, any group carrying
 * `data-guide="true"`, or `Layer_1` — the Illustrator export's own guide layer. `Layer_1` counts as
 * guides only when it actually holds a print-area or guide child, so an export whose first layer is
 * the artwork is not blanked. Groups are removed one at a time, so the offsets stay valid.
 */
export function stripDesignGuides(svg: string): string {
  let cleaned = svg
    .replace(XML_DECLARATION, "")
    .replace(DOCTYPE, "")
    .replace(METADATA, "")
    .replace(ENTITY_NAMESPACE, "");
  for (let pass = 0; pass < 64; pass += 1) {
    let removed = false;
    for (const match of cleaned.matchAll(/<g\b[^>]*>/gi)) {
      if (!isGuideOpening(cleaned, match[0], match.index ?? 0)) continue;
      cleaned = removeGroupAt(cleaned, match.index ?? 0);
      removed = true;
      break;
    }
    if (!removed) break;
  }
  return cleaned.trim();
}

const SCRIPT_BLOCK = /<script\b[\s\S]*?<\/script\s*>/gi;
const SCRIPT_SELF = /<script\b[^>]*\/>/gi;
const FOREIGN_BLOCK = /<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi;
const FOREIGN_SELF = /<foreignObject\b[^>]*\/>/gi;
const EVENT_ATTRIBUTE = /\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const HREF_ATTRIBUTE = /\b(?:xlink:href|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const CSS_IMPORT = /@import[^;]*;?/gi;
const CSS_URL = /url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi;

/** `#id` or `data:image/…` are safe references; everything else (http, javascript, file) is not. */
export function isSafeSvgReference(value: string): boolean {
  const target = value.trim();
  if (target.startsWith("#")) return true;
  return /^data:image\/[a-z0-9.+-]+[;,]/i.test(target);
}

export type SanitizeResult = {
  /** The cleaned document, or `null` when it cannot be made safe. */
  svg: string | null;
  /** What was removed, for the log and the tests. */
  removed: string[];
  /** Why the file was refused (only when `svg` is null). */
  reason?: string;
};

/**
 * Remove everything executable from a design SVG: scripts, `on*=` handlers, `foreignObject`,
 * references that are not a same-document `#id` or an inline `data:image/*`, CSS `@import` and
 * `url(http…)`. A file that still carries script after cleaning is refused rather than served.
 */
export function sanitizeDesignSvg(svg: string): SanitizeResult {
  const removed: string[] = [];
  let cleaned = svg;
  const drop = (pattern: RegExp, label: string) => {
    const before = cleaned;
    cleaned = cleaned.replace(pattern, "");
    if (cleaned !== before) removed.push(label);
  };
  drop(SCRIPT_BLOCK, "script");
  drop(SCRIPT_SELF, "script");
  drop(FOREIGN_BLOCK, "foreignObject");
  drop(FOREIGN_SELF, "foreignObject");
  drop(EVENT_ATTRIBUTE, "event handler");
  drop(CSS_IMPORT, "css @import");
  cleaned = cleaned.replace(CSS_URL, (whole, _quote: string, target: string) => {
    if (target.trim().startsWith("#") || /^data:/i.test(target)) return whole;
    removed.push("css url()");
    return "none";
  });
  cleaned = cleaned.replace(HREF_ATTRIBUTE, (whole, doubleQuoted: string | undefined, singleQuoted: string | undefined) => {
    const value = doubleQuoted ?? singleQuoted ?? "";
    if (isSafeSvgReference(value)) return whole;
    removed.push("external href");
    return "";
  });
  // Anything that survived the passes is a shape of script this sanitiser does not understand.
  if (/<script\b/i.test(cleaned) || /javascript:/i.test(cleaned) || /<foreignObject\b/i.test(cleaned)) {
    return { svg: null, removed, reason: "unremovable_script" };
  }
  if (!/<svg[\s>]/i.test(cleaned)) return { svg: null, removed, reason: "not_an_svg" };
  return { svg: cleaned, removed };
}

/**
 * An SVG without `width`/`height` is decoded by an `<img>` at its default 150 px tall, so the
 * design arrived as a 73 × 150 texture on the 3D case and a blurry picture on the 2D card. The
 * file's `viewBox` is kept and the intrinsic size is set from it instead.
 */
export function withIntrinsicSize(svg: string, maxPx = 2048): string {
  const box = /<svg\b[^>]*\bviewBox\s*=\s*"([^"]+)"/i.exec(svg);
  const numbers = box?.[1].trim().split(/[\s,]+/).map(Number) ?? [];
  if (numbers.length !== 4 || !numbers.every((value) => Number.isFinite(value)) || numbers[2] <= 0 || numbers[3] <= 0) return svg;
  const scale = Math.min(maxPx / numbers[2], maxPx / numbers[3]);
  const width = Math.max(1, Math.round(numbers[2] * scale));
  const height = Math.max(1, Math.round(numbers[3] * scale));
  return svg.replace(/<svg\b[^>]*>/i, (tag) => `${tag.replace(/>$/, "").replace(/\s(?:width|height)\s*=\s*"[^"]*"/gi, "")} width="${width}" height="${height}">`);
}
