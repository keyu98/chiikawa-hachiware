import { catAudio } from '../vendor/kurocat/src/audio';
import { KuroCatEngine3D } from '../vendor/kurocat/src/catEngine3d';
import { HACHIWARE } from '../vendor/kurocat/src/catSkins';
import { setInstalledOutfits, type OfficialOutfit } from '../vendor/kurocat/src/hachiwareOutfits';
import classicIcon from '../vendor/kurocat/src/assets/hachiware/classic.png';

interface CatalogOption {
  id: string;
  name: string;
  version?: number;
  thumbnail?: boolean;
  holidayDates?: readonly (readonly [number, number])[];
}

const CLASSIC: CatalogOption = { id: 'classic', name: '原版' };
const stage = document.querySelector<HTMLElement>('#outfit-stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#outfit-canvas')!;
const fallback = document.querySelector<HTMLImageElement>('#stage-fallback')!;
const status = document.querySelector<HTMLElement>('#stage-status')!;
const catalogStatus = document.querySelector<HTMLElement>('#catalog-status')!;
const list = document.querySelector<HTMLElement>('#outfit-list')!;
const nameEl = document.querySelector<HTMLElement>('#current-outfit-name')!;
const metaEl = document.querySelector<HTMLElement>('#current-outfit-meta')!;
const counterEl = document.querySelector<HTMLElement>('#stage-counter')!;
const prevButton = document.querySelector<HTMLButtonElement>('#prev-outfit-btn')!;
const nextButton = document.querySelector<HTMLButtonElement>('#next-outfit-btn')!;
const poseButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-pose]')];
const patButton = document.querySelector<HTMLButtonElement>('#pat-btn')!;
const resetButton = document.querySelector<HTMLButtonElement>('#reset-view-btn')!;

function outfitThumbnail(option: CatalogOption): string {
  return option.id === CLASSIC.id
    ? classicIcon
    : `./outfits/${encodeURIComponent(option.id)}-${option.version}.png`;
}

function holidayLabel(option: CatalogOption): string | undefined {
  const dates = option.holidayDates;
  if (!dates?.length) return undefined;
  const formatted = dates.map(([month, day]) => `${month} 月 ${day} 日`);
  return `节日自动换装：${formatted.join('、')}`;
}

function describe(option: CatalogOption): string {
  if (option.id === CLASSIC.id) return '小八的经典造型';
  return holidayLabel(option) ?? '官方装扮';
}

let options: CatalogOption[] = [CLASSIC];
let selectedId = CLASSIC.id;
let engine: KuroCatEngine3D | undefined;
let typing = false;
let typeTimer = 0;
let demoKey: number | undefined;
const cards = new Map<string, HTMLButtonElement>();

function renderCards(): void {
  for (const option of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'outfit-card';
    button.setAttribute('aria-pressed', String(option.id === selectedId));
    const image = document.createElement('img');
    image.src = outfitThumbnail(option);
    image.alt = '';
    image.loading = 'lazy';
    if (option.id !== CLASSIC.id && !option.thumbnail) image.hidden = true;
    const info = document.createElement('span');
    info.className = 'outfit-card-info';
    const title = document.createElement('span');
    title.className = 'outfit-card-name';
    title.textContent = option.name;
    const desc = document.createElement('span');
    desc.className = 'outfit-card-desc';
    desc.textContent = describe(option);
    info.append(title, desc);
    const cta = document.createElement('span');
    cta.className = 'outfit-card-cta';
    cta.textContent = option.id === selectedId ? '试穿中 ✓' : '试穿 ›';
    button.append(image, info, cta);
    button.addEventListener('click', () => selectOutfit(option.id, true));
    list.append(button);
    cards.set(option.id, button);
  }
}

function updateSelectionUi(option: CatalogOption): void {
  nameEl.textContent = option.name;
  metaEl.textContent = describe(option);
  const index = options.findIndex((item) => item.id === option.id);
  counterEl.textContent = `${index + 1} / ${options.length}`;
  for (const [id, card] of cards) {
    const active = id === option.id;
    card.setAttribute('aria-pressed', String(active));
    card.querySelector<HTMLElement>('.outfit-card-cta')!.textContent = active ? '试穿中 ✓' : '试穿 ›';
    if (active) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function stepOutfit(direction: 1 | -1): void {
  const index = options.findIndex((item) => item.id === selectedId);
  const next = options[(index + direction + options.length) % options.length];
  if (next) selectOutfit(next.id, true);
}

prevButton.addEventListener('click', () => stepOutfit(-1));
nextButton.addEventListener('click', () => stepOutfit(1));
document.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, [contenteditable="true"]')) return;
  if (event.key === 'ArrowLeft') { event.preventDefault(); stepOutfit(-1); }
  if (event.key === 'ArrowRight') { event.preventDefault(); stepOutfit(1); }
});

function stopTyping(): void {
  window.clearTimeout(typeTimer);
  if (demoKey !== undefined) engine?.onKeyUp(demoKey);
  demoKey = undefined;
}

function setPose(next: 'stand' | 'type'): void {
  typing = next === 'type';
  stopTyping();
  engine?.setKeyboardHidden(!typing);
  engine?.setHachiwareDeskPropsHidden(true);
  for (const button of poseButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.pose === next));
  }
  status.textContent = poseHint();
  if (!typing) return;
  const sequence = [...'HACHIWARE'];
  let index = 0;
  const pressNext = () => {
    if (!typing || !engine) return;
    const key = sequence[index++ % sequence.length].charCodeAt(0);
    demoKey = key;
    engine.onKeyDown(key);
    typeTimer = window.setTimeout(() => {
      engine?.onKeyUp(key);
      demoKey = undefined;
      typeTimer = window.setTimeout(pressNext, 140);
    }, 130);
  };
  pressNext();
}

