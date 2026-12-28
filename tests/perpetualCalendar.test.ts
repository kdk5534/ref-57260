// 퍼페추얼 캘린더 기구(캠 테이블·스타 점프·그랑 르비에·ISO 주차) 검증

import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { TimeEngine } from '../src/core/timeEngine';
import { Chronograph } from '../src/core/chronograph';
import { gregorianInfo, isLeapYear, daysInMonth } from '../src/core/gregorian';
import {
  buildPerpetualCalendar, buildPerpetualCalendarGraph, calendarDriveMs, calendarPhaseAt,
  dayStateOf, mechanicalDayIndex, monthLengthFromCams, monthSnailProfile, leapCamProfile,
  monthSnailRadiusAt, leapCamRadiusAt, readCalendar, readStarStep, jumperLift,
  CalendarStarNode, CAL_IDS, CAL_TEETH, CAL_POS, CAL_RADIUS, CAL_MODULE, CAL_LOWER_MODULE, CAL_SLICE,
  CYCLE_DAYS, JUMP_WINDOW_HOURS, MONTH_SNAIL_LENGTHS, LEAP_CAM_FEBRUARY,
  BASCULE_GEOMETRY, LEAP_LEVER_GEOMETRY, DATE_LEVER_STEP, followerAngle,
  type CalendarReadout,
} from '../src/movement/modules/perpetualCalendar';
import { BLADE_WIDTH } from '../src/geometry/flatPart';
import * as THREE from 'three';

const mats = createMaterials();
const TWO_PI = Math.PI * 2;

/** 실제 조립과 같은 부품으로 그래프를 만들어 시각을 넣고 표시값을 읽는 헬퍼. */
function makeRig(): (driveMs: number) => CalendarReadout {
  const handle = buildPerpetualCalendar(mats);
  const discs = {
    dayWheel: new THREE.Object3D(),
    monthWheel: new THREE.Object3D(),
  };
  const graph = buildPerpetualCalendarGraph(handle, discs);
  return (driveMs: number): CalendarReadout =>
    readCalendar(graph.evaluate(driveMs), calendarPhaseAt(driveMs).day.year);
}

