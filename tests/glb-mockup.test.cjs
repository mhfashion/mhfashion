const assert = require("node:assert/strict");
const { readFileSync, statSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const component = readFileSync(path.join(root, "apps/web/src/components/EditorMockupPreview.tsx"), "utf8");
const canvas = readFileSync(path.join(root, "apps/web/src/components/EditorCanvas.tsx"), "utf8");
const svg = readFileSync(path.join(root, "apps/web/public/editor/mockups/2d/tshirtpatten.svg"), "utf8");
const samplePatternSvg = readFileSync(path.join(root, "apps/web/public/editor/mockups/2d/tshirt-pattern-sample.svg"), "utf8");
const glbPath = path.join(root, "apps/web/public/glb/mh-fashion/t-shirt/crew-neck/model.glb");

test("the T-shirt GLB fallback is a valid under-5 MB glTF binary", () => {
  const bytes = readFileSync(glbPath);
  assert.equal(bytes.subarray(0, 4).toString("ascii"), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.ok(statSync(glbPath).size < 5_000_000);
});

test("the live mockup keeps the R2 model URL and local fallback", () => {
  assert.match(component, /mockups\/tshirt\/oversized\/v1\/3d\/garment\.glb/);
  assert.match(component, /glbModelPath\("mh-fashion\/t-shirt\/crew-neck"\)/, "the fallback comes from the GLB shelf");
  assert.match(component, /GLTFLoader/);
});

test("the supplied SVG remains the four-panel source of truth", () => {
  for (const id of ["front-body", "back-body", "left-sleeve", "right-sleeve"]) {
    assert.match(svg, new RegExp(`id=["']${id}["']`));
    assert.match(component, new RegExp(id));
  }
  assert.match(component, /mockups\/tshirt\/oversized\/v1\/2d\/pattern\.svg/);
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
  assert.match(component, /material\.color\.set\(garmentColor\)/);
  assert.doesNotMatch(component, /aria-label="SVG panel mapping source"/);
});

test("the product 3D garment stays centered in its viewer", () => {
  assert.match(component, /camera\.position\.set\(\s*garmentSphere\.center\.x,\s*garmentSphere\.center\.y,\s*garmentSphere\.center\.z \+ Math\.max\(fitDistance, 2\.2\),\s*\)/);
  assert.match(component, /camera\.lookAt\(garmentSphere\.center\)/);
  assert.match(component, /transformOrigin: "center center"/);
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

test("the original GLB garment remains the 3D surface and mirrors every placed layer", () => {
  assert.match(component, /<GLBGarmentSurface rotation=\{rotation\} fitMargin=\{config\.fitMargin\} modelUrl=\{modelUrl\} modelFallback=\{modelFallback\} onError=\{onModelError\} placements=\{shirtPlacements\} garmentColor=\{config\.modelColor\} printAreas=\{config\.printAreas\} clipArea=\{[^}]+\} sampleDesignUrl=\{sampleDesignUrl\} backdrop=\{backdrop\} hidePrintSurface=\{config\.product === "T-Shirt"\} \/>/);
  assert.match(component, /<SvgPathGarmentSurface rotation=\{rotation\} config=\{config\} onError=\{onModelError\} placements=\{shirtPlacements\} \/>/);
  assert.match(component, /nextPlacements\.forEach\(\(placement\) =>/);
  assert.match(component, /new DecalGeometry\(/);
  assert.match(component, /hitMesh/);
  assert.match(component, /hitPoint/);
  assert.match(component, /decal\.name = `svg-artwork-\$\{placement\.id\}`/);
  assert.doesNotMatch(component, /svg-artwork-surface-/);
  assert.doesNotMatch(component, /new THREE\.PlaneGeometry\(projection\.size\.x/);
  assert.match(component, /garment\.add\(decals\)/);
  assert.doesNotMatch(component, /data-editor-3d-placement-mode="connected-svg"/);
});

test("3D artwork decals are driven by the same per-layer placement transform", () => {
  const contract = readFileSync(path.join(root, "apps/web/src/lib/glb-panel-mapping.ts"), "utf8");
  assert.match(contract, /export function projectSvgPlacementToGlb/);
  assert.match(contract, /frame\.rotation/);
  assert.match(component, /mockupPlacementFrame\(placement, artwork\)/);
  assert.match(component, /projectSvgPlacementToGlb\(frame, areaBounds, projectionRegion, modelSize\.z\)/);
  assert.match(component, /inlineArtworkImages\(placement\.artworkSvg\)/);
  assert.match(component, /artworkTextureDocument\(inlined, placement\.bounds\)/);
});

test("GLB artwork projection uses the measured SVG-to-garment mapping", () => {
  const contract = readFileSync(path.join(root, "apps/web/src/lib/glb-panel-mapping.ts"), "utf8");
  assert.match(component, /canonicalizeModel/);
  assert.match(component, /buildGlbPanelRegions/);
  assert.match(component, /measurePanelBounds/);
  assert.match(contract, /export function modelOrientationYaw/);
  assert.match(contract, /export function canonicalizeModel/);
  assert.match(contract, /export function buildGlbPanelRegions/);
  assert.match(contract, /export function artworkTextureDocument/);
  assert.match(contract, /export const MOCKUP_PANEL_BOUNDS/);
  for (const id of ["front-body", "back-body", "left-sleeve", "right-sleeve"]) {
    assert.match(contract, new RegExp(`"${id}":`));
  }
  assert.match(contract, /horizontalAxis/);
  assert.match(contract, /horizontal: \{ from/);
  assert.match(contract, /vertical: \{ top/);
  assert.match(contract, /normal: 1 \| -1/);
  assert.match(contract, /depth: number/);
  assert.doesNotMatch(contract, /surfaceCenter/);
  assert.doesNotMatch(component, /const sourceX = placement\.offsetX \/ 3000/);
  assert.doesNotMatch(component, /const artworkWidth = \(sleeve \?/);
});

test("the GLB is turned so the front faces the camera and the decal follows the surface normal", () => {
  assert.match(component, /const authored = collectMeshGeometry\(meshes, model\)/);
  assert.match(component, /const canonical = canonicalizeModel\(authored, 1\.35, printMesh\)/);
  assert.match(component, /model\.rotation\.y = canonical\.yaw/);
  assert.match(component, /regionsRef\.current = buildGlbPanelRegions\(canonical\)/);
  assert.match(component, /panelBoundsRef\.current = measurePanelBounds\(\)/);
  assert.match(component, /const isBack = projection\.normal < 0/);
  assert.match(component, /raycaster\.intersectObjects\(meshes, false\)/);
  assert.match(component, /new THREE\.Vector3\(0, 0, isBack \? 1 : -1\)/);
});

test("the 3D card rotates on one axis from an in-card icon, not a bottom slider", () => {
  assert.match(component, /data-editor-mockup-rotate-icon="true"/);
  assert.doesNotMatch(component, /3D mockup tilt/);
  assert.doesNotMatch(component, /startPitch/);
  assert.match(component, /garment\.rotation\.order = "YXZ"/);
  assert.doesNotMatch(component, /garment\.rotation\.x = THREE\.MathUtils\.degToRad/);
  assert.match(component, /garment\.rotation\.x = savedGarmentRotationX/);
  assert.match(component, /EDITOR_FIT_MARGIN = 0\.80/);
  assert.match(component, /fitMargin=\{config\.fitMargin\}/);
  assert.doesNotMatch(component, />Rotate<\/span>/);
});

test("decal geometry is built in garment-local space before parent rotation is restored", () => {
  assert.match(component, /const savedGarmentRotationY = garment\.rotation\.y/);
  assert.match(component, /garment\.rotation\.y = 0/);
  assert.match(component, /garment\.updateMatrixWorld\(true\)/);
  assert.match(component, /new THREE\.Raycaster\(\)/);
  assert.match(component, /raycaster\.intersectObjects\(meshes, false\)/);
  assert.match(component, /projection\.surface/);
  assert.match(component, /hitPoint/);
  assert.match(component, /new DecalGeometry\(/);
  assert.match(component, /hitMesh/);
  assert.match(component, /garment\.rotation\.y = savedGarmentRotationY/);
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
