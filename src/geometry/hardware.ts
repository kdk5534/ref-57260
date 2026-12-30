// 인스턴스 하드웨어(나사·보석·샤통·아버·핀·필러·스터드·와셔)의 워터타이트 솔리드 지오메트리 제너레이터
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** (반지름, z) 단면 점. */
type RZ = readonly [number, number];

/** 이 각도보다 크게 꺾인 모서리는 날을 세우고(모따기 45°), 작게 꺾인 면은 매끈하게 잇는다. */
const CREASE_ANGLE = (40 * Math.PI) / 180;

/** 기본 둘레 세그먼트 수(품질 high). low는 core/quality.ts가 더 작은 값을 넘긴다. */
export const DEFAULT_HARDWARE_SEGMENTS = 24;

/**
 * 부품 반지름에 맞춘 둘레 세그먼트 수(짝수, 최소 6). 가까이서 윤곽이 크게 보이는 큰 부품은 늘리고
 * 작은 부품은 줄여 삼각형을 아낀다.
 */
function ringSegments(radius: number, base: number): number {
  const k = radius >= 0.75 ? 4 / 3 : radius >= 0.45 ? 0.8 : 0.6;
  return Math.max(6, Math.round((base * k) / 2) * 2);
}

/**
 * 닫힌 (r, z) 단면을 Z축 둘레로 돌린 회전체의 삼각형 좌표를 out에 쌓는다.
 * 단면은 r을 오른쪽, z를 위로 놓았을 때 반시계(솔리드가 진행 방향 왼쪽)로 준다. 축 위(r = 0) 점은
 * 삼각형 부채로 처리해 퇴화 삼각형이 생기지 않는다(LatheGeometry는 축 점에서 퇴화 삼각형을 낸다).
 */
function pushRevolved(out: number[], profile: readonly RZ[], segments: number): void {
  const cs: number[] = [];
  const sn: number[] = [];
  for (let s = 0; s < segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    cs.push(Math.cos(a));
    sn.push(Math.sin(a));
  }
  const n = profile.length;
  for (let i = 0; i < n; i++) {
    const [r0, z0] = profile[i];
    const [r1, z1] = profile[(i + 1) % n];
    if (r0 === 0 && r1 === 0) continue; // 축 위 구간은 면이 없다
    for (let s = 0; s < segments; s++) {
      const t = (s + 1) % segments;
      if (r0 !== 0) out.push(r0 * cs[s], r0 * sn[s], z0, r0 * cs[t], r0 * sn[t], z0, r1 * cs[t], r1 * sn[t], z1);
      if (r1 !== 0) out.push(r0 * cs[s], r0 * sn[s], z0, r1 * cs[t], r1 * sn[t], z1, r1 * cs[s], r1 * sn[s], z1);
    }
  }
}

/**
 * 같은 점 수의 볼록 다각형 링(위에서 볼 때 반시계)을 아래에서 위로 이어 닫힌 기둥을 만든다.
 * 옆면은 링 사이 사각형, 위·아래는 첫 점 기준 부채 삼각형이다.
 */
function pushLoft(out: number[], rings: ReadonlyArray<{ z: number; pts: ReadonlyArray<readonly [number, number]> }>): void {
  const n = rings[0].pts.length;
  for (let k = 0; k + 1 < rings.length; k++) {
    const a = rings[k];
    const b = rings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      out.push(a.pts[i][0], a.pts[i][1], a.z, a.pts[j][0], a.pts[j][1], a.z, b.pts[j][0], b.pts[j][1], b.z);
      out.push(a.pts[i][0], a.pts[i][1], a.z, b.pts[j][0], b.pts[j][1], b.z, b.pts[i][0], b.pts[i][1], b.z);
    }
  }
  const bottom = rings[0];
  const top = rings[rings.length - 1];
  for (let i = 1; i + 1 < n; i++) {
    out.push(bottom.pts[0][0], bottom.pts[0][1], bottom.z, bottom.pts[i + 1][0], bottom.pts[i + 1][1], bottom.z,
      bottom.pts[i][0], bottom.pts[i][1], bottom.z);
    out.push(top.pts[0][0], top.pts[0][1], top.z, top.pts[i][0], top.pts[i][1], top.z,
      top.pts[i + 1][0], top.pts[i + 1][1], top.z);
  }
}

