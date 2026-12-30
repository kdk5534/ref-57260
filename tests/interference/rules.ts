// 간섭 감사의 의도된 겹침 규칙(나사 생크 체결·샤통 물림·아버 압입·한 부품 강체·함께 도는 강체)과 자세 간 움직임 기록(테스트 전용)
import * as THREE from 'three';
import type { ScrewSize } from '../../src/geometry/hardware';
import { overlapMax, PENETRATION_TOLERANCE, DEPTH_EPSILON, type Penetration, type Solid, type AuditStats } from './audit';

/**
 * 자세마다 부품의 실제 배치(placement)와 정점 버전을 적어 두고, 두 부품이 모든 자세에서 한 몸처럼 움직였는지 판정한다.
 * 판정은 적어 둔 자세에 대해서만 참이다(그 자세들에서 상대 운동이 없었다는 뜻).
 */
export class MotionLog {
  private readonly frames = new Map<Solid, Array<{ m: THREE.Matrix4; v: number }>>();
  private readonly inv = new THREE.Matrix4();
  private readonly rel = new THREE.Matrix4();
  private readonly rel0 = new THREE.Matrix4();

  record(solids: readonly Solid[]): void {
    for (const s of solids) {
      const list = this.frames.get(s) ?? [];
      list.push({ m: s.placement.clone(), v: (s.meta.mesh.geometry.getAttribute('position') as THREE.BufferAttribute).version });
      this.frames.set(s, list);
    }
  }

  get frameCount(): number {
    const first = this.frames.values().next();
    return first.done ? 0 : first.value.length;
  }

  /** 첫 자세와 다른 자세가 하나라도 있었는지. */
  moved(s: Solid): boolean {
    const f = this.frames.get(s) ?? [];
    return f.some((x) => x.v !== f[0].v || !near(x.m, f[0].m));
  }

  /** 모든 자세에서 a에 대한 b의 상대 배치가 같고 형상도 그대로였는지. */
  rigid(a: Solid, b: Solid): boolean {
    const fa = this.frames.get(a) ?? [];
    const fb = this.frames.get(b) ?? [];
    if (fa.length === 0 || fa.length !== fb.length) return false;
    this.rel0.multiplyMatrices(this.inv.copy(fa[0].m).invert(), fb[0].m);
    for (let k = 1; k < fa.length; k++) {
      if (fa[k].v !== fa[0].v || fb[k].v !== fb[0].v) return false;
      this.rel.multiplyMatrices(this.inv.copy(fa[k].m).invert(), fb[k].m);
      if (!near(this.rel, this.rel0)) return false;
    }
    return true;
  }
}

function near(p: THREE.Matrix4, q: THREE.Matrix4): boolean {
  for (let i = 0; i < 16; i++) {
    const x = p.elements[i];
    const y = q.elements[i];
    if (Math.abs(x - y) > 1e-6 * (1 + Math.abs(x))) return false;
  }
  return true;
}

export type RuleId = 'screw-shank' | 'chaton-grip' | 'arbor-press' | 'one-part-rigid' | 'co-moving-rigid';

export interface Rule {
  id: RuleId;
  nameKo: string;
  /** 조건(코드와 같은 내용을 말로). */
  conditionKo: string;
  /** 왜 간섭이 아닌가. */
  rationaleKo: string;
}

/**
 * 판(플레이트·브릿지·코크, 그룹 base)에 무언가를 고정하는 나사 크기. 이 나사의 끝은 판에 박혀야 정상이다.
 * 래칫·케이지·타이밍 나사는 owner(배럴 아버·케이지 프레임·밸런스 림)에, 샤통 나사는 mount(보석이 박힌 판)에 박힌다.
 */
const FRAME_SCREW_SIZES: ReadonlySet<ScrewSize> = new Set<ScrewSize>(['plate', 'bridge', 'pivot', 'gongBlock']);
/** 샤통 안지름 = 0.98 × 보석 반지름(createChatonGeometry 단면의 첫 점). 샤통이 보석 둘레를 0.02r 물고 있다. */
const CHATON_GRIP_RATIO = 0.02;

