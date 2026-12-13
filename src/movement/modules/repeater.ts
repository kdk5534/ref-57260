// 미닛 리피터의 스네일·랙·개더링 팔레트 기구를 조립하고 타격 시퀀스에 동기화하는 모듈(그룹 G).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  MechanismGraph, GearNode, JumperNode, SnailRackNode, meshedAngle, smoothStep,
  requireInput, type EvalContext, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import {
  MOTION_WORKS_IDS, MOTION_WORKS_TEETH, HOUR_WHEEL_PHASE,
} from './motionWorks';
import { StrikingEngine, type StrikeEvent } from '../../core/striking';
import { arborJewels, pivotScrews, type HardwareSpec } from './hardware';

const TWO_PI = Math.PI * 2;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 스네일 제원 — 스텝 인덱스가 곧 타격 수다
// ────────────────────────────────────────────────────────────────────────────

/**
 * 랙 피벗에서 스네일 접촉점까지의 팔 길이(mm). 세 랙이 같은 값을 쓰므로
 * "계단 깊이 = 랙 각변위 × 팔 길이"가 모든 섹션에서 같은 식이 된다.
 */
export const RACK_ARM = 6.0;

/** 시각 스네일. 스텝 0 = 1시, 스텝 11 = 12시(가장 깊은 계단). */
export const HOUR_SNAIL = { steps: 12, baseRadius: 7.0, dropPerStep: 0.3 } as const;
/** 쿼터 스네일. 스텝 = 그 시각까지 지난 쿼터 수(0~3). */
export const QUARTER_SNAIL = { steps: 4, baseRadius: 5.4, dropPerStep: 0.6 } as const;
/**
 * 미닛 스네일. 쿼터 스네일과 동축(1시간 1회전)이라 15스텝짜리 로브가 4개다.
 * 스텝 = 쿼터 안에서 지난 분(0~14).
 */
export const MINUTE_SNAIL = {
  lobes: 4, stepsPerLobe: 15, baseRadius: 6.6, dropPerStep: 0.16,
} as const;

/** 랙 톱니 하나에 해당하는 각도(rad). 계단 하나가 정확히 톱니 하나다. */
export const RACK_TOOTH = {
  hour: HOUR_SNAIL.dropPerStep / RACK_ARM,
  quarter: QUARTER_SNAIL.dropPerStep / RACK_ARM,
  minute: MINUTE_SNAIL.dropPerStep / RACK_ARM,
} as const;

/** 랙 톱니 수. 각 섹션이 낼 수 있는 최대 타격 수와 같다. */
export const RACK_TEETH = { hour: 12, quarter: 3, minute: 14 } as const;

/** 랙 톱니가 새겨진 부채꼴 반지름(mm). 피벗에서 잰다. */
export const RACK_SECTOR_RADIUS = { hour: 8.0, quarter: 9.0, minute: 10.0 } as const;

/** 개더링 팔레트 중심이 랙 피벗에서 떨어진 거리(mm) = 부채꼴 반지름 + 팔레트 도달. */
const PALLET_GAP = 1.6;
/** 개더링 팔레트 핑거가 뻗는 길이(mm). 랙 톱니를 살짝 파고들도록 GAP보다 크다. */
const PALLET_REACH = 1.8;

// ────────────────────────────────────────────────────────────────────────────
// 2. 스네일 읽기 → 타격 시퀀스 (타이밍의 단일 출처는 core/striking.ts)
// ────────────────────────────────────────────────────────────────────────────

/** 세 스네일이 물리적으로 가리키는 값. hour는 1~12, quarter 0~3, minute 0~14. */
export interface RepeaterReading {
  hour: number;
  quarter: number;
  minute: number;
}

/** 벽시계 시:분에서 세 스네일이 가리켜야 할 값. striking.ts의 repeater()와 같은 규약이다. */
export function repeaterReadingAt(hour24: number, minute: number): RepeaterReading {
  const h = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour: h, quarter: Math.floor(minute / 15), minute: minute % 15 };
}

/** 타격 시퀀스를 만드는 단일 출처. 상태가 없으므로 모듈 로컬 인스턴스 하나면 충분하다. */
const strikingEngine = new StrikingEngine();

/**
 * 스네일 읽기에 해당하는 타격 시퀀스를 core/striking.ts에서 그대로 가져온다.
 * repeater()가 로컬 시:분만 보므로 읽기 값을 그대로 담은 Date를 만들어 넘긴다 —
 * 기구가 읽은 값과 오디오 시퀀스가 어긋날 여지가 원천적으로 없다.
 */
export function repeaterStrikeEvents(r: RepeaterReading): StrikeEvent[] {
  return strikingEngine.repeater(new Date(2000, 0, 1, r.hour, r.quarter * 15 + r.minute, 0, 0));
}

/** 마지막 타격 뒤 랙이 완전히 복귀할 때까지의 여운(초). */
const TAIL_SECONDS = 0.4;
/** 랙이 스네일로 낙하하는 시간(초). */
export const FALL_SECONDS = 0.2;
/** 개더링 팔레트가 톱니 하나를 회수하는 데 걸리는 시간(초). */
export const GATHER_SECONDS = 0.12;

/** 트리거 시각 기준으로 굳어지는 리피터 1회분 운행표. */
export interface RepeaterSchedule {
  reading: RepeaterReading;
  /** 각 랙의 낙하 스텝 수 = 그 섹션의 타격 수. */
  hourSteps: number;
  quarterSteps: number;
  minuteSteps: number;
  /** 각 랙이 한 스텝씩 회수되는 시각(초, 트리거 기준). 오름차순이다. */
  hourGathers: readonly number[];
  quarterGathers: readonly number[];
  minuteGathers: readonly number[];
  /** 시퀀스 총 길이(초). */
  durationSeconds: number;
}

/**
 * 스네일 읽기에서 랙 회수 스케줄을 만든다.
 * striking.ts의 repeater()는 시 h타 → 쿼터 q쌍(딩동 2음) → 분 m타 순으로 이벤트를 쌓으므로
 * 그 순서대로 잘라 쓰면 "n번째 타격 = n번째 회수"가 정확히 성립한다.
 * 쿼터는 한 스텝이 두 음(딩·동)이라 쌍의 첫 음에서 회수한다.
 */
export function repeaterSchedule(reading: RepeaterReading): RepeaterSchedule {
  const events = repeaterStrikeEvents(reading);
  const h = reading.hour;
  const q = reading.quarter;
  const m = reading.minute;
  const at = (i: number): number => events[i].atMs / 1000;

  const hourGathers: number[] = [];
  for (let i = 0; i < h; i += 1) hourGathers.push(at(i));
  const quarterGathers: number[] = [];
  for (let i = 0; i < q; i += 1) quarterGathers.push(at(h + i * 2));
  const minuteGathers: number[] = [];
  for (let i = 0; i < m; i += 1) minuteGathers.push(at(h + q * 2 + i));

  const last = events.length === 0 ? 0 : at(events.length - 1);
  return {
    reading,
    hourSteps: h,
    quarterSteps: q,
    minuteSteps: m,
    hourGathers,
    quarterGathers,
    minuteGathers,
    durationSeconds: last + TAIL_SECONDS,
  };
}

/** 리피터 섹션. */
export type RepeaterSection = 'hour' | 'quarter' | 'minute';

function gathersOf(s: RepeaterSchedule, section: RepeaterSection): readonly number[] {
  return section === 'hour' ? s.hourGathers : section === 'quarter' ? s.quarterGathers : s.minuteGathers;
}

function stepsOf(s: RepeaterSchedule, section: RepeaterSection): number {
  return section === 'hour' ? s.hourSteps : section === 'quarter' ? s.quarterSteps : s.minuteSteps;
}

