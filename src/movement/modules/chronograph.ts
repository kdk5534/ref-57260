// 하트캠·수평 클러치·집게·아이솔레이터·역행 랙으로 이루어진 라트라팡트 크로노그래프 기구 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry, gearInfo, toothOutline } from '../../geometry/involuteGear';
import {
  createFlatPartGeometry, armGeometry, camGeometry, fingerGeometry, starWheelGeometry,
  PIVOT_EYE_RADIUS, PIVOT_HOLE_RADIUS,
} from '../../geometry/flatPart';
import {
  MechanismGraph, GearNode, CamFollowerNode, StateLeverNode, smoothStep, followerEnvelopeProfile,
  requireInput, type CamProfile, type EvalContext, type MechanismNode, type OutputChannel,
} from '../graph';
import { JumperLeverNode } from './perpetualCalendar';
import type { PartEntry } from '../assembly';
import type { Chronograph } from '../../core/chronograph';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import { jewelSeatZ } from '../hardware';
import {
  arborJewels, arborBore, pivotScrews, studAxles, studScrews, BACK_PLATE_INNER_Z, BRIDGE_FACES, type HardwareSpec,
} from './hardware';

const TWO_PI = Math.PI * 2;
const DEG2RAD = Math.PI / 180;

/** 각도를 [0, 2π)로 감는다. */
function wrap2pi(a: number): number {
  return ((a % TWO_PI) + TWO_PI) % TWO_PI;
}

