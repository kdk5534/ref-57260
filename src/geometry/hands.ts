// 시계 바늘 제너레이터 — 원점이 피벗이고 +Y를 가리키는, 능선 단면 블레이드와 캐넌 허브가 한 메시인 솔리드 바늘
import * as THREE from 'three';
import { SolidBuilder, pushRevolved, detailSteps, ringSteps } from './flatPart';

/**
 * leaf = 리프(feuille), baton = 바통, needle = 가는 바늘, arrow = 화살촉, retrograde = 평형추 원판이 달린 가는 바늘,
 * sector = 부채꼴 표시용 짧은 화살, sun = 태양 원판 평형추가 달린 연간 바늘.
 */
export type HandStyle = 'leaf' | 'baton' | 'needle' | 'arrow' | 'retrograde' | 'sector' | 'sun';

export interface HandParams {
  style: HandStyle;
  /** 피벗에서 끝까지 길이, mm */
  length: number;
  /** 블레이드 최대 폭, mm (기본 length의 8%, 최소 0.3) */
  width?: number;
  /** 블레이드 능선 두께(밑면 → 능선), mm (기본 0.1). 가장자리는 이것의 45%다. */
  thickness?: number;
  /** 반대쪽 꼬리(평형추) 길이 (기본 스타일별) */
  tailLength?: number;
  /** 허브 보스 반지름 (기본 max(0.35, 폭 × 0.55)) */
  hubRadius?: number;
  /** 바늘을 끼우는 관에 맞춘 보어 반지름 (기본 허브의 42%) */
  boreRadius?: number;
  /** 블레이드 위로 솟는 허브 높이 (기본 0.03) */
  hubHeight?: number;
  /** 블레이드 밑으로 내려가는 캐넌 파이프 길이 (기본 0.3) */
  pipeDepth?: number;
  /** 맨 위 바늘이면 둥근 캡을 씌우고, 아니면 위 바늘 축이 지나는 보어를 뚫는다 (기본 true) */
  cap?: boolean;
  /** 캡 돔 높이 (기본 0.1) */
  capHeight?: number;
}

/** 가장자리 두께 / 능선 두께. */
const EDGE_RATIO = 0.45;
/** 능선 기울기(높이 / 반폭) — 두 면이 능선에서 만나는 다이아몬드 컷 단면. */
const RIDGE_SLOPE = 0.25;

/** 관에 끼우는 바늘의 캐넌 파이프 벽 두께(mm). */
const PIPE_WALL = 0.08;

/** 평형추 원판 반지름(역행·태양 바늘). */
export function counterweightRadius(style: HandStyle, width: number): number {
  return style === 'sun' ? 1.5 : Math.max(0.9, width * 2.2);
}

function hasCounterweight(style: HandStyle): boolean {
  return style === 'retrograde' || style === 'sun';
}

interface Resolved {
  style: HandStyle;
  L: number; hw: number; t: number; tail: number;
  hub: number; bore: number; pipe: number; hh: number; pd: number; cap: boolean; capH: number;
  eyeR: number; cw: number;
}

function resolve(p: HandParams): Resolved {
  const L = p.length;
  const width = p.width ?? Math.max(0.3, L * 0.08);
  const hub = p.hubRadius ?? Math.max(0.35, width * 0.55);
  const eyeR = hub + 0.12;
  const cw = counterweightRadius(p.style, width);
  const tailDefault = hasCounterweight(p.style) ? L * 0.22 : L * 0.16;
  // 꼬리 끝이 피벗 눈(eye)과 겹치지 않을 만큼은 늘인다.
  const minTail = hasCounterweight(p.style) ? cw + eyeR + 0.3 : eyeR + 0.25;
  return {
    style: p.style, L, hw: width / 2, t: p.thickness ?? 0.1,
    tail: Math.max(p.tailLength ?? tailDefault, minTail),
    hub, bore: p.boreRadius ?? hub * 0.42, pipe: p.boreRadius === undefined ? hub * 0.72 : p.boreRadius + PIPE_WALL,
    hh: p.hubHeight ?? 0.03, pd: p.pipeDepth ?? 0.3, cap: p.cap ?? true, capH: p.capHeight ?? 0.1,
    eyeR, cw,
  };
}

