// 재질이 같은 메시들을 드로우콜 하나로 묶어 그리는 배치. 원본 씬 그래프는 그대로 두고 매 프레임 행렬만 옮겨 온다
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { shadeOnly } from './meshLook';

/** 배치가 대신 그리는 원본 메시의 층. 카메라는 이 층을 보지 않고, 레이캐스터(피커·크라운)만 켜서 본다. */
export const BATCHED_LAYER = 1;

export type BatchSource = THREE.Mesh | THREE.InstancedMesh;

/** 원본 메시 하나가 배치에서 차지하는 자리(인스턴스 하드웨어는 인스턴스마다 하나씩 잇달아 차지한다). */
interface Slot {
  source: BatchSource;
  geometryId: number;
  ids: number[];
  /** 재질의 색에 곱해 그리는 밝기. */
  shade: number;
}

const world = new THREE.Matrix4();
const grey = new THREE.Color();

/** 배치에 넣을 형상: 쓰는 속성만 남기고, 색인이 없으면(하드웨어) 겹친 정점을 합쳐 색인을 만든다. */
function batchable(source: THREE.BufferGeometry, withUv: boolean): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const name of withUv ? ['position', 'normal', 'uv'] : ['position', 'normal']) {
    geometry.setAttribute(name, source.getAttribute(name));
  }
  if (!source.index) return mergeVertices(geometry);
  return geometry.setIndex(source.index);
}

/**
 * 재질 하나로 그리는 메시 묶음. 시계는 거의 언제나 화면 안에 통째로 들어오고, 정렬·컬링에 드는 CPU가
 * 아끼는 GPU보다 커서(context-notes Q10) 둘 다 끈다.
 */
export class MeshBatch extends THREE.BatchedMesh {
  readonly slots: Slot[] = [];
  private readonly withUv: boolean;

  /** @param twin 같은 원본을 다른 재질로 한 번 더 그릴 때, 정점 버퍼를 나눠 쓸 배치. */
  constructor(sources: readonly BatchSource[], material: THREE.Material, twin?: MeshBatch) {
    const withUv = twin?.withUv ?? !!(material as THREE.MeshStandardMaterial).map;
    const geometries = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
    let instances = 0;
    for (const s of sources) {
      if (!geometries.has(s.geometry)) geometries.set(s.geometry, batchable(s.geometry, withUv));
      instances += (s as THREE.InstancedMesh).isInstancedMesh ? (s as THREE.InstancedMesh).count : 1;
    }
    const sum = (f: (g: THREE.BufferGeometry) => number): number => [...geometries.values()].reduce((n, g) => n + f(g), 0);
    super(instances, sum((g) => g.getAttribute('position').count), sum((g) => g.index!.count), material);
    this.withUv = withUv;
    this.sortObjects = false;
    this.perObjectFrustumCulled = false;
    this.frustumCulled = false;

    const ids = new Map([...geometries].map(([source, g]) => [source, this.addGeometry(g)]));
    for (const source of sources) {
      const geometryId = ids.get(source.geometry)!;
      const count = (source as THREE.InstancedMesh).isInstancedMesh ? (source as THREE.InstancedMesh).count : 1;
      this.slots.push({
        source, geometryId,
        ids: Array.from({ length: count }, () => this.addInstance(geometryId)),
        shade: 1,
      });
    }
    if (twin) this.geometry = twin.geometry;
  }

  /** 원본의 월드 행렬을 옮겨 온다. */
  syncSources(): void {
    for (const { source, ids } of this.slots) {
      if (!(source as THREE.InstancedMesh).isInstancedMesh) {
        this.setMatrixAt(ids[0], source.matrixWorld);
        continue;
      }
      for (const [i, id] of ids.entries()) {
        (source as THREE.InstancedMesh).getMatrixAt(i, world);
        this.setMatrixAt(id, world.premultiply(source.matrixWorld));
      }
    }
  }

  show(slot: Slot, visible: boolean): void {
    for (const id of slot.ids) this.setVisibleAt(id, visible);
  }

  setShade(slot: Slot, shade: number): void {
    slot.shade = shade;
    for (const id of slot.ids) this.setColorAt(id, grey.setScalar(shade));
  }
}

/** 배치로 그릴 수 있는 메시인가: 불투명한 재질 하나로 그리고, 형상이 바뀌지 않는다(태엽과 도시별 캠은 DynamicDrawUsage로 표시한다). */
function isBatchable(mesh: BatchSource): boolean {
  const material = mesh.material;
  return !Array.isArray(material) && !material.transparent
    && (mesh.geometry.getAttribute('position') as THREE.BufferAttribute).usage === THREE.StaticDrawUsage;
}

/**
 * 씬의 메시를 재질마다 배치 하나로 대신 그린다. 호버·X-ray·솔로가 재질을 갈아 끼운 메시는 그동안 낱개로 그리고,
 * 어두워지기만 한 메시는 배치에 둔 채 색만 낮춘다.
 */
export class MeshBatcher {
  /** 배치들이 든 그룹. 부품 그룹 밖에 두어 부품 집계·피킹·단면 캡 수집에 걸리지 않는다. */
  readonly group = new THREE.Group();
  readonly batches: MeshBatch[] = [];
  private started = false;

  constructor(roots: readonly THREE.Object3D[]) {
    const byMaterial = new Map<THREE.Material, BatchSource[]>();
    for (const root of roots) {
      root.traverse((o) => {
        const mesh = o as BatchSource;
        if (!mesh.isMesh || !isBatchable(mesh)) return;
        const material = mesh.material as THREE.Material;
        byMaterial.set(material, [...(byMaterial.get(material) ?? []), mesh]);
      });
    }
    for (const [material, sources] of byMaterial) {
      if (sources.length < 2) continue;
      const batch = new MeshBatch(sources, material);
      // 색을 쓰는 셰이더를 처음부터 만들어, 나중에 어둡게 할 때 다시 컴파일하지 않게 한다.
      batch.setShade(batch.slots[0], 1);
      this.batches.push(batch);
      this.group.add(batch);
    }
  }

  /** 월드 행렬이 갱신된 뒤, 그리기 직전에 매 프레임 부른다. */
  update(): void {
    for (const batch of this.batches) {
      const warmed = new Set<boolean>();
      for (const slot of batch.slots) {
        const { source } = slot;
        const shade = source.material === batch.material ? 1 : shadeOnly(source);
        let batched = shade !== null;
        if (shade !== null && shade !== slot.shade) batch.setShade(slot, shade);
        // 첫 프레임에는 재질마다 일반 메시와 인스턴스 메시를 하나씩 낱개로 그려, 처음 호버할 때 셰이더를 컴파일하느라 멈추지 않게 한다.
        const instanced = !!(source as THREE.InstancedMesh).isInstancedMesh;
        if (!this.started && !warmed.has(instanced)) {
          warmed.add(instanced);
          batched = false;
        }
        const layer = batched ? BATCHED_LAYER : 0;
        if (source.layers.isEnabled(layer)) continue;
        source.layers.set(layer);
        batch.show(slot, batched);
      }
      batch.syncSources();
    }
    this.started = true;
  }
}
