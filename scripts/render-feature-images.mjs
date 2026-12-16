// Renders transparent feature illustrations for index.html from the desktop 3D engine.
// Run from the repository root after npm ci && npm ci --prefix vendor/kurocat:
//   node scripts/render-feature-images.mjs
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../vendor/kurocat/package.json', import.meta.url))('playwright');
const outDir = new URL('../assets/features/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

const port = 1482;
const server = spawn(process.execPath, [
  'vendor/kurocat/node_modules/vite/bin/vite.js', '.', '--host', '127.0.0.1',
  '--port', String(port), '--strictPort',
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks'],
  });
  const page = await browser.newPage({ viewport: { width: 600, height: 480 }, deviceScaleFactor: 1.5 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('WebSocket connection')) errors.push(message.text());
  });

  await page.route('**/feature-render.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html><head><style>
      html, body { margin: 0; background: transparent; overflow: hidden; }
      #stage { position: relative; width: 600px; height: 480px; }
      #desk, #game, #peek-overlay, #peek-paws, #peek-paws > div { position: absolute; inset: 0; width: 100%; height: 100%; }
    </style></head><body>
      <div id="stage">
        <canvas id="desk"></canvas>
        <canvas id="game"></canvas>
        <canvas id="peek-overlay" class="edge-peek-canvas"></canvas>
        <div id="peek-paws" class="edge-peek-paws"><div><span></span><span></span></div></div>
      </div>
      <script type="module">
        import { KuroCatEngine3D } from '/vendor/kurocat/src/catEngine3d.ts';
        import { HACHIWARE } from '/vendor/kurocat/src/catSkins.ts';
        import { FeatherWand } from '/vendor/kurocat/src/featherWand.ts';
        import { FeatherWandScene3D } from '/vendor/kurocat/src/featherWand3d.ts';
        import { FishingLoop } from '/vendor/kurocat/src/fishing.ts';
        import { FishingScene3D } from '/vendor/kurocat/src/fishingScene3d.ts';
        import { createEdgePeekView } from '/vendor/kurocat/src/edgePeekView.ts';
        import '/vendor/kurocat/src/edgePeekView.css';

        const deskCanvas = document.getElementById('desk');
        const gameCanvas = document.getElementById('game');
        const engine = new KuroCatEngine3D(deskCanvas, { embedded: true });
        engine.setCatSkin(HACHIWARE);
        engine.setKeyboardConfig('65', 'viewer');
        engine.setRenderScale(1.03);
        engine.resize();
        cancelAnimationFrame(engine.rafId);
        clearTimeout(engine.idleTimer);
        engine.rafId = engine.idleTimer = null;
        engine.nextIdleAct = engine.nextBlink = Infinity;

        const cropTransparent = (source, pad = 16, flip = false) => {
          const canvas = document.createElement('canvas');
          canvas.width = source.width;
          canvas.height = source.height;
          const ctx = canvas.getContext('2d');
          if (flip) {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(source, 0, 0);
          const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          let minX = width, minY = height, maxX = -1, maxY = -1;
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              if (data[(y * width + x) * 4 + 3] > 8) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX < minX) return source.toDataURL('image/png').split(',')[1];
          minX = Math.max(0, minX - pad);
          minY = Math.max(0, minY - pad);
          maxX = Math.min(width - 1, maxX + pad);
          maxY = Math.min(height - 1, maxY + pad);
          const out = document.createElement('canvas');
          out.width = maxX - minX + 1;
          out.height = maxY - minY + 1;
          out.getContext('2d').drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
          return out.toDataURL('image/png').split(',')[1];
        };

        const stepDesk = (frames, each) => {
          for (let i = 0; i < frames; i++) {
            each?.(i);
            engine.update(1 / 60);
          }
        };
        const renderDesk = () => {
          engine.clearKeyPopups();
          engine.update(1 / 60);
          engine.renderer.render(engine.scene, engine.camera);
          return cropTransparent(deskCanvas, 16, engine.mirrored);
        };

        window.renderers = {
          async typing() {
            engine.setKeyboardHidden(false);
            engine.setMirrored(false);
            engine.setHachiwareDeskPropsHidden(false);
            engine.showKeyBubbles = false;
            stepDesk(140, (i) => {
              if (i % 22 === 0) { engine.desk.releaseAllKeys(); engine.onKeyDown([0x48, 0x41, 0x43][(i / 22) % 3]); }
            });
            engine.desk.releaseAllKeys();
            engine.annoy = 0;
            engine.isCross = false;
            engine.hachiwareFocusTongue = 1;
            return renderDesk();
          },
          async mirror() {
            engine.showKeyBubbles = false;
            engine.setMirrored(true);
            engine.hachiwareFocusTongue = 0;
            stepDesk(120, (i) => {
              if (i % 22 === 0) { engine.desk.releaseAllKeys(); engine.onKeyDown(0x46); }
            });
            engine.desk.releaseAllKeys();
            engine.annoy = 0;
            engine.isCross = false;
            return renderDesk();
          },
          async pat() {
            engine.setMirrored(false);
            engine.setKeyboardHidden(true);
            engine.sHachiwareSeat.set(0);
            stepDesk(110);
            engine.petHead(0, 0.36);
            stepDesk(26, (i) => engine.onWindowCursor(0.5 + Math.sin(i * 0.45) * 0.018, 0.36, true));
            return renderDesk();
          },
          async camera() {
            engine.setScreenshotPose('saved');
            stepDesk(28);
            return renderDesk();
          },
          async peek() {
            engine.setMirrored(false);
            engine.setKeyboardHidden(true);
            const overlay = document.getElementById('peek-overlay');
            const paws = document.getElementById('peek-paws');
            const view = createEdgePeekView(deskCanvas, overlay, paws, () => ({ hachiware: true }));
            engine.setEdgePeek(view.setEdge('right'));
            engine.start();
            await new Promise((resolve) => setTimeout(resolve, 600));
            engine.stop();
            const ctx = overlay.getContext('2d');
            const { data, width, height } = ctx.getImageData(0, 0, overlay.width, overlay.height);
            let minX = width, minY = height, maxY = -1;
            for (let y = 0; y < height; y++) {
              for (let x = 0; x < width; x++) {
                if (data[(y * width + x) * 4 + 3] > 8) {
                  if (x < minX) minX = x;
                  if (y < minY) minY = y;
                  if (y > maxY) maxY = y;
                }
              }
            }
            const ratio = overlay.width / 600;
            const pad = 18;
            const x = Math.max(0, minX / ratio - pad);
            return {
              x,
              y: Math.max(0, minY / ratio - pad),
              width: 600 - x,
              height: Math.min(480, (maxY + 1) / ratio + pad) - Math.max(0, minY / ratio - pad),
            };
          },
          async fishing() {
            deskCanvas.style.display = 'none';
            const scene = new FishingScene3D(gameCanvas);
            scene.anchor = [0.50, 0.64];
            const settings = { catBreed: HACHIWARE.id, scale: 1.15 };
            scene.setAppearance(settings);
            scene.resize(600, 480, [0, 0, 0, 0], settings);
            const loop = new FishingLoop();
            loop.type(200);
            let caught = false;
            for (let i = 0; i < 360 && !caught; i++) {
              if (loop.step(1 / 60)) caught = true;
            }
            scene.draw(loop, 1 / 60);
            return cropTransparent(gameCanvas, 8);
          },
          async wand() {
            deskCanvas.style.display = 'none';
            const game = new FeatherWand();
            const scene = new FeatherWandScene3D(gameCanvas);
            game.resize(600, 480);
            game.setAppearance(HACHIWARE.id, 1.15, { x: 0.58, y: 0.80 });
            scene.resize(600, 480, 1.5, game);
            game.movePointer(0.28, 0.52, true);
            for (let i = 0; i < 110; i++) {
              game.step(1 / 120);
              game.step(1 / 120);
            }
            scene.draw(game);
            return cropTransparent(gameCanvas, 8);
          },
        };
        window.ready = true;
      </script>
    </body></html>`,
  }));

  await page.goto(`http://127.0.0.1:${port}/feature-render.html`);
  await page.waitForFunction('window.ready === true');

  for (const name of ['typing', 'mirror', 'pat', 'camera', 'peek', 'fishing', 'wand']) {
    const base64 = await page.evaluate((key) => window.renderers[key](), name);
    if (name === 'peek') {
      await page.screenshot({ path: `${outDir}${name}.png`, omitBackground: true, clip: base64 });
    } else {
      await writeFile(`${outDir}${name}.png`, Buffer.from(base64, 'base64'));
    }
    console.log(`Rendered assets/features/${name}.png`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser?.close();
  server.kill();
}
