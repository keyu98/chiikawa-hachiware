// Chiikawa × MLB Tokyo Series 2025 plush mascots 4571609359241 and 4571609359272.
import { THREE, ink, white, tau, mesh, shell, outlined, piping, save } from './winter-outfit.mjs';
import { mitten } from './outfit-ink.mjs';
import { fabric, fabricExporter } from './mlb-fabric.mjs';

const { sin, cos, PI, sqrt } = Math;
const { smoothstep } = THREE.MathUtils;
const red = '#da1439';
const stripe = '#294a8e';
const navy = '#223e7c';
const seam = '#cfcdca';
const samples = (n, fn) => Array.from({ length: n }, (_, i) => fn(i / n));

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

function dodgersCap(mark) {
  // Interlocking L and A. Subdivide the stems to hug the dome.
  function bar(x, y, width, height, tilt = 0) {
    mark(new THREE.PlaneGeometry(width, height, 5, 10).rotateZ(tilt).translate(x, y, 0), white, .005);
  }
  bar(-.041, .034, .027, .155);
  bar(-.041, .108, .061, .022);
  bar(.002, -.042, .154, .024);
  bar(.069, -.033, .021, .042);
  bar(.004, -.025, .024, .16, -.225);
  bar(.042, -.025, .024, .16, .225);
  bar(.023, .046, .028, .02);
  bar(-.013, -.105, .054, .022);
  bar(.059, -.105, .054, .022);
}

// Draw each pen stroke as a ribbon in the plane of the lettering, then wrap
// both edges onto the jersey. Downstrokes are heavier than the connectors.
function dodgersScript(embroider, blue) {
  function stroke(points, width = 3.6) {
    const path = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const steps = points.length * 6;
    const ribbon = new THREE.PlaneGeometry(1, 1, steps, 1);
    const pos = ribbon.attributes.position;
    for (let i = 0; i <= steps; i++) {
      const { x, y } = path.getPointAt(i / steps);
      const tangent = path.getTangentAt(i / steps);
      const r = width * (.34 + .24 * Math.max(0, -tangent.y));
      pos.setXY(i, x - r * tangent.y, y + r * tangent.x);
      pos.setXY(i + steps + 1, x + r * tangent.y, y - r * tangent.x);
    }
    // The lettering spans about half the head width on the plush.
    ribbon.scale(.00815, .0085, 1).rotateZ(.147).translate(-.452, .472, 0);
    embroider(ribbon, blue, .012);
  }
  // Capital D and the connected bowls of o, d and g.
  stroke([[7, 14], [3, 13], [2, 17], [7, 23], [17, 25], [27, 21], [29, 13],
    [25, 5], [17, 1], [6, 3], [2, 1], [6, -1], [11, 2], [16, 19], [19, 23]], 4);
  stroke([[22, 2], [30, 5], [35, 11]]);
  function bowl(x) {
    stroke([[x + 11, 10], [x + 9, 13], [x + 4, 11], [x, 4], [x + 2, 0],
      [x + 8, 3], [x + 11, 10], [x + 9, 12]]);
  }
  for (const x of [33, 47, 62]) bowl(x);
  stroke([[42, 12], [43, 8], [48, 8], [52, 12]]);
  stroke([[63, 22], [56, 3], [57, 0], [63, 5]]);
  stroke([[74, 13], [68, -5], [64, -13], [60, -13], [61, -9], [70, -3], [78, 6]]);
  // e, r, s and the sweep back under the word.
  stroke([[77, 5], [84, 9], [85, 13], [80, 12], [76, 4], [79, 0], [87, 5],
    [92, 13], [90, 14], [89, 11], [96, 11], [93, 2], [95, 0], [101, 6],
    [106, 14], [108, 14], [107, 11], [110, 4], [107, 0], [102, 0], [101, 3]]);
  stroke([[109, 3], [113, 2], [112, -2], [105, -3], [65, -4], [21, -7], [10, -8]], 4);
  stroke([[10, -8], [14, -7.4], [22, -6.7]], 7);
}

// Anchor the Cubs cap and wrist together, ahead of the chin even at full tilt.
const carryCenter = new THREE.Vector3(-.16, .81, .97);

