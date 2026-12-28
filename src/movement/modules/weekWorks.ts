// 주차 이송(그룹 B): 월요일마다 핑거가 주차 스타를 한 칸 밀고, 날짜 고리를 읽는 레버가 놓아준 폴이 52주 해의 끝에서 한 칸을 더 민다
import { followerAngle, steppedCamProfile, type CamProfile } from '../graph';
import { CAL_AXIS, CAM_RISE, CAL_STAR, datePitch, placed } from './calendarLayout';
import { fingerLoop, starPitch } from './indexWorks';
import { pawlArmLoops } from './monthEnd';
import { direction, distance, loopDistance, polar, settle, turn, turnLoop, type Pt } from './planarContact';
import { sideSpring, type SideSpring } from './repeaterTrigger';
import { BLADE_WIDTH } from '../../geometry/flatPart';
import { capsuleLoop, discLoop, pathLoops } from '../../geometry/outlineUnion';

const DEG = Math.PI / 180;
const D = CAL_AXIS.day;
const W = CAL_AXIS.week;
const O = CAL_AXIS.date;
/** 요일 축에서 주차 축을 볼 때의 방위와 거리. */
const LINE = direction(D, W);
const SPAN = distance(D, W);
export const dayPitch = starPitch(CAL_STAR.day);
export const weekPitch = starPitch(CAL_STAR.week);

// ────────────────────────────────────────────────────────────────────────────
// 1. 핑거와 폴 — 요일 스타의 축에서 함께 돌며, 일요일에서 월요일로 넘어갈 때만 주차 축을 지난다
// ────────────────────────────────────────────────────────────────────────────

/** 주차 핑거의 길이(mm)와, 넘어가는 한가운데에서 축을 잇는 선보다 앞선 각(rad). */
const FINGER = { reach: SPAN - CAL_STAR.week.tip + 0.06, tip: 0.07, lead: 6 * DEG } as const;
export const weekFingerLoop = (): Pt[] => fingerLoop(FINGER.reach, 1, 0.4, FINGER.tip);
/** 요일 스타의 각이 0(월요일)일 때 핑거의 방위. */
export const WEEK_FINGER_ANGLE = LINE - dayPitch / 2 - FINGER.lead;
/** 폴은 핑거보다 이만큼 늦게 지난다(rad). 핑거가 53주로 넘긴 뒤에 폴이 이를 만난다. */
const PAWL_LAG = 10 * DEG;
export const WEEK_PAWL_ANGLE = WEEK_FINGER_ANGLE + PAWL_LAG;

/** 주차 스타와 함께 도는 원판의 하나뿐인 이. */
export const WEEK_TOOTH = { base: 4.6, tip: 5.45, foot: 0.3, half: 0.08 } as const;
/** 주차 스타의 각이 0(1주)일 때 이의 방위. 53주에 폴이 닿는 자리로 온다. */
export const WEEK_TOOTH_ANGLE = direction(W, D) + 0.9 * weekPitch;
export const weekToothLoop = (): Pt[] => {
  const { base, tip, foot, half } = WEEK_TOOTH;
  return [[base, -foot], [tip, -half], [tip, half], [base, foot]];
};
export const weekToothAt = (weekAngle: number): Pt[] => placed(weekToothLoop(), WEEK_TOOTH_ANGLE + weekAngle, W);

/** 폴(요일 축이 원점, 부리 쪽이 +X, 시계 방향으로 돈다, mm). 뿌리가 부리 뒤에서 따라와 밀 때 바깥으로 선다. */
export const WEEK_PAWL = {
  root: [1.9, 2.3] as Pt, heel: [3.05, 0.2] as Pt, reach: 3.84, neck: 3.1, foot: 0.25, half: 0.08, width: 0.08, pin: [3.1, 0.1] as Pt, pinRadius: 0.13,
} as const;
export const weekBeakLoop = (): Pt[] => {
  const { neck, reach, foot, half } = WEEK_PAWL;
  return [[neck, -foot], [reach, -half], [reach, half], [neck, foot]];
};
export const weekPawlLoops = (): Pt[][] => pawlArmLoops(WEEK_PAWL.root, WEEK_PAWL.heel, 1.3);
export const weekBeakAt = (hub: number, fold: number): Pt[] => (
  placed(weekBeakLoop().map((p) => turn(p, fold, WEEK_PAWL.root)), hub, D)
);

// ────────────────────────────────────────────────────────────────────────────
// 2. 날짜 고리와 가림 레버
// ────────────────────────────────────────────────────────────────────────────

/** 날짜 고리의 높은 자리와 낮은 자리의 반지름, 스네일에 붙는 목의 반지름, 안쪽 구멍(mm). 5~27일에 높아 폴을 접어 둔다. */
export const DATE_RING = { high: 4.7, low: 4.3, neck: 3.85, bore: 3.6 } as const;
export const ringRadiusAt = (step: number): number => (step >= 4 && step < 27 ? DATE_RING.high : DATE_RING.low);

