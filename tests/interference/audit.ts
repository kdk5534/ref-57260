// 물리 부품(메시 1개·인스턴스 1개) 단위로 모든 쌍의 부피 관통을 찾고 깊이·위치를 재는 간섭 감사 코어(테스트 전용)
import * as THREE from 'three';
import type { MovementHandle, PartEntry } from '../../src/movement/assembly';
import type { HardwareItem, HardwareKind } from '../../src/movement/hardware';
import { MeshIndex, meshIndexOf, trianglesCross } from './meshIndex';

export type GroupId = PartEntry['groupId'];

/** 이보다 얕은 관통(mm)은 맞닿음·끼움·부동소수 오차로 보고 세지 않는다. 근거는 context-notes.md Q8a 절. */
export const PENETRATION_TOLERANCE = 0.01;
/** 횡단 교차 판정: 삼각형이 상대 평면의 양쪽으로 이 거리(mm)보다 더 걸쳐야 교차로 본다(맞닿은 같은 평면 면 제외). */
export const CROSS_TOLERANCE = 1e-4;
/** 깊이 추정의 절대 오차 한계(mm). 보고값 ≤ 참값 ≤ 보고값 × (1 + DEPTH_RELATIVE) + DEPTH_EPSILON. */
export const DEPTH_EPSILON = 0.002;
export const DEPTH_RELATIVE = 0.05;
/** 삼각형 안의 아무 점에서 가장 가까운 꼭짓점까지 거리의 상한 / 가장 긴 변(정삼각형의 외접원 반지름 = 변/√3). */
const TRIANGLE_REACH = 1 / Math.sqrt(3);
/** 깊이 가지치기에서 삼각형을 이분하는 최대 단계. */
const MAX_LEVEL = 48;

/** 감사 대상 물리 부품 1개(일반 Mesh 1개 또는 InstancedMesh 인스턴스 1개). */
export interface SolidMeta {
  /** 안정된 id. 하드웨어는 `hw:종류[.나사 크기]@owner#순번`, 메시는 `PartEntry id[/이름 또는 자식 경로][#순번]`. */
  id: string;
  group: GroupId;
  /** 메시는 가장 가까운 조상 PartEntry, 하드웨어는 owner. */
  part: PartEntry;
  kind: 'mesh' | HardwareKind;
  hardware?: HardwareItem;
  mesh: THREE.Mesh;
  /** InstancedMesh의 인스턴스 번호. 일반 메시는 -1. */
  instance: number;
}

const tmpMatrix = new THREE.Matrix4();
const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();

/** 한 자세에서의 물리 부품. 색인은 지오메트리 로컬이고 matrix가 로컬 → 월드다. */
export class Solid {
  index!: MeshIndex;
  /** 지오메트리 로컬 → 월드 실제 배치(균등하지 않은 스케일 포함). 강체 동행 판정이 쓴다. */
  readonly placement = new THREE.Matrix4();
  /** 색인 좌표 → 월드(구운 색인이면 단위 행렬). */
  readonly matrix = new THREE.Matrix4();
  readonly inverse = new THREE.Matrix4();
  /** 로컬 → 월드 균등 스케일. */
  scale = 1;
  /** 월드 AABB(min xyz, max xyz). */
  readonly box = new Float64Array(6);
  /** 균등하지 않은 스케일이라 월드 좌표로 구운 색인을 쓰는지. */
  baked = false;
  private key = '';

  constructor(readonly meta: SolidMeta) {}

  get id(): string {
    return this.meta.id;
  }

  get watertight(): boolean {
    return this.index.watertight;
  }

  /** 마지막 update 때의 자세 열쇠(월드 행렬 + 정점 버전). 두 자세에서 같으면 이 부품은 움직이지 않았다. */
  get stateKey(): string {
    return this.key;
  }

