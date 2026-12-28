// 히브리력에서 해마다 바뀌는 두 값(그룹 C): 프로그램 링의 바깥 테가 정하는 12·13달과, 골든 넘버 축의 캠이 정하는 욤 키푸르 날짜를 읽는 레버
import { toothOutline } from '../../geometry/involuteGear';
import { HAND_MODULE } from '../../geometry/handWheel';
import { capsuleLoop, discLoop, pathLoops } from '../../geometry/outlineUnion';
import { BLADE_WIDTH } from '../../geometry/flatPart';
import {
  camRadiusFromFollower, followerAngle, followerEnvelopeProfile, steppedCamProfile, type CamProfile, type FollowerGeometry,
} from '../graph';
import { HEB_AXIS, HEB_LAYER, HEB_THICKNESS, RING_CENTER, RING_SLOTS } from './hebrewLayout';
import { HEBREW_CYCLE_YEARS, LEAP_GOLDEN_NUMBERS, YOM_KIPPUR_DAYS } from './hebrewProgram';
import { circleMeet, direction, distance, polar, type Pt } from './planarContact';
import { sideSpring, type SideSpring } from './repeaterTrigger';

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;

/** 부채꼴 이(피벗이 원점)의 둘레: 방위 k번째 이를 가운데 두고 양옆으로 half개씩 두른 이와, 이뿌리에서 눈으로 모이는 두 옆변. */
function sectorLoop(teeth: number, k: number, half: number): Pt[] {
  const outline = toothOutline({ module: HAND_MODULE, teeth, thickness: 1, flankSamples: 3 });
  const per = outline.length / teeth;
  const gap = (i: number): Pt => polar(outline[0].length(), ((k + i) * TWO_PI) / teeth);
  const rim = Array.from({ length: (2 * half + 1) * per }, (_, i): Pt => {
    const p = outline[(((k - half) * per + i) % outline.length + outline.length) % outline.length];
    return [p.x, p.y];
  });
  return [[0, 0], gap(-half - 0.5), ...rim, gap(half + 0.5)];
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 12달·13달 — 링의 바깥 테를 읽는 윤년 레버
// ────────────────────────────────────────────────────────────────────────────

/** 12시 오른쪽 바늘의 관. 레버의 부채꼴이 이 관의 12날에 물려 여섯 배로 돌린다. */
const LEAP_HAND: Pt = [16.5, 23];
export const LEAP_SECTOR = { teeth: 72, pinion: 12, half: 3 } as const;
export const LEAP_LEVER_PIVOT = circleMeet(RING_CENTER, 26.2, LEAP_HAND, ((LEAP_SECTOR.teeth + LEAP_SECTOR.pinion) * HAND_MODULE) / 2, -1);
/** 링 바깥 테의 윤년 트랙(mm). 13달짜리 해의 13칸이 높다. */
export const LEAP_TRACK = { common: 24.28, leap: 24.58 } as const;
export const LEAP_FOLLOWER: FollowerGeometry = {
  pivotDistance: 26.2, pivotAngle: direction(RING_CENTER, LEAP_LEVER_PIVOT), armLength: 2.6, rollerRadius: 0.25, orientation: 1,
};
/**
 * 트랙의 운동 법칙. 링은 시계 방향으로 돌아 칸 k에서 피벗 방향에 프로파일 각 pivotAngle + k칸이 온다. 해가 바뀌는 엘룰과 티슈레이 사이에서만
 * 오르내리도록, 한 해 폭의 앞뒤를 반 칸씩 물려 둔다.
 */
const YEAR = TWO_PI / HEBREW_CYCLE_YEARS;
const isLeap = (year: number): boolean => LEAP_GOLDEN_NUMBERS.includes(year + 1);
export const leapTrackProfile: CamProfile = steppedCamProfile(
  (year) => (isLeap(year) ? LEAP_TRACK.leap : LEAP_TRACK.common), HEBREW_CYCLE_YEARS, LEAP_FOLLOWER.pivotAngle - YEAR / 26, 0.8 / 13,
);
export const leapTrackOutline = (): CamProfile => followerEnvelopeProfile(leapTrackProfile, LEAP_FOLLOWER, RING_SLOTS * 40);
export const leapLeverAt = (ringAngle: number): number => followerAngle(leapTrackProfile, LEAP_FOLLOWER, ringAngle);
/** 평년·윤년 자세의 레버 각(rad)과, 그 가운데에서 한쪽으로 도는 각(도). */
export const LEAP_LEVER_ANGLE = {
  common: followerAngle(() => LEAP_TRACK.common, LEAP_FOLLOWER, 0), leap: followerAngle(() => LEAP_TRACK.leap, LEAP_FOLLOWER, 0),
} as const;
export const LEAP_LEVER_SWING_DEG = ((LEAP_LEVER_ANGLE.leap - LEAP_LEVER_ANGLE.common) * 90) / Math.PI;
/** 팔의 폭과, 롤러를 문 끝의 폭(mm). 끝은 트랙에 닿지 않게 롤러보다 좁다. */
const LEAP_ARM = { width: 0.45, tip: 0.3, taper: 1.5 } as const;
/** 레버의 판(피벗이 원점, 롤러 팔이 +X). */
export const leapLeverLoops = (): Pt[][] => [
  discLoop([0, 0], 0.7), capsuleLoop([0, 0], [LEAP_ARM.taper, 0], LEAP_ARM.width), capsuleLoop([0, 0], [LEAP_FOLLOWER.armLength, 0], LEAP_ARM.tip),
];
/** 레버와 한 몸으로, 한 층 위에서 바늘 관을 돌리는 부채꼴. */
export const leapSectorLoops = (): Pt[][] => {
  const middle = (LEAP_LEVER_ANGLE.common + LEAP_LEVER_ANGLE.leap) / 2;
  const k = Math.round(((direction(LEAP_LEVER_PIVOT, LEAP_HAND) - middle) / TWO_PI) * LEAP_SECTOR.teeth);
  return [discLoop([0, 0], 0.7), sectorLoop(LEAP_SECTOR.teeth, k, LEAP_SECTOR.half)];
};
/** 롤러를 링에 붙이는 판스프링. 평년 자세의 레버를 기준으로 푼다. */
export const leapLeverSpring = (): SideSpring => sideSpring(
  LEAP_LEVER_PIVOT, LEAP_LEVER_ANGLE.common, LEAP_ARM.tip, 2.1, [20.5, 18.6], BLADE_WIDTH, LEAP_LEVER_ANGLE.leap - LEAP_LEVER_ANGLE.common,
);

// ────────────────────────────────────────────────────────────────────────────
// 2. 욤 키푸르의 날짜 — 골든 넘버 축의 19칸 캠을 읽는 레버
// ────────────────────────────────────────────────────────────────────────────

/** 레버의 피벗. 부채꼴이 6시 바늘로 가는 기어 열의 첫 스터드에 선 피니언에 물린다. */
export const KIPPUR_LEVER_PIVOT: Pt = [17.5, -11.2];
export const KIPPUR_PINION: Pt = [13.0128, -14.6725];
/** 그 피니언의 윗면 z(mm). 바늘로 가는 첫 휠의 슬리브가 여기 얹혀 한 몸으로 돈다. */
export const KIPPUR_PINION_TOP_Z = HEB_LAYER.a2 + HEB_THICKNESS / 2;
export const KIPPUR_SECTOR = { teeth: 61, pinion: 10, half: 3 } as const;
/** 피니언과 한 몸인 휠에서 바늘 관까지의 기어비(32날에서 28날로)와, 바늘이 하루에 도는 각(도). */
const KIPPUR_TRAIN = 32 / 28;
export const KIPPUR_DEG_PER_DAY = 2.5;
export const KIPPUR_LEVER_STEP = (KIPPUR_DEG_PER_DAY * DEG * KIPPUR_SECTOR.pinion) / (KIPPUR_SECTOR.teeth * KIPPUR_TRAIN);
export const KIPPUR_FOLLOWER: FollowerGeometry = {
  pivotDistance: distance(HEB_AXIS.golden, KIPPUR_LEVER_PIVOT), pivotAngle: direction(HEB_AXIS.golden, KIPPUR_LEVER_PIVOT),
  armLength: 5.8, rollerRadius: 0.3, orientation: -1,
};
/** 가장 이른 해의 캠 반지름(mm). 날짜가 늦을수록 낮아, 레버가 반시계로 돈다. */
const KIPPUR_CAM_HIGH = 4.1;
const EARLIEST = Math.min(...YOM_KIPPUR_DAYS);
const LATEST = Math.max(...YOM_KIPPUR_DAYS);
const EARLIEST_ANGLE = followerAngle(() => KIPPUR_CAM_HIGH, KIPPUR_FOLLOWER, 0);
/** 욤 키푸르가 9월 day일(9월 1일이 1)인 해의 레버 각(rad)과, 그 역. */
export const kippurLeverAngle = (day: number): number => EARLIEST_ANGLE + (day - EARLIEST) * KIPPUR_LEVER_STEP;
export const kippurDayFromLever = (lever: number): number => Math.round(EARLIEST + (lever - EARLIEST_ANGLE) / KIPPUR_LEVER_STEP);
/** 캠의 운동 법칙. 반시계로 도는 골든 넘버 축이 year칸 넘어오면 피벗 방향에 그해의 칸 한가운데가 온다. */
export const kippurCamProfile: CamProfile = steppedCamProfile(
  (step) => camRadiusFromFollower(KIPPUR_FOLLOWER, kippurLeverAngle(YOM_KIPPUR_DAYS[(HEBREW_CYCLE_YEARS - step) % HEBREW_CYCLE_YEARS])),
  HEBREW_CYCLE_YEARS, KIPPUR_FOLLOWER.pivotAngle - YEAR / 2, 0.8,
);
export const kippurCamOutline = (): CamProfile => followerEnvelopeProfile(kippurCamProfile, KIPPUR_FOLLOWER);
/** 롤러 팔의 폭과, 다음 해의 높은 칸을 비켜 캠 바깥으로 굽은 자리(롤러 팔이 +X, mm). */
const KIPPUR_ARM = { width: 0.4, bend: [[4.6, -0.36], [5.2, -0.36]] as Pt[] } as const;
/** 가장 이른 날짜와 가장 늦은 날짜의 가운데 자세. 부채꼴의 한가운데가 피니언을 향한다. */
const KIPPUR_MIDDLE = kippurLeverAngle((EARLIEST + LATEST) / 2);
/** 레버의 판(피벗이 원점, 롤러 팔이 +X). 반대쪽이 피니언을 돌리는 부채꼴이다. */
export const kippurLeverLoops = (): Pt[][] => [
  discLoop([0, 0], 0.75), ...pathLoops([[0, 0], ...KIPPUR_ARM.bend, [KIPPUR_FOLLOWER.armLength, 0]], KIPPUR_ARM.width),
  sectorLoop(
    KIPPUR_SECTOR.teeth, Math.round(((direction(KIPPUR_LEVER_PIVOT, KIPPUR_PINION) - KIPPUR_MIDDLE) / TWO_PI) * KIPPUR_SECTOR.teeth), KIPPUR_SECTOR.half,
  ),
];
/** 스프링이 가장 덜 휜, 레버가 가장 늦은 날짜(캠의 가장 낮은 칸)에 있는 각(rad). */
export const KIPPUR_LEVER_REST = kippurLeverAngle(LATEST);
/** 롤러를 캠에 붙이는 판스프링. */
export const kippurLeverSpring = (): SideSpring => sideSpring(
  KIPPUR_LEVER_PIVOT, KIPPUR_LEVER_REST + direction([0, 0], KIPPUR_ARM.bend[0]), KIPPUR_ARM.width, 3.2, [18.3, -12.75], BLADE_WIDTH,
  EARLIEST_ANGLE - KIPPUR_LEVER_REST, KIPPUR_LEVER_PIVOT, -1,
);
