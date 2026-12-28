import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import {
  buildHebrewCalendar, buildHebrewCalendarGraph, readHebrew, hebrewDayStateOf,
  initialHebrewReadout, monthStepOf, monthNameAt, lengthLeverAngleFor, readMonthLength,
  programTrackRadiusAt, yomKippurCamRadiusAt,
  PROGRAM_MONTH_LENGTHS, WINDOW_YEAR_MONTHS, WINDOW_YEAR_DAYS, LEAP_GOLDEN_NUMBERS,
  HEBREW_WINDOW_START_YEAR, HEBREW_WINDOW_START_DAY, HEBREW_WINDOW_END_DAY,
  HEBREW_CYCLE_DAYS, HEBREW_CYCLE_MONTHS, HEB_POS, HEB_SLICE, HEB_THICKNESS,
  HEB_RADIUS, HEB_FINGER, HEB_TEETH, HEB_MODULE, PROGRAM_TRACK_RADIUS, HEB_IDS, LEAP_LEVER_SWING_DEG,
} from '../src/movement/modules/hebrewCalendar';
import { BLADE_WIDTH } from '../src/geometry/flatPart';
import { hebrewInfo, nextYomKippur } from '../src/core/hebrew';

const MS_PER_DAY = 86400000;
const mats = createMaterials();

/** 정오 구동 밀리초. 캘린더 구동 축(로컬 벽시계를 UTC처럼 다룬 값)과 같다. */
function noonMs(dayIndex: number): number {
  return dayIndex * MS_PER_DAY + 12 * 3600000;
}

function makeRig(): { graph: ReturnType<typeof buildHebrewCalendarGraph> } {
  const handle = buildHebrewCalendar(mats);
  const disc = new THREE.Object3D();
  return { graph: buildHebrewCalendarGraph(handle, { hebrewWheel: disc }) };
}

function readAt(graph: ReturnType<typeof buildHebrewCalendarGraph>, dayIndex: number, hourOfDay = 12) {
  const ms = dayIndex * MS_PER_DAY + hourOfDay * 3600000;
  return readHebrew(graph.evaluate(ms), dayIndex);
}

