// 3축 아미러리(혼천의) 구면 케이지 투르비용 — Ref. 57260의 상징 부품
import * as THREE from 'three';
import { createEscapement, EscapementHandle, EscapementMaterials } from './escapement';

export interface TourbillonHandle {
  group: THREE.Group;
  outerCage: THREE.Group;
  middleCage: THREE.Group;
  innerCage: THREE.Group;
  escapement: EscapementHandle;
  /** elapsed(초) 기준 3축 회전 + 탈진기 진동 구동 */
  update(elapsedSeconds: number, running: boolean): void;
}

export interface TourbillonParams {
  /** 최외곽 케이지 반지름, mm */
  outerRadius: number;
  materials: EscapementMaterials & { cage: THREE.Material };
  /** 내부 탈진기 헤어스프링 TubeGeometry 세그먼트 수 (품질 프리셋용, 기본 220). */
  hairspringSegments?: number;
}

/** 케이지 후프: 원형 링 + 극점 피벗 축 (axis: 'x'|'y'|'z' 방향으로 피벗) */
function makeCageRing(radius: number, tube: number, axis: 'x' | 'y' | 'z', mat: THREE.Material, half = false): THREE.Group {
  const g = new THREE.Group();
  const arc = half ? Math.PI : Math.PI * 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 48, arc), mat);
  // 토러스는 XY 평면 링. 피벗 축이 링 지름 방향과 일치하도록 회전.
  if (half) {
    ring.rotation.z = -Math.PI / 2; // 반원이 축을 기준으로 대칭이 되게
    // 부분 토러스(열린 원호)라 단면 스텐실 캡 대상에서 제외한다.
    ring.userData.noStencilCap = true;
  }
  const pivotLen = tube * 6;
  const pivotGeo = new THREE.CylinderGeometry(tube * 0.7, tube * 0.7, pivotLen, 10);
  const p1 = new THREE.Mesh(pivotGeo, mat);
  const p2 = new THREE.Mesh(pivotGeo, mat);
  // 기본: 링은 XY 평면, 피벗은 Y축 양 끝
  p1.position.y = radius + pivotLen / 2 - tube;
  p2.position.y = -(radius + pivotLen / 2 - tube);
  g.add(ring, p1, p2);
  if (axis === 'x') g.rotation.z = Math.PI / 2;
  else if (axis === 'z') g.rotation.x = Math.PI / 2;
  return g;
}

/**
 * 3축 투르비용. 계층: outer(Y축 회전) ⊃ middle(X축 회전) ⊃ inner(Z축 회전) ⊃ 탈진기.
 * 실물의 축별 주기는 비공개라 통상 다축 투르비용 관례로 내부 60초, 중간 120초, 외부 300초.
 */
export function createTourbillon(params: TourbillonParams): TourbillonHandle {
  const R = params.outerRadius;
  const mats = params.materials;
  const group = new THREE.Group();

  const outerCage = new THREE.Group();
  const middleCage = new THREE.Group();
  const innerCage = new THREE.Group();

  // 외곽 케이지: 완전한 링 2개 십자 배열 (Y축 피벗)
  const o1 = makeCageRing(R, R * 0.035, 'y', mats.cage);
  const o2 = makeCageRing(R, R * 0.035, 'y', mats.cage);
  o2.rotation.y = Math.PI / 2;
  outerCage.add(o1, o2);

  // 중간 케이지: 링 1개 + 반링 (X축 피벗)
  const m1 = makeCageRing(R * 0.78, R * 0.032, 'x', mats.cage);
  const m2 = makeCageRing(R * 0.78, R * 0.032, 'x', mats.cage, true);
  m2.rotation.x = Math.PI / 2;
  middleCage.add(m1, m2);

  // 내부 케이지: 작은 링 + 탈진기 캐리지 (Z축 피벗)
  const i1 = makeCageRing(R * 0.56, R * 0.03, 'z', mats.cage);
  innerCage.add(i1);

  // 탈진기 (내부 케이지 안, 축소 배치)
  const escapement = createEscapement({
    balanceRadius: R * 0.26,
    sphericalHairspring: true,
    hairspringSegments: params.hairspringSegments,
    materials: mats,
  });
  // 탈진기 전체(밸런스+포크+휠)가 내부 케이지 안에 들어오도록 축소·이동
  escapement.group.position.y = R * 0.3;
  escapement.group.scale.setScalar(0.75);
  innerCage.add(escapement.group);

  middleCage.add(innerCage);
  outerCage.add(middleCage);
  group.add(outerCage);

  return {
    group,
    outerCage,
    middleCage,
    innerCage,
    escapement,
    update(elapsedSeconds: number, running: boolean) {
      if (running) {
        outerCage.rotation.y = (elapsedSeconds / 300) * Math.PI * 2;
        middleCage.rotation.x = (elapsedSeconds / 120) * Math.PI * 2;
        innerCage.rotation.z = (elapsedSeconds / 60) * Math.PI * 2;
      }
      escapement.update(elapsedSeconds, running);
    },
  };
}
