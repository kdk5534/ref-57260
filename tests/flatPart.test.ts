// 기어·판재 부품·브릿지·플레이트 지오메트리의 워터타이트성·면 방향·치수 계약(피치·이끝·이뿌리·위상·외곽·자리) 검증
import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { createGearGeometry, createPinionGeometry, gearInfo, type GearParams } from '../src/geometry/involuteGear';
import {
  createFlatPartGeometry, eyeArmShape, setPartDetail, PIVOT_EYE_RADIUS, PIVOT_HOLE_RADIUS, type PlateSeat,
} from '../src/geometry/flatPart';
import { createBridgeGeometry, createMainPlateGeometry, bridgeFaceOffset } from '../src/geometry/parts';
import { SCREW_SIZES } from '../src/geometry/hardware';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';

/** 인덱스를 풀어 삼각형 꼭짓점 좌표를 차례로 돌려준다. */
function triangles(geo: THREE.BufferGeometry): THREE.Vector3[][] {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex()!;
  const out: THREE.Vector3[][] = [];
  for (let t = 0; t < index.count; t += 3) {
    out.push([0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, index.getX(t + k))));
  }
  return out;
}

/** 1e-4 단위로 양자화한 간선 키 (tests/stencilCap.test.ts와 같은 기준). 한 번만 쓰인 간선 수를 센다. */
function boundaryEdgeCount(geo: THREE.BufferGeometry): number {
  const q = (v: number): number => Math.round(v / 1e-4);
  const key = (p: THREE.Vector3): string => `${q(p.x)},${q(p.y)},${q(p.z)}`;
  const counts = new Map<string, number>();
  for (const tri of triangles(geo)) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const ka = key(tri[a]);
      const kb = key(tri[b]);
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
  let v = 0;
  for (const [a, b, c] of triangles(geo)) v += a.dot(b.clone().cross(c)) / 6;
  return v;
}

/** 법선이 면 방향과 반대로 뒤집힌 삼각형 꼭짓점 수(한 줄로 늘어선 점이 만든 바늘 삼각형은 뺀다). */
function flippedNormalCount(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const index = geo.getIndex()!;
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  const face = new THREE.Vector3();
  let flipped = 0;
  for (let t = 0; t < index.count; t += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, index.getX(t + k));
    face.copy(p[1]).sub(p[0]).cross(p[2].clone().sub(p[0]));
    const longest = Math.max(p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0]));
    if (face.length() < 1e-5 * longest * longest) continue;
    for (let k = 0; k < 3; k++) {
      n.fromBufferAttribute(nor, index.getX(t + k));
      if (n.dot(face) <= 0) flipped += 1;
    }
  }
  return flipped;
}

function radialRange(geo: THREE.BufferGeometry): { min: number; max: number } {
  const pos = geo.getAttribute('position');
  let min = Infinity;
  let max = 0;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    min = Math.min(min, r);
    max = Math.max(max, r);
  }
  return { min, max };
}

const triangleCount = (geo: THREE.BufferGeometry): number => geo.getIndex()!.count / 3;

const GEARS: Array<[string, GearParams]> = [
  ['센터 휠(스포크 5 + 보스)', { module: 0.9, teeth: 30, thickness: 1.6, boreRadius: 0.92, spokes: 5 }],
  ['스포크 3', { module: 1.0, teeth: 14, thickness: 1.4, boreRadius: 0.482, spokes: 3 }],
  ['솔리드 휠(보스)', { module: 0.5, teeth: 18, thickness: 0.26, boreRadius: 0.44 }],
  ['보어 없는 원판', { module: 0.5, teeth: 20, thickness: 0.3 }],
  ['피니언 6잎', { module: 0.9, teeth: 6, thickness: 3.2, boreRadius: 0.524 }],
  ['피니언 8잎(긴 것)', { module: 0.9, teeth: 8, thickness: 7, boreRadius: 0 }],
  ['링 기어', { module: 0.22, teeth: 40, thickness: 0.16, boreRadius: 3.4 }],
  ['잇수 많은 얇은 휠', { module: 0.2, teeth: 123, thickness: 0.1, boreRadius: 0.44, flankSamples: 2 }],
  ['스포크 휠(얇은 것)', { module: 0.5, teeth: 36, thickness: 0.2, boreRadius: 0.413, spokes: 5 }],
  ['스포크 6', { module: 0.9, teeth: 26, thickness: 1.4, boreRadius: 1.78, spokes: 6 }],
  ['보어가 큰 스포크 휠(허브 벽 0.15)', { module: 0.5, teeth: 32, thickness: 0.55, boreRadius: 3.2, spokes: 4 }],
];

