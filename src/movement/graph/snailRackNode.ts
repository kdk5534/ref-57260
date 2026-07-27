// 계단형 스네일 캠에 랙이 떨어져 멈추는 위치(스텝 인덱스 → 랙 각변위)를 계산하는 노드.
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode, type OutputChannel } from './types';

const TWO_PI = Math.PI * 2;

export interface SnailRackOptions {
  id: string;
  /** 스네일 각도를 주는 노드 id. */
  driverId: string;
  /** 스텝 수(예: 시 스네일 12, 분 스네일 4). */
  steps: number;
  /** 스텝 0의 반지름(mm). 가장 큰 계단이다. */
  baseRadius: number;
  /** 스텝 하나당 반지름 감소량(mm). */
  dropPerStep: number;
  /** 랙 피벗에서 스네일 접촉점까지 거리(mm). 반지름 변화를 랙 회전각으로 환산한다. */
  armLength: number;
  /** 스텝 경계 위상(rad). 이 각도가 스텝 0의 시작이다. */
  offset?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

export class SnailRackNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly driverId: string;
  readonly steps: number;
  readonly baseRadius: number;
  readonly dropPerStep: number;
  readonly armLength: number;
  private readonly offset: number;

  constructor(o: SnailRackOptions) {
    if (!Number.isInteger(o.steps) || o.steps <= 0) {
      throw new Error(`SnailRackNode '${o.id}': 스텝 수는 양의 정수여야 한다 (${o.steps})`);
    }
    if (!(o.armLength > 0)) {
      throw new Error(`SnailRackNode '${o.id}': 팔 길이는 양수여야 한다 (${o.armLength})`);
    }
    this.id = o.id;
    this.driverId = o.driverId;
    this.inputs = [o.driverId];
    this.steps = o.steps;
    this.baseRadius = o.baseRadius;
    this.dropPerStep = o.dropPerStep;
    this.armLength = o.armLength;
    this.offset = o.offset ?? 0;
    this.object = o.object;
    this.channel = o.channel;
  }

  /** 스네일 각도에서 계단 번호(0 ~ steps-1). */
  stepIndex(camAngle: number): number {
    const wrapped = (((camAngle - this.offset) % TWO_PI) + TWO_PI) % TWO_PI;
    const i = Math.floor((wrapped / TWO_PI) * this.steps);
    return Math.min(i, this.steps - 1);
  }

  /** 스네일 각도에서 접촉 반지름(mm). */
  radiusAt(camAngle: number): number {
    return this.baseRadius - this.stepIndex(camAngle) * this.dropPerStep;
  }

  /**
   * 랙 각변위(rad). 계단이 깊을수록(반지름이 작을수록) 랙이 더 많이 떨어진다.
   * 스텝 0에서 0이고 스텝이 오를수록 커진다.
   */
  evaluate(ctx: EvalContext): number {
    const cam = requireInput(ctx, this.driverId, this.id);
    return (this.baseRadius - this.radiusAt(cam)) / this.armLength;
  }
}
