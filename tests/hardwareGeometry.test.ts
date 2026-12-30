// 인스턴스 하드웨어 지오메트리의 워터타이트성·면 방향(부호 있는 부피)·치수 규칙 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  SCREW_SIZES, JEWEL_PROPORTIONS, CHATON_PROPORTIONS,
  createScrewGeometry, createJewelGeometry, createChatonGeometry, createArborGeometry,
  createPinGeometry, createPillarGeometry, createStudGeometry, createWasherGeometry,
} from '../src/geometry/hardware';

/** 1e-4 단위로 양자화한 간선 키 (tests/stencilCap.test.ts와 같은 기준). */
function boundaryEdgeCount(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const q = (v: number): number => Math.round(v / 1e-4);
  const key = (i: number): string => `${q(pos.getX(i))},${q(pos.getY(i))},${q(pos.getZ(i))}`;
  const counts = new Map<string, number>();
  for (let t = 0; t < pos.count; t += 3) {
    for (const [a, b] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) {
      const ka = key(a);
      const kb = key(b);
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  let boundary = 0;
  for (const c of counts.values()) if (c === 1) boundary += 1;
  return boundary;
}

/** 부호 있는 부피. 면이 전부 바깥을 향하면 양수다. */
function signedVolume(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let v = 0;
  for (let t = 0; t < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t);
    b.fromBufferAttribute(pos, t + 1);
    c.fromBufferAttribute(pos, t + 2);
    v += a.dot(b.cross(c)) / 6;
  }
  return v;
}

/** 법선이 면 방향과 반대로 뒤집힌 정점 수. */
function flippedNormalCount(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const face = new THREE.Vector3();
  let flipped = 0;
  for (let t = 0; t < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t);
    b.fromBufferAttribute(pos, t + 1);
    c.fromBufferAttribute(pos, t + 2);
    face.copy(b).sub(a).cross(c.sub(a));
    for (let k = 0; k < 3; k++) {
      n.fromBufferAttribute(nor, t + k);
      if (n.dot(face) <= 0) flipped += 1;
    }
  }
  return flipped;
}

const SEGMENTS = [24, 10];

function cases(seg: number): Array<[string, THREE.BufferGeometry]> {
  return [
    ...Object.entries(SCREW_SIZES).map(([name, dims]): [string, THREE.BufferGeometry] =>
      [`screw:${name}`, createScrewGeometry(dims, seg)]),
    ['jewel', createJewelGeometry(seg)],
    ['chaton', createChatonGeometry(seg)],
    ['arbor(긴 것)', createArborGeometry({ length: 14.4, jewelRadius: 1.4, bodyRadius: 0.59 }, seg)],
    ['arbor(짧은 것)', createArborGeometry({ length: 0.46, jewelRadius: 0.41, bodyRadius: 0.17 }, seg)],
    ['arbor(굵은 것)', createArborGeometry({ length: 1.0, jewelRadius: 1.0, bodyRadius: 0.9 }, seg)],
    ['steadyPin', createPinGeometry(0.3, 1.2, seg)],
    ['pillar', createPillarGeometry(1.2, 26.4, seg)],
    ['stud', createStudGeometry(0.4, 1.0, seg)],
    ['washer', createWasherGeometry(0.3, 0.7, 0.12, seg)],
  ];
}

