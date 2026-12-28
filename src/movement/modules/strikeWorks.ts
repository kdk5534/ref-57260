// 타격 배럴에서 건너온 힘을 차동 셋으로 핀 드럼·시·쿼터·분 축에 차례로 넘기는 트레인을 조립하는 모듈(그룹 G)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry, internalToothOutline, toothOutline } from '../../geometry/involuteGear';
import { boreLoop, circlePoints, createFlatPartGeometry, pushPlate, ringSteps, SolidBuilder } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { tube } from '../../geometry/handWheel';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import { DifferentialNode, GearNode, meshedAngle, MechanismGraph } from '../graph';
import type { PartEntry } from '../assembly';
import { jewelSeatZ } from '../hardware';
import {
  arborBore, overhungArbors, studAxles, BACK_PLATE_INNER_Z, BRIDGE_FACES, SLEEVE_GAP, type HardwareSpec,
} from './hardware';
import { direction, type Pt } from './planarContact';
import { PlanetNode, planetAzimuth, PLANET_COUNT, RING_INNER } from './powerReserve';
import { REP_SLICE, REP_THICKNESS } from './repeater';
import { SON_IDS, SON_JEWEL_RADIUS, SON_POS, SON_TEETH, SON_Z, StrikeAngleNode } from './sonnerie';
import { camOutline, CAM_THICKNESS, DRUM_TRACK_Z, drumPinAngle, HAMMER_CAMS, PIN_DRUM } from './strikeContacts';
import {
  CROSSING, crossingPositions, DRUM_PINS, DRUM_SECONDS, PLANET_MODULE, PLANET_TEETH, STRIKE_IDS, STRIKE_MODULE, STRIKE_POS, STRIKE_TEETH,
  type StrikeSection,
} from './strikePlan';
import { LOCK_Z } from './strikeLocks';
import { palletAngle } from './strikeRacks';

const TWO_PI = Math.PI * 2;

// ────────────────────────────────────────────────────────────────────────────
// 1. 층과 치수
// ────────────────────────────────────────────────────────────────────────────

/**
 * 차동 셋이 놓이는 여섯 층의 z(mm, 두께 가운데). 리피터 플레이트 바로 밑이다. 드럼 차동은 아래에서부터 링·물림·캐리어·태양 휠이고,
 * 시 차동은 캐리어·물림·링, 쿼터 차동은 거꾸로 링·물림·캐리어라 이웃한 두 몸체가 같은 층에서 물린다.
 */
export const STRIKE_LAYER = [7.28, 7.56, 7.84, 8.12, 8.4, 8.68] as const;
export const STRIKE_THICKNESS = 0.2;
/** 배럴에서 건너오는 열의 층(mm). */
const CROSSING_Z = SON_Z.crossing;

const TH = STRIKE_THICKNESS;
const HALF = TH / 2;
const L = STRIKE_LAYER;
const T = STRIKE_TEETH;
const ARBOR_R = SON_JEWEL_RADIUS * ARBOR_BODY_RATIO;
/** 아버에 압입하는 구멍과, 아버 둘레를 헛도는 구멍. */
const PRESS_BORE = arborBore({ r: SON_JEWEL_RADIUS });
const FREE_BORE = ARBOR_R + SLEEVE_GAP;
/** 브릿지와 플레이트에서 타격 축과 해머 아버가 도는 구멍의 반지름(mm). */
export const STRIKE_SHAFT_BORE = FREE_BORE;
/** 드럼 차동의 태양과 그 휠을 잇는 슬리브의 바깥 반지름. 캐리어가 이 둘레를 돈다. */
const SUN_SLEEVE = 0.5;
/** 유성 핀의 반지름과 궤도(mm), 링 벽의 바깥 반지름. */
const PLANET_PIN = 0.15;
const PLANET_ORBIT = ((PLANET_TEETH.sun + PLANET_TEETH.planet) * PLANET_MODULE) / 2;
const RING_WALL = 2.43;

