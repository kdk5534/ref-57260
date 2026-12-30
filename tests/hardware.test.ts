// 인스턴스 하드웨어 체계의 핵심 규칙(스펙 풀이·중복 제거·그룹 배정·배치·분해·로컬 세트·그룹 솔로) 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement, type PartEntry } from '../src/movement/assembly';
import {
  HardwareRegistry, resolveHardware, plateSeats, jewelSeatZ, CHATON_MIN_RADIUS, CHATON_SCREW_MIN_RADIUS,
  type HardwareItem, type ResolvedHardware,
} from '../src/movement/hardware';
import { CAL_IDS } from '../src/movement/modules/perpetualCalendar';
import { arborJewels, pivotScrews, type HardwareSpec } from '../src/movement/modules/hardware';
import { SCREW_SIZES, CHATON_PROPORTIONS, JEWEL_PROPORTIONS } from '../src/geometry/hardware';
import { GroupSoloController } from '../src/interaction/groupSolo';
import { hardwareName, hardwareDescription } from '../src/i18n/hardware';

type GroupId = PartEntry['groupId'];

function fakePart(id: string, groupId: GroupId = 'A', explode: [number, number, number] = [0, 0, 0]): PartEntry {
  return { id, object: new THREE.Group(), nameKo: id, description: '', explodeOffset: new THREE.Vector3(...explode), groupId };
}

function resolve(specs: HardwareSpec[], ...parts: PartEntry[]): ResolvedHardware[] {
  const byId = new Map(parts.map((p) => [p.id, p]));
  return resolveHardware(specs, (id) => byId.get(id)!);
}

const ofKind = (list: ResolvedHardware[], kind: ResolvedHardware['kind']): ResolvedHardware[] =>
  list.filter((r) => r.kind === kind);

/** 인스턴스의 현재 위치(세트 좌표). */
function instancePosition(item: HardwareItem): THREE.Vector3 {
  const m = new THREE.Matrix4();
  item.mesh.getMatrixAt(item.index, m);
  return new THREE.Vector3().setFromMatrixPosition(m);
}

/** 인스턴스 지오메트리의 +Z가 향하는 방향(세트 좌표). */
function instanceAxis(item: HardwareItem): THREE.Vector3 {
  const m = new THREE.Matrix4();
  item.mesh.getMatrixAt(item.index, m);
  return new THREE.Vector3().setFromMatrixColumn(m, 2).normalize();
}

describe('resolveHardware — 아버와 끝 보석', () => {
  const w = fakePart('w');

  it('아버 스펙 하나는 아버 1개와 양 끝 보석 2개가 된다(위 보석은 +Z, 아래 보석은 −Z를 본다)', () => {
    const out = resolve([{ kind: 'arbor', owner: 'w', x: 1, y: 2, zTop: 3, zBottom: 1, r: 0.8 }], w);
    expect(out.map((r) => r.kind).sort()).toEqual(['arbor', 'jewel', 'jewel']);
    const [arbor] = ofKind(out, 'arbor');
    expect(arbor.position.toArray()).toEqual([1, 2, 2]);
    expect(arbor.length).toBeCloseTo(2, 9);
    const jewels = ofKind(out, 'jewel').sort((a, b) => b.position.z - a.position.z);
    expect(jewels[0].position.toArray()).toEqual([1, 2, 3]);
    expect(jewels[0].axis.toArray()).toEqual([0, 0, 1]);
    expect(jewels[1].position.toArray()).toEqual([1, 2, 1]);
    expect(jewels[1].axis.toArray()).toEqual([0, 0, -1]);
    expect(jewels[0].scale).toBe(0.8);
    expect(jewels[0].diameter).toBeCloseTo(1.6, 9);
  });

  it('zTop·zBottom을 뒤집어 넘겨도 결과가 같다', () => {
    const a = resolve([{ kind: 'arbor', owner: 'w', x: 0, y: 0, zTop: 3, zBottom: 1, r: 0.8 }], w);
    const b = resolve([{ kind: 'arbor', owner: 'w', x: 0, y: 0, zTop: 1, zBottom: 3, r: 0.8 }], w);
    const sig = (list: ResolvedHardware[]): string[] =>
      list.map((r) => `${r.kind}@${r.position.toArray().join(',')}→${r.axis.toArray().join(',')}`).sort();
    expect(sig(b)).toEqual(sig(a));
  });

  it('보석 반지름은 축 길이의 0.9배를 넘지 않는다(얇은 층에서 두 보석이 겹치지 않게)', () => {
    const out = resolve([{ kind: 'arbor', owner: 'w', x: 0, y: 0, zTop: 0.6, zBottom: 0, r: 1.0 }], w);
    for (const j of ofKind(out, 'jewel')) expect(j.scale).toBeCloseTo(0.54, 9);
  });

  it('아버 몸통 반지름은 arborRadius를, 없으면 보석 반지름 × 0.42를 쓴다', () => {
    const auto = resolve([{ kind: 'arbor', owner: 'w', x: 0, y: 0, zTop: 4, zBottom: 0, r: 1.0 }], w);
    expect(ofKind(auto, 'arbor')[0].diameter).toBeCloseTo(0.84, 9);
    const fixed = resolve([{ kind: 'arbor', owner: 'w', x: 0, y: 0, zTop: 4, zBottom: 0, r: 1.0, arborRadius: 0.9 }], w);
    expect(ofKind(fixed, 'arbor')[0].diameter).toBeCloseTo(1.8, 9);
  });

  it('top/bottom이 false면 그 끝에는 보석이 없다', () => {
    const out = resolve([{ kind: 'arbor', owner: 'w', x: 0, y: 0, zTop: 4, zBottom: 0, r: 1.0, bottom: false }], w);
    const jewels = ofKind(out, 'jewel');
    expect(jewels).toHaveLength(1);
    expect(jewels[0].position.z).toBe(4);
  });
});

