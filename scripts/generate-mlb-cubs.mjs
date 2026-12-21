// Chiikawa × MLB Tokyo Series 2025, Cubs acrylic stand (4970381714949).
import { THREE, ink, white, tau, mesh, shell, outlined, piping, save } from './winter-outfit.mjs';
import { bake, mitten } from './outfit-ink.mjs';

const { sin, cos, PI, sqrt } = Math;
const { smoothstep } = THREE.MathUtils;
const navy = '#10468b';
const red = '#da1439';
const stripe = '#3384c7';
const head = new THREE.Group();
const body = new THREE.Group();
head.userData.hachiwareExpression = 'surprise';

// Drape the lettering over each curved panel, keeping the unlit colours
// separate even at the folded edge of the crown.
function patch(parent, geometry, color, project) {
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...project(p.getX(i), p.getY(i)));
  parent.add(mesh(geometry, color));
}

function letterC(inner, outer, gap) {
  return new THREE.RingGeometry(inner, outer, 64, 4, gap, tau - 2 * gap);
}

// A shallow dome between the ears and a curved bill projecting over the fringe.
const cap = new THREE.Group();
function crown(t, a) {
  return [.314 * cos(t) * sin(a), (t < 0 ? .114 : .31) * sin(t), .334 * cos(t) * cos(a)];
}
cap.add(outlined(shell(36, 72, (u, a) => crown((u - .5) * PI, a)), navy, .031));
// Reinforce the silhouette against the ears where they occlude the back faces.
cap.add(piping(Array.from({ length: 64 }, (_, i) => {
  const t = i * tau / 64;
  return [.308 * cos(t), (sin(t) < 0 ? .111 : .304) * sin(t), .072];
}), .022));
cap.add(piping(Array.from({ length: 64 }, (_, i) =>
  [.314 * sin(tau * i / 64), 0, .334 * cos(tau * i / 64)]), .019));
cap.add(outlined(shell(18, 72, (u, a) => {
  const r = sin(PI * u);
  const x = .313 * r * sin(a);
  const z = .36 + .211 * r * cos(a);
  return [x, -.019 * cos(PI * u) - .74 * x * x - .18 * (z - .31) - .014, z];
}), navy, .025));
for (const [shape, color, lift] of [[letterC(.051, .106, .46), white, .003], [letterC(.059, .098, .55), red, .006]]) {
  patch(cap, shape, color, (x, y) => {
    y += .157;
    return [x, y, .334 * sqrt(1 - (x / .314) ** 2 - (y / .31) ** 2) + lift];
  });
}
cap.scale.set(.938, .884, 1);
cap.rotation.set(.085, .108, -.058);
cap.position.set(.01, .731, .192);
head.add(bake(cap));

// Both the stripes and the white panels share the same rings. Narrow the
// angular spacing towards the shoulders so the lines stay nearly vertical.
function radius(y) {
  return sqrt(Math.max(0, 1 - ((y - .8) / .702) ** 2));
}
function uniform(y, a) {
  const r = radius(y);
  const shoulder = smoothstep(y, .64, .88);
  return [(.765 * r + .041 * shoulder) * sin(a), y, (.581 * r + .024 * shoulder) * cos(a)];
}
function neckline(a) {
  const notch = Math.max(0, 1 - Math.abs(sin(a)) * 6) ** 2 * Math.max(cos(a), 0);
  return .673 + .142 * sin(a) ** 2 - .062 * notch + .065 * Math.max(-cos(a), 0);
}

