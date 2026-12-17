import { THREE, ink, white, tau, mesh, shell } from './winter-outfit.mjs';
import { mergeGeometries } from '../vendor/kurocat/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';

const { cos, sin, PI } = Math;

// Bake each accessory into anchor space before computing the seated morph.
// Keep a single indexed draw per piece so folds, seams and gems deform together.
export function bake(parts) {
  parts.updateMatrixWorld();
  const surfaces = [];
  parts.traverse((part) => {
    if (!part.isMesh) return;
    const geo = part.geometry.applyMatrix4(part.matrixWorld);
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    // Preserve vertex colours on pieces with more than one fabric.
    if (!geo.attributes.color) {
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) part.material.color.toArray(colors, 3 * i);
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    if (part.matrixWorld.determinant() < 0) geo.index.array.reverse();
    surfaces.push(geo);
  });
  return mesh(mergeGeometries(surfaces), white);
}

export function dot(parent, x, y, z, r, color, height = r) {
  parent.add(mesh(new THREE.SphereGeometry(1, 12, 8).scale(r, height, r * .6).translate(x, y, z), color));
}

// Vary pen pressure along the mesh itself so the line survives rotation and
// seated deformation. Use a lighter upstroke and lift the pen on open folds.
export function stroke(path, radius, closed = false, color = ink) {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), closed);
  const steps = Math.max(16, 2 * path.length);
  const segments = 8;
  const tube = new THREE.TubeGeometry(curve, steps, radius, segments, closed);
  const vertices = tube.attributes.position;
  const point = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const center = curve.getPointAt(t);
    const pressure = closed
      ? 1 - .23 * curve.getTangentAt(t).y + .09 * sin(3 * tau * t)
      : (.1 + .9 * sin(PI * t) ** .55) * (1.25 - .65 * t);
    for (let j = 0; j <= segments; j++) {
      const k = i * (segments + 1) + j;
      point.fromBufferAttribute(vertices, k).sub(center).multiplyScalar(pressure).add(center);
      vertices.setXYZ(k, point.x, point.y, point.z);
    }
  }
  return mesh(tube, color);
}

export function puff(parent, points, center, depth, color, line = .016) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), true);
  const rim = curve.getPoints(points.length * 4).slice(0, -1);
  const [cx, cy, cz] = center;
  const cloth = shell(12, rim.length, (u, a) => {
    const p = rim[Math.round(a * rim.length / tau)];
    return [cx + (p.x - cx) * sin(PI * u), cy + (p.y - cy) * sin(PI * u), cz + depth * cos(PI * u)];
  });
  parent.add(mesh(cloth, color), stroke(rim.map(({ x, y }) => [x, y, cz]), line, true));
}

// Pose meshes share the swatch's identity transform. Legacy clients remove
// the entire swatch, so their animated arms never get a second pair of paws.
export function dressSleeves(standing, empty) {
  const swatch = mesh(new THREE.BoxGeometry(.01, .01, .01), white);
  swatch.name = 'sleeves';
  for (const [name, parts] of [['standingPaws', standing], ['emptyPaws', empty]]) {
    const pose = bake(parts);
    pose.name = name;
    swatch.add(pose);
  }
  return swatch;
}

// A fully rounded sleeve or mitten between two model-space endpoints.
export function mitten(parent, start, end, radius, color = white, line = .016) {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const center = a.clone().lerp(b, .5);
  const length = a.distanceTo(b);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  for (const [r, fill] of [[radius + line, ink], [radius, color]]) {
    const surface = new THREE.CapsuleGeometry(r, length, 6, 20).applyQuaternion(q).translate(...center);
    if (fill === ink) surface.index.array.reverse();
    parent.add(mesh(surface, fill));
  }
}
