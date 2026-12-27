// 미닛 리피터 기구(P8 1차분)의 스네일 위상·랙 스텝·회수 스케줄·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { buildMotionWorks, buildMotionWorksGraph, wallClockDriveMs } from '../src/movement/modules/motionWorks';
import {
  buildRepeater, registerRepeater, readRepeaterSnails, readSurpriseStep,
  repeaterReadingAt, repeaterSchedule, repeaterStrikeEvents, repeaterGraphState,
  initialRepeaterDrive, rackRemainingSteps, gatheredSteps, repeaterArmed,
  RepeaterMechanismDriver, RACK_ARM, RACK_TOOTH, RACK_TEETH, RACK_SECTOR_RADIUS,
  HOUR_SNAIL, QUARTER_SNAIL, MINUTE_SNAIL, REP_POS, REP_SLICE, REP_THICKNESS,
  REP_TEETH, REP_MODULE, REP_DRIVE_MODULE, HOUR_INDEX_REACH, HOUR_STAR_TIP, RACK_REST_RADIUS, GATHER_SECONDS, RepeaterRackNode,
  hourSnailRadius, quarterSnailRadius, minuteSnailRadius,
  type RepeaterReading,
} from '../src/movement/modules/repeater';
import { BARREL_BRIDGE_FACE_Z } from '../src/movement/modules/hardware';
import { CASE_DIMENSIONS } from '../src/geometry/caseParts';
import { StrikingEngine, type StrikeEvent } from '../src/core/striking';

const mats = createMaterials();
const motion = buildMotionWorks(mats);
const repeater = buildRepeater(mats);
const graph = buildMotionWorksGraph(motion);
registerRepeater(graph, repeater);

const IDLE = repeaterGraphState(initialRepeaterDrive());

/** 벽시계 시:분:초에서 기구를 돌리고 출력 스냅숏을 돌려준다. */
function evalAt(hour: number, minute: number, second = 0): Map<string, number> {
  return new Map(graph.evaluate(wallClockDriveMs(hour, minute, second), IDLE));
}

const oracle = new StrikingEngine();

/** striking.ts가 그 시각에 만드는 (시 타격, 쿼터 수, 분 타격) — 기구와 대조할 오라클. */
function oracleCounts(hour: number, minute: number): RepeaterReading {
  const events: StrikeEvent[] = oracle.repeater(new Date(2000, 0, 1, hour, minute, 0, 0));
  const h = events.filter((e) => e.gong === 0).length;
  const q = events.filter((e) => e.gong === 3).length;
  const m = events.filter((e) => e.gong === 1).length - q;
  return { hour: h, quarter: q, minute: m };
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
    expect(RACK_TOOTH.hour).toBeCloseTo(HOUR_SNAIL.dropPerStep / RACK_ARM, 12);
  });
});

describe('랙 스텝 수 == 타격 수', () => {
  it('12시간 × 4쿼터 × 15분 전수에서 랙 낙하 스텝이 striking.ts 타격 수와 같다', () => {
    let checked = 0;
    for (let h = 1; h <= 12; h += 1) {
      for (let m = 0; m < 60; m += 1) {
        const read = readRepeaterSnails(evalAt(h, m));
        const s = repeaterSchedule(read);
        const o = oracleCounts(h, m);
        expect({ hour: s.hourSteps, quarter: s.quarterSteps, minute: s.minuteSteps }, `${h}:${m}`)
          .toEqual(o);
        checked += 1;
      }
    }
    expect(checked).toBe(720);
  });

  it('회수 시각 개수가 각 랙의 낙하 스텝 수와 같고 시퀀스 길이 안에 든다', () => {
    for (const [h, m] of [[1, 0], [12, 59], [7, 14], [3, 45], [10, 29]] as const) {
      const s = repeaterSchedule(repeaterReadingAt(h, m));
      expect(s.hourGathers).toHaveLength(s.hourSteps);
      expect(s.quarterGathers).toHaveLength(s.quarterSteps);
      expect(s.minuteGathers).toHaveLength(s.minuteSteps);
      const all = [...s.hourGathers, ...s.quarterGathers, ...s.minuteGathers];
      for (const t of all) expect(t).toBeLessThan(s.durationSeconds);
    }
  });

  it('회수 시각은 wiring이 재생하는 타격 시각 배열에서 그대로 잘라 온 값이다', () => {
    const read = repeaterReadingAt(11, 47);
    const s = repeaterSchedule(read);
    const events = repeaterStrikeEvents(read);
    // 시 11타 → 쿼터 3쌍(6타) → 분 2타 = 19타.
    expect(events).toHaveLength(11 + 6 + 2);
    for (let i = 0; i < 11; i += 1) expect(s.hourGathers[i]).toBeCloseTo(events[i].atMs / 1000, 12);
    for (let i = 0; i < 3; i += 1) {
      expect(s.quarterGathers[i]).toBeCloseTo(events[11 + i * 2].atMs / 1000, 12);
    }
    for (let i = 0; i < 2; i += 1) {
      expect(s.minuteGathers[i]).toBeCloseTo(events[17 + i].atMs / 1000, 12);
    }
  });
});

