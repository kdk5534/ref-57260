// 기어 트레인 그래프 검증 — 배럴에서 케이지로 흐르는 힘의 방향과, 이관 전 수식과의 각도 일치

import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { buildTrainGraph, CENTER_ARBOR_ID, SourceNode } from '../src/movement/graph';

const TWO_PI = Math.PI * 2;
const HOUR = 3600000;

function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % TWO_PI;
  return Math.min(d, TWO_PI - d);
}

function meshed(driverAngle: number, z1: number, z2: number, theta: number): number {
  return theta - (z1 / z2) * (driverAngle - theta) + (Math.PI * (z2 - 1)) / z2;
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

/** 센터 휠에서 양쪽으로 풀어 나가던 이관 전 수식. 힘의 방향은 거꾸로였지만 각도는 맞았다. */
function oldUpdateTrain(ms: number): Map<string, number> {
  const gear = (id: string) => train.find((g) => g.id === id)!;
  const theta = (from: string, to: string): number => {
    const a = gear(from).mesh.position;
    const b = gear(to).mesh.position;
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  const out = new Map<string, number>([['centerWheel', -TWO_PI * (ms / HOUR)]]);
  const coax = (from: string, to: string): void => { out.set(to, out.get(from)!); };
  const mesh = (from: string, to: string): void => {
    out.set(to, meshed(out.get(from)!, gear(from).teeth, gear(to).teeth, theta(from, to)));
  };
  coax('centerWheel', 'centerPinion');
  mesh('centerPinion', 'barrelWheelA');
  mesh('centerPinion', 'barrelWheelB');
  mesh('centerWheel', 'thirdPinion');
  coax('thirdPinion', 'thirdWheel');
  mesh('thirdWheel', 'fourthPinion');
  coax('fourthPinion', 'fourthWheel');
  mesh('fourthWheel', 'tourbillonPinion');
  return out;
}

describe('buildTrainGraph 구성', () => {
  const graph = buildTrainGraph(train);

  it('트레인 9개 기어와 센터 아버가 노드가 된다', () => {
    expect(train.length).toBe(9);
    expect(graph.size).toBe(10);
  });

  it('시간을 받는 구동원은 배럴 대기어이고, 힘이 배럴 → 센터 → 3번 → 4번 → 케이지로 흐른다', () => {
    expect(graph.sorted().filter((n) => n instanceof SourceNode).map((n) => n.id)).toEqual(['barrelWheelA']);
    const chain: string[] = [];
    for (let id: string | undefined = 'tourbillonPinion'; id; id = graph.node(id)!.inputs[0]) chain.unshift(id);
    expect(chain).toEqual([
      'barrelWheelA', 'centerPinion', 'centerWheel', 'thirdPinion', 'thirdWheel', 'fourthPinion', 'fourthWheel', 'tourbillonPinion',
    ]);
    expect(graph.node('barrelWheelB')!.inputs).toEqual(['centerPinion']);
    expect(graph.node(CENTER_ARBOR_ID)!.inputs).toEqual(['centerWheel']);
  });
});

describe('회귀 게이트: 임의 시각 1000개', () => {
  it('배럴에서 구동해도 9개 기어 각도가 이관 전 수식과 1e-8 이내로 같다', () => {
    const graph = buildTrainGraph(train);
    const rand = mulberry32(0x57260);
    let maxError = 0;
    for (let i = 0; i < 1000; i++) {
      // 1년을 쉬지 않고 돈 범위.
      const ms = rand() * 8766 * HOUR;
      const expected = oldUpdateTrain(ms);
      const actual = graph.evaluate(ms);
      expect(expected.size).toBe(9);
      for (const [id, e] of expected) maxError = Math.max(maxError, angleGap(actual.get(id)!, e));
    }
    expect(maxError).toBeLessThan(1e-8);
  });

  it('평가 결과가 각 기어 메시의 rotation.z에 기록된다', () => {
    const graph = buildTrainGraph(train);
    const out = graph.evaluate(47.3 * HOUR);
    for (const g of train) expect(g.mesh.rotation.z).toBe(out.get(g.id));
  });
});
