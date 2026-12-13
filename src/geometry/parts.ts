// 무브먼트/케이스 공용 부품 제너레이터 (브릿지, 해머, 공, 컬럼 휠, 케이스류)
import * as THREE from 'three';
import { mergeGeometries as mergeGeometriesUtil } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  SolidBuilder, pushPlate, pushSeat, pushBoss, seatReach, offsetLoop, circlePoints, boreLoop, ringSteps, detailSteps,
  createFlatPartGeometry, arcLineTo, defaultChamfer, PIVOT_EYE_RADIUS, PIVOT_HOLE_RADIUS, type PlateSeat,
} from './flatPart';
import { SCREW_SIZES } from './hardware';

export interface BridgeParams {
  /** 외곽 폴리곤 (XY, mm). 시계 반대 방향 */
  outline: Array<[number, number]>;
  /** 원형 구멍 목록 */
  holes?: Array<{ x: number; y: number; r: number }>;
  /** 한쪽 면에서 파는 자리(보석 카운터보어·나사 카운터싱크). 좌표는 브릿지 로컬이다. */
  seats?: readonly PlateSeat[];
  thickness: number;
  /** 모서리 라운딩 정도 (CatmullRom 보간, 기본 true) */
  rounded?: boolean;
}

/** 브릿지 앞뒤 면 베벨 두께(브릿지 두께 대비 비율). */
const BRIDGE_BEVEL_THICKNESS = 0.18;
/** 브릿지 외곽 앙글라주의 가로 폭(브릿지 두께 대비 비율). 측벽은 외곽선에서 이만큼 바깥에 선다. */
const BRIDGE_ANGLAGE = 0.22;
/** 메인 플레이트 외곽·컷아웃 앙글라주의 가로 폭(플레이트 두께 대비 비율). */
const PLATE_ANGLAGE = 0.19;
/** 자리(카운터보어·카운터싱크) 가장자리 모따기의 가로 폭(mm). */
const SEAT_CHAMFER = 0.07;
/** 마주 보는 두 모따기가 그 사이 살의 폭에서 차지할 수 있는 최대 비율. 넘으면 둘을 같은 비율로 줄인다. */
const WALL_SHARE = 0.9;

/** 브릿지 윗면·아랫면이 중심 평면에서 떨어진 거리(베벨 포함). 나사·보석을 브릿지 면에 맞춰 앉힐 때 쓴다. */
export function bridgeFaceOffset(thickness: number): number {
  return thickness * (0.5 + BRIDGE_BEVEL_THICKNESS);
}

/** 점 (x, y)에서 닫힌 윤곽까지의 최단 거리. */
function distanceToLoop(x: number, y: number, loop: readonly THREE.Vector2[]): number {
  let best = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
  }
  return best;
}

/** 큰 원(플레이트 외곽·컷아웃)의 둘레 분할 수. 반지름이 커도 96칸(품질 배율 적용)을 넘기지 않는다. */
function rimSteps(radius: number): number {
  return Math.min(ringSteps(radius), detailSteps(96));
}

/**
 * 외곽(측벽 윤곽)·관통 구멍·자리로 이루어진 판을 z0~z1에 세운다. 윤곽마다 원하는 모따기 폭을 받되,
 * 두 윤곽 사이 살이 두 모따기를 담기에 좁으면(구멍이 외곽 가까이 붙은 얇은 벽) 둘을 같은 비율로 줄인다 —
 * 들인 윤곽끼리 겹쳐 캡이 깨지는 일이 없다.
 */