/** 규칙은 이 순서로 따지고 처음 맞는 것을 쓴다. */
export const RULES: readonly Rule[] = [
  {
    id: 'screw-shank',
    nameKo: '나사 생크 체결',
    conditionKo: '한쪽이 나사이고, 다른 쪽이 그 나사의 owner·mount·coOwner이거나(판 고정 나사 plate·bridge·pivot·gongBlock이면) base 그룹 판이며, '
      + '겹친 살 전체가 나사 머리 밑면(나사 로컬 z = 0)보다 아래(z ≤ 허용 오차)에 있다.',
    rationaleKo: '나사산이 들어가는 구멍과 나사를 통과시키는 구멍을 모델이 파지 않아서 생기는 겹침이다. 실물에서는 생크가 그 부품의 나사 구멍에 물려 있다. '
      + '머리가 묻히거나(카운터싱크 없음) 엉뚱한 부품(휠·다이얼 등)에 박히면 이 규칙에 걸리지 않는다.',
  },
  {
    id: 'chaton-grip',
    nameKo: '샤통이 보석을 물림',
    conditionKo: '샤통과 보석이 같은 세팅(owner·mount·원점이 같다)이고 깊이가 0.02 × 보석 반지름(+깊이 오차) 이하다.',
    rationaleKo: '샤통 안지름을 보석 지름의 0.98로 일부러 좁혀 둘레를 물린 러브드인 세팅이다(맞닿은 면을 없애 깜빡임을 막는 설계, Q4a).',
  },
  {
    id: 'arbor-press',
    nameKo: '아버 압입',
    conditionKo: '한쪽이 레지스트리 아버이고 다른 쪽이 그 아버의 owner 또는 coOwner 부품의 메시다(하드웨어끼리는 제외).',
    rationaleKo: '아버는 owner(와 합쳐진 coOwner) 휠·피니언·캠을 싣고 함께 도는 축이다(HardwareItem.owner·coOwners 정의). '
      + '휠 허브 구멍을 아버 굵기로 파지 않았거나 모듈이 같은 축을 막대로 한 번 더 만든 겹침이다. 아버 인스턴스는 축대칭이라 돌리지 않아 강체 판정은 하지 않는다.',
  },
  {
    id: 'one-part-rigid',
    nameKo: '한 부품 안의 강체 결합',
    conditionKo: '두 물리 부품이 같은 PartEntry에 속하고(하드웨어는 owner 기준), 둘 다 보석·샤통이 아니며, 감사한 모든 자세에서 상대 배치가 같고 형상도 그대로다.',
    rationaleKo: '레버 몸통과 보스, 공 와이어와 공 블록, 팔레트 포크와 스톤, 휠과 같은 부품의 피니언처럼 한 부품을 여러 메시로 쌓은 것이다. '
      + '서로 움직이지 않으니 기계적으로 부딪히지 않고, 겹친 살은 납땜·압입·리벳·세팅 같은 결합부다. '
      + '보석·샤통은 owner 축이 그 안에서 도는 베어링이라 owner와 한 몸일 수 없어 뺀다(자세에서 owner가 안 움직였을 뿐인 경우를 막는다).',
  },
  {
    id: 'co-moving-rigid',
    nameKo: '함께 움직이는 다른 부품의 강체 결합',
    conditionKo: '두 물리 부품이 다른 PartEntry이고, 적어도 한 자세에서 움직였으며, 감사한 모든 자세에서 상대 배치가 같다.',
    rationaleKo: '같은 축에 압입된 휠과 피니언, 피니언에 끼운 바늘처럼 한 몸으로 도는 결합이다. 서로 움직이지 않으므로 부딪힘이 아니다. '
      + '둘 다 고정된 부품끼리는 결합인지 충돌인지 가릴 수 없어 이 규칙에 넣지 않는다.',
  },
];

