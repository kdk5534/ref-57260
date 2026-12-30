// 맞물린 기어/동축 기어의 회전각을 구동 기어 각도에서 유도하는 노드.
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode, type OutputChannel } from './types';
import { rational, type Rational } from './rational';

/**
 * 맞물린 기어의 각도.
 * 구동 기어(z1, 각도 phi1)와 중심선 방향각 theta에 대해
 * phi2 = theta - (z1/z2)(phi1 - theta) + pi(z2-1)/z2 이면
 * 구동 쪽 잇 중심이 중심선을 향할 때 피동 쪽 잇 골이 마주보게 된다.
 */
export function meshedAngle(driverAngle: number, z1: number, z2: number, theta: number): number {
  return theta - (z1 / z2) * (driverAngle - theta) + (Math.PI * (z2 - 1)) / z2;
}

/** 링의 안쪽 이에 물린 피니언의 각도. 링과 같은 쪽으로 돈다. gap은 링의 각이 0일 때 이 골 하나가 선 방위다. */
export function innerMeshedAngle(ringAngle: number, z1: number, z2: number, theta: number, gap: number): number {
  return theta + (z1 / z2) * (ringAngle + gap - theta);
}

/** meshedAngle의 역함수. 피동 기어를 driven에 세우려면 구동 기어가 서 있어야 하는 각이다. */
export function drivingAngle(driven: number, z1: number, z2: number, theta: number): number {
  return theta + (z2 / z1) * (theta + (Math.PI * (z2 - 1)) / z2 - driven);
}

export interface GearOptions {
  id: string;
  /** 구동 노드 id. */
  driverId: string;
  /** 구동 기어 잇수. 동축이면 무시된다. */
  driverTeeth: number;
  teeth: number;
  /** 동축(같은 축에 압입)이면 회전각을 그대로 복사한다. */
  coaxial?: boolean;
  /** 구동 기어 중심 → 이 기어 중심의 방향각(rad). 동축이면 무시한다. */
  theta?: number;
  /** 구동 기어가 안쪽에 이를 낸 링일 때, 링의 각이 0이면 이 골 하나가 서는 방위(rad). */
  innerGap?: number;
  /** 물림(또는 동축)이 정한 각에 더하는 조립 각(rad). 같은 아버의 두 기어를 돌려 끼운 만큼이다. */
  keying?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

export class GearNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly driverId: string;
  readonly driverTeeth: number;
  readonly teeth: number;
  readonly coaxial: boolean;
  readonly theta: number;
  private readonly innerGap?: number;
  private readonly keying: number;
  /** 구동 기어 대비 회전수 비(동축 1, 맞물림 z1/z2). */
  readonly ratio: Rational;

  constructor(o: GearOptions) {
    if (!Number.isInteger(o.teeth) || o.teeth <= 0) {
      throw new Error(`GearNode '${o.id}': 잇수는 양의 정수여야 한다 (${o.teeth})`);
    }
    this.id = o.id;
    this.driverId = o.driverId;
    this.inputs = [o.driverId];
    this.driverTeeth = o.driverTeeth;
    this.teeth = o.teeth;
    this.coaxial = o.coaxial ?? false;
    this.theta = o.theta ?? 0;
    this.innerGap = o.innerGap;
    this.keying = o.keying ?? 0;
    this.ratio = this.coaxial ? rational(1) : rational(o.driverTeeth, o.teeth);
    this.object = o.object;
    this.channel = o.channel;
  }

  evaluate(ctx: EvalContext): number {
    const driver = requireInput(ctx, this.driverId, this.id);
    if (this.innerGap !== undefined) return innerMeshedAngle(driver, this.driverTeeth, this.teeth, this.theta, this.innerGap) + this.keying;
    return (this.coaxial ? driver : meshedAngle(driver, this.driverTeeth, this.teeth, this.theta)) + this.keying;
  }
}
