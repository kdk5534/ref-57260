// 케이스의 알람 켬/끔 손잡이에서 온/오프 레버를 거쳐 S/R 바늘의 축까지, 맞닿는 자리와 각을 푸는 계산(순수 함수, 그룹 H)
import { bandOuterRadius } from '../../geometry/caseParts';
import { HAND_MODULE } from '../../geometry/handWheel';
import { capsuleLoop, discLoop, forkLoops } from '../../geometry/outlineUnion';
import { ALARM_TRAIN } from './alarmPlan';
import { direction, distance, orbitMeet, polar, settle, turn, type Loop, type Pt } from './planarContact';

const DEG = Math.PI / 180;
const CENTER: Pt = [0, 0];

// ────────────────────────────────────────────────────────────────────────────
// 1. 레버 — 부채꼴 이가 S/R 관통축의 피니언을 바로 돌린다
// ────────────────────────────────────────────────────────────────────────────

/** S/R 바늘의 관통축. */
export const ALARM_ON_SHAFT: Pt = [20.9868, -23.6831];
/** 레버의 부채꼴 이와 관통축의 피니언, 다이얼 밑에서 관통축이 바늘 관을 돌리는 단의 잇수. */
export const ONOFF_TEETH = { sector: 76, pinion: 14, half: 3, front: [37, 24] } as const;
/** 레버의 축. 부채꼴이 피니언에 물리는 거리에 있다. */
export const ONOFF_POST: Pt = polar(((ONOFF_TEETH.sector + ONOFF_TEETH.pinion) * HAND_MODULE) / 2, 127.7 * DEG, ALARM_ON_SHAFT);
/** 바늘이 S와 R 사이 60°를 가는 동안 레버가 도는 각(rad). */
const TRAVEL = (Math.PI / 3) * (ONOFF_TEETH.pinion / ONOFF_TEETH.sector) * (ONOFF_TEETH.front[1] / ONOFF_TEETH.front[0]);

/** 거버너를 누르는 팔의 길이와 폭, 거버너 아버 위 끝에 박힌 제동 드럼의 반지름과, 레버가 닿을 때 남기는 틈(mm). */
export const ONOFF_ARM = { length: 4.6, width: 0.6, drum: 1.1, gap: 0.005 } as const;
const GOVERNOR = ALARM_TRAIN.governor;
const OFF = direction(ONOFF_POST, GOVERNOR) - Math.asin((ONOFF_ARM.drum + ONOFF_ARM.width / 2 + ONOFF_ARM.gap) / distance(ONOFF_POST, GOVERNOR));
/** 켜짐·꺼짐 자세의 레버 각(rad). */
export const ALARM_ONOFF_ANGLES = { true: OFF - TRAVEL, false: OFF } as const;
const MIDDLE = OFF - TRAVEL / 2;
/** 팔이 제동 드럼에 닿아 거버너를 세웠는지. 눌린 살의 여유(0.02)만큼은 닿은 것으로 본다. */
export const brakesGovernor = (lever: number): boolean => (OFF - lever) * distance(ONOFF_POST, GOVERNOR) < 0.02;

// ────────────────────────────────────────────────────────────────────────────
// 2. 손잡이 — 심 끝의 핀이 레버 꼬리의 갈래를 민다
// ────────────────────────────────────────────────────────────────────────────

/** 손잡이 홈의 방위와, 심에서 밴드 안쪽을 돌아간 판 끝에 선 핀의 방위(손잡이가 가운데일 때, rad), 핀이 도는 반지름과 굵기(mm). */
export const SWITCH = { theta: 297 * DEG, pin: 305.5 * DEG, orbit: 36.9, radius: 0.22 } as const;
/** 두 자리의 가운데에서 레버의 축에서 핀을 본 방향. */
const RAY = direction(ONOFF_POST, polar(SWITCH.orbit, SWITCH.pin));
/** 레버가 가운데에서 a만큼 돌았을 때 손잡이가 서는 각(rad). 핀은 갈래의 가운데 줄과 제 궤도가 만나는 데 있다. */
const knobFor = (a: number): number => (
  direction(CENTER, orbitMeet(ONOFF_POST, RAY + a, SWITCH.orbit)) + 2 * Math.PI - SWITCH.pin
);
/** 켜짐(R)·꺼짐(S)에서 손잡이가 홈 가운데에서 간 각(rad). */
export const alarmSwitchAngle = (enabled: boolean): number => knobFor(((enabled ? -1 : 1) * TRAVEL) / 2);
/** 손잡이가 서는 둘레 위치(mm). 순서는 R, S다. */
export const SWITCH_POSITIONS = [true, false].map((on) => alarmSwitchAngle(on) * bandOuterRadius(0));
/** 손잡이의 각에서 레버의 각(rad). */
export const onOffLeverAngle = (knob: number): number => (
  MIDDLE + direction(ONOFF_POST, polar(SWITCH.orbit, SWITCH.pin + knob)) - RAY
);

// ────────────────────────────────────────────────────────────────────────────
// 3. 꼬리와 점퍼의 윤곽
// ────────────────────────────────────────────────────────────────────────────

