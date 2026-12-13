// Owner, 2026-12-08: Designs sits under Orders, Options & Prices under Products, and Fonts, Brush and
// Pattern join the sidebar. The screens read the shop's own data (designs store, editor shelves, asset
// catalogues); none of them keeps a second copy.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadModule } = require("./helpers/load-ts-module.cjs");
const admin = loadModule("apps/web/src/lib/admin-demo-data.ts");
const nav = loadModule("apps/web/src/lib/admin-nav.ts");

const ROOT = path.join(__dirname, "..");
const read = (file) => readFileSync(path.join(ROOT, file), "utf8");

test("the sidebar order is Dashboard, Orders, Designs, Products, Options & Prices, ...", () => {
  const ids = nav.ADMIN_NAV.map((entry) => entry.id);
  assert.deepEqual(ids.slice(0, 5), ["dashboard", "orders", "designs", "products", "pricing"]);
  for (const id of ["fonts", "brushes", "patterns"]) assert.ok(ids.includes(id), `${id} is in the sidebar`);
  assert.deepEqual(ids, admin.ADMIN_MODULES.map((module) => module.id), "the nav and the permission list agree");
  for (const entry of nav.ADMIN_NAV) {
    assert.equal(entry.href, entry.id === "dashboard" ? "/admin" : `/admin/${entry.id}`);
  }
  const labels = Object.fromEntries(nav.ADMIN_NAV.map((entry) => [entry.id, entry.label]));
  assert.equal(labels.pricing, "Options & Prices");
  assert.equal(labels.brushes, "Brush");
  assert.equal(labels.patterns, "Pattern");
});

test("every new module has a route file", () => {
  for (const id of ["designs", "fonts", "brushes", "patterns"]) {
    const page = read(`apps/web/src/app/admin/${id}/page.tsx`);
    assert.match(page, new RegExp(`components/admin/Admin`), `${id} renders its screen`);
  }
});

test("a takedown hides the design, keeps the claim and leaves orders alone", () => {
  const data = admin.createAdminDemoData(new Date("2026-12-08T10:00:00.000Z"));
  const design = data.designs[0];
  assert.ok(design, "the seed has a design");
  const ordersBefore = JSON.stringify(data.orders);
  const after = admin.recordDesignTakedown(data, {
    designId: design.id, claimant: "Studio A", note: "Rights notice #12", admin: "Admin", at: "2026-12-08T11:00:00.000Z",
  });
  assert.equal(after.designs.find((entry) => entry.id === design.id).status, "Hidden");
  assert.equal(after.designTakedowns.length, data.designTakedowns.length + 1);
  assert.equal(after.designTakedowns[0].claimant, "Studio A");
  assert.equal(JSON.stringify(after.orders), ordersBefore, "orders are byte-identical");
  assert.equal(admin.setDesignStatus(after, design.id, "Published").designs.find((entry) => entry.id === design.id).status, "Published");
});

test("the library screens read the shop's own shelves", () => {
  const fonts = read("apps/web/src/components/admin/AdminFonts.tsx");
  assert.match(fonts, /EDITOR_SYSTEM_FONTS/);
  assert.match(fonts, /readAssetLibrary<EditorFontEntry>\("fonts"\)/);
  const brushes = read("apps/web/src/components/admin/AdminBrushes.tsx");
  assert.match(brushes, /EDITOR_BRUSH_PRESETS/);
  assert.match(brushes, /readAssetLibrary<CatalogueAsset>\("brushes"\)/);
  const patterns = read("apps/web/src/components/admin/AdminPatterns.tsx");
  assert.match(patterns, /MH_PATTERN_LIBRARY/);
  assert.match(patterns, /readAssetLibrary<CataloguePattern>\("patterns"\)/);
});

test("the designs screen hides a design and has no takedown action (owner, 2026-12-08)", () => {
  const screen = read("apps/web/src/components/admin/AdminDesigns.tsx");
  assert.match(screen, /setDesignStatus\(current, design\.id, "Hidden"\)/, "Hide still takes it out of the shop");
  assert.doesNotMatch(screen, /data-design-claim/, "no Take down button");
  assert.doesNotMatch(screen, /recordDesignTakedown/, "the screen never files a claim");
  assert.doesNotMatch(screen, /Takedown record/, "and shows no claim log");
});

const designs = loadModule("apps/web/src/lib/admin-designs.ts");

