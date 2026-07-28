// 시계 전반에서 공유하는 PBR 재질 모음 (금속/보석/유리/다이얼)
import * as THREE from 'three';

export interface WatchMaterials {
  gold: THREE.MeshStandardMaterial;       // 도금 황동 (기어, 플레이트 장식)
  whiteGold: THREE.MeshStandardMaterial;  // 화이트골드 케이스
  steel: THREE.MeshStandardMaterial;      // 강철 부품
  bluedSteel: THREE.MeshStandardMaterial; // 열처리 블루 스틸 (바늘, 헤어스프링)
  springSteel: THREE.MeshStandardMaterial;// 태엽 스프링
  ruby: THREE.MeshStandardMaterial;       // 보석 베어링
  silverDial: THREE.MeshStandardMaterial; // 은색 문자판
  brassPlate: THREE.MeshStandardMaterial; // 무브먼트 메인 플레이트
  glass: THREE.MeshPhysicalMaterial;      // 사파이어 글라스
  drumGlass: THREE.MeshPhysicalMaterial;  // 배럴 투시용 반투명 벽
}

export function createMaterials(): WatchMaterials {
  return {
    gold: new THREE.MeshStandardMaterial({ color: 0xd8b978, metalness: 0.95, roughness: 0.32 }),
    whiteGold: new THREE.MeshStandardMaterial({ color: 0xdfe2e6, metalness: 0.95, roughness: 0.22 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb9bec7, metalness: 0.95, roughness: 0.28 }),
    bluedSteel: new THREE.MeshStandardMaterial({ color: 0x2b4bc9, metalness: 0.85, roughness: 0.3 }),
    springSteel: new THREE.MeshStandardMaterial({
      color: 0x8f96a3, metalness: 0.9, roughness: 0.38, side: THREE.DoubleSide,
    }),
    ruby: new THREE.MeshStandardMaterial({
      color: 0xc01838, metalness: 0.2, roughness: 0.15, emissive: 0x300208,
    }),
    silverDial: new THREE.MeshStandardMaterial({ color: 0xe9e7de, metalness: 0.15, roughness: 0.6 }),
    brassPlate: new THREE.MeshStandardMaterial({ color: 0xcfb98a, metalness: 0.85, roughness: 0.42 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0, roughness: 0.04,
      transparent: true, opacity: 0.15, transmission: 0.6, thickness: 0.5,
      depthWrite: false,
    }),
    drumGlass: new THREE.MeshPhysicalMaterial({
      color: 0xd8c9a0, metalness: 0.6, roughness: 0.2,
      transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false,
    }),
  };
}

/**
 * 단면(cutaway) 클리핑에 쓰는 전역 평면 배열. 재질에는 항상 이 배열 참조 자체를 물려 두고
 * 내용(길이·값)만 바꿔 켜고 끈다 — 배열을 통째로 교체하지 않으므로, 클리핑이 꺼져 있던
 * 시점에 클론된 재질(OpacityFader 등)도 같은 참조를 공유해 나중의 토글·이동을 그대로 따라온다.
 */
export const CUTAWAY_PLANES: THREE.Plane[] = [];

/**
 * 공유 재질 전체에 클리핑 평면 배열을 연결한다. 사파이어/유리 계열(glass, drumGlass)은
 * 제외한다 — 단면으로 잘린 유리는 부자연스럽다.
 */
export function applyClippingPlanes(mats: WatchMaterials, planes: THREE.Plane[]): void {
  const targets: THREE.Material[] = [
    mats.gold, mats.whiteGold, mats.steel, mats.bluedSteel, mats.springSteel,
    mats.ruby, mats.silverDial, mats.brassPlate,
  ];
  for (const m of targets) m.clippingPlanes = planes;
}
