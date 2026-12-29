// 겹쳐 그린 다각형 조각들을 하나의 판 윤곽으로 합치는 도구(여러 팔이 갈라지는 레버를 한 장의 판으로 깎는다)
import * as THREE from 'three';
import { loopDistance, polar, direction, distance, type Loop, type Pt } from '../movement/modules/planarContact';
import { detailSteps } from './flatPart';

/** 양 끝이 둥근 막대(반시계). */
export function capsuleLoop(a: Pt, b: Pt, width: number): Pt[] {
  const dir = direction(a, b);
  const n = detailSteps(8, 4);
  const cap = (c: Pt, from: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => polar(width / 2, from + (Math.PI * i) / n, c));
  return [...cap(b, dir - Math.PI / 2), ...cap(a, dir + Math.PI / 2)];
}

/** 꺾인 팔: 이웃한 점마다 막대 하나씩. */
export const pathLoops = (points: readonly Pt[], width: number): Pt[][] => (
  points.slice(1).map((p, i) => capsuleLoop(points[i], p, width)));

export function discLoop(center: Pt, radius: number): Pt[] {
  const n = detailSteps(28, 12);
  // 이웃 막대의 끝 반원과 점이 겹치지 않게 반 칸 비튼다.
  return Array.from({ length: n }, (_, i) => polar(radius, ((i + 0.37) / n) * Math.PI * 2, center));
}

/**
 * 점 root에서 온 폭 width의 팔 끝에 달린 갈래. 갈래는 축 axis에서 방향 a로 열려, 골의 바닥이 거리 floor에 있고 폭 prong의 살 둘이
 * tip까지 나란히 뻗는다. 살 사이의 반폭은 half다. 둥근 끝이 이웃 조각의 변에 똑같이 겹치면 합집합의 윤곽이 끊기므로, 가로대는 살보다
 * 넓고 팔은 가로대 속에서 끝난다.
 */
export function forkLoops(
  axis: Pt, a: number, root: Pt, { width, floor, tip, half, prong }: Readonly<Record<'width' | 'floor' | 'tip' | 'half' | 'prong', number>>,
): Pt[][] {
  const bar = prong * 1.2;
  const at = (r: number, side: number): Pt => polar(side * (half + prong / 2), a + Math.PI / 2, polar(r, a, axis));
  return [
    capsuleLoop(root, at(floor - width / 2 - bar / 4, 0), width), capsuleLoop(at(floor - bar / 2, -1), at(floor - bar / 2, 1), bar),
    ...[-1, 1].map((s) => capsuleLoop(at(floor - bar / 2, s), at(tip, s), prong)),
  ];
}

/** 다각형 하나를 판의 Shape로 바꾼다. */
export const loopShape = (loop: Loop): THREE.Shape => new THREE.Shape(loop.map(([x, y]) => new THREE.Vector2(x, y)));

/** 두 선분이 만나는 자리의 매개변수(각 0~1). 만나지 않으면 null. */
function crossing(a: Pt, b: Pt, c: Pt, d: Pt): [number, number] | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [t, u] : null;
}

const area = (loop: Loop): number => loop.reduce((s, p, i) => {
  const q = loop[(i + 1) % loop.length];
  return s + (p[0] * q[1] - q[0] * p[1]) / 2;
}, 0);

/**
 * 반시계 다각형들의 합집합을 판의 Shape로 만든다. 다각형마다 다른 다각형 밖에 있는 변만 남겨 이어 붙인다. 가장 큰 고리가 바깥
 * 윤곽이고 나머지는 팔 사이에 남은 창이다.
 */
export function unionShape(loops: readonly Loop[]): THREE.Shape {
  const cuts = loops.map((loop) => loop.map(() => [] as { t: number; p: Pt }[]));
  for (let i = 0; i < loops.length; i += 1) {
    for (let j = i + 1; j < loops.length; j += 1) {
      loops[i].forEach((a, k) => {
        const b = loops[i][(k + 1) % loops[i].length];
        loops[j].forEach((c, m) => {
          const hit = crossing(a, b, c, loops[j][(m + 1) % loops[j].length]);
          if (!hit) return;
          const p: Pt = [a[0] + (b[0] - a[0]) * hit[0], a[1] + (b[1] - a[1]) * hit[0]];
          cuts[i][k].push({ t: hit[0], p });
          cuts[j][m].push({ t: hit[1], p });
        });
      });
    }
  }
  const next = new Map<Pt, Pt>();
  loops.forEach((loop, i) => loop.forEach((a, k) => {
    const stops = [a, ...cuts[i][k].sort((u, v) => u.t - v.t).map((c) => c.p), loop[(k + 1) % loop.length]];
    for (let s = 0; s + 1 < stops.length; s += 1) {
      const mid: Pt = [(stops[s][0] + stops[s + 1][0]) / 2, (stops[s][1] + stops[s + 1][1]) / 2];
      if (loops.every((other, j) => j === i || loopDistance(mid, other) > 0)) next.set(stops[s], stops[s + 1]);
    }
  }));
  const rings: Pt[][] = [];
  while (next.size > 0) {
    const ring: Pt[] = [];
    let p: Pt | undefined = next.keys().next().value;
    while (p) {
      const q: Pt | undefined = next.get(p);
      if (!q) break;
      next.delete(p);
      // 교점이 꼭짓점 바로 옆에 생긴 자투리 변은 합친다.
      if (ring.length === 0 || distance(ring[ring.length - 1], p) > 1e-3) ring.push(p);
      p = q;
    }
    if (ring.length > 2 && Math.abs(area(ring)) > 1e-3) rings.push(ring);
  }
  rings.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  const vectors = (ring: Pt[]): THREE.Vector2[] => ring.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(vectors(rings[0]));
  for (const hole of rings.slice(1)) shape.holes.push(new THREE.Path(vectors(hole)));
  return shape;
}