const vec = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
const { first: P_FIRST, second: P_SECOND } = crossingPositions([SON_POS.intermediate.x, SON_POS.intermediate.y]);
export const CROSSING_POS = { first: P_FIRST, second: P_SECOND } as const;

// ────────────────────────────────────────────────────────────────────────────
// 2. 형상
// ────────────────────────────────────────────────────────────────────────────

const gear = (module: number, teeth: number, bore: number): THREE.BufferGeometry => createGearGeometry({
  module, teeth, thickness: TH, boreRadius: bore, flankSamples: 3, boss: false,
});
const lifted = (geometry: THREE.BufferGeometry, z: number): THREE.BufferGeometry => geometry.clone().translate(0, 0, z);

/** 안쪽에 이를 깎은 벽과, 축에 앉는 바닥이 한 몸인 링. 바닥 테두리에 바깥 이를 깎을 수 있다. 원점은 바닥 층의 가운데다. */
function ringGeometry(cup: number, mesh: number, bore: number, outerTeeth?: number): THREE.BufferGeometry {
  const up = mesh > cup;
  const wall = { points: circlePoints(RING_WALL, ringSteps(RING_WALL)), chamfer: 0 };
  const inner = { points: internalToothOutline(PLANET_MODULE, PLANET_TEETH.ring, RING_INNER.addendum, RING_INNER.play), chamfer: 0 };
  const rim = outerTeeth === undefined
    ? wall : { points: toothOutline({ module: STRIKE_MODULE, teeth: outerTeeth, thickness: 1, flankSamples: 3 }), chamfer: 0 };
  const b = new SolidBuilder();
  const reach = mesh - cup;
  pushPlate(b, rim, [{ points: boreLoop(bore), chamfer: 0 }], -HALF, HALF);
  pushPlate(b, wall, [inner], up ? HALF : reach - HALF, up ? reach + HALF : -HALF);
  return b.build();
}

/** 바깥 이를 깎은 캐리어 판에 유성 핀 넷이 선 몸체. 원점은 판의 가운데다. */
function carrierGeometry(teeth: number, reach: number, bore: number): THREE.BufferGeometry {
  const end = reach + Math.sign(reach) * HALF;
  const pins = Array.from({ length: PLANET_COUNT }, (_, k) => tube(0, PLANET_PIN, 0, end)
    .translate(PLANET_ORBIT * Math.cos(planetAzimuth(k)), PLANET_ORBIT * Math.sin(planetAzimuth(k)), 0));
  return mergeSolids([gear(STRIKE_MODULE, teeth, bore), ...pins]);
}

