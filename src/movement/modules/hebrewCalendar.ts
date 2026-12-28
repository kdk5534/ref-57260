// 19년 메토닉 주기를 235슬롯 프로그램 휠로 구운 히브리력 기구 모듈(그룹 C).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry, toothOutline, WHEEL_TIP_ROUND } from '../../geometry/involuteGear';
import {
  createFlatPartGeometry, starWheelGeometry, camGeometry, fingerGeometry, jumperGeometry, arcLineTo,
  bladeGeometry, BLADE_WIDTH, PIVOT_EYE_RADIUS,
} from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { midZ, tube, HAND_MODULE, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, STUD_BORE } from '../../geometry/handWheel';
import {
  MechanismGraph, SourceNode, GearNode, CamFollowerNode, rational, drivingAngle,
  requireInput, followerAngle, followerEnvelopeProfile, steppedCamProfile, LeverSpringNode,
  type CamProfile, type EvalContext, type FollowerGeometry,
  type MechanismNode, type OutputChannel,
} from '../graph';
import {
  CalendarStarNode, JumperLeverNode, makeJumperSpring, calendarPhaseAt, dayWheelDriveMs, readStarStep,
  CAL_IDS, CAL_POS, CAL_TRANSFER_ZERO, type DayState, type DayWheelClock,
} from './perpetualCalendar';
import { hebrewInfo, nextYomKippur } from '../../core/hebrew';
import type { PartEntry } from '../assembly';
import { SCREW_SIZES } from '../../geometry/hardware';
import {
  arborBore, springPins, stopWashers, studAxles, studScrews, DIAL_STUD_RADIUS, DISPLAY_JEWEL_RADIUS, FRONT_PLATE_OUTER_Z, type HardwareSpec,
} from './hardware';

const TWO_PI = Math.PI * 2;
const MS_PER_DAY = 86400000;

