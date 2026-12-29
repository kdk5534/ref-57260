// 감김 정도(windLevel)에 따라 형태가 변하는 파라메트릭 태엽(메인스프링) 지오메트리
import * as THREE from 'three';
import {
  SolidBuilder, pushRevolved, pushPlate, createFlatPartGeometry, circlePoints, boreLoop, ringSteps, detailSteps,
  defaultChamfer, CHAMFER_SLOPE,
} from './flatPart';
import { crossing } from './involuteGear';
import { SCREW_SIZES } from './hardware';
import { RATCHET_TEETH } from '../core/timeEngine';

/** 감긴 코일 사이 간격의 판 두께에 대한 비. 겹겹이 눌려도 기름막만큼은 떨어진다. */
const COIL_PITCH = 1.08;
/** 아버에 감긴 코일과 벽에 붙은 코일 사이를 건너는 구간의 길이(바퀴). */
const BRIDGE_TURNS = 1;
/** 판 위·아래 모서리 법선이 옆으로 기운 정도(단위 벡터의 옆 성분과 위 성분). */
const EDGE_TILT = 0.45;
const EDGE_UP = Math.sqrt(1 - EDGE_TILT ** 2);
/** 어느 상태에서도 아버와 벽에 붙어 남는 코일(바퀴). */
const END_TURNS = 0.25;

/**
 * 태엽 안쪽 끝의 눈. 끝에서 tab(rad)만큼 간 자리부터 span(rad)에 걸쳐 판 높이의 ±half를 뚫은 구멍이고, 아버의 훅이 그 안으로 솟아
 * 끝 쪽 가장자리를 붙든다. 태엽은 바깥쪽으로 당기므로 이 가장자리 하나가 배럴의 힘을 모두 받는다.
 */
export const SPRING_EYE = { tab: 0.35, span: 0.44, half: 0.2 } as const;
/** 눈 둘레의 샘플 방위(rad). 첫 값이 안쪽 끝, 셋째와 마지막 값이 구멍의 두 가장자리다. */
const EYE_ANGLES = [0, SPRING_EYE.tab / 2, ...[0, 1, 2, 3].map((k) => SPRING_EYE.tab + (SPRING_EYE.span * k) / 3)];
const EYE_FROM = 2;
const EYE_TO = EYE_ANGLES.length - 1;

export interface MainspringParams {
  /** 아버(중심축) 반지름, mm */
  arborRadius: number;
  /** 배럴 내벽 반지름, mm */
  barrelInnerRadius: number;
  /** 스프링 판 두께, mm */
  stripThickness: number;
  /** 스프링 판 높이(배럴 축 방향), mm */
  stripHeight: number;
  /** 만충에서 소진까지 드럼과 아버가 서로 도는 바퀴 수. 배럴의 기어비와 지속 시간이 정한다. */
  turns: number;
  /** 한 바퀴당 샘플 수 (기본 48, 품질 배율 적용) */
  samplesPerTurn?: number;
}

/**
 * 태엽 지오메트리. setWindLevel(0~1)로 감김 상태를 실시간 변형한다.
 * 판 길이는 드럼 안 고리 넓이의 절반을 채우는 값으로 고정이고(이때 가장 많이 돈다), 풀리면 코일이 아버에서 벽으로
 * 옮겨 가며 바퀴 수가 준다. 1 = 만충(코일이 아버에 감김), 0 = 만충에서 turns바퀴 풀린 상태다.
 * 배럴 축은 +Z, 중심은 원점. 두께 있는 리본을 양 끝까지 막은 닫힌 솔리드다. 안쪽 끝은 +X 방향에서 아버에 붙고
 * 바깥으로 갈수록 반시계로 돈다. 바깥 끝은 드럼 벽에 붙어 있어 감김이 변하면 안쪽 끝 둘레로 돈다.
 */
export class MainspringGeometry {
  readonly geometry: THREE.BufferGeometry;
  /** 판 길이(mm). */
  readonly length: number;
  /** 만충일 때의 코일 수(바퀴). */
  readonly fullTurns: number;
  /** 만충에서 벽에 다 붙을 때까지 풀 수 있는 바퀴 수. params.turns가 이보다 작아야 한다. */
  readonly availableTurns: number;
  readonly params: Readonly<Required<MainspringParams>>;
  private readonly sampleCount: number;
  private windLevel = 1;

