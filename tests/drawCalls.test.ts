// 헤드리스(WebGL 없음) 환경에서 실제 드로우콜을 잴 수 없어 메시 수를 근사치로 삼는 회귀 테스트
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';

/** object 서브트리 안의 Mesh(InstancedMesh 포함) 개수 — 재질 1개당 보통 드로우콜 1개에 대응한다. */
function meshCount(obj: THREE.Object3D): number {
  let n = 0;
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) n += 1;
  });
  return n;
}

describe('드로우콜 근사 회귀 테스트 (P10)', () => {
  it('무브먼트+케이스 메시 수가 브라우저 실측 드로우콜과 근접한 상한 안에 있다', () => {
    const mats = createMaterials();
    const movement = createMovement(mats);
    const count = meshCount(movement.group) + meshCount(movement.caseGroup);
    // 헤드리스 실측(2026-07-29): 402. 브라우저 실측(Chrome MCP, high 품질) renderer.info.render.calls === 891은
    // 더 크다 — 한 Mesh가 재질 그룹(addGroup)별로 여러 드로우콜을 내거나, main.ts가 추가하는 다이얼 캔버스
    // 메시 2장·세계시 링·별자리 원판·OrbitControls 기즈모 등 이 헤드리스 카운트에 없는 요소가 섞여 있기 때문이다.
    // 회귀 감시 목적이므로 하한(부품이 빠지면 잡힘)과 상한(폭증 방지)만 넉넉히 둔다.
    expect(count).toBeGreaterThan(300);
    expect(count).toBeLessThanOrEqual(600);
  });
});
