// Q8c·Q8d 배치 게이트 — 다이얼 판 밑면·천문·크로노·공-해머 네 묶음의 간섭이 0이고, 해머마다 제 공 와이어를 쉬는 자리에서 띄우고 타격 각에서 닿는지 검증
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { HAMMER_LIFT } from '../src/movement/modules/strikeContacts';
import { HAMMER_POS } from '../src/movement/modules/strikePlan';
import { collectSolids, updateSolids, measure, PENETRATION_TOLERANCE, type Solid } from './interference/audit';
import { runAudit } from './interference/run';

// 모든 자세로 보기(PowerShell): $env:INTERFERENCE_FULL=1; npx vitest run tests/fourBundleLayout.test.ts
const fullMode = import.meta.env.INTERFERENCE_FULL === '1';

/** 감사 id(`부품`, `부품/메시`, `hw:종류@주인#순번`)에서 부품 id를 꺼낸다. */
const partIdOf = (id: string): string => /^hw:[^@]+@([^#]+)#/.exec(id)?.[1] ?? id.split('/')[0].split('#')[0];

type Bundle = 'dial' | 'gong' | 'chrono' | 'astro' | 'other';

/**
 * 묶음(context-notes.md Q8c·Q8d "묶음 정의"와 같다). 쌍의 어느 한쪽 부품 id가 걸리면 그 묶음이고, 위에서부터 먼저
 * 걸리는 묶음 하나에만 넣는다. 크라운 위치 창(`crownPosition*`)이 낀 쌍은 케이스 묶음(Q8e)이라 천문에서 뺀다.
 */
function bundleOf(a: string, b: string): Bundle {
  const [pa, pb] = [partIdOf(a), partIdOf(b)];
  const any = (f: (p: string) => boolean): boolean => f(pa) || f(pb);
  if (any((p) => p === 'frontDialPlate' || p === 'backDialPlate')) return 'dial';
  if (any((p) => p.startsWith('gongs') || /^hammer(\d|Spring|Check|Bridge)/.test(p))) return 'gong';
  if (any((p) => p.startsWith('chrono') || p.startsWith('columnWheel'))) return 'chrono';
  if (any((p) => p.startsWith('crownPosition'))) return 'other';
  if (any((p) => p.startsWith('astro') || p === 'moonDisc')) return 'astro';
  return 'other';
}

describe('다이얼 판 밑면·천문·크로노·공-해머 묶음', () => {
  it(fullMode ? '모든 자세에서 네 묶음의 간섭 쌍이 0이다' : 'P0에서 네 묶음의 간섭 쌍이 0이다', () => {
    const run = runAudit({ auditPoses: fullMode });
    // 묶음 정의가 실제 부품을 가리키는지(id가 바뀌어 빈 검사가 되지 않는지) 먼저 본다.
    const count = (f: (p: string) => boolean): number => run.solids.filter((s) => f(partIdOf(s.id))).length;
    expect(count((p) => p === 'frontDialPlate' || p === 'backDialPlate')).toBe(2);
    expect(count((p) => p === 'gongs' || p.startsWith('hammer'))).toBeGreaterThan(20);
    expect(count((p) => p.startsWith('chrono') || p.startsWith('columnWheel'))).toBeGreaterThan(60);
    expect(count((p) => p.startsWith('astro'))).toBeGreaterThan(40);
    const pairs = run.findings
      .filter((f) => f.rule === null && bundleOf(f.a, f.b) !== 'other')
      .map((f) => `${bundleOf(f.a, f.b)}: ${f.a} | ${f.b} 깊이 ${f.depth.toFixed(3)} (${f.pose})`);
    expect(pairs).toEqual([]);
  }, 900_000);
});

describe('해머와 공 와이어', () => {
  const movement = createMovement(createMaterials());
  const solids = collectSolids(movement);
  const byId = new Map(solids.map((s) => [s.id, s]));
  const get = (id: string): Solid => {
    const s = byId.get(id);
    expect(s, id).toBeDefined();
    return s!;
  };
  /** 해머 i의 몸(팔과 머리). 꼬리들은 아래위 다른 층에 있다. */
  const hammer = (i: number): Solid => get(`hammer${i}/0`);
  const wire = (i: number): Solid => get(`gongs/${i}`);
  const { hammers, touches } = movement.hammerWorks;
  /** 해머 i를 angle(i)(rad, 드는 쪽 +)에 두고 물리 부품을 다시 잡는다. */
  const pose = (angle: (i: number) => number): void => {
    hammers.forEach((h, i) => { h.rotation.z = angle(i); });
    updateSolids([movement.group], solids);
  };

  it('해머 i는 쉬는 자리(0)에서도 다 들린 자리에서도 어느 와이어에도 닿지 않고, 제 공까지 0.2~0.6을 간다', () => {
    for (const lift of [0, HAMMER_LIFT]) {
      pose(() => lift);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) expect(measure(hammer(i), wire(j), 0), `해머 ${i} - 공 ${j}`).toBeNull();
    }
    for (let i = 0; i < 5; i++) {
      const [x, y] = HAMMER_POS[i];
      const reach = Math.hypot(hammer(i).box[3] - x, hammer(i).box[4] - y);
      expect(touches[i] * reach, `해머 ${i}`).toBeGreaterThan(0.2);
      expect(touches[i] * reach, `해머 ${i}`).toBeLessThan(0.6);
    }
  });

  it('와이어에 닿는 각(−touch)에서 해머 i는 제 공 i 와이어에만 허용 오차 안(0~0.01)으로 닿는다', () => {
    pose((i) => -touches[i] - 2e-4);
    for (let i = 0; i < 5; i++) {
      const hit = measure(hammer(i), wire(i), 0);
      expect(hit, `해머 ${i}`).not.toBeNull();
      expect(hit!.depth, `해머 ${i}`).toBeGreaterThan(0);
      expect(hit!.depth, `해머 ${i}`).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
      for (let j = 0; j < 5; j++) if (j !== i) expect(measure(hammer(i), wire(j), 0), `해머 ${i} - 공 ${j}`).toBeNull();
    }
    pose(() => 0);
  });

  it('알람 해머는 와이어에 닿는 각에서만 전용 공에 닿고, 다 들린 자리까지 차임의 공과 해머를 비킨다', () => {
    const { hammer: object, touch } = movement.alarmHammer;
    const body = get('alarmHammer/0');
    const own = get('alarmGong/0');
    const swing = (q: number): void => {
      object.rotation.z = q;
      updateSolids([movement.group], solids);
    };
    for (let i = 0; i <= 8; i++) {
      swing((HAMMER_LIFT * i) / 8);
      expect(measure(body, own, 0), `들림 ${i}`).toBeNull();
      for (let j = 0; j < 5; j++) for (const other of [wire(j), hammer(j)]) expect(measure(body, other, 0), `들림 ${i} - ${j}`).toBeNull();
    }
    swing(-touch - 5e-4);
    const hit = measure(body, own, 0);
    expect(hit).not.toBeNull();
    expect(hit!.depth).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
    swing(0);
  });

  it('해머마다 세로 아버가 뒤 플레이트의 보석에 서고, 해머 브릿지의 구멍이나 보석이 위를 잡는다', () => {
    const plateFace = get('backPlate').box[5];
    const bridge = get('hammerBridge');
    for (let i = 0; i < 5; i++) {
      const arbor = movement.hardware.items.find((h) => h.kind === 'arbor' && h.owner.id === `hammer${i}`);
      expect(arbor, `아버 ${i}`).toBeDefined();
      const shaft = get(`hw:arbor@hammer${i}#0`);
      expect(shaft.box[2], `아버 ${i} 아래 끝`).toBeLessThan(plateFace + 0.1);
      expect(shaft.box[5], `아버 ${i} 위 끝`).toBeGreaterThan(bridge.box[2]);
    }
  });

  it('공 블록은 뒤 플레이트 안쪽 면에 앉고, 블록 나사 2개는 블록을 지나 플레이트 안에서 끝난다', () => {
    const plate = get('backPlate');
    // Q8b까지 블록은 플레이트에서 0.55 떠 있었고 나사 끝은 블록 안에서 끝났다.
    expect(get('gongs/5').box[2]).toBeCloseTo(plate.box[5], 5);
    for (let k = 0; k < 2; k++) {
      const screw = get(`hw:screw.gongBlock@gongs#${k}`);
      expect(screw.box[2], `나사 ${k} 끝`).toBeGreaterThan(plate.box[2]);
      expect(screw.box[2], `나사 ${k} 끝`).toBeLessThan(plate.box[5] - 0.5);
    }
  });
});
