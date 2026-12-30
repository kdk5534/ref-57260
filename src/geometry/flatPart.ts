// 판재 부품(기어·레버·캠·랙·스프링)을 모따기 달린 워터타이트 솔리드로 세우는 공용 압출 헬퍼
import * as THREE from 'three';
import { SCREW_SIZES } from './hardware';

/**
 * 모따기 면의 기울기(세로 깊이 / 가로 폭). 면 법선의 |z|가 1/√(1 + 1.6²) ≈ 0.53으로, 마감 셰이더가 무늬를
 * 그리기 시작하는 0.55보다 작다 — 모따기는 무늬 없이 측벽과 같은 폴리시로 칠해져 앙글라주로 읽힌다.
 */
export const CHAMFER_SLOPE = 1.6;
const CHAMFER_NXY = CHAMFER_SLOPE / Math.hypot(CHAMFER_SLOPE, 1);
const CHAMFER_NZ = 1 / Math.hypot(CHAMFER_SLOPE, 1);
/** 한쪽 모따기의 세로 깊이가 두께에서 차지할 수 있는 최대 비율. 나머지는 수직 측벽으로 남는다. */
const CHAMFER_DEPTH_LIMIT = 0.35;
/** 윤곽 꼭짓점이 이 각도보다 작게 꺾이면 곡선의 한 점으로 보고 매끈하게 잇고, 크게 꺾이면 날을 세운다. */
const SMOOTH_COS = Math.cos((40 * Math.PI) / 180);
/** 마이터 길이 상한(모따기 폭의 배수). 뾰족한 이끝에서 안쪽으로 들인 윤곽이 반대편을 넘지 않게 한다. */
const MITER_LIMIT = 2.5;

/** 피벗 나사 머리(⌀1.0)가 모따기 안쪽 평면에 온전히 앉는 피벗 눈의 반지름(mm). */
export const PIVOT_EYE_RADIUS = SCREW_SIZES.pivot.headRadius + 0.12;
/** 피벗 나사 축부(⌀0.44)가 지나는 피벗 구멍의 반지름(mm). */
export const PIVOT_HOLE_RADIUS = SCREW_SIZES.pivot.shankRadius + 0.02;

let curveDetail = 1;

/**
 * 곡선 분할 수 배율(품질 프리셋). 치형 플랭크·필렛·호·보어 둘레의 분할 수에 곱해진다.
 * createMovement가 조립 전에 맞추므로, 모듈의 build 함수들은 품질 인자를 따로 받지 않는다.
 */
export function setPartDetail(detail: number): void {
  curveDetail = detail;
}

export function partDetail(): number {
  return curveDetail;
}

/** 기준 분할 수에 품질 배율을 곱한 값(최소 min). */
export function detailSteps(base: number, min = 1): number {
  return Math.max(min, Math.round(base * curveDetail));
}

/** 반지름에 맞춘 원 둘레 분할 수(짝수). */
export function ringSteps(radius: number): number {
  return Math.max(10, 2 * Math.round(17 * Math.sqrt(radius) * curveDetail));
}

/** (cx, cy) 중심 원 위의 점 n개(반시계). 중심을 생략하면 원점이다. */
export function circlePoints(radius: number, n: number, cx = 0, cy = 0): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (let s = 0; s < n; s++) {
    const a = (s / n) * Math.PI * 2;
    pts.push(new THREE.Vector2(cx + radius * Math.cos(a), cy + radius * Math.sin(a)));
  }
  return pts;
}

/**
 * 보어 윤곽: 반지름 radius인 원에 외접하는 정다각형. 변의 가운데가 radius에 닿으므로 구멍이 어디서도
 * radius보다 좁아지지 않는다 — 같은 반지름 기준으로 맞춘 축(아버·나사 축부)의 다각형과 겹치지 않는다.
 */
export function boreLoop(radius: number, n = ringSteps(radius)): THREE.Vector2[] {
  return circlePoints(radius / Math.cos(Math.PI / n), n);
}

