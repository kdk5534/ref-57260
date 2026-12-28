// 그랑/쁘띠 소네리 기구의 핀 드럼·시 랙·거버너·야간 침묵 캠·모드 셀렉터·배치를 검증하는 테스트.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { BLADE_WIDTH } from '../src/geometry/flatPart';
import { FRONT_PLATE_INNER_Z } from '../src/movement/modules/hardware';
import { buildMotionWorks, buildMotionWorksGraph, wallClockDriveMs } from '../src/movement/modules/motionWorks';
import {
  buildRepeater, registerRepeater, readRepeaterSnails, REP_IDS, REP_POS, REP_SLICE,
} from '../src/movement/modules/repeater';
import {
  buildSonnerie, registerSonnerie, sonnerieRun, strikeGraphState,
  governorLevel, FLY_RATIO, GOVERNOR_FOLD, GOVERNOR_SWEEP_RADIUS,
  nightSilenceAt, readNightSilence, readSonnerieMode, readSharedHourRackSteps,
  SON_IDS, SON_POS, SON_SLICE, SON_Z, SON_THICKNESS, SON_TEETH, SON_MODULE, FLY_MODULE,
  SONNERIE_MODE_ANGLES, SONNERIE_MODE_CAM_ANGLES, QUARTER_TRIP_ARM, RACK_HOOK_ARM, MODE_CAM_RADIUS, MODE_LEVER_ARM,
  NIGHT_FOLLOWER, NIGHT_LEVER_WIDTH, NIGHT_MODULE,
} from '../src/movement/modules/sonnerie';
import {
  BARREL_RATE, DRUM_PINS, DRUM_SECONDS, drumSecondsFor, PALLET_ARMS, QUARTERS, restingStrikeDrive, runSeconds, STEP_SECONDS,
  STRIKE_IDS, StrikeTrainDriver, type StrikeDrive,
} from '../src/movement/modules/strikePlan';
import { DRUM_TRACK_Z, PIN_DRUM } from '../src/movement/modules/strikeContacts';
import { PALLET_TURN } from '../src/movement/modules/strikeRacks';
import { buildStrikeWorks, registerStrikeWorks } from '../src/movement/modules/strikeWorks';
import { CASE_DIMENSIONS } from '../src/geometry/caseParts';
import { StrikingEngine, westminsterQuarter, type SonnerieMode } from '../src/core/striking';

const TWO_PI = Math.PI * 2;

const mats = createMaterials();
const motion = buildMotionWorks(mats);
const repeater = buildRepeater(mats);
const sonnerie = buildSonnerie(mats);
const works = buildStrikeWorks(mats);
const graph = buildMotionWorksGraph(motion);
registerRepeater(graph, repeater);
registerSonnerie(graph, sonnerie);
registerStrikeWorks(graph, works);

const IDLE = strikeGraphState(restingStrikeDrive(), 'grande');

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

/** 그 시각의 소네리를 걸고 트레인이 t초 돈 상태를 읽는다. */
function driveAt(hour: number, minute: number, t: number, mode: SonnerieMode = 'grande'): StrikeDrive {
  const { run, quarter } = sonnerieRun(oracleSequences(hour, minute, mode, false))!;
  const driver = new StrikeTrainDriver();
  driver.mountDrum(quarter);
  driver.sample(0, 0);
  driver.trigger(run, quarter, 0);
  return driver.sample(t * BARREL_RATE, t);
}
const lengthAt = (hour: number, minute: number): number => runSeconds(sonnerieRun(oracleSequences(hour, minute, 'grande', false))!.run);

describe('웨스트민스터 핀 드럼', () => {
  it('쿼터별 핀 수·순서·간격이 westminsterQuarter 멜로디와 정확히 같다', () => {
    for (const q of QUARTERS) {
      const melody = westminsterQuarter(q);
      const pins = DRUM_PINS.filter((p) => p.quarter === q);
      expect(pins.map((p) => p.gong)).toEqual(melody.map((e) => e.gong));
      pins.forEach((p, i) => expect(p.seconds - pins[0].seconds).toBeCloseTo((melody[i].atMs - melody[0].atMs) / 1000, 9));
    }
    expect(DRUM_PINS).toHaveLength(4 + 8 + 12 + 16);
    expect(DRUM_PINS.every((p) => p.gong >= 1 && p.gong <= 4)).toBe(true);
  });

  it('드럼 지오메트리에 핀이 실제로 박혀 있다(본체 반지름 밖, 핀 끝 원까지)', () => {
    const geometry = (works.drum.children[0] as THREE.Mesh).geometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.max.x).toBeGreaterThan(PIN_DRUM.bodyRadius + 0.4);
    expect(box.max.x).toBeLessThanOrEqual(PIN_DRUM.pinRadius + 0.01);
    expect(box.min.z).toBeCloseTo(PIN_DRUM.bottomZ, 6);
    for (const z of Object.values(DRUM_TRACK_Z)) {
      expect(z - PIN_DRUM.pinHeight).toBeGreaterThan(PIN_DRUM.bottomZ);
      expect(z + PIN_DRUM.pinHeight).toBeLessThan(PIN_DRUM.topZ);
    }
  });
});

