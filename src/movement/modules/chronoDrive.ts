// 크로노그래프 조작과 경과 시간을 기구의 누적각(컬럼 휠·센터·스플릿 휠·카운터 아버)으로 옮기는 상태 드라이버
import type { Chronograph } from '../../core/chronograph';
import {
  CLAMP_LEFT_LEVER, COLUMN_PHASE, DEG, HAMMER_LEVER, HOUR_DRIVE, MINUTE_DRIVE, columnLeverAngle, heartPushed, starSteps, wrap2pi,
} from './chronoLayout';

const TWO_PI = Math.PI * 2;
/** 크로노 1초에 센터 휠이 도는 각(rad, 시계 방향이라 뺀다). */
const RAD_PER_SECOND = TWO_PI / 60;
/** 푸셔가 컬럼 휠을 돌리는 빠르기(rad/초). 한 걸음(30°)에 0.1초다. */
export const COLUMN_SPEED = 300 * DEG;
/** 집게를 풀면 롤러가 결합 캠의 나선을 타고 내려가 스플릿 휠을 메인에 맞추는 시간(초). */
export const CATCH_UP_SECONDS = 0.3;

/**
 * 기구가 한순간에 서 있는 자세. 이 값들에서 부품 각이 모두 나온다. 각은 누적값이라 몇 분을 재도 핑거가 스타를 넘긴 횟수가 남는다.
 */
export interface ChronoDriveState {
  /** 컬럼 휠 셋의 각(rad, 조립 위상 포함). */
  columns: readonly [number, number, number];
  /** 크로노 센터 아버와 스플릿 휠의 각(rad, 시계 방향이 −). */
  center: number;
  split: number;
  /** 카운터 아버가 스타에서 마찰로 미끄러진 각(rad). 귀령 해머가 아버만 돌려놓을 때 변한다. */
  minuteSlip: number;
  hourSlip: number;
  /** 전달 휠 1이 피니언 아버에서 마찰로 미끄러진 각(rad). 클러치 이가 물리는 순간 그래프가 맞춰 적는다. */
  coupling: { slip: number };
}

/** 그래프 state에서 이 구조체를 찾는 키. */
export const CHRONO_STATE_KEY = 'chrono';
export const chronoGraphState = (s: ChronoDriveState): Record<string, unknown> => ({ [CHRONO_STATE_KEY]: s });

/** 스플릿 컬럼 휠이 멈출 자리까지 이만큼 남으면 집게가 벌어져 스플릿 휠을 놓는다(rad). */
const CLAMP_OPENING = (() => {
  let left = 0;
  while (columnLeverAngle(CLAMP_LEFT_LEVER, COLUMN_PHASE[1] - left) > -CLAMP_LEFT_LEVER.limit! * 0.1) left += DEG / 2;
  return left;
})();

/** 센터 아버의 각에서 분 카운터 스타의 각. 분 이송 아이들러의 핑거가 한 바퀴에 한 칸 넘긴다. */
export const minuteStarAngle = (center: number): number => -(TWO_PI / MINUTE_DRIVE.teeth) * starSteps(MINUTE_DRIVE, -center / TWO_PI);
/** 분 카운터 아버의 각에서 시 카운터 스타의 각. 핑거가 직접 밀어 반대로 돈다. */
export const hourStarAngle = (minuteArbor: number): number => (
  (TWO_PI / HOUR_DRIVE.teeth) * starSteps(HOUR_DRIVE, -minuteArbor / TWO_PI));

/** 컬럼 휠이 from에서 to까지 도는 사이에 해머가 가장 깊이 내려간 각. 한 프레임에 골을 건너뛰어도 귀령을 놓치지 않는다. */
function deepestHammer(from: number, to: number): number {
  const steps = Math.max(1, Math.ceil((to - from) / (3 * DEG)));
  let deepest = 0;
  for (let i = 1; i <= steps; i += 1) deepest = Math.max(deepest, columnLeverAngle(HAMMER_LEVER, from + ((to - from) * i) / steps));
  return deepest;
}

