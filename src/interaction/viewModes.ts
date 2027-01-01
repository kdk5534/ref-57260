// 카메라 프리셋 이동, 케이스/다이얼 투명도(X-ray), 분해 뷰를 담당하는 뷰 컨트롤러 모듈
import * as THREE from 'three';
import { SceneHandle } from '../scene/scene';
import { MovementHandle, PartEntry } from '../movement/assembly';
import type { HardwareRegistry } from '../movement/hardware';
import { DialHandle } from '../dials/frontDial';
import { isDrawable, registerLook, setLookOpacity, type Drawable } from '../scene/meshLook';

export type ViewPreset = 'front' | 'back' | 'side' | 'movement' | 'tourbillon';

interface PresetDef {
  camera: THREE.Vector3;
  target: THREE.Vector3;
  /** 지정 시 프리셋 진입과 함께 다이얼 투명도를 자동으로 이 값으로 맞춘다(예: 무브먼트 뷰). */
  dialOpacity?: number;
}

/** 카메라 이동 이징 시간(초). */
const TRANSITION_SECONDS = 0.8;

// 시계 반지름 49(케이스 직경 98)와 보우까지의 높이(y −49 ~ 82.7, 가운데 y ≈ 17)를 감안한 프리셋 카메라.
const PRESETS: Record<ViewPreset, PresetDef> = {
  front: { camera: new THREE.Vector3(0, 14, 170), target: new THREE.Vector3(0, 14, 0) },
  back: { camera: new THREE.Vector3(0, 14, -170), target: new THREE.Vector3(0, 14, 0) },
  // 측면은 내려다보는 각도라 위쪽 보우가 먼저 잘린다 — 대상을 조금 올리고 조금 물러선다.
  side: { camera: new THREE.Vector3(175, 51, 0), target: new THREE.Vector3(0, 19, 0) },
  movement: { camera: new THREE.Vector3(0, -10, 95), target: new THREE.Vector3(0, 0, 0), dialOpacity: 0.15 },
  // 투르비용 개구부는 뒷면에 있으므로 뒤에서 접근한다.
  tourbillon: { camera: new THREE.Vector3(0, -25, -62), target: new THREE.Vector3(0, -20, 0) },
};

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** 대상 그룹 하나의 투명도 상태를 관리한다. 같은 메시를 여러 페이더가 맡으면 투명도가 곱해진다(meshLook.ts). */
export class OpacityFader {
  private readonly meshes: Drawable[] = [];

  /** @param skip 지정하면 이 집합에 든 오브젝트는 건드리지 않는다(다른 페이더가 맡는 메시). */
  constructor(root: THREE.Object3D, skip?: ReadonlySet<THREE.Object3D>) {
    root.traverse((o) => {
      if (!isDrawable(o) || skip?.has(o)) return;
      this.meshes.push(o);
      registerLook(o);
    });
  }

  apply(opacity: number): void {
    const clamped = THREE.MathUtils.clamp(opacity, 0, 1);
    for (const obj of this.meshes) setLookOpacity(obj, this, clamped);
  }
}

/**
 * 무브먼트 부품 분해 뷰. 시작 시 원래 위치를 저장하고 explodeOffset 방향으로 lerp한다.
 * 인스턴스 하드웨어는 레지스트리가 같은 진행도로 owner 부품을 따라 옮긴다.
 */
class ExplodeController {
  private readonly originalPositions = new Map<THREE.Object3D, THREE.Vector3>();

  constructor(private readonly parts: PartEntry[], private readonly hardware: HardwareRegistry) {
    for (const p of parts) this.originalPositions.set(p.object, p.object.position.clone());
  }

  apply(t: number): void {
    const e = easeInOutCubic(THREE.MathUtils.clamp(t, 0, 1));
    for (const p of this.parts) {
      const orig = this.originalPositions.get(p.object);
      if (!orig) continue;
      p.object.position.set(
        orig.x + p.explodeOffset.x * e,
        orig.y + p.explodeOffset.y * e,
        orig.z + p.explodeOffset.z * e,
      );
    }
    this.hardware.setExplode(e);
  }
}

