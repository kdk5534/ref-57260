// Q8a 간섭 감사 코어 — 답을 아는 도형(겹친 상자·맞닿은 상자·상자 속 구·살짝 떨어진 기어 쌍·퇴화 겹침·열린 메시), 기준선 비교, 무브먼트 물리 부품 수를 고정하는 테스트
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement, type PartEntry } from '../src/movement/assembly';
import { createGearGeometry, gearInfo } from '../src/geometry/involuteGear';
import { meshedAngle } from '../src/movement/graph/gearNode';
import {
  Solid, collectSolids, updateSolids, measure, penetration, overlapMax, auditSolids,
  PENETRATION_TOLERANCE, DEPTH_EPSILON, DEPTH_RELATIVE, type Penetration,
} from './interference/audit';
import { MotionLog } from './interference/rules';
import { formatBaseline, parseBaseline, compareBaseline } from './interference/baseline';
import type { Finding } from './interference/run';

const part: PartEntry = {
  id: 'test', object: new THREE.Group(), nameKo: '시험', description: '', explodeOffset: new THREE.Vector3(), groupId: 'A',
};

function solid(id: string, geometry: THREE.BufferGeometry, place: (m: THREE.Mesh) => void = () => undefined): Solid {
  const mesh = new THREE.Mesh(geometry);
  place(mesh);
  mesh.updateMatrixWorld(true);
  const s = new Solid({ id, group: 'A', part, kind: 'mesh', mesh, instance: -1 });
  s.update();
  return s;
}

/** 보고 깊이 d가 참값 t의 하한 추정 범위(t ≥ d ≥ (t − DEPTH_EPSILON) / (1 + DEPTH_RELATIVE))에 드는지. */
function expectDepth(d: number, truth: number, slack = 1e-6): void {
  expect(d).toBeLessThanOrEqual(truth + slack);
  expect(d).toBeGreaterThanOrEqual((truth - DEPTH_EPSILON) / (1 + DEPTH_RELATIVE) - slack);
}

