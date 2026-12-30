// 레버·점퍼·팔로워를 눌러 붙이는 판스프링이 레버를 따라 휘는 각을 만드는 노드.
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode } from './types';

export interface LeverSpringOptions {
  id: string;
  /** 스프링이 누르는 레버 노드 id. */
  leverId: string;
  /** 스프링을 놓은 자세에서의 레버 각(rad). */
  leverRest: number;
  /** 고정단이 원점인 스프링. 지금 각을 놓인 각으로 삼는다. */
  object: THREE.Object3D;
  /** 레버가 1rad 돌 때 스프링이 고정단에서 도는 각. 접점의 팔 길이 비(레버 피벗~접점 ÷ 고정단~접점, 팔 방향 성분)다. */
  gain?: number;
}

/** 스프링은 고정단을 축으로 레버의 접점을 따라간다. 그래서 레버가 움직이는 내내 떨어지지도 파고들지도 않는다. */
export class LeverSpringNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object: THREE.Object3D;
  private readonly rest: number;
  private readonly leverRest: number;
  private readonly gain: number;

  constructor(o: LeverSpringOptions) {
    this.id = o.id;
    this.inputs = [o.leverId];
    this.object = o.object;
    this.rest = o.object.rotation.z;
    this.leverRest = o.leverRest;
    this.gain = o.gain ?? 1;
  }

  evaluate(ctx: EvalContext): number {
    return this.rest + this.gain * (requireInput(ctx, this.inputs[0], this.id) - this.leverRest);
  }
}
