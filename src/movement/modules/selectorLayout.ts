// 케이스 셀렉터와 한 몸으로 도는 선택 링 둘의 단과, 거기 얹히는 야간·침묵·모드 레버의 자리와 맞닿는 각을 푸는 계산(순수 함수)
import type { SonnerieMode } from '../../core/striking';
import { followerAngle, type CamProfile } from '../graph';
import { CASE_CONTROLS } from './caseExterior';
import { circleMeet, direction, distance, polar, settle, turn, type Loop, type Pt } from './planarContact';
import { NIGHT_FOLLOWER, NIGHT_LEVER_ANGLES, SON_POS } from './sonnerie';
import { DRUM_SECONDS, DRUM_WARNING, drumSecondsBefore, QUARTERS, STRIKE_POS } from './strikePlan';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;
const CENTER: Pt = [0, 0];

// ────────────────────────────────────────────────────────────────────────────
// 1. 선택 링 — 케이스 손잡이의 각 그대로 무브먼트 중심을 돈다
// ────────────────────────────────────────────────────────────────────────────

/** silence는 S·N·C 셀렉터, strike는 G·P 셀렉터와 함께 도는 링이다. */
export type SelectorRing = 'silence' | 'strike';
export type SelectorAngles = Readonly<Record<SelectorRing, number>>;

const knobAngle = (mm: number): number => mm / CASE_CONTROLS.knobRadius;
const [KNOB_S, KNOB_N, KNOB_C] = CASE_CONTROLS.sonnerie.positions.map(knobAngle);
export const [KNOB_G, KNOB_P] = CASE_CONTROLS.strikeMode.positions.map(knobAngle);

/** 소네리 모드와 야간 침묵 설정에서 두 손잡이가 서는 각(rad). */
export const selectorAngles = (mode: SonnerieMode, nightSilence: boolean): SelectorAngles => ({
  silence: mode === 'silence' ? KNOB_S : nightSilence ? KNOB_N : KNOB_C,
  strike: mode === 'petite' ? KNOB_P : KNOB_G,
});

/** 그래프 상태에서 두 손잡이의 각을 담는 키와, 그 상태 조각. */
export const SELECTOR_KEY = 'selectors';
export const selectorGraphState = (angles: SelectorAngles): Record<string, unknown> => ({ [SELECTOR_KEY]: angles });
/** 그래프 노드 id. */
export const SELECTOR_IDS = {
  silenceKnob: 'sonSilenceKnob', strikeKnob: 'sonStrikeKnob', silenceRing: 'sonSilenceRing', strikeRing: 'sonStrikeRing',
  modeLever: 'sonModeLever', modePinion: 'sonModePinion',
} as const;

/** 링의 층(z, 두께 가운데)과 안팎 반지름(mm). 앞 플레이트 바로 밑, 무브먼트와 케이스 사이의 빈 고리를 지난다. */
export const RING_Z: Readonly<Record<SelectorRing, number>> = { silence: 12.72, strike: 12.95 };
export const RING = { inner: 35.55, outer: 36.35 } as const;
/** 침묵 링의 안쪽 이(한 바퀴로 친 잇수와 낸 구간)와, 거기 물려 야간 침묵 디스크를 돌리는 12날 피니언이 선 방위(rad). */
export const SILENCE_RACK = { teeth: 418, pinion: 12, half: 4, azimuth: (246 * Math.PI) / 180 } as const;
const silenceDiscTurn = (knob: number): number => (((knob * SILENCE_RACK.teeth) / SILENCE_RACK.pinion) * 180) / Math.PI;
/** 셀렉터의 자리(S·N·C)마다 야간 침묵 디스크가 시계 방향으로 돌아가 있는 각(도). */
export const SILENCE_DISC_DEG = { silence: silenceDiscTurn(KNOB_S), night: silenceDiscTurn(KNOB_N), chime: silenceDiscTurn(KNOB_C) } as const;

