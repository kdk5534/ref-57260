// 크라운 푸셔와 라트라팡트 푸셔가 컬럼 휠의 래칫을 한 칸씩 미는 레버·폴·점퍼의 자리와, 그 접촉이 정하는 각
import {
  circleMeet, convexGap, direction, distance, polar, settle, turn, turnLoop, type Loop, type Pt,
} from './planarContact';
import { jumperSpring, pushStar, readTable, solveJumper, starPitch, teethNear, toothLoop, type IndexStar, type Jumper } from './indexWorks';
import { COLUMNS, COLUMN_PHASE, COLUMN_WHEEL_POS, CONTACT_GAP, DEG, bladeOnArm, type LeverSpring } from './chronoLayout';
import { PUSHER_ROD } from '../../geometry/caseParts';
import { pathLoops } from '../../geometry/outlineUnion';
import type { ColumnWheelOptions } from '../../geometry/parts';

/**
 * 푸셔 기구의 두 층(가운데 z와 두께, mm). 폴·점퍼는 컬럼 휠의 래칫(z −8.5 ~ −7.94) 두께 안에, 폴을 매단 레버는 그 위, 컬럼 휠을 타는
 * 부리(밑면 −7.375)의 아래에 눕는다.
 */
export const PUSHER_LAYER = { pawl: -8.22, lever: -7.73, thickness: 0.3 } as const;

// ── 래칫과 점퍼 ─────────────────────────────────────────────────────────────

/**
 * 컬럼 휠의 래칫. 폴이 미는 면은 반지름 방향으로 곧게 서고(lean 0) 반대쪽은 완만한 등이다. 점퍼는 등을 타고 오르다가
 * 이끝을 넘어 나머지를 스스로 넘긴다.
 */
export const RATCHET = { teeth: 12, tip: 3.5, root: 2.87, lean: 0 } as const;

export type ColumnIndex = 0 | 1 | 2;
const INDICES = [0, 1, 2] as const;
const ratchets = COLUMNS.map(({ spin }): IndexStar => ({
  teeth: RATCHET.teeth, tip: RATCHET.tip, root: RATCHET.root, lean: spin > 0 ? RATCHET.lean : 1 - RATCHET.lean,
}));
const PITCH = starPitch(ratchets[0]);

/** 점퍼의 피벗, 휠에서 피벗을 볼 때 부리가 반시계(1)·시계(−1) 쪽에 닿는지, 스프링이 미는 자리와 길이(음수면 고정단이 부리 너머에 있다). */
const JUMPER_MOUNTS: readonly { pivot: Pt; side: 1 | -1; along: number; length: number }[] = [
  { pivot: [-19.36, 26.76], side: -1, along: 2.6, length: -4.2 },
  { pivot: [-4.6, 33.7], side: -1, along: 2.4, length: -4.2 },
  { pivot: [18.6, 19.6], side: 1, along: 2.6, length: 6 },
];
export const COLUMN_JUMPERS: readonly Jumper[] = INDICES.map((i) => (
  solveJumper(ratchets[i], COLUMN_WHEEL_POS[i], JUMPER_MOUNTS[i].pivot, JUMPER_MOUNTS[i].side, COLUMNS[i].spin)));
export const COLUMN_JUMPER_SPRINGS = COLUMN_JUMPERS.map((j, i) => jumperSpring(j, JUMPER_MOUNTS[i].along, JUMPER_MOUNTS[i].length));

// ── 푸셔와 레버 ─────────────────────────────────────────────────────────────

/** 푸셔를 끝까지 눌렀을 때 들어가는 거리(mm). */
export const PUSHER_STROKE = 1.2;

/**
 * 푸셔 레버 둘의 피벗과 팔(mm). 크라운 레버는 스템 밑에 누운 위팔(bar의 두 끝, 폭 barWidth)의 곧은 윗변을 스템 속으로 지나온 푸셔 대의 둥근
 * 끝이, 스플릿 레버는 왼팔 끝의 둥근 뒤꿈치(heel)를 밴드 푸셔의 발이 민다. push는 푸셔가 들어가는 방향이다.
 */
export const PUSHER_LEVERS = {
  crown: { pivot: [6.2, 32.3], bar: [[2.8, 26.65], [-1.7, 26.65]], barWidth: 0.8 },
  split: { pivot: [-12, 30.6], heel: [-17.45, 30.55], radius: 0.4, push: -60 * DEG },
} as const satisfies Record<string, { pivot: Pt } & Record<string, unknown>>;
export type PusherKey = keyof typeof PUSHER_LEVERS;