/** 피벗에서 가장 먼 블레이드 점까지의 거리(바늘이 쓸고 지나가는 원의 반지름). */
export function handReach(p: HandParams): number {
  const r = resolve(p);
  return Math.max(r.L, hasCounterweight(r.style) ? r.tail + r.cw : r.tail);
}

/**
 * 블레이드 윤곽의 오른쪽 사슬(x ≥ 0): 꼬리 끝(축 위) → 꼬리 → 피벗 눈 원호 → 블레이드 → 끝(축 위).
 * y가 단조 증가해 왼쪽 거울상과 합치면 단순 다각형이 된다.
 */
function rightChain(r: Resolved): THREE.Vector2[] {
  const V = (x: number, y: number): THREE.Vector2 => new THREE.Vector2(x, y);
  const pts: THREE.Vector2[] = [];
  const { L, hw, tail, eyeR, cw } = r;
  const shaft = Math.min(Math.max(hw * 0.45, 0.1), eyeR * 0.6);

  let wt: number;
  if (hasCounterweight(r.style)) {
    wt = Math.min(shaft, cw * 0.6);
    const aJ = Math.acos(wt / cw);
    const steps = detailSteps(12, 6);
    for (let k = 0; k <= steps; k++) {
      const a = -Math.PI / 2 + ((aJ + Math.PI / 2) * k) / steps;
      pts.push(V(k === 0 ? 0 : cw * Math.cos(a), -tail + cw * Math.sin(a)));
    }
  } else {
    wt = Math.min(shaft * 1.1, eyeR * 0.7);
    pts.push(V(0, -tail), V(wt * 0.6, -tail + wt * 0.5));
  }

  // 블레이드가 눈에서 뻗는 반폭.
  const wb = Math.min(r.style === 'leaf' ? hw * 0.42 : hw * 0.7, eyeR * 0.75);
  const aT = Math.atan2(-Math.sqrt(eyeR * eyeR - wt * wt), wt);
  const aB = Math.atan2(Math.sqrt(eyeR * eyeR - wb * wb), wb);
  const eyeSteps = detailSteps(10, 5);
  for (let k = 0; k <= eyeSteps; k++) {
    const a = aT + ((aB - aT) * k) / eyeSteps;
    pts.push(V(eyeR * Math.cos(a), eyeR * Math.sin(a)));
  }

  const yB = Math.sqrt(eyeR * eyeR - wb * wb);
  const yAt = (t: number): number => yB + t * (L - yB);
  const n = detailSteps(14, 6);
  const head = (at: number, headHalf: number, shaftHalf: number): void => {
    for (let k = 1; k <= n; k++) {
      const t = (k / n) * at;
      pts.push(V(wb + (shaftHalf - wb) * Math.min(1, t / 0.15), yAt(t)));
    }
    pts.push(V(headHalf, yAt(at)));
  };
  switch (r.style) {
    case 'leaf': {
      const tp = 0.55;
      for (let k = 1; k < n; k++) {
        const t = k / n;
        const f = t <= tp
          ? wb + (hw - wb) * Math.sin((Math.PI / 2) * (t / tp))
          : hw * Math.cos((Math.PI / 2) * ((t - tp) / (1 - tp)));
        pts.push(V(f, yAt(t)));
      }
      break;
    }
    case 'baton': {
      const bw = hw * 0.7;
      for (let k = 1; k < n; k++) {
        const t = (k / n) * 0.92;
        pts.push(V(wb + (bw - wb) * Math.min(1, t / 0.1), yAt(t)));
      }
      pts.push(V(bw, yAt(0.92)));
      break;
    }
    case 'arrow':
      head(0.8, hw * 1.25, Math.max(hw * 0.4, 0.08));
      break;
    case 'sector':
      head(0.62, hw * 1.2, Math.max(hw * 0.4, 0.08));
      break;
    default: {
      // needle · retrograde · sun: 눈에서 끝으로 곧게 가늘어진다.
      for (let k = 1; k < n; k++) {
        const t = k / n;
        pts.push(V(wb + (hw * 0.18 - wb) * t, yAt(t)));
      }
    }
  }
  pts.push(V(0, L));
  // 곧은 구간의 가운데 점은 뺀다 — 한 직선 위 세 점은 밑면 삼각분할에 넓이 0인 삼각형을 만든다.
  return pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true;
    const a = pts[i - 1];
    const c = pts[i + 1];
    const cross = (p.x - a.x) * (c.y - a.y) - (p.y - a.y) * (c.x - a.x);
    return Math.abs(cross) > 1e-6 * a.distanceToSquared(c);
  });
}