describe('하드웨어 지오메트리', () => {
  for (const seg of SEGMENTS) {
    for (const [name, geo] of cases(seg)) {
      it(`${name} (세그먼트 ${seg}): 워터타이트하고 면이 바깥을 향한다`, () => {
        expect(boundaryEdgeCount(geo)).toBe(0);
        expect(signedVolume(geo)).toBeGreaterThan(0);
        expect(flippedNormalCount(geo)).toBe(0);
      });
    }
  }

  it('low 세그먼트는 삼각형 수가 더 적다', () => {
    const high = cases(24);
    const low = cases(10);
    high.forEach(([name, geo], i) => {
      expect(low[i][1].getAttribute('position').count, name).toBeLessThan(geo.getAttribute('position').count);
    });
  });

  it('나사: 홈이 실제로 파여 있다(윗면 중심선에는 홈 바닥보다 높은 면이 없다)', () => {
    for (const dims of Object.values(SCREW_SIZES)) {
      const geo = createScrewGeometry(dims);
      geo.computeBoundingBox();
      expect(geo.boundingBox!.max.z).toBeCloseTo(dims.headHeight, 5);
      expect(geo.boundingBox!.min.z).toBeCloseTo(-dims.length, 5);
      const pos = geo.getAttribute('position');
      const slotHalf = dims.headRadius * 0.11;
      let maxZInSlot = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getY(i)) < slotHalf - 1e-6) maxZInSlot = Math.max(maxZInSlot, pos.getZ(i));
      }
      expect(maxZInSlot).toBeLessThan(dims.headHeight * 0.6);
    }
  });

  it('보석: 중앙 홀이 뚫려 있고 오일 싱크가 +Z 쪽에만 있다', () => {
    const geo = createJewelGeometry();
    const pos = geo.getAttribute('position');
    let minR = Infinity;
    let maxZNearHole = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      minR = Math.min(minR, r);
      if (r < JEWEL_PROPORTIONS.holeRadius + 1e-6) maxZNearHole = Math.max(maxZNearHole, pos.getZ(i));
    }
    expect(minR).toBeCloseTo(JEWEL_PROPORTIONS.holeRadius, 5);
    // 홀 가장자리의 윗면이 오일 싱크 깊이만큼 내려가 있다.
    expect(maxZNearHole).toBeLessThan(JEWEL_PROPORTIONS.halfThickness - JEWEL_PROPORTIONS.sinkDepth * 0.8);
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.z).toBeCloseTo(-JEWEL_PROPORTIONS.halfThickness, 5);
  });

  it('샤통: 보석을 감싸고(안지름 < 1) 윗면이 CHATON_PROPORTIONS.top에 있다', () => {
    const geo = createChatonGeometry();
    const pos = geo.getAttribute('position');
    let minR = Infinity;
    for (let i = 0; i < pos.count; i++) minR = Math.min(minR, Math.hypot(pos.getX(i), pos.getY(i)));
    expect(minR).toBeLessThan(1);
    expect(minR).toBeGreaterThan(0.9);
    geo.computeBoundingBox();
    expect(geo.boundingBox!.max.z).toBeCloseTo(CHATON_PROPORTIONS.top, 5);
    expect(geo.boundingBox!.max.x).toBeCloseTo(CHATON_PROPORTIONS.outerRadius, 5);
  });

  it('아버: 길이가 달라도 피벗 굵기·길이는 보석 반지름으로만 정해진다', () => {
    const pivot = (length: number): { r: number; len: number } => {
      const geo = createArborGeometry({ length, jewelRadius: 1.0, bodyRadius: 0.42 });
      const pos = geo.getAttribute('position');
      // 피벗 끝(축 최상단) 근처의 최대 반지름 = 피벗 반지름, 피벗 반지름보다 굵어지기 시작하는 z = 어깨.
      let zTop = -Infinity;
      for (let i = 0; i < pos.count; i++) zTop = Math.max(zTop, pos.getZ(i));
      let pivotR = 0;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getZ(i) > zTop - 0.1) pivotR = Math.max(pivotR, Math.hypot(pos.getX(i), pos.getY(i)));
      }
      let shoulderZ = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.hypot(pos.getX(i), pos.getY(i)) > pivotR + 1e-4) shoulderZ = Math.max(shoulderZ, pos.getZ(i));
      }
      return { r: pivotR, len: zTop - shoulderZ };
    };
    const short = pivot(1.2);
    const long = pivot(15);
    expect(short.r).toBeCloseTo(long.r, 5);
    expect(short.len).toBeCloseTo(long.len, 5);
    // 피벗은 보석 홀보다 가늘다.
    expect(short.r).toBeLessThan(JEWEL_PROPORTIONS.holeRadius);
  });
});
