// 패널에 가리지 않는 화면 자리에 시계를 맞추는 계산(작동 원리·분해·조작 모드가 함께 쓴다)
import * as THREE from 'three';

/** 화면 위의 모드 막대가 차지하는 높이(px). */
const TOP_BAR = 60;

/** 모드 막대·패널·슬라이더에 가리지 않는 화면의 자리(px). 왼쪽은 화면 끝에서 시작한다. */
export interface FreeArea {
  top: number;
  width: number;
  height: number;
}

/**
 * @param slider 아래쪽 슬라이더. 없으면 패널이나 화면 끝까지 쓴다.
 * @param room 위쪽에 더 비워 둘 높이(px).
 */
export function freeArea(panel: HTMLElement, slider: HTMLElement | null, room = 0): FreeArea {
  const side = panel.getBoundingClientRect();
  const sheet = side.width > window.innerWidth * 0.9;
  const top = TOP_BAR + room;
  const bottom = slider?.getBoundingClientRect().top ?? (sheet ? side.top : window.innerHeight);
  return { top, width: sheet ? window.innerWidth : side.left, height: bottom - top };
}

/** 시계가 가리지 않는 자리의 가운데에 오도록 화면을 민다. */
export function centerIn(camera: THREE.PerspectiveCamera, area: FreeArea): void {
  const { innerWidth: w, innerHeight: h } = window;
  camera.setViewOffset(w, h, (w - area.width) / 2, h / 2 - (area.top + area.height / 2), w, h);
}

/** 공을 그 자리에 꽉 차게 담는 카메라까지의 거리. */
export function sphereDistance(camera: THREE.PerspectiveCamera, area: FreeArea, radius: number): number {
  // 시야각은 창 높이 전체의 것이라, 가리지 않은 좁은 쪽에 맞춰 물러선다.
  return (radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * (window.innerHeight / Math.min(area.width, area.height));
}

/** 상자들을 direction 쪽에서 볼 때, 모서리가 모두 그 자리의 가운데에 꽉 차게 들어오는 카메라와 눈길의 자리. */
export function frameBoxes(
  camera: THREE.PerspectiveCamera, area: FreeArea, boxes: readonly THREE.Box3[], direction: THREE.Vector3,
): { camera: THREE.Vector3; target: THREE.Vector3 } {
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const right = new THREE.Vector3().crossVectors(camera.up, direction).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right);
  const sides = [[right, half * (area.width / window.innerHeight)], [up, half * (area.height / window.innerHeight)]] as const;
  const corners = boxes.flatMap(({ min, max }) => [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new THREE.Vector3(x, y, z)))));
  const target = new THREE.Box3().setFromPoints(corners).getCenter(new THREE.Vector3());
  const v = new THREE.Vector3();
  let distance = 0;
  // 가까운 쪽이 크게 보여 상자의 가운데가 화면의 가운데가 아니다. 거리와 가운데를 번갈아 맞춘다.
  for (let round = 0; round < 8; round += 1) {
    distance = 0;
    for (const corner of corners) {
      v.subVectors(corner, target);
      for (const [axis, tan] of sides) distance = Math.max(distance, Math.abs(v.dot(axis)) / tan + v.dot(direction));
    }
    const shift = new THREE.Vector3();
    for (const [axis] of sides) {
      const at = corners.map((corner) => v.subVectors(corner, target).dot(axis) / (distance - v.dot(direction)));
      shift.addScaledVector(axis, ((Math.min(...at) + Math.max(...at)) / 2) * distance);
    }
    if (round < 7) target.add(shift);
  }
  return { camera: direction.clone().multiplyScalar(distance).add(target), target };
}
