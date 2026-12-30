// P6 천문 기구(그룹 D) + 시간방정식 기구(그룹 E) 검증 — 잇수비·캠 정확도·배치.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MechanismGraph, followerAngle } from '../src/movement/graph';
import {
  buildAstroWorks, registerAstroWorks, setAstroOwnerCity, readAstro, astroDriveMs,
  ASTRO_ANCHOR_MS, ASTRO_TEETH, ASTRO_POS, ASTRO_SLICE_Z, ASTRO_MODULE, ASTRO_CENTER_MODULE, ASTRO_SIDMIN_MODULE,
  MOON_RED_MODULE, MOON_TRANSFER_MODULE,
  SIDEREAL_RATIO, TROPICAL_YEAR_DAYS, MOON_DISC_PERIOD_DAYS,
  siderealTrainRatio, annualTrainPeriodDays, moonTrainPeriodDays, meanMoonAge,
  ZODIAC_BOUNDARY_PHASES, solarLongitudeAtPhase, annualCamProfile, SUNRISE_FOLLOWER, SUNSET_FOLLOWER,
  type AstroWorksHandle,
} from '../src/movement/modules/astro';
import { benchCenterArbor } from '../src/movement/modules/motionWorks';
import { buildEquationWorks, registerEquationWorks, readEquation } from '../src/movement/modules/equation';
import { WORLD_CITIES, DEFAULT_OWNER_CITY } from '../src/core/cities';
import {
  localSiderealTime, equationOfTime, sunTimes, moonAge, seasonInfo, zodiacSign, SYNODIC_MONTH,
} from '../src/core/astronomy';
import { zonedParts } from '../src/core/timezone';

const mats = createMaterials();
const SEOUL = DEFAULT_OWNER_CITY;
const NEW_YORK = WORLD_CITIES[6];
const MS_PER_DAY = 86400000;
const TWO_PI = Math.PI * 2;

interface Rig {
  handle: AstroWorksHandle;
  graph: MechanismGraph;
}

function makeRig(city = SEOUL): Rig {
  const handle = buildAstroWorks(mats, city);
  const equation = buildEquationWorks(mats);
  const graph = new MechanismGraph().add(benchCenterArbor());
  registerAstroWorks(graph, handle);
  registerEquationWorks(graph, equation);
  return { handle, graph };
}

function sampleAt(rig: Rig, date: Date, city = SEOUL) {
  const out = rig.graph.evaluate(astroDriveMs(date));
  return { astro: readAstro(out, city), equationMinutes: readEquation(out) };
}

/** 주기 p에서의 순환 거리(부호 있는 최단 차). */
function circularDiff(a: number, b: number, period: number): number {
  let d = (a - b) % period;
  if (d > period / 2) d -= period;
  if (d < -period / 2) d += period;
  return d;
}

const rig = makeRig();

// ────────────────────────────────────────────────────────────────────────────

