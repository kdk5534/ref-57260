// 더블 역행 라트라팡트 크로노그래프 테스트

import { describe, it, expect } from 'vitest';
import { Chronograph } from '../src/core/chronograph';

describe('Chronograph 기본 계수', () => {
  it('초기 상태는 정지, 전부 0이다', () => {
    const c = new Chronograph();
    expect(c.running).toBe(false);
    expect(c.next).toBe('start');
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

  it('시작하고 75초면 분 카운터 1, 초침 15다', () => {
    const c = new Chronograph();
    c.press();
    c.tick(75);
    expect(c.running).toBe(true);
    expect(c.elapsedSeconds).toBeCloseTo(75, 9);
    expect(c.minuteCounter).toBe(1);
    expect(c.chronoSecond).toBeCloseTo(15, 9);
  });

  it('시 카운터는 3600초마다 1씩 오르고 12에서 순환한다', () => {
    const c = new Chronograph();
    c.press();
    c.tick(3600 * 2 + 130);
    expect(c.hourCounter).toBe(2);
    expect(c.minuteCounter).toBe(2);
    expect(c.chronoSecond).toBeCloseTo(10, 9);

    c.tick(3600 * 12);
    expect(c.hourCounter).toBe(2);
  });

  it('초침 값은 항상 [0,60) 범위다', () => {
    const c = new Chronograph();
    c.press();
    for (let i = 0; i < 200; i += 1) {
      c.tick(0.7);
      expect(c.chronoSecond).toBeGreaterThanOrEqual(0);
      expect(c.chronoSecond).toBeLessThan(60);
      expect(c.splitSecond).toBeGreaterThanOrEqual(0);
      expect(c.splitSecond).toBeLessThan(60);
    }
  });
});

describe('크라운 푸셔', () => {
  it('누를 때마다 시작 → 정지 → 귀령으로만 돈다', () => {
    const c = new Chronograph();
    for (let round = 0; round < 2; round += 1) {
      expect(c.next).toBe('start');
      c.press();
      expect([c.running, c.next]).toEqual([true, 'stop']);
      c.tick(20);
      c.press();
      expect([c.running, c.next]).toEqual([false, 'reset']);
      c.tick(20);
      expect(c.elapsedSeconds).toBeCloseTo(20, 9);
      c.press();
      expect([c.running, c.elapsedSeconds, c.splitSecond]).toEqual([false, 0, 0]);
    }
    expect(c.presses).toEqual({ crown: 6, split: 0 });
  });
});

describe('라트라팡트 푸셔', () => {
  it('누르면 스플릿 초침이 서고, 다시 누르면 따라잡는다', () => {
    const c = new Chronograph();
    c.press();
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
    expect(c.presses).toEqual({ crown: 1, split: 2 });
  });

  it('귀령해도 세워 둔 스플릿 초침은 푸셔를 다시 누를 때까지 그 자리에 있다', () => {
    const c = new Chronograph();
    c.press();
    c.tick(3712);
    c.split();
    c.tick(5);
    c.press();
    c.press();
    expect(c.elapsedSeconds).toBe(0);
    expect(c.splitLocked).toBe(true);
    expect(c.splitSecond).toBeCloseTo(52, 9);
    c.split();
    expect(c.splitSecond).toBe(0);
  });
});
