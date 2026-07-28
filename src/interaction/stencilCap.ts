// 단면 절단면을 스텐실 3패스로 채우는 컨트롤러 (품질 high 전용) — three.js 공식 예제
// webgl_clipping_stencil의 back/front 스텐실 누적 + 캡 평면 패턴을 따른다.
import * as THREE from 'three';

export interface StencilCapTarget {
  /** 캡 색상을 맞출 원본 재질 (color가 있으면 사용, 없으면 회색 기본값). */
  material: THREE.Material;
  /** 이 재질을 쓰는 실제 메시들. */
  meshes: THREE.Mesh[];
}

/** 무브먼트(반지름 36)·케이스(반지름 49)보다 충분히 큰 캡 평면 한 변(mm). */
const CAP_SIZE = 200;

interface CapEntry {
  /** back/front 스텐실 기록용 메시(대상 메시마다 2개, 대상 메시의 자식으로 붙여 변환을 상속받는다). */
  stencilMeshes: THREE.Mesh[];
  /** 클리핑 평면과 정렬돼 단면을 막는 캡 평면. */
  capMesh: THREE.Mesh;
}

/**
 * 재질 그룹별로 스텐실 캡을 구성한다. 그룹마다 renderOrder를 다르게 주고 캡 렌더 뒤에
 * 스텐실 버퍼를 지워(onAfterRender) 그룹끼리 서로 간섭하지 않게 한다.
 */
export class StencilCapController {
  private readonly entries: CapEntry[] = [];
  private active = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly plane: THREE.Plane,
    targets: StencilCapTarget[],
  ) {
    targets.forEach((target, i) => {
      const order = i + 1;

      const base = new THREE.MeshBasicMaterial();
      base.depthWrite = false;
      base.colorWrite = false;
      base.stencilWrite = true;
      base.stencilFunc = THREE.AlwaysStencilFunc;

      const backMat = base.clone();
      backMat.side = THREE.BackSide;
      backMat.clippingPlanes = [plane];
      backMat.stencilFail = THREE.IncrementWrapStencilOp;
      backMat.stencilZFail = THREE.IncrementWrapStencilOp;
      backMat.stencilZPass = THREE.IncrementWrapStencilOp;

      const frontMat = base.clone();
      frontMat.side = THREE.FrontSide;
      frontMat.clippingPlanes = [plane];
      frontMat.stencilFail = THREE.DecrementWrapStencilOp;
      frontMat.stencilZFail = THREE.DecrementWrapStencilOp;
      frontMat.stencilZPass = THREE.DecrementWrapStencilOp;

      const stencilMeshes: THREE.Mesh[] = [];
      for (const mesh of target.meshes) {
        const back = new THREE.Mesh(mesh.geometry, backMat);
        const front = new THREE.Mesh(mesh.geometry, frontMat);
        back.renderOrder = order;
        front.renderOrder = order;
        back.visible = false;
        front.visible = false;
        mesh.add(back, front);
        stencilMeshes.push(back, front);
      }

      const srcColor = (target.material as THREE.MeshStandardMaterial).color;
      const capMat = new THREE.MeshStandardMaterial({
        color: srcColor ? srcColor.clone() : new THREE.Color(0xaaaaaa),
        metalness: 0.6,
        roughness: 0.5,
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ZeroStencilOp,
        stencilZFail: THREE.ZeroStencilOp,
        stencilZPass: THREE.ZeroStencilOp,
      });
      const capMesh = new THREE.Mesh(new THREE.PlaneGeometry(CAP_SIZE, CAP_SIZE), capMat);
      capMesh.renderOrder = order + 0.5;
      capMesh.visible = false;
      // 그룹마다 캡을 그린 뒤 스텐실을 지워 다음 그룹이 0부터 다시 쌓게 한다.
      capMesh.onAfterRender = (renderer) => renderer.clearStencil();
      this.scene.add(capMesh);

      this.entries.push({ stencilMeshes, capMesh });
    });
  }

  setEnabled(enabled: boolean): void {
    this.active = enabled;
    for (const entry of this.entries) {
      for (const m of entry.stencilMeshes) m.visible = enabled;
      entry.capMesh.visible = enabled;
    }
    if (enabled) this.sync();
  }

  /** 클리핑 평면이 이동·회전할 때마다 호출해 캡 평면 위치/방향을 맞춘다. */
  sync(): void {
    if (!this.active) return;
    for (const entry of this.entries) {
      entry.capMesh.position.copy(this.plane.normal).multiplyScalar(-this.plane.constant);
      entry.capMesh.lookAt(entry.capMesh.position.clone().add(this.plane.normal));
    }
  }
}