/** 가운데 자세의 무브먼트 좌표를 레버의 로컬 좌표(축이 원점, 각 0)로. */
const local = (p: Pt): Pt => {
  const q = turn(p, -MIDDLE, ONOFF_POST);
  return [q[0] - ONOFF_POST[0], q[1] - ONOFF_POST[1]];
};
/** 꼬리(mm): 해머 0과 1의 아버 사이를 지나는 꺾임, 폭, 갈래의 살과 핀과의 틈, 핀 가운데에서 골 바닥과 살 끝까지의 거리. */
const TAIL = { knee: [18.9, -26] as Pt, width: 0.6, prong: 0.3, play: 0.02, back: 0.5, front: 0.2 } as const;
/**
 * 점퍼의 골 둘이 파인 귀(mm): 레버 축에서 잰 반지름, 가운데 자세의 방위, 반각, 골의 깊이와 반폭. S의 골은 press만큼 비켜 파서, 코가
 * 비탈에 걸린 채 레버를 제동 드럼 쪽으로 늘 민다.
 */
const LUG = { radius: 4.8, azimuth: -63 * DEG, half: 6.5 * DEG, inner: 3.6, depth: 0.16, dent: 0.16, press: 0.05 } as const;
const DENTS = [LUG.azimuth - TRAVEL / 2 - LUG.press / LUG.radius, LUG.azimuth + TRAVEL / 2];
/** 가운데 자세에서 방위 a인 귀의 바깥 반지름(mm). */
const lugEdge = (a: number): number => DENTS.reduce(
  (r, at) => r - LUG.depth * Math.max(0, 1 - (Math.abs(a - at) * LUG.radius) / LUG.dent), LUG.radius,
);
function lugLoop(): Loop {
  const from = LUG.azimuth - LUG.half;
  const to = LUG.azimuth + LUG.half;
  const dents = DENTS.flatMap((at) => [-LUG.dent, 0, LUG.dent].map((mm) => at + mm / LUG.radius));
  const even = Array.from({ length: 9 }, (_, i) => from + ((to - from) * i) / 8).filter((a) => dents.every((d) => Math.abs(d - a) > 0.004));
  const rim = [...dents, ...even].sort((a, b) => a - b).filter((a, i, all) => i === 0 || a - all[i - 1] > 1e-3);
  // 귀의 밑동은 꼬리 속까지 들어간다.
  const root = direction(ONOFF_POST, TAIL.knee);
  return [
    ...rim.map((a) => polar(lugEdge(a), a, ONOFF_POST)), ...[to, LUG.azimuth, root].map((a) => polar(LUG.inner, a, ONOFF_POST)),
    polar(LUG.radius - 0.2, root, ONOFF_POST),
  ];
}
/** 레버 꼬리의 윤곽(레버의 로컬 좌표). 끝은 손잡이의 핀을 무는 갈래다. */
export function tailLoops(): Loop[] {
  const pin = polar(SWITCH.orbit, SWITCH.pin);
  const reach = distance(ONOFF_POST, pin);
  return [
    discLoop(ONOFF_POST, 0.6), capsuleLoop(ONOFF_POST, TAIL.knee, TAIL.width),
    ...forkLoops(ONOFF_POST, RAY, TAIL.knee, {
      width: TAIL.width, floor: reach - TAIL.back, tip: reach + TAIL.front, half: SWITCH.radius + TAIL.play, prong: TAIL.prong,
    }),
    lugLoop(),
  ].map((loop) => loop.map(local));
}
/** 부채꼴 이에서 관통축을 보는 방향(레버의 로컬 좌표, 두 자리의 가운데, rad). */
export const SECTOR_MIDDLE = direction(ONOFF_POST, ALARM_ON_SHAFT) - MIDDLE;

/** 점퍼(mm): 코의 반지름, 날의 폭·길이·두께. 날은 귀의 테와 나란히 서고, 코는 골 바닥보다 조금 더 들어간 자리를 향한다. */
const NOSE = 0.12;
const NOSE_AT = polar(LUG.radius - 0.06, LUG.azimuth, ONOFF_POST);
export const ONOFF_DETENT = {
  nose: NOSE, width: 0.135, length: 3, thickness: 0.26, root: polar(3, LUG.azimuth + Math.PI / 2, NOSE_AT), angle: LUG.azimuth - Math.PI / 2,
} as const;
/** 골의 비탈이 둘레와 이루는 각(rad)과, 코가 미는 자리의 반지름(mm). */
export const ONOFF_FLANK = { slope: Math.atan(LUG.depth / LUG.dent), radius: LUG.radius } as const;
/** 레버가 lever에 있을 때 점퍼 날의 방향각(rad). 코가 귀의 테에 닿을 때까지 바깥으로 밀린다. */
export const onOffDetentAngle = (lever: number): number => ONOFF_DETENT.angle + settle(0.12, 0, (a) => {
  const p = turn(NOSE_AT, a, ONOFF_DETENT.root);
  const inward = direction(p, ONOFF_POST);
  for (let k = -8; k <= 8; k += 1) {
    const q = polar(NOSE + 0.01, inward + (k * Math.PI) / 18, p);
    if (distance(ONOFF_POST, q) < lugEdge(direction(ONOFF_POST, q) - (lever - MIDDLE))) return false;
  }
  return true;
});