/** 핀 드럼: 통과 멜로디 40음의 핀, 드럼 차동의 링. 높이는 무브먼트 좌표 그대로다. */
function drumGeometry(): THREE.BufferGeometry {
  const { bodyRadius, pinRadius, pinHalf, pinHeight, bottomZ, topZ } = PIN_DRUM;
  // 핀은 통에 0.15 박혀 핀 끝 원까지 나온다.
  const length = pinRadius - bodyRadius + 0.15;
  const pins = DRUM_PINS.map(({ gong, seconds }) => {
    const a = drumPinAngle(gong, seconds);
    const r = pinRadius - length / 2;
    return new THREE.BoxGeometry(length, 2 * pinHalf, 2 * pinHeight).rotateZ(a)
      .translate(r * Math.cos(a), r * Math.sin(a), DRUM_TRACK_Z[gong]);
  });
  return mergeSolids([tube(PRESS_BORE, bodyRadius, bottomZ, topZ), ...pins, lifted(ringGeometry(L[0], L[1], PRESS_BORE), L[0])]);
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 물림의 위상
// ────────────────────────────────────────────────────────────────────────────

const theta = (from: Pt, to: Pt): number => direction(from, to);

/** 배럴과 드럼·시·쿼터 축이 모두 각 0일 때 물림이 정하는 분 피니언의 각. 분 축의 부품은 이 각을 0으로 삼아 깎는다. */
const MINUTE_HOME = (() => {
  const start: Pt = [SON_POS.intermediate.x, SON_POS.intermediate.y];
  const barrel: Pt = [SON_POS.barrelWheel.x, SON_POS.barrelWheel.y];
  let a = meshedAngle(0, SON_TEETH.barrelWheel, SON_TEETH.intermediatePinion, theta(barrel, start));
  a = meshedAngle(a, CROSSING.start, CROSSING.first, theta(start, P_FIRST));
  a = meshedAngle(a, CROSSING.first, CROSSING.second, theta(P_FIRST, P_SECOND));
  a = meshedAngle(a, CROSSING.second, CROSSING.input, theta(P_SECOND, STRIKE_POS.input));
  const drumSun = 4 * meshedAngle(a, CROSSING.output, T.drumCarrier, theta(STRIKE_POS.input, STRIKE_POS.drum));
  const hourRing = (4 / 3) * meshedAngle(drumSun, T.drumSun, T.hourCarrier, theta(STRIKE_POS.drum, STRIKE_POS.hour));
  const transfer = meshedAngle(hourRing, T.hourRing, T.transfer, theta(STRIKE_POS.hour, STRIKE_POS.transfer));
  const quarterRing = (4 / 3) * meshedAngle(transfer, T.transfer, T.quarterCarrier, theta(STRIKE_POS.transfer, STRIKE_POS.quarter));
  return meshedAngle(quarterRing, T.quarterRing, T.minutePinion, theta(STRIKE_POS.quarter, STRIKE_POS.minute));
})();

// ────────────────────────────────────────────────────────────────────────────
// 4. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 유성 차동의 캐리어와 그 위에서 도는 유성 넷. */
interface CarrierAssembly { group: THREE.Group; planets: readonly THREE.Object3D[] }

export interface StrikeWorksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  first: THREE.Object3D;
  second: THREE.Object3D;
  input: THREE.Object3D;
  drum: THREE.Object3D;
  drumSun: THREE.Object3D;
  drumCarrier: CarrierAssembly;
  hourCarrier: CarrierAssembly;
  quarterCarrier: CarrierAssembly;
  hourRing: THREE.Object3D;
  quarterRing: THREE.Object3D;
  transfer: THREE.Object3D;
  /** 시·쿼터·분 축에 박힌 캠 묶음. */
  cams: Readonly<Record<StrikeSection, THREE.Object3D>>;
  hardware: HardwareSpec[];
}

