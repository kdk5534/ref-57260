// 웨스트민스터 핀 드럼·해머 리프팅 레버·원심 거버너·소네리 랙·모드 셀렉터·야간 침묵 캠을 조립하는 그랑/쁘띠 소네리 모듈(그룹 G).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  createFlatPartGeometry, arcLineTo, armGeometry, bladeGeometry, camGeometry, weightArmGeometry, BLADE_WIDTH, PIVOT_HOLE_RADIUS,
} from '../../geometry/flatPart';
import {
  MechanismGraph, GearNode, StateLeverNode, CamFollowerNode, LeverSpringNode, followerAngle, followerEnvelopeProfile, meshedAngle,
  steppedCamProfile, requireInput, smoothStep, type CamProfile, type EvalContext, type FollowerGeometry, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import {
  RepeaterRackNode, RepeaterPalletNode, REP_IDS, REP_POS, REP_SLICE, REP_THICKNESS, REP_ARBOR_BORE,
  RACK_SECTOR_RADIUS, RACK_TEETH, RACK_TOOTH, palletTurns,
  type RepeaterDrive, type RepeaterSchedule, type RepeaterHandle,
} from './repeater';
import {
  westminsterQuarter,
  type GongIndex, type SonnerieMode, type StrikeEvent, type StrikeSequence,
} from '../../core/striking';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import {
  arborBore, overhungArbors, springPins, studAxles, studScrews, BRIDGE_FACES, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec,
} from './hardware';
import { jewelSeatZ } from '../hardware';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function polar(from: THREE.Vector2, distance: number, deg: number): THREE.Vector2 {
  const a = deg * DEG;
  return new THREE.Vector2(from.x + distance * Math.cos(a), from.y + distance * Math.sin(a));
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 웨스트민스터 핀 드럼 인코딩 — 멜로디 데이터의 단일 출처는 core/striking.ts
// ────────────────────────────────────────────────────────────────────────────

/** 쿼터 번호. */
export type QuarterIndex = 1 | 2 | 3 | 4;
export const QUARTERS: readonly QuarterIndex[] = [1, 2, 3, 4];

/** 한 쿼터 멜로디가 끝나고 드럼이 다음 쿼터 구역에 멈춰 서기까지의 여백(ms). */
export const DRUM_GAP_MS = 900;

/** 멜로디를 담당하는 공 4개(0번 최저음은 시각 타종 전용이라 드럼 핀이 없다). */
export const MELODY_GONGS: readonly [1, 2, 3, 4] = [1, 2, 3, 4];

/** 드럼에 박힌 핀 하나. */
export interface DrumPin {
  quarter: QuarterIndex;
  /** 그 쿼터 멜로디 안에서 몇 번째 음인지(0부터). */
  note: number;
  gong: 1 | 2 | 3 | 4;
  /** 그 음이 울리는 시각(쿼터 멜로디 시작 기준 ms). */
  atMs: number;
  /** 드럼 로컬 각도(rad, [0,2π)). 드럼 회전각을 더하면 월드 방향이 된다. */
  angle: number;
}

/** 각 쿼터가 드럼에서 차지하는 구역 길이(ms). 멜로디 길이 + 여백이다. */
function quarterSpanMs(quarter: QuarterIndex): number {
  const events = westminsterQuarter(quarter);
  const last = events.length === 0 ? 0 : events[events.length - 1].atMs;
  return last + DRUM_GAP_MS;
}

/** 4쿼터 전체를 한 바퀴에 담는다 — 실물 차임 배럴과 같은 "한 시간 = 드럼 1회전" 배치다. */
export const DRUM_TOTAL_MS: number =
  QUARTERS.reduce((sum, q) => sum + quarterSpanMs(q), 0);

/** 드럼 각속도(rad/ms). 타격 중에는 거버너가 일정 속도로 붙잡으므로 상수다. */
export const DRUM_OMEGA = TWO_PI / DRUM_TOTAL_MS;

/** 각 쿼터 구역이 시작하는 드럼 회전각(rad). */
export const DRUM_QUARTER_START: Readonly<Record<QuarterIndex, number>> = (() => {
  const out = { 1: 0, 2: 0, 3: 0, 4: 0 } as Record<QuarterIndex, number>;
  let acc = 0;
  for (const q of QUARTERS) {
    out[q] = acc * DRUM_OMEGA;
    acc += quarterSpanMs(q);
  }
  return out;
})();

/** 드럼 중심에서 각 공의 리프팅 레버 꼬리가 닿는 방향(rad). 핀이 이 방향에 올 때 릴리즈된다. */
export const LIFT_CONTACT_DEG: Readonly<Record<1 | 2 | 3 | 4, number>> = {
  1: 20, 2: 60, 3: 100, 4: 140,
};

function normalizeAngle(a: number): number {
  return ((a % TWO_PI) + TWO_PI) % TWO_PI;
}

/**
 * 웨스트민스터 멜로디를 드럼 핀 배열로 굽는다(빌드 타임 데이터 → 기계 구동).
 * 핀 각도는 "그 음이 울리는 순간 드럼 회전각을 더하면 담당 레버의 접촉 방향이 된다"로 정의한다.
 * 따라서 드럼 각도만 보면 다음에 릴리즈될 핀이 실제로 다가오는 음과 1:1로 일치한다.
 */
export const WESTMINSTER_PINS: readonly DrumPin[] = (() => {
  const pins: DrumPin[] = [];
  for (const q of QUARTERS) {
    const events = westminsterQuarter(q);
    events.forEach((e, note) => {
      const gong = e.gong as 1 | 2 | 3 | 4;
      const drumAt = DRUM_QUARTER_START[q] + DRUM_OMEGA * e.atMs;
      pins.push({
        quarter: q,
        note,
        gong,
        atMs: e.atMs,
        angle: normalizeAngle(LIFT_CONTACT_DEG[gong] * DEG - drumAt),
      });
    });
  }
  return pins;
})();

/** 한 쿼터의 핀을 연주 순서대로 돌려준다. */
export function quarterPins(quarter: QuarterIndex): DrumPin[] {
  return WESTMINSTER_PINS.filter((p) => p.quarter === quarter);
}

/** 멜로디 음 수에서 쿼터 번호를 되읽는다(1=4음, 2=8음, 3=12음, 4=16음). */
export function quarterOfMelody(noteCount: number): QuarterIndex {
  const q = noteCount / 4;
  if (q !== 1 && q !== 2 && q !== 3 && q !== 4) {
    throw new Error(`sonnerie: 웨스트민스터 멜로디 음 수가 아니다 (${noteCount})`);
  }
  return q;
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 소네리 시퀀스 → 운행표 (타이밍의 단일 출처는 core/striking.ts)
// ────────────────────────────────────────────────────────────────────────────

/** 마지막 타격 뒤 랙·레버가 완전히 쉬기까지의 여운(초). */
const TAIL_SECONDS = 0.5;
/** 릴리즈(해머 낙하) 직후 레버가 제자리로 떨어지는 시간(초). */
export const RELEASE_SECONDS = 0.12;

/** 트리거 시각 기준으로 굳어지는 소네리 1회분 운행표. */
export interface SonnerieSchedule {
  mode: 'grande' | 'petite';
  quarter: QuarterIndex;
  /** 멜로디 음(공 1~4). 드럼 핀이 담당한다. */
  melodyEvents: readonly StrikeEvent[];
  /** 시각 타종(공 0). 소네리 랙과 개더링 팔레트가 담당한다. */
  hourEvents: readonly StrikeEvent[];
  /** 시각 타종 수 = 랙 낙하 스텝 수. 쁘띠 소네리의 1~3쿼터에서는 0이다. */
  hourCount: number;
  /** 멜로디가 끝나는 시각(초). 드럼은 이 시각 이후 다음 구역에 멈춰 선다. */
  melodyEndSeconds: number;
  /** 시퀀스 총 길이(초). */
  durationSeconds: number;
  /** 시 랙 재사용을 위해 P8a RepeaterSchedule 형태로 만든 회수 스케줄. */
  rack: RepeaterSchedule;
}

/** 공 g의 타격 시각(초) 목록. */
export function strikeTimes(s: SonnerieSchedule, gong: GongIndex): number[] {
  const src = gong === 0 ? s.hourEvents : s.melodyEvents;
  return src.filter((e) => e.gong === gong).map((e) => e.atMs / 1000);
}

/**
 * StrikingEngine.update()가 준 시퀀스를 그대로 잘라 운행표를 만든다.
 * 멜로디 시퀀스는 kind가 'grande'|'petite', 시각 타종은 'hour'이고 이미 오프셋이 실려 있다.
 */
export function sonnerieScheduleFrom(sequences: readonly StrikeSequence[]): SonnerieSchedule | null {
  const melody = sequences.find((s) => s.kind === 'grande' || s.kind === 'petite');
  if (!melody || melody.events.length === 0) return null;
  const hour = sequences.find((s) => s.kind === 'hour');
  const hourEvents = hour ? hour.events : [];
  const quarter = quarterOfMelody(melody.events.length);

  const melodyEnd = melody.events[melody.events.length - 1].atMs / 1000;
  const hourGathers = hourEvents.map((e) => e.atMs / 1000);
  const last = hourGathers.length > 0 ? hourGathers[hourGathers.length - 1] : melodyEnd;

  const rack: RepeaterSchedule = {
    reading: { hour: hourEvents.length, quarter: 0, minute: 0 },
    hourSteps: hourEvents.length,
    quarterSteps: 0,
    minuteSteps: 0,
    hourGathers,
    quarterGathers: [],
    minuteGathers: [],
    durationSeconds: last + TAIL_SECONDS,
  };

  return {
    mode: melody.kind as 'grande' | 'petite',
    quarter,
    melodyEvents: melody.events,
    hourEvents,
    hourCount: hourEvents.length,
    melodyEndSeconds: melodyEnd,
    // 멜로디만 있는 쿼터에서도 드럼이 다음 구역까지 다 돌고 나서 끝난다.
    durationSeconds: Math.max(last + TAIL_SECONDS, melodyEnd + DRUM_GAP_MS / 1000),
    rack,
  };
}

/** 정지 상태용 빈 운행표. 4쿼터 멜로디를 마친 드럼이 1쿼터 첫 핀 앞에 멈춰 서 있다. */
const IDLE_SCHEDULE: SonnerieSchedule = (() => {
  const melody = westminsterQuarter(4);
  return {
    mode: 'grande',
    quarter: 4,
    melodyEvents: [],
    hourEvents: [],
    hourCount: 0,
    melodyEndSeconds: melody[melody.length - 1].atMs / 1000,
    durationSeconds: 0,
    rack: {
      reading: { hour: 0, quarter: 0, minute: 0 },
      hourSteps: 0, quarterSteps: 0, minuteSteps: 0,
      hourGathers: [], quarterGathers: [], minuteGathers: [],
      durationSeconds: 0,
    },
  };
})();

// ────────────────────────────────────────────────────────────────────────────
// 3. 구동 상태 — 트리거 시각 기준 순수 함수
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드가 읽는 소네리 구동 상태. */
export interface SonnerieDrive {
  active: boolean;
  /** 트리거 이후 경과 시간(초). */
  elapsed: number;
  schedule: SonnerieSchedule;
}

export function initialSonnerieDrive(): SonnerieDrive {
  return { active: false, elapsed: 0, schedule: IDLE_SCHEDULE };
}

/**
 * 소네리 기구 구동기. 자동 타격 발동 시각과 그때 striking.ts가 만든 시퀀스만 들고 있고
 * 나머지는 전부 경과 시간의 순수 함수다(P8a 리피터 구동기와 같은 방식).
 */
export class SonnerieMechanismDriver {
  private triggeredAt = Number.NEGATIVE_INFINITY;
  private schedule = IDLE_SCHEDULE;

  /** 자동 타격을 발동한다. 시퀀스가 비어 있으면(침묵·야간 무음) false다. */
  trigger(sequences: readonly StrikeSequence[], elapsedSeconds: number): boolean {
    const schedule = sonnerieScheduleFrom(sequences);
    if (!schedule) return false;
    this.schedule = schedule;
    this.triggeredAt = elapsedSeconds;
    return true;
  }

  /** 현재 렌더 경과초에서의 구동 상태. */
  sample(elapsedSeconds: number): SonnerieDrive {
    const t = elapsedSeconds - this.triggeredAt;
    const active = Number.isFinite(this.triggeredAt) && t >= 0 && t <= this.schedule.durationSeconds;
    return { active, elapsed: t, schedule: this.schedule };
  }
}

/** 그래프 state에 실을 소네리 구동 상태와 모드. */
export function sonnerieGraphState(
  drive: SonnerieDrive, mode: SonnerieMode,
): Record<string, unknown> {
  return { sonnerie: drive, sonnerieMode: mode };
}

function driveOf(ctx: EvalContext): SonnerieDrive | null {
  const d = ctx.state.sonnerie as SonnerieDrive | undefined;
  return d ?? null;
}

function activeDriveOf(ctx: EvalContext): SonnerieDrive | null {
  const d = driveOf(ctx);
  return d && d.active ? d : null;
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 핀 드럼·리프팅 레버·거버너의 순수 함수
// ────────────────────────────────────────────────────────────────────────────

/**
 * 트리거 후 t초 시점의 드럼 회전각(rad).
 * 멜로디 구간에서만 돌고, 끝나면 다음 쿼터 구역 앞에 멈춰 선다(시각 타종 중에는 정지).
 */
export function pinDrumAngle(s: SonnerieSchedule, t: number): number {
  const start = DRUM_QUARTER_START[s.quarter];
  if (t <= 0) return start;
  const end = s.melodyEndSeconds + DRUM_GAP_MS / 1000;
  const capped = Math.min(t, end);
  return start + DRUM_OMEGA * capped * 1000;
}

/** 핀의 현재 월드 방향(rad). 담당 레버의 접촉 방향에 오면 릴리즈다. */
export function pinWorldAngle(pin: DrumPin, drumAngle: number): number {
  return normalizeAngle(pin.angle + drumAngle);
}

/**
 * 시각 t에 그 공의 레버가 다음으로 릴리즈할 핀. 없으면 null.
 * 드럼 각도만 보고 고르므로 "각도에서 읽은 다음 핀"과 "오디오 스케줄의 다음 음"이 같아야 한다.
 */
export function nextPinFor(s: SonnerieSchedule, gong: 1 | 2 | 3 | 4, t: number): DrumPin | null {
  const pins = quarterPins(s.quarter).filter((p) => p.gong === gong);
  for (const p of pins) {
    if (p.atMs / 1000 >= t) return p;
  }
  return null;
}

/** 리프팅 레버 위상. */
export type LiftPhase = 'idle' | 'lifting' | 'released';

/** 트리거 후 t초 시점에 공 g를 담당하는 레버의 위상. */
export function liftLeverPhase(s: SonnerieSchedule, gong: GongIndex, t: number): LiftPhase {
  const times = strikeTimes(s, gong);
  for (const at of times) {
    if (t >= at && t < at + RELEASE_SECONDS) return 'released';
    if (t < at && at - t <= LIFT_SECONDS) return 'lifting';
  }
  return 'idle';
}

/**
 * 핀이 레버 꼬리를 미는 접촉. 핀 끝의 앞 모서리가 꼬리 옆 변을 밀고, 꼬리 끝이 핀 끝 원에 올라앉은 채 핀 폭만큼
 * 지나가면 떨어진다. 각은 핀 쪽 축에서 레버 피벗 방향을 0으로, 핀이 도는 방향을 +로 잰다.
 */
export interface LiftContact {
  /** 핀 축에서 레버 피벗까지, 레버 꼬리 길이, 핀 끝 원 반지름(틈 포함, mm). */
  distance: number;
  arm: number;
  radius: number;
  /** 핀 끝 반폭이 핀 축에서 차지하는 각(rad). */
  pinAngle: number;
  /** 꼬리 끝이 핀 끝 원에 올라앉는 각, 꼬리를 놓는 순간의 핀 각, 쉬는 레버가 핀 축 방향에서 기운 각(rad). */
  tipAngle: number;
  releaseAngle: number;
  restTilt: number;
}

function liftContact(distance: number, arm: number, pinRadius: number, pinHalfWidth: number): LiftContact {
  const radius = pinRadius + LIFT_CLEARANCE;
  const edge = Math.hypot(arm, LIFT_TAIL_HALF);
  const tilt = Math.atan2(LIFT_TAIL_HALF, arm)
    + Math.acos((distance ** 2 + edge ** 2 - radius ** 2) / (2 * distance * edge));
  const tipAngle = Math.atan2(
    arm * Math.sin(tilt) - LIFT_TAIL_HALF * Math.cos(tilt), distance - arm * Math.cos(tilt) - LIFT_TAIL_HALF * Math.sin(tilt),
  );
  const pinAngle = Math.asin((pinHalfWidth + LIFT_CLEARANCE) / radius);
  return { distance, arm, radius, pinAngle, tipAngle, releaseAngle: tipAngle + pinAngle, restTilt: tilt - LIFT_TRAVEL };
}

/** 핀이 놓는 자리까지 toRelease(rad, 음수면 아직 못 미침)만큼 왔을 때의 레버 들림량 0~1. 놓는 자리에 서 있으면 들린 채다. */
export function liftByPin(c: LiftContact, toRelease: number): number {
  const u = Math.atan2(Math.sin(toRelease), Math.cos(toRelease));
  if (u > 1e-6) return 0;
  const corner = c.releaseAngle + u + c.pinAngle;
  if (corner >= c.tipAngle) return 1;
  const x = c.distance - c.radius * Math.cos(corner);
  const y = c.radius * Math.sin(corner);
  const tilt = Math.atan2(y, x) + Math.asin(LIFT_TAIL_HALF / Math.hypot(x, y));
  return clamp01((tilt - c.restTilt) / LIFT_TRAVEL);
}

/** 드럼 각도에서 공 g 레버의 들림량. 그 트랙의 핀 가운데 꼬리에 닿은 핀이 든다. */
export function drumLift(gong: 1 | 2 | 3 | 4, drumAngle: number): number {
  let lift = 0;
  for (const pin of WESTMINSTER_PINS) {
    if (pin.gong === gong) lift = Math.max(lift, liftByPin(DRUM_LIFT, pin.angle + drumAngle - LIFT_CONTACT_DEG[gong] * DEG));
  }
  return lift;
}

/** 시 타격 핀 각도(그래프 값, 시계 방향이 −)에서 시 리프팅 레버의 들림량. 쉬는 자리(0)가 놓기 직전이다. */
export function hourPinLift(pinAngle: number): number {
  return liftByPin(HOUR_LIFT, -pinAngle);
}

/**
 * 레버 들림량 0~1. 핀이 꼬리를 밀고 가는 동안 0→1로 커지고, 릴리즈 순간 0으로 떨어진 뒤 짧은 되튐만 남는다
 * (해머 낙하 타이밍과 같은 순간이다). 드럼은 다음 쿼터의 첫 핀이 레버를 든 채로 멈춰 서므로 첫 음은 트리거 순간 떨어진다.
 */
export function liftLeverLift(s: SonnerieSchedule, gong: GongIndex, t: number): number {
  let lift = gong === 0 ? hourPinLift(-TWO_PI * palletTurns(s.rack, 'hour', t)) : drumLift(gong, pinDrumAngle(s, t));
  for (const at of strikeTimes(s, gong)) {
    // 릴리즈 직후 되튐. 0에 가깝게 유지해 "낙하 직후"가 각도로도 구분된다.
    if (t >= at && t < at + RELEASE_SECONDS) lift = Math.max(lift, 0.08 * (1 - (t - at) / RELEASE_SECONDS));
  }
  return lift;
}

/** 거버너 회전이 붙고 잦아드는 데 걸리는 시간(초). */
export const GOVERNOR_SPINUP = 0.35;

// 플라이(거버너) 증속단 잇수. 아래 SON_TEETH가 그대로 다시 쓴다.
const SON_TEETH_FLY_DRIVE = 60;
const SON_TEETH_FLY_PINION = 6;
const SON_TEETH_FLY_WHEEL = 48;
const SON_TEETH_GOVERNOR_PINION = 6;

/** 플라이 2단 증속비. 드럼 플라이 구동 휠(60) → 피니언(6) → 플라이 휠(48) → 거버너 피니언(6). */
export const FLY_RATIO =
  (SON_TEETH_FLY_DRIVE / SON_TEETH_FLY_PINION) * (SON_TEETH_FLY_WHEEL / SON_TEETH_GOVERNOR_PINION);
/** 웨이트가 완전히 접혔을 때의 팔 각도(rad). 벌어지면 0이 된다. */
export const GOVERNOR_FOLD = 1.15;
/** 웨이트 피벗이 거버너 중심에서 떨어진 거리와 팔 길이(mm). */
export const GOVERNOR_PIVOT_R = 1.3;
export const GOVERNOR_ARM = 1.9;
/** 웨이트가 완전히 벌어졌을 때 쓸고 지나가는 반지름(mm). */
export const GOVERNOR_SWEEP_RADIUS = GOVERNOR_PIVOT_R + GOVERNOR_ARM;

/** 거버너 회전 정도 0~1. 드럼이 도는 동안 서서히 올라갔다가 멈추기 전에 내려온다(웨이트가 벌어지는 정도). */
export function governorLevel(d: SonnerieDrive): number {
  if (!d.active) return 0;
  const t = d.elapsed;
  const total = d.schedule.melodyEndSeconds + DRUM_GAP_MS / 1000;
  const up = smoothStep(clamp01(t / GOVERNOR_SPINUP));
  const down = smoothStep(clamp01((total - t) / GOVERNOR_SPINUP));
  return Math.min(up, down);
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 야간 침묵 캠 — 침묵 규칙의 단일 출처는 core/striking.ts와 같은 22:00~08:00
// ────────────────────────────────────────────────────────────────────────────

/** 야간 침묵 시작 시각(24시간제). core/striking.ts의 `hour >= 22`와 같은 값이다. */
export const NIGHT_SILENCE_START = 22;
/** 야간 침묵 해제 시각. core/striking.ts의 `hour < 8`과 같은 값이다. */
export const NIGHT_SILENCE_END = 8;

/** 그 시각이 야간 침묵 구간인지. striking.ts의 판정과 같은 식이다. */
export function nightSilenceAt(hourOfDay: number): boolean {
  const h = ((hourOfDay % 24) + 24) % 24;
  return h >= NIGHT_SILENCE_START || h < NIGHT_SILENCE_END;
}

// ────────────────────────────────────────────────────────────────────────────
// 6. 모드 셀렉터 — 패널 소네리 모드와 같은 3위치
// ────────────────────────────────────────────────────────────────────────────

/** 모드 셀렉터 레버의 3위치 각도(rad). */
export const SONNERIE_MODE_ANGLES: Readonly<Record<SonnerieMode, number>> = {
  grande: 0.38,
  petite: 0,
  silence: -0.38,
};
/** 모드 캠의 3위치 각도(rad). 캠의 축에서 이어진 기어 열이 이 각을 반으로 줄여 8시 모드 바늘을 돌린다. */
export const SONNERIE_MODE_CAM_ANGLES: Readonly<Record<SonnerieMode, number>> = {
  grande: TWO_PI / 3,
  petite: TWO_PI / 6,
  silence: 0,
};

// ────────────────────────────────────────────────────────────────────────────
// 7. 노드
// ────────────────────────────────────────────────────────────────────────────

/** 핀 드럼. 멜로디 구간에서만 일정 속도로 돌고 그 밖에서는 멈춰 선 자리를 유지한다. */
export class PinDrumNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;

  constructor(o: { id: string; object?: THREE.Object3D }) {
    this.id = o.id;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const d = driveOf(ctx);
    if (!d) return DRUM_QUARTER_START[1];
    return pinDrumAngle(d.schedule, d.active ? d.elapsed : Number.POSITIVE_INFINITY);
  }
}

/** 멜로디 해머 리프팅 레버. 드럼 핀이 꼬리를 들었다 놓는다. 멈춰 선 동안에도 핀이 받치고 있으면 들린 채다. */
export class LiftingLeverNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  readonly gong: GongIndex;
  private readonly travel: number;

  constructor(o: { id: string; gong: GongIndex; travel: number; object?: THREE.Object3D }) {
    this.id = o.id;
    this.gong = o.gong;
    this.travel = o.travel;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const d = driveOf(ctx);
    if (d) return this.travel * liftLeverLift(d.schedule, this.gong, d.active ? d.elapsed : Number.POSITIVE_INFINITY);
    return this.travel * liftLeverLift(IDLE_SCHEDULE, this.gong, Number.POSITIVE_INFINITY);
  }
}

/** 최저음 리프팅 레버. 시 타격 핀의 각도에서 들림량을 읽으므로 소네리와 리피터 어느 쪽 타종에서도 핀과 함께 움직인다. */
export class HourLiftNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  private readonly pinId: string;

  constructor(o: { id: string; pinId: string; object?: THREE.Object3D }) {
    this.id = o.id;
    this.pinId = o.pinId;
    this.inputs = [o.pinId];
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    return LIFT_TRAVEL * hourPinLift(requireInput(ctx, this.pinId, this.id));
  }
}

/** 원심 웨이트 팔. 회전이 붙을수록 벌어진다(접힘 각 → 0). */
export class GovernorWeightNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  private readonly sign: 1 | -1;

  constructor(o: { id: string; sign: 1 | -1; object?: THREE.Object3D }) {
    this.id = o.id;
    this.sign = o.sign;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const d = driveOf(ctx);
    const level = d ? governorLevel(d) : 0;
    return this.sign * GOVERNOR_FOLD * (1 - level);
  }
}

/** 소네리 구동 상태만 따르는 레버(쿼터 트립 레버·랙 훅). */
export class SonnerieLeverNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  private readonly travel: number;
  /** 레버가 젖혀져 있는 구간(초, 트리거 기준). 지나면 서서히 돌아온다. */
  private readonly holdSeconds: number;

  constructor(o: { id: string; travel: number; holdSeconds: number; object?: THREE.Object3D }) {
    this.id = o.id;
    this.travel = o.travel;
    this.holdSeconds = o.holdSeconds;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const d = activeDriveOf(ctx);
    if (!d) return 0;
    const t = d.elapsed;
    if (t < this.holdSeconds) return this.travel * smoothStep(clamp01(t / this.holdSeconds));
    const back = Math.max(d.schedule.durationSeconds - this.holdSeconds, 0.001);
    return this.travel * smoothStep(clamp01(1 - (t - this.holdSeconds) / back));
  }
}

