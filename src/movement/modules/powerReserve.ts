// 배럴의 감긴 각과 풀린 각을 유성 차동으로 빼는 파워리저브 3세트와 크라운 위치 캠, 인카블록 완충 장치를 조립하는 모듈(그룹 I).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry, internalToothOutline, toothOutline } from '../../geometry/involuteGear';
import {
  armGeometry, boreLoop, camGeometry, detailSteps, pushPlate, pushRevolved, ringSteps, SolidBuilder, PIVOT_EYE_RADIUS,
} from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import {
  handWheelGeometry, midZ, tube, HAND_MODULE, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, STUD_BORE,
} from '../../geometry/handWheel';
import {
  DifferentialNode, GearNode, StateLeverNode, MechanismGraph, requireInput,
  type EvalContext, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import {
  ALARM_BARREL_TURNS, MOVEMENT_BARREL_TURNS, STRIKING_BARREL_TURNS, type CrownPosition,
} from '../../core/timeEngine';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import { ALARM_JEWEL_RADIUS } from './alarm';
import { ALARM_WINDING_ARBOR, KEYLESS_POS, KEYLESS_TEETH, WINDING_STUD_RADIUS } from './keyless';
import { SON_JEWEL_RADIUS } from './sonnerie';
import { arborBore, stopWashers, studAxles, BRIDGE_FACES, DIAL_STUD_RADIUS, type HardwareSpec, type Vec2Like } from './hardware';

function polar(cx: number, cy: number, r: number, deg: number): THREE.Vector2 {
  const a = (deg * Math.PI) / 180;
  return new THREE.Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a));
}

const angleBetween = (from: Vec2Like, to: Vec2Like): number => Math.atan2(to.y - from.y, to.x - from.x);

// ────────────────────────────────────────────────────────────────────────────
// 1. 구성 — 감는 쪽은 태양 휠을, 푸는 쪽은 링을 돌리고, 캐리어에 둘의 차이가 남는다
// ────────────────────────────────────────────────────────────────────────────

/** 배럴 축이 돈 각(rad, 앞에서 볼 때 반시계 +). 감는 몸체는 감긴 바퀴만큼, 내는 몸체는 풀린 바퀴만큼 돈다. */
export interface BarrelAngles {
  movementWound: number;
  strikingWound: number; strikingOut: number;
  alarmWound: number; alarmOut: number;
}

/** 태양 피니언·유성·링 안쪽 이의 잇수. 링 30 : 태양 10이라 캐리어는 태양의 1/4과 링의 3/4을 더한 만큼 돈다. */
export const PR_TEETH = { sun: 10, planet: 10, ring: 30 } as const;
export const PLANET_COUNT = 4;
export const SUN_WEIGHT = PR_TEETH.sun / (PR_TEETH.sun + PR_TEETH.ring);
/** 캐리어 축에서 유성 핀까지(mm). */
export const PR_PLANET_ORBIT = ((PR_TEETH.sun + PR_TEETH.planet) * HAND_MODULE) / 2;
/** 링 안쪽 이의 이끝 높이(모듈 배수)와 유성 이에 두는 여유(mm). 이끝이 기초원보다 안으로 들어가면 유성의 이뿌리를 친다. */
export const RING_INNER = { addendum: 0.85, play: 0.01 } as const;
/** 유성 핀의 반지름(mm). */
export const PLANET_PIN_RADIUS = 0.15;
/** 링 바닥의 구멍. 태양 휠과 태양 피니언 사이의 슬리브 위에서 돈다. */
const RING_BORE = SLEEVE_RADIUS + 0.03;
/** k번째 유성의 캐리어 위 방위(rad). 네 유성이 태양과 링에 함께 물리는 자리다. */
export const planetAzimuth = (k: number): number => (k * 2 * Math.PI) / PLANET_COUNT - Math.PI / (4 * PR_TEETH.sun);

type SetKey = 'movement' | 'striking' | 'alarm';

/** 배럴 축에 박힌 피니언. slot은 층의 아래 z다. */
interface BarrelPinion extends Vec2Like { teeth: number; slot: number; bore: number; description: string }

