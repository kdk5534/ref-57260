// 부품 호버 하이라이트와 클릭 시 한국어 툴팁을 담당하는 부품 피킹 모듈
import * as THREE from 'three';
import { SceneHandle } from '../scene/scene';
import { MovementHandle, PartEntry } from '../movement/assembly';
import type { HardwareItem, HardwareRegistry } from '../movement/hardware';
import { partName, partDescription } from '../i18n/parts';
import { hardwareName, hardwareDescription } from '../i18n/hardware';
import type { FinishedMaterial } from '../scene/materials';
import { BATCHED_LAYER } from '../scene/meshBatch';
import { cloneMaterial, isDrawable, setLookTint, type Drawable } from '../scene/meshLook';
import { el, injectModeStyleOnce } from '../ui/modeStyle';

/** 누른 자리와 설명 창 사이, 설명 창과 화면 끝 사이의 거리(px). */
const TIP_GAP = 14;
/** pointermove 레이캐스트 스로틀 간격(ms). */
const HOVER_THROTTLE_MS = 50;
const HOVER_EMISSIVE = new THREE.Color(0x334455);

/** 피킹 대상: 부품 하나 또는 하드웨어 인스턴스 하나. */
type PickTarget = PartEntry | HardwareItem;

function isHardware(target: PickTarget): target is HardwareItem {
  return 'kind' in target;
}

/** 이 불투명도 밑으로 흐려진 면(X-ray·그룹 솔로의 고스트)은 레이가 통과한 것으로 본다. */
const SEE_THROUGH_OPACITY = 0.5;

/**
 * 가까운 순서로 정렬된 교차 목록에서 눈에 보이는 면의 교차를 고른다.
 * 단면으로 잘려 나간 면·흐려진 면·유리는 통과하고, 처음 만난 불투명한 면이 피킹 대상(isTarget)이면 그것을,
 * 대상이 아니면(부품이 아닌 가림막) 그 앞의 보이는 유리를 돌려준다.
 */
export function resolvePick<T extends Pick<THREE.Intersection, 'object' | 'point'>>(
  hits: readonly T[], isTarget: (hit: T) => boolean,
): T | null {
  let glass: T | null = null;
  for (const hit of hits) {
    const material = (hit.object as Drawable).material;
    const materials = Array.isArray(material) ? material : [material];
    if (materials.every((m) => m.clippingPlanes?.some((p) => p.distanceToPoint(hit.point) < 0))) continue;
    if (materials.every((m) => m.transparent && m.opacity < SEE_THROUGH_OPACITY)) continue;
    if (materials.every((m) => (m as Partial<FinishedMaterial>).finish?.kind === 'glass')) {
      if (!glass && isTarget(hit)) glass = hit;
      continue;
    }
    return isTarget(hit) ? hit : glass;
  }
  return glass;
}

function hasEmissive(m: THREE.Material): m is THREE.MeshStandardMaterial {
  return 'emissive' in m;
}

/** 겹쳐 그리는 하드웨어 하이라이트용 재질 클론. */
function tintClone(m: THREE.Material): THREE.Material {
  const clone = cloneMaterial(m);
  if (hasEmissive(clone)) clone.emissive = HOVER_EMISSIVE.clone();
  return clone;
}

/**
 * 부품 피킹.
 * pointermove는 좌표만 기록하고, update()가 매 프레임 호출될 때 50ms 스로틀로 실제 레이캐스트를 수행한다.
 * 인스턴스 하드웨어(나사·보석 등)는 InstancedMesh 전체가 아니라 맞은 인스턴스 하나만 대상이 된다.
 */
export class PartPicker {
  enabled = true;
  /** 부품을 눌렀을 때 먼저 묻는다. true를 돌려주면 설명 창을 띄우지 않는다. */
  onPick?: (partId: string) => boolean;
  /** 설명 창에 붙일 단추. 이 부품에 붙일 것이 없으면 null. */
  tooltipAction?: (partId: string) => { label: string; run: () => void } | null;

  private readonly handle: SceneHandle;
  private readonly container: HTMLElement;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly pickables: THREE.Object3D[];
  private readonly objectToPart = new Map<THREE.Object3D, PartEntry>();
  private readonly hardware: HardwareRegistry;

  private hovered: PickTarget | null = null;
  /** 호버 중인 하드웨어 인스턴스 위에 겹쳐 그리는 인스턴스 1개짜리 하이라이트 메시와 그 원본. */
  private overlay: { mesh: THREE.InstancedMesh; item: HardwareItem } | null = null;
  private readonly overlayMatrix = new THREE.Matrix4();

  private pendingClientX = 0;
  private pendingClientY = 0;
  private hoverDirty = false;
  private lastRaycastAt = 0;

  private readonly tooltip = el('div', 'wx wx-glass wx-tip');

  constructor(handle: SceneHandle, movement: MovementHandle, container: HTMLElement) {
    this.handle = handle;
    this.container = container;

    this.hardware = movement.hardware;

    // traverse 결과를 한 번만 캐시한다(부품별 소속 오브젝트 조회용).
    // 정적 하드웨어 세트는 어느 부품에도 속하지 않아 따로 넣는다(로컬 세트는 부모 부품 아래에서 함께 잡힌다).
    this.pickables = [...movement.parts.map((p) => p.object), movement.hardware.staticSet.group];
    for (const part of movement.parts) {
      part.object.traverse((o) => this.objectToPart.set(o, part));
    }

    injectModeStyleOnce();
    this.tooltip.hidden = true;
    document.body.append(this.tooltip);

    this.raycaster.layers.enable(BATCHED_LAYER);
    container.addEventListener('pointermove', this.onPointerMove);
    container.addEventListener('pointerleave', this.onPointerLeave);
    container.addEventListener('click', this.onClick);
    document.addEventListener('pointerdown', this.onOutsidePointerDown, true);
  }

