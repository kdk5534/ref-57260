// 자정 캠·날짜 핑거·스타 휠·그랑 르비에·열두 달 캠과 2월 위성 캠·주차 폴로 이루어진 퍼페추얼 캘린더 기구 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry, WHEEL_TIP_ROUND } from '../../geometry/involuteGear';
import { ARBOR_FIT_CLEARANCE } from '../../geometry/hardware';
import {
  starWheelGeometry, camGeometry, bladeGeometry, createFlatPartGeometry, slabGeometry, arcLineTo, detailSteps,
  BLADE_WIDTH, PIVOT_EYE_RADIUS, PIVOT_HOLE_RADIUS, SPRING_PIN_HOLE, SPRING_PIN_RADIUS,
} from '../../geometry/flatPart';
import { capsuleLoop, discLoop, loopShape, unionShape } from '../../geometry/outlineUnion';
import { mergeSolids } from '../../geometry/cageParts';
import { SLEEVE_RADIUS, STUD_BORE, tube } from '../../geometry/handWheel';
import {
  MechanismGraph, GearNode, CamFollowerNode, SolvedLeverNode,
  requireInput, followerAngle, camRadiusFromFollower, followerEnvelopeProfile, meshedAngle, drivingAngle, steppedCamProfile, LeverSpringNode,
  type CamProfile, type EvalContext, type MechanismNode, type OutputChannel,
} from '../graph';
import type { PartEntry } from '../assembly';
import { jewelSeatZ } from '../hardware';
import { HOUR_WHEEL_PHASE, MOTION_WORKS_IDS, MOTION_WORKS_TEETH, benchHourWheel } from './motionWorks';
import {
  arborJewels, arborBore, springPins, stopWashers, studAxles, studScrews, DIAL_STUD_RADIUS, DISPLAY_JEWEL_RADIUS, BARREL_BRIDGE_FACE_Z, BRIDGE_FACES,
  FRONT_PLATE_INNER_Z, FRONT_PLATE_OUTER_Z, CENTER_TUBE, SLEEVE_GAP, type HardwareSpec,
} from './hardware';
import { convexGap, direction, distance, polar, type Loop, type Pt } from './planarContact';
import { clearOfTeeth, IndexStarNode, jumperLoops, jumperSpring, pushStar, StarJumperNode } from './indexWorks';
import { sideBlade, type SideSpring } from './repeaterTrigger';
import {
  CAL_AXIS, CAL_JUMPER, CAL_LAYER, CAL_SPIN, CAL_STAR, CAL_THICKNESS, CAM_RISE, FLICK, FLICK_START, JUMPER_SPRING, MONTH_FINGER_ANGLE,
  dateFingerLoop, datePitch, monthFingerLoop, placed, type CalStar,
} from './calendarLayout';
import {
  BEAT_LEAD_KEY, camTurn, DAY_PIN, FINGER_ZERO, FLICK_CAM, FLICK_GEOMETRY, FLICK_LEVER, FLICK_SPRING_THICKNESS, flickOutline, flickPhase, flickProfile, flickSpring,
} from './midnightWorks';
import {
  BASCULE_GEOMETRY, BASCULE_PIVOT, FEBRUARY_FACES, MONTH_END_TOOTH, PAWL, PAWL_LEAD, PAWL_ROOT, SATELLITE, SATELLITE_AZIMUTH, TOOTH_ANGLE,
  basculeAngleAt, basculeLoops, basculeSpring, basculeSpringSwing, beakAt, cycleYearFromSatellite, monthCamLoop, monthEndToothLoop, monthLengthFromCams,
  pawlBeakLoop, pawlFold, pawlHub, pawlHubLoops, railEndAt, railEndFor, satelliteAngleAt, satelliteProfile, shieldFor, shieldLoops, shieldPostLoops, shieldRailLoop,
  toothAt, type MonthLength,
} from './monthEnd';
import {
  DATE_RING, WEEK_FINGER_ANGLE, WEEK_LEVER_GEOMETRY, WEEK_LEVER_HIGH, WEEK_LEVER_LOW, WEEK_LEVER_PIVOT, WEEK_PAWL, WEEK_PAWL_ANGLE, WEEK_TOOTH,
  WEEK_TOOTH_ANGLE, dateRingProfile, dayPitch, weekBeakAt, weekBeakLoop, weekFingerLoop, weekLeverLoops, weekLeverSpring, weekPawlFold, weekPawlLoops,
  weekPitch, weekToothAt, weekToothLoop,
} from './weekWorks';

const TWO_PI = Math.PI * 2;
const MS_PER_DAY = 86400000;

/** 각도를 [0, 2π)로 감는다. */
// ────────────────────────────────────────────────────────────────────────────
// 1. 캠 데이터로 굴러가는 기계식 달력 (시간의 순수 함수)
// ────────────────────────────────────────────────────────────────────────────

/** 4년 주기의 시작 연도. 1973 % 4 === 1이라 주기 위치 0이 된다. */
export const CYCLE_ANCHOR_YEAR = 1973;
/** 1970-01-01 기준 CYCLE_ANCHOR_YEAR 1월 1일의 일련번호. */
const CYCLE_ANCHOR_DAY = 1096;
/** 4년 주기의 일수. 365×3 + 366. */
export const CYCLE_DAYS = 1461;

