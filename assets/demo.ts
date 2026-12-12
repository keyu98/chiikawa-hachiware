import { catAudio } from '../vendor/kurocat/src/audio';
import { KuroCatEngine3D } from '../vendor/kurocat/src/catEngine3d';
import { HACHIWARE } from '../vendor/kurocat/src/catSkins';
import { placeCatAtEdge, type HeadBounds, type ScreenEdge } from '../vendor/kurocat/src/screenEdgePeek';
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
const selection = demo.querySelector<HTMLDivElement>('.demo-selection')!;
const shutter = demo.querySelector<HTMLButtonElement>('.demo-shutter')!;
const modes = demo.querySelector<HTMLDivElement>('.demo-modes')!;
const modeButtons = [...modes.querySelectorAll<HTMLButtonElement>('[data-demo-mode]')];
const deskTools = demo.querySelector<HTMLDivElement>('.demo-desk-tools')!;
const type = deskTools.querySelector<HTMLButtonElement>('[data-play="type"]')!;
const patButton = deskTools.querySelector<HTMLButtonElement>('[data-play="pat"]')!;
const peekButton = deskTools.querySelector<HTMLButtonElement>('[data-play="peek"]')!;
const fishAgain = demo.querySelector<HTMLButtonElement>('.demo-fish-again')!;
const hideProps = deskTools.querySelector<HTMLButtonElement>('[data-play="hide-props"]')!;
const hidePropsKey = 'hachiware.hideDeskProps';
const mirror = deskTools.querySelector<HTMLButtonElement>('[data-play="mirror"]')!;
const mirrorKey = 'hachiware.mirrored';
const autoplay = demo.querySelector<HTMLButtonElement>('.demo-auto')!;
const autoplayIcon = autoplay.querySelector('span')!;
const autoplayLabel = autoplay.querySelector('#demo-auto-label')!;
const hint = demo.querySelector<HTMLElement>('#demo-help')!;
const desktopHint = hint.textContent!;