/** 삼각형 좌표 배열을 꺾임각 기준 법선이 붙은 BufferGeometry로 만든다. */
function finish(positions: number[]): THREE.BufferGeometry {
  // toCreasedNormals는 좌표를 0.01 단위로 묶어 같은 정점을 찾는다. 하드웨어의 모따기·피벗은 0.02mm 수준이라
  // 100배로 키워 법선을 구한 뒤 되돌린다.
  const scaled = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i++) scaled[i] = positions[i] * 100;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(scaled, 3));
  const out = toCreasedNormals(geo, CREASE_ANGLE);
  out.scale(0.01, 0.01, 0.01);
  out.computeBoundingSphere();
  return out;
}

/** 모따기한 원기둥 단면(z0~z1). */
function rodProfile(radius: number, z0: number, z1: number, chamfer: number): RZ[] {
  return [[0, z0], [radius - chamfer, z0], [radius, z0 + chamfer], [radius, z1 - chamfer], [radius - chamfer, z1], [0, z1]];
}

// ────────────────────────────────────────────────────────────────────────────
// 나사
// ────────────────────────────────────────────────────────────────────────────

export interface ScrewDims {
  /** 머리 반지름(mm). */
  headRadius: number;
  /** 머리 높이(mm). */
  headHeight: number;
  /** 축부(나사산 바깥) 반지름(mm). */
  shankRadius: number;
  /** 머리 밑면에서 축부 끝까지 길이(mm). */
  length: number;
}

/** 나사 크기 프리셋. 새 크기가 필요하면 여기에 추가하고 i18n/hardware.ts에 이름을 단다. */
export const SCREW_SIZES = {
  /** 메인 플레이트 고정 나사. */
  plate: { headRadius: 0.95, headHeight: 0.5, shankRadius: 0.42, length: 2.2 },
  /** 브릿지·코크 고정 나사. */
  bridge: { headRadius: 0.8, headHeight: 0.45, shankRadius: 0.36, length: 1.9 },
  /** 두꺼운 브릿지를 지나 필러까지 닿는 긴 나사. */
  thickBridge: { headRadius: 0.8, headHeight: 0.45, shankRadius: 0.36, length: 2.9 },
  /** 레버·점퍼·스프링 피벗 나사. */
  pivot: { headRadius: 0.5, headHeight: 0.24, shankRadius: 0.22, length: 1.0 },
  /** 샤통 고정 나사. */
  chaton: { headRadius: 0.34, headHeight: 0.16, shankRadius: 0.15, length: 0.6 },
  /** 래칫 휠을 배럴 아버 보스에 고정하는 나사. */
  ratchet: { headRadius: 0.36, headHeight: 0.18, shankRadius: 0.16, length: 0.62 },
  /** 공 블록(힐)을 플레이트에 고정하는 나사. */
  gongBlock: { headRadius: 0.6, headHeight: 0.32, shankRadius: 0.28, length: 2.4 },
  /** 투르비용 케이지의 프레임·브릿지·고정 휠을 조이는 나사. */
  cage: { headRadius: 0.2, headHeight: 0.1, shankRadius: 0.09, length: 0.4 },
  /** 밸런스 림에 반지름 방향으로 박는 타이밍 나사(머리가 관성 추다). */
  timing: { headRadius: 0.17, headHeight: 0.15, shankRadius: 0.07, length: 0.3 },
} as const satisfies Record<string, ScrewDims>;

export type ScrewSize = keyof typeof SCREW_SIZES;

/**
 * 일자 홈 나사. 원점이 머리 밑면(좌면) 중심, 머리는 +Z, 축부는 −Z로 뻗는다.
 * 홈은 불리언 없이 닫힌 솔리드의 조합으로 판다: 홈 바닥까지의 원판 + 홈 양옆의 활꼴 기둥 2개(바깥 윗모서리
 * 모따기 포함) + 축부. 윗면은 평면이라 폴리시 재질에서 거울면으로 읽힌다.
 */
