// 크로노그래프 조작과 경과 시간을 기구의 누적각(컬럼 휠·센터·스플릿 휠·카운터 아버)으로 옮기는 상태 드라이버
import type { Chronograph } from '../../core/chronograph';
import {
  CLAMP_LEFT_LEVER, COLUMNS, COLUMN_PHASE, COLUMN_STEP, HAMMER_LEVER, HOUR_DRIVE, MINUTE_DRIVE, columnLeverAngle, heartPushed, starSteps, wrap2pi,
} from './chronoLayout';
import { PAWLS, PUSHER_STROKE, columnPushed, type ColumnIndex, type PusherKey } from './chronoPushers';

const TWO_PI = Math.PI * 2;
/** 크로노 1초에 센터 휠이 도는 각(rad, 시계 방향이라 뺀다). */
const RAD_PER_SECOND = TWO_PI / 60;
/** 푸셔를 끝까지 누르는 시간과, 놓은 푸셔가 레버 스프링에 밀려 돌아오는 시간(초). */
export const PUSH_SECONDS = 0.1;
/** 집게를 풀면 롤러가 결합 캠의 나선을 타고 내려가 스플릿 휠을 메인에 맞추는 시간(초). */
export const CATCH_UP_SECONDS = 0.3;

/**
 * 기구가 한순간에 서 있는 자세. 이 값들에서 부품 각이 모두 나온다. 각은 누적값이라 몇 분을 재도 핑거가 스타를 넘긴 횟수가 남는다.
 */
export interface ChronoDriveState {
  /** 컬럼 휠 셋의 각(rad, 조립 위상 포함). */
  columns: readonly [number, number, number];
  /** 푸셔 둘이 들어간 거리(mm). 레버와 폴이 이 값에서 돈다. */
  pushers: Readonly<Record<PusherKey, number>>;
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

/** 푸셔가 travel번(정수면 쉬는 자리, 앞의 반은 누르는 중, 뒤의 반은 돌아오는 중) 움직였을 때 들어간 거리(mm). */
const strokeAt = (travel: number): number => PUSHER_STROKE * (1 - Math.abs(2 * (travel - Math.floor(travel)) - 1));
/** 그때까지 컬럼 휠이 넘어간 칸수. 돌아오는 폴은 이를 타 넘고 휠은 점퍼가 붙잡는다. */
function stepsAt(column: ColumnIndex, travel: number): number {
  const n = Math.floor(travel);
  if (travel === n) return n;
  const pushed = columnPushed(column, strokeAt(travel));
  return n + (travel - n < 0.5 ? pushed : Math.max(1, pushed));
}
const columnAt = (column: ColumnIndex, travel: number): number => COLUMN_PHASE[column] + COLUMNS[column].spin * COLUMN_STEP * stepsAt(column, travel);
/** 집게가 이만큼만 물고 있으면 스플릿 휠을 놓은 것으로 본다(rad). */
const CLAMP_FREE = CLAMP_LEFT_LEVER.limit! * 0.1;

/** 센터 아버의 각에서 분 카운터 스타의 각. 분 이송 아이들러의 핑거가 한 바퀴에 한 칸 넘긴다. */
export const minuteStarAngle = (center: number): number => -(TWO_PI / MINUTE_DRIVE.teeth) * starSteps(MINUTE_DRIVE, -center / TWO_PI);
/** 분 카운터 아버의 각에서 시 카운터 스타의 각. 핑거가 직접 밀어 반대로 돈다. */
export const hourStarAngle = (minuteArbor: number): number => (
  (TWO_PI / HOUR_DRIVE.teeth) * starSteps(HOUR_DRIVE, -minuteArbor / TWO_PI));

/** 크라운 푸셔가 from번에서 to번까지 움직이는 사이에 해머가 가장 깊이 내려간 각. 한 프레임에 골을 건너뛰어도 귀령을 놓치지 않는다. */
function deepestHammer(from: number, to: number): number {
  const steps = Math.max(1, Math.ceil((to - from) / 0.05));
  let deepest = 0;
  for (let i = 1; i <= steps; i += 1) {
    deepest = Math.max(deepest, columnLeverAngle(HAMMER_LEVER, columnAt(HAMMER_LEVER.column, from + ((to - from) * i) / steps)));
  }
  return deepest;
}

/** core Chronograph를 관찰해 기구의 누적각을 만든다. 프레임 사이의 상태는 여기에만 있고, 부품 각은 모두 이 상태의 순수 함수다. */
export class ChronoMechanismDriver {
  private state: ChronoDriveState = {
    columns: [COLUMN_PHASE[0], COLUMN_PHASE[1], COLUMN_PHASE[2]], pushers: { crown: 0, split: 0 }, center: 0, split: 0, minuteSlip: 0, hourSlip: 0, coupling: { slip: 0 },
  };
  private prev: { resets: number; elapsed: number; now: number; lag: number; running: boolean } | null = null;
  /** 두 푸셔가 지금까지 움직인 횟수(strokeAt의 travel). */
  private travel = { crown: 0, split: 0 };
  /** 경과 0초일 때의 센터 각. 시작·정지·귀령마다 각이 이어지게 다시 잡는다. */
  private zero = 0;
  /** 시작하는 순간 탈진기가 트레인을 붙들고 있던 만큼(초). */
  private startLag = 0;
  /** 집게가 스플릿 휠을 물고 있으면 true. */
  private held = false;
  /** 집게가 풀린 시각(초)과 그때 스플릿이 메인에 뒤처진 각(rad). */
  private release = { at: Number.NEGATIVE_INFINITY, lag: 0 };
  /** 메인과 나란히 도는 스플릿이 메인보다 앞서거나 뒤진 바퀴(rad, 2π의 배수). 붙잡힌 사이 메인이 귀령하면 생긴다. */
  private turns = 0;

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
    const { presses } = chrono;
    // 푸셔는 정해진 빠르기로 드나들고, 연달아 누른 것은 차례로 따라간다.
    const pace = prev ? Math.max(0, now - prev.now) / (2 * PUSH_SECONDS) : Infinity;
    const from = this.travel;
    this.travel = { crown: Math.min(presses.crown, from.crown + pace), split: Math.min(presses.split, from.split + pace) };
    const columns = PAWLS.map((p) => columnAt(p.column, this.travel[p.lever])) as [number, number, number];

