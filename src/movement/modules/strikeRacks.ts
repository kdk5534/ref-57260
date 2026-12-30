// 타격 수를 스네일에서 읽는 랙 셋과 그 래칫, 그것을 거두는 팔레트·막음 별의 자리, 윤곽, 맞닿는 각(순수 함수)
import * as THREE from 'three';
import { capsuleLoop, discLoop, loopShape, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { detailSteps } from '../../geometry/flatPart';
import { convexGap, direction, distance, polar, settle, turnLoop, type Loop, type Pt } from './planarContact';
import { PALLET_ARMS, STEP_GATHER, STRIKE_POS, type StrikeSection } from './strikePlan';

const TWO_PI = Math.PI * 2;

// ────────────────────────────────────────────────────────────────────────────
// 1. 스네일과 톱니 — 스텝 인덱스가 곧 타격 수다
// ────────────────────────────────────────────────────────────────────────────

/** 시각 스네일. 스텝 0 = 1시, 스텝 11 = 12시(가장 깊은 계단). */
export const HOUR_SNAIL = { steps: 12, baseRadius: 7.0, dropPerStep: 0.3 } as const;
/** 쿼터 스네일. 스텝 = 그 시각까지 지난 쿼터 수(0~3). */
export const QUARTER_SNAIL = { steps: 4, baseRadius: 5.4, dropPerStep: 0.6 } as const;
/**
 * 미닛 스네일. 쿼터 스네일과 동축(1시간 1회전)이라 15스텝짜리 로브가 4개다.
 * 스텝 = 쿼터 안에서 지난 분(0~14).
 */
export const MINUTE_SNAIL = {
  lobes: 4, stepsPerLobe: 15, baseRadius: 6.6, dropPerStep: 0.2,
} as const;

/** 랙 톱니 수. 각 섹션이 낼 수 있는 최대 타격 수와 같다. */
export const RACK_TEETH: Readonly<Record<StrikeSection, number>> = { hour: 12, quarter: 3, minute: 14 };

/** 부리 끝과 스네일 계단 면 사이의 틈(mm). */
export const RACK_CLEARANCE = 0.05;
/**
 * 쉬는 랙의 부리 끝이 스네일 중심에서 떨어진 거리(mm). 시 랙은 1시(계단 0)에도 톱니 하나만큼 떨어져야 하므로
 * 한 계단 더 멀리서 쉰다.
 */
const RACK_REST_RADIUS: Readonly<Record<StrikeSection, number>> = {
  hour: HOUR_SNAIL.baseRadius + HOUR_SNAIL.dropPerStep + RACK_CLEARANCE,
  quarter: QUARTER_SNAIL.baseRadius + RACK_CLEARANCE,
  minute: MINUTE_SNAIL.baseRadius + RACK_CLEARANCE,
};

/**
 * 랙마다의 자리: 스네일 중심에서 부리가 계단을 짚는 방위(rad), 피벗에서 부리 끝까지의 팔(mm), 팔이 짚는 방위의 어느 쪽에 서는지
 * (반시계 쪽 1), 허브에서 부채꼴·막음 테로 가는 살이 그 테의 어디에 붙는지(0~1), 랙을 떨어뜨리는 스프링이 미는 뒤꿈치의 방위(낙하
 * 범위의 가운데에서, rad)와 그 스프링의 길이. 랙끼리와 축·기둥을 모두 비켜 가는 배치를 탐색해 얻은 값이다(context-notes Q9f).
 */
const SITES: Readonly<Record<StrikeSection, {
  contact: number; arm: number; side: 1 | -1; steps: number; drop: number; rise: number; sectorWeb: number;
  /** web은 막는 테의 어디를 살로 잇는지다(0~1). 끝(1)에 두면 살의 꼭짓점이 테의 변 위에 정확히 놓인다. */
  guards: ReadonlyArray<{ on: 'quarter' | 'minute'; web: number }>; spring: { heel: number; length: number };
}>> = {
  hour: {
    contact: 0.58408, arm: 6.97843, side: -1, steps: RACK_TEETH.hour + 1, drop: HOUR_SNAIL.dropPerStep, rise: 0.35, sectorWeb: 0,
    guards: [{ on: 'quarter', web: 0.98 }, { on: 'minute', web: 0.98 }], spring: { heel: -Math.PI / 2, length: 4.5 },
  },
  quarter: {
    contact: 0.49373, arm: 10, side: -1, steps: RACK_TEETH.quarter, drop: QUARTER_SNAIL.dropPerStep, rise: 1.2, sectorWeb: 0.83,
    guards: [{ on: 'minute', web: 0.98 }], spring: { heel: 0, length: 5 },
  },
  minute: {
    contact: 4.03511, arm: 7.20577, side: 1, steps: RACK_TEETH.minute, drop: MINUTE_SNAIL.dropPerStep, rise: 1.2, sectorWeb: 1, guards: [],
    spring: { heel: (-75 * Math.PI) / 180, length: 4.5 },
  },
};

// ────────────────────────────────────────────────────────────────────────────
// 2. 팔레트와 막음 별
// ────────────────────────────────────────────────────────────────────────────

/** 랙 톱니의 높이(mm). 이뿌리가 부채꼴 반지름이고 이끝이 그 바깥이다. */
const RACK_TOOTH_HEIGHT = 0.32;
/** 팔레트 축이 랙 부채꼴(이뿌리)에서 떨어진 거리(mm). */
const PALLET_GAP = 1.6;
/** 팔레트 갈래가 뻗는 길이(mm). 갈래 끝이 이끝 원 안에 머무는 동안 톱니 하나만큼 옆으로 간다. */
const PALLET_REACH: Readonly<Record<StrikeSection, number>> = { hour: 1.304, quarter: 1.3035, minute: 1.293 };
/** 갈래 끝의 반폭과, 톱니와 닿는 것으로 치는 반폭(틈 포함), 갈래 뿌리의 반지름과 반폭, 허브 반지름(mm). */
const PALLET_TIP = 0.03;
const PALLET_CONTACT = 0.045;
const PALLET_NECK = { radius: 1.0, half: 0.06 } as const;
const PALLET_HUB = 0.9;
/** 팔레트가 앞에서 볼 때 도는 쪽(반시계 +). 랙을 거두는 쪽의 반대다. */
export const PALLET_TURN: Readonly<Record<StrikeSection, 1 | -1>> = { hour: 1, quarter: 1, minute: -1 };
/** 팔레트가 turned걸음 돈 각(rad). */
export const palletAngle = (section: StrikeSection, turned: number): number => (
  (PALLET_TURN[section] * TWO_PI * turned) / PALLET_ARMS[section]
);

/**
 * 막음 별(mm). 앞 랙이 떨어져 있는 동안 그 랙의 테가 별의 변을 막아 뒤 섹션의 축이 돌지 못한다. flat은 중심에서 변까지,
 * tip은 모서리까지, rim은 테의 마주 보는 면까지다. 쿼터 별은 랙의 먼 쪽에서, 분 별은 가까운 쪽에서 막힌다.
 */
const GUARD_STARS = {
  quarter: { sides: 3, tip: 1.5, flat: 0.94, rim: 1.04, far: true },
  minute: { sides: 6, tip: 1.3, flat: 1.126, rim: 1.166, far: false },
} as const;
const GUARD_RIM = 0.6;

// ────────────────────────────────────────────────────────────────────────────
// 3. 자리
// ────────────────────────────────────────────────────────────────────────────

export interface RackLayout {
  section: StrikeSection;
  arm: number;
  side: 1 | -1;
  /** 톱니 하나(= 계단 하나)의 각(rad). */
  tooth: number;
  pivot: Pt;
  /** 쉬는 랙의 팔 방향(rad, 피벗 → 부리). 랙은 −side 쪽으로 떨어진다. */
  rest: number;
  pallet: Pt;
  /** 톱니 이뿌리의 반지름(mm). */
  sectorRadius: number;
}

/**
 * 스네일 중심에서 랙의 자리를 푼다. 팔은 낙하 범위의 가운데에서 스네일 반지름과 직각이 되어 부리 끝이 반지름 방향으로 떨어진다.
 */
export function rackLayout(section: StrikeSection, snail: Pt): RackLayout {
  const { contact, arm, side, steps, drop } = SITES[section];
  const tooth = drop / arm;
  const mid = (steps * tooth) / 2;
  const foot = polar(RACK_REST_RADIUS[section] - arm * Math.sin(mid), contact, snail);
  const pivot = polar(arm * Math.cos(mid), contact + (side * Math.PI) / 2, foot);
  const pallet = STRIKE_POS[section];
  return {
    section, arm, side, tooth, pivot, rest: contact - side * (Math.PI / 2 - mid), pallet,
    sectorRadius: distance(pivot, pallet) - PALLET_GAP,
  };
}
export const rackContact = (section: StrikeSection): number => SITES[section].contact;

/** 부리가 앞 계단의 벽을 스치지 않게 두는 틈(mm). */
const BEAK_PLAY = 0.03;

/**
 * 스네일 계단 step이 시작하는 모서리를 아버가 도는 쪽(반시계)으로 당겨 깎는 각(rad). 부리 끝에도 폭이 있어, 다음 계단이 깊으면 부리가
 * 앞 계단을 완전히 벗어난 뒤에야 떨어지고 다음 계단이 높으면 닿자마자 걸린다. 부리는 랙과 함께 호를 그리며 떨어져 계단마다 방위도
 * 조금 다르다. 그 자리에 모서리를 맞춰 시각이 바뀌는 순간에 읽는 값이 바뀌게 한다.
 */
export function snailEdgeShift(section: 'quarter' | 'minute', step: number, radius: number): number {
  const { arm, side, tooth, pivot, rest } = rackLayout(section, [0, 0]);
  /** fallen톱니 떨어진 부리 끝 두 모서리의 방위(짚는 방위에서 잰 각). */
  const corners = (fallen: number): number[] => [arm, arm - RACK_BEAK_TIP].map((r) => (
    direction([0, 0], polar(r, rest - side * fallen * tooth, pivot)) - SITES[section].contact
  )).map((a) => Math.atan2(Math.sin(a), Math.cos(a)));
  if (step === 0) return Math.min(...corners(0));
  return Math.max(...corners(step - 1), ...corners(step)) + BEAK_PLAY / radius;
}

/**
 * 랙이 fallen(rad)만큼 떨어져 있을 때, 첫 계단의 벼랑이나 그와 나란한 서프라이즈 피스의 턱이 옆에서 밀어 휘는 부리의 각(rad). ahead는
 * 벼랑이 짚는 자리까지 남은 각이다(지났으면 음수). 스네일이 반시계로 돌아 부리 끝도 그쪽으로 밀리므로 부리는 뿌리 둘레를 시계 방향으로 돈다.
 */
export function beakFlex(section: BladeSection, fallen: number, ahead: number): number {
  if (fallen <= 0 || Math.abs(ahead) > 0.08) return 0;
  const { side, pivot, rest } = rackLayout(section, [0, 0]);
  const { root, blade } = beakParts(section);
  const { baseRadius } = section === 'quarter' ? QUARTER_SNAIL : MINUTE_SNAIL;
  const edge = SITES[section].contact + snailEdgeShift(section, 0, baseRadius) - ahead;
  const deep = baseRadius - SITES[section].steps * SITES[section].drop - 0.3;
  const wall = [polar(deep, edge - 0.09), polar(baseRadius, edge - 0.09), polar(baseRadius, edge), polar(deep, edge)];
  const placed = (flex: number): Pt[] => (
    turnLoop(turnLoop(blade, -flex).map(([x, y]): Pt => [x + root[0], y + root[1]]), rest - side * fallen).map(([x, y]): Pt => [x + pivot[0], y + pivot[1]])
  );
  return settle(0.25, 0, (flex) => convexGap(placed(flex), wall) > 0);
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 팔레트가 톱니를 미는 접촉
// ────────────────────────────────────────────────────────────────────────────

/**
 * 갈래 끝이 이끝 원 안에 들어와 있는 동안만 톱니 옆면을 밀고, 원 밖으로 나가는 순간 정확히 톱니 하나만큼 올려놓는다.
 * 각은 랙 피벗에서 팔레트 쪽 방향을 0으로, 거두는 쪽을 +로 잰다.
 */
interface PalletContact {
  /** 갈래가 놓은 톱니의 이끝이 서는 각(rad). */
  exitAngle: number;
  /** 한 걸음의 s(0~1) 자리까지 랙이 올라간 만큼(톱니 0~1). */
  gathered(s: number): number;
}
export function palletContact(rack: RackLayout): PalletContact {
  const { section, tooth, sectorRadius } = rack;
  const tip = sectorRadius + RACK_TOOTH_HEIGHT;
  const d = sectorRadius + PALLET_GAP;
  const reach = PALLET_REACH[section];
  const half = PALLET_CONTACT / tip;
  const engaged = Math.acos((d ** 2 + reach ** 2 - tip ** 2) / (2 * d * reach));
  /** 갈래가 톱니 옆면에 닿아 있을 때 그 톱니 이끝의 각. */
  const toothAt = (g: number): number => {
    const x = d - reach * Math.cos(g);
    const y = reach * Math.sin(g);
    return Math.atan2(y, x) + half + ((tip - Math.hypot(x, y)) * tooth) / (2 * RACK_TOOTH_HEIGHT);
  };
  const exitAngle = toothAt(engaged);
  return {
    exitAngle,
    gathered: (s) => {
      const g = ((s - STEP_GATHER[section]) * TWO_PI) / PALLET_ARMS[section];
      if (g <= -engaged) return 0;
      if (g >= engaged) return 1;
      return Math.min(1, Math.max(0, (toothAt(g) - exitAngle) / tooth + 1));
    },
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 윤곽
// ────────────────────────────────────────────────────────────────────────────

/** 랙 허브 반지름, 부채꼴 테의 폭, 살의 폭(mm). */
const RACK_HUB = 0.85;
const RACK_RIM = 0.85;
const RACK_WEB = 0.6;
/** 부리 팔의 폭과 부리 끝의 폭(mm). */
const BEAK_ARM = 0.46;
export const RACK_BEAK_TIP = 0.06;
/** 쉬는 갈래가 걸리는 턱: 팔레트 축에서 옆으로 나간 자리의 안팎 끝과, 갈래와의 틈(mm). */
const TAIL = { inner: 1.05, outer: 1.49, gap: 0.02 } as const;

/** 반지름 r0~r1, 방위 a0~a1(a0 < a1)인 부채꼴 띠. */
function band(r0: number, r1: number, a0: number, a1: number): Pt[] {
  const n = Math.max(2, Math.ceil(((a1 - a0) / Math.PI) * detailSteps(48, 16)));
  const arc = (r: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => polar(r, a0 + ((a1 - a0) * i) / n));
  return [...arc(r1), ...arc(r0).reverse()];
}

/**
 * 부리 팔이 부리 끝보다 바깥으로 들려 가는 높이(mm). 가장 깊은 계단에 떨어져도 이웃 계단을 rise만큼 넘는다. 쿼터·분 랙의 날은 옆에서
 * 밀려 휘므로, 벼랑의 위 모서리가 뿌리에서 멀리 닿도록 더 길다.
 */
const beakLift = ({ steps, drop, rise }: { steps: number; drop: number; rise: number }): number => Math.max(1.3, steps * drop + rise);

/** 부리 팔과 시 랙의 부리. 부리 끝은 (arm, 0)이고 스네일은 −Y 쪽이다. 부리는 스네일의 벼랑이 선 쪽을 비켜 내려온다. */
function beakLoops(section: StrikeSection): Pt[][] {
  const { arm } = SITES[section];
  const lift = beakLift(SITES[section]);
  if (section !== 'hour') return pathLoops([[0.3, 0.15], [3, lift], [beakRoot(section)[0] - 0.02, lift]], BEAK_ARM);
  // 부리의 윗변은 팔의 가운데 줄에서 조금 비켜, 팔 끝 반원의 꼭짓점과 겹치지 않는다.
  const top = lift - 0.03;
  const leg: Pt[] = [[arm - RACK_BEAK_TIP, 0], [arm, 0], [arm - 0.24, top], [arm - 0.24 - RACK_BEAK_TIP - 0.05 * top, top]];
  return [...pathLoops([[0.3, 0.15], [3, lift], [arm - 0.35, lift]], BEAK_ARM), leg];
}

/**
 * 쿼터·분 랙의 부리는 얇은 날이라 옆으로 휜다. 다 치기 전에 쿼터가 넘어가면 스네일의 벼랑이 떨어져 있는 부리를 옆에서 미는데, 스네일은
 * 무브먼트가 돌리므로 멈출 수 없다. width는 뿌리의 폭, eye와 pin은 날을 팔 끝에 붙드는 눈과 핀의 반지름, pad는 스네일의 층까지
 * 두꺼운 끝의 길이다(mm).
 */
export const BEAK_BLADE = { width: 0.08, eye: 0.2, pin: 0.1, pad: 0.5 } as const;
export type BladeSection = Exclude<StrikeSection, 'hour'>;
/** 날이 바깥으로 갈수록 피벗 쪽으로 기우는 비율. 가장 깊이 떨어진 자세에서도 이웃 계단의 벽을 비킨다. */
const beakLean = (section: BladeSection): number => {
  const { arm, side, steps, drop } = SITES[section];
  return side > 0 ? Math.tan((steps * drop) / arm / 2) + 0.02 : 0.24 / beakLift(SITES[section]);
};
/** 날의 뿌리(피벗이 원점, +X가 쉬는 팔, 떨어지는 쪽이 −Y). */
function beakRoot(section: BladeSection): Pt {
  const lift = beakLift(SITES[section]);
  return [SITES[section].arm - beakLean(section) * lift - BEAK_BLADE.width / 2, lift];
}
/** 끝에서 height까지의 날. */
function beakBlade(section: BladeSection, height: number): Pt[] {
  const { arm } = SITES[section];
  const front = arm - beakLean(section) * height;
  const width = RACK_BEAK_TIP + ((BEAK_BLADE.width - RACK_BEAK_TIP) * height) / beakLift(SITES[section]);
  return [[arm - RACK_BEAK_TIP, 0], [arm, 0], [front, height], [front - width, height]];
}
/** 랙의 좌표로 그린 고리를 그 랙이 실제로 놓인 쪽으로 뒤집는다. */
const handed = (section: StrikeSection, loop: Loop): Loop => (SITES[section].side > 0 ? loop : loop.map(([x, y]): Pt => [x, -y]).reverse());
/** 날의 뿌리를 원점으로 옮긴 조각들과, 피벗에서 본 뿌리의 자리(쉬는 팔이 +X), 뿌리에서 끝까지의 길이(mm). */
export function beakParts(section: BladeSection): { root: Pt; blade: Loop; pad: Loop; length: number } {
  const [root] = handed(section, [beakRoot(section)]);
  const own = (height: number): Loop => handed(section, beakBlade(section, height)).map(([x, y]): Pt => [x - root[0], y - root[1]]);
  return { root, blade: own(beakLift(SITES[section])), pad: own(BEAK_BLADE.pad), length: distance(root, [SITES[section].arm, 0]) };
}

/** 톱니 부채꼴과, 그 앞에서 쉬는 갈래를 받는 턱. at은 팔레트 방위다. */
function sectorLoops(rack: RackLayout, at: number): Pt[][] {
  const { section, tooth, sectorRadius: r } = rack;
  const teeth = RACK_TEETH[section];
  const d = r + PALLET_GAP;
  const first = at + palletContact(rack).exitAngle;
  const start = at - TAIL.outer / d;
  const end = first + (teeth - 0.5) * tooth;
  // 안쪽 변은 호를 따라 깎아 넓은 부채꼴에서도 테의 폭이 고르다.
  const arc = Math.max(2, Math.ceil((end - start) / 0.06));
  const outer = Array.from({ length: arc + 1 }, (_, i) => polar(r - RACK_RIM, end + ((start - end) * i) / arc));
  outer.push(polar(r, start));
  const steps = Math.max(2, Math.ceil((first - tooth / 2 - start) / 0.06));
  for (let i = 1; i < steps; i += 1) outer.push(polar(r, start + ((first - tooth / 2 - start) * i) / steps));
  for (let i = 0; i < teeth; i += 1) outer.push(polar(r, first + (i - 0.5) * tooth), polar(r + RACK_TOOTH_HEIGHT, first + i * tooth));
  outer.push(polar(r, end));
  const web = polar(r - RACK_RIM / 2, at + teeth * tooth * SITES[section].sectorWeb);
  // 턱의 윗면은 쉬는 갈래의 옆면과 나란하다. 좌표는 피벗에서 팔레트 쪽으로 u, 떨어지는 쪽으로 t다.
  const reach = PALLET_REACH[section];
  const flank = (t: number): number => PALLET_TIP + ((PALLET_NECK.half - PALLET_TIP) * (reach - t)) / (reach - PALLET_NECK.radius);
  const post = (u: number, t: number): Pt => {
    const p = polar(u, at);
    return [p[0] + t * Math.sin(at), p[1] - t * Math.cos(at)];
  };
  const tail: Pt[] = [
    post(r - RACK_RIM / 2, TAIL.outer), post(d - PALLET_TIP - TAIL.gap, TAIL.outer), post(d - PALLET_TIP - TAIL.gap, reach),
    post(d - flank(TAIL.inner) - TAIL.gap, TAIL.inner), post(r - RACK_RIM / 2, TAIL.inner),
  ];
  return [outer, capsuleLoop([0, 0], web, RACK_WEB), tail];
}

/** 뒤 섹션의 막음 별을 막는 테와 그 살. */
function guardLoops(rack: RackLayout): Pt[][] {
  const { section, side, rest, pivot, tooth } = rack;
  return SITES[section].guards.flatMap(({ on, web }) => {
    const star = GUARD_STARS[on];
    const d = distance(pivot, STRIKE_POS[on]);
    const at = side * (direction(pivot, STRIKE_POS[on]) - rest);
    const face = star.far ? d + star.rim : d - star.rim;
    const from = at + (Math.sqrt(star.tip ** 2 - star.rim ** 2) + 0.1) / face;
    const to = from + SITES[section].steps * tooth + (star.far ? 1.05 : 0.15) / face;
    const mid = star.far ? face + GUARD_RIM / 2 : face - GUARD_RIM / 2;
    return [
      band(mid - GUARD_RIM / 2, mid + GUARD_RIM / 2, from, to),
      capsuleLoop([0, 0], polar(mid - 0.05, from + (to - from) * web), RACK_WEB),
    ];
  });
}

/** 랙 스프링이 미는 뒤꿈치: 접점까지의 거리, 뒤꿈치의 길이와 반폭(mm). */
const HEEL = { contact: 1.6, length: 1.9, half: 0.3 } as const;

/** 낙하 범위의 가운데까지 떨어진 각(rad). 스프링은 이 자세에서 뒤꿈치와 나란하다. */
const halfFall = ({ section, tooth }: RackLayout): number => (SITES[section].steps * tooth) / 2;

/**
 * 랙을 스네일 쪽으로 미는 판스프링의 자리. root가 고정단, angle이 날의 방위이고, 랙이 떨어지는 만큼 gain배로 고정단에서 돈다.
 * 폭 blade인 날이 뒤꿈치의 옆 변에 얹힌다.
 */
export function rackSpring(rack: RackLayout, blade: number): { root: Pt; angle: number; length: number; rest: number; gain: number } {
  const { heel, length } = SITES[rack.section].spring;
  const [x, y] = polar(HEEL.contact + length, heel, rack.pivot);
  const off = rack.side * (HEEL.half + blade * 0.3 + 0.01);
  return {
    root: [x - off * Math.sin(heel), y + off * Math.cos(heel)], angle: heel + Math.PI, length, rest: halfFall(rack),
    gain: (rack.side * HEEL.contact) / length,
  };
}

/** 랙 한 장을 이루는 조각들. 원점이 피벗, +X가 쉬는 팔, 떨어지는 쪽이 −Y다. */
export function rackLoops(rack: RackLayout): Loop[] {
  const at = rack.side * (direction(rack.pivot, rack.pallet) - rack.rest);
  const heel = polar(HEEL.length - HEEL.half, rack.side * (SITES[rack.section].spring.heel - rack.rest) + halfFall(rack));
  return [
    discLoop([0, 0], RACK_HUB), ...beakLoops(rack.section), ...sectorLoops(rack, at), ...guardLoops(rack), capsuleLoop([0, 0], heel, HEEL.half * 2),
  ];
}

/** 랙이 fallen(rad)만큼 떨어졌을 때의 조각들(월드 좌표). */
export function rackOutline(rack: RackLayout, fallen: number): Loop[] {
  return rackLoops(rack).map((loop) => {
    return turnLoop(handed(rack.section, loop), rack.rest - rack.side * fallen).map(([x, y]): Pt => [x + rack.pivot[0], y + rack.pivot[1]]);
  });
}

/** 랙 판의 Shape. 원점이 피벗, +X가 쉬는 팔이고, 스네일이 놓인 쪽은 랙마다 다르다(side). 쿼터·분 랙의 팔 끝에는 부리의 핀 구멍이 있다. */
export function rackShape(rack: RackLayout): THREE.Shape {
  const shape = unionShape(rackLoops(rack).map((loop) => handed(rack.section, loop)));
  if (rack.section !== 'hour') shape.holes.push(loopShape(discLoop(beakParts(rack.section).root, BEAK_BLADE.pin + 0.01)));
  return shape;
}

// ────────────────────────────────────────────────────────────────────────────
// 6. 래칫 — 랙의 허브에서 슬리브로 올라간 톱니 부채꼴. 훅이 걸려, 거둔 만큼 올라온 랙을 붙잡는다
// ────────────────────────────────────────────────────────────────────────────

/**
 * 래칫마다의 이끝 반지름, 쉬는 랙에서 훅이 걸리는 톱니의 방위(rad), 이의 깊이, 이를 훅 쪽으로 기울인 깊이(mm), 살이 붙는 자리(0~1).
 * 훅 셋이 한 축에 겹쳐 서면서 다른 부품을 모두 비켜 가는 배치를 탐색해 얻은 값이다(context-notes Q9f).
 */
export const RATCHETS: Readonly<Record<StrikeSection, { radius: number; azimuth: number; depth: number; undercut: number; web: number }>> = {
  hour: { radius: 7.25, azimuth: 0.0578, depth: 0.17, undercut: 0, web: 0.5 },
  quarter: { radius: 6.0, azimuth: -1.9265, depth: 0.15, undercut: 0, web: 0.5 },
  minute: { radius: 6.0, azimuth: -1.1266, depth: 0.1, undercut: 0.04, web: 0.5 },
};
/** 래칫 테의 폭과, 첫 톱니 너머로 훅의 코가 앉는 바닥의 길이(mm). */
const RATCHET_RIM = 0.6;
const RATCHET_LAND = 0.7;

/** 톱니 면은 떨어지는 쪽을 본다. 랙이 톱니 하나만큼 떨어질 때마다 다음 면이 훅 앞에 온다. */
function ratchetSector(rack: RackLayout): Pt[] {
  const { radius: r, azimuth, depth, undercut } = RATCHETS[rack.section];
  const { tooth, side } = rack;
  const root = r - depth;
  const last = RACK_TEETH[rack.section] + 1;
  /** 떨어지는 쪽으로 a만큼 간 방위. */
  const at = (radius: number, a: number): Pt => polar(radius, azimuth - side * a);
  const land = RATCHET_LAND / root;
  const out: Pt[] = [at(root, land), at(root, land / 2)];
  for (let j = 0; j < last; j += 1) out.push(at(root, -j * tooth - undercut / root), at(r, -j * tooth));
  out.push(at(root, -last * tooth));
  const arc = Math.max(2, Math.ceil((last * tooth + land) / 0.06));
  for (let i = 0; i <= arc; i += 1) out.push(at(root - RATCHET_RIM, -last * tooth + ((last * tooth + land) * i) / arc));
  return side < 0 ? out.reverse() : out;
}

/** 래칫을 이루는 조각들(쉬는 자세의 월드 방향, 피벗이 원점). rim은 톱니 테만이다. */
export function ratchetLoops(rack: RackLayout): { rim: Loop; all: Loop[] } {
  const { radius, azimuth, depth, web } = RATCHETS[rack.section];
  const rim = ratchetSector(rack);
  const at = azimuth + rack.side * RACK_TEETH[rack.section] * rack.tooth * web;
  return { rim, all: [discLoop([0, 0], RACK_HUB), capsuleLoop([0, 0], polar(radius - depth - RATCHET_RIM / 2, at), RACK_WEB), rim] };
}

/** 랙이 fallen톱니만큼 떨어졌을 때 점 p(월드)가 래칫의 살 밖에 있는지. */
export function clearsRatchet(rack: RackLayout, fallen: number, p: Pt): boolean {
  const { radius, azimuth, depth, undercut } = RATCHETS[rack.section];
  const r = distance(rack.pivot, p);
  if (r >= radius) return true;
  const a = direction(rack.pivot, p) - azimuth;
  // 이는 이뿌리로 갈수록 훅의 반대쪽으로 비스듬하다.
  const lean = (undercut * (radius - r)) / (depth * radius);
  const u = (lean - rack.side * Math.atan2(Math.sin(a), Math.cos(a))) / rack.tooth - fallen;
  return r >= radius - depth + (u > 0 ? 0 : depth * (1 + u - Math.ceil(u)));
}

/** 팔레트의 윤곽(반시계, 원점이 축). 쉬는 자세에서 갈래 하나가 랙의 턱에 얹혀 있다. */
export function palletOutline(rack: RackLayout): Pt[] {
  const arms = PALLET_ARMS[rack.section];
  const reach = PALLET_REACH[rack.section];
  const rest = direction(rack.pivot, rack.pallet) - (rack.side * Math.PI) / 2;
  const root = Math.min(25 * (Math.PI / 180), Math.PI / arms - 0.05);
  const out: Pt[] = [];
  for (let k = 0; k < arms; k += 1) {
    const a = rest + (k * TWO_PI) / arms;
    const at = (r: number, y: number): Pt => polar(Math.hypot(r, y), a + Math.atan2(y, r));
    out.push(polar(PALLET_HUB, a - root), at(PALLET_NECK.radius, -PALLET_NECK.half), at(reach, -PALLET_TIP));
    out.push(at(reach, PALLET_TIP), at(PALLET_NECK.radius, PALLET_NECK.half));
    const gap = TWO_PI / arms - 2 * root;
    const n = Math.max(1, Math.ceil(gap / 0.3));
    for (let i = 0; i < n; i += 1) out.push(polar(PALLET_HUB, a + root + (gap * i) / n));
  }
  return out;
}

/** rack이 막는 별의 윤곽(반시계, 원점이 별의 축). 쉬는 자세에서 변 하나가 랙의 테와 마주 본다. */
export function guardStarOutline(rack: RackLayout, on: 'quarter' | 'minute'): Pt[] {
  const { sides, tip, flat, far } = GUARD_STARS[on];
  const facing = direction(rack.pivot, STRIKE_POS[on]) + (far ? 0 : Math.PI);
  const half = Math.acos(flat / tip);
  const out: Pt[] = [];
  for (let k = 0; k < sides; k += 1) {
    const a = facing + (k * TWO_PI) / sides;
    out.push(polar(tip, a - half));
    const gap = TWO_PI / sides - 2 * half;
    // 두 변이 사실상 한 꼭짓점에서 만나는 별은 자투리 변을 남기지 않는다.
    if (gap < 0.02) continue;
    const n = Math.max(1, Math.round(gap / 0.1));
    for (let i = 0; i < n; i += 1) out.push(polar(tip, a + half + (gap * i) / n));
  }
  return out;
}
