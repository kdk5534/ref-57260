// 그레고리력 퍼페추얼 캘린더와 ISO 8601 주 번호 테스트

import { describe, it, expect } from 'vitest';
import { gregorianInfo, isLeapYear, daysInMonth, isoWeekOf } from '../src/core/gregorian';

const TZ = 'Asia/Seoul';

/** 서울 기준 정오에 해당하는 UTC 순간을 만든다. */
function seoulNoon(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 3));
}

describe('isLeapYear', () => {
  it('4의 배수는 윤년이다', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2028)).toBe(true);
  });

  it('100의 배수는 평년, 400의 배수는 윤년이다', () => {
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(2400)).toBe(true);
  });
});

describe('daysInMonth', () => {
  it('2월은 윤년에 29일, 평년에 28일이다', () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2100, 2)).toBe(28);
  });

  it('나머지 달의 일수가 맞는다', () => {
    expect(daysInMonth(2026, 1)).toBe(31);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });
});

describe('isoWeekOf', () => {
  it('2026-01-01은 2026-W01이다', () => {
    expect(isoWeekOf(2026, 1, 1)).toEqual({ isoWeek: 1, isoWeekYear: 2026 });
  });

  it('2027-01-01은 금요일이라 2026-W53에 속한다', () => {
    expect(isoWeekOf(2027, 1, 1)).toEqual({ isoWeek: 53, isoWeekYear: 2026 });
  });

  it('2024-12-30은 이미 2025-W01이다', () => {
    expect(isoWeekOf(2024, 12, 30)).toEqual({ isoWeek: 1, isoWeekYear: 2025 });
  });

  it('2021-01-03은 2020-W53의 일요일이다', () => {
    expect(isoWeekOf(2021, 1, 3)).toEqual({ isoWeek: 53, isoWeekYear: 2020 });
  });

  it('연중 주 번호는 1~53 범위를 벗어나지 않는다', () => {
    for (let d = 0; d < 366; d += 1) {
      const date = new Date(Date.UTC(2024, 0, 1) + d * 86400000);
      const { isoWeek } = isoWeekOf(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
      expect(isoWeek).toBeGreaterThanOrEqual(1);
      expect(isoWeek).toBeLessThanOrEqual(53);
    }
  });
});

describe('gregorianInfo', () => {
  it('2026-01-01은 목요일 2026-W01이다', () => {
    const info = gregorianInfo(seoulNoon(2026, 1, 1), TZ);
    expect(info.year).toBe(2026);
    expect(info.month).toBe(1);
    expect(info.day).toBe(1);
    expect(info.dayOfWeek).toBe(4);
    expect(info.dayOfWeekKo).toBe('목');
    expect(info.monthNameKo).toBe('1월');
    expect(info.isoWeek).toBe(1);
    expect(info.isoWeekYear).toBe(2026);
  });

  it('2027-01-01은 금요일이며 2026-W53에 속한다', () => {
    const info = gregorianInfo(seoulNoon(2027, 1, 1), TZ);
    expect(info.dayOfWeek).toBe(5);
    expect(info.dayOfWeekKo).toBe('금');
    expect(info.isoWeek).toBe(53);
    expect(info.isoWeekYear).toBe(2026);
  });

  it('윤년 정보와 4년 주기 위치를 함께 제공한다', () => {
    expect(gregorianInfo(seoulNoon(2024, 3, 1), TZ).isLeapYear).toBe(true);
    expect(gregorianInfo(seoulNoon(2024, 3, 1), TZ).leapCycleYear).toBe(4);
    expect(gregorianInfo(seoulNoon(2025, 3, 1), TZ).leapCycleYear).toBe(1);
    expect(gregorianInfo(seoulNoon(2026, 3, 1), TZ).leapCycleYear).toBe(2);
    expect(gregorianInfo(seoulNoon(2027, 3, 1), TZ).leapCycleYear).toBe(3);
  });

  it('2100년은 기계식 4년 주기로는 4번째지만 실제로는 평년이다', () => {
    const info = gregorianInfo(seoulNoon(2100, 3, 1), TZ);
    expect(info.leapCycleYear).toBe(4);
    expect(info.isLeapYear).toBe(false);
    expect(info.daysInMonth).toBe(31);
  });

  it('시간대에 따라 벽시계 날짜가 달라진다', () => {
    // 2026-07-25 23:00 UTC는 서울에서는 이미 26일이다.
    const instant = new Date('2026-07-25T23:00:00Z');
    expect(gregorianInfo(instant, 'UTC').day).toBe(25);
    expect(gregorianInfo(instant, TZ).day).toBe(26);
  });

  it('해당 월의 일수를 함께 돌려준다', () => {
    expect(gregorianInfo(seoulNoon(2024, 2, 10), TZ).daysInMonth).toBe(29);
    expect(gregorianInfo(seoulNoon(2026, 2, 10), TZ).daysInMonth).toBe(28);
  });
});
