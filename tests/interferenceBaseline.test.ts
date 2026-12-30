// Q8a 간섭 기준선 게이트 — 기본은 P0만 감사해 기준선과 견주고, INTERFERENCE_FULL=1이면 모든 자세, INTERFERENCE_WRITE_BASELINE=1이면 기준선을 다시 쓴다
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import baselineText from './interference/baseline.tsv?raw';
import { runAudit } from './interference/run';
import { BASELINE_PATH, formatBaseline, parseBaseline, compareBaseline } from './interference/baseline';

// 기준선 다시 만들기(PowerShell): $env:INTERFERENCE_WRITE_BASELINE=1; npx vitest run tests/interferenceBaseline.test.ts
// 전체 자세 검사: $env:INTERFERENCE_FULL=1; npx vitest run tests/interferenceBaseline.test.ts
// 전체 자세를 세 프로세스로 나눠 검사: INTERFERENCE_FULL=1과 함께 INTERFERENCE_PART=0/3, 1/3, 2/3을 각각 준다.
const writeMode = import.meta.env.INTERFERENCE_WRITE_BASELINE === '1';
const fullMode = writeMode || import.meta.env.INTERFERENCE_FULL === '1';
const partText = import.meta.env.INTERFERENCE_PART as string | undefined;
const part = partText ? partText.split('/').map(Number) as [number, number] : undefined;

describe('간섭 기준선(래칫)', () => {
  it('기준선이 비어 있다 — 어떤 부품도 다른 부품을 뚫지 않는다(Q8h에서 고정)', () => {
    expect(parseBaseline(baselineText)).toEqual([]);
  });

  it(fullMode ? '모든 자세의 간섭 쌍이 기준선을 넘지 않는다' : 'P0 간섭 쌍이 기준선을 넘지 않는다', async () => {
    const run = runAudit({ auditPoses: fullMode, part });
    if (writeMode) {
      // @types/node 없이 쓰려고 지정자를 문자열 변수로 넘긴다(Vitest는 Node에서 돈다).
      const fsModule = 'node:fs';
      const fs = await import(/* @vite-ignore */ fsModule);
      fs.writeFileSync(BASELINE_PATH, formatBaseline(run.findings).replace(/\n/g, '\r\n'));
      return;
    }
    expect(run.open, '워터타이트가 아닌 물리 부품이다. 이 부품은 표면 교차로만 감사되니 형상을 닫는다.').toEqual([]);
    const diff = compareBaseline(parseBaseline(baselineText), run.findings, fullMode ? 'all' : 'p0');
    expect(diff.added, '기준선에 없는 새 간섭 쌍이다. 형상을 고쳐 없애거나, 의도된 겹침이면 rules.ts에 규칙으로 더한다.').toEqual([]);
    expect(diff.grown, '기준선보다 깊어진 간섭 쌍이다(허용치 max(0.01mm, 10%)).').toEqual([]);
    expect(diff.vanished, '사라진 간섭 쌍이다. 기준선을 다시 만들어 줄인다(래칫, 방법은 baseline.tsv 머리말).').toEqual([]);
  }, 600_000);
});