function smoothStep(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 프로그램 휠 데이터 — 19년 창의 월 길이를 빌드 타임에 굽는다
// ────────────────────────────────────────────────────────────────────────────

/**
 * 프로그램 휠 유효 창의 첫 히브리 연도. 골든 넘버 1이 되도록 5777을 골랐다
 * (5777 mod 19 === 1). 창은 5777~5795이고 그레고리력 2016-10-03 ~ 2035-10-02에 걸친다.
 * 현재 시각(2026)이 창 한가운데에 들어온다.
 */
export const HEBREW_WINDOW_START_YEAR = 5777;
/** 메토닉 주기 연수. */
export const HEBREW_CYCLE_YEARS = 19;
/** 메토닉 주기 삭망월 수 = 프로그램 휠 슬롯 수. 12×12 + 7×13 = 235. */
export const HEBREW_CYCLE_MONTHS = 235;

/** 13스텝 월 표시 휠의 슬롯 이름. 평년에는 슬롯 5(아다르 1)를 건너뛴다. */
export const HEBREW_MONTH_WHEEL: readonly string[] = [
  'Tishri', 'Heshvan', 'Kislev', 'Tevet', 'Shevat', 'Adar I', 'Adar II',
  'Nisan', 'Iyar', 'Sivan', 'Tamuz', 'Av', 'Elul',
];

const MONTH_NAME_KO: Readonly<Record<string, string>> = {
  Tishri: '티슈레이',
  Heshvan: '헤슈반',
  Kislev: '키슬레브',
  Tevet: '테베트',
  Shevat: '슈바트',
  Adar: '아다르',
  'Adar I': '아다르 1',
  'Adar II': '아다르 2',
  Nisan: '니산',
  Iyar: '이야르',
  Sivan: '시반',
  Tamuz: '탐무즈',
  Av: '아브',
  Elul: '엘룰',
};

/** 연중 월 순번(0부터) → 13스텝 월 휠 슬롯. 평년은 아다르 1 자리를 건너뛴다. */
export function monthStepOf(monthInYear: number, isLeapYear: boolean): number {
  if (isLeapYear) return monthInYear;
  return monthInYear < 5 ? monthInYear : monthInYear + 1;
}

/** 월 휠 슬롯 + 윤년 여부 → ICU 월 이름. 평년의 슬롯 6은 'Adar'다. */
export function monthNameAt(monthStep: number, isLeapYear: boolean): string {
  if (monthStep === 6 && !isLeapYear) return 'Adar';
  return HEBREW_MONTH_WHEEL[monthStep];
}

interface BakedWindow {
  /** 235슬롯 월 길이(29/30). 프로그램 휠 단차의 단일 출처다. */
  monthLengths: number[];
  /** 19개 연도의 월 수(12/13). */
  yearMonths: number[];
  /** 19개 연도의 일수(353~385). 욤 키푸르 연간 캠이 이 값을 인코딩한다. */
  yearDays: number[];
  /** 슬롯 → 그 슬롯이 속한 연도 인덱스(0~18). */
  slotYear: number[];
  /** 연도 인덱스 → 첫 슬롯 번호. */
  yearFirstSlot: number[];
  /** 연도 인덱스 → 주기 시작일로부터의 누적 일수. */
  yearFirstDay: number[];
  /** 슬롯 시작 누적 일수(길이 236). */
  cumDays: number[];
  /** 1970-01-01 = 0 기준 1 티슈레이(창 시작)의 일련번호. */
  startDay: number;
}

/**
 * 창의 월 길이 배열을 hebrew.ts(Intl 히브리력)로 굽는다. **모듈 로드 시 1회만** 돌고,
 * 이후 런타임은 이 표만 읽는다 — 기구가 hebrewInfo를 직접 조회하는 경로는 없다.
 * 1 티슈레이는 그 해 욤 키푸르(티슈레이 10일)의 9일 전이므로 nextYomKippur에서 역산한다.
 */
function bakeWindow(): BakedWindow {
  const yk = nextYomKippur(
    new Date(Date.UTC(HEBREW_WINDOW_START_YEAR - 3761, 6, 1)), 'UTC',
  );
  const startDay = Math.round(yk.getTime() / MS_PER_DAY) - 9;

  const monthLengths: number[] = [];
  const yearMonths: number[] = [];
  const slotYear: number[] = [];
  let dayIndex = startDay;
  let year = HEBREW_WINDOW_START_YEAR;
  let monthsThisYear = 0;
  let yearIndex = 0;

  for (let slot = 0; slot < HEBREW_CYCLE_MONTHS; slot += 1) {
    const info = hebrewInfo(new Date(dayIndex * MS_PER_DAY), 'UTC');
    if (info.day !== 1) {
      throw new Error(`hebrewCalendar: 슬롯 ${slot}이 월 1일이 아니다 (${info.day})`);
    }
    if (info.year !== year) {
      yearMonths.push(monthsThisYear);
      yearIndex += 1;
      year = info.year;
      monthsThisYear = 0;
    }
    // 13스텝 월 휠 매핑이 ICU 월 이름과 일치하는지 굽는 자리에서 확인한다.
    const expected = monthNameAt(monthStepOf(monthsThisYear, info.isLeapYear), info.isLeapYear);
    if (expected !== info.monthName) {
      throw new Error(`hebrewCalendar: 월 휠 매핑 불일치 (${expected} ≠ ${info.monthName})`);
    }
    monthLengths.push(info.monthLength);
    slotYear.push(yearIndex);
    monthsThisYear += 1;
    dayIndex += info.monthLength;
  }
  yearMonths.push(monthsThisYear);

  if (yearMonths.length !== HEBREW_CYCLE_YEARS) {
    throw new Error(`hebrewCalendar: 창 연도 수가 ${yearMonths.length}이다`);
  }

  const cumDays = [0];
  for (let i = 0; i < HEBREW_CYCLE_MONTHS; i += 1) cumDays.push(cumDays[i] + monthLengths[i]);

  const yearFirstSlot: number[] = [];
  const yearFirstDay: number[] = [];
  const yearDays: number[] = [];
  let slotCursor = 0;
  for (let y = 0; y < HEBREW_CYCLE_YEARS; y += 1) {
    yearFirstSlot.push(slotCursor);
    yearFirstDay.push(cumDays[slotCursor]);
    slotCursor += yearMonths[y];
    yearDays.push(cumDays[slotCursor] - cumDays[yearFirstSlot[y]]);
  }

  return {
    monthLengths, yearMonths, yearDays, slotYear, yearFirstSlot, yearFirstDay, cumDays, startDay,
  };
}

const WINDOW = bakeWindow();

/** 235슬롯 프로그램 휠의 월 길이 배열(29/30). */
export const PROGRAM_MONTH_LENGTHS: readonly number[] = WINDOW.monthLengths;
/** 19년 창의 연도별 월 수(12/13). */
export const WINDOW_YEAR_MONTHS: readonly number[] = WINDOW.yearMonths;
/** 19년 창의 연도별 일수. */
export const WINDOW_YEAR_DAYS: readonly number[] = WINDOW.yearDays;
/** 1 티슈레이(창 시작)의 일련번호. 1970-01-01 로컬 자정 = 0. */
export const HEBREW_WINDOW_START_DAY = WINDOW.startDay;
/** 프로그램 휠 한 바퀴의 일수(19년). */
export const HEBREW_CYCLE_DAYS = WINDOW.cumDays[HEBREW_CYCLE_MONTHS];
/** 창 마지막 날의 일련번호(포함). */
export const HEBREW_WINDOW_END_DAY = HEBREW_WINDOW_START_DAY + HEBREW_CYCLE_DAYS - 1;

/** 골든 넘버가 이 집합에 있으면 윤년(13개월)이다. 프로그램 휠 데이터에서 굽는다. */
export const LEAP_GOLDEN_NUMBERS: readonly number[] = WINDOW.yearMonths
  .map((m, i) => (m === 13 ? i + 1 : 0))
  .filter((g) => g > 0);

/** 히브리 연도 최대 일수(욤 키푸르 카운트다운 눈금 수의 근거). */
const MAX_YEAR_DAYS = Math.max(...WINDOW.yearDays);
/** 욤 키푸르 카운트다운 눈금 수. 0 ~ (최대 연 길이 − 1)일까지 담는다. */
export const YOM_KIPPUR_STEPS = MAX_YEAR_DAYS;

// ────────────────────────────────────────────────────────────────────────────
// 2. 프로그램 휠 데이터로 굴러가는 기계식 히브리력 (일련번호의 순수 함수)
// ────────────────────────────────────────────────────────────────────────────

/** 프로그램 휠·스타 각도의 단일 출처가 되는 하루 단위 기구 상태. */
export interface HebrewDayState {
  /** 1970-01-01 로컬 자정 = 0. */
  dayIndex: number;
  /** 프로그램 휠 슬롯(0~234). */
  slot: number;
  /** 이번 달 1일부터의 날짜(1~30). */
  day: number;
  /** 13스텝 월 휠 슬롯(0~12). */
  monthStep: number;
  /** 메토닉 주기 내 연도 위치(1~19). */
  goldenNumber: number;
  /** 창 시작 연도부터의 누적 연수(창 밖이면 음수/19 이상). */
  yearsSinceStart: number;
  year: number;
  isLeapYear: boolean;
  monthLength: number;
  yearLength: number;
  /** 다음 욤 키푸르(티슈레이 10일)까지 남은 일수. 당일이면 0. */
  daysToYomKippur: number;
  /** 19년 프로그램 휠 창 안이면 true. */
  inWindow: boolean;
}

const stateCache = new Map<number, HebrewDayState>();

/** 일련번호 → 기구 상태. 프로그램 휠 표만 쓴다(hebrewInfo를 호출하지 않는다). */
export function hebrewDayStateOf(dayIndex: number): HebrewDayState {
  const hit = stateCache.get(dayIndex);
  if (hit) return hit;

  const n = dayIndex - HEBREW_WINDOW_START_DAY;
  const cycles = Math.floor(n / HEBREW_CYCLE_DAYS);
  const rem = n - cycles * HEBREW_CYCLE_DAYS;
  let slot = 0;
  while (slot < HEBREW_CYCLE_MONTHS - 1 && WINDOW.cumDays[slot + 1] <= rem) slot += 1;

  const yearIndex = WINDOW.slotYear[slot];
  const yearLength = WINDOW.yearDays[yearIndex];
  const dayInYear = rem - WINDOW.yearFirstDay[yearIndex];
  const isLeapYear = WINDOW.yearMonths[yearIndex] === 13;
  const state: HebrewDayState = {
    dayIndex,
    slot,
    day: rem - WINDOW.cumDays[slot] + 1,
    monthStep: monthStepOf(slot - WINDOW.yearFirstSlot[yearIndex], isLeapYear),
    goldenNumber: yearIndex + 1,
    yearsSinceStart: cycles * HEBREW_CYCLE_YEARS + yearIndex,
    year: HEBREW_WINDOW_START_YEAR + cycles * HEBREW_CYCLE_YEARS + yearIndex,
    isLeapYear,
    monthLength: WINDOW.monthLengths[slot],
    yearLength,
    daysToYomKippur: dayInYear <= 9 ? 9 - dayInYear : yearLength - dayInYear + 9,
    inWindow: cycles === 0,
  };
  if (stateCache.size > 512) stateCache.clear();
  stateCache.set(dayIndex, state);
  return state;
}

/** 퍼페추얼 캘린더의 DayState에서 히브리 기구 상태를 얻는다(같은 일련번호 축을 쓴다). */
function fromDay(day: DayState): HebrewDayState {
  return hebrewDayStateOf(day.dayIndex);
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 배치 (근거는 context-notes.md P7 절)
// ────────────────────────────────────────────────────────────────────────────

/**
 * 히브리력 층 z 슬라이스(mm). 앞 플레이트 상단 14.8과 핸드 웍스 휠 층(16.7~) 사이에서
 * 모션 웍스(아워 휠 15.075~15.625 · 미닛 휠 15.775~16.325 · 캐논 피니언 반지름 3.0)와
 * 키리스 세팅 휠 2(15.775~16.325) · 세팅 휠 1 피니언(15.70~16.40)을 피해 잡은 5장이다.
 * 모든 부품이 반지름 19 밖에 있거나(s0~s3) 미닛 휠 위(s4)에 있어 이 층과 겹치지 않는다.
 */
export const HEB_SLICE = {
  /** 욤 키푸르 계열. 아워 휠·전달 휠 윗면(15.625) 위, 세팅 휠 1 피니언 밑면(15.70) 아래. */
  s0: 15.58,
  /** 월 이송 핑거 + 월 휠. */
  s1: 15.79,
  /** 전달 피니언 + 24시간 휠 + 골든 넘버 계열. */
  s2: 16.00,
  /** 날짜 스타 + 일 이송 핑거 + 연도 카운터. */
  s3: 16.21,
  /** 235슬롯 프로그램 휠 + 이송 핑거 + 월 길이 레버. 미닛 휠·세팅 휠 2 윗면(16.325) 위. */
  s4: 16.47,
} as const;
/** 히브리력 층 부품 두께(mm). */
export const HEB_THICKNESS = 0.14;
/** 히브리력 축의 다이얼 쪽 끝 z. */
const HEB_DIAL_PIVOT_Z = 16.57;
/** 핸드 웍스의 첫 휠(z 17.1)까지 싣는 골든 넘버·욤 키푸르 스터드의 끝 z. */
const HAND_STUD_TOP_Z = 17.35;
/** 월 휠 아버의 위 끝 z. 프로그램 링(16.40~) 밑을 지나므로 링 아래에서 끝낸다. */
const HEB_MONTH_ARBOR_TOP_Z = 16.32;

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function v2(x: number, y: number): THREE.Vector2 {
  return new THREE.Vector2(x, y);
}

function step(from: THREE.Vector2, deg: number, distance: number): THREE.Vector2 {
  const a = (deg * Math.PI) / 180;
  return v2(from.x + distance * Math.cos(a), from.y + distance * Math.sin(a));
}

/** 전달 피니언-24시간 휠 단의 모듈(mm). 축간거리 6.3이라야 날짜 아버가 24시간 휠 이끝 밖에 선다(Q8g, 5/16날 모듈 0.5에서 바꿈). */
export const HEB_MODULE = 0.3;

/** 잇수·슬롯 수. */
export const HEB_TEETH = {
  /** 캘린더 전달 아버 위에 얹은 히브리 전달 피니언. */
  transferPinion: 10,
  /** 하루 1회전 휠. 10/32라 전달 아버(3.2회전/일)에서 정확히 1회전/일이 된다. */
  dayWheel: 32,
  dateStar: 30,
  monthStar: 13,
  goldenStar: 19,
  /** 연도 카운터 일의 자리 휠. */
  yearCounter: 10,
  programWheel: HEBREW_CYCLE_MONTHS,
} as const;

/** 스타 이끝/이뿌리 반지름(mm). */
export const HEB_RADIUS = {
  dateStarTip: 4.5,
  dateStarRoot: 3.7,
  monthStarTip: 3.0,
  monthStarRoot: 2.4,
  goldenStarTip: 3.2,
  goldenStarRoot: 2.6,
  yearCounterTip: 2.0,
  yearCounterRoot: 1.5,
  /** 프로그램 휠 안쪽 톱니 이끝(안쪽을 향한다). 이송 핑거가 여기를 민다. */
  programTip: 21.0,
  /** 프로그램 휠 안쪽 톱니 이뿌리. */
  programRoot: 21.5,
} as const;

/**
 * 프로그램 휠 바깥 테 = 월 길이 트랙 반지름(mm). 29일 칸이 더 깊다(P4 스네일과 같은 규약).
 * 한 칸의 폭이 0.65뿐이라 단차를 0.15로 두고, 롤러(반지름 0.2)가 바닥에 닿았다가 경사를 타고 빠져나오게 한다.
 */
export const PROGRAM_TRACK_RADIUS: Readonly<Record<number, number>> = { 29: 24.45, 30: 24.6 };
/** 트랙 단차의 호 길이(mm). 링은 한 방향으로만 돌아 내려가는 쪽은 거의 수직, 올라오는 쪽은 45° 경사다. */
const TRACK_FALL_RUN = 0.04;
const TRACK_RISE_RUN = 0.15;
/** 29일 칸에서 쉬는 롤러가 칸 시작에서 떨어진 호 길이(mm). 레버가 비스듬히 들려 30일 칸에서는 0.24 앞쪽에 앉는다. */
const TRACK_REST_ARC = 0.4;

/** 트랙 반지름을 월 길이로 되읽는다(월 길이 전환 레버가 하는 일). */
function lengthFromTrackRadius(r: number): number {
  if (PROGRAM_TRACK_RADIUS[29] === r) return 29;
  if (PROGRAM_TRACK_RADIUS[30] === r) return 30;
  throw new Error(`hebrewCalendar: 트랙 반지름 ${r}에 대응하는 월 길이가 없다`);
}

/** 슬롯 번호의 트랙 반지름(mm). */
export function programTrackRadiusAt(slot: number): number {
  const s = ((slot % HEBREW_CYCLE_MONTHS) + HEBREW_CYCLE_MONTHS) % HEBREW_CYCLE_MONTHS;
  return PROGRAM_TRACK_RADIUS[WINDOW.monthLengths[s]];
}

/** 욤 키푸르 연간 캠 반지름(mm). 연 길이 353~385를 반지름에 직접 새긴다. 하루 0.03이라 칸 사이 경사를 롤러가 타 넘는다(Q8g, 0.08에서 줄임). */
export function yomKippurCamRadiusAt(goldenStep: number): number {
  const g = ((goldenStep % HEBREW_CYCLE_YEARS) + HEBREW_CYCLE_YEARS) % HEBREW_CYCLE_YEARS;
  return 3.4 + 0.03 * (WINDOW.yearDays[g] - 353);
}

// ── 중심 좌표 ────────────────────────────────────────────────────────────
// 방위각은 다섯 층의 원판·핑거·레버·축·보석·나사와 앞 플레이트 창을 한꺼번에 놓고 가장 좁은 틈을 넓힌 배치 탐색의 결과다
// (Q8g, context-notes.md). 축간거리는 핑거 도달 + 스타 이끝, 잇수 합 × 모듈 / 2로 정해져 있어 방위만 고를 수 있다.
/** 히브리 날짜 스타 — hebrewWheel 표시 디스크와 동축이다. 캘린더 날짜 핑거·24시간 휠·파워리저브 축을 피한 자리다. */
const P_DATE = v2(17.5, 7.15);
/** 캘린더 전달 아버(P4). 여기에 히브리 전달 피니언을 얹는다. */
const P_TRANSFER = v2(CAL_POS.transfer.x, CAL_POS.transfer.y);
/** 히브리 24시간 휠. 전달 피니언과 (10+32)×0.3/2 = 6.3mm 떨어져 물린다. */
const P_DAY = step(P_TRANSFER, 325.35, ((HEB_TEETH.transferPinion + HEB_TEETH.dayWheel) * HEB_MODULE) / 2);
/** 히브리 월 휠. 날짜 스타에서 5.5mm(핑거 2.5 + 이끝 3.0). */
const P_MONTH = step(P_DATE, 55.2, 5.5);
/** 골든 넘버 휠. 월 휠에서 7.0mm(핑거 3.8 + 이끝 3.2). */
const P_GOLDEN = step(P_MONTH, 101.47, 7.0);
/** 연도 카운터 휠. 골든 넘버 휠에서 5.5mm(핑거 3.5 + 이끝 2.0). */
const P_YEAR = step(P_GOLDEN, 170.67, 5.5);

/**
 * 프로그램 휠(대형 링) 중심. 안쪽 이끝(21.0)이 날짜 스타를 품고, 바깥 테(24.6)가 케이스 안쪽과 문페이즈 창(0, 25) 사이를
 * 지나는 좁은 자리다. 무브먼트와 동심으로 두면 링 테가 문페이즈 창을 가로질러 달을 가린다.
 */
const P_PROGRAM = v2(8.72, -6.65);

/** 부품 중심 좌표(mm). */
export const HEB_POS = {
  transferPinion: P_TRANSFER,
  dayWheel: P_DAY,
  dateStar: P_DATE,
  dateJumper: step(P_DATE, 136.58, 7.0),
  monthStar: P_MONTH,
  monthJumper: step(P_MONTH, 342.17, 5.6),
  goldenStar: P_GOLDEN,
  goldenJumper: step(P_GOLDEN, 338.54, 5.8),
  yearCounter: P_YEAR,
  programWheel: P_PROGRAM,
  /** 프로그램 휠 점퍼 피벗. 링 안쪽 반지름 17.0(바깥으로 뻗은 팔 4.0이 안쪽 이끝 21.0에 닿는다). */
  programJumper: step(P_PROGRAM, 19.29, 17.0),
  /** 월 길이 전환 레버 피벗. 링 바깥 반지름 28.5. */
  lengthLever: step(P_PROGRAM, 229.51, 28.5),
  yomKippurFollower: step(P_GOLDEN, 102.52, 7.0),
  yomKippurRack: v2(17, -12),
  /** 윤년 레버 피벗. 레버의 72날 부채꼴이 12시 오른쪽 바늘(16.5, 23)의 12날 관에 물린다. */
  leapLever: v2(16.5 + Math.sqrt(6.72 ** 2 - 1), 22),
} as const;

/**
 * 프로그램 링 안내 롤러 3개의 방위(도, 링 중심 기준). 링에는 가운데 축이 없으므로 안쪽 이끝에 닿는 롤러 셋이 중심을 잡고,
 * 롤러 밑 플랜지가 링을 받친다.
 */
const PROGRAM_GUIDE_DEG = [37.74, 178.77, 275.29] as const;
/** 안내 롤러 반지름과 이끝 사이 틈(mm). */
const PROGRAM_GUIDE = { roller: 1.0, gap: 0.03, flange: 1.45, stud: 0.35 } as const;

/** 핑거 도달 반지름(mm). 전부 "축간거리 − 스타 이끝"으로 유도한다. */
export const HEB_FINGER = {
  /** 24시간 휠에 붙어 자정마다 날짜 스타를 미는 핑거. */
  day: P_DAY.distanceTo(P_DATE) - HEB_RADIUS.dateStarTip,
  /** 날짜 스타 아버에 붙어 월말에 월 휠을 미는 핑거. */
  month: P_DATE.distanceTo(P_MONTH) - HEB_RADIUS.monthStarTip,
  /** 날짜 스타 아버에 붙어 월말에 프로그램 휠 안쪽 톱니를 한 칸 미는 긴 핑거. */
  program: HEB_RADIUS.programTip - P_DATE.distanceTo(P_PROGRAM),
  /** 월 휠 아버에 붙어 로쉬 하샤나에 골든 넘버 휠을 미는 핑거. */
  golden: P_MONTH.distanceTo(P_GOLDEN) - HEB_RADIUS.goldenStarTip,
  /** 골든 넘버 휠 아버에 붙어 연도 카운터를 미는 핑거. */
  year: P_GOLDEN.distanceTo(P_YEAR) - HEB_RADIUS.yearCounterTip,
} as const;

/** 월 길이 전환 레버 팔로워 기하. 프로그램 휠 바깥 트랙을 롤러로 읽는다(캠 중심 = 링 중심). */
export const LENGTH_LEVER_GEOMETRY: FollowerGeometry = {
  pivotDistance: P_PROGRAM.distanceTo(HEB_POS.lengthLever),
  pivotAngle: Math.atan2(
    HEB_POS.lengthLever.y - P_PROGRAM.y, HEB_POS.lengthLever.x - P_PROGRAM.x,
  ),
  armLength: 4.5,
  rollerRadius: 0.2,
};

/** 욤 키푸르 연간 캠 팔로워 기하. */
export const YOM_KIPPUR_FOLLOWER: FollowerGeometry = {
  pivotDistance: P_GOLDEN.distanceTo(HEB_POS.yomKippurFollower),
  pivotAngle: Math.atan2(
    HEB_POS.yomKippurFollower.y - P_GOLDEN.y, HEB_POS.yomKippurFollower.x - P_GOLDEN.x,
  ),
  armLength: 4.6,
  rollerRadius: 0.4,
};

/** 욤 키푸르 캠 프로파일의 위상. */
const YOM_KIPPUR_CAM_PHASE = YOM_KIPPUR_FOLLOWER.pivotAngle - Math.PI / HEBREW_CYCLE_YEARS;

/** 욤 키푸르 연간 캠(19슬롯)의 운동 법칙. */
export const yomKippurCamProfile: CamProfile = steppedCamProfile(
  yomKippurCamRadiusAt, HEBREW_CYCLE_YEARS, YOM_KIPPUR_CAM_PHASE, 0.8,
);

/** 윤년 캠(골든 넘버 축의 19칸)과 레버의 층 z(두께 가운데). 레버의 부채꼴은 한 층 위에 있다. */
const LEAP_CAM_Z = midZ(16.6, 1);
const LEAP_SECTOR_Z = midZ(16.8, 1);
/** 윤년 캠 팔로워 기하. */
export const LEAP_FOLLOWER: FollowerGeometry = {
  pivotDistance: P_GOLDEN.distanceTo(HEB_POS.leapLever),
  pivotAngle: Math.atan2(HEB_POS.leapLever.y - P_GOLDEN.y, HEB_POS.leapLever.x - P_GOLDEN.x),
  armLength: 3.4, rollerRadius: 0.3, orientation: -1,
};
/** 윤년 캠의 반지름(mm): 평년 칸은 높고 윤년 칸은 낮다. */
const LEAP_CAM_RADIUS = { common: 3.95, leap: 3.5 } as const;
/** 윤년 캠의 운동 법칙. 칸 0이 골든 넘버 1이다. */
export const leapYearCamProfile: CamProfile = steppedCamProfile(
  (step) => (LEAP_GOLDEN_NUMBERS.includes(step + 1) ? LEAP_CAM_RADIUS.leap : LEAP_CAM_RADIUS.common),
  HEBREW_CYCLE_YEARS, LEAP_FOLLOWER.pivotAngle - Math.PI / HEBREW_CYCLE_YEARS, 0.7,
);
/** 평년·윤년 자세의 레버 각(rad)과, 그 가운데에서 한쪽으로 도는 각(도). */
const LEAP_LEVER_ANGLES = {
  common: followerAngle(() => LEAP_CAM_RADIUS.common, LEAP_FOLLOWER, 0),
  leap: followerAngle(() => LEAP_CAM_RADIUS.leap, LEAP_FOLLOWER, 0),
} as const;
export const LEAP_LEVER_SWING_DEG = ((LEAP_LEVER_ANGLES.leap - LEAP_LEVER_ANGLES.common) * 90) / Math.PI;
/**
 * 윤년 레버 리턴 스프링의 고정단 자리·길이·놓는 각(두 자세의 가운데)과, 레버가 1rad 돌 때 고정단에서 도는 각. 팔 밑동을 옆에서 밀어
 * 롤러를 캠에 붙인다(2D 탐색: 레버가 도는 내내 틈 0.03 안팎).
 */
const LEAP_SPRING = { x: 17.4, y: 27.6, length: 6.8, angle: (-47.375 * Math.PI) / 180, gain: -0.2255 } as const;

/** 월 길이 전환 레버의 두 자세(rad). 트랙 반지름을 코사인 법칙으로 그대로 푼다. */
export function lengthLeverAngleFor(monthLength: number): number {
  const r = PROGRAM_TRACK_RADIUS[monthLength];
  if (r === undefined) throw new Error(`hebrewCalendar: 월 길이 ${monthLength}는 트랙에 없다`);
  return followerAngle(() => r, LENGTH_LEVER_GEOMETRY, 0);
}

const LENGTH_LEVER_ANGLE_29 = lengthLeverAngleFor(29);
const LENGTH_LEVER_ANGLE_30 = lengthLeverAngleFor(30);

/** 레버 각에서 롤러 중심의 자리(프로그램 휠 중심 기준 극좌표). */
function lengthRollerAt(leverAngle: number): { r: number; phi: number } {
  const G = LENGTH_LEVER_GEOMETRY;
  const x = G.pivotDistance * Math.cos(G.pivotAngle) + G.armLength * Math.cos(leverAngle);
  const y = G.pivotDistance * Math.sin(G.pivotAngle) + G.armLength * Math.sin(leverAngle);
  return { r: Math.hypot(x, y), phi: Math.atan2(y, x) };
}

/** 트랙 칸 하나의 각(rad). */
const TRACK_PITCH = TWO_PI / HEBREW_CYCLE_MONTHS;
/** 휠 각도 0에서 칸 0이 시작하는 방위(rad). 그때 롤러가 칸 0의 TRACK_REST_ARC에 앉는다. */
const PROGRAM_TRACK_PHASE = lengthRollerAt(LENGTH_LEVER_ANGLE_29).phi - TRACK_REST_ARC / PROGRAM_TRACK_RADIUS[29];

/** 트랙 칸 slot의 외곽 꼭짓점(휠 좌표 [방위, 반지름]). 끝 점은 다음 칸의 첫 점과 같다. */
function trackSlotOutline(slot: number): Array<[number, number]> {
  const r = programTrackRadiusAt(slot);
  const before = programTrackRadiusAt(slot - 1);
  const after = programTrackRadiusAt(slot + 1);
  const a0 = PROGRAM_TRACK_PHASE + slot * TRACK_PITCH;
  const a1 = a0 + TRACK_PITCH;
  const points: Array<[number, number]> = [[a0, Math.max(before, r)]];
  if (before > r) points.push([a0 + TRACK_FALL_RUN / r, r]);
  if (after > r) points.push([a1 - TRACK_RISE_RUN / r, r]);
  points.push([a1, Math.max(after, r)]);
  return points;
}

/** 휠이 progress칸 돌았을 때 레버 각 leverAngle인 롤러와 트랙 외곽 사이의 틈(mm). 파고들면 음수다. */
export function lengthRollerGap(progress: number, leverAngle: number): number {
  const { r, phi } = lengthRollerAt(leverAngle);
  const at = phi + progress * TRACK_PITCH;
  const slot = Math.floor((at - PROGRAM_TRACK_PHASE) / TRACK_PITCH);
  const x = r * Math.cos(at);
  const y = r * Math.sin(at);
  let best = Infinity;
  let inside = false;
  for (let s = slot - 1; s <= slot + 1; s += 1) {
    const points = trackSlotOutline(s);
    for (let i = 0; i + 1 < points.length; i += 1) {
      const [pa, pr] = points[i];
      const [qa, qr] = points[i + 1];
      const px = pr * Math.cos(pa);
      const py = pr * Math.sin(pa);
      const ex = qr * Math.cos(qa) - px;
      const ey = qr * Math.sin(qa) - py;
      const t = Math.min(1, Math.max(0, ((x - px) * ex + (y - py) * ey) / (ex * ex + ey * ey)));
      best = Math.min(best, Math.hypot(x - px - t * ex, y - py - t * ey));
      if (at >= pa && at < qa) inside = ex * (y - py) - ey * (x - px) > 0;
    }
  }
  return (inside ? -best : best) - LENGTH_LEVER_GEOMETRY.rollerRadius;
}

/** 휠이 칸 사이를 도는 동안 스프링에 눌린 롤러가 트랙에 닿는 레버 각(rad). 두 쉼 각 사이에서 접점을 이분법으로 찾는다. */
function lengthLeverContact(progress: number): number {
  let low = LENGTH_LEVER_ANGLE_29;
  let high = LENGTH_LEVER_ANGLE_30;
  if (lengthRollerGap(progress, low) >= 0) return low;
  for (let i = 0; i < 24; i += 1) {
    const mid = (low + high) / 2;
    if (lengthRollerGap(progress, mid) >= 0) high = mid;
    else low = mid;
  }
  return high;
}

/** 레버 각도에서 이번 달 길이를 되읽는다. 두 자세 중 가까운 쪽을 고른다. */
export function readMonthLength(leverAngle: number): 29 | 30 {
  const d29 = Math.abs(leverAngle - LENGTH_LEVER_ANGLE_29);
  const d30 = Math.abs(leverAngle - LENGTH_LEVER_ANGLE_30);
  return lengthFromTrackRadius(
    d29 <= d30 ? PROGRAM_TRACK_RADIUS[29] : PROGRAM_TRACK_RADIUS[30],
  ) as 29 | 30;
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 노드 2종
// ────────────────────────────────────────────────────────────────────────────

/** 자정 점프 창(시간). P4 캘린더 스타와 같은 1분이다. */
const JUMP_WINDOW_HOURS = 1 / 60;

export interface MonthLengthLeverOptions {
  id: string;
  /** 프로그램 휠 노드 id. */
  programId: string;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

/**
 * 프로그램 휠 단차를 읽어 29일/30일 두 자세를 오가는 월 길이 전환 레버.
 * 235슬롯은 CamFollowerNode의 1024샘플 LUT로는 계단이 뭉개지므로(슬롯당 4.4샘플)
 * 멈춰 있을 때는 슬롯 인덱스로 자세를 정하고, 칸을 넘는 동안은 롤러와 트랙의 접점에서 각을 푼다.
 */
export class MonthLengthLeverNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  private readonly programId: string;

  constructor(o: MonthLengthLeverOptions) {
    this.id = o.id;
    this.programId = o.programId;
    this.inputs = [o.programId];
    this.object = o.object;
    this.channel = o.channel;
  }

  evaluate(ctx: EvalContext): number {
    const angle = requireInput(ctx, this.programId, this.id);
    const progress = -angle / (TWO_PI / HEBREW_CYCLE_MONTHS);
    const slot = Math.floor(progress + 1e-6);
    const frac = progress - slot;
    if (frac < 1e-6) return programTrackRadiusAt(slot) === PROGRAM_TRACK_RADIUS[29] ? LENGTH_LEVER_ANGLE_29 : LENGTH_LEVER_ANGLE_30;
    return lengthLeverContact(progress);
  }
}

export interface HebrewIndexOptions {
  id: string;
  /** 이 지시부를 미는 노드 id(위상 정렬 간선). */
  driverId: string;
  /** 하루 상태 → 정수 눈금. 스타와 달리 모듈로가 없어 누적값도 담을 수 있다. */
  value: (state: HebrewDayState) => number;
  stepAngle: number;
  direction?: 1 | -1;
  jumpWindowHours?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

/**
 * 자정 창에서 다음 값으로 넘어가는 정수 눈금 지시부.
 * 연도 카운터(1씩 증가)와 욤 키푸르 카운트다운(1씩 감소, 로쉬 하샤나에 한 해치 플라이백)에 쓴다.
 * 이송량을 잇수로 나머지 연산하지 않는다는 점이 CalendarStarNode와 다르다.
 */
export class HebrewIndexNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly stepAngle: number;
  private readonly valueOf: (state: HebrewDayState) => number;
  private readonly direction: number;
  private readonly window: number;

  constructor(o: HebrewIndexOptions) {
    this.id = o.id;
    this.inputs = [o.driverId, HEB_DAY_CLOCK.id];
    this.valueOf = o.value;
    this.stepAngle = o.stepAngle;
    this.direction = o.direction ?? -1;
    this.window = o.jumpWindowHours ?? JUMP_WINDOW_HOURS;
    this.object = o.object;
    this.channel = o.channel;
  }

  /** 연속 눈금 위치. 자정 창 밖에서는 정확히 정수다. */
  progressAt(driveMs: number): number {
    const { day, dayFraction } = calendarPhaseAt(driveMs);
    const cur = this.valueOf(hebrewDayStateOf(day.dayIndex));
    const next = this.valueOf(hebrewDayStateOf(day.dayIndex + 1));
    if (cur === next || this.window <= 0) return cur;
    const hour = dayFraction * 24;
    const start = 24 - this.window;
    if (hour <= start) return cur;
    return cur + (next - cur) * smoothStep((hour - start) / this.window);
  }

  evaluate(ctx: EvalContext): number {
    const driveMs = dayWheelDriveMs(requireInput(ctx, HEB_DAY_CLOCK.id, this.id), HEB_DAY_CLOCK);
    return this.direction * this.progressAt(driveMs) * this.stepAngle;
  }
}

/** 눈금 지시부 각도에서 정수 값을 되읽는다. */
export function readIndex(angle: number, stepAngle: number): number {
  return Math.round(-angle / stepAngle);
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

/**
 * 235슬롯 프로그램 휠 링.
 * 바깥 테는 슬롯마다 반지름이 다른 월 길이 트랙(29일 칸이 0.15mm 깊다),
 * 안쪽 테는 이송 핑거가 미는 235개 톱니다. 트랙 외곽은 레버의 접촉 계산과 같은 함수에서 나온다.
 */
function programRingGeometry(thickness: number): THREE.BufferGeometry {
  const n = HEBREW_CYCLE_MONTHS;
  const pitch = TRACK_PITCH;
  const shape = new THREE.Shape(
    Array.from({ length: n }, (_, i) => trackSlotOutline(i).slice(0, -1)).flat()
      .map(([a, r]) => new THREE.Vector2(r * Math.cos(a), r * Math.sin(a))),
  );

  const hole = new THREE.Path();
  const tip = HEB_RADIUS.programTip;
  const root = HEB_RADIUS.programRoot;
  for (let i = n - 1; i >= 0; i -= 1) {
    const aTip = PROGRAM_TRACK_PHASE + (i + 0.5) * pitch;
    const aRoot = PROGRAM_TRACK_PHASE + i * pitch;
    if (i === n - 1) hole.moveTo(tip * Math.cos(aTip), tip * Math.sin(aTip));
    else hole.lineTo(tip * Math.cos(aTip), tip * Math.sin(aTip));
    hole.lineTo(root * Math.cos(aRoot), root * Math.sin(aRoot));
  }
  hole.closePath();
  shape.holes.push(hole);

  return createFlatPartGeometry(shape, thickness);
}

/** 욤 키푸르 카운트다운 포인터. 피벗 눈(원점) + +X로 뻗은 살 + 부채꼴 눈금 테. */
function rackSectorGeometry(
  radius: number, spanRad: number, thickness: number, bore: number,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const half = spanRad / 2;
  const inner = radius * 0.82;
  const w = 0.35;
  const eye = Math.asin(w / PIVOT_EYE_RADIUS);
  const root = Math.asin(w / inner);
  s.moveTo(PIVOT_EYE_RADIUS * Math.cos(eye), -w);
  for (const [r, a0, a1] of [
    [inner, -root, -half], [radius, -half, half], [inner, half, root], [PIVOT_EYE_RADIUS, eye, Math.PI * 2 - eye],
  ]) {
    s.lineTo(r * Math.cos(a0), r * Math.sin(a0));
    arcLineTo(s, 0, 0, r, a0, a1);
  }
  s.closePath();
  return createFlatPartGeometry(s, thickness, { bore });
}

function makeGear(teeth: number, thickness: number, mat: THREE.Material, bore = 0, tipRound?: number): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module: HEB_MODULE, teeth, thickness, boreRadius: bore, spokes: 0, tipRound,
  }), mat);
}