/** 4년 주기의 칸별 월 길이. 두 캠에서 그대로 굽는다. */
const CYCLE_MONTH_LENGTHS: readonly number[] = (() => {
  const out: number[] = [];
  for (let step = 0; step < 48; step += 1) out.push(monthLengthFromCams(step % 12, Math.floor(step / 12)));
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
  /** 4년 주기 표시 칸(1~4). 4가 윤년 칸이다. */
  leapCycleYear: 1 | 2 | 3 | 4;
  /** 캠이 읽은 이번 달 길이. */
  monthLength: number;
  /** ISO 8601 요일. 1=월 … 7=일. */
  isoDow: number;
  isoWeek: number;
  isoWeekYear: number;
}

/** 일련번호 → 연/월/일 + 4년 주기의 몇째 달인지. 두 캠이 정한 월 길이만 사용한다. */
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
  // 그 주의 목요일이 속한 해가 ISO 주 연도다 — 12월 끝의 월요일에 주차 폴이 한 칸을 더 밀어 하는 일.
  const thursday = dayIndex + (4 - isoDow);
  const isoWeekYear = mechanicalYmd(thursday).year;
  const isoWeek = Math.floor((thursday - mechanicalDayIndex(isoWeekYear, 1, 1)) / 7) + 1;
  const cyclePos = Math.floor(ymd.cycleMonth / 12);
  const state: DayState = {
    dayIndex,
    year: ymd.year,
    month: ymd.month,
    day: ymd.day,
    leapCycleYear: (cyclePos + 1) as 1 | 2 | 3 | 4,
    monthLength: monthLengthFromCams(ymd.month - 1, cyclePos),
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
// 2. 스타 노드 — 캠이 정한 스텝 수만큼 자정에 점프한다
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
// 3. 배치 — 층·축·스타의 치수는 calendarLayout.ts에 있다
// ────────────────────────────────────────────────────────────────────────────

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
  /** 자정 캠의 관에서 핑거 축으로 1:1로 넘기는 두 휠. */
  finger: 36,
} as const;

const vec = ([x, y]: Pt): THREE.Vector2 => new THREE.Vector2(x, y);
/** 축과 피벗의 자리(mm). */
export const CAL_POS = {
  dateStar: vec(CAL_AXIS.date),
  dayStar: vec(CAL_AXIS.day),
  monthStar: vec(CAL_AXIS.month),
  weekStar: vec(CAL_AXIS.week),
  dateFinger: vec(CAL_AXIS.finger),
  twentyFourHour: vec(CAL_AXIS.midnight),
  transfer: vec(CAL_AXIS.transfer),
  /** 날짜 스네일을 읽는 레버의 피벗. */
  dateLever: new THREE.Vector2(-7.07, -8.43),
} as const;

/** 전달 휠 위 단(아워 휠 물림) 모듈(mm). */
export const CAL_MODULE = 0.5;
/** 전달 피니언-24시간 휠 단과, 자정 캠-핑거 축 단의 모듈(mm). 두 축의 거리에서 나온다. */
export const CAL_LOWER_MODULE = (2 * CAL_POS.transfer.distanceTo(CAL_POS.twentyFourHour)) / (CAL_TEETH.transferLower + CAL_TEETH.twentyFourHour);
const FINGER_MODULE = CAL_POS.twentyFourHour.distanceTo(CAL_POS.dateFinger) / CAL_TEETH.finger;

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

/** 날짜 스네일의 운동 법칙. 캠 각도 0(1일)일 때 팔로워가 1일 칸을 읽고, 날짜 스타가 CAM_RISE만큼 넘어간 자리에서 다음 칸으로 올라간다. */
export const dateSnailProfile: CamProfile = steppedCamProfile(
  dateSnailRadiusAt, 31, DATE_LEVER_GEOMETRY.pivotAngle + (CAM_RISE.date[0] - 1) * datePitch, CAM_RISE.date[1],
);

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** 자정에 24시간 휠이 서 있는 각(rad). 휠의 핀은 이 방위에 있고, 자정 캠의 홈은 여기서 튕기는 각만큼 반시계로 뻗는다. */
const TWENTY_FOUR_PHASE = 0;
/** 구동 시간 0(자정)에 전달 아버가 서 있는 각(rad). */
export const CAL_TRANSFER_ZERO = drivingAngle(
  TWENTY_FOUR_PHASE, CAL_TEETH.transferLower, CAL_TEETH.twentyFourHour, angleBetween(CAL_POS.transfer, CAL_POS.twentyFourHour),
);
/** 전달 아버에 위 휠을 끼우는 각(rad). 자정에 아워 휠과 맞물리는 각에서 아버 각을 뺀 값이다. */
const TRANSFER_UPPER_MOUNT = meshedAngle(
  HOUR_WHEEL_PHASE, MOTION_WORKS_TEETH.hourWheel, CAL_TEETH.transferUpper, angleBetween(CAL_POS.dateStar, CAL_POS.transfer),
) - CAL_TRANSFER_ZERO;
/** 핑거 축에 휠을 끼우는 각(rad). 자정 캠이 튕기기 시작할 때 날짜 핑거가 FINGER_ZERO를 향하게 한다. */
const FINGER_WHEEL_MOUNT = FINGER_ZERO - TWO_PI
  - meshedAngle(0, CAL_TEETH.finger, CAL_TEETH.finger, angleBetween(CAL_POS.twentyFourHour, CAL_POS.dateFinger));

/** 1973년 1월 1일부터 스타마다 넘어온 칸수. 하루도 줄지 않으므로 스타의 각은 이 값에서 곧장 나온다. */
const monthsSince = (d: DayState): number => (d.year - CYCLE_ANCHOR_YEAR) * 12 + d.month - 1;
const STAR_COUNT: Readonly<Record<CalStar, (dayIndex: number) => number>> = {
  date: (n) => { const d = dayStateOf(n); return monthsSince(d) * 31 + d.day - 1; },
  day: (n) => n + 3,
  month: (n) => monthsSince(dayStateOf(n)),
  week: (n) => { const d = dayStateOf(n); return (d.isoWeekYear - CYCLE_ANCHOR_YEAR) * 53 + d.isoWeek - 1; },
};

const memo = new Map<string, readonly number[]>();
const once = (key: string, solve: () => readonly number[]): readonly number[] => {
  if (!memo.has(key)) memo.set(key, solve());
  return memo.get(key)!;
};

/**
 * 자정의 튕김 동안 날짜 스타가 넘어가는 표(칸). 날짜 핑거는 늘 마지막 한 칸을 밀고, advance가 2 이상이면 그 앞의 칸들을
 * 가림판이 놓아준 월말 폴이 민다.
 */
export const dateTable = (advance: number, length: MonthLength = (32 - advance) as MonthLength, day: number = length): readonly number[] => (
  once(`date${length}/${day}`, () => {
    const jumper = CAL_JUMPER.date;
    const azimuth = direction(CAL_AXIS.date, CAL_AXIS.finger);
    return pushStar({
      jumper, spin: CAL_SPIN.date,
      clear: (x, angle) => {
        const finger = FLICK_START + FLICK * x;
        const hub = pawlHub(finger);
        return clearOfTeeth(CAL_STAR.date, CAL_AXIS.date, azimuth, angle, [placed(dateFingerLoop(), finger, CAL_AXIS.finger)])
          && convexGap(toothAt(angle - jumper.seat - (day - 1) * datePitch), beakAt(hub, pawlFold(hub, railEndFor(length)))) > 0;
      },
    });
  })
);
/** 자정의 튕김 동안 요일 스타가 넘어가는 표. 날짜 핑거가 날짜 스타보다 먼저 지나며 민다. */
export const dayTable = (): readonly number[] => once('day', () => pushStar({
  jumper: CAL_JUMPER.day, spin: CAL_SPIN.day,
  clear: (x, angle) => clearOfTeeth(CAL_STAR.day, CAL_AXIS.day, direction(CAL_AXIS.day, CAL_AXIS.finger), angle, [
    placed(dateFingerLoop(), FLICK_START + FLICK * x, CAL_AXIS.finger),
  ]),
}));
/** 날짜 스타가 31일 자리에서 1일로 넘어가는 동안 월 스타가 넘어가는 표. */
export const monthTable = (): readonly number[] => once('month', () => pushStar({
  jumper: CAL_JUMPER.month, spin: CAL_SPIN.month,
  clear: (x, angle) => clearOfTeeth(CAL_STAR.month, CAL_AXIS.month, direction(CAL_AXIS.month, CAL_AXIS.date), angle, [
    placed(monthFingerLoop(), MONTH_FINGER_ANGLE + (1 - x) * datePitch, CAL_AXIS.date),
  ]),
}));
/** 요일 스타가 일요일에서 월요일로 넘어가는 동안 주차 스타가 넘어가는 표. week는 떠나는 주, lever는 날짜 고리를 읽은 가림 레버의 각이다. */
export const weekTable = (week: number, lever: number): readonly number[] => once(`week${week}/${lever}`, () => {
  const jumper = CAL_JUMPER.week;
  const azimuth = direction(CAL_AXIS.week, CAL_AXIS.day);
  return pushStar({
    jumper, spin: CAL_SPIN.week,
    clear: (x, angle) => {
      const day = (1 - x) * dayPitch;
      const hub = WEEK_PAWL_ANGLE + day;
      return clearOfTeeth(CAL_STAR.week, CAL_AXIS.week, azimuth, angle, [placed(weekFingerLoop(), WEEK_FINGER_ANGLE + day, CAL_AXIS.day)])
        && convexGap(weekToothAt(angle - jumper.seat + (week - 1) * weekPitch), weekBeakAt(hub, weekPawlFold(hub, lever))) > 0;
    },
  });
});

// ────────────────────────────────────────────────────────────────────────────
// 4. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const CAL_IDS = {
  transfer: 'calTransferWheel',
  twentyFourHour: 'calTwentyFourHourWheel',
  midnightCam: 'calMidnightCam',
  midnightLever: 'calMidnightLever',
  dateFinger: 'calDateFinger',
  monthEndPawl: 'calMonthEndPawl',
  monthEndBeak: 'calMonthEndBeak',
  monthEndShield: 'calMonthEndShield',
  monthEndTooth: 'calMonthEndTooth',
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
  februaryCam: 'calFebruaryCam',
  bascule: 'calGrandeBascule',
  weekFinger: 'calWeekAdvanceFinger',
  weekPawl: 'calWeekPawl',
  weekBeak: 'calWeekBeak',
  weekLever: 'calWeekLever',
  weekStar: 'calWeekStar',
  weekJumper: 'calWeekJumper',
} as const;

