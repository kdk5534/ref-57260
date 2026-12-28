// 케이스의 소네리 셀렉터와 리피터 손잡이를 옮기고 야간 침묵이 드나드는 내내 부딪히는 부품이 없는지 확인하는 작동 간섭 테스트
import { describe, it, expect } from 'vitest';
import { Sweep } from './interference/sweep';
import { BASE, type PoseInput } from './interference/poses';

/** 자세를 하나 잡고, 이어지는 입력들로 셀렉터를 천천히 옮기며 걸음마다 감사한다. */
function sweep(label: string, inputs: readonly Partial<PoseInput>[]): string[] {
  const s = new Sweep(['G', 'case']);
  const [first, ...rest] = inputs;
  s.rig.settle({ ...BASE, ...first });
  s.look('준비', true);
  rest.forEach((input, k) => {
    // 손은 마지막 0.1mm를 천천히 다가간다. 스무 걸음이면 끝난 것과 같다.
    for (let i = 1; i <= 20; i += 1) {
      s.rig.settle({ ...BASE, ...input }, 1, 0.02);
      s.look(`${label} ${k + 1}-${i}`, true);
    }
  });
  return s.collisions();
}

describe('셀렉터를 옮기는 내내 부딪히는 부품이 없다', () => {
  const day = new Date('2026-12-14T03:17:42.250Z');
  const night = new Date('2026-12-14T14:17:42.250Z');

  it.each([['낮', day], ['밤', night]] as const)('침묵 셀렉터 %s', (label, now) => {
    expect(sweep(label, [
      { now, nightSilence: false }, { now, nightSilence: true }, { now, sonnerieMode: 'silence' }, { now, nightSilence: true }, { now, nightSilence: false },
    ])).toEqual([]);
  }, 300_000);

  it('그랑/쁘띠 셀렉터', () => {
    expect(sweep('그랑/쁘띠', [{ now: day }, { now: day, sonnerieMode: 'petite' }, { now: day }])).toEqual([]);
  }, 300_000);

  // 정각 6초 앞부터 시 스타가 넘어가며 야간 캠을 함께 돌린다. 점퍼는 아직 스타를 타고 넘지 않아 뺀다.
  it.each([['22시', '2026-12-14T12:59:51Z'], ['8시', '2026-12-14T22:59:51Z']] as const)('야간 캠이 넘어가는 %s', (label, from) => {
    const start = new Date(from).getTime();
    const s = new Sweep(['G', 'case']);
    s.rig.kinematics.mountStrikingDrum(4);
    s.rig.settle({ ...BASE, now: new Date(start) }, 40);
    s.look('준비', true);
    for (let i = 1; i <= 30; i += 1) {
      s.rig.settle({ ...BASE, now: new Date(start + i * 290) }, 6);
      s.look(`${label} ${(i * 0.29).toFixed(2)}초`, true);
    }
    expect(s.collisions().filter((c) => !c.includes('repeaterHourStarJumper'))).toEqual([]);
  }, 300_000);

  it('리피터 손잡이', () => {
    const s = new Sweep(['G', 'case']);
    const input = { ...BASE, now: day };
    s.rig.settle(input);
    s.look('준비', true);
    expect(s.rig.kinematics.triggerRepeater()).toBe(true);
    for (let i = 1; i <= 24; i += 1) {
      s.rig.settle(input, 1, 0.025);
      s.look(`리피터 손잡이 ${(i * 0.025).toFixed(3)}초`, true);
    }
    expect(s.collisions()).toEqual([]);
  }, 300_000);
});