/**
 * 리피터와 공유하는 시 랙/개더링 팔레트.
 * 실물에서도 시 랙은 하나이고 리피터와 소네리가 번갈아 떨어뜨린다 —
 * 어느 쪽이 작동 중이든 같은 P8a 노드 로직으로 각도를 낸다(리피터 우선).
 */
class SharedHourNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  private readonly inner: MechanismNode;
  /** 소네리 시퀀스를 P8a 노드가 읽는 형태로 갈아 끼울 때 재사용하는 버퍼. */
  private readonly proxyDrive: RepeaterDrive = {
    active: true, elapsed: 0, schedule: IDLE_SCHEDULE.rack, slide: 0, armed: true,
  };
  private readonly proxyState: Record<string, unknown> = { repeater: this.proxyDrive };
  private readonly proxyCtx: EvalContext = {
    driveMs: 0, out: new Map<string, number>(), state: this.proxyState,
  };

  constructor(id: string, inner: MechanismNode, object?: THREE.Object3D) {
    this.id = id;
    this.inner = inner;
    this.object = object;
  }

  evaluate(ctx: EvalContext): number {
    const rep = ctx.state.repeater as RepeaterDrive | undefined;
    if (rep && rep.active && rep.armed) return this.inner.evaluate(ctx);
    const son = activeDriveOf(ctx);
    if (son && son.schedule.hourCount > 0) {
      this.proxyDrive.elapsed = son.elapsed;
      this.proxyDrive.schedule = son.schedule.rack;
      return this.inner.evaluate(this.proxyCtx);
    }
    return 0;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 8. 배치 — 왼쪽 아래 빈 자리(타격 배럴 위, z 4.3 ~ 10.7) + 리피터 층의 시 타격 계열
// ────────────────────────────────────────────────────────────────────────────

/** 리피터 층에서 함께 도는 부품(시 타격 핀·시 리프팅 레버·쿼터 트립·랙 훅)은 그 층의 슬라이스를 쓴다. */
export const SON_SLICE = REP_SLICE;
export const SON_THICKNESS = REP_THICKNESS;
/**
 * 왼쪽 묶음의 z(mm, 부품 두께 중심). 타격 브릿지 윗면(−1.7) 위가 다이얼 밑까지 통째로 비어 있어, 배럴 쪽에서 다이얼 쪽으로
 * 대기어 → 중간 휠 → 드럼 → 플라이 → 거버너 순으로 쌓는다. 다른 단의 아버 끝 보석이 사이사이에 들어갈 틈을 둔다.
 */
export const SON_Z = {
  /** 대기어 + 중간 피니언. */
  barrel: 4.8,
  /** 중간 휠 + 드럼 피니언. */
  intermediate: 5.5,
  /** 드럼 플라이 구동 휠 + 플라이 피니언. */
  drumFly: 8.9,
  /** 플라이 휠 + 거버너 피니언. */
  fly: 9.2,
  governor: 9.5,
  /** 야간 캠과, 그 위에서 시 스네일 축의 피니언에 물리는 24시간 휠, 캠 밑을 지나며 롤러만 올려 대는 감지 레버. 앞 플레이트에 매달린다. */
  nightLever: 11.86,
  nightCam: 12.08,
  nightWheel: 12.3,
  /** 모드 레버와 모드 캠. */
  mode: 10.2,
} as const;
/** 왼쪽 묶음 회전 아버의 보석 반지름(mm). */
export const SON_JEWEL_RADIUS = 0.8;
/**
 * 아버마다 부품을 싣고 뜬 끝의 z(mm). 중간 휠 축은 소네리 브릿지에 서고, 드럼·플라이·모드 축은 소네리 앞 브릿지에 매달린다.
 * 대기어 아버는 타격 배럴 아버의 연장이라 배럴 보석의 샤통(윗면 −1.48) 바로 위에서 시작해 소네리 브릿지의 구멍을 지나온다.
 */
const SON_ARBOR_END_Z = {
  barrel: [-1.4, 5.1], intermediate: 5.85, drum: 5.2, fly: 8.6, mode: 9.9,
} as const;
const SON_ARBOR_BORE = arborBore({ r: SON_JEWEL_RADIUS });

/** 타격 트레인 기어 모듈(mm). */
export const SON_MODULE = 0.5;
/** 플라이(거버너) 증속단 모듈(mm). 잇수가 많아 작은 모듈을 쓰되, 플라이 아버가 드럼 핀 원(7.0) 밖에 서는 만큼은 키운다. */
export const FLY_MODULE = 0.24;

/** 잇수. */
export const SON_TEETH = {
  /** 타격 배럴 아버에 압입된 대기어. */
  barrelWheel: 28,
  intermediatePinion: 8,
  intermediateWheel: 24,
  drumPinion: 8,
  /** 드럼 아버 위쪽의 플라이 구동 휠(모듈 0.2). */
  drumFlyWheel: SON_TEETH_FLY_DRIVE,
  flyPinion: SON_TEETH_FLY_PINION,
  flyWheel: SON_TEETH_FLY_WHEEL,
  governorPinion: SON_TEETH_GOVERNOR_PINION,
  /** 시 스네일 축에 얹힌 피니언과 24시간 휠. 시 스타의 30° 걸음이 캠의 15° 걸음이 된다. */
  nightPinion: 12,
  nightWheel: 24,
} as const;

const P_BARREL = new THREE.Vector2(-24, -10);
/** 축간거리 9.0 = (28 + 8) × 0.5 / 2. */
const P_INTERMEDIATE = polar(P_BARREL, ((SON_TEETH.barrelWheel + SON_TEETH.intermediatePinion) * SON_MODULE) / 2, -10);
/** 축간거리 8.0 = (24 + 8) × 0.5 / 2. 타격 배럴 바로 위로 되돌아와 투르비용 브릿지의 왼쪽 발(x −15.6)을 비켜 선다. */
const P_DRUM = polar(P_INTERMEDIATE, ((SON_TEETH.intermediateWheel + SON_TEETH.drumPinion) * SON_MODULE) / 2, 190);
/** 잎이 6장뿐인 피니언은 잎 밑동이 상대 이끝에 닿으므로 축간거리를 이만큼(mm) 더 벌린다. */
const LEAF_PLAY = 0.03;
/** 축간거리 7.95 = (60 + 6) × 0.24 / 2 + 여유. 1번·2번 리프팅 레버(20°·60°) 사이로 아버가 선다. */
const P_FLY = polar(P_DRUM, ((SON_TEETH.drumFlyWheel + SON_TEETH.flyPinion) * FLY_MODULE) / 2 + LEAF_PLAY, 40);
/** 축간거리 6.51 = (48 + 6) × 0.24 / 2 + 여유. */
const P_GOVERNOR = polar(P_FLY, ((SON_TEETH.flyWheel + SON_TEETH.governorPinion) * FLY_MODULE) / 2 + LEAF_PLAY, -20);

/** 핀 드럼 제원(mm). */
export const PIN_DRUM = {
  bodyRadius: 6.4,
  /** 핀 끝이 그리는 원. 리프팅 레버 꼬리가 이 원 안쪽으로 살짝 들어온다. */
  pinRadius: 7.0,
  /** 핀 굵기(반지름). z로도 이만큼 부풀므로 트랙 z를 잡을 때 함께 본다. */
  pinThickness: 0.16,
  bottomZ: 5.8,
  topZ: 8.5,
} as const;

/** 리프팅 레버 피벗이 드럼 중심에서 떨어진 거리(mm). */
export const LIFT_PIVOT_DISTANCE = 10.5;
/** 리프팅 레버 꼬리 길이(mm). 끝이 핀 원 안쪽 0.5mm까지 들어온다. */
export const LIFT_ARM = LIFT_PIVOT_DISTANCE - PIN_DRUM.pinRadius + 0.5;
/** 리프팅 레버가 핀에 완전히 들렸을 때의 각도(rad). */
export const LIFT_TRAVEL = 0.26;
/** 레버 꼬리의 반폭과, 핀과 꼬리 사이에 두는 틈(mm). */
const LIFT_TAIL_HALF = 0.2;
const LIFT_CLEARANCE = 0.02;
export const DRUM_LIFT = liftContact(LIFT_PIVOT_DISTANCE, LIFT_ARM, PIN_DRUM.pinRadius, PIN_DRUM.pinThickness);
/** 리프팅 레버가 핀에 들려 올라가기 시작해 놓일 때까지의 시간(초). */
export const LIFT_SECONDS = (() => {
  let u = 0;
  while (liftByPin(DRUM_LIFT, u) > 0) u -= 1e-4;
  return -u / (DRUM_OMEGA * 1000);
})();

/**
 * 멜로디 공 4개의 핀 트랙 z와 담당 레버 평면(mm). 드럼 본체 안에서 0.5 간격으로 나눈다. 가장 아래 레버의 피벗 나사
 * 끝(레버 윗면에서 1.0 아래)이 중간 휠(윗면 5.59) 위에서 끝난다.
 */
export const LIFT_TRACK_Z: Readonly<Record<1 | 2 | 3 | 4, number>> = {
  1: 6.7, 2: 7.2, 3: 7.7, 4: 8.2,
};

/** 시 타격 핀 원 반지름(mm). 공유 개더링 팔레트 아버에 얹힌다. */
export const HOUR_PIN_RADIUS = 2.6;

/** 공유 시 개더링 팔레트 아버 = 리피터 시 팔레트 자리. */
const P_HOUR_PIN = REP_POS.hourPallet;
/** 시 리프팅 레버 꼬리 길이(mm)와 피벗. 핀 원 + 꼬리 길이만큼 떨어져 꼬리 끝이 핀에 닿는다. */
export const HOUR_LIFT_ARM = 3.5;
/** 시 타격 핀 끝의 반폭(mm). */
const HOUR_PIN_HALF = 0.2;
const HOUR_LIFT_DEG = 37;
const HOUR_LIFT_DISTANCE = HOUR_PIN_RADIUS + 3.0;
const P_HOUR_LIFT = polar(P_HOUR_PIN, HOUR_LIFT_DISTANCE, HOUR_LIFT_DEG);
export const HOUR_LIFT = liftContact(HOUR_LIFT_DISTANCE, HOUR_LIFT_ARM, HOUR_PIN_RADIUS, HOUR_PIN_HALF);

/** 쿼터 트립 레버 피벗과 팔 길이. 서프라이즈 피스 스윕(6.9) 바로 밖에서 쿼터 아버를 짚는다. */
const P_QUARTER_TRIP = polar(REP_POS.quarterArbor, 9.95, -14);
export const QUARTER_TRIP_ARM = 3.0;
/** 소네리 랙 훅 피벗과 팔 길이. 공유 시 랙 부채꼴 바깥에 서서 톱니를 문다. */
const P_RACK_HOOK = polar(REP_POS.hourRack, RACK_SECTOR_RADIUS.hour + 1.2, 50);
export const RACK_HOOK_ARM = 2.0;

/** 모드 셀렉터 레버 피벗과 모드 캠. */
const P_MODE_LEVER = new THREE.Vector2(-28, -8);
export const MODE_CAM_RADIUS = 3.0;
export const MODE_LEVER_ARM = 2.6;
const P_MODE_CAM = polar(P_MODE_LEVER, MODE_CAM_RADIUS + MODE_LEVER_ARM - 0.1, 30);

/** 야간 침묵 24시간 휠·캠의 축과 감지 레버 피벗. 휠은 시 스네일 축의 피니언에 바로 물린다. */
export const NIGHT_MODULE = 0.34;
const P_NIGHT = polar(REP_POS.hourSnail, ((SON_TEETH.nightPinion + SON_TEETH.nightWheel) * NIGHT_MODULE) / 2, 0);
const P_NIGHT_LEVER = polar(P_NIGHT, 5.2, 90);
/** 감지 레버의 팔로워 기하. */
export const NIGHT_FOLLOWER: FollowerGeometry = {
  pivotDistance: P_NIGHT.distanceTo(P_NIGHT_LEVER), pivotAngle: angleBetween(P_NIGHT, P_NIGHT_LEVER), armLength: 3.5, rollerRadius: 0.35,
};
/** 야간 침묵 캠 반지름(mm). 깊은 쪽이 타격 허용, 높은 쪽이 침묵이다. */
export const NIGHT_CAM_RADIUS = { active: 3.2, silent: 3.8 } as const;
/** 타격 허용·침묵 자세의 레버 각(rad). */
export const NIGHT_LEVER_ANGLES = {
  active: followerAngle(() => NIGHT_CAM_RADIUS.active, NIGHT_FOLLOWER, 0),
  silent: followerAngle(() => NIGHT_CAM_RADIUS.silent, NIGHT_FOLLOWER, 0),
} as const;
/**
 * 야간 침묵 캠의 운동 법칙. 칸 h는 h시부터 다음 정각까지이고, 시 스타가 정각에 넘어가는 동안 롤러가 칸 사이 경사를 지난다.
 * 시 스타는 0시에 각 0에 서므로 그때의 캠 각은 물림에서 바로 나온다.
 */
export const nightCamProfile: CamProfile = steppedCamProfile(
  (h) => (nightSilenceAt(h) ? NIGHT_CAM_RADIUS.silent : NIGHT_CAM_RADIUS.active), 24,
  NIGHT_FOLLOWER.pivotAngle - meshedAngle(0, SON_TEETH.nightPinion, SON_TEETH.nightWheel, angleBetween(REP_POS.hourSnail, P_NIGHT)) - TWO_PI / 48,
  0.8,
);
/** 감지 레버 리턴 스프링: 팔의 바깥 옆을 밀어 롤러를 캠에 붙인다. 팔과 나란히 누워 끝이 피벗에서 contact인 자리에 닿는다. */
export const NIGHT_LEVER_WIDTH = 0.8;
const NIGHT_SPRING = (() => {
  const length = 5;
  const contact = 2;
  const along = (NIGHT_LEVER_ANGLES.active + NIGHT_LEVER_ANGLES.silent) / 2;
  const off = NIGHT_LEVER_WIDTH / 2 + BLADE_WIDTH * 0.3 + 0.03;
  const u = new THREE.Vector2(Math.cos(along), Math.sin(along));
  return {
    length, angle: along + Math.PI, gain: -contact / length,
    pos: new THREE.Vector2(P_NIGHT_LEVER.x + u.x * (contact + length) - u.y * off, P_NIGHT_LEVER.y + u.y * (contact + length) + u.x * off),
  };
})();

export const SON_POS = {
  barrelWheel: P_BARREL,
  intermediate: P_INTERMEDIATE,
  drum: P_DRUM,
  fly: P_FLY,
  governor: P_GOVERNOR,
  hourPin: P_HOUR_PIN,
  hourLift: P_HOUR_LIFT,
  quarterTrip: P_QUARTER_TRIP,
  rackHook: P_RACK_HOOK,
  modeLever: P_MODE_LEVER,
  modeCam: P_MODE_CAM,
  night: P_NIGHT,
  nightLever: P_NIGHT_LEVER,
} as const;

/** 리프팅 레버 피벗 좌표(공 번호별). 핀이 접촉 방향에 오는 순간 꼬리를 놓도록, 놓는 각만큼 드럼 회전 방향의 반대쪽에 선다. */
export const LIFT_PIVOT: Readonly<Record<1 | 2 | 3 | 4, THREE.Vector2>> = {
  1: polar(P_DRUM, LIFT_PIVOT_DISTANCE, LIFT_CONTACT_DEG[1] - DRUM_LIFT.releaseAngle / DEG),
  2: polar(P_DRUM, LIFT_PIVOT_DISTANCE, LIFT_CONTACT_DEG[2] - DRUM_LIFT.releaseAngle / DEG),
  3: polar(P_DRUM, LIFT_PIVOT_DISTANCE, LIFT_CONTACT_DEG[3] - DRUM_LIFT.releaseAngle / DEG),
  4: polar(P_DRUM, LIFT_PIVOT_DISTANCE, LIFT_CONTACT_DEG[4] - DRUM_LIFT.releaseAngle / DEG),
};

// ────────────────────────────────────────────────────────────────────────────
// 9. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

function makeGear(
  teeth: number, module: number, thickness: number, mat: THREE.Material, bore = 0, spokes = 0,
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({ module, teeth, thickness, boreRadius: bore, spokes }), mat);
}

