// MechanismGraph 노드 7종과 그래프 평가(위상 정렬/순환 감지) 단위 테스트

import { describe, it, expect } from 'vitest';
import {
  MechanismGraph, SourceNode, GearNode, meshedAngle,
  CamFollowerNode, followerAngle, SnailRackNode, JumperNode, smoothStep,
  DifferentialNode, StateLeverNode, rational, mulRational, lcmInt,
  type CamProfile, type FollowerGeometry,
} from '../src/movement/graph';

const TWO_PI = Math.PI * 2;
const HOUR = 3600000;

/** 입력이 없는 상수 노드 (테스트 구동용). */
class ConstNode {
  readonly inputs: readonly string[] = [];
  constructor(readonly id: string, public value: number) {}
  evaluate(): number {
    return this.value;
  }
}

describe('rational', () => {
  it('기약분수로 정규화하고 분모 부호를 양수로 옮긴다', () => {
    expect(rational(10, 26)).toEqual({ n: 5, d: 13 });
    expect(rational(4, -6)).toEqual({ n: -2, d: 3 });
    expect(rational(-1, 1)).toEqual({ n: -1, d: 1 });
  });

  it('곱과 LCM', () => {
    expect(mulRational(rational(5, 13), rational(3, 5))).toEqual({ n: 3, d: 13 });
    expect(lcmInt(13, 1)).toBe(13);
    expect(lcmInt(6, 4)).toBe(12);
  });
});

describe('SourceNode', () => {
  it('주기 모듈로로 각도를 묶는다', () => {
    const src = new SourceNode({ id: 's', turnsPerHour: rational(-1, 1) });
    src.setPeriodHours(13);
    const g = new MechanismGraph().add(src);
    // 13시간 주기 안의 2시간 지점.
    expect(g.evaluate(13 * 5 * HOUR + 2 * HOUR).get('s')).toBeCloseTo(-TWO_PI * 2, 12);
    expect(g.evaluate(2 * HOUR).get('s')).toBeCloseTo(-TWO_PI * 2, 12);
  });

  it('unbounded면 모듈로 없이 에폭 상대 시간을 그대로 쓴다', () => {
    const src = new SourceNode({ id: 's', turnsPerHour: rational(1, 24), unbounded: true });
    const g = new MechanismGraph().add(src);
    // 하루 1회전 → 100일이면 100바퀴.
    expect(g.evaluate(100 * 24 * HOUR).get('s')).toBeCloseTo(TWO_PI * 100, 9);
  });

  it('주기는 유한한 양수만 받는다', () => {
    const src = new SourceNode({ id: 's', turnsPerHour: 1 });
    expect(() => src.setPeriodHours(0)).toThrow(/양수/);
  });
});

describe('GearNode', () => {
  it('맞물림 위상 공식을 그대로 쓴다', () => {
    const g = new MechanismGraph()
      .add(new ConstNode('drv', 1.234))
      .add(new GearNode({ id: 'gear', driverId: 'drv', driverTeeth: 30, teeth: 6, theta: 0.4 }));
    expect(g.evaluate(0).get('gear')).toBe(meshedAngle(1.234, 30, 6, 0.4));
  });

  it('동축이면 각도를 그대로 복사하고 회전비가 1이다', () => {
    const node = new GearNode({ id: 'p', driverId: 'drv', driverTeeth: 30, teeth: 10, coaxial: true });
    expect(node.ratio).toEqual({ n: 1, d: 1 });
    const g = new MechanismGraph().add(new ConstNode('drv', -7.5)).add(node);
    expect(g.evaluate(0).get('p')).toBe(-7.5);
  });

  it('맞물림 회전비는 z1/z2 기약분수다', () => {
    expect(new GearNode({ id: 'a', driverId: 'd', driverTeeth: 10, teeth: 26 }).ratio)
      .toEqual({ n: 5, d: 13 });
  });
});

