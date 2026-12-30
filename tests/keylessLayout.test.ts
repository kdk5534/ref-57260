// Q8e 배치 게이트 — 키리스 웍스·크라운 위치 표시·케이스 12시 부품의 간섭이 0이고, 스템과 직각인 두 물림이 감기·세팅 위치에서 실제로 맞물리는지 검증
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { CLICK_TEETH } from '../src/movement/modules/crownClicks';
import { CLUTCH_SLIDE_SECONDS, KEYLESS_TEETH, ROCKER_SWING_SECONDS } from '../src/movement/modules/keyless';
import { CROWN_INDICATOR, SETTING_AXES, SETTING_TEETH, STEM_PULL, type CrownMode } from '../src/movement/modules/settingLayout';
import { collectSolids, updateSolids, auditSolids, measure, PENETRATION_TOLERANCE, type Solid } from './interference/audit';
import { MotionLog, classify } from './interference/rules';
import { PoseRig, POSES } from './interference/poses';
import { runAudit } from './interference/run';
import { ENGRAVING_ATLAS } from '../src/geometry/caseParts';

// 모든 자세로 보기(PowerShell): $env:INTERFERENCE_FULL=1; npx vitest run tests/keylessLayout.test.ts
const fullMode = import.meta.env.INTERFERENCE_FULL === '1';

