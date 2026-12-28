// 24시간 휠·날짜 핑거·스타 휠·그랑 르비에·12개월 스네일·48개월 윤년 캠으로 이루어진 퍼페추얼 캘린더 기구 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry, WHEEL_TIP_ROUND } from '../../geometry/involuteGear';
import { ARBOR_FIT_CLEARANCE } from '../../geometry/hardware';
import {
  starWheelGeometry, camGeometry, fingerGeometry, jumperGeometry, bladeGeometry, createFlatPartGeometry, arcLineTo,
  BLADE_WIDTH, PIVOT_EYE_RADIUS,
} from '../../geometry/flatPart';
import {
  MechanismGraph, GearNode, CamFollowerNode,
  requireInput, followerAngle, camRadiusFromFollower, followerEnvelopeProfile, meshedAngle, drivingAngle, steppedCamProfile, LeverSpringNode,
  type CamProfile, type EvalContext, type MechanismNode, type OutputChannel,
} from '../graph';
import type { PartEntry } from '../assembly';
import { jewelSeatZ } from '../hardware';
import { HOUR_WHEEL_PHASE, MOTION_WORKS_IDS, MOTION_WORKS_TEETH, benchHourWheel } from './motionWorks';
import {
  arborJewels, arborBore, springPins, studAxles, studScrews, DIAL_STUD_RADIUS, DISPLAY_JEWEL_RADIUS, BARREL_BRIDGE_FACE_Z, BRIDGE_FACES, FRONT_PLATE_INNER_Z,
  FRONT_PLATE_OUTER_Z, CENTER_TUBE, type HardwareSpec,
} from './hardware';

const TWO_PI = Math.PI * 2;
const MS_PER_DAY = 86400000;

/** 각도를 [0, 2π)로 감는다. */
// ────────────────────────────────────────────────────────────────────────────
// 1. 캠 프로파일 데이터 — 월 길이의 단일 출처
// ────────────────────────────────────────────────────────────────────────────

/**
 * 12개월 스네일 캠의 칸별 월 길이. 2월 칸은 캠에서 가장 깊은 자리(28)이고,
 * 실제 2월 길이(28/29)는 48개월 윤년 캠이 결정한다.
 */