/** 퍼페추얼 캘린더의 하루 휠. */
export const CAL_DAY_CLOCK: DayWheelClock = { id: CAL_IDS.twentyFourHour, zero: TWENTY_FOUR_PHASE };

export interface PerpetualCalendarHandle {
  group: THREE.Group;
  parts: PartEntry[];
  /** 그래프 노드 id → 그 각으로 도는 오브젝트. */
  objects: Readonly<Record<string, THREE.Object3D>>;
  /** 레버를 미는 판스프링. */
  springs: Readonly<Record<CalStar | 'dateLever' | 'midnight' | 'bascule' | 'weekLever', THREE.Mesh>>;
  hardware: HardwareSpec[];
  /** 열두 달 캠과 함께 도는 위성 캠의 축. */
  satellitePost: { parent: THREE.Object3D; specs: HardwareSpec[] };
}

/** 캘린더 축 아버의 양 끝 보석 중심 z. 배럴 브릿지 윗면과 앞 플레이트 안쪽 면 사이를 한 축으로 잇는다. */
const CAL_ARBOR_BOTTOM_Z = jewelSeatZ(BARREL_BRIDGE_FACE_Z, 1, 1.0);
const CAL_ARBOR_TOP_Z = jewelSeatZ(FRONT_PLATE_INNER_Z, -1, 1.0);
/** 월 아버의 위 보석은 태양 휠의 플랜지가 판에 붙을 수 있게 판 속에 묻는다. */
const MONTH_ARBOR_TOP_Z = FRONT_PLATE_INNER_Z + 0.25;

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

/** 자정 캠의 관: 히브리 날짜 축을 감싸고 돌며, 바깥을 24시간 휠이 헛돈다. 아래 끝은 축의 보석 위에 얹힌다. */
const CAM_SLEEVE = { inner: arborBore({ r: DISPLAY_JEWEL_RADIUS }) - ARBOR_FIT_CLEARANCE + SLEEVE_GAP, outer: 0.76, bottom: 9.72 } as const;
/** 층 사이의 틈(mm)만큼 판을 겹쳐 한 몸으로 잇는 폭. */
const LAP = 0.03;
const HALF = CAL_THICKNESS / 2;
const SATELLITE_BORE = SATELLITE.post + SLEEVE_GAP;
/** 태양 휠의 플랜지: 반지름과 아래 면의 z, 판에 박는 핀 둘의 자리(mm). */
const SUN_FLANGE = { radius: 2.1, bottom: 12.96, pinAt: 1.6 } as const;
/** 자정 스프링이 놓이는 z(mm). 레버보다 한 층 위라 롤러 위를 지나간다. */
const MIDNIGHT_SPRING_Z = 11.19;
const JUMPER_LAYER = { date: 'u1', day: 'u1', month: 'u2', week: 'l4' } as const satisfies Record<CalStar, keyof typeof CAL_LAYER>;

/** 날과 부리와 핀이 한 몸인 탄성 폴의 끝(날의 둥근 뿌리가 원점). 뿌리는 허브의 집게에 눌려 끼워진다. */
function springPawl(spec: typeof PAWL | typeof WEEK_PAWL, beak: readonly Pt[], pinTop: number): THREE.BufferGeometry {
  const local = ([x, y]: Pt): Pt => [x - spec.root[0], y - spec.root[1]];
  const heel = local(spec.heel);
  const pin = local(spec.pin);
  const thickness = CAL_THICKNESS - 0.06;
  const geometry = mergeSolids([
    createFlatPartGeometry(
      unionShape([beak.map(local), discLoop(pin, spec.pinRadius + 0.12), discLoop([0, 0], PAWL_ROOT.radius), capsuleLoop([0, 0], heel, spec.width)]),
      thickness, { chamfer: 0.01 },
    ),
    slabGeometry(loopShape(discLoop(pin, spec.pinRadius)), 0, pinTop, { chamfer: 0.02 }),
  ]);
  geometry.userData.blade = { length: distance([0, 0], heel), width: spec.width, thickness };
  return geometry;
}

