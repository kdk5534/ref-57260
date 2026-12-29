// 회중시계 케이스 외장(페블 밴드·베젤·박스 사파이어·펜던트·크라운·보우·밴드 조작부·각인 패치)의 실치수 솔리드 빌더
import * as THREE from 'three';
import { detailSteps } from './flatPart';
import { mergeSolids } from './cageParts';

/** (r, z) 단면 꼭짓점. */
export type ProfilePoint = readonly [number, number];

/** 케이스 치수(mm). 앞면 기준이고 뒤쪽은 z를 뒤집은 거울이다. context-notes.md Q6 절의 표와 같다. */
export const CASE_DIMENSIONS = {
  /** 밴드 바깥 단면 원호의 반지름과 그 중심의 r. r(z) = center + √(R² − z²). */
  pebbleRadius: 60,
  pebbleCenter: -11,
  /** 밴드와 베젤이 만나는 이음면 z. */
  jointZ: 18.6,
  /** 밴드 안쪽 보어 반지름과 보어가 끝나는 |z|. */
  boreRadius: 37.6,
  boreHalfZ: 14.85,
  /** 무브먼트 턱(앞 플레이트 위를 덮는 링) 안쪽 반지름과 위 z. */
  ledgeRadius: 35.3,
  ledgeTopZ: 15.4,
  /** 다이얼 받침 링 안쪽 반지름과 다이얼이 앉는 면 z. */
  seatRadius: 37.0,
  dialSeatZ: 17.65,
  /** 다이얼 자리 벽 반지름. */
  dialRecessRadius: 40.3,
  /** 베젤 보어(다이얼 개구부) 반지름. */
  dialOpeningRadius: 39.9,
  /** 사파이어 바깥 정점 z(케이스 두께 50.55의 절반). */
  crystalApexZ: 25.275,
  /** 보우 중심선 원(중심 y, 반지름), 선 반지름, 피벗 (±x, y). 맨 위 y = 82.7, 밴드 아래 y = −49 → 높이 131.7. */
  bowCenterY: 65.915,
  bowRadius: 14.985,
  bowWire: 1.8,
  bowPivotX: 7.6,
  bowPivotY: 53,
  /** 크라운 아래 면 y(축 위). */
  crownBaseY: 56.5,
} as const;

/** 밴드 바깥면(페블)의 반지름. */
export function bandOuterRadius(z: number): number {
  const { pebbleRadius: R, pebbleCenter: c } = CASE_DIMENSIONS;
  return c + Math.sqrt(R * R - z * z);
}

/** 밴드 바깥면 바깥 법선의 (r, z) 성분(원호 중심에서 그 점으로 가는 방향). */
function bandOuterNormal(z: number): [number, number] {
  const { pebbleRadius: R, pebbleCenter: c } = CASE_DIMENSIONS;
  return [(bandOuterRadius(z) - c) / R, z / R];
}

/** 밴드 안쪽(무브먼트·다이얼 쪽) 반지름. 단이 바뀌는 z에서는 넓은 쪽을 돌려준다(간섭 검사용). */
export function bandInnerRadius(z: number): number {
  const D = CASE_DIMENSIONS;
  const a = Math.abs(z);
  if (a <= D.boreHalfZ) return D.boreRadius;
  if (a < D.ledgeTopZ) return D.ledgeRadius;
  if (a <= D.dialSeatZ) return D.seatRadius;
  return D.dialRecessRadius;
}

/** 꺾임이 이 각보다 작은 윤곽 꼭짓점은 두 구간 법선의 평균으로 매끈하게 잇는다. */
const SMOOTH_COS = Math.cos((40 * Math.PI) / 180);

/** 위치·법선을 쌓으면서 위치를 다시 읽을 수 있는 인덱스 메시 빌더(방향 판정에 쓴다). */
class Accum {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly idx: number[] = [];

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    return this.p.length / 3 - 1;
  }

  vec(p: THREE.Vector3, n: THREE.Vector3): number {
    return this.v(p.x, p.y, p.z, n.x, n.y, n.z);
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** (a, b, c)의 면 법선이 ref와 같은 쪽이면 true. */
  agrees(a: number, b: number, c: number, ref: THREE.Vector3): boolean {
    const P = this.p;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    return (uy * vz - uz * vy) * ref.x + (uz * vx - ux * vz) * ref.y + (ux * vy - uy * vx) * ref.z >= 0;
  }

  normalOf(i: number): THREE.Vector3 {
    return new THREE.Vector3(this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2]);
  }

  geometry(): THREE.BufferGeometry {
    const count = this.p.length / 3;
    const uv = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      uv[i * 2] = this.p[i * 3];
      uv[i * 2 + 1] = this.p[i * 3 + 1];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    return geo;
  }
}

/**
 * 같은 꼭짓점 수의 두 고리(위·아래 또는 안·밖) 사이를 사각 띠로 잇는다. 감는 방향은 첫 사각형의 면 법선이
 * 첫 꼭짓점의 법선과 같은 쪽이 되도록 한 번 정하고 띠 전체에 쓴다(띠는 한 방향으로만 돌기 때문이다).
 */
function stripBetween(acc: Accum, top: number[], bottom: number[], closed = true): void {
  const m = top.length;
  const last = closed ? m : m - 1;
  const forward = acc.agrees(top[0], top[1 % m], bottom[0], acc.normalOf(top[0]));
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % m;
    if (forward) {
      acc.tri(top[i], top[j], bottom[i]);
      acc.tri(top[j], bottom[j], bottom[i]);
    } else {
      acc.tri(top[i], bottom[i], top[j]);
      acc.tri(top[j], bottom[i], bottom[j]);
    }
  }
}

/** 중심 꼭짓점에서 고리로 펼치는 부채. 감는 방향은 strip과 같은 방식으로 정한다. */
function fanFrom(acc: Accum, center: number, ring: number[]): void {
  const m = ring.length;
  const forward = acc.agrees(center, ring[0], ring[1], acc.normalOf(center));
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    if (forward) acc.tri(center, ring[i], ring[j]);
    else acc.tri(center, ring[j], ring[i]);
  }
}

export interface RevolveOptions {
  /** 둘레 분할 수. */
  segments: number;
  /**
   * 윤곽 꼭짓점 i를 둘레각 a에서 반지름 방향으로 더할 양(플루트 등). 지정하면 법선을 면에서 다시 구한다
   * (매끈하게 이은 고리는 이웃 면 평균, 날을 세운 고리는 제 면만 쓴다).
   */
  modulate?: (i: number, angle: number) => number;
}

/**
 * 닫힌 (r, z) 윤곽(반시계 — 진행 방향 오른쪽이 바깥)을 Z축 둘레로 돌린 닫힌 솔리드.
 * 꺾임이 40°보다 작은 꼭짓점은 두 구간 법선의 평균을 써서 매끈하게 잇는다 — 둘레·윤곽 양쪽 모두 법선이
 * 이어져 큰 곡면의 반사가 다각형 면으로 끊기지 않는다. 더 크게 꺾이는 꼭짓점은 고리를 둘로 나눠 날을 세운다.
 * r = 0인 꼭짓점은 축 위 한 점(부채)이 되고, 축 위 두 점을 잇는 구간은 면을 만들지 않는다.
 */
