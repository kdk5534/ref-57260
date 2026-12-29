// 단면 절단면을 스텐실 3패스로 채우는 컨트롤러 (품질 high 전용) — three.js 공식 예제
// webgl_clipping_stencil의 back/front 스텐실 누적 + 캡 평면 패턴을 따른다.
import * as THREE from 'three';
import { MeshBatch } from '../scene/meshBatch';

export interface StencilCapTarget {
  /** 캡 색상을 맞출 원본 재질 (color가 있으면 사용, 없으면 회색 기본값). */
  material: THREE.Material;
  /** 이 재질을 쓰는 실제 메시들(InstancedMesh 포함). */
  meshes: Array<THREE.Mesh | THREE.InstancedMesh>;
}

/** 무브먼트(반지름 36)·케이스(반지름 49)보다 충분히 큰 캡 평면 한 변(mm). */
const CAP_SIZE = 200;

/** 단면 속살 색 = 원 재질 색 × 이 값(선형). 표면보다 약간 어둡게 읽히게 한다. */
const CAP_TONE = 0.6;

/**
 * 캡 출력 상한(선형 HDR). 블룸 임계값(postprocessing.ts, 2.0)보다 충분히 낮게 묶어, 키 라이트를
 * 정면으로 받는 밝은 재질(화이트골드 등)의 단면도 발광체처럼 번지지 않게 한다.
 */
function clampCapOutput(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    '#include <opaque_fragment>\n\tgl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 0.9 ) );',
  );
}

interface CapEntry {
  /** 캡 색을 따온 원본 재질(setMaterialOpacity의 열쇠). */
  material: THREE.Material;
  /** back/front 스텐실 기록용 메시(배치 2개, 배치되지 않은 대상은 메시마다 2개씩 그 자식으로 붙여 변환을 상속받는다). */
  stencilMeshes: THREE.Object3D[];
  /** 클리핑 평면과 정렬돼 단면을 막는 캡 평면. */
  capMesh: THREE.Mesh;
  /** 원본 재질을 흐린 정도(0~1). 0이면 단면이 켜져 있어도 이 그룹은 그리지 않는다. */
  opacity: number;
}

/**
 * 씬을 순회해 재질 그룹별로 스텐실 캡 대상 메시를 모은다.
 * `noStencilCap` 플래그가 있거나 배열 재질을 쓰는 메시는 스킵한다(비폐곡면·다중 재질 메시는
 * 스텐실 3패스가 성립하지 않는다). 반환 순서는 capMaterials 인자 순서와 같다(renderOrder 결정성).
 * 여러 root에 걸쳐 같은 메시가 중복 수집되지 않도록 Set으로 방어한다.
 */
export function collectStencilCapTargets(
  roots: THREE.Object3D[],
  capMaterials: THREE.Material[],
): StencilCapTarget[] {
  const byMaterial = new Map<THREE.Material, Array<THREE.Mesh | THREE.InstancedMesh>>();
  for (const m of capMaterials) byMaterial.set(m, []);
  const seen = new Set<THREE.Object3D>();

  for (const root of roots) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.userData.noStencilCap) return;
      if (seen.has(mesh)) return;
      const mat = mesh.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) return; // 배열 재질 메시는 스킵
      const bucket = byMaterial.get(mat);
      if (!bucket) return;
      seen.add(mesh);
      bucket.push(mesh as THREE.Mesh | THREE.InstancedMesh);
    });
  }

  return capMaterials
    .filter((m) => (byMaterial.get(m)?.length ?? 0) > 0)
    .map((m) => ({ material: m, meshes: byMaterial.get(m)! }));
}

/**
 * 재질 그룹별로 스텐실 캡을 구성한다. 그룹마다 renderOrder를 다르게 주고 캡 렌더 뒤에
 * 스텐실 버퍼를 지워(onAfterRender) 그룹끼리 서로 간섭하지 않게 한다.
 */
export class StencilCapController {
  private readonly entries: CapEntry[] = [];
  /** 재질별 배치와 같은 원본을 스텐실 재질로 그리는 배치들. 정점 버퍼는 원본 배치와 나눠 쓰고, 단면을 처음 켤 때 만든다. */
  private readonly twins: MeshBatch[] = [];
  private readonly buildTwins: Array<() => void> = [];
  /** 배치되지 않은 대상 메시의 자식으로 붙인 스텐실 메시들. */
  private readonly children: THREE.Mesh[] = [];
  private active = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly plane: THREE.Plane,
    targets: StencilCapTarget[],
    batches: readonly MeshBatch[] = [],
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

