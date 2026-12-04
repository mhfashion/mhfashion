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

test("a mockup placement owns an artwork snapshot instead of live layer visibility", () => {
  assert.match(component, /MockupArtworkPlacement = \{ panel: MockupPanelId; offsetX: number; offsetY: number; scale: number; artworkSvg: string \}/);
  assert.match(component, /const placedArtworkSvg = placement\?\.artworkSvg \|\| artworkSvg/);
  assert.match(readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8"), /artworkSvg: mockupArtworkSvg/);
});

test("the original GLB garment remains the 3D surface when artwork is placed", () => {
  assert.match(component, /<GLBGarmentSurface rotation=\{rotation\} onError=\{onModelError\} \/>/);
  assert.match(component, /const placedArtworkSvg = placement\?\.artworkSvg \|\| artworkSvg/);
  assert.match(component, /dangerouslySetInnerHTML=\{\{ __html: placedArtworkSvg \}\}/);
  assert.doesNotMatch(component, /data-editor-3d-placement-mode="connected-svg"/);
});

test("SVG placement can resize and sends the same scale to the GLB artwork projection", () => {
  assert.match(component, /data-editor-mockup-resize-hit="true"/);
  assert.match(component, /scale\(\$\{placement\.scale\}\)/);
  assert.match(component, /placementScale = placement\?\.scale \?\? 1/);
  assert.match(readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8"), /mode: event\.currentTarget\.dataset\.editorMockupResizeHit === "true" \? "resize" : "move"/);
  assert.match(readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8"), /nextScale = Math\.max\(0\.2, Math\.min\(3,/);
});