function buildPanel(
  wall: THREE.Vector2[], wallChamfer: number,
  holes: ReadonlyArray<{ x: number; y: number; r: number }>, holeChamfer: (r: number) => number,
  seats: readonly PlateSeat[], z0: number, z1: number,
): THREE.BufferGeometry {
  // 0 = 외곽, 그 뒤로 관통 구멍, 그 뒤로 자리. 자리는 열린 쪽 다각형이 닿는 반지름으로 본다(반대쪽 면의 구멍은 그보다 작다).
  const circles = [...holes, ...seats.map((s) => ({ x: s.x, y: s.y, r: seatReach(s.radius) }))];
  const wanted = [wallChamfer, ...holes.map((h) => holeChamfer(h.r)), ...seats.map(() => SEAT_CHAMFER)];
  const share = wanted.map(() => 1);
  const limit = (i: number, j: number, flesh: number): void => {
    const k = Math.max(0, (WALL_SHARE * flesh) / (wanted[i] + wanted[j]));
    share[i] = Math.min(share[i], k);
    share[j] = Math.min(share[j], k);
  };
  circles.forEach((c, i) => {
    limit(0, i + 1, distanceToLoop(c.x, c.y, wall) - c.r);
    for (let j = 0; j < i; j++) limit(j + 1, i + 1, Math.hypot(c.x - circles[j].x, c.y - circles[j].y) - c.r - circles[j].r);
  });
  const chamfer = wanted.map((w, i) => w * share[i]);

  const b = new SolidBuilder();
  const top: THREE.Vector2[][] = [];
  const bottom: THREE.Vector2[][] = [];
  seats.forEach((seat, k) => {
    const rims = pushSeat(b, seat, chamfer[1 + holes.length + k], z0, z1);
    (seat.side > 0 ? top : bottom).push(rims.open);
    (seat.side > 0 ? bottom : top).push(rims.back);
  });
  pushPlate(
    b, { points: wall, chamfer: chamfer[0] },
    holes.map((h, k) => ({ points: circlePoints(h.r, rimSteps(h.r), h.x, h.y), chamfer: chamfer[1 + k] })),
    z0, z1, { top, bottom },
  );
  return b.build();
}

/**
 * 무브먼트 브릿지: 외곽 스플라인을 따라 넓은 앙글라주를 두른 워터타이트 판. 윗면·아랫면의 가장자리가 외곽선이고
 * 측벽은 앙글라주 폭만큼 바깥에 선다. 두께 중심이 z = 0, 면은 ±bridgeFaceOffset(thickness)에 있다.
 */
export function createBridgeGeometry(params: BridgeParams): THREE.BufferGeometry {
  let points: THREE.Vector2[];
  if (params.rounded ?? true) {
    const v3 = params.outline.map(([x, y]) => new THREE.Vector3(x, y, 0));
    const curve = new THREE.CatmullRomCurve3(v3, true, 'catmullrom', 0.6);
    // 닫힌 곡선이라 끝점이 첫 점과 겹친다 — 뺀다.
    points = curve.getPoints(params.outline.length * detailSteps(8, 4)).slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y));
  } else {
    points = params.outline.map(([x, y]) => new THREE.Vector2(x, y));
  }
  const anglage = params.thickness * BRIDGE_ANGLAGE;
  const face = bridgeFaceOffset(params.thickness);
  return buildPanel(
    offsetLoop(points, anglage), anglage,
    params.holes ?? [], (r) => Math.min(anglage / 2, r / 4),
    params.seats ?? [], -face, face,
  );
}

/**
 * 원형 메인 플레이트: 스켈레톤 컷아웃을 관통시키고 외곽·컷아웃 둘레에 앙글라주를 두른 워터타이트 판.
 * seats는 한쪽 면에서 파는 자리(플레이트 나사 카운터싱크 등)다.
 */
export function createMainPlateGeometry(
  radius: number, thickness: number, cutouts: Array<{ x: number; y: number; r: number }>,
  seats: readonly PlateSeat[] = [],
): THREE.BufferGeometry {
  const anglage = thickness * PLATE_ANGLAGE;
  return buildPanel(
    circlePoints(radius, rimSteps(radius)), anglage, cutouts, () => anglage, seats, -thickness / 2, thickness / 2,
  );
}

