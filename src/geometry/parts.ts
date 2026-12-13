// 무브먼트/케이스 공용 부품 제너레이터 (브릿지, 보석, 나사, 해머, 공, 컬럼 휠, 케이스류)
import * as THREE from 'three';
import { mergeGeometries as mergeGeometriesUtil } from 'three/addons/utils/BufferGeometryUtils.js';

/** 루비 베어링 + 골드 샤통 링 */
export function createJewel(radius: number, mats: { ruby: THREE.Material; polishedGold: THREE.Material }): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.85, radius * 0.7, 16), mats.ruby);
  stone.rotation.x = Math.PI / 2;
  const chaton = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.25, radius * 0.3, 8, 20), mats.polishedGold);
  g.add(stone, chaton);
  return g;
}

/** 일자 홈 머리 나사 지오메트리 (머리가 +Z, 원점이 머리 표면) */
export function createScrewGeometry(headRadius: number, length: number): THREE.BufferGeometry {
  const head = new THREE.CylinderGeometry(headRadius, headRadius, headRadius * 0.5, 12);
  head.rotateX(Math.PI / 2);
  head.translate(0, 0, -headRadius * 0.25);
  const slot = new THREE.BoxGeometry(headRadius * 1.9, headRadius * 0.3, headRadius * 0.2);
  slot.translate(0, 0, -headRadius * 0.02);
  const shaft = new THREE.CylinderGeometry(headRadius * 0.45, headRadius * 0.45, length, 8);
  shaft.rotateX(Math.PI / 2);
  shaft.translate(0, 0, -headRadius * 0.5 - length / 2);
  // 홈은 별도 메시 없이 음각 대신 얇은 어두운 박스를 겹쳐 시각 표현하는 대신, 여기서는 단일 지오메트리로 병합
  const merged = mergeGeometries([head, shaft, slot]);
  return merged;
}

/** 간단한 지오메트리 병합 (BufferGeometryUtils 대체, non-indexed 변환 후 이어붙임) */
function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const g of nonIndexed) total += g.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  let offset = 0;
  for (const g of nonIndexed) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    pos.set(p.array as Float32Array, offset * 3);
    nor.set(n.array as Float32Array, offset * 3);
    offset += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

export interface BridgeParams {
  /** 외곽 폴리곤 (XY, mm). 시계 반대 방향 */
  outline: Array<[number, number]>;
  /** 원형 구멍 목록 */
  holes?: Array<{ x: number; y: number; r: number }>;
  thickness: number;
  /** 모서리 라운딩 정도 (CatmullRom 보간, 기본 true) */
  rounded?: boolean;
}

/** 무브먼트 브릿지/플레이트: 외곽 스플라인 + 보석 구멍, 앙글라주 느낌의 베벨 */
export function createBridgeGeometry(params: BridgeParams): THREE.ExtrudeGeometry {
  let points: THREE.Vector2[];
  if (params.rounded ?? true) {
    const v3 = params.outline.map(([x, y]) => new THREE.Vector3(x, y, 0));
    const curve = new THREE.CatmullRomCurve3(v3, true, 'catmullrom', 0.6);
    points = curve.getPoints(params.outline.length * 8).map((p) => new THREE.Vector2(p.x, p.y));
  } else {
    points = params.outline.map(([x, y]) => new THREE.Vector2(x, y));
  }
  const shape = new THREE.Shape(points);
  for (const h of params.holes ?? []) {
    const hole = new THREE.Path();
    hole.absarc(h.x, h.y, h.r, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: params.thickness,
    bevelEnabled: true,
    bevelThickness: params.thickness * 0.18,
    bevelSize: params.thickness * 0.22,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -params.thickness / 2);
  return geo;
}

/** 원형 메인 플레이트 (스켈레톤 컷아웃 포함 가능) */
export function createMainPlateGeometry(radius: number, thickness: number, cutouts: Array<{ x: number; y: number; r: number }>): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  for (const c of cutouts) {
    const hole = new THREE.Path();
    hole.absarc(c.x, c.y, c.r, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: false, curveSegments: 48,
  });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/** 타격 해머: 피벗 팔(그레인 스틸) + 머리(폴리시 스틸). 원점이 피벗, 머리는 +Y 끝 */
export function createHammer(
  length: number, mats: { leverSteel: THREE.Material; polishedSteel: THREE.Material; pinion: THREE.Material },
): THREE.Group {
  const g = new THREE.Group();
  const armShape = new THREE.Shape();
  const w = length * 0.09;
  armShape.moveTo(-w, 0);
  armShape.quadraticCurveTo(-w * 1.4, length * 0.5, -w * 0.55, length);
  armShape.lineTo(w * 0.55, length);
  armShape.quadraticCurveTo(w * 1.4, length * 0.5, w, 0);
  armShape.absarc(0, 0, w, 0, Math.PI, false);
  armShape.closePath();
  const arm = new THREE.Mesh(
    new THREE.ExtrudeGeometry(armShape, { depth: length * 0.07, bevelEnabled: false }),
    mats.leverSteel,
  );
  arm.position.z = -length * 0.035;
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(length * 0.28, length * 0.2, length * 0.16),
    mats.polishedSteel,
  );
  head.position.y = length;
  const pivot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.5, w * 0.5, length * 0.2, 10), mats.pinion);
  pivot.rotation.x = Math.PI / 2;
  g.add(arm, head, pivot);
  return g;
}

