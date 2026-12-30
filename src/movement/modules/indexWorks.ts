// 핑거가 스타의 이를 밀고 점퍼가 나머지를 넘기는 이송 기구: 접촉 계산과 점퍼의 형상, 그 각을 내는 그래프 노드(두 달력이 함께 쓴다)
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode } from '../graph';
import { circleMeet, convexGap, direction, distance, polar, settle, turn, turnLoop, type Loop, type Pt } from './planarContact';
import { sideSpring, type SideSpring } from './sideSpring';
import { BLADE_WIDTH, PIVOT_EYE_RADIUS } from '../../geometry/flatPart';
import { capsuleLoop, discLoop } from '../../geometry/outlineUnion';

const TWO_PI = Math.PI * 2;

/**
 * 뾰족한 이가 늘어선 스타. 골 i는 i × 2π/teeth에, 이끝은 그 사이에 있다(starWheelGeometry와 같은 규약). lean은 골에서 다음 골까지 가운데
 * 이끝이 놓이는 자리로, 비우면 한가운데이고 0이나 1에 가까울수록 한쪽 면이 곧게 선 톱니다.
 */
export interface IndexStar { teeth: number; tip: number; root: number; lean?: number }

export const starPitch = (star: IndexStar): number => TWO_PI / star.teeth;

/** 골 k와 k + 1 사이의 이 하나(반시계 볼록 다각형, 스타 좌표). */
export function toothLoop(star: IndexStar, k: number): Pt[] {
  const p = starPitch(star);
  return [polar(star.root, k * p), polar(star.tip, (k + (star.lean ?? 0.5)) * p), polar(star.root, (k + 1) * p), polar(star.root * 0.9, (k + 0.5) * p)];
}

/** 스타 중심에서 본 방위 azimuth 둘레의 이들(월드 좌표). angle은 스타의 각이다. */
export function teethNear(star: IndexStar, center: Pt, angle: number, azimuth: number, around = 2): Pt[][] {
  const k = Math.round((azimuth - angle) / starPitch(star) - 0.5);
  return Array.from({ length: around * 2 + 1 }, (_, i) => (
    turnLoop(toothLoop(star, k - around + i), angle).map(([x, y]): Pt => [x + center[0], y + center[1]])));
}

// ────────────────────────────────────────────────────────────────────────────
// 점퍼 — 팔이 스타의 접선을 따라 놓여 끝이 반지름 방향으로 드나든다
// ────────────────────────────────────────────────────────────────────────────

/** 부리 끝의 반폭과 옆면의 벌어진 각. 골보다 좁아 두 모서리가 골의 양 옆면에 앉는다. */
const BEAK = { half: 0.05, spread: (22 * Math.PI) / 180 } as const;
/** 점퍼 팔의 폭과, 팔이 스타의 이끝 위로 비켜 지나는 틈(mm). */
const ARM = { width: 0.5, over: 0.3 } as const;

export interface Jumper {
  star: IndexStar;
  center: Pt;
  pivot: Pt;
  /** 스타가 도는 방향. */
  spin: 1 | -1;
  /** 앉은 자세에서 피벗 → 부리 끝의 길이(mm)와 방향(rad). */
  arm: number;
  rest: number;
  /** 부리가 골을 누르는 방위(스타 중심에서 본 각)와, 그 골(번호 0)이 앉는 스타의 각(rad). */
  azimuth: number;
  seat: number;
  /** 레버가 이 부호로 돌면 스타에서 멀어진다. */
  away: 1 | -1;
  /** 앉은 자세의 부리와, 부리가 매달린 팔 끝의 자리(피벗이 원점, 방향은 월드). */
  beak: Loop;
  elbow: Pt;
  /** 넘어가는 칸 안의 진행(0~1)에서 레버가 들린 각(rad, 늘 양수). */
  lift: (progress: number) => number;
  /** 부리가 이끝을 넘는 진행. 이 뒤로는 점퍼가 스타를 앞으로 민다. */
  peak: number;
}

const LIFT_SAMPLES = 48;

/**
 * 피벗 자리에서 점퍼를 푼다. side는 스타 중심에서 피벗을 볼 때 부리가 반시계(1) 또는 시계(−1) 쪽에 닿는지, spin은 스타가 도는 방향이다.
 */