export function revolveSolid(profile: readonly ProfilePoint[], opts: RevolveOptions): THREE.BufferGeometry {
  const n = profile.length;
  const N = opts.segments;
  const onAxis = (i: number): boolean => profile[((i % n) + n) % n][0] <= 1e-9;
  const edgeN: Array<[number, number] | null> = [];
  for (let i = 0; i < n; i++) {
    const [r0, z0] = profile[i];
    const [r1, z1] = profile[(i + 1) % n];
    if (onAxis(i) && onAxis(i + 1)) {
      edgeN.push(null);
      continue;
    }
    const len = Math.hypot(r1 - r0, z1 - z0);
    edgeN.push([(z1 - z0) / len, -(r1 - r0) / len]);
  }
  const cos: number[] = [];
  const sin: number[] = [];
  for (let s = 0; s < N; s++) {
    const a = (s / N) * Math.PI * 2;
    cos.push(Math.cos(a));
    sin.push(Math.sin(a));
  }
  const acc = new Accum();
  const ring = (i: number, nr: number, nz: number): number[] => {
    const [r, z] = profile[i];
    if (r <= 1e-9) {
      const apex = acc.v(0, 0, z, 0, 0, nz >= 0 ? 1 : -1);
      return new Array<number>(N).fill(apex);
    }
    const out: number[] = [];
    for (let s = 0; s < N; s++) {
      const rr = r + (opts.modulate ? opts.modulate(i, (s / N) * Math.PI * 2) : 0);
      out.push(acc.v(rr * cos[s], rr * sin[s], z, nr * cos[s], nr * sin[s], nz));
    }
    return out;
  };
  const ringIn: number[][] = [];
  const ringOut: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = edgeN[(i - 1 + n) % n];
    const c = edgeN[i];
    if (a && c && a[0] * c[0] + a[1] * c[1] >= SMOOTH_COS) {
      const len = Math.hypot(a[0] + c[0], a[1] + c[1]);
      const shared = ring(i, (a[0] + c[0]) / len, (a[1] + c[1]) / len);
      ringIn[i] = shared;
      ringOut[i] = shared;
    } else {
      ringIn[i] = a ? ring(i, a[0], a[1]) : [];
      ringOut[i] = c ? ring(i, c[0], c[1]) : [];
    }
  }
  for (let i = 0; i < n; i++) {
    if (!edgeN[i]) continue;
    const A = ringOut[i];
    const B = ringIn[(i + 1) % n];
    const aAxis = onAxis(i);
    const bAxis = onAxis(i + 1);
    for (let s = 0; s < N; s++) {
      const t = (s + 1) % N;
      if (!aAxis) acc.tri(A[s], A[t], B[s]);
      if (!bAxis) acc.tri(A[t], B[t], B[s]);
    }
  }
  const geo = acc.geometry();
  if (opts.modulate) geo.computeVertexNormals();
  return geo;
}

/** 축을 +Z → +Y로 돌린다(크라운·펜던트·튜브처럼 12시 방향 축 부품). */
function zToY(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return geo.rotateX(-Math.PI / 2);
}

/** 축을 +Z → +X로 돌린다(밴드 조작부: 로컬 +X가 그 자리의 반지름 방향이다). */
function zToX(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return geo.rotateY(Math.PI / 2);
}

/** 3차 베지에를 steps 구간으로 나눈 점(시작점 제외, 끝점 포함). */
function bezier(p0: ProfilePoint, p1: ProfilePoint, p2: ProfilePoint, p3: ProfilePoint, steps: number): ProfilePoint[] {
  const out: ProfilePoint[] = [];
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const u = 1 - t;
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    out.push([
      w0 * p0[0] + w1 * p1[0] + w2 * p2[0] + w3 * p3[0],
      w0 * p0[1] + w1 * p1[1] + w2 * p2[1] + w3 * p3[1],
    ]);
  }
  return out;
}

/** (cr, cz) 중심 반지름 rad 원호의 점(a0 → a1, 시작점 포함 여부 선택). */
function arcPoints(cr: number, cz: number, rad: number, a0: number, a1: number, steps: number, includeStart: boolean): ProfilePoint[] {
  const out: ProfilePoint[] = [];
  for (let k = includeStart ? 0 : 1; k <= steps; k++) {
    const a = a0 + ((a1 - a0) * k) / steps;
    out.push([cr + rad * Math.cos(a), cz + rad * Math.sin(a)]);
  }
  return out;
}

// ───────────────────────────── 밴드 ─────────────────────────────

/** 반지름선 축을 따라 파 내려간 둥근 가공(카운터보어·관통 구멍·막힌 원형 홈). */
export interface BandRoundFeature {
  kind: 'round';
  /** 가공 축의 방향각(rad, +X에서 반시계)과 z. 축은 그 z 평면 위의 반지름선이다. */
  theta: number;
  z: number;
  /**
   * 바깥에서 안쪽으로 내려가는 원통 단(반지름이 줄어드는 순서). depth는 축 위 바깥면 r(z)에서 바닥 평면까지의
   * 깊이이고, 마지막 단의 depth가 'through'면 안쪽 보어까지 뚫는다.
   */
  steps: ReadonlyArray<{ radius: number; depth: number | 'through' }>;
}

/** 둘레 방향으로 긴 둥근 모서리 사각 홈(슬라이드·셀렉터·창). 벽은 반지름선, 바닥은 바깥면을 depth만큼 들인 면이다. */
export interface BandSlotFeature {
  kind: 'slot';
  theta: number;
  z: number;
  /** 둘레 방향 반길이(바깥면 위 호 길이)·z 방향 반높이·모서리 반지름·깊이(mm). */
  halfLength: number;
  halfHeight: number;
  corner: number;
  depth: number;
  /**
   * 홈 속에서 넓어지는 자리(창보다 큰 표시판이 미끄러지는 공간). 바깥면에서 lid만큼 들어간 곳부터 홈 바닥까지
   * 반길이·반높이가 이 값으로 넓어진다(모서리 반지름은 홈과 같다).
   */
  pocket?: { halfLength: number; halfHeight: number; lid: number };
  /** 홈 바닥에서 안쪽 보어까지 뚫린 틈(손잡이의 심이 지나는 자리). 반길이는 바깥면의 호로 재고, 모서리는 홈과 같은 비율로 둥글다. */
  through?: { halfLength: number; halfHeight: number };
}

export type BandFeature = BandRoundFeature | BandSlotFeature;

/** 관통 구멍 둘레에서 보어 격자 행을 구멍 반지름보다 이만큼 밖에 둔다(mm). */
const BORE_ROW_MARGIN = 0.6;
/** 가공 자리를 둘러쌀 격자 사각형을 발자국보다 이만큼 넓게 잡는다(행 방향, mm). */
const ROW_MARGIN = 0.3;

/** 밴드 앞쪽 이음면·베젤 스냅 홈·다이얼 자리·무브먼트 턱 윤곽(바깥 이음 모서리 다음부터 보어 위 끝 전까지). */
const BAND_FRONT_FACE: readonly ProfilePoint[] = [
  [45.1, 18.6], [45.1, 17.3], [43.7, 17.3], [43.7, 18.6],
  [40.3, 18.6], [40.3, 17.65], [37.0, 17.65], [37.0, 15.4], [35.3, 15.4], [35.3, 14.85],
];

interface FootPoint {
  /** 메시 꼭짓점 번호(면 법선을 가진 발자국 점). */
  index: number;
  /** 가공 중심 기준 평면 좌표: s = 둘레 호 길이, z. */
  s: number;
  z: number;
}

/** -π..π로 감는다. */
function wrapPi(a: number): number {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
}

/**
 * 바깥 고리 A(격자 사각형 둘레)와 안쪽 고리 B(가공 발자국)를 중심각 순서로 엮어 사이를 채운다(등고선 잇기).
 * 두 고리 모두 (s, z) 평면에서 반시계이고 원점(가공 중심)에 대해 별 모양이다. 매 걸음 다음 점의 중심각이 작은
 * 쪽으로 한 칸 나아가되, 그 삼각형이 뒤집히고(넓이 ≤ 0) 다른 쪽이 맞으면 다른 쪽으로 나아간다 — 격자 칸이 굵어
 * 바깥 고리의 각 간격이 벌어져도 발자국 모서리 근처 삼각형이 뒤집히지 않는다.
 * outward가 false면(보어처럼 법선이 축을 향하는 면) 삼각형을 뒤집는다.
 */
