// 19년 메토닉 주기를 235슬롯 프로그램 휠로 구운 히브리력 기구 모듈(그룹 C).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  MechanismGraph, SourceNode, GearNode, CamFollowerNode, rational,
  requireInput, followerAngle,
  type CamProfile, type EvalContext, type FollowerGeometry,
  type MechanismNode, type OutputChannel,
} from '../graph';
import {
  CalendarStarNode, JumperLeverNode, calendarPhaseAt, readStarStep,
  CAL_POS, type DayState,
} from './perpetualCalendar';
import { hebrewInfo, nextYomKippur } from '../../core/hebrew';
import type { PartEntry } from '../assembly';
import { arborJewels, pivotScrews, type HardwareSpec } from './hardware';

const TWO_PI = Math.PI * 2;
const MS_PER_DAY = 86400000;

function wrap2pi(a: number): number {
  return ((a % TWO_PI) + TWO_PI) % TWO_PI;
}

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
 * 히브리력 층 z 슬라이스(mm). 앞 플레이트 상단 14.8과 앞 다이얼 하단 16.65 사이에서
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

/** 표시 휠(hebrewWheel) z. assembly.ts가 고정한 값이다. */
const HEBREW_DISC_Z = 11;

function v2(x: number, y: number): THREE.Vector2 {
  return new THREE.Vector2(x, y);
}

function step(from: THREE.Vector2, deg: number, distance: number): THREE.Vector2 {
  const a = (deg * Math.PI) / 180;
  return v2(from.x + distance * Math.cos(a), from.y + distance * Math.sin(a));
}

/** 히브리력 층 공통 모듈(mm). 전달 피니언·24시간 휠은 P4 캘린더 전달단과 같은 0.5다. */
export const HEB_MODULE = 0.5;

