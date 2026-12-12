import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

const kurocat = process.argv[2] ?? fileURLToPath(new URL('../vendor/kurocat', import.meta.url));
const three = resolve(kurocat, 'node_modules/three');
const THREE = await import(pathToFileURL(resolve(three, 'build/three.module.js')).href);
const { GLTFExporter } = await import(pathToFileURL(resolve(three, 'examples/jsm/exporters/GLTFExporter.js')).href);
const { BackSide, FrontSide, Scene } = THREE;

const output = fileURLToPath(new URL('../public/outfits/', import.meta.url));
const version = Number(process.argv[3] ?? 2);
assert.ok(Number.isInteger(version) && version > 0, 'Invalid Christmas outfit version');

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const red = '#d73a47';
const cream = '#fff2dd';
const ink = new THREE.MeshBasicMaterial({ color: '#412521', side: THREE.BackSide });

function outlined(geometry, color, line = .023) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  const hull = geometry.clone();
  const positions = hull.getAttribute('position');
  const normals = hull.getAttribute('normal');
  for (let i = 0; i < positions.count; i++) {
    positions.setXYZ(i, positions.getX(i) + normals.getX(i) * line,
      positions.getY(i) + normals.getY(i) * line, positions.getZ(i) + normals.getZ(i) * line);
  }
  mesh.add(new THREE.Mesh(hull, ink));
  return mesh;
}

function lathe(profile, segments = 48) {
  const curve = new THREE.SplineCurve(profile.map(([radius, height]) => new THREE.Vector2(radius, height)));
  return new THREE.LatheGeometry(curve.getPoints(32), segments);
}

function christmasHat() {
  const head = new THREE.Group();
  head.name = 'head';
  const hat = new THREE.Group();
  head.add(hat);
  // Sit slightly off center on the crown, with a low brim between the ears.
  hat.position.set(-.22, .65, .07);
  hat.rotation.set(.11, -.19, .13);

  const brim = outlined(lathe([
    [0, -.07], [.23, -.08], [.35, -.08], [.405, -.041],
    [.412, .02], [.389, .07], [.32, .092], [0, .079],
  ]).scale(1, 1, .94), cream);
  hat.add(brim);

  const crown = lathe([
    [0, .017], [.333, .038], [.36, .105], [.324, .21], [.262, .33],
    [.193, .405], [.12, .445], [.064, .451], [0, .43],
  ]).scale(1, 1, .94);
  const vertices = crown.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const bend = Math.pow(THREE.MathUtils.clamp(vertices.getY(i) / .45, 0, 1), 2);
    vertices.setXYZ(i, vertices.getX(i) - .34 * bend, vertices.getY(i), vertices.getZ(i) + .10 * bend);
  }
  crown.computeVertexNormals();
  hat.add(outlined(crown, red));

  const snowball = outlined(new THREE.SphereGeometry(.105, 24, 16).scale(1.08, .97, 1), cream, .019);
  snowball.position.set(-.38, .409, .116);
  hat.add(snowball);

  const holly = new THREE.Group();
  holly.position.set(.155, .026, .345);
  holly.rotation.y = .43;
  hat.add(holly);
  const leaf = new THREE.Shape();
  leaf.moveTo(0, 0);
  leaf.quadraticCurveTo(-.047, .036, -.043, .086);
  leaf.quadraticCurveTo(-.005, .079, 0, .151);
  leaf.quadraticCurveTo(.017, .10, .052, .105);
  leaf.quadraticCurveTo(.067, .039, 0, 0);
  const leafGeometry = new THREE.ExtrudeGeometry(leaf, {
    steps: 1, depth: .012, bevelEnabled: true, bevelSegments: 2, bevelSize: .009, bevelThickness: .009,
  });
  for (const angle of [-.47, .87]) {
    const sprig = outlined(leafGeometry, '#388357', .012);
    sprig.rotation.z = angle;
    holly.add(sprig);
  }
  const berryGeometry = new THREE.SphereGeometry(.035, 16, 12);
  for (const [x, y, z] of [[-.031, .008, .020], [.035, .011, .021], [.003, .050, .038]]) {
    const berry = outlined(berryGeometry, '#ed4c54', .009);
    berry.position.set(x, y, z);
    holly.add(berry);
  }
  return head;
}