export interface ReserveSet {
  id: string;
  nameKo: string;
  center: Vec2Like;
  /** 차동의 스터드가 서는 판 면. */
  face: number;
  /** 태양 휠·링 바닥·링 이(유성·태양 피니언)·캐리어 휠의 층. */
  slots: { sun: number; cup: number; mesh: number; carrier: number };
  /** 태양 휠·링 바깥 이·캐리어 휠의 잇수. */
  teeth: { sun: number; ring: number; carrier: number };
  winding: BarrelPinion;
  output: BarrelPinion;
}

/** 무브먼트 배럴 2의 푸는 쪽 피니언과 링 사이의 이륜(층은 각각 slotIn, slotOut). */
export const MOVEMENT_IDLER = { x: 22.0781, y: 11.767, teethIn: 84, slotIn: -1.3, teethOut: 36, slotOut: -2.0 } as const;

/**
 * 세트마다의 자리와 잇수. 감는 쪽과 푸는 쪽이 같은 바퀴를 돌면 캐리어가 서 있도록 두 길의 비를 맞췄다
 * (무브먼트 27/72 ÷ 4 = 14/84 × 36/48 × 3/4, 타격 32/10 × 23/48 ÷ 4 = 23/45 × 3/4, 알람 16/13 × 26/28 ÷ 4 = 16/42 × 3/4).
 */
export const RESERVE_SETS: Readonly<Record<SetKey, ReserveSet>> = {
  movement: {
    id: 'prMovement', nameKo: '무브먼트 PR', center: { x: 18.6631, y: 17.5546 }, face: BRIDGE_FACES.chronoBridge[1],
    slots: { sun: -1.6, cup: -1.8, mesh: -2.0, carrier: -2.4 }, teeth: { sun: 72, ring: 48, carrier: 28 },
    winding: {
      x: KEYLESS_POS.ratchetWheel.x, y: KEYLESS_POS.ratchetWheel.y, teeth: 27, slot: -1.6, bore: arborBore(),
      description: '배럴 2의 아버에 박혀 크라운이 감은 만큼 도는 피니언이다. 차동의 태양 휠을 돌린다.',
    },
    output: {
      x: KEYLESS_POS.ratchetWheel.x, y: KEYLESS_POS.ratchetWheel.y, teeth: 14, slot: -1.3, bore: ARBOR_BODY_RATIO + 0.03,
      description: '배럴 2 대기어의 보어에 압입한 허브에 달린 피니언이다. 태엽이 풀리며 돈 만큼을 이륜을 거쳐 링으로 보낸다.',
    },
  },
  striking: {
    id: 'prStriking', nameKo: '타격 PR', center: { x: -19.733, y: -6.6257 }, face: BRIDGE_FACES.strikingBridge[1],
    slots: { sun: -1.4, cup: -1.2, mesh: -1.0, carrier: -0.8 }, teeth: { sun: 48, ring: 45, carrier: 36 },
    winding: {
      x: KEYLESS_POS.strikingWindingWheel2.x, y: KEYLESS_POS.strikingWindingWheel2.y, teeth: 23, slot: -1.4,
      bore: arborBore({ arborRadius: WINDING_STUD_RADIUS }),
      description: '타격 감기 휠 2의 아버가 타격 브릿지를 뚫고 올라온 끝에 박힌 피니언이다. 타격 태엽을 감은 만큼 태양 휠을 돌린다.',
    },
    output: {
      x: KEYLESS_POS.strikingRatchetWheel.x, y: KEYLESS_POS.strikingRatchetWheel.y, teeth: 23, slot: -1.0, bore: arborBore({ r: SON_JEWEL_RADIUS }),
      description: '타격 배럴 아버에서 올라온 축에 박힌 피니언이다. 타격 태엽이 풀린 만큼 링을 돌린다.',
    },
  },
  alarm: {
    id: 'prAlarm', nameKo: '알람 PR', center: { x: 23.0576, y: -12.2139 }, face: BRIDGE_FACES.alarmTrainBridge[1],
    slots: { sun: 0, cup: -0.2, mesh: -0.4, carrier: -0.6 }, teeth: { sun: 28, ring: 42, carrier: 28 },
    winding: {
      x: KEYLESS_POS.alarmWindingWheel.x, y: KEYLESS_POS.alarmWindingWheel.y, teeth: 26, slot: 0, bore: arborBore({ r: ALARM_WINDING_ARBOR }),
      description: '알람 감기 휠의 긴 아버에 박힌 피니언이다. 알람 태엽을 감은 만큼 태양 휠을 돌린다.',
    },
    output: {
      x: KEYLESS_POS.alarmRatchetWheel.x, y: KEYLESS_POS.alarmRatchetWheel.y, teeth: 16, slot: -0.2, bore: arborBore({ r: ALARM_JEWEL_RADIUS }),
      description: '알람 배럴 아버가 알람 트레인 브릿지를 뚫고 올라온 끝에 박힌 피니언이다. 알람 태엽이 풀린 만큼 링을 돌린다.',
    },
  },
};
const SET_KEYS: readonly SetKey[] = ['movement', 'striking', 'alarm'];

