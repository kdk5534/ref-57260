// 히브리력의 월말 이송(그룹 C): 프로그램 링의 단차를 읽는 레버가 벽으로 폴을 접어 두고, 놓아준 폴이 29일 달의 하루와 평년의 아다르 1을 건너뛴다
import { HAND_MODULE, sectorLoop } from '../../geometry/handWheel';
import { capsuleLoop, discLoop, pathLoops } from '../../geometry/outlineUnion';
import { placed } from './calendarLayout';
import { HEB_AXIS, hebDatePitch, hebMonthPitch, RING_CENTER, RING_SLOTS } from './hebrewLayout';
import { PROGRAM_MONTH_LENGTHS, WINDOW_YEAR_MONTHS } from './hebrewProgram';
import { pawlArmLoops } from './monthEnd';
import { circleMeet, direction, loopDistance, polar, settle, turn, turnLoop, type Pt } from './planarContact';
import { sideSpring, type SideSpring } from './sideSpring';
import { BLADE_WIDTH } from '../../geometry/flatPart';

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;
const { date: D, finger: F, twin: X } = HEB_AXIS;

// ────────────────────────────────────────────────────────────────────────────
// 1. 두 개의 이와 폴 — 핑거 축이 튕기며 도는 동안 폴이 날짜 축을 먼저, 짝 축을 나중에 지난다
// ────────────────────────────────────────────────────────────────────────────

interface PushTooth { base: number; tip: number; foot: number; half: number }
const toothOutline = ({ base, tip, foot, half }: PushTooth): Pt[] => [[base, -foot], [tip, -half], [tip, half], [base, foot]];
/** 날짜 스타와 함께 도는 월말 이와, 1일 자세에서의 방위(rad). 29일에 폴이 닿는 자리로 온다. */
export const HEB_MONTH_END_TOOTH = { base: 3.0, tip: 3.68, foot: 0.2, half: 0.1 } as const;
export const HEB_MONTH_END_ANGLE = direction(D, F) + 3 * DEG + 28 * hebDatePitch;
export const hebMonthEndLoop = (): Pt[] => toothOutline(HEB_MONTH_END_TOOTH);
/** 월 스타의 짝과 함께 도는 아다르 이와, 티슈레이 자세에서의 방위(rad). 월 스타가 아다르 1 칸에 오면 폴이 닿는 자리로 온다. */
export const ADAR_TOOTH = { base: 2.2, tip: 3.25, foot: 0.25, half: 0.1 } as const;
export const ADAR_ANGLE = direction(X, F) + 7 * DEG + 5 * hebMonthPitch;
export const adarLoop = (): Pt[] => toothOutline(ADAR_TOOTH);
/** 월말 이와 아다르 이의 윤곽(월드). 인자는 각 부품이 쉬는 자세에서 돈 각이다. */
export const hebMonthEndAt = (angle: number): Pt[] => placed(hebMonthEndLoop(), HEB_MONTH_END_ANGLE + angle, D);
export const adarAt = (angle: number): Pt[] => placed(adarLoop(), ADAR_ANGLE + angle, X);

/** 날짜 핑거보다 앞서 도는 폴의 각(rad). */
export const HEB_PAWL_LEAD = 26 * DEG;
/**
 * 폴(핑거 축이 원점, 부리 쪽이 +X, 반시계로 돈다, mm). 뿌리가 부리 뒤에서 따라와 밀 때 바깥으로 선다. 핀은 프로그램 링의 테 안에서 돌 수 있게
 * 부리에서 안쪽으로 뻗은 팔 끝에 선다.
 */
export const HEB_PAWL = {
  root: [1.75, -2.35] as Pt, heel: [2.86, -0.12] as Pt, reach: 3.5, neck: 2.8, foot: 0.25, half: 0.1, width: 0.08, pin: [1.25, -0.03] as Pt, pinRadius: 0.1, hub: 0.7,
} as const;
export const hebBeakLoop = (): Pt[] => {
  const { neck, reach, foot, half } = HEB_PAWL;
  return [[neck, -foot], [reach, -half], [reach, half], [neck, foot]];
};
/** 부리에서 핀까지 뻗은 팔. */
export const hebPinArmLoop = (): Pt[] => capsuleLoop(HEB_PAWL.pin, [HEB_PAWL.neck + 0.2, HEB_PAWL.pin[1]], 0.2);
export const hebPawlLoops = (): Pt[][] => pawlArmLoops(HEB_PAWL.root, HEB_PAWL.heel, 1.4, HEB_PAWL.hub, 0.66);
/** 폴의 방위 hub(rad)에서 fold만큼 접힌 부리의 윤곽(월드). */
export const hebBeakAt = (hub: number, fold: number): Pt[] => placed(hebBeakLoop().map((p) => turn(p, fold, HEB_PAWL.root)), hub, F);

// ────────────────────────────────────────────────────────────────────────────
// 2. 프로그램 링 — 13달짜리 19년, 247칸이 월 스타와 늘 물려 돈다
// ────────────────────────────────────────────────────────────────────────────

