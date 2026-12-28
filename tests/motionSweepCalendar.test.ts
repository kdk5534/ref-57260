// 달력이 한 달·일 년을 지나는 동안 어느 부품도 다른 부품에 부딪히지 않는지 확인하는 작동 간섭 테스트
import { it, expect } from 'vitest';
import { Sweep } from './interference/sweep';
import { BASE } from './interference/poses';

const DAY = 86_400_000;

const DATES = [...Array(32).keys()];
const MONTHS = [...Array(17).keys()].map((k) => 32 + (k + 1) * 30.6);

it.each([
  ['한 달의 앞 절반', DATES.slice(0, 17)],
  ['한 달의 뒤 절반', DATES.slice(16)],
  ['다음 17개월의 매달', MONTHS],
])('%s을 지나며 달력·천문 부품이 부딪히지 않는다', (_, days) => {
  const sweep = new Sweep(['B', 'C', 'D']);
  const start = Date.UTC(2027, 0, 1, 3);
  days.forEach((d, i) => {
    const now = new Date(start + d * DAY);
    sweep.rig.settle({ ...BASE, now }, 2);
    sweep.look(now.toISOString().slice(0, 10), i % 7 === 0);
  });
  expect(sweep.collisions()).toEqual([]);
}, 300_000);