  constructor(params: MainspringParams) {
    this.params = { samplesPerTurn: detailSteps(48, 24), ...params };
    const p = this.params;
    this.length = (Math.PI * (p.barrelInnerRadius ** 2 - p.arborRadius ** 2)) / 2 / p.stripThickness;
    // 벽 쪽에 END_TURNS만 남긴 상태가 만충, 아버 쪽에 END_TURNS만 남긴 상태가 다 풀린 상태다.
    let lo = END_TURNS;
    let hi = p.barrelInnerRadius / p.stripThickness;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (this.wallTurns(mid) > END_TURNS) lo = mid; else hi = mid;
    }
    this.fullTurns = lo + BRIDGE_TURNS + END_TURNS;
    this.availableTurns = this.fullTurns - (END_TURNS + BRIDGE_TURNS + this.wallTurns(END_TURNS));

    const n = Math.floor(this.fullTurns * p.samplesPerTurn) + EYE_ANGLES.length;
    this.sampleCount = n;
    this.geometry = new THREE.BufferGeometry();

    // 4개 면(외측/내측/상면/하면) × 샘플당 2정점 + 양 끝 마개 4정점씩 + 눈의 가장자리
    const vertsPerFace = n * 2;
    const capBase = vertsPerFace * 4;
    const eyeBase = capBase + 8;
    const indices: number[] = [];
    for (let f = 0; f < 4; f++) {
      const base = f * vertsPerFace;
      for (let j = 0; j < n - 1; j++) {
        // 외측·내측 면에서 눈과 맞닿는 칸은 아래에서 구멍을 비켜 잇는다.
        if (f < 2 && j >= EYE_FROM - 1 && j <= EYE_TO) continue;
        const a = base + j * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    indices.push(capBase, capBase + 1, capBase + 2, capBase, capBase + 2, capBase + 3);
    indices.push(capBase + 4, capBase + 6, capBase + 5, capBase + 4, capBase + 7, capBase + 6);

    // 눈의 정점: 샘플마다 외측(아래·위)·내측(위·아래) 가장자리와 위·아래 벽의 (외측·내측) 넷, 그다음 두 끝 벽의 4정점씩.
    const eye = (j: number, k: number): number => eyeBase + (j - EYE_FROM) * 8 + k;
    for (const f of [0, 1]) {
      const rim = (j: number, k: 0 | 1): number => f * vertsPerFace + j * 2 + k;
      const lip = (j: number, k: 0 | 1): number => eye(j, f * 2 + k);
      const fan = (...v: number[]): void => { for (let i = 1; i + 1 < v.length; i++) indices.push(v[0], v[i], v[i + 1]); };
      const [a, b] = [EYE_FROM, EYE_TO];
      fan(rim(a - 1, 0), rim(a, 0), lip(a, 0), rim(a - 1, 1));
      fan(rim(a - 1, 1), lip(a, 0), lip(a, 1), rim(a, 1));
      for (let j = a; j < b; j++) {
        fan(rim(j, 0), rim(j + 1, 0), lip(j + 1, 0), lip(j, 0));
        fan(lip(j, 1), lip(j + 1, 1), rim(j + 1, 1), rim(j, 1));
      }
      fan(rim(b + 1, 0), rim(b + 1, 1), lip(b, 0), rim(b, 0));
      fan(rim(b + 1, 1), rim(b, 1), lip(b, 1), lip(b, 0));
    }
    for (let j = EYE_FROM; j < EYE_TO; j++) {
      // 위 벽은 −Z를, 아래 벽은 +Z를 본다.
      indices.push(eye(j, 5), eye(j + 1, 5), eye(j, 4), eye(j, 4), eye(j + 1, 5), eye(j + 1, 4));
      indices.push(eye(j, 6), eye(j + 1, 6), eye(j, 7), eye(j, 7), eye(j + 1, 6), eye(j + 1, 7));
    }
    const wall = eye(EYE_TO + 1, 0);
    indices.push(wall, wall + 2, wall + 1, wall, wall + 3, wall + 2);
    indices.push(wall + 4, wall + 5, wall + 6, wall + 4, wall + 6, wall + 7);

    const count = wall + 8;
    // 감김이 바뀔 때마다 정점을 다시 쓴다(묶어 그리기에서도 빠진다 — scene/meshBatch.ts).
    for (const name of ['position', 'normal']) {
      this.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    }
    this.geometry.setIndex(indices);
    // 태엽은 어느 감김 상태에서도 배럴 안쪽 원기둥을 벗어나지 않는다 — 경계 구를 고정해 갱신마다 다시 구하지 않는다.
    this.geometry.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(), Math.hypot(p.barrelInnerRadius, p.stripHeight / 2),
    );
    this.setWindLevel(1);
  }

