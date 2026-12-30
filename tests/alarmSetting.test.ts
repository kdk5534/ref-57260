// 알람 시각의 차동(시각 − 설정이 캠을 돌린다), 한쪽으로만 맞추는 크라운, 힘을 가르는 클릭 둘을 검증하는 테스트
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MechanismGraph } from '../src/movement/graph';
import { ALARM_DRUM_IDS } from '../src/movement/modules/alarmPlan';
import { ALARM_LEVER_LIFTED, alarmLeverAngle } from '../src/movement/modules/alarmRelease';
import {
  ALARM_HOURS_KEY, ALARM_SETTING_IDS, ALARM_SETTING_POS, ALARM_SETTING_TEETH, alarmCrownAngle, AlarmSettingDriver, buildAlarmSetting,
  CROWN_RAD_PER_HOUR, readAlarmSettingAngle, registerAlarmSetting,
} from '../src/movement/modules/alarmSetting';
import {
  CLICK_BITE, CLICK_TEETH, CLICK_TRAVEL, clickFoot, clickLoops, CrownClickDriver, ratchetLoop, type CrownClick,
} from '../src/movement/modules/crownClicks';
import { KEYLESS_TEETH } from '../src/movement/modules/keyless';
import { distance, loopDistance, turnLoop, type Pt } from '../src/movement/modules/planarContact';
import { benchQuarterArbor } from '../src/movement/modules/repeater';
import { HAND_MODULE } from '../src/geometry/handWheel';
import { BASE, PoseRig } from './interference/poses';

const mats = createMaterials();
const TWO_PI = Math.PI * 2;
const HOUR = 3600_000;
const PITCH = TWO_PI / CLICK_TEETH;

describe('알람 차동', () => {
  const graph = new MechanismGraph().add(benchQuarterArbor());
  registerAlarmSetting(graph, buildAlarmSetting(mats));
  const at = (hours: number, set: number): Map<string, number> => new Map(graph.evaluate(hours * HOUR, { [ALARM_HOURS_KEY]: set }));

  it('캠은 지금 시각에서 맞춘 시각을 뺀 만큼 하루 한 바퀴를 돈다', () => {
    for (const set of [0, 7, 7.25, 12.5, 23.9, -17, -100.5]) {
      for (const now of [0, 0.1, 6.99, 12, 19.3, 47.7]) {
        expect(at(now, set).get(ALARM_DRUM_IDS.cam)!, `${now}시, 알람 ${set}시`).toBeCloseTo(((now - set) / 24) * TWO_PI, 9);
      }
    }
  });

  it('오전 7시 15분에 맞춘 알람은 하루에 그 분 한 번만 레버를 떨어뜨리고, 오후 7시 15분에는 울리지 않는다', () => {
    const lifted = (minute: number): boolean => alarmLeverAngle(at(minute / 60, 7.25).get(ALARM_DRUM_IDS.cam)!) > ALARM_LEVER_LIFTED;
    const dropped: number[] = [];
    for (let m = 1; m <= 24 * 60; m += 1) if (lifted(m - 1) && !lifted(m)) dropped.push(m);
    expect(dropped).toEqual([7 * 60 + 15]);
  });

  it('태양 휠은 하루에 네 바퀴를 돌고, 시각이 흘러도 링과 크라운 쪽은 서 있다', () => {
    const [a, b] = [at(0, 7), at(24, 7)];
    const turned = (id: string): number => (b.get(id)! - a.get(id)!) / TWO_PI;
    expect(turned(ALARM_SETTING_IDS.sun)).toBeCloseTo(4, 9);
    expect(turned(ALARM_SETTING_IDS.ring)).toBe(0);
    expect(turned(ALARM_SETTING_IDS.crown)).toBe(0);
  });

  it('물리는 휠끼리의 거리가 피치 반지름의 합과 같다', () => {
    const { time, timeIdlers, cam, crownIdler, crown } = ALARM_SETTING_POS;
    const T = ALARM_SETTING_TEETH;
    const chain: Array<[Pt, number]> = [[time, T.time], ...timeIdlers.map((p, i): [Pt, number] => [[p[0], p[1]], T.timeIdlers[i]]), [[cam[0], cam[1]], T.sun]];
    chain.slice(1).forEach(([p, teeth], i) => expect(distance(chain[i][0], p)).toBeCloseTo((HAND_MODULE * (teeth + chain[i][1])) / 2, 9));
    expect(distance(crown, crownIdler)).toBeCloseTo((HAND_MODULE * (T.crown + T.crownIdler)) / 2, 9);
    expect(distance(crownIdler, [cam[0], cam[1]])).toBeCloseTo((HAND_MODULE * (T.crownIdler + T.ring)) / 2, 9);
  });

  it('알람 바늘로 가는 각은 맞춘 시각의 12시간 각이다', () => {
    expect(readAlarmSettingAngle(at(3, 7.5))).toBeCloseTo(-(7.5 / 12) * TWO_PI, 12);
  });
});

