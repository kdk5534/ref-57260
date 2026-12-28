// 라트라팡트 크로노그래프 기구(하트캠·수평 클러치·집게·역행 랙·카운터) 검증

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { TimeEngine } from '../src/core/timeEngine';
import { Chronograph } from '../src/core/chronograph';
import {
  buildChronographWorks, buildChronographGraph, ChronoMechanismDriver, chronoGraphState,
  readChronograph, initialChronoState, phaseOf,
  heartCamProfile, heartResetDelta, heartResetAngle, wrapPi,
  chronoWheelAngle, splitWheelAngle, counterProgress, counterAngle, nearestBehind,
  elapsedToWheelAngle, rackAngle,
  CHRONO_IDS, CHRONO_POS, CHRONO_TEETH, CHRONO_MODULE, CHRONO_DRIVE_MODULE, CHRONO_SLICE, CHRONO_RADIUS,
  CLUTCH_ANGLES, BRAKE_ANGLES, CLAMP_ANGLES, ISOLATOR_ANGLES,
  CLUTCH_ENGAGED, CLUTCH_DISENGAGED, BRAKE_ON, BRAKE_OFF, CLAMP_OPEN, CLAMP_CLOSED,
  HEART_MIN_R, HEART_MAX_R, RACK_SWEEP, RESET_SECONDS, CATCH_UP_SECONDS, LEVER_SECONDS,
  COUNTER_JUMP_SECONDS, RETRO_MAIN_START_DEG, RETRO_SPLIT_START_DEG, RETRO_SPAN_DEG,
  type ChronoDriveState, type ChronoPhase,
} from '../src/movement/modules/chronograph';

const mats = createMaterials();
const TWO_PI = Math.PI * 2;
const DEG2RAD = Math.PI / 180;

function stateOf(over: Partial<ChronoDriveState>): ChronoDriveState {
  return { ...initialChronoState(), ...over };
}

/** 두 각도의 최소 차이(mod 2π). */
function angleGap(a: number, b: number): number {
  return Math.abs(wrapPi(a - b));
}

/** 실제 조립과 같은 부품으로 그래프를 세우고 상태를 넣어 출력을 읽는 헬퍼. */
function makeRig(): (s: ChronoDriveState) => ReadonlyMap<string, number> {
  const handle = buildChronographWorks(mats);
  const graph = buildChronographGraph(handle);
  return (s: ChronoDriveState) => graph.evaluate(0, chronoGraphState(s));
}

