// 뒷면 다이얼 인쇄·구동 — 다이얼 구조에 정적 인쇄(월·황도·계절 링, 서브다이얼, 투르비용 60초 링)·값 글자 아틀라스·별자리 디스크 인쇄를 얹고 바늘 12개를 돌린다
import { AppState } from '../appState';
import { getLang, type Lang } from '../core/i18n';
import type { CalendarReadout } from '../movement/modules/perpetualCalendar';
import { initialCalendarReadout } from '../movement/modules/perpetualCalendar';
import type { AstroReadout } from '../movement/modules/astro';
import { initialAstroReadout, ZODIAC_BOUNDARY_PHASES } from '../movement/modules/astro';
import { EQUATION_RANGE_DEG, EQUATION_RANGE_MIN } from '../movement/modules/equation';
import { BRIGHT_STARS, CONSTELLATION_LINES } from '../core/stars';
import {
  createDialCanvas, makeTexture, drawTicks, drawCircle, fillCircle, drawText, strokeArc, drawGaugeArc,
  polarMM, toPx, mmPx, fontMM, ringText, fitText, fillRegion, createLiveAtlasPainter, type DialCanvas,
} from './dialTextures';
import {
  CANVAS_HALF, BACK_POCKETS, BACK_RINGS, BACK_LAYOUT, STAR_CHART, TOURBILLON_APERTURE, BACK_DATE_ARC,
} from './dialLayout';
import type { DialStructure } from './dialStructure';
import { createDiscPainter, strokeWindows } from './discPrints';
import { starWindowLoop } from '../geometry/dialParts';
import { applyBackHands, backLiveContent, starProject, HORIZON_DEC, type DrivenHands } from './dialBindings';
import { DialHandle, DIAL_CANVAS_PX } from './frontDial';

const STAR_PX = 2048;

const BACK_PRINT = {
  ground: '#e7e8ea',
  windowFloor: '#f6f6f4',
  ink: '#1d2233',
  soft: '#5a6078',
  blue: '#1d3a78',
  gold: '#8a6a1c',
  sky: '#0c1534',
} as const;

const DISC_COLORS = {
  ground: BACK_PRINT.windowFloor, ink: BACK_PRINT.ink, gold: BACK_PRINT.gold, blue: BACK_PRINT.blue, red: '#8a1c1c',
} as const;

const SERIF = "'Times New Roman', serif";
// U+FE0E(텍스트 표현 선택자)와 기호 글꼴을 함께 줘야 윈도우에서 보라색 이모지 상자로 그려지지 않는다.
const ZODIAC_SYMBOLS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'].map((g) => `${g}\uFE0E`);
const SYMBOL_FONT = "'Segoe UI Symbol', 'Noto Sans Symbols', 'Apple Symbols', 'DejaVu Sans', serif";
const SEASON_LABELS_KO = ['봄', '여름', '가을', '겨울'];
const SEASON_LABELS_EN = ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'];
const MONTH_NAMES_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAY_NAMES_EN = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const DAY_NAMES_KO = ['월', '화', '수', '목', '금', '토', '일'];
/** 평년 각 달 1일 앞의 날 수. 월 링은 평균 회귀년 위상에 새긴다(윤년 주기 안에서 ±1일 이내 — 가정). */
const MONTH_START_DAYS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
const YEAR_DAYS = 365.2422;

function line(c: DialCanvas, x0: number, y0: number, x1: number, y1: number, color: string, widthMM: number): void {
  const { ctx } = c;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, mmPx(c, widthMM));
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(...toPx(c, x0, y0));
  ctx.lineTo(...toPx(c, x1, y1));
  ctx.stroke();
}

function radial(c: DialCanvas, cx: number, cy: number, r0: number, r1: number, deg: number, color: string, w: number): void {
  line(c, ...polarMM(cx, cy, r0, deg), ...polarMM(cx, cy, r1, deg), color, w);
}

