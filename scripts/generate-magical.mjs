// Magical Charge and Power Up share the same chest brooch and heart wand.
import { THREE, ink, white, tau, mesh, shell, paint, piping, save } from './winter-outfit.mjs';
import { mergeGeometries } from '../vendor/kurocat/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';

const { cos, sin, PI } = Math;
// A solid fill and a cool shadow for each fabric, independent of scene lighting.
const sky = ['#82e7ff', '#449fe5'];
const blue = ['#51cafa', '#4876d0'];
const iris = ['#b2b6ff', '#8071dc'];
const frost = ['#fffefe', '#c7d7ff'];
const gold = ['#ffe878', '#ffa451'];
const sides = [-1, 1];
const group = () => new THREE.Group();

// Bake each accessory into anchor space before computing the seated morph.
// Keep a single indexed draw per piece so folds, seams and gems deform together.
function bake(parts) {
  parts.updateMatrixWorld();
  const surfaces = [];
  parts.traverse((part) => {
    if (!part.isMesh) return;
    const geo = part.geometry.applyMatrix4(part.matrixWorld);
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    const count = geo.attributes.position.count;
    if (!geo.attributes.color) {
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) part.material.color.toArray(colors, 3 * i);
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    if (part.matrixWorld.determinant() < 0) geo.index.array.reverse();
    surfaces.push(geo);
  });
  return mesh(mergeGeometries(surfaces), white);
}

function dot(parent, x, y, z, r, color, height = r) {
  parent.add(mesh(new THREE.SphereGeometry(1, 12, 8).scale(r, height, r * .6).translate(x, y, z), color));
}

// Place a ring on each face exactly at the cel shadow boundary. The band
// widens under the fold and narrows to the ink line at the top.
function puff(parent, points, center, depth, [fill, shade], line = .016) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), true);
  const rim = curve.getPoints(points.length * 4).slice(0, -1);
  const [cx, cy, cz] = center;
  const height = Math.max(...points.map(([, y]) => Math.abs(y - cy)));
  const cloth = shell(12, rim.length, (u, a) => {
    const p = rim[Math.round(a * rim.length / tau)];
    const edge = 1.08 + .43 * (p.y - cy) / height;
    const t = Math.min(u, 1 - u) * 12;
    const angle = t <= 4 ? edge * t / 4 : edge + (PI / 2 - edge) * (t - 4) / 2;
    return [cx + (p.x - cx) * sin(angle), cy + (p.y - cy) * sin(angle),
      cz + (u < .5 ? 1 : -1) * depth * cos(angle)];
  });
  parent.add(mesh(paint(cloth, (face) => {
    const row = Math.floor(face / (rim.length * 2));
    return row >= 4 && row < 8 ? shade : fill;
  }), white));
  if (line) parent.add(piping(rim.map(({ x, y }) => [x, y, cz]), line));
}

function heart(parent, scale, z) {
  const jewel = group();
  jewel.position.z = z;
  jewel.scale.setScalar(scale);
  puff(jewel, [[0, .076], [.079, .11], [.135, .057], [.113, -.018], [0, -.125], [-.113, -.018],
    [-.135, .057], [-.079, .11]], [0, 0, 0], .054, sky, .019);
  puff(jewel, [[0, .029], [.044, .06], [.076, .021], [0, -.074], [-.076, .021], [-.044, .06]],
    [0, 0, .055], .025, ['#378bee', '#6252b6'], .009);
  dot(jewel, -.032, .024, .084, .023, white);
  dot(jewel, .022, -.018, .08, .012, '#abffff');
  parent.add(jewel);
}

function star(parent) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? .126 : .167;
    return [r * sin(i * PI / 5), r * cos(i * PI / 5)];
  });
  puff(parent, points, [0, 0, .106], .049, gold, .014);
  dot(parent, -.018, .091, .147, .019, white, .013);
  for (const side of sides) dot(parent, side * .046, .023, .158, .013, ink, .016);
  parent.add(piping([[-.038, -.012, .157], [-.032, -.044, .157], [0, -.031, .157],
    [.032, -.044, .157], [.038, -.012, .157]], .011, false));
}

