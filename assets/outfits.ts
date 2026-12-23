import { catAudio } from '../vendor/kurocat/src/audio';
import { KuroCatEngine3D } from '../vendor/kurocat/src/catEngine3d';
import { HACHIWARE } from '../vendor/kurocat/src/catSkins';
import { setInstalledOutfits, type OfficialOutfit } from '../vendor/kurocat/src/hachiwareOutfits';
import { createEdgePeekView } from '../vendor/kurocat/src/edgePeekView';
import type { ScreenEdge } from '../vendor/kurocat/src/screenEdgePeek';
import classicIcon from '../vendor/kurocat/src/assets/hachiware/classic.png';

import { marketAttribution, marketOutfits, marketPage, refreshMarketTags } from '../vendor/kurocat/src/hachiwareMarket';
import { inspectOutfitGlb, MAX_MODEL_BYTES } from './outfit-glb.mjs';

const CLASSIC = { id: 'classic', name: '原版', version: 0, rigVersion: 1, sha256: '', bytes: 0 };
const LOCAL_ID = 'local-preview';
const CACHE_KEY = 'hachiware-market';
const stage = document.querySelector<HTMLElement>('#outfit-stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#outfit-canvas')!;
const fallback = document.querySelector<HTMLImageElement>('#stage-fallback')!;
const status = document.querySelector<HTMLElement>('#stage-status')!;
const catalogStatus = document.querySelector<HTMLElement>('#catalog-status')!;
const list = document.querySelector<HTMLElement>('#outfit-list')!;
const nameEl = document.querySelector<HTMLElement>('#current-outfit-name')!;
const metaEl = document.querySelector<HTMLElement>('#current-outfit-meta')!;
const prevButton = document.querySelector<HTMLButtonElement>('#prev-outfit-btn')!;
const nextButton = document.querySelector<HTMLButtonElement>('#next-outfit-btn')!;
const poseButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-pose]')];
const peekEdgeTools = document.querySelector<HTMLElement>('#peek-edge-tools')!;
const peekEdgeButtons = [...peekEdgeTools.querySelectorAll<HTMLButtonElement>('[data-edge]')];
const peekCanvas = document.querySelector<HTMLCanvasElement>('#outfit-peek-canvas')!;
const peekPaws = document.querySelector<HTMLElement>('#outfit-peek-paws')!;
const actionButton = document.querySelector<HTMLButtonElement>('#outfit-action')!;
const patButton = document.querySelector<HTMLButtonElement>('#pat-btn')!;
const hideHeldButton = document.querySelector<HTMLButtonElement>('#hide-held-props')!;
const resetButton = document.querySelector<HTMLButtonElement>('#reset-view-btn')!;

const search = document.querySelector<HTMLInputElement>('#market-search')!;
const source = document.querySelector<HTMLSelectElement>('#market-source')!;
const tag = document.querySelector<HTMLSelectElement>('#market-tag')!;
const sort = document.querySelector<HTMLSelectElement>('#market-sort')!;
const classicButton = document.querySelector<HTMLButtonElement>('#classic-outfit-btn')!;
const pagination = document.querySelector<HTMLElement>('.market-pagination')!;
const pageStatus = document.querySelector<HTMLElement>('#market-page')!;
const prevPage = document.querySelector<HTMLButtonElement>('#market-prev')!;
const nextPage = document.querySelector<HTMLButtonElement>('#market-next')!;
const refreshButton = document.querySelector<HTMLButtonElement>('#catalog-refresh')!;
const filePicker = document.querySelector<HTMLInputElement>('#local-outfit-file')!;
const loadingOverlay = document.querySelector<HTMLElement>('#stage-overlay')!;
const overlayText = document.querySelector<HTMLElement>('#stage-overlay-text')!;
const spinner = document.querySelector<HTMLElement>('#stage-spinner')!;
const retryButton = document.querySelector<HTMLButtonElement>('#retry-outfit-btn')!;
let engine: KuroCatEngine3D | undefined;
let typing = false;
let peeking = false;
let peekEdge: ScreenEdge = 'right';
let typeTimer = 0;
const peekView = createEdgePeekView(
  canvas,
  peekCanvas,
  peekPaws,
  () => ({ hachiware: true, pawColor: HACHIWARE.pawColor, pawOutlineColor: HACHIWARE.pawOutlineColor }),
);
let demoKey: number | undefined;
let loadSeq = 0;
let catalog: OfficialOutfit[] = [];
let matches: OfficialOutfit[] = [];
let selected: OfficialOutfit = CLASSIC;
let currentPage = 1;
let catalogMessage = '';
let local: { outfit: OfficialOutfit; data: ArrayBuffer } | undefined;
let refreshing = false;
const thumbnailObserver = new IntersectionObserver((entries, observer) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    const image = entry.target as HTMLImageElement;
    if (image.isConnected && image.dataset.thumbnail) image.src = image.dataset.thumbnail;
  }
});