describe('하트캠 프로파일', () => {
  it('0점에서 최소, 반대편에서 최대인 나선 쌍이다', () => {
    expect(heartCamProfile(0)).toBeCloseTo(HEART_MIN_R, 12);
    expect(heartCamProfile(Math.PI)).toBeCloseTo(HEART_MAX_R, 12);
    expect(heartCamProfile(-Math.PI)).toBeCloseTo(HEART_MAX_R, 12);
    // 좌우 대칭.
    for (let i = 1; i < 40; i += 1) {
      const phi = (i / 40) * Math.PI;
      expect(heartCamProfile(phi)).toBeCloseTo(heartCamProfile(-phi), 12);
    }
  });

  it('프로파일이 연속이다 (2π 랩어라운드 포함)', () => {
    const n = 4000;
    let prev = heartCamProfile(0);
    let maxJump = 0;
    for (let i = 1; i <= n; i += 1) {
      const r = heartCamProfile((i / n) * TWO_PI);
      maxJump = Math.max(maxJump, Math.abs(r - prev));
      prev = r;
    }
    // 한 스텝의 이론 변화량은 (max-min)/(n/2) = 0.00125.
    expect(maxJump).toBeLessThan(0.002);
    expect(heartCamProfile(TWO_PI)).toBeCloseTo(heartCamProfile(0), 12);
  });

  it('임의 시작 각에서 리셋 경로가 항상 0점으로 수렴하고 180° 미만으로 돈다', () => {
    const n = 997;
    for (let i = 0; i < n; i += 1) {
      // 정확히 반 바퀴(해머 날이 노치 꼭대기에 얹히는 불안정 평형)만 피해 훑는다.
      const from = -12 * TWO_PI + (i + 0.5) * (TWO_PI * 7 / n);
      const delta = heartResetDelta(from);
      expect(Math.abs(delta)).toBeLessThan(Math.PI);
      const end = heartResetAngle(from, 1);
      expect(angleGap(end, 0)).toBeLessThan(1e-9);
      // 진행도에 대해 단조롭게 접근한다.
      let prevGap = angleGap(from, 0);
      for (let k = 1; k <= 20; k += 1) {
        const gap = angleGap(heartResetAngle(from, k / 20), 0);
        expect(gap).toBeLessThanOrEqual(prevGap + 1e-9);
        prevGap = gap;
      }
    }
  });

  it('크로노 센터 휠이 리셋 창 동안 0점으로 복귀한다', () => {
    const s = stateOf({
      phase: 'idle', elapsed: 0, resetAt: 10, resetFrom: 47.3, now: 10,
    });
    expect(angleGap(chronoWheelAngle(s), elapsedToWheelAngle(47.3))).toBeLessThan(1e-9);
    const mid = chronoWheelAngle({ ...s, now: 10 + RESET_SECONDS / 2 });
    expect(angleGap(mid, elapsedToWheelAngle(47.3))).toBeGreaterThan(0);
    // 창이 끝나면 경과초가 0이라 각도도 0이다(창 경계에서는 2π 배수 잔차가 남는다).
    expect(angleGap(chronoWheelAngle({ ...s, now: 10 + RESET_SECONDS }), 0)).toBeLessThan(1e-9);
    expect(chronoWheelAngle({ ...s, now: 10 + RESET_SECONDS + 0.01 })).toBe(-0);
  });
});

describe('스플릿 캐치업', () => {
  it('집게가 물린 동안 스플릿 휠 각도가 고정된다', () => {
    const s = stateOf({ phase: 'split', elapsed: 40, splitElapsed: 12.5, now: 20 });
    expect(splitWheelAngle(s)).toBeCloseTo(elapsedToWheelAngle(12.5), 12);
    expect(splitWheelAngle({ ...s, elapsed: 55, now: 35 })).toBeCloseTo(elapsedToWheelAngle(12.5), 12);
  });

  it('해제 애니메이션이 끝나면 스플릿 휠 위상이 크로노 휠과 일치한다', () => {
    for (const lockSeconds of [0.4, 3, 17.5, 59.5, 61, 125, 300.25]) {
      const releaseAt = 100;
      const s = stateOf({
        phase: 'running',
        elapsed: 12 + lockSeconds,
        splitElapsed: 12 + lockSeconds,
        catchUpAt: releaseAt,
        catchUpFrom: 12,
        now: releaseAt,
      });
      const end = { ...s, now: releaseAt + CATCH_UP_SECONDS * 0.999999 };
      expect(angleGap(splitWheelAngle(end), chronoWheelAngle(end))).toBeLessThan(1e-6);
      // 창이 끝나면 스플릿은 그대로 메인을 따라간다(2π 배수 차만 남는다).
      const after = { ...s, now: releaseAt + CATCH_UP_SECONDS + 0.01 };
      expect(angleGap(splitWheelAngle(after), chronoWheelAngle(after))).toBeLessThan(1e-12);
    }
  });

  it('캐치업 회전량이 한 바퀴를 넘지 않는다', () => {
    const s = stateOf({
      phase: 'running', elapsed: 400, splitElapsed: 400,
      catchUpAt: 0, catchUpFrom: 5, now: 0,
    });
    const from = splitWheelAngle(s);
    const to = splitWheelAngle({ ...s, now: CATCH_UP_SECONDS * 0.999999 });
    expect(Math.abs(to - from)).toBeLessThanOrEqual(TWO_PI + 1e-9);
    // 진행 방향(시계, 음의 각도)으로만 움직인다.
    expect(to).toBeLessThanOrEqual(from + 1e-9);
  });

  it('nearestBehind는 뒤쪽으로 가장 가까운 같은 위상을 고른다', () => {
    expect(nearestBehind(-1, 0)).toBeCloseTo(-1, 12);
    expect(nearestBehind(-1 - TWO_PI * 3, 0)).toBeCloseTo(-1, 12);
    // 이미 같은 위상이면 한 바퀴를 더 돌지 않는다.
    expect(nearestBehind(-TWO_PI * 2, 0)).toBeCloseTo(0, 12);
  });
});

