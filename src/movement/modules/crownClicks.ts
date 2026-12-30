// 알람 크라운이 정방향으로는 태엽을, 역방향으로는 알람 시각을 돌리도록 힘을 가르는 한 방향 클릭 둘의 접촉과 형상(그룹 H)
import type * as THREE from 'three';
import { slabGeometry } from '../../geometry/flatPart';
import { tube } from '../../geometry/handWheel';
import { capsuleLoop, discLoop, loopShape, unionShape } from '../../geometry/outlineUnion';
import { mergeSolids } from '../../geometry/cageParts';
import { cliffCam } from './cliffCam';
import { distance, loopDistance, settle, turn, type Loop, type Pt } from './planarContact';

const TWO_PI = Math.PI * 2;

/**
 * 감기 휠은 아버에 끼워져 헛돌고, 그 위에 선 판스프링 클릭 둘이 가운데의 래칫 둘을 만진다. winding은 아버에 박힌 래칫을 감는 쪽(앞에서 볼
 * 때 시계 방향)으로만 밀고, setting은 알람 시각을 맞추는 관의 래칫을 그 반대쪽으로만 민다. 한쪽이 미는 동안 다른 쪽은 톱니를 타고 넘는다.
 */
export const CLICK_TEETH = 16;
const RATCHET = { base: 1.5, top: 1.82, rise: [0.22, 0.86] } as const;
export type CrownClick = 'winding' | 'setting';
const KEYS: readonly CrownClick[] = ['winding', 'setting'];
/** 클릭의 발이 선 자리(감기 휠의 테, mm). */
const FOOT_RADIUS = 4.4;
const FEET: Readonly<Record<CrownClick, Pt>> = { winding: [0, FOOT_RADIUS], setting: [0, -FOOT_RADIUS] };
/** 톱니의 골과 끝의 반지름(mm). */
export const RATCHET_BASE = RATCHET.base;
export const RATCHET_RADIUS = RATCHET.top;
const TIP_HALF = 0.03;
/** 래칫이 휠보다 앞서 도는 쪽(앞에서 볼 때 반시계 +)으로 클릭이 헛도는지. 부리와 발이 그 뒤에 있어 막힐 때 날은 눌린다. */
const SLIP: Readonly<Record<CrownClick, 1 | -1>> = { winding: -1, setting: 1 };
const contact = (which: CrownClick): ReturnType<typeof cliffCam> => cliffCam({
  center: [0, 0], post: FEET[which], side: SLIP[which], spin: SLIP[which], phase: 0, base: RATCHET.base, half: TIP_HALF,
  lobes: Array.from({ length: CLICK_TEETH }, (_, i) => ({
    at: (i + 1) / CLICK_TEETH, rise: [(i + RATCHET.rise[0]) / CLICK_TEETH, (i + RATCHET.rise[1]) / CLICK_TEETH], top: RATCHET.top,
  })),
});
const CONTACTS: Readonly<Record<CrownClick, ReturnType<typeof cliffCam>>> = { winding: contact('winding'), setting: contact('setting') };

const PITCH = TWO_PI / CLICK_TEETH;
/** 톱니를 넘을 때 클릭이 들리는 각(rad). */
export const CLICK_TRAVEL = Math.abs(CONTACTS.setting.travel);
/** 래칫의 윤곽(반시계). */
export const ratchetLoop = (which: CrownClick): Pt[] => CONTACTS[which].outline();
/** 골에 떨어진 클릭이 톱니의 벽에 닿을 때까지 래칫이 거꾸로 도는 각(rad). 떨어지는 부리를 비켜 벽 아래를 깎은 만큼이다. */
export const CLICK_BITE = (() => {
  const { beakPoint, mid } = CONTACTS.setting;
  const ratchet = ratchetLoop('setting');
  const tips = [TIP_HALF, -TIP_HALF].map((t) => beakPoint(mid + 0.01, t));
  return settle(0, PITCH / 2, (a) => tips.every((p) => loopDistance(turn(p, a), ratchet) > 0));
})();

// ────────────────────────────────────────────────────────────────────────────
// 구동기
// ────────────────────────────────────────────────────────────────────────────

/** 감기 휠과 두 클릭의 각(rad). 클릭은 골에 앉은 자세가 0이다. */
export interface CrownClickPose { wheel: number; lifts: Readonly<Record<CrownClick, number>> }

/** 감기 휠의 각을 따라가는 상태. 두 래칫 가운데 움직인 쪽은 클릭이 톱니의 벽에 걸린 채 휠이 민 것이다. */
export class CrownClickDriver {
  private last: Record<CrownClick, number> | null = null;
  private wheel = 0;
  /** 클릭마다 마지막으로 떨어진 골의 번호. */
  private readonly seats: Record<CrownClick, number> = { winding: 0, setting: 0 };

  /** 래칫이 휠보다 헛도는 쪽으로 앞선 만큼(톱니). */
  private slipped(which: CrownClick, ratchet: number): number { return (SLIP[which] * (ratchet - this.wheel)) / PITCH; }

  /** 클릭이 지금 골의 벽에 걸려 래칫을 밀 때 휠의 각. */
  private driving(which: CrownClick, ratchet: number): number {
    return ratchet - SLIP[which] * (this.seats[which] * PITCH - CLICK_BITE);
  }