describe('MechanismGraph 평가 순서', () => {
  it('추가 순서와 무관하게 위상 정렬로 평가한다', () => {
    const g = new MechanismGraph()
      .add(new GearNode({ id: 'b', driverId: 'a', driverTeeth: 30, teeth: 6, theta: 0.2 }))
      .add(new ConstNode('a', 0.5));
    const out = g.evaluate(0);
    expect(out.get('b')).toBe(meshedAngle(0.5, 30, 6, 0.2));
  });

  it('순환이 있으면 경로가 담긴 에러를 던진다', () => {
    const g = new MechanismGraph()
      .add(new GearNode({ id: 'x', driverId: 'y', driverTeeth: 10, teeth: 20 }))
      .add(new GearNode({ id: 'y', driverId: 'x', driverTeeth: 20, teeth: 10 }));
    expect(() => g.sorted()).toThrow(/순환 감지/);
    expect(() => g.evaluate(0)).toThrow(/x → y → x|y → x → y/);
  });

  it('없는 입력을 참조하면 에러를 던진다', () => {
    const g = new MechanismGraph()
      .add(new GearNode({ id: 'x', driverId: 'nope', driverTeeth: 10, teeth: 20 }));
    expect(() => g.evaluate(0)).toThrow(/입력 'nope'/);
  });

  it('id가 중복되면 에러를 던진다', () => {
    const g = new MechanismGraph().add(new ConstNode('a', 0));
    expect(() => g.add(new ConstNode('a', 1))).toThrow(/중복/);
  });

  it('노드 하나는 프레임당 1회만 평가된다', () => {
    let calls = 0;
    const counter = {
      id: 'c', inputs: [] as readonly string[],
      evaluate: () => { calls++; return 1; },
    };
    const g = new MechanismGraph()
      .add(counter)
      .add(new DifferentialNode({ id: 'd1', inputA: 'c', inputB: 'c' }))
      .add(new DifferentialNode({ id: 'd2', inputA: 'c', inputB: 'd1' }));
    g.evaluate(0);
    expect(calls).toBe(1);
  });
});

describe('CamFollowerNode', () => {
  // 편심 원형 캠: 반지름 a인 원의 중심이 회전축에서 e만큼 벗어나 있다.
  const A = 5;
  const E = 1;
  const profile: CamProfile = (phi) => E * Math.cos(phi) + Math.sqrt(A * A - E * E * Math.sin(phi) ** 2);
  const geom: FollowerGeometry = {
    pivotDistance: 12, pivotAngle: 0.6, armLength: 8, rollerRadius: 1,
  };

  it('LUT 보간이 해석해와 1e-4 rad 이내로 일치한다', () => {
    const node = new CamFollowerNode({ id: 'cam', driverId: 'drv', profile, geometry: geom });
    const drv = new ConstNode('drv', 0);
    const g = new MechanismGraph().add(drv).add(node);
    let maxError = 0;
    for (let i = 0; i < 997; i++) {
      const camAngle = (TWO_PI * i) / 997;
      drv.value = camAngle;
      const got = g.evaluate(0).get('cam') as number;
      maxError = Math.max(maxError, Math.abs(got - followerAngle(profile, geom, camAngle)));
    }
    expect(maxError).toBeLessThan(1e-4);
  });

  it('LUT 샘플 지점에서는 해석해와 정확히 같다', () => {
    const node = new CamFollowerNode({ id: 'cam', driverId: 'drv', profile, geometry: geom });
    const drv = new ConstNode('drv', (TWO_PI * 128) / 1024);
    const g = new MechanismGraph().add(drv).add(node);
    expect(g.evaluate(0).get('cam')).toBeCloseTo(followerAngle(profile, geom, drv.value), 12);
  });

  it('음수 각도와 2π를 넘는 각도가 같은 위상으로 감긴다', () => {
    const node = new CamFollowerNode({ id: 'cam', driverId: 'drv', profile, geometry: geom });
    const drv = new ConstNode('drv', 1.1);
    const g = new MechanismGraph().add(drv).add(node);
    const base = g.evaluate(0).get('cam') as number;
    drv.value = 1.1 - 3 * TWO_PI;
    expect(g.evaluate(0).get('cam')).toBeCloseTo(base, 9);
  });

  it('프로파일 함수를 그대로 보관해 지오메트리 생성기가 재사용할 수 있다', () => {
    const node = new CamFollowerNode({ id: 'cam', driverId: 'drv', profile, geometry: geom });
    expect(node.profile).toBe(profile);
    expect(node.profile(0)).toBeCloseTo(A + E, 12);
  });
});