describe('메토닉 프로그램 휠 데이터', () => {
  it('19년 창이 235슬롯 · 6940일이다', () => {
    expect(PROGRAM_MONTH_LENGTHS).toHaveLength(235);
    expect(HEBREW_CYCLE_MONTHS).toBe(235);
    expect(PROGRAM_MONTH_LENGTHS.reduce((a, b) => a + b, 0)).toBe(HEBREW_CYCLE_DAYS);
    expect(HEBREW_CYCLE_DAYS).toBe(6940);
    expect(WINDOW_YEAR_MONTHS).toHaveLength(19);
    expect(WINDOW_YEAR_MONTHS.reduce((a, b) => a + b, 0)).toBe(235);
  });

  it('월 길이는 29/30뿐이고 연 길이는 353~385다', () => {
    for (const len of PROGRAM_MONTH_LENGTHS) expect([29, 30]).toContain(len);
    for (const d of WINDOW_YEAR_DAYS) {
      expect(d).toBeGreaterThanOrEqual(353);
      expect(d).toBeLessThanOrEqual(385);
    }
    expect(WINDOW_YEAR_DAYS.reduce((a, b) => a + b, 0)).toBe(HEBREW_CYCLE_DAYS);
  });

  it('윤년 골든 넘버가 메토닉 표준 7개와 일치한다', () => {
    expect([...LEAP_GOLDEN_NUMBERS]).toEqual([3, 6, 8, 11, 14, 17, 19]);
  });

  it('창 시작은 골든 넘버 1인 5777년 1 티슈레이(2016-10-03)다', () => {
    expect(HEBREW_WINDOW_START_YEAR).toBe(5777);
    expect(((HEBREW_WINDOW_START_YEAR - 1) % 19) + 1).toBe(1);
    const d = new Date(HEBREW_WINDOW_START_DAY * MS_PER_DAY);
    expect(d.toISOString().slice(0, 10)).toBe('2016-10-03');
    const info = hebrewInfo(d, 'UTC');
    expect(info.day).toBe(1);
    expect(info.monthName).toBe('Tishri');
    expect(info.year).toBe(5777);
    expect(HEBREW_WINDOW_END_DAY - HEBREW_WINDOW_START_DAY + 1).toBe(6940);
  });

  it('트랙 반지름이 월 길이를 1:1로 담고 29일 칸이 더 깊다', () => {
    expect(PROGRAM_TRACK_RADIUS[29]).toBeLessThan(PROGRAM_TRACK_RADIUS[30]);
    for (let slot = 0; slot < 235; slot += 1) {
      expect(programTrackRadiusAt(slot)).toBe(PROGRAM_TRACK_RADIUS[PROGRAM_MONTH_LENGTHS[slot]]);
    }
    // 레버는 반지름을 그대로 되읽는다.
    expect(readMonthLength(lengthLeverAngleFor(29))).toBe(29);
    expect(readMonthLength(lengthLeverAngleFor(30))).toBe(30);
  });

  it('욤 키푸르 연간 캠이 연 길이를 반지름에 담는다', () => {
    const radii = WINDOW_YEAR_DAYS.map((_, i) => yomKippurCamRadiusAt(i));
    for (let i = 0; i < 19; i += 1) {
      for (let j = 0; j < 19; j += 1) {
        if (WINDOW_YEAR_DAYS[i] === WINDOW_YEAR_DAYS[j]) expect(radii[i]).toBeCloseTo(radii[j], 12);
        else expect(radii[i]).not.toBeCloseTo(radii[j], 6);
      }
    }
  });

  it('13스텝 월 휠 매핑이 평년/윤년 월 이름과 맞는다', () => {
    expect(monthStepOf(5, false)).toBe(6);
    expect(monthNameAt(6, false)).toBe('Adar');
    expect(monthStepOf(5, true)).toBe(5);
    expect(monthNameAt(5, true)).toBe('Adar I');
    expect(monthNameAt(6, true)).toBe('Adar II');
    expect(monthStepOf(11, false)).toBe(12);
    expect(monthNameAt(12, false)).toBe('Elul');
  });
});

describe('19년 창 전수 스윕', () => {
  it('창 안 6940일 정오의 기구 출력이 hebrewInfo와 완전히 일치한다', () => {
    const { graph } = makeRig();
    for (let d = HEBREW_WINDOW_START_DAY; d <= HEBREW_WINDOW_END_DAY; d += 1) {
      const out = readAt(graph, d);
      const oracle = hebrewInfo(new Date(d * MS_PER_DAY), 'UTC');
      if (
        out.day !== oracle.day || out.monthName !== oracle.monthName
        || out.year !== oracle.year || out.goldenNumber !== oracle.goldenNumber
        || out.isLeapYear !== oracle.isLeapYear || out.monthsInYear !== oracle.monthsInYear
        || out.monthLength !== oracle.monthLength
        || out.monthNameKo !== oracle.monthNameKo || out.outOfWindow
      ) {
        throw new Error(
          `일련번호 ${d}(${new Date(d * MS_PER_DAY).toISOString().slice(0, 10)}) 불일치: `
          + `기구 ${out.day} ${out.monthName} ${out.year} GN${out.goldenNumber} `
          + `len${out.monthLength} leap${out.isLeapYear} / `
          + `오라클 ${oracle.day} ${oracle.monthName} ${oracle.year} GN${oracle.goldenNumber} `
          + `len${oracle.monthLength} leap${oracle.isLeapYear}`,
        );
      }
    }
  });

  it('프로그램 휠 슬롯이 0부터 234까지 한 번씩만 진행한다', () => {
    const { graph } = makeRig();
    const seen = new Set<number>();
    let prev = -1;
    for (let d = HEBREW_WINDOW_START_DAY; d <= HEBREW_WINDOW_END_DAY; d += 1) {
      const slot = readAt(graph, d).programSlot;
      if (slot !== prev) {
        expect(slot).toBe(prev + 1);
        seen.add(slot);
        prev = slot;
      }
    }
    expect(seen.size).toBe(235);
  });
});

