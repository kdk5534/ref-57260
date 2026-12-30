// 기구 readout을 다이얼 바늘 각도·디스크 회전·값 글자로 옮기는 순수 바인딩(노드에서도 돈다)
import * as THREE from 'three';
import type { AppState } from '../appState';
import { valueToAngleDeg } from '../geometry/hands';
import type { RegulatorAngles } from '../movement/modules/motionWorks';
import type { CalendarReadout } from '../movement/modules/perpetualCalendar';
import type { ChronoReadout } from '../movement/modules/chronograph';
import type { AstroReadout } from '../movement/modules/astro';
import type { HebrewReadout } from '../movement/modules/hebrewCalendar';
import { soundDiscDeg } from '../movement/modules/alarmDrum';
import { LENGTH_DISC_STEP } from '../movement/modules/hebrewGate';
import { KIPPUR_DEG_PER_DAY, LEAP_LEVER_SWING_DEG } from '../movement/modules/hebrewYears';
import type { PowerReserveReadout } from '../movement/modules/powerReserve';
import type { PipeKey } from '../movement/modules/handWorks';
import { SILENCE_DISC_DEG } from '../movement/modules/selectorLayout';
import { EQUATION_RANGE_DEG, EQUATION_RANGE_MIN } from '../movement/modules/equation';
import { SYNODIC_MONTH } from '../core/astronomy';
import { cityTime } from '../core/cities';
import type { AlarmSound, SonnerieMode } from '../core/striking';
import { ALARM_BARREL_TURNS, MOVEMENT_BARREL_TURNS, STRIKING_BARREL_TURNS } from '../core/timeEngine';
import type { Lang } from '../core/i18n';
import { BACK_DATE_ARC, STAR_CHART } from './dialLayout';
import type { DialStructure } from './dialStructure';

// ── 바늘 각도식 ─────────────────────────────────────────────────────────
// 바늘은 모두 기어 열이 관째로 돌린다. 아래 눈금 각도는 다이얼 인쇄와, 바늘을 관에 끼우는 조립 각이 함께 쓴다.

/**
 * 파워리저브 부채꼴의 비움·가득(시계각, 도). 바늘이 도는 폭은 배럴 바퀴 수 × 차동 캐리어의 비 × 캐리어에서 바늘까지의 기어비다.
 * 무브먼트·타종은 감을수록 반시계로, 알람은 시계 방향으로 돈다.
 */
const reserveSpan = (barrelTurns: number, carrierRatio: number, trainRatio: number): number => 360 * barrelTurns * carrierRatio * trainRatio;
const MOVEMENT_SPAN = reserveSpan(MOVEMENT_BARREL_TURNS, 27 / 72 / 4, (28 / 21) * (13 / 35) * (14 / 44));
const STRIKING_SPAN = reserveSpan(STRIKING_BARREL_TURNS, ((32 / 10) * (23 / 48)) / 4, (36 / 39) * (27 / 39) * (15 / 37) * (12 / 32));
const ALARM_SPAN = reserveSpan(ALARM_BARREL_TURNS, ((16 / 13) * (26 / 28)) / 4, (28 / 25) * (14 / 38) * (12 / 35));
export const MOVEMENT_RESERVE_DEG = { empty: 180 + MOVEMENT_SPAN / 2, full: 180 - MOVEMENT_SPAN / 2 } as const;
export const STRIKING_RESERVE_DEG = { empty: 155, full: 155 - STRIKING_SPAN } as const;
export const ALARM_RESERVE_DEG = { empty: 205, full: 205 + ALARM_SPAN } as const;
/** 알람 S/R 부채꼴(S = 꺼짐, R = 울림 — 가정). */
export const ALARM_MODE_DEG = { off: -5, on: 55 } as const;
/** 소네리 모드 부채꼴. 모드 피니언의 60°가 바늘에서 28.8°가 된다. */
export const SONNERIE_MODE_DEG: Readonly<Record<SonnerieMode, number>> = { silence: 305, petite: 305 + 28.8, grande: 305 + 57.6 };
/** 12/13개월 부채꼴. 윤년 레버의 각을 6배로 키운 값이다. */
export const MONTHS_IN_YEAR_DEG = { twelve: -6 * LEAP_LEVER_SWING_DEG, thirteen: 6 * LEAP_LEVER_SWING_DEG } as const;
/** 6시 욤 키푸르 부채꼴: 9월 10일(9월 1일이 1)부터 40일 동안의 날짜가 아래쪽에 왼쪽에서 오른쪽으로 놓인다. */
export const YOM_KIPPUR_DEG = { first: 10, last: 50, from: 180 + 20 * KIPPUR_DEG_PER_DAY, to: 180 - 20 * KIPPUR_DEG_PER_DAY } as const;

/** 알람 리저브 관의 35날 휠이 20날로 돌리는 알람 정지 디스크의 배율. */
const ALARM_EMPTY_RATIO = 35 / 20;

