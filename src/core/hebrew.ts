// Intl 히브리력 기반 유대력 표시 모듈 (산법을 직접 구현하지 않고 ICU 결과를 스캔해 파생값을 구한다)

import { zonedParts, zonedDayStart } from './timezone';

const MS_PER_DAY = 86400000;

export interface HebrewInfo {
  day: number;
  /** ICU 영문 월 이름. 윤년에는 'Adar I' / 'Adar II'가 나타난다. */
  monthName: string;
  monthNameKo: string;
  year: number;
  /** 연도의 백의 자리 이상. 5786 → 57. Ref.57260 다이얼의 '세기' 디스크에 대응한다. */
  century: number;
  /** 연도의 십의 자리. 5786 → 8. */
  decade: number;
  /** 연도의 일의 자리. 5786 → 6. */
  yearInDecade: number;
  monthLength: 29 | 30;
  /** 윤달(Adar I)이 있는 13개월 해인지. */
  isLeapYear: boolean;
  monthsInYear: 12 | 13;
  /** 메토닉 19년 주기 내 위치. 1..19. */
  goldenNumber: number;
  yearLengthDays: number;
}

const MONTH_NAME_KO: Record<string, string> = {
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

let hebrewFormatter: Intl.DateTimeFormat | null = null;

function formatter(): Intl.DateTimeFormat {
  if (!hebrewFormatter) {
    hebrewFormatter = new Intl.DateTimeFormat('en-u-ca-hebrew', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }
  return hebrewFormatter;
}

interface HebrewDate {
  day: number;
  monthName: string;
  year: number;
}

/** UTC 정오 기준 밀리초를 히브리력 날짜로 변환한다. */
function hebrewAt(ms: number): HebrewDate {
  const parts = formatter().formatToParts(new Date(ms));
  let day = 1;
  let monthName = '';
  let year = 0;
  for (const p of parts) {
    if (p.type === 'day') day = Number(p.value);
    else if (p.type === 'month') monthName = p.value;
    else if (p.type === 'year') year = Number(p.value.replace(/[^0-9]/g, ''));
  }
  return { day, monthName, year };
}

/**
 * 지정 히브리 연도의 1 티슈레이(로쉬 하샤나)에 해당하는 UTC 정오 밀리초.
 * 로쉬 하샤나는 그레고리력 9월 초~10월 초에만 오므로 8월 1일~11월 1일 구간을 이분 탐색한다.
 */
function hebrewYearStart(hebrewYear: number): number {
  const gregorianYear = hebrewYear - 3761;
  let lo = Date.UTC(gregorianYear, 7, 1, 12);
  let hi = Date.UTC(gregorianYear, 10, 1, 12);
  while (hi - lo > MS_PER_DAY) {
    const steps = Math.floor((hi - lo) / MS_PER_DAY / 2);
    const mid = lo + steps * MS_PER_DAY;
    if (hebrewAt(mid).year >= hebrewYear) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** 지정 시간대의 벽시계 날짜에 대응하는 UTC 정오 기준점. 날짜 단위 스캔의 기준으로 쓴다. */
function dayAnchor(date: Date, timeZone: string): number {
  const { year, month, day } = zonedParts(date, timeZone);
  return Date.UTC(year, month - 1, day, 12);
}

/** 지정 시간대의 벽시계 날짜를 기준으로 히브리력 정보를 계산한다. */
export function hebrewInfo(date: Date, timeZone: string): HebrewInfo {
  const anchor = dayAnchor(date, timeZone);
  const here = hebrewAt(anchor);

  const monthStart = anchor - (here.day - 1) * MS_PER_DAY;
  const monthLength: 29 | 30 = hebrewAt(monthStart + 29 * MS_PER_DAY).day === 1 ? 29 : 30;

  const yearStart = hebrewYearStart(here.year);
  const nextYearStart = hebrewYearStart(here.year + 1);
  const yearLengthDays = Math.round((nextYearStart - yearStart) / MS_PER_DAY);
  const isLeapYear = yearLengthDays >= 383;

  return {
    day: here.day,
    monthName: here.monthName,
    monthNameKo: MONTH_NAME_KO[here.monthName] ?? here.monthName,
    year: here.year,
    century: Math.floor(here.year / 100),
    decade: Math.floor((here.year % 100) / 10),
    yearInDecade: here.year % 10,
    monthLength,
    isLeapYear,
    monthsInYear: isLeapYear ? 13 : 12,
    goldenNumber: (((here.year - 1) % 19) + 19) % 19 + 1,
    yearLengthDays,
  };
}

/**
 * 다음 욤 키푸르(티슈레이 10일)의 그레고리 날짜.
 * 오늘이 욤 키푸르이면 오늘을 돌려주며, 반환값은 지정 시간대의 그 날 자정이다.
 */
export function nextYomKippur(date: Date, timeZone: string): Date {
  const anchor = dayAnchor(date, timeZone);
  const year = hebrewAt(anchor).year;
  let yk = hebrewYearStart(year) + 9 * MS_PER_DAY;
  if (yk < anchor) yk = hebrewYearStart(year + 1) + 9 * MS_PER_DAY;
  const d = new Date(yk);
  return zonedDayStart(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), timeZone);
}
