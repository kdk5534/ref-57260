// 웨스트민스터 핀 드럼·해머 리프팅 레버·원심 거버너·소네리 랙·모드 셀렉터·야간 침묵 캠을 조립하는 그랑/쁘띠 소네리 모듈(그룹 G).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  MechanismGraph, GearNode, StateLeverNode, smoothStep,
  type EvalContext, type MechanismNode,
} from '../graph';
import type { PartEntry } from '../assembly';
import {
  RepeaterRackNode, RepeaterPalletNode, REP_IDS, REP_POS, REP_SLICE, REP_THICKNESS,
  RACK_SECTOR_RADIUS, RACK_TEETH, RACK_TOOTH,
  type RepeaterDrive, type RepeaterSchedule, type RepeaterHandle,
} from './repeater';
import {
  westminsterQuarter,
  type GongIndex, type SonnerieMode, type StrikeEvent, type StrikeSequence,
} from '../../core/striking';
import { arborJewels, pivotScrews, type HardwareSpec } from './hardware';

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
/** 리프팅 레버가 핀에 들려 올라가는 시간(초). */
export const LIFT_SECONDS = 0.22;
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
    durationSeconds: last + TAIL_SECONDS,
    rack,
  };
}

/** 정지 상태용 빈 운행표(1쿼터 자리에 멈춰 선 드럼). */
const IDLE_SCHEDULE: SonnerieSchedule = {
  mode: 'grande',
  quarter: 1,
  melodyEvents: [],
  hourEvents: [],
  hourCount: 0,
  melodyEndSeconds: 0,
  durationSeconds: 0,
  rack: {
    reading: { hour: 0, quarter: 0, minute: 0 },
    hourSteps: 0, quarterSteps: 0, minuteSteps: 0,
    hourGathers: [], quarterGathers: [], minuteGathers: [],
    durationSeconds: 0,
  },
};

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
 * 레버 들림량 0~1. 핀이 꼬리를 물고 올라가는 동안 0→1로 커지고,
 * 릴리즈 순간 0으로 떨어진 뒤 짧은 되튐만 남는다(해머 낙하 타이밍과 같은 순간이다).
 */
