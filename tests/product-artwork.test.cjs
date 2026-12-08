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
  assert.match(card, /import ProductArtwork from "@\/components\/ProductArtwork"/);
  assert.match(card, /product\.imageUrl \? \(/);
  assert.match(card, /\) : \(\s*<ProductArtwork product=\{product\} \/>/);
  assert.doesNotMatch(card, /Shirt size=/, "the empty shirt glyph placeholder came back");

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
