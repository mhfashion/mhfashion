// Product cards must show a picture even when the catalogue has no `image_url` and R2 has no mockup for
// the slug. The fallback draws the product's own type and prints its name, so a card never shows a
// garment the shop does not sell. These tests pin the type map, the name fitting and the card wiring.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const loaded = new Map();

function loadModule(relativePath) {
  const sourcePath = path.join(__dirname, "..", relativePath);
  const cached = loaded.get(sourcePath);
  if (cached) return cached.exports;
  const compiled = ts.transpileModule(readFileSync(sourcePath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
    fileName: sourcePath,
  }).outputText;
  const module = { exports: {} };
  loaded.set(sourcePath, module);
  const localRequire = (id) => {
    if (id.startsWith("@/")) return loadModule(`apps/web/src/${id.slice(2)}.ts`);
    return require(id);
  };
  new Function("module", "exports", "require", compiled)(module, module.exports, localRequire);
  return module.exports;
}

const read = (relativePath) => readFileSync(path.join(__dirname, "..", relativePath), "utf8");
const artwork = loadModule("apps/web/src/components/ProductArtwork.tsx");

test("every product type is drawn as itself", () => {
  const cases = [
    ["T-shirt", "tee"],
    ["T-Shirt", "tee"],
    ["Kids T-Shirt", "tee"],
    ["Hoodie", "hoodie"],
    ["Polo", "polo"],
    ["Jersey", "jersey"],
    ["Cap", "cap"],
    ["Cup", "cup"],
    ["Bag", "bag"],
    ["Tote Bag", "bag"],
    ["Phone Cover", "phone"],
    ["Football", "ball"],
  ];
  for (const [type, kind] of cases) {
    assert.equal(artwork.productArtKind(type, "Some Piece"), kind, `${type} is not drawn as ${kind}`);
  }
  // A missing type falls back to a garment rather than to nothing.
  assert.equal(artwork.productArtKind(undefined, "Mystery"), "tee");
});

test("a product name fits the chest print in one or two short lines", () => {
  assert.deepEqual(artwork.productArtLines("X Marks"), ["X MARKS"]);
  assert.deepEqual(artwork.productArtLines("Butterfly Effect"), ["BUTTERFLY", "EFFECT"]);
  // A garment word wins over "football": the jersey product is a jersey, not a ball.
  assert.equal(artwork.productArtKind("Jersey", "Football Jersey"), "jersey");
  assert.equal(artwork.productArtKind("Cup", "Mug 01"), "cup");
  assert.equal(artwork.productArtKind(null, "Football"), "ball");
  assert.deepEqual(artwork.productArtLines("Lost In Space"), ["LOST IN", "SPACE"]);
  assert.deepEqual(artwork.productArtLines("Shadow Hunter"), ["SHADOW", "HUNTER"]);
  const long = artwork.productArtLines("Supercalifragilisticexpialidocious Lettering");
  assert.equal(long.length, 2);
  for (const line of long) assert.ok(line.length <= 13, `"${line}" is too long for the print area`);
});