test("a design is an SVG plus the product types it prints on", () => {
  const data = admin.createAdminDemoData(new Date("2026-12-08T10:00:00.000Z"));
  const draft = designs.emptyDesignDraft();
  assert.deepEqual(designs.designDraftIssues(draft), [
    "Give the design a name.",
    "Upload the design SVG.",
    "Choose at least one product type to print it on.",
    "Choose the product this design's model is for.",
  ]);
  const filled = {
    ...draft,
    name: "Golden Lotus",
    svg: { url: "data:image/svg+xml;utf8,%3Csvg%2F%3E", fileName: "lotus.svg", sizeBytes: 12 },
    productTypes: ["type-t-shirt", "type-hoodie"],
    glbBrand: "MH Fashion",
    glbProduct: "T-Shirt",
    glbVariant: "crew-neck",
    glbModel: "mh-fashion/t-shirt/crew-neck",
  };
  assert.deepEqual(designs.designDraftIssues(filled), []);
  assert.deepEqual(
    designs.designDraftIssues({ ...filled, glbProduct: "Phone Cover", glbVariant: "", glbModel: "" }),
    ["Choose the phone model for this design."],
    "the third select is named after the product it belongs to",
  );
  assert.deepEqual(
    designs.designDraftIssues({ ...filled, glbVariant: "", glbModel: "" }),
    ["Choose the cutting for this design."],
  );
  assert.deepEqual(
    designs.designDraftIssues({ ...filled, glbModel: "mh-fashion/t-shirt/no-such-cut" }),
    ['"mh-fashion/t-shirt/no-such-cut" is not a model on the GLB shelf.'],
    "the shelf is the list of models a design may name",
  );
  const design = designs.designFromDraft(filled, data, "2026-12-08T11:00:00.000Z");
  assert.deepEqual(design.productTypes, ["type-t-shirt", "type-hoodie"]);
  assert.equal(design.glbModel, "mh-fashion/t-shirt/crew-neck", "the design keeps the cutting it is shown on");
  assert.ok(design.product, "the design names a product of its first type");
  const saved = designs.upsertDesign(data, design);
  assert.equal(saved.designs.length, data.designs.length + 1);
  assert.equal(saved.designs[0].id, design.id, "a new design is first in the library");

  const edited = designs.designFromDraft({ ...filled, id: design.id, name: "Golden Lotus II" }, saved, "2026-12-08T12:00:00.000Z");
  const updated = designs.upsertDesign(saved, edited);
  assert.equal(updated.designs.length, saved.designs.length, "an edit replaces the row");
  assert.equal(updated.designs.find((entry) => entry.id === design.id).name, "Golden Lotus II");
  assert.equal(designs.deleteDesignById(updated, design.id).designs.length, updated.designs.length - 1);
});

test("the design card says what the design is connected to", () => {
  const data = admin.createAdminDemoData(new Date("2026-12-08T10:00:00.000Z"));
  const design = data.designs.find((entry) => entry.productTypes.includes("type-t-shirt"));
  const usage = designs.designUsage(data, design);
  assert.deepEqual(usage.types.map((type) => type.id), ["type-t-shirt"]);
  assert.ok(usage.products.length > 0, "the type owns products");
  assert.ok(usage.variants > 0, "and priced variants the design can be ordered on");
});

test("the SVG reader refuses what the press cannot use", async () => {
  const ok = new File(["<svg xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"10\" height=\"10\"/></svg>"], "a.svg", { type: "image/svg+xml" });
  const stored = await designs.readDesignSvg(ok);
  assert.match(stored.url, /^data:image\/svg\+xml;utf8,/);
  assert.equal(stored.fileName, "a.svg");
  await assert.rejects(designs.readDesignSvg(new File(["hello"], "a.png", { type: "image/png" })), /\.svg/);
  await assert.rejects(designs.readDesignSvg(new File(["not a drawing"], "b.svg", { type: "image/svg+xml" })), /not an SVG/);
});

test("an older stored design keeps printing on something", () => {
  const data = admin.createAdminDemoData(new Date("2026-12-08T10:00:00.000Z"));
  const tee = data.products.find((product) => product.category === "T-Shirt");
  const repaired = admin.normalizeDesign({ id: "old-1", name: "Old", product: tee.name }, data.products);
  assert.deepEqual(repaired.productTypes, ["type-t-shirt"], "the product's category fills the type");
  assert.equal(repaired.svg, null);
  assert.deepEqual(repaired.tags, []);
});

test("the screen is the upload form: SVG, product types, tags, save", () => {
  const screen = read("apps/web/src/components/admin/AdminDesigns.tsx");
  assert.match(screen, /readDesignSvg\(file\)/);
  assert.match(screen, /data-design-type=\{type\.id\}/);
  assert.match(screen, /data-design-new/);
  assert.match(screen, /data-design-save/);
  assert.match(screen, /data-design-usage=\{design\.id\}/);
});

test("the design drawer requires the cutting model and reads it from the shelf", () => {
  const screen = read("apps/web/src/components/admin/AdminDesigns.tsx");
  assert.match(screen, /data-design-glb-product/, "the product select is in the drawer");
  assert.match(screen, /data-design-glb-variant/, "the variant select is in the drawer");
  assert.match(screen, /Model GLB \(required\)/);
  assert.match(screen, /glbShelf\(glbModels\)/, "the options come from the shelf, not a second list");
  assert.match(screen, /glbManifestUrl\(\)/, "the list follows the manifest, so an R2 upload needs no code change");
  assert.match(screen, /glbVariantLabel\(/, "the third select is named for the product");
  assert.match(screen, /A design cannot be posted until its model is chosen\./);
  assert.match(screen, /data-design-glb-missing/, "the drawer names the cuttings that have no model yet");
  assert.match(screen, /MH_CUTTINGS_OPTIONS/, "the cutting list is the chain's, not a second copy");
  const lib = read("apps/web/src/lib/admin-designs.ts");
  assert.match(lib, /Choose the product this design's model is for\./);
  assert.match(lib, /!models\[draft\.glbModel\]/, "a key that is not on the shelf is refused");
});
