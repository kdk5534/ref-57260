// 리피터 슬라이드·올오어나씽 갈고리·트리거의 자리와 윤곽, 맞닿는 각을 풀고 조립하는 모듈(그룹 G)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { bladeGeometry, createFlatPartGeometry, slabGeometry, BLADE_WIDTH } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { capsuleLoop, discLoop, loopShape, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { LeverSpringNode, requireInput, SolvedLeverNode, type EvalContext, type MechanismGraph, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { CASE_CONTROLS } from './caseExterior';
import { springPins, studAxles, BRIDGE_FACES, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec } from './hardware';
import { convexGap, direction, distance, polar, settle, turn, turnLoop, type Loop, type Pt } from './planarContact';
import { ALL_OR_NOTHING_MIN, HOOK_Z, REP_SLICE, REP_THICKNESS, slideAt, TRIGGER_SNAP } from './repeater';
import type { StrikeDrive } from './strikePlan';

const TH = REP_THICKNESS;
const POST_RADIUS = 0.4;
const POST_BORE = POST_RADIUS + SLEEVE_GAP;
const HUB = 0.75;

// ────────────────────────────────────────────────────────────────────────────
// 1. 자리 — 슬라이드와 갈고리는 한 스터드에 겹쳐 서고, 트리거는 그 밑에서 랙 훅의 꼬리로 뻗는다
// ────────────────────────────────────────────────────────────────────────────

/** 슬라이드·갈고리의 축과 트리거의 축. */
export const SLIDE_POST: Pt = [22.4, -17.4];
export const TRIGGER_POST: Pt = [22.7, -20.9];

/** 슬라이드 팔의 끝(케이스 가장자리)과 폭, 끝까지 밀었을 때 도는 각(rad, 반시계 +). */
export const SLIDE_TIP: Pt = [26.75, -24.1];
const SLIDE_WIDTH = 0.6;
export const SLIDE_TRAVEL = 0.24;
const SLIDE_AZIMUTH = direction(SLIDE_POST, SLIDE_TIP);
/** 슬라이드 팔을 따라 축에서 along만큼 나가고 트리거 쪽 옆으로 aside만큼 간 점. */
const onSlide = (along: number, aside: number): Pt => polar(aside, SLIDE_AZIMUTH - Math.PI / 2, polar(along, SLIDE_AZIMUTH, SLIDE_POST));

/** 트리거의 세 팔: 랙 훅의 꼬리를 미는 코, 슬라이드가 되밀어 장전하는 어깨, 갈고리에 걸리는 턱. */
export const NOSE_RADIUS = 0.25;
const COCK_RADIUS = 0.25;
/** 쉬는 트리거의 코. */
const TRIGGER_NOSE: Pt = [19.245, -21.865];
/** 슬라이드가 어깨를 미는 자리(슬라이드 축에서 mm). 여기가 트리거가 풀렸을 때 가는 거리를 정한다. */
const COCK_ALONG = 1.0;
const COCK: Pt = onSlide(COCK_ALONG, SLIDE_WIDTH / 2 + COCK_RADIUS + 0.005);
const CATCH: Pt = [21.1, -20.0];

/** 갈고리 끝과 턱이 맞닿는 자리는 갈고리 축을 중심으로 한 호라서, 갈고리가 비키는 동안 트리거를 되밀지 않는다. */
const CATCH_AZIMUTH = direction(SLIDE_POST, CATCH);
const CATCH_RADIUS = distance(SLIDE_POST, CATCH) - 0.2;
/** 갈고리 축에서 r만큼 나가고 반시계 쪽으로 t만큼 간 점(쉬는 자세). */
const onCatch = (r: number, t: number): Pt => polar(r, CATCH_AZIMUTH + t / r, SLIDE_POST);
/** 장전된 턱과 갈고리 사이의 틈(mm). 슬라이드가 떠나면 트리거가 이만큼 움직여 걸린다. */
const CATCH_GAP = 0.03;
/** 턱의 오른쪽 변이 t = 0이고, 쉬는 갈고리의 왼쪽 변은 슬라이드가 문턱(ALL_OR_NOTHING_MIN)까지 온 만큼 그 왼쪽에 있다. */
const OVERLAP = ALL_OR_NOTHING_MIN * SLIDE_TRAVEL * CATCH_RADIUS;
const CATCH_BLOCK: Loop = [
  onCatch(CATCH_RADIUS + CATCH_GAP, 0), onCatch(CATCH_RADIUS + CATCH_GAP, -0.45), onCatch(CATCH_RADIUS + 0.45, -0.45),
  onCatch(CATCH_RADIUS + 0.45, 0),
];
const HOOK_NOSE: Loop = [
  onCatch(CATCH_RADIUS, -OVERLAP), onCatch(CATCH_RADIUS, -OVERLAP / 2), onCatch(CATCH_RADIUS, 0), onCatch(CATCH_RADIUS, 0.3),
  onCatch(CATCH_RADIUS - 0.9, 0.3), onCatch(CATCH_RADIUS - 0.9, -OVERLAP + 0.1),
];

