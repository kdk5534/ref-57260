// 라트라팡트 크로노그래프 기구(클러치·하트캠·결합 캠·역행 스네일·카운터)의 배치와 작동 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { Chronograph } from '../src/core/chronograph';
import { meshedAngle } from '../src/movement/graph';
import {
  buildChronographWorks, buildChronographGraph, ChronoMechanismDriver, chronoGraphState, clutchSlipNeeded, readChronograph,
  CHRONO_IDS, type ChronoReadout,
} from '../src/movement/modules/chronograph';
import {
  BRAKE_LEVER, BRAKE_PAD, BRAKE_PAD_RADIUS, CHRONO_DRIVE_MODULE, CHRONO_MODULE, CHRONO_POS, CHRONO_SLICE, CHRONO_SPLIT_MODULE, CHRONO_TEETH,
  CLAMP_ARM, CLAMP_LEFT_LEVER, CLAMP_RIGHT_LEVER, CLUTCH_LEVER, COLUMNS, COLUMN_PHASE, COLUMN_WHEEL_POS, CONTACT_GAP, COUPLING, DEG, HAMMER_LEVER, HEART_MAX_R,
  HEART_MIN_R, HEART_SEAT, HOUR_DRIVE, ISOLATOR_LEVER, LEVER_SPRINGS, MINUTE_DRIVE, RETRO_MAIN_START_DEG, RETRO_SPAN_DEG,
  RETRO_SPLIT_START_DEG, RETRO_SWEEP, ROLLER_SEAT, beakLoop, columnLeverAngle, hammerFace, heartCamProfile, heartPushed, leverSpringAngle,
  retroLeverAngle, rollerLeverAngle, starSteps, wrap2pi, wrapPi, type CounterKey,
} from '../src/movement/modules/chronoLayout';
import { direction, distance, turn, type Pt } from '../src/movement/modules/planarContact';
import { ASSUMED as A } from './energy/budget';

const mats = createMaterials();
const TWO_PI = Math.PI * 2;
const P = CHRONO_POS;
const T = CHRONO_TEETH;

/** 시험대: 4번 휠을 크로노와 같은 시간만큼 흘리며 조작한다. */
class Bench {
  readonly chrono = new Chronograph();
  readonly driver = new ChronoMechanismDriver();
  private readonly graph = buildChronographGraph(buildChronographWorks(mats));
  private now = 0;
  out: ReadonlyMap<string, number> = new Map();

  constructor() {
    this.run(0.4);
  }

  run(seconds: number, dt = 0.02): this {
    const steps = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < steps; i += 1) {
      this.now += seconds / steps;
      this.chrono.tick(seconds / steps);
      this.out = this.graph.evaluate(this.now * 1000, chronoGraphState(this.driver.sample(this.chrono, this.now)));
    }
    return this;
  }

  at(key: keyof typeof CHRONO_IDS): number {
    return this.out.get(CHRONO_IDS[key])!;
  }

  get hands(): ChronoReadout {
    return readChronograph(this.out);
  }
}
/** 두 각의 차이(mod 2π). */
const gap = (a: number, b: number): number => Math.abs(wrapPi(a - b));