function paintBackStatic(c: DialCanvas, lang: Lang): void {
  const { ctx } = c;
  ctx.fillStyle = BACK_PRINT.ground;
  ctx.fillRect(0, 0, c.sizePx, c.sizePx);
  const en = lang === 'en';

  // ── 가장자리 3중 링: 월(평균 회귀년 위상의 날 눈금) · 황도 12궁(기구 경계 위상) · 계절 ──
  const { month, zodiac, season } = BACK_RINGS;
  for (const r of [month.outer, month.inner, zodiac.inner, season.inner]) drawCircle(c, 0, 0, r, { color: BACK_PRINT.soft, lineWidth: 0.06 });
  for (let d = 0; d < 365; d += 1) {
    const deg = (d / YEAR_DAYS) * 360;
    radial(c, 0, 0, month.outer - (d % 5 === 0 ? 0.55 : 0.32), month.outer, deg, BACK_PRINT.ink, 0.04);
  }
  for (let m = 0; m < 12; m += 1) {
    const a0 = (MONTH_START_DAYS[m] / YEAR_DAYS) * 360;
    const a1 = (MONTH_START_DAYS[m + 1] / YEAR_DAYS) * 360;
    radial(c, 0, 0, month.inner, month.outer, a0, BACK_PRINT.ink, 0.1);
    ringText(c, 0, 0, (month.inner + month.outer) / 2 - 0.2, (a0 + a1) / 2, en ? MONTH_NAMES_EN[m] : `${m + 1}월`, {
      font: fontMM(c, 0.8, SERIF), color: BACK_PRINT.ink,
    });
  }
  for (let k = 0; k < 12; k += 1) {
    const a0 = ZODIAC_BOUNDARY_PHASES[k] * 360;
    const a1 = (k === 11 ? ZODIAC_BOUNDARY_PHASES[0] + 1 : ZODIAC_BOUNDARY_PHASES[k + 1]) * 360;
    radial(c, 0, 0, zodiac.inner, zodiac.outer, a0, k % 3 === 0 ? BACK_PRINT.gold : BACK_PRINT.soft, k % 3 === 0 ? 0.12 : 0.06);
    ringText(c, 0, 0, (zodiac.inner + zodiac.outer) / 2, (a0 + a1) / 2, ZODIAC_SYMBOLS[k], { font: fontMM(c, 1.0, SYMBOL_FONT), color: BACK_PRINT.gold });
  }
  const seasonTint = ['rgba(90,150,80,0.16)', 'rgba(200,150,40,0.16)', 'rgba(170,90,40,0.16)', 'rgba(60,90,160,0.16)'];
  for (let s = 0; s < 4; s += 1) {
    const a0 = ZODIAC_BOUNDARY_PHASES[s * 3] * 360;
    const a1 = (s === 3 ? ZODIAC_BOUNDARY_PHASES[0] + 1 : ZODIAC_BOUNDARY_PHASES[s * 3 + 3]) * 360;
    drawGaugeArc(c, 0, 0, season.outer, season.inner, a0, a1, 0, { trackColor: seasonTint[s] });
    ringText(c, 0, 0, (season.inner + season.outer) / 2, (a0 + a1) / 2, (en ? SEASON_LABELS_EN : SEASON_LABELS_KO)[s], {
      font: fontMM(c, 0.62), color: BACK_PRINT.soft,
    });
  }

  // ── 위 반원 별자리 창 테두리 ──
  const loop = starWindowLoop();
  ctx.beginPath();
  loop.forEach((p, i) => (i === 0 ? ctx.moveTo(...toPx(c, p.x, p.y)) : ctx.lineTo(...toPx(c, p.x, p.y))));
  ctx.closePath();
  ctx.strokeStyle = BACK_PRINT.gold;
  ctx.lineWidth = mmPx(c, 0.16);
  ctx.stroke();

  // ── [46] 역행 날짜 호(1~31일, 하루 6°) ──
  {
    const ar = BACK_DATE_ARC;
    const date = BACK_RINGS.date;
    strokeArc(c, 0, 0, date.outer, ar.a0, ar.a1, { color: BACK_PRINT.blue, lineWidth: 0.05 });
    drawTicks(c, 0, 0, date.outer, date.inner + 0.35, ar.a0, ar.a1, 30, true, {
      color: BACK_PRINT.blue, lineWidth: 0.05, majorEvery: 5, majorLineWidth: 0.1, majorROuter: date.outer,
    });
    for (const d of [1, 5, 10, 15, 20, 25, 31]) {
      ringText(c, 0, 0, date.numbers, ar.a0 + (d - 1) * 6, `${d}`, { font: fontMM(c, 0.55, SERIF), color: BACK_PRINT.blue });
    }
  }

  // ── [41] 시간방정식 부채꼴(중앙 동축 바늘, 틀 180° → −16분이 4시, +16분이 8시 쪽) ──
  const eq = BACK_RINGS.equation;
  const eqDeg = (m: number): number => eq.frameDeg + (m / EQUATION_RANGE_MIN) * EQUATION_RANGE_DEG;
  strokeArc(c, 0, 0, eq.outer, eqDeg(-EQUATION_RANGE_MIN), eqDeg(EQUATION_RANGE_MIN), { color: BACK_PRINT.blue, lineWidth: 0.06 });
  for (let m = -16; m <= 16; m += 1) {
    radial(c, 0, 0, m % 4 === 0 ? eq.inner : eq.inner + 0.45, eq.outer, eqDeg(m), BACK_PRINT.blue, m % 4 === 0 ? 0.09 : 0.045);
  }
  for (const m of [-16, -8, 0, 8, 16]) {
    ringText(c, 0, 0, eq.inner - 0.55, eqDeg(m), m > 0 ? `+${m}` : `${m}`, { font: fontMM(c, 0.45), color: BACK_PRINT.blue });
  }
  drawText(c, 0, -6.6, en ? 'EQUATION OF TIME' : 'ÉQUATION DU TEMPS', { font: fontMM(c, 0.38), color: BACK_PRINT.blue });

  // ── [57] 투르비용 개구부 60초 링 ──
  const ta = TOURBILLON_APERTURE;
  drawCircle(c, ta.x, ta.y, ta.r + 0.12, { color: BACK_PRINT.gold, lineWidth: 0.1 });
  // 개구부 밑에는 연도 창(윗변 y −30.2)이 바로 붙어 있어 눈금을 짧게 긋고, 30 숫자는 찍지 않는다.
  drawTicks(c, ta.x, ta.y, ta.r + 0.9, ta.r + 0.35, 0, 354, 59, true, {
    color: BACK_PRINT.ink, lineWidth: 0.05, majorEvery: 5, majorLineWidth: 0.12, majorROuter: ta.r + 1.1,
  });
  for (const [s, deg] of [[15, 90], [45, 270]] as const) {
    drawText(c, ...polarMM(ta.x, ta.y, ta.r + 1.8, deg), `${s}`, { font: fontMM(c, 0.55, SERIF), color: BACK_PRINT.ink });
  }

  const pocketRim = (p: { x: number; y: number; r: number }): void => {
    drawCircle(c, p.x, p.y, p.r - 0.12, { color: BACK_PRINT.soft, lineWidth: 0.06 });
  };

  // ── [39][40] 항성시: 24시 + 60분 ──
  const sd = BACK_POCKETS.sidereal;
  pocketRim(sd);
  drawTicks(c, sd.x, sd.y, 6.1, 5.6, 0, 354, 59, true, { color: BACK_PRINT.ink, lineWidth: 0.045, majorEvery: 5, majorLineWidth: 0.1, majorROuter: 6.1 });
  for (let h = 0; h < 24; h += 2) drawText(c, ...polarMM(sd.x, sd.y, 4.75, h * 15), `${h}`, { font: fontMM(c, 0.55, SERIF), color: BACK_PRINT.ink });
  drawText(c, sd.x, sd.y - 2.3, en ? 'SIDEREAL' : 'SIDÉRAL', { font: fontMM(c, 0.4), color: BACK_PRINT.soft });

  // ── [48][50] 오른쪽: 월(바깥) + ISO 주(안쪽 1~53) ──
  const rt = BACK_POCKETS.right;
  pocketRim(rt);
  for (let m = 0; m < 12; m += 1) {
    radial(c, rt.x, rt.y, 5.7, 6.15, m * 30, BACK_PRINT.ink, 0.07);
    drawText(c, ...polarMM(rt.x, rt.y, 4.95, m * 30), en ? MONTH_NAMES_EN[m] : `${m + 1}`, { font: fontMM(c, en ? 0.5 : 0.62), color: BACK_PRINT.ink });
  }
  for (let w = 1; w <= 53; w += 1) {
    const a = ((w - 1) / 53) * 360;
    radial(c, rt.x, rt.y, w % 5 === 0 || w === 1 ? 3.15 : 3.4, 3.65, a, BACK_PRINT.blue, 0.04);
    if (w === 1 || w % 10 === 0) drawText(c, ...polarMM(rt.x, rt.y, 2.6, a), `${w}`, { font: fontMM(c, 0.4), color: BACK_PRINT.blue });
  }
  drawText(c, rt.x, rt.y - 1.45, 'ISO', { font: fontMM(c, 0.34), color: BACK_PRINT.blue });

  // ── [47][4][5] 왼쪽: 요일(바깥) + 제2시간대 12시간(안쪽) ──
  const lf = BACK_POCKETS.left;
  pocketRim(lf);
  for (let d = 0; d < 7; d += 1) {
    const a = (d / 7) * 360;
    radial(c, lf.x, lf.y, 5.75, 6.15, a + 360 / 14, BACK_PRINT.soft, 0.05);
    drawText(c, ...polarMM(lf.x, lf.y, 5.15, a), (en ? DAY_NAMES_EN : DAY_NAMES_KO)[d], { font: fontMM(c, en ? 0.5 : 0.62), color: BACK_PRINT.ink });
  }
  drawTicks(c, lf.x, lf.y, 4.45, 4.15, 0, 354, 59, true, { color: BACK_PRINT.ink, lineWidth: 0.04, majorEvery: 5, majorLineWidth: 0.09, majorROuter: 4.45 });
  for (const h of [12, 3, 6, 9]) drawText(c, ...polarMM(lf.x, lf.y, 3.45, (h % 12) * 30), `${h}`, { font: fontMM(c, 0.55, SERIF), color: BACK_PRINT.ink });

  // ── [42][43] 일출·일몰 24시 ──
  for (const [p, label] of [[BACK_POCKETS.sunrise, en ? 'SUNRISE' : 'LEVER'], [BACK_POCKETS.sunset, en ? 'SUNSET' : 'COUCHER']] as const) {
    pocketRim(p);
    drawTicks(c, p.x, p.y, 5.25, 4.9, 0, 345, 23, true, { color: BACK_PRINT.ink, lineWidth: 0.045, majorEvery: 6, majorLineWidth: 0.1, majorROuter: 5.3 });
    for (const h of [0, 6, 12, 18]) drawText(c, ...polarMM(p.x, p.y, 4.3, h * 15), `${h}`, { font: fontMM(c, 0.5, SERIF), color: BACK_PRINT.ink });
    drawText(c, p.x, p.y + 2.3, label, { font: fontMM(c, 0.42), color: BACK_PRINT.gold });
  }

  // ── 창 캡션 ──
  const leap = BACK_LAYOUT.windows.find((w) => w.key === 'leapYear')!;
  const iso = BACK_LAYOUT.windows.find((w) => w.key === 'isoDay')!;
  strokeWindows(c, 'back', BACK_PRINT.gold);
  drawText(c, leap.x, leap.y - 2.0, en ? 'LEAP' : 'BISSEXTILE', { font: fontMM(c, 0.36), color: BACK_PRINT.soft });
  drawText(c, iso.x, iso.y - 1.3, en ? 'ISO DAY' : 'JOUR ISO', { font: fontMM(c, 0.36), color: BACK_PRINT.soft });
}

