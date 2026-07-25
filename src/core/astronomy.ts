// 항성시·시간방정식·일출일몰·월령·황도12궁 등 천문 계산 모듈 (Meeus 근사식 수준)

const DEG = Math.PI / 180;
const J2000 = 2451545.0;
const UNIX_EPOCH_JD = 2440587.5;
const MS_PER_DAY = 86400000;

/** 삭망월 평균 길이(일). */
export const SYNODIC_MONTH = 29.530588853;

/** 태양 중심 고도 기준각. 대기굴절 34분 + 시반경 16분. */
const SUN_ALTITUDE_DEG = -0.833;

function norm360(x: number): number {
  const r = x % 360;
  return r < 0 ? r + 360 : r;
}

/** 각도를 [-180, 180) 범위로 접는다. */
function wrap180(x: number): number {
  return norm360(x + 180) - 180;
}

function sind(deg: number): number {
  return Math.sin(deg * DEG);
}

function cosd(deg: number): number {
  return Math.cos(deg * DEG);
}

/** UTC 기준 율리우스일. */
export function julianDay(date: Date): number {
  return date.getTime() / MS_PER_DAY + UNIX_EPOCH_JD;
}

function julianCenturies(jd: number): number {
  return (jd - J2000) / 36525;
}

/** 지방 항성시(시간 단위, [0,24)). 동경 longitudeDeg는 동쪽이 양수. */
export function localSiderealTime(date: Date, longitudeDeg: number): number {
  const jd = julianDay(date);
  const t = julianCenturies(jd);
  // Meeus 12.4: 그리니치 평균항성시(도)
  const gmst =
    280.46061837 +
    360.98564736629 * (jd - J2000) +
    0.000387933 * t * t -
    (t * t * t) / 38710000;
  return norm360(gmst + longitudeDeg) / 15;
}

interface SolarElements {
  /** 태양 기하평균황경(도). */
  meanLongitude: number;
  /** 태양 평균근점이각(도). */
  meanAnomaly: number;
  /** 지구 궤도 이심률. */
  eccentricity: number;
  /** 겉보기 황경(도). */
  apparentLongitude: number;
  /** 진황도경사각(도). */
  obliquity: number;
}

/** Meeus 25장 저정밀 태양 위치 요소. */
function solarElements(jd: number): SolarElements {
  const t = julianCenturies(jd);
  const meanLongitude = norm360(280.46646 + 36000.76983 * t + 0.0003032 * t * t);
  const meanAnomaly = norm360(357.52911 + 35999.05029 * t - 0.0001537 * t * t);
  const eccentricity = 0.016708634 - 0.000042037 * t - 0.0000001267 * t * t;
  const center =
    (1.914602 - 0.004817 * t - 0.000014 * t * t) * sind(meanAnomaly) +
    (0.019993 - 0.000101 * t) * sind(2 * meanAnomaly) +
    0.000289 * sind(3 * meanAnomaly);
  const trueLongitude = meanLongitude + center;
  const omega = 125.04 - 1934.136 * t;
  const apparentLongitude = norm360(trueLongitude - 0.00569 - 0.00478 * sind(omega));
  const meanObliquity =
    23 +
    26 / 60 +
    21.448 / 3600 -
    (46.815 * t + 0.00059 * t * t - 0.001813 * t * t * t) / 3600;
  const obliquity = meanObliquity + 0.00256 * cosd(omega);
  return { meanLongitude, meanAnomaly, eccentricity, apparentLongitude, obliquity };
}

/** 태양 겉보기 황경(도, [0,360)). */
export function solarLongitude(date: Date): number {
  return solarElements(julianDay(date)).apparentLongitude;
}

/** 태양 적위(도). */
function solarDeclination(jd: number): number {
  const el = solarElements(jd);
  return Math.asin(sind(el.obliquity) * sind(el.apparentLongitude)) / DEG;
}

function equationOfTimeMinutes(jd: number): number {
  const el = solarElements(jd);
  const y = Math.tan((el.obliquity / 2) * DEG) ** 2;
  const l0 = el.meanLongitude;
  const m = el.meanAnomaly;
  const e = el.eccentricity;
  // Meeus 28.3 — 결과는 라디안.
  const eRad =
    y * Math.sin(2 * l0 * DEG) -
    2 * e * Math.sin(m * DEG) +
    4 * e * y * Math.sin(m * DEG) * Math.cos(2 * l0 * DEG) -
    0.5 * y * y * Math.sin(4 * l0 * DEG) -
    1.25 * e * e * Math.sin(2 * m * DEG);
  return (eRad / DEG) * 4;
}

