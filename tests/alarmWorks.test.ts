// 알람 기구(그룹 H)의 릴리즈 시각·두 턱의 주고받기·드럼 구동기·거버너 증속비·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MechanismGraph } from '../src/movement/graph';
import { AlarmEngine } from '../src/core/striking';
import {
  buildAlarm, registerAlarm, alarmGovernorLevel, ALARM_GOV_RATIO, ALARM_IDS, ALARM_POS,
} from '../src/movement/modules/alarm';
import {
  ALARM_BARREL_RATE, ALARM_BARREL_SHAPE, ALARM_CONTACTS, ALARM_DRUM, ALARM_DRUM_IDS, ALARM_DRUM_SECONDS, ALARM_GONGS, ALARM_MODULE, ALARM_PINS, ALARM_STOP_SECONDS,
  ALARM_SWITCH_KEY, ALARM_TEETH, alarmHammerSwing, AlarmTrainDriver, DRUM_TURNS_PER_BARREL, RESTING_ALARM, type AlarmDrive,
} from '../src/movement/modules/alarmPlan';
import { alarmSwitchAngle, ALARM_ONOFF_ANGLES, ONOFF_TEETH } from '../src/movement/modules/alarmSwitch';
import { buildAlarmDrum, registerAlarmDrum } from '../src/movement/modules/alarmDrum';
import {
  ALARM_LEVER_LIFTED, ALARM_LEVER_TRAVEL, alarmLeverAngle, alarmPalletLoop, alarmStopPinOutline, buildAlarmRelease,
} from '../src/movement/modules/alarmRelease';
import { convexGap, distance } from '../src/movement/modules/planarContact';
import { HAMMER_BOUNCE, HAMMER_FALL, HAMMER_LIFT, liftByPin } from '../src/movement/modules/strikeContacts';

const mats = createMaterials();
const TWO_PI = Math.PI * 2;
/** 알람 드럼이 서 있고 켬/끔 손잡이가 S에 있는 상태. */
const RESTING = { alarmDrive: RESTING_ALARM, [ALARM_SWITCH_KEY]: alarmSwitchAngle(false) };

describe('릴리즈 레버', () => {
  const at = (hour: number): number => alarmLeverAngle(((hour - 7.25) / 24) * TWO_PI);

  it('캠의 벼랑이 레버를 떨어뜨리는 분은 AlarmEngine이 발동하는 분과 같고, 하루에 한 번뿐이다', () => {
    const oracle = new AlarmEngine();
    oracle.enabled = true;
    oracle.hour = 7;
    oracle.minute = 15;
    const dropped: number[] = [];
    for (let m = 1; m <= 24 * 60; m += 1) {
      const curr = new Date(Date.UTC(2026, 0, 1, 0, m));
      const fires = oracle.update(new Date(curr.getTime() - 60000), curr, 'UTC');
      const drops = at((m - 1) / 60) > ALARM_LEVER_LIFTED && at(m / 60) <= ALARM_LEVER_LIFTED;
      expect(drops, `${m}분`).toBe(fires);
      if (drops) dropped.push(m);
    }
    expect(dropped).toEqual([7 * 60 + 15]);
  });

  it('드럼을 세우는 두 턱은 핀을 바로 앞에서 받고, 레버가 오가는 동안 적어도 하나는 핀의 길에 있다', () => {
    const reach = (which: 'ready' | 'stop', lever: number): [number, number] => {
      const r = alarmPalletLoop(which, lever).map((p) => distance(p, ALARM_DRUM));
      return [Math.min(...r), Math.max(...r)];
    };
    const pin = alarmStopPinOutline(0).map((p) => distance(p, ALARM_DRUM));
    const [inner, outer] = [Math.min(...pin), Math.max(...pin)];
    expect(convexGap(alarmPalletLoop('ready', ALARM_LEVER_TRAVEL), alarmStopPinOutline(0))).toBeLessThan(0.02);
    expect(convexGap(alarmPalletLoop('stop', 0), alarmStopPinOutline(ALARM_STOP_SECONDS))).toBeLessThan(0.04);
    for (let i = 0; i <= 40; i += 1) {
      const lever = (ALARM_LEVER_TRAVEL * i) / 40;
      const ready = outer - reach('ready', lever)[0];
      const stop = reach('stop', lever)[1] - inner;
      expect(Math.max(ready, stop), `레버 ${lever.toFixed(3)}`).toBeGreaterThan(0.05);
      // 막지 않는 턱은 핀의 길에서 나와 있거나, 핀이 서 있는 자리에 닿지 않는다.
      expect(convexGap(alarmPalletLoop('stop', lever), alarmStopPinOutline(0)), `레버 ${lever.toFixed(3)}`).toBeGreaterThan(0.1);
      expect(convexGap(alarmPalletLoop('ready', lever), alarmStopPinOutline(ALARM_STOP_SECONDS)), `레버 ${lever.toFixed(3)}`).toBeGreaterThan(0.1);
    }
    expect(reach('ready', 0)[0]).toBeGreaterThan(outer + 0.05);
    expect(reach('stop', ALARM_LEVER_TRAVEL)[1]).toBeLessThan(inner - 0.05);
  });
});

