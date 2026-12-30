// 간섭 감사용 메시 색인: 삼각형 BVH·최근접점·와인딩 수·상자 질의와 삼각형 횡단 교차 판정(테스트 전용)
import * as THREE from 'three';

/** BVH 잎 하나의 최대 삼각형 수. */
const LEAF_SIZE = 4;
/** 워터타이트·껍질 판정에 쓰는 정점 양자화 단위(mm). tests/stencilCap.test.ts의 경계 간선 판정과 같다. */
const SEAM_QUANT = 1e-4;
/** 노드 중심까지 거리가 노드 반지름의 이 배수를 넘으면 와인딩 수를 쌍극자 하나로 근사한다. */
const WINDING_BETA = 4;
/** 근사 와인딩 수가 이 띠(0.5 ± 값) 안이면 정확히 다시 잰다. */
const WINDING_AMBIGUOUS = 0.25;

/** 최근접점이 놓인 자리: 면 안쪽, 모서리, 꼭짓점. */
export const Region = { Face: 0, Edge: 1, Vertex: 2 } as const;
export type Region = (typeof Region)[keyof typeof Region];

export interface ClosestHit {
  /** 거리의 제곱. */
  d2: number;
  tri: number;
  region: Region;
  x: number; y: number; z: number;
}

const FOUR_PI = 4 * Math.PI;

/** 점 p에서 본 삼각형 (a, b, c)의 입체각(바깥 법선 쪽에서 반시계로 감긴 삼각형이면 p가 안쪽일 때 양수). */
function solidAngle(
  ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number,
): number {
  const la = Math.sqrt(ax * ax + ay * ay + az * az);
  const lb = Math.sqrt(bx * bx + by * by + bz * bz);
  const lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
  const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  const den = la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (ax * cx + ay * cy + az * cz) * lb
    + (bx * cx + by * cy + bz * cz) * la;
  return 2 * Math.atan2(det, den);
}

/**
 * 한 지오메트리의 삼각형 색인. 좌표는 지오메트리 로컬이다(인스턴스·부품이 같은 색인을 공유하고 행렬만 다르다).
 * 감김이 법선과 반대인 닫힌 메시(부호 있는 부피 < 0)는 감김을 뒤집어 바깥 법선으로 맞춘다.
 */
export class MeshIndex {
  /** 정점 xyz. */
  readonly pos: Float64Array;
  readonly vertexCount: number;
  /** 삼각형 정점 번호(퇴화 삼각형 제외). */
  readonly tri: Uint32Array;
  readonly triCount: number;
  /** 삼각형 단위 법선. */
  readonly normal: Float64Array;
  /** 1e-4mm 양자화로 이은 경계 간선 수. 0이면 워터타이트다. */
  readonly boundaryEdges: number;
  /** 연결된 닫힌 껍질 수(양자화 정점 기준). */
  readonly shells: number;
  /** 부호 있는 부피(뒤집기 뒤). */
  readonly volume: number;
  /** 감김을 뒤집었는지. */
  readonly flipped: boolean;
  /** 로컬 AABB(min xyz, max xyz). */
  readonly box: Float64Array;

  private readonly nodeBox: Float64Array;
  private readonly nodeLeft: Int32Array;
  private readonly nodeRight: Int32Array;
  private readonly nodeStart: Int32Array;
  private readonly nodeCount: Int32Array;
  private readonly order: Uint32Array;
  private readonly nodeN: Float64Array;
  private readonly nodeC: Float64Array;
  private readonly nodeR: Float64Array;
  private readonly stack = new Int32Array(256);

  get watertight(): boolean {
    return this.boundaryEdges === 0;
  }

  constructor(geometry: THREE.BufferGeometry) {
    const attr = geometry.getAttribute('position');
    const vertexCount = attr.count;
    const pos = new Float64Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
      pos[3 * i] = attr.getX(i);
      pos[3 * i + 1] = attr.getY(i);
      pos[3 * i + 2] = attr.getZ(i);
    }
    const index = geometry.getIndex();
    const rawCount = (index ? index.count : vertexCount) / 3;
    const raw = new Uint32Array(rawCount * 3);
    for (let i = 0; i < rawCount * 3; i++) raw[i] = index ? index.getX(i) : i;

