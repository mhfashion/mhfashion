const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function loadModule(relativePath) {
  const sourcePath = path.join(__dirname, "..", relativePath);
  const compiled = ts.transpileModule(readFileSync(sourcePath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: sourcePath,
  }).outputText;
  const loaded = { exports: {} };
  new Function("module", "exports", compiled)(loaded, loaded.exports);
  return loaded.exports;
}

const mockup = loadModule("apps/web/src/lib/product-mockup.ts");
const draft = loadModule("apps/web/src/lib/design-draft.ts");
const editorProduct = loadModule("apps/web/src/lib/editor-product.ts");
const previewSource = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductMockupPreview.tsx"), "utf8");
const mockupSource = readFileSync(path.join(__dirname, "..", "apps/web/src/components/EditorMockupPreview.tsx"), "utf8");

test("looks are slugified so a colour name is safe in an object key", () => {
  assert.equal(mockup.mockupSegment("Premium Cotton"), "premium-cotton");
  assert.equal(mockup.mockupSegment("  Navy "), "navy");
  assert.equal(mockup.mockupSegment("Short Sleeve"), "short-sleeve");
  assert.equal(mockup.mockupSegment(""), null);
  assert.equal(mockup.mockupSegment(null), null);
  assert.equal(mockup.mockupSegment("!!!"), null);
});

test("the lookup walks from the most specific look to the default", () => {
  assert.deepEqual(
    mockup.mockupKeys("chaos-theory", { color: "Black", fit: "Oversized", sleeve: "Short Sleeve" }),
    ["black-oversized-short-sleeve", "black-oversized", "black-short-sleeve", "black", "default"],
  );
  assert.deepEqual(mockup.mockupKeys("chaos-theory", { color: "Navy" }), ["navy", "default"]);
  assert.deepEqual(mockup.mockupKeys("chaos-theory", {}), ["default"]);
  assert.deepEqual(mockup.mockupKeys("", { color: "Navy" }), []);
});

test("size never enters the key: M and XL share one photo", () => {
  const medium = mockup.mockupKeys("tee", { color: "Black", fit: "Regular", sleeve: "Short Sleeve", size: "M" });
  const extraLarge = mockup.mockupKeys("tee", { color: "Black", fit: "Regular", sleeve: "Short Sleeve", size: "XL" });
  assert.deepEqual(medium, extraLarge);
});

test("only T-shirt product types qualify for the shared shirt model", () => {
  for (const type of ["T-Shirt", "T Shirts", "Tshirt", "Tee", "Tees"]) {
    assert.equal(mockup.isTshirtProductType(type), true, `${type} should use the T-shirt model`);
  }
  for (const type of ["Jersey", "Phone Cover", "Hoodie", "Tote Bag", "Long Sleeve", ""]) {
    assert.equal(mockup.isTshirtProductType(type), false, `${type} should keep its own preview`);
  }
  assert.equal(mockup.isTshirtProductType(undefined), false);
});

test("candidates are R2 URLs, then the catalog image", () => {
  const urls = mockup.mockupCandidates("chaos-theory", { color: "Black", fit: "Oversized" }, {
    base: "https://cdn.example.com/",
    extensions: ["webp", "png"],
    fallback: "https://catalog.example.com/chaos.jpg",
  });
  assert.deepEqual(urls, [
    "https://cdn.example.com/mockups/product/chaos-theory/black-oversized.webp",
    "https://cdn.example.com/mockups/product/chaos-theory/black-oversized.png",
    "https://cdn.example.com/mockups/product/chaos-theory/black.webp",
    "https://cdn.example.com/mockups/product/chaos-theory/black.png",
    "https://cdn.example.com/mockups/product/chaos-theory/default.webp",
    "https://cdn.example.com/mockups/product/chaos-theory/default.png",
    // photos uploaded before the product/editor split
    "https://cdn.example.com/mockups/chaos-theory/black-oversized.webp",
    "https://cdn.example.com/mockups/chaos-theory/black-oversized.png",
    "https://cdn.example.com/mockups/chaos-theory/black.webp",
    "https://cdn.example.com/mockups/chaos-theory/black.png",
    "https://cdn.example.com/mockups/chaos-theory/default.webp",
    "https://cdn.example.com/mockups/chaos-theory/default.png",
    "https://catalog.example.com/chaos.jpg",
  ]);
});