function bow(color, clasp, tails = false) {
  const bow = group();
  for (const side of sides) {
    const loop = group();
    loop.scale.x = side;
    if (tails) {
      puff(loop, [[.014, -.025], [.105, -.047], [.309, -.208], [.207, -.246], [.075, -.157]],
        [.15, -.14, -.058], .038, color);
    }
    puff(loop, [[.012, .007], [.17, .154], [.327, .174], [.391, .065], [.363, -.123],
      [.247, -.157], [.082, -.096]], [.215, 0, 0], .098, color, .021);
    // Paired gleams and two short ink strokes stay legible at desktop scale.
    dot(loop, .268, .098, .071, .049, white, .022);
    dot(loop, .337, .065, .063, .016, white);
    loop.add(piping([[.066, .009, .07], [.136, .029, .099], [.21, .036, .101]], .011, false),
      piping([[.075, -.021, .068], [.145, -.041, .098], [.187, -.065, .099]], .01, false));
    bow.add(loop);
  }
  if (clasp === 'star') star(bow);
  else if (clasp === 'heart') heart(bow, .93, .095);
  else puff(bow, [[0, .09], [.084, .062], [.076, -.065], [0, -.084], [-.076, -.065], [-.084, .062]],
    [0, 0, .057], .062, color);
  return bow;
}

function wand(power) {
  const stick = group();
  // Rig v1 has no moving hand anchor. Keep the entire prop above y=.54 so
  // the grip and shaft follow the same rigid transform as the tip.
  // Pass the handle behind the resting paw, then cant the tip clear of the cheek.
  stick.position.set(-.729, .745, .266);
  stick.rotation.set(.35, 0, power ? .374 : .361);
  const length = power ? .695 : .58;
  for (const [r, color] of [[.053, ink], [.038, sky[0]]]) {
    const shaft = mesh(new THREE.CylinderGeometry(r, r, length + .142, 16)
      .translate(0, (length - .142) / 2, 0), color);
    if (color === ink) shaft.geometry.index.array.reverse();
    stick.add(shaft);
  }
  puff(stick, [[-.036, -.076], [.036, -.076], [.075, -.153], [-.075, -.153]],
    [0, -.117, 0], .061, blue, .012);
  for (let i = 1; i <= 3; i++) dot(stick, 0, length - .104 - i * .092, .04, .018, '#347cb0');
  const tip = group();
  tip.position.y = length;
  for (const side of sides) {
    const feather = group();
    feather.scale.x = side;
    puff(feather, [[.019, 0], [.154, .103], [.238, .09], [.235, .028], [.197, .006],
      [.17, -.049], [.124, -.046], [.092, -.086]], [.121, .005, 0], .026, frost, .012);
    puff(feather, [[.091, .137], [.142, .305], [.195, .276], [.182, .232], [.192, .203], [.167, .178], [.164, .139], [.134, .105]],
      [.134, .206, -.012], .019, frost, .011);
    tip.add(feather);
  }
  const fork = [[-.106, .312, 0], [-.101, .148, 0], [-.075, .084, 0], [0, .056, 0],
    [.075, .084, 0], [.101, .148, 0], [.106, .312, 0]];
  for (const [r, color] of [[.059, ink], [.043, sky[0]]]) {
    const tube = piping(fork, r, false, color);
    if (color === ink) tube.geometry.index.array.reverse();
    tip.add(tube);
    for (const side of sides) {
      const cap = new THREE.SphereGeometry(r, 16, 10).translate(side * .106, .312, 0);
      if (color === ink) cap.index.array.reverse();
      tip.add(mesh(cap, color));
    }
  }
  for (const side of sides) dot(tip, side * .106, .304, .041, .015, white, .034);
  heart(tip, .78, .061);
  stick.add(tip);
  const wand = bake(stick);
  wand.geometry.computeBoundingBox();
  if (wand.geometry.boundingBox.min.y < .54) throw new Error('杖柄低于刚性挂点范围，转头时会弯曲');
  wand.name = 'heldProp';
  return wand;
}

