// 시각을 회전각으로 바꾸는 구동원 노드. 반복 주기 모듈로로 각도 폭주를 막는다.
import type * as THREE from 'three';
import type { EvalContext, MechanismNode, OutputChannel } from './types';
import { rational, rationalValue, type Rational } from './rational';

const TWO_PI = Math.PI * 2;
const MS_PER_HOUR = 3600000;

export interface SourceOptions {
  id: string;
  /** 시간당 회전수. 부호가 회전 방향이다(음수 = +Z에서 볼 때 시계 방향). */
  turnsPerHour: Rational | number;
  /**
   * true면 주기 모듈로 없이 에폭 상대 시간을 그대로 쓴다.
   * 캘린더 계열처럼 반복 주기가 수십 년이라 모듈로가 의미 없는 소스용.
   */
  unbounded?: boolean;
  /** 에폭 0시각에서의 위상(rad). */
  phase?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

export class SourceNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[] = [];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  /** 시간당 회전수(기약분수). 주기 자동 산출의 출발점이다. */
  readonly turnsPerHour: Rational;
  readonly unbounded: boolean;
  private readonly rate: number;
  private readonly phase: number;
  private period: number | null = null;

  constructor(o: SourceOptions) {
    this.id = o.id;
    this.turnsPerHour = typeof o.turnsPerHour === 'number' ? rational(o.turnsPerHour) : o.turnsPerHour;
    this.rate = rationalValue(this.turnsPerHour);
    this.unbounded = o.unbounded ?? false;
    this.phase = o.phase ?? 0;
    this.object = o.object;
    this.channel = o.channel;
  }

  /** 반복 주기(시간). 보통 MechanismGraph.autoPeriodHours 결과를 넣는다. */
  get periodHours(): number | null {
    return this.period;
  }

  setPeriodHours(hours: number): void {
    if (!(hours > 0) || !Number.isFinite(hours)) {
      throw new Error(`SourceNode '${this.id}': 주기는 유한한 양수여야 한다 (${hours})`);
    }
    this.period = hours;
  }

  evaluate(ctx: EvalContext): number {
    const raw = ctx.epochMs / MS_PER_HOUR;
    const hours = this.unbounded || this.period === null ? raw : raw % this.period;
    return TWO_PI * this.rate * hours + this.phase;
  }
}
