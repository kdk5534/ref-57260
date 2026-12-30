// 무브먼트 공용 부품 제너레이터 (브릿지, 공, 컬럼 휠)
import * as THREE from 'three';
import {
  SolidBuilder, pushPlate, pushSeat, pushBoss, seatReach, offsetLoop, circlePoints, ringSteps, detailSteps,
  createFlatPartGeometry, defaultChamfer, PIVOT_HOLE_RADIUS, type PlateSeat,
} from './flatPart';
import { SCREW_SIZES } from './hardware';
import { mergeSolids } from './cageParts';
import { tube } from './handWheel';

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
  // 0 = 외곽·관통 구멍(두 면 모두), ±1 = 막힌 자리(그 면에만 윤곽이 있다).
  const faces = [0, ...holes.map(() => 0), ...seats.map((s) => (s.holeRadius === 0 ? s.side : 0))];
  const limit = (i: number, j: number, flesh: number): void => {
    // 서로 반대 면에 판 막힌 자리끼리는 살이 두께로 갈라져 있어 모따기를 줄일 까닭이 없다.
    if (faces[i] * faces[j] === -1) return;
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
    if (rims.back) (seat.side > 0 ? bottom : top).push(rims.back);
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

/** 반지름 r인 원호(a0 → a1, 반시계)를 따라가는 공 와이어 하나. */
export function createArcWire(r: number, a0: number, a1: number, wireRadius: number, arcSegments: number): THREE.BufferGeometry {
  const b = new SolidBuilder();
  pushArcWire(b, r, a0, a1, wireRadius, arcSegments, Math.max(8, Math.round(arcSegments / 12)));
  return b.build();
}

/**
 * 공 와이어가 시작하는 각도(rad). 공 블록(힐)이 이 방향에 놓이고, 그 시계 방향 쪽 열린 자리에 해머의 아버와 핀 드럼이 선다.
 */
export const GONG_START = (-38.5 * Math.PI) / 180;

/** 공 블록 나사 귀(블록 바깥쪽의 낮은 턱)의 높이(mm). 나사 머리가 여기 앉아 생크 2.4가 블록을 지나 플레이트에 1.2 박힌다. */
const GONG_BLOCK_EAR = 1.2;

/**
 * 차임 공(gong) 세트: 무브먼트 둘레를 도는 열린 원호 와이어들.
 * count개가 반지름을 조금씩 달리하며 겹치고, 각 공은 약 320° 원호의 원형 단면 와이어다. 바깥 공일수록 높다
 * (공 i의 z = (count − 1 − i) × 0.018 × baseRadius) — 해머는 제 공의 높이에 누워 와이어를 안쪽에서 바깥으로 치므로, 팔이
 * 지나가는 안쪽 공이 더 낮아야 한다.
 * 와이어 뿌리는 공 블록(힐) 하나에 모여 박히고, 블록은 나사 2개(SCREW_SIZES.gongBlock)로 고정한다 —
 * 나사 자리(그룹 로컬 좌표, 바깥쪽 귀 윗면의 점)를 blockScrews로 돌려준다. blockBottom은 블록 밑면의 그룹 로컬 z
 * (그룹을 플레이트 면 − blockBottom에 놓으면 블록이 플레이트에 앉는다), wireRadius는 와이어 단면 반지름, radii는 공마다 원호 반지름이다.
 */
export function createGongs(
  count: number, baseRadius: number, mat: THREE.Material, tubeSegments = 120, spans: readonly number[] = [],
): {
  group: THREE.Group; gongs: THREE.Mesh[]; blockScrews: Array<{ x: number; y: number; z: number }>;
  blockBottom: number; wireRadius: number; radii: number[];
} {
  const group = new THREE.Group();
  const gongs: THREE.Mesh[] = [];
  const wireRadius = baseRadius * 0.008 + 0.06;
  const radial = Math.max(8, Math.round(tubeSegments / 12));
  const radiusOf = (i: number): number => baseRadius - i * baseRadius * 0.035;
  const zOf = (i: number): number => (count - 1 - i) * baseRadius * 0.018;
  for (let i = 0; i < count; i++) {
    const b = new SolidBuilder();
    pushArcWire(b, radiusOf(i), GONG_START, GONG_START + Math.PI * 2 * (spans[i] ?? 0.89), wireRadius, tubeSegments, radial);
    const mesh = new THREE.Mesh(b.build(), mat);
    mesh.position.z = zOf(i);
    group.add(mesh);
    gongs.push(mesh);
  }
  // 공 블록(힐): 와이어 뿌리 전부를 무는 막대 블록. 로컬 +X가 방사 방향, +Y가 와이어가 뻗어 나가는 방향이다.
  // 와이어는 블록을 가로질러 박히고 뿌리 끝이 뒷면으로 조금 나온다. 윗면은 와이어마다 단이 져서, 바깥 공을 치러 가는 해머의
  // 팔이 안쪽 단 위를 지난다. 바깥쪽에 붙은 낮은 귀에 나사 둘이 나란히 앉는다. 밑면이 플레이트에 앉는다.
  const head = SCREW_SIZES.gongBlock.headRadius;
  const wall = 0.15;
  const back = 0.1;
  const margin = wireRadius + 0.1;
  const zLow = -margin;
  const uIn = radiusOf(count - 1) - wireRadius - wall;
  const uOut = radiusOf(0) + wireRadius + wall;
  const front = back + head * 2 + 0.7;
  // 단은 이웃한 두 와이어 사이에서 바깥 와이어 쪽으로 붙는다.
  const stepAt = (i: number): number => radiusOf(i) - wireRadius - 0.14;
  const zHigh = zOf(0) + margin;
  const zc = (zLow + zHigh) / 2;
  const mid = (uIn + uOut) / 2;
  // 옆모습(방사·높이)을 그려 두께(front − back)로 세운 뒤, 두께 방향을 로컬 Y(와이어 방향)로 눕힌다.
  const profile = new THREE.Shape();
  const corner = (u: number, z: number): [number, number] => [u - mid, z - zc];
  profile.moveTo(...corner(uIn, zLow));
  profile.lineTo(...corner(uOut, zLow));
  profile.lineTo(...corner(uOut, zHigh));
  for (let i = 0; i + 1 < count; i++) {
    profile.lineTo(...corner(stepAt(i), zOf(i) + margin));
    profile.lineTo(...corner(stepAt(i), zOf(i + 1) + margin));
  }
  profile.lineTo(...corner(uIn, zOf(count - 1) + margin));
  profile.closePath();
  const body = createFlatPartGeometry(profile, front - back);
  body.applyMatrix4(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0),
  ));
  body.translate(mid, (back + front) / 2, zc);
  const pad = head * 2 + 0.5;
  const pitch = head * 2 + 0.4;
  const earFront = back + pad + pitch;
  const earIn = uOut - 0.2;
  const plate = new THREE.Shape();
  plate.moveTo(earIn, back);
  for (const [u, v] of [[uOut + pad, back], [uOut + pad, earFront], [earIn, earFront]] as const) plate.lineTo(u, v);
  plate.closePath();
  const ear = createFlatPartGeometry(plate, GONG_BLOCK_EAR).translate(0, 0, zLow + GONG_BLOCK_EAR / 2);
  const block = new THREE.Mesh(mergeSolids([body, ear]), mat);
  const cs = Math.cos(GONG_START);
  const sn = Math.sin(GONG_START);
  block.rotation.z = GONG_START;
  group.add(block);
  const u = uOut + pad / 2;
  const blockScrews = [back + pad / 2, back + pad / 2 + pitch].map((v) => (
    { x: u * cs - v * sn, y: u * sn + v * cs, z: zLow + GONG_BLOCK_EAR }
  ));
  return { group, gongs, blockScrews, blockBottom: zLow, wireRadius, radii: gongs.map((_, i) => radiusOf(i)) };
}