test("without an R2 bucket the catalog image is still the only candidate", () => {
  assert.deepEqual(
    mockup.mockupCandidates("tee", { color: "Black" }, { base: "", fallback: "https://catalog/tee.jpg" }),
    ["https://catalog/tee.jpg"],
  );
  assert.deepEqual(mockup.mockupCandidates("tee", { color: "Black" }, { base: "" }), []);
});

test("the print area stays inside the mockup box", () => {
  const area = mockup.PRODUCT_PRINT_AREA;
  assert.ok(area.left >= 0 && area.top >= 0);
  assert.ok(area.left + area.width <= 1);
  assert.ok(area.top + area.height <= 1);
  assert.ok(area.width > 0 && area.height > 0);
});

test("a shared SVG beats the editor draft, and an empty draft is no overlay", () => {
  const layers = [{ id: "layer-1", strokes: [{ points: [{ x: 0.4, y: 0.4 }] }] }];
  assert.deepEqual(draft.resolveDesignOverlay({ svgUrl: "https://cdn/design.svg", draft: layers }), {
    kind: "svg",
    url: "https://cdn/design.svg",
  });
  assert.deepEqual(draft.resolveDesignOverlay({ svgUrl: "   ", draft: layers }), { kind: "layers", layers });
  assert.equal(draft.resolveDesignOverlay({ draft: [] }), null);
  assert.equal(draft.resolveDesignOverlay({ draft: [{ id: "layer-1", strokes: [] }] }), null);
  assert.equal(draft.resolveDesignOverlay({}), null);
});

test("a draft counts as artwork when it has a stroke, text, image or shape", () => {
  assert.equal(draft.designLayersHaveArtwork([{ id: "a", strokes: [{ points: [{ x: 1, y: 1 }] }] }]), true);
  assert.equal(draft.designLayersHaveArtwork([{ id: "a", strokes: [], text: { value: "MH" } }]), true);
  assert.equal(draft.designLayersHaveArtwork([{ id: "a", strokes: [], image: { src: "data:," } }]), true);
  assert.equal(draft.designLayersHaveArtwork([{ id: "a", strokes: [], shape: { paths: [{ d: "M 0 0" }] } }]), true);
  assert.equal(draft.designLayersHaveArtwork([{ id: "a", strokes: [] }]), false);
  assert.equal(draft.designLayersHaveArtwork(null), false);
});

