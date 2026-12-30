// 랙 훅·드럼 캠·리피터 트리거 — 훅이 래칫을 잡고 놓는 자리, 캠이 여는 때, 90%에서만 풀리는 갈고리, 소네리·리피터·차임 알람의 랙이 훅이 열린 뒤에만 떨어지는지 검증하는 테스트
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { StrikingEngine, type SonnerieMode } from '../src/core/striking';
import { ALL_OR_NOTHING_MIN, FALL_SECONDS, RACKS, REPEATER_DROP, REP_IDS } from '../src/movement/modules/repeater';
import { ALARM_CALL, ALARM_STOP_SECONDS } from '../src/movement/modules/alarmPlan';
import { hookAngle, SLIDE_TRAVEL, triggerAngle, TRIGGER_TRAVEL } from '../src/movement/modules/repeaterTrigger';
import { camLift, HOOK_FREE, HOOK_IDS, ratchetAngle, triggerLift } from '../src/movement/modules/strikeHooks';
import {
  DRUM_SECONDS, drumSecondsBefore, drumSecondsFor, HOOK_OPEN, QUARTERS, SECTIONS, type StrikeSection,
} from '../src/movement/modules/strikePlan';
import { RACK_TEETH } from '../src/movement/modules/strikeRacks';
import { BASE, PoseRig } from './interference/poses';

const TWO_PI = Math.PI * 2;
/** 쿼터 q의 멜로디가 끝나 드럼이 서기 before초 전의 드럼 각. */
const drumAt = (q: (typeof QUARTERS)[number], before: number): number => (
  (-TWO_PI * (drumSecondsBefore(q) + drumSecondsFor(q) - before)) / DRUM_SECONDS
);

describe('훅과 래칫', () => {
  it('랙이 몇 톱니를 떨어져 있어도 코가 골에 앉고, 들리기 전에는 랙이 더 떨어지지 못한다', () => {
    for (const section of SECTIONS) for (let k = 0; k <= RACK_TEETH[section]; k += 1) {
      const seated = ratchetAngle(section, k);
      expect(seated, `${section} ${k}`).toBeLessThan(HOOK_FREE[section] * 0.25);
      // 톱니를 조금이라도 더 떨어뜨리려면 코가 이끝을 넘어야 한다. 마지막 톱니 뒤에는 막을 이가 없어도 스네일이 받친다.
      if (k < RACK_TEETH[section]) expect(ratchetAngle(section, k + 0.2), `${section} ${k}`).toBeGreaterThan(HOOK_FREE[section] * 0.6);
    }
  });

  it('랙을 거두는 동안 코는 톱니의 등을 타고 천천히 오른다', () => {
    for (const section of SECTIONS) {
      let last = ratchetAngle(section, 1.97);
      // 이끝을 넘기 직전까지 본다. 그 뒤에는 다음 골로 떨어진다.
      for (let fallen = 1.95; fallen > 1.1; fallen -= 0.02) {
        const lever = ratchetAngle(section, fallen);
        expect(lever, `${section} ${fallen.toFixed(2)}`).toBeLessThan(HOOK_FREE[section] + 1e-6);
        expect(Math.abs(lever - last), `${section} ${fallen.toFixed(2)}`).toBeLessThan(HOOK_FREE[section] * 0.12);
        last = lever;
      }
    }
  });
});

describe('드럼 캠', () => {
  it('쿼터마다 마지막 음 뒤에 시 랙의 훅을 열고, 드럼이 서기 전에 도로 닫는다', () => {
    for (const q of QUARTERS) {
      expect(camLift('hour', drumAt(q, HOOK_OPEN.from + 0.1)), `${q}쿼터 전`).toBeLessThan(HOOK_FREE.hour);
      for (let t = HOOK_OPEN.from; t > HOOK_OPEN.to + 0.01; t -= 0.01) {
        expect(camLift('hour', drumAt(q, t)), `${q}쿼터 ${t.toFixed(2)}`).toBeGreaterThanOrEqual(HOOK_FREE.hour);
      }
      for (const t of [HOOK_OPEN.to - 0.02, 0]) expect(camLift('hour', drumAt(q, t)), `${q}쿼터 끝`).toBe(0);
    }
  });

  it('쁘띠 훅의 캠은 정시에만 연다', () => {
    for (const q of QUARTERS) {
      const open = Math.max(...Array.from({ length: 60 }, (_, i) => camLift('petite', drumAt(q, i * 0.02))));
      if (q === 4) expect(open).toBeGreaterThan(HOOK_FREE.hour); else expect(open, `${q}쿼터`).toBe(0);
    }
  });
});