function zipper(acc: Accum, A: FootPoint[], B: FootPoint[], outward: boolean): void {
  const ang = (p: FootPoint): number => Math.atan2(p.z, p.s);
  const rotate = (L: FootPoint[]): FootPoint[] => {
    let m = 0;
    for (let i = 1; i < L.length; i++) if (ang(L[i]) < ang(L[m])) m = i;
    return [...L.slice(m), ...L.slice(0, m)];
  };
  const a = rotate(A);
  const b = rotate(B);
  const unwrap = (L: FootPoint[]): number[] => {
    const out = L.map(ang);
    for (let i = 1; i < out.length; i++) while (out[i] < out[i - 1]) out[i] += Math.PI * 2;
    return out;
  };
  const angA = unwrap(a);
  const angB = unwrap(b);
  const nA = a.length;
  const nB = b.length;
  const nextA = (i: number): number => (i + 1 < nA ? angA[i + 1] : angA[0] + Math.PI * 2);
  const nextB = (j: number): number => (j + 1 < nB ? angB[j + 1] : angB[0] + Math.PI * 2);
  const area = (p: FootPoint, q: FootPoint, r: FootPoint): number =>
    (q.s - p.s) * (r.z - p.z) - (q.z - p.z) * (r.s - p.s);
  const emit = (p: number, q: number, r: number): void => {
    if (outward) acc.tri(p, q, r);
    else acc.tri(p, r, q);
  };
  let i = 0;
  let j = 0;
  while (i < nA || j < nB) {
    const ai = a[i % nA];
    const ai1 = a[(i + 1) % nA];
    const bj = b[j % nB];
    const bj1 = b[(j + 1) % nB];
    let useA = j >= nB || (i < nA && nextA(i) <= nextB(j));
    if (i < nA && j < nB) {
      const okA = area(ai, ai1, bj) > 0;
      const okB = area(bj1, bj, ai) > 0;
      if (useA && !okA && okB) useA = false;
      else if (!useA && !okB && okA) useA = true;
    }
    if (useA) {
      emit(ai.index, ai1.index, bj.index);
      i++;
    } else {
      emit(bj1.index, bj.index, ai.index);
      j++;
    }
  }
}

/** 둥근 모서리 사각형(반시계, (s, z)). 모서리 반지름이 반높이와 같으면 스타디움이다. 긴 변은 maxLen 이하로 나눈다. */
function roundedRect(hl: number, hh: number, rc: number, arcSteps: number, maxLen: number): Array<[number, number]> {
  const raw: Array<[number, number]> = [];
  const corners: Array<[number, number, number]> = [
    [hl - rc, -hh + rc, -Math.PI / 2], [hl - rc, hh - rc, 0], [-hl + rc, hh - rc, Math.PI / 2], [-hl + rc, -hh + rc, Math.PI],
  ];
  for (const [cx, cz, a0] of corners) {
    for (let k = 0; k <= arcSteps; k++) {
      const a = a0 + ((Math.PI / 2) * k) / arcSteps;
      const p: [number, number] = [cx + rc * Math.cos(a), cz + rc * Math.sin(a)];
      const prev = raw[raw.length - 1];
      if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-9) raw.push(p);
    }
  }
  if (Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]) <= 1e-9) raw.pop();
  const out: Array<[number, number]> = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i];
    const q = raw[(i + 1) % raw.length];
    const pieces = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / maxLen));
    for (let k = 0; k < pieces; k++) {
      out.push([p[0] + ((q[0] - p[0]) * k) / pieces, p[1] + ((q[1] - p[1]) * k) / pieces]);
    }
  }
  return out;
}

/** 꼭짓점 수가 같은 두 고리의 변 i를 똑같은 수로 나눈다. 나눈 수는 바깥 고리 b의 변이 maxLen 이하가 되게 정한다. */
function subdividePair(
  a: ReadonlyArray<[number, number]>, b: ReadonlyArray<[number, number]>, maxLen: number,
): [Array<[number, number]>, Array<[number, number]>] {
  const pieces = b.map((p, i) => {
    const q = b[(i + 1) % b.length];
    return Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / maxLen));
  });
  const split = (L: ReadonlyArray<[number, number]>): Array<[number, number]> => L.flatMap((p, i) => {
    const q = L[(i + 1) % L.length];
    return Array.from({ length: pieces[i] }, (_, k): [number, number] => (
      [p[0] + ((q[0] - p[0]) * k) / pieces[i], p[1] + ((q[1] - p[1]) * k) / pieces[i]]
    ));
  });
  return [split(a), split(b)];
}

/**
 * 케이스 밴드. 바깥은 반지름 60 원호 단면(페블)을 돌린 면이고, 안쪽은 베젤 스냅 홈·다이얼 자리·무브먼트 턱·
 * 보어로 된 두꺼운 닫힌 솔리드다. 바깥면과 보어는 (θ, z) 격자로 세우고, 가공 자리(features)마다 둘레의 격자
 * 칸을 비운 뒤 칸 둘레와 가공 발자국 사이를 엮어 채우고 벽·바닥을 내린다 — 이음매 없이 워터타이트하다.
 * 가공 자리를 둘러싼 격자 칸이 서로 겹치면 예외를 던진다(분할 수가 바뀌어도 테스트가 잡는다).
 */