function dress(power) {
  const skirt = group();
  // Tuck both flounces inside the sash, with slightly offset pleats.
  function tier(y, width, depth, [fill, shade, light], offset) {
    const n = 144;
    function point(u, a) {
      const fold = cos(12 * a + offset);
      const flare = (1 - u) ** 1.1;
      const r = .663 + (width - .663 + .024 * fold) * flare;
      const z = .456 + (depth - .456 + .024 * fold) * flare;
      const hem = y - .028 * fold + .053 * sin(a) ** 2;
      return [r * sin(a), hem + (.648 + .052 * sin(a) ** 2 - hem) * u, z * cos(a)];
    }
    const surface = shell(9, n, point);
    const layer = mesh(paint(surface, (face) => {
      const segment = Math.floor(face / 2) % n;
      const fold = cos(12 * tau * (segment + .5) / n + offset);
      if (fold < -.6) return shade;
      return fold > .9 ? light : fill;
    }), white);
    // Give the ruffles a visible lining when seen from below.
    const lining = surface.clone();
    lining.index.array.reverse();
    skirt.add(layer, mesh(lining, white));
    skirt.add(piping(Array.from({ length: n }, (_, i) => point(0, i * tau / n)), .016));
  }
  tier(.293, .944, .67, [...frost, white], .66);
  tier(.413, .91, .716, power ? ['#c5c5ff', '#908ae6', '#ebeaff'] : [...sky, '#d5fcff'], 0);
  const sash = new THREE.SplineCurve([[.67, .564], [.769, .566], [.754, .64], [.758, .748], [.825, .817], [.74, .844]]
    .map(([r, y]) => new THREE.Vector2(r, y)));
  function belt(u, a) {
    const p = sash.getPoint(u);
    // Taper the sash at the armholes so the resting paws clear its outer edge.
    const side = sin(a) ** 2;
    const armhole = side * THREE.MathUtils.smoothstep(cos(a), 0, .45);
    return [(p.x - .073 * armhole) * sin(a), p.y + .042 * side, p.x * .77 * cos(a)];
  }
  const sashColor = power ? '#d5dcff' : '#c3efff';
  skirt.add(mesh(shell(15, 72, belt), sashColor));
  for (const u of [.218, .793]) {
    skirt.add(piping(Array.from({ length: 64 }, (_, i) => belt(u, i * tau / 64)), .017));
  }
  // Ink the curved front seams of the two armholes.
  for (const side of sides) {
    const path = Array.from({ length: 15 }, (_, i) => {
      const u = i / 14;
      return belt(.218 + .575 * u, side * (1.028 - .18 * sin(PI * u)));
    });
    skirt.add(piping(path, .015, false));
  }
  return bake(skirt);
}

function butterfly() {
  const wings = group();
  wings.position.set(0, .81, -.784);
  // Pad the centre against the back and cover the four wing roots.
  dot(wings, 0, 0, .117, .231, iris[0], .112);
  dot(wings, 0, 0, -.035, .082, '#9de7ec', .092);
  for (const side of sides) {
    const wing = group();
    wing.scale.set(side * 1.075, 1.03, 1);
    puff(wing, [[.008, -.018], [.176, .221], [.665, .539], [1.146, .732], [1.114, .366],
      [.942, .095], [.724, -.02], [.28, -.079]], [.65, .223, 0], .083, ['#87cdff', '#818bec'], .023);
    puff(wing, [[.008, .038], [.398, .072], [.837, -.012], [1.151, -.231], [.891, -.319],
      [.538, -.324], [.234, -.219]], [.557, -.117, 0], .072, ['#8aefe9', '#55b4e1'], .023);
    for (const face of [-1, 1]) {
      const swirl = (points, depth) => {
        const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
        return piping(curve.getPoints(26).map(({ x, y }) => [x, y, face * depth]), .014, false, white);
      };
      wing.add(swirl([[.135, .042], [.46, .139], [.813, .478], [.996, .469], [.954, .318], [.858, .35]], .082),
        swirl([[.17, -.056], [.452, -.062], [.787, -.202], [.917, -.16], [.846, -.092], [.775, -.12]], .072));
    }
    puff(wing, [[.025, 0], [.159, -.072], [.454, -.673], [.171, -.728], [.108, -.353]],
      [.193, -.385, .008], .042, iris, .018);
    wings.add(wing);
  }
  return bake(wings);
}

for (const power of [false, true]) {
  const head = group();
  const body = group();
  const hair = bow(power ? iris : sky, 'heart');
  hair.position.set(.419, .69, .377);
  hair.rotation.set(-.24, .36, -.42);
  head.add(bake(hair));
  const chest = bow(sky, 'star', power);
  chest.position.set(0, .811, .656);
  if (power) chest.scale.set(.91, .985, 1);
  // The sleeves swatch gives the animated paws the fuller cuff profile.
  const sleeves = mesh(new THREE.BoxGeometry(.01, .01, .01), white);
  sleeves.name = 'sleeves';
  body.add(dress(power), bake(chest), wand(power), sleeves);
  if (power) body.add(butterfly());
  else {
    const back = bow(blue, 'knot');
    back.position.set(0, .734, -.653);
    back.rotation.y = PI;
    back.scale.setScalar(.862);
    body.add(bake(back));
  }
  await save(power ? 'magical-power-up' : 'magical-charge', head, body);
}
