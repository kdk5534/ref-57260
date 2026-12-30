// 시각을 따르는 모든 부품이 무브먼트 배럴 하나에서만 힘을 받는지 확인하는 단일 동력 게이트

import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { SourceNode, CENTER_ARBOR_ID } from '../src/movement/graph';
import { createAppState } from '../src/appState';
import { WORLD_CITIES } from '../src/core/cities';
import { DISPLAY_INVENTORY } from '../src/dials/dialLayout';
import { DISPLAY_DISCS } from '../src/dials/displayDiscs';
import { MOTION_WORKS_IDS } from '../src/movement/modules/motionWorks';
import { CAL_IDS } from '../src/movement/modules/perpetualCalendar';
import { HEB_IDS } from '../src/movement/modules/hebrewCalendar';
import { ASTRO_IDS } from '../src/movement/modules/astro';
import { SON_IDS } from '../src/movement/modules/sonnerie';

const TWO_PI = Math.PI * 2;
const START = new Date('2026-12-14T03:17:42.250Z');

function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % TWO_PI;
  return Math.min(d, TWO_PI - d);
}

/** 앱의 메인 루프처럼 엔진과 키네마틱스를 함께 돌리는 시험대. */
function makeRig(start = START) {
  const kinematics = new MovementKinematics(createMovement(createMaterials()));
  const app = createAppState();
  app.engine.setTime(start);
  let elapsed = 0;
  const step = (seconds: number): void => {
    app.engine.tick(seconds);
    elapsed += 0.05;
    kinematics.update({
      trainMs: app.engine.trainMs, setMs: app.engine.setMs, running: app.engine.isRunning,
      movementWind: app.engine.movementReserve, strikingWind: app.engine.strikingReserve,
      alarmWind: app.engine.alarmReserve, wound: app.engine.wound, chronograph: app.chrono, elapsedSeconds: elapsed, dtSeconds: 0.05,
      displayTimeZone: app.ownerCity.timeZone, secondZoneMs: app.secondZone.offsetMs, cityTurn: app.secondZone.cityTurn, crownPosition: app.engine.crownPosition,
      sonnerieMode: app.striking.config.mode, nightSilence: app.striking.config.nightSilence, alarmHour: app.alarm.hour, alarmMinute: app.alarm.minute,
      alarmEnabled: app.alarm.enabled, alarmSound: 'plain',
    });
  };
  const angle = (id: string): number => {
    const v = kinematics.angles.get(id);
    if (v === undefined) throw new Error(`각도 '${id}'가 없다`);
    return v;
  };
  step(0);
  return { kinematics, app, step, angle };
}

const rig = makeRig();

describe('단일 동력', () => {
  it('시간을 받아 도는 구동원은 무브먼트 배럴 대기어 하나뿐이다', () => {
    const sources = rig.kinematics.graph.sorted().filter((n) => n instanceof SourceNode).map((n) => n.id);
    expect(sources).toEqual(['barrelWheelA']);
  });

  it('모션 웍스·캘린더·히브리력·천문·야간 캠이 배럴 대기어까지 거슬러 올라간다', () => {
    const byId = new Map(rig.kinematics.graph.sorted().map((n) => [n.id, n]));
    const rootsOf = (id: string, seen = new Set<string>()): Set<string> => {
      const node = byId.get(id)!;
      if (node.inputs.length === 0) seen.add(id);
      for (const dep of node.inputs) rootsOf(dep, seen);
      return seen;
    };
    for (const id of [
      'tourbillonPinion', 'barrelWheelB', CENTER_ARBOR_ID, MOTION_WORKS_IDS.hourWheel,
      CAL_IDS.transfer, CAL_IDS.dateStar, CAL_IDS.februaryCam, CAL_IDS.weekStar,
      HEB_IDS.dateStar, HEB_IDS.programWheel, HEB_IDS.kippurPinion, HEB_IDS.leapLever,
      ASTRO_IDS.siderealDay, ASTRO_IDS.annual, ASTRO_IDS.sunriseFollower, SON_IDS.nightCam,
    ]) expect([...rootsOf(id)], id).toEqual(['barrelWheelA']);
  });
});

