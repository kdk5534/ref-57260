// 무브먼트를 세워 자세마다 간섭을 감사하고, 규칙으로 의도된 겹침을 가른 뒤 쌍별 결과로 모으는 실행기(테스트 전용)
import { createMaterials } from '../../src/scene/materials';
import { createMovement, type MovementHandle } from '../../src/movement/assembly';
import {
  collectSolids, updateSolids, auditSolids, emptyStats, PENETRATION_TOLERANCE,
  type Penetration, type Solid, type AuditStats,
} from './audit';
import { POSES, PoseRig } from './poses';
import { MotionLog, classify, type RuleId } from './rules';

/** 한 자세에서 본 한 쌍. */
export interface Occurrence {
  pose: string;
  depth: number;
  point: [number, number, number];
  contained: 'a' | 'b' | null;
  surfaceOnly: boolean;
  rule: RuleId | null;
}

/** 쌍 하나의 자세 전체 결과. a < b(id 문자열 순). */
export interface Finding {
  a: string;
  b: string;
  /** 'A-B' 꼴 그룹 쌍. */
  groups: string;
  /** 모든 자세에서 하나라도 규칙에 안 맞으면 null(= 간섭). 전부 같은 규칙이면 그 규칙. */
  rule: RuleId | null;
  /** 간섭이면 규칙에 안 맞은 자세들 가운데, 의도된 겹침이면 전체 가운데 최대 깊이와 그 자세·위치. */
  depth: number;
  pose: string;
  point: [number, number, number];
  /** P0에서 간섭으로 잡힌 깊이(P0에 없거나 P0에서는 규칙에 맞으면 null). 빠른 회귀 검사가 이 값만 본다. */
  p0Depth: number | null;
  occurrences: Occurrence[];
}

export interface PoseReport {
  id: string;
  nameKo: string;
  reason: string;
  applyMs: number;
  auditMs: number;
  /** P0에서 자세가 바뀐 물리 부품 수(P0은 전체). */
  moved: number;
  audited: boolean;
  stats: AuditStats;
  /** 이 자세에서 잡힌 간섭 쌍 수(규칙 적용 후). */
  interference: number;
  /** 그 가운데 P0에는 없던 쌍 수. */
  extra: number;
}

export interface AuditRun {
  movement: MovementHandle;
  solids: Solid[];
  findings: Finding[];
  poses: PoseReport[];
  /** P0에서 표면은 가로지르지만 허용 오차 이하라 세지 않은 쌍(허용 오차 근거용, 깊이 오름차순). */
  shallow: Array<{ a: string; b: string; depth: number }>;
  /** 어느 자세에서든 워터타이트가 아니었던 물리 부품 id(표면 교차로만 감사된다). */
  open: string[];
  createMs: number;
  indexMs: number;
  classifyMs: number;
  totalMs: number;
}

export interface RunOptions {
  /** false면 P0만 감사하고 나머지 자세는 움직임 기록(강체 판정)에만 쓴다. */
  auditPoses: boolean;
  /** 자세를 여러 프로세스가 나눠 감사할 때 이 실행이 맡는 몫(0부터, 전체 몫 수). */
  part?: readonly [number, number];
}

