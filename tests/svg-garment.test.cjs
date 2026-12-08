// The T-shirt 3D card is built from the SVG mockup's own panels: the body is lofted from the
// front-body silhouette, the sleeves are tubes from the flat sleeve patterns, and the artwork is
// placed on the measured surface. These tests exercise the pure geometry without a DOM.
const assert = require("node:assert/strict");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const garment = loadModule("apps/web/src/lib/svg-garment.ts");

const BODY = [
  { x: 0, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 100 },
  { x: 0, y: 100 },
];
const BOUNDS = { x: 0, y: 0, width: 50, height: 100 };
const SLEEVE = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 20 },
  { x: 0, y: 20 },
];
const SLEEVE_BOUNDS = { x: 0, y: 0, width: 40, height: 20 };

test("the body profile is measured from the shoulder line to the hem", () => {
  const profile = garment.bodyProfile(BODY, BOUNDS, 0.01, 10);
  assert.equal(profile.length, 11);
  assert.equal(profile[0].y, 0.5);
  assert.equal(profile[profile.length - 1].y, -0.5);
  for (const slice of profile) {
    assert.equal(slice.halfWidth, 0.25);
    assert.ok(Math.abs(slice.halfDepth - 0.085) < 1e-9);
  }
});

test("the body is stitched from the profile and gets a neck ring and collar", () => {
  const profile = garment.bodyProfile(BODY, BOUNDS, 0.01, 10);
  const body = garment.buildBody(profile, BODY, BODY, BOUNDS, BOUNDS, 0.01);
  assert.equal(body.profile.length, profile.length);
  assert.ok(body.side.getAttribute("position").count > 0);
  assert.ok(body.shoulderBand.getAttribute("position").count > 0);
  assert.ok(body.collar.getAttribute("position").count > 0);
  assert.equal(body.neckRing.length, 96);
  assert.equal(body.neckFrontY, body.neckBackY);
  assert.equal(body.topY, 0.5);
});

test("the sleeve profile is a tube whose length and radius follow the flat pattern", () => {
  const { slices } = garment.sleeveProfile(SLEEVE, SLEEVE_BOUNDS, 0.01, 10);
  assert.equal(slices.length, 11);
  const radius = (40 / (Math.PI * 2)) * 0.01;
  for (const slice of slices) {
    assert.ok(Math.abs(slice.radius - radius) < 1e-9);
  }
  assert.ok(Math.abs(slices[slices.length - 1].s - 0.2) < 1e-9);
  const sleeve = garment.buildSleeve(slices, "left");
  assert.equal(sleeve.dir, -1);
  assert.ok(sleeve.geometry.getAttribute("position").count > 0);
  assert.ok(Math.abs(sleeve.length - 0.2) < 1e-9);
});

test("a torso placement sits on the front and back surfaces, not inside the body", () => {
  const profile = garment.bodyProfile(BODY, BOUNDS, 0.01, 10);
  const body = garment.buildBody(profile, BODY, BODY, BOUNDS, BOUNDS, 0.01);
  const frame = { center: { x: 25, y: 50 }, width: 20, height: 20, rotation: 0 };
  const front = garment.bodyPlacement(frame, BOUNDS, body, "front", 0.01);
  const back = garment.bodyPlacement(frame, BOUNDS, body, "back", 0.01);
  assert.ok(front.position.z > 0, "front artwork is in front of the chest");
  assert.ok(back.position.z < 0, "back artwork is behind the back");
  assert.ok(Math.abs(front.position.x) < 1e-9);
  assert.ok(Math.abs(front.width - 0.2) < 1e-9);
  assert.ok(Math.abs(front.height - 0.2) < 1e-9);
});

test("a sleeve placement sits on the tube's outward surface on the correct arm", () => {
  const { slices } = garment.sleeveProfile(SLEEVE, SLEEVE_BOUNDS, 0.01, 10);
  const left = garment.buildSleeve(slices, "left");
  const right = garment.buildSleeve(slices, "right");
  const frame = { center: { x: 20, y: 10 }, width: 10, height: 10, rotation: 0 };
  const leftPlacement = garment.sleevePlacement(frame, left, 0.01);
  const rightPlacement = garment.sleevePlacement(frame, right, 0.01);
  assert.ok(leftPlacement.position.x < 0, "the left sleeve runs toward -X");
  assert.ok(rightPlacement.position.x > 0, "the right sleeve runs toward +X");
  assert.ok(leftPlacement.position.z > 0, "the placement is on the visible side of the tube");
  assert.ok(Math.abs(leftPlacement.width - 0.1) < 1e-9);
});

test("a mockup without all four panels cannot build a garment", () => {
  assert.equal(garment.buildSvgGarment({}), null);
  assert.equal(garment.buildSvgGarment({ "front-body": { path: "M0 0", bounds: BOUNDS } }), null);
});
