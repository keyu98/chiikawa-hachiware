// Run after the Pages build and publish-market.mjs. Pass a generated local .glb and an optional screenshot path.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { basename, dirname, join } from 'node:path';
import { chromium } from '../vendor/kurocat/node_modules/playwright/index.mjs';
import { preview } from '../vendor/kurocat/node_modules/vite/dist/node/index.js';

const [localModel, capture] = process.argv.slice(2);
assert.ok(localModel, 'Provide a local GLB for the browser test');
assert.deepEqual((await readdir('dist/outfits')).filter((file) => file.endsWith('.json')), ['index.json']);
const market = JSON.parse(await readFile('dist/outfits/index.json'));
assert.equal(market.schemaVersion, 2);
const fixtures = ['christmas', 'official-snail-raincoat'].map((id) => {
  const entry = market.outfits.find((item) => item.id === id);
  assert.ok(entry);
  assert.equal(entry.author, '桌宠原作者');
  return entry;
});
const [first, second] = fixtures;
const samples = Array.from({ length: 298 }, (_, index) => ({
  ...first, holidayDates: undefined, id: `community-sample-${index}`, name: `样本 ${index}`, author: '社区作者',
  source: 'community', thumbnail: true, sha256: createHash('sha256').update(`sample ${index}`).digest('hex'), tags: index === 297 ? ['特别主题'] : ['样本'], publishedAt: '2026-12-01',
}));

const sampleCatalog = JSON.stringify({ schemaVersion: 2, outfits: [...fixtures, ...samples] });
const catalogBytes = Buffer.byteLength(sampleCatalog);
const fixtureThumbnail = await readFile('dist/outfits/classic.png');