describe('알람 드럼', () => {
  it('놓인 해머가 치고 돌아온 뒤에야 다음 핀이 꼬리에 닿고, 핀마다 해머를 끝까지 들었다 와이어까지 떨어뜨린다', () => {
    for (const sound of ['plain', 'carillon'] as const) {
      const pins = ALARM_PINS[sound];
      expect(pins).toHaveLength(sound === 'plain' ? 13 : 16);
      pins.forEach((pin, i) => {
        const next = pins.slice(i + 1).find((p) => p.gong === pin.gong);
        if (next) {
          const left = next.seconds - pin.seconds - HAMMER_FALL - HAMMER_BOUNCE;
          expect(liftByPin(pin.contact, (-left / ALARM_DRUM_SECONDS) * TWO_PI), `${sound} ${i}`).toBe(0);
        }
        const swing = (seconds: number): number => alarmHammerSwing(pin.gong, 0.05, { ...RESTING_ALARM, sound, seconds });
        const near = Array.from({ length: 400 }, (_, k) => swing(pin.seconds - 0.2 + k * 0.001));
        expect(Math.max(...near), `${sound} ${i}`).toBeCloseTo(pin.contact.lift, 2);
        expect(Math.min(...near), `${sound} ${i}`).toBeCloseTo(-0.05, 3);
      });
      for (const seconds of [0, ALARM_STOP_SECONDS]) {
        for (const gong of [0, 1, 2, 3, 4, 5] as const) expect(alarmHammerSwing(gong, 0.05, { ...RESTING_ALARM, sound, seconds })).toBe(0);
      }
    }
  });

  it('단일 공 알람은 전용 공만 치고, 핀이 길어지는 만큼 한 대마다 세진다', () => {
    const { plain, carillon } = ALARM_PINS;
    expect(new Set(plain.map((p) => p.gong))).toEqual(new Set([5]));
    expect(new Set(carillon.map((p) => p.gong))).toEqual(new Set([1, 2, 3, 4]));
    plain.slice(1).forEach((p, i) => {
      expect(p.radius, `${i + 1}`).toBeGreaterThan(plain[i].radius);
      expect(p.strength, `${i + 1}`).toBeGreaterThan(plain[i].strength);
    });
    expect(plain[0].strength).toBeLessThan(0.55);
    expect(plain[plain.length - 1].strength).toBeCloseTo(1, 9);
    for (const p of carillon) expect(p.contact.lift).toBeCloseTo(HAMMER_LIFT, 9);
  });

  it('꼬리는 드럼의 통에 닿지 않고 핀에만 닿는다', () => {
    for (const gong of ALARM_GONGS) {
      const c = ALARM_CONTACTS[gong];
      expect(c.distance - c.arm, `해머 ${gong}`).toBeGreaterThan(ALARM_BARREL_SHAPE.bodyRadius + 0.05);
      expect(c.arm, `해머 ${gong}`).toBeGreaterThan(1.2);
    }
  });

  it('배럴이 도는 만큼 이륜 열이 드럼을 시계 방향으로 돌린다', () => {
    const [alarm, drum, release] = [buildAlarm(mats), buildAlarmDrum(mats), buildAlarmRelease(mats)];
    const graph = new MechanismGraph();
    registerAlarm(graph, alarm);
    registerAlarmDrum(graph, drum, release);
    const turned = (seconds: number): Map<string, number> => new Map(graph.evaluate(0, {
      ...RESTING, alarmSoundKnob: 0, alarmDrive: { ...RESTING_ALARM, turned: seconds, seconds: seconds % ALARM_DRUM_SECONDS },
    }));
    const [a, b] = [turned(0), turned(ALARM_DRUM_SECONDS)];
    const by = (id: string): number => (b.get(id)! - a.get(id)!) / TWO_PI;
    expect(a.get(ALARM_DRUM_IDS.drum)).toBeCloseTo(0, 9);
    expect(by(ALARM_DRUM_IDS.drum)).toBeCloseTo(-1, 9);
    expect(by(ALARM_DRUM_IDS.stop)).toBeCloseTo(-1, 9);
    expect(by(ALARM_IDS.shaft)).toBeCloseTo(1 / DRUM_TURNS_PER_BARREL, 9);
  });
});

