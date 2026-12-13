// 스텐실 캡 대상 자동 수집(collectStencilCapTargets)과 대상 지오메트리의 워터타이트성 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials, cappedMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { collectStencilCapTargets, StencilCapTarget } from '../src/interaction/stencilCap';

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

  it('유리 계열(glass·drumGlass)과 투명한 다이아몬드 메시는 포함되지 않는다', () => {
    for (const mesh of allMeshes) {
      expect(mesh.material).not.toBe(mats.glass);
      expect(mesh.material).not.toBe(mats.drumGlass);
      expect(mesh.material).not.toBe(mats.diamond);
    }
  });

  it('캡 목록은 유리 계열을 뺀 불투명 슬롯 전부다', () => {
    const caps = cappedMaterials(mats);
    expect(caps).not.toContain(mats.glass);
    expect(caps).not.toContain(mats.drumGlass);
    expect(caps).not.toContain(mats.diamond);
    expect(caps).toContain(mats.plate);
    expect(caps).toContain(mats.springSteel);
    expect(caps).toContain(mats.mainspring);
  });

  it('noStencilCap 플래그가 붙은 메시(보우·공 튜브·문페이즈 돔·헤어스프링·태엽)는 포함되지 않는다', () => {
    for (const mesh of allMeshes) {
      expect(mesh.userData.noStencilCap).not.toBe(true);
    }
  });

  it('InstancedMesh 3종(나사 polishedSteel, 보석 스톤 ruby, 샤통 polishedGold)이 포함된다', () => {
    const steelTarget = findTarget(targets, mats.polishedSteel);
    const rubyTarget = findTarget(targets, mats.ruby);
    const goldTarget = findTarget(targets, mats.polishedGold);
    expect(steelTarget).toBeDefined();
    expect(rubyTarget).toBeDefined();
    expect(goldTarget).toBeDefined();

    const hasInstanced = (t: StencilCapTarget | undefined, expectedCount: number): void => {
      const found = t!.meshes.find((m) => (m as THREE.InstancedMesh).isInstancedMesh);
      expect(found).toBeDefined();
      expect((found as THREE.InstancedMesh).count).toBe(expectedCount);
    };
    hasInstanced(steelTarget, 81); // 고정 나사
    hasInstanced(rubyTarget, 158); // 보석 스톤
    hasInstanced(goldTarget, 158); // 샤통(보석과 같은 개수)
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
});