/**
 * 타격 해머: 피벗 눈·팔·머리가 한 몸인 블랙 폴리시 스틸 솔리드. 원점이 피벗이고 피벗 축은 로컬 X다
 * (키네마틱스가 rotation.x로 흔든다). 팔은 +Y로 뻗고, 머리는 +Y 끝에서 −Z 쪽 타격면으로 공을 친다.
 * 옆모습(YZ 평면)을 그려 X 방향으로 세운 판이라 눈의 피벗 구멍이 X축을 따라 뚫린다.
 */
export function createHammer(length: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const b = new SolidBuilder();
  // 옆모습 좌표: (u, v) = (로컬 Y, 로컬 Z)
  const rootHalf = length * 0.036;
  const tipHalf = length * 0.026;
  const a = Math.asin(rootHalf / PIVOT_EYE_RADIUS);
  const arm = new THREE.Shape();
  arm.moveTo(PIVOT_EYE_RADIUS * Math.cos(a), rootHalf);
  arcLineTo(arm, 0, 0, PIVOT_EYE_RADIUS, a, Math.PI * 2 - a);
  arm.lineTo(length * 0.95, -tipHalf);
  arm.lineTo(length * 0.95, tipHalf);
  arm.closePath();
  const armT = hammerEyeHalfThickness(length) * 2;
  pushPlate(
    b, { points: arm.getPoints(), chamfer: defaultChamfer(armT) },
    [{ points: boreLoop(PIVOT_HOLE_RADIUS), chamfer: PIVOT_HOLE_RADIUS * 0.25 }], -armT / 2, armT / 2,
  );
  // 머리: 팔보다 두꺼운 덩어리. 아래 앞 모서리를 눕혀 타격면이 공에 먼저 닿는다. 팔 끝이 머리 속에 묻힌다.
  const head = [
    [0.88, 0.055], [1.06, 0.08], [1.1, 0.04], [1.1, -0.05], [1.06, -0.08], [0.94, -0.08], [0.88, -0.03],
  ].map(([u, v]) => new THREE.Vector2(u * length, v * length));
  const headT = length * 0.2;
  pushPlate(b, { points: head, chamfer: 0.07 }, [], -headT / 2, headT / 2);
  const geo = b.build();
  // 옆모습의 (u, v, 두께)를 로컬 (Y, Z, X)로 세운다.
  geo.applyMatrix4(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0),
  ));
  g.add(new THREE.Mesh(geo, mat));
  return g;
}

/** 해머 눈의 옆면(피벗 나사 머리가 앉는 면)이 피벗 축(로컬 X)에서 떨어진 거리. */
export function hammerEyeHalfThickness(length: number): number {
  return length * 0.04;
}

/**
 * 반지름 r인 원호(a0 → a1, 반시계)를 따라가는 원형 단면 와이어를 양 끝까지 막은 솔리드로 쌓는다.
 * 원호는 z = 0 평면에 놓인다.
 */
function pushArcWire(
  b: SolidBuilder, r: number, a0: number, a1: number, wireRadius: number, arcSegments: number, radialSegments: number,
): void {
  const rings: number[][] = [];
  for (let s = 0; s <= arcSegments; s++) {
    const a = a0 + ((a1 - a0) * s) / arcSegments;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const ring: number[] = [];
    for (let k = 0; k < radialSegments; k++) {
      const phi = (k / radialSegments) * Math.PI * 2;
      const cr = Math.cos(phi);
      const nz = Math.sin(phi);
      ring.push(b.vertex((r + wireRadius * cr) * ca, (r + wireRadius * cr) * sa, wireRadius * nz, cr * ca, cr * sa, nz));
    }
    rings.push(ring);
  }
  for (let s = 0; s < arcSegments; s++) {
    for (let k = 0; k < radialSegments; k++) {
      const m = (k + 1) % radialSegments;
      b.triangle(rings[s][k], rings[s + 1][k], rings[s][m]);
      b.triangle(rings[s + 1][k], rings[s + 1][m], rings[s][m]);
    }
  }
  // 끝 마개: 끝 단면을 부채꼴로 막는다. 시작 쪽은 −접선, 끝 쪽은 +접선을 향한다.
  for (const [a, sign] of [[a0, -1], [a1, 1]]) {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const tx = -sa * sign;
    const ty = ca * sign;
    const center = b.vertex(r * ca, r * sa, 0, tx, ty, 0);
    const rim: number[] = [];
    for (let k = 0; k < radialSegments; k++) {
      const phi = (k / radialSegments) * Math.PI * 2;
      const cr = Math.cos(phi);
      rim.push(b.vertex((r + wireRadius * cr) * ca, (r + wireRadius * cr) * sa, wireRadius * Math.sin(phi), tx, ty, 0));
    }
    for (let k = 0; k < radialSegments; k++) {
      const m = (k + 1) % radialSegments;
      if (sign < 0) b.triangle(center, rim[k], rim[m]);
      else b.triangle(center, rim[m], rim[k]);
    }
  }
}

