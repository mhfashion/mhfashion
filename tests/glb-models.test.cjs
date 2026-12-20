const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const shelf = loadModule("apps/web/src/lib/glb-models.ts");
const root = path.join(__dirname, "..", "apps/web");
const read = (file) => readFileSync(path.join(root, file), "utf8");

test("the GLB shelf is brand → product → variant", () => {
  assert.equal(shelf.GLB_MODEL_ROOT, "/glb");
  assert.equal(shelf.glbSegment("MH Fashion"), "mh-fashion");
  assert.equal(shelf.glbModelPath("mh-fashion/t-shirt/crew-neck"), "/glb/mh-fashion/t-shirt/crew-neck/model.glb");
  assert.equal(shelf.isSafeModelVariant("crew-neck"), true);
  assert.equal(shelf.isSafeModelVariant("samsung/galaxy-s24"), true);
  assert.equal(shelf.isSafeModelVariant("Samsung"), false, "folder names are lowercase");
  assert.equal(shelf.isSafeModelVariant("../etc"), false);
  assert.equal(shelf.isSafeModelVariant("a//b"), false);
});

test("the model chain walks the variant, its parents, then the product", () => {
  assert.deepEqual(shelf.glbModelCandidates({ product: "Phone", variant: "samsung/galaxy-s24" }), [
    "mh-fashion/phone/samsung/galaxy-s24",
    "mh-fashion/phone/samsung",
    "mh-fashion/phone/default",
    "mh-fashion/phone",
  ]);
  assert.deepEqual(shelf.glbModelCandidates({ brand: "Nyein", product: "T-Shirt", variant: "polo-neck" }), [
    "nyein/t-shirt/polo-neck",
    "nyein/t-shirt/default",
    "nyein/t-shirt",
  ]);
  assert.deepEqual(shelf.glbModelCandidates({ product: "Bag" }), ["mh-fashion/bag/default", "mh-fashion/bag"]);
});

test("the manifest is the shop's list and survives a bad row", () => {
  const { manifest, issues } = shelf.parseGlbModelManifest({
    version: 1,
    models: [
      { brand: "MH Fashion", product: "T-Shirt", variant: "crew-neck", name: "Tee", url: "/glb/mh-fashion/t-shirt/crew-neck/model.glb" },
      { brand: "MH Fashion", product: "Bag", variant: "Bag Cover", url: "/glb/mh-fashion/bag/model.glb" },
      { brand: "MH Fashion", product: "T-Shirt", variant: "crew-neck", url: "/glb/mh-fashion/t-shirt/crew-neck/model.glb" },
      { brand: "Other Shop", product: "Phone", variant: "samsung", url: "/glb/other/phone/samsung/model.glb" },
      { brand: "MH Fashion", product: "Phone", variant: "samsung", url: "ftp://nope" },
    ],
  });
  assert.deepEqual(manifest.models.map((model) => model.variant), ["crew-neck"]);
  assert.equal(issues.length, 4, "a bad variant, a repeat, an unknown brand and a bad url are each reported");
  const empty = shelf.parseGlbModelManifest(null);
  assert.deepEqual(empty.manifest.models, []);
  assert.equal(empty.issues.length, 1);
});

test("a product with no model keeps the SVG-extruded surface", () => {
  assert.equal(shelf.glbModelFor({ product: "T-Shirt", variant: "crew-neck" }).url, "/glb/mh-fashion/t-shirt/crew-neck/model.glb");
  assert.equal(shelf.glbModelFor({ product: "T-Shirt", variant: "v-neck" }), null, "a cutting with no folder yet");
  assert.equal(shelf.glbModelFor({ product: "Phone", variant: "samsung/galaxy-s24" }), null, "the phone cover has no GLB yet");
  assert.equal(shelf.glbModelFor({ brand: "Nyein", product: "T-Shirt", variant: "crew-neck" }), null, "Nyein has its own folders");
});