/** 위치·법선을 직접 쌓아 인덱스 지오메트리를 만드는 빌더. */
export class SolidBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly indices: number[] = [];

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    return this.positions.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  build(): THREE.BufferGeometry {
    const count = this.positions.length / 3;
    // UV는 XY 평면 투영(ExtrudeGeometry의 캡 UV와 같다).
    const uv = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      uv[i * 2] = this.positions[i * 3];
      uv[i * 2 + 1] = this.positions[i * 3 + 1];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.positions), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.normals), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(this.indices);
    geo.computeBoundingSphere();
    return geo;
  }
}

/**
 * (r, z) 단면 꺾은선을 (cx, cy)를 지나는 Z축 평행선 둘레로 돌린 면을 쌓는다. 진행 방향의 오른쪽(r을 오른쪽,
 * z를 위로 놓았을 때)이 솔리드 바깥이다. 구간마다 법선이 따로라 구간 사이 모서리는 날이 서고, 둘레 방향은 매끈하다.
 * 축 위(r = 0)에서 시작하거나 끝나는 구간은 한 점으로 모이는 부채가 된다.
 */
export function pushRevolved(
  b: SolidBuilder, profile: ReadonlyArray<readonly [number, number]>, segments: number, cx = 0, cy = 0,
): void {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, z0] = profile[i];
    const [r1, z1] = profile[i + 1];
    const len = Math.hypot(r1 - r0, z1 - z0);
    const nr = (z1 - z0) / len;
    const nz = -(r1 - r0) / len;
    const ringA: number[] = [];
    const ringB: number[] = [];
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      ringA.push(b.vertex(cx + r0 * c, cy + r0 * sn, z0, nr * c, nr * sn, nz));
      ringB.push(b.vertex(cx + r1 * c, cy + r1 * sn, z1, nr * c, nr * sn, nz));
    }
    for (let s = 0; s < segments; s++) {
      const t = (s + 1) % segments;
      if (r0 !== 0) b.triangle(ringA[s], ringA[t], ringB[s]);
      if (r1 !== 0) b.triangle(ringA[t], ringB[t], ringB[s]);
    }
  }
}

export interface PlateLoop {
  /** 닫힌 윤곽의 꼭짓점. 감는 방향은 어느 쪽이든 되고, 끝점이 첫 점과 겹쳐도 된다. */
  points: readonly THREE.Vector2[];
  /** 위·아래 모서리 모따기의 가로 폭(mm). 0이면 날모서리다. */
  chamfer: number;
}

/** 캡에서만 비워 두는 윤곽(소켓) 목록. */
export type PlateSockets = ReadonlyArray<readonly THREE.Vector2[]>;

/** 면마다 따로 주는 소켓. top은 z1 쪽 캡, bottom은 z0 쪽 캡에 뚫린다. */
export interface PlateFaceSockets {
  top?: PlateSockets;
  bottom?: PlateSockets;
}

interface PreparedLoop {
  n: number;
  /** 윤곽. */
  px: number[]; py: number[];
  /** 모따기 폭만큼 살 쪽으로 들인 윤곽(평면 캡의 가장자리). */
  qx: number[]; qy: number[];
  /** 변 i(꼭짓점 i → i+1)의 바깥 법선. */
  ex: number[]; ey: number[];
  /** 꼭짓점 법선(두 변 법선의 이등분). */
  vx: number[]; vy: number[];
  smooth: boolean[];
  /** 모따기 세로 깊이. */
  depth: number;
}