describe('배치', () => {
  const pitch = (teeth: number, module: number = CHRONO_MODULE): number => (teeth * module) / 2;

  it('물리는 두 휠의 축간거리가 피치 반지름의 합이다', () => {
    const meshes: Array<[Pt, Pt, number, number, number?]> = [
      [P.fourthArbor, P.transmissionA, T.driveWheel, T.transmissionPinion, CHRONO_DRIVE_MODULE],
      [P.transmissionA, P.transmissionC, T.transmission, T.transmission], [P.transmissionC, P.transmissionD, T.transmission, T.transmission],
      [P.transmissionD, P.drivingWheel, T.transmission, T.drivingWheel], [P.drivingWheel, P.clutchWheel, T.drivingWheel, T.clutch],
      [P.clutchWheel, P.chronoCenter, T.clutch, T.chronoCenter], [P.chronoCenter, P.minuteIdler, T.chronoCenter, T.minuteIdler],
      [P.mainRack, P.mainPinion, T.retroSector, T.retroPinion], [P.splitRack, P.splitPinion, T.retroSector, T.retroPinion],
    ];
    for (const [a, b, z1, z2, module] of meshes) expect(distance(a, b)).toBeCloseTo(pitch(z1, module) + pitch(z2, module), 9);
  });

  it('시간당 20회전인 4번 휠에서 크로노 센터 휠의 1분/회전이 나온다', () => {
    expect((20 * T.driveWheel * T.transmission) / T.transmissionPinion / T.chronoCenter).toBe(60);
  });

  it('여섯 층이 트레인 브릿지와 뒤 플레이트 사이에 들어간다', () => {
    const zs = Object.values(CHRONO_SLICE);
    expect(new Set(zs).size).toBe(6);
    for (const z of zs) {
      expect(z).toBeLessThan(-11.5);
      expect(z).toBeGreaterThan(-13.2 + 0.11);
    }
  });

  it('레버 발 기둥이 가장 안쪽 차임 공(반지름 28.4) 안쪽에 있다', () => {
    for (const l of [CLUTCH_LEVER, BRAKE_LEVER, CLAMP_LEFT_LEVER, CLAMP_RIGHT_LEVER, ISOLATOR_LEVER, HAMMER_LEVER]) {
      expect(Math.hypot(...l.post) + 0.4).toBeLessThan(28);
    }
  });

  it('무브먼트에 크로노 부품 58개가 그룹 F로 들어간다', () => {
    const movement = createMovement(mats);
    expect(movement.chronoWorks.parts).toHaveLength(58);
    expect(new Set(movement.chronoWorks.parts.map((p) => p.id))).toEqual(new Set(Object.values(CHRONO_IDS)));
    for (const p of movement.chronoWorks.parts) expect(p.groupId).toBe('F');
    // 부품 28개이던 크로노그래프를 실제로 맞닿아 움직이는 42개로 다시 짜(Q9e) 355에서 369, 타격 트레인과 잠금·셀렉터를 더해(Q9f) 410, 알람 드럼까지 421, 알람 차동까지 430, 다시 짠 달력으로 437, 시 스타 점퍼 스프링까지 438, 푸셔에서 컬럼 휠까지 잇는 레버·폴·점퍼 16개와 스템 코크로 455가 됐다. 알람 켬/끔 점퍼와 케이스의 켬/끔 셀렉터까지 457이다.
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
    expect(new Set(movement.parts.map((p) => p.id)).size).toBe(movement.parts.length);
  });
});

