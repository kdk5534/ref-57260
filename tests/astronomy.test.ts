// 천문 계산 모듈을 알려진 기준값과 대조하는 테스트

import { describe, it, expect } from 'vitest';
import {
  julianDay,
  localSiderealTime,
  solarLongitude,
  equationOfTime,
  sunTimes,
  moonAge,
  moonPhaseFraction,
  zodiacSign,
  seasonInfo,
  SYNODIC_MONTH,
} from '../src/core/astronomy';
import { zonedParts } from '../src/core/timezone';

/** 삭 근처에서는 월령이 0 또는 29.53 양쪽으로 나올 수 있으므로 순환 거리를 본다. */
function ageDistanceFromNew(age: number): number {
  return Math.min(age, SYNODIC_MONTH - age);
}

describe('julianDay', () => {
  it('J2000.0 기준시각의 율리우스일은 2451545.0이다', () => {
    expect(julianDay(new Date('2000-01-01T12:00:00Z'))).toBe(2451545.0);
  });

  it('하루가 지나면 정확히 1이 증가한다', () => {
    const a = julianDay(new Date('2026-07-25T00:00:00Z'));
    const b = julianDay(new Date('2026-07-26T00:00:00Z'));
    expect(b - a).toBeCloseTo(1, 10);
  });
});

describe('localSiderealTime', () => {
  it('2000-01-01 12:00 UTC 그리니치 항성시는 약 18h 41m 50s이다', () => {
    const expected = 18 + 41 / 60 + 50.55 / 3600;
    expect(localSiderealTime(new Date('2000-01-01T12:00:00Z'), 0)).toBeCloseTo(expected, 3);
  });

  it('경도 15도마다 항성시가 1시간씩 앞선다', () => {
    const date = new Date('2026-07-25T00:00:00Z');
    const base = localSiderealTime(date, 0);
    const east = localSiderealTime(date, 15);
    expect((east - base + 24) % 24).toBeCloseTo(1, 6);
  });

  it('항상 [0,24) 범위다', () => {
    for (let h = 0; h < 24; h += 1) {
      const t = localSiderealTime(new Date(Date.UTC(2026, 5, 10, h)), 126.978);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(24);
    }
  });
});

describe('solarLongitude', () => {
  it('2026년 춘분 무렵 태양 황경은 0도에 가깝다', () => {
    const lambda = solarLongitude(new Date('2026-03-20T14:46:00Z'));
    const diff = Math.min(lambda, 360 - lambda);
    expect(diff).toBeLessThan(0.5);
  });

  it('하지·추분·동지 황경은 각각 90·180·270도에 가깝다', () => {
    expect(solarLongitude(new Date('2026-06-21T08:24:00Z'))).toBeCloseTo(90, 0);
    expect(solarLongitude(new Date('2026-09-23T00:05:00Z'))).toBeCloseTo(180, 0);
    expect(solarLongitude(new Date('2026-12-21T20:50:00Z'))).toBeCloseTo(270, 0);
  });
});

describe('equationOfTime', () => {
  it('11월 초에는 약 +16분이다', () => {
    expect(equationOfTime(new Date('2026-11-03T12:00:00Z'))).toBeCloseTo(16.4, 0);
  });

  it('2월 중순에는 약 -14분이다', () => {
    expect(equationOfTime(new Date('2026-02-11T12:00:00Z'))).toBeCloseTo(-14.2, 0);
  });

  it('연중 -15분에서 +17분 사이에 머문다', () => {
    for (let d = 0; d < 365; d += 1) {
      const eot = equationOfTime(new Date(Date.UTC(2026, 0, 1) + d * 86400000));
      expect(eot).toBeGreaterThan(-15);
      expect(eot).toBeLessThan(17);
    }
  });
});