function prepareLoop(loop: PlateLoop, outer: boolean, thickness: number): PreparedLoop {
  const pts: THREE.Vector2[] = [];
  for (const p of loop.points) {
    const last = pts[pts.length - 1];
    if (!last || last.distanceToSquared(p) > 1e-12) pts.push(p);
  }
  if (pts[0].distanceToSquared(pts[pts.length - 1]) <= 1e-12) pts.pop();
  // 바깥 윤곽은 반시계, 구멍은 시계로 돌린다 — 진행 방향의 오른쪽이 늘 살 바깥이다.
  if ((THREE.ShapeUtils.area(pts) > 0) !== outer) pts.reverse();

  const n = pts.length;
  const c = Math.min(loop.chamfer, (thickness * CHAMFER_DEPTH_LIMIT) / CHAMFER_SLOPE);
  const L: PreparedLoop = {
    n, px: [], py: [], qx: [], qy: [], ex: [], ey: [], vx: [], vy: [], smooth: [], depth: c * CHAMFER_SLOPE,
  };
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    L.ex.push((b.y - a.y) / len);
    L.ey.push(-(b.x - a.x) / len);
  }
  for (let i = 0; i < n; i++) {
    const h = (i + n - 1) % n;
    const bl = Math.hypot(L.ex[h] + L.ex[i], L.ey[h] + L.ey[i]);
    const bx = (L.ex[h] + L.ex[i]) / bl;
    const by = (L.ey[h] + L.ey[i]) / bl;
    const miter = Math.min(1 / (bx * L.ex[i] + by * L.ey[i]), MITER_LIMIT);
    L.px.push(pts[i].x);
    L.py.push(pts[i].y);
    L.qx.push(pts[i].x - bx * c * miter);
    L.qy.push(pts[i].y - by * c * miter);
    L.vx.push(bx);
    L.vy.push(by);
    L.smooth.push(L.ex[h] * L.ex[i] + L.ey[h] * L.ey[i] > SMOOTH_COS);
  }
  return L;
}

/**
 * 닫힌 윤곽을 바깥으로 d만큼 민 윤곽(변마다 평행 이동, 꼭짓점은 마이터). 감는 방향은 어느 쪽이든 된다.
 * pushPlate의 모따기는 윤곽에서 살 쪽으로 깎으므로, 평면 캡의 가장자리를 준 윤곽에 맞추려면 모따기 폭만큼
 * 민 윤곽을 측벽으로 넘긴다.
 */
export function offsetLoop(points: readonly THREE.Vector2[], d: number): THREE.Vector2[] {
  const n = points.length;
  const outward = THREE.ShapeUtils.area(points as THREE.Vector2[]) > 0 ? 1 : -1;
  const normal = (i: number): THREE.Vector2 => {
    const a = points[i];
    const b = points[(i + 1) % n];
    return new THREE.Vector2(b.y - a.y, a.x - b.x).normalize().multiplyScalar(outward);
  };
  return points.map((p, i) => {
    const n0 = normal((i + n - 1) % n);
    const bisector = n0.clone().add(normal(i)).normalize();
    return p.clone().addScaledVector(bisector, d * Math.min(1 / bisector.dot(n0), MITER_LIMIT));
  });
}

/**
 * 윤곽을 따라 위 링(zA)과 아래 링(zB)을 잇는 띠를 쌓는다. inset이면 그 링은 들인 윤곽을 쓴다.
 * 법선은 (윤곽 법선 × kxy, kz)다.
 */
function pushBand(
  b: SolidBuilder, L: PreparedLoop,
  zA: number, insetA: boolean, zB: number, insetB: boolean, kxy: number, kz: number,
): void {
  const { n } = L;
  // 꼭짓점마다 "나가는 변의 시작"과 "들어오는 변의 끝" 정점. 매끈한 꼭짓점은 둘이 같은 정점이다.
  const ring = (z: number, inset: boolean): { start: number[]; end: number[] } => {
    const start: number[] = [];
    const end: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = inset ? L.qx[i] : L.px[i];
      const y = inset ? L.qy[i] : L.py[i];
      if (L.smooth[i]) {
        const v = b.vertex(x, y, z, L.vx[i] * kxy, L.vy[i] * kxy, kz);
        start.push(v);
        end.push(v);
      } else {
        const h = (i + n - 1) % n;
        end.push(b.vertex(x, y, z, L.ex[h] * kxy, L.ey[h] * kxy, kz));
        start.push(b.vertex(x, y, z, L.ex[i] * kxy, L.ey[i] * kxy, kz));
      }
    }
    return { start, end };
  };
  const A = ring(zA, insetA);
  const B = ring(zB, insetB);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    b.triangle(A.start[i], B.start[i], B.end[j]);
    b.triangle(A.start[i], B.end[j], A.end[j]);
  }
}

