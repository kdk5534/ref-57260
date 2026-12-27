// 캐논 피니언 → 미닛 휠/피니언 → 아워 휠로 12:1을 만들어 분침·시침을 구동하는 모션 웍스 기구 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import { jewelSeatZ } from '../hardware';
import { arborJewels, arborBore, CENTER_ARBOR_RADIUS, FRONT_PLATE_OUTER_Z, type HardwareSpec } from './hardware';
import { MechanismGraph, SourceNode, GearNode, meshedAngle, rational } from '../graph';
import type { PartEntry } from '../assembly';

/** 모션 웍스 공통 모듈(mm). 잇수 × M / 2 = 피치 반지름. */
export const MOTION_WORKS_MODULE = 0.5;

/**
 * 잇수.
 * 캐논 12→미닛 휠 36(3:1), 미닛 피니언 10→아워 휠 40(4:1)은 12:1은 맞지만
 * 12+36=48 ≠ 10+40=50이라 같은 모듈에서 축간거리가 어긋난다(실물은 두 물림의 모듈을 달리해 맞춘다).
 * 여기서는 모듈을 하나로 통일하려고 캐논 10→미닛 휠 30(3:1), 미닛 피니언 8→아워 휠 32(4:1)을 골랐다.
 * 10+30 = 8+32 = 40이라 두 물림의 축간거리가 20M으로 같고, 곱은 그대로 3×4 = 12이다.
 */
export const MOTION_WORKS_TEETH = {
  cannonPinion: 10,
  minuteWheel: 30,
  minutePinion: 8,
  hourWheel: 32,
} as const;

/** 센터 아버(캐논 피니언·아워 휠 동축) 위치. */
export const MOTION_WORKS_CENTER = new THREE.Vector2(0, 0);
/** 미닛 휠/피니언 아버 위치. 앞 다이얼의 장식 투시창(0,10) 바로 아래다. */
export const MOTION_WORKS_MINUTE_ARBOR = new THREE.Vector2(0, 10);

/**
 * z 배치(mm). 앞 메인 플레이트 상단 14.8과 앞 다이얼 하단 16.65 사이의 다이얼 쪽 층이다.
 * 실물 모션 웍스도 메인 플레이트와 다이얼 사이에 놓인다.
 */
export const MOTION_WORKS_Z = {
  hourWheel: 15.35,
  minutePinion: 15.6,
  cannonPinion: 15.7,
  minuteWheel: 16.05,
} as const;

/** 그래프 노드 id. */
export const MOTION_WORKS_IDS = {
  cannonPinion: 'cannonPinion',
  minuteWheel: 'minuteWheel',
  minutePinion: 'minutePinion',
  hourWheel: 'hourWheel',
} as const;

/** 캐논 피니언 → 미닛 휠 중심선 방향각(rad). */
const THETA_TO_MINUTE = Math.atan2(
  MOTION_WORKS_MINUTE_ARBOR.y - MOTION_WORKS_CENTER.y,
  MOTION_WORKS_MINUTE_ARBOR.x - MOTION_WORKS_CENTER.x,
);
/** 미닛 피니언 → 아워 휠 중심선 방향각(rad). */
const THETA_TO_HOUR = Math.atan2(
  MOTION_WORKS_CENTER.y - MOTION_WORKS_MINUTE_ARBOR.y,
  MOTION_WORKS_CENTER.x - MOTION_WORKS_MINUTE_ARBOR.x,
);

/**
 * 캐논 피니언 각도 0(= 정각 12시)일 때 아워 휠이 갖는 각도(rad).
 * meshedAngle의 치아 위상 항 때문에 0이 아니므로, 시침을 아워 휠 파이프에 끼울 때
 * 이 값만큼 되돌려 끼운다(실물에서 시침을 손으로 맞춰 끼우는 것과 같다).
 */
export const HOUR_WHEEL_PHASE = meshedAngle(
  meshedAngle(0, MOTION_WORKS_TEETH.cannonPinion, MOTION_WORKS_TEETH.minuteWheel, THETA_TO_MINUTE),
  MOTION_WORKS_TEETH.minutePinion, MOTION_WORKS_TEETH.hourWheel, THETA_TO_HOUR,
);

/** 모션 웍스 총 감속비(캐논 피니언 회전수 / 아워 휠 회전수). 정확히 12이어야 한다. */
export function motionWorksRatio(): number {
  const t = MOTION_WORKS_TEETH;
  return (t.minuteWheel / t.cannonPinion) * (t.hourWheel / t.minutePinion);
}

