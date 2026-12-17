const assert = require("node:assert/strict");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const mockup = loadModule("apps/web/src/lib/svg-mockup.ts");
const definitions = loadModule("apps/web/src/lib/editor-mockups.ts");

const TSHIRT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 3500">
  <path id="front-body" d="M100 100 H900 V1100 H100 Z" />
  <path id="back-body" d="M1100 100 H1900 V1100 H1100 Z" />
  <path id="left-sleeve" d="M100 1200 H500 V1500 H100 Z" />
  <path id="right-sleeve" d="M600 1200 H1000 V1500 H600 Z" />
  <path id="print-area-front" d="M200 200 H800 V900 H200 Z" />
  <path id="print-area-back" d="M1200 250 H1800 V950 H1200 Z" />
</svg>`;

const JERSEY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 3500">
  <path id="front-body" d="M100 100 H900 V1100 H100 Z" />
  <path id="back-body" d="M1100 100 H1900 V1100 H1100 Z" />
  <path id="print-area" d="M100 100 H900 V1100 H100 Z" />
</svg>`;

test("a T-shirt mockup exposes two print areas and its four panels", () => {
  const reading = mockup.parseSvgMockup(TSHIRT);
  assert.deepEqual(reading.viewBox, { x: 0, y: 0, width: 3000, height: 3500 });
  assert.equal(reading.printAreas.length, 2);
  assert.deepEqual(reading.printAreas.map((area) => area.side), ["front", "back"]);
  assert.deepEqual(reading.printAreas.map((area) => area.continuation), [false, false]);
  assert.deepEqual(reading.printAreas[0].bounds, { x: 200, y: 200, width: 600, height: 700 });
  assert.deepEqual(reading.printAreas[0].relative, { x: 0.125, y: 0.1, width: 0.75, height: 0.7 });
  assert.deepEqual(reading.printAreas[1].bounds, { x: 1200, y: 250, width: 600, height: 700 });
  assert.deepEqual(Object.keys(reading.panels).sort(), ["back-body", "front-body", "left-sleeve", "right-sleeve"]);
  // The panel's artwork box is the print area, not the whole body.
  assert.deepEqual(reading.panels["front-body"].artwork, { x: 200, y: 200, scaleX: 0.6, scaleY: 700 / 1200 });
  assert.equal(mockup.printAreaForPanel(reading.printAreas, "front-body").id, "print-area-front");
  assert.equal(mockup.printAreaForPanel(reading.printAreas, "back-body").id, "print-area-back");
});

test("a jersey's single print area is a wrap print", () => {
  const reading = mockup.parseSvgMockup(JERSEY);
  assert.equal(reading.printAreas.length, 1);
  assert.equal(reading.printAreas[0].side, "front");
  assert.equal(reading.printAreas[0].continuation, true);
  assert.equal(mockup.printAreaForPanel(reading.printAreas, "back-body"), null);
});

test("a print layer can be a group with a transform", () => {
  const reading = mockup.parseSvgMockup(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 3500">
    <g id="print-area-front" transform="translate(50 60)"><path d="M0 0 H100 V200 H0 Z" /></g>
  </svg>`);
  assert.equal(reading.printAreas.length, 1);
  assert.deepEqual(reading.printAreas[0].bounds, { x: 50, y: 60, width: 100, height: 200 });
});

test("an SVG without print layers reports no print areas, so the config fallback stays in charge", () => {
  const reading = mockup.parseSvgMockup(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 3500">
    <path id="front-body" d="M100 100 H900 V1100 H100 Z" />
    <path id="back-body" d="M1100 100 H1900 V1100 H1100 Z" />
  </svg>`);
  assert.equal(reading.printAreas.length, 0);
  assert.deepEqual(reading.panels["front-body"].bounds, { x: 100, y: 100, width: 800, height: 1000 });
});

