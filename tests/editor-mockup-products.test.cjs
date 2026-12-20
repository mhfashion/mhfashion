const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const root = path.join(__dirname, "..");
const mockups = loadModule("apps/web/src/lib/editor-mockups.ts");
const component = readFileSync(path.join(root, "apps/web/src/components/EditorMockupPreview.tsx"), "utf8");
const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
const phoneSvg = readFileSync(path.join(root, "apps/web/public/editor/mockups/2d/phone-cover.svg"), "utf8");

test("the phone cover has its own SVG mockup with front and back panels", () => {
  assert.match(phoneSvg, /viewBox="0 0 3000 3500"/);
  const phone = mockups.PHONE_MOCKUP;
  assert.equal(phone.product, "Phone");
  assert.equal(phone.svgUrl, "/editor/mockups/2d/phone-cover.svg");
  assert.deepEqual(Object.keys(phone.panels).sort(), ["back-body", "front-body"]);
  for (const id of ["front-body", "back-body"]) {
    const panel = phone.panels[id];
    assert.ok(panel, `${id} panel`);
    assert.match(phoneSvg, new RegExp(`id="${id}"`));
    assert.ok(phoneSvg.includes(panel.path), `${id} path comes from the SVG mockup`);
    assert.equal(panel.artwork.x, panel.bounds.x, `${id} artwork starts at the panel's left edge`);
    assert.equal(
      panel.artwork.y + 1200 / 2,
      panel.bounds.y + panel.bounds.height / 2,
      `${id} artwork canvas is centred on the panel`,
    );
    assert.equal(panel.artwork.scaleX, 1);
    assert.equal(panel.artwork.scaleY, 1);
  }
  assert.deepEqual(phone.panels["back-body"].bounds, { x: 1700, y: 700, width: 1000, height: 2100 });
  assert.deepEqual(phone.panels["front-body"].bounds, { x: 300, y: 700, width: 1000, height: 2100 });
});

test("a full-canvas placement maps onto the phone back panel without distortion", () => {
  const { mockupPlacementFrame } = loadModule("apps/web/src/lib/mockup-transform.ts");
  const panel = mockups.PHONE_MOCKUP.panels["back-body"];
  const frame = mockupPlacementFrame(
    { bounds: { x: 0, y: 0, width: 1000, height: 1200 }, offsetX: 0, offsetY: 0, scale: { x: 1, y: 1 }, rotation: 0 },
    panel.artwork,
  );
  assert.equal(frame.center.x, 2200);
  assert.equal(frame.center.y, 1750);
  assert.equal(frame.width, 1000);
  assert.equal(frame.height, 1200);
});

test("the phone case gradient is taken from the SVG mockup", () => {
  const stops = mockups.PHONE_MOCKUP.caseGradient;
  assert.equal(stops.length, 3);
  assert.deepEqual(stops.map((stop) => stop.color), ["#eef1f4", "#d5dade", "#b7bec4"]);
  assert.match(component, /config\.caseGradient/);
});

test("front and back panels map to the same extruded body from their own centres", () => {
  const { svgPanelModelPlacement } = mockups;
  const front = mockups.PHONE_MOCKUP.panels["front-body"];
  const back = mockups.PHONE_MOCKUP.panels["back-body"];
  const frameFor = (panel) => ({
    center: { x: panel.bounds.x + panel.bounds.width / 2, y: panel.bounds.y + panel.bounds.height / 2 },
    width: 1000,
    height: 1200,
    rotation: 0,
  });
  const frontPlacement = svgPanelModelPlacement("front-body", frameFor(front), front.bounds, 0.001, 0.03);
  const backPlacement = svgPanelModelPlacement("back-body", frameFor(back), back.bounds, 0.001, 0.03);
  assert.equal(Math.abs(frontPlacement.position.x), 0);
  assert.equal(Math.abs(backPlacement.position.x), 0);
  assert.equal(Math.abs(frontPlacement.position.y), 0);
  assert.equal(Math.abs(backPlacement.position.y), 0);
  assert.ok(frontPlacement.position.z < 0, "front face sits at -Z");
  assert.ok(backPlacement.position.z > 0, "back face sits at +Z");
  assert.equal(frontPlacement.facing, Math.PI);
  assert.equal(backPlacement.facing, 0);
  assert.equal(frontPlacement.width, 1);
  assert.equal(frontPlacement.height, 1.2);

  // The front is viewed from -Z, so the panel's right edge must land on model -X (screen right).
  const rightEdge = { ...frameFor(front), center: { x: front.bounds.x + front.bounds.width, y: frameFor(front).center.y } };
  assert.ok(svgPanelModelPlacement("front-body", rightEdge, front.bounds, 0.001, 0.03).position.x < 0);
  const backRightEdge = { ...frameFor(back), center: { x: back.bounds.x + back.bounds.width, y: frameFor(back).center.y } };
  assert.ok(svgPanelModelPlacement("back-body", backRightEdge, back.bounds, 0.001, 0.03).position.x > 0);
});

