// 유성 차동 3세트(무브먼트·타격·알람 파워리저브)와 크라운 위치 인디케이터 캠, 인카블록 완충 장치를 조립하는 모듈(그룹 I).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import { armGeometry, camGeometry, detailSteps, PIVOT_EYE_RADIUS } from '../../geometry/flatPart';
import {
  DifferentialNode, StateLeverNode, MechanismGraph,
  type EvalContext, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import type { CrownPosition } from '../../core/timeEngine';
import { arborJewels, arborBore, BARREL_BRIDGE_FACE_Z, type HardwareSpec } from './hardware';
import { jewelSeatZ } from '../hardware';

const TWO_PI = Math.PI * 2;

function polar(cx: number, cy: number, r: number, deg: number): THREE.Vector2 {
  const a = (deg * Math.PI) / 180;
  return new THREE.Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a));
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 감김/풀림 누적각 드라이버 — 링 출력이 항상 timeEngine 리저브 비율과 같아지도록 설계했다.
// ────────────────────────────────────────────────────────────────────────────

/**
 * 리저브 비율 1.0(만충)이 링 기어 한 바퀴(2π)가 되도록 잡은 스케일.
 * 태양 각도를 2·SCALE·level0에서 시작해 감길 때마다 2·SCALE·Δ만큼, 풀릴 때마다 유성 캐리어 각도가
 * 2·SCALE·|Δ|만큼 누적되게 하면 (태양−캐리어)/2 = SCALE·level이 항상 성립한다(부동소수 오차 제외).
 */
export const PR_ANGLE_PER_LEVEL = TWO_PI;

/**
 * 배럴 리저브 비율(0~1)의 프레임 간 변화를 관찰해 "감기 입력(태양)"과 "풀림 입력(유성 캐리어)"
 * 누적각을 만드는 드라이버. 그 자체는 시간의 순수 함수가 아니라 지난 프레임 대비 델타를 쌓는
 * 관찰자다(소네리/리피터 구동기와 같은 성격) — 늘어난 만큼만 감기 쪽에, 줄어든 만큼만 풀림 쪽에 더한다.
 */
export class PowerReserveDriver {
  private prevLevel: number;
  private windAngle: number;
  private unwindAngle = 0;

  constructor(initialLevel: number) {
    this.windAngle = 2 * PR_ANGLE_PER_LEVEL * initialLevel;
    // 생성 시점부터 기준선을 잡아둬야 "생성 직후 첫 sample() 호출"에서도 그 사이 변화(예:
    // 생성자 호출과 첫 프레임 사이에 이미 진행된 tick)를 델타로 반영한다. NaN 기준선을 쓰면
    // 첫 호출이 무조건 스킵돼 그 프레임의 표시가 한 박자 밀린다.
    this.prevLevel = initialLevel;
  }

  /** 이번 프레임의 {감기 누적각, 풀림 누적각}. */
  sample(level: number): { wind: number; unwind: number } {
    const delta = level - this.prevLevel;
    if (delta > 0) this.windAngle += delta * 2 * PR_ANGLE_PER_LEVEL;
    else if (delta < 0) this.unwindAngle += -delta * 2 * PR_ANGLE_PER_LEVEL;
    this.prevLevel = level;
    return { wind: this.windAngle, unwind: this.unwindAngle };
  }
}

/** 그래프 state에 실을 3배럴 감기/풀림 누적각. */
export interface PowerReserveState {
  movementWind: number; movementUnwind: number;
  strikingWind: number; strikingUnwind: number;
  alarmWind: number; alarmUnwind: number;
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 노드 — state에서 누적각을 그대로 읽어 태양/캐리어 메시에 반영하는 값 노드 + 유성 자전.
// ────────────────────────────────────────────────────────────────────────────

/** ctx.state.powerReserve[key]를 그대로 돌려주는 값 노드(태양 기어·유성 캐리어 공용). */
class ReserveValueNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  private readonly key: keyof PowerReserveState;

  constructor(o: { id: string; key: keyof PowerReserveState; object?: THREE.Object3D }) {
    this.id = o.id;
    this.key = o.key;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const s = ctx.state.powerReserve as PowerReserveState | undefined;
    return s ? s[this.key] : 0;
  }
}

/**
 * 유성 자전(장식용 근사). 태양·캐리어 각도에서 "캐리어 대비 상대 회전 × 잇수비"로 유성이
 * 제자리에서도 도는 것처럼 보이게 한다. 링은 이 값에 관여하지 않는(0.5/-0.5 차동은 그대로) 순수 장식이다.
 */
class PlanetSpinNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  private readonly sunId: string;
  private readonly carrierId: string;
  private readonly ratio: number;
  private readonly objects: readonly THREE.Object3D[];

  constructor(o: {
    id: string; sunId: string; carrierId: string; ratio: number; objects: readonly THREE.Object3D[];
  }) {
    this.id = o.id;
    this.sunId = o.sunId;
    this.carrierId = o.carrierId;
    this.ratio = o.ratio;
    this.objects = o.objects;
    this.inputs = [o.sunId, o.carrierId];
  }

  evaluate(ctx: EvalContext): number {
    const sun = ctx.out.get(this.sunId) ?? 0;
    const carrier = ctx.out.get(this.carrierId) ?? 0;
    const spin = (sun - carrier) * this.ratio;
    for (const obj of this.objects) obj.rotation.z = spin;
    return spin;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 지오메트리 — 태양 + 유성 3개 + 링(보어를 낸 외치 원판으로 근사, P4 날짜 링과 같은 방식).
// ────────────────────────────────────────────────────────────────────────────

export const PR_MODULE = 0.22;
export const PR_TEETH = { sun: 8, planet: 10, ring: 40 } as const;
const PLANET_COUNT = 3;

function gearMesh(teeth: number, thickness: number, mat: THREE.Material, bore = 0): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({ module: PR_MODULE, teeth, thickness, boreRadius: bore }), mat);
}

const PITCH = (teeth: number): number => (PR_MODULE * teeth) / 2;
export const PR_CARRIER_RADIUS = PITCH(PR_TEETH.sun) + PITCH(PR_TEETH.planet);
export const PR_RING_TIP_RADIUS = PITCH(PR_TEETH.ring) + PR_MODULE;
/** 배치/겹침 테스트가 쓰는 차동 세트 하나의 바깥 반지름(mm). */
export const PR_OUTER_RADIUS = PR_RING_TIP_RADIUS;

export interface DifferentialAssembly {
  group: THREE.Group;
  sun: THREE.Mesh;
  carrier: THREE.Group;
  planetSpinGroups: THREE.Object3D[];
  ring: THREE.Mesh;
}