describe('답을 아는 도형', () => {
  const box = (): THREE.BufferGeometry => new THREE.BoxGeometry(2, 2, 2);

  it('0.5mm 겹친 상자: 표면이 가로지르고 깊이 0.5, 위치는 겹친 띠 안이다', () => {
    const a = solid('a', box());
    const b = solid('b', box(), (m) => m.position.set(1.5, 0.3, 0.2));
    const p = penetration(a, b)!;
    expect(p).not.toBeNull();
    expect(p.crossing).toBe(true);
    expect(p.contained).toBeNull();
    expectDepth(p.depth, 0.5);
    expect(p.point[0]).toBeGreaterThanOrEqual(0.5 - 1e-9);
    expect(p.point[0]).toBeLessThanOrEqual(1 + 1e-9);
  });

  it('퇴화 겹침(옆면이 같은 평면인 두 상자, 위아래 면이 판과 같은 높이인 핀)도 횡단 교차 없이 잡는다', () => {
    const a = solid('a', box());
    const b = solid('b', box(), (m) => m.position.set(1.5, 0, 0));
    const p = penetration(a, b)!;
    expect(p.crossing).toBe(false);
    expect(p.contained).toBeNull();
    expectDepth(p.depth, 0.5);
    const slab = solid('slab', new THREE.BoxGeometry(4, 4, 1), (m) => m.position.set(0, 0, -0.5));
    const pin = solid('pin', new THREE.CylinderGeometry(0.8, 0.8, 1, 48), (m) => { m.rotation.x = Math.PI / 2; m.position.z = -0.5; });
    const q = penetration(slab, pin)!;
    expect(q.crossing).toBe(false);
    // 핀 옆면 가운데 높이가 판 위아래 면에서 0.5 떨어져 가장 깊다.
    expectDepth(q.depth, 0.5);
  });

  it('맞닿은 상자(면 전체·면 일부·모서리)와 떨어진 상자는 간섭이 아니다', () => {
    const a = solid('a', box());
    for (const at of [[2, 0, 0], [2, 0.7, -0.3], [2, 2, 0], [2.001, 0, 0]] as const) {
      const b = solid('b', box(), (m) => m.position.set(at[0], at[1], at[2]));
      expect(penetration(a, b), `${at}`).toBeNull();
      const raw = measure(a, b);
      expect(raw === null || raw.depth <= 1e-6, `${at}`).toBe(true);
    }
  });

  it('허용 오차(0.01)보다 얕은 0.005 겹침은 재기는 하되 세지 않는다', () => {
    const a = solid('a', box());
    const b = solid('b', box(), (m) => m.position.set(1.995, 0, 0));
    expect(penetration(a, b)).toBeNull();
    expectDepth(measure(a, b)!.depth, 0.005);
    expect(auditSolids([a, b])).toEqual([]);
    const shallow: Penetration[] = [];
    auditSolids([a, b], { shallow });
    expect(shallow).toHaveLength(1);
  });

  it('상자 속 반지름 0.5 구: 표면이 가로지르지 않아도 묻힘으로 잡고 깊이는 1 − (구면 위 최소 max|좌표|)다', () => {
    const a = solid('a', box());
    const c = [0.1, -0.05, 0.02];
    const b = solid('b', new THREE.SphereGeometry(0.5, 96, 48), (m) => m.position.set(c[0], c[1], c[2]));
    const p = penetration(a, b)!;
    expect(p.crossing).toBe(false);
    expect(p.contained).toBe('b');
    // 상자 속 깊이는 1 − max(|x|,|y|,|z|)다. 구면 위에서 max|좌표|가 가장 작은 값 t는 정육면체 [−t,t]³의 꼭짓점 중
    // 중심에서 가장 먼 것이 구면에 닿을 때라 Σ(t + |c_i|)² = 0.5²를 푼다(c = 0이면 t = 0.5/√3).
    const sa = c.reduce((s, v) => s + Math.abs(v), 0);
    const sq = c.reduce((s, v) => s + v * v, 0);
    const t = (-2 * sa + Math.sqrt(4 * sa * sa - 12 * (sq - 0.25))) / 6;
    const truth = 1 - t;
    expect(p.depth).toBeGreaterThan((truth - DEPTH_EPSILON) / (1 + DEPTH_RELATIVE));
    // 다면체 구는 참 구보다 조금 안쪽(반지름 0.3% 이내)이라 참값이 그만큼 더 클 수 있다.
    expect(p.depth).toBeLessThan(truth + 0.003);
    expect(p.depthAB).toBe(0);
  });

  it('살짝(0.05mm) 떨어진 맞물림 기어 쌍은 간섭이 아니고, 중심거리를 줄이거나 위상을 틀면 잡힌다', () => {
    const m = 0.5;
    const z1 = 20;
    const z2 = 12;
    const geo1 = createGearGeometry({ module: m, teeth: z1, thickness: 1, boreRadius: 0.3 });
    const geo2 = createGearGeometry({ module: m, teeth: z2, thickness: 1, boreRadius: 0.3 });
    const pitch = gearInfo({ module: m, teeth: z1, thickness: 1 }).pitchRadius + gearInfo({ module: m, teeth: z2, thickness: 1 }).pitchRadius;
    const pair = (gap: number, phase: number): [Solid, Solid] => [
      solid('g1', geo1),
      solid('g2', geo2, (mesh) => {
        mesh.position.set(pitch + gap, 0, 0);
        mesh.rotation.z = meshedAngle(0, z1, z2, 0) + phase;
      }),
    ];
    expect(penetration(...pair(0.05, 0))).toBeNull();
    // 중심거리를 0.3mm 줄이면 이끝 틈(0.25m = 0.125mm)을 넘어 이끝이 상대 이뿌리에 0.175mm 박히고 치면도 겹친다.
    const tight = penetration(...pair(-0.3, 0))!;
    expect(tight).not.toBeNull();
    expect(tight.depth).toBeGreaterThan(0.1);
    // 반 피치 틀면 이끝끼리 부딪쳐 이 높이(2.25m)의 상당 부분이 겹친다.
    const clash = penetration(...pair(0.05, Math.PI / z2))!;
    expect(clash).not.toBeNull();
    expect(clash.depth).toBeGreaterThan(0.2);
  });

  it('열린 메시는 표면 교차로만 보고 깊이는 닫힌 쪽으로만 잰다', () => {
    const open = box();
    const index = open.getIndex()!;
    // BoxGeometry는 면마다 삼각형 2개(인덱스 6개)다. 첫 면(+x)을 뜯어낸다.
    open.setIndex(Array.from(index.array).slice(6));
    const a = solid('a', open);
    const b = solid('b', box(), (m) => m.position.set(0.2, 1.5, 0.3));
    expect(a.watertight).toBe(false);
    const p = penetration(a, b)!;
    expect(p.surfaceOnly).toBe(true);
    expect(p.crossing).toBe(true);
    expect(Number.isNaN(p.depthBA)).toBe(true);
    expectDepth(p.depthAB, 0.5);
  });

  it('같은 쌍을 두 번 재면 결과가 같다(결정적)', () => {
    const a = solid('a', new THREE.TorusKnotGeometry(1, 0.3, 64, 12));
    const b = solid('b', new THREE.CylinderGeometry(0.4, 0.4, 3, 24), (m) => m.rotation.set(0.3, 0.2, 0.1));
    const p = penetration(a, b)!;
    const q = penetration(a, b)!;
    expect([p.depth, p.depthAB, p.depthBA, ...p.point]).toEqual([q.depth, q.depthAB, q.depthBA, ...q.point]);
  });

  it('겹친 살의 축 방향 최댓값(나사 생크 규칙이 쓰는 값)', () => {
    const slab = solid('slab', new THREE.BoxGeometry(4, 4, 1), (m) => m.position.set(0, 0, -0.5));
    const axial = (_x: number, _y: number, z: number): number => z;
    // 판(z −1~0)을 관통하는 막대: 겹친 살의 꼭대기는 판 윗면 z = 0이다.
    const through = solid('pin', new THREE.CylinderGeometry(0.2, 0.2, 3, 32), (m) => { m.rotation.x = Math.PI / 2; m.position.z = -0.5; });
    expect(Math.abs(overlapMax(slab, through, axial))).toBeLessThanOrEqual(DEPTH_EPSILON);
    // 판 속에서 끝나는 막대(z −2~−0.5): 꼭대기는 막대 윗면 z = −0.5다.
    const blind = solid('blind', new THREE.CylinderGeometry(0.2, 0.2, 1.5, 32), (m) => { m.rotation.x = Math.PI / 2; m.position.z = -1.25; });
    expect(overlapMax(slab, blind, axial)).toBeCloseTo(-0.5, 2);
    // 떨어진 막대는 겹침이 없다.
    const apart = solid('apart', new THREE.CylinderGeometry(0.2, 0.2, 1, 32), (m) => { m.rotation.x = Math.PI / 2; m.position.z = 1; });
    expect(overlapMax(slab, apart, axial)).toBe(-Infinity);
  });
});