/**
 * 핀 드럼 본체 + 웨스트민스터 핀 40개.
 * 핀 각도는 WESTMINSTER_PINS(멜로디에서 구운 데이터)를 그대로 쓰므로 형상과 구동이 어긋날 수 없다.
 */
function pinDrumGeometry(): THREE.BufferGeometry {
  const height = PIN_DRUM.topZ - PIN_DRUM.bottomZ;
  const centerZ = (PIN_DRUM.topZ + PIN_DRUM.bottomZ) / 2;
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.CylinderGeometry(PIN_DRUM.bodyRadius, PIN_DRUM.bodyRadius, height, 40, 1, false);
  body.rotateX(Math.PI / 2);
  body.translate(0, 0, centerZ);
  parts.push(body);

  // 플랜지는 본체 z 범위 안쪽에 둔다 — 아래로 삐져나오면 중간 휠과 만난다.
  for (const flange of [PIN_DRUM.bottomZ + 0.08, PIN_DRUM.topZ - 0.08]) {
    const disc = new THREE.CylinderGeometry(PIN_DRUM.bodyRadius, PIN_DRUM.bodyRadius, 0.16, 40);
    disc.rotateX(Math.PI / 2);
    disc.translate(0, 0, flange);
    parts.push(disc);
  }

  // 핀은 본체에 0.15 박혀 핀 끝 원까지 나온다.
  const pinLength = PIN_DRUM.pinRadius - PIN_DRUM.bodyRadius + 0.15;
  for (const pin of WESTMINSTER_PINS) {
    const g = new THREE.CylinderGeometry(PIN_DRUM.pinThickness, PIN_DRUM.pinThickness, pinLength, 6);
    // 실린더 기본 축 +Y를 XY 평면의 반지름 방향으로 눕힌다.
    g.rotateZ(pin.angle - Math.PI / 2);
    const r = PIN_DRUM.bodyRadius + pinLength / 2 - 0.15;
    g.translate(r * Math.cos(pin.angle), r * Math.sin(pin.angle), LIFT_TRACK_Z[pin.gong]);
    parts.push(g);
  }
  return mergeGeometries(parts, false) ?? body;
}

