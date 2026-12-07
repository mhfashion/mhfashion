const assert = require("node:assert/strict");
const { readFileSync, statSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const component = readFileSync(path.join(root, "apps/web/src/components/EditorMockupPreview.tsx"), "utf8");
const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
const svg = readFileSync(path.join(root, "apps/web/public/editor/mockups/2d/tshirtpatten.svg"), "utf8");
const samplePatternSvg = readFileSync(path.join(root, "apps/web/public/editor/mockups/2d/tshirt-pattern-sample.svg"), "utf8");
const glbPath = path.join(root, "apps/web/public/editor/mockups/3d/tshirt-oversized-base.glb");

test("the legacy T-shirt GLB asset is still a valid under-5 MB glTF binary", () => {
  const bytes = readFileSync(glbPath);
  assert.equal(bytes.subarray(0, 4).toString("ascii"), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.ok(statSync(glbPath).size < 5_000_000);
});

test("the live mockup keeps the R2 SVG URL and local fallback", () => {
  assert.match(component, /mockups\/t%20shirt%20patten\.svg/);
  assert.match(component, /editor\/mockups\/2d\/tshirtpatten\.svg/);
  assert.doesNotMatch(component, /GLTFLoader/);
});

test("the supplied SVG remains the four-panel source of truth", () => {
  for (const id of ["front-body", "back-body", "left-sleeve", "right-sleeve"]) {
    assert.match(svg, new RegExp(`id=["']${id}["']`));
    assert.match(component, new RegExp(id));
  }
  assert.match(component, /mockups\/t%20shirt%20patten\.svg/);
  assert.match(component, /editor\/mockups\/2d\/tshirtpatten\.svg/);
});

test("the sample pattern SVG exposes the four GLB mapping panel IDs", () => {
  assert.match(samplePatternSvg, /viewBox="0 0 3000 3500"/);
  for (const id of ["front-body", "back-body", "left-sleeve", "right-sleeve"]) {
    assert.match(samplePatternSvg, new RegExp(`id="${id}"`));
    assert.match(samplePatternSvg, new RegExp(`data-panel-role="${id}"`));
    assert.match(samplePatternSvg, new RegExp(`id="${id}"[\\s\\S]*?data-print-area="true"`));
  }
});

test("the 3D card follows the canvas ratio and does not render panel-name badges", () => {
  assert.match(component, /aspect-\[5\/6\]/);
  assert.match(component, /SVG_MOCKUP_COLOR = "#ED1E24"/);
  assert.match(component, /garmentColor = SVG_MOCKUP_COLOR/);
  assert.match(component, /color: garmentColor/);
  assert.doesNotMatch(component, /aria-label="SVG panel mapping source"/);
});

test("the product 3D garment stays centered in its viewer", () => {
  assert.match(component, /camera\.position\.set\(sphere\.center\.x, sphere\.center\.y, sphere\.center\.z \+ Math\.max\(fitDistance, 2\.2\)\)/);
  assert.match(component, /camera\.lookAt\(sphere\.center\)/);
  assert.match(component, /transformOrigin: "center center"/);
});

test("the 3D scene is not rebuilt by rotation, zoom or an inline error callback", () => {
  assert.match(component, /const onErrorRef = useRef\(onError\)/);
  assert.match(component, /onErrorRef\.current = onError/);
  assert.match(component, /onErrorRef\.current\(\)/);
  assert.match(component, /\}, \[config, garmentColor, rebuildArtwork\]\);/);
  assert.match(component, /const handleModelError = useCallback\(\(\) => setModelFailed\(true\), \[\]\)/);
});

test("canvas drops create a separate snapshot and placement for each dragged layer", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  const layers = readFileSync(path.join(root, "apps/web/src/components/EditorArtworkLayers.tsx"), "utf8");
  const exporter = readFileSync(path.join(root, "apps/web/src/lib/design-export.ts"), "utf8");
  assert.match(layers, /data-editor-artwork-layer-id=\{layer\.id\}/);
  assert.match(exporter, /serializeArtworkLayerSvg\(svg: SVGSVGElement \| null, layerId: string, sourceOffset\?/);
  assert.match(canvas, /Object\.keys\(drag\.origin\)\.flatMap\(\(layerId\) =>/);
  assert.match(canvas, /serializeArtworkLayerSvg\(exportSvgRef\.current, layerId, sourceOffset\)/);
  assert.match(canvas, /setMockupArtworkPlacements\(\(current\) => \[\.\.\.current, \.\.\.placements\]\)/);
});

test("a successful SVG drop preserves the source Canvas offset and snapshots its original transform", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  const exporter = readFileSync(path.join(root, "apps/web/src/lib/design-export.ts"), "utf8");
  assert.match(canvas, /mockupPlacementAtPointer\(event\.clientX, event\.clientY, layerId, drag\.origin\[layerId\]\)/);
  assert.match(canvas, /serializeArtworkLayerSvg\(exportSvgRef\.current, layerId, sourceOffset\)/);
  assert.match(canvas, /transformedMockupBounds\(layer, sourceOffset\)/);
  assert.match(canvas, /setCanvasLayerTransforms\(\(current\) => \(\{ \.\.\.current, \.\.\.drag\.origin \}\)\)/);
  assert.match(exporter, /sourceOffset\?: \{ x: number; y: number \}/);
  assert.match(exporter, /translate\(\$\{sourceOffset\.x\} \$\{sourceOffset\.y\}\)/);
});

