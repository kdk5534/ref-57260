// 앞면 다이얼 인쇄·구동 — 다이얼 구조(dialStructure)에 고해상도 정적 인쇄·값 글자 아틀라스·세계시 디스크 인쇄를 얹고 바늘 19개를 돌린다
import * as THREE from 'three';
import { AppState } from '../appState';
import { getLang, type Lang } from '../core/i18n';
import { RegulatorAngles } from '../movement/modules/motionWorks';
import type { CalendarReadout } from '../movement/modules/perpetualCalendar';
import type { ChronoReadout } from '../movement/modules/chronograph';
import type { AstroReadout } from '../movement/modules/astro';
import { initialHebrewReadout, type HebrewReadout } from '../movement/modules/hebrewCalendar';
import type { PowerReserveReadout } from '../movement/modules/powerReserve';
import { SYNODIC_MONTH } from '../core/astronomy';
import { WORLD_CITIES } from '../core/cities';
import {
  createDialCanvas, makeTexture, drawTicks, drawCircle, fillCircle, drawText, strokeArc, drawGaugeArc,
  polarMM, fontMM, ringText, fitText, fillRegion, createLiveAtlasPainter, type DialCanvas,
} from './dialTextures';
import {
  CANVAS_HALF, CHAPTER_RING, FRONT_POCKETS, FRONT_SECTORS, RETRO_SCALE, WORLD_ROSE, FRONT_LAYOUT, ROMAN_APPLIQUE,
} from './dialLayout';
import type { DialStructure } from './dialStructure';
import {
  applyFrontHands, frontLiveContent, LOWER_SECTOR_DEG, MOVEMENT_RESERVE_DEG, ALARM_MODE_DEG, MONTHS_IN_YEAR_DEG,
  YOM_KIPPUR_DEG,
} from './dialBindings';

