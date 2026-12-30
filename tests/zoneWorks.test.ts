// 크라운의 가운데 자리(C)가 제2시간대 시침과 도시 디스크를 돌리는 구동 검증 — 요크가 한쪽씩 물리는지, 이의 힘이 요크를 붙잡고 놓는지, 크라운을 돌린 만큼 가는지, 도는 동안 부딪히지 않는지
import { describe, it, expect } from 'vitest';
import { WORLD_CITIES } from '../src/core/cities';
import { SecondZone } from '../src/core/secondZone';
import { DISPLAY_DISCS, markInWindow } from '../src/dials/displayDiscs';
import { HAND_MODULE, HAND_WHEEL_THICKNESS } from '../src/geometry/handWheel';
import { CrownController } from '../src/interaction/crown';
import { createMovement } from '../src/movement/assembly';
import { jumperSpring, starPitch } from '../src/movement/modules/indexWorks';
import { direction, distance, type Pt } from '../src/movement/modules/planarContact';
import {
  CITY_STAR, ZONE_AXES, ZONE_ROCKER, ZONE_SEAT, ZONE_STOP, ZONE_TEETH as T, zonePinionAt, type ZoneJob,
} from '../src/movement/modules/zoneLayout';
import { CITIES_PER_CROWN_TURN, CITY_JUMPER, ZONE_HOURS_PER_CROWN_TURN, ZONE_IDS } from '../src/movement/modules/zoneWorks';
import { createMaterials } from '../src/scene/materials';
import type { SceneHandle } from '../src/scene/scene';
import { densities, frictionLoad } from './energy/bodies';
import { ASSUMED as A, bladeEnergy, bladeStrain } from './energy/budget';
import { auditSolids, collectSolids, updateSolids } from './interference/audit';
import { BASE, PoseRig, POSES } from './interference/poses';
import { MotionLog, classify } from './interference/rules';

const WHEELS = { hour: { pinion: T.hourPinion, wheel: T.hour, axis: ZONE_AXES.hour }, city: { pinion: T.cityPinion, wheel: T.city, axis: ZONE_AXES.city } } as const;
const JOBS: readonly ZoneJob[] = ['hour', 'city'];
const unit = (a: Pt, b: Pt): Pt => [Math.cos(direction(a, b)), Math.sin(direction(a, b))];
const mats = createMaterials();

describe('요크', () => {
  /** 피니언과 휠의 축간 거리에서 피치 반지름의 합을 뺀 값(모듈 단위). 2를 넘으면 이끝끼리도 닿지 않는다. */
  const apart = (job: ZoneJob, rocker: number): number => (
    distance(zonePinionAt(job, rocker), WHEELS[job].axis) / HAND_MODULE - (WHEELS[job].pinion + WHEELS[job].wheel) / 2);

  it('한쪽 끝에서는 그쪽 피니언만 물리고, 가운데에서는 둘 다 이끝에서 벗어난다', () => {
    for (const [job, other] of [['hour', 'city'], ['city', 'hour']] as const) {
      expect(apart(job, ZONE_SEAT[job].home), job).toBeCloseTo(0, 9);
      expect(apart(other, ZONE_SEAT[job].home), job).toBeGreaterThan(2);
      expect(apart(job, ZONE_SEAT[job].clear), job).toBeCloseTo(2, 9);
    }
    expect(ZONE_SEAT.hour.clear).toBeGreaterThan(ZONE_SEAT.city.clear);
    expect(distance(ZONE_STOP, ZONE_AXES.drive)).toBeCloseTo(ZONE_ROCKER.stop.orbit, 9);
  });

  it('크라운을 돌리는 동안에는 이의 힘이 요크를 멈춤 핀에 눌러 두고, 크라운을 놓으면 나아가는 시침이 피니언을 밀어낸다', () => {
    const tan = Math.tan((20 * Math.PI) / 180);
    for (const job of JOBS) {
      const { home, clear } = ZONE_SEAT[job];
      // 요크는 구동 휠이 도는 쪽으로 기울어 물린다.
      const spin = Math.sign(home - clear);
      for (const rocker of [home, (home + clear) / 2, clear]) {
        const at = zonePinionAt(job, rocker);
        const [u, w] = [unit(ZONE_AXES.drive, at), unit(at, WHEELS[job].axis)];
        const along = 1 + u[0] * w[0] + u[1] * w[1];
        const cross = u[0] * w[1] - u[1] * w[0];
        // 구동 휠이 밀 때 물리는 쪽으로, 상대 휠이 밀 때 빠지는 쪽으로 요크에 걸리는 토크를 이의 힘과 팔로 나눈 값.
        expect(along - spin * tan * cross, `${job} 물림`).toBeGreaterThan(0.2);
        expect(along + spin * tan * cross, `${job} 이탈`).toBeGreaterThan(0.2);
      }
    }
  });
});

