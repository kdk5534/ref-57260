// 입력 두 개를 가중 합으로 섞는 차동 노드. 기본값은 유성 차동 (in1 - in2)/2다.
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode, type OutputChannel } from './types';

export interface DifferentialOptions {
  id: string;
  inputA: string;
  inputB: string;
  /** inputA 가중치. 기본 0.5. */
  weightA?: number;
  /** inputB 가중치. 기본 -0.5. */
  weightB?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

export class DifferentialNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly inputA: string;
  readonly inputB: string;
  readonly weightA: number;
  readonly weightB: number;

  constructor(o: DifferentialOptions) {
    this.id = o.id;
    this.inputA = o.inputA;
    this.inputB = o.inputB;
    this.inputs = [o.inputA, o.inputB];
    this.weightA = o.weightA ?? 0.5;
    this.weightB = o.weightB ?? -0.5;
    this.object = o.object;
    this.channel = o.channel;
  }

  evaluate(ctx: EvalContext): number {
    const a = requireInput(ctx, this.inputA, this.id);
    const b = requireInput(ctx, this.inputB, this.id);
    return this.weightA * a + this.weightB * b;
  }
}