/**
 * 바깥 윤곽(outer)과 관통 구멍(holes)을 z0~z1 사이의 판으로 세워 builder에 쌓는다. 위·아래 면은 평평한
 * ±Z 평면이고, 윤곽마다 위·아래 모서리에 모따기가 들어간다. 모따기는 살 쪽으로 깎으므로 윤곽의 치수
 * (측벽 위치)는 준 그대로다.
 *
 * sockets는 벽 없이 캡에서만 비워 두는 윤곽이다 — 그 자리에는 다른 솔리드 조각(허브 보스 등)이 같은
 * 정점으로 이어져야 닫힌 면이 된다. 배열로 주면 위·아래 캡에 똑같이 뚫고, { top, bottom }으로 주면 면마다
 * 따로 뚫는다(한쪽 면에서만 파는 자리).
 */
export function pushPlate(
  b: SolidBuilder, outer: PlateLoop, holes: readonly PlateLoop[], z0: number, z1: number,
  sockets: PlateSockets | PlateFaceSockets = [],
): void {
  const thickness = z1 - z0;
  const loops = [prepareLoop(outer, true, thickness), ...holes.map((h) => prepareLoop(h, false, thickness))];
  for (const L of loops) {
    if (L.depth > 0) {
      pushBand(b, L, z1, true, z1 - L.depth, false, CHAMFER_NXY, CHAMFER_NZ);
      pushBand(b, L, z1 - L.depth, false, z0 + L.depth, false, 1, 0);
      pushBand(b, L, z0 + L.depth, false, z0, true, CHAMFER_NXY, -CHAMFER_NZ);
    } else {
      pushBand(b, L, z1, false, z0, false, 1, 0);
    }
  }

  // 평면 캡: 들인 윤곽을 삼각분할한다. 위·아래 소켓이 같으면 한 번만 나눠 같이 쓴다.
  const rims = loops.map((L) => L.qx.map((x, i) => new THREE.Vector2(x, L.qy[i])));
  const capOf = (socketLoops: PlateSockets): { all: THREE.Vector2[]; faces: number[][] } => {
    const capHoles = [...rims.slice(1), ...socketLoops.map((s) => [...s])];
    return { all: rims[0].concat(...capHoles), faces: THREE.ShapeUtils.triangulateShape(rims[0], capHoles) };
  };
  const pushCap = (cap: { all: THREE.Vector2[]; faces: number[][] }, z: number, up: boolean): void => {
    const { all } = cap;
    const v = all.map((p) => b.vertex(p.x, p.y, z, 0, 0, up ? 1 : -1));
    for (const [i, j, k] of cap.faces) {
      const ccw = (all[j].x - all[i].x) * (all[k].y - all[i].y) - (all[j].y - all[i].y) * (all[k].x - all[i].x) > 0;
      if (ccw === up) b.triangle(v[i], v[j], v[k]);
      else b.triangle(v[i], v[k], v[j]);
    }
  };
  const byFace: PlateFaceSockets = Array.isArray(sockets)
    ? { top: sockets, bottom: sockets } : sockets as PlateFaceSockets;
  const topSockets = byFace.top ?? [];
  const bottomSockets = byFace.bottom ?? [];
  const topCap = capOf(topSockets);
  pushCap(topCap, z1, true);
  pushCap(bottomSockets === topSockets ? topCap : capOf(bottomSockets), z0, false);
}