function christmasScarf() {
  const body = new THREE.Group();
  body.name = 'body';
  const trim = new THREE.MeshBasicMaterial({ color: cream });

  // A padded loop that dips under the chin and rises over the shoulders.
  const depthScale = .754;
  const wrap = lathe([
    [.63, .75], [.745, .696], [.852, .709], [.923, .78], [.955, .862],
    [.922, .917], [.85, .919], [.69, .88], [.63, .75],
  ]).scale(1, 1, depthScale);
  const rise = (x) => .13 * x ** 2;
  const p = wrap.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    p.setY(i, p.getY(i) + rise(p.getX(i)));
  }
  wrap.computeVertexNormals();
  body.add(outlined(wrap, red));

  // Follow the folds where the cheeks and paws overlap the outline.
  const seam = new THREE.MeshBasicMaterial({ color: ink.color });
  for (const [radius, height, width] of [[.929, .917, .017], [.856, .709, .013]]) {
    const edge = Array.from({ length: 64 }, (_, i) => {
      const angle = i * Math.PI / 32;
      const x = radius * Math.sin(angle);
      return new THREE.Vector3(x, height + rise(x), radius * depthScale * Math.cos(angle));
    });
    const path = new THREE.CatmullRomCurve3(edge, true);
    body.add(new THREE.Mesh(new THREE.TubeGeometry(path, 80, width, 8, true), seam));
  }

  // Two soft ends fan out from a knot opposite the tilted hat.
  for (const [length, angle, depth] of [[.30, .55, .61], [.414, -.27, .685]]) {
    const tail = lathe([
      [0, -length], [.081, -length + .016], [.098, -length + .06],
      [.088, -length * .52], [.08, -.04], [0, 0],
    ], 24).scale(1, 1, .62);
    const band = new THREE.CylinderGeometry(.101, .103, .045, 24)
      .scale(1, 1, .625).translate(0, -length + .087, 0);
    for (const part of [tail, band]) {
      part.rotateX(.53).rotateZ(angle).translate(.385, .819, depth);
    }
    body.add(outlined(tail, red, .018), new THREE.Mesh(band, trim));
  }
  const knot = new THREE.SphereGeometry(1, 28, 16).scale(.134, .12, .099).translate(.385, .822, .71);
  body.add(outlined(knot, '#ed4c54', .019));

  const heart = new THREE.Shape();
  heart.moveTo(0, -.059);
  heart.bezierCurveTo(-.13, .014, -.045, .095, 0, .037);
  heart.bezierCurveTo(.045, .095, .13, .014, 0, -.059);
  const patch = new THREE.ShapeGeometry(heart).rotateZ(-.15).rotateY(.24).translate(.395, .822, .813);
  body.add(new THREE.Mesh(patch, trim));

  // Match the wider cheeks and higher head pivot in the seated pose.
  body.traverse((part) => {
    if (!part.isMesh) return;
    const positions = part.geometry.getAttribute('position');
    const seated = positions.clone();
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      seated.setXYZ(i, positions.getX(i) * 1.045, y + .055, positions.getZ(i) * 1.045);
    }
    part.geometry.morphAttributes.position = [seated];
    part.updateMorphTargets();
    part.morphTargetDictionary = { seated: 0 };
  });
  return body;
}

const scene = new Scene();
scene.add(christmasHat(), christmasScarf());
scene.traverse((mesh) => {
  if (!mesh.isMesh || mesh.material.side !== BackSide) return;
  // glTF only exports front and double-sided surfaces. Reverse the hull triangles to preserve the built-in outline.
  mesh.geometry = mesh.geometry.clone();
  const indices = mesh.geometry.index?.array.slice()
    ?? Array.from({ length: mesh.geometry.attributes.position.count }, (_, index) => index);
  for (let i = 0; i < indices.length; i += 3) {
    const second = indices[i + 1];
    indices[i + 1] = indices[i + 2];
    indices[i + 2] = second;
  }
  mesh.geometry.setIndex(Array.from(indices));
  mesh.material = mesh.material.clone();
  mesh.material.side = FrontSide;
});
const bytes = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }));
const marketFile = new URL('../market.json', import.meta.url);
const market = JSON.parse(await readFile(marketFile, 'utf8'));
const entry = market.official.find(({ id }) => id === 'christmas');
assert.ok(entry, 'Add the Christmas outfit metadata to market.json before exporting');
Object.assign(entry, { version, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length });
await writeFile(join(output, `${entry.id}-${version}.glb`), bytes);
await writeFile(marketFile, `${JSON.stringify(market, null, 2)}\n`);
console.log(`${entry.id} ${entry.bytes} bytes ${entry.sha256}`);
