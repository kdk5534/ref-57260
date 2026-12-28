// 퍼페추얼 캘린더 기구(달 길이를 정하는 두 캠·자정 튕김·그랑 르비에·ISO 주차) 검증

import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { TimeEngine } from '../src/core/timeEngine';
import { Chronograph } from '../src/core/chronograph';
import { gregorianInfo, isLeapYear, daysInMonth } from '../src/core/gregorian';
import {
  buildPerpetualCalendar, buildPerpetualCalendarGraph, calendarDriveMs, calendarPhaseAt,
  dayStateOf, mechanicalDayIndex, readCalendar, readStarStep, jumperLift, dateTable, dayTable, monthTable, weekTable,
  CAL_IDS, CAL_TEETH, CAL_POS, CAL_MODULE, CAL_LOWER_MODULE, CYCLE_DAYS, DATE_LEVER_STEP, DATE_SNAIL_Z,
  type CalendarReadout,
} from '../src/movement/modules/perpetualCalendar';
import { CAL_LAYER, CAL_STAR, CAL_THICKNESS, DATE_FINGER, MONTH_FINGER } from '../src/movement/modules/calendarLayout';
import { BEAT_LEAD_KEY, FLICK_MS } from '../src/movement/modules/midnightWorks';
import {
  FEBRUARY_FACES, MONTH_CAM_LENGTHS, MONTH_CAM_RADIUS, SATELLITE, SATELLITE_AZIMUTH, basculeAngleAt, basculeAngleFor, monthLengthFromCams,
  satelliteAngleAt, satelliteProfile, type MonthLength,
} from '../src/movement/modules/monthEnd';
import { WEEK_LEVER_HIGH, WEEK_LEVER_LOW } from '../src/movement/modules/weekWorks';
import { BARREL_BRIDGE_FACE_Z, FRONT_PLATE_INNER_Z } from '../src/movement/modules/hardware';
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

