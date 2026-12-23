import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PNG } from 'pngjs';
import { digest, validateModel } from './outfit-submission.mjs';

const market = JSON.parse(await readFile(new URL('../market.json', import.meta.url)));
const guangdong = market.official.find((entry) => entry.id === 'guangdong');
const trainingModel = new URL(`../public/outfits/guangdong-${guangdong.version}.glb`, import.meta.url);
const maid = market.official.find((entry) => entry.id === 'halloween-maid');
const bytes = await readFile(new URL(`../public/outfits/${maid.id}-${maid.version}.glb`, import.meta.url));

test('the Halloween model carries the outfit face, holiday and seated dress', async () => {
  assert.equal(bytes.length, maid.bytes);
  assert.equal(digest(bytes), maid.sha256);
  assert.deepEqual(maid.holidayDates, [[10, 31]]);
  const info = await validateModel(bytes);
  assert.deepEqual(info.anchors, ['head', 'body']);
  assert.equal(info.expression, 'halloween');
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const body = gltf.nodes.find((node) => node.name === 'body');
  assert.ok(body.children.some((index) => gltf.meshes[gltf.nodes[index].mesh].extras?.targetNames.includes('seated')));
});

test('both existing wands and the Halloween syringe retract independently from clothing', async () => {
  for (const id of ['magical-charge', 'magical-power-up', 'halloween-maid']) {
    const entry = market.official.find((item) => item.id === id);
    const data = await readFile(new URL(`../public/outfits/${id}-${entry.version}.glb`, import.meta.url));
    const gltf = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    const body = gltf.nodes.find((node) => node.name === 'body');
    const parts = body.children.map((i) => gltf.nodes[i]);
    const prop = parts.find((node) => node.name === 'heldProp');
    assert.ok(prop && parts.some((node) => node !== prop && node.name !== 'sleeves'));
    const model = gltf.meshes[prop.mesh];
    assert.deepEqual(model.extras.targetNames, ['seated']);
    const position = gltf.accessors[model.primitives[0].attributes.POSITION];
    assert.ok(position.min[1] >= .54 && position.max[1] >= .78);
    if (id === 'halloween-maid') {
      const grips = prop.extras.grips;
      assert.equal(grips.length, 2);
      // Keep the left grip near its shoulder instead of reaching across the apron.
      assert.ok(grips[0][0] < -.25 && grips[0][0] > -.5 && grips[1][0] > .4);
      // The tips curl around the barrel and plunger, close to the chest.
      assert.ok(grips.every(([, , z]) => z > .85 && z < .98));
      assert.ok(grips.every((v) => v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) <= 2)));
    }
  }
});

function triples(bytes, gltf, index) {
  const length = bytes.readUInt32LE(12);
  // The official exporter writes tightly packed float triples in the GLB BIN chunk.
  const accessor = gltf.accessors[index];
  const view = gltf.bufferViews[accessor.bufferView];
  const offset = bytes.byteOffset + 28 + length + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  return new Float32Array(bytes.buffer, offset, accessor.count * 3);
}

function vertexData(bytes, gltf, attributes) {
  const xyz = triples(bytes, gltf, attributes.POSITION);
  const rgb = triples(bytes, gltf, attributes.COLOR_0);
  return { xyz, rgb };
}

test('both syringe paws share a cuff seam with the black sleeves', () => {
  const length = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + length));
  const paws = gltf.nodes.find((node) => node.name === 'standingPaws');
  const { attributes } = gltf.meshes[paws.mesh].primitives[0];
  const { xyz, rgb } = vertexData(bytes, gltf, attributes);
  const sleeves = new Set();
  const white = [];
  for (let i = 0; i < xyz.length; i += 3) {
    const point = xyz.subarray(i, i + 3);
    if (rgb[i] < .03) sleeves.add(point.join());
    if (rgb[i] > .9) white.push(point);
  }
  const grips = gltf.nodes.find((node) => node.name === 'heldProp').extras.grips;
  for (const [x, y, z] of grips) {
    assert.ok(white.some(([px, py, pz]) => Math.hypot(px - x, py - y, pz - z) < .001));
  }
  assert.ok(white.every(([x, , z]) => Math.abs(x) > .22 && z < 1.04));
  // The colour split duplicates the vertices along each ring. A detached
  // mitten or a missing sleeve colour would leave no matching coordinates.
  const seam = white.filter((point) => sleeves.has(point.join()));
  for (const side of [-1, 1]) {
    assert.equal(seam.filter(([x]) => x * side > 0).length, 24);
  }
});

