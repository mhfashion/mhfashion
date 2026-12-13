const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const { collectionSlugForType, matchesCollection } = loadModule("apps/web/src/lib/collections.ts");
const read = (file) => readFileSync(path.join(__dirname, "..", file), "utf8");

test("a product kind maps to the slug the Collections menu links to", () => {
  assert.equal(collectionSlugForType("T-Shirt"), "t-shirts");
  assert.equal(collectionSlugForType("Kids T-Shirt"), "kids");
  assert.equal(collectionSlugForType("Phone Cover"), "phone-covers");
  assert.equal(collectionSlugForType("Bag"), "bags");
  assert.equal(collectionSlugForType("Cup"), "cups");
  assert.equal(collectionSlugForType("Hoodie"), "hoodies");
  assert.equal(collectionSlugForType("Jersey"), "jersey", "an unknown kind keeps a readable slug");
  assert.equal(collectionSlugForType(undefined), "");
});

test("a collection keeps only its own products", () => {
  assert.equal(matchesCollection("T-Shirt", "t-shirts"), true);
  assert.equal(matchesCollection("Kids T-Shirt", "t-shirts"), false, "kids tees have their own collection");
  assert.equal(matchesCollection("Kids T-Shirt", "kids"), true);
  assert.equal(matchesCollection("Phone Cover", "phone-covers"), true);
  assert.equal(matchesCollection("Tote Bag", "bags"), true);
  assert.equal(matchesCollection("Mug 01", "cups"), true);
  assert.equal(matchesCollection("Hoodie X", "hoodies"), true);
  assert.equal(matchesCollection("T-Shirt", "bags"), false);
  assert.equal(matchesCollection("T-Shirt", ""), true, "no collection shows everything");
  assert.equal(matchesCollection("Jersey", "jersey"), true, "an unknown collection matches its own slug");
});

test("the home page rows link where the owner asked", () => {
  const page = read("apps/web/src/app/page.tsx");
  // Popular Products -> /popular, New Arrivals -> /new. The kind rows are gone (owner, 2026-12-13):
  // a row per kind left four empty slots beside a lone card.
  assert.match(page, /<T k="home\.popular" \/><\/h2><a href="\/popular"/);
  assert.match(page, /<T k="home\.newArrivals" \/><\/h2><a href="\/new"/);
  assert.equal(/collections\?category=/.test(page), false, "a kind-row link came back");
});

test("the listing pages show two rows and a More button that adds two more", () => {
  const grid = read("apps/web/src/components/ProductGridMore.tsx");
  assert.match(grid, /const ROWS = 2;/);
  assert.match(grid, /const perPage = Math\.max\(1, columns \* ROWS\);/);
  assert.match(grid, /data-products-more/);
  assert.match(grid, /onClick=\{\(\) => setPages\(\(value\) => value \+ 1\)\}/);
  assert.match(grid, /\{t\("products\.more"\)\}/);
  // The column count comes from the rendered grid, so a phone shows 2 x 2 and a desktop 2 x 5.
  assert.match(grid, /getComputedStyle\(grid\)\.gridTemplateColumns/);

  for (const file of ["apps/web/src/app/new/page.tsx", "apps/web/src/app/popular/page.tsx", "apps/web/src/app/collections/page.tsx"]) {
    assert.match(read(file), /ProductGridMore/, `${file} lost the two-row grid`);
  }
});

test("the collections page filters by ?category and names the collection", () => {
  const page = read("apps/web/src/app/collections/page.tsx");
  assert.match(page, /searchParams: Promise<\{ category\?: string \}>/);
  assert.match(page, /matchesCollection\(product\.productType, category\)/);
  assert.match(page, /data-collection-products=\{category \?\? "featured"\}/);
  // Every tile links to its own collection, not to the same anchor.
  assert.match(page, /href=\{slug \? `\/collections\?category=\$\{slug\}#collection-products` : "#collection-products"\}/);
  assert.match(page, /slug: "hoodies"/);
});
