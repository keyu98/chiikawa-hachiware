// Renders clean, keyboard-free transparent PNG thumbnails for the official outfits
// from the desktop 3D engine. Run from the repository root after npm ci --prefix vendor/kurocat:
//   node scripts/render-outfit-thumbnails.mjs [outDir]
import { spawn } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const { chromium } = createRequire(new URL('../vendor/kurocat/package.json', import.meta.url))('playwright');
const sourceDir = new URL('../public/outfits/', import.meta.url).pathname;
const [outDir = sourceDir, manifest, cache] = process.argv.slice(2);
const outfitsDir = manifest ? resolve(outDir) : sourceDir;
const entries = manifest
  ? JSON.parse(await readFile(manifest, 'utf8'))
  : JSON.parse(await readFile(new URL('../market.json', import.meta.url), 'utf8')).official;
const fileName = (outfit, ext) => `${outfit.id}-${outfit.version}.${ext}`;
const cacheName = (outfit) => cache && join(cache, `${outfit.sha256}.png`);
const outfits = [];
if (cache) await mkdir(cache, { recursive: true });
for (const outfit of entries.filter((entry) => entry.thumbnail)) {
  if (cache) {
    try {
      await copyFile(cacheName(outfit), join(outDir, fileName(outfit, 'png')));
      continue;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  outfits.push(outfit);
}
if (manifest && !outfits.length) process.exit(0);
await mkdir(outDir, { recursive: true });

const port = 1481;
const server = spawn(process.execPath, [
  'vendor/kurocat/node_modules/vite/bin/vite.js', 'vendor/kurocat', '--mode', 'hachiware',
  '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], { stdio: ['ignore', 'pipe', 'inherit'] });

let browser;
try {
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (data) => { if (String(data).includes('Local:')) resolve(); });
    server.on('error', reject);
    server.on('exit', (code) => reject(new Error(`Vite exited (${code})`)));
    setTimeout(() => reject(new Error('Vite startup timed out')), 15000).unref();
  });
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 420, height: 440 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.exposeFunction('thumbnailBytes', async (id, version) =>
    (await readFile(join(outfitsDir, fileName({ id, version }, 'glb')))).toString('base64'));
  await page.addInitScript(() => {
    window.isTauri = true;
    window.thumbnailOutfit = [];
    const calls = new Map();
    const listeners = new Map();
    let next = 0;
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback(fn) { calls.set(++next, fn); return next; },
      async invoke(command, args) {
        if (command === 'get_settings') {
          return {
            catBreed: 'hachiware', scale: 1, clickThroughLocked: false, alwaysOnTop: true,
            showKeyBubbles: false, soundEnabled: false, renderMode: '3d', keyboardLayout: '65',
            keyboardOrientation: 'viewer', tailKeyIds: [], hideKeyboard: true,
            hachiwareHolidayOutfits: false, hachiwareOutfit: null,
          };
        }
        if (command === 'get_cats') return [];
        if (command === 'get_app_version') return '5.3.0';
        if (command === 'get_installed_outfits') return window.thumbnailOutfit;
        if (command === 'get_outfit_market') return { outfits: window.thumbnailOutfit };
        if (command === 'get_outfit_model') {
          const [item] = window.thumbnailOutfit;
          if (item?.id !== args.id) throw new Error('Unexpected thumbnail model request');
          return Uint8Array.from(atob(await window.thumbnailBytes(item.id, item.version)), (c) => c.charCodeAt(0)).buffer;
        }
        if (command === 'plugin:event|listen') {
          listeners.set(args.event, [...(listeners.get(args.event) ?? []), args.handler]);
          return args.handler;
        }
        return null;
      },
    };
  });

  await page.goto(`http://127.0.0.1:${port}/`);
  await page.locator('#pet-canvas-3d').waitFor();
  await page.evaluate(async () => {
    const { KuroCatEngine3D } = await import('/src/catEngine3d.ts');
    const resize = KuroCatEngine3D.prototype.resize;
    KuroCatEngine3D.prototype.resize = function () { window.thumbEngine = this; resize.call(this); };
    try { window.dispatchEvent(new Event('resize')); }
    finally { KuroCatEngine3D.prototype.resize = resize; }
  });

  const targets = [
    ...(manifest ? [] : [{ id: 'classic', sha256: null }]),
    ...outfits,
  ];
  for (const target of targets) {
    if (cache && target.sha256) {
      try {
        await copyFile(cacheName(target), join(outDir, fileName(target, 'png')));
        continue;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    await page.evaluate(async (outfit) => {
      const { setInstalledOutfits } = await import('/src/hachiwareOutfits.ts');
      window.thumbnailOutfit = outfit.sha256 ? [outfit] : [];
      setInstalledOutfits(window.thumbnailOutfit);
      const engine = window.thumbEngine;
      cancelAnimationFrame(engine.rafId);
      clearTimeout(engine.idleTimer);
      engine.rafId = engine.idleTimer = null;
      engine.nextIdleAct = engine.nextBlink = Infinity;
      engine.setKeyboardHidden(true);
      engine.setHachiwareDeskPropsHidden(true);
      await engine.loadHachiwareOutfit(outfit.id);
    }, target);
    await page.waitForFunction(({ id, sha256 }) => {
      const model = window.thumbEngine?.hachiware;
      return sha256
        ? model?.outfitKey === `${id}:${sha256}` && Boolean(model.activeOutfit)
        : model?.outfitKey === 'classic' && !model.activeOutfit;
    }, target);
    const base64 = await page.evaluate(() => {
      const engine = window.thumbEngine;
      for (let i = 0; i < 60; i++) engine.update(1 / 60);
      const model = engine.hachiware;
      model.setSeatedPose(0);
      model.poseHead({ x: 0, z: 0, squash: 0 }, { pitch: 0, yaw: 0, roll: 0 }, 0);
      // Sample the first custom expression during an action for the catalog.
      if (model.outfitPerformance?.hasAction) {
        model.outfitPerformance.replay();
        for (let i = 0; i < 180; i++) {
          model.advanceOutfit(1 / 60, true);
          if (model.outfitPerformance.face === 'custom') break;
        }
      }
      model.poseFace('neutral', 1, 0, 0, 0, 0);
      model.poseFeet(0, 0);
      model.wagTail(0, 0, 0);
      engine.renderer.render(engine.scene, engine.camera);
      return engine.renderer.domElement.toDataURL('image/png').split(',')[1];
    });
    const filename = target.sha256 ? fileName(target, 'png') : 'classic.png';
    await writeFile(join(outDir, filename), Buffer.from(base64, 'base64'));
    if (cache && target.sha256) await copyFile(join(outDir, filename), cacheName(target));
    console.log(`Rendered ${filename}`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser?.close();
  server.kill();
}