/**
 * 판 위에 솟은 돌기: 윤곽을 z0에서 z1까지 세운 측벽과 윗모서리 모따기, 윗면을 쌓는다. 밑은 열려 있다 —
 * 같은 윤곽(같은 점들)을 pushPlate의 윗면 소켓으로 넘겨 판과 한 몸으로 이어야 닫힌 면이 된다.
 */
export function pushBoss(b: SolidBuilder, loop: PlateLoop, z0: number, z1: number): void {
  // 모따기 깊이 한도(두께의 35%)는 돌기 높이 기준으로 본다(prepareLoop는 위·아래 두 모따기를 가정한다).
  const L = prepareLoop(loop, true, z1 - z0);
  if (L.depth > 0) {
    pushBand(b, L, z1, true, z1 - L.depth, false, CHAMFER_NXY, CHAMFER_NZ);
    pushBand(b, L, z1 - L.depth, false, z0, false, 1, 0);
  } else {
    pushBand(b, L, z1, false, z0, false, 1, 0);
  }
  const rim = L.qx.map((x, i) => new THREE.Vector2(x, L.qy[i]));
  const top = rim.map((p) => b.vertex(p.x, p.y, z1, 0, 0, 1));
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(rim, [])) {
    const ccw = (rim[j].x - rim[i].x) * (rim[k].y - rim[i].y) - (rim[j].y - rim[i].y) * (rim[k].x - rim[i].x) > 0;
    if (ccw) b.triangle(top[i], top[j], top[k]);
    else b.triangle(top[i], top[k], top[j]);
  }
}

/** 판에 파는 둥근 자리 하나(판 로컬 좌표). 보석·샤통이 앉는 카운터보어나 나사 머리 카운터싱크다. */
export interface PlateSeat {
  x: number; y: number;
  /** 자리가 열리는 면. +1이면 윗면(+Z), −1이면 아랫면이다. */
  side: 1 | -1;
  /** 자리 반지름(mm). */
  radius: number;
  /** 자리 바닥의 z. 앉는 부품의 밑면이 여기에 닿는다. */
  floor: number;
  /** 바닥 가운데를 반대쪽 면까지 뚫는 구멍의 반지름(mm). 피벗이나 나사 축부가 지난다. 0이면 뚫지 않은 막힌 자리다. */
  holeRadius: number;
}

/** 자리의 관통 구멍이 반대쪽 면으로 나오는 모서리의 모따기 폭(mm). */
const SEAT_EXIT_CHAMFER = 0.04;

/**
 * 반지름 radius인 자리의 둘레 다각형이 실제로 닿는 반지름. 자리는 외접 다각형으로 돌리므로(boreLoop와 같은 이유 —
 * 어디서도 준 반지름보다 좁아지지 않는다) 꼭짓점은 radius보다 조금 바깥에 놓인다.
 */
export function seatReach(radius: number): number {
  return radius / Math.cos(Math.PI / ringSteps(radius));
}

/**
 * z0~z1 판에 파는 둥근 자리의 안쪽 면(가장자리 모따기 → 벽 → 바닥 → 관통 구멍 벽 → 반대쪽 모따기)을 쌓고,
 * 그 자리가 두 면에 내는 구멍 윤곽을 돌려준다. 윤곽은 pushPlate의 면별 소켓으로 넘겨야 닫힌 면이 된다 —
 * open은 자리가 열리는 면, back은 반대쪽 면의 것이다(막힌 자리는 null). chamfer는 자리 가장자리 모따기의 가로 폭이다.
 */
