// Exercise the GLB with the same cursor and desk inputs as the desktop pet.
// Optional arguments: a local outfit GLB and a directory for visual inspection.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '../vendor/kurocat/node_modules/playwright/index.mjs';
import { createServer } from '../vendor/kurocat/node_modules/vite/dist/node/index.js';
import { digest, validateModel } from './outfit-submission.mjs';

const [file, output] = process.argv.slice(2);
const market = JSON.parse(await readFile('market.json'));
const maid = market.official.find((item) => item.id === 'halloween-maid');
const bytes = await readFile(file ?? `public/outfits/${maid.id}-${maid.version}.glb`);
const { expression } = await validateModel(bytes);
const sha256 = digest(bytes);
const checkCubs = market.official.some((item) => item.id === 'mlb-cubs' && item.sha256 === sha256);
if (!file) assert.equal(sha256, maid.sha256);
if (output) await mkdir(output, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, appType: 'custom' });
let browser;
try {
  server.middlewares.use('/motion.html', (_, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<body style="margin:0"><canvas></canvas></body>');
  });
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 420, height: 440 } });
  await page.route('**/motion.glb', (route) => route.fulfill({ body: bytes }));
  if (output) await page.exposeFunction('capture', (name, png) =>
    writeFile(join(output, name + '.png'), Buffer.from(png, 'base64')));
  await page.goto(new URL('motion.html', server.resolvedUrls.local[0]).href);
  const results = await page.evaluate(async ({ expression, sha256, checkMaid, checkCubs }) => {
    const { KuroCatEngine3D } = await import('/vendor/kurocat/src/catEngine3d.ts');
    const { HACHIWARE } = await import('/vendor/kurocat/src/catSkins.ts');
    const { HACHIWARE_EXPRESSIONS } = await import('/vendor/kurocat/src/hachiwareFace.ts');
    const { setInstalledOutfits } = await import('/vendor/kurocat/src/hachiwareOutfits.ts');
    const engine = new KuroCatEngine3D(document.querySelector('canvas'), { embedded: true });
    engine.setCatSkin(HACHIWARE);
    engine.setKeyboardConfig('65', 'viewer');
    engine.setHachiwareDeskPropsHidden(true);
    engine.showKeyBubbles = false;
    engine.nextIdleAct = engine.nextBlink = Infinity;
    setInstalledOutfits([{ id: 'local-preview', sha256 }]);
    await engine.loadHachiwareOutfit('local-preview', async () => (await fetch('/motion.glb')).arrayBuffer());
    const model = engine.hachiware;
    const outfit = model.activeOutfit;
    const results = [];
    function advance(frames) {
      for (let i = 0; i < frames; i++) engine.update(1 / 60);
      model.root.updateMatrixWorld(true);
      if (expression && (model.palette.uExpression.value !== HACHIWARE_EXPRESSIONS[expression] ||
          model.palette.uFocusTongue.value !== 0)) throw Error('装扮表情被动作覆盖');
    }
    async function capture(name) {
      if (!window.capture) return;
      engine.renderer.render(engine.scene, engine.camera);
      await window.capture(name, engine.renderer.domElement.toDataURL().split(',')[1]);
    }
    // Measure in bone-local space to ignore the pet's own movement.
    function sample(seated) {
      if (!checkMaid && (!checkCubs || seated)) return [];
      const points = [];
      const targets = checkCubs ? [['heldProp', model.root]] : [['neckline', model.head], ['skirt', model.root]];
      for (const [name, anchor] of targets) {
        const mesh = outfit.body.getObjectByName(name);
        if (!mesh?.visible) throw Error('Missing or hidden outfit mesh: ' + name);
        const local = anchor.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          if (name === 'skirt' && pos.getY(i) > .62) continue;
          points.push(mesh.getVertexPosition(i, model.head.position.clone()).applyMatrix4(local));
        }
      }
      return points;
    }
    // Check the full depth envelope after skinning. The chin can extend
    // beyond the front of the jersey when the head tilts toward the cap.
    function frontDepth(mesh) {
      const local = model.root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      const point = model.head.position.clone();
      let front = -Infinity;
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        front = Math.max(front, mesh.getVertexPosition(i, point).applyMatrix4(local).z);
      }
      return front;
    }
    // The wrist bends with the sleeve. Check the posed paw against the
    // cap rim to catch a floating cap even if both clear the body.
    function checkGrip(cap, rear) {
      const grip = outfit.heldProp.getObjectByName('capGrip');
      const local = model.root.matrixWorld.clone().invert().multiply(grip.matrixWorld);
      const point = model.head.position.clone();
      const rim = cap.filter((p) => p.x < -.4);
      for (let i = 0; i < grip.geometry.attributes.position.count; i++) {
        grip.getVertexPosition(i, point).applyMatrix4(local);
        if (point.z >= rear && rim.some((p) => point.distanceToSquared(p) < .01 ** 2)) return;
      }
      throw Error('右爪没有握住帽子');
    }
    for (const seated of [false, true]) {
      engine.setKeyboardHidden(!seated);
      const pose = seated ? 'seated' : 'standing';
      let baseline;
      let drift = 0;
      let clearance = Infinity;
      let headClearance = Infinity;
      const yaw = [];
      const directions = [['left', .04, .05], ['right', .96, .95], ['up', .96, .05], ['down', .04, .95]];
      if (checkCubs && !seated) directions.push(['center', .5, .5], ['low', .5, 1], ['high', .5, 0]);
      for (const [dir, x, y] of directions) {
        engine.onWindowCursor(x, y, false);
        engine.onGlobalMouseMove(x, y);
        advance(70);
        yaw.push(model.head.rotation.y);
        const points = sample(seated);
        if (checkCubs && !seated) {
          const rear = points.reduce((z, p) => Math.min(z, p.z), Infinity);
          checkGrip(points, rear);
          clearance = Math.min(clearance, rear - frontDepth(outfit.body.getObjectByName('jersey')));
          // The coat outline shader inflates its surface by .042.
          headClearance = Math.min(headClearance, rear - frontDepth(model.coat) - .042);
        }
        baseline ??= points;
        points.forEach((point, i) => { drift = Math.max(drift, baseline[i].distanceTo(point)); });
        await capture(pose + '-' + dir);
      }
      results.push({ pose, turn: Math.max(...yaw) - Math.min(...yaw), seat: model.palette.uSeated.value,
        ...(baseline.length ? { vertices: baseline.length, drift } : {}),
        ...(checkCubs && !seated ? { clearance, headClearance } : {}) });
      if (window.capture) {
        for (const [view, angle] of [['left-side', 78], ['right-side', -78], ['back', 165]]) {
          engine.resetOrbit();
          engine.addOrbitDelta(angle, 0);
          advance(65);
          await capture(pose + '-' + view);
        }
        engine.resetOrbit();
      }
    }
    engine.onWindowCursor(.5, .5, false);
    // The orbit captures can outlast the desk idle timer. Settle back at
    // the desk before checking the typing pose and retracted props.
    engine.onGlobalMouseMove(.5, .5);
    advance(65);
    engine.onKeyDown(71);
    advance(10);
    if (checkCubs && outfit.heldProp.visible) throw Error('打字时没有收起手持帽');
    await capture('typing');
    engine.onKeyUp(71);
    engine.setKeyboardHidden(true);
    engine.setHachiwareHeldPropsHidden(true);
    advance(75);
    await capture('empty');
    if (checkCubs) {
      if (outfit.heldProp.visible || !outfit.emptyPaws.visible) throw Error('隐藏帽子后没有切换到空手姿势');
      engine.setHachiwareHeldPropsHidden(false);
      advance(5);
      if (!outfit.heldProp.visible || !outfit.standingPaws.visible) throw Error('手持帽没有恢复');
    }
    return results;
  }, { expression, sha256, checkMaid: sha256 === maid.sha256, checkCubs });
  for (const result of results) {
    console.log(result);
    assert.ok(result.turn > .1);
    assert.ok(result.pose === 'standing' ? result.seat < .01 : result.seat > .99);
    if (checkCubs && result.pose === 'standing') {
      assert.ok(result.clearance > 0, '手持帽与球衣相交');
      assert.ok(result.headClearance > .08, '手持帽后沿离下巴太近');
    }
    if (sha256 === maid.sha256 || (checkCubs && result.pose === 'standing')) {
      assert.ok(result.vertices > 0 && result.drift < .001, '装扮相对挂点发生偏移');
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
