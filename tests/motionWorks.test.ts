// 모션 웍스 12:1 정확성·바늘 각도 관계와 키리스 웍스의 크라운 세 자리 매핑 검증

import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { TimeEngine } from '../src/core/timeEngine';
import { Chronograph } from '../src/core/chronograph';
import { GearNode } from '../src/movement/graph';
import {
  buildMotionWorks, buildMotionWorksGraph, handAnglesFrom, motionWorksRatio,
  wallClockDriveMs, MOTION_WORKS_IDS, MOTION_WORKS_TEETH, MOTION_WORKS_MODULE,
  MOTION_WORKS_CENTER, MOTION_WORKS_MINUTE_ARBOR,
} from '../src/movement/modules/motionWorks';
import {
  buildKeylessWorks, crownPull, clickAngle, CLUTCH_SLIDE_SECONDS, CLICK_LIFT,
  KEYLESS_POS, KEYLESS_TEETH, KEYLESS_MODULE, MINUTES_PER_CROWN_TURN, ROCKER_SWING, ROCKER_SWING_SECONDS, STEM_X, type ClickSpec,
} from '../src/movement/modules/keyless';
import { clutchAt, rockerPinionAt, SETTING_AXES, SETTING_MODULE, SETTING_ROCKER, SETTING_TEETH } from '../src/movement/modules/settingLayout';
import { BRIDGE_FACES } from '../src/movement/modules/hardware';

const TWO_PI = Math.PI * 2;

/** 각도를 [0, 2π)로 정규화한다. */
function norm(a: number): number {
  return ((a % TWO_PI) + TWO_PI) % TWO_PI;
}

/** 두 각도의 원형 거리(rad). */
function angleGap(a: number, b: number): number {
  const d = Math.abs(norm(a) - norm(b));
  return Math.min(d, TWO_PI - d);
}

const mats = createMaterials();

describe('모션 웍스 잇수 구성', () => {
  it('총 감속비가 정확히 12:1이다', () => {
    expect(motionWorksRatio()).toBe(12);
  });

  it('두 물림의 축간거리가 같아 미닛 아버 하나로 성립한다', () => {
    const t = MOTION_WORKS_TEETH;
    expect(t.cannonPinion + t.minuteWheel).toBe(t.minutePinion + t.hourWheel);
    const m = MOTION_WORKS_MODULE;
    const distance = MOTION_WORKS_CENTER.distanceTo(MOTION_WORKS_MINUTE_ARBOR);
    expect(distance).toBeCloseTo(((t.cannonPinion + t.minuteWheel) * m) / 2, 10);
    expect(distance).toBeCloseTo(((t.minutePinion + t.hourWheel) * m) / 2, 10);
  });

  it('그래프 잇수비의 곱이 12다', () => {
    const graph = buildMotionWorksGraph(buildMotionWorks(mats));
    let product = 1;
    for (const node of graph.sorted()) {
      if (node instanceof GearNode) product *= node.ratio.n / node.ratio.d;
    }
    // 캐논 → 아워 휠 회전수 비 = 1/12 (부호는 같은 방향).
    expect(product).toBeCloseTo(1 / 12, 12);
  });

  it('기어 노드 4개가 각 메시의 rotation.z에 기록된다', () => {
    const handle = buildMotionWorks(mats);
    const graph = buildMotionWorksGraph(handle);
    const out = graph.evaluate(wallClockDriveMs(7, 41, 13));
    // 시험대 센터 아버 1개를 더한 수다.
    expect(graph.size).toBe(5);
    expect(handle.cannonPinion.rotation.z).toBe(out.get(MOTION_WORKS_IDS.cannonPinion));
    expect(handle.minuteWheel.rotation.z).toBe(out.get(MOTION_WORKS_IDS.minuteWheel));
    expect(handle.minutePinion.rotation.z).toBe(out.get(MOTION_WORKS_IDS.minutePinion));
    expect(handle.hourWheel.rotation.z).toBe(out.get(MOTION_WORKS_IDS.hourWheel));
  });
});

