// 크로노그래프의 판스프링이 저마다 맡은 일을 해낼 만큼 세고, 초 트레인이 견딜 만큼 약한지 실물 치수로 계산하는 테스트
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MOVEMENT_BARREL_TURNS, MOVEMENT_MAX_HOURS } from '../src/core/timeEngine';
import {
  BRAKE_LEVER, BRAKE_PAD, CHRONO_MODULE, CHRONO_POS, CHRONO_TEETH, CHRONO_THICKNESS, COUPLING, DEG, HAMMER_LEVER, HAMMER_PIVOT, HEART_MAX_R,
  HEART_MIN_R, HOUR_DRIVE, ISOLATOR_SEAT, LEVER_SPRINGS, MINUTE_DRIVE, RETRO_SWEEP, ROLLER_SPRING, heartCamProfile, heartPushed, jumperLift,
  leverSpringAngle, ringAngle, rollerLeverAngle, snapLead, starSteps, type CounterKey, type LeverSpring, type StarDrive,
} from '../src/movement/modules/chronoLayout';
import { distance } from '../src/movement/modules/planarContact';
import { ASSUMED as A, bladeStrain, bladeTorque, springTorque } from './energy/budget';

const TWO_PI = Math.PI * 2;
/** 마찰로 끼운 카운터 스타가 아버에서 미끄러지기 시작하는 토크(N·mm). 끼움의 조임으로 맞추는 값이다. */
const SLIP = { minute: 0.0135, hour: 0.0015 } as const;

/** 레버가 lever에 있을 때 스프링이 레버를 돌리는 토크(N·mm). home은 스프링이 가장 펴진 레버 각이다. */
function leverTorque(s: LeverSpring, lever: number, home: number, thickness = CHRONO_THICKNESS): number {
  const h = 1e-3;
  const slope = Math.abs(leverSpringAngle(s, lever + h) - leverSpringAngle(s, lever - h)) / (2 * h);
  const bent = Math.abs(leverSpringAngle(s, lever) - leverSpringAngle(s, home));
  return bladeTorque({ ...s, thickness }, bent + A.preload) * slope;
}
/** 골에서 off(rad)만큼 넘어간 스타를 점퍼가 되돌리는 토크. */
function jumperTorque(d: StarDrive, off: number): number {
  const h = TWO_PI / d.teeth / 400;
  const slope = Math.abs(jumperLift(d, off + h) - jumperLift(d, off - h)) / (2 * h);
  return bladeTorque({ ...d.jumper, thickness: CHRONO_THICKNESS }, Math.abs(jumperLift(d, off)) + A.preload) * slope;
}
/** 스타를 골에서 넘기는 데 드는 가장 큰 토크. */
const hold = (d: StarDrive): number => (
  Math.max(...Array.from({ length: 49 }, (_, i) => jumperTorque(d, ((i + 1) / 100) * (TWO_PI / d.teeth)))));
/** 핑거가 스타를 넘기는 동안 핑거 축에 걸리는 가장 큰 토크(이와 핑거의 마찰 포함). */
function advance(d: StarDrive): number {
  const h = 2e-4;
  const pushed = (lead: number): number => ((starSteps(d, (lead - d.parked) / TWO_PI) + 1) * TWO_PI) / d.teeth;
  let most = 0;
  for (let lead = -20 * DEG; lead < snapLead(d) - 2 * h; lead += 0.002) {
    const ratio = (pushed(lead + h) - pushed(lead - h)) / (2 * h);
    if (pushed(lead) > 1e-6) most = Math.max(most, jumperTorque(d, pushed(lead)) * ratio);
  }
  return most / A.sliding;
}
/** 해머가 arbor에 서 있는 하트캠을 눌러 그 아버를 돌리는 토크. */
function hammerTorque(key: CounterKey, arbor: number): number {
  const limit = HAMMER_LEVER.limit!;
  let down = 0;
  while (down < limit && heartPushed(key, arbor, down + 0.001) === arbor) down += 0.001;
  const axis = { center: CHRONO_POS.chronoCenter, minute: CHRONO_POS.minuteCounter, hour: CHRONO_POS.hourCounter }[key];
  const force = leverTorque(LEVER_SPRINGS.hammer, down, limit) / distance(HAMMER_PIVOT, axis);
  // 나선의 비탈이 팔이 되고, 윤활한 연마면의 마찰이 그만큼을 덜어 낸다.
  return force * ((HEART_MAX_R - HEART_MIN_R) / Math.PI - A.polished * heartCamProfile(arbor));
}
const weakest = (key: CounterKey): number => Math.min(...[0.2, 1, 2, 2.6, 3.1].map((phi) => hammerTorque(key, phi)));

const brakeFriction = (() => {
  const { limit, pivot } = BRAKE_LEVER;
  const normal = leverTorque(LEVER_SPRINGS.brake, -limit!, -limit!) / distance(BRAKE_PAD, pivot);
  return normal * A.friction * ((CHRONO_TEETH.chronoCenter * CHRONO_MODULE) / 2 + CHRONO_MODULE);
})();
/** 역행 레버 하나가 스네일을 되돌리려는 토크(센터 아버 환산). */
const retroLoad = (leverTorque(LEVER_SPRINGS.mainRack, -RETRO_SWEEP, 0) * RETRO_SWEEP) / TWO_PI;

