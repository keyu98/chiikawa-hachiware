import { readFile, writeFile } from 'node:fs/promises';
import * as THREE from '../vendor/kurocat/node_modules/three/build/three.module.js';
import { GLTFExporter } from '../vendor/kurocat/node_modules/three/examples/jsm/exporters/GLTFExporter.js';
import { digest, validateModel } from './outfit-submission.mjs';

export { THREE };
export const ink = '#492922';
export const white = '#fffefe';
export const tau = Math.PI * 2;

export function mesh(geometry, color) {
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, vertexColors: !!geometry.attributes.color }));
}

// Sweep rings with shared vertices at the seam so the inflated ink silhouette stays closed.
export function shell(rows, sides, point, reverse = false) {
  const positions = [];
  const indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let i = 0; i < sides; i++) {
      positions.push(...point(row / rows, i * tau / sides));
      if (row === rows) continue;
      const a = row * sides + i;
      const b = row * sides + (i + 1) % sides;
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(reverse ? indices.reverse() : indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Split only the vertices on colour boundaries. The scarf and fur use flat, unlit colours.
function paint(geometry, colorAt) {
  const source = geometry.attributes.position;
  const positions = [], colors = [], indices = [];
  const vertices = new Map();
  const center = new THREE.Vector3();
  const point = new THREE.Vector3();
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const triangle = index.subarray(i, i + 3);
    center.set(0, 0, 0);
    for (const j of triangle) center.add(point.fromBufferAttribute(source, j));
    const color = colorAt(i / 3, center.divideScalar(3));
    for (const j of triangle) {
      const key = j + color;
      if (!vertices.has(key)) {
        vertices.set(key, positions.length / 3);
        positions.push(...point.fromBufferAttribute(source, j).toArray());
        colors.push(...new THREE.Color(color).toArray());
      }
      indices.push(vertices.get(key));
    }
  }
  const result = new THREE.BufferGeometry();
  result.setIndex(indices);
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  result.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return result;
}

export function outlined(geometry, color, width = .028) {
  const hull = geometry.clone();
  const { position, normal } = hull.attributes;
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(i, position.getX(i) + normal.getX(i) * width,
      position.getY(i) + normal.getY(i) * width, position.getZ(i) + normal.getZ(i) * width);
  }
  hull.index.array.reverse();
  const part = typeof color === 'function' ? mesh(paint(geometry, color), 'white') : mesh(geometry, color);
  part.add(mesh(hull, ink));
  return part;
}

export function piping(path, radius, closed = true, color = ink) {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), closed);
  return mesh(new THREE.TubeGeometry(curve, path.length * 2, radius, 8, closed), color);
}

export async function save(id, head, body, exporter) {
  const scene = new THREE.Scene();
  if (head) {
    head.name = 'head';
    scene.add(head);
  }
  body.name = 'body';
  scene.add(body);
  scene.traverse((part) => {
    if (!part.isMesh) return;
    // A custom exporter may use UVs to add an embedded texture.
    part.geometry.deleteAttribute('normal');
    if (!exporter) part.geometry.deleteAttribute('uv');
  });
  // Body vertices are in model space. Follow the seated hip compression and raised cheeks.
  body.traverse((part) => {
    if (!part.isMesh || ['boots', 'sleeves'].includes(part.name)) return;
    // A prop with a default carry morph supplies its own seated correction.
    if (part.morphTargetDictionary?.seated !== undefined) return;
    const p = part.geometry.attributes.position;
    const seated = p.clone();
    for (let i = 0; i < p.count; i++) {
      // Mouse and keyboard both use the seated pose. Retract handheld
      // accessories inside the torso before the paw reaches the desk.
      if (part.name === 'heldProp' || part.parent.name === 'heldProp' ||
          part.name === 'standingPaws' || part.name === 'emptyPaws') {
        seated.setXYZ(i, 0, .78, 0);
        continue;
      }
      const y = p.getY(i);
      const hip = 1 - THREE.MathUtils.smoothstep(y, .15, .64);
      const cheek = THREE.MathUtils.smoothstep(y, .48, .72);
      seated.setXYZ(i, p.getX(i) * (1 + .23 * hip + .055 * cheek),
        y - .115 * hip + .055 * cheek, p.getZ(i) * (1 + .12 * hip + .06 * cheek) - .058 * hip);
    }
    // Keep any named outfit action targets alongside the desk pose.
    seated.name = 'seated';
    (part.geometry.morphAttributes.position ??= []).push(seated);
    part.updateMorphTargets();
  });
  globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend();
    }
  };
  const bytes = Buffer.from(await (exporter ?? new GLTFExporter()).parseAsync(scene, { binary: true }));
  const info = await validateModel(bytes);
  const file = new URL('../market.json', import.meta.url);
  const market = JSON.parse(await readFile(file, 'utf8'));
  const entry = market.official.find((item) => item.id === id);
  entry.bytes = bytes.length;
  entry.sha256 = digest(bytes);
  await writeFile(new URL(`../public/outfits/${id}-${entry.version}.glb`, import.meta.url), bytes);
  await writeFile(file, JSON.stringify(market, null, 2) + '\n');
  console.log(id, entry.bytes, entry.sha256, info);
}
