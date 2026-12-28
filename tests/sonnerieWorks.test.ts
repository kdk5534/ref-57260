// 그랑/쁘띠 소네리 기구(P8 2차분)의 핀 드럼 인코딩·리프팅 레버 타이밍·랙·야간 침묵 캠·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { BLADE_WIDTH } from '../src/geometry/flatPart';
import { FRONT_PLATE_INNER_Z } from '../src/movement/modules/hardware';
import { buildMotionWorks, buildMotionWorksGraph, wallClockDriveMs } from '../src/movement/modules/motionWorks';
import {
  buildRepeater, registerRepeater, readRepeaterSnails, repeaterGraphState,
  initialRepeaterDrive, RepeaterMechanismDriver, repeaterReadingAt,
  REP_IDS, REP_POS, RACK_TOOTH, RACK_SECTOR_RADIUS, REP_SLICE,
} from '../src/movement/modules/repeater';
import {
  buildSonnerie, registerSonnerie, sonnerieGraphState, sonnerieScheduleFrom,
  initialSonnerieDrive, SonnerieMechanismDriver,
  WESTMINSTER_PINS, quarterPins, quarterOfMelody, pinDrumAngle, pinWorldAngle, nextPinFor,
  liftLeverPhase, liftLeverLift, strikeTimes,
  governorLevel, FLY_RATIO, GOVERNOR_FOLD, LIFT_TRAVEL,
  GOVERNOR_SWEEP_RADIUS,
  nightSilenceAt, readNightSilence, readSonnerieMode,
  readSharedHourRackSteps,
  SON_IDS, SON_POS, SON_SLICE, SON_Z, SON_THICKNESS, SON_TEETH, SON_MODULE, FLY_MODULE,
  SONNERIE_MODE_ANGLES, SONNERIE_MODE_CAM_ANGLES,
  DRUM_TOTAL_MS, DRUM_QUARTER_START, DRUM_GAP_MS, LIFT_CONTACT_DEG, LIFT_PIVOT, LIFT_TRACK_Z,
  LIFT_PIVOT_DISTANCE, LIFT_ARM, LIFT_SECONDS, PIN_DRUM, HOUR_PIN_RADIUS, HOUR_LIFT_ARM,
  QUARTER_TRIP_ARM, RACK_HOOK_ARM, MODE_CAM_RADIUS, MODE_LEVER_ARM,
  NIGHT_FOLLOWER, NIGHT_LEVER_WIDTH, NIGHT_MODULE, MELODY_GONGS, QUARTERS,
  type QuarterIndex, type SonnerieSchedule,
} from '../src/movement/modules/sonnerie';
import { CASE_DIMENSIONS } from '../src/geometry/caseParts';
import { StrikingEngine, westminsterQuarter, type SonnerieMode } from '../src/core/striking';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

const mats = createMaterials();
const motion = buildMotionWorks(mats);
const repeater = buildRepeater(mats);
const sonnerie = buildSonnerie(mats);
const graph = buildMotionWorksGraph(motion);
registerRepeater(graph, repeater);
registerSonnerie(graph, sonnerie, repeater);

const IDLE = {
  ...repeaterGraphState(initialRepeaterDrive()),
  ...sonnerieGraphState(initialSonnerieDrive(), 'grande' as SonnerieMode),
};

/** 벽시계 시:분에서 기구를 돌리고 출력 스냅숏을 돌려준다. */
function evalAt(hour: number, minute: number, state: Record<string, unknown> = IDLE): Map<string, number> {
  return new Map(graph.evaluate(wallClockDriveMs(hour, minute, 0), state));
}

const oracle = new StrikingEngine();

/** striking.ts가 그 쿼터 경계에 만드는 시퀀스. 소네리 타이밍의 단일 출처다. */
function oracleSequences(hour: number, minute: number, mode: SonnerieMode, nightSilence: boolean) {
  oracle.config = { mode, nightSilence };
  const at = new Date(Date.UTC(2026, 0, 1, hour, minute, 0, 0));
  return oracle.update(new Date(at.getTime() - 1000), at, 'UTC');
}

function scheduleAt(hour: number, minute: number, mode: SonnerieMode = 'grande'): SonnerieSchedule {
  const s = sonnerieScheduleFrom(oracleSequences(hour, minute, mode, false));
  if (!s) throw new Error(`시퀀스가 비었다 ${hour}:${minute}`);
  return s;
}

