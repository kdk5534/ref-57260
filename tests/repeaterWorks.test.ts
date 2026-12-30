// 미닛 리피터 기구의 스네일 위상·랙 스텝·회수·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { buildMotionWorks, buildMotionWorksGraph, wallClockDriveMs } from '../src/movement/modules/motionWorks';
import {
  buildRepeater, registerRepeater, readRepeaterSnails, REP_IDS,
  repeaterReadingAt, repeaterRun, repeaterArmed, RackNode, FALL_SECONDS, REPEATER_DROP, RACKS,
  REP_POS, REP_SLICE, REP_THICKNESS,
  hourSnailRadius, quarterSnailRadius, minuteSnailRadius,
  type RepeaterReading,
} from '../src/movement/modules/repeater';
import {
  HOUR_FINGER, HOUR_FINGER_ANGLE, HOUR_JUMP_LEAD, HOUR_JUMPER, HOUR_STAR, hourFingerLoop, hourIndexAt, REP_DRIVE_MODULE, REP_MODULE, REP_TEETH, SURPRISE_KICK,
} from '../src/movement/modules/hourIndex';
import { placed } from '../src/movement/modules/calendarLayout';
import { clearOfTeeth } from '../src/movement/modules/indexWorks';
import { direction, type Pt } from '../src/movement/modules/planarContact';
import {
  HOUR_SNAIL, QUARTER_SNAIL, MINUTE_SNAIL, palletAngle, PALLET_TURN, rackSpring, RACK_CLEARANCE, RACK_TEETH,
} from '../src/movement/modules/strikeRacks';
import {
  BARREL_RATE, drumSecondsFor, HOOK_OPEN, PALLET_ARMS, REPEATER_LEAD, restingStrikeDrive, runSeconds, SECTIONS, SONNERIE_LEAD, STEP_SECONDS, STRIKE_IDS, strikeTimes,
  StrikeTrainDriver,
  type StrikeDrive, type StrikeSection,
} from '../src/movement/modules/strikePlan';
import { StrikeAngleNode, strikeGraphState } from '../src/movement/modules/sonnerie';

import { BARREL_BRIDGE_FACE_Z } from '../src/movement/modules/hardware';
import { BLADE_WIDTH } from '../src/geometry/flatPart';
import { CASE_DIMENSIONS } from '../src/geometry/caseParts';

const TWO_PI = Math.PI * 2;
const mats = createMaterials();
const motion = buildMotionWorks(mats);
const repeater = buildRepeater(mats);
const graph = buildMotionWorksGraph(motion);
registerRepeater(graph, repeater);
// 팔레트가 박힌 시·쿼터·분 축. 앱에서는 타격 트레인(strikeWorks)이 돌리고, 그 회전은 strikeTrain.test.ts가 본다.
for (const section of SECTIONS) {
  graph.add(new StrikeAngleNode(STRIKE_IDS[section], (d) => palletAngle(section, d.turned[section])));
}

const IDLE = strikeGraphState(restingStrikeDrive());

/** reading을 치는 운행을 걸고 발동 뒤 t초의 상태를 읽는다. */
function driveAt(reading: RepeaterReading, t: number): StrikeDrive {
  const driver = new StrikeTrainDriver();
  driver.sample(0, 0);
  driver.trigger(repeaterRun(reading), null, 0);
  return driver.sample(Math.max(0, t - REPEATER_LEAD) * BARREL_RATE, t);
}
const rackSteps = (section: StrikeSection, drive: StrikeDrive): number => (
  new RackNode('rack', RACKS[section]).evaluate({ driveMs: 0, out: new Map(), state: { strike: drive } }) / RACKS[section].tooth
);

/** 벽시계 시:분:초에서 기구를 돌리고 출력 스냅숏을 돌려준다. */
function evalAt(hour: number, minute: number, second = 0): Map<string, number> {
  return new Map(graph.evaluate(wallClockDriveMs(hour, minute, second), IDLE));
}

