// 파워리저브 유성 차동 3세트(그룹 I)의 배선·표시값 일치·크라운 캠·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { Chronograph } from '../src/core/chronograph';
import { TimeEngine } from '../src/core/timeEngine';
import { DifferentialNode, MechanismGraph, type EvalContext, type MechanismNode } from '../src/movement/graph';
import { HAND_MODULE } from '../src/geometry/handWheel';
import { ALARM_BARREL_TURNS, STRIKING_BARREL_TURNS } from '../src/core/timeEngine';
import {
  buildPowerReserve, registerPowerReserve, readCarriers, readPowerReserve,
  MOVEMENT_IDLER, PR_IDS, PR_PLANET_ORBIT, PR_TEETH, RESERVE_SETS, type BarrelAngles,
} from '../src/movement/modules/powerReserve';

const mats = createMaterials();

/** 테스트 전용 상수/조회 노드. */
class FnNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  private readonly fn: (ctx: EvalContext) => number;
  constructor(id: string, fn: (ctx: EvalContext) => number) {
    this.id = id;
    this.fn = fn;
  }
  evaluate(ctx: EvalContext): number {
    return this.fn(ctx);
  }
}

describe('DifferentialNode 배선(순수 함수)', () => {
  it('출력 == weightA*inA + weightB*inB (기본 0.5/-0.5)', () => {
    const graph = new MechanismGraph();
    graph.add(new FnNode('a', () => 3));
    graph.add(new FnNode('b', () => 1));
    graph.add(new DifferentialNode({ id: 'ring', inputA: 'a', inputB: 'b' }));
    const out = graph.evaluate(0);
    expect(out.get('ring')).toBeCloseTo(0.5 * 3 - 0.5 * 1, 12);
  });

  it('임의 실수 100쌍에서 (감김−풀림)/2가 정확히 나온다', () => {
    for (let i = 0; i < 100; i += 1) {
      const wind = Math.sin(i * 1.7) * 50;
      const unwind = Math.cos(i * 0.9) * 30;
      const graph = new MechanismGraph();
      graph.add(new FnNode('wind', () => wind));
      graph.add(new FnNode('unwind', () => unwind));
      graph.add(new DifferentialNode({ id: 'ring', inputA: 'wind', inputB: 'unwind' }));
      const out = graph.evaluate(0);
      expect(out.get('ring')).toBeCloseTo((wind - unwind) / 2, 12);
    }
  });
});

/** 차동 셋만 얹은 작업대. 배럴 2의 대기어 각은 movementOut으로 준다. */
function bench(): (barrels: Partial<BarrelAngles> & { movementOut?: number; crownPosition?: string }) => ReadonlyMap<string, number> {
  const graph = new MechanismGraph();
  graph.add(new FnNode('barrelWheelB', (ctx) => ctx.state.movementOut as number));
  registerPowerReserve(graph, buildPowerReserve(mats, new THREE.Group()));
  return ({ movementOut = 0, crownPosition = 'winding', ...b }) => new Map(graph.evaluate(0, {
    movementOut, crownPosition, barrels: { movementWound: 0, strikingWound: 0, strikingOut: 0, alarmWound: 0, alarmOut: 0, ...b },
  }));
}

describe('캐리어 — 감은 각에서 푼 각을 뺀 만큼만 돈다', () => {
  const at = bench();
  const full = readCarriers(at({}));

  it('감는 쪽과 푸는 쪽이 같은 각을 돌면 캐리어가 서 있다', () => {
    for (const turn of [0.3, 7, 41.25]) {
      const now = readCarriers(at({ movementWound: turn, movementOut: turn, strikingWound: turn, strikingOut: turn, alarmWound: turn, alarmOut: turn }));
      for (const key of ['movement', 'striking', 'alarm'] as const) expect(now[key], key).toBeCloseTo(full[key], 9);
    }
  });

  it('감기와 풀림이 뒤섞여도 남은 바퀴 수가 그대로 비율로 읽힌다', () => {
    let [strikingWound, strikingOut, alarmWound, alarmOut] = [0, 0, 0, 0];
    for (const [ds, da] of [[-0.1, -0.4], [-0.3, -0.2], [0.01, 0.6], [-0.61, -1], [1, 0.5]]) {
      if (ds < 0) strikingOut -= ds; else strikingWound += ds;
      if (da < 0) alarmOut -= da; else alarmWound += da;
      const s = STRIKING_BARREL_TURNS * 2 * Math.PI;
      const a = ALARM_BARREL_TURNS * 2 * Math.PI;
      const level = readPowerReserve(at({
        strikingWound: strikingWound * s, strikingOut: strikingOut * s, alarmWound: alarmWound * a, alarmOut: alarmOut * a,
      }), full);
      expect(level.striking).toBeCloseTo(1 + strikingWound - strikingOut, 9);
      expect(level.alarm).toBeCloseTo(1 + alarmWound - alarmOut, 9);
    }
  });
});

