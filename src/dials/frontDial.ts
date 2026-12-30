// 앞면 다이얼 인쇄·구동 — 다이얼 구조(dialStructure)에 고해상도 정적 인쇄·값 글자 아틀라스·세계시 디스크 인쇄를 얹고 바늘 19개를 돌린다
import * as THREE from 'three';
import { AppState } from '../appState';
import { getLang, type Lang } from '../core/i18n';
import type { CalendarReadout } from '../movement/modules/perpetualCalendar';
import type { AstroReadout } from '../movement/modules/astro';
import { initialHebrewReadout, type HebrewReadout } from '../movement/modules/hebrewCalendar';
import type { PowerReserveReadout } from '../movement/modules/powerReserve';
import { SYNODIC_MONTH } from '../core/astronomy';
import { valueToAngleDeg } from '../geometry/hands';
import { WORLD_CITIES } from '../core/cities';
import {
  createDialCanvas, makeTexture, drawTicks, drawCircle, fillCircle, drawText, strokeArc, drawGaugeArc,
  polarMM, fontMM, ringText, fitText, fillRegion, createLiveAtlasPainter, type DialCanvas,
} from './dialTextures';
import {
  CANVAS_HALF, CHAPTER_RING, FRONT_POCKETS, FRONT_SECTORS, RETRO_SCALE, WORLD_ROSE, FRONT_LAYOUT, ROMAN_APPLIQUE,
} from './dialLayout';
import type { DialStructure } from './dialStructure';
import { createDiscPainter, strokeWindows } from './discPrints';
import {
  applyFrontHands, frontLiveContent, MOVEMENT_RESERVE_DEG, STRIKING_RESERVE_DEG, ALARM_RESERVE_DEG, ALARM_MODE_DEG, SONNERIE_MODE_DEG,
  MONTHS_IN_YEAR_DEG, YOM_KIPPUR_DEG, type DrivenHands,
} from './dialBindings';

export interface DialHandle {
  /** 다이얼 바깥 그룹(무브먼트 그룹 안에 이미 들어 있다). 투명도 페이더가 이 그룹을 흐린다. */
  group: THREE.Group;
  /**
   * 매 프레임 호출. 바늘은 매번 돌리고, 값 글자 아틀라스는 내용이 바뀐 칸만 다시 그린다.
   * driven은 기어 열이 바늘 관을 돌린 각이다 — 관에 끼운 바늘과 디스크가 이 각에 선다.
   * calendar는 퍼페추얼 캘린더 스타 휠 각도에서 되읽은 표시값이다 — 앞면 다이얼은 쓰지 않는다.
   * astro는 천문 기구 출력이다 — 앞면 다이얼은 쓰지 않는다.
   * hebrew는 19년 프로그램 링과 스타들이 만든 히브리력 표시값이다 — 뒷면 다이얼은 쓰지 않는다.
   * powerReserve는 파워리저브 유성 차동 3세트의 캐리어 출력이다(값 자체는 timeEngine.xxxReserve와 같다).
   */
  update(
    app: AppState, dtSeconds: number, driven: DrivenHands, calendar: CalendarReadout,
    astro: AstroReadout, hebrew: HebrewReadout, powerReserve: PowerReserveReadout,
  ): void;
  /** 언어·도시 변경처럼 값 키로 잡히지 않는 변경 뒤에 인쇄를 다시 그린다(정적 인쇄는 언어가 바뀐 때만). */
  forceRedraw(): void;
}

/** 품질 1에서 판 인쇄 캔버스 한 변(px). 88mm에 4096px → 46.5px/mm. */
export const DIAL_CANVAS_PX = 4096;
const WORLD_DISC_PX = 1024;

const PRINT = {
  ground: '#ecebe6',
  windowFloor: '#f7f6f1',
  ink: '#1e1e22',
  soft: '#55555c',
  blue: '#1d3a78',
  red: '#8a1c1c',
  gold: '#8a6a1c',
} as const;

const DISC_COLORS = { ground: PRINT.windowFloor, ink: PRINT.ink, gold: PRINT.gold, blue: PRINT.blue, red: PRINT.red } as const;

