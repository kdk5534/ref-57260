// 히브리력의 데이터(그룹 C): 19년 창의 월 길이·연 길이를 굽고, 일련번호에서 그날의 기구 상태를 낸다(시간·형상을 모르는 순수 함수)
import { hebrewInfo, nextYomKippur } from '../../core/hebrew';

const MS_PER_DAY = 86400000;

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
/** 메토닉 주기 삭망월 수. 12×12 + 7×13 = 235. */
export const HEBREW_CYCLE_MONTHS = 235;

/** 13칸 월 스타의 칸 이름. 평년에는 5번 칸(아다르 1)을 건너뛴다. */
export const HEBREW_MONTH_WHEEL: readonly string[] = [
  'Tishri', 'Heshvan', 'Kislev', 'Tevet', 'Shevat', 'Adar I', 'Adar II',
  'Nisan', 'Iyar', 'Sivan', 'Tamuz', 'Av', 'Elul',
];

export const MONTH_NAME_KO: Readonly<Record<string, string>> = {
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

/** 창의 해마다 욤 키푸르(티슈레이 10일)가 오는 그레고리력 날짜. 9월 1일을 1로 세므로 10월 1일은 31이다. */
export const YOM_KIPPUR_DAYS: readonly number[] = WINDOW.yearFirstDay.map((first) => {
  const date = new Date((WINDOW.startDay + first + 9) * MS_PER_DAY);
  return date.getUTCDate() + (date.getUTCMonth() === 9 ? 30 : 0);
});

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
  /** 창 시작부터 지나온 달 수. */
  monthsSinceStart: number;
  /** 창 시작부터 월 스타가 넘어온 칸수. 평년의 아다르 1 칸도 세므로 한 해에 늘 13칸이다. */
  monthCount: number;
  /** 욤 키푸르 바늘이 가리키는 해(창 시작부터의 연수)와 날짜(9월 1일이 1). 헤슈반 1일에 이듬해로 넘어간다. */
  kippurYear: number;
  kippurDay: number;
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
  const isLeapYear = WINDOW.yearMonths[yearIndex] === 13;
  const monthStep = monthStepOf(slot - WINDOW.yearFirstSlot[yearIndex], isLeapYear);
  const yearsSinceStart = cycles * HEBREW_CYCLE_YEARS + yearIndex;
  const kippurYear = yearsSinceStart + (monthStep > 0 ? 1 : 0);
  const state: HebrewDayState = {
    dayIndex,
    slot,
    day: rem - WINDOW.cumDays[slot] + 1,
    monthStep,
    goldenNumber: yearIndex + 1,
    yearsSinceStart,
    year: HEBREW_WINDOW_START_YEAR + cycles * HEBREW_CYCLE_YEARS + yearIndex,
    isLeapYear,
    monthLength: WINDOW.monthLengths[slot],
    monthsSinceStart: cycles * HEBREW_CYCLE_MONTHS + slot,
    monthCount: yearsSinceStart * HEBREW_MONTH_WHEEL.length + monthStep,
    kippurYear,
    kippurDay: YOM_KIPPUR_DAYS[((kippurYear % HEBREW_CYCLE_YEARS) + HEBREW_CYCLE_YEARS) % HEBREW_CYCLE_YEARS],
    inWindow: cycles === 0,
  };
  if (stateCache.size > 512) stateCache.clear();
  stateCache.set(dayIndex, state);
  return state;
}
