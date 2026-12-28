// 핀 드럼을 쿼터마다 붙잡았다 놓는 잠금(릴리즈 캠·앵커·멈춤 원판)의 자리와 윤곽, 맞닿는 각을 풀고 조립하는 모듈(그룹 G)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { bladeGeometry, createFlatPartGeometry } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { tube } from '../../geometry/handWheel';
import { discLoop, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { GearNode, LeverSpringNode, requireInput, type EvalContext, type MechanismGraph, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { springPins, studAxles, arborBore, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec } from './hardware';
import { circleMeet, direction, distance, polar, settle, turn, turnLoop, type Loop, type Pt } from './planarContact';
import { QUARTER_ARBOR_PHASE, REP_ARBOR_BORE, REP_IDS, REP_POS, REP_THICKNESS } from './repeater';
import { DRUM_SECONDS, DRUM_STOP, DRUM_WARNING, drumSecondsBefore, QUARTERS, STRIKE_IDS, STRIKE_POS, type QuarterIndex } from './strikePlan';
import { SON_JEWEL_RADIUS } from './sonnerie';

const TWO_PI = Math.PI * 2;

// ────────────────────────────────────────────────────────────────────────────
// 1. 층과 자리
// ────────────────────────────────────────────────────────────────────────────

/**
 * 멈춤 원판, 원판에 선 핀의 끝(앵커의 턱이 내려오는 층), 앵커와 릴리즈 캠의 z(mm, 두께 가운데). 턱이 들릴 때 야간 침묵 24시간 휠
 * (윗면 12.39) 위로 지나간다.
 */
export const LOCK_Z = { disc: 11.93, pins: 12.5, anchor: 12.72 } as const;
const TH = REP_THICKNESS;

/** 앵커가 매달리는 기둥과 그 반지름(mm). 핀이 턱을 미는 힘이 이 축을 지나도록 턱의 방위를 여기서 정한다. */
export const LOCK_POST: Pt = [16.6, -22.2];
const POST_RADIUS = 0.4;
const POST_BORE = POST_RADIUS + SLEEVE_GAP;
const DRUM = STRIKE_POS.drum;
const CAM: Pt = [REP_POS.quarterArbor.x, REP_POS.quarterArbor.y];

// ────────────────────────────────────────────────────────────────────────────
// 2. 멈춤 핀과 앵커의 두 턱
// ────────────────────────────────────────────────────────────────────────────

/** 바깥 턱이 드럼 축에서 보이는 방위(rad). 여기서 핀이 미는 방향의 직선이 기둥을 지난다. */
const STOP_AZIMUTH = direction(DRUM, LOCK_POST) + Math.acos(DRUM_STOP.radius / distance(DRUM, LOCK_POST));
/** 드럼 축에서 r만큼 나가고 드럼이 도는 쪽의 반대로 t만큼 간 점(앵커가 내려온 자세의 턱 자리). */
const stopPoint = (r: number, t: number): Pt => {
  const [cs, sn] = [Math.cos(STOP_AZIMUTH), Math.sin(STOP_AZIMUTH)];
  return [DRUM[0] + r * cs - t * sn, DRUM[1] + r * sn + t * cs];
};
const stopBox = (r0: number, r1: number, t0: number, t1: number): Loop => [
  stopPoint(r0, t0), stopPoint(r1, t0), stopPoint(r1, t1), stopPoint(r0, t1),
];

/** 턱과 핀 사이에 남기는 틈(mm). */
const STOP_GAP = 0.005;
/**
 * 멈춤 핀의 반폭과 안팎 반지름(mm). 4쿼터를 막는 핀만 바깥으로 길어, 정시의 높은 단이 앵커를 끝까지 들어야 풀린다. 드럼이 어긋나
 * 있으면 이 핀에서 정시를 기다렸다가 저절로 맞는다.
 */
const STOP_PIN = { half: 0.075, inner: DRUM_STOP.radius - 0.15, outer: DRUM_STOP.radius + 0.15, long: DRUM_STOP.radius + 0.58 } as const;
/** 앵커의 두 턱이 내려온 자세에서 차지하는 자리: 드럼 축에서 잰 안팎 반지름과 두께(mm). */
const PALLETS = {
  outer: { inner: DRUM_STOP.radius - 0.08, reach: 4.85, width: 0.15 },
  inner: { inner: 2.75, reach: DRUM_STOP.radius - 0.24, width: 0.3 },
} as const;
/** 원판의 반지름(mm). */
const DISC_RADIUS = 4.0;

/** 쿼터 q를 치기 앞서 바깥 턱에 걸리는 핀의 방위(rad, 드럼 각 0). 드럼은 시계 방향으로 돈다. */
export const stopPinAngle = (quarter: QuarterIndex): number => (
  STOP_AZIMUTH + STOP_PIN.half / DRUM_STOP.radius + (TWO_PI * drumSecondsBefore(quarter)) / DRUM_SECONDS
);
const pinOuter = (quarter: QuarterIndex): number => (quarter === 4 ? STOP_PIN.long : STOP_PIN.outer);

/** 쿼터 q 앞의 멈춤 핀이 드럼 각 drumAngle에서 차지하는 사각형(월드). */
export function stopPinOutline(quarter: QuarterIndex, drumAngle: number): Loop {
  const a = stopPinAngle(quarter) + drumAngle;
  const [cs, sn] = [Math.cos(a), Math.sin(a)];
  const at = (r: number, t: number): Pt => [DRUM[0] + r * cs - t * sn, DRUM[1] + r * sn + t * cs];
  const { half, inner } = STOP_PIN;
  return [at(inner, -half), at(pinOuter(quarter), -half), at(pinOuter(quarter), half), at(inner, half)];
}

/** 드럼이 바깥 턱에서 seconds만큼 더 돌아갔을 때, 가장 긴 핀의 앞면이 기둥에 가장 다가선 거리(mm). */
const pinReach = (seconds: number): number => {
  const [a, b] = stopPinOutline(4, (-TWO_PI * (drumSecondsBefore(4) + seconds)) / DRUM_SECONDS);
  return Math.min(...Array.from({ length: 13 }, (_, i) => distance(LOCK_POST, [a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12])));
};
/**
 * 턱의 윤곽. 핀을 받는 면은 기둥을 중심으로 한 호라서, 앵커가 들리고 내려오는 동안 드럼을 되밀지 않는다. face는 그 호의 반지름이다.
 */
const palletFrom = (face: number, inner: number, reach: number, width: number): Loop => {
  // 드럼 축에서 r만큼 떨어지고 기둥에서 d만큼 떨어진 점.
  const at = (r: number, d: number): Pt => circleMeet(DRUM, r, LOCK_POST, d, 1);
  const steps = [0, 1, 2, 3, 4, 5, 6].map((i) => inner + ((reach - inner) * i) / 6);
  return [...steps.map((r) => at(r, face)), at(reach, face - width), at(inner, face - width)].reverse();
};
const FACES = { outer: pinReach(0) - STOP_GAP, inner: pinReach(DRUM_WARNING) - STOP_GAP } as const;
const PALLET_LOOPS = {
  outer: palletFrom(FACES.outer, PALLETS.outer.inner, PALLETS.outer.reach, PALLETS.outer.width),
  inner: palletFrom(FACES.inner, PALLETS.inner.inner, PALLETS.inner.reach, PALLETS.inner.width),
} as const;
/** 앵커가 lever만큼 돌아갔을 때 두 턱의 윤곽(월드). 0이 내려온 자세이고 들리면 음수다. */
export const palletLoop = (which: keyof typeof PALLET_LOOPS, lever: number): Loop => turnLoop(PALLET_LOOPS[which], lever, LOCK_POST);

/** 앵커가 lever만큼 들렸을 때 바깥 턱이 쿼터 q 앞의 핀을 놓는지. 그 전에 안쪽 턱이 이미 핀의 길에 들어와 있다. */
export function anchorReleases(lever: number, quarter: QuarterIndex): boolean {
  return Math.min(...palletLoop('outer', lever).map((p) => distance(DRUM, p))) > pinOuter(quarter);
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 릴리즈 캠 — 쿼터 아버에 실려 한 시간에 한 바퀴 돈다
// ────────────────────────────────────────────────────────────────────────────

/**
 * 캠의 낮은 자리와 단의 높이(mm), 쿼터 가운데 오르는 구간(0~1). 쿼터마다 벼랑에서 부리가 떨어지며 드럼을 놓는다.
 * 정시의 단만 높다.
 */
const RELEASE = { base: 1.4, quarter: 2.25, hour: 3.0, rise: [0.1, 0.95] } as const;
const topOf = (step: number): number => (step === 3 ? RELEASE.hour : RELEASE.quarter);

/** 부리 끝의 반폭과, 부리가 매달린 팔이 캠 중심에서 떨어진 거리(mm). 팔은 가장 높은 단이 지나가도 닿지 않는다. */
const BEAK = { half: 0.03, arm: 4.35, width: 0.7 } as const;
/** 부리가 캠의 가운데 높이에 있을 때의 접점 반지름과 방위. 이때 부리는 캠의 반지름 방향으로 움직인다. */
const BEAK_MID = (RELEASE.base + RELEASE.hour) / 2;
const BEAK_AZIMUTH = direction(CAM, LOCK_POST) + Math.acos(BEAK_MID / distance(CAM, LOCK_POST));
const camPoint = (r: number, t: number): Pt => {
  const [cs, sn] = [Math.cos(BEAK_AZIMUTH), Math.sin(BEAK_AZIMUTH)];
  return [CAM[0] + r * cs - t * sn, CAM[1] + r * sn + t * cs];
};
/** 부리 끝의 두 모서리: 캠이 다가오는 쪽과 떠나는 쪽. 가운데 높이의 자세다. */
const MID_CORNERS: readonly [Pt, Pt] = [camPoint(BEAK_MID, -BEAK.half), camPoint(BEAK_MID, BEAK.half)];

/** 모서리 p가 캠 중심에서 r에 올 때까지 앵커를 돌리는 각(rad, p가 있는 자세에서). 바깥으로 갈수록 음수다. */
function leverTo(p: Pt, r: number): number {
  let [lo, hi] = [-0.2, 0.2];
  for (let i = 0; i < 50; i += 1) {
    const mid = (lo + hi) / 2;
    if (distance(CAM, turn(p, mid, LOCK_POST)) > r) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
/** 가운데 높이의 자세에서 내려온 자세까지. 이 아래의 각은 모두 내려온 자세에서 잰다. */
const LOW = leverTo(MID_CORNERS[1], RELEASE.base);
const CORNERS = MID_CORNERS.map((p) => turn(p, LOW, LOCK_POST));

/** 캠이 방위 a에 내미는 자리(바퀴). 시각이 정시에서 h시간 지났을 때 부리의 방위에 h가 온다. */
const camTurn = (azimuth: number): number => (BEAK_AZIMUTH - azimuth) / TWO_PI;
/**
 * 단마다의 벼랑: 위 끝과 아래 끝이 놓이는 자리(바퀴). 떠나는 쪽 모서리가 쿼터에 꼭 맞춰 벼랑을 넘고, 벼랑은 부리가 떨어지며 그리는
 * 호를 비켜 조금 물러나 있다.
 */
const CLIFFS = [0, 1, 2, 3].map((step) => {
  const at = (r: number): number => camTurn(direction(CAM, turn(CORNERS[1], leverTo(CORNERS[1], r), LOCK_POST)));
  const nominal = (step + 1) / 4;
  return { top: nominal + at(topOf(step)) - 1e-7, foot: nominal + at(RELEASE.base) - 0.07 / (TWO_PI * RELEASE.base) };
});

/** 캠의 자리 u(바퀴)에서, 중심에서 r만큼 떨어진 점이 보는 윤곽의 반지름(mm). 벼랑이 비스듬해 r에 따라 앞뒤 단이 갈린다. */
function releaseRadius(u: number, r: number): number {
  const wrapped = u - Math.floor(u);
  let step = 0;
  for (const { top, foot } of CLIFFS) {
    const s = Math.min(1, Math.max(0, (r - RELEASE.base) / (topOf(step) - RELEASE.base)));
    if (wrapped < foot + (top - foot) * s) break;
    step += 1;
  }
  const v = wrapped * 4 - (step % 4) - (step === 4 ? 4 : 0);
  const [from, to] = RELEASE.rise;
  const k = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return RELEASE.base + (topOf(step % 4) - RELEASE.base) * k;
}

/** 캠의 각 0에서 본 윤곽(반시계). */
export function releaseCamOutline(): Pt[] {
  const at = (u: number, r: number): Pt => polar(r, BEAK_AZIMUTH - QUARTER_ARBOR_PHASE - TWO_PI * u);
  const out: Pt[] = [];
  const [from, to] = RELEASE.rise;
  CLIFFS.forEach(({ top }, step) => {
    const start = step === 0 ? CLIFFS[3].foot - 1 : CLIFFS[step - 1].foot;
    const height = topOf(step);
    const [riseFrom, riseTo] = [(step + from) / 4, (step + to) / 4];
    for (let i = 0; i < 4; i += 1) out.push(at(start + ((riseFrom - start) * i) / 4, RELEASE.base));
    for (let i = 0; i < 24; i += 1) out.push(at(riseFrom + ((riseTo - riseFrom) * i) / 24, RELEASE.base + ((height - RELEASE.base) * i) / 24));
    out.push(at(riseTo, height), at(top, height));
  });
  return out.reverse();
}

/** 앵커를 가장 높은 단보다 더 든 각(rad). 접촉을 푸는 출발점이다. */
const LIFTED = leverTo(CORNERS[0], RELEASE.hour) - 0.01;
/** 앵커가 가장 높이 들렸을 때의 각(rad). */
export const ANCHOR_TRAVEL = leverTo(CORNERS[0], RELEASE.hour);

/** 릴리즈 캠의 각에서, 스프링에 밀린 부리가 캠에 얹혀 선 앵커의 각(rad). 0이 내려온 자세이고 들리면 음수다. */
export function anchorAngle(camAngle: number): number {
  const turned = (camAngle - QUARTER_ARBOR_PHASE) / TWO_PI;
  return settle(LIFTED, 0.002, (lever) => CORNERS.every((c) => {
    const p = turn(c, lever, LOCK_POST);
    const r = distance(CAM, p);
    return r >= releaseRadius(camTurn(direction(CAM, p)) + turned, r);
  }), 240);
}

/** 앵커의 각을 릴리즈 캠의 접촉에서 푸는 노드. */
class AnchorNode implements MechanismNode {
  readonly inputs: readonly string[];
  private last = { cam: Number.NaN, lever: 0 };

  constructor(readonly id: string, private readonly camId: string, readonly object: THREE.Object3D) {
    this.inputs = [camId];
  }

  evaluate(ctx: EvalContext): number {
    const cam = requireInput(ctx, this.camId, this.id);
    if (cam !== this.last.cam) this.last = { cam, lever: anchorAngle(cam) };
    return this.last.lever;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 앵커의 윤곽과 스프링
// ────────────────────────────────────────────────────────────────────────────

const EYE_RADIUS = 0.95;
/** 아래 팔이 야간 침묵 24시간 휠의 이끝을 비켜 꺾이는 자리. */
const LOWER_KNEE: Pt = [12.9, -25.95];
const fromPost = (loop: Loop): Pt[] => loop.map(([x, y]) => [x - LOCK_POST[0], y - LOCK_POST[1]]);

/** 앵커 판을 이루는 조각들(기둥이 원점, 내려온 자세). 위 팔의 부리가 캠을 읽고 아래 팔 끝에 두 턱이 달린다. */
export function anchorLoops(): Loop[] {
  const low = (p: Pt): Pt => turn(p, LOW, LOCK_POST);
  // 뒷면은 비스듬히 물려, 부리가 떨어진 뒤 벼랑의 위 모서리가 스치지 않는다.
  const beak: Loop = [
    camPoint(BEAK_MID, -BEAK.half), camPoint(BEAK.arm, -0.65), camPoint(BEAK.arm, -0.25), camPoint(BEAK_MID, BEAK.half),
  ];
  return [
    discLoop(LOCK_POST, EYE_RADIUS), ...pathLoops([LOCK_POST, low(camPoint(BEAK.arm, -0.2))], BEAK.width), beak.map(low),
    ...pathLoops([LOCK_POST, LOWER_KNEE, stopPoint(DRUM_STOP.radius + 0.15, -0.8)], 0.8),
    stopBox(PALLETS.inner.inner - 0.05, PALLETS.outer.reach + 0.05, -DRUM_STOP.warning - PALLETS.inner.width - 0.1, 0.05),
  ].map(fromPost);
}

/**
 * 앵커 스프링: 위 팔의 오른쪽 옆을 밀어 부리를 캠에 붙인다. 기둥에서 root만큼 나간 자리에 박혀 contact에서 팔에 닿는다. 드럼이 안쪽
 * 턱을 누르는 마찰을 이기고 끌어내리는 세기다.
 */
const ANCHOR_SPRING = (() => {
  const width = 0.19;
  const [root, contact] = [4.6, 12.6];
  const along = direction(LOCK_POST, turn(camPoint(BEAK.arm, -0.2), LOW + ANCHOR_TRAVEL / 2, LOCK_POST));
  const foot = polar(1.1, along - Math.PI / 2, polar(root, along, LOCK_POST));
  const tip = polar(BEAK.width / 2 + width * 0.3 + 0.03, along - Math.PI / 2, polar(contact, along, LOCK_POST));
  const length = distance(foot, tip);
  return { width, length, foot, angle: direction(foot, tip), gain: contact / length };
})();

// ────────────────────────────────────────────────────────────────────────────
// 5. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const LOCK_IDS = { disc: 'strikeDrumLock', releaseCam: 'strikeReleaseCam', anchor: 'strikeAnchor' } as const;

export interface StrikeLocksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  disc: THREE.Object3D;
  releaseCam: THREE.Object3D;
  anchor: THREE.Object3D;
  anchorSpring: THREE.Mesh;
  hardware: HardwareSpec[];
}

const shapeOf = (loop: Loop): THREE.Shape => new THREE.Shape(loop.map(([x, y]) => new THREE.Vector2(x, y)));
/** z0~z1을 채우는 납작한 판(원점 높이 기준). */
const slab = (shape: THREE.Shape, z0: number, z1: number, chamfer: number, bore = 0): THREE.BufferGeometry => (
  createFlatPartGeometry(shape, z1 - z0, { chamfer, bore }).translate(0, 0, (z0 + z1) / 2)
);

/** 멈춤 원판: 드럼 아버에 끼우는 판과, 그 위에 선 멈춤 핀 넷. 원점은 판의 가운데 높이다. */
function discGeometry(): THREE.BufferGeometry {
  const top = LOCK_Z.pins - LOCK_Z.disc + TH / 2;
  const pins = QUARTERS.map((q) => {
    const reach = pinOuter(q) - STOP_PIN.inner;
    return new THREE.BoxGeometry(reach, 2 * STOP_PIN.half, top - TH / 2 + 0.04)
      .translate(STOP_PIN.inner + reach / 2, 0, (top + TH / 2 - 0.04) / 2).rotateZ(stopPinAngle(q));
  });
  return mergeSolids([tube(arborBore({ r: SON_JEWEL_RADIUS }), DISC_RADIUS, -TH / 2, TH / 2), ...pins]);
}

/** 앵커: 판 한 장과, 판 밑에서 핀의 층으로 내려온 두 턱. 원점은 기둥, 판의 가운데 높이다. */
function anchorGeometry(): THREE.BufferGeometry {
  const floor = LOCK_Z.pins - LOCK_Z.anchor - TH / 2;
  const pallet = (loop: Loop): THREE.BufferGeometry => slab(shapeOf(fromPost(loop)), floor, -TH / 2 + 0.05, 0.01);
  const geometry = mergeSolids([
    slab(unionShape(anchorLoops()), -TH / 2, TH / 2, 0.012, POST_BORE), pallet(PALLET_LOOPS.outer), pallet(PALLET_LOOPS.inner),
  ]);
  geometry.userData.boreRadius = POST_BORE;
  return geometry;
}

export function buildStrikeLocks(mats: WatchMaterials): StrikeLocksHandle {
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

  const disc = add('strikeDrumLock', new THREE.Mesh(discGeometry(), mats.steelWheel), DRUM, LOCK_Z.disc, '드럼 멈춤 원판',
    '핀 드럼의 축 위 끝에 끼운 원판이다. 멜로디가 끝날 때마다 네 핀 가운데 하나가 앵커의 턱에 걸려 드럼을 세운다. 4쿼터 앞의 핀만 길어, 드럼이 어긋나 있어도 정시에 저절로 맞는다.',
    [10, -26, 30]);
  const releaseCam = add('strikeReleaseCam', new THREE.Mesh(
    createFlatPartGeometry(shapeOf(releaseCamOutline()), TH, { bore: REP_ARBOR_BORE, chamfer: 0.015 }), mats.polishedSteel,
  ), CAM, LOCK_Z.anchor, '쿼터 릴리즈 캠',
    '한 시간에 한 바퀴 도는 쿼터 아버에 실린 네 단짜리 캠이다. 15분에 걸쳐 앵커를 들어 올렸다가 쿼터 순간 벼랑에서 떨어뜨린다. 정시의 단만 높다.',
    [12, -18, 32]);
  const anchor = add('sonnerieQuarterTrip', new THREE.Mesh(anchorGeometry(), mats.leverSteel), LOCK_POST, LOCK_Z.anchor, '쿼터 릴리즈 앵커',
    '캠이 들어 올리는 동안 바깥 턱이 핀을 놓고 안쪽 턱이 다시 받아 드럼을 대기시켰다가, 쿼터 순간 떨어지며 놓아 멜로디를 시작시키는 레버다. 드럼이 미는 힘이 피벗을 지나 스스로 풀리지 않는다.',
    [18, -20, 32]);
  const spec = ANCHOR_SPRING;
  const anchorSpring = new THREE.Mesh(bladeGeometry(spec.length, spec.width, TH), mats.springSteel);
  anchorSpring.rotation.z = spec.angle;
  add('strikeAnchorSpring', anchorSpring, spec.foot, LOCK_Z.anchor, '앵커 스프링',
    '앵커의 부리를 릴리즈 캠에 붙여 두고, 벼랑에서 턱을 재빨리 끌어내리는 판스프링이다.', [20, -14, 32]);

  const vec = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
  const ceiling = LOCK_Z.anchor + TH / 2 + 0.02;
  const hardware: HardwareSpec[] = [
    // 앵커는 앞 플레이트에 매달린 기둥을 돈다. 둘레의 칼라와 끝의 캡 나사가 높이를 잡는다.
    ...studAxles({ sonnerieQuarterTrip: vec(LOCK_POST) }, FRONT_PLATE_INNER_Z, LOCK_Z.anchor - TH / 2 - 0.02, POST_RADIUS),
    {
      kind: 'washer', owner: 'sonnerieQuarterTrip', ...vec(LOCK_POST), z: ceiling, rInner: POST_RADIUS, rOuter: 0.7,
      thickness: FRONT_PLATE_INNER_Z - ceiling - 0.005,
    },
    ...springPins(parts, ['strikeAnchorSpring'], TH / 2, FRONT_PLATE_INNER_Z),
  ];
  return { group, parts, disc, releaseCam, anchor, anchorSpring, hardware };
}

/** 멈춤 원판은 드럼과, 릴리즈 캠은 쿼터 아버와 한 몸으로 돌고, 앵커는 캠에 얹혀 선다. */
export function registerStrikeLocks(graph: MechanismGraph, handle: StrikeLocksHandle): void {
  const ids = LOCK_IDS;
  const coaxial = (id: string, driverId: string, object: THREE.Object3D): void => {
    graph.add(new GearNode({ id, driverId, driverTeeth: 1, teeth: 1, coaxial: true, object }));
  };
  coaxial(ids.disc, STRIKE_IDS.drum, handle.disc);
  coaxial(ids.releaseCam, REP_IDS.quarterArbor, handle.releaseCam);
  graph.add(new AnchorNode(ids.anchor, ids.releaseCam, handle.anchor));
  graph.add(new LeverSpringNode({
    id: `${ids.anchor}Spring`, leverId: ids.anchor, leverRest: ANCHOR_TRAVEL / 2, object: handle.anchorSpring, gain: ANCHOR_SPRING.gain,
  }));
}

/** 앵커 레버의 각(rad)을 그래프 출력에서 읽는다. */
export function readAnchor(out: ReadonlyMap<string, number>): number {
  const a = out.get(LOCK_IDS.anchor);
  if (a === undefined) throw new Error('strikeLocks: 그래프 출력에 앵커 값이 없다');
  return a;
}