describe('컬럼 휠을 타는 레버', () => {
  it('부리가 골에서는 떨어지고 기둥에서는 밀려 올라, 클러치와 브레이크가 번갈아 물린다', () => {
    const b = new Bench();
    const padGap = (): number => distance(turn(BRAKE_PAD, b.at('brake') + BRAKE_LEVER.limit!, BRAKE_LEVER.pivot), P.chronoCenter)
      - (T.chronoCenter * CHRONO_MODULE) / 2 - CHRONO_MODULE - BRAKE_PAD_RADIUS;
    /** 클러치 휠과 센터 휠의 축이 물린 자리보다 벌어진 거리. */
    const spread = (): number => distance(turn(P.clutchWheel, b.at('clutchCarrier'), P.drivingWheel), P.chronoCenter)
      - distance(P.clutchWheel, P.chronoCenter);
    expect(padGap()).toBeCloseTo(CONTACT_GAP, 3);
    expect(spread()).toBeGreaterThan(2 * CHRONO_MODULE); // 이끝끼리도 닿지 않는다.
    b.chrono.press();
    let both = 0;
    for (let i = 0; i < 20; i += 1) {
      b.run(0.01, 0.01);
      if (padGap() < 0.02 && spread() < 0.1) both += 1;
    }
    expect(both).toBe(0);
    expect(padGap()).toBeGreaterThan(0.3);
    expect(spread()).toBeLessThan(0.01);
    b.chrono.press();
    b.run(0.4);
    expect(padGap()).toBeCloseTo(CONTACT_GAP, 3);
    expect(spread()).toBeGreaterThan(2 * CHRONO_MODULE);
  });

  it('스플릿을 걸면 두 집게의 안쪽 모서리가 스플릿 휠의 이끝에 함께 닿는다', () => {
    const tip = (T.splitWheel * CHRONO_SPLIT_MODULE) / 2 + CHRONO_SPLIT_MODULE;
    const b = new Bench();
    /** 집게 모서리에서 스플릿 휠 이끝까지의 틈. */
    const edges = (): number[] => ([['clampLeft', CLAMP_LEFT_LEVER, 1], ['clampRight', CLAMP_RIGHT_LEVER, -1]] as const).map(([key, l, side]) => (
      side * (turn(P.chronoCenter, -b.at(key), l.pivot)[0] + side * (CLAMP_ARM.x - CLAMP_ARM.width / 2)) - tip));
    for (const e of edges()) expect(e).toBeGreaterThan(0.05);
    b.chrono.press();
    b.chrono.split();
    b.run(0.4);
    for (const e of edges()) {
      expect(e).toBeGreaterThan(0);
      expect(e).toBeLessThan(0.02);
    }
  });

  it('기둥이 부리를 들어 올릴 때 물려 걸리지 않을 만큼 비탈이 완만하다', () => {
    for (const l of [CLUTCH_LEVER, BRAKE_LEVER, CLAMP_LEFT_LEVER, CLAMP_RIGHT_LEVER, ISOLATOR_LEVER, HAMMER_LEVER]) {
      const reach = distance(l.pivot, beakLoop(l)[0]);
      const step = 0.25 * DEG;
      let last = Math.abs(columnLeverAngle(l, COLUMN_PHASE[l.column]));
      const { pillars, spin } = COLUMNS[l.column];
      for (let a = step; a <= TWO_PI / pillars; a += step) {
        const next = Math.abs(columnLeverAngle(l, COLUMN_PHASE[l.column] + spin * a));
        // 기둥 모서리가 지난 거리에 견준 부리의 높이. 이 비의 역수가 마찰 계수보다 넉넉히 커야 밀린다.
        const rise = ((last - next) * reach) / (step * 2.5);
        expect(rise * A.polished * 1.2).toBeLessThan(1);
        last = next;
      }
      expect(distance(COLUMN_WHEEL_POS[l.column], beakLoop(l)[0])).toBeGreaterThan(2.555);
    }
  });

  it('판스프링은 저마다 레버를 골 쪽으로 민다', () => {
    const drops = {
      clutch: 0.05, brake: -0.1, clampLeft: -0.02, clampRight: 0.015, isolator: 0.15, hammer: 0.15, mainRack: 0.05, splitRack: 0.05,
    };
    for (const [key, s] of Object.entries(LEVER_SPRINGS) as [keyof typeof drops, (typeof LEVER_SPRINGS)[keyof typeof drops]][]) {
      const at = leverSpringAngle(s, 0);
      // 팔의 중심선이 날의 어느 쪽에 있는지: 날은 그쪽으로 펴진다.
      const mid = s.arm[0].map((v, i) => (v + s.arm[1][i]) / 2) as unknown as Pt;
      const tip: Pt = [s.foot[0] + s.length * Math.cos(at), s.foot[1] + s.length * Math.sin(at)];
      const normal = direction(s.arm[0], s.arm[1]) + Math.PI / 2;
      const away = (tip[0] - mid[0]) * Math.cos(normal) + (tip[1] - mid[1]) * Math.sin(normal) > 0 ? normal + Math.PI : normal;
      const side = Math.sign(Math.sin(away - at));
      expect(Math.sign(leverSpringAngle(s, drops[key]) - at), key).toBe(side);
    }
  });
});

