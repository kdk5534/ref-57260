// 타격 트레인의 축 자리·잇수·박자와, 배럴이 돈 만큼 드럼·시·쿼터·분 축을 차례로 돌리는 운행표(순수 계산)
import { circleMeet, direction, polar, type Pt } from './planarContact';
import { westminsterQuarter, type GongIndex } from '../../core/striking';
import { STRIKING_BARREL_TURNS, STRIKING_RUN_SECONDS } from '../../core/timeEngine';

const TWO_PI = Math.PI * 2;

// ────────────────────────────────────────────────────────────────────────────
// 1. 잇수와 자리
// ────────────────────────────────────────────────────────────────────────────

/** 차동 바깥 이와 분 피니언의 모듈, 유성 열의 모듈(mm). */
export const STRIKE_MODULE = 0.16;
export const PLANET_MODULE = 0.14;
/** 차동 셋의 태양·유성·링 안쪽 이. 링 30 : 태양 10이라 캐리어는 태양의 1/4과 링의 3/4을 더한 만큼 돈다. */
export const PLANET_TEETH = { sun: 10, planet: 10, ring: 30 } as const;

/**
 * 트레인의 잇수. 드럼이 첫 차동의 링이고, 드럼이 잠기면 태양이 시 차동의 캐리어를 돌린다. 시 축이 잠기면 그 링이 이륜을 거쳐
 * 쿼터 차동의 캐리어를, 쿼터 축까지 잠기면 그 링이 분 피니언을 돌린다.
 */
export const STRIKE_TEETH = {
  drumCarrier: 41, drumSun: 30, hourCarrier: 36, hourRing: 40, transfer: 20, quarterCarrier: 32, quarterRing: 39, minutePinion: 15,
} as const;

const mesh = (a: number, b: number): number => ((a + b) * STRIKE_MODULE) / 2;
const T = STRIKE_TEETH;

/** 드럼 축. 이 아래의 자리는 부품끼리·케이스·투르비용과의 틈을 모두 지키는 배치를 한꺼번에 탐색해 얻은 값이다(context-notes Q9f). */
const DRUM: Pt = [11.2536, -30.8316];
const HOUR: Pt = polar(mesh(T.drumSun, T.hourCarrier), direction(DRUM, [16.44267, -29.85554]), DRUM);
const QUARTER: Pt = [14.65536, -21.09424];
const MINUTE: Pt = polar(mesh(T.quarterRing, T.minutePinion), direction(QUARTER, [18.91352, -21.82201]), QUARTER);
/** 시 차동의 링에서 쿼터 차동의 캐리어로 건너가는 이륜. 두 축간거리가 만나는 자리다. */
const TRANSFER: Pt = circleMeet(HOUR, mesh(T.hourRing, T.transfer), QUARTER, mesh(T.transfer, T.quarterCarrier), 1);
/** 배럴에서 건너온 이륜이 드럼 차동의 캐리어에 물리는 자리. */
const INPUT: Pt = polar(mesh(41, T.drumCarrier), direction(DRUM, [4.71403, -30.31385]), DRUM);

export const STRIKE_POS = { drum: DRUM, hour: HOUR, quarter: QUARTER, minute: MINUTE, transfer: TRANSFER, input: INPUT } as const;

/** 배럴에서 투르비용 아래쪽을 돌아 건너오는 열: 모듈과 잇수(중간 휠 → 이륜 → 이륜 → 차동 입력 휠의 아랫단, 윗단). */
export const CROSSING = { module: 0.3, start: 36, first: 43, second: 26, input: 28, output: 41 } as const;
const cross = (a: number, b: number): number => ((a + b) * CROSSING.module) / 2;
/** 타격 배럴의 중간 휠이 from에 있을 때 이륜 둘이 서는 자리. */
export function crossingPositions(from: Pt): { first: Pt; second: Pt } {
  const first = polar(cross(CROSSING.start, CROSSING.first), direction(from, [-11.87, -22.95]), from);
  const second = circleMeet(first, cross(CROSSING.first, CROSSING.second), INPUT, cross(CROSSING.second, CROSSING.input), -1);
  return { first, second };
}

