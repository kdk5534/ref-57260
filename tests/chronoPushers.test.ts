// 크로노 푸셔를 누르는 힘으로 폴이 컬럼 휠을 꼭 한 칸 넘기고, 놓으면 스프링만으로 제자리에 돌아오는지 실물 치수로 계산하는 테스트
import { describe, it, expect } from 'vitest';
import { CASE_DIMENSIONS, PUSHER_COLLAR, PUSHER_ROD } from '../src/geometry/caseParts';
import {
  BRAKE_LEVER, CHRONO_THICKNESS, CLAMP_LEFT_LEVER, CLAMP_RIGHT_LEVER, CLUTCH_LEVER, COLUMNS, COLUMN_PHASE, COLUMN_STEP, COLUMN_WHEEL_POS, HAMMER_LEVER,
  ISOLATOR_LEVER, LEVER_SPRINGS, columnLeverAngle, leverSpringAngle, type ColumnLever, type SpringKey,
} from '../src/movement/modules/chronoLayout';
import {
  COLUMN_JUMPERS, COLUMN_JUMPER_SPRINGS, PAWLS, PUSHER_LAYER, PUSHER_LEVERS, PUSHER_ROD_END, PUSHER_SPRINGS, PUSHER_STROKE, PUSHER_SWING, RATCHET,
  columnPushed, pawlAngle, pawlSpringAngle, pusherLeverAngle, type PusherKey,
} from '../src/movement/modules/chronoPushers';
import { STEM_PULL } from '../src/movement/modules/settingLayout';
import { teethNear } from '../src/movement/modules/indexWorks';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { densities, frictionLoad } from './energy/bodies';
import { BASE, PoseRig } from './interference/poses';
import { convexGap, direction, distance, turn, turnLoop, type Pt } from '../src/movement/modules/planarContact';
import { ASSUMED as A, bladeEnergy, bladeStrain, type Blade } from './energy/budget';

const { thickness } = PUSHER_LAYER;
const PITCH = (Math.PI * 2) / RATCHET.teeth;
const STEPS = 240;
const strokes = Array.from({ length: STEPS + 1 }, (_, i) => (i / STEPS) * PUSHER_STROKE);
const NAMES = ['시작/정지', '스플릿', '귀령'];
const PAWL_SPRINGS = [PUSHER_SPRINGS.startHook, PUSHER_SPRINGS.splitPawl, PUSHER_SPRINGS.resetPawl];
/** 컬럼 휠을 타는 레버와 그 스프링. */
const RIDERS: readonly [SpringKey, ColumnLever][] = [
  ['clutch', CLUTCH_LEVER], ['brake', BRAKE_LEVER], ['clampLeft', CLAMP_LEFT_LEVER], ['clampRight', CLAMP_RIGHT_LEVER], ['isolator', ISOLATOR_LEVER],
  ['hammer', HAMMER_LEVER],
];
const riderAngle = (l: ColumnLever, steps: number): number => columnLeverAngle(l, COLUMN_PHASE[l.column] + COLUMNS[l.column].spin * COLUMN_STEP * steps);
/** 골에 가장 깊이 떨어진 각. 스프링이 가장 펴진 자리다. */
const DROPPED = new Map(RIDERS.map(([id, l]) => {
  const angles = Array.from({ length: 121 }, (_, i) => riderAngle(l, (i / 40)));
  return [id, l.bias * Math.max(...angles.map((a) => a * l.bias))];
}));

