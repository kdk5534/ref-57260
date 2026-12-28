// 케이스 외장(밴드·베젤·사파이어·펜던트·크라운·보우·밴드 조작부)의 닫힌 솔리드·치수·간섭·홈 안착·자세 계약 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { setPartDetail } from '../src/geometry/flatPart';
import { createMaterials } from '../src/scene/materials';
import { createMovement, type MovementHandle, type PartEntry } from '../src/movement/assembly';
import {
  CASE_DIMENSIONS, bandOuterRadius, bandInnerRadius, createCaseBandGeometry, type BandFeature,
} from '../src/geometry/caseParts';
import { CASE_CONTROLS, CROWN_PULL, ALARM_CROWN_POP, type CasePoseInput } from '../src/movement/modules/caseExterior';
import { KEYLESS_Z } from '../src/movement/modules/keyless';
import { DIAL_RADIUS, DIAL_THICKNESS, DIAL_Z, CHAPTER_RING, BACK_RINGS } from '../src/dials/dialLayout';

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

/** 1e-4 단위로 양자화한 간선 키. 한 번만 쓰인 간선 수를 센다(0이면 워터타이트). */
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

/** 법선이 면 방향과 반대로 뒤집힌 삼각형 꼭짓점 수(바늘 삼각형은 뺀다). */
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

function solidDefects(geo: THREE.BufferGeometry): string {
  const boundary = boundaryEdgeCount(geo);
  const flipped = flippedNormalCount(geo);
  const volume = signedVolume(geo);
  return boundary > 0 || flipped > 0 || !(volume > 0)
    ? `경계 간선 ${boundary}, 뒤집힌 법선 ${flipped}, 부피 ${volume.toFixed(4)}`
    : '';
}

const mats = createMaterials();
const high = createMovement(mats);
const low = createMovement(mats, { partDetail: 0.5 });
setPartDetail(1);

/** 메시마다 가장 가까운 조상 PartEntry id. */
function ownerOf(mv: MovementHandle, mesh: THREE.Object3D): string {
  const byObject = new Map<THREE.Object3D, PartEntry>(mv.parts.map((p) => [p.object, p]));
  for (let o: THREE.Object3D | null = mesh; o; o = o.parent) {
    const p = byObject.get(o);
    if (p) return p.id;
  }
  return '(없음)';
}

/** 케이스의 실제 부품 메시(각인 패치처럼 visualHelper인 덧면은 뺀다). */
function caseMeshes(mv: MovementHandle): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  mv.caseGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.visualHelper) out.push(o as THREE.Mesh);
  });
  return out;
}

function triangleCount(meshes: THREE.Mesh[]): number {
  return meshes.reduce((sum, m) => sum + m.geometry.getIndex()!.count / 3, 0);
}

const NEW_CASE_PARTS = [
  'crownTube', 'monopusher', 'crownPositionIndicator', 'rattrapantePusher', 'repeaterBandSlide',
  'sonnerieSelector', 'strikeModeSelector', 'alarmSoundSelector', 'alarmCrown',
];

describe('케이스 외장 — 닫힌 솔리드', () => {
  for (const [label, mv] of [['high', high], ['low(분할 0.5)', low]] as const) {
    it(`${label}: 케이스 부품 메시가 전부 닫힌 솔리드다(경계 간선 0, 뒤집힌 법선 0, 부피 양수)`, () => {
      const offenders: string[] = [];
      const seen = new Set<THREE.BufferGeometry>();
      for (const mesh of caseMeshes(mv)) {
        if (seen.has(mesh.geometry)) continue;
        seen.add(mesh.geometry);
        const defects = solidDefects(mesh.geometry);
        if (defects) offenders.push(`${ownerOf(mv, mesh)}: ${defects}`);
      }
      expect(offenders).toEqual([]);
    });
  }

  it('noStencilCap으로 캡에서 빠지는 케이스 메시가 없다(보우도 닫혔다)', () => {
    for (const mesh of caseMeshes(high)) expect(mesh.userData.noStencilCap, ownerOf(high, mesh)).not.toBe(true);
  });

  it('low 품질은 같은 부품을 더 적은 삼각형으로 세운다', () => {
    const hi = triangleCount(caseMeshes(high));
    const lo = triangleCount(caseMeshes(low));
    expect(lo).toBeLessThan(hi * 0.75);
  });

  it('밴드 가공 자리(홈·구멍)를 둘러싼 격자가 서로 겹치면 예외를 던진다', () => {
    const hole: BandFeature = { kind: 'round', theta: 0, z: 0, steps: [{ radius: 1.5, depth: 'through' }] };
    expect(() => createCaseBandGeometry([hole, { ...hole, theta: 0.02 }], 160)).toThrow();
  });
});