describe('초 트레인이 지는 부하', () => {
  it('분·시 카운터를 함께 넘기는 순간에도 태엽이 거의 풀린 케이지 토크의 40%를 넘지 않는다', () => {
    const movement = createMovement(createMaterials());
    const barrels = movement.movementBarrels.reduce((sum, b) => sum + springTorque(b.mainspring, 0), 0) * A.coil;
    const cage = (barrels * A.mesh ** 4 * MOVEMENT_BARREL_TURNS) / (MOVEMENT_MAX_HOURS * 60);
    // 시 카운터의 몫은 분 스타를 거쳐 센터로 오면서 핑거의 비만큼 줄어든다.
    const minute = advance(MINUTE_DRIVE);
    const both = minute * (1 + advance(HOUR_DRIVE) / hold(MINUTE_DRIVE)) + 2 * retroLoad;
    expect(minute / A.mesh ** 6).toBeLessThan(cage * 0.25);
    expect(both / A.mesh ** 6).toBeLessThan(cage * 0.4);
  });
});

describe('마찰로 끼운 스타', () => {
  it('시 카운터를 넘길 때는 미끄러지지 않고, 귀령할 때는 점퍼가 스타를 붙든 채 미끄러진다', () => {
    expect(SLIP.minute).toBeGreaterThan(advance(HOUR_DRIVE) * 1.1);
    expect(SLIP.minute).toBeLessThan(hold(MINUTE_DRIVE) / 1.25);
    expect(SLIP.hour).toBeLessThan(hold(HOUR_DRIVE) / 1.25);
  });
});

describe('리셋 해머', () => {
  it('하트캠의 비탈이 마찰로 멈춰 서지 않을 만큼 가파르다', () => {
    expect((HEART_MAX_R - HEART_MIN_R) / Math.PI).toBeGreaterThan(A.polished * HEART_MAX_R * 1.3);
  });

  it('가장 먼 각에서도 브레이크와 카운터의 마찰, 도중에 넘기는 스타까지 이긴다', () => {
    const minuteStep = advance(MINUTE_DRIVE);
    expect(weakest('center')).toBeGreaterThan(1.3 * (brakeFriction + minuteStep * (1 + SLIP.minute / hold(MINUTE_DRIVE)) + 2 * retroLoad));
    expect(weakest('minute')).toBeGreaterThan(1.3 * (SLIP.minute + advance(HOUR_DRIVE)));
    expect(weakest('hour')).toBeGreaterThan(1.3 * SLIP.hour);
  });
});

describe('정지와 스플릿', () => {
  it('브레이크의 마찰이 역행 스프링 둘이 센터 휠을 되돌리려는 힘을 이긴다', () => {
    expect(brakeFriction).toBeGreaterThan(3 * 2 * retroLoad);
  });

  it('롤러 스프링이 나선 어디서든 스플릿 휠과 그 역행 레버를 앞으로 데려온다', () => {
    for (const lag of [0.3, 1, 2, 3, 4, 5, 6]) {
      const h = 0.02;
      const lever = rollerLeverAngle(lag, 0);
      const slope = (rollerLeverAngle(lag + h, 0) - rollerLeverAngle(lag - h, 0)) / (2 * h);
      const torque = leverTorque(ROLLER_SPRING, lever, 0, 0.12);
      // 롤러는 핀 둘레로 굴러 마찰이 두 반지름의 비만큼 준다.
      const rolling = (torque / distance(COUPLING.pivot, [1, 0])) * A.polished * (0.1 / COUPLING.roller) * (COUPLING.high + COUPLING.roller);
      expect(torque * slope - rolling, `${lag}rad`).toBeGreaterThan(1.3 * retroLoad / A.mesh);
    }
  });

  it('아이솔레이터 스프링이 링을 돌려 롤러 레버를 들어 올린다', () => {
    const lift = (a: number): number => rollerLeverAngle(1e-9, ringAngle(a, 0));
    for (let i = 1; i < 40; i += 1) {
      const a = (ISOLATOR_SEAT * i) / 40;
      const ratio = (lift(a + 0.003) - lift(a - 0.003)) / 0.006;
      if (ratio <= 0) continue;
      expect(leverTorque(LEVER_SPRINGS.isolator, a, ISOLATOR_SEAT)).toBeGreaterThan((3 * leverTorque(ROLLER_SPRING, lift(a), 0, 0.12) * ratio) / A.sliding);
    }
  });

  it('레버가 끝까지 움직여도 판스프링의 변형률이 1%를 넘지 않는다', () => {
    const swings: [LeverSpring, number, number][] = [
      [LEVER_SPRINGS.hammer, 0, HAMMER_LEVER.limit!], [LEVER_SPRINGS.isolator, 0, ISOLATOR_SEAT], [LEVER_SPRINGS.brake, 0, -BRAKE_LEVER.limit!],
      [LEVER_SPRINGS.clutch, 0, 0.07], [LEVER_SPRINGS.mainRack, 0, -RETRO_SWEEP], [ROLLER_SPRING, 0, 0.53],
    ];
    for (const [s, a, b] of swings) {
      const swing = Math.abs(leverSpringAngle(s, a) - leverSpringAngle(s, b));
      expect(bladeStrain({ ...s, thickness: CHRONO_THICKNESS }, swing + A.preload)).toBeLessThan(0.01);
    }
  });
});