/** 기어 열이 관째로 돌리는 바늘·디스크의 회전각(rotation.z, rad). 문 디스크 말고는 다이얼의 바늘·디스크 key와 같다. */
export type DrivenHands = Readonly<Record<PipeKey, number>>;

/** 관이 돌리는 바늘·디스크가 가리켜야 할 값의 출처. */
export interface DrivenReadouts {
  hands: RegulatorAngles;
  chrono: ChronoReadout;
  astro: AstroReadout;
  hebrew: HebrewReadout;
  calendar: CalendarReadout;
  alarmSettingRad: number;
  utcHours: number;
  equationMinutes: number;
  /** 제2시간대 도시의 시각(시, 소수). */
  secondZoneHours: number;
  powerReserve: PowerReserveReadout;
  sonnerieMode: SonnerieMode;
  nightSilence: boolean;
  alarmEnabled: boolean;
  alarmSound: AlarmSound;
}

export interface FrontInputs {
  app: AppState;
  driven: DrivenHands;
}

export interface BackInputs {
  app: AppState;
  driven: DrivenHands;
  calendar: CalendarReadout;
  astro: AstroReadout;
}

/** 알람 설정의 12시간 각도 → 12시간 소수 시(이전 다이얼과 같은 식). */
export function alarmHours12(alarmSettingRad: number): number {
  return (((-alarmSettingRad / (2 * Math.PI)) * 12) % 12 + 12) % 12;
}

/**
 * 관이 돌리는 바늘·디스크가 눈금 위에서 서야 할 각. 바늘을 관에 끼우는 조립 각을 정하고(MovementKinematics) 기어 열을 검산하는
 * 기준이며, 달리는 동안 바늘은 이 식이 아니라 기어 열이 정한 각(DrivenHands)으로 돈다.
 */
export function handTargets(r: DrivenReadouts): Record<PipeKey, number> {
  const { hands, chrono, astro, hebrew, calendar } = r;
  const deg = (d: number): number => -THREE.MathUtils.degToRad(d);
  const alarmH12 = alarmHours12(r.alarmSettingRad);
  const reserve = (level: number, scale: { empty: number; full: number }): number => deg(valueToAngleDeg(level, 0, 1, scale.empty, scale.full));
  const knob = r.sonnerieMode === 'silence' ? 'silence' : r.nightSilence ? 'night' : 'chime';
  return {
    hour: hands.hourRad,
    minute: hands.minuteRad,
    seconds: hands.secondRad,
    chronoMinute: chrono.minuteRad,
    chronoHour: chrono.hourRad,
    chronoSeconds: chrono.secondRad,
    splitSeconds: chrono.splitRad,
    alarmHour: deg(valueToAngleDeg(alarmH12, 0, 12, 0, 360)),
    alarmMinute: deg(valueToAngleDeg((alarmH12 * 60) % 60, 0, 60, 0, 360)),
    moonAge: deg(valueToAngleDeg(astro.moonAgeDays, 0, SYNODIC_MONTH, 0, 360)),
    moonDisc: astro.moonDiscRad,
    goldenNumber: deg(valueToAngleDeg(hebrew.goldenNumber, 1, 20, 0, 360)),
    hebrewDate: deg(valueToAngleDeg(hebrew.day, 1, 31, 0, 360)),
    yomKippur: deg(valueToAngleDeg(hebrew.kippurDay, YOM_KIPPUR_DEG.first, YOM_KIPPUR_DEG.last, YOM_KIPPUR_DEG.from, YOM_KIPPUR_DEG.to)),
    // [7] 세계시 디스크 — UTC로 하루 1회전.
    worldDisc: deg((11 - r.utcHours) * 15),
    // [39][40] 항성시, [38] 별자리 디스크(1 항성일 1회전).
    siderealHour: astro.siderealDiscRad,
    siderealMinute: astro.siderealMinuteRad,
    starDisc: astro.siderealDiscRad,
    // [52] 연간(황도) 바늘 — 회귀년 1회전.
    annual: deg(astro.yearPhase * 360),
    // [47][48][50] 요일·월·ISO 주.
    weekday: deg(valueToAngleDeg(calendar.dayOfWeek, 1, 8, 0, 360)),
    month: deg(valueToAngleDeg(calendar.month, 1, 13, 0, 360)),
    isoWeek: deg(valueToAngleDeg(calendar.isoWeek, 1, 54, 0, 360)),
    // [46] 역행 날짜 — 1일(9시)에서 31일(3시)까지 하루 6°.
    gregorianDate: deg(valueToAngleDeg(calendar.day, 1, 31, BACK_DATE_ARC.a0, BACK_DATE_ARC.a1)),
    // [41] 시간방정식, [42][43] 일출·일몰.
    equation: deg(valueToAngleDeg(r.equationMinutes, -EQUATION_RANGE_MIN, EQUATION_RANGE_MIN, -EQUATION_RANGE_DEG, EQUATION_RANGE_DEG)),
    sunrise: deg(astro.sunriseHours * 15),
    sunset: deg(astro.sunsetHours * 15),
    // [4][5] 제2시간대.
    secondZoneHour: deg(r.secondZoneHours * 30),
    secondZoneMinute: deg(r.secondZoneHours * 360),
    // [26][32][35] 파워리저브, [27][31] 알람 S/R·소네리 모드, [12][13] 히브리 12/13개월.
    movementReserve: reserve(r.powerReserve.movement, MOVEMENT_RESERVE_DEG),
    strikingReserve: reserve(r.powerReserve.striking, STRIKING_RESERVE_DEG),
    alarmReserve: reserve(r.powerReserve.alarm, ALARM_RESERVE_DEG),
    alarmOn: deg(r.alarmEnabled ? ALARM_MODE_DEG.on : ALARM_MODE_DEG.off),
    sonnerieMode: deg(SONNERIE_MODE_DEG[r.sonnerieMode]),
    monthsInYear: deg(valueToAngleDeg(hebrew.monthsInYear, 12, 13, MONTHS_IN_YEAR_DEG.twelve, MONTHS_IN_YEAR_DEG.thirteen)),
    // [9][11][58] 히브리 월·달 길이·요일 디스크.
    hebrewMonth: deg((hebrew.monthStep * 360) / 13),
    hebrewLength: deg(hebrew.monthLength === 29 ? LENGTH_DISC_STEP : 0),
    hebrewWeekday: -deg(((calendar.dayOfWeek - 1) * 360) / 7),
    // [30] 알람 정지 — 알람 리저브 바늘의 관에서 거꾸로 돈다. [28] 알람음, [34] 야간 침묵.
    alarmEmpty: -ALARM_EMPTY_RATIO * (reserve(r.powerReserve.alarm, ALARM_RESERVE_DEG) - reserve(0, ALARM_RESERVE_DEG)),
    alarmSound: deg(soundDiscDeg(r.alarmSound)),
    nightSilence: deg(SILENCE_DISC_DEG[knob]),
  };
}

