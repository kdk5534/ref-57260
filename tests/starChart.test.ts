// 별자리 차트 검증 — 디스크가 하늘과 같은 쪽으로 도는지, 태양 바늘과 황도 홈이 태양을 그날의 하늘 자리에 세우고 그 홈에서 걸리지 않는지 확인하는 테스트
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { createAppState } from '../src/appState';
import { WORLD_CITIES } from '../src/core/cities';
import { equationOfTime, localSiderealTime } from '../src/core/astronomy';
import { applyBackHands } from '../src/dials/dialBindings';
import { STAR_CHART, STAR_SUN, eclipticRadius, starRadius } from '../src/dials/dialLayout';
import { ASSUMED as A } from './energy/budget';

const DEG = Math.PI / 180;
const movement = createMovement(createMaterials());
const kinematics = new MovementKinematics(movement);
const app = createAppState();
let elapsed = 0;

/** 시계를 UTC 시각과 도시에 맞추고 한 번 돌린다. */
function show(utc: string, city = 'Seoul'): void {
  app.engine.setTime(new Date(utc));
  app.ownerCity = WORLD_CITIES.find((c) => c.name === city)!;
  kinematics.setOwnerCity(app.ownerCity);
  for (let i = 0; i < 4; i += 1) {
    elapsed += 0.05;
    kinematics.update({
      trainMs: app.engine.trainMs, setMs: app.engine.setMs, running: true, movementWind: 1, strikingWind: 1, alarmWind: 1,
      wound: app.engine.wound, chronograph: app.chrono, elapsedSeconds: elapsed, dtSeconds: 0.05,
      displayTimeZone: app.ownerCity.timeZone, secondZoneMs: app.secondZone.offsetMs, cityTurn: app.secondZone.cityTurn, crownPosition: 'winding', sonnerieMode: 'grande',
      nightSilence: true, alarmHour: 7, alarmMinute: 0, alarmEnabled: false, alarmSound: 'plain',
    });
  }
}

const wrap = (deg: number): number => ((((deg % 360) + 540) % 360) - 180);
/** 적경 ra(도)의 별이 자오선(창의 위)에서 시계 방향으로 간 각(도). 지도에는 적경이 시계 방향으로 찍혀 있다. */
const starClock = (ra: number): number => wrap(ra - kinematics.drivenHands.starDisc / DEG);

const DATES = ['2026-01-21T03:32:00Z', '2026-06-21T03:32:00Z', '2026-06-21T14:05:00Z', '2031-10-02T20:47:00Z'];

describe('별자리 디스크', () => {
  it('지방 항성시와 적경이 같은 별이 어느 계절에나 자오선에 온다', () => {
    for (const city of ['Seoul', 'New York']) {
      for (const utc of DATES) {
        show(utc, city);
        const lst = localSiderealTime(app.engine.now, app.ownerCity.longitudeDeg);
        expect(Math.abs(starClock(lst * 15)), `${city} ${utc}`).toBeLessThan(0.5);
      }
    }
  });

  it('하늘은 북극을 가운데 두고 시계 반대 방향으로 돌아, 동쪽(오른쪽)의 별이 여섯 시간 뒤 자오선에 온다', () => {
    show('2026-06-21T03:32:00Z');
    const ra = localSiderealTime(app.engine.now, app.ownerCity.longitudeDeg) * 15 + 90;
    expect(starClock(ra)).toBeCloseTo(90, 0);
    show('2026-06-21T09:31:01Z');
    expect(starClock(ra)).toBeCloseTo(0, 0);
  });
});

/** 태양 구슬이 선 자리: 자오선에서 시계 방향으로 간 각(도)과 북극에서의 거리(mm). */
function sun(): { clock: number; r: number } {
  applyBackHands(movement.dials.back, { driven: kinematics.drivenHands });
  const { x, y } = movement.dials.back.sunMarker!.position;
  return { clock: Math.atan2(x, y) / DEG, r: Math.hypot(x, y) };
}

