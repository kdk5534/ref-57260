// 알람 드럼이 풀려 한 바퀴 울리고, 셀렉터가 드럼을 올리고 내리고, 캠이 레버를 다시 들고, 크라운이 시각을 맞추고 태엽을 감는 내내 부딪히는 부품이 없는지 확인하는 작동 간섭 테스트
import { describe, it, expect } from 'vitest';
import { Sweep } from './interference/sweep';
import type { GroupId } from './interference/audit';
import { BASE, type PoseInput } from './interference/poses';
import { ALARM_DRUM_IDS, ALARM_DRUM_SECONDS } from '../src/movement/modules/alarmPlan';
import type { AlarmSound } from '../src/core/striking';

/** 늘 같은 짝끼리 물려 도는 기어. 감사가 무거워 걸음마다 보지 않고 띄엄띄엄 본다. */
const GEARS = /^(alarm(Reduction|DrumIdler|DrumWheel|Governor|BarrelWheel)|prAlarm|handAlarm)/;
const ALARM_AT = Date.parse('2026-12-14T22:00:00Z');

class Bench {
  readonly sweep: Sweep;
  input: PoseInput;

  constructor(sound: AlarmSound, groups: readonly GroupId[] = ['G', 'H']) {
    this.sweep = new Sweep(groups);
    this.input = { ...BASE, now: new Date(ALARM_AT - 60_000), alarmEnabled: true, alarmSound: sound };
    this.sweep.rig.settle(this.input);
    this.sweep.look('대기', true);
  }

  turnOf(id: string): number { return this.sweep.rig.kinematics.graph.node(id)!.object!.rotation.z; }

  run(label: string, seconds: number, dt: number): void {
    const steps = Math.ceil(seconds / dt);
    for (let i = 1; i <= steps; i += 1) {
      this.sweep.rig.settle(this.input, 1, dt);
      this.sweep.look(`${label} ${(i * dt).toFixed(2)}초`, i % 25 === 0, i % 25 === 0 ? undefined : GEARS);
    }
  }
}

describe('알람이 울리는 내내 부딪히는 부품이 없다', () => {
  it.each(['plain', 'carillon'] as const)('%s: 레버가 떨어져 한 바퀴를 울린다', (sound) => {
    const b = new Bench(sound);
    const from = b.turnOf(ALARM_DRUM_IDS.drum);
    b.input = { ...b.input, now: new Date(ALARM_AT + 30_000) };
    b.run('울림', ALARM_DRUM_SECONDS, 0.043);
    // 정지 턱에 걸려 한 바퀴에 조금 못 미쳐 서 있다.
    expect((from - b.turnOf(ALARM_DRUM_IDS.drum)) / (2 * Math.PI)).toBeCloseTo(13.1 / 14, 6);
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);

  it('셀렉터를 N에서 C로 밀고 되돌린다', () => {
    const b = new Bench('plain');
    for (const sound of ['carillon', 'plain'] as const) {
      b.input = { ...b.input, alarmSound: sound };
      b.run(sound, 0.5, 0.01);
    }
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);

  it('케이스의 켬/끔 손잡이를 S와 R 사이에서 옮긴다', () => {
    const b = new Bench('plain', ['H', 'case']);
    for (const alarmEnabled of [false, true]) {
      b.input = { ...b.input, alarmEnabled };
      for (let i = 1; i <= 24; i += 1) {
        b.sweep.rig.settle(b.input, 1, 0.015);
        b.sweep.look(`${alarmEnabled ? 'R로' : 'S로'} ${i}`, true);
      }
    }
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);

  it('캠이 두 시간 반에 걸쳐 레버를 들면 드럼이 대기 턱으로 건너간다', () => {
    // 시각을 띄엄띄엄 옮기므로 그 사이 쿼터를 건너뛰는 타격 기구(G)의 움직임은 보지 않는다.
    const b = new Bench('plain', ['H']);
    b.input = { ...b.input, now: new Date(ALARM_AT + 30_000) };
    b.sweep.rig.settle(b.input, 150, 0.1);
    for (let minutes = 5; minutes <= 160; minutes += 2.5) {
      b.input = { ...b.input, now: new Date(ALARM_AT + minutes * 60_000) };
      b.run(`${minutes}분 뒤`, 0.12, 0.04);
    }
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);

  it('알람 크라운을 거꾸로 돌려 시각을 맞추고, 바로 돌려 태엽을 감는다', () => {
    const b = new Bench('plain', ['A', 'H', 'I']);
    // 캠의 벼랑이 부리 밑을 지나가도록 지금 시각 바로 뒤에서 앞으로 맞춘다.
    b.input = { ...b.input, alarmHour: 6, alarmMinute: 10 };
    b.run('맞춤', 0.7, 0.012);
    b.run('맞춤 끝', 1.5, 0.1);
    const { alarm } = b.input.wound;
    for (let i = 1; i <= 24; i += 1) {
      b.input = { ...b.input, wound: { ...b.input.wound, alarm: alarm + i * 0.006 } };
      b.run(`감기 ${i}`, 0.02, 0.02);
    }
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);
});
