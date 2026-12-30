// 야간 캠과 선택 링을 읽는 야간 레버, 그 결합 스프링에 밀려 핀 드럼의 멈춤 원판을 붙잡는 침묵 레버를 조립하는 모듈(그룹 G)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry, slabGeometry, SPRING_PIN_RADIUS } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { capsuleLoop, discLoop, loopShape, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { LeverSpringNode, requireInput, SolvedLeverNode, type EvalContext, type MechanismGraph, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { springPins, stopWashers, studAxles, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec } from './hardware';
import { direction, distance, polar, turn, turnLoop, type Loop, type Pt } from './planarContact';
import { REP_THICKNESS } from './repeater';
import { sideBlade, sideSpring, type SideSpring } from './sideSpring';
import {
  FINGER_LOOP, holdsDrum, NIGHT_PIN, NIGHT_TRAVEL, nightLeverAngle, RING_PIN, RING_Z, SELECTOR_IDS, SILENCE_PIN, SILENCE_POST, SILENCE_TRAVEL,
  silenceLeverAngle,
} from './selectorLayout';
import { NIGHT_FOLLOWER, NIGHT_LEVER_ANGLES, nightCamProfile, SON_IDS, SON_Z } from './sonnerie';
import { anchorCatches, LOCK_IDS, LOCK_Z } from './strikeLocks';

const TH = REP_THICKNESS;
const POST = SILENCE_POST;
const POST_RADIUS = 0.4;
const POST_BORE = POST_RADIUS + SLEEVE_GAP;
const HUB = 0.8;
/** 침묵 레버는 멈춤 원판의 층에, 야간 레버는 그 한 층 아래에 있다. */
const Z = { silence: LOCK_Z.disc, night: LOCK_Z.disc - 0.22 } as const;
/** 링의 단에 닿는 핀의 위 끝 z(mm). */
const PIN_TOP = RING_Z.silence + TH / 2;

// ────────────────────────────────────────────────────────────────────────────
// 1. 자리 — 기둥이 원점이고, 야간 레버는 허용 자세, 침묵 레버는 빠진 자세다
// ────────────────────────────────────────────────────────────────────────────

/** 야간 레버의 팔이 향하는 방위와, 침묵 레버의 뿔이 그 위에 겹쳐 선 길이·폭(mm). */
const ARM = NIGHT_LEVER_ANGLES.active;
const HORN = { length: 2.7, width: 0.4 } as const;
/** 뿔을 왼쪽에서 되끄는 핀과 오른쪽에서 미는 스프링이 닿는 자리(기둥에서 mm). */
const CARRY = { pin: 2.5, radius: 0.13, spring: 2.35 } as const;
/** 팔을 따라 along만큼 나가고 왼쪽으로 aside만큼 간 점(기둥이 원점). */
const onArm = (along: number, aside: number): Pt => polar(aside, ARM + Math.PI / 2, polar(along, ARM));

/** 야간 레버의 팔에 박혀 침묵 레버의 뿔을 미는 결합 스프링. 손가락이 막혀 있는 동안 휘며 기다린다. */
export const COUPLING: SideSpring = (() => {
  const width = 0.09;
  const root = onArm(6.3, -0.1);
  const tip = onArm(CARRY.spring, -HORN.width / 2 - width * 0.3 - 0.01);
  const length = distance(root, tip);
  return { root, angle: direction(root, tip), length, width, flip: true, gain: -CARRY.spring / length };
})();
/**
 * 야간 레버의 롤러를 캠에 붙이는 스프링. 앞 플레이트에 박혀 팔의 왼쪽을 민다. 밤 열 시에 시 스타가 이 스프링을 넘겨야 하므로 가늘다.
 * 드럼이 기대고 있는 손가락은 이 힘으로 빠지지 않고, 앵커의 안쪽 턱이 드럼을 넘겨받을 때까지 기다린다.
 */
const RETURN = sideSpring(POST, ARM, 0.6, 4.6, [1.2, -33.4], 0.1, NIGHT_TRAVEL);

const fromPost = (p: Pt): Pt => [p[0] - POST[0], p[1] - POST[1]];

