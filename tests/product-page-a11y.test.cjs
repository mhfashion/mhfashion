// The product page needs a catalogue to render, and the local build has none, so these are asserted
// against the component source: a shopper who cannot see the highlighted swatch has to be told which
// size, colour and price are selected, and a changed total has to be spoken.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductDetailClient.tsx"), "utf8");

const optionButton = source.slice(source.indexOf("function OptionButton"), source.indexOf("function OptionGroup"));

test("a size/material/fit/sleeve/GSM option states whether it is the chosen one", () => {
  assert.match(optionButton, /aria-pressed=\{selected\}/, "OptionButton does not expose its selected state");
});

test("a colour swatch states whether it is the chosen one", () => {
  const anchor = source.indexOf('aria-label={name}', source.indexOf('group.key === "color"'));
  const swatches = source.slice(anchor, anchor + 300);
  assert.match(swatches, /aria-pressed=\{selectedColor === name\}/, "colour swatches do not expose their selected state");
  assert.match(swatches, /aria-label=\{name\}/, "a swatch has no accessible name");
});

test("choosing a variant announces the new price", () => {
  const price = source.match(/<span[^>]*data-product-price[^>]*>/);
  assert.ok(price, "the price span lost its data-product-price marker");
  assert.match(price[0], /aria-live="polite"/, "the price changes silently");
});

test("pressing the quantity buttons announces the new quantity", () => {
  const quantity = source.match(/<span[^>]*data-product-quantity[^>]*>/);
  assert.ok(quantity, "the quantity span lost its data-product-quantity marker");
  assert.match(quantity[0], /aria-live="polite"/, "the quantity changes silently");
});

test("the buying controls and the variant warning are still wired", () => {
  for (const marker of ["data-add-to-cart", "data-buy-now", "data-variant-warning", 'role="status"']) {
    assert.ok(source.includes(marker), `${marker} disappeared from the product page`);
  }
});

test("every option control on the buying box is the same height", () => {
  const page = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductDetailClient.tsx"), "utf8");
  // Size boxes, material/GSM pills and the colour swatches share one height, or the rows look ragged.
  assert.match(page, /inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-md border px-2 text-\[9px\]/);
  assert.match(page, /h-7 w-7 rounded-full border/);
  assert.equal(/h-5 w-5 rounded-full/.test(page), false, "the swatches dropped back to 20px");
  assert.equal(/px-1\.5 py-1 text-\[8px\]/.test(page), false, "an option button kept its own padding");
});
