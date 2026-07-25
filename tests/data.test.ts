// 도시·항성 데이터 테이블의 정합성 테스트

import { describe, it, expect } from 'vitest';
import { WORLD_CITIES, DEFAULT_OWNER_CITY, cityTime } from '../src/core/cities';
import { BRIGHT_STARS, CONSTELLATION_LINES } from '../src/core/stars';
import { timeZoneOffsetMs } from '../src/core/timezone';

describe('WORLD_CITIES', () => {
  it('정확히 24개다', () => {
    expect(WORLD_CITIES).toHaveLength(24);
  });

  it('표준시 오프셋이 UTC-11부터 +12까지 한 시간 간격으로 빠짐없이 분포한다', () => {
    // 서머타임은 항상 시계를 앞당기므로 1월·7월 중 작은 쪽이 표준시 오프셋이다.
    const january = new Date('2026-01-15T00:00:00Z');
    const july = new Date('2026-07-15T00:00:00Z');
    const offsets = WORLD_CITIES.map((c) =>
      Math.min(
        timeZoneOffsetMs(january, c.timeZone),
        timeZoneOffsetMs(july, c.timeZone),
      ) / 3600000,
    );
    const sorted = [...offsets].sort((a, b) => a - b);
    expect(sorted).toEqual(Array.from({ length: 24 }, (_, i) => i - 11));
  });

  it('시간대 식별자와 좌표가 유효하다', () => {
    for (const city of WORLD_CITIES) {
      expect(city.nameKo.length).toBeGreaterThan(0);
      expect(() => timeZoneOffsetMs(new Date(), city.timeZone)).not.toThrow();
      expect(Math.abs(city.latitudeDeg)).toBeLessThanOrEqual(90);
      expect(Math.abs(city.longitudeDeg)).toBeLessThanOrEqual(180);
    }
  });

  it('기본 오너 도시는 서울이다', () => {
    expect(DEFAULT_OWNER_CITY.name).toBe('Seoul');
    expect(DEFAULT_OWNER_CITY.timeZone).toBe('Asia/Seoul');
    expect(WORLD_CITIES).toContain(DEFAULT_OWNER_CITY);
  });
});

describe('cityTime', () => {
  it('현지 시각을 시간대에 맞게 돌려준다', () => {
    const instant = new Date('2026-07-25T03:00:00Z');
    expect(cityTime(DEFAULT_OWNER_CITY, instant).hour).toBe(12);
    const london = WORLD_CITIES.find((c) => c.name === 'London')!;
    expect(cityTime(london, instant).hour).toBe(4); // 서머타임 적용
  });

  it('낮과 밤이 지구 반대편에서 서로 반대다', () => {
    const instant = new Date('2026-07-25T03:00:00Z'); // 서울 정오
    const seoul = cityTime(DEFAULT_OWNER_CITY, instant);
    const newYork = cityTime(WORLD_CITIES.find((c) => c.name === 'New York')!, instant);
    expect(seoul.isDay).toBe(true);
    expect(newYork.isDay).toBe(false);
  });
});

describe('BRIGHT_STARS', () => {
  it('120~150개 범위다', () => {
    expect(BRIGHT_STARS.length).toBeGreaterThanOrEqual(120);
    expect(BRIGHT_STARS.length).toBeLessThanOrEqual(150);
  });

  it('좌표와 등급이 유효 범위 안이다', () => {
    for (const star of BRIGHT_STARS) {
      expect(star.raHours).toBeGreaterThanOrEqual(0);
      expect(star.raHours).toBeLessThan(24);
      expect(star.decDeg).toBeGreaterThanOrEqual(-90);
      expect(star.decDeg).toBeLessThanOrEqual(90);
      expect(star.magnitude).toBeGreaterThanOrEqual(-2);
      expect(star.magnitude).toBeLessThanOrEqual(3.6);
    }
  });

  it('이름이 중복되지 않는다', () => {
    const names = BRIGHT_STARS.map((s) => s.name).filter(Boolean);
    expect(new Set(names).size).toBe(names.length);
  });

  it('대표적인 1등성이 실제 좌표로 들어 있다', () => {
    const byName = new Map(BRIGHT_STARS.map((s) => [s.name, s]));
    expect(byName.get('Sirius')!.magnitude).toBeCloseTo(-1.46, 2);
    expect(byName.get('Sirius')!.raHours).toBeCloseTo(6.75, 1);
    expect(byName.get('Canopus')!.decDeg).toBeCloseTo(-52.7, 1);
    expect(byName.get('Arcturus')!.raHours).toBeCloseTo(14.26, 1);
    expect(byName.get('Vega')!.decDeg).toBeCloseTo(38.78, 1);
    expect(byName.get('Polaris')!.decDeg).toBeGreaterThan(89);
  });
});

describe('CONSTELLATION_LINES', () => {
  it('모든 인덱스가 카탈로그 범위 안이고 자기 자신을 잇지 않는다', () => {
    for (const [a, b] of CONSTELLATION_LINES) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(BRIGHT_STARS.length);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(BRIGHT_STARS.length);
      expect(a).not.toBe(b);
    }
  });

  it('중복 선분이 없다', () => {
    const keys = CONSTELLATION_LINES.map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('북두칠성 7개 별이 6개 선분으로 이어져 있다', () => {
    const dipper = ['Dubhe', 'Merak', 'Phecda', 'Megrez', 'Alioth', 'Mizar', 'Alkaid'].map((n) =>
      BRIGHT_STARS.findIndex((s) => s.name === n),
    );
    const inside = CONSTELLATION_LINES.filter(
      ([a, b]) => dipper.includes(a) && dipper.includes(b),
    );
    expect(inside.length).toBeGreaterThanOrEqual(6);
  });
});