describe('AlarmTrainDriver', () => {
  const step = (driver: AlarmTrainDriver, state: { angle: number }, dt: number, hold: { lifted: boolean; enabled: boolean }, available = Infinity): AlarmDrive => {
    state.angle += Math.min(available, driver.demand(dt, hold)) * ALARM_BARREL_RATE;
    return driver.sample(state.angle, hold, dt);
  };

  it('레버가 떨어지면 정지 턱까지 울리고, 다시 들리면 대기 턱으로 건너가 꼭 한 바퀴를 채운다', () => {
    const driver = new AlarmTrainDriver();
    const state = { angle: 0 };
    driver.sample(0, { lifted: true, enabled: true }, 0);
    expect(driver.demand(1, { lifted: true, enabled: true })).toBe(0);
    const strikes: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      strikes.push(...driver.takeStrikes(0.3, Infinity, { lifted: false, enabled: true }).map((s) => s.gong));
      step(driver, state, 0.1, { lifted: false, enabled: true });
    }
    expect(strikes).toEqual(Array(13).fill(5));
    expect(driver.sample(state.angle, { lifted: false, enabled: true }, 0).seconds).toBeCloseTo(ALARM_STOP_SECONDS, 6);
    for (let i = 0; i < 20; i += 1) step(driver, state, 0.1, { lifted: true, enabled: true });
    expect(state.angle / ALARM_BARREL_RATE).toBeCloseTo(ALARM_DRUM_SECONDS, 6);
    expect(driver.demand(1, { lifted: true, enabled: true })).toBe(0);
  });

  it('온오프 레버가 거버너를 붙잡으면 레버가 떨어져도 돌지 않고, 태엽이 떨어지면 그 자리에 선다', () => {
    const driver = new AlarmTrainDriver();
    const state = { angle: 0 };
    driver.sample(0, { lifted: true, enabled: false }, 0);
    expect(driver.demand(1, { lifted: false, enabled: false })).toBe(0);
    for (let i = 0; i < 30; i += 1) step(driver, state, 0.1, { lifted: false, enabled: true });
    expect(step(driver, state, 0.1, { lifted: false, enabled: true }, 0).seconds).toBeCloseTo(3, 6);
    expect(driver.takeStrikes(1, 0, { lifted: false, enabled: true })).toEqual([]);
  });

  it('드럼이 도는 동안에만 거버너 웨이트가 벌어지고, 턱에 걸리든 태엽이 떨어지든 레버가 붙잡든 서면 접힌다', () => {
    const run = { lifted: false, enabled: true };
    const driver = new AlarmTrainDriver();
    const state = { angle: 0 };
    driver.sample(0, { lifted: true, enabled: true }, 0);
    const level = (hold: typeof run, available = Infinity): number => alarmGovernorLevel(step(driver, state, 0.05, hold, available));
    const opened = Array.from({ length: 8 }, () => level(run));
    expect(opened[0]).toBeGreaterThan(0);
    expect(opened[0]).toBeLessThan(0.3);
    expect(opened[7]).toBe(1);
    for (const stop of [(): number => level(run, 0), (): number => level({ ...run, enabled: false })]) {
      const folding = Array.from({ length: 8 }, stop);
      expect(folding[0]).toBeGreaterThan(0.7);
      expect(folding[7]).toBe(0);
      for (let i = 0; i < 8; i += 1) level(run);
    }
    while (driver.demand(0.05, run) > 0) level(run);
    for (let i = 0; i < 8; i += 1) level(run);
    expect(level(run)).toBe(0);
  });

  it('배속이 레버가 떨어진 동안을 건너뛰어도 release가 드럼을 한 바퀴 푼다', () => {
    const driver = new AlarmTrainDriver();
    const state = { angle: 0 };
    driver.sample(0, { lifted: true, enabled: true }, 0);
    driver.release();
    for (let i = 0; i < 200; i += 1) step(driver, state, 0.1, { lifted: true, enabled: true });
    expect(state.angle / ALARM_BARREL_RATE).toBeCloseTo(ALARM_DRUM_SECONDS, 6);
  });

  it('울리다가 시계를 옮기면 남은 타를 울리지 않고 준 자리에 서고, 배럴은 그만큼 더 풀린다', () => {
    const driver = new AlarmTrainDriver();
    const state = { angle: 0 };
    const up = { lifted: true, enabled: true };
    driver.sample(0, up, 0);
    for (let i = 0; i < 40; i += 1) step(driver, state, 0.1, { lifted: false, enabled: true });
    expect(driver.position).toBeCloseTo(4, 6);
    driver.settle(0);
    expect(driver.takeStrikes(1000, Infinity, up)).toEqual([]);
    expect(step(driver, state, 0.1, up)).toMatchObject({ turned: ALARM_DRUM_SECONDS, seconds: 0 });
    expect(state.angle / ALARM_BARREL_RATE).toBeCloseTo(ALARM_DRUM_SECONDS, 6);
    expect(driver.demand(1, up)).toBeCloseTo(0, 9);
    // 이미 울린 뒤의 자리로 되돌리면 레버가 내려와 있어도 다시 울리지 않는다.
    driver.settle(ALARM_STOP_SECONDS);
    expect(driver.takeStrikes(1000, Infinity, { lifted: false, enabled: true })).toEqual([]);
  });

  it('드럼이 두 턱 사이에 있는 동안 셀렉터는 움직이지 않는다', () => {
    const driver = new AlarmTrainDriver();
    const state = { angle: 0 };
    driver.sample(0, { lifted: true, enabled: true }, 0);
    expect(driver.select('carillon')).toBe('carillon');
    step(driver, state, 0.5, { lifted: false, enabled: true });
    expect(driver.select('plain')).toBe('carillon');
    for (let i = 0; i < 200; i += 1) step(driver, state, 0.1, { lifted: false, enabled: true });
    expect(driver.select('plain')).toBe('plain');
  });
});

