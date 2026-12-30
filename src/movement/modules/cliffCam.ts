// 레버를 천천히 들었다가 벼랑에서 떨어뜨리는 캠의 윤곽과, 그 위에 얹힌 부리의 각을 푸는 계산(순수 함수)
import { direction, distance, polar, settle, turn, type Pt } from './planarContact';

const TWO_PI = Math.PI * 2;

/** 단 하나: 부리가 벼랑에서 떨어지는 때와 그 앞의 오르는 구간(캠이 돈 바퀴), 꼭대기의 반지름(mm). */
export interface CamLobe { at: number; rise: readonly [number, number]; top: number }

export interface CliffCamSpec {
  center: Pt;
  /** 레버의 축. */
  post: Pt;
  /** 캠 중심에서 레버의 축을 볼 때 부리가 닿는 쪽(반시계 쪽 1). 1이면 레버는 시계 방향(−)으로, −1이면 반시계(+)로 들린다. */
  side: 1 | -1;
  /** 캠이 앞에서 볼 때 도는 쪽(반시계 1)과 0바퀴일 때의 각(rad). */
  spin: 1 | -1;
  phase: number;
  /** 낮은 자리의 반지름과 부리 끝의 반폭(mm). */
  base: number;
  half: number;
  /** 떨어지는 때의 순서로 적는다. 마지막 것은 한 바퀴를 넘지 않는다. */
  lobes: readonly CamLobe[];
}

export interface CliffCam {
  /**
   * 부리가 낮은 자리에 얹힌 자세에서, 캠 중심으로부터 r만큼 나가고 캠이 다가오는 쪽으로 t만큼 간 점(mm). 부리의 살을 그리는 데 쓴다.
   */
  beakPoint(r: number, t: number): Pt;
  /** 가운데 높이에서 부리 끝이 있는 반지름(mm). */
  mid: number;
  /** 부리가 가장 높은 단에 올랐을 때의 레버 각(rad). 낮은 자리가 0이다. */
  travel: number;
  /** 캠의 각에서, 스프링에 밀린 부리가 캠에 얹혀 선 레버의 각(rad). */
  leverAngle(camAngle: number): number;
  /** 캠의 각 0에서 본 윤곽(반시계). */
  outline(): Pt[];
}

/** 벼랑 아래쪽을 물려 깎는 길이(mm). 부리가 떨어지며 그리는 호를 비켜 준다. */
const CLIFF_RELIEF = 0.07;