/** 공 와이어가 시작하는 각도(rad). 공 블록(힐)이 이 방향에 놓인다. */
const GONG_START = 0.35;

/**
 * 차임 공(gong) 세트: 무브먼트 둘레를 도는 열린 원호 와이어들.
 * count개가 반지름을 조금씩 달리하며 겹치고, 각 공은 약 320° 원호의 원형 단면 와이어다.
 * 와이어 뿌리는 공 블록(힐) 하나에 모여 박히고, 블록은 나사 2개(SCREW_SIZES.gongBlock)로 고정한다 —
 * 나사 자리(그룹 로컬 좌표, 블록 윗면 위의 점)를 blockScrews로 돌려준다.
 */
export function createGongs(
  count: number, baseRadius: number, mat: THREE.Material, tubeSegments = 120,
): { group: THREE.Group; gongs: THREE.Mesh[]; blockScrews: Array<{ x: number; y: number; z: number }> } {
  const group = new THREE.Group();
  const gongs: THREE.Mesh[] = [];
  const wireRadius = baseRadius * 0.008 + 0.06;
  const radial = Math.max(8, Math.round(tubeSegments / 12));
  const radiusOf = (i: number): number => baseRadius - i * baseRadius * 0.035;
  const zOf = (i: number): number => i * baseRadius * 0.018;
  for (let i = 0; i < count; i++) {
    const b = new SolidBuilder();
    pushArcWire(b, radiusOf(i), GONG_START, GONG_START + Math.PI * 2 * 0.89, wireRadius, tubeSegments, radial);
    const mesh = new THREE.Mesh(b.build(), mat);
    mesh.position.z = zOf(i);
    group.add(mesh);
    gongs.push(mesh);
  }
  // 공 블록(힐): 와이어 뿌리 전부를 무는 막대 블록. 로컬 +X가 방사 방향, +Y가 와이어가 뻗어 나가는 방향이다.
  // 와이어는 블록을 가로질러 박히고 뿌리 끝이 뒷면으로 조금 나온다. 와이어 열의 안팎 끝에 나사 자리가 하나씩 있다.
  const head = SCREW_SIZES.gongBlock.headRadius;
  const pad = head * 2 + 0.5;
  const uIn = radiusOf(count - 1) - wireRadius - pad;
  const uOut = radiusOf(0) + wireRadius + pad;
  const halfLength = (uOut - uIn) / 2;
  const back = 0.1;
  const screwV = back + head + 0.35;
  const front = screwV + head + 0.35;
  const corner = 0.3;
  const outline = new THREE.Shape();
  outline.moveTo(-halfLength + corner, back);
  outline.lineTo(halfLength - corner, back);
  outline.absarc(halfLength - corner, back + corner, corner, -Math.PI / 2, 0, false);
  outline.lineTo(halfLength, front - corner);
  outline.absarc(halfLength - corner, front - corner, corner, 0, Math.PI / 2, false);
  outline.lineTo(-halfLength + corner, front);
  outline.absarc(-halfLength + corner, front - corner, corner, Math.PI / 2, Math.PI, false);
  outline.lineTo(-halfLength, back + corner);
  outline.absarc(-halfLength + corner, back + corner, corner, Math.PI, Math.PI * 1.5, false);
  const margin = wireRadius * 2;
  const zLow = -margin;
  const zHigh = zOf(count - 1) + margin;
  const block = new THREE.Mesh(createFlatPartGeometry(outline, zHigh - zLow, { curveSegments: 4 }), mat);
  const mid = (uIn + uOut) / 2;
  const cs = Math.cos(GONG_START);
  const sn = Math.sin(GONG_START);
  block.position.set(mid * cs, mid * sn, (zLow + zHigh) / 2);
  block.rotation.z = GONG_START;
  group.add(block);
  const blockScrews = [uIn + pad / 2, uOut - pad / 2].map((u) => (
    { x: u * cs - screwV * sn, y: u * sn + screwV * cs, z: zHigh }
  ));
  return { group, gongs, blockScrews };
}

