// 차임 알람의 시 호출 레버 — 돌기가 멜로디 뒤에 소네리 훅을 여는 때와, 핀이 갈고리를 미는 각을 검증하는 테스트
import { describe, it, expect } from 'vitest';
import { alarmCallAngle, callLift } from '../src/movement/modules/alarmCall';
import { ALARM_CALL, ALARM_DRUM_SECONDS, ALARM_PINS, ALARM_STOP_SECONDS } from '../src/movement/modules/alarmPlan';
import { ALARM_DRUM_SHIFT } from '../src/movement/modules/alarmDrum';
import { FALL_SECONDS } from '../src/movement/modules/repeater';
import { HOOK_FREE, triggerLift } from '../src/movement/modules/strikeHooks';
import { TRIGGER_TRAVEL } from '../src/movement/modules/repeaterTrigger';

const TWO_PI = Math.PI * 2;
/** 대기 턱에서 seconds초 돈 드럼이 레버를 든 각. */
const leverAt = (seconds: number, height: number = ALARM_DRUM_SHIFT): number => alarmCallAngle((-TWO_PI * seconds) / ALARM_DRUM_SECONDS, height);
const steps = Array.from({ length: 1401 }, (_, i) => i / 100);

describe('시 호출 레버', () => {
  it('마지막 음이 울린 뒤에 훅을 열어 랙이 다 떨어질 때까지 붙들고, 드럼이 정지 턱에 서기 전에 놓는다', () => {
    const last = ALARM_PINS.carillon[ALARM_PINS.carillon.length - 1].seconds;
    expect(ALARM_CALL.opens).toBeGreaterThan(last);
    expect(ALARM_CALL.closes - ALARM_CALL.opens).toBeGreaterThan(2 * FALL_SECONDS);
    for (let s = ALARM_CALL.opens; s < ALARM_CALL.closes - 0.001; s += 0.01) expect(callLift(leverAt(s)), `${s.toFixed(2)}초`).toBeGreaterThan(HOOK_FREE.hour);
    expect(ALARM_CALL.closes).toBeLessThan(ALARM_STOP_SECONDS);
    for (const s of steps.filter((t) => t > ALARM_CALL.closes + 0.001 || t < 12)) expect(leverAt(s), `${s}초`).toBe(0);
  });

  it('단일 공 자리로 내려앉은 드럼의 돌기는 꼬리 밑으로 지나간다', () => {
    for (const s of steps) expect(leverAt(s, 0)).toBe(0);
  });

  it('쉬는 핀은 갈고리에서 떨어져 있어, 트리거가 훅을 끝까지 들어도 레버를 끌지 않는다', () => {
    expect(callLift(0)).toBe(0);
    // 훅이 들리면 갈고리는 핀이 미는 쪽으로 달아나므로, 레버가 따라 들려야 하는 각은 늘 훅의 각보다 작다.
    expect(callLift(ALARM_CALL.lift)).toBeLessThan(triggerLift(TRIGGER_TRAVEL));
  });
});
