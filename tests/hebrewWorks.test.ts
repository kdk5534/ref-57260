// 히브리력 기구(19년 프로그램 링·월말 폴·골든 넘버와 욤 키푸르 스타) 검증 — 표시값은 hebrewInfo와, 접촉은 실물 치수와 맞춘다
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import {
  buildHebrewCalendar, buildHebrewCalendarGraph, hebDateTable, hebMonthTable, hebSkipTable, hebYearTable, initialHebrewReadout, readHebrew, HEB_IDS,
} from '../src/movement/modules/hebrewCalendar';
import {
  hebrewDayStateOf, monthNameAt, monthStepOf, HEBREW_CYCLE_DAYS, HEBREW_CYCLE_MONTHS, HEBREW_WINDOW_END_DAY, HEBREW_WINDOW_START_DAY,
  HEBREW_WINDOW_START_YEAR, LEAP_GOLDEN_NUMBERS, PROGRAM_MONTH_LENGTHS, WINDOW_YEAR_DAYS, WINDOW_YEAR_MONTHS, YOM_KIPPUR_DAYS,
} from '../src/movement/modules/hebrewProgram';
import { HEB_AXIS, HEB_LAYER, HEB_MODULE, HEB_TEETH, RING_CENTER, RING_SLOTS } from '../src/movement/modules/hebrewLayout';
import { HEB_PAWL_LEAD, LEVER_OPEN, LEVER_SHUT, RING_OPEN, hebPawlFold, lengthLeverAt, rollerGap } from '../src/movement/modules/hebrewGate';
import {
  KIPPUR_DEG_PER_DAY, KIPPUR_FOLLOWER, KIPPUR_LEVER_STEP, KIPPUR_SECTOR, LEAP_FOLLOWER, LEAP_LEVER_ANGLE, LEAP_LEVER_SWING_DEG, LEAP_SECTOR,
  kippurCamOutline, kippurDayFromLever, kippurLeverAngle, leapTrackOutline,
} from '../src/movement/modules/hebrewYears';
import { hebFingerAt } from '../src/movement/modules/hebrewLayout';
import { distance } from '../src/movement/modules/planarContact';
import { FLICK_MS } from '../src/movement/modules/midnightWorks';
import { HAND_MODULE } from '../src/geometry/handWheel';
import { hebrewInfo, nextYomKippur } from '../src/core/hebrew';

const MS_PER_DAY = 86400000;
const TWO_PI = Math.PI * 2;
const mats = createMaterials();
const makeGraph = (): ReturnType<typeof buildHebrewCalendarGraph> => (
  buildHebrewCalendarGraph(buildHebrewCalendar(mats), { hebrewWheel: new THREE.Object3D() }));
type Graph = ReturnType<typeof makeGraph>;
const readAt = (graph: Graph, dayIndex: number, hour = 12): ReturnType<typeof readHebrew> => (
  readHebrew(graph.evaluate(dayIndex * MS_PER_DAY + hour * 3600000), dayIndex));
/** 창의 달마다 [첫날의 일련번호, 길이]. */
const MONTHS: ReadonlyArray<readonly [number, number]> = (() => {
  let first = HEBREW_WINDOW_START_DAY;
  return PROGRAM_MONTH_LENGTHS.map((length) => { const month = [first, length] as const; first += length; return month; });
})();

