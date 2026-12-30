// 알람 배럴의 힘을 해머까지 나르는 이륜 열·핀 드럼과, 드럼을 오르내려 소리를 고르는 알람음 링을 조립하는 모듈(그룹 H)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { bladeGeometry, createFlatPartGeometry, slabGeometry } from '../../geometry/flatPart';
import { createGearGeometry } from '../../geometry/involuteGear';
import { mergeSolids } from '../../geometry/cageParts';
import { innerRackLoop, tube, HAND_MODULE, HAND_WHEEL_THICKNESS } from '../../geometry/handWheel';
import { discLoop, loopShape, unionShape } from '../../geometry/outlineUnion';
import type { AlarmSound } from '../../core/striking';
import { GearNode, meshedAngle, SolvedLeverNode, type EvalContext, type MechanismGraph, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { jewelSeatZ } from '../hardware';
import { ALARM_IDS, ALARM_Z } from './alarm';
import {
  ALARM_BARREL_SHAPE, ALARM_CALL, ALARM_DRUM, ALARM_DRUM_IDS, ALARM_DRUM_SECONDS, ALARM_DRUM_TEETH, ALARM_IDLERS, ALARM_MODULE, ALARM_PINS, ALARM_SOUND_KEY, ALARM_TEETH,
  ALARM_TRACK_Z, ALARM_TRAIN,
  alarmPinAngle, type AlarmGong,
} from './alarmPlan';
import { ALARM_DRUM_BORE, ALARM_DRUM_JEWEL_RADIUS, DRIVE_PIN, STOP_HUB, type AlarmReleaseHandle } from './alarmRelease';
import { CASE_CONTROLS } from './caseExterior';
import { springPins, stopWashers, studAxles, BRIDGE_FACES, SLEEVE_GAP, type HardwareSpec } from './hardware';
import { direction, distance, polar, settle, turn, type Loop, type Pt } from './planarContact';
import { pinAzimuth } from './strikeContacts';

const DEG = Math.PI / 180;
const TH = 0.16;
const T = ALARM_DRUM_TEETH;
const [BRIDGE_BOTTOM, BRIDGE_TOP] = BRIDGE_FACES.alarmTrainBridge;

// ────────────────────────────────────────────────────────────────────────────
// 1. 핀 드럼 — 아버를 따라 오르내린다
// ────────────────────────────────────────────────────────────────────────────

/** 드럼이 오르내리는 거리(mm). 낮으면 단일 공의 핀이, 높으면 차임의 핀이 꼬리의 높이에 온다. */
export const ALARM_DRUM_SHIFT = 0.47;
/** 핀의 z 방향 반두께(mm). */
const PIN_HEIGHT = 0.13;
/** 드럼(낮은 자리의 z, mm): 바닥 테두리는 셀렉터의 쐐기에 들리고, 윗면은 누름 스프링에 눌린다. */
const DRUM_SHAPE = { rim: 2.05, floor: STOP_HUB.top, floorTop: -0.05, top: 3.2, wall: 0.25, sleeve: 0.5 } as const;

/** 소리마다 핀이 박힌 높이(드럼의 낮은 자리에서 잰 z). */
const pinZ = (sound: AlarmSound, gong: AlarmGong): number => ALARM_TRACK_Z[gong] - (sound === 'carillon' ? ALARM_DRUM_SHIFT : 0);

/** 핀 드럼: 두 소리의 핀이 층을 달리해 박히고 위 테두리에 시를 부르는 돌기가 난 속 빈 통. 높이는 낮은 자리의 무브먼트 좌표 그대로다. */
function drumGeometry(): THREE.BufferGeometry {
  const { bodyRadius, pinHalf } = ALARM_BARREL_SHAPE;
  const { rim, floor, floorTop, top, wall, sleeve } = DRUM_SHAPE;
  const pins = (['plain', 'carillon'] as const).flatMap((sound) => ALARM_PINS[sound].map((strike) => {
    const a = alarmPinAngle(strike);
    const length = strike.radius - bodyRadius + 0.15;
    const r = strike.radius - length / 2;
    return new THREE.BoxGeometry(length, 2 * pinHalf, 2 * PIN_HEIGHT).rotateZ(a)
      .translate(r * Math.cos(a), r * Math.sin(a), pinZ(sound, strike.gong));
  }));
  const { lobe, contact, closes } = ALARM_CALL;
  const inner = bodyRadius - 0.15;
  const call = new THREE.BoxGeometry(lobe.radius - inner, 2 * lobe.half, lobe.top - lobe.bottom)
    .translate((lobe.radius + inner) / 2, 0, (lobe.top + lobe.bottom) / 2).rotateZ(pinAzimuth(contact, closes / ALARM_DRUM_SECONDS));
  const plate = loopShape(discLoop([0, 0], rim));
  for (const a of [0, Math.PI]) {
    plate.holes.push(new THREE.Path(discLoop([DRIVE_PIN.at * Math.cos(a), DRIVE_PIN.at * Math.sin(a)], DRIVE_PIN.radius + 0.02)
      .map(([x, y]) => new THREE.Vector2(x, y))));
  }
  const bore = ALARM_DRUM_BORE + SLEEVE_GAP;
  return mergeSolids([
    slabGeometry(plate, floor, floorTop, { bore, chamfer: 0.015 }), tube(bore, sleeve, floor + 0.03, top - 0.02),
    tube(bodyRadius - wall, bodyRadius, floorTop - 0.05, top), tube(sleeve - 0.05, bodyRadius - wall + 0.05, top - 0.2, top - 0.03), ...pins, call,
  ]);
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 알람음 링 — 케이스의 N·C 셀렉터와 함께 돌며 쐐기로 드럼을 든다
// ────────────────────────────────────────────────────────────────────────────

const [KNOB_N, KNOB_C] = CASE_CONTROLS.alarmSound.positions.map((mm) => mm / CASE_CONTROLS.knobRadius);
/** 소리마다 셀렉터가 서는 각(rad). */
export const alarmSoundAngle = (sound: AlarmSound): number => (sound === 'carillon' ? KNOB_C : KNOB_N);

/** 링 판의 층(두께 가운데)과 안팎 반지름, 넓은 판이 덮는 방위(손잡이 0, rad). */
const RING = { z: -0.33, inner: 34.65, outer: 35.95, from: 282.3 * DEG, to: 294.9 * DEG } as const;
/** 링의 안쪽 이(한 바퀴로 친 잇수와 낸 구간)와, 거기 물려 알람음 디스크를 돌리는 12날 피니언이 선 방위(rad). 이는 기둥 바깥으로 비켜 지난다. */
export const SOUND_RACK = { teeth: 441, pinion: 12, half: 3, azimuth: 269.5 * DEG, slot: RING.z - HAND_WHEEL_THICKNESS / 2 } as const;
/** 소리마다 알람음 디스크가 시계 방향으로 돌아가 있는 각(도). */
export const soundDiscDeg = (sound: AlarmSound): number => (-alarmSoundAngle(sound) * SOUND_RACK.teeth) / SOUND_RACK.pinion / DEG;
/** 안내 스터드가 선 방위와 반지름, 굵기, 긴 구멍의 여유와 둘레의 살(mm). */
const GUIDE = { azimuths: [286.4 * DEG, 292 * DEG], radius: 35.3, stud: 0.26, play: 0.03 } as const;
/** 손잡이의 심을 무는 두 기둥(mm): 안팎 반지름, 바깥 반폭, 위 끝 z. */
const FORK = { inner: 36.45, outer: 37.35, half: 0.85, top: 0.4 } as const;
/**
 * 쐐기(mm): 안팎 반지름, 코 끝·비탈이 꺾이는 곳·평지의 윗면 z, 코 끝에서 꺾이는 곳과 평지까지의 거리. 코 끝은 차임 자리에서 드럼 축의 방위보다 nose만큼 앞에 서고, 단일 공
 * 자리에서는 도는 핀이 닿지 않는 데까지 물러나 있다.
 */
const WEDGE = {
  inner: 35.55, outer: 35.95, low: -0.24, knee: -0.14, high: DRUM_SHAPE.floor + ALARM_DRUM_SHIFT, slope: [0.45, 1], nose: -0.15, flat: 1.2,
} as const;
const DRUM_AZIMUTH = direction([0, 0], ALARM_DRUM);
const DRUM_ORBIT = distance([0, 0], ALARM_DRUM);
/** 쐐기의 안쪽 변이 드럼 테두리와 만나는 반현(mm). */
const CHORD = Math.sqrt(DRUM_SHAPE.rim ** 2 - (WEDGE.inner - DRUM_ORBIT) ** 2);

/** 셀렉터가 angle만큼 돌았을 때 쐐기가 드럼을 든 높이(mm). 테두리 밑에 들어온 쐐기의 가장 높은 자리가 받친다. */
export function drumLiftHeight(angle: number): number {
  const { low, knee, high, slope: [bend, end] } = WEDGE;
  const depth = WEDGE.nose + (angle - KNOB_C) * WEDGE.inner + CHORD;
  const top = depth < bend ? low + ((knee - low) * depth) / bend : Math.min(high, knee + ((high - knee) * (depth - bend)) / (end - bend));
  return Math.max(0, top - DRUM_SHAPE.floor);
}

/** 점퍼의 코가 링을 짚는 방위와 골, 날의 뿌리. */
const DETENT = {
  azimuth: 292.6 * DEG, depth: 0.16, half: 0.3, nose: 0.12, width: 0.11, root: polar(33.5, 285.2 * DEG),
} as const;
const DENTS = [KNOB_N, KNOB_C].map((knob) => DETENT.azimuth - knob);
/** 링에 붙은 방위 a에서 안쪽 변의 반지름(mm). */
const ringEdge = (a: number): number => DENTS.reduce(
  (r, at) => r + DETENT.depth * Math.max(0, 1 - (Math.abs(a - at) * RING.inner) / DETENT.half), RING.inner,
);
/** 코가 골 바닥보다 조금 더 나간 자리. */
const DETENT_NOSE = polar(RING.inner + 0.06, DETENT.azimuth);
const DETENT_ANGLE = direction(DETENT.root, DETENT_NOSE);
/** 점퍼 날이 고정단에서 도는 각(rad). 안쪽으로 밀리면 양수다. */
const detentAngle = (ring: number): number => settle(0.12, 0, (a) => {
  const p = turn(DETENT_NOSE, a, DETENT.root);
  const out = direction([0, 0], p);
  for (let k = -8; k <= 8; k += 1) {
    const q = polar(DETENT.nose + 0.01, out + (k * Math.PI) / 18, p);
    if (distance([0, 0], q) > ringEdge(((direction([0, 0], q) - ring) + 2 * Math.PI) % (2 * Math.PI))) return false;
  }
  return true;
});

/** 반지름 r0~r1, 방위 a0~a1의 부채꼴 조각(반시계). */
function sector(r0: number, r1: number, a0: number, a1: number): Pt[] {
  const n = Math.max(2, Math.ceil((a1 - a0) / 0.02));
  const at = (i: number): number => a0 + ((a1 - a0) * i) / n;
  return [
    ...Array.from({ length: n + 1 }, (_, i) => polar(r1, at(i))), ...Array.from({ length: n + 1 }, (_, i) => polar(r0, at(n - i))),
  ];
}
/** 넓은 판. 안쪽 변에 점퍼의 골 둘이 있다. */
function bodyLoop(): Loop {
  const n = 12;
  const even = Array.from({ length: n + 1 }, (_, i) => RING.from + ((RING.to - RING.from) * i) / n);
  const corners = DENTS.flatMap((at) => [-DETENT.half, 0, DETENT.half].map((mm) => at + mm / RING.inner));
  const inner = [...corners, ...even.filter((a) => corners.every((c) => Math.abs(c - a) > 0.002))].sort((a, b) => b - a);
  return [...even.map((a) => polar(RING.outer, a)), ...inner.map((a) => polar(ringEdge(a), a))];
}
/** 링의 끝이 되는 쐐기의 코(손잡이 0에서의 방위). */
const WEDGE_TIP = DRUM_AZIMUTH + 2 * Math.PI + WEDGE.nose / WEDGE.inner - KNOB_C;

function ringGeometry(): THREE.BufferGeometry {
  const { theta } = CASE_CONTROLS.alarmSound;
  const gap = CASE_CONTROLS.stem.halfWidth + 0.03;
  const prong = (side: 1 | -1): Loop => {
    const [a, b] = [(side * gap) / FORK.inner, (side * FORK.half) / FORK.inner].sort((u, v) => u - v);
    return sector(RING.outer - 0.2, FORK.outer, theta + a, theta + b);
  };
  const shape = unionShape([
    bodyLoop(), innerRackLoop(SOUND_RACK.teeth, SOUND_RACK.azimuth, SOUND_RACK.half, RING.outer),
    sector((SOUND_RACK.teeth * HAND_MODULE) / 2, RING.outer, SOUND_RACK.azimuth + (SOUND_RACK.half * 2 * Math.PI) / SOUND_RACK.teeth, RING.from + 0.01),
    sector(WEDGE.inner, WEDGE.outer - 0.02, RING.to - 0.01, WEDGE_TIP - 0.1 / WEDGE.inner), prong(1), prong(-1),
  ]);
  // 안내 스터드가 지나는 긴 구멍.
  const reach = KNOB_C;
  const half = GUIDE.stud + GUIDE.play;
  for (const a of GUIDE.azimuths) {
    const cap = (end: number, start: number): Pt[] => Array.from({ length: 9 }, (_, i) => (
      polar(half, start + (Math.PI * i) / 8, polar(GUIDE.radius, end))));
    const slot = [...cap(a + reach, a + reach), ...cap(a - reach, a - reach + Math.PI)];
    shape.holes.push(new THREE.Path(slot.map(([x, y]) => new THREE.Vector2(x, y))));
  }
  // 기둥은 심의 높이까지 올라간다.
  const posts = ([1, -1] as const).map((side) => {
    const [a, b] = [(side * (gap + 0.01)) / FORK.inner, (side * (FORK.half - 0.02)) / FORK.inner].sort((u, v) => u - v);
    return slabGeometry(loopShape(sector(FORK.inner + 0.08, FORK.outer - 0.03, theta + a, theta + b)), 0, FORK.top - RING.z, { chamfer: 0.03 });
  });
  // 쐐기의 옆모습: 로컬 x는 코에서 뒤로 간 거리, y는 무브먼트의 z, z는 반지름 방향이다.
  const { low, knee, high, slope: [bend, end], flat, inner, outer } = WEDGE;
  const foot = RING.z - TH / 2 + 0.01;
  const side = loopShape([[0, foot], [end + flat, foot], [end + flat, high], [end, high], [bend, knee], [0, low]]);
  const [cs, sn] = [Math.cos(WEDGE_TIP), Math.sin(WEDGE_TIP)];
  const wedge = slabGeometry(side, -outer, -inner, { chamfer: 0.012 }).applyMatrix4(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(sn, -cs, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-cs, -sn, 0),
  )).translate(0, 0, -RING.z);
  return mergeSolids([createFlatPartGeometry(shape, TH, { chamfer: 0.015 }), ...posts, wedge]);
}

function detentGeometry(): THREE.BufferGeometry {
  const length = distance(DETENT.root, DETENT_NOSE);
  const geometry = mergeSolids([
    // 가운데가 링에서 먼 쪽으로 휘게 뒤집어 단다.
    bladeGeometry(length, DETENT.width, TH).clone().rotateX(Math.PI),
    slabGeometry(loopShape(discLoop([length, 0], DETENT.nose)), -TH / 2, TH / 2, { chamfer: 0.012 }),
  ]);
  geometry.userData.blade = { length, width: DETENT.width, thickness: TH };
  return geometry;
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 누름 스프링 — 해머 브릿지 밑면에서 드럼의 윗면을 누른다
// ────────────────────────────────────────────────────────────────────────────

/**
 * 나사로 붙은 발의 자리와 두께, 날이 꺾여 내려오는 자리까지의 거리, 날의 폭과 두께, 끝이 드럼 축에서 떨어진 거리(mm). 발은 나사 끝이
 * 브릿지 위로 나와 쿼터 축의 캠에 닿지 않도록 두껍다.
 */
const PRESS = { root: [15.7, -23.6] as Pt, foot: 0.35, bend: 0.75, width: 0.7, thickness: 0.1, rest: 1.0 } as const;
const PRESS_AZIMUTH = direction(PRESS.root, ALARM_DRUM);
const PRESS_FACE = BRIDGE_FACES.hammerBridge[0] - 0.005;
const PRESS_RUN = distance(PRESS.root, ALARM_DRUM) - PRESS.rest - PRESS.bend;
/** 드럼이 height만큼 들렸을 때 날이 수평에서 내려온 각(rad). */
const pressAngle = (height: number): number => (
  Math.atan2(PRESS_FACE - PRESS.thickness / 2 - (DRUM_SHAPE.top + height + PRESS.thickness / 2 + 0.01), PRESS_RUN)
);
export const ALARM_PRESS_SPRING = {
  length: PRESS_RUN / Math.cos(pressAngle(0)), width: PRESS.thickness, thickness: PRESS.width, travel: pressAngle(0) - pressAngle(ALARM_DRUM_SHIFT),
} as const;

// ────────────────────────────────────────────────────────────────────────────
// 4. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 이륜의 스터드 반지름(mm). */
const IDLER_STUD = 0.3;
const IDLER_BORE = IDLER_STUD + SLEEVE_GAP;
const Z = ALARM_Z.governor;

export interface AlarmDrumHandle {
  group: THREE.Group;
  parts: PartEntry[];
  first: THREE.Object3D;
  second: THREE.Object3D;
  third: THREE.Object3D;
  wheel: THREE.Object3D;
  drum: THREE.Object3D;
  ring: THREE.Object3D;
  detent: THREE.Object3D;
  /** 누름 스프링의 움직이는 날(발은 브릿지에 붙어 있다). */
  press: THREE.Object3D;
  hardware: HardwareSpec[];
}

export function buildAlarmDrum(mats: WatchMaterials): AlarmDrumHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const add = <O extends THREE.Object3D>(
    id: string, object: O, [x, y]: Pt, z: number, nameKo: string, description: string, ex: [number, number, number],
  ): O => {
    object.position.set(x, y, z);
    group.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'H' });
    return object;
  };
  const gear = (teeth: number, bore: number, mat: THREE.Material): THREE.Mesh => new THREE.Mesh(
    createGearGeometry({ module: ALARM_MODULE.train, teeth, thickness: TH, boreRadius: bore, boss: false }), mat,
  );

  const first = add('alarmDrumIdlerA', gear(T.first, IDLER_BORE, mats.wheel), ALARM_IDLERS.first, Z, '알람 드럼 이륜 1',
    '감속 기어 1의 아버에 얹은 피니언에서 힘을 받아 드럼 쪽으로 건네는 38날 이륜이다.', [20, -8, -12]);
  const second = add('alarmDrumIdlerB', gear(T.second, IDLER_BORE, mats.wheel), ALARM_IDLERS.second, Z, '알람 드럼 이륜 2',
    '해머 아버들 앞까지 힘을 나르는 38날 이륜이다.', [18, -14, -12]);
  const third = add('alarmDrumIdlerC', gear(T.third, IDLER_BORE, mats.pinion), ALARM_IDLERS.third, Z, '알람 드럼 이륜 3',
    '해머 1과 2의 아버 사이를 지나 드럼 휠을 돌리는 10날 이륜이다.', [16, -20, -12]);
  const wheel = add('alarmDrumWheel', gear(T.drum, ALARM_DRUM_BORE, mats.wheel), ALARM_DRUM, Z, '알람 드럼 휠',
    '드럼의 축 아래 끝에 끼운 28날 휠이다. 알람 배럴이 한 바퀴 풀리면 드럼을 한 바퀴 반 가까이 돌린다.', [16, -26, -12]);
  const drum = add('alarmDrum', new THREE.Mesh(drumGeometry(), mats.wheel), ALARM_DRUM, 0, '알람 핀 드럼',
    '알람이 울리면 꼭 한 바퀴 돌며 핀으로 해머의 꼬리를 들었다 놓는 원통이다. 알람 전용 공의 핀 13개와 웨스트민스터 차임의 핀 16개가 층을 달리해 박혀 있어, 드럼을 올리고 내려 소리를 고른다. 전용 공의 핀은 한 대마다 조금씩 길어 소리가 점점 세진다. 위 테두리의 돌기는 차임이 끝날 때 시 호출 레버를 민다.',
    [16, -28, 4]);

  const ring = add('alarmSoundRing', new THREE.Mesh(ringGeometry(), mats.leverSteel), [0, 0], RING.z, '알람음 선택 링',
    '케이스의 N·C 셀렉터와 한 몸으로 도는 부채꼴 판이다. C로 밀면 끝의 쐐기가 드럼의 테두리 밑으로 들어가 드럼을 차임 자리로 든다. 반대쪽 끝의 안쪽 이는 고른 소리를 보이는 디스크를 돌린다.', [8, -36, -8]);
  const detent = add('alarmSoundDetent', new THREE.Mesh(detentGeometry(), mats.springSteel), DETENT.root, RING.z, '알람음 점퍼',
    '코를 링의 골 둘에 떨어뜨려 알람음 셀렉터를 제자리에 붙잡는 판스프링이다.', [2, -32, -8]);
  detent.rotation.z = DETENT_ANGLE;

  const pressMount = new THREE.Group();
  pressMount.rotation.z = PRESS_AZIMUTH;
  const { foot: footThickness, bend, width, thickness } = PRESS;
  const tongue: Loop = [[0.3, -width / 2], [bend, -width / 2], [bend, width / 2], [0.3, width / 2]];
  pressMount.add(new THREE.Mesh(mergeSolids([
    slabGeometry(loopShape(discLoop([0, 0], 0.62)), thickness / 2 - footThickness, thickness / 2, { bore: 0.24, chamfer: 0.015 }),
    createFlatPartGeometry(loopShape(tongue), thickness, { chamfer: 0.01 }),
  ]), mats.springSteel));
  const press = new THREE.Group();
  press.position.x = bend;
  const { length } = ALARM_PRESS_SPRING;
  const blade: Loop = [[0.02, -width / 2], [length, -width / 2], [length, width / 2], [0.02, width / 2]];
  press.add(new THREE.Mesh(createFlatPartGeometry(loopShape(blade), thickness, { chamfer: 0.01 }), mats.springSteel));
  press.rotation.y = pressAngle(0);
  pressMount.add(press);
  add('alarmDrumSpring', pressMount, PRESS.root, PRESS_FACE - thickness / 2, '알람 드럼 누름 스프링',
    '드럼을 위에서 눌러, 셀렉터의 쐐기가 빠지면 단일 공 자리로 내려앉게 하는 판스프링이다.', [12, -20, 10]);

  const vec = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
  const ringTop = RING.z + TH / 2 + 0.02;
  const hardware: HardwareSpec[] = [
    ...studAxles({
      alarmDrumIdlerA: vec(ALARM_IDLERS.first), alarmDrumIdlerB: vec(ALARM_IDLERS.second), alarmDrumIdlerC: vec(ALARM_IDLERS.third),
    }, BRIDGE_BOTTOM, Z - TH / 2 - 0.02, IDLER_STUD),
    // 드럼의 아버는 알람 트레인 브릿지의 구멍을 지나 해머 브릿지 밑면의 보석까지 간다. 휠과 멈춤 원판이 브릿지를 사이에 두고 높이를 잡는다.
    {
      kind: 'arbor', owner: 'alarmDrumWheel', ...vec(ALARM_DRUM), r: ALARM_DRUM_JEWEL_RADIUS, zBottom: Z - TH / 2 - 0.05, bottom: 'plain',
      zTop: jewelSeatZ(BRIDGE_FACES.hammerBridge[0], -1, ALARM_DRUM_JEWEL_RADIUS), top: { mount: 'hammerBridge' },
    },
    // 링의 안내 스터드: 브릿지 위의 칼라와 끝의 와셔 사이에서 링이 미끄러진다.
    ...GUIDE.azimuths.flatMap((a): HardwareSpec[] => {
      const site = { alarmSoundRing: vec(polar(GUIDE.radius, a)) };
      return [
        ...studAxles(site, BRIDGE_TOP, ringTop + 0.09, GUIDE.stud, false), ...stopWashers(site, ringTop, GUIDE.stud),
        {
          kind: 'washer', owner: 'alarmSoundRing', ...site.alarmSoundRing, z: BRIDGE_TOP + 0.005, rInner: GUIDE.stud, rOuter: 0.5,
          thickness: RING.z - TH / 2 - 0.02 - BRIDGE_TOP - 0.005,
        },
      ];
    }),
    ...springPins(parts, ['alarmSoundDetent'], TH / 2, BRIDGE_TOP),
    { kind: 'screw', owner: 'alarmDrumSpring', size: 'pivot', ...vec(PRESS.root), z: PRESS_FACE - footThickness, back: true },
  ];
  return { group, parts, first, second, third, wheel, drum, ring, detent, press, hardware };
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

