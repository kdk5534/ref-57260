// 다이얼 판(오목 서브다이얼·창 프레임·관통 창)·챕터 링·회전 표시 디스크·어플라이드 로마 숫자를 워터타이트 솔리드로 세우는 지오메트리
import * as THREE from 'three';
import {
  SolidBuilder, pushPlate, pushRevolved, offsetLoop, circlePoints, ringSteps, detailSteps,
  slabGeometry, CHAMFER_SLOPE, type PlateLoop,
} from './flatPart';
import {
  DIAL_RADIUS, DIAL_THICKNESS, DIAL_CHAMFER, WINDOW_DEPTH, CANVAS_HALF, CHAPTER_RING, ROMAN_APPLIQUE, WORLD_ROSE, STAR_CHART, STAR_SUN,
  MOON_DISC, DISC_SEAT, eclipticRadius, handPipe, type DialLayout, type DialWindow,
} from '../dials/dialLayout';
import { DISPLAY_DISCS } from '../dials/displayDiscs';
import { mergeSolids } from './cageParts';
import { tube } from './handWheel';
import { capsuleLoop, discLoop, unionShape } from './outlineUnion';

/** 꼭짓점이 이보다 작게 꺾이면 매끈하게 잇는다(원·둥근 모서리). */
const SMOOTH_COS = Math.cos((40 * Math.PI) / 180);
/** 창·서브다이얼 가장자리 모따기 폭. */
const POCKET_CHAMFER = 0.06;
const HOLE_CHAMFER = 0.04;

/** 피벗 구멍 반지름: 다이얼을 지나는 맨 바깥 바늘 관에 맞춘다. 앞면 중앙은 세계시 디스크의 관이 한 겹 더 지난다. */
export function pivotHoleRadius(layout: DialLayout, key: string): number {
  const pipes = layout.hands.filter((h) => h.pivot === key).length + (layout.side === 'front' && key === 'center' ? 1 : 0);
  return handPipe(pipes - 1).dialHole;
}

function ccw(points: readonly THREE.Vector2[]): THREE.Vector2[] {
  const pts = points.map((p) => p.clone());
  if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
  return pts;
}

/** 모서리 반지름 corner인 둥근 직사각형(중심 x, y, 전체 w × h). */
export function roundedRect(x: number, y: number, w: number, h: number, corner: number): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  const c = Math.min(corner, w / 2, h / 2);
  const steps = detailSteps(6, 3);
  const corners: Array<[number, number, number]> = [
    [x + w / 2 - c, y + h / 2 - c, 0], [x - w / 2 + c, y + h / 2 - c, 90],
    [x - w / 2 + c, y - h / 2 + c, 180], [x + w / 2 - c, y - h / 2 + c, 270],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let k = 0; k <= steps; k++) {
      const a = ((a0 + (90 * k) / steps) * Math.PI) / 180;
      pts.push(new THREE.Vector2(cx + c * Math.cos(a), cy + c * Math.sin(a)));
    }
  }
  return pts;
}

/** 창 윤곽(반시계). */
export function windowLoop(w: DialWindow): THREE.Vector2[] {
  if (w.shape === 'round') return circlePoints(w.r!, ringSteps(w.r!), w.x, w.y);
  return roundedRect(w.x, w.y, w.w!, w.h!, w.corner ?? 0.4);
}

/**
 * 두 윤곽(같은 수의 점, 반시계)을 잇는 띠를 쌓는다. 면은 윤곽 안쪽(빈 쪽)을 향한다 — 판에 판 자리·구멍의 벽·모따기다.
 * 매끈한 꼭짓점은 이웃 면 법선의 평균을, 꺾인 꼭짓점은 면 법선을 그대로 쓴다.
 */