/** [38] 별자리 디스크(1 항성일 1회전). 지평선(서울 위도)까지를 projectionRadius 안에 투영한다. */
function paintStarDisc(c: DialCanvas): void {
  const { ctx } = c;
  ctx.clearRect(0, 0, c.sizePx, c.sizePx);
  ctx.fillStyle = BACK_PRINT.sky;
  ctx.fillRect(0, 0, c.sizePx, c.sizePx);
  drawCircle(c, 0, 0, STAR_CHART.projectionRadius, { color: '#5a6a9a', lineWidth: 0.06, dash: [0.4, 0.4] });
  for (let h = 0; h < 24; h += 1) {
    radial(c, 0, 0, STAR_CHART.radius - (h % 6 === 0 ? 0.45 : 0.25), STAR_CHART.radius, h * 15, '#c9a227', 0.05);
  }
  ctx.strokeStyle = 'rgba(120,150,220,0.6)';
  ctx.lineWidth = Math.max(1, mmPx(c, 0.035));
  for (const [a, b] of CONSTELLATION_LINES) {
    const sa = BRIGHT_STARS[a];
    const sb = BRIGHT_STARS[b];
    if (sa.decDeg < HORIZON_DEC && sb.decDeg < HORIZON_DEC) continue;
    ctx.beginPath();
    ctx.moveTo(...toPx(c, ...starProject(sa.raHours, sa.decDeg)));
    ctx.lineTo(...toPx(c, ...starProject(sb.raHours, sb.decDeg)));
    ctx.stroke();
  }
  for (const star of BRIGHT_STARS) {
    if (star.decDeg < HORIZON_DEC) continue;
    const [x, y] = starProject(star.raHours, star.decDeg);
    fillCircle(c, x, y, Math.max(0.05, 0.3 - star.magnitude * 0.06), '#f2f4ff');
  }
}

