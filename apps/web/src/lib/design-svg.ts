/**
 * The shop's design files are Illustrator exports: a `Layer_1` holding the print-area shape and its
 * red/blue guides, a `Layer_2` holding the artwork, and a C2PA `<metadata>` blob. Only the artwork
 * may reach the phone: a guide that prints is a misprint, so the design is stripped before it is
 * shown on the mockup or used as a decal texture.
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

/** Remove one `<g id="...">…</g>` block, counting nested groups so the artwork layer survives. */
export function removeSvgGroupById(svg: string, id: string): string {
  const start = svg.search(new RegExp(`<g\\b[^>]*\\bid\\s*=\\s*"${id}"`, "i"));
  if (start < 0) return svg;
  const tag = /<g\b[^>]*\/?>|<\/g>/gi;
  tag.lastIndex = start;
  let depth = 0;
  let end = -1;
  for (let match = tag.exec(svg); match; match = tag.exec(svg)) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) {
        end = match.index + match[0].length;
        break;
      }
    } else if (!match[0].endsWith("/>")) {
      depth += 1;
    }
  }
  if (end < 0) return svg;
  return `${svg.slice(0, start)}${svg.slice(end)}`;
}

/** The artwork alone, in the file's own `viewBox`: no DTD, no metadata, no print-area guides. */
export function stripDesignGuides(svg: string): string {
  const cleaned = svg
    .replace(XML_DECLARATION, "")
    .replace(DOCTYPE, "")
    .replace(METADATA, "")
    .replace(ENTITY_NAMESPACE, "");
  return removeSvgGroupById(cleaned, "Layer_1").trim();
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
