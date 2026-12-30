// Q9b 감기 게이트 — 크라운을 돌린 만큼 래칫이 돌고, 배럴이 푼 만큼 트레인이 돌며, 태엽의 코일 수가 그 차이와 맞는지 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { createAppState } from '../src/appState';
import type { BarrelAssembly } from '../src/geometry/mainspring';
import { CrownController } from '../src/interaction/crown';
import type { SceneHandle } from '../src/scene/scene';
import { KEYLESS_TEETH as T } from '../src/movement/modules/keyless';
import {
  ALARM_BARREL_TURNS, ALARM_MAX_HOURS, HOURS_PER_TURN, MOVEMENT_BARREL_TURNS, MOVEMENT_MAX_HOURS, RATCHET_TEETH,
  STRIKING_BARREL_TURNS, STRIKING_MAX_HOURS, TimeEngine,
} from '../src/core/timeEngine';

const TWO_PI = Math.PI * 2;
const HOUR = 3600;

function makeRig() {
  const movement = createMovement(createMaterials());
  const kinematics = new MovementKinematics(movement);
  const app = createAppState();
  const { engine } = app;
  engine.setTime(new Date('2026-12-14T03:17:42.250Z'));
  let elapsed = 0;
  const step = (seconds: number, dt = 0.05): void => {
    engine.tick(seconds);
    elapsed += dt;
    kinematics.update({
      trainMs: engine.trainMs, setMs: engine.setMs, running: engine.isRunning, movementWind: engine.movementReserve,
      strikingWind: engine.strikingReserve, alarmWind: engine.alarmReserve, wound: engine.wound, chronograph: app.chrono,
      elapsedSeconds: elapsed, dtSeconds: dt, displayTimeZone: app.ownerCity.timeZone, secondZoneMs: app.secondZone.offsetMs, cityTurn: app.secondZone.cityTurn, crownPosition: engine.crownPosition,
      sonnerieMode: app.striking.config.mode, nightSilence: app.striking.config.nightSilence, alarmHour: app.alarm.hour, alarmMinute: app.alarm.minute, alarmEnabled: app.alarm.enabled, alarmSound: app.alarm.sound,
    });
  };
  step(0);
  return { movement, kinematics, engine, app, step };
}

const { movement, kinematics, engine, app, step } = makeRig();
const barrels: Array<[string, BarrelAssembly, () => number]> = [
  ['무브먼트 1', movement.movementBarrels[0], () => engine.movementReserve],
  ['무브먼트 2', movement.movementBarrels[1], () => engine.movementReserve],
  ['타격', movement.strikingBarrel, () => engine.strikingReserve],
  ['알람', movement.alarmBarrel, () => engine.alarmReserve],
];
/** 감는 쪽이 내는 쪽보다 앞선 각에서 남은 감김을 뺀 값. 태엽 양 끝이 두 몸체에 붙어 있으면 늘 같다. */
const slack = (b: BarrelAssembly, level: number): number => (
  b.wound.rotation.z - b.output.rotation.z - TWO_PI * b.turns * level
);

describe('배럴 바퀴 수', () => {
  it('크라운 한 바퀴가 감기 잇수비를 거쳐 세 배럴 모두 정확히 한 시간치를 감는다', () => {
    const perTurn = [
      [T.windingPinion / T.ratchetWheel, MOVEMENT_BARREL_TURNS / MOVEMENT_MAX_HOURS],
      [T.windingPinion / T.strikingRatchetWheel, STRIKING_BARREL_TURNS / STRIKING_MAX_HOURS],
      [(T.alarmWindingPinion / T.alarmWindingWheel) * (T.alarmWindingWheelPinion / T.alarmRatchetWheel), ALARM_BARREL_TURNS / ALARM_MAX_HOURS],
    ];
    for (const [gears, perHour] of perTurn) expect(gears).toBeCloseTo(perHour * HOURS_PER_TURN, 12);
  });

  it('태엽마다 만충에서 소진까지 필요한 바퀴보다 더 풀릴 수 있다', () => {
    for (const [name, b] of barrels) {
      expect(b.mainspring.availableTurns, name).toBeGreaterThan(b.turns);
      expect(b.mainspring.turnsAt(1) - b.mainspring.turnsAt(0), name).toBeCloseTo(b.turns, 9);
    }
  });
});