describe('인벌류트 기어 지오메트리', () => {
  afterEach(() => setPartDetail(1));

  for (const detail of [1, 0.5]) {
    for (const [name, params] of GEARS) {
      it(`${name} (품질 배율 ${detail}): 워터타이트이고 면이 바깥을 향하며 치수 계약을 지킨다`, () => {
        setPartDetail(detail);
        const geo = createGearGeometry(params);
        const info = gearInfo(params);
        expect(boundaryEdgeCount(geo)).toBe(0);
        expect(flippedNormalCount(geo)).toBe(0);

        // 부피: 이뿌리 원판보다 작지 않을 수는 있어도(창·보어) 이끝 원판보다 클 수 없다.
        const volume = signedVolume(geo);
        expect(volume).toBeGreaterThan(0);
        expect(volume).toBeLessThan(Math.PI * info.tipRadius ** 2 * params.thickness * 1.2);

        // 이끝·이뿌리 반지름: 가장 먼 점이 이끝원, 이 사이 바닥이 이뿌리원에 닿는다.
        const pos = geo.getAttribute('position');
        const range = radialRange(geo);
        expect(range.max).toBeCloseTo(info.tipRadius, 5);
        const nor = geo.getAttribute('normal');
        let gapFloor = Infinity;
        for (let i = 0; i < pos.count; i++) {
          const r = Math.hypot(pos.getX(i), pos.getY(i));
          // 바깥 윤곽의 측벽 점(창·보어 벽은 이뿌리보다 훨씬 안쪽이다)
          if (Math.abs(nor.getZ(i)) < 1e-6 && r > info.rootRadius - 0.05 * params.module) gapFloor = Math.min(gapFloor, r);
        }
        expect(gapFloor).toBeCloseTo(info.rootRadius, 5);

        // 보어: 구멍이 어디서도 지정 반지름보다 좁지 않다.
        const bore = params.boreRadius ?? 0;
        expect(geo.userData.boreRadius).toBe(bore);
        if (bore > 0) {
          expect(range.min).toBeGreaterThan(bore * Math.cos(Math.PI / 10) - 1e-6);
          const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 50), new THREE.Vector3(0, 0, -1));
          expect(raycaster.intersectObject(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))).length).toBe(0);
        }
      });
    }
  }

  it('잇 k의 중심선이 k × 피치각에 놓인다(잇 0은 +X축 대칭)', () => {
    const params: GearParams = { module: 0.5, teeth: 18, thickness: 0.26, boreRadius: 0.44, spokes: 4 };
    const geo = createGearGeometry(params);
    const info = gearInfo(params);
    const pos = geo.getAttribute('position');
    const pitch = (2 * Math.PI) / params.teeth;
    // 이끝원에 닿은 점들의 각도는 잇 중심선(k × pitch) 둘레에 대칭으로 모인다.
    const sums = new Array<number>(params.teeth).fill(0);
    const counts = new Array<number>(params.teeth).fill(0);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      if (Math.hypot(x, y) < info.tipRadius - 1e-4) continue;
      const a = (Math.atan2(y, x) + 2 * Math.PI + pitch / 2) % (2 * Math.PI);
      const k = Math.floor(a / pitch);
      sums[k] += a - pitch / 2 - k * pitch;
      counts[k] += 1;
    }
    for (let k = 0; k < params.teeth; k++) {
      expect(counts[k]).toBeGreaterThan(0);
      expect(sums[k] / counts[k]).toBeCloseTo(0, 5);
    }
    // 피치원에서의 잇 두께는 피치의 절반(백래시 없음)이다: 피치원 위 측벽 점은 중심선에서 ±pitch/4 떨어져 있다.
    const raycaster = new THREE.Raycaster();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    const probe = (angle: number): boolean => {
      const p = new THREE.Vector3(info.pitchRadius * Math.cos(angle), info.pitchRadius * Math.sin(angle), 5);
      raycaster.set(p, new THREE.Vector3(0, 0, -1));
      return raycaster.intersectObject(mesh).length > 0;
    };
    for (const k of [0, 1, 7]) {
      expect(probe(k * pitch + pitch * 0.23)).toBe(true);
      expect(probe(k * pitch - pitch * 0.23)).toBe(true);
      expect(probe(k * pitch + pitch * 0.27)).toBe(false);
      expect(probe(k * pitch - pitch * 0.27)).toBe(false);
    }
  });

  it('끝 면은 ±thickness/2의 평면이고, 모따기 법선은 마감 셰이더의 무늬 임계(|n.z| 0.55)보다 누워 있다', () => {
    const params: GearParams = { module: 0.9, teeth: 30, thickness: 1.6, boreRadius: 0.92, spokes: 5 };
    const geo = createGearGeometry(params);
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    let flat = 0;
    let chamfer = 0;
    for (let i = 0; i < pos.count; i++) {
      const nz = Math.abs(nor.getZ(i));
      const z = Math.abs(pos.getZ(i));
      if (nz > 0.999) {
        // 평면: 끝 면 또는 보스 윗면
        expect([params.thickness / 2, params.thickness * 0.58].some((h) => Math.abs(z - h) < 1e-6)).toBe(true);
        flat++;
      } else if (nz > 1e-6) {
        expect(nz).toBeLessThan(0.55);
        chamfer++;
      }
    }
    expect(flat).toBeGreaterThan(0);
    expect(chamfer).toBeGreaterThan(0);
    // 허브 보스가 끝 면에서 두께의 8%만큼 솟는다(Q4b 이전 베벨이 차지하던 높이와 같다).
    geo.computeBoundingBox();
    expect(geo.boundingBox!.max.z).toBeCloseTo(params.thickness * 0.58, 6);
    expect(geo.boundingBox!.min.z).toBeCloseTo(-params.thickness * 0.58, 6);
  });

  it('피니언(잇수 12 이하)은 보스가 없어 끝 면이 ±thickness/2에서 끝난다', () => {
    const geo = createPinionGeometry(0.5, 10, 1.6, 0.44);
    geo.computeBoundingBox();
    expect(geo.boundingBox!.max.z).toBeCloseTo(0.8, 6);
    const auto = createGearGeometry({ module: 0.5, teeth: 10, thickness: 1.6, boreRadius: 0.44 });
    auto.computeBoundingBox();
    expect(auto.boundingBox!.max.z).toBeCloseTo(0.8, 6);
  });

  it('모듈 0.25 미만의 잔 이는 이 모서리에 모따기가 없다(측벽이 끝 면까지 곧게 선다)', () => {
    const chamferVertices = (params: GearParams): number => {
      const nor = createGearGeometry(params).getAttribute('normal');
      let n = 0;
      for (let i = 0; i < nor.count; i++) {
        const nz = Math.abs(nor.getZ(i));
        if (nz > 1e-6 && nz < 0.999) n++;
      }
      return n;
    };
    expect(chamferVertices({ module: 0.2, teeth: 40, thickness: 0.1 })).toBe(0);
    expect(chamferVertices({ module: 0.25, teeth: 40, thickness: 0.12 })).toBeGreaterThan(0);
  });

  it('같은 파라미터는 지오메트리를 공유하고, 품질 배율을 낮추면 삼각형이 줄어든다', () => {
    const params: GearParams = { module: 0.5, teeth: 30, thickness: 0.26, boreRadius: 0.44, spokes: 5 };
    const high = createGearGeometry(params);
    expect(createGearGeometry({ ...params })).toBe(high);
    setPartDetail(0.5);
    const low = createGearGeometry(params);
    expect(low).not.toBe(high);
    expect(triangleCount(low)).toBeLessThan(triangleCount(high) * 0.75);
    expect(radialRange(low).max).toBeCloseTo(gearInfo(params).tipRadius, 5);
  });
});