describe('resolveHardware — 같은 축 아버 병합과 중복 제거', () => {
  const a = fakePart('a', 'B');
  const b = fakePart('b', 'D');

  it('같은 축에서 구간이 겹치는 아버는 하나로 합쳐지고 보석은 합친 구간의 양 끝에만 남는다', () => {
    const out = resolve([
      { kind: 'arbor', owner: 'a', x: 5, y: 5, zTop: 2, zBottom: 0, r: 0.8 },
      { kind: 'arbor', owner: 'b', x: 5, y: 5, zTop: 4, zBottom: 1.5, r: 1.0 },
    ], a, b);
    const arbors = ofKind(out, 'arbor');
    expect(arbors).toHaveLength(1);
    expect(arbors[0].length).toBeCloseTo(4, 9);
    expect(arbors[0].position.z).toBeCloseTo(2, 9);
    // 대표 owner는 입력에서 먼저 나온 스펙, 나머지는 coOwners.
    expect(arbors[0].owner).toBe(a);
    expect(arbors[0].coOwners).toEqual([b]);
    expect(arbors[0].groupId).toBe('B');
    const jewels = ofKind(out, 'jewel').sort((p, q) => q.position.z - p.position.z);
    expect(jewels.map((j) => j.position.z)).toEqual([4, 0]);
    // 반지름은 큰 쪽, 끝 보석의 owner·그룹은 그 끝에 닿아 있던 스펙의 것.
    expect(jewels.map((j) => j.scale)).toEqual([1.0, 1.0]);
    expect(jewels.map((j) => j.owner.id)).toEqual(['b', 'a']);
    expect(jewels.map((j) => j.groupId)).toEqual(['D', 'B']);
  });

  it('끝이 맞닿은 구간도 하나로 합쳐진다', () => {
    const out = resolve([
      { kind: 'arbor', owner: 'a', x: 0, y: 0, zTop: 2, zBottom: 0, r: 0.8 },
      { kind: 'arbor', owner: 'b', x: 0, y: 0, zTop: 4, zBottom: 2, r: 0.8 },
    ], a, b);
    expect(ofKind(out, 'arbor')).toHaveLength(1);
    expect(ofKind(out, 'jewel')).toHaveLength(2);
  });

  it('같은 축이라도 구간이 떨어져 있거나 XY가 다르면 합치지 않는다', () => {
    const apart = resolve([
      { kind: 'arbor', owner: 'a', x: 0, y: 0, zTop: 1, zBottom: 0, r: 0.5 },
      { kind: 'arbor', owner: 'b', x: 0, y: 0, zTop: 3, zBottom: 2, r: 0.5 },
    ], a, b);
    expect(ofKind(apart, 'arbor')).toHaveLength(2);
    expect(ofKind(apart, 'jewel')).toHaveLength(4);
    const beside = resolve([
      { kind: 'arbor', owner: 'a', x: 0, y: 0, zTop: 2, zBottom: 0, r: 0.5 },
      { kind: 'arbor', owner: 'b', x: 0.5, y: 0, zTop: 2, zBottom: 0, r: 0.5 },
    ], a, b);
    expect(ofKind(beside, 'arbor')).toHaveLength(2);
  });

  it('합쳐진 끝에 닿은 스펙이 전부 false일 때만 그 끝 보석이 없다', () => {
    const oneKeeps = resolve([
      { kind: 'arbor', owner: 'a', x: 0, y: 0, zTop: 2, zBottom: 0, r: 0.8, bottom: false },
      { kind: 'arbor', owner: 'b', x: 0, y: 0, zTop: 4, zBottom: 0, r: 0.8 },
    ], a, b);
    expect(ofKind(oneKeeps, 'jewel').map((j) => j.position.z).sort()).toEqual([0, 4]);
    expect(ofKind(oneKeeps, 'jewel').find((j) => j.position.z === 0)!.owner).toBe(b);
    const allOff = resolve([
      { kind: 'arbor', owner: 'a', x: 0, y: 0, zTop: 2, zBottom: 0, r: 0.8, bottom: false },
      { kind: 'arbor', owner: 'b', x: 0, y: 0, zTop: 4, zBottom: 0, r: 0.8, bottom: false },
    ], a, b);
    expect(ofKind(allOff, 'jewel').map((j) => j.position.z)).toEqual([4]);
  });

  it('합쳐진 아버 구간 안에 놓인 단독 보석은 흡수되고, 구간 밖 보석은 남는다', () => {
    const out = resolve([
      { kind: 'arbor', owner: 'a', x: 0, y: 0, zTop: 4, zBottom: 0, r: 0.8 },
      { kind: 'jewel', owner: 'b', x: 0, y: 0, z: 2, r: 0.8 },
      { kind: 'jewel', owner: 'b', x: 0, y: 0, z: 6, r: 0.8 },
    ], a, b);
    expect(ofKind(out, 'jewel').map((j) => j.position.z).sort()).toEqual([0, 4, 6]);
  });

  it('같은 좌표의 보석은 하나만 남는다(먼저 나온 스펙의 owner)', () => {
    const out = resolve([
      { kind: 'jewel', owner: 'a', x: 1, y: 1, z: 1, r: 0.8 },
      { kind: 'jewel', owner: 'b', x: 1, y: 1, z: 1.004, r: 0.8 },
      { kind: 'jewel', owner: 'b', x: 1, y: 1, z: 1.5, r: 0.8 },
    ], a, b);
    const jewels = ofKind(out, 'jewel');
    expect(jewels).toHaveLength(2);
    expect(jewels[0].owner).toBe(a);
  });

  it('같은 좌표·같은 방향의 나사는 하나만 남고, 방향이 다르면 둘 다 남는다', () => {
    const out = resolve([
      { kind: 'screw', owner: 'a', size: 'pivot', x: 1, y: 1, z: 1 },
      { kind: 'screw', owner: 'b', size: 'pivot', x: 1, y: 1, z: 1 },
      { kind: 'screw', owner: 'b', size: 'pivot', x: 1, y: 1, z: 1, back: true },
    ], a, b);
    const screws = ofKind(out, 'screw');
    expect(screws).toHaveLength(2);
    expect(screws.map((s) => s.axis.z)).toEqual([1, -1]);
  });
});

describe('resolveHardware — 그룹 배정', () => {
  it('spec.groupId가 있으면 그 그룹을, 없으면 owner 부품의 그룹을 따른다', () => {
    const p = fakePart('p', 'F');
    const out = resolve([
      { kind: 'screw', owner: 'p', size: 'pivot', x: 0, y: 0, z: 0 },
      { kind: 'screw', owner: 'p', size: 'pivot', x: 1, y: 0, z: 0, groupId: 'base' },
      { kind: 'arbor', owner: 'p', x: 2, y: 0, zTop: 2, zBottom: 0, r: 0.8 },
      { kind: 'pillar', owner: 'p', x: 3, y: 0, zTop: 2, zBottom: 0, r: 0.5 },
    ], p);
    expect(ofKind(out, 'screw').map((s) => s.groupId)).toEqual(['F', 'base']);
    for (const r of [...ofKind(out, 'arbor'), ...ofKind(out, 'jewel'), ...ofKind(out, 'pillar')]) {
      expect(r.groupId, r.kind).toBe('F');
      expect(r.owner).toBe(p);
    }
  });
});

describe('resolveHardware — 보석이 박힌 부품(mount)', () => {
  const wheel = fakePart('wheel', 'A');
  const bridge = fakePart('bridge', 'base');

  it('mount를 주면 보석·샤통·샤통 나사가 그 부품에 박힌 것으로 풀리고, owner와 그룹은 그대로다', () => {
    const out = resolve([
      { kind: 'arbor', owner: 'wheel', x: 0, y: 0, zTop: 4, zBottom: 0, r: 1.5, bottom: { mount: 'bridge' } },
      { kind: 'jewel', owner: 'wheel', x: 9, y: 0, z: 0, r: 1.5, mount: 'bridge' },
    ], wheel, bridge);
    const seated = out.filter((r) => r.kind !== 'arbor' && r.position.z < 1);
    expect(seated.map((r) => r.kind).sort()).toEqual(
      ['chaton', 'chaton', 'jewel', 'jewel', 'screw', 'screw', 'screw', 'screw', 'screw', 'screw'],
    );
    for (const r of seated) {
      expect(r.mount, r.kind).toBe(bridge);
      expect(r.owner, r.kind).toBe(wheel);
      expect(r.groupId, r.kind).toBe('A');
    }
  });

  it('mount를 생략하면 owner에 박힌 것으로 본다', () => {
    const out = resolve([
      { kind: 'arbor', owner: 'wheel', x: 0, y: 0, zTop: 4, zBottom: 0, r: 1.5 },
      { kind: 'screw', owner: 'bridge', size: 'bridge', x: 5, y: 0, z: 0 },
    ], wheel, bridge);
    for (const r of out) expect(r.mount, r.kind).toBe(r.owner);
  });
});