describe('웨스트민스터 핀 드럼 인코딩', () => {
  it('쿼터별 핀 수·순서가 westminsterQuarter 멜로디와 정확히 같다', () => {
    for (const q of QUARTERS) {
      const melody = westminsterQuarter(q);
      const pins = quarterPins(q);
      expect(pins).toHaveLength(melody.length);
      expect(pins.map((p) => p.gong)).toEqual(melody.map((e) => e.gong));
      expect(pins.map((p) => p.atMs)).toEqual(melody.map((e) => e.atMs));
    }
    expect(WESTMINSTER_PINS).toHaveLength(4 + 8 + 12 + 16);
    expect(quarterOfMelody(12)).toBe(3);
  });

  it('핀은 그 음이 울리는 순간 담당 레버의 접촉 방향에 정확히 온다', () => {
    for (const q of QUARTERS) {
      const s = scheduleAt(9, q === 4 ? 0 : q * 15);
      expect(s.quarter).toBe(q);
      const pins = quarterPins(q);
      s.melodyEvents.forEach((e, i) => {
        const world = pinWorldAngle(pins[i], pinDrumAngle(s, e.atMs / 1000));
        expect(pins[i].gong, `q${q} #${i} 공`).toBe(e.gong);
        expect(world, `q${q} #${i} 접촉각`).toBeCloseTo(LIFT_CONTACT_DEG[e.gong as 1 | 2 | 3 | 4] * DEG, 9);
      });
    }
  });

  it('드럼 각도에서 읽은 "다음 핀"이 오디오 스케줄의 다음 음과 같다', () => {
    const s = scheduleAt(11, 0); // 4쿼터 16음
    for (const gong of MELODY_GONGS) {
      const times = strikeTimes(s, gong);
      for (const at of times) {
        const next = nextPinFor(s, gong, at - 0.05);
        expect(next).not.toBeNull();
        expect(next!.atMs / 1000).toBeCloseTo(at, 9);
      }
      expect(nextPinFor(s, gong, s.melodyEndSeconds + 1)).toBeNull();
    }
  });

  it('4쿼터 구역이 드럼 한 바퀴를 정확히 나눠 쓴다', () => {
    expect(DRUM_QUARTER_START[1]).toBe(0);
    for (const q of QUARTERS) {
      const s = scheduleAt(9, q === 4 ? 0 : q * 15);
      // 멜로디가 끝나고 여백까지 지나면 다음 쿼터 구역 앞이다.
      const rest = pinDrumAngle(s, Number.POSITIVE_INFINITY);
      const nextStart = q === 4 ? TWO_PI : DRUM_QUARTER_START[(q + 1) as QuarterIndex];
      expect(rest).toBeCloseTo(nextStart, 9);
    }
    // 드럼은 멜로디 구간에서만 돌고 시각 타종 중에는 멈춰 선다.
    const s4 = scheduleAt(11, 0);
    const stopped = pinDrumAngle(s4, s4.melodyEndSeconds + DRUM_GAP_MS / 1000);
    expect(pinDrumAngle(s4, s4.durationSeconds)).toBeCloseTo(stopped, 12);
    expect(DRUM_TOTAL_MS).toBeGreaterThan(0);
  });

  it('핀 트랙은 멜로디 4음(1~4번 공)만 쓰고 최저음 공에는 핀이 없다', () => {
    expect(WESTMINSTER_PINS.every((p) => p.gong >= 1 && p.gong <= 4)).toBe(true);
  });

  it('드럼 지오메트리에 핀이 실제로 박혀 있다(본체 반지름 밖까지 뻗는다)', () => {
    const body = sonnerie.pinDrum.children[0] as THREE.Mesh;
    body.geometry.computeBoundingBox();
    const box = body.geometry.boundingBox!;
    expect(box.max.x).toBeGreaterThan(PIN_DRUM.bodyRadius + 0.2);
    // 핀 끝이 핀 원(7.0)에 온다.
    expect(Math.hypot(box.max.x, 0)).toBeLessThanOrEqual(PIN_DRUM.pinRadius + 0.02);
    // 핀은 트랙 z를 중심으로 핀 굵기만큼 부푼다. 가장 아래 트랙은 타격 트레인 중간 휠 위, 가장 위 트랙은 드럼 플라이 구동 휠 아래다.
    expect(LIFT_TRACK_Z[1] - PIN_DRUM.pinThickness).toBeGreaterThan(SON_Z.intermediate + SON_THICKNESS / 2);
    expect(box.min.z).toBeGreaterThanOrEqual(PIN_DRUM.bottomZ - 1e-6);
    expect(box.max.z).toBeLessThanOrEqual(PIN_DRUM.topZ + 1e-6);
    expect(LIFT_TRACK_Z[4] + PIN_DRUM.pinThickness).toBeLessThan(PIN_DRUM.topZ);
    expect(PIN_DRUM.topZ).toBeLessThan(SON_Z.drumFly - SON_THICKNESS / 2);
  });
});

