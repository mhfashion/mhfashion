const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const read = (relativePath) => readFileSync(path.join(__dirname, "..", relativePath), "utf8");
const mockup = read("apps/web/src/components/EditorMockupPreview.tsx");
const canvas = read("apps/web/src/components/EditorCanvas.tsx");
const svgSurface = mockup.slice(mockup.indexOf("function MockupSvgSurface"), mockup.indexOf("function TShirtFace"));
const definitions = read("apps/web/src/lib/editor-mockups.ts");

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
  assert.match(canvas, /const mockupLivePanel = useMemo<MockupPanelId>\(\(\) => liveMockupPanel\(mockupConfig\), \[mockupConfig\]\)/, "one panel is chosen for the mirror");
  assert.match(definitions, /mockupPrintAreaFor\(config, panel\)\?\.side === "front"/, "the front print area is the printed one");
  assert.match(definitions, /const printed = panels\.filter\(\(panel\) => mockupPrintAreaFor\(config, panel\)\)/, "only a panel with a print area can carry the artwork");
  assert.match(definitions, /return printed\.find\(\(panel\) => mockupPrintAreaFor\(config, panel\)\?\.side === "front"\) \?\? printed\[0\] \?\? panels\[0\] \?\? "front-body"/, "a product with no front print uses its own surface");
  assert.match(canvas, /offsets: canvasLayerTransforms/, "one transform source for both surfaces");
  assert.match(canvas, /!mockupArtworkPlacements\.some\(\(placement\) => placement\.layerId === layer\.id\)/, "a placed copy is not painted twice");
  assert.match(canvas, /import \{ mockupPrintAreaFor \} from "@\/lib\/editor-mockups";/, "the print-area rule is the shared one");
});

test("an empty canvas is not mistaken for artwork", () => {
  // The export renderer still writes a wrapper <g> per layer, so a truthy string says nothing.
  assert.match(mockup, /const ARTWORK_ELEMENT = \/</, "painted elements are matched, not the wrapper");
  assert.match(mockup, /const liveHasArtwork = live \? designLayersHaveArtwork\(live\.layers\) : ARTWORK_ELEMENT\.test\(liveArtworkSvg \?\? ""\)/,
    "the sample design stays while the canvas paints nothing");
  assert.match(canvas, /mode="3d"[^>]*live=\{mockupLiveArtwork\}/, "the 3D card gets the layers, so it can test them");
});

test("the 3D mockup wears the same live design", () => {
  const threeD = mockup.slice(mockup.indexOf("function ThreeDPreview"), mockup.indexOf("/** Compact product-page viewer"));
  // The GLB decal is a texture, so the canvas serializes the export renderer the download writes.
  assert.match(canvas, /setLiveArtworkSvg\(serializeArtworkSvg\(exportSvgRef\.current\)\)/,
    "the live artwork comes from the one export renderer");
  assert.match(canvas, /mode="3d"[\s\S]{0,120}liveArtworkSvg=\{liveArtworkSvg\}/,
    "the 3D card is given the serialized design");
  assert.match(mockup, /liveArtworkSvg\?: string/, "the preview accepts it");
  assert.match(threeD, /id: "editor-live-front"/, "it becomes the printed panel's placement");
  assert.match(threeD, /const livePanel = liveMockupPanel\(config\)/, "on the panel the mockup prints");
  assert.match(threeD, /panel: livePanel,/, "the same panel the 2D card mirrors");
  assert.match(threeD, /bounds: \{ x: 0, y: 0, width: 1000, height: 1200 \}/, "the whole artwork canvas maps onto the panel");
  assert.match(threeD, /const shirtPlacements = useMemo<MockupArtworkPlacement\[\]>\(/, "memoized, so a rotation drag does not reload every texture");
  assert.equal((threeD.match(/placements=\{shirtPlacements\}/g) ?? []).length, 3, "all three surfaces (SVG-built, GLB, extruded) paint it");
});