export const MONTH_SNAIL_LENGTHS: readonly number[] =
  [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** 48개월 캠의 4년 주기 위치(0~3)별 2월 길이. 위치 3이 윤년 칸이다. */
export const LEAP_CAM_FEBRUARY: readonly number[] = [28, 28, 28, 29];

/** 스네일 캠 반지름(mm). 월 길이 ↔ 반지름은 1:1이라 팔로워가 길이를 그대로 읽는다. */
const SNAIL_RADIUS: Readonly<Record<number, number>> = { 28: 4.0, 30: 4.4, 31: 4.8 };
/** 윤년 캠 2월 칸 반지름(mm). */
const LEAP_FEB_RADIUS: Readonly<Record<number, number>> = { 28: 4.5, 29: 4.75 };
/** 윤년 캠에서 2월이 아닌 칸의 반지름(mm). 윤년 레버가 걸리지 않는 자리다. */
const LEAP_BASE_RADIUS = 5.0;

/** 스네일 반지름을 월 길이로 되읽는다(팔로워가 하는 일). */
function lengthFromSnailRadius(r: number): number {
  for (const key of [28, 30, 31]) {
    if (SNAIL_RADIUS[key] === r) return key;
  }
  throw new Error(`perpetualCalendar: 스네일 반지름 ${r}에 대응하는 월 길이가 없다`);
}

/** 윤년 캠 반지름을 2월 길이로 되읽는다. */
function februaryFromLeapRadius(r: number): number {
  if (LEAP_FEB_RADIUS[28] === r) return 28;
  if (LEAP_FEB_RADIUS[29] === r) return 29;
  throw new Error(`perpetualCalendar: 윤년 캠 반지름 ${r}는 2월 칸이 아니다`);
}

/** 스네일 캠 칸(0=1월)의 반지름(mm). */
export function monthSnailRadiusAt(step: number): number {
  return SNAIL_RADIUS[MONTH_SNAIL_LENGTHS[((step % 12) + 12) % 12]];
}

/** 48개월 윤년 캠 칸(0~47)의 반지름(mm). 칸 = 주기연도×12 + (월-1). */
export function leapCamRadiusAt(step: number): number {
  const s = ((step % 48) + 48) % 48;
  const month = (s % 12) + 1;
  if (month !== 2) return LEAP_BASE_RADIUS;
  return LEAP_FEB_RADIUS[LEAP_CAM_FEBRUARY[Math.floor(s / 12)]];
}

/**
 * 두 캠 각도(칸)에서 월 길이를 읽는다. 퍼페추얼 캘린더의 유일한 월 길이 출처다.
 * 스네일이 30/31을 주고, 그 값이 28(2월 최심 칸)이면 윤년 캠이 28/29를 준다.
 */
export function monthLengthFromCams(monthStep: number, leapStep: number): number {
  const base = lengthFromSnailRadius(monthSnailRadiusAt(monthStep));
  if (base !== 28) return base;
  return februaryFromLeapRadius(leapCamRadiusAt(leapStep));
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 캠 데이터로 굴러가는 기계식 달력 (시간의 순수 함수)
// ────────────────────────────────────────────────────────────────────────────

/** 48개월 캠 주기의 시작 연도. 1973 % 4 === 1이라 주기 위치 0이 된다. */
export const CYCLE_ANCHOR_YEAR = 1973;
/** 1970-01-01 기준 CYCLE_ANCHOR_YEAR 1월 1일의 일련번호. */
const CYCLE_ANCHOR_DAY = 1096;
/** 48개월 캠 한 바퀴의 일수. 365×3 + 366. */
export const CYCLE_DAYS = 1461;

/** 48개월 캠 칸별 월 길이. 캠 프로파일에서 그대로 굽는다. */
const CYCLE_MONTH_LENGTHS: readonly number[] = (() => {
  const out: number[] = [];
  for (let step = 0; step < 48; step += 1) out.push(monthLengthFromCams(step % 12, step));
  return out;
})();

/** 주기 안에서 각 월이 시작하는 누적 일수(길이 49). */
const CYCLE_CUM: readonly number[] = (() => {
  const out = [0];
  for (let i = 0; i < 48; i += 1) out.push(out[i] + CYCLE_MONTH_LENGTHS[i]);
  return out;
})();

/** 하루 단위 기구 상태. 스타 스텝 인덱스는 전부 여기서 나온다. */
export interface DayState {
  /** 1970-01-01 로컬 자정 = 0. */
  dayIndex: number;
  year: number;
  /** 1~12. */
  month: number;
  day: number;
  /** 48개월 캠 칸(0~47). */
  leapCamStep: number;
  /** 4년 주기 표시 칸(1~4). 4가 윤년 칸이다. */
  leapCycleYear: 1 | 2 | 3 | 4;
  /** 캠이 읽은 이번 달 길이. */
  monthLength: number;
  /** ISO 8601 요일. 1=월 … 7=일. */
  isoDow: number;
  isoWeek: number;
  isoWeekYear: number;
}

/** 일련번호 → 연/월/일 + 캠 칸. 48개월 캠 테이블만 사용한다. */
function mechanicalYmd(dayIndex: number): {
  year: number; month: number; day: number; cycleMonth: number;
} {
  const n = dayIndex - CYCLE_ANCHOR_DAY;
  const cycles = Math.floor(n / CYCLE_DAYS);
  const rem = n - cycles * CYCLE_DAYS;
  let i = 0;
  while (i < 47 && CYCLE_CUM[i + 1] <= rem) i += 1;
  return {
    year: CYCLE_ANCHOR_YEAR + cycles * 4 + Math.floor(i / 12),
    month: (i % 12) + 1,
    day: rem - CYCLE_CUM[i] + 1,
    cycleMonth: i,
  };
}

/** 연/월/일 → 일련번호. mechanicalYmd의 역함수다. */
export function mechanicalDayIndex(year: number, month: number, day: number): number {
  const cycles = Math.floor((year - CYCLE_ANCHOR_YEAR) / 4);
  const yearOffset = year - CYCLE_ANCHOR_YEAR - cycles * 4;
  const i = yearOffset * 12 + (month - 1);
  return CYCLE_ANCHOR_DAY + cycles * CYCLE_DAYS + CYCLE_CUM[i] + (day - 1);
}

/** 1970-01-01은 목요일(ISO 4)이다. */
function isoDowOf(dayIndex: number): number {
  return (((dayIndex + 3) % 7) + 7) % 7 + 1;
}

const dayStateCache = new Map<number, DayState>();

/** 일련번호의 기구 상태. 프레임당 여러 노드가 같은 날을 묻기 때문에 캐시한다. */
export function dayStateOf(dayIndex: number): DayState {
  const hit = dayStateCache.get(dayIndex);
  if (hit) return hit;
  const ymd = mechanicalYmd(dayIndex);
  const isoDow = isoDowOf(dayIndex);
  // 그 주의 목요일이 속한 해가 ISO 주 연도다 — 주차 휠의 연 1회 보정 핑거가 하는 일.
  const thursday = dayIndex + (4 - isoDow);
  const isoWeekYear = mechanicalYmd(thursday).year;
  const isoWeek = Math.floor((thursday - mechanicalDayIndex(isoWeekYear, 1, 1)) / 7) + 1;
  const cyclePos = Math.floor(ymd.cycleMonth / 12);
  const state: DayState = {
    dayIndex,
    year: ymd.year,
    month: ymd.month,
    day: ymd.day,
    leapCamStep: ymd.cycleMonth,
    leapCycleYear: (cyclePos + 1) as 1 | 2 | 3 | 4,
    monthLength: monthLengthFromCams(ymd.month - 1, ymd.cycleMonth),
    isoDow,
    isoWeek,
    isoWeekYear,
  };
  if (dayStateCache.size > 512) dayStateCache.clear();
  dayStateCache.set(dayIndex, state);
  return state;
}

/** 구동 밀리초(로컬 벽시계를 UTC처럼 다룬 값)에서 일련번호와 하루 진행도를 뽑는다. */
export function calendarPhaseAt(driveMs: number): { day: DayState; dayFraction: number } {
  const dayIndex = Math.floor(driveMs / MS_PER_DAY);
  return { day: dayStateOf(dayIndex), dayFraction: (driveMs - dayIndex * MS_PER_DAY) / MS_PER_DAY };
}

/**
 * 벽시계 분해값을 캘린더 구동 밀리초로 바꾼다.
 * 로컬 벽시계를 UTC처럼 다뤄 "로컬 자정 = 일련번호 경계"가 되게 한다(밀리초는 버린다).
 */
export function calendarDriveMs(
  year: number, month: number, day: number, hour: number, minute: number, second: number,
): number {
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 스타 노드 — 캠이 정한 스텝 수만큼 자정에 점프한다
// ────────────────────────────────────────────────────────────────────────────

/** 자정 점프 창(시간). 23:59:00부터 자정까지 1분에 걸쳐 넘어간다. */
export const JUMP_WINDOW_HOURS = 1 / 60;

function smoothStep(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/** 하루에 한 바퀴 도는 휠. 자정마다 핑거를 스타로 데려오므로 돈 바퀴 수가 곧 지난 날수다. */
export interface DayWheelClock {
  id: string;
  /** 구동 시간 0(1970-01-01 자정)에서의 휠 각도(rad). */
  zero: number;
}

/** 하루 휠의 누적각을 캘린더 구동 밀리초로 되읽는다. 각도의 부동소수 오차(1e-3ms 아래)는 0.01ms에서 끊는다. */
export function dayWheelDriveMs(angle: number, clock: DayWheelClock): number {
  return Math.round(((clock.zero - angle) / TWO_PI) * MS_PER_DAY * 100) / 100;
}

export interface CalendarStarOptions {
  id: string;
  /** 이 스타를 미는 핑거를 달고 있는 노드(24시간 휠 등). 점프 위상 판정의 기준이다. */
  driverId: string;
  /** 날수를 세는 하루 휠. 기본은 퍼페추얼 캘린더의 24시간 휠이다. */
  clock?: DayWheelClock;
  teeth: number;
  /** 하루 상태 → 스타 스텝 인덱스(0 ~ teeth-1). */
  step: (day: DayState) => number;
  jumpWindowHours?: number;
  /** 출력 회전 방향(+1/-1). 기존 캘린더 디스크와 맞추려면 -1이다. */
  direction?: 1 | -1;
  easing?: (t: number) => number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

/**
 * 캠이 정한 스텝 수만큼 자정 창에서 넘어가는 스타 휠 노드.
 * 월말에는 그랑 르비에가 여러 칸을 한 번에 밀기 때문에 advance가 2 이상이 된다.
 */
export class CalendarStarNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly teeth: number;
  readonly stepAngle: number;
  private readonly clock: DayWheelClock;
  private readonly stepOf: (day: DayState) => number;
  private readonly window: number;
  private readonly direction: number;
  private readonly easing: (t: number) => number;

  constructor(o: CalendarStarOptions) {
    if (!Number.isInteger(o.teeth) || o.teeth <= 0) {
      throw new Error(`CalendarStarNode '${o.id}': 잇수는 양의 정수여야 한다 (${o.teeth})`);
    }
    this.id = o.id;
    this.clock = o.clock ?? CAL_DAY_CLOCK;
    this.inputs = [o.driverId, this.clock.id];
    this.teeth = o.teeth;
    this.stepAngle = TWO_PI / o.teeth;
    this.stepOf = o.step;
    this.window = o.jumpWindowHours ?? JUMP_WINDOW_HOURS;
    this.direction = o.direction ?? -1;
    this.easing = o.easing ?? smoothStep;
    this.object = o.object;
    this.channel = o.channel;
  }

  /** 이 시각에 스타가 몇 칸을 넘어가는지(0이면 그날은 정지). */
  advanceAt(day: DayState): number {
    const cur = this.stepOf(day);
    const next = this.stepOf(dayStateOf(day.dayIndex + 1));
    return (((next - cur) % this.teeth) + this.teeth) % this.teeth;
  }

  /** 연속 스텝 위치(정수부 = 현재 표시 칸). */
  progressAt(driveMs: number): number {
    const { day, dayFraction } = calendarPhaseAt(driveMs);
    const cur = this.stepOf(day);
    const advance = this.advanceAt(day);
    if (advance === 0 || this.window <= 0) return cur;
    const hour = dayFraction * 24;
    const start = 24 - this.window;
    if (hour <= start) return cur;
    return cur + advance * this.easing((hour - start) / this.window);
  }

  evaluate(ctx: EvalContext): number {
    const driveMs = dayWheelDriveMs(requireInput(ctx, this.clock.id, this.id), this.clock);
    return this.direction * this.progressAt(driveMs) * this.stepAngle;
  }
}

/** 스타 각도에서 표시 칸(0 ~ teeth-1)을 되읽는다. 점프 중에는 출발 칸을 유지한다. */
export function readStarStep(angle: number, teeth: number): number {
  const progress = -angle / (TWO_PI / teeth);
  const idx = Math.floor(progress + 1e-9);
  return ((idx % teeth) + teeth) % teeth;
}

/** 점퍼(자리 고정 레버)가 톱니를 타 넘을 때의 젖힘각. 스타 스텝 소수부의 순수 함수다. */
export function jumperLift(stepProgress: number, lift: number): number {
  const frac = stepProgress - Math.floor(stepProgress);
  const s = Math.sin(Math.PI * frac);
  return lift * s * s;
}

export interface JumperLeverOptions {
  id: string;
  /** 이 점퍼가 누르는 스타 노드 id. */
  starId: string;
  teeth: number;
  /** 최대 젖힘각(rad). */
  lift: number;
  /** 레버 기준 각도(rad). 출력 = base + 방향 × 젖힘각. */
  base?: number;
  direction?: 1 | -1;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

/** 스타 각도에서 점퍼 레버의 젖힘을 유도하는 노드. */
export class JumperLeverNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  private readonly starId: string;
  private readonly teeth: number;
  private readonly lift: number;
  private readonly base: number;
  private readonly direction: number;

  constructor(o: JumperLeverOptions) {
    this.id = o.id;
    this.starId = o.starId;
    this.inputs = [o.starId];
    this.teeth = o.teeth;
    this.lift = o.lift;
    this.base = o.base ?? 0;
    this.direction = o.direction ?? 1;
    this.object = o.object;
    this.channel = o.channel;
  }

  evaluate(ctx: EvalContext): number {
    const angle = requireInput(ctx, this.starId, this.id);
    const progress = -angle / (TWO_PI / this.teeth);
    return this.base + this.direction * jumperLift(progress, this.lift);
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 배치 좌표 (근거는 context-notes.md P4 절)
// ────────────────────────────────────────────────────────────────────────────

/**
 * 캘린더 기구 z 슬라이스(mm). 앞 플레이트 아래면 13.2와 표시 휠 윗면 10.9 사이를 두께 0.22 슬라이스 6장으로 나눴다.
 * 맨 위 레버의 나사 머리(0.24)가 플레이트 밑에 들어간다.
 * s1 = 날짜/요일 스타 + 날짜 핑거, s2 = 월 이송 핑거 + 월 휠, s3 = 주차 계열,
 * s4 = 24시간 휠·전달 피니언 + 12개월 스네일 + 그랑 르비에, s5 = 48개월 캠 이송 핑거 + 캠 스타, s6 = 윤년 캠 + 윤년 레버.
 * 핑거와 그 핑거가 미는 스타는 반드시 같은 슬라이스에 있고, 동축 부품은 서로 다른 슬라이스로 나눴다.
 */
export const CAL_SLICE = {
  s1: 11.62, s2: 11.86, s3: 12.10, s4: 12.34, s5: 12.58, s6: 12.82,
} as const;
/** 슬라이스 두께(mm). */
export const CAL_THICKNESS = 0.22;
/** 날짜 스네일을 읽는 레버의 z(mm). 날짜 스타 바로 밑이다. */
export const DATE_SNAIL_Z = 11.3;
/** 날짜 스네일의 아래·위 면 z와 보어(mm). 날짜 스타 밑면에 붙어 돌며, 센터 튜브의 칼라를 넉넉히 비켜 간다. */
const DATE_SNAIL = { bottom: 11.21, top: 11.5, bore: CENTER_TUBE.collar + 0.08 } as const;

/** 모션 웍스 아워 휠과 물리는 층간 전달 휠의 z(mm). motionWorks의 아워 휠과 같은 평면이다. */
export const CAL_TRANSFER_UPPER_Z = 15.35;

/** 잇수. 전달 휠 위 단은 모션 웍스와 같은 모듈 0.5, 아래 단은 CAL_LOWER_MODULE을 쓴다. */
export const CAL_TEETH = {
  /** 아워 휠(32)과 물리는 층간 전달 휠. 32/20 = 1.6배 증속. */
  transferUpper: 20,
  /** 24시간 휠(32)을 미는 아래쪽 피니언. 10/32 = 0.3125배 감속 → 합계 정확히 1/2. 잎 5개로는 휠 이끝이 플랭크를 파고든다(Q8g). */
  transferLower: 10,
  twentyFourHour: 32,
  dateStar: 31,
  dayStar: 7,
  monthStar: 12,
  weekStar: 53,
  leapStar: 48,
} as const;

/** 전달 휠 위 단(아워 휠 물림) 모듈(mm). */
export const CAL_MODULE = 0.5;
/** 전달 피니언-24시간 휠 단 모듈(mm). 축간거리 6.3이라 하루 한 바퀴 도는 날짜 핑거(반지름 5.6)가 전달 아버를 치지 않는다(Q8g). */
export const CAL_LOWER_MODULE = 0.3;

/**
 * 스타 이끝 반지름과 핑거 도달 반지름(mm).
 * 스타는 기존 표시 디스크와 동축이라 중심이 고정이고, 핑거 반지름은
 * "핑거 도달 반지름 + 스타 이끝 반지름 = 축간거리"가 되도록 아래에서 유도한다.
 */
const STAR_TIP = {
  date: 6.4,
  day: 3.0,
  month: 4.7,
  week: 5.5,
  leap: 5.6,
} as const;

/** 스타 휠 이뿌리 반지름(mm). */
const STAR_ROOT = {
  date: 5.4,
  day: 1.9,
  month: 3.8,
  week: 4.8,
  leap: 5.0,
} as const;

/** 24시간 휠에 붙은 날짜·요일 핑거의 도달 반지름(mm). 두 스타에 동시에 접하게 정했다. */
const DATE_FINGER_REACH = 5.6;

const O = new THREE.Vector2(0, 0);
/** 날짜 스타 — 센터 튜브에 끼워 돈다. */
const P_DATE = new THREE.Vector2(0, 0);
/** 요일 스타 — 기존 요일 휠과 동축. */
const P_DAY = new THREE.Vector2(0, 10);
/**
 * 월 휠·스네일 캠·48개월 캠 이송 핑거 — 월 표시 휠과 동축. 날짜 스타에서 14.05라, 한 달에 한 바퀴 도는 월 이송 핑거
 * (도달 9.35)가 요일 축(10)과 윤년 축(10.5)의 아버를 스치지 않는다(Q8g, 16.2에서 당김).
 */
const P_MONTH = new THREE.Vector2(-13.045, 5.218);
const P_WEEK = new THREE.Vector2(-9, 12);
/** 48개월 캠 스타. 월 휠에서 −70° 방향 8.5(핑거 2.9 + 이끝 5.6). */
const P_LEAP = new THREE.Vector2(-10.138, -2.769);

/** 모션 웍스 아워 휠 피치 반지름(mm). 32날 × 모듈 0.5 ÷ 2. */
const HOUR_WHEEL_PITCH = 8;

/** 두 원의 교점. sign이 법선 방향을 고른다. */
function circleIntersection(
  c1: THREE.Vector2, r1: number, c2: THREE.Vector2, r2: number, sign: 1 | -1,
): THREE.Vector2 {
  const d = c1.distanceTo(c2);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const ux = (c2.x - c1.x) / d;
  const uy = (c2.y - c1.y) / d;
  return new THREE.Vector2(
    c1.x + a * ux + sign * h * uy,
    c1.y + a * uy - sign * h * ux,
  );
}

/** 24시간 휠 중심. 날짜 스타·요일 스타 두 이끝 원에 핑거가 동시에 접하는 자리다. */
const P_24H = circleIntersection(
  P_DATE, DATE_FINGER_REACH + STAR_TIP.date,
  P_DAY, DATE_FINGER_REACH + STAR_TIP.day, 1,
);

/**
 * 층간 전달 휠 중심. 위는 아워 휠, 아래는 24시간 휠에 물린다.
 * 아버는 배럴 브릿지에서 앞 플레이트 구멍을 지나 히브리력 층까지 올라간다.
 */
const P_TRANSFER = circleIntersection(
  O, HOUR_WHEEL_PITCH + (CAL_TEETH.transferUpper * CAL_MODULE) / 2,
  P_24H, ((CAL_TEETH.transferLower + CAL_TEETH.twentyFourHour) * CAL_LOWER_MODULE) / 2, 1,
);

/** 스타·핑거·캠 중심 좌표(mm). */
export const CAL_POS = {
  dateStar: P_DATE,
  dayStar: P_DAY,
  monthStar: P_MONTH,
  twentyFourHour: P_24H,
  transfer: P_TRANSFER,
  weekStar: P_WEEK,
  leapStar: P_LEAP,
  /** 그랑 르비에 피벗. 월 휠에서 230° 방향 7.6 — 윤년 캠 스타(반지름 5.6) 밖이다. */
  bascule: new THREE.Vector2(-17.930, -0.604),
  /** 윤년 레버 피벗. */
  leapLever: new THREE.Vector2(P_LEAP.x, P_LEAP.y - 9),
  dateJumper: new THREE.Vector2(0, -9.9),
  dayJumper: new THREE.Vector2(0, 15.5),
  monthJumper: new THREE.Vector2(P_MONTH.x, P_MONTH.y - 8.5),
  weekJumper: new THREE.Vector2(-3.2, 18.2),
  /** 날짜 스네일을 읽는 레버의 피벗. */
  dateLever: new THREE.Vector2(-7.07, -8.43),
} as const;

/** 스타 이끝/이뿌리 반지름과 핑거 도달 반지름(mm). */
export const CAL_RADIUS = {
  dateStarTip: STAR_TIP.date,
  dateStarRoot: STAR_ROOT.date,
  dayStarTip: STAR_TIP.day,
  dayStarRoot: STAR_ROOT.day,
  monthStarTip: STAR_TIP.month,
  monthStarRoot: STAR_ROOT.month,
  weekStarTip: STAR_TIP.week,
  weekStarRoot: STAR_ROOT.week,
  leapStarTip: STAR_TIP.leap,
  leapStarRoot: STAR_ROOT.leap,
  /** 24시간 휠에 붙어 날짜 스타와 요일 스타를 동시에 미는 핑거. */
  dateFinger: DATE_FINGER_REACH,
  /** 날짜 스타에 붙어 월 휠을 미는 이송 핑거. */
  monthFinger: P_DATE.distanceTo(P_MONTH) - STAR_TIP.month,
  /** 요일 스타에 붙어 주차 휠을 미는 주 1회 이송 핑거. */
  weekFinger: P_DAY.distanceTo(P_WEEK) - STAR_TIP.week,
  /** 월 휠에 붙은 주차 휠 연 1회 보정 핑거. */
  yearFinger: P_MONTH.distanceTo(P_WEEK) - STAR_TIP.week,
  /** 월 휠에 붙은 48개월 캠 이송 핑거. */
  leapFinger: P_MONTH.distanceTo(P_LEAP) - STAR_TIP.leap,
} as const;

/** 그랑 르비에 캠 팔로워 기하. 12개월 스네일 프로파일을 그대로 읽는다. */
export const BASCULE_GEOMETRY = {
  pivotDistance: CAL_POS.monthStar.distanceTo(CAL_POS.bascule),
  pivotAngle: Math.atan2(
    CAL_POS.bascule.y - CAL_POS.monthStar.y, CAL_POS.bascule.x - CAL_POS.monthStar.x,
  ),
  // 팔이 짧아야 롤러가 2월 칸 바닥에 있을 때도 팔이 이웃 칸(31일, 0.8 높다)을 스치지 않는다.
  armLength: 4.0,
  rollerRadius: 0.6,
} as const;

/** 윤년 레버 캠 팔로워 기하. 48개월 캠 프로파일을 읽는다. */
export const LEAP_LEVER_GEOMETRY = {
  pivotDistance: CAL_POS.leapStar.distanceTo(CAL_POS.leapLever),
  pivotAngle: Math.atan2(
    CAL_POS.leapLever.y - CAL_POS.leapStar.y, CAL_POS.leapLever.x - CAL_POS.leapStar.x,
  ),
  armLength: 5.0,
  rollerRadius: 0.5,
} as const;

/** 날짜 레버 캠 팔로워 기하. 날짜 스네일을 읽는다. */
export const DATE_LEVER_GEOMETRY = {
  pivotDistance: CAL_POS.dateStar.distanceTo(CAL_POS.dateLever),
  pivotAngle: Math.atan2(
    CAL_POS.dateLever.y - CAL_POS.dateStar.y, CAL_POS.dateLever.x - CAL_POS.dateStar.x,
  ),
  armLength: 8,
  rollerRadius: 0.4,
} as const;

/** 날짜 레버가 하루에 도는 각(rad). 핸드 웍스가 5배로 키워 역행 날짜 바늘을 하루 6°씩, 31일에 180°까지 보낸다. */
export const DATE_LEVER_STEP = Math.PI / 30 / 5;
/** 1일 칸에서의 날짜 레버 각(rad). 스네일의 가장 깊은 자리(반지름 4.0)다. */
const DATE_LEVER_FIRST = followerAngle(() => 4.0, DATE_LEVER_GEOMETRY, 0);

/** 날짜 스네일 칸(0 = 1일)의 반지름(mm). 레버 각이 날짜에 비례하도록 31일까지 올라가고, 거기서 1일로 떨어진다. */
export function dateSnailRadiusAt(step: number): number {
  return camRadiusFromFollower(DATE_LEVER_GEOMETRY, DATE_LEVER_FIRST + step * DATE_LEVER_STEP);
}

/**
 * 캠 프로파일의 위상. 캠 각도 0(= 스텝 0)일 때 팔로워가 스텝 0 칸을 읽도록
 * 피벗 방향에서 반 칸 앞을 프로파일 원점으로 잡는다.
 */
const MONTH_SNAIL_PHASE = BASCULE_GEOMETRY.pivotAngle - TWO_PI / 24;
const LEAP_CAM_PHASE = LEAP_LEVER_GEOMETRY.pivotAngle - TWO_PI / 96;
const DATE_SNAIL_PHASE = DATE_LEVER_GEOMETRY.pivotAngle - TWO_PI / 62;

/** 12개월 스네일 캠의 운동 법칙. 칸 경계에서 오르내리는 경사가 칸의 60%다(압력각 약 45°). */
export const monthSnailProfile: CamProfile = steppedCamProfile(monthSnailRadiusAt, 12, MONTH_SNAIL_PHASE, 0.6);

/** 48개월 윤년 캠의 운동 법칙. 칸 폭이 0.65뿐이라 가운데 15%만 평평하다. */
export const leapCamProfile: CamProfile = steppedCamProfile(leapCamRadiusAt, 48, LEAP_CAM_PHASE, 0.85);

/** 날짜 스네일의 운동 법칙. */
export const dateSnailProfile: CamProfile = steppedCamProfile(dateSnailRadiusAt, 31, DATE_SNAIL_PHASE, 0.6);

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** 24시간 휠 위상. 자정(하루 진행도 0)에 날짜 핑거가 날짜 스타를 향한다. */
const TWENTY_FOUR_PHASE = Math.atan2(-CAL_POS.twentyFourHour.y, -CAL_POS.twentyFourHour.x);
/** 주차 점퍼가 주차 스타 중심을 향하는 각(rad). */
const WEEK_JUMPER_ANGLE = angleBetween(CAL_POS.weekJumper, CAL_POS.weekStar);

/** 구동 시간 0(자정)에 전달 아버가 서 있는 각(rad). 이 각이라야 24시간 휠의 날짜 핑거가 자정에 날짜 스타를 향한다. */
export const CAL_TRANSFER_ZERO = drivingAngle(
  TWENTY_FOUR_PHASE, CAL_TEETH.transferLower, CAL_TEETH.twentyFourHour, angleBetween(P_TRANSFER, P_24H),
);
/** 전달 아버에 위 휠을 끼우는 각(rad). 자정에 아워 휠과 맞물리는 각에서 아버 각을 뺀 값이다. */
const TRANSFER_UPPER_MOUNT = meshedAngle(
  HOUR_WHEEL_PHASE, MOTION_WORKS_TEETH.hourWheel, CAL_TEETH.transferUpper, angleBetween(O, P_TRANSFER),
) - CAL_TRANSFER_ZERO;

// ────────────────────────────────────────────────────────────────────────────
// 5. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

function makeCalendarGear(
  module: number, teeth: number, thickness: number, mat: THREE.Material, bore = 0, tipRound?: number,
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module, teeth, thickness, boreRadius: bore, spokes: 0, tipRound,
  }), mat);
}

// ────────────────────────────────────────────────────────────────────────────
// 6. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const CAL_IDS = {
  twentyFourHour: 'calTwentyFourHourWheel',
  transfer: 'calTransferWheel',
  dateFinger: 'calDateFinger',
  dateStar: 'calDateStar',
  dateSnail: 'calDateSnail',
  dateLever: 'calDateLever',
  dateJumper: 'calDateJumper',
  dayStar: 'calDayStar',
  dayWheel: 'calDayRing',
  dayJumper: 'calDayJumper',
  monthFinger: 'calMonthTransferFinger',
  monthStar: 'calMonthStar',
  monthWheel: 'calMonthRing',
  monthJumper: 'calMonthJumper',
  monthSnail: 'calMonthSnail',
  bascule: 'calGrandeBascule',
  leapFinger: 'calLeapCamFinger',
  leapStar: 'calLeapStar',
  leapCam: 'calLeapCam',
  leapLever: 'calLeapLever',
  weekFinger: 'calWeekAdvanceFinger',
  yearFinger: 'calWeekCorrectionFinger',
  weekStar: 'calWeekStar',
  weekJumper: 'calWeekJumper',
} as const;

/** 퍼페추얼 캘린더의 하루 휠. */
export const CAL_DAY_CLOCK: DayWheelClock = { id: CAL_IDS.twentyFourHour, zero: TWENTY_FOUR_PHASE };

export interface PerpetualCalendarHandle {
  group: THREE.Group;
  parts: PartEntry[];
  transferWheel: THREE.Group;
  twentyFourHourWheel: THREE.Group;
  dateFinger: THREE.Mesh;
  dateStar: THREE.Mesh;
  dateSnail: THREE.Mesh;
  dateLever: THREE.Group;
  dateLeverSpring: THREE.Mesh;
  dateJumper: THREE.Group;
  dayStar: THREE.Mesh;
  dayJumper: THREE.Group;
  monthTransferFinger: THREE.Mesh;
  monthStar: THREE.Mesh;
  monthJumper: THREE.Group;
  monthSnail: THREE.Mesh;
  grandeBascule: THREE.Group;
  leapCamFinger: THREE.Mesh;
  leapStar: THREE.Mesh;
  leapCam: THREE.Mesh;
  leapLever: THREE.Group;
  weekAdvanceFinger: THREE.Mesh;
  weekCorrectionFinger: THREE.Mesh;
  weekStar: THREE.Mesh;
  weekJumper: THREE.Group;
  /** 점퍼 4세트를 누르는 판스프링. */
  jumperSprings: Record<'date' | 'day' | 'month' | 'week', THREE.Mesh>;
  /** 회전 아버(요일·월·주차·윤년 스타 + 24시간 휠·전달 휠)와 상하 보석, 그랑 르비에·윤년 레버·점퍼 4세트 피벗 고정 나사. */
  hardware: HardwareSpec[];
}

/** 캘린더 축 아버의 양 끝 보석 중심 z. 배럴 브릿지 윗면과 앞 플레이트 안쪽 면 사이를 한 축으로 잇는다. */
const CAL_ARBOR_BOTTOM_Z = jewelSeatZ(BARREL_BRIDGE_FACE_Z, 1, 1.0);
const CAL_ARBOR_TOP_Z = jewelSeatZ(FRONT_PLATE_INNER_Z, -1, 1.0);

/** 피벗 그룹 + 자식 레버. 회전은 그룹의 rotation.z로 준다. */
function makeLever(
  pos: THREE.Vector2, z: number, armLength: number, mat: THREE.Material, restAngle: number,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(pos.x, pos.y, z);
  const lever = new THREE.Mesh(jumperGeometry(armLength, CAL_THICKNESS, LEVER_HALF_WIDTH), mat);
  // 팔의 로컬 +Y를 기준으로 만들었으므로 -90° 돌려 +X 기준으로 맞춘다.
  lever.rotation.z = -Math.PI / 2;
  pivot.add(lever);
  pivot.rotation.z = restAngle;
  return pivot;
}

/** 점퍼·레버 팔의 반폭(mm). */
const LEVER_HALF_WIDTH = 0.42;
/** 점퍼 판스프링의 고정단에서 접점까지 길이(mm). */
const JUMPER_SPRING_LENGTH = 3.4;

/**
 * 점퍼 팔 옆에 나란히 놓이는 판스프링. 팔 방향을 +X로 볼 때 고정단은 피벗 눈 아래쪽(−Y)에, 끝은 팔 아랫변에 닿는다.
 * 블레이드는 팔 반대쪽으로 휘어 눈과 나사 머리를 비켜 간다. 고정단을 피벗 뒤로 물려 길이를 벌어야 점퍼가 끝까지 젖혀져도
 * 판이 꺾이지 않는다. 점퍼가 1rad 젖혀질 때 판이 고정단에서 도는 각을 userData.leverGain에 남긴다.
 */
export function makeJumperSpring(
  pivot: THREE.Vector2, z: number, armAngle: number, armLength: number, halfWidth: number,
  thickness: number, mat: THREE.Material,
): THREE.Mesh {
  const width = BLADE_WIDTH;
  // jumperGeometry의 팔은 눈에서 끝(armLength − 0.5)까지 반폭이 0.8배로 가늘어진다.
  const armEnd = armLength - 0.5;
  const contact = PIVOT_EYE_RADIUS + (armEnd - PIVOT_EYE_RADIUS) * 0.6;
  const flank = halfWidth * (1 - 0.2 * contact / armEnd);
  const tip = new THREE.Vector2(contact, -(flank + width * 0.3 + 0.05));
  const baseY = -(PIVOT_EYE_RADIUS + width / 2 + 0.25);
  const base = new THREE.Vector2(contact - Math.sqrt(JUMPER_SPRING_LENGTH ** 2 - (tip.y - baseY) ** 2), baseY);
  const mesh = new THREE.Mesh(bladeGeometry(JUMPER_SPRING_LENGTH, width, thickness), mat);
  mesh.userData.leverGain = contact / (contact - base.x);
  const at = base.clone().rotateAround(new THREE.Vector2(), armAngle).add(pivot);
  mesh.position.set(at.x, at.y, z);
  mesh.rotation.z = armAngle + Math.atan2(tip.y - base.y, tip.x - base.x);
  return mesh;
}

/**
 * 날짜 레버의 눈 반지름과 꼬리(반폭·길이), 롤러로 가는 팔의 두 옆선(팔 축에서 옆으로 떨어진 거리 x, 피벗에서의 거리 y).
 * 스네일은 +x 쪽에 있다. 롤러가 28일 칸에 있을 때 팔은 뒤따라오는 더 높은 29~31일 칸 옆을 지나므로 바깥으로 휘고,
 * 끝의 코가 되돌아와 롤러를 문다(스네일과 0.15 이상 떨어진다).
 */
const DATE_LEVER_SHAPE = {
  eye: 0.75, tail: 0.35, tailLength: 2.0,
  outer: [[-0.42, 0.622], [-0.5, 2.5], [-0.65, 5], [-0.6, 7.6], [-0.3, 8.2]],
  inner: [[0.15, 8.2], [0.15, 7.75], [-0.12, 7.5], [-0.12, 5], [0.3, 2.5], [0.42, 0.622]],
} as const;
function dateLeverGeometry(): THREE.BufferGeometry {
  const { eye, tail, tailLength, outer, inner } = DATE_LEVER_SHAPE;
  const s = new THREE.Shape();
  const a = Math.atan2(outer[0][1], -outer[0][0]);
  const b = Math.acos(tail / eye);
  [...outer, ...inner].forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
  arcLineTo(s, 0, 0, eye, a, -b);
  s.lineTo(tail, -tailLength);
  s.lineTo(-tail, -tailLength);
  s.lineTo(-tail, -eye * Math.sin(b));
  arcLineTo(s, 0, 0, eye, -Math.PI + b, -Math.PI - a);
  s.closePath();
  return createFlatPartGeometry(s, CAL_THICKNESS, { bore: DIAL_STUD_RADIUS + 0.03 });
}

/**
 * 날짜 레버 리턴 스프링의 고정단 자리·길이·놓는 각(16일 자세)과, 레버가 1rad 돌 때 고정단에서 도는 각.
 * 꼬리를 옆에서 밀어 롤러를 스네일에 붙인다. 레버가 36° 도는 내내 꼬리와 0.02~0.05 떨어져 따라간다(2D 탐색).
 */
const DATE_SPRING = { x: -7.0, y: -16.85, length: 6.6, angle: (87.499 * Math.PI) / 180, gain: -0.286 } as const;

/** 퍼페추얼 캘린더 기구 부품을 만들어 배치한다. 그래프 배선은 registerPerpetualCalendar가 맡는다. */
export function buildPerpetualCalendar(mats: WatchMaterials): PerpetualCalendarHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const P = CAL_POS;
  const R = CAL_RADIUS;
  const S = CAL_SLICE;
  // 아버에 끼우는 휠·스타·캠·핑거의 보어(아래 arborJewels와 같은 축 길이). 요일·월 스타 축은 표시 휠 아버
  // (assembly.ts)와 하나로 합쳐지므로 그 굵기를 따른다. 날짜 스타와 월 이송 핑거는 아버 대신 앞 플레이트의 센터 튜브에 끼워 돈다.
  const shaftBore = arborBore({ span: CAL_ARBOR_TOP_Z - CAL_ARBOR_BOTTOM_Z });
  const tubeBore = CENTER_TUBE.outer + ARBOR_FIT_CLEARANCE;
  const displayBore = arborBore({ r: DISPLAY_JEWEL_RADIUS });

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'B' });
  };

  /** 스타 중심을 향한 점퍼의 판스프링을 만들어 넣는다. */
  const springFor = (pivot: THREE.Vector2, z: number, star: THREE.Vector2, starTip: number): THREE.Mesh => {
    const spring = makeJumperSpring(
      pivot, z, angleBetween(pivot, star), pivot.distanceTo(star) - starTip, LEVER_HALF_WIDTH, CAL_THICKNESS, mats.springSteel,
    );
    group.add(spring);
    return spring;
  };

  // ── 층간 전달 휠 (아워 휠 → 24시간 휠, 합계 2:1 감속) ────────────────────
  const transferWheel = new THREE.Group();
  const transferUpper = makeCalendarGear(CAL_MODULE, CAL_TEETH.transferUpper, 0.55, mats.wheel, shaftBore);
  transferUpper.position.z = CAL_TRANSFER_UPPER_Z - S.s4;
  // 위 휠은 아워 휠에, 아래 피니언은 24시간 휠에 동시에 물린다. 두 물림의 치아 위상 차이만큼 위 휠을 돌려 아버에 끼운다.
  transferUpper.rotation.z = TRANSFER_UPPER_MOUNT;
  const transferLower = makeCalendarGear(CAL_LOWER_MODULE, CAL_TEETH.transferLower, CAL_THICKNESS, mats.pinion, shaftBore);
  transferWheel.add(transferUpper, transferLower);
  transferWheel.position.set(P.transfer.x, P.transfer.y, S.s4);
  group.add(transferWheel);
  add('calendarTransferWheel', transferWheel, '캘린더 전달 휠',
    '모션 웍스 아워 휠에서 힘을 받아 캘린더 층으로 내려보내는 층간 전달 휠이다. 위 20날·아래 10날로 24시간 휠을 정확히 2배 감속한다.',
    [10, 4, 12]);

  // ── 24시간 휠 + 날짜/요일 핑거 ──────────────────────────────────────────
  // 휠은 전달 피니언과 같은 슬라이스(s4), 핑거는 두 스타와 같은 슬라이스(s1)이고 같은 아버(레지스트리)에 끼워져 있다.
  const twentyFourHourWheel = new THREE.Group();
  twentyFourHourWheel.add(
    makeCalendarGear(CAL_LOWER_MODULE, CAL_TEETH.twentyFourHour, CAL_THICKNESS, mats.wheel, shaftBore, WHEEL_TIP_ROUND),
  );
  twentyFourHourWheel.position.set(P.twentyFourHour.x, P.twentyFourHour.y, S.s4);
  group.add(twentyFourHourWheel);
  add('twentyFourHourWheel', twentyFourHourWheel, '24시간 휠',
    '하루에 정확히 한 바퀴 도는 휠이다. 아워 휠에서 2:1로 감속받아 날짜 핑거를 자정 위치로 데려간다.',
    [6, 6, 14]);

  const dateFinger = new THREE.Mesh(
    fingerGeometry(1.2, R.dateFinger, 0.9, CAL_THICKNESS, shaftBore), mats.leverSteel,
  );
  dateFinger.position.set(P.twentyFourHour.x, P.twentyFourHour.y, S.s1);
  group.add(dateFinger);
  add('dateFinger', dateFinger, '날짜 핑거',
    '24시간 휠에 리벳으로 박힌 이송 핑거다. 자정 직전에 날짜 스타와 요일 스타를 동시에 밀어 한 칸씩 넘긴다.',
    [7, 7, 16]);

  // ── 31치 날짜 스타 + 점퍼 ───────────────────────────────────────────────
  const dateStar = new THREE.Mesh(
    starWheelGeometry(CAL_TEETH.dateStar, R.dateStarTip, R.dateStarRoot, CAL_THICKNESS, tubeBore), mats.steelWheel,
  );
  dateStar.position.set(P.dateStar.x, P.dateStar.y, S.s1);
  group.add(dateStar);
  add('dateStar', dateStar, '31치 날짜 스타',
    '날짜 스네일을 데리고 도는 31날 스타 휠이다. 센터 아버를 감싼 센터 튜브에 끼워져 센터 아버와 따로 돈다. 자정마다 한 칸, 월말에는 그랑 르비에가 밀어 여러 칸을 한 번에 넘어간다.',
    [0, 0, 30]);

  // ── 날짜 스네일 + 레버: 날짜를 레버 각으로 바꿔 역행 바늘을 돌린다 ───────────
  const dateSnail = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(dateSnailProfile, DATE_LEVER_GEOMETRY), DATE_SNAIL.top - DATE_SNAIL.bottom, DATE_SNAIL.bore, 720),
    mats.polishedSteel,
  );
  dateSnail.position.set(P.dateStar.x, P.dateStar.y, (DATE_SNAIL.top + DATE_SNAIL.bottom) / 2);
  group.add(dateSnail);
  add('dateSnail', dateSnail, '날짜 스네일 캠',
    '날짜 스타 밑면에 붙어 함께 도는 31칸 달팽이 캠이다. 하루에 한 칸씩 높아지다가 31일에서 1일로 단번에 떨어져, 월말에 역행 날짜 바늘을 되돌린다.',
    [0, 0, 28]);
  const dateLever = new THREE.Group();
  dateLever.position.set(P.dateLever.x, P.dateLever.y, DATE_SNAIL_Z);
  const dateLeverBody = new THREE.Mesh(dateLeverGeometry(), mats.leverSteel);
  dateLeverBody.rotation.z = -Math.PI / 2;
  const dateRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(DATE_LEVER_GEOMETRY.rollerRadius, DATE_LEVER_GEOMETRY.rollerRadius, CAL_THICKNESS, 12), mats.ruby,
  );
  dateRoller.rotation.x = Math.PI / 2;
  dateRoller.position.set(DATE_LEVER_GEOMETRY.armLength, 0, 0);
  dateLever.add(dateLeverBody, dateRoller);
  group.add(dateLever);
  add('dateLever', dateLever, '날짜 레버',
    '루비 롤러로 날짜 스네일의 높이를 읽는 레버다. 하루에 1.2°씩 밀려 올라가고, 기어 열이 5배로 키워 뒷면 역행 날짜 바늘을 하루 6°씩 보낸다.',
    [-6, -8, 27]);
  const dateLeverSpring = new THREE.Mesh(bladeGeometry(DATE_SPRING.length, BLADE_WIDTH, CAL_THICKNESS), mats.springSteel);
  dateLeverSpring.position.set(DATE_SPRING.x, DATE_SPRING.y, DATE_SNAIL_Z);
  dateLeverSpring.rotation.z = DATE_SPRING.angle;
  group.add(dateLeverSpring);
  add('dateLeverSpring', dateLeverSpring, '날짜 레버 리턴 스프링',
    '날짜 레버의 꼬리를 밀어 롤러를 스네일에 붙이는 판스프링이다. 31일 칸에서 레버가 떨어지는 순간 바늘을 1일로 되돌리는 힘을 낸다.',
    [-4, -14, 27]);

  const dateJumper = makeLever(
    P.dateJumper, S.s1, P.dateJumper.distanceTo(P.dateStar) - R.dateStarTip, mats.leverSteel, Math.PI / 2,
  );
  group.add(dateJumper);
  add('dateJumper', dateJumper, '날짜 점퍼',
    '날짜 스타의 톱니 골에 눌려 있는 점퍼다. 스타가 넘어가는 순간을 딱 잡아 날짜가 어중간하게 서지 않게 한다.',
    [0, -6, 26]);
  const jumperSprings = {
    date: springFor(P.dateJumper, S.s1, P.dateStar, R.dateStarTip),
    day: springFor(P.dayJumper, S.s1, P.dayStar, R.dayStarTip),
    month: springFor(P.monthJumper, S.s2, P.monthStar, R.monthStarTip),
    week: springFor(P.weekJumper, S.s3, P.weekStar, R.weekStarTip),
  };
  add('dateJumperSpring', jumperSprings.date, '날짜 점퍼 스프링',
    '날짜 점퍼를 톱니 골로 눌러 붙이는 판스프링이다.', [-2, -8, 26]);

  // ── 7치 요일 스타 + 점퍼 ────────────────────────────────────────────────
  const dayStar = new THREE.Mesh(
    starWheelGeometry(CAL_TEETH.dayStar, R.dayStarTip, R.dayStarRoot, CAL_THICKNESS, displayBore), mats.steelWheel,
  );
  dayStar.position.set(P.dayStar.x, P.dayStar.y, S.s1);
  group.add(dayStar);
  add('dayStar', dayStar, '7치 요일 스타',
    '요일 휠과 동축인 7날 스타다. 날짜 핑거가 같은 자정에 함께 밀어 요일을 한 칸 넘긴다.', [-4, 14, 30]);

  const dayJumper = makeLever(
    P.dayJumper, S.s1, P.dayJumper.distanceTo(P.dayStar) - R.dayStarTip, mats.leverSteel, -Math.PI / 2,
  );
  group.add(dayJumper);
  add('dayJumper', dayJumper, '요일 점퍼',
    '요일 스타를 톱니 골에 고정하는 점퍼다.', [0, 8, 26]);
  add('dayJumperSpring', jumperSprings.day, '요일 점퍼 스프링',
    '요일 점퍼를 눌러 붙이는 판스프링이다.', [2, 10, 26]);

  // ── 월 이송 핑거 + 12스텝 월 휠 + 점퍼 ───────────────────────────────────
  const monthTransferFinger = new THREE.Mesh(
    fingerGeometry(2.2, R.monthFinger, 1.0, CAL_THICKNESS, tubeBore), mats.leverSteel,
  );
  monthTransferFinger.position.set(P.dateStar.x, P.dateStar.y, S.s2);
  group.add(monthTransferFinger);
  add('monthTransferFinger', monthTransferFinger, '월 이송 핑거',
    '날짜 스타와 함께 센터 튜브를 도는 긴 핑거다. 날짜가 31칸을 한 바퀴 돌아 1일로 넘어갈 때 월 휠을 한 칸 민다.',
    [0, 0, 24]);

  const monthStar = new THREE.Mesh(
    starWheelGeometry(CAL_TEETH.monthStar, R.monthStarTip, R.monthStarRoot, CAL_THICKNESS, displayBore), mats.steelWheel,
  );
  monthStar.position.set(P.monthStar.x, P.monthStar.y, S.s2);
  group.add(monthStar);
  add('monthStar', monthStar, '12스텝 월 휠',
    '월 표시 휠과 동축인 12날 스타다. 1년에 한 바퀴 돌며 12개월 스네일 캠과 48개월 캠 이송 핑거를 함께 데리고 다닌다.',
    [-18, 8, 28]);

  const monthJumper = makeLever(
    P.monthJumper, S.s2, P.monthJumper.distanceTo(P.monthStar) - R.monthStarTip, mats.leverSteel, Math.PI / 2,
  );
  group.add(monthJumper);
  add('monthJumper', monthJumper, '월 점퍼',
    '월 휠을 톱니 골에 고정하는 점퍼다.', [-18, -2, 24]);
  add('monthJumperSpring', jumperSprings.month, '월 점퍼 스프링',
    '월 점퍼를 눌러 붙이는 판스프링이다.', [-20, -4, 24]);

  // ── 53치 ISO 주차 휠 + 주 1회 이송 + 연 1회 보정 ─────────────────────────
  const weekAdvanceFinger = new THREE.Mesh(
    fingerGeometry(1.6, R.weekFinger, 0.8, CAL_THICKNESS, displayBore), mats.leverSteel,
  );
  weekAdvanceFinger.position.set(P.dayStar.x, P.dayStar.y, S.s3);
  group.add(weekAdvanceFinger);
  add('weekAdvanceFinger', weekAdvanceFinger, '주차 이송 핑거',
    '요일 스타 아버에 붙어 월요일 자정마다 주차 휠을 한 칸 미는 핑거다.', [-2, 12, 22]);

  const weekStar = new THREE.Mesh(
    starWheelGeometry(CAL_TEETH.weekStar, R.weekStarTip, R.weekStarRoot, CAL_THICKNESS, shaftBore), mats.steelWheel,
  );
  weekStar.position.set(P.weekStar.x, P.weekStar.y, S.s3);
  group.add(weekStar);
  add('weekStar', weekStar, '53치 ISO 주차 휠',
    'ISO 8601 주 번호를 표시하는 53날 휠이다. 53주 해를 담을 수 있고, 52주 해에는 연말에 보정 핑거가 한 칸을 더 밀어 W01로 되돌린다.',
    [-12, 16, 22]);

  const weekCorrectionFinger = new THREE.Mesh(
    fingerGeometry(1.5, R.yearFinger, 0.8, CAL_THICKNESS, displayBore), mats.leverSteel,
  );
  weekCorrectionFinger.position.set(P.monthStar.x, P.monthStar.y, S.s3);
  group.add(weekCorrectionFinger);
  add('weekCorrectionFinger', weekCorrectionFinger, '주차 보정 핑거',
    '월 휠 아버에 붙은 연 1회 보정 핑거다. ISO 주 연도가 바뀌는 자정에 주차 휠을 W01로 되돌린다.',
    [-18, 6, 22]);

  const weekJumper = makeLever(
    P.weekJumper, S.s3, P.weekJumper.distanceTo(P.weekStar) - R.weekStarTip, mats.leverSteel, WEEK_JUMPER_ANGLE,
  );
  group.add(weekJumper);
  add('weekJumper', weekJumper, '주차 점퍼',
    '주차 휠을 톱니 골에 고정하는 점퍼다.', [-4, 14, 22]);
  add('weekJumperSpring', jumperSprings.week, '주차 점퍼 스프링',
    '주차 점퍼를 눌러 붙이는 판스프링이다.', [-2, 16, 22]);

  // ── 12개월 스네일 캠 + 그랑 르비에 ──────────────────────────────────────
  const monthSnail = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(monthSnailProfile, BASCULE_GEOMETRY), CAL_THICKNESS, displayBore, 480), mats.polishedSteel,
  );
  monthSnail.position.set(P.monthStar.x, P.monthStar.y, S.s4);
  group.add(monthSnail);
  add('monthSnail', monthSnail, '12개월 스네일 캠',
    '월 휠과 동축인 계단형 캠이다. 31일 달은 얕고 30일 달은 깊으며 2월 칸이 가장 깊다. 그랑 르비에가 이 깊이를 읽어 월말 이송량을 정한다.',
    [-20, 6, 26]);

  const grandeBascule = makeLever(P.bascule, S.s4, BASCULE_GEOMETRY.armLength, mats.leverSteel, 0);
  const basculeRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(BASCULE_GEOMETRY.rollerRadius, BASCULE_GEOMETRY.rollerRadius, CAL_THICKNESS, 12),
    mats.ruby,
  );
  basculeRoller.rotation.x = Math.PI / 2;
  basculeRoller.position.set(BASCULE_GEOMETRY.armLength, 0, 0);
  grandeBascule.add(basculeRoller);
  group.add(grandeBascule);
  add('grandeBascule', grandeBascule, '그랑 르비에',
    '스네일 캠 깊이를 루비 롤러로 읽어 월말에 날짜 스타를 여러 칸 한 번에 밀어주는 큰 레버다. 2월 28일 다음날 3월 1일이 나오는 것이 이 레버의 일이다.',
    [-22, -6, 26]);

  // ── 48개월 윤년 캠 계열 ─────────────────────────────────────────────────
  const leapCamFinger = new THREE.Mesh(
    fingerGeometry(1.5, R.leapFinger, 0.8, CAL_THICKNESS, displayBore), mats.leverSteel,
  );
  leapCamFinger.position.set(P.monthStar.x, P.monthStar.y, S.s5);
  group.add(leapCamFinger);
  add('leapCamFinger', leapCamFinger, '윤년 캠 이송 핑거',
    '월 휠 아버에 붙어 매달 48개월 캠을 한 칸씩 미는 핑거다.', [-18, 4, 20]);

  const leapStar = new THREE.Mesh(
    starWheelGeometry(CAL_TEETH.leapStar, R.leapStarTip, R.leapStarRoot, CAL_THICKNESS, shaftBore), mats.steelWheel,
  );
  leapStar.position.set(P.leapStar.x, P.leapStar.y, S.s5);
  group.add(leapStar);
  add('leapStar', leapStar, '48개월 캠 스타',
    '4년에 한 바퀴 도는 48날 스타다. 매달 한 칸씩 전진해 윤년 캠 원판을 데리고 돈다.', [-14, -4, 20]);

  const leapCam = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(leapCamProfile, LEAP_LEVER_GEOMETRY), CAL_THICKNESS, shaftBore, 480), mats.polishedSteel,
  );
  leapCam.position.set(P.leapStar.x, P.leapStar.y, S.s6);
  group.add(leapCam);
  add('leapCam', leapCam, '48개월 윤년 캠',
    '4년 48칸 캠이다. 2월 칸 네 개 중 하나만 얕아 그 해 2월이 29일이 된다. 실물과 같은 순수 4년 주기 기계 캠이라 2100년처럼 4의 배수이면서 평년인 해는 틀린다(2100-02-29를 표시한다).',
    [-14, -6, 20]);

  const leapLever = makeLever(P.leapLever, S.s6, LEAP_LEVER_GEOMETRY.armLength, mats.leverSteel, 0);
  const leapRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(LEAP_LEVER_GEOMETRY.rollerRadius, LEAP_LEVER_GEOMETRY.rollerRadius, CAL_THICKNESS, 12),
    mats.ruby,
  );
  leapRoller.rotation.x = Math.PI / 2;
  leapRoller.position.set(LEAP_LEVER_GEOMETRY.armLength, 0, 0);
  leapLever.add(leapRoller);
  group.add(leapLever);
  add('leapCamLever', leapLever, '윤년 레버',
    '48개월 캠의 2월 칸 깊이를 읽어 그랑 르비에에 28일과 29일의 차이를 알려주는 레버다.', [-12, -12, 20]);

  const hardware: HardwareSpec[] = [
    // 회전 아버 5개(요일/월/주차/윤년 스타 + 24시간 휠): 배럴 브릿지 윗면 보석에서 앞 플레이트 안쪽 면 보석까지.
    // 날짜 스타는 센터 튜브에 끼워져 아버가 없다.
    ...arborJewels(
      {
        dayStar: CAL_POS.dayStar, monthStar: CAL_POS.monthStar, weekStar: CAL_POS.weekStar, leapStar: CAL_POS.leapStar,
        twentyFourHourWheel: CAL_POS.twentyFourHour,
      },
      CAL_ARBOR_TOP_Z, CAL_ARBOR_BOTTOM_Z,
    ).map((s) => ({ ...s, top: { mount: 'frontPlate' }, bottom: { mount: 'barrelBridge' } })),
    // 전달 아버는 앞 플레이트를 지나 올라가 히브리 전달 피니언 아버(hebrewCalendar)와 하나로 합쳐진다.
    ...arborJewels({ calendarTransferWheel: CAL_POS.transfer }, FRONT_PLATE_OUTER_Z + 0.4, CAL_ARBOR_BOTTOM_Z)
      .map((s) => ({ ...s, bottom: { mount: 'barrelBridge' } })),
    // 그랑 르비에·윤년 레버·점퍼는 앞 플레이트 안쪽 면에 매달린 스터드에, 월 점퍼는 소네리 앞 브릿지 위에 선 스터드에 건다.
    ...studScrews(
      parts, ['grandeBascule', 'leapCamLever', 'dateJumper', 'dayJumper', 'weekJumper'], CAL_THICKNESS / 2, FRONT_PLATE_INNER_Z,
    ),
    ...studScrews(parts, ['monthJumper'], CAL_THICKNESS / 2, BRIDGE_FACES.sonnerieTopBridge[1]),
    // 날짜 레버는 앞 플레이트에 매달린 스터드를 돈다. 같은 스터드 위쪽에는 바늘로 가는 첫 휠(핸드 웍스)이 슬리브로 이어져 돈다.
    ...studAxles({ dateLever: P.dateLever }, FRONT_PLATE_INNER_Z, DATE_SNAIL_Z - CAL_THICKNESS / 2 - 0.01, DIAL_STUD_RADIUS),
    // 점퍼 스프링 고정단의 핀은 그 점퍼와 같은 판에 박는다.
    ...springPins(parts, ['dateLeverSpring', 'dateJumperSpring', 'dayJumperSpring', 'weekJumperSpring'], CAL_THICKNESS / 2, FRONT_PLATE_INNER_Z),
    ...springPins(parts, ['monthJumperSpring'], CAL_THICKNESS / 2, BRIDGE_FACES.sonnerieTopBridge[1]),
  ];

  return {
    group, parts,
    transferWheel, twentyFourHourWheel, dateFinger,
    dateStar, dateSnail, dateLever, dateLeverSpring, dateJumper, dayStar, dayJumper,
    monthTransferFinger, monthStar, monthJumper, monthSnail, grandeBascule,
    leapCamFinger, leapStar, leapCam, leapLever,
    weekAdvanceFinger, weekCorrectionFinger, weekStar, weekJumper,
    jumperSprings, hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 7. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 기존 캘린더 표시 디스크. 스타 휠과 동축으로 묶어 스타 각도를 그대로 받는다. */
export interface CalendarDiscs {
  dayWheel: THREE.Object3D;
  monthWheel: THREE.Object3D;
}

/**
 * 퍼페추얼 캘린더를 그래프에 배선한다.
 * 모션 웍스의 아워 휠이 층간 전달 휠을, 전달 휠이 24시간 휠(1일 1회전)을 돌린다. 스타 휠들은 24시간 휠의 핑거가
 * 자정마다 미는 만큼, 캠 테이블이 정한 칸 수로 점프한다.
 */
export function registerPerpetualCalendar(
  graph: MechanismGraph, handle: PerpetualCalendarHandle, discs: CalendarDiscs,
): void {
  const ids = CAL_IDS;
  const P = CAL_POS;

  graph.add(new GearNode({
    id: ids.transfer,
    driverId: MOTION_WORKS_IDS.hourWheel,
    driverTeeth: MOTION_WORKS_TEETH.hourWheel,
    teeth: CAL_TEETH.transferUpper,
    theta: angleBetween(O, P.transfer),
    keying: -TRANSFER_UPPER_MOUNT,
    object: handle.transferWheel,
  }));
  graph.add(new GearNode({
    id: ids.twentyFourHour,
    driverId: ids.transfer,
    driverTeeth: CAL_TEETH.transferLower,
    teeth: CAL_TEETH.twentyFourHour,
    theta: angleBetween(P.transfer, P.twentyFourHour),
    object: handle.twentyFourHourWheel,
  }));
  graph.add(new GearNode({
    id: ids.dateFinger,
    driverId: ids.twentyFourHour,
    driverTeeth: CAL_TEETH.twentyFourHour,
    teeth: CAL_TEETH.twentyFourHour,
    coaxial: true,
    object: handle.dateFinger,
  }));

  // ── 날짜 스타: 캠이 정한 월 길이에 따라 월말에 여러 칸을 넘어간다 ──────────
  graph.add(new CalendarStarNode({
    id: ids.dateStar,
    driverId: ids.dateFinger,
    teeth: CAL_TEETH.dateStar,
    step: (d) => d.day - 1,
    object: handle.dateStar,
  }));
  graph.add(new GearNode({
    id: ids.dateSnail,
    driverId: ids.dateStar,
    driverTeeth: CAL_TEETH.dateStar,
    teeth: CAL_TEETH.dateStar,
    coaxial: true,
    object: handle.dateSnail,
  }));
  graph.add(new CamFollowerNode({
    id: ids.dateLever,
    driverId: ids.dateSnail,
    profile: dateSnailProfile,
    geometry: DATE_LEVER_GEOMETRY,
    object: handle.dateLever,
  }));
  graph.add(new LeverSpringNode({
    id: 'calDateLeverSpring', leverId: ids.dateLever, leverRest: DATE_LEVER_FIRST + 15 * DATE_LEVER_STEP,
    object: handle.dateLeverSpring, gain: DATE_SPRING.gain,
  }));
  graph.add(new JumperLeverNode({
    id: ids.dateJumper,
    starId: ids.dateStar,
    teeth: CAL_TEETH.dateStar,
    lift: 0.22,
    base: Math.PI / 2,
    object: handle.dateJumper,
  }));

  // ── 요일 스타 ───────────────────────────────────────────────────────────
  graph.add(new CalendarStarNode({
    id: ids.dayStar,
    driverId: ids.dateFinger,
    teeth: CAL_TEETH.dayStar,
    step: (d) => d.isoDow - 1,
    object: handle.dayStar,
  }));
  graph.add(new GearNode({
    id: ids.dayWheel,
    driverId: ids.dayStar,
    driverTeeth: CAL_TEETH.dayStar,
    teeth: CAL_TEETH.dayStar,
    coaxial: true,
    object: discs.dayWheel,
  }));
  graph.add(new JumperLeverNode({
    id: ids.dayJumper,
    starId: ids.dayStar,
    teeth: CAL_TEETH.dayStar,
    lift: 0.26,
    base: -Math.PI / 2,
    direction: -1,
    object: handle.dayJumper,
  }));

  // ── 월 휠 ───────────────────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.monthFinger,
    driverId: ids.dateStar,
    driverTeeth: CAL_TEETH.dateStar,
    teeth: CAL_TEETH.dateStar,
    coaxial: true,
    object: handle.monthTransferFinger,
  }));
  graph.add(new CalendarStarNode({
    id: ids.monthStar,
    driverId: ids.monthFinger,
    teeth: CAL_TEETH.monthStar,
    step: (d) => d.month - 1,
    object: handle.monthStar,
  }));
  graph.add(new GearNode({
    id: ids.monthWheel,
    driverId: ids.monthStar,
    driverTeeth: CAL_TEETH.monthStar,
    teeth: CAL_TEETH.monthStar,
    coaxial: true,
    object: discs.monthWheel,
  }));
  graph.add(new JumperLeverNode({
    id: ids.monthJumper,
    starId: ids.monthStar,
    teeth: CAL_TEETH.monthStar,
    lift: 0.24,
    base: Math.PI / 2,
    object: handle.monthJumper,
  }));

  // ── 12개월 스네일 캠 + 그랑 르비에 ──────────────────────────────────────
  graph.add(new GearNode({
    id: ids.monthSnail,
    driverId: ids.monthStar,
    driverTeeth: CAL_TEETH.monthStar,
    teeth: CAL_TEETH.monthStar,
    coaxial: true,
    object: handle.monthSnail,
  }));
  graph.add(new CamFollowerNode({
    id: ids.bascule,
    driverId: ids.monthSnail,
    profile: monthSnailProfile,
    geometry: BASCULE_GEOMETRY,
    object: handle.grandeBascule,
  }));

  // ── 48개월 윤년 캠 + 윤년 레버 ──────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.leapFinger,
    driverId: ids.monthStar,
    driverTeeth: CAL_TEETH.monthStar,
    teeth: CAL_TEETH.monthStar,
    coaxial: true,
    object: handle.leapCamFinger,
  }));
  graph.add(new CalendarStarNode({
    id: ids.leapStar,
    driverId: ids.leapFinger,
    teeth: CAL_TEETH.leapStar,
    step: (d) => d.leapCamStep,
    object: handle.leapStar,
  }));
  graph.add(new GearNode({
    id: ids.leapCam,
    driverId: ids.leapStar,
    driverTeeth: CAL_TEETH.leapStar,
    teeth: CAL_TEETH.leapStar,
    coaxial: true,
    object: handle.leapCam,
  }));
  graph.add(new CamFollowerNode({
    id: ids.leapLever,
    driverId: ids.leapCam,
    profile: leapCamProfile,
    geometry: LEAP_LEVER_GEOMETRY,
    object: handle.leapLever,
  }));

  // ── ISO 주차 휠 ─────────────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.weekFinger,
    driverId: ids.dayStar,
    driverTeeth: CAL_TEETH.dayStar,
    teeth: CAL_TEETH.dayStar,
    coaxial: true,
    object: handle.weekAdvanceFinger,
  }));
  graph.add(new GearNode({
    id: ids.yearFinger,
    driverId: ids.monthStar,
    driverTeeth: CAL_TEETH.monthStar,
    teeth: CAL_TEETH.monthStar,
    coaxial: true,
    object: handle.weekCorrectionFinger,
  }));
  graph.add(new CalendarStarNode({
    id: ids.weekStar,
    driverId: ids.weekFinger,
    teeth: CAL_TEETH.weekStar,
    step: (d) => d.isoWeek - 1,
    object: handle.weekStar,
  }));
  graph.add(new JumperLeverNode({
    id: ids.weekJumper,
    starId: ids.weekStar,
    teeth: CAL_TEETH.weekStar,
    lift: 0.18,
    base: WEEK_JUMPER_ANGLE,
    direction: -1,
    object: handle.weekJumper,
  }));
  registerJumperSprings(graph, handle);
}