/** 각도를 (-π, π]로 감는다. 하트캠 최단 경로 판정에 쓴다. */
export function wrapPi(a: number): number {
  const w = wrap2pi(a);
  return w > Math.PI ? w - TWO_PI : w;
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

// ────────────────────────────────────────────────────────────────────────────
// 1. 상태 모델 — core/chronograph.ts 상태 + 전환 시각
// ────────────────────────────────────────────────────────────────────────────

/**
 * 기구가 보는 크로노그래프 상태.
 * split은 "라트라팡트 집게가 물린 상태"라 실물에서는 running과 겹치지만,
 * 컬럼 휠 3개가 만드는 레버 조합은 네 가지뿐이라 하나의 열거로 다룬다.
 */
export type ChronoPhase = 'idle' | 'running' | 'split' | 'stopped';

/**
 * 기구 구동에 필요한 전부. 모든 기하 함수는 이 구조체와 시간의 순수 함수다
 * (내부 적분 없음 — 같은 상태를 넣으면 항상 같은 각도가 나온다).
 * 시간축은 렌더 경과초(`elapsedSeconds`)로, core의 `tick(dt)`과 같은 dt를 쌓은 값이다.
 */
export interface ChronoDriveState {
  phase: ChronoPhase;
  /** 직전 상태. 레버 전환 이징의 출발점이다. */
  prevPhase: ChronoPhase;
  /** 현재 상태로 넘어온 시각(초). */
  phaseSince: number;
  /** 지금 시각(초). */
  now: number;
  /** 크로노 경과초. core Chronograph.elapsedSeconds. */
  elapsed: number;
  /** 스플릿 바늘 경과초. 집게가 물린 동안 고정된다. */
  splitElapsed: number;
  /** 리셋(귀령) 시작 시각(초). 진행 중이 아니면 -Infinity. */
  resetAt: number;
  /** 리셋 직전 크로노 경과초. 하트캠 복귀의 출발점이다. */
  resetFrom: number;
  /** 리셋 직전 스플릿 경과초. */
  resetSplitFrom: number;
  /** 스플릿 해제 시각(초). 진행 중이 아니면 -Infinity. */
  catchUpAt: number;
  /** 해제 직전 스플릿 경과초. 캐치업의 출발점이다. */
  catchUpFrom: number;
}

/** 리셋 해머가 하트캠을 눌러 0점까지 밀어붙이는 시간(초). */
export const RESET_SECONDS = 0.2;
/** 스플릿 해제 후 롤러가 하트캠을 타고 메인 바늘을 따라잡는 시간(초). */
export const CATCH_UP_SECONDS = 0.3;
/** 컬럼 휠 이 위로 레버 발이 올라타는 전환 시간(초). */
export const LEVER_SECONDS = 0.1;
/** 카운터 이송 핑거가 스타를 한 칸 미는 데 걸리는 시간(초). */
export const COUNTER_JUMP_SECONDS = 0.12;

/** 그래프 state에서 이 구조체를 찾는 키. */
export const CHRONO_STATE_KEY = 'chrono';

export function initialChronoState(): ChronoDriveState {
  return {
    phase: 'idle', prevPhase: 'idle', phaseSince: 0, now: 0,
    elapsed: 0, splitElapsed: 0,
    resetAt: Number.NEGATIVE_INFINITY, resetFrom: 0, resetSplitFrom: 0,
    catchUpAt: Number.NEGATIVE_INFINITY, catchUpFrom: 0,
  };
}

/** core 상태에서 기구가 보는 phase를 정한다. */
export function phaseOf(chrono: Chronograph): ChronoPhase {
  if (chrono.splitLocked) return 'split';
  if (chrono.running) return 'running';
  return chrono.elapsedSeconds > 0 ? 'stopped' : 'idle';
}

/**
 * core Chronograph를 관찰해 ChronoDriveState를 만든다.
 * 전환 시각은 컬럼 휠 누적 각도의 변화로 잡는다 — start/stop/split/reset이 각각
 * 자기 컬럼 휠을 한 칸 돌리므로 조작을 놓치지 않는다.
 * 여기서만 프레임 간 상태를 들고, 아래의 기하 함수는 전부 순수 함수다.
 */
export class ChronoMechanismDriver {
  private state: ChronoDriveState = initialChronoState();
  /** 집게가 물린 순간의 크로노 경과초(스플릿 바늘이 멈춘 값). */
  private lockedSplitElapsed = 0;
  private prev: {
    columns: readonly [number, number, number];
    elapsed: number;
    splitElapsed: number;
    phase: ChronoPhase;
  } | null = null;

  get current(): ChronoDriveState {
    return this.state;
  }

  sample(chrono: Chronograph, now: number): ChronoDriveState {
    const columns = chrono.columnWheelAngles;
    const phase = phaseOf(chrono);
    const s = this.state;
    const prev = this.prev;

    let resetAt = s.resetAt;
    let resetFrom = s.resetFrom;
    let resetSplitFrom = s.resetSplitFrom;
    let catchUpAt = s.catchUpAt;
    let catchUpFrom = s.catchUpFrom;
    // core는 스플릿 경과초를 노출하지 않으므로 집게가 물린 순간의 경과초를 여기서 붙잡는다
    // (core의 split()도 그 순간 값을 그대로 얼려 두므로 값이 정확히 일치한다).
    let lockedSplit = this.lockedSplitElapsed;

    if (prev) {
      if (columns[1] !== prev.columns[1]) {
        if (chrono.splitLocked) {
          // core는 split() 호출 순간의 경과초를 얼려 둔다. 그 사이 프레임이 한 번 더
          // 진행했을 수 있으므로 splitSecond(=고정값 mod 60)로 정확한 값을 되찾는다.
          const behind = ((chrono.elapsedSeconds - chrono.splitSecond) % 60 + 60) % 60;
          lockedSplit = chrono.elapsedSeconds - behind;
        } else {
          // 집게 해제: 해제 직전의 고정 값에서 출발해 메인 바늘을 따라잡는다.
          catchUpAt = now;
          catchUpFrom = prev.splitElapsed;
        }
      }
      if (columns[2] !== prev.columns[2]) {
        // 귀령: 해머가 세 하트캠을 동시에 누른다. 캐치업 중이었다면 무효가 된다.
        resetAt = now;
        resetFrom = prev.elapsed;
        resetSplitFrom = prev.splitElapsed;
        catchUpAt = Number.NEGATIVE_INFINITY;
        lockedSplit = 0;
      }
    }
    this.lockedSplitElapsed = lockedSplit;

    const changed = !prev || prev.phase !== phase;
    this.state = {
      phase,
      prevPhase: changed ? (prev ? prev.phase : phase) : s.prevPhase,
      phaseSince: changed ? now : s.phaseSince,
      now,
      elapsed: chrono.elapsedSeconds,
      splitElapsed: chrono.splitLocked ? lockedSplit : chrono.elapsedSeconds,
      resetAt,
      resetFrom,
      resetSplitFrom,
      catchUpAt,
      catchUpFrom,
    };
    this.prev = {
      columns,
      elapsed: chrono.elapsedSeconds,
      splitElapsed: this.state.splitElapsed,
      phase,
    };
    return this.state;
  }
}

/** 그래프에 넘길 state 객체. StateLeverNode가 문자열 키로 읽을 수 있게 phase를 펼쳐 둔다. */
export function chronoGraphState(s: ChronoDriveState): Record<string, unknown> {
  return { [CHRONO_STATE_KEY]: s, phase: s.phase, prevPhase: s.prevPhase };
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 하트캠 — 어느 각도에서 눌려도 0점으로 돌아가는 아르키메데스 나선 쌍
// ────────────────────────────────────────────────────────────────────────────

/** 하트캠 최소 반지름(0점, mm). */
export const HEART_MIN_R = 1.5;
/** 하트캠 최대 반지름(노치 반대편, mm). */
export const HEART_MAX_R = 4.0;

/**
 * 하트캠 극좌표 프로파일.
 * φ=0에서 최소, φ=±π에서 최대인 나선 두 가닥이라 해머가 평평한 면으로 누르면
 * 접선력이 항상 φ=0 쪽을 향한다 — 이것이 "어느 각도에서든 0점 복귀"의 원리다.
 * 지오메트리와 팔로워(스플릿 롤러 레버)가 같은 함수를 쓴다.
 */
export const heartCamProfile: CamProfile = (phi) =>
  HEART_MIN_R + (HEART_MAX_R - HEART_MIN_R) * (Math.abs(wrapPi(phi)) / Math.PI);

/**
 * 해머가 눌렀을 때 하트캠이 0점까지 도는 회전량(rad).
 * 나선의 기울기 부호가 φ=0을 기준으로 갈리므로 항상 |값| ≤ π인 최단 경로가 된다
 * (정확히 π인 지점은 해머 날이 노치 꼭대기에 얹히는 불안정 평형이라 실물에서도 방향이 정해지지 않는다).
 */
export function heartResetDelta(angle: number): number {
  return -wrapPi(angle);
}

/** 리셋 진행도 u(0~1)에서의 하트캠 각도. u=1이면 0점(2π 배수)이다. */
export function heartResetAngle(from: number, u: number): number {
  return from + heartResetDelta(from) * smoothStep(clamp01(u));
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 기구 각도 — 전부 (상태, 시간)의 순수 함수
// ────────────────────────────────────────────────────────────────────────────

/** 경과초 → 크로노 센터 휠 각도(rad). 1분에 시계 방향 한 바퀴. */
export function elapsedToWheelAngle(seconds: number): number {
  return -TWO_PI * (seconds / 60);
}

/** 리셋 애니메이션 진행도. 진행 중이 아니면 null. */
export function resetProgress(s: ChronoDriveState): number | null {
  if (!Number.isFinite(s.resetAt)) return null;
  const t = (s.now - s.resetAt) / RESET_SECONDS;
  return t >= 0 && t < 1 ? t : null;
}

/** 스플릿 캐치업 진행도. 진행 중이 아니면 null. */
export function catchUpProgress(s: ChronoDriveState): number | null {
  if (!Number.isFinite(s.catchUpAt)) return null;
  const t = (s.now - s.catchUpAt) / CATCH_UP_SECONDS;
  return t >= 0 && t < 1 ? t : null;
}

/** target을 2π 배수만큼 옮겨 (from-2π, from] 구간에 넣는다. 캐치업은 항상 진행 방향(-)이다. */
export function nearestBehind(target: number, from: number): number {
  const d = wrap2pi(target - from);
  const back = d - TWO_PI;
  return from + (Math.abs(back + TWO_PI) < 1e-9 ? 0 : back);
}

/** 크로노 센터 휠 각도(rad). 리셋 중에는 하트캠 최단 경로를 따른다. */
export function chronoWheelAngle(s: ChronoDriveState): number {
  const u = resetProgress(s);
  if (u !== null) return heartResetAngle(elapsedToWheelAngle(s.resetFrom), u);
  return elapsedToWheelAngle(s.elapsed);
}

/**
 * 스플릿 휠 각도(rad).
 * 집게가 물린 동안은 고정, 해제 뒤에는 롤러가 하트캠을 타고 메인 바늘 위상으로 수렴한다.
 * 목표 각도는 "현재 크로노 휠 각도와 같은 위상 중 뒤쪽으로 가장 가까운 것"이라
 * 몇 분을 물고 있었든 캐치업 회전은 한 바퀴를 넘지 않는다(실물과 같다).
 */
export function splitWheelAngle(s: ChronoDriveState): number {
  const r = resetProgress(s);
  if (r !== null) return heartResetAngle(elapsedToWheelAngle(s.resetSplitFrom), r);
  const c = catchUpProgress(s);
  if (c !== null) {
    const from = elapsedToWheelAngle(s.catchUpFrom);
    const target = nearestBehind(chronoWheelAngle(s), from);
    return from + (target - from) * smoothStep(c);
  }
  return elapsedToWheelAngle(s.splitElapsed);
}

/**
 * 카운터 스타의 연속 스텝 위치. 정수부가 표시 칸이고,
 * 스텝 경계 직전 jumpSeconds 구간에서 이송 핑거가 한 칸을 밀어 넘긴다.
 */
export function counterProgress(
  seconds: number, secondsPerStep: number, jumpSeconds = COUNTER_JUMP_SECONDS,
): number {
  const raw = seconds / secondsPerStep;
  const idx = Math.floor(raw);
  const frac = raw - idx;
  const w = jumpSeconds / secondsPerStep;
  const start = 1 - w;
  if (w <= 0 || frac <= start) return idx;
  return idx + smoothStep((frac - start) / w);
}

/** 카운터 스타 각도(rad). 리셋 중에는 자기 하트캠의 최단 경로를 따른다. */
export function counterAngle(
  s: ChronoDriveState, secondsPerStep: number, teeth: number,
): number {
  const step = TWO_PI / teeth;
  const u = resetProgress(s);
  if (u !== null) return heartResetAngle(-step * counterProgress(s.resetFrom, secondsPerStep), u);
  return -step * counterProgress(s.elapsed, secondsPerStep);
}

/** 역행 랙 감속비(섹터 잇수 / 피니언 잇수). 크로노 휠 1회전이 랙 90°가 된다. */
export const RACK_REDUCTION = 4;
/** 역행 랙 부채꼴 각(rad). */
export const RACK_SWEEP = TWO_PI / RACK_REDUCTION;

/**
 * 크로노(또는 스플릿) 휠 각도 → 역행 랙 각도(rad, 0 ~ RACK_SWEEP).
 * 60초 경계에서 랙이 스프링에 끌려 0으로 순간 복귀(플라이백)한다.
 */
export function rackAngle(wheelAngle: number): number {
  return (wrap2pi(-wheelAngle) / TWO_PI) * RACK_SWEEP;
}

/** 더블 역행 스케일 시작각(시계 각도, 도). 앞면 다이얼의 두 부채꼴과 같은 값이다. */
export const RETRO_MAIN_START_DEG = 135;
export const RETRO_SPLIT_START_DEG = 315;
/** 부채꼴 폭(도). RACK_SWEEP과 같아야 한다. */
export const RETRO_SPAN_DEG = 90;

/** 랙 각도 → 다이얼 역행 바늘 회전각(rotation.z). */
export function retroHandAngle(rack: number, startDeg: number): number {
  return -(startDeg * DEG2RAD) - rack;
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 레버 각도 표 — 컬럼 휠 상태가 정하는 실물 논리
// ────────────────────────────────────────────────────────────────────────────

/** 클러치 캐리어: 물림 각(수평 클러치가 크로노 센터 휠과 맞물린 상태). */
export const CLUTCH_ENGAGED = 0;
/**
 * 클러치 캐리어: 이탈 각(레버 기준 시계로 열어 빠진 상태). Q8d에서 −10° → −5°로 줄였다 — 발까지 14.4mm인 긴 팔이라
 * 10°면 발이 2.5mm 넘게 쓸려 메인 랙 아버나 브레이크 피벗 나사 머리를 지났다.
 */
export const CLUTCH_DISENGAGED = -5 * DEG2RAD;
/** 브레이크: 물림/해제. */
export const BRAKE_ON = 0;
export const BRAKE_OFF = -7 * DEG2RAD;
/** 집게: 벌림/뭄. */
export const CLAMP_OPEN = 0;
export const CLAMP_CLOSED = 6 * DEG2RAD;
/** 아이솔레이터: 대기/작동(집게 링크를 들어 스플릿 휠 마찰을 끊는다). */
export const ISOLATOR_IDLE = 0;
export const ISOLATOR_ACTIVE = -8 * DEG2RAD;
/** 리셋 해머: 대기/압착. */
export const HAMMER_REST = 0;
export const HAMMER_PRESS = 9 * DEG2RAD;

/** 상태 → 클러치 캐리어 각. running/split에서만 물린다. */
export const CLUTCH_ANGLES: Readonly<Record<ChronoPhase, number>> = {
  idle: CLUTCH_DISENGAGED,
  running: CLUTCH_ENGAGED,
  split: CLUTCH_ENGAGED,
  stopped: CLUTCH_DISENGAGED,
};
/** 상태 → 브레이크 각. 클러치와 정확히 반대다(물린 채로 잠기면 트레인이 멈춘다). */
export const BRAKE_ANGLES: Readonly<Record<ChronoPhase, number>> = {
  idle: BRAKE_ON,
  running: BRAKE_OFF,
  split: BRAKE_OFF,
  stopped: BRAKE_ON,
};
/** 상태 → 집게 각. split에서만 스플릿 휠을 문다. */
export const CLAMP_ANGLES: Readonly<Record<ChronoPhase, number>> = {
  idle: CLAMP_OPEN,
  running: CLAMP_OPEN,
  split: CLAMP_CLOSED,
  stopped: CLAMP_OPEN,
};
/** 상태 → 아이솔레이터 각. 집게가 물릴 때 함께 작동해 스플릿 휠을 크로노 휠에서 떼어 놓는다. */
export const ISOLATOR_ANGLES: Readonly<Record<ChronoPhase, number>> = {
  idle: ISOLATOR_IDLE,
  running: ISOLATOR_IDLE,
  split: ISOLATOR_ACTIVE,
  stopped: ISOLATOR_IDLE,
};

/** 리셋 해머 각도. 귀령 컬럼 휠이 해머를 놓아 주는 0.2초 동안만 하트캠을 누른다. */
export function hammerAngle(s: ChronoDriveState): number {
  const u = resetProgress(s);
  if (u === null) return HAMMER_REST;
  return HAMMER_REST + (HAMMER_PRESS - HAMMER_REST) * Math.sin(Math.PI * u);
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 노드
// ────────────────────────────────────────────────────────────────────────────

function driveState(ctx: EvalContext, nodeId: string): ChronoDriveState {
  const s = ctx.state[CHRONO_STATE_KEY] as ChronoDriveState | undefined;
  if (!s) throw new Error(`chronograph: 노드 '${nodeId}'가 읽을 state.${CHRONO_STATE_KEY}가 없다`);
  return s;
}

interface StateDrivenOptions {
  id: string;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

/** 상태에서 직접 각도를 만드는 노드의 공통 뼈대(선행 노드 없음). */
abstract class StateDrivenNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;

  constructor(o: StateDrivenOptions) {
    this.id = o.id;
    this.object = o.object;
    this.channel = o.channel;
  }

  abstract angle(s: ChronoDriveState): number;

  evaluate(ctx: EvalContext): number {
    return this.angle(driveState(ctx, this.id));
  }
}

/** 크로노 센터 휠. 클러치가 물린 동안 초 트레인을 따라 돌고, 리셋 때 하트캠으로 0점 복귀한다. */
export class ChronoWheelNode extends StateDrivenNode {
  angle(s: ChronoDriveState): number {
    return chronoWheelAngle(s);
  }
}

/** 스플릿 휠. 집게에 물리면 정지하고, 풀리면 하트캠 롤러가 메인 위상으로 끌어온다. */
export class SplitWheelNode extends StateDrivenNode {
  angle(s: ChronoDriveState): number {
    return splitWheelAngle(s);
  }
}

/** 분·시 카운터 스타. 이송 핑거가 한 칸씩 밀고 리셋 때 하트캠으로 0점 복귀한다. */
export class ChronoCounterNode extends StateDrivenNode {
  readonly secondsPerStep: number;
  readonly teeth: number;

  constructor(o: StateDrivenOptions & { secondsPerStep: number; teeth: number }) {
    super(o);
    this.secondsPerStep = o.secondsPerStep;
    this.teeth = o.teeth;
  }

  angle(s: ChronoDriveState): number {
    return counterAngle(s, this.secondsPerStep, this.teeth);
  }
}

/** 리셋 해머. */
export class ChronoHammerNode extends StateDrivenNode {
  angle(s: ChronoDriveState): number {
    return hammerAngle(s);
  }
}

export interface ChronoLeverOptions extends StateDrivenOptions {
  /** 상태별 각도 표. */
  angles: Readonly<Record<ChronoPhase, number>>;
}

/**
 * 컬럼 휠 상태 → 레버 각도. 매핑 자체는 StateLeverNode 두 개(현재/직전 상태)가 하고,
 * 이 노드는 전환 시각 기준으로 둘을 이징해 이어 붙인다(컬럼 이 위로 발이 올라타는 짧은 시간).
 */
export class ChronoLeverNode extends StateDrivenNode {
  private readonly to: StateLeverNode;
  private readonly from: StateLeverNode;

  constructor(o: ChronoLeverOptions) {
    super(o);
    this.to = new StateLeverNode({ id: `${o.id}:to`, key: 'phase', angles: o.angles });
    this.from = new StateLeverNode({ id: `${o.id}:from`, key: 'prevPhase', angles: o.angles });
  }

  override evaluate(ctx: EvalContext): number {
    const s = driveState(ctx, this.id);
    const to = this.to.evaluate(ctx);
    const t = (s.now - s.phaseSince) / LEVER_SECONDS;
    if (!(t < 1)) return to;
    const from = this.from.evaluate(ctx);
    return from + (to - from) * smoothStep(clamp01(t));
  }

  angle(s: ChronoDriveState): number {
    // evaluate를 재정의했으므로 쓰이지 않지만, 표에서 곧바로 읽는 경로를 남겨 둔다.
    return this.to.angles[s.phase];
  }
}

export interface RetrogradeRackOptions {
  id: string;
  /** 랙 피니언이 물린 휠(크로노 센터 / 스플릿) 노드 id. */
  driverId: string;
  /** 부채꼴 폭(rad). */
  sweep?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

/**
 * 역행 랙. 피니언이 휠에 물려 부채꼴을 따라 올라가다 60초 경계에서 순간 복귀한다.
 * 맞물린 외치 기어라 랙은 휠과 반대 방향(+)으로 돈다.
 */
export class RetrogradeRackNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly driverId: string;
  readonly sweep: number;

  constructor(o: RetrogradeRackOptions) {
    this.id = o.id;
    this.driverId = o.driverId;
    this.inputs = [o.driverId];
    this.sweep = o.sweep ?? RACK_SWEEP;
    this.object = o.object;
    this.channel = o.channel;
  }

  evaluate(ctx: EvalContext): number {
    const wheel = requireInput(ctx, this.driverId, this.id);
    return (wrap2pi(-wheel) / TWO_PI) * this.sweep;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 6. 배치 좌표 (근거는 context-notes.md P5 절)
// ────────────────────────────────────────────────────────────────────────────

/**
 * 크로노그래프 층 z 슬라이스(mm).
 * 트레인 브릿지 아랫면 -10.59와 뒤 메인 플레이트 윗면 -13.2 사이의 빈 띠에서, 뒤 플레이트 윗면에 박은 아버 밑 보석
 * (윗면 -13.1, Q8d)보다 위이고 트레인 브릿지 고정 나사(밑면 -10.81)보다 아래를 쓴다. 두께 0.22 슬라이스 6장이다.
 * s1 = 스플릿 랙 계열, s2 = 스플릿 하트캠·롤러·아이솔레이터, s3 = 스플릿 휠·집게,
 * s4 = 메인 랙 계열·시 카운터, s5 = 하트캠 3개·해머·클러치 캐리어·구동 휠,
 * s6 = 크로노 센터 휠·전달 휠·클러치 휠·분 카운터·브레이크.
 * 같은 슬라이스에 있는 부품끼리만 맞물리고, 동축 부품은 반드시 다른 슬라이스로 나눈다.
 */
export const CHRONO_SLICE = {
  s1: -11.53, s2: -11.81, s3: -12.09, s4: -12.37, s5: -12.65, s6: -12.93,
} as const;
/** 슬라이스 두께(mm). */
export const CHRONO_THICKNESS = 0.22;
/** 레버 발이 컬럼 휠 기둥에 닿는 높이(mm). 기둥은 z -7.71 ~ -6.75에 있다. */
export const COLUMN_CONTACT_Z = -7.2;
/** 컬럼 휠 중심에서 레버 발 기둥까지의 거리(mm). 별형 베이스(반지름 3.5) 밖이다. */
export const COLUMN_POST_R = 4.2;
/** 컬럼 휠 중심에서 발 끝(기둥에 닿는 부리)까지의 거리(mm). */
export const COLUMN_BEAK_R = 2.6;

/** 공통 모듈(mm). 잇수 × M / 2 = 피치 반지름. */
export const CHRONO_MODULE = 0.5;
/**
 * 구동 휠(30)–전달 피니언(10) 단의 모듈(mm). 4번 축이 투르비용 창 옆(축에서 13.6)에 서 있어, 구동 휠 이끝(반지름 4.0)이
 * 뒤 다이얼 개구부(반지름 8.7) 안으로 들어오지 않게 다른 단의 절반으로 잡았다.
 */
export const CHRONO_DRIVE_MODULE = 0.25;

/**
 * 잇수.
 * 4번 휠은 이 무브먼트에서 시간당 20회전(3분/회전)이라 크로노 센터 휠(1분/회전)까지
 * 정확히 3배 증속이 필요하다. 구동 휠 30 → 전달 피니언 10이 그 3배이고,
 * 그 뒤 아이들러들의 잇수비는 서로 상쇄되므로 마지막 크로노 센터 휠의 잇수(16)가
 * 곧 전달 피니언 대비 회전수를 정한다(16날 = 1:1 = 60회전/시).
 */
export const CHRONO_TEETH = {
  driveWheel: 30,
  transmissionPinion: 10,
  transmission: 16,
  drivingWheel: 20,
  clutch: 12,
  chronoCenter: 16,
  splitWheel: 20,
  minuteStar: 60,
  hourStar: 12,
  rackPinion: 8,
  rackSector: 32,
} as const;

/** 스타 이끝/이뿌리 반지름(mm). */
export const CHRONO_RADIUS = {
  minuteStarTip: 6.0,
  minuteStarRoot: 5.4,
  hourStarTip: 3.0,
  hourStarRoot: 2.4,
  /** 크로노 센터 휠에 박혀 분 카운터를 미는 이송 핀의 회전 반지름. */
  minuteDrivePin: 4.5,
  /** 분 카운터 아버에 붙어 시 카운터를 미는 이송 핑거의 도달 반지름. */
  hourFinger: 6.0,
  /** 역행 랙 섹터 피치 반지름. */
  rackSector: (CHRONO_TEETH.rackSector * CHRONO_MODULE) / 2,
  rackPinion: (CHRONO_TEETH.rackPinion * CHRONO_MODULE) / 2,
} as const;

function polar(from: THREE.Vector2, distance: number, deg: number): THREE.Vector2 {
  const a = deg * DEG2RAD;
  return new THREE.Vector2(from.x + distance * Math.cos(a), from.y + distance * Math.sin(a));
}

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** 두 기어의 축간거리 = 피치 반지름 합. */
function centerDistance(z1: number, z2: number, module: number = CHRONO_MODULE): number {
  return ((z1 + z2) * module) / 2;
}

/** 두 축 a·b에서 각각 da·db 떨어진 점(두 원의 교점) 가운데 a → b의 왼쪽 것. */
function meshPoint(a: THREE.Vector2, da: number, b: THREE.Vector2, db: number): THREE.Vector2 {
  const d = a.distanceTo(b);
  const along = (da * da - db * db + d * d) / (2 * d);
  const off = Math.sqrt(da * da - along * along);
  const u = b.clone().sub(a).divideScalar(d);
  return new THREE.Vector2(a.x + along * u.x - off * u.y, a.y + along * u.y + off * u.x);
}

/** assembly.ts의 4번 휠 아버. 크로노 구동 휠이 여기에 동축으로 얹힌다. */
const P_FOURTH = new THREE.Vector2(10.88, -11.84);
/**
 * 4번 휠 아버 밑 끝 보석(트레인 브릿지 자유면)의 뒷면 바로 밑(mm). 구동 휠의 축은 그 피벗을 보석 너머로 늘인
 * 연장 피벗이라 여기서 시작해 뒤 플레이트의 보석까지 간다.
 */
const FOURTH_PIVOT_Z = -10.72;
/** 트레인 브릿지 자유면(뒤쪽, z −10.588)에 박는 반지름 1 보석의 중심 z(mm). 전달 휠 셋의 위 끝이 여기 앉는다. */
const TRAIN_BRIDGE_SEAT_Z = -10.488;
/** 연장 피벗의 보석 반지름(mm). 몸통(× 0.42)이 가늘어 바로 옆 전달 휠 1의 16날 휠 이끝과 떨어진다. */
const DRIVE_PIVOT_JEWEL_RADIUS = 0.45;
/** 크로노 회전축의 보석 반지름(mm, arborJewels 기본값). */
const CHRONO_JEWEL_RADIUS = 1.0;
/** 뒤 플레이트 자리에 박힌 밑 보석의 중심 z(mm). 보석 윗면이 -13.1이라 s6 밑면(-13.04)과 떨어진다. */
const CHRONO_BOTTOM_JEWEL_Z = jewelSeatZ(BACK_PLATE_INNER_Z, 1, CHRONO_JEWEL_RADIUS);
/** 크로노 휠 브릿지 앞면에 박는 위 보석의 중심 z(mm). */
const CHRONO_TOP_JEWEL_Z = jewelSeatZ(BRIDGE_FACES.chronoWheelBridge[1], 1, CHRONO_JEWEL_RADIUS);
/**
 * 클러치 구동 휠 스터드의 반지름(mm). 뒤 플레이트에 박힌 이 스터드에서 구동 휠(s6)과 클러치 캐리어(s5)가 따로 돈다. 끝을 잡는
 * 캡 나사 머리(반지름 0.5)가 s4의 메인 역행 랙 이끝(랙 축에서 8.5, 여기까지 9.32)에 닿지 않는 자리다.
 */
const DRIVING_STUD_RADIUS = 0.6 * ARBOR_BODY_RATIO;
/** 크로노 센터 아버. 뒤 플레이트 컷아웃(0,8,r13) 안이라 뒤에서 기구가 그대로 보인다. */
const P_CHRONO = new THREE.Vector2(0, 16);

// 전달 트레인: 4번 휠 아버에서 크로노 브릿지 아래까지 4마디로 올라간다. 전달 휠 3과 클러치 구동 휠은
// 4번 축을 옮기기(Q8b) 전의 자리를 지키고, 전달 휠 1·2가 새 4번 축에서 거기까지 두 마디로 잇는다 —
// 둘 다 투르비용 축에서 13.4 넘게 떨어져 이끝(반지름 4.5)이 뒤 다이얼 개구부(반지름 8.7) 밖에 머물고,
// 전달 휠 2의 뒤 플레이트 보석 자리는 컷아웃(0,8,r13)의 앵글라주 끝에서 0.28 떨어진다.
const P_TRANS_D = new THREE.Vector2(-6.3351, -1.2516);
const P_TRANS_A = polar(
  P_FOURTH, centerDistance(CHRONO_TEETH.driveWheel, CHRONO_TEETH.transmissionPinion, CHRONO_DRIVE_MODULE), 133,
);
const P_TRANS_C = meshPoint(
  P_TRANS_A, centerDistance(CHRONO_TEETH.transmission, CHRONO_TEETH.transmission),
  P_TRANS_D, centerDistance(CHRONO_TEETH.transmission, CHRONO_TEETH.transmission),
);
// 구동 휠은 전달 휠 3에서 86° 방향이다(Q8d, 80° → 86°). 80°면 이끝(반지름 5.5)이 같은 s6의 크로노 센터 휠 이끝과
// 0.35 겹치고 스플릿 랙 아버(0, 6)를 쓸었다. 86°에서 센터 휠과 0.05, 스플릿 랙 아버와 0.04, 클러치 휠 이끝과 스플릿 랙 아버가 0.03 떨어진다.
const P_DRIVING = polar(P_TRANS_D, centerDistance(CHRONO_TEETH.transmission, CHRONO_TEETH.drivingWheel), 86);

/** 클러치 캐리어 팔 길이 = 구동 휠 ↔ 클러치 휠 축간거리. */
const CLUTCH_ARM = centerDistance(CHRONO_TEETH.drivingWheel, CHRONO_TEETH.clutch);
/** 물렸을 때 클러치 휠 ↔ 크로노 센터 휠 축간거리. */
const CLUTCH_MESH = centerDistance(CHRONO_TEETH.clutch, CHRONO_TEETH.chronoCenter);

/** 구동 휠 중심에서 본, 물린 클러치 휠의 방향각(rad). 삼각형 코사인 법칙으로 푼다. */
const CLUTCH_ENGAGED_DIR = (() => {
  const d = P_DRIVING.distanceTo(P_CHRONO);
  const cos = (CLUTCH_ARM * CLUTCH_ARM + d * d - CLUTCH_MESH * CLUTCH_MESH) / (2 * CLUTCH_ARM * d);
  const bend = Math.acos(Math.min(1, Math.max(-1, cos)));
  return angleBetween(P_DRIVING, P_CHRONO) - bend;
})();
const P_CLUTCH = new THREE.Vector2(
  P_DRIVING.x + CLUTCH_ARM * Math.cos(CLUTCH_ENGAGED_DIR),
  P_DRIVING.y + CLUTCH_ARM * Math.sin(CLUTCH_ENGAGED_DIR),
);

/** 분 카운터 아버. 크로노 센터 휠의 이송 핀이 스타 이끝에 닿는 거리다. */
const P_MINUTE = polar(P_CHRONO, CHRONO_RADIUS.minuteDrivePin + CHRONO_RADIUS.minuteStarTip, 0);
/** 시 카운터 아버. 분 카운터 아버의 이송 핑거가 스타 이끝에 닿는 거리다. */
const P_HOUR = polar(P_MINUTE, CHRONO_RADIUS.hourFinger + CHRONO_RADIUS.hourStarTip, -20);

/** 역행 랙 피벗. 섹터 피치 반지름 + 피니언 피치 반지름이 축간거리다. */
const RACK_CENTER_DISTANCE = CHRONO_RADIUS.rackSector + CHRONO_RADIUS.rackPinion;
const P_RACK_MAIN = polar(P_CHRONO, RACK_CENTER_DISTANCE, 180);
const P_RACK_SPLIT = polar(P_CHRONO, RACK_CENTER_DISTANCE, 270);

/** assembly.ts의 컬럼 휠 좌표. [0] 시작/정지, [1] 스플릿, [2] 귀령. */
export const COLUMN_WHEEL_POS: readonly THREE.Vector2[] = [
  new THREE.Vector2(-14, 24), new THREE.Vector2(0, 30), new THREE.Vector2(14, 24),
];

/** 레버 발 기둥이 서는 자리(컬럼 휠 중심에서 COLUMN_POST_R 떨어진 점). */
function columnPost(index: number, deg: number): THREE.Vector2 {
  return polar(COLUMN_WHEEL_POS[index], COLUMN_POST_R, deg);
}

// 클러치 캐리어 발은 구동 휠 축에서 111° 방향으로 컬럼 휠에 닿는 자리(-42°)이고, 브레이크 발은 컬럼 휠 동쪽(0°)이다(Q8d).
// 캐리어 팔이 이탈(−5°)까지 쓸어도 메인 랙 아버(117°)·브레이크 피벗(100°)을 비켜 가고, 두 레버 모두 이탈·해제 쪽으로
// 돌면 부리가 컬럼 휠 바깥으로 물러나 어느 컬럼 휠 각에서도 기둥(반지름 2.555)을 파고들지 않는다.
const P_CLUTCH_FOOT = columnPost(0, -42);
const P_BRAKE_FOOT = columnPost(0, 0);
// 집게 두 발은 240°/300°에 둔다 — 210°/-30°면 발 기둥이 반지름 28.14를 지나
// 가장 안쪽 차임 공(반지름 28.4, z -9.9~-9.3)을 뚫는다.
const P_CLAMP_L_FOOT = columnPost(1, 240);
const P_CLAMP_R_FOOT = columnPost(1, 300);
const P_ISOLATOR_FOOT = columnPost(1, 270);
const P_HAMMER_FOOT = columnPost(2, 200);

/** 부품 중심 좌표(mm). */
export const CHRONO_POS = {
  fourthArbor: P_FOURTH,
  transmissionA: P_TRANS_A,
  transmissionC: P_TRANS_C,
  transmissionD: P_TRANS_D,
  drivingArbor: P_DRIVING,
  clutchWheel: P_CLUTCH,
  chronoCenter: P_CHRONO,
  minuteCounter: P_MINUTE,
  hourCounter: P_HOUR,
  mainRack: P_RACK_MAIN,
  splitRack: P_RACK_SPLIT,
  /** 브레이크 레버 피벗. 시작/정지 컬럼 휠과 크로노 센터 휠 사이다. */
  brakePivot: new THREE.Vector2(-8, 20.5),
  /**
   * 리셋 해머 피벗. 하트캠 3개와 귀령 컬럼 휠을 모두 팔 하나 거리에 두면서,
   * 시 카운터로 가는 팔이 분 카운터 하트캠을 스치지 않는 자리다.
   */
  hammerPivot: new THREE.Vector2(9, 25.5),
  clampLeftPivot: polar(P_CHRONO, 7.5, 150),
  clampRightPivot: polar(P_CHRONO, 7.5, 30),
  isolatorPivot: polar(P_CHRONO, 7, 95),
  rollerPivot: polar(P_CHRONO, 7, 250),
  // 점퍼는 스타 골 방향(잇 피치의 정수배)에 둔다(Q8d). 250°·110°는 골과 이끝 사이라 점퍼 끝이 이에 박혔다.
  // 시 카운터 점퍼는 이끝에서 1.6 떨어져, 밑으로 늘어진 피벗 나사 머리가 아래 슬라이스의 시 하트캠(반지름 4)을 비킨다.
  minuteJumper: polar(P_MINUTE, CHRONO_RADIUS.minuteStarTip + 1.2, 252),
  hourJumper: polar(P_HOUR, CHRONO_RADIUS.hourStarTip + 1.6, 90),
  clutchFoot: P_CLUTCH_FOOT,
  brakeFoot: P_BRAKE_FOOT,
  clampLeftFoot: P_CLAMP_L_FOOT,
  clampRightFoot: P_CLAMP_R_FOOT,
  isolatorFoot: P_ISOLATOR_FOOT,
  hammerFoot: P_HAMMER_FOOT,
} as const;

/** 스플릿 하트캠을 읽는 롤러 레버 기하. */
export const SPLIT_ROLLER_GEOMETRY = {
  pivotDistance: P_CHRONO.distanceTo(CHRONO_POS.rollerPivot),
  pivotAngle: angleBetween(P_CHRONO, CHRONO_POS.rollerPivot),
  armLength: 5.5,
  rollerRadius: 0.6,
} as const;

// ────────────────────────────────────────────────────────────────────────────
// 7. 지오메트리 헬퍼
// ────────────────────────────────────────────────────────────────────────────

/**
 * 역행 랙: 피벗에서 로컬 +X(= 휴지 자세에서 크로노 휠을 향하는 방향)로 뻗은 팔 + 그 끝에서 로컬 lo~hi 각을 덮는 테와
 * 테 바깥에 깎은 인벌류트 이(teeth날 기어 윤곽의 한 조각, Q8d). 이 k의 중심선은 phase + k × 2π/teeth에 놓인다.
 * 예전의 얕은 삼각 이(이뿌리 7.825)에는 피니언 이끝(축간 10 − 2.5 = 7.5)이 0.3 넘게 박혔다.
 */
function rackSectorGeometry(
  teeth: number, lo: number, hi: number, thickness: number, bore: number, phase: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const rIn = gearInfo({ module: CHRONO_MODULE, teeth, thickness }).rootRadius;
  const rimIn = rIn - 1.2;
  const hubR = Math.max(bore + 0.55, 1.1);
  const w = 0.45;
  const pt = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)];
  const arc = (r: number, from: number, to: number, steps = 24): void => {
    for (let i = 1; i <= steps; i += 1) {
      const [x, y] = pt(r, from + ((to - from) * i) / steps);
      shape.lineTo(x, y);
    }
  };
  // 기어 윤곽을 phase만큼 돌려 각도순으로 늘어놓고, 부채꼴 양 끝(±half)의 반지름은 이웃 두 점 사이를 보간한다.
  const outline = toothOutline({ module: CHRONO_MODULE, teeth, thickness })
    .map((v) => ({ r: v.length(), a: Math.atan2(v.y, v.x) + phase }))
    .map((v) => ({ r: v.r, a: Math.atan2(Math.sin(v.a), Math.cos(v.a)) }))
    .sort((u, v) => u.a - v.a);
  const radiusAt = (a: number): number => {
    const k = outline.findIndex((v) => v.a >= a);
    const p = outline[k - 1];
    const q = outline[k];
    return p.r + ((q.r - p.r) * (a - p.a)) / (q.a - p.a);
  };
  const hubHalf = Math.asin(Math.min(0.99, w / hubR));
  const rimHalf = Math.asin(Math.min(0.99, w / rimIn));
  // 허브 → 팔(로컬 +X) → 이가 깎인 바깥 테(hi → lo) → 팔 반대쪽 옆면 → 허브.
  shape.moveTo(...pt(hubR, -hubHalf));
  arc(hubR, -hubHalf, hubHalf - TWO_PI, 28); // 허브 원(팔 반대쪽으로 크게 돈다)
  shape.lineTo(...pt(rimIn, rimHalf));
  arc(rimIn, rimHalf, hi);
  shape.lineTo(...pt(radiusAt(hi), hi));
  for (let i = outline.length - 1; i >= 0; i -= 1) {
    const v = outline[i];
    if (v.a > lo && v.a < hi) shape.lineTo(...pt(v.r, v.a));
  }
  shape.lineTo(...pt(radiusAt(lo), lo));
  shape.lineTo(...pt(rimIn, lo));
  arc(rimIn, lo, -rimHalf);
  shape.closePath();
  return createFlatPartGeometry(shape, thickness, { bore });
}

/**
 * 역행 랙 기어 윤곽의 위상(rad, rackSectorGeometry의 phase). 피니언(잇수 pinion, 각 φ)과 랙(잇수 rack)의 맞물림
 * meshedAngle(φ, pinion, rack, β)에 랙 회전(RetrogradeRackNode = −φ × pinion/rack)과 부채꼴 방향(β + π)을 맞춘 값이다.
 * β는 피니언 중심에서 랙 피벗을 보는 방향각이다.
 */
function rackToothPhase(beta: number, pinion: number, rack: number): number {
  return beta * (pinion / rack) + (Math.PI * (rack - 1)) / rack - Math.PI;
}

/**
 * 바퀴 테 옆에서 닿는 팔(Q8d). 팔 끝 둥근 면이 바퀴 중심에서 reach인 원에 접선으로 닿게 놓고, 닫힘 회전(closeRad)이
 * 팔 끝을 바퀴 쪽으로 밀어 넣는 쪽을 고른다. 돌려주는 팔 각도는 열림 자세(레버 회전 0)의 것이라 닫힘에서 정확히 닿고,
 * 열림에서는 팔 길이 × |closeRad|만큼 바퀴에서 물러난다. 중심을 겨눈 곧은 팔은 회전해도 끝이 테를 따라 미끄러질 뿐이었다.
 */
function tangentArm(pivot: THREE.Vector2, center: THREE.Vector2, reach: number, closeRad: number, width = 0.8): ArmSpec {
  const h = width / 2;
  const d = pivot.distanceTo(center);
  const q = reach + h;
  const off = Math.asin(q / d);
  const closed = angleBetween(pivot, center) - Math.sign(closeRad) * off;
  return { angle: closed - closeRad, length: Math.sqrt(d * d - q * q) + h, width };
}

/**
 * 둥근 끝(반지름 h)이 스타 골에 앉을 때 끝 원 중심이 스타 중심에서 떨어진 거리(mm). 끝 원이 골의 두 옆면에 닿거나,
 * 골이 좁아 들어가지 못하면 이웃한 두 이끝에 얹힌다. 점퍼 팔 길이 = 피벗 거리 − 이 값 + h.
 */
function starValleySeat(teeth: number, tipRadius: number, rootRadius: number, h: number): number {
  const a = Math.PI / teeth;
  const tx = tipRadius * Math.cos(a);
  const ty = tipRadius * Math.sin(a);
  const flank = Math.hypot(tx - rootRadius, ty);
  const uy = ty / flank;
  const flankSeat = rootRadius + h / uy;
  if ((flankSeat - rootRadius) * ((tx - rootRadius) / flank) <= flank) return flankSeat;
  return tx + Math.sqrt(h * h - ty * ty);
}

/** 접촉하는 두 면 사이에 남기는 틈(mm). 감사 허용 오차(0.01)보다 작게 붙인다. */
const CONTACT_GAP = 0.005;

function makeGear(
  teeth: number, thickness: number, mat: THREE.Material, bore = 0, spokes = 0, module: number = CHRONO_MODULE,
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module, teeth, thickness, boreRadius: bore, spokes,
  }), mat);
}

interface ArmSpec {
  /** 팔 방향(로컬, rad). */
  angle: number;
  length: number;
  width?: number;
}

/**
 * 피벗 그룹 + 팔 여러 개. 회전은 그룹의 rotation.z가 맡고, 팔의 기준 방향은 지오메트리에 굽는다.
 * 팔마다 밑동에 피벗 눈과 구멍(bore: 기본은 피벗 나사 구멍, 아버에 얹히는 레버는 아버 보어)이 있다.
 * foot을 주면 마지막 팔 끝에 컬럼 휠 기둥까지 올라가는 발(수직 포스트 + 부리)을 붙인다.
 */
function makeLever(
  pos: THREE.Vector2, z: number, mat: THREE.Material, arms: ArmSpec[],
  foot?: { arm: number; toward: THREE.Vector2 }, bore = PIVOT_HOLE_RADIUS,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(pos.x, pos.y, z);
  arms.forEach((a) => {
    const width = a.width ?? 0.8;
    const mesh = new THREE.Mesh(
      armGeometry(a.length, width, CHRONO_THICKNESS, Math.max(width * 0.8, PIVOT_EYE_RADIUS), bore), mat,
    );
    mesh.rotation.z = a.angle;
    pivot.add(mesh);
  });
  if (foot) {
    const spec = arms[foot.arm];
    const tipX = spec.length * Math.cos(spec.angle);
    const tipY = spec.length * Math.sin(spec.angle);
    const rise = COLUMN_CONTACT_Z - z;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, rise, 8), mat);
    post.rotation.x = Math.PI / 2;
    post.position.set(tipX, tipY, rise / 2);
    pivot.add(post);
    // 부리: 기둥 꼭대기에서 컬럼 휠 중심 쪽으로 뻗어 기둥 이에 닿는다.
    const beakLen = COLUMN_POST_R - COLUMN_BEAK_R;
    const beak = new THREE.Mesh(armGeometry(beakLen, 0.7, 0.35, 0.7 * 0.8, 0), mat);
    beak.position.set(tipX, tipY, rise);
    beak.rotation.z = Math.atan2(
      foot.toward.y - (pos.y + tipY), foot.toward.x - (pos.x + tipX),
    );
    pivot.add(beak);
  }
  return pivot;
}

