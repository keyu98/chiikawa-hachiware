import { THREE, white, tau, mesh, outlined, shell, save } from './winter-outfit.mjs';
import { bake, dressSleeves, mitten, puff, stroke } from './outfit-ink.mjs';

const { sin, cos, PI } = Math;
const black = '#282433';
const sauce = '#bb3c43';
const sides = [-1, 1];
const samples = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));

function heart(parent, x, y, z, scale, color) {
  const pin = new THREE.Group();
  puff(pin, [[0, .052], [.045, .079], [.091, .056], [.085, -.005], [0, -.083],
    [-.086, -.006], [-.09, .05], [-.047, .081]], [0, 0, 0], .027, color, .012);
  pin.scale.setScalar(scale);
  pin.position.set(x, y, z);
  parent.add(pin);
}

function cap() {
  const hat = new THREE.Group();
  // Half-dome between the ears, with a tucked-in lower rim.
  const crown = (u, a) => {
    const r = cos(u * PI / 2);
    return [.41 * sin(a) * r, .703 + .353 * sin(u * PI / 2), .078 + .255 * cos(a) * r];
  };
  hat.add(mesh(shell(18, 64, crown), white));
  hat.add(stroke(samples(72, (u) => crown(.005, tau * u)).slice(0, -1), .017, true));
  for (const side of sides) {
    const contour = (u) => {
      const t = PI * u;
      return [.41 * cos(t), .703 + .353 * sin(t), .078];
    };
    // The inset seam follows the curve of the front and back panels.
    hat.add(stroke(samples(36, (u) => {
      const [x, y, z] = contour(u);
      return [.95 * x, .703 + (y - .703) * .88, z + side * (.087 + .04 * sin(PI * u))];
    }), .011, false, '#958990'));
    const bat = new THREE.Group();
    bat.position.set(side * .384, .751, .265);
    bat.scale.x = side;
    puff(bat, [[-.101, -.046], [-.082, .048], [-.025, .042], [.029, .099], [.061, .032],
      [.122, -.019], [.045, -.022], [.04, -.092], [-.025, -.048]], [0, 0, 0], .038, black, .013);
    hat.add(bat);
  }
  hat.add(stroke(samples(40, (u) => [.41 * cos(PI * u), .703 + .353 * sin(PI * u), .078]), .022));
  heart(hat, 0, .873, .326, .95, black);
  return bake(hat);
}

// The pinafore, shoulder straps and tied waist all share the same cloth surface.
// Parameter u runs from the hem to the neckline, a from the centre front around the body.
const waist = .57;
const profile = new THREE.SplineCurve([[.855, .602], [.788, .551], [.737, .526],
  [.702, .512], [.725, .555], [.776, .591], [.829, .616]]
  .map(([x, z]) => new THREE.Vector2(x, z)));
function cloth(u, a, lift = 0) {
  const flare = Math.max(0, 1 - u / waist) ** 1.4;
  const pleat = .016 * cos(12 * a) * flare;
  const hem = .227 + .102 * sin(a) ** 2 + .008 * cos(12 * a);
  const top = .873 + .047 * sin(a) ** 2;
  const { x, y: z } = profile.getPoint(u);
  // Wrap the flanks under the sleeves, including the wider seated cheeks.
  // Fade the extra width towards the front so the apron stays on the chest.
  const ease = .079 - .052 * THREE.MathUtils.smoothstep(u, .67, 1);
  const side = ease * sin(a) ** 2 * THREE.MathUtils.smoothstep(u, .28, .67);
  return [(x + lift + pleat + side) * sin(a), hem + u * (top - hem), (z + lift + pleat) * cos(a)];
}

// Open strips use separate end vertices, unlike a closed skirt ring.
function ribbon(parent, point, rows, columns, trim = true) {
  const geo = new THREE.PlaneGeometry(1, 1, columns, rows);
  const pos = geo.attributes.position;
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      pos.setXYZ(row * (columns + 1) + col, ...point(1 - row / rows, col / columns));
    }
  }
  parent.add(mesh(geo, white));
  if (trim) {
    for (const edge of [0, 1]) parent.add(stroke(samples(rows, (u) => point(u, edge)), .012));
  }
}