/** 시간 방정식(분). 진태양시 - 평균태양시. */
export function equationOfTime(date: Date): number {
  return equationOfTimeMinutes(julianDay(date));
}

export interface SunTimes {
  sunrise: Date | null;
  sunset: Date | null;
  dayLengthHours: number;
  nightLengthHours: number;
}

/**
 * 지정 지점의 지방 날짜에 대한 일출·일몰 시각.
 * 지방 날짜는 경도 기반 평균태양시(경도/15시간)로 판정하므로 표준시 경계와 최대 1시간 정도 어긋날 수 있다.
 * 극야는 sunrise/sunset이 null이고 dayLengthHours 0, 백야는 null이고 24가 된다.
 */
export function sunTimes(date: Date, latitudeDeg: number, longitudeDeg: number): SunTimes {
  const lonOffsetMs = (longitudeDeg / 15) * 3600000;
  const localDayIndex = Math.floor((date.getTime() + lonOffsetMs) / MS_PER_DAY);
  // 해당 지방 날짜의 평균태양시 자정에 대응하는 UTC 순간.
  const localMidnightMs = localDayIndex * MS_PER_DAY - lonOffsetMs;

  // 남중 시각을 시간 방정식으로 두 번 수렴시킨다.
  let transitMs = localMidnightMs + 12 * 3600000;
  for (let i = 0; i < 2; i += 1) {
    const eot = equationOfTimeMinutes(julianDay(new Date(transitMs)));
    transitMs = localMidnightMs + (12 - eot / 60) * 3600000;
  }

  const hourAngleAt = (ms: number): number => {
    const dec = solarDeclination(julianDay(new Date(ms)));
    const cosH =
      (sind(SUN_ALTITUDE_DEG) - sind(latitudeDeg) * sind(dec)) /
      (cosd(latitudeDeg) * cosd(dec));
    if (cosH >= 1) return 0; // 극야
    if (cosH <= -1) return 180; // 백야
    return Math.acos(cosH) / DEG;
  };

  const h0 = hourAngleAt(transitMs);
  if (h0 === 0) {
    return { sunrise: null, sunset: null, dayLengthHours: 0, nightLengthHours: 24 };
  }
  if (h0 === 180) {
    return { sunrise: null, sunset: null, dayLengthHours: 24, nightLengthHours: 0 };
  }

  // 일출·일몰 각각의 시점에서 적위를 다시 계산해 한 번 더 보정한다.
  let riseMs = transitMs - (h0 / 15) * 3600000;
  let setMs = transitMs + (h0 / 15) * 3600000;
  for (let i = 0; i < 2; i += 1) {
    const hr = hourAngleAt(riseMs);
    const hs = hourAngleAt(setMs);
    if (hr === 0 || hs === 0) {
      return { sunrise: null, sunset: null, dayLengthHours: 0, nightLengthHours: 24 };
    }
    if (hr === 180 || hs === 180) {
      return { sunrise: null, sunset: null, dayLengthHours: 24, nightLengthHours: 0 };
    }
    riseMs = transitMs - (hr / 15) * 3600000;
    setMs = transitMs + (hs / 15) * 3600000;
  }

  const dayLengthHours = (setMs - riseMs) / 3600000;
  return {
    sunrise: new Date(Math.round(riseMs)),
    sunset: new Date(Math.round(setMs)),
    dayLengthHours,
    nightLengthHours: 24 - dayLengthHours,
  };
}

