// 수평 클러치·하트캠·집게·결합 캠·역행 스네일로 이루어진 라트라팡트 크로노그래프 기구 모듈(부품·그래프·다이얼 출력)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry, gearInfo, toothOutline } from '../../geometry/involuteGear';
import {
  bladeGeometry, camGeometry, createFlatPartGeometry, starWheelGeometry, PIVOT_EYE_RADIUS, PIVOT_HOLE_RADIUS,
} from '../../geometry/flatPart';
import { tube } from '../../geometry/handWheel';
import { capsuleLoop, discLoop, pathLoops, unionShape } from '../../geometry/outlineUnion';
import {
  MechanismGraph, GearNode, SourceNode, meshedAngle, drivingAngle, requireInput, type EvalContext, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import { jewelSeatZ } from '../hardware';
import {
  arborJewels, arborBore, pivotScrews, springPins, stopWashers, studAxles, studScrews, BACK_PLATE_INNER_Z, BRIDGE_FACES, SLEEVE_GAP,
  type HardwareSpec,
} from './hardware';
import {
  BRAKE_LEVER, BRAKE_PAD, BRAKE_PAD_RADIUS, BEAK, CHRONO_DRIVE_MODULE, CHRONO_MODULE, CHRONO_POS, CHRONO_SLICE, CHRONO_SPLIT_MODULE,
  CHRONO_TEETH, CHRONO_THICKNESS, CLAMP_ARM, CLAMP_LEFT_LEVER, CLAMP_RIGHT_LEVER, CLUTCH_LEVER, COLUMNS, COLUMN_CONTACT_Z, COLUMN_PHASE, COLUMN_STEP,
  COLUMN_WHEEL_POS,
  COUPLING, DEG, HAMMER_LEVER, HOUR_DRIVE, ISOLATOR_LEVER, ISOLATOR_STOP, ISOLATOR_STOP_RADIUS, LEVER_SPRINGS, MINUTE_DRIVE, PAWL, PAWL_ANGLE,
  PAWL_ARM, RETRO, RETRO_ARMS,
  RETRO_LOW, RETRO_MAIN_START_DEG, RETRO_SPLIT_START_DEG, ROLLER_SEAT, ROLLER_SPRING, beakLoop, columnLeverAngle, couplingLoop,
  fingerLoop, hammerFace, heartCamProfile, heartKeying, isolatorRingHole, isolatorRingTeeth, jumperLift, jumperMount, leverSpringAngle,
  pawlLoop, retroLeverAngle, retroSnailLoop, ringAngle, rollerLeverAngle, wrap2pi, wrapPi,
  type ColumnLever, type CounterKey, type LeverSpring, type SpringKey, type StarDrive,
} from './chronoLayout';
import {
  COLUMN_JUMPERS, COLUMN_JUMPER_SPRINGS, PAWLS, PUSHER_ARM, PUSHER_LAYER, PUSHER_LEVERS, PUSHER_SPRINGS, PUSHER_STOPS, PUSHER_STOP_RADIUS,
  SPLIT_BEND, pawlAngle, pawlSpringAngle, pusherLeverAngle, type PusherKey,
} from './chronoPushers';
import { jumperLoops } from './indexWorks';
import { sideBlade } from './sideSpring';
import { direction, distance, polar, turn, turnLoop, type Loop, type Pt } from './planarContact';
import {
  CHRONO_STATE_KEY, hourStarAngle, minuteStarAngle, type ChronoDriveState,
} from './chronoDrive';

export { CHRONO_POS, COLUMN_WHEEL_POS } from './chronoLayout';
export { ChronoMechanismDriver, chronoGraphState } from './chronoDrive';

const TWO_PI = Math.PI * 2;
const TH = CHRONO_THICKNESS;

// ────────────────────────────────────────────────────────────────────────────
// 1. 높이와 굵기
// ────────────────────────────────────────────────────────────────────────────

/** 4번 휠 아버의 밑 피벗 끝(mm). 구동 휠의 축은 그 피벗을 보석 구멍 너머로 늘인 연장이라 여기서 이어져 뒤 플레이트의 보석까지 간다. */
const FOURTH_PIVOT_Z = -10.54;
/** 연장 축의 반지름(mm). 4번 휠의 보석 구멍(0.168)을 지난다. */
const DRIVE_EXTENSION_RADIUS = 0.13;
/** 트레인 브릿지 자유면(뒤쪽, z −10.588)에 박는 반지름 1 보석의 중심 z(mm). 전달 휠 셋의 위 끝이 여기 앉는다. */
const TRAIN_BRIDGE_SEAT_Z = -10.488;
/** 연장 피벗의 보석 반지름(mm). */
const DRIVE_PIVOT_JEWEL_RADIUS = 0.45;
/** 크로노 회전축의 보석 반지름(mm, arborJewels 기본값). */
const CHRONO_JEWEL_RADIUS = 1.0;
/** 뒤 플레이트 자리에 박힌 밑 보석의 중심 z(mm). 보석 윗면이 −13.1이라 s6 밑면(−13.04)과 떨어진다. */
const CHRONO_BOTTOM_JEWEL_Z = jewelSeatZ(BACK_PLATE_INNER_Z, 1, CHRONO_JEWEL_RADIUS);
/** 크로노 휠 브릿지 앞면에 박는 위 보석의 중심 z(mm). */
const CHRONO_TOP_JEWEL_Z = jewelSeatZ(BRIDGE_FACES.chronoWheelBridge[1], 1, CHRONO_JEWEL_RADIUS);
/** 구동 휠(과 클러치 캐리어)·분 이송 아이들러가 도는 고정 스터드의 반지름(mm). */
const WHEEL_STUD_RADIUS = 0.6 * ARBOR_BODY_RATIO;
/** 스플릿 휠의 관(mm): 메인 아버 둘레를 돌며 위쪽에 스플릿 스네일을 끼운다. */
const SPLIT_TUBE = { inner: ARBOR_BODY_RATIO + SLEEVE_GAP, outer: 0.75 } as const;
/**
 * 스플릿 휠 밑면에 매단 결합부의 두 층(s3 안, 가운데 z와 두께). 위층에서 아이솔레이터 링·롤러 레버·스프링이, 아래층에서 결합 캠과
 * 롤러가 돈다.
 */
const COUPLING_UPPER = { z: -12.01, thickness: 0.12 } as const;
const COUPLING_LOWER = { z: -12.145, thickness: 0.11 } as const;
/** 분 이송 핑거의 높이(mm). 시 이송 핑거의 밑으로 지나가게 분 스타(s4)의 아래쪽 절반만 민다. */
const MINUTE_FINGER = { z: -12.41, thickness: 0.14 } as const;

// ────────────────────────────────────────────────────────────────────────────
// 2. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

const loopShape = (loop: Loop): THREE.Shape => new THREE.Shape(loop.map(([x, y]) => new THREE.Vector2(x, y)));
const shifted = (loop: Loop, c: Pt): Pt[] => loop.map(([x, y]): Pt => [x - c[0], y - c[1]]);

function makeGear(
  teeth: number, mat: THREE.Material, boreRadius: number, module: number = CHRONO_MODULE, spokes = 0, thickness = TH,
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({ module, teeth, thickness, boreRadius, spokes }), mat);
}

const at = <T extends THREE.Object3D>(object: T, p: Pt, z: number): T => {
  object.position.set(p[0], p[1], z);
  return object;
};

function pin(r: number, z0: number, z1: number, mat: THREE.Material, p: Pt = [0, 0], segments = 16): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.abs(z1 - z0), segments), mat);
  mesh.rotation.x = Math.PI / 2;
  return at(mesh, p, (z0 + z1) / 2);
}

interface PlateOptions { eye?: number; bore?: number; thickness?: number; chamfer?: number }
/** 무브먼트 좌표로 그린 조각들을 합쳐 피벗을 원점으로 하는 판 한 장으로 깎는다. */
function plate(pivot: Pt, loops: readonly Loop[], mat: THREE.Material, o: PlateOptions = {}): THREE.Mesh {
  const shape = unionShape([discLoop([0, 0], o.eye ?? PIVOT_EYE_RADIUS), ...loops.map((l) => shifted(l, pivot))]);
  return new THREE.Mesh(createFlatPartGeometry(shape, o.thickness ?? TH, { bore: o.bore ?? PIVOT_HOLE_RADIUS, chamfer: o.chamfer }), mat);
}

/** 컬럼 휠을 타는 레버: 판(원점 = 피벗)에서 발 기둥이 컬럼 휠 높이까지 올라가고, 그 끝의 부리가 기둥에 닿는다. */
function columnLever(l: ColumnLever, z: number, loops: readonly Loop[], mat: THREE.Material, o?: PlateOptions): THREE.Group {
  const lever = new THREE.Group();
  const rise = COLUMN_CONTACT_Z - z;
  const axis = COLUMN_WHEEL_POS[l.column];
  const tip = beakLoop(l)[0];
  const heel = polar(BEAK.length - 0.4, l.azimuth + (l.tilt ?? 0), polar(distance(axis, tip), l.azimuth, axis));
  const beak = new THREE.Mesh(createFlatPartGeometry(
    unionShape([beakLoop(l), capsuleLoop(heel, l.post, 0.68), discLoop(l.post, 0.45)].map((p) => shifted(p, l.pivot))), 0.35,
  ), mat);
  beak.position.z = rise;
  lever.add(plate(l.pivot, loops, mat, o), pin(0.35, 0, rise + 0.1, mat, [l.post[0] - l.pivot[0], l.post[1] - l.pivot[1]]), beak);
  return at(lever, l.pivot, z);
}