describe('욤 키푸르 포인터', () => {
  it('창 안 19개 연도에서 카운트다운이 nextYomKippur와 일치한다', () => {
    const { graph } = makeRig();
    let cursor = HEBREW_WINDOW_START_DAY;
    for (let y = 0; y < 19; y += 1) {
      const length = WINDOW_YEAR_DAYS[y];
      // 로쉬 하샤나 당일 · 욤 키푸르 전날 · 당일 · 다음날 · 연중 임의일.
      for (const offset of [0, 8, 9, 10, Math.floor(length / 2), length - 1]) {
        const d = cursor + offset;
        const out = readAt(graph, d);
        const yk = nextYomKippur(new Date(d * MS_PER_DAY), 'UTC');
        const expected = Math.round(yk.getTime() / MS_PER_DAY) - d;
        expect(out.daysToYomKippur).toBe(expected);
      }
      cursor += length;
    }
  });

  it('욤 키푸르 당일은 0이고 다음날 한 해치로 되날아간다', () => {
    const { graph } = makeRig();
    const yk = HEBREW_WINDOW_START_DAY + 9;
    expect(readAt(graph, yk).daysToYomKippur).toBe(0);
    expect(readAt(graph, yk + 1).daysToYomKippur).toBe(WINDOW_YEAR_DAYS[0] - 1);
  });
});

describe('월말 경계와 윤달 삽입', () => {
  const { graph } = makeRig();

  it('30일 달은 30일 다음날이 1일, 29일 달은 29일 다음날이 1일이다', () => {
    let cursor = HEBREW_WINDOW_START_DAY;
    let checked29 = 0;
    let checked30 = 0;
    for (let slot = 0; slot < 235; slot += 1) {
      const len = PROGRAM_MONTH_LENGTHS[slot];
      const last = cursor + len - 1;
      const lastOut = readAt(graph, last);
      const nextOut = readAt(graph, last + 1);
      expect(lastOut.day).toBe(len);
      expect(lastOut.monthLength).toBe(len);
      expect(nextOut.day).toBe(1);
      if (len === 29) checked29 += 1;
      else checked30 += 1;
      cursor += len;
    }
    expect(checked29).toBeGreaterThan(100);
    expect(checked30).toBeGreaterThan(100);
  });

  it('윤년(GN 3 = 5779)에는 아다르 1과 아다르 2가 모두 나오고 평년에는 아다르 하나뿐이다', () => {
    let cursor = HEBREW_WINDOW_START_DAY;
    const namesOf = (yearIndex: number): string[] => {
      let start = HEBREW_WINDOW_START_DAY;
      for (let y = 0; y < yearIndex; y += 1) start += WINDOW_YEAR_DAYS[y];
      const names: string[] = [];
      for (let d = start; d < start + WINDOW_YEAR_DAYS[yearIndex]; d += 1) {
        const n = readAt(graph, d).monthName;
        if (names[names.length - 1] !== n) names.push(n);
      }
      return names;
    };
    void cursor;
    const leap = namesOf(2); // 골든 넘버 3
    expect(WINDOW_YEAR_MONTHS[2]).toBe(13);
    expect(leap).toHaveLength(13);
    expect(leap).toContain('Adar I');
    expect(leap).toContain('Adar II');
    const common = namesOf(0); // 골든 넘버 1
    expect(WINDOW_YEAR_MONTHS[0]).toBe(12);
    expect(common).toHaveLength(12);
    expect(common).toContain('Adar');
    expect(common).not.toContain('Adar I');
  });

  it('자정 점프 창 밖(23:58)에서는 아직 전날 값을 유지한다', () => {
    const d = HEBREW_WINDOW_START_DAY + 40;
    const before = readAt(graph, d, 23 + 58 / 60);
    const noon = readAt(graph, d);
    expect(before.day).toBe(noon.day);
    expect(before.monthStep).toBe(noon.monthStep);
    expect(readAt(graph, d + 1).day).toBe(noon.day === PROGRAM_MONTH_LENGTHS[
      hebrewDayStateOf(d).slot] ? 1 : noon.day + 1);
  });
});

