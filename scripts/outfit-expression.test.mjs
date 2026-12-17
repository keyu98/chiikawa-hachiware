import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { digest, validateModel } from './outfit-submission.mjs';

const market = JSON.parse(await readFile(new URL('../market.json', import.meta.url)));
const maid = market.official.find((entry) => entry.id === 'halloween-maid');
const bytes = await readFile(new URL(`../public/outfits/${maid.id}-${maid.version}.glb`, import.meta.url));

test('the Halloween model carries the idle face, holiday and seated dress', async () => {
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
      assert.ok(Math.abs(grips[0][0]) < .1 && grips[1][0] > .4);
      assert.ok(grips[0][2] > grips[1][2]);
      assert.ok(grips.every((v) => v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) <= 2)));
    }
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