/** 퍼페추얼 캘린더 기구 부품을 만들어 배치한다. 그래프 배선은 registerPerpetualCalendar가 맡는다. */
export function buildPerpetualCalendar(mats: WatchMaterials): PerpetualCalendarHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const objects: Record<string, THREE.Object3D> = {};
  const A = CAL_AXIS;
  const L = CAL_LAYER;
  // 아버에 끼우는 휠·스타·캠·핑거의 보어(아래 arborJewels와 같은 축 길이). 요일·월 스타 축은 표시 휠 아버
  // (assembly.ts)와 하나로 합쳐지므로 그 굵기를 따른다. 날짜 스타와 월 핑거는 아버 대신 앞 플레이트의 센터 튜브에 끼워 돈다.
  const shaftBore = arborBore({ span: CAL_ARBOR_TOP_Z - CAL_ARBOR_BOTTOM_Z });
  const tubeBore = CENTER_TUBE.outer + ARBOR_FIT_CLEARANCE;
  const displayBore = arborBore({ r: DISPLAY_JEWEL_RADIUS });

  const add = (
    id: string, object: THREE.Object3D, [x, y]: Pt, z: number, nameKo: string, description: string, ex: [number, number, number], parent: THREE.Object3D = group,
  ): void => {
    object.position.set(x, y, z);
    parent.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'B' });
  };
  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => new THREE.Mesh(geometry, mat);
  const plate = (loops: readonly Loop[], bore: number): THREE.BufferGeometry => createFlatPartGeometry(unionShape(loops), CAL_THICKNESS, { bore });
  const grouped = (...children: THREE.Object3D[]): THREE.Group => new THREE.Group().add(...children);
  const at = (object: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D => { object.position.set(x, y, z); return object; };
  const roller = (radius: number, arm: number): THREE.Object3D => (
    at(mesh(new THREE.CylinderGeometry(radius, radius, CAL_THICKNESS, 16).rotateX(Math.PI / 2), mats.ruby), arm, 0, 0)
  );
  const star = (key: CalStar, bore: number): THREE.BufferGeometry => {
    const { teeth, tip, root } = CAL_STAR[key];
    return starWheelGeometry(teeth, tip, root, CAL_THICKNESS, bore).rotateZ(CAL_JUMPER[key].seat);
  };

  // ── 아워 휠 → 24시간 휠(합계 2:1 감속) ──────────────────────────────────
  const transferUpper = mesh(createGearGeometry({
    module: CAL_MODULE, teeth: CAL_TEETH.transferUpper, thickness: 0.55, boreRadius: shaftBore, spokes: 0,
  }), mats.wheel);
  // 위 휠은 아워 휠에, 아래 피니언은 24시간 휠에 동시에 물린다. 두 물림의 치아 위상 차이만큼 위 휠을 돌려 아버에 끼운다.
  transferUpper.rotation.z = TRANSFER_UPPER_MOUNT;
  const transferLower = mesh(createGearGeometry({
    module: CAL_LOWER_MODULE, teeth: CAL_TEETH.transferLower, thickness: CAL_THICKNESS, boreRadius: shaftBore, spokes: 0,
  }), mats.pinion);
  objects[CAL_IDS.transfer] = grouped(at(transferUpper, 0, 0, CAL_TRANSFER_UPPER_Z - L.l4), transferLower);
  add('calendarTransferWheel', objects[CAL_IDS.transfer], A.transfer, L.l4, '캘린더 전달 휠',
    '모션 웍스 아워 휠에서 힘을 받아 캘린더 층으로 내려보내는 층간 전달 휠이다. 위 20날·아래 10날로 24시간 휠을 정확히 2배 감속한다.',
    [10, 4, 12]);
  objects[CAL_IDS.twentyFourHour] = mesh(mergeSolids([
    createGearGeometry({
      module: CAL_LOWER_MODULE, teeth: CAL_TEETH.twentyFourHour, thickness: CAL_THICKNESS, boreRadius: CAM_SLEEVE.outer + SLEEVE_GAP,
      spokes: 0, tipRound: WHEEL_TIP_ROUND,
    }),
    slabGeometry(loopShape(discLoop([DAY_PIN.at, 0], DAY_PIN.radius)), 0, L.l5 + HALF - L.l4, { chamfer: 0.02 }),
  ]), mats.wheel);
  add('twentyFourHourWheel', objects[CAL_IDS.twentyFourHour], A.midnight, L.l4, '24시간 휠',
    '하루에 정확히 한 바퀴 도는 휠이다. 위로 선 핀이 자정 캠을 밀어 하루 내내 스프링을 당겨 두고, 자정에 캠이 튕겨 나가면 핀이 빈 홈을 따라가 이튿날 새벽에 다시 만난다.',
    [6, 6, 14]);

  // ── 자정 캠과 레버: 하루 동안 모은 힘을 자정에 한꺼번에 내준다 ─────────────
  const outline = flickOutline();
  const camShape = loopShape(Array.from({ length: 480 }, (_, i): Pt => polar(outline((i * TWO_PI) / 480), (i * TWO_PI) / 480)));
  camShape.holes.push(slotPath(DAY_PIN.at, DAY_PIN.slot, FLICK));
  const wheelBore = (CAM_SLEEVE.inner + CAM_SLEEVE.outer) / 2;
  objects[CAL_IDS.midnightCam] = mesh(mergeSolids([
    tube(CAM_SLEEVE.inner, CAM_SLEEVE.outer, CAM_SLEEVE.bottom - L.l5, HALF + 0.01),
    createFlatPartGeometry(camShape, CAL_THICKNESS, { bore: wheelBore }),
    createGearGeometry({
      module: FINGER_MODULE, teeth: CAL_TEETH.finger, thickness: CAL_THICKNESS, boreRadius: wheelBore, spokes: 4, boss: false,
    }).clone().translate(0, 0, L.l1 - L.l5),
  ]), mats.polishedSteel);
  add('midnightCam', objects[CAL_IDS.midnightCam], A.midnight, L.l5, '자정 캠',
    '24시간 휠이 하루에 한 바퀴 밀어 돌리는 캠이다. 낮 동안 롤러를 1.8mm 밀어 올려 스프링에 힘을 모으고, 자정에 롤러가 꼭대기를 넘으면 100°를 단숨에 튕겨 나가 같은 관의 휠로 핑거 축을 돌린다.',
    [12, 8, 15]);
  objects[CAL_IDS.midnightLever] = grouped(
    mesh(mergeSolids([
      plate([discLoop([0, 0], 0.75), capsuleLoop([0, 0], [FLICK_LEVER.arm, 0], FLICK_LEVER.width)], PIVOT_HOLE_RADIUS),
      slabGeometry(loopShape(discLoop([FLICK_LEVER.post, 0], FLICK_LEVER.postRadius)), 0, MIDNIGHT_SPRING_Z + FLICK_SPRING_THICKNESS / 2 - L.l5, { chamfer: 0.02 }),
    ]), mats.leverSteel),
    roller(FLICK_GEOMETRY.rollerRadius, FLICK_LEVER.arm),
  );
  add('midnightLever', objects[CAL_IDS.midnightLever], FLICK_LEVER.pivot, L.l5, '자정 레버',
    '루비 롤러로 자정 캠을 누르는 레버다. 하루 동안 18° 들렸다가 자정에 떨어지며 캠을 떠민다.', [18, 8, 15]);

  // ── 핑거 축: 날짜·요일 핑거와 월말 폴 ───────────────────────────────────
  const fingerWheel = mesh(createGearGeometry({
    module: FINGER_MODULE, teeth: CAL_TEETH.finger, thickness: CAL_THICKNESS, boreRadius: shaftBore, spokes: 4, boss: false,
  }), mats.wheel);
  fingerWheel.rotation.z = -FINGER_WHEEL_MOUNT;
  objects[CAL_IDS.dateFinger] = grouped(
    mesh(plate([discLoop([0, 0], 1.2), dateFingerLoop()], shaftBore), mats.leverSteel), at(fingerWheel, 0, 0, L.l1 - L.u1),
  );
  add('dateFinger', objects[CAL_IDS.dateFinger], A.finger, L.u1, '날짜 핑거',
    '자정 캠과 1:1로 물린 축에 박힌 이송 핑거다. 자정에 100°를 돌며 요일 스타를 먼저, 날짜 스타를 나중에 한 칸씩 민다.',
    [7, 7, 16]);
  const beak = mesh(springPawl(PAWL, pawlBeakLoop(), L.u4 + HALF - L.u3), mats.springSteel);
  objects[CAL_IDS.monthEndBeak] = beak;
  objects[CAL_IDS.monthEndPawl] = grouped(mesh(plate(pawlHubLoops(), shaftBore), mats.leverSteel), at(beak, ...PAWL.root, 0));
  add('monthEndPawl', objects[CAL_IDS.monthEndPawl], A.finger, L.u3, '월말 폴',
    '날짜 핑거와 같은 축에서 45° 앞서 도는 탄성 폴이다. 가림판의 벽이 핀을 누르고 있으면 접힌 채 지나가고, 달의 마지막 날에는 벽을 벗어나 펴지면서 남은 날수만큼 날짜 스타를 민다.',
    [9, 9, 20]);
  objects[CAL_IDS.monthEndShield] = mesh(mergeSolids([
    slabGeometry(unionShape(shieldLoops()), -HALF, HALF, { bore: shaftBore }),
    slabGeometry(loopShape(shieldRailLoop()), L.u4 - HALF - L.u5, -HALF - 0.04),
    ...shieldPostLoops().map((post) => slabGeometry(loopShape(post), -HALF - 0.04 - LAP, -HALF + LAP)),
    slabGeometry(loopShape(discLoop([0, 0], 0.9)), L.u4 - HALF - L.u5, -HALF + LAP, { bore: shaftBore }),
  ]), mats.steelWheel);
  add('monthEndShield', objects[CAL_IDS.monthEndShield], A.finger, L.u5, '월말 가림판',
    '핑거 축 둘레를 도는 판으로, 월말 폴의 핀을 누르는 둥근 벽을 달고 있다. 그랑 르비에가 달의 길이만큼 돌려 두어, 벽의 끝이 폴을 놓아주는 자리가 28일부터 31일까지 바뀐다.',
    [10, 10, 24]);

  // ── 센터 튜브 위의 날짜 부품들 ──────────────────────────────────────────
  objects[CAL_IDS.dateStar] = mesh(star('date', tubeBore), mats.steelWheel);
  add('dateStar', objects[CAL_IDS.dateStar], A.date, L.u1, '31치 날짜 스타',
    '날짜 스네일을 데리고 도는 31날 스타 휠이다. 센터 아버를 감싼 센터 튜브에 끼워져 센터 아버와 따로 돈다. 자정마다 핑거가 한 칸을 밀고, 월말에는 폴이 남은 날들을 먼저 밀어 넘긴다.',
    [0, 0, 30]);
  objects[CAL_IDS.monthEndTooth] = mesh(
    plate([rimLoop(MONTH_END_TOOTH.base + 0.05), monthEndToothLoop()], tubeBore).rotateZ(TOOTH_ANGLE), mats.steelWheel,
  );
  add('monthEndTooth', objects[CAL_IDS.monthEndTooth], A.date, L.u3, '월말 이',
    '날짜 스타와 함께 도는 원판에 이가 하나만 달려 있다. 28일부터 월말 폴이 닿는 자리로 들어와, 폴이 펴지면 1일 앞까지 밀려간다.',
    [0, 0, 22]);
  const snailZ = (DATE_SNAIL.top + DATE_SNAIL.bottom) / 2;
  objects[CAL_IDS.dateSnail] = mesh(mergeSolids([
    camGeometry(followerEnvelopeProfile(dateSnailProfile, DATE_LEVER_GEOMETRY), DATE_SNAIL.top - DATE_SNAIL.bottom, DATE_SNAIL.bore, 720),
    camGeometry(followerEnvelopeProfile(dateRingProfile, WEEK_LEVER_GEOMETRY), CAL_THICKNESS, DATE_RING.bore, 480).translate(0, 0, L.l6 - snailZ),
    // 날짜 레버의 롤러가 고리 위로 들어오므로 고리는 안쪽의 좁은 목으로만 스네일에 붙는다.
    tube(DATE_RING.bore, DATE_RING.neck, L.l6 - snailZ, DATE_SNAIL.bottom + LAP - snailZ),
  ]), mats.polishedSteel);
  add('dateSnail', objects[CAL_IDS.dateSnail], A.date, snailZ, '날짜 스네일 캠',
    '날짜 스타 밑면에 붙어 함께 도는 31칸 달팽이 캠이다. 하루에 한 칸씩 높아지다가 31일에서 1일로 단번에 떨어져, 월말에 역행 날짜 바늘을 되돌린다. 밑면의 고리는 5~27일에만 높아 주차 가림 레버를 밀어 둔다.',
    [0, 0, 28]);
  const dateLeverBody = mesh(dateLeverGeometry(), mats.leverSteel);
  dateLeverBody.rotation.z = -Math.PI / 2;
  objects[CAL_IDS.dateLever] = grouped(dateLeverBody, roller(DATE_LEVER_GEOMETRY.rollerRadius, DATE_LEVER_GEOMETRY.armLength));
  add('dateLever', objects[CAL_IDS.dateLever], [CAL_POS.dateLever.x, CAL_POS.dateLever.y], DATE_SNAIL_Z, '날짜 레버',
    '루비 롤러로 날짜 스네일의 높이를 읽는 레버다. 하루에 1.2°씩 밀려 올라가고, 기어 열이 5배로 키워 뒷면 역행 날짜 바늘을 하루 6°씩 보낸다.',
    [-6, -8, 27]);

  // ── 요일 스타 ───────────────────────────────────────────────────────────
  objects[CAL_IDS.dayStar] = mesh(star('day', displayBore), mats.steelWheel);
  add('dayStar', objects[CAL_IDS.dayStar], A.day, L.u1, '7치 요일 스타',
    '요일 휠과 동축인 7날 스타다. 날짜 핑거가 같은 자정에 날짜보다 먼저 밀어 요일을 한 칸 넘긴다.', [-4, 14, 30]);

  // ── 월 스타와 두 캠 ─────────────────────────────────────────────────────
  objects[CAL_IDS.monthFinger] = mesh(plate([discLoop([0, 0], 2.2), monthFingerLoop()], tubeBore).rotateZ(MONTH_FINGER_ANGLE), mats.leverSteel);
  add('monthTransferFinger', objects[CAL_IDS.monthFinger], A.date, L.u2, '월 이송 핑거',
    '날짜 스타와 함께 센터 튜브를 도는 긴 핑거다. 날짜가 31칸을 한 바퀴 돌아 1일로 넘어갈 때 월 스타를 한 칸 민다.',
    [0, 0, 24]);
  objects[CAL_IDS.monthStar] = mesh(star('month', displayBore), mats.steelWheel);
  add('monthStar', objects[CAL_IDS.monthStar], A.month, L.u2, '12스텝 월 휠',
    '월 표시 휠과 동축인 12날 스타다. 1년에 한 바퀴 돌며 열두 달 캠을 데리고 다닌다.',
    [-18, 8, 28]);
  objects[CAL_IDS.monthSnail] = mesh(mergeSolids([
    createFlatPartGeometry(loopShape(monthCamLoop()), CAL_THICKNESS, { bore: displayBore }),
    slabGeometry(loopShape(discLoop([0, 0], 1.1)), L.u4 - L.u5, 0, { bore: displayBore }),
    slabGeometry(loopShape(rimLoop(SATELLITE.orbit + 0.5)), L.u4 - HALF - L.u5, L.u4 + HALF - L.u5, { bore: displayBore }),
  ]), mats.polishedSteel);
  add('monthSnail', objects[CAL_IDS.monthSnail], A.month, L.u5, '12개월 스네일 캠',
    '월 휠과 동축인 계단형 캠이다. 달이 길수록 높고, 2월 칸은 둥글게 파여 그 자리에 앉은 2월 위성 캠이 높이를 대신 정한다. 그랑 르비에가 이 높이를 읽어 월말 이송량을 정한다.',
    [-20, 6, 26]);
  objects[CAL_IDS.februaryCam] = mesh(mergeSolids([
    camGeometry(satelliteProfile, CAL_THICKNESS, SATELLITE_BORE, 240),
    tube(SATELLITE_BORE, 0.7, 0, L.u6 - L.u5),
    createGearGeometry({
      module: SATELLITE.module, teeth: SATELLITE.teeth, thickness: CAL_THICKNESS, boreRadius: SATELLITE_BORE, spokes: 0, boss: false,
    }).clone().rotateZ(meshedAngle(0, SATELLITE.sun, SATELLITE.teeth, SATELLITE_AZIMUTH) - satelliteAngleAt(0)).translate(0, 0, L.u6 - L.u5),
  ]), mats.steelWheel);
  add('februaryCam', objects[CAL_IDS.februaryCam], polar(SATELLITE.orbit, SATELLITE_AZIMUTH), 0, '2월 위성 캠',
    '열두 달 캠의 2월 칸에 앉아 고정된 태양 휠 둘레를 구르는 작은 캠이다. 한 해에 3/4바퀴씩 돌아 네 면을 번갈아 내놓고, 하나만 높은 면이 바깥을 보는 해의 2월이 29일이 된다. 실물과 같은 순수 4년 주기라 2100년처럼 4의 배수이면서 평년인 해는 틀린다(2100-02-29를 표시한다).',
    [0, 0, 6], objects[CAL_IDS.monthSnail]);
  const sunPins = [0, Math.PI].map((a) => polar(SUN_FLANGE.pinAt, a));
  const flange = loopShape(rimLoop(SUN_FLANGE.radius));
  flange.holes.push(...sunPins.map((p) => loopPath(discLoop(p, SPRING_PIN_HOLE))));
  const sunBore = displayBore + SLEEVE_GAP;
  add('februarySunWheel', mesh(mergeSolids([
    createGearGeometry({
      module: SATELLITE.module, teeth: SATELLITE.sun, thickness: CAL_THICKNESS, boreRadius: sunBore, spokes: 0, boss: false,
    }),
    tube(sunBore, 0.9, 0, SUN_FLANGE.bottom + LAP - L.u6),
    slabGeometry(flange, SUN_FLANGE.bottom - L.u6, FRONT_PLATE_INNER_Z - 0.005 - L.u6, { bore: sunBore }),
  ]), mats.pinion), A.month, L.u6, '2월 태양 휠',
  '앞 플레이트에 핀 둘로 고정한 15날 휠이다. 월 휠이 도는 동안 2월 위성 캠의 20날 휠이 이 둘레를 굴러, 한 해에 3/4바퀴를 더 돈다.',
  [-20, 6, 30]);
  objects[CAL_IDS.bascule] = grouped(
    mesh(plate(basculeLoops(), PIVOT_HOLE_RADIUS), mats.leverSteel), roller(BASCULE_GEOMETRY.rollerRadius, BASCULE_GEOMETRY.armLength),
  );
  add('grandeBascule', objects[CAL_IDS.bascule], BASCULE_PIVOT, L.u5, '그랑 르비에',
    '루비 롤러로 열두 달 캠의 높이를 읽는 큰 레버다. 반대쪽 끝이 월말 가림판의 홈에 들어 있어, 달의 길이에 따라 가림판을 돌려 둔다. 2월 28일 다음날 3월 1일이 나오는 것이 이 레버의 일이다.',
    [-10, 12, 26]);

  // ── ISO 주차 ────────────────────────────────────────────────────────────
  objects[CAL_IDS.weekFinger] = mesh(plate([discLoop([0, 0], 1.2), weekFingerLoop()], displayBore).rotateZ(WEEK_FINGER_ANGLE), mats.leverSteel);
  add('weekAdvanceFinger', objects[CAL_IDS.weekFinger], A.day, L.l4, '주차 이송 핑거',
    '요일 스타 아버에 붙어 월요일이 되는 자정마다 주차 휠을 한 칸 미는 핑거다.', [-2, 12, 22]);
  const weekBeak = mesh(springPawl(WEEK_PAWL, weekBeakLoop(), L.l6 + HALF - L.l5), mats.springSteel);
  objects[CAL_IDS.weekBeak] = weekBeak;
  objects[CAL_IDS.weekPawl] = grouped(mesh(plate(weekPawlLoops(), displayBore), mats.leverSteel), at(weekBeak, ...WEEK_PAWL.root, 0));
  add('weekPawl', objects[CAL_IDS.weekPawl], A.day, L.l5, '주차 폴',
    '주차 이송 핑거를 10° 뒤에서 따라 도는 탄성 폴이다. 52주로 끝나는 해에 핑거가 53주로 넘긴 휠을 한 칸 더 밀어 1주로 보낸다. 12월 28일보다 이른 월요일에는 가림 레버가 접어 두어 53주가 그대로 남는다.',
    [-1, 13, 23]);
  objects[CAL_IDS.weekStar] = mesh(mergeSolids([
    star('week', shaftBore),
    slabGeometry(loopShape(discLoop([0, 0], 1.2)), 0, L.l5 - L.l4, { bore: shaftBore }),
    plate([rimLoop(WEEK_TOOTH.base + 0.05), weekToothLoop()], shaftBore).rotateZ(WEEK_TOOTH_ANGLE).translate(0, 0, L.l5 - L.l4),
  ]), mats.steelWheel);
  add('weekStar', objects[CAL_IDS.weekStar], A.week, L.l4, '53치 ISO 주차 휠',
    'ISO 8601 주 번호를 표시하는 53날 휠이다. 위에 겹친 원판의 이 하나가 53주 자리에서 주차 폴과 만나, 52주로 끝나는 해에는 한 칸을 더 넘어 W01로 간다.',
    [-12, 16, 22]);
  objects[CAL_IDS.weekLever] = mesh(mergeSolids([
    plate(weekLeverLoops(), STUD_BORE), tube(STUD_BORE, SLEEVE_RADIUS, BARREL_BRIDGE_FACE_Z + 0.01 - L.l6, 0),
  ]), mats.leverSteel);
  add('weekLever', objects[CAL_IDS.weekLever], WEEK_LEVER_PIVOT, L.l6, '주차 가림 레버',
    '날짜 스네일 밑의 고리를 코로 읽는 레버다. 고리가 높은 5~27일에는 둥근 벽을 요일 축으로 다가붙여 지나가는 주차 폴을 접고, 월말과 월초에는 물러나 폴을 놓아준다.',
    [2, 8, 21]);

  // ── 점퍼와 스프링 ───────────────────────────────────────────────────────
  const blade = (id: string, spec: SideSpring, z: number, nameKo: string, description: string, ex: [number, number, number], thickness: number = CAL_THICKNESS): THREE.Mesh => {
    const spring = sideBlade(spec, mats.springSteel, thickness);
    spring.userData.leverGain = spec.gain;
    add(id, spring, spec.root, z, nameKo, description, ex);
    return spring;
  };
  const jumper = (key: CalStar, nameKo: string, starKo: string, description: string, ex: [number, number, number]): THREE.Mesh => {
    const z = L[JUMPER_LAYER[key]];
    const lever = mesh(plate(jumperLoops(CAL_JUMPER[key]), PIVOT_HOLE_RADIUS), mats.leverSteel);
    objects[CAL_IDS[`${key}Jumper`]] = lever;
    add(`${key}Jumper`, lever, CAL_JUMPER[key].pivot, z, `${nameKo} 점퍼`, description, ex);
    return blade(`${key}JumperSpring`, jumperSpring(CAL_JUMPER[key], ...JUMPER_SPRING[key]), z, `${nameKo} 점퍼 스프링`,
      `${nameKo} 점퍼를 ${starKo}의 톱니 골로 눌러 붙이는 판스프링이다.`, [ex[0] - 2, ex[1] - 2, ex[2]]);
  };
  const low = followerAngle(() => FLICK_CAM.low, FLICK_GEOMETRY, 0);
  const high = followerAngle(() => FLICK_CAM.high, FLICK_GEOMETRY, 0);
  const dateLeverSpring = mesh(bladeGeometry(DATE_SPRING.length, BLADE_WIDTH, CAL_THICKNESS), mats.springSteel);
  dateLeverSpring.rotation.z = DATE_SPRING.angle;
  dateLeverSpring.userData.leverGain = DATE_SPRING.gain;
  add('dateLeverSpring', dateLeverSpring, [DATE_SPRING.x, DATE_SPRING.y], DATE_SNAIL_Z, '날짜 레버 리턴 스프링',
    '날짜 레버의 꼬리를 밀어 롤러를 스네일에 붙이는 판스프링이다. 31일 칸에서 레버가 떨어지는 순간 바늘을 1일로 되돌리는 힘을 낸다.',
    [-4, -14, 27]);
  const springs = {
    date: jumper('date', '날짜', '날짜 스타',
      '날짜 스타의 톱니 골에 눌려 있는 점퍼다. 핑거가 이끝을 넘기면 나머지 반 칸을 끌어당겨 날짜가 어중간하게 서지 않게 한다.', [0, -6, 26]),
    day: jumper('day', '요일', '요일 스타', '요일 스타를 톱니 골에 고정하는 점퍼다.', [0, 8, 26]),
    month: jumper('month', '월', '월 휠', '월 휠을 톱니 골에 고정하는 점퍼다.', [-18, -2, 24]),
    week: jumper('week', '주차', '주차 휠', '주차 휠을 톱니 골에 고정하는 점퍼다.', [-4, 14, 22]),
    dateLever: dateLeverSpring,
    midnight: blade('midnightSpring', flickSpring(low, high), MIDNIGHT_SPRING_Z, '자정 스프링',
      '자정 레버를 캠으로 누르는 판스프링이다. 태엽이 하루 동안 조금씩 당겨 두고, 자정에 0.3초 만에 되돌아오며 날짜·요일·월·주차를 넘길 힘을 한 번에 낸다.',
      [16, 0, 15], FLICK_SPRING_THICKNESS),
    bascule: blade('basculeSpring', basculeSpring(), L.u5, '그랑 르비에 스프링',
      '그랑 르비에의 팔을 떠받쳐 롤러를 열두 달 캠에 붙이는 판스프링이다.', [2, 4, 26]),
    weekLever: blade('weekLeverSpring', weekLeverSpring(), L.l6, '주차 가림 레버 스프링',
      '주차 가림 레버의 꼬리를 들어 코를 날짜 고리에 붙이는 판스프링이다.', [6, 4, 21]),
  };

  const hardware: HardwareSpec[] = [
    // 회전 아버 넷(요일·월·주차 스타와 핑거 축): 배럴 브릿지 윗면 보석에서 앞 플레이트 보석까지. 날짜 스타는 센터 튜브에 끼워져
    // 아버가 없고, 자정 캠은 히브리 날짜 축을 감싸고 돈다.
    ...arborJewels(
      { dayStar: CAL_POS.dayStar, weekStar: CAL_POS.weekStar, dateFinger: CAL_POS.dateFinger }, CAL_ARBOR_TOP_Z, CAL_ARBOR_BOTTOM_Z,
    ).map((s) => ({ ...s, top: { mount: 'frontPlate' }, bottom: { mount: 'barrelBridge' } })),
    ...arborJewels({ monthStar: CAL_POS.monthStar }, MONTH_ARBOR_TOP_Z, CAL_ARBOR_BOTTOM_Z)
      .map((s) => ({ ...s, top: { mount: 'frontPlate', chaton: false }, bottom: { mount: 'barrelBridge' } })),
    // 전달 아버는 앞 플레이트를 지나 올라가 히브리 전달 피니언 아버(hebrewCalendar)와 하나로 합쳐진다.
    ...arborJewels({ calendarTransferWheel: CAL_POS.transfer }, FRONT_PLATE_OUTER_Z + 0.4, CAL_ARBOR_BOTTOM_Z)
      .map((s) => ({ ...s, bottom: { mount: 'barrelBridge' } })),
    // 레버와 점퍼는 가까운 판에 선(또는 매달린) 스터드에 건다. 스프링 고정단의 핀도 같은 판에 박는다.
    ...studScrews(parts, ['grandeBascule', 'dateJumper', 'dayJumper'], HALF, FRONT_PLATE_INNER_Z),
    ...studScrews(parts, ['midnightLever', 'weekJumper'], HALF, BARREL_BRIDGE_FACE_Z),
    ...studScrews(parts, ['monthJumper'], HALF, BRIDGE_FACES.sonnerieTopBridge[1]),
    ...springPins(parts, ['dateLeverSpring', 'dateJumperSpring', 'dayJumperSpring', 'basculeSpring'], HALF, FRONT_PLATE_INNER_Z),
    ...springPins(parts, ['weekJumperSpring', 'weekLeverSpring'], HALF, BARREL_BRIDGE_FACE_Z),
    ...springPins(parts, ['midnightSpring'], FLICK_SPRING_THICKNESS / 2, BARREL_BRIDGE_FACE_Z),
    ...springPins(parts, ['monthJumperSpring'], HALF, BRIDGE_FACES.sonnerieTopBridge[1]),
    // 날짜 레버는 앞 플레이트에 매달린 스터드를 돈다. 같은 스터드 위쪽에는 바늘로 가는 첫 휠(핸드 웍스)이 슬리브로 이어져 돈다.
    ...studAxles({ dateLever: CAL_POS.dateLever }, FRONT_PLATE_INNER_Z, DATE_SNAIL_Z - HALF - 0.01, DIAL_STUD_RADIUS),
    // 주차 가림 레버는 배럴 브릿지에 선 스터드를 슬리브로 감싸고 돈다. 바로 위의 날짜 스네일이 덮어 빠지지 않는다.
    ...studAxles({ weekLever: vec(WEEK_LEVER_PIVOT) }, BARREL_BRIDGE_FACE_Z, L.l6 + HALF, DIAL_STUD_RADIUS, false),
    // 자정 캠의 관과 가림판이 축을 따라 올라가지 않게 와셔로 막는다.
    ...stopWashers({ midnightCam: CAL_POS.twentyFourHour }, L.l5 + HALF + 0.02, CAM_SLEEVE.inner - SLEEVE_GAP),
    ...stopWashers({ monthEndShield: CAL_POS.dateFinger }, L.u5 + HALF + 0.01, shaftBore - ARBOR_FIT_CLEARANCE),
    ...sunPins.map(([x, y]): HardwareSpec => ({
      kind: 'steadyPin', owner: 'februarySunWheel', x: A.month[0] + x, y: A.month[1] + y, z: FRONT_PLATE_INNER_Z - 0.005,
      r: SPRING_PIN_RADIUS, length: FRONT_PLATE_INNER_Z - SUN_FLANGE.bottom - 0.01, back: true,
    })),
  ];
  const [postX, postY] = polar(SATELLITE.orbit, SATELLITE_AZIMUTH);
  const postRoot = L.u4 + HALF - L.u5 + 0.005;
  return {
    group, parts, objects, springs, hardware,
    satellitePost: {
      parent: objects[CAL_IDS.monthSnail],
      specs: [{
        kind: 'stud', owner: 'februaryCam', x: postX, y: postY, z: postRoot, r: SATELLITE.post, height: L.u6 + HALF - L.u5 - postRoot, plain: true,
      }],
    },
  };
}