describe('19년 창 밖 거동', () => {
  const { graph } = makeRig();

  it('창 하루 뒤·하루 앞에서 경고 플래그가 서고 값은 모듈로로 계속 나온다', () => {
    const after = readAt(graph, HEBREW_WINDOW_END_DAY + 1);
    expect(after.outOfWindow).toBe(true);
    expect(after.day).toBeGreaterThanOrEqual(1);
    expect(after.day).toBeLessThanOrEqual(30);
    expect(after.goldenNumber).toBe(1);
    expect(after.programSlot).toBe(0);
    // 프로그램 휠은 그대로 다음 주기를 읽으므로 연도만 19년 더 간다.
    expect(after.year).toBe(HEBREW_WINDOW_START_YEAR + 19);

    const before = readAt(graph, HEBREW_WINDOW_START_DAY - 1);
    expect(before.outOfWindow).toBe(true);
    expect(before.programSlot).toBe(234);
    expect(before.year).toBe(HEBREW_WINDOW_START_YEAR - 1);
  });

  it('창 안 마지막 날은 경고가 서지 않는다', () => {
    expect(readAt(graph, HEBREW_WINDOW_END_DAY).outOfWindow).toBe(false);
    expect(readAt(graph, HEBREW_WINDOW_START_DAY).outOfWindow).toBe(false);
  });

  it('창에서 100년 떨어져도 크래시 없이 값을 낸다', () => {
    const far = readAt(graph, HEBREW_WINDOW_START_DAY + 36525);
    expect(far.outOfWindow).toBe(true);
    expect(Number.isFinite(far.daysToYomKippur)).toBe(true);
    expect(far.monthsInYear === 12 || far.monthsInYear === 13).toBe(true);
  });
});