describe('캠 프로파일 데이터', () => {
  it('12개월 스네일 칸이 30/31일과 2월 최심 칸을 준다', () => {
    expect(MONTH_SNAIL_LENGTHS).toEqual([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
    // 반지름이 깊을수록 짧은 달이다.
    expect(monthSnailRadiusAt(1)).toBeLessThan(monthSnailRadiusAt(3));
    expect(monthSnailRadiusAt(3)).toBeLessThan(monthSnailRadiusAt(0));
  });

  it('48개월 캠은 4년에 한 번만 2월 칸이 얕다', () => {
    expect(LEAP_CAM_FEBRUARY).toEqual([28, 28, 28, 29]);
    const febRadii = [0, 1, 2, 3].map((p) => leapCamRadiusAt(p * 12 + 1));
    expect(febRadii[0]).toBe(febRadii[1]);
    expect(febRadii[1]).toBe(febRadii[2]);
    expect(febRadii[3]).toBeGreaterThan(febRadii[0]);
    // 2월이 아닌 칸은 전부 같은 기본 반지름이다.
    const base = leapCamRadiusAt(0);
    for (let s = 0; s < 48; s += 1) {
      if (s % 12 !== 1) expect(leapCamRadiusAt(s)).toBe(base);
    }
  });

  it('두 캠이 48칸 전부의 월 길이를 정확히 준다', () => {
    let total = 0;
    for (let s = 0; s < 48; s += 1) {
      const month = (s % 12) + 1;
      const cyclePos = Math.floor(s / 12);
      // 주기 위치 3이 연도 %4 === 0(윤년 칸)이다.
      const year = 2020 + cyclePos + 1;
      const len = monthLengthFromCams(s % 12, s);
      expect(len).toBe(daysInMonth(year, month));
      total += len;
    }
    expect(total).toBe(CYCLE_DAYS);
  });

  it('캠 프로파일 함수가 팔로워 접촉 방향에서 해당 칸 반지름을 준다', () => {
    // 캠 각도 = -(2π/steps)·step 일 때 팔로워는 그 칸을 읽는다.
    for (let s = 0; s < 12; s += 1) {
      const camAngle = -(TWO_PI / 12) * s;
      expect(monthSnailProfile(BASCULE_GEOMETRY.pivotAngle - camAngle)).toBe(monthSnailRadiusAt(s));
    }
    for (let s = 0; s < 48; s += 1) {
      const camAngle = -(TWO_PI / 48) * s;
      expect(leapCamProfile(LEAP_LEVER_GEOMETRY.pivotAngle - camAngle)).toBe(leapCamRadiusAt(s));
    }
  });

  it('그랑 르비에는 짧은 달일수록 캠 깊이만큼 더 안으로 들어간다', () => {
    const angleFor = (step: number): number =>
      followerAngle(monthSnailProfile, BASCULE_GEOMETRY, -(TWO_PI / 12) * step);
    // 캠이 깊을수록(짧은 달) 롤러가 안쪽으로 내려가 레버 각도가 작아진다: 2월 < 4월(30일) < 1월(31일).
    expect(angleFor(1)).toBeLessThan(angleFor(3));
    expect(angleFor(3)).toBeLessThan(angleFor(0));
  });

  it('윤년 레버는 2월 칸에서만 움직인다', () => {
    const angleFor = (step: number): number =>
      followerAngle(leapCamProfile, LEAP_LEVER_GEOMETRY, -(TWO_PI / 48) * step);
    const base = angleFor(0);
    expect(angleFor(1)).not.toBeCloseTo(base, 6);
    expect(angleFor(37)).not.toBeCloseTo(base, 6);
    // 윤년 칸(주기 위치 3의 2월)은 평년 2월 칸보다 얕아 레버가 덜 내려간다.
    expect(angleFor(37)).toBeGreaterThan(angleFor(1));
    expect(angleFor(37)).toBeLessThan(base);
    expect(angleFor(12)).toBeCloseTo(base, 12);
  });
});

describe('기구 출력 일 스윕 2000-01-01 ~ 2099-12-31', () => {
  const readAt = makeRig();

  it('매일 정오의 기구 표시가 gregorianInfo와 완전히 일치한다', () => {
    let checked = 0;
    let mismatch: string | null = null;
    const start = mechanicalDayIndex(2000, 1, 1);
    const end = mechanicalDayIndex(2099, 12, 31);
    for (let d = start; d <= end && mismatch === null; d += 1) {
      const s = dayStateOf(d);
      const r = readAt(calendarDriveMs(s.year, s.month, s.day, 12, 0, 0));
      const g = gregorianInfo(new Date(Date.UTC(s.year, s.month - 1, s.day, 12)), 'UTC');
      if (
        r.day !== g.day || r.month !== g.month || r.year !== g.year
        || r.dayOfWeek !== g.dayOfWeek || r.dayOfWeekKo !== g.dayOfWeekKo
        || r.leapCycleYear !== g.leapCycleYear || r.isLeapCamYear !== g.isLeapYear
        || r.isoWeek !== g.isoWeek || r.daysInMonth !== g.daysInMonth
      ) {
        mismatch = `${g.year}-${g.month}-${g.day}: 기구 ${JSON.stringify(r)} vs 오라클 ${JSON.stringify(g)}`;
      }
      checked += 1;
    }
    expect(mismatch).toBeNull();
    expect(checked).toBe(36525);
  });
});

describe('윤년 경계', () => {
  const readAt = makeRig();
  const noon = (y: number, m: number, d: number): CalendarReadout =>
    readAt(calendarDriveMs(y, m, d, 12, 0, 0));

  it('2024-02-28 → 29 → 03-01 (윤년)', () => {
    expect(noon(2024, 2, 28).day).toBe(28);
    expect(noon(2024, 2, 29).day).toBe(29);
    expect(noon(2024, 2, 29).daysInMonth).toBe(29);
    const march = noon(2024, 3, 1);
    expect(march.day).toBe(1);
    expect(march.month).toBe(3);
    expect(march.daysInMonth).toBe(31);
  });

  it('2023-02-28 다음날은 03-01 (평년)', () => {
    expect(noon(2023, 2, 28).daysInMonth).toBe(28);
    const next = readAt(calendarDriveMs(2023, 2, 28, 12, 0, 0) + 86400000);
    expect(next.month).toBe(3);
    expect(next.day).toBe(1);
  });

  it('2000-02-29가 존재한다 (400년 규칙 — 4년 캠도 우연히 맞는 해)', () => {
    expect(isLeapYear(2000)).toBe(true);
    const r = noon(2000, 2, 29);
    expect(r.day).toBe(29);
    expect(r.month).toBe(2);
    expect(r.leapCycleYear).toBe(4);
  });

  it('12-31 → 01-01 연 전환에서 월·날짜가 함께 넘어간다', () => {
    const last = noon(2024, 12, 31);
    expect(last.month).toBe(12);
    expect(last.day).toBe(31);
    const next = readAt(calendarDriveMs(2024, 12, 31, 12, 0, 0) + 86400000);
    expect(next.year).toBe(2025);
    expect(next.month).toBe(1);
    expect(next.day).toBe(1);
    expect(next.leapCycleYear).toBe(1);
  });

  it('그랑 르비에가 월말에 여러 칸을 한 번에 넘긴다', () => {
    const star = new CalendarStarNode({
      id: 'test', driverId: 'x', teeth: CAL_TEETH.dateStar, step: (d) => d.day - 1,
    });
    const advanceOn = (y: number, m: number, d: number): number =>
      star.advanceAt(dayStateOf(mechanicalDayIndex(y, m, d)));
    expect(advanceOn(2024, 1, 15)).toBe(1);   // 달 중간
    expect(advanceOn(2024, 1, 31)).toBe(1);   // 31일 달 → 1칸
    expect(advanceOn(2024, 4, 30)).toBe(2);   // 30일 달 → 2칸
    expect(advanceOn(2024, 2, 29)).toBe(3);   // 29일 2월 → 3칸
    expect(advanceOn(2023, 2, 28)).toBe(4);   // 28일 2월 → 4칸
  });
});

describe('자정 점프 위상', () => {
  const readAt = makeRig();

  it('23:59 이전에는 그날 날짜를 유지하고 00:0x에는 다음 날짜다', () => {
    const base = { y: 2026, m: 7, d: 28 };
    expect(readAt(calendarDriveMs(base.y, base.m, base.d, 12, 0, 0)).day).toBe(28);
    expect(readAt(calendarDriveMs(base.y, base.m, base.d, 23, 58, 59)).day).toBe(28);
    expect(readAt(calendarDriveMs(base.y, base.m, base.d, 23, 59, 0)).day).toBe(28);
    expect(readAt(calendarDriveMs(base.y, base.m, base.d + 1, 0, 0, 30)).day).toBe(29);
    expect(readAt(calendarDriveMs(base.y, base.m, base.d + 1, 0, 5, 0)).day).toBe(29);
  });

  it('점프 창 안에서 스타 각도가 단조 증가한다', () => {
    const star = new CalendarStarNode({
      id: 'test', driverId: 'x', teeth: CAL_TEETH.dateStar, step: (d) => d.day - 1,
    });
    const startMs = calendarDriveMs(2026, 7, 28, 23, 59, 0);
    let prev = star.progressAt(startMs);
    expect(prev).toBe(27);
    const windowMs = JUMP_WINDOW_HOURS * 3600000;
    for (let i = 1; i <= 60; i += 1) {
      const p = star.progressAt(startMs + (windowMs * i) / 60);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
    // 자정에 정확히 다음 칸이다.
    expect(prev).toBeCloseTo(28, 9);
  });

  it('점프하지 않는 스타는 창 안에서도 정지한다', () => {
    // 월 휠은 달이 바뀌지 않는 날 밤에는 advance가 0이다.
    const star = new CalendarStarNode({
      id: 'test', driverId: 'x', teeth: CAL_TEETH.monthStar, step: (d) => d.month - 1,
    });
    const ms = calendarDriveMs(2026, 7, 15, 23, 59, 30);
    expect(star.progressAt(ms)).toBe(6);
    expect(star.advanceAt(dayStateOf(mechanicalDayIndex(2026, 7, 15)))).toBe(0);
    expect(star.advanceAt(dayStateOf(mechanicalDayIndex(2026, 7, 31)))).toBe(1);
  });

  it('점퍼 젖힘은 톱니 골에서 0이고 중간에서 최대다', () => {
    expect(jumperLift(3, 0.22)).toBeCloseTo(0, 12);
    expect(jumperLift(3.5, 0.22)).toBeCloseTo(0.22, 12);
    expect(jumperLift(4, 0.22)).toBeCloseTo(0, 12);
  });
});

describe('ISO 8601 주차 휠', () => {
  const readAt = makeRig();
  const noon = (y: number, m: number, d: number): CalendarReadout =>
    readAt(calendarDriveMs(y, m, d, 12, 0, 0));

  it('53주 해(2020·2026)는 W53을 표시한다', () => {
    expect(noon(2020, 12, 31).isoWeek).toBe(53);
    expect(noon(2026, 12, 31).isoWeek).toBe(53);
    // 52주 해는 W53이 나오지 않는다.
    expect(noon(2025, 12, 31).isoWeek).toBe(1);
  });

  it('2027-01-01은 W53이다 (연초 경계)', () => {
    expect(noon(2027, 1, 1).isoWeek).toBe(53);
    expect(dayStateOf(mechanicalDayIndex(2027, 1, 1)).isoWeekYear).toBe(2026);
    expect(noon(2027, 1, 4).isoWeek).toBe(1);
  });

  it('주차 휠은 월요일에만 넘어간다', () => {
    const star = new CalendarStarNode({
      id: 'test', driverId: 'x', teeth: CAL_TEETH.weekStar, step: (d) => d.isoWeek - 1,
    });
    const monday = mechanicalDayIndex(2026, 7, 27); // 월요일
    expect(dayStateOf(monday).isoDow).toBe(1);
    for (let i = 0; i < 7; i += 1) {
      const d = dayStateOf(monday + i);
      // i=6(일요일)에 다음날이 월요일이라 그때만 1칸 이송한다.
      expect(star.advanceAt(d)).toBe(i === 6 ? 1 : 0);
    }
  });

  it('52주 해 연말에는 보정 핑거가 한 칸을 더 민다', () => {
    const star = new CalendarStarNode({
      id: 'test', driverId: 'x', teeth: CAL_TEETH.weekStar, step: (d) => d.isoWeek - 1,
    });
    // 2025는 52주 해다. W52 → W01은 53치 휠에서 2칸 이송이다.
    const sunday = mechanicalDayIndex(2025, 12, 28);
    expect(dayStateOf(sunday).isoWeek).toBe(52);
    expect(dayStateOf(sunday).isoDow).toBe(7);
    expect(star.advanceAt(dayStateOf(sunday))).toBe(2);
    // 2026은 53주 해라 W53 → W01이 1칸이다.
    const sunday2 = mechanicalDayIndex(2027, 1, 3);
    expect(dayStateOf(sunday2).isoWeek).toBe(53);
    expect(star.advanceAt(dayStateOf(sunday2))).toBe(1);
  });
});

describe('2100년 — 4년 주기 기계 캠의 정직한 한계', () => {
  const readAt = makeRig();

  it('2100-02-28 다음날 기구는 2/29를 표시한다 (실물 재현)', () => {
    expect(isLeapYear(2100)).toBe(false);
    const next = readAt(calendarDriveMs(2100, 2, 28, 12, 0, 0) + 86400000);
    expect(next.month).toBe(2);
    expect(next.day).toBe(29);
    // 오라클은 같은 날을 3월 1일로 본다.
    expect(daysInMonth(2100, 2)).toBe(28);
  });

  it('한계는 48개월 캠 데이터에서 나온다 (2100은 주기 위치 4)', () => {
    expect(dayStateOf(mechanicalDayIndex(2100, 2, 1)).leapCycleYear).toBe(4);
    expect(monthLengthFromCams(1, 3 * 12 + 1)).toBe(29);
  });
});

describe('날짜 레버', () => {
  const handle = buildPerpetualCalendar(mats);
  const graph = buildPerpetualCalendarGraph(handle, { dayWheel: new THREE.Object3D(), monthWheel: new THREE.Object3D() });
  handle.group.updateMatrixWorld(true);
  /** 메시 위의 점(월드 xy): 삼각형 모서리마다 꼭짓점과 사이 점 셋. */
  const surface = (mesh: THREE.Mesh): THREE.Vector2[] => {
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.index;
    const at = (k: number): THREE.Vector3 =>
      new THREE.Vector3().fromBufferAttribute(pos, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
    const pts: THREE.Vector2[] = [];
    for (let k = 0; k < (index ?? pos).count; k += 3) {
      const tri = [at(k), at(k + 1), at(k + 2)];
      tri.forEach((a, i) => {
        for (const f of [0, 0.25, 0.5, 0.75]) {
          const p = a.clone().lerp(tri[(i + 1) % 3], f);
          pts.push(new THREE.Vector2(p.x, p.y));
        }
      });
    }
    return pts;
  };
  const day = 86400000;
  const start = calendarDriveMs(2026, 1, 1, 12, 0, 0);
  const [body] = handle.dateLever.children as THREE.Mesh[];

  it('1일에서 31일까지 하루 1.2°씩 돌고, 월말에 1일로 되돌아간다', () => {
    const at = (d: number): number => graph.evaluate(start + d * day).get(CAL_IDS.dateLever)!;
    const first = at(0);
    for (let d = 0; d < 31; d++) expect(at(d) - first).toBeCloseTo(d * DATE_LEVER_STEP, 5);
    expect(at(31)).toBeCloseTo(first, 5);
  });

  it('팔은 어느 날에도 스네일에 닿지 않고, 스프링은 꼬리에 붙어 따라간다', () => {
    const spring = handle.dateLeverSpring;
    spring.geometry.computeBoundingBox();
    const bladeLength = spring.geometry.boundingBox!.max.x;
    let arm = Infinity;
    const tail: number[] = [];
    const bin = (p: THREE.Vector2): number => Math.floor(((Math.atan2(p.y, p.x) + TWO_PI) % TWO_PI) / (TWO_PI / 360));
    for (let d = 0; d < 31; d++) {
      graph.evaluate(start + d * day);
      handle.group.updateMatrixWorld(true);
      const lever = surface(body);
      // 스네일의 1°마다 가장 바깥 반지름.
      const rim = new Array<number>(360).fill(0);
      for (const q of surface(handle.dateSnail)) rim[bin(q)] = Math.max(rim[bin(q)], q.length());
      for (const p of lever) arm = Math.min(arm, p.length() - rim[bin(p)]);
      const blade = new THREE.Line3(spring.position.clone().setZ(0), spring.localToWorld(new THREE.Vector3(bladeLength, 0, 0)).setZ(0));
      const pivot = new THREE.Vector2(CAL_POS.dateLever.x, CAL_POS.dateLever.y);
      const near = lever.filter((p) => p.y < pivot.y && p.distanceTo(pivot) > 0.7);
      tail.push(Math.min(...near.map((p) => {
        const v = new THREE.Vector3(p.x, p.y, 0);
        return blade.closestPointToPoint(v, true, new THREE.Vector3()).distanceTo(v) - BLADE_WIDTH / 2;
      })));
    }
    expect(arm).toBeGreaterThan(0.1);
    expect(Math.min(...tail)).toBeGreaterThan(0.005);
    // 꼬리 위의 표본 간격(약 0.3) 때문에 실제 틈 0.05가 0.1까지로 재어진다.
    expect(Math.max(...tail)).toBeLessThan(0.12);
  });
});

describe('배치·조립', () => {
  const movement = createMovement(mats);

  it('신규 부품 27개가 전부 그룹 B로 등록된다', () => {
    expect(movement.perpetualCalendar.parts).toHaveLength(27);
    for (const p of movement.perpetualCalendar.parts) expect(p.groupId).toBe('B');
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);
    for (const id of ['twentyFourHourWheel', 'dateFinger', 'dateStar', 'dateJumper',
      'dayStar', 'monthStar', 'monthSnail', 'grandeBascule', 'leapStar', 'leapCam',
      'leapCamLever', 'weekStar', 'weekAdvanceFinger', 'weekCorrectionFinger']) {
      expect(ids.has(id)).toBe(true);
    }
  });

  it('전달 트레인 축간거리가 피치 반지름 합과 일치하고 감속비가 정확히 2다', () => {
    const r = (teeth: number, module = CAL_MODULE): number => (teeth * module) / 2;
    const hourWheelPitch = (32 * 0.5) / 2; // 모션 웍스 아워 휠
    expect(CAL_POS.transfer.length()).toBeCloseTo(hourWheelPitch + r(CAL_TEETH.transferUpper), 2);
    expect(CAL_POS.transfer.distanceTo(CAL_POS.twentyFourHour))
      .toBeCloseTo(r(CAL_TEETH.transferLower, CAL_LOWER_MODULE) + r(CAL_TEETH.twentyFourHour, CAL_LOWER_MODULE), 2);
    const ratio = (32 / CAL_TEETH.transferUpper) * (CAL_TEETH.transferLower / CAL_TEETH.twentyFourHour);
    expect(ratio).toBeCloseTo(0.5, 12);
  });

  it('핑거 도달 반지름 + 스타 이끝 반지름 = 축간거리다', () => {
    const P = CAL_POS;
    const R = CAL_RADIUS;
    expect(P.twentyFourHour.length()).toBeCloseTo(R.dateFinger + R.dateStarTip, 3);
    expect(P.twentyFourHour.distanceTo(P.dayStar)).toBeCloseTo(R.dateFinger + R.dayStarTip, 3);
    expect(P.dateStar.distanceTo(P.monthStar)).toBeCloseTo(R.monthFinger + R.monthStarTip, 2);
    expect(P.dayStar.distanceTo(P.weekStar)).toBeCloseTo(R.weekFinger + R.weekStarTip, 2);
    expect(P.monthStar.distanceTo(P.weekStar)).toBeCloseTo(R.yearFinger + R.weekStarTip, 2);
    expect(P.monthStar.distanceTo(P.leapStar)).toBeCloseTo(R.leapFinger + R.leapStarTip, 2);
  });

  it('캘린더 층이 앞 플레이트와 기존 디스크 사이에 들어간다', () => {
    const zs = Object.values(CAL_SLICE);
    // 월·히브리 표시 휠 윗면 10.93(z 10.78, 두께 0.3)과 앞 플레이트 아랫면 13.2 사이(Q8g).
    expect(Math.min(...zs) - 0.11).toBeGreaterThan(10.93);
    expect(Math.max(...zs) + 0.11).toBeLessThan(13.2);
    // 앞 플레이트의 필러와 관통축이 서는 가장자리(반지름 21 밖)를 넘지 않는다.
    const snailMax = Math.max(...Array.from({ length: 12 }, (_, i) => monthSnailRadiusAt(i)));
    const leapMax = Math.max(...Array.from({ length: 48 }, (_, i) => leapCamRadiusAt(i)));
    const outermost = Math.max(
      CAL_POS.dateStar.length() + CAL_RADIUS.dateStarTip,
      CAL_POS.monthStar.length() + snailMax,
      CAL_POS.leapStar.length() + leapMax,
      CAL_POS.monthStar.length() + CAL_RADIUS.monthStarTip,
      CAL_POS.weekStar.length() + CAL_RADIUS.weekStarTip,
      CAL_POS.leapStar.length() + CAL_RADIUS.leapStarTip,
      CAL_POS.dateStar.length() + CAL_RADIUS.monthFinger,
    );
    expect(outermost).toBeLessThan(21);
  });

  it('그래프 노드 29개가 각 부품 오브젝트에 회전을 기록한다', () => {
    const handle = buildPerpetualCalendar(mats);
    const discs = {
      dayWheel: new THREE.Object3D(),
      monthWheel: new THREE.Object3D(),
    };
    const graph = buildPerpetualCalendarGraph(handle, discs);
    // CAL_IDS 24개와 점퍼 판스프링 4개(Q8g), 날짜 레버 스프링 1개, 시험대 아워 휠 1개.
    expect(graph.size).toBe(Object.keys(CAL_IDS).length + 6);
    const out = graph.evaluate(calendarDriveMs(2026, 7, 28, 9, 30, 0));
    for (const id of Object.values(CAL_IDS)) expect(out.has(id)).toBe(true);
    expect(handle.dateStar.rotation.z).toBe(out.get(CAL_IDS.dateStar));
    expect(handle.dateSnail.rotation.z).toBe(out.get(CAL_IDS.dateStar));
    expect(handle.dateLever.rotation.z).toBe(out.get(CAL_IDS.dateLever));
    expect(handle.monthSnail.rotation.z).toBe(out.get(CAL_IDS.monthStar));
    expect(handle.grandeBascule.rotation.z).toBe(out.get(CAL_IDS.bascule));
    expect(handle.leapLever.rotation.z).toBe(out.get(CAL_IDS.leapLever));
    // 24시간 휠은 하루 1회전이라 정오에 반 바퀴다.
    // evaluate는 내부 버퍼를 돌려주므로 값을 즉시 꺼내 둔다.
    const noon = graph.evaluate(calendarDriveMs(2026, 7, 28, 12, 0, 0)).get(CAL_IDS.twentyFourHour) ?? 0;
    const midnight = graph.evaluate(calendarDriveMs(2026, 7, 28, 0, 0, 0)).get(CAL_IDS.twentyFourHour) ?? 0;
    const delta = noon - midnight;
    expect(delta).toBeCloseTo(-Math.PI, 6);
  });

  it('스타 각도 되읽기가 표시 칸을 준다', () => {
    for (let s = 0; s < 31; s += 1) {
      expect(readStarStep(-(TWO_PI / 31) * s, 31)).toBe(s);
    }
    // 점프 중(소수 진행)에는 출발 칸을 유지한다.
    expect(readStarStep(-(TWO_PI / 31) * 5.7, 31)).toBe(5);
  });

  it('키네마틱스가 캘린더 디스크를 스타와 동축으로 돌린다', () => {
    const engine = new TimeEngine(new Date(Date.UTC(2024, 1, 29, 3, 0, 0)));
    const kinematics = new MovementKinematics(movement);
    kinematics.update({
      trainMs: engine.trainMs,
      setMs: engine.setMs,
      running: true,
      movementWind: 0.8,
      strikingWind: 0.6,
      alarmWind: 0.5,
      wound: { movement: 0, striking: 0, alarm: 0 },
      chronograph: new Chronograph(),
      elapsedSeconds: 1,
      dtSeconds: 0.016,
      displayTimeZone: 'UTC', secondTimeZone: 'UTC',
      crownPosition: 'winding', sonnerieMode: 'grande', nightSilence: true,
      alarmHour: 7, alarmMinute: 0, alarmEnabled: false, alarmSound: 'plain',
    });
    const r = kinematics.calendarReadout;
    expect(r.year).toBe(2024);
    expect(r.month).toBe(2);
    expect(r.day).toBe(29);
    expect(r.daysInMonth).toBe(29);
    const w = movement.calendarWheels;
    expect(movement.perpetualCalendar.dateSnail.rotation.z).toBeCloseTo(-TWO_PI * (28 / 31), 9);
    expect(w.dayWheel.rotation.z).toBeCloseTo(
      -TWO_PI * ((r.dayOfWeek - 1) / 7), 9,
    );
    expect(w.monthWheel.rotation.z).toBeCloseTo(-TWO_PI * (1 / 12), 9);
  });
});