/** 리프팅 레버: 피벗 눈(원점)에서 드럼 쪽으로 뻗은 꼬리 + 반대편 해머 연결 팔(로컬 +X가 드럼 방향). */
function liftLeverGeometry(arm: number, thickness: number): THREE.BufferGeometry {
  const eye = 0.9;
  const s = new THREE.Shape();
  s.moveTo(-2.6, -0.24);
  s.lineTo(-eye * Math.cos(Math.asin(0.5 / eye)), -0.5);
  arcLineTo(s, 0, 0, eye, Math.PI + Math.asin(0.5 / eye), TWO_PI - Math.asin(LIFT_TAIL_HALF / eye));
  s.lineTo(arm, -LIFT_TAIL_HALF);
  s.lineTo(arm, LIFT_TAIL_HALF);
  s.lineTo(eye * Math.cos(Math.asin(LIFT_TAIL_HALF / eye)), LIFT_TAIL_HALF);
  arcLineTo(s, 0, 0, eye, Math.asin(LIFT_TAIL_HALF / eye), Math.PI - Math.asin(0.5 / eye));
  s.lineTo(-2.6, 0.24);
  s.closePath();
  return createFlatPartGeometry(s, thickness, { bore: PIVOT_HOLE_RADIUS });
}

/** 3위치 모드 캠. 60°마다 노치가 있어 어느 자리에서든 하나가 레버(캠에서 본 방위 210°) 앞에 온다. */
function modeCamGeometry(radius: number, thickness: number): THREE.BufferGeometry {
  return camGeometry((a) => radius - (-Math.cos(6 * a) > 0.48 ? 0.8 : 0), thickness, SON_ARBOR_BORE, 240);
}