describe('판재 부품 압출', () => {
  afterEach(() => setPartDetail(1));

  /** 호와 직선이 섞인 윤곽(ExtrudeGeometry가 캡 삼각분할에서 옆면을 빠뜨리던 조합)에 구멍 하나. */
  function mixedShape(): THREE.Shape {
    const s = new THREE.Shape();
    s.moveTo(0, 1);
    s.absarc(0, 0, 1, Math.PI / 2, -Math.PI / 2, false);
    s.lineTo(4, -0.4);
    s.quadraticCurveTo(5, 0, 4, 0.4);
    s.closePath();
    const hole = new THREE.Path();
    hole.absarc(2.5, 0, 0.2, 0, Math.PI * 2, true);
    s.holes.push(hole);
    return s;
  }

  for (const detail of [1, 0.5]) {
    it(`호·직선·구멍이 섞인 윤곽도 워터타이트이고 면이 바깥을 향한다 (품질 배율 ${detail})`, () => {
      setPartDetail(detail);
      for (const [chamfer, bore] of [[undefined, 0.24], [0, 0], [0.02, 0.5]] as Array<[number | undefined, number]>) {
        const geo = createFlatPartGeometry(mixedShape(), 0.22, { chamfer, bore });
        expect(boundaryEdgeCount(geo)).toBe(0);
        expect(flippedNormalCount(geo)).toBe(0);
        expect(signedVolume(geo)).toBeGreaterThan(0);
        expect(geo.userData.boreRadius).toBe(bore);
      }
    });
  }

  it('모따기는 살 쪽으로 깎는다: 윤곽 치수와 두께가 그대로이고 평면은 ±thickness/2에 놓인다', () => {
    const outline = new THREE.Shape();
    outline.moveTo(-2, -1);
    outline.lineTo(3, -1);
    outline.lineTo(3, 1);
    outline.lineTo(-2, 1);
    outline.closePath();
    const sharp = createFlatPartGeometry(outline, 0.2, { chamfer: 0 });
    const beveled = createFlatPartGeometry(outline, 0.2);
    for (const geo of [sharp, beveled]) {
      geo.computeBoundingBox();
      expect(geo.boundingBox!.min.toArray().map((v) => +v.toFixed(6))).toEqual([-2, -1, -0.1]);
      expect(geo.boundingBox!.max.toArray().map((v) => +v.toFixed(6))).toEqual([3, 1, 0.1]);
    }
    expect(signedVolume(sharp)).toBeCloseTo(5 * 2 * 0.2, 6);
    expect(signedVolume(beveled)).toBeLessThan(signedVolume(sharp));
    expect(signedVolume(beveled)).toBeGreaterThan(signedVolume(sharp) * 0.97);
    expect(triangleCount(sharp)).toBe(4 * 2 + 2 * 2);
    expect(triangleCount(beveled)).toBe(4 * 6 + 2 * 2);
  });

  it('피벗 눈 팔: 원점 둘레에 나사 머리보다 넓은 살이 있고 피벗 구멍이 축부를 지나게 한다', () => {
    const geo = createFlatPartGeometry(eyeArmShape(6, 0.7), 0.18, { bore: PIVOT_HOLE_RADIUS });
    expect(boundaryEdgeCount(geo)).toBe(0);
    expect(flippedNormalCount(geo)).toBe(0);
    geo.computeBoundingBox();
    expect(geo.boundingBox!.max.x).toBeCloseTo(6, 2);
    expect(geo.boundingBox!.min.x).toBeCloseTo(-PIVOT_EYE_RADIUS, 2);
    expect(PIVOT_HOLE_RADIUS).toBeGreaterThan(SCREW_SIZES.pivot.shankRadius);

    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    const raycaster = new THREE.Raycaster();
    const hitZ = (x: number, y: number): number | null => {
      raycaster.set(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
      const hit = raycaster.intersectObject(mesh)[0];
      return hit ? hit.point.z : null;
    };
    expect(hitZ(0, 0)).toBeNull();
    const head = SCREW_SIZES.pivot.headRadius;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      expect(hitZ(head * Math.cos(a), head * Math.sin(a))).toBeCloseTo(0.09, 6);
    }
  });
});

