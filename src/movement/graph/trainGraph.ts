// assembly.ts의 TrainGear 배열을 MechanismGraph 노드(Source + Gear)로 옮기는 어댑터.
import type { TrainGear } from '../assembly';
import { MechanismGraph } from './graph';
import { SourceNode } from './sourceNode';
import { GearNode } from './gearNode';
import { lcmInt, rational } from './rational';

/** 기준 기어(driverId=null)의 시간당 회전수. 1시간에 +Z 기준 시계 방향 1회전. */
const BASE_TURNS_PER_HOUR = rational(-1, 1);

export interface TrainGraph {
  graph: MechanismGraph;
  /** 소스에 설정된 반복 주기(시간). 현 트레인 구성에서는 13이다. */
  periodHours: number;
  /** 시각을 직접 받는 기준 기어 id들. */
  sourceIds: string[];
}

/**
 * 트레인 정의로 그래프를 짓고, 각 소스의 반복 주기를 잇수비에서 자동 산출해 설정한다.
 * 배열 순서와 무관하게 위상 정렬로 평가되므로 정의 순서에 의존하지 않는다.
 */
export function buildTrainGraph(train: readonly TrainGear[]): TrainGraph {
  const teethById = new Map<string, number>();
  for (const g of train) teethById.set(g.id, g.teeth);

  const graph = new MechanismGraph();
  const sourceIds: string[] = [];
  for (const g of train) {
    if (g.driverId === null) {
      graph.add(new SourceNode({ id: g.id, turnsPerHour: BASE_TURNS_PER_HOUR, object: g.mesh }));
      sourceIds.push(g.id);
      continue;
    }
    const driverTeeth = teethById.get(g.driverId);
    if (driverTeeth === undefined) {
      throw new Error(`buildTrainGraph: '${g.id}'의 구동 기어 '${g.driverId}'가 트레인에 없다`);
    }
    graph.add(new GearNode({
      id: g.id,
      driverId: g.driverId,
      driverTeeth,
      teeth: g.teeth,
      coaxial: g.coaxial,
      theta: g.theta,
      object: g.mesh,
    }));
  }

  let periodHours = 0;
  for (const id of sourceIds) {
    const p = graph.autoPeriodHours(id);
    (graph.node(id) as SourceNode).setPeriodHours(p);
    periodHours = periodHours === 0 ? p : lcmInt(periodHours, p);
  }
  return { graph, periodHours, sourceIds };
}
