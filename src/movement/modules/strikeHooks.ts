// 랙 셋의 래칫에 걸리는 훅과, 멜로디가 끝날 때 시 랙의 훅을 여는 드럼 캠의 자리·윤곽·맞닿는 각을 풀고 조립하는 모듈(그룹 G)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry, slabGeometry } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { capsuleLoop, discLoop, loopShape, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { GearNode, LeverSpringNode, requireInput, type EvalContext, type MechanismGraph, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { callClawLoops, callLift } from './alarmCall';
import { ALARM_DRUM_IDS } from './alarmPlan';
import { cliffCam, type CamLobe } from './cliffCam';
import { arborBore, springPins, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec } from './hardware';
import { circleMeet, direction, distance, loopDistance, polar, settle, turn, type Loop, type Pt } from './planarContact';
import { HOOK_Z, RACKS, REP_IDS, REP_THICKNESS } from './repeater';
import { NOSE_RADIUS, TRIGGER_IDS, TRIGGER_TRAVEL, triggerNose } from './repeaterTrigger';
import { sideBlade, sideSpring, type SideSpring } from './sideSpring';
import { KNOB_G, RING, SELECTOR_IDS } from './selectorLayout';
import { SON_JEWEL_RADIUS } from './sonnerie';
import { LOCK_POST } from './strikeLocks';
import { DRUM_SECONDS, drumSecondsBefore, drumSecondsFor, HOOK_OPEN, QUARTERS, STRIKE_IDS, STRIKE_POS, type QuarterIndex, type StrikeSection } from './strikePlan';
import { clearsRatchet, RATCHETS } from './strikeRacks';

const TH = REP_THICKNESS;
const DEG = Math.PI / 180;
/** 훅은 모두 앵커와 같은 기둥을 돌고, 반시계로 돌면 들린다. */
const POST = LOCK_POST;
const HUB = 0.85;
const POST_BORE = 0.4 + SLEEVE_GAP;
const DRUM = STRIKE_POS.drum;

// ────────────────────────────────────────────────────────────────────────────
// 1. 훅의 코와 래칫
// ────────────────────────────────────────────────────────────────────────────

/** 코와 톱니 면, 코끝과 이뿌리 사이의 틈(mm). */
const NOSE_GAP = { face: 0.01, floor: 0.006 } as const;
/** 코끝의 폭과, 이끝 원 밖으로 back만큼 나간 자리에서 코의 폭(mm). */
const NOSE = { tip: 0.02, back: 0.35, width: 0.42 } as const;

/**
 * 섹션마다의 코(훅이 앉은 자세, 월드, 반시계). 톱니를 막는 면은 기둥을 중심으로 한 호라서, 훅이 들리는 동안 랙을 되밀지 않고 랙이 미는
 * 힘도 기둥을 지난다.
 */
function noseLoop(section: StrikeSection): Pt[] {
  const rack = RACKS[section];
  const { radius, azimuth, depth } = RATCHETS[section];
  const O = rack.pivot;
  /** 피벗에서 r만큼 나가고 랙이 떨어지는 쪽으로 t만큼 간 점. */
  const at = (r: number, t: number): Pt => polar(r, azimuth - (rack.side * t) / r, O);
  const face = distance(POST, at(radius, NOSE_GAP.face));
  const root = radius - depth + NOSE_GAP.floor;
  // 톱니 면에 가까운 쪽의 교점을 고른다.
  const onFace = (r: number): Pt => {
    const [a, b] = ([1, -1] as const).map((side) => circleMeet(O, r, POST, face, side));
    return distance(a, at(r, 0)) < distance(b, at(r, 0)) ? a : b;
  };
  const out = [onFace(root), onFace(radius), onFace(radius + NOSE.back)];
  const spread = (p: Pt, t: number): Pt => polar(distance(O, p), direction(O, p) - (rack.side * t) / distance(O, p), O);
  const loop = [...out, spread(out[2], NOSE.width), spread(out[0], NOSE.tip)];
  return rack.side < 0 ? loop : loop.reverse();
}
const NOSES: Readonly<Record<StrikeSection, Pt[]>> = { hour: noseLoop('hour'), quarter: noseLoop('quarter'), minute: noseLoop('minute') };
/** 코끝의 두 모서리. 거두는 동안 톱니의 등을 타고 오르고, 이끝을 넘으면 다음 골로 떨어진다. */
const TIPS: Readonly<Record<StrikeSection, readonly [Pt, Pt]>> = (() => {
  const tips = (section: StrikeSection): readonly [Pt, Pt] => {
    const { pivot } = RACKS[section];
    const [a, b] = [...NOSES[section]].sort((p, q) => distance(pivot, p) - distance(pivot, q));
    return [a, b];
  };
  return { hour: tips('hour'), quarter: tips('quarter'), minute: tips('minute') };
})();

