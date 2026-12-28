// 알람 기구(그룹 H)의 세팅 디스크 이징·릴리즈 위상 일치·거버너 증속비·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MechanismGraph } from '../src/movement/graph';
import { AlarmEngine } from '../src/core/striking';
import { benchHourWheel, wallClockDriveMs } from '../src/movement/modules/motionWorks';
import {
  buildAlarm, registerAlarm, readAlarmReleased, readAlarmSettingAngle,
  alarmSettingAngle, AlarmSettingDriver, alarmReleaseLift,
  ALARM_RELEASE_WINDOW_HOURS,
  AlarmMechanismDriver, alarmGovernorLevel, ALARM_GOV_SPINUP,
  ALARM_GOV_RATIO, ALARM_GOV_TURNS_PER_SEC, ALARM_SHAFT_TURNS_PER_SEC, ALARM_TEETH, ALARM_MODULE,
  ALARM_IDS, ALARM_POS, ALARM_CAM_RADIUS, ALARM_ONOFF_ANGLES,
} from '../src/movement/modules/alarm';

const mats = createMaterials();
const TWO_PI = Math.PI * 2;

describe('알람 세팅 디스크', () => {
  it('alarmSettingAngle이 12시간 스네일 각도(0~12h → 0~-2π)를 정확히 낸다', () => {
    expect(alarmSettingAngle(0, 0)).toBeCloseTo(0, 12);
    expect(alarmSettingAngle(6, 0)).toBeCloseTo(-Math.PI, 12);
    expect(alarmSettingAngle(12, 0)).toBeCloseTo(0, 12);
    expect(alarmSettingAngle(0, 30)).toBeCloseTo(-(0.5 / 12) * TWO_PI, 12);
  });

  it('이징 드라이버가 목표각을 향해 단조 수렴하고 충분한 시간 뒤엔 도달한다', () => {
    const driver = new AlarmSettingDriver(7, 0);
    const target = alarmSettingAngle(9, 30);
    let last = driver.angle;
    for (let i = 0; i < 200; i += 1) {
      const a = driver.sample(0.05, 9, 30);
      // 최단 경로 수렴이라 목표까지 거리(절대값)가 매 스텝 줄어들어야 한다.
      expect(Math.abs(a - target)).toBeLessThanOrEqual(Math.abs(last - target) + 1e-9);
      last = a;
    }
    expect(last).toBeCloseTo(target, 6);
  });

  it('자정 경계(23시→1시)에서도 최단 경로로 이징한다(먼 길로 돌지 않는다)', () => {
    const driver = new AlarmSettingDriver(23, 50);
    const a1 = driver.sample(0.01, 0, 10);
    // 최단 경로면 한 스텝 이동량이 아주 작아야 한다(2π 가까이 튀지 않는다).
    const before = alarmSettingAngle(23, 50);
    expect(Math.abs(a1 - before)).toBeLessThan(0.1);
  });
});