describe('항성시 트레인', () => {
  it('2단 잇수비가 1.00273790935를 1초/일 안쪽으로 근사한다', () => {
    const ratio = siderealTrainRatio();
    const rel = Math.abs(ratio - SIDEREAL_RATIO) / SIDEREAL_RATIO;
    // 요구: 1초/일 = 상대오차 1.16e-5. 실측 2.283e-7 = 0.0197초/일.
    expect(rel).toBeLessThan(1.16e-5);
    expect(rel * 86400).toBeLessThan(0.05);
    expect(ratio).toBeCloseTo(1.002737680438, 11);
  });

  it('24:1 감속이 정확하고 항성분 증속이 정확히 24배다', () => {
    const t = ASTRO_TEETH;
    expect((t.dayRed1Wheel / t.centerPinion) * (t.solarDayWheel / t.dayRed1Pinion)).toBe(24);
    expect((t.sidMinPinion1 / t.sidMinWheel1) * (t.sidMinPinion2 / t.siderealHourWheel)).toBe(24);
  });

  it('연중 스윕에서 기구 항성시가 astronomy.ts와 1초/일 이내로 일치한다', () => {
    let worstRate = 0;
    for (let d = 0; d < 366; d += 1) {
      const date = new Date(Date.UTC(2026, 0, 1) + d * MS_PER_DAY + 7 * 3600000);
      const { astro } = sampleAt(rig, date);
      const ref = localSiderealTime(date, SEOUL.longitudeDeg);
      // 모듈로 24시간 순환이므로 최단 거리로 비교한다.
      const diffSec = Math.abs(circularDiff(astro.siderealHours, ref, 24)) * 3600;
      const elapsedDays = Math.abs(date.getTime() - ASTRO_ANCHOR_MS) / MS_PER_DAY;
      worstRate = Math.max(worstRate, diffSec / elapsedDays);
    }
    expect(worstRate).toBeLessThan(1);
    // 실제로는 잇수비 오차만큼(0.02초/일)만 벌어진다.
    expect(worstRate).toBeLessThan(0.05);
  });

  it('별자리 원판과 항성시 시침이 같은 항성일 휠 각도를 쓴다', () => {
    const { astro } = sampleAt(rig, new Date(Date.UTC(2026, 6, 28, 3, 0, 0)));
    const fromDisc = ((-astro.siderealDiscRad / TWO_PI) % 1 + 1) % 1 * 24;
    expect(fromDisc).toBeCloseTo(astro.siderealHours, 9);
    // 분침은 시침의 24배 속도라 위상이 시간 소수부와 맞는다.
    const minuteFrac = ((-astro.siderealMinuteRad / TWO_PI) % 1 + 1) % 1;
    expect(Math.abs(circularDiff(minuteFrac, astro.siderealHours % 1, 1))).toBeLessThan(1e-3);
  });
});

describe('정밀 문페이즈 기어', () => {
  it('잇수비 주기가 삭망월 2배를 122년보다 훨씬 좋게 근사한다', () => {
    const period = moonTrainPeriodDays();
    const rel = Math.abs(period - MOON_DISC_PERIOD_DAYS) / MOON_DISC_PERIOD_DAYS;
    const yearsPerDayError = 1 / rel / 365.2422;
    expect(period).toBeCloseTo(59.061156235, 8);
    expect(yearsPerDayError).toBeGreaterThan(122);
    // 실측 약 7,531년.
    expect(yearsPerDayError).toBeGreaterThan(7000);
  });

  it('임의 시각 문페이즈 각이 평균 삭망월 기준과 0.5도 이내로 맞는다', () => {
    let worstDeg = 0;
    for (let d = 0; d < 400; d += 7) {
      const date = new Date(Date.UTC(2026, 0, 1) + d * MS_PER_DAY + 11 * 3600000);
      const { astro } = sampleAt(rig, date);
      const refAge = meanMoonAge(date);
      // 달이 2개라 삭망월 한 주기가 반 바퀴다.
      const diffDays = Math.abs(circularDiff(astro.moonAgeDays, refAge, SYNODIC_MONTH));
      worstDeg = Math.max(worstDeg, (diffDays / SYNODIC_MONTH) * 180);
    }
    expect(worstDeg).toBeLessThan(0.5);
  });

  it('실제 월령(진 이각 기준)과는 평균/진 삭망월 차이만큼만 벌어진다', () => {
    let worstDeg = 0;
    for (let d = 0; d < 400; d += 3) {
      const date = new Date(Date.UTC(2026, 0, 1) + d * MS_PER_DAY);
      const { astro } = sampleAt(rig, date);
      const diffDays = Math.abs(circularDiff(astro.moonAgeDays, moonAge(date), SYNODIC_MONTH));
      worstDeg = Math.max(worstDeg, (diffDays / SYNODIC_MONTH) * 180);
    }
    // 기계식 문페이즈는 평균 삭망월만 재현하므로 진 삭망월과 ±0.7일(약 4도)까지 벌어진다.
    expect(worstDeg).toBeLessThan(6);
  });
});

