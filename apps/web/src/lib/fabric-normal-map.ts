import * as THREE from "three";

/**
 * A seamless procedural fabric normal map: a fine weave (two crossing thread bands) over a few
 * broad folds. It gives the lofted SVG garment the surface relief the authored GLB gets from its
 * scanned normal map, without shipping a texture file.
 */
export function createFabricNormalMap(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) {
    const fallback = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    fallback.needsUpdate = true;
    return fallback as unknown as THREE.CanvasTexture;
  }

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const weave = Math.sin(u * 24) * 0.16 + Math.cos(v * 24) * 0.16;
      const slub = Math.sin(u * 7 + v * 5) * 0.2 + Math.sin(u * 13 - v * 9 + 1.3) * 0.1;
      const folds = Math.sin(u * 2 + Math.sin(v * 1.5) * 1.2) * 0.32 + Math.cos(v * 1.7 + u * 0.6) * 0.18;
      height[y * size + x] = weave + slub + folds;
    }
  }

  const image = context.createImageData(size, size);
  const strength = 1.2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const left = height[y * size + ((x - 1 + size) % size)];
      const right = height[y * size + ((x + 1) % size)];
      const top = height[((y - 1 + size) % size) * size + x];
      const bottom = height[((y + 1) % size) * size + x];
      const nx = (left - right) * strength;
      const ny = (top - bottom) * strength;
      const nz = 1;
      const length = Math.hypot(nx, ny, nz) || 1;
      const index = (y * size + x) * 4;
      image.data[index] = Math.round(((nx / length) * 0.5 + 0.5) * 255);
      image.data[index + 1] = Math.round(((ny / length) * 0.5 + 0.5) * 255);
      image.data[index + 2] = Math.round(((nz / length) * 0.5 + 0.5) * 255);
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.6, 1.6);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}
