// 감김 정도(windLevel)에 따라 형태가 변하는 파라메트릭 태엽(메인스프링) 지오메트리
import * as THREE from 'three';
import {
  SolidBuilder, pushRevolved, pushPlate, createFlatPartGeometry, circlePoints, boreLoop, ringSteps, detailSteps,
  defaultChamfer, CHAMFER_SLOPE,
} from './flatPart';
import { crossing } from './involuteGear';
import { SCREW_SIZES } from './hardware';

export interface MainspringParams {
  /** 아버(중심축) 반지름, mm */
  arborRadius: number;
  /** 배럴 내벽 반지름, mm */
  barrelInnerRadius: number;
  /** 스프링 판 두께, mm */
  stripThickness: number;
  /** 스프링 판 높이(배럴 축 방향), mm */
  stripHeight: number;
  /** 감긴 바퀴 수 */
  coils: number;
  /** 한 바퀴당 샘플 수 (기본 48) */
  samplesPerTurn?: number;
}

/**
 * 태엽 지오메트리. setWindLevel(0~1)로 감김 상태를 실시간 변형한다.
 * 1 = 완전히 감김(코일이 아버에 밀착), 0 = 완전히 풀림(코일이 배럴 벽에 밀착).
 * 배럴 축은 +Z, 중심은 원점. 두께 있는 리본을 양 끝까지 막은 닫힌 솔리드다.
 * 안쪽 끝은 +X 방향에서 아버에, 바깥 끝은 드럼 벽에 늘 붙어 있다(끝에서 한 바퀴에 걸쳐 그 반지름으로 풀려 간다).
 */
export class MainspringGeometry {
  readonly geometry: THREE.BufferGeometry;
  private readonly params: Required<MainspringParams>;
  private readonly sampleCount: number;
  /** 샘플 j의 방향(cos, sin). 감김 정도와 무관하다. */
  private readonly dir: Float32Array;
  private windLevel = 1;

