// 기어 회전비를 오차 없이 다루기 위한 최소 유리수(기약분수) 연산 모음.

/** 기약분수. 분모 d는 항상 양수다. */
export interface Rational {
  readonly n: number;
  readonly d: number;
}

export function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function lcmInt(a: number, b: number): number {
  const g = gcdInt(a, b);
  return g === 0 ? 0 : Math.abs(Math.round(a) * Math.round(b)) / g;
}

/** 정수 분자/분모를 기약분수로 만든다. */
export function rational(n: number, d = 1): Rational {
  if (!Number.isInteger(n) || !Number.isInteger(d)) {
    throw new Error(`rational: 정수 분자/분모만 허용한다 (${n}/${d})`);
  }
  if (d === 0) throw new Error('rational: 분모가 0이다');
  const sign = d < 0 ? -1 : 1;
  const g = gcdInt(n, d) || 1;
  return { n: (sign * n) / g, d: (sign * d) / g };
}

export function mulRational(a: Rational, b: Rational): Rational {
  return rational(a.n * b.n, a.d * b.d);
}

export function rationalValue(r: Rational): number {
  return r.n / r.d;
}