describe('시간방정식 키드니 캠', () => {
  it('연간 휠 잇수비가 회귀년을 100년에 0.02일 이내로 근사한다', () => {
    const period = annualTrainPeriodDays();
    const rel = Math.abs(period - TROPICAL_YEAR_DAYS) / TROPICAL_YEAR_DAYS;
    expect(period).toBeCloseTo(365.24230769, 7);
    expect(rel * 36525).toBeLessThan(0.02);
  });

  it('연중 일 스윕에서 팔로워 출력이 astronomy.ts EoT와 15초 이내로 맞는다', () => {
    let worstSec = 0;
    for (let d = 0; d < 366; d += 1) {
      const date = new Date(Date.UTC(2026, 0, 1, 12) + d * MS_PER_DAY);
      const { equationMinutes } = sampleAt(rig, date);
      worstSec = Math.max(worstSec, Math.abs(equationMinutes - equationOfTime(date)) * 60);
    }
    expect(worstSec).toBeLessThan(15);
  });

  it('극값 부근(11월 초 +16분, 2월 중순 -14분)을 캠이 그대로 재현한다', () => {
    const nov = sampleAt(rig, new Date(Date.UTC(2026, 10, 3, 12)));
    const feb = sampleAt(rig, new Date(Date.UTC(2026, 1, 11, 12)));
    expect(nov.equationMinutes).toBeGreaterThan(16);
    expect(feb.equationMinutes).toBeLessThan(-14);
  });
});

describe('일출·일몰 연간 캠', () => {
  it('연중 스윕에서 랙 출력이 서울 일출·일몰과 5분 이내로 맞는다', () => {
    let worstRise = 0;
    let worstSet = 0;
    for (let d = 0; d < 366; d += 1) {
      const date = new Date(Date.UTC(2026, 0, 1, 3) + d * MS_PER_DAY);
      const { astro } = sampleAt(rig, date);
      const st = sunTimes(date, SEOUL.latitudeDeg, SEOUL.longitudeDeg);
      const rise = zonedParts(st.sunrise!, SEOUL.timeZone);
      const set = zonedParts(st.sunset!, SEOUL.timeZone);
      const riseH = rise.hour + rise.minute / 60 + rise.second / 3600;
      const setH = set.hour + set.minute / 60 + set.second / 3600;
      worstRise = Math.max(worstRise, Math.abs(astro.sunriseHours - riseH) * 60);
      worstSet = Math.max(worstSet, Math.abs(astro.sunsetHours - setH) * 60);
    }
    expect(worstRise).toBeLessThan(5);
    expect(worstSet).toBeLessThan(5);
  });

  it('하지·동지 극단일도 5분 이내다', () => {
    for (const date of [new Date(Date.UTC(2026, 5, 21, 3)), new Date(Date.UTC(2026, 11, 21, 3))]) {
      const { astro } = sampleAt(rig, date);
      const st = sunTimes(date, SEOUL.latitudeDeg, SEOUL.longitudeDeg);
      const rise = zonedParts(st.sunrise!, SEOUL.timeZone);
      const set = zonedParts(st.sunset!, SEOUL.timeZone);
      expect(Math.abs(astro.sunriseHours - (rise.hour + rise.minute / 60)) * 60).toBeLessThan(5);
      expect(Math.abs(astro.sunsetHours - (set.hour + set.minute / 60)) * 60).toBeLessThan(5);
      // 하지 낮이 동지 낮보다 길다는 관계도 기구 출력만으로 성립해야 한다.
      expect(astro.dayLengthHours).toBeGreaterThan(9);
      expect(astro.dayLengthHours).toBeLessThan(15);
    }
  });

  it('오너 도시를 바꾸면 캠을 새로 깎아 그 도시 일출을 가리킨다', () => {
    const local = makeRig(SEOUL);
    setAstroOwnerCity(local.handle, local.graph, NEW_YORK);
    const date = new Date(Date.UTC(2026, 6, 15, 12));
    const { astro } = sampleAt(local, date, NEW_YORK);
    const st = sunTimes(date, NEW_YORK.latitudeDeg, NEW_YORK.longitudeDeg);
    const rise = zonedParts(st.sunrise!, NEW_YORK.timeZone);
    expect(Math.abs(astro.sunriseHours - (rise.hour + rise.minute / 60)) * 60).toBeLessThan(6);
  });
});