describe('해머 리프팅 레버 타이밍', () => {
  it('k번째 타격 시각에 그 공의 레버가 릴리즈 위상이고 직전에는 들려 있다', () => {
    for (const [h, m] of [[11, 0], [9, 15], [10, 30], [3, 45]] as const) {
      const s = scheduleAt(h, m);
      const all = [...s.melodyEvents, ...s.hourEvents];
      for (const e of all) {
        const at = e.atMs / 1000;
        expect(liftLeverPhase(s, e.gong, at + 1e-4), `${h}:${m} g${e.gong}`).toBe('released');
        expect(liftLeverPhase(s, e.gong, at - 1e-4)).toBe('lifting');
        // 릴리즈 직후 레버는 거의 다 떨어져 있고, 직전에는 최대로 들려 있다.
        expect(liftLeverLift(s, e.gong, at + 1e-4)).toBeLessThan(0.1);
        expect(liftLeverLift(s, e.gong, at - 1e-4)).toBeGreaterThan(0.99);
      }
    }
  });

  it('타격이 없는 공의 레버는 그 시각에 쉬고 있다', () => {
    const s = scheduleAt(9, 15); // 1쿼터 = SET1 [1,2,3,4] 각 1회
    const first = s.melodyEvents[0];
    for (const gong of [0, 1, 2, 3, 4] as const) {
      if (gong === first.gong) continue;
      const phase = liftLeverPhase(s, gong, first.atMs / 1000 + 1e-4);
      expect(phase).not.toBe('released');
    }
  });

  it('리프트는 핀이 꼬리에 닿는 타격 LIFT_SECONDS 전부터 시작해 단조 증가한다', () => {
    // 첫 음은 트리거 순간에 떨어지므로 멜로디 안쪽의 음으로 본다.
    const s = scheduleAt(9, 15);
    const { gong, atMs } = s.melodyEvents[3];
    const at = atMs / 1000;
    expect(liftLeverLift(s, gong, at - LIFT_SECONDS - 1e-3)).toBe(0);
    let prev = -1;
    for (let i = 0; i <= 20; i += 1) {
      const t = at - LIFT_SECONDS + (LIFT_SECONDS * i) / 20 - 1e-6;
      const lift = liftLeverLift(s, gong, t);
      expect(lift).toBeGreaterThanOrEqual(prev);
      prev = lift;
    }
    expect(prev).toBeGreaterThan(0.99);
  });

  it('드럼은 다음 쿼터의 첫 핀이 레버를 든 채로 멈춰 서고, 그 레버는 트리거 순간 떨어진다', () => {
    for (const [m, next] of [[15, 2], [30, 3], [45, 4], [0, 1]] as const) {
      const s = scheduleAt(9, m);
      const first = quarterPins(next)[0].gong;
      expect(liftLeverLift(s, first, Number.POSITIVE_INFINITY), `${next}쿼터 첫 공`).toBe(1);
      const armed = scheduleAt(9, next === 4 ? 0 : next * 15);
      expect(liftLeverLift(armed, first, 1e-4)).toBeLessThan(0.1);
    }
  });

  it('구동 상태에서 레버 각도가 실제로 오르내린다', () => {
    const driver = new SonnerieMechanismDriver();
    expect(driver.trigger(oracleSequences(11, 0, 'grande', false), 100)).toBe(true);
    const s = scheduleAt(11, 0);
    // 첫 음은 t=0이라 "직전"이 시퀀스 밖이다. 네 번째 음으로 확인한다.
    const event = s.melodyEvents[3];
    const at = event.atMs / 1000;
    const angleAt = (t: number): number => {
      graph.evaluate(wallClockDriveMs(11, 0, 0), {
        ...repeaterGraphState(initialRepeaterDrive()),
        ...sonnerieGraphState(driver.sample(100 + t), 'grande'),
      });
      return sonnerie.liftLevers[event.gong - 1].rotation.z;
    };
    expect(Math.abs(angleAt(at - 1e-4))).toBeGreaterThan(Math.abs(angleAt(at + 1e-4)));
    expect(angleAt(s.durationSeconds + 1)).toBeCloseTo(0, 12);
  });
});

