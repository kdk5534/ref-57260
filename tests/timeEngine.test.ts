// 시뮬레이션 시간과 파워리저브 모델 테스트

import { describe, it, expect } from 'vitest';
import {
  TimeEngine,
  MOVEMENT_MAX_HOURS,
  STRIKING_RUN_SECONDS,
  STRIKING_MAX_HOURS,
  ALARM_RUN_SECONDS,
} from '../src/core/timeEngine';

const START = new Date('2026-07-25T09:00:00Z');

describe('TimeEngine 초기 상태', () => {
  it('생성 시각과 만충 리저브로 시작한다', () => {
    const e = new TimeEngine(START);
    expect(e.now.toISOString()).toBe(START.toISOString());
    expect(e.speed).toBe(1);
    expect(e.isRunning).toBe(true);
    expect(e.movementReserve).toBe(1);
    expect(e.strikingReserve).toBe(1);
    expect(e.alarmReserve).toBe(1);
    expect(e.crownPosition).toBe('winding');
    expect(e.alarmHatchOpen).toBe(false);
  });

  it('now 게터는 매번 새 Date를 돌려준다', () => {
    const e = new TimeEngine(START);
    const a = e.now;
    a.setUTCFullYear(1999);
    expect(e.now.getUTCFullYear()).toBe(2026);
  });
});

describe('TimeEngine tick', () => {
  it('배속이 시뮬레이션 시간에 반영된다', () => {
    const e = new TimeEngine(START);
    e.speed = 60;
    e.tick(1);
    expect(e.now.getTime() - START.getTime()).toBe(60_000);

    e.speed = 3600;
    e.tick(2);
    expect(e.now.getTime() - START.getTime()).toBe(60_000 + 7200_000);
  });

  it('배속에 음수를 넣으면 0으로 클램프된다', () => {
    const e = new TimeEngine(START);
    e.speed = -10;
    expect(e.speed).toBe(0);
    e.tick(5);
    expect(e.now.getTime()).toBe(START.getTime());
  });

  it('파워리저브는 시뮬레이션 시간과 1:1로 소모된다', () => {
    const e = new TimeEngine(START);
    e.speed = 3600;
    e.tick(1); // 시뮬레이션 1시간
    expect(e.movementReserve).toBeCloseTo((MOVEMENT_MAX_HOURS - 1) / MOVEMENT_MAX_HOURS, 9);
  });

  it('60시간이 지나면 멈추고 시간도 더 가지 않는다', () => {
    const e = new TimeEngine(START);
    e.speed = 3600;
    e.tick(60); // 시뮬레이션 60시간
    expect(e.movementReserve).toBe(0);
    expect(e.isRunning).toBe(false);

    const stoppedAt = e.now.getTime();
    e.tick(10);
    expect(e.now.getTime()).toBe(stoppedAt);
    expect(stoppedAt - START.getTime()).toBe(60 * 3600 * 1000);
  });

  it('리저브가 모자라면 남은 만큼만 전진한다', () => {
    const e = new TimeEngine(START);
    e.speed = 3600;
    e.tick(100); // 100시간 요청, 60시간만 가능
    expect(e.now.getTime() - START.getTime()).toBe(60 * 3600 * 1000);
    expect(e.isRunning).toBe(false);
  });
});

describe('TimeEngine 와인딩', () => {
  it('멈춘 뒤 감으면 다시 돈다', () => {
    const e = new TimeEngine(START);
    e.speed = 3600;
    e.tick(60);
    expect(e.isRunning).toBe(false);

    e.windMovement(5);
    expect(e.isRunning).toBe(true);
    expect(e.movementReserve).toBeCloseTo(5 / MOVEMENT_MAX_HOURS, 9);

    const before = e.now.getTime();
    e.tick(1);
    expect(e.now.getTime()).toBeGreaterThan(before);
  });

  it('최대치를 넘겨 감을 수 없다', () => {
    const e = new TimeEngine(START);
    e.windMovement(1000);
    expect(e.movementReserve).toBe(1);
  });

  it('0 이하의 턴은 무시한다', () => {
    const e = new TimeEngine(START);
    e.speed = 3600;
    e.tick(10);
    const before = e.movementReserve;
    e.windMovement(0);
    e.windMovement(-5);
    expect(e.movementReserve).toBe(before);
  });
});

describe('TimeEngine 타격·알람 배럴', () => {
  it('타격 소모는 무브먼트 리저브에 영향을 주지 않는다', () => {
    const e = new TimeEngine(START);
    expect(e.runStriking(STRIKING_RUN_SECONDS / STRIKING_MAX_HOURS)).toBeCloseTo(STRIKING_RUN_SECONDS / STRIKING_MAX_HOURS, 9);
    expect(e.strikingReserve).toBeCloseTo((STRIKING_MAX_HOURS - 1) / STRIKING_MAX_HOURS, 9);
    expect(e.movementReserve).toBe(1);
  });

  it('타격 배럴은 0 아래로 내려가지 않고, 남은 만큼만 돌았다고 알린다', () => {
    const e = new TimeEngine(START);
    expect(e.runStriking(100000)).toBeCloseTo(STRIKING_RUN_SECONDS, 6);
    expect(e.runStriking(1)).toBe(0);
    expect(e.strikingReserve).toBe(0);
    e.windStriking(3);
    expect(e.strikingReserve).toBeCloseTo(3 / STRIKING_MAX_HOURS, 9);
  });

  it('알람 배럴도 독립적으로 소모·충전된다', () => {
    const e = new TimeEngine(START);
    expect(e.runAlarm(100000)).toBeCloseTo(ALARM_RUN_SECONDS, 6);
    expect(e.runAlarm(1)).toBe(0);
    expect(e.alarmReserve).toBe(0);
    expect(e.strikingReserve).toBe(1);
    e.windAlarm(1000);
    expect(e.alarmReserve).toBe(1);
  });
});

describe('TimeEngine 시각 조작', () => {
  it('setTime은 양방향으로 동작한다', () => {
    const e = new TimeEngine(START);
    const past = new Date('2020-01-01T00:00:00Z');
    e.setTime(past);
    expect(e.now.toISOString()).toBe(past.toISOString());

    const future = new Date('2030-01-01T00:00:00Z');
    e.setTime(future);
    expect(e.now.toISOString()).toBe(future.toISOString());
  });

  it('adjustMinutes는 분 단위로 앞뒤 이동한다', () => {
    const e = new TimeEngine(START);
    e.adjustMinutes(90);
    expect(e.now.getTime() - START.getTime()).toBe(90 * 60000);
    e.adjustMinutes(-120);
    expect(e.now.getTime() - START.getTime()).toBe(-30 * 60000);
  });

  it('syncToRealTime은 현재 실제 시각에 맞춘다', () => {
    const e = new TimeEngine(START);
    e.syncToRealTime();
    expect(Math.abs(e.now.getTime() - Date.now())).toBeLessThan(2000);
  });

  it('크라운 위치와 알람 해치 상태를 바꿀 수 있다', () => {
    const e = new TimeEngine(START);
    e.crownPosition = 'setting';
    e.alarmHatchOpen = true;
    expect(e.crownPosition).toBe('setting');
    expect(e.alarmHatchOpen).toBe(true);
  });
});