/** 트리거 후 t초 시점에 그 섹션이 회수한 톱니 수(정수). */
export function gatheredSteps(s: RepeaterSchedule, section: RepeaterSection, t: number): number {
  const g = gathersOf(s, section);
  let n = 0;
  for (const time of g) if (t >= time) n += 1;
  return n;
}

/** 트리거 후 t초 시점에 랙에 남아 있는 스텝 수(정수). 시퀀스가 끝나면 0이다. */
export function rackRemainingSteps(s: RepeaterSchedule, section: RepeaterSection, t: number): number {
  return stepsOf(s, section) - gatheredSteps(s, section, t);
}

/** 회수 애니메이션을 섞은 실수 회수량. 각 회수가 GATHER_SECONDS에 걸쳐 진행된다. */
function gatheredSmooth(s: RepeaterSchedule, section: RepeaterSection, t: number): number {
  let n = 0;
  for (const time of gathersOf(s, section)) n += clamp01((t - time) / GATHER_SECONDS);
  return n;
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 구동 상태 — 트리거 시각 기준 순수 함수
// ────────────────────────────────────────────────────────────────────────────

/** 올-오어-나씽 피스가 통과시키는 최소 슬라이드 조작량. */
export const ALL_OR_NOTHING_MIN = 0.9;

/** 슬라이드 조작량으로 리피터가 발동하는지 판정한다. 불완전 조작이면 차단이다. */
export function repeaterArmed(slidePush: number): boolean {
  return slidePush >= ALL_OR_NOTHING_MIN;
}

/** 그래프 노드가 읽는 리피터 구동 상태. 전부 트리거 시각 기준 경과 시간의 함수다. */
export interface RepeaterDrive {
  active: boolean;
  /** 트리거 이후 경과 시간(초). */
  elapsed: number;
  schedule: RepeaterSchedule;
  /** 슬라이드 조작량 0~1. */
  slide: number;
  /** 올-오어-나씽 피스를 통과했는지. false면 랙이 낙하하지 않는다. */
  armed: boolean;
}

const IDLE_SCHEDULE: RepeaterSchedule = repeaterSchedule({ hour: 12, quarter: 0, minute: 0 });

/** 정지 상태의 구동 상태. */
export function initialRepeaterDrive(): RepeaterDrive {
  return { active: false, elapsed: 0, schedule: IDLE_SCHEDULE, slide: 0, armed: false };
}

/** 슬라이드 조작량 곡선. 눌렀다가 시퀀스가 진행되는 동안 서서히 돌아온다. */
export function slideAt(t: number, durationSeconds: number): number {
  if (t < 0) return 0;
  const push = 0.15;
  if (t < push) return t / push;
  const back = Math.max(durationSeconds - push, 0.001);
  return clamp01(1 - (t - push) / back);
}

/**
 * 리피터 기구 구동기. 트리거 시각과 그때의 스네일 읽기만 들고 있고
 * 나머지는 전부 경과 시간의 순수 함수다(P5 크로노 캐치업과 같은 방식).
 */
export class RepeaterMechanismDriver {
  private triggeredAt = Number.NEGATIVE_INFINITY;
  private schedule = IDLE_SCHEDULE;
  private slidePush = 1;

  /**
   * 리피터를 발동한다. 슬라이드 조작량이 부족하면 올-오어-나씽 피스가 막아 false를 돌려준다.
   * reading은 그 순간 스네일이 물리적으로 가리키는 값이다(랙은 여기서 값을 "기억"한다).
   */
  trigger(reading: RepeaterReading, elapsedSeconds: number, slidePush = 1): boolean {
    this.slidePush = clamp01(slidePush);
    if (!repeaterArmed(this.slidePush)) return false;
    this.schedule = repeaterSchedule(reading);
    this.triggeredAt = elapsedSeconds;
    return true;
  }

  /** 현재 렌더 경과초에서의 구동 상태. */
  sample(elapsedSeconds: number): RepeaterDrive {
    const t = elapsedSeconds - this.triggeredAt;
    const active = Number.isFinite(this.triggeredAt) && t >= 0 && t <= this.schedule.durationSeconds;
    return {
      active,
      elapsed: t,
      schedule: this.schedule,
      slide: active ? slideAt(t, this.schedule.durationSeconds) : 0,
      armed: repeaterArmed(this.slidePush),
    };
  }
}

/** 그래프 state에 실을 구동 상태. */
export function repeaterGraphState(drive: RepeaterDrive): Record<string, unknown> {
  return { repeater: drive };
}

function driveOf(ctx: EvalContext): RepeaterDrive | null {
  const d = ctx.state.repeater as RepeaterDrive | undefined;
  return d && d.active && d.armed ? d : null;
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 노드 3종
// ────────────────────────────────────────────────────────────────────────────

export interface LobedSnailRackOptions {
  id: string;
  driverId: string;
  lobes: number;
  stepsPerLobe: number;
  baseRadius: number;
  dropPerStep: number;
  armLength: number;
  offset?: number;
  object?: THREE.Object3D;
}

/**
 * 로브가 반복되는 스네일용 랙 노드.
 * SnailRackNode는 계단 깊이가 스텝에 선형 비례해 "4엽 미닛 스네일"처럼
 * 한 바퀴에 같은 계단열이 여러 번 반복되는 형상을 담을 수 없어 따로 둔다.
 */
export class LobedSnailRackNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly driverId: string;
  readonly lobes: number;
  readonly stepsPerLobe: number;
  readonly divisions: number;
  readonly baseRadius: number;
  readonly dropPerStep: number;
  readonly armLength: number;
  private readonly offset: number;

  constructor(o: LobedSnailRackOptions) {
    this.id = o.id;
    this.driverId = o.driverId;
    this.inputs = [o.driverId];
    this.lobes = o.lobes;
    this.stepsPerLobe = o.stepsPerLobe;
    this.divisions = o.lobes * o.stepsPerLobe;
    this.baseRadius = o.baseRadius;
    this.dropPerStep = o.dropPerStep;
    this.armLength = o.armLength;
    this.offset = o.offset ?? 0;
    this.object = o.object;
  }

  /** 한 바퀴를 divisions로 나눈 칸 번호(0 ~ divisions-1). */
  divisionIndex(camAngle: number): number {
    const w = (((camAngle - this.offset) % TWO_PI) + TWO_PI) % TWO_PI;
    return Math.min(Math.floor((w / TWO_PI) * this.divisions), this.divisions - 1);
  }

  /** 로브 안에서의 계단 번호(0 ~ stepsPerLobe-1). */
  stepIndex(camAngle: number): number {
    return this.divisionIndex(camAngle) % this.stepsPerLobe;
  }

  radiusAt(camAngle: number): number {
    return this.baseRadius - this.stepIndex(camAngle) * this.dropPerStep;
  }

  evaluate(ctx: EvalContext): number {
    const cam = requireInput(ctx, this.driverId, this.id);
    return (this.baseRadius - this.radiusAt(cam)) / this.armLength;
  }
}

export interface RepeaterRackOptions {
  id: string;
  section: RepeaterSection;
  object?: THREE.Object3D;
}

/**
 * 랙 레버 각도.
 * 낙하 스텝은 트리거 순간 스네일에서 읽어 굳힌 값(실물에서 랙이 스네일에 떨어져 값을 "기억"하는 것)이라
 * 시퀀스 도중 스네일이 계속 돌아도 흔들리지 않는다. 입력 간선이 없는 순수 상태 노드다.
 */
export class RepeaterRackNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  readonly section: RepeaterSection;
  private readonly tooth: number;

  constructor(o: RepeaterRackOptions) {
    this.id = o.id;
    this.section = o.section;
    this.tooth = RACK_TOOTH[o.section];
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const d = driveOf(ctx);
    if (!d) return 0;
    const fall = smoothStep(clamp01(d.elapsed / FALL_SECONDS));
    const remaining = stepsOf(d.schedule, this.section) - gatheredSmooth(d.schedule, this.section, d.elapsed);
    return this.tooth * Math.max(remaining, 0) * fall;
  }
}

