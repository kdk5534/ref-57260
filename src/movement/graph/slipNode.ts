// 구동 축을 따라 돌되 사용자가 돌린 만큼 미끄러지는 마찰 결합 노드.
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode } from './types';

export interface SlipOptions {
  id: string;
  /** 마찰로 이 노드를 끌고 가는 노드 id. */
  driverId: string;
  /** 지금까지 손으로 미끄러뜨린 각(rad)이 들어 있는 ctx.state 키. 없으면 0이다. */
  key: string;
  object?: THREE.Object3D;
}

export class SlipNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  private readonly driverId: string;
  private readonly key: string;

  constructor(o: SlipOptions) {
    this.id = o.id;
    this.driverId = o.driverId;
    this.inputs = [o.driverId];
    this.key = o.key;
    this.object = o.object;
  }

  evaluate(ctx: EvalContext): number {
    return requireInput(ctx, this.driverId, this.id) + ((ctx.state[this.key] as number | undefined) ?? 0);
  }
}