describe('소네리 랙과 시각 타종', () => {
  it('그랑 소네리는 12시간 × 4쿼터 전수에서 시 타격 수 == 시 스네일 값이다', () => {
    let checked = 0;
    for (let h = 0; h < 24; h += 1) {
      for (const m of [0, 15, 30, 45]) {
        const s = scheduleAt(h, m);
        const expected = h % 12 === 0 ? 12 : h % 12;
        expect(s.hourCount, `${h}:${m}`).toBe(expected);
        expect(s.rack.hourSteps).toBe(expected);
        // 같은 시각에 시 스네일이 읽는 값과 일치한다(랙은 리피터와 공유한다).
        expect(readRepeaterSnails(evalAt(h, m)).hour, `${h}:${m} 스네일`).toBe(expected);
        checked += 1;
      }
    }
    expect(checked).toBe(96);
  });

  it('쿼터 타격 수 == 웨스트민스터 멜로디 음 수다', () => {
    for (const [m, q] of [[15, 1], [30, 2], [45, 3], [0, 4]] as const) {
      const s = scheduleAt(7, m);
      expect(s.quarter).toBe(q);
      expect(s.melodyEvents.map((e) => e.gong)).toEqual(westminsterQuarter(q).map((e) => e.gong));
      expect(s.melodyEvents).toHaveLength(q * 4);
    }
  });

  it('쁘띠 소네리는 정시에만 시각 타종을 한다', () => {
    for (const m of [15, 30, 45]) {
      expect(scheduleAt(7, m, 'petite').hourCount).toBe(0);
    }
    expect(scheduleAt(7, 0, 'petite').hourCount).toBe(7);
    expect(scheduleAt(7, 0, 'petite').mode).toBe('petite');
  });

  it('공유 시 랙이 낙하 → 타격마다 한 톱니 회수 → 완전 복귀한다', () => {
    const driver = new SonnerieMechanismDriver();
    driver.trigger(oracleSequences(5, 0, 'grande', false), 0);
    const s = scheduleAt(5, 0);
    const stepsAt = (t: number): number => {
      const out = evalAt(5, 0, {
        ...repeaterGraphState(initialRepeaterDrive()),
        ...sonnerieGraphState(driver.sample(t), 'grande'),
      });
      return readSharedHourRackSteps(out);
    };
    // 멜로디가 도는 동안 랙은 5톱니를 그대로 물고 있다.
    expect(stepsAt(0.25)).toBe(5);
    expect(stepsAt(s.melodyEndSeconds)).toBe(5);
    s.hourEvents.forEach((e, k) => {
      expect(stepsAt(e.atMs / 1000 + 0.2), `k=${k}`).toBe(5 - (k + 1));
    });
    expect(stepsAt(s.durationSeconds)).toBe(0);
  });

  it('시 랙은 리피터가 작동 중이면 리피터를 따른다(공유 부품)', () => {
    const rep = new RepeaterMechanismDriver();
    const son = new SonnerieMechanismDriver();
    rep.trigger(repeaterReadingAt(12, 59), 0);
    son.trigger(oracleSequences(3, 0, 'grande', false), 0);
    const out = evalAt(12, 59, {
      ...repeaterGraphState(rep.sample(0.25)),
      ...sonnerieGraphState(son.sample(0.25), 'grande'),
    });
    // 리피터 12타(첫 타격 1개 회수 완료)가 소네리 3타보다 우선한다.
    expect(readSharedHourRackSteps(out)).toBe(11);
  });

  it('시 타격 핀은 개더링 팔레트와 동축으로 돈다(타격 1회 = 1회전)', () => {
    const driver = new SonnerieMechanismDriver();
    driver.trigger(oracleSequences(4, 0, 'grande', false), 0);
    const s = scheduleAt(4, 0);
    for (let k = 1; k <= 4; k += 1) {
      const out = evalAt(4, 0, {
        ...repeaterGraphState(initialRepeaterDrive()),
        ...sonnerieGraphState(driver.sample(s.hourEvents[k - 1].atMs / 1000 + 0.2), 'grande'),
      });
      expect(out.get(SON_IDS.hourStrikePin)).toBeCloseTo(-TWO_PI * k, 9);
      expect(out.get(REP_IDS.hourPallet)).toBeCloseTo(-TWO_PI * k, 9);
    }
  });
});

