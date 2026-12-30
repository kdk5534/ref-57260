// 히브리력 기구가 함께 쓰는 층·축 자리·잇수·스타·점퍼·핑거의 치수(그룹 C)
import { CAL_AXIS, FLICK } from './calendarLayout';
import { fingerLoop, solveJumper, starPitch, type IndexStar, type Jumper } from './indexWorks';
import { circleMeet, direction, polar, type Pt } from './planarContact';
import { HAND_MODULE } from '../../geometry/handWheel';

const DEG = Math.PI / 180;

/**
 * 층(두께 가운데의 z, mm). 앞 플레이트 바깥 면(14.8)과 핸드 웍스의 휠 층(16.6~) 사이를 나눈다. 날짜 축에서는 아워 휠의 짝(윗면 15.63) 위의
 * d1~d3만 쓸 수 있다.
 * - a1 연도 카운터로 가는 기어, a2 욤 키푸르 캠과 레버, a3 욤 키푸르 스타와 핑거, a4 골든 넘버 스타와 핑거
 * - d1 월 이송 핑거와 월 스타, d2 날짜 스타와 핑거·월 축에서 링까지 가는 기어, d3 월말 이와 폴·아다르 이
 * - d4 프로그램 링의 두 트랙과 그것을 읽는 레버·폴의 핀, d5 프로그램 링의 이
 */
export const HEB_LAYER = { a1: 14.93, a2: 15.16, a3: 15.37, a4: 15.58, d1: 15.79, d2: 16.0, d3: 16.21, d4: 16.4, d5: 16.5 } as const;
/** 히브리력 층 부품의 두께와, 링의 두 층(d4·d5)과 그것을 읽는 레버의 두께(mm). */
export const HEB_THICKNESS = 0.14;
export const RING_THICKNESS = 0.1;

/** 기어의 모듈(mm)과 잇수. 월 축에서 짝 축, 이륜, 감속 축을 거쳐 링까지 짝 축 한 바퀴에 링이 1/19바퀴 돈다. */
export const HEB_MODULE = 0.2;
export const HEB_TEETH = {
  finger: 36, month: 20, twin: 20, idler: 40, reduction: 30, ringPinion: 21, ring: 266, golden: 38, year: 20, monthDisc: 14,
} as const;
/** 핑거 축과 자정 캠의 거리(mm)와, 그 1:1 기어의 모듈. */
const FINGER_REACH = 7.1;
export const HEB_FINGER_MODULE = FINGER_REACH / HEB_TEETH.finger;

/** 프로그램 링의 칸수: 13칸짜리 해 열아홉. */
export const RING_SLOTS = 19 * 13;
/** 프로그램 링의 중심. 안쪽 이가 날짜·월·골든 넘버 축을 모두 품고, 바깥 테가 케이스 안쪽과 문페이즈 창 사이를 지난다. */
export const RING_CENTER: Pt = [8.72, -6.65];
/** 월 이름 디스크의 축. 링의 안쪽 이에 바로 물린 14날 피니언이 링 한 칸에 1/13바퀴 돈다. */
export const MONTH_DISC = polar(((HEB_TEETH.ring - HEB_TEETH.monthDisc) * HAND_MODULE) / 2, 190 * DEG, RING_CENTER);
/** 3시 서브다이얼의 중심과, 골든 넘버 축에서 그 관까지의 거리(mm, 37날 휠 둘). */
const GOLDEN_HAND: Pt = [20, 0];
export const GOLDEN_HAND_TEETH = 37;

const DATE: Pt = CAL_AXIS.midnight;
const FINGER = polar(FINGER_REACH, -11.6 * DEG, DATE);
const TWIN = polar(6.56, 236 * DEG, FINGER);
const GOLDEN = circleMeet(TWIN, ((HEB_TEETH.twin + HEB_TEETH.idler) * HEB_MODULE) / 2, GOLDEN_HAND, GOLDEN_HAND_TEETH * HAND_MODULE, 1);
/** 축의 자리(mm). */
export const HEB_AXIS = {
  /** 날짜 스타. 자정 캠의 관 속을 지나 올라온 아버에 박혀 있다. */
  date: DATE,
  /** 날짜 핑거와 월말 폴을 싣는 축. 자정 캠과 1:1로 물려 함께 튕긴다. */
  finger: FINGER,
  /** 월 스타와, 1:1로 물려 반대로 도는 짝. 짝에 아다르 이와 해마다 한 번 미는 핑거 둘이 있다. */
  month: circleMeet(DATE, 7.85, TWIN, HEB_TEETH.month * HEB_MODULE, -1),
  twin: TWIN,
  /** 골든 넘버 스타와 욤 키푸르 스타. 링으로 가는 이륜도 이 축에서 헛돈다. */
  golden: GOLDEN,
  /** 이륜에서 받은 회전을 링의 안쪽 이로 줄여 넘기는 축. */
  reduction: circleMeet(
    RING_CENTER, ((HEB_TEETH.ring - HEB_TEETH.ringPinion) * HAND_MODULE) / 2,
    GOLDEN, ((HEB_TEETH.idler + HEB_TEETH.reduction) * HEB_MODULE) / 2, -1,
  ),
  /** 연도 카운터. 욤 키푸르 캠 밑에 앉는다. */
  year: polar(((HEB_TEETH.golden + HEB_TEETH.year) * HAND_MODULE) / 2, 258 * DEG, GOLDEN),
} as const satisfies Record<string, Pt>;

