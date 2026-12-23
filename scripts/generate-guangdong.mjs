// 广东限定「灵春拳影」毛绒挂件 https://www.ggb.com.tw/news/21295580
import { chromium } from '../vendor/kurocat/node_modules/playwright/index.mjs';
import { attachFace } from './outfit-face.mjs';
import { THREE, white, tau, mesh, shell, outlined, piping, save } from './winter-outfit.mjs';
import { bake, dressSleeves, mitten, stroke } from './outfit-ink.mjs';
import { fabric, fabricExporter } from './mlb-fabric.mjs';

const { sin, cos, PI, sqrt } = Math;
const { smoothstep } = THREE.MathUtils;
const blue = '#8fd2fc', edge = '#366996', trim = '#5fb1e5', pants = '#ccdfec';
const samples = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
const opening = .375;

// A continuous undershirt behind the two fronts. Keep the knots and seams on
// the same cross-section as the jacket as the torso widens in the seated pose.
function panel(y, a, lift = 0) {
  const waist = smoothstep(y, .24, .55);
  const shoulder = smoothstep(y, .64, .88);
  return [(.7 + .048 * waist + .06 * shoulder + lift) * sin(a), y,
    (.435 + .12 * waist + .06 * shoulder + lift) * cos(a)];
}

function jacket() {
  const parts = new THREE.Group();
  parts.add(outlined(shell(14, 72, (u, a) => {
    const r = sin(u * PI / 2);
    return [.609 * r * sin(a), .105 + .235 * (1 - cos(u * PI / 2)), .405 * r * cos(a)];
  }), pants, .015));
  parts.add(mesh(shell(28, 96, (u, a) => panel(.26 + .628 * u, a)), '#d3efff'));
  parts.add(piping(samples(96, (u) => panel(.26, u * tau)).slice(0, -1), .011, true, edge));
  parts.add(mesh(shell(3, 96, (u, a) => panel(.386 + .056 * u, a, .009)), '#264972'));

  // Leave the placket open and turn the edges in towards the lining.
  function front(u, v, lift = .027) {
    const a = opening + (tau - 2 * opening) * v;
    const hem = .222 + .046 * sin(a) ** 2;
    return panel(hem + (.84 - hem) * u, a, lift);
  }
  const cloth = new THREE.PlaneGeometry(1, 1, 96, 32);
  const pos = cloth.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...front(.5 + pos.getY(i), .5 + pos.getX(i)));
  parts.add(outlined(cloth, blue, .018));
  for (const end of [0, 1]) {
    parts.add(piping(samples(32, (u) => front(u, end)), .013, false, edge));
    parts.add(piping(samples(96, (v) => front(end, v)), .012, false, edge));
    parts.add(piping(samples(32, (u) => front(u, end ? .986 : .014, .031)), .004, false, '#c5edff'));
  }
  // Three rows of braided frog closures on each lapel.
  for (const side of [-1, 1]) {
    for (const y of [.54, .659, .778]) {
      const loop = samples(22, (t) => panel(y + .019 * sin(tau * t),
        side * (.54 + .087 * cos(tau * t)), .046)).slice(0, -1);
      parts.add(piping(loop, .012, true, edge));
      const knot = panel(y, side * .47, .052);
      parts.add(outlined(new THREE.SphereGeometry(.025, 14, 10).translate(...knot), trim, .007));
    }
  }
  return fabric(parts, (x, y, z) => .94 + .12 * z - .19 * x * x - .08 * cos(14 * y));
}

// The raised mandarin collar is attached at the head pivot, above the jacket.
function collar() {
  const parts = new THREE.Group();
  function point(u, v) {
    const a = opening + (tau - 2 * opening) * v;
    const round = smoothstep(Math.min(v, 1 - v), 0, .035);
    return [(.834 + .075 * u) * sin(a),
      .795 + u * (.104 + .044 * round + .046 * sin(a) ** 2) - 1.26,
      (.639 + .047 * u) * cos(a)];
  }
  const band = new THREE.PlaneGeometry(1, 1, 96, 8);
  const pos = band.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...point(.5 + pos.getY(i), .5 + pos.getX(i)));
  parts.add(outlined(band, blue, .014));
  for (const u of [0, 1]) {
    parts.add(piping(samples(96, (v) => point(u, v)), .011, false, edge));
    parts.add(piping(samples(8, (v) => point(v, u)), .011, false, edge));
  }
  return fabric(parts, (x) => 1.06 - .24 * x * x);
}