describe('원심 거버너', () => {
  it('드럼이 도는 동안에만 웨이트가 벌어진다', () => {
    const driver = new SonnerieMechanismDriver();
    driver.trigger(oracleSequences(9, 0, 'grande', false), 0);
    const s = scheduleAt(9, 0);
    expect(governorLevel(driver.sample(-1))).toBe(0);
    expect(governorLevel(driver.sample(s.melodyEndSeconds / 2))).toBeCloseTo(1, 6);
    expect(governorLevel(driver.sample(s.melodyEndSeconds + DRUM_GAP_MS / 1000 + 0.01))).toBe(0);
    expect(governorLevel(driver.sample(s.durationSeconds + 1))).toBe(0);
  });

  it('플라이 휠에 물려 드럼의 80배로 돈다', () => {
    expect(FLY_RATIO).toBeCloseTo(80, 12);
    const driver = new SonnerieMechanismDriver();
    driver.trigger(oracleSequences(9, 0, 'grande', false), 0);
    const at = (t: number): { drum: number; governor: number } => {
      const out = evalAt(9, 0, {
        ...repeaterGraphState(initialRepeaterDrive()), ...sonnerieGraphState(driver.sample(t), 'grande'),
      });
      return { drum: out.get(SON_IDS.pinDrum)!, governor: out.get(SON_IDS.governor)! };
    };
    const a = at(1);
    const b = at(5);
    expect(b.drum - a.drum).toBeCloseTo((TWO_PI * 4000) / DRUM_TOTAL_MS, 9);
    expect(Math.abs(b.governor - a.governor)).toBeCloseTo((b.drum - a.drum) * FLY_RATIO, 6);
  });

  it('웨이트 각도가 정지에서 접힘, 전속에서 벌어짐이다', () => {
    const driver = new SonnerieMechanismDriver();
    driver.trigger(oracleSequences(9, 15, 'grande', false), 0);
    const s = scheduleAt(9, 15);
    const angleAt = (t: number): number => {
      evalAt(9, 15, {
        ...repeaterGraphState(initialRepeaterDrive()),
        ...sonnerieGraphState(driver.sample(t), 'grande'),
      });
      return sonnerie.governorWeights[0].rotation.z;
    };
    expect(angleAt(-1)).toBeCloseTo(GOVERNOR_FOLD, 12);
    expect(angleAt(s.melodyEndSeconds / 2)).toBeCloseTo(0, 6);
  });
});

describe('야간 침묵 캠', () => {
  it('쿼터 경계 96곳에서 감지 레버가 striking.ts 침묵 판정과 일치한다', () => {
    for (let h = 0; h < 24; h += 1) {
      for (const m of [0, 15, 30, 45]) {
        const silentByEngine = oracleSequences(h, m, 'grande', true).length === 0;
        expect(readNightSilence(evalAt(h, m)), `${h}:${m}`).toBe(silentByEngine);
      }
    }
  });

  it('24시간 × 60분 전수에서 캠 위상이 22:00~08:00 규칙과 같다', () => {
    for (let h = 0; h < 24; h += 1) {
      for (let m = 0; m < 60; m += 1) {
        expect(readNightSilence(evalAt(h, m)), `${h}:${m}`).toBe(nightSilenceAt(h));
      }
    }
  });

  it('24시간 휠은 매시 정각에 시 스타와 함께 15°씩 넘어가고, 그 사이에는 선다', () => {
    const wheel = (minutes: number): number => evalAt(0, minutes).get(SON_IDS.nightWheel)!;
    for (let h = 0; h < 48; h += 1) {
      expect(wheel(h * 60 + 1) - wheel(h * 60 + 58), `${h}시`).toBeCloseTo(0, 12);
      expect(wheel(h * 60) - wheel((h + 1) * 60), `${h}시 → ${h + 1}시`).toBeCloseTo(Math.PI / 12, 9);
    }
  });

  it('롤러는 어느 시각에도 캠에 붙어 있고 캠을 파고들지 않는다', () => {
    const cam = sonnerie.nightCam;
    const pos = cam.geometry.getAttribute('position');
    const pivot = new THREE.Vector2(sonnerie.nightLever.position.x, sonnerie.nightLever.position.y);
    for (let i = 0; i <= 24 * 60; i += 1) {
      // 정각 직전 6초의 넘어가는 동안은 0.1초마다 본다.
      const seconds = i % 60 === 0 ? [...Array(61).keys()].map((k) => i * 60 - k * 0.1) : i % 20 === 0 ? [i * 60] : [];
      for (const s of seconds) {
        graph.evaluate(s * 1000, IDLE);
        cam.updateMatrixWorld(true);
        const a = sonnerie.nightLever.rotation.z;
        const roller = new THREE.Vector2(pivot.x + NIGHT_FOLLOWER.armLength * Math.cos(a), pivot.y + NIGHT_FOLLOWER.armLength * Math.sin(a));
        let gap = Infinity;
        const v = new THREE.Vector3();
        for (let k = 0; k < pos.count; k += 1) {
          v.fromBufferAttribute(pos, k).applyMatrix4(cam.matrixWorld);
          gap = Math.min(gap, Math.hypot(v.x - roller.x, v.y - roller.y));
        }
        expect(gap - NIGHT_FOLLOWER.rollerRadius, `${(s / 3600).toFixed(3)}시`).toBeGreaterThan(-0.01);
        expect(gap - NIGHT_FOLLOWER.rollerRadius, `${(s / 3600).toFixed(3)}시`).toBeLessThan(0.03);
        // 스프링 끝은 팔의 바깥 옆에 붙어 레버를 따라간다.
        sonnerie.nightLeverSpring.updateMatrixWorld(true);
        const tip = sonnerie.nightLeverSpring.localToWorld(new THREE.Vector3(5, 0, 0));
        const off = (tip.y - pivot.y) * Math.cos(a) - (tip.x - pivot.x) * Math.sin(a);
        expect(off - NIGHT_LEVER_WIDTH / 2 - BLADE_WIDTH * 0.3).toBeGreaterThan(0.005);
        expect(off - NIGHT_LEVER_WIDTH / 2 - BLADE_WIDTH * 0.3).toBeLessThan(0.1);
      }
    }
  });

  it('24시간 휠은 하루에 정확히 한 바퀴 돈다', () => {
    const a0 = evalAt(0, 0).get(SON_IDS.nightWheel)!;
    const a12 = evalAt(12, 0).get(SON_IDS.nightWheel)!;
    expect(a0 - a12).toBeCloseTo(Math.PI, 12);
  });
});

