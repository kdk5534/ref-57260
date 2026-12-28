// Q9f④ 달력의 힘 게이트 — 하루 동안 당겨 둔 자정 스프링 하나가 날짜·요일·월·주를 끝까지 넘기는지 실물 치수로 계산한다
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { buildPerpetualCalendar, buildPerpetualCalendarGraph, calendarDriveMs, CAL_IDS, DATE_LEVER_STEP } from '../src/movement/modules/perpetualCalendar';
import {
  CAL_AXIS, CAL_JUMPER, CAL_SPIN, CAL_STAR, FLICK, FLICK_START, MONTH_FINGER_ANGLE, dateFingerLoop, datePitch, monthFingerLoop, placed, type CalStar,
} from '../src/movement/modules/calendarLayout';
import { clearOfTeeth, starPitch } from '../src/movement/modules/indexWorks';
import { direction, type Pt } from '../src/movement/modules/planarContact';
import { WEEK_FINGER_ANGLE, dayPitch, weekFingerLoop } from '../src/movement/modules/weekWorks';
import { FLICK_LEVER, FLICK_MS, FLICK_SPRING_SET, flickRadius } from '../src/movement/modules/midnightWorks';
import { BASCULE_SPRING } from '../src/movement/modules/monthEnd';
import { ASSUMED as A, bladeEnergy, bladeStrain, bladeTorque, type Blade } from './energy/budget';

const DAY = 86400000;
const handle = buildPerpetualCalendar(createMaterials());
const graph = buildPerpetualCalendarGraph(handle, { dayWheel: new THREE.Object3D(), monthWheel: new THREE.Object3D() });

interface Bent { id: string; object: THREE.Object3D; blade: Blade; rest: number; set: number }
/** 튕기는 힘으로 휘는 판스프링과 폴의 날. set은 쉬는 자세에서 이미 휘어 있는 각(rad)이다. */
const bent: Bent[] = [
  ...Object.entries(handle.springs).map(([id, mesh]): Bent => ({
    id, object: mesh, blade: mesh.geometry.userData.blade as Blade, rest: mesh.rotation.z,
    set: id === 'midnight' ? FLICK_SPRING_SET : id === 'bascule' ? BASCULE_SPRING.set : A.preload,
  })),
  ...[CAL_IDS.monthEndBeak, CAL_IDS.weekBeak].map((id): Bent => {
    const mesh = handle.objects[id] as THREE.Mesh;
    return { id, object: mesh, blade: mesh.geometry.userData.blade as Blade, rest: 0, set: 0 };
  }),
];
const midnight = bent.find((b) => b.id === 'midnight')!;
const others = bent.filter((b) => b !== midnight);
/** 날짜 레버 스프링은 16일 자리를 기준으로 달려 있어, 가장 덜 휜 1일까지의 각을 더해 센다. */
const angleOf = (b: Bent): number => (
  b.set + Math.abs(b.object.rotation.z - b.rest - (b.id === 'dateLever' ? -15 * DATE_LEVER_STEP * (b.object.userData.leverGain as number) : 0))
);
const energyOf = (b: Bent): number => bladeEnergy(b.blade, Math.max(1e-6, angleOf(b)));