export function createCaseBandGeometry(features: readonly BandFeature[], segments: number): THREE.BufferGeometry {
  const D = CASE_DIMENSIONS;
  const N = segments;
  const dTheta = (Math.PI * 2) / N;
  type Surf = 'outer' | 'bore' | 'face';
  const prof: Array<{ r: number; z: number; surf: Surf }> = [];
  const rows = detailSteps(32, 18);
  for (let k = 0; k <= rows; k++) {
    const z = -D.jointZ + (2 * D.jointZ * k) / rows;
    prof.push({ r: bandOuterRadius(z), z, surf: 'outer' });
  }
  const outerFirst = 0;
  const outerLast = rows;
  for (const [r, z] of BAND_FRONT_FACE) prof.push({ r, z, surf: 'face' });
  const boreZ = new Set<number>([D.boreHalfZ, -D.boreHalfZ]);
  const addBoreRows = (z: number, half: number): void => {
    const reach = half + BORE_ROW_MARGIN;
    boreZ.add(Math.round((z + reach) * 1e6) / 1e6);
    boreZ.add(Math.round((z - reach) * 1e6) / 1e6);
  };
  for (const f of features) {
    if (f.kind === 'slot') {
      if (f.through) addBoreRows(f.z, f.through.halfHeight);
      continue;
    }
    const last = f.steps[f.steps.length - 1];
    if (last.depth === 'through') addBoreRows(f.z, last.radius);
  }
  const boreFirst = prof.length;
  for (const z of [...boreZ].sort((a, b) => b - a)) prof.push({ r: D.boreRadius, z, surf: 'bore' });
  const boreLast = prof.length - 1;
  for (let i = BAND_FRONT_FACE.length - 1; i >= 0; i--) {
    prof.push({ r: BAND_FRONT_FACE[i][0], z: -BAND_FRONT_FACE[i][1], surf: 'face' });
  }

  const n = prof.length;
  const edgeN: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = prof[i];
    const b = prof[(i + 1) % n];
    const len = Math.hypot(b.r - a.r, b.z - a.z);
    edgeN.push([(b.z - a.z) / len, -(b.r - a.r) / len]);
  }
  const cos: number[] = [];
  const sin: number[] = [];
  for (let s = 0; s < N; s++) {
    cos.push(Math.cos(s * dTheta));
    sin.push(Math.sin(s * dTheta));
  }
  const acc = new Accum();
  const ring = (i: number, nr: number, nz: number): number[] => {
    const { r, z } = prof[i];
    const out: number[] = [];
    for (let s = 0; s < N; s++) out.push(acc.v(r * cos[s], r * sin[s], z, nr * cos[s], nr * sin[s], nz));
    return out;
  };
  const ringIn: number[][] = [];
  const ringOut: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = edgeN[(i - 1 + n) % n];
    const c = edgeN[i];
    if (a[0] * c[0] + a[1] * c[1] >= SMOOTH_COS) {
      let nr: number;
      let nz: number;
      if (prof[i].surf === 'outer') [nr, nz] = bandOuterNormal(prof[i].z);
      else if (prof[i].surf === 'bore') [nr, nz] = [-1, 0];
      else {
        const len = Math.hypot(a[0] + c[0], a[1] + c[1]);
        [nr, nz] = [(a[0] + c[0]) / len, (a[1] + c[1]) / len];
      }
      const shared = ring(i, nr, nz);
      ringIn[i] = shared;
      ringOut[i] = shared;
    } else {
      ringIn[i] = ring(i, a[0], a[1]);
      ringOut[i] = ring(i, c[0], c[1]);
    }
  }

  const removed = new Set<number>();
  interface SurfaceDef {
    first: number;
    last: number;
    radius: (z: number) => number;
    normal: (theta: number, z: number) => THREE.Vector3;
    outward: boolean;
  }
  const outerSurf: SurfaceDef = {
    first: outerFirst, last: outerLast, radius: bandOuterRadius, outward: true,
    normal: (t, z) => {
      const [nr, nz] = bandOuterNormal(z);
      return new THREE.Vector3(nr * Math.cos(t), nr * Math.sin(t), nz);
    },
  };
  const boreSurf: SurfaceDef = {
    first: boreFirst, last: boreLast, radius: () => D.boreRadius, outward: false,
    normal: (t) => new THREE.Vector3(-Math.cos(t), -Math.sin(t), 0),
  };

  /** 면 위 점(θ, z)에 면 법선을 단 꼭짓점. */
  const surfaceVertex = (surf: SurfaceDef, p: THREE.Vector3): { index: number; theta: number } => {
    const theta = Math.atan2(p.y, p.x);
    return { index: acc.vec(p, surf.normal(theta, p.z)), theta };
  };

  /** 가공 발자국 둘레의 격자 칸을 비우고 칸 둘레와 발자국 사이를 엮는다. */
  const fillAround = (
    surf: SurfaceDef, thetaC: number, zc: number, foot: Array<{ index: number; theta: number; z: number }>,
  ): void => {
    const rref = surf.radius(zc);
    let tMin = Infinity;
    let tMax = -Infinity;
    let zMin = Infinity;
    let zMax = -Infinity;
    const footPts: FootPoint[] = foot.map((f) => {
      const u = thetaC + wrapPi(f.theta - thetaC);
      tMin = Math.min(tMin, u);
      tMax = Math.max(tMax, u);
      zMin = Math.min(zMin, f.z);
      zMax = Math.max(zMax, f.z);
      return { index: f.index, s: (u - thetaC) * rref, z: f.z - zc };
    });
    const c0 = Math.floor(tMin / dTheta) - 1;
    const c1 = Math.ceil(tMax / dTheta) + 1;
    const span: number[] = [];
    for (let k = surf.first; k <= surf.last; k++) span.push(k);
    span.sort((p, q) => prof[p].z - prof[q].z);
    let lo = -1;
    let hi = -1;
    for (let j = 0; j < span.length; j++) if (prof[span[j]].z <= zMin - ROW_MARGIN + 1e-9) lo = j;
    for (let j = span.length - 1; j >= 0; j--) if (prof[span[j]].z >= zMax + ROW_MARGIN - 1e-9) hi = j;
    if (lo < 0 || hi < 0 || hi - lo < 1) throw new Error('케이스 밴드 가공 자리가 면 끝에 걸린다');
    const asc = span.slice(lo, hi + 1);
    const nodeRing = (k: number): number[] => (k === surf.first ? ringOut[k] : ringIn[k]);
    const node = (k: number, c: number): FootPoint => ({
      index: nodeRing(k)[((c % N) + N) % N],
      s: (c * dTheta - thetaC) * rref,
      z: prof[k].z - zc,
    });
    const loop: FootPoint[] = [];
    for (let c = c0; c <= c1; c++) loop.push(node(asc[0], c));
    for (let j = 1; j < asc.length; j++) loop.push(node(asc[j], c1));
    for (let c = c1 - 1; c >= c0; c--) loop.push(node(asc[asc.length - 1], c));
    for (let j = asc.length - 2; j >= 1; j--) loop.push(node(asc[j], c0));
    const kMin = Math.min(asc[0], asc[asc.length - 1]);
    const kMax = Math.max(asc[0], asc[asc.length - 1]);
    for (let k = kMin; k < kMax; k++) {
      for (let c = c0; c < c1; c++) {
        const key = k * N + (((c % N) + N) % N);
        if (removed.has(key)) throw new Error('케이스 밴드 가공 자리가 서로 겹친다');
        removed.add(key);
      }
    }
    zipper(acc, loop, footPts, surf.outward);
  };

  for (const f of features) {
    const tc = f.theta;
    const zc = f.z;
    const u = new THREE.Vector3(Math.cos(tc), Math.sin(tc), 0);
    const v = new THREE.Vector3(-Math.sin(tc), Math.cos(tc), 0);
    if (f.kind === 'round') {
      const nPhi = Math.max(16, detailSteps(28));
      const phis: number[] = [];
      for (let m = 0; m < nPhi; m++) phis.push((m / nPhi) * Math.PI * 2);
      const at = (t: number, rho: number, phi: number): THREE.Vector3 =>
        u.clone().multiplyScalar(t).addScaledVector(v, rho * Math.cos(phi)).setZ(zc + rho * Math.sin(phi));
      const onSurface = (surf: SurfaceDef, rho: number): THREE.Vector3[] => phis.map((phi) => {
        const w = rho * Math.cos(phi);
        const r = surf.radius(zc + rho * Math.sin(phi));
        return at(Math.sqrt(r * r - w * w), rho, phi);
      });
      const wallNormal = (phi: number): THREE.Vector3 =>
        v.clone().multiplyScalar(-Math.cos(phi)).setZ(-Math.sin(phi));
      const wallLoop = (pts: THREE.Vector3[]): number[] => pts.map((p, m) => acc.vec(p, wallNormal(phis[m])));
      const floorLoop = (pts: THREE.Vector3[]): number[] => pts.map((p) => acc.vec(p, u));
      const surfaceFoot = (surf: SurfaceDef, pts: THREE.Vector3[]): void => {
        fillAround(surf, tc, zc, pts.map((p) => ({ ...surfaceVertex(surf, p), z: p.z })));
      };

      const rc = bandOuterRadius(zc);
      let top = onSurface(outerSurf, f.steps[0].radius);
      surfaceFoot(outerSurf, top);
      for (let j = 0; j < f.steps.length; j++) {
        const step = f.steps[j];
        if (step.depth === 'through') {
          const bottom = onSurface(boreSurf, step.radius);
          stripBetween(acc, wallLoop(top), wallLoop(bottom));
          surfaceFoot(boreSurf, bottom);
          break;
        }
        const tf = rc - step.depth;
        const bottom = phis.map((phi) => at(tf, step.radius, phi));
        stripBetween(acc, wallLoop(top), wallLoop(bottom));
        if (j === f.steps.length - 1) {
          fanFrom(acc, acc.vec(at(tf, 0, 0), u), floorLoop(bottom));
        } else {
          const inner = phis.map((phi) => at(tf, f.steps[j + 1].radius, phi));
          stripBetween(acc, floorLoop(bottom), floorLoop(inner));
          top = inner;
        }
      }
    } else {
      const rc = bandOuterRadius(zc);
      const arcSteps = Math.max(3, detailSteps(6));
      let outline = roundedRect(f.halfLength, f.halfHeight, f.corner, arcSteps, 0.5);
      let pocketOutline: Array<[number, number]> = [];
      let slit: Array<[number, number]> = [];
      if (f.through) {
        [slit, outline] = subdividePair(
          roundedRect(f.through.halfLength, f.through.halfHeight, (f.through.halfHeight * f.corner) / f.halfHeight, arcSteps, Infinity),
          roundedRect(f.halfLength, f.halfHeight, f.corner, arcSteps, Infinity), 0.5,
        );
      }
      if (f.pocket) {
        [outline, pocketOutline] = subdividePair(
          roundedRect(f.halfLength, f.halfHeight, f.corner, arcSteps, Infinity),
          roundedRect(f.pocket.halfLength, f.pocket.halfHeight, f.corner, arcSteps, Infinity), 0.5,
        );
      }
      const thetaOf = (s: number): number => tc + s / rc;
      /** 바깥면에서 depth만큼 들인 면 위의 윤곽 점. */
      const sunk = (L: ReadonlyArray<[number, number]>, depth: number): THREE.Vector3[] => L.map(([s, dz]) => {
        const t = thetaOf(s);
        const r = bandOuterRadius(zc + dz) - depth;
        return new THREE.Vector3(r * Math.cos(t), r * Math.sin(t), zc + dz);
      });
      const surfPts = sunk(outline, 0);
      fillAround(outerSurf, tc, zc, surfPts.map((p) => ({ ...surfaceVertex(outerSurf, p), z: p.z })));
      // 벽 법선: (s, z) 윤곽의 안쪽(홈 쪽) 법선을 둘레 접선·z로 옮긴다. 꼭짓점마다 두 변 법선의 평균.
      const wallNormals = (L: ReadonlyArray<[number, number]>): THREE.Vector3[] => L.map((_, i) => {
        const p = L[(i - 1 + L.length) % L.length];
        const q = L[i];
        const r = L[(i + 1) % L.length];
        const e1 = [q[0] - p[0], q[1] - p[1]];
        const e2 = [r[0] - q[0], r[1] - q[1]];
        const l1 = Math.hypot(e1[0], e1[1]);
        const l2 = Math.hypot(e2[0], e2[1]);
        const ns = -e1[1] / l1 - e2[1] / l2;
        const nz = e1[0] / l1 + e2[0] / l2;
        const len = Math.hypot(ns, nz);
        const t = thetaOf(q[0]);
        return new THREE.Vector3(-Math.sin(t) * ns / len, Math.cos(t) * ns / len, nz / len);
      });
      const wall = (L: ReadonlyArray<[number, number]>, d0: number, d1: number): void => {
        const wallN = wallNormals(L);
        stripBetween(
          acc, sunk(L, d0).map((p, i) => acc.vec(p, wallN[i])), sunk(L, d1).map((p, i) => acc.vec(p, wallN[i])),
        );
      };
      let floorPts = sunk(outline, f.depth);
      if (f.pocket) {
        const { lid, halfLength } = f.pocket;
        wall(outline, 0, lid);
        // 넓은 자리의 천장: 창 윤곽에서 자리 윤곽까지 여러 겹으로 나눠 둥근 면을 따라간다(한 겹이면 현이 표시판을 파고든다).
        const layers = Math.ceil((halfLength - f.halfLength) / 0.8);
        let inner: number[] = [];
        for (let k = 0; k <= layers; k++) {
          const ringPts = sunk(outline.map(([s, dz], i): [number, number] => (
            [s + ((pocketOutline[i][0] - s) * k) / layers, dz + ((pocketOutline[i][1] - dz) * k) / layers]
          )), lid);
          const outer = ringPts.map((p) => acc.vec(p, outerSurf.normal(Math.atan2(p.y, p.x), p.z).negate()));
          if (k > 0) stripBetween(acc, outer, inner);
          inner = outer;
        }
        wall(pocketOutline, lid, f.depth);
        floorPts = sunk(pocketOutline, f.depth);
      } else {
        wall(outline, 0, f.depth);
      }
      const floorRing = floorPts.map((p) => acc.vec(p, outerSurf.normal(Math.atan2(p.y, p.x), p.z)));
      if (f.through) {
        const edge = sunk(slit, f.depth);
        const bottom = slit.map(([s, dz]) => {
          const t = thetaOf(s);
          return new THREE.Vector3(D.boreRadius * Math.cos(t), D.boreRadius * Math.sin(t), zc + dz);
        });
        const slitN = wallNormals(slit);
        stripBetween(acc, floorRing, edge.map((p) => acc.vec(p, outerSurf.normal(Math.atan2(p.y, p.x), p.z))));
        stripBetween(acc, edge.map((p, i) => acc.vec(p, slitN[i])), bottom.map((p, i) => acc.vec(p, slitN[i])));
        fillAround(boreSurf, tc, zc, bottom.map((p) => ({ ...surfaceVertex(boreSurf, p), z: p.z })));
        continue;
      }
      const centerR = rc - f.depth;
      const center = acc.vec(
        new THREE.Vector3(centerR * Math.cos(tc), centerR * Math.sin(tc), zc), outerSurf.normal(tc, zc),
      );
      fanFrom(acc, center, floorRing);
    }
  }

  for (let i = 0; i < n; i++) {
    const A = ringOut[i];
    const B = ringIn[(i + 1) % n];
    for (let s = 0; s < N; s++) {
      if (removed.has(i * N + s)) continue;
      const t = (s + 1) % N;
      acc.tri(A[s], A[t], B[s]);
      acc.tri(A[t], B[t], B[s]);
    }
  }
  return acc.geometry();
}