/** 점퍼·레버 팔의 반폭(mm). */
const LEVER_HALF_WIDTH = 0.38;

/** 점퍼 팔이 향하는 각(rad). 스타 점퍼는 스타 중심을, 프로그램 점퍼는 링 안쪽 이(바깥쪽)를 향한다. */
const JUMPER_ANGLE = {
  date: angleBetween(HEB_POS.dateJumper, P_DATE),
  month: angleBetween(HEB_POS.monthJumper, P_MONTH),
  golden: angleBetween(HEB_POS.goldenJumper, P_GOLDEN),
  program: angleBetween(P_PROGRAM, HEB_POS.programJumper),
} as const;

/** 피벗 그룹 + 자식 레버. 회전은 그룹의 rotation.z로 준다. */
function makeLever(
  pos: THREE.Vector2, z: number, armLength: number, mat: THREE.Material, restAngle: number,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(pos.x, pos.y, z);
  const lever = new THREE.Mesh(jumperGeometry(armLength, HEB_THICKNESS, LEVER_HALF_WIDTH), mat);
  lever.rotation.z = -Math.PI / 2;
  pivot.add(lever);
  pivot.rotation.z = restAngle;
  return pivot;
}

// ────────────────────────────────────────────────────────────────────────────
// 6. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const HEB_IDS = {
  dayWheel: 'hebDayWheel',
  transferPinion: 'hebTransferPinion',
  dayFinger: 'hebDayFinger',
  dateStar: 'hebDateStar',
  dateDisc: 'hebrewDisc',
  dateJumper: 'hebDateJumper',
  monthFinger: 'hebMonthFinger',
  monthStar: 'hebMonthStar',
  monthJumper: 'hebMonthJumper',
  programFinger: 'hebProgramFinger',
  programWheel: 'hebProgramWheel',
  programJumper: 'hebProgramJumper',
  lengthLever: 'hebMonthLengthLever',
  goldenFinger: 'hebGoldenFinger',
  goldenStar: 'hebGoldenStar',
  goldenJumper: 'hebGoldenJumper',
  yearFinger: 'hebYearFinger',
  yearCounter: 'hebYearCounter',
  yomKippurCam: 'hebYomKippurCam',
  yomKippurLever: 'hebYomKippurLever',
  yomKippurRack: 'hebYomKippurRack',
  leapCam: 'hebLeapCam',
  leapLever: 'hebLeapLever',
} as const;

