import { THREE, ink, white, tau, mesh, shell, outlined, piping, save } from './winter-outfit.mjs';
import { bake, mitten } from './outfit-ink.mjs';

const head = new THREE.Group();
const body = new THREE.Group();
const { sin, cos, PI } = Math;
const { smoothstep, lerp } = THREE.MathUtils;
const blue = '#a1d2e1';

// Sweep from the face opening to the back of the hood. The lower rim sits
// farther forward at the chin, clear of the cheeks when the pet sits.
function hoodPoint(u, angle) {
  const theta = lerp(.91, PI, u);
  const radius = sin(theta);
  const s = sin(angle);
  const rim = 1 - smoothstep(u, 0, .28);
  // Bring the sides in at the opening only, leaving the full crown intact.
  const x = (1.055 - .055 * rim) * radius * cos(angle);
  // Lift the lower edge towards the mouth, tapering off at the cheeks.
  const chin = Math.max(-s, 0) ** 2.25;
  const lift = (.022 + .082 * chin) * (1 - smoothstep(u, 0, .05));
  const depth = .135 * Math.max(-s, 0) ** 1.65 - .102 * Math.max(s, 0) - .057 * cos(angle) ** 2;
  const z = .765 * cos(theta) + rim * depth + .017 * chin * rim;
  // Leave room for the ears to fold outwards when cross. Compensate for
  // the crown sloping down towards the sides without raising the tips.
  const offset = Math.abs(x) - .58;
  const distance = Math.hypot(offset / .34, (z - .06) / .40);
  const ear = s > 0 ? (.278 + .42 * offset) * Math.max(0, 1 - distance ** 2) ** 2 * smoothstep(u, 0, .13) : 0;
  // Turn the cloth down under the opening to overlap the shoulders on head turns.
  const tuck = .093 * smoothstep(u, 0, .065) * rim;
  // Round out the crown and lower cheeks independently of the face opening.
  const crown = .91 - .048 * smoothstep(Math.abs(x), .25, .55);
  const height = s > 0 ? lerp(crown, .845, rim) : lerp(.865, .75, rim) + tuck;
  return [x, .065 + height * radius * s + ear + lift, z];
}
const sides = 144;
const hood = outlined(shell(84, sides, hoodPoint, true), blue, .037);
// Join the outline to the opening so it cannot float off the cheek in rear views.
const outline = hood.children[0].geometry.attributes.position;
for (let i = 0; i < sides; i++) outline.copyAt(i, hood.geometry.attributes.position, i);
hood.material.side = THREE.DoubleSide;
head.add(hood, piping(Array.from({ length: 96 }, (_, i) => hoodPoint(0, tau * i / 96)), .021));

// Round the hips into the enclosed feet and tuck the shoulders inside the hood.
const profile = new THREE.CatmullRomCurve3([
  [0, .104, 0], [.29, .129, .216], [.518, .206, .344], [.666, .35, .438],
  [.744, .53, .514], [.772, .68, .559], [.79, .733, .532], [.827, .801, .49], [.854, .868, .45],
].map((point) => new THREE.Vector3(...point)));
body.add(outlined(shell(40, 88, (u, a) => {
  const p = profile.getPoint(u);
  // Extend the sides and back under the hood without covering the chin.
  const shoulder = smoothstep(u, .62, 1) * (1 - smoothstep(cos(a), .60, 1));
  // Allow for the wider cheeks when seated, especially while looking up.
  const cheek = smoothstep(u, .5, .62) * (1 - smoothstep(u, .72, .8)) * sin(a) ** 2 * Math.max(cos(a), 0);
  return [(p.x + .057 * shoulder) * sin(a), p.y + .186 * shoulder, (p.z + .164 * shoulder) * cos(a) + .085 * cheek];
}), blue, .034));

// White buttons with an ink border, tilted to lie against the curved belly.
for (const [y, z, tilt] of [[.604, .542, .29], [.399, .466, .46]]) {
  for (const [radius, depth, color] of [[.065, .026, ink], [.03, .031, white]]) {
    body.add(mesh(new THREE.SphereGeometry(1, 24, 16).scale(radius, radius, depth)
      .rotateX(tilt).translate(0, y, z), color));
  }
}

for (const name of ['sleeves', 'boots']) {
  const swatch = mesh(new THREE.BoxGeometry(.01, .01, .01).translate(0, .5, 0), blue);
  swatch.name = name;
  body.add(swatch);
}

// Short, downward-pointing sleeves for the standing pose. The engine uses
// the same blue on the live paws when typing or handling an object.
const arms = new THREE.Group();
for (const side of [-1, 1]) {
  mitten(arms, [side * .643, .79, .24], [side * .762, .586, .317], .074, blue, .032);
}
const paws = bake(arms);
paws.name = 'emptyPaws';
body.getObjectByName('sleeves').add(paws);
await save('pajamas', head, body);