export function pushSeat(
  b: SolidBuilder, seat: PlateSeat, chamfer: number, z0: number, z1: number,
): { open: THREE.Vector2[]; back: THREE.Vector2[] | null } {
  const n = ringSteps(seat.radius);
  const rp = seatReach(seat.radius);
  const rh = (seat.holeRadius * rp) / seat.radius;
  const zOpen = seat.side > 0 ? z1 : z0;
  const zBack = seat.side > 0 ? z0 : z1;
  // 모따기가 자리 깊이를 다 먹지 않게 줄인다(벽이 절반 넘게 남는다).
  const c = Math.min(chamfer, (Math.abs(zOpen - seat.floor) * 0.45) / CHAMFER_SLOPE);
  const e = Math.min(SEAT_EXIT_CHAMFER, chamfer);
  // 열린 면에서 반대쪽 면으로 가는 단면. 윗면에서 여는 자리는 이 순서가 곧 "오른쪽이 바깥"이다.
  const blind = seat.holeRadius === 0;
  const profile: Array<[number, number]> = [
    [rp + c, zOpen], [rp, zOpen - seat.side * c * CHAMFER_SLOPE], [rp, seat.floor], [rh, seat.floor],
  ];
  if (!blind) profile.push([rh, zBack + seat.side * e * CHAMFER_SLOPE], [rh + e, zBack]);
  if (seat.side < 0) profile.reverse();
  // 모따기가 0이면 겹치는 점이 생긴다 — 길이 0인 구간은 뺀다.
  const distinct = profile.filter((p, i) => i === 0 || p[0] !== profile[i - 1][0] || p[1] !== profile[i - 1][1]);
  pushRevolved(b, distinct, n, seat.x, seat.y);
  return { open: circlePoints(rp + c, n, seat.x, seat.y), back: blind ? null : circlePoints(rh + e, n, seat.x, seat.y) };
}

/** 판 두께에서 정하는 기본 모따기 폭(mm). */
export function defaultChamfer(thickness: number): number {
  return Math.min(thickness * 0.2, 0.07);
}

export interface FlatPartOptions {
  /**
   * 원점 구멍 반지름(mm) — 아버나 피벗 나사 축부가 지나는 자리. 0이면 뚫지 않는다.
   * 값은 geometry.userData.boreRadius에 남아 보어·아버 맞춤 테스트가 읽는다.
   */
  bore?: number;
  /**
   * 모따기 가로 폭(mm). 생략하면 defaultChamfer(thickness). 얇은 스프링처럼 모따기가 형상을 뭉개는
   * 부품은 작게 주거나 0으로 끈다.
   */
  chamfer?: number;
  /** Shape 안의 곡선(호·베지어) 하나를 나누는 수(품질 배율 적용 전). 기본 12. */
  curveSegments?: number;
}

/**
 * Shape(구멍 포함)를 두께 thickness의 판으로 세운다. 두께 중심이 z = 0이고 무늬 면이 로컬 ±Z 평면이다.
 * Shape의 좌표가 곧 측벽 위치라 기능 윤곽(캠·스네일·톱니·점퍼 코)의 치수는 그대로 지켜진다.
 */
export function createFlatPartGeometry(
  shape: THREE.Shape, thickness: number, options: FlatPartOptions = {},
): THREE.BufferGeometry {
  const chamfer = options.chamfer ?? defaultChamfer(thickness);
  const bore = options.bore ?? 0;
  const extracted = shape.extractPoints(detailSteps(options.curveSegments ?? 12, 3));
  const holes: PlateLoop[] = extracted.holes.map((points) => ({ points, chamfer }));
  if (bore > 0) holes.push({ points: boreLoop(bore), chamfer: Math.min(chamfer, bore * 0.25) });
  const b = new SolidBuilder();
  pushPlate(b, { points: extracted.shape, chamfer }, holes, -thickness / 2, thickness / 2);
  const geo = b.build();
  geo.userData.boreRadius = bore;
  return geo;
}

/** z0~z1을 채우는 판. 층이 다른 조각을 한 레버로 이어 붙일 때 쓴다. */
export const slabGeometry = (shape: THREE.Shape, z0: number, z1: number, options: FlatPartOptions = {}): THREE.BufferGeometry => (
  createFlatPartGeometry(shape, z1 - z0, options).translate(0, 0, (z0 + z1) / 2)
);

/**
 * 호를 lineTo 연쇄로 근사해 path에 잇는다. 현재 점이 호의 시작점이어야 한다(시작점은 다시 찍지 않는다).
 * 분할 수는 12°마다 1칸(품질 배율 적용)이다.
 */
