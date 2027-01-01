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
export const DRUM_SECONDS = 36;
/**
 * 멈춤 핀이 앵커에 걸리는 원의 반지름과, 앵커가 들려 바깥 턱을 벗어난 핀이 안쪽 턱에 걸릴 때까지 가는 거리(mm).
 * 그동안 드럼은 멜로디 앞의 빈자리를 DRUM_WARNING초만큼 먼저 돌아 쿼터를 기다린다.
 */
export const DRUM_STOP = { radius: 3.8, warning: 0.34 } as const;
export const DRUM_WARNING = (DRUM_STOP.warning / (TWO_PI * DRUM_STOP.radius)) * DRUM_SECONDS;
/**
 * 바깥 턱에 걸려 선 드럼이 풀린 뒤 첫 음까지(초). 안쪽 턱에서 기다리는 드럼의 핀도 아직 어느 해머의 꼬리에도 닿지 않아야 리피터가
 * 같은 해머를 쓸 수 있다. 마지막 음 뒤로는 0.235초를 더 돌고 잠긴다.
 */
export const DRUM_LEAD = 2;
/**
 * 드럼이 서기 전에 드럼의 캠이 시 랙의 훅을 여는 때와 닫는 때(초). 마지막 음이 울린 뒤에 랙이 떨어지고, 드럼이 서기 전에 훅이 다시
 * 내려와 있어야 시 축이 거두는 톱니를 잡는다.
 */
export const HOOK_OPEN = { from: 0.205, to: 0.035 } as const;
/** 멜로디 네 음 한 벌에 드럼이 도는 시간과, 쿼터마다 앞뒤로 더 도는 시간(ms). 열 벌과 네 쉼이 한 바퀴다. */
const SET_MS = 3200;
const QUARTER_REST_MS = 1000;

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

/** 발동하고 트레인이 돌기까지(초). 리피터는 슬라이드가 훅을 열어 랙이 스네일에 다 떨어진 뒤에 푼다. */
export const REPEATER_LEAD = 0.25;
/** 쿼터가 되고 드럼이 풀리기까지(초). 캠은 탈진기의 한 박자(0.2초)씩 걸어 오므로 앵커가 그만큼까지 늦게 떨어진다. */
export const SONNERIE_LEAD = 0.2;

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

/** strength는 타격의 세기 0~1이다. 비우면 온 힘(1)이다. */
export interface TimedStrike { seconds: number; gong: GongIndex; strength?: number }