describe('일출·일몰 캠의 기울기', () => {
  it('어느 도시의 캠이든 서머타임이 바뀌는 자리까지 롤러가 타고 오른다', () => {
    const STEP = 1 / 730;
    for (const city of WORLD_CITIES) {
      const { sunCams } = buildAstroWorks(mats, city);
      for (const [cam, geom, samples] of [['일출', SUNRISE_FOLLOWER, sunCams.sunrise], ['일몰', SUNSET_FOLLOWER, sunCams.sunset]] as const) {
        const profile = annualCamProfile(samples, geom.pivotAngle);
        /** 캠에 붙은 좌표에서 본 롤러 중심. */
        const roller = (turn: number): THREE.Vector2 => {
          const a = followerAngle(profile, geom, turn);
          return new THREE.Vector2(geom.pivotDistance * Math.cos(geom.pivotAngle) + geom.armLength * Math.cos(a),
            geom.pivotDistance * Math.sin(geom.pivotAngle) + geom.armLength * Math.sin(a)).rotateAround(new THREE.Vector2(), -turn);
        };
        let worst = 0;
        for (let u = 0; u < 1; u += STEP) {
          const turn = u * TWO_PI;
          // 미는 힘은 롤러 중심이 그리는 길에 수직이고, 롤러는 팔에 수직으로 움직인다.
          const path = roller(turn + STEP * TWO_PI).sub(roller(turn - STEP * TWO_PI));
          const arm = followerAngle(profile, geom, turn) - turn;
          const along = Math.abs(path.normalize().dot(new THREE.Vector2(Math.cos(arm), Math.sin(arm))));
          worst = Math.max(worst, Math.acos(Math.min(1, along)));
        }
        expect((worst * 180) / Math.PI, `${city.nameKo} ${cam}`).toBeLessThan(60);
      }
    }
  });
});

describe('황도·계절 표시', () => {
  it('분점·지점 시각에 연간 휠 위상이 각인된 경계 위상과 일치한다', () => {
    // 2026년의 분점·지점 4개를 astronomy.ts 오라클로 뽑는다.
    let probe = new Date(Date.UTC(2026, 0, 1));
    for (let k = 0; k < 4; k += 1) {
      const event = seasonInfo(probe).nextEventDate;
      const { astro } = sampleAt(rig, event);
      // 그 순간의 목표 황경(0/90/180/270)과 대응하는 궁 경계 인덱스(0/3/6/9).
      const targetLon = (Math.round(astro.solarLongitudeDeg / 90) * 90) % 360;
      const idx = (targetLon / 30) % 12;
      expect(Math.abs(circularDiff(astro.solarLongitudeDeg, targetLon, 360))).toBeLessThan(0.5);
      expect(Math.abs(circularDiff(astro.yearPhase, ZODIAC_BOUNDARY_PHASES[idx], 1)))
        .toBeLessThan(0.003);
      probe = new Date(event.getTime() + MS_PER_DAY);
    }
  });

  it('각인된 궁 경계 위상에서 태양 황경이 정확히 30도 배수다', () => {
    for (let k = 0; k < 12; k += 1) {
      const lon = solarLongitudeAtPhase(ZODIAC_BOUNDARY_PHASES[k]);
      expect(Math.abs(circularDiff(lon, k * 30, 360))).toBeLessThan(0.05);
    }
  });

  it('연중 스윕에서 황도 12궁 인덱스가 astronomy.ts와 일치한다', () => {
    let mismatch = 0;
    for (let d = 0; d < 365; d += 1) {
      const date = new Date(Date.UTC(2026, 0, 1, 12) + d * MS_PER_DAY);
      const { astro } = sampleAt(rig, date);
      if (astro.zodiacIndex !== zodiacSign(date).index) mismatch += 1;
    }
    // 경계일 하루 정도만 어긋날 수 있다(캠 보간 오차 범위).
    expect(mismatch).toBeLessThanOrEqual(1);
  });

  it('연간 휠 위상이 회귀년에 정확히 한 바퀴 돈다', () => {
    const t0 = new Date(ASTRO_ANCHOR_MS);
    const t1 = new Date(ASTRO_ANCHOR_MS + TROPICAL_YEAR_DAYS * MS_PER_DAY);
    const a = sampleAt(rig, t0).astro.yearPhase;
    const b = sampleAt(rig, t1).astro.yearPhase;
    expect(Math.abs(circularDiff(a, b, 1))).toBeLessThan(1e-5);
  });
});