function paintBackCell(c: DialCanvas, r: { key: string; x: number; y: number; w: number; h: number }, lines: string[]): void {
  const win = BACK_LAYOUT.windows.some((w) => w.key === r.key);
  fillRegion(c, r, win ? BACK_PRINT.windowFloor : BACK_PRINT.ground);
  const [a = '', b = ''] = lines;
  switch (r.key) {
    case 'dayNight':
      // [6] 제2시간대 낮/밤 — 낮은 금색, 밤은 남색 원판.
      fillRegion(c, r, a === 'day' ? '#d8b03a' : '#1c2440');
      if (a !== 'day') fillCircle(c, r.x + 0.35, r.y + 0.3, 0.3, '#e8e2c8');
      break;
    case 'sunriseText':
    case 'sunsetText':
    case 'season':
      // 낮은 오목 바닥(일출·일몰) 또는 판 윗면(계절) 글자.
      fitText(c, r.x, r.y + (b ? 0.5 : 0), a, 0.72, r.w, { color: BACK_PRINT.ink, family: SERIF });
      if (b) fitText(c, r.x, r.y - 0.6, b, 0.48, r.w, { color: BACK_PRINT.soft });
      break;
    default:
      fitText(c, r.x, r.y, a, r.key === 'city' ? 1.0 : 1.15, r.w - 0.4, { color: BACK_PRINT.ink, family: SERIF });
  }
}