/** 컬럼 휠 밑동에 파인 아버 자리의 바닥 높이(휠 밑면 기준, mm). 아버 아래 끝이 여기에 앉는다. */
export function columnWheelSeatFloor(radius: number): number {
  return radius * 0.16 * 0.55;
}

/**
 * 크로노그래프 컬럼 휠: 래칫 톱니 밑동(z 0 ~ 0.16r) 위에 사다리꼴 기둥들이 솟은 한 몸 솔리드. 원점이 축이다.
 * 밑동 가운데는 위에서 아버가 앉는 자리(arborBore)를 파고, 그 바닥을 아래에서 조이는 숄더 나사의 축부 구멍으로 뚫는다.
 */
export function createColumnWheel(radius: number, columns: number, mat: THREE.Material, arborBore = 0): THREE.Group {
  const g = new THREE.Group();
  const b = new SolidBuilder();
  const zBase = radius * 0.16;
  const zTop = radius * 0.55;
  // 래칫 톱니: 기둥 수의 두 배. 이끝에서 완만한 등을 타고 이뿌리로 내려갔다가 가파른 면으로 다음 이끝에 오른다.
  const teeth = columns * 2;
  const root = radius * 0.82;
  const outline: THREE.Vector2[] = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.75) / teeth) * Math.PI * 2;
    outline.push(new THREE.Vector2(radius * Math.cos(a0), radius * Math.sin(a0)));
    outline.push(new THREE.Vector2(root * Math.cos(a1), root * Math.sin(a1)));
  }
  // 기둥: 원둘레의 절반을 차지하는 고리 조각(안쪽이 좁은 사다리꼴). 기둥 i의 중심이 i × 2π/columns에 놓인다.
  const outer = radius * 0.73;
  const inner = radius * 0.5;
  const half = Math.PI / columns / 2;
  const arcSteps = detailSteps(4, 2);
  const top: THREE.Vector2[][] = [];
  for (let i = 0; i < columns; i++) {
    const mid = (i / columns) * Math.PI * 2;
    const foot: THREE.Vector2[] = [];
    for (let k = 0; k <= arcSteps; k++) {
      const a = mid - half + (2 * half * k) / arcSteps;
      foot.push(new THREE.Vector2(outer * Math.cos(a), outer * Math.sin(a)));
    }
    for (let k = arcSteps; k >= 0; k--) {
      const a = mid - half + (2 * half * k) / arcSteps;
      foot.push(new THREE.Vector2(inner * Math.cos(a), inner * Math.sin(a)));
    }
    pushBoss(b, { points: foot, chamfer: 0.06 }, zBase, zTop);
    top.push(foot);
  }
  const bottom: THREE.Vector2[][] = [];
  if (arborBore > 0) {
    const seat = pushSeat(b, {
      x: 0, y: 0, side: 1, radius: arborBore, floor: columnWheelSeatFloor(radius), holeRadius: PIVOT_HOLE_RADIUS,
    }, 0.05, 0, zBase);
    top.push(seat.open);
    bottom.push(seat.back);
  }
  pushPlate(b, { points: outline, chamfer: defaultChamfer(zBase) }, [], 0, zBase, { top, bottom });
  const geo = b.build();
  geo.userData.boreRadius = arborBore;
  g.add(new THREE.Mesh(geo, mat));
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