/** core Chronograph를 관찰해 기구의 누적각을 만든다. 프레임 사이의 상태는 여기에만 있고, 부품 각은 모두 이 상태의 순수 함수다. */
export class ChronoMechanismDriver {
  private state: ChronoDriveState = {
    columns: [COLUMN_PHASE[0], COLUMN_PHASE[1], COLUMN_PHASE[2]], center: 0, split: 0, minuteSlip: 0, hourSlip: 0, coupling: { slip: 0 },
  };
  private prev: { targets: number[]; elapsed: number; now: number; lag: number; running: boolean } | null = null;
  /** 경과 0초일 때의 센터 각. 시작·정지·귀령마다 각이 이어지게 다시 잡는다. */
  private zero = 0;
  /** 시작하는 순간 탈진기가 트레인을 붙들고 있던 만큼(초). */
  private startLag = 0;
  /** 집게가 스플릿 휠을 물고 있으면 true. */
  private held = false;
  /** 집게가 풀린 시각(초)과 그때 스플릿이 메인에 뒤처진 각(rad). */
  private release = { at: Number.NEGATIVE_INFINITY, lag: 0 };

  get current(): ChronoDriveState {
    return this.state;
  }

  /**
   * now는 렌더 경과초로, 레버가 움직이는 빠르기를 정한다. lagSeconds는 탈진기가 아직 놓아주지 않은 트레인 시간(초)이다 —
   * 센터 휠은 초 트레인에 물려 있어 경과 시간보다 그만큼 늦게, 박자마다 걸어간다.
   */
  sample(chrono: Chronograph, now: number, lagSeconds = 0): ChronoDriveState {
    const prev = this.prev;
    const s = this.state;
    const elapsed = chrono.elapsedSeconds;
    const { running } = chrono;
    const targets = chrono.columnWheelAngles.map((a, i) => a * DEG + COLUMN_PHASE[i]);
    const travel = prev ? Math.max(0, now - prev.now) * COLUMN_SPEED : Infinity;
    const columns = targets.map((t, i) => (prev ? Math.min(t, s.columns[i] + travel) : t)) as [number, number, number];

    // 센터 아버: 클러치가 물린 동안 초 트레인을 따라가고, 풀리면 브레이크가 그 자리에 세운다.
    const reset = prev !== null && (targets[2] !== prev.targets[2] || elapsed < prev.elapsed);
    if (prev && (reset || running !== prev.running)) {
      this.zero = s.center + (reset ? 0 : RAD_PER_SECOND * prev.elapsed);
      this.startLag = prev.lag;
    } else if (!prev) this.startLag = lagSeconds;
    let center = this.zero - RAD_PER_SECOND * (elapsed - (running ? lagSeconds - this.startLag : 0));

    // 해머가 하트캠 셋을 누르면 아버만 0점으로 돌아가고, 스타는 점퍼에 잡혀 제 골에 남는다.
    const hammer = prev ? deepestHammer(s.columns[2], columns[2]) : 0;
    const pushedCenter = heartPushed('center', center, hammer);
    this.zero += pushedCenter - center;
    center = pushedCenter;
    const minute = minuteStarAngle(center) + s.minuteSlip;
    const pushedMinute = heartPushed('minute', minute, hammer);
    const hour = hourStarAngle(pushedMinute) + s.hourSlip;
    const pushedHour = heartPushed('hour', hour, hammer);

    this.state = {
      columns, center,
      split: this.splitAngle(chrono, center, now, columns[1] >= targets[1] - CLAMP_OPENING),
      minuteSlip: s.minuteSlip + pushedMinute - minute,
      hourSlip: s.hourSlip + pushedHour - hour,
      coupling: s.coupling,
    };
    this.prev = { targets, elapsed, now, lag: lagSeconds, running };
    return this.state;
  }

  private splitAngle(chrono: Chronograph, center: number, now: number, settled: boolean): number {
    const from = this.state.split;
    if (chrono.splitLocked) {
      if (!this.held) {
        this.held = true;
        // core는 split()을 부른 순간의 경과초를 얼려 둔다. 그 뒤로 메인이 더 간 만큼을 되돌린 자리에서 집게가 문다.
        const behind = wrap2pi(RAD_PER_SECOND * (chrono.elapsedSeconds - chrono.splitSecond));
        return now - this.release.at < CATCH_UP_SECONDS ? from : center + behind;
      }
      return from;
    }
    if (this.held && settled) {
      this.held = false;
      this.release = { at: now, lag: wrap2pi(from - center) };
    }
    if (this.held) return from;
    const t = Math.min(1, (now - this.release.at) / CATCH_UP_SECONDS);
    const lag = this.release.lag * (1 - t * t * (3 - 2 * t));
    // 메인이 0점으로 거꾸로 돌아가도 스플릿 스네일의 벽이 역행 레버에 걸려 0초보다 뒤로는 가지 않는다.
    return Math.min(center + lag, TWO_PI * Math.ceil(from / TWO_PI - 1e-9));
  }
}