function outfitThumbnail(option: OfficialOutfit): string | undefined {
  if (option.id === CLASSIC.id) return classicIcon;
  if (option.thumbnail) return `./outfits/${encodeURIComponent(option.id)}-${option.version}.png`;
}

function describe(option: OfficialOutfit): string {
  if (option.id === CLASSIC.id) return '小八的经典造型';
  if (option.id === LOCAL_ID) return '本地文件 · SHA-256 ' + option.sha256;
  const dates = option.holidayDates?.map(([month, day]) => `${month} 月 ${day} 日`);
  return [...marketAttribution(option),
    ...(option.tags ?? []), option.publishedAt, dates?.length ? `自动换装 ${dates.join('、')}` : undefined]
    .filter(Boolean).join(' · ');
}

function makeCard(option: OfficialOutfit): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'outfit-card';
  button.dataset.outfit = option.id;
  const thumbnail = outfitThumbnail(option);
  const image = document.createElement('img');
  image.alt = '';
  if (thumbnail) {
    image.dataset.thumbnail = thumbnail;
    thumbnailObserver.observe(image);
  } else {
    image.hidden = true;
  }
  const info = document.createElement('span');
  info.className = 'outfit-card-info';
  const title = document.createElement('span');
  title.className = 'outfit-card-name';
  title.textContent = option.name;
  const desc = document.createElement('span');
  desc.className = 'outfit-card-desc';
  desc.textContent = describe(option);
  const cta = document.createElement('span');
  cta.className = 'outfit-card-cta';
  info.append(title, desc);
  button.append(image, info, cta);
  button.addEventListener('click', () => { void selectOutfit(option); });
  return button;
}

function updateSelectionUi(): void {
  nameEl.textContent = selected.name;
  metaEl.textContent = describe(selected);
  classicButton.setAttribute('aria-pressed', String(selected.id === CLASSIC.id));
  for (const button of list.querySelectorAll<HTMLButtonElement>('.outfit-card')) {
    const active = button.dataset.outfit === selected.id;
    button.setAttribute('aria-pressed', String(active));
    button.querySelector('.outfit-card-cta')!.textContent = active ? '已选择' : '试穿 ›';
  }
}

function renderCards(): void {
  const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.outfit : undefined;
  matches = marketOutfits(catalog, search.value, source.value, tag.value, sort.value);
  const page = marketPage(matches, currentPage);
  currentPage = page.page;
  for (const image of list.querySelectorAll('img')) thumbnailObserver.unobserve(image);
  list.replaceChildren(...page.outfits.map(makeCard));
  pagination.hidden = !catalog.length;
  catalogStatus.textContent = catalogMessage;
  pageStatus.textContent = page.label;
  prevPage.disabled = page.page <= 1;
  nextPage.disabled = page.page >= page.pages;
  updateSelectionUi();
  if (focused) (list.querySelector<HTMLButtonElement>(`[data-outfit="${CSS.escape(focused)}"]`) ?? search).focus();
}

for (const [button, change, fallback] of [[prevPage, -1, nextPage], [nextPage, 1, prevPage]] as const) {
  button.addEventListener('click', () => {
    currentPage += change;
    renderCards();
    if (button.disabled) (fallback.disabled ? search : fallback).focus();
  });
}
for (const control of [search, source, tag, sort]) {
  control.addEventListener(control === search ? 'input' : 'change', () => {
    currentPage = 1;
    renderCards();
  });
}
classicButton.addEventListener('click', () => { void selectOutfit(CLASSIC); });