/** 피벗 위치에서 목표 지점을 향하는 로컬 팔 각도와 길이. */
function armTo(pivot: THREE.Vector2, target: THREE.Vector2, shorten = 0): ArmSpec {
  const d = pivot.distanceTo(target);
  return { angle: angleBetween(pivot, target), length: Math.max(0.8, d - shorten) };
}

// ────────────────────────────────────────────────────────────────────────────
// 8. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const CHRONO_IDS = {
  driveWheel: 'chronoDriveWheel',
  transmissionPinion: 'chronoTransmissionPinion',
  transmissionA: 'chronoTransmissionA',
  transmissionC: 'chronoTransmissionC',
  transmissionD: 'chronoTransmissionD',
  drivingWheel: 'chronoDrivingWheel',
  clutchWheel: 'chronoClutchWheel',
  clutchCarrier: 'chronoClutchCarrier',
  brake: 'chronoBrake',
  chronoCenter: 'chronoCenterWheel',
  secondsHeart: 'chronoSecondsHeartCam',
  mainRackPinion: 'chronoMainRackPinion',
  mainRack: 'chronoMainRack',
  splitWheel: 'chronoSplitWheel',
  splitHeart: 'chronoSplitHeartCam',
  splitRackPinion: 'chronoSplitRackPinion',
  splitRack: 'chronoSplitRack',
  splitRoller: 'chronoSplitRoller',
  clampLeft: 'chronoClampLeft',
  clampRight: 'chronoClampRight',
  isolator: 'chronoIsolator',
  minuteStar: 'chronoMinuteStar',
  minuteHeart: 'chronoMinuteHeartCam',
  minuteJumper: 'chronoMinuteJumper',
  hourFinger: 'chronoHourFinger',
  hourStar: 'chronoHourStar',
  hourHeart: 'chronoHourHeartCam',
  hourJumper: 'chronoHourJumper',
  resetHammer: 'chronoResetHammer',
} as const;

