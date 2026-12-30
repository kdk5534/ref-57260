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

  // 이송 핑거가 1분 남짓 스타를 밀며 야간 캠을 함께 돌리고, 정각 6초 앞에 점퍼가 0.03초 동안 나머지를 넘긴다.
  it.each([['22시', '2026-12-14T13:00:00Z'], ['8시', '2026-12-14T23:00:00Z']] as const)('야간 캠이 넘어가는 %s', (label, at) => {
    const hour = new Date(at).getTime();
    const s = new Sweep(['G', 'case']);
    s.rig.kinematics.mountStrikingDrum(4);
    s.rig.settle({ ...BASE, now: new Date(hour - 110_000) }, 40);
    s.look('준비', true);
    for (let t = -105; t <= -10; t += 5) {
      s.rig.settle({ ...BASE, now: new Date(hour + t * 1000) }, 2);
      s.look(`${label} ${t}초`, true);
    }
    for (let ms = -6010; ms <= -5960; ms += 2.5) {
      s.at(hour + ms);
      s.look(`${label} ${ms}ms`, true);
    }
    for (let t = -5.8; t <= 1; t += 0.4) {
      s.rig.settle({ ...BASE, now: new Date(hour + t * 1000) }, 6);
      s.look(`${label} ${t.toFixed(1)}초`, true);
    }
    // 빠져나가는 핑거가 새로 앉은 스타를 조금 더 밀었다 놓는다.
    for (let t = 20; t <= 260; t += 15) {
      s.rig.settle({ ...BASE, now: new Date(hour + t * 1000) }, 2);
      s.look(`${label} ${t}초`, true);
    }
    expect(s.collisions()).toEqual([]);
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