function pushInwardBand(
  b: SolidBuilder, A: readonly THREE.Vector2[], zA: number, B: readonly THREE.Vector2[], zB: number,
): void {
  const n = A.length;
  const dir = (L: readonly THREE.Vector2[], i: number): THREE.Vector2 => L[(i + 1) % n].clone().sub(L[i]).normalize();
  const faceN: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = new THREE.Vector3(A[i].x, A[i].y, zA);
    const bi = new THREE.Vector3(B[i].x, B[i].y, zB);
    const bj = new THREE.Vector3(B[j].x, B[j].y, zB);
    const fn = bi.clone().sub(a).cross(bj.clone().sub(a)).normalize();
    // 반시계 윤곽에서 바깥 법선은 (dy, −dx)다. 면은 그 반대(안쪽)를 향해야 한다.
    const d = dir(B, i);
    if (fn.x * d.y - fn.y * d.x > 0) fn.negate();
    faceN.push(fn);
  }
  const smooth = Array.from({ length: n }, (_, i) => dir(B, (i + n - 1) % n).dot(dir(B, i)) > SMOOTH_COS);
  const vn = (i: number, e: number): THREE.Vector3 => (smooth[i]
    ? faceN[(i + n - 1) % n].clone().add(faceN[i]).normalize()
    : faceN[e]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ni = vn(i, i);
    const nj = smooth[j] ? faceN[i].clone().add(faceN[j]).normalize() : faceN[i];
    const pa = new THREE.Vector3(A[i].x, A[i].y, zA);
    const pb = new THREE.Vector3(B[i].x, B[i].y, zB);
    const pc = new THREE.Vector3(B[j].x, B[j].y, zB);
    const pd = new THREE.Vector3(A[j].x, A[j].y, zA);
    const ai = b.vertex(pa.x, pa.y, pa.z, ni.x, ni.y, ni.z);
    const bi = b.vertex(pb.x, pb.y, pb.z, ni.x, ni.y, ni.z);
    const bj = b.vertex(pc.x, pc.y, pc.z, nj.x, nj.y, nj.z);
    const aj = b.vertex(pd.x, pd.y, pd.z, nj.x, nj.y, nj.z);
    // 면 방향이 faceN과 같게 감는다(띠는 A 윤곽 → B 윤곽 → 다음 꼭짓점 순서의 사각형 두 장이다).
    const flip = pb.clone().sub(pa).cross(pc.clone().sub(pa)).dot(faceN[i]) < 0;
    if (flip) {
      b.triangle(ai, bj, bi);
      b.triangle(ai, aj, bj);
    } else {
      b.triangle(ai, bi, bj);
      b.triangle(ai, bj, aj);
    }
  }
}

/** 평면 캡(윤곽 + 구멍)을 z에 쌓는다. up이면 +Z를 향한다. */
function pushFlatCap(
  b: SolidBuilder, contour: readonly THREE.Vector2[], holes: readonly (readonly THREE.Vector2[])[], z: number, up: boolean,
): void {
  const all = [...contour, ...holes.flat()];
  const v = all.map((p) => b.vertex(p.x, p.y, z, 0, 0, up ? 1 : -1));
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape([...contour], holes.map((h) => [...h]))) {
    const isCcw = (all[j].x - all[i].x) * (all[k].y - all[i].y) - (all[j].y - all[i].y) * (all[k].x - all[i].x) > 0;
    if (isCcw === up) b.triangle(v[i], v[j], v[k]);
    else b.triangle(v[i], v[k], v[j]);
  }
}

export interface PocketHole {
  points: readonly THREE.Vector2[];
  /** 바닥(자리 쪽) 모따기 폭. */
  chamfer: number;
  /** 반대쪽 면으로 나오는 모서리의 모따기 폭. */
  exitChamfer: number;
  /** 구멍이 나오는 z. 생략하면 반대쪽 면이고, 반대쪽에서 판 다른 자리의 천장으로 나오게 할 때 준다. */
  exitZ?: number;
}

export interface PocketSpec {
  /** 자리 벽 윤곽(모따기 전). */
  rim: readonly THREE.Vector2[];
  chamfer: number;
  /** 바닥 z. */
  floor: number;
  /** +1이면 윗면(z1)에서, −1이면 밑면(z0)에서 판다. */
  side: 1 | -1;
  /** 바닥에서 반대쪽 면까지 뚫는 구멍(관통 창·피벗 구멍). */
  holes: readonly PocketHole[];
  /** 다른 자리의 구멍이 이 바닥으로 나오는 윤곽(그 자리가 벽을 이미 세웠다). */
  floorHoles?: readonly THREE.Vector2[][];
}