describe('스네일 위상', () => {
  it('24시간 × 60분 전수에서 세 스네일 스텝이 시·쿼터·분과 일치한다', () => {
    for (let h = 0; h < 24; h += 1) {
      for (let m = 0; m < 60; m += 1) {
        const read = readRepeaterSnails(evalAt(h, m));
        expect(read, `${h}:${m}`).toEqual(repeaterReadingAt(h, m));
      }
    }
  });

  it('분 스네일은 쿼터 안에서만 깊어지고 쿼터 경계에서 0으로 돌아온다', () => {
    for (const base of [0, 15, 30, 45]) {
      for (let k = 0; k < 15; k += 1) {
        expect(readRepeaterSnails(evalAt(9, base + k)).minute).toBe(k);
      }
    }
  });

  it('정각 직전·직후에도 시 스네일이 흔들리지 않는다(스타는 정각 6초 앞에 튄다)', () => {
    // 5:59:50 → 아직 5시, 6:00:00 → 6시.
    expect(readRepeaterSnails(evalAt(5, 59, 0)).hour).toBe(5);
    expect(readRepeaterSnails(evalAt(5, 59, 50)).hour).toBe(5);
    expect(readRepeaterSnails(evalAt(6, 0, 0)).hour).toBe(6);
    expect(readRepeaterSnails(evalAt(6, 0, 30)).hour).toBe(6);
    // 자정·정오는 12타다.
    expect(readRepeaterSnails(evalAt(0, 0, 0)).hour).toBe(12);
    expect(readRepeaterSnails(evalAt(12, 0, 0)).hour).toBe(12);
  });

  it('스네일 반지름은 계단 깊이가 그대로 랙 톱니 하나가 되도록 잡혀 있다', () => {
    expect(hourSnailRadius(0) - hourSnailRadius(11)).toBeCloseTo(11 * HOUR_SNAIL.dropPerStep, 12);
    expect(quarterSnailRadius(3)).toBeCloseTo(QUARTER_SNAIL.baseRadius - 3 * QUARTER_SNAIL.dropPerStep, 12);
    // 미닛 스네일은 15칸마다 기준 반지름으로 되돌아온다(로브 4개).
    for (const lobe of [0, 1, 2, 3]) {
      expect(minuteSnailRadius(lobe * 15)).toBeCloseTo(MINUTE_SNAIL.baseRadius, 12);
      expect(minuteSnailRadius(lobe * 15 + 14)).toBeCloseTo(
        MINUTE_SNAIL.baseRadius - 14 * MINUTE_SNAIL.dropPerStep, 12,
      );
    }
    expect(RACKS.hour.tooth).toBeCloseTo(HOUR_SNAIL.dropPerStep / RACKS.hour.arm, 12);
  });
});

describe('랙 스텝 수 == 타격 수', () => {
  it('12시간 × 60분 전수에서 스네일이 정한 톱니 수만큼 공이 울린다', () => {
    for (let h = 1; h <= 12; h += 1) for (let m = 0; m < 60; m += 1) {
      const read = readRepeaterSnails(evalAt(h, m));
      const strikes = strikeTimes(repeaterRun(read), null);
      const count = (gong: number): number => strikes.filter((s) => s.gong === gong).length;
      expect([count(0), count(3), count(1) - count(3)], `${h}:${m}`).toEqual([h, Math.floor(m / 15), m % 15]);
    }
  });
});