export function cliffCam({ center, post, side, spin, phase, base, half, lobes }: CliffCamSpec): CliffCam {
  const highest = Math.max(...lobes.map((l) => l.top));
  // 부리가 가운데 높이에 있을 때 캠의 반지름 방향으로 움직이게 방위를 잡는다.
  const mid = (base + highest) / 2;
  const azimuth = direction(center, post) + side * Math.acos(mid / distance(center, post));
  const midPoint = (r: number, t: number): Pt => {
    const [cs, sn] = [Math.cos(azimuth), Math.sin(azimuth)];
    const y = -spin * t;
    return [center[0] + r * cs - y * sn, center[1] + r * sn + y * cs];
  };
  /** 점 p가 캠 중심에서 r에 올 때까지 레버를 돌리는 각(rad, p가 있는 자세에서). */
  const leverTo = (p: Pt, r: number): number => {
    let [lo, hi] = [-0.2, 0.2];
    for (let i = 0; i < 50; i += 1) {
      const a = (lo + hi) / 2;
      if ((distance(center, turn(p, a, post)) > r) === (side > 0)) lo = a; else hi = a;
    }
    return (lo + hi) / 2;
  };
  /** 부리 끝의 두 모서리: 캠이 다가오는 쪽과 떠나는 쪽. 떠나는 쪽이 마지막에 벼랑을 넘는다. */
  const midCorners: readonly [Pt, Pt] = [midPoint(mid, half), midPoint(mid, -half)];
  const low = leverTo(midCorners[1], base);
  const corners = midCorners.map((p) => turn(p, low, post));
  const travel = leverTo(corners[0], highest);

  /** 방위 a에 놓인 살이 부리의 방위까지 오려면 더 돌아야 하는 만큼(바퀴). */
  const turnsTo = (a: number): number => (spin * (azimuth - a)) / TWO_PI;
  /** 단마다의 벼랑: 떠나는 쪽 모서리가 그 때에 꼭 맞춰 넘도록 잡은 위 끝과 아래 끝의 자리(바퀴). */
  const cliffs = lobes.map(({ at, top }) => {
    const offset = (r: number): number => turnsTo(direction(center, turn(corners[1], leverTo(corners[1], r), post)));
    return { top: at + offset(top) - 1e-7, foot: at + offset(base) - CLIFF_RELIEF / (TWO_PI * base) };
  });
  /** 캠의 자리 u(바퀴)에서, 중심에서 r만큼 떨어진 점이 보는 윤곽의 반지름(mm). 벼랑이 비스듬해 r에 따라 앞뒤 단이 갈린다. */
  const radius = (u: number, r: number): number => {
    let at = u - Math.floor(u);
    let i = cliffs.findIndex(({ top, foot }, k) => {
      const s = Math.min(1, Math.max(0, (r - base) / (lobes[k].top - base)));
      return at < foot + (top - foot) * s;
    });
    if (i < 0) [i, at] = [0, at - 1];
    const { rise: [from, to], top } = lobes[i];
    return base + (top - base) * Math.min(1, Math.max(0, (at - from) / (to - from)));
  };

  /**
   * 벼랑의 위 모서리가 부리 끝의 두 모서리 사이에 와 있으면 그 변이 모서리에 얹힌다. 떠나는 쪽 끝의 자투리는 벼랑을 넘는 순간과
   * 겹치므로 보지 않는다.
   */
  const onPeak = (turned: number, [a, b]: readonly Pt[]): boolean => lobes.some(({ top }, i) => {
    const ahead = cliffs[i].top - turned - Math.round(cliffs[i].top - turned);
    if (Math.abs(ahead) > 0.02) return false;
    const peak = polar(top, azimuth - spin * TWO_PI * ahead, center);
    const cross = (p: Pt): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const along = ((peak[0] - a[0]) * (b[0] - a[0]) + (peak[1] - a[1]) * (b[1] - a[1])) / distance(a, b) ** 2;
    const depth = -Math.sign(cross(center)) * cross(peak) / distance(a, b);
    return along > 0 && along < 0.9 && depth > 0 && depth < 0.01;
  });

  return {
    mid, travel,
    beakPoint: (r, t) => turn(midPoint(r, t), low, post),
    leverAngle: (camAngle) => {
      const turned = (spin * (camAngle - phase)) / TWO_PI;
      return settle(travel - side * 0.01, side * 0.002, (lever) => {
        const tip = corners.map((c) => turn(c, lever, post));
        return !onPeak(turned, tip) && tip.every((p) => {
          const r = distance(center, p);
          return r >= radius(turnsTo(direction(center, p)) + turned, r);
        });
      }, 240);
    },
    outline: () => {
      const at = (u: number, r: number): Pt => polar(r, azimuth - phase - spin * TWO_PI * u);
      const out: Pt[] = [];
      lobes.forEach(({ rise: [from, to], top }, i) => {
        const start = i === 0 ? cliffs[lobes.length - 1].foot - 1 : cliffs[i - 1].foot;
        const flat = Math.max(4, Math.ceil((TWO_PI * (from - start)) / 0.12));
        for (let k = 0; k < flat; k += 1) out.push(at(start + ((from - start) * k) / flat, base));
        for (let k = 0; k < 24; k += 1) out.push(at(from + ((to - from) * k) / 24, base + ((top - base) * k) / 24));
        const dwell = Math.max(1, Math.ceil((TWO_PI * (cliffs[i].top - to)) / 0.12));
        for (let k = 0; k <= dwell; k += 1) out.push(at(to + ((cliffs[i].top - to) * k) / dwell, top));
      });
      return spin > 0 ? out.reverse() : out;
    },
  };
}