describe('윤년 캠과 레버', () => {
  const handle = buildHebrewCalendar(mats);
  const graph = buildHebrewCalendarGraph(handle, { hebrewWheel: new THREE.Object3D() });
  const [body] = handle.leapLever.children as THREE.Mesh[];
  const z = handle.leapLever.position.z;
  /** 레버 층에 있는 메시 표면의 점(월드 xy): 삼각형 모서리마다 네 점. */
  const surface = (mesh: THREE.Mesh): THREE.Vector2[] => {
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.index!;
    const at = (k: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(pos, index.getX(k)).applyMatrix4(mesh.matrixWorld);
    const pts: THREE.Vector2[] = [];
    for (let k = 0; k < index.count; k += 3) {
      const tri = [at(k), at(k + 1), at(k + 2)];
      if (tri.some((p) => Math.abs(p.z - z) > 0.08)) continue;
      tri.forEach((a, i) => {
        for (const t of [0, 0.25, 0.5, 0.75]) pts.push(new THREE.Vector2().copy(a.clone().lerp(tri[(i + 1) % 3], t)));
      });
    }
    return pts;
  };

  it('19년 내내 윤년과 평년을 두 각으로 가르고, 팔은 캠에 닿지 않으며 스프링은 팔에 붙어 있다', () => {
    const spring = handle.leapSpring;
    spring.geometry.computeBoundingBox();
    const length = spring.geometry.boundingBox!.max.x;
    const star = HEB_POS.goldenStar;
    const bin = (p: THREE.Vector2): number => Math.floor(((Math.atan2(p.y, p.x) / (2 * Math.PI) + 1) % 1) * 360);
    const angles = new Map<boolean, number[]>([[true, []], [false, []]]);
    const seen = new Set<number>();
    let arm = Infinity;
    const gaps: number[] = [];
    for (let d = HEBREW_WINDOW_START_DAY + 100; d < HEBREW_WINDOW_END_DAY; d += 365) {
      const out = graph.evaluate(noonMs(d));
      const golden = readHebrew(out, d).goldenNumber;
      if (seen.has(golden)) continue;
      seen.add(golden);
      angles.get(LEAP_GOLDEN_NUMBERS.includes(golden))!.push(out.get(HEB_IDS.leapLever)!);
      handle.group.updateMatrixWorld(true);
      const lever = surface(body);
      const rim = new Array<number>(360).fill(0);
      for (const q of surface(handle.leapCam)) { q.sub(star); rim[bin(q)] = Math.max(rim[bin(q)], q.length()); }
      for (const p of lever) { const q = p.clone().sub(star); arm = Math.min(arm, q.length() - rim[bin(q)]); }
      const blade = new THREE.Line3(spring.position.clone().setZ(0), spring.localToWorld(new THREE.Vector3(length, 0, 0)).setZ(0));
      gaps.push(Math.min(...lever.map((p) => {
        const v = new THREE.Vector3(p.x, p.y, 0);
        return blade.closestPointToPoint(v, true, new THREE.Vector3()).distanceTo(v) - BLADE_WIDTH / 2;
      })));
    }
    expect(seen.size).toBe(19);
    const [leap, common] = [angles.get(true)!, angles.get(false)!];
    expect([leap.length, common.length]).toEqual([7, 12]);
    for (const list of [leap, common]) expect(Math.max(...list) - Math.min(...list)).toBeLessThan(1e-6);
    expect((leap[0] - common[0]) * (180 / Math.PI)).toBeCloseTo(2 * LEAP_LEVER_SWING_DEG, 6);
    expect(arm).toBeGreaterThan(0.05);
    expect(Math.min(...gaps)).toBeGreaterThan(0.005);
    expect(Math.max(...gaps)).toBeLessThan(0.12);
  });
});

describe('배치와 조립', () => {
  const handle = buildHebrewCalendar(mats);

  it('축간거리가 핑거 도달 반지름 + 스타 이끝과 정확히 같다', () => {
    expect(HEB_POS.dayWheel.distanceTo(HEB_POS.dateStar))
      .toBeCloseTo(HEB_FINGER.day + HEB_RADIUS.dateStarTip, 12);
    expect(HEB_POS.dateStar.distanceTo(HEB_POS.monthStar))
      .toBeCloseTo(HEB_FINGER.month + HEB_RADIUS.monthStarTip, 12);
    expect(HEB_POS.monthStar.distanceTo(HEB_POS.goldenStar))
      .toBeCloseTo(HEB_FINGER.golden + HEB_RADIUS.goldenStarTip, 12);
    expect(HEB_POS.goldenStar.distanceTo(HEB_POS.yearCounter))
      .toBeCloseTo(HEB_FINGER.year + HEB_RADIUS.yearCounterTip, 12);
    // 프로그램 휠 이송 핑거는 링 안쪽 톱니에 닿는다.
    expect(HEB_POS.dateStar.distanceTo(HEB_POS.programWheel) + HEB_FINGER.program)
      .toBeCloseTo(HEB_RADIUS.programTip, 12);
    // 전달 피니언 ↔ 24시간 휠은 피치 반지름 합.
    expect(HEB_POS.transferPinion.distanceTo(HEB_POS.dayWheel))
      .toBeCloseTo(((HEB_TEETH.transferPinion + HEB_TEETH.dayWheel) * HEB_MODULE) / 2, 12);
  });

  it('층 z가 앞 플레이트(14.8)와 앞 다이얼(16.65) 사이에 있다', () => {
    for (const z of Object.values(HEB_SLICE)) {
      expect(z - HEB_THICKNESS / 2).toBeGreaterThan(14.9);
      expect(z + HEB_THICKNESS / 2).toBeLessThan(16.65);
    }
    // s0은 아워 휠·캘린더 전달 휠 윗면(15.625)과 세팅 휠 1 피니언 밑면(15.70) 사이,
    // s4는 미닛 휠·세팅 휠 2 윗면(16.325) 위에 있다.
    expect(HEB_SLICE.s0 - HEB_THICKNESS / 2).toBeGreaterThan(15.5);
    expect(HEB_SLICE.s0 + HEB_THICKNESS / 2).toBeLessThan(15.7);
    expect(HEB_SLICE.s4 - HEB_THICKNESS / 2).toBeGreaterThanOrEqual(16.4);
  });

  it('부품이 캐논 피니언(반지름 3)과 미닛 휠(0,10,반지름 8)을 피한다', () => {
    const minute = new THREE.Vector2(0, 10);
    // s4(미닛 휠 위) 밖의 원판은 미닛 휠 이끝 원과 겹치지 않는다.
    const discs: Array<[THREE.Vector2, number]> = [
      [HEB_POS.dayWheel, (HEB_TEETH.dayWheel * HEB_MODULE) / 2 + HEB_MODULE],
      [HEB_POS.dateStar, HEB_RADIUS.dateStarTip],
      [HEB_POS.monthStar, HEB_RADIUS.monthStarTip],
      [HEB_POS.goldenStar, HEB_RADIUS.goldenStarTip],
      [HEB_POS.yearCounter, HEB_RADIUS.yearCounterTip],
    ];
    for (const [c, r] of discs) {
      expect(c.distanceTo(minute)).toBeGreaterThan(r + 8.0);
      expect(c.length()).toBeGreaterThan(r + 3.0);
    }
  });

  it('프로그램 휠이 무브먼트 반지름 36 안이고 문페이즈 창을 가리지 않는다', () => {
    const center = HEB_POS.programWheel;
    const outer = Math.max(PROGRAM_TRACK_RADIUS[29], PROGRAM_TRACK_RADIUS[30]);
    expect(HEB_RADIUS.programTip).toBeLessThan(HEB_RADIUS.programRoot);
    expect(HEB_RADIUS.programRoot).toBeLessThan(outer);
    // 링 전체가 무브먼트 반지름 36 안에 있다.
    expect(center.length() + outer).toBeLessThan(36);
    // 문페이즈 창(0,25 반지름 7)에서 링 바깥 테까지 여유가 있다.
    const moonWindow = new THREE.Vector2(0, 25);
    expect(center.distanceTo(moonWindow) - 7).toBeGreaterThan(outer + 1.0);
    // 앞 플레이트 고정 나사(반지름 34, z 14.9 이하)는 z가 달라 상관없지만 반지름도 확인한다.
    expect(HEB_POS.lengthLever.length()).toBeLessThan(34);
    // 월 길이 레버 피벗은 링 바깥, 점퍼 피벗은 링 안쪽이다.
    expect(center.distanceTo(HEB_POS.lengthLever)).toBeGreaterThan(outer);
    expect(center.distanceTo(HEB_POS.programJumper)).toBeLessThan(HEB_RADIUS.programTip);
    // 날짜 스타는 링 안쪽 톱니 원 안에 들어간다.
    expect(center.distanceTo(HEB_POS.dateStar) + HEB_RADIUS.dateStarTip)
      .toBeLessThanOrEqual(HEB_RADIUS.programTip);
  });

  it('신규 부품 27개가 PartEntry로 등록되고 전부 그룹 C다', () => {
    expect(handle.parts).toHaveLength(27);
    for (const p of handle.parts) expect(p.groupId).toBe('C');
    const ids = new Set(handle.parts.map((p) => p.id));
    expect(ids.size).toBe(27);
    for (const id of ['hebProgramWheel', 'hebMonthLengthLever', 'hebDateStar', 'hebMonthStar',
      'hebGoldenStar', 'hebYearCounter', 'hebYomKippurCam', 'hebYomKippurRack']) {
      expect(ids.has(id)).toBe(true);
    }
  });

  it('무브먼트 조립에 히브리력 기구가 포함되고 히브리 휠이 기구 각도로 돈다', () => {
    const movement = createMovement(mats);
    // Q5에서 투르비용 부품 7개가 따로 등록돼 226 → 233이다. Q6에서 케이스 외장 부품 9개가 더해져 242다.
    // Q7에서 다이얼 부품 37개(판·챕터 링·로마 숫자·표시 디스크 2개·바늘 31개)가 더해져 279다.
    // Q8b에서 브릿지 3개(센터 휠 브릿지, 알람 브릿지, 투르비용 뒤 코크)가 더해져 282다.
    // Q8c에서 천문 축의 뒤 다이얼 쪽 보석을 받는 천문 브릿지 1개가 더해져 283이다.
    // Q8e에서 클러치와 세팅 휠 1 사이에 세팅 중간 휠 1개가 더해져 284다.
    // Q8h에서 받침이 없던 축을 잡는 브릿지 7개가 더해져 295다.
    // Q9b에서 세 배럴을 감는 전환 요크·피니언·휠 10개가 더해져 305다.
    // Q9d에서 바늘·디스크를 돌리는 기어 열 26개와 분침 축, 핸드 코크가 더해지고 문 아이들러 3개·문 링이 빠져 329다.
    // Q9d②에서 캠 팔로워 바늘 셋·역행 날짜·제2시간대의 기어 열 6개와 날짜 스네일·레버·스프링이 더해지고 날짜 링이 빠져 337이다.
    // 이어서 파워리저브 셋·소네리 모드·알람 S/R·12/13개월 바늘의 기어 열 6개, 차동의 피니언과 이륜 7개, 윤년 캠·레버·스프링이 더해져 353이다.
    // 야간 캠을 시 스네일 축에서 모는 피니언과 레버 스프링이 더해져 355다.
    // Q9e에서 크로노그래프를 28개에서 실제로 맞닿아 움직이는 42개로 다시 짜 369, Q9f에서 타격 트레인과
    // 해머·해머 스프링을 저마다 한 부품으로 더하고, 드럼 잠금을 더해 394, 랙 훅과 드럼 캠·트리거의 스프링 9개를 더해 403,
    // 케이스의 셀렉터에서 침묵 레버와 모드 바늘까지 잇는 링·점퍼·레버를 더해 410, 알람 핀 드럼과 릴리즈 장치를 더해 421,
    // 시각과 설정의 차동과 크라운의 설정 관을 더하고 옛 세팅 디스크를 빼 430, 달력을 자정 캠과 폴로 다시 짜 437이다.
    expect(movement.parts).toHaveLength(437);
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);
    expect(ids.has('hebProgramWheel')).toBe(true);

    const graph = buildHebrewCalendarGraph(movement.hebrewCalendar, {
      hebrewWheel: movement.calendarWheels.hebrewWheel,
    });
    // 2026-07-28 정오. 표시 디스크가 날짜 스타와 같은 각도로 돈다.
    const dayIndex = Math.floor(Date.UTC(2026, 6, 28) / MS_PER_DAY);
    const out = graph.evaluate(noonMs(dayIndex));
    const oracle = hebrewInfo(new Date(dayIndex * MS_PER_DAY), 'UTC');
    const readout = readHebrew(out, dayIndex);
    expect(readout.day).toBe(oracle.day);
    expect(readout.monthNameKo).toBe(oracle.monthNameKo);
    expect(readout.year).toBe(oracle.year);
    expect(movement.calendarWheels.hebrewWheel.rotation.z)
      .toBeCloseTo(-(readout.day - 1) * ((Math.PI * 2) / 30), 9);
  });

  it('초기 표시값은 창 시작(5777년 1 티슈레이)과 같다', () => {
    const init = initialHebrewReadout();
    const first = hebrewDayStateOf(HEBREW_WINDOW_START_DAY);
    expect(init.day).toBe(first.day);
    expect(init.year).toBe(first.year);
    expect(init.goldenNumber).toBe(first.goldenNumber);
    expect(init.daysToYomKippur).toBe(first.daysToYomKippur);
  });
});
