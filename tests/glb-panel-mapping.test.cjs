const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");

const {
  artworkTextureDocument,
  buildGlbPanelRegions,
  canonicalizeModel,
  inlineArtworkImages,
  MOCKUP_PANEL_BOUNDS,
  modelOrientationYaw,
  projectSvgPlacementToGlb,
} = loadModule("apps/web/src/lib/glb-panel-mapping.ts");

const root = path.join(__dirname, "..");
const glbPath = path.join(root, "apps/web/public/editor/mockups/3d/tshirt-oversized-base.glb");

function readAccessor(json, bin, index) {
  const accessor = json.accessors[index];
  const view = json.bufferViews[accessor.bufferView];
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
  const componentSize = accessor.componentType === 5123 ? 2 : 4;
  const stride = view.byteStride ?? components * componentSize;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const values = [];
  for (let i = 0; i < accessor.count; i += 1) {
    for (let c = 0; c < components; c += 1) {
      const offset = start + i * stride + c * componentSize;
      if (accessor.componentType === 5126) values.push(bin.readFloatLE(offset));
      else if (accessor.componentType === 5125) values.push(bin.readUInt32LE(offset));
      else if (accessor.componentType === 5123) values.push(bin.readUInt16LE(offset));
      else throw new Error(`Unsupported component type ${accessor.componentType}`);
    }
  }
  return values;
}

function readGlbMesh(filePath) {
  const bytes = readFileSync(filePath);
  assert.equal(bytes.subarray(0, 4).toString("ascii"), "glTF");
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString("utf8"));
  const binHeader = 20 + jsonLength;
  const binLength = bytes.readUInt32LE(binHeader);
  const bin = bytes.subarray(binHeader + 8, binHeader + 8 + binLength);
  const primitive = json.meshes[0].primitives[0];
  return {
    positions: readAccessor(json, bin, primitive.attributes.POSITION),
    normals: readAccessor(json, bin, primitive.attributes.NORMAL),
    indices: readAccessor(json, bin, primitive.indices),
  };
}

const mesh = readGlbMesh(glbPath);
const yaw = modelOrientationYaw(mesh);
const model = canonicalizeModel(mesh);
const regions = buildGlbPanelRegions(model);

function near(actual, expected, tolerance = 0.01) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
}

test("the supplied GLB is canonicalised with the arms along X and the front facing +Z", () => {
  near(Math.abs(yaw), Math.PI / 2, 1e-6);
  near(model.size.x, 1.35, 0.001);
  near(model.size.y, 1.276, 0.002);
  near(model.size.z, 0.631, 0.002);
  near(model.torsoHalfX, 0.369, 0.004);
});

test("the four SVG cutting panels map to measured garment regions", () => {
  assert.deepEqual(Object.keys(regions).sort(), ["back-body", "front-body", "left-sleeve", "right-sleeve"]);

  near(regions["front-body"].horizontal.from, -0.371, 0.01);
  near(regions["front-body"].horizontal.to, 0.371, 0.01);
  near(regions["front-body"].vertical.top, 0.509, 0.01);
  near(regions["front-body"].vertical.bottom, -0.635, 0.01);
  assert.equal(regions["front-body"].normal, 1);

  near(regions["back-body"].horizontal.from, -0.369, 0.01);
  near(regions["back-body"].horizontal.to, 0.374, 0.01);
  assert.equal(regions["back-body"].normal, -1);

  near(regions["left-sleeve"].horizontal.from, -0.662, 0.01);
  near(regions["left-sleeve"].horizontal.to, -0.371, 0.01);
  near(regions["left-sleeve"].vertical.top, 0.509, 0.01);
  near(regions["left-sleeve"].vertical.bottom, -0.067, 0.01);
  assert.ok(
    regions["left-sleeve"].sleeve && regions["left-sleeve"].sleeve.samples.length >= 2,
    "left sleeve carries a tube profile",
  );

  near(regions["right-sleeve"].horizontal.from, 0.366, 0.01);
  near(regions["right-sleeve"].horizontal.to, 0.670, 0.01);
  assert.ok(
    regions["right-sleeve"].sleeve && regions["right-sleeve"].sleeve.samples.length >= 2,
    "right sleeve carries a tube profile",
  );
});

test("a sleeve placement lands on the tube surface instead of above it", () => {
  const panel = MOCKUP_PANEL_BOUNDS["left-sleeve"];
  const frame = {
    center: { x: panel.x + panel.width * 0.35, y: panel.y + panel.height * 0.2 },
    width: panel.width * 0.2,
    height: panel.height * 0.2,
    rotation: 0,
  };
  const projection = projectSvgPlacementToGlb(frame, panel, regions["left-sleeve"], model.size.z);
  assert.ok(projection.surface, "sleeve projection carries a surface point");
  assert.ok(projection.normalVector, "sleeve projection carries a normal");
  // The SVG's left sleeve patch is the viewer's left sleeve at 0 degrees.
  assert.ok(projection.x < 0, "left sleeve maps to the garment's -X side");
  near(projection.surface.x, projection.x, 1e-6);
  assert.ok(projection.surface.y <= regions["left-sleeve"].vertical.top + 1e-6);
  assert.ok(projection.surface.y >= regions["left-sleeve"].vertical.bottom - 1e-6);
  const cross = {
    x: projection.basis.x.y * projection.basis.y.z - projection.basis.x.z * projection.basis.y.y,
    y: projection.basis.x.z * projection.basis.y.x - projection.basis.x.x * projection.basis.y.z,
    z: projection.basis.x.x * projection.basis.y.y - projection.basis.x.y * projection.basis.y.x,
  };
  near(cross.x, projection.basis.z.x, 1e-6);
  near(cross.y, projection.basis.z.y, 1e-6);
  near(cross.z, projection.basis.z.z, 1e-6);
});

