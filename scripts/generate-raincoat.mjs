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
const { ParametricGeometry } = await import(pathToFileURL(resolve(three, 'examples/jsm/geometries/ParametricGeometry.js')).href);
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const { Group, Mesh, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Vector3 } = THREE;
const palette = {
  rain: '#f6efb6',
  trim: '#fff7ce',
  ink: '#48312b',
  purple: '#a68abd',
  purpleShadow: '#65506f',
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
  // Carry the sides down over the shoulders.
  const drape = .42 * THREE.MathUtils.smoothstep(theta, lipAngle(phi), 1.63)
    * Math.sin(theta) * Math.max(0, -sinPhi);
  const chin = THREE.MathUtils.smoothstep(theta, lipAngle(phi), 1.32);
  const faceBrim = .398 * Math.max(0, -sinPhi) ** 1.1
    * (1 - THREE.MathUtils.smoothstep(theta, lipAngle(phi), 1.62));
  return [1.075 * Math.sin(theta) * Math.cos(phi), .155 + height * Math.sin(theta) * sinPhi - drape,
    .735 * Math.cos(theta) - .025 + faceBrim * (1 + .48 * chin)];
};
const hoodSteps = 88;
const hood = shell(36, hoodSteps, (u, phi) => hoodPoint(THREE.MathUtils.lerp(lipAngle(phi), Math.PI, u), phi));
// The last ring collapses to a pole. Give the outline a single normal there.
const hoodNormals = hood.getAttribute('normal');
for (let i = hoodNormals.count - hoodSteps - 1; i < hoodNormals.count; i++) hoodNormals.setXYZ(i, 0, 0, -1);
head.add(mesh(hood, palette.rain), outline(hood, .029));
const lip = Array.from({ length: 64 }, (_, i) => {
  const phi = i / 64 * Math.PI * 2;
  return hoodPoint(lipAngle(phi), phi);
});
head.add(piping(lip, .041, palette.ink, true), piping(lip.map(([x, y, z]) => [x, y, z + .018]), .026, palette.trim, true));

// The comic's short plastic peak follows the upper hood seam and tapers into its sides.
const visorSpan = Math.PI / 2 - .62;
function visorPoint(u, across) {
  const phi = Math.PI / 2 + visorSpan * across;
  const [x, y, z] = hoodPoint(lipAngle(phi), phi);
  const width = Math.cos(across * Math.PI / 2);
  return [x, y - .24 * width ** 1.6 * u ** 1.2, z + (.016 + .39 * width) * u];
}
const visor = new Mesh(
  new ParametricGeometry((u, v, target) => target.set(...visorPoint(u, 2 * v - 1)), 8, 48),
  new MeshBasicMaterial({ color: '#c1e8f2', transparent: true, opacity: .30, side: THREE.DoubleSide }),
);
visor.name = 'visor';
head.add(visor);
const visorEdge = Array.from({ length: 33 }, (_, i) => visorPoint(1, i / 16 - 1));
head.add(piping(visorEdge, .013, '#6f939f'));
const glint = Array.from({ length: 9 }, (_, i) => {
  const [x, y, z] = visorPoint(.78, -.68 + .36 * i / 8);
  return [x, y + .013, z];
});
head.add(piping(glint, .012, '#e9faff'));

for (const side of [-1, 1]) {
  const stem = [[side * .31, .98, .085], [side * .34, 1.13, .09], [side * .385, 1.28, .105]];
  const stalk = piping(stem, .065, palette.rain);
  head.add(stalk, outline(stalk.geometry, .023));
  const tip = new THREE.SphereGeometry(1, 28, 18).scale(.108, .112, .093)
    .translate(side * .385, 1.29, .127);
  head.add(mesh(tip, palette.rain), outline(tip, .024));
  const dot = new THREE.SphereGeometry(.019, 16, 10).scale(1, 1, .45)
    .translate(side * .39, 1.301, .219);
  head.add(mesh(dot, palette.ink));
}