const SERIF = "'Times New Roman', serif";

function sectorBand(c: DialCanvas, cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, color: string): void {
  drawGaugeArc(c, cx, cy, r1, r0, Math.min(a0, a1), Math.max(a0, a1), 0, { trackColor: color });
}

/** 정적 인쇄(언어가 바뀔 때만 다시 그린다). */
function paintFrontStatic(c: DialCanvas, lang: Lang): void {
  const { ctx } = c;
  ctx.fillStyle = PRINT.ground;
  ctx.fillRect(0, 0, c.sizePx, c.sizePx);

  // ── 챕터 링(판과 같은 캔버스를 쓴다): 분 트랙·5분 아라비아 숫자 ──
  drawCircle(c, 0, 0, CHAPTER_RING.inner + 0.12, { color: PRINT.soft, lineWidth: 0.08 });
  drawCircle(c, 0, 0, CHAPTER_RING.outer - 0.12, { color: PRINT.soft, lineWidth: 0.08 });
  drawTicks(c, 0, 0, 39.45, 38.75, 0, 354, 59, true, {
    color: PRINT.ink, lineWidth: 0.09, majorEvery: 5, majorLineWidth: 0.2, majorROuter: 39.45,
  });
  for (let m = 5; m <= 60; m += 5) {
    ringText(c, 0, 0, 37.55, m * 6, `${m}`, { font: fontMM(c, 0.95, SERIF), color: PRINT.ink });
  }

  // ── 역행 크로노 스케일(중앙 피벗, 틀 +90°): 왼쪽 = 크로노 초 225→315°, 오른쪽 = 스플릿 45→135° ──
  const retro = [
    { start: 135 + RETRO_SCALE.frameDeg, color: PRINT.red },
    { start: 315 + RETRO_SCALE.frameDeg - 360, color: PRINT.blue },
  ];
  for (const s of retro) {
    strokeArc(c, 0, 0, RETRO_SCALE.outer - 0.1, s.start, s.start + 90, { color: s.color, lineWidth: 0.08 });
    drawTicks(c, 0, 0, RETRO_SCALE.outer - 0.1, 34.9, s.start, s.start + 90, 60, true, {
      color: s.color, lineWidth: 0.07, majorEvery: 5, majorLineWidth: 0.16, majorROuter: RETRO_SCALE.outer - 0.1,
    });
    for (let v = 0; v <= 60; v += 10) {
      ringText(c, 0, 0, 33.4, s.start + v * 1.5, `${v}`, { font: fontMM(c, 0.75, SERIF), color: s.color });
    }
  }

  // ── 12시 시 서브다이얼(오목, 어플라이드 로마 숫자는 3D) ──
  const hp = FRONT_POCKETS.hour;
  drawCircle(c, hp.x, hp.y, hp.r - 0.15, { color: PRINT.soft, lineWidth: 0.07 });
  // 월령 트랙(바깥, 0~29½일) — 월령 바늘이 가리킨다.
  const moonDeg = (d: number): number => (d / SYNODIC_MONTH) * 360;
  for (let d = 0; d < 30; d += 1) {
    const major = d % 5 === 0;
    const [ox, oy] = polarMM(hp.x, hp.y, 9.75, moonDeg(d));
    const [ix, iy] = polarMM(hp.x, hp.y, major ? 9.2 : 9.45, moonDeg(d));
    ctx.strokeStyle = PRINT.ink;
    ctx.lineWidth = Math.max(1, (major ? 0.12 : 0.06) * c.sizePx / (2 * c.halfMM));
    ctx.beginPath();
    ctx.moveTo(...toCanvas(c, ix, iy));
    ctx.lineTo(...toCanvas(c, ox, oy));
    ctx.stroke();
  }
  for (const d of [5, 10, 15, 20, 25]) {
    ringText(c, hp.x, hp.y, 8.85, moonDeg(d), `${d}`, { font: fontMM(c, 0.42), color: PRINT.soft });
  }
  // 시 눈금(로마 숫자 안쪽).
  drawTicks(c, hp.x, hp.y, ROMAN_APPLIQUE.radius - ROMAN_APPLIQUE.height / 2 - 0.25, 6.15, 0, 330, 11, true, {
    color: PRINT.ink, lineWidth: 0.1,
  });
  drawTicks(c, hp.x, hp.y, 6.45, 6.25, 15, 345, 11, true, { color: PRINT.soft, lineWidth: 0.06 });
  // 문페이즈 창 테두리(관통 창, 판 밑면 자리의 문 디스크와 금 달이 보인다).
  for (const w of FRONT_LAYOUT.windows.filter((x) => x.inPocket === 'hour')) {
    drawCircle(c, w.x, w.y, (w.r ?? 0) + 0.12, { color: PRINT.gold, lineWidth: 0.1 });
  }

  // ── 3시: 크로노 12시간 + 안쪽 골든 넘버(1~19) ──
  const ch = FRONT_POCKETS.chronoHour;
  drawCircle(c, ch.x, ch.y, ch.r - 0.15, { color: PRINT.soft, lineWidth: 0.07 });
  drawTicks(c, ch.x, ch.y, 9.0, 8.35, 0, 345, 23, true, { color: PRINT.ink, lineWidth: 0.07, majorEvery: 2, majorLineWidth: 0.16 });
  for (let h = 1; h <= 12; h += 1) drawText(c, ...polarMM(ch.x, ch.y, 7.45, h * 30), `${h}`, { font: fontMM(c, 0.85, SERIF), color: PRINT.ink });
  for (let g = 1; g <= 19; g += 1) {
    const a = ((g - 1) / 19) * 360;
    const [ox, oy] = polarMM(ch.x, ch.y, 4.95, a);
    const [ix, iy] = polarMM(ch.x, ch.y, 4.5, a);
    line(c, ix, iy, ox, oy, PRINT.gold, 0.06);
    drawText(c, ...polarMM(ch.x, ch.y, 3.95, a), `${g}`, { font: fontMM(c, 0.42), color: PRINT.gold });
  }
  drawCircle(c, ch.x, ch.y, 4.95, { color: PRINT.gold, lineWidth: 0.05 });
  drawText(c, ch.x, ch.y + 5.9, '12 H', { font: fontMM(c, 0.5), color: PRINT.soft });
  drawText(c, ch.x, ch.y - 2.3, lang === 'en' ? 'GOLDEN No.' : "NOMBRE D'OR", { font: fontMM(c, 0.42), color: PRINT.gold });

  // ── 9시: 크로노 60분 ──
  const cm = FRONT_POCKETS.chronoMinute;
  drawCircle(c, cm.x, cm.y, cm.r - 0.15, { color: PRINT.soft, lineWidth: 0.07 });
  drawTicks(c, cm.x, cm.y, 9.0, 8.45, 0, 354, 59, true, { color: PRINT.ink, lineWidth: 0.06, majorEvery: 5, majorLineWidth: 0.15, majorROuter: 9.0 });
  for (let m = 5; m <= 60; m += 5) drawText(c, ...polarMM(cm.x, cm.y, 7.5, m * 6), `${m}`, { font: fontMM(c, 0.75, SERIF), color: PRINT.ink });
  drawText(c, cm.x, cm.y - 5.9, '60 MIN', { font: fontMM(c, 0.5), color: PRINT.soft });

  // ── 6시: 스몰 세컨드 + 히브리 날짜(1~30) + 욤 키푸르 역행 부채꼴 ──
  const sp = FRONT_POCKETS.seconds;
  drawCircle(c, sp.x, sp.y, sp.r - 0.15, { color: PRINT.soft, lineWidth: 0.07 });
  drawTicks(c, sp.x, sp.y, 8.55, 8.0, 0, 354, 59, true, { color: PRINT.ink, lineWidth: 0.06, majorEvery: 5, majorLineWidth: 0.15, majorROuter: 8.55 });
  for (let s = 10; s <= 60; s += 10) drawText(c, ...polarMM(sp.x, sp.y, 7.25, s * 6), `${s}`, { font: fontMM(c, 0.7, SERIF), color: PRINT.ink });
  drawCircle(c, sp.x, sp.y, 6.35, { color: PRINT.gold, lineWidth: 0.05 });
  for (let d = 1; d <= 30; d += 1) {
    const a = ((d - 1) / 30) * 360;
    line(c, ...polarMM(sp.x, sp.y, d % 5 === 0 || d === 1 ? 5.8 : 6.0, a), ...polarMM(sp.x, sp.y, 6.35, a), PRINT.gold, 0.05);
    if (d === 1 || d % 5 === 0) drawText(c, ...polarMM(sp.x, sp.y, 5.3, a), `${d}`, { font: fontMM(c, 0.42), color: PRINT.gold });
  }
  // 욤 키푸르 부채꼴: 9월 10일부터 10월 20일까지. 10월 1일은 31이다.
  const kippurAt = (day: number): number => (
    valueToAngleDeg(day, YOM_KIPPUR_DEG.first, YOM_KIPPUR_DEG.last, YOM_KIPPUR_DEG.from, YOM_KIPPUR_DEG.to));
  sectorBand(c, sp.x, sp.y, 3.55, 3.75, YOM_KIPPUR_DEG.to, YOM_KIPPUR_DEG.from, 'rgba(138,106,28,0.35)');
  for (let day = YOM_KIPPUR_DEG.first; day <= YOM_KIPPUR_DEG.last; day += 1) {
    line(c, ...polarMM(sp.x, sp.y, 3.55, kippurAt(day)), ...polarMM(sp.x, sp.y, day % 10 === 0 ? 4.3 : day % 5 === 0 ? 4.05 : 3.75, kippurAt(day)), PRINT.gold, day % 5 === 0 ? 0.05 : 0.03);
  }
  for (const [day, label] of [[10, '10'], [20, '20'], [30, '30'], [40, '10'], [50, '20']] as const) {
    drawText(c, ...polarMM(sp.x, sp.y, 2.95, kippurAt(day)), label, { font: fontMM(c, 0.32), color: PRINT.gold });
  }
  drawText(c, ...polarMM(sp.x, sp.y, 2.35, kippurAt(18)), 'SEPT', { font: fontMM(c, 0.28), color: PRINT.gold });
  drawText(c, ...polarMM(sp.x, sp.y, 2.35, kippurAt(42)), 'OCT', { font: fontMM(c, 0.28), color: PRINT.gold });
  drawText(c, sp.x, sp.y + 3.4, 'SECONDES', { font: fontMM(c, 0.42), color: PRINT.soft });
  drawText(c, sp.x, sp.y - 1.7, 'KIPPOUR', { font: fontMM(c, 0.3), color: PRINT.gold });

  // ── 쌍부채꼴 셋: 파워리저브(비움에 빨간 점) + 두세 칸짜리 상태 눈금 ──
  /** 부채꼴의 띠·눈금·글자 반지름(mm). 아래 둘은 역행 크로노 눈금 안쪽에 들도록 작다. */
  interface SectorScale { inner: number; outer: number; tick: number; label: number; font: number }
  const upper: SectorScale = { inner: 3.05, outer: 3.45, tick: 3.75, label: 4.15, font: 0.55 };
  const lower: SectorScale = { inner: 2.7, outer: 3.05, tick: 3.3, label: 3.65, font: 0.5 };
  const reserveSector = (p: { x: number; y: number }, scale: { empty: number; full: number }, s: SectorScale): void => {
    sectorBand(c, p.x, p.y, s.inner, s.outer, scale.empty, scale.full, 'rgba(30,30,34,0.12)');
    for (let k = 0; k <= 4; k += 1) {
      const a = scale.empty + (k / 4) * (scale.full - scale.empty);
      line(c, ...polarMM(p.x, p.y, s.inner, a), ...polarMM(p.x, p.y, k % 2 === 0 ? s.tick : s.outer + 0.05, a), PRINT.ink, 0.06);
    }
    fillCircle(c, ...polarMM(p.x, p.y, s.tick + 0.25, scale.empty), 0.14, PRINT.red);
    fillCircle(c, p.x, p.y, 0.62, 'rgba(30,30,34,0.08)');
  };
  const stateMarks = (p: { x: number; y: number }, marks: ReadonlyArray<readonly [number, string]>, s: SectorScale, color: string): void => {
    for (const [deg, label] of marks) {
      line(c, ...polarMM(p.x, p.y, s.inner, deg), ...polarMM(p.x, p.y, s.tick - 0.1, deg), color, 0.08);
      drawText(c, ...polarMM(p.x, p.y, s.label, deg), label, { font: fontMM(c, s.font), color });
    }
  };
  const { flankR, lowerL, lowerR } = FRONT_SECTORS;
  reserveSector(flankR, MOVEMENT_RESERVE_DEG, upper);
  stateMarks(flankR, [[MONTHS_IN_YEAR_DEG.twelve, '12'], [MONTHS_IN_YEAR_DEG.thirteen, '13']], upper, PRINT.gold);
  drawText(c, flankR.x, flankR.y + 4.95, lang === 'en' ? 'MONTHS' : 'MOIS', { font: fontMM(c, 0.38), color: PRINT.gold });
  drawText(c, flankR.x, flankR.y - 4.5, 'RÉSERVE', { font: fontMM(c, 0.42), color: PRINT.soft });
  reserveSector(lowerL, STRIKING_RESERVE_DEG, lower);
  stateMarks(lowerL, [
    [SONNERIE_MODE_DEG.silence, '0'], [SONNERIE_MODE_DEG.petite, 'PS'], [SONNERIE_MODE_DEG.grande, 'GS'],
  ], lower, PRINT.blue);
  reserveSector(lowerR, ALARM_RESERVE_DEG, lower);
  stateMarks(lowerR, [[ALARM_MODE_DEG.off, 'S'], [ALARM_MODE_DEG.on, 'R']], lower, PRINT.gold);

  const mode = FRONT_LAYOUT.windows.find((w) => w.key === 'sonnerieText')!;
  drawText(c, mode.x, mode.y + 1.05, 'SONNERIE', { font: fontMM(c, 0.42), color: PRINT.soft });
  strokeWindows(c, 'front', PRINT.gold);

  // ── 중앙 세계시 로즈: 고정 도시 약자 24개(회전 24시 디스크는 따로 그린다) ──
  drawCircle(c, 0, 0, WORLD_ROSE.pocketRadius + 0.1, { color: PRINT.gold, lineWidth: 0.07 });
  for (let i = 0; i < 24; i += 1) {
    const city = WORLD_CITIES[i];
    const label = lang === 'en' ? city.name.slice(0, 3).toUpperCase() : city.nameKo.slice(0, 2);
    ringText(c, 0, 0, WORLD_ROSE.cityRadius, i * 15, label, { font: fontMM(c, 0.55), color: PRINT.ink });
  }
}

