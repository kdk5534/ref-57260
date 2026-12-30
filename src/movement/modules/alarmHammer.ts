// 단일 공 알람의 전용 공과, 알람 드럼의 핀에 들려 그 공을 바깥에서 안으로 치는 해머를 조립하는 모듈(그룹 H)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry } from '../../geometry/flatPart';
import { discLoop, loopShape, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { createArcWire } from '../../geometry/parts';
import type { MechanismGraph } from '../graph';
import type { PartEntry } from '../assembly';
import { jewelSeatZ } from '../hardware';
import { ALARM_CONTACTS, ALARM_HAMMER_POS, ALARM_TAIL_THICKNESS, ALARM_TRACK_Z } from './alarmPlan';
import {
  alarmSwingOf, drumTailLoops, hammerBlade, heelLoop, registerHammer, HAMMER_SPRING, type HammerSpringSite,
} from './hammers';
import { arborBore, springPins, BRIDGE_FACES, type HardwareSpec } from './hardware';
import { distance, polar, turn, type Loop, type Pt } from './planarContact';

const DEG = Math.PI / 180;
const AT = ALARM_HAMMER_POS;
/** 해머 아버의 보석 반지름(mm). */
export const ALARM_HAMMER_JEWEL_RADIUS = 0.6;
const BORE = arborBore({ r: ALARM_HAMMER_JEWEL_RADIUS });
/** 해머 브릿지 밑면. 공 블록과 스프링의 핀이 여기 매달린다. */
const FACE = BRIDGE_FACES.hammerBridge[0];

/**
 * 공(mm): 와이어의 반지름, 높이, 단면 반지름과 도는 방위(rad). 해머 브릿지와 알람 트레인 브릿지 사이의 층에서 투르비용을 안에 두고
 * 무브먼트의 절반을 돈다. 뿌리(to)는 해머 브릿지에 매달린 블록에 박혀 있다.
 */
export const ALARM_GONG = { radius: 30.8, z: 2.95, wire: 0.26, from: 105 * DEG, to: 289 * DEG } as const;
/** 공 블록(mm): 와이어 둘레의 살, 나사가 앉는 발의 안쪽 끝 반지름과 두께, 방위 방향의 폭, 발에서 두 나사의 간격. */
const BLOCK = { wall: 0.15, footInner: 28.6, foot: 0.6, width: 2.4, pitch: 1.3 } as const;

/**
 * 해머 몸(mm). 팔은 타종 드럼의 아버 바깥을 돌아 공의 바깥으로 가고, 머리가 와이어를 안쪽으로 친다. gap은 쉬는 머리와 와이어의 틈이다.
 */
const BODY = {
  below: 0.1, above: 0.35, hub: 0.8, width: 0.62, gap: 0.35, headDepth: 1.7, headFrom: -85.7 * DEG, headTo: -82.3 * DEG,
  spine: [[0, 0], [-1, -0.6], [-2.2, -0.85], [-6, -0.95], [-9.1, -0.6]] as readonly Pt[],
} as const;
/** 뒤꿈치의 방위와 두 스프링의 길이, 스프링의 층(mm). */
const SPRING: HammerSpringSite = { heel: 102 * DEG, drive: 5.6, check: 4.7 };
const SPRING_Z = 4.3;

/** 몸의 윤곽(아버가 원점)과 와이어에 닿는 각. */
function bodyOutline(): { loops: Loop[]; touch: number } {
  const wall = ALARM_GONG.radius + ALARM_GONG.wire;
  const arc = (r: number): Pt[] => Array.from({ length: 5 }, (_, i) => polar(r, BODY.headFrom + ((BODY.headTo - BODY.headFrom) * i) / 4));
  const head = [...arc(wall + BODY.gap + BODY.headDepth), ...arc(wall + BODY.gap).reverse()];
  // 머리의 안쪽 면이 와이어 바깥 면에 닿을 때까지 돌린 각.
  const inner = (touch: number): number => Math.min(...head.map((p) => distance([0, 0], turn(p, -touch, AT))));
  let [lo, hi] = [0, 0.2];
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (inner(mid) > wall) lo = mid; else hi = mid;
  }
  return {
    loops: [discLoop([0, 0], BODY.hub), ...pathLoops(BODY.spine, BODY.width), head.map(([x, y]): Pt => [x - AT[0], y - AT[1]])],
    touch: lo,
  };
}

/** 공 블록: 와이어의 뿌리를 문 기둥이 위로 올라가 안쪽으로 뻗은 발로 브릿지에 붙는다. 원점은 와이어의 뿌리 밑(z 0)이고 로컬 +X가 바깥쪽이다. */
function blockGeometry(): THREE.BufferGeometry {
  const { radius, z, wire } = ALARM_GONG;
  const { wall, footInner, foot, width } = BLOCK;
  const [inner, outer] = [-wire - wall, wire + wall];
  const toe = footInner - radius;
  const top = FACE - 0.005;
  // 옆모습(반지름·높이)을 방위 방향으로 세운다.
  const side = loopShape([[inner, z - wire - wall], [outer, z - wire - wall], [outer, top], [toe, top], [toe, top - foot], [inner, top - foot]]);
  return createFlatPartGeometry(side, width, { chamfer: 0.04 }).applyMatrix4(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0),
  ));
}