describe('알람 시각을 맞추는 크라운', () => {
  it('늘 앞당기는 쪽으로만 돌고, 오전·오후를 가려 맞춘 시각에 꼭 멈춘다', () => {
    for (const [from, to, hours] of [[7, 6.5, 0.5], [7, 19, 12], [23, 1, 22], [9.5, 9.75, 23.75]] as const) {
      const driver = new AlarmSettingDriver(Math.floor(from), (from % 1) * 60);
      let last: number = from;
      let seconds = 0;
      do {
        const next = driver.sample(0.02, Math.floor(to), (to % 1) * 60);
        expect(next).toBeLessThanOrEqual(last);
        last = next;
        seconds += 0.02;
      } while (driver.busy);
      expect(from - last, `${from} → ${to}`).toBeCloseTo(hours, 9);
      expect(seconds).toBeLessThan(6);
    }
  });

  it('맞춰져 있으면 돌지 않고, 시간이 흐르지 않으면 움직이지 않는다', () => {
    const driver = new AlarmSettingDriver(7, 0);
    expect(driver.sample(0.1, 7, 0)).toBe(7);
    expect(driver.busy).toBe(false);
    expect(driver.sample(0, 6, 0)).toBe(7);
    expect(driver.busy).toBe(true);
  });

  it('클릭이 관의 래칫에 걸릴 때까지 맞춘 시각은 그대로다', () => {
    const driver = new AlarmSettingDriver(7, 0);
    expect(driver.sample(0.1, 6, 0, () => false)).toBe(7);
    expect(driver.sample(0.1, 6, 0, () => true)).toBeLessThan(7);
  });
});

describe('감기와 맞추기를 가르는 한 방향 클릭', () => {
  /** 휠에서 본 래칫의 각과 클릭의 각에서, 부리 끝이 래칫 속으로 들어간 깊이(mm, 떨어져 있으면 음수). */
  const depth = (which: CrownClick, relative: number, lift: number): number => {
    const foot = clickFoot(which);
    const ratchet = turnLoop(ratchetLoop(which), relative);
    return Math.max(...turnLoop(clickLoops(which)[2], lift).map(([x, y]) => -loopDistance([x + foot[0], y + foot[1]], ratchet)));
  };

  it.each([['winding', -1], ['setting', 1]] as const)('%s 클릭은 한쪽으로는 톱니를 타고 넘고 반대쪽으로는 골에서 막힌다', (which, slip) => {
    const driver = new CrownClickDriver();
    const other = which === 'winding' ? 'setting' : 'winding';
    // 반대쪽 래칫을 미는 휠이 돌면 이쪽 래칫이 헛도는 쪽으로 앞서 간다.
    driver.update({ winding: 0, setting: 0 });
    driver.engage('setting', PITCH);
    const lifts: number[] = [];
    for (let i = 0; i <= 96; i += 1) {
      const { wheel, lifts: { [which]: lift } } = driver.update({ winding: 0, setting: 0, [other]: (-slip * i * PITCH) / 32 });
      expect(depth(which, -wheel, lift), `${i}/32`).toBeLessThan(0.004);
      lifts.push(Math.abs(lift));
    }
    expect(Math.max(...lifts)).toBeCloseTo(CLICK_TRAVEL, 6);
    expect(Math.min(...lifts)).toBeLessThan(1e-6);
    // 골에 앉은 클릭을 거꾸로 밀면 곧 톱니의 벽에 닿고, 거기서 더는 가지 못한다.
    expect(depth(which, -slip * CLICK_BITE, 0)).toBeLessThan(0.004);
    expect(depth(which, -slip * (CLICK_BITE + 0.02), 0)).toBeGreaterThan(0.02);
    expect(CLICK_BITE).toBeLessThan(PITCH / 4);
  });

  it('감을 때는 휠이 감기 아버와 한 몸으로 돌고 설정 관은 그대로 있다', () => {
    const driver = new CrownClickDriver();
    const from = driver.update({ winding: 1.2, setting: 0.4 }).wheel;
    for (const turned of [0.1, 1, 9]) {
      const { wheel, lifts } = driver.update({ winding: 1.2 - turned, setting: 0.4 });
      expect(wheel).toBeCloseTo(from - turned, 9);
      expect(lifts.winding).toBe(0);
    }
  });

  it('방향을 바꾸면 한 톱니 안에서 헛돈 뒤 반대쪽 래칫을 민다', () => {
    const driver = new CrownClickDriver();
    driver.update({ winding: 0, setting: 0.3 });
    const { wheel } = driver.update({ winding: -0.55, setting: 0.3 });
    let slack = 0;
    while (!driver.engage('setting', 0.01)) slack += 0.01;
    expect(slack).toBeLessThan(PITCH + CLICK_BITE);
    const caught = driver.update({ winding: -0.55, setting: 0.3 }).wheel;
    expect(caught).toBeGreaterThanOrEqual(wheel);
    expect(driver.update({ winding: -0.55, setting: 0.3 + 0.7 }).wheel - caught).toBeCloseTo(0.7, 9);
    // 벽에 걸려 있으므로 다시 헛돌지 않는다.
    expect(driver.engage('setting', 1e-6)).toBe(true);
    // 다시 감는 쪽으로 돌리면 이번에는 감기 래칫까지 헛돈다.
    const from = driver.update({ winding: -0.55, setting: 1 }).wheel;
    let back = 0;
    while (!driver.engage('winding', 0.01)) back += 0.01;
    expect(back).toBeGreaterThan(0.01);
    expect(back).toBeLessThan(PITCH + CLICK_BITE);
    const wound = driver.update({ winding: -0.55, setting: 1 }).wheel;
    expect(wound).toBeLessThan(from);
    expect(driver.update({ winding: -0.75, setting: 1 }).wheel - wound).toBeCloseTo(-0.2, 9);
  });
});