describe('바늘 각도 관계 (임의 시각 스윕)', () => {
  const graph = buildMotionWorksGraph(buildMotionWorks(mats));

  it('시침 각도 == 분침 각도/12 (mod 2π)', () => {
    // 캐논 피니언 누적각(12시간 주기)을 12로 나눈 값이 곧 아워 휠 각도다.
    let maxError = 0;
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m += 7) {
        for (let s = 0; s < 60; s += 11) {
          const hands = handAnglesFrom(graph.evaluate(wallClockDriveMs(h, m, s)));
          maxError = Math.max(maxError, angleGap(hands.hourRad, hands.minuteRad / 12));
        }
      }
    }
    expect(maxError).toBeLessThan(1e-9);
  });

  it('같은 분·초에서 한 시간 간격의 시침 오프셋이 정확히 2π/12다', () => {
    let maxError = 0;
    for (let h = 0; h < 23; h++) {
      for (let m = 0; m < 60; m += 13) {
        const a = handAnglesFrom(graph.evaluate(wallClockDriveMs(h, m, 30)));
        const b = handAnglesFrom(graph.evaluate(wallClockDriveMs(h + 1, m, 30)));
        // 시계 방향이므로 각도는 음의 방향으로 한 칸 진행한다.
        maxError = Math.max(maxError, angleGap(b.hourRad, a.hourRad - TWO_PI / 12));
        // 분침은 한 시간 뒤 같은 자리로 돌아온다.
        maxError = Math.max(maxError, angleGap(b.minuteRad, a.minuteRad));
      }
    }
    expect(maxError).toBeLessThan(1e-9);
  });

  it('구(舊) 디지털 계산과 분침 각도가 같다', () => {
    // 이관 전 frontDial.ts: rotation.z = -degToRad(360 * ((m + s/60) / 60)).
    let maxError = 0;
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m += 3) {
        for (let s = 0; s < 60; s += 5) {
          const hands = handAnglesFrom(graph.evaluate(wallClockDriveMs(h, m, s)));
          const old = -((360 * ((m + s / 60) / 60)) * (Math.PI / 180));
          maxError = Math.max(maxError, angleGap(hands.minuteRad, old));
        }
      }
    }
    expect(maxError).toBeLessThan(1e-9);
  });

  it('정시·정분에서 시침이 구 디지털 계산과 같다', () => {
    // 구 계산은 초를 무시했으므로(s=0에서만 일치) 초 0에서 대조한다.
    let maxError = 0;
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m += 1) {
        const hands = handAnglesFrom(graph.evaluate(wallClockDriveMs(h, m, 0)));
        const hour12 = (h % 12) + m / 60;
        const old = -((360 * (hour12 / 12)) * (Math.PI / 180));
        maxError = Math.max(maxError, angleGap(hands.hourRad, old));
      }
    }
    expect(maxError).toBeLessThan(1e-9);
  });

  it('12시간마다 두 바늘이 같은 자리로 돌아온다', () => {
    const a = handAnglesFrom(graph.evaluate(wallClockDriveMs(3, 20, 45)));
    const b = handAnglesFrom(graph.evaluate(wallClockDriveMs(15, 20, 45)));
    expect(angleGap(a.minuteRad, b.minuteRad)).toBeLessThan(1e-9);
    expect(angleGap(a.hourRad, b.hourRad)).toBeLessThan(1e-9);
  });
});