// The wooden dummy has a ribbed red body, a moss-green foot and a pale cut end.
function dummy() {
  const parts = new THREE.Group();
  const wood = '#ba573c', grain = '#843a2b';
  const trunk = shell(32, 128, (u, a) => {
    const bevel = Math.max(0, .045 - .91 * Math.min(u, 1 - u));
    const r = .18 + sqrt(.045 ** 2 - bevel ** 2) + .002 * cos(32 * a);
    return [r * sin(a), .91 * u, r * cos(a)];
  });
  parts.add(outlined(trunk, (_, p) => p.y < .155 ? '#989455' : wood, .015));
  for (const [y, color] of [[.91, '#ffdaaa'], [0, '#797441']]) {
    const end = new THREE.CircleGeometry(.182, 64).rotateX(y ? -PI / 2 : PI / 2).translate(0, y, 0);
    parts.add(mesh(end, color));
    parts.add(piping(samples(48, (u) => [.182 * sin(tau * u), y, .182 * cos(tau * u)]).slice(0, -1), .009, true, grain));
  }
  for (const [start, sweep, r] of [[0, 4, .05], [.7, 1.8, .124], [3.7, 2.35, .128]]) {
    parts.add(stroke(samples(14, (t) => {
      const a = start + t * sweep;
      return [r * sin(a), .913, r * cos(a)];
    }), .012, false, grain));
  }
  for (let i = 0; i < 32; i++) {
    parts.add(stroke(samples(9, (u) => {
      const a = i * tau / 32 + .006 * sin(6 * u + i);
      return [.227 * sin(a), .16 + .715 * u, .227 * cos(a)];
    }), .004, false, i % 3 ? '#a54731' : '#db7550'));
  }

  // Two short arms and the low leg point in alternating directions.
  for (const [side, y, length] of [[1, .725, .425], [-1, .512, .36], [1, .315, .341]]) {
    const arm = new THREE.CylinderGeometry(.048, .065, length - .18, 24)
      .translate(0, (length + .18) / 2, 0).rotateZ(-side * 1.41).translate(0, y, 0);
    parts.add(outlined(arm, '#ad5035', .012));
  }
  parts.scale.y = .93;
  parts.rotation.x = .105;
  parts.position.set(-.156, .125, .814);
  const prop = bake(parts);
  prop.name = 'heldProp';
  prop.userData.grips = [[-.475, .776, .903], [.334, .855, .92]];
  return prop;
}

function paws(grips) {
  const pair = new THREE.Group();
  for (const [index, side] of [-1, 1].entries()) {
    const end = grips?.[index] ?? [side * .675, .629, .583];
    const cuff = new THREE.Vector3(end[0] + side * .046, end[1] - .023, end[2] - .063);
    const shoulder = new THREE.Vector3(side * .64, .71, .28);
    const axis = cuff.clone().sub(shoulder);
    const length = axis.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    const sleeve = shell(28, 32, (u, a) => {
      const r = (.136 - .018 * u) * sqrt(1 - Math.max(0, 1 - 3 * u) ** 2);
      return [r * sin(a), u * length, r * cos(a)];
    }).applyQuaternion(q).translate(...shoulder);
    pair.add(outlined(sleeve, (i) => i < 24 * 64 ? blue : trim, .016));
    const rim = samples(24, (u) => new THREE.Vector3(.118 * sin(tau * u), 0, .118 * cos(tau * u))
      .applyQuaternion(q).add(cuff).toArray()).slice(0, -1);
    pair.add(piping(rim, .011, true, edge));
    mitten(pair, cuff.toArray(), end, .104);
  }
  return pair;
}

