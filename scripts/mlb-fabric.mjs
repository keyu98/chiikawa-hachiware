import { PNG } from 'pngjs';
import { GLTFExporter } from '../vendor/kurocat/node_modules/three/examples/jsm/exporters/GLTFExporter.js';
import { THREE, tau } from './winter-outfit.mjs';
import { bake } from './outfit-ink.mjs';

// A repeating jersey knit: alternating loops with a darker valley between rows.
// Keep the thread contrast low so mipmaps still read as white at desktop size.
function knit() {
  const image = new PNG({ width: 128, height: 128 });
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const loop = Math.cos(tau * x / 8 + Math.PI * Math.floor(y / 8));
      const row = Math.cos(tau * y / 8 + .76 * loop);
      const value = Math.min(255, Math.round(246 + 8 * row + 4 * loop + 3 * Math.sin(tau * (x + y) / 4)));
      image.data.set([value, value, value, 255], (y * image.width + x) * 4);
    }
  }
  return new Blob([PNG.sync.write(image)], { type: 'image/png' });
}

// Use a single embedded image for all the fabric in one GLB. The Node exporter
// has no DOM canvas, so pass the encoded PNG directly to the binary writer.
export function fabricExporter() {
  return new GLTFExporter().register((writer) => {
    let texture;
    return {
      async writeMaterialAsync(material, def) {
        if (material.name !== 'jersey-knit') return;
        const json = writer.json;
        if (texture === undefined) {
          const bufferView = await writer.processBufferViewImage(knit());
          const source = (json.images ??= []).push({ bufferView, mimeType: 'image/png' }) - 1;
          texture = (json.textures ??= []).push({ source }) - 1;
        }
        def.pbrMetallicRoughness.baseColorTexture = { index: texture };
      },
    };
  });
}

// The desktop renderer is unlit. Bake broad, soft shadows into the garment;
// the fine knit and the colours then move with its seated morph.
export function fabric(parts, light) {
  const piece = bake(parts);
  const { position, color } = piece.geometry.attributes;
  const uv = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const value = light(x, y, z);
    color.setXYZ(i, Math.min(1, color.getX(i) * value), Math.min(1, color.getY(i) * value),
      Math.min(1, color.getZ(i) * value));
    uv.setXY(i, (x + .53 * z) * 3.4, (y + .12 * z) * 3.4);
  }
  piece.geometry.setAttribute('uv', uv);
  piece.material.name = 'jersey-knit';
  return piece;
}