export interface RepeaterPalletOptions {
  id: string;
  section: RepeaterSection;
  object?: THREE.Object3D;
}

/** 개더링 팔레트. 톱니 하나를 회수할 때마다 정확히 한 바퀴 돈다. */
export class RepeaterPalletNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  readonly section: RepeaterSection;

  constructor(o: RepeaterPalletOptions) {
    this.id = o.id;
    this.section = o.section;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const d = driveOf(ctx);
    if (!d) return 0;
    return -TWO_PI * gatheredSmooth(d.schedule, this.section, d.elapsed);
  }
}

/** 슬라이드/트리거 레버/올-오어-나씽 피스처럼 슬라이드 조작량만 따르는 레버. */
export class RepeaterSlideLeverNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  private readonly travel: number;
  private readonly allOrNothing: boolean;

  constructor(o: { id: string; travel: number; allOrNothing?: boolean; object?: THREE.Object3D }) {
    this.id = o.id;
    this.travel = o.travel;
    this.allOrNothing = o.allOrNothing ?? false;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const d = ctx.state.repeater as RepeaterDrive | undefined;
    const slide = d && d.active ? d.slide : 0;
    // 올-오어-나씽 피스는 슬라이드가 임계에 닿아야 완전히 물러난다(그 전에는 트레인을 막는다).
    const u = this.allOrNothing ? clamp01(slide / ALL_OR_NOTHING_MIN) : slide;
    return this.travel * smoothStep(u);
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 배치 — 무브먼트 앞쪽 타격 층(z 9.90 ~ 11.48)
// ────────────────────────────────────────────────────────────────────────────

/**
 * 슬라이스 z(mm). 배럴 브릿지 윗면 9.8과 캘린더 디스크 아랫면 10.4 / 날짜 링 아랫면 11.9 사이의
 * 앞쪽 타격 층이다. 자세한 근거는 context-notes.md P8 항목 참고.
 */
export const REP_SLICE = {
  s1: 9.99, s2: 10.19, s3: 10.39, s4: 10.59,
  s5: 10.79, s6: 10.99, s7: 11.19, s8: 11.39,
} as const;
export const REP_THICKNESS = 0.18;

/** 리피터 층 기어 모듈(mm). */
export const REP_MODULE = 0.5;

/** 잇수. 구동 휠 ↔ 쿼터 아버, 시 이송 피니언 ↔ 이송 휠은 모두 1:1이다. */
export const REP_TEETH = {
  drive: 34,
  quarterArbor: 34,
  hourIndexPinion: 16,
  hourIndexWheel: 16,
  hourStar: 12,
} as const;

function polar(from: THREE.Vector2, distance: number, deg: number): THREE.Vector2 {
  const a = (deg * Math.PI) / 180;
  return new THREE.Vector2(from.x + distance * Math.cos(a), from.y + distance * Math.sin(a));
}

const P_DRIVE = new THREE.Vector2(0, 0);
/** 축간거리 17.0 = (34 + 34) × 0.5 / 2. 방향 −45°는 무브먼트 우하단 빈 구역이다. */
const P_QUARTER = polar(P_DRIVE, (REP_TEETH.drive + REP_TEETH.quarterArbor) * REP_MODULE / 2, -45);
/** 축간거리 8.0 = (16 + 16) × 0.5 / 2. */
const P_HOUR_INDEX = polar(P_QUARTER, (REP_TEETH.hourIndexPinion + REP_TEETH.hourIndexWheel) * REP_MODULE / 2, 0);
/** 이송 핑거 도달 4.6 + 시 스타 이끝 4.0. */
export const HOUR_INDEX_REACH = 4.6;
export const HOUR_STAR_TIP = 4.0;
const P_HOUR_SNAIL = polar(P_HOUR_INDEX, HOUR_INDEX_REACH + HOUR_STAR_TIP, 240);

/** 랙 피벗은 "스네일 기준 반지름 + 팔 길이"만큼 떨어진다(스텝 0에서 팔이 스네일 중심을 향한다). */
const P_HOUR_RACK = polar(P_HOUR_SNAIL, HOUR_SNAIL.baseRadius + RACK_ARM, 90);
const P_QUARTER_RACK = polar(P_QUARTER, QUARTER_SNAIL.baseRadius + RACK_ARM, 135);
const P_MINUTE_RACK = polar(P_QUARTER, MINUTE_SNAIL.baseRadius + RACK_ARM, 45);

// 시 랙 부채꼴은 −60° 쪽으로 낸다. 0° 쪽이면 톱니 끝이 히브리 표시 휠(15,6,r8.5)에 닿는다.
const P_HOUR_PALLET = polar(P_HOUR_RACK, RACK_SECTOR_RADIUS.hour + PALLET_GAP, -60);
const P_QUARTER_PALLET = polar(P_QUARTER_RACK, RACK_SECTOR_RADIUS.quarter + PALLET_GAP, 225);
const P_MINUTE_PALLET = polar(P_MINUTE_RACK, RACK_SECTOR_RADIUS.minute + PALLET_GAP, -45);

export const REP_POS = {
  drive: P_DRIVE,
  quarterArbor: P_QUARTER,
  hourIndex: P_HOUR_INDEX,
  hourSnail: P_HOUR_SNAIL,
  hourRack: P_HOUR_RACK,
  quarterRack: P_QUARTER_RACK,
  minuteRack: P_MINUTE_RACK,
  hourPallet: P_HOUR_PALLET,
  quarterPallet: P_QUARTER_PALLET,
  minutePallet: P_MINUTE_PALLET,
  slide: new THREE.Vector2(27.5, -13.0),
  allOrNothing: new THREE.Vector2(17.0, -19.0),
  trigger: new THREE.Vector2(22.0, -23.0),
} as const;

/** 랙 부채꼴이 팔(피벗→스네일 방향)에서 얼마나 떨어져 붙어 있는지(rad). */
const SECTOR_OFFSET = {
  hour: Math.atan2(P_HOUR_PALLET.y - P_HOUR_RACK.y, P_HOUR_PALLET.x - P_HOUR_RACK.x)
    - Math.atan2(P_HOUR_SNAIL.y - P_HOUR_RACK.y, P_HOUR_SNAIL.x - P_HOUR_RACK.x),
  quarter: Math.atan2(P_QUARTER_PALLET.y - P_QUARTER_RACK.y, P_QUARTER_PALLET.x - P_QUARTER_RACK.x)
    - Math.atan2(P_QUARTER.y - P_QUARTER_RACK.y, P_QUARTER.x - P_QUARTER_RACK.x),
  minute: Math.atan2(P_MINUTE_PALLET.y - P_MINUTE_RACK.y, P_MINUTE_PALLET.x - P_MINUTE_RACK.x)
    - Math.atan2(P_QUARTER.y - P_MINUTE_RACK.y, P_QUARTER.x - P_MINUTE_RACK.x),
} as const;

// ────────────────────────────────────────────────────────────────────────────
// 6. 위상 상수
// ────────────────────────────────────────────────────────────────────────────

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

const THETA_DRIVE_TO_QUARTER = angleBetween(P_DRIVE, P_QUARTER);
const THETA_QUARTER_TO_INDEX = angleBetween(P_QUARTER, P_HOUR_INDEX);

/**
 * 구동 휠 각도 0(= 정각 12시)에서 쿼터 아버가 갖는 각도.
 * 캐논 피니언이 −2π·h이고 1:1 외치 물림이라 쿼터 아버는 이 값 + 2π·h로 정확히 반대 방향으로 돈다.
 */
export const QUARTER_ARBOR_PHASE = meshedAngle(
  0, REP_TEETH.drive, REP_TEETH.quarterArbor, THETA_DRIVE_TO_QUARTER,
);

/**
 * 스텝 경계에서 부동소수 오차로 한 칸 밀리지 않도록 위상에 더하는 여유(스텝 단위).
 * 1초(쿼터 스네일 기준 0.0011스텝)보다 훨씬 작아 표시에는 영향이 없다.
 */
const STEP_EPSILON = 1e-9;

/** 쿼터 스네일 마운트 위상. 정각에 스텝 0이 랙 앞에 오도록 잡는다. */
export const QUARTER_SNAIL_OFFSET =
  QUARTER_ARBOR_PHASE - (STEP_EPSILON * TWO_PI) / QUARTER_SNAIL.steps;
/** 미닛 스네일 마운트 위상. 60분할이라 칸 하나가 1분이다. */
export const MINUTE_SNAIL_OFFSET =
  QUARTER_ARBOR_PHASE - (STEP_EPSILON * TWO_PI) / (MINUTE_SNAIL.lobes * MINUTE_SNAIL.stepsPerLobe);

/** 시 스타가 한 칸 넘어가는 데 쓰는 시간(1시간의 1/600 = 6초). 정각에 새 자리에 안착한다. */
export const HOUR_STAR_JUMP = 1 / 600;
/**
 * 시 스타 점퍼의 입력 위상 오프셋.
 * 모션 웍스 아워 휠 각도는 HOUR_WHEEL_PHASE − (π/6)·h이고, 이 오프셋을 빼면
 * 점퍼 위상 p = (1 − w − h) mod 12가 되어 스텝 경계가 정확히 정각에 온다.
 */
export const HOUR_STAR_OFFSET = HOUR_WHEEL_PHASE - ((1 - HOUR_STAR_JUMP) * Math.PI) / 6;
/**
 * 시 스네일 마운트 위상.
 * 스타 각도가 −(스텝)·(π/6)로 양자화돼 있으므로 계단 경계를 반 칸 옮겨 두면
 * 정확히 정수 위치에서 floor가 흔들리지 않는다.
 */
export const HOUR_SNAIL_OFFSET = (0.5 * Math.PI) / 6;

/** 서프라이즈 피스가 쿼터 경계 직전 2분에 걸쳐 넘어가도록 잡은 점프 창. */
export const SURPRISE_JUMP = 2 / 15;

/** 스네일 각도에서 랙이 접촉하는 방향(스네일 중심 → 랙 피벗). */
const FEELER_DIR = {
  hour: angleBetween(P_HOUR_SNAIL, P_HOUR_RACK),
  quarter: angleBetween(P_QUARTER, P_QUARTER_RACK),
  minute: angleBetween(P_QUARTER, P_MINUTE_RACK),
} as const;

// ────────────────────────────────────────────────────────────────────────────
// 7. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

function boreHole(shape: THREE.Shape, radius: number): void {
  if (radius <= 0) return;
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius, 0, TWO_PI, true);
  shape.holes.push(hole);
}