    // 워터타이트·껍질: 양자화 정점으로 간선을 세고(경계 = 삼각형 1개에만 속한 간선), 유니온-파인드로 껍질을 센다.
    const qid = new Int32Array(vertexCount);
    const keyToId = new Map<string, number>();
    for (let i = 0; i < vertexCount; i++) {
      const key = `${Math.round(pos[3 * i] / SEAM_QUANT)},${Math.round(pos[3 * i + 1] / SEAM_QUANT)},${Math.round(pos[3 * i + 2] / SEAM_QUANT)}`;
      let id = keyToId.get(key);
      if (id === undefined) {
        id = keyToId.size;
        keyToId.set(key, id);
      }
      qid[i] = id;
    }
    const parent = new Int32Array(keyToId.size);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const edges = new Map<string, number>();
    const used = new Uint8Array(keyToId.size);
    for (let t = 0; t < rawCount; t++) {
      for (let k = 0; k < 3; k++) {
        const a = qid[raw[3 * t + k]];
        const b = qid[raw[3 * t + ((k + 1) % 3)]];
        used[a] = 1;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent[ra] = rb;
      }
    }
    let boundary = 0;
    for (const c of edges.values()) if (c === 1) boundary++;
    let shells = 0;
    for (let i = 0; i < parent.length; i++) if (used[i] && find(i) === i) shells++;
    this.boundaryEdges = boundary;
    this.shells = shells;

    // 퇴화 삼각형을 빼고 법선·부피를 구한다.
    const keep: number[] = [];
    let volume = 0;
    for (let t = 0; t < rawCount; t++) {
      const i0 = 3 * raw[3 * t];
      const i1 = 3 * raw[3 * t + 1];
      const i2 = 3 * raw[3 * t + 2];
      const ux = pos[i1] - pos[i0];
      const uy = pos[i1 + 1] - pos[i0 + 1];
      const uz = pos[i1 + 2] - pos[i0 + 2];
      const vx = pos[i2] - pos[i0];
      const vy = pos[i2 + 1] - pos[i0 + 1];
      const vz = pos[i2 + 2] - pos[i0 + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-24) continue;
      keep.push(t);
      volume += (pos[i0] * (pos[i1 + 1] * pos[i2 + 2] - pos[i1 + 2] * pos[i2 + 1])
        + pos[i0 + 1] * (pos[i1 + 2] * pos[i2] - pos[i1] * pos[i2 + 2])
        + pos[i0 + 2] * (pos[i1] * pos[i2 + 1] - pos[i1 + 1] * pos[i2])) / 6;
    }
    const flip = boundary === 0 && volume < 0;
    this.flipped = flip;
    this.volume = flip ? -volume : volume;
    const n = keep.length;
    const tri = new Uint32Array(n * 3);
    keep.forEach((t, j) => {
      tri[3 * j] = raw[3 * t];
      tri[3 * j + 1] = flip ? raw[3 * t + 2] : raw[3 * t + 1];
      tri[3 * j + 2] = flip ? raw[3 * t + 1] : raw[3 * t + 2];
    });
    this.pos = pos;
    this.vertexCount = vertexCount;
    this.tri = tri;
    this.triCount = n;