export interface RuleContext {
  /** 강체 규칙에 쓸 움직임 기록. null이면 강체 규칙은 보지 않는다. */
  motion: MotionLog | null;
  /** 나사·샤통 규칙을 건너뛴다(그 자세의 형상으로 이미 따졌을 때). 이 둘은 지금 씬 자세로 계산한다. */
  skipGeometric?: boolean;
  tolerance?: number;
  stats?: AuditStats;
}

/** 관통 하나를 규칙으로 가른다. 어느 규칙에도 맞지 않으면 null(= 간섭). */
export function classify(p: Penetration, ctx: RuleContext): RuleId | null {
  const tol = ctx.tolerance ?? PENETRATION_TOLERANCE;
  if (!ctx.skipGeometric) {
    if (screwShank(p.a, p.b, tol, ctx) || screwShank(p.b, p.a, tol, ctx)) return 'screw-shank';
    if (chatonGrip(p)) return 'chaton-grip';
  }
  if (arborPress(p.a, p.b) || arborPress(p.b, p.a)) return 'arbor-press';
  const motion = ctx.motion;
  if (!motion) return null;
  if (p.a.meta.part === p.b.meta.part) {
    return !isBearing(p.a) && !isBearing(p.b) && motion.rigid(p.a, p.b) ? 'one-part-rigid' : null;
  }
  if (motion.rigid(p.a, p.b) && (motion.moved(p.a) || motion.moved(p.b))) return 'co-moving-rigid';
  return null;
}

function isBearing(s: Solid): boolean {
  const k = s.meta.hardware?.kind;
  return k === 'jewel' || k === 'chaton';
}

function arborPress(arbor: Solid, other: Solid): boolean {
  const h = arbor.meta.hardware;
  // 상대가 하드웨어(같은 owner의 보석 등)면 압입이 아니라 피벗-보석 같은 다른 관계라 뺀다.
  if (!h || h.kind !== 'arbor' || other.meta.kind !== 'mesh') return false;
  return other.meta.part === h.owner || h.coOwners.includes(other.meta.part);
}

function screwShank(screw: Solid, other: Solid, tol: number, ctx: RuleContext): boolean {
  const h = screw.meta.hardware;
  if (!h || h.kind !== 'screw') return false;
  const part = other.meta.part;
  const related = part === h.owner || part === h.mount || h.coOwners.includes(part);
  const frame = h.screwSize !== undefined && FRAME_SCREW_SIZES.has(h.screwSize) && other.meta.group === 'base';
  if (!related && !frame) return false;
  // 나사 로컬 z(머리 밑면 0, 머리 쪽 +, mm)를 월드 점에서 바로 구한다. 구운 색인이어도 실제 배치(placement)로 잰다.
  const e = new THREE.Matrix4().copy(screw.placement).invert().elements;
  const k = new THREE.Vector3().setFromMatrixColumn(screw.placement, 2).length();
  const axial = (x: number, y: number, z: number): number => (e[2] * x + e[6] * y + e[10] * z + e[14]) * k;
  const top = overlapMax(screw, other, axial, tol, ctx.stats);
  return top <= tol;
}

function chatonGrip(p: Penetration): boolean {
  const ha = p.a.meta.hardware;
  const hb = p.b.meta.hardware;
  if (!ha || !hb) return false;
  const jewel = ha.kind === 'jewel' ? ha : hb.kind === 'jewel' ? hb : null;
  const chaton = ha.kind === 'chaton' ? ha : hb.kind === 'chaton' ? hb : null;
  if (!jewel || !chaton || jewel.owner !== chaton.owner || jewel.mount !== chaton.mount) return false;
  const oa = new THREE.Vector3().setFromMatrixPosition(p.a.placement);
  const ob = new THREE.Vector3().setFromMatrixPosition(p.b.placement);
  if (oa.distanceTo(ob) > 1e-6) return false;
  // 보고 깊이는 참값의 하한이라 참값이 0.02r이면 보고값은 0.02r 이하다. 겹침 계산의 반올림만 DEPTH_EPSILON으로 봐준다.
  return p.depth <= CHATON_GRIP_RATIO * (jewel.diameter / 2) + DEPTH_EPSILON;
}