/** 판스프링(원점 = 고정단). angle은 끝이 뻗는 방향이고, 배가 밀리는 부품 반대쪽으로 부르게 bow로 뒤집는다. */
function blade(length: number, width: number, thickness: number, bow: 1 | -1, mat: THREE.Material): THREE.Mesh {
  const geometry = bladeGeometry(length, width, thickness);
  return new THREE.Mesh(bow < 0 ? geometry : Object.assign(geometry.clone().rotateX(Math.PI), { userData: geometry.userData }), mat);
}

function leverSpring(s: LeverSpring, z: number, mat: THREE.Material, thickness = TH): THREE.Mesh {
  // 팔이 고정단 쪽으로 기운 끝을 찾아, 그 반대쪽으로 배를 부르게 둔다.
  const back = direction(s.tip, s.foot);
  const [near] = [...s.arm].sort((a, b) => Math.cos(direction(s.tip, b) - back) - Math.cos(direction(s.tip, a) - back));
  const rest = direction(s.foot, s.tip);
  const mesh = blade(s.length, s.width, thickness, wrapPi(direction(s.foot, near) - rest) > 0 ? -1 : 1, mat);
  mesh.rotation.z = rest;
  return at(mesh, s.foot, z);
}

/** 점퍼: 고정단에서 뻗은 판스프링 끝에 스타 골로 내려가는 턱을 단 한 몸 부품. */
function jumper(d: StarDrive, z: number, mat: THREE.Material): THREE.Group {
  const { side, length, width, radius, head } = d.jumper;
  const { foot, angle } = jumperMount(d);
  const spring = blade(length, width, TH, side > 0 ? 1 : -1, mat);
  const nose = new THREE.Mesh(createFlatPartGeometry(
    unionShape([capsuleLoop([length, 0], [length, -side * head], radius * 2), discLoop([length, 0], radius * 1.3)]), TH, { chamfer: 0.02 },
  ), mat);
  const arm = new THREE.Group();
  arm.add(spring, nose);
  arm.rotation.z = angle;
  const object = new THREE.Group();
  object.add(arm);
  return at(object, foot, z);
}

/** 아버에 끼우는 하트캠. 해머가 다 누른 자세에서 노치가 해머 면을 보게 돌려 끼운다. */
function heartCam(key: CounterKey, bore: number, mat: THREE.Material): THREE.Mesh {
  const turned = heartKeying(key);
  return new THREE.Mesh(camGeometry((phi) => heartCamProfile(phi - turned), TH, bore, 360), mat);
}

/**
 * 메인 역행 레버의 판(무브먼트 좌표). 부리는 스네일 반대쪽에서 벽을 비켜 들어오는 갈고리이고, 반대쪽 팔 둘이 부채꼴 이를 싣는다.
 */