  /** 아버에 arborTurns바퀴 감겼을 때 벽에 붙는 바퀴 수. 판 길이가 일정하다는 조건에서 나온다(건너는 구간 포함). */
  private wallTurns(arborTurns: number): number {
    const p = this.params;
    const pitch = p.stripThickness * COIL_PITCH;
    const rIn = p.arborRadius + p.stripThickness / 2;
    const rOut = p.barrelInnerRadius - p.stripThickness / 2;
    // 길이/2π = rIn·a + pitch·a²/2 + 건너는 구간의 평균 반지름 + rOut·w − pitch·w²/2 를 w에 대해 푼다.
    const rest = this.length / (Math.PI * 2) - (rIn * arborTurns + (pitch * arborTurns ** 2) / 2)
      - (BRIDGE_TURNS * (rIn + pitch * arborTurns + rOut)) / 2;
    const b = rOut - (pitch * BRIDGE_TURNS) / 2;
    return (b - Math.sqrt(Math.max(0, b * b - 2 * pitch * rest))) / pitch;
  }

  /** 현재 감김 수준 [0,1] */
  get level(): number {
    return this.windLevel;
  }

  /** 감김 수준이 level일 때의 코일 수(바퀴). */
  turnsAt(level: number): number {
    return this.fullTurns - this.params.turns * (1 - level);
  }

  setWindLevel(w: number): void {
    this.windLevel = THREE.MathUtils.clamp(w, 0, 1);
    const p = this.params;
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = this.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const pos = position.array as Float32Array;
    const nor = normal.array as Float32Array;
    const n = this.sampleCount;
    const halfT = p.stripThickness / 2;
    const halfH = p.stripHeight / 2;
    const stride = n * 6; // 면 하나의 좌표 수(샘플당 2정점 × 3)
    const pitch = p.stripThickness * COIL_PITCH;

    // 코일 수가 turns인 상태에서 아버 쪽에 남은 바퀴 수를 찾는다(많이 감길수록 아버 쪽이 는다).
    const turns = this.turnsAt(this.windLevel);
    let lo = END_TURNS;
    let hi = this.fullTurns;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (mid + BRIDGE_TURNS + this.wallTurns(mid) < turns) lo = mid; else hi = mid;
    }
    const inner = lo;
    const outer = Math.max(turns - BRIDGE_TURNS - inner, 0);
    const rIn = p.arborRadius + halfT;
    const rOut = p.barrelInnerRadius - halfT;
    /** 두 묶음 사이의 빈틈. 건너는 한 바퀴가 이만큼을 넘는다. */
    const jump = rOut - pitch * outer - (rIn + pitch * inner) - pitch * BRIDGE_TURNS;

