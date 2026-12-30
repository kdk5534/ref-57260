// 차임 알람의 드럼이 멜로디를 다 치고 소네리 랙 훅을 열어 시를 부르는 레버의 자리와 맞닿는 각을 풀고 조립하는 모듈(그룹 H)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry, slabGeometry } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { tube } from '../../geometry/handWheel';
import { discLoop, loopShape, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { LeverSpringNode, SolvedLeverNode, type MechanismGraph } from '../graph';
import type { PartEntry } from '../assembly';
import { ALARM_CALL, ALARM_DRUM_IDS, ALARM_DRUM_SECONDS } from './alarmPlan';
import { drumTailLoops } from './hammers';
import { arborBore, springPins, BRIDGE_FACES, type HardwareSpec } from './hardware';
import { direction, distance, polar, settle, turn, type Loop, type Pt } from './planarContact';
import { HOOK_Z, REP_THICKNESS } from './repeater';
import { sideBlade, sideSpring } from './sideSpring';
import { liftByPin } from './strikeContacts';
import { LOCK_POST } from './strikeLocks';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;
const POST = ALARM_CALL.post;

// ────────────────────────────────────────────────────────────────────────────
// 1. 꼬리 — 차임 자리로 올라간 드럼의 돌기만 닿는다
// ────────────────────────────────────────────────────────────────────────────

/** 레버 아버의 보석 반지름으로 친 굵기(mm). 몸통은 해머 브릿지와 리피터 플레이트의 구멍 둘에서 돈다. */
export const ALARM_CALL_JEWEL_RADIUS = 0.7;
const TAIL = { z: 3.66, thickness: 0.16 } as const;

/** 드럼의 각과 높이에서 돌기가 레버를 든 각(rad). 단일 공 자리로 내려앉은 드럼의 돌기는 꼬리 밑으로 지나간다. */
export function alarmCallAngle(drum: number, height: number): number {
  if (ALARM_CALL.lobe.top + height < TAIL.z - TAIL.thickness / 2) return 0;
  return liftByPin(ALARM_CALL.contact, -drum - (TWO_PI * ALARM_CALL.closes) / ALARM_DRUM_SECONDS);
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 위 팔의 핀과 소네리 훅의 갈고리
// ────────────────────────────────────────────────────────────────────────────

/** 위 팔이 기대 서는 리피터 플레이트의 필러와 그 반지름, 팔의 폭(mm). */
const REST = { pillar: [19.5, -26.9] as Pt, radius: 0.7, gap: 0.005 } as const;
const ELBOW: Pt = [20.35, -27.55];
const ARM_WIDTH = 0.5;
/** 위 팔 끝에 선 핀(쉬는 자리)과 갈고리의 면 사이의 틈(mm), 핀이 그 면을 미는 방위(rad). */
const PIN = { at: [18.8, -30.1] as Pt, radius: 0.16, gap: 0.03, push: -10 * DEG } as const;
/** 갈고리 면이 POST 둘레로 돌기 전에 핀의 가운데가 넘지 못하는 높이(미는 방위로 잰 mm). */
const along = ([x, y]: Pt): number => x * Math.cos(PIN.push) + y * Math.sin(PIN.push);
const LIMIT = along(PIN.at) + PIN.gap;
/** 레버가 lever만큼 돌았을 때 핀이 소네리 훅을 든 각(rad). */
export const callLift = (lever: number): number => (
  settle(0.15, 0, (hook) => along(turn(turn(PIN.at, lever, POST), -hook, LOCK_POST)) <= LIMIT)
);

/** 소네리 훅의 팔에서 핀을 감아 도는 갈고리(훅이 앉은 자세, 월드). 핀은 갈고리의 안쪽 면만 밀고, 훅이 저 혼자 들릴 때는 헛돈다. */
const CLAW = { from: [16.9, -29.05] as Pt, width: 0.46, back: 0.95, reach: 0.95 } as const;
export function callClawLoops(): Loop[] {
  const face = polar(PIN.radius + PIN.gap + CLAW.width / 2, PIN.push, PIN.at);
  return pathLoops([
    CLAW.from, polar(CLAW.back, PIN.push + Math.PI / 2, face), polar(CLAW.reach, PIN.push - Math.PI / 2, face),
  ], CLAW.width);
}

/** 위 팔의 오른쪽 아래 옆을 밀어 팔꿈치를 필러에 붙여 두는 스프링. */
export const ALARM_CALL_SPRING = sideSpring(
  ELBOW, direction(ELBOW, PIN.at), ARM_WIDTH, 1.9, [22.1, -27.55], 0.045, ALARM_CALL.lift, POST,
);

// ────────────────────────────────────────────────────────────────────────────
// 3. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

const TH = REP_THICKNESS;
const ARM_Z = 11.24;
const HUB = 0.6;

export interface AlarmCallHandle {
  group: THREE.Group;
  parts: PartEntry[];
  lever: THREE.Object3D;
  spring: THREE.Mesh;
  hardware: HardwareSpec[];
}

export function buildAlarmCall(mats: WatchMaterials): AlarmCallHandle {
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
  const fromPost = (loop: Loop): Pt[] => loop.map(([x, y]) => [x - POST[0], y - POST[1]]);

  const bore = arborBore({ r: ALARM_CALL_JEWEL_RADIUS });
  const lever = new THREE.Group();
  const lower = new THREE.Mesh(mergeSolids([
    createFlatPartGeometry(unionShape([discLoop([0, 0], HUB), ...drumTailLoops(ALARM_CALL.contact)]), TAIL.thickness, { bore, chamfer: 0.015 }),
    tube(bore, HUB - 0.08, 0, BRIDGE_FACES.hammerBridge[0] - 0.02 - TAIL.z),
  ]), mats.leverSteel);
  lower.position.z = TAIL.z;
  const elbow = distance(ELBOW, REST.pillar) - REST.radius - REST.gap;
  const upper = new THREE.Mesh(mergeSolids([
    createFlatPartGeometry(unionShape([
      discLoop(POST, HUB), ...pathLoops([POST, ELBOW, PIN.at], ARM_WIDTH), discLoop(ELBOW, elbow),
    ].map(fromPost)), TH, { bore, chamfer: 0.012 }),
    tube(bore, HUB - 0.08, BRIDGE_FACES.repeaterPlate[1] + 0.02 - ARM_Z, 0),
    slabGeometry(loopShape(fromPost(discLoop(PIN.at, PIN.radius))), 0, HOOK_Z.hour + TH / 2 - ARM_Z, { chamfer: 0.01 }),
  ]), mats.leverSteel);
  upper.position.z = ARM_Z;
  lever.add(lower, upper);
  add('alarmCallLever', lever, POST, 0, '알람 시 호출 레버',
    '차임 알람의 멜로디가 끝나면 드럼의 돌기가 아래 팔을 밀고, 위 팔의 핀이 소네리 랙 훅을 연다. 그랑 소네리면 시 랙이 떨어져 타격 배럴이 시를 치고, 쁘띠 소네리면 둘째 훅이 랙을 붙잡아 멜로디만 울린다.',
    [26, -24, 20]);
  const spring = add('alarmCallSpring', sideBlade(ALARM_CALL_SPRING, mats.springSteel, TH), ALARM_CALL_SPRING.root, ARM_Z, '알람 시 호출 스프링',
    '시 호출 레버를 리피터 플레이트의 필러에 기대 두고, 돌기가 지나가면 되돌리는 판스프링이다.', [28, -28, 24]);

  const hardware: HardwareSpec[] = [
    {
      kind: 'arbor', owner: 'alarmCallLever', x: POST[0], y: POST[1], r: ALARM_CALL_JEWEL_RADIUS,
      zBottom: TAIL.z - TAIL.thickness / 2 - 0.05, bottom: 'plain', zTop: ARM_Z + TH / 2 + 0.05, top: 'plain',
    },
    ...springPins(parts, ['alarmCallSpring'], TH / 2, BRIDGE_FACES.repeaterPlate[1]),
  ];
  return { group, parts, lever, spring, hardware };
}

/** 드럼의 각과 높이를 읽어 레버와 스프링을 세운다. 소네리 훅은 레버의 각을 읽는다(strikeHooks.ts). */
export function registerAlarmCall(graph: MechanismGraph, handle: AlarmCallHandle): void {
  const ids = ALARM_DRUM_IDS;
  graph.add(new SolvedLeverNode(ids.call, [ids.drum, ids.height], handle.lever, alarmCallAngle));
  graph.add(new LeverSpringNode({
    id: `${ids.call}Spring`, leverId: ids.call, leverRest: 0, object: handle.spring, gain: ALARM_CALL_SPRING.gain,
  }));
}