describe('크라운을 한 번 당겨 돌리면', () => {
  const movement = createMovement(mats);
  const rig = new PoseRig(movement);
  const { app } = rig;
  const { engine } = app;
  const crown = new CrownController({} as SceneHandle, movement, engine, app.secondZone, { addEventListener: () => {} } as unknown as HTMLElement);
  const now = new Date('2026-12-14T03:17:42.250Z');
  const [ring] = DISPLAY_DISCS.find((d) => d.key === 'secondCity')!.rings;
  const { zoneWorks, keyless } = movement;
  const frame = (dt = 1 / 60): void => {
    crown.update(dt, false);
    rig.settle({ ...BASE, now, crownPosition: engine.crownPosition }, 1, dt);
  };
  /** 요크가 물리고 난 뒤로 크라운이 돈 바퀴 수. */
  const turnsOf = (city: string): { turned: number; seconds: number } => {
    crown.setSecondCity(WORLD_CITIES.find((c) => c.name === city)!);
    let turned = 0;
    let frames = 0;
    do {
      const before = { offset: app.secondZone.offsetMs, city: app.secondZone.cityTurn, stem: keyless.stemAngle };
      frame();
      frames += 1;
      if (before.offset !== app.secondZone.offsetMs || before.city !== app.secondZone.cityTurn) turned += Math.abs(keyless.stemAngle - before.stem) / (2 * Math.PI);
    } while (engine.crownPosition === 'zone' && frames < 3000);
    for (let i = 0; i < 60; i += 1) frame();
    return { turned, seconds: frames / 60 };
  };

  it('도시 디스크와 시침이 그 도시로 가고, 크라운은 기어비대로 돈 뒤 들어간다', () => {
    frame();
    for (const name of ['London', 'Tokyo', 'Dhaka', 'New York']) {
      const city = WORLD_CITIES.find((c) => c.name === name);
      if (!city) continue;
      const steps = app.secondZone.stepsTo(city, now);
      const { turned, seconds } = turnsOf(name);
      expect(engine.crownPosition).toBe('winding');
      expect(app.secondZone.stepsTo(city, now)).toEqual({ cities: 0, hours: 0 });
      const { mark, off } = markInWindow(ring, movement.dials.back.discs.secondCity.mesh.rotation.z);
      expect(mark.text, name).toEqual({ ko: city.nameKo, en: city.name });
      expect(off, name).toBeLessThan(0.01);
      expect(turned, name).toBeCloseTo(steps.cities / CITIES_PER_CROWN_TURN + steps.hours / ZONE_HOURS_PER_CROWN_TURN, 1);
      expect(seconds, name).toBeLessThan(12);
    }
  });

  it('휠로 한 칸 굴리면 시침이나 도시만 꼭 한 칸 간다', () => {
    crown.pull();
    expect(engine.crownPosition).toBe('zone');
    const pending = (crown as unknown as { pending: Record<ZoneJob, number> }).pending;
    for (const [job, per] of [['hour', ZONE_HOURS_PER_CROWN_TURN], ['city', CITIES_PER_CROWN_TURN], ['hour', ZONE_HOURS_PER_CROWN_TURN]] as const) {
      const { offsetMs, cityTurn } = app.secondZone;
      pending[job] += 1 / per;
      for (let i = 0; i < 90; i += 1) frame();
      expect(app.secondZone.offsetMs - offsetMs, job).toBeCloseTo(job === 'hour' ? 3600000 : 0, 3);
      expect(app.secondZone.cityTurn - cityTurn, job).toBeCloseTo(job === 'city' ? 1 : 0, 9);
      expect(zoneWorks.rockerAngle, job).toBeCloseTo(ZONE_SEAT[job].home, 9);
    }
    crown.pull();
    crown.pull();
    expect(engine.crownPosition).toBe('winding');
  });

  it('놓아둔 요크는 시침이 가는 만큼 밀려나 떨어지고, 그동안 크라운으로 이어진 열은 서 있다', () => {
    const at = (minutes: number): number => {
      rig.settle({ ...BASE, now: new Date(now.getTime() + minutes * 60000) }, 1);
      return zoneWorks.rockerAngle;
    };
    const shaft = zoneWorks.shaftAngle;
    const angles = Array.from({ length: 61 }, (_, i) => at(i));
    angles.slice(1).forEach((a, i) => expect(a).toBeLessThanOrEqual(angles[i] + 1e-9));
    expect(angles.at(-1)).toBeCloseTo(ZONE_SEAT.hour.clear, 9);
    expect(zoneWorks.shaftAngle).toBeCloseTo(shaft, 6);
  });
});

