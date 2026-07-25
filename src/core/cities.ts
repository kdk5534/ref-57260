// 월드타임 표시용 24개 기준 도시 데이터와 도시별 현재 시각 계산 모듈

import { sunTimes } from './astronomy';
import { zonedParts } from './timezone';

export interface WorldCity {
  nameKo: string;
  name: string;
  /** IANA 시간대 식별자. */
  timeZone: string;
  latitudeDeg: number;
  longitudeDeg: number;
}

/**
 * UTC-11부터 UTC+12까지 한 시간 간격으로 하나씩 고른 전통적 월드타이머 도시 24곳.
 * 소유자 도시로 서울(UTC+9)을 포함한다. 표기 오프셋은 표준시 기준이며 서머타임은 반영하지 않는다.
 */
export const WORLD_CITIES: WorldCity[] = [
  { nameKo: '미드웨이', name: 'Midway', timeZone: 'Pacific/Midway', latitudeDeg: -14.28, longitudeDeg: -170.7 },
  { nameKo: '호놀룰루', name: 'Honolulu', timeZone: 'Pacific/Honolulu', latitudeDeg: 21.31, longitudeDeg: -157.86 },
  { nameKo: '앵커리지', name: 'Anchorage', timeZone: 'America/Anchorage', latitudeDeg: 61.22, longitudeDeg: -149.9 },
  { nameKo: '로스앤젤레스', name: 'Los Angeles', timeZone: 'America/Los_Angeles', latitudeDeg: 34.05, longitudeDeg: -118.24 },
  { nameKo: '덴버', name: 'Denver', timeZone: 'America/Denver', latitudeDeg: 39.74, longitudeDeg: -104.99 },
  { nameKo: '멕시코시티', name: 'Mexico City', timeZone: 'America/Mexico_City', latitudeDeg: 19.43, longitudeDeg: -99.13 },
  { nameKo: '뉴욕', name: 'New York', timeZone: 'America/New_York', latitudeDeg: 40.71, longitudeDeg: -74.01 },
  { nameKo: '카라카스', name: 'Caracas', timeZone: 'America/Caracas', latitudeDeg: 10.48, longitudeDeg: -66.9 },
  { nameKo: '리우데자네이루', name: 'Rio de Janeiro', timeZone: 'America/Sao_Paulo', latitudeDeg: -22.91, longitudeDeg: -43.17 },
  { nameKo: '노로냐', name: 'Fernando de Noronha', timeZone: 'America/Noronha', latitudeDeg: -3.85, longitudeDeg: -32.42 },
  { nameKo: '아조레스', name: 'Azores', timeZone: 'Atlantic/Azores', latitudeDeg: 37.74, longitudeDeg: -25.68 },
  { nameKo: '런던', name: 'London', timeZone: 'Europe/London', latitudeDeg: 51.51, longitudeDeg: -0.13 },
  { nameKo: '파리', name: 'Paris', timeZone: 'Europe/Paris', latitudeDeg: 48.86, longitudeDeg: 2.35 },
  { nameKo: '카이로', name: 'Cairo', timeZone: 'Africa/Cairo', latitudeDeg: 30.04, longitudeDeg: 31.24 },
  { nameKo: '모스크바', name: 'Moscow', timeZone: 'Europe/Moscow', latitudeDeg: 55.76, longitudeDeg: 37.62 },
  { nameKo: '두바이', name: 'Dubai', timeZone: 'Asia/Dubai', latitudeDeg: 25.2, longitudeDeg: 55.27 },
  { nameKo: '카라치', name: 'Karachi', timeZone: 'Asia/Karachi', latitudeDeg: 24.86, longitudeDeg: 67.01 },
  { nameKo: '다카', name: 'Dhaka', timeZone: 'Asia/Dhaka', latitudeDeg: 23.81, longitudeDeg: 90.41 },
  { nameKo: '방콕', name: 'Bangkok', timeZone: 'Asia/Bangkok', latitudeDeg: 13.76, longitudeDeg: 100.5 },
  { nameKo: '홍콩', name: 'Hong Kong', timeZone: 'Asia/Hong_Kong', latitudeDeg: 22.32, longitudeDeg: 114.17 },
  { nameKo: '서울', name: 'Seoul', timeZone: 'Asia/Seoul', latitudeDeg: 37.5665, longitudeDeg: 126.978 },
  { nameKo: '시드니', name: 'Sydney', timeZone: 'Australia/Sydney', latitudeDeg: -33.87, longitudeDeg: 151.21 },
  { nameKo: '누메아', name: 'Noumea', timeZone: 'Pacific/Noumea', latitudeDeg: -22.28, longitudeDeg: 166.46 },
  { nameKo: '오클랜드', name: 'Auckland', timeZone: 'Pacific/Auckland', latitudeDeg: -36.85, longitudeDeg: 174.76 },
];

/** 오너 도시 기본값. 원본 Ref.57260은 뉴욕이지만 이 프로젝트는 서울을 쓴다. */
export const DEFAULT_OWNER_CITY: WorldCity = WORLD_CITIES[20];

/**
 * 도시의 현지 시각과 주야 여부.
 * isDay는 6~18시 근사가 아니라 해당 지점의 실제 일출·일몰 시각으로 판정한다.
 * 백야는 항상 낮, 극야는 항상 밤으로 본다.
 */
export function cityTime(
  city: WorldCity,
  date: Date,
): { hour: number; minute: number; second: number; isDay: boolean } {
  const { hour, minute, second } = zonedParts(date, city.timeZone);
  const times = sunTimes(date, city.latitudeDeg, city.longitudeDeg);
  let isDay: boolean;
  if (!times.sunrise || !times.sunset) {
    isDay = times.dayLengthHours >= 24;
  } else {
    const t = date.getTime();
    isDay = t >= times.sunrise.getTime() && t < times.sunset.getTime();
  }
  return { hour, minute, second, isDay };
}
