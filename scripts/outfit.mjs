import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_MODEL_BYTES } from '../assets/outfit-glb.mjs';
import { digest, readBounded, readSubmission, validateSubmission } from './outfit-submission.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const repository = 'keyu98/chiikawa-hachiware';
const [command, directory, ...args] = process.argv.slice(2);
const git = (cwd, ...params) => execFileSync('git', params, { cwd, encoding: 'utf8' }).trim();
const gh = (...params) => execFileSync('gh', params, { encoding: 'utf8' }).trim();

function disclose({ entry, info, confirmation }) {
  console.log([
    `公开装扮：${entry.name}（${entry.id} v${entry.version}，${entry.bytes} bytes，${info.anchors.join(' + ')}）`,
    `待机表情：${info.expression ?? '原版'}`,
    `公开署名：${entry.author}`,
    `素材来源：${entry.assetSource}`,
    `分发授权：${entry.license}`,
    `主题：${entry.tags.join('、')}`,
    `模型 SHA-256：${entry.sha256}`,
    `本次确认值：${confirmation}`,
    'GitHub fork、模型文件、元数据和 PR 会在投稿时公开。请先试穿，再明确确认以上内容。',
  ].join('\n'));
}

async function prepare(out, [file, metadata]) {
  if (!file || !metadata) throw new Error('用法：prepare <草稿目录> <模型.glb> <元数据.json>');
  const [model, details] = await Promise.all([
    readBounded(file, MAX_MODEL_BYTES),
    readBounded(metadata, 8192).then(JSON.parse),
  ]);
  const raw = Buffer.from(JSON.stringify({ ...details, rigVersion: 1, bytes: model.length, sha256: digest(model) }, null, 2) + '\n');
  const draft = await validateSubmission(raw, model);
  await mkdir(out, { recursive: false });
  await writeFile(join(out, 'model.glb'), model, { flag: 'wx' });
  await writeFile(join(out, 'outfit.json'), raw, { flag: 'wx' });
  disclose(draft);
}

function openBrowser(url) {
  const [opener, ...params] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32'
    ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url] : ['xdg-open', url];
  const browser = spawn(opener, params, { stdio: 'ignore' });
  browser.on('error', () => {}); // The terminal prints the same loopback URL for manual opening.
  browser.unref();
}

async function preview(draft) {
  const { createServer } = await import('../vendor/kurocat/node_modules/vite/dist/node/index.js');
  const token = randomBytes(16).toString('hex');
  const route = `/__outfit_preview/${token}.glb`;
  const vite = await createServer({
    root,
    server: { host: '127.0.0.1', port: 4173 },
    plugins: [{
      name: 'hachiware-local-preview',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.method !== 'GET' || request.url !== route) return next();
          response.setHeader('Content-Type', 'model/gltf-binary');
          response.setHeader('Cache-Control', 'no-store');
          response.end(draft.model);
        });
      },
    }],
  });
  try {
    await vite.listen();
    const url = `http://127.0.0.1:${vite.httpServer.address().port}/outfits.html?local-preview=${token}`;
    disclose(draft);
    console.log(`本地试穿：${url}\n按 Ctrl+C 关闭预览服务。`);
    if (!args.includes('--no-open')) openBrowser(url);
    await new Promise((onStop) => {
      process.once('SIGINT', onStop);
      process.once('SIGTERM', onStop);
    });
  } finally {
    await vite.close();
  }
}