/** 피벗 눈(원점, 반지름 0.95) + 로컬 +X 방향 팔. bore는 눈 가운데 구멍(기본은 피벗 나사 구멍). */
function leverArmGeometry(length: number, width: number, thickness: number, bore = PIVOT_HOLE_RADIUS): THREE.BufferGeometry {
  return armGeometry(length, width, thickness, 0.95, bore);
}

/** 피벗 마운트(쉬는 자세) + 그래프가 돌리는 구동 그룹 2단 구조. P8a와 같은 규약이다. */
interface PivotedPart {
  mount: THREE.Group;
  driven: THREE.Group;
}

function makePivot(pos: THREE.Vector2, z: number, restAngle: number): PivotedPart {
  const mount = new THREE.Group();
  mount.position.set(pos.x, pos.y, z);
  mount.rotation.z = restAngle;
  const driven = new THREE.Group();
  mount.add(driven);
  return { mount, driven };
}

// ────────────────────────────────────────────────────────────────────────────
// 10. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const SON_IDS = {
  pinDrum: 'sonPinDrum',
  drumFlyWheel: 'sonDrumFlyWheel',
  drumPinion: 'sonDrumPinion',
  intermediate: 'sonIntermediate',
  barrelWheel: 'sonBarrelWheel',
  flyIntermediate: 'sonFlyIntermediate',
  governor: 'sonGovernor',
  governorWeightA: 'sonGovernorWeightA',
  governorWeightB: 'sonGovernorWeightB',
  lift1: 'sonLiftLever1',
  lift2: 'sonLiftLever2',
  lift3: 'sonLiftLever3',
  lift4: 'sonLiftLever4',
  hourLift: 'sonHourLiftLever',
  hourStrikePin: 'sonHourStrikePin',
  quarterTrip: 'sonQuarterTrip',
  rackHook: 'sonRackHook',
  modeLever: 'sonModeLever',
  modeCam: 'sonModeCam',
  nightPinion: 'sonNightPinion',
  nightCam: 'sonNightCam',
  nightWheel: 'sonNightWheel',
  nightLever: 'sonNightLever',
} as const;