const loadingOverlay = document.querySelector<HTMLElement>('#stage-overlay')!;
const overlayText = document.querySelector<HTMLElement>('#stage-overlay-text')!;
const spinner = document.querySelector<HTMLElement>('#stage-spinner')!;
const retryButton = document.querySelector<HTMLButtonElement>('#retry-outfit-btn')!;
let loadSeq = 0;

function poseHint(): string {
  return typing ? '小八坐着敲键盘，袖子会跟随前爪弯曲' : '拖动小八可 360° 查看装扮细节';
}

async function selectOutfit(id: string, updateUrl: boolean): Promise<void> {
  const option = options.find((item) => item.id === id) ?? CLASSIC;
  const seq = ++loadSeq;
  selectedId = option.id;
  updateSelectionUi(option);
  if (updateUrl) {
    const url = new URL(location.href);
    if (option.id === CLASSIC.id) url.searchParams.delete('outfit');
    else url.searchParams.set('outfit', option.id);
    history.replaceState(null, '', url);
    stage.classList.remove('swapping');
    void stage.offsetWidth;
    stage.classList.add('swapping');
  }
  if (!engine) {
    fallback.src = outfitThumbnail(option);
    fallback.alt = `${option.name}预览图`;
    fallback.hidden = false;
    return;
  }
  loadingOverlay.hidden = false;
  spinner.hidden = false;
  retryButton.hidden = true;
  overlayText.textContent = `正在加载「${option.name}」…`;
  setInstalledOutfits(options.filter((item): item is OfficialOutfit => item.id !== CLASSIC.id) as OfficialOutfit[]);
  try {
    await engine.loadHachiwareOutfit(option.id);
    if (seq !== loadSeq) return;
    loadingOverlay.hidden = true;
    status.textContent = poseHint();
  } catch {
    if (seq !== loadSeq) return;
    spinner.hidden = true;
    overlayText.textContent = `「${option.name}」加载失败，请检查网络后重试`;
    retryButton.hidden = false;
  }
}

retryButton.addEventListener('click', () => { void selectOutfit(selectedId, false); });

for (const button of poseButtons) {
  button.addEventListener('click', () => setPose(button.dataset.pose === 'type' ? 'type' : 'stand'));
}
resetButton.addEventListener('click', () => engine?.resetOrbit());

let rubTimer = 0;
patButton.addEventListener('click', () => {
  if (!engine) return;
  window.clearTimeout(rubTimer);
  const rub = (offset: number) => engine.onWindowCursor(0.5 + offset, 0.42, true);
  rub(0);
  rubTimer = window.setTimeout(() => rub(-0.03), 140);
  rubTimer = window.setTimeout(() => rub(0.03), 280);
});

let drag: { id: number; x: number; y: number; moved: boolean } | undefined;
stage.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0 || !engine) return;
  if ((event.target as HTMLElement).closest('button')) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove', (event) => {
  const rect = stage.getBoundingClientRect();
  const rx = (event.clientX - rect.left) / rect.width;
  const ry = (event.clientY - rect.top) / rect.height;
  if (!drag || drag.id !== event.pointerId) {
    engine?.onWindowCursor(rx, ry, true);
    return;
  }
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  stage.classList.add('dragging');
  engine?.addOrbitDelta(-dx * 0.45, dy * 0.25);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
function finishPointer(event: PointerEvent): void {
  if (!drag || drag.id !== event.pointerId) return;
  const wasDrag = drag.moved;
  drag = undefined;
  stage.classList.remove('dragging');
  if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
  if (!wasDrag) patButton.click();
}
stage.addEventListener('pointerup', finishPointer);
stage.addEventListener('pointercancel', finishPointer);

async function bootstrap(): Promise<void> {
  const response = await fetch('./outfits/index.json');
  if (!response.ok) throw new Error(`目录读取失败 (${response.status})`);
  const catalog = await response.json() as { schemaVersion?: number; outfits?: OfficialOutfit[] };
  if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.outfits)) {
    throw new Error('装扮目录格式无效');
  }
  const compatible = catalog.outfits.filter((item) => item.rigVersion === 1);
  options = [CLASSIC, ...compatible];
  catalogStatus.textContent = `共 ${compatible.length} 套官方装扮`;
  const requested = new URLSearchParams(location.search).get('outfit');
  selectedId = options.some((item) => item.id === requested) ? requested! : compatible[0]?.id ?? CLASSIC.id;
  renderCards();

  try {
    catAudio.setEnabled(false);
    engine = new KuroCatEngine3D(canvas, { embedded: true });
    engine.setCatSkin(HACHIWARE);
    engine.setKeyboardConfig('65', 'viewer');
    engine.setRenderScale(1.08);
    new ResizeObserver(() => engine?.resize()).observe(stage);
    selectOutfit(selectedId, false);
    setPose('stand');
    engine.start();
    window.addEventListener('pagehide', stopTyping, { once: true });
  } catch {
    engine = undefined;
    canvas.hidden = true;
    stage.style.cursor = 'default';
    for (const button of [...poseButtons, patButton, resetButton]) button.disabled = true;
    selectOutfit(selectedId, false);
    status.textContent = '当前浏览器无法开启 3D 试穿，已显示预览图。';
  }
}

void bootstrap().catch((error) => {
  catalogStatus.textContent = '装扮目录加载失败，请稍后重试';
  status.textContent = String(error);
});