test("a placement at the panel centre lands on the middle of the garment region", () => {
  const panel = MOCKUP_PANEL_BOUNDS["front-body"];
  const frame = {
    center: { x: panel.x + panel.width / 2, y: panel.y + panel.height / 2 },
    width: panel.width / 2,
    height: panel.height / 2,
    rotation: 0,
  };
  const projection = projectSvgPlacementToGlb(frame, panel, regions["front-body"], model.size.z);
  near(projection.x, 0, 0.01);
  near(projection.y, -0.063, 0.01);
  near(projection.basis.x.x, 1, 1e-6);
  near(projection.basis.y.y, 1, 1e-6);
  near(projection.basis.z.z, 1, 1e-6);
});

test("the panel corners keep the SVG left/right and top/bottom order on the garment", () => {
  const panel = MOCKUP_PANEL_BOUNDS["front-body"];
  const corner = (u, v) => ({
    center: { x: panel.x + panel.width * u, y: panel.y + panel.height * v },
    width: 100,
    height: 100,
    rotation: 0,
  });
  const topLeft = projectSvgPlacementToGlb(corner(0, 0), panel, regions["front-body"], model.size.z);
  const topRight = projectSvgPlacementToGlb(corner(1, 0), panel, regions["front-body"], model.size.z);
  const bottomLeft = projectSvgPlacementToGlb(corner(0, 1), panel, regions["front-body"], model.size.z);
  near(topLeft.x, regions["front-body"].horizontal.from, 1e-6);
  near(topRight.x, regions["front-body"].horizontal.to, 1e-6);
  near(topLeft.y, regions["front-body"].vertical.top, 1e-6);
  near(bottomLeft.y, regions["front-body"].vertical.bottom, 1e-6);
  assert.ok(topLeft.x < topRight.x);
  assert.ok(topLeft.y > bottomLeft.y);
});

test("the back panel is mirrored for the viewer behind the garment", () => {
  const panel = MOCKUP_PANEL_BOUNDS["back-body"];
  const frame = {
    center: { x: panel.x, y: panel.y },
    width: 100,
    height: 100,
    rotation: 0,
  };
  const projection = projectSvgPlacementToGlb(frame, panel, regions["back-body"], model.size.z);
  assert.equal(regions["back-body"].normal, -1);
  // The back view's left is the garment's +X side.
  near(projection.x, 0.369, 0.01);
  near(projection.basis.x.x, -1, 1e-6);
  near(projection.basis.z.z, -1, 1e-6);
});

test("a placement's size follows its box and its rotation turns the decal basis", () => {
  const panel = MOCKUP_PANEL_BOUNDS["front-body"];
  const base = {
    center: { x: panel.x + panel.width / 2, y: panel.y + panel.height / 2 },
    width: panel.width / 4,
    height: panel.height / 4,
    rotation: 0,
  };
  const small = projectSvgPlacementToGlb(base, panel, regions["front-body"], model.size.z);
  const double = projectSvgPlacementToGlb({ ...base, width: base.width * 2, height: base.height * 2 }, panel, regions["front-body"], model.size.z);
  near(double.width, small.width * 2, 1e-6);
  near(double.height, small.height * 2, 1e-6);

  const turned = projectSvgPlacementToGlb({ ...base, rotation: 90 }, panel, regions["front-body"], model.size.z);
  near(turned.basis.x.y, -1, 1e-6);
  near(turned.basis.y.x, 1, 1e-6);
});

test("the decal texture is cropped to the placement box", () => {
  const document = artworkTextureDocument("<g><rect width=\"10\" height=\"10\"/></g>", { x: 120, y: 240, width: 400, height: 200 });
  assert.match(document, /viewBox="120 240 400 200"/);
  // 3 px per artwork unit, so a 400 x 200 crop rasterises at 1200 x 600.
  assert.match(document, /width="1200"/);
  assert.match(document, /height="600"/);
  assert.match(document, /<g><rect width="10" height="10"\/><\/g>/);
});

test("an external photo is embedded so the texture can paint it", async () => {
  const artwork = '<g><image href="https://picsum.photos/seed/x/10/10" x="0" y="0" width="10" height="10"/></g>';
  const calls = [];
  const inlined = await inlineArtworkImages(artwork, async (url) => {
    calls.push(url);
    return new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), {
      status: 200,
      headers: { "content-type": "image/png" },
    });
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^\/api\/image-proxy\?url=/);
  assert.match(inlined, /href="data:image\/png;base64,AQID"/);
  assert.doesNotMatch(inlined, /picsum\.photos/);
});

test("an inlined or local photo is left alone", async () => {
  const artwork = '<image href="data:image/png;base64,AQID"/>';
  let called = 0;
  const inlined = await inlineArtworkImages(artwork, async () => {
    called += 1;
    return new Response();
  });
  assert.equal(called, 0);
  assert.equal(inlined, artwork);
});

test("a photo the proxy cannot fetch keeps its URL", async () => {
  const artwork = '<image href="https://picsum.photos/seed/x/10/10"/>';
  const inlined = await inlineArtworkImages(artwork, async () => new Response("nope", { status: 502 }));
  assert.match(inlined, /picsum\.photos/);
});
