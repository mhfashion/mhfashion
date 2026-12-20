// Fixtures for the pack tests and `npm run pack:check`: a GLB written by code (a case body plus a
// named print plane), an Illustrator-style design SVG with a `Layer_1` guide layer, and the hostile
// SVGs the design route must clean. Nothing binary is committed; every fixture is built here.

/** A box centred on the origin, `z` running from -depth to 0, with per-face normals. */
function boxMesh(width, height, depth) {
  const x = width / 2;
  const y = height / 2;
  const z0 = -depth;
  const z1 = 0;
  const faces = [
    { normal: [0, 0, 1], corners: [[-x, -y, z1], [x, -y, z1], [x, y, z1], [-x, y, z1]] },
    { normal: [0, 0, -1], corners: [[x, -y, z0], [-x, -y, z0], [-x, y, z0], [x, y, z0]] },
    { normal: [0, 1, 0], corners: [[-x, y, z1], [x, y, z1], [x, y, z0], [-x, y, z0]] },
    { normal: [0, -1, 0], corners: [[-x, -y, z0], [x, -y, z0], [x, -y, z1], [-x, -y, z1]] },
    { normal: [1, 0, 0], corners: [[x, -y, z1], [x, -y, z0], [x, y, z0], [x, y, z1]] },
    { normal: [-1, 0, 0], corners: [[-x, -y, z0], [-x, -y, z1], [-x, y, z1], [-x, y, z0]] },
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  faces.forEach((face, faceIndex) => {
    const base = faceIndex * 4;
    for (const corner of face.corners) {
      positions.push(...corner);
      normals.push(...face.normal);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return { positions, normals, indices };
}

/**
 * A flat print plane at `z`, `width` × `height`, facing +Z when `normalSign` is 1. `axis: "x"` lays it
 * in the YZ plane instead, so a test can prove the orientation pass turns an authored model round.
 */
function quadMesh(width, height, z, normalSign = 1, axis = "z") {
  const halfW = width / 2;
  const halfH = height / 2;
  const corners = axis === "z"
    ? [[-halfW, -halfH, z], [halfW, -halfH, z], [halfW, halfH, z], [-halfW, halfH, z]]
    : [[z, -halfW, -halfH], [z, halfW, -halfH], [z, halfW, halfH], [z, -halfW, halfH]];
  const normal = axis === "z" ? [0, 0, normalSign] : [normalSign, 0, 0];
  return {
    positions: corners.flat(),
    normals: [...normal, ...normal, ...normal, ...normal],
    indices: [0, 1, 2, 0, 2, 3],
  };
}

function pad(bytes, multiple, filler) {
  const remainder = bytes.length % multiple;
  return remainder === 0 ? bytes : Buffer.concat([bytes, Buffer.alloc(multiple - remainder, filler)]);
}

/** Assemble one GLB (JSON + BIN chunk) from named meshes. */
function buildGlb(meshes) {
  const chunks = [];
  let offset = 0;
  const bufferViews = [];
  const accessors = [];
  const jsonMeshes = [];
  for (const mesh of meshes) {
    const positionBytes = Buffer.from(new Float32Array(mesh.positions).buffer);
    const normalBytes = Buffer.from(new Float32Array(mesh.normals).buffer);
    const indexBytes = Buffer.from(new Uint16Array(mesh.indices).buffer);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let at = 0; at < mesh.positions.length; at += 3) {
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis], mesh.positions[at + axis]);
        max[axis] = Math.max(max[axis], mesh.positions[at + axis]);
      }
    }
    const positionView = bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: positionBytes.length }) - 1;
    chunks.push(positionBytes);
    offset += positionBytes.length;
    const normalView = bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: normalBytes.length }) - 1;
    chunks.push(normalBytes);
    offset += normalBytes.length;
    const indexView = bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: indexBytes.length }) - 1;
    chunks.push(indexBytes);
    offset += indexBytes.length;
    accessors.push({ bufferView: positionView, componentType: 5126, count: mesh.positions.length / 3, type: "VEC3", min, max });
    const positionAccessor = accessors.length - 1;
    accessors.push({ bufferView: normalView, componentType: 5126, count: mesh.normals.length / 3, type: "VEC3" });
    const normalAccessor = accessors.length - 1;
    accessors.push({ bufferView: indexView, componentType: 5123, count: mesh.indices.length, type: "SCALAR" });
    const indexAccessor = accessors.length - 1;
    jsonMeshes.push({
      name: mesh.name,
      primitives: [{ attributes: { POSITION: positionAccessor, NORMAL: normalAccessor }, indices: indexAccessor }],
    });
  }
  const bin = Buffer.concat(chunks);
  const json = {
    asset: { version: "2.0", generator: "mh-fashion pack fixture" },
    scene: 0,
    scenes: [{ nodes: jsonMeshes.map((_, index) => index) }],
    nodes: jsonMeshes.map((mesh, index) => ({ mesh: index, name: mesh.name })),
    meshes: jsonMeshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
  };
  const jsonBytes = pad(Buffer.from(JSON.stringify(json), "utf8"), 4, 0x20);
  const binBytes = pad(bin, 4, 0);
  const total = 12 + 8 + jsonBytes.length + 8 + binBytes.length;
  const header = Buffer.alloc(12);
  header.write("glTF", 0, "ascii");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBytes.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBytes.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return new Uint8Array(Buffer.concat([header, jsonHeader, jsonBytes, binHeader, binBytes]));
}

