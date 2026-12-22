import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { digest, validateModel } from './outfit-submission.mjs';

const market = JSON.parse(await readFile(new URL('../market.json', import.meta.url)));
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

function vertexData(bytes, gltf, attributes) {
  const length = bytes.readUInt32LE(12);
  // The official exporter writes tightly packed float triples in the GLB BIN chunk.
  function triples(index) {
    const accessor = gltf.accessors[index];
    const view = gltf.bufferViews[accessor.bufferView];
    const offset = bytes.byteOffset + 28 + length + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return new Float32Array(bytes.buffer, offset, accessor.count * 3);
  }
  const xyz = triples(attributes.POSITION);
  const rgb = triples(attributes.COLOR_0);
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
  for (const id of ['magical-charge', 'magical-power-up', 'halloween-maid']) {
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
      assert.deepEqual(model.extras.targetNames, ['seated']);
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

for (const id of ['mlb-cubs', 'mlb-dodgers']) {
  test(id + ' keeps both paws down and the cap clear of the jersey', async () => {
    const entry = market.official.find((item) => item.id === id);
    const data = await readFile(new URL(`../public/outfits/${entry.id}-${entry.version}.glb`, import.meta.url));
    assert.equal(data.length, entry.bytes);
    assert.equal(digest(data), entry.sha256);
    const info = await validateModel(data);
    const cubs = id === 'mlb-cubs';
    assert.deepEqual(info.anchors, cubs ? ['body'] : ['head', 'body']);
    assert.equal(info.expression, undefined);

    const gltf = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    assert.deepEqual(gltf.images.map((image) => image.mimeType), ['image/png']);
    const body = gltf.nodes.find((node) => node.name === 'body');
    const parts = body.children.map((index) => gltf.nodes[index]);
    const sleeves = parts.find((node) => node.name === 'sleeves');
    const boots = parts.find((node) => node.name === 'boots');
    const poses = sleeves.children.map((index) => gltf.nodes[index]);
    const paws = poses.find((node) => node.name === 'emptyPaws');
    const prop = parts.find((node) => node.name === 'heldProp');
    assert.equal(Boolean(prop), cubs);
    assert.equal(poses.some((pose) => pose.name === 'standingPaws'), cubs);
    const suit = parts.find((node) => node !== sleeves && node !== boots && node !== prop);
    function bounds(node) {
      return gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION];
    }
    if (cubs) {
      const cap = bounds(prop);
      // No part of the cap reaches the jersey or enters the neck blend.
      assert.ok(cap.max[0] < bounds(suit).min[0]);
      assert.ok(cap.min[1] > 0 && cap.max[1] <= .62);
    }
    for (const pose of poses) {
      const { xyz } = vertexData(data, gltf, gltf.meshes[pose.mesh].primitives[0].attributes);
      for (const side of [-1, 1]) {
        let lowest = Infinity;
        for (let i = 0; i < xyz.length; i += 3) {
          if (side * xyz[i] > .72) lowest = Math.min(lowest, xyz[i + 1]);
        }
        assert.ok(lowest > .24 && lowest < .35, pose.name + ' should reach the hem on both sides');
      }
    }
    for (const { mesh } of [suit, ...poses, ...(prop ? [prop] : [])]) {
      const model = gltf.meshes[mesh];
      assert.deepEqual(model.extras.targetNames, ['seated']);
      const { attributes, material } = model.primitives[0];
      assert.ok(Number.isInteger(attributes.TEXCOORD_0));
      assert.equal(gltf.materials[material].pbrMetallicRoughness.baseColorTexture.index, 0);
    }
    // Both jerseys have a front logo and back lettering. Only the Cubs
    // pinstripes continue below the name and onto the sleeves.
    function hasBlue(part, at) {
      const { xyz, rgb } = vertexData(data, gltf, gltf.meshes[part.mesh].primitives[0].attributes);
      for (let i = 0; i < xyz.length; i += 3) {
        if (rgb[i + 2] > rgb[i] && at(xyz[i + 2], xyz[i + 1])) return true;
      }
      return false;
    }
    assert.ok(hasBlue(suit, (z) => z > 0));
    assert.ok(hasBlue(suit, (z, y) => z < 0 && y > .45));
    assert.equal(hasBlue(suit, (z, y) => z < 0 && y < .36), cubs);
    assert.equal(hasBlue(paws, () => true), cubs);
    const { material } = gltf.meshes[boots.mesh].primitives[0];
    const [r, g, b] = gltf.materials[material].pbrMetallicRoughness.baseColorFactor;
    assert.ok(b > g && g > r);
  });
}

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