/** 그래프 노드 id. 시·쿼터·분은 팔레트와 캠이 박힌 축이다. */
export const STRIKE_IDS = {
  first: 'strikeTransferA', second: 'strikeTransferB', input: 'strikeInput',
  drumCarrier: 'strikeDrumCarrier', drum: 'strikeDrum', drumSun: 'strikeDrumSun',
  hourCarrier: 'strikeHourCarrier', hour: 'strikeHour', hourRing: 'strikeHourRing', transfer: 'strikeTransferC',
  quarterCarrier: 'strikeQuarterCarrier', quarter: 'strikeQuarter', quarterRing: 'strikeQuarterRing', minute: 'strikeMinute',
} as const;

/** 해머 i의 세로 아버. */
export const HAMMER_POS: readonly Pt[] = [
  [20.75176, -25.81766], [17.64375, -26.28985], [14.49756, -26.99048], [13.56332, -25.50248], [12.73192, -23.95995],
];

// ────────────────────────────────────────────────────────────────────────────
// 2. 박자 — 조속기가 배럴 쪽에 하나뿐이라 어느 축이 돌아도 배럴의 빠르기는 같다
// ────────────────────────────────────────────────────────────────────────────

/** 드럼이 한 바퀴 도는 시간(초). */
export const DRUM_SECONDS = 33;
/**
 * 드럼이 풀린 뒤 첫 음까지(초). 멈춰 선 드럼의 핀이 아직 어느 해머의 꼬리에도 닿지 않아야 리피터가 같은 해머를 쓸 수 있다.
 * 마지막 음 뒤로는 해머가 튀어 돌아올 만큼(0.11초)만 더 돌고 잠긴다.
 */
export const DRUM_LEAD = 1.3;
/** 멜로디 네 음 한 벌에 드럼이 도는 시간과, 쿼터마다 앞뒤로 더 도는 시간(ms). 열 벌과 네 쉼이 한 바퀴다. */
const SET_MS = 3200;
const QUARTER_REST_MS = 250;

const CARRIER = (PLANET_TEETH.sun + PLANET_TEETH.ring) / PLANET_TEETH.sun;
const CARRIER_TO_RING = (PLANET_TEETH.sun + PLANET_TEETH.ring) / PLANET_TEETH.ring;
/** 드럼이 초당 도는 바퀴를 1로 볼 때 각 몸체의 빠르기. 앞 축이 잠겨 그 몸체가 도는 동안의 값이다. */
export const STRIKE_RATE = (() => {
  const drumCarrier = 1 / CARRIER_TO_RING;
  const hourCarrier = drumCarrier * CARRIER * (T.drumSun / T.hourCarrier);
  const quarterCarrier = hourCarrier * CARRIER_TO_RING * (T.hourRing / T.quarterCarrier);
  return {
    drumCarrier, hour: hourCarrier * CARRIER, quarter: quarterCarrier * CARRIER,
    minute: quarterCarrier * CARRIER_TO_RING * (T.quarterRing / T.minutePinion),
  } as const;
})();

/** 팔레트의 갈래 수. 한 갈래가 톱니 하나를 거두고 해머를 한 번(쿼터는 두 번) 든다. */
export const PALLET_ARMS = { hour: 3, quarter: 3, minute: 6 } as const;
/** 랙으로 세는 세 섹션. */
export type StrikeSection = 'hour' | 'quarter' | 'minute';
export const SECTIONS: readonly StrikeSection[] = ['hour', 'quarter', 'minute'];