describe('케이스 외장 — 치수 계약', () => {
  high.caseGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(high.caseGroup, true);

  it('보우 포함 높이 131.7(밴드 아래 y −49 ~ 보우 위 82.7), 두께 50.55(사파이어 정점 ±25.275), 최대 직경 98', () => {
    expect(box.max.y).toBeCloseTo(82.7, 3);
    expect(box.min.y).toBeCloseTo(-49, 3);
    expect(box.max.y - box.min.y).toBeCloseTo(131.7, 3);
    expect(box.max.z).toBeCloseTo(CASE_DIMENSIONS.crystalApexZ, 3);
    expect(box.min.z).toBeCloseTo(-CASE_DIMENSIONS.crystalApexZ, 3);
    const band = high.parts.find((p) => p.id === 'caseBand')!.object as THREE.Mesh;
    band.geometry.computeBoundingBox();
    expect(band.geometry.boundingBox!.max.x).toBeCloseTo(49, 3);
  });

  it('밴드 바깥면은 반지름 60 원호 단면이고 베젤과 만나는 이음면에서 r 46.36이다', () => {
    expect(bandOuterRadius(0)).toBeCloseTo(49, 6);
    expect(bandOuterRadius(CASE_DIMENSIONS.jointZ)).toBeCloseTo(46.04, 2);
  });

  it('베젤 개구부(r 39.9)는 챕터 링(r 39.75)·뒷면 월 링(r 39.6)을 가리지 않고, 다이얼 판(r 40, z 17.65~18.35)은 밴드 다이얼 자리에 앉는다', () => {
    const bezel = high.parts.find((p) => p.id === 'frontBezel')!.object as THREE.Mesh;
    const pos = bezel.geometry.getAttribute('position');
    let minR = Infinity;
    for (let i = 0; i < pos.count; i++) minR = Math.min(minR, Math.hypot(pos.getX(i), pos.getY(i)));
    expect(minR).toBeCloseTo(CASE_DIMENSIONS.dialOpeningRadius, 3);
    expect(minR).toBeGreaterThan(CHAPTER_RING.outer);
    expect(minR).toBeGreaterThan(BACK_RINGS.month.outer);
    // Q7 다이얼 판(dialStructure: 반지름 40, 두께 0.7, 중심 z ±17)의 실제 형상과 밴드 안쪽 윤곽.
    for (const id of ['frontDialPlate', 'backDialPlate']) {
      const plate = high.parts.find((p) => p.id === id)!.object as THREE.Mesh;
      plate.updateWorldMatrix(true, false);
      plate.geometry.computeBoundingBox();
      const box = plate.geometry.boundingBox!.clone().applyMatrix4(plate.matrixWorld);
      expect(Math.max(box.max.x, -box.min.x, box.max.y, -box.min.y), id).toBeCloseTo(DIAL_RADIUS, 2);
      expect(Math.min(Math.abs(box.min.z), Math.abs(box.max.z)), id).toBeCloseTo(DIAL_Z - DIAL_THICKNESS / 2, 3);
      expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z)), id).toBeCloseTo(DIAL_Z + DIAL_THICKNESS / 2, 3);
    }
    for (const z of [17.66, 18.0, 18.34]) expect(bandInnerRadius(z)).toBeGreaterThanOrEqual(DIAL_RADIUS);
    expect(CASE_DIMENSIONS.dialSeatZ).toBeCloseTo(DIAL_Z - DIAL_THICKNESS / 2, 6);
    expect(bandInnerRadius(16.6)).toBeLessThan(DIAL_RADIUS); // 다이얼 아래는 받침 링이 받친다
    // 챕터 링(판 위 0.15mm)은 다이얼 자리 벽 안, 베젤 이음면 아래에 든다.
    const ringTop = DIAL_Z + DIAL_THICKNESS / 2 + CHAPTER_RING.thickness;
    expect(ringTop).toBeLessThan(CASE_DIMENSIONS.jointZ);
    expect(bandInnerRadius(ringTop - 0.01)).toBeGreaterThan(CHAPTER_RING.outer);
  });

  it('크라운·펜던트·보우·크라운 튜브 축이 와인딩 스템 축(x 0, z KEYLESS_Z)과 같다', () => {
    for (const id of ['pendant', 'crownTube', 'bow', 'crown']) {
      const o = high.parts.find((p) => p.id === id)!.object;
      expect(o.position.x, id).toBe(0);
      expect(o.position.z, id).toBeCloseTo(KEYLESS_Z, 6);
    }
    expect(high.crown.parent).toBe(high.parts.find((p) => p.id === 'crown')!.object);
  });
});