function baseballCap(cubs) {
  const cap = new THREE.Group();
  const band = '#102046';
  // Flatten the bottom of the crown where the brim is sewn on.
  function crown(t, a) {
    const width = .395 * cos(t) ** .84;
    return [width * sin(a), .438 * sin(t), width * cos(a)];
  }
  cap.add(mesh(shell(28, 80, (u, a) => crown(u * PI / 2, a)), '#1c3066'));
  // Extend the rear band down to the nape, keeping the front off the fringe.
  if (!cubs) {
    cap.add(mesh(shell(5, 80, (u, a) => {
      const r = .356 + .039 * u;
      return [r * sin(a), -.151 * (1 - u), r * cos(a)];
    }), band));
  }
  cap.add(mesh(new THREE.CircleGeometry(.395, 80).rotateX(PI / 2), band));
  cap.add(piping(samples(64, (u) => crown(0, u * tau)), .017, true, band));
  for (let i = 0; i < 6; i++) {
    const a = (i + .5) * tau / 6;
    cap.add(piping(samples(15, (u) => crown(u * PI / 2, a)), .005, false, '#1b336b'));
  }
  const bill = shell(16, 80, (u, a) => {
    const r = sin(PI * u);
    const x = .382 * r * sin(a);
    const z = .374 + .286 * r * cos(a);
    return [x, -.022 * cos(PI * u) - .31 * x * x - (cubs ? .34 : .19) * (z - .31) - .015, z];
  });
  cap.add(outlined(bill, '#1a3062', .018));
  for (let i = 0; i < 48; i++) {
    cap.add(piping(samples(4, (u) => crown(.054, (i + u * .83) * tau / 48)), .005, false, '#47639a'));
  }
  function mark(shape, color, lift) {
    patch(cap, shape, color, (x, y) => {
      y += cubs ? .146 : .193;
      return [x, y, sqrt(.395 ** 2 * (1 - (y / .438) ** 2) ** .84 - x * x) + lift];
    });
  }
  if (cubs) {
    mark(letterC(.051, .106, .46), white, .003);
    mark(letterC(.059, .098, .55), red, .006);
  } else {
    dodgersCap(mark);
  }
  const hat = fabric(cap, (x, y, z) => .72 + .64 * smoothstep(y, -.07, .4) - .48 * x + .23 * z);
  if (cubs) {
    // Gather the cloth across the top of the cap, as on the sewn mascot.
    const { position, color, uv } = hat.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const fold = Math.exp(-((z - .025 * cos(9 * x)) ** 2) / .0024) * smoothstep(y, .08, .32);
      position.setY(i, y - .092 * fold);
      const shade = 1 - .42 * fold;
      color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade);
      uv.setXY(i, x * 3.4, (z + .28 * y) * 3.4);
    }
    hat.name = 'heldProp';
    // The rig assigns head weights from the rest shape. Keep the resting
    // cap upright below the neck blend, and pitch it forward at chest level
    // with a default glTF morph. All vertices stay on the same torso bone.
    const geometry = hat.geometry.scale(.979, .82, .718);
    const held = geometry.clone().rotateX(1.1).rotateZ(-.07).translate(...carryCenter).attributes.position;
    geometry.translate(carryCenter.x, .235, carryCenter.z);
    const seated = position.clone();
    // Both morph deltas add to the rest position. At full seat, cancel
    // the carried shape and retract the cap inside the torso.
    for (let i = 0; i < position.count; i++) {
      seated.setXYZ(i, position.getX(i) - held.getX(i), position.getY(i) - held.getY(i) + .78,
        position.getZ(i) - held.getZ(i));
    }
    geometry.morphAttributes.position = [held, seated];
    hat.updateMorphTargets();
    hat.morphTargetDictionary = { carry: 0, seated: 1 };
    hat.morphTargetInfluences[0] = 1;
  } else {
    hat.rotation.x = .055;
    hat.scale.y = .95;
    hat.position.set(0, .782, .141);
  }
  return hat;
}

// Rounded, almost straight sides over the belly. Keep all lettering, stitches
// and panel edges on this same cross-section during the seated deformation.
function radii(y) {
  const waist = smoothstep(y, .24, .55);
  const shoulder = smoothstep(y, .64, .88);
  return [.706 + .05 * waist + .06 * shoulder, .422 + .14 * waist + .059 * shoulder];
}
function panel(y, a, lift = 0) {
  const [rx, rz] = radii(y);
  return [(rx + lift) * sin(a), y, (rz + lift) * cos(a)];
}
function hem(a) {
  return .243 + .044 * sin(a) ** 2;
}
function collar(a) {
  return .805 + .049 * sin(a) ** 2;
}