function toCanvas(c: DialCanvas, x: number, y: number): [number, number] {
  const s = c.sizePx / (2 * c.halfMM);
  return [(x + c.halfMM) * s, (c.halfMM - y) * s];
}

function line(c: DialCanvas, x0: number, y0: number, x1: number, y1: number, color: string, widthMM: number): void {
  const { ctx } = c;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, (widthMM * c.sizePx) / (2 * c.halfMM));
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(...toCanvas(c, x0, y0));
  ctx.lineTo(...toCanvas(c, x1, y1));
  ctx.stroke();
}

/** [7] 세계시 24시 디스크(하루 1회전). 밤(18~6시) 반쪽을 어둡게 칠한다. */
function paintWorldDisc(c: DialCanvas): void {
  const { ctx } = c;
  ctx.clearRect(0, 0, c.sizePx, c.sizePx);
  ctx.fillStyle = '#e9e4d6';
  ctx.fillRect(0, 0, c.sizePx, c.sizePx);
  drawGaugeArc(c, 0, 0, WORLD_ROSE.discOuter, WORLD_ROSE.discInner, 180 + 90, 360 + 90, 0, { trackColor: '#20283f' });
  for (let h = 0; h < 24; h += 1) {
    const night = h < 6 || h >= 18;
    const color = night ? '#e8dfc0' : PRINT.ink;
    line(c, ...polarMM(0, 0, 7.4, h * 15), ...polarMM(0, 0, 6.95, h * 15), color, 0.07);
    ringText(c, 0, 0, 6.2, h * 15, `${h}`, { font: fontMM(c, 0.75), color });
  }
}