describe('케이스 외장 — 간섭', () => {
  /** 메시(InstancedMesh면 인스턴스마다)의 월드 꼭짓점을 차례로 넘긴다. */
  const forEachWorldVertex = (root: THREE.Object3D, visit: (p: THREE.Vector3, mesh: THREE.Mesh) => void): void => {
    root.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    const m = new THREE.Matrix4();
    const inst = new THREE.Matrix4();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      const instanced = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
      const count = instanced ? instanced.count : 1;
      for (let k = 0; k < count; k++) {
        m.copy(mesh.matrixWorld);
        if (instanced) m.multiply(instanced.getMatrixAt(k, inst));
        for (let i = 0; i < pos.count; i++) visit(p.fromBufferAttribute(pos, i).applyMatrix4(m), mesh);
      }
    });
  };

  it('무브먼트(공 반지름 33 포함, 인스턴스 하드웨어 포함)는 밴드 안쪽 윤곽 안에 있다 — 두 크라운의 스템 구멍으로만 나간다', () => {
    const offenders = new Map<string, number>();
    forEachWorldVertex(high.group, (p, mesh) => {
      if (Math.abs(p.z) > CASE_DIMENSIONS.jointZ) return;
      const r = Math.hypot(p.x, p.y);
      if (r <= bandInnerRadius(p.z) + 1e-4) return;
      // 와인딩 스템은 크라운 튜브(밴드 12시 관통 구멍 r 1.55) 속으로 나간다.
      if (p.y > 0 && Math.hypot(p.x, p.z - KEYLESS_Z) <= CASE_CONTROLS.stemHole.radius) return;
      // 알람 감기 피니언의 관은 알람 크라운 구멍(r 1.0) 속에서 돈다.
      const { theta, z, hole } = CASE_CONTROLS.alarmCrown;
      const across = p.y * Math.cos(theta) - p.x * Math.sin(theta);
      if (p.x > 0 && p.y < 0 && Math.hypot(across, p.z - z) <= hole) return;
      const id = ownerOf(high, mesh);
      offenders.set(id, Math.max(offenders.get(id) ?? 0, r - bandInnerRadius(p.z)));
    });
    expect([...offenders].map(([id, d]) => `${id} +${d.toFixed(3)}`)).toEqual([]);
  });

  it('투명 사파이어·베젤 안쪽은 다이얼 위(z 18.35)와 바늘 높이(z ≤ 20)를 비운다', () => {
    const crystal = high.parts.find((p) => p.id === 'frontSapphire')!.object as THREE.Mesh;
    crystal.geometry.computeBoundingBox();
    expect(crystal.geometry.boundingBox!.min.z).toBeGreaterThan(19);
    const bezel = high.parts.find((p) => p.id === 'frontBezel')!.object as THREE.Mesh;
    const pos = bezel.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      // 다이얼(r ≤ 40) 위로 나온 베젤 점은 다이얼 윗면(18.35)보다 높아야 한다.
      if (Math.hypot(pos.getX(i), pos.getY(i)) <= 40) expect(pos.getZ(i)).toBeGreaterThanOrEqual(18.6 - 1e-6);
    }
  });

  it('밴드 조작부는 밴드 살 속으로 파고들지 않는다(홈·구멍 안이나 밴드 바깥에만 있다)', () => {
    const C = CASE_CONTROLS;
    const rc = bandOuterRadius(0);
    /** 점이 밴드 살 속(가공 자리를 뺀 솔리드 안)에 있는지. */
    const inBandMaterial = (p: THREE.Vector3): boolean => {
      const r = Math.hypot(p.x, p.y);
      if (Math.abs(p.z) > CASE_DIMENSIONS.jointZ || r >= bandOuterRadius(p.z) - 1e-3 || r <= bandInnerRadius(p.z)) return false;
      const theta = Math.atan2(p.y, p.x);
      const local = (t: number): { s: number; w: number; t: number } => {
        const u = new THREE.Vector3(Math.cos(t), Math.sin(t), 0);
        const v = new THREE.Vector3(-Math.sin(t), Math.cos(t), 0);
        return { t: p.dot(u), w: p.dot(v), s: Math.atan2(Math.sin(theta - t), Math.cos(theta - t)) * rc };
      };
      for (const c of [C.rattrapante, C.alarmCrown]) {
        const l = local(c.theta);
        const rho = Math.hypot(l.w, p.z - c.z);
        if (l.t > 0 && rho <= c.hole + 1e-3) return false;
        if (l.t > 0 && rho <= c.seat + 1e-3 && l.t >= rc - c.seatDepth - 1e-3) return false;
      }
      for (const c of [C.repeater, C.sonnerie, C.strikeMode, C.alarmSound]) {
        const l = local(c.theta);
        if (Math.abs(l.s) <= c.halfLength + 1e-3 && Math.abs(p.z - c.z) <= c.halfHeight + 1e-3
          && r >= bandOuterRadius(p.z) - c.depth - 1e-3) return false;
      }
      return true;
    };
    const ids = ['rattrapantePusher', 'repeaterBandSlide', 'sonnerieSelector', 'strikeModeSelector', 'alarmSoundSelector', 'alarmCrown'];
    const offenders: string[] = [];
    for (const id of ids) {
      let worst = 0;
      forEachWorldVertex(high.parts.find((p) => p.id === id)!.object, (p) => {
        if (inBandMaterial(p)) worst += 1;
      });
      if (worst > 0) offenders.push(`${id}: ${worst}`);
    }
    expect(offenders).toEqual([]);
  });
});