/** 한 걸음(팔레트 한 갈래)에 걸리는 시간(초). */
export const STEP_SECONDS: Readonly<Record<StrikeSection, number>> = {
  hour: DRUM_SECONDS / (STRIKE_RATE.hour * PALLET_ARMS.hour),
  quarter: DRUM_SECONDS / (STRIKE_RATE.quarter * PALLET_ARMS.quarter),
  minute: DRUM_SECONDS / (STRIKE_RATE.minute * PALLET_ARMS.minute),
};
/** 한 걸음 가운데 캠이 해머를 놓는 자리(0~1)와 그 해머. 쿼터는 딩(3번)과 동(1번) 두 번이다. */
export const STEP_STRIKES: Readonly<Record<StrikeSection, ReadonlyArray<{ at: number; gong: GongIndex }>>> = {
  hour: [{ at: 0.65, gong: 0 }], quarter: [{ at: 0.4, gong: 3 }, { at: 0.8, gong: 1 }], minute: [{ at: 0.8, gong: 1 }],
};
/** 한 걸음 가운데 팔레트가 톱니를 넘기는 자리(0~1). 턱에 걸려 쉬는 갈래의 90° 앞이 부채꼴 쪽이다. */
export const STEP_GATHER: Readonly<Record<StrikeSection, number>> = {
  hour: (0.25 * PALLET_ARMS.hour) % 1, quarter: (0.25 * PALLET_ARMS.quarter) % 1, minute: (0.25 * PALLET_ARMS.minute) % 1,
};

/** 발동하고 트레인이 돌기까지(초). 리피터는 랙이 스네일에 다 떨어진 뒤에 푼다. */
export const REPEATER_LEAD = 0.2;

// ────────────────────────────────────────────────────────────────────────────
// 3. 드럼 — 멜로디의 단일 출처는 core/striking.ts
// ────────────────────────────────────────────────────────────────────────────

export type QuarterIndex = 1 | 2 | 3 | 4;
export const QUARTERS: readonly QuarterIndex[] = [1, 2, 3, 4];
/** 드럼이 쿼터 q 앞에 서기까지 도는 시간(ms). 쿼터 q는 q벌을 친다. */
const drumMsBefore = (quarter: number): number => ((quarter * (quarter - 1)) / 2) * SET_MS + (quarter - 1) * QUARTER_REST_MS;
/** 쿼터 q의 멜로디가 시작하는 자리와, 그 멜로디를 치고 다시 설 때까지(드럼이 도는 초). */
export const drumSecondsBefore = (quarter: QuarterIndex): number => drumMsBefore(quarter) / 1000;
export const drumSecondsFor = (quarter: QuarterIndex): number => (drumMsBefore(quarter + 1) - drumMsBefore(quarter)) / 1000;

/** 드럼에 박힌 핀 하나. 첫 쿼터가 풀린 때부터 그 음이 울릴 때까지 드럼이 도는 시간이 자리를 정한다. */
export interface DrumPin { quarter: QuarterIndex; note: number; gong: 1 | 2 | 3 | 4; seconds: number }
export const DRUM_PINS: readonly DrumPin[] = QUARTERS.flatMap((quarter) => westminsterQuarter(quarter).map((e, note) => ({
  quarter, note, gong: e.gong as 1 | 2 | 3 | 4, seconds: drumSecondsBefore(quarter) + DRUM_LEAD + e.atMs / 1000,
})));

// ────────────────────────────────────────────────────────────────────────────
// 4. 운행표
// ────────────────────────────────────────────────────────────────────────────

/** 한 번 발동해 돌 만큼: 드럼은 도는 시간(초), 나머지는 랙이 떨어진 톱니 수. */
export interface StrikeCounts { drum: number; hour: number; quarter: number; minute: number }
const NONE: StrikeCounts = { drum: 0, hour: 0, quarter: 0, minute: 0 };
const KEYS = ['drum', 'hour', 'quarter', 'minute'] as const;
const secondsPer: StrikeCounts = { drum: 1, ...STEP_SECONDS };

export const runSeconds = (run: StrikeCounts): number => KEYS.reduce((total, key) => total + run[key] * secondsPer[key], 0);

/** 트레인이 seconds 동안 돌았을 때 축마다 나아간 만큼. 드럼 → 시 → 쿼터 → 분 순서로 앞 축이 잠겨야 다음 축이 돈다. */
export function strikeProgress(run: StrikeCounts, seconds: number): StrikeCounts {
  let left = seconds;
  const out = { ...NONE };
  for (const key of KEYS) {
    const span = run[key] * secondsPer[key];
    out[key] = left >= span - 1e-9 ? run[key] : left / secondsPer[key];
    left = Math.max(0, left - span);
  }
  return out;
}

