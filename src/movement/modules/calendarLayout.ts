// 퍼페추얼 캘린더 기구가 함께 쓰는 층·축 자리·스타·점퍼·핑거의 치수(그룹 B)
import { CENTER_TUBE } from './hardware';
import { fingerLoop, solveJumper, starPitch, type IndexStar, type Jumper } from './indexWorks';
import { direction, polar, type Loop, type Pt } from './planarContact';

const DEG = Math.PI / 180;

/**
 * 층(두께 가운데의 z, mm). u층은 날짜 스네일 위에서 앞 플레이트까지, l층은 배럴 브릿지에서 날짜 스네일 아래까지다. 핑거와 그 핑거가
 * 미는 스타는 반드시 같은 층에 있고, 같은 축의 다른 부품은 층을 나눈다.
 * - u1 날짜·요일 스타와 핑거, u2 월 핑거와 월 스타, u3 월말 이와 폴, u4 가림판의 벽, u5 열두 달 캠·그랑 르비에·가림판, u6 2월 위성의 기어
 * - l1 자정 캠에서 핑거 축으로 가는 기어, l2 자정 캠에서 히브리 핑거 축으로 가는 기어, l4 24시간 휠·주차 스타와 핑거, l5 자정 캠·주차 이와 폴, l6 주차 가림 레버와 날짜 고리
 */
export const CAL_LAYER = {
  u1: 11.62, u2: 11.86, u3: 12.10, u4: 12.34, u5: 12.58, u6: 12.82,
  l1: 9.83, l2: 10.07, l4: 10.55, l5: 10.79, l6: 11.03,
} as const;
/** 층 하나의 판 두께(mm). */
export const CAL_THICKNESS = 0.22;

/** 축의 자리(mm). */
export const CAL_AXIS = {
  date: [0, 0],
  day: [0, 10],
  month: [-13.045, 5.218],
  week: [-9, 12],
  /** 날짜·요일 핑거와 월말 폴을 싣는 축. */
  finger: [8.47, 8.5],
  /** 층간 전달 아버. 모션 웍스의 아워 휠(피치 반지름 8)과 위 휠(5)이 물리는 거리에 있다. */
  transfer: polar(13, 16.276 * DEG),
  /** 24시간 휠과 자정 캠. 히브리 날짜 축을 감싼 관 위에서 돈다. */
  midnight: [17.5, 7.15],
} as const satisfies Record<string, Pt>;

/** 스타의 잇수와 이끝·이뿌리 반지름(mm). */
export const CAL_STAR = {
  date: { teeth: 31, tip: 6.4, root: 5.8 },
  day: { teeth: 7, tip: 3.0, root: 2.3 },
  month: { teeth: 12, tip: 4.95, root: 4.25 },
  week: { teeth: 53, tip: 5.5, root: 5.0 },
} as const satisfies Record<string, IndexStar>;
export type CalStar = keyof typeof CAL_STAR;
/** 스타가 도는 방향(앞에서 볼 때 반시계 +). 바깥에서 미는 핑거와 늘 반대다. */
export const CAL_SPIN: Readonly<Record<CalStar, 1 | -1>> = { date: -1, day: -1, month: 1, week: 1 };

/** 점퍼의 피벗: 스타 중심에서 본 거리(mm)·방위(도)와, 부리가 닿는 쪽. */
const JUMPER_SEAT: Readonly<Record<CalStar, readonly [number, number, 1 | -1]>> = {
  date: [9.9, -85, 1], day: [5.6, 93, -1], month: [8.5, -106, -1], week: [8.5, 44, 1],
};
export const CAL_JUMPER = Object.fromEntries((Object.keys(CAL_STAR) as CalStar[]).map((key) => {
  const [r, a, side] = JUMPER_SEAT[key];
  return [key, solveJumper(CAL_STAR[key], CAL_AXIS[key], polar(r, a * DEG, CAL_AXIS[key]), side, CAL_SPIN[key])];
})) as Record<CalStar, Jumper>;

/** 점퍼 스프링이 팔을 미는 자리와 날의 길이(mm). */
export const JUMPER_SPRING: Readonly<Record<CalStar, readonly [number, number]>> = {
  date: [4.6, 4.2], day: [3.4, 3.8], month: [4.6, 4.2], week: [4.4, 4.0],
};

/** 센터 튜브에 끼운 날짜 부품들의 보어를 정하는 튜브 반지름(mm). */
export const TUBE_RADIUS = CENTER_TUBE.outer;

/**
 * 자정에 핑거 축이 도는 구간: 튕기기 시작하는 날짜 핑거의 방위(rad)와 튕기는 각(rad). 월말 폴, 요일, 날짜의 차례로 민다.
 */
export const FLICK_START = 150 * DEG;
export const FLICK = 100 * DEG;
/** 날짜 핑거의 길이(mm). 하나가 요일 스타를 지나 날짜 스타까지 차례로 민다. */
export const DATE_FINGER = 5.8;
export const dateFingerLoop = (): Pt[] => fingerLoop(DATE_FINGER);

/** 날짜 스타의 각(rad). n일에 앉은 자세는 −(n − 1)칸이다. */
export const datePitch = starPitch(CAL_STAR.date);
/**
 * 스타와 함께 도는 캠의 계단이 오르내리는 자리(스타의 진행, 칸): 경사의 한가운데와 폭. 핑거가 스타를 밀고 있는 동안에 레버를 다 들어, 점퍼가 나머지를
 * 혼자 끌어당길 때는 들 것이 없게 한다.
 */
export const CAM_RISE = { date: [0.38, 0.62], month: [0.28, 0.46] } as const;
/** 월 핑거의 길이(mm)와, 1일 자세에서 스타의 각 0일 때의 방위(rad). 31일에서 1일로 넘어가는 동안에만 월 스타에 닿는다. */
export const MONTH_FINGER = { reach: 9.42, root: 1.9, tip: 0.1, offset: 2.3 * DEG } as const;
export const MONTH_FINGER_ANGLE = direction(CAL_AXIS.date, CAL_AXIS.month) + 30.5 * datePitch + MONTH_FINGER.offset;
export const monthFingerLoop = (): Pt[] => fingerLoop(MONTH_FINGER.reach, MONTH_FINGER.root, 0.4, MONTH_FINGER.tip);

/** 축의 좌표로 그린 고리를 각 a로 돌려 그 축의 자리에 놓는다. */
export const placed = (loop: Loop, a: number, [cx, cy]: Pt): Pt[] => {
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  return loop.map(([x, y]): Pt => [cx + cs * x - sn * y, cy + sn * x + cs * y]);
};