describe('올-오어-나씽', () => {
  it('풀린 트리거의 턱을 비키려면 갈고리가 슬라이드를 90% 민 만큼 돌아야 한다', () => {
    for (const part of [0.3, 0.6, 1]) expect(hookAngle(0, TRIGGER_TRAVEL * part)).toBeCloseTo(ALL_OR_NOTHING_MIN * SLIDE_TRAVEL, 1);
    expect(hookAngle(0, TRIGGER_TRAVEL * 0.3) / SLIDE_TRAVEL).toBeGreaterThan(0.85);
    expect(hookAngle(0, TRIGGER_TRAVEL * 0.3) / SLIDE_TRAVEL).toBeLessThan(0.95);
  });

  it('덜 민 슬라이드에서는 트리거가 걸려 있어 어느 훅도 열리지 않는다', () => {
    for (let s = 0; s < ALL_OR_NOTHING_MIN; s += 0.05) {
      const lift = triggerLift(triggerAngle(s * SLIDE_TRAVEL, -1));
      for (const section of ['quarter', 'minute'] as const) expect(lift, `${s.toFixed(2)}`).toBeLessThan(HOOK_FREE[section] * 0.6);
    }
  });
});

describe('랙은 훅이 열린 동안에만 떨어진다', () => {
  const movement = createMovement(createMaterials());
  const rackIds = { hour: REP_IDS.hourRack, quarter: REP_IDS.quarterRack, minute: REP_IDS.minuteRack } as const;

  /** 발동한 뒤를 훑으며 더 떨어진 랙마다 그때의 훅이 열려 있는지 본다. 떨어진 톱니의 최댓값을 돌려준다. */
  function watch(rig: PoseRig, input: typeof BASE, seconds: number, hold: Partial<Record<string, number>> = {}): Record<StrikeSection, number> {
    const deepest = { hour: 0, quarter: 0, minute: 0 };
    const angle = (id: string): number => rig.kinematics.graph.node(id)!.object!.rotation.z;
    const teeth = (s: StrikeSection): number => Math.abs(angle(rackIds[s])) / RACKS[s].tooth;
    let last = { hour: 0, quarter: 0, minute: 0 };
    for (let t = 0; t < seconds; t += 0.01) {
      rig.settle(input, 1, 0.01);
      const now = { hour: teeth('hour'), quarter: teeth('quarter'), minute: teeth('minute') };
      for (const section of SECTIONS) {
        deepest[section] = Math.max(deepest[section], now[section]);
        if (now[section] <= last[section] + 1e-6) continue;
        for (const hook of section === 'hour' ? [HOOK_IDS.hour, HOOK_IDS.petite] : [HOOK_IDS.repeater]) {
          expect(angle(hook), `${section} 랙이 떨어지는 ${t.toFixed(2)}초의 ${hook}`).toBeGreaterThanOrEqual(HOOK_FREE[section] - 1e-6);
        }
      }
      for (const [id, most] of Object.entries(hold)) expect(angle(id), `${t.toFixed(2)}초의 ${id}`).toBeLessThan(most!);
      last = now;
    }
    return deepest;
  }

  it('리피터는 트리거가 세 랙을 함께 떨어뜨린다', () => {
    const rig = new PoseRig(movement);
    const input = { ...BASE, now: new Date('2026-12-14T03:59:20Z') };
    rig.settle(input);
    expect(rig.kinematics.triggerRepeater()).toBe(true);
    const deepest = watch(rig, input, REPEATER_DROP + FALL_SECONDS + 0.1);
    expect(deepest).toEqual({ hour: expect.closeTo(12, 6), quarter: expect.closeTo(3, 6), minute: expect.closeTo(14, 6) });
  });

  it.each([
    ['그랑 1쿼터', 'grande', '2026-12-14T05:15:00Z', 1, 2], ['그랑 정시', 'grande', '2026-12-14T06:00:00Z', 4, 3],
    ['쁘띠 1쿼터', 'petite', '2026-12-14T05:15:00Z', 1, 0], ['쁘띠 정시', 'petite', '2026-12-14T06:00:00Z', 4, 3],
  ] as const)('소네리 %s', (_label, mode, at, quarter, hours) => {
    const rig = new PoseRig(movement);
    const now = new Date(at);
    const input = { ...BASE, sonnerieMode: mode as SonnerieMode, nightSilence: false, now: new Date(now.getTime() - 30_000) };
    rig.kinematics.mountStrikingDrum(quarter);
    rig.settle(input, 20);
    const after = { ...input, now: new Date(now.getTime() + 300) };
    rig.settle(after, 1);
    const engine = new StrikingEngine();
    engine.config = { mode: mode as SonnerieMode, nightSilence: false };
    expect(rig.kinematics.triggerSonnerie(engine.update(new Date(now.getTime() - 1000), now, 'Asia/Seoul'))).toBe(true);
    // 쁘띠 소네리의 쿼터에는 둘째 훅이 끝까지 랙을 붙잡고 있다.
    const deepest = watch(rig, after, drumSecondsFor(quarter) + 0.3, hours === 0 ? { [HOOK_IDS.petite]: HOOK_FREE.hour * 0.5 } : {});
    expect(deepest).toEqual({ hour: expect.closeTo(hours, 6), quarter: 0, minute: 0 });
  }, 60_000);

  it.each([
    ['그랑이면 시를 부른다', 'grande', 'carillon', 7], ['쁘띠면 둘째 훅이 랙을 붙잡는다', 'petite', 'carillon', 0], ['단일 공 알람은 그랑이어도 부르지 않는다', 'grande', 'plain', 0],
  ] as const)('알람 %s', (_label, sonnerieMode, alarmSound, hours) => {
    const rig = new PoseRig(movement);
    const at = Date.parse('2026-12-14T22:00:00Z');
    const input = { ...BASE, sonnerieMode, alarmSound, alarmEnabled: true, now: new Date(at - 60_000) };
    rig.settle(input, 20);
    const ring = { ...input, now: new Date(at + 1000) };
    rig.settle(ring, 1, 0.01);
    const deepest = watch(rig, ring, ALARM_STOP_SECONDS + 0.3, hours === 0 ? { [sonnerieMode === 'petite' ? HOOK_IDS.petite : HOOK_IDS.hour]: HOOK_FREE.hour * 0.5 } : {});
    expect(deepest).toEqual({ hour: expect.closeTo(hours, 6), quarter: 0, minute: 0 });
  }, 60_000);

  it('정시 소네리와 겹친 알람은 멜로디가 끝나기 전에 랙을 먼저 떨어뜨리고, 시는 한 번만 친다', () => {
    const rig = new PoseRig(movement);
    const at = Date.parse('2026-12-14T22:00:00Z');
    const input = { ...BASE, nightSilence: false, alarmSound: 'carillon' as const, alarmEnabled: true, now: new Date(at - 60_000) };
    rig.kinematics.mountStrikingDrum(4);
    rig.settle(input, 20);
    const ring = { ...input, now: new Date(at + 300) };
    rig.settle(ring, 1, 0.01);
    const engine = new StrikingEngine();
    engine.config = { mode: 'grande', nightSilence: false };
    expect(rig.kinematics.triggerSonnerie(engine.update(new Date(at - 1000), new Date(at), 'Asia/Seoul'))).toBe(true);
    expect(rig.kinematics.takeStrikes(1000, 1000).filter((s) => s.gong === 0)).toHaveLength(7);
    // 드럼의 캠이 훅을 열기 전에 알람이 랙을 떨어뜨렸다.
    expect(watch(rig, ring, ALARM_CALL.opens + 0.1).hour).toBeCloseTo(7, 6);
    watch(rig, ring, 3);
    expect(rig.kinematics.takeStrikes(1000, 1000)).toEqual([]);
  }, 60_000);
});