/** 크라운 푸셔 대의 둥근 끝의 중심이 쉬는 y(mm). */
const ROD_TIP_Y = PUSHER_LEVERS.crown.bar[0][1] + PUSHER_LEVERS.crown.barWidth / 2 + CONTACT_GAP + PUSHER_ROD.radius;
/** 크라운 푸셔 대가 쉬는 자리에서 뻗은 끝의 y(mm). */
export const PUSHER_ROD_END = ROD_TIP_Y - PUSHER_ROD.radius;
/** 푸셔가 stroke만큼 들어갔을 때 두 레버의 각(rad). */
export const pusherLeverAngle: Readonly<Record<PusherKey, (stroke: number) => number>> = {
  // 대의 끝에서 레버 윗변까지의 거리가 끝 반지름과 같아지는 각.
  crown: (stroke) => {
    const [x, y] = PUSHER_LEVERS.crown.pivot;
    const rest = y - ROD_TIP_Y;
    return Math.atan2(rest + stroke, x) - Math.asin(rest / Math.hypot(rest + stroke, x));
  },
  // 뒤꿈치가 발의 평평한 면에 얹힌 채 도는 각.
  split: (stroke) => {
    const { pivot, heel, push } = PUSHER_LEVERS.split;
    const from = direction(pivot, heel) - push;
    const arm = distance(pivot, heel);
    const wrapped = Math.atan2(Math.sin(from), Math.cos(from));
    return Math.sign(wrapped) * (Math.abs(wrapped) - Math.acos(Math.cos(from) + stroke / arm)) * -1;
  },
};
/** 끝까지 눌렀을 때 레버가 도는 각(rad). */
export const PUSHER_SWING = {
  crown: pusherLeverAngle.crown(PUSHER_STROKE), split: pusherLeverAngle.split(PUSHER_STROKE),
} as const;

// ── 폴 ──────────────────────────────────────────────────────────────────────

/** 폴 끝이 골 바닥에서 뜬 높이, 폴의 폭, 쉬는 자리에서 이와의 틈(mm). 틈은 돌아온 폴이 이끝에 걸리지 않고 골로 떨어질 만큼이다. */
const CLAW = { lift: 0.12, width: 0.5, play: 0.3 } as const;

export interface Pawl {
  column: ColumnIndex;
  lever: PusherKey;
  /** 레버에 달린 피벗(쉬는 자세). */
  pin: Pt;
  /** 이를 끌어당기는 갈고리면 true. */
  hook: boolean;
  /** 쉬는 자세의 윤곽(볼록한 끝과 몸통). 끝은 이 하나의 바로 뒤에 있다. */
  nose: Pt[];
  body: Pt[][];
  /** 스프링이 미는 곧은 몸통의 두 끝(피벗 쪽, 휠 쪽). */
  strut: readonly [Pt, Pt];
  /** 끝의 안쪽 모서리. 스프링이 이 점을 골 바닥 바로 위까지 누른다. */
  toe: Pt;
}

/**
 * azimuth(휠 축에서 본 방위) 둘레의 이 하나를 미는 폴을 쉬는 자세로 그린다. bends는 몸통이 피벗에서 나와 휘는 자리다. 미는 힘이 폴을 휠에서
 * 밀어내지 않게, 이가 다 넘어갈 때까지 피벗은 미는 면의 법선보다 휠 바깥쪽에 있어야 한다.
 */
function pawl(column: ColumnIndex, lever: PusherKey, pin: Pt, hook: boolean, azimuth: number, bends: readonly Pt[] = []): Pawl {
  const { spin } = COLUMNS[column];
  const center = COLUMN_WHEEL_POS[column];
  const seat = COLUMN_JUMPERS[column].seat;
  // 골의 방위. 이의 미는 면은 골에서 도는 쪽으로 lean만큼 기울어 이끝에 닿는다.
  const valley = seat + Math.round((azimuth - seat) / PITCH) * PITCH - (spin * CLAW.play) / RATCHET.root;
  /** 반지름 r에서, 골의 방위보다 도는 쪽으로 mm만큼 나간 점. */
  const at = (r: number, mm: number): Pt => polar(r, valley + (spin * mm) / r, center);
  const depth = RATCHET.tip - RATCHET.root;
  const face = (r: number): Pt => polar(r, valley + spin * RATCHET.lean * PITCH * ((r - RATCHET.root) / depth), center);
  const inner = RATCHET.root + CLAW.lift;
  const toe = face(inner);
  // 휠이 도는 동안 뒤따라오는 이에 닿지 않게 끝의 밑면을 비스듬히 깎고, 몸통은 이끝 위로 띄운다.
  const nose = [toe, face(RATCHET.tip - 0.05), at(RATCHET.tip + 0.3, -0.4), at(inner + 0.27, -0.4)];
  const root = at(RATCHET.tip + 0.25, -0.3);
  // 갈고리의 몸통은 래칫 둘레를 한 칸 돌아 나온다.
  const around = (steps: number): Pt => polar(RATCHET.tip + 0.4, valley + spin * PITCH * steps, center);
  const wrap = hook ? [around(0), around(0.4), around(0.8)] : [];
  const elbow = hook ? around(1.2) : at(RATCHET.tip + 1.1, -0.8);
  return { column, lever, pin, hook, strut: [bends[bends.length - 1] ?? pin, elbow], toe, nose: spin > 0 ? nose.slice().reverse() : nose, body: pathLoops([root, ...wrap, elbow, ...[...bends].reverse(), pin], CLAW.width) };
}
/** 크라운 레버의 팔 끝에는 귀령 휠을 미는 폴과 시작·정지 휠을 당기는 갈고리가, 스플릿 레버에는 스플릿 휠을 미는 폴이 달린다. */
export const PAWLS: readonly Pawl[] = [
  // 갈고리는 크로노 휠 브릿지의 필러를 넘어간다.
  pawl(0, 'crown', [4.8, 22], true, -113 * DEG, [[3.6, 23.2], [-1.6, 22.9]]),
  pawl(1, 'split', [-7.2, 25.1], false, 166 * DEG),
  pawl(2, 'crown', [6.3, 22.5], false, -127 * DEG),
];

