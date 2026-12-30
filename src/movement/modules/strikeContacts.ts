// 드럼 핀과 달팽이 캠이 해머 꼬리를 들었다 놓는 접촉 계산(형상과 그래프가 함께 쓰는 순수 함수)
import { direction, distance, polar, turn, type Loop, type Pt } from './planarContact';
import {
  DRUM_PINS, DRUM_SECONDS, HAMMER_POS, PALLET_ARMS, STEP_STRIKES, STRIKE_POS, strikeTimes,
  type StrikeDrive, type StrikeSection,
} from './strikePlan';
import type { ChimeGong, GongIndex } from '../../core/striking';

const TWO_PI = Math.PI * 2;

/** 해머가 들리는 각(rad). 놓이면 스프링이 이만큼을 되돌리며 공을 친다. */
export const HAMMER_LIFT = 0.2;
/** 놓인 해머가 와이어에 닿기까지와, 튀어나와 멈춤 핀에 다시 기대기까지의 시간(초). */
export const HAMMER_FALL = 0.003;
export const HAMMER_BOUNCE = 0.05;

// ────────────────────────────────────────────────────────────────────────────
// 1. 핀 드럼
// ────────────────────────────────────────────────────────────────────────────

/**
 * 핀 드럼(mm): 통의 반지름, 핀 끝이 그리는 원, 핀의 반두께(도는 방향)와 반높이, 통의 아래·위 z. 핀이 두꺼우면 해머를 든 채 지나는
 * 시간이 길어져, 잇따른 음의 핀이 해머가 떨어지기 전에 꼬리에 닿는다.
 */
export const PIN_DRUM = { bodyRadius: 3.7, pinRadius: 4.3, pinHalf: 0.06, pinHeight: 0.16, bottomZ: -8.7, topZ: -2.6 } as const;
/** 멜로디 해머 1~4의 꼬리가 지나는 핀 트랙의 z(mm). */
export const DRUM_TRACK_Z: Readonly<Record<1 | 2 | 3 | 4, number>> = { 1: -3.4, 2: -4.9, 3: -6.4, 4: -7.9 };
/** 핀이 박혀 시계 방향으로 도는 통: 축의 자리, 핀 끝이 그리는 원, 핀의 반두께(mm). */
export interface PinBarrel { center: Pt; pinRadius: number; pinHalf: number }
const STRIKE_DRUM: PinBarrel = { center: STRIKE_POS.drum, pinRadius: PIN_DRUM.pinRadius, pinHalf: PIN_DRUM.pinHalf };
/** 꼬리의 반폭과, 핀과 꼬리 사이에 두는 틈, 꼬리 끝이 핀 원 안으로 들어가는 깊이(mm). */
export const TAIL_HALF = 0.2;
const TAIL_CLEARANCE = 0.02;
const TAIL_OVERLAP = 0.4;

/**
 * 핀이 꼬리를 미는 접촉. 핀의 옆면이 꼬리 끝 모서리를, 이어서 핀 끝의 앞 모서리가 꼬리 옆 변을 밀고, 꼬리 끝이 핀 끝 원에 올라앉은
 * 채 핀 폭만큼 지나가면 떨어진다.
 * 각은 드럼 축에서 해머 축 방향을 0으로, 드럼이 도는 방향을 +로 잰다.
 */
export interface PinContact {
  distance: number;
  arm: number;
  radius: number;
  /** 통의 축에서 해머 축을 보는 방위(rad). */
  azimuth: number;
  /** 핀의 옆면이 꼬리 끝 모서리를 밀 때 핀의 가운데에서 그 모서리까지의 거리(mm). */
  flank: number;
  /** 핀 끝 반폭이 드럼 축에서 차지하는 각, 꼬리 끝이 핀 끝 원에 올라앉는 각, 꼬리를 놓는 순간의 핀 각, 쉬는 꼬리가 기운 각(rad). */
  pinAngle: number;
  tipAngle: number;
  releaseAngle: number;
  restTilt: number;
  /** 놓는 순간 해머가 들린 각(rad). */
  lift: number;
}

