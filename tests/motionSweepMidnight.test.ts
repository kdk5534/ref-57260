// 자정 캠이 튕기는 0.3초 동안 달력의 핑거·폴·레버·점퍼가 밀 것만 밀고 다른 데는 부딪히지 않는지 확인하는 작동 간섭 테스트
import { it, expect } from 'vitest';
import { FLICK_MS } from '../src/movement/modules/midnightWorks';
import { Sweep } from './interference/sweep';
import { BASE } from './interference/poses';

/** 서울의 그날 밤이 끝나는 자정(UTC ms). */
const midnight = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d, 15);
const STEPS = 30;

it.each([
  ['평일과 고리가 높은 일요일', [[2026, 12, 15], [2026, 12, 13]]],
  ['31일 달과 그 달의 28일(폴이 접혀 지난다)', [[2026, 12, 31], [2027, 1, 28]]],
  ['28일·29일 2월', [[2027, 2, 28], [2028, 2, 29]]],
  ['30일 달과 52주·53주 해의 마지막 일요일', [[2027, 4, 30], [2025, 12, 28], [2027, 1, 3]]],
])('%s 밤에 넘어가는 내내 달력이 부딪히지 않는다', (_, nights) => {
  const sweep = new Sweep(['B']);
  sweep.rig.settle({ ...BASE }, 2);
  for (const [y, m, d] of nights) {
    for (let k = 0; k <= STEPS; k += 1) {
      sweep.at(midnight(y, m, d) - FLICK_MS * (1 - k / STEPS));
      sweep.look(`${y}-${m}-${d} ${((k / STEPS) * FLICK_MS).toFixed(0)}ms`, k % 5 === 0);
    }
  }
  expect(sweep.collisions()).toEqual([]);
}, 120_000);

it('자정 레버가 하루에 걸쳐 들리고 핑거 축이 천천히 되돌아오는 동안 부딪히지 않는다', () => {
  const sweep = new Sweep(['B']);
  sweep.rig.settle({ ...BASE }, 2);
  for (let k = 0; k <= 48; k += 1) {
    sweep.at(midnight(2026, 12, 14) + 1000 + k * 1799 * 1000);
    sweep.look(`${k / 2}시`, k % 4 === 0);
  }
  expect(sweep.collisions()).toEqual([]);
}, 120_000);