describe('19년 프로그램의 데이터', () => {
  it('19년 창이 235달 · 6940일이고 월 길이는 29·30, 연 길이는 353~385다', () => {
    expect(PROGRAM_MONTH_LENGTHS).toHaveLength(235);
    expect(HEBREW_CYCLE_MONTHS).toBe(235);
    expect(HEBREW_CYCLE_DAYS).toBe(6940);
    expect(WINDOW_YEAR_MONTHS).toHaveLength(19);
    const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
    expect([sum(PROGRAM_MONTH_LENGTHS), sum(WINDOW_YEAR_DAYS), sum(WINDOW_YEAR_MONTHS)]).toEqual([6940, 6940, 235]);
    for (const len of PROGRAM_MONTH_LENGTHS) expect([29, 30]).toContain(len);
    for (const d of WINDOW_YEAR_DAYS) expect(d >= 353 && d <= 385).toBe(true);
  });

  it('윤년 골든 넘버가 메토닉 표준 7개와 일치한다', () => {
    expect([...LEAP_GOLDEN_NUMBERS]).toEqual([3, 6, 8, 11, 14, 17, 19]);
  });

  it('창 시작은 골든 넘버 1인 5777년 1 티슈레이(2016-10-03)다', () => {
    expect(HEBREW_WINDOW_START_YEAR).toBe(5777);
    const d = new Date(HEBREW_WINDOW_START_DAY * MS_PER_DAY);
    expect(d.toISOString().slice(0, 10)).toBe('2016-10-03');
    expect(hebrewInfo(d, 'UTC')).toMatchObject({ day: 1, monthName: 'Tishri', year: 5777, goldenNumber: 1 });
    expect(HEBREW_WINDOW_END_DAY - HEBREW_WINDOW_START_DAY + 1).toBe(6940);
  });

  it('13칸 월 스타가 평년/윤년 월 이름과 맞는다', () => {
    expect([monthStepOf(5, false), monthNameAt(6, false)]).toEqual([6, 'Adar']);
    expect([monthStepOf(5, true), monthNameAt(5, true), monthNameAt(6, true)]).toEqual([5, 'Adar I', 'Adar II']);
    expect([monthStepOf(11, false), monthNameAt(12, false)]).toEqual([12, 'Elul']);
  });

  it('욤 키푸르의 날짜 표가 nextYomKippur와 같다', () => {
    let first = HEBREW_WINDOW_START_DAY;
    WINDOW_YEAR_DAYS.forEach((length, year) => {
      const yk = nextYomKippur(new Date(first * MS_PER_DAY), 'UTC');
      expect(yk.getUTCDate() + (yk.getUTCMonth() === 9 ? 30 : 0)).toBe(YOM_KIPPUR_DAYS[year]);
      first += length;
    });
  });

  it('링의 247칸은 29일 달과 평년의 아다르 1 자리에서만 폴을 놓아준다', () => {
    expect(RING_OPEN).toHaveLength(RING_SLOTS);
    const short = PROGRAM_MONTH_LENGTHS.filter((len) => len === 29).length;
    expect(RING_OPEN.filter(Boolean)).toHaveLength(short + 12);
  });
});