test('each dress provides separate held and empty standing poses under the sleeve swatch', async () => {
  for (const id of ['magical-charge', 'magical-power-up', 'halloween-maid', 'guangdong']) {
    const entry = market.official.find((item) => item.id === id);
    const data = await readFile(new URL(`../public/outfits/${id}-${entry.version}.glb`, import.meta.url));
    assert.equal(data.length, entry.bytes);
    assert.equal(digest(data), entry.sha256);
    await validateModel(data);
    const gltf = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    const body = gltf.nodes.find((node) => node.name === 'body');
    const sleeves = body.children.map((i) => gltf.nodes[i]).find((node) => node.name === 'sleeves');
    const poses = sleeves.children.map((i) => gltf.nodes[i]);
    assert.deepEqual(poses.map((node) => node.name).sort(), ['emptyPaws', 'standingPaws']);
    assert.notEqual(poses[0].mesh, poses[1].mesh);
    for (const pose of poses) {
      assert.ok(!pose.children?.length);
      const model = gltf.meshes[pose.mesh];
      assert.ok(model.extras.targetNames.includes('seated'));
      assert.ok(gltf.accessors[model.primitives[0].attributes.POSITION].count > 0);
    }
  }
});

test('pajamas keep the default face and hand off the short sleeves to the live paws', async () => {
  const entry = market.official.find((item) => item.id === 'pajamas');
  const data = await readFile(new URL(`../public/outfits/pajamas-${entry.version}.glb`, import.meta.url));
  assert.equal(data.length, entry.bytes);
  assert.equal(digest(data), entry.sha256);
  const info = await validateModel(data);
  assert.deepEqual(info.anchors, ['head', 'body']);
  assert.equal(info.expression, undefined);

  const gltf = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
  const body = gltf.nodes.find((node) => node.name === 'body');
  const parts = body.children.map((index) => gltf.nodes[index]);
  const sleeves = parts.find((node) => node.name === 'sleeves');
  const boots = parts.find((node) => node.name === 'boots');
  function fabric(part) {
    const { material } = gltf.meshes[part.mesh].primitives[0];
    return gltf.materials[material].pbrMetallicRoughness.baseColorFactor;
  }
  assert.ok(fabric(sleeves));
  assert.deepEqual(fabric(sleeves), fabric(boots));
  const paws = sleeves.children.map((index) => gltf.nodes[index]).find((node) => node.name === 'emptyPaws');
  assert.deepEqual(gltf.meshes[paws.mesh].extras.targetNames, ['seated']);
});

test('mlb-dodgers keeps free paws short and the cap clear of the jersey', async () => {
  const entry = market.official.find((item) => item.id === 'mlb-dodgers');
  const data = await readFile(new URL(`../public/outfits/${entry.id}-${entry.version}.glb`, import.meta.url));
  assert.equal(data.length, entry.bytes);
  assert.equal(digest(data), entry.sha256);
  const info = await validateModel(data);
  assert.deepEqual(info.anchors, ['head', 'body']);
  assert.equal(info.expression, undefined);

  const gltf = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
  assert.deepEqual(gltf.images.map((image) => image.mimeType), ['image/png']);
  const body = gltf.nodes.find((node) => node.name === 'body');
  const parts = body.children.map((index) => gltf.nodes[index]);
  const sleeves = parts.find((node) => node.name === 'sleeves');
  const boots = parts.find((node) => node.name === 'boots');
  const poses = sleeves.children.map((index) => gltf.nodes[index]);
  const prop = parts.find((node) => node.name === 'heldProp');
  assert.equal(prop, undefined);
  assert.equal(poses.some((pose) => pose.name === 'standingPaws'), false);
  const suit = parts.find((node) => node !== sleeves && node !== boots && node !== prop);
  function bounds(node) {
    return gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION];
  }
  for (const pose of poses) {
    const { xyz } = vertexData(data, gltf, gltf.meshes[pose.mesh].primitives[0].attributes);
    for (const side of [-1, 1]) {
      let lowest = Infinity;
      for (let i = 0; i < xyz.length; i += 3) {
        if (side * xyz[i] > .72) lowest = Math.min(lowest, xyz[i + 1]);
      }
      assert.ok(lowest > .41 && lowest < .49, pose.name + ' should hang above the hem');
    }
  }
  for (const { mesh } of [suit, ...poses]) {
    const model = gltf.meshes[mesh];
    assert.deepEqual(model.extras.targetNames, ['seated']);
    const { attributes, material } = model.primitives[0];
    assert.ok(Number.isInteger(attributes.TEXCOORD_0));
    assert.equal(gltf.materials[material].pbrMetallicRoughness.baseColorTexture.index, 0);
  }
  // The jersey has a front logo and back lettering.
  function hasBlue(part, at) {
    const { xyz, rgb } = vertexData(data, gltf, gltf.meshes[part.mesh].primitives[0].attributes);
    for (let i = 0; i < xyz.length; i += 3) {
      if (rgb[i + 2] > rgb[i] && at(xyz[i + 2], xyz[i + 1])) return true;
    }
    return false;
  }
  assert.ok(hasBlue(suit, (z) => z > 0));
  assert.ok(hasBlue(suit, (z, y) => z < 0 && y > .45));
  const { material } = gltf.meshes[boots.mesh].primitives[0];
  const [r, g, b] = gltf.materials[material].pbrMetallicRoughness.baseColorFactor;
  assert.ok(b > g && g > r);
});