/** 윤년 레버의 팔 옆선(팔 축을 따라간 거리 x, 옆으로 떨어진 거리 y). 캠은 +y 쪽이라, 롤러 뒤의 높은 칸을 비켜 −y로 휜다. */
const LEAP_LEVER_SHAPE = {
  eye: 0.7,
  outer: [[0.606, -0.35], [1.7, -0.35], [2.2, -0.5], [2.7, -0.45], [3.1, -0.2], [3.55, -0.15]],
  inner: [[3.55, 0.12], [2.95, 0.12], [2.6, -0.15], [2, -0.02], [1.3, 0.2], [0.671, 0.2]],
} as const;
/** 윤년 레버의 부채꼴 잇수(한 바퀴 기준)와 양옆으로 남긴 각(도). */
const LEAP_SECTOR = { teeth: 72, halfDeg: 14 } as const;

/** 윤년 레버: 캠을 읽는 팔, 한 층 위에서 바늘 관을 돌리는 부채꼴, 판까지 닿는 슬리브가 한 몸이다. 원점은 팔의 두께 가운데다. */
function leapLeverGeometry(): THREE.BufferGeometry {
  const { eye, outer, inner } = LEAP_LEVER_SHAPE;
  const plate = (points: ReadonlyArray<readonly [number, number]>): THREE.BufferGeometry => {
    const s = new THREE.Shape();
    points.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
    const [first, last] = [points[0], points[points.length - 1]];
    arcLineTo(s, 0, 0, eye, Math.atan2(last[1], last[0]), TWO_PI + Math.atan2(first[1], first[0]));
    s.closePath();
    return createFlatPartGeometry(s, HAND_WHEEL_THICKNESS, { bore: STUD_BORE });
  };
  const teeth = toothOutline({ module: HAND_MODULE, teeth: LEAP_SECTOR.teeth, thickness: 1, flankSamples: 3 });
  const half = Math.round((teeth.length * LEAP_SECTOR.halfDeg) / 360);
  const rim = Array.from({ length: 2 * half + 1 }, (_, i): [number, number] => {
    const p = teeth[(i - half + teeth.length) % teeth.length];
    return [p.x, p.y];
  });
  const side = (sign: 1 | -1): [number, number] => [eye * Math.cos(1.2), sign * eye * Math.sin(1.2)];
  return mergeSolids([
    plate([...outer, ...inner]), plate([side(-1), ...rim, side(1)]).translate(0, 0, LEAP_SECTOR_Z - LEAP_CAM_Z),
    tube(STUD_BORE, SLEEVE_RADIUS, FRONT_PLATE_OUTER_Z + 0.02 - LEAP_CAM_Z, LEAP_SECTOR_Z - LEAP_CAM_Z),
  ]);
}

