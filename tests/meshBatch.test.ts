// 묶어 그리기(MeshBatcher)가 원본 씬 그래프와 같은 그림을 내는지: 행렬·형상·재질 교체·피킹·단면 스텐실 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials, cappedMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { WORLD_CITIES } from '../src/core/cities';
import { BATCHED_LAYER, MeshBatch, MeshBatcher } from '../src/scene/meshBatch';
import { collectStencilCapTargets, StencilCapController } from '../src/interaction/stencilCap';
import { OpacityFader } from '../src/interaction/viewModes';
import { setLookOpacity, setLookShade } from '../src/scene/meshLook';

const mats = createMaterials();
const movement = createMovement(mats);
const roots = [movement.group, movement.caseGroup];
const batcher = new MeshBatcher(roots);

function frame(): void {
  for (const root of roots) root.updateMatrixWorld();
  batcher.update();
}

/** 배치 자리의 형상을 꺼내 그 자리의 행렬로 옮긴 정점들. */
function drawnBox(batch: MeshBatch, geometryId: number, id: number): THREE.Box3 {
  const range = batch.getGeometryRangeAt(geometryId)!;
  const index = batch.geometry.index!;
  const position = batch.geometry.getAttribute('position');
  const m = batch.getMatrixAt(id, new THREE.Matrix4());
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (let i = range.start; i < range.start + range.count; i++) box.expandByPoint(p.fromBufferAttribute(position, index.getX(i)).applyMatrix4(m));
  return box;
}

function sourceBox(source: THREE.Mesh, instance: number): THREE.Box3 {
  const position = source.geometry.getAttribute('position');
  const m = source.matrixWorld.clone();
  if ((source as THREE.InstancedMesh).isInstancedMesh) {
    const local = new THREE.Matrix4();
    (source as THREE.InstancedMesh).getMatrixAt(instance, local);
    m.multiply(local);
  }
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(m));
  return box;
}

function gap(a: THREE.Box3, b: THREE.Box3): number {
  return Math.max(a.min.distanceTo(b.min), a.max.distanceTo(b.max));
}