function retroRackLoops(): Pt[][] {
  const pivot = CHRONO_POS.mainRack;
  const teeth = CHRONO_TEETH.retroSector;
  const info = gearInfo({ module: CHRONO_MODULE, teeth, thickness: TH });
  // 부채꼴의 양 끝은 이 사이 골의 한가운데에서 자른다.
  const pitch = TWO_PI / teeth;
  const gap = (a: number): number => (Math.round(a / pitch - 0.5) + 0.5) * pitch;
  const [lo, hi] = [gap(RETRO_ARMS.angles[0] - 5.5 * DEG), gap(RETRO_ARMS.angles[1] + 5.5 * DEG)];
  const tooth = toothOutline({ module: CHRONO_MODULE, teeth, thickness: TH })
    .map((v) => ({ r: v.length(), a: RETRO_ARMS.angles[0] + wrapPi(Math.atan2(v.y, v.x) - RETRO_ARMS.angles[0]) }))
    .filter((v) => v.a > lo + 0.1 * pitch && v.a < hi - 0.1 * pitch).sort((u, v) => u.a - v.a);
  const inner = info.rootRadius - 0.6;
  const sector = [
    polar(info.rootRadius, lo), ...tooth.map((v) => polar(v.r, v.a)), polar(info.rootRadius, hi),
    ...Array.from({ length: 13 }, (_, i) => polar(inner, hi + ((lo - hi) * i) / 12)),
  ];
  // 갈고리: 스네일 반대쪽에서 벽을 비켜 들어와 부리 끝의 작은 원으로 끝나는 고리 조각.
  const { arm, tip } = RETRO;
  const reach = arm + 0.3;
  const back = RETRO_LOW - 0.36;
  const arc = (r: number, from: number, to: number): Pt[] => Array.from({ length: 9 }, (_, i) => polar(r, from + ((to - from) * i) / 8));
  const curve = [
    ...arc(reach, back, RETRO_LOW - 0.03),
    ...Array.from({ length: 7 }, (_, i) => polar(tip, RETRO_LOW + (Math.PI * i) / 6, polar(arm, RETRO_LOW))),
    ...arc(arm - tip, RETRO_LOW - 0.01, back),
  ];
  const move = (loop: Pt[]): Pt[] => loop.map(([x, y]): Pt => [x + pivot[0], y + pivot[1]]);
  return [
    move(sector), move(curve),
    capsuleLoop(pivot, polar(arm, RETRO_LOW - 0.33, pivot), 0.8),
    ...RETRO_ARMS.angles.map((a) => capsuleLoop(pivot, polar(RETRO_ARMS.length, a, pivot), 0.8)),
  ];
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. 부품 id와 같다. */
export const CHRONO_IDS = {
  driveWheel: 'chronoDriveWheel',
  transmissionPinion: 'chronoTransmissionPinion',
  transmissionA: 'chronoTransmissionA',
  transmissionC: 'chronoTransmissionC',
  transmissionD: 'chronoTransmissionD',
  drivingWheel: 'chronoDrivingWheel',
  clutchCarrier: 'chronoClutchCarrier',
  clutchWheel: 'chronoClutchWheel',
  brake: 'chronoBrake',
  chronoCenter: 'chronoCenterWheel',
  secondsHeart: 'chronoSecondsHeartCam',
  mainSnail: 'chronoMainSnail',
  mainRack: 'chronoMainRack',
  mainRackPinion: 'chronoMainRackPinion',
  splitCam: 'chronoSplitCam',
  splitWheel: 'chronoSplitWheel',
  splitRoller: 'chronoSplitRoller',
  isolatorRing: 'chronoIsolatorRing',
  splitSnail: 'chronoSplitSnail',
  splitRack: 'chronoSplitRack',
  splitRackPinion: 'chronoSplitRackPinion',
  clampLeft: 'chronoClampLeft',
  clampRight: 'chronoClampRight',
  isolator: 'chronoIsolator',
  minuteIdler: 'chronoMinuteIdler',
  minuteStar: 'chronoMinuteStar',
  minuteHeart: 'chronoMinuteHeartCam',
  minuteJumper: 'chronoMinuteJumper',
  hourFinger: 'chronoHourFinger',
  hourStar: 'chronoHourStar',
  hourHeart: 'chronoHourHeartCam',
  hourJumper: 'chronoHourJumper',
  resetHammer: 'chronoResetHammer',
  clutchSpring: 'chronoClutchSpring',
  brakeSpring: 'chronoBrakeSpring',
  clampLeftSpring: 'chronoClampLeftSpring',
  clampRightSpring: 'chronoClampRightSpring',
  isolatorSpring: 'chronoIsolatorSpring',
  hammerSpring: 'chronoHammerSpring',
  mainRackSpring: 'chronoMainRackSpring',
  splitRackSpring: 'chronoSplitRackSpring',
  rollerSpring: 'chronoRollerSpring',
  crownLever: 'chronoCrownLever',
  startHook: 'chronoStartHook',
  resetPawl: 'chronoResetPawl',
  splitLever: 'chronoSplitLever',
  splitPawl: 'chronoSplitPawl',
  startJumper: 'chronoStartJumper',
  splitJumper: 'chronoSplitJumper',
  resetJumper: 'chronoResetJumper',
  crownLeverSpring: 'chronoCrownLeverSpring',
  startHookSpring: 'chronoStartHookSpring',
  resetPawlSpring: 'chronoResetPawlSpring',
  splitLeverSpring: 'chronoSplitLeverSpring',
  splitPawlSpring: 'chronoSplitPawlSpring',
  startJumperSpring: 'chronoStartJumperSpring',
  splitJumperSpring: 'chronoSplitJumperSpring',
  resetJumperSpring: 'chronoResetJumperSpring',
} as const;
type ChronoKey = keyof typeof CHRONO_IDS;
/** 시작/정지 컬럼 휠의 각을 내는 노드. 휠은 assembly가 세우고, 이 휠에 매단 기어 열이 이 노드를 따라 돈다. */
export const START_COLUMN_NODE = 'chronoStartColumn';

export interface ChronographHandle {
  group: THREE.Group;
  parts: PartEntry[];
  objects: Readonly<Record<ChronoKey, THREE.Object3D>>;
  /** 회전 아버와 보석, 고정 스터드, 레버 피벗 나사, 스프링 핀. */
  hardware: HardwareSpec[];
}

/**
 * 라트라팡트 크로노그래프 기구 부품을 만들어 배치한다.
 * 그래프 배선은 registerChronograph가 맡는다.
 */
export function buildChronographWorks(mats: WatchMaterials): ChronographHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const objects = {} as Record<ChronoKey, THREE.Object3D>;
  const P = CHRONO_POS;
  const S = CHRONO_SLICE;
  const T = CHRONO_TEETH;
  const steel = mats.leverSteel;
  // 아버에 끼우는 휠·피니언·캠·스타의 보어(아래 하드웨어의 아버와 같은 굵기).
  const bore = arborBore();
  const studBore = arborBore({ arborRadius: WHEEL_STUD_RADIUS });

  /** 부품을 목록에 올린다. parent를 주면 그 부품에 실려 함께 돈다. */
  const add = (
    key: ChronoKey, object: THREE.Object3D, nameKo: string, ex: [number, number, number], description: string, parent: THREE.Object3D = group,
  ): void => {
    parent.add(object);
    objects[key] = object;
    parts.push({ id: CHRONO_IDS[key], object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'F' });
  };

  // ── 전달 트레인 (4번 휠 → 3배 증속 → 크로노 층) ─────────────────────────
  add('driveWheel', at(makeGear(T.driveWheel, mats.wheel, arborBore({ arborRadius: DRIVE_EXTENSION_RADIUS }), CHRONO_DRIVE_MODULE, 4), P.fourthArbor, S.s5),
    '크로노 구동 휠', [8, -10, -14],
    '4번 휠 아버의 뒤쪽 피벗을 트레인 브릿지 너머로 늘인 연장 피벗에 얹힌 30날 휠이다. 시간당 20회전인 초 트레인을 10날 전달 피니언으로 3배 증속해 크로노 센터 휠의 1분/회전을 만든다.');
  add('transmissionPinion', at(makeGear(T.transmissionPinion, mats.pinion, bore, CHRONO_DRIVE_MODULE), P.transmissionA, S.s5),
    '크로노 전달 피니언', [6, -9, -12],
    '구동 휠에 물려 시간당 60회전(1분/회전)하는 10날 피니언이다. 같은 아버에 전달 휠 1이 마찰로 끼워져 있다.');
  add('transmissionA', at(makeGear(T.transmission, mats.wheel, bore, CHRONO_MODULE, 5), P.transmissionA, S.s6),
    '크로노 전달 휠 1', [6, -8, -16],
    '전달 피니언의 아버에 마찰로 끼운 40날 휠이다. 클러치 휠의 이가 센터 휠의 이와 어긋난 채 들어오면 여기서 이 반 칸 안쪽으로 미끄러져 두 휠을 맞물린다.');
  add('transmissionC', at(makeGear(T.transmission, mats.wheel, bore, CHRONO_MODULE, 5), P.transmissionC, S.s6),
    '크로노 전달 휠 2', [4, -6, -14],
    '초 트레인의 회전을 크로노그래프 브릿지 아래까지 옮기는 40날 아이들러다. 잇수가 같은 아이들러라 회전수는 그대로 지난다.');
  add('transmissionD', at(makeGear(T.transmission, mats.wheel, bore, CHRONO_MODULE, 5), P.transmissionD, S.s6),
    '크로노 전달 휠 3', [2, -4, -14], '전달 트레인의 마지막 아이들러다. 클러치 캐리어가 얹힌 구동 휠을 민다.');
  add('drivingWheel', at(makeGear(T.drivingWheel, mats.wheel, studBore, CHRONO_MODULE, 5), P.drivingWheel, S.s6),
    '클러치 구동 휠', [0, -2, -14],
    '뒤 플레이트에 선 스터드에서 도는 46날 휠이다. 클러치 캐리어가 같은 스터드를 중심으로 흔들려, 캐리어가 어디에 있든 클러치 휠은 이 휠과 계속 물려 있다.');

  // ── 수평 클러치 (캐리어 + 클러치 휠) ────────────────────────────────────
  const clutchCarrier = columnLever(CLUTCH_LEVER, S.s5, [
    capsuleLoop(P.drivingWheel, P.clutchWheel, 0.9), capsuleLoop(P.drivingWheel, CLUTCH_LEVER.post, 0.9), discLoop(P.clutchWheel, 0.62),
  ], steel, { eye: 0.9, bore: studBore });
  const clutchSeat: Pt = [P.clutchWheel[0] - P.drivingWheel[0], P.clutchWheel[1] - P.drivingWheel[1]];
  // 클러치 휠이 도는 스터드: 캐리어 밑으로 내려와 끝의 턱이 휠을 받친다.
  const clutchFloor = S.s6 - TH / 2 - S.s5;
  clutchCarrier.add(pin(WHEEL_STUD_RADIUS, 0, clutchFloor - 0.04, mats.polishedSteel, clutchSeat), pin(0.45, clutchFloor - 0.01, clutchFloor - 0.07, mats.polishedSteel, clutchSeat));
  add('clutchCarrier', clutchCarrier, '클러치 캐리어 레버', [0, 4, -16],
    '시작/정지 컬럼 휠의 기둥이 발을 밀면 끝에 실은 클러치 휠을 크로노 센터 휠에 물리고, 골이 오면 스프링이 떼어 놓는 레버다. 구동 휠의 스터드가 곧 피벗이다.');
  add('clutchWheel', at(makeGear(T.clutch, mats.steelWheel, studBore), clutchSeat, S.s6 - S.s5), '클러치 휠', [2, 0, -6],
    '캐리어 끝의 스터드에서 도는 24날 휠이다. 시작하면 크로노 센터 휠에 물려 초 트레인을 잇고, 정지하면 캐리어를 따라 0.5mm 물러나 이가 빠진다.', clutchCarrier);

  // ── 크로노 센터 아버 (센터 휠 · 하트캠 · 메인 스네일 · 결합 캠) ──────────
  add('chronoCenter', at(makeGear(T.chronoCenter, mats.wheel, bore, CHRONO_MODULE, 5), P.chronoCenter, S.s6), '크로노 센터 휠', [0, 6, -18],
    '크로노그래프 초를 세는 40날 휠이다. 클러치 휠에 물린 동안 정확히 1분에 한 바퀴 돌고, 옆의 분 이송 아이들러도 함께 돌린다.');
  add('secondsHeart', at(heartCam('center', bore, mats.polishedSteel), P.chronoCenter, S.s5), '초 하트캠', [-2, 6, -18],
    '크로노 센터 아버의 하트 곡선 캠이다. 해머의 평평한 면이 어느 각도에서 눌러도 캠의 나선면이 0점 쪽으로 밀려 초침이 귀령한다.');
  const mainSnail = new THREE.Mesh(createFlatPartGeometry(loopShape(retroSnailLoop(180)), TH, { bore }), mats.polishedSteel);
  add('mainSnail', at(mainSnail, P.chronoCenter, S.s4), '메인 역행 스네일', [-4, 6, -18],
    '크로노 센터 아버의 나선 캠이다. 1분 동안 메인 역행 레버를 고르게 밀어 올렸다가, 60초에 벽을 지나며 레버를 한순간에 떨어뜨린다.');
  const splitCam = new THREE.Mesh(
    createFlatPartGeometry(loopShape(couplingLoop(120)), COUPLING_LOWER.thickness, { bore, chamfer: 0.015 }), mats.polishedSteel,
  );
  add('splitCam', at(splitCam, P.chronoCenter, COUPLING_LOWER.z), '스플릿 결합 캠', [4, 8, -18],
    '크로노 센터 아버에 박힌, 홈 하나가 난 나선 캠이다. 평소에는 스플릿 휠의 롤러가 홈에 앉아 두 초침이 함께 돌고, 집게를 풀면 롤러가 나선을 타고 내려가 스플릿 바늘을 메인 바늘까지 앞으로 데려온다.');

  // ── 역행 레버 둘과 피니언 ───────────────────────────────────────────────
  const retroLoops = retroRackLoops();
  const mainRack = plate(P.mainRack, retroLoops, steel);
  add('mainRack', at(mainRack, P.mainRack, S.s4), '메인 역행 랙', [-10, 4, -18],
    '부리로 메인 역행 스네일을 읽는 레버다. 1분에 15° 밀려 올라가며 반대쪽 60날 부채꼴로 피니언을 90° 돌리고, 스네일의 벽에서 떨어지면 스프링에 끌려 단번에 0초로 돌아온다.');
  add('mainRackPinion', at(makeGear(T.retroPinion, mats.pinion, bore), P.mainPinion, S.s4), '메인 역행 랙 피니언', [-8, 6, -18],
    '메인 역행 랙의 부채꼴에 물린 10날 피니언이다. 랙의 15°를 크로노 초침의 90° 부채꼴로 키운다.');
  const splitRack = new THREE.Mesh(mainRack.geometry.clone().rotateZ(Math.PI / 2), steel);
  splitRack.geometry.userData = mainRack.geometry.userData;
  add('splitRack', at(splitRack, P.splitRack, S.s1), '스플릿 역행 랙', [0, -6, -18],
    '스플릿 스네일을 읽는 두 번째 역행 레버다. 메인 쪽과 똑같은 짜임을 센터 둘레로 90° 돌려 놓아 두 부채꼴의 눈금이 정확히 겹친다.');
  add('splitRackPinion', at(makeGear(T.retroPinion, mats.pinion, bore), P.splitPinion, S.s1), '스플릿 역행 랙 피니언', [2, -8, -18],
    '스플릿 역행 랙의 부채꼴에 물린 10날 피니언이다. 반대편 부채꼴의 스플릿 초침을 움직인다.');

  // ── 스플릿 휠과 거기 실린 결합부 ────────────────────────────────────────
  const splitWheel = new THREE.Group();
  const upper = COUPLING_UPPER.z - S.s2;
  const lower = COUPLING_LOWER.z - S.s2;
  const under = -TH / 2;
  const upperFloor = upper - COUPLING_UPPER.thickness / 2;
  splitWheel.add(
    makeGear(T.splitWheel, mats.wheel, SPLIT_TUBE.inner, CHRONO_SPLIT_MODULE),
    new THREE.Mesh(tube(SPLIT_TUBE.inner, SPLIT_TUBE.outer, TH / 2 - 0.02, S.s1 + TH / 2 - S.s2), mats.wheel),
    // 롤러 레버의 피벗, 롤러 스프링의 핀, 링을 안에서 안내하는 기둥 셋(머리가 링을 받친다).
    pin(PIVOT_HOLE_RADIUS - 0.02, under + 0.02, upperFloor - 0.05, mats.polishedSteel, COUPLING.pivot),
    pin(0.36, upperFloor - 0.01, upperFloor - 0.08, mats.polishedSteel, COUPLING.pivot),
    pin(0.15, under + 0.02, upperFloor - 0.04, mats.polishedSteel, ROLLER_SPRING.foot),
    ...RING_POSTS.flatMap((p) => [
      pin(RING_POST_RADIUS, under + 0.02, upperFloor - 0.05, mats.polishedSteel, p), pin(0.32, upperFloor - 0.01, upperFloor - 0.08, mats.polishedSteel, p),
    ]),
  );
  add('splitWheel', at(splitWheel, P.chronoCenter, S.s2), '스플릿 휠', [2, 8, -18],
    '크로노 센터 아버 둘레를 관으로 도는 84날 휠이다. 평소에는 밑면에 실은 롤러가 결합 캠의 홈에 앉아 메인과 함께 돌고, 집게가 테를 물면 스플릿 바늘만 멈춘다.');
  const splitSnail = new THREE.Mesh(
    createFlatPartGeometry(loopShape(turnLoop(retroSnailLoop(180), Math.PI / 2)), TH, { bore: SPLIT_TUBE.outer + 0.005 }), mats.polishedSteel,
  );
  add('splitSnail', at(splitSnail, P.chronoCenter, S.s1), '스플릿 역행 스네일', [6, 8, -18],
    '스플릿 휠의 관에 끼운 나선 캠이다. 스플릿 역행 랙을 메인과 똑같이 밀어 올리고 60초에 떨어뜨린다.');

  // 롤러 레버: 위층의 레버 판에서 내려온 핀이 아래층의 루비 롤러를 싣는다.
  const splitRoller = new THREE.Group();
  const local = (p: Pt): Pt => [p[0] - COUPLING.pivot[0], p[1] - COUPLING.pivot[1]];
  const roller = new THREE.Mesh(tube(0.1, COUPLING.roller, -COUPLING_LOWER.thickness / 2, COUPLING_LOWER.thickness / 2), mats.ruby);
  const seat = local(ROLLER_SEAT);
  splitRoller.add(
    plate(COUPLING.pivot, [
      capsuleLoop(COUPLING.pivot, ROLLER_SEAT, 0.36), capsuleLoop(COUPLING.pivot, COUPLING.tail, COUPLING.tailRadius * 2),
    ], steel, { eye: 0.44, thickness: COUPLING_UPPER.thickness }),
    pin(0.095, 0, lower - upper - COUPLING_LOWER.thickness / 2, mats.polishedSteel, seat),
    at(roller, seat, lower - upper),
  );
  add('splitRoller', at(splitRoller, COUPLING.pivot, upper), '스플릿 롤러 레버', [0, -4, -5],
    '스플릿 휠에 실려 끝의 루비 롤러로 결합 캠을 누르는 레버다. 아이솔레이터 링의 턱이 꼬리를 밀면 롤러가 캠에서 완전히 떨어진다.', splitWheel);
  const ring = new THREE.Mesh((() => {
    const shape = loopShape(isolatorRingTeeth());
    shape.holes.push(new THREE.Path(isolatorRingHole().map(([x, y]) => new THREE.Vector2(x, y)).reverse()));
    return createFlatPartGeometry(shape, COUPLING_UPPER.thickness, { chamfer: 0.015 });
  })(), mats.steelWheel);
  ring.position.z = upper;
  add('isolatorRing', ring, '아이솔레이터 링', [4, -6, -5],
    '스플릿 휠의 기둥 셋이 안내하는 90날 고리다. 아이솔레이터의 멈춤쇠가 이를 걸어 돌리면 안쪽으로 솟은 턱이 롤러 레버의 꼬리를 밀어 올린다. 스플릿 휠이 어느 각에 서 있어도 똑같이 작동한다.', splitWheel);
  add('rollerSpring', leverSpring(ROLLER_SPRING, upper, mats.springSteel, COUPLING_UPPER.thickness),
    '롤러 스프링', [-4, -4, -5], '롤러 레버의 꼬리를 바깥으로 밀어 롤러를 결합 캠에 붙이는 판스프링이다. 이 힘이 나선을 타고 스플릿 바늘을 메인 바늘까지 데려온다.', splitWheel);

  // ── 집게 한 쌍 · 아이솔레이터 ───────────────────────────────────────────
  const clampPath = (l: ColumnLever, sd: 1 | -1): Pt[] => [
    l.pivot, [CLAMP_ARM.x * sd, 14.2], [CLAMP_ARM.x * sd, 17.5], [5.4 * sd, 20.5], l.post,
  ];
  add('clampLeft', columnLever(CLAMP_LEFT_LEVER, S.s2, pathLoops(clampPath(CLAMP_LEFT_LEVER, -1), CLAMP_ARM.width), steel), '스플릿 집게 (좌)', [-6, 6, -18],
    '스플릿 컬럼 휠의 골이 발을 놓아 주면 스프링이 안쪽 모서리를 스플릿 휠의 테에 붙이는 집게다. 반대편 집게와 짝을 이뤄 축에 옆힘을 주지 않고 잡는다.');
  add('clampRight', columnLever(CLAMP_RIGHT_LEVER, S.s2, pathLoops(clampPath(CLAMP_RIGHT_LEVER, 1), CLAMP_ARM.width), steel), '스플릿 집게 (우)', [6, 6, -18],
    '좌측 집게와 마주 보고 스플릿 휠을 무는 집게다. 두 집게가 동시에 닿아야 스플릿 바늘이 흔들림 없이 선다.');
  add('isolator', columnLever(ISOLATOR_LEVER, S.s3, [
    capsuleLoop(ISOLATOR_LEVER.pivot, ISOLATOR_LEVER.post, 0.8),
    capsuleLoop(ISOLATOR_LEVER.pivot, polar(PAWL.reach - PAWL.wedge - 0.12, PAWL_ANGLE, ISOLATOR_LEVER.pivot), PAWL_ARM), pawlLoop(),
  ], steel, { chamfer: 0.01 }), '아이솔레이터', [0, 10, -18],
  '스플릿이 걸리면 멈춤쇠로 아이솔레이터 링을 돌려 롤러를 결합 캠에서 들어 올리는 레버다. 덕분에 스플릿을 오래 세워 둬도 롤러가 도는 캠을 누르지 않아 초 트레인에 부담이 가지 않는다.');

  // ── 분 카운터 ───────────────────────────────────────────────────────────
  // 이송 아이들러: 밑(s6)의 40날 휠과 위(s4)의 핑거를 슬리브로 이은 한 몸.
  const idler = new THREE.Group();
  const fingerZ = MINUTE_FINGER.z - S.s6;
  const idlerRest = meshedAngle(0, T.chronoCenter, T.minuteIdler, direction(P.chronoCenter, P.minuteIdler));
  const minuteFingerAngle = direction(MINUTE_DRIVE.finger, MINUTE_DRIVE.star) + MINUTE_DRIVE.sense * MINUTE_DRIVE.parked;
  idler.add(
    makeGear(T.minuteIdler, mats.wheel, studBore, CHRONO_MODULE, 5),
    new THREE.Mesh(tube(studBore, 0.6, 0, fingerZ), mats.wheel),
    at(new THREE.Mesh(createFlatPartGeometry(
      unionShape([discLoop([0, 0], 0.6), turnLoop(fingerLoop(MINUTE_DRIVE), minuteFingerAngle - idlerRest)]), MINUTE_FINGER.thickness, { bore: studBore, chamfer: 0.015 },
    ), steel), [0, 0], fingerZ),
  );
  add('minuteIdler', at(idler, P.minuteIdler, S.s6), '분 이송 아이들러', [6, 4, -18],
    '센터 휠에 1:1로 물려 반대로 도는 40날 휠이다. 1분에 한 바퀴 돌며 위에 붙은 핑거가 분 카운터 스타를 한 칸 넘긴다.');
  const starGeometry = (d: StarDrive): THREE.BufferGeometry => {
    const g = starWheelGeometry(d.teeth, d.tip, d.root, TH, bore);
    return Object.assign(g.clone().rotateZ(d.jumper.azimuth), { userData: g.userData });
  };
  add('minuteStar', at(new THREE.Mesh(starGeometry(MINUTE_DRIVE), mats.steelWheel), P.minuteCounter, S.s4), '분 카운터 휠', [8, 4, -18],
    '60치 스타 휠이다. 이송 핑거가 1분마다 한 칸씩 넘긴다. 아버에는 마찰로 끼워져, 귀령할 때 스타는 점퍼에 잡힌 채 아버와 바늘만 0으로 돌아간다.');
  add('minuteHeart', at(heartCam('minute', bore, mats.polishedSteel), P.minuteCounter, S.s5), '분 카운터 하트캠', [8, 2, -18],
    '분 카운터 아버에 박힌 하트캠이다. 해머의 두 번째 면이 이 캠을 눌러 분 카운터도 함께 0으로 돌아간다.');
  add('minuteJumper', jumper(MINUTE_DRIVE, S.s4, mats.springSteel), '분 카운터 점퍼', [10, 2, -18],
    '판스프링 끝의 턱이 스타의 골에 눌러 앉아, 핑거가 반 칸을 넘기면 나머지를 스스로 채우고 카운터가 어중간한 자리에 서지 않게 잡는다.');
  const hourFingerAngle = direction(HOUR_DRIVE.finger, HOUR_DRIVE.star) + HOUR_DRIVE.sense * HOUR_DRIVE.parked;
  add('hourFinger', at(new THREE.Mesh(createFlatPartGeometry(
    unionShape([discLoop([0, 0], 0.85), turnLoop(fingerLoop(HOUR_DRIVE), hourFingerAngle)]), TH, { bore },
  ), steel), P.minuteCounter, S.s3), '시 카운터 이송 핑거', [8, 0, -18],
  '분 카운터 아버에 박힌 이송 핑거다. 분 카운터가 한 바퀴(60분) 돌 때마다 12치 시 카운터를 한 칸 민다 — 이것이 60:1 감속이다.');

  // ── 12시간 카운터 ───────────────────────────────────────────────────────
  add('hourStar', at(new THREE.Mesh(starGeometry(HOUR_DRIVE), mats.steelWheel), P.hourCounter, S.s3), '12시간 카운터 휠', [12, 6, -18],
    '12치 스타 휠이다. 분 카운터의 핑거가 직접 밀어 반대로 돌고, 바늘로 가는 기어 열이 방향을 되돌린다. 한 칸이 한 시간이라 12시간에 한 바퀴 돈다.');
  add('hourHeart', at(heartCam('hour', bore, mats.polishedSteel), P.hourCounter, S.s5), '시 카운터 하트캠', [12, 4, -18],
    '시 카운터 아버에 박힌 하트캠이다. 해머의 세 번째 면이 눌러 12시간 카운터까지 한 번에 귀령시킨다.');
  add('hourJumper', jumper(HOUR_DRIVE, S.s3, mats.springSteel), '시 카운터 점퍼', [14, 4, -18],
    '12치 스타의 골을 눌러 시 카운터 바늘이 눈금 위에 정확히 서게 하는 판스프링 점퍼다.');

  // ── 리셋 해머 (3면) · 브레이크 ──────────────────────────────────────────
  // 세 면은 다 눌린 자세에서 각 하트캠의 노치에 평평하게 닿게 그리고, 기둥 위 자세(각 0)로 되돌려 깎는다.
  const pads = (['center', 'minute', 'hour'] as const).map((key) => {
    const { point, normal } = hammerFace(key);
    const corner = (out: number, side: number): Pt => turn(polar(out, normal, polar(side, normal + Math.PI / 2, point)), -HAMMER_LEVER.limit!, HAMMER_LEVER.pivot);
    return { loop: [corner(0, -1.4), corner(0.7, -1.4), corner(0.7, 1.4), corner(0, 1.4)], root: corner(0.36, -1.05), far: corner(0.36, 1.05) };
  });
  const nearRoot = (p: { root: Pt; far: Pt }): Pt => (
    distance(p.root, HAMMER_LEVER.pivot) < distance(p.far, HAMMER_LEVER.pivot) ? p.root : p.far);
  add('resetHammer', columnLever(HAMMER_LEVER, S.s5, [
    ...pads.map((p) => p.loop),
    ...pathLoops([nearRoot(pads[0]), [4, 22.3], HAMMER_LEVER.pivot], 0.9), ...pathLoops([nearRoot(pads[1]), HAMMER_LEVER.pivot], 0.88),
    ...pathLoops([nearRoot(pads[2]), [13.9, 20.5], HAMMER_LEVER.pivot], 0.86), capsuleLoop(HAMMER_LEVER.pivot, HAMMER_LEVER.post, 0.8),
  ], steel, { eye: 0.8 }), '리셋 해머 (3면)', [6, 10, -18],
  '초·분·시 하트캠을 동시에 누르는 세 면짜리 해머다. 귀령 컬럼 휠의 골이 발을 놓아 주면 스프링이 해머를 캠에 떨어뜨려 세 카운터가 한꺼번에 0으로 돌아가고, 다음 기둥이 해머를 다시 들어 올린다.');
  const padRest = turn(BRAKE_PAD, BRAKE_LEVER.limit!, BRAKE_LEVER.pivot);
  add('brake', columnLever(BRAKE_LEVER, S.s6, [
    capsuleLoop(BRAKE_LEVER.pivot, padRest, 0.7), discLoop(padRest, BRAKE_PAD_RADIUS), capsuleLoop(BRAKE_LEVER.pivot, BRAKE_LEVER.post, 0.8),
  ], steel), '브레이크 레버', [-8, 8, -18],
  '정지할 때 크로노 센터 휠의 테를 눌러 잡는 블로킹 레버다. 클러치 캐리어와 같은 컬럼 휠을 기둥 하나 어긋나게 읽어, 클러치가 빠지면 물리고 클러치가 물리면 떨어진다.');

  // ── 레버 스프링 ─────────────────────────────────────────────────────────
  const spring = (key: SpringKey, z: number, nameKo: string, ex: [number, number, number], description: string): void => {
    add(`${key}Spring`, leverSpring(LEVER_SPRINGS[key], z, mats.springSteel), nameKo, ex, description);
  };
  spring('clutch', S.s5, '클러치 캐리어 스프링', [-4, 2, -20], '컬럼 휠의 골이 오면 클러치 캐리어를 밀어 클러치 휠을 센터 휠에서 떼어 놓는 판스프링이다.');
  spring('brake', S.s6, '브레이크 스프링', [-10, 4, -20], '브레이크 패드를 센터 휠의 테에 누르는 판스프링이다. 이 힘이 정지한 초침을 붙든다.');
  spring('clampLeft', S.s2, '집게 스프링 (좌)', [-8, 8, -14], '왼쪽 집게를 스플릿 휠 쪽으로 미는 판스프링이다.');
  spring('clampRight', S.s2, '집게 스프링 (우)', [8, 8, -14], '오른쪽 집게를 스플릿 휠 쪽으로 미는 판스프링이다.');
  spring('isolator', S.s3, '아이솔레이터 스프링', [4, 12, -14], '컬럼 휠의 골이 오면 아이솔레이터를 떨어뜨려 멈춤쇠가 링을 돌리게 하는 판스프링이다.');
  spring('hammer', S.s5, '리셋 해머 스프링', [10, 8, -20], '리셋 해머를 하트캠에 떨어뜨리는 굵은 판스프링이다. 세 카운터를 0으로 돌리는 힘이 모두 여기서 나온다.');
  spring('mainRack', S.s4, '메인 역행 랙 스프링', [-12, 6, -20], '메인 역행 랙의 부리를 스네일에 붙이고, 벽에서 떨어질 때 초침을 0초로 튕겨 보내는 판스프링이다.');
  spring('splitRack', S.s1, '스플릿 역행 랙 스프링', [0, -10, -14], '스플릿 역행 랙의 부리를 스네일에 붙이고 60초에 스플릿 초침을 0초로 튕겨 보내는 판스프링이다.');

  // ── 푸셔 → 레버 → 폴 → 컬럼 휠의 래칫 ───────────────────────────────────
  const PL = PUSHER_LAYER;
  const pawlDrop = PL.pawl - PL.lever;
  /** 레버에 박은 폴의 축: 폴을 지나 밑의 머리가 받친다. */
  const pawlPin = (p: Pt, pivot: Pt): THREE.Mesh[] => {
    const [at0] = shifted([p], pivot);
    const floor = pawlDrop - PL.thickness / 2;
    return [
      pin(PIVOT_HOLE_RADIUS - 0.02, 0, floor - 0.05, mats.polishedSteel, at0), pin(0.36, floor - 0.01, floor - 0.1, mats.polishedSteel, at0),
    ];
  };
  // 크라운 레버: 위팔은 스템 밑에, 아래팔은 컬럼 휠의 높이에 있고, 둘을 잇는 축이 크로노그래프 브릿지의 구멍에서 돈다.
  const crown = PUSHER_LEVERS.crown;
  const crownLever = new THREE.Group();
  const [bridgeLow, bridgeHigh] = BRIDGE_FACES.chronoBridge;
  const upper0 = plate(crown.pivot, pathLoops([crown.pivot, ...crown.bar], crown.barWidth), steel, { eye: CROWN_HUB_RADIUS, bore: 0, thickness: CROWN_BAR.thickness });
  upper0.position.z = CROWN_BAR.z - PL.lever;
  crownLever.add(
    plate(crown.pivot, [
      ...[PAWLS[0].pin, PAWLS[2].pin].map((p) => capsuleLoop(crown.pivot, p, PUSHER_ARM)), capsuleLoop(PAWLS[0].pin, PAWLS[2].pin, PUSHER_ARM),
    ], steel, { eye: CROWN_HUB_RADIUS, bore: 0, thickness: PL.thickness }),
    upper0,
    pin(CROWN_ARBOR_RADIUS, 0, CROWN_BAR.z - PL.lever, mats.polishedSteel, [0, 0], 24),
    // 브릿지 양쪽의 허브가 축이 위아래로 밀리지 않게 막는다.
    pin(CROWN_HUB_RADIUS, 0, bridgeLow - 0.02 - PL.lever, steel, [0, 0], 32),
    pin(CROWN_HUB_RADIUS, bridgeHigh + 0.02 - PL.lever, CROWN_BAR.z - PL.lever, steel, [0, 0], 32),
    ...pawlPin(PAWLS[0].pin, crown.pivot), ...pawlPin(PAWLS[2].pin, crown.pivot),
  );
  add('crownLever', at(crownLever, crown.pivot, PL.lever), '크라운 푸셔 레버', [6, 14, -8],
    '크라운 푸셔의 대가 스템 속을 지나와 위팔을 누르면 도는 레버다. 축이 크로노그래프 브릿지를 지나 아래팔로 이어지고, 그 끝의 갈고리와 폴이 시작/정지 휠과 귀령 휠을 함께 한 칸씩 넘긴다.');
  const split = PUSHER_LEVERS.split;
  const splitLever = plate(split.pivot, [
    ...pathLoops([split.pivot, SPLIT_BEND, split.heel], PUSHER_ARM), capsuleLoop(split.pivot, PAWLS[1].pin, PUSHER_ARM),
  ], steel, { thickness: PL.thickness });
  const splitLeverGroup = new THREE.Group();
  splitLeverGroup.add(splitLever, ...pawlPin(PAWLS[1].pin, split.pivot));
  add('splitLever', at(splitLeverGroup, split.pivot, PL.lever), '스플릿 푸셔 레버', [-10, 14, -12],
    '11시 라트라팡트 푸셔의 발이 뒤꿈치를 누르면 도는 레버다. 반대쪽 끝의 폴이 스플릿 컬럼 휠을 한 칸 넘긴다.');
  const pawlPlate = (i: number): THREE.Mesh => {
    const p = PAWLS[i];
    return plate(p.pin, [...p.body, p.nose], steel, { eye: 0.42, thickness: PL.thickness, chamfer: 0.03 });
  };
  const carried = (i: number, pivot: Pt): THREE.Mesh => at(pawlPlate(i), shifted([PAWLS[i].pin], pivot)[0], pawlDrop);
  add('startHook', carried(0, crown.pivot), '시작/정지 갈고리', [-6, -4, -4],
    '크라운 레버에 매달린 긴 갈고리 폴이다. 레버가 돌면 끝의 부리가 시작/정지 컬럼 휠의 래칫 이를 끌어당겨 한 칸 돌린다.', crownLever);
  add('resetPawl', carried(2, crown.pivot), '귀령 폴', [6, -4, -4],
    '크라운 레버에 매달린 폴이다. 갈고리와 같은 순간에 귀령 컬럼 휠의 이를 밀어 한 칸 돌린다. 레버가 돌아올 때는 다음 이의 등을 타 넘는다.', crownLever);
  add('splitPawl', carried(1, split.pivot), '스플릿 폴', [4, 4, -4],
    '스플릿 레버에 매달린 폴이다. 푸셔를 누를 때마다 스플릿 컬럼 휠의 이를 밀어 한 칸 돌린다.', splitLeverGroup);

  const columnName = ['시작/정지', '스플릿', '귀령'] as const;
  (['startJumper', 'splitJumper', 'resetJumper'] as const).forEach((key, i) => {
    const j = COLUMN_JUMPERS[i];
    const ex: [number, number, number] = [COLUMN_WHEEL_POS[i][0] * 0.6, COLUMN_WHEEL_POS[i][1] * 0.5, -18];
    const lever = new THREE.Mesh(
      createFlatPartGeometry(unionShape(jumperLoops(j)), PL.thickness, { bore: PIVOT_HOLE_RADIUS, chamfer: 0.02 }), steel,
    );
    add(key, at(lever, j.pivot, PL.pawl), `${columnName[i]} 휠 점퍼`, ex,
      `${columnName[i]} 컬럼 휠의 래칫 골에 앉아 휠을 칸마다 정확히 세우는 점퍼다. 폴이 이끝을 넘기면 나머지를 스스로 채우고, 폴이 돌아갈 때 휠이 끌려가지 않게 붙든다.`);
    const spec = COLUMN_JUMPER_SPRINGS[i];
    add(`${key}Spring`, at(sideBlade(spec, mats.springSteel, PL.thickness), spec.root, PL.pawl), `${columnName[i]} 휠 점퍼 스프링`,
      [ex[0], ex[1] + 3, -22], `점퍼를 ${columnName[i]} 컬럼 휠의 래칫에 누르는 판스프링이다.`);
  });
  const pusherSpring = (key: keyof typeof PUSHER_SPRINGS, z: number, nameKo: string, ex: [number, number, number], description: string): void => {
    add(`${key}Spring`, leverSpring(PUSHER_SPRINGS[key], z, mats.springSteel, PL.thickness), nameKo, ex, description);
  };
  pusherSpring('crownLever', PL.lever, '크라운 레버 스프링', [12, 14, -14], '크라운 레버를 멈춤 핀으로 되돌리며 푸셔까지 밀어 올리는 판스프링이다.');
  pusherSpring('splitLever', PL.lever, '스플릿 레버 스프링', [-14, 12, -14], '스플릿 레버를 멈춤 핀으로 되돌리며 11시 푸셔를 밖으로 밀어내는 판스프링이다.');
  pusherSpring('startHook', PL.pawl, '갈고리 스프링', [2, -8, -18], '갈고리의 부리를 시작/정지 컬럼 휠의 골에 눌러 붙이는 판스프링이다.');
  pusherSpring('resetPawl', PL.pawl, '귀령 폴 스프링', [12, -8, -18], '귀령 폴의 부리를 귀령 컬럼 휠의 골에 눌러 붙이는 판스프링이다.');
  pusherSpring('splitPawl', PL.pawl, '스플릿 폴 스프링', [-6, 16, -18], '스플릿 폴의 부리를 스플릿 컬럼 휠의 골에 눌러 붙이는 판스프링이다.');

  const xy = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
  const bridge = BRIDGE_FACES.chronoWheelBridge[0];
  const half = TH / 2;
  const hardware: HardwareSpec[] = [
    // 구동 휠의 연장 피벗: 4번 휠 보석 바로 밑에서 뒤 플레이트의 보석까지. 위 끝은 4번 휠 아버로 이어져 보석이 없다.
    {
      kind: 'arbor', owner: CHRONO_IDS.driveWheel, ...xy(P.fourthArbor),
      zTop: FOURTH_PIVOT_Z, zBottom: jewelSeatZ(BACK_PLATE_INNER_Z, 1, DRIVE_PIVOT_JEWEL_RADIUS),
      r: DRIVE_PIVOT_JEWEL_RADIUS, arborRadius: DRIVE_EXTENSION_RADIUS, top: 'plain', bottom: { mount: 'backPlate' },
    },
    // 전달 휠 셋: 위 끝은 트레인 브릿지 자유면에, 밑 끝은 뒤 플레이트에 박힌 보석에 앉는다.
    ...arborJewels(
      {
        [CHRONO_IDS.transmissionPinion]: xy(P.transmissionA), [CHRONO_IDS.transmissionC]: xy(P.transmissionC),
        [CHRONO_IDS.transmissionD]: xy(P.transmissionD),
      },
      TRAIN_BRIDGE_SEAT_Z, CHRONO_BOTTOM_JEWEL_Z,
    ).map((a): HardwareSpec => ({ ...a, top: { mount: 'trainBridge' }, bottom: { mount: 'backPlate' } })),
    // 크로노 센터: 밑 보석은 뒤 플레이트, 위 보석은 크로노 휠 브릿지에 박힌다.
    ...arborJewels({ [CHRONO_IDS.chronoCenter]: xy(P.chronoCenter) }, CHRONO_TOP_JEWEL_Z, CHRONO_BOTTOM_JEWEL_Z)
      .map((a): HardwareSpec => ({ ...a, top: { mount: 'chronoWheelBridge' }, bottom: { mount: 'backPlate' } })),
    // 역행 피니언 둘과 카운터 둘의 축은 크로노 휠 브릿지의 구멍(베어링)을 지나, 위 끝에 바늘로 가는 휠(핸드 웍스)을 싣는다.
    ...([
      [CHRONO_IDS.mainRackPinion, P.mainPinion, -9.41], [CHRONO_IDS.splitRackPinion, P.splitPinion, -7.14],
      [CHRONO_IDS.minuteHeart, P.minuteCounter, -8.24], [CHRONO_IDS.hourHeart, P.hourCounter, -8.71],
    ] as const).map(([owner, p, zTop]): HardwareSpec => ({
      kind: 'arbor', owner, ...xy(p), zTop, zBottom: CHRONO_BOTTOM_JEWEL_Z, r: CHRONO_JEWEL_RADIUS,
      top: 'plain', bottom: { mount: 'backPlate' },
    })),
    ...studAxles({ [CHRONO_IDS.drivingWheel]: xy(P.drivingWheel) }, BACK_PLATE_INNER_Z, S.s5 + half + 0.02, WHEEL_STUD_RADIUS),
    // 분 이송 아이들러는 위로 시 이송 핑거가 지나가, 캡 나사 대신 얇은 와셔로 막는다.
    ...studAxles({ [CHRONO_IDS.minuteIdler]: xy(P.minuteIdler) }, BACK_PLATE_INNER_Z, IDLER_WASHER_Z + 0.08, WHEEL_STUD_RADIUS, false),
    ...stopWashers({ [CHRONO_IDS.minuteIdler]: xy(P.minuteIdler) }, IDLER_WASHER_Z, WHEEL_STUD_RADIUS),
    // 맨 밑 슬라이스(s6)의 브레이크는 뒤 플레이트에, 맨 위(s1)의 스플릿 랙은 크로노 휠 브릿지에 피벗 나사로 바로 건다.
    ...pivotScrews(parts, [CHRONO_IDS.brake], half),
    ...pivotScrews(parts, [CHRONO_IDS.splitRack], half, true),
    ...studScrews(parts, [CHRONO_IDS.resetHammer], half, BACK_PLATE_INNER_Z),
    ...studScrews(parts, [CHRONO_IDS.mainRack, CHRONO_IDS.clampLeft, CHRONO_IDS.clampRight, CHRONO_IDS.isolator], half, bridge),
    // 스프링과 점퍼의 고정단은 핀으로 판에 꽂는다.
    ...springPins(parts, [
      CHRONO_IDS.clutchSpring, CHRONO_IDS.brakeSpring, CHRONO_IDS.hammerSpring, CHRONO_IDS.mainRackSpring, CHRONO_IDS.minuteJumper, CHRONO_IDS.hourJumper,
    ], half, BACK_PLATE_INNER_Z),
    ...springPins(parts, [
      CHRONO_IDS.clampLeftSpring, CHRONO_IDS.clampRightSpring, CHRONO_IDS.isolatorSpring, CHRONO_IDS.splitRackSpring,
    ], half, bridge),
    // 골 위를 지나는 아이솔레이터가 쉬는 자리보다 더 떨어지지 않게 받친다.
    {
      kind: 'steadyPin', owner: CHRONO_IDS.isolator, ...xy(ISOLATOR_STOP), z: bridge - 0.005, r: ISOLATOR_STOP_RADIUS,
      length: bridge - 0.005 - (S.s3 - half - 0.05), back: true,
    },
    // 푸셔 기구는 크로노그래프 브릿지 밑면에 매단다. 멈춤 핀은 레버가 쉬는 자리를 정한다.
    ...studScrews(parts, [CHRONO_IDS.splitLever, CHRONO_IDS.startJumper, CHRONO_IDS.splitJumper, CHRONO_IDS.resetJumper], PL.thickness / 2, bridgeLow),
    ...springPins(parts, [
      CHRONO_IDS.crownLeverSpring, CHRONO_IDS.splitLeverSpring, CHRONO_IDS.startHookSpring, CHRONO_IDS.resetPawlSpring, CHRONO_IDS.splitPawlSpring,
      CHRONO_IDS.startJumperSpring, CHRONO_IDS.splitJumperSpring, CHRONO_IDS.resetJumperSpring,
    ], PL.thickness / 2, bridgeLow),
    ...(['crown', 'split'] as const).map((key): HardwareSpec => ({
      kind: 'steadyPin', owner: CHRONO_IDS[`${key}Lever`], ...xy(PUSHER_STOPS[key]), z: bridgeLow - 0.005, r: PUSHER_STOP_RADIUS,
      length: bridgeLow - 0.005 - (PL.lever - PL.thickness / 2 - 0.05), back: true,
    })),
  ];

  return { group, parts, objects, hardware };
}