describe('감고 풀기', () => {
  it('60시간을 가면 드럼이 대기어와 함께 23바퀴 남짓 돌고, 래칫은 서 있다', () => {
    const [a, b] = movement.movementBarrels;
    const before = [a, b].map((x) => ({ out: x.output.rotation.z, wound: x.wound.rotation.z }));
    const wheel = kinematics.angles.get('barrelWheelA')!;
    // 시각을 맞추느라 이미 몇 초 돌았으므로 남은 감김만큼 돈다(트레인은 박자 단위로 걸어 한 박자까지 어긋난다).
    const turns = MOVEMENT_BARREL_TURNS * engine.movementReserve;
    step(60 * HOUR);
    expect(engine.isRunning).toBe(false);
    expect((kinematics.angles.get('barrelWheelA')! - wheel) / TWO_PI).toBeCloseTo(turns, 4);
    [a, b].forEach((x, i) => {
      expect((x.output.rotation.z - before[i].out) / TWO_PI).toBeCloseTo(turns, 4);
      expect(x.wound.rotation.z).toBe(before[i].wound);
    });
  });

  it('크라운이 도는 각이 감긴 시간과 맞고, 두 무브먼트 배럴은 같은 만큼 감긴다', () => {
    const from = { crown: movement.crown.rotation.y, wound: movement.movementBarrels.map((b) => b.wound.rotation.z) };
    engine.windMovement(20);
    step(0);
    expect(Math.abs(movement.crown.rotation.y - from.crown) / TWO_PI).toBeCloseTo(20, 9);
    movement.movementBarrels.forEach((b, i) => {
      expect((b.wound.rotation.z - from.wound[i]) / TWO_PI).toBeCloseTo(20 * (T.windingPinion / T.ratchetWheel), 9);
    });
    expect(engine.movementReserve * MOVEMENT_MAX_HOURS).toBeCloseTo(20 * HOURS_PER_TURN, 9);
  });

  it('알람 크라운도 돌린 만큼 알람 배럴을 감는다', () => {
    engine.runAlarm(1e6);
    step(0);
    const from = { crown: movement.alarmCrown.rotation.x, wound: movement.alarmBarrel.wound.rotation.z };
    engine.windAlarm(6);
    step(0);
    expect(Math.abs(movement.alarmCrown.rotation.x - from.crown) / TWO_PI).toBeCloseTo(6, 9);
    expect((movement.alarmBarrel.wound.rotation.z - from.wound) / TWO_PI).toBeCloseTo((6 * ALARM_BARREL_TURNS) / ALARM_MAX_HOURS, 9);
  });

  it('가고 감기를 섞어도 두 몸체의 각 차이가 태엽의 감김과 맞고, 두 몸체 모두 뒤로 돌지 않는다', () => {
    const slack0 = barrels.map(([, b, level]) => slack(b, level()));
    let prev = barrels.map(([, b]) => [b.wound.rotation.z, b.output.rotation.z]);
    const acts: Array<() => void> = [
      () => step(3 * HOUR), () => engine.windMovement(7.3), () => engine.runStriking(120), () => engine.runAlarm(77),
      () => engine.windStriking(1.7), () => step(5.5 * HOUR), () => engine.windMovement(100), () => engine.windAlarm(2.2),
      () => engine.runStriking(370), () => engine.windStriking(100),
    ];
    for (const act of acts) {
      act();
      step(0);
      barrels.forEach(([name, b, level], i) => {
        expect(slack(b, level()), name).toBeCloseTo(slack0[i], 6);
        expect(b.wound.rotation.z, name).toBeGreaterThanOrEqual(prev[i][0] - 1e-9);
        expect(b.output.rotation.z, name).toBeGreaterThanOrEqual(prev[i][1] - 1e-9);
      });
      prev = barrels.map(([, b]) => [b.wound.rotation.z, b.output.rotation.z]);
    }
  });

  it('태엽의 바깥 끝은 드럼에 붙어 함께 돈다', () => {
    const outerEnd = (b: BarrelAssembly): number => {
      const spring = b.arbor.parent!.children.find((o) => (o as THREE.Mesh).geometry === b.mainspring.geometry)!;
      const pos = b.mainspring.geometry.getAttribute('position');
      b.group.updateMatrixWorld(true);
      // 바깥으로 갈수록 멀어지므로 가장 먼 정점이 바깥 끝이다.
      const p = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i))
        .reduce((far, q) => (Math.hypot(q.x, q.y) > Math.hypot(far.x, far.y) + 1e-6 ? q : far));
      return b.drum.worldToLocal(spring.localToWorld(p)).angleTo(new THREE.Vector3(1, 0, p.z));
    };
    engine.windMovement(100);
    engine.windAlarm(100);
    step(0);
    for (const [name, b, level] of barrels) {
      // 형상은 감김이 조금 변할 때마다 다시 쓴다 — 여기서는 지금 감김에 맞춰 놓고 본다.
      b.mainspring.setWindLevel(level());
      const at = outerEnd(b);
      const [w, o] = [b.wound.rotation.z, b.output.rotation.z];
      const turned = 0.37 * b.turns * TWO_PI;
      b.output.rotation.z = o + turned;
      b.mainspring.setWindLevel(level() - 0.37);
      expect(outerEnd(b), name).toBeCloseTo(at, 3);
      [b.wound.rotation.z, b.output.rotation.z] = [w, o];
    }
  });
});