    const normal = new Float64Array(n * 3);
    const area = new Float64Array(n);
    const cent = new Float64Array(n * 3);
    const tbox = new Float64Array(n * 6);
    const box = new Float64Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    for (let t = 0; t < n; t++) {
      const i0 = 3 * tri[3 * t];
      const i1 = 3 * tri[3 * t + 1];
      const i2 = 3 * tri[3 * t + 2];
      const ux = pos[i1] - pos[i0];
      const uy = pos[i1 + 1] - pos[i0 + 1];
      const uz = pos[i1 + 2] - pos[i0 + 2];
      const vx = pos[i2] - pos[i0];
      const vy = pos[i2 + 1] - pos[i0 + 1];
      const vz = pos[i2 + 2] - pos[i0 + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      normal[3 * t] = nx / len;
      normal[3 * t + 1] = ny / len;
      normal[3 * t + 2] = nz / len;
      area[t] = len / 2;
      for (let k = 0; k < 3; k++) {
        const a = pos[i0 + k];
        const b = pos[i1 + k];
        const c = pos[i2 + k];
        cent[3 * t + k] = (a + b + c) / 3;
        const lo = Math.min(a, b, c);
        const hi = Math.max(a, b, c);
        tbox[6 * t + k] = lo;
        tbox[6 * t + 3 + k] = hi;
        if (lo < box[k]) box[k] = lo;
        if (hi > box[3 + k]) box[3 + k] = hi;
      }
    }
    this.normal = normal;
    this.box = box;

    // BVH: 중심 상자의 가장 긴 축을 가운데에서 가른다(한쪽이 비면 중앙값으로 가른다).
    const maxNodes = Math.max(1, 2 * n);
    const nodeBox = new Float64Array(maxNodes * 6);
    const nodeLeft = new Int32Array(maxNodes).fill(-1);
    const nodeRight = new Int32Array(maxNodes).fill(-1);
    const nodeStart = new Int32Array(maxNodes);
    const nodeCount = new Int32Array(maxNodes);
    const order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    let nodes = 1;
    const work: number[] = [0, 0, n];
    while (work.length > 0) {
      const e = work.pop()!;
      const s = work.pop()!;
      const nd = work.pop()!;
      let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
      let cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
      for (let i = s; i < e; i++) {
        const t = order[i];
        bx0 = Math.min(bx0, tbox[6 * t]); by0 = Math.min(by0, tbox[6 * t + 1]); bz0 = Math.min(bz0, tbox[6 * t + 2]);
        bx1 = Math.max(bx1, tbox[6 * t + 3]); by1 = Math.max(by1, tbox[6 * t + 4]); bz1 = Math.max(bz1, tbox[6 * t + 5]);
        cx0 = Math.min(cx0, cent[3 * t]); cy0 = Math.min(cy0, cent[3 * t + 1]); cz0 = Math.min(cz0, cent[3 * t + 2]);
        cx1 = Math.max(cx1, cent[3 * t]); cy1 = Math.max(cy1, cent[3 * t + 1]); cz1 = Math.max(cz1, cent[3 * t + 2]);
      }
      nodeBox.set([bx0, by0, bz0, bx1, by1, bz1], nd * 6);
      nodeStart[nd] = s;
      nodeCount[nd] = e - s;
      if (e - s <= LEAF_SIZE) continue;
      const ex = cx1 - cx0;
      const ey = cy1 - cy0;
      const ez = cz1 - cz0;
      const axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
      const extent = Math.max(ex, ey, ez);
      if (extent < 1e-12) continue;
      const split = axis === 0 ? cx0 + ex / 2 : axis === 1 ? cy0 + ey / 2 : cz0 + ez / 2;
      let i = s;
      let j = e - 1;
      while (i <= j) {
        if (cent[3 * order[i] + axis] < split) i++;
        else {
          const tmp = order[i];
          order[i] = order[j];
          order[j] = tmp;
          j--;
        }
      }
      let m = i;
      if (m === s || m === e) {
        order.subarray(s, e).sort((a, b) => cent[3 * a + axis] - cent[3 * b + axis]);
        m = (s + e) >> 1;
      }
      const l = nodes++;
      const r = nodes++;
      nodeLeft[nd] = l;
      nodeRight[nd] = r;
      work.push(l, s, m, r, m, e);
    }
    // 와인딩 근사용 노드 요약(면적 벡터 합, 면적 가중 중심, 중심에서 상자 모서리까지 반지름). 자식은 부모보다 뒤 번호다.
    const nodeN = new Float64Array(nodes * 3);
    const nodeC = new Float64Array(nodes * 3);
    const nodeA = new Float64Array(nodes);
    const nodeR = new Float64Array(nodes);
    for (let nd = nodes - 1; nd >= 0; nd--) {
      if (nodeLeft[nd] < 0) {
        let ax = 0, ay = 0, az = 0, sx = 0, sy = 0, sz = 0, sa = 0;
        for (let i = nodeStart[nd]; i < nodeStart[nd] + nodeCount[nd]; i++) {
          const t = order[i];
          const a = area[t];
          ax += normal[3 * t] * a; ay += normal[3 * t + 1] * a; az += normal[3 * t + 2] * a;
          sx += cent[3 * t] * a; sy += cent[3 * t + 1] * a; sz += cent[3 * t + 2] * a;
          sa += a;
        }
        nodeN[3 * nd] = ax; nodeN[3 * nd + 1] = ay; nodeN[3 * nd + 2] = az;
        nodeA[nd] = sa;
        nodeC[3 * nd] = sa > 0 ? sx / sa : (nodeBox[6 * nd] + nodeBox[6 * nd + 3]) / 2;
        nodeC[3 * nd + 1] = sa > 0 ? sy / sa : (nodeBox[6 * nd + 1] + nodeBox[6 * nd + 4]) / 2;
        nodeC[3 * nd + 2] = sa > 0 ? sz / sa : (nodeBox[6 * nd + 2] + nodeBox[6 * nd + 5]) / 2;
      } else {
        const l = nodeLeft[nd];
        const r = nodeRight[nd];
        const sa = nodeA[l] + nodeA[r];
        nodeA[nd] = sa;
        for (let k = 0; k < 3; k++) {
          nodeN[3 * nd + k] = nodeN[3 * l + k] + nodeN[3 * r + k];
          nodeC[3 * nd + k] = sa > 0 ? (nodeC[3 * l + k] * nodeA[l] + nodeC[3 * r + k] * nodeA[r]) / sa
            : (nodeBox[6 * nd + k] + nodeBox[6 * nd + 3 + k]) / 2;
        }
      }
      let rr = 0;
      for (let corner = 0; corner < 8; corner++) {
        const x = nodeBox[6 * nd + (corner & 1 ? 3 : 0)] - nodeC[3 * nd];
        const y = nodeBox[6 * nd + 1 + (corner & 2 ? 3 : 0)] - nodeC[3 * nd + 1];
        const z = nodeBox[6 * nd + 2 + (corner & 4 ? 3 : 0)] - nodeC[3 * nd + 2];
        rr = Math.max(rr, x * x + y * y + z * z);
      }
      nodeR[nd] = Math.sqrt(rr);
    }
    this.nodeBox = nodeBox;
    this.nodeLeft = nodeLeft;
    this.nodeRight = nodeRight;
    this.nodeStart = nodeStart;
    this.nodeCount = nodeCount;
    this.order = order;
    this.nodeN = nodeN;
    this.nodeC = nodeC;
    this.nodeR = nodeR;
  }