export interface TimedStrike { seconds: number; gong: GongIndex }

/** 운행 한 번에 해머가 떨어지는 때(트레인이 돈 초). quarter는 드럼이 치는 멜로디다. */
export function strikeTimes(run: StrikeCounts, quarter: QuarterIndex | null): TimedStrike[] {
  const base = quarter === null ? 0 : drumSecondsBefore(quarter);
  const out: TimedStrike[] = quarter === null ? [] : DRUM_PINS.filter((p) => p.quarter === quarter)
    .map((p) => ({ seconds: p.seconds - base, gong: p.gong }));
  let start = run.drum;
  for (const section of SECTIONS) {
    for (let i = 0; i < run[section]; i += 1) {
      for (const { at, gong } of STEP_STRIKES[section]) out.push({ seconds: start + (i + at) * STEP_SECONDS[section], gong });
    }
    start += run[section] * STEP_SECONDS[section];
  }
  return out;
}

/** 그래프 노드가 읽는 타격 트레인의 상태. */
export interface StrikeDrive {
  /** 처음 조립한 뒤로 축마다 나아간 만큼(드럼은 초, 나머지는 걸음). */
  turned: StrikeCounts;
  /** 이번 발동에 떨어진 랙의 톱니 수와 그중 지금까지 팔레트가 돈 걸음. 떨어지지 않은 랙은 0이다. */
  fallen: StrikeCounts;
  gathered: StrikeCounts;
  /** 발동 뒤 흐른 시간(초). 발동한 적이 없으면 Infinity다. */
  sinceTrigger: number;
  /** 트레인이 풀린 뒤로 돈 시간과 남은 시간(초). 멈춰 있으면 남은 시간이 0이다. */
  running: number;
  remaining: number;
  /** 드럼이 치는 멜로디. 리피터로 발동했으면 null이다. */
  quarter: QuarterIndex | null;
  /** 발동부터 다 돌기까지 걸리는 시간(초). */
  duration: number;
  /** 배럴에서 힘을 내는 축이 처음부터 돈 각(rad, 앞에서 볼 때 반시계 +). */
  barrelAngle: number;
}

/** 트레인이 1초 도는 동안 배럴이 도는 각(rad). */
export const BARREL_RATE = (TWO_PI * STRIKING_BARREL_TURNS) / STRIKING_RUN_SECONDS;

const EPSILON = 1e-6;
const sum = (a: StrikeCounts, b: StrikeCounts): StrikeCounts => ({
  drum: a.drum + b.drum, hour: a.hour + b.hour, quarter: a.quarter + b.quarter, minute: a.minute + b.minute,
});

/**
 * 타격 기구 구동기. 발동하면 랙이 떨어진 만큼의 운행을 걸고, 배럴이 풀린 만큼만 축을 돌린다. 태엽이 떨어지면 그 자리에 서고
 * 다시 감으면 이어서 돈다.
 */
export class StrikeTrainDriver {
  /** 지금 운행을 걸 때까지 쌓인 걸음. */
  private home: StrikeCounts = NONE;
  private run: StrikeCounts = NONE;
  private quarter: QuarterIndex | null = null;
  /** 지금 운행에서 트레인이 돈 시간(초). */
  private done = 0;
  private triggeredAt = Number.NEGATIVE_INFINITY;
  private lead = 0;
  /** 드럼이 다음에 칠 쿼터. */
  private waiting: QuarterIndex = 1;
  private released: number | null = null;
  /** 화면에서 건너뛴 만큼 배럴이 더 풀어야 할 시간(초). */
  private owed = 0;
  /** 이번 운행에서 이미 알린 타격 수. */
  private announced = 0;

  get waitingQuarter(): QuarterIndex { return this.waiting; }

  /** 걸어 둔 운행 가운데 아직 돌지 않은 시간(초). */
  get remaining(): number { return runSeconds(this.run) - this.done; }

  get busy(): boolean { return this.remaining > EPSILON; }