describe('랙의 낙하와 회수', () => {
  it('트리거가 훅을 열면 세 랙이 스네일까지 떨어지고, 트레인은 다 떨어진 뒤에 풀린다', () => {
    const read = repeaterReadingAt(10, 38); // 시 10 · 쿼터 2 · 분 8
    for (const section of SECTIONS) {
      for (const t of [0, REPEATER_DROP]) expect(rackSteps(section, driveAt(read, t)), section).toBeCloseTo(0, 9);
      expect(rackSteps(section, driveAt(read, REPEATER_DROP + FALL_SECONDS)), section).toBeCloseTo(read[section], 9);
    }
    expect(REPEATER_LEAD).toBeGreaterThanOrEqual(REPEATER_DROP + FALL_SECONDS);
  });

  it('드럼의 캠이 떨어뜨린 랙은 바로 뒤에 알람이 다시 불러도 튀어 오르지 않는다', () => {
    const run = { drum: drumSecondsFor(1), hour: 5, quarter: 0, minute: 0 };
    const driver = new StrikeTrainDriver();
    driver.sample(0, 0);
    driver.trigger(run, 1, 0);
    // 캠이 훅을 연 뒤, 드럼이 서기 전.
    const struck = run.drum - HOOK_OPEN.from + 0.15;
    const state = (): number => rackSteps('hour', driver.sample(struck * BARREL_RATE, SONNERIE_LEAD + struck));
    const before = state();
    expect(before).toBeGreaterThan(1);
    driver.call(5, SONNERIE_LEAD + struck);
    expect(state()).toBeCloseTo(before, 9);
  });

  it('섹션마다 k걸음 뒤에 남은 톱니가 총수 − k이고, 끝나면 모두 완전히 돌아온다', () => {
    for (const [h, m] of [[12, 59], [1, 0], [8, 32], [4, 14]] as const) {
      const read = repeaterReadingAt(h, m);
      let start = REPEATER_LEAD;
      for (const section of SECTIONS) {
        for (let k = 1; k <= read[section]; k += 1) {
          const drive = driveAt(read, start + k * STEP_SECONDS[section] + 1e-6);
          expect(rackSteps(section, drive), `${h}:${m} ${section} ${k}`).toBeCloseTo(read[section] - k, 4);
        }
        start += read[section] * STEP_SECONDS[section];
      }
      const end = driveAt(read, REPEATER_LEAD + runSeconds(repeaterRun(read)) + 1);
      for (const section of SECTIONS) expect(rackSteps(section, end)).toBeCloseTo(0, 9);
    }
  });

  it('팔레트는 톱니 하나마다 한 갈래씩 돌고, 랙은 갈래가 톱니에 닿은 구간에서만 한 톱니를 되돌아간다', () => {
    const read = repeaterReadingAt(5, 44); // 시 5 · 쿼터 2 · 분 14
    const start = REPEATER_LEAD + read.hour * STEP_SECONDS.hour + read.quarter * STEP_SECONDS.quarter + 3 * STEP_SECONDS.minute;
    let prev = read.minute - 3;
    let moving = 0;
    for (let i = 0; i <= 100; i += 1) {
      const drive = driveAt(read, start + (STEP_SECONDS.minute * i) / 100);
      graph.evaluate(wallClockDriveMs(5, 44, 0), strikeGraphState(drive));
      const v = repeater.minuteRack.rotation.z / RACKS.minute.tooth;
      expect(v).toBeLessThanOrEqual(prev + 1e-6);
      if (prev - v > 1e-6) moving += 1;
      prev = v;
      expect(repeater.minutePallet.rotation.z).toBeCloseTo((PALLET_TURN.minute * TWO_PI * (3 + i / 100)) / PALLET_ARMS.minute, 5);
    }
    expect(prev).toBeCloseTo(read.minute - 4, 4);
    expect(moving).toBeLessThan(70);
  });

  it('랙 스프링의 끝은 랙이 떨어지고 돌아오는 내내 뒤꿈치에 붙어 있다', () => {
    const read = { hour: 12, quarter: 3, minute: 14 };
    for (const section of SECTIONS) {
      const spring = repeater.rackSprings[section];
      const rack = { hour: repeater.hourRack, quarter: repeater.quarterRack, minute: repeater.minuteRack }[section];
      const { angle, length, rest } = rackSpring(RACKS[section], BLADE_WIDTH);
      // 랙에서 본 뒤꿈치의 방향. 랙이 낙하 범위의 가운데에 있을 때 스프링과 나란하다.
      rack.rotation.z = rest;
      rack.updateWorldMatrix(true, false);
      const heel = rack.localToWorld(new THREE.Vector3()).add(new THREE.Vector3(-Math.cos(angle), -Math.sin(angle), 0));
      rack.worldToLocal(heel);
      const offs = Array.from({ length: 21 }, (_, i) => {
        graph.evaluate(wallClockDriveMs(12, 59, 0), strikeGraphState(driveAt(read, REPEATER_DROP + (FALL_SECONDS * i) / 20)));
        for (const o of [spring, rack]) o.updateWorldMatrix(true, false);
        const tip = rack.worldToLocal(spring.localToWorld(new THREE.Vector3(length, 0, 0)));
        return heel.x * tip.y - heel.y * tip.x;
      });
      expect(Math.max(...offs) - Math.min(...offs), section).toBeLessThan(0.05);
    }
  });
});