/** 감사 전체를 결정적으로 돌린다. */
export function runAudit(options: RunOptions): AuditRun {
  const t0 = performance.now();
  const movement = createMovement(createMaterials());
  const t1 = performance.now();
  const solids = collectSolids(movement);
  const roots = [movement.group, movement.caseGroup];
  updateSolids(roots, solids);
  const t2 = performance.now();

  const rig = new PoseRig(movement);
  const motion = new MotionLog();
  const reference = new Map<Solid, string>();
  const raw: Array<{ pose: string; p: Penetration; geometric: RuleId | null }> = [];
  const reports: PoseReport[] = [];
  const shallow: Penetration[] = [];
  const open = new Set<string>();
  let classifyMs = 0;

  for (const [index, pose] of POSES.entries()) {
    const s0 = performance.now();
    pose.apply(rig);
    updateSolids(roots, solids);
    motion.record(solids);
    for (const s of solids) if (!s.watertight) open.add(s.id);
    const s1 = performance.now();
    const first = reference.size === 0;
    if (first) for (const s of solids) reference.set(s, s.stateKey);
    const moved = first ? new Set(solids) : new Set(solids.filter((s) => s.stateKey !== reference.get(s)));
    const stats = emptyStats();
    const audited = options.part ? index % options.part[1] === options.part[0] : first || options.auditPoses;
    if (audited) {
      const list = auditSolids(solids, { only: first ? undefined : moved, stats, shallow: first ? shallow : undefined });
      // 나사·샤통 규칙은 그 자세의 형상으로 따져야 하므로 지금 가른다. 강체 규칙은 모든 자세를 본 뒤 가른다.
      const c0 = performance.now();
      for (const p of list) raw.push({ pose: pose.id, p: freeze(p), geometric: geometricRule(p, stats) });
      classifyMs += performance.now() - c0;
    }
    reports.push({
      id: pose.id, nameKo: pose.nameKo, reason: pose.reason, applyMs: s1 - s0, auditMs: performance.now() - s1,
      moved: moved.size, audited, stats, interference: 0, extra: 0,
    });
  }

  const c1 = performance.now();
  const byPair = new Map<string, Finding>();
  for (const { pose, p, geometric } of raw) {
    const rule = geometric ?? classify(p, { motion, skipGeometric: true });
    const key = `${p.a.id}\t${p.b.id}`;
    let f = byPair.get(key);
    if (!f) {
      f = {
        a: p.a.id, b: p.b.id, groups: `${p.a.meta.group}-${p.b.meta.group}`, rule: null, depth: -Infinity, pose: '',
        point: [0, 0, 0], p0Depth: null, occurrences: [],
      };
      byPair.set(key, f);
    }
    f.occurrences.push({ pose, depth: p.depth, point: p.point, contained: p.contained, surfaceOnly: p.surfaceOnly, rule });
  }
  for (const f of byPair.values()) {
    const rules = new Set(f.occurrences.map((o) => o.rule));
    f.rule = rules.size === 1 ? f.occurrences[0].rule : null;
    const pool = f.rule === null ? f.occurrences.filter((o) => o.rule === null) : f.occurrences;
    for (const o of pool) {
      if (o.depth > f.depth || (Number.isNaN(o.depth) && !(f.depth > -Infinity))) {
        f.depth = o.depth;
        f.pose = o.pose;
        f.point = o.point;
      }
    }
    const p0 = f.occurrences.find((o) => o.pose === POSES[0].id && o.rule === null);
    f.p0Depth = p0 ? p0.depth : null;
  }
  classifyMs += performance.now() - c1;

  const findings = [...byPair.values()].sort((p, q) => q.depth - p.depth || (p.a + p.b < q.a + q.b ? -1 : 1));
  const p0Pairs = new Set(findings.filter((f) => f.p0Depth !== null).map((f) => `${f.a}\t${f.b}`));
  for (const r of reports) {
    const here = findings.filter((f) => f.occurrences.some((o) => o.pose === r.id && o.rule === null));
    r.interference = here.length;
    r.extra = r.id === POSES[0].id ? 0 : here.filter((f) => !p0Pairs.has(`${f.a}\t${f.b}`)).length;
  }
  return {
    movement, solids, findings, poses: reports,
    shallow: shallow.map((p) => ({ a: p.a.id, b: p.b.id, depth: p.depth })).sort((x, y) => x.depth - y.depth || (x.a + x.b < y.a + y.b ? -1 : 1)),
    open: [...open].sort(),
    createMs: t1 - t0, indexMs: t2 - t1, classifyMs, totalMs: performance.now() - t0,
  };
}

/** 나중에 자세가 바뀌어도 값이 남도록 위치를 복사해 둔다(Solid 참조는 id·관계 조회용). */
function freeze(p: Penetration): Penetration {
  return { ...p, point: [...p.point] as [number, number, number] };
}

function geometricRule(p: Penetration, stats: AuditStats): RuleId | null {
  const rule = classify(p, { motion: null, stats, tolerance: PENETRATION_TOLERANCE });
  return rule === 'screw-shank' || rule === 'chaton-grip' ? rule : null;
}
