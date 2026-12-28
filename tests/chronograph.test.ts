// 더블 역행 라트라팡트 크로노그래프 테스트

import { describe, it, expect } from 'vitest';
import { Chronograph } from '../src/core/chronograph';

describe('Chronograph 기본 계수', () => {
  it('초기 상태는 정지, 전부 0이다', () => {
    const c = new Chronograph();
    expect(c.running).toBe(false);
    expect(c.elapsedSeconds).toBe(0);
    expect(c.chronoSecond).toBe(0);
    expect(c.splitSecond).toBe(0);
    expect(c.minuteCounter).toBe(0);
    expect(c.hourCounter).toBe(0);
  });

  it('정지 상태에서는 tick이 누적되지 않는다', () => {
    const c = new Chronograph();
    c.tick(10);
    expect(c.elapsedSeconds).toBe(0);
  });

  it('start 후 75초면 분 카운터 1, 초침 15다', () => {
    const c = new Chronograph();
    c.start();
    c.tick(75);
    expect(c.running).toBe(true);
    expect(c.elapsedSeconds).toBeCloseTo(75, 9);
    expect(c.minuteCounter).toBe(1);
    expect(c.chronoSecond).toBeCloseTo(15, 9);
  });

  it('시 카운터는 3600초마다 1씩 오르고 12에서 순환한다', () => {
    const c = new Chronograph();
    c.start();
    c.tick(3600 * 2 + 130);
    expect(c.hourCounter).toBe(2);
    expect(c.minuteCounter).toBe(2);
    expect(c.chronoSecond).toBeCloseTo(10, 9);

    c.tick(3600 * 12);
    expect(c.hourCounter).toBe(2);
  });

  it('stop 후에는 더 누적되지 않는다', () => {
    const c = new Chronograph();
    c.start();
    c.tick(20);
    c.stop();
    c.tick(20);
    expect(c.elapsedSeconds).toBeCloseTo(20, 9);
    expect(c.running).toBe(false);
  });
});

describe('Chronograph 라트라팡트', () => {
  it('split 호출 시 스플릿 초침이 고정되고, 재호출하면 추격 복귀한다', () => {
    const c = new Chronograph();
    c.start();
    c.tick(10);
    c.split();
    expect(c.splitLocked).toBe(true);
    expect(c.splitSecond).toBeCloseTo(10, 9);

    c.tick(5);
    expect(c.chronoSecond).toBeCloseTo(15, 9);
    expect(c.splitSecond).toBeCloseTo(10, 9);

    c.split();
    expect(c.splitLocked).toBe(false);
    expect(c.splitSecond).toBeCloseTo(15, 9);

    c.tick(5);
    expect(c.splitSecond).toBeCloseTo(20, 9);
  });

  it('초침 값은 항상 [0,60) 범위다', () => {
    const c = new Chronograph();
    c.start();
    for (let i = 0; i < 200; i += 1) {
      c.tick(0.7);
      expect(c.chronoSecond).toBeGreaterThanOrEqual(0);
      expect(c.chronoSecond).toBeLessThan(60);
      expect(c.splitSecond).toBeGreaterThanOrEqual(0);
      expect(c.splitSecond).toBeLessThan(60);
    }
  });
});

describe('Chronograph reset', () => {
  it('reset 후에는 모든 값이 0이고 정지 상태다', () => {
    const c = new Chronograph();
    c.start();
    c.tick(3700);
    c.split();
    c.reset();
    expect(c.running).toBe(false);
    expect(c.splitLocked).toBe(false);
    expect(c.elapsedSeconds).toBe(0);
    expect(c.chronoSecond).toBe(0);
    expect(c.splitSecond).toBe(0);
    expect(c.minuteCounter).toBe(0);
    expect(c.hourCounter).toBe(0);
  });
});

describe('작동 중 귀령', () => {
  it('정지·해제까지 한꺼번에 하므로 세 컬럼 휠이 모두 제 상태의 칸에 선다', () => {
    // 6기둥 휠은 30° 걸음마다 기둥과 골이 번갈아 온다. 첫째는 기둥에서 물리고, 둘째는 골에서 집게가 문다.
    const c = new Chronograph();
    const phase = (i: number): number => (c.columnWheelAngles[i] % 60) / 30;
    c.start();
    c.split();
    expect([phase(0), phase(1)]).toEqual([1, 1]);
    c.reset();
    expect(c.running || c.splitLocked).toBe(false);
    expect([phase(0), phase(1)]).toEqual([0, 0]);
    c.start();
    expect([phase(0), phase(1)]).toEqual([1, 0]);
  });
});

describe('Chronograph 컬럼 휠', () => {
  it('start/stop은 첫 번째 휠, split은 두 번째를 30도씩, reset은 세 번째를 기둥 한 칸(60도) 돌린다', () => {
    const c = new Chronograph();
    expect(c.columnWheelAngles).toEqual([0, 0, 0]);

    c.start();
    expect(c.columnWheelAngles).toEqual([30, 0, 0]);

    c.split();
    expect(c.columnWheelAngles).toEqual([30, 30, 0]);

    c.split();
    expect(c.columnWheelAngles).toEqual([30, 60, 0]);

    c.stop();
    expect(c.columnWheelAngles).toEqual([60, 60, 0]);

    c.reset();
    expect(c.columnWheelAngles).toEqual([60, 60, 60]);
  });

  it('중복 start/stop은 휠을 돌리지 않는다', () => {
    const c = new Chronograph();
    c.start();
    c.start();
    expect(c.columnWheelAngles[0]).toBe(30);
    c.stop();
    c.stop();
    expect(c.columnWheelAngles[0]).toBe(60);
  });

  it('반환된 각도 배열을 바꿔도 내부 상태는 그대로다', () => {
    const c = new Chronograph();
    c.start();
    const angles = c.columnWheelAngles;
    angles[0] = 999;
    expect(c.columnWheelAngles[0]).toBe(30);
  });
});