  /** 시계를 처음 조립할 때 드럼을 다음 쿼터 앞에 맞춰 끼운다. */
  mountDrum(quarter: QuarterIndex): void {
    this.waiting = quarter;
    this.home = { ...NONE, drum: drumSecondsBefore(quarter) };
  }

  /** 드럼이 quarter를 칠 차례가 될 때까지 돌려 보낼 시간(초). 침묵이나 시각 조정으로 건너뛴 쿼터가 있을 때만 생긴다. */
  private catchUp(quarter: QuarterIndex): number {
    const turn = DRUM_SECONDS * 1000;
    return ((drumMsBefore(quarter) - drumMsBefore(this.waiting) + turn) % turn) / 1000;
  }

  /** 운행 하나를 건다. 앞 운행이 아직 돌고 있으면 잠금이 풀리지 않아 false다. */
  trigger(run: StrikeCounts, quarter: QuarterIndex | null, elapsedSeconds: number): boolean {
    if (this.busy || runSeconds(run) <= 0) return false;
    this.home = sum(this.home, this.run);
    if (quarter !== null) {
      const missed = this.catchUp(quarter);
      this.home = { ...this.home, drum: this.home.drum + missed };
      this.owed += missed;
      this.waiting = ((quarter % 4) + 1) as QuarterIndex;
    }
    this.run = run;
    this.quarter = quarter;
    this.done = 0;
    this.announced = 0;
    this.triggeredAt = elapsedSeconds;
    this.lead = quarter === null ? REPEATER_LEAD : 0;
    return true;
  }

  /** 돌고 있는 운행을 끝까지 돈 것으로 친다. 빨리 감은 시간이 다음 쿼터에 먼저 닿았을 때 쓴다. */
  finish(): void {
    this.owed += this.remaining;
    this.done = runSeconds(this.run);
  }

  /** 렌더 시간 dt초 동안 트레인이 돌 시간(초). 엔진이 이만큼 태엽을 푼다. */
  demand(dt: number, elapsedSeconds: number): number {
    return this.owed + Math.max(0, Math.min(dt, elapsedSeconds - this.triggeredAt - this.lead, this.remaining));
  }

  /** 앞으로 horizon초 안에 떨어질 해머를 한 번씩만 알려 준다. 태엽이 available초치밖에 없으면 그 뒤의 타격은 울리지 않는다. */
  takeStrikes(horizon: number, available: number): TimedStrike[] {
    const strikes = strikeTimes(this.run, this.quarter);
    const out: TimedStrike[] = [];
    while (this.announced < strikes.length) {
      const { seconds, gong } = strikes[this.announced];
      const wait = seconds - this.done;
      if (wait > Math.min(horizon, available - this.owed)) break;
      out.push({ seconds: Math.max(0, wait), gong });
      this.announced += 1;
    }
    return out;
  }

  /** 배럴에서 힘을 내는 축이 돈 각에서 축마다의 자리를 읽는다. 잠긴 트레인은 배럴이 어디에 있든 서 있다. */
  sample(releasedAngle: number, elapsedSeconds: number): StrikeDrive {
    const turned = Math.max(0, releasedAngle - (this.released ?? releasedAngle)) / BARREL_RATE;
    this.released = releasedAngle;
    const paid = Math.min(this.owed, turned);
    this.owed -= paid;
    this.done = Math.min(runSeconds(this.run), this.done + turned - paid);
    // 배럴의 각에서 되읽은 시간이 소수점 끝에서 모자라 마지막 이를 덜 넘기지 않게 한다.
    if (this.remaining < EPSILON) this.done = runSeconds(this.run);
    const gathered = strikeProgress(this.run, this.done);
    const total = sum(this.home, gathered);
    return {
      turned: total, fallen: this.run, gathered,
      sinceTrigger: elapsedSeconds - this.triggeredAt,
      running: this.done, remaining: this.remaining, quarter: this.quarter,
      duration: this.lead + runSeconds(this.run),
      barrelAngle: runSeconds(total) * BARREL_RATE,
    };
  }
}

/** 움직이기 전의 상태(드럼은 1쿼터 앞에 서 있다). */
export const restingStrikeDrive = (): StrikeDrive => new StrikeTrainDriver().sample(0, 0);