function extrude(shape: THREE.Shape, thickness: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/**
 * 호를 absarc 대신 lineTo 연쇄로 직접 샘플링한다. Shape 안에서 Arc(Curve) 타입과 LineCurve가
 * 섞이면 ExtrudeGeometry의 캡 삼각분할(earcut)이 옆면 일부를 빠뜨려 비폐곡면이 되는 경우가 있다
 * (three.js 0.185, curveSegments가 일정 값 이상일 때) — 전부 LineCurve로 통일해 피한다.
 */
function arcLineTo(shape: THREE.Shape, cx: number, cy: number, r: number, a0: number, a1: number, segments = 12): void {
  for (let i = 0; i <= segments; i += 1) {
    const a = a0 + (a1 - a0) * (i / segments);
    shape.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
}

/**
 * 계단형 스네일 원판.
 * 랙이 feelerDir 방향에서 읽으므로, 로컬 각도 α에 오는 칸은
 * (feelerDir − offset − α)를 divisions로 나눈 칸이다 — 노드의 stepIndex와 같은 식이다.
 */
export function steppedSnailGeometry(
  divisions: number, radiusOf: (division: number) => number,
  feelerDir: number, offset: number, thickness: number, bore: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const delta = TWO_PI / divisions;
  const base = feelerDir - offset;
  const arcSamples = Math.max(2, Math.round(360 / divisions / 2));
  let first = true;
  for (let i = divisions - 1; i >= 0; i -= 1) {
    const r = radiusOf(i);
    const a0 = base - (i + 1) * delta;
    const a1 = base - i * delta;
    for (let s = 0; s <= arcSamples; s += 1) {
      const a = a0 + ((a1 - a0) * s) / arcSamples;
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      if (first) { shape.moveTo(x, y); first = false; } else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  boreHole(shape, bore);
  return extrude(shape, thickness);
}

/** 뾰족한 이끝과 골이 번갈아 나오는 스타 휠. */
function starWheelGeometry(
  teeth: number, tipRadius: number, rootRadius: number, thickness: number, bore: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pitch = TWO_PI / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const aRoot = i * pitch;
    const aTip = (i + 0.5) * pitch;
    if (i === 0) shape.moveTo(rootRadius * Math.cos(aRoot), rootRadius * Math.sin(aRoot));
    else shape.lineTo(rootRadius * Math.cos(aRoot), rootRadius * Math.sin(aRoot));
    shape.lineTo(tipRadius * Math.cos(aTip), tipRadius * Math.sin(aTip));
  }
  shape.closePath();
  boreHole(shape, bore);
  return extrude(shape, thickness);
}

/** 허브 + 방사형 팔 하나. 팔 끝이 reach 반지름에 닿는다(로컬 +X 방향). */
function fingerGeometry(
  hubRadius: number, reach: number, width: number, thickness: number, bore: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const half = width / 2;
  const cut = Math.asin(Math.min(1, half / hubRadius));
  shape.absarc(0, 0, hubRadius, cut, TWO_PI - cut, false);
  shape.lineTo(reach - half, -half);
  shape.absarc(reach - half, 0, half, -Math.PI / 2, Math.PI / 2, false);
  shape.closePath();
  boreHole(shape, bore);
  return extrude(shape, thickness);
}

/** 랙 팔: 피벗 허브에서 뻗어 스네일 계단을 짚는 부리(로컬 +X 방향). */
function rackArmGeometry(length: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 1.2);
  arcLineTo(s, 0, 0, 1.2, Math.PI / 2, -Math.PI / 2);
  s.lineTo(length - 0.35, -0.34);
  s.lineTo(length, -0.16);
  s.lineTo(length, 0.16);
  s.lineTo(length - 0.35, 0.34);
  s.closePath();
  return extrude(s, thickness);
}

/**
 * 랙 톱니 부채꼴. 반지름 radius 바깥 테에 톱니 teeth개를 새긴다.
 * 부채꼴은 로컬 각도 center를 중심으로 좌우 대칭이다.
 */
function rackSectorGeometry(
  radius: number, teeth: number, toothAngle: number, center: number, thickness: number,
): THREE.BufferGeometry {
  const span = teeth * toothAngle;
  const a0 = center - span / 2;
  const inner = radius - 1.5;
  const tip = radius + 0.32;
  const s = new THREE.Shape();
  s.moveTo(inner * Math.cos(a0), inner * Math.sin(a0));
  for (let i = 0; i < teeth; i += 1) {
    const b = a0 + i * toothAngle;
    const m = b + toothAngle * 0.5;
    const e = b + toothAngle;
    s.lineTo(radius * Math.cos(b), radius * Math.sin(b));
    s.lineTo(tip * Math.cos(m), tip * Math.sin(m));
    s.lineTo(radius * Math.cos(e), radius * Math.sin(e));
  }
  const a1 = a0 + span;
  s.lineTo(inner * Math.cos(a1), inner * Math.sin(a1));
  const steps = Math.max(4, teeth * 2);
  for (let i = steps - 1; i >= 0; i -= 1) {
    const a = a0 + (span * i) / steps;
    s.lineTo(inner * Math.cos(a), inner * Math.sin(a));
  }
  s.closePath();
  return extrude(s, thickness);
}

/** 랙을 스네일 쪽으로 눌러 붙이는 판스프링. */
function bladeSpringGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -width / 2);
  s.quadraticCurveTo(length * 0.5, -width * 1.6, length, -width * 0.3);
  s.lineTo(length, width * 0.3);
  s.quadraticCurveTo(length * 0.5, -width * 0.6, 0, width / 2);
  s.closePath();
  return extrude(s, thickness);
}

