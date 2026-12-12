import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkText, digest, readSubmission, validTags } from './outfit-submission.mjs';

const [output, targetsFile] = process.argv.slice(2);
if (!output || !targetsFile) throw new Error('用法：node scripts/publish-market.mjs dist/outfits thumbnail-targets.json');
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const legacy = await json('public/outfits/index.json');
const { official, withdrawn } = await json('market.json');
const entries = [];
const targets = [];
const hidden = new Set(withdrawn);
await mkdir(output, { recursive: true });
for (const asset of await readdir(output)) {
  const id = /^(.*)-[1-9][0-9]*\.(?:glb|png)$/.exec(asset)?.[1];
  if (hidden.has(id)) await rm(join(output, asset));
}

for (const entry of legacy.outfits) {
  const metadata = official[entry.id];
  if (!checkText(metadata?.author, 64) || !validTags(metadata.tags) || !/^\d{4}-\d\d-\d\d$/.test(metadata.publishedAt)) {
    throw new Error(`缺少桌宠原作者的装扮发布信息：${entry.id}`);
  }
  const file = `${entry.id}-${entry.version}.glb`;
  const bytes = await readFile(join('public/outfits', file));
  if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256) throw new Error(`装扮校验失败：${file}`);
  if (entry.thumbnail) await readFile(join('public/outfits', file.replace(/\.glb$/, '.png')));
  if (!hidden.has(entry.id)) entries.push({ ...entry, ...metadata, source: 'official' });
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

function encodedCatalog(schemaVersion, outfits) {
  return JSON.stringify({ schemaVersion, outfits }) + '\n';
}

entries.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
const v2 = encodedCatalog(2, entries);
if (entries.length > 500 || Buffer.byteLength(v2) > 512 * 1024) throw new Error('装扮目录超出 500 条或 512 KiB');
const v1 = [];
const legacyOrder = entries.filter((outfit) => outfit.source === 'official')
  .concat(entries.filter((outfit) => outfit.source === 'community'));
for (const { id, name, version, rigVersion, bytes, sha256, thumbnail, holidayDates } of legacyOrder) {
  if (v1.length >= 128) break;
  const entry = { id, name, version, rigVersion, bytes, sha256, thumbnail, holidayDates };
  if (Buffer.byteLength(encodedCatalog(1, [...v1, entry])) > 64 * 1024) break;
  v1.push(entry);
}
await Promise.all([
  writeFile(join(output, 'index.json'), encodedCatalog(1, v1)),
  writeFile(join(output, 'index-v2.json'), v2),
  writeFile(targetsFile, JSON.stringify(targets)),
]);
console.log(`目录已生成：v1 ${v1.length} 套，v2 ${entries.length} 套`);