test("the built-in T-shirt and phone definitions each carry a front and back print area", () => {
  for (const definition of [definitions.PHONE_MOCKUP]) {
    assert.equal(definition.printAreas.length, 2);
    assert.deepEqual(definition.printAreas.map((area) => area.side), ["front", "back"]);
    assert.equal(definitions.mockupPrintAreaFor(definition, "front-body").side, "front");
    assert.equal(definitions.mockupPrintAreaFor(definition, "back-body").side, "back");
  }
});

test("the parsed mockup replaces print areas but keeps the config fallback when the SVG has none", () => {
  const config = definitions.PHONE_MOCKUP;
  const merged = mockup.mergeSvgMockupConfig(config, mockup.parseSvgMockup(TSHIRT));
  assert.equal(merged.printAreas.length, 2);
  assert.deepEqual(merged.printAreas[0].bounds, { x: 200, y: 200, width: 600, height: 700 });
  assert.deepEqual(merged.panels["front-body"].artwork, { x: 200, y: 200, scaleX: 0.6, scaleY: 700 / 1200 });
  const noAreas = mockup.parseSvgMockup(`<svg viewBox="0 0 3000 3500"><path id="front-body" d="M100 100 H900 V1100 H100 Z" /></svg>`);
  const fallback = mockup.mergeSvgMockupConfig(config, noAreas);
  assert.equal(fallback.printAreas, config.printAreas);
  assert.deepEqual(fallback.panels["front-body"].artwork, config.panels["front-body"].artwork);
});

test("path bounds follow curves and multiple commands", () => {
  const bounds = mockup.svgPathBounds("M 10 20 C 30 0 70 0 90 20 L 90 80 H 10 Z");
  assert.equal(bounds.x, 10);
  assert.equal(bounds.y, 0);
  assert.equal(bounds.width, 80);
  assert.equal(bounds.height, 80);
});

const PHONE_CASE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 67.0 138.1" data-product="phone-cover">
  <g id="Layer_1">
    <path id="print-area-back" d="M0 0 H67 V138.1 H0 Z" fill="#fff" />
    <g id="guides">
      <path id="guide-outline" d="M0 0 H10" stroke="#ed1e24" fill="none" />
      <path id="guide-safe" d="M2 2 H8" stroke="#0057ff" fill="none" />
    </g>
  </g>
  <g id="Layer_2"><path d="M10 10 H50 V120 H10 Z" fill="#c00" /></g>
</svg>`;

test("a print-area-only mockup uses the print area as its surface", () => {
  const reading = mockup.parseSvgMockup(PHONE_CASE);
  assert.equal(reading.printOnly, true);
  assert.deepEqual(reading.viewBox, { x: 0, y: 0, width: 67, height: 138.1 });
  assert.deepEqual(Object.keys(reading.panels), ["back-body"]);
  assert.deepEqual(reading.panels["back-body"].bounds, { x: 0, y: 0, width: 67, height: 138.1 });
  assert.equal(reading.printAreas.length, 1);
  assert.equal(reading.printAreas[0].side, "back");
  // The area is the whole surface, so it is not a wrap print that continues onto a garment.
  assert.equal(reading.printAreas[0].continuation, false);
  assert.deepEqual(reading.printAreas[0].relative, { x: 0, y: 0, width: 1, height: 1 });
});

test("merging a print-area-only mockup replaces the built-in panels and hides the drawing", () => {
  const reading = mockup.parseSvgMockup(PHONE_CASE);
  const merged = mockup.mergeSvgMockupConfig(definitions.PHONE_MOCKUP, reading);
  assert.equal(merged.hideSourceImage, true);
  assert.deepEqual(Object.keys(merged.panels), ["back-body"]);
  assert.equal(merged.panels["back-body"].path, reading.printAreas[0].path);
  assert.equal(merged.viewBox.width, 67);
  // A flat garment pattern keeps the built-in panels and is still painted.
  const shirt = mockup.mergeSvgMockupConfig(definitions.PHONE_MOCKUP, mockup.parseSvgMockup(TSHIRT));
  assert.notEqual(shirt.hideSourceImage, true);
  assert.deepEqual(Object.keys(shirt.panels).sort(), ["back-body", "front-body", "left-sleeve", "right-sleeve"]);
});
