// 자정 캠이 튕기는 0.3초 동안 그레고리력과 히브리력의 핑거·폴·레버·점퍼가 밀 것만 밀고 다른 데는 부딪히지 않는지 확인하는 작동 간섭 테스트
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
  ['평년에서 윤년으로 가는 로쉬 하샤나 전날과 티슈레이 30일', [[2026, 9, 11], [2026, 10, 11]]],
  ['윤년에서 평년으로 가는 로쉬 하샤나 전날과 티슈레이 30일', [[2027, 10, 1], [2027, 10, 31]]],
  ['아다르 1을 건너뛰는 밤과 히브리 29일 달 끝', [[2026, 2, 17], [2027, 1, 8]]],
  ['윤년의 슈바트 끝과, 아다르 1을 건너뛰는 밤이 겹친 28일 2월 끝', [[2027, 2, 7], [2025, 2, 28]]],
])('%s 밤에 넘어가는 내내 달력이 부딪히지 않는다', (_, nights) => {
  const sweep = new Sweep(['B', 'C']);
  sweep.rig.settle({ ...BASE }, 2);
  for (const [y, m, d] of nights) {
    for (let k = 0; k <= STEPS; k += 1) {
      sweep.at(midnight(y, m, d) - FLICK_MS * (1 - k / STEPS));
      sweep.look(`${y}-${m}-${d} ${((k / STEPS) * FLICK_MS).toFixed(0)}ms`, k % 5 === 0);
    }
  }
  expect(sweep.collisions()).toEqual([]);
}, 120_000);

it.each([
  ['히브리 월말 폴이 놓인 29일 달', 2026, 12, 14], ['히브리 월말 폴이 접히는 30일 달', 2027, 5, 4],
])('자정 레버가 하루에 걸쳐 들리고 핑거 축 둘이 천천히 되돌아오는 동안 부딪히지 않는다(%s)', (_, y, m, d) => {
  const sweep = new Sweep(['B', 'C']);
  sweep.rig.settle({ ...BASE }, 2);
  for (let k = 0; k <= 96; k += 1) {
    sweep.at(midnight(y, m, d) + 1000 + k * 899 * 1000);
    sweep.look(`${k / 4}시`, k % 8 === 0);
  }
  expect(sweep.collisions()).toEqual([]);
}, 120_000);