describe('sunTimes', () => {
  const SEOUL_LAT = 37.5665;
  const SEOUL_LON = 126.978;

  /** KST 기준 소수 시간으로 변환한다. */
  function kstHours(date: Date): number {
    const p = zonedParts(date, 'Asia/Seoul');
    return p.hour + p.minute / 60 + p.second / 3600;
  }

  it('서울 2026-06-21 일출은 05:11, 일몰은 19:57 부근이다', () => {
    const t = sunTimes(new Date('2026-06-21T03:00:00Z'), SEOUL_LAT, SEOUL_LON);
    expect(t.sunrise).not.toBeNull();
    expect(t.sunset).not.toBeNull();
    expect(kstHours(t.sunrise!)).toBeCloseTo(5 + 11 / 60, 1);
    expect(kstHours(t.sunset!)).toBeCloseTo(19 + 57 / 60, 1);
  });

  it('낮 길이와 밤 길이의 합은 24시간이다', () => {
    const t = sunTimes(new Date('2026-06-21T03:00:00Z'), SEOUL_LAT, SEOUL_LON);
    expect(t.dayLengthHours + t.nightLengthHours).toBeCloseTo(24, 6);
    expect(t.dayLengthHours).toBeCloseTo(14.76, 1);
  });

  it('동지에는 하지보다 낮이 짧다', () => {
    const summer = sunTimes(new Date('2026-06-21T03:00:00Z'), SEOUL_LAT, SEOUL_LON);
    const winter = sunTimes(new Date('2026-12-21T03:00:00Z'), SEOUL_LAT, SEOUL_LON);
    expect(winter.dayLengthHours).toBeLessThan(summer.dayLengthHours);
    expect(winter.dayLengthHours).toBeCloseTo(9.57, 1);
  });

  it('극지방의 백야와 극야는 null과 0/24시간으로 표현한다', () => {
    const midnightSun = sunTimes(new Date('2026-06-21T12:00:00Z'), 78.22, 15.65);
    expect(midnightSun.sunrise).toBeNull();
    expect(midnightSun.dayLengthHours).toBe(24);
    expect(midnightSun.nightLengthHours).toBe(0);

    const polarNight = sunTimes(new Date('2026-12-21T12:00:00Z'), 78.22, 15.65);
    expect(polarNight.sunset).toBeNull();
    expect(polarNight.dayLengthHours).toBe(0);
    expect(polarNight.nightLengthHours).toBe(24);
  });
});

describe('moonAge / moonPhaseFraction', () => {
  it('알려진 삭 시각의 월령은 하루 미만이다', () => {
    for (const iso of ['2000-01-06T18:14:00Z', '2024-01-11T11:57:00Z']) {
      expect(ageDistanceFromNew(moonAge(new Date(iso)))).toBeLessThan(1);
      expect(moonPhaseFraction(new Date(iso))).toBeLessThan(0.02);
    }
  });

  it('알려진 망 시각의 월령은 삭망월의 절반이고 조명률이 1에 가깝다', () => {
    const full = new Date('2024-01-25T17:54:00Z');
    expect(moonAge(full)).toBeCloseTo(SYNODIC_MONTH / 2, 0);
    expect(moonPhaseFraction(full)).toBeGreaterThan(0.98);
  });

  it('월령은 항상 [0, 삭망월) 범위이고 조명률은 [0,1]이다', () => {
    for (let d = 0; d < 400; d += 1) {
      const date = new Date(Date.UTC(2026, 0, 1) + d * 86400000);
      const age = moonAge(date);
      expect(age).toBeGreaterThanOrEqual(0);
      expect(age).toBeLessThan(SYNODIC_MONTH);
      const k = moonPhaseFraction(date);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(1);
    }
  });
});

describe('zodiacSign', () => {
  it('춘분 직후는 양자리다', () => {
    const s = zodiacSign(new Date('2026-03-25T00:00:00Z'));
    expect(s.index).toBe(0);
    expect(s.name).toBe('Aries');
    expect(s.nameKo).toBe('양자리');
  });

  it('7월 말은 사자자리다', () => {
    expect(zodiacSign(new Date('2026-07-25T00:00:00Z')).name).toBe('Leo');
  });
});

describe('seasonInfo', () => {
  it('7월은 여름이고 다음 사건은 추분이다', () => {
    const s = seasonInfo(new Date('2026-07-25T00:00:00Z'));
    expect(s.season).toBe('summer');
    expect(s.seasonKo).toBe('여름');
    expect(s.nextEvent).toBe('equinox');
    expect(s.nextEventDate.toISOString().slice(0, 10)).toBe('2026-09-23');
  });

  it('1월은 겨울이고 다음 사건은 춘분이다', () => {
    const s = seasonInfo(new Date('2026-01-10T00:00:00Z'));
    expect(s.season).toBe('winter');
    expect(s.nextEvent).toBe('equinox');
    expect(s.nextEventDate.toISOString().slice(0, 10)).toBe('2026-03-20');
  });

  it('5월은 봄이고 다음 사건은 하지다', () => {
    const s = seasonInfo(new Date('2026-05-01T00:00:00Z'));
    expect(s.season).toBe('spring');
    expect(s.nextEvent).toBe('solstice');
    expect(s.nextEventDate.toISOString().slice(0, 10)).toBe('2026-06-21');
  });
});