  /** 삼각형 t의 세 꼭짓점 좌표를 out[o..o+9)에 쓴다. */
  triangle(t: number, out: Float64Array, o = 0): void {
    for (let k = 0; k < 3; k++) {
      const v = 3 * this.tri[3 * t + k];
      out[o + 3 * k] = this.pos[v];
      out[o + 3 * k + 1] = this.pos[v + 1];
      out[o + 3 * k + 2] = this.pos[v + 2];
    }
  }

  /** 삼각형 상자가 질의 상자와 겹치는 삼각형 번호를 out에 더한다. */
  queryBox(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, out: number[]): void {
    if (this.triCount === 0) return;
    const { nodeBox, stack, pos, tri } = this;
    let sp = 0;
    stack[sp++] = 0;
    while (sp > 0) {
      const nd = stack[--sp];
      const o = 6 * nd;
      if (nodeBox[o] > maxX || nodeBox[o + 3] < minX || nodeBox[o + 1] > maxY || nodeBox[o + 4] < minY
        || nodeBox[o + 2] > maxZ || nodeBox[o + 5] < minZ) continue;
      if (this.nodeLeft[nd] < 0) {
        for (let i = this.nodeStart[nd]; i < this.nodeStart[nd] + this.nodeCount[nd]; i++) {
          const t = this.order[i];
          const a = 3 * tri[3 * t];
          const b = 3 * tri[3 * t + 1];
          const c = 3 * tri[3 * t + 2];
          if (Math.min(pos[a], pos[b], pos[c]) > maxX || Math.max(pos[a], pos[b], pos[c]) < minX) continue;
          if (Math.min(pos[a + 1], pos[b + 1], pos[c + 1]) > maxY || Math.max(pos[a + 1], pos[b + 1], pos[c + 1]) < minY) continue;
          if (Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) > maxZ || Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) < minZ) continue;
          out.push(t);
        }
      } else {
        stack[sp++] = this.nodeLeft[nd];
        stack[sp++] = this.nodeRight[nd];
      }
    }
  }

  /** 가장 가까운 표면 점(로컬 좌표). */
  closest(px: number, py: number, pz: number, hit: ClosestHit): void {
    hit.d2 = Infinity;
    hit.tri = -1;
    if (this.triCount === 0) return;
    const { nodeBox, stack, pos, tri } = this;
    let sp = 0;
    stack[sp++] = 0;
    while (sp > 0) {
      const nd = stack[--sp];
      if (boxDistance2(nodeBox, 6 * nd, px, py, pz) >= hit.d2) continue;
      if (this.nodeLeft[nd] < 0) {
        for (let i = this.nodeStart[nd]; i < this.nodeStart[nd] + this.nodeCount[nd]; i++) {
          const t = this.order[i];
          closestOnTriangle(px, py, pz, pos, 3 * tri[3 * t], 3 * tri[3 * t + 1], 3 * tri[3 * t + 2], scratch);
          const dx = scratch.x - px;
          const dy = scratch.y - py;
          const dz = scratch.z - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < hit.d2) {
            hit.d2 = d2;
            hit.tri = t;
            hit.region = scratch.region;
            hit.x = scratch.x;
            hit.y = scratch.y;
            hit.z = scratch.z;
          }
        }
      } else {
        const l = this.nodeLeft[nd];
        const r = this.nodeRight[nd];
        const dl = boxDistance2(nodeBox, 6 * l, px, py, pz);
        const dr = boxDistance2(nodeBox, 6 * r, px, py, pz);
        // 가까운 자식을 나중에 넣어 먼저 꺼낸다.
        if (dl < dr) {
          if (dr < hit.d2) stack[sp++] = r;
          if (dl < hit.d2) stack[sp++] = l;
        } else {
          if (dl < hit.d2) stack[sp++] = l;
          if (dr < hit.d2) stack[sp++] = r;
        }
      }
    }
  }

  /** 일반화 와인딩 수(닫힌 껍질 k개 안이면 k, 밖이면 0). exact면 근사 없이 모든 삼각형을 더한다. */
  winding(px: number, py: number, pz: number, exact = false): number {
    if (this.triCount === 0) return 0;
    const { stack, pos, tri, nodeC, nodeN, nodeR } = this;
    let sum = 0;
    let sp = 0;
    stack[sp++] = 0;
    while (sp > 0) {
      const nd = stack[--sp];
      if (!exact) {
        const dx = nodeC[3 * nd] - px;
        const dy = nodeC[3 * nd + 1] - py;
        const dz = nodeC[3 * nd + 2] - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        const r = WINDING_BETA * nodeR[nd];
        if (d2 > r * r) {
          sum += (nodeN[3 * nd] * dx + nodeN[3 * nd + 1] * dy + nodeN[3 * nd + 2] * dz) / (d2 * Math.sqrt(d2));
          continue;
        }
      }
      if (this.nodeLeft[nd] < 0) {
        for (let i = this.nodeStart[nd]; i < this.nodeStart[nd] + this.nodeCount[nd]; i++) {
          const t = this.order[i];
          const a = 3 * tri[3 * t];
          const b = 3 * tri[3 * t + 1];
          const c = 3 * tri[3 * t + 2];
          sum += solidAngle(
            pos[a] - px, pos[a + 1] - py, pos[a + 2] - pz,
            pos[b] - px, pos[b + 1] - py, pos[b + 2] - pz,
            pos[c] - px, pos[c + 1] - py, pos[c + 2] - pz,
          );
        }
      } else {
        stack[sp++] = this.nodeLeft[nd];
        stack[sp++] = this.nodeRight[nd];
      }
    }
    const w = sum / FOUR_PI;
    if (!exact && Math.abs(w - 0.5) < WINDING_AMBIGUOUS) return this.winding(px, py, pz, true);
    return w;
  }

  /**
   * 마지막 signedDistance의 최근접 삼각형 번호. 아무 삼각형 F에 대해서도 |부호 거리| ≤ F까지 거리이고, 볼록 집합까지
   * 거리는 볼록 함수라 세 점이 이루는 삼각형 위에서 F까지 거리의 최댓값은 세 꼭짓점 값의 최댓값이다.
   * 깊이 가지치기가 이 사실로 립시츠 상한보다 좁은 상한을 얻는다.
   */
  lastTri = -1;

  /** 로컬 점에서 삼각형 t까지 거리(로컬 단위). */
  triangleDistance(t: number, px: number, py: number, pz: number): number {
    const { pos, tri } = this;
    closestOnTriangle(px, py, pz, pos, 3 * tri[3 * t], 3 * tri[3 * t + 1], 3 * tri[3 * t + 2], scratch);
    return Math.hypot(scratch.x - px, scratch.y - py, scratch.z - pz);
  }

  /** 점이 솔리드 안이면 양수, 밖이면 음수인 부호 거리(로컬 단위). 워터타이트가 아니면 부호를 믿을 수 없다. */
  signedDistance(px: number, py: number, pz: number): number {
    this.closest(px, py, pz, hitScratch);
    this.lastTri = hitScratch.tri;
    const d = Math.sqrt(hitScratch.d2);
    if (!(d > 1e-12)) return 0;
    let inside: boolean;
    if (this.shells === 1 && hitScratch.region === Region.Face) {
      const t = hitScratch.tri;
      inside = (px - hitScratch.x) * this.normal[3 * t] + (py - hitScratch.y) * this.normal[3 * t + 1]
        + (pz - hitScratch.z) * this.normal[3 * t + 2] < 0;
    } else {
      inside = this.winding(px, py, pz) > 0.5;
    }
    return inside ? d : -d;
  }
}

