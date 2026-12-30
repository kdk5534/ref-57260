// Q9f④ 달력의 힘 게이트 — 하루 동안 당겨 둔 자정 스프링 하나가 그레고리력과 히브리력을 함께 끝까지 넘기는지 실물 치수로 계산한다
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { buildPerpetualCalendar, buildPerpetualCalendarGraph, calendarDriveMs, CAL_IDS, DATE_LEVER_STEP } from '../src/movement/modules/perpetualCalendar';
import {
  CAL_AXIS, CAL_JUMPER, CAL_SPIN, CAL_STAR, FLICK, FLICK_START, MONTH_FINGER_ANGLE, dateFingerLoop, datePitch, monthFingerLoop, placed, type CalStar,
} from '../src/movement/modules/calendarLayout';
import { clearOfTeeth, starPitch, type IndexStar, type Jumper } from '../src/movement/modules/indexWorks';
import { direction, type Pt } from '../src/movement/modules/planarContact';
import { WEEK_FINGER_ANGLE, dayPitch, weekFingerLoop } from '../src/movement/modules/weekWorks';
import { FLICK_LEVER, FLICK_MS, FLICK_SPRING_SET, flickRadius } from '../src/movement/modules/midnightWorks';
import { BASCULE_SPRING } from '../src/movement/modules/monthEnd';
import { buildHebrewCalendar, registerHebrewCalendar, HEB_IDS } from '../src/movement/modules/hebrewCalendar';
import {
  HEB_AXIS, HEB_JUMPER, HEB_MONTH_FINGER_ANGLE, HEB_SPIN, HEB_STAR, HEB_STAR_AXIS, HEB_YEAR_FINGER, hebDateFingerLoop, hebDatePitch, hebFingerAt,
  hebMonthFingerLoop, hebMonthPitch, hebYearFingerAngle, hebYearFingerLoop, type HebStar,
} from '../src/movement/modules/hebrewLayout';
import { TRAINS } from '../src/movement/modules/handWorks';
import { YEAR_IDS, YEAR_JUMPER, YEAR_SPIN, buildYearWorks, registerYearWorks, yearFingerAt } from '../src/movement/modules/yearWorks';
import { YEAR_AXIS, YEAR_STAR } from '../src/movement/modules/yearLayout';
import { GearNode } from '../src/movement/graph';
import { ASSUMED as A, bladeEnergy, bladeStrain, bladeTorque, type Blade } from './energy/budget';

const DAY = 86400000;
const handle = buildPerpetualCalendar(createMaterials());
const graph = buildPerpetualCalendarGraph(handle, { dayWheel: new THREE.Object3D(), monthWheel: new THREE.Object3D() });
const hebrew = buildHebrewCalendar(createMaterials());
registerHebrewCalendar(graph, hebrew, { hebrewWheel: new THREE.Object3D() });

// 월 스타에서 연도 핑거가 갈라지는 아이들러까지의 열과, 그 끝의 연도 이송.
const [monthInner, monthRear] = ['monthInner', 'monthRear'].map((key) => TRAINS.flatMap((t) => t.runs).find((r) => r.key === key)!);
for (const { from, driver, stops } of [
  { ...monthInner, stops: [...monthInner.idlers.map((a, i) => ({ id: `hand:monthInner:${i + 1}`, x: a.x, y: a.y, teeth: a.wheels[0][0] })), { id: monthRear.driver, ...monthInner.to, teeth: monthInner.to.wheel[0] }] },
  { ...monthRear, stops: [{ id: 'hand:monthRear:1', x: monthRear.idlers[0].x, y: monthRear.idlers[0].y, teeth: monthRear.idlers[0].wheels[0][0] }] },
]) {
  [{ id: driver, x: from.x, y: from.y, teeth: from.wheel[0] }, ...stops].forEach((s, i, all) => {
    const by = all[i - 1];
    if (by) graph.add(new GearNode({ id: s.id, driverId: by.id, driverTeeth: by.teeth, teeth: s.teeth, theta: direction([by.x, by.y], [s.x, s.y]) }));
  });
}
const year = buildYearWorks(createMaterials());
registerYearWorks(graph, year);

