// 타격 배럴의 가득 감김 분리 장치(strikingStop) 검증 — 스타가 칸을 잃지 않는지, 가득 직전에만 요크를 빼는지, 크라운을 더 돌려도 태엽이 그대로인지, 그 일을 손의 힘이 다 하는지
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { KEYLESS_MODULE, KEYLESS_POS as P, KEYLESS_TEETH as T, ROCKER_SWING } from '../src/movement/modules/keyless';
import { CARRIER_SPAN, readCarriers } from '../src/movement/modules/powerReserve';
import { distance, type Pt } from '../src/movement/modules/planarContact';
import {
  rockerLimit, rockerPinAt, stopFingerClear, stopPushed, stopStarAt, StopStarDriver, STOP_ARM, STOP_CAM, STOP_COUNT, STOP_FINGER, STOP_FLIP,
  STOP_IDS, STOP_JUMPER, STOP_LEVER_AXIS, STOP_LEVER_TRAVEL, STOP_RETURN, STOP_SPIN, STOP_STAR, STOP_STAR_AXIS, STOP_TAIL,
} from '../src/movement/modules/strikingStop';
import { STRIKING_BARREL_TURNS } from '../src/core/timeEngine';
import { starPitch } from '../src/movement/modules/indexWorks';
import { BASE, PoseRig } from './interference/poses';
import { ASSUMED as A, bladeEnergy, bladeStrain, springTorque, type Blade } from './energy/budget';

const PITCH = starPitch(STOP_STAR);
const SPAN = CARRIER_SPAN.striking;
/** 마지막 칸으로 moved만큼 간 스타에서 지레의 각과, 그 지레가 막는 요크의 끝. */
const leverAt = (moved: number): number => STOP_CAM.leverAngle(STOP_SPIN * (STOP_COUNT - 1 + moved) * PITCH);
const limitAt = (moved: number): number => rockerLimit(leverAt(moved));

const xy = ({ x, y }: { x: number; y: number }): Pt => [x, y];
const WHEEL = xy(P.strikingWindingWheel1);
/** 요크가 swing에 있을 때 타격 감기 피니언과 휠 1의 접촉비. 1보다 작으면 이가 하나도 맞닿지 않는 순간이 있고, 0이면 다 빠진 것이다. */
function contactRatio(swing: number): number {
  const d = distance(rockerPinAt(swing), WHEEL);
  const radii = [T.strikingWindingPinion, T.strikingWindingWheel1].map((z) => (z * KEYLESS_MODULE) / 2);
  const [a, b] = radii;
  if (d >= a + b + 2 * KEYLESS_MODULE) return 0;
  const cos = Math.cos((20 * Math.PI) / 180);
  const path = radii.reduce((sum, r) => sum + Math.sqrt((r + KEYLESS_MODULE) ** 2 - (r * cos) ** 2), 0) - Math.sqrt(d * d - ((a + b) * cos) ** 2);
  return path / (Math.PI * KEYLESS_MODULE * cos);
}

describe('핑거와 스타', () => {
  it('태엽이 비었을 때부터 가득 감길 때까지 핑거가 네 번 지난다', () => {
    expect(STOP_COUNT).toBe(4);
    expect(new StopStarDriver().update(-SPAN)).toBe(0);
    expect(new StopStarDriver().update(0)).toBe(STOP_COUNT);
  });

  it('점퍼가 넘길 자리까지 핑거가 이를 밀고, 넘어간 스타의 다음 이는 건드리지 않는다', () => {
    expect(stopPushed(STOP_FLIP)).toBeGreaterThanOrEqual(STOP_JUMPER.peak - 1e-3);
    expect(stopPushed(-STOP_RETURN)).toBeGreaterThanOrEqual(1 - STOP_JUMPER.peak - 0.02);
    for (let phi = STOP_FLIP; phi < Math.PI; phi += 0.02) expect(stopFingerClear(phi, 1), phi.toFixed(2)).toBe(true);
  });

  it('감다가 울리기를 되풀이해도 스타가 칸을 잃지 않는다', () => {
    const driver = new StopStarDriver();
    /** 핑거가 스타 곁을 벗어난 자리에서, 가득에서 잰 각만으로 정해지는 칸. */
    const due = (at: number): number => new StopStarDriver().update(at);
    let at = 0;
    let last = driver.update(at);
    let rand = 7;
    for (let run = 0; run < 400; run += 1) {
      rand = (rand * 16807) % 2147483647;
      const to = -SPAN * ((rand % 1000) / 999) ** 2;
      for (const step = Math.sign(to - at) * 0.05; Math.abs(to - at) > 0.05; at += step) {
        const seat = driver.update(at);
        expect(Math.abs(seat - last)).toBeLessThanOrEqual(1);
        last = seat;
        const star = stopStarAt(at, seat);
        // 핑거에서 떨어진 스타는 제 칸에 앉아 있다.
        if (Math.abs(star - seat) < 1e-9 && due(at - 1) === due(at + 1)) expect(seat).toBe(due(at));
      }
    }
  });
});