  /** 현재 씬 상태(matrixWorld·인스턴스 행렬·정점)로 행렬과 상자를 다시 잡는다. 바뀌었으면 true. */
  update(): boolean {
    const { mesh, instance } = this.meta;
    tmpMatrix.copy(mesh.matrixWorld);
    if (instance >= 0) {
      const local = new THREE.Matrix4();
      (mesh as THREE.InstancedMesh).getMatrixAt(instance, local);
      tmpMatrix.multiply(local);
    }
    const version = (mesh.geometry.getAttribute('position') as THREE.BufferAttribute).version;
    const key = `${tmpMatrix.elements.map((v) => v.toFixed(9)).join(',')}|${version}`;
    if (key === this.key) return false;
    this.key = key;
    this.placement.copy(tmpMatrix);
    tmpMatrix.decompose(tmpPos, tmpQuat, tmpScale);
    // 인스턴스 행렬은 float32라 회전만 있어도 축 길이가 1e-8쯤 어긋난다. 1e-6 안이면 균등으로 본다(50mm에서 5e-5mm).
    const uniform = Math.abs(tmpScale.x - tmpScale.y) < 1e-6 * tmpScale.x && Math.abs(tmpScale.y - tmpScale.z) < 1e-6 * tmpScale.x
      && tmpScale.x > 0;
    if (uniform) {
      this.index = meshIndexOf(mesh.geometry);
      this.matrix.copy(tmpMatrix);
      this.scale = tmpScale.x;
      this.baked = false;
    } else {
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(tmpMatrix);
      this.index = new MeshIndex(geo);
      this.matrix.identity();
      this.scale = 1;
      this.baked = true;
    }
    this.inverse.copy(this.matrix).invert();
    const lb = this.index.box;
    this.box.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    for (let c = 0; c < 8; c++) {
      tmpPos.set(lb[c & 1 ? 3 : 0], lb[c & 2 ? 4 : 1], lb[c & 4 ? 5 : 2]).applyMatrix4(this.matrix);
      this.box[0] = Math.min(this.box[0], tmpPos.x); this.box[3] = Math.max(this.box[3], tmpPos.x);
      this.box[1] = Math.min(this.box[1], tmpPos.y); this.box[4] = Math.max(this.box[4], tmpPos.y);
      this.box[2] = Math.min(this.box[2], tmpPos.z); this.box[5] = Math.max(this.box[5], tmpPos.z);
    }
    return true;
  }

  /** 월드 점의 부호 거리(mm, 안이 양수). */
  signedDistance(x: number, y: number, z: number): number {
    const e = this.inverse.elements;
    const lx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const ly = e[1] * x + e[5] * y + e[9] * z + e[13];
    const lz = e[2] * x + e[6] * y + e[10] * z + e[14];
    return this.index.signedDistance(lx, ly, lz) * this.scale;
  }

  /** 월드 점에서 이 부품의 삼각형 t까지 거리(mm). */
  triangleDistance(t: number, x: number, y: number, z: number): number {
    const e = this.inverse.elements;
    const lx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const ly = e[1] * x + e[5] * y + e[9] * z + e[13];
    const lz = e[2] * x + e[6] * y + e[10] * z + e[14];
    return this.index.triangleDistance(t, lx, ly, lz) * this.scale;
  }