export interface DialHandle {
  /** 다이얼 바깥 그룹(무브먼트 그룹 안에 이미 들어 있다). 투명도 페이더가 이 그룹을 흐린다. */
  group: THREE.Group;
  /**
   * 매 프레임 호출. 바늘은 매번 돌리고, 값 글자 아틀라스는 내용이 바뀐 칸만 다시 그린다.
   * hands는 모션 웍스가 만든 레귤레이터 시/분침 회전각(rad)이다 — 뒷면 다이얼은 쓰지 않는다.
   * calendar는 퍼페추얼 캘린더 스타 휠 각도에서 되읽은 표시값이다 — 앞면 다이얼은 쓰지 않는다.
   * chrono는 크로노그래프 기구(역행 랙·카운터 스타)가 만든 바늘 각도다 — 뒷면 다이얼은 쓰지 않는다.
   * astro/equationMinutes는 천문·시간방정식 기구 출력이다(앞면은 월령만 읽는다).
   * hebrew는 235슬롯 메토닉 프로그램 휠이 만든 히브리력 표시값이다 — 뒷면 다이얼은 쓰지 않는다.
   * powerReserve는 파워리저브 유성 차동 3세트의 링 기어 출력이다(값 자체는 timeEngine.xxxReserve와 같다).
   * alarmSettingRad는 알람 세팅 디스크(12h 스네일 캠) 각도(rad)다 — 알람 설정 바늘 2개가 여기서 읽는다.
   */
  update(
    app: AppState, dtSeconds: number, hands: RegulatorAngles, calendar: CalendarReadout,
    chrono: ChronoReadout, astro: AstroReadout, equationMinutes: number,
    hebrew: HebrewReadout, powerReserve: PowerReserveReadout, alarmSettingRad: number,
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
  drawText(c, ch.x, ch.y - 5.9, lang === 'en' ? 'GOLDEN No.' : "NOMBRE D'OR", { font: fontMM(c, 0.42), color: PRINT.gold });

  // ── 9시: 크로노 60분 + 안쪽 12/13개월 ──
  const cm = FRONT_POCKETS.chronoMinute;
  drawCircle(c, cm.x, cm.y, cm.r - 0.15, { color: PRINT.soft, lineWidth: 0.07 });
  drawTicks(c, cm.x, cm.y, 9.0, 8.45, 0, 354, 59, true, { color: PRINT.ink, lineWidth: 0.06, majorEvery: 5, majorLineWidth: 0.15, majorROuter: 9.0 });
  for (let m = 5; m <= 60; m += 5) drawText(c, ...polarMM(cm.x, cm.y, 7.5, m * 6), `${m}`, { font: fontMM(c, 0.75, SERIF), color: PRINT.ink });
  strokeArc(c, cm.x, cm.y, 4.95, MONTHS_IN_YEAR_DEG.twelve - 12, MONTHS_IN_YEAR_DEG.thirteen + 12, { color: PRINT.gold, lineWidth: 0.05 });
  for (const [deg, label] of [[MONTHS_IN_YEAR_DEG.twelve, '12'], [MONTHS_IN_YEAR_DEG.thirteen, '13']] as const) {
    line(c, ...polarMM(cm.x, cm.y, 4.45, deg), ...polarMM(cm.x, cm.y, 4.95, deg), PRINT.gold, 0.1);
    drawText(c, ...polarMM(cm.x, cm.y, 3.85, deg), label, { font: fontMM(c, 0.5), color: PRINT.gold });
  }
  drawText(c, cm.x, cm.y + 2.4, lang === 'en' ? 'MONTHS' : 'MOIS', { font: fontMM(c, 0.38), color: PRINT.gold });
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
  sectorBand(c, sp.x, sp.y, 3.55, 3.75, YOM_KIPPUR_DEG.zero, YOM_KIPPUR_DEG.far, 'rgba(138,106,28,0.35)');
  for (let v = 0; v <= YOM_KIPPUR_DEG.maxDays; v += 30) {
    const a = YOM_KIPPUR_DEG.zero + (v / YOM_KIPPUR_DEG.maxDays) * (YOM_KIPPUR_DEG.far - YOM_KIPPUR_DEG.zero);
    line(c, ...polarMM(sp.x, sp.y, 3.55, a), ...polarMM(sp.x, sp.y, v % 90 === 0 ? 4.3 : 4.0, a), PRINT.gold, 0.05);
  }
  for (const v of [0, 90, 180, 270, 390]) {
    const a = YOM_KIPPUR_DEG.zero + (v / YOM_KIPPUR_DEG.maxDays) * (YOM_KIPPUR_DEG.far - YOM_KIPPUR_DEG.zero);
    drawText(c, ...polarMM(sp.x, sp.y, 2.95, a), `${v}`, { font: fontMM(c, 0.32), color: PRINT.gold });
  }
  drawText(c, sp.x, sp.y + 3.4, 'SECONDES', { font: fontMM(c, 0.42), color: PRINT.soft });
  drawText(c, sp.x, sp.y - 1.7, 'KIPPOUR', { font: fontMM(c, 0.3), color: PRINT.gold });

  // ── 12시 양옆 쌍부채꼴: 위 = 소네리 모드 / 알람 S·R, 아래 = 타종·알람 파워리저브 ──
  const fl = FRONT_SECTORS.flankL;
  const fr = FRONT_SECTORS.flankR;
  for (const p of [fl, fr]) {
    sectorBand(c, p.x, p.y, 3.05, 3.45, LOWER_SECTOR_DEG.full, LOWER_SECTOR_DEG.empty, 'rgba(30,30,34,0.12)');
    for (let k = 0; k <= 4; k += 1) {
      const a = LOWER_SECTOR_DEG.empty + (k / 4) * (LOWER_SECTOR_DEG.full - LOWER_SECTOR_DEG.empty);
      line(c, ...polarMM(p.x, p.y, 3.05, a), ...polarMM(p.x, p.y, k % 2 === 0 ? 3.75 : 3.5, a), PRINT.ink, 0.06);
    }
    fillCircle(c, ...polarMM(p.x, p.y, 4.05, LOWER_SECTOR_DEG.empty), 0.16, PRINT.red);
    fillCircle(c, p.x, p.y, 0.62, 'rgba(30,30,34,0.08)');
  }
  const modes: Array<[number, string]> = [[-55, 'GS'], [0, 'PS'], [55, '0']];
  for (const [deg, label] of modes) {
    line(c, ...polarMM(fl.x, fl.y, 3.0, deg), ...polarMM(fl.x, fl.y, 3.5, deg), PRINT.blue, 0.08);
    drawText(c, ...polarMM(fl.x, fl.y, 4.15, deg), label, { font: fontMM(c, 0.55), color: PRINT.blue });
  }
  for (const [deg, label] of [[ALARM_MODE_DEG.off, 'S'], [ALARM_MODE_DEG.on, 'R']] as const) {
    line(c, ...polarMM(fr.x, fr.y, 3.0, deg), ...polarMM(fr.x, fr.y, 3.5, deg), PRINT.gold, 0.08);
    drawText(c, ...polarMM(fr.x, fr.y, 4.15, deg), label, { font: fontMM(c, 0.6), color: PRINT.gold });
  }

  // ── 7시 반 무브먼트 파워리저브 부채꼴 ──
  const mr = FRONT_SECTORS.movementReserve;
  sectorBand(c, mr.x, mr.y, 3.2, 3.6, MOVEMENT_RESERVE_DEG.empty, MOVEMENT_RESERVE_DEG.full, 'rgba(30,30,34,0.12)');
  for (let k = 0; k <= 4; k += 1) {
    const a = MOVEMENT_RESERVE_DEG.empty + (k / 4) * (MOVEMENT_RESERVE_DEG.full - MOVEMENT_RESERVE_DEG.empty);
    line(c, ...polarMM(mr.x, mr.y, 3.2, a), ...polarMM(mr.x, mr.y, k % 2 === 0 ? 3.95 : 3.7, a), PRINT.ink, 0.06);
  }
  fillCircle(c, ...polarMM(mr.x, mr.y, 4.3, MOVEMENT_RESERVE_DEG.empty), 0.16, PRINT.red);
  drawText(c, mr.x + 3.3, mr.y - 1.3, 'RÉSERVE', { font: fontMM(c, 0.42), color: PRINT.soft });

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
      const running = a === '작동';
      fitText(c, r.x - (b ? 1.4 : 0), r.y, a, 0.95, 3.4, { color: running ? PRINT.red : PRINT.soft });
      if (b) fitText(c, r.x + 1.9, r.y, b, 0.6, 2.8, { color: PRINT.red });
      break;
    }
    case 'crownPosition':
      drawText(c, r.x, r.y, a, { font: fontMM(c, 1.0, SERIF), color: PRINT.ink });
      break;
    case 'alarmText':
    case 'sonnerieText':
      fitText(c, r.x, r.y + 1.0, a, 0.6, r.w, { color: PRINT.soft });
      fitText(c, r.x, r.y - 0.05, b, 0.62, r.w, { color: PRINT.ink });
      if (r.key === 'alarmText' && d) fitText(c, r.x, r.y - 1.05, d, 0.62, r.w, { color: PRINT.red });
      if (r.key === 'sonnerieText' && d) fillCircle(c, r.x, r.y - 1.05, 0.22, PRINT.blue);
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

