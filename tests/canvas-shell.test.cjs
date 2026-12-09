const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");
const ts = require("typescript");
const source = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorCanvas.tsx"), "utf8");
const mockupArtwork = readFileSync(path.join(__dirname, "../apps/web/src/components/MockupArtwork.tsx"), "utf8");
const mockupPreview = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorMockupPreview.tsx"), "utf8");
const toolsBar = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorToolsBar.tsx"), "utf8");
const tierSource = readFileSync(path.join(__dirname, "../apps/web/src/lib/editor-artwork-tiers.ts"), "utf8");
const createRoute = readFileSync(path.join(__dirname, "../apps/web/src/app/create/page.tsx"), "utf8");
const mobileNav = readFileSync(path.join(__dirname, "../apps/web/src/components/MobileBottomNav.tsx"), "utf8");
const header = readFileSync(path.join(__dirname, "../apps/web/src/components/Header.tsx"), "utf8");
const headerBar2 = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorHeaderBar2.tsx"), "utf8");
const attributesLib = readFileSync(path.join(__dirname, "../apps/web/src/lib/editor-attributes.ts"), "utf8");
const productGsmSelect = headerBar2.split("function PendingSelect")[0] ?? "";
const layersPanel = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorLayersPanel.tsx"), "utf8");
const adjustmentsPanel = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorAdjustmentsPanel.tsx"), "utf8");
const photoAdjustments = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorPhotoAdjustments.tsx"), "utf8");
const editSidebar = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorEditSidebar.tsx"), "utf8");
const artworkLayers = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorArtworkLayers.tsx"), "utf8");
const transformMath = readFileSync(path.join(__dirname, "../apps/web/src/lib/editor-transform.ts"), "utf8");
const layerPreview = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorLayerPreview.tsx"), "utf8");
const layerModelSource = readFileSync(path.join(__dirname, "../apps/web/src/lib/editor-layers.ts"), "utf8");
const mockupSource = readFileSync(path.join(__dirname, "../apps/web/src/components/MockupArtwork.tsx"), "utf8");
function loadArtworkTiers() {
  const fileName = path.join(__dirname, "../apps/web/src/lib/editor-artwork-tiers.ts");
  const compiled = ts.transpileModule(tierSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName,
  }).outputText;
  const module = { exports: {} };
  new Function("module", "exports", compiled)(module, module.exports);
  return module.exports;
}

