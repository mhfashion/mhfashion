const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadModule } = require("./helpers/load-ts-module.cjs");
const { caseGlb, illustratorDesignSvg } = require("./helpers/pack-fixtures.cjs");

const packs = loadModule("apps/web/src/lib/asset-pack.ts");
const health = loadModule("apps/web/src/lib/pack-health.ts");
const listing = loadModule("apps/web/src/lib/r2-pack-listing.ts");
const mapping = loadModule("apps/web/src/lib/glb-panel-mapping.ts");
const shelf = loadModule("apps/web/src/lib/glb-models.ts");

const R2 = "https://pub-0ad8fb6584684739bddd9da2801df422.r2.dev";

/** The fixture GLB as the geometry the mapping reads. */
function geometryOf(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  const bin = new DataView(bytes.buffer, bytes.byteOffset + 20 + jsonLength + 8, bytes.byteLength - 20 - jsonLength - 8);
  const read = (index) => {
    const accessor = json.accessors[index];
    const bufferView = json.bufferViews[accessor.bufferView];
    const offset = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const components = { SCALAR: 1, VEC3: 3 }[accessor.type];
    const values = [];
    for (let at = 0; at < accessor.count * components; at += 1) {
      values.push(accessor.componentType === 5126 ? bin.getFloat32(offset + at * 4, true) : bin.getUint16(offset + at * 2, true));
    }
    return values;
  };
  const mesh = (name) => {
    const found = json.meshes.find((row) => row.name === name);
    const primitive = found.primitives[0];
    return { positions: read(primitive.attributes.POSITION), normals: read(primitive.attributes.NORMAL), indices: read(primitive.indices) };
  };
  return { json, mesh };
}

test("the R2 pack wins over the shipped shelf, then the shelf, then the SVG surface", () => {
  const shirt = packs.resolveAssetPack({ product: "T-Shirt", variant: "crew-neck" });
  assert.equal(shirt.glb.source, "r2", "the pack is the first answer");
  // The bucket's `models/t-shirt.glb` answers 404, so the pack names the copy the site ships.
  assert.equal(shirt.glb.url, "/glb/mh-fashion/t-shirt/crew-neck/model.glb");
  assert.notEqual(shirt.glb.url, `${R2}/models/t-shirt.glb`, "a dead bucket key is not served");

  const shelfOnly = packs.resolveAssetPack({ product: "T-Shirt", variant: "crew-neck", packs: [] });
  assert.equal(shelfOnly.glb.source, "shelf");
  assert.equal(shelfOnly.glb.url, "/glb/mh-fashion/t-shirt/crew-neck/model.glb");
  assert.match(shelfOnly.issues.join(" "), /shipped GLB shelf/);

  const svg = packs.resolveAssetPack({ product: "T-Shirt", packs: [], shelf: {} });
  assert.equal(svg.glb.source, "svg");
  assert.equal(svg.glb.url, null, "no authored model: the panels are extruded");

  const phone = packs.resolveAssetPack({ product: "Phone" });
  assert.equal(phone.glb.url, `${R2}/GLB/Phones/iphones/iphone17promax/iphone-17-pro-max.glb`);
  assert.equal(phone.mockup.url, `${R2}/mockups/Phones/iphones/iphone6/iphone-6.svg`, "the borrowed print area still serves the 2D card");
  assert.equal(phone.designSvgUrl, `${R2}/designs/Phones/iphone-6%20Design%201.svg`);
});

test("the variant picks the pack: exact, then parents, then the folder name, then the product", () => {
  const custom = [
    { product: "Phone", variant: "apple/iphone-17-pro-max", family: "Phones", series: "iphones", model: "iphone17promax", file: "iphone-17-pro-max" },
    { product: "Phone", variant: "samsung", family: "Phones", series: "galaxys", model: "galaxy-s24", file: "galaxy-s24" },
  ];
  assert.equal(packs.packForVariant("Phone", "apple/iphone-17-pro-max", custom).file, "iphone-17-pro-max");
  assert.equal(packs.packForVariant("Phone", "samsung/galaxy-s24", custom).file, "galaxy-s24", "a parent variant matches");
  assert.equal(packs.packForVariant("Phone", "Samsung/Galaxy S24", custom).file, "galaxy-s24", "the comparison is dashed");
  assert.equal(packs.packForVariant("Phone", "apple/iphone-6", custom).file, "iphone-17-pro-max", "an unknown model falls back to the product's pack");
  assert.equal(packs.packForVariant("Bag", "x", custom), null);

  const stand = packs.resolveAssetPack({ product: "Phone", variant: "apple/iphone-6" });
  assert.match(stand.issues.join(" "), /apple\/iphone-17-pro-max pack is standing in for apple\/iphone-6/);
});

