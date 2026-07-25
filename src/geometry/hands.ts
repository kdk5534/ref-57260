// 시계 바늘 제너레이터 — 원점이 피벗이고 +Y 방향을 가리키는 다양한 스타일의 바늘
import * as THREE from 'three';

export type HandStyle = 'leaf' | 'baton' | 'needle' | 'arrow' | 'retrograde';

export interface HandParams {
  style: HandStyle;
  /** 피벗에서 끝까지 길이, mm */
  length: number;
  /** 최대 폭, mm (기본 length의 8%) */
  width?: number;
  thickness?: number;
  /** 반대쪽 카운터웨이트 길이 (기본 스타일별) */
  tailLength?: number;
}

function leafShape(L: number, W: number, tail: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -tail);
  s.quadraticCurveTo(-W * 0.5, -tail * 0.4, -W * 0.34, L * 0.12);
  s.quadraticCurveTo(-W * 0.62, L * 0.45, -W * 0.2, L * 0.82);
  s.quadraticCurveTo(-W * 0.08, L * 0.93, 0, L);
  s.quadraticCurveTo(W * 0.08, L * 0.93, W * 0.2, L * 0.82);
  s.quadraticCurveTo(W * 0.62, L * 0.45, W * 0.34, L * 0.12);
  s.quadraticCurveTo(W * 0.5, -tail * 0.4, 0, -tail);
  return s;
}

function batonShape(L: number, W: number, tail: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-W * 0.35, -tail);
  s.lineTo(-W * 0.35, L * 0.9);
  s.lineTo(0, L);
  s.lineTo(W * 0.35, L * 0.9);
  s.lineTo(W * 0.35, -tail);
  s.closePath();
  return s;
}

function needleShape(L: number, W: number, tail: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-W * 0.18, -tail);
  s.lineTo(-W * 0.1, L * 0.97);
  s.lineTo(0, L);
  s.lineTo(W * 0.1, L * 0.97);
  s.lineTo(W * 0.18, -tail);
  s.closePath();
  return s;
}

function arrowShape(L: number, W: number, tail: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-W * 0.16, -tail);
  s.lineTo(-W * 0.16, L * 0.72);
  s.lineTo(-W * 0.55, L * 0.72);
  s.lineTo(0, L);
  s.lineTo(W * 0.55, L * 0.72);
  s.lineTo(W * 0.16, L * 0.72);
  s.lineTo(W * 0.16, -tail);
  s.closePath();
  return s;
}

/**
 * 바늘 메시 생성. 피벗 원점, +Y가 지시 방향, +Z가 다이얼에서 떠 있는 방향.
 * 회전은 mesh.rotation.z = -각도(라디안, 12시 기준 시계 방향)로 제어한다.
 */
export function createHand(params: HandParams, material: THREE.Material): THREE.Mesh {
  const L = params.length;
  const W = params.width ?? L * 0.08;
  const T = params.thickness ?? Math.max(L * 0.012, 0.12);
  const tailDefault = params.style === 'retrograde' ? L * 0.22 : L * 0.16;
  const tail = params.tailLength ?? tailDefault;

  let shape: THREE.Shape;
  switch (params.style) {
    case 'leaf': shape = leafShape(L, W, tail); break;
    case 'baton': shape = batonShape(L, W, tail); break;
    case 'needle':
    case 'retrograde': shape = needleShape(L, W, tail); break;
    case 'arrow': shape = arrowShape(L, W, tail); break;
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: T, bevelEnabled: false, curveSegments: 8,
  });
  const mesh = new THREE.Mesh(geo, material);

  // 피벗 보스(중심 원판)
  const boss = new THREE.Mesh(
    new THREE.CylinderGeometry(W * 0.55, W * 0.55, T * 1.8, 16),
    material,
  );
  boss.rotation.x = Math.PI / 2;
  boss.position.z = T / 2;
  mesh.add(boss);
  return mesh;
}

/**
 * 값(value)∈[min,max]를 다이얼 각도로 변환하는 헬퍼.
 * startDeg/endDeg는 12시=0°, 시계 방향 양수인 다이얼 각도.
 * 반환값을 mesh.rotation.z = -THREE.MathUtils.degToRad(각도)로 사용한다.
 */
export function valueToAngleDeg(value: number, min: number, max: number, startDeg: number, endDeg: number): number {
  const t = (value - min) / (max - min);
  return startDeg + (endDeg - startDeg) * THREE.MathUtils.clamp(t, 0, 1);
}