  /** 월드 상자와 겹치는 삼각형 번호(로컬로 옮긴 상자의 AABB로 질의하므로 조금 넉넉하다). */
  trianglesIn(box: ArrayLike<number>): number[] {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let c = 0; c < 8; c++) {
      tmpPos.set(box[c & 1 ? 3 : 0], box[c & 2 ? 4 : 1], box[c & 4 ? 5 : 2]).applyMatrix4(this.inverse);
      x0 = Math.min(x0, tmpPos.x); x1 = Math.max(x1, tmpPos.x);
      y0 = Math.min(y0, tmpPos.y); y1 = Math.max(y1, tmpPos.y);
      z0 = Math.min(z0, tmpPos.z); z1 = Math.max(z1, tmpPos.z);
    }
    const out: number[] = [];
    this.index.queryBox(x0, y0, z0, x1, y1, z1, out);
    return out;
  }

  /** 로컬 정점 v의 월드 좌표를 out[o..o+3)에. */
  worldVertex(v: number, out: Float64Array, o = 0): void {
    const p = this.index.pos;
    const e = this.matrix.elements;
    const x = p[3 * v], y = p[3 * v + 1], z = p[3 * v + 2];
    out[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
}

/**
 * 무브먼트·케이스의 물리 부품을 모은다(tests/partCount.test.ts와 같은 단위: visualHelper 제외, Mesh = 1,
 * InstancedMesh = 인스턴스 수). id는 같은 코드에서 같은 값이 나오도록 트리 순서와 레지스트리 순서에서 만든다.
 */
export function collectSolids(movement: Pick<MovementHandle, 'group' | 'caseGroup' | 'parts' | 'hardware'>): Solid[] {
  const partOf = new Map<THREE.Object3D, PartEntry>(movement.parts.map((p) => [p.object, p]));
  const itemsByMesh = new Map<THREE.Object3D, HardwareItem[]>();
  for (const item of movement.hardware.items) {
    const list = itemsByMesh.get(item.mesh) ?? [];
    list[item.index] = item;
    itemsByMesh.set(item.mesh, list);
  }
  const batchGroup = new Map<THREE.Object3D, GroupId>(movement.hardware.batches.map((b) => [b.mesh, b.groupId]));
  // 하드웨어 순번: 레지스트리 항목 순서에서 (종류, 나사 크기, owner)마다 0부터.
  const hwId = new Map<HardwareItem, string>();
  const hwCount = new Map<string, number>();
  for (const item of movement.hardware.items) {
    const base = `hw:${item.kind}${item.screwSize ? `.${item.screwSize}` : ''}@${item.owner.id}`;
    const k = hwCount.get(base) ?? 0;
    hwCount.set(base, k + 1);
    hwId.set(item, `${base}#${k}`);
  }

  const metas: SolidMeta[] = [];
  const named = new Map<string, SolidMeta[]>();
  for (const root of [movement.group, movement.caseGroup]) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.visualHelper) return;
      const items = itemsByMesh.get(o);
      if (items) {
        const groupId = batchGroup.get(o)!;
        items.forEach((item, instance) => metas.push({
          id: hwId.get(item)!, group: groupId, part: item.owner, kind: item.kind, hardware: item, mesh, instance,
        }));
        return;
      }
      let part: PartEntry | undefined;
      const path: number[] = [];
      for (let a: THREE.Object3D | null = o; a && !part; a = a.parent) {
        part = partOf.get(a);
        if (!part && a.parent) path.unshift(a.parent.children.indexOf(a));
      }
      if (!part) throw new Error(`부품에 속하지 않는 메시: ${mesh.name || mesh.uuid}`);
      const base = mesh === part.object ? part.id : `${part.id}/${mesh.name || path.join('.')}`;
      const count = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1;
      for (let i = 0; i < count; i++) {
        const meta: SolidMeta = {
          id: count > 1 ? `${base}#${i}` : base, group: part.groupId, part, kind: 'mesh', mesh,
          instance: (mesh as THREE.InstancedMesh).isInstancedMesh ? i : -1,
        };
        metas.push(meta);
        if (count === 1) {
          const list = named.get(base) ?? [];
          list.push(meta);
          named.set(base, list);
        }
      }
    });
  }
  // 같은 부품 안에서 이름이 겹치는 메시(크로스 2장 등)는 트리 순서로 #순번을 붙인다.
  for (const list of named.values()) if (list.length > 1) list.forEach((m, i) => { m.id = `${m.id}#${i}`; });
  const ids = new Set<string>();
  for (const m of metas) {
    if (ids.has(m.id)) throw new Error(`물리 부품 id가 겹친다: ${m.id}`);
    ids.add(m.id);
  }
  return metas.map((m) => new Solid(m));
}

/** 씬의 월드 행렬을 갱신하고 모든 부품의 자세를 다시 잡는다. 자세가 바뀐 부품을 돌려준다. */
export function updateSolids(roots: readonly THREE.Object3D[], solids: readonly Solid[]): Set<Solid> {
  for (const root of roots) root.updateMatrixWorld(true);
  const moved = new Set<Solid>();
  for (const s of solids) if (s.update()) moved.add(s);
  return moved;
}

/** 한 쌍의 관통. a.id < b.id. */
export interface Penetration {
  a: Solid;
  b: Solid;
  /** 관통 깊이 추정(mm) = max(depthAB, depthBA). 둘 다 잴 수 없으면(양쪽 다 열린 메시) NaN. */
  depth: number;
  /** a의 표면이 b 살 속으로 들어간 최대 거리(b가 열린 메시면 NaN). */
  depthAB: number;
  depthBA: number;
  /** 가장 깊은 표면 점(월드). */
  point: [number, number, number];
  /** 두 표면이 가로지르는지. false면 한쪽이 통째로 묻혔거나(contained) 모서리가 상대 면 위에 놓인 퇴화 겹침이다. */
  crossing: boolean;
  /** 통째로 묻힌 쪽. */
  contained: 'a' | 'b' | null;
  /** 한쪽이라도 워터타이트가 아니라 안팎 판정을 다 할 수 없었는지. */
  surfaceOnly: boolean;
}