    // 센터 아버: 클러치가 물린 동안 초 트레인을 따라가고, 풀리면 브레이크가 그 자리에 세운다.
    const resets = Math.floor(presses.crown / 3);
    const reset = prev !== null && resets !== prev.resets;
    if (prev && (reset || running !== prev.running)) {
      this.zero = s.center + (reset ? 0 : RAD_PER_SECOND * prev.elapsed);
      this.startLag = prev.lag;
    } else if (!prev) this.startLag = lagSeconds;
    let center = this.zero - RAD_PER_SECOND * (elapsed - (running ? lagSeconds - this.startLag : 0));

    // 해머가 하트캠 셋을 누르면 아버만 0점으로 돌아가고, 스타는 점퍼에 잡혀 제 골에 남는다.
    const hammer = prev ? deepestHammer(from.crown, this.travel.crown) : 0;
    const pushedCenter = heartPushed('center', center, hammer);
    this.zero += pushedCenter - center;
    center = pushedCenter;
    const minute = minuteStarAngle(center) + s.minuteSlip;
    const pushedMinute = heartPushed('minute', minute, hammer);
    const hour = hourStarAngle(pushedMinute) + s.hourSlip;
    const pushedHour = heartPushed('hour', hour, hammer);

    this.state = {
      columns, center,
      pushers: { crown: strokeAt(this.travel.crown), split: strokeAt(this.travel.split) },
      split: this.splitAngle(chrono, center, now, columnLeverAngle(CLAMP_LEFT_LEVER, columns[1]) > -CLAMP_FREE),
      minuteSlip: s.minuteSlip + pushedMinute - minute,
      hourSlip: s.hourSlip + pushedHour - hour,
      coupling: s.coupling,
    };
    this.prev = { resets, elapsed, now, lag: lagSeconds, running };
    return this.state;
  }

  private splitAngle(chrono: Chronograph, center: number, now: number, open: boolean): number {
    const from = this.state.split;
    if (chrono.splitLocked) {
      if (!this.held) {
        this.held = true;
        // core는 split()을 부른 순간의 경과초를 얼려 둔다. 그 뒤로 메인이 더 간 만큼을 되돌린 자리에서 집게가 문다.
        const behind = wrap2pi(RAD_PER_SECOND * (chrono.elapsedSeconds - chrono.splitSecond));
        return now - this.release.at < CATCH_UP_SECONDS ? from : center + this.turns + behind;
      }
      return from;
    }
    if (this.held && open) {
      this.held = false;
      // 결합 캠의 나선은 스플릿을 늘 앞으로만 데려간다. 붙잡힌 사이 메인이 귀령했으면 다음 0점까지 간다.
      const lag = wrap2pi(from - center);
      this.release = { at: now, lag };
      this.turns = from - lag - center;
    }
    if (this.held) return from;
    const t = Math.min(1, (now - this.release.at) / CATCH_UP_SECONDS);
    const lag = this.release.lag * (1 - t * t * (3 - 2 * t));
    // 메인이 0점으로 거꾸로 돌아가도 스플릿 스네일의 벽이 역행 레버에 걸려 0초보다 뒤로는 가지 않는다.
    return Math.min(center + this.turns + lag, TWO_PI * Math.ceil(from / TWO_PI - 1e-9));
  }
}