export interface SonnerieHandle {
  group: THREE.Group;
  parts: PartEntry[];
  barrelWheel: THREE.Mesh;
  intermediate: THREE.Group;
  pinDrum: THREE.Group;
  drumFlyWheel: THREE.Mesh;
  flyIntermediate: THREE.Group;
  /** 거버너 전체(스핀 그룹). 자식으로 웨이트 팔 2개를 품는다. */
  governor: THREE.Group;
  governorWeights: [THREE.Group, THREE.Group];
  /** 멜로디 공 1~4 리프팅 레버(그래프가 돌리는 안쪽 그룹). */
  liftLevers: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
  hourLiftLever: THREE.Group;
  hourStrikePin: THREE.Mesh;
  quarterTrip: THREE.Group;
  rackHook: THREE.Group;
  modeLever: THREE.Group;
  modeCam: THREE.Mesh;
  nightPinion: THREE.Mesh;
  nightWheel: THREE.Mesh;
  nightCam: THREE.Mesh;
  nightLever: THREE.Group;
  nightLeverSpring: THREE.Mesh;
  /** 회전 아버(타격 트레인·핀 드럼·플라이·거버너·야간 캠)와 상하 보석, 리프팅 레버 4개·쿼터 트립·랙 훅·모드/야간 레버 피벗 고정 나사. */
  hardware: HardwareSpec[];
}