/** 크라운 레버의 축과 허브의 반지름, 스템 밑에 눕는 위팔의 높이와 두께(mm). 축은 크로노그래프 브릿지의 구멍에서 돈다. */
export const CROWN_ARBOR_RADIUS = 0.42;
const CROWN_HUB_RADIUS = 0.62;
const CROWN_BAR = { z: 0, thickness: 0.4 } as const;

/** 아이솔레이터 링을 안에서 안내하는 기둥의 반지름과 자리(스플릿 휠 좌표, mm). */
const RING_POST_RADIUS = 0.17;
const RING_POSTS: readonly Pt[] = [160, 250, 340].map((a) => polar(COUPLING.ringInner - RING_POST_RADIUS - 0.02, a * DEG));
/** 분 이송 핑거 위에 얹는 와셔의 밑면 z(mm). */
const IDLER_WASHER_Z = MINUTE_FINGER.z + MINUTE_FINGER.thickness / 2 + 0.005;

// ────────────────────────────────────────────────────────────────────────────
// 4. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

const driveState = (ctx: EvalContext): ChronoDriveState => {
  const s = ctx.state[CHRONO_STATE_KEY] as ChronoDriveState | undefined;
  if (!s) throw new Error(`chronograph: 노드가 읽을 state.${CHRONO_STATE_KEY}가 없다`);
  return s;
};