describe('resolveHardware — 샤통과 나사 자리', () => {
  const p = fakePart('p');
  const jewelAt = (r: number, extra: Partial<Extract<HardwareSpec, { kind: 'jewel' }>> = {}): ResolvedHardware[] =>
    resolve([{ kind: 'jewel', owner: 'p', x: 0, y: 0, z: 0, r, ...extra }], p);
  const kinds = (list: ResolvedHardware[]): string => list.map((r) => r.kind).join(',');

  it('샤통은 반지름 1.2mm 이상, 샤통 나사는 1.4mm 이상인 보석에만 붙는다', () => {
    expect(CHATON_MIN_RADIUS).toBe(1.2);
    expect(CHATON_SCREW_MIN_RADIUS).toBe(1.4);
    expect(kinds(jewelAt(1.19))).toBe('jewel');
    expect(kinds(jewelAt(1.2))).toBe('jewel,chaton');
    expect(kinds(jewelAt(1.39))).toBe('jewel,chaton');
    expect(kinds(jewelAt(1.4))).toBe('jewel,chaton,screw,screw,screw');
  });

  it('세팅을 스펙에서 직접 켜고 끌 수 있다', () => {
    expect(kinds(jewelAt(2, { chaton: false }))).toBe('jewel');
    expect(kinds(jewelAt(2, { chatonScrews: false }))).toBe('jewel,chaton');
    expect(kinds(jewelAt(0.8, { chaton: true }))).toBe('jewel,chaton');
    expect(kinds(jewelAt(0.8, { chaton: true, chatonScrews: true }))).toBe('jewel,chaton,screw,screw,screw');
  });

  it('샤통 나사 3개는 샤통 바깥 둘레에 120° 간격으로, 머리 밑면이 샤통 플랜지 높이에 앉는다', () => {
    const r = 2;
    const screws = ofKind(jewelAt(r), 'screw');
    const ringR = CHATON_PROPORTIONS.outerRadius * r + SCREW_SIZES.chaton.shankRadius;
    const angles = screws.map((s) => Math.atan2(s.position.y, s.position.x)).sort((x, y) => x - y);
    for (const s of screws) {
      expect(s.screwSize).toBe('chaton');
      expect(Math.hypot(s.position.x, s.position.y)).toBeCloseTo(ringR, 9);
      expect(s.position.z).toBeCloseTo(CHATON_PROPORTIONS.rimTop * r, 9);
      expect(s.axis.toArray()).toEqual([0, 0, 1]);
      // 머리가 플랜지에 걸친다: 머리 안쪽 끝이 샤통 바깥 지름보다 안에 있다.
      expect(ringR - SCREW_SIZES.chaton.headRadius).toBeLessThan(CHATON_PROPORTIONS.outerRadius * r);
    }
    expect(angles[1] - angles[0]).toBeCloseTo((Math.PI * 2) / 3, 9);
    expect(angles[2] - angles[1]).toBeCloseTo((Math.PI * 2) / 3, 9);
  });

  it('뒤를 보는 보석(back)은 샤통 나사도 뒤쪽 면에 박힌다', () => {
    const screws = ofKind(jewelAt(2, { back: true }), 'screw');
    expect(screws).toHaveLength(3);
    for (const s of screws) {
      expect(s.position.z).toBeCloseTo(-CHATON_PROPORTIONS.rimTop * 2, 9);
      expect(s.axis.z).toBe(-1);
    }
  });

  it('jewelSeatZ는 샤통 바깥 벽이 브릿지 면까지 묻히고 플랜지 윗면은 면보다 올라오게 보석 중심을 잡는다', () => {
    expect(jewelSeatZ(10, 1, 2)).toBeCloseTo(10 - CHATON_PROPORTIONS.seat * 2, 9);
    expect(jewelSeatZ(-10, -1, 2)).toBeCloseTo(-10 + CHATON_PROPORTIONS.seat * 2, 9);
    // 플랜지 윗면이 면과 한 평면이면 겹쳐 깜빡인다.
    expect(CHATON_PROPORTIONS.rimTop).toBeGreaterThan(CHATON_PROPORTIONS.seat);
  });

  it('묻힌 나사(sunk)는 머리 높이의 절반만큼 표면 아래에 앉고, 기본은 표면에 앉는다', () => {
    const h = SCREW_SIZES.plate.headHeight;
    const out = resolve([
      { kind: 'screw', owner: 'p', size: 'plate', x: 0, y: 0, z: 10, sunk: true },
      { kind: 'screw', owner: 'p', size: 'plate', x: 1, y: 0, z: -10, sunk: true, back: true },
      { kind: 'screw', owner: 'p', size: 'plate', x: 2, y: 0, z: 10 },
    ], p);
    expect(out.map((s) => s.position.z)).toEqual([10 - h / 2, -10 + h / 2, 10]);
  });

  it('임의 축(axis)을 주면 그 단위 벡터 방향으로 선다', () => {
    const [s] = resolve([{ kind: 'screw', owner: 'p', size: 'pivot', x: 0, y: 0, z: 0, axis: [0, 2, 0] }], p);
    expect(s.axis.toArray()).toEqual([0, 1, 0]);
  });

  it('분해 뷰에서 축 방향으로 더 빠지는 것은 나사뿐이다', () => {
    const out = resolve([
      { kind: 'screw', owner: 'p', size: 'bridge', x: 0, y: 0, z: 0 },
      { kind: 'arbor', owner: 'p', x: 5, y: 0, zTop: 2, zBottom: 0, r: 1.5 },
      { kind: 'steadyPin', owner: 'p', x: 6, y: 0, z: 0, r: 0.3, length: 1 },
      { kind: 'stud', owner: 'p', x: 7, y: 0, z: 0, r: 0.4, height: 1 },
      { kind: 'washer', owner: 'p', x: 8, y: 0, z: 0, rInner: 0.3, rOuter: 0.6, thickness: 0.1 },
    ], p);
    const bridge = SCREW_SIZES.bridge;
    for (const r of out) {
      if (r.kind === 'screw' && r.screwSize === 'bridge') {
        expect(r.pullOut).toBeCloseTo(1.5 * (bridge.headHeight + bridge.length), 9);
      } else if (r.kind !== 'screw') {
        expect(r.pullOut, r.kind).toBe(0);
      }
    }
  });
});

describe('plateSeats — 판에 파는 자리', () => {
  const wheel = fakePart('wheel', 'A');
  const bridge = fakePart('bridge', 'base');

  it('판에 mount된 보석은 스톤(샤통이 있으면 샤통) 지름의 자리가 되고, 바닥은 스톤 밑면이다', () => {
    const out = resolve([
      // 아버 아래 끝이 브릿지 아랫면(z 0 − 1)에서 0.1r 안쪽에 박힌다. 아버 몸통이 구멍을 지난다.
      { kind: 'arbor', owner: 'wheel', x: 3, y: 4, zTop: 6, zBottom: -0.85, r: 1.5, arborRadius: 1.2, bottom: { mount: 'bridge' } },
      // 윗면에 박힌 작은 보석(샤통 없음). 이 축에는 아버가 없다.
      { kind: 'jewel', owner: 'wheel', x: -5, y: 0, z: 0.9, r: 1.0, mount: 'bridge' },
      // 다른 부품에 박힌 보석은 이 판의 자리가 아니다.
      { kind: 'jewel', owner: 'wheel', x: 9, y: 9, z: 0.9, r: 1.0 },
    ], wheel, bridge);
    const seats = plateSeats(out, 'bridge', 0).sort((a, b) => a.x - b.x);
    expect(seats).toHaveLength(2);
    const [small, big] = seats;
    expect(small).toMatchObject({ x: -5, y: 0, side: 1 });
    expect(small.radius).toBeCloseTo(1.0 + 0.02, 9);
    expect(small.floor).toBeCloseTo(0.9 - JEWEL_PROPORTIONS.halfThickness, 9);
    expect(small.holeRadius).toBeCloseTo(0.62, 9);
    expect(big).toMatchObject({ x: 3, y: 4, side: -1 });
    expect(big.radius).toBeCloseTo(CHATON_PROPORTIONS.outerRadius * 1.5 + 0.02, 9);
    expect(big.floor).toBeCloseTo(-0.85 + JEWEL_PROPORTIONS.halfThickness * 1.5, 9);
    // 구멍은 아버 몸통(1.2)이 지나갈 만큼 넓고, 스톤(1.5)보다 좁아 바닥이 남는다.
    expect(big.holeRadius).toBeCloseTo(1.3, 9);
    expect(big.holeRadius).toBeLessThan(1.5);
  });

  it('판이 owner인 묻힌 나사는 머리 지름의 자리가 되고, 묻히지 않은 나사는 자리가 없다', () => {
    const out = resolve([
      { kind: 'screw', owner: 'bridge', size: 'bridge', x: 1, y: 2, z: 5, sunk: true },
      { kind: 'screw', owner: 'bridge', size: 'plate', x: 3, y: 2, z: 3, sunk: true, back: true },
      { kind: 'screw', owner: 'bridge', size: 'bridge', x: 5, y: 2, z: 5 },
      { kind: 'screw', owner: 'wheel', size: 'bridge', x: 7, y: 2, z: 5, sunk: true },
    ], wheel, bridge);
    const seats = plateSeats(out, 'bridge', 4).sort((a, b) => a.x - b.x);
    expect(seats).toHaveLength(2);
    expect(seats[0]).toMatchObject({ x: 1, y: 2, side: 1 });
    expect(seats[0].radius).toBeCloseTo(SCREW_SIZES.bridge.headRadius + 0.02, 9);
    expect(seats[0].floor).toBeCloseTo(1 - SCREW_SIZES.bridge.headHeight / 2, 9);
    expect(seats[0].holeRadius).toBeCloseTo(SCREW_SIZES.bridge.shankRadius + 0.02, 9);
    expect(seats[1]).toMatchObject({ x: 3, y: 2, side: -1 });
    expect(seats[1].floor).toBeCloseTo(-1 + SCREW_SIZES.plate.headHeight / 2, 9);
  });
});