test("a pack inside tolerance passes, and its numbers are the files' own", () => {
  const glb = caseGlb();
  const svg = illustratorDesignSvg();
  const report = health.packHealth({
    pack: { product: "Phone", family: "Phones", series: "iphones", model: "iphone17promax", file: "iphone-17-pro-max" },
    glb,
    mockupSvg: svg,
    designSvg: svg,
  });
  assert.equal(report.ok, true, report.issues.join("; "));
  assert.equal(report.glb.printMesh, "Print_Back");
  assert.equal(report.glb.flat, true);
  assert.ok(Math.abs(report.glb.aspect - 0.4774) < 0.001);
  assert.ok(Math.abs(report.mockup.aspect - 0.48516) < 0.001);
  assert.ok(report.aspectError.glbVsMockup < 0.02, "the fixture pair is inside the 2 % tolerance");
  assert.ok(Math.abs(report.glb.realSizeM.width - 0.078) < 0.0005);
  assert.ok(Math.abs(report.glb.realSizeM.height - 0.1634) < 0.0005);
});

test("a mismatched pack fails the check and names the file", () => {
  const report = health.packHealth({
    pack: { product: "Phone", family: "Phones", series: "iphones", model: "iphone17promax", file: "iphone-17-pro-max" },
    glb: caseGlb({ printHeight: 0.1 }),
    mockupSvg: illustratorDesignSvg(),
  });
  assert.equal(report.ok, false);
  const text = report.issues.join(" ");
  assert.match(text, /iphone-17-pro-max\.glb/);
  assert.match(text, /Print_Back/);
  assert.match(text, /differ by 6[0-9]\.[0-9] %/, "the measured error is printed");
});

test("a missing file, a mislabelled GLB and a GLB without a print mesh are reported", () => {
  const pack = { product: "Phone", family: "Phones", series: "iphones", model: "iphone17promax", file: "iphone-17-pro-max" };
  assert.match(health.packHealth({ pack }).issues.join(" "), /the GLB is missing: GLB\/Phones\/iphones\/iphone17promax\/iphone-17-pro-max\.glb/);

  const notGlb = health.packHealth({ pack, glb: new Uint8Array([1, 2, 3, 4]), mockupSvg: illustratorDesignSvg() });
  assert.equal(notGlb.ok, false);
  assert.match(notGlb.issues.join(" "), /is not a GLB/);

  // A print-area drawing needs a named print surface; a panel drawing is measured by the panel mapping.
  const noPrint = health.packHealth({ pack, glb: caseGlb({ printName: "Body" }), mockupSvg: illustratorDesignSvg() });
  assert.equal(noPrint.ok, false);
  assert.match(noPrint.issues.join(" "), /no Print_\* mesh/);
  const panelMapped = health.packHealth({
    pack,
    glb: caseGlb({ printName: "Body" }),
    mockupSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g id="front-body"><path d="M0,0 H10 V10 Z"/></g></svg>',
  });
  assert.equal(panelMapped.ok, true);
  assert.match(panelMapped.notes.join(" "), /no Print_\* mesh/, "the panel mapping measures it instead");
});

test("the print mesh decides the facing, at 0 and 180 degrees", () => {
  const rotate = (normal, degrees) => {
    const radians = (degrees * Math.PI) / 180;
    return {
      x: normal.x * Math.cos(radians) + normal.z * Math.sin(radians),
      y: normal.y,
      z: -normal.x * Math.sin(radians) + normal.z * Math.cos(radians),
    };
  };
  for (const [name, printName, wantAtZero] of [["front", "Print_Front", 1], ["back", "Print_Back", -1]]) {
    const bytes = caseGlb({ printName });
    const { mesh } = geometryOf(bytes);
    const printGeometry = mesh(printName);
    const all = {
      positions: [...mesh("Case_Body").positions, ...printGeometry.positions],
      normals: [...mesh("Case_Body").normals, ...printGeometry.normals],
      indices: mesh("Case_Body").indices,
    };
    const canonical = mapping.canonicalizeModel(all, 1.35, { geometry: printGeometry, panel: name === "back" ? "back-body" : "front-body" });
    const plane = mapping.printPlaneFromGeometry(printGeometry, canonical);
    assert.equal(Math.sign(plane.normal.z), wantAtZero, `${name}: the print faces ${wantAtZero > 0 ? "+Z" : "-Z"} at 0°`);
    const at180 = rotate(plane.normal, 180);
    assert.equal(Math.sign(at180.z), -wantAtZero, `${name}: 180° shows the other face`);
    // The plane stands upright: its height is the longer side.
    assert.ok(plane.height > plane.width, `${name}: the print area is portrait`);
  }
});