/** 안쪽 변에서 안으로 솟은 단. at은 링에 붙은 방위(rad), lift는 솟은 높이(mm)다. */
interface Rise { at: number; lift: number }
/** 단의 평평한 반폭과 양쪽 비탈의 길이(mm). */
const RISE = { flat: 0.25, ramp: 1.0 } as const;
/** 점퍼의 코가 앉는 골의 깊이와 반폭(mm). */
const DENT = { depth: 0.16, half: 0.3 } as const;
/** 맞닿은 면 사이에 남기는 틈(mm). */
const GAP = 0.01;

// ────────────────────────────────────────────────────────────────────────────
// 2. 야간 레버 — 캠이 높거나 S 링의 단이 밀면 침묵 쪽(반시계)으로 돈다
// ────────────────────────────────────────────────────────────────────────────

/** 야간 레버와 침묵 레버가 겹쳐 도는 기둥. */
export const SILENCE_POST: Pt = [SON_POS.nightLever.x, SON_POS.nightLever.y];
/** 야간 레버가 허용에서 침묵까지 도는 각(rad). */
export const NIGHT_TRAVEL = NIGHT_LEVER_ANGLES.silent - NIGHT_LEVER_ANGLES.active;
/** 링에 닿는 핀의 반지름(mm). */
export const RING_PIN = 0.15;
/** S 링의 단이 미는, 야간 레버 꼬리의 핀(허용 자세). */
export const NIGHT_PIN: Pt = polar(RING.inner - RING_PIN - GAP, 283.4 * DEG);

// ────────────────────────────────────────────────────────────────────────────
// 3. 침묵 레버 — 손가락이 멈춤 원판의 홈에 들어가 드럼을 붙잡는다
// ────────────────────────────────────────────────────────────────────────────

const DRUM = STRIKE_POS.drum;
/** 멈춤 원판의 반지름(mm). */
export const DISC_RADIUS = 4.0;
/** 손가락 끝과 홈 바닥이 원판 중심에서 떨어진 거리(mm). */
const FINGER_TIP = 3.72;
const NOTCH_FLOOR = 3.68;
/** 손가락의 폭: 끝, 원판의 테, 뿌리에서(드럼 축에서 잰 반지름과 폭, mm). */
const FINGER = [[FINGER_TIP, 0.12], [DISC_RADIUS, 0.18], [4.35, 0.26]] as const;
/**
 * 홈의 막는 벽과 손가락 사이의 틈, 반대쪽 벽에 두는 여유(mm). 막는 벽의 틈은 앵커의 안쪽 턱이 핀에서 떨어진 틈보다 넓어, 턱이 드럼을
 * 받치고 있는 동안에는 손가락이 짐 없이 드나든다.
 */
export const NOTCH = { face: 0.02, play: 0.05 } as const;

/** 손가락의 자리. 여기서 원판이 미는 힘이 기둥을 지나므로, 드럼이 아무리 밀어도 레버가 밀려나지 않는다. */
const FINGER_RADIUS = (FINGER_TIP + DISC_RADIUS) / 2;
const FINGER_AZIMUTH = direction(DRUM, SILENCE_POST) + Math.acos(FINGER_RADIUS / distance(DRUM, SILENCE_POST));
/** 막는 면은 기둥을 중심으로 한 호라서, 손가락이 드나드는 동안 드럼을 되밀지 않는다. */
const FACE = distance(SILENCE_POST, polar(FINGER_RADIUS, FINGER_AZIMUTH, DRUM));
/** 드럼 축에서 r, 기둥에서 d만큼 떨어진 점(손가락이 다 들어간 자세). */
const onFinger = (r: number, d: number): Pt => {
  const near = polar(r, FINGER_AZIMUTH, DRUM);
  const [a, b] = ([1, -1] as const).map((side) => circleMeet(DRUM, r, SILENCE_POST, d, side));
  return distance(a, near) < distance(b, near) ? a : b;
};
/** 손가락의 윤곽(다 들어간 자세, 반시계). */
export const FINGER_LOOP: Loop = [
  ...FINGER.map(([r]) => onFinger(r, FACE)), ...[...FINGER].reverse().map(([r, width]) => onFinger(r, FACE - width)),
].reverse();