export class ViewController {
  private readonly handle: SceneHandle;
  private readonly caseFader: OpacityFader;
  private readonly dialFaderFront: OpacityFader;
  private readonly dialFaderBack: OpacityFader;
  private readonly explodeCtrl: ExplodeController;

  /** 보는 곳을 중심으로 한 카메라의 자리. */
  private readonly animFromCam = new THREE.Spherical();
  private readonly animToCam = new THREE.Spherical();
  private readonly animFromTarget = new THREE.Vector3();
  private readonly animToTarget = new THREE.Vector3();
  /** 1이면 애니메이션 유휴 상태. */
  private animT = 1;

  private currentCaseOpacity = 1;
  private currentDialOpacity = 1;

  /** 케이스 투명도가 바뀔 때 부른다(main.ts가 케이스 단면 캡을 같은 투명도로 흐린다). */
  onCaseOpacityChange?: (opacity: number) => void;

  constructor(handle: SceneHandle, movement: MovementHandle, dials: { front: DialHandle; back: DialHandle }) {
    this.handle = handle;
    this.caseFader = new OpacityFader(movement.caseGroup);
    this.dialFaderFront = new OpacityFader(dials.front.group);
    this.dialFaderBack = new OpacityFader(dials.back.group);
    this.explodeCtrl = new ExplodeController(movement.parts, movement.hardware);
  }

  /** 마지막으로 지정한 케이스 투명도(0~1). UI 슬라이더 동기화용. */
  get caseOpacity(): number {
    return this.currentCaseOpacity;
  }

  /** 마지막으로 지정한 다이얼 투명도(0~1). UI 슬라이더 동기화용. */
  get dialOpacity(): number {
    return this.currentDialOpacity;
  }

  /** 카메라를 그 자리로 부드럽게 옮긴다. 시계를 뚫고 지나가지 않게 보는 곳을 가운데 두고 가까운 쪽으로 돌아간다. */
  flyTo(camera: THREE.Vector3, target: THREE.Vector3): void {
    const from = this.handle.controls.target;
    this.animFromCam.setFromVector3(new THREE.Vector3().subVectors(this.handle.camera.position, from));
    this.animFromTarget.copy(from);
    this.animToCam.setFromVector3(new THREE.Vector3().subVectors(camera, target));
    this.animToTarget.copy(target);
    const turn = this.animToCam.theta - this.animFromCam.theta;
    this.animToCam.theta -= Math.PI * 2 * Math.round(turn / (Math.PI * 2));
    this.animT = 0;
  }

  goTo(preset: ViewPreset): void {
    const def = PRESETS[preset];
    this.flyTo(def.camera, def.target);
    if (def.dialOpacity !== undefined) this.setDialOpacity(def.dialOpacity);
  }

  setCaseOpacity(v: number): void {
    this.currentCaseOpacity = THREE.MathUtils.clamp(v, 0, 1);
    this.caseFader.apply(this.currentCaseOpacity);
    this.onCaseOpacityChange?.(this.currentCaseOpacity);
  }

  setDialOpacity(v: number): void {
    this.currentDialOpacity = THREE.MathUtils.clamp(v, 0, 1);
    this.dialFaderFront.apply(this.currentDialOpacity);
    this.dialFaderBack.apply(this.currentDialOpacity);
  }

  setExplode(t: number): void {
    this.explodeCtrl.apply(t);
  }

  update(dt: number): void {
    if (this.animT >= 1) return;
    this.animT = Math.min(1, this.animT + dt / TRANSITION_SECONDS);
    const e = easeInOutCubic(this.animT);
    const { animFromCam: a, animToCam: b } = this;
    this.handle.controls.target.lerpVectors(this.animFromTarget, this.animToTarget, e);
    this.handle.camera.position
      .setFromSphericalCoords(THREE.MathUtils.lerp(a.radius, b.radius, e), THREE.MathUtils.lerp(a.phi, b.phi, e), THREE.MathUtils.lerp(a.theta, b.theta, e))
      .add(this.handle.controls.target);
  }
}