/** longest는 꼬리의 길이를 정한 가장 긴 핀의 반지름이고, 그 핀이 꼬리를 full(rad)만큼 든다. 그보다 짧은 핀은 꼬리를 덜 들고 먼저 놓는다. */
export function pinContact({ center, pinRadius, pinHalf }: PinBarrel, hammer: Pt, longest = pinRadius, full = HAMMER_LIFT): PinContact {
  const d = distance(center, hammer);
  const arm = d - longest + TAIL_OVERLAP;
  const radius = pinRadius + TAIL_CLEARANCE;
  const edge = Math.hypot(arm, TAIL_HALF);
  const tiltAt = (r: number): number => Math.atan2(TAIL_HALF, arm) + Math.acos((d ** 2 + edge ** 2 - r ** 2) / (2 * d * edge));
  const tilt = tiltAt(radius);
  const restTilt = tiltAt(longest + TAIL_CLEARANCE) - full;
  const tipAngle = Math.atan2(
    arm * Math.sin(tilt) - TAIL_HALF * Math.cos(tilt), d - arm * Math.cos(tilt) - TAIL_HALF * Math.sin(tilt),
  );
  const flank = pinHalf + TAIL_CLEARANCE;
  const pinAngle = Math.asin(flank / radius);
  return {
    distance: d, arm, radius, azimuth: direction(center, hammer), flank, pinAngle, tipAngle, releaseAngle: tipAngle + pinAngle, restTilt,
    lift: tilt - restTilt,
  };
}
export const PIN_CONTACTS: Readonly<Record<1 | 2 | 3 | 4, PinContact>> = {
  1: pinContact(STRIKE_DRUM, HAMMER_POS[1]), 2: pinContact(STRIKE_DRUM, HAMMER_POS[2]),
  3: pinContact(STRIKE_DRUM, HAMMER_POS[3]), 4: pinContact(STRIKE_DRUM, HAMMER_POS[4]),
};

/** 핀이 방위 pin(rad)에 있을 때, 꼬리 끝 모서리가 그 옆면에 닿는 꼬리의 기울기(rad). 아직 못 미치면 음의 무한대다. */
function tiltByFlank(c: PinContact, pin: number): number {
  const sine = (c.flank + c.distance * Math.sin(pin)) / Math.hypot(c.arm, TAIL_HALF);
  if (Math.cos(pin) < 0 || sine < -1) return Number.NEGATIVE_INFINITY;
  return Math.asin(Math.min(1, sine)) - pin + Math.atan2(TAIL_HALF, c.arm);
}

/** 핀이 놓는 자리까지 toRelease(rad, 음수면 아직 못 미침)만큼 왔을 때 해머가 들린 각(rad). */
export function liftByPin(c: PinContact, toRelease: number): number {
  const u = Math.atan2(Math.sin(toRelease), Math.cos(toRelease));
  if (u > 1e-6) return 0;
  const corner = c.releaseAngle + u + c.pinAngle;
  if (corner >= c.tipAngle) return c.lift;
  const x = c.distance - c.radius * Math.cos(corner);
  const y = c.radius * Math.sin(corner);
  const reach = Math.hypot(x, y);
  // 핀의 모서리가 아직 꼬리 끝 바깥이면 핀의 옆면이 꼬리 끝 모서리에 닿는다.
  const tilt = reach ** 2 - TAIL_HALF ** 2 <= c.arm ** 2
    ? Math.atan2(y, x) + Math.asin(TAIL_HALF / reach) : tiltByFlank(c, c.releaseAngle + u);
  return Math.min(c.lift, Math.max(0, tilt - c.restTilt));
}

/** 드럼이 1쿼터 앞에서부터 seconds초 돈 자리에서 멜로디 해머가 들린 각(rad). */
export function drumLift(gong: 1 | 2 | 3 | 4, seconds: number): number {
  let lift = 0;
  for (const pin of DRUM_PINS) {
    if (pin.gong === gong) lift = Math.max(lift, liftByPin(PIN_CONTACTS[gong], ((seconds - pin.seconds) / DRUM_SECONDS) * TWO_PI));
  }
  return lift;
}

/** 통이 turns바퀴 돌았을 때 꼬리를 놓는 핀이 박힌 방위(통의 각 0에서 본 월드 각, rad). */
export const pinAzimuth = (c: PinContact, turns: number): number => c.azimuth - c.releaseAngle + turns * TWO_PI;
/** 쉬는 꼬리가 해머 축에서 뻗는 방향(rad). */
export const tailAngle = (c: PinContact): number => c.azimuth + Math.PI + c.restTilt;

/** 핀이 드럼에 박힌 방위(드럼이 1쿼터 앞에 서 있을 때의 월드 각, rad). 드럼은 앞에서 볼 때 시계 방향으로 돈다. */
export const drumPinAngle = (gong: 1 | 2 | 3 | 4, seconds: number): number => pinAzimuth(PIN_CONTACTS[gong], seconds / DRUM_SECONDS);

// ────────────────────────────────────────────────────────────────────────────
// 2. 달팽이 캠 — 걸음마다 천천히 들어 올렸다가 끝에서 떨어뜨린다
// ────────────────────────────────────────────────────────────────────────────

