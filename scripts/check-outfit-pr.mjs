import { execFileSync } from 'node:child_process';
import { MAX_MODEL_BYTES } from '../assets/outfit-glb.mjs';
import { MAX_METADATA_BYTES, validateSubmission } from './outfit-submission.mjs';

const [base, head, association] = process.argv.slice(2);
if (![base, head].every((sha) => /^[a-f0-9]{40}$/.test(sha))) throw new Error('需要完整的 Git commit SHA');
const git = (args, maxBuffer = 512 * 1024) => execFileSync('git', args, { maxBuffer });
const changes = git(['diff', '--no-renames', '--name-status', '-z', `${base}...${head}`, '--'])
  .toString().split('\0').slice(0, -1);

function readBlob(path, limit) {
  const tree = git(['ls-tree', head, '--', path]).toString();
  const object = /^100644 blob ([a-f0-9]{40})\t/.exec(tree)?.[1];
  if (!object || Number(git(['cat-file', '-s', object])) > limit) throw new Error(`文件类型或大小无效：${path}`);
  return git(['cat-file', 'blob', object], limit);
}

if (association === 'OWNER' && changes.every((value) => !value.startsWith('submissions/'))) {
  console.log('仓库所有者的维护变更，无投稿文件。');
} else {
  const files = changes.filter((_, index) => index % 2 === 1);
  const match = /^submissions\/(community-[a-z0-9-]{1,38})\/([1-9][0-9]{0,9})\//.exec(files[0] ?? '');
  if (!match || changes.length !== 4 || changes[0] !== 'A' || changes[2] !== 'A'
    || !files.includes(`${match[0]}model.glb`) || !files.includes(`${match[0]}outfit.json`)) {
    throw new Error('投稿 PR 只能新增同一装扮版本的 model.glb 和 outfit.json');
  }
  const [, id, versionText] = match;
  const version = Number(versionText);
  const previous = git(['ls-tree', base, '--', `submissions/${id}`]).toString().trim();
  const versions = previous
    ? git(['ls-tree', '--name-only', `${base}:submissions/${id}`]).toString().trim().split('\n').map(Number)
    : [];
  if (version !== Math.max(0, ...versions) + 1) throw new Error('首次投稿用版本 1，更新时使用目录中下一版本号');
  const { entry, info } = await validateSubmission(
    readBlob(`${match[0]}outfit.json`, MAX_METADATA_BYTES), readBlob(`${match[0]}model.glb`, MAX_MODEL_BYTES), id, version,
  );
  const market = JSON.parse(git(['show', `${base}:market.json`]));
  if (market.withdrawn.includes(id)) throw new Error('已下架的装扮需由维护者批准重新上架');
  console.log(`已校验 ${entry.id} v${entry.version} · ${info.anchors.join(' + ')} · SHA-256 ${entry.sha256}`);
}