describe('켬/끔 손잡이와 온/오프 레버', () => {
  it('손잡이의 두 자리에서 레버가 두 각도에 서고, 그 사이 7°가 바늘의 60°가 된다', () => {
    const handle = buildAlarm(mats);
    const graph = new MechanismGraph();
    registerAlarm(graph, handle);

    const outOn = new Map(graph.evaluate(0, {
      ...RESTING, [ALARM_SWITCH_KEY]: alarmSwitchAngle(true),
    }));
    const outOff = new Map(graph.evaluate(0, {
      ...RESTING, [ALARM_SWITCH_KEY]: alarmSwitchAngle(false),
    }));
    expect(outOn.get(ALARM_IDS.onOff)).toBeCloseTo(ALARM_ONOFF_ANGLES.true, 12);
    expect(outOff.get(ALARM_IDS.onOff)).toBeCloseTo(ALARM_ONOFF_ANGLES.false, 12);
    const { sector, pinion, front } = ONOFF_TEETH;
    const turn = (ALARM_ONOFF_ANGLES.false - ALARM_ONOFF_ANGLES.true) * (sector / pinion) * (front[0] / front[1]);
    expect(turn).toBeCloseTo(Math.PI / 3, 12);
  });

  it('꺼짐 자세에서는 레버 옆면이 제동 드럼에 닿고, 켜면 떨어진다', () => {
    const handle = buildAlarm(mats);
    const graph = new MechanismGraph();
    registerAlarm(graph, handle);
    const lever = handle.onOffLever.children[0] as THREE.Mesh;
    /** 드럼 표면(거버너 축에서 1.1)과 레버 사이의 틈. */
    const gap = (alarmEnabled: boolean): number => {
      graph.evaluate(0, { ...RESTING, [ALARM_SWITCH_KEY]: alarmSwitchAngle(alarmEnabled) });
      handle.group.updateMatrixWorld(true);
      const pos = lever.geometry.getAttribute('position');
      const index = lever.geometry.index!;
      const drum = new THREE.Vector3(ALARM_POS.governor.x, ALARM_POS.governor.y, 0);
      let min = Infinity;
      for (let k = 0; k < index.count; k += 3) {
        const tri = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(pos, index.getX(k + i)).applyMatrix4(lever.matrixWorld).setZ(0));
        tri.forEach((a, i) => {
          min = Math.min(min, new THREE.Line3(a, tri[(i + 1) % 3]).closestPointToPoint(drum, true, new THREE.Vector3()).distanceTo(drum) - 1.1);
        });
      }
      return min;
    };
    expect(gap(false)).toBeGreaterThan(0);
    expect(gap(false)).toBeLessThan(0.02);
    expect(gap(true)).toBeGreaterThan(0.5);
  });
});