function stepOutfit(direction: 1 | -1): void {
  const options = [CLASSIC, ...matches];
  const index = Math.max(0, options.findIndex((item) => item.id === selected.id));
  void selectOutfit(options[(index + direction + options.length) % options.length]);
}
prevButton.addEventListener('click', () => stepOutfit(-1));
nextButton.addEventListener('click', () => stepOutfit(1));
stage.addEventListener('keydown', (event) => {
  if (event.target !== stage) return;
  if (event.key === 'Escape' && peeking) {
    event.preventDefault();
    setPose('stand');
    return;
  }
  if (peeking || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  engine?.addOrbitDelta(event.key === 'ArrowLeft' ? -20 : 20, 0);
});

function stopTyping(): void {
  window.clearTimeout(typeTimer);
  if (demoKey !== undefined) engine?.onKeyUp(demoKey);
  demoKey = undefined;
}

function syncPeekUrl(): void {
  const url = new URL(location.href);
  if (peeking) url.searchParams.set('peek', peekEdge);
  else url.searchParams.delete('peek');
  history.replaceState(null, '', url);
}

function setPeekEdge(edge: ScreenEdge): void {
  peekEdge = edge;
  for (const button of peekEdgeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.edge === edge));
  }
  if (peeking) {
    stage.dataset.peekEdge = edge;
    engine?.setEdgePeek(peekView.setEdge(edge));
    status.textContent = poseHint();
    syncPeekUrl();
  }
}

for (const button of peekEdgeButtons) {
  button.addEventListener('click', () => setPeekEdge(button.dataset.edge as ScreenEdge));
}

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
motionPreference.addEventListener('change', syncActionButton);
function syncActionButton(): void {
  actionButton.disabled = motionPreference.matches || typing || peeking || hideHeldButton.getAttribute('aria-pressed') === 'true';
  actionButton.title = motionPreference.matches ? '已开启减少动态效果' : '站立并显示手持物时可演示';
}

function setPose(next: 'stand' | 'type' | 'peek'): void {
  typing = next === 'type';
  peeking = next === 'peek';
  stopTyping();
  engine?.setEdgePeek(peeking ? peekView.setEdge(peekEdge) : peekView.setEdge(null));
  if (peeking) {
    stage.dataset.peekEdge = peekEdge;
    engine?.resetOrbit();
  } else {
    delete stage.dataset.peekEdge;
  }
  peekEdgeTools.hidden = !peeking;
  patButton.disabled = peeking;
  syncActionButton();
  engine?.setKeyboardHidden(!typing);
  engine?.setHachiwareDeskPropsHidden(true);
  for (const button of poseButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.pose === next));
  }
  status.textContent = poseHint();
  syncPeekUrl();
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

function poseHint(): string {
  if (peeking) {
    const label = { left: '左', right: '右', top: '上', bottom: '下' }[peekEdge];
    return `小八正贴在屏幕${label}边缘探头，移动鼠标可让他看你`;
  }
  return typing ? '小八正在坐姿打字' : '拖动小八可 360° 查看装扮';
}

