// 타격 배럴이 가득 감기면 전환 요크를 밀어 감기 열을 떼는 장치(그룹 I): 파워리저브 차동의 캐리어에 달린 핑거가 한 바퀴에 한 칸씩 스타를 넘기고, 마지막 칸에서 스타의 캠이 지레를 든다
import * as THREE from 'three';
import type { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry, starWheelGeometry, PIVOT_HOLE_RADIUS } from '../../geometry/flatPart';
import { capsuleLoop, discLoop, loopShape, unionShape } from '../../geometry/outlineUnion';
import { mergeSolids } from '../../geometry/cageParts';
import { midZ, tube, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, STUD_BORE } from '../../geometry/handWheel';
import { LeverSpringNode, meshedAngle, requireInput, type EvalContext, type MechanismGraph, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { cliffCam } from './cliffCam';
import { springPins, stopWashers, studAxles, studScrews, BRIDGE_FACES, DIAL_STUD_RADIUS, type HardwareSpec, type Vec2Like } from './hardware';
import { clearOfTeeth, fingerLoop, jumperLoops, jumperSpring, solveJumper, starPitch, StarJumperNode, type IndexStar } from './indexWorks';
import { KEYLESS_POS, KEYLESS_TEETH, ROCKER_PIN, ROCKER_SWING } from './keyless';
import { direction, distance, polar, settle, turn, turnLoop, type Loop, type Pt } from './planarContact';
import { CARRIER_SPAN, PR_IDS, RESERVE_SETS, SUN_WEIGHT } from './powerReserve';
import { sideBlade, sideSpring } from './sideSpring';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;
const HALF = HAND_WHEEL_THICKNESS / 2;
const { striking: SET } = RESERVE_SETS;
const FACE = BRIDGE_FACES.strikingBridge[1];

// ─────────────────────────────────────────────────────────────────────────────
// 1. 핑거와 스타 — 캐리어가 네 바퀴 못 되게 도는 동안 핑거가 스타를 네 번 넘긴다
// ─────────────────────────────────────────────────────────────────────────────

const CARRIER: Pt = [SET.center.x, SET.center.y];
/** 태엽이 가득 감겼을 때 캐리어의 각(rad). 감은 바퀴와 푼 바퀴가 같으면 캐리어는 늘 이 각에 선다. */
const CARRIER_AT_FULL = (() => {
  const theta = (a: Vec2Like, b: Vec2Like): number => Math.atan2(b.y - a.y, b.x - a.x);
  const { strikingRatchetWheel: ratchet, strikingWindingWheel2: wheel } = KEYLESS_POS;
  const { center, winding, output, teeth } = SET;
  const pinion = meshedAngle(0, KEYLESS_TEETH.strikingRatchetWheel, KEYLESS_TEETH.strikingWindingWheel2, theta(ratchet, wheel));
  const sun = meshedAngle(pinion, winding.teeth, teeth.sun, theta(winding, center));
  const ring = meshedAngle(0, output.teeth, teeth.ring, theta(output, center));
  return sun * SUN_WEIGHT + ring * (1 - SUN_WEIGHT);
})();
/** 차동의 축에서 스타의 축을 보는 방위(rad)와 거리(mm). */
const AIM = 175 * DEG;
export const STOP_STAR = { teeth: 5, tip: 2.2, root: 0.8 } as const satisfies IndexStar;
export const STOP_STAR_AXIS = polar(4.7, AIM, CARRIER);
const PITCH = starPitch(STOP_STAR);
/** 감을 때 캐리어는 앞에서 볼 때 반시계로, 스타는 그 반대로 돈다. */
export const STOP_SPIN = -1;
/** 핑거의 길이와, 휠 위에서 시작하는 자리(mm). 요크를 빼는 힘을 받아야 하므로 핑거와 스타는 다른 휠보다 두껍다. */
export const STOP_FINGER = { reach: 3.4, root: 0.9, half: 0.3, tip: 0.08, thickness: 0.3 } as const;
/** 점퍼는 이 하나가 차동의 축을 똑바로 보는 자리에 스타를 세운다. 그래야 핑거가 어느 쪽에서 와도 그 이를 밀어 한 칸씩만 넘긴다. */
const JUMPER_ARM = 5.8;
export const STOP_JUMPER = (() => {
  const reach = STOP_STAR.root + 0.08;
  const pivot = polar(JUMPER_ARM, AIM - Math.PI / 2, polar(reach, AIM, STOP_STAR_AXIS));
  return solveJumper(STOP_STAR, STOP_STAR_AXIS, pivot, 1, STOP_SPIN);
})();
/** 핑거가 스타의 축을 보는 자리에서 phi(rad)만큼 간 윤곽(월드 좌표). */
export const stopFingerAt = (phi: number): Pt[] => (
  turnLoop(fingerLoop(STOP_FINGER.reach, STOP_FINGER.root, STOP_FINGER.half, STOP_FINGER.tip), AIM + phi).map(([x, y]): Pt => [x + CARRIER[0], y + CARRIER[1]]));
/** 핑거가 phi에 있을 때, 쉬는 자리에서 감는 쪽으로 moved칸 간 스타와 떨어져 있는지. */
export const stopFingerClear = (phi: number, moved: number): boolean => clearOfTeeth(
  STOP_STAR, STOP_STAR_AXIS, AIM + Math.PI, STOP_JUMPER.seat + STOP_SPIN * moved * PITCH, [stopFingerAt(phi)]);

/** 감는 쪽으로 오는 핑거에 밀려 스타가 간 칸(0~peak)의 표. 푸는 쪽은 거울에 비친 것과 같다. */
const PUSH = (() => {
  const from = -0.3;
  const step = 0.005;
  const moved: number[] = [];
  let at = 0;
  for (let i = 0; at < STOP_JUMPER.peak; i += 1) {
    const phi = from + i * step;
    if (!stopFingerClear(phi, at)) {
      let open = at;
      while (!stopFingerClear(phi, open)) open += 0.005;
      at = settle(open, at, (s) => stopFingerClear(phi, s), 1);
    }
    moved.push(at);
  }
  return { from, step, moved } as const;
})();
/** 점퍼가 이끝을 넘겨 스타가 다음 칸으로 넘어가는 핑거의 자리(rad): 감을 때와 풀릴 때. 둘 다 스타의 축을 지난 뒤라, 넘어간 스타는 한참 되돌아가야 넘어온다. */
const pushedPast = (peak: number): number => PUSH.from + PUSH.moved.findIndex((s) => s >= peak) * PUSH.step;
export const STOP_FLIP = pushedPast(STOP_JUMPER.peak);
export const STOP_RETURN = -pushedPast(1 - STOP_JUMPER.peak);
/** 핑거가 phi에 있을 때 스타가 쉬는 자리에서 밀려 간 칸. */
export function stopPushed(phi: number): number {
  const t = Math.min(Math.max((phi - PUSH.from) / PUSH.step, 0), PUSH.moved.length - 1);
  const i = Math.min(Math.floor(t), PUSH.moved.length - 2);
  return PUSH.moved[i] + (PUSH.moved[i + 1] - PUSH.moved[i]) * (t - i);
}

/** 가득 감기기 바로 앞에서 스타가 마지막 칸으로 넘어가게 한다: 넘어가는 순간에 남은 캐리어의 각(rad). */
const BEFORE_FULL = 0.04;
/** 캐리어가 다 풀릴 때까지 핑거가 스타를 지나는 횟수. 가득 감기면 스타가 이 칸에 있다. */
export const STOP_COUNT = Math.ceil((CARRIER_SPAN.striking - BEFORE_FULL - STOP_FLIP) / TWO_PI);
/** 가득 감긴 자리에서 잰 캐리어의 각(rad, 0 이하)에서 k번째(0부터) 지나는 핑거의 자리. */
const fingerAt = (fromFull: number, k: number): number => fromFull + BEFORE_FULL + STOP_FLIP + TWO_PI * (STOP_COUNT - 1 - k);
/** 그 각에서 스타 곁에 있는 것이 몇 번째 지나는 핑거인지. */
const passAt = (fromFull: number): number => (
  Math.min(STOP_COUNT - 1, Math.max(0, Math.round(STOP_COUNT - 1 + (fromFull + BEFORE_FULL + STOP_FLIP) / TWO_PI))));

/** 스타가 앉은 칸을 기억하는 상태. 핑거가 스타 곁에 있는 동안에는 어느 쪽에서 왔느냐에 따라 칸이 다르다. */
export class StopStarDriver {
  private seat: number | null = null;

  /** fromFull은 가득 감긴 자리에서 잰 캐리어의 각(rad)이다. */
  update(fromFull: number): number {
    const k = passAt(fromFull);
    const phi = fingerAt(fromFull, k);
    const passed = this.seat === null || this.seat > k;
    this.seat = phi >= STOP_FLIP || (passed && phi > STOP_RETURN) ? k + 1 : k;
    return this.seat;
  }
}

/** 캐리어의 각과 앉은 칸에서 스타가 간 칸(소수부는 핑거에 밀리는 중). */
export function stopStarAt(fromFull: number, seat: number): number {
  const k = passAt(fromFull);
  const phi = fingerAt(fromFull, k);
  return seat > k ? seat - stopPushed(-phi) : seat + stopPushed(phi);
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. 캠과 지레 — 마지막 칸에서만 지레가 요크의 핀을 밀어 두 피니언이 다 빠지는 가운데로 돌려 놓는다
// ─────────────────────────────────────────────────────────────────────────────

export const STOP_LEVER_AXIS: Pt = [-27.5, 2.5];
const CROWN: Pt = [KEYLESS_POS.crownWheel.x, KEYLESS_POS.crownWheel.y];
const PIN: Pt = [KEYLESS_POS.strikingWindingPinion.x, KEYLESS_POS.strikingWindingPinion.y];
/** 요크가 swing(0 = 무브먼트, 1 = 타격)에 있을 때 핀의 자리. */
export const rockerPinAt = (swing: number): Pt => turn(PIN, -ROCKER_SWING * (1 - swing), CROWN);
/**
 * 지레(mm): 끝의 반지름, 뿌리의 반폭과 그 폭이 이어지는 길이, 눈의 반지름, 핀 밑으로 휘어 들어간 코의 길이. 놓인 지레와 물린 요크의 핀
 * 사이에는 play가 남는다.
 */
export const STOP_ARM = { tip: 0.35, half: 1.5, straight: 14, eye: 1.5, nose: 1.4, play: 0.04, thickness: 0.55 } as const;
const REACH = ROCKER_PIN.radius + STOP_ARM.tip;
/** 가운데에 선 핀을 밑에서 받치는 코의 끝과 뿌리, 지레를 내려 물린 핀을 비키는 각(rad). */
const [RAISED_TIP, RAISED_ELBOW] = (() => {
  const pin = rockerPinAt(0.5);
  return [REACH, REACH + STOP_ARM.nose].map((r) => polar(r, direction(CROWN, pin) + Math.PI / 2, pin));
})();
export const STOP_LEVER_TRAVEL = settle(0, 0.2, (a) => (
  distance(turn(RAISED_TIP, -a, STOP_LEVER_AXIS), rockerPinAt(1)) < REACH + STOP_ARM.play), 200);

/** 캠(mm): 낮은 자리의 반지름, 꼬리 부리의 반폭, 지레를 드는 구간(마지막 칸 안의 진행). 앞부분은 핑거가, 나머지는 점퍼가 든다. */
const CAM = { base: 0.8, half: 0.03, rise: [0.2, 0.96] } as const;
const camWith = (top: number): ReturnType<typeof cliffCam> => cliffCam({
  center: STOP_STAR_AXIS, post: STOP_LEVER_AXIS, side: -1, spin: STOP_SPIN, phase: 0, base: CAM.base, half: CAM.half,
  lobes: [{
    at: (STOP_COUNT + 0.5) / STOP_STAR.teeth, top,
    rise: [(STOP_COUNT - 1 + CAM.rise[0]) / STOP_STAR.teeth, (STOP_COUNT - 1 + CAM.rise[1]) / STOP_STAR.teeth],
  }],
});
/** 꼭대기의 반지름은 지레가 꼭 그만큼 돌도록 정한다. */
export const STOP_CAM_TOP = settle(CAM.base + 0.05, 2, (top) => camWith(top).travel < STOP_LEVER_TRAVEL, 40);
export const STOP_CAM = camWith(STOP_CAM_TOP);

/** 지레가 angle(rad)만큼 들렸을 때 요크가 타격 쪽으로 갈 수 있는 끝(0.5 = 두 피니언이 다 빠진 가운데, 1 = 막지 않는다). */
export function rockerLimit(angle: number): number {
  const tip = turn(RAISED_TIP, angle - STOP_LEVER_TRAVEL, STOP_LEVER_AXIS);
  return settle(0.4, 1, (swing) => distance(rockerPinAt(swing), tip) > REACH, 30);
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. 조립 — 지레의 긴 팔은 무브먼트 배럴 1의 라체 휠과 대기어 사이를 지나고, 꼬리는 스타 위의 캠에 얹힌다
// ─────────────────────────────────────────────────────────────────────────────

export const STOP_IDS = {
  star: 'strikingStopStar', jumper: 'strikingStopJumper', jumperSpring: 'strikingStopJumperSpring',
  lever: 'strikingStopLever', leverSpring: 'strikingStopLeverSpring',
} as const;
/** 구동기가 정한 스타의 칸을 받는 상태 키. */
export const STOP_SEAT_KEY = 'strikingStopSeat';

/** 스타·점퍼·핑거의 층과, 캠·꼬리의 층, 긴 팔의 층(두께 가운데의 z, mm). */
const STAR_Z = midZ(-0.6, 1);
/** 밑면을 점퍼와 맞춘 두꺼운 핑거와 스타의 가운데가 점퍼의 가운데보다 높은 만큼(mm). */
const THICKER = (STOP_FINGER.thickness - HAND_WHEEL_THICKNESS) / 2;
const CAM_Z = { at: 0.15, cam: 0.5 } as const;
const ARM_Z = -1.325;
/** 지레를 거는 스터드의 반지름과 위 끝(mm). */
const LEVER_STUD = { radius: 0.4, top: 0.69 } as const;
const LEVER_BORE = LEVER_STUD.radius + 0.03;
/**
 * 꼬리(mm): 폭, 문페이즈로 가는 아버를 비켜 스타의 반대쪽으로 비킨 거리, 두께, 부리의 뿌리 반폭, 부리가 캠에서 꼬리까지 나온 길이. 긴 팔
 * 끝의 세 배가 넘는 힘을 받으므로 굵다.
 */
export const STOP_TAIL = { width: 1.7, aside: 0.5, thickness: 0.7, beak: 0.32, out: 0.75 } as const;
export const STOP_SPRINGS = {
  jumper: { along: 3.8, length: 4.2, thickness: HAND_WHEEL_THICKNESS },
  lever: { along: 4.5, length: 7, width: 0.12, thickness: 0.3 },
} as const;

/** 놓인 지레의 윤곽(축이 원점, 월드 방향): 요크로 가는 긴 팔과 캠에 얹힌 꼬리. */
export const stopLeverLoops = (() => {
  const local = ([x, y]: Pt): Pt => [x - STOP_LEVER_AXIS[0], y - STOP_LEVER_AXIS[1]];
  const [tip, elbow] = [RAISED_TIP, RAISED_ELBOW].map((p) => local(turn(p, -STOP_LEVER_TRAVEL, STOP_LEVER_AXIS)));
  const azimuth = direction([0, 0], elbow);
  const length = distance([0, 0], elbow);
  const arm: Pt[] = [
    [0, -STOP_ARM.half], [STOP_ARM.straight, -STOP_ARM.half], [length, 0.02 - STOP_ARM.tip], [length, STOP_ARM.tip - 0.02], [STOP_ARM.straight, STOP_ARM.half], [0, STOP_ARM.half],
  ];
  const { beakPoint, mid } = STOP_CAM;
  const out = STOP_CAM_TOP + STOP_TAIL.out;
  const heel = local(beakPoint(out, 0));
  const aside = polar(STOP_TAIL.aside, direction([0, 0], heel) + Math.PI / 2);
  return {
    azimuth,
    arm: [discLoop([0, 0], STOP_ARM.eye), turnLoop(arm, azimuth), capsuleLoop(elbow, tip, STOP_ARM.tip * 2)] as readonly Loop[],
    tail: [
      discLoop([0, 0], STOP_ARM.eye), capsuleLoop(aside, [heel[0] + aside[0], heel[1] + aside[1]], STOP_TAIL.width),
      [beakPoint(mid, -CAM.half), beakPoint(out, -STOP_TAIL.beak), beakPoint(out, STOP_TAIL.beak), beakPoint(mid, CAM.half)].map(local),
    ] as readonly Loop[],
  };
})();

export interface StrikingStopHandle {
  group: THREE.Group;
  parts: PartEntry[];
  objects: Readonly<Record<keyof typeof STOP_IDS, THREE.Mesh>>;
  hardware: HardwareSpec[];
}

/** 장치를 조립하고, 핑거를 타격 차동의 캐리어에 붙인다. */
export function buildStrikingStop(mats: WatchMaterials, carrier: THREE.Object3D): StrikingStopHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const add = (
    key: keyof typeof STOP_IDS, object: THREE.Mesh, nameKo: string, description: string, ex: [number, number, number],
  ): THREE.Mesh => {
    group.add(object);
    parts.push({ id: STOP_IDS[key], object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'I' });
    return object;
  };
  const plate = (loops: readonly Loop[], thickness: number, bore: number, chamfer?: number): THREE.BufferGeometry => (
    createFlatPartGeometry(unionShape(loops), thickness, { bore, chamfer }));

  // 핑거: 캐리어 휠 위에 심으로 띄운 날. 가득 감기기 바로 앞에서 마지막 이를 넘기는 각으로 붙인다.
  const { slots } = SET;
  const top = midZ(slots.carrier, 1) + HALF;
  const blade = fingerLoop(STOP_FINGER.reach, STOP_FINGER.root, STOP_FINGER.half, STOP_FINGER.tip);
  const finger = new THREE.Mesh(mergeSolids([
    createFlatPartGeometry(loopShape(blade), STOP_FINGER.thickness, { chamfer: 0.02 }).translate(0, 0, STAR_Z + THICKER),
    createFlatPartGeometry(loopShape(fingerLoop(2.4, STOP_FINGER.root + 0.03, 0.2, 0.12)), STAR_Z - top + 0.04, { chamfer: 0 })
      .translate(0, 0, (STAR_Z + top) / 2),
  ]).translate(0, 0, -midZ(slots.carrier, 1)), mats.leverSteel);
  finger.rotation.z = AIM + STOP_FLIP + BEFORE_FULL - CARRIER_AT_FULL;
  carrier.add(finger);

  const cam = createFlatPartGeometry(loopShape(STOP_CAM.outline()), CAM_Z.cam, { bore: STUD_BORE, chamfer: 0.02 });
  const star = new THREE.Mesh(mergeSolids([
    starWheelGeometry(STOP_STAR.teeth, STOP_STAR.tip, STOP_STAR.root, STOP_FINGER.thickness, STUD_BORE).rotateZ(STOP_JUMPER.seat)
      .translate(0, 0, THICKER),
    cam.translate(0, 0, CAM_Z.at - STAR_Z),
    tube(STUD_BORE, SLEEVE_RADIUS, FACE + 0.02 - STAR_Z, 0), tube(STUD_BORE, SLEEVE_RADIUS, 0, CAM_Z.at - STAR_Z),
  ]), mats.steelWheel);
  star.position.set(...STOP_STAR_AXIS, STAR_Z);
  add('star', star, '타격 감기 정지 스타',
    '타격 태엽이 얼마나 감겼는지 세는 5날 스타다. 파워리저브 차동의 캐리어에 달린 핑거가 한 바퀴에 한 칸씩 넘기고, 가득 감긴 마지막 칸에서만 한 몸인 캠이 지레를 든다.',
    [-10, -4, 8]);

  const jumper = new THREE.Mesh(plate(jumperLoops(STOP_JUMPER), HAND_WHEEL_THICKNESS, PIVOT_HOLE_RADIUS), mats.leverSteel);
  jumper.position.set(...STOP_JUMPER.pivot, STAR_Z);
  add('jumper', jumper, '타격 감기 정지 점퍼',
    '스타를 칸마다 붙잡는 점퍼다. 핑거가 이끝을 넘기면 나머지를 단번에 넘겨, 피니언이 이끝에 걸친 채 멈추지 않게 한다.', [-14, -8, 8]);
  const seated = jumperSpring(STOP_JUMPER, STOP_SPRINGS.jumper.along, STOP_SPRINGS.jumper.length);
  const jumperBlade = sideBlade(seated, mats.springSteel, STOP_SPRINGS.jumper.thickness);
  jumperBlade.userData.leverGain = seated.gain;
  jumperBlade.position.set(...seated.root, STAR_Z);
  add('jumperSpring', jumperBlade, '타격 감기 정지 점퍼 스프링', '점퍼를 스타의 골로 눌러 붙이는 판스프링이다.', [-16, -10, 8]);

  const lever = new THREE.Mesh(mergeSolids([
    plate(stopLeverLoops.arm, STOP_ARM.thickness, LEVER_BORE),
    plate(stopLeverLoops.tail, STOP_TAIL.thickness, LEVER_BORE, 0.02).translate(0, 0, CAM_Z.at - ARM_Z),
    tube(LEVER_BORE, STOP_ARM.eye - 0.2, FACE + 0.02 - ARM_Z, CAM_Z.at - ARM_Z),
  ]), mats.leverSteel);
  lever.position.set(...STOP_LEVER_AXIS, ARM_Z);
  add('lever', lever, '타격 감기 정지 지레',
    '타격 배럴이 가득 감기면 스타의 캠에 꼬리가 들려, 긴 팔 끝으로 감기 전환 요크의 핀을 미는 지레다. 요크가 가운데로 돌아가 타격 감기 피니언이 빠지고, 크라운을 더 돌려도 헛돈다.',
    [-12, 6, 6]);
  const { along, length, width, thickness } = STOP_SPRINGS.lever;
  const { azimuth } = stopLeverLoops;
  const foot = polar(STOP_ARM.half + 0.5, azimuth + Math.PI / 2, polar(along - length, azimuth, STOP_LEVER_AXIS));
  const pressed = sideSpring(STOP_LEVER_AXIS, azimuth, STOP_ARM.half * 2, along, foot, width, STOP_LEVER_TRAVEL);
  const leverBlade = sideBlade(pressed, mats.springSteel, thickness);
  leverBlade.userData.leverGain = pressed.gain;
  leverBlade.position.set(...pressed.root, ARM_Z);
  add('leverSpring', leverBlade, '타격 감기 정지 지레 스프링', '지레의 꼬리를 스타의 캠에 붙여 두는 판스프링이다.', [-16, 4, 6]);

  const site = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
  const camTop = CAM_Z.at + CAM_Z.cam / 2 + 0.01;
  const hardware: HardwareSpec[] = [
    ...studAxles({ [STOP_IDS.star]: site(STOP_STAR_AXIS) }, FACE, camTop + 0.1, DIAL_STUD_RADIUS, false),
    ...stopWashers({ [STOP_IDS.star]: site(STOP_STAR_AXIS) }, camTop),
    ...studAxles({ [STOP_IDS.lever]: site(STOP_LEVER_AXIS) }, FACE, LEVER_STUD.top, LEVER_STUD.radius, false),
    ...stopWashers({ [STOP_IDS.lever]: site(STOP_LEVER_AXIS) }, CAM_Z.at + STOP_TAIL.thickness / 2 + 0.01, LEVER_STUD.radius),
    ...studScrews(parts, [STOP_IDS.jumper], HALF, FACE),
    ...springPins(parts, [STOP_IDS.jumperSpring], STOP_SPRINGS.jumper.thickness / 2, FACE),
    ...springPins(parts, [STOP_IDS.leverSpring], thickness / 2, FACE),
  ];
  return { group, parts, objects: { star, jumper, jumperSpring: jumperBlade, lever, leverSpring: leverBlade }, hardware };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. 배선
// ─────────────────────────────────────────────────────────────────────────────

/** 캐리어의 핑거에 밀리고 점퍼에 붙잡히는 스타. 앉은 칸은 구동기가 정한다. */
class StopStarNode implements MechanismNode {
  readonly id = STOP_IDS.star;
  readonly inputs: readonly string[] = [PR_IDS.strikingCarrier];

  constructor(readonly object: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number {
    const fromFull = requireInput(ctx, PR_IDS.strikingCarrier, this.id) - CARRIER_AT_FULL;
    return STOP_SPIN * PITCH * stopStarAt(fromFull, ctx.state[STOP_SEAT_KEY] as number);
  }
}

/** 스타의 캠에 꼬리가 얹힌 지레. */
class StopLeverNode implements MechanismNode {
  readonly id = STOP_IDS.lever;
  readonly inputs: readonly string[] = [STOP_IDS.star];

  constructor(readonly object: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number { return STOP_CAM.leverAngle(requireInput(ctx, STOP_IDS.star, this.id)); }
}

/** 장치를 그래프에 잇는다. 파워리저브 차동이 등록된 뒤에 부른다. */
export function registerStrikingStop(graph: MechanismGraph, { objects }: StrikingStopHandle): void {
  const spring = (id: string, leverId: string, object: THREE.Mesh): void => {
    graph.add(new LeverSpringNode({ id, leverId, leverRest: 0, object, gain: object.userData.leverGain }));
  };
  graph.add(new StopStarNode(objects.star));
  graph.add(new StarJumperNode(STOP_IDS.jumper, STOP_IDS.star, STOP_JUMPER, objects.jumper));
  spring(STOP_IDS.jumperSpring, STOP_IDS.jumper, objects.jumperSpring);
  graph.add(new StopLeverNode(objects.lever));
  spring(STOP_IDS.leverSpring, STOP_IDS.lever, objects.leverSpring);
}