describe('역행 랙', () => {
  it('0~59.999초 단조 증가하고 부채꼴 범위를 지킨다', () => {
    let prev = -1;
    for (let i = 0; i <= 60000; i += 1) {
      const sec = (i / 60000) * 59.999;
      const a = rackAngle(elapsedToWheelAngle(sec));
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(RACK_SWEEP);
      expect(a).toBeGreaterThan(prev);
      prev = a;
    }
  });

  it('60초 경계에서 0으로 플라이백한다', () => {
    const before = rackAngle(elapsedToWheelAngle(59.9999));
    const at = rackAngle(elapsedToWheelAngle(60));
    const after = rackAngle(elapsedToWheelAngle(60.0001));
    expect(before).toBeGreaterThan(RACK_SWEEP * 0.999);
    expect(at).toBeLessThan(1e-9);
    expect(after).toBeLessThan(RACK_SWEEP * 0.001);
    // 다음 분에서도 같은 곡선이 반복된다.
    expect(rackAngle(elapsedToWheelAngle(123.4))).toBeCloseTo(rackAngle(elapsedToWheelAngle(3.4)), 9);
  });

  it('부채꼴 폭이 다이얼 스케일(90°)과 같다', () => {
    expect(RACK_SWEEP).toBeCloseTo(RETRO_SPAN_DEG * DEG2RAD, 12);
    expect(CHRONO_TEETH.rackSector / CHRONO_TEETH.rackPinion).toBe(4);
  });

  it('바늘 각도가 기존 다이얼 수식과 같다', () => {
    const rig = makeRig();
    for (const sec of [0, 7.25, 21, 44.9, 59.5]) {
      const s = stateOf({ phase: 'running', elapsed: sec, splitElapsed: sec, now: 500 });
      const r = readChronograph(rig(s));
      const oldMain = -(RETRO_MAIN_START_DEG + (sec / 60) * RETRO_SPAN_DEG) * DEG2RAD;
      const oldSplit = -(RETRO_SPLIT_START_DEG + (sec / 60) * RETRO_SPAN_DEG) * DEG2RAD;
      expect(r.secondRad).toBeCloseTo(oldMain, 9);
      expect(r.splitRad).toBeCloseTo(oldSplit, 9);
    }
  });
});

