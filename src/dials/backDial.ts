// 뒷면 다이얼 — 별자리 차트, 항성시/시간방정식, 일출일몰, 그레고리력 아치, ISO 8601, 투르비용 개구부
import * as THREE from 'three';
import { WatchMaterials, CUTAWAY_PLANES } from '../scene/materials';
import { AppState } from '../appState';
import { createHand, valueToAngleDeg, HandStyle } from '../geometry/hands';
import { getLang } from '../core/i18n';
import type { CalendarReadout } from '../movement/modules/perpetualCalendar';
import { initialCalendarReadout } from '../movement/modules/perpetualCalendar';
import type { AstroReadout } from '../movement/modules/astro';
import { initialAstroReadout, ZODIAC_BOUNDARY_PHASES } from '../movement/modules/astro';
import { EQUATION_RANGE_MIN } from '../movement/modules/equation';
import { BRIGHT_STARS, CONSTELLATION_LINES } from '../core/stars';
import {
  createDialCanvas, createDiscGeometry, makeTexture, drawTicks, drawCircle,
  drawText, polarMM, remapDiskUV, DialCanvas,
} from './dialTextures';
import { DialHandle } from './frontDial';

const HALF = 44;
const CANVAS_PX = 2048;
const STAR_PX = 1536;

// 서울 위도 기준 지평선(적위 경계). 이보다 낮은 적위의 별은 절대 뜨지 않는다.
const OWNER_LAT_DEG = 37.5665;
const HORIZON_DEC = -(90 - OWNER_LAT_DEG);
const STAR_R = 16;
const STAR_DEC_SPAN = 90 - HORIZON_DEC;
// J2000 평균 황도경사각(deg). 태양 적경/적위를 근사하는 용도로만 쓴다(장식용 투영, core 미변경).
const OBLIQUITY_DEG = 23.439;

// 주의: 스펙 원안 좌표는 별자리 원판(구멍)·투르비용 개구부(구멍)·그레고리력 아치가 서로 겹쳐
// 홀 삼각분할이 깨지거나 텍스트가 개구부 안(빈 공간)에 찍힌다. 겹치지 않도록 자리를 옮겼다
// (근거는 context-notes.md 5단계 절 참고).
const SIDEREAL_C = { x: -23, y: 15, r: 6 };
const EOT_C = { x: 23, y: 15, r: 6 };
const SUNRISE_C = { x: -28, y: -6, r: 7 };
const SUNSET_C = { x: 28, y: -6, r: 7 };
const TOURBILLON_HOLE = { x: 0, y: -19, r: 13 };
const STAR_WINDOW = { x: 0, y: 11, r: 16 };
/** [52-54] 황도·계절 서브다이얼. 연간 휠(회귀년 1회전)이 직접 돌리는 바늘이 여기를 가리킨다. */
const ZODIAC_C = { x: -17, y: -28, r: 5 };

const ZODIAC_SYMBOLS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
const SEASON_LABELS_KO = ['봄', '여름', '가을', '겨울'];
const SEASON_LABELS_EN = ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'];
const MONTH_NAMES_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function pivotHand(
  parent: THREE.Object3D, cx: number, cy: number, z: number,
  style: HandStyle, length: number, material: THREE.Material, width?: number,
): THREE.Mesh {
  const pivot = new THREE.Group();
  pivot.position.set(cx, cy, z);
  const hand = createHand({ style, length, width }, material);
  pivot.add(hand);
  parent.add(pivot);
  return hand;
}

function setHandAngle(hand: THREE.Mesh, deg: number): void {
  hand.rotation.z = -THREE.MathUtils.degToRad(deg);
}

function pad2(n: number): string {
  return n < 10 ? `0${Math.floor(n)}` : `${Math.floor(n)}`;
}

function fmtHM(hourDecimal: number): string {
  const h = Math.floor(hourDecimal);
  const m = Math.round((hourDecimal - h) * 60);
  return `${pad2(h)}:${pad2(m === 60 ? 0 : m)}`;
}