export function solveJumper(star: IndexStar, center: Pt, pivot: Pt, side: 1 | -1, spin: 1 | -1): Jumper {
  // 부리 끝이 골 바닥 바로 위에서 팔과 반지름이 직각이 되는 자리.
  const reach = star.root + BEAK.half * 1.6;
  const arm = Math.sqrt(distance(center, pivot) ** 2 - reach ** 2);
  const tip = circleMeet(center, reach, pivot, arm, side);
  const azimuth = direction(center, tip);
  const rest = direction(pivot, tip);
  const top = star.tip + ARM.over + ARM.width / 2;
  const wide = BEAK.half + (top - reach) * Math.tan(BEAK.spread);
  const at = (r: number, t: number): Pt => {
    const [x, y] = polar(r, azimuth, center);
    return [x - t * Math.sin(azimuth) - pivot[0], y + t * Math.cos(azimuth) - pivot[1]];
  };
  const beak = [at(reach, -BEAK.half), at(top, -wide), at(top, wide), at(reach, BEAK.half)];
  const away: 1 | -1 = -side as 1 | -1;
  // 레버를 스타 쪽으로 놓았을 때 이에 닿아 멈추는 각(들린 쪽 +).
  const land = (angle: number): number => {
    const teeth = teethNear(star, [center[0] - pivot[0], center[1] - pivot[1]], angle, azimuth);
    return settle(0.45, -0.05, (lift) => {
      const b = turnLoop(beak, away * lift);
      return teeth.every((tooth) => convexGap(tooth, b) > 0);
    }, 50);
  };
  // 부리가 가장 깊이 앉는 스타의 각을 찾는다.
  const p = starPitch(star);
  let seat = azimuth;
  for (let span = p * 0.12; span > p * 1e-4; span *= 0.4) {
    seat = [-2, -1, 0, 1, 2].map((i) => seat + (i * span) / 2).reduce((a, b) => (land(b) < land(a) - 1e-9 ? b : a));
  }
  const base = land(seat);
  const raised = (progress: number): number => Math.max(0, land(seat + spin * p * progress) - base);
  const table = Array.from({ length: LIFT_SAMPLES + 1 }, (_, i) => raised(i / LIFT_SAMPLES));
  // 부리가 이끝을 넘는 자리는 뾰족해서 표 사이를 곧게 이으면 깎인다. 그 자리를 따로 찾아 둔다.
  let peak = table.indexOf(Math.max(...table)) / LIFT_SAMPLES;
  for (let span = 1 / LIFT_SAMPLES; span > 1e-4; span *= 0.5) {
    peak = [-1, 0, 1].map((k) => peak + (k * span) / 2).reduce((a, b) => (raised(b) > raised(a) ? b : a));
  }
  const summit = raised(peak);
  return {
    star, center, pivot, spin, arm, rest, azimuth, seat, away, peak,
    beak: turnLoop(beak, away * base), elbow: turn(at(top, 0), away * base),
    lift: (progress) => {
      const t = (progress - Math.floor(progress)) * LIFT_SAMPLES;
      const i = Math.min(Math.floor(t), LIFT_SAMPLES - 1);
      const k = peak * LIFT_SAMPLES - i;
      if (k > 0 && k < 1) return t - i < k ? table[i] + ((summit - table[i]) * (t - i)) / k : summit + ((table[i + 1] - summit) * (t - i - k)) / (1 - k);
      return table[i] + (table[i + 1] - table[i]) * (t - i);
    },
  };
}

/** 점퍼의 판(피벗이 원점, 앉은 자세): 피벗 눈, 이끝 위로 비켜 가는 팔, 골로 내려가는 부리. */
export const jumperLoops = ({ beak, elbow }: Jumper): Loop[] => [
  discLoop([0, 0], PIVOT_EYE_RADIUS), capsuleLoop([0, 0], elbow, ARM.width), beak,
];

/** 점퍼를 스타로 누르는 판스프링. 스타의 반대쪽에서 팔의 along 자리를 민다. */
export function jumperSpring(jumper: Jumper, along: number, length: number): SideSpring {
  const { pivot, elbow, away } = jumper;
  const azimuth = direction([0, 0], elbow);
  const foot = polar(PIVOT_EYE_RADIUS + 0.45, azimuth + (away * Math.PI) / 2, polar(along - length, azimuth, pivot));
  const lift = Math.max(...Array.from({ length: LIFT_SAMPLES }, (_, i) => jumper.lift(i / LIFT_SAMPLES)));
  return sideSpring(pivot, azimuth, ARM.width, along, foot, BLADE_WIDTH, away * lift, pivot, away);
}

// ────────────────────────────────────────────────────────────────────────────
// 밀기 — 미는 조각이 이를 밀고, 이끝을 넘긴 뒤에는 점퍼가 다음 골까지 넘긴다
// ────────────────────────────────────────────────────────────────────────────

/** 곧은 핑거의 팔(허브 좌표, +X). 끝으로 갈수록 가늘다. */
export const fingerLoop = (reach: number, root = 1, half = 0.4, tip = 0.12): Pt[] => [
  [root, -half], [reach, -tip], [reach, tip], [root, half],
];