// ───────────────────────────── 베젤·사파이어 ─────────────────────────────

/**
 * 앞 베젤(뒤 베젤은 같은 지오메트리를 X축으로 180° 돌려 쓴다). 바깥 윗면은 밴드 이음면의 기울기를 그대로 이어
 * 올라가 립 안쪽으로 말려 내려가는 베지에 한 줄이고, 안쪽에 사파이어 플랜지를 무는 홈, 아래에 밴드 스냅 홈에
 * 들어가는 스커트가 있다. 치수는 케이스 좌표(z ≈ 17.35 ~ 21.9) 그대로다.
 */
export function createBezelGeometry(segments: number): THREE.BufferGeometry {
  const D = CASE_DIMENSIONS;
  const p0: ProfilePoint = [bandOuterRadius(D.jointZ), D.jointZ];
  // 이음면에서 밴드 바깥면의 접선(dr/dz = −z/√(R² − z²))을 그대로 잇는다.
  const slope = -D.jointZ / Math.sqrt(D.pebbleRadius ** 2 - D.jointZ ** 2);
  const tl = Math.hypot(slope, 1);
  const p1: ProfilePoint = [p0[0] + (2.2 * slope) / tl, p0[1] + 2.2 / tl];
  const lip: ProfilePoint = [39.95, 21.3];
  const top = bezier(p0, p1, [40.6, 22.3], lip, detailSteps(20, 12));
  const profile: ProfilePoint[] = [
    p0, ...top,
    [39.95, 20.8], [41.0, 20.8], [41.0, 20.0], [D.dialOpeningRadius, 20.0], [D.dialOpeningRadius, D.jointZ],
    [43.75, D.jointZ], [43.75, 17.35], [45.05, 17.35], [45.05, D.jointZ],
  ];
  return revolveSolid(profile, { segments });
}