describe('분·시 카운터', () => {
  it('분 카운터는 60초에 한 칸, 시 카운터는 3600초에 한 칸이다', () => {
    for (const sec of [0, 30, 59, 61, 599, 3599, 3601, 7250]) {
      expect(Math.floor(counterProgress(sec, 60))).toBe(Math.floor(sec / 60));
      expect(Math.floor(counterProgress(sec, 3600))).toBe(Math.floor(sec / 3600));
    }
  });

  it('이송 창 밖에서는 정확히 정수 칸에 서 있다', () => {
    for (const sec of [0, 12, 59.5, 120.4]) {
      expect(counterProgress(sec, 60) % 1).toBe(0);
    }
    // 창 안에서는 다음 칸으로 부드럽게 넘어간다.
    const mid = counterProgress(60 - COUNTER_JUMP_SECONDS / 2, 60);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(counterProgress(60 - 1e-9, 60)).toBeCloseTo(1, 6);
  });

  it('시 카운터 감속비가 분 카운터 60칸 = 1칸이다', () => {
    // 분 카운터가 한 바퀴(60칸) 돌 때 이송 핑거가 시 카운터를 한 칸 민다.
    expect(CHRONO_TEETH.minuteStar).toBe(60);
    expect(CHRONO_TEETH.hourStar).toBe(12);
    for (let h = 0; h < 12; h += 1) {
      const sec = h * 3600 + 1800;
      expect(Math.floor(counterProgress(sec, 3600))).toBe(h);
      expect(Math.floor(counterProgress(sec, 60))).toBe(h * 60 + 30);
    }
  });

  it('카운터 바늘 각도가 기존 다이얼 수식과 같다', () => {
    const rig = makeRig();
    const chrono = new Chronograph();
    chrono.start();
    for (const sec of [45, 90, 605, 3725, 7300]) {
      chrono.reset();
      chrono.start();
      chrono.tick(sec);
      const s = stateOf({ phase: 'running', elapsed: sec, splitElapsed: sec, now: 900 });
      const r = readChronograph(rig(s));
      // 스타는 누적 회전이라 표시 위상(mod 2π)으로 비교한다.
      expect(angleGap(r.minuteRad, -(chrono.minuteCounter / 60) * TWO_PI)).toBeLessThan(1e-9);
      expect(angleGap(r.hourRad, -(chrono.hourCounter / 12) * TWO_PI)).toBeLessThan(1e-9);
    }
  });

  it('리셋 창 동안 카운터도 하트캠 최단 경로로 0에 수렴한다', () => {
    const s = stateOf({ phase: 'idle', elapsed: 0, resetAt: 5, resetFrom: 2400, now: 5 });
    const start = counterAngle(s, 60, 60);
    expect(angleGap(start, -(40 / 60) * TWO_PI)).toBeLessThan(1e-9);
    const end = counterAngle({ ...s, now: 5 + RESET_SECONDS * 0.999999 }, 60, 60);
    expect(angleGap(end, 0)).toBeLessThan(1e-6);
    expect(counterAngle({ ...s, now: 5 + RESET_SECONDS + 0.01 }, 60, 60)).toBe(-0);
  });
});

describe('컬럼 휠 상태 → 레버 매핑', () => {
  const rig = makeRig();
  const leverAt = (phase: ChronoPhase): { clutch: number; brake: number; clampL: number; clampR: number; iso: number } => {
    const out = rig(stateOf({ phase, prevPhase: phase, phaseSince: 0, now: 10 }));
    return {
      clutch: out.get(CHRONO_IDS.clutchCarrier) as number,
      brake: out.get(CHRONO_IDS.brake) as number,
      clampL: out.get(CHRONO_IDS.clampLeft) as number,
      clampR: out.get(CHRONO_IDS.clampRight) as number,
      iso: out.get(CHRONO_IDS.isolator) as number,
    };
  };

  it('running은 클러치 물림 + 브레이크 해제 + 집게 벌림이다', () => {
    const l = leverAt('running');
    expect(l.clutch).toBe(CLUTCH_ENGAGED);
    expect(l.brake).toBe(BRAKE_OFF);
    expect(l.clampL).toBe(CLAMP_OPEN);
    expect(l.iso).toBe(ISOLATOR_ANGLES.running);
  });

  it('stopped/idle은 클러치 이탈 + 브레이크 물림이다', () => {
    for (const phase of ['stopped', 'idle'] as ChronoPhase[]) {
      const l = leverAt(phase);
      expect(l.clutch).toBe(CLUTCH_DISENGAGED);
      expect(l.brake).toBe(BRAKE_ON);
      expect(l.clampL).toBe(CLAMP_OPEN);
    }
  });

  it('split은 running의 클러치·브레이크를 유지한 채 집게만 문다', () => {
    const l = leverAt('split');
    expect(l.clutch).toBe(CLUTCH_ENGAGED);
    expect(l.brake).toBe(BRAKE_OFF);
    expect(l.clampL).toBe(CLAMP_CLOSED);
    // 집게 한 쌍은 서로 반대 방향으로 오므린다.
    expect(l.clampR).toBeCloseTo(-CLAMP_CLOSED, 12);
    expect(l.iso).toBe(ISOLATOR_ANGLES.split);
  });

  it('클러치와 브레이크는 어떤 상태에서도 동시에 물리지 않는다', () => {
    for (const phase of ['idle', 'running', 'split', 'stopped'] as ChronoPhase[]) {
      const engaged = CLUTCH_ANGLES[phase] === CLUTCH_ENGAGED;
      const braked = BRAKE_ANGLES[phase] === BRAKE_ON;
      expect(engaged && braked).toBe(false);
      expect(engaged || braked).toBe(true);
      // 집게는 split에서만 물린다.
      expect(CLAMP_ANGLES[phase] === CLAMP_CLOSED).toBe(phase === 'split');
    }
  });

  it('상태 전환은 0.1초 이징으로 이어진다', () => {
    const s = stateOf({ phase: 'running', prevPhase: 'stopped', phaseSince: 4, now: 4 });
    const at = (now: number): number => rig({ ...s, now }).get(CHRONO_IDS.clutchCarrier) as number;
    expect(at(4)).toBeCloseTo(CLUTCH_DISENGAGED, 12);
    const mid = at(4 + LEVER_SECONDS / 2);
    expect(mid).toBeGreaterThan(CLUTCH_DISENGAGED);
    expect(mid).toBeLessThan(CLUTCH_ENGAGED);
    expect(at(4 + LEVER_SECONDS)).toBeCloseTo(CLUTCH_ENGAGED, 12);
    expect(at(9)).toBeCloseTo(CLUTCH_ENGAGED, 12);
  });

  it('리셋 해머는 귀령 창 동안만 하트캠을 누른다', () => {
    const s = stateOf({ phase: 'idle', resetAt: 3, resetFrom: 20, now: 2.9 });
    const at = (now: number): number => rig({ ...s, now }).get(CHRONO_IDS.resetHammer) as number;
    expect(at(2.9)).toBe(0);
    expect(at(3 + RESET_SECONDS / 2)).toBeGreaterThan(0);
    expect(at(3 + RESET_SECONDS)).toBe(0);
  });
});

