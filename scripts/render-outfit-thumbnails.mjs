// Renders clean, keyboard-free transparent PNG thumbnails for the official outfits
// from the desktop 3D engine. Run from the repository root after npm ci --prefix vendor/kurocat:
//   node scripts/render-outfit-thumbnails.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(new URL('../vendor/kurocat/package.json', import.meta.url))('playwright');
const outfitsDir = new URL('../public/outfits/', import.meta.url).pathname;
const outDir = process.argv[2] ?? outfitsDir;
const catalog = JSON.parse(await readFile(join(outfitsDir, 'index.json'), 'utf8'));
const outfits = catalog.outfits.filter((outfit) => outfit.thumbnail);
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
  await page.addInitScript(({ outfits, models }) => {
    window.isTauri = true;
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
        if (command === 'get_installed_outfits') return outfits;
        if (command === 'get_official_outfits') return outfits;
        if (command === 'get_outfit_model') {
          return Uint8Array.from(atob(models[args.id]), (c) => c.charCodeAt(0)).buffer;
        }
        if (command === 'plugin:event|listen') {
          listeners.set(args.event, [...(listeners.get(args.event) ?? []), args.handler]);
          return args.handler;
        }
        return null;
      },
    };
  }, {
    outfits,
    models: Object.fromEntries(await Promise.all(outfits.map(async (outfit) => [
      outfit.id,
      (await readFile(join(outfitsDir, `${outfit.id}-${outfit.version}.glb`))).toString('base64'),
    ]))),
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
    { id: 'classic', sha256: null, fileName: 'classic.png' },
    ...outfits.map((outfit) => ({
      id: outfit.id, sha256: outfit.sha256, fileName: `${outfit.id}-${outfit.version}.png`,
    })),
  ];
  for (const target of targets) {
    await page.evaluate(({ id }) => {
      const engine = window.thumbEngine;
      cancelAnimationFrame(engine.rafId);
      clearTimeout(engine.idleTimer);
      engine.rafId = engine.idleTimer = null;
      engine.nextIdleAct = engine.nextBlink = Infinity;
      engine.setKeyboardHidden(true);
      engine.setHachiwareDeskPropsHidden(true);
      engine.setHachiwareOutfit(id);
    }, { id: target.id });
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
      model.poseFace('neutral', 1, 0, 0, 0, 0);
      model.poseFeet(0, 0);
      model.wagTail(0, 0, 0);
      engine.renderer.render(engine.scene, engine.camera);
      return engine.renderer.domElement.toDataURL('image/png').split(',')[1];
    });
    await writeFile(join(outDir, target.fileName), Buffer.from(base64, 'base64'));
    console.log(`Rendered ${target.fileName}`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser?.close();
  server.kill();
}