// Each repeat includes the two edges of a narrow navy pinstripe.
const repeat = [0, .23, .43, .57, .77];
const sides = 48 * repeat.length;
function angleAt(angle) {
  const index = Math.round(angle * sides / tau);
  return (Math.floor(index / repeat.length) + repeat[index % repeat.length]) * tau / 48;
}
function panelColor(triangle) {
  return Math.floor(triangle / 2) % repeat.length === 2 ? stripe : white;
}

function jerseyMesh(cubs) {
  const parts = new THREE.Group();
  const color = cubs ? panelColor : white;
  // Trousers tuck under a separate rolled hem.
  parts.add(outlined(shell(14, sides, (u, angle) => {
    const a = angleAt(angle);
    const r = sin(u * PI / 2);
    return [.608 * r * sin(a), .11 + .218 * (1 - cos(u * PI / 2)), .396 * r * cos(a)];
  }), color, .018));
  const suit = shell(24, sides, (u, angle) => {
    const a = angleAt(angle);
    const y = THREE.MathUtils.lerp(hem(a), collar(a), u);
    return panel(y, a);
  });
  const top = outlined(suit, color, .022);
  // Close the outline against the rim to prevent gaps at oblique angles.
  const hull = top.children[0].geometry.attributes.position;
  for (let i = hull.count - sides; i < hull.count; i++) hull.copyAt(i, suit.attributes.position, i);
  parts.add(top, piping(samples(120, (u) => panel(collar(u * tau), u * tau)), .014, true, '#917e79'));
  // Turn the cut edge in under the shirt, including when viewed from below.
  parts.add(mesh(shell(2, sides, (u, a) => panel(hem(a) - .003, a, -.17 * (1 - u))), '#c2bfbd'));
  parts.add(piping(samples(96, (u) => panel(hem(u * tau), u * tau)), .012, true, '#99837f'));
  for (let i = 0; i < 84; i++) {
    const line = samples(4, (u) => {
      const a = (i + .88 * u) * tau / 84;
      return panel(hem(a) + .043, a, .003);
    });
    parts.add(piping(line, .006, false, seam));
  }
  if (!cubs) {
    for (const a of [-.062, .062]) {
      parts.add(piping(samples(28, (u) => panel(.25 + .57 * u, a)), .006, false, seam));
    }
  }
  function embroidery(shape, color, lift, dx = 0, dy = 0) {
    patch(parts, shape, color, (x, y) => {
      x += dx;
      y += dy;
      const [rx, rz] = radii(y);
      return [x, y, rz * sqrt(1 - (x / rx) ** 2) + lift];
    });
  }
  if (cubs) cubsBadge(embroidery);
  else dodgersScript(embroidery, '#214383');
  backName(parts, cubs);
  return fabric(parts, (x, y, z) => {
    const shadow = .18 * smoothstep(y, .69, .83) + .24 * (1 - smoothstep(y, .18, .32));
    const fold = .04 * cos(22 * x + 4 * y) * smoothstep(Math.abs(x), .35, .64);
    return 1.02 - shadow - .34 * x * x - .09 * x + fold;
  });
}

function cubsBadge(embroider) {
  function badge(shape, color, lift) {
    embroider(shape.scale(1.22, 1.22, 1), color, lift, .39, .547);
  }
  badge(new THREE.RingGeometry(0, .135, 64, 10), navy, .004);
  badge(new THREE.RingGeometry(0, .104, 64, 8), white, .007);
  badge(letterC(.047, .087, .58), red, .01);
  for (const [offset, rows] of [
    [-4, ['101', '101', '101', '101', '111']],
    [0, ['110', '101', '110', '101', '110']],
    [4, ['111', '100', '111', '001', '111']],
  ]) {
    rows.forEach((row, j) => [...row].forEach((pixel, i) => {
      if (pixel === '1') badge(new THREE.PlaneGeometry(.012, .010)
        .translate(.024 + .011 * (offset + i - 1), .009 * (2 - j), 0), red, .012);
    }));
  }
}

