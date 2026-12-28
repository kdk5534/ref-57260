// 타격 배럴의 대기어와 원심 거버너, 릴리즈 레버, 모드 셀렉터, 야간 침묵 캠을 조립하는 그랑/쁘띠 소네리 모듈(그룹 G).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  armGeometry, bladeGeometry, camGeometry, weightArmGeometry, BLADE_WIDTH, PIVOT_HOLE_RADIUS,
} from '../../geometry/flatPart';
import {
  MechanismGraph, GearNode, StateLeverNode, CamFollowerNode, LeverSpringNode, followerAngle, followerEnvelopeProfile, meshedAngle,
  steppedCamProfile, smoothStep, type CamProfile, type EvalContext, type FollowerGeometry, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import { RACKS, REP_IDS, REP_POS, REP_SLICE, REP_THICKNESS, REP_ARBOR_BORE } from './repeater';
import { CROSSING, drumSecondsFor, type QuarterIndex, type StrikeCounts, type StrikeDrive } from './strikePlan';
import type { SonnerieMode, StrikeSequence } from '../../core/striking';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import {
  arborBore, overhungArbors, springPins, studAxles, studScrews, BRIDGE_FACES, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec,
} from './hardware';
import { jewelSeatZ } from '../hardware';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function polar(from: THREE.Vector2, distance: number, deg: number): THREE.Vector2 {
  const a = deg * DEG;
  return new THREE.Vector2(from.x + distance * Math.cos(a), from.y + distance * Math.sin(a));
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 소네리 시퀀스 → 타격 트레인의 운행 (타격 수의 단일 출처는 core/striking.ts)
// ────────────────────────────────────────────────────────────────────────────

/** 드럼은 그 쿼터의 멜로디만큼, 시 축은 시각 타종 수만큼 도는 운행. 시퀀스가 비어 있으면(침묵·야간 무음) null이다. */
export function sonnerieRun(sequences: readonly StrikeSequence[]): { run: StrikeCounts; quarter: QuarterIndex } | null {
  const melody = sequences.find((s) => s.kind !== 'hour');
  if (!melody) return null;
  const quarter = (melody.events.length / 4) as QuarterIndex;
  const hour = sequences.find((s) => s.kind === 'hour')?.events.length ?? 0;
  return { run: { drum: drumSecondsFor(quarter), hour, quarter: 0, minute: 0 }, quarter };
}

/** 그래프 state에 실을 타격 트레인의 상태와 소네리 모드. */
export function strikeGraphState(drive: StrikeDrive, mode: SonnerieMode): Record<string, unknown> {
  return { strike: drive, sonnerieMode: mode };
}

const driveOf = (ctx: EvalContext): StrikeDrive => ctx.state.strike as StrikeDrive;

// ────────────────────────────────────────────────────────────────────────────
// 2. 원심 거버너
// ────────────────────────────────────────────────────────────────────────────

/** 거버너 회전이 붙고 잦아드는 데 걸리는 시간(초). */
export const GOVERNOR_SPINUP = 0.35;

// 플라이(거버너) 증속단 잇수. 아래 SON_TEETH가 그대로 다시 쓴다.
const SON_TEETH_FLY_DRIVE = 60;
const SON_TEETH_FLY_PINION = 6;
const SON_TEETH_FLY_WHEEL = 48;
const SON_TEETH_GOVERNOR_PINION = 6;

/** 플라이 2단 증속비. 플라이 구동 휠(60) → 피니언(6) → 플라이 휠(48) → 거버너 피니언(6). */
export const FLY_RATIO =
  (SON_TEETH_FLY_DRIVE / SON_TEETH_FLY_PINION) * (SON_TEETH_FLY_WHEEL / SON_TEETH_GOVERNOR_PINION);
/** 웨이트가 완전히 접혔을 때의 팔 각도(rad). 벌어지면 0이 된다. */
export const GOVERNOR_FOLD = 1.15;
/** 웨이트 피벗이 거버너 중심에서 떨어진 거리와 팔 길이(mm). */
export const GOVERNOR_PIVOT_R = 1.3;
export const GOVERNOR_ARM = 1.9;
/** 웨이트가 완전히 벌어졌을 때 쓸고 지나가는 반지름(mm). */
export const GOVERNOR_SWEEP_RADIUS = GOVERNOR_PIVOT_R + GOVERNOR_ARM;

/** 거버너 회전 정도 0~1. 트레인이 풀리면 서서히 올라갔다가 멈추기 전에 내려온다(웨이트가 벌어지는 정도). */
export function governorLevel(d: StrikeDrive): number {
  const up = smoothStep(clamp01(d.running / GOVERNOR_SPINUP));
  const down = smoothStep(clamp01(d.remaining / GOVERNOR_SPINUP));
  return Math.min(up, down);
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 야간 침묵 캠 — 침묵 규칙의 단일 출처는 core/striking.ts와 같은 22:00~08:00
// ────────────────────────────────────────────────────────────────────────────

/** 야간 침묵 시작 시각(24시간제). core/striking.ts의 `hour >= 22`와 같은 값이다. */
export const NIGHT_SILENCE_START = 22;
/** 야간 침묵 해제 시각. core/striking.ts의 `hour < 8`과 같은 값이다. */
export const NIGHT_SILENCE_END = 8;

/** 그 시각이 야간 침묵 구간인지. striking.ts의 판정과 같은 식이다. */
export function nightSilenceAt(hourOfDay: number): boolean {
  const h = ((hourOfDay % 24) + 24) % 24;
  return h >= NIGHT_SILENCE_START || h < NIGHT_SILENCE_END;
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 모드 셀렉터 — 패널 소네리 모드와 같은 3위치
// ────────────────────────────────────────────────────────────────────────────

/** 모드 셀렉터 레버의 3위치 각도(rad). */
export const SONNERIE_MODE_ANGLES: Readonly<Record<SonnerieMode, number>> = {
  grande: 0.38,
  petite: 0,
  silence: -0.38,
};
/** 모드 캠의 3위치 각도(rad). 캠의 축에서 이어진 기어 열이 이 각을 반으로 줄여 8시 모드 바늘을 돌린다. */
export const SONNERIE_MODE_CAM_ANGLES: Readonly<Record<SonnerieMode, number>> = {
  grande: TWO_PI / 3,
  petite: TWO_PI / 6,
  silence: 0,
};

// ────────────────────────────────────────────────────────────────────────────
// 5. 노드
// ────────────────────────────────────────────────────────────────────────────

/** 타격 트레인의 상태(배럴이 푼 만큼)에서 잠금이 풀린 축의 각을 읽는 노드. */
export class StrikeAngleNode implements MechanismNode {
  readonly inputs: readonly string[] = [];

  constructor(readonly id: string, private readonly angle: (drive: StrikeDrive) => number, readonly object?: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number {
    return this.angle(driveOf(ctx));
  }
}

/** 원심 웨이트 팔. 회전이 붙을수록 벌어진다(접힘 각 → 0). */
export class GovernorWeightNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  private readonly sign: 1 | -1;

  constructor(o: { id: string; sign: 1 | -1; object?: THREE.Object3D }) {
    this.id = o.id;
    this.sign = o.sign;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    return this.sign * GOVERNOR_FOLD * (1 - governorLevel(driveOf(ctx)));
  }
}

/** 소네리 구동 상태만 따르는 레버(쿼터 트립 레버·랙 훅). */
export class SonnerieLeverNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  private readonly travel: number;
  /** 레버가 젖혀져 있는 구간(초, 트리거 기준). 지나면 서서히 돌아온다. */
  private readonly holdSeconds: number;

  constructor(o: { id: string; travel: number; holdSeconds: number; object?: THREE.Object3D }) {
    this.id = o.id;
    this.travel = o.travel;
    this.holdSeconds = o.holdSeconds;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const { quarter, sinceTrigger: t, duration } = driveOf(ctx);
    if (quarter === null) return 0;
    if (t < this.holdSeconds) return this.travel * smoothStep(clamp01(t / this.holdSeconds));
    const back = Math.max(duration - this.holdSeconds, 0.001);
    return this.travel * smoothStep(clamp01(1 - (t - this.holdSeconds) / back));
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 6. 배치 — 왼쪽 아래 빈 자리(타격 배럴 위, z 4.3 ~ 10.7) + 리피터 층의 릴리즈 레버
// ────────────────────────────────────────────────────────────────────────────

/** 리피터 층에 놓이는 레버(쿼터 트립·랙 훅)는 그 층의 슬라이스를 쓴다. */
export const SON_SLICE = REP_SLICE;
export const SON_THICKNESS = REP_THICKNESS;
/**
 * 왼쪽 묶음의 z(mm, 부품 두께 중심). 타격 브릿지 윗면(−1.7) 위가 다이얼 밑까지 통째로 비어 있어, 배럴 쪽에서 다이얼 쪽으로
 * 대기어 → 중간 휠 → 건너가는 휠 → 플라이 → 거버너 순으로 쌓는다. 다른 단의 아버 끝 보석이 사이사이에 들어갈 틈을 둔다.
 */
export const SON_Z = {
  /** 대기어 + 중간 피니언. */
  barrel: 4.8,
  /** 중간 휠 + 플라이 구동 피니언. */
  intermediate: 5.5,
  /** 중간 휠의 축에 함께 실려 핀 드럼 쪽으로 힘을 건네는 휠. */
  crossing: 6.45,
  /** 플라이 구동 휠 + 플라이 피니언. */
  flyDrive: 8.9,
  /** 플라이 휠 + 거버너 피니언. */
  fly: 9.2,
  governor: 9.5,
  /** 야간 캠과, 그 위에서 시 스네일 축의 피니언에 물리는 24시간 휠, 캠 밑을 지나며 롤러만 올려 대는 감지 레버. 앞 플레이트에 매달린다. */
  nightLever: 11.86,
  nightCam: 12.08,
  nightWheel: 12.3,
  /** 모드 레버와 모드 캠. */
  mode: 10.2,
} as const;
/** 왼쪽 묶음 회전 아버의 보석 반지름(mm). */
export const SON_JEWEL_RADIUS = 0.8;
/**
 * 아버마다 부품을 싣고 뜬 끝의 z(mm). 중간 휠 축은 소네리 브릿지에 서고, 플라이 구동·플라이·모드 축은 소네리 앞 브릿지에 매달린다.
 * 대기어 아버는 타격 배럴 아버의 연장이라 배럴 보석의 샤통(윗면 −1.48) 바로 위에서 시작해 소네리 브릿지의 구멍을 지나온다.
 */
const SON_ARBOR_END_Z = {
  barrel: [-1.4, 5.1], intermediate: 6.6, flyDrive: 5.2, fly: 8.6, mode: 9.9,
} as const;
const SON_ARBOR_BORE = arborBore({ r: SON_JEWEL_RADIUS });

/** 타격 트레인 기어 모듈(mm). */
export const SON_MODULE = 0.5;
/** 플라이(거버너) 증속단 모듈(mm). */
export const FLY_MODULE = 0.24;

/** 잇수. */
export const SON_TEETH = {
  /** 타격 배럴 아버에 압입된 대기어. */
  barrelWheel: 28,
  intermediatePinion: 8,
  intermediateWheel: 24,
  flyDrivePinion: 8,
  /** 같은 아버 위쪽의 플라이 구동 휠. */
  flyDriveWheel: SON_TEETH_FLY_DRIVE,
  flyPinion: SON_TEETH_FLY_PINION,
  flyWheel: SON_TEETH_FLY_WHEEL,
  governorPinion: SON_TEETH_GOVERNOR_PINION,
  /** 시 스네일 축에 얹힌 피니언과 24시간 휠. 시 스타의 30° 걸음이 캠의 15° 걸음이 된다. */
  nightPinion: 12,
  nightWheel: 24,
} as const;

const P_BARREL = new THREE.Vector2(-24, -10);
/** 축간거리 9.0 = (28 + 8) × 0.5 / 2. */
const P_INTERMEDIATE = polar(P_BARREL, ((SON_TEETH.barrelWheel + SON_TEETH.intermediatePinion) * SON_MODULE) / 2, -10);
/** 축간거리 8.0 = (24 + 8) × 0.5 / 2. 타격 배럴 바로 위로 되돌아와 투르비용 브릿지의 왼쪽 발(x −15.6)을 비켜 선다. */
const P_FLY_DRIVE = polar(P_INTERMEDIATE, ((SON_TEETH.intermediateWheel + SON_TEETH.flyDrivePinion) * SON_MODULE) / 2, 190);
/** 잎이 6장뿐인 피니언은 잎 밑동이 상대 이끝에 닿으므로 축간거리를 이만큼(mm) 더 벌린다. */
const LEAF_PLAY = 0.03;
/** 축간거리 7.95 = (60 + 6) × 0.24 / 2 + 여유. */
const P_FLY = polar(P_FLY_DRIVE, ((SON_TEETH.flyDriveWheel + SON_TEETH.flyPinion) * FLY_MODULE) / 2 + LEAF_PLAY, 40);
/** 축간거리 6.51 = (48 + 6) × 0.24 / 2 + 여유. */
const P_GOVERNOR = polar(P_FLY, ((SON_TEETH.flyWheel + SON_TEETH.governorPinion) * FLY_MODULE) / 2 + LEAF_PLAY, -20);

/** 쿼터 트립 레버 피벗과 팔 길이. 서프라이즈 피스 스윕(6.9)과 쿼터 랙이 쓸고 가는 자리 밖에서 쿼터 아버를 짚는다. */
const P_QUARTER_TRIP = new THREE.Vector2(18.7, -10.5);
export const QUARTER_TRIP_ARM = 3.0;
/** 소네리 랙 훅 피벗과 팔 길이. 랙 셋이 쓸고 가는 자리 사이에 선다. */
const P_RACK_HOOK = new THREE.Vector2(12.9, -19.9);
export const RACK_HOOK_ARM = 2.0;

/** 모드 셀렉터 레버 피벗과 모드 캠. */
const P_MODE_LEVER = new THREE.Vector2(-28, -8);
export const MODE_CAM_RADIUS = 3.0;
export const MODE_LEVER_ARM = 2.6;
const P_MODE_CAM = polar(P_MODE_LEVER, MODE_CAM_RADIUS + MODE_LEVER_ARM - 0.1, 30);

/** 야간 침묵 24시간 휠·캠의 축과 감지 레버 피벗. 휠은 시 스네일 축의 피니언에 바로 물린다. */
export const NIGHT_MODULE = 0.34;
const P_NIGHT = polar(REP_POS.hourSnail, ((SON_TEETH.nightPinion + SON_TEETH.nightWheel) * NIGHT_MODULE) / 2, 0);
const P_NIGHT_LEVER = polar(P_NIGHT, 5.2, 90);
/** 감지 레버의 팔로워 기하. */
export const NIGHT_FOLLOWER: FollowerGeometry = {
  pivotDistance: P_NIGHT.distanceTo(P_NIGHT_LEVER), pivotAngle: angleBetween(P_NIGHT, P_NIGHT_LEVER), armLength: 3.5, rollerRadius: 0.35,
};
/** 야간 침묵 캠 반지름(mm). 깊은 쪽이 타격 허용, 높은 쪽이 침묵이다. */
export const NIGHT_CAM_RADIUS = { active: 3.2, silent: 3.8 } as const;
/** 타격 허용·침묵 자세의 레버 각(rad). */
export const NIGHT_LEVER_ANGLES = {
  active: followerAngle(() => NIGHT_CAM_RADIUS.active, NIGHT_FOLLOWER, 0),
  silent: followerAngle(() => NIGHT_CAM_RADIUS.silent, NIGHT_FOLLOWER, 0),
} as const;
/**
 * 야간 침묵 캠의 운동 법칙. 칸 h는 h시부터 다음 정각까지이고, 시 스타가 정각에 넘어가는 동안 롤러가 칸 사이 경사를 지난다.
 * 시 스타는 0시에 각 0에 서므로 그때의 캠 각은 물림에서 바로 나온다.
 */
export const nightCamProfile: CamProfile = steppedCamProfile(
  (h) => (nightSilenceAt(h) ? NIGHT_CAM_RADIUS.silent : NIGHT_CAM_RADIUS.active), 24,
  NIGHT_FOLLOWER.pivotAngle - meshedAngle(0, SON_TEETH.nightPinion, SON_TEETH.nightWheel, angleBetween(REP_POS.hourSnail, P_NIGHT)) - TWO_PI / 48,
  0.8,
);
/** 감지 레버 리턴 스프링: 팔의 바깥 옆을 밀어 롤러를 캠에 붙인다. 팔과 나란히 누워 끝이 피벗에서 contact인 자리에 닿는다. */
export const NIGHT_LEVER_WIDTH = 0.8;
const NIGHT_SPRING = (() => {
  const length = 5;
  const contact = 2;
  const along = (NIGHT_LEVER_ANGLES.active + NIGHT_LEVER_ANGLES.silent) / 2;
  const off = NIGHT_LEVER_WIDTH / 2 + BLADE_WIDTH * 0.3 + 0.03;
  const u = new THREE.Vector2(Math.cos(along), Math.sin(along));
  return {
    length, angle: along + Math.PI, gain: -contact / length,
    pos: new THREE.Vector2(P_NIGHT_LEVER.x + u.x * (contact + length) - u.y * off, P_NIGHT_LEVER.y + u.y * (contact + length) + u.x * off),
  };
})();

export const SON_POS = {
  barrelWheel: P_BARREL,
  intermediate: P_INTERMEDIATE,
  flyDrive: P_FLY_DRIVE,
  fly: P_FLY,
  governor: P_GOVERNOR,
  quarterTrip: P_QUARTER_TRIP,
  rackHook: P_RACK_HOOK,
  modeLever: P_MODE_LEVER,
  modeCam: P_MODE_CAM,
  night: P_NIGHT,
  nightLever: P_NIGHT_LEVER,
} as const;

// ────────────────────────────────────────────────────────────────────────────
// 7. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

function makeGear(
  teeth: number, module: number, thickness: number, mat: THREE.Material, bore = 0, spokes = 0,
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({ module, teeth, thickness, boreRadius: bore, spokes }), mat);
}

/** 3위치 모드 캠. 60°마다 노치가 있어 어느 자리에서든 하나가 레버(캠에서 본 방위 210°) 앞에 온다. */
function modeCamGeometry(radius: number, thickness: number): THREE.BufferGeometry {
  return camGeometry((a) => radius - (-Math.cos(6 * a) > 0.48 ? 0.8 : 0), thickness, SON_ARBOR_BORE, 240);
}

/** 피벗 눈(원점, 반지름 0.95) + 로컬 +X 방향 팔. bore는 눈 가운데 구멍(기본은 피벗 나사 구멍). */
function leverArmGeometry(length: number, width: number, thickness: number, bore = PIVOT_HOLE_RADIUS): THREE.BufferGeometry {
  return armGeometry(length, width, thickness, 0.95, bore);
}

/** 피벗 마운트(쉬는 자세) + 그래프가 돌리는 구동 그룹 2단 구조. P8a와 같은 규약이다. */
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

// ────────────────────────────────────────────────────────────────────────────
// 8. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const SON_IDS = {
  flyDrive: 'sonFlyDrive',
  intermediate: 'sonIntermediate',
  barrelWheel: 'sonBarrelWheel',
  flyIntermediate: 'sonFlyIntermediate',
  governor: 'sonGovernor',
  governorWeightA: 'sonGovernorWeightA',
  governorWeightB: 'sonGovernorWeightB',
  quarterTrip: 'sonQuarterTrip',
  rackHook: 'sonRackHook',
  modeLever: 'sonModeLever',
  modeCam: 'sonModeCam',
  nightPinion: 'sonNightPinion',
  nightCam: 'sonNightCam',
  nightWheel: 'sonNightWheel',
  nightLever: 'sonNightLever',
} as const;

export interface SonnerieHandle {
  group: THREE.Group;
  parts: PartEntry[];
  barrelWheel: THREE.Mesh;
  intermediate: THREE.Group;
  flyDrive: THREE.Group;
  flyIntermediate: THREE.Group;
  /** 거버너 전체(스핀 그룹). 자식으로 웨이트 팔 2개를 품는다. */
  governor: THREE.Group;
  governorWeights: [THREE.Group, THREE.Group];
  quarterTrip: THREE.Group;
  rackHook: THREE.Group;
  modeLever: THREE.Group;
  modeCam: THREE.Mesh;
  nightPinion: THREE.Mesh;
  nightWheel: THREE.Mesh;
  nightCam: THREE.Mesh;
  nightLever: THREE.Group;
  nightLeverSpring: THREE.Mesh;
  /** 회전 아버(대기어·중간 휠·플라이·거버너·야간 캠)와 상하 보석, 쿼터 트립·랙 훅·모드/야간 레버 피벗 고정 나사. */
  hardware: HardwareSpec[];
}

/** 그랑/쁘띠 소네리 기구 부품을 만들어 배치한다. 그래프 배선은 registerSonnerie가 맡는다. */
export function buildSonnerie(mats: WatchMaterials): SonnerieHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const S = SON_SLICE;
  const th = SON_THICKNESS;

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'G' });
  };

  // ── 타격 트레인의 머리: 배럴 아버 → 중간 휠 → 플라이와 핀 드럼 쪽 ─────────
  const barrelWheel = makeGear(SON_TEETH.barrelWheel, SON_MODULE, th, mats.wheel, SON_ARBOR_BORE, 4);
  barrelWheel.position.set(P_BARREL.x, P_BARREL.y, SON_Z.barrel);
  group.add(barrelWheel);
  add('sonnerieBarrelWheel', barrelWheel, '타격 배럴 대기어',
    '타격 배럴 아버가 타격 브릿지 위로 올라와 물고 있는 28날 대기어다. 소네리·리피터가 공유하는 타격 동력의 출발점이다.',
    [-16, -8, 22]);

  const intermediate = new THREE.Group();
  const interWheel = makeGear(SON_TEETH.intermediateWheel, SON_MODULE, th, mats.wheel, SON_ARBOR_BORE);
  interWheel.position.z = SON_Z.intermediate - SON_Z.barrel;
  const interPinion = makeGear(SON_TEETH.intermediatePinion, SON_MODULE, th, mats.pinion, SON_ARBOR_BORE);
  const crossing = makeGear(CROSSING.start, CROSSING.module, th, mats.wheel, SON_ARBOR_BORE);
  crossing.position.z = SON_Z.crossing - SON_Z.barrel;
  intermediate.add(interWheel, interPinion, crossing);
  intermediate.position.set(P_INTERMEDIATE.x, P_INTERMEDIATE.y, SON_Z.barrel);
  group.add(intermediate);
  add('sonnerieIntermediateWheel', intermediate, '타격 트레인 중간 휠',
    '대기어에 물리는 8날 피니언과 휠 둘이 한 아버에 실린 중간 마디다. 24날 휠은 속도를 잡는 플라이로, 위의 36날 휠은 투르비용 아래를 돌아 핀 드럼과 해머 캠으로 힘을 나눈다.',
    [-10, -8, 22]);

  const flyDrive = new THREE.Group();
  const flyDriveWheel = makeGear(SON_TEETH.flyDriveWheel, FLY_MODULE, th, mats.wheel, SON_ARBOR_BORE, 4);
  const flyDrivePinion = makeGear(SON_TEETH.flyDrivePinion, SON_MODULE, th, mats.pinion, SON_ARBOR_BORE);
  flyDrivePinion.position.z = SON_Z.intermediate - SON_Z.flyDrive;
  flyDrive.add(flyDriveWheel, flyDrivePinion);
  flyDrive.position.set(P_FLY_DRIVE.x, P_FLY_DRIVE.y, SON_Z.flyDrive);
  group.add(flyDrive);
  add('sonnerieDrumFlyWheel', flyDrive, '플라이 구동 휠',
    '중간 휠에 물리는 8날 피니언과 60날 휠이 한 아버에 실려 있다. 여기서부터 거버너까지 80배로 증속해 타격 속도를 잡는다.',
    [-14, -22, 26]);

  const flyIntermediate = new THREE.Group();
  // 플라이·거버너 피니언은 이뿌리가 아버 몸통보다 가늘어 구멍을 낼 수 없다 — 아버에서 깎아 낸 일체형 잎으로 둔다.
  const flyPinion = makeGear(SON_TEETH.flyPinion, FLY_MODULE, th, mats.pinion);
  const flyWheel = makeGear(SON_TEETH.flyWheel, FLY_MODULE, th, mats.wheel, SON_ARBOR_BORE, 4);
  flyWheel.position.z = SON_Z.fly - SON_Z.flyDrive;
  flyIntermediate.add(flyPinion, flyWheel);
  flyIntermediate.position.set(P_FLY.x, P_FLY.y, SON_Z.flyDrive);
  group.add(flyIntermediate);
  add('sonnerieFlyIntermediate', flyIntermediate, '플라이 증속 휠',
    '플라이 구동 휠에 물리는 6날 피니언과 거버너로 넘기는 48날 휠이 한 아버에 실린 증속 마디다.',
    [-8, -22, 26]);

  // ── 원심 거버너 ──────────────────────────────────────────────────────────
  const governor = new THREE.Group();
  const governorPinion = makeGear(SON_TEETH.governorPinion, FLY_MODULE, th, mats.pinion);
  governorPinion.position.z = SON_Z.fly - SON_Z.governor;
  // 허브는 플라이 휠 이끝이 지나는 피니언 층 바로 위에서 시작한다.
  const governorHubHeight = SON_Z.governor - SON_Z.fly - th / 2 - 0.04;
  const governorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, governorHubHeight, 12), mats.pinion);
  governorHub.rotation.x = Math.PI / 2;
  governorHub.position.z = -governorHubHeight / 2;
  governor.add(governorPinion, governorHub);
  const governorWeights: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  governorWeights.forEach((pivot, i) => {
    const dir = i === 0 ? 0 : Math.PI;
    pivot.position.set(GOVERNOR_PIVOT_R * Math.cos(dir), GOVERNOR_PIVOT_R * Math.sin(dir), 0);
    const holder = new THREE.Group();
    holder.rotation.z = dir;
    const arm = new THREE.Mesh(weightArmGeometry(GOVERNOR_ARM, 0.55, 0.34, 0.22, th), mats.leverSteel);
    holder.add(arm);
    pivot.add(holder);
    governor.add(pivot);
  });
  governor.position.set(P_GOVERNOR.x, P_GOVERNOR.y, SON_Z.governor);
  group.add(governor);
  add('sonnerieGovernor', governor, '원심 거버너',
    '타격 속도를 일정하게 붙잡는 원심 조속기다. 타격이 시작되면 회전이 붙으면서 웨이트 2개가 원심력으로 벌어져 공기 저항으로 속도를 잡는다.',
    [-4, -20, 28]);

  // ── 소네리 랙 트립 계열 ──────────────────────────────────────────────────
  const quarterTrip = makePivot(P_QUARTER_TRIP, S.s7, angleBetween(P_QUARTER_TRIP, REP_POS.quarterArbor));
  const quarterTripArm = new THREE.Mesh(leverArmGeometry(QUARTER_TRIP_ARM, 0.8, th), mats.leverSteel);
  quarterTrip.driven.add(quarterTripArm);
  group.add(quarterTrip.mount);
  add('sonnerieQuarterTrip', quarterTrip.mount, '쿼터 트립 레버',
    '쿼터 아버가 15분마다 밀어 올리는 소네리 전용 트립 레버다. 여기서 타격 트레인이 풀려 핀 드럼과 거버너가 돌기 시작한다.',
    [8, -6, 26]);

  const rackHook = makePivot(P_RACK_HOOK, S.s7, angleBetween(P_RACK_HOOK, REP_POS.hourRack));
  const rackHookArm = new THREE.Mesh(leverArmGeometry(RACK_HOOK_ARM, 0.7, th), mats.leverSteel);
  rackHook.driven.add(rackHookArm);
  group.add(rackHook.mount);
  add('sonnerieRackHook', rackHook.mount, '소네리 랙 훅',
    '멜로디가 끝나면 시 랙을 놓아 시각 타종을 시작시키는 훅이다. 시 랙 자체는 미닛 리피터와 공유한다.',
    [30, -2, 26]);

  // ── 모드 셀렉터 ──────────────────────────────────────────────────────────
  const modeLever = makePivot(P_MODE_LEVER, SON_Z.mode, angleBetween(P_MODE_LEVER, P_MODE_CAM));
  const modeLeverArm = new THREE.Mesh(leverArmGeometry(MODE_LEVER_ARM, 0.9, th), mats.leverSteel);
  modeLever.driven.add(modeLeverArm);
  group.add(modeLever.mount);
  add('sonnerieModeLever', modeLever.mount, '소네리 모드 셀렉터 레버',
    '그랑 소네리 / 쁘띠 소네리 / 침묵 3위치를 오가는 셀렉터 레버다. 패널의 소네리 모드와 같은 상태를 가리킨다.',
    [-30, -12, 28]);

  const modeCam = new THREE.Mesh(modeCamGeometry(3.0, th), mats.polishedSteel);
  modeCam.position.set(P_MODE_CAM.x, P_MODE_CAM.y, SON_Z.mode);
  group.add(modeCam);
  add('sonnerieModeCam', modeCam, '소네리 모드 캠',
    '셀렉터가 60°씩 돌리는 6노치 캠이다. 축이 앞 플레이트 위로 올라가 기어 열로 8시 모드 바늘을 GS·PS·침묵 자리에 세운다.',
    [-26, -6, 28]);

  // ── 야간 침묵 캠 ─────────────────────────────────────────────────────────
  const nightPinion = makeGear(SON_TEETH.nightPinion, NIGHT_MODULE, th, mats.pinion, REP_ARBOR_BORE);
  nightPinion.position.set(REP_POS.hourSnail.x, REP_POS.hourSnail.y, SON_Z.nightWheel);
  group.add(nightPinion);
  add('sonnerieNightPinion', nightPinion, '야간 침묵 피니언',
    '시각 스네일의 축을 위로 늘여 얹은 12날 피니언이다. 매시 정각 시 스타가 한 칸 넘어갈 때 함께 넘어가며 24시간 휠을 민다.',
    [-4, -24, 27]);

  const nightWheel = makeGear(SON_TEETH.nightWheel, NIGHT_MODULE, th, mats.wheel, SON_ARBOR_BORE, 4);
  nightWheel.position.set(P_NIGHT.x, P_NIGHT.y, SON_Z.nightWheel);
  group.add(nightWheel);
  add('sonnerieNightWheel', nightWheel, '야간 침묵 24시간 휠',
    '시 스네일 축의 12날 피니언에서 2:1로 내려받아 한 시간에 15°씩, 하루에 한 바퀴 도는 24날 휠이다. 오전과 오후는 처음 물릴 때 맞춘 이로 갈린다.',
    [4, -26, 28]);

  const nightCam = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(nightCamProfile, NIGHT_FOLLOWER), th, SON_ARBOR_BORE, 360), mats.polishedSteel,
  );
  nightCam.position.set(P_NIGHT.x, P_NIGHT.y, SON_Z.nightCam);
  group.add(nightCam);
  add('sonnerieNightCam', nightCam, '야간 침묵 캠',
    '22시부터 8시까지 10시간 구간만 반지름이 큰 24시간 캠이다. 이 구간에서 감지 레버가 밀려 올라가 자동 타격을 막는다.',
    [6, -28, 26]);

  const nightLever = new THREE.Group();
  nightLever.position.set(P_NIGHT_LEVER.x, P_NIGHT_LEVER.y, SON_Z.nightLever);
  nightLever.rotation.z = NIGHT_LEVER_ANGLES.silent;
  const nightRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(NIGHT_FOLLOWER.rollerRadius, NIGHT_FOLLOWER.rollerRadius, SON_Z.nightCam - SON_Z.nightLever, 12), mats.ruby,
  );
  nightRoller.rotation.x = Math.PI / 2;
  nightRoller.position.set(NIGHT_FOLLOWER.armLength, 0, th / 2 + (SON_Z.nightCam - SON_Z.nightLever) / 2);
  nightLever.add(new THREE.Mesh(leverArmGeometry(NIGHT_FOLLOWER.armLength, NIGHT_LEVER_WIDTH, th), mats.leverSteel), nightRoller);
  group.add(nightLever);
  add('sonnerieNightLever', nightLever, '야간 침묵 감지 레버',
    '루비 롤러로 야간 침묵 캠의 높낮이를 읽는 레버다. 캠이 높은 쪽을 내밀면 젖혀져 소네리 릴리즈를 붙잡는다.',
    [10, -22, 26]);

  const nightLeverSpring = new THREE.Mesh(bladeGeometry(NIGHT_SPRING.length, BLADE_WIDTH, th), mats.springSteel);
  nightLeverSpring.position.set(NIGHT_SPRING.pos.x, NIGHT_SPRING.pos.y, SON_Z.nightLever);
  nightLeverSpring.rotation.z = NIGHT_SPRING.angle;
  group.add(nightLeverSpring);
  add('sonnerieNightLeverSpring', nightLeverSpring, '야간 침묵 레버 리턴 스프링',
    '감지 레버의 롤러를 캠에 붙여 두는 가는 판스프링이다. 아침 8시에 캠이 낮아지면 레버를 타격 허용 자리로 돌려보낸다.',
    [12, -26, 26]);

  const hardware: HardwareSpec[] = [
    // 대기어 아버: 아래 끝은 타격 배럴 아버에 물리고 몸통은 소네리 브릿지의 구멍이 잡는다.
    {
      kind: 'arbor', owner: 'sonnerieBarrelWheel', x: P_BARREL.x, y: P_BARREL.y,
      zBottom: SON_ARBOR_END_Z.barrel[0], zTop: SON_ARBOR_END_Z.barrel[1], r: SON_JEWEL_RADIUS, top: false, bottom: false,
    },
    ...overhungArbors(
      { sonnerieIntermediateWheel: P_INTERMEDIATE },
      'sonnerieBridge', BRIDGE_FACES.sonnerieBridge[0], SON_ARBOR_END_Z.intermediate, SON_JEWEL_RADIUS,
    ),
    ...([
      ['sonnerieDrumFlyWheel', P_FLY_DRIVE, 'flyDrive'], ['sonnerieFlyIntermediate', P_FLY, 'fly'],
    ] as const).flatMap(([owner, p, axis]) => overhungArbors(
      { [owner]: p }, 'sonnerieTopBridge', BRIDGE_FACES.sonnerieTopBridge[1], SON_ARBOR_END_Z[axis], SON_JEWEL_RADIUS,
    )),
    // 야간 휠과 캠은 앞 플레이트에 매달린 스터드를 돈다. 둘레의 칼라가 휠을 피니언 높이에 잡아 둔다.
    ...studAxles({ sonnerieNightCam: P_NIGHT }, FRONT_PLATE_INNER_Z, SON_Z.nightCam - th / 2 - 0.02, SON_ARBOR_BORE - SLEEVE_GAP),
    {
      kind: 'washer', owner: 'sonnerieNightWheel', x: P_NIGHT.x, y: P_NIGHT.y, z: SON_Z.nightWheel + th / 2 + 0.02,
      rInner: SON_ARBOR_BORE - SLEEVE_GAP, rOuter: 0.7, thickness: FRONT_PLATE_INNER_Z - (SON_Z.nightWheel + th / 2 + 0.02) - 0.005,
    },
    // 모드 캠의 아버는 소네리 앞 브릿지와 앞 플레이트의 구멍에서 돌며 다이얼 밑까지 올라가 바늘로 가는 첫 휠(핸드 웍스)을 싣는다.
    // 브릿지 윗면과 플레이트 밑면의 칼라 둘이 위아래로 밀리지 않게 잡는다.
    {
      kind: 'arbor', owner: 'sonnerieModeCam', x: P_MODE_CAM.x, y: P_MODE_CAM.y, r: SON_JEWEL_RADIUS,
      zBottom: SON_ARBOR_END_Z.mode, zTop: 15.66, bottom: 'plain', top: 'plain',
    },
    ...[BRIDGE_FACES.sonnerieTopBridge[1] + 0.02, FRONT_PLATE_INNER_Z - 0.12].map((z): HardwareSpec => (
      { kind: 'washer', owner: 'sonnerieModeCam', x: P_MODE_CAM.x, y: P_MODE_CAM.y, z, rInner: SON_JEWEL_RADIUS * ARBOR_BODY_RATIO, rOuter: 0.56, thickness: 0.1 }
    )),
    // 거버너 아버는 거버너 브릿지 윗면과 소네리 앞 브릿지 밑면 사이에 걸린다.
    {
      kind: 'arbor', owner: 'sonnerieGovernor', x: P_GOVERNOR.x, y: P_GOVERNOR.y, r: SON_JEWEL_RADIUS,
      zBottom: jewelSeatZ(BRIDGE_FACES.sonnerieLeverBridge[1], 1, SON_JEWEL_RADIUS), bottom: { mount: 'sonnerieLeverBridge' },
      zTop: jewelSeatZ(BRIDGE_FACES.sonnerieTopBridge[0], -1, SON_JEWEL_RADIUS), top: { mount: 'sonnerieTopBridge' },
    },
    // 쿼터 트립·랙 훅은 리피터 플레이트 위에, 모드 레버는 소네리 앞 브릿지 밑에, 야간 레버와 그 스프링은 앞 플레이트 밑에 스터드로 건다.
    ...studScrews(parts, ['sonnerieQuarterTrip', 'sonnerieRackHook'], th / 2, BRIDGE_FACES.repeaterPlate[1]),
    ...studScrews(parts, ['sonnerieModeLever'], th / 2, BRIDGE_FACES.sonnerieTopBridge[0]),
    ...studScrews(parts, ['sonnerieNightLever'], th / 2, FRONT_PLATE_INNER_Z),
    ...springPins(parts, ['sonnerieNightLeverSpring'], th / 2, FRONT_PLATE_INNER_Z),
  ];

  return {
    group, parts,
    barrelWheel, intermediate, flyDrive, flyIntermediate,
    governor, governorWeights,
    quarterTrip: quarterTrip.driven,
    rackHook: rackHook.driven,
    modeLever: modeLever.driven,
    modeCam,
    nightPinion, nightWheel, nightCam, nightLever, nightLeverSpring,
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 9. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 소네리 기구를 리피터와 같은 그래프(모션 웍스)에 얹는다. 타격 배럴의 대기어가 뿌리이고 타격 트레인(registerStrikeWorks)이 중간 휠에서 이어진다. */
export function registerSonnerie(graph: MechanismGraph, handle: SonnerieHandle): void {
  const ids = SON_IDS;
  const t = SON_TEETH;

  graph.add(new StrikeAngleNode(ids.barrelWheel, (d) => d.barrelAngle, handle.barrelWheel));
  graph.add(new GearNode({
    id: ids.intermediate,
    driverId: ids.barrelWheel,
    driverTeeth: t.barrelWheel,
    teeth: t.intermediatePinion,
    theta: angleBetween(P_BARREL, P_INTERMEDIATE),
    object: handle.intermediate,
  }));
  graph.add(new GearNode({
    id: ids.flyDrive,
    driverId: ids.intermediate,
    driverTeeth: t.intermediateWheel,
    teeth: t.flyDrivePinion,
    theta: angleBetween(P_INTERMEDIATE, P_FLY_DRIVE),
    object: handle.flyDrive,
  }));
  graph.add(new GearNode({
    id: ids.flyIntermediate,
    driverId: ids.flyDrive,
    driverTeeth: t.flyDriveWheel,
    teeth: t.flyPinion,
    theta: angleBetween(P_FLY_DRIVE, P_FLY),
    object: handle.flyIntermediate,
  }));

  graph.add(new GearNode({
    id: ids.governor,
    driverId: ids.flyIntermediate,
    driverTeeth: t.flyWheel,
    teeth: t.governorPinion,
    theta: angleBetween(P_FLY, P_GOVERNOR),
    object: handle.governor,
  }));
  graph.add(new GovernorWeightNode({ id: ids.governorWeightA, sign: 1, object: handle.governorWeights[0] }));
  graph.add(new GovernorWeightNode({ id: ids.governorWeightB, sign: -1, object: handle.governorWeights[1] }));

  graph.add(new SonnerieLeverNode({
    id: ids.quarterTrip, travel: 0.22, holdSeconds: 0.25, object: handle.quarterTrip,
  }));
  graph.add(new SonnerieLeverNode({
    id: ids.rackHook, travel: -0.18, holdSeconds: 0.25, object: handle.rackHook,
  }));

  graph.add(new StateLeverNode({
    id: ids.modeLever,
    key: 'sonnerieMode',
    angles: SONNERIE_MODE_ANGLES,
    object: handle.modeLever,
  }));
  graph.add(new StateLeverNode({
    id: ids.modeCam,
    key: 'sonnerieMode',
    angles: SONNERIE_MODE_CAM_ANGLES,
    object: handle.modeCam,
  }));

  // 야간 침묵: 시 스타 축 → 피니언 → 24시간 휠 = 캠 → 감지 레버.
  graph.add(new GearNode({
    id: ids.nightPinion, driverId: REP_IDS.hourStar, driverTeeth: t.nightPinion, teeth: t.nightPinion, coaxial: true, object: handle.nightPinion,
  }));
  graph.add(new GearNode({
    id: ids.nightWheel, driverId: ids.nightPinion, driverTeeth: t.nightPinion, teeth: t.nightWheel,
    theta: angleBetween(REP_POS.hourSnail, P_NIGHT), object: handle.nightWheel,
  }));
  graph.add(new GearNode({
    id: ids.nightCam, driverId: ids.nightWheel, driverTeeth: t.nightWheel, teeth: t.nightWheel, coaxial: true, object: handle.nightCam,
  }));
  graph.add(new CamFollowerNode({
    id: ids.nightLever, driverId: ids.nightCam, profile: nightCamProfile, geometry: NIGHT_FOLLOWER, object: handle.nightLever,
  }));
  graph.add(new LeverSpringNode({
    id: 'sonNightLeverSpring', leverId: ids.nightLever, leverRest: (NIGHT_LEVER_ANGLES.active + NIGHT_LEVER_ANGLES.silent) / 2,
    object: handle.nightLeverSpring, gain: NIGHT_SPRING.gain,
  }));
}

// ────────────────────────────────────────────────────────────────────────────
// 10. 되읽기
// ────────────────────────────────────────────────────────────────────────────

/** 감지 레버 각도에서 "지금이 야간 침묵 구간인가"를 되읽는다. */
export function readNightSilence(out: ReadonlyMap<string, number>): boolean {
  const a = out.get(SON_IDS.nightLever);
  if (a === undefined) throw new Error('sonnerie: 그래프 출력에 야간 침묵 레버 값이 없다');
  return Math.abs(a - NIGHT_LEVER_ANGLES.silent) < Math.abs(a - NIGHT_LEVER_ANGLES.active);
}

/** 모드 셀렉터 레버 각도에서 모드를 되읽는다. */
export function readSonnerieMode(out: ReadonlyMap<string, number>): SonnerieMode {
  const a = out.get(SON_IDS.modeLever);
  if (a === undefined) throw new Error('sonnerie: 그래프 출력에 모드 레버 값이 없다');
  let best: SonnerieMode = 'petite';
  let bestGap = Number.POSITIVE_INFINITY;
  for (const mode of ['grande', 'petite', 'silence'] as const) {
    const gap = Math.abs(SONNERIE_MODE_ANGLES[mode] - a);
    if (gap < bestGap) { bestGap = gap; best = mode; }
  }
  return best;
}

/** 시 랙이 지금 몇 톱니를 물고 있는지(공유 랙 각도에서 되읽는다). */
export function readSharedHourRackSteps(out: ReadonlyMap<string, number>): number {
  const a = out.get(REP_IDS.hourRack);
  if (a === undefined) throw new Error('sonnerie: 그래프 출력에 시 랙 값이 없다');
  return Math.round(a / RACKS.hour.tooth);
}
