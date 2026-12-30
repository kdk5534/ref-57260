// 하루 동안 태엽이 풀리며 시각·야간 캠·파워리저브가 도는 내내 어느 부품도 부딪히지 않는지 확인하는 작동 간섭 테스트
import { it, expect } from 'vitest';
import { Sweep } from './interference/sweep';
import { BASE } from './interference/poses';

it.each([['앞 절반', 0, 14], ['뒤 절반', 14, 28]] as const)('하루 스물네 시간과 태엽 세 개가 풀리는 동안 부딪히는 부품이 없다(%s)', (_, first, last) => {
  const sweep = new Sweep(['A', 'D', 'G', 'H', 'I']);
  const start = Date.UTC(2027, 4, 14, 15, 3);
  for (let i = first; i <= last; i += 1) {
    const wind = 1 - i / 28;
    sweep.rig.settle({
      ...BASE, now: new Date(start + i * 52.7 * 60_000), movementWind: wind, strikingWind: wind, alarmWind: wind, alarmHour: i % 24,
    }, 4);
    sweep.look(`${(i * 52.7 / 60).toFixed(1)}시간`, i % 5 === 0);
  }
  expect(sweep.collisions()).toEqual([]);
}, 300_000);
