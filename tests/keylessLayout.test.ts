// Q8e 배치 게이트 — 키리스 웍스·크라운 위치 표시·케이스 12시 부품의 간섭이 0이고, 스템과 직각인 두 물림이 감기·세팅 위치에서 실제로 맞물리는지 검증
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { CLICK_TEETH } from '../src/movement/modules/crownClicks';
import { CLUTCH_SLIDE_SECONDS, CROWN_INDICATOR, KEYLESS_TEETH, ROCKER_SWING_SECONDS, STEM_TRAVEL } from '../src/movement/modules/keyless';
import { collectSolids, updateSolids, auditSolids, measure, PENETRATION_TOLERANCE, type Solid } from './interference/audit';
import { MotionLog, classify } from './interference/rules';
import { PoseRig, POSES } from './interference/poses';
import { runAudit } from './interference/run';

// 모든 자세로 보기(PowerShell): $env:INTERFERENCE_FULL=1; npx vitest run tests/keylessLayout.test.ts
const fullMode = import.meta.env.INTERFERENCE_FULL === '1';

/** 감사 id(`부품`, `부품/메시`, `hw:종류@주인#순번`)에서 부품 id를 꺼낸다. */
const partIdOf = (id: string): string => /^hw:[^@]+@([^#]+)#/.exec(id)?.[1] ?? id.split('/')[0].split('#')[0];

/** Q8e 묶음: 쌍의 어느 한쪽이 이 부품이면 이 게이트가 본다. */
const KEYLESS_IDS = [
  'windingStem', 'windingPinion', 'slidingClutch', 'yoke', 'yokeSpring', 'settingLever', 'crownWheel',
  'intermediateWindingWheel', 'ratchetWheelA', 'ratchetWheel', 'windingRocker', 'goingWindingPinion',
  'strikingWindingPinion', 'strikingWindingWheel1', 'strikingWindingWheel2', 'strikingRatchetWheel',
  'alarmWindingPinion', 'alarmWindingWheel', 'alarmWindingArbor', 'alarmRatchetWheel',
  'settingIdler', 'settingWheel1', 'settingWheel2', 'crownPositionLever', 'crownPositionIndicator',
];
const CASE_IDS = ['caseBand', 'pendant', 'bow', 'crown', 'crownTube', 'alarmCrown', 'monopusher'];
const BUNDLE = new Set([...KEYLESS_IDS, ...CASE_IDS]);
const inBundle = (id: string): boolean => BUNDLE.has(partIdOf(id));

describe('키리스·크라운 위치·케이스 12시 묶음', () => {
  it(fullMode ? '모든 자세에서 간섭 쌍이 0이다' : 'P0에서 간섭 쌍이 0이다', () => {
    const run = runAudit({ auditPoses: fullMode });
    for (const id of BUNDLE) expect(run.solids.some((s) => partIdOf(s.id) === id), id).toBe(true);
    const pairs = run.findings
      .filter((f) => f.rule === null && (inBundle(f.a) || inBundle(f.b)))
      .map((f) => `${f.a} | ${f.b} 깊이 ${f.depth.toFixed(3)} (${f.pose})`);
    expect(pairs).toEqual([]);
  }, 900_000);
});

describe('크라운을 돌리고 당기는 동안', () => {
  const movement = createMovement(createMaterials());
  const solids = collectSolids(movement);
  const roots = [movement.group, movement.caseGroup];
  POSES[0].apply(new PoseRig(movement));
  updateSolids(roots, solids);
  const own = new Set(solids.filter((s) => KEYLESS_IDS.includes(partIdOf(s.id))));
  const mesh = (id: string): Solid => {
    const s = solids.find((o) => o.meta.kind === 'mesh' && partIdOf(o.id) === id);
    expect(s, id).toBeDefined();
    return s!;
  };
  const object = (id: string): THREE.Object3D => movement.parts.find((p) => p.id === id)!.object;
  const minute0 = movement.motionWorks.minuteWheel.rotation.z;
  const wound = { movement: 0, striking: 0, alarm: 0 };
  /** 배럴을 더 감은 각·슬라이드 시간·미닛 휠 각을 주고 키리스를 한 번 갱신한다. */
  const pose = (
    wind: { movement?: number; striking?: number; alarm?: number; setting?: number }, mode: 'winding' | 'setting', dtSeconds: number, minuteTurn = 0,
  ): void => {
    wound.movement += wind.movement ?? 0;
    wound.striking += wind.striking ?? 0;
    wound.alarm += wind.alarm ?? 0;
    const [a, b, striking, alarm] = movement.clickBarrels;
    for (const barrel of [a, b]) barrel.wound.rotation.z += wind.movement ?? 0;
    striking.wound.rotation.z += wind.striking ?? 0;
    alarm.wound.rotation.z += wind.alarm ?? 0;
    const { pipe } = movement.alarmSetting;
    pipe.rotation.z += wind.setting ?? 0;
    movement.motionWorks.minuteWheel.rotation.z = minute0 + minuteTurn;
    movement.keyless.update({
      movementWound: wound.movement, strikingWound: wound.striking, strikingLimit: 1, alarmWound: wound.alarm, alarmSetting: pipe.rotation.z, mode,
      minuteWheelAngle: minute0 + minuteTurn, ratchetAngles: movement.clickBarrels.map((c) => c.wound.rotation.z), dtSeconds,
    });
    movement.crown.rotation.y = movement.keyless.stemAngle;
    movement.alarmCrown.rotation.x = movement.keyless.alarmStemAngle;
    movement.crown.position.y = movement.keyless.stemTravel;
    movement.caseExterior.indicator.rotation.z = movement.keyless.indicatorAngle;
    updateSolids(roots, solids);
  };

  it('감기·세팅 위치와 그 사이 어디에서도, 기어 위상이 어떻든 키리스 부품이 무엇도 파고들지 않는다', () => {
    const motion = new MotionLog();
    const found = new Map<string, string>();
    const raw: Array<{ label: string; p: ReturnType<typeof auditSolids>[number]; depth: number }> = [];
    const look = (label: string): void => {
      motion.record(solids);
      for (const p of auditSolids(solids, { only: own })) {
        if (classify(p, { motion, skipGeometric: false }) !== null && p.a.meta.part === p.b.meta.part) continue;
        raw.push({ label, p, depth: p.depth });
      }
    };
    // 감기: 라체 휠 한 피치를 7칸으로 나눠 본다. 무브먼트 쪽 다음에 전환 요크가 건너가는 도중과 타격 쪽을 본다.
    const goingStep = (Math.PI * 2) / KEYLESS_TEETH.ratchetWheel / 7;
    const strikingStep = (Math.PI * 2) / KEYLESS_TEETH.strikingRatchetWheel / 7;
    const alarmStep = (Math.PI * 2) / KEYLESS_TEETH.alarmRatchetWheel / 7;
    for (let i = 0; i < 7; i++) look(`감기 위상 ${i}`), pose({ movement: goingStep, alarm: alarmStep }, 'winding', 0);
    // 알람 크라운: 감는 동안에는 설정 관의 클릭이, 맞추는 동안에는 감기 아버의 클릭이 톱니를 넘는다. 톱니 하나를 8칸으로 나눠 본다.
    const clickStep = (Math.PI * 2) / CLICK_TEETH / 8;
    const arborPerBarrel = KEYLESS_TEETH.alarmRatchetWheel / KEYLESS_TEETH.alarmWindingWheelPinion;
    for (let i = 0; i < 8; i++) pose({ alarm: clickStep / arborPerBarrel }, 'winding', 0), look(`알람 감기 ${i}/8`);
    for (let i = 0; i < 8; i++) pose({ setting: clickStep }, 'winding', 0), look(`알람 맞춤 ${i}/8`);
    for (let i = 1; i <= 8; i++) pose({ striking: 1e-6 }, 'winding', ROCKER_SWING_SECONDS / 8), look(`전환 ${i}/8`);
    for (let i = 0; i < 7; i++) pose({ striking: strikingStep }, 'winding', 0), look(`타격 감기 위상 ${i}`);
    // 당김: 여러 슬라이드 지점에서 멈춰 본다.
    for (let i = 1; i <= 8; i++) pose({}, 'setting', CLUTCH_SLIDE_SECONDS / 8), look(`당김 ${i}/8`);
    // 세팅: 미닛 휠이 돌며 세팅 트레인 위상이 바뀐다.
    for (let i = 1; i <= 7; i++) pose({}, 'setting', 0, i * 0.041), look(`세팅 위상 ${i}`);
    pose({}, 'winding', CLUTCH_SLIDE_SECONDS);
    look('되밀음');
    for (const { label, p, depth } of raw) {
      if (classify(p, { motion, skipGeometric: false }) !== null) continue;
      const key = `${p.a.id} | ${p.b.id}`;
      if (!found.has(key)) found.set(key, `${key} 깊이 ${depth.toFixed(3)} (${label})`);
    }
    expect([...found.values()]).toEqual([]);
  }, 300_000);

  it('감기 위치에서 와인딩 피니언과 크라운 휠이 직각으로 물린다 — 휠을 반 피치 돌리면 이끼리 파고든다', () => {
    pose({ movement: 0.1 }, 'winding', CLUTCH_SLIDE_SECONDS);
    const [pinion, wheel] = [mesh('windingPinion'), mesh('crownWheel')];
    expect(measure(pinion, wheel)?.depth ?? 0).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
    wheel.meta.mesh.rotation.z += Math.PI / KEYLESS_TEETH.crownWheel;
    updateSolids(roots, solids);
    expect(measure(pinion, wheel)?.depth ?? 0).toBeGreaterThan(0.15);
  });

  it('알람 크라운의 피니언은 감기 휠과, 감기 휠의 피니언은 배럴 래칫 위의 휠과 물린다', () => {
    pose({ alarm: 0.1 }, 'winding', 0);
    const [pinion, ratchet] = [mesh('alarmWindingPinion'), mesh('alarmRatchetWheel')];
    const wheels = solids.filter((s) => s.meta.kind === 'mesh' && ['alarmWindingWheel', 'alarmWindingArbor'].includes(partIdOf(s.id)));
    const deepest = (other: Solid): number => Math.max(...wheels.map((w) => measure(w, other)?.depth ?? 0));
    expect(deepest(pinion)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
    expect(deepest(ratchet)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
    pinion.meta.mesh.rotation.z += Math.PI / KEYLESS_TEETH.alarmWindingPinion;
    ratchet.meta.mesh.rotation.z += Math.PI / KEYLESS_TEETH.alarmRatchetWheel;
    updateSolids(roots, solids);
    expect(deepest(pinion)).toBeGreaterThan(0.15);
    expect(deepest(ratchet)).toBeGreaterThan(0.15);
  });

  it('크라운을 도는 방향에 따라 한쪽 감기 피니언만 물린다', () => {
    const bite = (pinionId: string, wheelId: string, teeth: number): number => {
      const [pinion, wheel] = [mesh(pinionId), mesh(wheelId)];
      expect(measure(pinion, wheel)?.depth ?? 0).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
      wheel.meta.mesh.rotation.z += Math.PI / teeth;
      updateSolids(roots, solids);
      const depth = measure(pinion, wheel)?.depth ?? 0;
      wheel.meta.mesh.rotation.z -= Math.PI / teeth;
      updateSolids(roots, solids);
      return depth;
    };
    const going = (): number => bite('goingWindingPinion', 'intermediateWindingWheel', KEYLESS_TEETH.intermediateWheel);
    const striking = (): number => bite('strikingWindingPinion', 'strikingWindingWheel1', KEYLESS_TEETH.strikingWindingWheel1);
    pose({ movement: 0.1 }, 'winding', 1);
    expect(going()).toBeGreaterThan(0.15);
    expect(striking()).toBe(0);
    pose({ striking: 0.1 }, 'winding', 1);
    expect(going()).toBe(0);
    expect(striking()).toBeGreaterThan(0.15);
  });

  it('클러치 이는 세팅 위치에서만 세팅 중간 휠과 물리고, 캐슬 이빨은 감기 위치에서만 피니언과 물린다', () => {
    const [clutch, idler, pinion] = [mesh('slidingClutch'), mesh('settingIdler'), mesh('windingPinion')];
    const pitch = (Math.PI * 2) / KEYLESS_TEETH.slidingClutch;
    /**
     * 클러치를 제자리에서 어긋나게 돌렸을 때 상대를 파고드는 깊이(0이면 물려 있지 않다). 캐슬 이빨은 모양이 같아
     * 반 피치면 딱 포개져 깊이가 얕게 나오므로 1/4 피치만 돌린다.
     */
    const bite = (other: Solid): number => {
      const turn = other === pinion ? pitch / 4 : pitch / 2;
      clutch.meta.mesh.rotation.z += turn;
      updateSolids(roots, solids);
      const depth = measure(clutch, other)?.depth ?? 0;
      clutch.meta.mesh.rotation.z -= turn;
      updateSolids(roots, solids);
      return depth;
    };
    pose({ movement: 0.1 }, 'winding', CLUTCH_SLIDE_SECONDS);
    expect(bite(idler)).toBe(0);
    expect(bite(pinion)).toBeGreaterThan(0.1);
    pose({}, 'setting', CLUTCH_SLIDE_SECONDS);
    expect(measure(clutch, idler)?.depth ?? 0).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
    expect(bite(idler)).toBeGreaterThan(0.1);
    expect(bite(pinion)).toBe(0);
  });

  it('크라운을 당기면 세팅 레버가 갈래 레버를, 갈래 레버가 표시판의 핀을 밀어 창의 글자가 R에서 M으로 바뀐다', () => {
    const { pitch, plate } = CROWN_INDICATOR;
    /** 두 부품 사이의 틈(mm)이 갈래의 유격(0.02)보다 작다. */
    const touching = (a: string, b: string): void => {
      const lever = object(a);
      const free = lever.rotation.z;
      const hit = [-1, 1].map((s) => {
        lever.rotation.z = free + s * 0.03;
        updateSolids(roots, solids);
        return solids.filter((o) => partIdOf(o.id) === a && o.meta.kind === 'mesh').some((x) => (
          solids.some((y) => partIdOf(y.id) === b && y.meta.kind === 'mesh' && (measure(x, y)?.depth ?? 0) > PENETRATION_TOLERANCE)));
      });
      lever.rotation.z = free;
      updateSolids(roots, solids);
      expect(hit, `${a} | ${b}`).toEqual([true, true]);
    };
    pose({}, 'winding', CLUTCH_SLIDE_SECONDS);
    expect([movement.keyless.stemTravel, movement.keyless.indicatorAngle * plate]).toEqual([0, expect.closeTo(-pitch, 9)]);
    for (const at of [0, 0.5, 0.5]) {
      pose({}, 'setting', CLUTCH_SLIDE_SECONDS * at);
      touching('crownPositionLever', 'settingLever');
      touching('crownPositionLever', 'crownPositionIndicator');
    }
    expect([movement.keyless.stemTravel, movement.keyless.indicatorAngle * plate]).toEqual([STEM_TRAVEL, expect.closeTo(pitch, 9)]);
    pose({}, 'winding', CLUTCH_SLIDE_SECONDS);
  });
});