async function submit(draft) {
  const [confirmFlag, confirmation, userFlag, user] = args;
  if (args.length !== 4 || confirmFlag !== '--confirm' || confirmation !== draft.confirmation
    || userFlag !== '--github-user' || !/^[a-z\d][a-z\d-]{0,38}$/i.test(user ?? '')) {
    throw new Error('需用试穿时的确认值和明确批准的 GitHub 用户。模型或元数据有变更时，请重新试穿并确认。');
  }
  const { entry, model, raw } = draft;
  const account = gh('api', 'user', '--jq', '.login');
  if (account.toLowerCase() !== user.toLowerCase()) throw new Error(`当前 gh 登录为 ${account}，请切换到已确认的账号`);
  if (account.toLowerCase() === 'keyu98') throw new Error('请使用拥有投稿 fork 的投稿人账号');
  const fork = `${account}/chiikawa-hachiware`;
  const branch = `outfit/${entry.id}-v${entry.version}-${confirmation.slice(0, 12)}`;
  const title = `投稿装扮 ${entry.name}（${entry.id} v${entry.version}）`;
  const cwd = await mkdtemp(join(tmpdir(), 'hachiware-outfit-'));
  try {
    const prArgs = ['--repo', repository, '--head', `${account}:${branch}`];
    const existing = gh('pr', 'list', ...prArgs, '--state', 'open', '--base', 'main', '--json', 'url', '--jq', '.[0].url // empty');
    git(cwd, 'clone', '--no-tags', '--single-branch', '--branch', 'main', `https://github.com/${repository}.git`, '.');
    const market = JSON.parse(await readFile(join(cwd, 'market.json')));
    if (market.withdrawn.includes(entry.id)) throw new Error('该装扮已下架，请先联系维护者');
    const previous = await readdir(join(cwd, 'submissions', entry.id)).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    if (entry.version !== Math.max(0, ...previous.map(Number)) + 1) throw new Error('版本号已变更，请更新元数据并重新确认');
    git(cwd, 'switch', '-c', branch);
    const path = join('submissions', entry.id, String(entry.version));
    await mkdir(join(cwd, path), { recursive: true });
    await writeFile(join(cwd, path, 'model.glb'), model);
    await writeFile(join(cwd, path, 'outfit.json'), raw);
    git(cwd, '-c', `user.name=${account}`, '-c', `user.email=${account}@users.noreply.github.com`, 'add', '--', path);
    git(cwd, '-c', `user.name=${account}`, '-c', `user.email=${account}@users.noreply.github.com`, 'commit', '-m', title);
    gh('repo', 'fork', repository, '--clone=false', '--remote=false');
    if (gh('api', `repos/${fork}`, '--jq', '.parent.full_name') !== repository) {
      throw new Error(`无法确认 ${fork} 是装扮仓库的 fork`);
    }
    const remote = `https://github.com/${fork}.git`;
    const credential = ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'];
    const upstream = git(cwd, ...credential, 'ls-remote', '--heads', remote, branch);
    if (!upstream) {
      git(cwd, ...credential, 'push', remote, `HEAD:refs/heads/${branch}`);
    } else {
      git(cwd, ...credential, 'fetch', '--no-tags', remote, branch);
      const repositoryPath = path.replaceAll('\\', '/');
      const remoteEntry = git(cwd, 'rev-parse', `FETCH_HEAD:${repositoryPath}`);
      const localEntry = git(cwd, 'rev-parse', `HEAD:${repositoryPath}`);
      const changes = git(cwd, 'diff', '--no-renames', '--name-status', 'origin/main...FETCH_HEAD').split('\n');
      if (remoteEntry !== localEntry || changes.length !== 2
        || !changes.includes(`A\t${repositoryPath}/model.glb`)
        || !changes.includes(`A\t${repositoryPath}/outfit.json`)) {
        throw new Error('投稿分支内容已变更，请检查已有 fork 分支');
      }
    }
    if (existing) {
      console.log(existing);
      return;
    }
    const body = join(cwd, '.git', 'outfit-pr.md');
    await writeFile(body, [
      '本次投稿已确认公开分发。模型及元数据从 PR 提交起即公开。',
      '',
      `- 装扮 \`${entry.id}\` v${entry.version}`,
      `- 模型 SHA-256 \`${entry.sha256}\``,
      '- 请在实机验收站姿、坐姿打字和旋转，并核对 outfit.json 中的署名、素材来源与分发授权。',
    ].join('\n'));
    console.log(gh('pr', 'create', ...prArgs, '--base', 'main', '--title', title, '--body-file', body));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

try {
  if (!directory || !['prepare', 'inspect', 'preview', 'submit'].includes(command)) {
    throw new Error('用法：node scripts/outfit.mjs prepare|inspect|preview|submit <草稿目录> …');
  }
  const path = resolve(directory);
  if (command === 'prepare') await prepare(path, args);
  else {
    const draft = await readSubmission(path);
    if (command === 'inspect') disclose(draft);
    if (command === 'preview') await preview(draft);
    if (command === 'submit') await submit(draft);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