/** 배럴을 비움에서 가득까지 감을 때 캐리어가 도는 각(rad, 부호 포함). */
const CARRIER_SPAN: Readonly<Record<SetKey, number>> = (() => {
  const { movement: m, striking: s, alarm: a } = RESERVE_SETS;
  const turns = (barrel: number, ratio: number): number => barrel * ratio * SUN_WEIGHT * 2 * Math.PI;
  const t = KEYLESS_TEETH;
  return {
    movement: turns(MOVEMENT_BARREL_TURNS, -m.winding.teeth / m.teeth.sun),
    striking: turns(STRIKING_BARREL_TURNS, (t.strikingRatchetWheel / t.strikingWindingWheel2) * (s.winding.teeth / s.teeth.sun)),
    alarm: turns(ALARM_BARREL_TURNS, (t.alarmRatchetWheel / t.alarmWindingWheelPinion) * (a.winding.teeth / a.teeth.sun)),
  };
})();

// ────────────────────────────────────────────────────────────────────────────
// 2. 노드
// ────────────────────────────────────────────────────────────────────────────

/** 배럴 축의 각(ctx.state.barrels)을 내는 노드. 크라운이 감은 태엽과 타격·알람 태엽이 푼 바퀴가 여기로 들어온다. */
class BarrelAngleNode implements MechanismNode {
  readonly inputs: readonly string[] = [];

  constructor(readonly id: string, private readonly key: keyof BarrelAngles, readonly object?: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number {
    return (ctx.state.barrels as BarrelAngles | undefined)?.[this.key] ?? 0;
  }
}

/** 태양과 캐리어의 각 차이로 유성 네 개를 돌린다(캐리어에서 본 각). */
export class PlanetNode implements MechanismNode {
  readonly inputs: readonly string[];

  constructor(readonly id: string, sunId: string, carrierId: string, private readonly planets: readonly THREE.Object3D[]) {
    this.inputs = [sunId, carrierId];
  }