export interface HebrewCalendarHandle {
  group: THREE.Group;
  parts: PartEntry[];
  transferPinion: THREE.Group;
  dayWheel: THREE.Mesh;
  dayFinger: THREE.Mesh;
  dateStar: THREE.Group;
  dateJumper: THREE.Group;
  monthFinger: THREE.Mesh;
  monthStar: THREE.Mesh;
  monthJumper: THREE.Group;
  programFinger: THREE.Mesh;
  programWheel: THREE.Mesh;
  programJumper: THREE.Group;
  lengthLever: THREE.Group;
  goldenFinger: THREE.Mesh;
  goldenStar: THREE.Mesh;
  goldenJumper: THREE.Group;
  yearFinger: THREE.Mesh;
  yearCounter: THREE.Mesh;
  leapCam: THREE.Mesh;
  leapLever: THREE.Group;
  leapSpring: THREE.Mesh;
  yomKippurCam: THREE.Mesh;
  yomKippurLever: THREE.Group;
  yomKippurRack: THREE.Group;
  /** 점퍼 4세트를 누르는 판스프링. */
  jumperSprings: Record<keyof typeof JUMPER_ANGLE, THREE.Mesh>;
  /** 회전 아버(전달 피니언·24시간 휠·날짜/월/골든넘버 스타·연도 카운터)와 보석, 프로그램 링 안내 롤러, 점퍼·레버의 피벗 기둥과 나사. */
  hardware: HardwareSpec[];
}