describe('제2시간대의 값', () => {
  it('도시로 맞출 때는 앞으로만 돌리고, 이미 맞은 쪽은 돌리지 않는다', () => {
    const winter = new Date('2026-12-14T03:00:00Z');
    const find = (name: string) => WORLD_CITIES.find((c) => c.name === name)!;
    const zone = new SecondZone(find('New York'), winter);
    expect(zone.offsetMs).toBe(-5 * 3600000);
    expect(zone.stepsTo(find('London'), winter)).toEqual({ cities: WORLD_CITIES.indexOf(find('London')) - WORLD_CITIES.indexOf(find('New York')), hours: 5 });
    expect(zone.stepsTo(find('New York'), winter)).toEqual({ cities: 0, hours: 0 });
    // 서머타임이 시작되어도 시침은 그대로라, 손으로 한 시간 옮긴다.
    expect(zone.stepsTo(find('New York'), new Date('2027-07-01T03:00:00Z'))).toEqual({ cities: 0, hours: 1 });
    zone.cityTurn -= 1e-12;
    expect(zone.stepsTo(find('New York'), winter).cities).toBe(0);
  });
});

describe('도시 점퍼', () => {
  const { length, width, gain } = jumperSpring(CITY_JUMPER, 2.8, 3.6);
  const blade = { length, width, thickness: HAND_WHEEL_THICKNESS };
  const bend = (progress: number): number => Math.abs(gain) * CITY_JUMPER.lift(progress) + A.preload;

  it('크라운을 놓으면 디스크를 끌고 골로 떨어져 도시 이름을 창 가운데에 세우고, 날은 1% 안에서 휜다', () => {
    const movement = createMovement(mats);
    const rig = new PoseRig(movement);
    const step = starPitch(CITY_STAR);
    const drag = frictionLoad(movement.group, densities(mats), (q) => {
      rig.app.secondZone.cityTurn = q / step;
      rig.settle({ ...BASE, crownPosition: 'winding' }, 1);
    }, 0, step, A.friction * A.pivotRadius);
    const h = 1e-3;
    const torque = (x: number): number => (bladeEnergy(blade, bend(x - h)) - bladeEnergy(blade, bend(x + h))) / (2 * h * step);
    const falling = [0.1, 0.4, 0.7, 0.95].map((k) => CITY_JUMPER.peak + k * (1 - CITY_JUMPER.peak)).map(torque);
    expect(drag).toBeGreaterThan(0);
    expect(Math.min(...falling) * A.sliding).toBeGreaterThan(drag * 3);
    expect(Math.max(...Array.from({ length: 101 }, (_, i) => bladeStrain(blade, bend(i / 100))))).toBeLessThan(0.01);
    // 고비를 넘기는 데 크라운에서 드는 힘: 크라운 반지름 5mm에서 손가락으로 넉넉한 만큼이다.
    const climb = Math.max(...Array.from({ length: 60 }, (_, i) => -torque(0.01 + (i / 60) * CITY_JUMPER.peak)));
    expect((climb * CITIES_PER_CROWN_TURN) / CITY_STAR.teeth / A.sliding / A.mesh ** 7 / 5).toBeLessThan(3);
  });
});

