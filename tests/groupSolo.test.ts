// 기구 그룹 솔로 모드의 고스트 판정 순수 로직(isGhosted) 전수 검증과 솔로를 푼 뒤의 재질 복원 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { GroupSoloController, isGhosted, MechGroupId, SoloOptions } from '../src/interaction/groupSolo';
import { OpacityFader } from '../src/interaction/viewModes';
import { createMaterials } from '../src/scene/materials';
import { createMovement, type PartEntry } from '../src/movement/assembly';
import type { HardwareRegistry } from '../src/movement/hardware';

const ALL_GROUP_IDS: MechGroupId[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'case', 'base'];

describe('isGhosted', () => {
  it("selection이 'all'이면 아무것도 고스트되지 않는다", () => {
    for (const g of ALL_GROUP_IDS) {
      expect(isGhosted(g, { selection: 'all', showBase: true })).toBe(false);
      expect(isGhosted(g, { selection: 'all', showBase: false })).toBe(false);
    }
  });

  it('솔로 중 case 그룹은 showBase 값과 무관하게 항상 고스트다', () => {
    expect(isGhosted('case', { selection: 'A', showBase: true })).toBe(true);
    expect(isGhosted('case', { selection: 'A', showBase: false })).toBe(true);
  });

  it('솔로 중 base 그룹은 showBase를 그대로 따른다', () => {
    expect(isGhosted('base', { selection: 'A', showBase: true })).toBe(false);
    expect(isGhosted('base', { selection: 'A', showBase: false })).toBe(true);
  });

  it('선택된 그룹 자신은 고스트되지 않는다', () => {
    const groups: Exclude<MechGroupId, 'case' | 'base'>[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
    for (const g of groups) {
      const opts: SoloOptions = { selection: g, showBase: true };
      expect(isGhosted(g, opts)).toBe(false);
    }
  });

  it('선택되지 않은 다른 기구 그룹은 고스트된다', () => {
    expect(isGhosted('B', { selection: 'A', showBase: true })).toBe(true);
    expect(isGhosted('A', { selection: 'B', showBase: true })).toBe(true);
  });

  it('전수 매트릭스: 9개 그룹 × 11개 부품 종류 조합이 규칙과 일치한다', () => {
    const groups: Exclude<MechGroupId, 'case' | 'base'>[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
    for (const selection of groups) {
      for (const showBase of [true, false]) {
        for (const partGroup of ALL_GROUP_IDS) {
          const expected = partGroup === 'case'
            ? true
            : partGroup === 'base'
              ? !showBase
              : partGroup !== selection;
          expect(isGhosted(partGroup, { selection, showBase })).toBe(expected);
        }
      }
    }
  });
});

describe('GroupSoloController', () => {
  it('솔로를 켰다 끄면 부품 안에 든 부품(투르비용 케이지, 푸셔)까지 모든 메시가 원래 재질로 돌아온다', () => {
    const movement = createMovement(createMaterials());
    const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    for (const root of [movement.group, movement.caseGroup]) {
      root.traverse((o) => { if ((o as THREE.Mesh).isMesh) originals.set(o as THREE.Mesh, (o as THREE.Mesh).material); });
    }
    const solo = new GroupSoloController(movement.parts, movement.hardware);
    solo.setSelection('F');
    expect([...originals].filter(([mesh, material]) => mesh.material !== material).length).toBeGreaterThan(500);
    solo.setSelection('all');
    expect([...originals].filter(([mesh, material]) => mesh.material !== material)).toHaveLength(0);
  });
});

describe('투명도 조작이 겹칠 때', () => {
  it('솔로를 켰다 꺼도 투명도 슬라이더로 흐려 둔 다이얼은 흐린 채로 남는다', () => {
    const movement = createMovement(createMaterials());
    const dial = new OpacityFader(movement.dials.front.group);
    const solo = new GroupSoloController(movement.parts, movement.hardware);
    dial.apply(0.15);
    solo.setSelection('G');
    solo.setSelection('all');
    const plate = movement.parts.find((p) => p.id === 'frontDialPlate')!.object;
    const opacities = new Set<number>();
    plate.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) for (const m of [mesh.material].flat()) opacities.add(m.opacity);
    });
    expect([...opacities]).toEqual([0.15]);
  });

  it('흐린 부품 안에 든 다른 그룹의 부품은 함께 흐려지지 않는다', () => {
    const outer = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const inner = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    outer.add(inner);
    const part = (id: string, object: THREE.Object3D, groupId: MechGroupId): PartEntry =>
      ({ id, object, groupId, nameKo: id, description: id, explodeOffset: new THREE.Vector3() });
    const solo = new GroupSoloController([part('outer', outer, 'A'), part('inner', inner, 'B')], { batches: [] } as unknown as HardwareRegistry);
    solo.setSelection('B');
    expect((outer.material as THREE.Material).opacity).toBe(0.05);
    expect((inner.material as THREE.Material).opacity).toBe(1);
  });
});