describe('시 스타와 서프라이즈 피스', () => {
  const angles = (h: number, m: number, s: number): { star: number; kick: number; finger: number } => {
    const out = evalAt(h, m, s);
    return {
      star: out.get(REP_IDS.hourStar)! / (TWO_PI / 12), kick: out.get(REP_IDS.surprise)! - out.get(REP_IDS.quarterArbor)!,
      finger: out.get(REP_IDS.hourIndexFinger)!,
    };
  };

  it('정각 1분 앞부터 핑거가 스타를 이끝까지 밀고, 6초 앞에 점퍼가 나머지를 한 번에 당긴다', () => {
    const steps = [-120, -60, -30, -HOUR_JUMP_LEAD - 0.1, -HOUR_JUMP_LEAD + 0.1, 0, 60].map((s) => angles(9, 59, 60 + s).star - 9);
    expect(steps[0]).toBeCloseTo(0, 6);
    for (let i = 1; i <= 3; i += 1) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    expect(steps[3]).toBeLessThan(HOUR_JUMPER.peak + 0.01);
    for (const s of steps.slice(4)) expect(s).toBeCloseTo(1, 6);
  });

  it('핑거는 어느 순간에도 스타의 이를 파고들지 않는다', () => {
    const [index, star] = [REP_POS.hourIndex, REP_POS.hourSnail].map((v): Pt => [v.x, v.y]);
    // 이송 휠은 반 시간에 반 바퀴를 돈다. 정각에 핑거가 HOUR_FINGER_ANGLE을 보게 박혀 있다.
    evalAt(7, 30);
    const mount = HOUR_FINGER_ANGLE - repeater.hourIndexFinger.rotation.z - Math.PI;
    for (let s = -90; s <= 240; s += 0.5) {
      evalAt(7, 59, 60 + s);
      const loop = placed(hourFingerLoop(), repeater.hourIndexFinger.rotation.z + mount, index);
      // 밀거나 밀리는 동안에는 이에 닿아 있으므로 스타를 0.06°만큼 비켜 본다.
      const free = [-0.001, 0.001].some((d) => (
        clearOfTeeth(HOUR_STAR, star, direction(star, index), HOUR_JUMPER.seat + repeater.hourStar.rotation.z + d, [loop])));
      expect(free, `${s}초`).toBe(true);
    }
  });

  it('튀는 스타가 서프라이즈 피스를 앞으로 보내, 스타가 넘어간 때부터 정각까지 쿼터와 분을 0으로 덮는다', () => {
    expect(readRepeaterSnails(evalAt(9, 59, 60 - HOUR_JUMP_LEAD - 0.2))).toEqual({ hour: 9, quarter: 3, minute: 14 });
    for (let s = HOUR_JUMP_LEAD - 0.2; s >= 0; s -= 0.2) {
      expect(readRepeaterSnails(evalAt(9, 59, 60 - s)), `${s}초 앞`).toEqual({ hour: 10, quarter: 0, minute: 0 });
    }
    // 아버가 따라잡으면 홈의 뒤 끝이 다시 핀을 민다.
    expect(angles(9, 59, 60 - HOUR_JUMP_LEAD + 0.1).kick).toBeCloseTo(SURPRISE_KICK, 2);
    expect(angles(10, 1, 0).kick).toBeCloseTo(0, 9);
  });

  it('쿼터가 넘어갈 때에는 스타가 움직이지 않고 서프라이즈 피스도 나오지 않는다', () => {
    for (const m of [14, 29, 44]) for (const s of [50, 59]) {
      const { star, kick } = angles(9, m, s);
      expect(star).toBeCloseTo(9, 6);
      expect(kick).toBeCloseTo(0, 9);
    }
  });

  it('랙이 떨어져 있는 동안에는 스타가 튀지 못하고, 다 올라오면 넘어간다', () => {
    const at = (left: number): number => {
      const drive = { ...restingStrikeDrive(), fallen: { drum: 0, hour: 12, quarter: 3, minute: 14 }, gathered: { drum: 0, hour: 12, quarter: 3, minute: 14 - left } };
      return graph.evaluate(wallClockDriveMs(12, 59, 58), strikeGraphState(drive)).get(REP_IDS.hourStar)! / (TWO_PI / 12) - 12;
    };
    expect(at(3)).toBeCloseTo(hourIndexAt(1 - 2 / 3600, true).steps, 6);
    expect(at(3)).toBeLessThan(0.87);
    expect(at(0)).toBeCloseTo(1, 9);
  });
});

