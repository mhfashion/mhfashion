const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const read = (relativePath) => readFileSync(path.join(__dirname, "..", relativePath), "utf8");
const mockup = read("apps/web/src/components/EditorMockupPreview.tsx");
const canvas = read("apps/web/src/components/EditorCanvas.tsx");
const svgSurface = mockup.slice(mockup.indexOf("function MockupSvgSurface"), mockup.indexOf("function TShirtFace"));

test("the SVG mockup draws the live design with the canvas renderer", () => {
  assert.match(mockup, /export type MockupLiveArtwork = \{/, "the mockup takes a live artwork view");
  assert.match(svgSurface, /data-editor-mockup-live-artwork=\{panel\}/, "the design is drawn inside its print-area panel");
  assert.match(svgSurface, /<EditorArtworkLayers layers=\{live\.layers\}/, "the canvas renderer paints it, so the two cannot drift");
  assert.match(svgSurface, /transform=\{`translate\(\$\{live\.artwork\.x\} \$\{live\.artwork\.y\}\) scale\(\$\{live\.artwork\.scaleX\} \$\{live\.artwork\.scaleY\}\)`\}/, "it uses the panel's own artwork transform");
  assert.match(svgSurface, /data-editor-mockup-live-selection="true"/, "the selected layer is outlined on the mockup");
  // Placements may reach past the print area and stay visible; the live design keeps that rule.
  assert.doesNotMatch(svgSurface, /clipPath/, "the live design is not clipped to the print area");
});

test("the mockup is a preview: a press on it never moves the canvas", () => {
  assert.doesNotMatch(svgSurface, /data-editor-mockup-artwork-surface/, "there is no pick surface over the live design");
  assert.doesNotMatch(svgSurface, /onLivePointerDown/, "the surface owns no press");
  assert.doesNotMatch(canvas, /startMockupLiveDrag|moveMockupLiveDrag|endMockupLiveDrag|mockupLiveDragRef/,
    "no handler writes a canvas transform from the mockup");
  assert.doesNotMatch(canvas, /livePick=/, "picking is gone with the surface");
  assert.match(canvas, /live=\{mockupLiveArtwork\}/, "the 2D mockup is still given the live design");
  assert.match(canvas, /setCanvasLayerTransforms\(\(current\) => \(\{/, "the canvas drag is the only writer");
});

test("artwork dragged off the canvas still paints on the mockup", () => {
  // The live group is not clipped to the print area and the mirror is not limited to on-canvas layers.
  assert.doesNotMatch(svgSurface, /clipPath/, "nothing crops the live design");
  assert.match(canvas, /layers: layers\.filter\(\(layer\) => !mockupArtworkPlacements\.some\(\(placement\) => placement\.layerId === layer\.id\)\)/,
    "every layer is mirrored, not only the ones inside the canvas");
  assert.doesNotMatch(canvas, /layers: layers\.filter\(\(layer\) => layer\.visible && /, "visibility, not canvas bounds, decides");
});

test("the mockup mirrors the canvas through the printed panel", () => {
  assert.match(canvas, /const mockupLivePanel = useMemo<MockupPanelId>\(/, "one panel is chosen for the mirror");
  assert.match(canvas, /mockupPrintAreaFor\(mockupConfig, panel\)\?\.side === "front"/, "the front print area is the printed one");
  assert.match(canvas, /offsets: canvasLayerTransforms/, "one transform source for both surfaces");
  assert.match(canvas, /!mockupArtworkPlacements\.some\(\(placement\) => placement\.layerId === layer\.id\)/, "a placed copy is not painted twice");
  assert.match(canvas, /import \{ mockupPrintAreaFor \} from "@\/lib\/editor-mockups";/, "the print-area rule is the shared one");
});