describe('모듈 배치 헬퍼', () => {
  it('arborJewels는 축마다 owner id를 단 아버 스펙을 만든다', () => {
    const specs = arborJewels({ wheelA: { x: 1, y: 2 }, wheelB: { x: 3, y: 4 } }, 5, 3, { r: 0.7 });
    expect(specs).toEqual([
      { kind: 'arbor', owner: 'wheelA', x: 1, y: 2, zTop: 5, zBottom: 3, r: 0.7, arborRadius: undefined },
      { kind: 'arbor', owner: 'wheelB', x: 3, y: 4, zTop: 5, zBottom: 3, r: 0.7, arborRadius: undefined },
    ]);
  });

  it('pivotScrews는 부품 원점의 바깥면에 피벗 나사를 하나씩 놓고, 없는 부품이면 던진다', () => {
    const lever = fakePart('lever', 'F');
    lever.object.position.set(3, 4, -6);
    expect(pivotScrews([lever], ['lever'], 0.25)).toEqual([
      { kind: 'screw', owner: 'lever', size: 'pivot', x: 3, y: 4, z: -5.75, back: false },
    ]);
    expect(pivotScrews([lever], ['lever'], 0.25, true)[0]).toMatchObject({ z: -6.25, back: true });
    expect(() => pivotScrews([lever], ['nope'], 0.25)).toThrow();
  });
});

describe('HardwareRegistry — 배치와 분해', () => {
  const mats = createMaterials();

  it('owner id에 해당하는 부품이 없으면 build가 던진다', () => {
    const reg = new HardwareRegistry(mats);
    reg.add({ kind: 'screw', owner: 'ghost', size: 'pivot', x: 0, y: 0, z: 0 });
    expect(() => reg.build([fakePart('real')])).toThrow(/ghost/);
  });

  it('종류·형상·재질·그룹이 같은 인스턴스끼리 InstancedMesh 하나로 묶인다(인스턴스 1개 = 부품 1개)', () => {
    const base = fakePart('bridge', 'base');
    const f = fakePart('leverF', 'F');
    const g = fakePart('leverG', 'G');
    const reg = new HardwareRegistry(mats);
    for (let i = 0; i < 3; i++) reg.add({ kind: 'screw', owner: 'bridge', size: 'bridge', x: i, y: 0, z: 0 });
    for (let i = 0; i < 2; i++) reg.add({ kind: 'screw', owner: 'leverF', size: 'pivot', x: i, y: 5, z: 0 });
    reg.add({ kind: 'screw', owner: 'leverG', size: 'pivot', x: 0, y: 9, z: 0 });
    reg.build([base, f, g]);

    expect(reg.batches.map((b) => `${b.kind}:${b.groupId}:${b.mesh.count}`).sort())
      .toEqual(['screw:F:2', 'screw:G:1', 'screw:base:3']);
    expect(reg.items).toHaveLength(6);
    for (const batch of reg.batches) {
      expect(batch.mesh.parent).toBe(reg.staticSet.group);
      expect(batch.mesh.name).toBe(`hardware:${batch.kind}:${batch.groupId}`);
    }
    // 같은 형상은 그룹이 달라도 지오메트리를 공유한다.
    const pivotBatches = reg.batches.filter((b) => b.groupId !== 'base');
    expect(pivotBatches[0].mesh.geometry).toBe(pivotBatches[1].mesh.geometry);
    // 레이캐스트 결과(object, instanceId)로 인스턴스를 되찾는다.
    for (const item of reg.items) {
      expect(reg.itemAt(item.mesh, item.index)).toBe(item);
      expect(item.groupId).toBe(reg.batches.find((b) => b.mesh === item.mesh)!.groupId);
    }
    expect(reg.itemAt(reg.items[0].mesh, undefined)).toBeUndefined();
    expect(reg.itemAt(new THREE.Mesh(), 0)).toBeUndefined();
  });

  it('정적 세트의 하드웨어는 owner 부품의 분해 이동을 따라가고, 나사는 자기 축으로 더 빠진다', () => {
    const owner = fakePart('bridge', 'base', [2, -3, 10]);
    const reg = new HardwareRegistry(mats);
    reg.add(
      { kind: 'screw', owner: 'bridge', size: 'bridge', x: 1, y: 1, z: 5, back: true },
      { kind: 'steadyPin', owner: 'bridge', x: 4, y: 1, z: 5, r: 0.3, length: 1 },
    );
    reg.build([owner]);
    const screw = reg.items.find((i) => i.kind === 'screw')!;
    const pin = reg.items.find((i) => i.kind === 'steadyPin')!;
    const pull = 1.5 * (SCREW_SIZES.bridge.headHeight + SCREW_SIZES.bridge.length);

    reg.setExplode(0.5);
    expect(instancePosition(pin).toArray()).toEqual([4 + 1, 1 - 1.5, 5 + 5]);
    const s = instancePosition(screw);
    // 인스턴스 행렬은 Float32라 소수 다섯 자리까지만 본다.
    expect(s.x).toBeCloseTo(1 + 1, 5);
    expect(s.y).toBeCloseTo(1 - 1.5, 5);
    expect(s.z).toBeCloseTo(5 + 5 - pull * 0.5, 5);

    reg.setExplode(0);
    expect(instancePosition(pin).toArray()).toEqual([4, 1, 5]);
    expect(instancePosition(screw).toArray()).toEqual([1, 1, 5]);
  });

  it('다른 부품에 박힌 보석(mount)은 분해 뷰에서 owner가 아니라 박힌 부품을 따라간다', () => {
    const wheel = fakePart('wheel', 'A', [0, 0, 8]);
    const bridge = fakePart('bridge', 'base', [5, 0, -20]);
    const reg = new HardwareRegistry(mats);
    reg.add({ kind: 'jewel', owner: 'wheel', x: 1, y: 2, z: 3, r: 0.8, mount: 'bridge' });
    reg.build([wheel, bridge]);
    const [jewel] = reg.items;
    expect(jewel.owner).toBe(wheel);
    expect(jewel.mount).toBe(bridge);
    reg.setExplode(1);
    expect(instancePosition(jewel).toArray()).toEqual([1 + 5, 2, 3 - 20]);
  });

  it('로컬 세트는 움직이는 부모에 붙어 부모를 따라가고, 분해 시에는 나사 빠짐만 더한다', () => {
    const cage = fakePart('cage', 'A', [0, 0, 20]);
    const reg = new HardwareRegistry(mats);
    const local = reg.localSet(cage.object);
    local.add(
      { kind: 'screw', owner: 'cage', size: 'pivot', x: 3, y: 0, z: 1 },
      { kind: 'jewel', owner: 'cage', x: 0, y: 0, z: 1, r: 0.6 },
    );
    reg.build([cage]);

    expect(local.group.parent).toBe(cage.object);
    expect(reg.staticSet.group.children).toHaveLength(0);
    expect(reg.items).toHaveLength(2);
    const screw = reg.items.find((i) => i.kind === 'screw')!;
    const jewel = reg.items.find((i) => i.kind === 'jewel')!;
    expect(screw.mesh.parent).toBe(local.group);

    // 부모가 돌면 인스턴스의 월드 위치도 함께 돈다(인스턴스 행렬은 부모 로컬 좌표다).
    cage.object.rotation.z = Math.PI / 2;
    cage.object.position.set(10, 0, 0);
    cage.object.updateMatrixWorld(true);
    const world = instancePosition(screw).applyMatrix4(screw.mesh.matrixWorld);
    expect(world.x).toBeCloseTo(10, 9);
    expect(world.y).toBeCloseTo(3, 9);
    expect(world.z).toBeCloseTo(1, 9);

    // 부모(부품)가 분해 이동을 이미 하므로 owner 이동은 더하지 않는다.
    reg.setExplode(1);
    expect(instancePosition(jewel).toArray()).toEqual([0, 0, 1]);
    const pull = 1.5 * (SCREW_SIZES.pivot.headHeight + SCREW_SIZES.pivot.length);
    expect(instancePosition(screw).z).toBeCloseTo(1 + pull, 5);
    expect(instancePosition(screw).x).toBeCloseTo(3, 5);
  });

  it('그룹 솔로는 하드웨어를 부품이 아니라 배치의 그룹으로 고스트 처리한다(로컬 세트 포함)', () => {
    const cage = fakePart('cage', 'A');
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats.cage);
    cage.object.add(body);
    const reg = new HardwareRegistry(mats);
    reg.localSet(cage.object).add({ kind: 'jewel', owner: 'cage', x: 0, y: 0, z: 1, r: 0.6, groupId: 'F' });
    reg.add({ kind: 'screw', owner: 'cage', size: 'pivot', x: 0, y: 0, z: 0 });
    reg.build([cage]);
    const jewelMesh = reg.batches.find((b) => b.kind === 'jewel')!.mesh;
    const screwMesh = reg.batches.find((b) => b.kind === 'screw')!.mesh;
    const solo = new GroupSoloController([cage], reg);
    const opacity = (m: THREE.Mesh): number => (m.material as THREE.Material).opacity;

    solo.setSelection('F');
    expect(opacity(body)).toBeCloseTo(0.05, 9);
    expect(jewelMesh.material).toBe(mats.ruby);
    expect(opacity(screwMesh)).toBeCloseTo(0.05, 9);

    solo.setSelection('A');
    expect(body.material).toBe(mats.cage);
    expect(opacity(jewelMesh)).toBeCloseTo(0.05, 9);
    expect(screwMesh.material).toBe(mats.polishedSteel);

    solo.setSelection('all');
    expect(jewelMesh.material).toBe(mats.ruby);
    expect(screwMesh.material).toBe(mats.polishedSteel);
  });

  it('둘레 세그먼트 수를 줄이면(low 품질) 인스턴스 수는 그대로이고 삼각형만 줄어든다', () => {
    const tris = (segments: number): { n: number; tris: number } => {
      const reg = new HardwareRegistry(mats, segments);
      reg.add(
        { kind: 'screw', owner: 'p', size: 'plate', x: 0, y: 0, z: 0 },
        { kind: 'arbor', owner: 'p', x: 5, y: 0, zTop: 3, zBottom: 0, r: 1.5 },
      );
      reg.build([fakePart('p')]);
      const total = reg.batches.reduce(
        (sum, b) => sum + (b.mesh.geometry.getAttribute('position').count / 3) * b.mesh.count, 0,
      );
      return { n: reg.items.length, tris: total };
    };
    const high = tris(24);
    const low = tris(10);
    expect(low.n).toBe(high.n);
    expect(low.tris).toBeLessThan(high.tris * 0.6);
  });
});