  // ── 값 글자 아틀라스 ──
  const atlas = createLiveAtlasPainter(dial.liveAtlas, (sizePx / (2 * CANVAS_HALF)), paintFrontCell);
  dial.liveMaterial.map = atlas.texture;

  let hebrew: HebrewReadout = initialHebrewReadout();
  let powerReserve: PowerReserveReadout = { movement: 1, striking: 1, alarm: 1 };
  const content = (): Record<string, string[]> => frontLiveContent({ app, hebrew, powerReserve }, getLang());
  atlas.paint(content(), true);

  function update(
    appState: AppState, _dt: number, hands: RegulatorAngles,
    _calendar: CalendarReadout, chrono: ChronoReadout,
    astro: AstroReadout, _equationMinutes: number, hebrewReadout: HebrewReadout,
    powerReserveReadout: PowerReserveReadout, alarmSettingRad: number,
  ): void {
    hebrew = hebrewReadout;
    powerReserve = powerReserveReadout;
    applyFrontHands(dial, {
      app: appState, hands, chrono, astro, hebrew, powerReserve, alarmSettingRad,
    });
    atlas.paint(content());
  }

  return {
    group: dial.group,
    update,
    forceRedraw: () => {
      repaintStatic();
      atlas.paint(content(), true);
    },
  };
}