export function arcLineTo(
  path: THREE.Path, cx: number, cy: number, r: number, a0: number, a1: number,
  steps = detailSteps(Math.ceil(Math.abs(a1 - a0) / (Math.PI / 15)), 2),
): void {
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    path.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
}

/**
 * 피벗 눈(원점 중심 원)에서 +X로 뻗는 곧은 팔의 윤곽. 눈은 팔 반대쪽으로 돌아 원점 둘레를 살로 채우고,
 * 팔 끝은 반원으로 닫는다. 피벗 구멍은 createFlatPartGeometry의 bore로 뚫는다.
 */
export function eyeArmShape(length: number, width: number, eyeRadius = PIVOT_EYE_RADIUS): THREE.Shape {
  const h = width / 2;
  const a = Math.asin(Math.min(h / eyeRadius, 1));
  const s = new THREE.Shape();
  s.moveTo(eyeRadius * Math.cos(a), eyeRadius * Math.sin(a));
  arcLineTo(s, 0, 0, eyeRadius, a, Math.PI * 2 - a);
  s.lineTo(length - h, -h);
  arcLineTo(s, length - h, 0, h, -Math.PI / 2, Math.PI / 2);
  s.closePath();
  return s;
}

/** 곧은 레버 팔: 피벗 눈(원점)에서 +X로 뻗어 끝이 둥근 막대. 기본값은 피벗 나사가 앉는 눈과 피벗 구멍이다. */
export function armGeometry(
  length: number, width: number, thickness: number, eyeRadius = PIVOT_EYE_RADIUS, bore = PIVOT_HOLE_RADIUS,
): THREE.BufferGeometry {
  return createFlatPartGeometry(eyeArmShape(length, width, eyeRadius), thickness, { bore });
}

/**
 * 점퍼·르비에 레버: 피벗 눈(원점)에서 +Y로 뻗어 V자 끝으로 톱니 골을 누르는 팔. halfWidth는 팔 밑동의 반폭이고
 * V자 끝은 (0, armLength)에 있다.
 */
export function jumperGeometry(armLength: number, thickness: number, halfWidth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const w = halfWidth;
  const a = Math.acos(w / PIVOT_EYE_RADIUS);
  s.moveTo(-w, PIVOT_EYE_RADIUS * Math.sin(a));
  s.lineTo(-w * 0.8, armLength - 0.5);
  s.lineTo(0, armLength);
  s.lineTo(w * 0.8, armLength - 0.5);
  s.lineTo(w, PIVOT_EYE_RADIUS * Math.sin(a));
  arcLineTo(s, 0, 0, PIVOT_EYE_RADIUS, a, -Math.PI - a);
  s.closePath();
  return createFlatPartGeometry(s, thickness, { bore: PIVOT_HOLE_RADIUS });
}

/** 판스프링 고정단을 꿰는 핀의 반지름, 그 핀 구멍의 반지름, 구멍을 두르는 둥근 발의 반지름(mm). */
export const SPRING_PIN_RADIUS = 0.15;
export const SPRING_PIN_HOLE = SPRING_PIN_RADIUS + 0.02;
export const SPRING_FOOT_RADIUS = 0.36;
/** 점퍼·랙을 누르는 판스프링의 폭(휘는 방향 두께, mm). 레버가 끝까지 젖혀져도 변형률이 1%를 넘지 않는 굵기다. */
export const BLADE_WIDTH = 0.08;
/** 판스프링 가운데가 옆으로 휘어 나온 정도를 정하는 조절점의 거리(mm). 피벗 눈과 나사 머리를 비켜 간다. */
export const BLADE_BOW = 0.5;

/**
 * 점퍼·클릭을 눌러 붙이는 판스프링 블레이드. 원점이 고정단이고(핀이 지나는 둥근 발) +X로 휘어 뻗는다.
 * 끝이 가늘어 모따기를 폭에 맞춰 줄인다. userData.blade에 치수를 남긴다(스프링 힘 계산용).
 */