export interface ChronographHandle {
  group: THREE.Group;
  parts: PartEntry[];
  driveWheel: THREE.Mesh;
  transmissionA: THREE.Group;
  transmissionC: THREE.Mesh;
  transmissionD: THREE.Mesh;
  drivingWheel: THREE.Mesh;
  clutchWheel: THREE.Mesh;
  clutchCarrier: THREE.Group;
  brake: THREE.Group;
  chronoCenter: THREE.Group;
  secondsHeart: THREE.Mesh;
  mainRackPinion: THREE.Mesh;
  mainRack: THREE.Group;
  splitWheel: THREE.Mesh;
  splitHeart: THREE.Mesh;
  splitRackPinion: THREE.Mesh;
  splitRack: THREE.Group;
  splitRoller: THREE.Group;
  clampLeft: THREE.Group;
  clampRight: THREE.Group;
  isolator: THREE.Group;
  minuteStar: THREE.Mesh;
  minuteHeart: THREE.Mesh;
  minuteJumper: THREE.Group;
  hourFinger: THREE.Mesh;
  hourStar: THREE.Mesh;
  hourHeart: THREE.Mesh;
  hourJumper: THREE.Group;
  resetHammer: THREE.Group;
  /** 회전 아버 11개(전달 트레인 4 + 클러치·크로노 센터·분/시 카운터·역행 랙 2)와 상하 보석, 레버·점퍼·해머 피벗 고정 나사. */
  hardware: HardwareSpec[];
}

