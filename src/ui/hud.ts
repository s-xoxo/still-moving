import { FRAMES, type FrameId, type ObserverLocation } from '../physics/frames';
import { compareToYardstick, formatElapsed, formatExaggeration, formatKm } from '../physics/format';
import type { MotionTracker } from '../physics/tracker';

export type WarpMode = 'auto' | number;

export interface HudState {
  warp: number;
  warpMode: WarpMode;
  scaleNote: string;
  canFollow: boolean;
  following: boolean;
  followLabel?: string;
  constellations: boolean;
}

export const WARP_OPTIONS: readonly { label: string; mode: WarpMode }[] = [
  { label: '자동', mode: 'auto' },
  { label: '실시간', mode: 1 },
  { label: '×10³', mode: 1e3 },
  { label: '×10⁵', mode: 1e5 },
  { label: '×10⁶', mode: 1e6 },
  { label: '×10¹³', mode: 1e13 },
];

export interface HudCallbacks {
  onSelect(id: FrameId): void;
  onWarpChange(mode: WarpMode): void;
  onFollowChange(on: boolean): void;
  onConstellationsChange(on: boolean): void;
  onObserverChange(obs: ObserverLocation): void;
  onReset(): void;
  onResetCamera(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class Hud {
  private readonly elapsedEl: HTMLElement;
  private readonly sceneTitle: HTMLElement;
  private readonly sceneScale: HTMLElement;
  private readonly sceneExag: HTMLElement;
  private readonly cards = new Map<FrameId, { card: HTMLElement; dist: HTMLElement; sentence: HTMLElement; cmp: HTMLElement; speed: HTMLElement }>();
  private readonly latInput: HTMLInputElement;
  private readonly lonInput: HTMLInputElement;
  private readonly geoStatus: HTMLElement;
  private readonly followBtn: HTMLButtonElement;
  private readonly constBtn: HTMLButtonElement;
  private readonly warpButtons: { btn: HTMLButtonElement; mode: WarpMode }[] = [];
  private active: FrameId = 'orbit';

  constructor(root: HTMLElement, private readonly cb: HudCallbacks) {

    // Header
    const header = el('header', 'hud-header');
    const titleWrap = el('div', 'title-wrap');
    titleWrap.append(el('div', 'eyebrow', 'STILL MOVING'), el('h1', 'title', '당신은 지금도 움직이고 있다'));
    titleWrap.append(el('p', 'tagline', '당신은 가만히 앉아 있지만, 우주에서는 가만히 있지 않습니다.'));
    this.elapsedEl = el('p', 'elapsed');
    titleWrap.append(this.elapsedEl);
    header.append(titleWrap);

    const sceneInfo = el('div', 'scene-info');
    this.sceneTitle = el('div', 'scene-title');
    this.sceneExag = el('div', 'scene-exag');
    this.sceneScale = el('div', 'scene-scale');
    const camRow = el('div', 'btn-row');
    this.followBtn = el('button', 'ghost-btn follow-btn', '지구 시점');
    this.followBtn.addEventListener('click', () => cb.onFollowChange(!this.followBtn.classList.contains('on')));
    const camBtn = el('button', 'ghost-btn', '카메라 초기화');
    camBtn.addEventListener('click', () => cb.onResetCamera());
    this.constBtn = el('button', 'ghost-btn', '별자리');
    this.constBtn.addEventListener('click', () => cb.onConstellationsChange(!this.constBtn.classList.contains('on')));
    camRow.append(this.followBtn, this.constBtn, camBtn);
    const warpRow = el('div', 'btn-row warp-row');
    warpRow.append(el('span', 'warp-label', '시간 배속'));
    for (const o of WARP_OPTIONS) {
      const btn = el('button', 'ghost-btn warp-btn', o.label);
      btn.addEventListener('click', () => cb.onWarpChange(o.mode));
      warpRow.append(btn);
      this.warpButtons.push({ btn, mode: o.mode });
    }
    sceneInfo.append(this.sceneTitle, this.sceneExag, this.sceneScale, camRow, warpRow);
    header.append(sceneInfo);
    root.append(header);

    // Cards
    const deck = el('section', 'deck');
    for (const f of FRAMES) {
      const card = el('button', 'card');
      card.style.setProperty('--accent', f.cssColor);
      card.dataset.frame = f.id;
      const head = el('div', 'card-head');
      head.append(el('span', 'card-name', f.name), el('span', 'card-en', f.nameEn));
      const speed = el('div', 'card-speed', f.speedLabel);
      const dist = el('div', 'card-dist', '0 km');
      const sentence = el('p', 'card-sentence');
      const cmp = el('div', 'card-cmp');
      const ref = el('div', 'card-ref', f.reference);
      card.append(head, speed, dist, sentence, cmp, ref);
      card.title = f.note;
      card.addEventListener('click', () => cb.onSelect(f.id));
      deck.append(card);
      this.cards.set(f.id, { card, dist, sentence, cmp, speed });
    }
    root.append(deck);

    // Footer: closing line, controls, disclaimer
    const footer = el('footer', 'hud-footer');
    footer.append(el('p', 'closing', '당신은 자리에서 일어나지도 않았습니다.'));

    const controls = el('div', 'controls');
    const latLabel = el('label', 'field');
    latLabel.append(el('span', undefined, '위도'));
    this.latInput = el('input');
    this.latInput.type = 'number';
    this.latInput.min = '-90';
    this.latInput.max = '90';
    this.latInput.step = '0.1';
    this.latInput.value = '0';
    latLabel.append(this.latInput);
    const lonLabel = el('label', 'field');
    lonLabel.append(el('span', undefined, '경도'));
    this.lonInput = el('input');
    this.lonInput.type = 'number';
    this.lonInput.min = '-180';
    this.lonInput.max = '180';
    this.lonInput.step = '0.1';
    this.lonInput.value = '0';
    lonLabel.append(this.lonInput);
    const apply = () => this.emitObserver();
    this.latInput.addEventListener('change', apply);
    this.lonInput.addEventListener('change', apply);

    const geoBtn = el('button', 'ghost-btn', '내 위치 사용');
    this.geoStatus = el('span', 'geo-status');
    geoBtn.addEventListener('click', () => this.requestGeolocation());
    const resetBtn = el('button', 'ghost-btn', '처음부터 다시');
    resetBtn.addEventListener('click', () => cb.onReset());
    controls.append(latLabel, lonLabel, geoBtn, this.geoStatus, resetBtn);
    footer.append(controls);

    footer.append(
      el('p', 'disclaimer', '물리학적으로 절대적인 정지 좌표계는 없습니다. 네 거리는 서로 다른 기준계에서 따로 잰 값이므로 합산하지 않습니다. 궤적은 보이도록 시간 배율을 곱해 그리며, 배율은 화면 우측 상단에 표시됩니다.'),
    );
    root.append(footer);
    this.setActive(this.active);
  }

  private emitObserver(): void {
    const lat = Math.max(-90, Math.min(90, Number(this.latInput.value) || 0));
    const lon = Math.max(-180, Math.min(180, Number(this.lonInput.value) || 0));
    this.latInput.value = String(lat);
    this.lonInput.value = String(lon);
    this.cb.onObserverChange({ latitudeDeg: lat, longitudeDeg: lon });
  }

  private requestGeolocation(): void {
    if (!('geolocation' in navigator)) {
      this.geoStatus.textContent = '이 브라우저는 위치를 지원하지 않습니다';
      return;
    }
    this.geoStatus.textContent = '위치 확인 중…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.latInput.value = pos.coords.latitude.toFixed(2);
        this.lonInput.value = pos.coords.longitude.toFixed(2);
        this.geoStatus.textContent = '현재 위치 적용됨';
        this.emitObserver();
      },
      () => {
        this.geoStatus.textContent = '위치를 가져올 수 없어 적도(0°)를 사용합니다';
      },
      { timeout: 8000, maximumAge: 600_000 },
    );
  }