/** 잇수·슬롯 수. */
export const HEB_TEETH = {
  /** 캘린더 전달 아버 위에 얹은 히브리 전달 피니언. */
  transferPinion: 5,
  /** 하루 1회전 휠. 5/16이라 전달 아버(3.2회전/일)에서 정확히 1회전/일이 된다. */
  dayWheel: 16,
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

/** 프로그램 휠 바깥 테 = 월 길이 트랙 반지름(mm). 29일 칸이 더 깊다(P4 스네일과 같은 규약). */
export const PROGRAM_TRACK_RADIUS: Readonly<Record<number, number>> = { 29: 24.2, 30: 24.6 };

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

/** 욤 키푸르 연간 캠 반지름(mm). 연 길이 353~385를 반지름에 직접 새긴다. */
export function yomKippurCamRadiusAt(goldenStep: number): number {
  const g = ((goldenStep % HEBREW_CYCLE_YEARS) + HEBREW_CYCLE_YEARS) % HEBREW_CYCLE_YEARS;
  return 2.2 + 0.08 * (WINDOW.yearDays[g] - 353);
}

// ── 중심 좌표 ────────────────────────────────────────────────────────────
/** 히브리 날짜 스타 — 기존 hebrewWheel 표시 디스크와 동축(assembly.ts 고정 좌표). */
const P_DATE = v2(15, 6);
/** 캘린더 전달 아버(P4). 여기에 히브리 전달 피니언을 얹는다. */
const P_TRANSFER = v2(CAL_POS.transfer.x, CAL_POS.transfer.y);
/** 히브리 24시간 휠. 전달 피니언과 (5+16)×0.5/2 = 5.25mm 떨어져 물린다. */
const P_DAY = step(P_TRANSFER, -90, ((HEB_TEETH.transferPinion + HEB_TEETH.dayWheel) * HEB_MODULE) / 2);
/** 히브리 월 휠. 날짜 스타에서 5.5mm(핑거 2.5 + 이끝 3.0). */
const P_MONTH = step(P_DATE, 40, 5.5);
/** 골든 넘버 휠. 월 휠에서 7.0mm(핑거 3.8 + 이끝 3.2). */
const P_GOLDEN = step(P_MONTH, -45, 7.0);
/** 연도 카운터 휠. 골든 넘버 휠에서 5.5mm(핑거 3.5 + 이끝 2.0). */
const P_YEAR = step(P_GOLDEN, -80, 5.5);

/** 프로그램 휠 이송 핑거 도달 반지름(mm). 링 중심 좌표를 이 값에서 유도한다. */
const PROGRAM_FINGER_REACH = 4.8;
/**
 * 프로그램 휠(대형 링) 중심. 날짜 스타에서 −120° 방향으로 (안쪽 이끝 21.0 − 핑거 4.8) = 16.2mm.
 * 무브먼트와 동심으로 두면 링 테(반지름 21~24.6)가 문페이즈 창(0,25 반지름 7 = 원점에서 18~32)을
 * 가로질러 달 돔을 가린다. 중심을 아래로 내리면 창까지 26.7mm가 되어 링 바깥 테보다 멀어진다.
 */
const P_PROGRAM = step(P_DATE, -120, HEB_RADIUS.programTip - PROGRAM_FINGER_REACH);

/** 부품 중심 좌표(mm). */
export const HEB_POS = {
  transferPinion: P_TRANSFER,
  dayWheel: P_DAY,
  dateStar: P_DATE,
  dateJumper: step(P_DATE, 60, 7.0),
  monthStar: P_MONTH,
  monthJumper: step(P_MONTH, 130, 5.6),
  goldenStar: P_GOLDEN,
  goldenJumper: step(P_GOLDEN, -20, 5.8),
  yearCounter: P_YEAR,
  programWheel: P_PROGRAM,
  /** 프로그램 휠 점퍼 피벗. 링 안쪽 반지름 17.0(팔 4.0으로 안쪽 이끝 21.0에 닿는다). */
  programJumper: step(P_PROGRAM, 200, 17.0),
  /** 월 길이 전환 레버 피벗. 링 바깥 반지름 28.5. 방향 145°는 원점 쪽이라 반지름 36을 넘지 않는다. */
  lengthLever: step(P_PROGRAM, 145, 28.5),
  yomKippurFollower: step(P_GOLDEN, 250, 7.0),
  yomKippurRack: v2(17, -12),
} as const;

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
  rollerRadius: 0.4,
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

/** 프로그램 휠 트랙 프로파일의 위상. 휠 각도 0(슬롯 0)에서 레버가 슬롯 0을 읽게 맞춘다. */
const PROGRAM_TRACK_PHASE = LENGTH_LEVER_GEOMETRY.pivotAngle - Math.PI / HEBREW_CYCLE_MONTHS;
/** 욤 키푸르 캠 프로파일의 위상. */
const YOM_KIPPUR_CAM_PHASE = YOM_KIPPUR_FOLLOWER.pivotAngle - Math.PI / HEBREW_CYCLE_YEARS;

/** 프로그램 휠 바깥 트랙의 극좌표 프로파일. 지오메트리와 레버가 같은 함수를 쓴다. */
export const programTrackProfile: CamProfile = (phi) => {
  const slot = Math.min(
    Math.floor(wrap2pi(phi - PROGRAM_TRACK_PHASE) / (TWO_PI / HEBREW_CYCLE_MONTHS)),
    HEBREW_CYCLE_MONTHS - 1,
  );
  return programTrackRadiusAt(slot);
};

/** 욤 키푸르 연간 캠(19슬롯)의 극좌표 프로파일. */
export const yomKippurCamProfile: CamProfile = (phi) => {
  const s = Math.min(
    Math.floor(wrap2pi(phi - YOM_KIPPUR_CAM_PHASE) / (TWO_PI / HEBREW_CYCLE_YEARS)),
    HEBREW_CYCLE_YEARS - 1,
  );
  return yomKippurCamRadiusAt(s);
};

/** 월 길이 전환 레버의 두 자세(rad). 트랙 반지름을 코사인 법칙으로 그대로 푼다. */
export function lengthLeverAngleFor(monthLength: number): number {
  const r = PROGRAM_TRACK_RADIUS[monthLength];
  if (r === undefined) throw new Error(`hebrewCalendar: 월 길이 ${monthLength}는 트랙에 없다`);
  return followerAngle(() => r, LENGTH_LEVER_GEOMETRY, 0);
}

const LENGTH_LEVER_ANGLE_29 = lengthLeverAngleFor(29);
const LENGTH_LEVER_ANGLE_30 = lengthLeverAngleFor(30);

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
 * 슬롯 인덱스를 정확히 계산하고 두 자세를 smoothstep으로 잇는다.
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
    const slot = Math.floor(progress + 1e-9);
    const frac = progress - slot;
    const a = lengthLeverAngleFor(programTrackRadiusAt(slot) === PROGRAM_TRACK_RADIUS[29] ? 29 : 30);
    const b = lengthLeverAngleFor(
      programTrackRadiusAt(slot + 1) === PROGRAM_TRACK_RADIUS[29] ? 29 : 30,
    );
    return a + (b - a) * smoothStep(frac);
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
    this.inputs = [o.driverId];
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
    return this.direction * this.progressAt(ctx.epochMs) * this.stepAngle;
  }
}