const server = await preview({ preview: { host: '127.0.0.1', port: 4183, strictPort: true } });
let browser;
try {
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext({ viewport: { width: 1220, height: 960 }, locale: 'zh-CN', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const requests = [];
  const errors = [];
  let offline = false;
  page.on('request', (request) => { requests.push({ url: request.url(), method: request.method() }); });
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.route('**/outfits/index.json', (route) => offline
    ? route.fulfill({ status: 503 }) : route.fulfill({ body: sampleCatalog, contentType: 'application/json' }));
  await page.route('**/outfits/community-sample-*.png', (route) =>
    route.fulfill({ body: fixtureThumbnail, contentType: 'image/png' }));
  let finishFirst;
  const pending = new Promise((resolve) => { finishFirst = resolve; });
  await page.route(`**/outfits/${first.id}-${first.version}.glb`, async (route) => {
    await pending;
    await route.fulfill({ path: join('dist/outfits', `${first.id}-${first.version}.glb`) });
  });

  await page.goto(new URL('outfits.html', base).href);
  const results = page.locator('#outfit-list .outfit-card');
  const modelRequests = () => requests.filter(({ url }) => url.endsWith('.glb'));
  await page.getByText('1 / 38 页 · 300 套', { exact: true }).waitFor();
  assert.equal(await results.count(), 8);
  assert.equal(await page.getByRole('button', { name: '上一页' }).isDisabled(), true);
  assert.deepEqual(modelRequests(), []);

  const mountedIds = () => results.evaluateAll((items) => items.map((item) => item.dataset.outfit));
  const thumbnails = () => requests.flatMap(({ url }) => {
    const name = new URL(url).pathname.split('/').at(-1);
    return /-\d+\.png$/.test(name) ? [name] : [];
  });
  const firstIds = await mountedIds();
  await page.waitForFunction(() => document.querySelector('#outfit-list img')?.naturalWidth > 0);
  const firstThumbnails = new Set(thumbnails());
  assert.ok(firstThumbnails.size > 0 && firstThumbnails.size < 8);
  assert.ok([...firstThumbnails].every((name) => firstIds.includes(name.replace(/-\d+\.png$/, ''))));
  if (capture) await page.screenshot({ path: join(dirname(capture), 'website-market-page1.png') });

  const next = page.getByRole('button', { name: '下一页' });
  await next.focus();
  await page.keyboard.press('Enter');
  await page.getByText('2 / 38 页 · 300 套', { exact: true }).waitFor();
  assert.equal(await results.count(), 8);
  assert.equal(await next.evaluate((control) => control === document.activeElement), true);
  const secondIds = await mountedIds();
  assert.ok(secondIds.every((id) => !firstIds.includes(id)));
  await page.waitForFunction(() => document.querySelector('#outfit-list img')?.naturalWidth > 0);
  const secondThumbnails = [...new Set(thumbnails())].filter((name) => !firstThumbnails.has(name));
  assert.ok(secondThumbnails.length > 0 && secondThumbnails.length < 8);
  assert.ok(secondThumbnails.every((name) => secondIds.includes(name.replace(/-\d+\.png$/, ''))));
  if (capture) await page.screenshot({ path: join(dirname(capture), 'website-market-page2.png') });

  await page.getByRole('button', { name: '上一页' }).click();
  assert.deepEqual(await mountedIds(), firstIds);
  assert.equal(requests.filter(({ url }) => url.endsWith('/outfits/index.json')).length, 1);
  assert.deepEqual(modelRequests(), []);
  console.log(`Website 300 outfits: catalog ${catalogBytes} bytes raw / ${gzipSync(sampleCatalog).length} bytes gzip; page 1 thumbnails ${firstThumbnails.size}, page 2 new thumbnails ${secondThumbnails.length}`);
  await page.getByRole('searchbox').fill('社区作者');
  await page.getByLabel('装扮来源').selectOption('community');
  await page.getByLabel('装扮主题').selectOption('特别主题');
  assert.match(await results.last().textContent(), /样本 297/);
  assert.equal(await results.count(), 1);
  assert.equal(await page.getByRole('button', { name: '上一页' }).isDisabled(), true);
  assert.deepEqual(modelRequests(), []);

  await page.getByRole('searchbox').fill('');
  await page.getByLabel('装扮来源').selectOption({ label: '桌宠原作者' });
  await page.getByLabel('装扮主题').selectOption('');
  await page.getByRole('searchbox').fill('桌宠原作者');
  assert.equal(await results.count(), 2);
  assert.match(await results.first().textContent(), /桌宠原作者/);
  await page.locator(`[data-outfit="${first.id}"]`).click();
  await page.locator(`[data-outfit="${second.id}"]`).click();
  await page.locator(`[data-loaded-outfit="${second.id}"]`).waitFor();
  finishFirst();
  await page.waitForResponse(`**/outfits/${first.id}-${first.version}.glb`).then((response) => response.finished());
  assert.equal(await page.locator('#outfit-stage').getAttribute('data-loaded-outfit'), second.id);
  assert.equal(modelRequests().length, 2);
  await page.getByRole('button', { name: '原版', exact: true }).click();
  await page.locator('[data-loaded-outfit="classic"]').waitFor();

  const unchanged = modelRequests().length;
  await page.getByRole('button', { name: '复制给 AI' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /raw\.githubusercontent\.com\/keyu98\/chiikawa-hachiware\/main\/skills\/hachiware-outfit\/SKILL\.md/);

  await page.locator('#local-outfit-file').setInputFiles(localModel);
  await page.locator('[data-loaded-outfit="local-preview"]').waitFor();
  assert.equal(await page.locator('#current-outfit-name').textContent(), basename(localModel));
  const action = page.getByRole('button', { name: '演示动作' });
  const training = await action.isVisible();
  if (training) await action.click();
  await page.getByRole('button', { name: '坐姿打字' }).click();
  if (training) assert.ok(await action.isDisabled());
  assert.equal(await page.getByRole('button', { name: '坐姿打字' }).getAttribute('aria-pressed'), 'true');
  await page.locator('#outfit-stage').focus();
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: '站立展示' }).click();
  if (capture) await page.locator('#outfit-stage').screenshot({ path: capture });

  await page.getByRole('button', { name: '边缘偷看' }).click();
  await page.locator('#outfit-peek-canvas').waitFor();
  assert.equal(await page.locator('#outfit-stage').getAttribute('data-peek-edge'), 'right');
  assert.equal(await page.getByRole('button', { name: '摸摸头' }).isDisabled(), true);
  const peekStage = page.locator('#outfit-stage');
  await peekStage.hover({ position: { x: 180, y: 200 } });
  for (const [name, edge] of [['← 左', 'left'], ['右 →', 'right'], ['↑ 上', 'top'], ['↓ 下', 'bottom']]) {
    await page.getByRole('button', { name, exact: true }).click();
    assert.equal(await peekStage.getAttribute('data-peek-edge'), edge);
    assert.equal(new URL(page.url()).searchParams.get('peek'), edge);
    if (capture) await peekStage.screenshot({ path: join(dirname(capture), 'peek-' + edge + '.png') });
    const drawn = await page.locator('#outfit-peek-canvas').evaluate((canvas) => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let opaque = 0;
      for (let i = 3; i < pixels.length; i += 16) if (pixels[i] > 0) opaque++;
      return { opaque, paws: document.querySelectorAll('#outfit-peek-paws .hachiware-peek:not([hidden]) > span').length };
    });
    assert.ok(drawn.opaque > 200 && drawn.paws === 2, `${edge} peek draws the headwear crop and two paws`);
  }
  if (capture) await peekStage.screenshot({ path: join(dirname(capture), 'website-outfit-peek.png') });
  await peekStage.focus();
  await page.keyboard.press('Escape');
  await page.locator('#outfit-peek-canvas').waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: '边缘偷看' }).getAttribute('aria-pressed'), 'false');
  assert.equal(new URL(page.url()).searchParams.has('peek'), false);

  await page.locator('#outfit-stage').dispatchEvent('drop', {
    dataTransfer: await page.evaluateHandle(async (model) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(model), (c) => c.charCodeAt(0))], 'renamed-local.glb', { type: 'model/gltf-binary' }));
      return data;
    }, (await readFile(localModel)).toString('base64')),
  });
  await page.locator('[data-loaded-outfit="local-preview"]').waitFor();
  assert.equal(await page.locator('#current-outfit-name').textContent(), 'renamed-local.glb');
  assert.equal(modelRequests().length, unchanged);
  assert.ok(requests.every(({ method }) => method === 'GET'));

  offline = true;
  await page.getByRole('button', { name: '刷新目录' }).click();
  await page.getByText('刷新失败，显示缓存', { exact: false }).waitFor();
  await page.reload();
  await page.getByText('1 / 38 页 · 300 套', { exact: true }).waitFor();
  await page.getByText('刷新失败，显示缓存', { exact: false }).waitFor();
  const deepLink = await context.newPage();
  deepLink.on('pageerror', (error) => errors.push(String(error)));
  await deepLink.goto(new URL(`outfits.html?outfit=${first.id}&peek=top`, base).href);
  await deepLink.locator(`[data-loaded-outfit="${first.id}"][data-peek-edge="top"]`).waitFor();
  await deepLink.locator('#outfit-peek-canvas').waitFor();
  await deepLink.close();

  // Use the actual catalog to exercise all handheld props.
  await page.unroute('**/outfits/index.json');
  await page.evaluate(() => localStorage.removeItem('hachiware-market'));
  await page.goto(new URL('outfits.html?outfit=halloween-maid', base).href);
  const held = page.getByRole('button', { name: '隐藏手持物' });
  const stage = page.locator('#outfit-stage');
  for (const id of ['halloween-maid', 'magical-charge', 'magical-power-up', 'guangdong']) {
    if (id !== 'halloween-maid') {
      await page.getByRole('searchbox').fill(market.outfits.find((item) => item.id === id).name);
      await page.locator(`[data-outfit="${id}"]`).click();
    }
    await page.locator(`[data-loaded-outfit="${id}"]`).waitFor();
    await held.waitFor();
    assert.equal(await held.getAttribute('aria-pressed'), String(id !== 'halloween-maid'));
    if (id !== 'halloween-maid') await held.click();
    assert.equal(await action.isVisible(), id === 'guangdong');
    if (id === 'guangdong') await action.click();
    const requestsBefore = modelRequests().length;
    if (capture) await stage.screenshot({ path: join(dirname(capture), id + '-shown.png') });
    await held.click();
    if (id === 'guangdong') assert.ok(await action.isDisabled());
    assert.equal(await held.getAttribute('aria-pressed'), 'true');
    if (capture) await stage.screenshot({ path: join(dirname(capture), id + '-hidden.png') });
    assert.equal(modelRequests().length, requestsBefore, 'Toggling does not fetch the GLB again');
  }
  await page.getByRole('button', { name: '原版', exact: true }).click();
  await page.locator('[data-loaded-outfit="classic"]').waitFor();
  assert.equal(await held.count(), 0);
  assert.equal(await action.count(), 0);
  assert.deepEqual(errors, []);
  console.log('300 条网页目录、分页、筛选、焦点、按需 GLB、快速切换、剪贴板、本地试穿/拖放、四边缘探头预览、目录缓存与四款手持物切换通过');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