/** 사슬이 높이 ys마다 점을 갖게 끼워 넣는다(그 높이의 선분을 나눈다). */
function withHeights(chain: readonly THREE.Vector2[], ys: readonly number[]): THREE.Vector2[] {
  const out = [...chain];
  for (const y of ys) {
    const i = out.findIndex((p) => p.y >= y);
    const [a, c] = [out[i - 1], out[i]];
    if (c.y - y < 1e-6) c.y = y;
    else out.splice(i, 0, new THREE.Vector2(a.x + ((c.x - a.x) * (y - a.y)) / (c.y - a.y), y));
  }
  return out;
}

/**
 * 바늘 지오메트리. 블레이드 밑면이 z = 0, 능선이 z = thickness, 허브(보스)는 그 위 hubHeight까지, 캐넌 파이프는
 * z = −pipeDepth까지 내려간다. 블레이드(가장자리 → 능선 두 면의 다이아몬드 컷 단면)와 허브(회전체)는 각각 닫힌
 * 솔리드이고 허브가 블레이드 눈의 구멍 둘레를 겹쳐 덮는다 — 한 메시 = 바늘 한 개다.
 */
export function createHandGeometry(params: HandParams): THREE.BufferGeometry {
  const r = resolve(params);
  const b = new SolidBuilder();
  // 블레이드 눈의 구멍: 관이 지나는 보어보다 크고 허브보다 작아 허브 속에 숨는다.
  const hole = (r.bore + 2 * r.hub) / 3;
  const chain = withHeights(rightChain(r), [-hole, hole]);
  const m = chain.length - 1;
  const tEdge = r.t * EDGE_RATIO;
  const spineZ = chain.map((p) => Math.min(r.t, tEdge + RIDGE_SLOPE * p.x));

  // 꼭짓점 둘이 겹친 삼각형(윤곽 끝점에서 띠가 한 점으로 모이는 자리)만 뺀다.
  const face = (a: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, fallback = new THREE.Vector3(0, 0, 1)): void => {
    if (a.distanceToSquared(c) < 1e-14 || c.distanceToSquared(d) < 1e-14 || d.distanceToSquared(a) < 1e-14) return;
    const n = c.clone().sub(a).cross(d.clone().sub(a));
    if (n.lengthSq() < 1e-16) n.copy(fallback);
    n.normalize();
    const ia = b.vertex(a.x, a.y, a.z, n.x, n.y, n.z);
    const ic = b.vertex(c.x, c.y, c.z, n.x, n.y, n.z);
    const id = b.vertex(d.x, d.y, d.z, n.x, n.y, n.z);
    b.triangle(ia, ic, id);
  };
  const P = (i: number, side: 1 | -1): THREE.Vector3 => new THREE.Vector3(side * chain[i].x, chain[i].y, tEdge);
  // 띠의 안쪽 끝: 능선 위의 점이고, 구멍 높이에서는 구멍 가장자리까지 물러난다.
  const innerX = chain.map((p) => Math.sqrt(Math.max(0, hole * hole - p.y * p.y)));
  const S = (i: number, side: 1 | -1): THREE.Vector3 => (
    new THREE.Vector3(side * innerX[i], chain[i].y, innerX[i] === 0 ? spineZ[i] : spineZ[i] + ((tEdge - spineZ[i]) * innerX[i]) / chain[i].x)
  );

  // 윗면: 오른쪽·왼쪽 띠가 능선(S)에서 만난다. 양 끝점은 축 위라 띠가 한 점으로 모인다.
  const floor = (p: THREE.Vector3): THREE.Vector3 => new THREE.Vector3(p.x, p.y, 0);
  for (let i = 0; i < m; i++) {
    const [r0, r1, l0, l1] = [S(i, 1), S(i + 1, 1), S(i, -1), S(i + 1, -1)];
    face(P(i, 1), P(i + 1, 1), r1);
    face(P(i, 1), r1, r0);
    face(P(i, -1), l1, P(i + 1, -1));
    face(P(i, -1), l0, l1);
    if (innerX[i] === 0 && innerX[i + 1] === 0) continue;
    // 구멍 벽
    face(r0, r1, floor(r1));
    face(r0, floor(r1), floor(r0));
    face(l1, l0, floor(l0));
    face(l1, floor(l0), floor(l1));
  }

  // 윤곽(반시계): 오른쪽 사슬을 올라갔다가 왼쪽 거울상으로 내려온다.
  const outline: THREE.Vector2[] = [...chain];
  for (let i = m - 1; i >= 1; i--) outline.push(new THREE.Vector2(-chain[i].x, chain[i].y));
  const no = outline.length;
  for (let j = 0; j < no; j++) {
    const a = outline[j];
    const c = outline[(j + 1) % no];
    face(new THREE.Vector3(a.x, a.y, tEdge), new THREE.Vector3(a.x, a.y, 0), new THREE.Vector3(c.x, c.y, 0));
    face(new THREE.Vector3(a.x, a.y, tEdge), new THREE.Vector3(c.x, c.y, 0), new THREE.Vector3(c.x, c.y, tEdge));
  }
  // 밑면.
  const rim = chain.map((p, i) => new THREE.Vector2(innerX[i], p.y)).filter((p) => Math.abs(p.y) <= hole);
  rim.push(...rim.slice(1, -1).reverse().map((p) => new THREE.Vector2(-p.x, p.y)));
  const points = [...outline, ...rim];
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outline, [rim])) {
    const A = points[i];
    const B = points[j];
    const C = points[k];
    const ccw = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0;
    const [p0, p1, p2] = ccw ? [A, C, B] : [A, B, C];
    face(new THREE.Vector3(p0.x, p0.y, 0), new THREE.Vector3(p1.x, p1.y, 0), new THREE.Vector3(p2.x, p2.y, 0), new THREE.Vector3(0, 0, -1));
  }

  // 허브: 캐넌 파이프 + 보스 + (캡 또는 보어).
  const rs = r.hub;
  const rp = r.pipe;
  const rb = r.bore;
  const top = r.t + r.hh;
  const pd = Math.max(r.pd, 0.02);
  const segments = ringSteps(rs);
  if (r.cap) {
    const zBlind = r.t * 0.5;
    const domeSteps = detailSteps(6, 3);
    const profile: Array<[number, number]> = [
      [0, zBlind], [rb, zBlind], [rb, -pd], [rp, -pd], [rp, 0], [rs, 0], [rs, top],
    ];
    for (let k = 1; k <= domeSteps; k++) {
      const a = (k / domeSteps) * (Math.PI / 2);
      profile.push([k === domeSteps ? 0 : rs * Math.cos(a), top + r.capH * Math.sin(a)]);
    }
    pushRevolved(b, profile, segments);
  } else {
    const ch = Math.min(0.03, r.hh * 0.8, (rs - rb) * 0.3);
    pushRevolved(b, [
      [rb, -pd], [rp, -pd], [rp, 0], [rs, 0], [rs, top - ch], [rs - ch, top], [rb, top], [rb, -pd],
    ], segments);
  }
  const geo = b.build();
  geo.userData.handTop = top + (r.cap ? r.capH : 0);
  geo.userData.pipeDepth = pd;
  return geo;
}

/**
 * 바늘 메시 생성. 피벗 원점, +Y가 지시 방향, +Z가 다이얼에서 떠 있는 방향.
 * 회전은 mesh.rotation.z = -각도(라디안, 12시 기준 시계 방향)로 제어한다.
 */
export function createHand(params: HandParams, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(createHandGeometry(params), material);
}

/**
 * 값(value)∈[min,max]를 다이얼 각도로 변환하는 헬퍼.
 * startDeg/endDeg는 12시=0°, 시계 방향 양수인 다이얼 각도.
 * 반환값을 mesh.rotation.z = -THREE.MathUtils.degToRad(각도)로 사용한다.
 */
export function valueToAngleDeg(value: number, min: number, max: number, startDeg: number, endDeg: number): number {
  const t = (value - min) / (max - min);
  return startDeg + (endDeg - startDeg) * THREE.MathUtils.clamp(t, 0, 1);
}