const body = new Group();
body.name = 'body';
// The torso and decorations share a seated morph, including the wider seated hips.
const profile = new THREE.CatmullRomCurve3([
  new Vector3(.695, .202, .474), new Vector3(.752, .277, .524), new Vector3(.741, .395, .535),
  new Vector3(.711, .55, .515), new Vector3(.755, .70, .55), new Vector3(.806, .82, .554),
]);
const jacket = shell(32, 80, (u, phi) => {
  const p = profile.getPoint(u);
  // Tuck the shoulders inside the hood while keeping the neckline below the chin.
  const side = Math.sin(phi);
  const shoulder = THREE.MathUtils.smoothstep(u, .62, 1) * side ** 2;
  return [(p.x + .105 * shoulder) * side, p.y + .25 * shoulder, (p.z + .075 * shoulder) * Math.cos(phi)];
}, true);
body.add(mesh(jacket, palette.rain), outline(jacket, .025));
const seamPoints = Array.from({ length: 64 }, (_, i) => {
  const angle = Math.PI * 2 * i / 64;
  return [.699 * Math.sin(angle), .207, .481 * Math.cos(angle)];
});
body.add(piping(seamPoints, .022, palette.ink, true));

// A spiral shell on the back is the towel pocket in the comic.
const shellX = .05, shellY = .675, shellZ = -.535;
const shellRadiusX = .416, shellRadiusY = .365, shellDepth = .236;
const backpack = new THREE.SphereGeometry(1, 36, 28).scale(shellRadiusX, shellRadiusY, shellDepth)
  .translate(shellX, shellY, shellZ);
body.add(mesh(backpack, palette.purple), outline(backpack, .028));
const spiral = Array.from({ length: 48 }, (_, i) => {
  const u = i / 47;
  const angle = 1.1 + u * Math.PI * 2.17;
  const radius = .075 + .72 * u;
  return [shellX + shellRadiusX * radius * Math.cos(angle),
    shellY + shellRadiusY * radius * Math.sin(angle), shellZ - shellDepth * Math.sqrt(1 - radius ** 2) - .013];
});
body.add(piping(spiral, .026, palette.purpleShadow));

for (const side of [-1, 1]) {
  const shape = new THREE.Shape();
  shape.moveTo(-.103, .064);
  shape.lineTo(.103, .064);
  shape.lineTo(.091, -.02);
  shape.quadraticCurveTo(.07, -.084, 0, -.089);
  shape.quadraticCurveTo(-.07, -.084, -.091, -.02);
  shape.closePath();
  const pocket = new THREE.ShapeGeometry(shape);
  const addPanel = (geometry, color) => {
    const panel = mesh(geometry, color);
    panel.position.set(side * .405, .363, .465);
    panel.rotation.set(-.17, side * .54, side * .18);
    body.add(panel);
  };
  addPanel(pocket, palette.ink);
  addPanel(pocket.clone().scale(.82, .8, 1).translate(0, 0, .009), palette.purple);
  addPanel(new THREE.TubeGeometry(new THREE.LineCurve3(new Vector3(-.068, .023, .014), new Vector3(.068, .023, .014)),
    1, .010, 8), palette.purpleShadow);
  addPanel(new THREE.CircleGeometry(.016, 16).translate(0, -.028, .015), palette.ink);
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
// The renderer applies this cloth material to the live paw curves to form closed sleeves.
const sleeves = mesh(new THREE.BoxGeometry(.01, .01, .01), palette.rain);
sleeves.name = 'sleeves';
body.add(sleeves);

const scene = new THREE.Scene();
scene.add(head, body);
const buffer = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }));
const output = new URL('../public/outfits/', import.meta.url);
const marketFile = new URL('../market.json', import.meta.url);
const market = JSON.parse(await readFile(marketFile, 'utf8'));
const entry = market.official.find(({ id }) => id === 'official-snail-raincoat');
if (!entry) throw new Error('Add the snail raincoat metadata to market.json before exporting');
Object.assign(entry, { version: 3, sha256: createHash('sha256').update(buffer).digest('hex'), bytes: buffer.length });
await writeFile(new URL(`${entry.id}-${entry.version}.glb`, output), buffer);
await writeFile(marketFile, `${JSON.stringify(market, null, 2)}\n`);
console.log(`${entry.id} ${entry.bytes} bytes ${entry.sha256}`);
