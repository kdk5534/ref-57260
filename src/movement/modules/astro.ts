// 항성시 트레인·정밀 문페이즈 기어·연간 캠(일출/일몰)·황도 계절 표시를 담당하는 천문 기구 모듈(그룹 D).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  createFlatPartGeometry, arcLineTo, camGeometry, defaultChamfer, PIVOT_EYE_RADIUS, PIVOT_HOLE_RADIUS,
  BLADE_WIDTH, SPRING_FOOT_RADIUS, SPRING_PIN_HOLE,
} from '../../geometry/flatPart';
import { ARBOR_BODY_RATIO, ARBOR_FIT_CLEARANCE } from '../../geometry/hardware';
import { bridgeFaceOffset } from '../../geometry/parts';
import { jewelSeatZ } from '../hardware';
import {
  MechanismGraph, SlipNode, GearNode, CamFollowerNode, meshedAngle, CENTER_ARBOR_ID, followerAngle, camRadiusFromFollower, followerEnvelopeProfile, SolvedLeverNode,
  type CamProfile, type FollowerGeometry,
} from '../graph';
import type { PartEntry } from '../assembly';
import { WorldCity } from '../../core/cities';
import { zonedParts } from '../../core/timezone';
import {
  localSiderealTime, equationOfTime, sunTimes, solarLongitude, moonAge, SYNODIC_MONTH,
} from '../../core/astronomy';
import {
  arborJewels, arborBore, pivotScrews, springPins, BACK_PLATE_OUTER_Z, type HardwareSpec,
} from './hardware';
import { direction, type Pt } from './planarContact';
import { sideSpring, sideSpringSwing } from './sideSpring';

const TWO_PI = Math.PI * 2;
const MS_PER_DAY = 86400000;

// ────────────────────────────────────────────────────────────────────────────
// 1. 시간 기준과 목표 주기
// ────────────────────────────────────────────────────────────────────────────

/**
 * 천문 센터 피니언이 0도에 서는 시각(에폭 ms). 2020-01-01T00:00:00Z.
 * 캠과 바늘을 이 시각에 맞춰 끼운다고 보고 모든 마운트 각을 여기서 유도한다.
 */
export const ASTRO_ANCHOR_MS = Date.UTC(2020, 0, 1, 0, 0, 0);

/** 회귀년(일). 연간 휠은 달력이 아니라 이 주기를 따른다 — 캠은 태양 위치의 함수이기 때문이다. */
export const TROPICAL_YEAR_DAYS = 365.2422;

/** 평균태양시 대비 항성시 비율(1 항성일 = 1/이 값 평균태양일). */
export const SIDEREAL_RATIO = 1.00273790935;

/** 문 디스크 1회전 일수. 달이 2개라 삭망월 2회분이다. */
export const MOON_DISC_PERIOD_DAYS = 2 * SYNODIC_MONTH;

/** 평균 삭(신월) 기준 시각(ms). Meeus 49장 평균 삭 JDE 2451550.09766 → 2000-01-06T14:20:38Z. */
const MEAN_NEW_MOON_MS = Date.UTC(2000, 0, 6, 14, 20, 38);

/** 앵커에서 UTC로 흐른 시간(ms). 천문 센터 피니언은 이 시간만큼 돌아 있어야 한다. */
export function astroDriveMs(now: Date): number {
  return now.getTime() - ASTRO_ANCHOR_MS;
}

