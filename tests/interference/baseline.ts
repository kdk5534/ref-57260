// 간섭 기준선 파일(TSV)을 쓰고 읽고, 지금 결과와 견줘 새 쌍·깊어진 쌍·사라진 쌍을 가려내는 래칫(테스트 전용)
import type { Finding } from './run';

/** 기준선 파일 경로(저장소 루트 기준). */
export const BASELINE_PATH = 'tests/interference/baseline.tsv';
/** 깊이가 이만큼(mm)까지 커지는 것은 봐준다. 깊이 추정 오차(5% + 0.002)와 다른 기계의 부동소수 차이를 덮는 값이다. */
export const DEPTH_ALLOWANCE_ABS = 0.01;
export const DEPTH_ALLOWANCE_REL = 0.1;

export interface BaselineRow {
  a: string;
  b: string;
  groups: string;
  /** 모든 자세의 최대 깊이(mm). */
  depth: number;
  /** 최대 깊이가 난 자세. */
  pose: string;
  /** P0 깊이(P0에서 간섭이 아니면 null). */
  p0Depth: number | null;
  point: string;
  /** 간섭으로 잡힌 자세 목록(쉼표). */
  poses: string;
}

const HEADER = [
  '# 간섭 감사 기준선(Q8a). 의도된 겹침 규칙에 걸리지 않은 물리 부품 쌍 = 지금 남아 있는 간섭 목록이다.',
  '# 다시 만들기: PowerShell에서 $env:INTERFERENCE_WRITE_BASELINE=1; npx vitest run tests/interferenceBaseline.test.ts',
  '#   (bash면 INTERFERENCE_WRITE_BASELINE=1 npx vitest run tests/interferenceBaseline.test.ts). 모든 자세를 감사해 이 파일을 덮어쓴다.',
  '# 간섭을 고친 단계는 다시 만들어 줄어든 줄을 커밋한다(래칫). 새 줄이 생기는 변경은 원칙적으로 고쳐서 없앤다.',
  '# 열: 부품 A, 부품 B(A < B), 그룹, 최대 깊이(mm), 최대 깊이 자세, P0 깊이(mm, P0에서 간섭이 아니면 -), 최대 깊이 위치(x,y,z mm), 간섭으로 잡힌 자세.',
  '# 깊이는 참값의 하한 추정이다(참값 ≤ 보고값 × 1.05 + 0.002). 자세 정의는 tests/interference/poses.ts.',
];

/** 간섭(규칙 없음) 쌍만 A, B 순으로 적는다. 깊이가 바뀌어도 줄 순서가 그대로라 diff가 그 줄만 보여 준다. */
export function formatBaseline(findings: readonly Finding[]): string {
  const rows = findings.filter((f) => f.rule === null).sort((p, q) => (p.a < q.a ? -1 : p.a > q.a ? 1 : p.b < q.b ? -1 : p.b > q.b ? 1 : 0));
  const lines = rows.map((f) => [
    f.a, f.b, f.groups, f.depth.toFixed(3), f.pose, f.p0Depth === null ? '-' : f.p0Depth.toFixed(3),
    f.point.map((v) => v.toFixed(2)).join(','),
    f.occurrences.filter((o) => o.rule === null).map((o) => o.pose).join(','),
  ].join('\t'));
  return [...HEADER, ...lines, ''].join('\n');
}

export function parseBaseline(text: string): BaselineRow[] {
  const rows: BaselineRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line === '' || line.startsWith('#')) continue;
    const [a, b, groups, depth, pose, p0, point, poses] = line.split('\t');
    rows.push({ a, b, groups, depth: Number(depth), pose, p0Depth: p0 === '-' ? null : Number(p0), point, poses });
  }
  return rows;
}

export interface BaselineDiff {
  /** 기준선에 없는 새 간섭 쌍. */
  added: string[];
  /** 허용치를 넘게 깊어진 쌍. */
  grown: string[];
  /** 기준선에는 있는데 이제 간섭이 아닌 쌍(기준선을 줄여야 한다). */
  vanished: string[];
}

/**
 * mode 'p0'는 P0만 감사한 빠른 검사(기준선의 P0 깊이 열과 견준다), 'all'은 모든 자세를 감사한 전체 검사다.
 * 깊이 비교는 보고값끼리 한다. 기준보다 max(DEPTH_ALLOWANCE_ABS, 기준 × DEPTH_ALLOWANCE_REL)를 넘게 커지면 깊어진 것으로 본다.
 */
export function compareBaseline(rows: readonly BaselineRow[], findings: readonly Finding[], mode: 'p0' | 'all'): BaselineDiff {
  const key = (a: string, b: string): string => `${a} | ${b}`;
  const base = new Map<string, number>();
  for (const r of rows) {
    const d = mode === 'p0' ? r.p0Depth : r.depth;
    if (d !== null) base.set(key(r.a, r.b), d);
  }
  const now = new Map<string, number>();
  for (const f of findings) {
    if (f.rule !== null) continue;
    const d = mode === 'p0' ? f.p0Depth : f.depth;
    if (d !== null) now.set(key(f.a, f.b), d);
  }
  const diff: BaselineDiff = { added: [], grown: [], vanished: [] };
  for (const [k, d] of now) {
    const b = base.get(k);
    if (b === undefined) diff.added.push(`${k} 깊이 ${d.toFixed(3)}`);
    else if (d > b + Math.max(DEPTH_ALLOWANCE_ABS, b * DEPTH_ALLOWANCE_REL)) diff.grown.push(`${k} ${b.toFixed(3)} → ${d.toFixed(3)}`);
  }
  for (const k of base.keys()) if (!now.has(k)) diff.vanished.push(k);
  for (const list of [diff.added, diff.grown, diff.vanished]) list.sort();
  return diff;
}