/** 값 글자 칸을 그린다. */
function paintFrontCell(c: DialCanvas, r: { key: string; x: number; y: number; w: number; h: number }, lines: string[]): void {
  const win = FRONT_LAYOUT.windows.some((w) => w.key === r.key);
  fillRegion(c, r, win ? PRINT.windowFloor : PRINT.ground);
  const [a = '', b = '', d = ''] = lines;
  switch (r.key) {
    case 'chronoState': {
      const running = a === '작동' || a === 'RUN';
      fitText(c, r.x - (b ? 1.4 : 0), r.y, a, 0.95, 3.4, { color: running ? PRINT.red : PRINT.soft });
      if (b) fitText(c, r.x + 1.9, r.y, b, 0.6, 2.8, { color: PRINT.red });
      break;
    }
    case 'crownPosition':
      drawText(c, r.x, r.y, a, { font: fontMM(c, 1.0, SERIF), color: PRINT.ink });
      break;
    case 'alarmText':
      fitText(c, r.x, r.y + 1.0, a, 0.6, r.w, { color: PRINT.soft });
      fitText(c, r.x, r.y - 0.05, b, 0.62, r.w, { color: PRINT.ink });
      if (d) fitText(c, r.x, r.y - 1.05, d, 0.62, r.w, { color: PRINT.red });
      break;
    case 'nightSilence':
      if (a) fillCircle(c, r.x, r.y, 0.22, PRINT.blue);
      break;
    default:
      fitText(c, r.x, r.y, a, 1.25, r.w - 0.6, { color: PRINT.ink, family: SERIF });
  }
}