describe('올-오어-나씽 피스', () => {
  it('슬라이드가 임계에 못 미치면 발동을 차단한다', () => {
    expect(repeaterArmed(0)).toBe(false);
    expect(repeaterArmed(0.5)).toBe(false);
    expect(repeaterArmed(0.89)).toBe(false);
    expect(repeaterArmed(0.9)).toBe(true);
    expect(repeaterArmed(1)).toBe(true);
  });

});

describe('배치·조립', () => {
  const Z = Object.values(REP_SLICE);

  it('리피터 층은 배럴 브릿지 윗면과 캘린더 층 11.9 사이에 든다', () => {
    for (const z of Z) {
      expect(z - REP_THICKNESS / 2).toBeGreaterThan(BARREL_BRIDGE_FACE_Z);
      expect(z + REP_THICKNESS / 2).toBeLessThan(11.9);
    }
    expect(Z).toHaveLength(8);
  });

  it('축간거리가 잇수 합 × 모듈 / 2와 정확히 일치한다', () => {
    const d = (a: THREE.Vector2, b: THREE.Vector2): number => a.distanceTo(b);
    expect(d(REP_POS.drive, REP_POS.quarterArbor)).toBeCloseTo(
      ((REP_TEETH.drive + REP_TEETH.quarterArbor) * REP_DRIVE_MODULE) / 2, 12,
    );
    expect(d(REP_POS.quarterArbor, REP_POS.hourIndex)).toBeCloseTo(
      ((REP_TEETH.hourIndexPinion + REP_TEETH.hourIndexWheel) * REP_MODULE) / 2, 12,
    );
    // 이송 핑거의 끝과 스타의 이끝은 0.7mm 넘게 겹쳐 돈다.
    expect(HOUR_FINGER.reach + HOUR_STAR.tip - d(REP_POS.hourIndex, REP_POS.hourSnail)).toBeGreaterThan(0.7);
    // 쉬는 랙의 부리 끝은 짚는 방향에서 기준 계단 바로 바깥에 선다. 시 랙은 1시에도 한 톱니를 떨어져야 하므로 한 계단 더 멀다.
    for (const [rack, arm, snail, rest] of [
      [repeater.hourRack, RACKS.hour.arm, REP_POS.hourSnail, HOUR_SNAIL.baseRadius + HOUR_SNAIL.dropPerStep],
      [repeater.quarterRack, RACKS.quarter.arm, REP_POS.quarterArbor, QUARTER_SNAIL.baseRadius],
      [repeater.minuteRack, RACKS.minute.arm, REP_POS.quarterArbor, MINUTE_SNAIL.baseRadius],
    ] as const) {
      rack.rotation.z = 0;
      rack.updateWorldMatrix(true, false);
      const beak = rack.localToWorld(new THREE.Vector3(arm, 0, 0));
      expect(Math.hypot(beak.x - snail.x, beak.y - snail.y)).toBeCloseTo(rest + RACK_CLEARANCE, 9);
    }
    // 팔레트는 랙 부채꼴 바깥 1.6mm에 선다.
    expect(d(REP_POS.hourRack, REP_POS.hourPallet)).toBeCloseTo(RACKS.hour.sectorRadius + 1.6, 12);
    expect(d(REP_POS.quarterRack, REP_POS.quarterPallet)).toBeCloseTo(RACKS.quarter.sectorRadius + 1.6, 12);
    expect(d(REP_POS.minuteRack, REP_POS.minutePallet)).toBeCloseTo(RACKS.minute.sectorRadius + 1.6, 12);
  });

  const calendarDiscs: Array<[THREE.Vector2, number]> = [
    [new THREE.Vector2(0, 10), 8.5],
    [new THREE.Vector2(-15, 6), 8.2],
    [new THREE.Vector2(15, 6), 9.0],
    [new THREE.Vector2(0, 25), 8.5],
  ];

  /** 원판 부품의 외곽 샘플 점. */
  function discPoints(c: THREE.Vector2, r: number): THREE.Vector2[] {
    const out: THREE.Vector2[] = [];
    for (let i = 0; i < 72; i += 1) {
      const a = (i / 72) * Math.PI * 2;
      out.push(new THREE.Vector2(c.x + r * Math.cos(a), c.y + r * Math.sin(a)));
    }
    return out;
  }

  /** 랙 지오메트리가 쉬는 자세에서 끝까지 떨어질 때까지 쓸고 지나가는 점. */
  function rackPoints(rack: THREE.Group, travel: number): THREE.Vector2[] {
    const out: THREE.Vector2[] = [];
    const pos = (rack.children[0] as THREE.Mesh).geometry.getAttribute('position');
    for (let i = 0; i <= 8; i += 1) {
      rack.rotation.z = (travel * i) / 8;
      rack.updateWorldMatrix(true, false);
      for (let k = 0; k < pos.count; k += 1) {
        const p = rack.localToWorld(new THREE.Vector3().fromBufferAttribute(pos, k));
        out.push(new THREE.Vector2(p.x, p.y));
      }
    }
    rack.rotation.z = 0;
    return out;
  }

  it('회전 부품이 케이스 안쪽 벽 안, 캘린더 표시 디스크 밖에 있다', () => {
    // 투르비용 위도 지나지만 투르비용 브릿지 나사 머리(9.06)보다 위 층이라 평면에서 피할 필요가 없다.
    expect(REP_SLICE.s1 - REP_THICKNESS / 2).toBeGreaterThan(9.06);
    // 캘린더 디스크 밑면(10.30)보다 낮은 s1~s3는 디스크 검사에서 뺀다.
    const parts: Array<[string, THREE.Vector2[], boolean]> = [
      ['driveWheel', discPoints(REP_POS.drive, (REP_TEETH.drive * REP_DRIVE_MODULE) / 2 + 0.35), false],
      ['quarterArbor', discPoints(REP_POS.quarterArbor, MINUTE_SNAIL.baseRadius), true],
      ['hourIndex', discPoints(REP_POS.hourIndex, HOUR_FINGER.reach), false],
      ['hourSnail', discPoints(REP_POS.hourSnail, HOUR_SNAIL.baseRadius), true],
      ['hourPallet', discPoints(REP_POS.hourPallet, 1.4), true],
      ['quarterPallet', discPoints(REP_POS.quarterPallet, 1.4), true],
      ['minutePallet', discPoints(REP_POS.minutePallet, 1.4), true],
      ['hourRack', rackPoints(repeater.hourRack, RACK_TEETH.hour * RACKS.hour.tooth), true],
      ['quarterRack', rackPoints(repeater.quarterRack, RACK_TEETH.quarter * RACKS.quarter.tooth), true],
      ['minuteRack', rackPoints(repeater.minuteRack, RACK_TEETH.minute * RACKS.minute.tooth), true],
    ];
    for (const [name, points, checkDiscs] of parts) {
      for (const p of points) {
        expect(p.length(), `${name} 케이스 안쪽 벽`).toBeLessThan(CASE_DIMENSIONS.boreRadius - 1);
        if (!checkDiscs) continue;
        for (const [cc, rr] of calendarDiscs) {
          expect(p.distanceTo(cc), `${name} 캘린더 디스크`).toBeGreaterThan(rr);
        }
      }
    }
  });

  it('랙 톱니 수가 각 섹션 최대 타격 수와 같다', () => {
    expect(RACK_TEETH.hour).toBe(12);
    expect(RACK_TEETH.quarter).toBe(3);
    expect(RACK_TEETH.minute).toBe(14);
    const reads = [...Array(24 * 60).keys()].map((i) => repeaterReadingAt(Math.floor(i / 60), i % 60));
    for (const section of SECTIONS) expect(Math.max(...reads.map((r) => r[section]))).toBe(RACK_TEETH[section]);
  });

  it('신규 부품 21개가 그룹 G로 등록되고 조립에 합류한다', () => {
    expect(repeater.parts).toHaveLength(21);
    for (const p of repeater.parts) expect(p.groupId).toBe('G');
    const movement = createMovement(mats);
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);
    for (const id of ['repeaterHourSnail', 'repeaterQuarterSnail', 'repeaterMinuteSnail',
      'repeaterHourRack', 'repeaterQuarterRack', 'repeaterMinuteRack',
      'repeaterHourPallet', 'repeaterSurprisePiece', 'repeaterAllOrNothing', 'repeaterSlide']) {
      expect(ids.has(id)).toBe(true);
    }
  });
});
