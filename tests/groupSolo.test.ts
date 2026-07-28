// 기구 그룹 솔로 모드의 고스트 판정 순수 로직(isGhosted) 전수 검증
import { describe, it, expect } from 'vitest';
import { isGhosted, MechGroupId, SoloOptions } from '../src/interaction/groupSolo';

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