describe('클릭', () => {
  it('감던 손을 놓으면 래칫이 톱니 하나 안에서 되돌아와 앉고, 그만큼 태엽이 풀린다', () => {
    const e = new TimeEngine(new Date('2026-12-14T00:00:00Z'));
    e.tick(20 * HOUR);
    e.windMovement(3.21);
    const [turns, hours] = [e.wound.movement, e.movementReserve * MOVEMENT_MAX_HOURS];
    e.releaseCrown();
    expect(e.wound.movement * RATCHET_TEETH).toBeCloseTo(Math.floor(turns * RATCHET_TEETH), 9);
    const back = turns - e.wound.movement;
    expect(back).toBeGreaterThan(0);
    expect(back).toBeLessThan(1 / RATCHET_TEETH);
    expect(hours - e.movementReserve * MOVEMENT_MAX_HOURS).toBeCloseTo((back * MOVEMENT_MAX_HOURS) / MOVEMENT_BARREL_TURNS, 9);
    const seated = { ...e.wound };
    e.releaseCrown();
    expect(e.wound).toEqual(seated);
  });

  it('다 감기면 더 돌려도 래칫이 돌지 않는다', () => {
    const e = new TimeEngine(new Date('2026-12-14T00:00:00Z'));
    e.windMovement(4);
    e.windStriking(4);
    e.windAlarm(4);
    expect(e.wound).toEqual({ movement: 0, striking: 0, alarm: 0 });
  });
});

describe('감기 버튼', () => {
  const crown = new CrownController({} as SceneHandle, movement, engine, app.secondZone, { addEventListener: () => {} } as unknown as HTMLElement);
  const dt = 1 / 60;
  /** 알람을 맞추며 헛돈 휠과 크라운까지 이어 보도록, 프레임마다 두 크라운이 돈 각을 모은다. */
  const play = (frames: number): { crown: number; alarm: number }[] => Array.from({ length: frames }, () => {
    const from = [movement.crown.rotation.y, movement.alarmCrown.rotation.x];
    crown.update(dt, kinematics.alarmSettingBusy);
    step(0, dt);
    return { crown: movement.crown.rotation.y - from[0], alarm: movement.alarmCrown.rotation.x - from[1] };
  });

  it('5턴을 손이 돌리는 빠르기로 돌려, 큰 크라운과 알람 크라운이 순간 이동하지 않고 태엽을 감는다', () => {
    engine.runStriking(1e6);
    engine.runAlarm(1e6);
    // 알람 시각을 먼저 맞춰 클릭이 설정 쪽에 걸려 있게 한다.
    app.alarm.hour = 3;
    play(240);
    engine.crownPosition = 'setting';
    play(20);
    const before = { striking: engine.strikingReserve, alarm: engine.alarmReserve };
    crown.wind('striking', 5);
    crown.wind('alarm', 5);
    const frames = play(300);
    expect(engine.crownPosition).toBe('winding');
    // 1초에 네 바퀴를 넘지 않는다. 요크가 건너가며 크라운을 끄는 몫과 래칫이 한 톱니까지 되돌아오는 몫만 따로다.
    const limit = 4 * dt * TWO_PI;
    const recoil = TWO_PI / RATCHET_TEETH;
    for (const f of frames) {
      expect(Math.abs(f.crown)).toBeLessThan(limit + recoil * (T.strikingRatchetWheel / T.windingPinion));
      expect(Math.abs(f.alarm)).toBeLessThan(limit + recoil * (T.alarmRatchetWheel / T.alarmWindingWheelPinion) * (T.alarmWindingWheel / T.alarmWindingPinion));
    }
    expect(frames.filter((f) => Math.abs(f.crown) > limit * 1.01).length).toBeLessThan(12);
    expect(frames.filter((f) => Math.abs(f.alarm) > limit * 1.01).length).toBeLessThan(2);
    // 두 배럴 모두 5시간치에서 마지막 한 톱니에 못 미친 만큼을 뺀 값이 찼다.
    for (const [gain, max, turns] of [
      [engine.strikingReserve - before.striking, STRIKING_MAX_HOURS, STRIKING_BARREL_TURNS], [engine.alarmReserve - before.alarm, ALARM_MAX_HOURS, ALARM_BARREL_TURNS],
    ]) {
      expect(gain * max).toBeLessThanOrEqual(5 * HOURS_PER_TURN + 1e-9);
      expect(gain * max).toBeGreaterThan(5 * HOURS_PER_TURN - max / turns / RATCHET_TEETH);
    }
    expect(play(10).every((f) => f.crown === 0 && f.alarm === 0)).toBe(true);
  });
});
