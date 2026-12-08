const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const reviews = loadModule("apps/web/src/lib/product-reviews.ts");

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

function withStorage(storage, run) {
  const previous = globalThis.window;
  globalThis.window = { localStorage: storage };
  try {
    return run();
  } finally {
    globalThis.window = previous;
  }
}

test("a review needs a whole rating, an id and a date", () => {
  const kept = reviews.normalizeProductReviews([
    { id: "a", rating: 5, at: "2026-12-01T10:00:00.000Z", name: "Aye", comment: "  fits well  " },
    { id: "b", rating: 0, at: "2026-12-01T10:00:00.000Z" },
    { id: "c", rating: 6, at: "2026-12-01T10:00:00.000Z" },
    { id: "d", rating: "4.6", at: "2026-12-02T10:00:00.000Z" },
    { rating: 4, at: "2026-12-01T10:00:00.000Z" },
    { id: "e", rating: 4 },
    null,
    "nope",
  ]);
  assert.deepEqual(kept.map((review) => review.id), ["d", "a"]);
  assert.equal(kept[1].comment, "fits well");
  assert.equal(kept[0].rating, 5, "a fractional rating rounds to the nearest star");
});

test("the list is newest first and never grows past the cap", () => {
  const raw = Array.from({ length: 30 }, (_, index) => ({
    id: `r${index}`,
    rating: 5,
    at: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
    name: "Shopper",
    comment: "",
  }));
  const kept = reviews.normalizeProductReviews(raw);
  assert.equal(kept.length, reviews.REVIEW_LIMIT);
  assert.equal(kept[0].id, "r29");
});

test("a review is saved per product and read back", () => {
  const storage = fakeStorage();
  withStorage(storage, () => {
    assert.deepEqual(reviews.readProductReviews("p1"), []);
    reviews.addProductReview("p1", { rating: 4, name: "  ", comment: " good ", at: "2026-12-01T10:00:00.000Z" });
    reviews.addProductReview("p2", { rating: 2, name: "Ko", at: "2026-12-01T11:00:00.000Z" });
    const p1 = reviews.readProductReviews("p1");
    assert.equal(p1.length, 1);
    assert.equal(p1[0].name, "Shopper", "an empty name falls back to Shopper");
    assert.equal(p1[0].comment, "good");
    assert.equal(reviews.readProductReviews("p2")[0].rating, 2);
    assert.deepEqual(reviews.readProductReviews(""), [], "no product means no list");
  });
});

test("a rating outside one to five writes nothing", () => {
  const storage = fakeStorage();
  withStorage(storage, () => {
    assert.deepEqual(reviews.addProductReview("p1", { rating: 0 }), []);
    assert.deepEqual(reviews.addProductReview("p1", { rating: 9 }), []);
    assert.equal(storage.data.size, 0, "an invalid review is not written");
  });
});

test("storage that throws still returns the review for this visit", () => {
  const storage = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("full");
    },
  };
  withStorage(storage, () => {
    const saved = reviews.addProductReview("p1", { rating: 5, at: "2026-12-01T10:00:00.000Z" });
    assert.equal(saved.length, 1);
    assert.equal(saved[0].rating, 5);
  });
});

test("the summary figures come from the list, not from the store", () => {
  assert.equal(reviews.reviewAverage([]), null);
  assert.equal(reviews.reviewAverage([{ rating: 5 }, { rating: 4 }]), 4.5);
  assert.equal(reviews.reviewStars(3), "★★★☆☆");
  assert.equal(reviews.reviewStars(9), "★★★★★");
});

test("the product page offers a way to give a rating", () => {
  const page = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductDetailClient.tsx"), "utf8");
  assert.match(page, /<ProductReviews productId=\{product\.id\} focusSignal=\{reviewFocus\} \/>/);
  assert.match(page, /data-review-write/);
  assert.match(page, /setActiveTab\("reviews"\); setReviewFocus\(\(value\) => value \+ 1\)/);
  // The rating box used to show a score with no way to add one; the lead text alone was not a form.
  assert.equal(/activeTab === "reviews" && <p/.test(page), false, "the reviews tab is still a paragraph");

  const panel = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductReviews.tsx"), "utf8");
  assert.match(panel, /data-review-star=\{value\}/);
  assert.match(panel, /aria-pressed=\{rating === value\}/);
  assert.match(panel, /data-review-submit/);
  assert.match(panel, /role="alert"/);
  assert.match(panel, /role="status"/);
  assert.match(panel, /setReviews\(addProductReview\(productId, \{ rating, name, comment \}\)\)/);
});

test("the zoom button sits in the corner that has no control in it", () => {
  const preview = readFileSync(path.join(__dirname, "..", "apps/web/src/components/ProductMockupPreview.tsx"), "utf8");
  assert.match(preview, /data-product-zoom[\s\S]{0,200}absolute bottom-2 right-2 z-20/);
  assert.equal(/absolute right-2 top-2 z-20/.test(preview), false, "the zoom pill is back over the media box top");
});