/** 평균 삭망월 기준 월령(일). 기구가 실제로 재현하는 값이라 테스트 오라클로 쓴다. */
export function meanMoonAge(now: Date): number {
  const days = (now.getTime() - MEAN_NEW_MOON_MS) / MS_PER_DAY;
  return ((days % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 잇수 (탐색 근거는 context-notes.md P6 절)
// ────────────────────────────────────────────────────────────────────────────

/**
 * 잇수표.
 * - `dayRed*`: 센터 아버(1시간 1회전)에서 24:1 감속 → 평균태양일 휠. (15/90)×(15/60) = 1/24 정확.
 * - `sid*`: 평균태양일 휠 → 항성일 휠. **51/49 × 79/82 = 1.002737680438**,
 *   목표 1.00273790935 대비 상대오차 2.283e-7 = **0.0197초/일** (요구 1초/일의 1/50).
 *   2단 물림·잇수 15~135 전수 탐색에서 최소 오차 조합이다.
 * - `sidMin*`: 항성일 휠 → 항성시 휠 ×24 (60/15 × 90/15 = 4×6). 분침용.
 * - `ann*`: 평균태양일 휠 → 연간 휠 3단 감속. **12/89 × 13/97 × 15/99 = 1/365.24230769**,
 *   회귀년 365.2422일 대비 상대오차 2.949e-7 → 100년에 0.011일.
 * - `moon*`: 평균태양일 휠 → 문 전달 아버 2단. 여기에 핸드 웍스 문페이즈 열의 23/30(MOON_DISC_RATIO)이 이어져
 *   **(123/14)(67/13)(30/23) = 59.061156235일/회전**, 삭망월 2배 59.061177706일 대비
 *   상대오차 3.635e-7 → **1일 오차까지 약 7,531년**.
 */
export const ASTRO_TEETH = {
  centerPinion: 15,
  dayRed1Wheel: 90,
  dayRed1Pinion: 15,
  solarDayWheel: 60,

  sidPinion1: 51,
  sidWheel1: 49,
  sidPinion2: 79,
  siderealDayWheel: 82,

  sidMinPinion1: 60,
  sidMinWheel1: 15,
  sidMinPinion2: 90,
  siderealHourWheel: 15,

  annPinion1: 12,
  annWheel1: 89,
  annPinion2: 13,
  annWheel2: 97,
  annPinion3: 15,
  annualWheel: 99,

  moonPinion1: 14,
  moonRedWheel: 123,
  moonPinion2: 13,
  moonTransferWheel: 67,
} as const;

/** 항성시 트레인 잇수비(평균태양일 휠 1회전당 항성일 휠 회전수). */
export function siderealTrainRatio(): number {
  const t = ASTRO_TEETH;
  return (t.sidPinion1 / t.sidWheel1) * (t.sidPinion2 / t.siderealDayWheel);
}

/** 연간 휠 1회전 일수(평균태양일 휠 기준 감속비). */
export function annualTrainPeriodDays(): number {
  const t = ASTRO_TEETH;
  return (t.annWheel1 / t.annPinion1) * (t.annWheel2 / t.annPinion2)
    * (t.annualWheel / t.annPinion3);
}

/** 문 전달 아버 1회전에 문 디스크가 도는 바퀴 수. 핸드 웍스 문페이즈 열(handWorks.ts)의 (23/15) × (20/40)이다. */
export const MOON_DISC_RATIO = 23 / 30;

/** 문 디스크 1회전 일수(기구 잇수비). */
export function moonTrainPeriodDays(): number {
  const t = ASTRO_TEETH;
  return (t.moonRedWheel / t.moonPinion1) * (t.moonTransferWheel / t.moonPinion2) / MOON_DISC_RATIO;
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 배치 (근거는 context-notes.md P6 절)
// ────────────────────────────────────────────────────────────────────────────

/**
 * 뒷면 천문 층 z 슬라이스(mm). 뒤 플레이트 바깥 면 −14.8과 천문 브릿지 윗면 −15.55 사이의 5장이다(Q8c).
 * 축마다 위 보석은 뒤 플레이트 바깥 면에, 아래 보석은 천문 브릿지 바깥(다이얼 쪽) 면에 박힌다.
 * 슬라이스 0 윗면(−14.90)은 뒤 플레이트 보석 돌출(−14.88) 밑, 슬라이스 4 밑면(−15.52)은 브릿지 윗면 위다.
 */
export const ASTRO_SLICE_Z: readonly number[] =
  Array.from({ length: 5 }, (_, i) => -14.95 - 0.13 * i);
/** 천문 층 부품 두께(mm). */
export const ASTRO_THICKNESS = 0.1;
/** 천문 브릿지 두께와 중심 z(assembly.ts의 브릿지 정의가 쓴다). 윗면이 슬라이스 4 밑면에서 0.03 떨어진 −15.55다. */
export const ASTRO_BRIDGE_THICKNESS = 0.5;
export const ASTRO_BRIDGE_Z = -15.55 - bridgeFaceOffset(ASTRO_BRIDGE_THICKNESS);
/** 천문 브릿지 바깥(다이얼 쪽) 면 z. */
export const ASTRO_BRIDGE_FACE_Z = ASTRO_BRIDGE_Z - bridgeFaceOffset(ASTRO_BRIDGE_THICKNESS);
/** 천문 축 보석 반지름(mm). 위 보석 돌출(0.08)이 슬라이스 0 윗면 밑으로 내려오지 않는 크기다. */
export const ASTRO_JEWEL_RADIUS = 0.8;
/** 천문 축 위·아래 보석 중심 z. 뒤 플레이트와 천문 브릿지의 보석 자리(jewelSeatZ)다. */
export const ASTRO_TOP_JEWEL_Z = jewelSeatZ(BACK_PLATE_OUTER_Z, -1, ASTRO_JEWEL_RADIUS);
export const ASTRO_BOTTOM_JEWEL_Z = jewelSeatZ(ASTRO_BRIDGE_FACE_Z, -1, ASTRO_JEWEL_RADIUS);
/** 천문 층 아버(뒤 플레이트 보석 ~ 천문 브릿지 보석)에 끼우는 휠·피니언·캠의 보어 반지름. */
export const ASTRO_ARBOR_BORE = arborBore({
  r: ASTRO_JEWEL_RADIUS, span: ASTRO_TOP_JEWEL_Z - ASTRO_BOTTOM_JEWEL_Z,
});

function v2(x: number, y: number): THREE.Vector2 {
  return new THREE.Vector2(x, y);
}

function step(from: THREE.Vector2, deg: number, distance: number): THREE.Vector2 {
  const a = (deg * Math.PI) / 180;
  return v2(from.x + distance * Math.cos(a), from.y + distance * Math.sin(a));
}

/** 두 원의 교점. sign이 법선 방향을 고른다(perpetualCalendar와 같은 규약). */
function circleIntersection(
  c1: THREE.Vector2, r1: number, c2: THREE.Vector2, r2: number, sign: 1 | -1,
): THREE.Vector2 {
  const d = c1.distanceTo(c2);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const ux = (c2.x - c1.x) / d;
  const uy = (c2.y - c1.y) / d;
  return v2(c1.x + a * ux + sign * h * uy, c1.y + a * uy - sign * h * ux);
}

/** 천문 층 공통 모듈(mm). 축간거리는 전부 (z1+z2)×모듈/2로 유도한다. */
export const ASTRO_MODULE = 0.2;
/**
 * 센터 피니언(15) → 24시간 감속 휠(90) 단 모듈(mm). 감속 휠 이끝(6.9)이 평균태양일 축 아버를 덮지 않게 줄였다(Q8c).
 */
export const ASTRO_CENTER_MODULE = 0.15;
/**
 * 항성일 축 60날 → 항성분 중간 휠 15날 단 모듈(mm). 축간거리를 10.1로 벌려 82날 항성일 휠과 90날 항성분 휠이
 * 서로의 아버를 덮지 않게 했다(Q8c).
 */
export const ASTRO_SIDMIN_MODULE = 0.27;
/** 문페이즈 감속단 모듈(mm). 큰 휠이 무브먼트 반지름 36을 넘지 않게 낮췄다. */
export const MOON_RED_MODULE = 0.13;
/** 문 전달단 모듈(mm). 축간거리 8.8로 123날 감속 휠 이끝(8.1)이 문 전달 아버를 덮지 않는다(Q8c, 0.15에서 키움). */
export const MOON_TRANSFER_MODULE = 0.22;

function cd(z1: number, z2: number, m: number): number {
  return ((z1 + z2) * m) / 2;
}

const T = ASTRO_TEETH;

// 방위각(도)은 Q8c 재배치값이다: 어느 휠도 다른 축의 아버(몸통 + 0.11)를 덮지 않고, 보석이 뒤 플레이트 창에 걸리지 않으며,
// 슬라이스 5장에 다 들어가는 배치를 탐색해 골랐다(context-notes.md Q8c·Q8d 절).
const P_CENTER = v2(0, 0);
const P_DAYRED = step(P_CENTER, 135, cd(T.centerPinion, T.dayRed1Wheel, ASTRO_CENTER_MODULE));
const P_SOLARDAY = step(P_DAYRED, 175, cd(T.dayRed1Pinion, T.solarDayWheel, ASTRO_MODULE));
const P_SIDWHEEL1 = step(P_SOLARDAY, -65, cd(T.sidPinion1, T.sidWheel1, ASTRO_MODULE));
const P_SIDDAY = step(P_SIDWHEEL1, 15, cd(T.sidPinion2, T.siderealDayWheel, ASTRO_MODULE));
const P_SIDMIN1 = step(P_SIDDAY, -10, cd(T.sidMinPinion1, T.sidMinWheel1, ASTRO_SIDMIN_MODULE));
const P_SIDHOUR = step(P_SIDMIN1, 100, cd(T.sidMinPinion2, T.siderealHourWheel, ASTRO_MODULE));
const P_ANN1 = step(P_SOLARDAY, 105, cd(T.annPinion1, T.annWheel1, ASTRO_MODULE));
const P_ANN2 = step(P_ANN1, 5, cd(T.annPinion2, T.annWheel2, ASTRO_MODULE));
const P_ANNUAL = step(P_ANN2, 15, cd(T.annPinion3, T.annualWheel, ASTRO_MODULE));

/**
 * 문페이즈 전달 아버 위치. 반지름 27은 공(최내 28.06)·배럴·브릿지를 모두 피하는 수직 통로다.
 * 아버는 천문 브릿지 보석에서 뒤 플레이트 구멍을 지나, 앞 플레이트의 구멍이 잡는 다이얼 밑 끝까지 한 줄이다.
 */
const P_MOON_ARBOR = v2(-27, 0);
const P_MOONRED = circleIntersection(
  P_SOLARDAY, cd(T.moonPinion1, T.moonRedWheel, MOON_RED_MODULE),
  P_MOON_ARBOR, cd(T.moonPinion2, T.moonTransferWheel, MOON_TRANSFER_MODULE), -1,
);

/** 일출·일몰 캠과 팔로워가 놓이는 슬라이스(시간방정식 키드니 캠은 equation.ts의 0). */
const SUNRISE_SLICE = 2;
const SUNSET_SLICE = 4;
/** 천문 브릿지 PartEntry id(assembly.ts가 이 id로 브릿지를 만든다). */
export const ASTRO_BRIDGE_ID = 'astroBridge';

/** 캠 팔로워 공통 기하(mm). 캠 중심에서 13, 팔 8, 롤러 0.6. */
const FOLLOWER_PIVOT_DISTANCE = 13;
const FOLLOWER_ARM = 8;
const FOLLOWER_ROLLER = 0.6;

function followerGeometry(pivotDeg: number): FollowerGeometry {
  return {
    pivotDistance: FOLLOWER_PIVOT_DISTANCE,
    pivotAngle: (pivotDeg * Math.PI) / 180,
    armLength: FOLLOWER_ARM,
    rollerRadius: FOLLOWER_ROLLER,
  };
}

/**
 * 일출 캠 팔로워(연간 휠 중심 기준 −30도). 60도·30도면 꼬리 끝(피벗에서 바깥쪽으로 약 5.6)이 케이스 밴드
 * 레지(반지름 35.3, |z| 14.85~15.4)를 넘어 Q8c에서 돌렸다. −30도에서 한 해 최대 반지름은 30.41이다.
 */
export const SUNRISE_FOLLOWER = followerGeometry(-30);
/** 일몰 캠 팔로워(225도). 맨 아래 슬라이스라 위쪽 휠들에 막히지 않고, 아버가 천문 브릿지에서만 받쳐진다(Q9d). */
export const SUNSET_FOLLOWER = followerGeometry(225);
/** 시간방정식 키드니 캠 팔로워(−60도) — equation.ts가 쓴다. */
export const EQUATION_FOLLOWER = followerGeometry(-60);

/** 부품 중심 좌표(mm). */
export const ASTRO_POS = {
  centerPinion: P_CENTER,
  dayRed1: P_DAYRED,
  solarDay: P_SOLARDAY,
  sidWheel1: P_SIDWHEEL1,
  siderealDay: P_SIDDAY,
  sidMin1: P_SIDMIN1,
  siderealHour: P_SIDHOUR,
  annual1: P_ANN1,
  annual2: P_ANN2,
  /** 연간 휠 아버. 일출·일몰 캠과 키드니 캠이 모두 여기에 동축으로 얹힌다. */
  annual: P_ANNUAL,
  moonRed: P_MOONRED,
  moonArbor: P_MOON_ARBOR,
  sunriseFollower: step(P_ANNUAL, -30, FOLLOWER_PIVOT_DISTANCE),
  sunsetFollower: step(P_ANNUAL, 225, FOLLOWER_PIVOT_DISTANCE),
  equationFollower: step(P_ANNUAL, -60, FOLLOWER_PIVOT_DISTANCE),
} as const;

/** 슬라이스 인덱스(0-based)로 z를 준다. */
export function astroZ(slice: number): number {
  return ASTRO_SLICE_Z[slice];
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 기어 체인 위상(구동 0에서의 각도) — 캠 프로파일 원점과 바늘 마운트 오프셋에 쓴다
// ────────────────────────────────────────────────────────────────────────────

function theta(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

const TH = {
  centerToDayRed: theta(P_CENTER, P_DAYRED),
  dayRedToSolar: theta(P_DAYRED, P_SOLARDAY),
  solarToSid1: theta(P_SOLARDAY, P_SIDWHEEL1),
  sid1ToSidDay: theta(P_SIDWHEEL1, P_SIDDAY),
  sidDayToMin1: theta(P_SIDDAY, P_SIDMIN1),
  min1ToSidHour: theta(P_SIDMIN1, P_SIDHOUR),
  solarToAnn1: theta(P_SOLARDAY, P_ANN1),
  ann1ToAnn2: theta(P_ANN1, P_ANN2),
  ann2ToAnnual: theta(P_ANN2, P_ANNUAL),
  solarToMoonRed: theta(P_SOLARDAY, P_MOONRED),
  moonRedToArbor: theta(P_MOONRED, P_MOON_ARBOR),
} as const;

const A0_DAYRED = meshedAngle(0, T.centerPinion, T.dayRed1Wheel, TH.centerToDayRed);
const A0_SOLARDAY = meshedAngle(A0_DAYRED, T.dayRed1Pinion, T.solarDayWheel, TH.dayRedToSolar);
const A0_SIDWHEEL1 = meshedAngle(A0_SOLARDAY, T.sidPinion1, T.sidWheel1, TH.solarToSid1);
/** 구동 0에서의 항성일 휠 각도. 별자리 원판 마운트 오프셋의 기준이다. */
export const A0_SIDEREAL_DAY = meshedAngle(
  A0_SIDWHEEL1, T.sidPinion2, T.siderealDayWheel, TH.sid1ToSidDay,
);
const A0_SIDMIN1 = meshedAngle(A0_SIDEREAL_DAY, T.sidMinPinion1, T.sidMinWheel1, TH.sidDayToMin1);
/** 구동 0에서의 항성시 휠 각도. */
export const A0_SIDEREAL_HOUR = meshedAngle(
  A0_SIDMIN1, T.sidMinPinion2, T.siderealHourWheel, TH.min1ToSidHour,
);
const A0_ANN1 = meshedAngle(A0_SOLARDAY, T.annPinion1, T.annWheel1, TH.solarToAnn1);
const A0_ANN2 = meshedAngle(A0_ANN1, T.annPinion2, T.annWheel2, TH.ann1ToAnn2);
/** 구동 0에서의 연간 휠 각도. 캠 프로파일 원점이 여기서 나온다. */
export const A0_ANNUAL = meshedAngle(A0_ANN2, T.annPinion3, T.annualWheel, TH.ann2ToAnnual);
const A0_MOONRED = meshedAngle(A0_SOLARDAY, T.moonPinion1, T.moonRedWheel, TH.solarToMoonRed);
const A0_MOONARBOR = meshedAngle(A0_MOONRED, T.moonPinion2, T.moonTransferWheel, TH.moonRedToArbor);

// ────────────────────────────────────────────────────────────────────────────
// 5. 연간 캠 프로파일 굽기 (365 샘플 · 선형보간)
// ────────────────────────────────────────────────────────────────────────────

/** 연간 캠 샘플 수. */
export const ANNUAL_SAMPLES = 365;
/** 캠 기준 반지름(mm). */
export const CAM_BASE_RADIUS = 7.0;
/** 팔로워 아버에서 바늘 관까지의 증속비. 핸드 웍스의 시간방정식·일출·일몰 열이 모두 이 비로 이어진다. */
export const FOLLOWER_HAND_RATIO = 6;
/** 일출·일몰 바늘이 한 시간에 도는 각(rad). 24시간 눈금이다. */
const SUN_HAND_RAD_PER_HOUR = TWO_PI / 24;
/**
 * 팔로워가 캠 기준 반지름에 설 때의 시각(시). 어느 도시든 일출은 4.3~10.3시, 일몰은 15.7~23.7시라 레버가 이 자리에서
 * ±10.5° 안에 머문다. 기준이 도시와 상관없으므로 도시를 바꿔도 캠만 갈아 끼우고 바늘은 그대로 둔다.
 */
const SUNRISE_REF_HOUR = 7;
const SUNSET_REF_HOUR = 19.5;

/** i번째 샘플의 시각(회귀년을 365등분). */
export function annualSampleDate(index: number): Date {
  return new Date(ASTRO_ANCHOR_MS + (index / ANNUAL_SAMPLES) * TROPICAL_YEAR_DAYS * MS_PER_DAY);
}

/** 0~1 위상에서 샘플 배열을 선형보간한다(랩어라운드). */
function sampleAt(samples: readonly number[], phase01: number): number {
  const n = samples.length;
  let x = phase01 * n;
  x = ((x % n) + n) % n;
  const i = Math.floor(x);
  const f = x - i;
  return samples[i] + (samples[(i + 1) % n] - samples[i]) * f;
}

/**
 * 연간 휠에 얹힌 캠의 극좌표 프로파일을 만든다.
 * 팔로워는 profile(pivotAngle − camAngle)을 읽고 캠 각도는 A0_ANNUAL + 2π·연위상이므로,
 * 위상 상수를 pivotAngle − A0_ANNUAL로 잡으면 인덱스가 곧 연위상이 된다.
 */
export function annualCamProfile(samples: readonly number[], pivotAngle: number): CamProfile {
  const phase = pivotAngle - A0_ANNUAL;
  return (phi) => sampleAt(samples, (phase - phi) / TWO_PI);
}

/** 캠 기준 반지름에서의 팔로워 각(rad). 리턴 스프링을 이 자세에 맞춰 놓는다. */
export function followerRestAngle(geom: FollowerGeometry): number {
  return followerAngle(() => CAM_BASE_RADIUS, geom, 0);
}

/**
 * 바늘이 기준 자리에서 handRad만큼 돌아 있어야 할 때의 캠 반지름(mm). 팔로워 각이 표시값에 비례하도록 깎으므로 기어 열만
 * 이어도 고른 눈금에 맞는다.
 */
export function linearCamRadius(geom: FollowerGeometry, handRad: number): number {
  return camRadiusFromFollower(geom, followerRestAngle(geom) + handRad / FOLLOWER_HAND_RATIO);
}

/** 팔로워 각에서 바늘이 기준 자리에서 돈 각(rad)을 되읽는다. linearCamRadius의 역이다. */
export function followerHandRad(geom: FollowerGeometry, leverAngle: number): number {
  return (leverAngle - followerRestAngle(geom)) * FOLLOWER_HAND_RATIO;
}

/** 태양 황경 샘플(도, 연속 증가). 계절·황도 표시와 태양 위치가 여기서 나온다. */
export const SOLAR_LONGITUDE_SAMPLES: readonly number[] = (() => {
  const out: number[] = [];
  let prev = -Infinity;
  let turns = 0;
  for (let i = 0; i < ANNUAL_SAMPLES; i += 1) {
    const raw = solarLongitude(annualSampleDate(i));
    if (prev !== -Infinity && raw < prev - 180) turns += 360;
    prev = raw;
    out.push(raw + turns);
  }
  return out;
})();

/** 연위상 → 태양 황경(도, [0,360)). */
export function solarLongitudeAtPhase(phase01: number): number {
  const n = ANNUAL_SAMPLES;
  const x = ((phase01 % 1) + 1) % 1 * n;
  const i = Math.floor(x);
  const f = x - i;
  const a = SOLAR_LONGITUDE_SAMPLES[i];
  // 마지막 칸은 한 바퀴 뒤 첫 칸으로 이어진다.
  const b = i + 1 < n ? SOLAR_LONGITUDE_SAMPLES[i + 1] : SOLAR_LONGITUDE_SAMPLES[0] + 360;
  const deg = a + (b - a) * f;
  return ((deg % 360) + 360) % 360;
}

/**
 * 황도 12궁 경계(황경 30°k)에 태양이 도달하는 연간 휠 위상 12개.
 * 다이얼의 황도 눈금을 이 위상에 새기므로 분점·지점 표시가 기구 위상과 정확히 일치한다.
 */
export const ZODIAC_BOUNDARY_PHASES: readonly number[] = (() => {
  const out: number[] = [];
  for (let k = 0; k < 12; k += 1) {
    const target = k * 30;
    // 샘플 구간을 훑어 경계를 품은 칸을 찾고 선형보간한다.
    let phase = 0;
    for (let i = 0; i < ANNUAL_SAMPLES; i += 1) {
      const a = SOLAR_LONGITUDE_SAMPLES[i];
      const b = i + 1 < ANNUAL_SAMPLES
        ? SOLAR_LONGITUDE_SAMPLES[i + 1] : SOLAR_LONGITUDE_SAMPLES[0] + 360;
      const base = Math.floor(a / 360) * 360;
      for (const cand of [base + target, base + target + 360]) {
        if (cand >= a && cand < b) {
          phase = (i + (cand - a) / (b - a)) / ANNUAL_SAMPLES;
        }
      }
    }
    out.push(phase);
  }
  return out;
})();

/** 연위상에서 황도 12궁 인덱스(0=양자리). */
export function zodiacIndexAtPhase(phase01: number): number {
  return Math.floor(solarLongitudeAtPhase(phase01) / 30) % 12;
}

/** 서머타임이 바뀌는 날 앞뒤로 한 시간의 턱을 펴는 폭(일, 한쪽). 곧추선 벽은 롤러가 타고 오를 수 없다. */
const DST_RAMP_DAYS = 2;

/** 도시 위경도로 일출·일몰 캠의 반지름 샘플(mm)을 굽는다. 도시가 바뀌면 캠을 다시 깎는 것과 같다. */
function bakeSunCam(
  city: WorldCity, geom: FollowerGeometry, refHour: number, pick: (t: ReturnType<typeof sunTimes>) => Date | null,
): number[] {
  const hours: number[] = [];
  let hour = refHour;
  for (let i = 0; i < ANNUAL_SAMPLES; i += 1) {
    const picked = pick(sunTimes(annualSampleDate(i), city.latitudeDeg, city.longitudeDeg));
    if (picked) {
      // 오너 도시 벽시계 기준 시각(시). 표준시 오프셋도 캠에 함께 굽는다 — 실물 도시 맞춤 캠과 같다.
      const p = zonedParts(picked, city.timeZone);
      hour = p.hour + p.minute / 60 + p.second / 3600;
    }
    hours.push(hour);
  }
  const width = 2 * DST_RAMP_DAYS + 1;
  return hours.map((_, i) => {
    let sum = 0;
    for (let k = -DST_RAMP_DAYS; k <= DST_RAMP_DAYS; k += 1) sum += hours[(i + k + ANNUAL_SAMPLES) % ANNUAL_SAMPLES];
    return linearCamRadius(geom, (sum / width - refHour) * SUN_HAND_RAD_PER_HOUR);
  });
}

/** 오너 도시의 일출·일몰 캠 샘플을 굽는다. */
function bakeSunCams(city: WorldCity): { sunrise: number[]; sunset: number[] } {
  return {
    sunrise: bakeSunCam(city, SUNRISE_FOLLOWER, SUNRISE_REF_HOUR, (t) => t.sunrise),
    sunset: bakeSunCam(city, SUNSET_FOLLOWER, SUNSET_REF_HOUR, (t) => t.sunset),
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 6. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

function makeGear(
  teeth: number, module: number, thickness: number, mat: THREE.Material,
  opts: { bore?: number; spokes?: number } = {},
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module, teeth, thickness, boreRadius: opts.bore ?? 0, spokes: opts.spokes ?? 0,
    // 천문 층 휠은 잇수가 많고(최대 123날) 두께가 0.1mm라 플랭크 샘플을 낮춰
    // 삼각형 수를 줄인다(육안 차이 없음).
    flankSamples: 2,
  }), mat);
}

/** 팔로워 레버: 아버에 박히는 눈(원점) → 팔 → 롤러 자리, 반대쪽은 리턴 스프링이 미는 꼬리. */
function followerLeverGeometry(armLength: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const w = LEVER_WAIST;
  const a = Math.acos(w / PIVOT_EYE_RADIUS);
  const eyeY = PIVOT_EYE_RADIUS * Math.sin(a);
  s.moveTo(-w, eyeY);
  s.lineTo(-w * 0.7, armLength - 0.6);
  s.lineTo(0, armLength);
  s.lineTo(w * 0.7, armLength - 0.6);
  s.lineTo(w, eyeY);
  arcLineTo(s, 0, 0, PIVOT_EYE_RADIUS, a, -a);
  s.lineTo(LEVER_TAIL.half, -LEVER_TAIL.length);
  s.lineTo(-LEVER_TAIL.half, -LEVER_TAIL.length);
  s.lineTo(-w, -eyeY);
  arcLineTo(s, 0, 0, PIVOT_EYE_RADIUS, -Math.PI + a, -Math.PI - a);
  s.closePath();
  return createFlatPartGeometry(s, thickness, { bore: ASTRO_ARBOR_BORE });
}

/**
 * 레버를 캠에 눌러 붙이는 리턴 스프링. 원점이 고정단이고 핀이 지나는 둥근 발을 둔다. foot을 주면 발이 나사 눈이다.
 * 블레이드 끝이 가늘어 모따기는 폭에 맞춰 줄인다.
 */
function returnSpringGeometry(
  length: number, thickness: number, foot = false,
): THREE.BufferGeometry {
  const width = BLADE_WIDTH;
  const s = new THREE.Shape();
  const eye = foot ? PIVOT_EYE_RADIUS : SPRING_FOOT_RADIUS;
  const a = Math.asin(width / 2 / eye);
  const x0 = eye * Math.cos(a);
  s.moveTo(x0, -width / 2);
  s.quadraticCurveTo(length * 0.5, -RETURN_SPRING.bow - width / 2, length, -width * 0.3);
  s.lineTo(length, width * 0.3);
  s.quadraticCurveTo(length * 0.5, -RETURN_SPRING.bow + width / 2, x0, width / 2);
  arcLineTo(s, 0, 0, eye, a, Math.PI * 2 - a);
  s.closePath();
  const geometry = createFlatPartGeometry(s, thickness, {
    bore: foot ? PIVOT_HOLE_RADIUS : SPRING_PIN_HOLE, chamfer: Math.min(defaultChamfer(thickness), width * 0.1),
  });
  geometry.userData.blade = { length, width, thickness };
  return geometry;
}

/** 오너 도시의 일출·일몰 샘플로 연간 캠 형상을 만든다(외형은 롤러 포락선). */
function sunCamGeometry(samples: readonly number[], geom: FollowerGeometry): THREE.BufferGeometry {
  const geometry = camGeometry(
    followerEnvelopeProfile(annualCamProfile(samples, geom.pivotAngle), geom), ASTRO_THICKNESS, ASTRO_ARBOR_BORE, 240,
  );
  // 도시가 바뀌면 통째로 갈아 끼운다(묶어 그리기에서 빠진다 — scene/meshBatch.ts).
  (geometry.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  return geometry;
}

/**
 * 일출·일몰·시간방정식 리턴 스프링 자리(팔로워 기준틀, mm). 기준틀은 캠 기준 반지름(7.0)에서의 팔 방향(+x)이다.
 * 고정단은 팔 밑 캠 쪽에 있고, 블레이드가 피벗 밑을 지나 레버 꼬리를 밑에서 밀어 올린다 — 꼬리가 올라가면 롤러가 캠에 눌린다.
 * 날 끝은 꼬리의 벌어지는 변(flank)에서 피벗으로부터 reach인 자리에 얹힌다.
 */
const RETURN_SPRING = { root: [1.8, -1.4], reach: 2.3, bow: 0.1 } as const;
/** 팔로워 레버의 허리 반폭과, 리턴 스프링이 미는 꼬리의 길이·끝 반폭(mm). */
const LEVER_WAIST = 0.45;
const LEVER_TAIL = { length: 2.6, half: LEVER_WAIST * 1.5 } as const;
const TAIL_FLANK: { from: Pt; azimuth: number; along: number } = (() => {
  const from: Pt = [-Math.sqrt(PIVOT_EYE_RADIUS ** 2 - LEVER_WAIST ** 2), -LEVER_WAIST];
  const azimuth = direction(from, [-LEVER_TAIL.length, -LEVER_TAIL.half]);
  return { from, azimuth, along: (from[0] + RETURN_SPRING.reach) / -Math.cos(azimuth) };
})();
const RETURN_BLADE = sideSpring(TAIL_FLANK.from, TAIL_FLANK.azimuth, 0, TAIL_FLANK.along, [...RETURN_SPRING.root], BLADE_WIDTH, 0.1, [0, 0]);

/** 레버 꼬리를 미는 리턴 스프링을 놓는다. foot이면 고정단에 나사 눈을 둔다. */
export function makeReturnSpring(
  geom: FollowerGeometry, pivot: THREE.Vector2, z: number, mat: THREE.Material, foot = false,
): THREE.Mesh {
  const ref = followerRestAngle(geom);
  const spring = new THREE.Mesh(
    returnSpringGeometry(RETURN_BLADE.length, ASTRO_THICKNESS, foot), mat,
  );
  const base = new THREE.Vector2(...RETURN_BLADE.root).rotateAround(new THREE.Vector2(), ref).add(pivot);
  spring.position.set(base.x, base.y, z);
  spring.rotation.z = ref + RETURN_BLADE.angle;
  return spring;
}

/** 리턴 스프링이 팔로워를 따라 휘게 하는 노드. */
export function returnSpringNode(id: string, leverId: string, geom: FollowerGeometry, object: THREE.Object3D): SolvedLeverNode {
  const ref = followerRestAngle(geom);
  const { from, azimuth, along } = TAIL_FLANK;
  return new SolvedLeverNode(id, [leverId], object, (lever) => (
    ref + RETURN_BLADE.angle + sideSpringSwing(RETURN_BLADE, from, azimuth, 0, along, lever - ref, [0, 0])
  ));
}

/** 피벗 그룹 + 레버 + 루비 롤러. 회전은 그룹의 rotation.z로 준다. */
export function makeFollower(
  pos: THREE.Vector2, z: number, geom: FollowerGeometry, mats: WatchMaterials,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(pos.x, pos.y, z);
  const lever = new THREE.Mesh(followerLeverGeometry(geom.armLength, ASTRO_THICKNESS), mats.leverSteel);
  lever.rotation.z = -Math.PI / 2;
  pivot.add(lever);
  const roller = new THREE.Mesh(
    new THREE.CylinderGeometry(geom.rollerRadius, geom.rollerRadius, ASTRO_THICKNESS, 12),
    mats.ruby,
  );
  roller.rotation.x = Math.PI / 2;
  roller.position.set(geom.armLength, 0, 0);
  pivot.add(roller);
  return pivot;
}

// ────────────────────────────────────────────────────────────────────────────
// 7. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 천문 센터 피니언을 센터 아버에서 돌려 맞춘 각(rad)이 들어가는 state 키. */
export const ASTRO_SETTING_KEY = 'astroSetting';

/** 그래프 노드 id. */
export const ASTRO_IDS = {
  centerPinion: 'astroCenterPinion',
  dayRed1: 'astroDayReduction1',
  dayRed1Pinion: 'astroDayReduction1Pinion',
  solarDay: 'astroSolarDayWheel',
  sidPinion1: 'astroSiderealPinion1',
  sidWheel1: 'astroSiderealWheel1',
  sidPinion2: 'astroSiderealPinion2',
  siderealDay: 'astroSiderealDayWheel',
  sidMinPinion1: 'astroSiderealMinutePinion1',
  sidMin1: 'astroSiderealMinuteWheel1',
  sidMinPinion2: 'astroSiderealMinutePinion2',
  siderealHour: 'astroSiderealHourWheel',
  annPinion1: 'astroAnnualPinion1',
  annual1: 'astroAnnualWheel1',
  annPinion2: 'astroAnnualPinion2',
  annual2: 'astroAnnualWheel2',
  annPinion3: 'astroAnnualPinion3',
  annual: 'astroAnnualWheel',
  sunriseCam: 'astroSunriseCam',
  sunriseFollower: 'astroSunriseFollower',
  sunsetCam: 'astroSunsetCam',
  sunsetFollower: 'astroSunsetFollower',
  moonPinion1: 'astroMoonPinion1',
  moonRed: 'astroMoonReductionWheel',
  moonPinion2: 'astroMoonPinion2',
  moonArbor: 'astroMoonTransferWheel',
} as const;

export interface AstroWorksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  centerPinion: THREE.Mesh;
  centerArbor: THREE.Mesh;
  dayRed1: THREE.Group;
  solarDayWheel: THREE.Mesh;
  sidPinion1: THREE.Mesh;
  sidWheel1: THREE.Group;
  siderealDayWheel: THREE.Mesh;
  sidMinPinion1: THREE.Mesh;
  sidMin1: THREE.Group;
  siderealHourWheel: THREE.Mesh;
  annPinion1: THREE.Mesh;
  annual1: THREE.Group;
  annual2: THREE.Group;
  annPinion3: THREE.Mesh;
  annualWheel: THREE.Mesh;
  sunriseCam: THREE.Mesh;
  sunriseFollower: THREE.Group;
  sunriseSpring: THREE.Mesh;
  sunsetCam: THREE.Mesh;
  sunsetFollower: THREE.Group;
  sunsetSpring: THREE.Mesh;
  moonPinion1: THREE.Mesh;
  moonRedWheel: THREE.Group;
  moonTransferArbor: THREE.Group;
  /** 처음 도시의 일출·일몰 캠 반지름 샘플. 그래프에 배선할 때 팔로워가 읽는다. */
  sunCams: { sunrise: number[]; sunset: number[] };
  /** 회전 아버(항성시·문페이즈·연간 휠 트레인, 일출·일몰 팔로워)와 상하 보석. 도시 변경과 무관하다. */
  hardware: HardwareSpec[];
}

/** 동축 스택 그룹(휠 + 다른 슬라이스의 피니언). 둘을 꿰는 축은 하드웨어 레지스트리의 아버다. */
function makeStack(
  pos: THREE.Vector2, zA: number, a: THREE.Mesh, zB: number, b: THREE.Mesh,
): THREE.Group {
  const g = new THREE.Group();
  a.position.z = 0;
  b.position.z = zB - zA;
  g.add(a, b);
  g.position.set(pos.x, pos.y, zA);
  return g;
}

/** 센터 아버 뒤쪽 피벗 끝 z. 트레인 브릿지 보석(중심 −10.448, 반지름 1.4)의 피벗 끝 −10.532 바로 밑이다. */
const CENTER_PIVOT_END_Z = -10.535;
/** 천문 전달 아버(센터 아버 뒤쪽 긴 피벗) 반지름. 트레인 브릿지 보석 구멍(0.196)을 지나는 굵기다. */
const CENTER_EXTENSION_RADIUS = 0.15;
/** 문 전달 아버의 보석 반지름과, 다이얼 밑에서 핸드 웍스의 첫 휠(z 15.0)을 싣는 위 끝 z. */
const MOON_ARBOR_JEWEL_RADIUS = 1.0;
const MOON_ARBOR_TOP_Z = 15.16;

/** 천문 기구 부품을 만들어 배치한다. 그래프 배선은 registerAstroWorks가 맡는다. */
export function buildAstroWorks(mats: WatchMaterials, city: WorldCity): AstroWorksHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const Z = ASTRO_SLICE_Z;
  const th = ASTRO_THICKNESS;
  const M = ASTRO_MODULE;
  const bore = ASTRO_ARBOR_BORE;

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'D' });
  };

  // ── 센터 아버 연장 + 구동 피니언 ────────────────────────────────────────
  // 센터 휠 아버의 뒤쪽 피벗을 가늘게 늘린 막대다. 트레인 브릿지 보석 구멍과 뒤 플레이트 구멍을 지나
  // 슬라이스 0의 구동 피니언까지 내려오고, 그 밑에서 끝난다(슬라이스 2의 82날 항성일 휠이 이 축 밑을 지난다).
  const centerArborBottom = Z[0] - th / 2 - 0.015;
  const centerArborLen = CENTER_PIVOT_END_Z - centerArborBottom;
  const centerArbor = new THREE.Mesh(
    new THREE.CylinderGeometry(CENTER_EXTENSION_RADIUS, CENTER_EXTENSION_RADIUS, centerArborLen, 12), mats.pinion,
  );
  centerArbor.rotation.x = Math.PI / 2;
  centerArbor.position.set(0, 0, CENTER_PIVOT_END_Z - centerArborLen / 2);
  group.add(centerArbor);
  add('astroCenterArbor', centerArbor, '천문 전달 아버',
    '센터 휠 아버의 뒤쪽 피벗을 트레인 브릿지 보석 너머로 가늘게 늘린 전달축이다. 1시간 1회전을 뒷면 천문 층으로 그대로 옮긴다.',
    [0, 0, -22]);

  const centerPinion = makeGear(
    T.centerPinion, ASTRO_CENTER_MODULE, th, mats.pinion, { bore: CENTER_EXTENSION_RADIUS + ARBOR_FIT_CLEARANCE },
  );
  centerPinion.position.set(0, 0, Z[0]);
  group.add(centerPinion);
  add('astroCenterPinion', centerPinion, '천문 구동 피니언',
    '천문 전달 아버 끝의 15날 피니언이다. 센터 아버의 회전을 받아 1시간에 한 바퀴 돌며 천문 층 전체를 돌린다. 시간대를 바꾸면 그 차이만큼 아버에서 돌려 맞춘다.',
    [0, 0, -24]);

  // ── 24:1 감속 → 평균태양일 휠 ───────────────────────────────────────────
  const dayRed1Wheel = makeGear(T.dayRed1Wheel, ASTRO_CENTER_MODULE, th, mats.wheel, { bore, spokes: 5 });
  const dayRed1Pinion = makeGear(T.dayRed1Pinion, M, th, mats.pinion, { bore });
  const dayRed1 = makeStack(P_DAYRED, Z[0], dayRed1Wheel, Z[3], dayRed1Pinion);
  group.add(dayRed1);
  add('astroDayReduction', dayRed1, '천문 24시간 감속 휠',
    '90날 휠과 15날 피니언이 한 아버에 물린 감속단이다. 다음 60날 휠과 합쳐 정확히 24:1을 만든다.',
    [-10, 10, -20]);

  const solarDayWheel = makeGear(T.solarDayWheel, M, th, mats.wheel, { bore, spokes: 4 });
  solarDayWheel.position.set(P_SOLARDAY.x, P_SOLARDAY.y, Z[3]);
  group.add(solarDayWheel);
  add('astroSolarDayWheel', solarDayWheel, '평균태양일 휠',
    '평균태양일에 정확히 한 바퀴 도는 60날 휠이다. 항성시·문페이즈·연간 캠 세 계열이 모두 여기서 갈라진다.',
    [-18, 8, -20]);

  // ── 항성시 트레인 ───────────────────────────────────────────────────────
  const sidPinion1 = makeGear(T.sidPinion1, M, th, mats.wheel, { bore });
  sidPinion1.position.set(P_SOLARDAY.x, P_SOLARDAY.y, Z[4]);
  group.add(sidPinion1);
  add('astroSiderealPinion1', sidPinion1, '항성시 51날 휠',
    '평균태양일 휠과 동축인 51날 휠이다. 이어지는 49/79/82날과 함께 1.002737680의 항성시 비를 만든다(오차 0.02초/일).',
    [-20, 6, -22]);

  const sidWheel1 = makeGear(T.sidWheel1, M, th, mats.wheel, { bore, spokes: 4 });
  const sidPinion2 = makeGear(T.sidPinion2, M, th, mats.wheel, { bore, spokes: 5 });
  const sidStack = makeStack(P_SIDWHEEL1, Z[4], sidWheel1, Z[2], sidPinion2);
  group.add(sidStack);
  add('astroSiderealStack', sidStack, '항성시 중간 휠',
    '49날 휠과 79날 휠이 한 아버에 실린 항성시 트레인 중간단이다.', [-18, 20, -20]);

  const siderealDayWheel = makeGear(T.siderealDayWheel, M, th, mats.wheel, { bore, spokes: 6 });
  siderealDayWheel.position.set(P_SIDDAY.x, P_SIDDAY.y, Z[2]);
  group.add(siderealDayWheel);
  add('astroSiderealDayWheel', siderealDayWheel, '항성일 휠',
    '1 항성일(23시간 56분 4초)에 한 바퀴 도는 82날 휠이다. 뒷면 별자리 원판과 항성시 시침을 직접 구동한다.',
    [4, 18, -22]);

  const sidMinPinion1 = makeGear(T.sidMinPinion1, ASTRO_SIDMIN_MODULE, th, mats.wheel, { bore, spokes: 4 });
  sidMinPinion1.position.set(P_SIDDAY.x, P_SIDDAY.y, Z[4]);
  group.add(sidMinPinion1);
  add('astroSiderealMinutePinion1', sidMinPinion1, '항성분 증속 휠',
    '항성일 휠과 동축인 60날 휠이다. 이어지는 15/90/15날과 함께 24배로 증속해 항성시 분침을 돌린다.',
    [6, 16, -24]);

  const sidMin1Wheel = makeGear(T.sidMinWheel1, ASTRO_SIDMIN_MODULE, th, mats.pinion, { bore });
  const sidMinPinion2 = makeGear(T.sidMinPinion2, M, th, mats.wheel, { bore, spokes: 5 });
  const sidMin1 = makeStack(P_SIDMIN1, Z[4], sidMin1Wheel, Z[1], sidMinPinion2);
  group.add(sidMin1);
  add('astroSiderealMinuteStack', sidMin1, '항성분 중간 휠',
    '15날 휠과 90날 휠이 한 아버에 실린 증속단이다.', [10, 24, -20]);

  const siderealHourWheel = makeGear(T.siderealHourWheel, M, th, mats.pinion, { bore });
  siderealHourWheel.position.set(P_SIDHOUR.x, P_SIDHOUR.y, Z[1]);
  group.add(siderealHourWheel);
  add('astroSiderealHourWheel', siderealHourWheel, '항성시 휠',
    '1 항성시에 한 바퀴 도는 15날 휠이다. 뒷면 항성시 서브다이얼의 분침을 구동한다.', [20, 28, -22]);

  // ── 연간 휠 3단 감속 ────────────────────────────────────────────────────
  const annPinion1 = makeGear(T.annPinion1, M, th, mats.pinion, { bore });
  annPinion1.position.set(P_SOLARDAY.x, P_SOLARDAY.y, Z[2]);
  group.add(annPinion1);
  add('astroAnnualPinion1', annPinion1, '연간 감속 피니언 1',
    '평균태양일 휠과 동축인 12날 피니언이다. 89/97/99날로 이어지는 3단 감속의 첫 마디다.',
    [-20, 4, -24]);

  const annWheel1 = makeGear(T.annWheel1, M, th, mats.wheel, { bore, spokes: 6 });
  const annPinion2 = makeGear(T.annPinion2, M, th, mats.pinion, { bore });
  const annual1 = makeStack(P_ANN1, Z[2], annWheel1, Z[1], annPinion2);
  group.add(annual1);
  add('astroAnnualStack1', annual1, '연간 감속 휠 1',
    '89날 휠과 13날 피니언이 한 아버에 실린 감속단이다.', [-8, 14, -22]);

  const annWheel2 = makeGear(T.annWheel2, M, th, mats.wheel, { bore, spokes: 6 });
  const annPinion3 = makeGear(T.annPinion3, M, th, mats.pinion, { bore });
  const annual2 = makeStack(P_ANN2, Z[1], annWheel2, Z[3], annPinion3);
  group.add(annual2);
  add('astroAnnualStack2', annual2, '연간 감속 휠 2',
    '97날 휠과 15날 피니언이 한 아버에 실린 감속단이다.', [6, 10, -22]);

  const annualWheel = makeGear(T.annualWheel, M, th, mats.wheel, { bore, spokes: 6 });
  annualWheel.position.set(P_ANNUAL.x, P_ANNUAL.y, Z[3]);
  group.add(annualWheel);
  add('astroAnnualWheel', annualWheel, '연간 휠',
    '회귀년 365.2422일에 정확히 한 바퀴 도는 99날 휠이다. 일출·일몰 캠과 시간방정식 키드니 캠이 이 아버에 얹힌다.',
    [18, 2, -24]);

  // ── 연간 캠 2개(일출/일몰) + 랙 팔로워 ──────────────────────────────────
  const sunCams = bakeSunCams(city);
  const sunriseCam = new THREE.Mesh(sunCamGeometry(sunCams.sunrise, SUNRISE_FOLLOWER), mats.polishedSteel);
  sunriseCam.position.set(P_ANNUAL.x, P_ANNUAL.y, Z[SUNRISE_SLICE]);
  group.add(sunriseCam);
  add('astroSunriseCam', sunriseCam, '일출 연간 캠',
    '오너 도시 위경도로 1년치 일출 시각을 깎아 넣은 연간 캠이다. 도시를 바꾸면 실물처럼 캠을 새로 깎아 끼운다.',
    [16, 12, -26]);

  const sunriseFollower = makeFollower(ASTRO_POS.sunriseFollower, Z[SUNRISE_SLICE], SUNRISE_FOLLOWER, mats);
  group.add(sunriseFollower);
  add('astroSunriseFollower', sunriseFollower, '일출 팔로워 레버',
    '루비 롤러로 일출 캠 깊이를 읽는 레버다. 레버가 박힌 아버가 천문 브릿지를 지나 나가고, 거기서 기어 열이 6배로 키워 뒷면 일출 바늘을 돌린다.', [24, 16, -26]);
  const sunriseSpring = makeReturnSpring(SUNRISE_FOLLOWER, ASTRO_POS.sunriseFollower, Z[SUNRISE_SLICE], mats.springSteel);
  group.add(sunriseSpring);
  add('astroSunriseSpring', sunriseSpring, '일출 레버 리턴 스프링',
    '일출 레버의 롤러를 캠 면에 눌러 붙이는 판스프링이다.', [26, 18, -26]);

  const sunsetCam = new THREE.Mesh(sunCamGeometry(sunCams.sunset, SUNSET_FOLLOWER), mats.polishedSteel);
  sunsetCam.position.set(P_ANNUAL.x, P_ANNUAL.y, Z[SUNSET_SLICE]);
  group.add(sunsetCam);
  add('astroSunsetCam', sunsetCam, '일몰 연간 캠',
    '오너 도시 기준 1년치 일몰 시각을 깎아 넣은 연간 캠이다.', [16, -10, -26]);

  const sunsetFollower = makeFollower(ASTRO_POS.sunsetFollower, Z[SUNSET_SLICE], SUNSET_FOLLOWER, mats);
  group.add(sunsetFollower);
  add('astroSunsetFollower', sunsetFollower, '일몰 팔로워 레버',
    '일몰 캠 깊이를 읽는 레버다. 아버가 천문 브릿지의 긴 구멍에서 돌며, 기어 열이 6배로 키워 뒷면 일몰 바늘을 돌린다.', [6, -14, -26]);
  const sunsetSpring = makeReturnSpring(SUNSET_FOLLOWER, ASTRO_POS.sunsetFollower, Z[SUNSET_SLICE], mats.springSteel, true);
  group.add(sunsetSpring);
  add('astroSunsetSpring', sunsetSpring, '일몰 레버 리턴 스프링',
    '일몰 레버의 롤러를 캠 면에 눌러 붙이는 판스프링이다.', [4, -16, -26]);

  // ── 문페이즈 정밀 트레인 ────────────────────────────────────────────────
  const moonPinion1 = makeGear(T.moonPinion1, MOON_RED_MODULE, th, mats.pinion, { bore });
  moonPinion1.position.set(P_SOLARDAY.x, P_SOLARDAY.y, Z[1]);
  group.add(moonPinion1);
  add('astroMoonPinion1', moonPinion1, '문페이즈 구동 피니언',
    '평균태양일 휠과 동축인 14날 피니언이다. 여기서 두 번 감속해 문 전달 아버로 가고, 앞 다이얼 밑 기어 열까지 지나 문 디스크를 59.0611562일에 한 바퀴 돌린다.',
    [-20, 2, -26]);

  const moonRedWheelMesh = makeGear(T.moonRedWheel, MOON_RED_MODULE, th, mats.wheel, { bore, spokes: 6 });
  const moonPinion2 = makeGear(T.moonPinion2, MOON_TRANSFER_MODULE, th, mats.pinion, { bore });
  const moonRedWheel = makeStack(P_MOONRED, Z[1], moonRedWheelMesh, Z[0], moonPinion2);
  group.add(moonRedWheel);
  add('astroMoonReductionWheel', moonRedWheel, '문페이즈 감속 휠',
    '123날 휠과 13날 피니언이 한 아버에 실린 문페이즈 감속단이다.', [-26, 2, -24]);

  // 문 전달 아버: 천문 층의 67날 휠을 싣고 다이얼 밑까지 올라가는 한 축(레지스트리 아버)이다. 위 끝의 휠은 핸드 웍스가 끼운다.
  const moonTransferArbor = new THREE.Group();
  const moonTransferWheel = makeGear(
    T.moonTransferWheel, MOON_TRANSFER_MODULE, th, mats.wheel, { bore: arborBore({ r: MOON_ARBOR_JEWEL_RADIUS }), spokes: 4 },
  );
  moonTransferArbor.add(moonTransferWheel);
  moonTransferArbor.position.set(P_MOON_ARBOR.x, P_MOON_ARBOR.y, Z[0]);
  group.add(moonTransferArbor);
  add('astroMoonTransferArbor', moonTransferArbor, '문페이즈 전달 아버',
    '뒷면 천문 층에서 두 메인 플레이트를 지나 앞 다이얼 밑까지 31mm를 관통해 올라가는 전달축이다. 반지름 27 자리는 차임 공(최내 28.1)·배럴·브릿지를 모두 피하는 유일한 수직 통로다.',
    [-30, 0, -18]);

  const hardware: HardwareSpec[] = [
    // 천문 층 회전 아버 10개(24시간 감속·평균태양일·항성시 4·연간 4·문페이즈 감속).
    // 위 보석은 뒤 플레이트 바깥 면, 아래 보석은 천문 브릿지 바깥 면에 박힌다. 연간·항성일·항성시 축과 일출 팔로워 축은 아래
    // 끝이 브릿지의 구멍(베어링)을 지나 나와 바늘로 가는 휠(핸드 웍스)을 싣는다.
    ...arborJewels(
      {
        astroSolarDayWheel: P_SOLARDAY,
        astroSiderealStack: P_SIDWHEEL1, astroSiderealMinuteStack: P_SIDMIN1,
        astroAnnualStack1: P_ANN1, astroAnnualStack2: P_ANN2, astroMoonReductionWheel: P_MOONRED,
      },
      ASTRO_TOP_JEWEL_Z, ASTRO_BOTTOM_JEWEL_Z, { r: ASTRO_JEWEL_RADIUS },
    ).map((s) => ({ ...s, top: { mount: 'backPlate' }, bottom: { mount: ASTRO_BRIDGE_ID } })),
    ...([
      ['astroAnnualWheel', P_ANNUAL, -16.69], ['astroSiderealDayWheel', P_SIDDAY, -17.29], ['astroSiderealHourWheel', P_SIDHOUR, -17.49],
      ['astroDayReduction', P_DAYRED, -17.49], ['astroSunriseFollower', ASTRO_POS.sunriseFollower, -17.09],
    ] as const).map(([owner, p, zBottom]): HardwareSpec => ({
      kind: 'arbor', owner, x: p.x, y: p.y, zTop: ASTRO_TOP_JEWEL_Z, zBottom, r: ASTRO_JEWEL_RADIUS,
      top: { mount: 'backPlate' }, bottom: 'plain',
    })),
    // 문 전달 아버: 천문 브릿지 보석에서 뒤 플레이트 구멍을 지나, 앞 플레이트의 구멍이 잡는 다이얼 밑 끝까지.
    {
      kind: 'arbor', owner: 'astroMoonTransferArbor', x: P_MOON_ARBOR.x, y: P_MOON_ARBOR.y,
      zTop: MOON_ARBOR_TOP_Z, zBottom: jewelSeatZ(ASTRO_BRIDGE_FACE_Z, -1, MOON_ARBOR_JEWEL_RADIUS),
      r: MOON_ARBOR_JEWEL_RADIUS, top: 'plain', bottom: { mount: ASTRO_BRIDGE_ID },
    },
    // 일몰 팔로워 아버: 위가 연간 감속 휠에 막혀 천문 브릿지의 긴 구멍에서만 돈다. 앞으로는 레버가, 뒤로는 칼라가 막는다.
    {
      kind: 'arbor', owner: 'astroSunsetFollower', x: ASTRO_POS.sunsetFollower.x, y: ASTRO_POS.sunsetFollower.y,
      zTop: Z[SUNSET_SLICE] + th / 2 + 0.02, zBottom: -16.89, r: ASTRO_JEWEL_RADIUS, top: 'plain', bottom: 'plain',
    },
    {
      kind: 'washer', owner: 'astroSunsetFollower', x: ASTRO_POS.sunsetFollower.x, y: ASTRO_POS.sunsetFollower.y,
      z: ASTRO_BRIDGE_FACE_Z - 0.12, rInner: ASTRO_JEWEL_RADIUS * ARBOR_BODY_RATIO, rOuter: 0.56, thickness: 0.1,
    },
    ...springPins(parts, ['astroSunriseSpring'], th / 2, BACK_PLATE_OUTER_Z),
    ...pivotScrews(parts, ['astroSunsetSpring'], th / 2),
  ];

  return {
    group, parts,
    centerPinion, centerArbor,
    dayRed1, solarDayWheel,
    sidPinion1, sidWheel1: sidStack, siderealDayWheel,
    sidMinPinion1, sidMin1, siderealHourWheel,
    annPinion1, annual1, annual2, annPinion3, annualWheel,
    sunriseCam, sunriseFollower, sunriseSpring, sunsetCam, sunsetFollower, sunsetSpring,
    moonPinion1, moonRedWheel, moonTransferArbor,
    sunCams,
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 8. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/**
 * 천문 기구를 그래프에 배선한다.
 * 센터 아버 뒤쪽 끝의 센터 피니언(1시간 1회전)이 전부를 돌린다. 천문 표시는 UTC를 따르고 센터 아버는 오너 도시
 * 시각을 따르므로, 그 차이만큼은 피니언을 아버에서 돌려 맞춘다(시간대를 바꿀 때 한 번 하는 조정이다).
 */
export function registerAstroWorks(graph: MechanismGraph, handle: AstroWorksHandle): void {
  const ids = ASTRO_IDS;

  graph.add(new SlipNode({
    id: ids.centerPinion,
    driverId: CENTER_ARBOR_ID,
    key: ASTRO_SETTING_KEY,
    object: handle.centerPinion,
  }));

  // ── 24:1 감속 ───────────────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.dayRed1,
    driverId: ids.centerPinion,
    driverTeeth: T.centerPinion,
    teeth: T.dayRed1Wheel,
    theta: TH.centerToDayRed,
    object: handle.dayRed1,
  }));
  graph.add(new GearNode({
    id: ids.solarDay,
    driverId: ids.dayRed1,
    driverTeeth: T.dayRed1Pinion,
    teeth: T.solarDayWheel,
    theta: TH.dayRedToSolar,
    object: handle.solarDayWheel,
  }));

  // ── 항성시 트레인 ───────────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.sidPinion1,
    driverId: ids.solarDay,
    driverTeeth: T.solarDayWheel,
    teeth: T.solarDayWheel,
    coaxial: true,
    object: handle.sidPinion1,
  }));
  graph.add(new GearNode({
    id: ids.sidWheel1,
    driverId: ids.sidPinion1,
    driverTeeth: T.sidPinion1,
    teeth: T.sidWheel1,
    theta: TH.solarToSid1,
    object: handle.sidWheel1,
  }));
  graph.add(new GearNode({
    id: ids.siderealDay,
    driverId: ids.sidWheel1,
    driverTeeth: T.sidPinion2,
    teeth: T.siderealDayWheel,
    theta: TH.sid1ToSidDay,
    object: handle.siderealDayWheel,
  }));
  graph.add(new GearNode({
    id: ids.sidMinPinion1,
    driverId: ids.siderealDay,
    driverTeeth: T.siderealDayWheel,
    teeth: T.siderealDayWheel,
    coaxial: true,
    object: handle.sidMinPinion1,
  }));
  graph.add(new GearNode({
    id: ids.sidMin1,
    driverId: ids.sidMinPinion1,
    driverTeeth: T.sidMinPinion1,
    teeth: T.sidMinWheel1,
    theta: TH.sidDayToMin1,
    object: handle.sidMin1,
  }));
  graph.add(new GearNode({
    id: ids.siderealHour,
    driverId: ids.sidMin1,
    driverTeeth: T.sidMinPinion2,
    teeth: T.siderealHourWheel,
    theta: TH.min1ToSidHour,
    object: handle.siderealHourWheel,
  }));

  // ── 연간 휠 ─────────────────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.annPinion1,
    driverId: ids.solarDay,
    driverTeeth: T.solarDayWheel,
    teeth: T.solarDayWheel,
    coaxial: true,
    object: handle.annPinion1,
  }));
  graph.add(new GearNode({
    id: ids.annual1,
    driverId: ids.annPinion1,
    driverTeeth: T.annPinion1,
    teeth: T.annWheel1,
    theta: TH.solarToAnn1,
    object: handle.annual1,
  }));
  graph.add(new GearNode({
    id: ids.annual2,
    driverId: ids.annual1,
    driverTeeth: T.annPinion2,
    teeth: T.annWheel2,
    theta: TH.ann1ToAnn2,
    object: handle.annual2,
  }));
  graph.add(new GearNode({
    id: ids.annual,
    driverId: ids.annual2,
    driverTeeth: T.annPinion3,
    teeth: T.annualWheel,
    theta: TH.ann2ToAnnual,
    object: handle.annualWheel,
  }));

  // ── 일출·일몰 캠 + 팔로워 ───────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.sunriseCam,
    driverId: ids.annual,
    driverTeeth: T.annualWheel,
    teeth: T.annualWheel,
    coaxial: true,
    object: handle.sunriseCam,
  }));
  graph.add(new GearNode({
    id: ids.sunsetCam,
    driverId: ids.annual,
    driverTeeth: T.annualWheel,
    teeth: T.annualWheel,
    coaxial: true,
    object: handle.sunsetCam,
  }));
  graph.add(makeSunFollowerNode(ids.sunriseFollower, ids.sunriseCam, handle.sunCams.sunrise, SUNRISE_FOLLOWER, handle.sunriseFollower));
  graph.add(makeSunFollowerNode(ids.sunsetFollower, ids.sunsetCam, handle.sunCams.sunset, SUNSET_FOLLOWER, handle.sunsetFollower));
  graph.add(returnSpringNode('astroSunriseSpring', ids.sunriseFollower, SUNRISE_FOLLOWER, handle.sunriseSpring));
  graph.add(returnSpringNode('astroSunsetSpring', ids.sunsetFollower, SUNSET_FOLLOWER, handle.sunsetSpring));

  // ── 문페이즈 정밀 트레인 ────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.moonPinion1,
    driverId: ids.solarDay,
    driverTeeth: T.solarDayWheel,
    teeth: T.solarDayWheel,
    coaxial: true,
    object: handle.moonPinion1,
  }));
  graph.add(new GearNode({
    id: ids.moonRed,
    driverId: ids.moonPinion1,
    driverTeeth: T.moonPinion1,
    teeth: T.moonRedWheel,
    theta: TH.solarToMoonRed,
    object: handle.moonRedWheel,
  }));
  graph.add(new GearNode({
    id: ids.moonArbor,
    driverId: ids.moonRed,
    driverTeeth: T.moonPinion2,
    teeth: T.moonTransferWheel,
    theta: TH.moonRedToArbor,
    object: handle.moonTransferArbor,
  }));
}