/** 히브리력 기구 부품을 만들어 배치한다. 그래프 배선은 registerHebrewCalendar가 맡는다. */
export function buildHebrewCalendar(mats: WatchMaterials): HebrewCalendarHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const P = HEB_POS;
  const S = HEB_SLICE;
  const F = HEB_FINGER;
  const R = HEB_RADIUS;
  // 아버에 끼우는 휠·스타·캠·핑거의 보어. 날짜 축은 표시 휠 아버(assembly.ts)와 하나로 합쳐지므로 그 굵기를 따른다.
  const bore = arborBore({ r: 1.0 });
  const dateBore = arborBore({ r: DISPLAY_JEWEL_RADIUS });

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'C' });
  };

  /** 점퍼 팔 옆에 붙는 판스프링을 만들어 넣는다. */
  const springFor = (pivot: THREE.Vector2, z: number, armAngle: number, armLength: number): THREE.Mesh => {
    const spring = makeJumperSpring(pivot, z, armAngle, armLength, LEVER_HALF_WIDTH, HEB_THICKNESS, mats.springSteel);
    group.add(spring);
    return spring;
  };

  // ── 전달 피니언 + 24시간 휠 ─────────────────────────────────────────────
  const transferPinion = new THREE.Group();
  transferPinion.add(
    makeGear(HEB_TEETH.transferPinion, HEB_THICKNESS, mats.pinion, bore),
  );
  transferPinion.position.set(P.transferPinion.x, P.transferPinion.y, S.s2);
  group.add(transferPinion);
  add('hebTransferPinion', transferPinion, '히브리 전달 피니언',
    '퍼페추얼 캘린더 전달 아버를 히브리력 층까지 연장해 얹은 10날 피니언이다. 32날 히브리 24시간 휠을 정확히 하루 1회전으로 내린다.',
    [8, 2, 12]);

  const dayWheel = makeGear(HEB_TEETH.dayWheel, HEB_THICKNESS, mats.wheel, bore, WHEEL_TIP_ROUND);
  dayWheel.position.set(P.dayWheel.x, P.dayWheel.y, S.s2);
  group.add(dayWheel);
  add('hebDayWheel', dayWheel, '히브리 24시간 휠',
    '하루에 정확히 한 바퀴 도는 휠이다. 히브리력은 일몰에 날짜가 바뀌지만 실물 시계 관행대로 자정에 이송한다.',
    [10, -4, 14]);

  const dayFinger = new THREE.Mesh(
    fingerGeometry(1.0, F.day, 0.8, HEB_THICKNESS, bore), mats.leverSteel,
  );
  dayFinger.position.set(P.dayWheel.x, P.dayWheel.y, S.s3);
  group.add(dayFinger);
  add('hebDayFinger', dayFinger, '히브리 일 이송 핑거',
    '히브리 24시간 휠에 박힌 이송 핑거다. 자정 직전에 30치 히브리 날짜 스타를 밀어 한 칸(월말에는 두 칸) 넘긴다.',
    [11, -5, 16]);

  // ── 30치 날짜 스타 (hebrewWheel 표시 디스크와 동축) ───────────────────
  const dateStar = new THREE.Group();
  dateStar.add(new THREE.Mesh(
    starWheelGeometry(HEB_TEETH.dateStar, R.dateStarTip, R.dateStarRoot, HEB_THICKNESS, dateBore),
    mats.steelWheel,
  ));
  dateStar.position.set(P.dateStar.x, P.dateStar.y, S.s3);
  group.add(dateStar);
  add('hebDateStar', dateStar, '30치 히브리 날짜 스타',
    '히브리 캘린더 휠과 동축인 30날 스타다. 29일 달에는 월말에 두 칸을 한 번에 넘어가 30일 자리를 건너뛴다. 긴 아버가 앞 플레이트를 지나 표시 디스크까지 내려간다.',
    [20, 8, 30]);

  const dateArm = P.dateJumper.distanceTo(P.dateStar) - R.dateStarTip;
  const dateJumper = makeLever(P.dateJumper, S.s3, dateArm, mats.leverSteel, JUMPER_ANGLE.date);
  group.add(dateJumper);
  add('hebDateJumper', dateJumper, '히브리 날짜 점퍼',
    '히브리 날짜 스타를 톱니 골에 고정하는 점퍼다.', [22, 14, 26]);
  const dateSpring = springFor(P.dateJumper, S.s3, JUMPER_ANGLE.date, dateArm);
  add('hebDateJumperSpring', dateSpring, '히브리 날짜 점퍼 스프링',
    '히브리 날짜 점퍼를 톱니 골로 눌러 붙이는 판스프링이다.', [24, 16, 26]);

  // ── 13스텝 월 휠 ───────────────────────────────────────────────────────
  const monthFinger = new THREE.Mesh(
    fingerGeometry(1.0, F.month, 0.8, HEB_THICKNESS, dateBore), mats.leverSteel,
  );
  monthFinger.position.set(P.dateStar.x, P.dateStar.y, S.s1);
  group.add(monthFinger);
  add('hebMonthFinger', monthFinger, '히브리 월 이송 핑거',
    '히브리 날짜 스타 아버에 붙은 핑거다. 날짜가 1일로 넘어가는 밤에 월 휠을 민다.', [18, 6, 22]);

  const monthStar = new THREE.Mesh(
    starWheelGeometry(HEB_TEETH.monthStar, R.monthStarTip, R.monthStarRoot, HEB_THICKNESS, bore),
    mats.steelWheel,
  );
  monthStar.position.set(P.monthStar.x, P.monthStar.y, S.s1);
  group.add(monthStar);
  add('hebMonthStar', monthStar, '13스텝 히브리 월 휠',
    '티슈레이부터 엘룰까지 13칸을 가진 월 휠이다. 평년에는 아다르 1 칸을 두 칸 이송으로 건너뛰고, 윤년에는 한 칸씩 지나 아다르 1·2를 모두 표시한다.',
    [24, 12, 22]);

  const monthArm = P.monthJumper.distanceTo(P.monthStar) - R.monthStarTip;
  const monthJumper = makeLever(P.monthJumper, S.s1, monthArm, mats.leverSteel, JUMPER_ANGLE.month);
  group.add(monthJumper);
  add('hebMonthJumper', monthJumper, '히브리 월 점퍼',
    '히브리 월 휠을 톱니 골에 고정하는 점퍼다.', [20, 18, 20]);
  const monthSpring = springFor(P.monthJumper, S.s1, JUMPER_ANGLE.month, monthArm);
  add('hebMonthJumperSpring', monthSpring, '히브리 월 점퍼 스프링',
    '히브리 월 점퍼를 눌러 붙이는 판스프링이다.', [18, 20, 20]);

  // ── 235슬롯 메토닉 프로그램 휠 ─────────────────────────────────────────
  const programFinger = new THREE.Mesh(
    fingerGeometry(1.2, F.program, 1.0, HEB_THICKNESS, dateBore), mats.leverSteel,
  );
  programFinger.position.set(P.dateStar.x, P.dateStar.y, S.s4);
  group.add(programFinger);
  add('hebProgramFinger', programFinger, '프로그램 휠 이송 핑거',
    '히브리 날짜 스타 아버에 붙은 긴 핑거다. 삭망월이 바뀔 때마다 메토닉 프로그램 휠을 한 칸 민다.',
    [16, 4, 24]);

  const programWheel = new THREE.Mesh(programRingGeometry(HEB_THICKNESS), mats.wheel);
  programWheel.position.set(P.programWheel.x, P.programWheel.y, S.s4);
  group.add(programWheel);
  add('hebProgramWheel', programWheel, '235슬롯 메토닉 프로그램 휠',
    '19년 메토닉 주기의 삭망월 235개를 한 칸씩 새긴 대형 링이다. 안쪽 235날은 이송 핑거가 밀고, 바깥 테의 반지름 단차가 그 달의 길이(29일 칸이 0.15mm 깊다)를 담는다. 19년에 한 바퀴 돌며 창(5777~5795년)을 벗어나면 실물처럼 재조정이 필요하다.',
    [0, 0, 26]);

  const programArm = R.programTip - P.programJumper.distanceTo(P.programWheel);
  const programJumper = makeLever(P.programJumper, S.s4, programArm, mats.leverSteel, JUMPER_ANGLE.program);
  group.add(programJumper);
  add('hebProgramJumper', programJumper, '프로그램 휠 점퍼',
    '프로그램 휠 안쪽 톱니를 눌러 슬롯이 어중간하게 서지 않게 하는 점퍼다.', [-14, -6, 24]);
  const programSpring = springFor(P.programJumper, S.s4, JUMPER_ANGLE.program, programArm);
  add('hebProgramJumperSpring', programSpring, '프로그램 휠 점퍼 스프링',
    '프로그램 휠 점퍼를 눌러 붙이는 판스프링이다.', [-16, -8, 24]);

  const lengthLever = makeLever(
    P.lengthLever, S.s4, LENGTH_LEVER_GEOMETRY.armLength, mats.leverSteel, 0,
  );
  const lengthRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(
      LENGTH_LEVER_GEOMETRY.rollerRadius, LENGTH_LEVER_GEOMETRY.rollerRadius, HEB_THICKNESS, 12,
    ),
    mats.ruby,
  );
  lengthRoller.rotation.x = Math.PI / 2;
  lengthRoller.position.set(LENGTH_LEVER_GEOMETRY.armLength, 0, 0);
  lengthLever.add(lengthRoller);
  group.add(lengthLever);
  add('hebMonthLengthLever', lengthLever, '월 길이 전환 레버',
    '프로그램 휠 바깥 테의 단차를 루비 롤러로 읽어 그 달이 29일인지 30일인지 정하는 레버다. 29일 칸에서는 날짜 스타를 두 칸 밀어 30일 자리를 건너뛰게 한다.',
    [8, -24, 22]);

  // ── 19스텝 골든 넘버 휠 ────────────────────────────────────────────────
  const goldenFinger = new THREE.Mesh(
    fingerGeometry(1.0, F.golden, 0.8, HEB_THICKNESS, bore), mats.leverSteel,
  );
  goldenFinger.position.set(P.monthStar.x, P.monthStar.y, S.s2);
  group.add(goldenFinger);
  add('hebGoldenFinger', goldenFinger, '골든 넘버 이송 핑거',
    '히브리 월 휠 아버에 붙어 로쉬 하샤나(티슈레이 1일)마다 골든 넘버 휠을 한 칸 미는 핑거다.',
    [22, 14, 18]);

  const goldenStar = new THREE.Mesh(
    starWheelGeometry(HEB_TEETH.goldenStar, R.goldenStarTip, R.goldenStarRoot, HEB_THICKNESS, bore),
    mats.steelWheel,
  );
  goldenStar.position.set(P.goldenStar.x, P.goldenStar.y, S.s2);
  group.add(goldenStar);
  add('hebGoldenStar', goldenStar, '19스텝 골든 넘버 휠',
    '메토닉 19년 주기 안의 위치를 표시하는 19날 휠이다. 3·6·8·11·14·17·19번째 해가 13개월 윤년이라 이 휠 자체가 윤년 표시를 겸한다.',
    [28, 8, 18]);

  const goldenArm = P.goldenJumper.distanceTo(P.goldenStar) - R.goldenStarTip;
  const goldenJumper = makeLever(P.goldenJumper, S.s2, goldenArm, mats.leverSteel, JUMPER_ANGLE.golden);
  group.add(goldenJumper);
  add('hebGoldenJumper', goldenJumper, '골든 넘버 점퍼',
    '골든 넘버 휠을 톱니 골에 고정하는 점퍼다.', [32, 6, 18]);
  const goldenSpring = springFor(P.goldenJumper, S.s2, JUMPER_ANGLE.golden, goldenArm);
  add('hebGoldenJumperSpring', goldenSpring, '골든 넘버 점퍼 스프링',
    '골든 넘버 점퍼를 톱니 골로 눌러 붙이는 판스프링이다.', [34, 8, 18]);

  // ── 연도 이송 + 연도 카운터 ────────────────────────────────────────────
  const yearFinger = new THREE.Mesh(
    fingerGeometry(1.0, F.year, 0.8, HEB_THICKNESS, bore), mats.leverSteel,
  );
  yearFinger.position.set(P.goldenStar.x, P.goldenStar.y, S.s3);
  group.add(yearFinger);
  add('hebYearFinger', yearFinger, '히브리 연도 이송 핑거',
    '골든 넘버 휠 아버에 붙어 로쉬 하샤나마다 연도 카운터를 한 칸 올리는 핑거다.', [28, 4, 20]);

  const yearCounter = new THREE.Mesh(
    starWheelGeometry(
      HEB_TEETH.yearCounter, R.yearCounterTip, R.yearCounterRoot, HEB_THICKNESS, bore,
    ),
    mats.calendarDisc,
  );
  yearCounter.position.set(P.yearCounter.x, P.yearCounter.y, S.s3);
  group.add(yearCounter);
  add('hebYearCounter', yearCounter, '히브리 연도 카운터',
    '로쉬 하샤나마다 한 칸씩 올라가는 연도 카운터 휠이다. 다이얼의 5786년 같은 숫자 표시는 이 카운터의 누적 회전에서 나온다.',
    [30, -2, 20]);

  // ── 욤 키푸르 연간 캠 + 포인터 ─────────────────────────────────────────
  const yomKippurCam = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(yomKippurCamProfile, YOM_KIPPUR_FOLLOWER), HEB_THICKNESS, bore, 480), mats.polishedSteel,
  );
  yomKippurCam.position.set(P.goldenStar.x, P.goldenStar.y, S.s0);
  group.add(yomKippurCam);
  add('hebYomKippurCam', yomKippurCam, '욤 키푸르 연간 캠',
    '골든 넘버 휠과 동축인 19슬롯 캠이다. 그 해의 길이(353~385일)를 반지름에 새겨 히브리력 조정일(dechiyot) 편차를 흡수한다.',
    [26, 2, 16]);

  const yomKippurLever = makeLever(
    P.yomKippurFollower, S.s0, YOM_KIPPUR_FOLLOWER.armLength, mats.leverSteel, 0,
  );
  const ykRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(
      YOM_KIPPUR_FOLLOWER.rollerRadius, YOM_KIPPUR_FOLLOWER.rollerRadius, HEB_THICKNESS, 12,
    ),
    mats.ruby,
  );
  ykRoller.rotation.x = Math.PI / 2;
  ykRoller.position.set(YOM_KIPPUR_FOLLOWER.armLength, 0, 0);
  yomKippurLever.add(ykRoller);
  group.add(yomKippurLever);
  add('hebYomKippurLever', yomKippurLever, '욤 키푸르 캠 레버',
    '연간 캠의 연 길이를 읽어 욤 키푸르 포인터에 그 해의 기준값을 전달하는 레버다.', [24, -4, 16]);

  const yomKippurRack = new THREE.Group();
  yomKippurRack.add(new THREE.Mesh(rackSectorGeometry(4.0, 2.1, HEB_THICKNESS, bore), mats.leverSteel));
  yomKippurRack.position.set(P.yomKippurRack.x, P.yomKippurRack.y, S.s0);
  group.add(yomKippurRack);
  add('hebYomKippurRack', yomKippurRack, '욤 키푸르 카운트다운 포인터',
    '연간 캠(그 해의 길이)과 날짜 스타(그 달의 진행)를 합쳐 다음 욤 키푸르(티슈레이 10일)까지 남은 일수를 가리키는 역행 포인터다. 욤 키푸르 다음날 한 해치만큼 되날아간다.',
    [14, -18, 16]);

  // ── 윤년 캠 + 레버: 골든 넘버에서 12달·13달을 읽어 바늘을 돌린다 ─────────
  const leapCam = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(leapYearCamProfile, LEAP_FOLLOWER), HAND_WHEEL_THICKNESS, SLEEVE_RADIUS + 0.005, 570), mats.polishedSteel,
  );
  leapCam.position.set(P.goldenStar.x, P.goldenStar.y, LEAP_CAM_Z);
  group.add(leapCam);
  add('hebLeapCam', leapCam, '히브리 윤년 캠',
    '골든 넘버 휠의 축에서 3시 바늘로 올라가는 슬리브에 박힌 19칸 캠이다. 13달짜리 윤년 일곱 칸(3·6·8·11·14·17·19)이 낮게 깎여 있다.',
    [22, 4, 24]);
  const leapLever = new THREE.Group();
  leapLever.position.set(P.leapLever.x, P.leapLever.y, LEAP_CAM_Z);
  leapLever.rotation.z = LEAP_LEVER_ANGLES.common;
  const leapRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(LEAP_FOLLOWER.rollerRadius, LEAP_FOLLOWER.rollerRadius, HAND_WHEEL_THICKNESS, 12), mats.ruby,
  );
  leapRoller.rotation.x = Math.PI / 2;
  leapRoller.position.set(LEAP_FOLLOWER.armLength, 0, 0);
  leapLever.add(new THREE.Mesh(leapLeverGeometry(), mats.leverSteel), leapRoller);
  group.add(leapLever);
  add('hebLeapLever', leapLever, '히브리 윤년 레버',
    '루비 롤러로 윤년 캠의 높낮이를 읽는 레버다. 한 몸으로 붙은 부채꼴 이가 바늘 관을 6배로 돌려 12와 13을 가리키게 한다.',
    [24, 10, 26]);
  const leapSpring = new THREE.Mesh(bladeGeometry(LEAP_SPRING.length, BLADE_WIDTH, HAND_WHEEL_THICKNESS), mats.springSteel);
  leapSpring.position.set(LEAP_SPRING.x, LEAP_SPRING.y, LEAP_CAM_Z);
  leapSpring.rotation.z = LEAP_SPRING.angle;
  group.add(leapSpring);
  add('hebLeapLeverSpring', leapSpring, '히브리 윤년 레버 리턴 스프링',
    '윤년 레버의 롤러를 캠에 붙여 두는 가는 판스프링이다. 윤년 칸이 오면 레버를 낮은 자리로 밀어 내린다.',
    [20, 14, 26]);

  const hardware: HardwareSpec[] = [
    // 24시간·월·골든 넘버·연도 축과 욤 키푸르 포인터 축은 앞 플레이트 바깥 면에 박힌 스터드이고, 끝의 와셔가 빠지지 않게 막는다.
    // 골든 넘버·욤 키푸르 스터드는 다이얼 밑까지 뻗어 바늘로 가는 첫 휠(핸드 웍스)도 함께 싣는다.
    ...studAxles(
      { hebDayWheel: P.dayWheel, hebYearCounter: P.yearCounter }, FRONT_PLATE_OUTER_Z, HEB_DIAL_PIVOT_Z, DIAL_STUD_RADIUS, false,
    ),
    ...stopWashers({ hebDayWheel: P.dayWheel, hebYearCounter: P.yearCounter }, S.s3 + HEB_THICKNESS / 2 + 0.01),
    ...studAxles({ hebMonthStar: P.monthStar }, FRONT_PLATE_OUTER_Z, HEB_MONTH_ARBOR_TOP_Z, DIAL_STUD_RADIUS, false),
    ...stopWashers({ hebMonthStar: P.monthStar }, S.s2 + HEB_THICKNESS / 2 + 0.01),
    ...studAxles(
      { hebGoldenStar: P.goldenStar, hebYomKippurRack: P.yomKippurRack }, FRONT_PLATE_OUTER_Z, HAND_STUD_TOP_Z, DIAL_STUD_RADIUS, false,
    ),
    {
      kind: 'washer', owner: 'hebYomKippurRack', x: P.yomKippurRack.x, y: P.yomKippurRack.y, z: FRONT_PLATE_OUTER_Z + 0.005,
      rInner: DIAL_STUD_RADIUS, rOuter: DIAL_STUD_RADIUS + 0.18, thickness: S.s0 - HEB_THICKNESS / 2 - 0.02 - FRONT_PLATE_OUTER_Z,
    },
    // 윤년 레버의 스터드와, 부채꼴 위를 막는 와셔, 리턴 스프링의 핀.
    ...studAxles({ hebLeapLever: P.leapLever }, FRONT_PLATE_OUTER_Z, LEAP_SECTOR_Z + HAND_WHEEL_THICKNESS / 2 + 0.11, DIAL_STUD_RADIUS, false),
    ...stopWashers({ hebLeapLever: P.leapLever }, LEAP_SECTOR_Z + HAND_WHEEL_THICKNESS / 2 + 0.01),
    ...springPins(parts, ['hebLeapLeverSpring'], HAND_WHEEL_THICKNESS / 2, FRONT_PLATE_OUTER_Z),
    // 전달·날짜 축은 배럴 브릿지에서 플레이트를 지나 올라온 아버(calendarTransferWheel·hebrewWheel)와 하나로 합쳐지고,
    // 다이얼 밑 끝에 바늘로 가는 휠(전달 축은 시침·세계시, 날짜 축은 히브리 캘린더 휠)을 싣는다.
    ...([['hebTransferPinion', P.transferPinion, 17.26], ['hebDateStar', P.dateStar, 17.46]] as const).map(([owner, p, zTop]): HardwareSpec => ({
      kind: 'arbor', owner, x: p.x, y: p.y, zTop, zBottom: FRONT_PLATE_OUTER_Z, r: 1.0, top: 'plain',
    })),
    // 프로그램 링: 플레이트에 세운 스터드 셋에 안내 롤러와, 링을 위아래에서 붙드는 플랜지를 끼운다.
    ...PROGRAM_GUIDE_DEG.flatMap((deg): HardwareSpec[] => {
      const G = PROGRAM_GUIDE;
      const { x, y } = step(P.programWheel, deg, R.programTip - G.roller - G.gap);
      const ringBottom = S.s4 - HEB_THICKNESS / 2;
      const at = { owner: 'hebProgramWheel', x, y, rInner: G.stud + 0.02 };
      return [
        { kind: 'stud', owner: 'hebProgramWheel', x, y, z: FRONT_PLATE_OUTER_Z, r: G.stud, height: ringBottom + HEB_THICKNESS + 0.12 - FRONT_PLATE_OUTER_Z },
        { kind: 'washer', ...at, z: ringBottom - 0.1, rOuter: G.flange, thickness: 0.085 },
        { kind: 'washer', ...at, z: ringBottom, rOuter: G.roller, thickness: HEB_THICKNESS },
        { kind: 'washer', ...at, z: ringBottom + HEB_THICKNESS + 0.015, rOuter: G.flange, thickness: 0.085 },
      ];
    }),
    // 점퍼 3세트(날짜·월·골든넘버) + 욤키푸르 레버: 앞 플레이트에 세운 피벗 기둥에 나사로 건다.
    ...studScrews(
      parts, ['hebDateJumper', 'hebMonthJumper', 'hebGoldenJumper', 'hebYomKippurLever'],
      HEB_THICKNESS / 2, FRONT_PLATE_OUTER_Z,
    ),
    ...springPins(
      parts, ['hebDateJumperSpring', 'hebMonthJumperSpring', 'hebGoldenJumperSpring', 'hebProgramJumperSpring'],
      HEB_THICKNESS / 2, FRONT_PLATE_OUTER_Z,
    ),
    // s4의 프로그램 점퍼·월 길이 레버는 나사 머리(0.24)가 핸드 웍스 휠 층에 닿아, 앞 플레이트 바깥 면에 세운 스터드에 걸고 와셔로 막는다.
    ...(['hebProgramJumper', 'hebMonthLengthLever'] as const).flatMap((owner): HardwareSpec[] => {
      const p = owner === 'hebProgramJumper' ? P.programJumper : P.lengthLever;
      const top = S.s4 + HEB_THICKNESS / 2 + 0.01;
      const r = SCREW_SIZES.pivot.shankRadius;
      return [
        { kind: 'stud', owner, x: p.x, y: p.y, z: FRONT_PLATE_OUTER_Z, r, height: top + 0.1 - FRONT_PLATE_OUTER_Z },
        ...stopWashers({ [owner]: p }, top, r),
      ];
    }),
  ];

  return {
    group, parts,
    transferPinion, dayWheel, dayFinger,
    dateStar, dateJumper,
    monthFinger, monthStar, monthJumper,
    programFinger, programWheel, programJumper, lengthLever,
    goldenFinger, goldenStar, goldenJumper,
    yearFinger, yearCounter,
    leapCam, leapLever, leapSpring,
    yomKippurCam, yomKippurLever, yomKippurRack,
    jumperSprings: { date: dateSpring, month: monthSpring, golden: goldenSpring, program: programSpring },
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 7. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 기존 히브리 표시 디스크. 날짜 스타와 동축으로 묶는다. */
export interface HebrewDiscs {
  hebrewWheel: THREE.Object3D;
}

/** 24시간 휠 위상. 자정(하루 진행도 0)에 일 이송 핑거가 날짜 스타를 향한다. */
const DAY_WHEEL_PHASE = angleBetween(P_DAY, P_DATE);
/** 히브리력의 하루 휠. */
const HEB_DAY_CLOCK: DayWheelClock = { id: HEB_IDS.dayWheel, zero: DAY_WHEEL_PHASE };
/** 캘린더 전달 아버에 전달 피니언을 끼우는 각(rad). 자정에 일 이송 핑거가 날짜 스타를 향하게 한다. */
const TRANSFER_PINION_MOUNT = drivingAngle(
  DAY_WHEEL_PHASE, HEB_TEETH.transferPinion, HEB_TEETH.dayWheel, angleBetween(P_TRANSFER, P_DAY),
) - CAL_TRANSFER_ZERO;

/** 연도 카운터 한 칸의 각도(rad). 10치 휠이라 36°다. */
export const YEAR_STEP_ANGLE = TWO_PI / HEB_TEETH.yearCounter;
/** 욤 키푸르 포인터 눈금 폭(rad). 부채꼴 120°를 최대 연 길이만큼 나눈다. */
export const YOM_KIPPUR_STEP_ANGLE = ((120 * Math.PI) / 180) / YOM_KIPPUR_STEPS;

/**
 * 히브리력 기구를 그래프에 배선한다.
 * 시간 기준은 퍼페추얼 캘린더와 같은 "캘린더 구동 밀리초"(오너 도시 벽시계)라
 * 같은 그래프에 얹을 수 있고, 자정 경계도 하나로 맞는다.
 */
export function registerHebrewCalendar(
  graph: MechanismGraph, handle: HebrewCalendarHandle, discs: HebrewDiscs,
): void {
  const ids = HEB_IDS;

  // 전달 피니언은 캘린더 전달 휠과 한 아버라 아워 휠이 돌린 만큼 돌고, 하루 휠을 하루에 한 바퀴 돌린다.
  graph.add(new GearNode({
    id: ids.transferPinion,
    driverId: CAL_IDS.transfer,
    driverTeeth: HEB_TEETH.transferPinion,
    teeth: HEB_TEETH.transferPinion,
    coaxial: true,
    keying: TRANSFER_PINION_MOUNT,
    object: handle.transferPinion,
  }));
  graph.add(new GearNode({
    id: ids.dayWheel,
    driverId: ids.transferPinion,
    driverTeeth: HEB_TEETH.transferPinion,
    teeth: HEB_TEETH.dayWheel,
    theta: angleBetween(P_TRANSFER, P_DAY),
    object: handle.dayWheel,
  }));
  graph.add(new GearNode({
    id: ids.dayFinger,
    driverId: ids.dayWheel,
    driverTeeth: HEB_TEETH.dayWheel,
    teeth: HEB_TEETH.dayWheel,
    coaxial: true,
    object: handle.dayFinger,
  }));

  // ── 날짜 스타: 월 길이 전환 레버가 정한 만큼 월말에 넘어간다 ──────────────
  graph.add(new CalendarStarNode({
    id: ids.dateStar,
    driverId: ids.dayFinger,
    clock: HEB_DAY_CLOCK,
    teeth: HEB_TEETH.dateStar,
    step: (d) => fromDay(d).day - 1,
    object: handle.dateStar,
  }));
  graph.add(new GearNode({
    id: ids.dateDisc,
    driverId: ids.dateStar,
    driverTeeth: HEB_TEETH.dateStar,
    teeth: HEB_TEETH.dateStar,
    coaxial: true,
    object: discs.hebrewWheel,
  }));
  graph.add(new JumperLeverNode({
    id: ids.dateJumper,
    starId: ids.dateStar,
    teeth: HEB_TEETH.dateStar,
    lift: 0.22,
    base: JUMPER_ANGLE.date,
    direction: -1,
    object: handle.dateJumper,
  }));

  // ── 월 휠 ───────────────────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.monthFinger,
    driverId: ids.dateStar,
    driverTeeth: HEB_TEETH.dateStar,
    teeth: HEB_TEETH.dateStar,
    coaxial: true,
    object: handle.monthFinger,
  }));
  graph.add(new CalendarStarNode({
    id: ids.monthStar,
    driverId: ids.monthFinger,
    clock: HEB_DAY_CLOCK,
    teeth: HEB_TEETH.monthStar,
    step: (d) => fromDay(d).monthStep,
    object: handle.monthStar,
  }));
  graph.add(new JumperLeverNode({
    id: ids.monthJumper,
    starId: ids.monthStar,
    teeth: HEB_TEETH.monthStar,
    lift: 0.24,
    base: JUMPER_ANGLE.month,
    object: handle.monthJumper,
  }));

  // ── 프로그램 휠 + 월 길이 전환 레버 ─────────────────────────────────────
  graph.add(new GearNode({
    id: ids.programFinger,
    driverId: ids.dateStar,
    driverTeeth: HEB_TEETH.dateStar,
    teeth: HEB_TEETH.dateStar,
    coaxial: true,
    object: handle.programFinger,
  }));
  graph.add(new CalendarStarNode({
    id: ids.programWheel,
    driverId: ids.programFinger,
    clock: HEB_DAY_CLOCK,
    teeth: HEB_TEETH.programWheel,
    step: (d) => fromDay(d).slot,
    object: handle.programWheel,
  }));
  graph.add(new JumperLeverNode({
    id: ids.programJumper,
    starId: ids.programWheel,
    teeth: HEB_TEETH.programWheel,
    lift: 0.05,
    base: JUMPER_ANGLE.program,
    object: handle.programJumper,
  }));
  graph.add(new MonthLengthLeverNode({
    id: ids.lengthLever,
    programId: ids.programWheel,
    object: handle.lengthLever,
  }));

  // ── 골든 넘버 휠 ────────────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.goldenFinger,
    driverId: ids.monthStar,
    driverTeeth: HEB_TEETH.monthStar,
    teeth: HEB_TEETH.monthStar,
    coaxial: true,
    object: handle.goldenFinger,
  }));
  graph.add(new CalendarStarNode({
    id: ids.goldenStar,
    driverId: ids.goldenFinger,
    clock: HEB_DAY_CLOCK,
    teeth: HEB_TEETH.goldenStar,
    step: (d) => fromDay(d).goldenNumber - 1,
    object: handle.goldenStar,
  }));
  graph.add(new JumperLeverNode({
    id: ids.goldenJumper,
    starId: ids.goldenStar,
    teeth: HEB_TEETH.goldenStar,
    lift: 0.2,
    base: JUMPER_ANGLE.golden,
    object: handle.goldenJumper,
  }));

  // ── 연도 카운터 ─────────────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.yearFinger,
    driverId: ids.goldenStar,
    driverTeeth: HEB_TEETH.goldenStar,
    teeth: HEB_TEETH.goldenStar,
    coaxial: true,
    object: handle.yearFinger,
  }));
  graph.add(new HebrewIndexNode({
    id: ids.yearCounter,
    driverId: ids.yearFinger,
    value: (s) => s.yearsSinceStart,
    stepAngle: YEAR_STEP_ANGLE,
    object: handle.yearCounter,
  }));

  // ── 욤 키푸르 연간 캠 + 포인터 ──────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.yomKippurCam,
    driverId: ids.goldenStar,
    driverTeeth: HEB_TEETH.goldenStar,
    teeth: HEB_TEETH.goldenStar,
    coaxial: true,
    object: handle.yomKippurCam,
  }));
  graph.add(new CamFollowerNode({
    id: ids.yomKippurLever,
    driverId: ids.yomKippurCam,
    profile: yomKippurCamProfile,
    geometry: YOM_KIPPUR_FOLLOWER,
    object: handle.yomKippurLever,
  }));
  graph.add(new HebrewIndexNode({
    id: ids.yomKippurRack,
    driverId: ids.yomKippurLever,
    value: (s) => s.daysToYomKippur,
    stepAngle: YOM_KIPPUR_STEP_ANGLE,
    object: handle.yomKippurRack,
  }));
  // ── 윤년 캠·레버: 바늘은 핸드 웍스가 레버에서 이어 간다 ──────────────────
  graph.add(new GearNode({
    id: ids.leapCam, driverId: ids.goldenStar, driverTeeth: HEB_TEETH.goldenStar, teeth: HEB_TEETH.goldenStar, coaxial: true, object: handle.leapCam,
  }));
  graph.add(new CamFollowerNode({
    id: ids.leapLever, driverId: ids.leapCam, profile: leapYearCamProfile, geometry: LEAP_FOLLOWER, object: handle.leapLever,
  }));
  graph.add(new LeverSpringNode({
    id: 'hebLeapLeverSpring', leverId: ids.leapLever, leverRest: (LEAP_LEVER_ANGLES.common + LEAP_LEVER_ANGLES.leap) / 2,
    object: handle.leapSpring, gain: LEAP_SPRING.gain,
  }));
  registerHebrewSprings(graph, handle);
}

