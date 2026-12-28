// 쿼터 아버의 시각에서 크라운으로 맞춘 알람 시각을 빼 릴리즈 캠을 돌리는 유성 차동과, 알람 크라운에서 차동까지의 이륜(그룹 H)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry, slabGeometry } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import {
  handWheelGeometry, midZ, tube, HAND_MODULE, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, STUD_BORE,
} from '../../geometry/handWheel';
import { loopShape } from '../../geometry/outlineUnion';
import {
  DifferentialNode, GearNode, meshedAngle, type EvalContext, type MechanismGraph, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import { ALARM_DRUM_IDS } from './alarmPlan';
import { ALARM_CAM, alarmCamOutline } from './alarmRelease';
import { CLICK_THICKNESS, CLICK_Z, ratchetGeometry } from './crownClicks';
import {
  arborBore, stopWashers, BRIDGE_FACES, DIAL_STUD_RADIUS, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec,
} from './hardware';
import { ALARM_WINDING_ARBOR, ALARM_WINDING_Z, KEYLESS_POS } from './keyless';
import { circleMeet, direction, polar, turnLoop, type Loop, type Pt } from './planarContact';
import {
  plainGear, planetAzimuth, PlanetNode, ringGeometry, sunGeometry, PLANET_COUNT, PLANET_PIN_RADIUS, PR_PLANET_ORBIT, PR_TEETH, SUN_WEIGHT,
} from './powerReserve';
import { QUARTER_ARBOR_PHASE, REP_ARBOR_BORE, REP_IDS, REP_POS, REP_THICKNESS } from './repeater';
import { LOCK_Z } from './strikeLocks';

const TWO_PI = Math.PI * 2;
const HALF = HAND_WHEEL_THICKNESS / 2;

// ────────────────────────────────────────────────────────────────────────────
// 1. 잇수와 자리
// ────────────────────────────────────────────────────────────────────────────

/**
 * 시각은 쿼터 아버(한 시간에 한 바퀴)의 피니언이 태양 휠을 하루 네 바퀴 돌려 들어오고, 알람 설정은 링이 돈 각으로 들어온다. 캐리어인 릴리즈
 * 캠은 태양의 1/4과 링의 3/4을 더한 만큼 돌므로 하루에 한 바퀴를 돌고, 링이 한 바퀴의 4/3을 돌 때마다 알람이 24시간 앞당겨진다.
 */
export const ALARM_SETTING_TEETH = { time: 12, timeIdlers: [46, 24, 34], sun: 72, ring: 42, crown: 12, crownIdler: 54 } as const;
const T = ALARM_SETTING_TEETH;
const mesh = (a: number, b: number): number => (HAND_MODULE * (a + b)) / 2;
const TIME: Pt = [REP_POS.quarterArbor.x, REP_POS.quarterArbor.y];
const CROWN: Pt = [KEYLESS_POS.alarmWindingWheel.x, KEYLESS_POS.alarmWindingWheel.y];
// 시각 이륜 셋은 쿼터마다 들리는 앵커와 그 스프링, 센터에서 도는 월 이송 핑거의 원이 비는 자리에만 스터드를 내린다.
const TIME_A = polar(mesh(T.time, T.timeIdlers[0]), -2.0669, TIME);
const TIME_B = polar(mesh(T.timeIdlers[0], T.timeIdlers[1]), 0.1882, TIME_A);
const TIME_IDLERS: readonly Pt[] = [
  TIME_A, TIME_B, circleMeet(TIME_B, mesh(T.timeIdlers[1], T.timeIdlers[2]), ALARM_CAM, mesh(T.timeIdlers[2], T.sun), -1),
];
const CROWN_IDLER = circleMeet(CROWN, mesh(T.crown, T.crownIdler), ALARM_CAM, mesh(T.crownIdler, T.ring), -1);
export const ALARM_SETTING_POS = { time: TIME, timeIdlers: TIME_IDLERS, cam: ALARM_CAM, crownIdler: CROWN_IDLER, crown: CROWN } as const;

/** 앞 플레이트에 매달린 층(핸드 웍스의 frontInner와 같은 규칙): 태양 휠, 링 바닥과 바깥 이, 유성과 태양 피니언. */
export const ALARM_SETTING_SLOTS = { sun: 12, ring: 12.2, mesh: 12.4 } as const;
const zOf = (slot: number): number => midZ(slot, -1);
const CAM_Z = LOCK_Z.anchor;

// ────────────────────────────────────────────────────────────────────────────
// 2. 맞추는 각 — 알람 시각 u(시)를 하루마다 24씩 이어진 값으로 센다
// ────────────────────────────────────────────────────────────────────────────

/** 알람 시각이 한 시간 앞당겨질 때(u가 1 줄 때) 관의 피니언이 앞에서 볼 때 반시계로 도는 각(rad). */
export const CROWN_RAD_PER_HOUR = (TWO_PI / 24 / (1 - SUN_WEIGHT)) * (T.ring / T.crown);
/** 크라운에서 온 관의 각(rad, 0시가 0). */
export const alarmCrownAngle = (hours: number): number => -hours * CROWN_RAD_PER_HOUR;

/** 쿼터 아버에서 태양 휠까지 차례로 물리는 휠의 잇수와 자리. */
const TIME_TRAIN: readonly { teeth: number; at: Pt }[] = [
  { teeth: T.time, at: TIME }, ...T.timeIdlers.map((teeth, i) => ({ teeth, at: TIME_IDLERS[i] })), { teeth: T.sun, at: ALARM_CAM },
];
/** i번째 휠이 앞 휠에 물린 잇수와 방향. */
const timeMesh = (i: number): { driverTeeth: number; teeth: number; theta: number } => ({
  driverTeeth: TIME_TRAIN[i - 1].teeth, teeth: TIME_TRAIN[i].teeth, theta: direction(TIME_TRAIN[i - 1].at, TIME_TRAIN[i].at),
});
const SUN_ZERO = TIME_TRAIN.slice(1).reduce((angle, _, i) => {
  const { driverTeeth, teeth, theta } = timeMesh(i + 1);
  return meshedAngle(angle, driverTeeth, teeth, theta);
}, QUARTER_ARBOR_PHASE);
const thetaCrown = direction(CROWN, CROWN_IDLER);
const thetaRing = direction(CROWN_IDLER, ALARM_CAM);
/** 자정에 알람도 0시일 때 캐리어가 서는 각(rad). 캠은 여기서 벼랑이 부리에 오도록 끼운다. */
const CARRIER_ZERO = SUN_WEIGHT * SUN_ZERO
  + (1 - SUN_WEIGHT) * meshedAngle(meshedAngle(0, T.crown, T.crownIdler, thetaCrown), T.crownIdler, T.ring, thetaRing);

/** 크라운이 설정을 돌리는 가장 빠른 속도(시간/초)와, 목표에 다가가며 늦추는 시정수(초). */
const TURN_RATE = 9;
const EASE_SECONDS = 0.25;

/**
 * 알람 시각을 맞추는 손. 캠의 벼랑은 한쪽으로만 부리를 떨어뜨리므로 크라운은 설정이 앞당겨지는 쪽으로만 돈다. 늦은 시각으로 맞출 때는
 * 자정을 지나 돌아간다.
 */
export class AlarmSettingDriver {
  private hours: number;
  private turning = false;

  constructor(hour: number, minute: number) { this.hours = hour + minute / 60; }

  /** 크라운이 지금 설정을 돌리고 있다. 돌리는 동안에는 온오프 레버를 S에 두어 캠이 지나가며 드럼을 놓지 않게 한다. */
  get busy(): boolean { return this.turning; }

  /** 이어진 알람 시각(시). engage(각)는 크라운을 그 각까지 헛돌려 클릭이 걸렸는지 알려 준다. */
  sample(dtSeconds: number, hour: number, minute: number, engage: (step: number) => boolean = () => true): number {
    const ahead = (((this.hours - hour - minute / 60) % 24) + 24) % 24;
    const left = ahead > 24 - 1e-9 ? 0 : ahead;
    this.turning = left > 1e-9;
    if (!this.turning || dtSeconds <= 0 || !engage(TURN_RATE * CROWN_RAD_PER_HOUR * dtSeconds)) return this.hours;
    const step = Math.min(TURN_RATE * dtSeconds, left * (1 - Math.exp(-dtSeconds / EASE_SECONDS)));
    // 끝에 다다르면 남은 소수점을 털고 꼭 맞춘다.
    this.hours = left - step < 1e-3 ? this.hours - left : this.hours - step;
    return this.hours;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 마찰 집게 — 관을 양쪽에서 물어, 캠이 레버를 드는 반력과 감을 때 넘어가는 클릭에 설정이 밀리지 않게 한다
// ────────────────────────────────────────────────────────────────────────────

/** 관의 바깥 반지름과 집게가 무는 통의 반지름, 통의 아래·위 z(mm). */
const PIPE = { outer: 0.56, drum: 1, bottom: 9.55, top: 10.15 } as const;
/** 집게의 발이 놓인 방향(rad), 발의 앞면에서 통의 축까지, 다리의 폭과 높이(z), 통에 눌려 벌어진 만큼(mm). */
export const ALARM_BRAKE = { azimuth: 1, reach: 3.3, width: 0.35, bottom: 9.6, top: 10.1, bend: 0.1, drum: PIPE.drum } as const;
const BRAKE_GAP = 0.005;
const FOOT = 1.3;
function brakeLoop(): Loop {
  const inner = PIPE.drum + BRAKE_GAP;
  const outer = inner + ALARM_BRAKE.width;
  const { reach } = ALARM_BRAKE;
  // 발은 +x 끝에 있고 다리 둘이 통을 지나 조금 더 나간다.
  const loop: Pt[] = [
    [-0.5, -outer], [reach + FOOT, -outer], [reach + FOOT, outer], [-0.5, outer], [-0.5, inner], [reach, inner], [reach, -inner], [-0.5, -inner],
  ];
  return turnLoop(loop, ALARM_BRAKE.azimuth);
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

export interface AlarmSettingHandle {
  group: THREE.Group;
  parts: PartEntry[];
  timePinion: THREE.Object3D;
  timeIdlers: readonly THREE.Object3D[];
  sun: THREE.Object3D;
  /** 릴리즈 캠이 한 몸으로 붙은 유성 캐리어. */
  carrier: THREE.Object3D;
  planets: readonly THREE.Object3D[];
  ring: THREE.Object3D;
  crownIdler: THREE.Object3D;
  /** 크라운에서 올라온 관. */
  pipe: THREE.Object3D;
  hardware: HardwareSpec[];
}

/** 관이 리피터 플레이트를 지나는 구멍의 반지름(mm). */
export const ALARM_PIPE_BORE = PIPE.outer + SLEEVE_GAP;

export function buildAlarmSetting(mats: WatchMaterials): AlarmSettingHandle {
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
  const S = ALARM_SETTING_SLOTS;
  /** 앞 플레이트에 매달린 스터드에서 슬리브째 도는 이륜. */
  const hung = (teeth: number, slot: number): THREE.Mesh => new THREE.Mesh(mergeSolids([
    handWheelGeometry(teeth, STUD_BORE), tube(STUD_BORE, SLEEVE_RADIUS, 0, FRONT_PLATE_INNER_Z - 0.02 - zOf(slot)),
  ]), mats.wheel);

  const timePinion = add('alarmTimePinion', new THREE.Mesh(plainGear(T.time, REP_ARBOR_BORE), mats.pinion), TIME, zOf(S.sun), '알람 시각 피니언',
    '한 시간에 한 바퀴 도는 쿼터 아버에 끼운 피니언이다. 지금 시각을 알람 차동으로 보낸다.', [6, -8, 32]);
  const timeIdlers = TIME_IDLERS.map((p, i) => add(`alarmTimeIdler${'ABC'[i]}`, hung(T.timeIdlers[i], S.sun), p, zOf(S.sun), `알람 시각 이륜 ${i + 1}`,
    '쿼터 아버의 피니언에서 알람 차동의 태양 휠까지 지금 시각을 나르는 이륜 셋 가운데 하나다. 셋을 거치며 여섯 배로 느려진다.', [6 + 6 * i, -6, 32]));

  // 차동: 스터드 하나에 위에서부터 캠(캐리어), 유성, 링, 태양 휠이 겹쳐 돈다.
  const slots = { sun: 0, cup: S.ring - S.sun, mesh: S.mesh - S.sun, carrier: 0 };
  const teeth = { sun: T.sun, ring: T.ring, carrier: 0 };
  const sun = add('alarmTimeSun', new THREE.Mesh(sunGeometry({ slots, teeth, face: -0.02 }), mats.wheel), ALARM_CAM, zOf(S.sun), '알람 차동 태양 휠',
    '하루에 네 바퀴 도는 휠에 10날 태양 피니언이 한 몸으로 달렸다. 지금 시각만큼 돈다.', [26, -4, 28]);
  const ring = add('alarmSettingRing', new THREE.Mesh(ringGeometry({ slots, teeth }), mats.wheel), ALARM_CAM, zOf(S.mesh), '알람 차동 링 기어',
    '안쪽 이로 유성 넷을 감싸고, 바깥 이는 크라운에서 오는 이륜과 알람 바늘로 가는 이륜에 함께 물린 기어다. 알람 시각을 맞춘 만큼만 돈다.', [26, -4, 32]);
  const carrier = add('alarmReleaseCam', new THREE.Group(), ALARM_CAM, CAM_Z, '알람 릴리즈 캠',
    '유성 넷을 단 캐리어가 곧 캠이다. 지금 시각에서 알람 시각을 뺀 만큼 돌아 알람 시각에 벼랑이 릴리즈 레버의 부리 밑을 지나며 레버를 떨어뜨리고, 두 시간 반에 걸쳐 다시 들어 올린다.',
    [26, -4, 38]);
  const planetZ = zOf(S.mesh) - CAM_Z;
  const at = (k: number): Pt => polar(PR_PLANET_ORBIT, planetAzimuth(k));
  carrier.add(new THREE.Mesh(mergeSolids([
    createFlatPartGeometry(loopShape(turnLoop(alarmCamOutline(), -CARRIER_ZERO)), REP_THICKNESS, { bore: STUD_BORE, chamfer: 0.015 }),
    ...Array.from({ length: PLANET_COUNT }, (_, k) => tube(0, PLANET_PIN_RADIUS, planetZ - HALF, 0).translate(...at(k), 0)),
  ]), mats.polishedSteel));
  const planets = Array.from({ length: PLANET_COUNT }, (_, k) => {
    const planet = new THREE.Mesh(plainGear(PR_TEETH.planet, PLANET_PIN_RADIUS + 0.02), mats.pinion);
    planet.position.set(...at(k), planetZ);
    carrier.add(planet);
    return planet;
  });

  const crownIdler = add('alarmSettingIdler', hung(T.crownIdler, S.ring), CROWN_IDLER, zOf(S.ring), '알람 설정 이륜',
    '크라운에서 올라온 관과 알람 차동의 링 사이를 잇는 휠이다.', [30, -10, 32]);
  // 관은 감기 아버를 싸고 돈다. 아래 끝의 래칫을 크라운이 거꾸로 돌 때만 클릭이 민다.
  const bore = arborBore({ r: ALARM_WINDING_ARBOR });
  const foot = ALARM_WINDING_Z + CLICK_Z.setting;
  const pipe = add('alarmSettingPipe', new THREE.Mesh(mergeSolids([
    ratchetGeometry('setting', bore).translate(0, 0, foot), tube(bore, PIPE.outer, foot - CLICK_THICKNESS / 2, zOf(S.ring) + HALF),
    tube(bore, PIPE.drum, PIPE.bottom, PIPE.top), plainGear(T.crown, bore).clone().translate(0, 0, zOf(S.ring)),
  ]), mats.pinion), CROWN, 0, '알람 설정 관',
  '알람 감기 아버를 싸고 헛도는 관이다. 크라운을 거꾸로 돌리면 아래 끝의 래칫이 클릭에 밀려 돌고, 위 끝의 피니언이 알람 시각을 맞춘다. 감을 때는 클릭이 톱니를 넘어 그대로 서 있다.',
  [28, -16, 26]);
  const [fx, fy] = polar(ALARM_BRAKE.reach + FOOT / 2, ALARM_BRAKE.azimuth);
  const brakeZ = (ALARM_BRAKE.bottom + ALARM_BRAKE.top) / 2;
  const brakeHalf = (ALARM_BRAKE.top - ALARM_BRAKE.bottom) / 2;
  const brake = createFlatPartGeometry(loopShape(brakeLoop().map(([x, y]): Pt => [x - fx, y - fy])), 2 * brakeHalf, { bore: 0.25, chamfer: 0.02 });
  const floor = BRIDGE_FACES.repeaterPlate[1] + 0.005 - brakeZ;
  add('alarmSettingBrake', new THREE.Mesh(mergeSolids([
    brake, slabGeometry(loopShape(turnLoop([[-0.55, -0.9], [0.55, -0.9], [0.55, 0.9], [-0.55, 0.9]], ALARM_BRAKE.azimuth)), floor, -brakeHalf + 0.05, { bore: 0.25 }),
  ]), mats.springSteel), [CROWN[0] + fx, CROWN[1] + fy], brakeZ, '알람 설정 마찰 집게',
  '설정 관을 두 다리로 가볍게 무는 스프링이다. 캠이 레버를 드는 힘이나 태엽을 감는 손에 맞춰 둔 알람 시각이 밀리지 않게 붙잡는다.', [32, -8, 24]);

  const vec = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
  /** 앞 플레이트에 매달린 스터드와, 맨 아래 휠(층 slot)을 받치는 와셔. */
  const hang = (owner: string, p: Pt, slot: number): HardwareSpec[] => {
    const end = zOf(slot) - HALF - 0.01;
    const root = FRONT_PLATE_INNER_Z - 0.005;
    return [
      { kind: 'stud', owner, ...vec(p), z: root, r: DIAL_STUD_RADIUS, height: root - end + 0.1, plain: true, back: true },
      ...stopWashers({ [owner]: vec(p) }, end, DIAL_STUD_RADIUS, true),
    ];
  };
  const camTop = CAM_Z + REP_THICKNESS / 2 + 0.02;
  const hardware: HardwareSpec[] = [
    ...TIME_IDLERS.flatMap((p, i) => hang(`alarmTimeIdler${'ABC'[i]}`, p, S.sun)), ...hang('alarmTimeSun', ALARM_CAM, S.sun), ...hang('alarmSettingIdler', CROWN_IDLER, S.ring),
    {
      kind: 'washer', owner: 'alarmReleaseCam', ...vec(ALARM_CAM), z: camTop, rInner: DIAL_STUD_RADIUS, rOuter: 0.7,
      thickness: FRONT_PLATE_INNER_Z - 0.005 - camTop,
    },
    { kind: 'screw', owner: 'alarmSettingBrake', size: 'pivot', x: CROWN[0] + fx, y: CROWN[1] + fy, z: ALARM_BRAKE.top },
  ];
  return { group, parts, timePinion, timeIdlers, sun, carrier, planets, ring, crownIdler, pipe, hardware };
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 그래프 배선 + 되읽기
// ────────────────────────────────────────────────────────────────────────────

export const ALARM_SETTING_IDS = {
  time: 'alarmTimePinionA', timeIdlers: ['alarmTimeIdler1', 'alarmTimeIdler2', 'alarmTimeIdler3'], sun: 'alarmTimeSunA', crown: 'alarmSettingPipeA', crownIdler: 'alarmSettingIdlerA',
  ring: 'alarmSettingRingA', carrier: 'alarmCarrierA',
} as const;
/** 이어진 알람 시각(시)을 담는 ctx.state 키. */
export const ALARM_HOURS_KEY = 'alarmHours';

/** 크라운이 돌려 놓은 설정 관. */
class CrownPipeNode implements MechanismNode {
  readonly id = ALARM_SETTING_IDS.crown;
  readonly inputs: readonly string[] = [];

  constructor(readonly object: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number { return alarmCrownAngle(ctx.state[ALARM_HOURS_KEY] as number); }
}

/** 알람 차동을 그래프에 얹는다. 쿼터 아버(registerRepeater)가 먼저 등록돼 있어야 한다. */
export function registerAlarmSetting(graph: MechanismGraph, handle: AlarmSettingHandle): void {
  const ids = ALARM_SETTING_IDS;
  graph.add(new GearNode({ id: ids.time, driverId: REP_IDS.quarterArbor, driverTeeth: 1, teeth: 1, coaxial: true, object: handle.timePinion }));
  const chain = [ids.time, ...ids.timeIdlers, ids.sun];
  [...handle.timeIdlers, handle.sun].forEach((object, i) => {
    graph.add(new GearNode({ id: chain[i + 1], driverId: chain[i], ...timeMesh(i + 1), object }));
  });
  graph.add(new CrownPipeNode(handle.pipe));
  graph.add(new GearNode({
    id: ids.crownIdler, driverId: ids.crown, driverTeeth: T.crown, teeth: T.crownIdler, theta: thetaCrown, object: handle.crownIdler,
  }));
  graph.add(new GearNode({ id: ids.ring, driverId: ids.crownIdler, driverTeeth: T.crownIdler, teeth: T.ring, theta: thetaRing, object: handle.ring }));
  graph.add(new DifferentialNode({
    id: ids.carrier, inputA: ids.sun, inputB: ids.ring, weightA: SUN_WEIGHT, weightB: 1 - SUN_WEIGHT, object: handle.carrier,
  }));
  graph.add(new PlanetNode('alarmPlanetsA', ids.sun, ids.carrier, handle.planets));
  // 캠의 각은 알람 시각에 0이다.
  graph.add(new GearNode({ id: ALARM_DRUM_IDS.cam, driverId: ids.carrier, driverTeeth: 1, teeth: 1, coaxial: true, keying: -CARRIER_ZERO }));
}

/** 설정 관의 각에서 되읽은 알람 시 바늘의 각(rad, 12시간에 −2π). */
export function readAlarmSettingAngle(out: ReadonlyMap<string, number>): number {
  return ((out.get(ALARM_SETTING_IDS.crown) ?? 0) / CROWN_RAD_PER_HOUR / 12) * TWO_PI;
}