interface Bend { name: string; blade: Blade; bend: number }
/** 푸셔 key가 stroke만큼 들어가고 그 컬럼 휠들이 steps칸에 있을 때 스프링마다 휜 각. */
function bends(key: PusherKey, stroke: number, steps: (column: number) => number): Bend[] {
  const swing = pusherLeverAngle[key](stroke);
  const lever = PUSHER_SPRINGS[`${key}Lever`];
  const out: Bend[] = [{ name: `${key} 레버`, blade: { ...lever, thickness }, bend: Math.abs(leverSpringAngle(lever, swing) - leverSpringAngle(lever, 0)) }];
  for (const p of PAWLS.filter((q) => q.lever === key)) {
    const at = steps(p.column);
    const spring = PAWL_SPRINGS[p.column];
    // 폴이 휠에서 멀어지는 쪽으로 돌면 날이 휜다. 쉬는 자세가 가장 펴진 자리다.
    const side = Math.sign(pawlSpringAngle(spring, p, 0, awayOf(p) * 0.05) - pawlSpringAngle(spring, p, 0, 0));
    const from = pawlSpringAngle(spring, p, 0, pawlAngle(p, 0, 0));
    out.push({
      name: `${NAMES[p.column]} 폴`, blade: { ...spring, thickness },
      bend: side * (pawlSpringAngle(spring, p, swing, pawlAngle(p, swing, at)) - from),
    });
    const jumper = COLUMN_JUMPER_SPRINGS[p.column];
    out.push({ name: `${NAMES[p.column]} 점퍼`, blade: { ...jumper, thickness }, bend: Math.abs(jumper.gain) * COLUMN_JUMPERS[p.column].lift(at) });
    for (const [id, l] of RIDERS.filter(([, r]) => r.column === p.column)) {
      const s = LEVER_SPRINGS[id];
      out.push({
        name: id, blade: { ...s, thickness: CHRONO_THICKNESS }, bend: Math.abs(leverSpringAngle(s, riderAngle(l, at)) - leverSpringAngle(s, DROPPED.get(id)!)),
      });
    }
  }
  return out;
}
/** 폴이 이 부호로 돌면 휠에서 멀어진다. */
function awayOf(p: (typeof PAWLS)[number]): number {
  const center = COLUMN_WHEEL_POS[p.column];
  return Math.sign(distance(center, turn(p.toe, 0.01, p.pin)) - distance(center, p.toe));
}
const energy = (list: readonly Bend[]): number => list.reduce((sum, b) => sum + bladeEnergy(b.blade, b.bend + A.preload), 0);
/** 푸셔를 from번째로 누르는 동안의 힘(N). 스프링에 쌓이는 일을 접촉의 마찰이 덜어 내는 만큼 더 민다. */
function pushForce(key: PusherKey, from: number): number[] {
  const at = strokes.map((s) => energy(bends(key, s, (c) => from + columnPushed(c as 0 | 1 | 2, s))));
  return at.slice(1).map((e, i) => ((e - at[i]) / (PUSHER_STROKE / STEPS)) / A.sliding);
}