describe('MeshBatcher', () => {
  frame();
  frame();

  it('배치된 원본은 카메라에서 숨고, 원본마다 한 자리씩만 그린다', () => {
    const seen = new Set<THREE.Object3D>();
    for (const batch of batcher.batches) {
      for (const { source, ids } of batch.slots) {
        expect(seen.has(source)).toBe(false);
        seen.add(source);
        expect(source.layers.mask).toBe(1 << BATCHED_LAYER);
        expect(ids.every((id) => batch.getVisibleAt(id))).toBe(true);
      }
    }
    expect(seen.size).toBeGreaterThan(1000);
  });

  it('거울처럼 뒤집힌 원본이 없다(배치는 원본마다 앞면의 방향을 바꾸지 못한다)', () => {
    for (const batch of batcher.batches) {
      for (const { source } of batch.slots) expect(source.matrixWorld.determinant()).toBeGreaterThan(0);
    }
  });

  it('어두워지기만 한 메시는 배치에 남아 그 밝기로 그리고, 흐려지면 낱개로 그린다', () => {
    const [batch] = batcher.batches;
    const slot = batch.slots.at(-1)!;
    const key = {};
    const shade = (): number => batch.getColorAt(slot.ids[0], new THREE.Color()).r;

    setLookShade(slot.source, key, 0.3);
    frame();
    expect(batch.getVisibleAt(slot.ids[0])).toBe(true);
    expect(shade()).toBeCloseTo(0.3, 6);
    expect((slot.source.material as THREE.MeshStandardMaterial).color.r).toBeCloseTo((batch.material as THREE.MeshStandardMaterial).color.r * 0.3, 9);

    setLookOpacity(slot.source, key, 0.5);
    frame();
    expect(batch.getVisibleAt(slot.ids[0])).toBe(false);
    expect(slot.source.layers.isEnabled(0)).toBe(true);

    setLookOpacity(slot.source, key, 1);
    setLookShade(slot.source, key, 1);
    frame();
    expect(batch.getVisibleAt(slot.ids[0])).toBe(true);
    expect(shade()).toBe(1);
  });

  it('부품이 움직이면 배치도 같은 자리에 같은 형상을 그린다', () => {
    movement.group.rotation.set(0.3, 0.2, 0.1);
    for (const p of movement.parts) p.object.rotation.z += 0.7;
    frame();
    let worst = 0;
    for (const batch of batcher.batches) {
      for (const { source, geometryId, ids } of batch.slots) {
        for (const i of new Set([0, ids.length - 1])) worst = Math.max(worst, gap(drawnBox(batch, geometryId, ids[i]), sourceBox(source, i)));
      }
    }
    expect(worst).toBeLessThan(1e-3);
    movement.group.rotation.set(0, 0, 0);
    for (const p of movement.parts) p.object.rotation.z -= 0.7;
    frame();
  });

  it('재질을 갈아 끼운 메시(X-ray·솔로·호버)는 그동안 낱개로 그리고, 돌려놓으면 다시 묶는다', () => {
    const { object } = movement.parts.find((p) => p.id === 'crownWheel')!;
    const batch = batcher.batches.find((b) => b.slots.some((s) => s.source === object))!;
    const slot = batch.slots.find((s) => s.source === object)!;
    const fader = new OpacityFader(object);
    fader.apply(0.3);
    frame();
    expect(object.layers.mask).toBe(1);
    expect(batch.getVisibleAt(slot.ids[0])).toBe(false);
    fader.apply(1);
    frame();
    expect(object.layers.mask).toBe(1 << BATCHED_LAYER);
    expect(batch.getVisibleAt(slot.ids[0])).toBe(true);
  });

  it('도시를 바꾸면 형상을 갈아 끼우는 일출·일몰 캠과 감길 때마다 모양이 바뀌는 태엽은 낱개로 그린다', () => {
    const before = new Map<THREE.Mesh, THREE.BufferGeometry>();
    for (const root of roots) root.traverse((o) => { if ((o as THREE.Mesh).isMesh) before.set(o as THREE.Mesh, (o as THREE.Mesh).geometry); });
    const kinematics = new MovementKinematics(movement);
    kinematics.setOwnerCity(WORLD_CITIES[0]);
    kinematics.setOwnerCity(WORLD_CITIES[5]);
    const swapped = [...before].filter(([mesh, geometry]) => mesh.geometry !== geometry).map(([mesh]) => mesh);
    expect(swapped).toEqual([movement.astroWorks.sunriseCam, movement.astroWorks.sunsetCam]);
    const batched = new Set<THREE.Object3D>(batcher.batches.flatMap((b) => b.slots.map((s) => s.source)));
    expect(swapped.some((m) => batched.has(m))).toBe(false);
    const springs = [...before.keys()].filter((m) => m.material === mats.mainspring);
    expect(springs).toHaveLength(4);
    expect(springs.some((m) => batched.has(m))).toBe(false);
  });

  it('숨은 원본은 그 층을 켠 레이캐스터로만 잡힌다', () => {
    const { object } = movement.parts.find((p) => p.id === 'crownWheel')!;
    const box = new THREE.Box3().setFromObject(object);
    const c = box.getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(new THREE.Vector3(box.max.x + 5, c.y, c.z), new THREE.Vector3(-1, 0, 0));
    expect(ray.intersectObject(object, true)).toHaveLength(0);
    ray.layers.enable(BATCHED_LAYER);
    expect(ray.intersectObject(object, true).length).toBeGreaterThan(0);
  });
});

describe('단면 캡의 스텐실 배치', () => {
  const scene = new THREE.Scene();
  const targets = collectStencilCapTargets(roots, cappedMaterials(mats));
  const caps = new StencilCapController(scene, new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), targets, batcher.batches);
  const stencils = (): MeshBatch[] => scene.children.filter((o): o is MeshBatch => o instanceof MeshBatch);

  it('단면을 처음 켤 때 앞뒷면 배치를 만들고, 원본 배치와 정점 버퍼를 나눠 쓴다', () => {
    expect(stencils()).toHaveLength(0);
    caps.setEnabled(true);
    caps.update();
    expect(stencils().length).toBeGreaterThan(20);
    for (const s of stencils()) expect(batcher.batches.some((b) => b.geometry === s.geometry)).toBe(true);
    caps.setEnabled(false);
    caps.setEnabled(true);
    expect(stencils().length).toBeLessThanOrEqual(2 * targets.length);
  });

  it('캡 대상 메시를 빠짐없이 앞뒷면 한 번씩 그리고, 대상이 아닌 메시는 그리지 않는다', () => {
    const times = new Map<THREE.Object3D, number>();
    const add = (o: THREE.Object3D): void => { times.set(o, (times.get(o) ?? 0) + 1); };
    for (const s of stencils()) for (const slot of s.slots) if (s.getVisibleAt(slot.ids[0])) add(slot.source);
    for (const t of targets) for (const mesh of t.meshes) {
      for (const child of mesh.children) if (((child as THREE.Mesh).material as THREE.Material | undefined)?.stencilWrite) add(mesh);
    }
    const wanted = new Set<THREE.Object3D>(targets.flatMap((t) => t.meshes));
    expect([...wanted].filter((m) => times.get(m) !== 2)).toHaveLength(0);
    expect([...times.keys()].filter((m) => !wanted.has(m))).toHaveLength(0);
  });
});