test("the colour is deterministic and never invents a new one", () => {
  assert.equal(artwork.productArtColor("butterfly-effect", "Butterfly Effect"), artwork.productArtColor("butterfly-effect", "Butterfly Effect"));
  const colours = ["chaos-theory", "butterfly-effect", "lost-in-space", "x-marks", "dreaming", "shadow-hunter"].map((slug) =>
    artwork.productArtColor(slug, slug),
  );
  assert.ok(new Set(colours).size > 1, "every product was painted the same colour");
  for (const colour of colours) assert.match(colour, /^#[0-9a-f]{6}$/i);
});

test("the card shows the artwork when the catalogue has no photo", () => {
  const card = read("apps/web/src/components/ProductCard.tsx");
  assert.match(card, /import ProductCard3D from "@\/components\/ProductCard3D"/);
  assert.match(card, /product\.imageUrl \? \(/);
  assert.match(card, /\) : \(\s*<ProductCard3D product=\{product\} \/>/);
  assert.doesNotMatch(card, /Shirt size=/, "the empty shirt glyph placeholder came back");

  // The card picture is the 3D garment; the flat artwork is what shows until the snapshot lands.
  const three = read("apps/web/src/components/ProductCard3D.tsx");
  assert.match(three, /<ProductArtwork product=\{product\} \/>/);
  assert.match(three, /data-product-card-3d=\{image \? "snapshot" : !threeDimensional \|\| phase === "failed" \? "artwork" : phase === "rendering" \? "rendering" : "loading"\}/);
  // The flat artwork is the base layer of every card, so the box shows a garment from the first paint
  // even where WebGL is unavailable or the 3D frame is still on its way. The snapshot sits on top.
  const branches = three.slice(three.indexOf("data-product-card-3d"), three.indexOf("{phase === \"rendering\" ? ("));
  assert.ok(branches.includes("<ProductArtwork"), "the card no longer paints the drawing");
  assert.match(branches, /absolute inset-0 h-full w-full object-contain/, "the snapshot is an overlay, not a replacement");
  assert.match(branches, /onError=\{/, "a picture that fails to load falls back to the drawing");

  const component = read("apps/web/src/components/ProductArtwork.tsx");
  // A role=img with a name keeps the card link named for a screen reader.
  assert.match(component, /role="img"/);
  assert.match(component, /aria-label=\{product\.name\}/);
  assert.match(component, /data-product-artwork=\{kind\}/);
  // The studio backdrop is on the wrapper so a wide card box does not crop the garment.
  assert.match(component, /preserveAspectRatio="xMidYMid meet"/);
  // The studio backdrop is a theme token now, so both themes paint their own gradient.
  assert.match(component, /background: "var\(--card-art-backdrop\)"/);
  const css = read("apps/web/src/app/globals.css");
  assert.equal((css.match(/--card-art-backdrop: radial-gradient/g) ?? []).length, 2, "light and dark each declare the backdrop");
});

test("the wishlist heart stays readable over the light product image", () => {
  const card = read("apps/web/src/components/ProductCard.tsx");
  assert.match(card, /rounded-full bg-white\/85 text-\[#1a1f16\]/, "the heart lost its light chip and vanishes on a photo");
});

test("the card renders the 3D garment once, then keeps the picture as a PNG", () => {
  const three = read("apps/web/src/components/ProductCard3D.tsx");
  // three.js is fetched only when a card is about to render, never in the home page's first bundle.
  assert.match(three, /dynamic\(\s*\n?\s*\(\) => import\("@\/components\/EditorMockupPreview"\)\.then\(\(module\) => module\.Product3DMockup\),\s*\n?\s*\{ ssr: false \},/);
  assert.match(three, /<Product3DMockup\s*\n\s*capture/, "the snapshot needs a readable drawing buffer");
  // A frame taken before the model was framed is a bare backdrop with a speck in it. Caching that is
  // how a card goes empty forever (the owner's live shop showed exactly that), so it is refused.
  assert.match(three, /function garmentCoverage\(/, "the capture has no coverage check");
  assert.match(three, /coverage\.widthShare < 0\.12 \|\| coverage\.heightShare < 0\.12/, "a speck in a bare backdrop is not a picture");
  assert.match(three, /coverage\.widthShare \* coverage\.heightShare < 0\.04/, "a light, narrow case is a picture; a blank frame is not");
  // A grid of forty cards cannot hold forty WebGL contexts: two render at a time and the rest wait.
  assert.match(three, /const MAX_CONCURRENT = 2;/);
  assert.match(three, /new IntersectionObserver/, "every card would render on load");
  assert.match(three, /rootMargin: "240px"/);
  // The cache key carries the design file, so replacing the artwork re-renders that card only.
  assert.match(three, /const key = `\$\{product\.id\}\|\$\{product\.designSvgUrl \?\? ""\}\|\$\{theme\}`/, "the snapshot is cached per theme");
  assert.match(three, /const SNAPSHOT_LIMIT = 60;/);
  // The picture survives a reload, so a returning visitor sees the 3D on the first paint.
  assert.match(three, /const STORAGE_KEY = "mh-fashion-card-3d-v4";/, "the key moved, so a blank cached picture is dropped");
  // A tee wears the T-shirt and a phone cover the case; a cup or tote keeps its own drawn garment.
  assert.match(three, /const editorProduct = kind === "tee" \? \("T-Shirt" as const\) : kind === "phone" \? \("Phone" as const\) : null;/);
  assert.match(three, /const threeDimensional = editorProduct !== null;/);
  assert.match(three, /product=\{editorProduct \?\? "T-Shirt"\}/);
  assert.match(three, /if \(!threeDimensional \|\| startedRef\.current\) return;/);
  assert.match(three, /persistCard\(key, url\)/);
  assert.match(three, /const cached = snapshots\.get\(key\) \?\? storedList\(\)\.find\(\(item\) => item\.key === key\)\?\.image/);
  assert.match(three, /small\.toDataURL\("image\/jpeg", 0\.86\)/);
  // A model that never loads leaves the flat artwork and must not hold a slot.
  assert.match(three, /\}, 12000\);/);
  assert.match(three, /failed\.add\(key\)/);
});

test("the 3D card wears the design file, or the product name when there is none", () => {
  const withDesign = artwork.productCardDesignSvg({
    id: "p1",
    slug: "butterfly-effect",
    name: "Butterfly Effect",
    designSvgUrl: "data:image/svg+xml;utf8,<svg/>",
  });
  assert.match(withDesign, /viewBox="0 0 1000 1200"/);
  assert.match(withDesign, /<image href="data:image\/svg\+xml;utf8,&lt;svg\/&gt;"/, "the design file is not embedded");
  assert.doesNotMatch(withDesign, /<text/, "a design file must not also print the name");

  const withoutDesign = artwork.productCardDesignSvg({ id: "p2", slug: "x-marks", name: "X Marks" });
  assert.match(withoutDesign, /<text x="500" y="600" text-anchor="middle"/);
  assert.match(withoutDesign, />X MARKS</);
  // Ink follows the garment: dark on a light shirt, off-white on a dark one.
  assert.equal(artwork.productArtInk("x-marks", "X Marks"), "#f8f7f2");
  assert.notEqual(artwork.productArtInk("mystery-piece", "Mystery"), artwork.productArtColor("mystery-piece", "Mystery"));
});