export interface AuditOptions {
  tolerance?: number;
  /** 이 쌍만 본다. */
  pairFilter?: (a: Solid, b: Solid) => boolean;
  /** 이 부품 가운데 하나라도 낀 쌍만 본다(움직인 부품만 다시 볼 때). */
  only?: ReadonlySet<Solid>;
  /** 단계별 후보 수를 셀 통계. */
  stats?: AuditStats;
  /** 주면 표면은 가로지르지만 허용 오차 이하로 얕은 쌍을 여기에 모은다. */
  shallow?: Penetration[];
}

export interface AuditStats {
  broadPairs: number;
  nearPairs: number;
  crossingPairs: number;
  containedPairs: number;
  /** 가로지르지도 묻히지도 않았는데 겹친 퇴화 겹침 쌍. */
  degeneratePairs: number;
  shallowPairs: number;
  sdEvaluations: number;
}

export function emptyStats(): AuditStats {
  return { broadPairs: 0, nearPairs: 0, crossingPairs: 0, containedPairs: 0, degeneratePairs: 0, shallowPairs: 0, sdEvaluations: 0 };
}

const triA = new Float64Array(9);
const triB = new Float64Array(9);

/** 넓은 단계: 월드 AABB가 겹치는 쌍(x 정렬 스윕). 순서는 결정적이다. */
export function broadPhase(solids: readonly Solid[], opts: AuditOptions = {}): Array<[Solid, Solid]> {
  const sorted = [...solids].sort((p, q) => p.box[0] - q.box[0] || (p.id < q.id ? -1 : 1));
  const out: Array<[Solid, Solid]> = [];
  const eps = CROSS_TOLERANCE;
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (b.box[0] > a.box[3] + eps) break;
      if (b.box[1] > a.box[4] + eps || a.box[1] > b.box[4] + eps) continue;
      if (b.box[2] > a.box[5] + eps || a.box[2] > b.box[5] + eps) continue;
      if (opts.only && !opts.only.has(a) && !opts.only.has(b)) continue;
      const [p, q] = a.id < b.id ? [a, b] : [b, a];
      if (opts.pairFilter && !opts.pairFilter(p, q)) continue;
      out.push([p, q]);
    }
  }
  return out;
}

/** 모든 쌍을 감사해 허용 오차보다 깊은 관통을 깊이 내림차순으로 돌려준다. */
export function auditSolids(solids: readonly Solid[], opts: AuditOptions = {}): Penetration[] {
  const tol = opts.tolerance ?? PENETRATION_TOLERANCE;
  const stats = opts.stats ?? emptyStats();
  const out: Penetration[] = [];
  for (const [a, b] of broadPhase(solids, opts)) {
    stats.broadPairs++;
    const p = measure(a, b, tol, stats);
    if (!p) continue;
    if (!Number.isNaN(p.depth) && p.depth <= tol) opts.shallow?.push(p);
    else out.push(p);
  }
  return sortPenetrations(out);
}

export function sortPenetrations(list: Penetration[]): Penetration[] {
  return list.sort((p, q) => (Number.isNaN(q.depth) ? Infinity : q.depth) - (Number.isNaN(p.depth) ? Infinity : p.depth)
    || (p.a.id + p.b.id < q.a.id + q.b.id ? -1 : 1));
}

/** 두 월드 상자의 교집합(비면 null). */
function overlapBox(a: Float64Array, b: Float64Array, pad: number): Float64Array | null {
  const o = new Float64Array(6);
  for (let k = 0; k < 3; k++) {
    o[k] = Math.max(a[k], b[k]) - pad;
    o[3 + k] = Math.min(a[3 + k], b[3 + k]) + pad;
    if (o[k] > o[3 + k]) return null;
  }
  return o;
}

function boxInside(inner: Float64Array, outer: Float64Array, pad: number): boolean {
  for (let k = 0; k < 3; k++) if (inner[k] < outer[k] - pad || inner[3 + k] > outer[3 + k] + pad) return false;
  return true;
}

