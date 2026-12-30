// 여러 부품에 얹힌 레버의 각을 맞닿는 자리에서 푸는 노드. 입력이 그대로면 앞서 푼 각을 다시 쓴다
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode } from './types';

export class SolvedLeverNode implements MechanismNode {
  private last: { inputs: number[]; value: number } | null = null;

  constructor(
    readonly id: string, readonly inputs: readonly string[], readonly object: THREE.Object3D,
    private readonly solve: (...inputs: number[]) => number,
  ) {}

  evaluate(ctx: EvalContext): number {
    const inputs = this.inputs.map((id) => requireInput(ctx, id, this.id));
    if (!this.last || inputs.some((v, i) => v !== this.last!.inputs[i])) this.last = { inputs, value: this.solve(...inputs) };
    return this.last.value;
  }
}