describe('릴리즈 팔로워 — striking.ts AlarmEngine 발동 시각과 일치', () => {
  const oracle = new AlarmEngine();
  oracle.enabled = true;

  function firesAt(hour: number, minute: number, atHour: number, atMinute: number): boolean {
    oracle.hour = atHour;
    oracle.minute = atMinute;
    const curr = new Date(Date.UTC(2026, 0, 1, hour, minute, 0, 0));
    const prev = new Date(curr.getTime() - 60000);
    return oracle.update(prev, curr, 'UTC') !== null;
  }

  it('정확히 설정 시각에 릴리즈(낙하)한다', () => {
    const lift = alarmReleaseLift(7, 7, 0);
    expect(lift).toBeCloseTo(0, 9);
  });

  it('설정 시각에서 멀면(창 밖) 캠 마루에 얹혀 있다(lift=1)', () => {
    const lift = alarmReleaseLift(12, 7, 0);
    expect(lift).toBe(1);
  });

  it('24시간(1분 간격 1,440점) 스윕에서 릴리즈 순간이 오라클 발동 시각과 ±점프 창 안에서 일치한다', () => {
    const alarmHour = 7;
    const alarmMinute = 15;
    let sawReleaseNearTarget = false;
    for (let mm = 0; mm < 24 * 60; mm += 1) {
      const h = Math.floor(mm / 60);
      const m = mm % 60;
      const lift = alarmReleaseLift(h + m / 60, alarmHour, alarmMinute);
      const released = lift < 0.5;
      const fires = firesAt(h, m, alarmHour, alarmMinute);
      if (fires) {
        // 오라클이 그 분에 발동했다면 우리 팔로워도 그 근방(윈도 안)에서는 낙하해 있어야 한다.
        expect(released, `${h}:${m} 발동 순간 릴리즈`).toBe(true);
        sawReleaseNearTarget = true;
      }
      if (released) {
        // 낙하 상태라면 반드시 설정 시각에서 창 이내여야 한다(엉뚱한 시각에 낙하하지 않는다).
        const target = alarmHour + alarmMinute / 60;
        const hod = (h + m / 60);
        const d = Math.min(Math.abs(hod - target), 24 - Math.abs(hod - target));
        expect(d).toBeLessThanOrEqual(ALARM_RELEASE_WINDOW_HOURS + 1 / 60);
      }
    }
    expect(sawReleaseNearTarget).toBe(true);
  });
});

describe('온/오프 레버 2위상 + 릴리즈 노드 배선', () => {
  it('알람 켜짐/꺼짐에 따라 레버가 두 각도 중 하나로 선다', () => {
    const handle = buildAlarm(mats);
    const graph = new MechanismGraph().add(benchHourWheel());
    registerAlarm(graph, handle);

    const outOn = new Map(graph.evaluate(wallClockDriveMs(12, 0, 0), {
      alarmSet: { hour: 7, minute: 0 }, alarmEnabled: true, alarmSettingAngle: 0,
    }));
    const outOff = new Map(graph.evaluate(wallClockDriveMs(12, 0, 0), {
      alarmSet: { hour: 7, minute: 0 }, alarmEnabled: false, alarmSettingAngle: 0,
    }));
    expect(outOn.get(ALARM_IDS.onOff)).toBeCloseTo(ALARM_ONOFF_ANGLES.true, 12);
    expect(outOff.get(ALARM_IDS.onOff)).toBeCloseTo(ALARM_ONOFF_ANGLES.false, 12);
  });

  it('꺼짐 자세에서는 레버 옆면이 제동 드럼에 닿고, 켜면 떨어진다', () => {
    const handle = buildAlarm(mats);
    const graph = new MechanismGraph().add(benchHourWheel());
    registerAlarm(graph, handle);
    const lever = handle.onOffLever.children[0] as THREE.Mesh;
    /** 드럼 표면(거버너 축에서 1.1)과 레버 사이의 틈. */
    const gap = (alarmEnabled: boolean): number => {
      graph.evaluate(wallClockDriveMs(12, 0, 0), { alarmSet: { hour: 7, minute: 0 }, alarmEnabled, alarmSettingAngle: 0 });
      handle.group.updateMatrixWorld(true);
      const pos = lever.geometry.getAttribute('position');
      const index = lever.geometry.index!;
      const drum = new THREE.Vector3(ALARM_POS.governor.x, ALARM_POS.governor.y, 0);
      let min = Infinity;
      for (let k = 0; k < index.count; k += 3) {
        const tri = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(pos, index.getX(k + i)).applyMatrix4(lever.matrixWorld).setZ(0));
        tri.forEach((a, i) => {
          min = Math.min(min, new THREE.Line3(a, tri[(i + 1) % 3]).closestPointToPoint(drum, true, new THREE.Vector3()).distanceTo(drum) - 1.1);
        });
      }
      return min;
    };
    expect(gap(false)).toBeGreaterThan(0);
    expect(gap(false)).toBeLessThan(0.02);
    expect(gap(true)).toBeGreaterThan(0.5);
  });

  it('readAlarmReleased/readAlarmSettingAngle이 그래프 출력을 그대로 되읽는다', () => {
    const handle = buildAlarm(mats);
    const graph = new MechanismGraph().add(benchHourWheel());
    registerAlarm(graph, handle);
    const out = graph.evaluate(wallClockDriveMs(7, 0, 0), {
      alarmSet: { hour: 7, minute: 0 }, alarmEnabled: true, alarmSettingAngle: 1.23,
    });
    expect(readAlarmReleased(out)).toBe(true);
    expect(readAlarmSettingAngle(out)).toBeCloseTo(1.23, 12);
  });
});