/** 클러치 휠이 캐리어 각 carrier에서 선 자리. */
const clutchAt = (carrier: number): Pt => turn(CHRONO_POS.clutchWheel, carrier, CHRONO_POS.drivingWheel);

/**
 * 전달 휠 1이 선 각에서 클러치 휠의 각까지: 아이들러 둘과 구동 휠을 지나는 물림을 차례로 푼다. 캐리어가 흔들리면 클러치 휠은
 * 구동 휠 둘레를 구르며 함께 돈다.
 */
function clutchWheelAngle(transmission: number, carrier: number): number {
  const P = CHRONO_POS;
  const T = CHRONO_TEETH;
  const c = meshedAngle(transmission, T.transmission, T.transmission, direction(P.transmissionA, P.transmissionC));
  const d = meshedAngle(c, T.transmission, T.transmission, direction(P.transmissionC, P.transmissionD));
  const driving = meshedAngle(d, T.transmission, T.drivingWheel, direction(P.transmissionD, P.drivingWheel));
  return meshedAngle(driving, T.drivingWheel, T.clutch, direction(P.drivingWheel, P.clutchWheel) + carrier);
}

/**
 * 클러치 이가 센터 휠의 이에 부딪히지 않으려면 전달 휠 1이 피니언에서 더 미끄러져야 하는 각(rad). 두 축이 벌어진 만큼 이 사이가
 * 넓어져, 이가 완전히 빠지면 0이고 다 물리면 어긋남을 모두 없애는 값이다.
 */