// ────────────────────────────────────────────────────────────────────────────
// 2. 맞닿는 각
// ────────────────────────────────────────────────────────────────────────────

/** 슬라이드가 slide만큼 돌았을 때 트리거의 어깨가 따라갈 수 있는 각(rad, 풀리는 쪽 +). */
function cockAngle(slide: number): number {
  // 슬라이드의 왼쪽 변까지의 거리로 어깨의 둥근 끝이 닿는 자리를 푼다.
  const a = SLIDE_AZIMUTH + slide + Math.PI / 2;
  const reach = (t: number): number => {
    const p = turn(COCK, -t, TRIGGER_POST);
    return -((p[0] - SLIDE_POST[0]) * Math.cos(a) + (p[1] - SLIDE_POST[1]) * Math.sin(a)) - SLIDE_WIDTH / 2 - COCK_RADIUS;
  };
  return settle(0, 0.4, (t) => reach(t) >= 0);
}
/** 끝까지 풀린 트리거의 각(rad). */
export const TRIGGER_TRAVEL = cockAngle(SLIDE_TRAVEL);

const blockAt = (trigger: number): Pt[] => turnLoop(CATCH_BLOCK, -trigger, TRIGGER_POST);
/** 갈고리의 끝 면과 옆면이 턱과 남긴 틈(mm). */
const catchGap = (trigger: number, hook: number): number => convexGap(turnLoop(HOOK_NOSE, hook, SLIDE_POST), blockAt(trigger));
/** 갈고리에 걸려 선 트리거의 각(rad). */
const LATCHED = settle(0, 0.1, (t) => catchGap(t, 0) > 0);

/** 갈고리의 각. 슬라이드의 핀에 실려 함께 돌고, 트리거가 풀려 턱이 옆에 와 있으면 그 옆면에 막혀 되돌아오지 못한다. */
export function hookAngle(slide: number, trigger: number): number {
  if (trigger <= LATCHED) return slide;
  return Math.max(slide, settle(SLIDE_TRAVEL + 0.05, 0, (a) => catchGap(trigger, a) > 0));
}

/** 슬라이드의 각과, 갈고리가 놓은 뒤 흐른 시간(초, 놓기 전이면 음수)에서 트리거의 각을 푼다. */
export function triggerAngle(slide: number, sinceFree: number): number {
  const follow = cockAngle(slide);
  if (sinceFree < 0) return Math.min(LATCHED, follow);
  return Math.min(LATCHED + (TRIGGER_TRAVEL - LATCHED) * Math.min(1, (sinceFree / TRIGGER_SNAP) ** 2), follow);
}
/** 트리거가 trigger만큼 풀렸을 때 코의 가운데. */
export const triggerNose = (trigger: number): Pt => turn(TRIGGER_NOSE, -trigger, TRIGGER_POST);

const driveOf = (ctx: EvalContext): StrikeDrive => ctx.state.strike as StrikeDrive;
/** 슬라이드를 누른 뒤 흐른 시간(초). 소네리로 발동했거나 누른 적이 없으면 null이다. */
const pressed = (ctx: EvalContext): number | null => {
  const { quarter, sinceTrigger } = driveOf(ctx);
  return quarter === null && Number.isFinite(sinceTrigger) ? sinceTrigger : null;
};
/** 슬라이드가 문턱을 넘는 때(초). */
const FREE_AT = settle(0, 1, (t) => slideAt(t) < ALL_OR_NOTHING_MIN, 200);