/** 점퍼 판스프링 노드 4개를 붙인다. */
function registerHebrewSprings(graph: MechanismGraph, handle: HebrewCalendarHandle): void {
  for (const [id, leverId, key] of [
    ['hebDateJumperSpring', HEB_IDS.dateJumper, 'date'],
    ['hebMonthJumperSpring', HEB_IDS.monthJumper, 'month'],
    ['hebGoldenJumperSpring', HEB_IDS.goldenJumper, 'golden'],
    ['hebProgramJumperSpring', HEB_IDS.programJumper, 'program'],
  ] as const) {
    const object = handle.jumperSprings[key];
    graph.add(new LeverSpringNode({ id, leverId, leverRest: JUMPER_ANGLE[key], object, gain: object.userData.leverGain }));
  }
}

/** 히브리력만 시험대에 올린 그래프(쇼케이스·테스트용). 전달 아버를 캘린더 구동 밀리초로 직접 돌린다. */
export function buildHebrewCalendarGraph(
  handle: HebrewCalendarHandle, discs: HebrewDiscs,
): MechanismGraph {
  const graph = new MechanismGraph().add(new SourceNode({
    id: CAL_IDS.transfer,
    turnsPerHour: rational(HEB_TEETH.dayWheel, HEB_TEETH.transferPinion * 24),
    phase: CAL_TRANSFER_ZERO,
  }));
  registerHebrewCalendar(graph, handle, discs);
  return graph;
}