  evaluate(ctx: EvalContext): number {
    const [sun, carrier] = this.inputs.map((id) => requireInput(ctx, id, this.id));
    this.planets.forEach((p, k) => { p.rotation.z = 2 * planetAzimuth(k) - (sun - carrier) + Math.PI / PR_TEETH.planet; });
    return carrier - sun;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 형상 — 층마다 휠 한 장(0.14)과 틈 0.06
// ────────────────────────────────────────────────────────────────────────────

const HALF = HAND_WHEEL_THICKNESS / 2;
export const plainGear = (teeth: number, bore: number): THREE.BufferGeometry => createGearGeometry({
  module: HAND_MODULE, teeth, thickness: HAND_WHEEL_THICKNESS, boreRadius: bore, flankSamples: 3, boss: false,
});
const lifted = (geometry: THREE.BufferGeometry, z: number): THREE.BufferGeometry => geometry.clone().translate(0, 0, z);

/** 링: 안팎에 이를 깎은 테와, 태양 휠의 슬리브 위에서 도는 바닥이 한 몸인 컵. 원점은 이 층의 가운데다. */
export function ringGeometry({ slots, teeth }: Pick<ReserveSet, 'slots' | 'teeth'>): THREE.BufferGeometry {
  const outer = { points: toothOutline({ module: HAND_MODULE, teeth: teeth.ring, thickness: 1, flankSamples: 3 }), chamfer: 0 };
  const inner = {
    points: internalToothOutline(HAND_MODULE, PR_TEETH.ring, RING_INNER.addendum, RING_INNER.play), chamfer: 0,
  };
  const b = new SolidBuilder();
  const up = slots.cup > slots.mesh;
  const step = Math.abs(slots.cup - slots.mesh);
  // 위아래 두 층이 맞닿도록 아래층을 위층 밑면까지 채운다.
  const span = (upper: boolean, z: number): [number, number] => [z - HALF, upper ? z + HALF : z - HALF + step];
  pushPlate(b, outer, [inner], ...span(!up, 0));
  pushPlate(b, outer, [{ points: boreLoop(RING_BORE), chamfer: 0 }], ...span(up, slots.cup - slots.mesh));
  return b.build();
}

/** 캐리어: 바깥 이로 표시 열을 돌리는 휠에 유성 핀 넷이 선 몸체. 판 쪽에 놓이면 슬리브로 판에 얹힌다. 원점은 휠의 가운데다. */
function carrierGeometry({ slots, teeth, face }: ReserveSet): THREE.BufferGeometry {
  const reach = slots.mesh - slots.carrier;
  const pins = new SolidBuilder();
  const [z0, z1] = [Math.min(0, reach + Math.sign(reach) * HALF), Math.max(0, reach + Math.sign(reach) * HALF)];
  for (let k = 0; k < PLANET_COUNT; k++) {
    const a = planetAzimuth(k);
    pushRevolved(
      pins, [[0, z0], [PLANET_PIN_RADIUS, z0], [PLANET_PIN_RADIUS, z1], [0, z1]], ringSteps(PLANET_PIN_RADIUS),
      PR_PLANET_ORBIT * Math.cos(a), PR_PLANET_ORBIT * Math.sin(a),
    );
  }
  const solids = [plainGear(teeth.carrier, STUD_BORE), pins.build()];
  if (reach > 0) solids.push(tube(STUD_BORE, SLEEVE_RADIUS, face + 0.02 - midZ(slots.carrier, 1), 0));
  return mergeSolids(solids);
}

/** 태양: 큰 휠과 태양 피니언이 슬리브로 이어진 몸체. 판 쪽에 놓이면 슬리브가 판까지 닿는다. 원점은 휠의 가운데다. */
export function sunGeometry({ slots, teeth, face }: Pick<ReserveSet, 'slots' | 'teeth' | 'face'>): THREE.BufferGeometry {
  const mesh = slots.mesh - slots.sun;
  return mergeSolids([
    handWheelGeometry(teeth.sun, STUD_BORE), lifted(plainGear(PR_TEETH.sun, STUD_BORE), mesh),
    tube(STUD_BORE, SLEEVE_RADIUS, mesh > 0 ? face + 0.02 - midZ(slots.sun, 1) : 0, mesh),
  ]);
}

/** 배럴 대기어의 보어에 압입하는 허브(mm): 대기어 밑면 z와 보어 안쪽 끝, 압입 반지름, 밑면에 닿는 턱의 반지름. */
const OUTPUT_HUB = { seat: -0.9, top: -0.56, plug: 1.775, flange: 2.28 } as const;

/** 피니언 하나. 무브먼트의 푸는 쪽은 대기어에 박는 허브와, 타격의 감는 쪽은 브릿지에 얹히는 슬리브와 한 몸이다. */
function pinionGeometry(key: SetKey, side: 'winding' | 'output'): THREE.BufferGeometry {
  const { [side]: p, face } = RESERVE_SETS[key];
  const z = midZ(p.slot, 1);
  const wheel = plainGear(p.teeth, p.bore);
  if (key === 'movement' && side === 'output') {
    const root = HAND_MODULE * (p.teeth / 2 - 1.25);
    const { seat, top, plug, flange } = OUTPUT_HUB;
    return mergeSolids([
      wheel, tube(p.bore, root, 0, seat - 0.2 - z), tube(p.bore, flange, seat - 0.2 - z, seat - z), tube(p.bore, plug, seat - z, top - z),
    ]);
  }
  if (key === 'striking' && side === 'winding') return mergeSolids([wheel, tube(p.bore, p.bore + 0.15, face + 0.02 - z, 0)]);
  return wheel;
}

/** 크라운 위치 캠과 포인터의 두께(mm). */
const PR_THICKNESS = 0.16;

/**
 * 크라운 위치 인디케이터 캠 좌표와 z. 밴드의 크라운 위치 창(70°) 바로 안쪽, 키리스 레버 층(z 1.25)과 배럴 브릿지(7.91)
 * 사이의 빈 층이다.
 */
const CROWN_CAM_POS = polar(0, 0, 32, 70);
const CROWN_CAM_Z = 3.2;
const CROWN_CAM_RADIUS = 2.4;
/** 키리스 브릿지 밑면에 매달려 크라운 캠을 싣는 스터드의 반지름(mm). */
const CROWN_CAM_STUD_RADIUS = ARBOR_BODY_RATIO;

/**
 * 인카블록 완충 지지 2개. 투르비용 안쪽 케이지의 받침 그룹(TourbillonHandle.incablocMount, 배율 0.5) 로컬 z 상/하로,
 * 밸런스 스태프 양 끝 피벗이 닿는 프레임 안쪽 면 자리다. 그룹은 A(탈진기)로 등록한다.
 */
const INCABLOC_LOCAL_Z = 5.0;

/** 차동 한 세트의 도는 몸체들. */
export interface DifferentialAssembly {
  sun: THREE.Object3D;
  carrier: THREE.Object3D;
  planets: readonly THREE.Object3D[];
  ring: THREE.Object3D;
  winding: THREE.Object3D;
  output: THREE.Object3D;
}

export interface PowerReserveHandle {
  group: THREE.Group;
  parts: PartEntry[];
  sets: Readonly<Record<SetKey, DifferentialAssembly>>;
  /** 배럴 2의 푸는 쪽 피니언과 링 사이의 이륜. */
  movementIdler: THREE.Object3D;
  crownCam: THREE.Mesh;
  /** 차동 셋과 이륜의 고정 스터드·와셔, 크라운 캠의 스터드. */
  hardware: HardwareSpec[];
}

/** 인카블록 완충 지지 1개(리라 스프링 근사 링 + 캡 주얼). */
function incablocMesh(mats: WatchMaterials): THREE.Group {
  const g = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.35, 16), mats.polishedSteel);
  cap.rotation.x = Math.PI / 2;
  g.add(cap);
  const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), mats.ruby);
  g.add(jewel);
  const lyre = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.1, 6, 16), mats.springSteel);
  g.add(lyre);
  return g;
}