  private onPointerMove = (ev: PointerEvent): void => {
    if (!this.enabled) return;
    this.pendingClientX = ev.clientX;
    this.pendingClientY = ev.clientY;
    this.hoverDirty = true;
  };

  private onPointerLeave = (): void => {
    this.hoverDirty = false;
    this.setHighlight(null);
  };

  private onOutsidePointerDown = (ev: Event): void => {
    if (this.tooltip.contains(ev.target as Node)) return;
    this.hideTooltip();
  };

  private onClick = (ev: MouseEvent): void => {
    if (!this.enabled) return;
    const target = this.raycastAt(ev.clientX, ev.clientY);
    if (target && !isHardware(target) && this.onPick?.(target.id)) this.hideTooltip();
    else if (target) this.showTooltip(target, ev.clientX, ev.clientY);
    else this.hideTooltip();
  };

  private raycastAt(clientX: number, clientY: number): PickTarget | null {
    const rect = this.container.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.handle.camera);
    const targetOf = (hit: THREE.Intersection): PickTarget | null =>
      this.hardware.itemAt(hit.object, hit.instanceId) ?? this.objectToPart.get(hit.object) ?? null;
    const hit = resolvePick(this.raycaster.intersectObjects(this.pickables, true), (h) => targetOf(h) !== null);
    return hit ? targetOf(hit) : null;
  }

  private setHighlight(target: PickTarget | null): void {
    if (this.hovered === target) return;

    if (this.overlay) {
      const { mesh } = this.overlay;
      mesh.removeFromParent();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
      this.overlay = null;
    }
    if (this.hovered && !isHardware(this.hovered)) {
      this.tint(this.hovered, null);
    }

    this.hovered = target;
    if (!target) return;

    if (isHardware(target)) {
      // 배치 재질을 바꾸면 같은 배치의 인스턴스가 전부 물든다. 맞은 인스턴스 하나만 같은 지오메트리·행렬의
      // 인스턴스 1개짜리 메시로 겹쳐 그린다. 원본은 묶어 그려(scene/meshBatch.ts) 깊이의 끝자리가 다를 수 있어 조금 당긴다.
      const src = target.mesh;
      const tint = tintClone(src.material as THREE.Material);
      tint.polygonOffset = true;
      tint.polygonOffsetFactor = -1;
      tint.polygonOffsetUnits = -1;
      const mesh = new THREE.InstancedMesh(src.geometry, tint, 1);
      mesh.renderOrder = src.renderOrder + 1;
      mesh.frustumCulled = false;
      mesh.receiveShadow = src.receiveShadow;
      mesh.raycast = () => {};
      // 부품이 아닌 시각 보조 메시다(물리 부품 수 집계·단면 캡 대상에서 제외).
      mesh.userData.visualHelper = true;
      mesh.userData.noStencilCap = true;
      src.parent!.add(mesh);
      this.overlay = { mesh, item: target };
      this.syncOverlay();
      return;
    }

    this.tint(target, HOVER_EMISSIVE);
  }

  private tint(part: PartEntry, color: THREE.Color | null): void {
    part.object.traverse((o) => { if (isDrawable(o)) setLookTint(o, this, color); });
  }

  /** 하이라이트 오버레이를 원본 인스턴스의 현재 행렬에 맞춘다(분해 뷰로 인스턴스가 움직일 수 있다). */
  private syncOverlay(): void {
    if (!this.overlay) return;
    const { mesh, item } = this.overlay;
    item.mesh.getMatrixAt(item.index, this.overlayMatrix);
    mesh.setMatrixAt(0, this.overlayMatrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  private showTooltip(target: PickTarget, clientX: number, clientY: number): void {
    this.tooltip.replaceChildren(
      el('h3', '', isHardware(target) ? hardwareName(target) : partName(target)),
      el('p', '', isHardware(target) ? hardwareDescription(target) : partDescription(target)),
    );
    const action = isHardware(target) ? null : this.tooltipAction?.(target.id);
    if (action) {
      const button = el('button', '', action.label);
      button.addEventListener('click', () => {
        this.hideTooltip();
        action.run();
      });
      this.tooltip.append(button);
    }
    this.tooltip.hidden = false;

    // 누른 자리의 오른쪽 아래에 두고, 넘치면 왼쪽이나 위로 옮긴다.
    const { offsetWidth: w, offsetHeight: h } = this.tooltip;
    const right = clientX + TIP_GAP;
    const left = right + w + TIP_GAP > window.innerWidth ? clientX - TIP_GAP - w : right;
    const top = Math.min(clientY + TIP_GAP, window.innerHeight - h - TIP_GAP);
    this.tooltip.style.left = `${Math.max(TIP_GAP, left)}px`;
    this.tooltip.style.top = `${Math.max(TIP_GAP, top)}px`;
  }

  private hideTooltip(): void {
    this.tooltip.hidden = true;
  }

  update(): void {
    if (!this.enabled) {
      if (this.hovered) this.setHighlight(null);
      this.hideTooltip();
      return;
    }
    this.syncOverlay();
    if (!this.hoverDirty) return;
    const now = performance.now();
    if (now - this.lastRaycastAt < HOVER_THROTTLE_MS) return;
    this.lastRaycastAt = now;
    this.hoverDirty = false;
    this.setHighlight(this.raycastAt(this.pendingClientX, this.pendingClientY));
  }
}