/** 이를 미는 폴 끝이 미는 면에 닿은 것으로 보는 겹침(mm). */
const PUSH_TOUCH = 0.004;

/** 폴이 레버 각 swing에서 도는 각(rad, 레버와 함께 도는 몫을 뺀다). star는 지금 래칫의 이들이다. */
function pawlTurn(p: Pawl, swing: number, teeth: readonly Loop[]): number {
  const { pivot } = PUSHER_LEVERS[p.lever];
  const center = COLUMN_WHEEL_POS[p.column];
  const pin = turn(p.pin, swing, pivot);
  const carried = turn(p.toe, swing, pivot);
  const side = Math.sign((p.toe[0] - center[0]) * (p.pin[1] - center[1]) - (p.toe[1] - center[1]) * (p.pin[0] - center[0]));
  const down = circleMeet(center, distance(center, p.toe), pin, distance(p.pin, p.toe), -side as 1 | -1);
  const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
  const seated = wrap(direction(pin, down) - direction(pin, carried));
  const away = Math.sign(distance(center, turn(carried, 0.01, pin)) - distance(center, carried));
  const nose = turnLoop(p.nose, swing, pivot);
  const lift = (0.9 / distance(p.pin, p.toe)) * away;
  const clear = (a: number, gap = 0): boolean => {
    const loop = turnLoop(nose, a, pin);
    return teeth.every((t) => convexGap(t, loop) > gap);
  };
  // 골에 앉아 있지 못하면 휠에서 멀어지는 쪽으로 들었다가 스프링이 누르는 대로 이의 등에 내려놓는다. 이를 미는 동안에는 끝이 미는 면에 닿은 채
  // 골에 앉아 있으므로, 표를 보간한 만큼의 겹침은 닿은 것으로 본다.
  return clear(seated, -PUSH_TOUCH) ? seated : settle(seated + lift, seated, (a) => clear(a));
}
const teethAt = (column: ColumnIndex, progress: number, azimuth: number): Pt[][] => {
  const { seat, spin } = COLUMN_JUMPERS[column];
  return teethNear(ratchets[column], COLUMN_WHEEL_POS[column], seat + spin * PITCH * progress, azimuth);
};
/** 폴마다 마지막으로 푼 자세. 푸셔를 누를 때만 바뀐다. */
const lastPawls = new Map<Pawl, { swing: number; progress: number; angle: number }>();
/** 레버가 swing만큼 돌고 휠이 progress(칸)까지 갔을 때 폴의 각(rad, 레버에서 본 각). */
export function pawlAngle(p: Pawl, swing: number, progress: number): number {
  const last = lastPawls.get(p);
  if (last?.swing === swing && last.progress === progress) return last.angle;
  const angle = pawlTurn(p, swing, teethAt(p.column, progress, direction(COLUMN_WHEEL_POS[p.column], p.toe)));
  lastPawls.set(p, { swing, progress, angle });
  return angle;
}

