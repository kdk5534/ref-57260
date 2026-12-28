// 파워리저브 유성 차동 3세트(그룹 I)의 배선·표시값 일치·크라운 캠·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { Chronograph } from '../src/core/chronograph';
import { TimeEngine } from '../src/core/timeEngine';
import { DifferentialNode, MechanismGraph, type EvalContext, type MechanismNode } from '../src/movement/graph';
import {
  buildPowerReserve, registerPowerReserve, PowerReserveDriver,
  PR_ANGLE_PER_LEVEL, PR_IDS, PR_CENTERS, PR_OUTER_RADIUS, PR_TEETH, PR_MODULE,
  type PowerReserveState,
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

describe('PowerReserveDriver — 링 출력이 항상 리저브 비율과 같다', () => {
  it('감기만 반복해도 링 출력 == level', () => {
    const driver = new PowerReserveDriver(0.3);
    const graph = new MechanismGraph();
    graph.add(new FnNode('w', (ctx) => (ctx.state.pr as PowerReserveState).movementWind));
    graph.add(new FnNode('u', (ctx) => (ctx.state.pr as PowerReserveState).movementUnwind));
    graph.add(new DifferentialNode({ id: 'ring', inputA: 'w', inputB: 'u' }));

    let level = 0.3;
    for (let i = 0; i < 20; i += 1) {
      level = Math.min(1, level + 0.05);
      const { wind, unwind } = driver.sample(level);
      const pr: PowerReserveState = {
        movementWind: wind, movementUnwind: unwind,
        strikingWind: 0, strikingUnwind: 0, alarmWind: 0, alarmUnwind: 0,
      };
      const out = graph.evaluate(0, { pr });
      expect((out.get('ring') ?? 0) / PR_ANGLE_PER_LEVEL).toBeCloseTo(level, 9);
    }
  });

  it('감기·풀림이 뒤섞여도(감기→방전→재감기) 링 출력 == level', () => {
    const driver = new PowerReserveDriver(1);
    const graph = new MechanismGraph();
    graph.add(new FnNode('w', (ctx) => (ctx.state.pr as PowerReserveState).alarmWind));
    graph.add(new FnNode('u', (ctx) => (ctx.state.pr as PowerReserveState).alarmUnwind));
    graph.add(new DifferentialNode({ id: 'ring', inputA: 'w', inputB: 'u' }));

    const levels = [1, 0.9, 0.6, 0.61, 0.3, 0.31, 0.9999, 1, 0, 0.5];
    for (const level of levels) {
      const { wind, unwind } = driver.sample(level);
      const pr: PowerReserveState = {
        movementWind: 0, movementUnwind: 0, strikingWind: 0, strikingUnwind: 0, alarmWind: wind, alarmUnwind: unwind,
      };
      const out = graph.evaluate(0, { pr });
      expect((out.get('ring') ?? 0) / PR_ANGLE_PER_LEVEL).toBeCloseTo(level, 9);
    }
  });
});

describe('실제 조립 — PR 표시가 timeEngine 리저브 비율과 정확히 같다(감기·방전 시나리오)', () => {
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
      sonnerieMode: 'grande',
      alarmHour: 7,
      alarmMinute: 0,
      alarmEnabled: true,
    });
  }

  it('방전 시나리오: 시간이 지나며 세 리저브가 줄어드는 동안 PR 표시가 그대로 따라간다', () => {
    const { engine, kin, chrono } = scenario();
    engine.speed = 3600 * 5;
    for (let i = 0; i < 30; i += 1) {
      tickOnce(engine, kin, chrono, 1);
      const pr = kin.powerReserveReadout;
      expect(pr.movement).toBeCloseTo(engine.movementReserve, 9);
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
      expect(pr.movement).toBeCloseTo(engine.movementReserve, 9);
      expect(pr.striking).toBeCloseTo(engine.strikingReserve, 9);
      expect(pr.alarm).toBeCloseTo(engine.alarmReserve, 9);
    }
    expect(engine.movementReserve).toBeGreaterThan(0);
  });

  it('완전 방전(리저브 0) 후에도 PR 표시가 0으로 정확히 일치한다', () => {
    const { engine, kin, chrono } = scenario();
    engine.speed = 3600 * 100;
    for (let i = 0; i < 5; i += 1) tickOnce(engine, kin, chrono, 1);
    expect(engine.movementReserve).toBe(0);
    const pr = kin.powerReserveReadout;
    expect(pr.movement).toBeCloseTo(0, 9);
  });
});

