import { catAudio } from '../vendor/kurocat/src/audio';
import { KuroCatEngine3D } from '../vendor/kurocat/src/catEngine3d';
import { HACHIWARE } from '../vendor/kurocat/src/catSkins';
import { placeCatAtEdge, type ScreenEdge } from '../vendor/kurocat/src/screenEdgePeek';
import { keyboardEventToVk } from '../vendor/kurocat/website/src/webKeyMap';
import { createFishingPreview, createWandPreview } from './demo-games';

const demo = document.querySelector<HTMLElement>('#pet-demo')!;
const stage = demo.querySelector<HTMLDivElement>('.demo-stage')!;
const preview = demo.querySelector<HTMLImageElement>('.demo-preview')!;
const desk = demo.querySelector<HTMLCanvasElement>('#demo-desk')!;
const edgeCanvas = demo.querySelector<HTMLCanvasElement>('#demo-edge')!;
const pawGroup = demo.querySelector<HTMLDivElement>('.demo-paws')!;
const paws = [...pawGroup.querySelectorAll('span')];
const wandCanvas = demo.querySelector<HTMLCanvasElement>('#demo-wand')!;
const fishingCanvas = demo.querySelector<HTMLCanvasElement>('#demo-fishing')!;
const controls = demo.querySelector<HTMLDivElement>('.demo-controls')!;
const buttons = [...controls.querySelectorAll<HTMLButtonElement>('button')];
const autoplay = demo.querySelector<HTMLButtonElement>('.demo-auto')!;
const autoplayIcon = autoplay.querySelector('span')!;
const autoplayLabel = autoplay.querySelector('#demo-auto-label')!;
const hint = demo.querySelector<HTMLElement>('#demo-help')!;
const desktopHint = hint.textContent!;

type Mode = 'desk' | 'wand' | 'fishing';
type Side = Extract<ScreenEdge, 'left' | 'right'>;