export interface PushOptions {
  jumper: Jumper;
  /** 스타가 도는 방향. */
  spin: 1 | -1;
  /** 구동 진행 x(0~1)에서 스타가 angle(rad)에 있을 때 미는 조각과 떨어져 있으면 true. */
  clear: (x: number, angle: number) => boolean;
  /** 점퍼가 이끝을 넘긴 뒤 한 칸을 마저 넘기는 데 쓰는 구동 진행. */
  snap?: number;
  steps?: number;
}

/** 구동 진행 i/steps마다의 스타 진행(칸). 이끝을 넘기지 못한 스타는 미는 조각이 비켜 가는 만큼 점퍼가 되돌린다. */
export function pushStar({ jumper: { star, seat, peak }, spin, clear, snap = 0.04, steps = 240 }: PushOptions): number[] {
  const p = starPitch(star);
  const out = [0];
  let s = 0;
  for (let i = 1; i <= steps; i += 1) {
    const free = (at: number): boolean => clear(i / steps, seat + spin * at * p);
    if (s - Math.floor(s) > peak) s = Math.min(Math.floor(s) + 1, s + 1 / (snap * steps));
    else if (free(s)) s = settle(s, Math.floor(s), free, 12);
    if (!free(s)) {
      let open = s;
      while (!free(open) && open < s + 1.5) open += 0.01;
      s = settle(open, s, free, 1);
    }
    out.push(s);
  }
  return out;
}

/** 스타의 이들과 미는 조각들이 떨어져 있는지. azimuth는 미는 자리의 방위(스타 중심에서 본 각)다. */
export const clearOfTeeth = (star: IndexStar, center: Pt, azimuth: number, angle: number, loops: readonly Loop[]): boolean => {
  const teeth = teethNear(star, center, angle, azimuth);
  return loops.every((loop) => teeth.every((tooth) => convexGap(tooth, loop) > 0));
};

/** 표를 진행 x(0~1)로 읽는다. */
export function readTable(table: readonly number[], x: number): number {
  const t = Math.min(1, Math.max(0, x)) * (table.length - 1);
  const i = Math.min(Math.floor(t), table.length - 2);
  return table[i] + (table[i + 1] - table[i]) * (t - i);
}

// ────────────────────────────────────────────────────────────────────────────
// 그래프 노드
// ────────────────────────────────────────────────────────────────────────────

export interface IndexStarOptions {
  id: string;
  /** 스타를 미는 부품의 노드. */
  driverId: string;
  /** 지난 날수를 세는 축의 노드와, 그 각을 날짜 일련번호로 읽는 함수. */
  clockId: string;
  dayAt: (clockAngle: number) => number;
  star: IndexStar;
  spin: 1 | -1;
  /** 그날 스타가 지금까지 넘어온 칸수(줄지 않는다). */
  count: (day: number) => number;
  /** 구동 각에서 그날 자정의 구동 진행(0~1)을 읽는다. */
  phase: (driverAngle: number, day: number) => number;
  /** 그날 자정에 스타가 구동 진행을 따라 넘어가는 표(칸). */
  table: (day: number, advance: number) => readonly number[];
  object: THREE.Object3D;
}

/** 자정마다 구동 부품에 밀려 넘어가는 스타. 밀리지 않는 날에는 점퍼가 골에 붙잡아 둔다. 각은 넘어온 칸수를 모두 더한 값이다. */
export class IndexStarNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object: THREE.Object3D;

  constructor(private readonly o: IndexStarOptions) {
    this.id = o.id;
    this.inputs = [o.driverId, o.clockId];
    this.object = o.object;
  }

  /** 스타가 넘어온 칸수. 소수부는 넘어가는 중이라는 뜻이다. */
  progress(driverAngle: number, day: number): number {
    const { count, phase, table } = this.o;
    const base = count(day);
    const advance = count(day + 1) - base;
    return advance > 0 ? base + readTable(table(day, advance), phase(driverAngle, day)) : base;
  }

  evaluate(ctx: EvalContext): number {
    const { driverId, clockId, dayAt, star, spin } = this.o;
    return spin * starPitch(star) * this.progress(requireInput(ctx, driverId, this.id), dayAt(requireInput(ctx, clockId, this.id)));
  }
}

/** 스타의 이를 타고 오르내리는 점퍼. */
export class StarJumperNode implements MechanismNode {
  readonly inputs: readonly string[];

  constructor(readonly id: string, starId: string, private readonly jumper: Jumper, readonly object: THREE.Object3D) {
    this.inputs = [starId];
  }

  evaluate(ctx: EvalContext): number {
    const { star, spin, away, lift } = this.jumper;
    return away * lift((spin * requireInput(ctx, this.inputs[0], this.id)) / starPitch(star));
  }
}
