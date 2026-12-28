// 연속 회전 입력을 N개의 순간 점프로 바꾸는 노드. 날짜 점프·제네바·역행 플라이백 공용.
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode, type OutputChannel } from './types';

const TWO_PI = Math.PI * 2;

/** 기본 이징. 0→1을 부드럽게 잇는 smoothstep. */
export function smoothStep(t: number): number {
  return t * t * (3 - 2 * t);
}

export interface JumperOptions {
  id: string;
  /** 연속 각도를 주는 노드 id. */
  driverId: string;
  /** 입력 1회전당 점프 횟수. */
  steps: number;
  /** 점프 1회당 출력 각도(rad). 기본값은 2π/steps(출력도 1회전에 한 바퀴). */
  stepAngle?: number;
  /**
   * 한 스텝 구간에서 점프에 쓰는 비율(0~1). 0.05면 스텝의 마지막 5% 구간에서 점프한다.
   * 0이면 스텝 경계에서 불연속으로 즉시 점프한다.
   */
  jumpWindow?: number;
  /** 점프가 일어나는 입력 위상(rad). 이 각도가 스텝 0의 시작이다. */
  offset?: number;
  /** 출력 회전 방향(+1/-1). */
  direction?: 1 | -1;
  /** 점프 구간 보간(0→1). 기본 smoothstep. */
  easing?: (t: number) => number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

export class JumperNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly driverId: string;
  readonly steps: number;
  readonly stepAngle: number;
  private readonly jumpWindow: number;
  private readonly offset: number;
  private readonly direction: number;
  private readonly easing: (t: number) => number;

  constructor(o: JumperOptions) {
    if (!Number.isInteger(o.steps) || o.steps <= 0) {
      throw new Error(`JumperNode '${o.id}': 스텝 수는 양의 정수여야 한다 (${o.steps})`);
    }
    const w = o.jumpWindow ?? 0.05;
    if (w < 0 || w > 1) {
      throw new Error(`JumperNode '${o.id}': jumpWindow는 0~1이어야 한다 (${w})`);
    }
    this.id = o.id;
    this.driverId = o.driverId;
    this.inputs = [o.driverId];
    this.steps = o.steps;
    this.stepAngle = o.stepAngle ?? TWO_PI / o.steps;
    this.jumpWindow = w;
    this.offset = o.offset ?? 0;
    this.direction = o.direction ?? 1;
    this.easing = o.easing ?? smoothStep;
    this.object = o.object;
    this.channel = o.channel;
  }

  /** 입력 각도에서 현재 스텝 번호(0 ~ steps-1). 점프 중이면 아직 출발 스텝이다. */
  stepIndex(input: number): number {
    return Math.min(Math.floor(this.phase(input)), this.steps - 1);
  }

  /** 입력 각도를 [0, steps) 실수 위상으로 환산한다. */
  private phase(input: number): number {
    const wrapped = (((input - this.offset) % TWO_PI) + TWO_PI) % TWO_PI;
    return (wrapped / TWO_PI) * this.steps;
  }

  evaluate(ctx: EvalContext): number {
    const p = this.phase(requireInput(ctx, this.driverId, this.id));
    const idx = Math.min(Math.floor(p), this.steps - 1);
    const frac = p - idx;
    let progress = idx;
    const start = 1 - this.jumpWindow;
    if (this.jumpWindow > 0 && frac > start) {
      progress = idx + this.easing((frac - start) / this.jumpWindow);
    }
    // 입력이 한 바퀴를 넘어도 출력은 이어서 돈다. 스타에 물린 기어가 바퀴 수를 이어받는다.
    const turns = Math.floor((requireInput(ctx, this.driverId, this.id) - this.offset) / TWO_PI);
    return this.direction * (progress + turns * this.steps) * this.stepAngle;
  }
}
