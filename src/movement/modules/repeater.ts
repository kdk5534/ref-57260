// 미닛 리피터의 스네일·랙·개더링 팔레트 기구를 조립하는 모듈(그룹 G).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  createFlatPartGeometry, slabGeometry, starWheelGeometry, bladeGeometry, BLADE_WIDTH, PIVOT_HOLE_RADIUS,
} from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { tube } from '../../geometry/handWheel';
import { discLoop, loopShape, unionShape } from '../../geometry/outlineUnion';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import {
  MechanismGraph, GearNode, LeverSpringNode, SnailRackNode, SolvedLeverNode, SourceNode, meshedAngle, smoothStep,
  requireInput, type EvalContext, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import { MOTION_WORKS_IDS, MOTION_WORKS_TEETH } from './motionWorks';
import {
  arborBore, overhungArbors, springPins, studAxles, studScrews, BRIDGE_FACES, CENTER_ARBOR_RADIUS, SLEEVE_GAP, type HardwareSpec,
} from './hardware';
import {
  HOUR_AXIS, HOUR_EDGE, HOUR_FINGER_ANGLE, HOUR_JUMPER, HOUR_JUMPER_SPRING, HOUR_STAR, hourFingerLoop, hourIndexAt, REP_DRIVE_MODULE, REP_MODULE, REP_TEETH,
  SURPRISE_PIN, SURPRISE_PINS, surpriseCovers, surpriseLoops, surpriseSlot,
} from './hourIndex';
import { jumperLoops, StarJumperNode } from './indexWorks';
import { turn, type Loop, type Pt } from './planarContact';
import { sideBlade } from './sideSpring';
import { HOOK_OPEN, SECTIONS, STRIKE_IDS, type StrikeCounts, type StrikeDrive, type StrikeSection } from './strikePlan';
import {
  BEAK_BLADE, beakFlex, beakParts, guardStarOutline, palletContact, palletOutline, rackContact, rackLayout, rackShape, rackSpring, ratchetLoops, snailEdgeShift,
  type BladeSection, HOUR_SNAIL, MINUTE_SNAIL, QUARTER_SNAIL, RACK_BEAK_TIP, type RackLayout,
} from './strikeRacks';

const TWO_PI = Math.PI * 2;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 스네일 읽기 → 타격 트레인의 운행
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

/** 세 랙이 떨어진 톱니 수만큼 시 → 쿼터 → 분 축이 도는 운행. 드럼은 잠긴 채다. */
export const repeaterRun = (r: RepeaterReading): StrikeCounts => ({ drum: 0, hour: r.hour, quarter: r.quarter, minute: r.minute });

/** 훅이 열린 랙이 스네일로 낙하하는 시간(초). */
export const FALL_SECONDS = 0.08;

/** 올-오어-나씽 피스가 통과시키는 최소 슬라이드 조작량. */
export const ALL_OR_NOTHING_MIN = 0.9;

/** 슬라이드 조작량으로 리피터가 발동하는지 판정한다. 불완전 조작이면 차단이다. */
export function repeaterArmed(slidePush: number): boolean {
  return slidePush >= ALL_OR_NOTHING_MIN;
}

/** 손가락이 슬라이드를 끝까지 미는 시간, 누르고 있는 시간, 스프링에 밀려 돌아오는 시간(초). */
const SLIDE_SECONDS = { push: 0.15, hold: 0.1, back: 0.3 } as const;
/** 슬라이드 조작량(0~1)의 시간 곡선. */
export function slideAt(t: number): number {
  const { push, hold, back } = SLIDE_SECONDS;
  return clamp01(Math.min(t / push, 1 - (t - push - hold) / back));
}
/** 갈고리가 놓은 트리거가 튀어 훅을 다 들 때까지(초). */
export const TRIGGER_SNAP = 0.02;
/** 슬라이드를 누르기 시작한 때부터 훅 셋이 모두 열릴 때까지(초). */
export const REPEATER_DROP = SLIDE_SECONDS.push * ALL_OR_NOTHING_MIN + TRIGGER_SNAP;

const driveOf = (ctx: EvalContext): StrikeDrive => ctx.state.strike as StrikeDrive;

// ────────────────────────────────────────────────────────────────────────────
// 2. 노드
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
  /** 정각 앞에서 첫 계단을 앞당겨 덮는 서프라이즈 피스의 노드. */
  surpriseId?: string;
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
  private readonly surpriseId?: string;

  constructor(o: LobedSnailRackOptions) {
    this.id = o.id;
    this.driverId = o.driverId;
    this.surpriseId = o.surpriseId;
    this.inputs = [o.driverId, ...(o.surpriseId ? [o.surpriseId] : [])];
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
    const ahead = TWO_PI - ((((cam - this.offset) % TWO_PI) + TWO_PI) % TWO_PI);
    if (this.surpriseId && surpriseCovers(requireInput(ctx, this.surpriseId, this.id) - cam, ahead)) return 0;
    return (this.baseRadius - this.radiusAt(cam)) / this.armLength;
  }
}

/** 훅이 열린 뒤 흐른 시간(초). 소네리는 드럼이 서기 직전에 드럼의 캠이, 리피터는 트리거가, 차임 알람은 알람 드럼의 돌기가 연다. */
const sinceDrop = ({ quarter, sinceTrigger, sinceCall, struck, fallen }: StrikeDrive): number => (
  Math.max(sinceCall ?? 0, quarter === null ? sinceTrigger - REPEATER_DROP : struck - fallen.drum + HOOK_OPEN.from)
);