describe('크라운에서 다이얼까지', () => {
  const movement = createMovement(mats);
  const rig = new PoseRig(movement);
  const run = (input: typeof BASE, steps: number): void => rig.settle(input, steps, 0.02);

  it('크라운을 거꾸로 돌려 맞추는 동안 태엽은 감기지 않고, 드럼은 놓이지 않으며, 바늘과 캠이 함께 옮겨 간다', () => {
    const input = { ...BASE, alarmEnabled: true, alarmHour: 7, alarmMinute: 0 };
    run(input, 60);
    const drum = (): number => rig.kinematics.graph.node(ALARM_DRUM_IDS.drum)!.object!.rotation.z;
    const from = { crown: movement.keyless.alarmStemAngle, wound: movement.alarmBarrel.wound.rotation.z, drum: drum(), set: rig.kinematics.alarmSettingRad };
    // 목표는 4시간 40분 앞이라, 그 사이 캠의 벼랑이 부리를 한 번 지나간다.
    run({ ...input, alarmHour: 2, alarmMinute: 20 }, 200);
    expect(rig.kinematics.alarmSettingRad - from.set).toBeCloseTo(((4 + 2 / 3) / 12) * TWO_PI, 9);
    expect(movement.alarmBarrel.wound.rotation.z).toBe(from.wound);
    expect(drum()).toBe(from.drum);
    const wheel = (movement.keyless.alarmStemAngle - from.crown) * (KEYLESS_TEETH.alarmWindingPinion / KEYLESS_TEETH.alarmWindingWheel);
    // 처음에 헛도는 몫(한 톱니 안)을 더하면 관이 돈 각과 같다.
    const turned = (4 + 2 / 3) * CROWN_RAD_PER_HOUR;
    expect(Math.abs(wheel)).toBeGreaterThan(turned - 1e-9);
    expect(Math.abs(wheel)).toBeLessThan(turned + PITCH + CLICK_BITE);
  });

  it('감을 때와 맞출 때 크라운이 도는 쪽이 서로 반대다', () => {
    const input = { ...BASE, wound: { ...BASE.wound } };
    run(input, 40);
    const a = movement.keyless.alarmStemAngle;
    run({ ...input, wound: { ...input.wound, alarm: input.wound.alarm + 0.3 } }, 1);
    const b = movement.keyless.alarmStemAngle;
    run({ ...input, wound: { ...input.wound, alarm: input.wound.alarm + 0.3 }, alarmHour: 5 }, 60);
    const c = movement.keyless.alarmStemAngle;
    expect(Math.sign(c - b)).toBe(-Math.sign(b - a));
  });

  it('관의 각은 시간이 앞당겨질수록 앞에서 볼 때 반시계로 는다', () => {
    expect(alarmCrownAngle(6) - alarmCrownAngle(7)).toBeCloseTo(CROWN_RAD_PER_HOUR, 12);
    expect(CROWN_RAD_PER_HOUR).toBeGreaterThan(0);
  });
});