test("the artwork texture is rasterised sharply but capped", () => {
  const { artworkTextureDocument } = loadModule("apps/web/src/lib/glb-panel-mapping.ts");
  const big = artworkTextureDocument("<g/>", { x: 0, y: 0, width: 1000, height: 1200 });
  const bigDims = [...big.matchAll(/width="(\d+)" height="(\d+)"/g)][0];
  assert.equal(Number(bigDims[1]), 1707);
  assert.equal(Number(bigDims[2]), 2048);
  const small = artworkTextureDocument("<g/>", { x: 0, y: 0, width: 300, height: 100 });
  const smallDims = [...small.matchAll(/width="(\d+)" height="(\d+)"/g)][0];
  assert.equal(Number(smallDims[1]), 900);
  assert.equal(Number(smallDims[2]), 300);
});

test("the 3D phone model is built from the SVG paths instead of a GLB", () => {
  const phone = mockups.PHONE_MOCKUP;
  assert.equal(phone.modelUrl, undefined);
  assert.match(component, /import \{ SVGLoader \} from "three\/examples\/jsm\/loaders\/SVGLoader\.js"/);
  assert.match(component, /new THREE\.ExtrudeGeometry\(shapes/);
  assert.match(component, /documentSvg\.getElementById\("back-body"\)/);
  assert.match(component, /config\.panels\[placement\.panel\]/);
  assert.match(component, /mockupPlacementFrame\(placement, panel\.artwork\)/);
  assert.match(component, /artworkTextureDocument\(inlined, placement\.bounds\)/);
  assert.match(component, /<SvgPathGarmentSurface rotation=\{rotation\} config=\{config\} onError=\{onModelError\} placements=\{shirtPlacements\} \/>/);
});

test("the live artwork prints on the panel the mockup file declares", () => {
  // A phone case prints on its back: the built-in definition lists front-body first, so a plain
  // `panels.find(front)` answer sent the artwork to a panel with no print plane and the case
  // rendered blank. The panel with a print area wins.
  const phoneBackOnly = { ...mockups.PHONE_MOCKUP, printAreas: mockups.PHONE_MOCKUP.printAreas.filter((area) => area.side === "back") };
  assert.equal(mockups.liveMockupPanel(phoneBackOnly), "back-body");
  assert.equal(mockups.liveMockupPanel(mockups.PHONE_MOCKUP), "front-body", "a file with a front print area keeps it");
  assert.match(component, /const printPanel = liveMockupPanel\(config\)/);
  assert.match(component, /data-product-3d-panel=\{printPanel\}/);
});

test("the product page's 3D card reads the mockup file, not just the built-in definition", () => {
  assert.match(component, /const baseConfig = useMemo\(\(\) => editorMockupFor\(product, variant\), \[product, variant\]\)/);
  assert.match(component, /const config = useEditorMockupConfig\(baseConfig\)/);
});

test("the T-shirt keeps its authored GLB and four SVG panels", () => {
  assert.match(component, /const TSHIRT_MOCKUP: EditorMockupDefinition = \{/);
  assert.match(component, /svgUrl: EDITOR_TSHIRT_MOCKUP_SVG_URL/);
  assert.match(component, /modelUrl: EDITOR_TSHIRT_MODEL_URL/);
  assert.match(component, /modelFallback: EDITOR_TSHIRT_MODEL_FALLBACK/);
  // The product's R2 pack overrides the built-in file URLs; the built-in definition is the fallback.
  // The order (pack → shipped shelf → SVG surface) lives in one resolver, not in the component.
  assert.match(component, /const base = EDITOR_MOCKUPS\[product\] \?\? TSHIRT_MOCKUP/);
  assert.match(component, /resolveAssetPack\(\{/);
  assert.match(component, /builtin: \{ mockupUrl: base\.svgUrl, modelUrl: base\.modelUrl \?\? null, modelFallback: base\.modelFallback \?\? null \}/);
  assert.doesNotMatch(component, /r2AssetsFor\(/);
});

test("the editor selects the mockup by product and drops panels the product does not have", () => {
  assert.match(canvas, /const mockupDefinition = useMemo\(\(\) => editorMockupFor\(product, cutting\), \[product, cutting\]\)/);
  assert.match(canvas, /const mockupConfig = useEditorMockupConfig\(mockupDefinition\)/);
  assert.match(canvas, /<EditorMockupPreview\s+mode="2d"\s+product=\{product\}/);
  assert.match(canvas, /<EditorMockupPreview mode="3d" product=\{product\}/);
  assert.match(canvas, /current\.filter\(\(placement\) => mockupConfig\.panels\[placement\.panel\]\)/);
  assert.match(component, /const baseConfig = useMemo\(\(\) => editorMockupFor\(product, variant\), \[product, variant\]\)/);
  assert.match(component, /const effectiveConfig = useEditorMockupConfig\(config\)/);
  assert.match(component, /aria-label=\{config\.label\}/);
  assert.match(component, /href=\{config\.svgUrl\}/);
  assert.match(component, /data-editor-mockup-product=\{product\}/);
  assert.match(component, /modelUrl \? \(/, "the resolved model decides between GLB and the extruded surface");
});