const STEPS = 150;
/** 롤러가 캠을 누르며 dα만큼 스칠 때 마찰로 잃는 일(mJ). */
const rub = (radius: number, turned: number): number => {
  const pull = bladeTorque(midnight.blade, angleOf(midnight)) * Math.abs(midnight.object.userData.leverGain as number);
  return A.polished * (pull / FLICK_LEVER.arm) * radius * turned;
};
/** 그날 밤 튕김의 순간마다, 스프링이 그때까지 내준 일에서 스타·레버·폴이 쓴 일을 뺀 여유(mJ). */
function spare(y: number, m: number, d: number): { least: number; end: number; used: number } {
  const start = calendarDriveMs(y, m, d, 0, 0, 0) + DAY - FLICK_MS;
  graph.evaluate(start);
  let [given, used, least] = [0, 0, Infinity];
  let stored = energyOf(midnight);
  let before = others.map(energyOf);
  let cam = 0;
  for (let i = 1; i <= STEPS; i += 1) {
    // 캠이 고르게 도는 순간들을 고른다(캠은 시간의 제곱으로 돈다).
    graph.evaluate(start + FLICK_MS * Math.sqrt(i / STEPS));
    const turned = (FLICK * i) / STEPS;
    given += stored - energyOf(midnight) - rub(flickRadius(turned), turned - cam);
    [stored, cam] = [energyOf(midnight), turned];
    // 되튀는 몫은 돌려받지 못하는 것으로 친다. 핑거가 이를 밀고 레버가 도는 동안의 마찰은 sliding에 든다.
    const now = others.map(energyOf);
    used += now.reduce((sum, e, k) => sum + Math.max(0, e - before[k]), 0) / A.sliding;
    before = now;
    least = Math.min(least, given * A.mesh - used);
  }
  return { least, end: given * A.mesh - used, used };
}

describe('자정 스프링', () => {
  it.each([
    ['평일', 2026, 12, 15], ['고리가 높은 일요일', 2026, 12, 13], ['31일 달 끝', 2026, 12, 31], ['30일 달 끝', 2027, 4, 30],
    ['29일 2월 끝', 2028, 2, 29], ['28일 2월 끝이자 일요일', 2027, 2, 28], ['52주 해의 마지막 일요일', 2025, 12, 28], ['폴을 접고 지나는 28일', 2027, 1, 28],
  ])('%s 밤, 튕기는 어느 순간에도 넘기는 데 드는 일보다 많은 일을 내준다', (_, y, m, d) => {
    const { least, end, used } = spare(y, m, d);
    expect(least).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(used * 0.4);
  });

  it('하루 내내 스프링을 당기는 부담이 24시간 휠에 가볍다', () => {
    graph.evaluate(calendarDriveMs(2026, 12, 15, 12, 0, 0));
    let work = 0;
    let stored = 0;
    for (let i = 0; i <= 240; i += 1) {
      const f = FLICK / (2 * Math.PI) + (1 - FLICK / (2 * Math.PI)) * (i / 240) * 0.9999;
      graph.evaluate(calendarDriveMs(2026, 12, 15, 0, 0, 0) + f * DAY);
      const energy = energyOf(midnight);
      if (i > 0) work += Math.max(0, energy - stored) + rub(flickRadius(f * 2 * Math.PI), (2 * Math.PI - FLICK) / 240);
      stored = energy;
    }
    // 무브먼트 태엽이 하루에 내는 일은 약 350mJ다(energyBudget.test.ts).
    expect(work).toBeGreaterThan(0.5);
    expect(work / A.mesh ** 6).toBeLessThan(3);
  });
});