describe('키리스 웍스의 크라운 세 자리', () => {
  const specs: ClickSpec[] = [{
    id: 'testClick', nameKo: '테스트 클릭', description: '',
    center: KEYLESS_POS.ratchetWheel, radius: 6.05, z: 7.7, teeth: 24,
    bearing: 0.5, face: BRIDGE_FACES.barrelBridge[0], groupId: 'I',
  }];

  it('진행도 0/1/2가 클러치의 감기·세팅 위치에 정확히 매핑된다', () => {
    const y = (progress: number): number => clutchAt(crownPull(progress).pull);
    expect([y(0), y(1), y(2)]).toEqual([KEYLESS_POS.clutchWindingY, KEYLESS_POS.clutchSettingY, KEYLESS_POS.clutchSettingY]);
    // 세팅 위치가 무브먼트 안쪽(-Y)이라 진행도가 오를수록 y가 준다.
    expect(y(0.25)).toBeGreaterThan(y(0.75));
  });

  it('한 자리를 당기고 미는 데 0.15초가 걸린다', () => {
    const keyless = buildKeylessWorks(mats, specs);
    expect(keyless.crownProgress).toBe(0);
    const step = { movementWound: 0, strikingWound: 0, strikingLimit: 1, alarmWound: 0, alarmSetting: 0, minuteWheelAngle: 0, zoneWheelAngle: 0, ratchetAngles: [0], dtSeconds: 0.05 };
    keyless.update({ ...step, mode: 'setting' });
    expect(keyless.crownProgress).toBeGreaterThan(0);
    expect(keyless.crownProgress).toBeLessThan(1);
    keyless.update({ ...step, mode: 'zone', dtSeconds: CLUTCH_SLIDE_SECONDS });
    expect(keyless.crownProgress).toBe(1);
    expect([keyless.engage('zone'), keyless.engage('setting')]).toEqual([true, false]);
    keyless.update({ ...step, mode: 'setting', dtSeconds: CLUTCH_SLIDE_SECONDS });
    expect(keyless.crownProgress).toBe(2);
    expect([keyless.engage('zone'), keyless.engage('setting')]).toEqual([false, true]);
    // 다시 밀어 넣으면 감기 위치로 돌아온다.
    keyless.update({ ...step, mode: 'winding', dtSeconds: 2 * CLUTCH_SLIDE_SECONDS });
    expect(keyless.crownProgress).toBe(0);
  });

  it('감기 트레인은 감긴 태엽에, 세팅 트레인은 늘 물려 있는 미닛 휠에 맞춰 돈다', () => {
    const keyless = buildKeylessWorks(mats, specs);
    const find = (id: string): number => {
      const part = keyless.parts.find((p) => p.id === id);
      if (!part) throw new Error(`부품 없음: ${id}`);
      return part.object.rotation.z;
    };
    const base = { movementWound: 0, strikingWound: 0, strikingLimit: 1, alarmWound: 0, alarmSetting: 0, minuteWheelAngle: 0, zoneWheelAngle: 0, ratchetAngles: [0], dtSeconds: 0.016 };
    keyless.update({ ...base, mode: 'winding' });
    const before = { A: find('ratchetWheelA'), B: find('ratchetWheel'), sw2: find('settingWheel2'), stem: keyless.stemAngle };

    // 두 라체 휠이 같은 쪽으로 같은 만큼 돌고, 크라운은 26/10배 돈다.
    keyless.update({ ...base, movementWound: 1.2, mode: 'winding' });
    expect(find('ratchetWheel') - before.B).toBeCloseTo(1.2, 9);
    expect(find('ratchetWheelA') - before.A).toBeCloseTo(1.2, 9);
    expect(Math.abs(keyless.stemAngle - before.stem)).toBeCloseTo(1.2 * 2.6, 9);
    expect(find('settingWheel2')).toBe(before.sw2);

    // 미닛 휠이 돌면 세팅 휠 1까지는 자리와 관계없이 잇수비대로 따라 돈다(30 : 32, 32 : 12). 중간 휠은 다 당겼을 때만 따라 돈다.
    const still = { sw1: find('settingWheel1'), idler: find('settingIdler'), stem: keyless.stemAngle };
    keyless.update({ ...base, movementWound: 1.2, mode: 'winding', minuteWheelAngle: 0.2 });
    const t = KEYLESS_TEETH;
    const sw2 = -0.2 * (MOTION_WORKS_TEETH.minuteWheel / t.settingWheel2);
    const sw1 = -sw2 * (t.settingWheel2 / t.settingWheel1Pinion);
    expect(find('settingWheel2') - before.sw2).toBeCloseTo(sw2, 9);
    expect(find('settingWheel1') - still.sw1).toBeCloseTo(sw1, 9);
    expect(find('settingIdler')).toBe(still.idler);
    expect(keyless.stemAngle).toBe(still.stem);
    keyless.update({ ...base, movementWound: 1.2, mode: 'setting', dtSeconds: 1 });
    const pulled = find('settingIdler');
    keyless.update({ ...base, movementWound: 1.2, mode: 'setting', minuteWheelAngle: 0.2 });
    expect(find('settingIdler') - pulled).toBeCloseTo(sw1 * (t.settingWheel1 / t.settingIdler), 9);

    // 한 번 당긴 자리에서는 제2시간대 전달 휠(12 : 28)을 따라 돈다.
    keyless.update({ ...base, movementWound: 1.2, mode: 'zone', dtSeconds: 1 });
    const zone = find('settingIdler');
    keyless.update({ ...base, movementWound: 1.2, mode: 'zone', zoneWheelAngle: 0.2, minuteWheelAngle: 0.5 });
    expect(find('settingIdler') - zone).toBeCloseTo(0.2 * (SETTING_TEETH.zoneWheel / t.settingIdler), 9);
  });

  it('크라운을 거꾸로 돌리면 전환 요크가 건너가 타격 배럴이 감기고, 크라운의 각은 튀지 않는다', () => {
    const keyless = buildKeylessWorks(mats, specs);
    const base = { strikingLimit: 1, alarmWound: 0, alarmSetting: 0, minuteWheelAngle: 0, zoneWheelAngle: 0, ratchetAngles: [0], dtSeconds: 0.01, mode: 'winding' as const };
    const rocker = keyless.parts.find((p) => p.id === 'windingRocker')!.object;
    let [movementWound, strikingWound] = [0, 0];
    const step = (going: number, striking: number): number => {
      const from = keyless.stemAngle;
      keyless.update({ ...base, movementWound: (movementWound += going), strikingWound: (strikingWound += striking) });
      return keyless.stemAngle - from;
    };
    for (let i = 0; i < 40; i++) step(0.02, 0);
    expect(keyless.engage('movement')).toBe(true);
    expect(rocker.rotation.z).toBe(0);
    const forward = Math.sign(step(0.02, 0));

    // 건너가는 동안 태엽은 감기지 않는다. 피니언이 멈춘 휠에서 거의 곧게 빠지므로 크라운 휠은 요크와 함께 돌고 피니언 잇수비만큼
    // 더 돌며, 거기에 새 이를 맞추는 만큼(반 피치 이하)이 더해진다.
    const t = KEYLESS_TEETH;
    const stemPerCrownWheel = t.crownWheel / t.windingPinion;
    const roll = (ROCKER_SWING / 2) * (2 + (t.goingWindingPinion + t.strikingWindingPinion) / t.crownWheel) * stemPerCrownWheel;
    let lost = 0;
    let frames = 0;
    for (; !keyless.engage('striking'); frames++) lost += step(0, 0);
    expect(frames * base.dtSeconds).toBeCloseTo(ROCKER_SWING_SECONDS, 9);
    expect(rocker.rotation.z).toBeCloseTo(ROCKER_SWING, 9);
    expect(Math.abs(-forward * lost - roll)).toBeLessThan((Math.PI / t.crownWheel) * stemPerCrownWheel * 1.05);

    expect(step(0, 0.02)).toBeCloseTo(-forward * 0.02 * (t.strikingRatchetWheel / t.windingPinion), 9);
    while (!keyless.engage('movement')) step(0, 0);
    expect(rocker.rotation.z).toBe(0);
    expect(step(0.02, 0)).toBeCloseTo(forward * 0.02 * (t.ratchetWheel / t.windingPinion), 9);
  });

  it('두 번 당긴 자리에서는 크라운 한 바퀴에 바늘이 48분 돈다', () => {
    const keyless = buildKeylessWorks(mats, specs);
    const base = { movementWound: 0, strikingWound: 0, strikingLimit: 1, alarmWound: 0, alarmSetting: 0, zoneWheelAngle: 0, ratchetAngles: [0], dtSeconds: 1, mode: 'setting' as const };
    keyless.update({ ...base, minuteWheelAngle: 0 });
    const from = keyless.stemAngle;
    const minuteWheelTurns = (MINUTES_PER_CROWN_TURN / 60) * (MOTION_WORKS_TEETH.cannonPinion / MOTION_WORKS_TEETH.minuteWheel);
    keyless.update({ ...base, minuteWheelAngle: minuteWheelTurns * Math.PI * 2 });
    expect(MINUTES_PER_CROWN_TURN).toBeCloseTo(48, 12);
    expect(Math.abs(keyless.stemAngle - from)).toBeCloseTo(Math.PI * 2, 9);
  });

  it('키리스 웍스 축간거리가 모두 피치 반지름 합과 일치한다', () => {
    const r = (teeth: number, module = KEYLESS_MODULE): number => (teeth * module) / 2;
    const t = KEYLESS_TEETH;
    const P = KEYLESS_POS;
    const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
      Math.hypot(a.x - b.x, a.y - b.y);

    // 스템(Y축)과 직각으로 물리는 두 휠은 축간거리 대신 중심이 스템 축 위에 있어야 한다.
    expect(P.crownWheel.x).toBe(STEM_X);
    expect(P.settingIdler.x).toBe(STEM_X);
    const meshes: Array<[{ x: number; y: number }, number, { x: number; y: number }, number]> = [
      [P.crownWheel, t.crownWheel, P.goingWindingPinion, t.goingWindingPinion],
      [P.goingWindingPinion, t.goingWindingPinion, P.intermediateWheel, t.intermediateWheel],
      [P.intermediateWheel, t.intermediateWheel, P.ratchetWheelA, t.ratchetWheel],
      [P.crownWheel, t.crownWheel, P.strikingWindingPinion, t.strikingWindingPinion],
      [P.strikingWindingPinion, t.strikingWindingPinion, P.strikingWindingWheel1, t.strikingWindingWheel1],
      [P.strikingWindingWheel1, t.strikingWindingWheel1, P.strikingWindingWheel2, t.strikingWindingWheel2],
      [P.strikingWindingWheel2, t.strikingWindingWheel2, P.strikingRatchetWheel, t.strikingRatchetWheel],
    ];
    for (const [a, za, b, zb] of meshes) expect(dist(a, b)).toBeCloseTo(r(za) + r(zb), 9);
    // 크라운 휠은 요크의 피니언을 거쳐서만 전달 휠에 닿는다.
    expect(dist(P.crownWheel, P.intermediateWheel)).toBeGreaterThan(r(t.crownWheel) + r(t.intermediateWheel) + 2 * KEYLESS_MODULE + 0.2);
    expect(dist(P.intermediateWheel, P.ratchetWheel))
      .toBeCloseTo(r(t.intermediateWheel) + r(t.ratchetWheel), 2);
    // 세팅 중간 휠은 로커의 피니언을 거쳐서만 두 열에 닿는다.
    const v = ([x, y]: readonly [number, number]): { x: number; y: number } => ({ x, y });
    for (const [which, teeth, axis, wheel, rocker] of [
      ['time', t.settingTimePinion, SETTING_AXES.wheel, t.settingWheel1, -SETTING_ROCKER.swing], ['zone', t.settingZonePinion, SETTING_AXES.zoneWheel, SETTING_TEETH.zoneWheel, 0],
    ] as const) {
      const pinion = v(rockerPinionAt(which, rocker));
      expect(dist(P.settingIdler, pinion)).toBeCloseTo(r(t.settingIdler, SETTING_MODULE) + r(teeth, SETTING_MODULE), 9);
      expect(dist(pinion, v(axis))).toBeCloseTo(r(teeth, SETTING_MODULE) + r(wheel, SETTING_MODULE), 9);
      expect(dist(P.settingIdler, v(axis))).toBeGreaterThan(r(t.settingIdler, SETTING_MODULE) + r(wheel, SETTING_MODULE) + 2 * SETTING_MODULE + 0.15);
    }
    expect(dist(P.settingWheel1, P.settingWheel2))
      .toBeCloseTo(r(t.settingWheel1Pinion) + r(t.settingWheel2), 2);
    expect(dist(P.settingWheel2, P.minuteArbor))
      .toBeCloseTo(r(t.settingWheel2) + (MOTION_WORKS_TEETH.minuteWheel * MOTION_WORKS_MODULE) / 2, 2);
  });
});

