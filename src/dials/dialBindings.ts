// 기구 readout을 다이얼 바늘 각도·디스크 회전·값 글자로 옮기는 순수 바인딩(노드에서도 돈다)
import * as THREE from 'three';
import type { AppState } from '../appState';
import { valueToAngleDeg } from '../geometry/hands';
import type { HandAngles } from '../movement/modules/motionWorks';
import type { CalendarReadout } from '../movement/modules/perpetualCalendar';
import type { ChronoReadout } from '../movement/modules/chronograph';
import type { AstroReadout } from '../movement/modules/astro';
import type { HebrewReadout } from '../movement/modules/hebrewCalendar';
import type { PowerReserveReadout } from '../movement/modules/powerReserve';
import { EQUATION_RANGE_MIN } from '../movement/modules/equation';
import { SYNODIC_MONTH } from '../core/astronomy';
import { zonedParts } from '../core/timezone';
import { cityTime } from '../core/cities';
import type { Lang } from '../core/i18n';
import { STAR_CHART } from './dialLayout';
import type { DialStructure } from './dialStructure';

/** 시계 각도(12시 = 0, 시계 방향 도)를 바늘 rotation.z로. */
function setAngle(mesh: THREE.Object3D, deg: number): void {
  mesh.rotation.z = -THREE.MathUtils.degToRad(deg);
}

// ── 바늘 각도식 ─────────────────────────────────────────────────────────
// 기존 바늘(시·분·초·크로노 4·알람 2·소네리·제2시간대 2·항성시 2·시간방정식·일출·일몰·그레고리·황도)은 이전 다이얼과
// 같은 식이다. 글자·게이지에서 바늘로 바뀐 표시는 같은 readout 필드를 아래 새 눈금 각도로 읽는다.

/** 12시 쌍부채꼴·7시 반 부채꼴의 파워리저브 눈금(0 → 1). 아래 부채꼴은 6시 쪽을 향한다. */
export const LOWER_SECTOR_DEG = { empty: 235, full: 125 } as const;
export const MOVEMENT_RESERVE_DEG = { empty: -15, full: 75 } as const;
/** 알람 S/R 부채꼴(S = 꺼짐, R = 울림 — 가정). */
export const ALARM_MODE_DEG = { off: -30, on: 30 } as const;
/** 9시 안쪽 12/13개월 눈금. */
export const MONTHS_IN_YEAR_DEG = { twelve: -40, thirteen: 40 } as const;
/** 6시 욤 키푸르 역행 부채꼴(390일 → 0일). */
export const YOM_KIPPUR_DEG = { far: 240, zero: 120, maxDays: 390 } as const;

export interface FrontInputs {
  app: AppState;
  hands: HandAngles;
  chrono: ChronoReadout;
  astro: AstroReadout;
  hebrew: HebrewReadout;
  powerReserve: PowerReserveReadout;
  alarmSettingRad: number;
}

export interface BackInputs {
  app: AppState;
  calendar: CalendarReadout;
  astro: AstroReadout;
  equationMinutes: number;
}

/** 알람 세팅 디스크 각도 → 12시간 소수 시(이전 다이얼과 같은 식). */
export function alarmHours12(alarmSettingRad: number): number {
  return (((-alarmSettingRad / (2 * Math.PI)) * 12) % 12 + 12) % 12;
}

export function sonnerieModeIndex(mode: string): number {
  return mode === 'grande' ? 0 : mode === 'petite' ? 1 : 2;
}

