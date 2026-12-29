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
    // 헤드리스 실측(2026-12-13, Q4a): 445 = 일반 메시 399 + 인스턴스 하드웨어 배치 46(Q4a 이전에는 402 =
    // 일반 메시 399 + 나사·보석 스톤·샤통 링 InstancedMesh 3). 하드웨어는 종류·형상·재질·그룹별 배치 하나가
    // 메시 하나라, 부품(인스턴스)이 늘어도 배치가 새로 생기지 않으면 이 수는 늘지 않는다.
    // 브라우저 실측(high 품질, 1500×950) renderer.info.render.calls는 정면 1,477 / 무브먼트 뷰 1,369로 훨씬
    // 크다 — 그림자·AO 패스가 같은 메시를 다시 그리고, 한 Mesh가 재질 그룹(addGroup)별로 여러 드로우콜을 내기 때문이다.
    // Q7부터 다이얼(판·챕터 링·디스크·바늘 31개·인쇄 데칼)은 movement.group 안이라 이 수에 들어간다(437 → 479).
    // Q9d에서 바늘을 돌리는 휠·관 약 200개가 따로 도는 메시로 더해져 785, 뒷면 바늘 여섯을 더 물려(Q9d②) 854, 파워리저브 차동과 앞면 바늘
    // 여섯까지 물려 917, 타격 트레인과 해머를 배럴에 물려(Q9f) 1009, 알람 드럼까지 1076, 푸셔 기구(Q9e)까지 1150이다. Q10에서 묶어 그리며 다시 줄인다.
    // 회귀 감시 목적이므로 하한(부품이 빠지면 잡힘)과 상한(폭증 방지)만 넉넉히 둔다.
    expect(count).toBeGreaterThan(300);
    expect(count).toBeLessThanOrEqual(1200);
  });
});