/** 점퍼·트리거 레버: 피벗 허브에서 뻗어 나가는 V자 팔(로컬 +Y 방향). */
function leverGeometry(armLength: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const w = 0.42;
  s.moveTo(-w, -w);
  s.lineTo(-w * 0.8, armLength - 0.5);
  s.lineTo(0, armLength);
  s.lineTo(w * 0.8, armLength - 0.5);
  s.lineTo(w, -w);
  s.absarc(0, -w, w, 0, Math.PI, true);
  s.closePath();
  return extrude(s, thickness);
}

function makeRepeaterGear(teeth: number, thickness: number, mat: THREE.Material, bore = 0): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module: REP_MODULE, teeth, thickness, boreRadius: bore, spokes: 0,
  }), mat);
}

/**
 * 피벗 마운트 + 구동 그룹 2단 구조.
 * 그래프 노드는 rotation.z를 통째로 덮어쓰므로, 쉬는 자세(restAngle)는 바깥 마운트에 두고
 * 그래프는 안쪽 `driven`만 돌린다. PartEntry·분해 뷰는 바깥 마운트를 쓴다.
 */
interface PivotedPart {
  mount: THREE.Group;
  driven: THREE.Group;
}

function makePivot(pos: THREE.Vector2, z: number, restAngle: number): PivotedPart {
  const mount = new THREE.Group();
  mount.position.set(pos.x, pos.y, z);
  mount.rotation.z = restAngle;
  const driven = new THREE.Group();
  mount.add(driven);
  return { mount, driven };
}

/** 피벗 마운트 + 자식 레버(로컬 +Y 팔을 +X 기준으로 돌려 붙인다). */
function makeLever(
  pos: THREE.Vector2, z: number, armLength: number, mat: THREE.Material, restAngle: number,
): PivotedPart {
  const p = makePivot(pos, z, restAngle);
  const lever = new THREE.Mesh(leverGeometry(armLength, REP_THICKNESS), mat);
  lever.rotation.z = -Math.PI / 2;
  p.driven.add(lever);
  return p;
}

// ────────────────────────────────────────────────────────────────────────────
// 8. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const REP_IDS = {
  driveWheel: 'repDriveWheel',
  quarterArbor: 'repQuarterArbor',
  hourIndexPinion: 'repHourIndexPinion',
  hourIndexWheel: 'repHourIndexWheel',
  hourIndexFinger: 'repHourIndexFinger',
  hourStar: 'repHourStar',
  hourSnail: 'repHourSnail',
  quarterSnail: 'repQuarterSnail',
  minuteSnail: 'repMinuteSnail',
  hourSnailRack: 'repHourSnailRack',
  quarterSnailRack: 'repQuarterSnailRack',
  minuteSnailRack: 'repMinuteSnailRack',
  hourRack: 'repHourRack',
  quarterRack: 'repQuarterRack',
  minuteRack: 'repMinuteRack',
  hourPallet: 'repHourPallet',
  quarterPallet: 'repQuarterPallet',
  minutePallet: 'repMinutePallet',
  surprise: 'repSurprisePiece',
  slide: 'repSlide',
  trigger: 'repTriggerLever',
  allOrNothing: 'repAllOrNothing',
} as const;

export interface RepeaterHandle {
  group: THREE.Group;
  parts: PartEntry[];
  driveWheel: THREE.Group;
  quarterArborWheel: THREE.Mesh;
  hourIndexPinion: THREE.Mesh;
  hourIndexWheel: THREE.Mesh;
  hourIndexFinger: THREE.Mesh;
  hourStar: THREE.Mesh;
  hourSnail: THREE.Mesh;
  quarterSnail: THREE.Mesh;
  minuteSnail: THREE.Mesh;
  surprisePiece: THREE.Group;
  /** 랙·레버 계열은 "쉬는 자세 마운트 + 구동 그룹" 2단이라 그래프가 도는 안쪽 그룹을 넘긴다. */
  hourRack: THREE.Group;
  quarterRack: THREE.Group;
  minuteRack: THREE.Group;
  hourPallet: THREE.Group;
  quarterPallet: THREE.Group;
  minutePallet: THREE.Group;
  slide: THREE.Group;
  triggerLever: THREE.Group;
  allOrNothing: THREE.Group;
  /** 회전 아버 7개(구동·쿼터·시 이송·시 스네일·팔레트 3)와 상하 보석, 랙 3개·슬라이드·트리거·올오어나씽 피벗 고정 나사. */
  hardware: HardwareSpec[];
}

/** 스네일 반지름 함수(칸 번호 → 반지름 mm). 지오메트리와 노드가 같은 식을 쓴다. */
export function hourSnailRadius(step: number): number {
  return HOUR_SNAIL.baseRadius - step * HOUR_SNAIL.dropPerStep;
}
export function quarterSnailRadius(step: number): number {
  return QUARTER_SNAIL.baseRadius - step * QUARTER_SNAIL.dropPerStep;
}
export function minuteSnailRadius(division: number): number {
  return MINUTE_SNAIL.baseRadius - (division % MINUTE_SNAIL.stepsPerLobe) * MINUTE_SNAIL.dropPerStep;
}

function makeRack(
  pivot: THREE.Vector2, target: THREE.Vector2, z: number, section: RepeaterSection,
  mats: WatchMaterials,
): PivotedPart {
  // 팔이 스네일 중심을 향하는 자세가 쉬는 자세다(랙 각변위는 구동 그룹에만 실린다).
  const p = makePivot(pivot, z, angleBetween(pivot, target));
  const arm = new THREE.Mesh(rackArmGeometry(RACK_ARM + 1.6, REP_THICKNESS), mats.leverSteel);
  const sector = new THREE.Mesh(
    rackSectorGeometry(
      RACK_SECTOR_RADIUS[section], RACK_TEETH[section], RACK_TOOTH[section],
      SECTOR_OFFSET[section], REP_THICKNESS,
    ),
    mats.leverSteel,
  );
  p.driven.add(arm, sector);
  return p;
}