/** 훅이 lever만큼 들렸을 때 코끝이 래칫의 살과 떨어져 있는지. */
const noseClear = (section: StrikeSection, fallen: number, lever: number): boolean => (
  TIPS[section].every((tip) => clearsRatchet(RACKS[section], fallen, turn(tip, lever, POST)))
);
/** 코가 이끝 원을 벗어나 랙을 놓는 각(rad). */
export const HOOK_FREE: Readonly<Record<StrikeSection, number>> = (() => {
  const free = (section: StrikeSection): number => settle(0.3, 0, (lever) => (
    TIPS[section].every((tip) => distance(RACKS[section].pivot, turn(tip, lever, POST)) > RATCHETS[section].radius)
  ), 60);
  return { hour: free('hour'), quarter: free('quarter'), minute: free('minute') };
})();

/** 랙이 fallen톱니 떨어져 있을 때, 스프링에 밀린 코가 래칫에 얹혀 선 각(rad). 톱니에 앉으면 0이다. */
export const ratchetAngle = (section: StrikeSection, fallen: number): number => (
  settle(HOOK_FREE[section], 0, (lever) => noseClear(section, fallen, lever), 40)
);

// ────────────────────────────────────────────────────────────────────────────
// 2. 드럼 캠 — 멜로디가 끝날 때 훅을 들었다 놓는다
// ────────────────────────────────────────────────────────────────────────────

/** 캠이 훅의 꼬리를 드는 데 쓰는 시간(초)과 낮은 자리의 반지름, 부리 끝의 반폭, 앉은 훅의 꼬리와 캠 사이의 틈(mm). */
const LIFT_SECONDS = 1.4;
const DRUM_CAM = { base: 3.3, half: 0.02, gap: 0.04 } as const;
/** 꼬리의 길이(mm)와 틈만큼의 각. */
const TAIL_LENGTH = Math.sqrt(distance(DRUM, POST) ** 2 - DRUM_CAM.base ** 2);
const TAIL_PLAY = DRUM_CAM.gap / TAIL_LENGTH;
/** 부리 끝의 폭만큼 앞선 모서리가 먼저 지나는 시간(초). 단의 꼭대기를 이만큼 두어, 앞선 모서리가 떨어져도 훅이 내려앉지 않는다. */
const BEAK_LEAD = ((2 * DRUM_CAM.half) / (DRUM_CAM.base + 0.6)) * (DRUM_SECONDS / (2 * Math.PI));
/** 훅이 열리는 때(HOOK_OPEN.from)에 코가 이끝을 벗어나도록 잡은 단의 높이(mm). */
const LOBE = ((HOOK_FREE.hour + TAIL_PLAY) * TAIL_LENGTH) / (1 - (HOOK_OPEN.from - HOOK_OPEN.to - 1.5 * BEAK_LEAD) / LIFT_SECONDS);