export const nightLeverLoops = (): Loop[] => [
  discLoop([0, 0], HUB), capsuleLoop([0, 0], polar(NIGHT_FOLLOWER.armLength, ARM), 0.6), capsuleLoop([0, 0], fromPost(NIGHT_PIN), 0.5),
];
/** 침묵 레버의 팔은 야간 레버의 핀 바깥을 돌아 원판 아래에서 손가락을 세운다. */
const ELBOWS: readonly Pt[] = [[6.2, -34.8], [8.4, -35.2]];
export function silenceLeverLoops(): Loop[] {
  const finger = turnLoop(FINGER_LOOP, -SILENCE_TRAVEL, POST);
  // 손가락 뿌리의 두 모서리 사이에 팔 끝을 댄다.
  const [a, b] = [FINGER_LOOP[2], FINGER_LOOP[3]].map((p) => turn(p, -SILENCE_TRAVEL, POST));
  const root: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return [
    discLoop([0, 0], HUB), ...pathLoops([POST, ...ELBOWS, root], 0.44).map((l) => l.map(fromPost)), finger.map(fromPost),
    capsuleLoop([0, 0], polar(HORN.length, ARM), HORN.width), capsuleLoop([0, 0], fromPost(SILENCE_PIN), 0.42),
  ];
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 노드
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const SILENCE_IDS = { night: 'sonNightLever', silence: 'sonSilenceLever' } as const;

/** 야간 레버. 쿼터에 놓인 드럼이 손가락에 기대고 있으면, 캠과 링이 물러나도 손가락에 걸려 함께 기다린다. */
class NightLeverNode implements MechanismNode {
  readonly id = SILENCE_IDS.night;
  readonly inputs = [SON_IDS.nightCam, SELECTOR_IDS.silenceRing, LOCK_IDS.disc, LOCK_IDS.anchor];
  /** 직전에 손가락이 드럼을 붙잡고 있었는지. */
  private held = false;

  constructor(readonly object: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number {
    const [cam, ring, drum, anchor] = this.inputs.map((id) => requireInput(ctx, id, this.id));
    const pushed = nightLeverAngle(nightCamProfile, cam, ring);
    const lever = this.held && !anchorCatches(anchor) ? Math.max(pushed, SILENCE_TRAVEL) : pushed;
    this.held = holdsDrum(silenceLeverAngle(lever, ring, drum));
    return lever;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

export interface StrikeSilenceHandle {
  group: THREE.Group;
  parts: PartEntry[];
  nightLever: THREE.Group;
  silenceLever: THREE.Mesh;
  nightSpring: THREE.Mesh;
  /** 야간 레버의 자식. */
  coupling: THREE.Mesh;
  hardware: HardwareSpec[];
}

export function buildStrikeSilence(mats: WatchMaterials): StrikeSilenceHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const add = <O extends THREE.Object3D>(
    id: string, object: O, parent: THREE.Object3D, [x, y]: Pt, z: number, nameKo: string, description: string, ex: [number, number, number],
  ): O => {
    object.position.set(x, y, z);
    parent.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'G' });
    return object;
  };
  const post = (at: Pt, r: number, top: number): THREE.BufferGeometry => slabGeometry(loopShape(discLoop(at, r)), 0, top, { chamfer: 0.01 });

  const nightLever = new THREE.Group();
  const roller = new THREE.Mesh(
    new THREE.CylinderGeometry(NIGHT_FOLLOWER.rollerRadius, NIGHT_FOLLOWER.rollerRadius, SON_Z.nightCam - Z.night, 16), mats.ruby,
  );
  roller.rotation.x = Math.PI / 2;
  const [rollerX, rollerY] = polar(NIGHT_FOLLOWER.armLength, ARM);
  roller.position.set(rollerX, rollerY, TH / 2 + (SON_Z.nightCam - Z.night) / 2);
  nightLever.add(new THREE.Mesh(mergeSolids([
    createFlatPartGeometry(unionShape(nightLeverLoops()), TH, { bore: POST_BORE }),
    post(fromPost(NIGHT_PIN), RING_PIN, PIN_TOP - Z.night),
    post(onArm(CARRY.pin, HORN.width / 2 + CARRY.radius + 0.005), CARRY.radius, Z.silence + TH / 2 - Z.night),
    post(COUPLING.root, SPRING_PIN_RADIUS, Z.silence + TH / 2 + 0.02 - Z.night),
  ]), mats.leverSteel), roller);
  add('sonnerieNightLever', nightLever, group, POST, Z.night, '야간 침묵 감지 레버',
    '루비 롤러로 24시간 캠의 높낮이를 읽는 레버다. 밤 열 시에 캠이 밀어 올리거나 셀렉터의 S가 꼬리를 밀면 젖혀지며, 결합 스프링으로 침묵 레버를 드럼 쪽으로 민다.',
    [4, -34, 26]);
  const coupling = add('sonnerieNightCoupling', sideBlade(COUPLING, mats.springSteel, TH), nightLever, COUPLING.root, Z.silence - Z.night, '침묵 결합 스프링',
    '야간 레버의 팔에 달려 침묵 레버를 미는 판스프링이다. 드럼이 도는 중이거나 셀렉터의 C가 막고 있으면 휘며 기다린다.', [-3, 2, 5]);
  const nightSpring = add('sonnerieNightLeverSpring', sideBlade(RETURN, mats.springSteel, TH), group, RETURN.root, Z.night, '야간 침묵 레버 스프링',
    '감지 레버의 롤러를 캠에 붙여 두는 가는 판스프링이다. 아침 여덟 시 직전에 캠이 낮아지면 레버 둘을 함께 되돌려 드럼을 놓아 준다. 그때 드럼은 앵커의 턱이 받치고 있어 약한 힘으로도 손가락이 빠진다.', [-2, -36, 24]);

  const silenceGeometry = mergeSolids([
    createFlatPartGeometry(unionShape(silenceLeverLoops()), TH, { bore: POST_BORE, chamfer: 0.012 }),
    post(fromPost(SILENCE_PIN), RING_PIN, PIN_TOP - Z.silence),
  ]);
  silenceGeometry.userData.boreRadius = POST_BORE;
  const silenceLever = add('sonnerieSilenceLever', new THREE.Mesh(silenceGeometry, mats.leverSteel), group, POST, Z.silence, '침묵 레버',
    '손가락을 드럼 멈춤 원판의 홈에 넣어 자동 타격을 막는 레버다. 드럼이 멜로디를 치는 중이면 원판의 테를 타다가, 드럼이 다음 쿼터를 기다리는 자리에 서면 홈에 들어간다. 그래서 치던 멜로디는 끝까지 친다.',
    [8, -36, 28]);

  const at = { sonnerieSilenceLever: { x: POST[0], y: POST[1] } };
  const foot = Z.night - TH / 2 - 0.02;
  const collar = Z.silence + TH / 2 + 0.02;
  const hardware: HardwareSpec[] = [
    // 앞 플레이트에 매달린 기둥에 위에서부터 침묵 레버와 야간 레버가 겹쳐 돈다. 위의 칼라와 끝의 와셔가 높이를 잡는다.
    ...studAxles(at, FRONT_PLATE_INNER_Z, foot - 0.1, POST_RADIUS, false),
    {
      kind: 'washer', owner: 'sonnerieSilenceLever', ...at.sonnerieSilenceLever, z: collar, rInner: POST_RADIUS, rOuter: 0.56,
      thickness: FRONT_PLATE_INNER_Z - 0.005 - collar,
    },
    ...stopWashers(at, foot, POST_RADIUS, true),
    ...springPins(parts, ['sonnerieNightLeverSpring'], TH / 2, FRONT_PLATE_INNER_Z),
  ];
  return { group, parts, nightLever, silenceLever, nightSpring, coupling, hardware };
}

/** 야간 레버는 24시간 캠과 S·N·C 링과 드럼이 기댄 손가락에, 침묵 레버는 야간 레버와 링과 멈춤 원판에 얹혀 선다. */
export function registerStrikeSilence(graph: MechanismGraph, handle: StrikeSilenceHandle): void {
  const { night, silence } = SILENCE_IDS;
  graph.add(new NightLeverNode(handle.nightLever));
  graph.add(new SolvedLeverNode(silence, [night, SELECTOR_IDS.silenceRing, LOCK_IDS.disc], handle.silenceLever, silenceLeverAngle));
  graph.add(new LeverSpringNode({
    id: `${night}Spring`, leverId: night, leverRest: 0, object: handle.nightSpring, gain: RETURN.gain,
  }));
  // 결합 스프링은 야간 레버에 실려 돌므로, 두 레버의 각이 벌어진 만큼만 휜다.
  graph.add(new SolvedLeverNode(`${silence}Coupling`, [silence, night], handle.coupling, (a, b) => COUPLING.angle + COUPLING.gain * (a - b)));
}

const angleOf = (out: ReadonlyMap<string, number>, id: string): number => {
  const a = out.get(id);
  if (a === undefined) throw new Error(`strikeSilence: 그래프 출력에 '${id}'가 없다`);
  return a;
};
/** 야간 레버가 침묵 쪽으로 젖혀져 있는지. */
export const readNightSilence = (out: ReadonlyMap<string, number>): boolean => angleOf(out, SILENCE_IDS.night) > NIGHT_TRAVEL / 2;
/** 침묵 레버의 손가락이 원판의 홈에 들어가 드럼을 붙잡고 있는지. */
export const readDrumHeld = (out: ReadonlyMap<string, number>): boolean => holdsDrum(angleOf(out, SILENCE_IDS.silence));