describe('19년 창 전수 스윕', () => {
  it('창 안 6940일 정오의 기구 출력이 hebrewInfo와 완전히 일치한다', () => {
    const graph = makeGraph();
    const wrong: string[] = [];
    for (let d = HEBREW_WINDOW_START_DAY; d <= HEBREW_WINDOW_END_DAY; d += 1) {
      const out = readAt(graph, d);
      const date = new Date(d * MS_PER_DAY);
      const { day, monthName, monthNameKo, year, goldenNumber, isLeapYear, monthsInYear, monthLength } = hebrewInfo(date, 'UTC');
      const state = hebrewDayStateOf(d);
      const want = {
        day, monthName, monthNameKo, year, goldenNumber, isLeapYear, monthsInYear, monthLength, monthStep: state.monthStep,
        kippurDay: state.kippurDay, programSlot: (goldenNumber - 1) * 13 + state.monthStep, outOfWindow: false,
      };
      for (const [key, value] of Object.entries(want)) {
        const got = out[key as keyof typeof out];
        if (got !== value) wrong.push(`${date.toISOString().slice(0, 10)} ${key} ${String(got)} ≠ ${String(value)}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it('욤 키푸르 바늘은 티슈레이 내내 그해의 날짜에, 헤슈반 1일부터 이듬해의 날짜에 있다', () => {
    const graph = makeGraph();
    for (const [first] of MONTHS.filter(([d]) => hebrewDayStateOf(d).monthStep === 0).slice(0, 18)) {
      const { yearsSinceStart } = hebrewDayStateOf(first);
      expect(readAt(graph, first).kippurDay).toBe(YOM_KIPPUR_DAYS[yearsSinceStart]);
      expect(readAt(graph, first + 29).kippurDay).toBe(YOM_KIPPUR_DAYS[yearsSinceStart]);
      expect(readAt(graph, first + 30).kippurDay).toBe(YOM_KIPPUR_DAYS[yearsSinceStart + 1]);
    }
  });
});

describe('월말 경계와 윤달', () => {
  const graph = makeGraph();

  it('30일 달은 30일 다음날이, 29일 달은 29일 다음날이 1일이다', () => {
    for (const [first, length] of MONTHS) {
      const last = readAt(graph, first + length - 1);
      expect([last.day, last.monthLength, readAt(graph, first + length).day]).toEqual([length, length, 1]);
    }
  });

  it('윤년(골든 넘버 3)에는 아다르 1과 2가 모두 나오고 평년에는 아다르 하나뿐이다', () => {
    const namesOf = (golden: number): string[] => (
      MONTHS.filter(([d]) => hebrewDayStateOf(d).goldenNumber === golden).map(([d]) => readAt(graph, d).monthName));
    expect(namesOf(3)).toEqual([
      'Tishri', 'Heshvan', 'Kislev', 'Tevet', 'Shevat', 'Adar I', 'Adar II', 'Nisan', 'Iyar', 'Sivan', 'Tamuz', 'Av', 'Elul']);
    expect(namesOf(1)).toHaveLength(12);
    expect(namesOf(1)).toContain('Adar');
    expect(namesOf(1)).not.toContain('Adar I');
  });

  it('자정 1초 전까지는 전날 값이고, 자정에는 다음 날 값이다', () => {
    for (const [first, length] of MONTHS.slice(0, 40)) {
      const last = first + length - 1;
      const before = readAt(graph, last, 24 - 1 / 3600);
      expect([before.day, before.monthStep]).toEqual([length, hebrewDayStateOf(last).monthStep]);
      const after = readAt(graph, last + 1, 0);
      expect([after.day, after.monthStep]).toEqual([1, hebrewDayStateOf(last + 1).monthStep]);
    }
  });
});

describe('19년 창 밖 거동', () => {
  const graph = makeGraph();

  it('창 하루 뒤·하루 앞에서 경고 플래그가 서고 링은 이어서 돈다', () => {
    expect(readAt(graph, HEBREW_WINDOW_END_DAY + 1)).toMatchObject({ outOfWindow: true, day: 1, goldenNumber: 1, programSlot: 0, year: 5796 });
    expect(readAt(graph, HEBREW_WINDOW_START_DAY - 1)).toMatchObject({ outOfWindow: true, programSlot: RING_SLOTS - 1, year: 5776 });
    expect(readAt(graph, HEBREW_WINDOW_END_DAY).outOfWindow).toBe(false);
    expect(readAt(graph, HEBREW_WINDOW_START_DAY).outOfWindow).toBe(false);
  });

  it('창에서 100년 떨어져도 값을 낸다', () => {
    const far = readAt(graph, HEBREW_WINDOW_START_DAY + 36525);
    expect(far.outOfWindow).toBe(true);
    expect(YOM_KIPPUR_DAYS).toContain(far.kippurDay);
  });
});

describe('자정에 이를 미는 접촉', () => {
  it('핑거와 폴이 스타를 딱 정해진 칸수만큼 넘기고, 한 번 넘은 칸으로는 돌아오지 않는다', () => {
    const tables: Array<[string, readonly number[], number]> = [
      ['평일', hebDateTable(1, 15), 1], ['30일 달 끝', hebDateTable(1, 30), 1], ['29일 달 끝', hebDateTable(2), 2], ['월', hebMonthTable(), 1],
      ['아다르 1', hebSkipTable(), 1], ['골든 넘버', hebYearTable('golden'), 1], ['욤 키푸르', hebYearTable('kippur'), 1],
    ];
    for (const [name, table, steps] of tables) {
      expect(table[0], name).toBe(0);
      expect(table.at(-1), name).toBeCloseTo(steps, 9);
      for (let i = 1; i < table.length; i += 1) expect(Math.floor(table[i] + 1e-6), name).toBeGreaterThanOrEqual(Math.floor(table[i - 1] + 1e-6));
    }
  });

  it('월말 폴은 레버가 벽을 댄 밤에는 접히고, 벽이 물러난 밤에는 끝까지 펴진다', () => {
    let folded = 0;
    for (let i = 0; i <= 100; i += 1) {
      const hub = hebFingerAt(i / 100) + HEB_PAWL_LEAD;
      folded = Math.max(folded, hebPawlFold(hub, LEVER_SHUT));
      expect(hebPawlFold(hub, LEVER_OPEN)).toBeLessThan(1e-6);
    }
    expect(folded).toBeGreaterThan(0.1);
  });

  it('평년의 슈바트가 끝나는 밤, 튕기는 동안 날짜·월·링·레버·폴이 차례로 움직인다', () => {
    const graph = makeGraph();
    const last = MONTHS.map(([d, len]) => d + len - 1).find((d) => hebrewDayStateOf(d).monthStep === 4 && !hebrewDayStateOf(d).isLeapYear)!;
    /** 노드가 처음 변하는 순간(튕김 진행). */
    const starts = new Map<string, number>();
    const at = (k: number): ReadonlyMap<string, number> => graph.evaluate((last + 1) * MS_PER_DAY - FLICK_MS * (1 - k / 200));
    const rest = new Map(at(0));
    for (let k = 1; k <= 200; k += 1) for (const [id, v] of at(k)) if (!starts.has(id) && Math.abs(v - rest.get(id)!) > 1e-3) starts.set(id, k);
    const order = [HEB_IDS.dayFinger, HEB_IDS.dateStar, HEB_IDS.monthStar, HEB_IDS.lengthLever].map((id) => starts.get(id)!);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(hebrewDayStateOf(last + 1).monthStep).toBe(6);
  });
});

describe('레버와 캠', () => {
  it('월 길이 레버는 247칸 어디서든 롤러가 트랙에 닿아 있고, 칸을 넘는 동안 파고들지 않는다', () => {
    for (let slot = 0; slot < RING_SLOTS; slot += 1) {
      const lever = lengthLeverAt(slot);
      expect(lever).toBe(RING_OPEN[slot] ? LEVER_OPEN : LEVER_SHUT);
      expect(Math.abs(rollerGap(slot, lever)), `칸 ${slot}`).toBeLessThan(0.005);
    }
    for (let slot = 0; slot < 40; slot += 1) for (let f = 0; f < 1; f += 0.05) {
      expect(rollerGap(slot + f, lengthLeverAt(slot + f)), `칸 ${(slot + f).toFixed(2)}`).toBeGreaterThan(-0.003);
    }
  });

  it('윤년 레버는 두 각으로만 서고, 부채꼴이 바늘 관을 12와 13 사이로 돌린다', () => {
    const graph = makeGraph();
    for (const [first] of MONTHS.filter(([d]) => hebrewDayStateOf(d).monthStep % 6 === 0)) {
      const angle = graph.evaluate((first + 0.5) * MS_PER_DAY).get(HEB_IDS.leapLever)!;
      expect(angle).toBeCloseTo(hebrewDayStateOf(first).isLeapYear ? LEAP_LEVER_ANGLE.leap : LEAP_LEVER_ANGLE.common, 6);
    }
    expect((2 * LEAP_LEVER_SWING_DEG * LEAP_SECTOR.teeth) / LEAP_SECTOR.pinion).toBeGreaterThan(40);
  });

  it('욤 키푸르 레버의 각이 날짜와 1:1이고, 이웃한 두 날의 바늘이 눈금 하나만큼 떨어진다', () => {
    for (const day of YOM_KIPPUR_DAYS) expect(kippurDayFromLever(kippurLeverAngle(day))).toBe(day);
    const hand = (KIPPUR_LEVER_STEP * KIPPUR_SECTOR.teeth * 32) / (KIPPUR_SECTOR.pinion * 28);
    expect(hand * (180 / Math.PI)).toBeCloseTo(KIPPUR_DEG_PER_DAY, 9);
  });

  it('깎은 캠의 윤곽이 롤러가 지나는 자리를 파고들지 않는다', () => {
    for (const [outline, F, steps] of [[kippurCamOutline(), KIPPUR_FOLLOWER, 19], [leapTrackOutline(), LEAP_FOLLOWER, 19]] as const) {
      for (let i = 0; i < steps * 24; i += 1) {
        const r = outline((i / (steps * 24)) * TWO_PI);
        expect(r).toBeGreaterThan(1.5);
        expect(r).toBeLessThan(F.pivotDistance);
      }
    }
  });
});

describe('배치와 조립', () => {
  const handle = buildHebrewCalendar(mats);

  it('축간거리가 물린 두 휠의 피치 반지름 합과 같다', () => {
    const pitch = (a: number, b: number, module: number): number => ((a + b) * module) / 2;
    const { month, twin, golden, reduction, year } = HEB_AXIS;
    const T = HEB_TEETH;
    expect(distance(month, twin)).toBeCloseTo(pitch(T.month, T.twin, HEB_MODULE), 9);
    expect(distance(twin, golden)).toBeCloseTo(pitch(T.twin, T.idler, HEB_MODULE), 9);
    expect(distance(golden, reduction)).toBeCloseTo(pitch(T.idler, T.reduction, HEB_MODULE), 9);
    expect(distance(golden, year)).toBeCloseTo(pitch(T.golden, T.year, HAND_MODULE), 9);
    expect(distance(RING_CENTER, reduction)).toBeCloseTo(((T.ring - T.ringPinion) * HAND_MODULE) / 2, 9);
  });

  it('짝 축이 한 해에 한 바퀴, 프로그램 링이 열아홉 해에 한 바퀴 돈다', () => {
    const T = HEB_TEETH;
    expect(T.month).toBe(T.twin);
    expect((T.twin * T.ringPinion) / (T.reduction * T.ring)).toBeCloseTo(1 / 19, 12);
  });

  it('층이 앞 플레이트(14.8)와 앞 다이얼(16.65) 사이에 있다', () => {
    for (const z of Object.values(HEB_LAYER)) {
      expect(z - 0.07).toBeGreaterThan(14.8);
      expect(z + 0.07).toBeLessThan(16.65);
    }
  });

  it('부품이 모두 그룹 C로 등록되고 옛 부품은 남아 있지 않다', () => {
    const ids = new Set(handle.parts.map((p) => p.id));
    expect(ids.size).toBe(handle.parts.length);
    for (const p of handle.parts) expect(p.groupId).toBe('C');
    for (const id of ['hebDayFinger', 'hebMonthEndPawl', 'hebProgramWheel', 'hebMonthLengthLever', 'hebTwinWheel', 'hebGoldenStar', 'hebYomKippurCam', 'hebLeapLever']) {
      expect(ids.has(id), id).toBe(true);
    }
    for (const id of ['hebDayWheel', 'hebTransferPinion', 'hebYomKippurRack', 'hebLeapCam', 'hebProgramJumper']) expect(ids.has(id), id).toBe(false);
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
    // 시각과 설정의 차동과 크라운의 설정 관을 더하고 옛 세팅 디스크를 빼 430, 달력을 자정 캠과 폴로 다시 짜 437이다. 히브리력도 자정 캠과 폴,
    // 월 스타와 늘 물린 링으로 다시 짰지만 빠진 부품과 더한 부품의 수가 같다. 시 스타 점퍼의 스프링까지 438, 크로노 푸셔의 레버·폴·점퍼와 스템 코크로 455다. 알람 켬/끔 점퍼와 케이스의 켬/끔 셀렉터까지 457이다.
    // 값 글자 대신 도는 디스크 셋(히브리 연도·소네리 모드·ISO 요일)을 더해 460이다.
    // 히브리 월·요일·달 길이, 야간 침묵, 알람음, 알람 정지 디스크 여섯과 그 기어 열 다섯을 더해 471이다.
    // Q12c에서 연도 이송 다섯(전달 열·핑거·스타·점퍼·스프링)과 낮 길이·제2시간대 낮밤 전달 열, 디스크 셋이 더해져 481이다.
    // Q12d에서 알람 전용 공, 그 해머와 스프링 둘이 늘어 485이다.
    // Q12e의 타격 감기 정지 스타·점퍼·지레와 스프링 둘로 490이다.
    // Q12f의 크로노 상태 전달 열과 디스크로 492이다.
    // Q12i에서 별자리 차트의 태양 바늘·태양 구슬과 그 전달 열이 더해져 495이다.
    // Q12j에서 크라운의 세 자리로 세팅 로커와 피니언 둘, 멈춤 스프링이 더해져 499이다.
    // Q12k에서 크라운이 돌리는 제2시간대 구동의 부품 아홉과 도시 디스크가 더해져 509이다.
    // Q12l에서 차임 알람의 시 호출 레버와 스프링이 더해져 511이다.
    expect(movement.parts).toHaveLength(511);
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);

    const graph = buildHebrewCalendarGraph(movement.hebrewCalendar, { hebrewWheel: movement.calendarWheels.hebrewWheel });
    // 2026-07-28 정오. 표시 디스크가 날짜 스타와 같은 각도로 돈다.
    const readout = readAt(graph, Date.UTC(2026, 6, 28) / MS_PER_DAY);
    const { day, monthNameKo, year } = hebrewInfo(new Date(Date.UTC(2026, 6, 28)), 'UTC');
    expect(readout).toMatchObject({ day, monthNameKo, year });
    const turned = -movement.calendarWheels.hebrewWheel.rotation.z * (30 / TWO_PI);
    expect((((turned - (day - 1)) % 30) + 30) % 30).toBeCloseTo(0, 6);
  });

  it('초기 표시값은 창 시작(5777년 1 티슈레이)과 같다', () => {
    const { day, year, goldenNumber, kippurDay } = hebrewDayStateOf(HEBREW_WINDOW_START_DAY);
    expect(initialHebrewReadout()).toMatchObject({ day, year, goldenNumber, kippurDay });
  });
});