describe('강체 동행 판정', () => {
  it('같은 부모 아래 고정된 두 메시는 부모가 돌아도 한 몸이고, 한쪽만 돌면 아니다', () => {
    const group = new THREE.Group();
    const m1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    const m2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    m2.position.x = 0.8;
    group.add(m1, m2);
    const s1 = new Solid({ id: 's1', group: 'A', part, kind: 'mesh', mesh: m1, instance: -1 });
    const s2 = new Solid({ id: 's2', group: 'A', part, kind: 'mesh', mesh: m2, instance: -1 });
    const log = new MotionLog();
    const snap = (): void => {
      updateSolids([group], [s1, s2]);
      log.record([s1, s2]);
    };
    snap();
    group.rotation.z = 0.7;
    snap();
    expect(log.moved(s1)).toBe(true);
    expect(log.rigid(s1, s2)).toBe(true);
    m2.rotation.z = 0.2;
    snap();
    expect(log.rigid(s1, s2)).toBe(false);
  });
});

describe('기준선 래칫', () => {
  const finding = (a: string, b: string, depth: number, p0: number | null, rule: Finding['rule'] = null): Finding => ({
    a, b, groups: 'A-A', rule, depth, pose: p0 === null ? 'P1' : 'P0', point: [0, 0, 0], p0Depth: p0,
    occurrences: [{ pose: p0 === null ? 'P1' : 'P0', depth, point: [0, 0, 0], contained: null, surfaceOnly: false, rule }],
  });
  const base = parseBaseline(formatBaseline([
    finding('a', 'b', 0.5, 0.5), finding('c', 'd', 0.1, null), finding('e', 'f', 0.05, 0.05), finding('g', 'h', 0.3, 0.3, 'screw-shank'),
  ]));

  it('간섭 쌍만 a·b 순으로 적고 다시 읽는다', () => {
    expect(base.map((r) => `${r.a}|${r.b}|${r.depth}|${r.p0Depth}`)).toEqual(['a|b|0.5|0.5', 'c|d|0.1|null', 'e|f|0.05|0.05']);
  });

  it('새 쌍·허용치를 넘게 깊어진 쌍·사라진 쌍을 가른다', () => {
    const now = [finding('a', 'b', 0.549, 0.549), finding('c', 'd', 0.2, null), finding('x', 'y', 0.02, 0.02)];
    // a|b는 0.5 + max(0.01, 0.05) = 0.55 안이라 봐주고, e|f는 사라졌고, x|y는 새 쌍이다. P0 검사는 P1에만 있는 c|d를 보지 않는다.
    expect(compareBaseline(base, now, 'p0')).toEqual({ added: ['x | y 깊이 0.020'], grown: [], vanished: ['e | f'] });
    expect(compareBaseline(base, now, 'all')).toEqual({ added: ['x | y 깊이 0.020'], grown: ['c | d 0.100 → 0.200'], vanished: ['e | f'] });
  });
});

describe('무브먼트 물리 부품', () => {
  // Q8b: 브릿지 3개와 그 나사 6개가 더해지고 샤통 나사 3개·보석 1개가 빠져 831 → 836이다(내역은 partCount.test).
  // Q8c·Q8d: 천문 브릿지·나사·기둥 11개와 스터드 7개가 더해지고 천문 슬라이스 메시 7개·보석 11개·아버 1개·피벗 나사 2개가
  // 빠져 836 → 834다. Q8f: 타격 층을 다시 짜 834 → 821, Q8g: 캘린더 층을 다시 짜 821 → 822, Q8h: 받침을 더해 949, Q9b: 감는 길을 더해 969,
  // Q9d: 바늘을 돌리는 기어 열을 더해 1513, 야간 캠 구동을 더해 1518, Q9e에서 크로노그래프를 다시 짜 1542, Q9f에서 타격 트레인을 더해 1612다(내역은 partCount.test).
  it('감사 단위가 partCount.test와 같은 1739개이고 id가 모두 다르다', () => {
    const movement = createMovement(createMaterials());
    const solids = collectSolids(movement);
    expect(solids).toHaveLength(1739);
    expect(new Set(solids.map((s) => s.id)).size).toBe(1739);
    expect(PENETRATION_TOLERANCE).toBe(0.01);
  });
});
