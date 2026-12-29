// 레버 부리·점퍼·핑거·캠이 맞닿는 자리를 평면 윤곽에서 그대로 푸는 접촉 계산 모음(시간·상태를 모르는 순수 함수)

export type Pt = readonly [number, number];
/** 닫힌 다각형(마지막 점을 다시 적지 않는다). */
export type Loop = readonly Pt[];

export const polar = (r: number, a: number, c: Pt = [0, 0]): Pt => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
export const direction = (from: Pt, to: Pt): number => Math.atan2(to[1] - from[1], to[0] - from[0]);
export const distance = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** 점 p를 c 둘레로 a만큼 돌린다. */
export function turn(p: Pt, a: number, c: Pt = [0, 0]): Pt {
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  const x = p[0] - c[0];
  const y = p[1] - c[1];
  return [c[0] + cs * x - sn * y, c[1] + sn * x + cs * y];
}
export const turnLoop = (loop: Loop, a: number, c: Pt = [0, 0]): Pt[] => loop.map((p) => turn(p, a, c));

/** 원 (a, ra)와 (b, rb)의 교점 가운데 a → b의 왼쪽(side 1) 또는 오른쪽(−1) 것. */
export function circleMeet(a: Pt, ra: number, b: Pt, rb: number, side: 1 | -1 = 1): Pt {
  const d = distance(a, b);
  const along = (ra * ra - rb * rb + d * d) / (2 * d);
  const off = side * Math.sqrt(Math.max(0, ra * ra - along * along));
  const ux = (b[0] - a[0]) / d;
  const uy = (b[1] - a[1]) / d;
  return [a[0] + along * ux - off * uy, a[1] + along * uy + off * ux];
}

/** 점 from에서 방향 a로 나간 반직선이 원점 둘레의 반지름 r인 원을 만나는 점(from은 원 안에 있다). */
export function orbitMeet(from: Pt, a: number, r: number): Pt {
  const along = from[0] * Math.cos(a) + from[1] * Math.sin(a);
  return polar(-along + Math.sqrt(along ** 2 - from[0] ** 2 - from[1] ** 2 + r * r), a, from);
}

/** 두 볼록 다각형 사이를 가르는 가장 넓은 틈(mm). 음수면 그만큼 겹쳤다. */
export function convexGap(a: Loop, b: Loop): number {
  let best = -Infinity;
  for (const [p, q] of [[a, b], [b, a]] as const) {
    for (let i = 0; i < p.length; i += 1) {
      const u = p[i];
      const v = p[(i + 1) % p.length];
      const ex = v[0] - u[0];
      const ey = v[1] - u[1];
      const len = Math.hypot(ex, ey);
      if (len < 1e-9) continue;
      // 반시계 다각형의 바깥 법선.
      const nx = ey / len;
      const ny = -ex / len;
      let nearest = Infinity;
      for (const w of q) nearest = Math.min(nearest, (w[0] - u[0]) * nx + (w[1] - u[1]) * ny);
      best = Math.max(best, nearest);
    }
  }
  return best;
}

/** 점에서 다각형 윤곽까지의 부호 있는 거리(바깥이 양수). 오목한 다각형도 된다. */
export function loopDistance(p: Pt, loop: Loop): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i, i += 1) {
    const [ax, ay] = loop[j];
    const [bx, by] = loop[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, (p[0] - ax - t * dx) ** 2 + (p[1] - ay - t * dy) ** 2);
    if ((ay > p[1]) !== (by > p[1]) && p[0] < ((bx - ax) * (p[1] - ay)) / (by - ay) + ax) inside = !inside;
  }
  return (inside ? -1 : 1) * Math.sqrt(best);
}

/**
 * 스프링이 레버를 from에서 to 쪽으로 민다. 처음으로 부딪히기 바로 앞의 각을 돌려준다(부딪히지 않으면 to).
 * clear(각)는 그 각에서 떨어져 있으면 true다. from은 떨어져 있는 자리여야 한다.
 */
export function settle(from: number, to: number, clear: (angle: number) => boolean, steps = 24): number {
  let free = from;
  for (let i = 1; i <= steps; i += 1) {
    const next = from + ((to - from) * i) / steps;
    if (clear(next)) { free = next; continue; }
    let blocked = next;
    for (let k = 0; k < 24; k += 1) {
      const mid = (free + blocked) / 2;
      if (clear(mid)) free = mid; else blocked = mid;
    }
    return free;
  }
  return to;
}

/** 방향 a에서 잰 윤곽의 지지 거리: 원점에서 그 방향으로 가장 멀리 나온 점까지의 높이. 평평한 면이 이 거리에서 닿는다. */
export function supportDistance(loop: Loop, a: number): number {
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  let best = -Infinity;
  for (const [x, y] of loop) best = Math.max(best, x * cs + y * sn);
  return best;
}
