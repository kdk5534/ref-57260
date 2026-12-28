// 달력이 열일곱 달을 지나는 동안 어느 부품도 다른 부품에 부딪히지 않는지 확인하는 작동 간섭 테스트
import { it, expect } from 'vitest';
import { Sweep } from './interference/sweep';
import { BASE } from './interference/poses';

const DAY = 86_400_000;

const MONTHS = [...Array(17).keys()].map((k) => 32 + (k + 1) * 30.6);

it.each([
  ['앞 아홉 달', MONTHS.slice(0, 9)],
  ['뒤 아홉 달', MONTHS.slice(8)],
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