function makeSunFollowerNode(
  id: string, camId: string, samples: readonly number[], geom: FollowerGeometry, object: THREE.Object3D,
): CamFollowerNode {
  return new CamFollowerNode({
    id,
    driverId: camId,
    profile: annualCamProfile(samples, geom.pivotAngle),
    geometry: geom,
    object,
  });
}

/**
 * 오너 도시가 바뀌면 일출·일몰 캠을 새로 깎아 끼운다(실물에서 도시별 맞춤 캠을 교체하는 것과 같다).
 * 캠 지오메트리와 팔로워 LUT를 함께 다시 만들고 그래프 노드를 교체한다.
 */
export function setAstroOwnerCity(
  handle: AstroWorksHandle, graph: MechanismGraph, city: WorldCity,
): void {
  const { sunrise, sunset } = bakeSunCams(city);

  handle.sunriseCam.geometry.dispose();
  handle.sunriseCam.geometry = sunCamGeometry(sunrise, SUNRISE_FOLLOWER);
  handle.sunsetCam.geometry.dispose();
  handle.sunsetCam.geometry = sunCamGeometry(sunset, SUNSET_FOLLOWER);

  graph.replace(makeSunFollowerNode(
    ASTRO_IDS.sunriseFollower, ASTRO_IDS.sunriseCam, sunrise,
    SUNRISE_FOLLOWER, handle.sunriseFollower,
  ));
  graph.replace(makeSunFollowerNode(
    ASTRO_IDS.sunsetFollower, ASTRO_IDS.sunsetCam, sunset,
    SUNSET_FOLLOWER, handle.sunsetFollower,
  ));
}