/**
 * a의 표면과 b의 표면이 가로지르는 삼각형(a 로컬 좌표에서 판정). 가로지르는 삼각형이 없는 삼각형은 상대 살 속에
 * 통째로 있거나 통째로 밖에 있다(맞닿음 포함). nearA·nearB는 상대 삼각형과 상자가 겹친 삼각형(맞닿음 후보)이다.
 */
export function crossingTriangles(
  a: Solid, candA: readonly number[], b: Solid, candB: readonly number[],
): { a: Set<number>; b: Set<number>; nearA: Set<number>; nearB: Set<number> } {
  const out = { a: new Set<number>(), b: new Set<number>(), nearA: new Set<number>(), nearB: new Set<number>() };
  if (candA.length === 0 || candB.length === 0) return out;
  const toA = new THREE.Matrix4().multiplyMatrices(a.inverse, b.matrix);
  const e = toA.elements;
  const tol = CROSS_TOLERANCE / a.scale;
  const hits: number[] = [];
  for (const tb of candB) {
    b.index.triangle(tb, triB);
    for (let k = 0; k < 3; k++) {
      const x = triB[3 * k], y = triB[3 * k + 1], z = triB[3 * k + 2];
      triB[3 * k] = e[0] * x + e[4] * y + e[8] * z + e[12];
      triB[3 * k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      triB[3 * k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    hits.length = 0;
    a.index.queryBox(
      Math.min(triB[0], triB[3], triB[6]) - tol, Math.min(triB[1], triB[4], triB[7]) - tol, Math.min(triB[2], triB[5], triB[8]) - tol,
      Math.max(triB[0], triB[3], triB[6]) + tol, Math.max(triB[1], triB[4], triB[7]) + tol, Math.max(triB[2], triB[5], triB[8]) + tol,
      hits,
    );
    if (hits.length > 0) out.nearB.add(tb);
    for (const ta of hits) {
      out.nearA.add(ta);
      if (out.a.has(ta) && out.b.has(tb)) continue;
      a.index.triangle(ta, triA);
      if (trianglesCross(triA, triB, tol)) {
        out.a.add(ta);
        out.b.add(tb);
      }
    }
  }
  return out;
}

/** 꼭짓점 몇 개로 inner가 outer 속에 통째로 들어 있는지 본다(표면이 가로지르지 않을 때만 유효). */
function containedIn(inner: Solid, outer: Solid, stats: AuditStats): boolean {
  if (!outer.watertight) return false;
  const p = new Float64Array(3);
  const n = inner.index.vertexCount;
  const step = Math.max(1, Math.floor(n / 16));
  for (let v = 0; v < n; v += step) {
    inner.worldVertex(v, p);
    stats.sdEvaluations++;
    const s = outer.signedDistance(p[0], p[1], p[2]);
    if (s > CROSS_TOLERANCE) return true;
    if (s < -CROSS_TOLERANCE) return false;
  }
  return false;
}

/** 한 쌍의 관통(허용 오차 이하이거나 없으면 null). */
export function penetration(a: Solid, b: Solid, tol = PENETRATION_TOLERANCE, stats: AuditStats = emptyStats()): Penetration | null {
  const p = measure(a, b, tol, stats);
  if (!p || (!Number.isNaN(p.depth) && p.depth <= tol)) return null;
  return p;
}

/** 표면이 가로지르거나, 한쪽이 묻혔거나, 퇴화 겹침인 쌍의 관통을 잰다(허용 오차 이하도 돌려준다). 겹침이 없으면 null. */
export function measure(a: Solid, b: Solid, tol = PENETRATION_TOLERANCE, stats: AuditStats = emptyStats()): Penetration | null {
  const ov = overlapBox(a.box, b.box, CROSS_TOLERANCE);
  if (!ov) return null;
  const candA = a.trianglesIn(ov);
  const candB = b.trianglesIn(ov);
  if (candA.length > 0 && candB.length > 0) stats.nearPairs++;
  const cross = crossingTriangles(a, candA, b, candB);
  const crossing = cross.a.size > 0;
  let contained: 'a' | 'b' | null = null;
  if (crossing) stats.crossingPairs++;
  else {
    if (boxInside(a.box, b.box, CROSS_TOLERANCE) && containedIn(a, b, stats)) contained = 'a';
    else if (boxInside(b.box, a.box, CROSS_TOLERANCE) && containedIn(b, a, stats)) contained = 'b';
    if (contained) stats.containedPairs++;
  }
  let ab: DeepestPoint | null;
  let ba: DeepestPoint | null;
  if (crossing || contained) {
    ab = b.watertight ? deepestInside(a, candA, cross.a, b, tol, stats) : null;
    ba = a.watertight ? deepestInside(b, candB, cross.b, a, tol, stats) : null;
  } else {
    // 가로지르지도 묻히지도 않았으면 맞닿음이거나, 모서리·면이 상대 표면 위에 놓여 횡단 교차 없이 겹친 퇴화 겹침이다.
    // 퇴화 겹침이면 상대 표면에 닿은 삼각형(상대 삼각형과 상자가 겹친 것) 가운데 꼭짓점이나 표본점이 상대 속인 것이 있다.
    // 그 증거(깊이 > CROSS_TOLERANCE)가 있을 때만 후보 전체로 다시 잰다. 증거가 없으면 맞닿음이라 버린다.
    const nearA = candA.filter((t) => cross.nearA.has(t));
    const nearB = candB.filter((t) => cross.nearB.has(t));
    const hintAB = b.watertight && nearA.length > 0 ? deepestInside(a, nearA, cross.a, b, tol, stats) : null;
    const hintBA = a.watertight && nearB.length > 0 ? deepestInside(b, nearB, cross.b, a, tol, stats) : null;
    if (!((hintAB?.depth ?? 0) > CROSS_TOLERANCE || (hintBA?.depth ?? 0) > CROSS_TOLERANCE)) return null;
    stats.degeneratePairs++;
    ab = b.watertight ? deepestInside(a, candA, cross.a, b, tol, stats) : null;
    ba = a.watertight ? deepestInside(b, candB, cross.b, a, tol, stats) : null;
  }
  const depthAB = ab ? ab.depth : NaN;
  const depthBA = ba ? ba.depth : NaN;
  const surfaceOnly = !a.watertight || !b.watertight;
  let depth: number;
  let point: [number, number, number];
  if (ab && (!ba || ab.depth >= ba.depth)) {
    depth = ab.depth;
    point = ab.point;
  } else if (ba) {
    depth = ba.depth;
    point = ba.point;
  } else {
    depth = NaN;
    point = [(ov[0] + ov[3]) / 2, (ov[1] + ov[4]) / 2, (ov[2] + ov[5]) / 2];
  }
  if (!Number.isNaN(depth) && depth <= tol) stats.shallowPairs++;
  return { a, b, depth, depthAB, depthBA, point, crossing, contained, surfaceOnly };
}

/**
 * 두 부품의 겹친 살(서로 tol보다 깊이 들어간 부분) 위에서 볼록 함수 objective(월드 좌표, mm)의 최댓값.
 * 겹친 살의 경계는 "a 표면 중 b 속" ∪ "b 표면 중 a 속"이라 볼록 함수의 최댓값은 이 둘 위에서 난다.
 * 겹침이 없으면 −Infinity. 열린 메시가 끼면 그 쪽 안팎을 모르므로 NaN.
 */
export function overlapMax(
  a: Solid, b: Solid, objective: (x: number, y: number, z: number) => number, tol = PENETRATION_TOLERANCE,
  stats: AuditStats = emptyStats(),
): number {
  if (!a.watertight || !b.watertight) return NaN;
  const ov = overlapBox(a.box, b.box, CROSS_TOLERANCE);
  if (!ov) return -Infinity;
  const candA = a.trianglesIn(ov);
  const candB = b.trianglesIn(ov);
  const cross = crossingTriangles(a, candA, b, candB);
  return Math.max(
    maximizeOverSurface(a, candA, cross.a, b, tol, objective, stats).value,
    maximizeOverSurface(b, candB, cross.b, a, tol, objective, stats).value,
  );
}

export interface DeepestPoint {
  depth: number;
  point: [number, number, number];
}

/**
 * from의 표면(삼각형 tris) 위 점 가운데 into 살 속으로 가장 깊이 들어간 점(objective 없이 부른 maximizeOverSurface).
 * 돌려준 깊이 d는 표본 최댓값이고, 참값은 d 이상 max(d × (1 + DEPTH_RELATIVE) + DEPTH_EPSILON, tol) 이하다.
 */
export function deepestInside(
  from: Solid, tris: readonly number[], crossing: ReadonlySet<number>, into: Solid, tol: number, stats: AuditStats,
): DeepestPoint {
  const r = maximizeOverSurface(from, tris, crossing, into, tol, null, stats);
  return { depth: Math.max(r.value, 0), point: r.point };
}

/** 한 꼭짓점 기록: 좌표, 부호 거리 s, 최근접 면 f(면 안쪽이 아니면 −1), 목적값 g. */
interface Rec { x: number; y: number; z: number; s: number; f: number; g: number }
/** 가지 하나: 삼각형 세 꼭짓점, 단계, 상한. */
interface Node { v0: Rec; v1: Rec; v2: Rec; level: number; key: number }

/** 키가 큰 것부터 꺼내는 이진 힙. */
class MaxHeap {
  private items: Node[] = [];
  get size(): number {
    return this.items.length;
  }
  push(n: Node): void {
    const a = this.items;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].key >= n.key) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = n;
  }
  pop(): Node {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= a.length) break;
        const c = l + 1 < a.length && a[l + 1].key > a[l].key ? l + 1 : l;
        if (a[c].key <= last.key) break;
        a[i] = a[c];
        i = c;
      }
      a[i] = last;
    }
    return top;
  }
}

