// 부품 지오메트리를 적분해 질량·관성을 구한다 — 토크·에너지 수지 계산의 재료
import * as THREE from 'three';
import type { WatchMaterials } from '../../src/scene/materials';

/** 재질별 밀도(g/mm³). 화면 재질 이름이 가리키는 실물 재료의 값이다. */
export function densities(mats: WatchMaterials): Map<THREE.Material, number> {
  const steel = 7.8e-3;
  const brass = 8.5e-3;
  const aluminium = 2.7e-3;
  const gold18k = 15.4e-3;
  return new Map<THREE.Material, number>([
    [mats.wheel, brass], [mats.plate, brass], [mats.bridge, brass],
    [mats.steelWheel, steel], [mats.ratchet, steel], [mats.pinion, steel], [mats.leverSteel, steel],
    [mats.polishedSteel, steel], [mats.springSteel, steel], [mats.mainspring, steel], [mats.gong, steel], [mats.bluedSteel, steel],
    [mats.polishedGold, gold18k], [mats.whiteGold, gold18k],
    [mats.calendarDisc, aluminium], [mats.cage, aluminium],
    [mats.ruby, 4.0e-3], [mats.silicon, 2.33e-3], [mats.diamond, 3.5e-3],
  ]);
}

/** ∫(x, y, z, 1)ᵀ(x, y, z, 1) dV — 부피, 1차·2차 모멘트를 담은 대칭 4×4 행렬(행 우선). */
type Moments = Float64Array;
const cache = new WeakMap<THREE.BufferGeometry, Moments>();

function moments(geometry: THREE.BufferGeometry): Moments {
  const known = cache.get(geometry);
  if (known) return known;
  const pos = geometry.getAttribute('position');
  const index = geometry.index;
  const count = index ? index.count : pos.count;
  const S = new Float64Array(16);
  const v = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  for (let i = 0; i < count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const j = index ? index.getX(i + k) : i + k;
      v[k][0] = pos.getX(j); v[k][1] = pos.getY(j); v[k][2] = pos.getZ(j);
    }
    const [a, b, c] = v;
    // 원점과 삼각형이 이루는 사면체의 부호 있는 부피
    const vol = (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (let r = 0; r < 3; r++) {
      const sr = a[r] + b[r] + c[r];
      for (let q = 0; q < 3; q++) {
        S[r * 4 + q] += (vol / 20) * (a[r] * a[q] + b[r] * b[q] + c[r] * c[q] + sr * (a[q] + b[q] + c[q]));
      }
      S[r * 4 + 3] += (vol / 4) * sr;
      S[12 + r] += (vol / 4) * sr;
    }
    S[15] += vol;
  }
  if (S[15] < 0) for (let i = 0; i < 16; i++) S[i] = -S[i];
  cache.set(geometry, S);
  return S;
}

/** 움직이지 않거나 따로 진동하는 가지를 뺄 때 쓴다. */
type Skip = (o: THREE.Object3D) => boolean;

/** 메시 하나(인스턴스는 하나씩)의 월드 행렬들. */
function placements(mesh: THREE.Mesh): THREE.Matrix4[] {
  if (!(mesh as THREE.InstancedMesh).isInstancedMesh) return [mesh.matrixWorld.clone()];
  const inst = mesh as THREE.InstancedMesh;
  return Array.from({ length: inst.count }, (_, i) => {
    const m = new THREE.Matrix4();
    inst.getMatrixAt(i, m);
    return m.premultiply(mesh.matrixWorld);
  });
}

function meshesOf(object: THREE.Object3D, skip?: Skip): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D): void => {
    if (skip?.(o)) return;
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
    o.children.forEach(walk);
  };
  walk(object);
  return out;
}

/** 다이얼이 복제해 쓰는 재질(별자리판·캘린더 인쇄 면)은 황동으로 친다. */
function density(mesh: THREE.Mesh, rho: Map<THREE.Material, number>): number {
  return rho.get(mesh.material as THREE.Material) ?? 8.5e-3;
}

/**
 * 기구가 매개변수 q를 따라 움직일 때의 관성(g·mm², q가 rad일 때): Σ ∫ρ|∂x/∂q|² dV. 운동에너지 = ½·J·(dq/dt)²다.
 * pose(q)가 물체들을 그 자세로 놓고, q0에서 q1까지의 변위로 미분을 대신한다. 여러 축이 겹쳐 도는 케이지도 잇수비가
 * 자세에 들어 있으므로 그대로 구해진다. 움직이지 않은 메시는 재질을 묻지 않는다.
 */
export function reducedInertia(
  object: THREE.Object3D, rho: Map<THREE.Material, number>, pose: (q: number) => void, q0: number, q1: number, skip?: Skip,
): number {
  const list = meshesOf(object, skip);
  const at = (q: number): THREE.Matrix4[][] => {
    pose(q);
    object.updateWorldMatrix(true, true);
    return list.map(placements);
  };
  const [before, after] = [at(q0), at(q1)];
  let J = 0;
  list.forEach((mesh, i) => before[i].forEach((A, n) => {
    const [a, b] = [A.elements, after[i][n].elements];
    if (a.every((x, k) => Math.abs(x - b[k]) < 1e-12)) return;
    const S = moments(mesh.geometry);
    // D = ΔM/Δq (3×4, 행 우선). J = ρ·|det M|·tr(D S Dᵀ)
    let sum = 0;
    for (let r = 0; r < 3; r++) {
      const d = [0, 1, 2, 3].map((c) => (b[c * 4 + r] - a[c * 4 + r]) / (q1 - q0));
      for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) sum += d[p] * S[p * 4 + q] * d[q];
    }
    J += density(mesh, rho) * Math.abs(A.determinant()) * sum;
  }));
  return J;
}

/**
 * 같은 움직임에서 피벗 마찰이 q 쪽에서 요구하는 토크(N·mm). 부품마다 무게 × arm(마찰 계수 × 피벗 반지름, mm)만큼
 * 버티고, 빨리 도는 부품일수록 그 비만큼 크게 돌아온다.
 */
export function frictionLoad(
  object: THREE.Object3D, rho: Map<THREE.Material, number>, pose: (q: number) => void, q0: number, q1: number, arm: number, skip?: Skip,
): number {
  const list = meshesOf(object, skip).filter((m) => !(m as THREE.InstancedMesh).isInstancedMesh);
  const at = (q: number): THREE.Matrix4[] => {
    pose(q);
    object.updateWorldMatrix(true, true);
    return list.map((m) => new THREE.Matrix4().extractRotation(m.matrixWorld));
  };
  const [before, after] = [at(q0), at(q1)];
  return list.reduce((sum, mesh, i) => {
    const e = after[i].multiply(before[i].transpose()).elements;
    const turned = Math.acos(THREE.MathUtils.clamp((e[0] + e[5] + e[10] - 1) / 2, -1, 1));
    if (turned < 1e-7) return sum;
    const mass = density(mesh, rho) * moments(mesh.geometry)[15] * Math.abs(mesh.matrixWorld.determinant());
    return sum + mass * 9.81e-3 * arm * (turned / (q1 - q0));
  }, 0);
}