describe('SnailRackNode', () => {
  const make = () => new SnailRackNode({
    id: 'rack', driverId: 'drv', steps: 12,
    baseRadius: 8, dropPerStep: 0.4, armLength: 5,
  });

  it('스텝 인덱스는 캠 각도를 steps로 균등 분할한다', () => {
    const n = make();
    expect(n.stepIndex(TWO_PI * (0.5 / 12))).toBe(0);
    expect(n.stepIndex(TWO_PI * (3.5 / 12))).toBe(3);
    expect(n.stepIndex(TWO_PI * (11.99 / 12))).toBe(11);
  });

  it('음수 각도도 같은 스텝으로 감긴다', () => {
    const n = make();
    expect(n.stepIndex(-TWO_PI * (0.5 / 12))).toBe(11);
    expect(n.stepIndex(TWO_PI * (3.5 / 12) - 5 * TWO_PI)).toBe(3);
  });

  it('접촉 반지름과 랙 변위가 스텝에 비례한다', () => {
    const n = make();
    expect(n.radiusAt(TWO_PI * (3.5 / 12))).toBeCloseTo(8 - 3 * 0.4, 12);
    const g = new MechanismGraph().add(new ConstNode('drv', TWO_PI * (3.5 / 12))).add(n);
    expect(g.evaluate(0).get('rack')).toBeCloseTo((3 * 0.4) / 5, 12);
  });

  it('스텝 0에서는 변위가 0이다', () => {
    const g = new MechanismGraph().add(new ConstNode('drv', 0.01)).add(make());
    expect(g.evaluate(0).get('rack')).toBe(0);
  });
});

describe('JumperNode', () => {
  const STEPS = 4;
  const step = TWO_PI / STEPS;
  const at = (phase: number) => (TWO_PI * phase) / STEPS;

  it('점프 구간 밖에서는 스텝 각도에 정확히 머문다', () => {
    const drv = new ConstNode('drv', at(2.3));
    const g = new MechanismGraph()
      .add(drv)
      .add(new JumperNode({ id: 'j', driverId: 'drv', steps: STEPS, jumpWindow: 0.2 }));
    expect(g.evaluate(0).get('j')).toBe(2 * step);
    drv.value = at(2.79);
    expect(g.evaluate(0).get('j')).toBe(2 * step);
  });

  it('점프 구간 중간에서 easing 값만큼 진행한다', () => {
    const g = new MechanismGraph()
      .add(new ConstNode('drv', at(2.9)))
      .add(new JumperNode({ id: 'j', driverId: 'drv', steps: STEPS, jumpWindow: 0.2 }));
    expect(g.evaluate(0).get('j')).toBeCloseTo((2 + smoothStep(0.5)) * step, 9);
  });

  it('점프가 끝나면 다음 스텝에 도달한다', () => {
    const g = new MechanismGraph()
      .add(new ConstNode('drv', at(3) - 1e-9))
      .add(new JumperNode({ id: 'j', driverId: 'drv', steps: STEPS, jumpWindow: 0.2 }));
    expect(g.evaluate(0).get('j')).toBeCloseTo(3 * step, 6);
  });

  it('jumpWindow 0이면 경계에서만 바뀌는 순수 계단이다', () => {
    const drv = new ConstNode('drv', at(1.999));
    const g = new MechanismGraph()
      .add(drv)
      .add(new JumperNode({ id: 'j', driverId: 'drv', steps: STEPS, jumpWindow: 0 }));
    expect(g.evaluate(0).get('j')).toBe(step);
    drv.value = at(2.001);
    expect(g.evaluate(0).get('j')).toBe(2 * step);
  });

  it('offset이 점프 위상을, direction이 회전 방향을 바꾼다', () => {
    const g = new MechanismGraph()
      .add(new ConstNode('drv', at(0.1)))
      .add(new JumperNode({
        id: 'j', driverId: 'drv', steps: STEPS, jumpWindow: 0, offset: at(0.2), direction: -1,
      }));
    // offset 뒤로 밀리면 위상이 음수 → 마지막 스텝으로 감긴다.
    expect(g.evaluate(0).get('j')).toBeCloseTo(-3 * step, 9);
  });

  it('stepAngle을 지정하면 입력 1회전당 1스텝(제네바)도 표현된다', () => {
    const g = new MechanismGraph()
      .add(new ConstNode('drv', TWO_PI * 0.5))
      .add(new JumperNode({
        id: 'j', driverId: 'drv', steps: 1, stepAngle: TWO_PI / 31, jumpWindow: 0,
      }));
    expect(g.evaluate(0).get('j')).toBe(0);
  });
});