/**
 * 무브먼트 비율의 허용 오차. 배럴이 실제로 돈 각에서 읽으므로 탈진기의 한 걸음(0.2초)과, 시작 시각의 초침 자리까지 트레인이 미리
 * 돈 1분 이내의 풀림이 섞인다. 60시간 중 1분이 약 2.8e-4다.
 */
const MOVEMENT_TOLERANCE = 3e-4;

describe('실제 조립 — PR 표시가 timeEngine 리저브 비율과 같다(감기·방전 시나리오)', () => {
  function scenario(): { engine: TimeEngine; kin: MovementKinematics; chrono: Chronograph } {
    const movement = createMovement(mats);
    const kin = new MovementKinematics(movement);
    const engine = new TimeEngine(new Date('2026-07-29T00:00:00Z'));
    const chrono = new Chronograph();
    return { engine, kin, chrono };
  }

  function tickOnce(engine: TimeEngine, kin: MovementKinematics, chrono: Chronograph, dt: number): void {
    engine.tick(dt);
    kin.update({
      trainMs: engine.trainMs,
      setMs: engine.setMs,
      running: engine.isRunning,
      movementWind: engine.movementReserve,
      strikingWind: engine.strikingReserve,
      alarmWind: engine.alarmReserve,
      wound: engine.wound,
      chronograph: chrono,
      elapsedSeconds: 0,
      dtSeconds: dt,
      displayTimeZone: 'Asia/Seoul', secondTimeZone: 'America/New_York',
      crownPosition: engine.crownPosition,
      sonnerieMode: 'grande', nightSilence: true,
      alarmHour: 7,
      alarmMinute: 0,
      alarmEnabled: true, alarmSound: 'plain',
    });
  }

  it('방전 시나리오: 시간이 지나며 세 리저브가 줄어드는 동안 PR 표시가 그대로 따라간다', () => {
    const { engine, kin, chrono } = scenario();
    engine.speed = 3600 * 5;
    for (let i = 0; i < 30; i += 1) {
      tickOnce(engine, kin, chrono, 1);
      const pr = kin.powerReserveReadout;
      expect(Math.abs(pr.movement - engine.movementReserve)).toBeLessThan(MOVEMENT_TOLERANCE);
      expect(pr.striking).toBeCloseTo(engine.strikingReserve, 9);
      expect(pr.alarm).toBeCloseTo(engine.alarmReserve, 9);
    }
    // 충분히 돌았으면 실제로 리저브가 줄어들어 있어야 시나리오 자체가 유의미하다.
    expect(engine.movementReserve).toBeLessThan(1);
  });

  it('감기 시나리오: 태엽을 감으면서(리저브 상승) PR 표시가 그대로 따라간다', () => {
    const { engine, kin, chrono } = scenario();
    engine.speed = 3600 * 10;
    for (let i = 0; i < 10; i += 1) tickOnce(engine, kin, chrono, 1);
    expect(engine.movementReserve).toBeLessThan(1);

    for (let i = 0; i < 15; i += 1) {
      engine.windMovement(2);
      engine.windStriking(1);
      engine.windAlarm(0.5);
      tickOnce(engine, kin, chrono, 0.1);
      const pr = kin.powerReserveReadout;
      expect(Math.abs(pr.movement - engine.movementReserve)).toBeLessThan(MOVEMENT_TOLERANCE);
      expect(pr.striking).toBeCloseTo(engine.strikingReserve, 9);
      expect(pr.alarm).toBeCloseTo(engine.alarmReserve, 9);
    }
    expect(engine.movementReserve).toBeGreaterThan(0);
  });

  it('완전 방전(리저브 0) 후에도 PR 표시가 0을 가리킨다', () => {
    const { engine, kin, chrono } = scenario();
    engine.speed = 3600 * 100;
    for (let i = 0; i < 5; i += 1) tickOnce(engine, kin, chrono, 1);
    expect(engine.movementReserve).toBe(0);
    const pr = kin.powerReserveReadout;
    expect(Math.abs(pr.movement)).toBeLessThan(MOVEMENT_TOLERANCE);
  });
});