/** 손가락이 드나드는 각(rad). 빠져 있으면 0이고, 끝까지 들어가면 이 각이다. */
export const SILENCE_TRAVEL = 0.066;
/** 손가락이 이만큼 들어가면 드럼이 홈의 벽에 걸려 서 있다(rad). */
const HELD = SILENCE_TRAVEL * 0.6;

/** 드럼의 각에서, 원판의 홈이 손가락 앞에 와 있는 네 자리(rad). 드럼이 안쪽 턱에서 쿼터를 기다리는 자리다. */
const NOTCH_ANGLES = QUARTERS.map((q) => -(TWO_PI * (drumSecondsBefore(q) + DRUM_WARNING)) / DRUM_SECONDS);

/** 홈의 왼쪽 벽이 막는 면에서 떨어진 거리(mm). 손가락과 나란히 벌어진다. */
const notchWidth = (r: number): number => {
  const [[r0, w0], [r1, w1]] = FINGER;
  return w0 + ((w1 - w0) * (r - r0)) / (r1 - r0) + NOTCH.play;
};

/** 드럼 각 0에서 본 원판의 윤곽(드럼 축이 원점, 반시계). 홈 넷이 테를 자른다. */
export function discOutline(): Pt[] {
  const seat = (r: number, d: number): Pt => {
    const p = onFinger(r, d);
    return [p[0] - DRUM[0], p[1] - DRUM[1]];
  };
  // 자세가 손가락 앞일 때 왼쪽 벽 위 → 바닥 → 막는 벽 위의 순서가 반시계다.
  const wall = [DISC_RADIUS, NOTCH_FLOOR] as const;
  const notch = [
    ...wall.map((r) => seat(r, FACE - notchWidth(r))), ...[...wall].reverse().map((r) => seat(r, FACE + NOTCH.face)),
  ];
  const notches = NOTCH_ANGLES.map((a) => notch.map((p) => turn(p, -a)))
    .map((loop) => ({ loop, from: (direction(CENTER, loop[0]) + TWO_PI) % TWO_PI }))
    .sort((a, b) => a.from - b.from);
  return notches.flatMap(({ loop }, i) => {
    const start = direction(CENTER, loop[3]);
    const next = notches[(i + 1) % notches.length].loop[0];
    const span = (((direction(CENTER, next) - start) % TWO_PI) + TWO_PI) % TWO_PI;
    const n = Math.max(1, Math.ceil(span / 0.12));
    return [...loop, ...Array.from({ length: n - 1 }, (_, k) => polar(DISC_RADIUS, start + (span * (k + 1)) / n))];
  });
}

/** 점 p가 드럼 각 drum에서 원판의 살 밖에 있는지. */
function clearsDisc(p: Pt, drum: number): boolean {
  if (distance(p, DRUM) >= DISC_RADIUS) return true;
  return NOTCH_ANGLES.some((a) => {
    const off = Math.atan2(Math.sin(drum - a), Math.cos(drum - a));
    if (Math.abs(off) > 0.2) return false;
    const q = turn(p, -off, DRUM);
    const r = distance(q, DRUM);
    const d = distance(q, SILENCE_POST);
    return r >= NOTCH_FLOOR && d <= FACE + NOTCH.face && d >= FACE - notchWidth(r);
  });
}

/** C 링의 단이 막는, 침묵 레버 왼쪽 꼬리의 핀(빠진 자세). */
const HOLD_LIFT = 0.33;
export const SILENCE_PIN: Pt = polar(RING.inner - HOLD_LIFT - RING_PIN - GAP, 269.8 * DEG);

// ────────────────────────────────────────────────────────────────────────────
// 4. 모드 레버 — 두 링의 안쪽 변을 함께 읽어 8시 모드 바늘의 피니언을 돌린다
// ────────────────────────────────────────────────────────────────────────────