describe('무브먼트의 하드웨어 배치', () => {
  const mats = createMaterials();
  const movement = createMovement(mats);
  const { hardware } = movement;
  movement.group.updateMatrixWorld(true);
  const at = (item: HardwareItem): string => instancePosition(item).toArray().map((v) => v.toFixed(2)).join(',');

  it('모든 인스턴스의 owner가 부품 목록에 있고, 그룹이 자기 배치의 그룹과 같다', () => {
    const partSet = new Set(movement.parts);
    const groupOfMesh = new Map(hardware.batches.map((b) => [b.mesh as THREE.Object3D, b.groupId]));
    expect(hardware.items.length).toBeGreaterThan(0);
    for (const item of hardware.items) {
      expect(partSet.has(item.owner), item.owner.id).toBe(true);
      for (const co of item.coOwners) expect(partSet.has(co), co.id).toBe(true);
      expect(groupOfMesh.get(item.mesh)).toBe(item.groupId);
    }
  });

  it('같은 좌표에 보석이 둘 이상 놓이지 않고, 같은 축에서 구간이 겹치는 아버가 없다', () => {
    const jewelSpots = hardware.items.filter((i) => i.kind === 'jewel').map(at);
    expect(new Set(jewelSpots).size).toBe(jewelSpots.length);

    const arbors = hardware.items.filter((i) => i.kind === 'arbor').map((i) => {
      const p = instancePosition(i);
      return { key: `${p.x.toFixed(2)},${p.y.toFixed(2)}`, lo: p.z - i.length / 2, hi: p.z + i.length / 2, id: i.owner.id };
    });
    const clashes: string[] = [];
    for (let i = 0; i < arbors.length; i++) {
      for (let j = i + 1; j < arbors.length; j++) {
        const a = arbors[i];
        const b = arbors[j];
        if (a.key === b.key && a.lo < b.hi - 1e-6 && b.lo < a.hi - 1e-6) clashes.push(`${a.id}↔${b.id}`);
      }
    }
    expect(clashes).toEqual([]);
  });

  it('샤통은 반지름 1.2mm 이상인 보석에만, 그 보석 전부에 붙는다', () => {
    const big = hardware.items.filter((i) => i.kind === 'jewel' && i.diameter >= 2 * CHATON_MIN_RADIUS - 1e-9).map(at).sort();
    const chatons = hardware.items.filter((i) => i.kind === 'chaton').map(at).sort();
    expect(chatons.length).toBeGreaterThan(0);
    expect(chatons).toEqual(big);
  });

  it('플레이트·브릿지 나사는 owner에 파인 카운터싱크에 머리 절반이 묻혀 앉는다', () => {
    const raycaster = new THREE.Raycaster();
    const offenders: string[] = [];
    const screws = hardware.items.filter((i) => i.screwSize === 'plate' || i.screwSize === 'bridge' || i.screwSize === 'thickBridge');
    // 플레이트 16 + 브릿지 22 + 고정 크라운 휠을 투르비용 코크에 매다는 브릿지 나사 2
    // Q8b: 센터 휠 브릿지 2·알람 브릿지 2·투르비용 뒤 코크 2가 더해져 브릿지 나사가 16 → 22다.
    // Q8c: 천문 브릿지 나사 5가 더해져 22 → 27이다.
    // Q8h: 새 브릿지 7개의 나사 26이 더해지고, 투르비용 코크·알람 브릿지가 2곳씩, 크로노·타격·트레인·배럴 브릿지의 나사 자리도
    // 기둥을 따라 다시 잡혀 59다. 두께 1.7이 넘는 브릿지 셋은 긴 나사(thickBridge 11)로 기둥까지 닿는다.
    // Q9d: 3시 바늘 핀을 받치는 핸드 코크의 나사 1이 더해져 60이다.
    // Q9f: 해머 브릿지의 나사 3이 더해져 63이다.
    expect(screws.length).toBe(16 + 63 + 2 + 1);
    for (const item of screws) {
      const dims = SCREW_SIZES[item.screwSize!];
      const axis = instanceAxis(item);
      // 머리 밑면 중심에서 머리 높이의 절반만큼 올라간 곳이 owner의 표면이다.
      const surface = instancePosition(item).addScaledVector(axis, dims.headHeight / 2);
      const u = new THREE.Vector3(1, 0, 0);
      const v = new THREE.Vector3().crossVectors(axis, u);
      /** 표면 위 3mm에서 축을 따라 내려다본 owner까지의 거리(없으면 null). */
      const depthAt = (du: number, dv: number): number | null => {
        const origin = surface.clone().addScaledVector(u, du).addScaledVector(v, dv).addScaledVector(axis, 3);
        raycaster.set(origin, axis.clone().negate());
        const hit = raycaster.intersectObject(item.owner.object, true)[0];
        return hit ? hit.distance - 3 : null;
      };
      const report = (what: string, got: number | null): void => {
        offenders.push(`${item.owner.id}@${at(item)} ${what}: ${got === null ? '빗나감' : got.toFixed(3)}`);
      };
      // 가운데는 축부가 지나는 관통 구멍이다.
      const center = depthAt(0, 0);
      if (center !== null) report('가운데(구멍이어야 한다)', center);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        // 머리 밑(축부 구멍 밖 ~ 머리 가장자리)은 살이 비어 있고, 머리 높이의 절반 깊이에 바닥이 남아 있다.
        const under = (dims.shankRadius + dims.headRadius) / 2;
        const floor = depthAt(under * Math.cos(a), under * Math.sin(a));
        if (floor === null || Math.abs(floor - dims.headHeight / 2) > 0.02) report('자리 바닥', floor);
        // 자리 둘레에는 표면이 그대로 남아 있다(자리가 가장자리 모따기와 겹치지 않는다).
        const around = dims.headRadius + 0.12;
        const face = depthAt(around * Math.cos(a), around * Math.sin(a));
        if (face === null || Math.abs(face) > 0.02) report('자리 둘레 면', face);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('브릿지에 박힌 보석·샤통은 그 브릿지에 파인 자리에 앉고, 자리 바닥에는 피벗 구멍만 뚫려 있다', () => {
    const raycaster = new THREE.Raycaster();
    const offenders: string[] = [];
    const seated = hardware.items.filter((i) => i.kind === 'jewel' && i.mount !== i.owner);
    const studs = hardware.items.filter((i) => i.kind === 'stud');
    // 트레인 브릿지 5(센터·3번·4번 아래 끝, 크로노 전달 휠 A·C 위 끝) + 센터 휠 브릿지 2(센터·3번 위 끝)
    // + 투르비용 코크 2(4번 위 끝·케이지 앞 피벗) + 투르비용 뒤 코크 1(케이지 뒤 피벗) + 배럴 브릿지 6(배럴 2·표시 휠 3·문 디스크 1)
    // + 타격 브릿지 1 + 알람 브릿지 1 + 크로노그래프 브릿지 3 + 뒤 플레이트 3(크로노 구동 휠·전달 휠 A·C 아래 끝)
    // Q8b: 고잉 트레인을 다시 놓으며 받침 없이 떠 있던 끝(센터·3번·4번 위, 케이지 뒤, 알람 배럴, 크로노 전달 축)에
    // 브릿지·코크·플레이트 자리를 줘 15 → 24다.
    // Q8c·Q8d: 천문 축 11개를 뒤 플레이트(위 끝 10)·천문 브릿지(아래 끝 11)·앞 플레이트(문 전달 아버 위 끝 1)에 걸고,
    // 크로노 축 8개(센터·클러치·구동·시 스타·분 스타·주 랙·스플릿 랙·전달 휠 D)의 아래 끝을 뒤 플레이트 자리에 앉혀 24 → 54다.
    // Q8e: 세팅 휠 2의 아래 끝을 앞 플레이트 자리에 앉혀 55다.
    // Q8f: 센터 아버가 센터 휠 브릿지를 지나 올라가며 그 자리 보석이 빠지고(−1), 알람 트레인 3축의 아래 끝을 알람 브릿지에(+3),
    // 파워리저브 차동 3축과 알람 세팅 디스크의 아래 끝을 배럴 브릿지에(+4) 앉혀 61이다.
    // Q8g: 캘린더 축과 표시 휠 축, 문 아이들러 3개를 배럴 브릿지 윗면(+8)과 앞 플레이트(+9)에 앉혀 78이다.
    // Q8h: 배럴 두 개의 아래 끝을 크로노그래프 브릿지에 앉히고, 리피터·소네리·크로노·알람·문 아이들러 축을 새 브릿지 7개로 옮겼다. 94다.
    // Q9d: 바늘 열로 뽑아낸 축은 브릿지·플레이트의 구멍을 지나가 그 끝의 보석이 빠지고, 문 아이들러 3축이 없어져 82다.
    // Q9d②: 뒤 플레이트에서 천문 브릿지를 지나 나가는 시간방정식 팔로워 아버의 보석이 더해져 83이다.
    // Q9d②: 파워리저브 차동 셋이 배럴 브릿지를 떠나 고정 스터드에서 돌고(−3), 소네리 모드 캠·알람 거버너·알람 배럴 휠의 아버가
    // 브릿지의 구멍을 지나 올라가 77이다.
    // Q9d③: 야간 캠이 소네리 앞 브릿지를 떠나 앞 플레이트의 스터드에서 돌아 76이다.
    // Q9e: 크로노 구동 휠이 고정 스터드에서 돌고, 클러치 휠의 축이 캐리어의 스터드가 되어 74다.
    // Q9f: 해머의 세로 아버와 타격 트레인의 축이 뒤 플레이트와 브릿지의 보석에 서서 83이고, 알람 릴리즈 레버와 드럼의 긴 아버가 더해져 85, 알람 세팅 디스크가 빠져 84, 48개월 캠의 축이 빠져 82다.
    // 히브리력의 핑거·월·짝·감속 축이 앞 플레이트와 배럴 브릿지의 보석에 서서 86이고, 타격·알람 배럴의 보석이 빠져 84다.
    // Q12d: 알람 전용 공의 해머가 두 브릿지의 보석 사이에 서서 86이다.
    expect(seated.length).toBe(86);
    for (const item of seated) {
      const c = instancePosition(item);
      const r = item.diameter / 2;
      const chaton = hardware.items.some((i) => i.kind === 'chaton' && instancePosition(i).distanceTo(c) < 1e-6);
      const outer = chaton ? CHATON_PROPORTIONS.outerRadius * r : r;
      const plate = item.mount.object as THREE.Mesh;
      plate.geometry.computeBoundingBox();
      // 보석은 판 중심면에서 자기 쪽 면에 박힌다.
      const side = c.z > plate.position.z ? 1 : -1;
      const faceZ = plate.position.z + side * plate.geometry.boundingBox!.max.z;
      /** 그 면 밖 3mm에서 판을 내려다봤을 때 처음 닿는 z(없으면 null). */
      const hitZ = (rho: number, a: number): number | null => {
        raycaster.set(
          new THREE.Vector3(c.x + rho * Math.cos(a), c.y + rho * Math.sin(a), faceZ + side * 3),
          new THREE.Vector3(0, 0, -side),
        );
        const hit = raycaster.intersectObject(plate, false)[0];
        return hit ? hit.point.z : null;
      };
      const report = (what: string, got: number | null): void => {
        offenders.push(`${item.mount.id}←${item.owner.id} ${what}: ${got === null ? '빗나감' : got.toFixed(3)}`);
      };
      const center = hitZ(0, 0);
      // 같은 판의 반대 면에 같은 XY로 앉은 보석이나 그 면에 박힌 스터드(Q8h)가 있으면 두 자리 사이가 막혀 있어야 한다(Q8g).
      const blind = [...seated.filter((o) => o.mount === item.mount && o !== item), ...studs].some((o) => (
        Math.hypot(instancePosition(o).x - c.x, instancePosition(o).y - c.y) < r + o.diameter / 2
        && Math.abs(instancePosition(o).z - (2 * plate.position.z - faceZ)) < 0.5));
      if (blind !== (center !== null)) report(blind ? '가운데(막혀 있어야 한다)' : '가운데(피벗 구멍이어야 한다)', center);
      // 스톤 밑면이 닿는 높이. 자리의 살은 여기까지 비어 있고 바닥은 남아 있다.
      const floorZ = c.z - side * JEWEL_PROPORTIONS.halfThickness * r;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const floor = hitZ(outer * 0.9, a);
        if (floor === null || Math.abs(floor - floorZ) > 0.02) report(`자리 바닥(${floorZ.toFixed(3)})`, floor);
        // Q9f: 해머 아버 셋은 1.76mm 간격이라 이웃 자리의 모따기에 떨어지는 점은 재지 않는다.
        const [px, py] = [c.x + (outer + 0.15) * Math.cos(a), c.y + (outer + 0.15) * Math.sin(a)];
        if (seated.some((o) => o !== item && o.mount === item.mount && Math.abs(instancePosition(o).z - c.z) < 0.5
          && Math.hypot(instancePosition(o).x - px, instancePosition(o).y - py) < o.diameter / 2 + 0.1)) continue;
        const face = hitZ(outer + 0.15, a);
        if (face === null || Math.abs(face - faceZ) > 0.02) report(`자리 둘레 면(${faceZ.toFixed(3)})`, face);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('피벗 나사 머리 밑 고리 전체에 owner 부품의 살(피벗 눈)이 있다', () => {
    const raycaster = new THREE.Raycaster();
    const offenders: string[] = [];
    const screws = hardware.items.filter((i) => i.screwSize === 'pivot');
    expect(screws.length).toBeGreaterThan(30);
    const dims = SCREW_SIZES.pivot;
    const capBores = new Map<string, number>(['chronoDrivingWheel', 'crownWheel', 'intermediateWindingWheel', 'strikingWindingWheel2', 'settingIdler', 'crownPositionLever', 'sonnerieNightCam', 'strikeTransferA', 'strikeTransferB', 'strikeTransferC',
      'repeaterHourRack', 'repeaterQuarterRack', 'repeaterMinuteRack', 'repeaterSlide', 'repeaterTriggerLever', 'sonnerieModeLever',
      'alarmDrumIdlerA', 'alarmDrumIdlerB', 'alarmDrumIdlerC']
      .map((id) => {
        // 랙은 매단 그룹 안에 판이 들어 있다.
        const { object } = movement.parts.find((p) => p.id === id)!;
        const plate = object instanceof THREE.Mesh ? object : object.getObjectByProperty('isMesh', true) as THREE.Mesh;
        return [id, plate.geometry.userData.boreRadius as number];
      }));
    // Q9d②: 날짜 레버는 여러 메시를 묶은 부품이라 몸통에서 보어를 읽는다.
    capBores.set('dateLever', (movement.perpetualCalendar.objects[CAL_IDS.dateLever].children[0] as THREE.Mesh).geometry.userData.boreRadius as number);
    for (const item of screws) {
      const axis = instanceAxis(item);
      const surface = instancePosition(item);
      // Q8h: 도는 휠을 고정 축에 잡는 캡 나사는 머리가 스터드 끝에 앉고, 휠이 돌 틈을 휠과의 사이에 둔다.
      const onStud = hardware.items.some((i) => i.kind === 'stud' && i.owner === item.owner
        && instancePosition(i).addScaledVector(instanceAxis(i), i.length).distanceTo(surface) < 1e-3);
      if (onStud) {
        const bore = capBores.get(item.owner.id);
        if (bore === undefined || bore >= dims.headRadius) offenders.push(`${item.owner.id}: 캡 나사 머리가 보어 ${bore}를 덮지 못한다`);
        continue;
      }
      // 해머 피벗 나사는 축이 누워 있다 — 축에 수직인 기준을 고른다.
      const u = Math.abs(axis.z) > 0.5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      const v = new THREE.Vector3().crossVectors(axis, u);
      // 가운데는 축부가 지나는 피벗 구멍이다. 머리 밑면이 닿는 고리(구멍 밖 ~ 머리 가장자리)를 두 바퀴로 본다.
      const probes: Array<[number, number]> = [];
      for (const r of [(dims.shankRadius + dims.headRadius) / 2, dims.headRadius]) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          probes.push([r * Math.cos(a), r * Math.sin(a)]);
        }
      }
      for (const [du, dv] of probes) {
        // 해머는 3.3mm 간격으로 나란히 서 있다 — 옆 해머 속에서 출발하지 않게 1mm 위에서 쏜다.
        const origin = surface.clone().addScaledVector(u, du).addScaledVector(v, dv).addScaledVector(axis, 1);
        raycaster.set(origin, axis.clone().negate());
        const hit = raycaster.intersectObject(item.owner.object, true)[0];
        if (!hit || Math.abs(hit.distance - 1) > 0.02) {
          offenders.push(`${item.owner.id}@${at(item)} (${du.toFixed(2)},${dv.toFixed(2)}): ${hit ? hit.distance.toFixed(3) : '빗나감'}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('아버에 얹힌 휠·피니언·판재 부품의 보어가 아버 몸통에 겹치지도 헐겁지도 않게 맞는다', () => {
    // 아버에 끼우지 않는 고리. 보어가 다른 부품의 바깥을 돈다.
    const rings = new Map<string, string>([
      ['hourWheel', '캐논 피니언 이끝 바깥을 도는 아워 휠'],
      ['monthTransferFinger', '날짜 스타와 함께 센터 튜브 바깥을 도는 월 이송 핑거(Q8g)'],
      ['monthEndTooth', '날짜 스타와 함께 센터 튜브 바깥을 도는 월말 이(Q9f)'],
      ['barrelWheelA', '드럼에 붙어 배럴 아버의 보스 바깥을 도는 배럴 휠(Q8h: 아버가 아래 받침까지 내려간다)'],
      ['barrelWheelB', '드럼에 붙어 배럴 아버의 보스 바깥을 도는 배럴 휠(Q8h)'],
      ['chronoSplitSnail', '메인 아버 둘레를 도는 스플릿 휠의 관에 끼운 스플릿 스네일(Q9e)'],
      ['frontChronoStateDisc', '크로노 상태 관통축의 끝에 박힌 관에 끼운 디스크(Q12f)'],
      ['chronoIsolatorRing', '스플릿 휠의 기둥 셋이 안에서 안내하는 아이솔레이터 링(Q9e)'],
    ]);
    // 이뿌리가 아버 몸통보다 가늘어 구멍을 낼 수 없는 피니언. 아버에서 깎아 낸 일체형 잎이라 보어가 0이다.
    const integral = new Map<string, string>([
      ['sonnerieFlyIntermediate', '6잎·모듈 0.2 플라이 피니언(이뿌리 반지름 0.35 < 아버 0.42)'],
      ['sonnerieGovernor', '6잎·모듈 0.2 거버너 피니언(이뿌리 반지름 0.35 < 아버 0.42)'],
    ]);
    const idOf = new Map<THREE.Object3D, string>(movement.parts.map((p) => [p.object, p.id]));
    const ownerId = (o: THREE.Object3D): string => {
      for (let a: THREE.Object3D | null = o; a; a = a.parent) {
        const id = idOf.get(a);
        if (id) return id;
      }
      return '?';
    };
    const batchMeshes = new Set<THREE.Object3D>(hardware.batches.map((b) => b.mesh));
    const riders: THREE.Mesh[] = [];
    movement.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && !batchMeshes.has(mesh) && mesh.geometry.userData.boreRadius !== undefined) riders.push(mesh);
    });

    const offenders: string[] = [];
    const skipped = new Set<string>();
    let checked = 0;
    const wp = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, 0, -1);
    for (const arbor of hardware.items.filter((i) => i.kind === 'arbor')) {
      const p = instancePosition(arbor);
      const body = arbor.diameter / 2;
      for (const mesh of riders) {
        wp.setFromMatrixPosition(mesh.matrixWorld);
        if (Math.hypot(wp.x - p.x, wp.y - p.y) > 0.02) continue;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const box = mesh.geometry.boundingBox!;
        if (wp.z + box.max.z < p.z - arbor.length / 2 + 1e-3 || wp.z + box.min.z > p.z + arbor.length / 2 - 1e-3) continue;
        const id = ownerId(mesh);
        if (rings.has(id)) {
          skipped.add(id);
          continue;
        }
        const bore = mesh.geometry.userData.boreRadius as number;
        if (bore === 0 && integral.has(id)) {
          skipped.add(id);
          continue;
        }
        checked++;
        const gap = bore - body;
        if (gap < -1e-9 || gap > 0.05) {
          offenders.push(`${id}@${at(arbor)}: 보어 ${bore.toFixed(3)} / 아버 ${body.toFixed(3)}`);
        }
        // 보어 바로 밖에는 살이 있어야 한다(보어가 이뿌리·허브를 뚫고 나가지 않는다).
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const r = bore + 0.03;
          raycaster.set(new THREE.Vector3(wp.x + r * Math.cos(a), wp.y + r * Math.sin(a), wp.z + 5), down);
          if (raycaster.intersectObject(mesh, false).length === 0) {
            offenders.push(`${id}@${at(arbor)}: 보어 ${bore.toFixed(3)} 둘레에 살이 없다`);
            break;
          }
        }
      }
    }
    expect(offenders).toEqual([]);
    expect(checked).toBeGreaterThan(100);
    // 예외 목록에 죽은 항목이 남지 않게 한다.
    expect([...skipped].sort()).toEqual([...rings.keys(), ...integral.keys()].sort());
  });

  it('레이캐스트로 맞은 인스턴스 하나를 되찾는다(피킹 경로)', () => {
    const target = hardware.items.find((i) => i.screwSize === 'plate' && i.owner.id === 'frontPlate')!;
    const p = instancePosition(target);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(p.x, p.y, 40), new THREE.Vector3(0, 0, -1));
    const hit = raycaster.intersectObject(hardware.staticSet.group, true)[0];
    expect(hardware.itemAt(hit.object, hit.instanceId)).toBe(target);
  });

  it('브릿지 구멍 자리의 보석·샤통·샤통 나사는 그 브릿지에 박힌 것으로 배치된다', () => {
    const mountOf = (owner: string, pick: (z: number) => boolean): string[] => hardware.items
      .filter((i) => i.owner.id === owner && i.kind !== 'arbor' && pick(instancePosition(i).z))
      .map((i) => `${i.kind}:${i.mount.id}`).sort();
    // 센터 휠 아버의 아래 끝(트레인 브릿지 뒷면): 보석 1 + 샤통 1 + 샤통 나사 3.
    expect(mountOf('centerWheel', (z) => z < -9)).toEqual([
      'chaton:trainBridge', 'jewel:trainBridge', 'screw:trainBridge', 'screw:trainBridge', 'screw:trainBridge',
    ]);
    expect(mountOf('thirdWheel', (z) => z < -9)).toEqual(['chaton:trainBridge', 'jewel:trainBridge']);
    expect(mountOf('fourthWheel', (z) => z < -9)).toEqual(['chaton:trainBridge', 'jewel:trainBridge']);
    // 배럴에는 아버 보스에 래칫 휠을 고정하는 래칫 나사(owner·mount 모두 배럴)도 딸려 있다.
    // Q8b: 배럴 샤통은 브릿지 윗면 아래로 0.2mm 묻은 압입 샤통이라 샤통 나사가 없다(파워리저브 캐리어가 그 위를 지난다).
    expect(new Set(mountOf('barrelA', () => true))).toEqual(
      new Set(['chaton:barrelBridge', 'jewel:barrelBridge', 'jewel:chronoBridge', 'screw:barrelA']),
    );
    // Q9f④d: 아버로 힘을 내는 타격·알람 배럴은 굵은 저널이 브릿지 구멍을 지나 대기어의 아버로 이어져 보석이 없다.
    for (const id of ['strikingBarrel', 'alarmBarrel']) expect(new Set(mountOf(id, () => true))).toEqual(new Set([`screw:${id}`]));
    expect(mountOf('dayWheel', (z) => z < 10.5)).toEqual(['jewel:barrelBridge']);
    expect(mountOf('hebrewWheel', (z) => z < 10.5)).toEqual(['jewel:barrelBridge']);
    // Q9d: 문 디스크는 제 축이 없고, 문 열의 관에 끼워져 돈다.
    expect(mountOf('moonDisc', () => true)).toEqual([]);
    // 컬럼 휠: 크로노그래프 브릿지 밑면에 매달린 스터드 1 + 밑에서 받치는 숄더 나사 1(owner·mount 모두 컬럼 휠).
    expect(mountOf('columnWheel0', () => true)).toEqual(['screw:columnWheel0', 'stud:columnWheel0']);
    // Q8g: 센터 아버는 센터 휠 브릿지와 배럴 브릿지의 구멍을 지나 모션 웍스까지 올라가고, 앞 플레이트의 센터 튜브 안에서 돈다(위 보석 없음).
    expect(mountOf('centerWheel', (z) => z > 0)).toEqual([]);
  });

  it('분해 뷰에서 인스턴스가 박힌 부품을 따라 움직이고 0으로 돌아오면 제자리로 온다', () => {
    const jewel = hardware.items.find((i) => i.kind === 'jewel' && i.owner.id === 'barrelA' && i.mount.id === 'barrelBridge')!;
    const screw = hardware.items.find((i) => i.screwSize === 'thickBridge' && i.owner.id === 'trainBridge')!;
    const jewelHome = instancePosition(jewel);
    const screwHome = instancePosition(screw);

    hardware.setExplode(1);
    // 배럴 보석은 배럴이 아니라 자기가 박힌 배럴 브릿지와 함께 움직인다.
    expect(jewel.mount.id).toBe('barrelBridge');
    expect(instancePosition(jewel).sub(jewelHome).distanceTo(jewel.mount.explodeOffset)).toBeLessThan(1e-5);
    // 트레인 브릿지 나사는 뒤 플레이트에 선 필러에 앞(+Z)에서 조이므로(Q8h) 브릿지 이동에 더해 +Z로 더 빠진다.
    const extra = instancePosition(screw).sub(screwHome).sub(screw.owner.explodeOffset);
    expect(extra.x).toBeCloseTo(0, 5);
    expect(extra.y).toBeCloseTo(0, 5);
    expect(extra.z).toBeCloseTo(1.5 * screw.length, 5);

    hardware.setExplode(0);
    expect(instancePosition(jewel).distanceTo(jewelHome)).toBe(0);
    expect(instancePosition(screw).distanceTo(screwHome)).toBe(0);
  });

  it('라벨은 종류와 owner 부품 이름으로 조립된다', () => {
    const screw = hardware.items.find((i) => i.screwSize === 'bridge' && i.owner.id === 'barrelBridge')!;
    expect(hardwareName(screw)).toBe('브릿지 나사 — 배럴 브릿지 고정');
    expect(hardwareDescription(screw)).toContain('머리 지름 1.6mm');
    const chatonScrew = hardware.items.find((i) => i.screwSize === 'chaton' && i.owner.id === 'centerWheel')!;
    expect(hardwareName(chatonScrew)).toBe('샤통 나사 — 센터 휠 샤통 고정');
    // 다른 부품에 박힌 보석은 어디에 박혔는지 설명에 밝힌다.
    const seated = hardware.items.find((i) => i.kind === 'jewel' && i.owner.id === 'barrelA' && i.mount.id === 'barrelBridge')!;
    expect(hardwareName(seated)).toBe('보석 — 무브먼트 배럴 1 피벗 받침');
    expect(hardwareDescription(seated)).toContain('배럴 브릿지에 박혀 있다.');
    // 합쳐진 아버는 함께 싣는 부품을 설명에 밝힌다.
    const shared = hardware.items.find((i) => i.kind === 'arbor' && i.coOwners.length > 0)!;
    expect(hardwareName(shared)).toMatch(/^아버 — .+ 회전축$/);
    expect(hardwareDescription(shared)).toContain('같은 축에 실린 부품: ');
  });
});
