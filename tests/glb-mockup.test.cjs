const assert = require("node:assert/strict");
const { readFileSync, statSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const component = readFileSync(path.join(root, "apps/web/src/components/EditorMockupPreview.tsx"), "utf8");
const svg = readFileSync(path.join(root, "apps/web/public/editor/mockups/2d/tshirtpatten.svg"), "utf8");
const glbPath = path.join(root, "apps/web/public/editor/mockups/3d/tshirt-oversized-base.glb");

test("the T-shirt GLB fallback is a valid under-5 MB glTF binary", () => {
  const bytes = readFileSync(glbPath);
  assert.equal(bytes.subarray(0, 4).toString("ascii"), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.ok(statSync(glbPath).size < 5_000_000);
});

test("the live mockup keeps the R2 model URL and local fallback", () => {
  assert.match(component, /models\/t-shirt\.glb/);
  assert.match(component, /mockups\/3d\/tshirt-oversized-base\.glb/);
  assert.match(component, /GLTFLoader/);
});

test("the supplied SVG remains the four-panel source of truth", () => {
  for (const id of ["front-body", "back-body", "left-sleeve", "right-sleeve"]) {
    assert.match(svg, new RegExp(`id=["']${id}["']`));
    assert.match(component, new RegExp(id));
  }
  assert.match(component, /mockups\/t%20shirt%20patten\.svg/);
  assert.match(component, /editor\/mockups\/2d\/tshirtpatten\.svg/);
});

test("the 3D card follows the canvas ratio and does not render panel-name badges", () => {
  assert.match(component, /aspect-\[5\/6\]/);
  assert.match(component, /SVG_MOCKUP_COLOR = "#ED1E24"/);
  assert.match(component, /material\.color\.set\(SVG_MOCKUP_COLOR\)/);
  assert.doesNotMatch(component, /aria-label="SVG panel mapping source"/);
});

test("canvas drops create a separate snapshot and placement for each dragged layer", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  const layers = readFileSync(path.join(root, "apps/web/src/components/EditorArtworkLayers.tsx"), "utf8");
  const exporter = readFileSync(path.join(root, "apps/web/src/lib/design-export.ts"), "utf8");
  assert.match(layers, /data-editor-artwork-layer-id=\{layer\.id\}/);
  assert.match(exporter, /serializeArtworkLayerSvg\(svg: SVGSVGElement \| null, layerId: string\)/);
  assert.match(canvas, /Object\.keys\(drag\.origin\)\.flatMap\(\(layerId\) =>/);
  assert.match(canvas, /serializeArtworkLayerSvg\(exportSvgRef\.current, layerId\)/);
  assert.match(canvas, /setMockupArtworkPlacements\(\(current\) => \[\.\.\.current, \.\.\.placements\]\)/);
});

test("the original GLB garment remains the 3D surface and mirrors every placed layer", () => {
  assert.match(component, /<GLBGarmentSurface rotation=\{rotation\} onError=\{onModelError\} \/>/);
  assert.match(component, /placements\.map\(\(placement\) =>/);
  assert.match(component, /dangerouslySetInnerHTML=\{\{ __html: placement\.artworkSvg \}\}/);
  assert.doesNotMatch(component, /data-editor-3d-placement-mode="connected-svg"/);
});

test("every SVG placement has its own selection and resize target, with only that placement updated", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  assert.match(component, /data-editor-mockup-resize-hit="true"/);
  assert.match(component, /data-editor-mockup-selection="true"/);
  assert.match(component, /scale\(\$\{placement\.scale\}\)/);
  assert.match(canvas, /placement\.id !== drag\.placementId\) return placement/);
  assert.match(canvas, /mode: event\.currentTarget\.dataset\.editorMockupResizeHit === "true" \? "resize" : "move"/);
  assert.match(canvas, /nextScale = Math\.max\(0\.2, Math\.min\(3,/);
});

test("canvas drops must land inside the actual named SVG panel path and placed art stays clipped to that path", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  assert.match(canvas, /path\?\.isPointInFill\(point\)/);
  assert.match(component, /clipPathUnits="userSpaceOnUse"/);
  assert.match(component, /clipPath=\{`url\(#editor-mockup-clip-\$\{panel\}\)`\}/);
  assert.match(component, /data-editor-mockup-panel-path=\{panel\}/);
});