describe('클릭 sawtooth', () => {
  it('톱니 주기로 반복하고 [0, lift] 범위를 벗어나지 않는다', () => {
    const teeth = 24;
    const pitch = TWO_PI / teeth;
    for (let i = 0; i < 400; i++) {
      const a = (i / 400) * TWO_PI * 3 - TWO_PI;
      const v = clickAngle(a, teeth);
      expect(v).toBeGreaterThanOrEqual(-1e-12);
      expect(v).toBeLessThanOrEqual(CLICK_LIFT + 1e-12);
      expect(clickAngle(a + pitch, teeth)).toBeCloseTo(v, 10);
    }
  });

  it('톱니 골에서 0, 마루에서 최대 젖힘이다', () => {
    const teeth = 24;
    const pitch = TWO_PI / teeth;
    expect(clickAngle(0, teeth)).toBeCloseTo(0, 12);
    expect(clickAngle(pitch * 0.7, teeth)).toBeCloseTo(CLICK_LIFT, 12);
    expect(clickAngle(pitch, teeth)).toBeCloseTo(0, 12);
  });
});

describe('조립 통합', () => {
  const movement = createMovement(mats);

  it('신규 부품 24개가 PartEntry로 등록된다', () => {
    expect(movement.motionWorks.parts).toHaveLength(4);
    expect(movement.keyless.parts).toHaveLength(37);
    // 총합은 단계마다 늘어난다: P2까지 64 + P4 캘린더 24 + P5 크로노 28 + P6 천문 25 + 이퀘이션 3 + P7 히브리력 23
    // + P8a 리피터 23 + P8b 소네리 19 + P9 알람 7 + P9 파워리저브 12 = 228. Q4a에서 나사·보석 세트 항목 2개가
    // 인스턴스 하드웨어 레지스트리로 옮겨 가 226이 됐다. Q5에서 투르비용 부품 7개(고정 크라운 휠, 중간·안쪽 케이지,
    // 밸런스 휠, 헤어스프링, 이스케이프 휠, 팔레트 포크)가 더해져 233이다. Q6에서 케이스 외장 부품 9개(크라운 튜브, 모노푸셔, 크라운 위치 창 지시판, 라트라팡트 푸셔, 리피터 밴드 슬라이드, 셀렉터 3개, 알람 크라운)가 더해져 242다.
    // Q7에서 다이얼 부품 37개(앞·뒤 다이얼 판, 챕터 링, 어플라이드 로마 숫자, 세계시 디스크, 별자리 디스크, 바늘 31개)가 더해져 279다.
    // Q8b에서 브릿지 3개(센터 휠 브릿지, 알람 브릿지, 투르비용 뒤 코크)가 더해져 282다.
    // Q8c에서 천문 축의 뒤 다이얼 쪽 보석을 받는 천문 브릿지 1개가 더해져 283이다.
    // Q8e에서 클러치와 세팅 휠 1 사이에 세팅 중간 휠 1개가 더해져 284다.
    // Q8h에서 받침이 없던 축을 잡는 브릿지 7개(크로노 휠·알람 트레인·소네리·키리스·리프팅 레버·리피터·소네리 앞)가 더해져 295다.
    // Q9b에서 세 배럴을 감는 전환 요크·피니언·휠 10개가 더해져 305다.
    // Q9d에서 바늘·디스크를 돌리는 기어 열 26개와 분침 축, 핸드 코크가 더해지고 문 아이들러 3개·문 링이 빠져 329다.
    // Q9d②에서 캠 팔로워 바늘 셋·역행 날짜·제2시간대의 기어 열 6개와 날짜 스네일·레버·스프링이 더해지고 날짜 링이 빠져 337이다.
    // 이어서 파워리저브 셋·소네리 모드·알람 S/R·12/13개월 바늘의 기어 열 6개, 차동의 피니언과 이륜 7개, 윤년 캠·레버·스프링이 더해져 353이다.
    // 야간 캠을 시 스네일 축에서 모는 피니언과 레버 스프링이 더해져 355다.
    // Q9e에서 크로노그래프를 28개에서 실제로 맞닿아 움직이는 42개로 다시 짜 369, Q9f에서 타격 트레인과
    // 해머·해머 스프링을 저마다 한 부품으로 더하고, 드럼 잠금을 더해 394, 랙 훅과 드럼 캠·트리거의 스프링 9개를 더해 403,
    // 케이스의 셀렉터에서 침묵 레버와 모드 바늘까지 잇는 링·점퍼·레버를 더해 410, 알람 핀 드럼과 릴리즈 장치를 더해 421,
    // 시각과 설정의 차동과 크라운의 설정 관을 더하고 옛 세팅 디스크를 빼 430, 달력을 자정 캠과 폴로 다시 짜 437, 시 스타 점퍼 스프링까지 438, 크로노 푸셔의 레버·폴·점퍼와 스템 코크로 455이다. 알람 켬/끔 점퍼와 케이스의 켬/끔 셀렉터까지 457이다.
    // 값 글자 대신 도는 디스크 셋(히브리 연도·소네리 모드·ISO 요일)을 더해 460이다.
    // 히브리 월·요일·달 길이, 야간 침묵, 알람음, 알람 정지 디스크 여섯과 그 기어 열 다섯을 더해 471이다.
    // Q12c에서 연도 이송 다섯(전달 열·핑거·스타·점퍼·스프링)과 낮 길이·제2시간대 낮밤 전달 열, 디스크 셋이 더해져 481이다.
    // Q12d에서 알람 전용 공, 그 해머와 스프링 둘이 늘어 485이다.
    // Q12e의 타격 감기 정지 스타·점퍼·지레와 스프링 둘로 490이다.
    // Q12f의 크로노 상태 전달 열과 디스크로 492이다.
    // Q12i에서 별자리 차트의 태양 바늘·태양 구슬과 그 전달 열이 더해져 495이다.
    // Q12j에서 크라운의 세 자리로 세팅 로커와 피니언 둘, 멈춤 스프링이 더해져 499이다.
    // Q12k에서 크라운이 돌리는 제2시간대 구동의 부품 아홉과 도시 디스크가 더해져 509이다.
    // Q12l에서 차임 알람의 시 호출 레버와 스프링이 더해져 511이다.
    expect(movement.parts).toHaveLength(511);
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);
    for (const id of ['cannonPinion', 'minuteWheel', 'minutePinion', 'hourWheel',
      'windingStem', 'windingPinion', 'slidingClutch', 'yoke', 'yokeSpring', 'settingLever',
      'crownWheel', 'intermediateWindingWheel', 'ratchetWheel', 'settingIdler', 'settingWheel1', 'settingWheel2',
      'clickBarrelA', 'clickBarrelASpring', 'clickAlarm', 'clickAlarmSpring']) {
      expect(ids.has(id)).toBe(true);
    }
  });

  it('모션 웍스 부품은 그룹 A, 키리스 웍스는 배럴 소속 그룹을 따른다', () => {
    const byId = new Map(movement.parts.map((p) => [p.id, p.groupId]));
    expect(byId.get('cannonPinion')).toBe('A');
    expect(byId.get('hourWheel')).toBe('A');
    expect(byId.get('windingPinion')).toBe('I');
    expect(byId.get('settingWheel2')).toBe('I');
    expect(byId.get('clickStriking')).toBe('G');
    expect(byId.get('clickAlarm')).toBe('H');
  });

  it('클릭 배럴 순서가 래칫 각도 배열 순서와 맞는다', () => {
    expect(movement.clickBarrels).toHaveLength(4);
    expect(movement.clickBarrels[0]).toBe(movement.movementBarrels[0]);
    expect(movement.clickBarrels[2]).toBe(movement.strikingBarrel);
    expect(movement.clickBarrels[3]).toBe(movement.alarmBarrel);
  });

  it('키네마틱스 update가 바늘 각도와 모션 웍스 회전을 채운다', () => {
    const engine = new TimeEngine(new Date(Date.UTC(2026, 6, 28, 5, 17, 42, 500)));
    const kinematics = new MovementKinematics(movement);
    kinematics.update({
      trainMs: engine.trainMs,
      setMs: engine.setMs,
      running: true,
      movementWind: 0.8,
      strikingWind: 0.6,
      alarmWind: 0.5,
      wound: { movement: 0, striking: 0, alarm: 0 },
      chronograph: new Chronograph(),
      elapsedSeconds: 12.5,
      dtSeconds: 0.016,
      displayTimeZone: 'Asia/Seoul', secondZoneMs: 0, cityTurn: 0,
      crownPosition: 'setting', sonnerieMode: 'grande', nightSilence: true,
      alarmHour: 7, alarmMinute: 0, alarmEnabled: false, alarmSound: 'plain',
    });
    const hands = kinematics.regulatorHands;
    expect(Number.isFinite(hands.minuteRad)).toBe(true);
    expect(angleGap(hands.hourRad, hands.minuteRad / 12)).toBeLessThan(1e-9);
    expect(movement.motionWorks.hourWheel.rotation.z).not.toBe(0);
    // 크라운을 당긴 상태라 클러치가 세팅 쪽으로 움직이기 시작한다.
    expect(movement.keyless.crownProgress).toBeGreaterThan(0);
  });
});
