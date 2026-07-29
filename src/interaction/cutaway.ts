// 단면(cutaway) 클리핑 평면의 방향·오프셋 계산과 상태를 관리하는 컨트롤러
import * as THREE from 'three';

export type AxisPreset = '+X' | '-X' | '+Y' | '-Y' | '+Z' | '-Z';

/** 방위각/고도각(deg) → 방위각 0=+Z, 고도각 90=+Y인 구면좌표 규약의 단위 법선 벡터. */
export function azElToNormal(azimuthDeg: number, elevationDeg: number): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const x = Math.cos(el) * Math.sin(az);
  const y = Math.sin(el);
  const z = Math.cos(el) * Math.cos(az);
  return new THREE.Vector3(x, y, z).normalize();
}

/** 방향 프리셋 → (방위각, 고도각) deg. */
const AXIS_PRESET_AZEL: Record<AxisPreset, [number, number]> = {
  '+X': [90, 0],
  '-X': [-90, 0],
  '+Y': [0, 90],
  '-Y': [0, -90],
  '+Z': [0, 0],
  '-Z': [180, 0],
};

/**
 * 단면 클리핑 평면 하나를 관리한다. `planesArray`는 재질들이 `clippingPlanes`로 공유하는
 * 배열 참조다 — 배열 자체를 교체하지 않고 길이/내용만 바꿔 토글해야, 이미 클론된 재질
 * (OpacityFader 등)도 같은 참조를 통해 자동으로 켜짐/꺼짐과 이동을 따라온다.
 */
export class CutawayController {
  readonly plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  private azimuthDeg = 0;
  private elevationDeg = 0;
  private offsetMM = 0;
  private inverted = false;
  private isEnabled = false;

  constructor(
    private readonly planesArray: THREE.Plane[],
    private readonly onChange?: () => void,
  ) {
    this.sync();
  }

  get enabled(): boolean {
    return this.isEnabled;
  }

  get azimuth(): number {
    return this.azimuthDeg;
  }

  get elevation(): number {
    return this.elevationDeg;
  }

  get offset(): number {
    return this.offsetMM;
  }

  setEnabled(v: boolean): void {
    this.isEnabled = v;
    this.sync();
  }

  setDirectionPreset(axis: AxisPreset): void {
    const [az, el] = AXIS_PRESET_AZEL[axis];
    this.azimuthDeg = az;
    this.elevationDeg = el;
    this.sync();
  }

  setAzimuth(deg: number): void {
    this.azimuthDeg = deg;
    this.sync();
  }

  setElevation(deg: number): void {
    this.elevationDeg = THREE.MathUtils.clamp(deg, -90, 90);
    this.sync();
  }

  setOffset(mm: number): void {
    this.offsetMM = THREE.MathUtils.clamp(mm, -50, 50);
    this.sync();
  }

  toggleInvert(): void {
    this.inverted = !this.inverted;
    this.sync();
  }

  private sync(): void {
    const normal = azElToNormal(this.azimuthDeg, this.elevationDeg);
    if (this.inverted) normal.multiplyScalar(-1);
    this.plane.normal.copy(normal);
    // 반전 시 법선만 뒤집으면 offset≠0일 때 평면이 거울 이동한다 — constant 부호도 함께 뒤집어
    // 같은 기하 평면(반전 전과 동일한 위치, 클리핑 방향만 반대)을 유지한다.
    this.plane.constant = this.inverted ? this.offsetMM : -this.offsetMM;

    this.planesArray.length = 0;
    if (this.isEnabled) this.planesArray.push(this.plane);

    this.onChange?.();
  }
}