/** 큰 원판의 둘레. 이가 붙는 뿌리가 현 밖으로 드러나지 않게 촘촘히 나눈다. */
function rimLoop(radius: number): Pt[] {
  const n = detailSteps(120, 72);
  return Array.from({ length: n }, (_, i) => polar(radius, ((i + 0.37) / n) * TWO_PI));
}
/** 닫힌 다각형을 구멍 Path로 바꾼다. */
const loopPath = (loop: Loop): THREE.Path => new THREE.Path(loop.map(([x, y]) => new THREE.Vector2(x, y)));
/** 원점에서 반지름 r인 자리에 각 0부터 span까지 파인 폭 2 × half의 둥근 홈. */
function slotPath(r: number, half: number, span: number): THREE.Path {
  const arc = (radius: number, from: number, to: number, n: number, c: Pt = [0, 0]): Pt[] => (
    Array.from({ length: n + 1 }, (_, i) => polar(radius, from + ((to - from) * i) / n, c)));
  return loopPath([
    ...arc(r + half, 0, span, 24), ...arc(half, span, span + Math.PI, 8, polar(r, span)).slice(1, -1),
    ...arc(r - half, span, 0, 24), ...arc(half, -Math.PI, 0, 8, [r, 0]).slice(1, -1),
  ]);
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 기존 캘린더 표시 디스크. 스타 휠과 동축으로 묶어 스타 각도를 그대로 받는다. */
export interface CalendarDiscs {
  dayWheel: THREE.Object3D;
  monthWheel: THREE.Object3D;
}

/** 24시간 휠에 밀려 돌다가 자정에 튕겨 나가는 캠. 튕긴 뒤에는 휠의 핀이 따라올 때까지 서 있다. */
class MidnightCamNode implements MechanismNode {
  readonly id = CAL_IDS.midnightCam;
  readonly inputs = [CAL_IDS.twentyFourHour];

  constructor(readonly object: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number {
    const ms = dayWheelDriveMs(requireInput(ctx, CAL_IDS.twentyFourHour, this.id), CAL_DAY_CLOCK);
    const day = Math.floor(ms / MS_PER_DAY);
    const lead = (ctx.state[BEAT_LEAD_KEY] as number | undefined) ?? 0;
    return -TWO_PI * (day + camTurn(Math.min(1, (ms + lead) / MS_PER_DAY - day)));
  }
}

/**
 * 퍼페추얼 캘린더를 그래프에 배선한다.
 * 모션 웍스의 아워 휠이 층간 전달 휠을, 전달 휠이 24시간 휠(1일 1회전)을 돌린다. 24시간 휠이 하루 동안 당겨 둔 자정 캠이
 * 튕기며 핑거 축을 돌리고, 스타들은 핑거와 폴이 이를 미는 만큼 넘어간다.
 */
export function registerPerpetualCalendar(
  graph: MechanismGraph, handle: PerpetualCalendarHandle, discs: CalendarDiscs,
): void {
  const ids = CAL_IDS;
  const P = CAL_POS;
  const O = handle.objects;
  const coaxial = (id: string, driverId: string, object: THREE.Object3D, keying = 0): void => {
    graph.add(new GearNode({ id, driverId, driverTeeth: 1, teeth: 1, coaxial: true, keying, object }));
  };
  const follow = (id: string, inputs: string[], solve: (...inputs: number[]) => number): void => {
    graph.add(new SolvedLeverNode(id, inputs, O[id], solve));
  };
  const dayAt = (angle: number): number => Math.floor(dayWheelDriveMs(angle, CAL_DAY_CLOCK) / MS_PER_DAY);
  const starNode = (
    key: CalStar, driverId: string, phase: (driverAngle: number, day: number) => number, table: (day: number, advance: number) => readonly number[],
  ): void => {
    const id = ids[`${key}Star`];
    graph.add(new IndexStarNode({
      id, driverId, clockId: ids.twentyFourHour, dayAt, star: CAL_STAR[key], spin: CAL_SPIN[key], count: STAR_COUNT[key], phase, table, object: O[id],
    }));
    graph.add(new StarJumperNode(ids[`${key}Jumper`], id, CAL_JUMPER[key], O[ids[`${key}Jumper`]]));
    spring(`cal${key[0].toUpperCase()}${key.slice(1)}JumperSpring`, ids[`${key}Jumper`], 0, handle.springs[key]);
  };
  const spring = (id: string, leverId: string, leverRest: number, object: THREE.Mesh): void => {
    graph.add(new LeverSpringNode({ id, leverId, leverRest, object, gain: object.userData.leverGain }));
  };

  graph.add(new GearNode({
    id: ids.transfer, driverId: MOTION_WORKS_IDS.hourWheel, driverTeeth: MOTION_WORKS_TEETH.hourWheel, teeth: CAL_TEETH.transferUpper,
    theta: angleBetween(P.dateStar, P.transfer), keying: -TRANSFER_UPPER_MOUNT, object: O[ids.transfer],
  }));
  graph.add(new GearNode({
    id: ids.twentyFourHour, driverId: ids.transfer, driverTeeth: CAL_TEETH.transferLower, teeth: CAL_TEETH.twentyFourHour,
    theta: angleBetween(P.transfer, P.twentyFourHour), object: O[ids.twentyFourHour],
  }));

  // ── 자정 캠과 핑거 축 ───────────────────────────────────────────────────
  graph.add(new MidnightCamNode(O[ids.midnightCam]));
  graph.add(new CamFollowerNode({
    id: ids.midnightLever, driverId: ids.midnightCam, profile: flickProfile, geometry: FLICK_GEOMETRY, object: O[ids.midnightLever],
  }));
  spring('calMidnightSpring', ids.midnightLever, followerAngle(() => FLICK_CAM.low, FLICK_GEOMETRY, 0), handle.springs.midnight);
  graph.add(new GearNode({
    id: ids.dateFinger, driverId: ids.midnightCam, driverTeeth: CAL_TEETH.finger, teeth: CAL_TEETH.finger,
    theta: angleBetween(P.twentyFourHour, P.dateFinger), keying: FINGER_WHEEL_MOUNT, object: O[ids.dateFinger],
  }));

  // ── 날짜 스타와 함께 도는 부품들 ────────────────────────────────────────
  starNode('date', ids.dateFinger, flickPhase, (_, advance) => (advance === 1 ? dateTable(1, 31, 15) : dateTable(advance)));
  coaxial(ids.dateSnail, ids.dateStar, O[ids.dateSnail]);
  coaxial(ids.monthFinger, ids.dateStar, O[ids.monthFinger]);
  coaxial(ids.monthEndTooth, ids.dateStar, O[ids.monthEndTooth]);
  graph.add(new CamFollowerNode({
    id: ids.dateLever, driverId: ids.dateSnail, profile: dateSnailProfile, geometry: DATE_LEVER_GEOMETRY, object: O[ids.dateLever],
  }));
  spring('calDateLeverSpring', ids.dateLever, DATE_LEVER_FIRST + 15 * DATE_LEVER_STEP, handle.springs.dateLever);

  // ── 요일·월 스타 ────────────────────────────────────────────────────────
  starNode('day', ids.dateFinger, flickPhase, dayTable);
  coaxial(ids.dayWheel, ids.dayStar, discs.dayWheel);
  starNode('month', ids.monthFinger, (angle, day) => -angle / datePitch - (STAR_COUNT.date(day + 1) - 1), monthTable);
  coaxial(ids.monthWheel, ids.monthStar, discs.monthWheel);

  // ── 달의 길이: 두 캠 → 그랑 르비에 → 가림판 → 월말 폴 ────────────────────
  coaxial(ids.monthSnail, ids.monthStar, O[ids.monthSnail]);
  follow(ids.februaryCam, [ids.monthSnail], satelliteAngleAt);
  follow(ids.bascule, [ids.monthSnail], basculeAngleAt);
  const rest = basculeSpring();
  graph.add(new SolvedLeverNode('calBasculeSpring', [ids.bascule], handle.springs.bascule, (lever) => rest.angle + basculeSpringSwing(rest, lever)));
  follow(ids.monthEndShield, [ids.bascule], shieldFor);
  coaxial(ids.monthEndPawl, ids.dateFinger, O[ids.monthEndPawl], PAWL_LEAD);
  follow(ids.monthEndBeak, [ids.monthEndPawl, ids.monthEndShield], (pawl, shield) => pawlFold(pawlHub(pawl - PAWL_LEAD), railEndAt(shield)));

  // ── ISO 주차 ────────────────────────────────────────────────────────────
  graph.add(new CamFollowerNode({
    id: ids.weekLever, driverId: ids.dateSnail, profile: dateRingProfile, geometry: WEEK_LEVER_GEOMETRY, object: O[ids.weekLever],
  }));
  spring('calWeekLeverSpring', ids.weekLever, WEEK_LEVER_LOW, handle.springs.weekLever);
  coaxial(ids.weekFinger, ids.dayStar, O[ids.weekFinger]);
  coaxial(ids.weekPawl, ids.dayStar, O[ids.weekPawl], WEEK_PAWL_ANGLE);
  follow(ids.weekBeak, [ids.weekPawl, ids.weekLever], weekPawlFold);
  starNode('week', ids.weekFinger, (angle, day) => -angle / dayPitch - STAR_COUNT.day(day), (_, advance) => (
    advance === 1 ? weekTable(20, WEEK_LEVER_HIGH) : weekTable(52, WEEK_LEVER_LOW)));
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
// 6. 다이얼이 읽는 기구 출력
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
  /** 4년 주기 표시 칸 1~4. 2월 위성 캠의 각도. */
  leapCycleYear: 1 | 2 | 3 | 4;
  /** 위성 캠이 이 해의 2월에 29일 면을 내놓는지. */
  isLeapCamYear: boolean;
  /** ISO 주 번호. 주차 휠 각도. */
  isoWeek: number;
  /** 열두 달 캠과 위성 캠이 정한 이번 달 길이. */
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
  const step = (key: CalStar): number => readStarStep(-CAL_SPIN[key] * angle(CAL_IDS[`${key}Star`]), CAL_STAR[key].teeth);
  const dowStep = step('day');
  const monthStep = step('month');
  const cycleYear = cycleYearFromSatellite(angle(CAL_IDS.februaryCam), monthStep);
  return {
    day: step('date') + 1,
    dayOfWeek: dowStep + 1,
    dayOfWeekKo: DAY_OF_WEEK_KO[dowStep],
    dayOfWeekEn: DAY_OF_WEEK_EN[dowStep],
    month: monthStep + 1,
    leapCycleYear: (cycleYear + 1) as 1 | 2 | 3 | 4,
    isLeapCamYear: FEBRUARY_FACES[cycleYear] === 29,
    isoWeek: step('week') + 1,
    daysInMonth: monthLengthFromCams(monthStep, cycleYear),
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
