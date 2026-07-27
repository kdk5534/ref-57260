// 기어 트레인 그래프 이관 회귀 게이트 — 구(舊) updateTrain 수식과 각도가 일치하는지 검증

import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import type { TrainGear } from '../src/movement/assembly';
import { buildTrainGraph } from '../src/movement/graph';

/** 이관 전 kinematics.ts의 상수와 수식을 그대로 옮긴 오라클. */
const OLD_TRAIN_PERIOD_HOURS = 13;

function oldMeshedAngle(driverAngle: number, z1: number, z2: number, theta: number): number {
  return theta - (z1 / z2) * (driverAngle - theta) + (Math.PI * (z2 - 1)) / z2;
}

function oldUpdateTrain(train: readonly TrainGear[], epochMs: number): Map<string, number> {
  const hours = (epochMs / 3600000) % OLD_TRAIN_PERIOD_HOURS;
  const angles = new Map<string, number>();
  for (const g of train) {
    let angle: number;
    if (g.driverId === null) {
      angle = -2 * Math.PI * hours;
    } else {
      const driver = angles.get(g.driverId);
      const driverGear = train.find((x) => x.id === g.driverId);
      if (driver === undefined || driverGear === undefined) continue;
      angle = g.coaxial ? driver : oldMeshedAngle(driver, driverGear.teeth, g.teeth, g.theta);
    }
    angles.set(g.id, angle);
  }
  return angles;
}

/** 시드 고정 PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const movement = createMovement(createMaterials());
const train = movement.train;

describe('buildTrainGraph 구성', () => {
  it('트레인 9개 기어가 모두 노드가 된다', () => {
    const built = buildTrainGraph(train);
    expect(train.length).toBe(9);
    expect(built.graph.size).toBe(9);
    expect(built.sourceIds).toEqual(['centerWheel']);
  });

  it('소스 반복 주기가 잇수비에서 13시간으로 자동 산출된다', () => {
    const built = buildTrainGraph(train);
    expect(built.periodHours).toBe(13);
    expect(built.graph.autoPeriodHours('centerWheel')).toBe(13);
  });

  it('위상 정렬 순서에서 구동 기어가 항상 앞선다', () => {
    const built = buildTrainGraph(train);
    const seen = new Set<string>();
    for (const node of built.graph.sorted()) {
      for (const dep of node.inputs) expect(seen.has(dep)).toBe(true);
      seen.add(node.id);
    }
  });
});

describe('회귀 게이트: 임의 시각 1000개', () => {
  it('구 방식과 신 그래프의 9개 기어 각도가 1e-9 이내로 같다', () => {
    const built = buildTrainGraph(train);
    const rand = mulberry32(0x57260);
    // 1970-01-01 ~ 2100-01-01.
    const span = Date.UTC(2100, 0, 1);
    let maxError = 0;
    for (let i = 0; i < 1000; i++) {
      const epochMs = rand() * span;
      const expected = oldUpdateTrain(train, epochMs);
      const actual = built.graph.evaluate(epochMs);
      expect(actual.size).toBe(9);
      for (const g of train) {
        const e = expected.get(g.id);
        const a = actual.get(g.id);
        expect(e).toBeTypeOf('number');
        expect(a).toBeTypeOf('number');
        const err = Math.abs((a as number) - (e as number));
        if (err > maxError) maxError = err;
      }
    }
    expect(maxError).toBeLessThan(1e-9);
  });

  it('평가 결과가 각 기어 메시의 rotation.z에 기록된다', () => {
    const built = buildTrainGraph(train);
    const epochMs = Date.UTC(2026, 6, 28, 13, 47, 11, 123);
    const out = built.graph.evaluate(epochMs);
    for (const g of train) {
      expect(g.mesh.rotation.z).toBe(out.get(g.id));
    }
  });

  it('13시간 뒤에는 모든 기어가 정확히 같은 각도로 돌아온다', () => {
    const built = buildTrainGraph(train);
    const base = Date.UTC(2026, 6, 28, 5, 0, 0, 0);
    const a = new Map(built.graph.evaluate(base));
    const b = built.graph.evaluate(base + 13 * 3600000);
    for (const g of train) {
      expect(Math.abs((b.get(g.id) as number) - (a.get(g.id) as number))).toBeLessThan(1e-9);
    }
  });
});