/**
 * 박스·돔 사파이어(앞, 뒤는 X축 180° 회전). 두께 1.0이 일정한 껍질이다 — 바깥 돔(구 반지름 280)과 어깨 필렛
 * (1.6), 세로 벽, 베젤 홈에 앉는 플랜지, 같은 중심의 안쪽 필렛(0.6)·안쪽 돔(279). 곡률은 가정이다.
 */
export function createCrystalGeometry(segments: number): THREE.BufferGeometry {
  const D = CASE_DIMENSIONS;
  const domeR = 280;
  const fillet = 1.6;
  const thick = 1.0;
  const wallR = 39.85;
  const zc = D.crystalApexZ - domeR;
  const ax = wallR - fillet;
  const az = zc + Math.sqrt((domeR - fillet) ** 2 - ax * ax);
  const tangent = Math.atan2(az - zc, ax);
  const alphaT = Math.asin(ax / (domeR - fillet));
  const fSteps = detailSteps(8, 5);
  const dSteps = detailSteps(6, 4);
  const dome = (rad: number, from: number, to: number): ProfilePoint[] => {
    const out: ProfilePoint[] = [];
    for (let k = 1; k <= dSteps; k++) {
      const a = from + ((to - from) * k) / dSteps;
      out.push([rad * Math.sin(a), zc + rad * Math.cos(a)]);
    }
    return out;
  };
  const outerDome = dome(domeR, alphaT, 0);
  outerDome[outerDome.length - 1] = [0, D.crystalApexZ];
  const innerDome = dome(domeR - thick, 0, alphaT).slice(0, -1);
  const profile: ProfilePoint[] = [
    [wallR - thick, 20.02], [40.96, 20.02], [40.96, 20.78], [wallR, 20.78],
    ...arcPoints(ax, az, fillet, 0, tangent, fSteps, true),
    ...outerDome,
    [0, D.crystalApexZ - thick],
    ...innerDome,
    ...arcPoints(ax, az, fillet - thick, tangent, 0, fSteps, true),
  ];
  return revolveSolid(profile, { segments });
}

// ───────────────────────────── 펜던트·크라운·보우 ─────────────────────────────

/** 크라운 플루트 수와 깊이(mm). */
const CROWN_FLUTES = 30;
const CROWN_FLUTE_DEPTH = 0.35;

/** 모노푸셔의 대와, 그 대가 지나는 크라운·스템 속 구멍의 반지름(mm). */
export const PUSHER_ROD = { radius: 0.25, bore: 0.3 } as const;
/**
 * 모노푸셔의 대에 두른 칼라(크라운 로컬 y, mm). 쉴 때 크라운 바닥 밑면에 걸려 푸셔가 빠지지 않고, 스템 바깥 끝에 판 자리(bore, floor)를
 * 푸셔와 함께 오르내린다.
 */
export const PUSHER_COLLAR = { radius: 0.45, y: [4.1, 4.595], bore: 0.5, floor: 2.7 } as const;

/**
 * 와인딩 크라운(로컬 +Y 축, 원점 = 크라운 아래 면 중심). 아래는 크라운 튜브가 들어가는 보어(r 1.6),
 * 옆은 플루트 30개를 판 둘레, 위는 모노푸셔가 앉는 리세스(r 2.3)이고, 그 바닥을 푸셔의 대가 지나는 구멍이 뚫는다.
 */
export function createCrownGeometry(): THREE.BufferGeometry {
  const profile: ProfilePoint[] = [
    [PUSHER_ROD.bore, 4.6], [1.6, 4.6], [1.6, 0], [5.0, 0], [5.6, 0.35], [6.15, 0.9],
    [6.5, 1.6], [6.5, 2.6], [6.5, 3.6], [6.5, 4.6], [6.5, 5.6],
    [6.3, 6.3], [5.9, 6.8], [5.3, 7.1], [4.0, 7.3], [2.7, 7.35], [2.3, 7.2], [2.3, 5.6], [PUSHER_ROD.bore, 5.6],
  ];
  const weight = (i: number): number => (i >= 6 && i <= 10 ? 1 : i === 5 || i === 11 ? 0.35 : 0);
  return zToY(revolveSolid(profile, {
    segments: CROWN_FLUTES * detailSteps(6, 4),
    modulate: (i, a) => -CROWN_FLUTE_DEPTH * weight(i) * 0.5 * (1 - Math.cos(CROWN_FLUTES * a)),
  }));
}

/**
 * 크라운 중앙 동축 모노푸셔(크로노 시작·정지·귀령, 크라운과 같은 로컬 축). 크라운 리세스 바닥에서 1.25 뜬 머리와, 스템 속을 지나
 * 무브먼트 안의 레버까지 뻗는 둥근 끝(로컬 y = tip)의 대가 한 몸이다.
 */
export function createMonopusherGeometry(segments: number, tip: number): THREE.BufferGeometry {
  const { radius } = PUSHER_ROD;
  const { radius: collar, y } = PUSHER_COLLAR;
  const round = Array.from({ length: 6 }, (_, i): ProfilePoint => {
    const a = (i / 6) * (Math.PI / 2);
    return [radius * Math.sin(a), tip + radius * (1 - Math.cos(a))];
  });
  return zToY(revolveSolid([
    ...round, [radius, tip + radius], [radius, y[0]], [collar, y[0]], [collar, y[1]], [radius, y[1]],
    [radius, 6.85], [2.05, 6.85], [2.05, 7.75], [1.85, 8.1], [1.3, 8.3], [0, 8.38],
  ], { segments }));
}

/** 크라운 튜브(축 +Y, 케이스 좌표 y). 밴드 구멍과 펜던트 보어를 지나 크라운 보어 속까지 올라가고, 속 구멍이 스템(r 0.8)의 베어링이다. */
export function createCrownTubeGeometry(segments: number): THREE.BufferGeometry {
  return zToY(revolveSolid([[0.83, 41], [1.5, 41], [1.5, 58], [0.83, 58]], { segments }));
}

/**
 * 펜던트(축 +Y, 케이스 좌표 y). 밴드 12시 자리(바닥 y 46, r 5.7)에 앉는 밑동에서 밴드 곡면 위로 오목하게 좁아지는 목,
 * 구슬 칼라, 보어(r 1.55)와 양옆 보우 피벗 귀(X축 원통, y 53)를 겹친 닫힌 솔리드들이다. 귀에는 보우 핀 구멍(r 0.9)이 있다.
 */
export function createPendantGeometry(segments: number): THREE.BufferGeometry {
  const D = CASE_DIMENSIONS;
  const body = zToY(revolveSolid([
    [1.55, 46], [5.6, 46], [5.6, 48.8], [5.0, 49.3], [4.3, 49.9], [3.8, 50.5], [3.5, 51.2], [3.4, 52.0],
    [3.7, 52.2], [4.2, 52.6], [4.3, 53.0], [4.2, 53.4], [3.7, 53.8], [3.5, 54.4], [3.2, 55.0], [1.55, 55.0],
  ], { segments }));
  const ear = (): THREE.BufferGeometry => zToX(revolveSolid(
    [[0, 3.0], [1.3, 3.0], [1.3, 5.5], [0.9, 5.5], [0.9, 4.55], [0, 4.55]], { segments: Math.max(12, Math.round(segments / 2)) },
  ));
  return mergeSolids([
    body, ear().translate(0, D.bowPivotY, 0), ear().rotateY(Math.PI).translate(0, D.bowPivotY, 0),
  ]);
}