describe('클러치', () => {
  it('물려 있는 내내 4번 휠에서 온 회전이 미끄럼 없이 센터 휠을 돌린다', () => {
    const b = new Bench();
    b.chrono.press();
    b.run(1);
    const slip = b.driver.current.coupling.slip;
    const start = b.at('chronoCenter');
    for (let i = 0; i < 90; i += 1) {
      b.run(1.37, 0.1);
      expect(b.driver.current.coupling.slip).toBeCloseTo(slip, 9);
      expect(clutchSlipNeeded(b.at('transmissionA'), b.at('clutchCarrier'), b.at('chronoCenter'))).toBeCloseTo(0, 9);
      // 클러치 휠의 이가 센터 휠의 이 사이에 있다.
      const meshed = meshedAngle(b.at('chronoCenter'), T.chronoCenter, T.clutch, direction(P.chronoCenter, P.clutchWheel));
      const off = ((b.at('clutchWheel') + b.at('clutchCarrier') - meshed) * T.clutch) / TWO_PI;
      expect(Math.abs(off - Math.round(off))).toBeLessThan(0.02);
    }
    expect(b.at('chronoCenter') - start).toBeCloseTo(-(90 * 1.37 * TWO_PI) / 60, 6);
  });

  it('정지해 있으면 초 트레인은 클러치 휠을 헛돌리고 센터 휠은 선다', () => {
    const b = new Bench();
    b.chrono.press();
    b.run(12.3);
    b.chrono.press();
    b.run(0.4);
    const { slip } = b.driver.current.coupling;
    const [center, clutch] = [b.at('chronoCenter'), b.at('clutchWheel')];
    b.run(20);
    expect(b.at('chronoCenter')).toBe(center);
    expect(b.driver.current.coupling.slip).toBe(slip);
    expect(Math.abs(b.at('clutchWheel') - clutch)).toBeCloseTo((TWO_PI * 20 * T.transmission) / 60 / T.clutch, 6);
  });
});

describe('더블 역행 초침', () => {
  it('스네일이 레버를 고르게 밀어 올리고 60초에 떨어뜨린다', () => {
    for (let i = 0; i <= 59; i += 1) expect(retroLeverAngle(i / 60)).toBeCloseTo((-RETRO_SWEEP * i) / 60, 9);
    expect(retroLeverAngle(1)).toBeCloseTo(0, 9);
    expect(retroLeverAngle(1 - 0.05 / 60)).toBeLessThan(-0.5 * RETRO_SWEEP);
    expect((RETRO_SWEEP * T.retroSector) / T.retroPinion).toBeCloseTo(RETRO_SPAN_DEG * DEG, 12);
  });

  it('바늘 둘이 저마다의 부채꼴에서 경과 초를 가리킨다', () => {
    const b = new Bench();
    b.chrono.press();
    for (let i = 0; i < 12; i += 1) {
      b.run(9.7, 0.1);
      const swept = ((b.chrono.elapsedSeconds % 60) / 60) * RETRO_SPAN_DEG;
      // 푸셔를 누르고 클러치가 물릴 때까지 늦은 만큼(0.1초쯤)만 뒤진다.
      expect(b.hands.secondRad).toBeCloseTo(-(RETRO_MAIN_START_DEG + swept) * DEG, 2);
      expect(b.hands.splitRad).toBeCloseTo(-(RETRO_SPLIT_START_DEG + swept) * DEG, 2);
    }
  });
});