export const MODE_GEAR = { module: 0.14, segment: 120, pinion: 12 } as const;
const MODE_PINION: Pt = [SON_POS.modePinion.x, SON_POS.modePinion.y];
/** 모드 레버의 축. 부채꼴 이가 피니언에 물리는 거리에 있다. */
export const MODE_POST: Pt = polar((MODE_GEAR.module * (MODE_GEAR.segment + MODE_GEAR.pinion)) / 2, 210 * DEG, MODE_PINION);
/** 바늘 한 자리(피니언 60°)마다 레버가 도는 각(rad). 0이 그랑, 한 칸이 쁘띠, 두 칸이 침묵이다. */
export const MODE_STEP = ((Math.PI / 3) * MODE_GEAR.pinion) / MODE_GEAR.segment;
export const MODE_ANGLES: Readonly<Record<SonnerieMode, number>> = { grande: 0, petite: MODE_STEP, silence: 2 * MODE_STEP };
/** 링을 짚는 코의 반지름과, 단이 없는 자리에 닿은 코의 가운데(mm). */
export const MODE_NOSE = 0.2;
export const MODE_NOSE_AT: Pt = polar(RING.inner - MODE_NOSE - GAP, 202.5 * DEG);

// ────────────────────────────────────────────────────────────────────────────
// 5. 링의 안쪽 변과 접촉
// ────────────────────────────────────────────────────────────────────────────

/** 반지름 radius인 핀 p를 post 둘레로 angle만큼 밀어 놓는 단의 높이(mm). */
const liftFor = (p: Pt, radius: number, post: Pt, angle: number): number => (
  RING.inner - (distance(CENTER, turn(p, angle, post)) + radius + GAP)
);
const azimuthOf = (p: Pt): number => direction(CENTER, p);
/** 손잡이가 knob에 있을 때 핀을 angle만큼 밀어 놓는 단. 핀은 밀려나며 옆으로도 움직이므로, 밀려난 자리에 단을 둔다. */
const riseAt = (knob: number, p: Pt, radius: number, post: Pt, angle: number): Rise => (
  { at: azimuthOf(turn(p, angle, post)) - knob, lift: liftFor(p, radius, post, angle) }
);

const RISES: Readonly<Record<SelectorRing, readonly Rise[]>> = {
  silence: [
    riseAt(KNOB_S, MODE_NOSE_AT, MODE_NOSE, MODE_POST, MODE_ANGLES.silence),
    { at: azimuthOf(SILENCE_PIN) - KNOB_C, lift: HOLD_LIFT },
    riseAt(KNOB_S, NIGHT_PIN, RING_PIN, SILENCE_POST, NIGHT_TRAVEL),
  ],
  strike: [riseAt(KNOB_P, MODE_NOSE_AT, MODE_NOSE, MODE_POST, MODE_ANGLES.petite)],
};
/** 점퍼의 코가 링을 짚는 방위(rad). */
const DETENT_AZIMUTH = 222.5 * DEG;
const DENTS: Readonly<Record<SelectorRing, readonly number[]>> = {
  silence: [KNOB_S, KNOB_N, KNOB_C].map((knob) => DETENT_AZIMUTH - knob), strike: [KNOB_G, KNOB_P].map((knob) => DETENT_AZIMUTH - knob),
};

/** 두 방위 사이의 호(mm, 링의 안쪽 변에서). */
const arcBetween = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * RING.inner;
/** 링에 붙은 방위 azimuth에서 안쪽 변의 반지름(mm). */
export function ringEdge(ring: SelectorRing, azimuth: number): number {
  let r: number = RING.inner;
  for (const { at, lift } of RISES[ring]) {
    r -= lift * Math.min(1, Math.max(0, 1 - (arcBetween(azimuth, at) - RISE.flat) / RISE.ramp));
  }
  for (const at of DENTS[ring]) r += DENT.depth * Math.max(0, 1 - arcBetween(azimuth, at) / DENT.half);
  return r;
}
/** 안쪽 변이 꺾이는 방위들(rad). 윤곽을 그릴 때 이 점을 빠뜨리지 않는다. */
export const ringCorners = (ring: SelectorRing): number[] => [
  ...RISES[ring].flatMap(({ at }) => [-RISE.flat - RISE.ramp, -RISE.flat, RISE.flat, RISE.flat + RISE.ramp].map((mm) => at + mm / RING.inner)),
  ...DENTS[ring].flatMap((at) => [-DENT.half, 0, DENT.half].map((mm) => at + mm / RING.inner)),
].map((a) => ((a % TWO_PI) + TWO_PI) % TWO_PI);