export interface AlarmHammerHandle {
  group: THREE.Group;
  parts: PartEntry[];
  /** 해머. rotation.z가 들린 각(드는 쪽 +)이다. */
  hammer: THREE.Group;
  /** 쉬는 자리에서 와이어까지 도는 각(rad). */
  touch: number;
  drive: THREE.Mesh;
  check: THREE.Mesh;
  gong: THREE.Group;
  hardware: HardwareSpec[];
}

/** arcSegments는 공 와이어의 분할 수다. */
export function buildAlarmHammer(mats: WatchMaterials, arcSegments = 120): AlarmHammerHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const add = <O extends THREE.Object3D>(id: string, object: O, nameKo: string, description: string, ex: [number, number, number]): O => {
    group.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'H' });
    return object;
  };

  const gong = new THREE.Group();
  const { radius, z, wire, from, to } = ALARM_GONG;
  const wireMesh = new THREE.Mesh(createArcWire(radius, from, to + 0.8 / radius, wire, arcSegments), mats.gong);
  wireMesh.position.z = z;
  const block = new THREE.Mesh(blockGeometry(), mats.gong);
  block.position.set(radius * Math.cos(to), radius * Math.sin(to), 0);
  block.rotation.z = to;
  gong.add(wireMesh, block);
  add('alarmGong', gong, '알람 전용 공',
    '단일 공 알람만 울리는 공이다. 차임의 공 다섯과 따로 무브먼트의 절반을 돌고, 뿌리는 해머 브릿지에 매달린 블록에 박혀 있다.', [-4, -20, 6]);

  const { loops, touch } = bodyOutline();
  const height = BODY.below + BODY.above;
  const middle = z + (BODY.above - BODY.below) / 2;
  const hammer = new THREE.Group();
  hammer.position.set(AT[0], AT[1], middle);
  const mount = (outline: readonly Loop[], thickness: number, at: number): void => {
    const mesh = new THREE.Mesh(createFlatPartGeometry(unionShape(outline), thickness, { bore: BORE, chamfer: 0.03 }), mats.polishedSteel);
    mesh.position.z = at - middle;
    hammer.add(mesh);
  };
  mount(loops, height, middle);
  mount(drumTailLoops(ALARM_CONTACTS[5]), ALARM_TAIL_THICKNESS, ALARM_TRACK_Z[5]);
  mount([discLoop([0, 0], BODY.hub), heelLoop(SPRING.heel)], HAMMER_SPRING.thickness + 0.05, SPRING_Z);
  add('alarmHammer', hammer, '알람 해머',
    '알람 전용 공을 바깥에서 안쪽으로 치는 해머다. 알람 드럼의 핀이 꼬리를 천천히 들었다 놓으면 스프링이 머리를 와이어로 던진다. 핀이 길수록 높이 들려 세게 친다.', [10, -26, 6]);

  const drive = add('alarmHammerSpring', hammerBlade(mats, AT, SPRING_Z, SPRING.heel, SPRING.drive, 1), '알람 해머 스프링',
    '들린 해머의 뒤꿈치를 밀어 머리를 공으로 던지는 판스프링이다.', [6, -22, 14]);
  const check = add('alarmHammerCheck', hammerBlade(mats, AT, SPRING_Z, SPRING.heel, SPRING.check, -1), '알람 해머 받침 스프링',
    '해머가 공을 친 순간 뒤꿈치를 받아 와이어에서 떼어 놓는 판스프링이다.', [12, -22, 14]);

  const foot = (BLOCK.footInner + radius - wire - BLOCK.wall) / 2;
  const hardware: HardwareSpec[] = [
    // 아버는 알람 트레인 브릿지 윗면과 해머 브릿지 밑면의 보석 사이에 선다.
    {
      kind: 'arbor', owner: 'alarmHammer', x: AT[0], y: AT[1], r: ALARM_HAMMER_JEWEL_RADIUS,
      zBottom: jewelSeatZ(BRIDGE_FACES.alarmTrainBridge[1], 1, ALARM_HAMMER_JEWEL_RADIUS), bottom: { mount: 'alarmTrainBridge' },
      zTop: jewelSeatZ(FACE, -1, ALARM_HAMMER_JEWEL_RADIUS), top: { mount: 'hammerBridge' },
    },
    ...springPins(parts, ['alarmHammerSpring', 'alarmHammerCheck'], HAMMER_SPRING.thickness / 2, FACE),
    ...([-1, 1] as const).map((side): HardwareSpec => {
      const [x, y] = polar(foot, to);
      const v = (side * BLOCK.pitch) / 2;
      return { kind: 'screw', owner: 'alarmGong', size: 'pivot', x: x - v * Math.sin(to), y: y + v * Math.cos(to), z: FACE - 0.005 - BLOCK.foot, back: true };
    }),
  ];
  return { group, parts, hammer, touch, drive, check, gong, hardware };
}

/** 알람 해머와 스프링을 알람 드럼의 상태에 잇는다. */
export function registerAlarmHammer(graph: MechanismGraph, handle: AlarmHammerHandle): void {
  registerHammer(
    graph, { hammer: 'alarmHammer', drive: 'alarmHammerSpring', check: 'alarmHammerCheck' }, SPRING, handle, alarmSwingOf(5, handle.touch),
  );
}