/** 운행 한 번에 해머가 떨어지는 때(트레인이 돈 초). quarter는 드럼이 치는 멜로디, warned는 드럼이 그 안에서 미리 돌아 둔 시간이다. */
export function strikeTimes(run: StrikeCounts, quarter: QuarterIndex | null, warned = 0): TimedStrike[] {
  const base = quarter === null ? 0 : drumSecondsBefore(quarter) + warned;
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

/** 거버너 회전이 붙고 잦아드는 데 걸리는 시간(초). */
export const GOVERNOR_SPINUP = 0.35;
/**
 * 트레인이 dt초 사이에 turned초만큼 돌고 난 뒤 거버너에 붙은 회전(0~1). 턱에 걸리든 태엽이 떨어지든 트레인이 서면 스프링이 웨이트를
 * 접으며 잦아든다.
 */
export const governorSpin = (spin: number, turned: number, dt: number, spinup: number): number => (
  Math.max(0, Math.min(1, spin + turned / spinup) - Math.max(0, dt - turned) / spinup)
);

/** 그래프 노드가 읽는 타격 트레인의 상태. */
export interface StrikeDrive {
  /** 처음 조립한 뒤로 축마다 나아간 만큼(드럼은 초, 나머지는 걸음). */
  turned: StrikeCounts;
  /** 이번 발동에 떨어진 랙의 톱니 수와 그중 지금까지 팔레트가 돈 걸음. 떨어지지 않은 랙은 0이다. */
  fallen: StrikeCounts;
  gathered: StrikeCounts;
  /** 발동 뒤 흐른 시간(초). 발동한 적이 없으면 Infinity다. */
  sinceTrigger: number;
  /** 거버너에 붙은 회전 0~1. */
  spin: number;
  /** 이번 발동의 운행이 나아간 시간(초). 드럼이 안쪽 턱까지 미리 나서는 동안은 세지 않는다. */
  struck: number;
  /** 차임 알람의 드럼이 소네리 훅을 열어 시 랙을 떨어뜨린 뒤 흐른 시간(초). 이번 운행에 알람이 부르지 않았으면 null이다. */
  sinceCall: number | null;
  /** 드럼이 치는 멜로디와, 드럼이 그 안에서 미리 돌아 둔 시간(초). 리피터나 알람으로 발동했으면 null과 0이다. */
  quarter: QuarterIndex | null;
  headStart: number;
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
 * 다시 감으면 이어서 돈다. 앵커가 들리면 드럼이 안쪽 턱까지 미리 나서는 몫이 운행에 끼어든다. 드럼이 풀린 동안 뒤 축들은 선다.
 */
export class StrikeTrainDriver {
  /** 지금 운행을 걸 때까지 쌓인 걸음. */
  private home: StrikeCounts = NONE;
  private run: StrikeCounts = NONE;
  private quarter: QuarterIndex | null = null;
  /** 지금 운행을 건 뒤로 트레인이 돈 시간(초). 미리 나선 몫까지 센다. */
  private done = 0;
  /** 미리 나서는 몫이 끼어든 자리와 길이(초). */
  private stepAt = 0;
  private step = 0;
  /** 지금 운행을 걸 때까지 드럼이 다음 멜로디 안으로 미리 나서 둔 시간과, 지금 치는 멜로디가 시작할 때의 그 값(초). */
  private warned = 0;
  private headStart = 0;
  private triggeredAt = Number.NEGATIVE_INFINITY;
  private calledAt: number | null = null;
  private lead = 0;
  /** 드럼이 다음에 칠 쿼터. */
  private waiting: QuarterIndex = 1;
  private released: number | null = null;
  private sampledAt: number | null = null;
  private spin = 0;
  /** 화면에서 건너뛴 만큼 배럴이 더 풀어야 할 시간(초). */
  private owed = 0;
  /** 이번 운행에서 이미 알린 타격 수. */
  private announced = 0;

  get waitingQuarter(): QuarterIndex { return this.waiting; }

  /** 걸어 둔 운행 가운데 아직 돌지 않은 시간(초). */
  get remaining(): number { return runSeconds(this.run) + this.step - this.done; }

  /** 지금까지 미리 나선 몫과, 그것을 뺀 운행의 진행(초). */
  private get stepped(): number { return Math.min(this.step, Math.max(0, this.done - this.stepAt)); }

  private get struck(): number { return this.done - this.stepped; }

  /** 멜로디나 거둠이 아직 남아 있는지. 드럼이 미리 나서는 것만으로는 리피터를 막지 않는다. */
  get busy(): boolean { return runSeconds(this.run) - this.struck > EPSILON; }

  /** 드럼이 안쪽 턱까지 나서 있어, 앵커가 내려와 있고 침묵 레버가 놓으면 바로 도는지. */
  get drumReady(): boolean { return !this.busy && this.warned + this.stepped > DRUM_WARNING - EPSILON; }

  /** 시계를 처음 조립할 때 드럼을 다음 쿼터 앞에 맞춰 끼운다. */
  mountDrum(quarter: QuarterIndex): void {
    this.waiting = quarter;
    this.home = { ...NONE, drum: drumSecondsBefore(quarter) };
  }

  /** 다 돈 운행을 쌓아 두고 비운다. */
  private commit(): void {
    this.home = sum(this.home, { ...this.run, drum: this.run.drum + this.stepped });
    this.warned += this.stepped;
    this.step -= this.stepped;
    this.stepAt = 0;
    this.run = NONE;
    this.done = 0;
  }

  /**
   * 시각을 크게 돌려 쿼터를 여럿 건너뛰었을 때, 그동안 울렸을 멜로디만큼 드럼과 배럴을 돌려 quarter 앞에 세운다.
   * 한 쿼터씩 흐르는 동안에는 부르지 않는다. 어긋난 드럼은 정시의 높은 단에서 저절로 맞는다.
   */
  skipTo(quarter: QuarterIndex): void {
    if (quarter !== this.waiting) this.settle(quarter);
  }

  /** 시계를 다른 시각으로 옮겼을 때, 남은 운행은 울리지 않은 채 다 돈 것으로 치고 드럼을 quarter 앞에 세운다. */
  settle(quarter: QuarterIndex): void {
    this.finish();
    this.commit();
    this.quarter = null;
    const ahead = (drumMsBefore(quarter) - drumMsBefore(this.waiting)) / 1000 - this.warned;
    const missed = ahead < 0 ? ahead + DRUM_SECONDS : ahead;
    this.warned = 0;
    this.home = { ...this.home, drum: this.home.drum + missed };
    this.owed += missed;
    this.waiting = quarter;
  }

  /**
   * 바깥 턱이 핀을 놓았는지를 받는다. 놓인 드럼은 안쪽 턱까지 DRUM_WARNING초를 돌아 쿼터를 기다린다. 다 가기 전에 앵커가
   * 내려오면(태엽이 떨어져 있었을 때) 드럼은 간 자리에 다시 걸린다.
   */
  anchor(released: boolean): void {
    if (!released) this.step = this.stepped;
    else if (this.step === 0 && this.warned < DRUM_WARNING - EPSILON) {
      this.stepAt = Math.max(this.done, this.run.drum);
      this.step = DRUM_WARNING - this.warned;
    }
  }

  /**
   * 운행 하나를 건다. quarter가 있으면 드럼이 그 멜로디를 치고, 앵커 앞에서 미리 나서 둔 만큼은 덜 돈다. 앞 운행이 아직 돌고 있으면
   * 잠금이 풀리지 않아 false다.
   */
  trigger(run: StrikeCounts, quarter: QuarterIndex | null, elapsedSeconds: number): boolean {
    if (this.busy || runSeconds(run) <= 0) return false;
    this.commit();
    this.quarter = quarter;
    this.headStart = 0;
    this.announced = 0;
    this.triggeredAt = elapsedSeconds;
    this.calledAt = null;
    this.lead = quarter === null ? REPEATER_LEAD : SONNERIE_LEAD;
    this.run = run;
    if (quarter !== null) {
      this.headStart = this.warned;
      this.run = { ...run, drum: run.drum - this.warned };
      this.warned = 0;
      this.step = 0;
      this.waiting = ((quarter % 4) + 1) as QuarterIndex;
    }
    return true;
  }

  /**
   * 차임 알람의 드럼이 두 훅이 열린 시 랙을 떨어뜨린다. 멜로디가 아직 울리고 있으면 드럼의 캠이 떨어뜨릴 랙이 먼저 내려가 기다릴 뿐이고, 랙을 거두는
   * 중이었으면 다시 떨어진 랙을 처음부터 거둔다.
   */
  call(hour: number, elapsedSeconds: number): void {
    if (this.struck >= this.run.drum || this.run.hour === 0) {
      this.finish();
      this.trigger({ ...NONE, hour }, null, elapsedSeconds);
      this.lead = SONNERIE_LEAD;
    }
    this.calledAt = elapsedSeconds;
  }

  /** 돌고 있는 운행을 끝까지 돈 것으로 친다. 빨리 감은 시간이 다음 쿼터에 먼저 닿았을 때 쓴다. */
  finish(): void {
    this.owed += this.remaining;
    this.done += this.remaining;
  }

  /** 렌더 시간 dt초 동안 트레인이 돌 시간(초). 엔진이 이만큼 태엽을 푼다. */
  demand(dt: number, elapsedSeconds: number): number {
    return this.owed + Math.max(0, Math.min(dt, elapsedSeconds - this.triggeredAt - this.lead, this.remaining));
  }

  /** 앞으로 horizon초 안에 떨어질 해머를 한 번씩만 알려 준다. 태엽이 available초치밖에 없으면 그 뒤의 타격은 울리지 않는다. */
  takeStrikes(horizon: number, available: number): TimedStrike[] {
    const strikes = strikeTimes(this.run, this.quarter, this.headStart);
    const out: TimedStrike[] = [];
    while (this.announced < strikes.length) {
      const { seconds, gong } = strikes[this.announced];
      const wait = seconds + (seconds > this.stepAt ? this.step : 0) - this.done;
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
    const step = Math.min(this.remaining, turned - paid);
    this.spin = governorSpin(this.spin, paid + step, elapsedSeconds - (this.sampledAt ?? elapsedSeconds), GOVERNOR_SPINUP);
    this.sampledAt = elapsedSeconds;
    this.owed -= paid;
    this.done += step;
    // 배럴의 각에서 되읽은 시간이 소수점 끝에서 모자라 마지막 이를 덜 넘기지 않게 한다.
    if (this.remaining < EPSILON) this.done += this.remaining;
    const gathered = strikeProgress(this.run, this.struck);
    const total = sum(this.home, { ...gathered, drum: gathered.drum + this.stepped });
    return {
      turned: total, fallen: this.run, gathered,
      sinceTrigger: elapsedSeconds - this.triggeredAt, sinceCall: this.calledAt === null ? null : elapsedSeconds - this.calledAt,
      spin: this.spin, struck: this.struck, quarter: this.quarter, headStart: this.headStart,
      duration: this.lead + runSeconds(this.run),
      barrelAngle: runSeconds(total) * BARREL_RATE,
    };
  }
}

/** 움직이기 전의 상태(드럼은 1쿼터 앞에 서 있다). */
export const restingStrikeDrive = (): StrikeDrive => new StrikeTrainDriver().sample(0, 0);