class SoundKnobNode implements MechanismNode {
  readonly id = ALARM_DRUM_IDS.knob;
  readonly inputs: readonly string[] = [];
  constructor(readonly object?: THREE.Object3D) {}
  evaluate(ctx: EvalContext): number { return ctx.state[ALARM_SOUND_KEY] as number; }
}

/** 입력 하나를 값으로 바꿔 부품의 한 성분에 쓰는 노드. */
class ShapedNode implements MechanismNode {
  readonly inputs: readonly string[];
  constructor(
    readonly id: string, input: string, readonly object: THREE.Object3D, readonly channel: 'position.z' | 'rotation.y',
    private readonly shape: (value: number) => number,
  ) { this.inputs = [input]; }
  evaluate(ctx: EvalContext): number { return this.shape(ctx.out.get(this.inputs[0])!); }
}

const link = (from: Pt, to: Pt): number => direction(from, to);
/** 배럴의 대기어가 각 0일 때 물림이 정하는 드럼 휠의 각. 드럼과 멈춤 원판은 이 각을 0으로 삼아 끼운다. */
const DRUM_HOME = (() => {
  const { barrel, int1 } = ALARM_TRAIN;
  const { first, second, third } = ALARM_IDLERS;
  let a = meshedAngle(0, ALARM_TEETH.barrelWheel, ALARM_TEETH.int1Pinion, link(barrel, int1));
  a = meshedAngle(a, T.output, T.first, link(int1, first));
  a = meshedAngle(a, T.first, T.second, link(first, second));
  a = meshedAngle(a, T.second, T.third, link(second, third));
  return meshedAngle(a, T.third, T.drum, link(third, ALARM_DRUM));
})();

