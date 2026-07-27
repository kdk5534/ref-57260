// state의 불리언/열거 값을 미리 정해둔 레버 각도로 즉시 매핑하는 노드.
import type * as THREE from 'three';
import type { EvalContext, MechanismNode, OutputChannel } from './types';

export interface StateLeverOptions {
  id: string;
  /** EvalContext.state에서 읽을 키. */
  key: string;
  /**
   * 상태값 → 각도(rad) 표. 키는 String(값)이다.
   * 불리언이면 'true'/'false', 숫자면 '0','1', 열거면 그 문자열을 쓴다.
   */
  angles: Readonly<Record<string, number>>;
  /** 표에 없거나 state에 키가 없을 때의 각도. */
  fallback?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

export class StateLeverNode implements MechanismNode {
  readonly id: string;
  /** state만 읽으므로 선행 노드가 없다. */
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly key: string;
  readonly angles: Readonly<Record<string, number>>;
  readonly fallback: number;

  constructor(o: StateLeverOptions) {
    this.id = o.id;
    this.key = o.key;
    this.angles = o.angles;
    this.fallback = o.fallback ?? 0;
    this.object = o.object;
    this.channel = o.channel;
  }

  evaluate(ctx: EvalContext): number {
    const raw = ctx.state[this.key];
    if (raw === undefined || raw === null) return this.fallback;
    const angle = this.angles[String(raw)];
    return angle === undefined ? this.fallback : angle;
  }
}
