// Q8g 배치 게이트 — 캘린더·히브리력·시간방정식·모션 웍스·문 아이들러·표시 휠과 앞 플레이트의 간섭이 0인지 검증(자정에 넘어가는 동안은 motionSweepMidnight가 본다)
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { HEB_AXIS } from '../src/movement/modules/hebrewLayout';
import { CAL_IDS, CAL_POS } from '../src/movement/modules/perpetualCalendar';
import { collectSolids, updateSolids, auditSolids } from './interference/audit';
import { PoseRig, POSES } from './interference/poses';
import { runAudit } from './interference/run';

// 모든 자세로 보기(PowerShell): $env:INTERFERENCE_FULL=1; npx vitest run tests/calendarLayerLayout.test.ts
const fullMode = import.meta.env.INTERFERENCE_FULL === '1';

const partIdOf = (id: string): string => /^hw:[^@]+@([^#]+)#/.exec(id)?.[1] ?? id.split('/')[0].split('#')[0];
const movement = createMovement(createMaterials());
/** Q8g 묶음: 네 모듈의 부품 전부와 표시 휠·캘린더 층을 지나는 기어 열·센터 튜브·앞 플레이트. */
const bundle = new Set([
  ...[movement.perpetualCalendar, movement.hebrewCalendar, movement.equationWorks, movement.motionWorks]
    .flatMap((m) => m.parts.map((p) => p.id)),
  'dayWheel', 'monthWheel', 'hebrewWheel', 'handWeekdayTransfer', 'handMonthTransfer', 'handWeekTransfer', 'centerTube', 'frontPlate',
]);
const inBundle = (id: string): boolean => bundle.has(partIdOf(id));

describe('캘린더 층 묶음', () => {
  it(fullMode ? '모든 자세에서 간섭 쌍이 0이다' : 'P0에서 간섭 쌍이 0이다', () => {
    const run = runAudit({ auditPoses: fullMode });
    const seen = new Set(run.solids.map((s) => partIdOf(s.id)));
    for (const id of bundle) expect(seen.has(id), id).toBe(true);
    const pairs = run.findings
      .filter((f) => f.rule === null && (inBundle(f.a) || inBundle(f.b)))
      .map((f) => `${f.a} | ${f.b} 깊이 ${f.depth.toFixed(3)} (${f.pose})`);
    expect(pairs).toEqual([]);
  }, 900_000);
});

describe('24시간 휠 물림', () => {
  it('한 피치를 도는 동안 캘린더 전달 피니언과 파고들지 않는다', () => {
    POSES[0].apply(new PoseRig(movement));
    const c = movement.perpetualCalendar;
    const solids = collectSolids(movement)
      .filter((s) => /^(calendarTransferWheel|twentyFourHourWheel|hourWheel)$/.test(partIdOf(s.id)));
    // [부품, 24시간 휠이 1만큼 돌 때의 회전]. 전달 아버는 하루 3.2회전, 아워 휠은 2회전이다.
    const moving: Array<[THREE.Object3D, number]> = [
      [c.objects[CAL_IDS.twentyFourHour], -1], [c.objects[CAL_IDS.transfer], 3.2], [movement.motionWorks.hourWheel, -2],
    ];
    const start = moving.map(([o]) => o.rotation.z);
    const found: string[] = [];
    for (let k = 0; k <= 12; k += 1) {
      const turn = (k / 12) * (Math.PI / 16);
      moving.forEach(([o, rate], i) => { o.rotation.z = start[i] + rate * turn; });
      updateSolids([movement.group], solids);
      for (const p of auditSolids(solids)) {
        if (partIdOf(p.a.id) !== partIdOf(p.b.id)) found.push(`${p.a.id} | ${p.b.id} ${p.depth.toFixed(3)} @${k}`);
      }
    }
    moving.forEach(([o], i) => { o.rotation.z = start[i]; });
    expect(found).toEqual([]);
  }, 60_000);
});

describe('한 축에 실린 부품', () => {
  it('전달·히브리 날짜·히브리 핑거 축은 배럴 브릿지에서 히브리 층까지 한 아버다', () => {
    const arbors = movement.hardware.items.filter((h) => h.kind === 'arbor').map((h) => {
      const m = new THREE.Matrix4();
      h.mesh.getMatrixAt(h.index, m);
      return { at: new THREE.Vector3().setFromMatrixPosition(m), length: h.length };
    });
    const through = (p: THREE.Vector2): number => arbors
      .filter((a) => Math.hypot(a.at.x - p.x, a.at.y - p.y) < 1e-3).reduce((m, a) => Math.max(m, a.length), 0);
    expect(through(CAL_POS.transfer)).toBeGreaterThan(6);
    expect(through(new THREE.Vector2(...HEB_AXIS.date))).toBeGreaterThan(6);
    expect(through(new THREE.Vector2(...HEB_AXIS.finger))).toBeGreaterThan(6);
    expect(through(new THREE.Vector2(0, 0))).toBeGreaterThan(24);
  });
});
