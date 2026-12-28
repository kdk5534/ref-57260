// Q8g 배치 게이트 — 캘린더·히브리력·시간방정식·모션 웍스·문 아이들러·표시 휠과 앞 플레이트의 간섭이 0이고, 자정 점프 동안에도 서로 파고들지 않는지 검증
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import {
  hebrewDayStateOf, lengthLeverAngleFor, lengthRollerGap, programTrackRadiusAt, HEBREW_CYCLE_MONTHS, HEB_POS, HEB_TEETH, HEB_MODULE,
  PROGRAM_TRACK_RADIUS, MonthLengthLeverNode,
} from '../src/movement/modules/hebrewCalendar';
import { CAL_IDS, CAL_POS } from '../src/movement/modules/perpetualCalendar';
import { collectSolids, updateSolids, auditSolids, type Penetration } from './interference/audit';
import { PoseRig, POSES } from './interference/poses';
import { runAudit } from './interference/run';
import { classify, MotionLog } from './interference/rules';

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

const rigPose = {
  now: new Date(0), running: true, movementWind: 0.8, strikingWind: 0.6, alarmWind: 0.5, wound: { movement: 0, striking: 0, alarm: 0 },
  crownPosition: 'winding', sonnerieMode: 'grande', nightSilence: true, alarmHour: 7, alarmMinute: 0, alarmEnabled: false, alarmSound: 'plain',
} as const;

/** 서울 자정(그날 → 다음 날)의 UTC 시각. */
const seoulMidnight = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) + 15 * 3_600_000;
const dayIndexOf = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) / 86_400_000;

describe('자정 점프 동안', () => {
  const rig = new PoseRig(movement);
  POSES[0].apply(rig);
  const solids = collectSolids(movement).filter((s) => inBundle(s.id));
  const nights: Array<[string, number, number, number]> = [
    ['평일', 2026, 12, 15],
    ['주·연·월 끝(12월 31일)', 2026, 12, 31],
    ['28일 달 끝', 2027, 2, 28],
    ['일요일(ISO 주 끝)', 2027, 1, 3],
    ['히브리 29일 달 끝', 2027, 1, 8],
    ['로쉬 하샤나 전날', 2027, 10, 1],
  ];

  it('훑는 밤들이 실제로 그 경계다', () => {
    const at = (i: number): ReturnType<typeof hebrewDayStateOf> => hebrewDayStateOf(dayIndexOf(nights[i][1], nights[i][2], nights[i][3]));
    expect([at(4).day, at(4).monthLength]).toEqual([29, 29]);
    expect(at(5).daysToYomKippur).toBe(10);
  });

  it.each(nights)('%s 밤에 부품끼리 파고들지 않는다', (_, y, m, d) => {
    const motion = new MotionLog();
    const raw: Array<{ f: number; p: Penetration }> = [];
    // 멈춘 부품끼리는 위의 P0 감사가 보므로, 여기서는 그 밤에 움직인 부품이 낀 쌍만 본다.
    const before = new Map(solids.map((s) => [s, s.stateKey]));
    for (const f of [0.15, 0.35, 0.5, 0.65, 0.85]) {
      rig.settle({ ...rigPose, now: new Date(seoulMidnight(y, m, d) - 60_000 * (1 - f)) }, 2, 0.05);
      updateSolids([movement.group], solids);
      motion.record(solids);
      const moved = new Set(solids.filter((s) => s.stateKey !== before.get(s)));
      for (const p of auditSolids(solids, { only: moved })) raw.push({ f, p });
    }
    const found = raw.filter(({ p }) => classify(p, { motion }) === null)
      .map(({ f, p }) => `${p.a.id} | ${p.b.id} ${p.depth.toFixed(3)} @${f}`);
    expect(found).toEqual([]);
  }, 120_000);
});

describe('월 길이 레버', () => {
  it('235칸 어디서 멈춰도 롤러가 그 칸 바닥에 닿아 있다', () => {
    for (let slot = 0; slot < HEBREW_CYCLE_MONTHS; slot += 1) {
      const length = programTrackRadiusAt(slot) === PROGRAM_TRACK_RADIUS[29] ? 29 : 30;
      expect(Math.abs(lengthRollerGap(slot, lengthLeverAngleFor(length))), `칸 ${slot}`).toBeLessThan(0.005);
    }
  });

  it('칸을 넘는 내내 트랙에 붙어 있고 파고들지 않는다', () => {
    const node = new MonthLengthLeverNode({ id: 'l', programId: 'p' });
    const pitch = (Math.PI * 2) / HEBREW_CYCLE_MONTHS;
    for (let slot = 0; slot < 40; slot += 1) for (let f = 0; f < 1; f += 0.05) {
      const angle = node.evaluate({ driveMs: 0, out: new Map([['p', -(slot + f) * pitch]]), state: {} });
      expect(lengthRollerGap(slot + f, angle), `칸 ${(slot + f).toFixed(2)}`).toBeGreaterThan(-0.003);
    }
  });
});

describe('24시간 휠 물림', () => {
  it('한 피치를 도는 동안 캘린더·히브리 전달 피니언과 파고들지 않는다', () => {
    POSES[0].apply(new PoseRig(movement));
    const c = movement.perpetualCalendar;
    const h = movement.hebrewCalendar;
    const solids = collectSolids(movement)
      .filter((s) => /^(calendarTransferWheel|twentyFourHourWheel|hebTransferPinion|hebDayWheel|hourWheel)$/.test(partIdOf(s.id)));
    // [부품, 24시간 휠이 1만큼 돌 때의 회전]. 전달 아버는 하루 3.2회전, 아워 휠은 2회전이다.
    const moving: Array<[THREE.Object3D, number]> = [
      [c.objects[CAL_IDS.twentyFourHour], -1], [h.dayWheel, -1], [c.objects[CAL_IDS.transfer], 3.2], [h.transferPinion, 3.2], [movement.motionWorks.hourWheel, -2],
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
  it('히브리 전달단은 모듈 피치 반지름 합만큼 떨어지고, 전달·날짜 축은 배럴 브릿지에서 히브리 층까지 한 아버다', () => {
    expect(HEB_POS.transferPinion.distanceTo(HEB_POS.dayWheel))
      .toBeCloseTo(((HEB_TEETH.transferPinion + HEB_TEETH.dayWheel) * HEB_MODULE) / 2, 12);
    const arbors = movement.hardware.items.filter((h) => h.kind === 'arbor').map((h) => {
      const m = new THREE.Matrix4();
      h.mesh.getMatrixAt(h.index, m);
      return { at: new THREE.Vector3().setFromMatrixPosition(m), length: h.length };
    });
    const through = (p: THREE.Vector2): number => arbors
      .filter((a) => Math.hypot(a.at.x - p.x, a.at.y - p.y) < 1e-3).reduce((m, a) => Math.max(m, a.length), 0);
    expect(through(CAL_POS.transfer)).toBeGreaterThan(6);
    expect(through(HEB_POS.dateStar)).toBeGreaterThan(6);
    expect(through(new THREE.Vector2(0, 0))).toBeGreaterThan(24);
  });
});