test("canvas options retain Show Grid and offer Add Mockup below it", () => {
  assert.match(source, /aria-label="Canvas options"/);
  assert.match(source, /<span>Show Grid<\/span>/);
  assert.match(source, /aria-checked=\{showGrid\}/);
  assert.match(source, /setShowGrid\(\(visible\) => !visible\)/);
  assert.match(source, /<span>Add Mockup<\/span>/);
  assert.match(source, /aria-checked=\{mockupOpen\}/);
  assert.match(source, /setMockupOpen\(\(open\) => !open\)/);
  assert.doesNotMatch(source, /Add Front Mockup|Add Back Mockup|Front Mockup|Back Mockup|<MockupArtwork\b|mockups\.map/i);
  assert.doesNotMatch(source, /type MockupSide|function addMockup|function removeMockup|layerIntersectsPrintArtboard/);
});
test("grid remains optional and the initial view contains only the print canvas", () => {
  assert.match(source, /\{showGrid && \(/);
  assert.match(source, /backgroundSize: "10% 10%"/);
  assert.doesNotMatch(source, /Transparent PNG · Fixed/);
  assert.doesNotMatch(source, /px · \$\{PRINT_CANVAS_SPEC\.resolutionDpi\} DPI/);
  assert.doesNotMatch(source, /R2 image placeholder|mockupVisible|<MockupArtwork\b|mockups\.map/i);
  assert.match(source, /const \[mockupOpen, setMockupOpen\] = useState\(false\)/);
  assert.match(source, /\{mockupOpen && \([\s\S]*?<EditorMockupPreview[\s\S]*?placements=\{mockupArtworkPlacements\}/);
  assert.match(source, /setShowGrid\(\(visible\) => !visible\)[\s\S]*?setMenuOpen\(false\)/);
  assert.match(source, /absolute -right-5 top-1\/2[\s\S]*?h-3\.5 w-3\.5/);
  assert.match(source, /min-w-28 rounded border border-border bg-bg-surface p-0\.5 shadow-lg/);
  assert.doesNotMatch(source, /min-w-44|p-1\.5 shadow-lg/);
  assert.match(source, /gap-1 rounded px-1\.5 py-0\.5 text-left text-\[10px\]/);
  assert.match(source, /<Grid2X2 size=\{11\}/);
  assert.match(source, /rounded-full bg-accent shadow-sm ring-1 ring-accent\/40 hover:bg-accent\/80/);
  assert.match(source, /h-1 w-1 rounded-full bg-accent-foreground/);
  assert.match(source, /backgroundSize: "10% 10%"/g);
  assert.match(source, /flex-col items-center justify-start overflow-auto[\s\S]*md:overflow-visible/);
  assert.match(source, /md:flex-row md:gap-0/);
});
test("the requested SVG mockup and its 3D projection support layer placements and full rotation", () => {
  assert.match(mockupPreview, /EDITOR_TSHIRT_MOCKUP_SVG_URL = "https:\/\/pub-0ad8fb6584684739bddd9da2801df422\.r2\.dev\/mockups\/t%20shirt%20patten\.svg"/);
  assert.match(mockupPreview, /href=\{config\.svgUrl\}/);
  assert.match(source, /setMockup3DOpen\(true\)/);
  assert.match(mockupPreview, /data-editor-mockup-interactive="true"/);
  assert.match(mockupPreview, /aria-label="3D mockup rotation"[\s\S]*?min=\{0\}[\s\S]*?max=\{360\}/);
  assert.match(mockupPreview, /rotateY\(\$\{rotation\}deg\)/);
  assert.match(mockupPreview, /setRotation\(\(\(degrees % 360\) \+ 360\) % 360\)/);
  assert.match(mockupPreview, /<MockupSvgSurface placements=\{placements\}/);
  assert.match(mockupPreview, /placements\.filter\(\(placement\) => config\.panels\[placement\.panel\]\)\.map\(\(placement\) =>/);
  assert.match(source, /closest\("button, input, textarea, select, \[data-editor-mockup-interactive\]"\)/);
});
test("the print canvas remains independently draggable without legacy mockup nodes or connector wires", () => {
  assert.doesNotMatch(source, /Canvas and mockup connections|updateConnectors|mockupSurfaceRefs|<MockupArtwork\b|mockups\.map/i);
  assert.match(source, /onPointerDown=\{\(event\) => startNodeDrag\("Print canvas", event\)\}/);
  assert.match(source, /function startNodeDrag[\s\S]*?event\.currentTarget\.setPointerCapture\(event\.pointerId\)/);
  assert.match(source, /function moveNodeDrag[\s\S]*?setNodePositions\(/);
  assert.match(source, /event\.currentTarget\.setPointerCapture\(event\.pointerId\)/);
  assert.match(source, /style=\{\{ cursor: draggingNode === "Print canvas"[\s\S]*?nodePositions\["Print canvas"\]/);
  assert.match(source, /onPointerDownCapture=\{startPan\}/);
  assert.match(source, /handleViewportWheel/);
});
test("canvas strokes stay on the print canvas with no legacy mockup renderer", () => {
  assert.match(source, /onPointerDown=\{activeTool === "move"/);
  assert.match(source, /function startArtworkStroke[\s\S]*?selectedLayer = layers\.find/);
  assert.match(source, /function startArtworkStroke[\s\S]*?appendLayerStroke\(/);
  assert.match(source, /function moveArtworkStroke[\s\S]*?updateLayerLastStroke\(/);
  assert.match(source, /<ArtworkOverlay[\s\S]*?layers=\{layers\}/);
  assert.doesNotMatch(source, /<MockupArtwork\b|mockupLayers|largeArtworkTierOwner|getArtworkMaxEdgePx|layerIntersectsPrintArtboard/);
  assert.match(source, /function isCanvasEdgeGesture[\s\S]*?return clientX - rect\.left <= edge/);
  assert.match(source, /node === "Print canvas" && event\.target instanceof HTMLCanvasElement && !isCanvasEdgeGesture/);
});
test("compact bottom-center Tools bar exposes requested tools and connected actions", () => {
  assert.match(source, /<EditorToolsBar[\s\S]*?activeTool=\{activeTool\}[\s\S]*?canUndo=\{undoStack\.length > 0\}/);
  assert.match(source, /onToggleCollapsed=\{\(\) => setToolsCollapsed/);
  assert.match(source, /hideOnMobile=\{layersOpen \|\| editSidebarOpen\}/);
  assert.match(toolsBar, /data-testid="editor-tools-bar"/);
  assert.match(toolsBar, /flex-wrap/);
  assert.doesNotMatch(toolsBar, /overflow-x-auto/);
  assert.match(toolsBar, /absolute inset-x-0 bottom-2 z-50 flex justify-center/);
  assert.match(toolsBar, /hideOnMobile \? "max-md:hidden"/);
  assert.match(toolsBar, /rounded-2xl/);
  assert.match(toolsBar, /h-7 w-7/);
  assert.match(toolsBar, /className="pointer-events-auto relative flex w-fit max-w-\[calc\(100vw-16px\)\] items-center gap-1 rounded-2xl border border-border bg-bg-surface\/95 p-1\.5 text-text-primary shadow-lg backdrop-blur"/);
  assert.match(toolsBar, /className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-md outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"/);
  for (const label of ["Move", "Hand tool", "Pencil tool", "Pen tool", "Text tool", "Brush", "Eraser tool", "Shape tools", "Gradient tool", "Undo", "Redo"]) {
    assert.ok(toolsBar.includes(`label: "${label}"`) || toolsBar.includes(`aria-label="${label}"`), `missing ${label}`);
  }
  assert.match(toolsBar, /id: "text"/);
  assert.match(toolsBar, /Pencil tool/);
  assert.match(toolsBar, /id: "pencil"/);
  assert.match(toolsBar, /Pencil/);
  assert.match(toolsBar, /id: "text"/);
  assert.match(toolsBar, /PenTool/);
  assert.match(toolsBar, /shadow-\[0_2px_8px_rgba\(212,255,63,.35\)\]/);
  assert.match(source, /function finishPenPath\(close = false\)/);
  assert.match(source, /function addPenAnchor/);
  assert.match(source, /onDoubleClick=\{\(\) => activeTool === "pen" && finishPenPath\(false\)\}/);
  assert.match(source, /aria-label="Pen path preview"/);
  assert.match(source, /appendEditorShapePaths\(current, selectedLayer\.id/);
  assert.match(source, /Pen path added to \$\{selectedLayer\.name\}/);
  assert.match(source, /selectedPenPaths\.map/);
  assert.match(source, /activeEditingPenPathIndex/);
  assert.match(source, /const activeToolCursor = activeTool === "pen" \? "cursor-crosshair"/);
  assert.match(source, /activeToolCursor\}`/);
  assert.match(source, /function editorToolCursor\(tool: EditorTool\)/);
  assert.match(source, /pen: '<path/);
  assert.match(source, /pencil: '<path/);
  assert.match(source, /shape: '<rect/);
  assert.match(source, /eraser: '<circle cx="12" cy="12" r="7"\/>/);
  assert.match(source, /activeToolCursorStyle/);
  const finishPenPathSource = source.slice(source.indexOf("function finishPenPath"), source.indexOf("function addPenAnchor"));
  assert.doesNotMatch(finishPenPathSource, /setActiveTool\("move"\)/, "Finishing a path keeps the Pen tool active");
  assert.match(source, /const hotspot = "2 2"/);
  assert.match(source, /const fallbackCursor = tool === "pen" \? "crosshair" : "auto"/);
  assert.match(source, /style=\{\{ touchAction: "none", cursor: activeTool === "pen" \? activeToolCursorStyle : undefined \}\}/);
  assert.match(source, /className=\{activeTool === "pen" \? "" : "cursor-crosshair"\}/);
  assert.match(source, /className=\{activeTool === "pen" \? "" : "cursor-move"\}/);
  assert.match(source, /draggedEditorPenAnchor/);
  assert.match(source, /snapEditorPenPoint/);
  assert.match(source, /isNearPenStart/);
  assert.match(source, /isNearPenEnd/);
  assert.match(source, /cornerEditorPenAnchor/);
  assert.match(source, /drag\.corner \? cornerEditorPenAnchor\(drag\.point, point\) : draggedEditorPenAnchor\(drag\.point, point\)/);
  assert.match(source, /corner: event\.altKey/);
  assert.match(source, /event\.key === "Enter"/);
  assert.match(source, /event\.key === "Escape"/);
  assert.match(source, /penKeyHandlerRef/);
  assert.match(source, /data-pen-close-target/);
  assert.match(source, /aria-label="Pen path point controls"/);
  assert.match(source, /r="38" fill="transparent" stroke="transparent" pointerEvents="all"/);
  assert.match(source, /event\.key === "Delete" \|\| event\.key === "Backspace"/);
  assert.match(source, /touchAction: "none"/);
  assert.match(source, /addPenNodeOnPath/);
  const startPenEditDragSource = source.slice(source.indexOf("function startPenEditDrag"), source.indexOf("function movePenEditNode"));
  assert.match(startPenEditDragSource, /window\.addEventListener\("pointermove", moveHandler, true\)/);
  assert.match(startPenEditDragSource, /window\.addEventListener\("pointerup", endHandler, true\)/);
  assert.match(startPenEditDragSource, /window\.addEventListener\("pointercancel", endHandler, true\)/);
  assert.match(source, /function clearPenEditWindowHandlers\(\)/);
  assert.match(source, /aria-label="Pen path editing controls" className="pointer-events-none/);
  assert.match(source, /pointer-events-auto rounded-lg bg-accent/);
  assert.match(source, /Alt-click point to remove/);
  assert.match(source, /aria-label="Pen tool actions"/);
  assert.match(source, /strokeWidth: toolOptions\.pen\.width,/);
  assert.match(source, /dash: penDashArray\(toolOptions\.pen\.style, toolOptions\.pen\.width\)/);
  assert.match(source, /lineJoin: toolOptions\.pen\.join/);
  assert.match(source, /strokeWidth="1\.5" vectorEffect="non-scaling-stroke"/);
  assert.match(source, /data-pen-handle-endpoint="in"/);
  assert.match(source, /data-pen-handle-endpoint="out"/);
  assert.match(source, /activeTool === "pen" && penAnchors.length > 0 && \(/);
  assert.doesNotMatch(source, /Click: corner · drag: curve · Shift: snap · click start: close/);
  assert.match(source, /activeTool === "text"/);
  // The Text tool edits the selected text layer in place and only
  // creates a new text layer when the selection is missing or is not a text layer.
  assert.match(source, /if \(selected\?\.kind === "text"\) \{\n\s+if \(selected\.locked\) \{\n\s+setToolNotice\("Unlock this text layer before editing its text\."\);\n\s+return;\n\s+\}\n\s+setEditingTextLayerId\(selected\.id\);/);
  assert.match(source, /addCanvasTextLayer\(undefined, \{ x: point\.x \* 1000, y: point\.y \* 1200 \}\)/);
  assert.match(editSidebar, /Add Text/);
  assert.match(toolsBar, /role="group" aria-label="Color switch tool"/);
  assert.match(toolsBar, /aria-label="Foreground Color"/);
  assert.match(toolsBar, /aria-label="Background Color"/);
  assert.equal((toolsBar.match(/type="color"/g) ?? []).length, 2);
  // The two default colours live in the shortcuts helper, so D can restore the same pair the editor opens with.
  assert.match(source, /const \[foregroundColor, setForegroundColor\] = useState\(EDITOR_DEFAULT_FOREGROUND\)/);
  assert.match(source, /const \[backgroundColor, setBackgroundColor\] = useState\(EDITOR_DEFAULT_BACKGROUND\)/);

  assert.match(source, /color: foregroundColor/);
  assert.match(source, /foregroundColor=\{foregroundColor\}/);
  assert.match(source, /backgroundColor=\{backgroundColor\}/);
  assert.match(layerModelSource, /color\?: string/);
  assert.match(artworkLayers, /color=\{stroke\.color \?\? "#202124"\}/);
  assert.match(toolsBar, /aria-label=\{collapsed \? "Expand editor tools" : "Collapse editor tools"\}/);
  assert.doesNotMatch(toolsBar, /title=\{collapsed \? "Expand tools" : "Collapse tools"\}/);
  assert.match(toolsBar, /aria-label="Redo"/);
  assert.match(toolsBar, /canRedo/);
  assert.match(source, /redoCanvasAction/);
  assert.match(toolsBar, /Expand editor tools/);
  assert.match(toolsBar, /Collapse editor tools/);
  assert.match(source, /activeTool === "hand" && event\.button === 0/);
  assert.match(source, /activeTool !== "move"/);
  assert.match(source, /function eraseTouchedStrokes\(/);
  assert.match(source, /function beginEraserPass\(/);
  assert.match(source, /function extendEraserPass\(/);
  assert.match(source, /appendLayerErasure\(current, layerId, buildEraserPass\(\[point\]\)\)/);
  assert.match(source, /function undoCanvasAction\(/);
  assert.match(source, /function rememberLayerSnapshot\(/);
  assert.match(layerModelSource, /tool\?: "pen" \| "brush"/);
  assert.match(layerModelSource, /return \{ \.\.\.stroke, points:/);
  assert.match(artworkLayers, /artworkStrokeWidth\(stroke, width\)/);
  assert.match(mockupArtwork, /strokes\.some\(\(stroke\) => stroke\.tool === "brush"\) \? 32 : 18/);
});

test("Shape tool exposes selectable presets, previews gestures, and appends paths to the active layer", () => {
  assert.match(toolsBar, /data-testid="editor-shape-picker"/);
  assert.match(toolsBar, /role="group" aria-label="Shape options"/);
  // The Shape chip beside the bar opens a compact icon-only popover;
  // choosing an option closes the box and the chip keeps the chosen shape's icon.
  assert.match(toolsBar, /const \[shapeMenuOpen, setShapeMenuOpen\] = useState\(false\)/);
  assert.match(toolsBar, /aria-expanded=\{shapeMenuOpen\}/);
  assert.match(toolsBar, /const SelectedShapeIcon = shapeIcons\[selectedShape\]/);
  assert.match(toolsBar, /<SelectedShapeIcon size=\{14\}/);
  assert.match(toolsBar, /onSelectShape\(preset\);\n\s+setShapeMenuOpen\(false\);/);
  assert.match(toolsBar, /data-testid="editor-shape-picker"[\s\S]*?w-max[\s\S]*?grid-cols-3/);
  assert.match(toolsBar, /title=\{EDITOR_SHAPE_LABELS\[preset\]\}/);
  assert.doesNotMatch(toolsBar, /Choose a shape, then drag on the canvas/);
  for (const label of ["Rectangle", "Rounded rectangle", "Ellipse", "Triangle", "Diamond", "Line", "Arrow", "Star", "Hexagon"]) {
    assert.ok(layerModelSource.includes(label), `missing shape choice ${label}`);
  }
  assert.match(source, /function startShapeDrawing/);
  assert.match(source, /activeShapeDragRef/);
  assert.match(source, /type ActiveShapeDrag = \{ pointerId: number; layerId: string/);
  assert.match(source, /data-editor-shape-preview/);
  assert.match(source, /createEditorShapePaths\(shapeDrag\.preset/);
  assert.match(source, /appendEditorShapePaths\(current, shapeDrag\.layerId, paths\)/);
  assert.match(source, /\$\{label\} added to \$\{selectedLayer\.name\}/);
  assert.doesNotMatch(source, /Shape Tool is ready for the upcoming vector-shape pipeline/);
});

test("shape adjustments expose fill, stroke, radius, and effects", () => {
  // Data model: independent fill/stroke channels plus effects, with clamping.
  assert.match(layerModelSource, /export type EditorShapeStyle = \{/);
  assert.match(layerModelSource, /export type EditorShapeLineStyle = "solid" \| "dash" \| "dot"/);
  assert.match(layerModelSource, /export function defaultEditorShapeStyle\(paths: EditorShapePath\[\]\): EditorShapeStyle/);
  assert.match(layerModelSource, /export function normalizeEditorShapeStyle\(input: EditorShapeStyle\): EditorShapeStyle/);
  assert.match(layerModelSource, /export function resolveEditorShapeStyle\(shape: EditorShapeContent\): EditorShapeStyle/);
  assert.match(layerModelSource, /export function updateEditorShapeStyle\(/);
  assert.match(layerModelSource, /export function roundEditorShapePath\(d: string, radius: number\): string/);
  assert.match(layerModelSource, /shadow: \{ enabled: false, color: "#000000"/);
  assert.match(layerModelSource, /glow: \{ enabled: false, color: "#d4ff3f"/);
  // A new shape seeds its style from its geometry so the panel never shows empty values.
  assert.match(layerModelSource, /const style = layer\.shape\?\.style \?\? defaultEditorShapeStyle\(nextPaths\)/);
  // Renderer: style drives fill/stroke/dash/filter and corner rounding.
  assert.match(layerPreview, /shapeStyle\?: EditorShapeStyle \| null/);
  assert.match(layerPreview, /shapeDash/);
  assert.match(layerPreview, /feDropShadow/);
  assert.match(layerPreview, /data-editor-shape-style=\{shapeStyle \? "true" : undefined\}/);
  assert.match(layerPreview, /roundEditorShapePath\(path\.d, shapeStyle\.cornerRadius\)/);
  // Panel: a Shape section with fill/stroke/line-style/radius and the two effects.
  assert.match(adjustmentsPanel, /title="Shape"/);
  assert.match(adjustmentsPanel, /aria-label="Shape fill color"/);
  assert.match(adjustmentsPanel, /aria-label="Shape stroke color"/);
  assert.match(adjustmentsPanel, /ariaLabel="Shape stroke width"/);
  assert.match(adjustmentsPanel, /ariaLabel="Shape corner radius"/);
  assert.match(adjustmentsPanel, /aria-label="Toggle shape drop shadow"/);
  assert.match(adjustmentsPanel, /aria-label="Toggle shape glow"/);
  assert.match(adjustmentsPanel, /onUpdateShapeStyle\(\{ strokeStyle: style \}\)/);
  // Canvas: the live preview uses the target layer's style and update handler is wired.
  assert.match(source, /const previewStyle = targetShape\?\.style \?\? defaultEditorShapeStyle\(previewPaths\)/);
  assert.match(source, /function updateSelectedShapeStyle\(update: Partial<EditorShapeStyle>\)/);
  assert.match(source, /onUpdateShapeStyle=\{updateSelectedShapeStyle\}/);
});

test("the Gradient tool draws, re-aims, and edits gradient layers", () => {
  // The drag handler creates or re-aims a gradient layer and holds the tool preset.
  assert.match(source, /function startGradientDrawing\(event: React\.PointerEvent<HTMLElement>\)/);
  assert.match(source, /createEditorGradientLayer\(id, `Gradient \$\{label\}`, gradient\)/);
  assert.match(source, /setEditorLayerGradient\(current, drag\.layerId!, gradient\)/);
  assert.match(source, /editorGradientFromToolSettings\(toolOptions\.gradient\)/);
  // A live preview overlay draws during the drag, and a tap still drops a gradient.
  assert.match(source, /data-editor-gradient-preview=\{preview\.type\}/);
  assert.match(source, /function gradientWithAxis\(drag: ActiveGradientDrag, end: Point\): EditorGradient/);
  // The tool is routed from pointer-down, not refused.
  assert.match(source, /if \(activeTool === "gradient"\) \{\n\s+startGradientDrawing\(event\);\n\s+return;/);
  // A gradient layer fills the whole canvas and is drawn by the shared preview.
  assert.match(source, /if \(layer\.gradient\) return \{ x: 0, y: 0, width: 1000, height: 1200 \}/);
  assert.match(artworkLayers, /gradient=\{layer\.gradient\}/);
  assert.match(mockupSource, /Boolean\(layer\.gradient\)/);
  // The preview renders each gradient shape: linear, reflected, radial, angle, diamond.
  assert.match(layerPreview, /data-editor-gradient-layer=\{gradient\.type\}/);
  assert.match(layerPreview, /gradient\.type === "reflected"/);
  assert.match(layerPreview, /editorGradientConicWedges\(gradient\)/);
  assert.match(layerPreview, /editorGradientDiamondFacets\(gradient\)/);
  // The Adjustments panel exposes tool shape/preset pickers and a stop editor.
  assert.match(adjustmentsPanel, /function GradientOptions\(\{ value, onChange, selectedGradient, onUpdateSelectedGradient \}/);
  assert.match(adjustmentsPanel, /aria-label="Gradient shape"/);
  assert.match(adjustmentsPanel, /aria-label="Gradient preset"/);
  assert.match(adjustmentsPanel, /function GradientEditor\(\{ gradient, onChange \}/);
  assert.match(adjustmentsPanel, /aria-label="Gradient stop handles"/);
  assert.match(adjustmentsPanel, /aria-label="Add gradient stop"/);
  assert.match(source, /onUpdateGradient=\{updateSelectedGradient\}/);
});

test("a phone opens a tool's options as a bottom sheet, one box at a time (E21 item 10)", () => {
  const panel = adjustmentsPanel;
  // The sheet is chosen by a media query, not a guessed width, and read without an effect.
  assert.match(panel, /const PHONE_SHEET_QUERY = "\(max-width: 767px\)";/);
  assert.match(panel, /useSyncExternalStore\(/);
  assert.match(panel, /data-adjustments-sheet=\{phoneSheet \? "true" : undefined\}/);
  assert.match(panel, /data-dock-side=\{phoneSheet \? "bottom" : "right"\}/);
  // It is a flow child under the viewport, so the viewport shrinks and the canvas is never covered.
  assert.match(panel, /relative z-40 flex max-h-\[32vh\] w-full min-h-0 shrink-0 flex-col/);
  assert.match(panel, /rounded-t-2xl border-t/);
  assert.match(source, /relative flex min-h-0 flex-1 flex-col/);
  assert.match(source, /max-md:relative max-md:inset-auto max-md:min-h-0 max-md:flex-1/);
  // It stops above the floating tools bar, whose measured inset the canvas hands over.
  assert.match(panel, /style=\{phoneSheet \? \{ marginBottom: sheetOffset \} : \{ width: PANEL_WIDTH \}\}/);
  assert.match(source, /sheetOffset=\{toolsBarInset\}/);
  assert.match(source, /setToolsBarInset\(columnRect && barRect\.height > 0 \? Math\.max\(0, Math\.round\(columnRect\.bottom - barRect\.top\)\) : 0\)/);
  assert.ok(source.includes("if (wanted > 0) viewport.scrollBy({ top: wanted });"), "the canvas is scrolled back into the room the sheet leaves");
  // A grab handle and a 44 px close button, and no floating return arrow on top of the canvas.
  assert.match(panel, /h-1 w-10 rounded-full bg-border/);
  assert.match(panel, /aria-label="Close adjustments sheet"/);
  assert.ok(panel.includes('{!(open && phoneSheet) && <button type="button" aria-label={open ? "Return to Layers"'), "the docked return arrow is hidden while the sheet is open");
  // One box at a time: the sections stay an accordion, so opening one closes the last.
  assert.match(panel, /const \[openSection, setOpenSection\] = useState\("Tool Options"\);/);
  assert.match(panel, /open=\{openSection === "Tool Options"\}/);
});

test("drawing tools are inert on photo layers and the tools bar disables them", () => {
  // Canvas guard: a selected photo layer blocks paint/pen/shape/gradient/eraser.
  assert.match(source, /const DRAWING_TOOLS: EditorTool\[\] = \["brush", "pencil", "pen", "shape", "gradient", "eraser"\]/);
  assert.match(source, /if \(activeLayer\?\.kind === "image" && DRAWING_TOOLS\.includes\(activeTool\)\)/);
  assert.match(source, /Photo layers are adjusted in the Photo Adjustments panel; drawing tools are off for photos\./);
  // Tool selection also falls back to Move for a photo layer.
  assert.match(source, /if \(selected\?\.kind === "image" && DRAWING_TOOLS\.includes\(tool\)\) \{\n\s+setActiveTool\("move"\)/);
  // Tools bar greys out the drawing tools and passes the flag through.
  assert.match(source, /drawingToolsDisabled=\{selectedLayer\?\.kind === "image"\}/);
  assert.match(toolsBar, /drawingToolsDisabled\?: boolean/);
  assert.match(toolsBar, /const disabled = drawingToolsDisabled && \(id === "brush"/);
  assert.match(toolsBar, /disabled=\{disabled\}/);
  assert.match(toolsBar, /Drawing tools are off for photo layers/);
});

test("the active Editor mounts the supplied SVG mockup only when requested", () => {
  assert.doesNotMatch(source, /import\s+MockupArtwork\b|<MockupArtwork\b|mockups\.map|Add Front Mockup|Add Back Mockup/);
  assert.match(source, /\{mockupOpen && \([\s\S]*?<EditorMockupPreview[\s\S]*?placements=\{mockupArtworkPlacements\}/);
  assert.match(source, /aria-label="SVG mockup preview"/);
  assert.match(source, /<ArtworkOverlay[\s\S]*?layers=\{layers\}/);
  assert.match(source, /aria-label="Print canvas"/);
});
test("a layer can be dragged outside the print canvas and back inside", () => {
  // Move, resize and rotate map the pointer without clamping to the print area, so a layer
  // is not stuck at the canvas edge.
  assert.match(source, /function toCanvasPointUnclamped\([\s\S]*?x: \(clientX - rect\.left\) \/ rect\.width,[\s\S]*?y: \(clientY - rect\.top\) \/ rect\.height,/);
  assert.match(source, /function beginLayerDrag[\s\S]*?const start = toCanvasPointUnclamped\(event\.clientX, event\.clientY\)/);
  assert.match(source, /function moveCanvasArtwork[\s\S]*?const point = toCanvasPointUnclamped\(event\.clientX, event\.clientY\)/);
  assert.match(source, /function startCanvasLayerResize[\s\S]*?toCanvasPointUnclamped\(event\.clientX, event\.clientY\)/);
  assert.match(source, /function resizeCanvasLayer[\s\S]*?toCanvasPointUnclamped\(event\.clientX, event\.clientY\)/);
  assert.match(source, /function startCanvasLayerRotate[\s\S]*?toCanvasPointUnclamped\(event\.clientX, event\.clientY\)/);
  assert.match(source, /function rotateCanvasLayer[\s\S]*?toCanvasPointUnclamped\(event\.clientX, event\.clientY\)/);
  // The drawing tools map the pointer unclamped too, so a stroke can be painted on the
  // pasteboard outside the print area and is not cut off at its border.
  assert.match(source, /function toCanvasPoint\([\s\S]*?x: \(clientX - rect\.left\) \/ rect\.width,[\s\S]*?y: \(clientY - rect\.top\) \/ rect\.height,/);
  assert.match(source, /function startArtworkStroke[\s\S]*?toCanvasPoint\(event\.clientX, event\.clientY\)/);
  assert.doesNotMatch(source, /function toCanvasPoint\([\s\S]{0,400}?Math\.min\(1,/);
  // A generous travel limit keeps a parked layer reachable instead of flinging it out of sight.
  assert.match(source, /const CANVAS_LAYER_TRAVEL_LIMIT = \d+;/);
  assert.match(source, /const limit = CANVAS_LAYER_TRAVEL_LIMIT;[\s\S]*?Math\.max\(-limit, Math\.min\(limit, origin\.x \+ delta\.x\)\)[\s\S]*?Math\.max\(-limit, Math\.min\(limit, origin\.y \+ delta\.y\)\)/);
  // The selection outline itself is draggable, so a layer parked off-canvas can be grabbed.
  // Its press handler also hit-tests, so a layer under the box can still be selected.
  assert.match(source, /data-transform-outline="true" \/>\s*\{moveEnabled && <rect[^>]*onPointerDown=\{onMoveBoxPress\}[^>]*aria-label="Move selected layer"/);
  // The Free Transform box hugs the layer wherever it is, not clamped to the print area.
  // A text layer's box stops on the glyph ink; only strokes/shapes/images get a grab halo.
  assert.match(source, /const halo = textOnly \? 0 : 18;/);
});

test("the text editor grows downward line by line instead of scrolling sideways", () => {
  // Enter used to be swallowed, so multi-line text could not be written at all. The editor
  // is a textarea that grows with its content: each newline adds a line below, and the box
  // follows the glyph ink rather than the taller font line box.
  assert.match(layerModelSource, /export function editorTextLines\(/);
  assert.match(layerModelSource, /export function editorTextMetrics\(/);
  // Ink extents come from the painted glyphs, not the font line box, so the outline hugs
  // all-caps text instead of leaving a band of empty space above and below it.
  assert.match(layerModelSource, /actualBoundingBoxAscent/);
  assert.match(layerModelSource, /const inkTop = inkTops\.length \? Math\.min\(\.\.\.inkTops\) : 0;/);
  assert.match(layerModelSource, /const inkBottom = inkBottoms\.length \? Math\.max\(\.\.\.inkBottoms\) : 0;/);
  // A blank line paints nothing, so it must not stretch the box.
  assert.match(layerModelSource, /filter\(\(\{ metrics \}\) => metrics\.inkAscent > 0 \|\| metrics\.inkDescent > 0\)/);
  // The editor's height is driven by its content, so the caret moves down instead of the
  // text scrolling inside a fixed box. The count must be the *wrapped* line count.
  assert.match(source, /const paintedLines = editorTextLines\(editingText\);/);
  assert.match(source, /const lines = paintedLines\.length;/);
  assert.match(source, /const lineHeight = editingText\.fontSize \* \(editingText\.lineHeight \?\? 1\.2\);/);
});

test("clicking a layer on the artwork selects it, on or off the canvas", () => {
  // Pressing the artwork used to only drag whatever was already selected, so the Layers
  // panel was the single way to pick a different layer. A press now hit-tests the layers
  // top-first and selects the one under the pointer.
  assert.match(source, /function hitTestLayerAt\(point: Point\): string \| null \{/);
  assert.match(source, /for \(const layer of layers\) \{\s*if \(!layer\.visible\) continue;/);
  // The point is mapped back through the layer's own scale/rotate, so a rotated layer is
  // still hit exactly rather than through its axis-aligned box.
  assert.match(source, /function hitTestLayerAt[\s\S]*?rotateTransformPoint\([\s\S]*?-rotation,/);
  assert.match(source, /function hitTestLayerAt[\s\S]*?unrotated\.x \/ \(scale\.x \|\| 1\) \+ pivot\.x/);
  // A press picks, then drags: the pick cannot swallow the drag.
  assert.match(source, /function pickLayerAt\(event: React\.PointerEvent<Element>\) \{/);
  assert.match(source, /const hitId = hitTestLayerAt\(\{ x: point\.x \* 1000, y: point\.y \* 1200 \}\);/);
  assert.match(source, /function pickLayerAt[\s\S]*?selectLayer\(hitId, "artwork", event\.shiftKey\)[\s\S]*?beginLayerDrag\(event, ids\);/);
  assert.match(source, /function startCanvasArtworkPress\(event: React\.PointerEvent<Element>\) \{\s*if \(pickLayerAt\(event\)\) return;\s*if \(activeTool !== "move"\) return;\s*const point = toCanvasPointUnclamped/);
  assert.match(source, /marqueeRef\.current = \{[\s\S]*?setMarqueeBounds\(\{ x: start\.x, y: start\.y, width: 0, height: 0 \}\)/);
  // The canvas surface and the Move-tool pasteboard both go through the pick.
  assert.match(source, /onPointerDown=\{onMovePick\}/);
  assert.match(source, /onMovePick=\{startCanvasArtworkPress\}/);
  assert.match(source, /onPointerDown=\{activeTool === "move"[\s\S]{0,200}?\? startCanvasArtworkPress/);
  // A layer parked outside the print area stays pickable, so the surface grows to the layers.
  assert.match(source, /const artworkPickSurface = useMemo\(\(\) => \{/);
  assert.match(source, /boundsForLayerIds\(layers\.filter\(\(layer\) => layer\.visible\)\.map\(\(layer\) => layer\.id\)\)/);
  // The Text tool picks the text layer under the pointer so the caret lands on it.
  assert.match(source, /if \(activeTool === "text"\) \{[\s\S]*?const hitId = hitTestLayerAt\(\{ x: point\.x \* 1000/);
  // The selected layer's transform box is a solid rect over its whole area. It used to
  // swallow every press inside it, so a layer under the box could only be picked from the
  // Layers panel. The box now hit-tests too: a press on a different layer selects it, and a
  // press on the selection itself still drags it.
  assert.match(source, /function startSelectionBoxPress\(event: React\.PointerEvent<Element>\) \{/);
  assert.match(source, /function startSelectionBoxPress[\s\S]*?if \(hitId && !selectedLayerIds\.includes\(hitId\)\) \{\s*pickLayerAt\(event\);\s*return;\s*\}\s*startCanvasArtworkMove\(event\);/);
  assert.match(source, /onPointerDown=\{onMoveBoxPress\} aria-label="Move selected layer"/);
  assert.match(source, /onMoveBoxPress=\{startSelectionBoxPress\}/);
  assert.match(source, /onMoveBoxPress: \(event: React\.PointerEvent<SVGRectElement>\) => void;/);
});

test("every tool paints outside the print canvas, not just inside it", () => {
  // The drawing tools used to clamp their pointer to the print area, so a stroke started
  // outside the canvas was either ignored (edge-gesture guard) or snapped onto the border.
  // Artwork space now extends onto the pasteboard around the canvas.
  // The eyedropper reads the same surface, so a colour can be picked anywhere the artwork shows.
  assert.match(source, /const CANVAS_OUTSIDE_TOOLS: EditorTool\[\] = \[\.\.\.DRAWING_TOOLS, "text", "eyedropper"\];/);
  assert.doesNotMatch(source, /isCanvasEdgeGesture\(event\.clientX, event\.clientY\)\) return;/);
  // A transparent pasteboard sits behind the canvas and carries the drawing handlers, so a
  // stroke or text click that starts outside the print area still reaches the tool.
  assert.match(source, /data-editor-pasteboard="true"/);
  assert.match(source, /aria-label="Artwork pasteboard"/);
  assert.match(source, /CANVAS_OUTSIDE_TOOLS\.includes\(activeTool\)/);
  // Move reuses the same surface to pick a layer parked off the canvas, so the handlers are
  // chosen per tool instead of hard-coded.
  assert.match(source, /onPointerMove=\{activeTool === "move" \? \(event\) => \{ moveCanvasArtwork\(event\); moveMarquee\(event\); \} : moveArtworkStroke\}/);
  assert.match(source, /onPointerDown=\{activeTool === "move"[\s\S]*?: startArtworkStroke\}/);
  // The surface reaches the whole visible area, not a fixed 96px ring: it is measured from the
  // viewport whenever the layout moves, so a stroke or a text box can start anywhere the user
  // can see. The pointer mapping is unclamped, so the mark lands where it was clicked.
  assert.match(source, /const \[pasteboardRect, setPasteboardRect\] = useState<PasteboardRect \| null>\(null\);/);
  assert.match(source, /const viewportRect = viewportRef\.current\?\.getBoundingClientRect\(\);/);
  assert.match(source, /const coarse = window\.matchMedia\?\.\("\(pointer: coarse\)"\)\.matches === true;/);
  assert.match(source, /const PASTEBOARD_TOUCH_RING_PX = \d+;/);
  assert.match(source, /width: `\$\{pasteboardRect\.width\}%`, height: `\$\{pasteboardRect\.height\}%`/);
  assert.match(source, /const pasteboardSurface = activeTool === "move"/);
  assert.match(source, /style=\{\{\s*\.\.\.pasteboardSurface,/);
  assert.doesNotMatch(source, /-inset-24/);
  assert.match(source, /window\.addEventListener\("resize", schedule\)/);
  assert.match(source, /new ResizeObserver\(schedule\)/);
  assert.match(source, /viewport\?\.addEventListener\("scroll", schedule, \{ passive: true \}\)/);
  // A touch screen keeps a ring instead: a viewport-wide `touch-none` surface would swallow
  // the scroll gesture used to reach the print canvas.
  assert.match(source, /const ring = PASTEBOARD_TOUCH_RING_PX \* zoom;/);
  assert.match(source, /const left = coarse \? Math\.max\(canvasRect\.left - ring, viewportRect\.left\) : viewportRect\.left;/);
  assert.match(source, /const right = coarse \? Math\.min\(canvasRect\.right \+ ring, viewportRect\.right\) : viewportRect\.right;/);
  // It must not double as the workspace node drag handle.
  assert.match(source, /event\.target\.closest\("\[data-editor-pasteboard\]"\)\) return;/);
  // Layer masks and erasure masks are clipped to their own region, so a canvas-sized mask
  // stopped erasing anything painted outside the print area.
  assert.match(artworkLayers, /const ARTWORK_MASK_ORIGIN = -\d+;/);
  assert.match(artworkLayers, /const ARTWORK_MASK_SIZE = \d+;/);
  assert.match(artworkLayers, /<mask[\s\S]*?x=\{ARTWORK_MASK_ORIGIN\}[\s\S]*?width=\{ARTWORK_MASK_SIZE\}/);
  assert.doesNotMatch(artworkLayers, /<rect x="0" y="0" width="1000" height="1200" fill="white" \/>/);
});

test("a parked layer stays reachable instead of hiding under a panel", () => {
  // Editor panels dock over the viewport and swallow pointer events. A layer dragged under one
  // could never be grabbed again, so the move is bounded to the unobstructed strip: off-canvas
  // stays allowed, hidden-behind-a-panel does not.
  assert.match(source, /function canvasDragClamp\(bounds: CanvasBounds \| null\): CanvasDeltaClamp \| null \{/);
  assert.match(source, /document\.querySelectorAll<HTMLElement>\("\[data-dock-side\]"\)[\s\S]*?panel\.getAttribute\("data-dock-side"\) === "left"\) left = Math\.max\(left, panelRect\.right\)[\s\S]*?else right = Math\.min\(right, panelRect\.left\)/);
  // The floating tools bar sits above the panels and covers the same strip.
  assert.match(source, /'\[data-testid="editor-tools-positioner"\]'[\s\S]*?bottom = Math\.min\(bottom, toolsRect\.top\)/);
  // The whole selection box is kept inside the strip, not just the pointer.
  assert.match(source, /minX: toX\(left\) - bounds\.x,[\s\S]*?maxX: toX\(right\) - \(bounds\.x \+ bounds\.width\),[\s\S]*?maxY: toY\(bottom\) - \(bounds\.y \+ bounds\.height\)/);
  // Dragging starts from the clamp captured at pointer-down and applies it to the delta.
  // The clamp is measured from the box of the ids actually being dragged, which is the same
  // set for a plain move and for a click that first switches the selection.
  assert.match(source, /canvasArtworkDragRef\.current = \{ pointerId: event\.pointerId, start, origin, clamp: canvasDragClamp\(boundsForLayerIds\(ids\)\) \};/);
  assert.match(source, /const rawDelta = \{ x: \(point\.x - drag\.start\.x\) \* 1000, y: \(point\.y - drag\.start\.y\) \* 1200 \};[\s\S]*?const delta = clampToCanvasDrag\(rawDelta, drag\.clamp\);/);
  // A panel that opens over a parked layer would cover it, so arrow keys nudge the selection
  // back out; Shift moves in 10-unit steps.
  assert.match(source, /ArrowLeft: \{ x: -step, y: 0 \},[\s\S]*?ArrowRight: \{ x: step, y: 0 \},[\s\S]*?ArrowUp: \{ x: 0, y: -step \},[\s\S]*?ArrowDown: \{ x: 0, y: step \},/);
  assert.match(source, /const step = event\.shiftKey \? 10 : 1;/);
  // A one-line text box is ~24px tall, so the default 15px handle hit radius covered its
  // whole interior and a drag resized instead of moving. The radius is capped to the box.
  assert.match(source, /const handleHitRadiusPx = Math\.min\(15, Math\.max\(5, shortestSide \* 0\.3\)\);/);
});

test("per-layer transforms remain on the print canvas without mockup mirroring", () => {
  assert.match(source, /layerOffsets=\{canvasLayerTransforms\}/);
  assert.match(source, /layerScales=\{canvasLayerScales\}/);
  assert.match(source, /layerOrigins=\{canvasLayerOrigins\}/);
  assert.match(source, /layerRotations=\{canvasLayerRotations\}/);
  assert.doesNotMatch(source, /<MockupArtwork\b|layerIntersectsPrintArtboard|mockupLayers/);
});
test("the large artwork tier transfers between Front and Back and is released at 1500 px", () => {
  const {
    LARGE_ARTWORK_EDGE_PX,
    SMALL_ARTWORK_EDGE_PX,
    claimLargeArtworkTier,
    getArtworkMaxEdgePx,
    reconcileLargeArtworkTier,
    releaseLargeArtworkTier,
  } = loadArtworkTiers();
  let owner = null;

  assert.equal(getArtworkMaxEdgePx("Front Mockup", owner), LARGE_ARTWORK_EDGE_PX);
  assert.equal(getArtworkMaxEdgePx("Back Mockup", owner), LARGE_ARTWORK_EDGE_PX);

  owner = claimLargeArtworkTier(owner, "Front Mockup");
  assert.equal(getArtworkMaxEdgePx("Front Mockup", owner), 3500);
  assert.equal(getArtworkMaxEdgePx("Back Mockup", owner), 1500);

  owner = claimLargeArtworkTier(owner, "Back Mockup");
  assert.equal(getArtworkMaxEdgePx("Front Mockup", owner), 1500);
  assert.equal(getArtworkMaxEdgePx("Back Mockup", owner), 3500);

  owner = reconcileLargeArtworkTier(owner, "Back Mockup", SMALL_ARTWORK_EDGE_PX);
  assert.equal(owner, null);
  assert.equal(getArtworkMaxEdgePx("Front Mockup", owner), LARGE_ARTWORK_EDGE_PX);
  assert.equal(getArtworkMaxEdgePx("Back Mockup", owner), LARGE_ARTWORK_EDGE_PX);

  owner = reconcileLargeArtworkTier(null, "Back Mockup", SMALL_ARTWORK_EDGE_PX + 1);
  assert.equal(owner, "Back Mockup");
  owner = claimLargeArtworkTier(owner, "Front Mockup");
  assert.equal(owner, "Front Mockup");
  assert.equal(getArtworkMaxEdgePx("Front Mockup", owner), 3500);
  assert.equal(getArtworkMaxEdgePx("Back Mockup", owner), 1500);
  owner = reconcileLargeArtworkTier(owner, "Front Mockup", SMALL_ARTWORK_EDGE_PX);
  assert.equal(owner, null);
  assert.equal(getArtworkMaxEdgePx("Front Mockup", owner), LARGE_ARTWORK_EDGE_PX);
  assert.equal(getArtworkMaxEdgePx("Back Mockup", owner), LARGE_ARTWORK_EDGE_PX);

  owner = claimLargeArtworkTier(owner, "Front Mockup");
  owner = releaseLargeArtworkTier(owner, "Front Mockup");
  assert.equal(owner, null);
});

test("phone canvas remains touch-scrollable with mockup rotation excluded from pan capture", () => {
  assert.match(source, /const ring = PASTEBOARD_TOUCH_RING_PX \* zoom/);
  assert.match(source, /const left = coarse \? Math\.max\(canvasRect\.left - ring, viewportRect\.left\) : viewportRect\.left/);
  assert.match(source, /onPointerDownCapture=\{startPan\}/);
  assert.match(source, /onPointerMoveCapture=\{movePan\}/);
  assert.doesNotMatch(source, /data-node-drag-handle|<MockupArtwork\b|mockups\.map/);
  assert.match(source, /\[data-editor-mockup-interactive\]/);
});
test("phone view pan is captured before editing and navigation reserves its measured height", () => {
  assert.match(source, /aria-label="Touch view controls"[\s\S]*?\[@media\(pointer:coarse\)\]:flex/);
  assert.match(source, /aria-label="Pan view" aria-pressed=\{touchPanEnabled\}/);
  assert.match(source, /aria-label="Zoom out"/);
  assert.match(source, /aria-label="Zoom in"/);
  assert.match(source, /aria-label="Reset view"/);
  assert.match(source, /onPointerDownCapture=\{startPan\}/);
  assert.match(source, /onPointerMoveCapture=\{movePan\}/);
  assert.match(source, /onLostPointerCapture=\{endPan\}/);
  assert.match(source, /touchPanEnabled \|\| activeTool === "hand"/);
  assert.match(source, /data-pan-mode=\{\(touchPanEnabled \|\| activeTool === "hand"\) \? "hand" : "scroll"\}/);
  assert.match(source, /spaceHeld \|\| touchPanEnabled \|\| activeTool === "hand"\) \? "cursor-grab"/);
  assert.match(createRoute, /100dvh-var\(--mobile-navigation-height,4rem\)/);
  assert.match(createRoute, /md:h-dvh/);
  assert.match(mobileNav, /setProperty\("--mobile-navigation-height"/);
  assert.match(mobileNav, /new ResizeObserver\(updateHeight\)/);
});

test("Compact Layers panel docks right and controls its functional stack and masks", () => {
  assert.match(source, /const \[layersOpen, setLayersOpen\] = useState\(false\)/);
  assert.match(source, /<EditorLayersPanel[\s\S]*?open=\{layersOpen\}[\s\S]*?onToggle=\{toggleLayersPanel\}[\s\S]*?onAddLayer=\{addLayer\}[\s\S]*?onAddMask=\{createLayerMask\}[\s\S]*?onDeleteLayer=\{deleteLayer\}/);
  assert.match(source, /<div className="relative flex min-h-0 flex-1 flex-col">[\s\S]*?ref=\{viewportRef\}/);
  assert.match(source, /createEditorArtworkLayer\("layer-1", "Layer 1"\)/);
  assert.match(source, /function addLayer\(\)[\s\S]*?setSelectedLayerId\(id\)/);
  assert.match(source, /function createLayerMask\(id: string\)[\s\S]*?setSelectedTarget\("mask"\)/);
  assert.match(source, /function deleteLayer\(id: string\)[\s\S]*?deleteEditorLayer\(layers, id\)/);
  assert.match(layersPanel, /aria-label="Layers panel"/);
  assert.match(layersPanel, /data-dock-side="right"/);
  assert.match(layersPanel, /aria-label="Layers panel title"/);
  assert.match(layersPanel, /role="heading" aria-level=\{2\}/);
  assert.doesNotMatch(layersPanel, /Channels|Paths|Kind|Layers panel menu/);
  assert.match(layersPanel, /h-\[42px\] w-\[42px\][^\"]*rounded-2xl border border-border bg-bg-surface\/95 p-1\.5 text-text-primary shadow-lg backdrop-blur/);
  assert.match(layersPanel, /<span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-md transition-opacity group-hover:opacity-90"/);
  assert.match(layersPanel, /Opacity:/);
  assert.match(layersPanel, /Lock:/);
  assert.match(layersPanel, /Fill:/);
  assert.match(layersPanel, /id="editor-layer-fill"/);
  assert.match(layersPanel, /Fill for \$\{selectedLayer\.name\}/);
  assert.match(layersPanel, /fillOpacity: Number\(event\.target\.value\)/);
  assert.match(layersPanel, /text-\[11px\]/);
  assert.match(layersPanel, /dark:bg-\[#303030\]/);
  assert.match(layersPanel, /aria-label=\{open \? "Collapse Layers panel" : "Expand Layers panel"\}/);
  assert.match(layersPanel, /aria-expanded=\{open\}/);
  assert.match(layersPanel, /style=\{\{ right: open \? PANEL_WIDTH : 0 \}\}/);
  for (const label of ["Add layer", "Rename", "Duplicate", "Delete", "Hide", "Show", "mask", "Move"]) {
    assert.match(layersPanel, new RegExp(label, "i"));
  }
  assert.match(layersPanel, /Group selected layers/);
  assert.match(layersPanel, /Ungroup selected layers/);
  assert.match(layersPanel, /aria-label="Link layers"/);
  assert.match(layersPanel, /onLinkSelected/);
  assert.match(layersPanel, /aria-label="Open Adjustments panel"/);
  assert.match(layersPanel, /onOpenAdjustments/);
  assert.match(source, /function openAdjustments\(\)[\s\S]*?setLayersOpen\(false\)[\s\S]*?setAdjustmentsOpen\(true\)/);
  assert.match(source, /function closeAdjustments\(\)[\s\S]*?setAdjustmentsOpen\(false\)[\s\S]*?setLayersOpen\(true\)/);
  assert.match(layersPanel, /aria-label="Layer list" role="list"/);
  assert.match(layersPanel, /draggable/);
  assert.match(layersPanel, /onMoveLayerToIndex/);
  assert.match(layerModelSource, /export function moveEditorLayerToIndex/);
  assert.match(layersPanel, /Collapse group \$\{layer\.groupId\}/);
  assert.match(layersPanel, /Expand group \$\{layer\.groupId\}/);
  assert.match(layersPanel, /Blend mode for \$\{selectedLayer\.name\}/);
  assert.match(layersPanel, /Opacity for \$\{selectedLayer\.name\}/);
  assert.doesNotMatch(layersPanel, /Mask: black hides|Hide \(black\)|Reveal \(white\)/);
  assert.match(source, /foregroundColor\.toLowerCase\(\) === "#ffffff"/);
  assert.match(source, /resizeHandles = \[/);
  assert.match(source, /top-left/);
  assert.match(source, /bottom-right/);
  assert.match(source, /function layerCanvasBounds\(layer: EditorArtworkLayer\)/);
  assert.match(source, /const selectionBounds = useMemo/);
  assert.match(source, /selectionBounds=\{selectionBounds\}/);
  assert.match(source, /x=\{selectionBounds\.x\}/);
  assert.match(source, /aria-label="Rotate selected layer"/);
  assert.match(source, /transform=\{`rotate\(\$\{transformRotation\}/);
  assert.match(source, /stroke="#4c9dff" strokeWidth="1\.25" vectorEffect="non-scaling-stroke" data-transform-outline/);
  assert.match(source, /data-rotate-handle="true"/);
  assert.match(source, /data-rotate-glyph="true"/);
  assert.doesNotMatch(source, /<line x1=\{\(selectionBounds\.x \+ selectionBounds\.width \/ 2\)\}/);
  assert.match(source, /data-rotation-angle="true"/);
  assert.match(source, /\{displayRotation\}°/);
  // Handles only take presses for the Move tool: a drawing tool must be able to paint under them.
  assert.match(source, /r=\{handleHitRadius\} fill="transparent" pointerEvents=\{moveEnabled \? "auto" : "none"\}/);
  // Handles are a little bigger, keep a constant on-screen size, and reveal a
  // double-headed arrow glyph on hover.
  assert.match(source, /data-resize-glyph="true"/);
  assert.match(source, /function resizeHandleGlyphPath\(angle: number\)/);
  assert.match(source, /const RESIZE_GLYPH_PATHS = \{/);
  assert.match(source, /const handleHitRadiusPx = Math\.min\(15, Math\.max\(5, shortestSide \* 0\.3\)\);/);
  // The rotate circle must not sit on top of the bottom-centre resize handle.
  assert.match(source, /const rotateOffset = Math\.max\(58, \(handleHitRadiusPx \+ rotateHitRadiusPx \+ 10\) \/ unitScale\);/);
  assert.match(source, /cy=\{selectionBounds\.y \+ selectionBounds\.height \+ rotateOffset\}/);
  assert.match(source, /const rotateHitRadiusPx = 17;/);
  assert.match(source, /scale\(\$\{handleBoxScale\}\)/);
  // Every tool shows the matching resize cursor while hovering a handle.
  assert.match(source, /cursor: "cursor-nwse-resize"/);
  assert.match(source, /cursor: "cursor-nesw-resize"/);
  assert.match(source, /cursor: "cursor-ns-resize"/);
  assert.match(source, /cursor: "cursor-ew-resize"/);
  assert.match(source, /className=\{handle\.cursor\}/);
  assert.match(source, /onPointerEnter=\{\(\) => setHoveredHandle\(handle\.key\)\}/);
  assert.match(source, /const \[hoveredHandle, setHoveredHandle\] = useState<string \| null>\(null\)/);
  // The rotate handle keeps its own distinct glyph and a grab cursor.
  assert.match(source, /r=\{rotateHitRadius\} fill="transparent" pointerEvents=\{moveEnabled \? "auto" : "none"\} onPointerDown=\{onRotateStart\} className="cursor-grab"/);
  assert.match(source, /function startCanvasLayerRotate/);
  assert.match(source, /layerRotations/);
  assert.match(source, /freeScale:\s*event\.shiftKey/);
  assert.match(source, /centered:\s*event\.altKey/);
  assert.match(source, /snapEditorRotationDelta\(delta, event\.shiftKey, 15\)/);
  assert.match(source, /const canvasLayerOrigins = useMemo/);
  assert.match(artworkLayers, /scale\(\$\{scale\.x\} \$\{scale\.y\}\)/);
  assert.match(transformMath, /export function getFreeTransformResizeFactors/);
  assert.match(artworkLayers, /<mask[\s\S]*?maskUnits="userSpaceOnUse"/);
  assert.match(artworkLayers, /stroke\.mode === "hide" \? "black" : "white"/);
  assert.match(artworkLayers, /mask=\{layer\.mask !== null \? `url\(#\$\{maskId\}\)` : undefined\}/);
  assert.match(artworkLayers, /mixBlendMode: layer\.blendMode/);
  assert.match(layersPanel, /aria-label="Layer actions"/);
  assert.match(layerModelSource, /export function addLayerMask/);
  assert.match(layerModelSource, /export function groupEditorLayers/);
  assert.match(layerModelSource, /export function ungroupEditorLayers/);
  assert.match(layerModelSource, /export function linkEditorLayers/);
  assert.match(layerModelSource, /export function unlinkEditorLayers/);
  assert.match(layerModelSource, /export function deleteEditorLayer/);
});

test("Adjustment panel groups text controls into compact expandable sections", () => {
  assert.match(adjustmentsPanel, /function Section\(/);
  for (const section of ["Text", "Font", "Style & Alignment", "Effects", "Transform", "Photo", "Appearance"]) {
    assert.ok(adjustmentsPanel.includes(`title=\"${section}\"`), `missing ${section} adjustment section`);
  }
  assert.match(adjustmentsPanel, /aria-label="Search fonts"/);
  assert.match(adjustmentsPanel, /aria-label=\{`Apply text \$\{kind\}`\}/);
  assert.match(adjustmentsPanel, /effect\.kind === "shadow" \? "Text shadow softness"/);
  assert.match(adjustmentsPanel, /aria-label="Text effect stack"/);
  for (const effect of ["shadow", "outline", "glow", "offset", "echo", "extrude", "stripe"]) {
    assert.match(adjustmentsPanel, new RegExp(`kind: "${effect}"`));
  }
  assert.match(adjustmentsPanel, /Move \$\{effect\.kind\} effect up/);
  assert.match(adjustmentsPanel, /Remove \$\{effect\.kind\} effect/);
  assert.match(layerPreview, /data-editor-text-effect/);
  assert.match(layerModelSource, /effects\?: EditorTextEffect\[\]/);
  assert.match(adjustmentsPanel, /aria-label={`Text transform \$\{shape\}`}/);
  assert.match(adjustmentsPanel, /className=\"mb-2 flex items-center justify-center rounded-lg/);
  assert.match(layerModelSource, /textEffect\?: "none" \| "shadow" \| "outline"/);
  assert.match(layerModelSource, /export function applyEditorShapeBuilderOperation/);
  assert.match(layerPreview, /data-editor-text-transform/);
  assert.match(adjustmentsPanel, /<EditorPhotoAdjustments image=\{image\} selectedLayer=\{selectedLayer\}/);
  assert.match(adjustmentsPanel, /onUpdateImage: \(update: PhotoAdjustmentUpdate\) => void/);
  // Camera Raw groups and their live controls.
  for (const group of ["Basic", "Tone Curve", "Color Mixer", "Color Grading", "Levels", "Selective Color", "Channel Mixer", "Detail", "Effects", "Optics", "Calibration"]) {
    assert.match(photoAdjustments, new RegExp(`title="${group}`));
  }
  assert.match(photoAdjustments, /aria-label="Auto photo adjustments"/);
  assert.match(photoAdjustments, /aria-label="Reset photo adjustments"/);
  assert.match(photoAdjustments, /ariaLabel="Photo temperature"/);
  assert.match(photoAdjustments, /ariaLabel="Photo tint"/);
  assert.match(photoAdjustments, /ariaLabel="Photo exposure"/);
  assert.match(photoAdjustments, /ariaLabel="Photo contrast"/);
  assert.match(photoAdjustments, /ariaLabel="Photo highlights"/);
  assert.match(photoAdjustments, /ariaLabel="Photo shadows"/);
  assert.match(photoAdjustments, /ariaLabel="Photo whites"/);
  assert.match(photoAdjustments, /ariaLabel="Photo blacks"/);
  assert.match(photoAdjustments, /ariaLabel="Photo texture"/);
  assert.match(photoAdjustments, /ariaLabel="Photo clarity"/);
  assert.match(photoAdjustments, /ariaLabel="Photo dehaze"/);
  assert.match(photoAdjustments, /ariaLabel="Photo vibrance"/);
  assert.match(photoAdjustments, /ariaLabel="Photo saturation"/);
  assert.match(photoAdjustments, /ariaLabel="Photo hue"/);
  assert.match(photoAdjustments, /ariaLabel="Photo red channel"/);
  assert.match(photoAdjustments, /ariaLabel="Photo green channel"/);
  assert.match(photoAdjustments, /ariaLabel="Photo blue channel"/);
  assert.match(photoAdjustments, /ariaLabel="Selective color cyan"/);
  assert.match(photoAdjustments, /ariaLabel="Selective color magenta"/);
  assert.match(photoAdjustments, /ariaLabel="Selective color yellow"/);
  assert.match(photoAdjustments, /ariaLabel="Selective color black"/);
  assert.match(photoAdjustments, /Color mixer mode/);
  assert.match(photoAdjustments, /Color mixer \$\{band\} \$\{mixerMode/);
  assert.match(photoAdjustments, /ariaLabel="Tone curve highlights"/);
  assert.match(photoAdjustments, /ariaLabel="Tone curve lights"/);
  assert.match(photoAdjustments, /ariaLabel="Tone curve darks"/);
  assert.match(photoAdjustments, /ariaLabel="Tone curve shadows"/);
  assert.match(photoAdjustments, /ariaLabel="Grading blending"/);
  assert.match(photoAdjustments, /ariaLabel="Photo color noise reduction"/);
  assert.match(photoAdjustments, /ariaLabel="Remove chromatic aberration"/);
  assert.match(photoAdjustments, /ariaLabel="Lens corrections"/);
  assert.match(photoAdjustments, /primary hue/);
  assert.match(photoAdjustments, /primary saturation/);
  assert.match(photoAdjustments, /aria-label="Photo services"/);
  assert.match(photoAdjustments, /ariaLabel="Grading highlights hue"/);
  assert.match(photoAdjustments, /ariaLabel="Grading midtones hue"/);
  assert.match(photoAdjustments, /ariaLabel="Grading shadows hue"/);
  assert.match(photoAdjustments, /ariaLabel="AI Enhance photo"/);
  assert.match(photoAdjustments, /aria-label="Smart filter"/);
  assert.match(photoAdjustments, /ariaLabel="Smart filter intensity"/);
  assert.match(photoAdjustments, /Add photo layer mask/);
  assert.match(photoAdjustments, /Edit photo layer mask/);
  assert.match(photoAdjustments, /aria-label="Remove photo layer mask"/);
  assert.match(adjustmentsPanel, /Blend mode for \$\{selectedLayer\.name\}/);

  assert.match(photoAdjustments, /ariaLabel="Photo vignette"/);
  assert.match(photoAdjustments, /ariaLabel="Photo grain"/);
  assert.match(photoAdjustments, /ariaLabel="Photo levels black point"/);
  assert.match(photoAdjustments, /ariaLabel="Photo levels white point"/);
  assert.match(photoAdjustments, /ariaLabel="Photo levels gamma"/);
  assert.match(photoAdjustments, /aria-label="Photo curves preview"/);
  assert.match(photoAdjustments, /Photo curve point/);
  assert.match(photoAdjustments, /ariaLabel="Remove background"/);
  assert.match(photoAdjustments, /ariaLabel="Upscale photo"/);
  assert.match(layerPreview, /buildToneTable\(image\)/);
  assert.match(layerPreview, /feColorMatrix type="matrix" values=\{colorValues\}/);

  assert.match(adjustmentsPanel, /border-border bg-bg-surface text-text-primary/);
  assert.match(adjustmentsPanel, /border-border bg-bg px-3 text-text-primary/);
  assert.match(adjustmentsPanel, /aria-label=\{open \? "Return to Layers" : "Open Adjustments panel"\}/);
  assert.match(adjustmentsPanel, /title=\{open \? "Return to Layers" : "Open Adjustments panel"\}/);
  assert.match(adjustmentsPanel, /data-adjustments-return-arrow=\{open \? "true" : "false"\}/);
  assert.match(layerPreview, /data-editor-image-background-removed/);
  assert.match(layerPreview, /data-editor-image-vignette/);
  assert.match(layerPreview, /data-editor-image-split-tone/);
  assert.match(layerPreview, /data-editor-image-grain/);
  assert.match(layerPreview, /feFuncR/);
  // Shared Camera Raw fields and the pure adjustment math module.
  assert.match(layerModelSource, /whites\?: number/);
  assert.match(layerModelSource, /blacks\?: number/);
  assert.match(layerModelSource, /splitHighlightSat\?: number/);
  assert.match(photoAdjustments, /neutralPhotoAdjustments/);
  assert.match(photoAdjustments, /autoPhotoAdjustments/);
});

test("Edit sidebar starts hidden, reveals a rail, and exposes the owner-requested categories", () => {
  assert.match(source, /const \[editSidebarOpen, setEditSidebarOpen\] = useState\(false\)/);
  assert.match(source, /function toggleLayersPanel\(\)[\s\S]*?matchMedia\("\(max-width: 767px\)"\)[\s\S]*?setEditSidebarOpen\(false\)/);
  assert.match(source, /function toggleEditSidebar\(\)[\s\S]*?matchMedia\("\(max-width: 767px\)"\)[\s\S]*?setLayersOpen\(false\)/);
  assert.match(source, /const closeSidebarsBeforeTheyOverlap = \(event: MediaQueryListEvent\)[\s\S]*?setLayersOpen\(false\)[\s\S]*?setEditSidebarOpen\(false\)/);
  assert.match(source, /addEventListener\("change", closeSidebarsBeforeTheyOverlap\)/);
  assert.match(source, /<EditorEditSidebar[\s\S]*?open=\{editSidebarOpen\}[\s\S]*?onAddDesign=\{addCanvasDesign\}[\s\S]*?onAddElement=\{addCanvasElementLayer\}[\s\S]*?onAddText=\{addCanvasTextLayer\}[\s\S]*?onAddPhoto=\{addCanvasPhoto\}[\s\S]*?onUploadImage=\{addCanvasUpload\}/);
  assert.match(editSidebar, /aria-label=\{activeSection \+ " editor sidebar"\}/);
  assert.match(editSidebar, /data-dock-side="left"/);
  assert.match(editSidebar, /\{railVisible && \(/);
  assert.match(editSidebar, /\{hasPanel && \(/);
  assert.match(editSidebar, /left-12/);
  assert.doesNotMatch(editSidebar, /aria-label="Edit sidebar tools"/);
  assert.doesNotMatch(editSidebar, /overflow-x-auto border-b border-border/);
  assert.match(editSidebar, /const \[railVisible, setRailVisible\] = useState\(false\)/);
  assert.match(editSidebar, /const hasPanel = railVisible && open/);
  assert.match(editSidebar, /aria-label=\{hasPanel \? "Collapse Edit sidebar" : railVisible \? "Hide Edit sidebar" : "Expand Edit sidebar"\}/);
  assert.match(editSidebar, /style=\{\{ left: hasPanel \? "calc\(3rem \+ " \+ PANEL_WIDTH \+ "\)" : railVisible \? "3rem" : 0 \}\}/);
  assert.match(editSidebar, /h-\[42px\] w-\[42px\][^\"]*rounded-2xl border border-border bg-bg-surface\/95 p-1\.5 text-text-primary shadow-lg backdrop-blur/);
  assert.match(editSidebar, /<span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-md transition-opacity group-hover:opacity-90"/);
  assert.match(editSidebar, /aria-label="Edit sidebar rail"/);
  assert.match(editSidebar, /border-border bg-bg-surface\/95 py-2 text-text-primary/);
  assert.match(editSidebar, /border-border bg-bg px-3 text-text-primary/);
  assert.match(editSidebar, /"Open " \+ label \+ " in Edit sidebar"/);
  assert.match(editSidebar, /setActiveSection\(section\)/);
  for (const label of ["Designs", "Elements", "Photos", "Patterns", "Text", "Uploads", "Image Create"]) {
    assert.match(editSidebar, new RegExp(`label: "${label}"`));
  }
  // The owner asked for Photos and Patterns as their own categories, in this rail order.
  const railOrder = [...editSidebar.matchAll(/\{ label: "(\w[\w ]*)", Icon:/g)].map((match) => match[1]);
  assert.deepEqual(railOrder, ["Designs", "Elements", "Photos", "Patterns", "Text", "Uploads", "Image Create"]);
  assert.match(editSidebar, /Search photos/);
  assert.match(editSidebar, /aria-label="Photo library"/);
  assert.match(editSidebar, /object-contain p-1/);
  assert.doesNotMatch(editSidebar, /<img src=\{photo\.thumbUrl \?\? photo\.url\}[^>]*object-cover/);
  assert.match(editSidebar, /onAddPhoto\(photo\)/);
  assert.match(editSidebar, /Search patterns/);
  assert.match(editSidebar, /aria-label="Pattern library"/);
  // The two sections read the shop's catalogues, which fall back to the placeholders and the built-ins.
  assert.match(editSidebar, /useEditorPhotoLibrary\(\)/);
  assert.match(editSidebar, /useEditorPatternLibrary\(\)/);
  assert.match(editSidebar, /Search designs/);
  assert.match(editSidebar, /MH Fashion designs/);
  assert.match(editSidebar, /Search elements/);
  assert.match(editSidebar, /Add Text/);
  assert.match(editSidebar, /Choose a photo/);
  assert.match(editSidebar, /Create Image/);
  assert.doesNotMatch(editSidebar, /R2 SVG source listing is still pending/);
  assert.match(editSidebar, /formatByteSize\(uploadLimitBytes\)/);
  // Text: Add Text is compact and lists design text layers as per-layer thumbnails.
  assert.match(editSidebar, /self-start rounded-lg[^"]*text-\[11px\] font-bold text-accent/);
  assert.match(editSidebar, /Text layers in Designs/);
  assert.match(editSidebar, /aria-label="Design text layers"/);
  assert.doesNotMatch(editSidebar, /Text to add/);
  // Elements: every design layer is its own thumbnail card, like Designs.
  assert.match(editSidebar, /aria-label="Design elements" className="grid grid-cols-2 gap-2"/);
  assert.match(editSidebar, /function ElementCard/);
  assert.match(editSidebar, /<ArtworkFrame>/);
  assert.doesNotMatch(editSidebar, /block truncate px-2 py-1\.5 text-\[10px\] font-semibold text-text-primary/);
  assert.doesNotMatch(editSidebar, /block truncate px-2 pb-1\.5 text-\[9px\] text-text-muted/);
  assert.doesNotMatch(editSidebar, /layer\.image \? formatByteSize\(layer\.image\.byteSize\)/);
  // Image Create has no search field.
  assert.doesNotMatch(editSidebar, /Search image ideas/);
  assert.doesNotMatch(editSidebar, /Search uploads/);
  // Sidebar categories and canvas actions share the editor layer model.
  assert.match(editSidebar, /MH_DESIGN_LIBRARY/);
  assert.match(editSidebar, /MH_DESIGN_TEXT_LAYERS/);
  assert.match(editSidebar, /onAddText\(\)/);
  assert.match(editSidebar, /onAddText\(layer\.text\)/);
  assert.match(editSidebar, /onUploadImage\(file\)/);
  // Add Text types straight onto the canvas and lands in the Layers stack.
  assert.match(source, /const \[editingTextLayerId, setEditingTextLayerId\] = useState<string \| null>\(null\)/);
  assert.match(source, /function addCanvasTextLayer\(source\?: DesignLibraryText \| null, position\?: Point\)/);
  assert.match(source, /createEditorTextLayer\(id, `Text \$\{label\}`/);
  assert.match(source, /setEditingTextLayerId\(id\)/);
  assert.match(source, /data-editor-text-editor="true"/);
  assert.match(source, /aria-label="Type text on the canvas"/);
  // The editor is a sibling of the artwork layers, so it must repeat the layer's own
  // move/scale/rotate transform. Otherwise re-opening a moved or resized text layer put the
  // caret box back at the untransformed anchor, nowhere near the glyphs it edits.
  assert.match(source, /const editingTextLayerTransform = editingTextLayerId && editingTextLayer/);
  assert.match(source, /<g transform=\{editingTextLayerTransform\}>\s*<foreignObject/);
  assert.match(source, /onEditingTextChange\?\.\(event\.target\.value\)/);
  assert.match(source, /setEditorLayerText\(current, editingTextLayerId, value\)/);
  assert.match(source, /editingTextLayer=\{editingTextLayer\}/);
  // Multi-line typing: the inline editor is a textarea that grows with each line,
  // Enter inserts a new line, and the artwork renders one tspan per line.
  assert.match(source, /<textarea[\s\S]*?aria-label="Type text on the canvas"/);
  assert.match(source, /if \(event\.key === "Escape"\) event\.currentTarget\.blur\(\)/);
  // Tapping the inline Font size / Color controls keeps the editor open; only a focus
  // move outside the editor commits, so those controls are usable while typing.
  assert.match(source, /const next = event\.relatedTarget;/);
  assert.match(source, /closest\("\[data-editor-text-editor\]"\)\?\.contains\(next\)\) return;/);
  // Typing past the viewport edge keeps the caret on screen: the pan follows the caret's own
  // line, not the textarea box (which grows taller than the viewport after a dozen lines).
  assert.match(source, /const keepTextCaretVisible = useCallback\(\(\) => \{/);
  assert.match(source, /const caretLine = editor\.value\.slice\(0, editor\.selectionStart\)\.split\("\\n"\)\.length - 1;/);
  // The editor is rendered inside a scaled SVG `foreignObject`, so line offsets must be
  // converted from the textarea's CSS pixels to screen pixels before panning.
  assert.match(source, /const screenScale = cssHeight > 0 \? rect\.height \/ cssHeight : 1;/);
  assert.match(source, /const lineHeight = \(Number\.parseFloat\(window\.getComputedStyle\(editor\)\.lineHeight\) \|\| cssHeight\) \* screenScale;/);
  assert.match(source, /const caretTop = rect\.top \+ caretLine \* lineHeight;/);
  // A phone keyboard shrinks the visual viewport only, so the pan clamps to it and re-runs when it moves.
  assert.match(source, /const visibleBottom = visual \? Math\.min\(bounds\.bottom, visual\.offsetTop \+ visual\.height\) : bounds\.bottom;/);
  assert.match(source, /if \(caretTop \+ lineHeight > visibleBottom - margin\) shift = caretTop \+ lineHeight - \(visibleBottom - margin\);/);
  assert.match(source, /window\.addEventListener\("resize", schedule\)/);
  assert.match(source, /visual\?\.addEventListener\("resize", schedule\)/);
  // One keystroke must not pan twice: the value effect and the caret listeners coalesce.
  assert.match(source, /if \(caretPanFrameRef\.current !== null\) cancelAnimationFrame\(caretPanFrameRef\.current\);/);
  assert.doesNotMatch(source, /const caret = editor\.getBoundingClientRect\(\);\n\s*const bounds = viewport\.getBoundingClientRect\(\);/);
  // The textarea line box is aligned with the drawn SVG text so the caret sits on the glyphs.
  assert.match(source, /const \{ ascent, descent \} = editorTextMetrics\(editingText\);/);
  // The inline editor sizes itself from the painted (wrapped) line count and wraps at the
  // same width the artwork does, so soft-wrapped lines are never clipped out of view and the
  // caret cannot drift onto a different word than the one the glyphs break at.
  assert.match(source, /const paintedLines = editorTextLines\(editingText\);/);
  assert.match(source, /const lines = paintedLines\.length;/);
  assert.match(source, /const editorBoxWidth = editingText\.wrapWidth \?\? TEXT_EDIT_BOX_WIDTH;/);
  assert.match(source, /const editorTop = editingText\.y - ascent - halfLeading;/);
  // The Free Transform box is hidden while the Text tool is active, so its handles never
  // cover the glyphs and block re-entering the inline editor.
  assert.match(source, /transformControlsHidden=\{activeTool === "text"\}/);
  assert.match(source, /!drawingStroke && !transformControlsHidden && \(/);
  // Painted lines come from `editorTextLines`, which also applies soft wrapping, so a long
  // line flows downward inside the print area instead of running off the side of the canvas.
  assert.match(layerPreview, /const lines = editorTextLines\(text\);/);
  assert.match(layerPreview, /<tspan key=\{index\} x=\{text\.x\} dy=\{index === 0 \? 0 : lineHeight\}>/);
  // A Text layer stays text-only: drawing and shapes are refused, not appended.
  assert.match(source, /function textLayerRejection\(layer: EditorArtworkLayer \| undefined\)/);
  assert.match(source, /layer\.kind !== "text"\) return null/);
  assert.match(source, /const rejection = textLayerRejection\(selectedLayer\)/);
  assert.match(layerModelSource, /if \(layer\.id !== layerId \|\| layer\.locked \|\| layer\.kind === "text"\) return layer;/);
  // The transform box hugs the text instead of spanning the artwork like an image.
  assert.match(layerModelSource, /export function editorTextCanvasBounds/);
  assert.match(source, /editorTextCanvasBounds\(layer\.text\)/);
  assert.match(source, /if \(layer\.kind === "text" && textBounds\) return textBounds/);
  // The inline editor is sized from the wrapped line count, not the number of `\n`s:
  // sizing it from newlines clipped soft-wrapped text and looked like typing had stopped.
  assert.match(source, /const paintedLines = editorTextLines\(editingText\);/);
  assert.match(source, /height=\{TOOLBAR_HEIGHT \+ lines \* lineHeight \+ 12\}/);
  assert.doesNotMatch(source, /editingText\.value\.split\("\\n"\)\.length/);
  assert.match(source, /Keep true workspace coordinates/);
  // The Pen cursor hotspot sits on the icon's nib (top-left), not the tail.
  assert.match(source, /const hotspot = "2 2"/);
  // Every sidebar addition must be reachable in the Layers stack.
  assert.match(source, /function revealLayersStack\(\)[\s\S]*?min-width: 768px[\s\S]*?setLayersOpen\(true\)/);
  assert.equal((source.match(/revealLayersStack\(\);/g) ?? []).length, 6, "Only explicit text, element, design, photo, upload and gradient insertion reveals Layers");
  assert.match(layersPanel, /EditorLayerPreview paths=\{layer\.shape\?\.paths\} shapeStyle=\{layer\.shape \? resolveEditorShapeStyle\(layer\.shape\) : null\} text=\{layer\.text\} image=\{layer\.image\}/);
  assert.match(toolsBar, /aria-label="Swap foreground and background colors"/);
  assert.match(source, /canvasLayerTransforms/);
  assert.match(source, /Move canvas artwork/);
  assert.match(source, /startCanvasArtworkMove/);
  assert.match(source, /function toCanvasPointUnclamped\(/);
  assert.match(source, /const point = toCanvasPointUnclamped\(event\.clientX, event\.clientY\);/);
  assert.doesNotMatch(source, /Math\.max\(-420, Math\.min\(420/);
  assert.doesNotMatch(source, /Math\.max\(-520, Math\.min\(520/);
});

test("Sidebar catalogs come from the MH Fashion design library and uploads honour the size limit", () => {
  const designLibrary = readFileSync(path.join(__dirname, "../apps/web/src/lib/editor-design-library.ts"), "utf8");
  const uploadSource = readFileSync(path.join(__dirname, "../apps/web/src/lib/editor-upload.ts"), "utf8");
  const layerPreview = readFileSync(path.join(__dirname, "../apps/web/src/components/EditorLayerPreview.tsx"), "utf8");
  // One thumbnail per individual layer, shared by canvas, Layers panel and sidebar cards.
  assert.match(designLibrary, /export const MH_DESIGN_LIBRARY: DesignLibraryEntry\[\]/);
  assert.match(designLibrary, /export const MH_DESIGN_LAYERS/);
  assert.match(designLibrary, /export const MH_DESIGN_TEXT_LAYERS/);
  assert.match(designLibrary, /designLayerToEditorLayer/);
  assert.match(designLibrary, /designToEditorLayers/);
  assert.match(designLibrary, /pending-r2-endpoint/, "R2 SVG listing is still the pending source");
  // Photos and Patterns are their own libraries, and a pattern is a shape layer the canvas already knows.
  const photoLibrary = readFileSync(path.join(__dirname, "../apps/web/src/lib/editor-photo-library.ts"), "utf8");
  const patternLibrary = readFileSync(path.join(__dirname, "../apps/web/src/lib/editor-pattern-library.ts"), "utf8");
  assert.match(photoLibrary, /export const MH_PHOTO_LIBRARY: PhotoLibraryEntry\[\]/);
  assert.match(photoLibrary, /placeholder: true/, "placeholder stock is marked, not passed off as licensed");
  assert.match(patternLibrary, /export const MH_PATTERN_LIBRARY: PatternLibraryEntry\[\]/);
  assert.match(patternLibrary, /export function patternToDesignLayer/);
  assert.match(patternLibrary, /export const MH_PATTERN_LAYERS/);
  assert.match(photoLibrary, /export const PHOTO_SERVICE_PATH = "\/api\/assets\/photos"/);
  assert.match(patternLibrary, /export const PATTERN_SERVICE_PATH = "\/api\/assets\/patterns"/);
  assert.match(patternLibrary, /export function patternFromCatalogue/);
  assert.match(source, /function addCanvasPhoto\(photo: PhotoLibraryEntry\)/);
  assert.match(source, /createEditorImageLayer\(id, photo\.name, \{/);
  // Uploads are reduced to the registered KB/MB policy before they reach the canvas.
  assert.match(uploadSource, /export const UPLOAD_MAX_BYTES/);
  assert.match(uploadSource, /await createImageBitmap\(file\)/);
  assert.match(uploadSource, /blob\.size <= maxBytes/);
  assert.match(uploadSource, /export function imageLayerBox/);
  assert.match(uploadSource, /export function formatByteSize/);
  assert.match(layerPreview, /data-editor-text-content="true"/);
  assert.match(layerPreview, /data-editor-shape-path="true"/);
  assert.match(layerPreview, /data-editor-image-content="true"/);
  assert.match(editSidebar, /const CARD_FRAME =\n\s+"[^\n]*bg-bg-surface/);
  assert.doesNotMatch(editSidebar, /linear-gradient\(135deg,#172126,#0c1215\)/);
});

test("editor reuses the existing web-app Header Bar above its full-height workspace", () => {
  assert.match(createRoute, /import Header from "@\/components\/Header"/);
  assert.match(createRoute, /data-editor-shared-header[^]*?<Header \/>/);
  assert.match(createRoute, /<Header \/>[\s\S]*?<EditorCanvas product=\{product\} cutting=\{cutting\} \/>/);
  assert.match(createRoute, /h-\[calc\(100dvh-var\(--mobile-navigation-height,4rem\)\)\][\s\S]*md:h-dvh/);
  assert.match(header, /import MobileNav from "\.\/MobileNav"/);
  assert.match(header, /import HeaderActions from "\.\/HeaderActions"/);
});


test("header language and currency switchers are icons that show the active state", () => {
  const actions = readFileSync(path.join(__dirname, "../apps/web/src/components/HeaderActions.tsx"), "utf8");
  const icons = readFileSync(path.join(__dirname, "../apps/web/src/components/SwitcherIcons.tsx"), "utf8");

  // The owner asked for icons instead of the "EN / MM" and "Ks / $" pills, so the letters are gone.
  assert.doesNotMatch(actions, />EN</, "the EN text label is back");
  assert.doesNotMatch(actions, />MM</, "the MM text label is back");
  assert.doesNotMatch(actions, />Ks</, "the Ks text label is back");
  assert.doesNotMatch(actions, /\$\/Ks/, "the old static label never reflected the current currency");

  // Each icon has to change with the state, or it reads as decoration.
  assert.match(icons, /locale === "my"[\s\S]*#fecb00/, "the Myanmar flag is missing");
  assert.match(icons, /#012169/, "the English flag is missing");
  assert.match(icons, /currency === "Ks" \? <Banknote/, "the Kyat icon is missing");
  assert.match(icons, /<CircleDollarSign/, "the dollar icon is missing");

  // Both controls carry their state for tests and screen readers, and both still toggle.
  assert.match(actions, /data-header-language=\{locale\}/);
  assert.match(actions, /data-header-currency=\{currency\}/);
  assert.match(actions, /<FlagIcon locale=\{locale\} \/>/);
  assert.match(actions, /<CurrencyIcon currency=\{currency\}/);
  assert.match(actions, /onClick=\{\(\) => setLocale\(locale === "en" \? "my" : "en"\)\}/);
  assert.match(actions, /onClick=\{toggleCurrency\}/);
  assert.match(actions, /const \{ currency, toggleCurrency \} = useCurrency\(\)/);
  assert.match(actions, /aria-label=\{`Language: \$\{LANGUAGE_LABEL\[locale\]\}/);
});

test("the mobile drawer uses the same icon switchers as the header", () => {
  const nav = readFileSync(path.join(__dirname, "../apps/web/src/components/MobileNav.tsx"), "utf8");
  assert.match(nav, /import \{ CurrencyIcon, FlagIcon, LANGUAGE_LABEL \} from "\.\/SwitcherIcons"/);
  assert.doesNotMatch(nav, />EN</, "the EN text label is back in the drawer");
  assert.doesNotMatch(nav, />MM</, "the MM text label is back in the drawer");
  assert.match(nav, /data-header-language=\{locale\}/);
  assert.match(nav, /data-header-currency=\{currency\}/);
  assert.match(nav, /aria-pressed=\{locale === code\}/, "the drawer flags must show which language is active");
  assert.match(nav, /<CurrencyIcon currency=\{currency\}/);
});

test("Editor Header Bar 2 uses one uniform box shape, one rounded dropdown, and a live price", () => {
  assert.match(createRoute, /import EditorHeaderBar2 from "@\/components\/EditorHeaderBar2"/);
  assert.match(createRoute, /useState<EditorProduct>\(DEFAULT_EDITOR_PRODUCT\)/);
  assert.match(createRoute, /useState\(DEFAULT_EDITOR_GSM\)/);
  assert.match(createRoute, /onProductChange=\{setProduct\}/);
  assert.match(createRoute, /<EditorCanvas product=\{product\} cutting=\{cutting\} \/>/);
  assert.match(createRoute, /<Header \/>[\s\S]*?<EditorHeaderBar2[\s\S]*?\/>[\s\S]*?<EditorCanvas product=\{product\} cutting=\{cutting\} \/>/);
  assert.match(headerBar2, /aria-label="Header Bar 2"/);
  assert.match(headerBar2, /h-11 w-full/);
  assert.match(headerBar2, /const PRODUCT_OPTIONS = \["T-Shirt", "Phone", "Hoodie", "Cup", "Kids", "Bag"\]/);
  assert.match(headerBar2, /const FUTURE_PRODUCTS = \["Hoodie", "Cup", "Kids", "Bag"\]/);
  // The GSM, Size and Color vocabulary lives in `editor-attributes`, so the admin price book and
  // the header cannot offer different options.
  const sharedImport = headerBar2.match(/import \{[\s\S]*?\} from "@\/lib\/editor-attributes";/)?.[0] ?? "";
  for (const name of ["GSM_OPTIONS", "SIZE_OPTIONS", "COLOR_OPTIONS"]) {
    assert.ok(sharedImport.includes(name), `${name} comes from the shared vocabulary`);
  }
  assert.doesNotMatch(headerBar2, /const (GSM|SIZE|COLOR)_OPTIONS =/, "no private copies of the shared lists");
  assert.match(headerBar2, /<SelectBox label="GSM" value=\{gsm\} options=\{GSM_OPTIONS\}/);
  assert.match(attributesLib, /export const GSM_OPTIONS = \["160 GSM", "180 GSM", "200 GSM", "240 GSM"\]/);
  assert.match(attributesLib, /export const SIZE_OPTIONS = \["XS", "S", "M", "L", "XL", "2XL", "3XL"\]/);
  assert.match(attributesLib, /value: "white", label: "White", hex: "#ffffff"/);
  assert.match(attributesLib, /value: "black", label: "Black", hex: "#111111"/);
  assert.match(attributesLib, /value: "sand", label: "Sand"/, "Sand is a real garment colour the price book sells");
  // Every box (fields and actions) shares one compact shape definition.
  // The owner asked for one small, uniform set (2026-12-08): 92 x 24 px at 8px text, with a 44 px
  // tap target and a wider box on a coarse pointer.
  assert.match(headerBar2, /const FIELD_BOX_SHAPE =[\s\S]*?h-6 w-\[5\.75rem\][\s\S]*?rounded-full[\s\S]*?text-\[8px\]/);
  assert.match(headerBar2, /\[@media\(pointer:coarse\)\]:h-11/);
  assert.match(headerBar2, /const FIELD_BOX = `\$\{FIELD_BOX_SHAPE\}[\s\S]*?border-accent bg-accent[\s\S]*?text-accent-foreground/);
  assert.match(headerBar2, /const TRIGGER_BOX = `\$\{FIELD_BOX\}/);
  assert.match(headerBar2, /const ACTION_BOX = `\$\{FIELD_BOX\}/);
  // The Color box is outline-only, so the selected colour reads clearly.
  assert.match(headerBar2, /const OUTLINE_TRIGGER_BOX = `\$\{FIELD_BOX_SHAPE\}[\s\S]*?border-accent bg-transparent/);
  assert.match(headerBar2, /triggerClassName=\{OUTLINE_TRIGGER_BOX\}/);
  assert.match(headerBar2, /pointer:coarse/);
  // One dropdown component serves Product, GSM, Color, and Size.
  assert.match(headerBar2, /function BoxDropdown\(/);
  assert.match(headerBar2, /function SelectBox\(/);
  assert.match(headerBar2, /function ColorBox\(/);
  assert.doesNotMatch(headerBar2, /<select/);
  assert.doesNotMatch(productGsmSelect, /Choose|option value=""/);
  assert.match(headerBar2, /function PendingSelect\([\s\S]*?value="—"[\s\S]*?options=\{\["—"\]\}/);
  assert.match(headerBar2, /product === "T-Shirt" \? \([\s\S]*?label="GSM"/);
  // The §4.1 attribute chain sits between Product and GSM, in chain order.
  const chain = ["Print Method", "Fabric Type", "Knit Structure", "MH Cuttings"];
  assert.ok(headerBar2.includes('label="Print Method"'), "Header Bar 2 needs a Print Method box");
  let cursor = -1;
  for (const label of chain) {
    const at = headerBar2.indexOf(`label="${label}"`);
    assert.ok(at > cursor, `${label} must follow the previous attribute in the chain`);
    cursor = at;
  }
  assert.ok(headerBar2.indexOf('label="GSM"') > cursor, "GSM follows MH Cuttings");
  assert.match(headerBar2, /options=\{fabricTypeOptions\(attributes\.printMethod\)\}/);
  assert.match(headerBar2, /options=\{knitStructureOptions\(attributes\.fabricType\)\}/);
  assert.match(headerBar2, /options=\{MH_CUTTINGS_OPTIONS\}/);
  assert.match(headerBar2, /narrowEditorAttributes\(\{ \.\.\.current, \.\.\.patch \}\)/);
  assert.match(headerBar2, /<PendingSelect label="Brand" \/>/);
  assert.match(headerBar2, /<PendingSelect label="Model" \/>/);
  assert.match(headerBar2, /<ColorBox value=\{selectedColor\} onChange=\{setSelectedColor\} \/>/);
  assert.match(headerBar2, /label="Size"[\s\S]*?options=\{SIZE_OPTIONS\}/);
  assert.match(headerBar2, /aria-label=\{label\}[\s\S]*?data-editor-box=\{label\}/);
  assert.match(headerBar2, /aria-haspopup="listbox"[\s\S]*?aria-expanded=\{open\}/);
  assert.match(headerBar2, /data-color-swatch=\{selectedColor\.value\}/);
  assert.match(headerBar2, /data-color-hex=\{selectedColor\.hex\}/);
  // The popup is a compact green panel, no wider than the box it opens from.
  assert.match(headerBar2, /const MENU_BOX =[\s\S]*?rounded-2xl[\s\S]*?border-accent bg-accent/);
  assert.doesNotMatch(headerBar2, /const MENU_BOX =[^;]*rounded-full/, "Menu panel must not use rounded-full, which clamps into a capsule");
  assert.match(headerBar2, /const MENU_OPTION =[\s\S]*?rounded-full/);
  assert.match(headerBar2, /const width = Math\.min\(Math\.round\(rect\.width\), window\.innerWidth - 16\)/, "Menu width follows the trigger box width");
  // The chevron is pinned to the right edge on every field box.
  assert.match(headerBar2, /absolute right-1\.5 top-1\/2 -translate-y-1\/2/);
  // The colour swatch reads as a rounded square box, not a small dot.
  assert.match(headerBar2, /const COLOR_SWATCH = "h-4 w-4 shrink-0 rounded-md border border-border"/);
  assert.match(headerBar2, /const COLOR_TRIGGER_SWATCH = "h-3\.5 w-8 shrink-0 rounded-md border border-border"/);
  assert.match(headerBar2, /role="listbox"[\s\S]*?className=\{MENU_BOX\}/);
  assert.match(headerBar2, /role="option"[\s\S]*?aria-selected=\{value === option\.value\}/);
  assert.match(headerBar2, /createPortal/);
  // The label sits above its box (stacked), so eight attribute boxes still fit one 1440 row.
  assert.match(headerBar2, /hidden shrink-0 text-\[9px\] font-medium leading-none text-text-secondary sm:inline/);
  assert.match(headerBar2, /flex shrink-0 flex-col items-start gap-px/);
  assert.match(headerBar2, /aria-label="Save" data-editor-box="Save" disabled/);
  assert.match(headerBar2, /aria-label="Buy"[\s\S]*?data-editor-box="Buy"[\s\S]*?disabled/);
  // Price is computed from the product's selections and shown left of Save.
  assert.match(headerBar2, /calculateEditorPriceKs\(\{ product, gsm, size: selectedSize \}\)/);
  assert.match(headerBar2, /data-editor-price/);
  assert.match(headerBar2, /data-editor-price-ks=\{priceKs \?\? ""\}/);
  assert.match(headerBar2, /priceKs === null \? "Price —" : `Price \$\{priceKs\.toLocaleString\("en-US"\)\} Ks`/);
  assert.ok(headerBar2.indexOf("data-editor-price") < headerBar2.indexOf('aria-label="Save"'), "Price appears to the left of Save");
  assert.match(headerBar2, /className="hidden shrink-0 whitespace-nowrap[\s\S]*?sm:inline"/);
  assert.match(headerBar2, /text-text-secondary/);
  assert.match(headerBar2, /overflow-x-auto/);
  assert.match(source, /bg-bg text-text-primary/);
  assert.match(source, /border-border bg-bg px-2/);
  assert.match(headerBar2, /import \{ useEffect, useRef, useState \} from "react"/);
  assert.match(headerBar2, /import \{ createPortal \} from "react-dom"/);
  assert.match(headerBar2, /import type \{ EditorProduct \} from "@\/lib\/editor-product"/);
  assert.match(headerBar2, /import \{ calculateEditorPriceKs \} from "@\/lib\/editor-price"/);
  // The E12 gate reads the same eight boxes Buy will check, so the bar reports what is missing.
  assert.match(headerBar2, /import \{ editorSelectionNotice, missingEditorSelections \} from "@\/lib\/editor-required"/);
  assert.match(headerBar2, /missingEditorSelections\(\{[\s\S]*?printMethod: attributes\.printMethod[\s\S]*?color: selectedColor[\s\S]*?size: selectedSize[\s\S]*?\}\)/);
  assert.match(headerBar2, /data-editor-missing=\{missingSelections\.join\(" "\)\}/);
  assert.match(headerBar2, /data-editor-missing-notice=\{editorSelectionNotice\(missingSelections\)\}/);
});

test("Free Transform box hides while a Brush/Pencil stroke is being drawn", () => {
  // Drawing state is toggled from the freehand stroke lifecycle.
  assert.match(source, /const \[isDrawingStroke, setIsDrawingStroke\] = useState\(false\)/);
  assert.match(source, /setIsDrawingStroke\(true\)/);
  assert.match(source, /setIsDrawingStroke\(false\)/);
  // The transform overlay only renders when no stroke is in progress and the box is not
  // otherwise hidden (e.g. while the Text tool is active).
  assert.match(source, /selectionBounds && !editingText && !drawingStroke && !transformControlsHidden && \(/);
  assert.match(source, /drawingStroke\?: boolean/);
  assert.match(source, /drawingStroke=\{isDrawingStroke\}/);
});

test("Adjustments panel exposes per-tool options for the active tool", () => {
  // Tool options live in shared editor state and are normalized on every change.
  assert.match(source, /const \[toolOptions, setToolOptions\] = useState<EditorToolOptions>/);
  assert.match(source, /normalizeEditorToolOptions\(EDITOR_TOOL_OPTIONS_DEFAULT\)/);
  assert.match(source, /function updateToolOptions\(/);
  assert.match(source, /activeTool=\{activeTool\}/);
  assert.match(source, /toolOptions=\{toolOptions\}/);
  assert.match(source, /onUpdateToolOptions=\{updateToolOptions\}/);
  // Brush and Pencil share the BrushOptions control; the panel titles the section per tool.
  assert.match(adjustmentsPanel, /Tool Options · \$\{TOOL_LABELS\[activeTool\]\}/);
  assert.match(adjustmentsPanel, /activeTool === "brush" \|\| activeTool === "pencil"/);
  assert.match(adjustmentsPanel, /function BrushOptions\(/);
  // The brush controls are labelled from the tool name, so Brush and Pencil share them.
  assert.match(adjustmentsPanel, /ariaLabel=\{`\$\{label\} shape`\}/);
  assert.match(adjustmentsPanel, /ariaLabel=\{`\$\{label\} size`\}/);
  assert.match(adjustmentsPanel, /label=\{activeTool === "brush" \? "Brush" : "Pencil"\}/);
  for (const label of ["Opacity", "Softness", "Feather", "Flow", "Spacing", "Smoothing", "Size jitter", "Opacity jitter"]) {
    assert.match(adjustmentsPanel, new RegExp(`label="${label}"`));
  }
  // Brush engine controls: tip geometry, dab build-up, dynamics, and blending.
  for (const field of ["angle", "roundness", "flow", "spacing", "smoothing", "size jitter", "opacity jitter", "jitter floor", "scatter", "angle jitter", "roundness jitter", "blend"]) {
    assert.match(adjustmentsPanel, new RegExp(`ariaLabel=\\{` + "`" + `\\$\\{label\\} ${field}` + "`" + `\\}`));
  }
  assert.match(adjustmentsPanel, /aria-label=\{`\$\{label\} fade out`\}/);
  assert.match(adjustmentsPanel, /EDITOR_BRUSH_BLENDS\.map\(/);
  assert.match(adjustmentsPanel, /EDITOR_BRUSH_PRESETS\.map\(/);
  assert.match(adjustmentsPanel, /aria-label=\{`\$\{label\} preset \$\{preset\.label\}`\}/);
  assert.match(artworkLayers, /brushDabPoints\(stroke\)/);
  assert.match(artworkLayers, /data-editor-brush-blend=/);
  assert.match(adjustmentsPanel, /activeTool === "eraser"/);
  assert.match(adjustmentsPanel, /ariaLabel="Eraser size"/);
  assert.match(adjustmentsPanel, /ariaLabel="Eraser hardness"/);
  assert.match(adjustmentsPanel, /ariaLabel="Eraser opacity"/);
  assert.match(adjustmentsPanel, /ariaLabel="Eraser flow"/);
  assert.match(adjustmentsPanel, /ariaLabel="Eraser spacing"/);
  assert.match(adjustmentsPanel, /ariaLabel="Eraser mode"/);
  assert.match(adjustmentsPanel, /ariaLabel="Eraser nib"/);
  assert.match(adjustmentsPanel, /aria-label="Clear erasures on this layer"/);
  // The eraser shows a live, size-accurate nib so increasing the size is visible.
  assert.match(source, /data-editor-eraser-cursor="true"/);
  assert.match(source, /const \[eraserCursor, setEraserCursor\]/);
  assert.match(source, /activeTool === "eraser" \? "none" : undefined/);
  assert.match(adjustmentsPanel, /activeTool === "pen"/);
  assert.match(adjustmentsPanel, /ariaLabel="Pen path width"/);
  // Plan E21 item 4: the Pen box chooses the corner join and the line style.
  assert.match(adjustmentsPanel, /aria-label="Pen join"/);
  assert.match(adjustmentsPanel, /aria-label="Pen line style"/);
  // Plan E21 item 5: the Shape box says how a shape is drawn, in words that match the canvas
  // (press and drag; a click without a drag is dropped by the 8-unit threshold).
  assert.match(adjustmentsPanel, /A click without a drag draws nothing\./);
  assert.match(adjustmentsPanel, /aria-label=\{`Pen cap \$\{cap\}`\}/);
  // The panel opens even without a selected layer so tool options stay reachable.
  assert.match(layersPanel, /aria-label="Open Adjustments panel" title="Open Adjustments" onClick=\{onOpenAdjustments\}/);
  assert.doesNotMatch(layersPanel, /aria-label="Open Adjustments panel" title="Open Adjustments" disabled=\{!selectedLayer\}/);
  // Brush/pencil strokes carry the chosen nib so the canvas renders them per-stroke.
  assert.match(source, /width: brushSettings\.size/);
  assert.match(source, /opacity: brushSettings\.opacity/);
  assert.match(source, /shape: brushSettings\.shape/);
  // The brush engine options travel with the stroke so the committed artwork keeps its look.
  for (const field of ["spacing", "flow", "smoothing", "sizeJitter", "opacityJitter", "jitterMinimum", "angle", "roundness", "scatter", "angleJitter", "roundnessJitter", "fadeOut", "blend"]) {
    assert.match(source, new RegExp(`${field}: brushSettings\\.${field}`));
  }
  assert.match(artworkLayers, /export function artworkStrokeWidth\(/);
  assert.match(artworkLayers, /export function artworkStrokeOpacity\(/);
  assert.match(artworkLayers, /data-editor-stroke-shape=/);
});

test("editor tool options normalize to safe ranges", () => {
  const module = { exports: loadModule("apps/web/src/lib/editor-layers.ts") };
  const { normalizeEditorToolOptions, EDITOR_TOOL_OPTIONS_DEFAULT } = module.exports;

  const defaults = normalizeEditorToolOptions(undefined);
  assert.equal(defaults.brush.size, EDITOR_TOOL_OPTIONS_DEFAULT.brush.size);
  assert.equal(defaults.brush.shape, "round");
  assert.equal(defaults.pen.cap, "round");
  assert.equal(defaults.gradient.type, "linear", "the gradient tool defaults to a linear shape");
  assert.equal(defaults.gradient.presetId, "black-white");

  const clamped = normalizeEditorToolOptions({
    brush: { size: 9999, opacity: 5, softness: -40, feather: 500, shape: "square", spacing: 0, flow: 0, smoothing: 99, sizeJitter: 500, opacityJitter: -10, jitterMinimum: 900, angle: 400, roundness: -20, blend: "nope" },
    eraser: { size: 1, hardness: 500, opacity: 0, flow: 0, spacing: 999, angle: 400, roundness: -20, mode: "nope", shape: "square" },
    pen: { width: 999, cap: "square" },
  });
  assert.equal(clamped.brush.size, 400);
  assert.equal(clamped.brush.opacity, 1);
  assert.equal(clamped.brush.softness, 0);
  assert.equal(clamped.brush.feather, 100);
  assert.equal(clamped.brush.shape, "square");
  assert.equal(clamped.brush.spacing, 1);
  assert.equal(clamped.brush.flow, 1);
  assert.equal(clamped.brush.smoothing, 10);
  assert.equal(clamped.brush.sizeJitter, 100);
  assert.equal(clamped.brush.opacityJitter, 0);
  assert.equal(clamped.brush.jitterMinimum, 100);
  assert.equal(clamped.brush.angle, 180);
  assert.equal(clamped.brush.roundness, 0);
  assert.equal(clamped.brush.blend, "normal");
  assert.equal(clamped.eraser.size, 10);
  assert.equal(clamped.eraser.hardness, 100);
  assert.equal(clamped.eraser.opacity, 1);
  assert.equal(clamped.eraser.flow, 1);
  assert.equal(clamped.eraser.spacing, 100);
  assert.equal(clamped.eraser.angle, 180);
  assert.equal(clamped.eraser.roundness, 0);
  assert.equal(clamped.eraser.mode, "brush");
  assert.equal(clamped.eraser.shape, "square");
  assert.equal(defaults.eraser.mode, "brush");
  assert.equal(defaults.eraser.shape, "round");
  assert.equal(clamped.pen.width, 60);
  assert.equal(clamped.pen.cap, "square");
});