  constructor(params: MainspringParams) {
    this.params = { samplesPerTurn: 48, ...params };
    const n = Math.floor(this.params.coils * this.params.samplesPerTurn) + 1;
    this.sampleCount = n;
    this.geometry = new THREE.BufferGeometry();

    this.dir = new Float32Array(n * 2);
    for (let j = 0; j < n; j++) {
      const theta = (j / (n - 1)) * this.params.coils * Math.PI * 2;
      this.dir[j * 2] = Math.cos(theta);
      this.dir[j * 2 + 1] = Math.sin(theta);
    }

    // 4개 면(외측/내측/상면/하면) × 샘플당 2정점 + 양 끝 마개 4정점씩
    const vertsPerFace = n * 2;
    const capBase = vertsPerFace * 4;
    const positions = new Float32Array((capBase + 8) * 3);
    const normals = new Float32Array((capBase + 8) * 3);
    const indices: number[] = [];
    for (let f = 0; f < 4; f++) {
      const base = f * vertsPerFace;
      for (let j = 0; j < n - 1; j++) {
        const a = base + j * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    indices.push(capBase, capBase + 1, capBase + 2, capBase, capBase + 2, capBase + 3);
    indices.push(capBase + 4, capBase + 6, capBase + 5, capBase + 4, capBase + 7, capBase + 6);

    // 법선은 감김 정도와 무관하다(옆면은 방사 방향, 위·아래는 ±Z, 마개는 끝의 접선 방향) — 한 번만 쓴다.
    const setN = (idx: number, x: number, y: number, z: number): void => {
      normals[idx * 3] = x;
      normals[idx * 3 + 1] = y;
      normals[idx * 3 + 2] = z;
    };
    for (let j = 0; j < n; j++) {
      const cx = this.dir[j * 2];
      const cy = this.dir[j * 2 + 1];
      for (let k = 0; k < 2; k++) {
        setN(j * 2 + k, cx, cy, 0);
        setN(vertsPerFace + j * 2 + k, -cx, -cy, 0);
        setN(2 * vertsPerFace + j * 2 + k, 0, 0, 1);
        setN(3 * vertsPerFace + j * 2 + k, 0, 0, -1);
      }
    }
    const last = (n - 1) * 2;
    for (let k = 0; k < 4; k++) {
      setN(capBase + k, this.dir[1], -this.dir[0], 0);
      setN(capBase + 4 + k, -this.dir[last + 1], this.dir[last], 0);
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    this.geometry.setIndex(indices);
    // 태엽은 어느 감김 상태에서도 배럴 안쪽 원기둥을 벗어나지 않는다 — 경계 구를 고정해 갱신마다 다시 구하지 않는다.
    this.geometry.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(), Math.hypot(this.params.barrelInnerRadius, this.params.stripHeight / 2),
    );
    this.setWindLevel(1);
  }

  /** 현재 감김 수준 [0,1] */
  get level(): number {
    return this.windLevel;
  }

  setWindLevel(w: number): void {
    this.windLevel = THREE.MathUtils.clamp(w, 0, 1);
    const p = this.params;
    const attr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    const n = this.sampleCount;
    const halfT = p.stripThickness / 2;
    const halfH = p.stripHeight / 2;
    const stride = n * 6; // 면 하나의 좌표 수(샘플당 2정점 × 3)

    // 코일 반지름 분포: 감김/풀림 두 상태의 팩킹 위치를 보간한다.
    const spacing = p.stripThickness * 1.35; // 코일 간 최소 간격
    const gap = p.stripThickness;
    const wound0 = p.arborRadius + gap;
    const unwound0 = p.barrelInnerRadius - gap - p.coils * spacing;
    const base0 = unwound0 + (wound0 - unwound0) * this.windLevel;
    // 양 끝이 붙는 반지름: 안쪽 끝은 아버 면, 바깥 끝은 드럼 내벽에 닿는다.
    const rIn = p.arborRadius + halfT;
    const rOut = p.barrelInnerRadius - halfT;

    for (let j = 0; j < n; j++) {
      const u = (j / (n - 1)) * p.coils; // 바퀴 단위 파라미터
      let r = base0 + u * spacing;
      if (u < 1) r = rIn + (r - rIn) * u * u * (3 - 2 * u);
      else if (u > p.coils - 1) {
        const v = p.coils - u;
        r = rOut + (r - rOut) * v * v * (3 - 2 * v);
      }
      const cx = this.dir[j * 2];
      const cy = this.dir[j * 2 + 1];
      const ox = (r + halfT) * cx;
      const oy = (r + halfT) * cy;
      const ix = (r - halfT) * cx;
      const iy = (r - halfT) * cy;

      // 면 0: 외측 (법선 +radial), 면 1: 내측 (-radial), 면 2: 상면 (+Z), 면 3: 하면 (-Z)
      let o = j * 6;
      pos[o] = ox; pos[o + 1] = oy; pos[o + 2] = -halfH;
      pos[o + 3] = ox; pos[o + 4] = oy; pos[o + 5] = halfH;
      o += stride;
      pos[o] = ix; pos[o + 1] = iy; pos[o + 2] = halfH;
      pos[o + 3] = ix; pos[o + 4] = iy; pos[o + 5] = -halfH;
      o += stride;
      pos[o] = ox; pos[o + 1] = oy; pos[o + 2] = halfH;
      pos[o + 3] = ix; pos[o + 4] = iy; pos[o + 5] = halfH;
      o += stride;
      pos[o] = ix; pos[o + 1] = iy; pos[o + 2] = -halfH;
      pos[o + 3] = ox; pos[o + 4] = oy; pos[o + 5] = -halfH;
    }

    // 끝 마개: 외측 면의 끝 두 점(아래·위)과 내측 면의 끝 두 점(위·아래)을 그대로 잇는다.
    let c = stride * 4;
    for (const j of [0, n - 1]) {
      for (const src of [j * 6, j * 6 + 3, stride + j * 6, stride + j * 6 + 3]) {
        pos[c++] = pos[src];
        pos[c++] = pos[src + 1];
        pos[c++] = pos[src + 2];
      }
    }
    attr.needsUpdate = true;
  }
}

export interface BarrelAssembly {
  group: THREE.Group;
  mainspring: MainspringGeometry;
  /** 배럴 드럼(측벽 + 바닥이 한 몸인 통) */
  drum: THREE.Mesh;
  /** 드럼 윗면에 끼우는 오픈워크 덮개. 창으로 태엽이 보인다. */
  cover: THREE.Mesh;
  /** 래칫 휠 (감을 때 회전 연출용). 원점이 축이고 두께 중심이 position.z다. */
  ratchet: THREE.Mesh;
  arbor: THREE.Mesh;
  /** 아버 몸통 반지름(mm). 배럴 대기어 보어를 여기에 맞춘다. */
  arborRadius: number;
  /** 래칫 휠을 아버 보스에 고정하는 나사 자리(래칫 로컬 좌표, 머리 밑면이 앉는 점). */
  ratchetScrews: Array<{ x: number; y: number; z: number }>;
}

export interface BarrelParams {
  outerRadius: number;
  height: number;
  wallThickness?: number;
  coils?: number;
  /** 드럼·덮개 재질. */
  material: THREE.Material;
  springMaterial: THREE.Material;
  /** 배럴 아버 재질 (기본: material). */
  arborMaterial?: THREE.Material;
  /** 래칫 휠 재질 (기본: material). */
  ratchetMaterial?: THREE.Material;
  /**
   * 아버 위 끝 피벗이 꽂히는 보석의 중심 높이(배럴 로컬 z). 피벗 어깨와 끝이 여기에 맞춰진다.
   * 생략하면 0.75 × height.
   */
  arborTop?: number;
}

/** 래칫 톱니 수. 클릭(movement/modules/keyless.ts의 ClickSpec.teeth)이 이 수에 맞물린다. */
const RATCHET_TEETH = 24;
/** 아버 훅이 끝나는 방위(rad). 태엽 안쪽 끝이 이 바로 뒤에서 시작한다. */
const HOOK_END = 0.4;
/** 덮개의 스포크 수. */
const COVER_SPOKES = 5;
/** 큰 원(드럼·덮개)의 둘레 분할 수. 반지름이 커도 72칸(품질 배율 적용)을 넘기지 않는다. */
function drumSteps(radius: number): number {
  return Math.min(ringSteps(radius), detailSteps(72));
}

/** 닫힌 (r, z) 단면(반시계 — 살이 진행 방향 왼쪽)을 돌린 회전체를 쌓는다. */
function pushLathe(b: SolidBuilder, profile: Array<[number, number]>, segments: number): void {
  // 축 위에서 시작해 축 위에서 끝나는 단면은 이미 닫혀 있다.
  const onAxis = profile[0][0] === 0 && profile[profile.length - 1][0] === 0;
  pushRevolved(b, onAxis ? profile : [...profile, profile[0]], segments);
}

/**
 * 태엽이 든 배럴 조립체. 배럴 축은 +Z, 드럼 높이의 중심이 원점이다.
 * - 드럼: 두께 있는 측벽과 바닥이 한 몸인 통. 윗면 안쪽에 덮개가 앉는 턱이 있다.
 * - 덮개: 턱에 끼우는 오픈워크 원판. 스포크 사이 창으로 태엽이 보인다.
 * - 아버: 몸통(태엽 안쪽 끝을 거는 훅) → 덮개 구멍을 지나는 보스(래칫 좌면) → 래칫이 끼워지는 자리 →
 *   브릿지 구멍을 지나는 저널 → 보석에 꽂히는 피벗.
 * - 래칫 휠: 톱니 24날 원판. 보스 위에 앉아 나사 2개로 고정된다(나사 자리는 ratchetScrews).
 */
export function createBarrel(params: BarrelParams): BarrelAssembly {
  const group = new THREE.Group();
  const R = params.outerRadius;
  const h = params.height;
  const wall = params.wallThickness ?? R * 0.07;
  const innerR = R - wall;
  const arborR = R * 0.16;
  const zTop = h / 2;
  const zFloor = -h / 2;
  const zBottom = zFloor - wall * 0.6;
  // 덮개: 두께는 벽의 절반, 드럼 윗면과 한 평면으로 턱에 앉는다.
  const zLedge = zTop - wall * 0.5;
  const rebate = innerR + wall * 0.3;
  const bossR = R * 0.22;
  // 래칫: 두께 중심이 예전과 같은 높이(드럼 윗면 + 벽 × 0.4)에 온다 — 클릭이 이 z에 맞춰 놓인다.
  const ratchetZ = zTop + wall * 0.4;
  const ratchetT = Math.min(0.5, wall * 0.75);
  const zSeat = ratchetZ - ratchetT / 2;
  const seatR = arborR * 0.6;

  // ── 드럼 ──
  const drumBuilder = new SolidBuilder();
  const edge = wall * 0.12;
  const edgeDepth = edge * CHAMFER_SLOPE;
  pushLathe(drumBuilder, [
    [arborR + 0.03, zBottom], [R - edge, zBottom], [R, zBottom + edgeDepth], [R, zTop - edgeDepth], [R - edge, zTop],
    [rebate, zTop], [rebate, zLedge], [innerR, zLedge], [innerR, zFloor], [arborR + 0.03, zFloor],
  ], drumSteps(R));
  const drum = new THREE.Mesh(drumBuilder.build(), params.material);

  // ── 덮개 ──
  const coverBuilder = new SolidBuilder();
  const coverBore = bossR + 0.03;
  const coverChamfer = defaultChamfer(zTop - zLedge);
  const { windows } = crossing({ spokes: COVER_SPOKES }, coverBore + R * 0.07, R * 0.84);
  pushPlate(
    coverBuilder,
    { points: circlePoints(rebate - 0.02, drumSteps(R)), chamfer: coverChamfer },
    [
      ...windows.map((points) => ({ points, chamfer: coverChamfer })),
      { points: boreLoop(coverBore), chamfer: coverChamfer },
    ],
    zLedge, zTop,
  );
  const cover = new THREE.Mesh(coverBuilder.build(), params.material);

  // ── 태엽 ──
  const stripThickness = Math.max(R * 0.018, 0.15);
  const stripHeight = h * 0.8;
  const mainspring = new MainspringGeometry({
    arborRadius: arborR,
    barrelInnerRadius: innerR,
    stripThickness,
    stripHeight,
    coils: params.coils ?? 11,
  });
  const springMesh = new THREE.Mesh(mainspring.geometry, params.springMaterial);
  // 태엽 안쪽 끝은 아버 훅의 가파른 면 바로 뒤에서 시작한다(훅은 방위 0.06~0.4rad, 끝과 훅 사이 틈 0.03rad).
  springMesh.rotation.z = HOOK_END + 0.03;

  // ── 아버 ──
  const arborBuilder = new SolidBuilder();
  const pivotR = arborR * 0.1;
  const journalR = arborR * 0.45;
  const zEnd = -h * 0.75;
  const zJewel = params.arborTop ?? h * 0.75;
  const zShoulder = zJewel - pivotR * 2.6;
  const zTip = zJewel + pivotR * 0.55;
  const c = arborR * 0.08;
  pushLathe(arborBuilder, [
    [0, zEnd], [arborR - c, zEnd], [arborR, zEnd + c], [arborR, zLedge], [bossR, zLedge], [bossR, zSeat],
    [seatR, zSeat], [seatR, ratchetZ + ratchetT / 2 + 0.06], [journalR, ratchetZ + ratchetT / 2 + 0.06],
    [journalR, zShoulder], [pivotR, zShoulder], [pivotR, zTip - pivotR * 0.3], [pivotR * 0.7, zTip], [0, zTip],
  ], ringSteps(bossR));
  // 훅: 몸통에서 솟은 쐐기. 가파른 면에 태엽 안쪽 끝(훅 바로 뒤에서 시작해 반시계로 감긴다)이 걸린다.
  const hook = [[arborR * 0.9, 0.06], [arborR + stripThickness * 1.5, 0.34], [arborR * 0.9, HOOK_END]]
    .map(([r, a]) => new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)));
  pushPlate(arborBuilder, { points: hook, chamfer: 0 }, [], -stripHeight * 0.18, stripHeight * 0.18);
  const arbor = new THREE.Mesh(arborBuilder.build(), params.arborMaterial ?? params.material);