/**
 * 차임 공(gong) 세트: 무브먼트 둘레를 도는 열린 원호 와이어들.
 * count개가 반지름을 조금씩 달리하며 겹치고, 각 공은 약 320° 원호.
 */
export function createGongs(
  count: number, baseRadius: number, mat: THREE.Material, tubeSegments = 120,
): { group: THREE.Group; gongs: THREE.Mesh[] } {
  const group = new THREE.Group();
  const gongs: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const r = baseRadius - i * baseRadius * 0.035;
    class GongCurve extends THREE.Curve<THREE.Vector3> {
      constructor() {
        super();
      }
      override getPoint(t: number): THREE.Vector3 {
        const a = t * Math.PI * 2 * 0.89 + 0.35;
        return new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), 0);
      }
    }
    const tube = new THREE.TubeGeometry(new GongCurve(), tubeSegments, baseRadius * 0.008 + 0.06, 6, false);
    const mesh = new THREE.Mesh(tube, mat);
    mesh.position.z = i * baseRadius * 0.018;
    // 열린 원호(closed=false)라 단면 스텐실 캡 대상에서 제외한다(고정 블록은 닫힌 Box라 제외 안 함).
    mesh.userData.noStencilCap = true;
    group.add(mesh);
    gongs.push(mesh);
  }
  // 공 고정 블록
  const block = new THREE.Mesh(
    new THREE.BoxGeometry(baseRadius * 0.12, baseRadius * 0.08, baseRadius * 0.1),
    mat,
  );
  block.position.set(baseRadius * Math.cos(0.35), baseRadius * Math.sin(0.35), baseRadius * 0.03);
  group.add(block);
  return { group, gongs };
}

/** 크로노그래프 컬럼 휠: 별형 래칫 베이스 + 기둥들 */
export function createColumnWheel(radius: number, columns: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // 별형 래칫 베이스
  const star = new THREE.Shape();
  const teeth = columns * 2;
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 1) / teeth) * Math.PI * 2;
    const rOut = radius;
    const rIn = radius * 0.7;
    if (i === 0) star.moveTo(rOut * Math.cos(a0), rOut * Math.sin(a0));
    else star.lineTo(rOut * Math.cos(a0), rOut * Math.sin(a0));
    star.lineTo(rIn * Math.cos((a0 + a1) / 2), rIn * Math.sin((a0 + a1) / 2));
  }
  star.closePath();
  const base = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: radius * 0.25, bevelEnabled: false }), mat);
  // 기둥
  const colGeo = new THREE.BoxGeometry(radius * 0.22, radius * 0.28, radius * 0.55);
  for (let i = 0; i < columns; i++) {
    const a = (i / columns) * Math.PI * 2;
    const c = new THREE.Mesh(colGeo, mat);
    c.position.set(radius * 0.62 * Math.cos(a), radius * 0.62 * Math.sin(a), radius * 0.5);
    c.rotation.z = a;
    g.add(c);
  }
  g.add(base);
  return g;
}