// Each pair of digits encodes a point on a 4 × 6 lettering grid.
// Wrap the strokes around the shirt and arch the baseline across the back.
function backName(parts, cubs) {
  const letters = {
    H: ['0600', '4640', '0343'],
    A: ['002640', '1232'],
    C: ['46060040'],
    I: ['2620'],
    W: ['0600234046'],
    R: ['0600', '06464303', '2340'],
    E: ['46060040', '0333'],
  };
  for (const [i, letter] of [...'HACHIWARE'].entries()) {
    for (const path of letters[letter]) {
      for (let j = 2; j < path.length; j += 2) {
        const [x1, y1, x2, y2] = [...path.slice(j - 2, j + 2)].map(Number);
        const angle = Math.atan2((y2 - y1) * .025, (x2 - x1) * .016);
        const length = Math.hypot((y2 - y1) * .025, (x2 - x1) * .016);
        function pen(width, lift, color) {
          const bar = new THREE.PlaneGeometry(length + width, width, 6, 1).rotateZ(angle);
          patch(parts, bar, color, (u, v) => {
            const x = (i - 4) * .108 + ((x1 + x2) / 2 - 2) * .016 + u;
            const y = .472 + (y1 + y2) * .0125 - .31 * x * x + v;
            return panel(y, PI + Math.asin(x / radii(y)[0]), lift);
          });
        }
        if (cubs) pen(.037, .006, red);
        pen(.024, .011, navy);
      }
    }
  }
}

// The free paws hang close to the short sleeves. Only the Cubs right
// wrist bends forward to grip the rim of the cap at chest height.
function standingPaws(cubs, name) {
  const arms = new THREE.Group();
  const grip = name === 'capGrip';
  const sides = grip ? [-1] : name === 'standingPaws' ? [1] : [-1, 1];
  for (const side of sides) {
    const start = new THREE.Vector3(.66 * side, .724, grip ? .236 : .19);
    const end = grip ? new THREE.Vector3(-.466, -.204, -.146).add(carryCenter)
      : new THREE.Vector3(.772 * side, .587, .25);
    const axis = end.clone().sub(start);
    const length = axis.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    const sleeve = shell(24, 32, (u, a) => {
      const r = .113 - .023 * u;
      return [r * sin(a), u * length, r * cos(a)];
    }).applyQuaternion(q).translate(...start);
    const sleeveColor = (triangle) => Math.floor(triangle / 64) % 7 === 4 ? stripe : white;
    arms.add(outlined(sleeve, cubs ? sleeveColor : white, .016));
    const cuff = samples(24, (u) => new THREE.Vector3(.09 * sin(tau * u), 0, .09 * cos(tau * u))
      .applyQuaternion(q).add(end).toArray());
    arms.add(piping(cuff, .009, true, '#ae9c95'));
    const tip = grip ? new THREE.Vector3(-.405, -.146, .03).add(carryCenter)
      : new THREE.Vector3(.786 * side, .535, .268);
    mitten(arms, end.toArray(), tip.toArray(), .074, white, .016);
  }
  const pose = fabric(arms, (x, y, z) => .81 + .18 * cos(7 * (y - .76)) - .08 * x);
  pose.name = name;
  return pose;
}

for (const id of ['mlb-cubs', 'mlb-dodgers']) {
  const cubs = id === 'mlb-cubs';
  const head = cubs ? null : new THREE.Group();
  const body = new THREE.Group();
  const cap = baseballCap(cubs);
  // Pose meshes follow the head rigidly. Keep the gripping arm with the
  // prop so its wrist stays at the rim when the head turns.
  if (cubs) cap.add(standingPaws(true, 'capGrip'));
  (head ?? body).add(cap);
  const jersey = jerseyMesh(cubs);
  jersey.name = 'jersey';
  body.add(jersey);
  for (const [name, color] of [['sleeves', white], ['boots', navy]]) {
    const swatch = mesh(new THREE.BoxGeometry(.01, .01, .01), color);
    swatch.name = name;
    if (name === 'sleeves') {
      swatch.add(standingPaws(cubs, 'emptyPaws'));
      if (cubs) swatch.add(standingPaws(true, 'standingPaws'));
    }
    body.add(swatch);
  }
  await save(id, head, body, fabricExporter());
}