/**
 * 랙 레버 각도(떨어진 쪽 +).
 * 떨어진 톱니 수는 트리거 순간 스네일에서 읽어 굳힌 값(실물에서 랙이 스네일에 떨어져 값을 "기억"하는 것)이고,
 * 팔레트가 돈 만큼 한 톱니씩 되돌아온다. 입력 간선이 없는 순수 상태 노드다.
 */
export class RackNode implements MechanismNode {
  readonly inputs: readonly string[] = [];
  private readonly section: StrikeSection;
  private readonly tooth: number;
  private readonly gathered: (s: number) => number;

  constructor(readonly id: string, rack: RackLayout, readonly object?: THREE.Object3D) {
    this.section = rack.section;
    this.tooth = rack.tooth;
    this.gathered = palletContact(rack).gathered;
  }

  evaluate(ctx: EvalContext): number {
    const drive = driveOf(ctx);
    const { fallen, gathered } = drive;
    const steps = gathered[this.section];
    const whole = Math.floor(steps);
    const left = fallen[this.section] - whole - this.gathered(steps - whole);
    return this.tooth * Math.max(0, left) * smoothStep(clamp01(sinceDrop(drive) / FALL_SECONDS));
  }
}

/** 정각 앞에 떨어진 랙이 다 올라오지 않아 서프라이즈 피스의 앞을 막고 있는지. 스타가 튄 뒤에 떨어진 랙은 쿼터를 0으로 읽는다. */
const heldByRacks = (ctx: EvalContext): boolean => {
  const { fallen, gathered } = driveOf(ctx);
  return fallen.quarter === QUARTER_SNAIL.steps - 1 && SECTIONS.some((s) => fallen[s] - gathered[s] > 1e-6);
};
/** 쿼터 아버의 각에서 0시부터 돈 바퀴 수. */
const turnsOf = (arbor: number): number => (arbor - QUARTER_ARBOR_PHASE) / TWO_PI;