describe('상태 관찰 드라이버', () => {
  it('start/split/해제/정지/귀령 전환을 컬럼 휠 각도로 잡아낸다', () => {
    const chrono = new Chronograph();
    const driver = new ChronoMechanismDriver();
    let t = 0;
    const step = (seconds: number): ChronoDriveState => {
      chrono.tick(seconds);
      t += seconds;
      return driver.sample(chrono, t);
    };

    expect(step(0).phase).toBe('idle');
    chrono.start();
    expect(step(0.1).phase).toBe('running');
    expect(step(10).elapsed).toBeCloseTo(10.1, 9);

    chrono.split();
    const locked = step(0.1);
    expect(locked.phase).toBe('split');
    expect(locked.splitElapsed).toBeCloseTo(10.1, 9);
    // 집게가 물린 동안 스플릿 값이 고정된다.
    expect(step(5).splitElapsed).toBeCloseTo(10.1, 9);

    chrono.split();
    const released = step(0.1);
    expect(released.phase).toBe('running');
    expect(released.catchUpFrom).toBeCloseTo(10.1, 9);
    expect(released.catchUpAt).toBeCloseTo(t, 9);

    chrono.stop();
    expect(step(0.1).phase).toBe('stopped');

    const before = chrono.elapsedSeconds;
    chrono.reset();
    const reset = step(0.05);
    expect(reset.phase).toBe('idle');
    expect(reset.resetFrom).toBeCloseTo(before, 9);
    expect(Number.isFinite(reset.catchUpAt)).toBe(false);
  });

  it('phaseOf가 core 상태를 네 가지로 나눈다', () => {
    const c = new Chronograph();
    expect(phaseOf(c)).toBe('idle');
    c.start();
    expect(phaseOf(c)).toBe('running');
    c.tick(5);
    c.split();
    expect(phaseOf(c)).toBe('split');
    c.split();
    c.stop();
    expect(phaseOf(c)).toBe('stopped');
    c.reset();
    expect(phaseOf(c)).toBe('idle');
  });
});

