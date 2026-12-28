// 월말 이송(그룹 B): 열두 달 캠과 2월 위성 캠을 읽는 그랑 르비에가 가림판을 돌리고, 가림판이 놓아준 폴이 남은 날들을 한 번에 민다
import { capsuleLoop, discLoop, pathLoops } from '../../geometry/outlineUnion';
import { followerAngle, camRadiusFromFollower, followerEnvelopeProfile, steppedCamProfile, type CamProfile } from '../graph';
import { CAL_AXIS, CAM_RISE, datePitch, placed } from './calendarLayout';
import { direction, distance, loopDistance, polar, settle, turn, turnLoop, type Pt } from './planarContact';
import { sideSpring, sideSpringSwing, type SideSpring } from './repeaterTrigger';

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;
const F = CAL_AXIS.finger;
const O = CAL_AXIS.date;

export type MonthLength = 28 | 29 | 30 | 31;
export const MONTH_LENGTHS: readonly MonthLength[] = [28, 29, 30, 31];

// ────────────────────────────────────────────────────────────────────────────
// 1. 월말 이와 폴 — 폴의 각 hub는 핑거 축에서 날짜 스타 중심을 볼 때가 0이다
// ────────────────────────────────────────────────────────────────────────────

/** 날짜 스타와 함께 도는 원판의 하나뿐인 이. 28일부터 폴이 닿는 자리에 들어온다. */
export const MONTH_END_TOOTH = { base: 4.5, tip: 6.9, foot: 0.2, half: 0.11 } as const;
/** 폴이 이를 밀기 시작하는 28일의 자리: 두 축을 잇는 선에서 1.22칸 앞. */
const TOOTH_28 = direction(O, F) + 1.22 * datePitch;
/** 날짜 스타의 각이 0(1일)일 때 이의 방위(rad). */
export const TOOTH_ANGLE = TOOTH_28 + 27 * datePitch;
export const monthEndToothLoop = (): Pt[] => {
  const { base, tip, foot, half } = MONTH_END_TOOTH;
  return [[base, -foot], [tip, -half], [tip, half], [base, foot]];
};

/** 날짜 핑거보다 앞서 도는 폴의 각(rad). */
export const PAWL_LEAD = 45 * DEG;
/** 핑거의 방위에서 폴의 hub 각을 얻는다. */
export const pawlHub = (fingerAzimuth: number): number => fingerAzimuth + PAWL_LEAD - direction(F, O);

/**
 * 폴: 날의 뿌리(허브의 팔 끝)와 부리, 부리에서 위로 선 핀(핑거 축이 원점, 부리 쪽이 +X, mm). 뿌리가 부리보다 뒤에서 따라오므로
 * 이를 밀 때의 힘은 폴을 바깥으로 세우고, 폴을 접는 것은 가림판의 벽뿐이다.
 */
export const PAWL = {
  root: [2.9, -3.7] as Pt, reach: 5.8, neck: 4.75, foot: 0.3, half: 0.12, width: 0.09,
  /** 날의 끝이 부리에 박히는 자리. */
  heel: [4.7, -0.2] as Pt, pin: [4.75, 0] as Pt, pinRadius: 0.15,
} as const;
export const pawlBeakLoop = (): Pt[] => [[PAWL.neck, -PAWL.foot], [PAWL.reach, -PAWL.half], [PAWL.reach, PAWL.half], [PAWL.neck, PAWL.foot]];
/** 폴이 접힐 수 있는 가장 큰 각(rad). */
const FOLD_LIMIT = 0.5;