/** 점퍼 판스프링 노드 4개를 붙인다. */
function registerJumperSprings(graph: MechanismGraph, handle: PerpetualCalendarHandle): void {
  const ids = CAL_IDS;
  for (const [id, leverId, leverRest, object] of [
    ['calDateJumperSpring', ids.dateJumper, Math.PI / 2, handle.jumperSprings.date],
    ['calDayJumperSpring', ids.dayJumper, -Math.PI / 2, handle.jumperSprings.day],
    ['calMonthJumperSpring', ids.monthJumper, Math.PI / 2, handle.jumperSprings.month],
    ['calWeekJumperSpring', ids.weekJumper, WEEK_JUMPER_ANGLE, handle.jumperSprings.week],
  ] as const) graph.add(new LeverSpringNode({ id, leverId, leverRest, object, gain: object.userData.leverGain }));
}

/** 퍼페추얼 캘린더만 시험대에 올린 그래프. 구동 시간은 캘린더 구동 밀리초(로컬 벽시계)다. */
export function buildPerpetualCalendarGraph(
  handle: PerpetualCalendarHandle, discs: CalendarDiscs,
): MechanismGraph {
  const graph = new MechanismGraph().add(benchHourWheel());
  registerPerpetualCalendar(graph, handle, discs);
  return graph;
}

