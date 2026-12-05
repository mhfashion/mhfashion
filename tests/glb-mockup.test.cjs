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

test("SVG Mockup exposes Canvas-style handles and transforms only the selected placement", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  assert.match(component, /data-editor-mockup-selection="true"/);
  assert.match(component, /data-editor-mockup-transform-hit="move"/);
  assert.match(component, /data-editor-mockup-transform-hit="resize"/);
  assert.match(component, /data-editor-mockup-transform-hit="rotate"/);
  assert.match(component, /data-rotation-angle="true"/);
  for (const handle of ["top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right"]) {
    assert.ok(component.includes(`key: "${handle}"`), `missing ${handle} transform handle`);
  }
  assert.match(component, /mockupPlacementOuterTransform\(placement/);
  assert.match(component, /placements\.map\(\(placement\) =>/);
  assert.match(canvas, /dataset\.editorMockupTransformHit/);
  assert.match(canvas, /getFreeTransformResizeFactors\(/);
  assert.match(canvas, /freeScale: event\.shiftKey/);
  assert.match(canvas, /centered: event\.altKey/);
  assert.match(canvas, /snapEditorRotationDelta\(delta, event\.shiftKey, 15\)/);
  assert.match(canvas, /placement\.id !== drag\.placementId\) return placement/);
  assert.match(canvas, /x: Math\.max\(0\.05, drag\.origin\.scale\.x \* factors\.x\)/);
  assert.doesNotMatch(canvas, /Math\.min\(20,\s*drag\.origin\.scale/);
});

test("Undo/Redo and design drafts preserve mockup placement transforms", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  assert.match(canvas, /type EditorHistorySnapshot = \{ layers: EditorArtworkLayer\[\]; mockupPlacements: MockupArtworkPlacement\[\] \}/);
  assert.match(canvas, /setUndoStack\(\(current\) => \[\.\.\.current\.slice\(-29\), \{ layers, mockupPlacements: mockupArtworkPlacements \}\]\)/);
  assert.match(canvas, /setMockupArtworkPlacements\(previousSnapshot\.mockupPlacements\)/);
  assert.match(canvas, /setMockupArtworkPlacements\(nextSnapshot\.mockupPlacements\)/);
  assert.match(canvas, /saveDesignDraft\(layers, placement, mockupArtworkPlacements\)/);
  assert.match(canvas, /snapshot\.mockupPlacements\.length > 0/);
  assert.match(canvas, /pending\.placements\.flatMap/);
});

test("art remains clipped while transparent selection hit targets and transform controls extend beyond the print path", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  const transform = readFileSync(path.join(root, "apps/web/src/lib/mockup-transform.ts"), "utf8");
  assert.match(canvas, /path\?\.isPointInFill\(point\)/);
  assert.match(component, /clipPathUnits="userSpaceOnUse"/);
  assert.match(component, /clipPath=\{`url\(#editor-mockup-clip-\$\{panel\}\)`\}/);
  assert.match(component, /data-editor-mockup-panel-path=\{panel\}/);
  const unclippedHitTargets = component.indexOf("data-editor-mockup-artwork-hit=\"true\"");
  assert.ok(unclippedHitTargets > component.indexOf("data-editor-mockup-panel-path"), "hit targets are rendered after the clipped panel groups");
  assert.match(canvas, /clampMockupPlacementOffset\(/);
  assert.match(transform, /3000 - baseCenter\.x/);
  assert.match(transform, /3500 - baseCenter\.y/);
});