describe('소네리 랙과 시각 타종', () => {
  it('그랑 소네리는 24시간 × 4쿼터 전수에서 시 타격 수 == 시 스네일 값이다', () => {
    for (let h = 0; h < 24; h += 1) for (const m of [0, 15, 30, 45]) {
      const { run } = sonnerieRun(oracleSequences(h, m, 'grande', false))!;
      expect(run.hour, `${h}:${m}`).toBe(h % 12 === 0 ? 12 : h % 12);
      // 같은 시각에 시 스네일이 읽는 값과 일치한다(랙은 리피터와 공유한다).
      expect(readRepeaterSnails(evalAt(h, m)).hour, `${h}:${m} 스네일`).toBe(run.hour);
    }
  });

  it('드럼은 그 쿼터의 멜로디만큼만 돌고, 쁘띠 소네리는 정시에만 시각 타종을 한다', () => {
    for (const [m, q] of [[15, 1], [30, 2], [45, 3], [0, 4]] as const) {
      const { run, quarter } = sonnerieRun(oracleSequences(7, m, 'petite', false))!;
      expect(quarter).toBe(q);
      expect(run).toEqual({ drum: drumSecondsFor(q), hour: q === 4 ? 7 : 0, quarter: 0, minute: 0 });
    }
    expect(sonnerieRun([])).toBeNull();
  });

  it('공유 시 랙이 낙하 → 타격마다 한 톱니 회수 → 완전 복귀한다', () => {
    const stepsAt = (t: number): number => readSharedHourRackSteps(evalAt(5, 0, strikeGraphState(driveAt(5, 0, t), 'grande')));
    const melody = drumSecondsFor(4);
    // 멜로디가 도는 동안 랙은 5톱니를 그대로 물고 있다.
    expect(stepsAt(0.25)).toBe(5);
    expect(stepsAt(melody)).toBe(5);
    for (let k = 1; k <= 5; k += 1) expect(stepsAt(melody + k * STEP_SECONDS.hour), `k=${k}`).toBe(5 - k);
  });

  it('시 캠은 개더링 팔레트와 한 축으로 돈다(타격 1회 = 한 갈래)', () => {
    for (let k = 1; k <= 4; k += 1) {
      const out = evalAt(4, 0, strikeGraphState(driveAt(4, 0, drumSecondsFor(4) + k * STEP_SECONDS.hour), 'grande'));
      expect(out.get(STRIKE_IDS.hour)).toBeCloseTo((PALLET_TURN.hour * TWO_PI * k) / PALLET_ARMS.hour, 6);
      expect(out.get(REP_IDS.hourPallet)).toBeCloseTo(out.get(STRIKE_IDS.hour)!, 12);
      expect(works.cams.hour.rotation.z).toBeCloseTo(repeater.hourPallet.rotation.z, 12);
    }
  });
});

