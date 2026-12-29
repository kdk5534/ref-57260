// 헤드리스(WebGL 없음) 환경에서 실제 드로우콜을 잴 수 없어, 묶어 그린 뒤 카메라에 남는 메시 수를 근사치로 삼는 회귀 테스트
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MeshBatcher } from '../src/scene/meshBatch';

/** object 서브트리에서 카메라가 보는(층 0) Mesh 개수 — 패스 하나의 드로우콜 수에 대응한다. */
function drawnMeshes(...objects: THREE.Object3D[]): number {
  let n = 0;
  for (const obj of objects) obj.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.layers.isEnabled(0)) n += 1; });
  return n;
}

describe('드로우콜 근사 회귀 테스트 (P10)', () => {
  it('재질마다 묶어 그려 패스 하나의 드로우콜이 상한 안에 있다', () => {
    const movement = createMovement(createMaterials());
    const roots = [movement.group, movement.caseGroup];
    // 메시(인스턴스 배치 하나 = 메시 하나)는 1150개다. 패스마다 하나씩 그리면 브라우저 실측(high, 1512×1538) 정면 3,461,
    // 단면 8,071 드로우콜이었고, 재질마다 BatchedMesh 하나로 묶어(Q10) 110과 260이 되었다.
    expect(drawnMeshes(...roots)).toBeGreaterThan(1000);
    const batcher = new MeshBatcher(roots);
    batcher.update();
    batcher.update();
    // 낱개로 남는 것: 태엽 넷(정점이 매번 바뀐다), 투명한 유리·팔레트석, 하나뿐인 재질(다이얼 인쇄 판·디스크).
    expect(drawnMeshes(batcher.group, ...roots)).toBeLessThanOrEqual(45);
  });
});