export function createScrewGeometry(dims: ScrewDims, baseSegments = DEFAULT_HARDWARE_SEGMENTS): THREE.BufferGeometry {
  const R = dims.headRadius;
  const H = dims.headHeight;
  const seg = ringSegments(R, baseSegments);
  const slotHalf = R * 0.11;
  const slotDepth = H * 0.42;
  const topChamfer = Math.min(R * 0.14, slotDepth * 0.7);
  const seatChamfer = R * 0.05;
  const floorZ = H - slotDepth;
  const out: number[] = [];

  // 머리 아래쪽(홈 바닥까지)
  pushRevolved(out, [[0, 0], [R - seatChamfer, 0], [R, seatChamfer], [R, floorZ], [0, floorZ]], seg);

  // 홈 양옆 활꼴 기둥
  const arcSeg = Math.max(3, seg / 2);
  const levels = [
    { z: floorZ, r: R },
    { z: H - topChamfer, r: R },
    { z: H, r: R - topChamfer },
  ];
  for (const sign of [1, -1]) {
    const rings = levels.map(({ z, r }) => {
      const a0 = Math.asin(slotHalf / r);
      const pts: Array<[number, number]> = [];
      for (let j = 0; j <= arcSeg; j++) {
        const a = a0 + ((Math.PI - 2 * a0) * j) / arcSeg;
        pts.push([sign * r * Math.cos(a), sign * r * Math.sin(a)]);
      }
      return { z, pts };
    });
    pushLoft(out, rings);
  }

  // 축부: 머리 속으로 조금 파고들어 겹친다(면이 맞닿아 겹치지 않게). 큰 나사는 나사산 골을 링으로 표현한다.
  const rs = dims.shankRadius;
  const L = dims.length;
  const shankSeg = Math.max(6, Math.round(seg * 0.2) * 2);
  const endChamfer = rs * 0.25;
  const shank: RZ[] = [[0, -L], [rs - endChamfer, -L], [rs, -L + endChamfer]];
  if (R >= 0.8 && baseSegments >= 16) {
    const pitch = rs * 0.6;
    const zEnd = -L * 0.2;
    let z = -L + endChamfer;
    while (z + pitch <= zEnd) {
      shank.push([rs * 0.8, z + pitch / 2], [rs, z + pitch]);
      z += pitch;
    }
  }
  shank.push([rs, floorZ / 2], [0, floorZ / 2]);
  pushRevolved(out, shank, shankSeg);

  return finish(out);
}

// ────────────────────────────────────────────────────────────────────────────
// 보석·샤통 (단위 지오메트리: 보석 반지름 = 1, 인스턴스 스케일로 크기를 맞춘다)
// ────────────────────────────────────────────────────────────────────────────

/** 보석 스톤 치수(보석 반지름 = 1 기준 비율). 아버 피벗 치수가 이 값에서 나온다. */
export const JEWEL_PROPORTIONS = {
  /** 두께의 절반. */
  halfThickness: 0.2,
  /** 중앙 피벗 홀 반지름. */
  holeRadius: 0.14,
  /** 오일 싱크(오목 컵) 가장자리 반지름. */
  sinkRadius: 0.58,
  /** 오일 싱크 깊이(중심 기준). */
  sinkDepth: 0.13,
} as const;

/** 샤통 치수(보석 반지름 = 1 기준 비율). */
export const CHATON_PROPORTIONS = {
  /** 샤통 바깥 반지름. */
  outerRadius: 1.5,
  /** 샤통 윗면 높이(보석 중심 기준). */
  top: 0.25,
  /** 바깥 플랜지 윗면 높이(보석 중심 기준). 샤통 나사 머리가 플랜지를 이 높이에서 눌러 잡는다. */
  rimTop: 0.12,
  /**
   * 샤통이 박힌 플레이트·브릿지 면의 높이(보석 중심 기준). 플랜지 윗면이 면보다 조금 올라와
   * 두 면이 한 평면에 겹치지 않는다.
   */
  seat: 0.1,
  /** 바깥 플랜지 폭. 샤통 나사 머리가 걸치는 자리다. */
  flange: 0.14,
} as const;

/**
 * 루비 홀 주얼: 원점이 중심, 오일 싱크(오목 컵)가 +Z를 향하고 중앙에 피벗 홀이 뚫린 회전체.
 * 단면이 축에 닿지 않는 닫힌 고리라 홀까지 포함해 워터타이트하다.
 */
export function createJewelGeometry(baseSegments = DEFAULT_HARDWARE_SEGMENTS): THREE.BufferGeometry {
  const { halfThickness: t, holeRadius: h, sinkRadius: rim, sinkDepth: depth } = JEWEL_PROPORTIONS;
  const c = 0.05;
  const profile: RZ[] = [[h, -t], [1 - c, -t], [1, -t + c], [1, t - c], [1 - c, t], [rim, t]];
  const cupSteps = baseSegments >= 16 ? 3 : 2;
  for (let k = 1; k <= cupSteps; k++) {
    const r = rim + ((h - rim) * k) / cupSteps;
    profile.push([r, t - depth * (1 - (r / rim) ** 2)]);
  }
  const out: number[] = [];
  pushRevolved(out, profile, baseSegments);
  return finish(out);
}