async function hash(data: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifiedRemoteModel(option: OfficialOutfit): Promise<ArrayBuffer> {
  const response = await fetch(`./outfits/${encodeURIComponent(option.id)}-${option.version}.glb`);
  if (!response.ok) throw new Error(`模型暂不可用 (${response.status})`);
  const data = await response.arrayBuffer();
  if (data.byteLength !== option.bytes || await hash(data) !== option.sha256) throw new Error('模型大小或 SHA-256 不匹配');
  inspectOutfitGlb(new Uint8Array(data));
  return data;
}

function showLoading(message: string): void {
  loadingOverlay.hidden = false;
  spinner.hidden = false;
  retryButton.hidden = true;
  overlayText.textContent = message;
}

async function selectOutfit(option: OfficialOutfit): Promise<void> {
  const seq = ++loadSeq;
  selected = option;
  delete stage.dataset.loadedOutfit;
  hideHeldButton.hidden = actionButton.hidden = true;
  updateSelectionUi();
  const url = new URL(location.href);
  if (option.id === CLASSIC.id || option.id === LOCAL_ID) url.searchParams.delete('outfit');
  else url.searchParams.set('outfit', option.id);
  history.replaceState(null, '', url);
  if (!engine) {
    const thumbnail = outfitThumbnail(option);
    fallback.hidden = !thumbnail;
    if (thumbnail) fallback.src = thumbnail;
    fallback.alt = `${option.name}预览图`;
    loadingOverlay.hidden = true;
    return;
  }
  showLoading(`正在加载「${option.name}」…`);
  const draft = local;
  setInstalledOutfits(option.id === CLASSIC.id ? [] : [option]);
  try {
    await engine.loadHachiwareOutfit(option.id, option.id === LOCAL_ID && draft
      ? async () => draft.data : verifiedRemoteModel);
    if (seq !== loadSeq) return;
    stage.dataset.loadedOutfit = option.id;
    hideHeldButton.hidden = !engine.hasHachiwareHeldProp;
    actionButton.hidden = !engine.hasHachiwareOutfitAction;
    syncActionButton();
    loadingOverlay.hidden = true;
    status.textContent = poseHint();
  } catch (error) {
    if (seq !== loadSeq) return;
    spinner.hidden = true;
    overlayText.textContent = `「${option.name}」试穿失败：${String(error)}`;
    retryButton.hidden = false;
  }
}
retryButton.addEventListener('click', () => { void selectOutfit(selected); });

async function previewLocal(file: File): Promise<void> {
  const seq = ++loadSeq;
  if (!engine) {
    status.textContent = '当前浏览器无法开启 3D 试穿。';
    return;
  }
  engine.setHachiwareOutfit('classic');
  selected = CLASSIC;
  delete stage.dataset.loadedOutfit;
  hideHeldButton.hidden = actionButton.hidden = true;
  updateSelectionUi();
  showLoading('正在读取本地文件…');
  try {
    if (file.size > MAX_MODEL_BYTES) throw new Error('GLB 文件须小于或等于 4 MiB');
    const data = await file.arrayBuffer();
    inspectOutfitGlb(new Uint8Array(data));
    const digest = await hash(data);
    if (seq !== loadSeq) return;
    local = { outfit: { id: LOCAL_ID, name: file.name, version: 1, rigVersion: 1, sha256: digest, bytes: data.byteLength }, data };
    await selectOutfit(local.outfit);
  } catch (error) {
    if (seq !== loadSeq) return;
    spinner.hidden = true;
    overlayText.textContent = `无法试穿本地文件：${String(error)}`;
  }
}
document.querySelector('#choose-local')?.addEventListener('click', () => filePicker.click());
filePicker.addEventListener('change', () => {
  const file = filePicker.files?.[0];
  filePicker.value = '';
  if (file) void previewLocal(file);
});
stage.addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
stage.addEventListener('drop', (event) => {
  event.preventDefault();
  const file = event.dataTransfer?.files[0];
  if (file) void previewLocal(file);
});

const prompt = document.querySelector<HTMLTextAreaElement>('#submission-prompt')!;
document.querySelector('#copy-prompt')?.addEventListener('click', async () => {
  const copyStatus = document.querySelector('#copy-status')!;
  try {
    await navigator.clipboard.writeText(prompt.value);
    copyStatus.textContent = '已复制指令';
  } catch {
    prompt.focus();
    prompt.select();
    copyStatus.textContent = '指令已选中，可按 Ctrl+C 或 ⌘C 复制';
  }
});

for (const button of poseButtons) {
  button.addEventListener('click', () => {
    const next = button.dataset.pose;
    setPose(next === 'type' || next === 'peek' ? next : 'stand');
  });
}
hideHeldButton.addEventListener('click', () => {
  const hidden = hideHeldButton.getAttribute('aria-pressed') !== 'true';
  engine?.setHachiwareHeldPropsHidden(hidden);
  hideHeldButton.setAttribute('aria-pressed', String(hidden));
  syncActionButton();
});
actionButton.addEventListener('click', () => engine?.playHachiwareOutfitAction());
resetButton.addEventListener('click', () => engine?.resetOrbit());

let rubTimer = 0;
patButton.addEventListener('click', () => {
  if (!engine || peeking) return;
  window.clearTimeout(rubTimer);
  const rub = (offset: number) => engine.onWindowCursor(0.5 + offset, 0.42, true);
  rub(0);
  rubTimer = window.setTimeout(() => rub(-0.03), 140);
  rubTimer = window.setTimeout(() => rub(0.03), 280);
});

let drag: { id: number; x: number; y: number; moved: boolean } | undefined;
stage.addEventListener('pointerdown', (event) => {
  if (peeking || !event.isPrimary || event.button !== 0 || !engine) return;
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

function parseCatalog(text: string): OfficialOutfit[] {
  if (new TextEncoder().encode(text).length > 512 * 1024) throw new Error('目录过大');
  const data = JSON.parse(text);
  if (data.schemaVersion !== 2 || !Array.isArray(data.outfits) || data.outfits.length > 500) throw new Error('目录格式无效');
  const ids = new Set<string>();
  for (const item of data.outfits) {
    if (!/^[a-z0-9-]{1,48}$/.test(item.id) || item.id === 'classic' || item.id === LOCAL_ID || ids.has(item.id)
      || !['official', 'community'].includes(item.source) || typeof item.name !== 'string' || typeof item.author !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(item.publishedAt) || !Array.isArray(item.tags)
      || item.tags.some((value: unknown) => typeof value !== 'string')
      || !Number.isInteger(item.version) || item.version < 1 || !/^[a-f0-9]{64}$/.test(item.sha256)
      || !Number.isInteger(item.bytes) || item.bytes < 32 || item.bytes > MAX_MODEL_BYTES
      || (item.holidayDates != null && (!Array.isArray(item.holidayDates)
        || item.holidayDates.some((date: unknown) => !Array.isArray(date) || date.length !== 2)))) {
      throw new Error('目录包含无效装扮');
    }
    ids.add(item.id);
  }
  return data.outfits.filter((outfit: OfficialOutfit) => outfit.rigVersion === 1);
}

function applyCatalog(text: string, at: number): void {
  catalog = parseCatalog(text);
  catalogMessage = at ? `更新于 ${new Date(at).toLocaleString()}` : '';
  refreshMarketTags(tag, catalog);
  renderCards();
}

async function refreshCatalog(): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  refreshButton.setAttribute('aria-busy', 'true');
  catalogStatus.textContent = '正在刷新目录…';
  try {
    const response = await fetch('./outfits/index.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`目录读取失败 (${response.status})`);
    const text = await response.text();
    const at = Date.now();
    applyCatalog(text, at);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ text, at })); } catch { /* storage unavailable */ }
  } catch (error) {
    if (!catalog.length || !catalogMessage.startsWith('刷新失败')) {
      catalogMessage = catalog.length ? `刷新失败，显示缓存 · ${catalogMessage}` : `装扮目录加载失败：${String(error)}`;
    }
    renderCards();
  } finally {
    refreshing = false;
    refreshButton.removeAttribute('aria-busy');
  }
}
refreshButton.addEventListener('click', () => { void refreshCatalog(); });