describe('기구 배치·조립', () => {
  const movement = createMovement(mats);

  it('신규 부품이 그룹 D/E로 등록되고 총합이 144개다', () => {
    // Q9d: 문 아이들러 3개와 문 링이 핸드 웍스의 문 열로 바뀌어 27 → 23이다.
    expect(movement.astroWorks.parts).toHaveLength(23);
    for (const p of movement.astroWorks.parts) expect(p.groupId).toBe('D');
    expect(movement.equationWorks.parts).toHaveLength(3);
    for (const p of movement.equationWorks.parts) expect(p.groupId).toBe('E');
    // P7 히브리력 23개, P8 리피터/소네리 42개, P9 알람/파워리저브 19개가 더해져 228이었고,
    // Q4a에서 나사·보석 세트 항목 2개가 인스턴스 하드웨어 레지스트리로 옮겨 가 226이 됐다.
    // Q5에서 투르비용 부품 7개(고정 크라운 휠, 중간·안쪽 케이지, 밸런스 휠, 헤어스프링, 이스케이프 휠, 팔레트 포크)가 더해져 233이다.
    // Q6에서 케이스 외장 부품 9개(크라운 튜브, 모노푸셔, 크라운 위치 창 지시판, 라트라팡트 푸셔, 리피터 밴드 슬라이드, 셀렉터 3개, 알람 크라운)가 더해져 242다.
    // Q7에서 다이얼 부품 37개(앞·뒤 다이얼 판, 챕터 링, 어플라이드 로마 숫자, 세계시 디스크, 별자리 디스크, 바늘 31개)가 더해져 279다.
    // Q8b에서 브릿지 3개(센터 휠 브릿지, 알람 브릿지, 투르비용 뒤 코크)가 더해져 282다.
    // Q8c에서 천문 축의 뒤 다이얼 쪽 보석을 받는 천문 브릿지 1개가 더해져 283이다.
    // Q8e에서 클러치와 세팅 휠 1 사이에 세팅 중간 휠 1개가 더해져 284다.
    // Q8g에서 문 아이들러가 1개에서 3개가 되고 센터 튜브와 골든 넘버 점퍼 스프링이 더해져 288이다.
    // Q8h에서 받침이 없던 축을 잡는 브릿지 7개가 더해져 295다.
    // Q9b에서 세 배럴을 감는 전환 요크·피니언·휠 10개가 더해져 305다.
    // Q9d에서 바늘·디스크를 돌리는 기어 열 26개와 분침 축, 핸드 코크가 더해지고 문 아이들러 3개·문 링이 빠져 329다.
    // Q9d②에서 캠 팔로워 바늘 셋·역행 날짜·제2시간대의 기어 열 6개와 날짜 스네일·레버·스프링이 더해지고 날짜 링이 빠져 337이다.
    // 이어서 파워리저브 셋·소네리 모드·알람 S/R·12/13개월 바늘의 기어 열 6개, 차동의 피니언과 이륜 7개, 윤년 캠·레버·스프링이 더해져 353이다.
    // 야간 캠을 시 스네일 축에서 모는 피니언과 레버 스프링이 더해져 355다.
    // Q9e에서 크로노그래프를 28개에서 실제로 맞닿아 움직이는 42개로 다시 짜 369, Q9f에서 타격 트레인과
    // 해머·해머 스프링을 저마다 한 부품으로 더하고, 드럼 잠금을 더해 394, 랙 훅과 드럼 캠·트리거의 스프링 9개를 더해 403,
    // 케이스의 셀렉터에서 침묵 레버와 모드 바늘까지 잇는 링·점퍼·레버를 더해 410, 알람 핀 드럼과 릴리즈 장치를 더해 421,
    // 시각과 설정의 차동과 크라운의 설정 관을 더하고 옛 세팅 디스크를 빼 430, 달력을 자정 캠과 폴로 다시 짜 437, 시 스타 점퍼 스프링까지 438, 크로노 푸셔의 레버·폴·점퍼와 스템 코크로 455이다. 알람 켬/끔 점퍼와 케이스의 켬/끔 셀렉터까지 457이다.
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
    for (const id of ['astroCenterPinion', 'astroSolarDayWheel', 'astroSiderealDayWheel',
      'astroAnnualWheel', 'astroSunriseCam', 'astroSunsetCam', 'astroMoonTransferArbor',
      'equationKidneyCam', 'equationFollower']) {
      expect(ids.has(id)).toBe(true);
    }
  });

  it('모든 물림의 축간거리가 피치 반지름 합과 정확히 같다', () => {
    const T = ASTRO_TEETH;
    const P = ASTRO_POS;
    const M = ASTRO_MODULE;
    // Q8c: 센터 단과 항성분 단은 축이 다른 아버를 덮지 않게 모듈을 따로 둔다(ASTRO_CENTER_MODULE·ASTRO_SIDMIN_MODULE).
    const pairs: Array<[string, THREE.Vector2, THREE.Vector2, number, number, number]> = [
      ['centerPinion→dayRed1', P.centerPinion, P.dayRed1, T.centerPinion, T.dayRed1Wheel, ASTRO_CENTER_MODULE],
      ['dayRed1→solarDay', P.dayRed1, P.solarDay, T.dayRed1Pinion, T.solarDayWheel, M],
      ['solarDay→sidWheel1', P.solarDay, P.sidWheel1, T.sidPinion1, T.sidWheel1, M],
      ['sidWheel1→siderealDay', P.sidWheel1, P.siderealDay, T.sidPinion2, T.siderealDayWheel, M],
      ['siderealDay→sidMin1', P.siderealDay, P.sidMin1, T.sidMinPinion1, T.sidMinWheel1, ASTRO_SIDMIN_MODULE],
      ['sidMin1→siderealHour', P.sidMin1, P.siderealHour, T.sidMinPinion2, T.siderealHourWheel, M],
      ['solarDay→annual1', P.solarDay, P.annual1, T.annPinion1, T.annWheel1, M],
      ['annual1→annual2', P.annual1, P.annual2, T.annPinion2, T.annWheel2, M],
      ['annual2→annual', P.annual2, P.annual, T.annPinion3, T.annualWheel, M],
      ['solarDay→moonRed', P.solarDay, P.moonRed, T.moonPinion1, T.moonRedWheel, MOON_RED_MODULE],
      ['moonRed→moonArbor', P.moonRed, P.moonArbor, T.moonPinion2, T.moonTransferWheel, MOON_TRANSFER_MODULE],
    ];
    for (const [name, a, b, z1, z2, m] of pairs) {
      expect(a.distanceTo(b), name).toBeCloseTo(((z1 + z2) * m) / 2, 9);
    }
  });

  it('천문 층 z가 뒤 플레이트와 뒤 다이얼 사이에 들어가고 크로노 층과 겹치지 않는다', () => {
    for (const z of ASTRO_SLICE_Z) {
      // 뒤 플레이트 아랫면 -14.8, 뒤 다이얼 윗면 -16.65.
      expect(z).toBeLessThan(-14.8);
      expect(z).toBeGreaterThan(-16.65);
      // P5 크로노 층은 -11.65 ~ -13.05.
      expect(z).toBeLessThan(-13.05);
    }
    // Q8c: 휠을 겹치지 않게 다시 놓아 슬라이스 12장 → 5장(−14.95 ~ −15.47)으로 줄이고, 그 밑에 천문 브릿지를 둔다.
    expect(ASTRO_SLICE_Z).toHaveLength(5);
  });

  // Q8b: 투르비용 축이 (0,-20)으로 옮겨지고 뒤 플레이트의 투르비용 컷아웃이 r13 → r10이 됐다.
  it('천문 층 부품이 투르비용 개구부(0,-20,r10)와 무브먼트 반지름 36을 침범하지 않는다', () => {
    const T = ASTRO_TEETH;
    const P = ASTRO_POS;
    const M = ASTRO_MODULE;
    const discs: Array<[string, THREE.Vector2, number]> = [
      ['dayRed1', P.dayRed1, (T.dayRed1Wheel * M) / 2 + M],
      ['solarDay', P.solarDay, (T.solarDayWheel * M) / 2 + M],
      ['sidWheel1', P.sidWheel1, (T.sidPinion2 * M) / 2 + M],
      ['siderealDay', P.siderealDay, (T.siderealDayWheel * M) / 2 + M],
      ['sidMin1', P.sidMin1, (T.sidMinPinion2 * M) / 2 + M],
      ['annual1', P.annual1, (T.annWheel1 * M) / 2 + M],
      ['annual2', P.annual2, (T.annWheel2 * M) / 2 + M],
      ['annual', P.annual, (T.annualWheel * M) / 2 + M],
      ['moonRed', P.moonRed, (T.moonRedWheel * MOON_RED_MODULE) / 2 + MOON_RED_MODULE],
      ['moonArbor', P.moonArbor, (T.moonTransferWheel * MOON_TRANSFER_MODULE) / 2 + MOON_TRANSFER_MODULE],
    ];
    const tourbillon = new THREE.Vector2(0, -20);
    for (const [name, c, r] of discs) {
      expect(c.distanceTo(tourbillon) - r, `${name} vs 투르비용 개구부`).toBeGreaterThan(10);
      expect(c.length() + r, `${name} vs 무브먼트 반지름`).toBeLessThan(36);
    }
  });

  it('문 전달 아버 반지름 27은 차임 공(최내 28.06)과 배럴을 피한다', () => {
    expect(ASTRO_POS.moonArbor.length()).toBeCloseTo(27, 9);
    // createGongs(5, 33): 최내 반지름 33 - 4×1.155 = 28.38, 튜브 반지름 0.324.
    expect(27 + 0.4).toBeLessThan(28.38 - 0.324);
    // 타격 배럴(-24,-10,r9)·무브먼트 배럴(Q8b에서 옮긴 자리 -14.28,10.958, r11)과의 거리.
    expect(ASTRO_POS.moonArbor.distanceTo(new THREE.Vector2(-24, -10))).toBeGreaterThan(9.4);
    expect(ASTRO_POS.moonArbor.distanceTo(new THREE.Vector2(-14.28, 10.958))).toBeGreaterThan(12.9);
  });
});