describe('브릿지·메인 플레이트', () => {
  afterEach(() => setPartDetail(1));

  const outline: Array<[number, number]> = [[-8, -4], [0, -5], [8, -4], [9, 3], [0, 6], [-9, 3]];
  /** 위에서 판 보석 자리(샤통 지름), 아래에서 판 나사 자리, 외곽에 바짝 붙은 자리. */
  const seats: PlateSeat[] = [
    { x: -3, y: 0, side: 1, radius: 2.1, floor: 0.9, holeRadius: 0.9 },
    { x: 4, y: 1, side: -1, radius: 0.82, floor: -1.1, holeRadius: 0.38 },
    { x: 0, y: -3.9, side: 1, radius: 0.82, floor: 1.1, holeRadius: 0.38 },
  ];
  const hitZ = (geo: THREE.BufferGeometry, x: number, y: number, from: 1 | -1): number | null => {
    const raycaster = new THREE.Raycaster(new THREE.Vector3(x, y, from * 10), new THREE.Vector3(0, 0, -from));
    const hit = raycaster.intersectObject(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()))[0];
    return hit ? hit.point.z : null;
  };

  for (const detail of [1, 0.5]) {
    it(`구멍·양면 자리가 섞여도 워터타이트이고 면이 바깥을 향한다 (품질 배율 ${detail})`, () => {
      setPartDetail(detail);
      const bridge = createBridgeGeometry({ outline, thickness: 2, holes: [{ x: 5, y: -2, r: 1 }], seats });
      const plate = createMainPlateGeometry(12, 1.6, [{ x: 0, y: 0, r: 4 }, { x: 7, y: 0, r: 2.5 }], [
        { x: -8, y: 0, side: 1, radius: 0.97, floor: 0.55, holeRadius: 0.44 },
        { x: 0, y: 8, side: -1, radius: 0.97, floor: -0.55, holeRadius: 0.44 },
      ]);
      for (const geo of [bridge, plate]) {
        expect(boundaryEdgeCount(geo)).toBe(0);
        expect(flippedNormalCount(geo)).toBe(0);
        expect(signedVolume(geo)).toBeGreaterThan(0);
      }
    });
  }

  it('브릿지: 면은 ±bridgeFaceOffset에 있고, 평면의 가장자리가 외곽선이며 측벽은 앙글라주 폭만큼 바깥에 선다', () => {
    const t = 2;
    const geo = createBridgeGeometry({ outline: [[-5, -3], [5, -3], [5, 3], [-5, 3]], thickness: t, rounded: false });
    geo.computeBoundingBox();
    const face = bridgeFaceOffset(t);
    expect(geo.boundingBox!.max.toArray().map((v) => +v.toFixed(5))).toEqual([5 + 0.22 * t, 3 + 0.22 * t, +face.toFixed(5)]);
    expect(geo.boundingBox!.min.toArray().map((v) => +v.toFixed(5))).toEqual([-5 - 0.22 * t, -3 - 0.22 * t, -face.toFixed(5)]);
    // 외곽선 안쪽은 평면, 바깥쪽은 앙글라주 빗면이다.
    expect(hitZ(geo, 4.95, 0, 1)).toBeCloseTo(face, 6);
    expect(hitZ(geo, 5.2, 0, 1)!).toBeLessThan(face - 0.2);
    // 앙글라주 법선은 마감 셰이더의 무늬 임계(|n.z| 0.55)보다 누워 있어 폴리시로 칠해진다.
    const nor = geo.getAttribute('normal');
    let anglage = 0;
    for (let i = 0; i < nor.count; i++) {
      const nz = Math.abs(nor.getZ(i));
      if (nz > 1e-6 && nz < 0.999) {
        expect(nz).toBeLessThan(0.55);
        anglage++;
      }
    }
    expect(anglage).toBeGreaterThan(0);
  });

  it('자리는 한쪽 면에서만 파이고 바닥이 남으며, 바닥 가운데 구멍은 판을 관통한다', () => {
    const geo = createBridgeGeometry({ outline, thickness: 2, seats });
    const face = bridgeFaceOffset(2);
    const [jewel, screw] = seats;
    // 위에서 판 자리: 위에서 보면 바닥, 아래에서 보면 구멍 밖은 아랫면 그대로다.
    expect(hitZ(geo, jewel.x + 1.5, jewel.y, 1)).toBeCloseTo(jewel.floor, 6);
    expect(hitZ(geo, jewel.x + 1.5, jewel.y, -1)).toBeCloseTo(-face, 6);
    expect(hitZ(geo, jewel.x, jewel.y, 1)).toBeNull();
    // 자리와 구멍은 어디서도 준 반지름보다 좁지 않다(외접 다각형).
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      expect(hitZ(geo, jewel.x + (jewel.radius - 1e-3) * Math.cos(a), jewel.y + (jewel.radius - 1e-3) * Math.sin(a), 1))
        .toBeCloseTo(jewel.floor, 6);
      expect(hitZ(geo, jewel.x + (jewel.holeRadius - 1e-3) * Math.cos(a), jewel.y + (jewel.holeRadius - 1e-3) * Math.sin(a), 1))
        .toBeNull();
    }
    // 아래에서 판 자리
    expect(hitZ(geo, screw.x + 0.6, screw.y, -1)).toBeCloseTo(screw.floor, 6);
    expect(hitZ(geo, screw.x + 0.6, screw.y, 1)).toBeCloseTo(face, 6);
    expect(hitZ(geo, screw.x, screw.y, -1)).toBeNull();
  });

  it('얇은 벽: 구멍끼리, 구멍과 자리, 자리와 외곽이 바짝 붙어도 모따기를 줄여 캡이 깨지지 않는다', () => {
    for (const detail of [1, 0.5]) {
      setPartDetail(detail);
      // 컷아웃 사이 살 0.2mm, 컷아웃에서 0.06mm 떨어진 자리, 외곽에서 0.1mm 떨어진 자리
      const plate = createMainPlateGeometry(12, 1.6, [{ x: -3.1, y: 0, r: 3 }, { x: 3.1, y: 0, r: 3 }], [
        { x: 0, y: 4.2, side: 1, radius: 0.97, floor: 0.55, holeRadius: 0.44 },
        { x: 0, y: -10.93, side: -1, radius: 0.97, floor: -0.55, holeRadius: 0.44 },
        { x: 7.1, y: 0, side: 1, radius: 0.94, floor: 0.55, holeRadius: 0.44 },
      ]);
      expect(boundaryEdgeCount(plate)).toBe(0);
      expect(flippedNormalCount(plate)).toBe(0);
      expect(signedVolume(plate)).toBeGreaterThan(0);
      // 두 컷아웃 사이의 얇은 살에도 평면이 남아 있다.
      expect(hitZ(plate, 0, 0, 1)).toBeCloseTo(0.8, 6);
    }
  });

  it('메인 플레이트: 외곽 반지름과 두께가 그대로이고 컷아웃은 관통한다', () => {
    const geo = createMainPlateGeometry(36, 1.6, [{ x: 0, y: 0, r: 15 }, { x: 0, y: 25, r: 9 }]);
    geo.computeBoundingBox();
    expect(radialRange(geo).max).toBeCloseTo(36, 5);
    expect(geo.boundingBox!.max.z).toBeCloseTo(0.8, 6);
    expect(geo.boundingBox!.min.z).toBeCloseTo(-0.8, 6);
    expect(hitZ(geo, 0, 14.9, 1)).toBeNull();
    expect(hitZ(geo, 0, 25, 1)).toBeNull();
    // 두 컷아웃 사이의 살(폭 1mm)과 외곽 테두리
    expect(hitZ(geo, 0, 15.5, 1)).toBeCloseTo(0.8, 6);
    expect(hitZ(geo, 30, 0, 1)).toBeCloseTo(0.8, 6);
  });
});