const scratch = { x: 0, y: 0, z: 0, region: Region.Face as Region };
const hitScratch: ClosestHit = { d2: 0, tri: -1, region: Region.Face, x: 0, y: 0, z: 0 };

function boxDistance2(box: Float64Array, o: number, px: number, py: number, pz: number): number {
  const dx = px < box[o] ? box[o] - px : px > box[o + 3] ? px - box[o + 3] : 0;
  const dy = py < box[o + 1] ? box[o + 1] - py : py > box[o + 4] ? py - box[o + 4] : 0;
  const dz = pz < box[o + 2] ? box[o + 2] - pz : pz > box[o + 5] ? pz - box[o + 5] : 0;
  return dx * dx + dy * dy + dz * dz;
}

/** 삼각형 위 최근접점(Ericson, Real-Time Collision Detection 5.1.5). */
function closestOnTriangle(
  px: number, py: number, pz: number, p: Float64Array, a: number, b: number, c: number,
  out: { x: number; y: number; z: number; region: Region },
): void {
  const ax = p[a], ay = p[a + 1], az = p[a + 2];
  const abx = p[b] - ax, aby = p[b + 1] - ay, abz = p[b + 2] - az;
  const acx = p[c] - ax, acy = p[c + 1] - ay, acz = p[c + 2] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    out.x = ax; out.y = ay; out.z = az; out.region = Region.Vertex;
    return;
  }
  const bpx = px - p[b], bpy = py - p[b + 1], bpz = pz - p[b + 2];
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    out.x = p[b]; out.y = p[b + 1]; out.z = p[b + 2]; out.region = Region.Vertex;
    return;
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out.x = ax + abx * v; out.y = ay + aby * v; out.z = az + abz * v; out.region = Region.Edge;
    return;
  }
  const cpx = px - p[c], cpy = py - p[c + 1], cpz = pz - p[c + 2];
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    out.x = p[c]; out.y = p[c + 1]; out.z = p[c + 2]; out.region = Region.Vertex;
    return;
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out.x = ax + acx * w; out.y = ay + acy * w; out.z = az + acz * w; out.region = Region.Edge;
    return;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    out.x = p[b] + (p[c] - p[b]) * w; out.y = p[b + 1] + (p[c + 1] - p[b + 1]) * w; out.z = p[b + 2] + (p[c + 2] - p[b + 2]) * w;
    out.region = Region.Edge;
    return;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  out.x = ax + abx * v + acx * w;
  out.y = ay + aby * v + acy * w;
  out.z = az + abz * v + acz * w;
  out.region = Region.Face;
}

