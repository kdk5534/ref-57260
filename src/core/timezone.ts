// IANA 시간대 기준으로 벽시계 날짜·시각과 UTC 사이를 변환하는 헬퍼 모듈

/** 특정 시간대에서 본 벽시계 구성요소. month는 1-12. */
export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      calendar: 'gregory',
      era: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

/** 주어진 순간을 지정 시간대의 벽시계 구성요소로 분해한다. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = formatterFor(timeZone).formatToParts(date);
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let bce = false;
  for (const part of parts) {
    switch (part.type) {
      case 'year':
        year = Number(part.value);
        break;
      case 'month':
        month = Number(part.value);
        break;
      case 'day':
        day = Number(part.value);
        break;
      case 'hour':
        hour = Number(part.value) % 24;
        break;
      case 'minute':
        minute = Number(part.value);
        break;
      case 'second':
        second = Number(part.value);
        break;
      case 'era':
        bce = part.value !== 'AD';
        break;
      default:
        break;
    }
  }
  // 기원전 표기는 천문학적 연도(0년 포함)로 환산한다.
  return { year: bce ? 1 - year : year, month, day, hour, minute, second };
}

/** 해당 시간대의 UTC 오프셋(밀리초). 양수는 UTC보다 빠름을 뜻한다. */
export function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - truncated;
}

/**
 * 지정 시간대의 벽시계 날짜(연/월/일)에 해당하는 자정 순간을 UTC Date로 돌려준다.
 * 서머타임 전환일도 오프셋을 두 번 반복 적용해 수렴시킨다.
 */
export function zonedDayStart(year: number, month: number, day: number, timeZone: string): Date {
  const wall = Date.UTC(year, month - 1, day);
  let guess = wall - timeZoneOffsetMs(new Date(wall), timeZone);
  guess = wall - timeZoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
}
