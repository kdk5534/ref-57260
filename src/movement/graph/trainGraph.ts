// assembly.ts의 TrainGear 배열을 MechanismGraph 노드(배럴 구동원 + 기어 + 센터 아버)로 옮기는 어댑터.
import type { TrainGear } from '../assembly';
import { MechanismGraph } from './graph';
import { SourceNode } from './sourceNode';
import { GearNode, drivingAngle } from './gearNode';
import { SlipNode } from './slipNode';
import { rational } from './rational';

/**
 * 센터 아버 노드 id. 센터 휠과 센터 피니언은 이 아버에 마찰로 물려 있고, 캐논 피니언·리피터 구동 휠·천문 센터
 * 피니언은 압입돼 있다. 그래서 시각을 맞출 때 트레인을 되돌리지 않고 시각을 따르는 기구 전체가 함께 움직인다.
 */
export const CENTER_ARBOR_ID = 'centerArbor';
/** 시각을 맞추느라 센터 아버를 센터 휠에서 미끄러뜨린 각(rad)이 들어가는 state 키. */
export const TIME_SETTING_KEY = 'timeSetting';

/**
 * 트레인 정의로 그래프를 짓는다.
 * 구동 기어가 없는 기어(배럴 대기어)가 유일한 구동원이고, 속도와 위상은 그 기어에 물린 센터 피니언이 1시간에
 * 시계 방향으로 한 바퀴 돌고 구동 시간 0에서 각도 0이 되도록 잇수비에서 정한다.
 */
export function buildTrainGraph(train: readonly TrainGear[]): MechanismGraph {
  const teethById = new Map<string, number>();
  for (const g of train) teethById.set(g.id, g.teeth);

  const graph = new MechanismGraph();
  for (const g of train) {
    if (g.driverId === null) {
      const mate = train.find((x) => x.driverId === g.id)!;
      graph.add(new SourceNode({
        id: g.id,
        turnsPerHour: rational(mate.teeth, g.teeth),
        phase: drivingAngle(0, g.teeth, mate.teeth, mate.theta),
        object: g.mesh,
      }));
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
  graph.add(new SlipNode({ id: CENTER_ARBOR_ID, driverId: 'centerWheel', key: TIME_SETTING_KEY }));
  return graph;
}