export function createFrontDial(dial: DialStructure, app: AppState, canvasScale = 1): DialHandle {
  // ── 판·챕터 링 정적 인쇄 ──
  const sizePx = Math.round(DIAL_CANVAS_PX * canvasScale);
  const print = createDialCanvas(sizePx, CANVAS_HALF);
  const printTexture = makeTexture(print);
  dial.printMaterial.map = printTexture;
  let printLang: Lang | null = null;
  const repaintStatic = (): void => {
    const lang = getLang();
    if (lang === printLang) return;
    printLang = lang;
    paintFrontStatic(print, lang);
    printTexture.needsUpdate = true;
  };
  repaintStatic();

  // ── 세계시 디스크 인쇄(정적) ──
  const disc = createDialCanvas(Math.round(WORLD_DISC_PX * canvasScale), WORLD_ROSE.discOuter);
  paintWorldDisc(disc);
  if (dial.worldDiscMaterial) dial.worldDiscMaterial.map = makeTexture(disc);

  const paintDiscs = createDiscPainter(dial, DISC_COLORS, canvasScale);

  // ── 값 글자 아틀라스 ──
  const atlas = createLiveAtlasPainter(dial.liveAtlas, (sizePx / (2 * CANVAS_HALF)), paintFrontCell);
  dial.liveMaterial.map = atlas.texture;

  let hebrew: HebrewReadout = initialHebrewReadout();
  let powerReserve: PowerReserveReadout = { movement: 1, striking: 1, alarm: 1 };
  const content = (): Record<string, string[]> => frontLiveContent({ app, hebrew, powerReserve }, getLang());
  atlas.paint(content(), true);

  function update(
    _app: AppState, _dt: number, driven: DrivenHands, _calendar: CalendarReadout,
    _astro: AstroReadout, hebrewReadout: HebrewReadout, powerReserveReadout: PowerReserveReadout,
  ): void {
    hebrew = hebrewReadout;
    powerReserve = powerReserveReadout;
    applyFrontHands(dial, { driven });
    atlas.paint(content());
  }

  return {
    group: dial.group,
    update,
    forceRedraw: () => {
      repaintStatic();
      paintDiscs();
      atlas.paint(content(), true);
    },
  };
}
