// PartEntry 수가 아니라 실제 렌더되는 물리 부품 수(메시 수 + 나사/보석 인스턴스 수)를 집계하는 테스트
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement, type PartEntry } from '../src/movement/assembly';

const GROUP_ORDER: PartEntry['groupId'][] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'case', 'base'];

/** object 서브트리 안의 Mesh(InstancedMesh 포함) 개수. */
function meshCount(obj: THREE.Object3D): number {
  let n = 0;
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) n += 1;
  });
  return n;
}

/**
 * PartEntry 하나의 물리 부품 수.
 * 'screws'/'jewels'는 InstancedMesh 인스턴스 수가 곧 물리 나사/보석 개수다
 * (메시 자체는 1~2개뿐이라 traverse로 세면 실제 개수를 크게 과소평가한다).
 */
function physicalCount(p: PartEntry): number {
  if (p.id === 'screws') return (p.object as THREE.InstancedMesh).count;
  if (p.id === 'jewels') {
    const stones = (p.object as THREE.Group).children[0] as THREE.InstancedMesh;
    return stones.count;
  }
  return meshCount(p.object);
}

describe('물리 부품 수 집계 (P10)', () => {
  const mats = createMaterials();
  const movement = createMovement(mats);
  const allParts = [...movement.parts];

  const byGroup = new Map<PartEntry['groupId'], number>();
  for (const g of GROUP_ORDER) byGroup.set(g, 0);
  let total = 0;
  for (const p of allParts) {
    const c = physicalCount(p);
    byGroup.set(p.groupId, (byGroup.get(p.groupId) ?? 0) + c);
    total += c;
  }

  // 실측값(2026-07-29, context-notes.md P10 절에 표로 기록): A69 B32 C28 D44 E4 F73 G81 H18 I42 case7 base246 = 644.
  // 부품 배치를 바꾸면 이 값도 바뀐다 — 실패하면 숫자를 그대로 갱신하고 표도 함께 갱신할 것(조작 금지, 실측 반영).
  const EXPECTED_BY_GROUP: Record<PartEntry['groupId'], number> = {
    A: 69, B: 32, C: 28, D: 44, E: 4, F: 73, G: 81, H: 18, I: 42, case: 7, base: 246,
  };

  it('그룹별 물리 부품 수가 실측값과 일치한다', () => {
    const rows = GROUP_ORDER.map((g) => `${g}: ${byGroup.get(g)}`).join(', ');
    // eslint-disable-next-line no-console
    console.log(`[물리 부품 수] ${rows}, 합계: ${total}`);
    for (const g of GROUP_ORDER) expect(byGroup.get(g)).toBe(EXPECTED_BY_GROUP[g]);
  });

  it('보석 158개(목표 100~180), 나사 81개(목표 80~120) — 둘 다 목표 범위 안이다', () => {
    const jewelEntry = allParts.find((p) => p.id === 'jewels');
    const screwEntry = allParts.find((p) => p.id === 'screws');
    expect(jewelEntry).toBeDefined();
    expect(screwEntry).toBeDefined();
    const jewels = physicalCount(jewelEntry!);
    const screws = physicalCount(screwEntry!);
    // eslint-disable-next-line no-console
    console.log(`[보석] ${jewels}개 (목표 100~180), [나사] ${screws}개 (목표 80~120)`);
    expect(jewels).toBe(158);
    expect(jewels).toBeGreaterThanOrEqual(100);
    expect(jewels).toBeLessThanOrEqual(180);
    expect(screws).toBe(81);
    expect(screws).toBeGreaterThanOrEqual(80);
    expect(screws).toBeLessThanOrEqual(120);
  });

  it('총 물리 부품 수 644개 — 목표 범위 600~900 안이다', () => {
    // eslint-disable-next-line no-console
    console.log(`[총 물리 부품 수] ${total}개 (목표 600~900)`);
    expect(total).toBe(644);
    expect(total).toBeGreaterThanOrEqual(600);
    expect(total).toBeLessThanOrEqual(900);
  });
});