test('ordinary accessories keep the default face', async () => {
  const pin = await readFile(new URL('../skills/hachiware-outfit/assets/star-pin.glb', import.meta.url));
  assert.equal((await validateModel(pin)).expression, undefined);
});

test('reject unsupported presets and misplaced face extras at submission time', async () => {
  // Equal-length edits keep GLB offsets and geometry intact.
  const invalid = Buffer.from(bytes);
  invalid.write('halloweeX', invalid.indexOf('halloween'));
  await assert.rejects(validateModel(invalid), /hachiwareExpression/);
  const swapped = Buffer.from(bytes);
  swapped.write('"body"', bytes.indexOf('"head"'));
  swapped.write('"head"', bytes.indexOf('"body"'));
  await assert.rejects(validateModel(swapped), /head 根节点/);
});

test('Guangdong packs independent face layers and a full-height two-paw dummy', async () => {
  const data = await readFile(trainingModel);
  assert.equal((await validateModel(data)).expression, 'custom');
  const length = data.readUInt32LE(12);
  const gltf = JSON.parse(data.toString('utf8', 20, 20 + length));
  const atlas = gltf.nodes.find((node) => node.name === 'faceAtlas');
  const { material } = gltf.meshes[atlas.mesh].primitives[0];
  const texture = gltf.materials[material].pbrMetallicRoughness.baseColorTexture.index;
  const view = gltf.bufferViews[gltf.images[gltf.textures[texture].source].bufferView];
  const start = 28 + length + (view.byteOffset ?? 0);
  // GLTFExporter zero-pads buffer views to a four-byte boundary.
  const image = data.subarray(start, start + view.byteLength);
  const png = PNG.sync.read(image.subarray(0, image.lastIndexOf('IEND') + 8));
  assert.equal(png.width, 1024);
  assert.equal(png.height, 1024);
  const alpha = (x, y) => png.data[(y * 2 * png.width + x * 2) * 4 + 3];
  for (const x of [164, 348]) {
    assert.equal(alpha(x, 96), 0);
    assert.equal(alpha(x, 352), 255);
  }
  assert.equal(alpha(256, 158), 255);
  assert.equal(alpha(256, 411), 0);
  const prop = gltf.nodes.find((node) => node.name === 'heldProp');
  const model = gltf.meshes[prop.mesh];
  assert.deepEqual(model.extras.targetNames, ['impactLeft', 'impactRight', 'seated']);
  const head = gltf.nodes.find((node) => node.name === 'head');
  const { offset, eyeOffset, cycle } = head.extras.hachiwarePerformance;
  assert.deepEqual(offset, [0, 13]);
  assert.deepEqual(eyeOffset, [0, 10]);
  assert.equal(cycle[0].face, 'auto');
  const round = cycle.slice(1);
  assert.ok(round.every((step) => step.face === 'custom'));
  assert.ok(!round[0].pose && round[0].seconds > 0, 'switch expressions before drawing the first paw');
  const strikes = round.slice(1);
  assert.ok(strikes.reduce((seconds, step) => seconds + step.seconds, 0) >= 5);
  assert.deepEqual(strikes.filter((step) => step.pose?.startsWith('impact')).map((step) => step.pose),
    ['impactLeft', 'impactRight', 'impactLeft', 'impactRight', 'impactLeft', 'impactRight']);
  const paws = gltf.nodes.find((node) => node.name === 'standingPaws');
  assert.deepEqual(gltf.meshes[paws.mesh].extras.targetNames,
    ['drawLeft', 'impactLeft', 'drawRight', 'impactRight', 'seated']);
  const bounds = gltf.accessors[model.primitives[0].attributes.POSITION];
  assert.ok(bounds.min[1] < .2 && bounds.max[1] > .95 && bounds.max[1] < 1.01);
  const [left, right] = prop.extras.grips;
  assert.ok(left[0] < -.4 && right[0] > .25 && right[1] > left[1]);
  const invalid = Buffer.from(data);
  invalid.write('lostAtlas', invalid.indexOf('faceAtlas'));
  await assert.rejects(validateModel(invalid), /faceAtlas/);
  const rectangular = Buffer.from(data);
  rectangular.writeUInt32BE(512, start + 16);
  await assert.rejects(validateModel(rectangular), /faceAtlas/);
});

test('reject invalid placement, expression timing and unknown outfit morphs', async () => {
  const data = await readFile(trainingModel);
  for (const [from, to, error] of [
    ['"eyeOffset":[0,10]', '"eyeOffset":[0,99]', /偏移/],
    ['"seconds":4.5', '"seconds":0.0', /轮换/],
    ['"pose":"drawLeft"', '"pose":"lostLeft"', /专属动作/],
  ]) {
    const invalid = Buffer.from(data);
    const i = invalid.indexOf(from);
    assert.ok(i > 0);
    invalid.write(to, i);
    await assert.rejects(validateModel(invalid), error);
  }
});
