const assert = require("node:assert/strict");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const { clampMockupPlacementOffset, mockupPlacementFrame, mockupPlacementOuterTransform } = loadModule("apps/web/src/lib/mockup-transform.ts");
const placement = {
  bounds: { x: 100, y: 200, width: 300, height: 240 },
  offsetX: 0,
  offsetY: 0,
  scale: { x: 1.5, y: 0.75 },
  rotation: 0,
};
const panel = { x: 152, y: 1395, scaleX: 1.245, scaleY: 1.0125 };

test("placement frame applies panel transform, independent scale and workspace offset", () => {
  const frame = mockupPlacementFrame({ ...placement, offsetX: 85, offsetY: -45 }, panel);
  assert.deepEqual(frame.baseCenter, { x: 463.25, y: 1719 });
  assert.deepEqual(frame.center, { x: 548.25, y: 1674 });
  assert.ok(Math.abs(frame.width - 560.25) < 1e-9);
  assert.ok(Math.abs(frame.height - 182.25) < 1e-9);
});

test("selection frame keeps the requested rotation and art uses the same centre pivot", () => {
  const rotated = { ...placement, offsetX: 0, offsetY: 0, rotation: 37 };
  assert.equal(mockupPlacementFrame(rotated, panel).rotation, 37);
  const transform = mockupPlacementOuterTransform(rotated, panel);
  assert.match(transform, /translate\(463\.25 1719\)/);
  assert.match(transform, /rotate\(37\)/);
  assert.match(transform, /scale\(1\.5 0\.75\)/);
});

test("off-print-area artwork stays recoverable and movement clamps only to the whole SVG workspace", () => {
  const offPath = { ...placement, offsetX: 1500, offsetY: 0 };
  const frame = mockupPlacementFrame(offPath, panel);
  assert.ok(frame.center.x > 1397, "this frame is beyond the front print path's right edge");
  assert.ok(frame.center.x < 3000, "the placement and its unclipped hit target remain on the SVG workspace");
  assert.deepEqual(clampMockupPlacementOffset({ x: 4000, y: -4000 }, frame.baseCenter), {
    x: 3000 - frame.baseCenter.x,
    y: -frame.baseCenter.y,
  });
});
