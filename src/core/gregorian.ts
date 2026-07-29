// 그레고리력 퍼페추얼 캘린더와 ISO 8601 주 번호를 계산하는 모듈

import { zonedParts } from './timezone';

const MS_PER_DAY = 86400000;

export interface GregorianInfo {
  year: number;
  /** 1-12. */
  month: number;
  day: number;
  /** ISO 8601 요일. 1=월 ... 7=일. */
  dayOfWeek: number;
  dayOfWeekKo: string;
  dayOfWeekEn: string;
  monthNameKo: string;
  isLeapYear: boolean;
  /** 윤년 4년 주기 내 위치. 윤년이 4번째. */
  leapCycleYear: 1 | 2 | 3 | 4;
  isoWeek: number;
  isoWeekYear: number;
  daysInMonth: number;
}

const DAY_OF_WEEK_KO = ['월', '화', '수', '목', '금', '토', '일'] as const;
const DAY_OF_WEEK_EN = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

/** 연도가 0~99여도 정확한 UTC 자정 밀리초를 만든다. */
function utcMidnight(year: number, month: number, day: number): number {
  const ms = Date.UTC(year, month - 1, day);
  if (year >= 0 && year <= 99) {
    const d = new Date(ms);
    d.setUTCFullYear(year);
    return d.getTime();
  }
  return ms;
}

/** 그레고리력 윤년 판정. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 해당 월의 일수. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

/** ISO 8601 요일. 1=월 ... 7=일. */
function isoDayOfWeek(ms: number): number {
  return ((new Date(ms).getUTCDay() + 6) % 7) + 1;
}

/** ISO 8601 주 번호와 그 주가 속한 연도. */
export function isoWeekOf(year: number, month: number, day: number): {
  isoWeek: number;
  isoWeekYear: number;
} {
  const ms = utcMidnight(year, month, day);
  const dow = isoDayOfWeek(ms);
  // 그 주의 목요일이 속한 해가 ISO 주 연도다.
  const thursdayMs = ms + (4 - dow) * MS_PER_DAY;
  const isoWeekYear = new Date(thursdayMs).getUTCFullYear();
  const jan1Ms = utcMidnight(isoWeekYear, 1, 1);
  const isoWeek = Math.floor((thursdayMs - jan1Ms) / MS_PER_DAY / 7) + 1;
  return { isoWeek, isoWeekYear };
}

/**
 * 지정 IANA 시간대의 벽시계 날짜를 기준으로 퍼페추얼 캘린더 정보를 계산한다.
 * leapCycleYear는 기계식 4년 주기 표시를 모사하므로 연도 mod 4만 본다.
 * 따라서 1900년·2100년처럼 4의 배수이지만 평년인 해도 4번째 칸을 가리키며,
 * 실제 윤년 여부는 isLeapYear로 판단해야 한다.
 */
export function gregorianInfo(date: Date, timeZone: string): GregorianInfo {
  const { year, month, day } = zonedParts(date, timeZone);
  const ms = utcMidnight(year, month, day);
  const dayOfWeek = isoDayOfWeek(ms);
  const mod4 = ((year % 4) + 4) % 4;
  const leapCycleYear = (mod4 === 0 ? 4 : mod4) as 1 | 2 | 3 | 4;
  const { isoWeek, isoWeekYear } = isoWeekOf(year, month, day);
  return {
    year,
    month,
    day,
    dayOfWeek,
    dayOfWeekKo: DAY_OF_WEEK_KO[dayOfWeek - 1],
    dayOfWeekEn: DAY_OF_WEEK_EN[dayOfWeek - 1],
    monthNameKo: `${month}월`,
    isLeapYear: isLeapYear(year),
    leapCycleYear,
    isoWeek,
    isoWeekYear,
    daysInMonth: daysInMonth(year, month),
  };
}