/**
 * 보우. 펜던트 귀의 피벗 (±7.6, 53)에서 시작해 맨 위 y 82.7까지 도는 원호 선(반지름 1.8, 양 끝 반구)과
 * 귀 속으로 들어가는 피벗 핀 2개(r 0.85)다. XY 평면(케이스 앞면과 나란하다)에 놓인다.
 */
export function createBowGeometry(pathSteps: number, ringSteps: number): THREE.BufferGeometry {
  const D = CASE_DIMENSIONS;
  const R = D.bowRadius;
  const w = D.bowWire;
  const a0 = Math.atan2(D.bowPivotY - D.bowCenterY, D.bowPivotX);
  const a1 = Math.PI - a0;
  const acc = new Accum();
  const capSteps = Math.max(3, Math.round(ringSteps / 4));
  const frame = (a: number): { c: THREE.Vector3; radial: THREE.Vector3; T: THREE.Vector3 } => ({
    c: new THREE.Vector3(R * Math.cos(a), D.bowCenterY + R * Math.sin(a), 0),
    radial: new THREE.Vector3(Math.cos(a), Math.sin(a), 0),
    T: new THREE.Vector3(-Math.sin(a), Math.cos(a), 0),
  });
  /** 경로각 a에서 접선 방향으로 shift만큼 민 반지름 rad 고리. 법선은 고리 방향과 접선을 tilt로 섞는다. */
  const ringAt = (a: number, beta: number, sign: number): number[] => {
    const { c, radial, T } = frame(a);
    const out: number[] = [];
    for (let j = 0; j < ringSteps; j++) {
      const psi = (j / ringSteps) * Math.PI * 2;
      const d = radial.clone().multiplyScalar(Math.cos(psi)).setZ(Math.sin(psi));
      const p = c.clone().addScaledVector(T, sign * w * Math.sin(beta)).addScaledVector(d, w * Math.cos(beta));
      const nrm = d.clone().multiplyScalar(Math.cos(beta)).addScaledVector(T, sign * Math.sin(beta));
      out.push(acc.vec(p, nrm));
    }
    return out;
  };
  const pole = (a: number, sign: number): number[] => {
    const { c, T } = frame(a);
    const p = acc.vec(c.clone().addScaledVector(T, sign * w), T.clone().multiplyScalar(sign));
    return new Array<number>(ringSteps).fill(p);
  };
  const seq: Array<{ ring: number[]; pole: boolean }> = [{ ring: pole(a0, -1), pole: true }];
  for (let k = capSteps - 1; k >= 1; k--) seq.push({ ring: ringAt(a0, (Math.PI / 2) * (k / capSteps), -1), pole: false });
  for (let k = 0; k <= pathSteps; k++) seq.push({ ring: ringAt(a0 + ((a1 - a0) * k) / pathSteps, 0, 1), pole: false });
  for (let k = 1; k < capSteps; k++) seq.push({ ring: ringAt(a1, (Math.PI / 2) * (k / capSteps), 1), pole: false });
  seq.push({ ring: pole(a1, 1), pole: true });
  for (let k = 0; k + 1 < seq.length; k++) {
    const A = seq[k];
    const B = seq[k + 1];
    for (let j = 0; j < ringSteps; j++) {
      const jn = (j + 1) % ringSteps;
      if (!A.pole) acc.tri(A.ring[j], B.ring[j], A.ring[jn]);
      if (!B.pole) acc.tri(A.ring[jn], B.ring[j], B.ring[jn]);
    }
  }
  const pin = (x0: number, x1: number): THREE.BufferGeometry =>
    zToX(revolveSolid([[0, x0], [0.85, x0], [0.85, x1], [0, x1]], { segments: Math.max(10, ringSteps) }))
      .translate(0, D.bowPivotY, 0);
  return mergeSolids([acc.geometry(), pin(4.6, 8.1), pin(-8.1, -4.6)]);
}

// ───────────────────────────── 밴드 조작부 ─────────────────────────────

/**
 * 라트라팡트 푸셔(로컬 +X = 그 자리 반지름 방향, 케이스 좌표 거리). 카운터보어(r 2.5, 깊이 2.2) 안에서 1.2 들어가는
 * 둥근 머리(r 2.2)와 관통 구멍(r 1.3)을 지나 무브먼트 가장자리까지 뻗는 축(r 1.2, 안쪽 끝 inner)이다.
 */
export function createPusherGeometry(segments: number, inner: number): THREE.BufferGeometry {
  return zToX(revolveSolid([
    [0, inner], [1.2, inner], [1.2, 48.15], [2.2, 48.15], [2.2, 49.9], [2.05, 50.35], [1.6, 50.62], [0.8, 50.74], [0, 50.78],
  ], { segments }));
}

/**
 * 숨은 알람 와인딩 크라운(로컬 +X). 카운터보어(r 3.4, 깊이 3.0) 바닥 위에 앉아 윗면이 밴드 곡면보다 살짝 낮고
 * (닫힘), 구멍(r 1.0)을 지나는 스템(r 0.9)이 달렸다. 둘레에 플루트 20개.
 */
export function createAlarmCrownGeometry(): THREE.BufferGeometry {
  const flutes = 20;
  const profile: ProfilePoint[] = [
    [0, 32.8], [0.8, 32.8], [0.8, 40.5], [0.9, 40.5], [0.9, 46.15], [2.9, 46.15], [3.1, 46.4], [3.1, 47.35], [3.1, 48.3], [2.95, 48.65], [2.4, 48.8], [0, 48.85],
  ];
  return zToX(revolveSolid(profile, {
    segments: flutes * detailSteps(5, 3),
    modulate: (i, a) => (i >= 6 && i <= 8 ? -0.2 * 0.5 * (1 - Math.cos(flutes * a)) : 0),
  }));
}

/**
 * 반지름 rIn~rOut, 둘레각 ±halfAngle, z0~z1의 휜 블록(닫힌 솔리드). 로컬 +X를 가운데로 둔다.
 * outerUV를 주면 바깥 원통면의 UV를 (a, b) ∈ [0, 1]²(a = 둘레 방향, b = z 방향)로 정하는 데 쓴다.
 */
export function createCurvedBlockGeometry(
  rIn: number, rOut: number, halfAngle: number, z0: number, z1: number, steps: number,
  outerUV?: (a: number, b: number) => [number, number],
): THREE.BufferGeometry {
  const acc = new Accum();
  const uvs: Array<[number, number]> = [];
  const blank = ENGRAVING_ATLAS.blank;
  const vtx = (r: number, a: number, z: number, n: THREE.Vector3, uv?: [number, number]): number => {
    uvs.push(uv ?? blank);
    return acc.v(r * Math.cos(a), r * Math.sin(a), z, n.x, n.y, n.z);
  };
  const angle = (k: number): number => -halfAngle + (2 * halfAngle * k) / steps;
  const radial = (a: number, sign: number): THREE.Vector3 => new THREE.Vector3(sign * Math.cos(a), sign * Math.sin(a), 0);
  // 바깥·안쪽 원통면
  for (const [r, sign] of [[rOut, 1], [rIn, -1]] as const) {
    const lower: number[] = [];
    const upper: number[] = [];
    for (let k = 0; k <= steps; k++) {
      const a = angle(k);
      const t = k / steps;
      lower.push(vtx(r, a, z0, radial(a, sign), sign > 0 && outerUV ? outerUV(t, 0) : undefined));
      upper.push(vtx(r, a, z1, radial(a, sign), sign > 0 && outerUV ? outerUV(t, 1) : undefined));
    }
    stripBetween(acc, upper, lower, false);
  }
  // 위·아래 면
  for (const [z, nz] of [[z1, 1], [z0, -1]] as const) {
    const n = new THREE.Vector3(0, 0, nz);
    const outer: number[] = [];
    const inner: number[] = [];
    for (let k = 0; k <= steps; k++) {
      outer.push(vtx(rOut, angle(k), z, n));
      inner.push(vtx(rIn, angle(k), z, n));
    }
    stripBetween(acc, outer, inner, false);
  }
  // 양 끝 면
  for (const [a, sign] of [[halfAngle, 1], [-halfAngle, -1]] as const) {
    const n = new THREE.Vector3(-Math.sin(a) * sign, Math.cos(a) * sign, 0);
    const lower = [vtx(rIn, a, z0, n), vtx(rOut, a, z0, n)];
    const upper = [vtx(rIn, a, z1, n), vtx(rOut, a, z1, n)];
    stripBetween(acc, upper, lower, false);
  }
  const geo = acc.geometry();
  if (outerUV) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs.flat()), 2));
  return geo;
}