describe('점퍼', () => {
  /** 점퍼가 돕지 않을 때 핑거가 스타를 밀어 올리는 끝(칸). */
  const pushed = (key: CalStar, center: Pt, loopAt: (x: number) => Pt[]): number => {
    const { [key]: star } = CAL_STAR;
    const toward = direction(CAL_AXIS[key], center);
    let s = 0;
    for (let i = 1; i <= 480; i += 1) {
      const loop = loopAt(i / 480);
      while (!clearOfTeeth(star, CAL_AXIS[key], toward, CAL_JUMPER[key].seat + CAL_SPIN[key] * s * starPitch(star), [loop]) && s < 1) s += 0.002;
    }
    return s;
  };
  const { date, day, finger } = CAL_AXIS;
  const byDateFinger = (x: number): Pt[] => placed(dateFingerLoop(), FLICK_START + FLICK * x, finger);
  const ends = {
    date: pushed('date', finger, byDateFinger),
    day: pushed('day', finger, byDateFinger),
    month: pushed('month', date, (x) => placed(monthFingerLoop(), MONTH_FINGER_ANGLE + (1 - x) * datePitch, date)),
    week: pushed('week', day, (x) => placed(weekFingerLoop(), WEEK_FINGER_ANGLE + (1 - x) * dayPitch, day)),
  };
  /** 스타가 끌고 가는 것들: 그 스타의 축이나 캠에서 힘을 받는 판스프링. */
  const loads = { date: ['dateLever', 'weekLever', 'month', 'bascule'], day: ['week', CAL_IDS.weekBeak], month: ['bascule'], week: [] } as const;

  it('핑거가 어느 스타든 이끝 너머까지 밀어 올린다', () => {
    for (const key of ['date', 'day', 'month', 'week'] as const) expect(ends[key], key).toBeGreaterThan(CAL_JUMPER[key].peak + 0.05);
  });

  it.each([
    ['평일', 2026, 12, 15], ['고리가 올라가는 4일', 2027, 1, 4], ['31일 달 끝', 2026, 12, 31], ['28일 2월 끝', 2027, 2, 28], ['29일 2월 끝', 2028, 2, 29],
    ['30일 달 끝', 2027, 4, 30], ['일요일', 2026, 12, 13], ['52주 해의 마지막 일요일', 2025, 12, 28], ['53주 해의 마지막 일요일', 2027, 1, 3],
  ])('%s 밤, 핑거가 놓은 뒤에는 점퍼 혼자서 스타와 거기 딸린 레버를 끝까지 옮긴다', (_, y, m, d) => {
    const start = calendarDriveMs(y, m, d, 0, 0, 0) + DAY - FLICK_MS;
    for (const key of ['date', 'day', 'month', 'week'] as const) {
      const progress = (): number => (Math.abs(graph.evaluate(ms).get(CAL_IDS[`${key}Star`])!) * CAL_STAR[key].teeth) / (2 * Math.PI);
      let ms = start + FLICK_MS;
      const end = Math.round(progress());
      const jumper = bent.find((b) => b.id === key)!;
      const pulled = bent.filter((b) => (loads[key] as readonly string[]).includes(b.id));
      let released = 0;
      let lifted = 0;
      let last: number[] | null = null;
      for (let i = 0; i <= 1500; i += 1) {
        ms = start + FLICK_MS * Math.sqrt(i / 1500);
        const at = progress();
        if (at < end - 1 + ends[key] || at > end - 1e-9) continue;
        const now = [jumper, ...pulled].map(energyOf);
        if (last) {
          released += last[0] - now[0];
          for (let k = 1; k < now.length; k += 1) lifted += Math.max(0, now[k] - last[k]);
        }
        last = now;
      }
      expect(released * A.sliding, key).toBeGreaterThanOrEqual(lifted);
    }
  });
});

describe('달력의 판스프링', () => {
  it('가장 많이 휜 순간에도 변형률 1%를 넘지 않는다', () => {
    const most = new Map<string, number>(bent.map((b) => [b.id, 0]));
    const look = (ms: number): void => {
      graph.evaluate(ms);
      for (const b of bent) most.set(b.id, Math.max(most.get(b.id)!, angleOf(b)));
    };
    for (const [y, m, d] of [[2028, 2, 29], [2027, 2, 28], [2026, 12, 31], [2025, 12, 28], [2027, 1, 28], [2027, 1, 30], [2026, 12, 13]]) {
      for (let i = 0; i <= 60; i += 1) look(calendarDriveMs(y, m, d, 0, 0, 0) + DAY - FLICK_MS * (1 - i / 60));
    }
    for (let i = 0; i <= 48; i += 1) look(calendarDriveMs(2026, 12, 15, 0, 0, 0) + (i / 48) * DAY * 0.9999);
    for (const b of bent) {
      expect(most.get(b.id)!, b.id).toBeGreaterThan(b.set);
      expect(bladeStrain(b.blade, most.get(b.id)!), b.id).toBeLessThan(0.01);
    }
  });
});