/** 허브의 판(핑거 축이 원점, 부리 쪽이 +X): 날의 뿌리를 무는 집게와, 날 바깥에 붙어 부리가 이를 밀 때 날을 받치는 받침. */
export const pawlHubLoops = (): Pt[][] => pawlArmLoops(PAWL.root, PAWL.heel, 2.6);
/** 폴 날의 둥근 뿌리 반지름과, 그것을 무는 집게의 안·바깥 반지름(mm). 집게는 날이 접히는 쪽으로 벌어져 있다. */
export const PAWL_ROOT = { radius: 0.2, inner: 0.21, outer: 0.48, open: [0.35, 0.52] } as const;
/** 뿌리 root에서 부리 heel로 뻗은 날을 무는 폭 arm의 팔과, 날의 바깥쪽에 나란히 선 받침. 팔은 반지름 hub의 눈에서 뻗는다. */
export function pawlArmLoops(root: Pt, heel: Pt, stop: number, hub = 0.95, arm = 0.5): Pt[][] {
  const { inner, outer, open } = PAWL_ROOT;
  const along = direction(root, heel);
  const side = Math.cos(along - Math.PI / 2) > 0 ? -1 : 1;
  const [from, to] = side > 0 ? [open[0], TWO_PI - open[1]] : [open[1], TWO_PI - open[0]];
  const arc = Array.from({ length: 25 }, (_, i) => along + from + ((to - from) * i) / 24);
  const foot = polar(0.52, direction(root, [0, 0]), root);
  const seat = polar(0.265, along + (side * Math.PI) / 2, polar(0.35, along, root));
  return [
    discLoop([0, 0], hub), capsuleLoop([0, 0], foot, arm), capsuleLoop(seat, polar(stop, along, seat), 0.4),
    [...arc.map((a) => polar(outer, a, root)), ...arc.reverse().map((a) => polar(inner, a, root))],
  ];
}

/** 가림판의 벽: 핀을 안쪽으로 눌러 두는 호의 안 반지름과 두께, 핀을 받아들이는 벌어진 끝(mm, rad). */
const RAIL = { inner: 4.07, width: 0.4, length: 60 * DEG, mouth: 16 * DEG, flare: 1.15 } as const;
/** 가림판의 벽. 핀이 빠져나가는 끝이 각 0에 온다. */
export const railLoop = (): Pt[] => {
  const { inner, width, length, mouth, flare } = RAIL;
  const at = (i: number): [number, number] => {
    const a = (-length * i) / 24;
    return [inner + flare * Math.max(0, (-a - length + mouth) / mouth), a];
  };
  const steps = Array.from({ length: 25 }, (_, i) => at(i));
  return [...steps.map(([r, a]) => polar(r, a)), ...steps.reverse().map(([r, a]) => polar(r + width, a))].reverse();
};
const RAIL_LOOP = railLoop();

/** 폴의 자리와 가림판 벽의 끝 자리(둘 다 hub 각)에서 폴이 접힌 각(rad). */
export function pawlFold(hub: number, railEnd: number): number {
  const at = hub - railEnd - TWO_PI * Math.round((hub - railEnd) / TWO_PI);
  if (at > 0.2 || at < -RAIL.length - 0.2) return 0;
  return settle(FOLD_LIMIT, 0, (fold) => loopDistance(turn(turn(PAWL.pin, fold, PAWL.root), at), RAIL_LOOP) > PAWL.pinRadius, 40);
}

/** 달의 길이마다 가림판 벽이 끝나야 하는 hub 각(rad). 그 달의 마지막 날보다 앞선 날의 이는 접힌 채 지나친다. */
export const railEndFor = (length: MonthLength): number => (19.2 - 13.8 * (31 - length)) * DEG;

/** 월말 이가 날짜 스타의 각 dateAngle에 있을 때의 윤곽(월드). */
export const toothAt = (dateAngle: number): Pt[] => placed(monthEndToothLoop(), TOOTH_ANGLE + dateAngle, O);
/** 폴의 부리가 hub 각에서 fold만큼 접힌 윤곽(월드). */
export const beakAt = (hub: number, fold: number): Pt[] => (
  placed(pawlBeakLoop().map((p) => turn(p, fold, PAWL.root)), hub + direction(F, O), F)
);

// ────────────────────────────────────────────────────────────────────────────
// 2. 그랑 르비에 — 왼쪽 롤러로 캠을 읽고 오른쪽 끝의 원판으로 가림판을 돌린다
// ────────────────────────────────────────────────────────────────────────────

