// 투르비용 케이지용 굽은 판재·크라운 휠·테이퍼 피니언을 워터타이트 솔리드로 만드는 지오메트리 헬퍼
import * as THREE from 'three';
import { SolidBuilder } from './flatPart';

/** 닫힌 솔리드 여러 개를 지오메트리 하나로 합친다. 조각마다 닫힌 면은 그대로 남는다(서로 겹쳐도 된다). */
export function mergeSolids(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertexCount = 0;
  for (const g of parts) vertexCount += g.getAttribute('position').count;
  const position = new Float32Array(vertexCount * 3);
  const normal = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const index: number[] = [];
  let offset = 0;
  for (const g of parts) {
    position.set(g.getAttribute('position').array, offset * 3);
    normal.set(g.getAttribute('normal').array, offset * 3);
    uv.set(g.getAttribute('uv').array, offset * 2);
    const idx = g.getIndex()!;
    for (let i = 0; i < idx.count; i++) index.push(idx.getX(i) + offset);
    offset += g.getAttribute('position').count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 변이 maxEdge보다 긴 삼각형을 가장 긴 변의 중점에서 거듭 쪼갠 새 지오메트리. 굽히기(warpGeometry) 전에
 * 평면 캡의 큰 삼각형을 잘게 나눠 곡면을 따라가게 한다. 쪼갤지는 변 길이만으로 정하므로 한 변을 나눠 쓰는
 * 두 삼각형이 늘 같은 중점에서 갈라진다 — 닫힌 면은 닫힌 채로 남는다.
 */
export function refineGeometry(geo: THREE.BufferGeometry, maxEdge: number): THREE.BufferGeometry {
  const pos = Array.from(geo.getAttribute('position').array);
  const nor = Array.from(geo.getAttribute('normal').array);
  const uv = Array.from(geo.getAttribute('uv').array);
  const idx = geo.getIndex()!;
  const limit = maxEdge * maxEdge;
  const len2 = (a: number, b: number): number => (
    (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2
  );
  const midpoints = new Map<number, number>();
  const midpoint = (a: number, b: number): number => {
    const key = a < b ? a * 67108864 + b : b * 67108864 + a;
    let m = midpoints.get(key);
    if (m === undefined) {
      m = pos.length / 3;
      for (let k = 0; k < 3; k++) pos.push((pos[a * 3 + k] + pos[b * 3 + k]) / 2);
      const nx = nor[a * 3] + nor[b * 3];
      const ny = nor[a * 3 + 1] + nor[b * 3 + 1];
      const nz = nor[a * 3 + 2] + nor[b * 3 + 2];
      const nl = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / nl, ny / nl, nz / nl);
      uv.push((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2);
      midpoints.set(key, m);
    }
    return m;
  };

  const out: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < idx.count; i++) stack.push(idx.getX(i));
  while (stack.length > 0) {
    const c = stack.pop()!;
    const b = stack.pop()!;
    const a = stack.pop()!;
    const ab = len2(a, b);
    const bc = len2(b, c);
    const ca = len2(c, a);
    const longest = Math.max(ab, bc, ca);
    if (longest <= limit) {
      out.push(a, b, c);
    } else if (ab === longest) {
      const m = midpoint(a, b);
      stack.push(a, m, c, m, b, c);
    } else if (bc === longest) {
      const m = midpoint(b, c);
      stack.push(a, b, m, a, m, c);
    } else {
      const m = midpoint(c, a);
      stack.push(a, b, m, m, b, c);
    }
  }

  const refined = new THREE.BufferGeometry();
  refined.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  refined.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  refined.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  refined.setIndex(out);
  refined.computeBoundingSphere();
  return refined;
}

/** 점 p를 굽힌 자리 out으로 옮기는 사상. 방향을 뒤집지 않아야 한다(야코비안 행렬식 > 0). */
export type WarpMap = (p: THREE.Vector3, out: THREE.Vector3) => void;

/**
 * 지오메트리의 정점을 map으로 옮기고 법선을 그 사상에 맞게 다시 세운다(제자리 변형).
 * 법선은 정점의 두 접선을 사상해 외적으로 구한다 — 모따기·측벽의 날 선 모서리가 굽힌 뒤에도 남는다.
 */
export function warpGeometry(geo: THREE.BufferGeometry, map: WarpMap): void {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const EPS = 1e-4;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const s = new THREE.Vector3();
  const q0 = new THREE.Vector3();
  const q1 = new THREE.Vector3();
  const q2 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    if (Math.abs(n.x) < 0.9) t1.set(1, 0, 0);
    else t1.set(0, 1, 0);
    t1.cross(n).normalize();
    t2.crossVectors(n, t1);
    map(p, q0);
    map(s.copy(p).addScaledVector(t1, EPS), q1);
    map(s.copy(p).addScaledVector(t2, EPS), q2);
    n.crossVectors(q1.sub(q0), q2.sub(q0)).normalize();
    pos.setXYZ(i, q0.x, q0.y, q0.z);
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  geo.computeBoundingSphere();
}

/**
 * 평판(u, v, w)을 구면 껍질에 감는 사상. 원점이 +Z 극에 놓이고 극에서 잰 평면 거리 ρ가 구면 호 길이가 된다
 * (정거 방위 도법: 여위도 θ = ρ / ref). 두께 방향 w는 반지름 inner + w로 간다.
 */
export function sphereWrap(inner: number, ref: number): WarpMap {
  return (p, out) => {
    const rho = Math.hypot(p.x, p.y);
    const theta = rho / ref;
    const k = rho > 1e-9 ? Math.sin(theta) / rho : 1 / ref;
    const r = inner + p.z;
    out.set(r * p.x * k, r * p.y * k, r * Math.cos(theta));
  };
}

/** 평판에서 구면 위 (여위도 theta, 방위 azimuth) 자리에 해당하는 점(sphereWrap의 역). */
export function onSphereFlat(ref: number, theta: number, azimuth: number): THREE.Vector2 {
  return new THREE.Vector2(ref * theta * Math.cos(azimuth), ref * theta * Math.sin(azimuth));
}

/**
 * 꺾은선을 반폭 halfWidth로 굵힌 닫힌 윤곽(반시계). 꺾이는 곳은 마이터로 잇고 양 끝은 반원으로 닫는다.
 */
export function strokeOutline(points: readonly THREE.Vector2[], halfWidth: number, capSteps = 6): THREE.Vector2[] {
  const n = points.length;
  const dir = (i: number): THREE.Vector2 => points[i + 1].clone().sub(points[i]).normalize();
  // 진행 방향의 왼쪽 법선
  const left = (d: THREE.Vector2): THREE.Vector2 => new THREE.Vector2(-d.y, d.x);
  const side = (sign: number): THREE.Vector2[] => {
    const out: THREE.Vector2[] = [];
    for (let i = 0; i < n; i++) {
      const n0 = left(dir(Math.max(i - 1, 0)));
      const n1 = left(dir(Math.min(i, n - 2)));
      const bis = n0.clone().add(n1).normalize();
      const miter = Math.min(1 / bis.dot(n0), 2);
      out.push(points[i].clone().addScaledVector(bis, sign * halfWidth * miter));
    }
    return out;
  };
  const cap = (center: THREE.Vector2, from: THREE.Vector2): THREE.Vector2[] => {
    // from(중심 기준 벡터)에서 반시계로 반 바퀴 돈다.
    const out: THREE.Vector2[] = [];
    const a0 = Math.atan2(from.y, from.x);
    for (let k = 1; k < capSteps; k++) {
      const a = a0 + (Math.PI * k) / capSteps;
      out.push(new THREE.Vector2(center.x + halfWidth * Math.cos(a), center.y + halfWidth * Math.sin(a)));
    }
    return out;
  };
  const leftSide = side(1);
  const rightSide = side(-1);
  // 오른쪽을 따라 나아가고 → 끝 캡 → 왼쪽을 따라 되돌아오고 → 시작 캡: 반시계.
  return [
    ...rightSide,
    ...cap(points[n - 1], rightSide[n - 1].clone().sub(points[n - 1])),
    ...leftSide.reverse(),
    ...cap(points[0], leftSide[leftSide.length - 1].clone().sub(points[0])),
  ];
}

/** 고리 부채꼴 창의 윤곽: 반지름 r0~r1, 각 a0~a1(rad). */
export function sectorWindow(r0: number, r1: number, a0: number, a1: number, stepAngle = Math.PI / 30): THREE.Vector2[] {
  const steps = Math.max(2, Math.ceil((a1 - a0) / stepAngle));
  const out: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push(new THREE.Vector2(r1 * Math.cos(a), r1 * Math.sin(a)));
  }
  for (let i = steps; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push(new THREE.Vector2(r0 * Math.cos(a), r0 * Math.sin(a)));
  }
  return out;
}

export interface CrownWheelParams {
  /** 잇수. */
  teeth: number;
  /** 피치 반지름(축에서 잰 값): 맞물리는 피니언의 큰 끝 면이 오는 자리다. */
  pitchRadius: number;
  /** 피치 반지름에서 피치면의 높이(원뿔 꼭짓점 기준 z) = 맞물리는 피니언의 피치 반지름. */
  pitchHeight: number;
  /** 이가 난 면의 안쪽·바깥 반지름. */
  innerRadius: number;
  outerRadius: number;
  /** 이뿌리 뒤 몸통(링)의 두께. */
  body: number;
}

/** 크라운 휠 이의 축 방향 치수(피치 반지름에서). */
export function crownWheelInfo(p: CrownWheelParams): { module: number; tipZ: number; rootZ: number; backZ: number } {
  const module = (2 * p.pitchRadius) / p.teeth;
  const rootZ = p.pitchHeight + 1.25 * module;
  return { module, tipZ: p.pitchHeight - module, rootZ, backZ: (p.outerRadius / p.pitchRadius) * rootZ + p.body };
}

/**
 * 크라운(베벨) 휠: Z축 둘레의 링 한 면에 축 방향 이가 난 휠. 원점이 피치 원뿔의 꼭짓점이고 이는 −Z(꼭짓점 쪽)를
 * 향한다 — 축이 원점을 지나 이 휠 축과 직교하는 테이퍼 피니언과 맞물린다. 이끝·이뿌리·플랭크는 전부 꼭짓점을
 * 지나는 직선이 만드는 면이라 안쪽으로 갈수록 이가 낮고 좁아진다. 잇 k의 중심선은 k × 2π/teeth에 놓인다.
 */
export function createCrownWheelGeometry(p: CrownWheelParams): THREE.BufferGeometry {
  const { module: m, backZ } = crownWheelInfo(p);
  const pitch = (2 * Math.PI) / p.teeth;
  const spread = Math.tan((20 * Math.PI) / 180) / p.pitchRadius;
  const tipHalf = pitch / 4 - m * spread;
  const rootHalf = pitch / 4 + 1.25 * m * spread;
  const tip = p.pitchHeight - m;
  const root = p.pitchHeight + 1.25 * m;
  // 둘레를 따라가는 단면 자리: (각도, 피치 반지름에서의 이 표면 높이)
  const stations: Array<[number, number]> = [];
  for (let k = 0; k < p.teeth; k++) {
    const c = k * pitch;
    stations.push([c - rootHalf, root], [c - tipHalf, tip], [c + tipHalf, tip], [c + rootHalf, root]);
  }

  const b = new SolidBuilder();
  const ri = p.innerRadius;
  const ro = p.outerRadius;
  const at = (r: number, a: number, z: number): [number, number, number] => [r * Math.cos(a), r * Math.sin(a), z];
  const quad = (
    v: ReadonlyArray<readonly [number, number, number]>, normals: ReadonlyArray<readonly [number, number, number]>,
  ): void => {
    const i = v.map((q, k) => b.vertex(q[0], q[1], q[2], normals[k][0], normals[k][1], normals[k][2]));
    b.triangle(i[0], i[1], i[2]);
    b.triangle(i[0], i[2], i[3]);
  };
  const flat = (v: ReadonlyArray<readonly [number, number, number]>): void => {
    const e1 = new THREE.Vector3(v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]);
    const e2 = new THREE.Vector3(v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]);
    const nn = e1.cross(e2).normalize();
    quad(v, [[nn.x, nn.y, nn.z], [nn.x, nn.y, nn.z], [nn.x, nn.y, nn.z], [nn.x, nn.y, nn.z]]);
  };
  for (let j = 0; j < stations.length; j++) {
    const [a0, h0] = stations[j];
    const next = stations[(j + 1) % stations.length];
    const a1 = j + 1 < stations.length ? next[0] : next[0] + 2 * Math.PI;
    const h1 = next[1];
    const zi0 = (ri / p.pitchRadius) * h0;
    const zo0 = (ro / p.pitchRadius) * h0;
    const zi1 = (ri / p.pitchRadius) * h1;
    const zo1 = (ro / p.pitchRadius) * h1;
    const r0: [number, number, number] = [Math.cos(a0), Math.sin(a0), 0];
    const r1: [number, number, number] = [Math.cos(a1), Math.sin(a1), 0];
    const up: [number, number, number] = [0, 0, 1];
    // 뒷면(+Z)
    quad([at(ri, a0, backZ), at(ro, a0, backZ), at(ro, a1, backZ), at(ri, a1, backZ)], [up, up, up, up]);
    // 이 표면(이끝·이뿌리 랜드와 플랭크)
    flat([at(ri, a0, zi0), at(ri, a1, zi1), at(ro, a1, zo1), at(ro, a0, zo0)]);
    // 바깥·안쪽 벽
    quad([at(ro, a0, zo0), at(ro, a1, zo1), at(ro, a1, backZ), at(ro, a0, backZ)], [r0, r1, r1, r0]);
    quad(
      [at(ri, a0, zi0), at(ri, a0, backZ), at(ri, a1, backZ), at(ri, a1, zi1)],
      [[-r0[0], -r0[1], 0], [-r0[0], -r0[1], 0], [-r1[0], -r1[1], 0], [-r1[0], -r1[1], 0]],
    );
  }
  return b.build();
}

/**
 * 평기어(두께 중심 z = 0)를 원뿔꼴로 조인 사본. z = +thickness/2 면이 꼭짓점에서 apexDistance만큼 떨어진 큰 끝이고,
 * 단면이 꼭짓점 쪽으로 갈수록 비례해 줄어든다 — 크라운 휠과 맞물리는 테이퍼(베벨) 피니언이 된다.
 * 캐시된 기어 지오메트리를 건드리지 않도록 복제해서 변형한다.
 */
export function taperGear(gear: THREE.BufferGeometry, thickness: number, apexDistance: number): THREE.BufferGeometry {
  const geo = gear.clone();
  warpGeometry(geo, (p, out) => {
    const s = 1 - (thickness / 2 - p.z) / apexDistance;
    out.set(p.x * s, p.y * s, p.z);
  });
  return geo;
}