function fmtLength(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h}h${pad2(m)}m`;
}

/** 태양 황경으로부터 근사 적경(시간)·적위(도)를 구한다. 장식용 별자리 투영 전용. */
function solarRaDec(lambdaDeg: number): { raHours: number; decDeg: number } {
  const eps = (OBLIQUITY_DEG * Math.PI) / 180;
  const lam = (lambdaDeg * Math.PI) / 180;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  let raHours = (ra * 180) / Math.PI / 15;
  if (raHours < 0) raHours += 24;
  return { raHours, decDeg: (dec * 180) / Math.PI };
}

function starProject(raHours: number, decDeg: number): [number, number] {
  const angle = raHours * 15;
  const r = (STAR_R * (90 - decDeg)) / STAR_DEC_SPAN;
  return polarMM(0, 0, r, angle);
}

/** 별자리 원판(회전 디스크) 캔버스를 한 번만 그린다. 정적이라 재드로우가 필요 없다. */
function drawStarDisc(c: DialCanvas, lang: string): void {
  const ctx = c.ctx;
  ctx.clearRect(0, 0, c.sizePx, c.sizePx);
  ctx.fillStyle = '#0c1230';
  ctx.beginPath();
  ctx.arc(c.sizePx / 2, c.sizePx / 2, (STAR_R / c.halfMM) * (c.sizePx / 2), 0, Math.PI * 2);
  ctx.fill();
  drawCircle(c, 0, 0, STAR_R, { color: '#c9a227', lineWidth: 0.35 });

  // 지평선(서울 위도) 기준원.
  drawCircle(c, 0, 0, STAR_R, { color: '#5a6a9a', lineWidth: 0.2, dash: [0.6, 0.6] });

  // 황도 12궁 링.
  for (let i = 0; i < 12; i += 1) {
    const angle = i * 30 + 15;
    const [x, y] = polarMM(0, 0, STAR_R * 0.88, angle);
    drawText(c, x, y, ZODIAC_SYMBOLS[i], { font: `${Math.round(c.sizePx * 0.028)}px sans-serif`, color: '#d8b84a' });
  }
  // 4계절 라벨.
  const seasonAngles = [45, 135, 225, 315];
  const seasonLabels = lang === 'en' ? SEASON_LABELS_EN : SEASON_LABELS_KO;
  seasonAngles.forEach((a, i) => {
    const [x, y] = polarMM(0, 0, STAR_R * 0.65, a);
    drawText(c, x, y, seasonLabels[i], { font: `${Math.round(c.sizePx * 0.02)}px sans-serif`, color: '#8a97c9' });
  });
  // 분점/지점 경계 눈금.
  drawTicks(c, 0, 0, STAR_R, STAR_R - 1.1, 0, 270, 3, true, { color: '#c9a227', lineWidth: 0.3 });

  // 별자리 연결선.
  ctx.strokeStyle = 'rgba(120,150,220,0.55)';
  ctx.lineWidth = c.sizePx * 0.0008;
  for (const [a, b] of CONSTELLATION_LINES) {
    const sa = BRIGHT_STARS[a];
    const sb = BRIGHT_STARS[b];
    if (sa.decDeg < HORIZON_DEC && sb.decDeg < HORIZON_DEC) continue;
    const [xa, ya] = starProject(sa.raHours, sa.decDeg);
    const [xb, yb] = starProject(sb.raHours, sb.decDeg);
    const [pxa, pya] = [(xa + c.halfMM) / (2 * c.halfMM) * c.sizePx, (c.halfMM - ya) / (2 * c.halfMM) * c.sizePx];
    const [pxb, pyb] = [(xb + c.halfMM) / (2 * c.halfMM) * c.sizePx, (c.halfMM - yb) / (2 * c.halfMM) * c.sizePx];
    ctx.beginPath();
    ctx.moveTo(pxa, pya);
    ctx.lineTo(pxb, pyb);
    ctx.stroke();
  }
  // 별.
  for (const star of BRIGHT_STARS) {
    if (star.decDeg < HORIZON_DEC) continue;
    const [x, y] = starProject(star.raHours, star.decDeg);
    const rr = Math.max(0.09, 0.5 - star.magnitude * 0.1);
    const [px, py] = [(x + c.halfMM) / (2 * c.halfMM) * c.sizePx, (c.halfMM - y) / (2 * c.halfMM) * c.sizePx];
    ctx.beginPath();
    ctx.arc(px, py, (rr / (2 * c.halfMM)) * c.sizePx, 0, Math.PI * 2);
    ctx.fillStyle = '#f2f4ff';
    ctx.fill();
  }
}

export function createBackDial(mats: WatchMaterials, _app: AppState, canvasScale = 1): DialHandle {
  const outer = new THREE.Group();
  outer.name = 'backDial';
  outer.rotation.y = Math.PI; // 캔버스는 정상 방향으로 그리고, 메시를 뒤집어 배치한다.

  const group = new THREE.Group();
  outer.add(group);

  // ── 1. 다이얼 원판 ─────────────────────────────────────────────────
  const mainCanvas = createDialCanvas(Math.round(CANVAS_PX * canvasScale), HALF);
  const diskGeo = createDiscGeometry(40, 0.7, [TOURBILLON_HOLE, STAR_WINDOW], HALF);
  const dialTexture = makeTexture(mainCanvas);
  // 은색 오팔린 템플릿(scene/materials.ts)을 클론해 캔버스를 얹는다.
  const dialMat = mats.dial.clone();
  dialMat.map = dialTexture;
  dialMat.clippingPlanes = CUTAWAY_PLANES;
  const dialMesh = new THREE.Mesh(diskGeo, dialMat);
  group.add(dialMesh);

  // ── 2. 별자리 회전 디스크 (정적 텍스처, 회전만 매 프레임) ─────────────
  const starCanvas = createDialCanvas(Math.round(STAR_PX * canvasScale), STAR_R);
  drawStarDisc(starCanvas, getLang());
  const starTexture = makeTexture(starCanvas);
  const starGeo = new THREE.CircleGeometry(STAR_R, 96);
  remapDiskUV(starGeo, STAR_R);
  const starMat = new THREE.MeshStandardMaterial({ map: starTexture, metalness: 0.1, roughness: 0.5 });
  starMat.clippingPlanes = CUTAWAY_PLANES;
  const starDisc = new THREE.Mesh(starGeo, starMat);
  starDisc.position.set(STAR_WINDOW.x, STAR_WINDOW.y, -0.05);
  group.add(starDisc);

  // [55] 태양 핸드 — 별자리 디스크의 자식으로 두어 자연히 함께 회전한다.
  const sunDot = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), mats.polishedGold);
  sunDot.position.z = 0.3;
  starDisc.add(sunDot);

  // ── 3. 바늘 ────────────────────────────────────────────────────────
  const gold = mats.polishedGold;
  const blued = mats.bluedSteel;
  const siderealHourHand = pivotHand(group, SIDEREAL_C.x, SIDEREAL_C.y, 0.9, 'baton', 2.9, gold);
  const siderealMinuteHand = pivotHand(group, SIDEREAL_C.x, SIDEREAL_C.y, 1.0, 'needle', 4.3, gold);
  const eotHand = pivotHand(group, EOT_C.x, EOT_C.y, 0.9, 'needle', 4.3, gold);
  const sunriseHand = pivotHand(group, SUNRISE_C.x, SUNRISE_C.y, 0.9, 'needle', 5.2, gold);
  const sunsetHand = pivotHand(group, SUNSET_C.x, SUNSET_C.y, 0.9, 'needle', 5.2, gold);
  const gregorianHand = pivotHand(group, 0, 0, 1.1, 'retrograde', 36, blued, 1.2);
  const zodiacHand = pivotHand(group, ZODIAC_C.x, ZODIAC_C.y, 0.9, 'needle', 4.2, gold);

  let lastKeyData: { year: number; month: number; day: number } | null = null;
  /** 퍼페추얼 캘린더 기구가 준 표시값. update가 매 프레임 갱신한다. */
  let calendar: CalendarReadout = initialCalendarReadout();
  /** 천문 기구가 준 표시값. */
  let astro: AstroReadout = initialAstroReadout();

  function redraw(): void {
    const c = mainCanvas;
    const ctx = c.ctx;
    const lang = getLang();
    ctx.clearRect(0, 0, c.sizePx, c.sizePx);
    ctx.fillStyle = '#141a33';
    ctx.fillRect(0, 0, c.sizePx, c.sizePx);
    drawCircle(c, 0, 0, 40, { color: '#c9a227', lineWidth: 0.3 });

    // [39][40] 항성시.
    drawCircle(c, SIDEREAL_C.x, SIDEREAL_C.y, SIDEREAL_C.r, { color: '#c9a227', lineWidth: 0.25 });
    drawTicks(c, SIDEREAL_C.x, SIDEREAL_C.y, SIDEREAL_C.r - 0.5, SIDEREAL_C.r - 1.5, 0, 345, 23, true, { color: '#8a97c9', lineWidth: 0.16, majorEvery: 6, majorLineWidth: 0.35 });
    drawText(c, SIDEREAL_C.x, SIDEREAL_C.y - SIDEREAL_C.r - 1.5, 'TEMPS SIDÉRAL', { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#8a97c9' });

    // [41] 시간방정식.
    drawCircle(c, EOT_C.x, EOT_C.y, EOT_C.r, { color: '#c9a227', lineWidth: 0.25 });
    drawTicks(c, EOT_C.x, EOT_C.y, EOT_C.r - 0.5, EOT_C.r - 1.5, -60, 60, 8, true, { color: '#8a97c9', lineWidth: 0.16, majorEvery: 4, majorLineWidth: 0.35 });
    drawText(c, EOT_C.x - 3.6, EOT_C.y - EOT_C.r + 1.4, '-16', { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#8a97c9' });
    drawText(c, EOT_C.x + 3.6, EOT_C.y - EOT_C.r + 1.4, '+16', { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#8a97c9' });
    drawText(c, EOT_C.x, EOT_C.y - EOT_C.r - 1.5, 'ÉQUATION DU TEMPS', { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#8a97c9' });

    // [42-45] 일출일몰. 값은 연간 캠 2개를 읽는 랙 팔로워 출력이다(mechanical).
    const dayLen = Math.max(0, Math.min(24, astro.dayLengthHours));
    drawCircle(c, SUNRISE_C.x, SUNRISE_C.y, SUNRISE_C.r, { color: '#c9a227', lineWidth: 0.25 });
    drawTicks(c, SUNRISE_C.x, SUNRISE_C.y, SUNRISE_C.r - 0.5, SUNRISE_C.r - 1.5, 0, 330, 11, true, { color: '#8a97c9', lineWidth: 0.16 });
    drawText(c, SUNRISE_C.x, SUNRISE_C.y + SUNRISE_C.r + 1.6, 'LEVER', { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#8a97c9' });
    drawText(c, SUNRISE_C.x, SUNRISE_C.y - SUNRISE_C.r - 1.6, fmtHM(astro.sunriseHours), { font: `${Math.round(c.sizePx * 0.0075)}px sans-serif`, color: '#d8b84a' });

    drawCircle(c, SUNSET_C.x, SUNSET_C.y, SUNSET_C.r, { color: '#c9a227', lineWidth: 0.25 });
    drawTicks(c, SUNSET_C.x, SUNSET_C.y, SUNSET_C.r - 0.5, SUNSET_C.r - 1.5, 0, 330, 11, true, { color: '#8a97c9', lineWidth: 0.16 });
    drawText(c, SUNSET_C.x, SUNSET_C.y + SUNSET_C.r + 1.6, 'COUCHER', { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#8a97c9' });
    drawText(c, SUNSET_C.x, SUNSET_C.y - SUNSET_C.r - 1.6, fmtHM(astro.sunsetHours), { font: `${Math.round(c.sizePx * 0.0075)}px sans-serif`, color: '#d8b84a' });

    const dayLabel = lang === 'en' ? 'Day' : '낮';
    const nightLabel = lang === 'en' ? 'Night' : '밤';
    drawText(c, SUNRISE_C.x, SUNRISE_C.y - SUNRISE_C.r - 4.4, `${dayLabel} ${fmtLength(dayLen)}`, { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#c9d0f0' });
    drawText(c, SUNSET_C.x, SUNSET_C.y - SUNSET_C.r - 4.4, `${nightLabel} ${fmtLength(24 - dayLen)}`, { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#c9d0f0' });

    // [52-54] 황도·계절 서브다이얼. 눈금은 균등 30도가 아니라 태양이 실제로 궁 경계에 닿는
    // 연간 휠 위상(ZODIAC_BOUNDARY_PHASES)에 새긴다 — 그래서 분점·지점에서 바늘이 정확히 경계를 가리킨다.
    drawCircle(c, ZODIAC_C.x, ZODIAC_C.y, ZODIAC_C.r, { color: '#c9a227', lineWidth: 0.25 });
    for (let i = 0; i < 12; i += 1) {
      const a0 = ZODIAC_BOUNDARY_PHASES[i] * 360;
      const a1 = (i === 11 ? ZODIAC_BOUNDARY_PHASES[0] + 1 : ZODIAC_BOUNDARY_PHASES[i + 1]) * 360;
      const [tx0, ty0] = polarMM(ZODIAC_C.x, ZODIAC_C.y, ZODIAC_C.r, a0);
      const [tx1, ty1] = polarMM(ZODIAC_C.x, ZODIAC_C.y, ZODIAC_C.r - (i % 3 === 0 ? 1.2 : 0.7), a0);
      const ctx2 = c.ctx;
      ctx2.strokeStyle = i % 3 === 0 ? '#c9a227' : '#6a75a0';
      ctx2.lineWidth = (0.2 / (2 * c.halfMM)) * c.sizePx;
      ctx2.beginPath();
      ctx2.moveTo((tx0 + c.halfMM) / (2 * c.halfMM) * c.sizePx, (c.halfMM - ty0) / (2 * c.halfMM) * c.sizePx);
      ctx2.lineTo((tx1 + c.halfMM) / (2 * c.halfMM) * c.sizePx, (c.halfMM - ty1) / (2 * c.halfMM) * c.sizePx);
      ctx2.stroke();
      const [sx, sy] = polarMM(ZODIAC_C.x, ZODIAC_C.y, ZODIAC_C.r * 0.68, (a0 + a1) / 2);
      drawText(c, sx, sy, ZODIAC_SYMBOLS[i], { font: `${Math.round(c.sizePx * 0.007)}px sans-serif`, color: '#d8b84a' });
    }
    const seasonLabels = lang === 'en' ? SEASON_LABELS_EN : SEASON_LABELS_KO;
    drawText(c, ZODIAC_C.x, ZODIAC_C.y - ZODIAC_C.r - 1.6, seasonLabels[astro.seasonIndex], { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#c9d0f0' });

    // [46-49] 그레고리력 아치. 창 3개는 별자리 원판(반지름 16, 중심 0,11)과 겹치지 않게 반지름 32 자리에 둔다.
    // 값은 전부 퍼페추얼 캘린더 스타 휠 각도에서 온다(mechanical).
    const g = calendar;
    drawTicks(c, 0, 0, 38, 36, 270, 450, g.daysInMonth - 1, true, { color: '#c9a227', lineWidth: 0.16, majorEvery: 5, majorLineWidth: 0.4 });
    drawText(c, 0, 39.8, `${g.day}`, { font: `${Math.round(c.sizePx * 0.011)}px sans-serif`, color: '#d8b84a' });
    const [wdX, wdY] = polarMM(0, 0, 32, -22);
    const [moX, moY] = polarMM(0, 0, 32, 0);
    const [lcX, lcY] = polarMM(0, 0, 32, 22);
    drawCircle(c, wdX, wdY, 2.6, { color: '#c9a227', lineWidth: 0.22 });
    const dayOfWeekText = lang === 'en' ? g.dayOfWeekEn : g.dayOfWeekKo;
    drawText(c, wdX, wdY, dayOfWeekText, { font: `${Math.round(c.sizePx * 0.009)}px sans-serif`, color: '#f2f4ff' });
    drawCircle(c, moX, moY, 2.6, { color: '#c9a227', lineWidth: 0.22 });
    const monthText = lang === 'en' ? MONTH_NAMES_EN[g.month - 1] : `${g.month}월`;
    drawText(c, moX, moY, monthText, { font: `${Math.round(c.sizePx * 0.008)}px sans-serif`, color: '#f2f4ff' });
    drawCircle(c, lcX, lcY, 2.6, { color: '#c9a227', lineWidth: 0.22 });
    for (let i = 1; i <= 4; i += 1) {
      const a = -130 + i * 20;
      const [x, y] = polarMM(lcX, lcY, 1.5, a);
      drawText(c, x, y, `${i}`, {
        font: `${Math.round(c.sizePx * (i === g.leapCycleYear ? 0.0075 : 0.0055))}px sans-serif`,
        color: i === g.leapCycleYear ? '#d8b84a' : '#6a75a0',
      });
    }

    // [50][51] ISO 8601.
    drawText(c, -30, -24, `W${pad2(g.isoWeek)}`, { font: `${Math.round(c.sizePx * 0.0085)}px sans-serif`, color: '#c9d0f0' });
    drawText(c, 30, -24, `d${g.dayOfWeek}`, { font: `${Math.round(c.sizePx * 0.0085)}px sans-serif`, color: '#c9d0f0' });

    // [54] 다음 분점/지점 날짜 텍스트는 제거했다 — 기구(연간 휠)는 위상만 알 뿐 달력 날짜를
    // 모르므로 기계적으로 표시할 수 없는 항목이다(근거: context-notes.md P10 절 참고).
    // 계절 이름·황도 경계는 이미 연간 휠 비균등 눈금(황도 서브다이얼)으로 기계화돼 있다.

    // [56] 연도 창.
    drawCircle(c, 0, -36, 3.5, { color: '#c9a227', lineWidth: 0.3 });
    drawText(c, 0, -36, `${g.year}`, { font: `${Math.round(c.sizePx * 0.008)}px sans-serif`, color: '#f2f4ff' });

    // [57] 투르비용 개구부 60초 링.
    drawTicks(c, TOURBILLON_HOLE.x, TOURBILLON_HOLE.y, TOURBILLON_HOLE.r + 1.4, TOURBILLON_HOLE.r + 0.3, 0, 354, 59, true, { color: '#c9a227', lineWidth: 0.14, majorEvery: 5, majorLineWidth: 0.32 });
    drawCircle(c, TOURBILLON_HOLE.x, TOURBILLON_HOLE.y, TOURBILLON_HOLE.r, { color: '#c9a227', lineWidth: 0.3 });

    dialTexture.needsUpdate = true;
  }

  redraw();

  function update(
    _appState: AppState, _dt: number, _hands: unknown, readout: CalendarReadout,
    _chrono: unknown, astroReadout: AstroReadout, equationMinutes: number,
  ): void {
    calendar = readout;
    astro = astroReadout;

    // [39][40] 항성시 — 항성일 휠과 항성시 휠 각도를 그대로 쓴다.
    siderealHourHand.rotation.z = astroReadout.siderealDiscRad;
    siderealMinuteHand.rotation.z = astroReadout.siderealMinuteRad;

    // [41] 시간방정식 — 키드니 캠 팔로워 출력.
    setHandAngle(eotHand, valueToAngleDeg(
      equationMinutes, -EQUATION_RANGE_MIN, EQUATION_RANGE_MIN, -60, 60,
    ));

    // [42-45] 일출·일몰 — 연간 캠 랙 팔로워 출력.
    setHandAngle(sunriseHand, valueToAngleDeg(astroReadout.sunriseHours, 0, 24, 0, 360));
    setHandAngle(sunsetHand, valueToAngleDeg(astroReadout.sunsetHours, 0, 24, 0, 360));

    // [52-54] 황도·계절 바늘 — 연간 휠 위상 그대로(회귀년 1회전).
    setHandAngle(zodiacHand, astroReadout.yearPhase * 360);

    // 역행 날짜 바늘도 스타 휠 각도에서 온다 — 눈금 수(월 길이)는 스네일·윤년 캠이 정한다.
    setHandAngle(gregorianHand, valueToAngleDeg(readout.day, 1, readout.daysInMonth, 270, 450));

    // 별자리 디스크 회전 — 항성일 휠 각도(1 항성일 1회전)를 그대로 받는다.
    starDisc.rotation.z = astroReadout.siderealDiscRad;

    // 태양 핸드 위치 — 연간 휠 위상에서 읽은 황경으로 매 프레임 갱신(저렴).
    const { raHours, decDeg } = solarRaDec(astroReadout.solarLongitudeDeg);
    const [sx, sy] = starProject(raHours, decDeg);
    sunDot.position.x = sx;
    sunDot.position.y = sy;

    const keyData = { year: readout.year, month: readout.month, day: readout.day };
    if (!lastKeyData || lastKeyData.year !== keyData.year || lastKeyData.month !== keyData.month || lastKeyData.day !== keyData.day) {
      lastKeyData = keyData;
      redraw();
    }
  }

  return { group: outer, update, forceRedraw: redraw };
}
