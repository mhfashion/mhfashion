const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const read = (relativePath) => readFileSync(path.join(__dirname, "..", relativePath), "utf8");

test("the SVG mockup draws the live design, not only dropped copies", () => {
  const mockup = read("apps/web/src/components/EditorMockupPreview.tsx");
  assert.match(mockup, /export type MockupLiveArtwork = \{/, "the mockup takes a live artwork view");
  assert.match(mockup, /data-editor-mockup-live-artwork=\{panel\}/, "the live design is drawn inside its panel");
  assert.doesNotMatch(mockup.slice(mockup.indexOf("function MockupSvgSurface")), /clipPath/, "the live design is not clipped, so artwork past the print area stays visible");
  assert.match(mockup, /<EditorArtworkLayers\s+layers=\{liveArtwork\.layers\}/, "the canvas renderer paints it, so the two cannot drift");
  assert.match(mockup, /data-editor-mockup-live-selection="true"/, "the selected layer is outlined on the mockup");
  assert.match(mockup, /data-editor-mockup-artwork-surface=\{panel\}/, "the Move tool has a pick surface on the mockup");
});

test("the canvas mirrors its layers into the mockup and drags the same layer there", () => {
  const canvas = read("apps/web/src/components/EditorCanvas.tsx");
  assert.match(canvas, /liveArtwork=\{mockupLiveArtwork\}/, "the 2D mockup is given the live design");
  assert.match(canvas, /const mockupLiveArtwork = useMemo<MockupLiveArtwork>/, "the live design reads the canvas transforms");
  assert.match(canvas, /layerOffsets: canvasLayerTransforms/, "one transform source for both surfaces");
  assert.match(canvas, /!mockupArtworkPlacements\.some\(\(placement\) => placement\.layerId === layer\.id\)/, "a placed copy is not painted twice");
  assert.match(canvas, /function mockupArtworkPointAt\(/, "pointer positions are mapped into artwork units");
  assert.match(canvas, /const hitId = hitTestLayerAt\(point\)/, "the Move tool picks the layer under the pointer");
  assert.match(canvas, /x: Math\.max\(-limit, Math\.min\(limit, origin\.x \+ dx\)\)/, "the drag writes the artwork-unit delta, so the mockup artwork follows the pointer");
  assert.match(canvas, /function endMockupArtworkDrag\(/, "the drag is released");
});

test("the mockup mirror lands on the panel that is printed", () => {
  const canvas = read("apps/web/src/components/EditorCanvas.tsx");
  assert.match(canvas, /panels\.find\(\(panel\) => mockupPrintAreaFor\(mockupConfig, panel\)\?\.side === "front"\)/, "the design is mirrored onto the front print area");
  assert.match(canvas, /import \{ mockupPrintAreaFor \} from "@\/lib\/editor-mockups"/, "the print-area rule is the shared one");
});