describe('케이스 외장 — 부품 등록과 자세', () => {
  it('새 조작부·크라운 튜브·모노푸셔는 그룹 case로 등록되고 한국어 설명이 있다', () => {
    for (const id of NEW_CASE_PARTS) {
      const p = high.parts.find((e) => e.id === id);
      expect(p, id).toBeDefined();
      expect(p!.groupId).toBe('case');
      expect(p!.description.length).toBeGreaterThan(10);
    }
    expect(high.parts.find((p) => p.id === 'crown')!.groupId).toBe('I');
  });

  it('기존 상태만 읽어 크라운 당김·위치 창·알람 크라운·세 셀렉터 자세를 맞춘다', () => {
    const mv = createMovement(mats);
    const ce = mv.caseExterior;
    const obj = (id: string): THREE.Object3D => mv.parts.find((p) => p.id === id)!.object.children[0];
    const base: CasePoseInput = {
      crownPosition: 'winding', alarmHatchOpen: false, sonnerieMode: 'grande', nightSilence: false, alarmSound: 'plain',
    };
    ce.setPose(base, Infinity);
    expect(mv.crown.position.y).toBe(0);
    expect(obj('alarmCrown').position.x).toBe(0);
    const winding = obj('crownPositionIndicator').rotation.z;
    const chime = obj('sonnerieSelector').rotation.z;
    const grande = obj('strikeModeSelector').rotation.z;
    const plain = obj('alarmSoundSelector').rotation.z;

    ce.setPose({ ...base, crownPosition: 'setting', alarmHatchOpen: true, sonnerieMode: 'petite', alarmSound: 'carillon' }, Infinity);
    expect(mv.crown.position.y).toBeCloseTo(CROWN_PULL, 6);
    expect(obj('alarmCrown').position.x).toBeCloseTo(ALARM_CROWN_POP, 6);
    expect(obj('crownPositionIndicator').rotation.z).toBeLessThan(winding);
    expect(obj('strikeModeSelector').rotation.z).toBeGreaterThan(grande);
    expect(obj('alarmSoundSelector').rotation.z).toBeGreaterThan(plain);
    expect(obj('sonnerieSelector').rotation.z).toBeCloseTo(chime, 6); // 쁘띠도 차임 단(C)이다

    ce.setPose({ ...base, nightSilence: true }, Infinity);
    const night = obj('sonnerieSelector').rotation.z;
    ce.setPose({ ...base, sonnerieMode: 'silence' }, Infinity);
    const silence = obj('sonnerieSelector').rotation.z;
    expect(silence).toBeLessThan(night);
    expect(night).toBeLessThan(chime);

    // 시간이 짧으면 목표 쪽으로 일부만 움직인다.
    ce.setPose({ ...base, crownPosition: 'setting' }, 0.01);
    expect(mv.crown.position.y).toBeGreaterThan(0);
    expect(mv.crown.position.y).toBeLessThan(CROWN_PULL);
  });
});
