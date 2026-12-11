import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Run against the same Three.js dependency as the client. The optional argument
// is a KuroCat checkout with npm dependencies already installed.
const kurocat = process.argv[2] ?? fileURLToPath(new URL('../vendor/kurocat', import.meta.url));
const three = resolve(kurocat, 'node_modules/three');
const THREE = await import(pathToFileURL(resolve(three, 'build/three.module.js')).href);
const { GLTFExporter } = await import(pathToFileURL(resolve(three, 'examples/jsm/exporters/GLTFExporter.js')).href);
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const { Group, Mesh, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Vector3 } = THREE;
const palette = {
  rain: '#eda62c',
  sunshine: '#ffd360',
  trim: '#ffe7a6',
  shadow: '#b86929',
  ink: '#583627',
  teal: '#558b87',
};

function mesh(geometry, color) {
  return new Mesh(geometry, new MeshBasicMaterial({ color }));
}

function shell(rings, steps, point, reverse = false) {
  const positions = [];
  const indices = [];
  for (let ring = 0; ring <= rings; ring++) {
    for (let side = 0; side <= steps; side++) {
      positions.push(...point(ring / rings, side / steps * Math.PI * 2));
      if (ring === rings || side === steps) continue;
      const a = ring * (steps + 1) + side;
      const b = a + steps + 1;
      if (reverse) indices.push(a, a + 1, b, a + 1, b + 1, b);
      else indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function outline(surface, margin) {
  const hull = surface.clone();
  const p = hull.getAttribute('position');
  const n = hull.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) + n.getX(i) * margin, p.getY(i) + n.getY(i) * margin, p.getZ(i) + n.getZ(i) * margin);
  }
  const triangles = hull.index.array;
  for (let i = 0; i < triangles.length; i += 3) {
    const b = triangles[i + 1];
    triangles[i + 1] = triangles[i + 2];
    triangles[i + 2] = b;
  }
  return mesh(hull, palette.ink);
}

function piping(points, radius, color, closed = false) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed);
  return mesh(new THREE.TubeGeometry(path, closed ? 96 : 22, radius, 8, closed), color);
}

const head = new Group();
head.name = 'head';
// The hood is a continuous shell from the rim around the face to the back.
// Its origin is Hachiware's head bone and the face looks along +Z.
const lipAngle = (phi) => 1.015 - .12 * Math.sin(phi);
const hoodPoint = (theta, phi) => {
  const sinPhi = Math.sin(phi);
  const height = sinPhi < 0 ? .62 : 1.00;
  const rearDrape = .37 * THREE.MathUtils.smoothstep(theta, 1.09, 1.93)
    * Math.sin(theta) * Math.max(0, -sinPhi) ** 1.4;
  return [1.075 * Math.sin(theta) * Math.cos(phi), .155 + height * Math.sin(theta) * sinPhi - rearDrape,
    .735 * Math.cos(theta) - .025];
};
const hood = shell(36, 88, (u, phi) => hoodPoint(THREE.MathUtils.lerp(lipAngle(phi), Math.PI, u), phi));
head.add(mesh(hood, palette.rain), outline(hood, .029));
const lip = Array.from({ length: 64 }, (_, i) => {
  const phi = i / 64 * Math.PI * 2;
  return hoodPoint(lipAngle(phi), phi);
});
head.add(piping(lip, .041, palette.ink, true), piping(lip.map(([x, y, z]) => [x, y, z + .018]), .026, palette.trim, true));
for (const side of [-1, 1]) {
  const seam = Array.from({ length: 12 }, (_, i) => {
    const phi = side === -1 ? Math.PI * .69 : Math.PI * .31;
    const point = hoodPoint(lipAngle(phi) + .17 + i * .13, phi);
    return [point[0] * 1.007, .155 + (point[1] - .155) * 1.008, point[2] - .004];
  });
  head.add(piping(seam, .011, palette.sunshine));
}