export function applyFrontHands(d: DialStructure, input: FrontInputs): void {
  const h = d.hands;
  const { app, hands, chrono, astro, hebrew, powerReserve } = input;
  const now = app.engine.now;

  // 레귤레이터 시/분침은 모션 웍스(캐논 피니언·아워 휠) 출력이 직접 돌린다.
  h.hour.mesh.rotation.z = hands.hourRad;
  h.minute.mesh.rotation.z = hands.minuteRad;
  const local = zonedParts(now, app.ownerCity.timeZone);
  setAngle(h.seconds.mesh, valueToAngleDeg(local.second + now.getMilliseconds() / 1000, 0, 60, 0, 360));

  // 크로노 바늘 4개는 기구 출력(역행 랙 각도·카운터 스타 각도)이 직접 돌린다.
  h.chronoMinute.mesh.rotation.z = chrono.minuteRad;
  h.chronoHour.mesh.rotation.z = chrono.hourRad;
  h.chronoSeconds.mesh.rotation.z = chrono.secondRad;
  h.splitSeconds.mesh.rotation.z = chrono.splitRad;

  // 알람 설정 바늘 2개는 알람 세팅 디스크(12h 스네일 캠) 각도에서 되읽는다.
  const alarmH12 = alarmHours12(input.alarmSettingRad);
  setAngle(h.alarmHour.mesh, valueToAngleDeg(alarmH12, 0, 12, 0, 360));
  setAngle(h.alarmMinute.mesh, valueToAngleDeg((alarmH12 * 60) % 60, 0, 60, 0, 360));
  setAngle(h.alarmOn.mesh, app.alarm.enabled ? ALARM_MODE_DEG.on : ALARM_MODE_DEG.off);

  setAngle(h.sonnerieMode.mesh, -55 + sonnerieModeIndex(app.striking.config.mode) * 55);

  setAngle(h.strikingReserve.mesh, valueToAngleDeg(powerReserve.striking, 0, 1, LOWER_SECTOR_DEG.empty, LOWER_SECTOR_DEG.full));
  setAngle(h.alarmReserve.mesh, valueToAngleDeg(powerReserve.alarm, 0, 1, LOWER_SECTOR_DEG.empty, LOWER_SECTOR_DEG.full));
  setAngle(h.movementReserve.mesh, valueToAngleDeg(powerReserve.movement, 0, 1, MOVEMENT_RESERVE_DEG.empty, MOVEMENT_RESERVE_DEG.full));

  setAngle(h.moonAge.mesh, valueToAngleDeg(astro.moonAgeDays, 0, SYNODIC_MONTH, 0, 360));

  setAngle(h.goldenNumber.mesh, valueToAngleDeg(hebrew.goldenNumber, 1, 20, 0, 360));
  setAngle(h.monthsInYear.mesh, valueToAngleDeg(hebrew.monthsInYear, 12, 13, MONTHS_IN_YEAR_DEG.twelve, MONTHS_IN_YEAR_DEG.thirteen));
  setAngle(h.hebrewDate.mesh, valueToAngleDeg(hebrew.day, 1, 31, 0, 360));
  setAngle(h.yomKippur.mesh, valueToAngleDeg(hebrew.daysToYomKippur, 0, YOM_KIPPUR_DEG.maxDays, YOM_KIPPUR_DEG.zero, YOM_KIPPUR_DEG.far));

  // [7] 세계시 디스크 — UTC로 하루 1회전(이전 링과 같은 식).
  if (d.worldDisc) {
    const utc = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
    setAngle(d.worldDisc, (11 - utc) * 15);
  }
}

/** J2000 평균 황도경사각(deg). 태양 적경/적위를 근사하는 용도로만 쓴다. */
const OBLIQUITY_DEG = 23.439;
/** 서울 위도 기준 지평선(적위 경계). 이보다 낮은 적위의 별은 뜨지 않는다. */
export const OWNER_LAT_DEG = 37.5665;
export const HORIZON_DEC = -(90 - OWNER_LAT_DEG);

/** 태양 황경 → 근사 적경(시간)·적위(도). */
export function solarRaDec(lambdaDeg: number): { raHours: number; decDeg: number } {
  const eps = (OBLIQUITY_DEG * Math.PI) / 180;
  const lam = (lambdaDeg * Math.PI) / 180;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  let raHours = (ra * 180) / Math.PI / 15;
  if (raHours < 0) raHours += 24;
  return { raHours, decDeg: (dec * 180) / Math.PI };
}

/** 적경·적위 → 별자리 디스크 위 mm 좌표(북극이 중심, 지평선이 projectionRadius). */
export function starProject(raHours: number, decDeg: number): [number, number] {
  const r = (STAR_CHART.projectionRadius * (90 - decDeg)) / (90 - HORIZON_DEC);
  const a = (raHours * 15 * Math.PI) / 180;
  return [r * Math.sin(a), r * Math.cos(a)];
}

/** 뒷면 바늘·디스크를 돌리고, 낮/밤 창이 쓸 제2시간대 낮 여부를 돌려준다. */
export function applyBackHands(d: DialStructure, input: BackInputs): boolean {
  const h = d.hands;
  const { app, calendar, astro } = input;
  const now = app.engine.now;

  // [4][5] 제2시간대(이전 앞면 서브다이얼과 같은 식).
  const sec = cityTime(app.secondCity, now);
  setAngle(h.secondZoneHour.mesh, valueToAngleDeg((sec.hour % 12) + sec.minute / 60, 0, 12, 0, 360));
  setAngle(h.secondZoneMinute.mesh, valueToAngleDeg(sec.minute, 0, 60, 0, 360));

  // [39][40] 항성시 — 항성일 휠과 항성시 휠 각도를 그대로 쓴다.
  h.siderealHour.mesh.rotation.z = astro.siderealDiscRad;
  h.siderealMinute.mesh.rotation.z = astro.siderealMinuteRad;

  // [41] 시간방정식 — 키드니 캠 팔로워 출력.
  setAngle(h.equation.mesh, valueToAngleDeg(input.equationMinutes, -EQUATION_RANGE_MIN, EQUATION_RANGE_MIN, -60, 60));

  // [42][43] 일출·일몰 — 연간 캠 랙 팔로워 출력.
  setAngle(h.sunrise.mesh, valueToAngleDeg(astro.sunriseHours, 0, 24, 0, 360));
  setAngle(h.sunset.mesh, valueToAngleDeg(astro.sunsetHours, 0, 24, 0, 360));

  // [52] 연간(황도) 바늘 — 연간 휠 위상 그대로(회귀년 1회전).
  setAngle(h.annual.mesh, astro.yearPhase * 360);

  // [46] 역행 날짜 — 퍼페추얼 캘린더 스타 휠 각도에서 온 날짜, 눈금 수(월 길이)는 스네일·윤년 캠이 정한다.
  setAngle(h.gregorianDate.mesh, valueToAngleDeg(calendar.day, 1, calendar.daysInMonth, 270, 450));
  // [47][48][50] 요일·월·ISO 주.
  setAngle(h.weekday.mesh, valueToAngleDeg(calendar.dayOfWeek, 1, 8, 0, 360));
  setAngle(h.month.mesh, valueToAngleDeg(calendar.month, 1, 13, 0, 360));
  setAngle(h.isoWeek.mesh, valueToAngleDeg(calendar.isoWeek, 1, 54, 0, 360));

  // [38][55] 별자리 디스크(1 항성일 1회전)와 그 위 태양 자리(연간 휠 위상의 황경).
  if (d.starDisc) d.starDisc.rotation.z = astro.siderealDiscRad;
  if (d.sunMarker) {
    const { raHours, decDeg } = solarRaDec(astro.solarLongitudeDeg);
    const [x, y] = starProject(raHours, decDeg);
    d.sunMarker.position.x = x;
    d.sunMarker.position.y = y;
  }
  return sec.isDay;
}