describe('캠과 지레', () => {
  it('마지막 칸으로 가기 전에는 지레가 서 있고, 요크를 막지 않는다', () => {
    for (let n = 0; n <= STOP_COUNT - 1; n += 0.02) expect(STOP_CAM.leverAngle(STOP_SPIN * n * PITCH), n.toFixed(2)).toBeLessThan(1e-6);
    expect(rockerLimit(0)).toBe(1);
  });

  it('마지막 칸에 앉은 스타는 요크를 가운데에 세워, 두 피니언이 다 빠진다', () => {
    expect(leverAt(1)).toBeCloseTo(STOP_LEVER_TRAVEL, 6);
    expect(limitAt(1)).toBeCloseTo(0.5, 2);
    expect(contactRatio(limitAt(1))).toBe(0);
    expect(contactRatio(1)).toBeGreaterThan(1.5);
  });
});

describe('감기와 울리기', () => {
  const movement = createMovement(createMaterials());
  const rig = new PoseRig(movement);
  const { keyless } = movement;
  let [level, wound] = [0.9, 0];
  const pose = (dt = 0.05): void => rig.settle({ ...BASE, strikingWind: level, wound: { ...BASE.wound, striking: wound } }, 1, dt);
  /** 배럴을 turns만큼 감거나, 떨어져 있으면 크라운만 돌린다(CrownController와 같은 갈림길). */
  const crown = (turns: number): void => {
    if (keyless.strikingReleased) return keyless.spinFree((turns * T.strikingRatchetWheel) / T.windingPinion);
    wound += turns;
    level = Math.min(1, level + turns / STRIKING_BARREL_TURNS);
  };
  pose();
  crown(1e-9);
  for (let i = 0; i < 5; i += 1) pose();

  it('가득 감기기 바로 앞에서 떨어지고, 그 뒤로는 크라운만 돈다', () => {
    let guard = 0;
    while (!keyless.strikingReleased && guard < 400) {
      guard += 1;
      crown(0.005);
      pose();
    }
    expect(level).toBeGreaterThan(0.99);
    const before = { wound, level, stem: keyless.stemAngle, ratchet: movement.strikingBarrel.wound.rotation.z };
    for (let i = 0; i < 50; i += 1) {
      crown(0.02);
      pose();
    }
    expect({ wound, level }).toEqual({ wound: before.wound, level: before.level });
    expect(movement.strikingBarrel.wound.rotation.z).toBeCloseTo(before.ratchet, 9);
    expect(keyless.stemAngle - before.stem).toBeCloseTo((50 * 0.02 * T.strikingRatchetWheel * 2 * Math.PI) / T.windingPinion, 6);
  });

  it('조금 울려 태엽이 풀리면 지레가 내려가 다시 감긴다', () => {
    const from = level;
    while (rig.kinematics.angles.get(STOP_IDS.lever)! > 1e-6) {
      level -= 0.001;
      pose();
      // 지레가 덜 내려간 동안에는 이가 닿지 않으면 떨어진 것으로 친다.
      expect(keyless.strikingReleased).toBe(contactRatio(rockerLimit(rig.kinematics.angles.get(STOP_IDS.lever)!)) < 0.01);
    }
    expect(from - level).toBeLessThan(0.03);
    crown(1e-9);
    for (let i = 0; i < 20; i += 1) pose();
    expect(movement.parts.find((p) => p.id === 'windingRocker')!.object.rotation.z).toBeCloseTo(ROCKER_SWING, 6);
    const [stem, ratchet] = [keyless.stemAngle, movement.strikingBarrel.wound.rotation.z];
    crown(0.01);
    pose();
    expect(movement.strikingBarrel.wound.rotation.z).not.toBeCloseTo(ratchet, 4);
    expect(keyless.stemAngle).toBeGreaterThan(stem);
  });

  it('캐리어에 붙은 핑거는 그래프가 돌리는 캐리어와 함께 스타를 민다', () => {
    level = 1;
    pose();
    const full = readCarriers(rig.kinematics.angles).striking;
    level = 0.5;
    pose();
    expect(Math.abs(readCarriers(rig.kinematics.angles).striking - full)).toBeCloseTo(SPAN / 2, 6);
    expect(rig.kinematics.angles.get(STOP_IDS.star)).toBeCloseTo(STOP_SPIN * PITCH * 2, 6);
  });
});