/**
 * A phone-case-like model: `Case_Body` plus a `Print_Back` quad. Defaults match the shop's iPhone
 * pair within tolerance (print area 67 × 138.1 mm).
 */
function caseGlb({
  width = 0.078,
  height = 0.1634,
  depth = 0.0088,
  printWidth = 0.078,
  printHeight = 0.1634,
  printName = "Print_Back",
  normalSign = 1,
  axis = "z",
} = {}) {
  return buildGlb([
    { name: "Case_Body", ...boxMesh(width, height, depth) },
    { name: printName, ...quadMesh(printWidth, printHeight, 0, normalSign, axis) },
  ]);
}

/** An Illustrator export: `Layer_1` holds the print area and its guides, `Layer_2` the artwork. */
function illustratorDesignSvg({ width = 189.9, height = 391.5, guideId = "Layer_1" } = {}) {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!-- Generator: Adobe Illustrator 24.3.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->',
    '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [',
    '        <!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/">',
    ']>',
    `<svg version="1.1" xmlns:x="&ns_extend;" xmlns="http://www.w3.org/2000/svg" x="0px" y="0px" viewBox="0 0 ${width} ${height}">`,
    `<g id="${guideId}">`,
    '<g id="print-area"><path id="print-area-back" d="M11,0 H56 A11,11 0 0 1 67,11 V127.1 A11,11 0 0 1 56,138.1 H11 A11,11 0 0 1 0,127.1 V11 A11,11 0 0 1 11,0 Z" fill="#fff"/></g>',
    '<g id="guides"><path id="guide-outline" d="M0,0 H67 V138.1 H0 Z" fill="none" stroke="#e11d48"/></g>',
    "</g>",
    '<g id="Layer_2"><path id="art" d="M20,20 H160 V360 H20 Z" fill="#111"/><text x="40" y="200">SKULL</text></g>',
    "</svg>",
  ].join("\n");
}

/** The same file with the print-area group at the top level (no Illustrator `Layer_1`). */
function flatGuideDesignSvg() {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 67 138.1">',
    '<g id="print-area"><path d="M0,0 H67 V138.1 H0 Z"/></g>',
    '<g id="guides"><path d="M0,0 H67 V138.1 H0 Z"/></g>',
    '<g data-guide="true"><rect width="67" height="10"/></g>',
    '<g id="artwork"><path d="M10,10 H57 V128 H10 Z"/></g>',
    "</svg>",
  ].join("");
}

/** Designs that must be cleaned (or refused) before the route serves them. */
const hostileSvgs = {
  script: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><path d="M0,0 H10 V10 Z"/></svg>',
  handler: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0,0 H10 V10 Z" onclick="alert(1)" onload="alert(2)"/></svg>',
  foreignObject: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject><path d="M0,0 H10 V10 Z"/></svg>',
  externalHref: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><image href="https://evil.example/x.png" width="10" height="10"/><use href="https://evil.example/s.svg#a"/><path d="M0,0 H10 V10 Z"/></svg>',
  cssImport: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>@import url("https://evil.example/a.css"); .a { fill: url(http://evil.example/p.svg); }</style><path class="a" d="M0,0 H10 V10 Z"/></svg>',
  safeHrefs: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><path id="p" d="M0,0 H10 V10 Z"/></defs><use href="#p"/><image href="data:image/png;base64,AAAA" width="4" height="4"/></svg>',
};

module.exports = { buildGlb, boxMesh, quadMesh, caseGlb, illustratorDesignSvg, flatGuideDesignSvg, hostileSvgs };