export const WEEK_LEVER_PIVOT: Pt = [3.7, 5.85];
/** 고리를 읽는 코의 자리와 반지름(mm). */
const NOSE = { arm: 3.8, radius: 0.25 } as const;
export const WEEK_LEVER_GEOMETRY = {
  pivotDistance: distance(O, WEEK_LEVER_PIVOT), pivotAngle: direction(O, WEEK_LEVER_PIVOT), armLength: NOSE.arm, rollerRadius: NOSE.radius, orientation: -1,
} as const;
/** 고리의 운동 법칙. 고리가 0(1일)일 때 코가 1일 칸의 한가운데를 읽는다. */
export const dateRingProfile: CamProfile = steppedCamProfile(ringRadiusAt, 31, WEEK_LEVER_GEOMETRY.pivotAngle + (CAM_RISE.date[0] - 1) * datePitch, CAM_RISE.date[1]);
export const WEEK_LEVER_LOW = followerAngle(() => DATE_RING.low, WEEK_LEVER_GEOMETRY, 0);
export const WEEK_LEVER_HIGH = followerAngle(() => DATE_RING.high, WEEK_LEVER_GEOMETRY, 0);

/** 레버 끝의 벽: 고리가 높을 때 요일 축에서 이 거리(mm)까지 다가와, 지나가는 폴의 핀을 안쪽으로 누른다. */
const PAD = { radius: 3, width: 0.45, from: 150 * DEG, to: 222 * DEG, flare: 0.55, mouth: 20 * DEG } as const;
/** 고리가 높을 때의 벽(월드). 핀이 들어오는 쪽(반시계 끝)이 벌어진다. */
const PAD_HIGH: Pt[] = (() => {
  const { radius, width, from, to, flare, mouth } = PAD;
  const at = (i: number): [number, number] => {
    const a = from + ((to - from) * i) / 24;
    return [radius + flare * Math.max(0, (a - to + mouth) / mouth), a];
  };
  const steps = Array.from({ length: 25 }, (_, i) => at(i));
  return [...steps.map(([r, a]) => polar(r + width, a, D)), ...steps.reverse().map(([r, a]) => polar(r, a, D))];
})();
/** 레버의 각이 lever일 때의 벽(월드). */
export const weekPadAt = (lever: number): Pt[] => PAD_HIGH.map((p) => turn(p, lever - WEEK_LEVER_HIGH, WEEK_LEVER_PIVOT));

const FOLD_LIMIT = 0.5;
/** 폴의 방위 hub와 레버의 각에서 폴이 접힌 각(rad, 0 또는 음수). */
export function weekPawlFold(hub: number, lever: number): number {
  const wall = weekPadAt(lever);
  const pin = (fold: number): Pt => {
    const [x, y] = turn(turn(WEEK_PAWL.pin, fold, WEEK_PAWL.root), hub);
    return [x + D[0], y + D[1]];
  };
  if (distance(pin(0), wall[12]) > 5) return 0;
  return settle(-FOLD_LIMIT, 0, (fold) => loopDistance(pin(fold), wall) > WEEK_PAWL.pinRadius, 40);
}

/** 고리가 낮을 때 레버의 꼬리(고리를 읽는 팔의 반대쪽)가 향한 방위와, 그것을 들어 코를 고리에 붙이는 스프링. */
export const WEEK_LEVER_TAIL = { azimuth: -13 * DEG, length: 2.2, width: 0.5 } as const;
export const weekLeverSpring = (): SideSpring => sideSpring(
  WEEK_LEVER_PIVOT, WEEK_LEVER_TAIL.azimuth, WEEK_LEVER_TAIL.width, 1.9, [9.2, 3.2], BLADE_WIDTH, WEEK_LEVER_HIGH - WEEK_LEVER_LOW, WEEK_LEVER_PIVOT, -1,
);
/** 레버의 판(피벗이 원점, 고리를 읽는 팔이 +X). */
export function weekLeverLoops(): Pt[][] {
  const P = WEEK_LEVER_PIVOT;
  // 팔은 고리에서 물러나 지나가고, 코만 고리로 내려온다.
  const nose = polar(NOSE.arm, WEEK_LEVER_HIGH, P);
  const knee: Pt = [nose[0], 6];
  const loops = [
    discLoop(P, 0.8), capsuleLoop(P, knee, 0.5), capsuleLoop(knee, nose, 2 * NOSE.radius), ...pathLoops([knee, [-2.3, 6.1], polar(PAD.radius + 0.6, 215 * DEG, D)], 0.5), PAD_HIGH,
    capsuleLoop(P, polar(WEEK_LEVER_TAIL.length, WEEK_LEVER_TAIL.azimuth + WEEK_LEVER_HIGH - WEEK_LEVER_LOW, P), WEEK_LEVER_TAIL.width),
  ];
  return loops.map((loop) => turnLoop(loop.map(([x, y]): Pt => [x - P[0], y - P[1]]), -WEEK_LEVER_HIGH));
}