test("a print plane authored on the X axis is turned upright and forward", () => {
  const bytes = caseGlb({ axis: "x", normalSign: 1, printName: "Print_Front" });
  const { mesh } = geometryOf(bytes);
  const printGeometry = mesh("Print_Front");
  const yaw = mapping.printMeshOrientation({ geometry: printGeometry, panel: "front-body" });
  assert.ok(Math.abs(Math.abs(yaw) - Math.PI / 2) < 1e-6, `yaw ${yaw} turns the X-facing plane to +Z`);
  const canonical = mapping.canonicalizeModel(printGeometry, 1.35, { geometry: printGeometry, panel: "front-body" });
  const plane = mapping.printPlaneFromGeometry(printGeometry, canonical);
  assert.ok(plane.normal.z > 0.99, "the printed face looks at the viewer");
});

test("a garment without a print mesh keeps the neckline heuristic (the T-shirt is unchanged)", () => {
  const shirt = readFileSync(path.join(__dirname, "..", "apps", "web", "public", "glb", "mh-fashion", "t-shirt", "crew-neck", "model.glb"));
  const bytes = new Uint8Array(shirt);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  const bin = new DataView(bytes.buffer, bytes.byteOffset + 20 + jsonLength + 8, bytes.byteLength - 20 - jsonLength - 8);
  const positions = [];
  const normals = [];
  const indices = [];
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives) {
      const read = (index) => {
        const accessor = json.accessors[index];
        const bufferView = json.bufferViews[accessor.bufferView];
        const offset = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
        const components = { SCALAR: 1, VEC3: 3 }[accessor.type];
        const values = [];
        for (let at = 0; at < accessor.count * components; at += 1) {
          values.push(accessor.componentType === 5126 ? bin.getFloat32(offset + at * 4, true) : bin.getUint32(offset + at * 4, true));
        }
        return values;
      };
      const base = positions.length / 3;
      positions.push(...read(primitive.attributes.POSITION));
      normals.push(...read(primitive.attributes.NORMAL));
      for (const index of read(primitive.indices)) indices.push(base + index);
    }
  }
  const geometry = { positions, normals, indices };
  const heuristic = mapping.canonicalizeModel(geometry);
  assert.equal(heuristic.yaw, mapping.modelOrientationYaw(geometry), "no print mesh: the neckline decides");
  assert.equal(json.meshes.some((mesh) => /print/i.test(mesh.name)), false, "the shipped T-shirt names no print mesh");
});