/**
 * 골드 샤통(보석 세팅 링): 보석을 감싸는 링. 바깥에 나사 머리가 걸치는 낮은 플랜지, 그 안쪽에 폴리시 베벨로
 * 솟은 윗면, 맨 안쪽에 보석을 무는 얕은 립이 있다.
 * 안지름을 보석보다 조금 작게 잡아(0.98) 보석 옆면과 겹친다 — 맞닿은 면이 없다.
 */
export function createChatonGeometry(baseSegments = DEFAULT_HARDWARE_SEGMENTS): THREE.BufferGeometry {
  const t = JEWEL_PROPORTIONS.halfThickness;
  const { outerRadius: ro, top, rimTop, seat, flange } = CHATON_PROPORTIONS;
  const c = 0.04;
  const profile: RZ[] = [
    [0.98, -t], [ro - c, -t], [ro, -t + c], [ro, seat], [ro - (rimTop - seat), rimTop], [ro - flange, rimTop],
    [ro - flange - 0.1, top], [1.06, top], [0.98, t - 0.02],
  ];
  const out: number[] = [];
  // 샤통은 수가 적고 지름이 커서 윤곽 각이 가장 잘 보이는 부품이다 — 둘레를 두 배로 촘촘히 돈다.
  pushRevolved(out, profile, 2 * baseSegments);
  return finish(out);
}

// ────────────────────────────────────────────────────────────────────────────
// 아버·핀·필러·스터드·와셔
// ────────────────────────────────────────────────────────────────────────────

export interface ArborDims {
  /** 양 끝 보석 중심 사이 거리(mm). */
  length: number;
  /** 양 끝 보석 반지름(mm). 피벗 굵기·길이가 여기서 정해져 아버 길이와 무관하게 비례가 유지된다. */
  jewelRadius: number;
  /** 몸통 반지름(mm). */
  bodyRadius: number;
  /** 피벗 없이 몸통 굵기 그대로 끝나는 끝(휠을 압입한 끝). */
  plainTop?: boolean;
  plainBottom?: boolean;
}

/** 아버 기본 몸통 반지름 = 보석 반지름 × 이 값. 휠 보어·허브를 아버에 맞출 때 쓴다. */
export const ARBOR_BODY_RATIO = 0.42;
/** 보석 반지름은 축 길이(두 보석 중심 거리)의 이 배율을 넘지 않는다 — 얇은 층에서 두 보석이 겹치지 않게. */
export const JEWEL_RADIUS_PER_SPAN = 0.9;
/** 휠 보어와 아버 몸통 사이의 반지름 틈(mm). 끼워 맞춘 축으로 읽히되 두 면이 겹치지 않는 값. */
export const ARBOR_FIT_CLEARANCE = 0.02;

/**
 * 아버: 원점이 중앙, 축이 Z인 회전체. 몸통 → 짧은 원추 → 어깨(평면) → 가는 피벗 순으로 줄어든다. 원추가 짧아야 보석 바로 옆의 휠도 몸통에 앉는다.
 * 피벗은 보석 홀을 지나 오일 싱크 바닥 근처에서 끝나고, 어깨는 보석 안쪽 면에서 엔드셰이크만큼 떨어진다.
 */
export function createArborGeometry(dims: ArborDims, baseSegments = DEFAULT_HARDWARE_SEGMENTS): THREE.BufferGeometry {
  const R = dims.jewelRadius;
  const rp = R * 0.11;
  const rb = Math.max(dims.bodyRadius, rp * 1.5);
  const tipChamfer = rp * 0.3;
  const zt = dims.length / 2 + R * 0.06;
  const zs = dims.length / 2 - R * (JEWEL_PROPORTIONS.halfThickness + 0.03);
  const rsh = Math.max(rb * 0.62, Math.min(rb, rp * 1.6));
  // 굵고 짧은 아버는 원추가 몸통을 다 먹지 않게 줄인다.
  const cone = Math.min((rb - rsh) * 0.25, zs * 0.8);
  const half = dims.length / 2;
  const profile: RZ[] = dims.plainBottom ? [[0, -half], [rb - tipChamfer, -half], [rb, -half + tipChamfer]] : [
    [0, -zt], [rp - tipChamfer, -zt], [rp, -zt + tipChamfer], [rp, -zs], [rsh, -zs],
  ];
  if (cone > 1e-6 && !dims.plainBottom) profile.push([rb, -zs + cone]);
  if (cone > 1e-6 && !dims.plainTop) profile.push([rb, zs - cone]);
  if (dims.plainTop) profile.push([rb, half - tipChamfer], [rb - tipChamfer, half], [0, half]);
  else profile.push([rsh, zs], [rp, zs], [rp, zt - tipChamfer], [rp - tipChamfer, zt], [0, zt]);
  const out: number[] = [];
  pushRevolved(out, profile, ringSegments(rb, baseSegments));
  return finish(out);
}