test("the product page renders the mockup from the selection with the design on top", () => {
  const client = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductDetailClient.tsx"), "utf8");
  assert.match(client, /<ProductMockupPreview/);
  assert.match(client, /productType=\{product\.productType\}/);
  assert.match(client, /selection=\{\{ color: selectedColor, fit: selectedFit, sleeve: selectedSleeve, size: selectedSize, variant: modelVariant \}\}/);
  assert.match(client, /design=\{design\}/);
  // A ready-made product (is_customizable = "none") must not paint the editor draft.
  assert.match(client, /resolveDesignOverlay\(\{\s*svgUrl: shared \?\? product\.designSvgUrl,\s*draft: designEditable \? readDesignDraft\(\) : null,\s*\}\)/);
  assert.match(client, /lg:grid-cols-\[minmax\(0,640px\)_minmax\(0,1fr\)\]/);
  assert.match(client, /colours=\{colourChoices\}/);
  assert.match(client, /onSelectColour=\{setSelectedColor\}/);
  assert.equal(/activeImage/.test(client), false, "the fake 4-image carousel is gone");

  const preview = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductMockupPreview.tsx"), "utf8");
  assert.match(preview, /mockupCandidates\(slug/);
  assert.match(preview, /data-product-mockup=\{src\}/);
  assert.match(preview, /onError=\{advance\}/);
  assert.match(preview, /image\.complete && image\.naturalWidth === 0/);
  assert.match(preview, /data-design-overlay=\{design\.kind\}/);
  // the thumbnail strip the product page lost: one tile per colour, photo or swatch
  assert.match(preview, /data-product-thumbs/);
  assert.match(preview, /data-product-thumb=\{name\}/);
  assert.match(preview, /data-thumb-swatch=\{name\}/);
  assert.match(preview, /includeDefault: false/);
  assert.match(preview, /isTshirtProductType\(productType\)/);
  assert.match(preview, /!productType\?\.trim\(\) && normalizedSlug === "lost-in-space"/);
  // the rail stays beside the 3D garment too, so the colour photos and the 3D preview share the block
  assert.match(preview, /const thumbs = colours\.map/);
  assert.match(preview, /const rail = thumbs\.length \?/);
  assert.equal(/!useProduct3DMockup && thumbs/.test(preview), false, "the rail is no longer hidden for 3D products");
  assert.match(preview, /garmentSize=\{size \?\? undefined\}/);
  assert.match(preview, /showControls=\{false\}/);
  assert.match(preview, /showRotationControl/);
  // the viewer fits the garment inside the media box; the old 1.32x scale cropped it
  assert.match(preview, /scaleMultiplier=\{1\}/);
  assert.equal(/scaleMultiplier=\{1\.32\}/.test(preview), false, "the 1.32x product zoom is gone");
  assert.match(preview, /data-product-zoom/);
  // The 3D garment wears the product's own design, never a sample of another product's.
  assert.equal(/LOST_IN_SPACE_SAMPLE_SVG/.test(preview), false, "the sample artwork is back");
  assert.match(preview, /productNameArtworkFragment\(\{ slug, name \}, editorProduct === "Phone" \? "#161b22" : undefined\)/);
  assert.match(preview, /designLayersHaveArtwork\(draftLayers\)/);
  assert.match(preview, /serializeArtworkSvg\(draftSvgRef\.current\)/);
  assert.match(preview, /<EditorDesignExport svgRef=\{draftSvgRef\} layers=\{draftLayers\} \/>/);
  assert.match(preview, /const frontArtwork = productArtworkSvg \?\? \(draftArtwork \|\| \(useProduct3DMockup \? nameArtwork : undefined\)\)/);
  assert.match(preview, /backArtworkSvg=\{backArtwork\}/);
  assert.match(preview, /lightbox && \(src \|\| useProduct3DMockup\)/);
  // hover zoom and the tap-to-enlarge dialog
  assert.match(preview, /data-product-zoom-layer/);
  assert.match(preview, /data-product-lightbox/);
  // the enlarged 3D view is the garment alone: no rotation/zoom bar and no controls over the photo
  const lightboxBlock = preview.slice(preview.indexOf("data-product-lightbox"));
  assert.match(lightboxBlock, /showControls=\{false\}/, "the lightbox brought the control bar back");
  assert.equal(/showRotationControl/.test(lightboxBlock), false, "the lightbox gained a rotation control");
  // Hovering the picture used to scale it under the pointer; the owner removed that. The zoom layer
  // itself stays, because the design overlay rides inside it.
  assert.equal(/ZOOM_SCALE/.test(preview), false, "the hover zoom is back");
  assert.equal(/trackZoom/.test(preview), false, "the pointer-follow zoom is back");
  assert.equal(/onPointerMove=\{trackZoom\}/.test(preview), false, "the media box listens to the pointer again");
  // the photo box is wider than it is tall, and short on phones
  assert.match(preview, /h-\[170px\] overflow-hidden rounded-2xl .* sm:aspect-\[16\/10\] sm:h-auto/);
  // thumbnails ride beside the photo instead of under it
  assert.match(preview, /absolute inset-y-0 left-0 flex w-11 flex-col gap-1\.5 overflow-y-auto/);
  assert.match(preview, /ml-12 sm:ml-16/);
  assert.equal(/mt-2 grid grid-cols-6/.test(preview), false, "no strip under the photo");
  assert.match(preview, /PRODUCT_PRINT_AREA/);
  assert.match(preview, /<EditorArtworkLayers layers=\{design\.layers\} \/>/);
  assert.match(preview, /Product3DMockup/);
  assert.match(preview, /data-product-3d-viewer/);
  assert.match(preview, /data-product-preview-empty/);
  assert.equal(/: \(\s*<div data-product-3d-viewer/.test(preview), false, "missing photos must not show a T-shirt model on another product type");
  assert.match(preview, /PRODUCT_GARMENT_COLORS/);
  assert.match(preview, /productArtworkSvg/);
  assert.match(preview, /const designSvgUrl = design\?\.kind === "svg" \? design\.url : undefined/);
  assert.match(preview, /const productArtworkSvg = useMemo\(/);
  assert.match(preview, /artworkSvg=\{frontArtwork\}/);
  const editorPreview = readFileSync(path.join(__dirname, "..", "apps/web/src/components/EditorMockupPreview.tsx"), "utf8");
  assert.match(editorPreview, /export function Product3DMockup/);
  assert.match(editorPreview, /garmentColor/);
  assert.match(editorPreview, /material\.color\.set\(garmentColor\)/);
  assert.match(editorPreview, /Product 3D mockup zoom/);
  assert.match(editorPreview, /const placements = useMemo<MockupArtworkPlacement\[\]>\(\(\) => \[/);
  assert.match(editorPreview, /const handleModelError = useCallback\(\(\) => setModelFailed\(true\), \[\]\)/);
  assert.match(editorPreview, /onErrorRef\.current\(\)/);
  assert.match(editorPreview, /\[garmentColor, fitMargin, modelFallback, modelUrl, clipArea, backdrop, hidePrintSurface, rebuildArtworkDecals\]/);
  assert.match(editorPreview, /panel: printPanel/);
  assert.match(editorPreview, /panel: "back-body" as const/);
  assert.match(editorPreview, /const PRODUCT_SIZE_SCALE: Record<string, number>/);
  assert.match(editorPreview, /transform: `scale\(\$\{zoom \* sizeScale \* scaleMultiplier\}\)`/);
  assert.match(editorPreview, /data-product-garment-size=\{garmentSize \?\? "default"\}/);
  assert.match(editorPreview, /showControls = true/);
  assert.match(editorPreview, /showRotationControl \? \(/);
  assert.match(editorPreview, /aria-label="Product 3D mockup rotation"/);
  assert.doesNotMatch(editorPreview, /Product 3D mockup tilt/);
  assert.match(editorPreview, /data-product-3d-rotation-icon/);
  assert.doesNotMatch(editorPreview, /w-\[132px\]/, "the product card uses an in-card icon, not a slider bar");
  assert.match(editorPreview, /M16 10 21 13\.1 16 16\.2 11 13\.1 16 10Z/);
  assert.equal(/<RotateCw/.test(editorPreview), false, "the product control uses the 3D rotation symbol, not a generic rotate glyph");
  const sampleDesign = readFileSync(path.join(__dirname, "..", "apps/web/public/editor/mockups/designs/lost-in-space-sample.svg"), "utf8");
  assert.match(sampleDesign, /id="Font_Design"/);
  assert.match(sampleDesign, /id="Back_Design"/);
});

test("the editor keeps its open design so the product page can preview it", () => {
  const canvas = readFileSync(path.join(__dirname, "..", "apps/web/src/components/EditorCanvas.tsx"), "utf8");
  // The draft travels with where each layer was left on the canvas, or a reload drops every move.
  assert.match(canvas, /saveDesignDraft\(layers, placement, mockupArtworkPlacements\)/);
  assert.match(canvas, /window\.setTimeout\(\(\) => \{/);
  assert.match(canvas, /\}, 400\);/);
  assert.match(canvas, /\}, \[layers, canvasLayerTransforms, canvasLayerScales, canvasLayerRotations, mockupArtworkPlacements\]\);/);
  // Opening the editor restores that draft instead of starting on a blank layer.
  assert.match(canvas, /readDesignDraftSnapshot\(\)/);
  assert.match(canvas, /Restored the design from your last visit/);
});

test("a colour photo replaces the 3D garment, and the rotate button brings it back", () => {
  const preview = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductMockupPreview.tsx"), "utf8");
  // A T-shirt keeps its look photos: they are fetched once a photo is picked, never on load.
  assert.equal(/useProduct3DMockup \? \[\] : mockupCandidates/.test(preview), false, "a T-shirt lost its look photos");
  assert.match(preview, /const \[show3d, setShow3d\] = useState\(true\)/);
  assert.match(preview, /useProduct3DMockup && show3d\s*\n\s*\? \[\]\s*\n\s*: mockupCandidates\(/);
  // 3D is the default view; a look photo takes over, and the rotate button returns the garment.
  assert.match(preview, /const show3dView = useProduct3DMockup && \(show3d \|\| !src\)/);
  assert.match(preview, /\{show3dView \? \(\s*\n\s*<div data-product-3d-viewer/, "the media box no longer follows the view");
  // picking a rail tile selects the colour and shows that close-up
  assert.match(preview, /onSelectColour\?\.\(thumb\.name\);\s*\n\s*\/\/[^\n]*\n\s*setShow3d\(false\)/);
  // the rotate button sits where the garment's own icon does and brings the 3D view back
  assert.match(preview, /data-product-3d-switch/);
  assert.match(preview, /aria-label="Show 3D mockup"/);
  assert.match(preview, /onClick=\{\(\) => setShow3d\(true\)\}/);
  // the enlarged view follows the box rather than always mounting the 3D model
  const lightboxBlock = preview.slice(preview.indexOf("data-product-lightbox"));
  assert.match(lightboxBlock, /\{show3dView \? \(\s*\n\s*<>\s*\n\s*<Product3DMockup/);
});

test("the enlarged 3D view carries a rotate control that turns the garment", () => {
  const preview = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductMockupPreview.tsx"), "utf8");
  const block = preview.slice(preview.indexOf("data-product-lightbox"));
  // The parent owns the yaw so the drag handle, the arrows and the readout all move together.
  assert.match(preview, /const \[lightboxYaw, setLightboxYaw\] = useState\(18\)/);
  assert.match(block, /rotation=\{lightboxYaw\}/);
  assert.match(block, /onRotationChange=\{setLightboxYaw\}/);
  assert.match(block, /data-product-lightbox-rotator/);
  assert.match(block, /data-product-lightbox-rotate-icon/);
  assert.match(block, /aria-label="Drag to rotate the 3D mockup"/);
  assert.match(block, /data-product-lightbox-rotate="left"/);
  assert.match(block, /data-product-lightbox-rotate="right"/);
  assert.match(block, /data-product-lightbox-rotation-value/);
  // A drag has to move the garment, not just the icon: the pointer delta feeds the yaw.
  assert.match(preview, /drag\.startYaw \+ \(event\.clientX - drag\.startX\) \* 1\.2/);
  assert.match(preview, /setLightboxYaw\(\(\(degrees % 360\) \+ 360\) % 360\)/);
  // Arrow keys turn it too, so the control is usable without a pointer.
  assert.match(block, /event\.key === "ArrowLeft"[^\n]*rotateBy\(-15\)/);
  assert.match(block, /event\.key === "ArrowRight"[^\n]*rotateBy\(15\)/);

  const mockup = readFileSync(path.join(__dirname, "..", "apps/web/src/components/EditorMockupPreview.tsx"), "utf8");
  // The mockup takes the parent's yaw when it is given one.
  assert.match(mockup, /const rotation = controlledRotation \?\? ownRotation;/);
  assert.match(mockup, /if \(controlledRotation === undefined\) setOwnRotation\(degrees\);/);
  assert.match(mockup, /<GLBGarmentSurface rotation=\{rotation\}/);
});

test("colour thumbnails skip the generic default look", () => {
  const all = mockup.mockupCandidates("chaos-theory", { color: "Navy" }, { base: "https://cdn.test", extensions: ["webp"], legacy: false });
  assert.deepEqual(all, ["https://cdn.test/mockups/product/chaos-theory/navy.webp", "https://cdn.test/mockups/product/chaos-theory/default.webp"]);

  const thumbs = mockup.mockupCandidates("chaos-theory", { color: "Navy" }, { base: "https://cdn.test", extensions: ["webp"], includeDefault: false, legacy: false });
  assert.deepEqual(thumbs, ["https://cdn.test/mockups/product/chaos-theory/navy.webp"]);

  const unknown = mockup.mockupCandidates("chaos-theory", { color: "Purple" }, { base: "https://cdn.test", extensions: ["webp"], includeDefault: false, legacy: false });
  assert.deepEqual(unknown, ["https://cdn.test/mockups/product/chaos-theory/purple.webp"], "no default look to mask the miss");
});

test("the editor and the catalogue read different mockup folders", () => {
  const product = mockup.mockupCandidates("chaos-theory", { color: "Black" }, { base: "https://cdn.test", extensions: ["webp"], legacy: false });
  assert.deepEqual(product, [
    "https://cdn.test/mockups/product/chaos-theory/black.webp",
    "https://cdn.test/mockups/product/chaos-theory/default.webp",
  ]);

  const editor = mockup.editorMockupCandidates("chaos-theory", { color: "Black", gsm: "180 GSM" }, { base: "https://cdn.test", extensions: ["webp"] });
  assert.deepEqual(editor, [
    "https://cdn.test/mockups/editor/chaos-theory/black-180-gsm.webp",
    "https://cdn.test/mockups/editor/chaos-theory/black.webp",
    "https://cdn.test/mockups/editor/chaos-theory/180-gsm.webp",
    "https://cdn.test/mockups/editor/chaos-theory/default.webp",
  ]);

  // The editor never falls back to the catalogue layout: a 4:5 photo does not fit a square panel.
  assert.equal(editor.some((url) => /\/mockups\/chaos-theory\//.test(url)), false);
});

test("editor look keys ignore fit and sleeve", () => {
  assert.deepEqual(
    mockup.editorMockupKeys("tee", { color: "White", gsm: "160 GSM" }),
    ["white-160-gsm", "white", "160-gsm", "default"],
  );
  assert.deepEqual(mockup.editorMockupKeys("tee", {}), ["default"]);
  assert.deepEqual(mockup.editorMockupKeys("", { color: "White" }), []);
});

test("without a bucket the editor asks for nothing", () => {
  assert.deepEqual(mockup.editorMockupCandidates("tee", { color: "White" }, { base: "" }), []);
});

test("the catalogue hands the product's design file to the 3D viewer", () => {
  const products = readFileSync(path.join(__dirname, "..", "apps/web/src/lib/products.ts"), "utf8");
  // migration 0014 adds the column; the read retries without it so an un-migrated shop still lists
  assert.match(products, /const PRODUCT_COLUMNS = `\$\{PRODUCT_COLUMNS_BASE\}, design_svg_url`/);
  assert.match(products, /designSvgUrl: row\.design_svg_url \?\? undefined/);
  assert.match(products, /async function withDesignColumn/);
  assert.match(products, /if \(isMissingDesignColumn\(first\.error\)\) return run\(PRODUCT_COLUMNS_BASE\)/);
  // every listing goes through it, or one page would keep asking for a column that may not exist
  const calls = products.match(/withDesignColumn\(\(columns\) => supabase/g) ?? [];
  assert.ok(calls.length >= 6, `only ${calls.length} listings use the design column`);
  assert.equal(/\.select\("id, name, slug, image_url, is_new, product_type, sub_brand, is_customizable"\)/.test(products), false,
    "a listing still pins the old column list");
});

test("a phone cover wears the phone mockup, and everything else the tee", () => {
  assert.equal(editorProduct.editorProductForProduct("Phone Cover"), "Phone");
  assert.equal(editorProduct.editorProductForProduct("Accessory", "Skull Case"), "Phone");
  assert.equal(editorProduct.editorProductForProduct("T-Shirt"), "T-Shirt");
  assert.equal(editorProduct.editorProductForProduct("Accessory", "Tote Bag"), "T-Shirt");
  assert.equal(editorProduct.editorProductForProduct(null, null), "T-Shirt");
});

test("the product page models a phone cover from its R2 pack", () => {
  // The resolver, not the pack list: a phone whose model is only on the shipped shelf still gets 3D.
  assert.match(previewSource, /const hasPhoneModel = editorProduct === "Phone" && Boolean\(resolveAssetPack\(\{ product: "Phone", variant: selection\.variant \}\)\.glb\.url\)/,
    "only the phone's own model extends the 3D view; a bag must not borrow the tee");
  assert.match(previewSource, /\|\| hasPhoneModel;/, "the phone cover gets the modelled view");
  assert.match(previewSource, /product=\{editorProduct\}/, "the surface is told which product it dresses");
  assert.match(previewSource, /const garmentColor = editorProduct === "Phone" \? undefined : PRODUCT_GARMENT_COLORS/,
    "the case keeps the model's own material instead of the T-shirt colour");
});

test("the 3D surface reads its product definition, not the T-shirt's constants", () => {
  assert.match(mockupSource, /const baseConfig = useMemo\(\(\) => editorMockupFor\(product, variant\), \[product, variant\]\)/);
  assert.match(mockupSource, /const config = useEditorMockupConfig\(baseConfig\)/, "the file decides the printed panel and its shape");
  assert.match(mockupSource, /const modelUrl = config\.modelUrl/, "the resolver already chose the file");
  assert.match(mockupSource, /const printPanel = liveMockupPanel\(config\)/);
  assert.match(mockupSource, /panel: printPanel,/);
  assert.match(mockupSource, /garmentColor=\{garmentColor \?\? config\.modelColor\}/);
  assert.match(mockupSource, /printAreas=\{config\.printAreas\}/);
});

test("a print-area mockup cuts the artwork to the product's own shape", () => {
  assert.match(mockupSource, /clipArea=\{config\.hideSourceImage \? config\.printAreas\?\.\[0\] \?\? null : null\}/);
  assert.match(mockupSource, /printAreaAlphaDocument\(clip\)/);
  assert.match(mockupSource, /alphaMapRef\.current = alpha/);
  assert.match(mockupSource, /alphaMap,/);
});

test("the print-area guide is a hairline, and not painted on a print-area mockup", () => {
  assert.match(mockupSource, /printArea && !config\.hideSourceImage &&/,
    "the whole surface prints, so an outline over the artwork is noise");
  assert.match(mockupSource, /strokeWidth=\{Math\.max\(0\.5, view\.width \* 0\.006\)\}/,
    "an 8-unit stroke is a band on the phone's 67-unit mockup");
});