describe('폴과 래칫', () => {
  it('끝까지 누르면 점퍼의 고비를 넘어 한 칸을 넘기고, 두 칸째는 건드리지 않는다', () => {
    for (const { column } of PAWLS) {
      const path = strokes.map((s) => columnPushed(column, s));
      for (let i = 1; i < path.length; i += 1) expect(path[i], NAMES[column]).toBeGreaterThanOrEqual(path[i - 1] - 1e-9);
      // 다음 골에 앉은 뒤 조금 더 밀리는 몫은 점퍼가 되돌린다. 다음 고비까지는 멀다.
      const most = path[path.length - 1];
      expect(most, NAMES[column]).toBeGreaterThanOrEqual(1);
      expect(most - 1, NAMES[column]).toBeLessThan(0.1);
      expect(COLUMN_JUMPERS[column].peak).toBeGreaterThan(0.7);
    }
  });

  it('크라운 푸셔는 시작/정지 휠과 귀령 휠을 함께 넘긴다', () => {
    const done = ([0, 2] as const).map((c) => strokes.find((s) => columnPushed(c, s) >= 1)! / PUSHER_STROKE);
    for (const d of done) expect(d).toBeLessThan(0.95);
  });

  it('놓은 폴은 다 돌아오기 0.03mm 앞에서 이미 이끝을 비켜 골로 떨어진다', () => {
    for (const p of PAWLS) {
      const center = COLUMN_WHEEL_POS[p.column];
      const swing = pusherLeverAngle[p.lever](0.03);
      const pin = turn(p.pin, swing, PUSHER_LEVERS[p.lever].pivot);
      const { star, seat } = COLUMN_JUMPERS[p.column];
      const teeth = teethNear(star, center, seat, direction(center, p.toe));
      const nose = turnLoop(p.nose, swing, PUSHER_LEVERS[p.lever].pivot);
      const seated = pawlAngle(p, swing, 1);
      const lift = (awayOf(p) * 0.9) / distance(p.pin, p.toe);
      for (let i = 0; i <= 40; i += 1) {
        const loop = turnLoop(nose, seated + (lift * i) / 40, pin);
        expect(teeth.every((t) => convexGap(t, loop) > 0), `${NAMES[p.column]} ${i}`).toBe(true);
      }
      expect(Math.abs(pawlAngle(p, 0, 1)) * distance(p.pin, p.toe)).toBeLessThan(0.02);
    }
  });

  it('이를 미는 힘이 폴을 휠에서 밀어내지 않는다', () => {
    for (const p of PAWLS) {
      const { spin } = COLUMNS[p.column];
      const { pivot } = PUSHER_LEVERS[p.lever];
      const center = COLUMN_WHEEL_POS[p.column];
      for (const s of strokes) {
        const at = columnPushed(p.column, s);
        // 이를 밀고 있는 동안만 본다.
        if (at < 0.02 || at > COLUMN_JUMPERS[p.column].peak) continue;
        const swing = pusherLeverAngle[p.lever](s);
        const pin = turn(p.pin, swing, pivot);
        const toe = turn(turn(p.toe, swing, pivot), pawlAngle(p, swing, at), pin);
        // 미는 면은 골에서 도는 쪽으로 lean만큼 누워 있다. 그 면이 폴을 되미는 방향과 팔이 이루는 각에서 폴을 밀어내는 비탈을 잰다.
        const depth = RATCHET.tip - RATCHET.root;
        const slope = Math.atan2(RATCHET.lean * PITCH * RATCHET.tip, depth);
        const back = direction(center, toe) - spin * (Math.PI / 2 - slope);
        const arm: Pt = [toe[0] - pin[0], toe[1] - pin[1]];
        const moment = (arm[0] * Math.sin(back) - arm[1] * Math.cos(back)) * awayOf(p);
        const along = Math.abs(arm[0] * Math.cos(back) + arm[1] * Math.sin(back));
        // 밀어내는 비탈이 연마한 면의 마찰각 안에 있으면 저절로 붙어 있다.
        expect(moment / along, `${NAMES[p.column]} ${s.toFixed(2)}`).toBeLessThan(A.polished / 1.2);
      }
    }
  });
});