/**
 * z0~z1 판에 파는 자리(임의 윤곽)의 안쪽 면 — 가장자리 모따기, 벽, 바닥, 바닥 구멍의 벽과 양쪽 모따기 — 을 쌓고
 * 판의 두 면에 비워 둘 소켓 윤곽을 돌려준다(open은 자리가 열린 면, back은 반대 면의 구멍들).
 */
export function pushPocket(
  b: SolidBuilder, spec: PocketSpec, z0: number, z1: number,
): { open: THREE.Vector2[]; back: THREE.Vector2[][] } {
  const s = spec.side;
  const zOpen = s > 0 ? z1 : z0;
  const rim = ccw(spec.rim);
  const c = Math.min(spec.chamfer, (Math.abs(zOpen - spec.floor) * 0.45) / CHAMFER_SLOPE);
  const rimOpen = c > 0 ? offsetLoop(rim, c) : rim;
  const zWall = zOpen - s * c * CHAMFER_SLOPE;
  if (c > 0) pushInwardBand(b, rimOpen, zOpen, rim, zWall);
  pushInwardBand(b, rim, zWall, rim, spec.floor);

  const floorHoleRims: THREE.Vector2[][] = [];
  const back: THREE.Vector2[][] = [];
  for (const h of spec.holes) {
    const zBack = h.exitZ ?? (s > 0 ? z0 : z1);
    const span = Math.abs(spec.floor - zBack);
    const loop = ccw(h.points);
    const ce = Math.min(h.chamfer, (span * 0.3) / CHAMFER_SLOPE);
    const cx = Math.min(h.exitChamfer, (span * 0.3) / CHAMFER_SLOPE);
    const entry = ce > 0 ? offsetLoop(loop, ce) : loop;
    const exit = cx > 0 ? offsetLoop(loop, cx) : loop;
    const zA = spec.floor - s * ce * CHAMFER_SLOPE;
    const zB = zBack + s * cx * CHAMFER_SLOPE;
    if (ce > 0) pushInwardBand(b, entry, spec.floor, loop, zA);
    pushInwardBand(b, loop, zA, loop, zB);
    if (cx > 0) pushInwardBand(b, loop, zB, exit, zBack);
    floorHoleRims.push(entry);
    back.push(exit);
  }
  pushFlatCap(b, rim, [...floorHoleRims, ...(spec.floorHoles ?? [])], spec.floor, s > 0);
  return { open: rimOpen, back };
}

/** SolidBuilder의 XY(mm) UV를 다이얼 캔버스(가운데 원점, 절반 폭 half)의 0~1 UV로 바꾼다. */
export function remapPlanarUV(geo: THREE.BufferGeometry, half: number, cx = 0, cy = 0): void {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const pos = geo.getAttribute('position');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (pos.getX(i) - cx + half) / (2 * half), (pos.getY(i) - cy + half) / (2 * half));
  }
  uv.needsUpdate = true;
}

/** 판 밑면에 파는 둥근 자리와 그 천장 z. */
interface UnderSeat { x: number; y: number; r: number; ceiling: number }
/** 문·별자리·표시 디스크가 앉는 밑면 자리들. */
export const underSeats = (layout: DialLayout): UnderSeat[] => [
  layout.side === 'front'
    ? { x: MOON_DISC.x, y: MOON_DISC.y, r: MOON_DISC.pocketRadius, ceiling: MOON_DISC.pocketCeiling }
    : { x: 0, y: 0, r: STAR_CHART.pocketRadius, ceiling: STAR_CHART.pocketCeiling },
  ...DISPLAY_DISCS.filter((d) => d.side === layout.side).map((d) => (
    { x: d.x, y: d.y, r: d.radius + DISC_SEAT.clearance, ceiling: DISC_SEAT.ceiling })),
];

/**
 * 다이얼 판 한 장: 두께 0.7(z −0.35 ~ 0.35)의 원판에 오목 서브다이얼(바닥에 피벗 구멍·관통 창), 값 창(막힌 바닥),
 * 관통 개구부, 피벗 구멍을 판다. 밑면에는 문·별자리·표시 디스크가 들어앉는 자리를 파고, 그 위의 창과 피벗 구멍은 자리 천장으로
 * 나온다. UV는 다이얼 캔버스 좌표다.
 */