describe('원심 거버너', () => {
  it('트레인이 도는 동안에만 웨이트가 벌어진다', () => {
    const end = lengthAt(9, 0);
    expect(governorLevel(driveAt(9, 0, 0))).toBe(0);
    expect(governorLevel(driveAt(9, 0, end / 2))).toBeCloseTo(1, 6);
    expect(governorLevel(driveAt(9, 0, end + 1))).toBe(0);
  });

  it('드럼이 돌든 시 축이 돌든 배럴과 거버너는 같은 빠르기로 돌고, 다 치면 선다', () => {
    expect(FLY_RATIO).toBeCloseTo(80, 12);
    const at = (t: number): { drum: number; barrel: number; governor: number } => {
      const out = evalAt(9, 0, strikeGraphState(driveAt(9, 0, t), 'grande'));
      return { drum: out.get(STRIKE_IDS.drum)!, barrel: out.get(SON_IDS.barrelWheel)!, governor: out.get(SON_IDS.governor)! };
    };
    const melody = drumSecondsFor(4);
    const [a, b, c, d] = [1, 5, melody + 1, melody + 5].map(at);
    expect(a.drum - b.drum).toBeCloseTo((TWO_PI * 4) / DRUM_SECONDS, 9);
    expect(d.drum).toBeCloseTo(c.drum, 12);
    for (const key of ['barrel', 'governor'] as const) expect(d[key] - c[key], key).toBeCloseTo(b[key] - a[key], 6);
    expect(Math.abs((b.governor - a.governor) / (b.barrel - a.barrel))).toBeCloseTo((28 / 8) * (24 / 8) * FLY_RATIO, 6);
    const end = lengthAt(9, 0);
    expect(at(end + 5)).toEqual(at(end + 1));
  });

  it('웨이트 각도가 정지에서 접힘, 전속에서 벌어짐이다', () => {
    const angleAt = (t: number): number => {
      evalAt(9, 15, strikeGraphState(driveAt(9, 15, t), 'grande'));
      return sonnerie.governorWeights[0].rotation.z;
    };
    expect(angleAt(0)).toBeCloseTo(GOVERNOR_FOLD, 12);
    expect(angleAt(lengthAt(9, 15) / 2)).toBeCloseTo(0, 6);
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
      const out = evalAt(9, 0, strikeGraphState(restingStrikeDrive(), mode));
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
    ['flyDriveWheel', discPoints(SON_POS.flyDrive, (SON_TEETH.flyDriveWheel * FLY_MODULE) / 2 + 0.2), SON_Z.flyDrive],
    ['flyWheel', discPoints(SON_POS.fly, (SON_TEETH.flyWheel * FLY_MODULE) / 2 + 0.2), SON_Z.fly],
    ['governor', discPoints(SON_POS.governor, GOVERNOR_SWEEP_RADIUS), SON_Z.governor],
    ['modeCam', discPoints(SON_POS.modeCam, MODE_CAM_RADIUS), SON_Z.mode],
    ['quarterTrip', leverPoints(SON_POS.quarterTrip, REP_POS.quarterArbor, QUARTER_TRIP_ARM), SON_SLICE.s7],
    ['rackHook', leverPoints(SON_POS.rackHook, REP_POS.hourRack, RACK_HOOK_ARM), SON_SLICE.s7],
    ['modeLever', leverPoints(SON_POS.modeLever, SON_POS.modeCam, MODE_LEVER_ARM), SON_Z.mode],
  ];

  it('왼쪽 묶음은 타격 브릿지 윗면 -1.7과 다이얼 밑 사이에, 야간 캠은 그 위에 든다', () => {
    const { nightLever, nightCam, nightWheel, ...left } = SON_Z;
    expect(nightCam - nightLever).toBeGreaterThan(SON_THICKNESS);
    expect(nightLever - SON_THICKNESS / 2).toBeGreaterThan(REP_SLICE.s8 + SON_THICKNESS / 2);
    expect(nightWheel + SON_THICKNESS / 2).toBeLessThan(FRONT_PLATE_INNER_Z);
    for (const z of Object.values(left)) {
      expect(z - SON_THICKNESS / 2).toBeGreaterThan(-1.7);
      expect(z + SON_THICKNESS / 2).toBeLessThan(DISC_BOTTOM);
    }
    for (const z of Object.values(SON_SLICE)) expect(z + SON_THICKNESS / 2).toBeLessThan(11.9);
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
      ['flyDrivePinion', SON_POS.flyDrive, (SON_TEETH.flyDrivePinion * SON_MODULE) / 2 + 0.25, SON_Z.intermediate],
    ];
    const meshed = new Set(['barrelWheel|intermediatePinion', 'intermediateWheel|flyDrivePinion']);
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
    expect(d(SON_POS.intermediate, SON_POS.flyDrive)).toBeCloseTo(
      ((SON_TEETH.intermediateWheel + SON_TEETH.flyDrivePinion) * SON_MODULE) / 2, 12,
    );
    expect(d(REP_POS.hourSnail, SON_POS.night)).toBeCloseTo(((SON_TEETH.nightPinion + SON_TEETH.nightWheel) * NIGHT_MODULE) / 2, 12);
    // 6잎 피니언 두 짝은 잎 밑동이 닿지 않게 0.03 벌려 물린다.
    expect(d(SON_POS.flyDrive, SON_POS.fly)).toBeCloseTo(
      ((SON_TEETH.flyDriveWheel + SON_TEETH.flyPinion) * FLY_MODULE) / 2 + 0.03, 12,
    );
    expect(d(SON_POS.fly, SON_POS.governor)).toBeCloseTo(
      ((SON_TEETH.flyWheel + SON_TEETH.governorPinion) * FLY_MODULE) / 2 + 0.03, 12,
    );
  });

  it('부품 14개가 그룹 G로 등록되고 조립에 합류한다', () => {
    expect(sonnerie.parts).toHaveLength(14);
    for (const p of sonnerie.parts) expect(p.groupId).toBe('G');
    const movement = createMovement(mats);
    const ids = new Set(movement.parts.map((p) => p.id));
    expect(ids.size).toBe(movement.parts.length);
    for (const id of ['sonneriePinDrum', 'sonnerieGovernor', 'sonnerieModeLever', 'sonnerieModeCam', 'sonnerieNightCam',
      'sonnerieNightLever', 'sonnerieQuarterTrip', 'sonnerieRackHook']) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  it('발동 전에는 기구 전체가 쉰다', () => {
    const out = evalAt(9, 0);
    for (const id of [SON_IDS.barrelWheel, SON_IDS.quarterTrip, SON_IDS.rackHook, STRIKE_IDS.drum, STRIKE_IDS.hour]) {
      expect(Math.abs(out.get(id)!), id).toBe(0);
    }
    expect(readSharedHourRackSteps(out)).toBe(0);
  });
});