test("the placement ratio and centre on the 3D plane match the 2D print area", () => {
  const svg = illustratorDesignSvg();
  const area = health.svgPrintAreaAspect(svg);
  const areaBounds = { x: 0, y: 0, width: 67, height: 138.1 };
  for (const [printName, panel, rotation] of [
    ["Print_Front", "front-body", 0],
    ["Print_Back", "back-body", 0],
    ["Print_Front", "front-body", 180],
    ["Print_Back", "back-body", 180],
  ]) {
    // The plane is the SVG's own print area (67 × 138.1 mm), so the pair is inside 1 % by construction.
    const bytes = caseGlb({ printName, printWidth: 0.067, printHeight: 0.1381 });
    const { mesh } = geometryOf(bytes);
    const printGeometry = mesh(printName);
    const canonical = mapping.canonicalizeModel(printGeometry, 1.35, { geometry: printGeometry, panel });
    const plane = mapping.printPlaneFromGeometry(printGeometry, canonical);
    const frame = {
      center: { x: areaBounds.x + areaBounds.width / 2, y: areaBounds.y + areaBounds.height / 2 },
      width: areaBounds.width,
      height: areaBounds.height,
      rotation,
    };
    const placement = mapping.projectPlacementToPrintPlane(frame, areaBounds, plane);
    const planeRatio = placement.width / placement.height;
    const error = Math.abs(planeRatio - area.aspect) / area.aspect;
    assert.ok(error < 0.01, `${printName} @${rotation}°: ratio ${planeRatio.toFixed(4)} vs 2D ${area.aspect.toFixed(4)} is ${(error * 100).toFixed(2)} %`);
    const centreError = Math.hypot(placement.position.x - plane.center.x, placement.position.y - plane.center.y);
    assert.ok(centreError / plane.height < 0.005, `${printName} @${rotation}°: the artwork centre is off by ${(centreError / plane.height * 100).toFixed(3)} %`);
    // Half the area, placed off-centre, keeps the ratio and lands where the 2D card puts it.
    const small = { center: { x: 20, y: 40 }, width: 30, height: 60, rotation: 0 };
    const half = mapping.projectPlacementToPrintPlane(small, areaBounds, plane);
    const halfError = Math.abs(half.width / half.height - small.width / small.height) / (small.width / small.height);
    assert.ok(halfError < 0.01, `a 30 × 60 frame keeps its ratio (${(halfError * 100).toFixed(2)} %)`);
    const u = (small.center.x - areaBounds.x) / areaBounds.width;
    const expectedX = plane.center.x + plane.axisX.x * (u - 0.5) * plane.width;
    assert.ok(Math.abs(half.position.x - expectedX) / plane.width < 0.005, "u maps across the plane");
  }
});

test("the listing Worker's folders become packs, and a borrowed print area is provisional", () => {
  const result = listing.packsFromListing({
    glb: [
      { key: "GLB/Phones/iphones/iphone17promax/iphone-17-pro-max.glb" },
      { key: "GLB/T-Shirts/tees/tshirt/t-shirt.glb" },
    ],
    mockups: [
      { key: "mockups/Phones/iphones/iphone6/iphone-6.svg" },
      { key: "mockups/T-Shirts/tees/tshirt/t-shirt.svg" },
    ],
    designs: [{ key: "designs/Phones/iphone-6 Design 1.svg" }],
  });
  assert.equal(result.listingOk, true);
  assert.equal(result.packs.length, 2);
  const phone = result.packs.find((pack) => pack.product === "Phone");
  assert.equal(phone.model, "iphone17promax");
  assert.equal(phone.mockupModel, "iphone6", "the drawing from the same series stands in");
  assert.match(phone.provisional, /borrowed print area/);
  assert.equal(phone.design, "iphone-6 Design 1");
  const shirt = result.packs.find((pack) => pack.product === "T-Shirt");
  assert.equal(shirt.mockupModel, "tshirt", "its own folder's SVG is used");
  assert.equal(shirt.provisional, undefined);

  const bad = listing.packsFromListing({ glb: [{ key: "GLB/Watches/watches/x/x.glb" }, { key: "GLB/flat.glb" }], mockups: [], designs: [] });
  assert.equal(bad.packs.length, 0);
  assert.match(bad.issues.join(" "), /no editor product for the Watches family/);
  assert.match(bad.issues.join(" "), /a model must sit at GLB/);
  assert.equal(listing.packsFromListing(null).listingOk, false);
});

test("the built-in iPhone pack is marked provisional until its own pair is uploaded", () => {
  const phone = packs.resolveAssetPack({ product: "Phone", variant: "apple/iphone-17-pro-max" });
  assert.equal(phone.pack.model, "iphone17promax");
  assert.match(phone.pack.provisional, /borrowed print area/);
  assert.equal(phone.pack.variant, "apple/iphone-17-pro-max", "the pack names the variant the shop asks for");
});

test("the design route cleans the file and answers with a locked-down CSP", () => {
  const route = readFileSync(path.join(__dirname, "..", "apps", "web", "src", "app", "api", "design-svg", "route.ts"), "utf8");
  assert.match(route, /sanitizeDesignSvg/);
  assert.match(route, /fail\(safe\.reason \?\? "unsafe_svg", 422\)/);
  assert.match(route, /content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox"/);
  assert.match(route, /x-content-type-options": "nosniff"/);
  assert.ok(route.indexOf("sanitizeDesignSvg(text)") < route.indexOf("stripDesignGuides(safe.svg)"), "clean, then strip the guides");
});