  /** 크라운을 which가 미는 쪽으로 step(rad)까지 돌린다. 그 클릭이 제 래칫에 걸리면 true. 그때까지 래칫은 돌지 않는다. */
  engage(which: CrownClick, step: number): boolean {
    if (!this.last) return false;
    const slack = SLIP[which] * (this.driving(which, this.last[which]) - this.wheel);
    this.wheel += SLIP[which] * Math.min(slack, step);
    return slack <= step;
  }

  /** 두 래칫의 각(rad)에서 감기 휠과 클릭의 각을 정한다. 처음에는 감는 쪽 클릭이 걸려 있다. */
  update(ratchets: Readonly<Record<CrownClick, number>>): CrownClickPose {
    const { last, seats } = this;
    if (!last) this.wheel = this.driving('winding', ratchets.winding);
    else for (const which of ['setting', 'winding'] as const) if (ratchets[which] !== last[which]) this.wheel = this.driving(which, ratchets[which]);
    this.last = { ...ratchets };
    const lift = (which: CrownClick): number => {
      const turned = this.slipped(which, ratchets[which]);
      const seat = Math.floor(turned + 1e-9);
      // 벽 쪽으로 물러난 만큼은 아직 같은 골이다.
      if (seat > seats[which] || turned < seats[which] - CLICK_BITE / PITCH - 1e-6) seats[which] = seat;
      return turned < seats[which] ? 0 : CONTACTS[which].leverAngle(ratchets[which] - this.wheel);
    };
    return { wheel: this.wheel, lifts: { winding: lift('winding'), setting: lift('setting') } };
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 형상 — z는 감기 휠의 가운데 높이에서 잰다
// ────────────────────────────────────────────────────────────────────────────

/** 래칫과 클릭의 두께, 두 층의 가운데 z, 날의 폭(mm). 맞추는 쪽은 집게의 마찰만 이기면 되므로, 감을 때 관을 덜 끌도록 가늘다. */
export const CLICK_THICKNESS = 0.18;
export const CLICK_Z: Readonly<Record<CrownClick, number>> = { winding: 0.52, setting: 0.75 };
export const CLICK_WIDTH: Readonly<Record<CrownClick, number>> = { winding: 0.16, setting: 0.1 };
const EYE = { radius: 0.4, bore: 0.17, pin: 0.14, seat: 0.34, cap: 0.28 } as const;
const HALF = CLICK_THICKNESS / 2;

/** 래칫 판. 원점은 축, z는 판의 가운데다. */
export const ratchetGeometry = (which: CrownClick, bore: number): THREE.BufferGeometry => (
  slabGeometry(loopShape(ratchetLoop(which)), -HALF, HALF, { bore })
);

/** 클릭의 날(발이 원점, 골에 앉은 자세): 발의 눈, 이끝 위를 지나는 날, 골로 내려오는 부리. */
export function clickLoops(which: CrownClick): Loop[] {
  const { beakPoint, mid } = CONTACTS[which];
  const [x, y] = FEET[which];
  const over = RATCHET.top + (mid - RATCHET.base) + 0.16;
  const neck = beakPoint(over, 0.32);
  // 부리의 두 옆면은 날의 가운데 줄에서 시작해 날 속에 묻힌다.
  const back = distance(FEET[which], neck);
  const root: Pt = [neck[0] + (0.2 * (x - neck[0])) / back, neck[1] + (0.2 * (y - neck[1])) / back];
  const beak: Pt[] = [beakPoint(mid, -TIP_HALF), neck, root, beakPoint(mid, TIP_HALF)];
  const area = beak.reduce((sum, [a, b], i) => {
    const [c, d] = beak[(i + 1) % beak.length];
    return sum + a * d - b * c;
  }, 0);
  return [discLoop(FEET[which], EYE.radius), capsuleLoop(FEET[which], neck, CLICK_WIDTH[which]), area > 0 ? beak : beak.reverse()]
    .map((loop) => loop.map(([a, b]): Pt => [a - x, b - y]));
}
/** 발에서 부리까지 휘는 날의 길이(mm). */
export const CLICK_LENGTH = (() => {
  const { beakPoint, mid } = CONTACTS.setting;
  const [x, y] = beakPoint(mid, 0);
  return Math.hypot(x - FEET.setting[0], y - FEET.setting[1]);
})();
export const clickGeometry = (which: CrownClick): THREE.BufferGeometry => (
  slabGeometry(unionShape(clickLoops(which)), -HALF, HALF, { bore: EYE.bore, chamfer: 0.01 })
);
export const clickFoot = (which: CrownClick): Pt => FEET[which];

/** 감기 휠의 윗면(z)에 선 클릭의 기둥 둘. 턱이 날의 눈을 받치고 끝의 머리가 빠지지 않게 잡는다. */
export function clickPostGeometry(face: number): THREE.BufferGeometry {
  return mergeSolids(KEYS.flatMap((which) => {
    const [x, y] = FEET[which];
    const z = CLICK_Z[which];
    return [
      tube(0, EYE.seat, face - 0.1, z - HALF - 0.01), tube(0, EYE.pin, face - 0.1, z + HALF + 0.05), tube(0, EYE.cap, z + HALF + 0.01, z + HALF + 0.09),
    ].map((g) => g.translate(x, y, 0));
  }));
}