describe('기구 배치·물림', () => {
  const P = CHRONO_POS;
  const T = CHRONO_TEETH;
  const pitch = (teeth: number): number => (teeth * CHRONO_MODULE) / 2;
  const meshDistance = (a: THREE.Vector2, b: THREE.Vector2, z1: number, z2: number): void => {
    expect(a.distanceTo(b)).toBeCloseTo(pitch(z1) + pitch(z2), 9);
  };

  it('전달 트레인 축간거리가 피치 반지름 합과 일치한다', () => {
    // Q8b: 4번 축을 옮기며 첫 마디(구동 휠 ↔ 전달 휠 1 피니언)만 모듈을 0.5 → 0.25로 줄였다(축간거리 10 → 5, 잇수는 그대로).
    expect(P.fourthArbor.distanceTo(P.transmissionA))
      .toBeCloseTo(((T.driveWheel + T.transmissionPinion) * CHRONO_DRIVE_MODULE) / 2, 9);
    meshDistance(P.transmissionA, P.transmissionC, T.transmission, T.transmission);
    meshDistance(P.transmissionC, P.transmissionD, T.transmission, T.transmission);
    meshDistance(P.transmissionD, P.drivingArbor, T.transmission, T.drivingWheel);
  });

  it('클러치 휠이 구동 휠과 크로노 센터 휠에 동시에 물린다', () => {
    meshDistance(P.drivingArbor, P.clutchWheel, T.drivingWheel, T.clutch);
    meshDistance(P.clutchWheel, P.chronoCenter, T.clutch, T.chronoCenter);
  });

  it('전달 트레인 잇수비가 크로노 센터 휠 1분/회전을 만든다', () => {
    // 4번 휠 아버는 시간당 20회전이다(무브먼트 기어 트레인).
    const fourthTurnsPerHour = 20;
    const chain: Array<[number, number]> = [
      [T.driveWheel, T.transmissionPinion],
      [T.transmission, T.transmission],
      [T.transmission, T.transmission],
      [T.transmission, T.drivingWheel],
      [T.drivingWheel, T.clutch],
      [T.clutch, T.chronoCenter],
    ];
    const turns = chain.reduce((acc, [z1, z2]) => (acc * z1) / z2, fourthTurnsPerHour);
    expect(turns).toBeCloseTo(60, 12);
  });

  it('역행 랙·카운터 축간거리가 설계값과 맞는다', () => {
    expect(P.chronoCenter.distanceTo(P.mainRack))
      .toBeCloseTo(pitch(T.rackSector) + pitch(T.rackPinion), 9);
    expect(P.chronoCenter.distanceTo(P.splitRack))
      .toBeCloseTo(pitch(T.rackSector) + pitch(T.rackPinion), 9);
    expect(P.chronoCenter.distanceTo(P.minuteCounter))
      .toBeCloseTo(CHRONO_RADIUS.minuteDrivePin + CHRONO_RADIUS.minuteStarTip, 9);
    expect(P.minuteCounter.distanceTo(P.hourCounter))
      .toBeCloseTo(CHRONO_RADIUS.hourFinger + CHRONO_RADIUS.hourStarTip, 9);
  });

  it('z 슬라이스가 트레인 브릿지와 뒤 플레이트 사이 빈 띠에 들어간다', () => {
    const zs = Object.values(CHRONO_SLICE);
    expect(new Set(zs).size).toBe(zs.length);
    for (const z of zs) {
      // 트레인 브릿지 고정 나사 밑면 -11.5보다 아래, 뒤 플레이트 윗면 -13.2보다 위.
      expect(z).toBeLessThan(-11.5);
      expect(z).toBeGreaterThan(-13.2 + 0.11);
    }
  });

  it('부품 중심과 레버 발이 무브먼트 가장자리 안쪽에 있다', () => {
    for (const [name, p] of Object.entries(CHRONO_POS)) {
      expect(Math.hypot(p.x, p.y), name).toBeLessThan(28);
    }
    // 레버 발 기둥은 z -12 ~ -7을 세로로 지나므로 가장 안쪽 차임 공(반지름 28.4)을 피해야 한다.
    for (const name of ['clutchFoot', 'brakeFoot', 'clampLeftFoot', 'clampRightFoot',
      'isolatorFoot', 'hammerFoot'] as const) {
      const p = CHRONO_POS[name];
      expect(Math.hypot(p.x, p.y) + 0.4, name).toBeLessThan(28.0);
    }
  });

  it('해머 z 구역과 겹치는 얕은 슬라이스에는 해머 부채꼴에 닿는 부품이 없다', () => {
    // 차임 해머 5개는 반지름 20.2~31, 각도 18~54° 구역을 z -11.9 ~ -10.1에서 쓴다.
    // s1·s2만 그 z 띠에 걸치므로 여기 놓인 부품의 외곽만 확인하면 된다.
    expect(CHRONO_SLICE.s1).toBeGreaterThan(-11.9);
    expect(CHRONO_SLICE.s2 - 0.11).toBeLessThan(-11.9);
    for (const z of [CHRONO_SLICE.s3, CHRONO_SLICE.s4, CHRONO_SLICE.s5, CHRONO_SLICE.s6]) {
      expect(z).toBeLessThan(-11.9);
    }
    const hitsHammerZone = (c: THREE.Vector2, radius: number): boolean => {
      for (let i = 0; i <= 180; i += 1) {
        const deg = (18 + (i / 180) * 36) * DEG2RAD;
        for (let k = 0; k <= 60; k += 1) {
          const rr = 20.2 + (k / 60) * 10.8;
          if (c.distanceTo(new THREE.Vector2(rr * Math.cos(deg), rr * Math.sin(deg))) < radius) return true;
        }
      }
      return false;
    };
    const shallow: Array<[string, THREE.Vector2, number]> = [
      ['splitRackPinion', CHRONO_POS.chronoCenter, CHRONO_RADIUS.rackPinion + 0.25],
      ['splitRack', CHRONO_POS.splitRack, CHRONO_RADIUS.rackSector + 0.25],
      ['splitHeartCam', CHRONO_POS.chronoCenter, HEART_MAX_R],
      ['splitRoller', CHRONO_POS.rollerPivot, 6.2],
      ['isolator', CHRONO_POS.isolatorPivot, 3.4],
    ];
    for (const [name, c, r] of shallow) {
      expect(hitsHammerZone(c, r), name).toBe(false);
    }
  });
});