function buildDifferential(mats: WatchMaterials, thickness: number): DifferentialAssembly {
  const group = new THREE.Group();

  // 태양 기어는 스택을 꿰는 아버(buildPowerReserve의 hardware)에 끼운다.
  const sun = gearMesh(PR_TEETH.sun, thickness, mats.pinion, arborBore({ r: PR_JEWEL_RADIUS }));
  sun.position.z = PR_Z.sun - PR_Z.carrier;
  group.add(sun);

  const carrier = new THREE.Group();
  const planetSpinGroups: THREE.Object3D[] = [];
  for (let i = 0; i < PLANET_COUNT; i += 1) {
    const p = polar(0, 0, PR_CARRIER_RADIUS, (i * 360) / PLANET_COUNT);
    const spinGroup = new THREE.Group();
    const planet = gearMesh(PR_TEETH.planet, thickness, mats.pinion, 0.25);
    spinGroup.add(planet);
    spinGroup.position.set(p.x, p.y, 0);
    carrier.add(spinGroup);
    planetSpinGroups.push(spinGroup);
  }
  group.add(carrier);

  const ringBore = PR_CARRIER_RADIUS + PITCH(PR_TEETH.planet) + 0.35;
  const ring = gearMesh(PR_TEETH.ring, thickness, mats.wheel, ringBore);
  ring.position.z = PR_Z.ring - PR_Z.carrier;
  group.add(ring);

  return { group, sun, carrier, planetSpinGroups, ring };
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 배치 — 배럴 브릿지 윗면(9.55)과 표시 휠 밑면(10.30) 사이. 아버 아래 보석이 배럴 브릿지에 박힌다. 허브(원점 반지름 8.75)와
//    투르비용(0,−19, 여유 5)을 피하고, 무브먼트 세트는 분 랙·팔레트 쪽을 비우려고 10° 위로 올렸다(Q8f).
// ────────────────────────────────────────────────────────────────────────────

export const PR_Z = { sun: 9.72, carrier: 9.90, ring: 10.08 } as const;
const PR_THICKNESS = 0.16;
/** 차동 아버의 보석 반지름과 위 끝 z(mm). */
const PR_JEWEL_RADIUS = 0.6;
const PR_ARBOR_TOP_Z = 10.33;
/** 무브먼트 세트는 히브리 휠(밑면 10.30) 밑이라 위 보석이 들어갈 자리가 없다 — 아버가 링 바로 위에서 끝난다. */
const PR_MOVEMENT_ARBOR_TOP_Z = 10.24;

export const PR_CENTERS = {
  movement: polar(0, 0, 22, 10),
  striking: polar(0, 0, 22, 45),
  alarm: polar(0, 0, 22, 125),
} as const;

/**
 * 크라운 위치 인디케이터 캠 좌표와 z. 밴드의 크라운 위치 창(70°) 바로 안쪽, 키리스 레버 층(z 1.25)과 배럴 브릿지(7.91)
 * 사이의 빈 층이다.
 */
const CROWN_CAM_POS = polar(0, 0, 32, 70);
const CROWN_CAM_Z = 3.2;
const CROWN_CAM_RADIUS = 2.4;
/** 크라운 캠 아버의 위아래 보석 중심이 캠에서 떨어진 거리(mm). */
const CROWN_CAM_JEWEL_GAP = 0.9;

/**
 * 인카블록 완충 지지 2개. 투르비용 안쪽 케이지의 받침 그룹(TourbillonHandle.incablocMount, 배율 0.5) 로컬 z 상/하로,
 * 밸런스 스태프 양 끝 피벗이 닿는 프레임 안쪽 면 자리다. 그룹은 A(탈진기)로 등록한다.
 */
const INCABLOC_LOCAL_Z = 5.0;

export interface PowerReserveHandle {
  group: THREE.Group;
  parts: PartEntry[];
  movement: DifferentialAssembly;
  striking: DifferentialAssembly;
  alarm: DifferentialAssembly;
  crownCam: THREE.Mesh;
  /** 회전 아버 4개(차동 3세트 + 크라운 캠)와 상하 보석. */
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

  const mount = (
    id: string, spec: { center: THREE.Vector2; nameKo: string; desc: string },
  ): DifferentialAssembly => {
    const diff = buildDifferential(mats, PR_THICKNESS);
    diff.group.position.set(spec.center.x, spec.center.y, PR_Z.carrier);
    group.add(diff.group);
    add(`${id}Sun`, diff.sun, `${spec.nameKo} 태양 기어`,
      `${spec.desc} 감기(래칫) 쪽 누적 회전을 받는 태양 기어다.`, [spec.center.x * 0.3, spec.center.y * 0.3, 8]);
    add(`${id}Carrier`, diff.carrier, `${spec.nameKo} 유성 캐리어`,
      `${spec.desc} 배럴이 풀리는 쪽 누적 회전을 받는 유성 캐리어다. 유성 기어 3개를 물고 있다.`,
      [spec.center.x * 0.35, spec.center.y * 0.35, 9]);
    add(`${id}Ring`, diff.ring, `${spec.nameKo} 링 기어`,
      `${spec.desc} (감기−풀림)/2가 그대로 나오는 출력 링 기어다. 이 각도가 파워리저브 표시의 단일 출처다.`,
      [spec.center.x * 0.4, spec.center.y * 0.4, 10]);
    return diff;
  };

  const movement = mount('prMovement', {
    center: PR_CENTERS.movement, nameKo: '무브먼트 PR 차동', desc: '트윈 배럴 파워리저브 유성 차동 세트.',
  });
  const striking = mount('prStriking', {
    center: PR_CENTERS.striking, nameKo: '타격 PR 차동', desc: '타격 배럴 파워리저브 유성 차동 세트.',
  });
  const alarm = mount('prAlarm', {
    center: PR_CENTERS.alarm, nameKo: '알람 PR 차동', desc: '알람 배럴 파워리저브 유성 차동 세트.',
  });

  // ── 크라운 위치 인디케이터 캠 ──────────────────────────────────────────
  // 원판과 그 위에 얹힌 포인터가 아버(Z축) 둘레로 함께 돈다.
  const crownCamBore = arborBore({ span: 2 * CROWN_CAM_JEWEL_GAP });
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

  // 회전 아버 4개(차동 3세트 + 크라운 캠)와 상하 보석. 차동 세트는 태양·유성·링이 동축이라
  // 스택 전체를 하나의 아버로 본다. 아래 보석은 배럴 브릿지에 박히고, 위 보석은 자리가 있는 두 세트에만 둔다.
  const prJewelZ = jewelSeatZ(BARREL_BRIDGE_FACE_Z, 1, PR_JEWEL_RADIUS);
  const inBridge = { bottom: { mount: 'barrelBridge' } } as const;
  const hardware: HardwareSpec[] = [
    ...arborJewels(
      { prStrikingSun: PR_CENTERS.striking, prAlarmSun: PR_CENTERS.alarm }, PR_ARBOR_TOP_Z, prJewelZ, { r: PR_JEWEL_RADIUS },
    ).map((s) => ({ ...s, ...inBridge })),
    ...arborJewels({ prMovementSun: PR_CENTERS.movement }, PR_MOVEMENT_ARBOR_TOP_Z, prJewelZ, { r: PR_JEWEL_RADIUS })
      .map((s) => ({ ...s, ...inBridge, top: false as const })),
    ...arborJewels(
      { crownPositionCam: CROWN_CAM_POS }, CROWN_CAM_Z + CROWN_CAM_JEWEL_GAP, CROWN_CAM_Z - CROWN_CAM_JEWEL_GAP,
    ),
  ];

  return { group, parts, movement, striking, alarm, crownCam, hardware };
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 그래프 배선 + 되읽기
// ────────────────────────────────────────────────────────────────────────────

export const PR_IDS = {
  movementSun: 'prMovementSunA', movementCarrier: 'prMovementCarrierA', movementRing: 'prMovementRingA',
  movementSpin: 'prMovementSpinA',
  strikingSun: 'prStrikingSunA', strikingCarrier: 'prStrikingCarrierA', strikingRing: 'prStrikingRingA',
  strikingSpin: 'prStrikingSpinA',
  alarmSun: 'prAlarmSunA', alarmCarrier: 'prAlarmCarrierA', alarmRing: 'prAlarmRingA',
  alarmSpin: 'prAlarmSpinA',
  crownCam: 'prCrownCam',
} as const;

const PLANET_SPIN_RATIO = PR_TEETH.sun / PR_TEETH.planet;

function wireOne(
  graph: MechanismGraph, ids: { sun: string; carrier: string; ring: string; spin: string },
  keys: { wind: keyof PowerReserveState; unwind: keyof PowerReserveState },
  diff: DifferentialAssembly,
): void {
  graph.add(new ReserveValueNode({ id: ids.sun, key: keys.wind, object: diff.sun }));
  graph.add(new ReserveValueNode({ id: ids.carrier, key: keys.unwind, object: diff.carrier }));
  graph.add(new DifferentialNode({ id: ids.ring, inputA: ids.sun, inputB: ids.carrier, object: diff.ring }));
  graph.add(new PlanetSpinNode({
    id: ids.spin, sunId: ids.sun, carrierId: ids.carrier, ratio: PLANET_SPIN_RATIO,
    objects: diff.planetSpinGroups,
  }));
}

/** 파워리저브 차동 3세트 + 크라운 캠을 그래프에 얹는다. */
export function registerPowerReserve(graph: MechanismGraph, handle: PowerReserveHandle): void {
  wireOne(graph, {
    sun: PR_IDS.movementSun, carrier: PR_IDS.movementCarrier, ring: PR_IDS.movementRing, spin: PR_IDS.movementSpin,
  }, { wind: 'movementWind', unwind: 'movementUnwind' }, handle.movement);
  wireOne(graph, {
    sun: PR_IDS.strikingSun, carrier: PR_IDS.strikingCarrier, ring: PR_IDS.strikingRing, spin: PR_IDS.strikingSpin,
  }, { wind: 'strikingWind', unwind: 'strikingUnwind' }, handle.striking);
  wireOne(graph, {
    sun: PR_IDS.alarmSun, carrier: PR_IDS.alarmCarrier, ring: PR_IDS.alarmRing, spin: PR_IDS.alarmSpin,
  }, { wind: 'alarmWind', unwind: 'alarmUnwind' }, handle.alarm);

  graph.add(new StateLeverNode({
    id: PR_IDS.crownCam, key: 'crownPosition',
    angles: { winding: 0, setting: Math.PI * 0.42 } satisfies Record<CrownPosition, number>,
    object: handle.crownCam,
  }));
}

export interface PowerReserveReadout {
  movement: number;
  striking: number;
  alarm: number;
}

/** 링 기어 각도 → 리저브 비율(0~1). timeEngine 리저브와 같은 스케일이다. */
export function readPowerReserve(out: ReadonlyMap<string, number>): PowerReserveReadout {
  const level = (id: string): number => (out.get(id) ?? 0) / PR_ANGLE_PER_LEVEL;
  return {
    movement: level(PR_IDS.movementRing),
    striking: level(PR_IDS.strikingRing),
    alarm: level(PR_IDS.alarmRing),
  };
}
