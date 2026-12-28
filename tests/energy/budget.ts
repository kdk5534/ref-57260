// 태엽 토크, 탈진기 진폭, 판스프링 힘을 실물 치수에서 계산하는 식 — 가정한 물성은 전부 여기 모은다
import type { MainspringGeometry } from '../../src/geometry/mainspring';
import { HAIRSPRING, hairspringPoint, BEAT_HZ, ESCAPEMENT_ANGLES } from '../../src/geometry/escapement';
import { TOURBILLON_SCALE } from '../../src/geometry/tourbillon';

/**
 * 가정한 물성. 단위는 N, mm, g, s이고 토크는 N·mm(= mJ/rad)다.
 * 형상(치수·잇수·관성)은 모두 만들어진 부품에서 읽고, 여기 값만 재료·마찰의 통상값을 쓴다.
 */
export const ASSUMED = {
  /** 스프링 합금의 탄성률과 탄성 한계(N/mm²). */
  young: 200e3, yieldStress: 2600,
  /** 태엽 코일끼리 스치며 잃고 남는 비율, 기어 한 물림(피벗 포함)이 넘겨주는 비율, 케이지 안 직각 물림 둘의 합. */
  coil: 0.95, mesh: 0.95, cageMeshes: 0.85,
  /** 탈진기: 임펄스 면의 마찰을 빼고 남는 비율, 레버가 도는 동안 임펄스가 차지하는 비율, 휠이 거저 떨어지는 각(°). */
  impulse: 0.8, impulseShare: 0.8, drop: 1.5,
  /** 밸런스의 Q(공기·피벗 마찰). 낮은 쪽은 진폭 하한, 높은 쪽은 상한 계산에 쓴다. */
  qLow: 150, qHigh: 300,
  /** 피벗의 마찰 계수와 반지름(mm). 느린 휠은 자기 무게만큼만 문다. */
  friction: 0.2, pivotRadius: 0.4,
  /** 기름칠한 연마 강철 면(캠·핀)의 마찰 계수, 핑거나 턱이 이를 밀고 미끄러지며 넘겨주는 비율. */
  polished: 0.12, sliding: 0.7,
  /** 판스프링이 쉬는 자리에서 이미 휘어 있는 각(rad). */
  preload: 0.08,
} as const;

const A = ASSUMED;
const TWO_PI = Math.PI * 2;

/** 감김이 level일 때 태엽이 내는 토크(N·mm). 판의 자유 상태를 곧은 것으로 본다 — 굽힘 강성 × 감긴 각 ÷ 길이. */
export function springTorque(spring: MainspringGeometry, level: number): number {
  const { stripThickness: t, stripHeight: h } = spring.params;
  return ((A.young * h * t ** 3) / 12) * ((TWO_PI * spring.turnsAt(level)) / spring.length);
}

/** 판이 되돌아오지 못할 만큼 휘기 시작하는 토크(N·mm). */
export function yieldTorque(spring: MainspringGeometry): number {
  const { stripThickness: t, stripHeight: h } = spring.params;
  return (A.yieldStress * h * t ** 2) / 6;
}

/** 헤어스프링의 각 강성(N·mm/rad). 구면에 누운 리본이라 자리마다 휘는 축이 기운다. */
export function hairspringStiffness(): number {
  const H = HAIRSPRING;
  const t = H.thickness * TOURBILLON_SCALE;
  const w = H.width * TOURBILLON_SCALE;
  const n = 4000;
  let compliance = 0;
  for (let i = 0; i < n; i++) {
    const [p, q] = [hairspringPoint(i / n), hairspringPoint((i + 1) / n)];
    // 구면 법선이 축(z)과 이루는 각의 코사인. 적도에서는 얇은 쪽으로만, 극에 가까울수록 넓은 쪽으로도 휜다.
    const cos = (p.z - H.centerZ) / H.radius;
    compliance += (p.distanceTo(q) * TOURBILLON_SCALE * 12 * ((1 - cos * cos) / (w * t ** 3) + (cos * cos) / (t * w ** 3))) / A.young;
  }
  return 1 / compliance;
}

/** 관성 J(g·mm²)인 밸런스의 고유 진동수(Hz). */
export function balanceFrequency(J: number): number {
  return Math.sqrt((hairspringStiffness() * 1e6) / J) / TWO_PI;
}

/**
 * 케이지 토크(N·mm)와 케이지로 환산한 트레인 관성(g·mm²)에서 밸런스가 자리 잡는 진폭(rad)을 구한다.
 * 박자마다 서 있던 트레인이 다시 출발하므로, 이스케이프 휠은 달아나는 팔레트를 따라잡은 뒤에야 힘을 준다.
 * 진폭이 커질수록 임펄스 시간이 짧아져 받는 에너지가 줄고, 잃는 에너지(π/Q × 진동 에너지)는 는다 — 둘이 같은 자리다.
 * 0이면 팔레트를 따라잡지 못해 서는 것이다.
 */
export function settledAmplitude(cageTorque: number, trainInertia: number, balanceInertia: number, q: number): number {
  const omega = TWO_PI * BEAT_HZ;
  const accel = (cageTorque * 1e6) / trainInertia; // rad/s²
  const impulse = ((12 - A.drop) / 10) * (Math.PI / 180); // 이스케이프 휠은 케이지의 10배로 돈다
  const swing = 2 * ESCAPEMENT_ANGLES.lift * A.impulseShare;
  const net = (theta: number): number => {
    const time = swing / (omega * theta);
    const caught = (2 * impulse) / time / accel;
    const given = cageTorque * impulse * Math.max(0, 1 - caught / time) * A.impulse;
    const lost = (((balanceInertia * 1e-6) / 2) * (omega * theta) ** 2 * Math.PI) / q;
    return given - lost;
  };
  let [lo, hi] = [0, 20];
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (net(mid) > 0) lo = mid; else hi = mid;
  }
  return lo;
}

export interface Blade { length: number; width: number; thickness: number }

/** 고정단에서 angle(rad)만큼 휜 판스프링에 든 에너지(mJ). 끝이 밀리는 외팔보다. */
export function bladeEnergy(b: Blade, angle: number): number {
  return (3 * A.young * ((b.thickness * b.width ** 3) / 12) * angle ** 2) / (2 * b.length);
}

/** 그만큼 휜 판스프링이 고정단 둘레로 되펴지려는 토크(N·mm). */
export function bladeTorque(b: Blade, angle: number): number {
  return (2 * bladeEnergy(b, angle)) / angle;
}

/** 그때 고정단 표면의 변형률. */
export function bladeStrain(b: Blade, angle: number): number {
  return (1.5 * b.width * angle) / b.length;
}
