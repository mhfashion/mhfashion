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
    "apps/web/src/app/search/page.tsx",
    "apps/web/src/app/wishlist/page.tsx",
  ]) {
    assert.match(read(file), /aspect-square[^"]*overflow-hidden rounded-xl/, `${file} lost its square card shell`);
  }
  // /new, /popular and the collections share one grid, so its shell is the one that matters there.
  assert.match(read("apps/web/src/components/ProductGridMore.tsx"), /relative flex aspect-square min-h-0 flex-col overflow-hidden rounded-xl/);
});

test("the mh-fashion card holds its star row inside the card border", () => {
  const page = read("apps/web/src/app/mh-fashion/page.tsx");
  // A block wrapper sized itself from the card's `h-full` and ignored the star row, which then painted
  // outside the border. The card now sits in a square slot inside a flex column.
  assert.match(page, /className="relative flex flex-col rounded-xl border border-border bg-bg-surface p-2\.5 shadow-sm"/);
  assert.match(page, /<div className="aspect-square w-full min-h-0"><ProductCard product=\{product\} \/><\/div>/);
});

test("the home page shows the other products as cards in the two shelves, not as extra rows", () => {
  const page = read("apps/web/src/app/page.tsx");
  // The owner rejected the one-per-row "More Products" list twice: phone covers, bags and mugs belong in
  // the same card rows as the tees (2026-12-08). A row per kind left four empty slots beside a lone card,
  // so the home page is the two shelves only (Plan §15.1).
  assert.equal(/data-more-products|ProductRow/.test(page), false, "the one-per-row list is back");
  assert.equal(/data-category-shelf|shelfRowsByType/.test(page), false, "the sparse per-kind rows are back");
  assert.match(page, /<ProductStrip products=\{popular\} badges \/>/);
  assert.match(page, /<ProductStrip products=\{fresh\} badges \/>/);

  const shelves = read("apps/web/src/lib/product-shelves.ts");
  // The rows make room for another kind of product instead of repeating one kind.
  assert.match(shelves, /const candidate = ordered\.find\(\(product\) => typeOf\(product\) === type\);/);
  assert.match(shelves, /shelf\.filter\(\(other\) => typeOf\(other\) === typeOf\(product\)\)\.length > 1/);
});

test("the footer is content-sized, not padded out to a minimum", () => {
  const footer = read("apps/web/src/components/Footer.tsx");
  assert.equal(/min-h-\[862px\]|md:min-h-\[349px\]/.test(footer), false, "the empty band under the payment row is back");
  assert.match(footer, /pb-\[calc\(4\.5rem\+env\(safe-area-inset-bottom\)\)\] md:pb-6/, "the phone bottom nav clearance went missing");
});
