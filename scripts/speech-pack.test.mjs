import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { MAX_SPEECH_BYTES, parseSpeechPackBytes, validateSpeechPack } from './speech-pack.mjs';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function validPack() {
  return {
    schemaVersion: 1,
    scenes: [{
      scene: 'fishCatch',
      priority: 20,
      cooldownSec: 5,
      durationSec: 3,
      condition: { rarity: '稀有', count: 2, lucky: true },
      lines: [{ text: '好耶！{fish}！', weight: 2 }, { text: '再来一条！', weight: 1 }],
    }],
  };
}

test('guangdong official speech pack is valid and overrides several scenes', async () => {
  const bytes = await readFile('public/outfits/speech/guangdong-2.json');
  const pack = parseSpeechPackBytes(bytes);
  assert.deepEqual(pack.scenes.map(({ scene }) => scene), [
    'fishCatch', 'fishCatchRare', 'holiday', 'sleep', 'idle', 'pat', 'wake', 'photo', 'outfitAction', 'cross',
  ]);
  assert.equal(pack.scenes[1].condition.rarity, '稀有');
});

test('speech pack validation accepts weights and conditions and rejects malformed packs', () => {
  validateSpeechPack(validPack());
  const bad = [
    { ...validPack(), schemaVersion: 2 },
    { ...validPack(), extra: true },
    { ...validPack(), scenes: [] },
    { ...validPack(), scenes: [...validPack().scenes, { ...validPack().scenes[0] }] },
    { ...validPack(), scenes: [{ ...validPack().scenes[0], priority: -1 }] },
    { ...validPack(), scenes: [{ ...validPack().scenes[0], cooldownSec: Number.NaN }] },
    { ...validPack(), scenes: [{ ...validPack().scenes[0], durationSec: 100 }] },
    { ...validPack(), scenes: [{ ...validPack().scenes[0], lines: [{ text: 'a', weight: 0 }] }] },
    { ...validPack(), scenes: [{ ...validPack().scenes[0], lines: [{ text: '换行\n不行' }] }] },
    { ...validPack(), scenes: [{ ...validPack().scenes[0], condition: { rarity: ['稀有'] } }] },
    { ...validPack(), scenes: [{ ...validPack().scenes[0], condition: { 'bad key': 1 } }] },
  ];
  for (const item of bad) assert.throws(() => validateSpeechPack(item));
  const oversized = Buffer.alloc(MAX_SPEECH_BYTES + 1, 0x61);
  assert.throws(() => parseSpeechPackBytes(oversized));
});

test('publish-market emits separate speech manifest and files without changing outfit catalog schema', async () => {
  const out = await mkdtemp(join(tmpdir(), 'hachiware-publish-test-'));
  try {
    const targets = join(out, 'targets.json');
    const dist = join(out, 'dist');
    execFileSync(process.execPath, ['scripts/publish-market.mjs', dist, targets], { stdio: 'pipe' });
    const catalog = JSON.parse(await readFile(join(dist, 'index.json'), 'utf8'));
    const guangdong = catalog.outfits.find(({ id }) => id === 'guangdong');
    assert.ok(guangdong);
    assert.equal(guangdong.speech, undefined, 'main outfit catalog entries stay unchanged for older clients');
    assert.ok(catalog.outfits.every((entry) => !('speech' in entry)));
    assert.equal((await readdir(dist)).filter((file) => file.endsWith('.json')).join(','), 'index.json');

    const speechIndex = JSON.parse(await readFile(join(dist, 'speech', 'index.json'), 'utf8'));
    assert.equal(speechIndex.schemaVersion, 1);
    assert.deepEqual(Object.keys(speechIndex.packs), ['guangdong']);
    const spec = speechIndex.packs.guangdong;
    assert.equal(spec.version, 2);
    const published = await readFile(join(dist, 'speech', `guangdong-${spec.version}.json`));
    assert.equal(spec.bytes, published.length);
    assert.equal(spec.sha256, digest(published));
    assert.equal(published.toString('utf8'), await readFile('public/outfits/speech/guangdong-2.json', 'utf8'));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