export function createDialPlateGeometry(layout: DialLayout): THREE.BufferGeometry {
  const z0 = -DIAL_THICKNESS / 2;
  const z1 = DIAL_THICKNESS / 2;
  const b = new SolidBuilder();
  const top: THREE.Vector2[][] = [];
  const bottom: THREE.Vector2[][] = [];
  const plateHoles: PlateLoop[] = [];
  const pivotHole = (key: string, x: number, y: number): PocketHole => {
    const r = pivotHoleRadius(layout, key);
    return { points: circlePoints(r, ringSteps(r), x, y), chamfer: HOLE_CHAMFER, exitChamfer: HOLE_CHAMFER };
  };
  const inside = (x: number, y: number, p: { x: number; y: number; r: number }): boolean =>
    Math.hypot(x - p.x, y - p.y) < p.r;

  // 밑면 자리마다: 판 윗면에서 바로 뚫린 구멍과, 위쪽 오목 자리의 바닥에서 뚫려 내려온 구멍의 윤곽.
  const seats = underSeats(layout).map((seat) => ({ ...seat, holes: [] as PocketHole[], fromPockets: [] as THREE.Vector2[][] }));
  const seatAt = (x: number, y: number): (typeof seats)[number] | undefined => seats.find((s) => inside(x, y, s));

  // 오목 서브다이얼: 바닥에 그 자리 피벗 구멍과 그 안의 관통 창이 뚫린다.
  for (const p of layout.pockets) {
    const holes: Array<{ x: number; y: number; hole: PocketHole }> = [];
    const windows = layout.windows.filter((w) => w.kind === 'through' && w.inPocket === p.key);
    // 피벗과 한가운데가 같은 창은 피벗 구멍을 대신한다.
    for (const pv of layout.pivots) {
      if (inside(pv.x, pv.y, p) && !windows.some((w) => w.x === pv.x && w.y === pv.y)) holes.push({ x: pv.x, y: pv.y, hole: pivotHole(pv.key, pv.x, pv.y) });
    }
    for (const w of windows) holes.push({ x: w.x, y: w.y, hole: { points: windowLoop(w), chamfer: POCKET_CHAMFER, exitChamfer: HOLE_CHAMFER } });
    const r = pushPocket(b, {
      rim: circlePoints(p.r, ringSteps(p.r), p.x, p.y), chamfer: POCKET_CHAMFER,
      floor: z1 - p.depth, side: 1, holes: holes.map(({ x, y, hole }) => ({ ...hole, exitZ: seatAt(x, y)?.ceiling })),
    }, z0, z1);
    top.push(r.open);
    r.back.forEach((loop, i) => (seatAt(holes[i].x, holes[i].y)?.fromPockets ?? bottom).push(loop));
  }
  // 판 윗면에서 바로 뚫리는 창과 피벗 구멍.
  for (const w of layout.windows) {
    if (w.kind !== 'through' || w.inPocket) continue;
    const loop = w.key === 'starChart' ? starWindowLoop() : windowLoop(w);
    const seat = seatAt(w.x, w.y);
    if (seat) seat.holes.push({ points: loop, chamfer: 0.03, exitChamfer: DIAL_CHAMFER });
    else plateHoles.push({ points: loop, chamfer: DIAL_CHAMFER });
  }
  for (const pv of layout.pivots) {
    if (layout.pockets.some((p) => inside(pv.x, pv.y, p))) continue;
    const seat = seatAt(pv.x, pv.y);
    if (seat) seat.holes.push(pivotHole(pv.key, pv.x, pv.y));
    else plateHoles.push({ points: pivotHole(pv.key, pv.x, pv.y).points, chamfer: HOLE_CHAMFER });
  }
  for (const s of seats) {
    const r = pushPocket(b, {
      rim: circlePoints(s.r, ringSteps(s.r), s.x, s.y), chamfer: 0, floor: s.ceiling, side: -1, holes: s.holes, floorHoles: s.fromPockets,
    }, z0, z1);
    bottom.push(r.open);
    top.push(...r.back);
  }
  // 값 창: 막힌 바닥(값이 찍히는 면).
  for (const w of layout.windows) {
    if (w.kind !== 'blind') continue;
    const r = pushPocket(b, { rim: windowLoop(w), chamfer: POCKET_CHAMFER, floor: z1 - WINDOW_DEPTH, side: 1, holes: [] }, z0, z1);
    top.push(r.open);
  }
  pushPlate(b, { points: circlePoints(DIAL_RADIUS, ringSteps(DIAL_RADIUS)), chamfer: DIAL_CHAMFER }, plateHoles, z0, z1, {
    top, bottom,
  });
  const geo = b.build();
  remapPlanarUV(geo, CANVAS_HALF);
  return geo;
}