      const stencilMeshes: THREE.Object3D[] = [];
      const batch = batches.find((b) => b.material === target.material);
      const batched = new Set<THREE.Object3D>(batch?.slots.map((s) => s.source));
      if (batch) {
        const targeted = new Set<THREE.Object3D>(target.meshes);
        this.buildTwins.push(() => {
          for (const mat of [backMat, frontMat]) {
            const twin = new MeshBatch(batch.slots.map((s) => s.source), mat, batch);
            for (const slot of twin.slots) if (!targeted.has(slot.source)) twin.show(slot, false);
            twin.renderOrder = order;
            this.scene.add(twin);
            this.twins.push(twin);
            stencilMeshes.push(twin);
          }
        });
      }
      for (const mesh of target.meshes) {
        if (batched.has(mesh)) continue;
        if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
          const src = mesh as THREE.InstancedMesh;
          const back = new THREE.InstancedMesh(src.geometry, backMat, src.count);
          const front = new THREE.InstancedMesh(src.geometry, frontMat, src.count);
          // 인스턴스 행렬을 복제하지 않고 원본과 공유해, 인스턴스 이동/갱신이 그대로 따라온다.
          back.instanceMatrix = src.instanceMatrix;
          front.instanceMatrix = src.instanceMatrix;
          back.frustumCulled = false;
          front.frustumCulled = false;
          back.renderOrder = order;
          front.renderOrder = order;
          back.visible = false;
          front.visible = false;
          mesh.add(back, front);
          this.children.push(back, front);
          stencilMeshes.push(back, front);
        } else {
          const back = new THREE.Mesh(mesh.geometry, backMat);
          const front = new THREE.Mesh(mesh.geometry, frontMat);
          back.renderOrder = order;
          front.renderOrder = order;
          back.visible = false;
          front.visible = false;
          mesh.add(back, front);
          this.children.push(back, front);
          stencilMeshes.push(back, front);
        }
      }

      // 잘린 단면은 금속의 무광 속살로 읽히게 한다: 원 재질보다 어두운 색, 반사 없는 확산면.
      const srcColor = (target.material as THREE.MeshStandardMaterial).color;
      const capMat = new THREE.MeshStandardMaterial({
        color: (srcColor ? srcColor.clone() : new THREE.Color(0xaaaaaa)).multiplyScalar(CAP_TONE),
        metalness: 0,
        roughness: 0.9,
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ZeroStencilOp,
        stencilZFail: THREE.ZeroStencilOp,
        stencilZPass: THREE.ZeroStencilOp,
      });
      capMat.onBeforeCompile = clampCapOutput;
      const capMesh = new THREE.Mesh(new THREE.PlaneGeometry(CAP_SIZE, CAP_SIZE), capMat);
      capMesh.renderOrder = order + 0.5;
      capMesh.visible = false;
      // 그룹마다 캡을 그린 뒤 스텐실을 지워 다음 그룹이 0부터 다시 쌓게 한다.
      capMesh.onAfterRender = (renderer) => renderer.clearStencil();
      this.scene.add(capMesh);

      this.entries.push({ material: target.material, stencilMeshes, capMesh, opacity: 1 });
    });
  }

  setEnabled(enabled: boolean): void {
    this.active = enabled;
    if (enabled) for (const build of this.buildTwins.splice(0)) build();
    for (const entry of this.entries) this.applyVisibility(entry);
    if (enabled) this.sync();
  }

  /**
   * 원본 재질을 흐린 만큼 그 재질 그룹의 캡도 흐린다(케이스 투명도 슬라이더 → 화이트골드 캡).
   * 0 < opacity < 1이면 캡을 같은 알파로 섞어 그린다. transparent는 false로 둬 캡이 불투명 목록에서
   * renderOrder대로 자기 스텐실 메시 바로 뒤에 그려지게 한다 — 투명 목록으로 옮기면 다음 그룹의 스텐실이
   * 지워지지 않은 버퍼 위에 쌓인다. 0이면 캡과 스텐실 메시를 모두 숨긴다.
   */
  setMaterialOpacity(material: THREE.Material, opacity: number): void {
    const o = THREE.MathUtils.clamp(opacity, 0, 1);
    for (const entry of this.entries) {
      if (entry.material !== material) continue;
      entry.opacity = o;
      const cap = entry.capMesh.material as THREE.MeshStandardMaterial;
      const blending = o < 1 ? THREE.CustomBlending : THREE.NormalBlending;
      if (cap.blending !== blending) {
        cap.blending = blending;
        cap.blendSrc = THREE.SrcAlphaFactor;
        cap.blendDst = THREE.OneMinusSrcAlphaFactor;
        cap.needsUpdate = true; // OPAQUE 정의(알파 1 고정)가 바뀌어 프로그램을 다시 고른다.
      }
      cap.opacity = o;
      cap.depthWrite = o >= 1;
      this.applyVisibility(entry);
    }
  }

  private applyVisibility(entry: CapEntry): void {
    const visible = this.active && entry.opacity > 0;
    for (const m of entry.stencilMeshes) m.visible = visible;
    entry.capMesh.visible = visible;
  }

  /** 단면이 켜진 동안, 월드 행렬이 갱신된 뒤 그리기 직전에 매 프레임 불러 스텐실 메시를 원본에 맞춘다. */
  update(): void {
    if (!this.active) return;
    for (const twin of this.twins) twin.syncSources();
    // 도시를 바꾸면 일출·일몰 캠의 형상이 새것으로 바뀐다.
    for (const m of this.children) m.geometry = (m.parent as THREE.Mesh).geometry;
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