/** 시·쿼터·분 축에 박힌 해머 캠 하나. */
export interface HammerCam {
  id: string;
  section: StrikeSection;
  gong: ChimeGong;
  /** 캠 축과 해머 축, 앞에서 볼 때 캠이 도는 쪽(반시계 +). */
  center: Pt;
  hammer: Pt;
  turn: 1 | -1;
  /** 한 걸음 가운데 꼬리를 들기 시작하는 자리와 놓는 자리(0~1). */
  from: number;
  at: number;
  /** 쉬는 꼬리 끝이 캠 축에서 떨어진 거리와 캠의 층(mm). */
  rest: number;
  z: number;
  /** 꼬리의 팔이 지나는 층(mm). 캠의 층에는 부리만 내려온다. */
  armZ: number;
}

/** 캠의 층(mm, 두께 가운데). 해머 브릿지 윗면(5.65)과 차동의 맨 아래 층(7.18) 사이 세 장이다. */
export const CAM_Z = [5.94, 6.36, 6.78] as const;
export const CAM_THICKNESS = 0.26;
const strikeAt = (section: StrikeSection, gong: ChimeGong): number => STEP_STRIKES[section].find((s) => s.gong === gong)!.at;
const cam = (
  id: string, section: StrikeSection, gong: ChimeGong, sense: 1 | -1, from: number, rest: number, z: number, armZ = z,
): HammerCam => ({
  id, section, gong, center: STRIKE_POS[section], hammer: HAMMER_POS[gong], turn: sense, from, at: strikeAt(section, gong), rest, z, armZ,
});
export const HAMMER_CAMS: readonly HammerCam[] = [
  // 시 축은 케이스 벽에 가까워, 해머 0의 팔은 캠을 돌아가지 않고 바로 위 층을 곧게 지난다.
  cam('hour', 'hour', 0, 1, 0.1, 1.42, CAM_Z[0], CAM_Z[1]),
  cam('quarterDing', 'quarter', 3, 1, 0.07, 1.69, CAM_Z[0]),
  cam('quarterDong', 'quarter', 1, 1, 0.42, 1.6, CAM_Z[1]),
  cam('minute', 'minute', 1, -1, 0.1, 1.1, CAM_Z[2]),
];

/** 걸음의 s(0~1) 자리에서 캠이 해머를 든 각(rad). 스프링이 세지는 만큼 끝으로 갈수록 천천히 들어 축에 걸리는 힘을 고르게 한다. */
export function camLift(c: HammerCam, s: number): number {
  if (s < c.from || s > c.at) return 0;
  const u = (s - c.from) / (c.at - c.from);
  return HAMMER_LIFT * u * (1.25 - 0.25 * u);
}

/** 캠 축에서 본 해머 축 반대 방향(d)과 그 왼쪽(n). 꼬리 끝은 n 쪽에서 캠에 얹혀 지렛대가 축간거리 전부가 된다. */
export const camFrame = (c: HammerCam): number => direction(c.hammer, c.center);
/** 해머가 lift만큼 들렸을 때의 꼬리 끝(월드). */
const beakTip = (c: HammerCam, lift: number): Pt => turn(polar(c.rest, camFrame(c) + Math.PI / 2, c.center), lift, c.hammer);

/** 해머가 쉬는 자리를 지나 와이어까지 더 도는 각(rad)의 윗값. 그동안 꼬리 끝도 쉬는 자리보다 캠 쪽으로 내려온다. */
const STRIKE_DIP = 0.03;
/** 캠의 낮은 자리와 벼랑이 떨어지는 꼬리 끝에서 비켜 있는 틈(mm). */
const CAM_DWELL = 0.04;
const CAM_CLIFF = 0.12;

/** 캠의 윤곽(반시계, 걸음 0에 선 자세의 월드 방위). 꼬리 끝이 camLift를 따라가도록 깎는다. */
export function camOutline(c: HammerCam): Pt[] {
  const arms = PALLET_ARMS[c.section];
  const pitch = TWO_PI / arms;
  const at = (s: number): { r: number; a: number } => {
    const p = beakTip(c, camLift(c, s));
    return { r: distance(c.center, p), a: direction(c.center, p) - c.turn * pitch * s };
  };
  const low = c.rest - STRIKE_DIP * distance(c.hammer, c.center) - CAM_DWELL;
  const steps = 28;
  const lobe: { r: number; a: number }[] = [];
  for (let i = 0; i <= steps; i += 1) lobe.push(at(c.from + ((c.at - c.from) * i) / steps));
  // 놓인 꼬리는 해머 축을 도는 호를 따라 떨어진다. 벼랑은 그 길보다 앞서 비켜 있다.
  const edge = lobe[steps].a;
  const landing = direction(c.center, beakTip(c, -STRIKE_DIP)) - c.turn * pitch * c.at;
  const cliff = (c.turn * (landing - edge) > 0 ? landing : edge) + (c.turn * CAM_CLIFF) / low;
  const nextStart = lobe[0].a - c.turn * pitch;
  const out: Pt[] = [];
  for (let k = 0; k < arms; k += 1) {
    const base = -c.turn * pitch * k;
    for (const p of lobe) out.push(polar(p.r, p.a + base));
    const dwell = 6;
    for (let i = 0; i <= dwell; i += 1) out.push(polar(low, cliff + ((nextStart + c.turn * 0.05 - cliff) * i) / dwell + base));
  }
  return c.turn > 0 ? out.reverse() : out;
}