/** 관에 끼운 바늘과 표시 디스크를 관이 정한 각에 세운다. */
function applyDriven(d: DialStructure, driven: DrivenHands): void {
  for (const [key, hand] of Object.entries(d.hands)) {
    const angle = (driven as Readonly<Record<string, number | undefined>>)[key];
    if (angle !== undefined) hand.mesh.rotation.z = angle;
  }
  for (const { spec, mesh } of Object.values(d.discs)) mesh.rotation.z = driven[spec.pipe];
}

export function applyFrontHands(d: DialStructure, { driven }: Pick<FrontInputs, 'driven'>): void {
  applyDriven(d, driven);
  if (d.worldDisc) d.worldDisc.rotation.z = driven.worldDisc;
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
  const { app, driven, astro } = input;
  applyDriven(d, driven);

  // [38][55] 별자리 디스크(1 항성일 1회전)와 그 위 태양 자리(연간 휠 위상의 황경).
  if (d.starDisc) d.starDisc.rotation.z = driven.starDisc;
  if (d.sunMarker) {
    const { raHours, decDeg } = solarRaDec(astro.solarLongitudeDeg);
    const [x, y] = starProject(raHours, decDeg);
    d.sunMarker.position.x = x;
    d.sunMarker.position.y = y;
  }
  return cityTime(app.secondCity, app.engine.now).isDay;
}

// ── 값 글자(라이브 인쇄) ────────────────────────────────────────────────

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

export function frontLiveContent({ app }: Pick<FrontInputs, 'app'>, lang: Lang): LiveContent {
  const en = lang === 'en';
  return {
    // [20-23] 크로노 상태.
    chronoState: [app.chrono.running ? (en ? 'RUN' : '작동') : (en ? 'READY' : '대기'), app.chrono.splitLocked ? '● SPLIT' : ''],
  };
}

export function backLiveContent(input: Omit<BackInputs, 'driven'>, lang: Lang, secondZoneIsDay: boolean): LiveContent {
  const { app, calendar, astro } = input;
  const en = lang === 'en';
  const dayLen = Math.max(0, Math.min(24, astro.dayLengthHours));
  return {
    leapYear: [`${calendar.leapCycleYear}`],
    city: [en ? app.secondCity.name : app.secondCity.nameKo],
    dayNight: [secondZoneIsDay ? 'day' : 'night'],
    year: [`${calendar.year}`],
    sunriseText: [formatHM(astro.sunriseHours), `${en ? 'Day' : '낮'} ${formatLength(dayLen)}`],
    sunsetText: [formatHM(astro.sunsetHours), `${en ? 'Night' : '밤'} ${formatLength(24 - dayLen)}`],
  };
}

/** 내용이 같으면 다시 그리지 않도록 비교하는 키. */
export function liveContentKey(c: LiveContent): string {
  return Object.keys(c).map((k) => `${k}=${c[k].join('|')}`).join(';');
}