describe('스플릿', () => {
  it('집게가 무는 동안 스플릿 바늘이 서고, 롤러는 결합 캠에서 완전히 떨어진다', () => {
    const b = new Bench();
    b.chrono.press();
    b.run(17.3);
    b.chrono.split();
    b.run(0.4);
    const held = b.hands.splitRad;
    expect(held).toBeCloseTo(-(RETRO_SPLIT_START_DEG + (17.3 / 60) * RETRO_SPAN_DEG) * DEG, 2);
    for (let i = 0; i < 30; i += 1) {
      b.run(3.1, 0.1);
      expect(b.hands.splitRad).toBe(held);
      const roller = turn(ROLLER_SEAT, b.at('splitRoller'), COUPLING.pivot);
      expect(Math.hypot(...roller) - COUPLING.roller).toBeGreaterThan(COUPLING.high);
    }
  });

  it('스플릿 휠이 어느 각에 서 있어도 아이솔레이터가 롤러를 들어 올린다', () => {
    for (let i = 0; i < 15; i += 1) {
      const b = new Bench();
      b.chrono.press();
      b.run(10 + i * 0.37);
      b.chrono.split();
      b.run(0.4);
      expect(rollerLeverAngle(5.9, 0)).toBeLessThan(b.at('splitRoller'));
    }
  });

  it('풀면 롤러가 나선을 내려가 앞으로만 따라잡고, 홈에 앉아 함께 돈다', () => {
    let last = rollerLeverAngle(0.2, 0);
    for (let lag = 0.4; lag < 6; lag += 0.2) {
      const lever = rollerLeverAngle(lag, 0);
      expect(lever).toBeGreaterThan(last);
      last = lever;
    }
    expect(rollerLeverAngle(0, 0)).toBeCloseTo(0, 6);
    for (const wait of [2, 25, 58, 61, 130]) {
      const b = new Bench();
      b.chrono.press();
      b.run(8);
      b.chrono.split();
      b.run(wait, 0.1);
      b.chrono.split();
      let split = b.at('splitWheel');
      for (let i = 0; i < 25; i += 1) {
        b.run(0.02);
        expect(b.at('splitWheel')).toBeLessThanOrEqual(split + 1e-9);
        split = b.at('splitWheel');
      }
      expect(gap(split, b.at('chronoCenter'))).toBeLessThan(1e-9);
      expect(b.at('splitRoller')).toBeCloseTo(0, 6);
    }
  });
});

describe('분·시 카운터', () => {
  it('핑거가 한 바퀴에 스타를 정확히 한 칸 넘긴다', () => {
    for (const d of [MINUTE_DRIVE, HOUR_DRIVE]) {
      for (let n = 0; n < 5; n += 1) expect(starSteps(d, n)).toBe(n);
      let last = 0;
      for (let u = 0; u <= 1; u += 0.001) {
        const steps = starSteps(d, u);
        expect(steps).toBeGreaterThanOrEqual(last);
        last = steps;
      }
      // 한 바퀴의 마지막 5% 안에서 넘어간다.
      expect(starSteps(d, 0.95)).toBe(0);
    }
  });

  it('바늘이 60초마다 한 칸, 60분마다 한 칸 앞으로 간다', () => {
    const b = new Bench();
    b.chrono.press();
    for (const [until, minutes, hours] of [[30, 0, 0], [61, 1, 0], [1230, 20, 0], [3602, 60, 1], [7230, 120, 2]] as const) {
      b.run(until - b.chrono.elapsedSeconds, 0.5);
      expect(b.hands.minuteRad).toBeCloseTo((-TWO_PI * minutes) / 60, 6);
      expect(b.hands.hourRad).toBeCloseTo((-TWO_PI * hours) / 12, 6);
    }
  });
});