/**
 * 골든 넘버 아버의 굵기(보석 반지름 기준, mm). 앞 플레이트의 구멍에서만 돌고, 바로 옆 안쪽 면에 선 알람 차동의 스터드가 앉을 살을 남기려고 다른
 * 축보다 가늘다.
 */
export const GOLDEN_ARBOR = 0.7;

export const HEB_STAR = {
  date: { teeth: 30, tip: 4.5, root: 3.9 },
  month: { teeth: 13, tip: 2.7, root: 2.1 },
  golden: { teeth: 19, tip: 3.0, root: 2.5 },
  kippur: { teeth: 19, tip: 3.0, root: 2.5 },
} as const satisfies Record<string, IndexStar>;
export type HebStar = keyof typeof HEB_STAR;
/** 스타가 도는 방향(앞에서 볼 때 반시계 +). */
export const HEB_SPIN: Readonly<Record<HebStar, 1 | -1>> = { date: -1, month: 1, golden: 1, kippur: 1 };
export const HEB_STAR_AXIS: Readonly<Record<HebStar, Pt>> = { date: HEB_AXIS.date, month: HEB_AXIS.month, golden: GOLDEN, kippur: GOLDEN };
export const HEB_STAR_LAYER = { date: 'd2', month: 'd1', golden: 'a4', kippur: 'a3' } as const satisfies Record<HebStar, keyof typeof HEB_LAYER>;

/** 점퍼의 피벗: 스타 중심에서 본 거리(mm)·방위(도)와, 부리가 닿는 쪽. */
const JUMPER_SEAT: Readonly<Record<HebStar, readonly [number, number, 1 | -1]>> = {
  date: [7.8, 95, 1], month: [5.6, -120, -1], golden: [5.8, -54, 1], kippur: [5.8, -150, -1],
};
export const HEB_JUMPER = Object.fromEntries((Object.keys(HEB_STAR) as HebStar[]).map((key) => {
  const [r, a, side] = JUMPER_SEAT[key];
  return [key, solveJumper(HEB_STAR[key], HEB_STAR_AXIS[key], polar(r, a * DEG, HEB_STAR_AXIS[key]), side, HEB_SPIN[key])];
})) as Record<HebStar, Jumper>;
/** 점퍼 스프링이 팔을 미는 자리와 날의 길이(mm). */
export const HEB_JUMPER_SPRING: Readonly<Record<HebStar, readonly [number, number]>> = {
  date: [4.0, 4.0], month: [3.0, 3.4], golden: [3.0, 3.4], kippur: [3.0, 3.4],
};

export const hebDatePitch = starPitch(HEB_STAR.date);
export const hebMonthPitch = starPitch(HEB_STAR.month);
export const hebYearPitch = starPitch(HEB_STAR.golden);

/** 튕기기 시작하는 날짜 핑거의 방위(rad)와 길이(mm). */
export const HEB_FLICK_START = 132 * DEG;
export const HEB_DATE_FINGER = 2.7;
export const hebDateFingerLoop = (): Pt[] => fingerLoop(HEB_DATE_FINGER, 0.8, 0.35, 0.1);
/** 구동 진행 x(0~1)에서 날짜 핑거의 방위(rad). */
export const hebFingerAt = (x: number): number => HEB_FLICK_START + FLICK * x;

/**
 * 월 핑거의 길이(mm)와, 1일 자세에서 스타의 각 0일 때의 방위(rad). 30일에서 1일로 넘어가는 동안에만 월 스타에 닿고, 다 넘어간 자리에서는 이끝
 * 밖에 서서 평년의 슈바트 끝에 스타가 한 칸 더 넘어갈 때 이를 막지 않는다.
 */
export const HEB_MONTH_FINGER = { reach: 5.21, root: 1.2, tip: 0.08 } as const;
export const HEB_MONTH_FINGER_ANGLE = direction(HEB_AXIS.date, HEB_AXIS.month) + 29.5 * hebDatePitch;
export const hebMonthFingerLoop = (): Pt[] => fingerLoop(HEB_MONTH_FINGER.reach, HEB_MONTH_FINGER.root, 0.4, HEB_MONTH_FINGER.tip);

/**
 * 짝 축에서 해마다 한 번 미는 핑거: 길이(mm)와, 티슈레이 자세에서의 방위(rad). 짝 축은 시계 방향으로 돌아, 월 스타가 step칸에서 다음 칸으로
 * 넘어가는 동안 골든 넘버 축을 지난다. 골든 넘버는 엘룰에서 티슈레이로, 욤 키푸르는 티슈레이에서 헤슈반으로 넘어갈 때 민다.
 */
export const HEB_YEAR_FINGER = { golden: { reach: 3.09, step: 12 }, kippur: { reach: 3.17, step: 0 } } as const;
export const hebYearFingerLoop = (key: keyof typeof HEB_YEAR_FINGER): Pt[] => fingerLoop(HEB_YEAR_FINGER[key].reach, 0.8, 0.35, 0.1);
export const hebYearFingerAngle = (key: keyof typeof HEB_YEAR_FINGER): number => (
  direction(TWIN, GOLDEN) + (HEB_YEAR_FINGER[key].step + 0.5) * hebMonthPitch);
