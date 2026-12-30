// 크라운 세 자리의 기구 — 첫 걸음에 클러치만, 둘째 걸음에 로커만 움직이는지와 멈춤 스프링이 크라운을 붙드는 힘을 검증
import { describe, it, expect } from 'vitest';
import {
  clutchAt, detentSwing, positionLeverAngle, rockerPinionAt, settingLeverAngle, settingRockerAngle, yokeAngle, yokeEdge,
  CLUTCH_Y, CONTACT_GAP, DETENT_BLADE, ROCKER_FREE_PULL, SETTING_AXES, SETTING_DETENT, SETTING_LEVER, SETTING_MODULE, SETTING_ROCKER, SETTING_TEETH,
  STEM_PULL, YOKE,
} from '../src/movement/modules/settingLayout';
import { crownPull } from '../src/movement/modules/keyless';
import { distance, turn } from '../src/movement/modules/planarContact';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { ASSUMED as A, bladeEnergy, bladeStrain } from './energy/budget';
import { densities, reducedInertia } from './energy/bodies';

const pulls = Array.from({ length: 201 }, (_, i) => (STEM_PULL.setting * i) / 200);
const rockerAt = (pull: number): number => settingRockerAngle(positionLeverAngle(pull));
const reach = (a: number, b: number): number => ((a + b) * SETTING_MODULE) / 2;

describe('크라운을 두 걸음 당기는 동안', () => {
  it('첫 걸음에 클러치가 다 건너가고, 둘째 걸음에는 요크의 윗변이 레버의 축과 동심인 호라 그대로 선다', () => {
    expect([clutchAt(0), clutchAt(STEM_PULL.zone), clutchAt(STEM_PULL.setting)]).toEqual([CLUTCH_Y.winding, CLUTCH_Y.setting, CLUTCH_Y.setting]);
    for (let i = 1; i < pulls.length; i += 1) expect(clutchAt(pulls[i])).toBeLessThanOrEqual(clutchAt(pulls[i - 1]));
    const { pivot, beak } = SETTING_LEVER;
    const edge = yokeEdge(200);
    pulls.forEach((pull, i) => {
      const [x, y] = turn(edge[i], yokeAngle(clutchAt(pull)));
      const at = distance(pivot, [YOKE.pivot[0] + x, YOKE.pivot[1] + y]);
      if (pull >= STEM_PULL.zone + 1e-3) expect(at, pull.toFixed(2)).toBeCloseTo(Math.hypot(...beak.at) + beak.radius + CONTACT_GAP, 6);
    });
  });

  it('로커는 첫 걸음에 서 있고 둘째 걸음에 건너가며, 가운데에서는 두 피니언이 모두 이끝에서 벗어난다', () => {
    for (const pull of pulls.filter((p) => p <= STEM_PULL.zone)) expect(rockerAt(pull)).toBeCloseTo(0, 12);
    expect(rockerAt(STEM_PULL.setting)).toBe(-SETTING_ROCKER.swing);
    const gap = (pull: number): Record<'zone' | 'time', number> => ({
      zone: distance(rockerPinionAt('zone', rockerAt(pull)), SETTING_AXES.zoneWheel) - reach(SETTING_TEETH.zone, SETTING_TEETH.zoneWheel),
      time: distance(rockerPinionAt('time', rockerAt(pull)), SETTING_AXES.wheel) - reach(SETTING_TEETH.time, SETTING_TEETH.wheel),
    });
    expect(gap(STEM_PULL.zone).zone).toBeCloseTo(0, 9);
    expect(gap(STEM_PULL.setting).time).toBeCloseTo(0, 9);
    // 이끝끼리 겹치는 깊이는 모듈의 두 배다. 가운데에서 머무는 동안에만 중간 휠이 새 이에 맞춰 돈다.
    for (const p of [1.4, 1.45, 1.5, 1.55, 1.6]) {
      expect(crownPull(p).pull).toBeCloseTo(ROCKER_FREE_PULL.pull, 9);
      expect(Math.min(...Object.values(gap(crownPull(p).pull))), p.toFixed(2)).toBeGreaterThan(2 * SETTING_MODULE);
    }
    expect([crownPull(1.4).seek, crownPull(1.6).seek]).toEqual([0, 1]);
  });
});

describe('크라운의 멈춤 스프링', () => {
  const blade = { ...DETENT_BLADE, width: SETTING_DETENT.width, thickness: SETTING_DETENT.thickness };
  const swings = pulls.map((p) => detentSwing(settingLeverAngle(p)));

  it('코가 세 자리에서만 골에 앉고, 날의 변형률은 어디에서도 1%를 넘지 않는다', () => {
    const seats = Object.values(STEM_PULL).map((p) => detentSwing(settingLeverAngle(p)));
    for (const s of seats) expect(s).toBeCloseTo(seats[0], 3);
    for (const p of [0.6, 1.6]) expect(detentSwing(settingLeverAngle(p))).toBeGreaterThan(seats[0] + 0.01);
    expect(Math.max(...swings.map((s) => bladeStrain(blade, s)))).toBeLessThan(0.01);
  });

  it('시계를 거꾸로 들어도 크라운이 제 무게로 빠지지 않고, 손으로는 넉넉히 당겨진다', () => {
    const mats = createMaterials();
    const movement = createMovement(mats);
    const mass = ['crown', 'monopusher', 'windingStem'].reduce((sum, id) => {
      const { object } = movement.parts.find((p) => p.id === id)!;
      const from = object.position.y;
      return sum + reducedInertia(object, densities(mats), (q) => { object.position.y = from + q; }, 0, 1);
    }, 0);
    // 골을 벗어나는 데 드는 힘: 날에 쌓이는 에너지를 스템이 가는 거리로 나눈 값의 가장 큰 곳.
    const forces = pulls.slice(1).map((p, i) => ({ p, force: (bladeEnergy(blade, swings[i + 1]) - bladeEnergy(blade, swings[i])) / (p - pulls[i]) }));
    for (const seat of Object.values(STEM_PULL)) {
      const leaving = forces.filter(({ p }) => Math.abs(p - seat) < 0.25).map(({ force }) => Math.abs(force));
      expect(Math.max(...leaving), `${seat}`).toBeGreaterThan(2 * mass * 9.81e-3);
      expect(Math.max(...leaving), `${seat}`).toBeLessThan(10 * A.sliding);
    }
  });
});