describe('크라운 위치 인디케이터 캠', () => {
  it('winding/setting 두 상태에서 정확히 표에 정의한 각도로 선다', () => {
    const at = bench();
    expect(at({ crownPosition: 'winding' }).get(PR_IDS.crownCam)).toBe(0);
    expect(at({ crownPosition: 'setting' }).get(PR_IDS.crownCam)).toBeCloseTo(Math.PI * 0.42, 12);
  });
});

describe('배치·조립', () => {
  /** 두 축이 피치 반지름 합만큼 떨어져 있는지(mm 차이). */
  const gap = (a: { x: number; y: number }, b: { x: number; y: number }, za: number, zb: number): number => (
    Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - ((za + zb) * HAND_MODULE) / 2)
  );

  it('배럴 축의 피니언과 태양 휠·링·이륜이 피치 반지름 합만큼 떨어져 같은 층에서 물린다', () => {
    for (const [key, { center, teeth, slots, winding, output }] of Object.entries(RESERVE_SETS)) {
      expect(gap(winding, center, winding.teeth, teeth.sun), `${key} 태양`).toBeLessThan(0.003);
      expect(winding.slot, `${key} 태양 층`).toBe(slots.sun);
      if (key === 'movement') continue;
      expect(gap(output, center, output.teeth, teeth.ring), `${key} 링`).toBeLessThan(0.003);
      expect([slots.cup, slots.mesh], `${key} 링 층`).toContain(output.slot);
    }
    const { center, teeth, slots, output } = RESERVE_SETS.movement;
    const I = MOVEMENT_IDLER;
    expect(gap(output, I, output.teeth, I.teethIn)).toBeLessThan(0.003);
    expect(gap(I, center, I.teethOut, teeth.ring)).toBeLessThan(0.003);
    expect([output.slot, I.slotOut]).toEqual([I.slotIn, slots.mesh]);
  });

  it('유성이 태양과 링 사이에 맞고, 네 개를 고르게 끼울 수 있는 잇수다', () => {
    expect(PR_TEETH.ring).toBe(PR_TEETH.sun + 2 * PR_TEETH.planet);
    expect(PR_PLANET_ORBIT).toBeCloseTo(((PR_TEETH.sun + PR_TEETH.planet) * HAND_MODULE) / 2, 12);
    expect((PR_TEETH.sun + PR_TEETH.ring) % 4).toBe(0);
  });

  it('createMovement에 조립돼 PartEntry 19개(태양·링·캐리어·피니언 둘 ×3 + 이륜 + 크라운 캠 + 인카블록 2)가 등록된다', () => {
    const movement = createMovement(mats);
    const ids = movement.parts.map((p) => p.id);
    for (const { id } of Object.values(RESERVE_SETS)) {
      for (const part of ['Sun', 'Ring', 'Carrier', 'WindingPinion', 'OutputPinion']) expect(ids).toContain(`${id}${part}`);
    }
    expect(ids).toContain('prMovementIdler');
    expect(ids).toContain('crownPositionCam');
    expect(ids).toContain('incablocTop');
    expect(ids).toContain('incablocBottom');
    expect(movement.powerReserve.parts).toHaveLength(19);
    const groupIds = new Set(movement.powerReserve.parts.map((p) => p.groupId));
    expect(groupIds.has('I')).toBe(true);
    expect(groupIds.has('A')).toBe(true);
    const incTop = movement.powerReserve.parts.find((p) => p.id === 'incablocTop')!;
    const incBottom = movement.powerReserve.parts.find((p) => p.id === 'incablocBottom')!;
    expect(incTop.groupId).toBe('A');
    expect(incBottom.groupId).toBe('A');
  });
});