function mount(engine: KuroCatEngine3D, edges: CanvasRenderingContext2D) {
  let mode: Mode = 'desk';
  let edgeFrame: ReturnType<typeof placeCatAtEdge> = null;
  let wand: ReturnType<typeof createWandPreview> | undefined;
  let fishing: ReturnType<typeof createFishingPreview> | undefined;
  let gameFrame = 0;
  let lastFrame = 0;
  let demoRunning = false;
  let demoKey: number | undefined;
  let drag: { id: number; x: number; y: number; lastX: number; lastY: number; moved: boolean } | undefined;
  const userKeys = new Set<number>();
  const scheduled = new Set<number>();

  const announce = (message: string) => { hint.textContent = message; };
  pawGroup.style.setProperty('--paw-fill', HACHIWARE.pawColor ?? '#faf8f7');
  pawGroup.style.setProperty('--paw-outline', HACHIWARE.pawOutlineColor ?? '#412521');

  function releaseKeys() {
    for (const key of userKeys) engine.onKeyUp(key);
    userKeys.clear();
  }

  function clearEdge() {
    if (demo.dataset.edge) engine.setEdgePeek(null);
    delete demo.dataset.edge;
    edgeFrame = null;
    edgeCanvas.hidden = pawGroup.hidden = true;
  }

  function peek(side: Side) {
    const changed = changeMode('desk');
    demo.dataset.edge = side;
    engine.setEdgePeek({
      render([head]) {
        const { clientWidth: width, clientHeight: height } = stage;
        if (!head || !width || !height) return;
        edgeFrame = placeCatAtEdge(side, head, width, height, .51);
        if (!edgeFrame) return;
        if (edgeCanvas.width !== desk.width) edgeCanvas.width = desk.width;
        if (edgeCanvas.height !== desk.height) edgeCanvas.height = desk.height;
        edges.setTransform(desk.width / width, 0, 0, desk.height / height, 0, 0);
        edges.clearRect(0, 0, width, height);
        edges.save();
        edges.transform(...edgeFrame.transform);
        const crop = new Path2D();
        for (const [index, [x, y]] of edgeFrame.crop.entries()) {
          if (index === 0) crop.moveTo(x, y);
          else crop.lineTo(x, y);
        }
        crop.closePath();
        edges.clip(crop);
        edges.drawImage(desk, 0, 0, width, height);
        edges.restore();
        pawGroup.style.setProperty('--paw-width', `${edgeFrame.pawWidth * .82}px`);
        for (const [index, { x, y, angle }] of edgeFrame.paws.entries()) {
          Object.assign(paws[index].style, {
            left: `${x}px`, top: `${y}px`, transform: `translate(-50%, -100%) rotate(${angle}deg)`,
          });
        }
        edgeCanvas.hidden = pawGroup.hidden = false;
      },
      cursorAt: (_, x, y) => edgeFrame?.sourceNdc(x, y),
    });
    if (changed) engine.start();
    announce(side === 'left' ? '小八从左边探出头了。' : '小八从右边探出头了。');
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    if (mode === 'desk') engine.resize();
    if (mode === 'wand') wand?.resize(width, height);
    if (mode === 'fishing') fishing?.resize(width, height);
  }

  function animateGame(now: number) {
    const dt = Math.min(.04, (now - lastFrame) / 1000);
    lastFrame = now;
    if (mode === 'wand') wand?.draw(dt);
    if (mode === 'fishing' && !fishing?.draw(dt)) return;
    gameFrame = requestAnimationFrame(animateGame);
  }

  function changeMode(next: Mode) {
    clearEdge();
    const changed = mode !== next;
    if (changed && mode === 'desk') {
      releaseKeys();
      engine.stop();
    }
    cancelAnimationFrame(gameFrame);
    mode = next;
    demo.dataset.mode = mode;
    stage.classList.remove('is-over-head');
    desk.hidden = mode !== 'desk';
    wandCanvas.hidden = mode !== 'wand';
    fishingCanvas.hidden = mode !== 'fishing';
    resize();
    return changed;
  }

  function showDesk(message = desktopHint) {
    if (changeMode('desk')) engine.start();
    announce(message);
  }

  function showWand() {
    wand ??= createWandPreview(wandCanvas);
    changeMode('wand');
    wand.move(.24, .59);
    announce('在试玩区移动鼠标或手指，带小八追羽毛。');
    lastFrame = performance.now();
    gameFrame = requestAnimationFrame(animateGame);
  }

  function showFishing() {
    fishing ??= createFishingPreview(fishingCanvas, (message) => {
      announce(message);
      if (demoRunning) after(1700, () => {
        stopSequence();
        showDesk('自动演示结束。选一个玩法继续和小八互动吧。');
      });
    });
    fishing.start();
    changeMode('fishing');
    announce('小八抛竿了，等鱼上钩。');
    lastFrame = performance.now();
    gameFrame = requestAnimationFrame(animateGame);
  }

  function after(ms: number, callback: () => void) {
    const id = window.setTimeout(() => {
      scheduled.delete(id);
      callback();
    }, ms);
    scheduled.add(id);
  }

  function stopSequence() {
    for (const timeout of scheduled) clearTimeout(timeout);
    scheduled.clear();
    if (demoKey !== undefined) engine.onKeyUp(demoKey);
    demoKey = undefined;
    demoRunning = false;
    autoplayIcon.textContent = '▶';
    autoplayLabel.textContent = '自动演示';
  }

  function typeSample() {
    showDesk('点击画面里的键帽，或直接按键和小八一起打字。');
    for (const [index, key] of [...'HACHI'].entries()) {
      const code = key.charCodeAt(0);
      after(index * 250, () => {
        demoKey = code;
        engine.onKeyDown(code);
      });
      after(index * 250 + 155, () => {
        engine.onKeyUp(code);
        demoKey = undefined;
      });
    }
  }

  function pat() {
    showDesk('小八被摸摸头，眯眼笑了。');
    const rub = (offset: number) => engine.onWindowCursor(.48 + offset, .41, true);
    rub(0);
    after(140, () => rub(-.025));
    after(280, () => rub(.025));
  }

  function game(action: () => void) {
    try {
      action();
    } catch {
      stopSequence();
      showDesk('这项试玩暂时无法加载，可以继续试试打字、摸头和探头。');
    }
  }

  autoplay.addEventListener('click', () => {
    if (demoRunning) {
      stopSequence();
      showDesk();
      return;
    }
    stopSequence();
    demoRunning = true;
    autoplayIcon.textContent = '■';
    autoplayLabel.textContent = '停止演示';
    typeSample();
    after(1900, pat);
    after(3200, () => peek('right'));
    after(4800, () => game(showWand));
    after(5350, () => wand?.move(.67, .47));
    after(5920, () => wand?.move(.32, .63));
    after(6800, () => game(showFishing));
  });

  for (const button of buttons) {
    button.addEventListener('click', () => {
      stopSequence();
      switch (button.dataset.play) {
        case 'type':
          stage.focus({ preventScroll: true });
          typeSample();
          break;
        case 'pat': pat(); break;
        case 'peek': peek(demo.dataset.edge === 'right' ? 'left' : 'right'); break;
        case 'wand': game(showWand); break;
        case 'fish': game(showFishing); break;
      }
    });
  }

  stage.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      stopSequence();
      showDesk();
      return;
    }
    if (mode !== 'desk' || event.key.length !== 1 || event.ctrlKey ||
        event.altKey || event.metaKey || event.isComposing) return;
    const key = keyboardEventToVk(event);
    if (key === null) return;
    event.preventDefault();
    stopSequence();
    clearEdge();
    userKeys.add(key);
    engine.onKeyDown(key, event.repeat);
  });
  stage.addEventListener('keyup', (event) => {
    const key = keyboardEventToVk(event);
    if (key !== null && userKeys.delete(key)) engine.onKeyUp(key);
  });
  stage.addEventListener('blur', releaseKeys);
  window.addEventListener('blur', releaseKeys);

  function relative(event: PointerEvent) {
    const rect = stage.getBoundingClientRect();
    return [(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height] as const;
  }

  stage.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    stopSequence();
    stage.focus({ preventScroll: true });
    if (mode === 'wand') {
      wand?.move(...relative(event));
      return;
    }
    if (mode !== 'desk') return;

    const [x, y] = relative(event);
    const head = edgeFrame?.hitBounds;
    const overHead = head
      ? x >= head[0] && x <= head[2] && y >= head[1] && y <= head[3]
      : engine.onPointerMove(event.clientX, event.clientY, true, true);
    if (overHead) {
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
        lastX: event.clientX, lastY: event.clientY, moved: false };
      stage.setPointerCapture(event.pointerId);
      engine.beginPetDrag();
    } else if (head) {
      showDesk();
    } else {
      const key = engine.hitTestKeyAtClientPoint(event.clientX, event.clientY)?.vkCodes[0];
      if (key !== undefined) {
        demoKey = key;
        engine.onKeyDown(key);
        after(145, () => {
          engine.onKeyUp(key);
          demoKey = undefined;
        });
      }
    }
  });

  stage.addEventListener('pointermove', (event) => {
    if (!event.isPrimary) return;
    const [x, y] = relative(event);
    const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1;
    if (mode === 'wand') {
      if (demoRunning) stopSequence();
      wand?.move(x, y, inside);
      return;
    }
    if (mode !== 'desk') return;
    if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      clearEdge();
      stage.classList.add('is-dragging');
      desk.style.translate = `${dx}px ${dy * .55}px`;
      engine.movePetDrag(event.clientX - drag.lastX, event.clientY - drag.lastY);
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
    } else if (edgeFrame) {
      engine.onWindowCursor(x, y, true);
    } else {
      const overHead = engine.onPointerMove(event.clientX, event.clientY, inside, true);
      stage.classList.toggle('is-over-head', overHead);
      if (overHead && demoRunning) stopSequence();
    }
  });

  function finishDrag(event: PointerEvent, drop: boolean) {
    if (drag?.id !== event.pointerId) return;
    const { moved } = drag;
    drag = undefined;
    desk.style.removeProperty('translate');
    stage.classList.remove('is-dragging');
    engine.endPetDrag();
    if (drop && moved) {
      const [x] = relative(event);
      if (x <= .15) peek('left');
      else if (x >= .85) peek('right');
      else announce(desktopHint);
    }
  }

  stage.addEventListener('pointerup', (event) => finishDrag(event, true));
  stage.addEventListener('pointercancel', (event) => finishDrag(event, false));
  stage.addEventListener('lostpointercapture', (event) => finishDrag(event, false));
  stage.addEventListener('pointerleave', () => {
    stage.classList.remove('is-over-head');
    if (mode === 'wand' && !demoRunning) wand?.move(0, 0, false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && demoRunning) {
      stopSequence();
      showDesk();
    }
  });

  new ResizeObserver(resize).observe(stage);
  stage.tabIndex = 0;
  controls.hidden = autoplay.hidden = hint.hidden = desk.hidden = false;
  resize();
  engine.start();
  requestAnimationFrame(() => { preview.hidden = true; });
}

try {
  const edges = edgeCanvas.getContext('2d');
  if (!edges) throw new Error('2D canvas unavailable');
  catAudio.setEnabled(false);
  const engine = new KuroCatEngine3D(desk, { embedded: true });
  engine.setCatSkin(HACHIWARE);
  engine.setKeyboardConfig('65', 'viewer');
  engine.setRenderScale(1.03);
  mount(engine, edges);
} catch {
  hint.hidden = false;
  hint.textContent = '当前浏览器无法开启 3D 试玩。';
}
