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
  assert.match(three, /data-product-card-3d=\{image \? "snapshot" : phase === "failed" \? "artwork" : phase === "rendering" \? "rendering" : "loading"\}/);
  // The flat artwork is the fallback, never the first paint: nothing that later turns into a
  // different picture is shown while the first frame renders.
  const branches = three.slice(three.indexOf("data-product-card-3d"), three.indexOf("{phase === \"rendering\" ? ("));
  assert.ok(branches.indexOf('phase === "failed" ? (') < branches.indexOf("<ProductArtwork"), "the artwork is no longer the fallback branch");
  assert.match(branches, /style=\{\{ background: CARD_BACKDROP \}\}/);

  const component = read("apps/web/src/components/ProductArtwork.tsx");
  // A role=img with a name keeps the card link named for a screen reader.
  assert.match(component, /role="img"/);
  assert.match(component, /aria-label=\{product\.name\}/);
  assert.match(component, /data-product-artwork=\{kind\}/);
  // The studio backdrop is on the wrapper so a wide card box does not crop the garment.
  assert.match(component, /preserveAspectRatio="xMidYMid meet"/);
  assert.match(component, /radial-gradient/);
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
  assert.match(three, /canvas\.toDataURL\("image\/png"\)/);
  // A grid of forty cards cannot hold forty WebGL contexts: two render at a time and the rest wait.
  assert.match(three, /const MAX_CONCURRENT = 2;/);
  assert.match(three, /new IntersectionObserver/, "every card would render on load");
  assert.match(three, /rootMargin: "240px"/);
  // The cache key carries the design file, so replacing the artwork re-renders that card only.
  assert.match(three, /const key = `\$\{product\.id\}\|\$\{product\.designSvgUrl \?\? ""\}`/);
  assert.match(three, /const SNAPSHOT_LIMIT = 60;/);
  // The picture survives a reload, so a returning visitor sees the 3D on the first paint.
  assert.match(three, /const STORAGE_KEY = "mh-fashion-card-3d-v1";/);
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