    const eyeEnd = EYE_ANGLES[EYE_TO] / (Math.PI * 2);
    const eyeZ = p.stripHeight * SPRING_EYE.half;
    for (let j = 0; j < n; j++) {
      // 안쪽 끝에서 센 바퀴 수. 눈까지는 아버에 붙어 감김과 상관없이 같은 자리다.
      const u = j < EYE_TO ? EYE_ANGLES[j] / (Math.PI * 2) : eyeEnd + ((j - EYE_TO) / (n - 1 - EYE_TO)) * (turns - eyeEnd);
      const v = THREE.MathUtils.clamp((u - inner) / BRIDGE_TURNS, 0, 1);
      const r = rIn + pitch * u + jump * v * v * (3 - 2 * v);
      const cx = Math.cos(u * Math.PI * 2);
      const cy = Math.sin(u * Math.PI * 2);
      const ox = (r + halfT) * cx;
      const oy = (r + halfT) * cy;
      const ix = (r - halfT) * cx;
      const iy = (r - halfT) * cy;

      // 면 0: 외측 (법선 +radial), 면 1: 내측 (-radial), 면 2: 상면 (+Z), 면 3: 하면 (-Z)
      let o = j * 6;
      pos[o] = ox; pos[o + 1] = oy; pos[o + 2] = -halfH;
      pos[o + 3] = ox; pos[o + 4] = oy; pos[o + 5] = halfH;
      nor[o] = nor[o + 3] = cx; nor[o + 1] = nor[o + 4] = cy;
      o += stride;
      pos[o] = ix; pos[o + 1] = iy; pos[o + 2] = halfH;
      pos[o + 3] = ix; pos[o + 4] = iy; pos[o + 5] = -halfH;
      nor[o] = nor[o + 3] = -cx; nor[o + 1] = nor[o + 4] = -cy;
      o += stride;
      // 위·아래 모서리는 둥글게 다듬은 것처럼 법선을 바깥·안쪽으로 기울인다. 촘촘한 코일이 한 덩어리로 보이지 않게 한다.
      pos[o] = ox; pos[o + 1] = oy; pos[o + 2] = halfH;
      pos[o + 3] = ix; pos[o + 4] = iy; pos[o + 5] = halfH;
      nor[o] = EDGE_TILT * cx; nor[o + 1] = EDGE_TILT * cy; nor[o + 2] = EDGE_UP;
      nor[o + 3] = -EDGE_TILT * cx; nor[o + 4] = -EDGE_TILT * cy; nor[o + 5] = EDGE_UP;
      o += stride;
      pos[o] = ix; pos[o + 1] = iy; pos[o + 2] = -halfH;
      pos[o + 3] = ox; pos[o + 4] = oy; pos[o + 5] = -halfH;
      nor[o] = -EDGE_TILT * cx; nor[o + 1] = -EDGE_TILT * cy; nor[o + 2] = -EDGE_UP;
      nor[o + 3] = EDGE_TILT * cx; nor[o + 4] = EDGE_TILT * cy; nor[o + 5] = -EDGE_UP;

      if (j < EYE_FROM || j > EYE_TO) continue;
      const write = (at: number, outer: boolean, z: number, nx: number, ny: number, nz: number): void => {
        pos[at] = outer ? ox : ix; pos[at + 1] = outer ? oy : iy; pos[at + 2] = z;
        nor[at] = nx; nor[at + 1] = ny; nor[at + 2] = nz;
      };
      const e = stride * 4 + 24 + (j - EYE_FROM) * 24;
      write(e, true, -eyeZ, cx, cy, 0); write(e + 3, true, eyeZ, cx, cy, 0);
      write(e + 6, false, eyeZ, -cx, -cy, 0); write(e + 9, false, -eyeZ, -cx, -cy, 0);
      write(e + 12, true, eyeZ, 0, 0, -1); write(e + 15, false, eyeZ, 0, 0, -1);
      write(e + 18, true, -eyeZ, 0, 0, 1); write(e + 21, false, -eyeZ, 0, 0, 1);
      const side = j === EYE_FROM ? 1 : j === EYE_TO ? -1 : 0;
      if (side === 0) continue;
      const w = stride * 4 + 24 + (EYE_TO + 1 - EYE_FROM) * 24 + (side > 0 ? 0 : 12);
      [[true, -eyeZ], [true, eyeZ], [false, eyeZ], [false, -eyeZ]].forEach(([outer, z], k) => (
        write(w + k * 3, outer as boolean, z as number, -side * cy, side * cx, 0)
      ));
    }

    // 끝 마개: 외측 면의 끝 두 점(아래·위)과 내측 면의 끝 두 점(위·아래)을 그대로 잇는다. 법선은 끝의 접선 방향이다.
    let c = stride * 4;
    for (const [j, sign] of [[0, 1], [n - 1, -1]]) {
      for (const src of [j * 6, j * 6 + 3, stride + j * 6, stride + j * 6 + 3]) {
        nor[c] = sign * nor[j * 6 + 1];
        nor[c + 1] = -sign * nor[j * 6];
        pos[c++] = pos[src];
        pos[c++] = pos[src + 1];
        pos[c++] = pos[src + 2];
      }
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  }
}