/** 감사 id(`부품`, `부품/메시`, `hw:종류@주인#순번`)에서 부품 id를 꺼낸다. */
const partIdOf = (id: string): string => /^hw:[^@]+@([^#]+)#/.exec(id)?.[1] ?? id.split('/')[0].split('#')[0];

/** Q8e 묶음: 쌍의 어느 한쪽이 이 부품이면 이 게이트가 본다. */
const KEYLESS_IDS = [
  'windingStem', 'windingPinion', 'slidingClutch', 'yoke', 'yokeSpring', 'settingLever', 'settingLeverSpring', 'crownWheel',
  'intermediateWindingWheel', 'ratchetWheelA', 'ratchetWheel', 'windingRocker', 'goingWindingPinion',
  'strikingWindingPinion', 'strikingWindingWheel1', 'strikingWindingWheel2', 'strikingRatchetWheel',
  'alarmWindingPinion', 'alarmWindingWheel', 'alarmWindingArbor', 'alarmRatchetWheel',
  'settingIdler', 'settingRocker', 'settingTimePinion', 'settingZonePinion', 'settingWheel1', 'settingWheel2', 'crownPositionLever', 'crownPositionIndicator',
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
  const zoneShaft = object('zoneShaft');
  const zone0 = zoneShaft.rotation.z;
  const wound = { movement: 0, striking: 0, alarm: 0 };
  /** 배럴을 더 감은 각·슬라이드 시간·미닛 휠 각을 주고 키리스를 한 번 갱신한다. */
  const pose = (
    wind: { movement?: number; striking?: number; alarm?: number; setting?: number }, mode: CrownMode, dtSeconds: number, minuteTurn = 0, zoneTurn = 0,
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
    zoneShaft.rotation.z = zone0 + zoneTurn;
    movement.keyless.update({
      movementWound: wound.movement, strikingWound: wound.striking, strikingLimit: 1, alarmWound: wound.alarm, alarmSetting: pipe.rotation.z, mode,
      minuteWheelAngle: minute0 + minuteTurn, zoneWheelAngle: zone0 + zoneTurn, ratchetAngles: movement.clickBarrels.map((c) => c.wound.rotation.z), dtSeconds,
    });
    movement.crown.rotation.y = movement.keyless.stemAngle;
    movement.alarmCrown.rotation.x = movement.keyless.alarmStemAngle;
    movement.crown.position.y = movement.keyless.stemTravel;
    movement.caseExterior.indicator.rotation.z = movement.keyless.indicatorAngle;
    updateSolids(roots, solids);
  };

  /** steps가 부르는 자세마다 키리스 부품을 재고, 끝까지 움직여 본 뒤에도 설명되지 않는 간섭을 모은다. */
  const sweep = (steps: (look: (label: string) => void) => void): string[] => {
    const motion = new MotionLog();
    // 배럴 셋을 조금씩 감아, 함께 도는 부품을 가려낼 움직임을 먼저 적는다.
    for (const wind of [{ striking: 0.1, alarm: 0.1 }, { movement: 0.1 }]) motion.record(solids), pose(wind, 'winding', 1);
    motion.record(solids);
    const found = new Map<string, string>();
    const raw: Array<{ label: string; p: ReturnType<typeof auditSolids>[number]; depth: number }> = [];
    const look = (label: string): void => {
      motion.record(solids);
      for (const p of auditSolids(solids, { only: own })) {
        if (classify(p, { motion, skipGeometric: false }) !== null && p.a.meta.part === p.b.meta.part) continue;
        raw.push({ label, p, depth: p.depth });
      }
    };
    steps(look);
    for (const { label, p, depth } of raw) {
      if (classify(p, { motion, skipGeometric: false }) !== null) continue;
      const key = `${p.a.id} | ${p.b.id}`;
      if (!found.has(key)) found.set(key, `${key} 깊이 ${depth.toFixed(3)} (${label})`);
    }
    return [...found.values()];
  };

  it('크라운과 알람 크라운을 감고 맞추는 동안, 기어 위상이 어떻든 키리스 부품이 무엇도 파고들지 않는다', () => expect(sweep((look) => {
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
  })).toEqual([]), 300_000);

  const zoneStep = (Math.PI * 2) / SETTING_TEETH.zoneWheel / 7;
  it('크라운을 한 번 당겨 제2시간대를 맞추는 동안 키리스 부품이 무엇도 파고들지 않는다', () => expect(sweep((look) => {
    // 당김: 여러 슬라이드 지점에서 멈춰 본다.
    for (let i = 1; i <= 8; i++) pose({}, 'zone', CLUTCH_SLIDE_SECONDS / 8), look(`첫 걸음 ${i}/8`);
    // 제2시간대: 전달 휠이 돌며 피니언과 중간 휠의 위상이 바뀐다.
    for (let i = 1; i <= 7; i++) pose({}, 'zone', 0, 0, i * zoneStep), look(`제2시간대 위상 ${i}`);
  })).toEqual([]), 300_000);

  it('크라운을 두 번 당겨 시각을 맞추고 되밀어 넣는 동안 키리스 부품이 무엇도 파고들지 않는다', () => expect(sweep((look) => {
    pose({}, 'zone', CLUTCH_SLIDE_SECONDS, 0, 7 * zoneStep), look('한 번 당김');
    for (let i = 1; i <= 14; i++) pose({}, 'setting', CLUTCH_SLIDE_SECONDS / 14, 0, 7 * zoneStep), look(`둘째 걸음 ${i}/14`);
    // 세팅: 미닛 휠이 돌며 세팅 트레인 위상이 바뀐다.
    for (let i = 1; i <= 7; i++) pose({}, 'setting', 0, i * 0.041), look(`세팅 위상 ${i}`);
    pose({}, 'winding', 2 * CLUTCH_SLIDE_SECONDS);
    look('되밀음');
  })).toEqual([]), 300_000);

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

  it('클러치 이는 당긴 자리에서만 세팅 중간 휠과 물리고, 캐슬 이빨은 감기 위치에서만 피니언과 물린다', () => {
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
    for (const mode of ['zone', 'setting'] as const) {
      pose({}, mode, CLUTCH_SLIDE_SECONDS);
      expect(measure(clutch, idler)?.depth ?? 0).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
      expect(bite(idler)).toBeGreaterThan(0.1);
      expect(bite(pinion)).toBe(0);
    }
  });

  it('세팅 로커는 한 번 당기면 제2시간대 피니언만, 두 번 당기면 시각 피니언만 물리고, 자리마다 홈에 잠겨 있다', () => {
    const rocker = object('settingRocker');
    const lever = mesh('crownPositionLever');
    /** 로커를 홈의 유격보다 조금 더 돌려 봤을 때 위치 레버의 핀이 막는지. 그만큼 놀아도 피니언은 이 높이의 4분의 1만큼도 옮겨 가지 않는다. */
    const locked = (): boolean[] => [-1, 1].map((s) => {
      const free = rocker.rotation.z;
      rocker.rotation.z = free + s * 0.025;
      updateSolids(roots, solids);
      const depth = Math.max(...solids.filter((o) => partIdOf(o.id) === 'settingRocker' && o.meta.kind === 'mesh').map((o) => measure(o, lever)?.depth ?? 0));
      rocker.rotation.z = free;
      updateSolids(roots, solids);
      return depth > PENETRATION_TOLERANCE;
    });
    const wheel1 = solids.filter((o) => o.meta.kind === 'mesh' && partIdOf(o.id) === 'settingWheel1');
    /** 시각 피니언을 반 피치 돌렸을 때 세팅 휠 1을 파고드는 깊이. */
    const timeBite = (): number => {
      const pinion = mesh('settingTimePinion');
      pinion.meta.mesh.rotation.z += Math.PI / SETTING_TEETH.time;
      updateSolids(roots, solids);
      const depth = Math.max(...wheel1.map((w) => measure(pinion, w)?.depth ?? 0));
      pinion.meta.mesh.rotation.z -= Math.PI / SETTING_TEETH.time;
      updateSolids(roots, solids);
      return depth;
    };
    const zoneGap = (): number => {
      const pinion = mesh('settingZonePinion').meta.mesh.getWorldPosition(new THREE.Vector3());
      const [x, y] = SETTING_AXES.zoneWheel;
      return Math.hypot(pinion.x - x, pinion.y - y) - ((SETTING_TEETH.zone + SETTING_TEETH.zoneWheel) * 0.35) / 2;
    };
    for (const mode of ['winding', 'zone'] as const) {
      pose({}, mode, 2 * CLUTCH_SLIDE_SECONDS);
      expect([timeBite(), zoneGap()], mode).toEqual([0, expect.closeTo(0, 6)]);
      expect(locked(), mode).toEqual([true, true]);
    }
    pose({}, 'setting', CLUTCH_SLIDE_SECONDS);
    expect(timeBite()).toBeGreaterThan(0.1);
    expect(zoneGap()).toBeGreaterThan(2 * 0.35);
    expect(locked()).toEqual([true, true]);
    pose({}, 'winding', 2 * CLUTCH_SLIDE_SECONDS);
  });

  it('크라운을 당기면 세팅 레버가 갈래 레버를, 갈래 레버가 표시판의 핀을 밀어 창의 글자가 R에서 C, M으로 바뀐다', () => {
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
    const shown = (): [number, number] => [movement.keyless.stemTravel, movement.keyless.indicatorAngle * plate];
    pose({}, 'winding', 2 * CLUTCH_SLIDE_SECONDS);
    expect(shown()).toEqual([STEM_PULL.winding, expect.closeTo(-pitch, 9)]);
    for (const mode of ['zone', 'setting'] as const) {
      for (const at of [0, 0.5, 0.5]) {
        pose({}, mode, CLUTCH_SLIDE_SECONDS * at);
        touching('crownPositionLever', 'settingLever');
        touching('crownPositionLever', 'crownPositionIndicator');
      }
      // 글자판의 글자는 판의 가운데에서 R +3, C −0.6, M −3mm에 찍혀 있다.
      const letter = ENGRAVING_ATLAS.regions.crownPosition.glyphs.find((g) => g.text === (mode === 'zone' ? 'C' : 'M'))!;
      expect(shown()).toEqual([STEM_PULL[mode], expect.closeTo(-(letter.a - 0.5) * 9.2, 2)]);
    }
    pose({}, 'winding', 2 * CLUTCH_SLIDE_SECONDS);
  });
});
