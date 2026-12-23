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
const guangdong = market.official.find((item) => item.id === 'guangdong');
const maid = market.official.find((item) => item.id === 'halloween-maid');
const bytes = await readFile(file ?? `public/outfits/${maid.id}-${maid.version}.glb`);
const { expression } = await validateModel(bytes);
const sha256 = digest(bytes);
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
  const results = await page.evaluate(async ({ expression, sha256, checkMaid, training }) => {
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
    const custom = expression === 'custom';
    if (custom && (!outfit.faceAtlas || model.palette.uOutfitFace.value !== outfit.faceAtlas ||
        outfit.head.getObjectByName('faceAtlas'))) throw Error('自定义表情贴图未绑定或材质样本仍可见');
    const results = [];
    function advance(frames) {
      for (let i = 0; i < frames; i++) engine.update(1 / 60);
      model.root.updateMatrixWorld(true);
      if (!outfit.performance?.cycles && expression && (model.palette.uExpression.value !== HACHIWARE_EXPRESSIONS[expression] ||
          model.palette.uFocusTongue.value !== 0)) throw Error('装扮表情被动作覆盖');
    }
    async function capture(name) {
      if (!window.capture) return;
      engine.renderer.render(engine.scene, engine.camera);
      await window.capture(name, engine.renderer.domElement.toDataURL().split(',')[1]);
    }
    function checkTrainingFace(active) {
      const posed = model.palette.uExpression.value === HACHIWARE_EXPRESSIONS.custom;
      if (posed !== active) throw Error('击桩与表情不同步');
      if (model.palette.uOutfitOffset.value.toArray().join() !== (active ? '0,13,0,10' : '0,0,0,0'))
        throw Error('五官偏移未随表情切换');
    }
    if (training) {
      if (!engine.hasHachiwareOutfitAction || !outfit.performance?.hasAction) throw Error('缺失装扮动作或五官偏移');
      const weight = (mesh, pose) => mesh.morphTargetInfluences[mesh.morphTargetDictionary[pose]];
      engine.setKeyboardHidden(true);
      advance(60);
      checkTrainingFace(false);
      await capture('rest');
      // Start on the first frame after 4.5 s. Check every frame, including
      // the transitions where the old sequence briefly restored the idle face.
      advance(209);
      checkTrainingFace(false);
      advance(2);
      checkTrainingFace(true);
      if (weight(outfit.standingPaws, 'drawLeft') !== 0) throw Error('换表情前已开始收拳');
      await capture('ready');
      const advanceRound = (frames) => {
        for (let i = 0; i < frames; i++) {
          advance(1);
          checkTrainingFace(true);
        }
      };
      advanceRound(17);
      for (let i = 0; i < 6; i++) {
        const hand = i % 2 === 0 ? 'Left' : 'Right';
        advanceRound(24);
        if (weight(outfit.standingPaws, 'draw' + hand) < .95) throw Error('未交替收拳');
        if (i < 2) await capture('draw-' + hand.toLowerCase());
        advanceRound(12);
        if (weight(outfit.heldProp, 'impact' + hand) < .95) throw Error('击打未带动木桩');
        if (i < 2) await capture('impact-' + hand.toLowerCase());
        advanceRound(23);
        if (i < 5) advanceRound(1);
      }
      advance(2);
      checkTrainingFace(false);
      await capture('recovered');
      engine.playHachiwareOutfitAction();
      advanceRound(54);
      if (weight(outfit.heldProp, 'impactLeft') < .95) throw Error('演示动作未击中木桩');
      engine.setHachiwareHeldPropsHidden(true);
      advance(1);
      checkTrainingFace(false);
      if (weight(outfit.heldProp, 'impactLeft') !== 0) throw Error('中断未复位');
      engine.setHachiwareHeldPropsHidden(false);
      advance(2);
    }
    // Measure in bone-local space to ignore the pet's own movement.
    function sample(seated) {
      const checkGrip = !seated && outfit.grips && outfit.heldProp?.visible;
      if (!checkMaid && !checkGrip) return [];
      const points = [];
      const targets = checkMaid ? [['neckline', model.head], ['skirt', model.root]] : [];
      if (checkGrip) targets.push(['heldProp', model.head]);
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
    for (const seated of [false, true]) {
      engine.setKeyboardHidden(!seated);
      const pose = seated ? 'seated' : 'standing';
      let baseline;
      let drift = 0;
      const yaw = [];
      const directions = [['left', .04, .05], ['right', .96, .95], ['up', .96, .05], ['down', .04, .95]];
      for (const [dir, x, y] of directions) {
        // Compare the same resting prop shape across different head turns.
        if (training) outfit.performance.reset();
        engine.onWindowCursor(x, y, false);
        engine.onGlobalMouseMove(x, y);
        advance(70);
        yaw.push(model.head.rotation.y);
        const points = sample(seated);
        baseline ??= points;
        points.forEach((point, i) => { drift = Math.max(drift, baseline[i].distanceTo(point)); });
        await capture(pose + '-' + dir);
      }
      results.push({ pose, turn: Math.max(...yaw) - Math.min(...yaw), seat: model.palette.uSeated.value,
        ...(baseline.length ? { vertices: baseline.length, drift } : {}) });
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
    if (training) checkTrainingFace(false);
    if (outfit.heldProp?.visible) throw Error('打字时手持物仍可见');
    await capture('typing');
    engine.onKeyUp(71);
    engine.setKeyboardHidden(true);
    advance(75);
    await capture('standing');
    if (outfit.heldProp) {
      if (!outfit.heldProp.visible) throw Error('站起后未恢复手持物');
      engine.setHachiwareHeldPropsHidden(true);
      advance(20);
      if (outfit.heldProp.visible || outfit.standingPaws?.visible ||
          (outfit.emptyPaws && !outfit.emptyPaws.visible)) throw Error('隐藏手持物未复位双爪');
      await capture('empty');
      engine.setHachiwareHeldPropsHidden(false);
      advance(20);
    }
    if (custom) {
      engine.petHead(0, .36);
      advance(9);
      if (training) checkTrainingFace(false);
      await capture('pat');
      model.poseFace('privacy', 1, 0, 0, 0, 0);
      if (model.palette.uFace.value.x !== 0) throw Error('隐私模式应闭眼');
      await capture('closed');
      model.setOutfit(null);
      model.poseFace('neutral', 1, 0, 0, 0, 0);
      if (model.palette.uOutfitOffset.value.lengthSq() || model.palette.uOutfitFace.value || model.palette.uExpression.value !== HACHIWARE_EXPRESSIONS.neutral)
        throw Error('卸装后未恢复原版表情');
    }
    return results;
  }, { expression, sha256, checkMaid: sha256 === maid.sha256, training: sha256 === guangdong.sha256 });
  for (const result of results) {
    console.log(result);
    assert.ok(result.turn > .1);
    assert.ok(result.pose === 'standing' ? result.seat < .01 : result.seat > .99);
    if (sha256 === maid.sha256 || result.vertices) {
      assert.ok(result.vertices > 0 && result.drift < .001, '装扮相对挂点发生偏移');
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