describe('알람 소형 거버너 증속비(sonnerie 패턴)', () => {
  it('ALARM_GOV_TURNS_PER_SEC == ALARM_SHAFT_TURNS_PER_SEC × ALARM_GOV_RATIO', () => {
    expect(ALARM_GOV_TURNS_PER_SEC).toBeCloseTo(ALARM_SHAFT_TURNS_PER_SEC * ALARM_GOV_RATIO, 12);
    const expectedRatio =
      (ALARM_TEETH.barrelWheel / ALARM_TEETH.int1Pinion)
      * (ALARM_TEETH.int1Wheel / ALARM_TEETH.int2Pinion)
      * (ALARM_TEETH.int2Wheel / ALARM_TEETH.governorPinion);
    expect(ALARM_GOV_RATIO).toBeCloseTo(expectedRatio, 12);
  });

  it('실제 기어 체인을 1초 구동하면 거버너 피니언이 2π·ALARM_GOV_TURNS_PER_SEC·1초만큼 돈다', () => {
    const handle = buildAlarm(mats);
    const graph = new MechanismGraph().add(benchHourWheel());
    registerAlarm(graph, handle);
    const drive = { active: true, elapsed: 1, durationSeconds: 5 };
    const out = graph.evaluate(0, { alarmDrive: drive, alarmSet: { hour: 7, minute: 0 } });
    const angle = out.get(ALARM_IDS.governor) ?? NaN;
    // meshedAngle에는 중심선 위상 상수가 더해지므로, 회전량(모듈로 무관)만 비교한다.
    const shaftAngle = -TWO_PI * ALARM_SHAFT_TURNS_PER_SEC * 1;
    const expectedMagnitude = Math.abs(shaftAngle) * ALARM_GOV_RATIO;
    // meshedAngle의 위상항은 시간에 무관한 상수이므로, elapsed=0과 elapsed=1의 차가 곧 순수 회전량이다.
    const out0 = graph.evaluate(0, {
      alarmDrive: { active: true, elapsed: 0, durationSeconds: 5 }, alarmSet: { hour: 7, minute: 0 },
    });
    const angle0 = out0.get(ALARM_IDS.governor) ?? NaN;
    expect(Math.abs(angle - angle0)).toBeCloseTo(expectedMagnitude, 6);
  });

  it('alarmGovernorLevel이 시작·끝에서 0, 중간에서 1로 올라간다', () => {
    const drive = { active: true, elapsed: 0, durationSeconds: 2 * ALARM_GOV_SPINUP + 0.5 };
    expect(alarmGovernorLevel({ ...drive, elapsed: 0 })).toBeCloseTo(0, 6);
    expect(alarmGovernorLevel({ ...drive, elapsed: drive.durationSeconds })).toBeCloseTo(0, 6);
    expect(alarmGovernorLevel({ ...drive, elapsed: drive.durationSeconds / 2 })).toBeCloseTo(1, 6);
  });
});

describe('AlarmMechanismDriver — 트리거 시각 기준 순수 함수', () => {
  it('빈 시퀀스는 트리거되지 않는다', () => {
    const driver = new AlarmMechanismDriver();
    expect(driver.trigger([], 0)).toBe(false);
    expect(driver.sample(0).active).toBe(false);
  });

  it('트리거 후 지속시간 안에서만 active다', () => {
    const driver = new AlarmMechanismDriver();
    const events = [{ atMs: 0, gong: 0 as const, strength: 1 }, { atMs: 500, gong: 0 as const, strength: 1 }];
    driver.trigger(events, 10);
    expect(driver.sample(10).active).toBe(true);
    expect(driver.sample(10.5).active).toBe(true);
    expect(driver.sample(11.5).active).toBe(false);
    expect(driver.sample(9.9).active).toBe(false);
  });
});