describe('귀령', () => {
  const RADII = [HEART_MIN_R, HEART_MAX_R];

  it('하트캠은 0점에서 가장 낮고 양쪽으로 고르게 높아진다', () => {
    expect(heartCamProfile(0)).toBe(RADII[0]);
    expect(heartCamProfile(Math.PI)).toBeCloseTo(RADII[1], 12);
    for (let i = 1; i < 40; i += 1) {
      const phi = (i / 40) * Math.PI;
      expect(heartCamProfile(phi)).toBeCloseTo(heartCamProfile(-phi), 12);
      expect(heartCamProfile(phi)).toBeGreaterThan(heartCamProfile(phi - 0.05));
    }
  });

  it('해머가 다 내려오면 어느 각에서든 가까운 쪽으로 돌아 0점에 선다', () => {
    for (const key of ['center', 'minute', 'hour'] as CounterKey[]) {
      for (let i = 0; i < 48; i += 1) {
        const from = -7 * TWO_PI + ((i + 0.5) / 48) * TWO_PI;
        const to = heartPushed(key, from, HAMMER_LEVER.limit!);
        expect(gap(to, 0)).toBeLessThan(0.02);
        expect(Math.abs(to - from)).toBeLessThan(Math.PI + 0.02);
      }
      // 올라가 있을 때는 하트캠이 아래로 자유롭게 돈다.
      expect(heartPushed(key, 3.1, 0.002)).toBe(3.1);
      expect(distance(hammerFace(key).point, P[({ center: 'chronoCenter', minute: 'minuteCounter', hour: 'hourCounter' } as const)[key]]))
        .toBeCloseTo(HEART_SEAT + CONTACT_GAP, 9);
    }
  });

  it('정지한 뒤 천천히 눌러도 이어 눌러도 네 바늘이 모두 0으로 돌아가고, 스타는 제 골에 남는다', () => {
    for (const elapsed of [7, 31, 59, 1433.6, 3599.5, 9000]) {
      for (const settled of [true, false]) {
        const b = new Bench();
        b.chrono.press();
        b.run(elapsed, 0.5);
        b.chrono.press();
        if (settled) b.run(0.4);
        b.chrono.press();
        b.run(0.6);
        expect(b.hands.secondRad).toBeCloseTo(-RETRO_MAIN_START_DEG * DEG, 6);
        expect(b.hands.splitRad).toBeCloseTo(-RETRO_SPLIT_START_DEG * DEG, 6);
        expect(gap(b.hands.minuteRad, 0)).toBeLessThan(1e-6);
        expect(gap(b.hands.hourRad, 0)).toBeLessThan(1e-6);
        for (const [key, d] of [['minuteStar', MINUTE_DRIVE], ['hourStar', HOUR_DRIVE]] as const) {
          const steps = (b.at(key) * d.teeth) / TWO_PI;
          expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
        }
        // 해머는 다음에 시작할 때까지 하트캠을 0점에 붙들고 있다.
        expect(columnLeverAngle(HAMMER_LEVER, b.driver.current.columns[2])).toBeCloseTo(HAMMER_LEVER.limit!, 3);
      }
    }
  });
});

describe('역행 랙의 랩어라운드', () => {
  it('한 시간을 넘게 재도 스네일 각의 나머지만 읽는다', () => {
    const u = wrap2pi(-(3723.4 / 60) * TWO_PI) / TWO_PI;
    expect(retroLeverAngle(3723.4 / 60)).toBeCloseTo(-RETRO_SWEEP * (1 - u), 9);
  });
});

it('부품마다 원점이 제 축 위에 있다', () => {
  const works = buildChronographWorks(mats);
  works.group.updateMatrixWorld(true);
  const at = (key: keyof typeof CHRONO_IDS): Pt => {
    const p = new THREE.Vector3().setFromMatrixPosition(works.objects[key].matrixWorld);
    return [p.x, p.y];
  };
  for (const key of ['chronoCenter', 'secondsHeart', 'mainSnail', 'splitCam', 'splitWheel', 'splitSnail', 'isolatorRing'] as const) {
    expect(distance(at(key), P.chronoCenter)).toBeLessThan(1e-9);
  }
  expect(distance(at('clutchWheel'), P.clutchWheel)).toBeLessThan(1e-9);
});