function dress() {
  // The engine binds each mesh by its standing height range. Keep the
  // collar and its ink rigid, separate from the torso and skirt.
  const neck = new THREE.Group();
  const parts = new THREE.Group();
  const gown = shell(24, 120, cloth);
  const lining = gown.clone();
  lining.index.array.reverse();
  parts.add(mesh(gown, black), mesh(lining, black));
  const rim = (u, lift) => Array.from({ length: 120 }, (_, i) => cloth(u, i * tau / 120, lift));
  for (const u of [0, 1]) parts.add(stroke(rim(u, 0), .02, true));

  ribbon(parts, (u, v) => cloth(.47 + .105 * u, v * tau, .012), 3, 120, false);
  parts.add(stroke(rim(.47, .012), .011, true), stroke(rim(.575, .012), .011, true));
  const apronTop = .64;
  const apron = (u, a, lift = 0) => cloth(apronTop * u, a, .036 + lift);
  ribbon(parts, (u, v) => apron(u, (v - .5) * 1.43), 18, 48);
  for (const u of [0, 1]) parts.add(stroke(samples(40, (v) => apron(u, (v - .5) * 1.43)), .014));
  for (const side of sides) {
    for (const back of [0, PI]) {
      const start = back ? .577 : apronTop;
      ribbon(parts, (u, v) => cloth(start + (1 - start) * u,
        back + side * (.627 + .057 * u) + (v - .5) * .164, .021), 12, 6);
    }
    const collar = new THREE.Group();
    collar.scale.x = side;
    puff(collar, [[0, .856], [.143, .88], [.345, .884], [.305, .788], [.20, .755],
      [.085, .786]], [.17, .827, .607], .041, white, .016);
    neck.add(collar);
    const bow = new THREE.Group();
    bow.scale.set(side, 1, -1);
    puff(bow, [[0, .57], [.164, .64], [.205, .572], [.175, .512], [.078, .525]],
      [.118, .565, .568], .036, white, .012);
    puff(bow, [[0, .544], [.06, .563], [.158, .445], [.078, .42]],
      [.081, .497, .566], .022, white, .011);
    parts.add(bow);
  }
  puff(parts, [[-.054, .595], [.049, .597], [.057, .524], [-.05, .518]],
    [0, .558, -.604], .032, white, .011);
  heart(parts, ...apron(.776, .396, .049), .72, '#ff929b');

  // Irregular printed spots, sampled directly on the curved apron.
  for (const [a, u, w, h] of [[-.505, .42, .088, .126], [-.299, .084, .115, .074],
    [-.255, .17, .04, .078], [-.042, .249, .031, .042], [.09, .633, .072, .082],
    [.357, .164, .084, .122], [.527, .2, .033, .038]]) {
    const print = shell(5, 36, (t, angle) => {
      const r = (1 - t) * (1 + .11 * cos(5 * angle) + .07 * sin(3 * angle));
      return apron(u + h * r * cos(angle), a + w * r * (sin(angle) + .36 * cos(angle)), .009);
    }, true);
    parts.add(mesh(print, sauce));
  }
  const neckline = bake(neck);
  neckline.name = 'neckline';
  const skirt = bake(parts);
  skirt.name = 'skirt';
  return [skirt, neckline];
}