// ────────────────────────────────────────────────────────────────────────────
// 8. 다이얼이 읽는 기구 출력
// ────────────────────────────────────────────────────────────────────────────

/** 스타 각도에서만 유도한 다이얼 표시값. */
export interface CalendarReadout {
  /** 1~31. 날짜 스타 각도. */
  day: number;
  /** ISO 요일 1=월 … 7=일. 요일 스타 각도. */
  dayOfWeek: number;
  dayOfWeekKo: string;
  dayOfWeekEn: string;
  /** 1~12. 월 휠 각도. */
  month: number;
  /** 4년 주기 표시 칸 1~4. 48개월 캠 각도. */
  leapCycleYear: 1 | 2 | 3 | 4;
  /** 48개월 캠이 이 해를 윤년 칸으로 보는지. */
  isLeapCamYear: boolean;
  /** ISO 주 번호. 주차 휠 각도. */
  isoWeek: number;
  /** 스네일 + 윤년 캠이 읽은 이번 달 길이. */
  daysInMonth: number;
  /** 연도 창. 캠에 없는 표시라 월 휠 회전 누적(기구 상태)에서 가져온다. */
  year: number;
}

const DAY_OF_WEEK_KO = ['월', '화', '수', '목', '금', '토', '일'] as const;
const DAY_OF_WEEK_EN = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