interface Bent { id: string; object: THREE.Object3D; blade: Blade; rest: number; set: number; share: number }
/** 튕기는 힘으로 휘는 판스프링과 폴의 날. set은 쉬는 자세에서 이미 휘어 있는 각(rad), share는 핑거에서 거기까지 가는 물림들이 넘겨주는 비율이다. */
const bent: Bent[] = [
  ...Object.entries(handle.springs).map(([id, mesh]): Bent => ({
    id, object: mesh, blade: mesh.geometry.userData.blade as Blade, rest: mesh.rotation.z,
    set: id === 'midnight' ? FLICK_SPRING_SET : id === 'bascule' ? BASCULE_SPRING.set : A.preload, share: 1,
  })),
  // 히브리력의 해마다 도는 축은 짝 휠 한 물림, 프로그램 링은 네 물림을 지나 돈다.
  ...Object.entries(hebrew.springs).map(([id, mesh]): Bent => ({
    id: `heb:${id}`, object: mesh, blade: mesh.geometry.userData.blade as Blade, rest: mesh.rotation.z, set: A.preload,
    share: A.mesh ** ({ golden: 1, kippur: 1, kippurLever: 1, lengthLever: 4, leapLever: 4 }[id] ?? 0),
  })),
  // 연도 핑거는 월 스타에서 여덟 물림 떨어져 있다.
  { id: 'year', object: year.spring, blade: year.spring.geometry.userData.blade as Blade, rest: year.spring.rotation.z, set: A.preload, share: A.mesh ** 8 },
  ...[...[CAL_IDS.monthEndBeak, CAL_IDS.weekBeak].map((id) => [id, handle.objects[id]] as const), [HEB_IDS.monthEndBeak, hebrew.objects[HEB_IDS.monthEndBeak]] as const]
    .map(([id, object]): Bent => ({ id, object, blade: (object as THREE.Mesh).geometry.userData.blade as Blade, rest: 0, set: 0, share: 1 })),
];
const midnight = bent.find((b) => b.id === 'midnight')!;
const others = bent.filter((b) => b !== midnight);
/** 날짜 레버 스프링은 16일 자리를 기준으로 달려 있어, 가장 덜 휜 1일까지의 각을 더해 센다. */
const angleOf = (b: Bent): number => (
  b.set + Math.abs(b.object.rotation.z - b.rest - (b.id === 'dateLever' ? -15 * DATE_LEVER_STEP * (b.object.userData.leverGain as number) : 0))
);
const energyOf = (b: Bent): number => bladeEnergy(b.blade, Math.max(1e-6, angleOf(b))) / b.share;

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
    ['로쉬 하샤나 전날', 2026, 9, 11], ['욤 키푸르 캠이 넘어가는 티슈레이 30일', 2026, 10, 11], ['아다르 1을 건너뛰는 밤이 겹친 28일 2월 끝', 2025, 2, 28],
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

interface Pushed {
  star: IndexStar; center: Pt; jumper: Jumper; spin: 1 | -1; node: string;
  /** 스타를 미는 축과, 구동 진행(0~1)마다의 핑거. */
  by: Pt; loopAt: (x: number) => Pt[];
  /** 스타가 끌고 가는 것들: 그 스타의 축이나 캠에서 힘을 받는 판스프링. */
  loads: readonly string[];
}
const cal = (key: CalStar, by: Pt, loopAt: Pushed['loopAt'], loads: readonly string[]): Pushed => (
  { star: CAL_STAR[key], center: CAL_AXIS[key], jumper: CAL_JUMPER[key], spin: CAL_SPIN[key], node: CAL_IDS[`${key}Star`], by, loopAt, loads });
const heb = (key: HebStar, by: Pt, loopAt: Pushed['loopAt'], loads: readonly string[]): Pushed => (
  { star: HEB_STAR[key], center: HEB_STAR_AXIS[key], jumper: HEB_JUMPER[key], spin: HEB_SPIN[key], node: HEB_IDS[`${key}Star`], by, loopAt, loads });
const byDateFinger = (x: number): Pt[] => placed(dateFingerLoop(), FLICK_START + FLICK * x, CAL_AXIS.finger);
const byYearFinger = (key: keyof typeof HEB_YEAR_FINGER) => (x: number): Pt[] => (
  placed(hebYearFingerLoop(key), hebYearFingerAngle(key) - (HEB_YEAR_FINGER[key].step + x) * hebMonthPitch, HEB_AXIS.twin));