/** 쿼터 q의 멜로디 끝에 훅을 여는 단. */
const lobeAfter = (quarter: QuarterIndex): CamLobe => {
  const at = (drumSecondsBefore(quarter) + drumSecondsFor(quarter) - HOOK_OPEN.to) / DRUM_SECONDS;
  return { at, rise: [at - (LIFT_SECONDS + BEAK_LEAD) / DRUM_SECONDS, at - BEAK_LEAD / DRUM_SECONDS], top: DRUM_CAM.base + LOBE };
};
const drumCam = (lobes: readonly CamLobe[]): ReturnType<typeof cliffCam> => cliffCam({
  center: DRUM, post: POST, side: -1, spin: -1, phase: 0, base: DRUM_CAM.base, half: DRUM_CAM.half, lobes,
});
/** 쿼터마다 여는 캠과 정시에만 여는 캠. 시 랙은 두 훅이 다 열려야 떨어진다. */
const CAMS = { hour: drumCam(QUARTERS.map(lobeAfter)), petite: drumCam([lobeAfter(4)]) } as const;
export type HourHook = keyof typeof CAMS;
export const drumCamOutline = (hook: HourHook): Pt[] => CAMS[hook].outline();
/** 드럼의 각에서 캠이 훅을 든 각(rad). */
export const camLift = (hook: HourHook, drumAngle: number): number => Math.max(0, CAMS[hook].leverAngle(drumAngle) - TAIL_PLAY);

// ────────────────────────────────────────────────────────────────────────────
// 3. 쿼터·분 훅 — 트리거가 꼬리를 밀면 핀으로 시 랙의 두 훅까지 함께 든다
// ────────────────────────────────────────────────────────────────────────────

/** 꼬리의 방위와 길이, 폭. 꼬리에 선 핀의 자리와 반지름(mm). */
const REP_TAIL = { azimuth: 20 * DEG, length: 2.6, width: 0.56 } as const;
const LIFT_PIN = { at: 1.25, radius: 0.15 } as const;
/** 핀이 시 랙 훅의 귀에 닿기까지 헛도는 각(rad). 쿼터 랙을 거두며 달각거리는 동안에는 시 랙의 훅을 건드리지 않는다. */
const LOST_MOTION = HOOK_FREE.quarter + 0.012;
const EAR_AZIMUTH = REP_TAIL.azimuth + Math.asin(LIFT_PIN.radius / LIFT_PIN.at) + LOST_MOTION;

/** 트리거가 trigger만큼 풀렸을 때 코가 꼬리를 밀어 든 각(rad). */
export function triggerLift(trigger: number): number {
  const nose = triggerNose(trigger);
  const gap = (lever: number): number => {
    const a = REP_TAIL.azimuth + lever;
    return -(nose[0] - POST[0]) * Math.sin(a) + (nose[1] - POST[1]) * Math.cos(a);
  };
  return settle(0.5, 0, (lever) => gap(lever) <= -REP_TAIL.width / 2 - NOSE_RADIUS);
}

/** 시 랙 훅의 팔이 꺾이는 끝. 쁘띠 훅은 여기서 바깥으로 귀를 하나 더 내밀어 G·P 링의 핀을 받는다. */
const HOUR_ELBOW: Pt = [16.45, -31.35];
const HOLD_EAR = { tip: [17.05, -32.35] as Pt, width: 0.5 } as const;
/** 그랑 소네리일 때 쁘띠 훅이 들려 있는 각(rad). 코가 이끝을 벗어나고도 조금 남는다. */
const HELD_LIFT = HOOK_FREE.hour + 0.012;
/** G·P 링의 핀의 반지름과, 귀와의 사이에 남기는 틈(mm). */
const HOLD_PIN_RADIUS = 0.18;
const HOLD_GAP = 0.005;
/** 쁘띠 훅이 lift만큼 들렸을 때 귀의 옆면과 링의 핀 사이의 거리(mm). */
const holdGap = (pin: Pt, lift: number): number => (
  loopDistance(pin, [turn(HOUR_ELBOW, lift, POST), turn(HOLD_EAR.tip, lift, POST)]) - HOLD_EAR.width / 2 - HOLD_PIN_RADIUS
);
/** G·P 링에서 내려선 핀(링 각 0에서의 자리)과 그 아래 끝 z. G 자리에서 쁘띠 훅의 귀를 밀어 HELD_LIFT만큼 들어 둔다. */
export const HOLD_PIN = (() => {
  const r = RING.outer - 0.2;
  const azimuth = settle(4.9, 5.4, (a) => holdGap(polar(r, a), HELD_LIFT) > HOLD_GAP, 200);
  return { at: polar(r, azimuth - KNOB_G), radius: HOLD_PIN_RADIUS, foot: HOOK_Z.petite - TH / 2 } as const;
})();
/** G·P 링이 ring만큼 돌아 있을 때 핀이 쁘띠 훅을 든 각(rad). */
export const heldLift = (ring: number): number => settle(HELD_LIFT * 1.2, 0, (lift) => holdGap(turn(HOLD_PIN.at, ring), lift) >= HOLD_GAP);