/** 스테디 핀(위치 결정 핀): 원점이 밑면 중심, +Z로 length만큼 뻗는 모따기 원기둥. */
export function createPinGeometry(radius: number, length: number, baseSegments = DEFAULT_HARDWARE_SEGMENTS): THREE.BufferGeometry {
  const out: number[] = [];
  pushRevolved(out, rodProfile(radius, 0, length, radius * 0.2), ringSegments(radius, baseSegments));
  return finish(out);
}

/** 필러(플레이트 사이 기둥): 원점이 중앙, 축이 Z인 모따기 원기둥. */
export function createPillarGeometry(radius: number, length: number, baseSegments = DEFAULT_HARDWARE_SEGMENTS): THREE.BufferGeometry {
  const out: number[] = [];
  pushRevolved(out, rodProfile(radius, -length / 2, length / 2, radius * 0.12), ringSegments(radius, baseSegments));
  return finish(out);
}

/**
 * 스터드(레버 피벗대): 원점이 플레이트에 닿는 밑면 중심. 넓은 받침 칼라 위에 반지름 radius의 포스트가 +Z로 선다.
 * plain이면 칼라 없는 압입 기둥이다(판 바로 위에서 휠이 도는 고정 축).
 */
export function createStudGeometry(
  radius: number, height: number, baseSegments = DEFAULT_HARDWARE_SEGMENTS, plain = false,
): THREE.BufferGeometry {
  if (plain) {
    const rod: number[] = [];
    pushRevolved(rod, rodProfile(radius, 0, height, radius * 0.12), ringSegments(radius, baseSegments));
    return finish(rod);
  }
  const collarR = radius * 1.6;
  const collarH = Math.min(height * 0.3, radius * 0.6);
  const c = Math.min(radius * 0.12, collarH * 0.4);
  const profile: RZ[] = [
    [0, 0], [collarR - c, 0], [collarR, c], [collarR, collarH - c], [collarR - c, collarH],
    [radius, collarH], [radius, height - c], [radius - c, height], [0, height],
  ];
  const out: number[] = [];
  pushRevolved(out, profile, ringSegments(collarR, baseSegments));
  return finish(out);
}

/** 와셔: 원점이 밑면 중심, +Z로 thickness만큼 두꺼운 모따기 링. */
export function createWasherGeometry(
  innerRadius: number, outerRadius: number, thickness: number, baseSegments = DEFAULT_HARDWARE_SEGMENTS,
): THREE.BufferGeometry {
  const c = Math.min(thickness * 0.25, (outerRadius - innerRadius) * 0.2);
  const profile: RZ[] = [
    [innerRadius, 0], [outerRadius - c, 0], [outerRadius, c], [outerRadius, thickness - c],
    [outerRadius - c, thickness], [innerRadius, thickness],
  ];
  const out: number[] = [];
  pushRevolved(out, profile, ringSegments(outerRadius, baseSegments));
  return finish(out);
}

/**
 * 센터 튜브(축 +Z, 월드 z). 아래 끝의 턱(collar, z bottom~collarTop)이 관에 끼워 도는 휠을 받치고, 관은 zTop까지 올라간다.
 */
export function createCenterTubeGeometry(
  dims: { inner: number; outer: number; collar: number; bottom: number; collarTop: number }, zTop: number,
  baseSegments = DEFAULT_HARDWARE_SEGMENTS,
): THREE.BufferGeometry {
  const out: number[] = [];
  pushRevolved(out, [
    [dims.inner, dims.bottom], [dims.collar, dims.bottom], [dims.collar, dims.collarTop], [dims.outer, dims.collarTop],
    [dims.outer, zTop], [dims.inner, zTop],
  ], ringSegments(dims.outer, baseSegments));
  return finish(out);
}