/**
 * 두 삼각형(각 9개 좌표)이 서로를 가로지르는지. 각 삼각형이 상대 평면의 양쪽으로 tol보다 더 걸치고,
 * 두 평면의 교선 위에서 두 삼각형의 구간이 겹쳐야 참이다. 같은 평면에 맞닿은 면, 모서리·꼭짓점만 닿은 면은 거짓이다.
 */
export function trianglesCross(a: Float64Array, b: Float64Array, tol: number): boolean {
  const nb = planeNormal(b);
  if (!nb) return false;
  const da0 = nb[0] * (a[0] - b[0]) + nb[1] * (a[1] - b[1]) + nb[2] * (a[2] - b[2]);
  const da1 = nb[0] * (a[3] - b[0]) + nb[1] * (a[4] - b[1]) + nb[2] * (a[5] - b[2]);
  const da2 = nb[0] * (a[6] - b[0]) + nb[1] * (a[7] - b[1]) + nb[2] * (a[8] - b[2]);
  if (Math.max(da0, da1, da2) <= tol || Math.min(da0, da1, da2) >= -tol) return false;
  const na = planeNormal(a);
  if (!na) return false;
  const db0 = na[0] * (b[0] - a[0]) + na[1] * (b[1] - a[1]) + na[2] * (b[2] - a[2]);
  const db1 = na[0] * (b[3] - a[0]) + na[1] * (b[4] - a[1]) + na[2] * (b[5] - a[2]);
  const db2 = na[0] * (b[6] - a[0]) + na[1] * (b[7] - a[1]) + na[2] * (b[8] - a[2]);
  if (Math.max(db0, db1, db2) <= tol || Math.min(db0, db1, db2) >= -tol) return false;
  const dx = na[1] * nb[2] - na[2] * nb[1];
  const dy = na[2] * nb[0] - na[0] * nb[2];
  const dz = na[0] * nb[1] - na[1] * nb[0];
  if (dx * dx + dy * dy + dz * dz < 1e-20) return false;
  const ia = crossInterval(a, [da0, da1, da2], dx, dy, dz);
  const ib = crossInterval(b, [db0, db1, db2], dx, dy, dz);
  return Math.min(ia[1], ib[1]) - Math.max(ia[0], ib[0]) > 1e-9;
}

