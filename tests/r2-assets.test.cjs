const assert = require("node:assert/strict");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const r2 = loadModule("apps/web/src/lib/r2-assets.ts");

const BASE = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev";

test("the shop's folders keep their case and spaces and are only percent-encoded", () => {
  assert.equal(r2.r2EncodeSegment("iphone-6 Design 1"), "iphone-6%20Design%201");
  assert.equal(r2.r2EncodeSegment("Phones"), "Phones");
  assert.equal(r2.r2EncodeSegment("iphones"), "iphones");
});

test("a folder or file name cannot leave its prefix or address another host", () => {
  for (const bad of ["", ".", "..", "../etc", "a/b", "/abs", "a//b", "-leading", "trailing ", "a?b", "a#b", "a%b", "x".repeat(65)]) {
    assert.equal(r2.isSafeR2Segment(bad), false, `${JSON.stringify(bad)} must be refused`);
    assert.throws(() => r2.r2EncodeSegment(bad), /Unsafe R2 segment/);
  }
  for (const good of ["Phones", "iphone-6", "iphone-6 Design 1", "T-Shirts", "t_shirt.v2"]) {
    assert.equal(r2.isSafeR2Segment(good), true, `${good} must be accepted`);
  }
});

test("a pack resolves to the GLB, mockup and design the owner uploaded", () => {
  const pack = r2.R2_ASSET_PACKS.find((entry) => entry.product === "Phone");
  const urls = r2.r2PackUrls(pack, BASE);
  assert.equal(urls.modelUrl, `${BASE}/GLB/Phones/iphones/iphone17promax/iphone-17-pro-max.glb`);
  assert.equal(urls.mockupSvgUrl, `${BASE}/mockups/Phones/iphones/iphone6/iphone-6.svg`);
  assert.equal(urls.designSvgUrl, `${BASE}/designs/Phones/iphone-6%20Design%201.svg`);
});

test("the phone is dressed from its pack, the T-shirt keeps its shipped files", () => {
  assert.equal(r2.r2AssetPackFor("Phone").model, "iphone17promax");
  const phone = r2.r2AssetsFor("Phone", null);
  assert.match(phone.modelUrl, /\/GLB\/Phones\/iphones\/iphone17promax\/iphone-17-pro-max\.glb$/);
  // The 2D drawing is still the iphone-6 one until its own print-area SVG is uploaded.
  assert.match(phone.mockupSvgUrl, /\/mockups\/Phones\/iphones\/iphone6\/iphone-6\.svg$/);
  const tee = r2.r2AssetsFor("T-Shirt", null);
  assert.match(tee.mockupUrl ?? tee.mockupSvgUrl, /mockups\/t%20shirt%20patten\.svg$/);
  // `models/t-shirt.glb` is a 404 in the bucket, so the shipped shelf copy is the model.
  assert.equal(tee.modelUrl, "/glb/mh-fashion/t-shirt/crew-neck/model.glb");
});

test("an unknown product resolves to no pack, and a variant picks its own when one exists", () => {
  assert.equal(r2.r2AssetsFor("Bag", null), null);
  const packs = [...r2.R2_ASSET_PACKS, { product: "Phone", variant: "samsung/galaxy-s24", family: "Phones", series: "samsung", model: "galaxy-s24", file: "galaxy-s24" }];
  const original = r2.R2_ASSET_PACKS.length;
  r2.R2_ASSET_PACKS.push(packs[original]);
  try {
    assert.equal(r2.r2AssetPackFor("Phone", "samsung/galaxy-s24").model, "galaxy-s24");
    assert.equal(r2.r2AssetPackFor("Phone", "other").model, "iphone17promax");
  } finally {
    r2.R2_ASSET_PACKS.length = original;
  }
});