/** 꼬리의 윤곽 조각에 쓰는 치수(mm): 팔의 폭, 캠의 가장 높은 자리와 팔 사이의 틈(해머가 와이어까지 내려오는 만큼 준다). */
export const CAM_TAIL_WIDTH = 0.45;
const CAM_TAIL_GAP = 0.2;
/** 부리가 높이만큼 넓어지는 비와, 시계 방향으로 도는 캠에서 부리를 뒤로 젖히는 비. */
const BEAK_SPREAD = 0.45;
const BEAK_LEAN = 0.36;
/** 다른 층의 팔에서 내려온 부리의 높이와 폭(mm). */
const CAM_BEAK = { height: 0.65, width: 0.42 } as const;

/**
 * 캠 꼬리(해머 축이 원점, 캠 쪽이 +X, 드는 쪽이 +Y인 좌표). 팔이 캠의 가장 높은 자리 위로 돌아가 부리 하나를 내린다. 부리의 곧은
 * 면은 캠이 밀고 나가는 쪽을 보아, 벼랑이 지나는 순간 모서리 하나로 놓인다. 캠이 시계 방향으로 돌면 떨어지는 끝이 방금 지나간
 * 봉우리 쪽으로 다가가므로 부리를 그만큼 젖힌다. 팔이 다른 층을 지나면 곧게 가서 짧은 부리를 내린다.
 */
export function camTail(c: HammerCam): { spine: Pt[]; beak: Loop } {
  const d = distance(c.hammer, c.center);
  if (c.armZ !== c.z) {
    const top = c.rest + CAM_BEAK.height;
    return { spine: [[0, 0], [d + CAM_BEAK.width / 2, c.rest + CAM_BEAK.height / 2]], beak: [[d, c.rest], [d + CAM_BEAK.width, top], [d, top]] };
  }
  const high = distance(c.center, beakTip(c, HAMMER_LIFT));
  const radius = high + CAM_TAIL_GAP + CAM_TAIL_WIDTH / 2;
  const from = Math.PI / 2 + Math.asin(radius / d);
  const height = radius - c.rest;
  const spread = height * BEAK_SPREAD;
  const lean = c.turn < 0 ? height * BEAK_LEAN : 0;
  const to = Math.PI / 2 + (c.turn < 0 ? lean + spread / 2 : -spread / 2) / radius;
  const steps = 6;
  const spine: Pt[] = [[0, 0]];
  for (let i = 0; i <= steps; i += 1) spine.push(polar(radius, from + ((to - from) * i) / steps, [d, 0]));
  const top = c.rest + height;
  // 젖힌 부리의 뒤 모서리는 굽은 팔의 속에 묻는다. 팔의 가장자리에 걸치면 아주 짧은 변이 생긴다.
  const beak: Loop = c.turn > 0
    ? [[d, c.rest], [d + spread, top], [d, top]]
    : [[d, c.rest], [d - lean, top], [d - lean - spread, top - 0.08]];
  return { spine, beak };
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 해머
// ────────────────────────────────────────────────────────────────────────────

const fraction = (v: number): number => v - Math.floor(v);

/** lift(rad)에서 놓인 지 t초가 된 해머의 각(rad). 와이어까지 떨어졌다가 튀어나와 다시 기댄 뒤에는 null이다. */
export function strikeSwing(t: number, touch: number, lift: number = HAMMER_LIFT): number | null {
  if (t < 0 || t > HAMMER_FALL + HAMMER_BOUNCE) return null;
  if (t < HAMMER_FALL) return lift + (-touch - lift) * (t / HAMMER_FALL) ** 2;
  return -touch * (1 - (t - HAMMER_FALL) / HAMMER_BOUNCE);
}

/** 타격 트레인이 해머를 든 각(rad, 드는 쪽 +). 와이어에 닿는 순간은 −touch다. */
export function hammerSwing(gong: GongIndex, touch: number, drive: StrikeDrive): number {
  let lift = gong === 0 || gong === 5 ? 0 : drumLift(gong, drive.turned.drum);
  for (const c of HAMMER_CAMS) if (c.gong === gong) lift = Math.max(lift, camLift(c, fraction(drive.turned[c.section])));
  if (lift > 0) return lift;
  for (const s of strikeTimes(drive.fallen, drive.quarter, drive.headStart)) {
    if (s.gong !== gong) continue;
    const swing = strikeSwing(drive.struck - s.seconds, touch);
    if (swing !== null) return swing;
  }
  return 0;
}