// ────────────────────────────────────────────────────────────────────────────
// 9. 다이얼이 읽는 기구 출력
// ────────────────────────────────────────────────────────────────────────────

/** 기구 각도에서만 유도한 뒷면 천문 표시값. */
export interface AstroReadout {
  /** 항성시 시침 회전각(rad). 별자리 원판은 하늘처럼 이와 반대로 돈다. */
  siderealDiscRad: number;
  /** 오너 도시의 평균 태양이 자오선을 지나 서쪽으로 간 시간각(rad). 별자리 차트의 태양 바늘이 그대로 rotation.z로 쓴다. */
  meanSunRad: number;
  /** 항성시 분침 회전각(rad). */
  siderealMinuteRad: number;
  /** 지방 항성시(시, [0,24)). */
  siderealHours: number;
  /** 문페이즈 디스크 회전각(rad). */
  moonDiscRad: number;
  /** 기구가 표시하는 월령(일, [0,29.53)). */
  moonAgeDays: number;
  /** 연간 휠 위상 [0,1). 0이 앵커(2020-01-01T00:00Z). */
  yearPhase: number;
  /** 연간 휠 위상에서 읽은 태양 황경(도). */
  solarLongitudeDeg: number;
  /** 황도 12궁 인덱스(0=양자리). */
  zodiacIndex: number;
  /** 북반구 계절 인덱스(0=봄 … 3=겨울). */
  seasonIndex: number;
  /** 일출 레버가 가리키는 시각(시, 오너 도시 벽시계 근사). */
  sunriseHours: number;
  /** 일몰 레버가 가리키는 시각(시). */
  sunsetHours: number;
  /** 낮 길이(시). */
  dayLengthHours: number;
}

