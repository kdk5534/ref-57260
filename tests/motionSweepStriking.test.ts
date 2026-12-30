// 미닛 리피터와 소네리가 울리는 내내 부딪히는 부품이 없는지 확인하는 작동 간섭 테스트
import { describe, it, expect } from 'vitest';
import { Sweep } from './interference/sweep';
import { BASE } from './interference/poses';
import { StrikingEngine } from '../src/core/striking';

/** 늘 같은 짝끼리 물려 도는 기어. 감사가 무거워 걸음마다 보지 않고 띄엄띄엄 본다. */
const GEARS = /^(strike(Transfer|Input|\w+Carrier|\w+Ring|DrumSun)|prStriking|handStriking|sonnerie(Intermediate|DrumFly|Fly|Governor|Barrel))/;

/** 발동한 타격이 끝날 때까지 시각을 now에 세워 두고 트레인만 흘리며 걸음마다 감사한다. */
class Bench {
  readonly sweep = new Sweep(['G']);
  private input;

  constructor(now: string) {
    this.input = { ...BASE, now: new Date(now) };
    this.sweep.rig.settle(this.input);
    this.sweep.look('준비', true);
  }

  /** 시각을 옮기고 seconds초 동안 앵커와 드럼이 자리 잡게 둔다. */
  moveTo(now: number, seconds: number): void {
    this.input = { ...BASE, now: new Date(now) };
    this.sweep.rig.settle(this.input, Math.ceil(seconds / 0.05), 0.05);
  }

  run(label: string, seconds: number, dt: number): void {
    const steps = Math.ceil(seconds / dt);
    for (let i = 1; i <= steps; i += 1) {
      this.sweep.rig.settle(this.input, 1, dt);
      this.sweep.look(`${label} ${(i * dt).toFixed(2)}초`, i % 25 === 0, i % 25 === 0 ? undefined : GEARS);
    }
  }

  /** 시각도 함께 흘리며 감사한다. */
  flow(label: string, start: number, seconds: number, dt: number): void {
    const steps = Math.ceil(seconds / dt);
    for (let i = 1; i <= steps; i += 1) {
      this.input = { ...BASE, now: new Date(start + i * dt * 1000) };
      this.sweep.rig.settle(this.input, 1, dt);
      this.sweep.look(`${label} ${(i * dt).toFixed(2)}초`, i % 25 === 0, i % 25 === 0 ? undefined : GEARS);
    }
  }

  get kinematics() { return this.sweep.rig.kinematics; }
}

describe('타격 기구가 도는 내내 부딪히는 부품이 없다', () => {
  it('12시 59분을 치는 리피터(가장 긴 운행)', () => {
    const b = new Bench('2026-12-14T03:59:20Z');
    expect(b.kinematics.triggerRepeater()).toBe(true);
    b.run('리피터', 23, 0.047);
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);

  // 스네일의 벽이 떨어져 있는 쿼터·분 부리를 옆에서 밀고, 시 스타는 랙이 다 올라올 때까지 기다렸다가 튄다.
  it.each([['정각', '2026-12-14T03:59:45Z', 24], ['쿼터', '2026-12-14T03:14:50Z', 18]] as const)('리피터가 치는 도중에 지나가는 %s', (label, at, seconds) => {
    const start = new Date(at).getTime();
    const b = new Bench(at);
    expect(b.kinematics.triggerRepeater()).toBe(true);
    b.flow(label, start, seconds, 0.05);
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);

  it.each([
    ['1쿼터', 1, '2026-12-14T05:15:00Z'], ['2쿼터', 2, '2026-12-14T05:30:00Z'], ['3쿼터', 3, '2026-12-14T05:45:00Z'], ['정시', 4, '2026-12-14T06:00:00Z'],
  ] as const)('그랑 소네리 %s', (label, quarter, at) => {
    const now = new Date(at);
    // 드럼은 30초 전에 이미 안쪽 턱까지 나서 있다. 캠은 탈진기의 박자를 따라 0.2초까지 늦게 쿼터에 닿는다.
    const b = new Bench(new Date(now.getTime() - 30_000).toISOString());
    b.kinematics.mountStrikingDrum(quarter);
    b.moveTo(now.getTime() - 30_000, 1);
    b.sweep.look('대기', true);
    b.moveTo(now.getTime() + 300, 0.05);
    expect(b.kinematics.triggerSonnerie(new StrikingEngine().update(new Date(now.getTime() - 1000), now, 'Asia/Seoul'))).toBe(true);
    b.run(label, quarter * 3.2 + 4.8, 0.047);
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);
});