test("the shipped manifest names files that exist and are real GLBs", () => {
  const { manifest, issues } = shelf.parseGlbModelManifest(JSON.parse(read("public/glb/manifest.json")));
  assert.deepEqual(issues, []);
  assert.ok(manifest.models.length >= 1);
  for (const model of manifest.models) {
    const file = path.join(root, "public", model.url.replace(/^\//, ""));
    assert.ok(existsSync(file), `${model.url} exists`);
    assert.ok(shelf.isGlbBytes(readFileSync(file).subarray(0, 4)), `${model.url} starts with glTF`);
  }
  for (const [key, entry] of Object.entries(shelf.GLB_MODELS)) {
    assert.ok(manifest.models.some((model) => shelf.glbModelKey(model) === key), `${key} is in the manifest`);
    assert.equal(entry.url, shelf.glbModelPath(key));
  }
});

test("the editor reads the shelf instead of hard-coding a model path", () => {
  const preview = read("src/components/EditorMockupPreview.tsx");
  const resolver = read("src/lib/asset-pack.ts");
  // One resolver walks R2 pack → shipped shelf → SVG surface; the card reads its answer.
  assert.match(preview, /resolveAssetPack\(\{/);
  assert.match(resolver, /glbModelFor\(\{ product, variant: shelfVariant \}, shelf\)/, "a shelf row dresses its product");
  assert.match(resolver, /const shelfVariant = asked && isSafeModelVariant\(asked\) \? asked : null/);
  assert.match(preview, /EDITOR_TSHIRT_MODEL_FALLBACK = glbModelPath\("mh-fashion\/t-shirt\/crew-neck"\)/);
  assert.doesNotMatch(preview, /\/editor\/mockups\/3d\//, "the old 3d folder is gone");
  assert.equal(existsSync(path.join(root, "public/editor/mockups/3d")), false);
});

test("the admin picks a model in three steps: product, then that product's own variants", () => {
  const models = {
    ...shelf.GLB_MODELS,
    "mh-fashion/phone/samsung/galaxy-s24": {
      brand: "MH Fashion", product: "Phone", variant: "samsung/galaxy-s24",
      name: "Phone cover · Samsung Galaxy S24", url: "/glb/mh-fashion/phone/samsung/galaxy-s24/model.glb",
    },
  };
  const groups = shelf.glbShelf(models);
  assert.deepEqual(groups.map((group) => group.product), ["T-Shirt", "Phone"], "product order follows the shelf");
  assert.deepEqual(groups[1].variants, [
    { key: "mh-fashion/phone/samsung/galaxy-s24", variant: "samsung/galaxy-s24", label: "Samsung · Galaxy S24" },
  ]);
  assert.equal(shelf.glbVariantLabel("T-Shirt"), "Cutting");
  assert.equal(shelf.glbVariantLabel("Phone"), "Phone model");
  assert.equal(shelf.glbVariantLabel("Bag"), "Size");
  assert.equal(shelf.glbVariantLabel("Cup"), "Type");
  assert.equal(shelf.glbVariantDisplay("crew-neck"), "Crew Neck");
});

test("a model that only exists in the bucket manifest is offered and accepted", () => {
  const designs = loadModule("apps/web/src/lib/admin-designs.ts");
  const bucket = {
    "nyein/t-shirt/polo-neck": {
      brand: "Nyein", product: "T-Shirt", variant: "polo-neck",
      name: "Polo Neck", url: "https://assets.example.com/glb/nyein/t-shirt/polo-neck/model.glb",
    },
  };
  const draft = {
    ...designs.emptyDesignDraft(),
    name: "Polo crest",
    svg: { url: "data:image/svg+xml;utf8,%3Csvg%2F%3E", fileName: "polo.svg", sizeBytes: 8 },
    productTypes: ["type-t-shirt"],
    glbBrand: "Nyein",
    glbProduct: "T-Shirt",
    glbVariant: "polo-neck",
    glbModel: "nyein/t-shirt/polo-neck",
  };
  assert.deepEqual(
    designs.designDraftIssues(draft),
    ['"nyein/t-shirt/polo-neck" is not a model on the GLB shelf.'],
    "the shipped shelf does not know it",
  );
  assert.deepEqual(designs.designDraftIssues(draft, { ...shelf.GLB_MODELS, ...bucket }), [], "the bucket list does");
  assert.equal(shelf.glbManifestUrl(), "/glb/manifest.json", "no bucket configured: the shipped manifest");
});