describe('알람 소형 거버너 증속비(sonnerie 패턴)', () => {
  it('배럴이 도는 만큼 거버너 피니언이 증속비만큼 돈다', () => {
    const handle = buildAlarm(mats);
    const graph = new MechanismGraph();
    registerAlarm(graph, handle);
    const angle = (turned: number): number => graph.evaluate(0, { ...RESTING, alarmDrive: { ...RESTING_ALARM, turned } }).get(ALARM_IDS.governor)!;
    expect(Math.abs(angle(1) - angle(0))).toBeCloseTo(ALARM_BARREL_RATE * ALARM_GOV_RATIO, 6);
    expect(ALARM_GOV_RATIO).toBe(144);
  });
});

describe('배치·조립', () => {
  const hub = new THREE.Vector2(0, 0);
  const HUB_RADIUS = 8.75;
  // Q8b: 투르비용 축이 (0,-19)에서 (0,-20)으로 옮겨졌다.
  const tourbillon = new THREE.Vector2(0, -20);
  const TOURBILLON_BUFFER = 5;
  const MOVEMENT_SAFE_RADIUS = 34;

  function discPoints(c: THREE.Vector2, r: number): THREE.Vector2[] {
    const out: THREE.Vector2[] = [];
    for (let i = 0; i < 48; i += 1) {
      const a = (i / 48) * TWO_PI;
      out.push(new THREE.Vector2(c.x + r * Math.cos(a), c.y + r * Math.sin(a)));
    }
    return out;
  }

  const int1Tip = (ALARM_TEETH.int1Wheel * ALARM_MODULE.train) / 2 + ALARM_MODULE.train;
  const int2Tip = (ALARM_TEETH.int2Wheel * ALARM_MODULE.train) / 2 + ALARM_MODULE.train;
  const barrelTip = (ALARM_TEETH.barrelWheel * ALARM_MODULE.barrel) / 2 + ALARM_MODULE.barrel;
  const govTip = 0.9 + 1.3 + 0.5;

  const discs: Array<[string, THREE.Vector2, number]> = [
    ['barrelWheel', ALARM_POS.barrel, barrelTip],
    ['int1', ALARM_POS.int1, int1Tip],
    ['int2', ALARM_POS.int2, int2Tip],
    ['governor', ALARM_POS.governor, govTip],
  ];

  it('알람 기구 원판들이 허브·투르비용·무브먼트 반지름 밖/안에 있다', () => {
    for (const [name, c, r] of discs) {
      for (const p of discPoints(c, r)) {
        expect(p.length(), `${name} 무브먼트 반지름`).toBeLessThan(MOVEMENT_SAFE_RADIUS);
        expect(p.distanceTo(hub), `${name} 허브`).toBeGreaterThan(0.01);
      }
      expect(c.distanceTo(hub), `${name} 허브 중심거리`).toBeGreaterThan(HUB_RADIUS);
      expect(c.distanceTo(tourbillon), `${name} 투르비용`).toBeGreaterThan(TOURBILLON_BUFFER + r);
    }
  });

  it('알람 기구 원판끼리 서로 겹치지 않는다(맞물림 쌍 제외)', () => {
    const meshed = new Set(['barrelWheel|int1', 'int1|int2', 'int2|governor']);
    for (let i = 0; i < discs.length; i += 1) {
      for (let j = i + 1; j < discs.length; j += 1) {
        const [na, ca, ra] = discs[i];
        const [nb, cb, rb] = discs[j];
        if (meshed.has(`${na}|${nb}`) || meshed.has(`${nb}|${na}`)) continue;
        expect(ca.distanceTo(cb), `${na} ↔ ${nb}`).toBeGreaterThan(ra + rb);
      }
    }
  });

  it('createMovement에 알람 기구(그룹 H)가 등록된다', () => {
    const movement = createMovement(mats);
    const ids = movement.parts.map((p) => p.id);
    for (const id of [
      'alarmReleaseCam', 'alarmReleaseLever', 'alarmOnOffLever',
      'alarmBarrelWheel', 'alarmReduction1', 'alarmReduction2', 'alarmGovernor',
    ]) {
      expect(ids).toContain(id);
    }
    const parts = [movement.alarm, movement.alarmRelease, movement.alarmDrum, movement.alarmSetting].flatMap((m) => m.parts);
    expect(parts).toHaveLength(27);
    for (const p of parts) expect(p.groupId).toBe('H');
  });
});