function wrap01(x: number): number {
  return ((x % 1) + 1) % 1;
}

/** 도시별 항성시 마운트 위상 캐시. 바늘을 아버에 끼울 때의 손 맞춤에 해당한다. */
const siderealMountCache = new Map<string, number>();

export function siderealMount(city: WorldCity): number {
  const hit = siderealMountCache.get(city.name);
  if (hit !== undefined) return hit;
  const lst = localSiderealTime(new Date(ASTRO_ANCHOR_MS), city.longitudeDeg);
  const mount = -TWO_PI * (lst / 24);
  siderealMountCache.set(city.name, mount);
  return mount;
}

/** 문 디스크 마운트 위상. 앵커 시각의 평균 월령에 맞춰 달을 끼운다. */
const MOON_MOUNT = -Math.PI * (meanMoonAge(new Date(ASTRO_ANCHOR_MS)) / SYNODIC_MONTH);

/** 그래프 출력에서 뒷면 천문 표시값을 되읽는다. */
export function readAstro(out: ReadonlyMap<string, number>, city: WorldCity): AstroReadout {
  const angle = (id: string): number => {
    const v = out.get(id);
    if (v === undefined) throw new Error(`astro: 그래프 출력에 '${id}'가 없다`);
    return v;
  };

  const sidDisc = angle(ASTRO_IDS.siderealDay) - A0_SIDEREAL_DAY + siderealMount(city);
  // 분침은 항성일 휠의 24배 속도라 마운트 위상도 24배다(같은 시각에서 시·분이 함께 맞도록).
  const sidMinute = angle(ASTRO_IDS.siderealHour) - A0_SIDEREAL_HOUR + siderealMount(city) * 24;
  const siderealHours = wrap01(-sidDisc / TWO_PI) * 24;
  // 평균태양일 휠은 앵커(UTC 0시)부터 하루 한 바퀴 돈다.
  const meanSunRad = -(angle(ASTRO_IDS.solarDay) - A0_SOLARDAY) - Math.PI + THREE.MathUtils.degToRad(city.longitudeDeg);

  const moonRad = (angle(ASTRO_IDS.moonArbor) - A0_MOONARBOR) * MOON_DISC_RATIO + MOON_MOUNT;
  const moonAgeDays = wrap01(-moonRad / TWO_PI) * MOON_DISC_PERIOD_DAYS % SYNODIC_MONTH;

  const yearPhase = wrap01((angle(ASTRO_IDS.annual) - A0_ANNUAL) / TWO_PI);
  const solarLongitudeDeg = solarLongitudeAtPhase(yearPhase);
  const zodiacIndex = Math.floor(solarLongitudeDeg / 30) % 12;

  const sunHours = (id: string, geom: FollowerGeometry, refHour: number): number => (
    refHour + followerHandRad(geom, angle(id)) / SUN_HAND_RAD_PER_HOUR
  );
  const sunriseHours = sunHours(ASTRO_IDS.sunriseFollower, SUNRISE_FOLLOWER, SUNRISE_REF_HOUR);
  const sunsetHours = sunHours(ASTRO_IDS.sunsetFollower, SUNSET_FOLLOWER, SUNSET_REF_HOUR);

  return {
    siderealDiscRad: sidDisc,
    meanSunRad,
    siderealMinuteRad: sidMinute,
    siderealHours,
    moonDiscRad: moonRad,
    moonAgeDays,
    yearPhase,
    solarLongitudeDeg,
    zodiacIndex,
    seasonIndex: Math.floor(solarLongitudeDeg / 90) % 4,
    sunriseHours,
    sunsetHours,
    dayLengthHours: sunsetHours - sunriseHours,
  };
}

/** 초기값(그래프가 아직 한 번도 평가되지 않았을 때). */
export function initialAstroReadout(): AstroReadout {
  return {
    siderealDiscRad: 0, meanSunRad: 0, siderealMinuteRad: 0, siderealHours: 0,
    moonDiscRad: 0, moonAgeDays: 0,
    yearPhase: 0, solarLongitudeDeg: 280, zodiacIndex: 9, seasonIndex: 3,
    sunriseHours: 7, sunsetHours: 17, dayLengthHours: 10,
  };
}

/** 테스트가 캠 오라클을 그대로 쓸 수 있게 재노출한다. */
export { moonAge, equationOfTime, sunTimes, localSiderealTime };