/**
 * 파워리저브 차동 3세트 + 크라운 위치 캠 + 인카블록 2개를 조립한다.
 * tourbillonGroup에 인카블록 2개를 자식으로 붙인다(실제 그룹 솔로 분류는 'A' — 결정 근거는
 * context-notes.md P9 절 참고).
 */
export function buildPowerReserve(mats: WatchMaterials, tourbillonGroup: THREE.Group): PowerReserveHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number], groupId: PartEntry['groupId'] = 'I',
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId });
  };

  const place = (geometry: THREE.BufferGeometry, at: Vec2Like, z: number, mat: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(at.x, at.y, z);
    group.add(mesh);
    return mesh;
  };

  const hardware: HardwareSpec[] = [];
  /** 판 면 face에 압입한 고정 스터드와, 맨 위 휠(층 slot)을 막는 와셔. */
  const pivot = (owner: string, at: Vec2Like, face: number, slot: number): void => {
    const end = slot + HAND_WHEEL_THICKNESS + 0.01;
    hardware.push(
      ...studAxles({ [owner]: at }, face, end + 0.1, DIAL_STUD_RADIUS, false), ...stopWashers({ [owner]: at }, end),
    );
  };

  const buildSet = (key: SetKey): DifferentialAssembly => {
    const set = RESERVE_SETS[key];
    const { id, nameKo, center, slots, winding, output } = set;
    const at = (slot: number): number => midZ(slot, 1);
    const ex = (lift: number): [number, number, number] => [center.x * 0.35, center.y * 0.35, lift];

    const sun = place(sunGeometry(set), center, at(slots.sun), mats.wheel);
    add(`${id}Sun`, sun, `${nameKo} 태양 휠`,
      '감는 쪽 피니언이 돌리는 큰 휠에 10날 태양 피니언이 한 몸으로 달렸다. 태엽을 감은 만큼만 돈다.', ex(6));
    const ring = place(ringGeometry(set), center, at(slots.mesh), mats.wheel);
    add(`${id}Ring`, ring, `${nameKo} 링 기어`,
      '안쪽 30날로 유성 넷을 감싸고, 바깥 이로 배럴의 푸는 쪽에서 회전을 받는 컵 모양 기어다. 태엽이 풀린 만큼만 돈다.', ex(3));
    const carrier = new THREE.Group();
    carrier.position.set(center.x, center.y, at(slots.carrier));
    carrier.add(new THREE.Mesh(carrierGeometry(set), mats.steelWheel));
    const planets = Array.from({ length: PLANET_COUNT }, (_, k) => {
      const a = planetAzimuth(k);
      const planet = new THREE.Mesh(plainGear(PR_TEETH.planet, PLANET_PIN_RADIUS + 0.02), mats.pinion);
      planet.position.set(PR_PLANET_ORBIT * Math.cos(a), PR_PLANET_ORBIT * Math.sin(a), slots.mesh - slots.carrier);
      carrier.add(planet);
      return planet;
    });
    group.add(carrier);
    add(`${id}Carrier`, carrier, `${nameKo} 유성 캐리어`,
      '태양과 링 사이에서 구르는 유성 기어 넷을 단 휠이다. 감은 각에서 푼 각을 뺀 만큼 돌아 남은 태엽을 바늘로 보낸다.',
      ex(slots.carrier < slots.mesh ? 0 : 9));
    const pinion = (side: 'winding' | 'output'): THREE.Mesh => place(pinionGeometry(key, side), set[side], at(set[side].slot), mats.pinion);
    const windingPinion = pinion('winding');
    add(`${id}WindingPinion`, windingPinion, `${nameKo} 감기 피니언`, winding.description, [winding.x * 0.35, winding.y * 0.35, 6]);
    const outputPinion = pinion('output');
    add(`${id}OutputPinion`, outputPinion, `${nameKo} 풀림 피니언`, output.description, [output.x * 0.35, output.y * 0.35, 4]);
    pivot(`${id}Sun`, center, set.face, Math.max(slots.sun, slots.carrier));
    return { sun, carrier, planets, ring, winding: windingPinion, output: outputPinion };
  };
  const sets = { movement: buildSet('movement'), striking: buildSet('striking'), alarm: buildSet('alarm') };

  const I = MOVEMENT_IDLER;
  const movementIdler = place(mergeSolids([
    handWheelGeometry(I.teethIn, STUD_BORE), lifted(handWheelGeometry(I.teethOut, STUD_BORE), I.slotOut - I.slotIn),
    tube(STUD_BORE, SLEEVE_RADIUS, RESERVE_SETS.movement.face + 0.02 - midZ(I.slotIn, 1), 0),
  ]), I, midZ(I.slotIn, 1), mats.wheel);
  add('prMovementIdler', movementIdler, '무브먼트 PR 이륜',
    '배럴 2의 푸는 쪽 피니언이 돌리는 84날 휠과, 링에 물리는 36날 피니언이 한 몸인 이륜이다.', [I.x * 0.35, I.y * 0.35, 5]);
  pivot('prMovementIdler', I, RESERVE_SETS.movement.face, I.slotIn);

  // ── 크라운 위치 인디케이터 캠 ──────────────────────────────────────────
  // 원판과 그 위에 얹힌 포인터가 아버(Z축) 둘레로 함께 돈다.
  const crownCamBore = arborBore({ arborRadius: CROWN_CAM_STUD_RADIUS });
  const crownCam = new THREE.Mesh(
    camGeometry(() => CROWN_CAM_RADIUS, PR_THICKNESS, crownCamBore, detailSteps(48, 24)), mats.polishedSteel,
  );
  const pointer = new THREE.Mesh(
    armGeometry(CROWN_CAM_RADIUS * 1.3, 0.5, PR_THICKNESS, PIVOT_EYE_RADIUS, crownCamBore).rotateZ(Math.PI / 2), mats.bluedSteel,
  );
  pointer.position.z = PR_THICKNESS;
  crownCam.add(pointer);
  crownCam.position.set(CROWN_CAM_POS.x, CROWN_CAM_POS.y, CROWN_CAM_Z);
  group.add(crownCam);
  add('crownPositionCam', crownCam, '크라운 위치 인디케이터 캠',
    '키리스 웍스의 크라운 위치(감기/시간조정)를 패널 표시와 같은 상태로 가리키는 캠이다.',
    [CROWN_CAM_POS.x * 0.3, CROWN_CAM_POS.y * 0.3, 8]);

  // ── 인카블록 완충 지지 2개 (탈진기 그룹 A) ────────────────────────────
  const incTop = incablocMesh(mats);
  incTop.position.set(0, 0, INCABLOC_LOCAL_Z);
  tourbillonGroup.add(incTop);
  add('incablocTop', incTop, '인카블록 완충 지지(상)',
    '투르비용 밸런스 축 상단의 충격 완충 지지대다. 리라 스프링이 캡 주얼을 눌러 낙하 충격을 흡수한다.',
    [0, 0, 20], 'A');

  const incBottom = incablocMesh(mats);
  incBottom.position.set(0, 0, -INCABLOC_LOCAL_Z);
  tourbillonGroup.add(incBottom);
  add('incablocBottom', incBottom, '인카블록 완충 지지(하)',
    '투르비용 밸런스 축 하단의 충격 완충 지지대다. 상단과 대칭으로 축 양끝을 보호한다.',
    [0, 0, -8], 'A');

  hardware.push(...studAxles(
    { crownPositionCam: CROWN_CAM_POS }, BRIDGE_FACES.keylessBridge[0], CROWN_CAM_Z - PR_THICKNESS / 2 - 0.02, CROWN_CAM_STUD_RADIUS,
  ));

  return { group, parts, sets, movementIdler, crownCam, hardware };
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 그래프 배선 + 되읽기
// ────────────────────────────────────────────────────────────────────────────