export function buildStrikeWorks(mats: WatchMaterials): StrikeWorksHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string, ex: [number, number, number],
  ): void => {
    group.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'G' });
  };
  const at = <O extends THREE.Object3D>(object: O, [x, y]: Pt, z: number): O => {
    object.position.set(x, y, z);
    return object;
  };
  const place = (geometry: THREE.BufferGeometry, p: Pt, z: number, mat: THREE.Material): THREE.Mesh => (
    at(new THREE.Mesh(geometry, mat), p, z)
  );

  // ── 배럴에서 투르비용 아래쪽을 돌아 건너오는 열 ──────────────────────────
  const first = place(gear(CROSSING.module, CROSSING.first, PRESS_BORE), P_FIRST, CROSSING_Z, mats.wheel);
  add('strikeTransferA', first, '타격 이륜 1',
    '타격 배럴의 중간 휠에서 힘을 받아 투르비용 아래쪽으로 건네는 43날 이륜이다. 타격 기구의 힘은 모두 배럴에서 이 길로 온다.', [-10, -18, 18]);
  const second = place(gear(CROSSING.module, CROSSING.second, PRESS_BORE), P_SECOND, CROSSING_Z, mats.wheel);
  add('strikeTransferB', second, '타격 이륜 2',
    '투르비용 바로 아래 6시 가장자리를 지나 이웃한 이륜과 차동 입력 휠을 잇는 26날 휠이다.', [-3, -24, 18]);
  const input = at(new THREE.Group(), STRIKE_POS.input, CROSSING_Z);
  const inputTop = new THREE.Mesh(gear(STRIKE_MODULE, CROSSING.output, PRESS_BORE), mats.wheel);
  inputTop.position.z = L[2] - CROSSING_Z;
  input.add(new THREE.Mesh(gear(CROSSING.module, CROSSING.input, PRESS_BORE), mats.wheel), inputTop);
  add('strikeInputWheel', input, '드럼 차동 입력 휠',
    '아래 28날로 힘을 받아 위 41날로 핀 드럼 차동의 캐리어를 돌리는 두 층짜리 휠이다. 배럴 한 바퀴에 네 바퀴 반을 돈다.', [4, -26, 18]);

  // ── 핀 드럼과 드럼 차동 ──────────────────────────────────────────────────
  const drum = at(new THREE.Group(), STRIKE_POS.drum, 0);
  drum.add(new THREE.Mesh(drumGeometry(), mats.wheel));
  add('sonneriePinDrum', drum, '웨스트민스터 핀 드럼',
    '4쿼터 멜로디 40음이 그대로 핀으로 박힌 원통이다. 한 시간분 차임이 정확히 한 바퀴이고, 핀이 지나가며 해머의 꼬리를 바로 들었다 놓는다. 위 끝의 링으로 첫 차동에 물려 돈다.',
    [10, -26, -4]);
  /** 캐리어 하나: 판과 핀, 핀마다 도는 유성. */
  const makeCarrier = (p: Pt, teeth: number, plate: number, mesh: number, bore: number): CarrierAssembly => {
    const carrier = at(new THREE.Group(), p, plate);
    carrier.add(new THREE.Mesh(carrierGeometry(teeth, mesh - plate, bore), mats.wheel));
    const planets = Array.from({ length: PLANET_COUNT }, (_, k) => {
      const planet = new THREE.Mesh(gear(PLANET_MODULE, PLANET_TEETH.planet, PLANET_PIN + 0.02), mats.pinion);
      planet.position.set(PLANET_ORBIT * Math.cos(planetAzimuth(k)), PLANET_ORBIT * Math.sin(planetAzimuth(k)), mesh - plate);
      carrier.add(planet);
      return planet;
    });
    return { group: carrier, planets };
  };
  const drumCarrier = makeCarrier(STRIKE_POS.drum, T.drumCarrier, L[2], L[1], SUN_SLEEVE + SLEEVE_GAP);
  add('strikeDrumCarrier', drumCarrier.group, '드럼 차동 캐리어',
    '유성 피니언 넷을 싣고 배럴의 힘으로 도는 캐리어다. 드럼이 풀려 있으면 드럼을, 드럼이 잠기면 태양 휠을 돌린다.', [10, -27, 20]);
  const drumSun = place(mergeSolids([
    gear(STRIKE_MODULE, T.drumSun, FREE_BORE), lifted(gear(PLANET_MODULE, PLANET_TEETH.sun, FREE_BORE), L[1] - L[3]),
    tube(FREE_BORE, SUN_SLEEVE, L[1] - L[3] + HALF, -HALF),
  ]), STRIKE_POS.drum, L[3], mats.wheel);
  add('strikeDrumSun', drumSun, '드럼 차동 태양 휠',
    '드럼이 멜로디를 다 치고 잠기면 캐리어의 힘을 받아 시 차동으로 넘기는 휠이다. 아래 끝의 10날 피니언이 유성 사이에 물려 있다.', [10, -28, 22]);

  // ── 시 축 ────────────────────────────────────────────────────────────────
  const hourCarrier = makeCarrier(STRIKE_POS.hour, T.hourCarrier, L[3], L[4], FREE_BORE);
  add('strikeHourCarrier', hourCarrier.group, '시 차동 캐리어',
    '드럼 차동에서 넘어온 힘으로 도는 캐리어다. 시 랙이 떨어져 있으면 시 축을, 시 축이 잠기면 바깥 링을 돌린다.', [15, -26, 20]);
  const hourRing = place(ringGeometry(L[5], L[4], FREE_BORE, T.hourRing), STRIKE_POS.hour, L[5], mats.wheel);
  add('strikeHourRing', hourRing, '시 차동 링',
    '시 축이 잠긴 뒤의 힘을 쿼터 쪽으로 넘기는 링이다. 안쪽 30날은 유성에, 바깥 40날은 이륜에 물린다.', [15, -27, 23]);
  const transfer = place(gear(STRIKE_MODULE, T.transfer, PRESS_BORE), STRIKE_POS.transfer, L[5], mats.wheel);
  add('strikeTransferC', transfer, '시·쿼터 차동 이륜', '시 차동의 링에서 쿼터 차동의 캐리어로 회전을 건네는 20날 이륜이다.', [15, -22, 23]);

  // ── 쿼터 축 ──────────────────────────────────────────────────────────────
  const quarterCarrier = makeCarrier(STRIKE_POS.quarter, T.quarterCarrier, L[5], L[4], FREE_BORE);
  add('strikeQuarterCarrier', quarterCarrier.group, '쿼터 차동 캐리어',
    '시 타종이 끝난 뒤의 힘을 받는 캐리어다. 쿼터 랙이 떨어져 있으면 쿼터 축을, 잠기면 바깥 링을 돌린다.', [12, -17, 23]);
  const quarterRing = place(ringGeometry(L[3], L[4], FREE_BORE, T.quarterRing), STRIKE_POS.quarter, L[3], mats.wheel);
  add('strikeQuarterRing', quarterRing, '쿼터 차동 링', '쿼터 축까지 잠긴 뒤에 분 피니언을 돌리는 링이다.', [12, -18, 20]);

  // ── 시·쿼터·분 축에 박힌 캠 ──────────────────────────────────────────────
  const camsOf = (section: StrikeSection, extra: THREE.Mesh): THREE.Group => {
    const cams = HAMMER_CAMS.filter((c) => c.section === section);
    const g = at(new THREE.Group(), STRIKE_POS[section], cams[0].z);
    for (const c of cams) {
      const shape = new THREE.Shape(camOutline(c).map(([x, y]) => new THREE.Vector2(x, y)));
      const mesh = new THREE.Mesh(createFlatPartGeometry(shape, CAM_THICKNESS, { bore: PRESS_BORE, chamfer: 0.02 }), mats.polishedSteel);
      mesh.position.z = c.z - cams[0].z;
      g.add(mesh);
    }
    extra.position.z -= cams[0].z;
    g.add(extra);
    return g;
  };
  const sun = (): THREE.Mesh => {
    const mesh = new THREE.Mesh(gear(PLANET_MODULE, PLANET_TEETH.sun, PRESS_BORE), mats.pinion);
    mesh.position.z = L[4];
    return mesh;
  };
  const pinion = new THREE.Mesh(gear(STRIKE_MODULE, T.minutePinion, PRESS_BORE), mats.pinion);
  pinion.rotation.z = MINUTE_HOME;
  pinion.position.z = L[3];
  const cams = { hour: camsOf('hour', sun()), quarter: camsOf('quarter', sun()), minute: camsOf('minute', pinion) };
  add('strikeHourCam', cams.hour, '시 타격 캠',
    '시 축에 박힌 세 갈래 달팽이 캠이다. 한 갈래가 최저음 해머의 꼬리를 천천히 들어 올렸다가 벼랑에서 놓는다.', [16, -28, 12]);
  add('strikeQuarterCam', cams.quarter, '쿼터 타격 캠',
    '쿼터 축에 두 층으로 박힌 세 갈래 캠이다. 아래 캠이 딩을, 위 캠이 0.26초 뒤에 동을 친다.', [12, -16, 12]);
  add('strikeMinuteCam', cams.minute, '분 타격 캠',
    '분 축에 박힌 여섯 갈래 캠이다. 쿼터 차동의 링에 물린 15날 피니언이 돌리며, 한 갈래마다 고음 해머를 한 번 든다.', [18, -16, 14]);

  // ── 축과 받침 ────────────────────────────────────────────────────────────
  const top = BRIDGE_FACES.repeaterPlate[0];
  const collar = (owner: string, p: Pt, z: number, back: boolean, thickness: number): HardwareSpec => ({
    kind: 'washer', owner, x: p[0], y: p[1], z, rInner: ARBOR_R, rOuter: 0.6, thickness, back,
  });
  const camArbor = (owner: string, section: StrikeSection, slice: number): HardwareSpec => ({
    kind: 'arbor', owner, ...vec(STRIKE_POS[section]), r: SON_JEWEL_RADIUS,
    zBottom: jewelSeatZ(BRIDGE_FACES.hammerBridge[1], 1, SON_JEWEL_RADIUS), bottom: { mount: 'hammerBridge' },
    zTop: slice + REP_THICKNESS / 2 + 0.02, top: 'plain',
  });
  const idlerFloor = BRIDGE_FACES.sonnerieBridge[1];
  const hardware: HardwareSpec[] = [
    // 이륜 둘은 소네리 브릿지에 선 스터드를 돌고, 밑의 칼라가 휠을 층 높이에 받친다.
    ...([['strikeTransferA', P_FIRST], ['strikeTransferB', P_SECOND]] as const).flatMap(([owner, p]): HardwareSpec[] => [
      ...studAxles({ [owner]: vec(p) }, idlerFloor, CROSSING_Z + HALF + 0.02, PRESS_BORE - SLEEVE_GAP),
      { ...collar(owner, p, CROSSING_Z - HALF - 0.02, true, CROSSING_Z - HALF - 0.025 - idlerFloor), rInner: PRESS_BORE - SLEEVE_GAP } as HardwareSpec,
    ]),
    // 입력 휠의 두 층은 리피터 플레이트에 매달린 아버에 묶여 돈다.
    ...overhungArbors(
      { strikeInputWheel: vec(STRIKE_POS.input) }, 'repeaterPlate', BRIDGE_FACES.repeaterPlate[1], CROSSING_Z - HALF - 0.05, SON_JEWEL_RADIUS,
    ),
    // 드럼의 아버는 뒤 플레이트의 보석에서 리피터 플레이트의 구멍을 지나 멈춤 원판까지 올라간다. 위쪽 칼라가 태양 휠과 캐리어를 눌러 둔다.
    {
      kind: 'arbor', owner: 'sonneriePinDrum', ...vec(STRIKE_POS.drum), r: SON_JEWEL_RADIUS,
      zBottom: jewelSeatZ(BACK_PLATE_INNER_Z, 1, SON_JEWEL_RADIUS), bottom: { mount: 'backPlate' }, zTop: LOCK_Z.disc + REP_THICKNESS / 2 + 0.02, top: 'plain',
    },
    collar('strikeDrumSun', STRIKE_POS.drum, L[3] + HALF + 0.02, false, top - L[3] - HALF - 0.04),
    ...studAxles({ strikeTransferC: vec(STRIKE_POS.transfer) }, top, L[5] - HALF - 0.02, PRESS_BORE - SLEEVE_GAP),
    // 시·쿼터·분 축은 해머 브릿지의 보석에 서서 리피터 플레이트의 구멍을 지나 팔레트까지 올라간다.
    camArbor('repeaterHourPallet', 'hour', REP_SLICE.s4), camArbor('repeaterQuarterPallet', 'quarter', REP_SLICE.s5),
    camArbor('repeaterMinutePallet', 'minute', REP_SLICE.s6),
    collar('strikeHourCarrier', STRIKE_POS.hour, L[3] - HALF - 0.02, true, 0.12),
    collar('strikeQuarterRing', STRIKE_POS.quarter, L[3] - HALF - 0.02, true, 0.12),
  ];

  return {
    group, parts, first, second, input, drum, drumSun, drumCarrier, hourCarrier, quarterCarrier, hourRing, quarterRing, transfer, cams, hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/**
 * 배럴 대기어 → 중간 휠 → 이륜 → 차동 셋을 물림으로 잇는다. 잠금(드럼의 멈춤, 랙의 턱)이 정하는 것은 드럼·시·쿼터 축뿐이고, 나머지
 * 몸체와 분 축의 각은 모두 배럴의 각에서 물림으로 나온다. 소네리(registerSonnerie)의 중간 휠에서 이어지고 리피터의 팔레트로 넘어간다.
 */
export function registerStrikeWorks(graph: MechanismGraph, handle: StrikeWorksHandle): void {
  const ids = STRIKE_IDS;
  const p = STRIKE_POS;
  const start: Pt = [SON_POS.intermediate.x, SON_POS.intermediate.y];
  const mesh = (
    id: string, driverId: string, driverTeeth: number, teeth: number, from: Pt, to: Pt, object?: THREE.Object3D, keying = 0,
  ): void => {
    graph.add(new GearNode({ id, driverId, driverTeeth, teeth, theta: theta(from, to), object, keying }));
  };
  const planets = (id: string, sunId: string, carrierId: string, carrier: CarrierAssembly): void => {
    graph.add(new PlanetNode(`${id}Planets`, sunId, carrierId, carrier.planets));
  };
  mesh(ids.first, SON_IDS.intermediate, CROSSING.start, CROSSING.first, start, P_FIRST, handle.first);
  mesh(ids.second, ids.first, CROSSING.first, CROSSING.second, P_FIRST, P_SECOND, handle.second);
  mesh(ids.input, ids.second, CROSSING.second, CROSSING.input, P_SECOND, p.input, handle.input);

  mesh(ids.drumCarrier, ids.input, CROSSING.output, T.drumCarrier, p.input, p.drum, handle.drumCarrier.group);
  graph.add(new StrikeAngleNode(ids.drum, (d) => (-TWO_PI * d.turned.drum) / DRUM_SECONDS, handle.drum));
  graph.add(new DifferentialNode({
    id: ids.drumSun, inputA: ids.drumCarrier, inputB: ids.drum, weightA: 4, weightB: -3, object: handle.drumSun,
  }));
  planets(ids.drumCarrier, ids.drumSun, ids.drumCarrier, handle.drumCarrier);

  mesh(ids.hourCarrier, ids.drumSun, T.drumSun, T.hourCarrier, p.drum, p.hour, handle.hourCarrier.group);
  graph.add(new StrikeAngleNode(ids.hour, (d) => palletAngle('hour', d.turned.hour), handle.cams.hour));
  graph.add(new DifferentialNode({
    id: ids.hourRing, inputA: ids.hourCarrier, inputB: ids.hour, weightA: 4 / 3, weightB: -1 / 3, object: handle.hourRing,
  }));
  planets(ids.hourCarrier, ids.hour, ids.hourCarrier, handle.hourCarrier);

  mesh(ids.transfer, ids.hourRing, T.hourRing, T.transfer, p.hour, p.transfer, handle.transfer);
  mesh(ids.quarterCarrier, ids.transfer, T.transfer, T.quarterCarrier, p.transfer, p.quarter, handle.quarterCarrier.group);
  graph.add(new StrikeAngleNode(ids.quarter, (d) => palletAngle('quarter', d.turned.quarter), handle.cams.quarter));
  graph.add(new DifferentialNode({
    id: ids.quarterRing, inputA: ids.quarterCarrier, inputB: ids.quarter, weightA: 4 / 3, weightB: -1 / 3, object: handle.quarterRing,
  }));
  planets(ids.quarterCarrier, ids.quarter, ids.quarterCarrier, handle.quarterCarrier);

  mesh(ids.minute, ids.quarterRing, T.quarterRing, T.minutePinion, p.quarter, p.minute, handle.cams.minute, -MINUTE_HOME);
}
