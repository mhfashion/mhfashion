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

test("the Move tool picks and drags the same layers on the mockup", () => {
  assert.match(svgSurface, /data-editor-mockup-artwork-surface=\{panel\}/, "the Move tool has a pick surface on the mockup");
  assert.match(svgSurface, /onPointerDown=\{onLivePointerDown\}/, "the surface owns the press");
  assert.match(canvas, /live=\{mockupLiveArtwork\}/, "the 2D mockup is given the live design");
  assert.match(canvas, /livePick=\{activeTool === "move"\}/, "picking is limited to the Move tool");
  assert.match(canvas, /const hitId = hitTestLayerAt\(point\);\n    if \(!hitId\) return;/, "a press that hits no layer leaves the card drag alone");
  assert.match(canvas, /function mockupLivePointAt\(/, "pointer positions are mapped into artwork units");
  assert.match(canvas, /point\.matrixTransform\(matrix\.inverse\(\)\)/, "the mapping goes through the SVG's own screen matrix");
  assert.match(canvas, /x: \(local\.x - artwork\.x\) \/ \(artwork\.scaleX \|\| 1\)/, "the panel transform is undone, so no offset is introduced");
  assert.match(canvas, /x: clamp\(origin\.x \+ dx\), y: clamp\(origin\.y \+ dy\)/, "the drag writes the artwork-unit delta into the canvas transform");
});

test("the mockup mirrors the canvas through the printed panel", () => {
  assert.match(canvas, /const mockupLivePanel = useMemo<MockupPanelId>\(/, "one panel is chosen for the mirror");
  assert.match(canvas, /mockupPrintAreaFor\(mockupConfig, panel\)\?\.side === "front"/, "the front print area is the printed one");
  assert.match(canvas, /offsets: canvasLayerTransforms/, "one transform source for both surfaces");
  assert.match(canvas, /!mockupArtworkPlacements\.some\(\(placement\) => placement\.layerId === layer\.id\)/, "a placed copy is not painted twice");
  assert.match(canvas, /import \{ mockupPrintAreaFor \} from "@\/lib\/editor-mockups";/, "the print-area rule is the shared one");
});
