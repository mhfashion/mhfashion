const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const read = (file) => readFileSync(path.join(__dirname, "..", file), "utf8");

test("the product card is content-sized and the picture box is the square", () => {
  const card = read("apps/web/src/components/ProductCard.tsx");
  // `h-full aspect-square` resolved the square from the card's own content height when the parent had
  // no definite height, so the card grew wider than the box holding it and its price row overflowed.
  assert.match(card, /<article className=\{`group flex min-h-0 w-full min-w-0 flex-col/);
  assert.equal(/h-full aspect-square/.test(card), false, "the card grew past its parent again");
  assert.match(card, /relative block aspect-square w-full overflow-hidden rounded-lg/);
});

test("no listing wraps the card in a square box that clips it", () => {
  for (const file of [
    "apps/web/src/app/products/page.tsx",
    "apps/web/src/app/new/page.tsx",
    "apps/web/src/app/popular/page.tsx",
    "apps/web/src/app/search/page.tsx",
    "apps/web/src/app/wishlist/page.tsx",
    "apps/web/src/app/mh-fashion/page.tsx",
  ]) {
    const source = read(file);
    assert.equal(/aspect-square overflow-hidden rounded-xl/.test(source), false, `${file} clips the card again`);
  }
});

test("the mh-fashion card holds its star row", () => {
  const page = read("apps/web/src/app/mh-fashion/page.tsx");
  // A block wrapper with the card's `h-full` inside it ignored the star row when it sized the box.
  assert.match(page, /className="relative flex flex-col rounded-xl border border-border bg-bg-surface p-2\.5 shadow-sm"/);
});

test("the footer is content-sized, not padded out to a minimum", () => {
  const footer = read("apps/web/src/components/Footer.tsx");
  assert.equal(/min-h-\[862px\]|md:min-h-\[349px\]/.test(footer), false, "the empty band under the payment row is back");
  assert.match(footer, /pb-\[calc\(4\.5rem\+env\(safe-area-inset-bottom\)\)\] md:pb-6/, "the phone bottom nav clearance went missing");
});