describe('배치·조립', () => {
  const hub = new THREE.Vector2(0, 0);
  const HUB_RADIUS = 8.75;
  // Q8b: 투르비용 축이 (0,-19)에서 (0,-20)으로 옮겨졌다.
  const tourbillon = new THREE.Vector2(0, -20);
  const TOURBILLON_BUFFER = 5;
  const MOVEMENT_SAFE_RADIUS = 34;

  function discPoints(c: THREE.Vector2, r: number): THREE.Vector2[] {
    const out: THREE.Vector2[] = [];
    for (let i = 0; i < 48; i += 1) {
      const a = (i / 48) * TWO_PI;
      out.push(new THREE.Vector2(c.x + r * Math.cos(a), c.y + r * Math.sin(a)));
    }
    return out;
  }

  const int1Tip = (ALARM_TEETH.int1Wheel * ALARM_MODULE) / 2 + ALARM_MODULE;
  const int2Tip = (ALARM_TEETH.int2Wheel * ALARM_MODULE) / 2 + ALARM_MODULE;
  const barrelTip = (ALARM_TEETH.barrelWheel * ALARM_MODULE) / 2 + ALARM_MODULE;
  const govTip = 0.9 + 1.3 + 0.5;

  const discs: Array<[string, THREE.Vector2, number]> = [
    ['settingDisc', ALARM_POS.cam, ALARM_CAM_RADIUS],
    ['barrelWheel', ALARM_POS.barrel, barrelTip],
    ['int1', ALARM_POS.int1, int1Tip],
    ['int2', ALARM_POS.int2, int2Tip],
    ['governor', ALARM_POS.governor, govTip],
  ];

  it('알람 기구 원판들이 허브·투르비용·무브먼트 반지름 밖/안에 있다', () => {
    for (const [name, c, r] of discs) {
      for (const p of discPoints(c, r)) {
        expect(p.length(), `${name} 무브먼트 반지름`).toBeLessThan(MOVEMENT_SAFE_RADIUS);
        expect(p.distanceTo(hub), `${name} 허브`).toBeGreaterThan(0.01);
      }
      expect(c.distanceTo(hub), `${name} 허브 중심거리`).toBeGreaterThan(HUB_RADIUS);
      expect(c.distanceTo(tourbillon), `${name} 투르비용`).toBeGreaterThan(TOURBILLON_BUFFER + r);
    }
  });

  it('알람 기구 원판끼리 서로 겹치지 않는다(맞물림 쌍 제외)', () => {
    const meshed = new Set(['barrelWheel|int1', 'int1|int2', 'int2|governor']);
    for (let i = 0; i < discs.length; i += 1) {
      for (let j = i + 1; j < discs.length; j += 1) {
        const [na, ca, ra] = discs[i];
        const [nb, cb, rb] = discs[j];
        if (meshed.has(`${na}|${nb}`) || meshed.has(`${nb}|${na}`)) continue;
        expect(ca.distanceTo(cb), `${na} ↔ ${nb}`).toBeGreaterThan(ra + rb);
      }
    }
  });

  it('createMovement에 알람 기구 8개(그룹 H)가 등록된다', () => {
    const movement = createMovement(mats);
    const ids = movement.parts.map((p) => p.id);
    for (const id of [
      'alarmSettingDisc', 'alarmReleaseLever', 'alarmOnOffLever',
      'alarmBarrelWheel', 'alarmReduction1', 'alarmReduction2', 'alarmGovernor',
    ]) {
      expect(ids).toContain(id);
    }
    expect(movement.alarm.parts).toHaveLength(7);
    for (const p of movement.alarm.parts) expect(p.groupId).toBe('H');
  });
});