describe('DifferentialNode', () => {
  it('기본값은 유성 차동 (in1 - in2)/2다', () => {
    const g = new MechanismGraph()
      .add(new ConstNode('a', 4))
      .add(new ConstNode('b', 1))
      .add(new DifferentialNode({ id: 'd', inputA: 'a', inputB: 'b' }));
    expect(g.evaluate(0).get('d')).toBe(1.5);
  });

  it('가중치를 주면 임의 선형 결합이 된다', () => {
    const g = new MechanismGraph()
      .add(new ConstNode('a', 2))
      .add(new ConstNode('b', 3))
      .add(new DifferentialNode({ id: 'd', inputA: 'a', inputB: 'b', weightA: 1, weightB: 2 }));
    expect(g.evaluate(0).get('d')).toBe(8);
  });
});

describe('StateLeverNode', () => {
  const lever = new StateLeverNode({
    id: 'mode', key: 'sonnerie',
    angles: { grande: 0.4, petite: 0.2, silence: 0 },
    fallback: -0.1,
  });

  it('state 값에 대응하는 각도를 낸다', () => {
    const g = new MechanismGraph().add(lever);
    expect(g.evaluate(0, { sonnerie: 'grande' }).get('mode')).toBe(0.4);
    expect(g.evaluate(0, { sonnerie: 'silence' }).get('mode')).toBe(0);
  });

  it('키가 없거나 표에 없는 값이면 fallback이다', () => {
    const g = new MechanismGraph().add(lever);
    expect(g.evaluate(0, {}).get('mode')).toBe(-0.1);
    expect(g.evaluate(0, { sonnerie: 'unknown' }).get('mode')).toBe(-0.1);
  });

  it('불리언은 String(값) 키로 조회한다', () => {
    const g = new MechanismGraph().add(new StateLeverNode({
      id: 'chrono', key: 'running', angles: { true: 0.3, false: 0 },
    }));
    expect(g.evaluate(0, { running: true }).get('chrono')).toBe(0.3);
    expect(g.evaluate(0, { running: false }).get('chrono')).toBe(0);
  });
});

describe('autoPeriodHours', () => {
  it('도달 가능한 기어 회전수 분모의 LCM을 낸다', () => {
    const src = new SourceNode({ id: 's', turnsPerHour: rational(-1, 1) });
    const g = new MechanismGraph()
      .add(src)
      // 10 → 26: 시간당 5/13 회전.
      .add(new GearNode({ id: 'a', driverId: 's', driverTeeth: 10, teeth: 26 }))
      // 3 → 7: 5/13 × 3/7 = 15/91 회전 → 분모 91.
      .add(new GearNode({ id: 'b', driverId: 'a', driverTeeth: 3, teeth: 7 }));
    expect(g.autoPeriodHours('s')).toBe(91);
  });

  it('SourceNode가 아니면 에러다', () => {
    const g = new MechanismGraph().add(new ConstNode('c', 0));
    expect(() => g.autoPeriodHours('c')).toThrow(/SourceNode/);
  });
});