export const PR_IDS = {
  movementCarrier: 'prMovementCarrierA', strikingCarrier: 'prStrikingCarrierA', alarmCarrier: 'prAlarmCarrierA',
  crownCam: 'prCrownCam',
} as const;
const CARRIER_IDS: Readonly<Record<SetKey, string>> = {
  movement: PR_IDS.movementCarrier, striking: PR_IDS.strikingCarrier, alarm: PR_IDS.alarmCarrier,
};

/** 파워리저브 차동 3세트 + 크라운 캠을 그래프에 얹는다. 배럴 2의 대기어(barrelWheelB)가 먼저 등록돼 있어야 한다. */
export function registerPowerReserve(graph: MechanismGraph, handle: PowerReserveHandle): void {
  /** driverId의 피니언이 driven 축의 휠을 돌리는 물림 하나. */
  const mesh = (
    id: string, driverId: string, driver: Vec2Like, driverTeeth: number, driven: Vec2Like, teeth: number, object: THREE.Object3D,
  ): void => {
    graph.add(new GearNode({ id, driverId, driverTeeth, teeth, theta: angleBetween(driver, driven), object }));
  };
  const node = (key: SetKey, name: string): string => `${RESERVE_SETS[key].id}${name}A`;
  const { movement, striking, alarm } = handle.sets;
  const t = KEYLESS_TEETH;

  // 감는 쪽: 무브먼트는 배럴 아버에, 타격·알람은 감기 휠의 아버에 박혀 있다.
  graph.add(new BarrelAngleNode(node('movement', 'Winding'), 'movementWound', movement.winding));
  graph.add(new BarrelAngleNode('prStrikingRatchetA', 'strikingWound'));
  mesh(
    node('striking', 'Winding'), 'prStrikingRatchetA', KEYLESS_POS.strikingRatchetWheel, t.strikingRatchetWheel,
    KEYLESS_POS.strikingWindingWheel2, t.strikingWindingWheel2, striking.winding,
  );
  graph.add(new BarrelAngleNode('prAlarmRatchetA', 'alarmWound'));
  mesh(
    node('alarm', 'Winding'), 'prAlarmRatchetA', KEYLESS_POS.alarmRatchetWheel, t.alarmRatchetWheel,
    KEYLESS_POS.alarmWindingWheel, t.alarmWindingWheelPinion, alarm.winding,
  );
  // 푸는 쪽: 무브먼트는 대기어에, 타격·알람은 힘을 내는 배럴 아버에 박혀 있다.
  graph.add(new GearNode({
    id: node('movement', 'Output'), driverId: 'barrelWheelB', driverTeeth: 1, teeth: 1, coaxial: true, object: movement.output,
  }));
  graph.add(new BarrelAngleNode(node('striking', 'Output'), 'strikingOut', striking.output));
  graph.add(new BarrelAngleNode(node('alarm', 'Output'), 'alarmOut', alarm.output));

  for (const key of SET_KEYS) {
    const { center, teeth, winding, output } = RESERVE_SETS[key];
    const body = handle.sets[key];
    mesh(node(key, 'Sun'), node(key, 'Winding'), winding, winding.teeth, center, teeth.sun, body.sun);
    if (key === 'movement') {
      const I = MOVEMENT_IDLER;
      mesh(node(key, 'Idler'), node(key, 'Output'), output, output.teeth, I, I.teethIn, handle.movementIdler);
      mesh(node(key, 'Ring'), node(key, 'Idler'), I, I.teethOut, center, teeth.ring, body.ring);
    } else {
      mesh(node(key, 'Ring'), node(key, 'Output'), output, output.teeth, center, teeth.ring, body.ring);
    }
    graph.add(new DifferentialNode({
      id: CARRIER_IDS[key], inputA: node(key, 'Sun'), inputB: node(key, 'Ring'), weightA: SUN_WEIGHT, weightB: 1 - SUN_WEIGHT, object: body.carrier,
    }));
    graph.add(new PlanetNode(node(key, 'Planets'), node(key, 'Sun'), CARRIER_IDS[key], body.planets));
  }

  graph.add(new StateLeverNode({
    id: PR_IDS.crownCam, key: 'crownPosition',
    angles: { winding: 0, setting: Math.PI * 0.42 } satisfies Record<CrownPosition, number>,
    object: handle.crownCam,
  }));
}

export type PowerReserveReadout = Record<SetKey, number>;

/** 캐리어 셋의 각(rad). */
export function readCarriers(out: ReadonlyMap<string, number>): Record<SetKey, number> {
  const at = (key: SetKey): number => out.get(CARRIER_IDS[key]) ?? 0;
  return { movement: at('movement'), striking: at('striking'), alarm: at('alarm') };
}

/** 캐리어의 각 → 남은 태엽 비율(0~1). full은 세 배럴이 가득 감겼을 때의 캐리어 각이다. */
export function readPowerReserve(out: ReadonlyMap<string, number>, full: Record<SetKey, number>): PowerReserveReadout {
  const now = readCarriers(out);
  const level = (key: SetKey): number => 1 + (now[key] - full[key]) / CARRIER_SPAN[key];
  return { movement: level('movement'), striking: level('striking'), alarm: level('alarm') };
}
