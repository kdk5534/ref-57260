// Intl 기반 히브리력 모듈 테스트

import { describe, it, expect } from 'vitest';
import { hebrewInfo, nextYomKippur } from '../src/core/hebrew';
import { zonedParts } from '../src/core/timezone';

const TZ = 'Asia/Seoul';

describe('hebrewInfo', () => {
  it('2000-01-08 UTC 정오는 히브리 5760년이다', () => {
    // 이 날은 1 슈바트 5760이다. 테베트는 12월 중순에 끝난다.
    const info = hebrewInfo(new Date('2000-01-08T12:00:00Z'), TZ);
    expect(info.year).toBe(5760);
    expect(info.monthName).toBe('Shevat');
    expect(info.monthNameKo).toBe('슈바트');
    expect(info.day).toBe(1);
  });

  it('연도 자릿수를 분해해 제공한다', () => {
    const info = hebrewInfo(new Date('2026-07-25T12:00:00Z'), TZ);
    expect(info.year).toBe(5786);
    expect(info.century).toBe(57);
    expect(info.decade).toBe(8);
    expect(info.yearInDecade).toBe(6);
  });

  it('5784년은 윤년이라 13개월이다', () => {
    const info = hebrewInfo(new Date('2024-02-15T12:00:00Z'), TZ);
    expect(info.year).toBe(5784);
    expect(info.isLeapYear).toBe(true);
    expect(info.monthsInYear).toBe(13);
    expect(info.monthName).toBe('Adar I');
    expect(info.yearLengthDays).toBeGreaterThanOrEqual(383);
  });

  it('5786년은 평년이라 12개월이다', () => {
    const info = hebrewInfo(new Date('2026-07-25T12:00:00Z'), TZ);
    expect(info.isLeapYear).toBe(false);
    expect(info.monthsInYear).toBe(12);
    expect(info.yearLengthDays).toBeLessThanOrEqual(355);
  });

  it('goldenNumber는 (연도-1) mod 19 + 1과 일치하며 1~19 범위다', () => {
    for (let m = 0; m < 24; m += 1) {
      const info = hebrewInfo(new Date(Date.UTC(2020 + Math.floor(m / 12), m % 12, 15, 12)), TZ);
      expect(info.goldenNumber).toBe(((info.year - 1) % 19) + 1);
      expect(info.goldenNumber).toBeGreaterThanOrEqual(1);
      expect(info.goldenNumber).toBeLessThanOrEqual(19);
    }
  });

  it('월 길이는 29 또는 30일이고 연 길이는 353~385일이다', () => {
    const validYearLengths = [353, 354, 355, 383, 384, 385];
    for (let m = 0; m < 30; m += 1) {
      const info = hebrewInfo(new Date(Date.UTC(2024 + Math.floor(m / 12), m % 12, 8, 12)), TZ);
      expect([29, 30]).toContain(info.monthLength);
      expect(validYearLengths).toContain(info.yearLengthDays);
      expect(info.day).toBeGreaterThanOrEqual(1);
      expect(info.day).toBeLessThanOrEqual(info.monthLength);
    }
  });

  it('윤년에는 Adar I과 Adar II가 모두 나타난다', () => {
    const adar1 = hebrewInfo(new Date('2024-02-15T12:00:00Z'), TZ);
    const adar2 = hebrewInfo(new Date('2024-03-15T12:00:00Z'), TZ);
    expect(adar1.monthName).toBe('Adar I');
    expect(adar2.monthName).toBe('Adar II');
    expect(adar2.monthNameKo).toBe('아다르 2');
  });

  it('평년에는 Adar 하나만 나타난다', () => {
    const info = hebrewInfo(new Date('2025-03-05T12:00:00Z'), TZ);
    expect(info.monthName).toBe('Adar');
    expect(info.isLeapYear).toBe(false);
  });
});

describe('nextYomKippur', () => {
  it('2026년 욤 키푸르는 9월 21일이다', () => {
    const yk = nextYomKippur(new Date('2026-07-25T12:00:00Z'), TZ);
    const p = zonedParts(yk, TZ);
    expect([p.year, p.month, p.day]).toEqual([2026, 9, 21]);
  });

  it('반환된 날짜의 히브리 날짜는 티슈레이 10일이다', () => {
    const yk = nextYomKippur(new Date('2026-07-25T12:00:00Z'), TZ);
    const info = hebrewInfo(yk, TZ);
    expect(info.monthName).toBe('Tishri');
    expect(info.day).toBe(10);
  });

  it('당일에는 그날을, 지난 뒤에는 다음 해를 돌려준다', () => {
    const onTheDay = nextYomKippur(new Date('2026-09-21T03:00:00Z'), TZ);
    expect(zonedParts(onTheDay, TZ).day).toBe(21);

    const after = nextYomKippur(new Date('2026-09-25T03:00:00Z'), TZ);
    const p = zonedParts(after, TZ);
    expect(p.year).toBe(2027);
    expect(hebrewInfo(after, TZ).day).toBe(10);
  });
});