/** 그랑/쁘띠 소네리 기구 부품을 만들어 배치한다. 그래프 배선은 registerSonnerie가 맡는다. */
export function buildSonnerie(mats: WatchMaterials): SonnerieHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const S = SON_SLICE;
  const th = SON_THICKNESS;

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'G' });
  };

  // ── 타격 트레인: 배럴 아버 → 중간 휠 → 드럼 ──────────────────────────────
  const barrelWheel = makeGear(SON_TEETH.barrelWheel, SON_MODULE, th, mats.wheel, SON_ARBOR_BORE, 4);
  barrelWheel.position.set(P_BARREL.x, P_BARREL.y, SON_Z.barrel);
  group.add(barrelWheel);
  add('sonnerieBarrelWheel', barrelWheel, '타격 배럴 대기어',
    '타격 배럴 아버가 타격 브릿지 위로 올라와 물고 있는 28날 대기어다. 소네리·리피터가 공유하는 타격 동력의 출발점이다.',
    [-16, -8, 22]);

  const intermediate = new THREE.Group();
  const interWheel = makeGear(SON_TEETH.intermediateWheel, SON_MODULE, th, mats.wheel, SON_ARBOR_BORE);
  interWheel.position.z = SON_Z.intermediate - SON_Z.barrel;
  const interPinion = makeGear(SON_TEETH.intermediatePinion, SON_MODULE, th, mats.pinion, SON_ARBOR_BORE);
  intermediate.add(interWheel, interPinion);
  intermediate.position.set(P_INTERMEDIATE.x, P_INTERMEDIATE.y, SON_Z.barrel);
  group.add(intermediate);
  add('sonnerieIntermediateWheel', intermediate, '타격 트레인 중간 휠',
    '대기어에 물리는 8날 피니언과 드럼으로 넘기는 24날 휠이 한 아버에 실린 중간 마디다. 배럴에서 핀 드럼까지 10.5배로 증속한다.',
    [-10, -8, 22]);

  const pinDrum = new THREE.Group();
  const drumBody = new THREE.Mesh(pinDrumGeometry(), mats.wheel);
  const drumPinion = makeGear(SON_TEETH.drumPinion, SON_MODULE, th, mats.pinion, SON_ARBOR_BORE);
  drumPinion.position.z = SON_Z.intermediate;
  pinDrum.add(drumBody, drumPinion);
  pinDrum.position.set(P_DRUM.x, P_DRUM.y, 0);
  group.add(pinDrum);
  add('sonneriePinDrum', pinDrum, '웨스트민스터 핀 드럼',
    '4쿼터 멜로디 40음이 그대로 핀으로 박힌 원통이다. 한 시간분 차임이 정확히 한 바퀴이고, 핀이 지나가며 해머 리프팅 레버 꼬리를 들었다 놓는다.',
    [-14, -20, 24]);

  const drumFlyWheel = makeGear(SON_TEETH.drumFlyWheel, FLY_MODULE, th, mats.wheel, SON_ARBOR_BORE, 4);
  drumFlyWheel.position.set(P_DRUM.x, P_DRUM.y, SON_Z.drumFly);
  group.add(drumFlyWheel);
  add('sonnerieDrumFlyWheel', drumFlyWheel, '드럼 플라이 구동 휠',
    '핀 드럼 아버 위쪽의 60날 휠이다. 여기서부터 거버너까지 80배로 증속해 타격 속도를 잡는다.',
    [-14, -22, 26]);

  const flyIntermediate = new THREE.Group();
  // 플라이·거버너 피니언은 이뿌리가 아버 몸통보다 가늘어 구멍을 낼 수 없다 — 아버에서 깎아 낸 일체형 잎으로 둔다.
  const flyPinion = makeGear(SON_TEETH.flyPinion, FLY_MODULE, th, mats.pinion);
  const flyWheel = makeGear(SON_TEETH.flyWheel, FLY_MODULE, th, mats.wheel, SON_ARBOR_BORE, 4);
  flyWheel.position.z = SON_Z.fly - SON_Z.drumFly;
  flyIntermediate.add(flyPinion, flyWheel);
  flyIntermediate.position.set(P_FLY.x, P_FLY.y, SON_Z.drumFly);
  group.add(flyIntermediate);
  add('sonnerieFlyIntermediate', flyIntermediate, '플라이 증속 휠',
    '드럼 플라이 구동 휠에 물리는 6날 피니언과 거버너로 넘기는 48날 휠이 한 아버에 실린 증속 마디다.',
    [-8, -22, 26]);

  // ── 원심 거버너 ──────────────────────────────────────────────────────────
  const governor = new THREE.Group();
  const governorPinion = makeGear(SON_TEETH.governorPinion, FLY_MODULE, th, mats.pinion);
  governorPinion.position.z = SON_Z.fly - SON_Z.governor;
  // 허브는 플라이 휠 이끝이 지나는 피니언 층 바로 위에서 시작한다.
  const governorHubHeight = SON_Z.governor - SON_Z.fly - th / 2 - 0.04;
  const governorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, governorHubHeight, 12), mats.pinion);
  governorHub.rotation.x = Math.PI / 2;
  governorHub.position.z = -governorHubHeight / 2;
  governor.add(governorPinion, governorHub);
  const governorWeights: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  governorWeights.forEach((pivot, i) => {
    const dir = i === 0 ? 0 : Math.PI;
    pivot.position.set(GOVERNOR_PIVOT_R * Math.cos(dir), GOVERNOR_PIVOT_R * Math.sin(dir), 0);
    const holder = new THREE.Group();
    holder.rotation.z = dir;
    const arm = new THREE.Mesh(weightArmGeometry(GOVERNOR_ARM, 0.55, 0.34, 0.22, th), mats.leverSteel);
    holder.add(arm);
    pivot.add(holder);
    governor.add(pivot);
  });
  governor.position.set(P_GOVERNOR.x, P_GOVERNOR.y, SON_Z.governor);
  group.add(governor);
  add('sonnerieGovernor', governor, '원심 거버너',
    '타격 속도를 일정하게 붙잡는 원심 조속기다. 타격이 시작되면 회전이 붙으면서 웨이트 2개가 원심력으로 벌어져 공기 저항으로 속도를 잡는다.',
    [-4, -20, 28]);

  // ── 해머 리프팅 레버 5개 ─────────────────────────────────────────────────
  const liftLevers: THREE.Group[] = [];
  for (const gong of MELODY_GONGS) {
    const pivot = LIFT_PIVOT[gong];
    // 쉬는 꼬리는 드럼 중심에서 드럼 회전 방향으로 조금 기울어 있고, 핀에 밀리면 그쪽으로 더 돈다.
    const p = makePivot(pivot, LIFT_TRACK_Z[gong], angleBetween(pivot, P_DRUM) - DRUM_LIFT.restTilt);
    const lever = new THREE.Mesh(liftLeverGeometry(LIFT_ARM, th), mats.leverSteel);
    p.driven.add(lever);
    group.add(p.mount);
    liftLevers.push(p.driven);
    add(`sonnerieLiftLever${gong}`, p.mount, `${gong}번 공 리프팅 레버`,
      `핀 드럼 ${gong}번 트랙의 핀이 꼬리를 들어 올렸다가 놓는 레버다. 놓이는 순간 해머가 낙하해 ${gong}번 공을 때린다.`,
      [-6 + gong * 2, -14, 24]);
  }

  const hourStrikePin = new THREE.Mesh(
    leverArmGeometry(HOUR_PIN_RADIUS, HOUR_PIN_HALF * 2, th, REP_ARBOR_BORE), mats.leverSteel,
  );
  // 쉬는 자세에서 핀은 레버를 놓기 직전 자리에 서 있다(그래프는 rotation.z를 덮어쓰므로 형상을 돌려 둔다).
  hourStrikePin.geometry.rotateZ(HOUR_LIFT_DEG * DEG - HOUR_LIFT.releaseAngle);
  hourStrikePin.position.set(P_HOUR_PIN.x, P_HOUR_PIN.y, S.s5);
  group.add(hourStrikePin);
  add('sonnerieHourStrikePin', hourStrikePin, '시 타격 핀',
    '시 랙을 회수하는 개더링 팔레트 아버에 함께 실린 핀이다. 팔레트가 한 바퀴 돌 때마다(= 톱니 하나 회수) 최저음 해머를 한 번 들었다 놓는다.',
    [26, -18, 22]);

  const hourLift = makePivot(P_HOUR_LIFT, S.s5, angleBetween(P_HOUR_LIFT, P_HOUR_PIN) + HOUR_LIFT.restTilt);
  const hourLever = new THREE.Mesh(liftLeverGeometry(HOUR_LIFT_ARM, th), mats.leverSteel);
  hourLift.driven.add(hourLever);
  group.add(hourLift.mount);
  add('sonnerieHourLiftLever', hourLift.mount, '최저음 리프팅 레버',
    '시 타격 핀이 들었다 놓는 레버다. 시각 타종 한 번마다 최저음(0번) 해머를 낙하시킨다.',
    [30, -14, 22]);

  // ── 소네리 랙 트립 계열 ──────────────────────────────────────────────────
  const quarterTrip = makePivot(P_QUARTER_TRIP, S.s7, angleBetween(P_QUARTER_TRIP, REP_POS.quarterArbor));
  const quarterTripArm = new THREE.Mesh(leverArmGeometry(QUARTER_TRIP_ARM, 0.8, th), mats.leverSteel);
  quarterTrip.driven.add(quarterTripArm);
  group.add(quarterTrip.mount);
  add('sonnerieQuarterTrip', quarterTrip.mount, '쿼터 트립 레버',
    '쿼터 아버가 15분마다 밀어 올리는 소네리 전용 트립 레버다. 여기서 타격 트레인이 풀려 핀 드럼과 거버너가 돌기 시작한다.',
    [8, -6, 26]);

  const rackHook = makePivot(P_RACK_HOOK, S.s7, angleBetween(P_RACK_HOOK, REP_POS.hourRack));
  const rackHookArm = new THREE.Mesh(leverArmGeometry(RACK_HOOK_ARM, 0.7, th), mats.leverSteel);
  rackHook.driven.add(rackHookArm);
  group.add(rackHook.mount);
  add('sonnerieRackHook', rackHook.mount, '소네리 랙 훅',
    '멜로디가 끝나면 시 랙을 놓아 시각 타종을 시작시키는 훅이다. 시 랙 자체는 미닛 리피터와 공유한다.',
    [30, -2, 26]);

  // ── 모드 셀렉터 ──────────────────────────────────────────────────────────
  const modeLever = makePivot(P_MODE_LEVER, SON_Z.mode, angleBetween(P_MODE_LEVER, P_MODE_CAM));
  const modeLeverArm = new THREE.Mesh(leverArmGeometry(MODE_LEVER_ARM, 0.9, th), mats.leverSteel);
  modeLever.driven.add(modeLeverArm);
  group.add(modeLever.mount);
  add('sonnerieModeLever', modeLever.mount, '소네리 모드 셀렉터 레버',
    '그랑 소네리 / 쁘띠 소네리 / 침묵 3위치를 오가는 셀렉터 레버다. 패널의 소네리 모드와 같은 상태를 가리킨다.',
    [-30, -12, 28]);

  const modeCam = new THREE.Mesh(modeCamGeometry(3.0, th), mats.polishedSteel);
  modeCam.position.set(P_MODE_CAM.x, P_MODE_CAM.y, SON_Z.mode);
  group.add(modeCam);
  add('sonnerieModeCam', modeCam, '소네리 모드 캠',
    '셀렉터가 60°씩 돌리는 6노치 캠이다. 축이 앞 플레이트 위로 올라가 기어 열로 8시 모드 바늘을 GS·PS·침묵 자리에 세운다.',
    [-26, -6, 28]);

  // ── 야간 침묵 캠 ─────────────────────────────────────────────────────────
  const nightPinion = makeGear(SON_TEETH.nightPinion, NIGHT_MODULE, th, mats.pinion, REP_ARBOR_BORE);
  nightPinion.position.set(REP_POS.hourSnail.x, REP_POS.hourSnail.y, SON_Z.nightWheel);
  group.add(nightPinion);
  add('sonnerieNightPinion', nightPinion, '야간 침묵 피니언',
    '시각 스네일의 축을 위로 늘여 얹은 12날 피니언이다. 매시 정각 시 스타가 한 칸 넘어갈 때 함께 넘어가며 24시간 휠을 민다.',
    [-4, -24, 27]);

  const nightWheel = makeGear(SON_TEETH.nightWheel, NIGHT_MODULE, th, mats.wheel, SON_ARBOR_BORE, 4);
  nightWheel.position.set(P_NIGHT.x, P_NIGHT.y, SON_Z.nightWheel);
  group.add(nightWheel);
  add('sonnerieNightWheel', nightWheel, '야간 침묵 24시간 휠',
    '시 스네일 축의 12날 피니언에서 2:1로 내려받아 한 시간에 15°씩, 하루에 한 바퀴 도는 24날 휠이다. 오전과 오후는 처음 물릴 때 맞춘 이로 갈린다.',
    [4, -26, 28]);

  const nightCam = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(nightCamProfile, NIGHT_FOLLOWER), th, SON_ARBOR_BORE, 360), mats.polishedSteel,
  );
  nightCam.position.set(P_NIGHT.x, P_NIGHT.y, SON_Z.nightCam);
  group.add(nightCam);
  add('sonnerieNightCam', nightCam, '야간 침묵 캠',
    '22시부터 8시까지 10시간 구간만 반지름이 큰 24시간 캠이다. 이 구간에서 감지 레버가 밀려 올라가 자동 타격을 막는다.',
    [6, -28, 26]);

  const nightLever = new THREE.Group();
  nightLever.position.set(P_NIGHT_LEVER.x, P_NIGHT_LEVER.y, SON_Z.nightLever);
  nightLever.rotation.z = NIGHT_LEVER_ANGLES.silent;
  const nightRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(NIGHT_FOLLOWER.rollerRadius, NIGHT_FOLLOWER.rollerRadius, SON_Z.nightCam - SON_Z.nightLever, 12), mats.ruby,
  );
  nightRoller.rotation.x = Math.PI / 2;
  nightRoller.position.set(NIGHT_FOLLOWER.armLength, 0, th / 2 + (SON_Z.nightCam - SON_Z.nightLever) / 2);
  nightLever.add(new THREE.Mesh(leverArmGeometry(NIGHT_FOLLOWER.armLength, NIGHT_LEVER_WIDTH, th), mats.leverSteel), nightRoller);
  group.add(nightLever);
  add('sonnerieNightLever', nightLever, '야간 침묵 감지 레버',
    '루비 롤러로 야간 침묵 캠의 높낮이를 읽는 레버다. 캠이 높은 쪽을 내밀면 젖혀져 소네리 릴리즈를 붙잡는다.',
    [10, -22, 26]);

  const nightLeverSpring = new THREE.Mesh(bladeGeometry(NIGHT_SPRING.length, BLADE_WIDTH, th), mats.springSteel);
  nightLeverSpring.position.set(NIGHT_SPRING.pos.x, NIGHT_SPRING.pos.y, SON_Z.nightLever);
  nightLeverSpring.rotation.z = NIGHT_SPRING.angle;
  group.add(nightLeverSpring);
  add('sonnerieNightLeverSpring', nightLeverSpring, '야간 침묵 레버 리턴 스프링',
    '감지 레버의 롤러를 캠에 붙여 두는 가는 판스프링이다. 아침 8시에 캠이 낮아지면 레버를 타격 허용 자리로 돌려보낸다.',
    [12, -26, 26]);

  const hardware: HardwareSpec[] = [
    // 대기어 아버: 아래 끝은 타격 배럴 아버에 물리고 몸통은 소네리 브릿지의 구멍이 잡는다.
    {
      kind: 'arbor', owner: 'sonnerieBarrelWheel', x: P_BARREL.x, y: P_BARREL.y,
      zBottom: SON_ARBOR_END_Z.barrel[0], zTop: SON_ARBOR_END_Z.barrel[1], r: SON_JEWEL_RADIUS, top: false, bottom: false,
    },
    ...overhungArbors(
      { sonnerieIntermediateWheel: P_INTERMEDIATE },
      'sonnerieBridge', BRIDGE_FACES.sonnerieBridge[0], SON_ARBOR_END_Z.intermediate, SON_JEWEL_RADIUS,
    ),
    ...([
      ['sonneriePinDrum', P_DRUM, 'drum'], ['sonnerieFlyIntermediate', P_FLY, 'fly'],
    ] as const).flatMap(([owner, p, axis]) => overhungArbors(
      { [owner]: p }, 'sonnerieTopBridge', BRIDGE_FACES.sonnerieTopBridge[1], SON_ARBOR_END_Z[axis], SON_JEWEL_RADIUS,
    )),
    // 야간 휠과 캠은 앞 플레이트에 매달린 스터드를 돈다. 둘레의 칼라가 휠을 피니언 높이에 잡아 둔다.
    ...studAxles({ sonnerieNightCam: P_NIGHT }, FRONT_PLATE_INNER_Z, SON_Z.nightCam - th / 2 - 0.02, SON_ARBOR_BORE - SLEEVE_GAP),
    {
      kind: 'washer', owner: 'sonnerieNightWheel', x: P_NIGHT.x, y: P_NIGHT.y, z: SON_Z.nightWheel + th / 2 + 0.02,
      rInner: SON_ARBOR_BORE - SLEEVE_GAP, rOuter: 0.7, thickness: FRONT_PLATE_INNER_Z - (SON_Z.nightWheel + th / 2 + 0.02) - 0.005,
    },
    // 모드 캠의 아버는 소네리 앞 브릿지와 앞 플레이트의 구멍에서 돌며 다이얼 밑까지 올라가 바늘로 가는 첫 휠(핸드 웍스)을 싣는다.
    // 브릿지 윗면과 플레이트 밑면의 칼라 둘이 위아래로 밀리지 않게 잡는다.
    {
      kind: 'arbor', owner: 'sonnerieModeCam', x: P_MODE_CAM.x, y: P_MODE_CAM.y, r: SON_JEWEL_RADIUS,
      zBottom: SON_ARBOR_END_Z.mode, zTop: 15.66, bottom: 'plain', top: 'plain',
    },
    ...[BRIDGE_FACES.sonnerieTopBridge[1] + 0.02, FRONT_PLATE_INNER_Z - 0.12].map((z): HardwareSpec => (
      { kind: 'washer', owner: 'sonnerieModeCam', x: P_MODE_CAM.x, y: P_MODE_CAM.y, z, rInner: SON_JEWEL_RADIUS * ARBOR_BODY_RATIO, rOuter: 0.56, thickness: 0.1 }
    )),
    // 거버너 아버는 리프팅 레버 브릿지 윗면과 소네리 앞 브릿지 밑면 사이에 걸린다.
    {
      kind: 'arbor', owner: 'sonnerieGovernor', x: P_GOVERNOR.x, y: P_GOVERNOR.y, r: SON_JEWEL_RADIUS,
      zBottom: jewelSeatZ(BRIDGE_FACES.sonnerieLeverBridge[1], 1, SON_JEWEL_RADIUS), bottom: { mount: 'sonnerieLeverBridge' },
      zTop: jewelSeatZ(BRIDGE_FACES.sonnerieTopBridge[0], -1, SON_JEWEL_RADIUS), top: { mount: 'sonnerieTopBridge' },
    },
    // 리프팅 레버 4개는 리프팅 레버 브릿지 밑에, 시 리프팅 레버·쿼터 트립·랙 훅은 리피터 플레이트 위에, 모드 레버는
    // 소네리 앞 브릿지 밑에, 야간 레버와 그 스프링은 앞 플레이트 밑에 스터드로 건다.
    ...studScrews(
      parts, ['sonnerieLiftLever1', 'sonnerieLiftLever2', 'sonnerieLiftLever3', 'sonnerieLiftLever4'],
      th / 2, BRIDGE_FACES.sonnerieLeverBridge[0],
    ),
    ...studScrews(parts, ['sonnerieHourLiftLever', 'sonnerieQuarterTrip', 'sonnerieRackHook'], th / 2, BRIDGE_FACES.repeaterPlate[1]),
    ...studScrews(parts, ['sonnerieModeLever'], th / 2, BRIDGE_FACES.sonnerieTopBridge[0]),
    ...studScrews(parts, ['sonnerieNightLever'], th / 2, FRONT_PLATE_INNER_Z),
    ...springPins(parts, ['sonnerieNightLeverSpring'], th / 2, FRONT_PLATE_INNER_Z),
  ];

  return {
    group, parts,
    barrelWheel, intermediate, pinDrum, drumFlyWheel, flyIntermediate,
    governor, governorWeights,
    liftLevers: [liftLevers[0], liftLevers[1], liftLevers[2], liftLevers[3]],
    hourLiftLever: hourLift.driven,
    hourStrikePin,
    quarterTrip: quarterTrip.driven,
    rackHook: rackHook.driven,
    modeLever: modeLever.driven,
    modeCam,
    nightPinion, nightWheel, nightCam, nightLever, nightLeverSpring,
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 11. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/**
 * 소네리 기구를 리피터와 같은 그래프(모션 웍스)에 얹는다.
 * 시각 스네일·시 랙을 그대로 공유해야 하므로 반드시 registerRepeater 뒤에 부른다.
 */
export function registerSonnerie(
  graph: MechanismGraph, handle: SonnerieHandle, repeater: RepeaterHandle,
): void {
  const ids = SON_IDS;
  const t = SON_TEETH;

  // 핀 드럼이 구동의 기준이고 타격 트레인은 여기서 역방향으로 유도한다
  // (위상이 표시와 무관하므로 P4 층간 전달 휠과 같은 방식이다).
  graph.add(new PinDrumNode({ id: ids.pinDrum, object: handle.pinDrum }));
  graph.add(new GearNode({
    id: ids.drumFlyWheel,
    driverId: ids.pinDrum,
    driverTeeth: t.drumFlyWheel,
    teeth: t.drumFlyWheel,
    coaxial: true,
    object: handle.drumFlyWheel,
  }));
  graph.add(new GearNode({
    id: ids.intermediate,
    driverId: ids.pinDrum,
    driverTeeth: t.drumPinion,
    teeth: t.intermediateWheel,
    theta: angleBetween(P_DRUM, P_INTERMEDIATE),
    object: handle.intermediate,
  }));
  graph.add(new GearNode({
    id: ids.barrelWheel,
    driverId: ids.intermediate,
    driverTeeth: t.intermediatePinion,
    teeth: t.barrelWheel,
    theta: angleBetween(P_INTERMEDIATE, P_BARREL),
    object: handle.barrelWheel,
  }));
  graph.add(new GearNode({
    id: ids.flyIntermediate,
    driverId: ids.drumFlyWheel,
    driverTeeth: t.drumFlyWheel,
    teeth: t.flyPinion,
    theta: angleBetween(P_DRUM, P_FLY),
    object: handle.flyIntermediate,
  }));

  graph.add(new GearNode({
    id: ids.governor,
    driverId: ids.flyIntermediate,
    driverTeeth: t.flyWheel,
    teeth: t.governorPinion,
    theta: angleBetween(P_FLY, P_GOVERNOR),
    object: handle.governor,
  }));
  graph.add(new GovernorWeightNode({ id: ids.governorWeightA, sign: 1, object: handle.governorWeights[0] }));
  graph.add(new GovernorWeightNode({ id: ids.governorWeightB, sign: -1, object: handle.governorWeights[1] }));

  const liftIds = [ids.lift1, ids.lift2, ids.lift3, ids.lift4] as const;
  MELODY_GONGS.forEach((gong, i) => {
    graph.add(new LiftingLeverNode({
      id: liftIds[i], gong, travel: -LIFT_TRAVEL, object: handle.liftLevers[i],
    }));
  });
  // 시 타격 핀은 공유 개더링 팔레트와 동축이라 팔레트 회전을 그대로 받는다.
  graph.add(new GearNode({
    id: ids.hourStrikePin,
    driverId: REP_IDS.hourPallet,
    driverTeeth: 1,
    teeth: 1,
    coaxial: true,
    object: handle.hourStrikePin,
  }));
  graph.add(new HourLiftNode({ id: ids.hourLift, pinId: ids.hourStrikePin, object: handle.hourLiftLever }));

  graph.add(new SonnerieLeverNode({
    id: ids.quarterTrip, travel: 0.22, holdSeconds: 0.25, object: handle.quarterTrip,
  }));
  graph.add(new SonnerieLeverNode({
    id: ids.rackHook, travel: -0.18, holdSeconds: 0.25, object: handle.rackHook,
  }));

  graph.add(new StateLeverNode({
    id: ids.modeLever,
    key: 'sonnerieMode',
    angles: SONNERIE_MODE_ANGLES,
    object: handle.modeLever,
  }));
  graph.add(new StateLeverNode({
    id: ids.modeCam,
    key: 'sonnerieMode',
    angles: SONNERIE_MODE_CAM_ANGLES,
    object: handle.modeCam,
  }));

  // 야간 침묵: 시 스타 축 → 피니언 → 24시간 휠 = 캠 → 감지 레버.
  graph.add(new GearNode({
    id: ids.nightPinion, driverId: REP_IDS.hourStar, driverTeeth: t.nightPinion, teeth: t.nightPinion, coaxial: true, object: handle.nightPinion,
  }));
  graph.add(new GearNode({
    id: ids.nightWheel, driverId: ids.nightPinion, driverTeeth: t.nightPinion, teeth: t.nightWheel,
    theta: angleBetween(REP_POS.hourSnail, P_NIGHT), object: handle.nightWheel,
  }));
  graph.add(new GearNode({
    id: ids.nightCam, driverId: ids.nightWheel, driverTeeth: t.nightWheel, teeth: t.nightWheel, coaxial: true, object: handle.nightCam,
  }));
  graph.add(new CamFollowerNode({
    id: ids.nightLever, driverId: ids.nightCam, profile: nightCamProfile, geometry: NIGHT_FOLLOWER, object: handle.nightLever,
  }));
  graph.add(new LeverSpringNode({
    id: 'sonNightLeverSpring', leverId: ids.nightLever, leverRest: (NIGHT_LEVER_ANGLES.active + NIGHT_LEVER_ANGLES.silent) / 2,
    object: handle.nightLeverSpring, gain: NIGHT_SPRING.gain,
  }));

  // 시 랙·개더링 팔레트는 리피터와 공유한다(실물도 하나다).
  graph.replace(new SharedHourNode(
    REP_IDS.hourRack,
    new RepeaterRackNode({ id: `${REP_IDS.hourRack}Inner`, section: 'hour' }),
    repeater.hourRack,
  ));
  graph.replace(new SharedHourNode(
    REP_IDS.hourPallet,
    new RepeaterPalletNode({ id: `${REP_IDS.hourPallet}Inner`, section: 'hour' }),
    repeater.hourPallet,
  ));
}

// ────────────────────────────────────────────────────────────────────────────
// 12. 되읽기
// ────────────────────────────────────────────────────────────────────────────

/** 감지 레버 각도에서 "지금이 야간 침묵 구간인가"를 되읽는다. */
export function readNightSilence(out: ReadonlyMap<string, number>): boolean {
  const a = out.get(SON_IDS.nightLever);
  if (a === undefined) throw new Error('sonnerie: 그래프 출력에 야간 침묵 레버 값이 없다');
  return Math.abs(a - NIGHT_LEVER_ANGLES.silent) < Math.abs(a - NIGHT_LEVER_ANGLES.active);
}

/** 모드 셀렉터 레버 각도에서 모드를 되읽는다. */
export function readSonnerieMode(out: ReadonlyMap<string, number>): SonnerieMode {
  const a = out.get(SON_IDS.modeLever);
  if (a === undefined) throw new Error('sonnerie: 그래프 출력에 모드 레버 값이 없다');
  let best: SonnerieMode = 'petite';
  let bestGap = Number.POSITIVE_INFINITY;
  for (const mode of ['grande', 'petite', 'silence'] as const) {
    const gap = Math.abs(SONNERIE_MODE_ANGLES[mode] - a);
    if (gap < bestGap) { bestGap = gap; best = mode; }
  }
  return best;
}

/** 시 랙이 지금 몇 톱니를 물고 있는지(공유 랙 각도에서 되읽는다). */
export function readSharedHourRackSteps(out: ReadonlyMap<string, number>): number {
  const a = out.get(REP_IDS.hourRack);
  if (a === undefined) throw new Error('sonnerie: 그래프 출력에 시 랙 값이 없다');
  return Math.min(Math.round(a / RACK_TOOTH.hour), RACK_TEETH.hour);
}