/** 레귤레이터 분침·시침 회전각(rad). mesh.rotation.z에 그대로 넣는다. */
export interface HandAngles {
  minuteRad: number;
  hourRad: number;
}

export interface MotionWorksHandle {
  /** 부품 4개를 담은 그룹. assembly가 무브먼트 그룹에 add한다. */
  group: THREE.Group;
  /** 분해/라벨용 PartEntry 목록. */
  parts: PartEntry[];
  cannonPinion: THREE.Mesh;
  minuteWheel: THREE.Mesh;
  minutePinion: THREE.Mesh;
  hourWheel: THREE.Mesh;
  /** 회전 아버(센터·미닛)와 상하 보석. assembly가 하드웨어 레지스트리에 넘긴다. */
  hardware: HardwareSpec[];
}

/**
 * 모션 웍스 층 z 띠(앞 플레이트 상단 14.8 ~ 앞 다이얼 하단 16.65, P2 노트). top은 다이얼 쪽 피벗 끝 자리다:
 * 보석 없이 피벗(끝 +0.06)만 두어 다이얼 밑면에서 0.02 떨어지고, 축 끝 유격은 다이얼이 막는다.
 * bottom은 앞 플레이트 바깥 면에 박힌 미닛 휠 아버 보석이다.
 */
export const MOTION_WORKS_Z_BAND = { top: 16.57, bottom: jewelSeatZ(FRONT_PLATE_OUTER_Z, 1, 1.0) } as const;

function makeGear(
  teeth: number, thickness: number, mat: THREE.Material,
  opts: { spokes?: number; bore?: number } = {},
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module: MOTION_WORKS_MODULE,
    teeth,
    thickness,
    boreRadius: opts.bore ?? 0,
    spokes: opts.spokes ?? 0,
  }), mat);
}

/** 모션 웍스 부품을 만들어 배치한다. 그래프 배선은 registerMotionWorks가 맡는다. */
export function buildMotionWorks(mats: WatchMaterials): MotionWorksHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const c = MOTION_WORKS_CENTER;
  const m = MOTION_WORKS_MINUTE_ARBOR;
  // 아버에 끼우는 휠·피니언의 보어(아래 arborJewels와 같은 축 길이).
  const bore = arborBore({ span: MOTION_WORKS_Z_BAND.top - MOTION_WORKS_Z_BAND.bottom });

  // 캐논 피니언: 센터 휠 아버(assembly.ts가 트레인 브릿지에서 여기까지 세운다)에 마찰 결합되는 긴 피니언. 분침을 직접 물고 돈다.
  const cannonPinion = makeGear(MOTION_WORKS_TEETH.cannonPinion, 1.6, mats.pinion, { bore: arborBore({ arborRadius: CENTER_ARBOR_RADIUS }) });
  cannonPinion.position.set(c.x, c.y, MOTION_WORKS_Z.cannonPinion);

  // 아워 휠: 캐논 피니언 파이프에 동축으로 끼워지는 링 휠. 보어가 캐논 피니언 이끝보다 커야 한다.
  const hourWheel = makeGear(MOTION_WORKS_TEETH.hourWheel, 0.55, mats.wheel, { spokes: 4, bore: 3.2 });
  hourWheel.position.set(c.x, c.y, MOTION_WORKS_Z.hourWheel);

  const minuteWheel = makeGear(MOTION_WORKS_TEETH.minuteWheel, 0.55, mats.wheel, { spokes: 4, bore });
  minuteWheel.position.set(m.x, m.y, MOTION_WORKS_Z.minuteWheel);

  const minutePinion = makeGear(MOTION_WORKS_TEETH.minutePinion, 1.3, mats.pinion, { bore });
  minutePinion.position.set(m.x, m.y, MOTION_WORKS_Z.minutePinion);

  group.add(cannonPinion, hourWheel, minuteWheel, minutePinion);

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'A' });
  };

  add(MOTION_WORKS_IDS.cannonPinion, cannonPinion, '캐논 피니언',
    '센터 휠 아버에 마찰 결합된 10날 피니언이다. 1시간에 한 바퀴 돌며 분침을 직접 구동하고, 시각을 맞출 때는 아버 위에서 미끄러진다.',
    [0, 0, 14]);
  add(MOTION_WORKS_IDS.minuteWheel, minuteWheel, '미닛 휠',
    '캐논 피니언에 맞물리는 30날 휠이다. 여기서 3분의 1로 감속된다.', [0, 8, 12]);
  add(MOTION_WORKS_IDS.minutePinion, minutePinion, '미닛 피니언',
    '미닛 휠과 동축인 8날 피니언이다. 아워 휠을 밀어 다시 4분의 1로 감속한다.', [0, 12, 10]);
  add(MOTION_WORKS_IDS.hourWheel, hourWheel, '아워 휠',
    '캐논 피니언 파이프에 동축으로 끼워진 32날 휠이다. 12시간에 한 바퀴 돌며 시침을 구동한다.', [0, -6, 12]);

  // 미닛 휠·피니언 아버와 아래 보석. 다이얼 쪽 끝은 피벗만 둔다. 캐논 피니언과 아워 휠은 센터 아버가 싣는다.
  const hardware = arborJewels(
    { [MOTION_WORKS_IDS.minuteWheel]: m }, MOTION_WORKS_Z_BAND.top, MOTION_WORKS_Z_BAND.bottom,
  ).map((s) => ({ ...s, top: false as const, bottom: { mount: 'frontPlate' } }));

  return { group, parts, cannonPinion, minuteWheel, minutePinion, hourWheel, hardware };
}