export const ringPitch = TWO_PI / RING_SLOTS;
/** 칸마다 폴을 놓아주는지. 29일 달과, 평년에 없는 아다르 1 자리에서 놓아준다. */
export const RING_OPEN: readonly boolean[] = (() => {
  const out: boolean[] = [];
  let slot = 0;
  for (const months of WINDOW_YEAR_MONTHS) {
    for (let step = 0; step < 13; step += 1) {
      if (months === 12 && step === 5) out.push(true);
      else { out.push(PROGRAM_MONTH_LENGTHS[slot] === 29); slot += 1; }
    }
  }
  return out;
})();
export const ringOpenAt = (slot: number): boolean => RING_OPEN[((slot % RING_SLOTS) + RING_SLOTS) % RING_SLOTS];

/** 링 안쪽 트랙의 반지름(mm). 놓아주는 칸이 깊다. 떨어지는 쪽은 거의 수직이고, 올라오는 쪽은 경사다. */
export const RING_TRACK = { shut: 21.5, open: 21.7, fall: 0.04, rise: 0.15 } as const;

// ────────────────────────────────────────────────────────────────────────────
// 3. 월 길이 레버 — 롤러로 트랙을 읽고, 핑거 축을 감싼 벽으로 폴의 핀을 누른다
// ────────────────────────────────────────────────────────────────────────────

export const LENGTH_LEVER_PIVOT: Pt = polar(19.5, 10.5 * DEG, RING_CENTER);
/** 롤러의 팔 길이와 반지름(mm). */
export const LENGTH_ROLLER = { arm: 3.5, radius: 0.18 } as const;
const leverFor = (track: number): number => (
  direction(LENGTH_LEVER_PIVOT, circleMeet(RING_CENTER, track - LENGTH_ROLLER.radius, LENGTH_LEVER_PIVOT, LENGTH_ROLLER.arm, -1)));
/** 레버의 두 자세(롤러 팔의 방위, rad). 레버가 반시계로 돌면 벽이 물러나 폴을 놓아준다. */
export const LEVER_SHUT = leverFor(RING_TRACK.shut);
export const LEVER_OPEN = leverFor(RING_TRACK.open);

const rollerAt = (lever: number): Pt => polar(LENGTH_ROLLER.arm, lever, LENGTH_LEVER_PIVOT);
/** 놓아주는 칸에서 쉬는 롤러가 칸 시작에서 떨어진 호 길이(mm). */
const REST_ARC = 0.285;
/** 링의 각이 0일 때 칸 0이 시작하는 방위(rad). */
export const RING_PHASE = direction(RING_CENTER, rollerAt(LEVER_OPEN)) - REST_ARC / RING_TRACK.open;

/** 트랙 칸 slot의 윤곽(링 좌표 [방위, 반지름]). 끝 점은 다음 칸의 첫 점과 같다. */
export function ringSlotOutline(slot: number): Array<[number, number]> {
  const radius = (k: number): number => (ringOpenAt(k) ? RING_TRACK.open : RING_TRACK.shut);
  const [before, r, after] = [radius(slot - 1), radius(slot), radius(slot + 1)];
  const a0 = RING_PHASE + slot * ringPitch;
  const a1 = a0 + ringPitch;
  const points: Array<[number, number]> = [[a0, Math.min(before, r)]];
  if (before < r) points.push([a0 + RING_TRACK.fall / r, r]);
  if (after < r) points.push([a1 - RING_TRACK.rise / r, r]);
  points.push([a1, Math.min(after, r)]);
  return points;
}

/** 링이 progress칸(0 이상 한 바퀴 미만) 돌았을 때, 각 lever인 레버의 롤러와 트랙 사이의 틈(mm). */
export function rollerGap(progress: number, lever: number): number {
  const roller = rollerAt(lever);
  const slot = Math.floor((direction(RING_CENTER, roller) - RING_PHASE) / ringPitch + progress);
  // 롤러 둘레의 세 칸만 바깥쪽으로 두께를 준 다각형으로 본다.
  const line = [-1, 0, 1].flatMap((k) => ringSlotOutline(slot + k));
  const loop = [...line, [line[line.length - 1][0], 23] as const, [line[0][0], 23] as const];
  return loopDistance(turn(roller, progress * ringPitch, RING_CENTER), loop.map(([a, r]) => polar(r, a, RING_CENTER))) - LENGTH_ROLLER.radius;
}

/** 스프링에 밀린 롤러가 트랙에 닿아 서는 레버의 각(rad). */
export function lengthLeverAt(ringProgress: number): number {
  const slot = Math.round(ringProgress);
  if (Math.abs(ringProgress - slot) < 1e-6) return ringOpenAt(slot) ? LEVER_OPEN : LEVER_SHUT;
  const inSpan = ((ringProgress % RING_SLOTS) + RING_SLOTS) % RING_SLOTS;
  return settle(LEVER_SHUT - 0.02, LEVER_OPEN, (lever) => rollerGap(inSpan, lever) > 0, 24);
}