/**
 * 셀렉터·슬라이드 손잡이. 홈 바닥 바로 위에서 밴드 곡면 위로 솟는 휜 블록과 그 위 미끄럼 방지 등(ridges개)을
 * 겹친 닫힌 솔리드들이다. halfLength·halfHeight는 블록의 둘레 방향 반길이(mm)·z 방향 반높이다.
 */
export function createSlideKnobGeometry(
  floorRadius: number, topRadius: number, halfLength: number, halfHeight: number, ridges: number,
): THREE.BufferGeometry {
  const steps = Math.max(4, detailSteps(8));
  const parts = [createCurvedBlockGeometry(floorRadius, topRadius, halfLength / topRadius, -halfHeight, halfHeight, steps)];
  const pitch = ridges > 1 ? (2 * halfLength * 0.6) / (ridges - 1) : 0;
  for (let i = 0; i < ridges; i++) {
    const s = -((ridges - 1) * pitch) / 2 + i * pitch;
    const g = createCurvedBlockGeometry(topRadius - 0.15, topRadius + 0.25, 0.12 / topRadius, -halfHeight, halfHeight, 2);
    parts.push(g.rotateZ(s / topRadius));
  }
  return mergeSolids(parts);
}

// ───────────────────────────── 각인 ─────────────────────────────

/** 각인 아틀라스 한 칸: 캔버스 픽셀 사각형과 그 안에 찍을 글자(a = 왼쪽 0 → 오른쪽 1). */
export interface EngravingRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 글자와 가로 위치(0~1). */
  glyphs: ReadonlyArray<{ text: string; a: number }>;
}

/**
 * 각인 아틀라스 배치(가정: 내용·자리는 실물에서 확인하지 못했다). 밴드 라벨·크라운 위치 표시판·홀마크를 한 캔버스에
 * 담고, 지오메트리 UV와 브라우저 캔버스 그리기(scene/engravingTexture.ts)가 같은 표를 쓴다.
 */
export const ENGRAVING_ATLAS = {
  width: 1024,
  height: 512,
  regions: {
    /** 소네리 셀렉터 위 S·N·C(셀렉터 단 −2·0·+2mm, 라벨 폭 6mm). */
    sonnerie: { x: 0, y: 0, w: 480, h: 112, glyphs: [{ text: 'S', a: 1 / 6 }, { text: 'N', a: 0.5 }, { text: 'C', a: 5 / 6 }] },
    /** 그랑/쁘띠 셀렉터 위 P·G(단 −1·+1mm, 라벨 폭 4mm). */
    strikeMode: { x: 0, y: 128, w: 320, h: 112, glyphs: [{ text: 'P', a: 0.25 }, { text: 'G', a: 0.75 }] },
    /** 알람음 셀렉터 위 N·C. */
    alarmSound: { x: 336, y: 128, w: 320, h: 112, glyphs: [{ text: 'N', a: 0.25 }, { text: 'C', a: 0.75 }] },
    /** 크라운 위치 표시판 R·C·M(간격 3mm, 판 길이 9.2mm). */
    crownPosition: {
      x: 0, y: 256, w: 736, h: 176,
      glyphs: [{ text: 'R', a: 1.6 / 9.2 }, { text: 'C', a: 0.5 }, { text: 'M', a: 7.6 / 9.2 }],
    },
    /** 뒤 베젤 안쪽 홀마크(폭 15mm). */
    hallmark: { x: 0, y: 440, w: 960, h: 70, glyphs: [{ text: '750  ·  18K', a: 0.5 }] },
  } satisfies Record<string, EngravingRegion>,
  /** 아무 글자도 없는 흰 칸의 UV(각인 재질을 쓰는 부품의 나머지 면). */
  blank: [0.99, 0.01] as [number, number],
};

/** 아틀라스 칸 안의 (a, b) → UV. a는 글자 진행 방향(0 → 1), b는 글자 위쪽 방향(0 → 1). */
export function atlasUV(region: EngravingRegion, a: number, b: number): [number, number] {
  const { width: W, height: H } = ENGRAVING_ATLAS;
  return [(region.x + a * region.w) / W, 1 - (region.y + (1 - b) * region.h) / H];
}

/**
 * 밴드 바깥면 위 0.05mm에 뜬 각인 패치(아틀라스 칸 하나). θc에서 둘레 ±halfLength, z0~z1이고,
 * 글자는 둘레 증가 방향(밖에서 보면 오른쪽)으로 읽히고 위쪽이 +Z(앞면 쪽)다.
 */
export function createBandEngravingPatch(
  thetaC: number, halfLength: number, z0: number, z1: number, region: EngravingRegion,
): THREE.BufferGeometry {
  const rc = bandOuterRadius((z0 + z1) / 2);
  const ns = Math.max(4, detailSteps(Math.ceil(halfLength * 4)));
  const nz = 3;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    const z = z0 + ((z1 - z0) * j) / nz;
    const r = bandOuterRadius(z) + 0.05;
    const [nr, nzz] = bandOuterNormal(z);
    for (let i = 0; i <= ns; i++) {
      const s = -halfLength + (2 * halfLength * i) / ns;
      const t = thetaC + s / rc;
      pos.push(r * Math.cos(t), r * Math.sin(t), z);
      nor.push(nr * Math.cos(t), nr * Math.sin(t), nzz);
      uv.push(...atlasUV(region, i / ns, j / nz));
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < ns; i++) {
      const a = j * (ns + 1) + i;
      const b = a + 1;
      const c = a + ns + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 베젤 보어(r 39.9) 안쪽 0.05mm에 뜬 홀마크 패치(베젤 로컬 좌표). 뒤 베젤은 X축 180°로 돌아 있으므로,
 * 로컬 θ = 90°에 두면 케이스 6시 쪽이 되고, 뒤에서 들여다볼 때 로컬 둘레 증가 방향으로 읽히고 위쪽이 −Z(로컬)다.
 */
export function createBezelHallmarkPatch(thetaC: number, halfLength: number, z0: number, z1: number, region: EngravingRegion): THREE.BufferGeometry {
  const r = CASE_DIMENSIONS.dialOpeningRadius - 0.05;
  const ns = Math.max(6, detailSteps(Math.ceil(halfLength * 3)));
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (const z of [z0, z1]) {
    for (let i = 0; i <= ns; i++) {
      const s = -halfLength + (2 * halfLength * i) / ns;
      const t = thetaC + s / r;
      pos.push(r * Math.cos(t), r * Math.sin(t), z);
      nor.push(-Math.cos(t), -Math.sin(t), 0);
      uv.push(...atlasUV(region, i / ns, z === z0 ? 1 : 0));
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < ns; i++) {
    const a = i;
    const b = i + 1;
    const c = i + ns + 1;
    const d = c + 1;
    // 법선이 축을 향하므로 (s, z) 평면에서 시계 방향으로 감는다.
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}
