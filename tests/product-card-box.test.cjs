const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (file) => readFileSync(path.join(__dirname, "..", file), "utf8");

test("the product card keeps its square box and the picture fills the leftover height", () => {
  const card = read("apps/web/src/components/ProductCard.tsx");
  // The owner asked for equal boxes, not a different shape: the card is the same square it always was.
  assert.match(card, /<article className=\{`group flex h-full aspect-square min-h-0 w-full min-w-0 flex-col/);
  assert.match(card, /relative block min-h-0 flex-1 overflow-hidden rounded-lg/);
});

test("every listing keeps the square card shell", () => {
  for (const file of [
    "apps/web/src/app/products/page.tsx",
    "apps/web/src/app/new/page.tsx",
    "apps/web/src/app/popular/page.tsx",
    "apps/web/src/app/search/page.tsx",
    "apps/web/src/app/wishlist/page.tsx",
  ]) {
    assert.match(read(file), /aspect-square[^"]*overflow-hidden rounded-xl/, `${file} lost its square card shell`);
  }
});

test("the mh-fashion card holds its star row inside the card border", () => {
  const page = read("apps/web/src/app/mh-fashion/page.tsx");
  // A block wrapper sized itself from the card's `h-full` and ignored the star row, which then painted
  // outside the border. The card now sits in a square slot inside a flex column.
  assert.match(page, /className="relative flex flex-col rounded-xl border border-border bg-bg-surface p-2\.5 shadow-sm"/);
  assert.match(page, /<div className="aspect-square w-full min-h-0"><ProductCard product=\{product\} \/><\/div>/);
});

test("the home page lists the other products one per row", () => {
  const page = read("apps/web/src/app/page.tsx");
  assert.match(page, /import ProductRow from "@\/components\/ProductRow";/);
  assert.match(page, /const shelved = new Set\(\[\.\.\.popular, \.\.\.fresh\]\.map\(\(product\) => product\.id\)\);/);
  assert.match(page, /const more = catalogue\.filter\(\(product\) => !shelved\.has\(product\.id\)\);/);
  assert.match(page, /<section data-more-products/);
  assert.match(page, /more\.map\(\(product\) => <ProductRow key=\{product\.id\} product=\{product\} \/>\)/);

  const row = read("apps/web/src/components/ProductRow.tsx");
  assert.match(row, /data-product-row=\{product\.id\}/, "a row names itself for the probes");
  assert.match(row, /formatRangeKs\(product\.priceMinKs, product\.priceMaxKs\)/);
  assert.match(row, /\{t\("product\.buy"\)\}/);
});

test("the footer is content-sized, not padded out to a minimum", () => {
  const footer = read("apps/web/src/components/Footer.tsx");
  assert.equal(/min-h-\[862px\]|md:min-h-\[349px\]/.test(footer), false, "the empty band under the payment row is back");
  assert.match(footer, /pb-\[calc\(4\.5rem\+env\(safe-area-inset-bottom\)\)\] md:pb-6/, "the phone bottom nav clearance went missing");
});
