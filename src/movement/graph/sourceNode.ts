// 시간에 비례해 도는 구동원 노드. 무브먼트에서는 태엽 배럴 하나만 이 노드다.
import type * as THREE from 'three';
import type { EvalContext, MechanismNode, OutputChannel } from './types';
import { rational, rationalValue, type Rational } from './rational';

const TWO_PI = Math.PI * 2;
const MS_PER_HOUR = 3600000;

export interface SourceOptions {
  id: string;
  /** 시간당 회전수. 부호가 회전 방향이다(음수 = +Z에서 볼 때 시계 방향). */
  turnsPerHour: Rational | number;
  /** 구동 시간 0에서의 위상(rad). */
  phase?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

export class SourceNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly turnsPerHour: Rational;
  private readonly rate: number;
  private readonly phase: number;

  constructor(o: SourceOptions) {
    this.id = o.id;
    this.turnsPerHour = typeof o.turnsPerHour === 'number' ? rational(o.turnsPerHour) : o.turnsPerHour;
    this.rate = rationalValue(this.turnsPerHour);
    this.phase = o.phase ?? 0;
    this.object = o.object;
    this.channel = o.channel;
  }

  evaluate(ctx: EvalContext): number {
    return TWO_PI * this.rate * (ctx.driveMs / MS_PER_HOUR) + this.phase;
  }
}
