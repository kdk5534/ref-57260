// 미닛 리피터의 스네일·랙·개더링 팔레트 기구를 조립하는 모듈(그룹 G).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  createFlatPartGeometry, slabGeometry, starWheelGeometry, fingerGeometry, jumperGeometry, bladeGeometry, BLADE_WIDTH,
} from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { tube } from '../../geometry/handWheel';
import { loopShape, unionShape } from '../../geometry/outlineUnion';
import {
  MechanismGraph, GearNode, JumperNode, LeverSpringNode, SnailRackNode, SourceNode, meshedAngle, smoothStep,
  requireInput, type EvalContext, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import {
  MOTION_WORKS_IDS, MOTION_WORKS_TEETH, HOUR_WHEEL_PHASE,
} from './motionWorks';
import {
  arborBore, overhungArbors, springPins, studAxles, studScrews, BRIDGE_FACES, CENTER_ARBOR_RADIUS, SLEEVE_GAP, type HardwareSpec,
} from './hardware';
import type { Loop, Pt } from './planarContact';
import { HOOK_OPEN, SECTIONS, STRIKE_IDS, type StrikeCounts, type StrikeDrive, type StrikeSection } from './strikePlan';
import {
  guardStarOutline, palletContact, palletOutline, rackContact, rackLayout, rackShape, rackSpring, ratchetLoops, snailEdgeShift,
  HOUR_SNAIL, MINUTE_SNAIL, QUARTER_SNAIL, RACK_BEAK_TIP, type RackLayout,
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

/** 훅이 열린 뒤 흐른 시간(초). 소네리는 드럼이 서기 직전에 드럼의 캠이, 리피터는 트리거가 연다. */
const sinceDrop = ({ quarter, sinceTrigger, struck, fallen }: StrikeDrive): number => (
  quarter === null ? sinceTrigger - REPEATER_DROP : struck - fallen.drum + HOOK_OPEN.from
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

/** 시 이송 피니언·휠의 모듈(mm). */
export const REP_MODULE = 0.5;
/** 구동 휠 ↔ 쿼터 아버 휠의 모듈(mm). 쿼터 아버를 센터에 가까이 두어 바깥쪽에 랙과 팔레트가 설 자리를 낸다. */
export const REP_DRIVE_MODULE = 0.35;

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

const DEG = Math.PI / 180;

// 아래 방향각(°)은 부품 25개를 층별 원·캡슐로 놓고 서로의 틈이 가장 넓은 배치를 탐색해 얻은 값이다(Q8f).
const P_DRIVE = new THREE.Vector2(0, 0);
/** 축간거리 11.9 = (34 + 34) × 0.35 / 2. */
const P_QUARTER = polar(P_DRIVE, ((REP_TEETH.drive + REP_TEETH.quarterArbor) * REP_DRIVE_MODULE) / 2, -47);
/** 축간거리 8.0 = (16 + 16) × 0.5 / 2. */
const P_HOUR_INDEX = polar(P_QUARTER, ((REP_TEETH.hourIndexPinion + REP_TEETH.hourIndexWheel) * REP_MODULE) / 2, -132);
/** 이송 핑거 도달 4.6 + 시 스타 이끝 4.0. */
export const HOUR_INDEX_REACH = 4.6;
export const HOUR_STAR_TIP = 4.0;
const P_HOUR_SNAIL = polar(P_HOUR_INDEX, HOUR_INDEX_REACH + HOUR_STAR_TIP, -102);

const pt = (v: THREE.Vector2): Pt => [v.x, v.y];
const vec = ([x, y]: Pt): THREE.Vector2 => new THREE.Vector2(x, y);
/** 랙 셋의 자리. 개더링 팔레트는 타격 트레인의 시·쿼터·분 축에 실린다. */
export const RACKS: Readonly<Record<StrikeSection, RackLayout>> = {
  hour: rackLayout('hour', pt(P_HOUR_SNAIL)), quarter: rackLayout('quarter', pt(P_QUARTER)), minute: rackLayout('minute', pt(P_QUARTER)),
};

/** 시 스타 점퍼가 스타를 누르는 방향(°, 스타 중심 → 점퍼 피벗)과 피벗 거리. 피벗 나사 머리가 스네일(반지름 7.0) 밖에 선다. */
const HOUR_JUMPER_DEG = -90;
const HOUR_JUMPER_DISTANCE = HOUR_SNAIL.baseRadius + 0.8;

export const REP_POS = {
  drive: P_DRIVE,
  quarterArbor: P_QUARTER,
  hourIndex: P_HOUR_INDEX,
  hourSnail: P_HOUR_SNAIL,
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

const THETA_DRIVE_TO_QUARTER = angleBetween(P_DRIVE, P_QUARTER);
const THETA_QUARTER_TO_INDEX = angleBetween(P_QUARTER, P_HOUR_INDEX);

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

// ────────────────────────────────────────────────────────────────────────────
// 5. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

/**
 * 계단형 스네일 원판.
 * 랙이 feelerDir 방향에서 읽으므로, 로컬 각도 α에 오는 칸은
 * (feelerDir − offset − α)를 divisions로 나눈 칸이다 — 노드의 stepIndex와 같은 식이다. edgeShift(i)는 칸 i가 시작하는
 * 모서리를 반시계로 당기는 각이다.
 */
export function steppedSnailGeometry(
  divisions: number, radiusOf: (division: number) => number,
  feelerDir: number, offset: number, thickness: number, bore: number, edgeShift: (division: number) => number = () => 0,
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
  return createFlatPartGeometry(shape, thickness, { bore });
}

function makeRepeaterGear(
  teeth: number, thickness: number, mat: THREE.Material, bore = 0, module: number = REP_MODULE,
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module, teeth, thickness, boreRadius: bore, spokes: 0,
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
  const lever = new THREE.Mesh(jumperGeometry(armLength, REP_THICKNESS, 0.42), mat);
  lever.rotation.z = -Math.PI / 2;
  p.driven.add(lever);
  return p;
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
  hourSnail: THREE.Mesh;
  quarterSnail: THREE.Mesh;
  minuteSnail: THREE.Mesh;
  surprisePiece: THREE.Group;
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
  const hourIndexPinion = makeRepeaterGear(REP_TEETH.hourIndexPinion, th, mats.pinion, REP_ARBOR_BORE);
  hourIndexPinion.position.set(REP_POS.quarterArbor.x, REP_POS.quarterArbor.y, S.s2);
  group.add(hourIndexPinion);
  add('repeaterHourIndexPinion', hourIndexPinion, '시 이송 피니언',
    '쿼터 아버와 동축인 16날 피니언이다. 시 이송 휠로 회전을 넘겨 방향을 되돌린다.', [14, -14, 18]);

  const hourIndexWheel = makeRepeaterGear(REP_TEETH.hourIndexWheel, th, mats.wheel, REP_ARBOR_BORE);
  hourIndexWheel.position.set(REP_POS.hourIndex.x, REP_POS.hourIndex.y, S.s2);
  group.add(hourIndexWheel);
  add('repeaterHourIndexWheel', hourIndexWheel, '시 이송 휠',
    '1시간에 한 바퀴 도는 16날 휠이다. 여기 박힌 핑거가 시각 스네일 스타를 매시 정각에 한 칸씩 민다.',
    [20, -12, 18]);

  const hourIndexFinger = new THREE.Mesh(
    fingerGeometry(1.1, HOUR_INDEX_REACH, 0.85, th, REP_ARBOR_BORE), mats.leverSteel,
  );
  hourIndexFinger.position.set(REP_POS.hourIndex.x, REP_POS.hourIndex.y, S.s3);
  group.add(hourIndexFinger);
  add('repeaterHourIndexFinger', hourIndexFinger, '시 이송 핑거',
    '시 이송 휠에 리벳으로 박힌 이송 핑거다. 정각마다 12치 스타를 한 칸 밀어 시각 스네일을 넘긴다.',
    [22, -13, 18]);

  // 스타는 30° 칸으로만 서므로, 이골 하나가 점퍼 쪽을 보게 돌려 깎으면 어느 칸에서나 점퍼 코가 골에 앉는다.
  const hourStar = new THREE.Mesh(
    starWheelGeometry(REP_TEETH.hourStar, HOUR_STAR_TIP, HOUR_STAR_TIP - 1.5, th, REP_ARBOR_BORE)
      .rotateZ(HOUR_JUMPER_DEG * DEG),
    mats.steelWheel,
  );
  hourStar.position.set(REP_POS.hourSnail.x, REP_POS.hourSnail.y, S.s3);
  group.add(hourStar);
  add('repeaterHourStar', hourStar, '시각 스네일 스타',
    '시각 스네일을 이고 있는 12치 스타 휠이다. 정각마다 한 칸씩 튀어 스네일이 항상 정확한 시(時) 계단을 랙 앞에 둔다.',
    [16, -20, 18]);

  const jumperPos = polar(REP_POS.hourSnail, HOUR_JUMPER_DISTANCE, HOUR_JUMPER_DEG);
  const jumperRest = angleBetween(jumperPos, REP_POS.hourSnail);
  const hourJumper = makeLever(jumperPos, S.s3, HOUR_JUMPER_DISTANCE - 2.9, mats.leverSteel, jumperRest).mount;
  // 판스프링은 피벗 눈 바깥(-76°)에서 뻗는다.
  const hourJumperSpring = new THREE.Mesh(bladeGeometry(3.0, BLADE_WIDTH, th), mats.springSteel);
  hourJumperSpring.rotation.z = -76 * DEG - jumperRest;
  hourJumperSpring.position.set(1.2 * Math.cos(hourJumperSpring.rotation.z), 1.2 * Math.sin(hourJumperSpring.rotation.z), 0);
  hourJumper.add(hourJumperSpring);
  group.add(hourJumper);
  add('repeaterHourStarJumper', hourJumper, '시각 스타 점퍼',
    '12치 스타의 골을 눌러 스네일을 한 칸에 정확히 세우는 점퍼와 판스프링이다. 스네일이 계단 중간에 서는 것을 막는다.',
    [12, -22, 18]);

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

  const quarterSnail = new THREE.Mesh(
    steppedSnailGeometry(
      QUARTER_SNAIL.steps, quarterSnailRadius, rackContact('quarter'), QUARTER_SNAIL_OFFSET, th, REP_ARBOR_BORE,
      (i) => snailEdgeShift('quarter', i, quarterSnailRadius(Math.max(0, i - 1))),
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
      (i) => snailEdgeShift('minute', i % MINUTE_SNAIL.stepsPerLobe, minuteSnailRadius(Math.max(0, i - 1))),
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
    fingerGeometry(1.0, MINUTE_SNAIL.baseRadius + 0.3, 1.1, th, REP_ARBOR_BORE), mats.polishedSteel,
  );
  surprisePiece.add(surpriseBlade);
  group.add(surprisePiece);
  add('repeaterSurprisePiece', surprisePiece, '서프라이즈 피스',
    '미닛 스네일 위에 얹힌 소형 피스다. 쿼터가 넘어가는 순간 함께 튀어 14분 계단을 덮어, 경계 직전에 분 랙이 옛 값을 잘못 읽는 것을 막는다.',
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
    '쿼터 스네일에 떨어져 딩동 2음을 몇 번 낼지 기억하는 랙이다. 톱니는 최대 3개다.', [4, -4, 22]);

  const minuteRack = makeRack('minute', mats);
  group.add(minuteRack.mount);
  add('repeaterMinuteRack', minuteRack.mount, '분 랙',
    '미닛 스네일에 떨어져 마지막 쿼터 이후의 분(0~14)을 기억하는 랙이다. 톱니 14개로 리피터에서 가장 촘촘하다.',
    [22, -3, 24]);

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
      parts, ['repeaterHourRackSpring', 'repeaterQuarterRackSpring', 'repeaterMinuteRackSpring'],
      REP_THICKNESS / 2, BRIDGE_FACES.repeaterPlate[1],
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
    armLength: RACKS.hour.arm,
    offset: HOUR_SNAIL_OFFSET,
  }));
  graph.add(new SnailRackNode({
    id: ids.quarterSnailRack,
    driverId: ids.quarterArbor,
    steps: QUARTER_SNAIL.steps,
    baseRadius: QUARTER_SNAIL.baseRadius,
    dropPerStep: QUARTER_SNAIL.dropPerStep,
    armLength: RACKS.quarter.arm,
    offset: QUARTER_SNAIL_OFFSET,
  }));
  graph.add(new LobedSnailRackNode({
    id: ids.minuteSnailRack,
    driverId: ids.quarterArbor,
    lobes: MINUTE_SNAIL.lobes,
    stepsPerLobe: MINUTE_SNAIL.stepsPerLobe,
    baseRadius: MINUTE_SNAIL.baseRadius,
    dropPerStep: MINUTE_SNAIL.dropPerStep,
    armLength: RACKS.minute.arm,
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

/** 서프라이즈 피스가 앉아 있는 쿼터 칸(0~3). 점프 중이면 아직 출발 칸이다. */
export function readSurpriseStep(out: ReadonlyMap<string, number>): number {
  const a = out.get(REP_IDS.surprise);
  if (a === undefined) throw new Error('repeater: 그래프 출력에 서프라이즈 피스 값이 없다');
  // 누적각이라 칸 경계에 앉은 값이 반올림으로 살짝 모자랄 수 있다.
  const step = Math.floor((a / TWO_PI) * QUARTER_SNAIL.steps + 1e-6);
  return ((step % QUARTER_SNAIL.steps) + QUARTER_SNAIL.steps) % QUARTER_SNAIL.steps;
}