// ── 값 글자(라이브 인쇄) ────────────────────────────────────────────────

const SEASON_LABELS_KO = ['봄', '여름', '가을', '겨울'];
const SEASON_LABELS_EN = ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'];

function pad2(n: number): string {
  return n < 10 ? `0${Math.floor(n)}` : `${Math.floor(n)}`;
}

export function formatHM(hourDecimal: number): string {
  const h = Math.floor(hourDecimal);
  const m = Math.round((hourDecimal - h) * 60);
  return `${pad2(h)}:${pad2(m === 60 ? 0 : m)}`;
}

function formatLength(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h}h${pad2(m)}m`;
}

/** 라이브 영역 key → 찍을 줄(빈 줄은 그리지 않는다). 낮/밤 창은 'day' | 'night' 기호 키다. */
export type LiveContent = Record<string, string[]>;

export function frontLiveContent(input: Omit<FrontInputs, 'hands' | 'chrono' | 'astro' | 'alarmSettingRad'>, lang: Lang): LiveContent {
  const { app, hebrew, powerReserve } = input;
  const en = lang === 'en';
  return {
    hebrewMonth: [en ? hebrew.monthName : hebrew.monthNameKo],
    hebrewMonthLength: [en ? `${hebrew.monthLength}d` : `${hebrew.monthLength}일`],
    hebrewYear: [`${hebrew.year}`],
    // [20-23] 크로노 상태 글자는 이전 다이얼과 같은 문자열이다(언어 정책 그대로).
    chronoState: [app.chrono.running ? '작동' : '대기', app.chrono.splitLocked ? '● SPLIT' : ''],
    crownPosition: [app.engine.crownPosition === 'winding' ? 'W' : 'S'],
    alarmText: [
      'ALARME', app.alarm.sound === 'carillon' ? 'CARILLON' : 'PLAIN',
      powerReserve.alarm <= 0 ? (en ? 'STOP' : '정지') : '',
    ],
    sonnerieText: ['SONNERIE', app.striking.config.mode.toUpperCase(), app.striking.config.nightSilence ? '●' : ''],
  };
}

export function backLiveContent(input: BackInputs, lang: Lang, secondZoneIsDay: boolean): LiveContent {
  const { app, calendar, astro } = input;
  const en = lang === 'en';
  const dayLen = Math.max(0, Math.min(24, astro.dayLengthHours));
  return {
    leapYear: [`${calendar.leapCycleYear}`],
    isoDay: [`${calendar.dayOfWeek}`],
    city: [en ? app.secondCity.name : app.secondCity.nameKo],
    dayNight: [secondZoneIsDay ? 'day' : 'night'],
    year: [`${calendar.year}`],
    sunriseText: [formatHM(astro.sunriseHours), `${en ? 'Day' : '낮'} ${formatLength(dayLen)}`],
    sunsetText: [formatHM(astro.sunsetHours), `${en ? 'Night' : '밤'} ${formatLength(24 - dayLen)}`],
    season: [(en ? SEASON_LABELS_EN : SEASON_LABELS_KO)[astro.seasonIndex]],
    // [46] 날짜 호 눈금 수 = 그달 길이(스네일·윤년 캠).
    dateArc: [`${calendar.daysInMonth}`],
  };
}

/** 내용이 같으면 다시 그리지 않도록 비교하는 키. */
export function liveContentKey(c: LiveContent): string {
  return Object.keys(c).map((k) => `${k}=${c[k].join('|')}`).join(';');
}