/**
 * from의 표면(삼각형 tris) 위에서 into 살 속으로 tol보다 깊이 들어간 점 가운데 목적값이 가장 큰 점을 찾는 분기 한정.
 * - objective가 null이면 목적값 = 부호 거리(곧 최대 관통 깊이).
 * - objective가 있으면 그 선형 함수(월드 좌표)의 최댓값. tol보다 깊이 들어간 점이 없으면 −Infinity.
 * 씨앗: into 표면을 가로지르는 삼각형(crossing)과 꼭짓점 하나라도 into 속(CROSS_TOLERANCE 넘게)인 삼각형을 본다. 나머지는
 * 가로지르지 않으면서 꼭짓점이 모두 밖이니 통째로 밖이다. 단, 꼭짓점이 상대 표면 위에 놓인 삼각형은 모서리가 상대 면 위에
 * 놓여 횡단 교차가 안 잡히는 퇴화 겹침(예: 옆면이 같은 평면인 두 상자, 위아래 면이 판과 같은 높이인 압입 핀)일 수 있어
 * 무게중심과 세 변 중점 가운데 하나라도 속이면 씨앗에 넣는다(맞닿음은 대개 여기서 걸러진다. 표본 넷이 모두 맞닿은 면에
 * 떨어지는 퇴화 겹침은 놓칠 수 있다).
 * 상한: 부호 거리는 1-립시츠라 삼각형 위 최댓값 ≤ 꼭짓점 최댓값 + TRIANGLE_REACH × 가장 긴 변이다. 여기에 볼록 상한을
 * 겹친다: into의 아무 삼각형 F에 대해 부호 거리 ≤ F까지 거리이고 F까지 거리는 볼록이라 삼각형 위 최댓값이 꼭짓점에서 난다.
 * F는 세 꼭짓점의 최근접 삼각형들 가운데 고른다(같은 평면에 맞닿은 면은 상한이 0이 되어 바로 잘린다). 목적값이 있으면 그 볼록
 * 함수의 꼭짓점 최댓값이 상한이다.
 * 상한이 큰 가지부터 꺼내고(최선 우선), 가장 긴 변을 반으로 가르는 이분할로 내려간다.
 */