type Mode = 'desk' | 'wand' | 'fishing' | 'screenshot';
type Side = Extract<ScreenEdge, 'left' | 'right'>;
const usesDesk = (mode: Mode) => mode === 'desk' || mode === 'screenshot';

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
  let selectionDrag: { id: number; x: number; y: number } | undefined;
  let photoTaken = false;
  const userKeys = new Set<number>();
  const scheduled = new Set<number>();
  let propsHidden = false;
  try {
    propsHidden = localStorage.getItem(hidePropsKey) === 'true';
  } catch {
    // The preview is usable even when storage is disabled.
  }
  function applyPropsVisibility() {
    engine.setHachiwareDeskPropsHidden(propsHidden);
    hideProps.setAttribute('aria-pressed', String(propsHidden));
  }
  applyPropsVisibility();
  hideProps.addEventListener('click', () => {
    stopSequence();
    propsHidden = !propsHidden;
    applyPropsVisibility();
    showDesk(propsHidden ? '已隐藏纸箱旁的摆设。' : '已显示讨伐棒和花瓶。');
    pressSampleKey(0x46, 145);
    try {
      localStorage.setItem(hidePropsKey, String(propsHidden));
    } catch {
      // Keep the preference for this page when storage is disabled.
    }
  });

  let mirrored = false;
  try {
    mirrored = localStorage.getItem(mirrorKey) === 'true';
  } catch {
    // The preview is usable even when storage is disabled.
  }
  function applyMirror() {
    engine.setMirrored(mirrored);
    mirror.setAttribute('aria-pressed', String(mirrored));
  }
  applyMirror();
  mirror.addEventListener('click', () => {
    stopSequence();
    mirrored = !mirrored;
    applyMirror();
    try {
      localStorage.setItem(mirrorKey, String(mirrored));
    } catch {
      // Keep the preference for this page when storage is disabled.
    }
    announce(mirrored ? '已左右镜像。' : '已恢复原方向。');
  });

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
    peekButton.textContent = '贴边探头';
    edgeFrame = null;
    edgeCanvas.hidden = pawGroup.hidden = true;
  }

  function peek(side: Side) {
    const startDesk = changeMode('desk');
    demo.dataset.edge = side;
    peekButton.textContent = '收回探头';
    engine.setEdgePeek({
      render([head], mirrorHead) {
        const { clientWidth: width, clientHeight: height } = stage;
        if (!head || !width || !height) return;
        const bounds: HeadBounds = mirrorHead ? [1 - head[2], head[1], 1 - head[0], head[3]] : head;
        edgeFrame = placeCatAtEdge(side, bounds, width, height, .51, { hachiware: true });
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
        if (mirrorHead) {
          edges.translate(width, 0);
          edges.scale(-1, 1);
        }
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
    if (startDesk) engine.start();
    announce(`小八从${side === 'left' ? '左' : '右'}边探出头了。点「收回探头」回来。`);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    if (usesDesk(mode)) engine.resize();
    if (mode === 'wand') wand?.resize(width, height);
    if (mode === 'fishing') fishing?.resize(width, height);
  }

  function animateGame(now: number) {
    const dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (mode === 'wand') wand?.draw(Math.min(.04, dt));
    if (mode === 'fishing' && !fishing?.draw(Math.min(.2, dt))) return;
    gameFrame = requestAnimationFrame(animateGame);
  }

  function changeMode(next: Mode) {
    const focusNeedsModeButton = next !== mode && (
      deskTools.contains(document.activeElement) || document.activeElement === fishAgain || document.activeElement === shutter
    );
    endDesktopDrag();
    clearEdge();
    const startDesk = !usesDesk(mode) && usesDesk(next);
    if (mode === 'screenshot' && next !== 'screenshot') {
      endSelectionDrag();
      engine.setScreenshotPose('cancelled');
      delete demo.dataset.photoTaken;
    }
    if (next !== 'desk') releaseKeys();
    if (usesDesk(mode) && !usesDesk(next)) {
      engine.stop();
    }
    cancelAnimationFrame(gameFrame);
    mode = next;
    demo.dataset.mode = mode;
    for (const button of modeButtons) {
      const active = button.dataset.demoMode === next;
      button.setAttribute('aria-pressed', String(active));
      if (active && focusNeedsModeButton) button.focus({ preventScroll: true });
    }
    stage.classList.remove('is-over-head');
    desk.hidden = !usesDesk(mode);
    deskTools.hidden = mode !== 'desk';
    wandCanvas.hidden = mode !== 'wand';
    fishAgain.hidden = mode !== 'fishing';
    fishingCanvas.hidden = mode !== 'fishing';
    selection.hidden = shutter.hidden = mode !== 'screenshot';
    resize();
    return startDesk;
  }

  function showDesk(message = desktopHint) {
    if (changeMode('desk')) engine.start();
    announce(message);
  }

  function drawSelection(x1: number, y1: number, x2: number, y2: number) {
    Object.assign(selection.style, {
      left: `${Math.min(x1, x2) * 100}%`,
      top: `${Math.min(y1, y2) * 100}%`,
      width: `${Math.abs(x2 - x1) * 100}%`,
      height: `${Math.abs(y2 - y1) * 100}%`,
    });
  }

  function defaultSelection() {
    drawSelection(.2, .16, .8, .83);
  }

  function showScreenshot() {
    const startDesk = changeMode('screenshot');
    photoTaken = false;
    delete demo.dataset.photoTaken;
    defaultSelection();
    shutter.textContent = '按快门';
    engine.setScreenshotPose('selecting');
    if (startDesk) engine.start();
    announce('在画面里拖出取景框，或直接按快门。');
  }

  function takePhoto() {
    if (photoTaken) {
      showScreenshot();
      return;
    }
    endSelectionDrag();
    photoTaken = true;
    demo.dataset.photoTaken = '';
    selection.hidden = true;
    shutter.textContent = '再拍一张';
    engine.setScreenshotPose('saved');
    announce('咔嚓！小八拍好了。桌面版支持保存截图。');
  }

  function endSelectionDrag() {
    if (!selectionDrag) return;
    const { id } = selectionDrag;
    selectionDrag = undefined;
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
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
      fishAgain.disabled = false;
      announce(message);
      if (demoRunning) after(1700, () => {
        stopSequence();
        showDesk('自动演示结束。选一个玩法继续和小八互动吧。');
      });
    });
    fishing.start();
    changeMode('fishing');
    fishAgain.disabled = true;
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
    delete demo.dataset.demoRunning;
    autoplayIcon.textContent = '▶';
    autoplayLabel.textContent = '自动演示';
  }

  function pressSampleKey(code: number, duration: number) {
    if (demoKey !== undefined) engine.onKeyUp(demoKey);
    demoKey = code;
    engine.onKeyDown(code);
    after(duration, () => {
      if (demoKey !== code) return;
      engine.onKeyUp(code);
      demoKey = undefined;
    });
  }

  function typeSample() {
    showDesk('点击画面里的键帽，或直接按键和小八一起打字。');
    for (const [index, key] of [...'HACHI'].entries()) {
      after(index * 250, () => pressSampleKey(key.charCodeAt(0), 155));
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
    demo.dataset.demoRunning = '';
    autoplayIcon.textContent = '■';
    autoplayLabel.textContent = '停止演示';
    typeSample();
    after(1900, pat);
    after(3200, () => peek('right'));
    after(4800, () => game(showWand));
    after(5350, () => wand?.move(.67, .47));
    after(5920, () => wand?.move(.32, .63));
    after(6800, showScreenshot);
    after(7550, () => drawSelection(.3, .23, .73, .69));
    after(8300, takePhoto);
    after(9500, () => game(showFishing));
  });

  for (const button of modeButtons) {
    button.addEventListener('click', () => {
      stopSequence();
      const next = button.dataset.demoMode;
      if (next === mode && next !== 'desk') return;
      switch (next) {
        case 'desk': showDesk(); break;
        case 'wand': game(showWand); break;
        case 'fishing': game(showFishing); break;
        case 'screenshot': showScreenshot(); break;
      }
    });
  }

  type.addEventListener('click', () => {
    stopSequence();
    stage.focus({ preventScroll: true });
    typeSample();
  });
  patButton.addEventListener('click', () => {
    stopSequence();
    pat();
  });
  peekButton.addEventListener('click', () => {
    stopSequence();
    if (demo.dataset.edge) showDesk();
    else peek('right');
  });
  fishAgain.addEventListener('click', () => {
    stopSequence();
    game(showFishing);
  });

  shutter.addEventListener('click', () => {
    stopSequence();
    takePhoto();
  });

  demo.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || (mode === 'desk' && !demo.dataset.edge && !demoRunning)) return;
    event.preventDefault();
    stopSequence();
    showDesk();
  });

  stage.addEventListener('keydown', (event) => {
    if (mode === 'screenshot' && event.target === stage && event.key === 'Enter') {
      event.preventDefault();
      stopSequence();
      takePhoto();
      return;
    }
    if (mode !== 'desk' || event.key.length !== 1 || event.ctrlKey ||
        event.altKey || event.metaKey || event.isComposing) return;
    const key = keyboardEventToVk(event);
    if (key === null) return;
    event.preventDefault();
    stopSequence();
    if (demo.dataset.edge) {
      clearEdge();
      announce(desktopHint);
    }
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

  function selectionPoint(event: PointerEvent) {
    const [x, y] = relative(event);
    return [Math.max(0, Math.min(x, 1)), Math.max(0, Math.min(y, 1))] as const;
  }

  stage.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || event.target === shutter) return;
    stopSequence();
    stage.focus({ preventScroll: true });
    if (mode === 'screenshot') {
      if (photoTaken) return;
      const [x, y] = selectionPoint(event);
      selectionDrag = { id: event.pointerId, x, y };
      stage.setPointerCapture(event.pointerId);
      return;
    }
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
    } else if (head) {
      showDesk();
    } else {
      const key = engine.hitTestKeyAtClientPoint(event.clientX, event.clientY)?.vkCodes[0];
      if (key !== undefined) pressSampleKey(key, 145);
    }
  });

  stage.addEventListener('pointermove', (event) => {
    if (!event.isPrimary) return;
    if (selectionDrag?.id === event.pointerId) {
      drawSelection(selectionDrag.x, selectionDrag.y, ...selectionPoint(event));
      return;
    }
    const [x, y] = relative(event);
    const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1;
    if (mode === 'wand') {
      if (!demoRunning) wand?.move(x, y, inside);
      return;
    }
    if (mode !== 'desk' || demoRunning) return;
    if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 5) return;
        drag.moved = true;
        clearEdge();
        engine.beginPetDrag();
        stage.classList.add('is-dragging');
      }
      desk.style.translate = `${dx}px ${dy * .55}px`;
      engine.movePetDrag(event.clientX - drag.lastX, event.clientY - drag.lastY);
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
    } else if (edgeFrame) {
      engine.onWindowCursor(x, y, true);
    } else {
      const overHead = engine.onPointerMove(event.clientX, event.clientY, inside, true);
      stage.classList.toggle('is-over-head', overHead);
    }
  });

  function endDesktopDrag() {
    if (!drag) return;
    const { id, moved } = drag;
    drag = undefined;
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
    if (moved) engine.endPetDrag();
    desk.style.removeProperty('translate');
    stage.classList.remove('is-dragging');
  }

  function finishDrag(event: PointerEvent, drop: boolean) {
    if (mode === 'wand' && event.pointerType !== 'mouse' && !demoRunning) wand?.move(0, 0, false);
    if (selectionDrag?.id === event.pointerId) {
      const { x, y } = selectionDrag;
      const [endX, endY] = selectionPoint(event);
      endSelectionDrag();
      if (drop && Math.abs(endX - x) >= .02 && Math.abs(endY - y) >= .02) {
        drawSelection(x, y, endX, endY);
        announce('选好了，点「按快门」拍照。');
      } else {
        defaultSelection();
      }
      return;
    }
    if (drag?.id !== event.pointerId) return;
    const { moved } = drag;
    endDesktopDrag();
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
  modes.hidden = deskTools.hidden = autoplay.hidden = hint.hidden = desk.hidden = false;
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
