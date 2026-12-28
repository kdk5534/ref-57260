// Q8f 배치 게이트 — 리피터·소네리·알람 트레인·파워리저브 차동과 배럴 브릿지 윗면의 간섭이 0이고, 랙 부리가 모든 계단에서 스네일을 파고들지 않는지 검증
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import {
  HOUR_SNAIL, QUARTER_SNAIL, MINUTE_SNAIL, RACK_TOOTH, HOUR_SNAIL_OFFSET, QUARTER_SNAIL_OFFSET, MINUTE_SNAIL_OFFSET,
} from '../src/movement/modules/repeater';
import { collectSolids, updateSolids, auditSolids, type Solid } from './interference/audit';
import { PoseRig, POSES, REFERENCE_TIME } from './interference/poses';
import { runAudit } from './interference/run';
import { StrikingEngine } from '../src/core/striking';

// 모든 자세로 보기(PowerShell): $env:INTERFERENCE_FULL=1; npx vitest run tests/strikingLayerLayout.test.ts
const fullMode = import.meta.env.INTERFERENCE_FULL === '1';

/** 감사 id(`부품`, `부품/메시`, `hw:종류@주인#순번`)에서 부품 id를 꺼낸다. */
const partIdOf = (id: string): string => /^hw:[^@]+@([^#]+)#/.exec(id)?.[1] ?? id.split('/')[0].split('#')[0];

/** Q8f 묶음: 타격 층의 모듈 부품과 배럴 브릿지. 쌍의 어느 한쪽이 여기 들면 이 게이트가 본다. */
const inBundle = (id: string): boolean => /^(repeater|sonnerie|alarm|pr(Movement|Striking|Alarm)|barrelBridge)/.test(partIdOf(id));

describe('타격 층 묶음', () => {
  it(fullMode ? '모든 자세에서 간섭 쌍이 0이다' : 'P0에서 간섭 쌍이 0이다', () => {
    const run = runAudit({ auditPoses: fullMode });
    for (const id of ['repeaterHourRack', 'sonneriePinDrum', 'alarmReduction1', 'prMovementSun', 'barrelBridge']) {
      expect(run.solids.some((s) => partIdOf(s.id) === id), id).toBe(true);
    }
    const pairs = run.findings
      .filter((f) => f.rule === null && (inBundle(f.a) || inBundle(f.b)))
      .map((f) => `${f.a} | ${f.b} 깊이 ${f.depth.toFixed(3)} (${f.pose})`);
    expect(pairs).toEqual([]);
  }, 900_000);
});

describe('랙이 스네일에 떨어졌을 때', () => {
  const movement = createMovement(createMaterials());
  const solids = collectSolids(movement);
  const roots = [movement.group, movement.caseGroup];
  POSES[0].apply(new PoseRig(movement));
  updateSolids(roots, solids);
  const solid = (id: string): Solid => {
    const s = solids.find((o) => o.meta.kind === 'mesh' && partIdOf(o.id) === id);
    expect(s, id).toBeDefined();
    return s!;
  };
  const r = movement.repeater;
  const cases = [
    {
      name: '시', rack: r.hourRack, snail: r.hourSnail, ids: ['repeaterHourRack', 'repeaterHourSnail'],
      tooth: RACK_TOOTH.hour, offset: HOUR_SNAIL_OFFSET, divisions: HOUR_SNAIL.steps, fallOf: (i: number) => i + 1,
    },
    {
      name: '쿼터', rack: r.quarterRack, snail: r.quarterSnail, ids: ['repeaterQuarterRack', 'repeaterQuarterSnail'],
      tooth: RACK_TOOTH.quarter, offset: QUARTER_SNAIL_OFFSET, divisions: QUARTER_SNAIL.steps, fallOf: (i: number) => i,
    },
    {
      name: '분', rack: r.minuteRack, snail: r.minuteSnail, ids: ['repeaterMinuteRack', 'repeaterMinuteSnail'],
      tooth: RACK_TOOTH.minute, offset: MINUTE_SNAIL_OFFSET, divisions: MINUTE_SNAIL.lobes * MINUTE_SNAIL.stepsPerLobe,
      fallOf: (i: number) => i % MINUTE_SNAIL.stepsPerLobe,
    },
  ];

  it.each(cases)('$name 랙 부리가 계단마다 스네일 면 바로 위에 선다(파고들지 않고, 한 계단보다 멀지 않다)', (c) => {
    const pair = new Set(c.ids.map(solid));
    // 스네일을 계단 가운데로 돌려 놓고(노드와 같은 위상) 그 계단 수만큼 랙을 떨어뜨린다.
    const deep = (extra: number): number => {
      c.rack.rotation.z += extra;
      updateSolids(roots, solids);
      const depth = auditSolids(solids, { only: pair })
        .filter((p) => pair.has(p.a) && pair.has(p.b)).reduce((m, p) => Math.max(m, p.depth), 0);
      c.rack.rotation.z -= extra;
      return depth;
    };
    const snail0 = c.snail.rotation.z;
    const step = (Math.PI * 2) / c.divisions;
    // 계단 가운데뿐 아니라 이웃 계단에 가까운 자리(3할·9할)도 본다.
    for (let i = 0; i < c.divisions; i++) for (const phase of [0.3, 0.5, 0.9]) {
      c.snail.rotation.z = c.offset + (i + phase) * step;
      c.rack.rotation.z = c.tooth * c.fallOf(i);
      expect(deep(0), `${c.name} 계단 ${i + phase}`).toBeLessThan(0.01);
      expect(deep(c.tooth), `${c.name} 계단 ${i + phase}에서 한 톱니 더`).toBeGreaterThan(0.01);
    }
    c.snail.rotation.z = snail0;
    c.rack.rotation.z = 0;
  }, 120_000);
});

describe('소네리가 울리는 동안', () => {
  it('핀 드럼·리프팅 레버·플라이 트레인·시 랙·팔레트가 움직이는 내내 서로 파고들지 않는다', () => {
    const movement = createMovement(createMaterials());
    const rig = new PoseRig(movement);
    POSES[0].apply(rig);
    const moving = /^(sonnerie(PinDrum|LiftLever|Fly|DrumFly|Governor|Intermediate|Barrel|Hour)|repeaterHour(Rack|Pallet))/;
    const solids = collectSolids(movement).filter((s) => s.meta.kind === 'mesh' && moving.test(partIdOf(s.id)));
    // 12:15 그랑 소네리: 1쿼터 멜로디 4음 뒤에 시 12타가 이어진다.
    const quarter = new Date(REFERENCE_TIME.getTime() - 162_250);
    rig.kinematics.triggerSonnerie(new StrikingEngine().update(new Date(quarter.getTime() - 1000), quarter, 'Asia/Seoul'));
    const found = new Set<string>();
    let drum = 0;
    let rack = 0;
    for (let i = 0; i < 90; i += 1) {
      rig.settle({
        now: REFERENCE_TIME, running: true, movementWind: 0.8, strikingWind: 0.6, alarmWind: 0.5, wound: { movement: 0, striking: 0, alarm: 0 },
        crownPosition: 'winding', sonnerieMode: 'grande', alarmHour: 7, alarmMinute: 0, alarmEnabled: false,
      }, 1, 0.053);
      updateSolids([movement.group], solids);
      drum = Math.max(drum, movement.sonnerie.pinDrum.rotation.z);
      rack = Math.max(rack, movement.repeater.hourRack.rotation.z);
      for (const p of auditSolids(solids)) if (partIdOf(p.a.id) !== partIdOf(p.b.id)) found.add(`${p.a.id} | ${p.b.id}`);
    }
    expect(drum).toBeGreaterThan(0.5);
    expect(rack).toBeGreaterThan(0.5);
    expect([...found]).toEqual([]);
  }, 120_000);
});