/** 컬럼 휠 밑동에 파인 아버 자리의 바닥 높이(휠 밑면 기준, mm). 아버 아래 끝이 여기에 앉는다. */
export function columnWheelSeatFloor(radius: number): number {
  return radius * 0.16 * 0.55;
}

export interface ColumnWheelOptions {
  /** 기둥의 반각(rad). 기본은 기둥과 골이 같은 폭이다. */
  half?: number;
  /** 기둥 안쪽 가운데에 기둥 높이로 선 허브의 바깥 반지름(mm). 부리가 골에 너무 깊이 떨어지지 않게 받친다. */
  hub?: number;
  /** 래칫의 잇수, 골에서 다음 골까지 가운데 이끝이 놓이는 자리(0~1), 골 0의 방위(rad). */
  teeth?: number;
  lean?: number;
  valley?: number;
}

/**
 * 크로노그래프 컬럼 휠: 래칫 톱니 밑동(z 0 ~ 0.16r) 위에 사다리꼴 기둥들이 솟은 한 몸 솔리드. 원점이 축이다.
 * 밑동 가운데는 위에서 아버가 앉는 자리(arborBore)를 파고, 그 바닥을 아래에서 조이는 숄더 나사의 축부 구멍으로 뚫는다.
 */
export function createColumnWheel(
  radius: number, columns: number, mat: THREE.Material, arborBore = 0, o: ColumnWheelOptions = {},
): THREE.Group {
  const g = new THREE.Group();
  const b = new SolidBuilder();
  const zBase = radius * 0.16;
  const zTop = radius * 0.55;
  // 래칫 톱니: 골에서 가파른 면으로 이끝에 오른 뒤 완만한 등을 타고 다음 골로 내려간다(lean이 0.5를 넘으면 반대로 돈다).
  const root = radius * 0.82;
  const { teeth = columns * 2, lean = 0.25, valley = 0, hub } = o;
  const outline: THREE.Vector2[] = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = valley + (i / teeth) * Math.PI * 2;
    const a1 = valley + ((i + lean) / teeth) * Math.PI * 2;
    outline.push(new THREE.Vector2(root * Math.cos(a0), root * Math.sin(a0)));
    outline.push(new THREE.Vector2(radius * Math.cos(a1), radius * Math.sin(a1)));
  }
  // 기둥: 고리 조각(안쪽이 좁은 사다리꼴). 기둥 i의 중심이 i × 2π/columns에 놓인다.
  const outer = radius * 0.73;
  const inner = radius * 0.5;
  const half = o.half ?? Math.PI / columns / 2;
  const arcSteps = Math.ceil((detailSteps(4, 2) * half) / (Math.PI / 12));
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
    bottom.push(seat.back!);
  }
  pushPlate(b, { points: outline, chamfer: defaultChamfer(zBase) }, [], 0, zBase, { top, bottom });
  const wheel = b.build();
  const geo = hub ? mergeSolids([wheel, tube(arborBore + 0.06, hub, zBase - 0.03, zTop)]) : wheel;
  geo.userData.boreRadius = arborBore;
  g.add(new THREE.Mesh(geo, mat));
  return g;
}