// Draw the embroidery once at export. Only the bottom layer blinks and tracks
// the pointer. No reference photograph or browser code is shipped in the GLB.
async function expressionPng() {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  try {
    const page = await browser.newPage();
    const data = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      ctx.scale(2, 2);
      ctx.lineCap = ctx.lineJoin = 'round';
      const ink = '#492922';
      function line(path, width, color = ink) {
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke(new Path2D(path));
      }
      function oval(x, y, rx, ry, color) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Asymmetric brows, including the detached stitch on the left.
      line('M147 35 Q155 21 165 36 T184 33', 8);
      oval(197, 38, 5, 6, ink);
      line('M310 20 Q312 37 330 25 L339 29', 8);
      ctx.save();
      ctx.translate(0, 7);
      line('M221 156 C227 174 255 174 256 150 C255 175 286 174 292 156', 10);
      line('M246 188 Q256 195 266 188', 8);
      ctx.restore();
      for (const side of [-1, 1]) {
        const x = 256 + side * 177;
        oval(x, 155, 47, 39, '#ffb0b4');
        for (let i = 0; i < 4; i++) {
          const dx = x + (i - 1.5) * 18;
          line('M' + (dx - 5) + ' 168 l10 -26', 8);
        }
        const cx = 256 + side * 92;
        oval(cx, 352, 36, 35, ink);
        oval(cx, 344, 18, 16, '#fffdfc');
        line('M' + (cx - 14) + ' 367 q14 8 28 0', 6, '#fff7f0');
      }
      return canvas.toDataURL().split(',')[1];
    });
    return Buffer.from(data, 'base64');
  } finally {
    await browser.close();
  }
}

// Keep the shoulder sewn into the tunic while the cuff and paw move as one.
// Impact tips the post about its foot. Both grips follow the same rotation.
function trainingPoses(prop, pair) {
  const pivot = new THREE.Vector3(-.156, .125, .814);
  const point = new THREE.Vector3();
  for (const part of [pair, prop]) {
    const source = part.geometry.attributes.position;
    const targets = [];
    const add = (name, deform) => {
      const target = source.clone();
      target.name = name;
      for (let i = 0; i < source.count; i++) {
        point.fromBufferAttribute(source, i);
        const reach = part === prop ? 1 : smoothstep(point.z, .32, .76);
        const next = deform(point.clone());
        point.lerp(next, reach);
        target.setXYZ(i, point.x, point.y, point.z);
      }
      targets.push(target);
    };
    for (const [side, hand] of [[-1, 'Left'], [1, 'Right']]) {
      const pull = new THREE.Vector3(.204 * side, .055, -.113);
      const axis = new THREE.Vector3(0, 0, 1);
      if (part === pair) add('draw' + hand, (p) => {
        if (side * p.x > 0) p.add(pull);
        return p;
      });
      add('impact' + hand, (p) => p.sub(pivot).applyAxisAngle(axis, side * .083).add(pivot));
    }
    part.geometry.morphAttributes.position = targets;
    part.updateMorphTargets();
  }
}

const exporter = fabricExporter();
const head = new THREE.Group();
head.add(collar());
attachFace(head, exporter, await expressionPng());
const body = new THREE.Group();
const prop = dummy();
const sleeves = dressSleeves(paws(prop.userData.grips), paws());
trainingPoses(prop, sleeves.getObjectByName('standingPaws'));
head.userData.hachiwarePerformance = {
  offset: [0, 13], eyeOffset: [0, 10],
  cycle: [
    { seconds: 4.5, face: 'auto' },
    // Set the face before winding up and keep it through every recovery.
    { seconds: .3, face: 'custom' },
    ...Array.from({ length: 6 }, (_, i) => {
      const hand = i % 2 === 0 ? 'Left' : 'Right';
      return [
        { seconds: .4, face: 'custom', pose: 'draw' + hand },
        { seconds: .2, face: 'custom', pose: 'impact' + hand },
        { seconds: .4, face: 'custom' },
      ];
    }).flat(),
  ],
};
const boots = mesh(new THREE.BoxGeometry(.01, .01, .01), pants);
boots.name = 'boots';
body.add(jacket(), sleeves, boots, prop);
await save('guangdong', head, body, exporter);
