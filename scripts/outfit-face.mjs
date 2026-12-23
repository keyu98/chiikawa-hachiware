import { THREE } from './winter-outfit.mjs';

// The face lives in an ordinary embedded base-color texture. The tiny swatch
// stays inside the skull on clients that predate custom expressions.
export function attachFace(head, exporter, png) {
  const material = new THREE.MeshBasicMaterial();
  const atlas = new THREE.Mesh(new THREE.PlaneGeometry(.01, .01), material);
  atlas.name = 'faceAtlas';
  head.userData.hachiwareExpression = 'custom';
  head.add(atlas);
  exporter.register((writer) => ({
    async writeMaterialAsync(source, def) {
      if (source !== material) return;
      const bufferView = await writer.processBufferViewImage(new Blob([png], { type: 'image/png' }));
      const json = writer.json;
      const image = (json.images ??= []).push({ bufferView, mimeType: 'image/png' }) - 1;
      const index = (json.textures ??= []).push({ source: image }) - 1;
      def.pbrMetallicRoughness.baseColorTexture = { index };
    },
  }));
}