test("deleting a selected mockup placement leaves its Canvas source and other placements intact", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  assert.match(canvas, /data-editor-mockup-delete="true"/);
  assert.match(canvas, /<span>Delete placement<\/span>/);
  assert.match(canvas, /setMockupArtworkPlacements\(\(current\) => current\.filter\(\(placement\) => placement\.id !== selectedMockupPlacementId\)\)/);
  assert.match(canvas, /rememberLayerSnapshot\(\);\s*setMockupArtworkPlacements/);
  assert.doesNotMatch(canvas.match(/function deleteSelectedMockupPlacement\(\) \{([\s\S]*?)\n  \}/)?.[1] ?? "", /deleteEditorLayer|setLayers/);
});

test("Mockup options do not add a separate placed-artwork picker", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  assert.doesNotMatch(canvas, /data-editor-mockup-placement-list|Placed artwork/);
});

test("SVG and 3D Mockup cards have independent close controls", () => {
  assert.match(canvas, /data-editor-mockup-close="svg"/);
  assert.match(canvas, /aria-label="Close SVG mockup"/);
  assert.match(canvas, /setMockupOpen\(false\)/);
  assert.match(canvas, /data-editor-mockup-close="3d"/);
  assert.match(canvas, /aria-label="Close 3D mockup"/);
  assert.match(canvas, /setMockup3DOpen\(false\)/);
  assert.match(canvas, /\{mockup3DOpen && \(\s*<section[\s\S]*?aria-label="3D mockup preview"/);
  assert.match(canvas, /onPointerDown=\{\(event\) => event\.stopPropagation\(\)\}[\s\S]*?data-editor-mockup-close=/);
});

test("the 3D mockup is the SVG panels extruded into a garment, not a projected decal", () => {
  assert.match(component, /<SvgPathGarmentSurface rotation=\{rotation\} config=\{config\} onError=\{onModelError\} placements=\{placements\} garmentColor=\{config\.modelColor\} \/>/);
  assert.match(component, /extrudeSvgPanel\(panel\.path/);
  assert.match(component, /new THREE\.ExtrudeGeometry\(shapes/);
  assert.match(component, /nextPlacements\.forEach\(\(placement\) =>/);
  assert.doesNotMatch(component, /new DecalGeometry\(/);
  assert.doesNotMatch(component, /Raycaster/);
  assert.match(component, /const name = `svg-artwork-\$\{placement\.id\}`/);
  assert.match(component, /plane\.name = name/);
  assert.match(component, /group\.add\(plane\)/);
  assert.match(component, /garment\.add\(group\)/);
});

test("3D artwork planes use the same per-layer placement frame as the SVG mockup", () => {
  assert.match(component, /mockupPlacementFrame\(placement, artwork\)/);
  assert.match(component, /svgModelPlacementFor\(panel\.bounds, frame, layout\)/);
  assert.match(component, /inlineArtworkImages\(placement\.artworkSvg\)/);
  assert.match(component, /artworkTextureDocument\(inlined, placement\.bounds\)/);
  assert.match(component, /frameArtworkPlane\(plane, modelPlacement\)/);
  // A drag re-frames the plane instead of reloading its texture, so the print never blanks.
  assert.match(component, /existing\.userData\.artworkKey === artworkKey/);
  assert.match(component, /disposeArtworkPlane\(current\)/);
});

test("the 3D assembly is built from the product's own SVG panel paths", () => {
  const assembly = readFileSync(path.join(root, "apps/web/src/lib/svg-model.ts"), "utf8");
  assert.match(component, /buildSvgModelAssembly\(config\)/);
  assert.match(assembly, /export function buildSvgModelAssembly/);
  assert.match(assembly, /export function svgModelPlacementFor/);
  assert.match(assembly, /SVG_MODEL_TARGET_HEIGHT/);
  assert.match(assembly, /SVG_MODEL_DEPTH_RATIO/);
  assert.match(assembly, /defaultPanel/);
  for (const id of ["front-body", "back-body", "left-sleeve", "right-sleeve"]) {
    assert.match(assembly, new RegExp(id));
  }
  assert.doesNotMatch(component, /const sourceX = placement\.offsetX \/ 3000/);
  assert.doesNotMatch(component, /const artworkWidth = \(sleeve \?/);
});

test("every panel is extruded and placed at its own face", () => {
  assert.match(component, /geometry\.rotateX\(Math\.PI\)/);
  assert.match(component, /group\.name = `svg-panel-\$\{panelId\}`/);
  assert.match(component, /group\.position\.set\(layout\.position\.x, layout\.position\.y, layout\.position\.z\)/);
  assert.match(component, /group\.rotation\.y = layout\.facing/);
  assert.match(component, /svgModelPlacementFor\(panel\.bounds, frame, layout\)/);
});

test("the 3D card rotates on one axis from an in-card icon, not a bottom slider", () => {
  assert.match(component, /data-editor-mockup-rotate-icon="true"/);
  assert.doesNotMatch(component, /3D mockup tilt/);
  assert.doesNotMatch(component, /startPitch/);
  assert.match(component, /garment\.rotation\.order = "YXZ"/);
  assert.doesNotMatch(component, /garment\.rotation\.x = THREE\.MathUtils\.degToRad/);
  assert.match(component, /garment\.rotation\.y = THREE\.MathUtils\.degToRad\(viewRef\.current\.rotation\)/);
  assert.match(component, /EDITOR_FIT_MARGIN = 1/);
  assert.match(component, /config\.fitMargin/);
  assert.doesNotMatch(component, />Rotate<\/span>/);
});

test("artwork planes are children of the panel group, so they follow its position and facing", () => {
  assert.match(component, /const group = garment\.getObjectByName\(`svg-panel-\$\{placement\.panel\}`\)/);
  assert.match(component, /frameArtworkPlane\(plane, modelPlacement\)/);
  assert.match(component, /plane\.position\.set\(placement\.position\.x, placement\.position\.y, placement\.position\.z\)/);
  assert.match(component, /group\.add\(plane\)/);
  assert.doesNotMatch(component, /savedGarmentRotation/);
  assert.doesNotMatch(component, /DecalGeometry/);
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
  assert.match(component, /placements\.filter\(\(placement\) => config\.panels\[placement\.panel\]\)\.map\(\(placement\) =>/);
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

test("placed SVG artwork stays visible above the garment when it extends beyond the Print Area", () => {
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  const transform = readFileSync(path.join(root, "apps/web/src/lib/mockup-transform.ts"), "utf8");
  const svgSurface = component.slice(component.indexOf("function MockupSvgSurface"), component.indexOf("function TShirtFace"));
  assert.match(canvas, /path\?\.isPointInFill\(point\)/);
  assert.doesNotMatch(svgSurface, /clipPath/);
  assert.ok(svgSurface.indexOf("dangerouslySetInnerHTML") > svgSurface.indexOf("<image"), "placed artwork is painted after the garment SVG image");
  assert.match(component, /data-editor-mockup-panel-path=\{panel\}/);
  const unclippedHitTargets = component.indexOf("data-editor-mockup-artwork-hit=\"true\"");
  assert.ok(unclippedHitTargets > component.indexOf("data-editor-mockup-panel-path"), "hit targets are rendered after the overlay path groups");
  assert.match(canvas, /clampMockupPlacementOffset\(/);
  assert.match(transform, /3000 - baseCenter\.x/);
  assert.match(transform, /3500 - baseCenter\.y/);
});

test("the SVG Print Area path data remains the source of truth for drop acceptance", () => {
  const normalize = (value) => value.replace(/\s+/g, "").trim();
  for (const id of ["front-body", "back-body", "left-sleeve", "right-sleeve"]) {
    const sourcePath = svg.match(new RegExp(`<path\\b(?=[^>]*\\bid=["']${id}["'])[^>]*\\bd=["']([^"']+)["'][^>]*>`));
    assert.ok(sourcePath, `source SVG has a path for ${id}`);
    const sourceD = normalize(sourcePath[1]);
    const overlayD = component.match(new RegExp(`\\\"${id}\\\": \\\"([^\\\"]+)\\\"`));
    assert.ok(overlayD, `preview defines the print path for ${id}`);
    assert.equal(normalize(overlayD[1]), sourceD, `${id} preview path exactly matches the source SVG`);
  }
  assert.match(component, /data-editor-mockup-panel-path=\{panel\} d=\{panelDef\.path\}/);
  const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  assert.match(canvas, /path\?\.isPointInFill\(point\)/);
});

test("the 3D workspace node uses the same width as the print canvas", () => {
  assert.match(canvas, /aria-label="Print canvas"[\s\S]*?w-\[min\(18\.25rem,78vw\)\]/);
  const threeDNode = canvas.match(/aria-label="3D mockup preview"[\s\S]*?className={`([^`]+)`}/)?.[1] ?? "";
  assert.match(threeDNode, /w-\[min\(18\.25rem,78vw\)\]/);
});
