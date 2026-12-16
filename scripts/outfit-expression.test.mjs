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