describe('도는 동안의 간섭', () => {
  it('요크가 건너가고, 도시와 시침을 돌리고, 시침이 피니언을 밀어내는 동안 무엇도 파고들지 않는다', () => {
    const movement = createMovement(mats);
    const solids = collectSolids(movement);
    const roots = [movement.group, movement.caseGroup];
    const rig = new PoseRig(movement);
    const { zoneWorks } = movement;
    const { secondZone } = rig.app;
    POSES[0].apply(rig);
    const input = { ...BASE, crownPosition: 'zone' as const };
    rig.settle(input, 20, 0.1);
    updateSolids(roots, solids);
    const ids = new Set<string>([...Object.values(ZONE_IDS), 'backSecondCityDisc']);
    const partOf = (id: string): string => /^hw:[^@]+@([^#]+)#/.exec(id)?.[1] ?? id.split('/')[0].split('#')[0];
    const own = new Set(solids.filter((s) => ids.has(partOf(s.id))));
    const motion = new MotionLog();
    const raw: Array<{ label: string; p: ReturnType<typeof auditSolids>[number] }> = [];
    const look = (label: string): void => {
      updateSolids(roots, solids);
      motion.record(solids);
      for (const p of auditSolids(solids, { only: own })) raw.push({ label, p });
    };
    look('가운데');
    for (const [job, turn] of [
      ['city', (k: number) => { secondZone.cityTurn += k; }], ['hour', (k: number) => { secondZone.offsetMs += k * 3600000; }],
    ] as const) {
      // 요크가 기우는 동안: 이를 찾는 몫까지 잘게 나눠 물릴 때까지 본다.
      for (let i = 0; i < 40 && !zoneWorks.engage(job); i += 1) rig.settle(input, 1, 0.02), look(`${job} 물리기 ${i}`);
      for (let i = 1; i <= 8; i += 1) {
        expect(zoneWorks.engage(job)).toBe(true);
        turn(1 / 8);
        rig.settle(input, 1, 0.02);
        look(`${job} ${i}/8`);
      }
    }
    // 시침이 저 혼자 가며 피니언을 밀어낸다.
    for (let i = 1; i <= 10; i += 1) rig.settle({ ...input, now: new Date(BASE.now.getTime() + i * 5 * 60000) }, 1), look(`밀려나기 ${i * 5}분`);
    expect(zoneWorks.rockerAngle).toBeCloseTo(ZONE_SEAT.hour.clear, 9);
    const found = new Map<string, string>();
    for (const { label, p } of raw) {
      if (classify(p, { motion, skipGeometric: false }) === null && !found.has(`${p.a.id} | ${p.b.id}`)) {
        found.set(`${p.a.id} | ${p.b.id}`, `${p.a.id} | ${p.b.id} 깊이 ${p.depth.toFixed(3)} (${label})`);
      }
    }
    expect([...found.values()]).toEqual([]);
  }, 300_000);
});