function makePallet(pos: THREE.Vector2, z: number, mats: WatchMaterials): THREE.Group {
  const g = new THREE.Group();
  g.position.set(pos.x, pos.y, z);
  const finger = new THREE.Mesh(fingerGeometry(0.9, PALLET_REACH, 0.6, REP_THICKNESS, 0.4), mats.leverSteel);
  g.add(finger);
  return g;
}

/** 미닛 리피터 기구 부품을 만들어 배치한다. 그래프 배선은 registerRepeater가 맡는다. */
export function buildRepeater(mats: WatchMaterials): RepeaterHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const S = REP_SLICE;
  const th = REP_THICKNESS;

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'G' });
  };

  // ── 센터 아버에서 받는 구동 휠(1시간 1회전) ──────────────────────────────
  const driveWheel = new THREE.Group();
  const driveGear = makeRepeaterGear(REP_TEETH.drive, th, mats.wheel, 1.0);
  const driveArbor = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 5.6, 10), mats.pinion);
  driveArbor.rotation.x = Math.PI / 2;
  driveArbor.position.z = -2.8;
  driveWheel.add(driveGear, driveArbor);
  driveWheel.position.set(REP_POS.drive.x, REP_POS.drive.y, S.s1);
  group.add(driveWheel);
  add('repeaterDriveWheel', driveWheel, '리피터 구동 휠',
    '센터 아버(1시간 1회전)에 압입된 34날 휠이다. 캐논 피니언과 같은 축이라 스네일 계열 전체가 시각과 정확히 물려 돈다.',
    [0, 0, 20]);

  const quarterArborWheel = makeRepeaterGear(REP_TEETH.quarterArbor, th, mats.wheel, 0.9);
  quarterArborWheel.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s1);
  group.add(quarterArborWheel);
  add('repeaterQuarterArborWheel', quarterArborWheel, '쿼터 아버 휠',
    '구동 휠과 1:1로 물려 1시간에 한 바퀴 도는 34날 휠이다. 쿼터 스네일과 미닛 스네일이 이 아버에 동축으로 얹힌다.',
    [12, -12, 20]);

  // ── 시 스네일 이송 계열 (쿼터 아버 → 이송 휠 → 12치 스타) ────────────────
  const hourIndexPinion = makeRepeaterGear(REP_TEETH.hourIndexPinion, th, mats.pinion, 0.9);
  hourIndexPinion.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s2);
  group.add(hourIndexPinion);
  add('repeaterHourIndexPinion', hourIndexPinion, '시 이송 피니언',
    '쿼터 아버와 동축인 16날 피니언이다. 시 이송 휠로 회전을 넘겨 방향을 되돌린다.', [14, -14, 18]);

  const hourIndexWheel = makeRepeaterGear(REP_TEETH.hourIndexWheel, th, mats.wheel, 0.9);
  hourIndexWheel.position.set(REP_POS.hourIndex.x, REP_POS.hourIndex.y, S.s2);
  group.add(hourIndexWheel);
  add('repeaterHourIndexWheel', hourIndexWheel, '시 이송 휠',
    '1시간에 한 바퀴 도는 16날 휠이다. 여기 박힌 핑거가 시각 스네일 스타를 매시 정각에 한 칸씩 민다.',
    [20, -12, 18]);

  const hourIndexFinger = new THREE.Mesh(
    fingerGeometry(1.1, HOUR_INDEX_REACH, 0.85, th, 0.6), mats.leverSteel,
  );
  hourIndexFinger.position.set(REP_POS.hourIndex.x, REP_POS.hourIndex.y, S.s3);
  group.add(hourIndexFinger);
  add('repeaterHourIndexFinger', hourIndexFinger, '시 이송 핑거',
    '시 이송 휠에 리벳으로 박힌 이송 핑거다. 정각마다 12치 스타를 한 칸 밀어 시각 스네일을 넘긴다.',
    [22, -13, 18]);

  const hourStar = new THREE.Mesh(
    starWheelGeometry(REP_TEETH.hourStar, HOUR_STAR_TIP, HOUR_STAR_TIP - 1.5, th, 0.7), mats.steelWheel,
  );
  hourStar.position.set(REP_POS.hourSnail.x, REP_POS.hourSnail.y, S.s3);
  group.add(hourStar);
  add('repeaterHourStar', hourStar, '시각 스네일 스타',
    '시각 스네일을 이고 있는 12치 스타 휠이다. 정각마다 한 칸씩 튀어 스네일이 항상 정확한 시(時) 계단을 랙 앞에 둔다.',
    [16, -20, 18]);

  const jumperPos = polar(REP_POS.hourSnail, HOUR_STAR_TIP + 1.5, 150);
  const hourJumper = makeLever(
    jumperPos, S.s3, 2.4, mats.leverSteel, angleBetween(jumperPos, REP_POS.hourSnail),
  ).mount;
  const hourJumperSpring = new THREE.Mesh(bladeSpringGeometry(3.0, 0.5, th), mats.springSteel);
  hourJumperSpring.position.set(1.4, 1.1, 0);
  hourJumperSpring.rotation.z = 1.2;
  hourJumper.add(hourJumperSpring);
  group.add(hourJumper);
  add('repeaterHourStarJumper', hourJumper, '시각 스타 점퍼',
    '12치 스타의 골을 눌러 스네일을 한 칸에 정확히 세우는 점퍼와 판스프링이다. 스네일이 계단 중간에 서는 것을 막는다.',
    [12, -22, 18]);

  // ── 스네일 3개 ───────────────────────────────────────────────────────────
  const hourSnail = new THREE.Mesh(
    steppedSnailGeometry(HOUR_SNAIL.steps, hourSnailRadius, FEELER_DIR.hour, HOUR_SNAIL_OFFSET, th, 0.7),
    mats.polishedSteel,
  );
  hourSnail.position.set(REP_POS.hourSnail.x, REP_POS.hourSnail.y, S.s4);
  group.add(hourSnail);
  add('repeaterHourSnail', hourSnail, '시각 스네일',
    '12계단 달팽이 캠이다. 1시(가장 얕은 계단)부터 12시(가장 깊은 계단)까지 계단 깊이가 그대로 타종 수가 된다.',
    [16, -22, 20]);

  const quarterSnail = new THREE.Mesh(
    steppedSnailGeometry(QUARTER_SNAIL.steps, quarterSnailRadius, FEELER_DIR.quarter, QUARTER_SNAIL_OFFSET, th, 0.7),
    mats.polishedSteel,
  );
  quarterSnail.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s5);
  group.add(quarterSnail);
  add('repeaterQuarterSnail', quarterSnail, '쿼터 스네일',
    '4계단 달팽이 캠이다. 쿼터 아버에 동축으로 얹혀 1시간에 한 바퀴 돌며 지난 쿼터 수(0~3)를 계단 깊이로 기억한다.',
    [14, -16, 22]);

  const minuteSnail = new THREE.Mesh(
    steppedSnailGeometry(
      MINUTE_SNAIL.lobes * MINUTE_SNAIL.stepsPerLobe, minuteSnailRadius,
      FEELER_DIR.minute, MINUTE_SNAIL_OFFSET, th, 0.7,
    ),
    mats.polishedSteel,
  );
  minuteSnail.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s6);
  group.add(minuteSnail);
  add('repeaterMinuteSnail', minuteSnail, '미닛 스네일',
    '15계단 로브 4개가 한 바퀴에 반복되는 달팽이 캠이다. 쿼터 스네일과 동축이라 쿼터 안에서 지난 분(0~14)을 읽는다.',
    [10, -18, 24]);

  const surprisePiece = new THREE.Group();
  surprisePiece.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s7);
  const surpriseBlade = new THREE.Mesh(
    fingerGeometry(1.0, MINUTE_SNAIL.baseRadius + 0.3, 1.1, th, 0.6), mats.polishedSteel,
  );
  surprisePiece.add(surpriseBlade);
  group.add(surprisePiece);
  add('repeaterSurprisePiece', surprisePiece, '서프라이즈 피스',
    '미닛 스네일 위에 얹힌 소형 피스다. 쿼터가 넘어가는 순간 함께 튀어 14분 계단을 덮어, 경계 직전에 분 랙이 옛 값을 잘못 읽는 것을 막는다.',
    [8, -20, 26]);

  // ── 랙 3개 + 스프링 ──────────────────────────────────────────────────────
  const hourRack = makeRack(REP_POS.hourRack, REP_POS.hourSnail, S.s4, 'hour', mats);
  group.add(hourRack.mount);
  add('repeaterHourRack', hourRack.mount, '시 랙',
    '작동 시 시각 스네일에 떨어져 타종 수를 기억하는 랙이다. 톱니 12개가 개더링 팔레트에 한 타격당 하나씩 회수된다.',
    [18, -6, 20]);

  const quarterRack = makeRack(REP_POS.quarterRack, REP_POS.quarterArbor, S.s5, 'quarter', mats);
  group.add(quarterRack.mount);
  add('repeaterQuarterRack', quarterRack.mount, '쿼터 랙',
    '쿼터 스네일에 떨어져 딩동 2음을 몇 번 낼지 기억하는 랙이다. 톱니는 최대 3개다.', [4, -4, 22]);

  const minuteRack = makeRack(REP_POS.minuteRack, REP_POS.quarterArbor, S.s6, 'minute', mats);
  group.add(minuteRack.mount);
  add('repeaterMinuteRack', minuteRack.mount, '분 랙',
    '미닛 스네일에 떨어져 마지막 쿼터 이후의 분(0~14)을 기억하는 랙이다. 톱니 14개로 리피터에서 가장 촘촘하다.',
    [22, -3, 24]);

  const springSpecs: Array<[string, string, THREE.Vector2, number, [number, number, number]]> = [
    ['repeaterHourRackSpring', '시 랙 스프링', REP_POS.hourRack, S.s4, [20, -5, 20]],
    ['repeaterQuarterRackSpring', '쿼터 랙 스프링', REP_POS.quarterRack, S.s5, [3, -2, 22]],
    ['repeaterMinuteRackSpring', '분 랙 스프링', REP_POS.minuteRack, S.s6, [24, -2, 24]],
  ];
  for (const [id, nameKo, pos, z, ex] of springSpecs) {
    const spring = new THREE.Mesh(bladeSpringGeometry(3.6, 0.5, th), mats.springSteel);
    spring.position.set(pos.x, pos.y + 1.7, z);
    spring.rotation.z = 0.5;
    group.add(spring);
    add(id, spring, nameKo,
      '랙을 스네일 계단에 눌러 붙이는 판스프링이다. 개더링 팔레트가 회수한 만큼 랙이 되돌아가도 항상 접촉을 유지한다.',
      ex);
  }

  // ── 개더링 팔레트 3개 ────────────────────────────────────────────────────
  const hourPallet = makePallet(REP_POS.hourPallet, S.s4, mats);
  const quarterPallet = makePallet(REP_POS.quarterPallet, S.s5, mats);
  const minutePallet = makePallet(REP_POS.minutePallet, S.s6, mats);
  group.add(hourPallet, quarterPallet, minutePallet);
  add('repeaterHourPallet', hourPallet, '시 개더링 팔레트',
    '타격 한 번마다 정확히 한 바퀴 돌며 시 랙 톱니를 하나씩 회수하는 팔레트다. 랙이 다 회수되면 타격이 멈춘다.',
    [28, -6, 20]);
  add('repeaterQuarterPallet', quarterPallet, '쿼터 개더링 팔레트',
    '쿼터 랙 톱니를 딩동 한 쌍마다 하나씩 회수하는 팔레트다.', [-6, -13, 22]);
  add('repeaterMinutePallet', minutePallet, '분 개더링 팔레트',
    '분 랙 톱니를 고음 한 타격마다 하나씩 회수하는 팔레트다.', [32, -12, 24]);

  // ── 슬라이드·트리거 레버·올-오어-나씽 피스 ───────────────────────────────
  const slide = makeLever(REP_POS.slide, S.s8, 9.0, mats.leverSteel, (200 * Math.PI) / 180);
  group.add(slide.mount);
  add('repeaterSlide', slide.mount, '리피터 슬라이드',
    '패널의 미닛 리피터 버튼이 미는 작동 슬라이드다. 끝까지 밀어야 타격 트레인이 풀리고, 타격이 진행되는 동안 서서히 제자리로 돌아온다.',
    [34, -14, 26]);

  const triggerLever = makeLever(REP_POS.trigger, S.s8, 7.0, mats.leverSteel, (160 * Math.PI) / 180);
  group.add(triggerLever.mount);
  add('repeaterTriggerLever', triggerLever.mount, '리피터 트리거 레버',
    '슬라이드의 움직임을 랙 3개와 개더링 트레인으로 분배하는 레버다.', [26, -28, 26]);

  const allOrNothing = makeLever(REP_POS.allOrNothing, S.s8, 5.0, mats.leverSteel, Math.PI / 2);
  group.add(allOrNothing.mount);
  add('repeaterAllOrNothing', allOrNothing.mount, '올-오어-나씽 피스',
    '슬라이드를 끝까지 밀지 않으면 타격 트레인을 붙잡아 아예 울리지 않게 하는 안전 장치다. 절반만 밀어 시각을 잘못 알리는 일을 원천적으로 막는다.',
    [18, -24, 26]);

  const hardware: HardwareSpec[] = [
    // 회전 아버 7개(구동·쿼터·시 이송·시 스네일·팔레트 3)와 상하 보석.
    ...arborJewels(
      {
        repeaterDriveWheel: REP_POS.drive, repeaterQuarterArborWheel: REP_POS.quarterArbor,
        repeaterHourIndexWheel: REP_POS.hourIndex, repeaterHourSnail: REP_POS.hourSnail,
        repeaterHourPallet: REP_POS.hourPallet, repeaterQuarterPallet: REP_POS.quarterPallet,
        repeaterMinutePallet: REP_POS.minutePallet,
      },
      S.s1 + REP_THICKNESS, S.s8 - REP_THICKNESS,
    ),
    // 랙 3개·슬라이드·트리거 레버·올오어나씽 피벗 고정 나사.
    ...pivotScrews(
      parts,
      ['repeaterHourRack', 'repeaterQuarterRack', 'repeaterMinuteRack',
        'repeaterSlide', 'repeaterTriggerLever', 'repeaterAllOrNothing'],
      REP_THICKNESS / 2,
    ),
  ];

  return {
    group, parts,
    driveWheel, quarterArborWheel,
    hourIndexPinion, hourIndexWheel, hourIndexFinger, hourStar,
    hourSnail, quarterSnail, minuteSnail, surprisePiece,
    hourRack: hourRack.driven,
    quarterRack: quarterRack.driven,
    minuteRack: minuteRack.driven,
    hourPallet, quarterPallet, minutePallet,
    slide: slide.driven,
    triggerLever: triggerLever.driven,
    allOrNothing: allOrNothing.driven,
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 9. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/**
 * 리피터 기구를 모션 웍스 그래프에 얹는다.
 * 시간 기준이 같은 "오너 도시 벽시계 시:분:초"라 스네일이 바늘과 정확히 같은 시각을 가리킨다.
 */
export function registerRepeater(graph: MechanismGraph, handle: RepeaterHandle): void {
  const ids = REP_IDS;
  const t = REP_TEETH;

  graph.add(new GearNode({
    id: ids.driveWheel,
    driverId: MOTION_WORKS_IDS.cannonPinion,
    driverTeeth: MOTION_WORKS_TEETH.cannonPinion,
    teeth: t.drive,
    coaxial: true,
    object: handle.driveWheel,
  }));
  graph.add(new GearNode({
    id: ids.quarterArbor,
    driverId: ids.driveWheel,
    driverTeeth: t.drive,
    teeth: t.quarterArbor,
    theta: THETA_DRIVE_TO_QUARTER,
    object: handle.quarterArborWheel,
  }));

  graph.add(new GearNode({
    id: ids.hourIndexPinion,
    driverId: ids.quarterArbor,
    driverTeeth: t.quarterArbor,
    teeth: t.hourIndexPinion,
    coaxial: true,
    object: handle.hourIndexPinion,
  }));
  graph.add(new GearNode({
    id: ids.hourIndexWheel,
    driverId: ids.hourIndexPinion,
    driverTeeth: t.hourIndexPinion,
    teeth: t.hourIndexWheel,
    theta: THETA_QUARTER_TO_INDEX,
    object: handle.hourIndexWheel,
  }));
  graph.add(new GearNode({
    id: ids.hourIndexFinger,
    driverId: ids.hourIndexWheel,
    driverTeeth: t.hourIndexWheel,
    teeth: t.hourIndexWheel,
    coaxial: true,
    object: handle.hourIndexFinger,
  }));

  // 시각 스네일 스타: 12시간 위상(아워 휠)의 12스텝 양자화 = 이송 핑거가 매시 한 칸 미는 결과.
  graph.add(new JumperNode({
    id: ids.hourStar,
    driverId: MOTION_WORKS_IDS.hourWheel,
    steps: HOUR_SNAIL.steps,
    direction: -1,
    jumpWindow: HOUR_STAR_JUMP,
    offset: HOUR_STAR_OFFSET,
    object: handle.hourStar,
  }));
  graph.add(new GearNode({
    id: ids.hourSnail,
    driverId: ids.hourStar,
    driverTeeth: t.hourStar,
    teeth: t.hourStar,
    coaxial: true,
    object: handle.hourSnail,
  }));

  graph.add(new GearNode({
    id: ids.quarterSnail,
    driverId: ids.quarterArbor,
    driverTeeth: t.quarterArbor,
    teeth: t.quarterArbor,
    coaxial: true,
    object: handle.quarterSnail,
  }));
  graph.add(new GearNode({
    id: ids.minuteSnail,
    driverId: ids.quarterArbor,
    driverTeeth: t.quarterArbor,
    teeth: t.quarterArbor,
    coaxial: true,
    object: handle.minuteSnail,
  }));

  // 스네일 읽기(랙이 낙하했을 때의 각변위). 표시·트리거 값의 출처다.
  graph.add(new SnailRackNode({
    id: ids.hourSnailRack,
    driverId: ids.hourStar,
    steps: HOUR_SNAIL.steps,
    baseRadius: HOUR_SNAIL.baseRadius,
    dropPerStep: HOUR_SNAIL.dropPerStep,
    armLength: RACK_ARM,
    offset: HOUR_SNAIL_OFFSET,
  }));
  graph.add(new SnailRackNode({
    id: ids.quarterSnailRack,
    driverId: ids.quarterArbor,
    steps: QUARTER_SNAIL.steps,
    baseRadius: QUARTER_SNAIL.baseRadius,
    dropPerStep: QUARTER_SNAIL.dropPerStep,
    armLength: RACK_ARM,
    offset: QUARTER_SNAIL_OFFSET,
  }));
  graph.add(new LobedSnailRackNode({
    id: ids.minuteSnailRack,
    driverId: ids.quarterArbor,
    lobes: MINUTE_SNAIL.lobes,
    stepsPerLobe: MINUTE_SNAIL.stepsPerLobe,
    baseRadius: MINUTE_SNAIL.baseRadius,
    dropPerStep: MINUTE_SNAIL.dropPerStep,
    armLength: RACK_ARM,
    offset: MINUTE_SNAIL_OFFSET,
  }));

  // 서프라이즈 피스: 쿼터 경계 직전 2분에 걸쳐 다음 자리로 넘어간다.
  graph.add(new JumperNode({
    id: ids.surprise,
    driverId: ids.quarterArbor,
    steps: QUARTER_SNAIL.steps,
    jumpWindow: SURPRISE_JUMP,
    offset: QUARTER_ARBOR_PHASE,
    object: handle.surprisePiece,
  }));

  graph.add(new RepeaterRackNode({ id: ids.hourRack, section: 'hour', object: handle.hourRack }));
  graph.add(new RepeaterRackNode({ id: ids.quarterRack, section: 'quarter', object: handle.quarterRack }));
  graph.add(new RepeaterRackNode({ id: ids.minuteRack, section: 'minute', object: handle.minuteRack }));
  graph.add(new RepeaterPalletNode({ id: ids.hourPallet, section: 'hour', object: handle.hourPallet }));
  graph.add(new RepeaterPalletNode({ id: ids.quarterPallet, section: 'quarter', object: handle.quarterPallet }));
  graph.add(new RepeaterPalletNode({ id: ids.minutePallet, section: 'minute', object: handle.minutePallet }));

  graph.add(new RepeaterSlideLeverNode({ id: ids.slide, travel: -0.3, object: handle.slide }));
  graph.add(new RepeaterSlideLeverNode({ id: ids.trigger, travel: 0.26, object: handle.triggerLever }));
  graph.add(new RepeaterSlideLeverNode({
    id: ids.allOrNothing, travel: -0.24, allOrNothing: true, object: handle.allOrNothing,
  }));
}

// ────────────────────────────────────────────────────────────────────────────
// 10. 되읽기
// ────────────────────────────────────────────────────────────────────────────

/**
 * 스네일 3개가 가리키는 값을 그래프 출력에서 되읽는다.
 * 각 랙 각변위는 계단 수 × (계단 깊이 / 팔 길이)의 정확한 배수라 반올림이 안전하다.
 * 시 스네일만 계단 0이 1시라 +1을 한다(랙이 쉬는 자리에서 이미 톱니 하나만큼 물려 있다).
 */
export function readRepeaterSnails(out: ReadonlyMap<string, number>): RepeaterReading {
  const h = out.get(REP_IDS.hourSnailRack);
  const q = out.get(REP_IDS.quarterSnailRack);
  const m = out.get(REP_IDS.minuteSnailRack);
  if (h === undefined || q === undefined || m === undefined) {
    throw new Error('repeater: 그래프 출력에 스네일 랙 값이 없다');
  }
  return {
    hour: Math.round((h * RACK_ARM) / HOUR_SNAIL.dropPerStep) + 1,
    quarter: Math.round((q * RACK_ARM) / QUARTER_SNAIL.dropPerStep),
    minute: Math.round((m * RACK_ARM) / MINUTE_SNAIL.dropPerStep),
  };
}

/** 서프라이즈 피스가 앉아 있는 쿼터 칸(0~3). 점프 중이면 아직 출발 칸이다. */
export function readSurpriseStep(out: ReadonlyMap<string, number>): number {
  const a = out.get(REP_IDS.surprise);
  if (a === undefined) throw new Error('repeater: 그래프 출력에 서프라이즈 피스 값이 없다');
  const step = TWO_PI / QUARTER_SNAIL.steps;
  return Math.min(Math.floor((((a % TWO_PI) + TWO_PI) % TWO_PI) / step), QUARTER_SNAIL.steps - 1);
}