/** 감속 기어 1 → 이륜 셋 → 드럼. 셀렉터는 링과 쐐기를 거쳐 드럼의 높이를 정한다. knob은 케이스 밴드의 손잡이다. */
export function registerAlarmDrum(
  graph: MechanismGraph, handle: AlarmDrumHandle, release: AlarmReleaseHandle, knob?: THREE.Object3D,
): void {
  const ids = ALARM_DRUM_IDS;
  const { first, second, third } = ALARM_IDLERS;
  const mesh = (id: string, driverId: string, driverTeeth: number, teeth: number, from: Pt, to: Pt, object: THREE.Object3D): void => {
    graph.add(new GearNode({ id, driverId, driverTeeth, teeth, theta: link(from, to), object }));
  };
  mesh(ids.first, ALARM_IDS.int1, T.output, T.first, ALARM_TRAIN.int1, first, handle.first);
  mesh(ids.second, ids.first, T.first, T.second, first, second, handle.second);
  mesh(ids.third, ids.second, T.second, T.third, second, third, handle.third);
  mesh(ids.wheel, ids.third, T.third, T.drum, third, ALARM_DRUM, handle.wheel);
  for (const [id, object] of [[ids.stop, release.stop], [ids.drum, handle.drum]] as const) {
    graph.add(new GearNode({ id, driverId: ids.wheel, driverTeeth: 1, teeth: 1, coaxial: true, keying: -DRUM_HOME, object }));
  }
  graph.add(new SoundKnobNode(knob));
  graph.add(new GearNode({ id: ids.ring, driverId: ids.knob, driverTeeth: 1, teeth: 1, coaxial: true, object: handle.ring }));
  graph.add(new SolvedLeverNode(`${ids.ring}Detent`, [ids.ring], handle.detent, (ring) => DETENT_ANGLE + detentAngle(ring)));
  graph.add(new ShapedNode(ids.height, ids.ring, handle.drum, 'position.z', drumLiftHeight));
  graph.add(new ShapedNode(`${ids.drum}Spring`, ids.height, handle.press, 'rotation.y', pressAngle));
}
