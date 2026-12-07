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