/** Meeus 47장 주요항만 남긴 달의 겉보기 황경(도). 오차 약 0.2도. */
function moonLongitude(jd: number): number {
  const t = julianCenturies(jd);
  const lp = 218.3164477 + 481267.88123421 * t - 0.0015786 * t * t;
  const d = 297.8501921 + 445267.1114034 * t - 0.0018819 * t * t;
  const m = 357.5291092 + 35999.0502909 * t - 0.0001536 * t * t;
  const mp = 134.9633964 + 477198.8675055 * t + 0.0087414 * t * t;
  const f = 93.272095 + 483202.0175233 * t - 0.0036539 * t * t;
  const lon =
    lp +
    6.288774 * sind(mp) +
    1.274027 * sind(2 * d - mp) +
    0.658314 * sind(2 * d) +
    0.213618 * sind(2 * mp) -
    0.185116 * sind(m) -
    0.114332 * sind(2 * f) +
    0.058793 * sind(2 * d - 2 * mp) +
    0.057066 * sind(2 * d - m - mp) +
    0.053322 * sind(2 * d + mp) +
    0.045758 * sind(2 * d - m) -
    0.040923 * sind(m - mp) -
    0.03472 * sind(d) -
    0.030383 * sind(m + mp) +
    0.015327 * sind(2 * d - 2 * f) -
    0.012528 * sind(mp + 2 * f) +
    0.01098 * sind(mp - 2 * f);
  return norm360(lon);
}

/** 달-태양 이각(도, [0,360)). 0이 삭, 180이 망. */
function moonElongation(jd: number): number {
  return norm360(moonLongitude(jd) - solarElements(jd).apparentLongitude);
}

/** 삭 이후 경과 일수 [0, 29.53). 이각을 삭망월로 환산한 위상 나이. */
export function moonAge(date: Date): number {
  return (moonElongation(julianDay(date)) / 360) * SYNODIC_MONTH;
}

/** 달 조명률 [0,1]. 0이 삭, 1이 망. */
export function moonPhaseFraction(date: Date): number {
  const elong = moonElongation(julianDay(date));
  return (1 - cosd(elong)) / 2;
}

const ZODIAC_NAMES = [
  'Aries',
  'Taurus',
  'Gemini',
  'Cancer',
  'Leo',
  'Virgo',
  'Libra',
  'Scorpio',
  'Sagittarius',
  'Capricorn',
  'Aquarius',
  'Pisces',
] as const;

const ZODIAC_NAMES_KO = [
  '양자리',
  '황소자리',
  '쌍둥이자리',
  '게자리',
  '사자자리',
  '처녀자리',
  '천칭자리',
  '전갈자리',
  '궁수자리',
  '염소자리',
  '물병자리',
  '물고기자리',
] as const;

/** 태양 황경 기반 황도 12궁. index 0이 양자리(황경 0~30도). */
export function zodiacSign(date: Date): { index: number; name: string; nameKo: string } {
  const index = Math.floor(solarLongitude(date) / 30) % 12;
  return { index, name: ZODIAC_NAMES[index], nameKo: ZODIAC_NAMES_KO[index] };
}

/** 태양 황경이 목표값에 도달하는 순간을 뉴턴법으로 찾는다. */
function solveSolarLongitude(after: Date, targetDeg: number): Date {
  const rateDegPerDay = 360 / 365.2422;
  let ms = after.getTime();
  const initialGap = norm360(targetDeg - solarLongitude(new Date(ms)));
  ms += (initialGap / rateDegPerDay) * MS_PER_DAY;
  for (let i = 0; i < 8; i += 1) {
    const diff = wrap180(solarLongitude(new Date(ms)) - targetDeg);
    ms -= (diff / rateDegPerDay) * MS_PER_DAY;
  }
  return new Date(Math.round(ms));
}

const SEASON_KO: Record<'spring' | 'summer' | 'autumn' | 'winter', string> = {
  spring: '봄',
  summer: '여름',
  autumn: '가을',
  winter: '겨울',
};

/** 북반구 기준 계절과 다음 분점·지점. 황경 0/90/180/270도를 경계로 삼는다. */
export function seasonInfo(date: Date): {
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  seasonKo: string;
  nextEvent: 'equinox' | 'solstice';
  nextEventDate: Date;
} {
  const lambda = solarLongitude(date);
  const quadrant = Math.floor(lambda / 90) % 4;
  const seasons = ['spring', 'summer', 'autumn', 'winter'] as const;
  const season = seasons[quadrant];
  const target = ((quadrant + 1) * 90) % 360;
  const nextEvent: 'equinox' | 'solstice' = target % 180 === 0 ? 'equinox' : 'solstice';
  return {
    season,
    seasonKo: SEASON_KO[season],
    nextEvent,
    nextEventDate: solveSolarLongitude(date, target),
  };
}