export function bladeGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const a = Math.asin(width / 2 / SPRING_FOOT_RADIUS);
  const root = SPRING_FOOT_RADIUS * Math.cos(a);
  s.moveTo(root, -width / 2);
  s.quadraticCurveTo(length * 0.5, -BLADE_BOW - width / 2, length, -width * 0.3);
  s.lineTo(length, width * 0.3);
  s.quadraticCurveTo(length * 0.5, -BLADE_BOW + width / 2, root, width / 2);
  arcLineTo(s, 0, 0, SPRING_FOOT_RADIUS, a, Math.PI * 2 - a);
  s.closePath();
  const geometry = createFlatPartGeometry(s, thickness, { bore: SPRING_PIN_HOLE, chamfer: Math.min(defaultChamfer(thickness), width * 0.1) });
  geometry.userData.blade = { length, width, thickness };
  return geometry;
}

/** 뾰족한 이끝과 골이 번갈아 나오는 스타 휠. 잇수만큼 골이 있어 점퍼가 자리를 잡는다. 골 i는 i × 2π/teeth에 있다. */
export function starWheelGeometry(
  teeth: number, tipRadius: number, rootRadius: number, thickness: number, bore: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pitch = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const aRoot = i * pitch;
    const aTip = (i + 0.5) * pitch;
    if (i === 0) shape.moveTo(rootRadius * Math.cos(aRoot), rootRadius * Math.sin(aRoot));
    else shape.lineTo(rootRadius * Math.cos(aRoot), rootRadius * Math.sin(aRoot));
    shape.lineTo(tipRadius * Math.cos(aTip), tipRadius * Math.sin(aTip));
  }
  shape.closePath();
  return createFlatPartGeometry(shape, thickness, { bore });
}

/** 극좌표 프로파일 함수(각도 → 반지름) 그대로 잘라낸 캠 원판. 팔로워 노드와 같은 함수를 받는다. */
export function camGeometry(
  profile: (phi: number) => number, thickness: number, bore: number, samples: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < samples; i += 1) {
    const phi = (i / samples) * Math.PI * 2;
    const r = profile(phi);
    if (i === 0) shape.moveTo(r * Math.cos(phi), r * Math.sin(phi));
    else shape.lineTo(r * Math.cos(phi), r * Math.sin(phi));
  }
  shape.closePath();
  return createFlatPartGeometry(shape, thickness, { bore });
}

/** 허브(원점 중심 원) + 방사형 팔 하나로 이루어진 이송 핑거. 팔은 +X로 뻗어 끝이 reach 반지름에 닿는다. */
export function fingerGeometry(
  hubRadius: number, reach: number, width: number, thickness: number, bore: number,
): THREE.BufferGeometry {
  return createFlatPartGeometry(eyeArmShape(reach, width, hubRadius), thickness, { bore });
}

/**
 * 원심 거버너의 웨이트 팔: 피벗 눈(원점, 반지름 eyeRadius)에서 +X로 뻗은 반폭 halfWidth의 팔 끝에 반지름
 * weightRadius의 추가 달린다. 추의 바깥 끝이 x = arm에 온다.
 */
export function weightArmGeometry(
  arm: number, weightRadius: number, eyeRadius: number, halfWidth: number, thickness: number,
): THREE.BufferGeometry {
  const a = Math.asin(halfWidth / eyeRadius);
  const b = Math.asin(halfWidth / weightRadius);
  const s = new THREE.Shape();
  s.moveTo(eyeRadius * Math.cos(a), halfWidth);
  arcLineTo(s, 0, 0, eyeRadius, a, Math.PI * 2 - a);
  s.lineTo(arm - weightRadius - weightRadius * Math.cos(b), -halfWidth);
  arcLineTo(s, arm - weightRadius, 0, weightRadius, -Math.PI + b, Math.PI - b);
  s.closePath();
  return createFlatPartGeometry(s, thickness);
}