  setActive(id: FrameId): void {
    this.active = id;
    for (const [fid, c] of this.cards) c.card.classList.toggle('active', fid === id);
    const f = FRAMES.find((x) => x.id === id)!;
    this.sceneTitle.textContent = `${f.name} · ${f.nameEn}`;
    this.sceneTitle.style.color = f.cssColor;
  }

  update(tracker: MotionTracker, state: HudState): void {
    this.elapsedEl.textContent = `당신은 이 페이지에 ${formatElapsed(tracker.elapsedS)} 동안 머물렀습니다.`;
    const obs = tracker.observer;
    for (const f of FRAMES) {
      const c = this.cards.get(f.id)!;
      const km = tracker.distanceKm(f.id);
      const txt = formatKm(km);
      c.dist.textContent = txt;
      c.sentence.textContent = f.sentence(obs).replace('{d}', txt);
      c.cmp.textContent = km > 0 ? `≈ ${compareToYardstick(km)}` : '';
      if (f.id === 'rotation') {
        c.speed.textContent = `약 ${f.speedKms(new Date(), obs).toFixed(3)} km/s (위도 ${obs.latitudeDeg.toFixed(1)}°)`;
      } else if (f.id === 'orbit') {
        c.speed.textContent = `약 ${f.speedKms(new Date(), obs).toFixed(2)} km/s (오늘)`;
      }
    }
    this.sceneExag.textContent = state.warp > 1 ? `화면 시간 배속 ${formatExaggeration(state.warp)} (수치는 실시간)` : '화면 실시간 · 수치도 실시간';
    this.sceneScale.textContent = state.scaleNote;
    this.followBtn.hidden = !state.canFollow;
    this.followBtn.textContent = state.followLabel ?? '추적 시점';
    this.followBtn.classList.toggle('on', state.following);
    this.constBtn.classList.toggle('on', state.constellations);
    for (const w of this.warpButtons) w.btn.classList.toggle('on', w.mode === state.warpMode);
  }
}