export interface BarrelAssembly {
  group: THREE.Group;
  mainspring: MainspringGeometry;
  /** 감는 쪽 몸체(래칫이 붙어 있다). 감을 때만 반시계로 돌고, 그 밖에는 클릭이 잡는다. */
  wound: THREE.Group;
  /** 힘을 내는 쪽 몸체. 태엽이 풀리는 만큼 반시계로 돈다. */
  output: THREE.Group;
  /** 만충에서 소진까지 output이 도는 바퀴 수. */
  turns: number;
  /** 배럴 드럼(측벽 + 바닥이 한 몸인 통) */
  drum: THREE.Mesh;
  /** 드럼 윗면에 끼우는 오픈워크 덮개. 창으로 태엽이 보인다. */
  cover: THREE.Mesh;
  /** 래칫 휠. 원점이 축이고 두께 중심이 position.z다. */
  ratchet: THREE.Mesh;
  arbor: THREE.Mesh;
  /** 아버 몸통 반지름(mm). 배럴 대기어 보어를 여기에 맞춘다. */
  arborRadius: number;
  /** 래칫 휠을 고정하는 나사 자리(래칫 로컬 좌표, 머리 밑면이 앉는 점). */
  ratchetScrews: Array<{ x: number; y: number; z: number }>;
}

export interface BarrelParams {
  outerRadius: number;
  height: number;
  wallThickness?: number;
  /** 태엽 판 두께(mm). 얇을수록 여러 바퀴 돌고 토크는 약하다. */
  stripThickness: number;
  /** 만충에서 소진까지 도는 바퀴 수. */
  turns: number;
  /**
   * 힘이 나가는 쪽. 'drum'은 아버를 감고 드럼이 대기어를 돌린다. 'arbor'는 드럼을 감고 아버가 대기어를 돌린다
   * (래칫이 덮개에 붙는다). 어느 쪽이든 감는 방향과 풀리며 도는 방향이 모두 반시계다.
   */
  output: 'drum' | 'arbor';
  /** 드럼·덮개 재질. */
  material: THREE.Material;
  springMaterial: THREE.Material;
  /** 배럴 아버 재질 (기본: material). */
  arborMaterial?: THREE.Material;
  /** 래칫 휠 재질 (기본: material). */
  ratchetMaterial?: THREE.Material;
  /**
   * 아버 위 끝의 높이(배럴 로컬 z). 드럼이 힘을 내는 배럴은 피벗이 꽂히는 보석의 중심이고, 아버가 힘을 내는 배럴은 저널이 피벗 없이
   * 끝나 대기어의 아버로 이어지는 자리다. 생략하면 0.75 × height.
   */
  arborTop?: number;
}