async function bootstrap(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const requested = params.get('outfit');
  const requestedPeek = params.get('peek');
  const startedAt = loadSeq;
  try {
    catAudio.setEnabled(false);
    engine = new KuroCatEngine3D(canvas, { embedded: true });
    engine.setCatSkin(HACHIWARE);
    engine.setKeyboardConfig('65', 'viewer');
    // Leave room for caps above the ears, including during the idle bounce.
    engine.setRenderScale(0.96);
    new ResizeObserver(() => engine?.resize()).observe(stage);
    if (requestedPeek === 'left' || requestedPeek === 'right' || requestedPeek === 'top' || requestedPeek === 'bottom') {
      setPeekEdge(requestedPeek);
      setPose('peek');
    } else {
      setPose('stand');
    }
    engine.start();
    window.addEventListener('pagehide', () => { stopTyping(); engine?.setEdgePeek(peekView.setEdge(null)); }, { once: true });
  } catch {
    engine = undefined;
    canvas.hidden = true;
    fallback.src = classicIcon;
    fallback.hidden = false;
    for (const button of [...poseButtons, ...peekEdgeButtons, patButton, resetButton]) button.disabled = true;
    status.textContent = '当前浏览器无法开启 3D 试穿，已显示预览图。';
  }
  renderCards();
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (saved) applyCatalog(saved.text, saved.at);
  } catch { /* corrupt or unavailable cache */ }
  if (location.hostname === '127.0.0.1') {
    const token = new URLSearchParams(location.search).get('local-preview');
    if (token && /^[a-f0-9]{32}$/.test(token)) {
      const seq = loadSeq;
      try {
        const response = await fetch(`./__outfit_preview/${token}.glb`, { cache: 'no-store' });
        if (!response.ok) throw new Error('本机预览服务未找到文件');
        const blob = await response.blob();
        if (seq === loadSeq) await previewLocal(new File([blob], 'model.glb'));
      } catch (error) {
        if (seq === loadSeq) status.textContent = String(error);
      }
      return;
    }
  }
  await refreshCatalog();
  const direct = catalog.find(({ id }) => id === requested);
  if (direct && loadSeq === startedAt) await selectOutfit(direct);
  else if (requested && loadSeq === startedAt) status.textContent = '这套装扮当前不在市场中。';
}
void bootstrap();
