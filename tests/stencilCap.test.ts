// 스텐실 캡 대상 자동 수집(collectStencilCapTargets)과 대상 지오메트리의 워터타이트성 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials, cappedMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { collectStencilCapTargets, StencilCapTarget, StencilCapController } from '../src/interaction/stencilCap';
import { ViewController } from '../src/interaction/viewModes';
import type { SceneHandle } from '../src/scene/scene';
import type { DialHandle } from '../src/dials/frontDial';

/** 정점 좌표를 1e-4 단위로 양자화한 키. 회전체 이음매처럼 부동소수 오차로 미세하게 어긋난
 * 정점도 같은 간선으로 인식하기 위함이다. */
function quantize(v: number): number {
  return Math.round(v / 1e-4);
}

function edgeKey(
  ax: number, ay: number, az: number, bx: number, by: number, bz: number,
): string {
  const a = `${quantize(ax)},${quantize(ay)},${quantize(az)}`;
  const b = `${quantize(bx)},${quantize(by)},${quantize(bz)}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** 지오메트리의 경계 간선(정확히 1개 삼각형에만 속한 간선) 수. 0이면 워터타이트다. */
function boundaryEdgeCount(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const index = geo.index;
  const counts = new Map<string, number>();

  const addEdge = (i0: number, i1: number): void => {
    const key = edgeKey(
      pos.getX(i0), pos.getY(i0), pos.getZ(i0),
      pos.getX(i1), pos.getY(i1), pos.getZ(i1),
    );
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };

  const triCount = index ? index.count / 3 : pos.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    addEdge(i0, i1);
    addEdge(i1, i2);
    addEdge(i2, i0);
  }

  let boundary = 0;
  for (const c of counts.values()) if (c === 1) boundary += 1;
  return boundary;
}

function findTarget(targets: StencilCapTarget[], mat: THREE.Material): StencilCapTarget | undefined {
  return targets.find((t) => t.material === mat);
}

describe('collectStencilCapTargets', () => {
  const mats = createMaterials();
  const movement = createMovement(mats);
  const roots = [movement.group, movement.caseGroup];
  // main.ts와 같은 팔레트 파생 캡 목록(클리핑 대상 중 불투명 재질).
  const targets = collectStencilCapTargets(roots, cappedMaterials(mats));

  const allMeshes = targets.flatMap((t) => t.meshes);

  it('유리(glass)와 투명한 다이아몬드 메시는 포함되지 않는다', () => {
    for (const mesh of allMeshes) {
      expect(mesh.material).not.toBe(mats.glass);
      expect(mesh.material).not.toBe(mats.diamond);
    }
  });

  it('캡 목록은 유리를 뺀 불투명 슬롯 전부다', () => {
    const caps = cappedMaterials(mats);
    expect(caps).not.toContain(mats.glass);
    expect(caps).not.toContain(mats.diamond);
    expect(caps).toContain(mats.plate);
    expect(caps).toContain(mats.springSteel);
    expect(caps).toContain(mats.mainspring);
  });

  it('noStencilCap 플래그가 붙은 메시(문페이즈 돔·헤어스프링)는 포함되지 않는다', () => {
    for (const mesh of allMeshes) {
      expect(mesh.userData.noStencilCap).not.toBe(true);
    }
  });

  it('인스턴스 하드웨어 배치(나사 polishedSteel, 보석 ruby, 샤통 polishedGold, 아버 pinion)가 전부 포함된다', () => {
    // 배치는 종류·형상·재질·그룹별로 나뉘므로, 재질별 캡 대상에 든 InstancedMesh의 인스턴스 합이
    // 레지스트리의 그 재질 배치 인스턴스 합과 같아야 한다(빠진 배치가 없다).
    const instancesIn = (mat: THREE.Material): number => {
      const target = findTarget(targets, mat);
      expect(target).toBeDefined();
      return target!.meshes
        .filter((m) => (m as THREE.InstancedMesh).isInstancedMesh)
        .reduce((sum, m) => sum + (m as THREE.InstancedMesh).count, 0);
    };
    const countOf = (kind: string): number => movement.hardware.items.filter((i) => i.kind === kind).length;
    const batched = (mat: THREE.Material, kinds: string[]): number => movement.hardware.batches
      .filter((b) => b.mesh.material === mat && kinds.includes(b.kind))
      .reduce((sum, b) => sum + b.mesh.count, 0);
    // 재질과 종류는 일대일이 아니다: 밸런스 타이밍 나사는 금이고, 케이지 필러와 레버 피벗 스터드(Q8c·Q8d)는 아버와 같은 강재다.
    // 히브리 프로그램 링 안내 롤러의 와셔(Q8g)도 연마 강재다. 판스프링 고정단의 핀(Q8h)도 아버와 같은 강재다.
    expect(instancesIn(mats.polishedSteel)).toBe(batched(mats.polishedSteel, ['screw']) + countOf('washer'));
    expect(instancesIn(mats.ruby)).toBe(countOf('jewel'));
    expect(instancesIn(mats.polishedGold)).toBe(countOf('chaton') + batched(mats.polishedGold, ['screw']));
    expect(instancesIn(mats.pinion)).toBe(countOf('arbor') + countOf('pillar') + countOf('stud') + countOf('steadyPin'));
    expect(batched(mats.polishedSteel, ['screw']) + batched(mats.polishedGold, ['screw'])).toBe(countOf('screw'));
    expect(countOf('screw')).toBeGreaterThan(0);
    expect(countOf('jewel')).toBeGreaterThan(0);
    expect(countOf('chaton')).toBeGreaterThan(0);
    expect(countOf('arbor')).toBeGreaterThan(0);
  });

  it('수집된 전 대상 지오메트리가 워터타이트하다 (경계 간선 0개)', () => {
    const offenders: string[] = [];
    const checkedGeometries = new Set<THREE.BufferGeometry>();
    for (const mesh of allMeshes) {
      const geo = mesh.geometry;
      if (checkedGeometries.has(geo)) continue;
      checkedGeometries.add(geo);
      const boundary = boundaryEdgeCount(geo);
      if (boundary > 0) {
        offenders.push(`${mesh.name || mesh.type}(uuid=${mesh.uuid.slice(0, 8)}): 경계 간선 ${boundary}개`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('화이트골드는 케이스 메시만 쓴다 — 화이트골드 캡을 흐리면 케이스 캡만 흐려진다', () => {
    const users: string[] = [];
    movement.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === mats.whiteGold) users.push(o.name || o.uuid);
    });
    expect(users).toEqual([]);
    expect(findTarget(targets, mats.whiteGold)!.meshes.every((m) => {
      let p: THREE.Object3D | null = m;
      while (p && p !== movement.caseGroup) p = p.parent;
      return p === movement.caseGroup;
    })).toBe(true);
  });
});

describe('StencilCapController.setMaterialOpacity (케이스를 흐리면 케이스 단면 캡도 함께 흐려진다)', () => {
  const setup = () => {
    const scene = new THREE.Scene();
    const gold = new THREE.MeshStandardMaterial({ color: 0xdfe2e6 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x888888 });
    const goldMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), gold);
    const steelMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), steel);
    scene.add(goldMesh, steelMesh);
    const plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
    const caps = new StencilCapController(scene, plane, collectStencilCapTargets([scene], [gold, steel]));
    // 캡 평면은 대상 순서대로 renderOrder 1.5, 2.5를 받는다.
    const capOf = (order: number): THREE.Mesh => scene.children.find(
      (o) => (o as THREE.Mesh).isMesh && o.renderOrder === order,
    ) as THREE.Mesh;
    const stencilOf = (mesh: THREE.Mesh): THREE.Object3D[] => mesh.children;
    return { caps, gold, goldMesh, steelMesh, goldCap: capOf(1.5), steelCap: capOf(2.5), stencilOf };
  };
  const capMat = (m: THREE.Mesh): THREE.MeshStandardMaterial => m.material as THREE.MeshStandardMaterial;

  it('0 < 투명도 < 1이면 그 재질의 캡만 같은 투명도로 섞어 그리고, 스텐실 순서를 지키려 불투명 목록에 남는다', () => {
    const { caps, gold, goldCap, steelCap } = setup();
    caps.setEnabled(true);
    caps.setMaterialOpacity(gold, 0.3);
    expect(goldCap.visible).toBe(true);
    expect(capMat(goldCap).opacity).toBeCloseTo(0.3);
    expect(capMat(goldCap).blending).toBe(THREE.CustomBlending);
    expect(capMat(goldCap).transparent).toBe(false);
    expect(capMat(goldCap).depthWrite).toBe(false);
    expect(capMat(steelCap).opacity).toBe(1);
    expect(capMat(steelCap).blending).toBe(THREE.NormalBlending);
  });

  it('투명도 0이면 그 재질의 캡과 스텐실 메시를 숨기고, 단면을 껐다 켜도 숨긴 채로 남는다', () => {
    const { caps, gold, goldMesh, steelMesh, goldCap, steelCap, stencilOf } = setup();
    caps.setEnabled(true);
    caps.setMaterialOpacity(gold, 0);
    expect(goldCap.visible).toBe(false);
    expect(stencilOf(goldMesh).every((m) => !m.visible)).toBe(true);
    expect(steelCap.visible).toBe(true);
    expect(stencilOf(steelMesh).every((m) => m.visible)).toBe(true);
    caps.setEnabled(false);
    caps.setEnabled(true);
    expect(goldCap.visible).toBe(false);
    expect(stencilOf(goldMesh).every((m) => !m.visible)).toBe(true);
    expect(steelCap.visible).toBe(true);
  });

  it('투명도 1로 되돌리면 원래 불투명 캡으로 돌아오고, 단면이 꺼져 있으면 캡을 켜지 않는다', () => {
    const { caps, gold, goldCap } = setup();
    caps.setMaterialOpacity(gold, 0.5);
    expect(goldCap.visible).toBe(false);
    caps.setEnabled(true);
    caps.setMaterialOpacity(gold, 0);
    caps.setMaterialOpacity(gold, 1);
    expect(goldCap.visible).toBe(true);
    expect(capMat(goldCap).opacity).toBe(1);
    expect(capMat(goldCap).blending).toBe(THREE.NormalBlending);
    expect(capMat(goldCap).depthWrite).toBe(true);
  });

  it('ViewController.setCaseOpacity가 케이스 투명도 변경을 알린다(main.ts가 화이트골드 캡에 잇는다)', () => {
    const mats = createMaterials();
    const movement = createMovement(mats);
    const handle = {
      camera: new THREE.PerspectiveCamera(),
      controls: { target: new THREE.Vector3() },
    } as unknown as SceneHandle;
    const dial = { group: new THREE.Group() } as unknown as DialHandle;
    const view = new ViewController(handle, movement, { front: dial, back: dial });
    const seen: number[] = [];
    view.onCaseOpacityChange = (v) => seen.push(v);
    view.setCaseOpacity(0.3);
    view.setCaseOpacity(1.4);
    expect(seen).toEqual([0.3, 1]);
  });
});
