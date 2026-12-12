import { THREE, ink, white, tau, mesh, shell, outlined, piping, save } from './winter-outfit.mjs';

const head = new THREE.Group();
const body = new THREE.Group();
const { sin, cos, PI } = Math;
const frost = '#dce1f5';
const scallop = (a, count) => Math.sqrt(.5 + .5 * cos(count * a));

// Inflate along the underlying smooth surface, so the ink stays outside the
// valleys between adjacent tufts even when the camera looks along the brim.
function fleece(rows, sides, point, reverse = false) {
  const cloth = shell(rows, sides, (u, a) => point(u, a, true), reverse);
  const smooth = shell(rows, sides, (u, a) => point(u, a, false), reverse);
  cloth.setAttribute('normal', smooth.attributes.normal);
  return cloth;
}
function seam(sides, point) {
  return piping(Array.from({ length: sides }, (_, i) => point(i * tau / sides)), .016);
}
const hat = new THREE.Group();
hat.position.set(-.286, .74, .093);
hat.rotation.set(.126, -.108, .314);
head.add(hat);

// Each section of the cap has its own tilt, from the open cuff down to the pom.
const sections = [
  // centre X/Y/Z, width, depth, tilt
  [0, -.056, 0, .537, .415, 0],
  [0, .067, 0, .535, .419, .015],
  [-.041, .182, .008, .49, .377, .19],
  [-.125, .275, .02, .398, .309, .57],
  [-.267, .314, .04, .293, .243, 1.18],
  [-.411, .284, .082, .208, .187, 1.79],
  [-.551, .153, .19, .131, .127, 2.46],
  [-.648, -.047, .363, .049, .061, 2.82],
];
const curves = sections[0].map((_, i) =>
  new THREE.SplineCurve(sections.map((row, j) => new THREE.Vector2(j, row[i]))));
const crown = shell(40, 56, (u, a) => {
  const [x, y, z, width, depth, tilt] = curves.map((curve) => curve.getPoint(u).y);
  return [x + width * cos(tilt) * sin(a), y + width * sin(tilt) * sin(a), z + depth * cos(a)];
});
hat.add(outlined(crown, white, .033));

// The lobes share a continuous surface, avoiding outlines between the individual tufts.
function brim(u, a, fluffy = true) {
  const r = .104 + .043 * (fluffy ? scallop(a, 16) : 0);
  const b = u * tau;
  return [(.512 + r * cos(b)) * sin(a), .016 + r * sin(b), (.455 + r * cos(b)) * cos(a)];
}
const cuff = fleece(24, 160, brim);
hat.add(seam(160, (a) => brim(.245, a)), seam(160, (a) => brim(.785, a)));
hat.add(outlined(cuff, (face) => Math.floor(face / 320) >= 15 && Math.floor(face / 320) <= 21 ? frost : white, .017));
const pom = fleece(26, 72, (u, a, fluffy) => {
  const t = PI * u;
  const r = sin(t) * (.14 + .03 * (fluffy ? scallop(a, 8) * sin(t) : 0));
  return [r * cos(a), r * sin(a), .155 * cos(t)];
}, true);
const ball = outlined(pom, (_, { y }) => y < -.057 ? frost : white, .029);
ball.position.set(-.696, -.13, .415);
hat.add(ball);

// Two separate flounces. Both rise at the shoulders and wrap around the back.
function flounce(profile, count, rise, upper) {
  const curve = new THREE.SplineCurve(profile.map((v) => new THREE.Vector2(...v)));
  const sides = count * 8;
  function edge(u, a, fluffy = true) {
    const p = curve.getPoint(u);
    const wave = fluffy ? scallop(a, count) : 0;
    const radius = p.x + wave * .017 + (upper ? .048 * sin(a) ** 2 * sin(PI * u) ** 3 : 0);
    return [radius * sin(a), p.y - .02 + rise * sin(a) ** 2 - .043 * wave * cos(PI * u),
      radius * .848 * cos(a)];
  }
  const cloth = fleece(24, sides, edge);
  body.add(outlined(cloth, (face) => face < sides * 18 ? frost : white, upper ? .017 : .021));
  if (upper) body.add(seam(sides, (a) => edge(.193, a)), seam(sides, (a) => edge(.79, a)));
}
flounce([[.63, .68], [.767, .639], [.819, .69], [.803, .769], [.75, .863], [.665, .898]], 22, .183, false);
flounce([[.688, .835], [.827, .809], [.884, .849], [.884, .918], [.826, .954], [.675, .922]], 22, .084, true);

// Clip the woven checks to each convex ribbon piece. Adjacent cells share a
// crisp edge even at thumbnail size, without external textures or custom shaders.
function clip(points, axis, limit, sign) {
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const start = (a[axis] - limit) * sign, end = (b[axis] - limit) * sign;
    if (start >= 0) result.push(a);
    if (start * end < 0) result.push(a.clone().lerp(b, start / (start - end)));
  }
  return result;
}

// Curve the ribbon around the chest, keeping the checks aligned on the side view.
function curved(geometry) {
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - .5 * p.getX(i) ** 2);
  return geometry;
}

function gingham(shape, side, depth) {
  const points = shape.getPoints(12);
  const outline = new THREE.ExtrudeGeometry(shape, {
    depth: .032, bevelThickness: .011, bevelSize: .012, bevelSegments: 3, curveSegments: 12,
  }).scale(side, 1, 1).translate(0, .891, depth - .032);
  const backing = mesh(curved(outline), ink);
  backing.material.side = THREE.DoubleSide;
  body.add(backing);
  const positions = [], colors = [];
  const step = .071;
  const threads = [white, '#e3dfe0', '#c1babc'].map((c) => new THREE.Color(c));
  for (let i = -1; i <= 5; i++) {
    const left = step * i;
    const strip = clip(clip(points, 'x', left, 1), 'x', left + step, -1);
    for (let j = -5; j < 3; j++) {
      const bottom = step * j;
      const cell = clip(clip(strip, 'y', bottom, 1), 'y', bottom + step, -1);
      const tone = threads[(i & 1) + (j & 1)];
      for (let k = 1; k < cell.length - 1; k++) {
        for (const p of [cell[0], cell[k], cell[k + 1]]) {
          positions.push(side * p.x, .891 + p.y, depth + .012);
          colors.push(...tone.toArray());
        }
      }
    }
  }
  const surface = new THREE.BufferGeometry();
  surface.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  surface.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const fabric = mesh(curved(surface), 'white');
  fabric.material.side = THREE.DoubleSide;
  body.add(fabric);
  const border = piping(points.slice(0, -1).map((p) => [side * p.x, .891 + p.y, depth + .013]), .014);
  curved(border.geometry);
  body.add(border);
}

const loop = new THREE.Shape();
loop.moveTo(.016, 0);
loop.bezierCurveTo(.165, .194, .333, .183, .332, -.004);
loop.bezierCurveTo(.331, -.188, .172, -.189, .016, 0);
const tail = new THREE.Shape();
tail.moveTo(.004, -.02);
tail.lineTo(.121, -.045);
tail.quadraticCurveTo(.292, -.176, .257, -.222);
tail.quadraticCurveTo(.206, -.292, .116, -.304);
tail.quadraticCurveTo(.052, -.307, .004, -.02);
for (const side of [-1, 1]) {
  gingham(tail, side, .78);
  gingham(loop, side, .827);
}
const knot = new THREE.Shape();
knot.absarc(0, 0, .061, 0, tau);
gingham(knot, 1, .874);
await save('christmas-white-santa', head, body);