/** 눈금 지시부 각도에서 정수 값을 되읽는다. */
export function readIndex(angle: number, stepAngle: number): number {
  return Math.round(-angle / stepAngle);
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

function boreHole(shape: THREE.Shape, radius: number): void {
  if (radius <= 0) return;
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius, 0, TWO_PI, true);
  shape.holes.push(hole);
}

function starWheelGeometry(
  teeth: number, tipRadius: number, rootRadius: number, thickness: number, bore: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pitch = TWO_PI / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const aRoot = i * pitch;
    const aTip = (i + 0.5) * pitch;
    if (i === 0) shape.moveTo(rootRadius * Math.cos(aRoot), rootRadius * Math.sin(aRoot));
    else shape.lineTo(rootRadius * Math.cos(aRoot), rootRadius * Math.sin(aRoot));
    shape.lineTo(tipRadius * Math.cos(aTip), tipRadius * Math.sin(aTip));
  }
  shape.closePath();
  boreHole(shape, bore);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/**
 * 235슬롯 프로그램 휠 링.
 * 바깥 테는 슬롯마다 반지름이 다른 월 길이 트랙(29일 칸이 0.4mm 깊다),
 * 안쪽 테는 이송 핑거가 미는 235개 톱니다. 트랙 위상은 프로파일 함수와 같게 맞춘다.
 */
function programRingGeometry(thickness: number): THREE.BufferGeometry {
  const n = HEBREW_CYCLE_MONTHS;
  const pitch = TWO_PI / n;
  const shape = new THREE.Shape();
  for (let i = 0; i < n; i += 1) {
    const r = programTrackRadiusAt(i);
    const a0 = PROGRAM_TRACK_PHASE + i * pitch;
    const a1 = PROGRAM_TRACK_PHASE + (i + 1) * pitch;
    if (i === 0) shape.moveTo(r * Math.cos(a0), r * Math.sin(a0));
    else shape.lineTo(r * Math.cos(a0), r * Math.sin(a0));
    shape.lineTo(r * Math.cos(a1), r * Math.sin(a1));
  }
  shape.closePath();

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

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/** 극좌표 프로파일 그대로 잘라낸 캠 원판. */
function camGeometry(
  profile: CamProfile, thickness: number, bore: number, samples = 240,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < samples; i += 1) {
    const phi = (i / samples) * TWO_PI;
    const r = profile(phi);
    const x = r * Math.cos(phi);
    const y = r * Math.sin(phi);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  boreHole(shape, bore);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

function fingerGeometry(
  hubRadius: number, reach: number, width: number, thickness: number, bore: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const half = width / 2;
  const cut = Math.asin(Math.min(1, half / hubRadius));
  shape.absarc(0, 0, hubRadius, cut, TWO_PI - cut, false);
  shape.lineTo(reach - half, -half);
  shape.absarc(reach - half, 0, half, -Math.PI / 2, Math.PI / 2, false);
  shape.closePath();
  boreHole(shape, bore);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

function leverGeometry(armLength: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const w = 0.38;
  s.moveTo(-w, -w);
  s.lineTo(-w * 0.8, armLength - 0.5);
  s.lineTo(0, armLength);
  s.lineTo(w * 0.8, armLength - 0.5);
  s.lineTo(w, -w);
  s.absarc(0, -w, w, 0, Math.PI, true);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

function bladeGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -width / 2);
  s.quadraticCurveTo(length * 0.5, -width * 1.6, length, -width * 0.3);
  s.lineTo(length, width * 0.3);
  s.quadraticCurveTo(length * 0.5, -width * 0.6, 0, width / 2);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/** 욤 키푸르 카운트다운 포인터. 허브 + 부채꼴 눈금 테 + 지침. */
function rackSectorGeometry(
  radius: number, spanRad: number, thickness: number,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const half = spanRad / 2;
  s.moveTo(0.5, -0.35);
  s.absarc(0, 0, radius, -half, half, false);
  s.lineTo(radius * 0.82 * Math.cos(half), radius * 0.82 * Math.sin(half));
  s.absarc(0, 0, radius * 0.82, half, -half, true);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

function makeGear(teeth: number, thickness: number, mat: THREE.Material, bore = 0): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module: HEB_MODULE, teeth, thickness, boreRadius: bore, spokes: 0,
  }), mat);
}

