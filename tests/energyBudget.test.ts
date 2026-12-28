// Q9c 에너지 수지 게이트 — 태엽 셋의 힘만으로 밸런스·케이지·크로노·캘린더·해머가 끝까지 움직이는지 실물 치수로 계산한다
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import {
  ALARM_MAX_HOURS, ALARM_STRIKES_PER_HOUR, MOVEMENT_BARREL_TURNS, MOVEMENT_MAX_HOURS, STRIKING_MAX_HOURS, STRIKING_STRIKES_PER_HOUR,
} from '../src/core/timeEngine';
import { KEYLESS_TEETH as T } from '../src/movement/modules/keyless';
import { BEAT_HZ } from '../src/geometry/escapement';
import { BASE, PoseRig, REFERENCE_TIME } from './interference/poses';
import { densities, frictionLoad, reducedInertia } from './energy/bodies';
import {
  ASSUMED as A, balanceFrequency, bladeEnergy, bladeStrain, settledAmplitude, springTorque, yieldTorque, type Blade,
} from './energy/budget';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

const mats = createMaterials();
const movement = createMovement(mats);
const rho = densities(mats);
const rig = new PoseRig(movement);
const { escapement } = movement.tourbillon;

/** 케이지 한 바퀴(1분)가 배럴 몇 바퀴인지의 역수: 배럴 한 바퀴에 케이지가 도는 바퀴 수. */
const CAGE_PER_BARREL = (MOVEMENT_MAX_HOURS * 60) / MOVEMENT_BARREL_TURNS;
/**
 * 케이지가 q(rad) 돈 시각의 자세. 박자 한가운데(휠이 잠긴 때)에서 시작한다. 크로노그래프는 시간이 되감기면 귀령으로 알므로, 구간을
 * 새로 잴 때마다(q가 0) 1초 뒤로 넘어가 늘 앞으로만 흘린다.
 */
let origin = 0;
let shown = 0;
const pose = (q: number): void => {
  if (q === 0) origin += 1;
  const seconds = origin + (q / TWO_PI) * 60;
  rig.app.chrono.tick(seconds - shown);
  shown = seconds;
  rig.settle({ ...BASE, now: new Date(REFERENCE_TIME.getTime() + 50 + seconds * 1000) }, 1);
};
const BEAT = (TWO_PI / 60) / (2 * BEAT_HZ);
/** 따로 진동하는 부품(밸런스·포크·헤어스프링)은 트레인이 끌고 가는 관성에 넣지 않는다. */
const oscillating = new Set<THREE.Object3D>([escapement.balance, escapement.palletFork, escapement.hairspring]);

/** 트레인이 한 박자에 끌고 가는 모든 것: 케이지로 환산한 관성(g·mm²)과 배럴로 환산한 마찰 토크(N·mm). */
function trainLoad(): { inertia: number; friction: number } {
  const skip = (o: THREE.Object3D): boolean => oscillating.has(o);
  return {
    inertia: reducedInertia(movement.group, rho, pose, 0, BEAT, skip),
    friction: frictionLoad(movement.group, rho, pose, 0, BEAT, A.friction * A.pivotRadius, skip) * CAGE_PER_BARREL,
  };
}

const idle = trainLoad();
rig.app.chrono.start();
// 컬럼 휠이 멈추고 클러치가 다 물린 뒤에 잰다.
for (let i = 0; i < 12; i += 1) pose(0);
const timing = trainLoad();
rig.app.chrono.stop();

const balanceInertia = reducedInertia(escapement.balance, rho, (q) => { escapement.balance.rotation.z = q; }, 0, 1e-3);
/** 두 배럴이 나란히 센터 피니언을 민다. */
const barrelTorque = (level: number): number => (
  movement.movementBarrels.reduce((sum, b) => sum + springTorque(b.mainspring, level), 0) * A.coil
);
const amplitude = (level: number, load: { inertia: number; friction: number }, q: number): number => {
  const cage = ((barrelTorque(level) - load.friction) * A.mesh ** 4 * A.cageMeshes) / CAGE_PER_BARREL;
  return settledAmplitude(cage, load.inertia, balanceInertia, q) / DEG;
};

describe('태엽', () => {
  it('만충에서도 탄성 한계 안에서 휜다', () => {
    for (const [name, b] of [
      ['무브먼트', movement.movementBarrels[0]], ['타격', movement.strikingBarrel], ['알람', movement.alarmBarrel],
    ] as const) expect(springTorque(b.mainspring, 1), name).toBeLessThan(yieldTorque(b.mainspring));
  });

  it('크라운을 손가락 두 개로 감을 만한 힘이다', () => {
    const size = new THREE.Box3().setFromObject(movement.crown).getSize(new THREE.Vector3());
    const alarmSize = new THREE.Box3().setFromObject(movement.alarmCrown).getSize(new THREE.Vector3());
    const crownRadius = Math.max(size.x, size.z) / 2;
    const alarmRadius = alarmSize.z / 2;
    const forces = {
      무브먼트: (2 * springTorque(movement.movementBarrels[0].mainspring, 1) * T.windingPinion) / T.ratchetWheel / A.mesh ** 4 / crownRadius,
      타격: (springTorque(movement.strikingBarrel.mainspring, 1) * T.windingPinion) / T.strikingRatchetWheel / A.mesh ** 5 / crownRadius,
      알람: (springTorque(movement.alarmBarrel.mainspring, 1) * T.alarmWindingPinion * T.alarmWindingWheelPinion)
        / T.alarmWindingWheel / T.alarmRatchetWheel / A.mesh ** 2 / alarmRadius,
    };
    for (const [name, f] of Object.entries(forces)) expect(f, name).toBeLessThan(3);
  });
});