  // ── 래칫 휠: 톱니형 원판 (덮개 위, 아버 보스에 앉는다) ──
  const ratchetShape = new THREE.Shape();
  const rr = R * 0.55;
  for (let i = 0; i < RATCHET_TEETH; i++) {
    const a0 = (i / RATCHET_TEETH) * Math.PI * 2;
    const a1 = ((i + 0.7) / RATCHET_TEETH) * Math.PI * 2;
    const x0 = rr * Math.cos(a0);
    const y0 = rr * Math.sin(a0);
    if (i === 0) ratchetShape.moveTo(x0, y0);
    else ratchetShape.lineTo(x0, y0);
    ratchetShape.lineTo(rr * 0.88 * Math.cos(a1), rr * 0.88 * Math.sin(a1));
  }
  ratchetShape.closePath();
  // 래칫 나사 2개: 보스 좌면의 가운데 반지름에 180° 간격으로 박는다. 축부가 지나는 구멍을 래칫에 뚫는다.
  const screwR = (seatR + bossR) / 2;
  const ratchetScrews = [1, -1].map((s) => ({ x: 0, y: s * screwR, z: ratchetT / 2 }));
  for (const s of ratchetScrews) {
    const hole = new THREE.Path();
    hole.absarc(s.x, s.y, SCREW_SIZES.ratchet.shankRadius + 0.02, 0, Math.PI * 2, true);
    ratchetShape.holes.push(hole);
  }
  const ratchet = new THREE.Mesh(
    createFlatPartGeometry(ratchetShape, ratchetT, { bore: seatR + 0.02 }), params.ratchetMaterial ?? params.material,
  );
  ratchet.position.z = ratchetZ;

  group.add(drum, cover, springMesh, arbor, ratchet);
  return { group, mainspring, drum, cover, ratchet, arbor, arborRadius: arborR, ratchetScrews };
}