/** 별자리 창: 반지름 windowRadius 원을 y = windowChordY 현으로 자른 위쪽 조각. */
export function starWindowLoop(): THREE.Vector2[] {
  const R = STAR_CHART.windowRadius;
  const y = STAR_CHART.windowChordY;
  const a0 = Math.asin(y / R);
  const a1 = Math.PI - a0;
  const steps = Math.max(8, Math.round((ringSteps(R) * (a1 - a0)) / (2 * Math.PI)));
  const pts: THREE.Vector2[] = [];
  for (let k = 0; k <= steps; k++) {
    const a = a0 + ((a1 - a0) * k) / steps;
    pts.push(new THREE.Vector2(R * Math.cos(a), R * Math.sin(a)));
  }
  return pts;
}

/** 앞면 챕터 링(다이얼 윗면에 얹는 고리). UV는 다이얼 캔버스 좌표다. */
export function createChapterRingGeometry(): THREE.BufferGeometry {
  const { inner, outer, thickness } = CHAPTER_RING;
  const b = new SolidBuilder();
  const z0 = DIAL_THICKNESS / 2;
  pushPlate(
    b, { points: circlePoints(outer, ringSteps(outer)), chamfer: 0.04 },
    [{ points: circlePoints(inner, ringSteps(inner)), chamfer: 0.05 }], z0, z0 + thickness,
  );
  const geo = b.build();
  remapPlanarUV(geo, CANVAS_HALF);
  return geo;
}

/** 가운데 구멍이 난 표시 디스크. UV는 자기 캔버스(절반 폭 = 바깥 반지름)다. */
export function createDisplayDiscGeometry(outer: number, inner: number, z0: number, z1: number): THREE.BufferGeometry {
  const b = new SolidBuilder();
  pushPlate(
    b, { points: circlePoints(outer, ringSteps(outer)), chamfer: 0.03 },
    [{ points: circlePoints(inner, ringSteps(inner)), chamfer: 0.02 }], z0, z1,
  );
  const geo = b.build();
  remapPlanarUV(geo, outer);
  return geo;
}

/** 세계시 24시 디스크(앞면 중앙 오목 자리에 앉는다). */
export function createWorldDiscGeometry(): THREE.BufferGeometry {
  const floor = DIAL_THICKNESS / 2 - WORLD_ROSE.pocketDepth;
  return createDisplayDiscGeometry(WORLD_ROSE.discOuter, WORLD_ROSE.discInner, floor + 0.01, floor + 0.01 + WORLD_ROSE.discThickness);
}

/** 별자리 디스크(뒷면 판 밑면 자리 안). 윗면에 태양 구슬의 핀이 드는 황도 홈을 판다. */
export function createStarDiscGeometry(): THREE.BufferGeometry {
  const { radius, hole, z0, thickness } = STAR_CHART;
  const { half, floor } = STAR_SUN.groove;
  const n = ringSteps(radius) * 2;
  const line = Array.from({ length: n }, (_, i) => {
    const a = -(i / n) * 2 * Math.PI;
    const r = eclipticRadius(a);
    return new THREE.Vector2(r * Math.sin(a), r * Math.cos(a));
  });
  /** 황도에서 바깥쪽으로 d만큼 떨어진 선. */
  const beside = (d: number): THREE.Vector2[] => line.map((p, i) => {
    const t = line[(i + 1) % n].clone().sub(line[(i + n - 1) % n]).normalize();
    return new THREE.Vector2(p.x + t.y * d, p.y - t.x * d);
  });
  const outer: PlateLoop = { points: circlePoints(radius, ringSteps(radius)), chamfer: 0.03 };
  const bore: PlateLoop = { points: circlePoints(hole, ringSteps(hole)), chamfer: 0.02 };
  const slab = (rim: PlateLoop, holes: PlateLoop[], bottom: number, top: number): THREE.BufferGeometry => {
    const b = new SolidBuilder();
    pushPlate(b, rim, holes, bottom, top);
    return b.build();
  };
  const top = z0 + thickness;
  const geo = mergeSolids([
    slab(outer, [bore], z0, floor),
    slab({ points: beside(-half), chamfer: 0 }, [bore], floor - 0.02, top),
    slab(outer, [{ points: beside(half), chamfer: 0 }], floor - 0.02, top),
  ]);
  remapPlanarUV(geo, radius);
  return geo;
}