const stripes = 26;
// One stripe spans the third interval of each repeating panel.
const phases = [0, .21, .43, .57, .79];
const sides = stripes * phases.length;
const suit = shell(36, sides, (u, angle) => {
  const index = Math.round(angle * sides / tau);
  const phase = phases[index % phases.length];
  const a = (Math.floor(index / phases.length) + phase) * tau / stripes;
  const y = .098 + (neckline(a) - .098) * (1 - cos(u * PI / 2));
  const adjusted = a + .14 * (1 - smoothstep(y, .13, .61)) * sin(2 * a);
  return uniform(y, adjusted);
});
const jersey = outlined(suit, (triangle) => Math.floor(triangle / 2) % phases.length === 2 ? stripe : white, .033);
const rim = Array.from({ length: sides }, (_, i) => {
  const a = i * tau / sides;
  return uniform(neckline(a), a);
});
// Close the ink hull into the opening at the shoulder.
const outline = jersey.children[0].geometry.attributes.position;
for (let i = outline.count - sides; i < outline.count; i++) outline.copyAt(i, suit.attributes.position, i);
// Include the rim in the suit's mesh so it uses the same neck weights.
const fabric = new THREE.Group();
fabric.add(jersey, piping(rim, .019));

// Segmented belt, with the same rounded line ends as the illustration.
for (let i = 0; i < 12; i++) {
  const a = (i + .5) * tau / 12;
  const points = [-.114, 0, .114].map((offset) => uniform(.349, a + offset));
  fabric.add(piping(points, .022, false));
  for (const p of [points[0], points[2]]) fabric.add(mesh(new THREE.SphereGeometry(.022, 12, 8).translate(...p), ink));
}

// The circular chest patch sits on the pet's left. Project each layer
// onto the same ellipse as the pinstripes to follow the seated morph.
function embroidery(shape, color, lift) {
  patch(fabric, shape, color, (x, y) => {
    x += .274;
    y += .505;
    return [x, y, .581 * sqrt(radius(y) ** 2 - (x / .765) ** 2) + lift];
  });
}
embroidery(new THREE.RingGeometry(0, .135, 64, 10), navy, .004);
embroidery(new THREE.RingGeometry(0, .104, 64, 8), white, .007);
embroidery(letterC(.047, .087, .58), red, .01);
for (const [offset, rows] of [
  [-4, ['101', '101', '101', '101', '111']],
  [0, ['110', '101', '110', '101', '110']],
  [4, ['111', '100', '111', '001', '111']],
]) {
  rows.forEach((row, j) => [...row].forEach((pixel, i) => {
    if (pixel === '1') embroidery(new THREE.PlaneGeometry(.012, .010)
      .translate(.024 + .011 * (offset + i - 1), .009 * (2 - j), 0), red, .012);
  }));
}
body.add(bake(fabric));

// Short striped sleeves with a raised paw on the viewer's left. The live
// paws take over on the keyboard and the blue shoes follow the feet.
const arms = new THREE.Group();
for (const side of [-1, 1]) {
  const start = new THREE.Vector3(.63 * side, .68, .215);
  const end = side < 0 ? new THREE.Vector3(-.857, .781, .235) : new THREE.Vector3(.736, .718, .442);
  const axis = end.clone().sub(start);
  const length = axis.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  const sleeve = shell(18, 32, (u, a) => {
    const r = .114 - .029 * u;
    return [r * sin(a), u * length, r * cos(a)];
  }).applyQuaternion(q).translate(...start);
  arms.add(outlined(sleeve, (triangle) => [7, 8, 14].includes(Math.floor(triangle / 64)) ? stripe : white, .027));
  const cuff = Array.from({ length: 24 }, (_, i) => {
    const a = tau * i / 24;
    return new THREE.Vector3(.085 * sin(a), 0, .085 * cos(a)).applyQuaternion(q).add(end).toArray();
  });
  arms.add(piping(cuff, .015));
  const tip = end.clone().add(new THREE.Vector3(side < 0 ? -.042 : -.024, .047, .043));
  mitten(arms, end.toArray(), tip.toArray(), .078, white, .03);
}
const pose = bake(arms);
pose.name = 'emptyPaws';
for (const [name, color] of [['sleeves', white], ['boots', navy]]) {
  const swatch = mesh(new THREE.BoxGeometry(.01, .01, .01), color);
  swatch.name = name;
  if (name === 'sleeves') swatch.add(pose);
  body.add(swatch);
}
await save('mlb-cubs', head, body);