describe('힘', () => {
  const movement = createMovement(createMaterials());
  const { jumperSpring, leverSpring } = movement.strikingStop.objects;
  const bladeOf = (m: THREE.Mesh): { blade: Blade; gain: number } => ({ blade: m.geometry.userData.blade as Blade, gain: Math.abs(m.userData.leverGain as number) });
  const [jumper, lever] = [bladeOf(jumperSpring), bladeOf(leverSpring)];
  const jumperEnergy = (moved: number): number => bladeEnergy(jumper.blade, A.preload + jumper.gain * STOP_JUMPER.lift(moved));
  const leverEnergy = (moved: number): number => bladeEnergy(lever.blade, A.preload + lever.gain * leverAt(moved));

  /** 가득 감긴 태엽을 이기며 감는 이의 힘(N)이 요크를 휠 쪽으로 끌어당기는 토크(N·mm). 피니언은 크라운 휠과 감기 휠 1에서 함께 밀린다. */
  const torque = springTorque(movement.strikingBarrel.mainspring, 1);
  const pull = (() => {
    const [crown, pinion] = [xy(P.crownWheel), xy(P.strikingWindingPinion)];
    const unit = (a: Pt, b: Pt): Pt => [(b[0] - a[0]) / distance(a, b), (b[1] - a[1]) / distance(a, b)];
    const [u, w] = [unit(crown, pinion), unit(pinion, WHEEL)];
    const force = torque / ((T.strikingRatchetWheel * KEYLESS_MODULE) / 2) / A.mesh ** 2;
    const arm = distance(crown, pinion);
    return { torque: arm * force * (1 + u[0] * w[0] + u[1] * w[1] - Math.tan((20 * Math.PI) / 180) * (u[0] * w[1] - u[1] * w[0])), arm };
  })();
  /** 요크의 핀이 지레를 미는 힘(N)과, 그 힘에 지레의 긴 팔과 꼬리가 휘어 요크가 덜 빠지는 만큼(swing). */
  const push = pull.torque / pull.arm;
  const reach = distance(STOP_LEVER_AXIS, rockerPinAt(0.75)) - STOP_ARM.nose;
  const tail = distance(STOP_LEVER_AXIS, STOP_STAR_AXIS);
  const tailForce = (push * reach) / tail;
  const flex = (() => {
    const width = (x: number): number => 2 * (x < STOP_ARM.straight
      ? STOP_ARM.half : STOP_ARM.half + ((STOP_ARM.tip - STOP_ARM.half) * (x - STOP_ARM.straight)) / (reach - STOP_ARM.straight));
    const bend = (length: number, thickness: number, at: (x: number) => number): number => {
      let sum = 0;
      for (let i = 0; i < 400; i += 1) {
        const x = ((i + 0.5) / 400) * length;
        sum += (((length - x) ** 2 * 12) / (A.young * thickness * at(x) ** 3)) * (length / 400);
      }
      return sum;
    };
    const arm = push * bend(reach, STOP_ARM.thickness, width);
    const heel = tailForce * bend(tail, STOP_TAIL.thickness, () => STOP_TAIL.width) * (reach / tail);
    return (arm + heel) / (pull.arm * ROCKER_SWING);
  })();

  /** 핑거가 스타를 미는 동안 캐리어에 걸리는 토크(N·mm)의 가장 큰 값. 핑거와 이, 꼬리와 캠에서 미끄러지며 잃는다. */
  const load = (() => {
    const dPhi = 0.02;
    let most = 0;
    for (let phi = -0.1; phi + dPhi < STOP_FLIP; phi += dPhi) {
      const [a, b] = [stopPushed(phi), stopPushed(phi + dPhi)];
      const work = pull.torque * ROCKER_SWING * (limitAt(a) - limitAt(b)) + Math.max(0, jumperEnergy(b) - jumperEnergy(a)) + leverEnergy(b) - leverEnergy(a);
      most = Math.max(most, work / dPhi / A.sliding ** 2);
    }
    return most;
  })();

  it('점퍼가 넘기기 전에, 휜 지레로도 이가 맞닿지 않는 순간이 생길 만큼 피니언을 빼 놓는다', () => {
    expect(pull.torque).toBeGreaterThan(torque);
    expect(contactRatio(limitAt(STOP_JUMPER.peak) + flex)).toBeLessThan(0.95);
  });

  it('점퍼가 이끝에서 내려오며 내는 일이 지레를 마저 드는 일보다 크다', () => {
    const given = jumperEnergy(STOP_JUMPER.peak) - jumperEnergy(1);
    expect(given * A.sliding).toBeGreaterThan(((leverEnergy(1) - leverEnergy(STOP_JUMPER.peak)) / A.sliding) * 2);
  });

  it('핑거·지레·꼬리와 두 판스프링이 그 힘에 버틴다', () => {
    const stress = (moment: number, width: number, thickness: number): number => (6 * moment) / (thickness * width ** 2);
    const finger = load * (1 - STOP_FINGER.root / STOP_FINGER.reach);
    expect(stress(finger, STOP_FINGER.half * 2, STOP_FINGER.thickness)).toBeLessThan(A.yieldStress / 2);
    expect(stress(push * reach, STOP_ARM.half * 2, STOP_ARM.thickness)).toBeLessThan(A.yieldStress / 4);
    expect(stress(tailForce * tail, STOP_TAIL.width, STOP_TAIL.thickness)).toBeLessThan(A.yieldStress / 4);
    expect(bladeStrain(jumper.blade, A.preload + jumper.gain * STOP_JUMPER.lift(STOP_JUMPER.peak))).toBeLessThan(0.01);
    expect(bladeStrain(lever.blade, A.preload + lever.gain * STOP_LEVER_TRAVEL)).toBeLessThan(0.01);
  });

  it('감기 끝에서 크라운이 무거워지는 정도가 손가락 두 개의 힘 안이다', () => {
    const size = new THREE.Box3().setFromObject(movement.crown).getSize(new THREE.Vector3());
    // 캐리어에 걸린 토크는 감는 배럴 축에 그만큼 더 걸린다.
    const extra = load * (SPAN / (2 * Math.PI * STRIKING_BARREL_TURNS));
    const force = ((torque + extra) * T.windingPinion) / T.strikingRatchetWheel / A.mesh ** 7 / (Math.max(size.x, size.z) / 2);
    expect(force).toBeLessThan(3);
    expect(extra).toBeLessThan(torque);
  });

  it('울릴 때 핑거가 스타를 되넘기는 일은 태엽이 그동안 내는 일의 2% 아래다', () => {
    const spent = (jumperEnergy(STOP_JUMPER.peak) - jumperEnergy(0)) / A.sliding;
    const turned = (-STOP_RETURN + 0.1) / (SPAN / (2 * Math.PI * STRIKING_BARREL_TURNS));
    expect(spent).toBeLessThan(torque * A.coil * turned * 0.02);
  });
});