const MONTH = CAL_AXIS.month;
export const BASCULE_PIVOT: Pt = [-7.1, 7.5];
/** 가림판의 홈에 든 르비에 끝의 원판 반지름과 홈의 반폭, 르비에의 팔 폭(mm). */
export const FORK = { radius: 0.32, half: 0.34, arm: 0.5 } as const;
/** 가림판의 홈이 29.5일(한가운데)에서 향하는 방위(rad)와, 그때 홈 속 원판까지의 거리(mm). */
const FORK_MID = 180 * DEG;
const FORK_REACH = 3.6;
/** 가림판의 각은 홈의 방위다. 벽의 끝은 홈에서 이만큼 돌아간 자리에 있다(rad). */
export const RAIL_FROM_FORK = direction(F, O) + TWO_PI + (railEndFor(29) + railEndFor(30)) / 2 - FORK_MID;
/** 가림판의 각에서 벽 끝의 hub 각을 얻는다. */
export const railEndAt = (shieldAngle: number): number => shieldAngle + RAIL_FROM_FORK - direction(F, O) - TWO_PI;

/** 르비에의 축에서 오른쪽 끝까지의 길이(mm). */
const FORK_ARM = distance(BASCULE_PIVOT, polar(FORK_REACH, FORK_MID, F));
/** 르비에의 오른쪽 팔이 향한 방위에서 가림판의 각(rad)을 얻는다. */
export const shieldAngleAt = (armAzimuth: number): number => {
  const a = direction(F, polar(FORK_ARM, armAzimuth, BASCULE_PIVOT));
  return a < 0 ? a + TWO_PI : a;
};
/** 가림판을 각 shield에 세우는 르비에 오른쪽 팔의 방위(rad). */
const armAzimuthFor = (shield: number): number => {
  let [lo, hi] = [-0.4, 0.5];
  for (let i = 0; i < 50; i += 1) {
    const mid = (lo + hi) / 2;
    // 팔이 내려갈수록 가림판의 각은 커진다.
    if (shieldAngleAt(mid) > shield) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
};

/** 르비에의 롤러가 캠을 읽는 기하. */
export const BASCULE_GEOMETRY = {
  pivotDistance: distance(MONTH, BASCULE_PIVOT), pivotAngle: direction(MONTH, BASCULE_PIVOT), armLength: 4.2, rollerRadius: 0.35, orientation: -1,
} as const;
/** 31일 칸의 캠 반지름(mm). */
const RADIUS_31 = 4.95;
/** 롤러의 팔이 오른쪽 팔에서 돌아간 각(rad). */
export const NOSE_FROM_ARM = followerAngle(() => RADIUS_31, BASCULE_GEOMETRY, 0) - armAzimuthFor(railEndFor(31) - RAIL_FROM_FORK + direction(F, O) + TWO_PI);

/** 달의 길이마다 캠의 반지름(mm). 가림판이 railEndFor 자리에 서도록 거꾸로 푼 값이다. */
export const MONTH_CAM_RADIUS = Object.fromEntries(MONTH_LENGTHS.map((length) => [
  length, camRadiusFromFollower(BASCULE_GEOMETRY, armAzimuthFor(railEndFor(length) - RAIL_FROM_FORK + direction(F, O) + TWO_PI) + NOSE_FROM_ARM),
])) as Record<MonthLength, number>;

/** 그 달의 길이를 읽는 르비에의 각(롤러 팔의 방위, rad). */
export const basculeAngleFor = (length: MonthLength): number => followerAngle(() => MONTH_CAM_RADIUS[length], BASCULE_GEOMETRY, 0);
/** 르비에의 각에서 가림판의 각을 얻는다. */
export const shieldFor = (lever: number): number => shieldAngleAt(lever - NOSE_FROM_ARM);

/** 르비에의 판(피벗이 원점, 롤러 팔이 +X). 롤러가 가장 깊은 2월 칸에 있을 때도 이웃한 31일 칸 위로 비켜 간다. */
export function basculeLoops(): Pt[][] {
  const lever = basculeAngleFor(28);
  const roller = polar(BASCULE_GEOMETRY.armLength, lever, BASCULE_PIVOT);
  const above = direction(MONTH, roller);
  const arm = lever - NOSE_FROM_ARM;
  const tip = polar(FORK_ARM, arm, BASCULE_PIVOT);
  const neck = polar(FORK_ARM - 1.4, arm, BASCULE_PIVOT);
  const loops = [
    discLoop(BASCULE_PIVOT, 0.75),
    ...pathLoops([BASCULE_PIVOT, polar(5.8, above - 18 * DEG, MONTH), polar(5.6, above, MONTH), roller], FORK.arm),
    capsuleLoop(BASCULE_PIVOT, neck, FORK.arm), capsuleLoop(neck, tip, 0.2), discLoop(tip, FORK.radius),
  ];
  return loops.map((loop) => turnLoop(loop.map(([x, y]): Pt => [x - BASCULE_PIVOT[0], y - BASCULE_PIVOT[1]]), -lever));
}

const SHIELD_POSTS: readonly Pt[] = [polar(4.27, RAIL_FROM_FORK - 6 * DEG), polar(4.27, RAIL_FROM_FORK - 26 * DEG), polar(5.25, -13 * DEG)];
/** 가림판의 판(핑거 축이 원점, 홈이 +X). 홈의 두 갈래와, 벽을 받치는 살. */
export const shieldLoops = (): Pt[][] => {
  const y = FORK.half + 0.01 + 0.18;
  return [
    discLoop([0, 0], 0.95), capsuleLoop([0.5, y], [4.1, y], 0.36), capsuleLoop([0.5, -y], [4.1, -y], 0.36),
    ...SHIELD_POSTS.slice(0, 2).map((p) => capsuleLoop([0, 0], p, 0.42)), capsuleLoop([0.5, -y - 0.05], SHIELD_POSTS[2], 0.42),
  ];
};
/** 벽이 살의 밑에 매달리는 자리. 르비에의 끝이 벽 위를 지나가므로 벽은 여기서만 살에 닿는다. */
export const shieldPostLoops = (): Pt[][] => SHIELD_POSTS.map((p) => discLoop(p, 0.16));
export const shieldRailLoop = (): Pt[] => turnLoop(railLoop(), RAIL_FROM_FORK);

/** 르비에의 롤러를 캠에 붙이는 판스프링. 오른쪽 팔을 밑에서 떠받친다. 28일 자세에서 이미 set만큼 휘어 있다. */
export const BASCULE_SPRING = { along: 4.6, root: [4.4, 4.7] as Pt, width: 0.1, set: 0.15 } as const;
const springArm = (): number => basculeAngleFor(28) - NOSE_FROM_ARM;
export const basculeSpring = (): SideSpring => sideSpring(
  BASCULE_PIVOT, springArm(), FORK.arm, BASCULE_SPRING.along, BASCULE_SPRING.root, BASCULE_SPRING.width,
  basculeAngleFor(31) - basculeAngleFor(28), BASCULE_PIVOT, -1,
);
/** 르비에가 각 lever에 있을 때 스프링이 28일 자세에서 돈 각(rad). 르비에가 크게 돌아 비례식으로는 모자라 접점을 그대로 푼다. */
export const basculeSpringSwing = (spring: SideSpring, lever: number): number => (
  sideSpringSwing(spring, BASCULE_PIVOT, springArm(), FORK.arm, BASCULE_SPRING.along, lever - basculeAngleFor(28), BASCULE_PIVOT, -1)
);

// ────────────────────────────────────────────────────────────────────────────
// 3. 열두 달 캠과 2월 위성 캠
// ────────────────────────────────────────────────────────────────────────────

/** 열두 달 캠의 칸별 달 길이(0 = 1월). 2월 칸은 비어 있고, 그 자리에 온 위성 캠의 면이 28일이나 29일을 정한다. */
export const MONTH_CAM_LENGTHS: readonly MonthLength[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** 4년 주기의 해마다 2월 칸 바깥을 보는 위성 캠 면의 달 길이. 네 면 가운데 하나만 높다. */
export const FEBRUARY_FACES: readonly MonthLength[] = [28, 28, 28, 29];

/** 두 캠이 정하는 달의 길이. 퍼페추얼 캘린더의 유일한 달 길이 출처다. */
export const monthLengthFromCams = (monthStep: number, cycleYear: number): MonthLength => (
  monthStep === 1 ? FEBRUARY_FACES[cycleYear] : MONTH_CAM_LENGTHS[monthStep]
);

const monthPitch = TWO_PI / 12;
/** 그 해의 캠을 읽는 운동 법칙. 월 스타는 반시계로 도므로 달이 지날수록 앞선 프로파일 각이 피벗 앞에 온다. */
const camLaw = (cycleYear: number): CamProfile => steppedCamProfile(
  (i) => MONTH_CAM_RADIUS[monthLengthFromCams((12 - i) % 12, cycleYear)], 12, BASCULE_GEOMETRY.pivotAngle - CAM_RISE.month[0] * monthPitch, CAM_RISE.month[1],
);
const CAM_LAWS = [0, 1, 2, 3].map(camLaw);
/** 1973년 1월부터 넘어온 칸수를 모두 더한 월 스타의 각에서 르비에의 각을 푼다. */
export function basculeAngleAt(monthAngle: number): number {
  const month = Math.floor(monthAngle / monthPitch + 0.5);
  return followerAngle(CAM_LAWS[((Math.floor(month / 12) % 4) + 4) % 4], BASCULE_GEOMETRY, monthAngle);
}

/** 앞 플레이트에 고정한 태양 휠과 위성 휠의 잇수와 모듈. 월 스타가 한 바퀴 돌 때 위성은 캐리어에서 3/4바퀴를 돈다. */
export const SATELLITE = { module: 0.16, sun: 15, teeth: 20, orbit: 2.8, post: 0.25, pocket: 1.62 } as const;
/** 월 스타의 각이 0일 때 위성 축이 있는 방위(rad). 2월에 르비에의 롤러 밑으로 온다. */
export const SATELLITE_AZIMUTH = direction(MONTH, polar(BASCULE_GEOMETRY.armLength, basculeAngleFor(28), BASCULE_PIVOT)) - monthPitch;
/** 월 스타의 각에서 캐리어에 대한 위성의 각. 29일 면(위성의 +X)이 윤년의 2월에 바깥을 본다. */
export const satelliteAngleAt = (monthAngle: number): number => (
  SATELLITE_AZIMUTH + (SATELLITE.sun / SATELLITE.teeth) * (monthAngle - (3 * TWO_PI + monthPitch))
);
/** 위성의 각에서 4년 주기의 몇째 해인지(0~3) 읽는다. 월 스타의 달 안에서 넘어온 만큼은 뺀다. */
export const cycleYearFromSatellite = (satellite: number, monthStep: number): number => {
  const turns = (satellite - satelliteAngleAt(monthStep * monthPitch)) / TWO_PI;
  return ((Math.round((turns - Math.floor(turns)) * 4) * 3) % 4 + 4) % 4;
};
/** 위성 캠의 외형. */
export const satelliteProfile: CamProfile = steppedCamProfile(
  (i) => MONTH_CAM_RADIUS[i === 0 ? 29 : 28] - SATELLITE.orbit, 4, -Math.PI / 4, 0.5,
);

/** 열두 달 캠의 윤곽(월 스타의 각 0). 2월 칸에는 위성 캠이 도는 둥근 자리가 파여 있다. */
export function monthCamLoop(samples = 480): Pt[] {
  const outline = followerEnvelopeProfile(CAM_LAWS[0], BASCULE_GEOMETRY);
  const center = polar(SATELLITE.orbit, SATELLITE_AZIMUTH);
  const inside = (p: Pt): boolean => distance(p, center) < SATELLITE.pocket;
  const rim = Array.from({ length: samples }, (_, i): Pt => {
    const a = SATELLITE_AZIMUTH + Math.PI + (TWO_PI * i) / samples;
    return polar(outline(a), a);
  });
  const first = rim.findIndex(inside);
  const last = rim.length - 1 - [...rim].reverse().findIndex(inside);
  const [a, b] = [direction(center, rim[first - 1]), direction(center, rim[last + 1])];
  // 캠의 살 쪽(월 축을 보는 쪽)으로 시계 방향으로 돌아 자리의 벽을 잇는다.
  const sweep = ((a - b) % TWO_PI + TWO_PI) % TWO_PI;
  const wall = Array.from({ length: 25 }, (_, i): Pt => polar(SATELLITE.pocket, a - (sweep * i) / 24, center));
  return [...rim.slice(0, first - 1), ...wall, ...rim.slice(last + 2)];
}
