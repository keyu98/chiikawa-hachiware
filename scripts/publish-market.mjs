import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkText, digest, readSubmission, validTags } from './outfit-submission.mjs';
import { MAX_SPEECH_BYTES, parseSpeechPackBytes, speechPackFileName, validSpeechOutfitId } from './speech-pack.mjs';

const [output, targetsFile] = process.argv.slice(2);
if (!output || !targetsFile) throw new Error('用法：node scripts/publish-market.mjs dist/outfits thumbnail-targets.json');
const { official, withdrawn } = JSON.parse(await readFile('market.json', 'utf8'));
const entries = [];
const targets = [];
const hidden = new Set(withdrawn);
await mkdir(output, { recursive: true });
for (const asset of await readdir(output)) {
  const id = /^(.*)-[1-9][0-9]*\.(?:glb|png)$/.exec(asset)?.[1];
  if (hidden.has(id)) await rm(join(output, asset));
}

for (const entry of official) {
  if (!checkText(entry.author, 64) || !validTags(entry.tags) || !/^\d{4}-\d\d-\d\d$/.test(entry.publishedAt)) {
    throw new Error(`缺少桌宠原作者的装扮发布信息：${entry.id}`);
  }
  const file = `${entry.id}-${entry.version}.glb`;
  const bytes = await readFile(join('public/outfits', file));
  if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256) throw new Error(`装扮校验失败：${file}`);
  if (entry.thumbnail) await readFile(join('public/outfits', file.replace(/\.glb$/, '.png')));
  if (!hidden.has(entry.id)) entries.push({ ...entry, source: 'official' });
}

const ids = await readdir('submissions').catch((error) => {
  if (error.code === 'ENOENT') return [];
  throw error;
});
for (const id of ids) {
  const directory = join('submissions', id);
  const versions = (await readdir(directory)).sort((a, b) => Number(a) - Number(b));
  let current;
  for (const version of versions) {
    const dir = join(directory, version);
    const { entry } = await readSubmission(dir);
    if (entry.id !== id || String(entry.version) !== version) throw new Error(`投稿目录与元数据不一致：${dir}`);
    if (hidden.has(id)) continue;
    const publishedAt = execFileSync('git', ['log', '--first-parent', '--diff-filter=A', '-1', '--format=%cs', '--',
      `${dir}/outfit.json`], { encoding: 'utf8' }).trim();
    if (!/^\d{4}-\d\d-\d\d$/.test(publishedAt)) throw new Error(`装扮须来自已提交的发布版本：${dir}`);
    const published = { ...entry, publishedAt, source: 'community', thumbnail: true };
    await copyFile(join(dir, 'model.glb'), join(output, `${id}-${version}.glb`));
    targets.push(published);
    current = published;
  }
  if (current) entries.push(current);
}

const speechSource = join('public/outfits', 'speech');
const speechOutput = join(output, 'speech');
await rm(speechOutput, { recursive: true, force: true });
await mkdir(speechOutput, { recursive: true });
const officialIds = new Set(entries.map((entry) => entry.id));
const speechCandidates = new Map();
for (const file of await readdir(speechSource).catch((error) => {
  if (error.code === 'ENOENT') return [];
  throw error;
})) {
  const match = /^([a-z0-9-]+)-([1-9][0-9]*)\.json$/.exec(file);
  if (!match || !validSpeechOutfitId(match[1]) || !officialIds.has(match[1])) {
    throw new Error(`台词包文件名或对应装扮无效：${file}`);
  }
  const version = Number(match[2]);
  const id = match[1];
  if (version > 0xffffffff) throw new Error(`台词包版本号超出范围：${file}`);
  if (!speechCandidates.has(id) || speechCandidates.get(id).version < version) {
    speechCandidates.set(id, { id, version, file });
  }
}
const speechPacks = {};
for (const id of [...speechCandidates.keys()].sort()) {
  const { version, file } = speechCandidates.get(id);
  const bytes = await readFile(join(speechSource, file));
  if (bytes.length > MAX_SPEECH_BYTES) throw new Error(`台词包文件过大：${file}`);
  parseSpeechPackBytes(bytes);
  await writeFile(join(speechOutput, file), bytes);
  speechPacks[id] = { version, sha256: digest(bytes), bytes: bytes.length };
}

entries.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
const catalog = JSON.stringify({ schemaVersion: 2, outfits: entries }) + '\n';
if (entries.length > 500 || Buffer.byteLength(catalog) > 512 * 1024) throw new Error('装扮目录超出 500 条或 512 KiB');
await Promise.all([
  writeFile(join(output, 'index.json'), catalog),
  writeFile(join(speechOutput, 'index.json'), JSON.stringify({ schemaVersion: 1, packs: speechPacks }) + '\n'),
  writeFile(targetsFile, JSON.stringify(targets)),
]);
console.log(`目录已生成：${entries.length} 套，${Object.keys(speechPacks).length} 个专属台词包`);
