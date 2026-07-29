// 전 PartEntry.id에 PARTS_EN 영어 이름·설명이 존재하는지(정방향), 고아 키가 없는지(역방향) 검증
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { PARTS_EN } from '../src/i18n/parts.en';

describe('부품 영어 카탈로그 (PARTS_EN)', () => {
  const mats = createMaterials();
  const movement = createMovement(mats);
  const ids = movement.parts.map((p) => p.id);

  it('모든 PartEntry.id가 PARTS_EN에 존재하고 name/description이 비어 있지 않다', () => {
    const missing: string[] = [];
    const empty: string[] = [];
    for (const id of ids) {
      const entry = PARTS_EN[id];
      if (!entry) {
        missing.push(id);
        continue;
      }
      if (!entry.name.trim() || !entry.description.trim()) empty.push(id);
    }
    expect(missing).toEqual([]);
    expect(empty).toEqual([]);
  });

  it('PARTS_EN에 실제 부품에 없는 고아 키가 없다', () => {
    const idSet = new Set(ids);
    const orphans = Object.keys(PARTS_EN).filter((k) => !idSet.has(k));
    expect(orphans).toEqual([]);
  });
});