/**
 * 모션 웍스를 그래프에 배선한다.
 * 캐논 피니언이 센터 아버(=센터 휠) 위에서 1시간 1회전하는 구동원이고, 나머지는 잇수비로 이어진다.
 * 소스의 반복 주기는 잇수비에서 자동 산출된다(현 구성 12시간).
 */
export function registerMotionWorks(graph: MechanismGraph, handle: MotionWorksHandle): void {
  const t = MOTION_WORKS_TEETH;
  const ids = MOTION_WORKS_IDS;

  graph.add(new SourceNode({
    id: ids.cannonPinion,
    turnsPerHour: rational(-1, 1),
    object: handle.cannonPinion,
  }));
  graph.add(new GearNode({
    id: ids.minuteWheel,
    driverId: ids.cannonPinion,
    driverTeeth: t.cannonPinion,
    teeth: t.minuteWheel,
    theta: THETA_TO_MINUTE,
    object: handle.minuteWheel,
  }));
  graph.add(new GearNode({
    id: ids.minutePinion,
    driverId: ids.minuteWheel,
    driverTeeth: t.minuteWheel,
    teeth: t.minutePinion,
    coaxial: true,
    object: handle.minutePinion,
  }));
  graph.add(new GearNode({
    id: ids.hourWheel,
    driverId: ids.minutePinion,
    driverTeeth: t.minutePinion,
    teeth: t.hourWheel,
    theta: THETA_TO_HOUR,
    object: handle.hourWheel,
  }));

  const source = graph.node(ids.cannonPinion) as SourceNode;
  source.setPeriodHours(graph.autoPeriodHours(ids.cannonPinion));
}

/**
 * 모션 웍스 전용 그래프를 만든다.
 * 트레인 그래프와 분리한 이유는 시간 기준이 달라서다 — 트레인은 에폭 UTC(위상이 표시와 무관),
 * 모션 웍스는 오너 도시 벽시계여야 바늘이 가리키는 시각이 맞는다.
 */
export function buildMotionWorksGraph(handle: MotionWorksHandle): MechanismGraph {
  const graph = new MechanismGraph();
  registerMotionWorks(graph, handle);
  return graph;
}

/**
 * 벽시계 시/분/초를 모션 웍스 구동에 쓸 에폭 상대 밀리초로 바꾼다.
 * 밀리초는 버린다 — 기존 분침이 초 단위로만 움직였으므로 표시를 그대로 유지하기 위해서다.
 */
export function wallClockDriveMs(hour: number, minute: number, second: number): number {
  return (hour * 3600 + minute * 60 + second) * 1000;
}

/**
 * 그래프 출력에서 레귤레이터 분침·시침 각도를 뽑는다.
 * 분침은 캐논 피니언에 직접 물리므로 그대로 쓰고, 시침은 아워 휠의 치아 위상만큼 되돌린다.
 */
export function handAnglesFrom(out: ReadonlyMap<string, number>): HandAngles {
  const cannon = out.get(MOTION_WORKS_IDS.cannonPinion);
  const hour = out.get(MOTION_WORKS_IDS.hourWheel);
  if (cannon === undefined || hour === undefined) {
    throw new Error('motionWorks: 그래프 출력에 캐논 피니언/아워 휠 값이 없다');
  }
  return { minuteRad: cannon, hourRad: hour - HOUR_WHEEL_PHASE };
}