describe('무브먼트에 조립된 기어·판재 부품', () => {
  afterEach(() => setPartDetail(1));

  for (const detail of [1, 0.5]) {
    it(`전부 워터타이트이고 면이 바깥을 향한다 (품질 배율 ${detail})`, () => {
      const movement = createMovement(createMaterials(), { partDetail: detail });
      const idOf = new Map<THREE.Object3D, string>(movement.parts.map((p) => [p.object, p.id]));
      const ownerId = (o: THREE.Object3D): string => {
        for (let a: THREE.Object3D | null = o; a; a = a.parent) {
          const id = idOf.get(a);
          if (id) return id;
        }
        return '?';
      };
      const seen = new Set<THREE.BufferGeometry>();
      const offenders: string[] = [];
      movement.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        // 기어·판재 빌더가 만든 지오메트리는 userData.boreRadius를 남긴다.
        if (!mesh.isMesh || mesh.geometry.userData.boreRadius === undefined || seen.has(mesh.geometry)) return;
        seen.add(mesh.geometry);
        const boundary = boundaryEdgeCount(mesh.geometry);
        const flipped = flippedNormalCount(mesh.geometry);
        const volume = signedVolume(mesh.geometry);
        if (boundary > 0 || flipped > 0 || !(volume > 0)) {
          offenders.push(`${ownerId(mesh)}: 경계 간선 ${boundary}, 뒤집힌 법선 ${flipped}, 부피 ${volume.toFixed(4)}`);
        }
      });
      expect(offenders).toEqual([]);
      expect(seen.size).toBeGreaterThan(120);
    });

    it(`플레이트 2장과 브릿지 5개가 자리를 판 채로 워터타이트이고 면이 바깥을 향한다 (품질 배율 ${detail})`, () => {
      const movement = createMovement(createMaterials(), { partDetail: detail });
      const ids = ['frontPlate', 'backPlate', 'barrelBridge', 'trainBridge', 'tourbillonCock', 'strikingBridge', 'chronoBridge'];
      const offenders: string[] = [];
      for (const id of ids) {
        const { geometry } = movement.parts.find((p) => p.id === id)!.object as THREE.Mesh;
        const boundary = boundaryEdgeCount(geometry);
        const flipped = flippedNormalCount(geometry);
        const volume = signedVolume(geometry);
        if (boundary > 0 || flipped > 0 || !(volume > 0)) {
          offenders.push(`${id}: 경계 간선 ${boundary}, 뒤집힌 법선 ${flipped}, 부피 ${volume.toFixed(4)}`);
        }
      }
      expect(offenders).toEqual([]);
    });
  }
});