// A single rigid, removable prop. The local X axis runs from the tip to the plunger.
function syringe() {
  const prop = new THREE.Group();
  const glass = '#d1e7ea';
  const edge = '#40252a';
  const barrel = '#b57e83';
  // Round the ends of each disc and outline both rims so the silhouette also
  // reads from the side. The inverted hull supplies the long contour lines.
  function cylinder(x, length, r, color, line = .015) {
    const geo = new THREE.CylinderGeometry(r, r, length, 40).rotateZ(-PI / 2).translate(x, 0, 0);
    const hull = new THREE.CylinderGeometry(r + line, r + line, length + line, 40)
      .rotateZ(-PI / 2).translate(x, 0, 0);
    hull.index.array.reverse();
    prop.add(mesh(hull, edge), mesh(geo, color));
    for (const sign of sides) {
      prop.add(mesh(new THREE.TorusGeometry(r, line, 8, 40).rotateY(PI / 2)
        .translate(x + sign * length / 2, 0, 0), edge));
    }
  }
  cylinder(-.07, 1.04, .178, glass, .018);
  cylinder(-.71, .235, .032, glass);
  cylinder(.49, .068, .233, glass);
  cylinder(.609, .17, .085, glass);
  cylinder(.72, .057, .196, glass);
  // Paint on the curved glass. Leave a pale rim and soften the fill corners.
  for (const sign of sides) {
    const panel = new THREE.PlaneGeometry(1, 1, 12, 36);
    const pos = panel.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const v = pos.getY(i) * 2;
      const a = v * 1.02;
      const x = -.07 + pos.getX(i) * (.951 - .091 * v ** 8);
      pos.setXYZ(i, sign * x, .181 * sin(a), sign * .181 * cos(a));
    }
    prop.add(mesh(panel, barrel));
    for (let i = 0; i < 12; i++) {
      const x = -.472 + i * .073;
      const tick = i % 4 === 3 ? .62 : .34;
      prop.add(stroke(samples(5, (u) => {
        const a = -.69 + u * tick;
        return [x, .187 * sin(a), sign * .187 * cos(a)];
      }), .012, false, edge));
    }
    prop.add(stroke(samples(9, (u) => [-.46 + .52 * u, .112, sign * .146]), .009, false, white));
  }
  // Tuck the barrel against the apron. A shallow yaw keeps the plunger
  // within reach of the far paw when the pet turns.
  prop.scale.setScalar(.87);
  prop.rotation.set(0, -.105, -.19);
  prop.position.set(-.03, .858, .738);
  const result = bake(prop);
  result.name = 'heldProp';
  // Both paws curl up from below, against the barrel and plunger shaft.
  result.userData.grips = [[-.34, -.034, .25], [.61, .035, .16]].map((p) =>
    new THREE.Vector3(...p).applyMatrix4(prop.matrixWorld).toArray());
  result.geometry.computeBoundingBox();
  if (result.geometry.boundingBox.min.y < .54) throw new Error('针筒低于刚性挂点范围');
  return result;
}

// Sweep a continuous silhouette from the shoulder around the underside of the
// syringe. Change fabric colour on a ring so the wrist has no gap or end cap.
function cradlingArm(points, cuff) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const rows = 72;
  const segments = 24;
  const frames = path.computeFrenetFrames(rows, false);
  const length = path.getLength();
  const centers = path.getSpacedPoints(rows);
  const arm = shell(rows, segments, (u, a) => {
    const row = Math.round(u * rows);
    const radius = .113 - .038 * THREE.MathUtils.smoothstep(u, .1, cuff);
    const distance = Math.min(u, 1 - u) * length;
    const r = Math.sqrt(radius ** 2 - Math.max(0, radius - distance) ** 2);
    return centers[row].clone()
      .addScaledVector(frames.normals[row], r * cos(a))
      .addScaledVector(frames.binormals[row], r * sin(a)).toArray();
  });
  const cuffTriangle = Math.round(rows * cuff) * segments * 2;
  return outlined(arm, (triangle) => triangle < cuffTriangle ? black : white, .016);
}

function paws(prop) {
  const pair = new THREE.Group();
  if (!prop) {
    for (const side of sides) {
      mitten(pair, [side * .554, .777, .27], [side * .586, .682, .442], .119, black);
      mitten(pair, [side * .567, .68, .485], [side * .511, .676, .562], .085);
    }
    return pair;
  }
  const [front, rear] = prop.userData.grips;
  pair.add(cradlingArm([
    [-.51, .79, .31], [-.57, .718, .466], [-.534, .68, .638],
    [-.436, .667, .792], [-.37, .73, .891], front,
  ], .64));
  pair.add(cradlingArm([
    [.51, .79, .31], [.602, .708, .471], [.591, .635, .662],
    [.515, .617, .805], [.482, .677, .904], rear,
  ], .65));
  return pair;
}

const head = new THREE.Group();
head.userData.hachiwareExpression = 'halloween';
head.add(cap());
const body = new THREE.Group();
const prop = syringe();
body.add(...dress(), prop, dressSleeves(paws(prop), paws()));
await save('halloween-maid', head, body);