/** 링이 angle만큼 돌았을 때, 반지름 radius인 둥근 끝 p가 안쪽 변에서 틈만큼 떨어져 있는지. */
export function clearsRing(ring: SelectorRing, angle: number, p: Pt, radius: number): boolean {
  const out = azimuthOf(p);
  for (let k = -8; k <= 8; k += 1) {
    const q = polar(radius + GAP - 1e-6, out + (k * Math.PI) / 18, p);
    if (distance(CENTER, q) > ringEdge(ring, azimuthOf(q) - angle)) return false;
  }
  return true;
}

/** 야간 레버의 각(rad, 허용 0). 캠과 S 링의 단 가운데 더 미는 쪽을 따른다. */
export function nightLeverAngle(cam: CamProfile, camAngle: number, silenceRing: number): number {
  const pushed = settle(NIGHT_TRAVEL * 1.2, 0, (a) => clearsRing('silence', silenceRing, turn(NIGHT_PIN, a, SILENCE_POST), RING_PIN));
  return Math.max(followerAngle(cam, NIGHT_FOLLOWER, camAngle) - NIGHT_LEVER_ANGLES.active, pushed);
}

/**
 * 침묵 레버의 각(rad, 빠진 자세 0). 야간 레버의 결합 스프링이 미는 만큼 들어가다가, C 링의 단이나 원판의 테에 막히면 거기서
 * 기다린다. 원판의 테를 타던 손가락은 드럼이 다음 대기 자리에 오면 홈에 떨어진다.
 */
export function silenceLeverAngle(night: number, silenceRing: number, drum: number): number {
  const to = Math.min(night, SILENCE_TRAVEL);
  if (to <= 0) return 0;
  return settle(0, to, (a) => (
    clearsRing('silence', silenceRing, turn(SILENCE_PIN, a, SILENCE_POST), RING_PIN)
    && FINGER_LOOP.every((p) => clearsDisc(turn(p, a - SILENCE_TRAVEL, SILENCE_POST), drum))
  ));
}
/** 손가락이 홈에 들어가 드럼을 붙잡고 있는지. */
export const holdsDrum = (silence: number): boolean => silence > HELD;

/** 모드 레버의 각(rad, 그랑 0). 두 링의 단 가운데 높은 쪽을 따른다. */
export const modeLeverAngle = ({ silence, strike }: SelectorAngles): number => settle(2.3 * MODE_STEP, 0, (a) => {
  const nose = turn(MODE_NOSE_AT, a, MODE_POST);
  return clearsRing('silence', silence, nose, MODE_NOSE) && clearsRing('strike', strike, nose, MODE_NOSE);
});

// ────────────────────────────────────────────────────────────────────────────
// 6. 점퍼 — 손잡이를 제 단에 붙잡는다
// ────────────────────────────────────────────────────────────────────────────

/** 점퍼 날의 고정단과 길이, 코의 반지름(mm). */
export const DETENT = { root: polar(34.5, DETENT_AZIMUTH + 4.4 / 34.5), nose: 0.12 } as const;
/** 코가 골 바닥보다 조금 더 나간 자리. 날은 여기서 안으로 밀려난 만큼 휘어 있다. */
export const DETENT_NOSE: Pt = polar(RING.inner + 0.06, DETENT_AZIMUTH);
/** 점퍼 날이 고정단에서 도는 각(rad). 안쪽으로 밀리면 음수다. */
export const detentAngle = (ring: SelectorRing, angle: number): number => (
  settle(-0.12, 0, (a) => clearsRing(ring, angle, turn(DETENT_NOSE, a, DETENT.root), DETENT.nose))
);