/** 이송 핑거와 점퍼가 넘기는 시 스타. 핑거는 쿼터 아버가 돌리므로 그 각에서 접촉을 푼다. */
class HourStarNode implements MechanismNode {
  readonly inputs: readonly string[];
  constructor(readonly id: string, arborId: string, readonly object: THREE.Object3D) {
    this.inputs = [arborId];
  }
  evaluate(ctx: EvalContext): number {
    return (TWO_PI / HOUR_STAR.teeth) * hourIndexAt(turnsOf(requireInput(ctx, this.inputs[0], this.id)), heldByRacks(ctx)).steps;
  }
}
/** 스네일의 홈에 밀려 쿼터 아버와 함께 돌다가, 튀는 스타에 밀려 앞서 나가는 서프라이즈 피스. 이송 피니언이 핀 둘로 매달려 있다. */
class SurpriseNode implements MechanismNode {
  readonly inputs: readonly string[];
  constructor(readonly id: string, arborId: string, starId: string, readonly object: THREE.Object3D) {
    this.inputs = [arborId, starId];
  }
  evaluate(ctx: EvalContext): number {
    const arbor = requireInput(ctx, this.inputs[0], this.id);
    return arbor + hourIndexAt(turnsOf(arbor), heldByRacks(ctx)).kick;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 배치 — 무브먼트 앞쪽 타격 층(z 9.64 ~ 11.36)
// ────────────────────────────────────────────────────────────────────────────

/**
 * 슬라이스 z(mm). 배럴 브릿지 윗면 9.55와 캘린더 층 사이의 앞쪽 타격 층 8장이다. 아래 3장(윗면 10.26)은
 * 요일·월·히브리 표시 휠 밑면(10.30) 밑으로도 지난다. 자세한 근거는 context-notes.md P8·Q8f 항목 참고.
 */
export const REP_SLICE = {
  s1: 9.73, s2: 9.95, s3: 10.17, s4: 10.39,
  s5: 10.61, s6: 10.83, s7: 11.05, s8: 11.27,
} as const;
export const REP_THICKNESS = 0.18;
/** 랙 훅과 래칫의 층. 쿼터·분 훅은 한 몸이고, 시 랙은 소네리 훅과 쁘띠 훅이 함께 붙잡는다. */
export const HOOK_Z = { quarter: REP_SLICE.s7, minute: REP_SLICE.s8, hour: 11.49, petite: 11.71 } as const;
/** 리피터 층 회전 아버의 보석 반지름(mm). */
export const REP_JEWEL_RADIUS = 0.8;
/** 쿼터 아버의 위 끝 z. 쿼터 릴리즈 캠(strikeLocks.ts, 두께 중심 12.72)의 윗면 바로 위다. 아래 끝은 리피터 플레이트 안에서 두 군데로 잡힌다. */
const REP_ARBOR_TOP_Z = 12.85;
/** 시 스네일 축의 위 끝 z. 야간 침묵 피니언(두께 중심 12.3)의 윗면 바로 위다. */
const HOUR_SNAIL_ARBOR_TOP_Z = 12.43;
export const REP_ARBOR_BORE = arborBore({ r: REP_JEWEL_RADIUS });

const vec = ([x, y]: Pt): THREE.Vector2 => new THREE.Vector2(x, y);
/** 랙 셋의 자리. 개더링 팔레트는 타격 트레인의 시·쿼터·분 축에 실린다. */
export const RACKS: Readonly<Record<StrikeSection, RackLayout>> = {
  hour: rackLayout('hour', HOUR_AXIS.star), quarter: rackLayout('quarter', HOUR_AXIS.quarter), minute: rackLayout('minute', HOUR_AXIS.quarter),
};

export const REP_POS = {
  drive: new THREE.Vector2(0, 0),
  quarterArbor: vec(HOUR_AXIS.quarter),
  hourIndex: vec(HOUR_AXIS.index),
  hourSnail: vec(HOUR_AXIS.star),
  hourRack: vec(RACKS.hour.pivot),
  quarterRack: vec(RACKS.quarter.pivot),
  minuteRack: vec(RACKS.minute.pivot),
  hourPallet: vec(RACKS.hour.pallet),
  quarterPallet: vec(RACKS.quarter.pallet),
  minutePallet: vec(RACKS.minute.pallet),
} as const;

// ────────────────────────────────────────────────────────────────────────────
// 4. 위상 상수
// ────────────────────────────────────────────────────────────────────────────

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

const THETA_DRIVE_TO_QUARTER = angleBetween(REP_POS.drive, REP_POS.quarterArbor);
const THETA_QUARTER_TO_INDEX = angleBetween(REP_POS.quarterArbor, REP_POS.hourIndex);

/**
 * 구동 휠 각도 0(= 정각 12시)에서 쿼터 아버가 갖는 각도.
 * 캐논 피니언이 −2π·h이고 1:1 외치 물림이라 쿼터 아버는 이 값 + 2π·h로 정확히 반대 방향으로 돈다.
 */
export const QUARTER_ARBOR_PHASE = meshedAngle(
  0, REP_TEETH.drive, REP_TEETH.quarterArbor, THETA_DRIVE_TO_QUARTER,
);
/** 쿼터 아버에서 시각을 받는 알람 차동을 혼자 돌려 보는 시험대의 쿼터 아버. */
export function benchQuarterArbor(): SourceNode {
  return new SourceNode({ id: REP_IDS.quarterArbor, turnsPerHour: 1, phase: QUARTER_ARBOR_PHASE });
}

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

/** 시 스네일 마운트 위상. n시에 앉은 스타에서 핑거가 다음 이를 밀어 놓는 자리까지가 모두 같은 계단이다. */
export const HOUR_SNAIL_OFFSET = (HOUR_EDGE * Math.PI) / 6;

// ────────────────────────────────────────────────────────────────────────────
// 5. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

/**
 * 계단형 스네일 원판.
 * 랙이 feelerDir 방향에서 읽으므로, 로컬 각도 α에 오는 칸은
 * (feelerDir − offset − α)를 divisions로 나눈 칸이다 — 노드의 stepIndex와 같은 식이다. edgeShift(i)는 칸 i가 시작하는
 * 모서리를 반시계로 당기는 각이고, holes는 원판에 뚫는 홈이다.
 */
export function steppedSnailGeometry(
  divisions: number, radiusOf: (division: number) => number,
  feelerDir: number, offset: number, thickness: number, bore: number, edgeShift: (division: number) => number = () => 0,
  holes: readonly Loop[] = [],
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const delta = TWO_PI / divisions;
  const base = feelerDir - offset;
  const arcSamples = Math.max(2, Math.round(360 / divisions / 2));
  let first = true;
  for (let i = divisions - 1; i >= 0; i -= 1) {
    const r = radiusOf(i);
    const a0 = base - (i + 1) * delta + edgeShift((i + 1) % divisions);
    const a1 = base - i * delta + edgeShift(i);
    for (let s = 0; s <= arcSamples; s += 1) {
      const a = a0 + ((a1 - a0) * s) / arcSamples;
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      if (first) { shape.moveTo(x, y); first = false; } else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  shape.holes.push(...holes.map(loopShape));
  return createFlatPartGeometry(shape, thickness, { bore });
}

function makeRepeaterGear(
  teeth: number, thickness: number, mat: THREE.Material, bore = 0, module: number = REP_MODULE,
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module, teeth, thickness, boreRadius: bore, spokes: 0,
  }), mat);
}

/** 피벗 마운트 + 구동 그룹. 그래프 노드는 rotation.z를 통째로 덮어쓰므로 쉬는 자세는 바깥 마운트에 둔다. */
interface PivotedPart {
  mount: THREE.Group;
  driven: THREE.Group;
}

// ────────────────────────────────────────────────────────────────────────────
// 6. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const REP_IDS = {
  driveWheel: 'repDriveWheel',
  quarterArbor: 'repQuarterArbor',
  hourIndexPinion: 'repHourIndexPinion',
  hourIndexWheel: 'repHourIndexWheel',
  hourIndexFinger: 'repHourIndexFinger',
  hourStar: 'repHourStar',
  hourJumper: 'repHourStarJumper',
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
  hourJumper: THREE.Mesh;
  hourJumperSpring: THREE.Mesh;
  hourSnail: THREE.Mesh;
  quarterSnail: THREE.Mesh;
  minuteSnail: THREE.Mesh;
  surprisePiece: THREE.Mesh;
  /** 쿼터·분 랙의 팔 끝에서 휘는 부리(랙의 자식). */
  beaks: Readonly<Record<BladeSection, THREE.Mesh>>;
  /** 랙·레버 계열은 "쉬는 자세 마운트 + 구동 그룹" 2단이라 그래프가 도는 안쪽 그룹을 넘긴다. */
  hourRack: THREE.Group;
  quarterRack: THREE.Group;
  minuteRack: THREE.Group;
  /** 랙을 스네일로 미는 판스프링. */
  rackSprings: Readonly<Record<StrikeSection, THREE.Mesh>>;
  hourPallet: THREE.Group;
  quarterPallet: THREE.Group;
  minutePallet: THREE.Group;
  /** 쿼터·시 이송·시 스네일의 아버와 보석, 랙 3개의 스터드, 점퍼 피벗 나사. */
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

/**
 * 랙이 서는 층과, 허브에서 슬리브로 올라간 래칫이 차지하는 z(아래 면, 윗면)다. 시 래칫은 훅 두 층(소네리·쁘띠)에 걸치는데 살은 아래
 * 층에만 있어, 그 위에 캡 나사가 앉는다.
 */
const RACK_LAYERS: Readonly<Record<StrikeSection, { id: string; z: number; ratchet: readonly [number, number]; hub: number }>> = (() => {
  const S = REP_SLICE;
  const half = REP_THICKNESS / 2;
  return {
    hour: { id: 'repeaterHourRack', z: S.s4, ratchet: [HOOK_Z.hour - half, HOOK_Z.petite + half], hub: HOOK_Z.hour + half },
    quarter: { id: 'repeaterQuarterRack', z: S.s5, ratchet: [HOOK_Z.quarter - half, HOOK_Z.quarter + half], hub: HOOK_Z.quarter + half },
    minute: { id: 'repeaterMinuteRack', z: S.s6, ratchet: [HOOK_Z.minute - half, HOOK_Z.minute + half], hub: HOOK_Z.minute + half },
  };
})();
/** 쿼터 아버에 헐겁게 끼워지는 서프라이즈 피스와 이송 피니언의 구멍 반지름(mm). */
const SURPRISE_BORE = REP_JEWEL_RADIUS * ARBOR_BODY_RATIO + SLEEVE_GAP;
const RACK_POST_RADIUS = 0.4;
const RACK_BORE = RACK_POST_RADIUS + SLEEVE_GAP;
const RACK_SLEEVE = 0.7;

/** 랙의 스터드와 밑의 칼라, 캡 나사. */
function rackPost(section: StrikeSection): HardwareSpec[] {
  const { id, z, hub } = RACK_LAYERS[section];
  const [x, y] = RACKS[section].pivot;
  const face = BRIDGE_FACES.repeaterPlate[1];
  // 떨어진 시 랙이 분 랙의 스터드 바로 옆을 지나므로 그 칼라는 시 랙보다 위에서 시작한다.
  const collar = section === 'minute' ? REP_SLICE.s5 - REP_THICKNESS / 2 : face + 0.005;
  return [
    ...studAxles({ [id]: { x, y } }, face, hub + 0.02, RACK_POST_RADIUS),
    {
      kind: 'washer', owner: id, x, y, z: collar, rInner: RACK_POST_RADIUS, rOuter: RACK_SLEEVE,
      thickness: z - REP_THICKNESS / 2 - 0.02 - collar,
    },
  ];
}

/** 랙 판에 슬리브와 래칫을 이어 붙인 한 덩어리. 원점은 판의 가운데 높이다. */
function rackGeometry(section: StrikeSection): THREE.BufferGeometry {
  const rack = RACKS[section];
  const { z, ratchet: [bottom, top], hub } = RACK_LAYERS[section];
  const half = REP_THICKNESS / 2;
  const { rim, all } = ratchetLoops(rack);
  const cut = { bore: RACK_BORE, chamfer: RACK_BEAK_TIP / 4 };
  const pieces = [
    createFlatPartGeometry(rackShape(rack), REP_THICKNESS, cut),
    tube(RACK_BORE + 0.01, RACK_SLEEVE, half - 0.04, bottom - z + 0.04),
    slabGeometry(unionShape(all), bottom - z, hub - z, cut).rotateZ(-rack.rest),
  ];
  if (top > hub) pieces.push(slabGeometry(loopShape(rim), hub - z - 0.04, top - z, { chamfer: cut.chamfer }).rotateZ(-rack.rest));
  const geometry = mergeSolids(pieces);
  geometry.userData.boreRadius = RACK_BORE;
  return geometry;
}

function makeRack(section: StrikeSection, mats: WatchMaterials): PivotedPart {
  const rack = RACKS[section];
  const mount = new THREE.Group();
  mount.position.set(rack.pivot[0], rack.pivot[1], RACK_LAYERS[section].z);
  mount.rotation.z = rack.rest;
  // 그래프 값은 "떨어진 각"(양수)이다. 시계 방향으로 떨어지는 랙은 팔 축(X) 둘레로 뒤집어 달아 부호를 맞춘다.
  const flip = new THREE.Group();
  const driven = new THREE.Group();
  mount.add(flip.add(driven));
  const plate = rackGeometry(section);
  if (rack.side > 0) {
    flip.rotation.x = Math.PI;
    plate.rotateX(Math.PI);
  }
  driven.add(new THREE.Mesh(plate, mats.leverSteel));
  return { mount, driven };
}

/** 부리의 날이 랙의 판에서 떨어진 층. 서프라이즈 피스의 턱을 바로 짚는 쪽이고, 끝만 스네일의 층까지 두껍다. */
const BEAK_LAYER: Readonly<Record<BladeSection, number>> = {
  quarter: REP_SLICE.s4 - RACK_LAYERS.quarter.z, minute: REP_SLICE.s7 - RACK_LAYERS.minute.z,
};
/** 휘는 부리: 랙의 팔 끝에 핀으로 붙는 날. 원점은 뿌리이고 높이는 랙의 판 가운데다. */
function makeBeak(section: BladeSection, rack: PivotedPart, mats: WatchMaterials): THREE.Mesh {
  const { root, blade, pad, length } = beakParts(section);
  const half = REP_THICKNESS / 2;
  const at = BEAK_LAYER[section];
  const cut = { chamfer: RACK_BEAK_TIP / 4 };
  const pin = [at, -Math.sign(at) * (half + 0.03)].sort((a, b) => a - b);
  const beak = new THREE.Mesh(mergeSolids([
    slabGeometry(unionShape([blade, discLoop([0, 0], BEAK_BLADE.eye)]), at - half, at + half, cut),
    slabGeometry(loopShape(pad), Math.min(-half, at + half - 0.03), Math.max(half, at - half + 0.03), cut),
    slabGeometry(loopShape(discLoop([0, 0], BEAK_BLADE.pin)), pin[0], pin[1], cut),
  ]), mats.springSteel);
  beak.geometry.userData.blade = { length, width: BEAK_BLADE.width, thickness: REP_THICKNESS };
  beak.position.set(root[0], root[1], 0);
  // 분 랙의 구동 그룹은 뒤집혀 있어 부리도 되뒤집어 단다.
  const frame = new THREE.Group();
  if (RACKS[section].side > 0) frame.rotation.x = Math.PI;
  rack.driven.add(frame.add(beak));
  return beak;
}

/** 스네일 둘을 사이에 두고 핀 둘로 이은 서프라이즈 피스. 아래 판은 쿼터 부리를, 위 판은 분 부리를 받는다. 원점은 위 판의 가운데 높이다. */
function surpriseGeometry(): THREE.BufferGeometry {
  const { s2, s4, s7 } = REP_SLICE;
  const half = REP_THICKNESS / 2;
  const plate = (section: BladeSection, radius: number, z: number): THREE.BufferGeometry => slabGeometry(
    unionShape(surpriseLoops(rackContact(section) + snailEdgeShift(section, 0, radius), radius)), z - half - s7, z + half - s7,
    { bore: SURPRISE_BORE, chamfer: RACK_BEAK_TIP / 4 },
  );
  return mergeSolids([
    plate('quarter', QUARTER_SNAIL.baseRadius, s4), plate('minute', MINUTE_SNAIL.baseRadius, s7),
    ...SURPRISE_PINS.map((azimuth) => slabGeometry(
      loopShape(discLoop([SURPRISE_PIN.at * Math.cos(azimuth), SURPRISE_PIN.at * Math.sin(azimuth)], SURPRISE_PIN.radius)),
      s2 - half + 0.03 - s7, half - 0.03, { chamfer: 0.01 },
    )),
  ]).rotateZ(-QUARTER_ARBOR_PHASE);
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
  driveWheel.add(makeRepeaterGear(
    REP_TEETH.drive, th, mats.wheel, arborBore({ arborRadius: CENTER_ARBOR_RADIUS }), REP_DRIVE_MODULE,
  ));
  driveWheel.position.set(REP_POS.drive.x, REP_POS.drive.y, S.s1);
  group.add(driveWheel);
  add('repeaterDriveWheel', driveWheel, '리피터 구동 휠',
    '센터 아버(1시간 1회전)에 압입된 34날 휠이다. 캐논 피니언과 같은 축이라 스네일 계열 전체가 시각과 정확히 물려 돈다.',
    [0, 0, 20]);

  const quarterArborWheel = makeRepeaterGear(
    REP_TEETH.quarterArbor, th, mats.wheel, REP_ARBOR_BORE, REP_DRIVE_MODULE,
  );
  quarterArborWheel.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s1);
  group.add(quarterArborWheel);
  add('repeaterQuarterArborWheel', quarterArborWheel, '쿼터 아버 휠',
    '구동 휠과 1:1로 물려 1시간에 한 바퀴 도는 34날 휠이다. 쿼터 스네일과 미닛 스네일이 이 아버에 동축으로 얹힌다.',
    [12, -12, 20]);