describe('랙 복귀 스케줄', () => {
  it('k번째 타격 직후 랙 잔여 스텝 == 총스텝 − k', () => {
    for (const [h, m] of [[12, 59], [1, 0], [8, 32], [4, 14]] as const) {
      const s = repeaterSchedule(repeaterReadingAt(h, m));
      for (const section of ['hour', 'quarter', 'minute'] as const) {
        const gathers = section === 'hour' ? s.hourGathers
          : section === 'quarter' ? s.quarterGathers : s.minuteGathers;
        const total = section === 'hour' ? s.hourSteps
          : section === 'quarter' ? s.quarterSteps : s.minuteSteps;
        expect(rackRemainingSteps(s, section, -0.001)).toBe(total);
        for (let k = 1; k <= gathers.length; k += 1) {
          const t = gathers[k - 1] + 1e-6;
          expect(rackRemainingSteps(s, section, t), `${h}:${m} ${section} k=${k}`).toBe(total - k);
        }
      }
    }
  });

  it('시퀀스 종료 시 세 랙이 모두 완전 복귀한다', () => {
    for (let h = 1; h <= 12; h += 1) {
      for (const m of [0, 14, 15, 29, 30, 44, 45, 59]) {
        const s = repeaterSchedule(repeaterReadingAt(h, m));
        for (const section of ['hour', 'quarter', 'minute'] as const) {
          expect(rackRemainingSteps(s, section, s.durationSeconds)).toBe(0);
          expect(gatheredSteps(s, section, s.durationSeconds)).toBe(
            section === 'hour' ? s.hourSteps : section === 'quarter' ? s.quarterSteps : s.minuteSteps,
          );
        }
      }
    }
  });

  it('구동 상태에서 랙 각도가 낙하 → 회수 → 0으로 이어진다', () => {
    const driver = new RepeaterMechanismDriver();
    const read = repeaterReadingAt(10, 38); // 시 10 · 쿼터 2 · 분 8
    expect(driver.trigger(read, 100)).toBe(true);

    const angleAt = (t: number): number => {
      graph.evaluate(wallClockDriveMs(10, 38, 0), repeaterGraphState(driver.sample(100 + t)));
      return repeater.hourRack.rotation.z;
    };
    const s = repeaterSchedule(read);
    expect(angleAt(0)).toBeCloseTo(0, 9);
    // 낙하 직후 첫 타격 전이라 10 톱니만큼 내려가 있다.
    const dropped = angleAt(0.2 + 1e-4) / RACK_TOOTH.hour;
    expect(dropped).toBeGreaterThan(8.9);
    expect(dropped).toBeLessThan(10.01);
    expect(angleAt(s.durationSeconds)).toBeCloseTo(0, 9);

    // 발동 전(그리고 종료 후)에는 기구가 완전히 쉰다.
    graph.evaluate(wallClockDriveMs(10, 38, 0), IDLE);
    expect(repeater.hourRack.rotation.z).toBe(0);
    expect(repeater.minutePallet.rotation.z).toBe(0);
  });

  it('개더링 팔레트는 톱니 하나마다 정확히 한 바퀴 돈다', () => {
    const driver = new RepeaterMechanismDriver();
    const read = repeaterReadingAt(3, 7); // 시 3 · 쿼터 0 · 분 7
    driver.trigger(read, 0);
    const s = repeaterSchedule(read);
    for (let k = 1; k <= 3; k += 1) {
      const t = s.hourGathers[k - 1] + 0.2;
      graph.evaluate(wallClockDriveMs(3, 7, 0), repeaterGraphState(driver.sample(t)));
      expect(repeater.hourPallet.rotation.z).toBeCloseTo(-2 * Math.PI * k, 9);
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
    const at59 = evalAt(9, 59).get('repSurprisePiece')!;
    expect(at59).toBeGreaterThan(3 * step);
    expect(at59).toBeLessThan(4 * step);
    const at00 = evalAt(10, 0).get('repSurprisePiece')!;
    expect(at00).toBeCloseTo(0, 6);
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

  it('불완전 조작이면 랙이 낙하하지 않는다', () => {
    const driver = new RepeaterMechanismDriver();
    expect(driver.trigger(repeaterReadingAt(12, 59), 0, 0.5)).toBe(false);
    graph.evaluate(wallClockDriveMs(12, 59, 0), repeaterGraphState(driver.sample(0.3)));
    expect(repeater.hourRack.rotation.z).toBe(0);
    expect(repeater.quarterRack.rotation.z).toBe(0);
    expect(repeater.minuteRack.rotation.z).toBe(0);
  });
});

describe('배치·조립', () => {
  const Z = Object.values(REP_SLICE);

  it('리피터 층은 배럴 브릿지 윗면과 날짜 링 아랫면 11.9 사이에 든다', () => {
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
    // 쉬는 랙의 부리 끝은 짚는 방향에서 기준 계단 바로 바깥(RACK_REST_RADIUS)에 선다.
    for (const [rack, snail, rest] of [
      [repeater.hourRack, REP_POS.hourSnail, RACK_REST_RADIUS.hour],
      [repeater.quarterRack, REP_POS.quarterArbor, RACK_REST_RADIUS.quarter],
      [repeater.minuteRack, REP_POS.quarterArbor, RACK_REST_RADIUS.minute],
    ] as const) {
      rack.rotation.z = 0;
      rack.updateWorldMatrix(true, false);
      const beak = rack.localToWorld(new THREE.Vector3(RACK_ARM, 0, 0));
      expect(Math.hypot(beak.x - snail.x, beak.y - snail.y)).toBeCloseTo(rest, 9);
    }
    // 팔레트는 랙 부채꼴 바깥 1.6mm에 선다.
    expect(d(REP_POS.hourRack, REP_POS.hourPallet)).toBeCloseTo(RACK_SECTOR_RADIUS.hour + 1.6, 12);
    expect(d(REP_POS.quarterRack, REP_POS.quarterPallet)).toBeCloseTo(RACK_SECTOR_RADIUS.quarter + 1.6, 12);
    expect(d(REP_POS.minuteRack, REP_POS.minutePallet)).toBeCloseTo(RACK_SECTOR_RADIUS.minute + 1.6, 12);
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
      ['hourRack', rackPoints(repeater.hourRack, RACK_TEETH.hour * RACK_TOOTH.hour), true],
      ['quarterRack', rackPoints(repeater.quarterRack, RACK_TEETH.quarter * RACK_TOOTH.quarter), true],
      ['minuteRack', rackPoints(repeater.minuteRack, RACK_TEETH.minute * RACK_TOOTH.minute), true],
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

  it('팔레트가 한 바퀴 도는 동안 랙은 핑거가 톱니에 닿은 구간에서만 한 톱니를 되돌아간다', () => {
    const reading = repeaterReadingAt(5, 44);
    const s = repeaterSchedule(reading);
    const at = s.minuteGathers[3];
    const rackAt = (t: number): number => new RepeaterRackNode({ id: 'r', section: 'minute' }).evaluate({
      epochMs: 0, out: new Map(), state: { repeater: { active: true, elapsed: t, schedule: s, slide: 1, armed: true } },
    }) / RACK_TOOTH.minute;
    expect(rackAt(at)).toBeCloseTo(reading.minute - 3, 9);
    expect(rackAt(at + GATHER_SECONDS * 0.4)).toBeCloseTo(reading.minute - 3, 9);
    expect(rackAt(at + GATHER_SECONDS * 0.6)).toBeCloseTo(reading.minute - 4, 9);
    let prev = rackAt(at);
    for (let i = 1; i <= 40; i += 1) {
      const v = rackAt(at + (GATHER_SECONDS * i) / 40);
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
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
    let maxHour = 0; let maxQ = 0; let maxM = 0;
    for (let h = 0; h < 24; h += 1) {
      for (let m = 0; m < 60; m += 1) {
        const s = repeaterSchedule(repeaterReadingAt(h, m));
        maxHour = Math.max(maxHour, s.hourSteps);
        maxQ = Math.max(maxQ, s.quarterSteps);
        maxM = Math.max(maxM, s.minuteSteps);
      }
    }
    expect([maxHour, maxQ, maxM]).toEqual([RACK_TEETH.hour, RACK_TEETH.quarter, RACK_TEETH.minute]);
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
