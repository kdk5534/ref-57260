// 배럴이 돌리는 타격 트레인 — 차동 셋의 회전, 박자, 핀과 캠이 해머를 놓는 자리, 뒤 축을 막는 별을 검증하는 테스트
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { pathLoops } from '../src/geometry/outlineUnion';
import { StrikingEngine, type SonnerieMode } from '../src/core/striking';
import {
  BARREL_RATE, DRUM_PINS, DRUM_SECONDS, DRUM_WARNING, drumSecondsBefore, drumSecondsFor, HAMMER_POS, PALLET_ARMS, PLANET_TEETH, QUARTERS,
  REPEATER_LEAD, runSeconds, SONNERIE_LEAD, STEP_SECONDS, STRIKE_MODULE, STRIKE_POS, STRIKE_TEETH, strikeTimes, StrikeTrainDriver,
  type StrikeCounts, type StrikeDrive,
} from '../src/movement/modules/strikePlan';
import {
  camFrame, camLift, camOutline, camTail, CAM_TAIL_WIDTH, drumLift, HAMMER_CAMS, HAMMER_FALL, HAMMER_LIFT, hammerSwing,
} from '../src/movement/modules/strikeContacts';
import { guardStarOutline, palletAngle, PALLET_TURN, rackOutline } from '../src/movement/modules/strikeRacks';
import { distance, loopDistance, turnLoop, type Loop, type Pt } from '../src/movement/modules/planarContact';
import { buildMotionWorks, buildMotionWorksGraph } from '../src/movement/modules/motionWorks';
import { buildRepeater, RACKS, registerRepeater, repeaterRun } from '../src/movement/modules/repeater';
import { buildSonnerie, registerSonnerie, sonnerieRun, strikeGraphState } from '../src/movement/modules/sonnerie';
import { buildStrikeWorks, registerStrikeWorks } from '../src/movement/modules/strikeWorks';

const TWO_PI = Math.PI * 2;
const mats = createMaterials();
const repeater = buildRepeater(mats);
const sonnerie = buildSonnerie(mats);
const works = buildStrikeWorks(mats);
const graph = buildMotionWorksGraph(buildMotionWorks(mats));
registerRepeater(graph, repeater);
registerSonnerie(graph, sonnerie);
registerStrikeWorks(graph, works);