/** 그래프 노드 id. */
export const HOOK_IDS = {
  hourCam: 'strikeHookCam', repeater: 'repeaterHooks', hour: 'sonnerieHook', petite: 'petiteHook',
} as const;

const teethOf = (ctx: EvalContext, section: StrikeSection, rackId: string, self: string): number => (
  requireInput(ctx, rackId, self) / RACKS[section].tooth
);
/** 입력이 그대로면 앞서 푼 각을 다시 쓴다. */
function remember(solve: (...inputs: number[]) => number): (...inputs: number[]) => number {
  let last: { inputs: number[]; value: number } | null = null;
  return (...inputs) => {
    if (!last || inputs.some((v, i) => v !== last!.inputs[i])) last = { inputs, value: solve(...inputs) };
    return last.value;
  };
}

/** 쿼터·분 훅. 두 래칫과 트리거 가운데 가장 높이 드는 쪽을 따른다. */
class RepeaterHookNode implements MechanismNode {
  readonly id = HOOK_IDS.repeater;
  readonly inputs = [REP_IDS.quarterRack, REP_IDS.minuteRack, TRIGGER_IDS.trigger];
  private readonly solve = remember((quarter, minute, trigger) => Math.max(
    ratchetAngle('quarter', quarter), ratchetAngle('minute', minute), triggerLift(-trigger),
  ));
  constructor(readonly object: THREE.Object3D) {}
  evaluate(ctx: EvalContext): number {
    return this.solve(
      teethOf(ctx, 'quarter', REP_IDS.quarterRack, this.id), teethOf(ctx, 'minute', REP_IDS.minuteRack, this.id),
      requireInput(ctx, TRIGGER_IDS.trigger, this.id),
    );
  }
}