describe('조립·그래프 통합', () => {
  const movement = createMovement(mats);

  it('신규 크로노 부품 28개가 그룹 F로 등록된다', () => {
    expect(movement.chronoWorks.parts).toHaveLength(28);
    for (const p of movement.chronoWorks.parts) expect(p.groupId).toBe('F');
    // 총합: P4까지 88 + P5 크로노그래프 28 + P6 천문 25 + 이퀘이션 3 + P7 히브리력 23
    // + P8 리피터/소네리 42 + P9 알람/파워리저브 19 = 228. Q4a에서 나사·보석 세트 항목 2개가
    // 인스턴스 하드웨어 레지스트리로 옮겨 가 226이 됐다. Q5에서 투르비용 부품 7개(고정 크라운 휠, 중간·안쪽 케이지,
    // 밸런스 휠, 헤어스프링, 이스케이프 휠, 팔레트 포크)가 더해져 233이다. Q6에서 케이스 외장 부품 9개(크라운 튜브, 모노푸셔, 크라운 위치 창 지시판, 라트라팡트 푸셔, 리피터 밴드 슬라이드, 셀렉터 3개, 알람 크라운)가 더해져 242다.
    // Q7에서 다이얼 부품 37개(앞·뒤 다이얼 판, 챕터 링, 어플라이드 로마 숫자, 세계시 디스크, 별자리 디스크, 바늘 31개)가 더해져 279다.
    // Q8b에서 브릿지 3개(센터 휠 브릿지, 알람 브릿지, 투르비용 뒤 코크)가 더해져 282다.
    // Q8c에서 천문 축의 뒤 다이얼 쪽 보석을 받는 천문 브릿지 1개가 더해져 283이다.
    // Q8e에서 클러치와 세팅 휠 1 사이에 세팅 중간 휠 1개가 더해져 284다.
    // Q8h에서 받침이 없던 축을 잡는 브릿지 7개가 더해져 295다.
    // Q9b에서 세 배럴을 감는 전환 요크·피니언·휠 10개가 더해져 305다.
    // Q9d에서 바늘·디스크를 돌리는 기어 열 26개와 분침 축, 핸드 코크가 더해지고 문 아이들러 3개·문 링이 빠져 329다.
    // Q9d②에서 캠 팔로워 바늘 셋·역행 날짜·제2시간대의 기어 열 6개와 날짜 스네일·레버·스프링이 더해지고 날짜 링이 빠져 337이다.
    // 이어서 파워리저브 셋·소네리 모드·알람 S/R·12/13개월 바늘의 기어 열 6개, 차동의 피니언과 이륜 7개, 윤년 캠·레버·스프링이 더해져 353이다.
    // 야간 캠을 시 스네일 축에서 모는 피니언과 레버 스프링이 더해져 355다.
    expect(movement.parts).toHaveLength(355);
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);
    for (const id of ['chronoCenterWheel', 'chronoSecondsHeartCam', 'chronoClutchWheel',
      'chronoClutchCarrier', 'chronoBrake', 'chronoResetHammer', 'chronoSplitWheel',
      'chronoClampLeft', 'chronoClampRight', 'chronoIsolator', 'chronoSplitRoller',
      'chronoMainRack', 'chronoSplitRack', 'chronoMinuteStar', 'chronoHourStar']) {
      expect(ids.has(id)).toBe(true);
    }
  });

  it('키네마틱스 update가 크로노 바늘 각도와 기구 회전을 채운다', () => {
    const engine = new TimeEngine(new Date(Date.UTC(2026, 6, 28, 5, 17, 42, 500)));
    const kinematics = new MovementKinematics(movement);
    const chrono = new Chronograph();
    chrono.start();
    chrono.tick(95.5);
    const run = (elapsedSeconds: number): void => {
      kinematics.update({
        trainMs: engine.trainMs,
        setMs: engine.setMs,
        running: true,
        movementWind: 0.8,
        strikingWind: 0.6,
        alarmWind: 0.5,
        wound: { movement: 0, striking: 0, alarm: 0 },
        chronograph: chrono,
        elapsedSeconds,
        dtSeconds: 0.016,
        displayTimeZone: 'Asia/Seoul', secondTimeZone: 'America/New_York',
        crownPosition: 'winding', sonnerieMode: 'grande',
        alarmHour: 7, alarmMinute: 0, alarmEnabled: false,
      });
    };
    run(30);
    const r = kinematics.chronoReadout;
    expect(r.secondRad).toBeCloseTo(-(RETRO_MAIN_START_DEG + (35.5 / 60) * RETRO_SPAN_DEG) * DEG2RAD, 9);
    expect(r.minuteRad).toBeCloseTo(-(1 / 60) * TWO_PI, 9);
    expect(r.hourRad).toBe(-0);
    expect(movement.chronoWorks.chronoCenter.rotation.z).not.toBe(0);
    expect(movement.chronoWorks.driveWheel.rotation.z).not.toBe(0);
    // 컬럼 휠 회전(기존 경로)도 그대로 남아 있다.
    expect(movement.columnWheels[0].rotation.z).toBeCloseTo(30 * DEG2RAD, 9);

    // 정지하면 브레이크가 물리고 클러치가 빠진다(레버 전환 0.1초 뒤).
    chrono.stop();
    run(31);
    run(31 + LEVER_SECONDS);
    expect(movement.chronoWorks.brake.rotation.z).toBeCloseTo(BRAKE_ON, 6);
    expect(movement.chronoWorks.clutchCarrier.rotation.z).toBeCloseTo(CLUTCH_DISENGAGED, 6);
  });
});