export function liftLeverLift(s: SonnerieSchedule, gong: GongIndex, t: number): number {
  const times = strikeTimes(s, gong);
  let lift = 0;
  for (const at of times) {
    if (t >= at && t < at + RELEASE_SECONDS) {
      // 릴리즈 직후 되튐. 0에 가깝게 유지해 "낙하 직후"가 각도로도 구분된다.
      lift = Math.max(lift, 0.08 * (1 - (t - at) / RELEASE_SECONDS));
    } else if (t < at && at - t <= LIFT_SECONDS) {
      lift = Math.max(lift, smoothStep(1 - (at - t) / LIFT_SECONDS));
    }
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
/** 완전히 풀린 거버너의 회전수(rev/s). 드럼 회전수 × 플라이 증속비다. */
export const GOVERNOR_TURNS_PER_SEC = (1000 / DRUM_TOTAL_MS) * FLY_RATIO;
/** 웨이트가 완전히 접혔을 때의 팔 각도(rad). 벌어지면 0이 된다. */
export const GOVERNOR_FOLD = 1.15;
/** 웨이트 피벗이 거버너 중심에서 떨어진 거리와 팔 길이(mm). */
export const GOVERNOR_PIVOT_R = 1.3;
export const GOVERNOR_ARM = 1.9;
/** 웨이트가 완전히 벌어졌을 때 쓸고 지나가는 반지름(mm). */
export const GOVERNOR_SWEEP_RADIUS = GOVERNOR_PIVOT_R + GOVERNOR_ARM;

/** 거버너 회전 정도 0~1. 시작에서 서서히 올라가고 끝에서 다시 내려온다(웨이트가 벌어지는 정도). */
export function governorLevel(d: SonnerieDrive): number {
  if (!d.active) return 0;
  const t = d.elapsed;
  const total = d.schedule.durationSeconds;
  const up = smoothStep(clamp01(t / GOVERNOR_SPINUP));
  const down = smoothStep(clamp01((total - t) / GOVERNOR_SPINUP));
  return Math.min(up, down);
}

/**
 * 거버너 아버 누적 회전각(rad). 시퀀스 동안 단조 증가하고 끝나면 그 자리에 선다.
 * 드럼은 시각 타종 중 멈추지만 타격 트레인 자체는 계속 풀리므로 거버너는 시퀀스 내내 돈다.
 */
export function governorSpin(d: SonnerieDrive): number {
  if (!d.active) return 0;
  const t = Math.min(Math.max(d.elapsed, 0), d.schedule.durationSeconds);
  return -TWO_PI * GOVERNOR_TURNS_PER_SEC * t;
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 야간 침묵 캠 — 침묵 규칙의 단일 출처는 core/striking.ts와 같은 22:00~08:00
// ────────────────────────────────────────────────────────────────────────────

/** 야간 침묵 시작 시각(24시간제). core/striking.ts의 `hour >= 22`와 같은 값이다. */
export const NIGHT_SILENCE_START = 22;
/** 야간 침묵 해제 시각. core/striking.ts의 `hour < 8`과 같은 값이다. */
export const NIGHT_SILENCE_END = 8;
/** 캠 계단이 넘어가는 창(시간). 1분이라 분 단위 관측에서는 경계에 정확히 안착한다. */
export const NIGHT_CAM_WINDOW = 1 / 60;

/** 그 시각이 야간 침묵 구간인지. striking.ts의 판정과 같은 식이다. */
export function nightSilenceAt(hourOfDay: number): boolean {
  const h = ((hourOfDay % 24) + 24) % 24;
  return h >= NIGHT_SILENCE_START || h < NIGHT_SILENCE_END;
}

function modHours(v: number): number {
  return ((v % 24) + 24) % 24;
}

/**
 * 감지 레버가 침묵 자세에 얼마나 가 있는지 0~1.
 * 계단 전환은 경계 직전 1분에 걸쳐 끝나므로 22:00·08:00 정각에 정확히 새 자세에 안착한다.
 */
export function nightSilenceLevel(hourOfDay: number): number {
  const h = modHours(hourOfDay);
  const toStart = modHours(NIGHT_SILENCE_START - h);
  const toEnd = modHours(NIGHT_SILENCE_END - h);
  if (toStart < NIGHT_CAM_WINDOW) return smoothStep(1 - toStart / NIGHT_CAM_WINDOW);
  if (toEnd < NIGHT_CAM_WINDOW) return 1 - smoothStep(1 - toEnd / NIGHT_CAM_WINDOW);
  return nightSilenceAt(h) ? 1 : 0;
}

/** 야간 침묵 캠 반지름(mm). 깊은 쪽이 타격 허용, 높은 쪽이 침묵이다. */
export const NIGHT_CAM_RADIUS = { active: 3.2, silent: 4.5 } as const;
/** 감지 레버 팔 길이(mm). 캠 반지름 차이가 그대로 레버 각도가 된다. */
export const NIGHT_LEVER_ARM = 3.5;
/** 침묵 자세의 레버 각도(rad). */
export const NIGHT_LEVER_TRAVEL =
  (NIGHT_CAM_RADIUS.silent - NIGHT_CAM_RADIUS.active) / NIGHT_LEVER_ARM;

// ────────────────────────────────────────────────────────────────────────────
// 6. 모드 셀렉터 — 패널 소네리 모드와 같은 3위치
// ────────────────────────────────────────────────────────────────────────────

/** 모드 셀렉터 레버의 3위치 각도(rad). */
export const SONNERIE_MODE_ANGLES: Readonly<Record<SonnerieMode, number>> = {
  grande: 0.38,
  petite: 0,
  silence: -0.38,
};
/** 표시 캠의 3위치 각도(rad). 레버보다 크게 돌아 다이얼 표시를 밀어낸다. */
export const SONNERIE_MODE_CAM_ANGLES: Readonly<Record<SonnerieMode, number>> = {
  grande: (2 * TWO_PI) / 3,
  petite: TWO_PI / 3,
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

/** 해머 리프팅 레버. 핀(또는 시 타격 핀)이 꼬리를 들었다 놓는 그 타이밍의 순수 함수다. */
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
    const d = activeDriveOf(ctx);
    if (!d) return 0;
    return this.travel * liftLeverLift(d.schedule, this.gong, d.elapsed);
  }
}

/** 원심 거버너 스핀. */
export class GovernorSpinNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;

  constructor(o: { id: string; object?: THREE.Object3D }) {
    this.id = o.id;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const d = driveOf(ctx);
    return d ? governorSpin(d) : 0;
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

/** 야간 침묵 24시간 캠. 벽시계 구동 밀리초에서 하루 위상을 그대로 읽는다. */
export class NightSilenceCamNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  private readonly phase: number;

  constructor(o: { id: string; phase?: number; object?: THREE.Object3D }) {
    this.id = o.id;
    this.phase = o.phase ?? 0;
    this.object = o.object;
  }

  /** 구동 밀리초에서 읽은 하루 안의 시각(0~24). */
  static hourOfDay(epochMs: number): number {
    return modHours(epochMs / 3600000);
  }

  evaluate(ctx: EvalContext): number {
    const h = NightSilenceCamNode.hourOfDay(ctx.epochMs);
    return this.phase - (TWO_PI * h) / 24;
  }
}

/** 야간 침묵 감지 레버. 캠 계단을 짚어 두 자세를 오간다. */
export class NightSilenceLeverNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;

  constructor(o: { id: string; object?: THREE.Object3D }) {
    this.id = o.id;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    const h = NightSilenceCamNode.hourOfDay(ctx.epochMs);
    return NIGHT_LEVER_TRAVEL * nightSilenceLevel(h);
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
    epochMs: 0, out: new Map<string, number>(), state: this.proxyState,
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
      this.proxyCtx.epochMs = ctx.epochMs;
      return this.inner.evaluate(this.proxyCtx);
    }
    return 0;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 8. 배치 — 리피터 층(z 9.90~11.48)의 좌측 반원 + 우하단 시 타격 계열
// ────────────────────────────────────────────────────────────────────────────

/** 슬라이스는 P8a 리피터 층과 같은 8장을 그대로 쓴다. */
export const SON_SLICE = REP_SLICE;
export const SON_THICKNESS = REP_THICKNESS;
/**
 * 거버너 웨이트 전용 슬라이스(mm). 플라이 휠과 같은 평면에 두면 웨이트가 벌어지며 부딪히므로
 * 리피터 층 위로 한 장 더 올렸다. 윗면 11.66은 날짜 링 아랫면 11.9 아래다.
 */
export const SON_SLICE_TOP = 11.57;

/** 타격 트레인 기어 모듈(mm). */
export const SON_MODULE = 0.5;
/** 플라이(거버너) 증속단 모듈(mm). 잇수가 많아 작은 모듈을 쓴다. */
export const FLY_MODULE = 0.2;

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
  /** 야간 침묵 24시간 휠. */
  nightWheel: 24,
} as const;

const P_BARREL = new THREE.Vector2(-24, -10);
/** 축간거리 9.0 = (28 + 8) × 0.5 / 2. */
const P_INTERMEDIATE = polar(P_BARREL, ((SON_TEETH.barrelWheel + SON_TEETH.intermediatePinion) * SON_MODULE) / 2, 0);
/** 축간거리 8.0 = (24 + 8) × 0.5 / 2. 240° 방향이 좌하단 빈 구역이다. */
const P_DRUM = polar(P_INTERMEDIATE, ((SON_TEETH.intermediateWheel + SON_TEETH.drumPinion) * SON_MODULE) / 2, 240);
/** 축간거리 6.6 = (60 + 6) × 0.2 / 2. */
const P_FLY = polar(P_DRUM, ((SON_TEETH.drumFlyWheel + SON_TEETH.flyPinion) * FLY_MODULE) / 2, 0);
/** 축간거리 5.4 = (48 + 6) × 0.2 / 2. */
const P_GOVERNOR = polar(P_FLY, ((SON_TEETH.flyWheel + SON_TEETH.governorPinion) * FLY_MODULE) / 2, 40);

/** 핀 드럼 제원(mm). */
export const PIN_DRUM = {
  bodyRadius: 6.4,
  /** 핀 끝이 그리는 원. 리프팅 레버 꼬리가 이 원 안쪽으로 살짝 들어온다. */
  pinRadius: 7.0,
  /** 핀 굵기(반지름). z로도 이만큼 부풀므로 트랙 z를 잡을 때 함께 본다. */
  pinThickness: 0.16,
  bottomZ: 10.3,
  topZ: 11.08,
} as const;

/** 리프팅 레버 피벗이 드럼 중심에서 떨어진 거리(mm). */
export const LIFT_PIVOT_DISTANCE = 10.5;
/** 리프팅 레버 꼬리 길이(mm). 끝이 핀 원 안쪽 0.5mm까지 들어온다. */
export const LIFT_ARM = LIFT_PIVOT_DISTANCE - PIN_DRUM.pinRadius + 0.5;
/** 리프팅 레버가 핀에 완전히 들렸을 때의 각도(rad). */
export const LIFT_TRAVEL = 0.26;

/**
 * 멜로디 공 4개의 핀 트랙 z와 담당 레버 평면(mm).
 * 리피터 슬라이스가 아니라 드럼 본체 안에서 균등하게 나눈다 —
 * 가장 아래 트랙이 s2의 타격 트레인 중간 피니언(윗면 10.28) 위로 올라와야 하기 때문이다.
 */
export const LIFT_TRACK_Z: Readonly<Record<1 | 2 | 3 | 4, number>> = {
  1: 10.50, 2: 10.69, 3: 10.88, 4: 11.07,
};

/** 시 타격 핀 원 반지름(mm). 공유 개더링 팔레트 아버에 얹힌다. */
export const HOUR_PIN_RADIUS = 2.6;

/** 공유 시 개더링 팔레트 아버 = 리피터 시 팔레트 자리. */
const P_HOUR_PIN = REP_POS.hourPallet;
/** 시 리프팅 레버 꼬리 길이(mm)와 피벗. 핀 원 + 꼬리 길이만큼 떨어져 꼬리 끝이 핀에 닿는다. */
export const HOUR_LIFT_ARM = 3.5;
const P_HOUR_LIFT = polar(P_HOUR_PIN, HOUR_PIN_RADIUS + 3.0, 30);

/** 쿼터 트립 레버 피벗과 팔 길이. 서프라이즈 피스 스윕(6.9) 바로 밖에서 쿼터 아버를 짚는다. */
const P_QUARTER_TRIP = polar(REP_POS.quarterArbor, 9.9, 110);
export const QUARTER_TRIP_ARM = 3.0;
/** 소네리 랙 훅 피벗과 팔 길이. 공유 시 랙 부채꼴 바깥에 서서 톱니를 문다. */
const P_RACK_HOOK = polar(REP_POS.hourRack, RACK_SECTOR_RADIUS.hour + 1.2, 20);
export const RACK_HOOK_ARM = 2.0;

/** 모드 셀렉터 레버 피벗과 표시 캠. */
const P_MODE_LEVER = new THREE.Vector2(-28, -8);
export const MODE_CAM_RADIUS = 3.0;
export const MODE_LEVER_ARM = 2.6;
const P_MODE_CAM = polar(P_MODE_LEVER, MODE_CAM_RADIUS + MODE_LEVER_ARM - 0.1, 30);

/** 야간 침묵 24시간 휠·캠 아버와 감지 레버 피벗. */
const P_NIGHT = new THREE.Vector2(-20, 6);
const P_NIGHT_LEVER = polar(P_NIGHT, NIGHT_CAM_RADIUS.silent + NIGHT_LEVER_ARM, -90);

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

/** 리프팅 레버 피벗 좌표(공 번호별). */
export const LIFT_PIVOT: Readonly<Record<1 | 2 | 3 | 4, THREE.Vector2>> = {
  1: polar(P_DRUM, LIFT_PIVOT_DISTANCE, LIFT_CONTACT_DEG[1]),
  2: polar(P_DRUM, LIFT_PIVOT_DISTANCE, LIFT_CONTACT_DEG[2]),
  3: polar(P_DRUM, LIFT_PIVOT_DISTANCE, LIFT_CONTACT_DEG[3]),
  4: polar(P_DRUM, LIFT_PIVOT_DISTANCE, LIFT_CONTACT_DEG[4]),
};

// ────────────────────────────────────────────────────────────────────────────
// 9. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

function extrude(shape: THREE.Shape, thickness: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/**
 * 호를 absarc 대신 lineTo 연쇄로 직접 샘플링한다. Shape 안에서 Arc(Curve) 타입과 LineCurve가
 * 섞이면 ExtrudeGeometry의 캡 삼각분할(earcut)이 옆면 일부를 빠뜨려 비폐곡면이 되는 경우가 있다
 * (three.js 0.185, curveSegments가 일정 값 이상일 때) — 전부 LineCurve로 통일해 피한다.
 */
function arcLineTo(shape: THREE.Shape, cx: number, cy: number, r: number, a0: number, a1: number, segments = 12): void {
  for (let i = 0; i <= segments; i += 1) {
    const a = a0 + (a1 - a0) * (i / segments);
    shape.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
}

function boreHole(shape: THREE.Shape, radius: number): void {
  if (radius <= 0) return;
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius, 0, TWO_PI, true);
  shape.holes.push(hole);
}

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

  // 플랜지는 본체 z 범위 안쪽에 둔다 — 아래로 삐져나오면 s2의 트레인 중간 피니언과 만난다.
  for (const flange of [PIN_DRUM.bottomZ + 0.08, PIN_DRUM.topZ - 0.08]) {
    const disc = new THREE.CylinderGeometry(PIN_DRUM.bodyRadius, PIN_DRUM.bodyRadius, 0.16, 40);
    disc.rotateX(Math.PI / 2);
    disc.translate(0, 0, flange);
    parts.push(disc);
  }

  const pinLength = PIN_DRUM.pinRadius - PIN_DRUM.bodyRadius + 0.3;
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

/** 리프팅 레버: 피벗 허브에서 드럼 쪽으로 뻗은 꼬리 + 반대편 해머 연결 팔(로컬 +X가 드럼 방향). */
function liftLeverGeometry(arm: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-2.6, 0.24);
  s.lineTo(-0.5, 0.5);
  arcLineTo(s, 0, 0, 0.9, Math.PI / 2, -Math.PI / 2);
  s.lineTo(arm - 0.4, -0.3);
  s.lineTo(arm, -0.12);
  s.lineTo(arm, 0.2);
  s.lineTo(arm - 0.4, 0.34);
  s.lineTo(0, 0.55);
  s.lineTo(-2.6, -0.24);
  s.closePath();
  boreHole(s, 0.35);
  return extrude(s, thickness);
}

/** 계단이 두 개뿐인 야간 침묵 캠. 22:00~08:00 구간만 반지름이 크다. */
function nightCamGeometry(thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const samples = 240;
  for (let i = 0; i <= samples; i += 1) {
    // 캠 로컬 각도 a에 오는 시각. 캠은 -2π·h/24로 도므로 h = -a·24/2π다.
    const a = (i / samples) * TWO_PI;
    const hour = modHours((-a * 24) / TWO_PI);
    const r = nightSilenceAt(hour) ? NIGHT_CAM_RADIUS.silent : NIGHT_CAM_RADIUS.active;
    const x = r * Math.cos(a);
    const y = r * Math.sin(a);
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  boreHole(s, 0.6);
  return extrude(s, thickness);
}

/** 3위치 표시 캠. 120°마다 노치가 하나씩 있다. */
function modeCamGeometry(radius: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const samples = 120;
  for (let i = 0; i <= samples; i += 1) {
    const a = (i / samples) * TWO_PI;
    const notch = Math.cos(3 * a) > 0.86 ? 0.8 : 0;
    const r = radius - notch;
    const x = r * Math.cos(a);
    const y = r * Math.sin(a);
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  boreHole(s, 0.5);
  return extrude(s, thickness);
}

/** 피벗 허브 + 로컬 +X 방향 팔. */
function armGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const half = width / 2;
  s.moveTo(0, 0.95);
  arcLineTo(s, 0, 0, 0.95, Math.PI / 2, -Math.PI / 2);
  s.lineTo(length - half, -half);
  arcLineTo(s, length - half, 0, half, -Math.PI / 2, Math.PI / 2);
  s.closePath();
  boreHole(s, 0.35);
  return extrude(s, thickness);
}

/** 원심 웨이트 팔: 피벗에서 뻗어 끝에 추가 달린다(로컬 +X). */
function weightArmGeometry(arm: number, weightRadius: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.34);
  arcLineTo(s, 0, 0, 0.34, Math.PI / 2, -Math.PI / 2);
  s.lineTo(arm - weightRadius, -0.22);
  arcLineTo(s, arm - weightRadius, 0, weightRadius, -Math.PI / 2, Math.PI / 2);
  s.closePath();
  return extrude(s, thickness);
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
  nightWheel: THREE.Mesh;
  nightCam: THREE.Mesh;
  nightLever: THREE.Group;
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
  const barrelWheel = makeGear(SON_TEETH.barrelWheel, SON_MODULE, th, mats.wheel, 1.0, 4);
  barrelWheel.position.set(P_BARREL.x, P_BARREL.y, S.s2);
  group.add(barrelWheel);
  add('sonnerieBarrelWheel', barrelWheel, '타격 배럴 대기어',
    '타격 배럴 아버가 앞쪽 타격 층까지 올라와 물고 있는 28날 대기어다. 소네리·리피터가 공유하는 타격 동력의 출발점이다.',
    [-16, -8, 22]);

  const intermediate = new THREE.Group();
  const interWheel = makeGear(SON_TEETH.intermediateWheel, SON_MODULE, th, mats.wheel, 0.9);
  interWheel.position.z = S.s1 - S.s2;
  const interPinion = makeGear(SON_TEETH.intermediatePinion, SON_MODULE, th, mats.pinion, 0.6);
  // 이 톱니수·모듈·보어 조합에서 인벌류트 기어 캡 삼각분할이 비폐곡면을 만든다(희귀한 수치 우연 —
  // context-notes.md 참고). 단면 스텐실 캡 대상에서 제외한다.
  interPinion.userData.noStencilCap = true;
  intermediate.add(interWheel, interPinion);
  intermediate.position.set(P_INTERMEDIATE.x, P_INTERMEDIATE.y, S.s2);
  group.add(intermediate);
  add('sonnerieIntermediateWheel', intermediate, '타격 트레인 중간 휠',
    '대기어에 물리는 8날 피니언과 드럼으로 넘기는 24날 휠이 한 아버에 실린 중간 마디다. 배럴에서 핀 드럼까지 10.5배로 증속한다.',
    [-10, -8, 22]);

  const pinDrum = new THREE.Group();
  const drumBody = new THREE.Mesh(pinDrumGeometry(), mats.wheel);
  const drumPinion = makeGear(SON_TEETH.drumPinion, SON_MODULE, th, mats.pinion, 0.5);
  drumPinion.position.z = S.s1;
  pinDrum.add(drumBody, drumPinion);
  pinDrum.position.set(P_DRUM.x, P_DRUM.y, 0);
  group.add(pinDrum);
  add('sonneriePinDrum', pinDrum, '웨스트민스터 핀 드럼',
    '4쿼터 멜로디 40음이 그대로 핀으로 박힌 원통이다. 한 시간분 차임이 정확히 한 바퀴이고, 핀이 지나가며 해머 리프팅 레버 꼬리를 들었다 놓는다.',
    [-14, -20, 24]);

  const drumFlyWheel = makeGear(SON_TEETH.drumFlyWheel, FLY_MODULE, th, mats.wheel, 0.5, 4);
  drumFlyWheel.position.set(P_DRUM.x, P_DRUM.y, S.s7);
  group.add(drumFlyWheel);
  add('sonnerieDrumFlyWheel', drumFlyWheel, '드럼 플라이 구동 휠',
    '핀 드럼 아버 위쪽의 60날 휠이다. 여기서부터 거버너까지 80배로 증속해 타격 속도를 잡는다.',
    [-14, -22, 26]);

  const flyIntermediate = new THREE.Group();
  const flyPinion = makeGear(SON_TEETH.flyPinion, FLY_MODULE, th, mats.pinion, 0.3);
  const flyWheel = makeGear(SON_TEETH.flyWheel, FLY_MODULE, th, mats.wheel, 0.4, 4);
  flyWheel.position.z = S.s8 - S.s7;
  flyIntermediate.add(flyPinion, flyWheel);
  flyIntermediate.position.set(P_FLY.x, P_FLY.y, S.s7);
  group.add(flyIntermediate);
  add('sonnerieFlyIntermediate', flyIntermediate, '플라이 증속 휠',
    '드럼 플라이 구동 휠에 물리는 6날 피니언과 거버너로 넘기는 48날 휠이 한 아버에 실린 증속 마디다.',
    [-8, -22, 26]);

  // ── 원심 거버너 ──────────────────────────────────────────────────────────
  const governor = new THREE.Group();
  const governorPinion = makeGear(SON_TEETH.governorPinion, FLY_MODULE, th, mats.pinion, 0.3);
  governorPinion.position.z = S.s8 - SON_SLICE_TOP;
  const governorHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, SON_SLICE_TOP - S.s8, 12), mats.pinion,
  );
  governorHub.rotation.x = Math.PI / 2;
  governorHub.position.z = (S.s8 - SON_SLICE_TOP) / 2;
  governor.add(governorPinion, governorHub);
  const governorWeights: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  governorWeights.forEach((pivot, i) => {
    const dir = i === 0 ? 0 : Math.PI;
    pivot.position.set(GOVERNOR_PIVOT_R * Math.cos(dir), GOVERNOR_PIVOT_R * Math.sin(dir), 0);
    const holder = new THREE.Group();
    holder.rotation.z = dir;
    const arm = new THREE.Mesh(weightArmGeometry(GOVERNOR_ARM, 0.55, th), mats.leverSteel);
    holder.add(arm);
    pivot.add(holder);
    governor.add(pivot);
  });
  governor.position.set(P_GOVERNOR.x, P_GOVERNOR.y, SON_SLICE_TOP);
  group.add(governor);
  add('sonnerieGovernor', governor, '원심 거버너',
    '타격 속도를 일정하게 붙잡는 원심 조속기다. 타격이 시작되면 회전이 붙으면서 웨이트 2개가 원심력으로 벌어져 공기 저항으로 속도를 잡는다.',
    [-4, -20, 28]);

  // ── 해머 리프팅 레버 5개 ─────────────────────────────────────────────────
  const liftLevers: THREE.Group[] = [];
  for (const gong of MELODY_GONGS) {
    const pivot = LIFT_PIVOT[gong];
    // 꼬리가 드럼 중심을 향하는 자세가 쉬는 자세다.
    const p = makePivot(pivot, LIFT_TRACK_Z[gong], angleBetween(pivot, P_DRUM));
    const lever = new THREE.Mesh(liftLeverGeometry(LIFT_ARM, th), mats.leverSteel);
    // 허브 반원 + 보어 홀 조합이 비폐곡면이라(context-notes.md 참고) 단면 스텐실 캡 대상에서 제외한다.
    lever.userData.noStencilCap = true;
    p.driven.add(lever);
    group.add(p.mount);
    liftLevers.push(p.driven);
    add(`sonnerieLiftLever${gong}`, p.mount, `${gong}번 공 리프팅 레버`,
      `핀 드럼 ${gong}번 트랙의 핀이 꼬리를 들어 올렸다가 놓는 레버다. 놓이는 순간 해머가 낙하해 ${gong}번 공을 때린다.`,
      [-6 + gong * 2, -14, 24]);
  }

  const hourStrikePin = new THREE.Mesh(
    armGeometry(HOUR_PIN_RADIUS, 0.7, th), mats.leverSteel,
  );
  // 허브 반원 + 보어 홀 조합이 비폐곡면이라(context-notes.md 참고) 단면 스텐실 캡 대상에서 제외한다.
  hourStrikePin.userData.noStencilCap = true;
  hourStrikePin.position.set(P_HOUR_PIN.x, P_HOUR_PIN.y, S.s5);
  group.add(hourStrikePin);
  add('sonnerieHourStrikePin', hourStrikePin, '시 타격 핀',
    '시 랙을 회수하는 개더링 팔레트 아버에 함께 실린 핀이다. 팔레트가 한 바퀴 돌 때마다(= 톱니 하나 회수) 최저음 해머를 한 번 들었다 놓는다.',
    [26, -18, 22]);

  const hourLift = makePivot(P_HOUR_LIFT, S.s5, angleBetween(P_HOUR_LIFT, P_HOUR_PIN));
  const hourLever = new THREE.Mesh(liftLeverGeometry(HOUR_LIFT_ARM, th), mats.leverSteel);
  // 허브 반원 + 보어 홀 조합이 비폐곡면이라(context-notes.md 참고) 단면 스텐실 캡 대상에서 제외한다.
  hourLever.userData.noStencilCap = true;
  hourLift.driven.add(hourLever);
  group.add(hourLift.mount);
  add('sonnerieHourLiftLever', hourLift.mount, '최저음 리프팅 레버',
    '시 타격 핀이 들었다 놓는 레버다. 시각 타종 한 번마다 최저음(0번) 해머를 낙하시킨다.',
    [30, -14, 22]);

  // ── 소네리 랙 트립 계열 ──────────────────────────────────────────────────
  const quarterTrip = makePivot(P_QUARTER_TRIP, S.s7, angleBetween(P_QUARTER_TRIP, REP_POS.quarterArbor));
  const quarterTripArm = new THREE.Mesh(armGeometry(QUARTER_TRIP_ARM, 0.8, th), mats.leverSteel);
  // 허브 반원 + 보어 홀 조합이 비폐곡면이라(context-notes.md 참고) 단면 스텐실 캡 대상에서 제외한다.
  quarterTripArm.userData.noStencilCap = true;
  quarterTrip.driven.add(quarterTripArm);
  group.add(quarterTrip.mount);
  add('sonnerieQuarterTrip', quarterTrip.mount, '쿼터 트립 레버',
    '쿼터 아버가 15분마다 밀어 올리는 소네리 전용 트립 레버다. 여기서 타격 트레인이 풀려 핀 드럼과 거버너가 돌기 시작한다.',
    [8, -6, 26]);

  const rackHook = makePivot(P_RACK_HOOK, S.s7, angleBetween(P_RACK_HOOK, REP_POS.hourRack));
  const rackHookArm = new THREE.Mesh(armGeometry(RACK_HOOK_ARM, 0.7, th), mats.leverSteel);
  // 허브 반원 + 보어 홀 조합이 비폐곡면이라(context-notes.md 참고) 단면 스텐실 캡 대상에서 제외한다.
  rackHookArm.userData.noStencilCap = true;
  rackHook.driven.add(rackHookArm);
  group.add(rackHook.mount);
  add('sonnerieRackHook', rackHook.mount, '소네리 랙 훅',
    '멜로디가 끝나면 시 랙을 놓아 시각 타종을 시작시키는 훅이다. 시 랙 자체는 미닛 리피터와 공유한다.',
    [30, -2, 26]);

  // ── 모드 셀렉터 ──────────────────────────────────────────────────────────
  const modeLever = makePivot(P_MODE_LEVER, S.s8, angleBetween(P_MODE_LEVER, P_MODE_CAM));
  const modeLeverArm = new THREE.Mesh(armGeometry(MODE_LEVER_ARM, 0.9, th), mats.leverSteel);
  // 허브 반원 + 보어 홀 조합이 비폐곡면이라(context-notes.md 참고) 단면 스텐실 캡 대상에서 제외한다.
  modeLeverArm.userData.noStencilCap = true;
  modeLever.driven.add(modeLeverArm);
  group.add(modeLever.mount);
  add('sonnerieModeLever', modeLever.mount, '소네리 모드 셀렉터 레버',
    '그랑 소네리 / 쁘띠 소네리 / 침묵 3위치를 오가는 셀렉터 레버다. 패널의 소네리 모드와 같은 상태를 가리킨다.',
    [-30, -12, 28]);

  const modeCam = new THREE.Mesh(modeCamGeometry(3.0, th), mats.polishedSteel);
  modeCam.position.set(P_MODE_CAM.x, P_MODE_CAM.y, S.s8);
  group.add(modeCam);
  add('sonnerieModeCam', modeCam, '소네리 모드 표시 캠',
    '셀렉터가 돌리는 3노치 캠이다. 노치 위치가 앞면 다이얼의 GS·PS·침묵 표시를 결정한다.',
    [-26, -6, 28]);

  // ── 야간 침묵 캠 ─────────────────────────────────────────────────────────
  const nightWheel = makeGear(SON_TEETH.nightWheel, SON_MODULE, th, mats.wheel, 0.7, 4);
  nightWheel.position.set(P_NIGHT.x, P_NIGHT.y, S.s2);
  group.add(nightWheel);
  add('sonnerieNightWheel', nightWheel, '야간 침묵 24시간 휠',
    '모션 웍스 아워 휠에서 2:1로 내려받아 하루에 한 바퀴 도는 24날 휠이다. 오전/오후 위상은 조립할 때 손으로 맞춘다.',
    [-24, 10, 22]);

  const nightCam = new THREE.Mesh(nightCamGeometry(th), mats.polishedSteel);
  nightCam.position.set(P_NIGHT.x, P_NIGHT.y, S.s1);
  group.add(nightCam);
  add('sonnerieNightCam', nightCam, '야간 침묵 캠',
    '22시부터 8시까지 10시간 구간만 반지름이 큰 24시간 캠이다. 이 구간에서 감지 레버가 밀려 올라가 자동 타격을 막는다.',
    [-24, 12, 20]);

  const nightLever = makePivot(P_NIGHT_LEVER, S.s1, angleBetween(P_NIGHT_LEVER, P_NIGHT));
  const nightLeverArm = new THREE.Mesh(armGeometry(NIGHT_LEVER_ARM, 0.8, th), mats.leverSteel);
  // 허브 반원 + 보어 홀 조합이 비폐곡면이라(context-notes.md 참고) 단면 스텐실 캡 대상에서 제외한다.
  nightLeverArm.userData.noStencilCap = true;
  nightLever.driven.add(nightLeverArm);
  group.add(nightLever.mount);
  add('sonnerieNightLever', nightLever.mount, '야간 침묵 감지 레버',
    '야간 침묵 캠 계단을 짚는 레버다. 캠이 높은 쪽을 내밀면 젖혀져 소네리 릴리즈를 붙잡는다.',
    [-26, -6, 20]);

  const hardware: HardwareSpec[] = [
    // 회전 아버 7개(타격 트레인 3 + 플라이·거버너 + 야간 캠 계열 2)와 상하 보석.
    ...arborJewels(
      {
        sonnerieBarrelWheel: P_BARREL, sonnerieIntermediateWheel: P_INTERMEDIATE, sonneriePinDrum: P_DRUM,
        sonnerieFlyIntermediate: P_FLY, sonnerieGovernor: P_GOVERNOR,
        sonnerieModeCam: P_MODE_CAM, sonnerieNightWheel: P_NIGHT,
      },
      S.s1 + th, SON_SLICE_TOP - th,
    ),
    // 리프팅 레버 4개·시 리프팅 레버·쿼터 트립·랙 훅·모드/야간 레버 피벗 고정 나사.
    ...pivotScrews(
      parts,
      ['sonnerieLiftLever1', 'sonnerieLiftLever2', 'sonnerieLiftLever3', 'sonnerieLiftLever4',
        'sonnerieHourLiftLever', 'sonnerieQuarterTrip', 'sonnerieRackHook',
        'sonnerieModeLever', 'sonnerieNightLever'],
      th / 2,
    ),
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
    nightWheel, nightCam,
    nightLever: nightLever.driven,
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 11. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 24시간 휠 위상. 캠 계단 경계가 정확히 22:00·08:00에 오도록 0으로 둔다. */
const NIGHT_PHASE = 0;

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

  // 거버너는 트레인 끝이지만 회전을 눈에 보이게 하려고 구동 상태에서 직접 낸다.
  graph.add(new GovernorSpinNode({ id: ids.governor, object: handle.governor }));
  graph.add(new GovernorWeightNode({ id: ids.governorWeightA, sign: 1, object: handle.governorWeights[0] }));
  graph.add(new GovernorWeightNode({ id: ids.governorWeightB, sign: -1, object: handle.governorWeights[1] }));

  const liftIds = [ids.lift1, ids.lift2, ids.lift3, ids.lift4] as const;
  MELODY_GONGS.forEach((gong, i) => {
    graph.add(new LiftingLeverNode({
      id: liftIds[i], gong, travel: LIFT_TRAVEL, object: handle.liftLevers[i],
    }));
  });
  graph.add(new LiftingLeverNode({
    id: ids.hourLift, gong: 0, travel: LIFT_TRAVEL, object: handle.hourLiftLever,
  }));
  // 시 타격 핀은 공유 개더링 팔레트와 동축이라 팔레트 회전을 그대로 받는다.
  graph.add(new GearNode({
    id: ids.hourStrikePin,
    driverId: REP_IDS.hourPallet,
    driverTeeth: 1,
    teeth: 1,
    coaxial: true,
    object: handle.hourStrikePin,
  }));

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

  graph.add(new NightSilenceCamNode({ id: ids.nightCam, phase: NIGHT_PHASE, object: handle.nightCam }));
  graph.add(new GearNode({
    id: ids.nightWheel,
    driverId: ids.nightCam,
    driverTeeth: t.nightWheel,
    teeth: t.nightWheel,
    coaxial: true,
    object: handle.nightWheel,
  }));
  graph.add(new NightSilenceLeverNode({ id: ids.nightLever, object: handle.nightLever }));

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
  return a >= NIGHT_LEVER_TRAVEL / 2;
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