export function maximizeOverSurface(
  from: Solid, tris: readonly number[], crossing: ReadonlySet<number>, into: Solid, tol: number,
  objective: ((x: number, y: number, z: number) => number) | null, stats: AuditStats,
): { value: number; point: [number, number, number] } {
  let best = -Infinity;
  let bx = NaN, by = NaN, bz = NaN;
  const rec = (x: number, y: number, z: number): Rec => {
    stats.sdEvaluations++;
    const s = into.signedDistance(x, y, z);
    const f = into.index.lastTri;
    const g = objective ? objective(x, y, z) : s;
    if (g > best && (objective ? s > tol : true)) {
      best = g;
      bx = x; by = y; bz = z;
    }
    return { x, y, z, s, f, g };
  };
  // 꼭짓점 v에서 삼각형 f까지 거리(v의 최근접 삼각형이면 |s|).
  const faceDist = (v: Rec, f: number): number => (v.f === f ? Math.abs(v.s) : into.triangleDistance(f, v.x, v.y, v.z));
  const sdBoundOf = (n: Node, longest: number): number => {
    const { v0, v1, v2 } = n;
    let b = Math.max(v0.s, v1.s, v2.s) + TRIANGLE_REACH * longest;
    // 볼록 상한: 아무 삼각형 F에 대해 부호 거리 ≤ F까지 거리 ≤ 세 꼭짓점에서 F까지 거리의 최댓값.
    if (b > tol) {
      for (const f of [v0.f, v1.f, v2.f]) {
        if (f < 0) continue;
        b = Math.min(b, Math.max(faceDist(v0, f), faceDist(v1, f), faceDist(v2, f)));
      }
    }
    return b;
  };
  const longestOf = (n: Node): number => Math.max(dist(n.v0, n.v1), dist(n.v1, n.v2), dist(n.v2, n.v0));
  const keyOf = (n: Node): number => (objective ? Math.max(n.v0.g, n.v1.g, n.v2.g) : sdBoundOf(n, longestOf(n)));

  const cache = new Map<number, Rec>();
  const w = new Float64Array(3);
  const vertex = (vi: number): Rec => {
    let r = cache.get(vi);
    if (!r) {
      from.worldVertex(vi, w);
      r = rec(w[0], w[1], w[2]);
      cache.set(vi, r);
    }
    return r;
  };
  const heap = new MaxHeap();
  for (const t of tris) {
    const tri = from.index.tri;
    const v0 = vertex(tri[3 * t]), v1 = vertex(tri[3 * t + 1]), v2 = vertex(tri[3 * t + 2]);
    if (!crossing.has(t) && !(v0.s > CROSS_TOLERANCE || v1.s > CROSS_TOLERANCE || v2.s > CROSS_TOLERANCE)) {
      // 세 꼭짓점이 모두 상대 표면 위에 놓인 삼각형만 무게중심과 세 변 중점으로 퇴화 겹침을 찾는다. 꼭짓점 하나라도 밖이면
      // 속으로 들어가려면 표면을 가로질러야 하므로 퇴화가 겹치지 않는 한 crossing에 이미 들어 있다.
      const touching = (r: Rec): boolean => Math.abs(r.s) <= CROSS_TOLERANCE;
      if (!touching(v0) || !touching(v1) || !touching(v2)) continue;
      const probes = [
        [(v0.x + v1.x + v2.x) / 3, (v0.y + v1.y + v2.y) / 3, (v0.z + v1.z + v2.z) / 3],
        [(v0.x + v1.x) / 2, (v0.y + v1.y) / 2, (v0.z + v1.z) / 2],
        [(v1.x + v2.x) / 2, (v1.y + v2.y) / 2, (v1.z + v2.z) / 2],
        [(v2.x + v0.x) / 2, (v2.y + v0.y) / 2, (v2.z + v0.z) / 2],
      ];
      if (!probes.some(([x, y, z]) => rec(x, y, z).s > CROSS_TOLERANCE)) continue;
    }
    const n: Node = { v0, v1, v2, level: 0, key: 0 };
    n.key = keyOf(n);
    heap.push(n);
  }
  while (heap.size > 0) {
    const n = heap.pop();
    const longest = longestOf(n);
    const sdBound = sdBoundOf(n, longest);
    if (objective) {
      if (sdBound <= tol) continue;
      if (n.key <= best + DEPTH_EPSILON) break;
    } else if (sdBound <= Math.max(best * (1 + DEPTH_RELATIVE) + DEPTH_EPSILON, tol)) {
      // 최선 우선이라 키(= 상한)가 이것보다 작은 나머지도 모두 가지치기된다.
      break;
    }
    if (n.level >= MAX_LEVEL || longest < 1e-5) continue;
    // 가장 긴 변을 반으로 가른다.
    const { v0, v1, v2 } = n;
    const [p, q, r] = dist(v0, v1) === longest ? [v0, v1, v2] : dist(v1, v2) === longest ? [v1, v2, v0] : [v2, v0, v1];
    const m = rec((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
    for (const c of [{ v0: p, v1: m, v2: r }, { v0: m, v1: q, v2: r }]) {
      const child: Node = { ...c, level: n.level + 1, key: 0 };
      child.key = keyOf(child);
      heap.push(child);
    }
  }
  return { value: best, point: [bx, by, bz] };
}

function dist(a: Rec, b: Rec): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