function planeNormal(t: Float64Array): [number, number, number] | null {
  const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2];
  const vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
  return len < 1e-14 ? null : [nx / len, ny / len, nz / len];
}

/** 삼각형이 상대 평면(부호 거리 d)을 지나는 구간을 교선 방향 (dx, dy, dz)에 투영한 [최소, 최대]. */
function crossInterval(t: Float64Array, d: number[], dx: number, dy: number, dz: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  const proj = (x: number, y: number, z: number): void => {
    const s = x * dx + y * dy + z * dz;
    if (s < lo) lo = s;
    if (s > hi) hi = s;
  };
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    if (d[i] === 0) proj(t[3 * i], t[3 * i + 1], t[3 * i + 2]);
    if ((d[i] < 0 && d[j] > 0) || (d[i] > 0 && d[j] < 0)) {
      const s = d[i] / (d[i] - d[j]);
      proj(
        t[3 * i] + (t[3 * j] - t[3 * i]) * s,
        t[3 * i + 1] + (t[3 * j + 1] - t[3 * i + 1]) * s,
        t[3 * i + 2] + (t[3 * j + 2] - t[3 * i + 2]) * s,
      );
    }
  }
  return [lo, hi];
}

const cache = new WeakMap<THREE.BufferGeometry, { version: number; index: MeshIndex }>();

/** 지오메트리의 색인(위치 버퍼 버전이 같으면 다시 쓰고, 정점을 고쳐 쓴 지오메트리는 새로 만든다). */
export function meshIndexOf(geometry: THREE.BufferGeometry): MeshIndex {
  const version = (geometry.getAttribute('position') as THREE.BufferAttribute).version;
  const hit = cache.get(geometry);
  if (hit && hit.version === version) return hit.index;
  const index = new MeshIndex(geometry);
  cache.set(geometry, { version, index });
  return index;
}