/**
 * 그래프 출력(스타 각도)에서 다이얼 표시값을 되읽는다.
 * gregorianInfo를 거치지 않는다 — 표시는 전부 기구가 만든 각도에서 나온다.
 */
export function readCalendar(out: ReadonlyMap<string, number>, year: number): CalendarReadout {
  const angle = (id: string): number => {
    const v = out.get(id);
    if (v === undefined) throw new Error(`perpetualCalendar: 그래프 출력에 '${id}'가 없다`);
    return v;
  };
  const dayStep = readStarStep(angle(CAL_IDS.dateStar), CAL_TEETH.dateStar);
  const dowStep = readStarStep(angle(CAL_IDS.dayStar), CAL_TEETH.dayStar);
  const monthStep = readStarStep(angle(CAL_IDS.monthStar), CAL_TEETH.monthStar);
  const weekStep = readStarStep(angle(CAL_IDS.weekStar), CAL_TEETH.weekStar);
  const leapStep = readStarStep(angle(CAL_IDS.leapCam), CAL_TEETH.leapStar);
  const cyclePos = Math.floor(leapStep / 12);
  return {
    day: dayStep + 1,
    dayOfWeek: dowStep + 1,
    dayOfWeekKo: DAY_OF_WEEK_KO[dowStep],
    dayOfWeekEn: DAY_OF_WEEK_EN[dowStep],
    month: monthStep + 1,
    leapCycleYear: (cyclePos + 1) as 1 | 2 | 3 | 4,
    isLeapCamYear: LEAP_CAM_FEBRUARY[cyclePos] === 29,
    isoWeek: weekStep + 1,
    daysInMonth: monthLengthFromCams(monthStep, leapStep),
    year,
  };
}

/** 초기값(그래프가 아직 한 번도 평가되지 않았을 때). */
export function initialCalendarReadout(): CalendarReadout {
  return {
    day: 1, dayOfWeek: 1, dayOfWeekKo: '월', dayOfWeekEn: 'MON', month: 1,
    leapCycleYear: 1, isLeapCamYear: false, isoWeek: 1, daysInMonth: 31,
    year: CYCLE_ANCHOR_YEAR,
  };
}

/** followerAngle을 테스트에서 그대로 쓸 수 있게 재노출한다. */
export { followerAngle };