/** 와인딩 크라운: 널링(세로 홈) 처리된 원통. 축이 +Y */
export function createCrown(radius: number, height: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const bodyGeo = new THREE.CylinderGeometry(radius, radius * 0.92, height, 24);
  const ridgeGeo = new THREE.BoxGeometry(radius * 0.12, height * 0.95, radius * 0.14);
  const ridges = 22;
  // 널링 리지 22개 + 본체 원통을 지오메트리 1개로 합쳐 드로우콜을 줄인다 (재질이 모두 동일).
  const partGeos: THREE.BufferGeometry[] = [bodyGeo];
  for (let i = 0; i < ridges; i++) {
    const a = (i / ridges) * Math.PI * 2;
    const rg = ridgeGeo.clone();
    rg.rotateY(-a);
    rg.translate(radius * Math.cos(a), 0, radius * Math.sin(a));
    partGeos.push(rg);
  }
  const bodyMerged = mergeGeometriesUtil(partGeos);
  const body = new THREE.Mesh(bodyMerged, mat);
  // 바닥이 열린 반구 대신 완전한 구를 쓴다 — 하반부는 본체 안에 숨어 보이지 않는다.
  const cap = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.95, 24, 12), mat);
  cap.position.y = height / 2;
  g.add(body, cap);
  return g;
}

/** 회중시계 케이스 밴드: 프로파일 회전체(Lathe). 속이 빈 링이 되도록 외벽+내벽을 폐루프로 잇는다. */
export function createCaseBand(outerRadius: number, height: number, mat: THREE.Material): THREE.Mesh {
  const h2 = height / 2;
  const wallThickness = 3;
  // 옆에서 본 단면: 살짝 볼록한 배럴 형태
  const steps = 14;
  const outerPts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const z = -h2 + height * t;
    const bulge = Math.sin(t * Math.PI) * outerRadius * 0.035;
    outerPts.push(new THREE.Vector2(outerRadius + bulge, z));
  }
  // 내벽: 외벽과 같은 곡선을 반지름만 줄여 역순으로 이어 붙인다(위→아래) — 벽 두께가 생긴 채
  // 첫 점으로 되돌아오는 폐루프가 되므로 Lathe가 속이 찬 회전체(관 모양)를 만든다.
  const pts: THREE.Vector2[] = [...outerPts];
  for (let i = steps; i >= 0; i--) {
    const p = outerPts[i];
    pts.push(new THREE.Vector2(p.x - wallThickness, p.y));
  }
  pts.push(outerPts[0].clone());
  const geo = new THREE.LatheGeometry(pts, 96);
  geo.rotateX(Math.PI / 2); // Lathe는 Y축 회전체 → 시계 축(Z)에 맞춤
  return new THREE.Mesh(geo, mat);
}

/** 베젤 링 (앞/뒤 글라스 둘레) */
export function createBezel(outerRadius: number, innerRadius: number, thickness: number, mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: true, bevelThickness: thickness * 0.3,
    bevelSize: thickness * 0.3, bevelSegments: 2, curveSegments: 48,
  });
  geo.translate(0, 0, -thickness / 2);
  return new THREE.Mesh(geo, mat);
}

/** 사파이어 글라스 (살짝 돔형). 림이 z=0 평면, 돔이 +Z 방향, 림 반지름 = radius */
export function createSapphire(radius: number, mat: THREE.Material): THREE.Mesh {
  const height = radius * 0.12;
  const pts: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // 림(radius, 0)에서 정점(0, height)으로 가는 타원 단면
    pts.push(new THREE.Vector2(radius * Math.cos((t * Math.PI) / 2), height * Math.sin((t * Math.PI) / 2)));
  }
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

/** 회중시계 보우(고리) + 펜던트 */
export function createBow(radius: number, tube: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius, tube, 12, 48, Math.PI * 1.25);
  geo.rotateZ(Math.PI * (1 - 1.25) / 2 + Math.PI / 2 - Math.PI * 0.125);
  const mesh = new THREE.Mesh(geo, mat);
  // 부분 토러스(열린 원호)라 단면 스텐실 캡 대상에서 제외한다.
  mesh.userData.noStencilCap = true;
  return mesh;
}
