// Q8c·Q8d 배치 게이트 — 다이얼 판 밑면·천문·크로노·공-해머 네 묶음의 간섭이 0이고, 해머마다 제 공 와이어를 쉬는 자리에서 띄우고 타격 각에서 닿는지 검증
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { CONTACT } from '../src/movement/kinematics';
import { SCREW_SIZES } from '../src/geometry/hardware';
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
  if (any((p) => p.startsWith('gongs') || p.startsWith('hammers'))) return 'gong';
  if (any((p) => p.startsWith('chrono') || p.startsWith('columnWheel'))) return 'chrono';
  if (any((p) => p.startsWith('crownPosition'))) return 'other';
  if (any((p) => p.startsWith('astro') || p === 'moonDisc')) return 'astro';
  return 'other';
}

/**
 * Q8g로 미룬 쌍: 캘린더 층의 문 아이들러(96날, 이끝 반지름 12.25)가 문 전달 축(−27, 0)과 문 디스크 축(0, 25)이
 * 정하는 자리에서 캘린더 축을 덮는다. 그 축들이 캘린더 층을 다 꿰어 빈 z가 없으므로 캘린더 재배치(Q8g)와 함께 푼다.
 * 이 목록 밖으로 늘면 안 된다.
 */
const DEFERRED_TO_Q8G = new Set<string>([
  'astroMoonIdler | dayWheel', 'astroMoonIdler | hw:arbor@dayWheel#0', 'astroMoonIdler | hw:arbor@leapStar#0',
  'astroMoonIdler | hw:arbor@monthWheel#0', 'astroMoonIdler | hw:arbor@weekStar#0', 'astroMoonIdler | hw:jewel@leapStar#1',
  'astroMoonIdler | hw:jewel@weekStar#1', 'astroMoonIdler | hw:screw.pivot@weekJumper#0', 'astroMoonIdler | monthWheel',
  'hw:arbor@astroMoonIdler#0 | monthWheel', 'hw:jewel@astroMoonIdler#0 | monthStar', 'hw:jewel@astroMoonIdler#1 | monthWheel',
]);

describe('다이얼 판 밑면·천문·크로노·공-해머 묶음', () => {
  it(fullMode ? '모든 자세에서 네 묶음의 간섭 쌍이 0이다(Q8g로 미룬 문 아이들러 쌍 말고)' : 'P0에서 네 묶음의 간섭 쌍이 0이다(Q8g로 미룬 문 아이들러 쌍 말고)', () => {
    const run = runAudit({ auditPoses: fullMode });
    // 묶음 정의가 실제 부품을 가리키는지(id가 바뀌어 빈 검사가 되지 않는지) 먼저 본다.
    const count = (f: (p: string) => boolean): number => run.solids.filter((s) => f(partIdOf(s.id))).length;
    expect(count((p) => p === 'frontDialPlate' || p === 'backDialPlate')).toBe(2);
    expect(count((p) => p === 'gongs' || p === 'hammers')).toBeGreaterThan(20);
    expect(count((p) => p.startsWith('chrono') || p.startsWith('columnWheel'))).toBeGreaterThan(60);
    expect(count((p) => p.startsWith('astro'))).toBeGreaterThan(40);
    const pairs = run.findings
      .filter((f) => f.rule === null && bundleOf(f.a, f.b) !== 'other' && !DEFERRED_TO_Q8G.has(`${f.a} | ${f.b}`))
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
  /** 해머 i의 메시(movement.hammers[i] 밑의 물리 부품 하나). */
  const hammer = (i: number): Solid => {
    const under = (o: THREE.Object3D | null): boolean => {
      for (; o; o = o.parent) if (o === movement.hammers[i]) return true;
      return false;
    };
    const found = solids.filter((s) => s.meta.kind === 'mesh' && under(s.meta.mesh));
    expect(found, `해머 ${i}`).toHaveLength(1);
    return found[0];
  };
  const wire = (i: number): Solid => get(`gongs/${i}`);
  /** 해머 5개를 같은 각(rad)에 두고 물리 부품을 다시 잡는다. */
  const pose = (angle: number): void => {
    for (const h of movement.hammers) h.rotation.x = angle;
    updateSolids([movement.group], solids);
  };

  it('해머 i는 쉬는 자리(0)에서 공 i 와이어 위에 0.2~0.6 떠 있고, 어느 와이어에도 닿지 않는다', () => {
    pose(0);
    for (let i = 0; i < 5; i++) {
      // 머리 밑 모서리가 해머의 가장 낮은 점이고 와이어 i 바로 위에 있다. 실측 0.376(기본 품질, 단면 10각).
      const gap = hammer(i).box[2] - wire(i).box[5];
      expect(gap, `해머 ${i}`).toBeGreaterThan(0.2);
      expect(gap, `해머 ${i}`).toBeLessThan(0.6);
      for (let j = 0; j < 5; j++) expect(measure(hammer(i), wire(j), 0), `해머 ${i} - 공 ${j}`).toBeNull();
    }
  });

  it('타격 각(CONTACT)에서 해머 i는 제 공 i 와이어에만 허용 오차 안(0~0.01)으로 닿는다', () => {
    pose(CONTACT);
    for (let i = 0; i < 5; i++) {
      const hit = measure(hammer(i), wire(i), 0);
      expect(hit, `해머 ${i}`).not.toBeNull();
      expect(hit!.depth, `해머 ${i}`).toBeGreaterThan(0);
      expect(hit!.depth, `해머 ${i}`).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
      for (let j = 0; j < 5; j++) if (j !== i) expect(measure(hammer(i), wire(j), 0), `해머 ${i} - 공 ${j}`).toBeNull();
    }
    pose(0);
  });

  it('해머마다 피벗 스터드가 뒤 플레이트 안쪽 면에 서고, 피벗 나사가 눈을 꿰어 그 스터드에 박힌다', () => {
    pose(0);
    const plateFace = get('backPlate').box[5];
    const tip = new THREE.Vector3();
    for (let i = 0; i < 5; i++) {
      const stud = get(`hw:stud@hammers#${i}`);
      expect(stud.box[2], `스터드 ${i}`).toBeCloseTo(plateFace, 5);
      const screw = movement.hardware.items.filter((h) => h.kind === 'screw' && h.owner.id === 'hammers')[i];
      expect(screw.screwSize).toBe('pivot');
      // 나사 머리 밑면 중심에서 축의 반대쪽으로 생크 길이만큼 간 점이 생크 끝이다.
      const m = new THREE.Matrix4();
      screw.mesh.getMatrixAt(screw.index, m);
      const axis = new THREE.Vector3().setFromMatrixColumn(m, 2).normalize();
      tip.setFromMatrixPosition(m).addScaledVector(axis, -SCREW_SIZES.pivot.length);
      expect(Math.abs(axis.z), `나사 ${i} 축은 수평`).toBeLessThan(1e-9);
      expect(stud.signedDistance(tip.x, tip.y, tip.z), `나사 ${i} 끝이 스터드 속`).toBeGreaterThan(0.1);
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