describe('푸셔에 드는 힘', () => {
  it('누르는 힘은 손가락으로 넉넉히 누를 만하고, 저절로 눌리지는 않을 만큼 있다', () => {
    for (const [key, turns] of [['crown', 3], ['split', 2]] as const) {
      for (let from = 0; from < turns; from += 1) {
        const force = Math.max(...pushForce(key, from));
        expect(force, `${key} ${from}`).toBeLessThan(15);
        expect(force, `${key} ${from}`).toBeGreaterThan(0.5);
      }
    }
  });

  it('고비를 넘은 뒤에는 점퍼가 상태 디스크까지 이어진 열을 끌고 컬럼 휠을 골에 앉힌다', () => {
    const mats = createMaterials();
    const movement = createMovement(mats);
    const rig = new PoseRig(movement);
    // 한 번 누르는 동안 움직이는 모든 부품의 무게가 피벗에서 내는 마찰을 시작/정지 휠로 환산한다.
    const drag = frictionLoad(movement.group, densities(mats), (q) => {
      if (q > 0) rig.app.chrono.press();
      rig.settle(BASE, 40);
    }, 0, COLUMN_STEP, A.friction * A.pivotRadius);
    const { gain, ...blade } = COLUMN_JUMPER_SPRINGS[0];
    const stored = (x: number): number => bladeEnergy({ ...blade, thickness }, Math.abs(gain) * COLUMN_JUMPERS[0].lift(x) + A.preload);
    const progress = Array.from({ length: 201 }, (_, i) => i / 200);
    const crest = progress.reduce((a, b) => (stored(b) > stored(a) ? b : a));
    const h = 1e-3;
    const torque = [0.1, 0.4, 0.7, 0.95].map((k) => crest + k * (1 - crest)).map((x) => (stored(x - h) - stored(x + h)) / (2 * h * COLUMN_STEP));
    expect(drag).toBeGreaterThan(0);
    // 컬럼 휠에서 디스크의 축까지 물림이 둘이다.
    expect(Math.min(...torque) * A.sliding * A.mesh ** 2).toBeGreaterThan(drag * 3);
  });

  it('놓으면 레버 스프링이 폴을 이의 등 너머로 끌고 돌아온다', () => {
    for (const key of ['crown', 'split'] as const) {
      const spring = PUSHER_SPRINGS[`${key}Lever`];
      const torque = (swing: number): number => {
        const h = 1e-3;
        const bend = (a: number): number => bladeEnergy({ ...spring, thickness }, Math.abs(leverSpringAngle(spring, a) - leverSpringAngle(spring, 0)) + A.preload);
        return (bend(swing + h) - bend(Math.max(0, swing - h))) / (swing > h ? 2 * h : swing + h);
      };
      const pawls = PAWLS.filter((p) => p.lever === key);
      const load = (swing: number): number => energy(pawls.map((p) => bends(key, 0, () => 1).find((b) => b.name === `${NAMES[p.column]} 폴`)!).map((b, i) => {
        const s = PAWL_SPRINGS[pawls[i].column];
        const side = Math.sign(pawlSpringAngle(s, pawls[i], 0, awayOf(pawls[i]) * 0.05) - pawlSpringAngle(s, pawls[i], 0, 0));
        const rest = pawlSpringAngle(s, pawls[i], 0, pawlAngle(pawls[i], 0, 0));
        return { ...b, bend: side * (pawlSpringAngle(s, pawls[i], swing, pawlAngle(pawls[i], swing, 1)) - rest) };
      }));
      let worst = Infinity;
      for (let i = 1; i < 60; i += 1) {
        const swing = (i / 60) * PUSHER_SWING[key];
        const climb = (load(swing - 0.004) - load(swing + 0.004)) / 0.008;
        if (climb > 0) worst = Math.min(worst, (torque(swing) * A.sliding) / climb);
      }
      expect(worst, key).toBeGreaterThan(1.3);
    }
  });

  it('끝까지 휘어도 판스프링의 변형률이 1%를 넘지 않는다', () => {
    for (const key of ['crown', 'split'] as const) {
      for (const s of strokes) {
        for (const from of [0, 1, 2]) {
          for (const b of bends(key, s, (c) => from + columnPushed(c as 0 | 1 | 2, s))) expect(bladeStrain(b.blade, b.bend + A.preload), b.name).toBeLessThan(0.01);
        }
      }
    }
  });
});

describe('크라운 푸셔의 대', () => {
  it('크라운을 당기면 대가 레버에서 떨어져, 눌러도 닿지 않는다', () => {
    expect(STEM_PULL.zone).toBeGreaterThanOrEqual(PUSHER_STROKE);
  });

  it('칼라가 쉴 때 크라운 바닥에 걸리고, 끝까지 눌러도 스템의 자리 안에서 멈춘다', () => {
    expect(PUSHER_COLLAR.y[1]).toBeLessThan(4.6);
    expect(PUSHER_COLLAR.y[0] - PUSHER_STROKE).toBeGreaterThan(PUSHER_COLLAR.floor);
    expect(PUSHER_COLLAR.radius).toBeLessThan(PUSHER_COLLAR.bore);
    expect(PUSHER_COLLAR.radius).toBeGreaterThan(PUSHER_ROD.bore);
    expect(PUSHER_ROD_END).toBeLessThan(CASE_DIMENSIONS.crownBaseY);
  });
});