export function createBackDial(dial: DialStructure, app: AppState, canvasScale = 1): DialHandle {
  const sizePx = Math.round(DIAL_CANVAS_PX * canvasScale);
  const print = createDialCanvas(sizePx, CANVAS_HALF);
  const printTexture = makeTexture(print);
  dial.printMaterial.map = printTexture;
  let printLang: Lang | null = null;
  const repaintStatic = (): void => {
    const lang = getLang();
    if (lang === printLang) return;
    printLang = lang;
    paintBackStatic(print, lang);
    printTexture.needsUpdate = true;
  };
  repaintStatic();

  const star = createDialCanvas(Math.round(STAR_PX * canvasScale), STAR_CHART.radius);
  paintStarDisc(star);
  if (dial.starDiscMaterial) dial.starDiscMaterial.map = makeTexture(star);

  const paintDiscs = createDiscPainter(dial, DISC_COLORS, canvasScale);

  const atlas = createLiveAtlasPainter(dial.liveAtlas, sizePx / (2 * CANVAS_HALF), paintBackCell);
  dial.liveMaterial.map = atlas.texture;

  let calendar: CalendarReadout = initialCalendarReadout();
  let astro: AstroReadout = initialAstroReadout();
  let secondZoneIsDay = true;
  const content = (): Record<string, string[]> =>
    backLiveContent({ app, calendar, astro }, getLang(), secondZoneIsDay);
  atlas.paint(content(), true);

  function update(
    appState: AppState, _dt: number, driven: DrivenHands, readout: CalendarReadout, astroReadout: AstroReadout,
  ): void {
    calendar = readout;
    astro = astroReadout;
    secondZoneIsDay = applyBackHands(dial, { app: appState, driven, calendar, astro });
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