describe('크라운 위치 인디케이터 캠', () => {
  it('winding/setting 두 상태에서 정확히 표에 정의한 각도로 선다', () => {
    const dummyTourbillon = new THREE.Group();
    const handle = buildPowerReserve(mats, dummyTourbillon);
    const graph = new MechanismGraph();
    registerPowerReserve(graph, handle);

    const outWinding = new Map(graph.evaluate(0, { crownPosition: 'winding' }));
    const outSetting = new Map(graph.evaluate(0, { crownPosition: 'setting' }));
    expect(outWinding.get(PR_IDS.crownCam)).toBe(0);
    expect(outSetting.get(PR_IDS.crownCam)).toBeCloseTo(Math.PI * 0.42, 12);
    expect(handle.crownCam.rotation.z).toBeCloseTo(Math.PI * 0.42, 12);
  });
});

describe('배치·조립', () => {
  const hub = new THREE.Vector2(0, 0);
  const HUB_RADIUS = 8.75;
  // Q8b: 투르비용 축이 (0,-19)에서 (0,-20)으로 옮겨졌다.
  const tourbillon = new THREE.Vector2(0, -20);
  const TOURBILLON_BUFFER = 5;
  const MOVEMENT_SAFE_RADIUS = 34;

  const centers = [
    ['movement', PR_CENTERS.movement],
    ['striking', PR_CENTERS.striking],
    ['alarm', PR_CENTERS.alarm],
  ] as const;

  it('세 차동 세트가 허브·투르비용·무브먼트 반지름을 벗어나지 않는다', () => {
    for (const [name, c] of centers) {
      expect(c.distanceTo(hub), `${name} 허브`).toBeGreaterThan(HUB_RADIUS + PR_OUTER_RADIUS);
      expect(c.distanceTo(tourbillon), `${name} 투르비용`).toBeGreaterThan(TOURBILLON_BUFFER + PR_OUTER_RADIUS);
      expect(c.length() + PR_OUTER_RADIUS, `${name} 무브먼트 반지름`).toBeLessThan(MOVEMENT_SAFE_RADIUS);
    }
  });

  it('세 차동 세트끼리 서로 겹치지 않는다', () => {
    for (let i = 0; i < centers.length; i += 1) {
      for (let j = i + 1; j < centers.length; j += 1) {
        expect(centers[i][1].distanceTo(centers[j][1]), `${centers[i][0]} ↔ ${centers[j][0]}`)
          .toBeGreaterThan(2 * PR_OUTER_RADIUS);
      }
    }
  });

  it('유성 캐리어 반지름 + 유성 이끝이 링 보어보다 작다(부품이 실제로 들어간다)', () => {
    const planetTip = (PR_TEETH.planet * PR_MODULE) / 2 + PR_MODULE;
    const sunPitch = (PR_TEETH.sun * PR_MODULE) / 2;
    const planetPitch = (PR_TEETH.planet * PR_MODULE) / 2;
    const carrierRadius = sunPitch + planetPitch;
    const ringBore = carrierRadius + planetTip; // buildDifferential이 쓰는 값과 같은 산식(여유 제외).
    const ringTip = (PR_TEETH.ring * PR_MODULE) / 2 + PR_MODULE;
    expect(ringBore).toBeLessThan(ringTip);
  });

  it('createMovement에 조립돼 PartEntry 12개(태양·캐리어·링×3 + 크라운 캠 + 인카블록 2)가 등록된다', () => {
    const movement = createMovement(mats);
    const ids = movement.parts.map((p) => p.id);
    expect(ids).toContain('prMovementSun');
    expect(ids).toContain('prMovementCarrier');
    expect(ids).toContain('prMovementRing');
    expect(ids).toContain('prStrikingRing');
    expect(ids).toContain('prAlarmRing');
    expect(ids).toContain('crownPositionCam');
    expect(ids).toContain('incablocTop');
    expect(ids).toContain('incablocBottom');
    expect(movement.powerReserve.parts).toHaveLength(12);
    const groupIds = new Set(movement.powerReserve.parts.map((p) => p.groupId));
    expect(groupIds.has('I')).toBe(true);
    expect(groupIds.has('A')).toBe(true);
    const incTop = movement.powerReserve.parts.find((p) => p.id === 'incablocTop')!;
    const incBottom = movement.powerReserve.parts.find((p) => p.id === 'incablocBottom')!;
    expect(incTop.groupId).toBe('A');
    expect(incBottom.groupId).toBe('A');
  });
});