/** 슬라이드가 slide만큼 돌았을 때, 그 끝을 미는 케이스 손잡이의 각(rad, 홈 가운데 0). */
export function repeaterKnobAngle(slide: number): number {
  const tip = turn(SLIDE_TIP, slide, SLIDE_POST);
  const reach = Math.asin((SLIDE_WIDTH / 2 + 0.005) / distance([0, 0], tip));
  const turned = direction([0, 0], tip) - reach - CASE_CONTROLS.repeater.toe.face;
  return Math.atan2(Math.sin(turned), Math.cos(turned));
}

/** 그래프 노드 id. */
export const TRIGGER_IDS = { slide: 'repSlide', trigger: 'repTriggerLever', allOrNothing: 'repAllOrNothing' } as const;

/** 손가락이 미는 슬라이드. 놓으면 스프링이 되돌린다. */
class SlideNode implements MechanismNode {
  readonly id = TRIGGER_IDS.slide;
  readonly inputs: readonly string[] = [];
  constructor(readonly object: THREE.Object3D) {}
  evaluate(ctx: EvalContext): number {
    const t = pressed(ctx);
    return t === null ? 0 : SLIDE_TRAVEL * slideAt(t);
  }
}
/** 트리거. 풀리는 쪽이 시계 방향이라 음수다. */
class TriggerNode implements MechanismNode {
  readonly id = TRIGGER_IDS.trigger;
  readonly inputs = [TRIGGER_IDS.slide];
  constructor(readonly object: THREE.Object3D) {}
  evaluate(ctx: EvalContext): number {
    const slide = requireInput(ctx, TRIGGER_IDS.slide, this.id);
    if (slide === 0) return 0;
    return -triggerAngle(slide, (pressed(ctx) ?? 0) - FREE_AT);
  }
}
class AllOrNothingNode implements MechanismNode {
  readonly id = TRIGGER_IDS.allOrNothing;
  readonly inputs = [TRIGGER_IDS.slide, TRIGGER_IDS.trigger];
  constructor(readonly object: THREE.Object3D) {}
  evaluate(ctx: EvalContext): number {
    const slide = requireInput(ctx, TRIGGER_IDS.slide, this.id);
    return slide === 0 ? 0 : hookAngle(slide, -requireInput(ctx, TRIGGER_IDS.trigger, this.id));
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 윤곽 — 저마다 제 축이 원점이다
// ────────────────────────────────────────────────────────────────────────────

const around = (o: Pt, loops: readonly Loop[]): Pt[][] => loops.map((l) => l.map(([x, y]): Pt => [x - o[0], y - o[1]]));

/** 갈고리의 꼬리. 슬라이드의 귀에 선 핀이 오른쪽에서 밀고, 스프링이 왼쪽에서 민다. */
const TAIL = { azimuth: CATCH_AZIMUTH + Math.PI, length: 2.2, width: 0.5 } as const;
const CARRY_PIN = { radius: 0.15, at: 1.35 } as const;
const CARRY_AZIMUTH = TAIL.azimuth - Math.asin((TAIL.width / 2 + CARRY_PIN.radius + 0.003) / CARRY_PIN.at);

export const slideLoops = (): Pt[][] => around(SLIDE_POST, [
  discLoop(SLIDE_POST, HUB), capsuleLoop(SLIDE_POST, SLIDE_TIP, SLIDE_WIDTH),
  capsuleLoop(SLIDE_POST, polar(CARRY_PIN.at, CARRY_AZIMUTH, SLIDE_POST), 0.5),
]);
export const triggerLoops = (): Pt[][] => around(TRIGGER_POST, [
  discLoop(TRIGGER_POST, HUB), capsuleLoop(TRIGGER_POST, TRIGGER_NOSE, 2 * NOSE_RADIUS),
  capsuleLoop(TRIGGER_POST, COCK, 2 * COCK_RADIUS), capsuleLoop(TRIGGER_POST, onCatch(CATCH_RADIUS + 0.3, -0.25), 0.5),
]);
export const hookLoops = (): Pt[][] => around(SLIDE_POST, [
  discLoop(SLIDE_POST, HUB), ...pathLoops([SLIDE_POST, onCatch(CATCH_RADIUS - 0.6, -0.15)], 0.5), HOOK_NOSE,
  capsuleLoop(SLIDE_POST, polar(TAIL.length, TAIL.azimuth, SLIDE_POST), TAIL.width),
]);

/** 레버를 옆에서 미는 판스프링: 고정단과 날의 방위·길이·폭. 날은 끝에서 레버의 변에 얹힌다. flip은 가운데가 레버에서 먼 쪽으로 휘게 날을 뒤집어 다는지다. */
export interface SideSpring { root: Pt; angle: number; length: number; width: number; gain: number; flip: boolean }
/**
 * from에서 azimuth로 뻗은 폭 arm인 팔의 along 자리를 옆 변(기본은 왼쪽)에서 미는 폭 width의 날을 푼다. gain은 레버가 post 둘레를 반시계로 1만큼
 * 돌 때 날이 도는 각이고, 레버가 가장 멀리 가는 lift에서 날 끝이 그 변에 꼭 얹히게 잡는다.
 */
export function sideSpring(
  from: Pt, azimuth: number, arm: number, along: number, root: Pt, width: number, lift: number, post = from, side: 1 | -1 = 1,
): SideSpring {
  const out = azimuth + (side * Math.PI) / 2;
  const tip = polar(arm / 2 + bladeOffset(width), out, polar(along, azimuth, from));
  const spring = { root, angle: direction(root, tip), length: distance(root, tip), width };
  return {
    ...spring, flip: Math.cos(spring.angle + Math.PI / 2 - out) > 0, gain: sideSpringSwing(spring, from, azimuth, arm, along, lift, post, side) / lift,
  };
}
/** 날의 가운데 선이 레버의 변에서 떨어진 거리(mm). */
const bladeOffset = (width: number): number => width * 0.3 + 0.005;
/** 레버가 lift만큼 돌 때 날 끝이 그 변에 얹힌 채 도는 각(rad). 나머지 인자는 sideSpring과 같다. */
export function sideSpringSwing(
  { root, angle, length, width }: Pick<SideSpring, 'root' | 'angle' | 'length' | 'width'>,
  from: Pt, azimuth: number, arm: number, along: number, lift: number, post = from, side: 1 | -1 = 1,
): number {
  // 들린 변의 법선 방향에서 날 끝까지의 높이가 쉬는 자세와 같아지는 각.
  const out = azimuth + (side * Math.PI) / 2;
  const normal = out + lift;
  const moved = turn(polar(arm / 2, out, polar(along, azimuth, from)), lift, post);
  const height = bladeOffset(width) + (moved[0] - root[0]) * Math.cos(normal) + (moved[1] - root[1]) * Math.sin(normal);
  const spread = Math.acos(height / length);
  const turned = [normal + spread, normal - spread].map((a) => Math.atan2(Math.sin(a - angle), Math.cos(a - angle)));
  return Math.abs(turned[0]) < Math.abs(turned[1]) ? turned[0] : turned[1];
}

/** 옆 스프링의 날. */
export function sideBlade({ length, width, angle, flip }: SideSpring, mat: THREE.Material, thickness: number = TH): THREE.Mesh {
  const geometry = bladeGeometry(length, width, thickness);
  const blade = new THREE.Mesh(flip ? geometry.clone().rotateX(Math.PI) : geometry, mat);
  blade.rotation.z = angle;
  return blade;
}

const NOSE_AZIMUTH = direction(TRIGGER_POST, TRIGGER_NOSE);
/** 트리거의 코 쪽 팔에 위로 선 핀(축에서 at mm). 한 층 위의 스프링이 민다. */
const PUSH_PIN = { at: 2.3, radius: 0.15 } as const;
/** 트리거 스프링은 랙 훅 셋을 단번에 들고, 슬라이드 스프링은 돌아오며 그 스프링까지 되감아야 해서 길고 굵다. */
const SPRINGS = {
  slide: sideSpring(SLIDE_POST, SLIDE_AZIMUTH, SLIDE_WIDTH, 4.5, [24.2, -11.6], 0.3, SLIDE_TRAVEL),
  trigger: sideSpring(TRIGGER_POST, NOSE_AZIMUTH, 2 * PUSH_PIN.radius, PUSH_PIN.at, [26.2, -22.0], 0.21, -TRIGGER_TRAVEL),
  hook: sideSpring(SLIDE_POST, TAIL.azimuth, TAIL.width, 2.0, [20.4, -17.6], BLADE_WIDTH, SLIDE_TRAVEL),
} as const;
/** 슬라이드가 되돌아와 기대는 멈춤 핀. */
const STOP: Pt = onSlide(6.2, SLIDE_WIDTH / 2 + 0.16);

// ────────────────────────────────────────────────────────────────────────────
// 4. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

export interface RepeaterTriggerHandle {
  group: THREE.Group;
  parts: PartEntry[];
  slide: THREE.Object3D;
  trigger: THREE.Object3D;
  hook: THREE.Object3D;
  springs: Readonly<Record<keyof typeof SPRINGS, THREE.Mesh>>;
  hardware: HardwareSpec[];
}

export function buildRepeaterTrigger(mats: WatchMaterials): RepeaterTriggerHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const S = REP_SLICE;
  const add = <O extends THREE.Object3D>(
    id: string, object: O, [x, y]: Pt, z: number, nameKo: string, description: string, ex: [number, number, number],
  ): O => {
    object.position.set(x, y, z);
    group.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'G' });
    return object;
  };
  const drop = S.s7 - S.s8;
  const rise = HOOK_Z.hour - S.s8;
  /** 레버 한 장. foot는 판 밑으로 한 층 내려간 조각이고, pin은 한 층 올라간 핀이다. */
  const lever = (loops: readonly Loop[], foot?: Loop, pin?: Loop): THREE.Mesh => {
    const plate = createFlatPartGeometry(unionShape(loops), TH, { chamfer: 0.012, bore: POST_BORE });
    if (!foot) return new THREE.Mesh(plate, mats.leverSteel);
    const geometry = mergeSolids([
      plate, slabGeometry(loopShape(foot), drop - TH / 2, -TH / 2 + 0.05, { chamfer: 0.01 }),
      ...(pin ? [slabGeometry(loopShape(pin), 0, rise + TH / 2, { chamfer: 0.01 })] : []),
    ]);
    geometry.userData.boreRadius = POST_BORE;
    return new THREE.Mesh(geometry, mats.leverSteel);
  };
  const carry = polar(CARRY_PIN.at, CARRY_AZIMUTH);
  const slide = add('repeaterSlide', lever(slideLoops(), discLoop(carry, CARRY_PIN.radius)),
    SLIDE_POST, S.s8, '리피터 슬라이드',
    '케이스의 리피터 손잡이가 끝을 미는 작동 슬라이드다. 갈고리를 함께 돌려 끝까지 밀었을 때만 트리거를 놓게 하고, 스프링에 밀려 돌아오면서 트리거를 다시 장전한다.',
    [34, -14, 26]);
  const trigger = add('repeaterTriggerLever', lever(
    triggerLoops(), around(TRIGGER_POST, [CATCH_BLOCK])[0], discLoop(polar(PUSH_PIN.at, NOSE_AZIMUTH), PUSH_PIN.radius),
  ),
    TRIGGER_POST, S.s8, '리피터 트리거 레버',
    '스프링을 받은 채 갈고리에 걸려 있다가, 풀리는 순간 한 번에 튀어 랙 훅을 모두 들어 올리는 레버다. 랙 셋이 함께 스네일로 떨어진다.',
    [26, -28, 26]);
  const hook = add('repeaterAllOrNothing', lever(hookLoops()), SLIDE_POST, S.s7, '올-오어-나씽 피스',
    '슬라이드를 90% 넘게 밀어야 트리거를 놓는 갈고리다. 덜 밀면 트리거가 그대로 걸려 있어 아예 울리지 않는다. 절반만 밀어 시각을 잘못 알리는 일을 막는다.',
    [18, -24, 26]);

  const spring = (id: string, spec: SideSpring, z: number, nameKo: string, description: string, ex: [number, number, number]): THREE.Mesh => (
    add(id, sideBlade(spec, mats.springSteel), spec.root, z, nameKo, description, ex)
  );
  const springs = {
    slide: spring('repeaterSlideSpring', SPRINGS.slide, S.s8, '슬라이드 스프링',
      '손을 떼면 슬라이드를 제자리로 되돌리는 판스프링이다. 돌아오는 힘으로 트리거까지 다시 장전한다.', [36, -10, 26]),
    trigger: spring('repeaterTriggerSpring', SPRINGS.trigger, HOOK_Z.hour, '트리거 스프링',
      '갈고리에 걸린 트리거를 밀고 있다가, 풀리면 랙 훅을 단번에 들게 하는 판스프링이다.', [28, -32, 26]),
    hook: spring('repeaterAllOrNothingSpring', SPRINGS.hook, S.s7, '올-오어-나씽 스프링',
      '갈고리를 트리거의 턱 쪽으로 밀어 두는 판스프링이다.', [16, -28, 26]),
  };

  const plate = BRIDGE_FACES.repeaterPlate[1];
  const at = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
  const hardware: HardwareSpec[] = [
    // 슬라이드와 갈고리는 리피터 플레이트에 선 스터드 하나에 겹쳐 선다. 둘레의 칼라와 끝의 캡 나사가 높이를 잡는다.
    ...studAxles({ repeaterSlide: at(SLIDE_POST) }, plate, S.s8 + TH / 2 + 0.02, POST_RADIUS),
    {
      kind: 'washer', owner: 'repeaterSlide', ...at(SLIDE_POST), z: plate + 0.005, rInner: POST_RADIUS, rOuter: 0.7,
      thickness: S.s7 - TH / 2 - 0.02 - plate - 0.005,
    },
    // 트리거의 스터드는 앞 플레이트에 매달린다.
    ...studAxles({ repeaterTriggerLever: at(TRIGGER_POST) }, FRONT_PLATE_INNER_Z, S.s8 - TH / 2 - 0.02, POST_RADIUS),
    {
      kind: 'washer', owner: 'repeaterTriggerLever', ...at(TRIGGER_POST), z: S.s8 + TH / 2 + 0.02, rInner: POST_RADIUS, rOuter: 0.7,
      thickness: FRONT_PLATE_INNER_Z - S.s8 - TH / 2 - 0.025,
    },
    ...springPins(parts, ['repeaterSlideSpring', 'repeaterAllOrNothingSpring'], TH / 2, plate),
    ...springPins(parts, ['repeaterTriggerSpring'], TH / 2, FRONT_PLATE_INNER_Z),
    {
      kind: 'steadyPin', owner: 'repeaterSlide', ...at(STOP), z: FRONT_PLATE_INNER_Z - 0.005, r: 0.15, back: true,
      length: FRONT_PLATE_INNER_Z - 0.005 - (S.s8 - TH / 2),
    },
  ];
  return { group, parts, slide, trigger, hook, springs, hardware };
}

/** 슬라이드가 갈고리를 돌리고, 갈고리가 놓은 트리거가 랙 훅을 민다. knob은 케이스 밴드에서 슬라이드의 끝을 미는 손잡이다. */
export function registerRepeaterTrigger(graph: MechanismGraph, handle: RepeaterTriggerHandle, knob?: THREE.Object3D): void {
  graph.add(new SlideNode(handle.slide));
  if (knob) graph.add(new SolvedLeverNode('repKnob', [TRIGGER_IDS.slide], knob, repeaterKnobAngle));
  graph.add(new TriggerNode(handle.trigger));
  graph.add(new AllOrNothingNode(handle.hook));
  const ids = TRIGGER_IDS;
  for (const [key, leverId] of [['slide', ids.slide], ['trigger', ids.trigger], ['hook', ids.allOrNothing]] as const) {
    graph.add(new LeverSpringNode({
      id: `${leverId}Spring`, leverId, leverRest: 0, object: handle.springs[key], gain: SPRINGS[key].gain,
    }));
  }
}