export function clutchSlipNeeded(transmission: number, carrier: number, center: number): number {
  const T = CHRONO_TEETH;
  const seat = clutchAt(carrier);
  const spread = distance(seat, CHRONO_POS.chronoCenter) - distance(CHRONO_POS.clutchWheel, CHRONO_POS.chronoCenter);
  if (spread >= 2 * CHRONO_MODULE) return 0;
  const pitch = TWO_PI / T.clutch;
  const meshed = meshedAngle(center, T.chronoCenter, T.clutch, direction(CHRONO_POS.chronoCenter, seat));
  const off = clutchWheelAngle(transmission, carrier) - meshed;
  const miss = off - Math.round(off / pitch) * pitch;
  // 압력각 20°의 두 옆면 사이에서 이가 좌우로 놀 수 있는 각.
  const play = Math.max(0, (spread * Math.tan(20 * DEG)) / ((T.clutch * CHRONO_MODULE) / 2));
  const excess = Math.sign(miss) * Math.max(0, Math.abs(miss) - play);
  // 전달 휠 1에서 클러치 휠까지는 물림이 넷이라 같은 방향으로 40/24배 돈다.
  return -excess * (T.clutch / T.transmission);
}

/** 크로노그래프 기구를 그래프에 배선한다. 회전은 4번 휠에서 들어오고, 레버의 각은 컬럼 휠의 기둥과 캠 윤곽에서 나온다. */
export function registerChronograph(graph: MechanismGraph, h: ChronographHandle): void {
  const ids = CHRONO_IDS;
  const T = CHRONO_TEETH;
  const P = CHRONO_POS;

  /** 입력 노드들의 값과 상태에서 각을 푸는 노드. */
  const solve = (
    key: ChronoKey, inputs: readonly ChronoKey[], angle: (s: ChronoDriveState, ...values: number[]) => number,
  ): void => {
    const id = ids[key];
    const node: MechanismNode = {
      id, inputs: inputs.map((k) => ids[k]), object: h.objects[key],
      evaluate: (ctx) => angle(driveState(ctx), ...inputs.map((k) => requireInput(ctx, ids[k], id))),
    };
    graph.add(node);
  };
  const mesh = (key: ChronoKey, driver: ChronoKey, driverTeeth: number, teeth: number, from: Pt, to: Pt): void => {
    graph.add(new GearNode({ id: ids[key], driverId: ids[driver], driverTeeth, teeth, theta: direction(from, to), object: h.objects[key] }));
  };
  const fixed = (key: ChronoKey, arbor: ChronoKey): void => {
    graph.add(new GearNode({ id: ids[key], driverId: ids[arbor], driverTeeth: 1, teeth: 1, coaxial: true, object: h.objects[key] }));
  };

  graph.add({ id: START_COLUMN_NODE, inputs: [], evaluate: (ctx) => driveState(ctx).columns[0] });
  // 컬럼 휠이 모는 레버들.
  const levers: [ChronoKey, ColumnLever][] = [
    ['clutchCarrier', CLUTCH_LEVER], ['brake', BRAKE_LEVER], ['clampLeft', CLAMP_LEFT_LEVER], ['clampRight', CLAMP_RIGHT_LEVER],
    ['isolator', ISOLATOR_LEVER], ['resetHammer', HAMMER_LEVER],
  ];
  for (const [key, lever] of levers) solve(key, [], (s) => columnLeverAngle(lever, s.columns[lever.column]));

  // 푸셔 둘이 모는 레버와 폴, 컬럼 휠을 붙드는 점퍼.
  const pusherLevers: Record<PusherKey, ChronoKey> = { crown: 'crownLever', split: 'splitLever' };
  for (const key of ['crown', 'split'] as const) {
    solve(pusherLevers[key], [], (s) => pusherLeverAngle[key](s.pushers[key]));
    solve(`${key}LeverSpring`, [pusherLevers[key]], (_s, lever) => leverSpringAngle(PUSHER_SPRINGS[`${key}Lever`], lever));
  }
  (['startHook', 'splitPawl', 'resetPawl'] as const).forEach((key, i) => {
    const p = PAWLS[i];
    const steps = (s: ChronoDriveState): number => (COLUMNS[i].spin * (s.columns[i] - COLUMN_PHASE[i])) / COLUMN_STEP;
    solve(key, [pusherLevers[p.lever]], (s, lever) => pawlAngle(p, lever, steps(s)));
    solve(`${key}Spring`, [pusherLevers[p.lever], key], (_s, lever, pawl) => pawlSpringAngle(PUSHER_SPRINGS[key], p, lever, pawl));
    const jumperKey = (['startJumper', 'splitJumper', 'resetJumper'] as const)[i];
    const j = COLUMN_JUMPERS[i];
    solve(jumperKey, [], (s) => j.away * j.lift(steps(s)));
    solve(`${jumperKey}Spring`, [jumperKey], (_s, lift) => COLUMN_JUMPER_SPRINGS[i].angle + COLUMN_JUMPER_SPRINGS[i].gain * lift);
  });

  // 크로노 센터 아버. 클러치가 물린 동안의 회전은 4번 휠에서 온 것과 같고(clutchSlipNeeded), 풀리면 브레이크가 붙든다.
  solve('chronoCenter', [], (s) => s.center);
  for (const key of ['secondsHeart', 'mainSnail', 'splitCam'] as const) fixed(key, 'chronoCenter');

  // 전달 트레인: 4번 휠에서 클러치 휠까지.
  graph.add(new GearNode({ id: ids.driveWheel, driverId: 'fourthWheel', driverTeeth: 1, teeth: 1, coaxial: true, object: h.objects.driveWheel }));
  mesh('transmissionPinion', 'driveWheel', T.driveWheel, T.transmissionPinion, P.fourthArbor, P.transmissionA);
  solve('transmissionA', ['transmissionPinion', 'clutchCarrier', 'chronoCenter'], (s, pinion, carrier, center) => {
    s.coupling.slip += clutchSlipNeeded(pinion + s.coupling.slip, carrier, center);
    return pinion + s.coupling.slip;
  });
  mesh('transmissionC', 'transmissionA', T.transmission, T.transmission, P.transmissionA, P.transmissionC);
  mesh('transmissionD', 'transmissionC', T.transmission, T.transmission, P.transmissionC, P.transmissionD);
  mesh('drivingWheel', 'transmissionD', T.transmission, T.drivingWheel, P.transmissionD, P.drivingWheel);
  // 클러치 휠은 캐리어에 실려 있어, 물림이 정한 각에서 캐리어의 각을 뺀다.
  solve('clutchWheel', ['drivingWheel', 'clutchCarrier'], (_s, driving, carrier) => (
    meshedAngle(driving, T.drivingWheel, T.clutch, direction(P.drivingWheel, P.clutchWheel) + carrier) - carrier));

  // 스플릿 휠과 결합부.
  solve('splitWheel', [], (s) => s.split);
  fixed('splitSnail', 'splitWheel');
  solve('isolatorRing', ['isolator', 'splitWheel'], (_s, isolator, split) => ringAngle(isolator, split));
  solve('splitRoller', ['chronoCenter', 'splitWheel', 'isolatorRing'], (_s, center, split, ring) => {
    const lag = wrap2pi(split - center);
    return rollerLeverAngle(TWO_PI - lag < 1e-6 ? 0 : lag, ring);
  });

  // 더블 역행 초침.
  const retro = [['mainRack', 'mainSnail', 'mainRackPinion', P.mainPinion], ['splitRack', 'splitSnail', 'splitRackPinion', P.splitPinion]] as const;
  for (const [rack, snail, pinion, pinionAt] of retro) {
    solve(rack, [snail], (_s, angle) => retroLeverAngle(-angle / TWO_PI));
    mesh(pinion, rack, T.retroSector, T.retroPinion, P[rack], pinionAt);
  }

  // 분·시 카운터: 스타는 핑거가 넘기고, 아버는 스타에서 미끄러진 만큼 어긋나 있다.
  mesh('minuteIdler', 'chronoCenter', T.chronoCenter, T.minuteIdler, P.chronoCenter, P.minuteIdler);
  const idlerTheta = direction(P.chronoCenter, P.minuteIdler);
  solve('minuteStar', ['minuteIdler'], (_s, idler) => minuteStarAngle(drivingAngle(idler, T.chronoCenter, T.minuteIdler, idlerTheta)));
  solve('minuteHeart', ['minuteStar'], (s, star) => star + s.minuteSlip);
  fixed('hourFinger', 'minuteHeart');
  solve('hourStar', ['hourFinger'], (_s, finger) => hourStarAngle(finger));
  solve('hourHeart', ['hourStar'], (s, star) => star + s.hourSlip);
  solve('minuteJumper', ['minuteStar'], (_s, star) => jumperLift(MINUTE_DRIVE, star));
  solve('hourJumper', ['hourStar'], (_s, star) => jumperLift(HOUR_DRIVE, star));

  // 레버 스프링은 끝이 레버의 옆변을 따라 미끄러지며 휜다.
  const springs: Record<SpringKey, ChronoKey> = {
    clutch: 'clutchCarrier', brake: 'brake', clampLeft: 'clampLeft', clampRight: 'clampRight', isolator: 'isolator', hammer: 'resetHammer',
    mainRack: 'mainRack', splitRack: 'splitRack',
  };
  for (const [key, lever] of Object.entries(springs) as [SpringKey, ChronoKey][]) {
    solve(`${key}Spring`, [lever], (_s, angle) => leverSpringAngle(LEVER_SPRINGS[key], angle));
  }
  solve('rollerSpring', ['splitRoller'], (_s, roller) => leverSpringAngle(ROLLER_SPRING, roller));
}