describe('표시마다 힘의 출발점', () => {
  const byId = new Map(rig.kinematics.graph.sorted().map((n) => [n.id, n]));
  const rootsOf = (id: string): string[] => {
    const node = byId.get(id)!;
    return node.inputs.length === 0 ? [id] : [...new Set(node.inputs.flatMap(rootsOf))];
  };

  it('바늘과 디스크로 보이는 표시는 모두 태엽이나 케이스의 손잡이, 크로노의 클러치와 푸셔에서 시작한다', () => {
    const discs: Record<string, string> = {
      worldTimeDisc: 'worldDisc', starChartDisc: 'starDisc', ...Object.fromEntries(DISPLAY_DISCS.flatMap((d) => [...d.rings, ...(d.scale?.bands ?? [])].map((r) => [r.key, d.pipe]))),
    };
    const groups = new Map<string, number[]>();
    for (const e of DISPLAY_INVENTORY) {
      if (e.form !== 'hand' && !(e.key in discs)) continue;
      const from = rootsOf(`handPipe:${discs[e.key] ?? e.key}`).sort().join(' + ');
      groups.set(from, [...(groups.get(from) ?? []), e.no]);
    }
    expect(Object.fromEntries(groups)).toEqual({
      barrelWheelA: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 56, 58],
      // 클러치가 물려 있는 동안 4번 휠이 돌린다(chronoWorks).
      chronoCenterWheel: [16, 17, 18], chronoSplitWheel: [19, 22],
      // 크라운 푸셔가 한 칸씩 넘기는 시작/정지 컬럼 휠.
      chronoStartColumn: [20, 21, 23],
      // 배럴을 감은 각과 풀린 각.
      'barrelWheelA + prMovementWindingA': [35], 'prStrikingOutputA + prStrikingRatchetA': [32], 'prAlarmOutputA + prAlarmRatchetA': [26, 30],
      // 크라운을 한 번 당겨 돌리는 도시 스타.
      cityStar: [59],
      // 손으로 돌리는 알람 크라운과 케이스의 셀렉터.
      alarmSettingPipeA: [24, 25], alarmOnKnob: [27], alarmSoundKnob: [28], sonSilenceKnob: [34], 'sonSilenceKnob + sonStrikeKnob': [31, 33],
    });
  });
});

describe('마찰 결합', () => {
  const slip = (r: ReturnType<typeof makeRig>): number => r.angle(CENTER_ARBOR_ID) - r.angle('centerWheel');

  it('달리는 동안 센터 아버는 센터 휠과 함께 돌고, 시각을 맞출 때만 미끄러진다', () => {
    const r = makeRig();
    r.app.engine.speed = 1;
    const before = slip(r);
    for (let i = 0; i < 40; i += 1) {
      r.app.engine.windMovement(1);
      r.step(3600 + i * 7.3);
      expect(Math.abs(slip(r) - before)).toBeLessThan(1e-6);
    }
    r.app.engine.adjustMinutes(17);
    const wheel = r.angle('centerWheel');
    r.step(0);
    expect(r.angle('centerWheel')).toBeCloseTo(wheel, 9);
    expect(slip(r) - before).toBeCloseTo((-TWO_PI * 17) / 60, 6);
  });

  it('태엽이 다 풀리면 시각을 따르는 모든 부품이 그 자리에 선다', () => {
    const r = makeRig();
    r.step(61 * 3600);
    expect(r.app.engine.isRunning).toBe(false);
    const stopped = new Map(r.kinematics.angles);
    r.step(7200);
    for (const id of ['barrelWheelA', 'tourbillonPinion', MOTION_WORKS_IDS.hourWheel, CAL_IDS.dateStar, ASTRO_IDS.annual]) {
      expect(r.angle(id)).toBe(stopped.get(id));
    }
  });
});

describe('초침', () => {
  /** 한 박자(0.2초) 동안 초침이 나아가는 각(rad). */
  const BEAT = TWO_PI / 300;

  it('시각을 어떻게 맞춰도 케이지가 정한 초를 가리키고, 케이지와 같은 각만큼만 움직인다', () => {
    const r = makeRig();
    const offset = r.kinematics.regulatorHands.secondRad + r.angle('tourbillonPinion');
    for (const at of ['2026-12-14T03:17:42.250Z', '2030-02-01T00:00:07.900Z', '2025-06-30T21:40:59.990Z']) {
      r.app.engine.setTime(new Date(at));
      r.step(13.37);
      expect(angleGap(r.kinematics.regulatorHands.secondRad + r.angle('tourbillonPinion'), offset)).toBeLessThan(1e-9);
      const seconds = (r.app.engine.now.getTime() % 60000) / 1000;
      const lead = -(r.kinematics.regulatorHands.secondRad + (TWO_PI * seconds) / 60);
      expect(((lead % TWO_PI) + TWO_PI + 1e-6) % TWO_PI).toBeLessThan(BEAT + 2e-4);
    }
  });
});

describe('타종 시각', () => {
  it('소네리가 리피터 스네일과 같은 오너 도시 시각으로 친다', () => {
    const r = makeRig(new Date('2026-12-14T17:59:59Z'));
    r.app.ownerCity = WORLD_CITIES.find((c) => c.name === 'London')!;
    r.kinematics.setOwnerCity(r.app.ownerCity);
    const prev = r.app.engine.now;
    r.step(2);
    const sequences = r.app.striking.update(prev, r.app.engine.now, r.app.ownerCity.timeZone);
    expect(sequences.find((s) => s.kind === 'hour')!.events.length).toBe(6);
    expect(r.kinematics.repeaterReading.hour).toBe(6);
  });
});