const body = new Group();
body.name = 'body';
// The torso and decorations share a seated morph, including the wider seated hips.
const profile = new THREE.CatmullRomCurve3([
  new Vector3(.466, .218, .345), new Vector3(.525, .29, .393),
  new Vector3(.609, .395, .443), new Vector3(.694, .52, .505), new Vector3(.778, .735, .568),
]);
const jacket = shell(32, 80, (u, phi) => {
  const p = profile.getPoint(u);
  return [p.x * Math.sin(phi), p.y - .104 * u ** 3 * Math.abs(Math.sin(phi)) ** 6, p.z * Math.cos(phi)];
}, true);
body.add(mesh(jacket, palette.rain), outline(jacket, .025));
const seamPoints = Array.from({ length: 64 }, (_, i) => {
  const angle = Math.PI * 2 * i / 64;
  return [.471 * Math.sin(angle), .221, .352 * Math.cos(angle)];
});
body.add(piping(seamPoints, .018, palette.shadow, true));
const collar = Array.from({ length: 64 }, (_, i) => {
  const angle = Math.PI * 2 * i / 64;
  return [.779 * Math.sin(angle), .731 - .104 * Math.abs(Math.sin(angle)) ** 6, .573 * Math.cos(angle)];
});
body.add(piping(collar, .018, palette.sunshine, true));
body.add(piping([[0, .23, .360], [0, .31, .415], [0, .42, .468], [0, .55, .524], [0, .72, .577]], .023, palette.shadow));
body.add(piping([[0, .24, .373], [0, .33, .432], [0, .45, .486], [0, .57, .551], [0, .72, .596]], .010, palette.trim));
for (const side of [-1, 1]) {
  const flap = mesh(new THREE.SphereGeometry(1, 20, 14).scale(.112, .035, .018), palette.teal);
  flap.position.set(side * .255, .436, .435);
  flap.rotation.set(-.25, side * .30, -side * .11);
  body.add(flap);
}
for (const [y, z] of [[.33, .426], [.482, .508], [.655, .570]]) {
  const toggle = mesh(new THREE.SphereGeometry(1, 18, 12).scale(.059, .023, .018), palette.trim);
  toggle.position.set(0, y, z);
  body.add(toggle);
}

for (const garment of body.children) {
  garment.updateMatrix();
  garment.geometry.applyMatrix4(garment.matrix);
  garment.position.set(0, 0, 0);
  garment.rotation.set(0, 0, 0);
  const positions = garment.geometry.getAttribute('position');
  const seated = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const height = positions.getY(i);
    const hip = 1 - THREE.MathUtils.smoothstep(height, .15, .64);
    const cheek = THREE.MathUtils.smoothstep(height, .54, .78);
    seated.set([positions.getX(i) * (1 + .23 * hip + .055 * cheek), height - .115 * hip,
      positions.getZ(i) * (1 + .12 * hip + .045 * cheek) - .058 * hip], i * 3);
  }
  garment.geometry.morphAttributes.position = [new Float32BufferAttribute(seated, 3)];
  garment.updateMorphTargets();
  garment.morphTargetDictionary = { seated: 0 };
}

const scene = new THREE.Scene();
scene.add(head, body);
const buffer = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }));
const output = new URL('../public/outfits/', import.meta.url);
const entry = {
  id: 'official-lemon-raincoat',
  name: '柠檬雨衣',
  version: 1,
  rigVersion: 1,
  thumbnail: true,
  sha256: createHash('sha256').update(buffer).digest('hex'),
  bytes: buffer.length,
};
const index = new URL('index.json', output);
const catalog = await readFile(index, 'utf8').then(JSON.parse).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return { schemaVersion: 1, outfits: [] };
});
catalog.outfits = [...catalog.outfits.filter(({ id }) => id !== entry.id), entry];
await writeFile(new URL(`${entry.id}-${entry.version}.glb`, output), buffer);
await writeFile(index, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`${entry.id} ${entry.bytes} bytes ${entry.sha256}`);