describe('달의 길이를 정하는 두 캠', () => {
  const monthPitch = TWO_PI / 12;

  it('열두 달 캠은 긴 달일수록 높고, 2월 위성 캠은 네 면 가운데 하나만 높다', () => {
    expect(MONTH_CAM_LENGTHS).toEqual([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
    expect(FEBRUARY_FACES).toEqual([28, 28, 28, 29]);
    const radii = ([28, 29, 30, 31] as const).map((n) => MONTH_CAM_RADIUS[n]);
    for (let i = 1; i < 4; i += 1) expect(radii[i]).toBeGreaterThan(radii[i - 1] + 0.3);
  });

  it('두 캠이 4년 48칸 전부의 월 길이를 정확히 주고, 르비에가 그 길이에 맞는 각에 선다', () => {
    let total = 0;
    for (let s = 0; s < 48; s += 1) {
      const cyclePos = Math.floor(s / 12);
      // 주기 위치 3이 연도 %4 === 0(윤년 칸)이다.
      const len = monthLengthFromCams(s % 12, cyclePos);
      expect(len).toBe(daysInMonth(2020 + cyclePos + 1, (s % 12) + 1));
      expect(basculeAngleAt(s * monthPitch), `칸 ${s}`).toBeCloseTo(basculeAngleFor(len), 9);
      total += len;
    }
    expect(total).toBe(CYCLE_DAYS);
  });

  it('2월마다 위성 캠이 그 해의 면을 르비에의 롤러 쪽으로 내놓는다', () => {
    for (let year = 0; year < 8; year += 1) {
      const outward = SATELLITE_AZIMUTH - satelliteAngleAt((year * 12 + 1) * monthPitch);
      expect(SATELLITE.orbit + satelliteProfile(outward), `${year}년째`).toBeCloseTo(MONTH_CAM_RADIUS[FEBRUARY_FACES[year % 4]], 9);
    }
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

  it('월말의 폴과 핑거가 남은 날수만큼 날짜 스타를 넘긴다', () => {
    const moved = (length: MonthLength, day: number): number => dateTable(day === length ? 32 - length : 1, length, day).at(-1)!;
    for (const length of [28, 29, 30, 31] as const) {
      // 월말 이가 폴이 닿는 자리에 들어온 뒤에도, 마지막 날이 아니면 가림판이 폴을 접어 한 칸만 넘어간다.
      for (let day = 26; day <= length; day += 1) {
        expect(moved(length, day), `${length}일 달 ${day}일`).toBeCloseTo(day === length ? 32 - length : 1, 6);
      }
    }
  });
});

describe('자정의 튕김', () => {
  const readAt = makeRig();
  const handle = buildPerpetualCalendar(mats);
  const graph = buildPerpetualCalendarGraph(handle, { dayWheel: new THREE.Object3D(), monthWheel: new THREE.Object3D() });
  /** 그날 밤 튕김의 진행 x(0~1)에서 스타가 넘어간 칸수. */
  const steps = (y: number, m: number, d: number, x: number): Record<'date' | 'day' | 'month' | 'week', number> => {
    const midnight = calendarDriveMs(y, m, d, 0, 0, 0) + 86400000;
    const read = (ms: number): number[] => (['date', 'day', 'month', 'week'] as const)
      .map((k) => (Math.abs(graph.evaluate(ms).get(CAL_IDS[`${k}Star`])!) * CAL_STAR[k].teeth) / TWO_PI);
    const before = read(midnight - FLICK_MS - 1);
    const [date, day, month, week] = read(midnight - FLICK_MS * (1 - x)).map((v, i) => v - before[i]);
    return { date, day, month, week };
  };

  it('자정 0.3초 전까지 그날 날짜를 유지하고 자정부터 다음 날짜다', () => {
    const midnight = calendarDriveMs(2026, 7, 29, 0, 0, 0);
    expect(readAt(midnight - 12 * 3600000).day).toBe(28);
    expect(readAt(midnight - FLICK_MS - 1).day).toBe(28);
    expect(readAt(midnight).day).toBe(29);
    expect(readAt(midnight + 5 * 60000).day).toBe(29);
  });

  it('트레인이 박자에 붙들려 있는 동안에도 자정 캠은 지나간 시간만큼 더 돈다', () => {
    const ms = calendarDriveMs(2026, 7, 29, 0, 0, 0) - 200;
    const cam = (at: number, lead: number): number => graph.evaluate(at, { [BEAT_LEAD_KEY]: lead }).get(CAL_IDS.midnightCam)!;
    expect(cam(ms, 80)).toBeCloseTo(cam(ms + 80, 0), 6);
    expect(cam(ms + 150, 90)).toBeCloseTo(cam(ms + 200, 0), 6);
  });

  it('요일이 먼저, 날짜가 나중에 넘어가고 끝에서는 정확히 한 칸이다', () => {
    let last = steps(2026, 7, 28, 0);
    for (let i = 1; i <= 60; i += 1) {
      const now = steps(2026, 7, 28, i / 60);
      expect(now.date).toBeGreaterThanOrEqual(last.date - 1e-9);
      expect(now.day).toBeGreaterThanOrEqual(last.day - 1e-9);
      expect(now.day).toBeGreaterThanOrEqual(now.date - 1e-9);
      last = now;
    }
    expect(last.date).toBeCloseTo(1, 6);
    expect(last.day).toBeCloseTo(1, 6);
    // 달도 주도 바뀌지 않는 밤이라 월·주 스타는 서 있다.
    expect(last.month).toBe(0);
    expect(last.week).toBe(0);
  });

  it('월 스타는 31일 자리에서 1일로 넘어가는 마지막 한 칸이 민다', () => {
    const half = steps(2027, 2, 28, 0.6);
    expect(half.date).toBeGreaterThan(0.5);
    expect(half.month).toBe(0);
    expect(steps(2027, 2, 28, 1)).toEqual({
      date: expect.closeTo(4, 6), day: expect.closeTo(1, 6), month: expect.closeTo(1, 6), week: expect.closeTo(1, 6),
    });
  });

  it('핑거와 점퍼만으로 요일·월 스타가 정확히 한 칸씩 넘어간다', () => {
    for (const table of [dayTable(), monthTable()]) {
      expect(table[0]).toBe(0);
      expect(table.at(-1)).toBeCloseTo(1, 9);
      for (let i = 1; i < table.length; i += 1) expect(table[i]).toBeGreaterThanOrEqual(table[i - 1] - 1e-9);
    }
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

  it('핑거는 한 칸을 밀고, 52주에서 온 휠은 가림 레버가 놓아준 폴이 한 칸을 더 민다', () => {
    // 고리가 높은 5~27일의 월요일과, 고리가 낮아 폴이 나오는 월말·월초의 월요일.
    for (const lever of [WEEK_LEVER_HIGH, WEEK_LEVER_LOW]) {
      for (const week of [1, 4, 26, 51, 53]) expect(weekTable(week, lever).at(-1), `${week}주`).toBeCloseTo(1, 6);
    }
    expect(weekTable(52, WEEK_LEVER_LOW).at(-1)).toBeCloseTo(2, 6);
    expect(weekTable(52, WEEK_LEVER_HIGH).at(-1)).toBeCloseTo(1, 6);
  });

  it('53주가 있는 해와 없는 해의 마지막 월요일이 가림 레버의 두 자세에 나뉜다', () => {
    // 다음 월요일이 53주(12월 28일 이후)인지 1주(12월 29일 이후)인지는 떠나는 일요일의 날짜로 갈린다.
    for (let year = 2000; year < 2100; year += 1) {
      for (let day = 20; day <= 31; day += 1) {
        const sunday = dayStateOf(mechanicalDayIndex(year, 12, day));
        if (sunday.isoDow !== 7 || sunday.isoWeek !== 52) continue;
        const next = dayStateOf(sunday.dayIndex + 1);
        expect(next.isoWeek === 53, `${year}-12-${day}`).toBe(day <= 27);
      }
    }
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

  it('한계는 2월 위성 캠의 4년 주기에서 나온다 (2100은 주기 위치 4)', () => {
    expect(dayStateOf(mechanicalDayIndex(2100, 2, 1)).leapCycleYear).toBe(4);
    expect(monthLengthFromCams(1, 3)).toBe(29);
  });
});

describe('날짜 레버', () => {
  const handle = buildPerpetualCalendar(mats);
  const graph = buildPerpetualCalendarGraph(handle, { dayWheel: new THREE.Object3D(), monthWheel: new THREE.Object3D() });
  handle.group.updateMatrixWorld(true);
  /** 메시에서 높이 above보다 위에 있는 점(월드 xy): 삼각형 모서리마다 꼭짓점과 사이 점 셋. */
  const surface = (mesh: THREE.Mesh, above = -Infinity): THREE.Vector2[] => {
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.index;
    const at = (k: number): THREE.Vector3 =>
      new THREE.Vector3().fromBufferAttribute(pos, index ? index.getX(k) : k).applyMatrix4(mesh.matrixWorld);
    const pts: THREE.Vector2[] = [];
    for (let k = 0; k < (index ?? pos).count; k += 3) {
      const tri = [at(k), at(k + 1), at(k + 2)];
      if (tri.every((p) => p.z < above)) continue;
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
  const [body] = handle.objects[CAL_IDS.dateLever].children as THREE.Mesh[];

  it('1일에서 31일까지 하루 1.2°씩 돌고, 월말에 1일로 되돌아간다', () => {
    const at = (d: number): number => graph.evaluate(start + d * day).get(CAL_IDS.dateLever)!;
    const first = at(0);
    for (let d = 0; d < 31; d++) expect(at(d) - first).toBeCloseTo(d * DATE_LEVER_STEP, 5);
    expect(at(31)).toBeCloseTo(first, 5);
  });

  it('팔은 어느 날에도 스네일에 닿지 않고, 스프링은 꼬리에 붙어 따라간다', () => {
    const spring = handle.springs.dateLever;
    spring.geometry.computeBoundingBox();
    const bladeLength = spring.geometry.boundingBox!.max.x;
    let arm = Infinity;
    const tail: number[] = [];
    const bin = (p: THREE.Vector2): number => Math.floor(((Math.atan2(p.y, p.x) + TWO_PI) % TWO_PI) / (TWO_PI / 360));
    for (let d = 0; d < 31; d++) {
      graph.evaluate(start + d * day);
      handle.group.updateMatrixWorld(true);
      const lever = surface(body);
      // 스네일의 1°마다 가장 바깥 반지름. 주차 가림 레버가 읽는 밑면의 고리는 레버보다 낮아 빼고 본다.
      const rim = new Array<number>(360).fill(0);
      for (const q of surface(handle.objects[CAL_IDS.dateSnail] as THREE.Mesh, DATE_SNAIL_Z - CAL_THICKNESS / 2 + 0.01)) rim[bin(q)] = Math.max(rim[bin(q)], q.length());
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

  it('부품 34개가 전부 그룹 B로 등록된다', () => {
    expect(movement.perpetualCalendar.parts).toHaveLength(34);
    for (const p of movement.perpetualCalendar.parts) expect(p.groupId).toBe('B');
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);
    for (const id of ['twentyFourHourWheel', 'midnightCam', 'dateFinger', 'dateStar', 'monthEndTooth', 'monthEndPawl', 'monthEndShield',
      'dayStar', 'monthStar', 'monthSnail', 'februaryCam', 'grandeBascule', 'weekStar', 'weekPawl', 'weekLever']) {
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

  it('핑거 끝이 스타의 이끝 원 안으로 들어가 이를 실제로 문다', () => {
    const P = CAL_POS;
    const depth = (reach: number, tip: number, span: number): number => reach + tip - span;
    expect(depth(DATE_FINGER, CAL_STAR.date.tip, P.dateFinger.length())).toBeGreaterThan(0.1);
    expect(depth(DATE_FINGER, CAL_STAR.day.tip, P.dateFinger.distanceTo(P.dayStar))).toBeGreaterThan(0.1);
    expect(depth(MONTH_FINGER.reach, CAL_STAR.month.tip, P.monthStar.length())).toBeGreaterThan(0.1);
    expect(SATELLITE.orbit).toBeCloseTo((SATELLITE.module * (SATELLITE.sun + SATELLITE.teeth)) / 2, 12);
  });

  it('캘린더 층이 배럴 브릿지와 앞 플레이트 사이에 겹치지 않고 들어간다', () => {
    const zs = Object.values(CAL_LAYER).sort((a, b) => a - b);
    expect(zs[0] - CAL_THICKNESS / 2).toBeGreaterThan(BARREL_BRIDGE_FACE_Z);
    expect(zs.at(-1)! + CAL_THICKNESS / 2).toBeLessThan(FRONT_PLATE_INNER_Z);
    for (let i = 1; i < zs.length; i += 1) expect(zs[i] - zs[i - 1]).toBeGreaterThan(CAL_THICKNESS + 0.015);
  });

  it('그래프 노드가 각 부품 오브젝트에 회전을 기록한다', () => {
    const handle = buildPerpetualCalendar(mats);
    const discs = {
      dayWheel: new THREE.Object3D(),
      monthWheel: new THREE.Object3D(),
    };
    const graph = buildPerpetualCalendarGraph(handle, discs);
    // 부품 노드에 판스프링 8개와 시험대 아워 휠 1개를 더한다.
    expect(graph.size).toBe(Object.keys(CAL_IDS).length + Object.keys(handle.springs).length + 1);
    const out = graph.evaluate(calendarDriveMs(2026, 7, 28, 9, 30, 0));
    for (const id of Object.values(CAL_IDS)) expect(out.has(id)).toBe(true);
    for (const [id, object] of Object.entries(handle.objects)) expect(object.rotation.z, id).toBe(out.get(id));
    expect(out.get(CAL_IDS.dateSnail)).toBe(out.get(CAL_IDS.dateStar));
    expect(out.get(CAL_IDS.monthSnail)).toBe(out.get(CAL_IDS.monthStar));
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
    const turned = (angle: number, share: number): number => Math.abs(Math.sin((angle - TWO_PI * share) / 2));
    expect(turned(movement.perpetualCalendar.objects[CAL_IDS.dateSnail].rotation.z, -28 / 31)).toBeLessThan(1e-6);
    expect(turned(w.dayWheel.rotation.z, -(r.dayOfWeek - 1) / 7)).toBeLessThan(1e-6);
    expect(turned(w.monthWheel.rotation.z, 1 / 12)).toBeLessThan(1e-6);
  });
});