// ────────────────────────────────────────────────────────────────────────────
// 8. 다이얼이 읽는 기구 출력
// ────────────────────────────────────────────────────────────────────────────

/** 기구 각도에서만 유도한 히브리력 표시값. */
export interface HebrewReadout {
  /** 1~30. 날짜 스타 각도. */
  day: number;
  /** 0~12. 월 휠 각도. */
  monthStep: number;
  monthName: string;
  monthNameKo: string;
  /** 연도 카운터 누적 회전. */
  year: number;
  /** 1~19. 골든 넘버 휠 각도. */
  goldenNumber: number;
  /** 골든 넘버 휠이 윤년 칸에 있는지. */
  isLeapYear: boolean;
  monthsInYear: 12 | 13;
  /** 29/30. 월 길이 전환 레버 각도. */
  monthLength: 29 | 30;
  /** 다음 욤 키푸르까지 남은 일수. 욤 키푸르 포인터 각도. */
  daysToYomKippur: number;
  /** 프로그램 휠 슬롯(0~234). */
  programSlot: number;
  /**
   * 19년 프로그램 휠 창을 벗어났는지. 기구는 이를 알 수 없으므로(모듈로로 계속 읽는다)
   * 구동 시각의 일련번호에서 판정해 넘긴다 — P4의 연도 창과 같은 예외다.
   */
  outOfWindow: boolean;
}

const LEAP_GOLDEN_SET = new Set(LEAP_GOLDEN_NUMBERS);

/**
 * 그래프 출력(스타·레버 각도)에서 다이얼 표시값을 되읽는다.
 * hebrewInfo를 거치지 않는다 — 전부 프로그램 휠이 만든 각도에서 나온다.
 */
export function readHebrew(out: ReadonlyMap<string, number>, driveDayIndex: number): HebrewReadout {
  const angle = (id: string): number => {
    const v = out.get(id);
    if (v === undefined) throw new Error(`hebrewCalendar: 그래프 출력에 '${id}'가 없다`);
    return v;
  };
  const dayStep = readStarStep(angle(HEB_IDS.dateStar), HEB_TEETH.dateStar);
  const monthStep = readStarStep(angle(HEB_IDS.monthStar), HEB_TEETH.monthStar);
  const goldenStep = readStarStep(angle(HEB_IDS.goldenStar), HEB_TEETH.goldenStar);
  const programSlot = readStarStep(angle(HEB_IDS.programWheel), HEB_TEETH.programWheel);
  const goldenNumber = goldenStep + 1;
  const isLeapYear = LEAP_GOLDEN_SET.has(goldenNumber);
  const monthName = monthNameAt(monthStep, isLeapYear);
  return {
    day: dayStep + 1,
    monthStep,
    monthName,
    monthNameKo: MONTH_NAME_KO[monthName] ?? monthName,
    year: HEBREW_WINDOW_START_YEAR + readIndex(angle(HEB_IDS.yearCounter), YEAR_STEP_ANGLE),
    goldenNumber,
    isLeapYear,
    monthsInYear: isLeapYear ? 13 : 12,
    monthLength: readMonthLength(angle(HEB_IDS.lengthLever)),
    daysToYomKippur: readIndex(angle(HEB_IDS.yomKippurRack), YOM_KIPPUR_STEP_ANGLE),
    programSlot,
    outOfWindow: driveDayIndex < HEBREW_WINDOW_START_DAY || driveDayIndex > HEBREW_WINDOW_END_DAY,
  };
}

/** 초기값(그래프가 아직 한 번도 평가되지 않았을 때). */
export function initialHebrewReadout(): HebrewReadout {
  return {
    day: 1,
    monthStep: 0,
    monthName: 'Tishri',
    monthNameKo: '티슈레이',
    year: HEBREW_WINDOW_START_YEAR,
    goldenNumber: 1,
    isLeapYear: false,
    monthsInYear: 12,
    monthLength: 30,
    daysToYomKippur: 9,
    programSlot: 0,
    outOfWindow: false,
  };
}