/** 별자리 디스크 앞의 태양 바늘: 관에 끼우는 허브에서 +Y로 뻗은 팔에, 태양 구슬의 목이 오가는 긴 홈을 낸다. */
export function createSunArmGeometry(bore: number): THREE.BufferGeometry {
  const { hub, arm, neck } = STAR_SUN;
  const reach = neck + 0.06;
  const [near, far] = [eclipticRadius(Math.PI / 2) - reach, eclipticRadius(-Math.PI / 2) + reach];
  const shape = unionShape([discLoop([0, 0], hub.radius * 0.8), capsuleLoop([0, 0], [0, far], 2 * (arm.slot + arm.rail))]);
  shape.holes.push(new THREE.Path(capsuleLoop([0, near], [0, far], 2 * arm.slot).reverse().map(([x, y]) => new THREE.Vector2(x, y))));
  const geo = mergeSolids([
    slabGeometry(shape, arm.bottom, arm.top, { bore, chamfer: 0.01 }), tube(bore, hub.radius, hub.bottom, hub.top),
  ]);
  geo.userData.boreRadius = bore;
  return geo;
}

/** 태양 구슬: 황도 홈에 드는 핀, 디스크 윗면에 얹혀 바늘 밑에서 빠지지 않게 막는 턱, 바늘의 홈을 지나는 목, 금 원판. 원점은 구슬의 축이다. */
export function createSunBeadGeometry(): THREE.BufferGeometry {
  const { pin, collar, neck, head } = STAR_SUN;
  return mergeSolids([
    tube(0, pin.radius, pin.bottom, collar.top - 0.01), tube(0, collar.radius, collar.bottom, collar.top),
    tube(0, neck, collar.top - 0.01, head.bottom + 0.01), createThinDiscGeometry(head.radius, head.thickness).translate(0, 0, head.bottom),
  ]);
}

/** 윗모서리를 다듬은 얇은 원판. 원점이 밑면이다. */
function createThinDiscGeometry(radius: number, thickness: number): THREE.BufferGeometry {
  const b = new SolidBuilder();
  const c = 0.012;
  pushRevolved(b, [[0, 0], [radius, 0], [radius, thickness - c], [radius - c, thickness], [0, thickness]], ringSteps(radius));
  return b.build();
}

/**
 * 앞면 문페이즈 디스크(판 밑면 자리 안): 블루 스틸 원판 한 장과 그 윗면에 얹은 180° 간격 금 달 인레이 2개.
 * 원점은 디스크 축, z는 다이얼 로컬이다. bore는 디스크를 끼우는 관에 맞춘 보어 반지름(userData.boreRadius에 남긴다).
 */
export function createMoonDisc(
  discMaterial: THREE.Material, moonMaterial: THREE.Material, bore: number,
): THREE.Group {
  const disc = new THREE.Group();
  const top = MOON_DISC.z0 + MOON_DISC.thickness;
  const plateGeo = createDisplayDiscGeometry(MOON_DISC.radius, bore, MOON_DISC.z0, top);
  plateGeo.userData.boreRadius = bore;
  const plate = new THREE.Mesh(plateGeo, discMaterial);
  plate.name = 'moonDiscPlate';
  disc.add(plate);
  const moonGeo = createThinDiscGeometry(MOON_DISC.moonRadius, MOON_DISC.moonThickness);
  for (const sign of [1, -1]) {
    const moon = new THREE.Mesh(moonGeo, moonMaterial);
    moon.name = 'moonDiscMoon';
    moon.position.set(0, sign * MOON_DISC.moonOffset, top);
    disc.add(moon);
  }
  return disc;
}