/** 레버가 폴을 접어 둘 때의 벽: 핑거 축에서 본 안 반지름과 두께, 구간(rad), 핀이 들어오는 벌어진 입구(mm). */
const WALL = { radius: 1.08, width: 0.4, from: 132 * DEG, to: 256 * DEG, flare: 0.75, mouth: 18 * DEG } as const;
const WALL_SHUT: Pt[] = (() => {
  const { radius, width, from, to, flare, mouth } = WALL;
  const steps = Array.from({ length: 33 }, (_, i): [number, number] => {
    const a = from + ((to - from) * i) / 32;
    return [radius + flare * Math.max(0, (from + mouth - a) / mouth), a];
  });
  return [...steps.map(([r, a]) => polar(r + width, a, F)), ...steps.reverse().map(([r, a]) => polar(r, a, F))];
})();
/** 레버의 각이 lever일 때의 벽(월드). */
export const wallAt = (lever: number): Pt[] => WALL_SHUT.map((p) => turn(p, lever - LEVER_SHUT, LENGTH_LEVER_PIVOT));

const FOLD_LIMIT = 0.45;
/** 폴의 방위 hub와 레버의 각에서 폴이 접힌 각(rad, 0 이상). */
export function hebPawlFold(hub: number, lever: number): number {
  const wall = wallAt(lever);
  const pin = (fold: number): Pt => {
    const [x, y] = turn(turn(HEB_PAWL.pin, fold, HEB_PAWL.root), hub);
    return [x + F[0], y + F[1]];
  };
  return settle(FOLD_LIMIT, 0, (fold) => loopDistance(pin(fold), wall) > HEB_PAWL.pinRadius, 40);
}

/** 레버의 벽 쪽 팔이 크로노 시 열의 스터드를 비켜 꺾이는 자리와, 벽에 닿는 끝(레버가 폴을 접어 둔 자세). 벽 끝을 벗어난 핀이 튀어나오는 자리는 비워 둔다. */
const ELBOW: Pt = [25.9, -2.4];
const WALL_FOOT = polar(WALL.radius + WALL.width / 2 + 0.06, 241 * DEG, F);
const ARM_WIDTH = 0.45;
/** 롤러를 문 팔 끝의 폭(mm). 트랙에 닿지 않게 롤러보다 좁다. */
const ROLLER_ARM_WIDTH = 0.28;
/** 레버의 판(피벗이 원점, 롤러 팔이 +X). */
export function lengthLeverLoops(): Pt[][] {
  const P = LENGTH_LEVER_PIVOT;
  const loops = [
    discLoop(P, 0.75), capsuleLoop(P, polar(2.4, LEVER_SHUT, P), ARM_WIDTH), capsuleLoop(P, rollerAt(LEVER_SHUT), ROLLER_ARM_WIDTH), ...pathLoops([P, ELBOW, WALL_FOOT], ARM_WIDTH), WALL_SHUT,
  ];
  return loops.map((loop) => turnLoop(loop.map(([x, y]): Pt => [x - P[0], y - P[1]]), -LEVER_SHUT));
}
/** 레버와 한 몸으로, 링 위층에서 달 길이 디스크의 피니언을 돌리는 부채꼴의 잇수와 층의 아래 z, 디스크 축의 방위(rad). */
export const LENGTH_SECTOR = { teeth: 104, pinion: 14, half: 3, slot: 16.6, azimuth: 264 * DEG } as const;
export const LENGTH_DISC: Pt = polar(((LENGTH_SECTOR.teeth + LENGTH_SECTOR.pinion) * HAND_MODULE) / 2, LENGTH_SECTOR.azimuth, LENGTH_LEVER_PIVOT);
/** 29일 달의 디스크가 30일 달보다 시계 방향으로 더 돌아가 있는 각(도). */
export const LENGTH_DISC_STEP = ((LEVER_OPEN - LEVER_SHUT) * LENGTH_SECTOR.teeth) / LENGTH_SECTOR.pinion / DEG;
export const lengthSectorLoops = (): Pt[][] => {
  const k = Math.round(((LENGTH_SECTOR.azimuth - (LEVER_SHUT + LEVER_OPEN) / 2) / TWO_PI) * LENGTH_SECTOR.teeth);
  return [discLoop([0, 0], 0.7), sectorLoop(LENGTH_SECTOR.teeth, k, LENGTH_SECTOR.half)];
};
/** 레버를 여는 쪽으로 밀어 롤러를 트랙에 붙이는 판스프링. 벽 쪽 팔의 바깥 변을 민다. 가장 덜 휜, 레버가 열린 자세를 기준으로 푼다. */
export const lengthLeverSpring = (): SideSpring => {
  const open = LEVER_OPEN - LEVER_SHUT;
  return sideSpring(
    turn(ELBOW, open, LENGTH_LEVER_PIVOT), direction(ELBOW, WALL_FOOT) + open, ARM_WIDTH, 4.6, [26.35, -0.35], BLADE_WIDTH, -open, LENGTH_LEVER_PIVOT, -1,
  );
};
