// 알람 배럴에서 거버너까지의 트레인과 온오프 레버를 조립하는 알람 기구 모듈(그룹 H).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import { armGeometry, weightArmGeometry } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { tube, SLEEVE_RADIUS, STUD_BORE } from '../../geometry/handWheel';
import {
  MechanismGraph, GearNode, StateLeverNode, smoothStep,
  type EvalContext, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import {
  arborJewels, arborBore, studAxles, ALARM_BRIDGE_FACE_Z, BRIDGE_FACES, DIAL_STUD_RADIUS, type HardwareSpec,
} from './hardware';
import { jewelSeatZ } from '../hardware';
import {
  ALARM_BARREL_RATE, ALARM_DRIVE_KEY, ALARM_DRUM_TEETH, ALARM_MODULE, ALARM_TEETH, ALARM_TRAIN, type AlarmDrive,
} from './alarmPlan';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 배럴에서 거버너까지의 트레인
// ────────────────────────────────────────────────────────────────────────────

/** 거버너 회전이 붙고 잦아드는 시간(초). */
export const ALARM_GOV_SPINUP = 0.25;

/** 거버너 웨이트 벌어짐 정도 0~1(sonnerie.ts governorLevel과 같은 형태의 축소판). */
export function alarmGovernorLevel({ running, remaining }: AlarmDrive): number {
  return Math.min(smoothStep(clamp01(running / ALARM_GOV_SPINUP)), smoothStep(clamp01(remaining / ALARM_GOV_SPINUP)));
}

/** 대기어에서 거버너까지의 총 증속비. */
export const ALARM_GOV_RATIO =
  (ALARM_TEETH.barrelWheel / ALARM_TEETH.int1Pinion)
  * (ALARM_TEETH.int1Wheel / ALARM_TEETH.int2Pinion)
  * (ALARM_TEETH.int2Wheel / ALARM_TEETH.governorPinion);

/** 알람 배럴의 아버에 끼운 대기어(트레인의 구동원). 배럴이 풀린 만큼만 돈다. */
class AlarmShaftNode implements MechanismNode {
  readonly inputs: readonly string[] = [];

  constructor(readonly id: string, readonly object: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number {
    return ALARM_BARREL_RATE * (ctx.state[ALARM_DRIVE_KEY] as AlarmDrive).turned;
  }
}

/** 거버너 웨이트 팔. sonnerie.ts GovernorWeightNode와 같은 형태의 축소판. */
export const ALARM_GOV_FOLD = 0.9;
class AlarmGovernorWeightNode implements MechanismNode {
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
    return this.sign * ALARM_GOV_FOLD * (1 - alarmGovernorLevel(ctx.state[ALARM_DRIVE_KEY] as AlarmDrive));
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 지오메트리
// ────────────────────────────────────────────────────────────────────────────

function makeGear(module: number, teeth: number, mat: THREE.Material, bore: number): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({ module, teeth, thickness: TH, boreRadius: bore }), mat);
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 배치 — 트레인·거버너는 알람 브릿지 윗면에 선다.
//    트레인은 맞물리는 휠·피니언끼리 한 층을 쓰는 3층 + 거버너 웨이트 층이다(Q8f).
// ────────────────────────────────────────────────────────────────────────────

export const ALARM_Z = {
  /** 대기어 + 1번 피니언, 1번 휠 + 2번 피니언, 2번 휠 + 거버너 피니언, 거버너 웨이트와 드럼으로 가는 이륜 열. */
  train1: -2.6, train2: -2.36, train3: -2.12, governor: -1.88,
} as const;
const TH = 0.16;

/** 트레인 아버의 보석 반지름(mm). */
export const ALARM_JEWEL_RADIUS = 0.6;
/**
 * 트레인 아버의 양 끝 z(두 보석 중심). 아래 보석은 알람 브릿지 윗면에, 위 보석은 알람 트레인 브릿지 앞면에 박힌다. 배럴 축은 알람 배럴
 * 보석의 샤통(윗면 −2.96) 바로 위에서 시작하는 배럴 아버의 연장이라 위 보석만 둔다.
 */
const ALARM_ARBOR_Z = {
  barrel: -2.92, bridge: jewelSeatZ(ALARM_BRIDGE_FACE_Z, 1, ALARM_JEWEL_RADIUS),
  top: jewelSeatZ(BRIDGE_FACES.alarmTrainBridge[1], 1, ALARM_JEWEL_RADIUS), barrelTop: -0.04,
} as const;

const [P_BARREL, P_INT1, P_INT2, P_GOV] = [ALARM_TRAIN.barrel, ALARM_TRAIN.int1, ALARM_TRAIN.int2, ALARM_TRAIN.governor]
  .map(([x, y]) => new THREE.Vector2(x, y));
const GOV_PIVOT_R = 0.9;
const GOV_ARM = 1.3;

/**
 * 온/오프 레버: 알람 트레인 브릿지 위의 스터드에서 돌며, 꺼짐 자세에서 팔의 옆면이 거버너 아버의 제동 드럼에 닿아 해머 트레인을 세운다.
 * 레버 층은 브릿지 나사 머리 위다. 바늘까지 가는 기어 열(핸드 웍스)이 레버의 각을 37/12배로 키워 S와 R 사이 60°를 만든다.
 */
const P_ONOFF = new THREE.Vector2(16.6, -18);
const ONOFF = { arm: 4.6, width: 0.6, z: -0.54, studTop: 0.65 } as const;
/** 거버너 아버의 위 끝에 박힌 제동 드럼(반지름, 아래·위 z)과, 그 드럼에 레버가 닿을 때 남기는 틈(mm). */
const BRAKE_DRUM = { r: 1.1, bottom: -0.78, top: -0.44, gap: 0.005 } as const;
/** 레버 윗면 z. 바늘로 가는 첫 휠의 슬리브가 여기에 선다. */
export const ONOFF_TOP_Z = ONOFF.z + TH / 2;
const ONOFF_OFF_ANGLE = angleBetween(P_ONOFF, P_GOV)
  - Math.asin((BRAKE_DRUM.r + ONOFF.width / 2 + BRAKE_DRUM.gap) / P_ONOFF.distanceTo(P_GOV));
/** 켜짐·꺼짐 자세의 레버 각(rad). */
export const ALARM_ONOFF_ANGLES = { true: ONOFF_OFF_ANGLE - (Math.PI / 3) * (12 / 37), false: ONOFF_OFF_ANGLE } as const;

export const ALARM_POS = {
  onOff: P_ONOFF,
  barrel: P_BARREL, int1: P_INT1, int2: P_INT2, governor: P_GOV,
} as const;

export interface AlarmHandle {
  group: THREE.Group;
  parts: PartEntry[];
  onOffLever: THREE.Group;
  barrelWheel: THREE.Mesh;
  int1: THREE.Group;
  int2: THREE.Group;
  governor: THREE.Group;
  governorWeights: [THREE.Group, THREE.Group];
  /** 회전 아버 4개(배럴 휠·중간 기어 2·거버너)와 보석, 온/오프 레버의 스터드. */
  hardware: HardwareSpec[];
}

/** 알람 기구 부품을 만들어 배치한다. 그래프 배선은 registerAlarm이 맡는다. */
export function buildAlarm(mats: WatchMaterials): AlarmHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string, ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'H' });
  };

  // 트레인 아버에 끼우는 휠·피니언의 보어.
  const bore = arborBore({ r: ALARM_JEWEL_RADIUS });

  // ── 온/오프 레버 ─────────────────────────────────────────────────────────
  const onOffLever = new THREE.Group();
  onOffLever.position.set(P_ONOFF.x, P_ONOFF.y, ONOFF.z);
  onOffLever.add(new THREE.Mesh(mergeSolids([
    armGeometry(ONOFF.arm, ONOFF.width, TH, undefined, STUD_BORE),
    tube(STUD_BORE, SLEEVE_RADIUS, BRIDGE_FACES.alarmTrainBridge[1] + 0.02 - ONOFF.z, 0),
  ]), mats.leverSteel));
  group.add(onOffLever);
  add('alarmOnOffLever', onOffLever, '알람 온/오프 레버',
    '알람을 끄면 옆면으로 거버너의 제동 드럼을 눌러 해머 트레인을 붙잡고, 켜면 놓아주는 레버다. 같은 축의 휠이 4시 S/R 바늘을 돌린다.',
    [8, -14, 4]);

  // ── 트레인(대기어→감속 기어 2개→거버너) ─────────────────────────────────
  const barrelWheel = makeGear(ALARM_MODULE.barrel, ALARM_TEETH.barrelWheel, mats.wheel, bore);
  barrelWheel.position.set(P_BARREL.x, P_BARREL.y, ALARM_Z.train1);
  group.add(barrelWheel);
  add('alarmBarrelWheel', barrelWheel, '알람 배럴 대기어',
    '알람 배럴 아버가 알람 브릿지 위로 올라와 물고 있는 대기어다. 알람이 울려 태엽이 풀리는 동안에만 돈다.', [18, -4, 10]);

  const int1 = new THREE.Group();
  const int1Pinion = makeGear(ALARM_MODULE.barrel, ALARM_TEETH.int1Pinion, mats.pinion, bore);
  const int1Wheel = makeGear(ALARM_MODULE.train, ALARM_TEETH.int1Wheel, mats.wheel, bore);
  int1Wheel.position.z = ALARM_Z.train2 - ALARM_Z.train1;
  const int1Output = makeGear(ALARM_MODULE.train, ALARM_DRUM_TEETH.output, mats.pinion, bore);
  int1Output.position.z = ALARM_Z.governor - ALARM_Z.train1;
  int1.add(int1Pinion, int1Wheel, int1Output);
  int1.position.set(P_INT1.x, P_INT1.y, ALARM_Z.train1);
  group.add(int1);
  add('alarmReduction1', int1, '알람 감속 기어 1',
    '대기어에 물리는 피니언과 거버너 쪽으로 넘기는 휠, 드럼 쪽으로 힘을 보내는 피니언이 한 아버에 실린 첫 번째 감속 마디다.', [16, -2, 10]);

  const int2 = new THREE.Group();
  const int2Pinion = makeGear(ALARM_MODULE.train, ALARM_TEETH.int2Pinion, mats.pinion, bore);
  const int2Wheel = makeGear(ALARM_MODULE.train, ALARM_TEETH.int2Wheel, mats.wheel, bore);
  int2Wheel.position.z = ALARM_Z.train3 - ALARM_Z.train2;
  int2.add(int2Pinion, int2Wheel);
  int2.position.set(P_INT2.x, P_INT2.y, ALARM_Z.train2);
  group.add(int2);
  add('alarmReduction2', int2, '알람 감속 기어 2',
    '거버너 직전 두 번째 감속 마디다. 두 감속 기어를 합쳐 거버너를 소네리보다 훨씬 작은 트레인으로 증속한다.',
    [14, 0, 10]);

  // ── 소형 원심 거버너 ────────────────────────────────────────────────────
  const governor = new THREE.Group();
  const governorPinion = makeGear(ALARM_MODULE.train, ALARM_TEETH.governorPinion, mats.pinion, bore);
  governorPinion.position.z = ALARM_Z.train3 - ALARM_Z.governor;
  governor.add(governorPinion);
  const governorWeights: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  governorWeights.forEach((pivot, i) => {
    const dir = i === 0 ? 0 : Math.PI;
    pivot.position.set(GOV_PIVOT_R * Math.cos(dir), GOV_PIVOT_R * Math.sin(dir), 0);
    const holder = new THREE.Group();
    holder.rotation.z = dir;
    const arm = new THREE.Mesh(weightArmGeometry(GOV_ARM, 0.32, 0.22, 0.14, TH), mats.leverSteel);
    holder.add(arm);
    pivot.add(holder);
    governor.add(pivot);
  });
  governor.add(new THREE.Mesh(
    tube(bore, BRAKE_DRUM.r, BRAKE_DRUM.bottom - ALARM_Z.governor, BRAKE_DRUM.top - ALARM_Z.governor), mats.polishedSteel,
  ));
  governor.position.set(P_GOV.x, P_GOV.y, ALARM_Z.governor);
  group.add(governor);
  add('alarmGovernor', governor, '알람 소형 원심 거버너',
    '알람 해머 트레인 끝의 소형 조속기다. 소네리 거버너와 같은 원리를 축소해 알람 타격 속도를 일정하게 잡는다. 아버 위 끝의 드럼을 온/오프 레버가 누르면 멈춘다.',
    [10, 2, 10]);

  const hardware: HardwareSpec[] = [
    // 해머 트레인 아버 4개(배럴 휠·중간 기어 2·거버너)와 상하 보석.
    ...arborJewels(
      { alarmReduction1: P_INT1, alarmReduction2: P_INT2 }, ALARM_ARBOR_Z.top, ALARM_ARBOR_Z.bridge, { r: ALARM_JEWEL_RADIUS },
    ).map((s) => ({ ...s, top: { mount: 'alarmTrainBridge' }, bottom: { mount: 'alarmBridge' } })),
    // 거버너와 배럴 휠의 아버는 알람 트레인 브릿지의 구멍을 지나 올라가 제동 드럼과 파워리저브의 풀림 피니언을 싣는다.
    ...arborJewels({ alarmGovernor: P_GOV }, BRAKE_DRUM.top + 0.02, ALARM_ARBOR_Z.bridge, { r: ALARM_JEWEL_RADIUS })
      .map((s): HardwareSpec => ({ ...s, top: 'plain', bottom: { mount: 'alarmBridge' } })),
    ...arborJewels({ alarmBarrelWheel: P_BARREL }, ALARM_ARBOR_Z.barrelTop, ALARM_ARBOR_Z.barrel, { r: ALARM_JEWEL_RADIUS })
      .map((s): HardwareSpec => ({ ...s, top: 'plain', bottom: false })),
    // 온/오프 레버의 스터드. 위쪽에는 바늘로 가는 첫 휠(핸드 웍스)이 슬리브로 이어져 돌고, 끝의 와셔도 그쪽에서 단다.
    ...studAxles({ alarmOnOffLever: P_ONOFF }, BRIDGE_FACES.alarmTrainBridge[1], ONOFF.studTop, DIAL_STUD_RADIUS, false),
  ];

  return {
    group, parts,
    onOffLever,
    barrelWheel, int1, int2, governor, governorWeights,
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

export const ALARM_IDS = {
  onOff: 'alarmOnOffA',
  shaft: 'alarmShaftA',
  int1: 'alarmInt1A',
  int2: 'alarmInt2A',
  governor: 'alarmGovernorA',
  governorWeightA: 'alarmGovWeightA',
  governorWeightB: 'alarmGovWeightB',
} as const;

/** 알람 기구를 그래프에 얹는다. */
export function registerAlarm(graph: MechanismGraph, handle: AlarmHandle): void {
  const ids = ALARM_IDS;
  const t = ALARM_TEETH;

  graph.add(new StateLeverNode({
    id: ids.onOff, key: 'alarmEnabled', angles: ALARM_ONOFF_ANGLES, object: handle.onOffLever,
  }));

  graph.add(new AlarmShaftNode(ids.shaft, handle.barrelWheel));
  graph.add(new GearNode({
    id: ids.int1, driverId: ids.shaft, driverTeeth: t.barrelWheel, teeth: t.int1Pinion,
    theta: angleBetween(ALARM_POS.barrel, ALARM_POS.int1), object: handle.int1,
  }));
  graph.add(new GearNode({
    id: ids.int2, driverId: ids.int1, driverTeeth: t.int1Wheel, teeth: t.int2Pinion,
    theta: angleBetween(ALARM_POS.int1, ALARM_POS.int2), object: handle.int2,
  }));
  graph.add(new GearNode({
    id: ids.governor, driverId: ids.int2, driverTeeth: t.int2Wheel, teeth: t.governorPinion,
    theta: angleBetween(ALARM_POS.int2, ALARM_POS.governor), object: handle.governor,
  }));
  graph.add(new AlarmGovernorWeightNode({ id: ids.governorWeightA, sign: 1, object: handle.governorWeights[0] }));
  graph.add(new AlarmGovernorWeightNode({ id: ids.governorWeightB, sign: -1, object: handle.governorWeights[1] }));
}