describe('별자리 위 태양', () => {
  it('지방 평균 정오에 자오선에 오고, 여섯 시간 뒤에는 서쪽(왼쪽)에 있다', () => {
    for (const city of ['Seoul', 'New York']) {
      const { longitudeDeg } = WORLD_CITIES.find((c) => c.name === city)!;
      for (const day of ['2026-01-21', '2026-06-21', '2033-11-03']) {
        const noon = Date.parse(`${day}T12:00:00Z`) - longitudeDeg * 240000;
        show(new Date(noon).toISOString(), city);
        expect(Math.abs(sun().clock), `${city} ${day}`).toBeLessThan(0.1);
        show(new Date(noon + 6 * 3600000).toISOString(), city);
        expect(sun().clock, `${city} ${day}`).toBeCloseTo(-90, 0);
      }
    }
  });

  it('한 해 내내 진짜 태양의 자리에서 시간방정식만큼만 떨어져 황도 위를 지난다', () => {
    for (let k = 0; k < 24; k += 1) {
      const at = new Date(Date.UTC(2027, 0, 5) + k * 15.2 * 86400000);
      show(at.toISOString());
      const { clock, r } = sun();
      /** 태양의 적경(도)과, 진짜 태양의 적경. 평균 태양이 진짜보다 늦은 만큼이 시간방정식이다. */
      const ra = wrap(clock + kinematics.drivenHands.starDisc / DEG);
      const solarHours = (at.getTime() % 86400000) / 3600000 - 12 + equationOfTime(at) / 60;
      const real = wrap(localSiderealTime(at, 0) * 15 - solarHours * 15);
      expect(Math.abs(wrap(ra - real)), at.toISOString()).toBeLessThan(4.3);
      expect(Math.abs(wrap(ra - real - equationOfTime(at) / 4)), at.toISOString()).toBeLessThan(0.3);
      expect(r).toBeCloseTo(eclipticRadius(ra * DEG), 9);
    }
  });

  it('디스크보다 회귀년에 꼭 한 바퀴 늦게 돈다', () => {
    const turns = (utc: string): number => {
      show(utc);
      return (kinematics.drivenHands.starDisc - kinematics.drivenHands.starSun) / (2 * Math.PI);
    };
    const from = turns('2020-03-20T03:50:00Z');
    expect(turns('2040-03-20T00:12:00Z') - from).toBeCloseTo(20, 1);
  });

  it('구슬은 바늘의 홈과 디스크의 홈을 벗어나지 않고, 디스크·바늘·판 사이에 틈을 두고 얹힌다', () => {
    const { groove, pin, collar, neck, arm, hub, head } = STAR_SUN;
    const top = STAR_CHART.z0 + STAR_CHART.thickness;
    expect(groove.half).toBeGreaterThan(pin.radius);
    expect(collar.radius).toBeGreaterThan(groove.half + 0.05);
    expect(arm.slot).toBeGreaterThan(neck);
    expect(collar.radius).toBeGreaterThan(arm.slot + 0.05);
    const stack = [STAR_CHART.z0, groove.floor, pin.bottom, top, collar.bottom, collar.top, arm.bottom, arm.top, head.bottom, head.bottom + head.thickness, STAR_CHART.pocketCeiling];
    stack.slice(1).forEach((z, i) => expect(z - stack[i], `${stack[i]} → ${z}`).toBeGreaterThan(0.004));
    expect(hub.bottom).toBeGreaterThan(top);
    // 디스크의 바깥 반지름과 가운데 구멍이 홈을 넉넉히 두른다.
    expect(starRadius(-23.44)).toBeLessThan(STAR_CHART.radius - 1);
  });

  it('황도 홈은 바늘이 미는 쪽에서 마찰각보다 훨씬 완만하게 비켜, 핀이 걸리지 않는다', () => {
    let steepest = 0;
    for (let a = 0; a < 360; a += 1) {
      const slope = (eclipticRadius((a + 0.5) * DEG) - eclipticRadius((a - 0.5) * DEG)) / DEG / eclipticRadius(a * DEG);
      steepest = Math.max(steepest, Math.atan(Math.abs(slope)));
    }
    // 핀은 두 홈의 옆면에 모두 마찰을 받는다. 홈의 기울기와 두 마찰각을 더해도 직각까지 여유가 넉넉해야 한다.
    expect(steepest / DEG).toBeLessThan(20);
    expect(steepest + 2 * Math.atan(A.friction)).toBeLessThan((60 * DEG));
  });
});