/** 판스프링의 이름 → 그 점퍼가 붙드는 스타. */
const STARS: Readonly<Record<string, Pushed>> = {
  date: cal('date', CAL_AXIS.finger, byDateFinger, ['dateLever', 'weekLever', 'month', 'bascule']),
  day: cal('day', CAL_AXIS.finger, byDateFinger, ['week', CAL_IDS.weekBeak]),
  month: cal('month', CAL_AXIS.date, (x) => placed(monthFingerLoop(), MONTH_FINGER_ANGLE + (1 - x) * datePitch, CAL_AXIS.date), ['bascule', 'year']),
  week: cal('week', CAL_AXIS.day, (x) => placed(weekFingerLoop(), WEEK_FINGER_ANGLE + (1 - x) * dayPitch, CAL_AXIS.day), []),
  year: {
    star: YEAR_STAR, center: YEAR_AXIS.star, jumper: YEAR_JUMPER, spin: YEAR_SPIN, node: YEAR_IDS.star, by: YEAR_AXIS.finger,
    loopAt: (x) => yearFingerAt(11 + x), loads: [],
  },
  'heb:date': heb('date', HEB_AXIS.finger, (x) => placed(hebDateFingerLoop(), hebFingerAt(x), HEB_AXIS.finger), ['heb:month']),
  'heb:month': heb('month', HEB_AXIS.date, (x) => placed(hebMonthFingerLoop(), HEB_MONTH_FINGER_ANGLE + (1 - x) * hebDatePitch, HEB_AXIS.date),
    ['heb:golden', 'heb:kippur', 'heb:lengthLever', 'heb:leapLever']),
  'heb:golden': heb('golden', HEB_AXIS.twin, byYearFinger('golden'), []),
  'heb:kippur': heb('kippur', HEB_AXIS.twin, byYearFinger('kippur'), ['heb:kippurLever']),
};

describe('점퍼', () => {
  /** 점퍼가 돕지 않을 때 핑거가 스타를 밀어 올리는 끝(칸). */
  const pushed = ({ star, center, jumper, spin, by, loopAt }: Pushed): number => {
    const toward = direction(center, by);
    let s = 0;
    for (let i = 1; i <= 480; i += 1) {
      const loop = loopAt(i / 480);
      while (!clearOfTeeth(star, center, toward, jumper.seat + spin * s * starPitch(star), [loop]) && s < 1) s += 0.002;
    }
    return s;
  };
  const ends = Object.fromEntries(Object.entries(STARS).map(([key, s]) => [key, pushed(s)]));

  it('핑거가 어느 스타든 이끝 너머까지 밀어 올린다', () => {
    for (const [key, s] of Object.entries(STARS)) expect(ends[key], key).toBeGreaterThan(s.jumper.peak + 0.05);
  });

  it.each([
    ['평일', 2026, 12, 15], ['고리가 올라가는 4일', 2027, 1, 4], ['31일 달 끝', 2026, 12, 31], ['28일 2월 끝', 2027, 2, 28], ['29일 2월 끝', 2028, 2, 29],
    ['30일 달 끝', 2027, 4, 30], ['일요일', 2026, 12, 13], ['52주 해의 마지막 일요일', 2025, 12, 28], ['53주 해의 마지막 일요일', 2027, 1, 3],
    ['로쉬 하샤나 전날', 2026, 9, 11], ['평년에서 윤년으로 가는 로쉬 하샤나 전날', 2028, 9, 20], ['캠이 낮아지는 티슈레이 30일', 2026, 10, 11],
    ['캠이 높아지는 티슈레이 30일', 2027, 10, 31], ['아다르 1을 건너뛰는 밤', 2026, 2, 17], ['29일 달 끝', 2027, 1, 8],
  ])('%s 밤, 핑거가 놓은 뒤에는 점퍼 혼자서 스타와 거기 딸린 레버를 끝까지 옮긴다', (_, y, m, d) => {
    const start = calendarDriveMs(y, m, d, 0, 0, 0) + DAY - FLICK_MS;
    for (const [key, { star, node, loads }] of Object.entries(STARS)) {
      const progress = (): number => (Math.abs(graph.evaluate(ms).get(node)!) * star.teeth) / (2 * Math.PI);
      let ms = start + FLICK_MS;
      const end = Math.round(progress());
      const jumper = bent.find((b) => b.id === key)!;
      const pulled = bent.filter((b) => loads.includes(b.id));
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
    for (const [y, m, d] of [[2028, 2, 29], [2027, 2, 28], [2026, 12, 31], [2025, 12, 28], [2027, 1, 28], [2027, 1, 30], [2026, 12, 13], [2026, 9, 11], [2026, 10, 11], [2027, 1, 8]]) {
      for (let i = 0; i <= 60; i += 1) look(calendarDriveMs(y, m, d, 0, 0, 0) + DAY - FLICK_MS * (1 - i / 60));
    }
    for (let i = 0; i <= 48; i += 1) look(calendarDriveMs(2026, 12, 15, 0, 0, 0) + (i / 48) * DAY * 0.9999);
    for (const b of bent) {
      expect(most.get(b.id)!, b.id).toBeGreaterThan(b.set);
      expect(bladeStrain(b.blade, most.get(b.id)!), b.id).toBeLessThan(0.01);
    }
  });
});