const evaluate = (drive: StrikeDrive): void => { graph.evaluate(0, strikeGraphState(drive)); };
const oracle = (hour: number, minute: number, mode: SonnerieMode = 'grande') => {
  const engine = new StrikingEngine();
  engine.config = { mode, nightSilence: false };
  const at = new Date(Date.UTC(2026, 0, 1, hour, minute));
  return engine.update(new Date(at.getTime() - 1000), at, 'UTC');
};
/** 변을 step 간격으로 쪼갠 점들. */
const dense = (loop: Loop, step = 0.02): Pt[] => loop.flatMap((p, i) => {
  const q = loop[(i + 1) % loop.length];
  const n = Math.max(1, Math.ceil(distance(p, q) / step));
  return Array.from({ length: n }, (_, k): Pt => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
});

/** 구동기를 dt초마다 배럴이 풀린 만큼 흘리며 상태를 넘긴다. */
function play(driver: StrikeTrainDriver, seconds: number, dt: number, seen: (drive: StrikeDrive, t: number) => void): void {
  const clock = clocks.get(driver) ?? { t: 0, released: 0 };
  clocks.set(driver, clock);
  for (const end = clock.t + seconds; clock.t < end - 1e-9;) {
    clock.t += dt;
    clock.released += driver.demand(dt, clock.t) * BARREL_RATE;
    seen(driver.sample(clock.released, clock.t), clock.t);
  }
}
const clocks = new Map<StrikeTrainDriver, { t: number; released: number }>();
const newDriver = (): StrikeTrainDriver => {
  const driver = new StrikeTrainDriver();
  driver.sample(0, 0);
  return driver;
};

describe('차동 셋을 지나는 회전', () => {
  it('축간거리가 잇수 합 × 모듈 / 2와 같다', () => {
    const T = STRIKE_TEETH;
    const P = STRIKE_POS;
    for (const [a, b, sum] of [
      [P.drum, P.hour, T.drumSun + T.hourCarrier], [P.hour, P.transfer, T.hourRing + T.transfer],
      [P.transfer, P.quarter, T.transfer + T.quarterCarrier], [P.quarter, P.minute, T.quarterRing + T.minutePinion],
    ] as const) expect(distance(a, b)).toBeCloseTo((sum * STRIKE_MODULE) / 2, 9);
    expect(PLANET_TEETH.ring).toBe(PLANET_TEETH.sun + 2 * PLANET_TEETH.planet);
  });

  it('분 축은 물림으로만 도는데도, 드럼·시·쿼터 축이 잠긴 뒤에만 돌아 분 랙의 톱니 수와 정확히 맞는다', () => {
    const driver = newDriver();
    const check = (drive: StrikeDrive): void => {
      evaluate(drive);
      expect(works.cams.minute.rotation.z).toBeCloseTo(palletAngle('minute', drive.turned.minute), 6);
      expect(repeater.minutePallet.rotation.z).toBeCloseTo(palletAngle('minute', drive.turned.minute), 6);
    };
    // 멜로디와 시각 타종이 도는 동안에는 분 축이 꼼짝하지 않는다.
    const { run, quarter } = sonnerieRun(oracle(3, 15))!;
    expect(driver.trigger(run, quarter, 0)).toBe(true);
    play(driver, SONNERIE_LEAD + runSeconds(run) + 0.1, 0.09, (drive) => { check(drive); expect(drive.turned.minute).toBe(0); });
    let steps = 0;
    for (const [hour, q, minute] of [[12, 3, 14], [1, 0, 0], [5, 2, 7], [3, 0, 11]]) {
      expect(driver.trigger(repeaterRun({ hour, quarter: q, minute }), null, clocks.get(driver)!.t)).toBe(true);
      play(driver, REPEATER_LEAD + 24, 0.11, check);
      steps += minute;
      expect(works.cams.minute.rotation.z / ((PALLET_TURN.minute * TWO_PI) / PALLET_ARMS.minute)).toBeCloseTo(steps, 6);
    }
  });

  it('드럼은 멜로디 한 시간치에 정확히 한 바퀴를 돌고 쿼터마다 제자리에 선다', () => {
    const driver = newDriver();
    expect(QUARTERS.reduce((sum, q) => sum + drumSecondsFor(q), 0)).toBeCloseTo(DRUM_SECONDS, 12);
    for (const q of QUARTERS) {
      const { run, quarter } = sonnerieRun(oracle(9, (q % 4) * 15))!;
      expect(quarter).toBe(q);
      driver.trigger(run, quarter, clocks.get(driver)?.t ?? 0);
      play(driver, SONNERIE_LEAD + runSeconds(run) + 0.1, 0.1, evaluate);
      const next = q === 4 ? DRUM_SECONDS : drumSecondsBefore((q + 1) as 2 | 3 | 4);
      expect(works.drum.rotation.z).toBeCloseTo((-TWO_PI * next) / DRUM_SECONDS, 6);
    }
  });

  it('배럴이 푼 각과 트레인이 쓴 각이 어떤 운행 뒤에도 어긋나지 않는다', () => {
    const driver = newDriver();
    let last = 0;
    const seen = (drive: StrikeDrive): void => { last = drive.barrelAngle; };
    for (const [h, m] of [[7, 15], [7, 45], [8, 0], [12, 30]]) {
      const { run, quarter } = sonnerieRun(oracle(h, m))!;
      driver.finish();
      driver.trigger(run, quarter, clocks.get(driver)?.t ?? 0);
      play(driver, runSeconds(run) + 40, 0.13, seen);
      expect(last).toBeCloseTo(clocks.get(driver)!.released, 9);
    }
  });

  it('쿼터를 여럿 건너뛰면 드럼이 그만큼 더 돌아 다음 쿼터 앞에 서고, 도는 동안에는 새로 발동하지 않는다', () => {
    const driver = newDriver();
    driver.skipTo(3);
    expect(driver.demand(0, 0)).toBeCloseTo(drumSecondsBefore(3), 9);
    const { run, quarter } = sonnerieRun(oracle(7, 45), driver.waitingQuarter)!;
    expect(driver.trigger(run, quarter, 0)).toBe(true);
    expect(driver.waitingQuarter).toBe(4);
    expect(driver.trigger(repeaterRun({ hour: 1, quarter: 0, minute: 0 }), null, 0)).toBe(false);
  });

  it('멜로디를 치다가 시계를 옮기면 남은 음을 울리지 않고 그 시각의 쿼터 앞에 선다', () => {
    const driver = newDriver();
    for (const target of [1, 2, 4] as const) {
      driver.anchor(true);
      play(driver, DRUM_WARNING + 0.1, 0.05, () => {});
      const { run, quarter } = sonnerieRun(oracle(7, 15), driver.waitingQuarter)!;
      expect(driver.trigger(run, quarter, clocks.get(driver)!.t)).toBe(true);
      play(driver, 3, 0.05, () => {});
      driver.settle(target);
      expect(driver.waitingQuarter).toBe(target);
      expect(driver.takeStrikes(1000, Infinity)).toEqual([]);
      play(driver, 0.05, 0.05, () => {});
      expect(driver.busy).toBe(false);
      play(driver, 0.05, 0.05, ({ turned }) => {
        const away = turned.drum % DRUM_SECONDS - drumSecondsBefore(target);
        expect(Math.abs(away - DRUM_SECONDS * Math.round(away / DRUM_SECONDS))).toBeLessThan(1e-6);
      });
    }
  });

  it('앵커가 들리면 드럼만 미리 나서고, 그만큼 멜로디가 덜 돌아도 음은 같은 자리에서 울린다', () => {
    const driver = newDriver();
    const { run, quarter } = sonnerieRun(oracle(9, 15))!;
    driver.anchor(true);
    let last = driver.sample(0, 0);
    play(driver, 1, 0.05, (drive) => { last = drive; });
    expect(last.turned).toEqual({ drum: expect.closeTo(DRUM_WARNING, 9), hour: 0, quarter: 0, minute: 0 });
    expect(driver.drumReady).toBe(true);
    driver.anchor(false);
    expect(driver.trigger(run, quarter, 1)).toBe(true);
    const heard = driver.takeStrikes(Infinity, Infinity);
    strikeTimes(run, quarter).forEach((s, i) => expect(heard[i].seconds).toBeCloseTo(s.seconds - DRUM_WARNING, 9));
    play(driver, 40, 0.1, (drive) => { last = drive; });
    expect(last.turned).toEqual({ drum: expect.closeTo(run.drum, 9), hour: run.hour, quarter: 0, minute: 0 });
  });

  it('리피터가 도는 중에 앵커가 들리면 드럼이 먼저 나서는 동안 뒤 축들이 섰다가 이어서 돈다', () => {
    const run = repeaterRun({ hour: 2, quarter: 1, minute: 0 });
    const plain = newDriver();
    plain.trigger(run, null, 0);
    const times = plain.takeStrikes(Infinity, Infinity).map((s) => s.seconds);
    const driver = newDriver();
    driver.trigger(run, null, 0);
    play(driver, REPEATER_LEAD + 1, 0.05, () => undefined);
    expect(driver.takeStrikes(0, Infinity)).toHaveLength(1);
    driver.anchor(true);
    driver.takeStrikes(Infinity, Infinity).forEach((s, i) => {
      expect(s.seconds + 1).toBeCloseTo(times[i + 1] + DRUM_WARNING, 6);
    });
    let last = driver.sample(0, 0);
    play(driver, 12, 0.1, (drive) => { last = drive; });
    expect(last.gathered).toEqual(run);
    expect(last.turned.drum).toBeCloseTo(DRUM_WARNING, 9);
  });

  it('어긋난 드럼은 자기 차례를 치고, 4쿼터 차례에서 정시를 기다렸다가 제자리로 온다', () => {
    const driver = newDriver();
    const played: Array<number | null> = [];
    // 2시 15분에 시계를 맞춰 드럼은 1쿼터 앞에 있는데 바늘은 2시 30분으로 간다.
    for (const [h, m] of [[2, 30], [2, 45], [3, 0], [3, 15], [3, 30], [3, 45], [4, 0], [4, 15]]) {
      const plan = sonnerieRun(oracle(h, m, 'petite'), driver.waitingQuarter);
      if (plan) driver.trigger(plan.run, plan.quarter, 0);
      driver.finish();
      played.push(plan && plan.quarter * 100 + plan.run.hour);
    }
    expect(played).toEqual([100, 200, 300, null, null, null, 404, 100]);
  });

  it('차임 알람이 부르면 시만 치고, 멜로디가 도는 중이면 그 뒤의 시를 그대로 두고, 거두는 중이면 처음부터 다시 센다', () => {
    const hours = (driver: StrikeTrainDriver): number => driver.takeStrikes(1000, 1000).filter((s) => s.gong === 0).length;
    const idle = newDriver();
    play(idle, 1, 0.1, () => undefined);
    idle.call(7, clocks.get(idle)!.t);
    expect(idle.takeStrikes(1000, 1000).map((s) => s.gong)).toEqual(Array(7).fill(0));
    play(idle, SONNERIE_LEAD + 7 * STEP_SECONDS.hour - 0.1, 0.1, () => undefined);
    expect(idle.busy).toBe(true);
    play(idle, 0.2, 0.1, () => undefined);
    expect(idle.busy).toBe(false);

    const run = { drum: drumSecondsFor(1), hour: 5, quarter: 0, minute: 0 };
    const melody = newDriver();
    melody.trigger(run, 1, 0);
    play(melody, 1, 0.1, () => undefined);
    melody.call(5, clocks.get(melody)!.t);
    expect(hours(melody)).toBe(5);
    play(melody, 0.1, 0.1, (drive) => expect([drive.fallen.hour, drive.sinceCall]).toEqual([5, expect.closeTo(0.1, 6)]));

    const gathering = newDriver();
    gathering.trigger(run, 1, 0);
    play(gathering, SONNERIE_LEAD + run.drum + 2 * STEP_SECONDS.hour, 0.1, () => undefined);
    gathering.call(5, clocks.get(gathering)!.t);
    expect(hours(gathering)).toBe(5);
  });

  it('태엽이 떨어지면 그 자리에 섰다가 다시 감으면 이어서 돈다', () => {
    const driver = newDriver();
    const run = repeaterRun({ hour: 6, quarter: 1, minute: 3 });
    driver.trigger(run, null, 0);
    driver.sample(2 * BARREL_RATE, 2.2);
    expect(driver.sample(2 * BARREL_RATE, 60).gathered.hour).toBeCloseTo(2 / STEP_SECONDS.hour, 9);
    expect(driver.sample((2 + runSeconds(run)) * BARREL_RATE, 90).gathered).toEqual(run);
  });
});

describe('박자', () => {
  it('핀과 캠이 해머를 놓는 때가 striking.ts의 시퀀스와 같다', () => {
    for (let h = 0; h < 24; h += 1) for (const m of [0, 15, 30, 45]) for (const mode of ['grande', 'petite'] as const) {
      const sequences = oracle(h, m, mode);
      const { run, quarter } = sonnerieRun(sequences)!;
      const events = sequences.flatMap((s) => s.events);
      const strikes = strikeTimes(run, quarter);
      expect(strikes.map((s) => s.gong), `${h}:${m}`).toEqual(events.map((e) => e.gong));
      strikes.forEach((s, i) => {
        expect(Math.abs((s.seconds - strikes[0].seconds) * 1000 - (events[i].atMs - events[0].atMs)), `${h}:${m} ${i}`).toBeLessThan(2);
      });
    }
  });

  it('리피터는 시 → 쿼터(딩동) → 분 순서로 읽은 수만큼 친다', () => {
    const run = repeaterRun({ hour: 11, quarter: 3, minute: 2 });
    const strikes = strikeTimes(run, null);
    expect(strikes.map((s) => s.gong)).toEqual([...Array(11).fill(0), 3, 1, 3, 1, 3, 1, 1, 1]);
    for (let i = 1; i < strikes.length; i += 1) expect(strikes[i].seconds - strikes[i - 1].seconds).toBeGreaterThan(0.25);
    expect(strikes[strikes.length - 1].seconds).toBeLessThan(runSeconds(run));
  });
});

describe('해머를 드는 핀과 캠', () => {
  it('멈춰 선 드럼은 어느 해머도 들고 있지 않아 리피터가 같은 해머를 쓸 수 있다', () => {
    for (const q of QUARTERS) for (const gong of [1, 2, 3, 4] as const) {
      expect(drumLift(gong, drumSecondsBefore(q)), `${q}쿼터 앞 ${gong}번`).toBe(0);
    }
  });

  it('핀은 음이 울리는 순간 해머를 놓고, 다음 핀은 해머가 튀어 돌아온 뒤에야 닿는다', () => {
    for (const { gong, seconds } of DRUM_PINS) {
      expect(drumLift(gong, seconds - 1e-3)).toBeCloseTo(HAMMER_LIFT, 6);
      for (let t = 1e-3; t < 0.08; t += 5e-3) expect(drumLift(gong, seconds + t), `${gong}번 ${seconds.toFixed(2)}초 + ${t}`).toBe(0);
    }
  });

  it('놓인 해머는 와이어까지 떨어졌다가 멈춤 핀으로 돌아온다', () => {
    const run: StrikeCounts = { drum: 0, hour: 2, quarter: 1, minute: 2 };
    const touch = 0.02;
    for (const { seconds, gong } of strikeTimes(run, null)) {
      const swing = (t: number): number => {
        const driver = newDriver();
        driver.trigger(run, null, 0);
        return hammerSwing(gong, touch, driver.sample((seconds + t) * BARREL_RATE, 100));
      };
      expect(swing(-1e-4)).toBeGreaterThan(HAMMER_LIFT * 0.99);
      expect(swing(HAMMER_FALL)).toBeCloseTo(-touch, 6);
      expect(Math.abs(swing(HAMMER_FALL + 0.051))).toBeLessThan(1e-9);
    }
  });

  it('한 걸음 내내, 해머가 와이어로 떨어지는 동안에도 캠 꼬리가 캠을 파고들지 않는다', () => {
    const touch = 0.027;
    for (const c of HAMMER_CAMS) {
      const cam = camOutline(c);
      const { spine, beak } = camTail(c);
      const tail = (c.armZ === c.z ? [...pathLoops(spine, CAM_TAIL_WIDTH), beak] : [beak]).flatMap((l) => dense(l, 0.05));
      const pitch = TWO_PI / PALLET_ARMS[c.section];
      let least = Infinity;
      let lifted = Infinity;
      for (let k = 0; k < 300; k += 1) {
        const s = k / 300;
        const fall = (s - c.at) * STEP_SECONDS[c.section];
        const lift = fall < 0 || fall > 0.07 ? camLift(c, s)
          : fall < HAMMER_FALL ? HAMMER_LIFT - (HAMMER_LIFT + touch) * (fall / HAMMER_FALL) ** 2 : -touch;
        const turned = turnLoop(cam, c.turn * pitch * s);
        const gap = Math.min(...turnLoop(tail, camFrame(c) + lift)
          .map(([x, y]) => loopDistance([x + c.hammer[0] - c.center[0], y + c.hammer[1] - c.center[1]], turned)));
        least = Math.min(least, gap);
        if (s > c.from + 0.02 && s < c.at - 0.02) lifted = Math.min(lifted, -gap);
      }
      expect(least, c.id).toBeGreaterThan(-0.003);
      // 드는 동안에는 캠에 얹혀 있다.
      expect(lifted, c.id).toBeGreaterThan(-0.02);
    }
  });

  it('타격 축이 쉬는 동안 알람이 던진 해머가 와이어까지 떨어져도 캠 꼬리가 캠에 닿지 않는다', () => {
    for (const c of HAMMER_CAMS) {
      const cam = camOutline(c);
      const { spine, beak } = camTail(c);
      const tail = (c.armZ === c.z ? [...pathLoops(spine, CAM_TAIL_WIDTH), beak] : [beak]).flatMap((l) => dense(l, 0.05));
      for (let lift = -0.027; lift <= HAMMER_LIFT; lift += 0.003) {
        const gap = Math.min(...turnLoop(tail, camFrame(c) + lift)
          .map(([x, y]) => loopDistance([x + c.hammer[0] - c.center[0], y + c.hammer[1] - c.center[1]], cam)));
        expect(gap, `${c.id} ${lift.toFixed(3)}`).toBeGreaterThan(0.01);
      }
    }
  });

  it('해머 다섯은 저마다 제 자리에서 돈다', () => {
    for (let i = 0; i < 5; i += 1) for (let j = i + 1; j < 5; j += 1) expect(distance(HAMMER_POS[i], HAMMER_POS[j])).toBeGreaterThan(1.7);
  });
});

describe('막음 별', () => {
  const at = (p: Pt, loop: Loop): Loop => loop.map(([x, y]): Pt => [x + p[0], y + p[1]]);
  /** 두 윤곽이 겹친 깊이(mm). 떨어져 있으면 음수다. */
  const overlap = (a: Loop, b: Loop): number => -Math.min(
    ...dense(a, 0.05).map((p) => loopDistance(p, b)), ...dense(b, 0.05).map((p) => loopDistance(p, a)),
  );
  const guards = [['hour', 'quarter'], ['hour', 'minute'], ['quarter', 'minute']] as const;

  it.each(guards)('%s 랙이 떨어져 있으면 %s 축이 돌지 못하고, 다 거두면 풀린다', (front, on) => {
    const rack = RACKS[front];
    const star = (steps: number): Loop => at(STRIKE_POS[on], turnLoop(guardStarOutline(rack, on), palletAngle(on, steps)));
    const depth = (fallen: number, steps: number): number => Math.max(
      ...rackOutline(rack, fallen).map((loop) => overlap(star(steps), loop)),
    );
    const teeth = { hour: 12, quarter: 3 }[front];
    for (let k = 1; k <= teeth; k += 1) {
      expect(depth(k * rack.tooth, 0), `${k}톱니, 쉬는 별`).toBeLessThan(0.001);
      expect(Math.max(...[0.05, 0.1, 0.2, 0.3].map((s) => depth(k * rack.tooth, s))), `${k}톱니, 도는 별`).toBeGreaterThan(0.05);
    }
    for (let s = 0; s < 1; s += 0.05) expect(depth(0, s), `거둔 뒤 ${s}`).toBeLessThan(0.001);
  });
});
