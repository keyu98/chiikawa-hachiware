import { THREE, white, ink, tau, mesh, shell, outlined, piping, save } from './winter-outfit.mjs';

const head = new THREE.Group();
const body = new THREE.Group();
const red = '#f44851', green = '#95c74d', black = '#39231e';
const { sin, cos, PI } = Math;
const { smoothstep, lerp } = THREE.MathUtils;

// Sweep an oval opening into a round crown. The lower edge dips at the
// chin and tucks under the scarf, while the sides clear the animated cheeks.
function hoodPoint(u, angle) {
  const s = sin(angle);
  const theta = lerp(.85, PI, u);
  const radius = sin(theta);
  const rim = 1 - smoothstep(u, 0, .31);
  const tuck = smoothstep(-s, .54, .87) * (1 - rim);
  const x = (1.018 + .059 * s ** 2 - .037 * rim - .14 * tuck) * radius * cos(angle);
  const lip = .062 * Math.max(-s, 0) - .18 * Math.max(s, 0) ** 2 - .05 * cos(angle) ** 2;
  const z = .79 * cos(theta) + .025 + rim * lip;
  const ear = Math.hypot((Math.abs(x) - .578) / .265, (z - .06) / .382);
  const lift = .27 * Math.max(0, 1 - ear ** 1.7) ** 1.45 * Math.max(0, s);
  const height = s > 0 ? .876 - .104 * rim : .746 + .048 * rim;
  return [x, .142 + height * radius * s + lift, z];
}
const hood = outlined(shell(52, 112, hoodPoint, true), white, .042);
hood.material.side = THREE.DoubleSide;
head.add(hood);
head.add(piping(Array.from({ length: 72 }, (_, i) => hoodPoint(0, tau * i / 72)), .022));

// A gently domed felt crown and broad rolled brim lean toward the tassels.
const hat = new THREE.Group();
hat.position.set(-.105, 1.021, .146);
hat.rotation.set(.09, -.07, .215);
hat.scale.set(1.03, .92, 1.03);
head.add(hat);
function felt(profile) {
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  return mesh(new THREE.LatheGeometry(curve.getPoints(30), 52).scale(1, 1, .91), black);
}
hat.add(felt([[0, -.047], [.33, -.054], [.396, -.028], [.401, .023], [.36, .068], [0, .071]]));
hat.add(felt([[0, .01], [.241, .021], [.268, .08], [.266, .265], [.24, .346], [.16, .384], [0, .391]]));
hat.add(mesh(new THREE.CylinderGeometry(.272, .271, .101, 52, 1, true)
  .scale(1, 1, .91).translate(0, .139, 0), red));

// The padded suit broadens at the belly and tucks inside the scarf at the neck.
const profile = new THREE.CatmullRomCurve3([
  [0, .117, 0], [.36, .16, .269], [.59, .274, .42], [.724, .47, .514],
  [.744, .653, .542], [.715, .795, .532], [.62, .866, .461],
].map((v) => new THREE.Vector3(...v)));
body.add(outlined(shell(30, 64, (u, a) => {
  const p = profile.getPoint(u);
  return [p.x * sin(a), p.y, p.z * cos(a)];
}), white, .032));
for (const [y, z] of [[.473, .52], [.305, .448]]) {
  body.add(mesh(new THREE.SphereGeometry(.074, 24, 16).scale(1, .96, .48)
    .rotateX(y < .4 ? .44 : .1).translate(0, y, z), ink));
}
for (const name of ['sleeves', 'boots']) {
  const swatch = mesh(new THREE.BoxGeometry(.01, .01, .01).translate(0, .5, 0), black);
  swatch.name = name;
  body.add(swatch);
}

const wrap = new THREE.SplineCurve([
  [.61, .78], [.711, .692], [.815, .694], [.899, .764], [.93, .871],
  [.886, .952], [.792, .963], [.663, .891], [.61, .78],
].map((v) => new THREE.Vector2(...v)));
function scarfPoint(radius, y, a) {
  const rise = (.121 + .048 * (1 - smoothstep(y, .7, .92))) * sin(a) ** 2;
  return [radius * .963 * sin(a), y - .068 + rise, radius * .852 * cos(a)];
}
const loop = shell(24, 120, (u, a) => {
  const p = wrap.getPoint(u);
  return scarfPoint(p.x, p.y, a);
});
// Six quads per stripe, centred on the middle green stripe.
body.add(outlined(loop, (face) => Math.floor((face + 6) / 12) % 2 ? red : green));
for (const [r, y] of [[.852, .984], [.824, .69]]) {
  body.add(piping(Array.from({ length: 72 }, (_, i) => scarfPoint(r, y, tau * i / 72)), .019));
}

// A single short end curves down the viewer's left side, with five rounded fringes.
const tail = shell(24, 36, (u, a) => {
  const width = .169 - .023 * smoothstep(1 - u, .91, 1);
  const dx = width * Math.sign(sin(a)) * Math.abs(sin(a)) ** .52;
  return [-.539 + .098 * u + dx, .391 + .404 * u - .1 * dx,
    .431 + .096 * u + dx * .48 + .047 * cos(a)];
});
body.add(outlined(tail, (triangle) => Math.floor(triangle / (36 * 2 * 6)) === 1 ? green : red, .023));
for (const [u, y] of [[0, .391], [1, .795]]) {
  body.add(mesh(new THREE.SphereGeometry(1, 20, 10).scale(.167, .026, .067)
    .rotateY(-.45).rotateZ(-.10).translate(-.539 + u * .098, y, .431 + u * .096), ink));
}
for (let i = -2; i <= 2; i++) {
  body.add(mesh(new THREE.CapsuleGeometry(.027, .078, 4, 10)
    .rotateZ(.11 - .064 * i).translate(-.546 + .069 * i, .346 - .007 * i, .43 + .033 * i), black));
}
await save('christmas-snowman', head, body);