/** 크로노그래프 전용 그래프(쇼케이스·테스트). 무브먼트의 4번 휠 대신 같은 빠르기로 도는 시험대용 구동원이 물린다. */
export function buildChronographGraph(handle: ChronographHandle): MechanismGraph {
  const graph = new MechanismGraph();
  graph.add(new SourceNode({ id: 'fourthWheel', turnsPerHour: -20 }));
  registerChronograph(graph, handle);
  return graph;
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 다이얼이 읽는 기구 출력
// ────────────────────────────────────────────────────────────────────────────

/**
 * 기구 각도에서 유도한 앞면 다이얼 크로노 바늘 회전각(rotation.z, rad).
 * 카운터 각도는 아버의 누적 회전이라 한 바퀴를 넘으면 2π 배수만큼 커진다(표시는 같다).
 */
export interface ChronoReadout {
  /** 더블 역행 초침(왼쪽 부채꼴). 메인 역행 랙 각도에서 나온다. */
  secondRad: number;
  /** 스플릿 초침(오른쪽 부채꼴). 스플릿 역행 랙 각도에서 나온다. */
  splitRad: number;
  /** 60분 카운터 바늘. 분 카운터 아버의 각이다. */
  minuteRad: number;
  /** 12시간 카운터 바늘. 시 카운터 아버는 거꾸로 돌아 부호가 반대다. */
  hourRad: number;
}

/** 역행 랙의 각(0 ~ −15°) → 다이얼 역행 바늘 회전각(rotation.z). 부채꼴이 피니언을 6배로 돌린다. */
export function retroHandAngle(rack: number, startDeg: number): number {
  return -(startDeg * DEG) + (CHRONO_TEETH.retroSector / CHRONO_TEETH.retroPinion) * rack;
}

export function initialChronoReadout(): ChronoReadout {
  return { secondRad: retroHandAngle(0, RETRO_MAIN_START_DEG), splitRad: retroHandAngle(0, RETRO_SPLIT_START_DEG), minuteRad: 0, hourRad: 0 };
}

/** 그래프 출력에서 다이얼 바늘 각도를 되읽는다. 역행 초침 둘은 랙 각도를 각자의 부채꼴 시작각에 얹는다. */
export function readChronograph(out: ReadonlyMap<string, number>): ChronoReadout {
  const angle = (id: string): number => {
    const v = out.get(id);
    if (v === undefined) throw new Error(`chronograph: 그래프 출력에 '${id}'가 없다`);
    return v;
  };
  return {
    secondRad: retroHandAngle(angle(CHRONO_IDS.mainRack), RETRO_MAIN_START_DEG),
    splitRad: retroHandAngle(angle(CHRONO_IDS.splitRack), RETRO_SPLIT_START_DEG),
    minuteRad: angle(CHRONO_IDS.minuteHeart),
    hourRad: -angle(CHRONO_IDS.hourHeart),
  };
}
