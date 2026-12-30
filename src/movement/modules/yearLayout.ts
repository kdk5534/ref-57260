// 연도 이송과 연도 디스크가 함께 쓰는 축 자리와 스타의 치수, 디스크에 찍힌 해(그룹 B)
import type { IndexStar } from './indexWorks';
import { polar, type Pt } from './planarContact';

/** 스타의 칸 0에 놓이는 해. 디스크에는 여기서부터 스무 해가 찍혀 있다. */
export const YEAR_DISC_FIRST = 2016;
export const YEAR_STAR = { teeth: 20, tip: 2.8, root: 2.35 } as const satisfies IndexStar;

const STAR: Pt = [-18, 17];
/** 축의 자리(mm). 스타의 축에 연도 디스크가 함께 앉는다. */
export const YEAR_AXIS = { star: STAR, finger: polar(5.7, (220 * Math.PI) / 180, STAR) } as const satisfies Record<string, Pt>;
