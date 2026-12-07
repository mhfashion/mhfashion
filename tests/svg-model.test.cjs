const assert = require("node:assert/strict");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const { MOCKUP_PANEL_BOUNDS } = loadModule("apps/web/src/lib/glb-panel-mapping.ts");
const { mockupPlacementFrame } = loadModule("apps/web/src/lib/mockup-transform.ts");
const {
  buildSvgModelAssembly,
  svgModelPlacementFor,
  SVG_MODEL_DEPTH_RATIO,
  SVG_MODEL_SURFACE_GAP,
  SVG_MODEL_TARGET_HEIGHT,
} = loadModule("apps/web/src/lib/svg-model.ts");

function near(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
}

const panel = (id) => ({ bounds: MOCKUP_PANEL_BOUNDS[id] });
const TSHIRT = {
  defaultPanel: "front-body",
  panels: {
    "front-body": panel("front-body"),
    "back-body": panel("back-body"),
    "left-sleeve": panel("left-sleeve"),
    "right-sleeve": panel("right-sleeve"),
  },
};
const PHONE_BOUNDS = {
  "front-body": { x: 300, y: 700, width: 1000, height: 2100 },
  "back-body": { x: 1700, y: 700, width: 1000, height: 2100 },
};
const PHONE = {
  defaultPanel: "back-body",
  panels: {
    "front-body": { bounds: PHONE_BOUNDS["front-body"] },
    "back-body": { bounds: PHONE_BOUNDS["back-body"] },
  },
};

test("the T-shirt 3D model is the four SVG panels assembled around the front body", () => {
  const assembly = buildSvgModelAssembly(TSHIRT);
  assert.equal(assembly.scale, SVG_MODEL_TARGET_HEIGHT / MOCKUP_PANEL_BOUNDS["front-body"].height);
  near(assembly.bodyDepth, MOCKUP_PANEL_BOUNDS["front-body"].height * SVG_MODEL_DEPTH_RATIO * assembly.scale);

  const front = assembly.panels["front-body"];
  const back = assembly.panels["back-body"];
  const left = assembly.panels["left-sleeve"];
  const right = assembly.panels["right-sleeve"];
  assert.deepEqual(Object.keys(assembly.panels).sort(), ["back-body", "front-body", "left-sleeve", "right-sleeve"]);

  // The front body is the near face and the back body sits behind it, both centred on the same point.
  near(front.position.x, 0);
  near(front.position.y, 0);
  assert.ok(front.position.z > 0);
  assert.equal(front.facing, 0);
  near(back.position.x, 0);
  near(back.position.y, 0);
  assert.ok(back.position.z < 0);
  assert.equal(back.facing, Math.PI);

  // The sleeves attach to the sides at shoulder height, in front of the body.
  assert.ok(left.position.x < 0);
  assert.ok(right.position.x > 0);
  near(left.position.x, -right.position.x, 1e-3);
  near(left.position.y, right.position.y, 1e-6);
  assert.ok(left.position.y > 0, "sleeves sit above the body centre");
  assert.equal(left.facing, 0);
  assert.equal(right.facing, 0);
  assert.ok(left.position.z > 0);
});

test("the phone's printable back panel is the near face", () => {
  const assembly = buildSvgModelAssembly(PHONE);
  const back = assembly.panels["back-body"];
  const front = assembly.panels["front-body"];
  near(back.position.x, 0);
  near(back.position.y, 0);
  assert.ok(back.position.z > 0);
  assert.equal(back.facing, 0);
  near(front.position.x, 0);
  near(front.position.y, 0);
  assert.ok(front.position.z < 0);
  assert.equal(front.facing, Math.PI);
});

test("a placement maps to the same point of the panel in 3D", () => {
  const assembly = buildSvgModelAssembly(TSHIRT);
  const bounds = MOCKUP_PANEL_BOUNDS["front-body"];
  const layout = assembly.panels["front-body"];
  const frame = {
    center: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
    width: 100,
    height: 200,
    rotation: 0,
  };
  const placement = svgModelPlacementFor(bounds, frame, layout);
  near(placement.position.x, 0);
  near(placement.position.y, 0);
  near(placement.position.z, layout.depth / 2 + SVG_MODEL_SURFACE_GAP);
  near(placement.width, 100 * layout.scale);
  near(placement.height, 200 * layout.scale);

  const topLeft = svgModelPlacementFor(
    bounds,
    { center: { x: bounds.x, y: bounds.y }, width: 10, height: 10, rotation: 0 },
    layout,
  );
  assert.ok(topLeft.position.x < 0, "SVG left is model -X");
  assert.ok(topLeft.position.y > 0, "SVG top is model +Y");
});

test("the 3D placement is the SVG mockup frame, uniformly scaled", () => {
  const assembly = buildSvgModelAssembly(TSHIRT);
  const bounds = MOCKUP_PANEL_BOUNDS["front-body"];
  const artwork = { x: 152, y: 1395, scaleX: 1.245, scaleY: 1.0125 };
  const frame = mockupPlacementFrame(
    { bounds: { x: 100, y: 80, width: 500, height: 400 }, offsetX: 60, offsetY: -40, scale: { x: 1.4, y: 0.8 }, rotation: 25 },
    artwork,
  );
  const placement = svgModelPlacementFor(bounds, frame, assembly.panels["front-body"]);
  near(placement.width, frame.width * assembly.scale);
  near(placement.height, frame.height * assembly.scale);
  assert.equal(placement.rotation, 25);
  near(
    placement.position.x,
    (frame.center.x - (bounds.x + bounds.width / 2)) * assembly.scale,
  );
  near(
    placement.position.y,
    -(frame.center.y - (bounds.y + bounds.height / 2)) * assembly.scale,
  );
});

test("a sleeve placement keeps the sleeve's own artwork box", () => {
  const assembly = buildSvgModelAssembly(TSHIRT);
  const bounds = MOCKUP_PANEL_BOUNDS["left-sleeve"];
  const frame = mockupPlacementFrame(
    { bounds: { x: 0, y: 0, width: 1000, height: 1200 }, offsetX: 0, offsetY: 0, scale: { x: 1, y: 1 }, rotation: 0 },
    { x: 325, y: 330, scaleX: 1.15, scaleY: 0.58 },
  );
  const layout = assembly.panels["left-sleeve"];
  const placement = svgModelPlacementFor(bounds, frame, layout);
  near(placement.width, 1150 * assembly.scale);
  near(placement.height, 696 * assembly.scale);
  near(placement.position.x, (frame.center.x - (bounds.x + bounds.width / 2)) * layout.scale);
  near(placement.position.y, -(frame.center.y - (bounds.y + bounds.height / 2)) * layout.scale);
});