/** 시 랙의 훅 하나. 드럼 캠, 래칫, 쿼터·분 훅의 핀, 그리고 소네리 훅이면 알람의 시 호출 레버, 쁘띠 훅이면 G·P 링의 핀 가운데 가장 높이 드는 쪽을 따른다. */
class HourHookNode implements MechanismNode {
  readonly inputs: readonly string[];
  private readonly solve: (...inputs: number[]) => number;
  constructor(readonly id: string, hook: HourHook, readonly object: THREE.Object3D) {
    this.inputs = [STRIKE_IDS.drum, REP_IDS.hourRack, HOOK_IDS.repeater, hook === 'petite' ? SELECTOR_IDS.strikeRing : ALARM_DRUM_IDS.call];
    this.solve = remember((drum, hour, lifted, other) => Math.max(
      camLift(hook, drum), ratchetAngle('hour', hour), lifted - LOST_MOTION, hook === 'petite' ? heldLift(other) : callLift(other),
    ));
  }
  evaluate(ctx: EvalContext): number {
    return this.solve(
      requireInput(ctx, STRIKE_IDS.drum, this.id), teethOf(ctx, 'hour', REP_IDS.hourRack, this.id),
      requireInput(ctx, HOOK_IDS.repeater, this.id), requireInput(ctx, this.inputs[3], this.id),
    );
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 윤곽 — 기둥이 원점이다
// ────────────────────────────────────────────────────────────────────────────

const fromPost = (loops: readonly Loop[]): Pt[][] => loops.map((l) => l.map(([x, y]): Pt => [x - POST[0], y - POST[1]]));

/** 시 랙 훅의 팔: 래칫의 이끝 원 바깥을 따라 내려가 드럼 캠의 오른쪽에 꼬리를 댄다. */
const HOUR_ARM: readonly Pt[] = [POST, [16.93, -24.2], [16.93, -28.6], HOUR_ELBOW];
const HOUR_ARM_WIDTH = 0.56;
/** 꼬리의 부리가 매달린 팔이 캠 중심에서 떨어진 거리(mm). */
const TAIL_FOOT = 4.5;

export function hourHookLoops(hook: HourHook): Pt[][] {
  const cam = CAMS.hour;
  // 앉은 훅의 부리는 캠의 낮은 자리에서 틈만큼 떨어져 있다.
  const at = (r: number, t: number): Pt => turn(cam.beakPoint(r, t), TAIL_PLAY, POST);
  const beak: Loop = [at(cam.mid, -DRUM_CAM.half), at(TAIL_FOOT, 0.25), at(TAIL_FOOT, 0.65), at(cam.mid, DRUM_CAM.half)];
  const ear = (r: number, a: number): Pt => polar(r, EAR_AZIMUTH + a, POST);
  return fromPost([
    discLoop(POST, HUB), ...pathLoops([...HOUR_ARM, at(TAIL_FOOT + 0.05, 0.45)], HOUR_ARM_WIDTH), beak, NOSES.hour,
    [ear(0.5, 0), ear(1.55, 0), ear(1.6, 0.35), ear(0.5, 0.9)],
    ...(hook === 'petite' ? [capsuleLoop(HOUR_ELBOW, HOLD_EAR.tip, HOLD_EAR.width)] : callClawLoops()),
  ]);
}

/** 분 훅의 팔과 꼬리는 분 래칫의 층에, 쿼터 훅의 코는 그 한 층 아래에 있다. */
const MINUTE_ELBOW: Pt = [12.88, -23.15];
const MINUTE_ARM_WIDTH = 0.5;
export const repeaterHookLoops = (): Pt[][] => fromPost([
  discLoop(POST, HUB), ...pathLoops([POST, MINUTE_ELBOW], MINUTE_ARM_WIDTH), NOSES.minute,
  ...pathLoops([POST, polar(REP_TAIL.length, REP_TAIL.azimuth, POST)], REP_TAIL.width),
]);
/** 쿼터 훅의 코로 가는 버팀대. 랙이 떨어져도 래칫이 닿지 않게 이끝 원 바깥을 지나고, 기둥 끝의 와셔를 비켜 root부터 시작한다. */
const QUARTER_STRUT = { root: 0.95, width: 0.46, clear: 0.1 } as const;
const STRUT_END: Pt = (() => {
  const { radius, azimuth } = RATCHETS.quarter;
  const r = radius + QUARTER_STRUT.clear + QUARTER_STRUT.width / 2;
  return polar(r, azimuth + 0.3 / r, RACKS.quarter.pivot);
})();
const STRUT_AZIMUTH = direction(POST, STRUT_END);
export const quarterStrutLoops = (): Pt[][] => fromPost([
  ...pathLoops([polar(QUARTER_STRUT.root, STRUT_AZIMUTH, POST), STRUT_END], QUARTER_STRUT.width), NOSES.quarter,
]);

/** 시 랙 훅의 팔에서 곧은 구간의 방위. 스프링이 여기를 오른쪽에서 민다. */
const ARM_AZIMUTH = direction(HOUR_ARM[1], HOUR_ARM[2]);
/** 훅의 스프링은 코를 골에 떨어뜨릴 만큼만 약해야 트리거 하나가 셋을 한꺼번에 든다. 날의 폭(mm). */
const HOOK_BLADE = { hour: 0.045, repeater: 0.055 } as const;
const SPRINGS = (() => {
  const elbow = direction(POST, MINUTE_ELBOW);
  const hour = sideSpring(HOUR_ARM[1], ARM_AZIMUTH, HOUR_ARM_WIDTH, 4.2, [18.2, -24.6], HOOK_BLADE.hour, HOOK_FREE.hour, POST);
  return {
    repeater: sideSpring(POST, elbow, MINUTE_ARM_WIDTH, 2.9, [18.0, -23.65], HOOK_BLADE.repeater, triggerLift(TRIGGER_TRAVEL)), hour, petite: hour,
  } as const;
})();

// ────────────────────────────────────────────────────────────────────────────
// 5. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

export interface StrikeHooksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  drumCam: THREE.Object3D;
  hooks: Readonly<Record<keyof typeof SPRINGS, THREE.Object3D>>;
  springs: Readonly<Record<keyof typeof SPRINGS, THREE.Mesh>>;
  hardware: HardwareSpec[];
}

export function buildStrikeHooks(mats: WatchMaterials): StrikeHooksHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const add = <O extends THREE.Object3D>(
    id: string, object: O, [x, y]: Pt, z: number, nameKo: string, description: string, ex: [number, number, number],
  ): O => {
    object.position.set(x, y, z);
    group.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'G' });
    return object;
  };
  const Z = HOOK_Z;
  const withBore = (geometry: THREE.BufferGeometry, bore: number): THREE.BufferGeometry => {
    geometry.userData.boreRadius = bore;
    return geometry;
  };

  const camBore = arborBore({ r: SON_JEWEL_RADIUS });
  const cam = add('strikeHookCam', new THREE.Mesh(withBore(mergeSolids([
    slabGeometry(loopShape(drumCamOutline('hour')), -TH / 2, TH / 2 + 0.05, { bore: camBore, chamfer: 0.012 }),
    slabGeometry(loopShape(drumCamOutline('petite')), Z.petite - Z.hour - TH / 2, Z.petite - Z.hour + TH / 2, { bore: camBore, chamfer: 0.012 }),
  ]), camBore), mats.polishedSteel), DRUM, Z.hour, '시 랙 릴리즈 캠',
    '핀 드럼의 축에 실린 두 층 캠이다. 멜로디의 마지막 음이 울리고 드럼이 서기 직전에 훅의 꼬리를 들어 시 랙을 떨어뜨린다. 아래층은 쿼터마다, 위층은 정시에만 단이 있다.',
    [8, -24, 28]);

  // 모따기는 코끝의 폭보다 훨씬 좁아야 윗면이 접히지 않는다.
  const chamfer = NOSE.tip * 0.3;
  const hookPlate = (loops: readonly Loop[]): THREE.BufferGeometry => createFlatPartGeometry(unionShape(loops), TH, { bore: POST_BORE, chamfer });
  const pinTop = Z.petite + TH / 2 - Z.minute;
  const [pinX, pinY] = polar(LIFT_PIN.at, REP_TAIL.azimuth);
  const hooks = {
    repeater: add('repeaterRackHook', new THREE.Mesh(withBore(mergeSolids([
      hookPlate(repeaterHookLoops()),
      slabGeometry(unionShape(quarterStrutLoops()), Z.quarter - Z.minute - TH / 2, Z.quarter - Z.minute + TH / 2, { chamfer }),
      slabGeometry(loopShape(discLoop(polar(QUARTER_STRUT.root, STRUT_AZIMUTH), 0.22)), Z.quarter - Z.minute, 0, { chamfer: 0.01 }),
      slabGeometry(loopShape(discLoop([pinX, pinY], LIFT_PIN.radius)), 0, pinTop, { chamfer: 0.01 }),
    ]), POST_BORE), mats.leverSteel), POST, Z.minute, '쿼터·분 랙 훅',
      '거둔 쿼터 랙과 분 랙을 톱니 하나씩 붙잡는 훅이다. 리피터 트리거가 꼬리를 밀면 랙을 놓고, 꼬리에 선 핀으로 시 랙의 두 훅까지 함께 든다.',
      [24, -16, 28]),
    hour: add('sonnerieRackHook', new THREE.Mesh(hookPlate(hourHookLoops('hour')), mats.leverSteel), POST, Z.hour, '소네리 랙 훅',
      '시 랙을 붙잡는 훅이다. 멜로디가 끝날 때마다 드럼의 캠이 긴 꼬리를 들어 시 랙을 스네일로 떨어뜨리고, 거두는 동안 한 톱니씩 다시 잡는다. 옆으로 나온 갈고리는 차임 알람의 시 호출 레버가 민다.',
      [22, -18, 29]),
    petite: add('sonneriePetiteHook', new THREE.Mesh(hookPlate(hourHookLoops('petite')), mats.leverSteel), POST, Z.petite, '쁘띠 소네리 훅',
      '시 랙을 함께 붙잡는 둘째 훅이다. 정시에만 열려 쁘띠 소네리가 쿼터에 시를 치지 않게 하고, 그랑 소네리에서는 선택 링의 핀이 귀를 밀어 들어 둔다.',
      [20, -20, 30]),
  } as const;

  const spring = (id: string, spec: SideSpring, z: number, nameKo: string, description: string, ex: [number, number, number]): THREE.Mesh => (
    add(id, sideBlade(spec, mats.springSteel, TH), spec.root, z, nameKo, description, ex)
  );
  const springs = {
    repeater: spring('repeaterRackHookSpring', SPRINGS.repeater, Z.minute, '쿼터·분 랙 훅 스프링',
      '훅의 코를 쿼터·분 래칫에 눌러 두는 판스프링이다.', [26, -20, 28]),
    hour: spring('sonnerieRackHookSpring', SPRINGS.hour, Z.hour, '소네리 랙 훅 스프링',
      '훅의 코를 시 래칫에 눌러 두고, 캠의 벼랑에서 재빨리 되돌리는 판스프링이다.', [28, -20, 29]),
    petite: spring('sonneriePetiteHookSpring', SPRINGS.petite, Z.petite, '쁘띠 소네리 훅 스프링',
      '쁘띠 훅을 시 래칫에 눌러 두는 판스프링이다. 소네리 랙 훅 스프링과 핀 하나에 겹쳐 선다.', [28, -22, 30]),
  };
  // 시 랙 훅 둘의 스프링은 한 자리에 겹쳐 서서 핀 하나를 나눠 쓴다.
  const hardware = springPins(parts, ['repeaterRackHookSpring', 'sonnerieRackHookSpring'], TH / 2, FRONT_PLATE_INNER_Z);
  return { group, parts, drumCam: cam, hooks, springs, hardware };
}

/** 드럼 캠은 드럼과 한 몸으로 돌고, 훅은 래칫·캠·트리거에 얹혀 선다. */
export function registerStrikeHooks(graph: MechanismGraph, handle: StrikeHooksHandle): void {
  graph.add(new GearNode({ id: HOOK_IDS.hourCam, driverId: STRIKE_IDS.drum, driverTeeth: 1, teeth: 1, coaxial: true, object: handle.drumCam }));
  graph.add(new RepeaterHookNode(handle.hooks.repeater));
  graph.add(new HourHookNode(HOOK_IDS.hour, 'hour', handle.hooks.hour));
  graph.add(new HourHookNode(HOOK_IDS.petite, 'petite', handle.hooks.petite));
  for (const key of ['repeater', 'hour', 'petite'] as const) {
    graph.add(new LeverSpringNode({
      id: `${HOOK_IDS[key]}Spring`, leverId: HOOK_IDS[key], leverRest: 0, object: handle.springs[key], gain: SPRINGS[key].gain,
    }));
  }
}