/** 폴이 이의 미는 면을 따라 휠을 미는 표: 레버의 진행(0~1)에서 휠의 진행(칸). 이끝을 넘으면 점퍼가 나머지를 넘긴다. */
const pushTable = (p: Pawl): number[] => {
  const jumper = COLUMN_JUMPERS[p.column];
  const { pivot } = PUSHER_LEVERS[p.lever];
  const center = COLUMN_WHEEL_POS[p.column];
  // 폴 바로 앞의 이. 골 번호는 폴 끝의 방위에서 센다.
  const valley = Math.round((direction(center, p.toe) - jumper.seat) / PITCH);
  const tooth = toothLoop(ratchets[p.column], jumper.spin > 0 ? valley : valley - 1);
  return pushStar({
    jumper, spin: jumper.spin, steps: 120, snap: 0.06,
    clear: (x, angle) => {
      const swing = x * PUSHER_SWING[p.lever];
      const loop = turnLoop(turnLoop(p.nose, swing, pivot), pawlTurn(p, swing, []), turn(p.pin, swing, pivot));
      return convexGap(turnLoop(tooth, angle).map(([u, v]): Pt => [u + center[0], v + center[1]]), loop) > 0;
    },
  });
};
const PUSH_TABLES = PAWLS.map(pushTable);
/** 푸셔가 stroke(mm)만큼 들어갔을 때 폴이 컬럼 휠을 넘긴 칸수. */
export function columnPushed(column: ColumnIndex, stroke: number): number {
  const { lever } = PAWLS[column];
  return readTable(PUSH_TABLES[column], pusherLeverAngle[lever](stroke) / PUSHER_SWING[lever]);
}

/** 컬럼 휠 셋의 형상. 래칫은 조립 위상에서 골이 점퍼 부리 밑에 오게 돌려 깎는다. */
export const COLUMN_WHEEL_SHAPES: readonly ColumnWheelOptions[] = INDICES.map((i) => ({
  half: COLUMNS[i].half, hub: COLUMNS[i].hub, teeth: RATCHET.teeth, lean: ratchets[i].lean, valley: COLUMN_JUMPERS[i].seat - COLUMN_PHASE[i],
}));

// ── 스프링 ──────────────────────────────────────────────────────────────────

/** 두 레버의 팔 폭(mm). */
export const PUSHER_ARM = 0.8;
/** 스플릿 레버의 왼팔이 브릿지 필러 밑으로 비켜 꺾이는 자리. */
export const SPLIT_BEND: Pt = [-14.6, 30.3];
export const PUSHER_SPRINGS = {
  crownLever: {
    foot: [13.1, 33.3], length: 8.45, width: 0.2, arm: [PUSHER_LEVERS.crown.pivot, PAWLS[2].pin], armWidth: PUSHER_ARM,
    pivot: PUSHER_LEVERS.crown.pivot, tip: [7.09, 27.36],
  },
  splitLever: {
    foot: [-19.9, 24.9], length: 8.04, width: 0.3, arm: [PUSHER_LEVERS.split.pivot, SPLIT_BEND], armWidth: PUSHER_ARM,
    pivot: PUSHER_LEVERS.split.pivot, tip: [-13.8, 30.18],
  },
  startHook: { foot: [3.4, 18.55], length: 7.8, width: 0.13, arm: PAWLS[0].strut, armWidth: CLAW.width, pivot: PAWLS[0].pin, tip: [-3.49, 22.2] },
  splitPawl: { foot: [-6.9, 33.85], length: 6.48, width: 0.1, arm: PAWLS[1].strut, armWidth: CLAW.width, pivot: PAWLS[1].pin, tip: [-6.21, 27.41] },
  resetPawl: { foot: [15.2, 16.4], length: 7.87, width: 0.1, arm: PAWLS[2].strut, armWidth: CLAW.width, pivot: PAWLS[2].pin, tip: [9.08, 21.35] },
} as const satisfies Record<string, LeverSpring>;

/** 폴 스프링의 방향(rad): 레버가 swing만큼, 폴이 그 위에서 pawl만큼 돌았을 때. */
export function pawlSpringAngle(s: LeverSpring, p: Pawl, swing: number, pawl: number): number {
  const { pivot } = PUSHER_LEVERS[p.lever];
  const [a, b] = s.arm.map((q) => turn(turn(q, pawl, p.pin), swing, pivot));
  return bladeOnArm(s, a, b);
}

/** 레버의 팔(a → b, 폭 width) 옆변에 닿는 반지름 r인 멈춤 핀의 자리. 피벗에서 along만큼 간 곳이고, side가 1이면 팔이 뻗는 방향의 왼쪽이다. */
const stopAt = (a: Pt, b: Pt, width: number, along: number, side: 1 | -1, r: number): Pt => {
  const azimuth = direction(a, b);
  return polar(width / 2 + r + CONTACT_GAP, azimuth + (side * Math.PI) / 2, polar(along, azimuth, a));
};
/** 레버 스프링이 두 레버를 밀어 세우는 쉬는 자리의 멈춤 핀(mm). */
export const PUSHER_STOP_RADIUS = 0.15;
export const PUSHER_STOPS: Readonly<Record<PusherKey, Pt>> = {
  crown: stopAt(PUSHER_LEVERS.crown.pivot, PAWLS[0].pin, PUSHER_ARM, 3.3, -1, PUSHER_STOP_RADIUS),
  split: stopAt(PUSHER_LEVERS.split.pivot, SPLIT_BEND, PUSHER_ARM, 1.3, -1, PUSHER_STOP_RADIUS),
};