// ── 어플라이드 로마 숫자 ───────────────────────────────────────────────

export type RomanGlyph = 'I' | 'V' | 'X';

/** 글자 하나의 윤곽(가운데 원점, +Y가 다이얼 바깥쪽)과 가로 폭. */
export function romanGlyphOutline(g: RomanGlyph): { points: THREE.Vector2[]; width: number } {
  const H = ROMAN_APPLIQUE.height / 2;
  const V = (x: number, y: number): THREE.Vector2 => new THREE.Vector2(x, y);
  if (g === 'I') {
    const w = 0.15;
    return { points: [V(-w, -H), V(w, -H), V(w, H), V(-w, H)], width: 2 * w };
  }
  if (g === 'V') {
    const s = 0.55;
    const w = 0.3;
    const foot = 0.14;
    const notch = H - (2 * H * (s - w)) / (s - foot);
    return {
      points: [V(-foot, -H), V(foot, -H), V(s, H), V(s - w, H), V(0, notch), V(-(s - w), H), V(-s, H)],
      width: 2 * s,
    };
  }
  const s = 0.6;
  const w = 0.3;
  const d = (H * w) / (2 * s - w);
  return {
    points: [
      V(-s, -H), V(-s + w, -H), V(0, -d), V(s - w, -H), V(s, -H), V(w / 2, 0),
      V(s, H), V(s - w, H), V(0, d), V(-s + w, H), V(-s, H), V(-w / 2, 0),
    ],
    width: 2 * s,
  };
}

/** 글자 하나를 두께 ROMAN_APPLIQUE.thickness 솔리드로 세운다(밑면 z = 0). */
export function createRomanGlyphGeometry(g: RomanGlyph): THREE.BufferGeometry {
  const b = new SolidBuilder();
  pushPlate(b, { points: romanGlyphOutline(g).points, chamfer: 0.05 }, [], 0, ROMAN_APPLIQUE.thickness);
  return b.build();
}

export function toRomanNumeral(n: number): string {
  const table: Array<[number, string]> = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  let v = n;
  for (const [k, s] of table) while (v >= k) { out += s; v -= k; }
  return out;
}

/** 글자 사이 간격(mm). */
const GLYPH_GAP = 0.12;

/**
 * 12시 서브다이얼의 로마 숫자 12개를 글자 단위 배치로 푼다. 숫자는 바닥이 서브다이얼 중심을 향하게(방사형) 놓고,
 * 글자마다 (서브다이얼 로컬) 위치와 회전(rad, rotation.z)을 준다.
 */
export function romanGlyphPlacements(cx: number, cy: number): Array<{ glyph: RomanGlyph; x: number; y: number; rotation: number; hour: number }> {
  const out: Array<{ glyph: RomanGlyph; x: number; y: number; rotation: number; hour: number }> = [];
  for (let hour = 1; hour <= 12; hour++) {
    const text = toRomanNumeral(hour).split('') as RomanGlyph[];
    const widths = text.map((g) => romanGlyphOutline(g).width);
    const total = widths.reduce((a, w) => a + w, 0) + GLYPH_GAP * (text.length - 1);
    const theta = (hour / 12) * Math.PI * 2; // 시계 방향 각(12시 = 0)
    const ux = Math.sin(theta);
    const uy = Math.cos(theta);
    // 숫자의 가로 방향(+X 로컬)은 반경 방향에서 시계 방향으로 90°다.
    const tx = uy;
    const ty = -ux;
    let offset = -total / 2;
    text.forEach((g, i) => {
      const local = offset + widths[i] / 2;
      out.push({
        glyph: g, hour,
        x: cx + ux * ROMAN_APPLIQUE.radius + tx * local,
        y: cy + uy * ROMAN_APPLIQUE.radius + ty * local,
        rotation: -theta,
      });
      offset += widths[i] + GLYPH_GAP;
    });
  }
  return out;
}
