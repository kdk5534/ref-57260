// 패널에 가리지 않는 화면 자리에 시계를 맞추는 계산
import * as THREE from 'three';

/** 화면 위의 모드 막대가 차지하는 높이(px). */
const TOP_BAR = 60;

/** 모드 막대·패널·슬라이더에 가리지 않는 화면의 자리(px). 왼쪽은 화면 끝에서 시작한다. */
export interface FreeArea {
  top: number;
  width: number;
  height: number;
}

export function freeArea(panel: HTMLElement, slider: HTMLElement): FreeArea {
  const side = panel.getBoundingClientRect();
  const sheet = side.width > window.innerWidth * 0.9;
  return { top: TOP_BAR, width: sheet ? window.innerWidth : side.left, height: slider.getBoundingClientRect().top - TOP_BAR };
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