/** 피벗 그룹 + 자식 레버. 회전은 그룹의 rotation.z로 준다. */
function makeLever(
  pos: THREE.Vector2, z: number, armLength: number, mat: THREE.Material, restAngle: number,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(pos.x, pos.y, z);
  const lever = new THREE.Mesh(leverGeometry(armLength, HEB_THICKNESS), mat);
  lever.rotation.z = -Math.PI / 2;
  pivot.add(lever);
  pivot.rotation.z = restAngle;
  return pivot;
}

function makeArbor(radius: number, from: number, to: number, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, Math.abs(to - from), 10), mat,
  );
  mesh.rotation.x = Math.PI / 2;
  mesh.position.z = (from + to) / 2;
  return mesh;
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
} as const;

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
  yomKippurCam: THREE.Mesh;
  yomKippurLever: THREE.Group;
  yomKippurRack: THREE.Group;
  /** 회전 아버(전달 피니언·24시간 휠·날짜/월/골든넘버 스타·연도 카운터·프로그램 휠)와 상하 보석, 점퍼 4세트·월 길이 레버·욤키푸르 레버 피벗 고정 나사. */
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

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'C' });
  };

  // ── 전달 피니언 + 24시간 휠 ─────────────────────────────────────────────
  const transferPinion = new THREE.Group();
  transferPinion.add(
    makeGear(HEB_TEETH.transferPinion, HEB_THICKNESS, mats.pinion),
    // 캘린더 전달 아버(윗면 15.35)를 이 층까지 연장한 부분.
    makeArbor(0.35, 15.35 - S.s2, 0, mats.pinion),
  );
  transferPinion.position.set(P.transferPinion.x, P.transferPinion.y, S.s2);
  group.add(transferPinion);
  add('hebTransferPinion', transferPinion, '히브리 전달 피니언',
    '퍼페추얼 캘린더 전달 아버를 히브리력 층까지 연장해 얹은 5날 피니언이다. 16날 히브리 24시간 휠을 정확히 하루 1회전으로 내린다.',
    [8, 2, 12]);

  const dayWheel = makeGear(HEB_TEETH.dayWheel, HEB_THICKNESS, mats.wheel, 0.8);
  dayWheel.position.set(P.dayWheel.x, P.dayWheel.y, S.s2);
  group.add(dayWheel);
  add('hebDayWheel', dayWheel, '히브리 24시간 휠',
    '하루에 정확히 한 바퀴 도는 휠이다. 히브리력은 일몰에 날짜가 바뀌지만 실물 시계 관행대로 자정에 이송한다.',
    [10, -4, 14]);

  const dayFinger = new THREE.Mesh(
    fingerGeometry(1.0, F.day, 0.8, HEB_THICKNESS, 0.6), mats.leverSteel,
  );
  dayFinger.position.set(P.dayWheel.x, P.dayWheel.y, S.s3);
  group.add(dayFinger);
  add('hebDayFinger', dayFinger, '히브리 일 이송 핑거',
    '히브리 24시간 휠에 박힌 이송 핑거다. 자정 직전에 30치 히브리 날짜 스타를 밀어 한 칸(월말에는 두 칸) 넘긴다.',
    [11, -5, 16]);

  // ── 30치 날짜 스타 (hebrewWheel 표시 디스크와 동축) ───────────────────
  const dateStar = new THREE.Group();
  dateStar.add(new THREE.Mesh(
    starWheelGeometry(HEB_TEETH.dateStar, R.dateStarTip, R.dateStarRoot, HEB_THICKNESS, 0.9),
    mats.steelWheel,
  ));
  // 표시 디스크(z 11)까지 내려가는 긴 아버 + 위쪽 슬라이스로 올라가는 아버.
  dateStar.add(makeArbor(0.5, HEBREW_DISC_Z - S.s3, S.s4 - S.s3, mats.pinion));
  dateStar.position.set(P.dateStar.x, P.dateStar.y, S.s3);
  group.add(dateStar);
  add('hebDateStar', dateStar, '30치 히브리 날짜 스타',
    '히브리 캘린더 휠과 동축인 30날 스타다. 29일 달에는 월말에 두 칸을 한 번에 넘어가 30일 자리를 건너뛴다. 긴 아버가 앞 플레이트를 지나 표시 디스크까지 내려간다.',
    [20, 8, 30]);

  const dateJumper = makeLever(
    P.dateJumper, S.s3, P.dateJumper.distanceTo(P.dateStar) - R.dateStarTip, mats.leverSteel, -2.1,
  );
  group.add(dateJumper);
  add('hebDateJumper', dateJumper, '히브리 날짜 점퍼',
    '히브리 날짜 스타를 톱니 골에 고정하는 점퍼다.', [22, 14, 26]);
  const dateJumperSpring = new THREE.Mesh(bladeGeometry(3.2, 0.5, HEB_THICKNESS), mats.springSteel);
  dateJumperSpring.position.set(P.dateJumper.x + 1.6, P.dateJumper.y + 1.4, S.s3);
  dateJumperSpring.rotation.z = -2.0;
  group.add(dateJumperSpring);
  add('hebDateJumperSpring', dateJumperSpring, '히브리 날짜 점퍼 스프링',
    '히브리 날짜 점퍼를 톱니 골로 눌러 붙이는 판스프링이다.', [24, 16, 26]);

  // ── 13스텝 월 휠 ───────────────────────────────────────────────────────
  const monthFinger = new THREE.Mesh(
    fingerGeometry(1.0, F.month, 0.8, HEB_THICKNESS, 0.6), mats.leverSteel,
  );
  monthFinger.position.set(P.dateStar.x, P.dateStar.y, S.s1);
  group.add(monthFinger);
  add('hebMonthFinger', monthFinger, '히브리 월 이송 핑거',
    '히브리 날짜 스타 아버에 붙은 핑거다. 날짜가 1일로 넘어가는 밤에 월 휠을 민다.', [18, 6, 22]);

  const monthStar = new THREE.Mesh(
    starWheelGeometry(HEB_TEETH.monthStar, R.monthStarTip, R.monthStarRoot, HEB_THICKNESS, 0.8),
    mats.steelWheel,
  );
  monthStar.position.set(P.monthStar.x, P.monthStar.y, S.s1);
  group.add(monthStar);
  add('hebMonthStar', monthStar, '13스텝 히브리 월 휠',
    '티슈레이부터 엘룰까지 13칸을 가진 월 휠이다. 평년에는 아다르 1 칸을 두 칸 이송으로 건너뛰고, 윤년에는 한 칸씩 지나 아다르 1·2를 모두 표시한다.',
    [24, 12, 22]);

  const monthJumper = makeLever(
    P.monthJumper, S.s1, P.monthJumper.distanceTo(P.monthStar) - R.monthStarTip, mats.leverSteel, -0.9,
  );
  group.add(monthJumper);
  add('hebMonthJumper', monthJumper, '히브리 월 점퍼',
    '히브리 월 휠을 톱니 골에 고정하는 점퍼다.', [20, 18, 20]);
  const monthJumperSpring = new THREE.Mesh(bladeGeometry(2.6, 0.45, HEB_THICKNESS), mats.springSteel);
  monthJumperSpring.position.set(P.monthJumper.x - 1.4, P.monthJumper.y + 1.2, S.s1);
  monthJumperSpring.rotation.z = 1.1;
  group.add(monthJumperSpring);
  add('hebMonthJumperSpring', monthJumperSpring, '히브리 월 점퍼 스프링',
    '히브리 월 점퍼를 눌러 붙이는 판스프링이다.', [18, 20, 20]);

  // ── 235슬롯 메토닉 프로그램 휠 ─────────────────────────────────────────
  const programFinger = new THREE.Mesh(
    fingerGeometry(1.2, F.program, 1.0, HEB_THICKNESS, 0.6), mats.leverSteel,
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
    '19년 메토닉 주기의 삭망월 235개를 한 칸씩 새긴 대형 링이다. 안쪽 235날은 이송 핑거가 밀고, 바깥 테의 반지름 단차가 그 달의 길이(29일 칸이 0.4mm 깊다)를 담는다. 19년에 한 바퀴 돌며 창(5777~5795년)을 벗어나면 실물처럼 재조정이 필요하다.',
    [0, 0, 26]);

  const programJumper = makeLever(
    P.programJumper, S.s4, R.programTip - P.programJumper.distanceTo(P.programWheel), mats.leverSteel,
    angleBetween(P.programJumper, P.programWheel),
  );
  group.add(programJumper);
  add('hebProgramJumper', programJumper, '프로그램 휠 점퍼',
    '프로그램 휠 안쪽 톱니를 눌러 슬롯이 어중간하게 서지 않게 하는 점퍼다.', [-14, -6, 24]);
  const programJumperSpring = new THREE.Mesh(
    bladeGeometry(3.0, 0.5, HEB_THICKNESS), mats.springSteel,
  );
  programJumperSpring.position.set(P.programJumper.x - 1.2, P.programJumper.y - 1.6, S.s4);
  programJumperSpring.rotation.z = 0.6;
  group.add(programJumperSpring);
  add('hebProgramJumperSpring', programJumperSpring, '프로그램 휠 점퍼 스프링',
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
    fingerGeometry(1.0, F.golden, 0.8, HEB_THICKNESS, 0.6), mats.leverSteel,
  );
  goldenFinger.position.set(P.monthStar.x, P.monthStar.y, S.s2);
  group.add(goldenFinger);
  add('hebGoldenFinger', goldenFinger, '골든 넘버 이송 핑거',
    '히브리 월 휠 아버에 붙어 로쉬 하샤나(티슈레이 1일)마다 골든 넘버 휠을 한 칸 미는 핑거다.',
    [22, 14, 18]);

  const goldenStar = new THREE.Mesh(
    starWheelGeometry(HEB_TEETH.goldenStar, R.goldenStarTip, R.goldenStarRoot, HEB_THICKNESS, 0.8),
    mats.steelWheel,
  );
  goldenStar.position.set(P.goldenStar.x, P.goldenStar.y, S.s2);
  group.add(goldenStar);
  add('hebGoldenStar', goldenStar, '19스텝 골든 넘버 휠',
    '메토닉 19년 주기 안의 위치를 표시하는 19날 휠이다. 3·6·8·11·14·17·19번째 해가 13개월 윤년이라 이 휠 자체가 윤년 표시를 겸한다.',
    [28, 8, 18]);

  const goldenJumper = makeLever(
    P.goldenJumper, S.s2, P.goldenJumper.distanceTo(P.goldenStar) - R.goldenStarTip, mats.leverSteel,
    Math.atan2(P.goldenStar.y - P.goldenJumper.y, P.goldenStar.x - P.goldenJumper.x),
  );
  group.add(goldenJumper);
  add('hebGoldenJumper', goldenJumper, '골든 넘버 점퍼',
    '골든 넘버 휠을 톱니 골에 고정하는 점퍼다.', [32, 6, 18]);

  // ── 연도 이송 + 연도 카운터 ────────────────────────────────────────────
  const yearFinger = new THREE.Mesh(
    fingerGeometry(1.0, F.year, 0.8, HEB_THICKNESS, 0.6), mats.leverSteel,
  );
  yearFinger.position.set(P.goldenStar.x, P.goldenStar.y, S.s3);
  group.add(yearFinger);
  add('hebYearFinger', yearFinger, '히브리 연도 이송 핑거',
    '골든 넘버 휠 아버에 붙어 로쉬 하샤나마다 연도 카운터를 한 칸 올리는 핑거다.', [28, 4, 20]);

  const yearCounter = new THREE.Mesh(
    starWheelGeometry(
      HEB_TEETH.yearCounter, R.yearCounterTip, R.yearCounterRoot, HEB_THICKNESS, 0.6,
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
    camGeometry(yomKippurCamProfile, HEB_THICKNESS, 0.8), mats.polishedSteel,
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
  yomKippurRack.add(new THREE.Mesh(rackSectorGeometry(4.0, 2.1, HEB_THICKNESS), mats.leverSteel));
  yomKippurRack.position.set(P.yomKippurRack.x, P.yomKippurRack.y, S.s0);
  group.add(yomKippurRack);
  add('hebYomKippurRack', yomKippurRack, '욤 키푸르 카운트다운 포인터',
    '연간 캠(그 해의 길이)과 날짜 스타(그 달의 진행)를 합쳐 다음 욤 키푸르(티슈레이 10일)까지 남은 일수를 가리키는 역행 포인터다. 욤 키푸르 다음날 한 해치만큼 되날아간다.',
    [14, -18, 16]);

  const hardware: HardwareSpec[] = [
    // 회전 아버 6개(전달 피니언·24시간 휠·날짜/월/골든넘버 스타·연도 카운터)와 상하 보석.
    ...arborJewels(
      {
        hebTransferPinion: P.transferPinion, hebDayWheel: P.dayWheel, hebDateStar: P.dateStar,
        hebMonthStar: P.monthStar, hebGoldenStar: P.goldenStar, hebYearCounter: P.yearCounter,
      },
      S.s0 - HEB_THICKNESS, S.s4 + HEB_THICKNESS,
    ),
    // 프로그램 휠(대형 링)은 s4 하나뿐이라 위아래 슬라이스 경계에 걸쳐 놓는다.
    ...arborJewels({ hebProgramWheel: P.programWheel }, S.s4 + HEB_THICKNESS, S.s3 - HEB_THICKNESS),
    // 점퍼 4세트(날짜·월·골든넘버·프로그램) + 월 길이 레버 + 욤키푸르 레버 피벗 고정 나사.
    ...pivotScrews(
      parts,
      ['hebDateJumper', 'hebMonthJumper', 'hebGoldenJumper', 'hebProgramJumper',
        'hebMonthLengthLever', 'hebYomKippurLever'],
      HEB_THICKNESS / 2,
    ),
  ];

  return {
    group, parts,
    transferPinion, dayWheel, dayFinger,
    dateStar, dateJumper,
    monthFinger, monthStar, monthJumper,
    programFinger, programWheel, programJumper, lengthLever,
    goldenFinger, goldenStar, goldenJumper,
    yearFinger, yearCounter,
    yomKippurCam, yomKippurLever, yomKippurRack,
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

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** 24시간 휠 위상. 자정(하루 진행도 0)에 일 이송 핑거가 날짜 스타를 향한다. */
const DAY_WHEEL_PHASE = angleBetween(P_DAY, P_DATE);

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

  // 24시간 휠은 P4와 같은 이유로 소스다 — 전달 피니언 위상은 표시와 무관해 역방향으로 유도한다.
  graph.add(new SourceNode({
    id: ids.dayWheel,
    turnsPerHour: rational(-1, 24),
    unbounded: true,
    phase: DAY_WHEEL_PHASE,
    object: handle.dayWheel,
  }));
  graph.add(new GearNode({
    id: ids.transferPinion,
    driverId: ids.dayWheel,
    driverTeeth: HEB_TEETH.dayWheel,
    teeth: HEB_TEETH.transferPinion,
    theta: angleBetween(P_DAY, P_TRANSFER),
    object: handle.transferPinion,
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
    base: -2.1,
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
    teeth: HEB_TEETH.monthStar,
    step: (d) => fromDay(d).monthStep,
    object: handle.monthStar,
  }));
  graph.add(new JumperLeverNode({
    id: ids.monthJumper,
    starId: ids.monthStar,
    teeth: HEB_TEETH.monthStar,
    lift: 0.24,
    base: -0.9,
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
    teeth: HEB_TEETH.programWheel,
    step: (d) => fromDay(d).slot,
    object: handle.programWheel,
  }));
  graph.add(new JumperLeverNode({
    id: ids.programJumper,
    starId: ids.programWheel,
    teeth: HEB_TEETH.programWheel,
    lift: 0.05,
    base: angleBetween(HEB_POS.programJumper, HEB_POS.programWheel),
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
    teeth: HEB_TEETH.goldenStar,
    step: (d) => fromDay(d).goldenNumber - 1,
    object: handle.goldenStar,
  }));
  graph.add(new JumperLeverNode({
    id: ids.goldenJumper,
    starId: ids.goldenStar,
    teeth: HEB_TEETH.goldenStar,
    lift: 0.2,
    base: angleBetween(HEB_POS.goldenJumper, P_GOLDEN),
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
}

/** 히브리력 단독 그래프(쇼케이스·테스트용). 캘린더 구동 밀리초를 시간 기준으로 쓴다. */
export function buildHebrewCalendarGraph(
  handle: HebrewCalendarHandle, discs: HebrewDiscs,
): MechanismGraph {
  const graph = new MechanismGraph();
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
