const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const root = path.join(__dirname, "..");
const guide = loadModule("apps/web/src/lib/admin-guide-posts.ts");
const admin = loadModule("apps/web/src/lib/admin-demo-data.ts");
const starter = loadModule("apps/web/src/lib/guide-starter.ts");

function draft(overrides = {}) {
  const base = guide.emptyGuidePostDraft();
  return {
    ...base,
    title: "How to choose a size",
    slug: "how-to-choose-a-size",
    excerpt: "Measure a shirt you already wear, then read the chart the same way.",
    sections: [{ ...guide.emptyGuideSection(), heading: "Measure first", paragraphs: ["Lay the shirt flat."] }],
    ...overrides,
  };
}

test("the address is the title, folded to lowercase words", () => {
  assert.equal(guide.slugifyGuideTitle("How to Choose a Size"), "how-to-choose-a-size");
  assert.equal(guide.slugifyGuideTitle("  အင်္ကျီ  &  Size — 2026 "), "size-2026", "Myanmar words cannot be in an address");
  assert.equal(guide.slugifyGuideTitle("!!!"), "", "nothing usable is empty, not a dash");
  assert.equal(guide.GUIDE_SLUG_PATTERN.test("draft-2026"), true);
  assert.equal(guide.GUIDE_SLUG_PATTERN.test("Draft-2026"), false, "uppercase is not an address");
});

test("every rule names its field, so the drawer can mark that input", () => {
  const issues = guide.guideDraftIssues(guide.emptyGuidePostDraft());
  assert.deepEqual(Object.keys(issues).sort(), ["excerpt", "sections", "slug", "title"]);
  assert.equal(guide.guideDraftIssues(draft()).title, undefined);

  const long = guide.guideDraftIssues(draft({ excerpt: "x".repeat(guide.GUIDE_EXCERPT_MAX + 1) }));
  assert.match(long.excerpt, /under 300/);

  const headingless = guide.guideDraftIssues(draft({ sections: [{ ...guide.emptyGuideSection(), heading: "", paragraphs: ["Body"] }] }));
  assert.match(headingless.sections, /heading and at least one paragraph/);

  const bodyless = guide.guideDraftIssues(draft({ sections: [{ ...guide.emptyGuideSection(), heading: "Head", paragraphs: [] }] }));
  assert.match(bodyless.sections, /heading and at least one paragraph/);

  const tooMany = guide.guideDraftIssues(draft({
    sections: Array.from({ length: guide.GUIDE_SECTION_LIMIT + 1 }, () => ({ ...guide.emptyGuideSection(), heading: "H", paragraphs: ["p"] })),
  }));
  assert.match(tooMany.sections, /up to 12/);

  const seo = guide.guideDraftIssues(draft({ seoTitle: "t".repeat(71), seoDescription: "d".repeat(161) }));
  assert.match(seo.seoTitle, /under 70/);
  assert.match(seo.seoDescription, /under 160/);
});

test("a saved post is trimmed, timed and keeps the day it first published", () => {
  const saved = guide.guidePostFromDraft(
    draft({ title: "  How to choose a size  ", sections: [{ ...guide.emptyGuideSection(), heading: " H ", paragraphs: ["  one  ", ""], bullets: [" a "] }] }),
    undefined,
    "2026-12-08T10:00:00.000Z",
  );
  assert.equal(saved.title, "How to choose a size");
  assert.deepEqual(saved.sections[0].paragraphs, ["one"], "a blank paragraph is dropped");
  assert.deepEqual(saved.sections[0].bullets, ["a"]);
  assert.equal(saved.readingMinutes, 1);
  assert.equal(saved.publishedAt, null, "a draft has no publish date");

  const published = guide.guidePostFromDraft(draft({ status: "Published" }), undefined, "2026-12-08T10:00:00.000Z");
  assert.equal(published.publishedAt, "2026-12-08T10:00:00.000Z");

  const republished = guide.guidePostFromDraft(
    draft({ status: "Published" }),
    { ...published, publishedAt: "2026-01-01T00:00:00.000Z" },
    "2026-12-08T10:00:00.000Z",
  );
  assert.equal(republished.publishedAt, "2026-01-01T00:00:00.000Z", "editing never re-dates a live article");
});

test("reading time follows the words, not the section count", () => {
  const words = Array.from({ length: 620 }, () => "word").join(" ");
  const sections = [{ ...guide.emptyGuideSection(), heading: "Head", paragraphs: [words] }];
  assert.equal(guide.guideReadingMinutes("T", sections), 3);
  assert.equal(guide.guideReadingMinutes("", []), 1, "an empty post still reads as one minute");
});

test("the address cannot collide with another post or a live article", () => {
  const posts = [{ ...draft(), id: "a" }];
  assert.equal(guide.guideSlugTaken(posts, "how-to-choose-a-size"), true);
  assert.equal(guide.guideSlugTaken(posts, "how-to-choose-a-size", "a"), false, "a post may keep its own address");
  const live = starter.GUIDE_STARTER_CATALOG.posts[0].slug;
  assert.equal(guide.guideSlugTaken([], live), true, "a live article is not overwritten by a new one");
});

test("the list is written, replaced and deleted without mutating the input", () => {
  const first = { ...draft(), id: "a" };
  const saved = guide.upsertGuidePost([], first);
  assert.equal(saved.length, 1);
  const renamed = guide.upsertGuidePost(saved, { ...first, title: "Renamed" });
  assert.equal(renamed.length, 1, "the same id replaces, never duplicates");
  assert.equal(renamed[0].title, "Renamed");
  assert.equal(saved[0].title, "How to choose a size", "the input list is untouched");
  assert.deepEqual(guide.removeGuidePost(renamed, "a"), []);
});

test("a stored blob is repaired on read instead of white-screening the screen", () => {
  const stored = admin.normalizeGuidePosts([
    null,
    "nope",
    { title: "No address", slug: "" },
    { title: "Uppercase", slug: "Bad Slug" },
    {
      title: "Real post",
      slug: "real-post",
      sections: [{ heading: "Head", paragraphs: ["Body", 5], bullets: null }],
      tags: [{ en: "size" }, { my: "no english" }, null],
      productSlugs: ["classic-t-shirt", 7],
    },
  ]);
  assert.equal(stored.length, 1, "only the usable entry survives");
  assert.deepEqual(stored[0].sections[0].paragraphs, ["Body"]);
  assert.deepEqual(stored[0].sections[0].bullets, []);
  assert.deepEqual(stored[0].tags, [{ en: "size", my: "size" }]);
  assert.deepEqual(stored[0].productSlugs, ["classic-t-shirt"]);
  assert.equal(stored[0].status, "Draft");
  assert.equal(stored[0].categorySlug, "product-guide", "a missing category lands in the product guide");
  assert.deepEqual(admin.normalizeGuidePosts(undefined), []);
});

test("the seed store starts with no guide posts and a stable empty list", () => {
  const data = admin.createAdminDemoData(new Date("2026-12-08T00:00:00.000Z"));
  assert.deepEqual(data.guidePosts, []);
});

test("search text carries both tag languages and the category", () => {
  const post = { ...draft(), id: "a", tags: [{ en: "size", my: "အရွယ်" }] };
  const text = guide.guidePostSearchText(post);
  assert.match(text, /How to choose a size/);
  assert.ok(text.includes(guide.guideCategoryName(post.categorySlug)), "the category name is searchable");
  assert.match(text, /အရွယ်/, "a Burmese tag is searchable");
});