describe('밸런스', () => {
  it('헤어스프링과 밸런스가 2.5Hz로 떤다', () => {
    expect(balanceFrequency(balanceInertia)).toBeCloseTo(BEAT_HZ, 1);
  });

  it('만충에서 임펄스 주얼이 포크 뒤를 칠 만큼 넘치지 않는다', () => {
    expect(amplitude(1, idle, A.qHigh)).toBeLessThan(315);
  });

  it('60시간 끝에서 크로노그래프까지 돌고 있어도 케이지 셋을 박자마다 출발시키며 180° 넘게 떤다', () => {
    expect(amplitude(0, timing, A.qLow)).toBeGreaterThan(180);
  });
});

describe('판스프링', () => {
  /** 하룻밤(자정 앞뒤)과 한 해를 훑으며 판스프링마다 휜 각을 적는다. */
  const blades = movement.parts.flatMap((p) => {
    const found: Array<{ id: string; mesh: THREE.Object3D; blade: Blade; angles: number[] }> = [];
    p.object.traverse((o) => {
      const blade = (o as THREE.Mesh).geometry?.userData.blade as Blade | undefined;
      if (blade) found.push({ id: p.id, mesh: o, blade, angles: [] });
    });
    return found;
  });
  const sample = (now: Date): void => {
    rig.settle({ ...BASE, now }, 1);
    movement.group.updateMatrixWorld(true);
    for (const b of blades) {
      const e = b.mesh.matrixWorld.elements;
      const raw = Math.atan2(e[1], e[0]);
      const last = b.angles[b.angles.length - 1] ?? raw;
      b.angles.push(last + Math.atan2(Math.sin(raw - last), Math.cos(raw - last)));
    }
  };
  /** 그 밤에 판스프링을 휘느라 쓴 에너지(mJ). 되튀는 몫은 돌려받지 못한다. */
  const night = (midnight: string): number => {
    const end = new Date(midnight).getTime();
    const from = blades.map((b) => b.angles.length);
    for (let s = -90; s <= 2; s++) sample(new Date(end + s * 1000));
    return blades.reduce((sum, b, i) => {
      const a = b.angles.slice(from[i]);
      const rest = a[0];
      let used = 0;
      for (let k = 1; k < a.length; k++) {
        used += Math.max(0, bladeEnergy(b.blade, Math.abs(a[k] - rest) + A.preload) - bladeEnergy(b.blade, Math.abs(a[k - 1] - rest) + A.preload));
      }
      return sum + used;
    }, 0);
  };

  it('가장 바쁜 밤의 달력 넘김도 하루치 동력의 5%를 넘지 않는다', () => {
    const nights = ['2027-02-28T15:00:00Z', '2027-12-31T15:00:00Z', '2027-10-01T15:00:00Z'].map(night);
    const daily = barrelTorque(0) * TWO_PI * MOVEMENT_BARREL_TURNS * (24 / MOVEMENT_MAX_HOURS);
    expect(Math.min(...nights)).toBeGreaterThan(0);
    expect(Math.max(...nights) / A.mesh ** 6).toBeLessThan(daily * 0.05);
  });

  it('한 해 동안 어느 판스프링도 변형률 1%를 넘게 휘지 않는다', () => {
    for (let d = 0; d < 366; d += 6) sample(new Date(Date.UTC(2027, 0, 1 + d, 3)));
    for (const { id, blade, angles } of blades) {
      const swing = angles.reduce((m, x) => Math.max(m, x), -Infinity) - angles.reduce((m, x) => Math.min(m, x), Infinity);
      expect(bladeStrain(blade, swing + A.preload), id).toBeLessThan(0.01);
    }
  });
});

describe('타종과 알람', () => {
  /** 공이 제대로 울리는 해머 머리의 속도(mm/s). */
  const HEAD_SPEED = 1500;
  const HEAD_REACH = 9.5;
  /** 배럴에서 해머까지 넘어오는 비율(물림 셋과 핀이 레버를 드는 마찰). 나머지 절반 넘게는 거버너가 속도를 지키는 데 쓴다. */
  const LIFT = A.mesh ** 3 * 0.5;
  const hammer = movement.hammers[0];
  const J = reducedInertia(hammer, rho, (q) => { hammer.rotation.x = q; }, 0, 1e-3);
  const blow = (0.5 * J * 1e-6 * (HEAD_SPEED / HEAD_REACH) ** 2); // mJ

  it('마지막 한 시간에도 배럴이 해머를 울릴 만큼 들고, 그만큼이 거버너 몫으로 남는다', () => {
    const cases = [
      ['타격', movement.strikingBarrel, STRIKING_MAX_HOURS * STRIKING_STRIKES_PER_HOUR],
      ['알람', movement.alarmBarrel, ALARM_MAX_HOURS * ALARM_STRIKES_PER_HOUR],
    ] as const;
    for (const [name, b, strikes] of cases) {
      const perStrike = springTorque(b.mainspring, 0) * A.coil * ((TWO_PI * b.turns) / strikes);
      expect(perStrike * LIFT, name).toBeGreaterThan(blow * 2);
    }
  });
});
