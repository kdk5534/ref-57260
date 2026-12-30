// 케이스의 소네리 셀렉터 둘과 함께 도는 선택 링과 점퍼, 두 링을 읽어 8시 모드 바늘을 돌리는 모드 레버를 조립하는 모듈(그룹 G)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry, slabGeometry, bladeGeometry } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { createGearGeometry, gearInfo, toothOutline } from '../../geometry/involuteGear';
import { innerRackLoop } from '../../geometry/handWheel';
import { capsuleLoop, discLoop, loopShape, unionShape } from '../../geometry/outlineUnion';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import { GearNode, LeverSpringNode, SolvedLeverNode, type EvalContext, type MechanismGraph, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { CASE_CONTROLS } from './caseExterior';
import { arborBore, springPins, stopWashers, studAxles, BRIDGE_FACES, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec } from './hardware';
import { direction, distance, polar, type Loop, type Pt } from './planarContact';
import { REP_THICKNESS } from './repeater';
import { sideSpring } from './sideSpring';
import {
  DETENT, DETENT_NOSE, detentAngle, MODE_ANGLES, MODE_GEAR, MODE_NOSE, MODE_NOSE_AT, MODE_POST, MODE_STEP, modeLeverAngle, RING, RING_Z,
  ringCorners, ringEdge, SILENCE_RACK, SELECTOR_IDS, SELECTOR_KEY, type SelectorAngles, type SelectorRing,
} from './selectorLayout';
import type { SonnerieMode } from '../../core/striking';
import { SON_JEWEL_RADIUS, SON_POS } from './sonnerie';
import { HOLD_PIN } from './strikeHooks';

const TH = REP_THICKNESS;
const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;

// ────────────────────────────────────────────────────────────────────────────
// 1. 링 — 앞 플레이트에 매달린 스터드가 긴 구멍을 지나 붙잡는다
// ────────────────────────────────────────────────────────────────────────────

/** 링의 양 끝 방위(rad). */
const SPAN: Readonly<Record<SelectorRing, readonly [number, number]>> = {
  silence: [199 * DEG, 288.8 * DEG], strike: [200 * DEG, 308 * DEG],
};
/** 안내 스터드가 선 반지름과 굵기, 긴 구멍의 여유와 둘레의 살(mm). */
const GUIDE = { radius: 34.7, stud: 0.26, play: 0.03, wall: 0.32 } as const;
/** 안내 스터드의 방위(rad). 앞 셋은 두 링을 함께, 마지막은 G·P 링의 먼 끝을 잡는다. */
const GUIDES: Readonly<Record<SelectorRing, readonly number[]>> = {
  silence: [213, 251, 276.7].map((d) => d * DEG), strike: [213, 251, 276.7, 303.5].map((d) => d * DEG),
};
/** 손잡이가 가운데에서 가장 멀리 가는 각(rad). */
const reachOf = (positions: readonly number[]): number => Math.max(...positions.map(Math.abs)) / CASE_CONTROLS.knobRadius;
const KNOBS: Readonly<Record<SelectorRing, { theta: number; reach: number }>> = {
  silence: { theta: CASE_CONTROLS.sonnerie.theta, reach: reachOf(CASE_CONTROLS.sonnerie.positions) },
  strike: { theta: CASE_CONTROLS.strikeMode.theta, reach: reachOf(CASE_CONTROLS.strikeMode.positions) },
};

/** 반지름 r0~r1, 방위 a0~a1의 부채꼴 조각(반시계). */
function sector(r0: number, r1: number, a0: number, a1: number): Pt[] {
  const n = Math.max(2, Math.ceil((a1 - a0) / 0.02));
  const at = (i: number): number => a0 + ((a1 - a0) * i) / n;
  return [
    ...Array.from({ length: n + 1 }, (_, i) => polar(r1, at(i))), ...Array.from({ length: n + 1 }, (_, i) => polar(r0, at(n - i))),
  ];
}
/** 링 몸통: 바깥은 원호이고 안쪽 변에 단과 골이 있다. */
function bodyLoop(ring: SelectorRing): Pt[] {
  const [from, to] = SPAN[ring];
  const n = Math.ceil((to - from) / 0.02);
  const even = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const corners = ringCorners(ring).filter((a) => a > from && a < to);
  // 꺾인 점과 거의 겹치는 고른 점은 뺀다.
  const inner = [...corners, ...even.filter((a) => corners.every((c) => Math.abs(c - a) > 0.002))].sort((a, b) => b - a);
  return [...even.map((a) => polar(RING.outer, a)), ...inner.map((a) => polar(ringEdge(ring, a), a))];
}
/** 링 판: 몸통, 안내 구멍이 뚫린 귀, 케이스 손잡이 쪽으로 나간 귀. */
function ringShape(ring: SelectorRing): THREE.Shape {
  const { theta, reach } = KNOBS[ring];
  const half = GUIDE.stud + GUIDE.play;
  const reachMm = reach * GUIDE.radius;
  const ears = GUIDES[ring].map((a): Loop => {
    const w = (reachMm + half + GUIDE.wall) / GUIDE.radius;
    return sector(GUIDE.radius - half - GUIDE.wall, RING.inner + 0.2, a - w, a + w);
  });
  const tab = (RISER.width / 2) / RISER.inner;
  const rack = ring === 'silence' ? [innerRackLoop(SILENCE_RACK.teeth, SILENCE_RACK.azimuth, SILENCE_RACK.half, RING.inner + 0.2)] : [];
  const shape = unionShape([bodyLoop(ring), ...ears, ...rack, sector(RING.outer - 0.2, RISER.outer, theta - tab, theta + tab)]);
  for (const a of GUIDES[ring]) {
    const w = reach;
    const cap = (end: number, start: number): Pt[] => Array.from({ length: 9 }, (_, i) => (
      polar(half, start + (Math.PI * i) / 8, polar(GUIDE.radius, end))));
    const arc = (r: number, a0: number, a1: number): Pt[] => [0.25, 0.5, 0.75].map((t) => polar(r, a0 + (a1 - a0) * t));
    const slot = [
      ...arc(GUIDE.radius + half, a - w, a + w), ...cap(a + w, a + w), ...arc(GUIDE.radius - half, a + w, a - w), ...cap(a - w, a - w + Math.PI),
    ];
    shape.holes.push(new THREE.Path(slot.map(([x, y]) => new THREE.Vector2(x, y))));
  }
  return shape;
}

/** 링에서 케이스 손잡이의 높이(z 0)까지 무브먼트와 케이스 사이로 내려가는 기둥과, 손잡이의 심을 무는 갈래(mm). */
const RISER = { inner: 36.5, outer: 37.35, width: 1.7, foot: -0.8, fork: 0.7 } as const;
function riserGeometry(ring: SelectorRing): THREE.BufferGeometry {
  const { width, foot, fork, inner, outer } = RISER;
  const top = RING_Z[ring] - 0.02;
  const [w, s] = [width / 2, CASE_CONTROLS.stem.halfWidth + 0.03];
  const shape = loopShape([[-w, foot], [-s, foot], [-s, fork], [s, fork], [s, foot], [w, foot], [w, top], [-w, top]]);
  // 로컬 x는 둘레 방향, y는 무브먼트의 z, z는 반지름 방향이다.
  const [cs, sn] = [Math.cos(KNOBS[ring].theta), Math.sin(KNOBS[ring].theta)];
  return slabGeometry(shape, inner, outer, { chamfer: 0.05 }).applyMatrix4(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(-sn, cs, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(cs, sn, 0),
  ));
}
function ringGeometry(ring: SelectorRing): THREE.BufferGeometry {
  const solids = [createFlatPartGeometry(ringShape(ring), TH, { chamfer: 0.015 }), riserGeometry(ring).translate(0, 0, -RING_Z[ring])];
  // G·P 링의 먼 끝에서 내려선 핀이 그랑 소네리일 때 쁘띠 훅을 들어 둔다.
  if (ring === 'strike') {
    solids.push(slabGeometry(loopShape(discLoop(HOLD_PIN.at, HOLD_PIN.radius)), HOLD_PIN.foot - RING_Z.strike, 0, { chamfer: 0.01 }));
  }
  return mergeSolids(solids);
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 점퍼와 모드 레버
// ────────────────────────────────────────────────────────────────────────────

const DETENT_BLADE = { width: 0.11, length: distance(DETENT.root, DETENT_NOSE), angle: direction(DETENT.root, DETENT_NOSE) } as const;
function detentGeometry(): THREE.BufferGeometry {
  const { length, width } = DETENT_BLADE;
  const geometry = mergeSolids([
    bladeGeometry(length, width, TH), slabGeometry(loopShape(discLoop([length, 0], DETENT.nose)), -TH / 2, TH / 2, { chamfer: 0.012 }),
  ]);
  geometry.userData.blade = { length, width, thickness: TH };
  return geometry;
}

const MODE_POST_RADIUS = 0.4;
const MODE_BORE = MODE_POST_RADIUS + SLEEVE_GAP;
/** 부채꼴 이의 양 끝(레버 각 0에서의 방위, 이 사이 골)과 팔의 방위. 레버가 두 칸 도는 내내 물려 있다. */
const RACK = { from: 13.5 * DEG, to: 34.5 * DEG, arm: 24 * DEG, web: 0.55, width: 0.6 } as const;
/** 모드 레버의 윤곽(축이 원점, 그랑 자세). */
function modeLeverLoops(): Loop[] {
  const params = { module: MODE_GEAR.module, teeth: MODE_GEAR.segment, thickness: TH };
  const { rootRadius } = gearInfo(params);
  const pitch = TWO_PI / params.teeth;
  const teeth = toothOutline(params).map((v) => ({ r: v.length(), a: Math.atan2(v.y, v.x) }))
    .filter((v) => v.a > RACK.from + 0.1 * pitch && v.a < RACK.to - 0.1 * pitch).sort((u, v) => u.a - v.a);
  const inner = rootRadius - RACK.web;
  const rack = [
    polar(rootRadius, RACK.from), ...teeth.map((v) => polar(v.r, v.a)), polar(rootRadius, RACK.to),
    ...Array.from({ length: 9 }, (_, i) => polar(inner, RACK.to + ((RACK.from - RACK.to) * i) / 8)),
  ];
  const nose: Pt = [MODE_NOSE_AT[0] - MODE_POST[0], MODE_NOSE_AT[1] - MODE_POST[1]];
  return [
    discLoop([0, 0], 0.75), capsuleLoop([0, 0], nose, 2 * MODE_NOSE), rack, capsuleLoop([0, 0], polar(rootRadius - 0.3, RACK.arm), RACK.width),
  ];
}
/** 모드 레버의 코를 링의 안쪽 변에 붙이는 스프링. */
const MODE_SPRING = sideSpring(MODE_POST, RACK.arm, RACK.width, 2.0, [-26.24, -5.12], 0.08, 2 * MODE_STEP);

// ────────────────────────────────────────────────────────────────────────────
// 3. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

export interface StrikeSelectorsHandle {
  group: THREE.Group;
  parts: PartEntry[];
  rings: Readonly<Record<SelectorRing, THREE.Mesh>>;
  detents: Readonly<Record<SelectorRing, THREE.Mesh>>;
  modeLever: THREE.Mesh;
  modeSpring: THREE.Mesh;
  modePinion: THREE.Mesh;
  hardware: HardwareSpec[];
}

export function buildStrikeSelectors(mats: WatchMaterials): StrikeSelectorsHandle {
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

  const rings = {
    silence: add('sonnerieSilenceRing', new THREE.Mesh(ringGeometry('silence'), mats.leverSteel), [0, 0], RING_Z.silence, '침묵 선택 링',
      '케이스의 S·N·C 셀렉터와 한 몸으로 무브먼트 가장자리를 도는 부채꼴 링이다. 안쪽 변의 단으로 S에서는 야간 레버를 밀고, C에서는 침묵 레버를 막아 낮처럼 치게 한다. 안쪽 이는 지금 자리를 보이는 디스크를 돌린다.',
      [-10, -36, 30]),
    strike: add('sonnerieStrikeRing', new THREE.Mesh(ringGeometry('strike'), mats.leverSteel), [0, 0], RING_Z.strike, '그랑/쁘띠 선택 링',
      '케이스의 G·P 셀렉터와 한 몸으로 도는 부채꼴 링이다. G에서는 끝의 핀이 쁘띠 훅을 들어 두어 쿼터마다 시도 치고, P에서는 놓아주어 정시에만 시를 친다.',
      [-8, -38, 34]),
  } as const;
  const detent = (id: string, ring: SelectorRing, nameKo: string, description: string): THREE.Mesh => {
    const blade = new THREE.Mesh(detentGeometry(), mats.springSteel);
    blade.rotation.z = DETENT_BLADE.angle;
    return add(id, blade, DETENT.root, RING_Z[ring], nameKo, description, [-18, -28, ring === 'silence' ? 29 : 33]);
  };
  const detents = {
    silence: detent('sonnerieSilenceDetent', 'silence', '침묵 선택 점퍼', '코를 링의 골 셋에 떨어뜨려 S·N·C 셀렉터를 제자리에 붙잡는 판스프링이다.'),
    strike: detent('sonnerieStrikeDetent', 'strike', '그랑/쁘띠 선택 점퍼', '코를 링의 골 둘에 떨어뜨려 G·P 셀렉터를 제자리에 붙잡는 판스프링이다. 침묵 선택 점퍼와 핀 하나에 겹쳐 선다.'),
  };

  const [noseX, noseY] = [MODE_NOSE_AT[0] - MODE_POST[0], MODE_NOSE_AT[1] - MODE_POST[1]];
  const modeGeometry = mergeSolids([
    createFlatPartGeometry(unionShape(modeLeverLoops()), TH, { bore: MODE_BORE, chamfer: 0.012 }),
    // 코는 위로 솟아 두 링을 함께 짚는다.
    slabGeometry(loopShape(discLoop([noseX, noseY], MODE_NOSE)), 0, RING_Z.strike + TH / 2 - RING_Z.silence, { chamfer: 0.01 }),
  ]);
  modeGeometry.userData.boreRadius = MODE_BORE;
  const modeLever = add('sonnerieModeLever', new THREE.Mesh(modeGeometry, mats.leverSteel), MODE_POST, RING_Z.silence, '소네리 모드 레버',
    '두 선택 링의 안쪽 변을 한 코로 함께 읽는 레버다. 단이 없으면 그랑, 낮은 단이면 쁘띠, 높은 단이면 침묵에 서고, 부채꼴 이로 모드 바늘의 피니언을 60°씩 돌린다.',
    [-34, -14, 30]);
  // 고정단이 팔의 끝 쪽에 있어, 날은 뒤집지 않아야 레버에서 먼 쪽으로 휜다.
  const modeBlade = new THREE.Mesh(bladeGeometry(MODE_SPRING.length, MODE_SPRING.width, TH), mats.springSteel);
  modeBlade.rotation.z = MODE_SPRING.angle;
  const modeSpring = add('sonnerieModeLeverSpring', modeBlade, MODE_SPRING.root, RING_Z.silence, '모드 레버 스프링',
    '모드 레버의 코를 링에 붙여 두는 판스프링이다.', [-30, -4, 30]);
  const modePinion = add('sonnerieModePinion', new THREE.Mesh(createGearGeometry({
    module: MODE_GEAR.module, teeth: MODE_GEAR.pinion, thickness: TH, boreRadius: arborBore({ r: SON_JEWEL_RADIUS }),
  }), mats.pinion), [SON_POS.modePinion.x, SON_POS.modePinion.y], RING_Z.silence, '소네리 모드 피니언',
  '모드 레버의 부채꼴 이에 물린 12날 피니언이다. 축이 앞 플레이트 위로 올라가 기어 열로 8시 모드 바늘을 GS·PS·0 자리에 세운다.',
  [-26, -6, 30]);

  const guideAt = (a: number): { x: number; y: number } => ({ x: GUIDE.radius * Math.cos(a), y: GUIDE.radius * Math.sin(a) });
  const { x, y } = SON_POS.modePinion;
  const post = { sonnerieModeLever: { x: MODE_POST[0], y: MODE_POST[1] } };
  const below = (ring: SelectorRing): number => RING_Z[ring] - TH / 2 - 0.02;
  const collar = (owner: string, at: { x: number; y: number }, r: number, rOuter: number, from: number): HardwareSpec => (
    { kind: 'washer', owner, ...at, z: from, rInner: r, rOuter, thickness: FRONT_PLATE_INNER_Z - 0.005 - from }
  );
  const hardware: HardwareSpec[] = [
    // 링의 안내 스터드: 플레이트 밑의 칼라와 끝의 와셔 사이에서 링이 미끄러진다.
    ...GUIDES.strike.flatMap((a, i): HardwareSpec[] => {
      const ring = i < GUIDES.silence.length ? 'silence' : 'strike';
      const owner = ring === 'silence' ? 'sonnerieSilenceRing' : 'sonnerieStrikeRing';
      const at = guideAt(a);
      return [
        ...studAxles({ [owner]: at }, FRONT_PLATE_INNER_Z, below(ring) - 0.09, GUIDE.stud, false),
        collar(owner, at, GUIDE.stud, 0.55, RING_Z.strike + TH / 2 + 0.02), ...stopWashers({ [owner]: at }, below(ring), GUIDE.stud, true),
      ];
    }),
    // 점퍼 둘은 핀 하나에 겹쳐 선다.
    ...springPins(parts, ['sonnerieSilenceDetent', 'sonnerieModeLeverSpring'], TH / 2, FRONT_PLATE_INNER_Z),
    ...studAxles(post, FRONT_PLATE_INNER_Z, RING_Z.silence - TH / 2 - 0.03, MODE_POST_RADIUS),
    collar('sonnerieModeLever', post.sonnerieModeLever, MODE_POST_RADIUS, 0.6, RING_Z.silence + TH / 2 + 0.02),
    // 모드 피니언의 아버는 소네리 앞 브릿지와 앞 플레이트의 구멍에서 돌며 다이얼 밑까지 올라가 바늘로 가는 첫 휠(핸드 웍스)을 싣는다.
    // 브릿지 윗면과 플레이트 밑면의 칼라 둘이 위아래로 밀리지 않게 잡는다.
    {
      kind: 'arbor', owner: 'sonnerieModePinion', x, y, r: SON_JEWEL_RADIUS,
      zBottom: BRIDGE_FACES.sonnerieTopBridge[0], zTop: 15.66, bottom: 'plain', top: 'plain',
    },
    ...[BRIDGE_FACES.sonnerieTopBridge[1] + 0.02, FRONT_PLATE_INNER_Z - 0.12].map((z): HardwareSpec => (
      { kind: 'washer', owner: 'sonnerieModePinion', x, y, z, rInner: SON_JEWEL_RADIUS * ARBOR_BODY_RATIO, rOuter: 0.56, thickness: 0.1 }
    )),
  ];
  return { group, parts, rings, detents, modeLever, modeSpring, modePinion, hardware };
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 손으로 옮기는 케이스 손잡이. */
class KnobNode implements MechanismNode {
  readonly inputs: readonly string[] = [];
  constructor(readonly id: string, private readonly ring: SelectorRing, readonly object?: THREE.Object3D) {}
  evaluate(ctx: EvalContext): number { return (ctx.state[SELECTOR_KEY] as SelectorAngles)[this.ring]; }
}

/** 손잡이 → 링 → 점퍼·모드 레버 → 모드 피니언. knobs는 케이스 밴드에 달린 손잡이다. */
export function registerStrikeSelectors(
  graph: MechanismGraph, handle: StrikeSelectorsHandle, knobs?: Readonly<Record<SelectorRing, THREE.Object3D>>,
): void {
  const ids = SELECTOR_IDS;
  for (const [ring, knob, id] of [['silence', ids.silenceKnob, ids.silenceRing], ['strike', ids.strikeKnob, ids.strikeRing]] as const) {
    graph.add(new KnobNode(knob, ring, knobs?.[ring]));
    graph.add(new GearNode({ id, driverId: knob, driverTeeth: 1, teeth: 1, coaxial: true, object: handle.rings[ring] }));
    graph.add(new SolvedLeverNode(`${id}Detent`, [id], handle.detents[ring], (angle) => DETENT_BLADE.angle + detentAngle(ring, angle)));
  }
  graph.add(new SolvedLeverNode(ids.modeLever, [ids.silenceRing, ids.strikeRing], handle.modeLever, (silence, strike) => (
    modeLeverAngle({ silence, strike }))));
  graph.add(new LeverSpringNode({
    id: `${ids.modeLever}Spring`, leverId: ids.modeLever, leverRest: 0, object: handle.modeSpring, gain: MODE_SPRING.gain,
  }));
  graph.add(new GearNode({
    id: ids.modePinion, driverId: ids.modeLever, driverTeeth: MODE_GEAR.segment, teeth: MODE_GEAR.pinion,
    theta: direction(MODE_POST, [SON_POS.modePinion.x, SON_POS.modePinion.y]), object: handle.modePinion,
  }));
}

/** 모드 레버가 서 있는 자리에서 모드를 되읽는다. */
export function readSonnerieMode(out: ReadonlyMap<string, number>): SonnerieMode {
  const a = out.get(SELECTOR_IDS.modeLever);
  if (a === undefined) throw new Error('strikeSelectors: 그래프 출력에 모드 레버 값이 없다');
  const gap = (mode: SonnerieMode): number => Math.abs(MODE_ANGLES[mode] - a);
  return (['grande', 'petite', 'silence'] as const).reduce((best, mode) => (gap(mode) < gap(best) ? mode : best));
}
