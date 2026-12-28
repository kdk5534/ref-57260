// 미닛 리피터 기구의 스네일 위상·랙 스텝·회수·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { buildMotionWorks, buildMotionWorksGraph, wallClockDriveMs } from '../src/movement/modules/motionWorks';
import {
  buildRepeater, registerRepeater, readRepeaterSnails, readSurpriseStep,
  repeaterReadingAt, repeaterRun, repeaterArmed, RackNode, FALL_SECONDS, RACKS,
  REP_POS, REP_SLICE, REP_THICKNESS, REP_TEETH, REP_MODULE, REP_DRIVE_MODULE, HOUR_INDEX_REACH, HOUR_STAR_TIP,
  hourSnailRadius, quarterSnailRadius, minuteSnailRadius,
  type RepeaterReading,
} from '../src/movement/modules/repeater';
import {
  HOUR_SNAIL, QUARTER_SNAIL, MINUTE_SNAIL, palletAngle, PALLET_TURN, rackSpring, RACK_CLEARANCE, RACK_TEETH,
} from '../src/movement/modules/strikeRacks';
import {
  BARREL_RATE, PALLET_ARMS, REPEATER_LEAD, restingStrikeDrive, runSeconds, SECTIONS, STEP_SECONDS, STRIKE_IDS, strikeTimes, StrikeTrainDriver,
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

const IDLE = strikeGraphState(restingStrikeDrive(), 'grande');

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

  it('정각 직전·직후에도 시 스네일이 흔들리지 않는다(스타 점프 창 6초)', () => {
    // 5:59:00 → 아직 5시, 6:00:00 → 6시.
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
  it('발동하면 세 랙이 스네일까지 떨어지고, 트레인은 다 떨어진 뒤에 풀린다', () => {
    const read = repeaterReadingAt(10, 38); // 시 10 · 쿼터 2 · 분 8
    for (const section of SECTIONS) {
      expect(rackSteps(section, driveAt(read, 0)), section).toBe(0);
      expect(rackSteps(section, driveAt(read, FALL_SECONDS)), section).toBeCloseTo(read[section], 9);
    }
    expect(REPEATER_LEAD).toBeGreaterThanOrEqual(FALL_SECONDS);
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
      graph.evaluate(wallClockDriveMs(5, 44, 0), strikeGraphState(drive, 'grande'));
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
        graph.evaluate(wallClockDriveMs(12, 59, 0), strikeGraphState(driveAt(read, (FALL_SECONDS * i) / 20), 'grande'));
        for (const o of [spring, rack]) o.updateWorldMatrix(true, false);
        const tip = rack.worldToLocal(spring.localToWorld(new THREE.Vector3(length, 0, 0)));
        return heel.x * tip.y - heel.y * tip.x;
      });
      expect(Math.max(...offs) - Math.min(...offs), section).toBeLessThan(0.05);
    }
  });
});

describe('서프라이즈 피스', () => {
  it('쿼터 경계에서 다음 칸으로 넘어간다(59분 → 0분)', () => {
    expect(readSurpriseStep(evalAt(9, 58))).toBe(3);
    expect(readSurpriseStep(evalAt(9, 0))).toBe(0);
    expect(readSurpriseStep(evalAt(9, 20))).toBe(1);
    expect(readSurpriseStep(evalAt(9, 40))).toBe(2);
  });

  it('59분에는 이미 다음 칸으로 튀는 중이고 정각에 새 자리에 안착한다', () => {
    const step = Math.PI / 2;
    const at00 = evalAt(10, 0).get('repSurprisePiece')!;
    expect(Math.cos(at00)).toBeCloseTo(1, 9);
    const at59 = evalAt(9, 59).get('repSurprisePiece')!;
    expect(at59).toBeGreaterThan(at00 - step);
    expect(at59).toBeLessThan(at00);
    // 같은 순간 분 스네일도 14 → 0으로 넘어가므로 랙이 옛 값을 읽지 않는다.
    expect(readRepeaterSnails(evalAt(9, 59)).minute).toBe(14);
    expect(readRepeaterSnails(evalAt(10, 0)).minute).toBe(0);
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
    // 이송 핑거 도달 + 스타 이끝 = 축간거리.
    expect(d(REP_POS.hourIndex, REP_POS.hourSnail)).toBeCloseTo(HOUR_INDEX_REACH + HOUR_STAR_TIP, 12);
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

  // Q8b: 투르비용 축이 (0,-19)에서 (0,-20)으로 옮겨졌다.
  const tourbillon = new THREE.Vector2(0, -20);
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
      ['hourIndex', discPoints(REP_POS.hourIndex, HOUR_INDEX_REACH), false],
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

  it('슬라이드·트리거·올-오어-나씽 피벗도 무브먼트 안에 있다', () => {
    for (const p of [REP_POS.slide, REP_POS.allOrNothing, REP_POS.trigger]) {
      expect(p.length()).toBeLessThan(34);
      expect(p.distanceTo(tourbillon)).toBeGreaterThan(5);
    }
  });

  it('랙 톱니 수가 각 섹션 최대 타격 수와 같다', () => {
    expect(RACK_TEETH.hour).toBe(12);
    expect(RACK_TEETH.quarter).toBe(3);
    expect(RACK_TEETH.minute).toBe(14);
    const reads = [...Array(24 * 60).keys()].map((i) => repeaterReadingAt(Math.floor(i / 60), i % 60));
    for (const section of SECTIONS) expect(Math.max(...reads.map((r) => r[section]))).toBe(RACK_TEETH[section]);
  });

  it('신규 부품 23개가 그룹 G로 등록되고 조립에 합류한다', () => {
    expect(repeater.parts).toHaveLength(23);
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