describe('모드 셀렉터', () => {
  it('GS/PS/침묵 3위상이 서로 다르고 되읽기가 일치한다', () => {
    const seen = new Set<number>();
    for (const mode of ['grande', 'petite', 'silence'] as const) {
      const out = evalAt(9, 0, {
        ...repeaterGraphState(initialRepeaterDrive()),
        ...sonnerieGraphState(initialSonnerieDrive(), mode),
      });
      const lever = out.get(SON_IDS.modeLever)!;
      expect(lever).toBeCloseTo(SONNERIE_MODE_ANGLES[mode], 12);
      expect(out.get(SON_IDS.modeCam)).toBeCloseTo(SONNERIE_MODE_CAM_ANGLES[mode], 12);
      expect(readSonnerieMode(out)).toBe(mode);
      seen.add(lever);
    }
    expect(seen.size).toBe(3);
  });
});

describe('배치·조립', () => {
  // Q8b: 투르비용 축이 (0,-19)에서 (0,-20)으로 옮겨졌다.
  const tourbillon = new THREE.Vector2(0, -20);
  const calendarDiscs: Array<[THREE.Vector2, number]> = [
    [new THREE.Vector2(0, 10), 8.5],
    [new THREE.Vector2(-15, 6), 8.2],
    [new THREE.Vector2(15, 6), 9.0],
    [new THREE.Vector2(0, 25), 8.5],
  ];
  /** 캘린더 디스크 아랫면. 이보다 위 슬라이스만 디스크를 피해야 한다. */
  const DISC_BOTTOM = 10.30;

  function discPoints(c: THREE.Vector2, r: number): THREE.Vector2[] {
    const out: THREE.Vector2[] = [];
    for (let i = 0; i < 72; i += 1) {
      const a = (i / 72) * TWO_PI;
      out.push(new THREE.Vector2(c.x + r * Math.cos(a), c.y + r * Math.sin(a)));
    }
    return out;
  }

  /** 피벗에서 목표 방향으로 뻗은 레버 자취(요동 ±0.3 rad 포함). */
  function leverPoints(pivot: THREE.Vector2, target: THREE.Vector2, arm: number): THREE.Vector2[] {
    const out = discPoints(pivot, 1.1);
    const base = Math.atan2(target.y - pivot.y, target.x - pivot.x);
    for (let i = -3; i <= 3; i += 1) {
      const a = base + (i * 0.3) / 3;
      for (let k = 0; k <= 8; k += 1) {
        const len = (arm * k) / 8;
        out.push(new THREE.Vector2(pivot.x + len * Math.cos(a), pivot.y + len * Math.sin(a)));
      }
    }
    return out;
  }

  const swept: Array<[string, THREE.Vector2[], number]> = [
    ['barrelWheel', discPoints(SON_POS.barrelWheel, (SON_TEETH.barrelWheel * SON_MODULE) / 2 + 0.25), SON_Z.barrel],
    ['intermediateWheel', discPoints(SON_POS.intermediate, (SON_TEETH.intermediateWheel * SON_MODULE) / 2 + 0.25), SON_Z.intermediate],
    ['pinDrum', discPoints(SON_POS.drum, PIN_DRUM.pinRadius), LIFT_TRACK_Z[1]],
    ['drumFlyWheel', discPoints(SON_POS.drum, (SON_TEETH.drumFlyWheel * FLY_MODULE) / 2 + 0.2), SON_Z.drumFly],
    ['flyWheel', discPoints(SON_POS.fly, (SON_TEETH.flyWheel * FLY_MODULE) / 2 + 0.2), SON_Z.fly],
    ['governor', discPoints(SON_POS.governor, GOVERNOR_SWEEP_RADIUS), SON_Z.governor],
    ['hourStrikePin', discPoints(SON_POS.hourPin, HOUR_PIN_RADIUS), SON_SLICE.s5],
    ['modeCam', discPoints(SON_POS.modeCam, MODE_CAM_RADIUS), SON_Z.mode],
    ['liftLever1', leverPoints(LIFT_PIVOT[1], SON_POS.drum, LIFT_ARM), LIFT_TRACK_Z[1]],
    ['liftLever2', leverPoints(LIFT_PIVOT[2], SON_POS.drum, LIFT_ARM), LIFT_TRACK_Z[2]],
    ['liftLever3', leverPoints(LIFT_PIVOT[3], SON_POS.drum, LIFT_ARM), LIFT_TRACK_Z[3]],
    ['liftLever4', leverPoints(LIFT_PIVOT[4], SON_POS.drum, LIFT_ARM), LIFT_TRACK_Z[4]],
    ['hourLiftLever', leverPoints(SON_POS.hourLift, SON_POS.hourPin, HOUR_LIFT_ARM), SON_SLICE.s5],
    ['quarterTrip', leverPoints(SON_POS.quarterTrip, REP_POS.quarterArbor, QUARTER_TRIP_ARM), SON_SLICE.s7],
    ['rackHook', leverPoints(SON_POS.rackHook, REP_POS.hourRack, RACK_HOOK_ARM), SON_SLICE.s7],
    ['modeLever', leverPoints(SON_POS.modeLever, SON_POS.modeCam, MODE_LEVER_ARM), SON_Z.mode],
  ];

  it('왼쪽 묶음은 타격 브릿지 윗면 -1.7과 다이얼 밑 사이, 시 타격 계열은 리피터 층에, 야간 캠은 그 위에 든다', () => {
    const { nightLever, nightCam, nightWheel, ...left } = SON_Z;
    expect(nightCam - nightLever).toBeGreaterThan(SON_THICKNESS);
    expect(nightLever - SON_THICKNESS / 2).toBeGreaterThan(REP_SLICE.s8 + SON_THICKNESS / 2);
    expect(nightWheel + SON_THICKNESS / 2).toBeLessThan(FRONT_PLATE_INNER_Z);
    for (const z of Object.values(left)) {
      expect(z - SON_THICKNESS / 2).toBeGreaterThan(-1.7);
      expect(z + SON_THICKNESS / 2).toBeLessThan(DISC_BOTTOM);
    }
    for (const z of Object.values(SON_SLICE)) expect(z + SON_THICKNESS / 2).toBeLessThan(11.9);
    expect(PIN_DRUM.bottomZ).toBeGreaterThan(SON_Z.intermediate + SON_THICKNESS / 2);
    expect(PIN_DRUM.topZ).toBeLessThan(SON_Z.drumFly - SON_THICKNESS / 2);
  });

  it('회전·요동 부품이 케이스 안쪽 벽 안, 투르비용·캘린더 디스크 밖에 있다', () => {
    for (const [name, points, z] of swept) {
      for (const p of points) {
        expect(p.length(), `${name} 케이스 안쪽 벽`).toBeLessThan(CASE_DIMENSIONS.boreRadius - 1);
        expect(p.distanceTo(tourbillon), `${name} 투르비용`).toBeGreaterThan(5);
        if (z < DISC_BOTTOM) continue;
        for (const [cc, rr] of calendarDiscs) {
          expect(p.distanceTo(cc), `${name} 캘린더 디스크`).toBeGreaterThan(rr);
        }
      }
    }
  });

  it('같은 슬라이스에 있는 소네리 부품끼리 겹치지 않는다(맞물림 쌍 제외)', () => {
    const discs: Array<[string, THREE.Vector2, number, number]> = [
      ['barrelWheel', SON_POS.barrelWheel, (SON_TEETH.barrelWheel * SON_MODULE) / 2 + 0.25, SON_Z.barrel],
      ['intermediatePinion', SON_POS.intermediate, (SON_TEETH.intermediatePinion * SON_MODULE) / 2 + 0.25, SON_Z.barrel],
      ['modeCam', SON_POS.modeCam, MODE_CAM_RADIUS, SON_Z.mode],
      ['intermediateWheel', SON_POS.intermediate, (SON_TEETH.intermediateWheel * SON_MODULE) / 2 + 0.25, SON_Z.intermediate],
      ['drumPinion', SON_POS.drum, (SON_TEETH.drumPinion * SON_MODULE) / 2 + 0.25, SON_Z.intermediate],
    ];
    const meshed = new Set(['barrelWheel|intermediatePinion', 'intermediateWheel|drumPinion']);
    for (let i = 0; i < discs.length; i += 1) {
      for (let j = i + 1; j < discs.length; j += 1) {
        const [na, ca, ra, za] = discs[i];
        const [nb, cb, rb, zb] = discs[j];
        if (za !== zb) continue;
        if (meshed.has(`${na}|${nb}`) || meshed.has(`${nb}|${na}`)) continue;
        expect(ca.distanceTo(cb), `${na} ↔ ${nb}`).toBeGreaterThan(ra + rb);
      }
    }
  });

  it('축간거리가 잇수 합 × 모듈 / 2와 정확히 일치한다', () => {
    const d = (a: THREE.Vector2, b: THREE.Vector2): number => a.distanceTo(b);
    expect(d(SON_POS.barrelWheel, SON_POS.intermediate)).toBeCloseTo(
      ((SON_TEETH.barrelWheel + SON_TEETH.intermediatePinion) * SON_MODULE) / 2, 12,
    );
    expect(d(SON_POS.intermediate, SON_POS.drum)).toBeCloseTo(
      ((SON_TEETH.intermediateWheel + SON_TEETH.drumPinion) * SON_MODULE) / 2, 12,
    );
    expect(d(REP_POS.hourSnail, SON_POS.night)).toBeCloseTo(((SON_TEETH.nightPinion + SON_TEETH.nightWheel) * NIGHT_MODULE) / 2, 12);
    // 6잎 피니언 두 짝은 잎 밑동이 닿지 않게 0.03 벌려 물린다.
    expect(d(SON_POS.drum, SON_POS.fly)).toBeCloseTo(
      ((SON_TEETH.drumFlyWheel + SON_TEETH.flyPinion) * FLY_MODULE) / 2 + 0.03, 12,
    );
    expect(d(SON_POS.fly, SON_POS.governor)).toBeCloseTo(
      ((SON_TEETH.flyWheel + SON_TEETH.governorPinion) * FLY_MODULE) / 2 + 0.03, 12,
    );
    // 리프팅 레버 꼬리 끝은 핀 원 안쪽 0.5mm까지 들어온다.
    for (const gong of MELODY_GONGS) {
      expect(d(LIFT_PIVOT[gong], SON_POS.drum)).toBeCloseTo(LIFT_PIVOT_DISTANCE, 12);
    }
    expect(LIFT_PIVOT_DISTANCE - LIFT_ARM).toBeCloseTo(PIN_DRUM.pinRadius - 0.5, 12);
    // 시 타격 핀·시 랙 훅은 공유 부품 기준으로 유도한다.
    expect(d(SON_POS.hourLift, SON_POS.hourPin)).toBeCloseTo(HOUR_PIN_RADIUS + 3.0, 12);
    expect(d(SON_POS.rackHook, REP_POS.hourRack)).toBeCloseTo(RACK_SECTOR_RADIUS.hour + 1.2, 12);
    expect(SON_POS.hourPin).toBe(REP_POS.hourPallet);
  });

  it('신규 부품 21개가 그룹 G로 등록되고 조립에 합류한다', () => {
    expect(sonnerie.parts).toHaveLength(21);
    for (const p of sonnerie.parts) expect(p.groupId).toBe('G');
    const movement = createMovement(mats);
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);
    for (const id of ['sonneriePinDrum', 'sonnerieGovernor', 'sonnerieLiftLever1', 'sonnerieLiftLever4',
      'sonnerieHourLiftLever', 'sonnerieModeLever', 'sonnerieModeCam', 'sonnerieNightCam',
      'sonnerieNightLever', 'sonnerieQuarterTrip', 'sonnerieRackHook']) {
      expect(ids.has(id)).toBe(true);
    }
  });

  it('발동 전에는 첫 핀이 든 레버와 시 타격 핀이 든 레버 말고는 기구 전체가 쉰다', () => {
    const out = evalAt(9, 0);
    // 드럼은 1쿼터 앞에 서 있다: 1번 공 레버는 놓이기 직전이고, 2번은 핀에 조금 들려 있다.
    expect(out.get(SON_IDS.lift1)).toBeCloseTo(-LIFT_TRAVEL, 9);
    expect(out.get(SON_IDS.hourLift)).toBeCloseTo(LIFT_TRAVEL, 9);
    for (const id of [SON_IDS.lift3, SON_IDS.lift4, SON_IDS.quarterTrip, SON_IDS.rackHook]) {
      expect(Math.abs(out.get(id)!), id).toBe(0);
    }
    expect(readSharedHourRackSteps(out)).toBe(0);
    expect(RACK_TOOTH.hour).toBeGreaterThan(0);
  });
});