  // ── 시 스네일 이송 계열 (쿼터 아버 → 이송 휠 → 12치 스타) ────────────────
  const hourIndexPinion = makeRepeaterGear(REP_TEETH.hourIndexPinion, th, mats.pinion, SURPRISE_BORE);
  hourIndexPinion.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s2);
  group.add(hourIndexPinion);
  add('repeaterHourIndexPinion', hourIndexPinion, '시 이송 피니언',
    '쿼터 아버에 헐겁게 끼워진 16날 피니언이다. 서프라이즈 피스와 핀 둘로 한 몸이라 스네일의 홈이 핀을 미는 만큼 따라 돌고, 시 이송 휠을 돌린다.', [14, -14, 18]);

  const hourIndexWheel = makeRepeaterGear(REP_TEETH.hourIndexWheel, th, mats.wheel, REP_ARBOR_BORE);
  hourIndexWheel.position.set(REP_POS.hourIndex.x, REP_POS.hourIndex.y, S.s2);
  group.add(hourIndexWheel);
  add('repeaterHourIndexWheel', hourIndexWheel, '시 이송 휠',
    '1시간에 한 바퀴 도는 16날 휠이다. 여기 박힌 핑거가 시각 스네일 스타를 매시 한 칸씩 민다. 스타가 튀면 핑거에 떠밀려 피니언과 서프라이즈 피스를 앞으로 보낸다.',
    [20, -12, 18]);

  const indexAtHour = meshedAngle(QUARTER_ARBOR_PHASE, REP_TEETH.hourIndexPinion, REP_TEETH.hourIndexWheel, THETA_QUARTER_TO_INDEX);
  const hourIndexFinger = new THREE.Mesh(
    createFlatPartGeometry(unionShape([discLoop([0, 0], 1.1), hourFingerLoop()]), th, { bore: REP_ARBOR_BORE }).rotateZ(HOUR_FINGER_ANGLE - indexAtHour),
    mats.leverSteel,
  );
  hourIndexFinger.position.set(REP_POS.hourIndex.x, REP_POS.hourIndex.y, S.s3);
  group.add(hourIndexFinger);
  add('repeaterHourIndexFinger', hourIndexFinger, '시 이송 핑거',
    '시 이송 휠에 리벳으로 박힌 이송 핑거다. 정각 1분 남짓 앞에서 12치 스타의 이에 닿아 밀기 시작하고, 정각 6초 앞에 점퍼가 이끝을 넘으면 스타가 튄다. 그때 뒤따라온 이가 핑거의 등을 때려 서프라이즈 피스를 내보낸다.',
    [22, -13, 18]);

  const hourStar = new THREE.Mesh(
    starWheelGeometry(HOUR_STAR.teeth, HOUR_STAR.tip, HOUR_STAR.root, th, REP_ARBOR_BORE).rotateZ(HOUR_JUMPER.seat), mats.steelWheel,
  );
  hourStar.position.set(REP_POS.hourSnail.x, REP_POS.hourSnail.y, S.s3);
  group.add(hourStar);
  add('repeaterHourStar', hourStar, '시각 스네일 스타',
    '시각 스네일을 이고 있는 12치 스타 휠이다. 이송 핑거가 반 칸 가까이 밀면 점퍼가 나머지를 당겨 정각 직전에 한 칸을 넘긴다. 떨어진 랙이 아직 올라오지 않았으면 다 올라올 때까지 기다렸다가 넘어간다.',
    [16, -20, 18]);

  const hourJumper = new THREE.Mesh(
    createFlatPartGeometry(unionShape(jumperLoops(HOUR_JUMPER)), th, { bore: PIVOT_HOLE_RADIUS }), mats.leverSteel,
  );
  hourJumper.position.set(HOUR_JUMPER.pivot[0], HOUR_JUMPER.pivot[1], S.s3);
  group.add(hourJumper);
  add('repeaterHourStarJumper', hourJumper, '시각 스타 점퍼',
    '12치 스타의 골을 눌러 스네일을 한 칸에 정확히 세우는 점퍼다. 부리가 이끝을 넘는 순간 스타를 다음 골까지 한 번에 당긴다.',
    [12, -22, 18]);
  const hourJumperSpring = sideBlade(HOUR_JUMPER_SPRING, mats.springSteel, th);
  hourJumperSpring.position.set(HOUR_JUMPER_SPRING.root[0], HOUR_JUMPER_SPRING.root[1], S.s3);
  group.add(hourJumperSpring);
  add('repeaterHourStarJumperSpring', hourJumperSpring, '시각 스타 점퍼 스프링',
    '점퍼를 스타의 골로 누르는 판스프링이다. 핑거가 스타를 미는 동안 휘어 두었던 힘으로 스타를 튀겨 야간 침묵 휠까지 함께 넘긴다.',
    [10, -26, 18]);

  // ── 스네일 3개 ───────────────────────────────────────────────────────────
  const hourSnail = new THREE.Mesh(
    steppedSnailGeometry(HOUR_SNAIL.steps, hourSnailRadius, rackContact('hour'), HOUR_SNAIL_OFFSET, th, REP_ARBOR_BORE),
    mats.polishedSteel,
  );
  hourSnail.position.set(REP_POS.hourSnail.x, REP_POS.hourSnail.y, S.s4);
  group.add(hourSnail);
  add('repeaterHourSnail', hourSnail, '시각 스네일',
    '12계단 달팽이 캠이다. 1시(가장 얕은 계단)부터 12시(가장 깊은 계단)까지 계단 깊이가 그대로 타종 수가 된다.',
    [16, -22, 20]);

  // 쿼터 아버에 박힌 두 스네일의 홈이 서프라이즈 피스의 핀을 밀고 간다.
  const slots = SURPRISE_PINS.map((azimuth) => surpriseSlot(azimuth).map((p) => turn(p, -QUARTER_ARBOR_PHASE)));
  const quarterSnail = new THREE.Mesh(
    steppedSnailGeometry(
      QUARTER_SNAIL.steps, quarterSnailRadius, rackContact('quarter'), QUARTER_SNAIL_OFFSET, th, REP_ARBOR_BORE,
      (i) => snailEdgeShift('quarter', i, quarterSnailRadius(Math.max(0, i - 1))), slots,
    ),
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
      rackContact('minute'), MINUTE_SNAIL_OFFSET, th, REP_ARBOR_BORE,
      (i) => snailEdgeShift('minute', i % MINUTE_SNAIL.stepsPerLobe, minuteSnailRadius(Math.max(0, i - 1))), slots,
    ),
    mats.polishedSteel,
  );
  minuteSnail.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s6);
  group.add(minuteSnail);
  add('repeaterMinuteSnail', minuteSnail, '미닛 스네일',
    '15계단 로브 4개가 한 바퀴에 반복되는 달팽이 캠이다. 쿼터 스네일과 동축이라 쿼터 안에서 지난 분(0~14)을 읽는다.',
    [10, -18, 24]);

  const surprisePiece = new THREE.Mesh(surpriseGeometry(), mats.polishedSteel);
  surprisePiece.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s7);
  group.add(surprisePiece);
  add('repeaterSurprisePiece', surprisePiece, '서프라이즈 피스',
    '쿼터·미닛 스네일을 사이에 두고 핀으로 이은 판 둘이다. 정각 6초 앞에 시 스타가 튀면 그 힘으로 3° 앞서 나가, 아직 45분과 14분을 가리키는 두 스네일의 깊은 계단을 0의 턱으로 덮는다. 그래서 언제 치더라도 새 시각에 지난 쿼터와 분이 붙지 않는다.',
    [8, -20, 26]);

  // ── 랙 3개 + 스프링 ──────────────────────────────────────────────────────
  const hourRack = makeRack('hour', mats);
  group.add(hourRack.mount);
  add('repeaterHourRack', hourRack.mount, '시 랙',
    '작동 시 시각 스네일에 떨어져 타종 수를 기억하는 랙이다. 톱니 12개가 개더링 팔레트에 한 타격당 하나씩 회수된다.',
    [18, -6, 20]);

  const quarterRack = makeRack('quarter', mats);
  group.add(quarterRack.mount);
  add('repeaterQuarterRack', quarterRack.mount, '쿼터 랙',
    '쿼터 스네일에 떨어져 딩동 2음을 몇 번 낼지 기억하는 랙이다. 톱니는 최대 3개다. 부리는 얇은 날이라, 치는 도중에 정각이 지나 스네일의 벽이 밀면 옆으로 휘며 견딘다.', [4, -4, 22]);

  const minuteRack = makeRack('minute', mats);
  group.add(minuteRack.mount);
  add('repeaterMinuteRack', minuteRack.mount, '분 랙',
    '미닛 스네일에 떨어져 마지막 쿼터 이후의 분(0~14)을 기억하는 랙이다. 톱니 14개로 리피터에서 가장 촘촘하다. 부리는 얇은 날이라, 치는 도중에 쿼터가 넘어가 스네일의 벽이 밀면 옆으로 휘며 견딘다.',
    [22, -3, 24]);

  const beaks = { quarter: makeBeak('quarter', quarterRack, mats), minute: makeBeak('minute', minuteRack, mats) };

  // 랙의 뒤꿈치를 밀어 부리를 스네일로 떨어뜨리는 스프링.
  const rackSprings = {} as Record<StrikeSection, THREE.Mesh>;
  const springSpecs: Array<[string, string, StrikeSection, number, [number, number, number]]> = [
    ['repeaterHourRackSpring', '시 랙 스프링', 'hour', S.s4, [20, -5, 20]],
    ['repeaterQuarterRackSpring', '쿼터 랙 스프링', 'quarter', S.s5, [3, -2, 22]],
    ['repeaterMinuteRackSpring', '분 랙 스프링', 'minute', S.s6, [24, -2, 24]],
  ];
  for (const [id, nameKo, section, z, ex] of springSpecs) {
    const { root, angle, length } = rackSpring(RACKS[section], BLADE_WIDTH);
    // 날의 가운데는 뒤꿈치에서 먼 쪽으로 휜다.
    const blade = bladeGeometry(length, BLADE_WIDTH, th);
    const spring = new THREE.Mesh(RACKS[section].side > 0 ? blade : blade.clone().rotateX(Math.PI), mats.springSteel);
    spring.position.set(root[0], root[1], z);
    spring.rotation.z = angle;
    group.add(spring);
    add(id, spring, nameKo,
      '랙의 뒤꿈치를 밀어 스네일 계단에 눌러 붙이는 판스프링이다. 개더링 팔레트가 회수한 만큼 랙이 되돌아가도 항상 접촉을 유지한다.',
      ex);
    rackSprings[section] = spring;
  }

  // ── 개더링 팔레트 3개 ────────────────────────────────────────────────────
  // 팔레트는 타격 트레인의 시·쿼터·분 축에 박혀 있다. 뒤 축의 팔레트에는 앞 랙이 막는 별이 앞 랙의 층마다 함께 실린다.
  const palletGroup = (rack: RackLayout, z: number, stars: ReadonlyArray<[Loop, number]>): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(rack.pallet[0], rack.pallet[1], z);
    for (const [outline, at] of [[palletOutline(rack), z] as const, ...stars]) {
      const plate = new THREE.Mesh(
        createFlatPartGeometry(loopShape(outline), th, { bore: REP_ARBOR_BORE, chamfer: RACK_BEAK_TIP / 4 }), mats.leverSteel,
      );
      plate.position.z = at - z;
      g.add(plate);
    }
    group.add(g);
    return g;
  };
  const hourPallet = palletGroup(RACKS.hour, S.s4, []);
  const quarterPallet = palletGroup(RACKS.quarter, S.s5, [[guardStarOutline(RACKS.hour, 'quarter'), S.s4]]);
  const minutePallet = palletGroup(
    RACKS.minute, S.s6, [[guardStarOutline(RACKS.hour, 'minute'), S.s4], [guardStarOutline(RACKS.quarter, 'minute'), S.s5]],
  );
  add('repeaterHourPallet', hourPallet, '시 개더링 팔레트',
    '타격 트레인의 시 축에 실린 세 갈래 팔레트다. 최저음을 한 번 칠 때마다 120° 돌며 시 랙의 톱니를 하나씩 거두고, 랙이 다 올라오면 갈래가 랙의 턱에 걸려 시 축이 잠긴다.',
    [28, -6, 20]);
  add('repeaterQuarterPallet', quarterPallet, '쿼터 개더링 팔레트',
    '딩동 한 쌍마다 쿼터 랙의 톱니를 하나씩 거두는 세 갈래 팔레트다. 밑에 붙은 별은 시 랙이 떨어져 있는 동안 그 테에 막혀, 시각을 다 친 뒤에야 쿼터가 시작된다.',
    [-6, -13, 22]);
  add('repeaterMinutePallet', minutePallet, '분 개더링 팔레트',
    '분 랙의 톱니를 한 타에 하나씩 거두는 여섯 갈래 팔레트다. 밑에 붙은 별 둘은 시 랙과 쿼터 랙이 모두 올라와야 풀린다.',
    [32, -12, 24]);

  const hardware: HardwareSpec[] = [
    // 쿼터·시 이송·시 스네일의 축은 리피터 플레이트에 선다. 구동 휠은 센터 아버(assembly.ts)에, 팔레트는 타격 트레인의 축에 끼운다.
    ...overhungArbors(
      {
        repeaterQuarterArborWheel: REP_POS.quarterArbor,
      },
      'repeaterPlate', BRIDGE_FACES.repeaterPlate[0], REP_ARBOR_TOP_Z, REP_JEWEL_RADIUS,
    ),
    // 시 이송 축은 핑거 바로 위에서 끝나 시 랙이 그 위를 지난다.
    ...overhungArbors(
      { repeaterHourIndexWheel: REP_POS.hourIndex }, 'repeaterPlate', BRIDGE_FACES.repeaterPlate[0], REP_SLICE.s3 + REP_THICKNESS / 2 + 0.02,
      REP_JEWEL_RADIUS,
    ),
    // 시 스네일의 축은 더 올라가 야간 침묵 피니언(소네리)을 싣는다.
    ...overhungArbors(
      { repeaterHourSnail: REP_POS.hourSnail }, 'repeaterPlate', BRIDGE_FACES.repeaterPlate[0], HOUR_SNAIL_ARBOR_TOP_Z, REP_JEWEL_RADIUS,
    ),
    // 랙은 래칫까지 꿰는 스터드를 돌고, 밑의 칼라와 위의 캡 나사가 높이를 잡는다.
    ...SECTIONS.flatMap((section) => rackPost(section)),
    ...studScrews(parts, ['repeaterHourStarJumper'], REP_THICKNESS / 2, BRIDGE_FACES.repeaterPlate[1]),
    ...springPins(
      parts, ['repeaterHourStarJumperSpring', 'repeaterHourRackSpring', 'repeaterQuarterRackSpring', 'repeaterMinuteRackSpring'],
      REP_THICKNESS / 2, BRIDGE_FACES.repeaterPlate[1],
    ),
  ];

  return {
    group, parts,
    driveWheel, quarterArborWheel,
    hourIndexPinion, hourIndexWheel, hourIndexFinger, hourStar, hourJumper, hourJumperSpring,
    hourSnail, quarterSnail, minuteSnail, surprisePiece, beaks,
    hourRack: hourRack.driven,
    quarterRack: quarterRack.driven,
    minuteRack: minuteRack.driven,
    rackSprings,
    hourPallet, quarterPallet, minutePallet,
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 7. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/**
 * 리피터 기구를 모션 웍스 그래프에 얹는다. 팔레트가 타격 트레인(registerStrikeWorks)의 축을 따라 돈다.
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

  graph.add(new HourStarNode(ids.hourStar, ids.quarterArbor, handle.hourStar));
  graph.add(new SurpriseNode(ids.surprise, ids.quarterArbor, ids.hourStar, handle.surprisePiece));
  graph.add(new StarJumperNode(ids.hourJumper, ids.hourStar, HOUR_JUMPER, handle.hourJumper));
  graph.add(new LeverSpringNode({
    id: `${ids.hourJumper}Spring`, leverId: ids.hourJumper, leverRest: 0, object: handle.hourJumperSpring, gain: HOUR_JUMPER_SPRING.gain,
  }));

  graph.add(new GearNode({
    id: ids.hourIndexPinion,
    driverId: ids.surprise,
    driverTeeth: t.hourIndexPinion,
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
    armLength: RACKS.hour.arm,
    offset: HOUR_SNAIL_OFFSET,
  }));
  graph.add(new LobedSnailRackNode({
    id: ids.quarterSnailRack,
    driverId: ids.quarterArbor,
    surpriseId: ids.surprise,
    lobes: 1,
    stepsPerLobe: QUARTER_SNAIL.steps,
    baseRadius: QUARTER_SNAIL.baseRadius,
    dropPerStep: QUARTER_SNAIL.dropPerStep,
    armLength: RACKS.quarter.arm,
    offset: QUARTER_SNAIL_OFFSET,
  }));
  graph.add(new LobedSnailRackNode({
    id: ids.minuteSnailRack,
    driverId: ids.quarterArbor,
    surpriseId: ids.surprise,
    lobes: MINUTE_SNAIL.lobes,
    stepsPerLobe: MINUTE_SNAIL.stepsPerLobe,
    baseRadius: MINUTE_SNAIL.baseRadius,
    dropPerStep: MINUTE_SNAIL.dropPerStep,
    armLength: RACKS.minute.arm,
    offset: MINUTE_SNAIL_OFFSET,
  }));

  // 랙은 스네일에서 읽은 만큼 떨어지고, 타격 트레인의 축에 실린 팔레트가 한 톱니씩 거둔다.
  const racks = [
    ['hour', ids.hourRack, handle.hourRack, ids.hourPallet, handle.hourPallet],
    ['quarter', ids.quarterRack, handle.quarterRack, ids.quarterPallet, handle.quarterPallet],
    ['minute', ids.minuteRack, handle.minuteRack, ids.minutePallet, handle.minutePallet],
  ] as const;
  for (const [section, rackId, rack, palletId, pallet] of racks) {
    graph.add(new RackNode(rackId, RACKS[section], rack));
    graph.add(new GearNode({
      id: palletId, driverId: STRIKE_IDS[section], driverTeeth: 1, teeth: 1, coaxial: true, object: pallet,
    }));
    const { rest, gain } = rackSpring(RACKS[section], BLADE_WIDTH);
    graph.add(new LeverSpringNode({ id: `${rackId}Spring`, leverId: rackId, leverRest: rest, object: handle.rackSprings[section], gain }));
  }

  // 떨어져 있는 쿼터·분 부리는 다가온 스네일의 벼랑에 밀려 휜다.
  for (const [section, rackId, lobes] of [['quarter', ids.quarterRack, 1], ['minute', ids.minuteRack, MINUTE_SNAIL.lobes]] as const) {
    graph.add(new SolvedLeverNode(`${rackId}Beak`, [rackId, ids.quarterArbor], handle.beaks[section], (fallen, arbor) => {
      const turns = turnsOf(arbor) * lobes;
      return -beakFlex(section, fallen, ((Math.round(turns) - turns) / lobes) * TWO_PI);
    }));
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 8. 되읽기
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
    hour: Math.round(h / RACKS.hour.tooth) + 1,
    quarter: Math.round(q / RACKS.quarter.tooth),
    minute: Math.round(m / RACKS.minute.tooth),
  };
}