/** 아버 훅의 방위(rad): 태엽을 붙드는 가파른 면의 밑과 위, 비탈이 몸통으로 내려오는 끝. */
const HOOK = { face: 0.04, tip: 0.07, end: 0.4 } as const;
/** 훅의 가파른 면과 태엽 눈의 가장자리 사이의 틈(rad). */
const HOOK_GAP = 0.005;
/** 아버가 래칫 위에서 브릿지 구멍을 지나는 저널의 반지름(mm). */
export const barrelJournalRadius = (outerRadius: number): number => outerRadius * 0.16 * 0.45;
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
 *   브릿지 구멍을 지나는 저널 → 보석에 꽂히는 피벗. 아버가 힘을 내는 배럴은 저널이 그대로 대기어의 아버로 이어진다.
 * - 래칫 휠: 톱니 24날 원판. 보스 위에 앉아 나사 2개로 고정된다(나사 자리는 ratchetScrews). 힘이 아버로 나가는
 *   배럴에서는 보스가 덮개에 붙어 있어 래칫이 드럼과 함께 돈다.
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
  const arborOut = params.output === 'arbor';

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
  // 아버를 감는 배럴은 아버 보스가, 드럼을 감는 배럴은 아버의 가는 목이 덮개를 지난다.
  const coverBore = (arborOut ? seatR : bossR) + 0.03;
  const coverChamfer = defaultChamfer(zTop - zLedge);
  const { windows } = crossing({ spokes: COVER_SPOKES }, bossR + 0.03 + R * 0.07, R * 0.84);
  pushPlate(
    coverBuilder,
    { points: circlePoints(rebate - 0.02, drumSteps(R)), chamfer: coverChamfer },
    [
      ...windows.map((points) => ({ points, chamfer: coverChamfer })),
      { points: boreLoop(coverBore), chamfer: coverChamfer },
    ],
    zLedge, zTop,
  );
  // 드럼을 감는 배럴의 래칫 보스: 덮개에서 솟은 고리.
  if (arborOut) {
    pushLathe(coverBuilder, [[coverBore, zTop - 0.05], [bossR, zTop - 0.05], [bossR, zSeat], [coverBore, zSeat]], ringSteps(bossR));
  }
  const cover = new THREE.Mesh(coverBuilder.build(), params.material);

  // ── 태엽 ──
  const { stripThickness, turns } = params;
  const stripHeight = h * 0.8;
  const mainspring = new MainspringGeometry({
    arborRadius: arborR, barrelInnerRadius: innerR, stripThickness, stripHeight, turns,
  });
  const springMesh = new THREE.Mesh(mainspring.geometry, params.springMaterial);
  // 태엽의 눈이 훅을 싸게 놓는다. 태엽은 바깥으로 도는 쪽으로 당기므로 훅의 가파른 면이 눈의 안쪽 끝 가장자리를 붙든다.
  // 아버를 감는 배럴의 태엽은 바깥으로 갈수록 시계 방향으로 돌아야 아버의 반시계 회전이 태엽을 조인다 — X축으로 뒤집는다.
  springMesh.rotation.set(arborOut ? 0 : Math.PI, 0, HOOK.face - HOOK_GAP - SPRING_EYE.tab);

  // ── 아버 ──
  const arborBuilder = new SolidBuilder();
  const pivotR = arborR * 0.1;
  const journalR = barrelJournalRadius(R);
  const zEnd = -h * 0.75;
  const zJewel = params.arborTop ?? h * 0.75;
  const zShoulder = zJewel - pivotR * 2.6;
  const zTip = zJewel + pivotR * 0.55;
  const c = arborR * 0.08;
  pushLathe(arborBuilder, [
    [0, zEnd], [arborR - c, zEnd], [arborR, zEnd + c],
    ...(arborOut
      ? [[arborR, zLedge - 0.03], [seatR, zLedge - 0.03]]
      : [[arborR, zLedge], [bossR, zLedge], [bossR, zSeat], [seatR, zSeat]]) as Array<[number, number]>,
    [seatR, ratchetZ + ratchetT / 2 + 0.06], [journalR, ratchetZ + ratchetT / 2 + 0.06],
    ...(arborOut
      ? [[journalR, zJewel], [0, zJewel]]
      : [[journalR, zShoulder], [pivotR, zShoulder], [pivotR, zTip - pivotR * 0.3], [pivotR * 0.7, zTip], [0, zTip]]) as Array<[number, number]>,
  ], ringSteps(bossR));
  // 훅: 몸통에서 솟은 쐐기. 태엽의 눈을 지나 솟고, 태엽이 도는 방향을 따라 뒤집힌다.
  // 한 바퀴 돌아온 태엽이 그 위를 덮으므로 판 두께보다 높이 솟지 않는다.
  const hook = [[arborR * 0.9, HOOK.face], [arborR + stripThickness * 0.95, HOOK.tip], [arborR * 0.9, HOOK.end]]
    .map(([r, a]) => new THREE.Vector2(r * Math.cos(a), (arborOut ? 1 : -1) * r * Math.sin(a)));
  if (!arborOut) hook.reverse();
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
    createFlatPartGeometry(ratchetShape, ratchetT, { bore: seatR + (arborOut ? 0.03 : 0.02) }), params.ratchetMaterial ?? params.material,
  );
  ratchet.position.z = ratchetZ;

  // 태엽은 안쪽 끝이 걸린 아버와 함께 돈다.
  const drumBody = new THREE.Group().add(drum, cover);
  const arborBody = new THREE.Group().add(springMesh, arbor);
  const [wound, output] = arborOut ? [drumBody, arborBody] : [arborBody, drumBody];
  wound.add(ratchet);
  group.add(drumBody, arborBody);
  return { group, mainspring, wound, output, turns, drum, cover, ratchet, arbor, arborRadius: arborR, ratchetScrews };
}