/**
 * 라트라팡트 크로노그래프 기구 부품을 만들어 배치한다.
 * 그래프 배선은 registerChronograph가 맡는다.
 */
export function buildChronographWorks(mats: WatchMaterials): ChronographHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const P = CHRONO_POS;
  const S = CHRONO_SLICE;
  const T = CHRONO_TEETH;
  const R = CHRONO_RADIUS;
  // 아버에 끼우는 휠·피니언·캠·스타·랙의 보어(아래 arborJewels와 같은 축 길이).
  const bore = arborBore({ span: S.s1 - S.s6 + 2 * CHRONO_THICKNESS });

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'F' });
  };

  // ── 전달 트레인 (4번 휠 → 3배 증속 → 크로노 층) ─────────────────────────
  const driveWheel = makeGear(
    T.driveWheel, CHRONO_THICKNESS, mats.wheel, arborBore({ r: DRIVE_PIVOT_JEWEL_RADIUS }), 4, CHRONO_DRIVE_MODULE,
  );
  driveWheel.position.set(P.fourthArbor.x, P.fourthArbor.y, S.s5);
  group.add(driveWheel);
  add('chronoDriveWheel', driveWheel, '크로노 구동 휠',
    '4번 휠 아버의 뒤쪽 피벗을 트레인 브릿지 너머로 늘인 연장 피벗에 얹힌 30날 휠이다. 시간당 20회전인 초 트레인을 10날 전달 피니언으로 3배 증속해 크로노 센터 휠의 1분/회전을 만든다.',
    [8, -10, -14]);

  const transmissionA = new THREE.Group();
  const transPinion = makeGear(T.transmissionPinion, CHRONO_THICKNESS, mats.pinion, bore, 0, CHRONO_DRIVE_MODULE);
  const transUpper = makeGear(T.transmission, CHRONO_THICKNESS, mats.wheel, bore);
  transUpper.position.z = S.s6 - S.s5;
  const transArbor = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, S.s5 - S.s6, 8), mats.pinion);
  transArbor.rotation.x = Math.PI / 2;
  transArbor.position.z = (S.s6 - S.s5) / 2;
  transmissionA.add(transPinion, transUpper, transArbor);
  transmissionA.position.set(P.transmissionA.x, P.transmissionA.y, S.s5);
  group.add(transmissionA);
  add('chronoTransmissionA', transmissionA, '크로노 전달 휠 1',
    '구동 휠에 물리는 10날 피니언과 16날 휠을 한 축에 세운 전달 마디다. 여기서 시간당 60회전(1분/회전)이 완성된다.',
    [6, -8, -14]);

  const transmissionC = makeGear(T.transmission, CHRONO_THICKNESS, mats.wheel, bore);
  transmissionC.position.set(P.transmissionC.x, P.transmissionC.y, S.s6);
  const transmissionD = makeGear(T.transmission, CHRONO_THICKNESS, mats.wheel, bore);
  transmissionD.position.set(P.transmissionD.x, P.transmissionD.y, S.s6);
  group.add(transmissionC, transmissionD);
  add('chronoTransmissionC', transmissionC, '크로노 전달 휠 2',
    '초 트레인의 회전을 크로노그래프 브릿지 아래까지 옮기는 16날 아이들러다. 잇수가 같은 아이들러라 회전수는 그대로 지난다.',
    [4, -6, -14]);
  add('chronoTransmissionD', transmissionD, '크로노 전달 휠 3',
    '전달 트레인의 마지막 아이들러다. 클러치 캐리어가 얹힌 구동 휠을 민다.', [2, -4, -14]);

  const drivingBore = arborBore({ arborRadius: DRIVING_STUD_RADIUS });
  const drivingWheel = makeGear(T.drivingWheel, CHRONO_THICKNESS, mats.wheel, drivingBore);
  drivingWheel.position.set(P.drivingArbor.x, P.drivingArbor.y, S.s6);
  group.add(drivingWheel);
  add('chronoDrivingWheel', drivingWheel, '클러치 구동 휠',
    '클러치 캐리어가 이 휠의 아버를 중심으로 흔들린다. 캐리어가 어느 쪽으로 기울든 클러치 휠은 이 휠과 계속 물려 있다.',
    [0, -2, -14]);

  // ── 수평 클러치 (캐리어 + 클러치 휠) ────────────────────────────────────
  const clutchWheel = makeGear(T.clutch, CHRONO_THICKNESS, mats.steelWheel, bore);
  clutchWheel.position.set(P.clutchWheel.x, P.clutchWheel.y, S.s6);
  group.add(clutchWheel);
  add('chronoClutchWheel', clutchWheel, '클러치 휠',
    '캐리어 끝의 스터드에 끼워진 12날 휠이다. 시작하면 크로노 센터 휠에 물려 초 트레인을 잇고, 정지하면 빠진다.',
    [2, 0, -16]);

  // 팔 끝은 클러치 휠 아버 몸통에서 0.02 떨어진 데서 멈춘다(Q8d). 클러치 휠과 그 아버는 플레이트에 선 축이라
  // 캐리어가 흔들려도 따라 움직이지 않는다(기존 단순화) — 팔이 아버까지 오면 물림 자세에서 아버를 0.37 파고들었다.
  const carrierArms: ArmSpec[] = [
    armTo(P.drivingArbor, P.clutchWheel, bore + 0.02),
    armTo(P.drivingArbor, P.clutchFoot),
  ];
  const clutchCarrier = makeLever(P.drivingArbor, S.s5, mats.leverSteel, carrierArms,
    { arm: 1, toward: COLUMN_WHEEL_POS[0] }, drivingBore);
  group.add(clutchCarrier);
  add('chronoClutchCarrier', clutchCarrier, '클러치 캐리어 레버',
    '시작/정지 컬럼 휠의 기둥을 타고 오르내리며 클러치 휠을 크로노 센터 휠에 밀어 넣거나 빼는 레버다. 구동 휠 아버가 곧 피벗이다.',
    [0, 4, -16]);

  // ── 크로노 센터 아버 (센터 휠 · 하트캠 · 메인 랙 피니언) ────────────────
  const chronoCenter = new THREE.Group();
  const centerWheel = makeGear(T.chronoCenter, CHRONO_THICKNESS, mats.wheel, bore);
  const drivePin = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, CHRONO_THICKNESS * 2.2, 8), mats.pinion);
  drivePin.rotation.x = Math.PI / 2;
  drivePin.position.set(R.minuteDrivePin, 0, 0);
  chronoCenter.add(centerWheel, drivePin);
  chronoCenter.position.set(P.chronoCenter.x, P.chronoCenter.y, S.s6);
  group.add(chronoCenter);
  add('chronoCenterWheel', chronoCenter, '크로노 센터 휠',
    '크로노그래프 초를 세는 16날 휠이다. 정확히 1분에 한 바퀴 돌고, 테두리의 이송 핀이 1분마다 분 카운터를 한 칸 민다.',
    [0, 6, -18]);

  const secondsHeart = new THREE.Mesh(camGeometry(heartCamProfile, CHRONO_THICKNESS, bore, 360), mats.polishedSteel);
  secondsHeart.position.set(P.chronoCenter.x, P.chronoCenter.y, S.s5);
  group.add(secondsHeart);
  add('chronoSecondsHeartCam', secondsHeart, '초 하트캠',
    '크로노 센터 휠과 동축인 하트 곡선 캠이다. 해머가 어느 각도에서 눌러도 캠의 나선면이 항상 0점 쪽으로 밀려 초침이 귀령한다.',
    [-2, 6, -18]);

  const mainRackPinion = makeGear(T.rackPinion, CHRONO_THICKNESS, mats.pinion, bore);
  mainRackPinion.position.set(P.chronoCenter.x, P.chronoCenter.y, S.s4);
  group.add(mainRackPinion);
  add('chronoMainRackPinion', mainRackPinion, '메인 역행 랙 피니언',
    '크로노 센터 아버의 8날 피니언이다. 32날 역행 랙과 4:1로 물려 휠 한 바퀴를 랙 90°로 바꾼다.',
    [-4, 6, -18]);

  // ── 스플릿 아버 (스플릿 휠 · 하트캠 · 스플릿 랙 피니언) ──────────────────
  const splitWheel = makeGear(T.splitWheel, CHRONO_THICKNESS, mats.wheel, bore);
  splitWheel.position.set(P.chronoCenter.x, P.chronoCenter.y, S.s3);
  group.add(splitWheel);
  add('chronoSplitWheel', splitWheel, '스플릿 휠',
    '크로노 센터 아버에 헐겁게 끼워져 평소에는 함께 도는 20날 휠이다. 집게가 이 휠의 테를 물면 스플릿 바늘만 멈춘다.',
    [2, 8, -18]);

  // 스플릿 하트캠 외형은 롤러가 지나는 원들의 포락선이다(Q8d) — followerAngle의 근사 접촉으로 하트 곡선을 그대로 깎으면
  // 롤러가 0.18 박혔다. 0점 복귀 각과 바늘 값은 프로파일(heartCamProfile)에서 그대로 나온다.
  const splitHeart = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(heartCamProfile, SPLIT_ROLLER_GEOMETRY), CHRONO_THICKNESS, bore, 360),
    mats.polishedSteel,
  );
  splitHeart.position.set(P.chronoCenter.x, P.chronoCenter.y, S.s2);
  group.add(splitHeart);
  add('chronoSplitHeartCam', splitHeart, '스플릿 하트캠',
    '스플릿 휠과 동축인 하트캠이다. 집게를 풀면 롤러 레버가 이 캠의 나선을 타고 내려가며 스플릿 휠을 메인 바늘 위치까지 되돌린다.',
    [4, 8, -18]);

  const splitRackPinion = makeGear(T.rackPinion, CHRONO_THICKNESS, mats.pinion, bore);
  splitRackPinion.position.set(P.chronoCenter.x, P.chronoCenter.y, S.s1);
  group.add(splitRackPinion);
  add('chronoSplitRackPinion', splitRackPinion, '스플릿 역행 랙 피니언',
    '스플릿 휠 아버의 8날 피니언이다. 두 번째 역행 랙을 밀어 반대편 부채꼴의 스플릿 초침을 움직인다.',
    [6, 8, -18]);

  // ── 역행 랙 2개 ─────────────────────────────────────────────────────────
  const makeRack = (pos: THREE.Vector2, z: number): THREE.Group => {
    const pivot = new THREE.Group();
    const phase = rackToothPhase(angleBetween(P.chronoCenter, pos), T.rackPinion, T.rackSector);
    // 랙이 θ(0~RACK_SWEEP) 돌면 피니언은 로컬 −θ에서 물린다. 테는 그 구간에 이 1.5개씩 여유를 둔다(Q8d) —
    // 예전처럼 팔을 가운데 둔 ±60.75° 부채꼴이면 60.75° 넘어(마지막 15초) 피니언 앞에 이가 없었다.
    const margin = 1.5 * (TWO_PI / T.rackSector);
    const sector = new THREE.Mesh(
      rackSectorGeometry(T.rackSector, -RACK_SWEEP - margin, margin, CHRONO_THICKNESS, bore, phase),
      mats.leverSteel,
    );
    // 부채꼴 중심선이 크로노 센터 아버를 향하게 굽는다.
    sector.rotation.z = angleBetween(pos, P.chronoCenter);
    pivot.add(sector);
    pivot.position.set(pos.x, pos.y, z);
    return pivot;
  };
  const mainRack = makeRack(P.mainRack, S.s4);
  const splitRack = makeRack(P.splitRack, S.s1);
  group.add(mainRack, splitRack);
  add('chronoMainRack', mainRack, '메인 역행 랙',
    '크로노 초침의 더블 역행 부채꼴을 만드는 32날 랙이다. 0~60초 동안 90°를 훑고 60초 경계에서 스프링에 끌려 순간 복귀한다.',
    [-10, 4, -18]);
  add('chronoSplitRack', splitRack, '스플릿 역행 랙',
    '스플릿 초침용 두 번째 역행 랙이다. 같은 4:1 물림이라 두 부채꼴의 눈금이 정확히 겹친다.', [0, -6, -18]);

  // ── 집게 한 쌍 · 롤러 레버 · 아이솔레이터 ───────────────────────────────
  const splitRimGap = (T.splitWheel * CHRONO_MODULE) / 2 + 0.25;
  // 집게 팔은 스플릿 휠 이끝 원에 접선으로 닿는다(Q8d). 닫힘(±6°)에서 이끝에 붙고 열림에서 0.5 물러난다.
  const splitTip = gearInfo({ module: CHRONO_MODULE, teeth: T.splitWheel, thickness: CHRONO_THICKNESS }).tipRadius;
  const clampLeft = makeLever(P.clampLeftPivot, S.s3, mats.leverSteel, [
    tangentArm(P.clampLeftPivot, P.chronoCenter, splitTip + CONTACT_GAP, CLAMP_CLOSED),
    armTo(P.clampLeftPivot, P.clampLeftFoot),
  ], { arm: 1, toward: COLUMN_WHEEL_POS[1] });
  const clampRight = makeLever(P.clampRightPivot, S.s3, mats.leverSteel, [
    tangentArm(P.clampRightPivot, P.chronoCenter, splitTip + CONTACT_GAP, -CLAMP_CLOSED),
    armTo(P.clampRightPivot, P.clampRightFoot),
  ], { arm: 1, toward: COLUMN_WHEEL_POS[1] });
  group.add(clampLeft, clampRight);
  add('chronoClampLeft', clampLeft, '스플릿 집게 (좌)',
    '스플릿 컬럼 휠이 놓아 주면 스프링 힘으로 스플릿 휠의 테를 무는 집게다. 반대편 집게와 짝을 이뤄 축에 옆힘을 주지 않고 잡는다.',
    [-6, 6, -18]);
  add('chronoClampRight', clampRight, '스플릿 집게 (우)',
    '좌측 집게와 대칭으로 스플릿 휠을 무는 집게다. 두 집게가 동시에 닿아야 스플릿 바늘이 흔들림 없이 선다.',
    [6, 6, -18]);

  // 롤러 레버·점퍼는 노드가 "절대 방향각"을 주므로 팔을 로컬 +X 하나로만 세운다.
  const rollerArm = SPLIT_ROLLER_GEOMETRY.armLength;
  const splitRoller = makeLever(P.rollerPivot, S.s2, mats.leverSteel, [{ angle: 0, length: rollerArm }]);
  // 롤러 높이는 위아래 슬라이스(±0.17부터)에 닿지 않게 두께의 1.2배로 둔다(Q8d, 예전 1.6배는 0.006 걸쳤다).
  const roller = new THREE.Mesh(
    new THREE.CylinderGeometry(SPLIT_ROLLER_GEOMETRY.rollerRadius, SPLIT_ROLLER_GEOMETRY.rollerRadius, CHRONO_THICKNESS * 1.2, 12),
    mats.ruby,
  );
  roller.rotation.x = Math.PI / 2;
  roller.position.set(rollerArm, 0, 0);
  splitRoller.add(roller);
  group.add(splitRoller);
  add('chronoSplitRoller', splitRoller, '스플릿 롤러 레버',
    '끝에 루비 롤러를 단 레버다. 집게를 풀면 롤러가 스플릿 하트캠의 나선을 타고 미끄러지며 스플릿 휠을 메인 위상으로 밀어 넣는다.',
    [0, -4, -18]);

  const isolator = makeLever(P.isolatorPivot, S.s2, mats.leverSteel, [
    armTo(P.isolatorPivot, P.chronoCenter, splitRimGap + 0.6),
    armTo(P.isolatorPivot, P.isolatorFoot),
  ], { arm: 1, toward: COLUMN_WHEEL_POS[1] });
  group.add(isolator);
  add('chronoIsolator', isolator, '아이솔레이터',
    '집게가 물리는 순간 스플릿 휠과 크로노 센터 휠 사이의 마찰 결합을 끊어 주는 레버다. 덕분에 스플릿을 오래 세워 둬도 본 기어열에 부담이 가지 않는다.',
    [0, 10, -18]);

  // ── 분 카운터 ───────────────────────────────────────────────────────────
  const minuteStar = new THREE.Mesh(
    starWheelGeometry(T.minuteStar, R.minuteStarTip, R.minuteStarRoot, CHRONO_THICKNESS, bore), mats.steelWheel,
  );
  minuteStar.position.set(P.minuteCounter.x, P.minuteCounter.y, S.s6);
  const minuteHeart = new THREE.Mesh(camGeometry(heartCamProfile, CHRONO_THICKNESS, bore, 360), mats.polishedSteel);
  minuteHeart.position.set(P.minuteCounter.x, P.minuteCounter.y, S.s5);
  group.add(minuteStar, minuteHeart);
  add('chronoMinuteStar', minuteStar, '분 카운터 휠',
    '60치 스타 휠이다. 크로노 센터 휠의 이송 핀이 1분마다 한 칸씩 밀어 60분 카운터 바늘을 돌린다.', [8, 4, -18]);
  add('chronoMinuteHeartCam', minuteHeart, '분 카운터 하트캠',
    '분 카운터와 동축인 하트캠이다. 해머의 두 번째 면이 이 캠을 눌러 분 카운터도 함께 0으로 돌아간다.', [8, 2, -18]);

  // 점퍼 끝(반지름 0.4)은 골에 앉는 자리까지만 온다(Q8d). 예전처럼 이뿌리까지 뻗으면 이 옆면에 0.11 박혔다.
  const minuteJumper = makeLever(P.minuteJumper, S.s6, mats.leverSteel, [{
    angle: 0,
    length: P.minuteJumper.distanceTo(P.minuteCounter) + 0.4 - CONTACT_GAP
      - starValleySeat(T.minuteStar, R.minuteStarTip, R.minuteStarRoot, 0.4),
  }]);
  group.add(minuteJumper);
  add('chronoMinuteJumper', minuteJumper, '분 카운터 점퍼',
    '스타 톱니 골에 눌러 앉아 카운터가 어중간한 자리에 서지 않게 잡는 점퍼다. 이송 중에는 톱니 등을 타고 젖혀진다.',
    [10, 2, -18]);

  const hourFinger = new THREE.Mesh(fingerGeometry(0.85, R.hourFinger, 0.9, CHRONO_THICKNESS, bore), mats.leverSteel);
  hourFinger.position.set(P.minuteCounter.x, P.minuteCounter.y, S.s4);
  group.add(hourFinger);
  add('chronoHourFinger', hourFinger, '시 카운터 이송 핑거',
    '분 카운터 아버에 붙은 이송 핑거다. 분 카운터가 한 바퀴(60분) 돌 때마다 12치 시 카운터를 한 칸 민다 — 이것이 60:1 감속이다.',
    [8, 0, -18]);

  // ── 12시간 카운터 ───────────────────────────────────────────────────────
  const hourStar = new THREE.Mesh(
    starWheelGeometry(T.hourStar, R.hourStarTip, R.hourStarRoot, CHRONO_THICKNESS, bore), mats.steelWheel,
  );
  hourStar.position.set(P.hourCounter.x, P.hourCounter.y, S.s4);
  const hourHeart = new THREE.Mesh(camGeometry(heartCamProfile, CHRONO_THICKNESS, bore, 360), mats.polishedSteel);
  hourHeart.position.set(P.hourCounter.x, P.hourCounter.y, S.s5);
  group.add(hourStar, hourHeart);
  add('chronoHourStar', hourStar, '12시간 카운터 휠',
    '12치 스타 휠이다. 분 카운터에서 60:1로 감속된 한 칸이 곧 한 시간이라 12시간에 한 바퀴 돈다.', [12, 6, -18]);
  add('chronoHourHeartCam', hourHeart, '시 카운터 하트캠',
    '시 카운터와 동축인 하트캠이다. 해머의 세 번째 면이 눌러 12시간 카운터까지 한 번에 귀령시킨다.', [12, 4, -18]);

  const hourJumper = makeLever(P.hourJumper, S.s4, mats.leverSteel, [{
    angle: 0,
    length: P.hourJumper.distanceTo(P.hourCounter) + 0.4 - CONTACT_GAP
      - starValleySeat(T.hourStar, R.hourStarTip, R.hourStarRoot, 0.4),
  }]);
  group.add(hourJumper);
  add('chronoHourJumper', hourJumper, '시 카운터 점퍼',
    '12치 스타의 골을 눌러 시 카운터 바늘이 눈금 위에 정확히 서게 하는 점퍼다.', [14, 4, -18]);

  // ── 리셋 해머 (3면) ─────────────────────────────────────────────────────
  const hammer = makeLever(P.hammerPivot, S.s5, mats.leverSteel, [
    armTo(P.hammerPivot, P.chronoCenter, HEART_MAX_R),
    armTo(P.hammerPivot, P.minuteCounter, HEART_MAX_R),
    armTo(P.hammerPivot, P.hourCounter, HEART_MAX_R),
    armTo(P.hammerPivot, P.hammerFoot),
  ], { arm: 3, toward: COLUMN_WHEEL_POS[2] });
  group.add(hammer);
  add('chronoResetHammer', hammer, '리셋 해머 (3면)',
    '초·분·시 하트캠을 동시에 누르는 세 면짜리 해머다. 귀령 컬럼 휠이 발을 놓아 주면 스프링이 해머를 캠에 밀어붙여 세 카운터가 한꺼번에 0으로 돌아간다.',
    [6, 10, -18]);

  // 브레이크 팔 끝은 물림(회전 0)에서 센터 휠 이끝 원에 닿는다(Q8d). 예전에는 피치원 + 0.25(이끝 안쪽)까지 들어가
  // 휠이 돌면 이에 박혔다. 해제(−7°)에서는 끝이 0.08 물러난다.
  const centerTip = gearInfo({ module: CHRONO_MODULE, teeth: T.chronoCenter, thickness: CHRONO_THICKNESS }).tipRadius;
  const brake = makeLever(P.brakePivot, S.s6, mats.leverSteel, [
    armTo(P.brakePivot, P.chronoCenter, centerTip + CONTACT_GAP),
    armTo(P.brakePivot, P.brakeFoot),
  ], { arm: 1, toward: COLUMN_WHEEL_POS[0] });
  group.add(brake);
  add('chronoBrake', brake, '브레이크 레버',
    '정지할 때 크로노 센터 휠의 테를 눌러 잡는 블로킹 레버다. 클러치가 빠지는 순간 물려서 초침이 관성으로 흐르지 않게 한다.',
    [-8, 8, -18]);

  const hardware: HardwareSpec[] = [
    // 구동 휠의 연장 피벗: 4번 휠 보석 바로 밑에서 뒤 플레이트의 보석까지. 위 끝은 4번 휠 아버로 이어져 보석이 없다.
    {
      kind: 'arbor', owner: 'chronoDriveWheel', x: P.fourthArbor.x, y: P.fourthArbor.y,
      zTop: FOURTH_PIVOT_Z, zBottom: jewelSeatZ(BACK_PLATE_INNER_Z, 1, DRIVE_PIVOT_JEWEL_RADIUS),
      r: DRIVE_PIVOT_JEWEL_RADIUS, top: false, bottom: { mount: 'backPlate' },
    },
    // 전달 휠 셋: 위 끝은 트레인 브릿지 자유면에, 밑 끝은 뒤 플레이트에 박힌 보석에 앉는다.
    ...arborJewels(
      { chronoTransmissionA: P.transmissionA, chronoTransmissionC: P.transmissionC, chronoTransmissionD: P.transmissionD },
      TRAIN_BRIDGE_SEAT_Z, CHRONO_BOTTOM_JEWEL_Z,
    ).map((a): HardwareSpec => ({ ...a, top: { mount: 'trainBridge' }, bottom: { mount: 'backPlate' } })),
    // 클러치·크로노 센터: 밑 보석은 뒤 플레이트(Q8d), 위 보석은 크로노 휠 브릿지에 박힌다(Q8h).
    ...arborJewels(
      { chronoClutchWheel: P.clutchWheel, chronoCenterWheel: P.chronoCenter },
      CHRONO_TOP_JEWEL_Z, CHRONO_BOTTOM_JEWEL_Z,
    ).map((a): HardwareSpec => ({ ...a, top: { mount: 'chronoWheelBridge' }, bottom: { mount: 'backPlate' } })),
    // 역행 랙 둘과 카운터 스타 둘의 축은 크로노 휠 브릿지의 구멍(베어링)을 지나, 위 끝에 바늘로 가는 휠(핸드 웍스)을 싣는다.
    ...([
      ['chronoMainRack', P.mainRack, -9.41], ['chronoSplitRack', P.splitRack, -7.14],
      ['chronoMinuteStar', P.minuteCounter, -8.24], ['chronoHourStar', P.hourCounter, -8.71],
    ] as const).map(([owner, p, zTop]): HardwareSpec => ({
      kind: 'arbor', owner, x: p.x, y: p.y, zTop, zBottom: CHRONO_BOTTOM_JEWEL_Z, r: CHRONO_JEWEL_RADIUS,
      top: 'plain', bottom: { mount: 'backPlate' },
    })),
    ...studAxles(
      { chronoDrivingWheel: P.drivingArbor }, BACK_PLATE_INNER_Z, S.s5 + CHRONO_THICKNESS / 2 + 0.02, DRIVING_STUD_RADIUS,
    ),
    // 맨 밑 슬라이스(s6)의 브레이크·분 카운터 점퍼는 머리를 위로 두고 생크를 뒤 플레이트에 박는다(Q8d). 뒤에서 조이면 머리가 플레이트에 묻혔다.
    ...pivotScrews(parts, ['chronoBrake', 'chronoMinuteJumper'], CHRONO_THICKNESS / 2),
    // 리셋 해머·시 카운터 점퍼는 뒤 플레이트에 선 스터드에, 집게·아이솔레이터·스플릿 롤러는 크로노 휠 브릿지에 매달린 스터드에 건다.
    ...studScrews(parts, ['chronoResetHammer', 'chronoHourJumper'], CHRONO_THICKNESS / 2, BACK_PLATE_INNER_Z),
    ...studScrews(
      parts, ['chronoClampLeft', 'chronoClampRight', 'chronoIsolator', 'chronoSplitRoller'],
      CHRONO_THICKNESS / 2, BRIDGE_FACES.chronoWheelBridge[0],
    ),
  ];

  return {
    group, parts,
    driveWheel, transmissionA, transmissionC, transmissionD, drivingWheel,
    clutchWheel, clutchCarrier, brake,
    chronoCenter, secondsHeart, mainRackPinion, mainRack,
    splitWheel, splitHeart, splitRackPinion, splitRack, splitRoller,
    clampLeft, clampRight, isolator,
    minuteStar, minuteHeart, minuteJumper, hourFinger,
    hourStar, hourHeart, hourJumper, resetHammer: hammer,
    hardware,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 9. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/**
 * 크로노그래프 기구를 그래프에 배선한다.
 * 구동원은 시각이 아니라 크로노 상태(ChronoDriveState)다 — 크로노 센터 휠 각도가
 * 경과초의 순수 함수이고, 나머지는 전부 그 각도에서 유도된다.
 * 전달 트레인은 표시와 무관한 위상이라 크로노 센터 휠에서 역방향으로 유도해
 * (실제 잇수비·중심선 그대로) 초 트레인 그래프와의 결합을 피했다.
 */
export function registerChronograph(graph: MechanismGraph, h: ChronographHandle): void {
  const ids = CHRONO_IDS;
  const T = CHRONO_TEETH;
  const P = CHRONO_POS;

  // 크로노 센터 아버.
  graph.add(new ChronoWheelNode({ id: ids.chronoCenter, object: h.chronoCenter }));
  graph.add(new GearNode({
    id: ids.secondsHeart, driverId: ids.chronoCenter,
    driverTeeth: T.chronoCenter, teeth: T.chronoCenter, coaxial: true, object: h.secondsHeart,
  }));
  graph.add(new GearNode({
    id: ids.mainRackPinion, driverId: ids.chronoCenter,
    driverTeeth: T.chronoCenter, teeth: T.rackPinion, coaxial: true, object: h.mainRackPinion,
  }));
  graph.add(new RetrogradeRackNode({
    id: ids.mainRack, driverId: ids.mainRackPinion, object: h.mainRack,
  }));

  // 스플릿 아버.
  graph.add(new SplitWheelNode({ id: ids.splitWheel, object: h.splitWheel }));
  graph.add(new GearNode({
    id: ids.splitHeart, driverId: ids.splitWheel,
    driverTeeth: T.splitWheel, teeth: T.splitWheel, coaxial: true, object: h.splitHeart,
  }));
  graph.add(new GearNode({
    id: ids.splitRackPinion, driverId: ids.splitWheel,
    driverTeeth: T.splitWheel, teeth: T.rackPinion, coaxial: true, object: h.splitRackPinion,
  }));
  graph.add(new RetrogradeRackNode({
    id: ids.splitRack, driverId: ids.splitRackPinion, object: h.splitRack,
  }));
  graph.add(new CamFollowerNode({
    id: ids.splitRoller, driverId: ids.splitHeart,
    profile: heartCamProfile, geometry: SPLIT_ROLLER_GEOMETRY, object: h.splitRoller,
  }));

  // 전달 트레인 — 크로노 센터 휠에서 거꾸로 유도한다(잇수비·중심선은 실제 물림 그대로).
  graph.add(new GearNode({
    id: ids.clutchWheel, driverId: ids.chronoCenter,
    driverTeeth: T.chronoCenter, teeth: T.clutch,
    theta: angleBetween(P.chronoCenter, P.clutchWheel), object: h.clutchWheel,
  }));
  graph.add(new GearNode({
    id: ids.drivingWheel, driverId: ids.clutchWheel,
    driverTeeth: T.clutch, teeth: T.drivingWheel,
    theta: angleBetween(P.clutchWheel, P.drivingArbor), object: h.drivingWheel,
  }));
  graph.add(new GearNode({
    id: ids.transmissionD, driverId: ids.drivingWheel,
    driverTeeth: T.drivingWheel, teeth: T.transmission,
    theta: angleBetween(P.drivingArbor, P.transmissionD), object: h.transmissionD,
  }));
  graph.add(new GearNode({
    id: ids.transmissionC, driverId: ids.transmissionD,
    driverTeeth: T.transmission, teeth: T.transmission,
    theta: angleBetween(P.transmissionD, P.transmissionC), object: h.transmissionC,
  }));
  graph.add(new GearNode({
    id: ids.transmissionA, driverId: ids.transmissionC,
    driverTeeth: T.transmission, teeth: T.transmission,
    theta: angleBetween(P.transmissionC, P.transmissionA), object: h.transmissionA,
  }));
  graph.add(new GearNode({
    id: ids.driveWheel, driverId: ids.transmissionA,
    driverTeeth: T.transmissionPinion, teeth: T.driveWheel,
    theta: angleBetween(P.transmissionA, P.fourthArbor), object: h.driveWheel,
  }));

  // 분·시 카운터.
  graph.add(new ChronoCounterNode({
    id: ids.minuteStar, secondsPerStep: 60, teeth: T.minuteStar, object: h.minuteStar,
  }));
  graph.add(new GearNode({
    id: ids.minuteHeart, driverId: ids.minuteStar,
    driverTeeth: T.minuteStar, teeth: T.minuteStar, coaxial: true, object: h.minuteHeart,
  }));
  graph.add(new GearNode({
    id: ids.hourFinger, driverId: ids.minuteStar,
    driverTeeth: T.minuteStar, teeth: T.minuteStar, coaxial: true, object: h.hourFinger,
  }));
  graph.add(new JumperLeverNode({
    id: ids.minuteJumper, starId: ids.minuteStar, teeth: T.minuteStar, lift: 0.05,
    base: angleBetween(P.minuteJumper, P.minuteCounter), object: h.minuteJumper,
  }));
  graph.add(new ChronoCounterNode({
    id: ids.hourStar, secondsPerStep: 3600, teeth: T.hourStar, object: h.hourStar,
  }));
  graph.add(new GearNode({
    id: ids.hourHeart, driverId: ids.hourStar,
    driverTeeth: T.hourStar, teeth: T.hourStar, coaxial: true, object: h.hourHeart,
  }));
  graph.add(new JumperLeverNode({
    id: ids.hourJumper, starId: ids.hourStar, teeth: T.hourStar, lift: 0.18,
    base: angleBetween(P.hourJumper, P.hourCounter), object: h.hourJumper,
  }));

  // 컬럼 휠이 모는 레버들.
  graph.add(new ChronoLeverNode({
    id: ids.clutchCarrier, angles: CLUTCH_ANGLES, object: h.clutchCarrier,
  }));
  graph.add(new ChronoLeverNode({ id: ids.brake, angles: BRAKE_ANGLES, object: h.brake }));
  graph.add(new ChronoLeverNode({ id: ids.clampLeft, angles: CLAMP_ANGLES, object: h.clampLeft }));
  graph.add(new ChronoLeverNode({
    id: ids.clampRight,
    angles: {
      idle: -CLAMP_ANGLES.idle, running: -CLAMP_ANGLES.running,
      split: -CLAMP_ANGLES.split, stopped: -CLAMP_ANGLES.stopped,
    },
    object: h.clampRight,
  }));
  graph.add(new ChronoLeverNode({ id: ids.isolator, angles: ISOLATOR_ANGLES, object: h.isolator }));
  graph.add(new ChronoHammerNode({ id: ids.resetHammer, object: h.resetHammer }));
}

/** 크로노그래프 전용 그래프. 시간 기준은 렌더 경과초이고 구동 입력은 state뿐이다. */
export function buildChronographGraph(handle: ChronographHandle): MechanismGraph {
  const graph = new MechanismGraph();
  registerChronograph(graph, handle);
  return graph;
}

// ────────────────────────────────────────────────────────────────────────────
// 10. 다이얼이 읽는 기구 출력
// ────────────────────────────────────────────────────────────────────────────

/**
 * 기구 각도에서 유도한 앞면 다이얼 크로노 바늘 회전각(rotation.z, rad).
 * 카운터 각도는 스타 휠의 누적 회전이라 한 바퀴를 넘으면 2π 배수만큼 커진다
 * (표시는 같다). 리셋 애니메이션이 끝나는 순간에도 같은 이유로 2π 배수 차가 생긴다.
 */
export interface ChronoReadout {
  /** 더블 역행 초침(왼쪽 부채꼴). 메인 역행 랙 각도에서 나온다. */
  secondRad: number;
  /** 스플릿 초침(오른쪽 부채꼴). 스플릿 역행 랙 각도에서 나온다. */
  splitRad: number;
  /** 60분 카운터 바늘. 분 카운터 스타 각도 그대로다. */
  minuteRad: number;
  /** 12시간 카운터 바늘. 시 카운터 스타 각도 그대로다. */
  hourRad: number;
}

export function initialChronoReadout(): ChronoReadout {
  return {
    secondRad: -(RETRO_MAIN_START_DEG * DEG2RAD),
    splitRad: -(RETRO_SPLIT_START_DEG * DEG2RAD),
    minuteRad: 0,
    hourRad: 0,
  };
}

/**
 * 그래프 출력에서 다이얼 바늘 각도를 되읽는다.
 * 60분·12시간 카운터는 스타 잇수가 곧 눈금 수라 스타 각도가 그대로 바늘 각도이고,
 * 역행 초침 둘은 랙 각도를 각자의 부채꼴 시작각에 얹는다.
 */
export function readChronograph(out: ReadonlyMap<string, number>): ChronoReadout {
  const angle = (id: string): number => {
    const v = out.get(id);
    if (v === undefined) throw new Error(`chronograph: 그래프 출력에 '${id}'가 없다`);
    return v;
  };
  return {
    secondRad: retroHandAngle(angle(CHRONO_IDS.mainRack), RETRO_MAIN_START_DEG),
    splitRad: retroHandAngle(angle(CHRONO_IDS.splitRack), RETRO_SPLIT_START_DEG),
    minuteRad: angle(CHRONO_IDS.minuteStar),
    hourRad: angle(CHRONO_IDS.hourStar),
  };
}
