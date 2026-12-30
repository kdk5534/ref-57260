// 메커니즘 그래프 노드가 공유하는 평가 컨텍스트와 노드 계약 정의.
import type * as THREE from 'three';

export interface EvalContext {
  /** 구동원이 돈 시간(ms). 무브먼트에서는 탈진기가 놓아준 만큼 트레인이 나아간 시간이다. */
  driveMs: number;
  /** 노드 출력 캐시 — 같은 프레임 안에서 각 노드는 1회만 평가된다. */
  out: Map<string, number>;
  /** 외부 상태(크로노그래프, 소네리 등). 노드 유형별로 필요한 키만 읽는다. */
  state: Record<string, unknown>;
}

/** 평가 결과를 오브젝트의 어느 성분에 기록할지. object가 있고 channel이 없으면 rotation.z다. */
export type OutputChannel =
  | 'rotation.x' | 'rotation.y' | 'rotation.z'
  | 'position.x' | 'position.y' | 'position.z';

/**
 * 그래프 노드 공통 계약.
 * evaluate는 시간(과 state)의 순수 함수여야 한다 — 내부에 적분 상태를 두지 않는다.
 */
export interface MechanismNode {
  readonly id: string;
  /** 이 노드가 값을 읽는 선행 노드 id들. 위상 정렬 간선이다. */
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  evaluate(ctx: EvalContext): number;
}

/** 선행 노드 출력을 꺼낸다. 위상 정렬이 맞으면 항상 존재한다. */
export function requireInput(ctx: EvalContext, inputId: string, nodeId: string): number {
  const v = ctx.out.get(inputId);
  if (v === undefined) {
    throw new Error(`MechanismGraph: 노드 '${nodeId}'의 입력 '${inputId}' 값이 아직 없다`);
  }
  return v;
}
