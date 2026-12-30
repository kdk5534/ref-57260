// Q9c 에너지 수지 게이트 — 태엽 셋의 힘만으로 밸런스·케이지·크로노·캘린더·해머가 끝까지 움직이는지 실물 치수로 계산한다
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import type { GongIndex } from '../src/core/striking';
import { MOVEMENT_BARREL_TURNS, MOVEMENT_MAX_HOURS } from '../src/core/timeEngine';
import { ALARM_CALL_SPRING, alarmCallAngle, callLift } from '../src/movement/modules/alarmCall';
import { ALARM_DRUM_SHIFT, ALARM_PRESS_SPRING } from '../src/movement/modules/alarmDrum';
import {
  ALARM_BARREL_RATE, ALARM_CALL, ALARM_DRUM, ALARM_DRUM_IDS, ALARM_DRUM_SECONDS, ALARM_GONGS, ALARM_HAMMER_POS, ALARM_PINS, alarmHammerSwing, DRUM_TURNS_PER_BARREL, RESTING_ALARM,
} from '../src/movement/modules/alarmPlan';
import {
  ALARM_LEVER_SPRING, ALARM_LEVER_TRAVEL, alarmLeverAngle, alarmPalletLoop, alarmStopPinOutline, ALARM_RELEASE_POST,
} from '../src/movement/modules/alarmRelease';
import { ALARM_GOV_RATIO, ALARM_POS } from '../src/movement/modules/alarm';
import { ALARM_ONOFF_ANGLES, onOffDetentAngle, ONOFF_ARM, ONOFF_DETENT, ONOFF_FLANK, ONOFF_POST } from '../src/movement/modules/alarmSwitch';
import { ALARM_BRAKE, ALARM_SETTING_TEETH } from '../src/movement/modules/alarmSetting';
import {
  CLICK_LENGTH, CLICK_TEETH, CLICK_THICKNESS, CLICK_TRAVEL, CLICK_WIDTH, RATCHET_BASE, RATCHET_RADIUS, type CrownClick,
} from '../src/movement/modules/crownClicks';
import { SUN_WEIGHT } from '../src/movement/modules/powerReserve';
import { HAMMER_SPRING } from '../src/movement/modules/hammers';
import { HAMMER_FALL, HAMMER_LIFT } from '../src/movement/modules/strikeContacts';
import { anchorAngle, anchorCatches, LOCK_IDS, LOCK_POST, PALLET_LEAD, palletLoop } from '../src/movement/modules/strikeLocks';
import { distance, polar } from '../src/movement/modules/planarContact';
import { HOUR_JUMP_LEAD } from '../src/movement/modules/hourIndex';
import { QUARTER_ARBOR_PHASE, RACKS, REP_IDS } from '../src/movement/modules/repeater';
import { SLIDE_TRAVEL, triggerAngle, TRIGGER_IDS, TRIGGER_TRAVEL } from '../src/movement/modules/repeaterTrigger';
import { heldLift, HOLD_PIN, HOOK_FREE, HOOK_IDS, triggerLift } from '../src/movement/modules/strikeHooks';
import { BARREL_RATE, DRUM_SECONDS, DRUM_STOP, HAMMER_POS, STRIKE_POS, STEP_SECONDS, STEP_STRIKES } from '../src/movement/modules/strikePlan';
import { RACK_TEETH, RATCHETS } from '../src/movement/modules/strikeRacks';
import { DETENT, DETENT_NOSE, detentAngle, KNOB_G, MODE_STEP, NIGHT_TRAVEL, SELECTOR_IDS } from '../src/movement/modules/selectorLayout';
import { COUPLING, SILENCE_IDS } from '../src/movement/modules/strikeSilence';
import { KEYLESS_TEETH as T } from '../src/movement/modules/keyless';
import { BEAT_HZ } from '../src/geometry/escapement';
import { BASE, PoseRig, REFERENCE_TIME } from './interference/poses';
import { densities, frictionLoad, reducedInertia } from './energy/bodies';
import {
  ASSUMED as A, balanceFrequency, bladeEnergy, bladeStrain, settledAmplitude, springTorque, bladeTorque, yieldTorque, type Blade,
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
rig.app.chrono.press();
// 컬럼 휠이 멈추고 클러치가 다 물린 뒤에 잰다.
for (let i = 0; i < 12; i += 1) pose(0);
const timing = trainLoad();
rig.app.chrono.press();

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

/** 쿼터 릴리즈 앵커: 릴리즈 캠이 스프링과, 드럼이 턱을 누르는 마찰을 이기며 든다. */
const anchor = (() => {
  const blade = movement.strikeLocks.anchorSpring.geometry.userData.blade as Blade;
  const spring = rig.kinematics.graph.node(`${LOCK_IDS.anchor}Spring`) as unknown as { gain: number };
  /** 앵커가 lever만큼 들렸을 때 스프링이 앵커를 끌어내리는 토크(N·mm). */
  const pull = (lever: number): number => bladeTorque(blade, A.preload - spring.gain * lever) * spring.gain;
  const drum = (springTorque(movement.strikingBarrel.mainspring, 1) * A.coil * BARREL_RATE * DRUM_SECONDS) / TWO_PI;
  /** 가득 감긴 타격 태엽이 핀을 턱에 누를 때의 마찰 토크(N·mm). 미는 힘 자체는 피벗을 지난다. */
  const drag = (drum / DRUM_STOP.radius)
    * (A.polished * Math.sqrt(distance(LOCK_POST, STRIKE_POS.drum) ** 2 - DRUM_STOP.radius ** 2) + A.friction * A.pivotRadius);
  // 한 시간 동안 캠이 하는 일(mJ)과 가장 무거운 순간의 토크(N·mm).
  let [work, peak] = [0, 0];
  const steps = 3600;
  const at = (i: number): number => anchorAngle(QUARTER_ARBOR_PHASE + (TWO_PI * (i + 0.5)) / steps);
  for (let i = 0; i < steps; i += 1) {
    const lifted = Math.max(0, at(i) - at(i + 1)) * (pull(at(i + 1)) + drag);
    work += lifted;
    peak = Math.max(peak, lifted / (TWO_PI / steps));
  }
  return { pull, drag, work, peak, drum };
})();
/** 쿼터 아버는 배럴이 한 바퀴 도는 동안 도는 시간만큼 돈다. */
const HOURS_PER_BARREL = MOVEMENT_MAX_HOURS / MOVEMENT_BARREL_TURNS;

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

  it('정시 직전 릴리즈 앵커를 가장 무겁게 들 때도 180° 넘게 떨고, 앵커가 쓰는 힘은 태엽이 내는 힘의 5% 아래다', () => {
    const load = (anchor.peak * HOURS_PER_BARREL) / A.mesh ** 2;
    expect(amplitude(0, { ...timing, friction: timing.friction + load }, A.qLow)).toBeGreaterThan(180);
    expect(anchor.work / A.mesh ** 2).toBeLessThan(((barrelTorque(0) * TWO_PI) / HOURS_PER_BARREL) * 0.05);
  });
});

describe('랙 훅과 리피터 트리거', () => {
  /** 레버가 스프링이 풀리는 자리에서 travel만큼 가 있을 때 스프링이 그 레버에 주는 토크(N·mm). */
  const pushOf = (id: string, mesh: THREE.Mesh): ((travel: number) => number) => {
    const blade = mesh.geometry.userData.blade as Blade;
    const gain = Math.abs((rig.kinematics.graph.node(id) as unknown as { gain: number }).gain);
    return (travel) => bladeTorque(blade, A.preload + gain * travel) * gain;
  };
  const { springs: hookSprings } = movement.strikeHooks;
  const { springs } = movement.repeaterTrigger;
  const racks = { hour: REP_IDS.hourRack, quarter: REP_IDS.quarterRack, minute: REP_IDS.minuteRack } as const;
  /** 가장 멀리 떨어질 랙이 훅의 코를 누르는 마찰 토크(N·mm). 미는 힘 자체는 기둥을 지난다. */
  const drag = (section: keyof typeof racks): number => {
    const { pivot, tooth } = RACKS[section];
    const { radius, azimuth } = RATCHETS[section];
    const push = pushOf(`${racks[section]}Spring`, movement.repeater.rackSprings[section])(RACK_TEETH[section] * tooth) / radius;
    return push * (A.polished * distance(LOCK_POST, polar(radius, azimuth, pivot)) + A.friction * A.pivotRadius);
  };
  const hour = pushOf(`${HOOK_IDS.hour}Spring`, hookSprings.hour);
  const petite = pushOf(`${HOOK_IDS.petite}Spring`, hookSprings.petite);
  const both = pushOf(`${HOOK_IDS.repeater}Spring`, hookSprings.repeater);
  const trigger = pushOf(`${TRIGGER_IDS.trigger}Spring`, springs.trigger);
  const slide = pushOf(`${TRIGGER_IDS.slide}Spring`, springs.slide);
  /** 트리거가 끝까지 풀렸을 때 쿼터·분 훅이 들린 각. 시 랙의 두 훅은 헛도는 몫을 뺀 만큼(HOOK_FREE의 1.5배 안) 들린다. */
  const top = triggerLift(TRIGGER_TRAVEL);

  it('풀린 트리거는 훅 셋의 스프링과 랙이 코를 누르는 마찰을 끝까지 이기고 모두 연다', () => {
    const load = both(top) + hour(HOOK_FREE.hour * 1.5) + petite(HOOK_FREE.hour * 1.5) + drag('quarter') + drag('minute') + drag('hour');
    const ratio = (top - triggerLift(TRIGGER_TRAVEL * 0.9)) / (TRIGGER_TRAVEL * 0.1);
    expect(trigger(0) * A.sliding).toBeGreaterThan(load * ratio * 1.1);
  });

  it('손을 뗀 슬라이드는 트리거를 도로 장전할 때까지 밀고 돌아온다', () => {
    for (let i = 1; i <= 10; i += 1) {
      const at = (SLIDE_TRAVEL * i) / 10;
      const [now, next] = [triggerAngle(at, 1), triggerAngle(at - SLIDE_TRAVEL / 10, 1)];
      const ratio = (now - next) / (SLIDE_TRAVEL / 10);
      expect(slide(at - SLIDE_TRAVEL / 10) * A.sliding, `${i}`).toBeGreaterThan(trigger(TRIGGER_TRAVEL - next) * ratio * 1.1);
    }
  });

  it('훅의 스프링은 랙이 누르는 마찰을 이기고 코를 골에 앉힌다', () => {
    expect(hour(0)).toBeGreaterThan(drag('hour') * 1.3);
    expect(petite(0)).toBeGreaterThan(drag('hour') * 1.3);
    expect(both(0)).toBeGreaterThan((drag('quarter') + drag('minute')) * 1.3);
  });

  it('거의 풀린 알람 태엽도 마지막 음의 해머를 들면서 시 호출 레버로 훅을 연다', () => {
    const call = pushOf(`${ALARM_DRUM_IDS.call}Spring`, movement.alarmCall.spring);
    // 배럴에서 드럼까지 다섯 번 물린다.
    const torque = (springTorque(movement.alarmBarrel.mainspring, 0) * A.coil * A.mesh ** 5) / DRUM_TURNS_PER_BARREL;
    const lever = (s: number): number => alarmCallAngle((-TWO_PI * s) / ALARM_DRUM_SECONDS, ALARM_DRUM_SHIFT);
    const energy = (gong: number, s: number): number => {
      const blade = movement.hammerWorks.drives[gong].geometry.userData.blade as Blade;
      const swing = alarmHammerSwing(gong as GongIndex, 0.05, { ...RESTING_ALARM, sound: 'carillon', seconds: s });
      return bladeEnergy(blade, A.preload + (Math.max(0, swing) * HAMMER_SPRING.contact) / blade.length);
    };
    const dt = 0.01;
    for (let s = 12; s < ALARM_CALL.opens; s += dt) {
      const [now, next] = [lever(s), lever(s + dt)];
      const hook = (hour(callLift(next)) + drag('hour')) * (callLift(next) - callLift(now));
      const hammers = [1, 2, 3, 4].reduce((sum, gong) => sum + Math.max(0, energy(gong, s + dt) - energy(gong, s)), 0);
      const work = (call(next) * (next - now) + hook / A.sliding + hammers) / A.sliding;
      expect((torque * TWO_PI * dt) / ALARM_DRUM_SECONDS, `${s.toFixed(2)}초`).toBeGreaterThan(work * 1.2);
    }
    expect(bladeStrain(movement.alarmCall.spring.geometry.userData.blade as Blade, A.preload + ALARM_CALL_SPRING.gain * ALARM_CALL.lift)).toBeLessThan(0.01);
  });
});

describe('시 스타와 랙의 부리', () => {
  const { hourJumperSpring, beaks } = movement.repeater;
  const { nightSpring, coupling } = movement.strikeSilence;
  const bladeOf = (mesh: THREE.Mesh): Blade => mesh.geometry.userData.blade as Blade;
  const settle = (ms: number, dt = 0.05): void => rig.settle({ ...BASE, now: new Date(ms) }, 1, dt);
  const arbor = (): number => rig.kinematics.angles.get(REP_IDS.quarterArbor)!;
  /** 정각에 스타와 함께 움직이는 판스프링 셋에 든 에너지(mJ). 처음 것이 점퍼다. */
  const bent = (() => {
    settle(Date.parse('2026-12-14T11:30:00Z'));
    const rest = [hourJumperSpring, nightSpring, coupling].map((m) => m.rotation.z);
    return (): number[] => [hourJumperSpring, nightSpring, coupling].map((m, i) => bladeEnergy(bladeOf(m), A.preload + Math.abs(m.rotation.z - rest[i])));
  })();
  const HOURS = [['여느 정각', '2026-12-14T12:00:00Z'], ['밤 10시', '2026-12-14T13:00:00Z'], ['아침 8시', '2026-12-14T23:00:00Z']] as const;

  it.each(HOURS)('%s, 핑거가 스타를 이끝까지 미는 1분 남짓에도 밸런스가 180° 넘게 떤다', (_, at) => {
    const hour = Date.parse(at);
    let peak = 0;
    settle(hour - 110_000);
    let [last, angle] = [bent(), arbor()];
    for (let s = -106; s < -HOUR_JUMP_LEAD - 1; s += 4) {
      settle(hour + s * 1000);
      const [now, turned] = [bent(), arbor()];
      // 핑거가 이를 밀고, 야간 레버는 거기서 다시 캠을 탄다.
      const work = Math.max(0, now[0] - last[0]) + Math.max(0, now[1] + now[2] - last[1] - last[2]) / A.sliding;
      peak = Math.max(peak, work / A.sliding / Math.abs(turned - angle));
      [last, angle] = [now, turned];
    }
    expect(peak).toBeGreaterThan(0);
    expect(amplitude(0, { ...timing, friction: timing.friction + (peak * HOURS_PER_BARREL) / A.mesh ** 4 }, A.qLow)).toBeGreaterThan(180);
  });

  it.each(HOURS)('%s, 이끝을 넘긴 점퍼는 혼자서 스타와 야간 레버를 끝까지 옮긴다', (_, at) => {
    const hour = Date.parse(at);
    settle(hour - (HOUR_JUMP_LEAD + 1) * 1000);
    const before = bent();
    settle(hour - (HOUR_JUMP_LEAD - 1) * 1000);
    const after = bent();
    const lifted = after[1] + after[2] - before[1] - before[2];
    expect((before[0] - after[0]) * A.sliding).toBeGreaterThan(Math.max(0, lifted) * 1.1);
  });

  it.each([
    ['정각', '2026-12-14T03:59:53Z'], ['쿼터', '2026-12-14T03:14:59Z'],
  ])('리피터가 치는 도중에 지나가는 %s, 벽이 부리를 휘는 힘은 밸런스를 멈추지 않고 날도 상하지 않는다', (_, at) => {
    const start = Date.parse(at);
    settle(start);
    settle(start);
    rig.settle({ ...BASE, now: new Date(start) }, 20);
    expect(rig.kinematics.triggerRepeater()).toBe(true);
    const state = (): { energy: number; racks: number; angle: number } => ({
      energy: (['quarter', 'minute'] as const).reduce((sum, s) => sum + bladeEnergy(bladeOf(beaks[s]), Math.abs(beaks[s].rotation.z)), 0),
      racks: rig.kinematics.angles.get(REP_IDS.quarterRack)! + rig.kinematics.angles.get(REP_IDS.minuteRack)!, angle: arbor(),
    });
    let [peak, strain] = [0, 0];
    let last = state();
    for (let t = 0.4; t < 24; t += 0.4) {
      settle(start + t * 1000, 0.4);
      const now = state();
      // 랙이 거둬지는 동안에는 타격 트레인이 휘므로 뺀다.
      if (now.racks === last.racks) peak = Math.max(peak, (now.energy - last.energy) / Math.abs(now.angle - last.angle));
      for (const s of ['quarter', 'minute'] as const) strain = Math.max(strain, bladeStrain(bladeOf(beaks[s]), Math.abs(beaks[s].rotation.z)));
      last = now;
    }
    expect(strain).toBeGreaterThan(0.0005);
    expect(strain).toBeLessThan(0.01);
    expect(amplitude(0, { ...timing, friction: timing.friction + (peak * HOURS_PER_BARREL) / A.mesh ** 2 }, A.qLow)).toBeGreaterThan(180);
  });

  it('스네일을 누르는 랙 스프링의 힘에 부리의 날이 꺾이지 않는다', () => {
    for (const section of ['quarter', 'minute'] as const) {
      const spring = bladeOf(movement.repeater.rackSprings[section]);
      const gain = Math.abs((rig.kinematics.graph.node(`${REP_IDS[`${section}Rack`]}Spring`) as unknown as { gain: number }).gain);
      const push = (bladeTorque(spring, A.preload + gain * RACK_TEETH[section] * RACKS[section].tooth) * gain) / RACKS[section].arm;
      const { length, width, thickness } = bladeOf(beaks[section]);
      const buckles = (Math.PI ** 2 * A.young * ((thickness * width ** 3) / 12)) / (4 * length ** 2);
      expect(buckles, section).toBeGreaterThan(push * 1.5);
    }
  });
});

describe('침묵 레버와 선택 링', () => {
  const { nightSpring, coupling } = movement.strikeSilence;
  const bladeOf = (mesh: THREE.Mesh): Blade => mesh.geometry.userData.blade as Blade;
  const gainOf = (id: string): number => Math.abs((rig.kinematics.graph.node(id) as unknown as { gain: number }).gain);

  it('침묵 레버의 손가락에 기댄 드럼을 앵커의 안쪽 턱이 되미는 동안에도 밸런스가 180° 넘게 떤다', () => {
    const [flat, tip] = [0, PALLET_LEAD.length].map((back) => palletLoop('inner', 0).map((p) => distance(p, STRIKE_POS.drum)).reduce((a, b) => Math.max(a, b)) - back);
    expect(flat).toBeGreaterThan(tip);
    // 비탈의 기울기와 마찰로, 가득 감긴 드럼이 핀을 미는 힘을 앵커를 드는 토크로 바꾼다.
    const slope = Math.atan(PALLET_LEAD.depth / PALLET_LEAD.length) + 2 * Math.atan(A.polished);
    const radial = (anchor.drum / DRUM_STOP.radius) * Math.tan(slope);
    const at = (minute: number): number => anchorAngle(QUARTER_ARBOR_PHASE + (minute / 60) * TWO_PI);
    // 턱의 끝이 드럼 축에서 멀어지는 만큼이 비탈을 따라 가는 길이다.
    const reach = (minute: number): number => Math.max(...palletLoop('inner', at(minute)).map((p) => distance(p, STRIKE_POS.drum)));
    let peak = 0;
    for (let m = 1; !anchorCatches(at(m)); m += 0.02) {
      const step = (TWO_PI * 0.02) / 60;
      peak = Math.max(peak, (radial * (reach(m + 0.02) - reach(m)) + (at(m) - at(m + 0.02)) * anchor.pull(at(m))) / step);
    }
    expect(peak).toBeGreaterThan(0);
    expect(amplitude(0, { ...timing, friction: timing.friction + (peak * HOURS_PER_BARREL) / A.mesh ** 2 }, A.qLow)).toBeGreaterThan(180);
  });

  it('되돌림 스프링은 짐을 벗은 손가락과 두 레버의 마찰을 넉넉히 이긴다', () => {
    const pull = bladeTorque(bladeOf(nightSpring), A.preload) * gainOf(`${SILENCE_IDS.night}Spring`);
    const levers = [movement.strikeSilence.nightLever, movement.strikeSilence.silenceLever];
    const drag = frictionLoad(movement.group, rho, (q) => levers.forEach((o) => { o.rotation.z = q; }), 0, 0.01, A.friction * A.pivotRadius);
    expect(drag).toBeGreaterThan(0);
    // 결합 스프링이 손가락을 도로 미는 힘은 두 레버가 핀으로 이어져 있어 안에서 비긴다.
    expect(pull).toBeGreaterThan(drag * 3);
  });

  it('밤 10시에 캠이 야간 레버를 넘기는 일은 한 시간치 동력의 5% 아래다', () => {
    const bent = (blade: Blade, gain: number): number => bladeEnergy(blade, A.preload + gain * NIGHT_TRAVEL) - bladeEnergy(blade, A.preload);
    const work = bent(bladeOf(nightSpring), gainOf(`${SILENCE_IDS.night}Spring`)) + bent(bladeOf(coupling), Math.abs(COUPLING.gain));
    const hourly = (barrelTorque(0) * TWO_PI) / HOURS_PER_BARREL;
    expect(work / (A.mesh ** 3 * A.sliding)).toBeLessThan(hourly * 0.05);
  });

  it('모드 레버의 스프링은 모드 바늘까지 이어지는 열의 마찰을 넉넉히 이긴다', () => {
    const blade = movement.parts.find((p) => p.id === 'sonnerieModeLeverSpring')!.object as THREE.Mesh;
    const gain = gainOf(`${SELECTOR_IDS.modeLever}Spring`);
    // 그랑에서 쁘띠로 한 칸 옮기는 동안 움직이는 모든 부품의 무게가 피벗에서 내는 마찰을 레버로 환산한다.
    const drag = frictionLoad(movement.group, rho, (q) => {
      rig.settle({ ...BASE, sonnerieMode: q === 0 ? 'grande' : 'petite' }, 40);
    }, 0, MODE_STEP, A.friction * A.pivotRadius);
    expect(drag).toBeGreaterThan(0);
    expect(bladeTorque(bladeOf(blade), A.preload) * gain * A.mesh ** 4).toBeGreaterThan(drag * 3);
  });

  it('C에 막힌 결합 스프링은 밤새 휘어 있어도 변형률 1%를 넘지 않는다', () => {
    expect(bladeStrain(bladeOf(coupling), Math.abs(COUPLING.gain) * NIGHT_TRAVEL + A.preload)).toBeLessThan(0.01);
  });

  it('선택 점퍼는 쁘띠 훅의 스프링이 링을 되미는 힘을 버틴다', () => {
    const gain = gainOf(`${HOOK_IDS.petite}Spring`);
    const push = (bladeTorque(bladeOf(movement.strikeHooks.springs.petite), A.preload + gain * heldLift(KNOB_G)) * gain) / distance(LOCK_POST, HOLD_PIN.at);
    const seated = A.preload + Math.abs(detentAngle('strike', KNOB_G));
    const radial = bladeTorque(bladeOf(movement.strikeSelectors.detents.strike), seated) / distance(DETENT.root, DETENT_NOSE);
    // 골의 비탈은 반지름 방향 힘의 절반쯤을 둘레 방향으로 돌린다.
    expect(radial * 0.5).toBeGreaterThan(push * 1.5);
  });
});

describe('판스프링', () => {
  /** 하룻밤(자정 앞뒤)과 한 해를 훑으며 판스프링마다 휜 각을 적는다. */
  // 핑거 축 둘과 요일 축을 따라 도는 폴의 날은 월드 각이 휜 각이 아니라서 calendarForces.test.ts가 따로 본다.
  const blades = movement.parts.filter((p) => !/^(monthEnd|week|hebMonthEnd)Pawl$/.test(p.id)).flatMap((p) => {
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
  const chime = movement.hammerWorks;
  const { hammer: alarmHammer, drive: alarmDrive } = movement.alarmHammer;
  /** 차임 해머 다섯과, 알람 전용 공(5)의 해머. */
  const hammers = [...chime.hammers.map((object, i) => [object, chime.drives[i], HAMMER_POS[i]] as const), [alarmHammer, alarmDrive, ALARM_HAMMER_POS] as const].map(([object, drive, [x, y]]) => {
    const J = reducedInertia(object, rho, (q) => { object.rotation.z = q; }, 0, 1e-3) * 1e-6;
    const blade = drive.geometry.userData.blade as Blade;
    /** 해머가 q(rad) 들렸을 때 스프링에 든 에너지(mJ). */
    const energy = (q: number): number => bladeEnergy(blade, A.preload + (q * HAMMER_SPRING.contact) / blade.length);
    object.rotation.z = 0;
    const box = new THREE.Box3().setFromObject(object);
    // 머리는 아버에서 공 쪽으로 가장 먼 끝이다. 차임의 해머는 +x로, 알람 해머는 −x로 뻗는다.
    const reach = object === alarmHammer ? x - box.min.x : Math.hypot(box.max.x - x, box.max.y - y);
    return { J, blade, energy, reach, lift: energy(HAMMER_LIFT) - energy(0) };
  });

  it('놓인 해머는 스프링의 힘만으로 공을 울릴 속도를 내고, 화면의 낙하 시간이 그 계산과 맞는다', () => {
    hammers.forEach(({ J, blade, energy, reach, lift }, i) => {
      expect(Math.sqrt((2 * lift) / J) * reach, `해머 ${i}`).toBeGreaterThan(HEAD_SPEED);
      expect(bladeStrain(blade, A.preload + (HAMMER_LIFT * HAMMER_SPRING.contact) / blade.length), `해머 ${i}`).toBeLessThan(0.01);
      let [q, v, t] = [HAMMER_LIFT, 0, 0];
      for (; q > 0; t += 1e-5) {
        v += ((energy(q + 1e-4) - energy(q - 1e-4)) / 2e-4 / J) * 1e-5;
        q -= v * 1e-5;
      }
      expect(t / HAMMER_FALL, `해머 ${i}`).toBeGreaterThan(0.7);
      expect(t / HAMMER_FALL, `해머 ${i}`).toBeLessThan(1.4);
    });
  });

  it('앵커 스프링은 드럼이 안쪽 턱을 누르는 마찰을 이기고 앵커를 끝까지 끌어내린다', () => {
    // 안쪽 턱이 핀을 벗어나는 자리(내려온 자세에서 0.01rad 앞)에서 가장 약하다.
    expect(anchor.pull(-0.01)).toBeGreaterThan(anchor.drag * 1.3);
  });

  it('타격 태엽이 거의 풀렸을 때도 시·쿼터·분 걸음과 멜로디 음마다 해머를 끝까지 들고, 남는 힘을 거버너가 쓴다', () => {
    const power = springTorque(movement.strikingBarrel.mainspring, 0) * A.coil * BARREL_RATE; // mJ/s
    // 배럴에서 그 축까지의 물림 수. 차동은 태양과 링 두 번으로 센다.
    const cases = [
      ['멜로디', 7, 0.655, Math.max(...hammers.slice(1, 5).map((h) => h.lift))],
      ...(['hour', 'quarter', 'minute'] as const).map((s) => [
        s, { hour: 10, quarter: 14, minute: 15 }[s], STEP_SECONDS[s], STEP_STRIKES[s].reduce((sum, { gong }) => sum + hammers[gong].lift, 0),
      ] as const),
    ] as const;
    for (const [name, meshes, seconds, lift] of cases) {
      expect(power * seconds * A.mesh ** meshes * A.sliding, name).toBeGreaterThan(lift * 1.2);
    }
  });

  it('알람 태엽이 거의 풀렸을 때도 핀마다 해머를 끝까지 들고, 남는 힘을 거버너가 쓴다', () => {
    const torque = springTorque(movement.alarmBarrel.mainspring, 0) * A.coil;
    // 배럴에서 드럼까지 다섯 번 물리고, 핀이 꼬리를 민다.
    const atPin = A.mesh ** 5 * A.sliding;
    for (const sound of ['plain', 'carillon'] as const) {
      const pins = ALARM_PINS[sound];
      const gaps = pins.slice(1).map((p, i) => p.seconds - pins[i].seconds);
      pins.forEach(({ gong }, i) => {
        expect(torque * ALARM_BARREL_RATE * Math.min(gaps[i] ?? Infinity, gaps[i - 1] ?? Infinity) * atPin, `${sound} ${i}`).toBeGreaterThan(hammers[gong].lift * 1.2);
      });
    }
    // 핀이 꼬리를 놓기 직전, 스프링이 가장 센 자리에서도 드럼의 토크가 이긴다.
    for (const gong of ALARM_GONGS) {
      const sound = gong === 5 ? 'plain' : 'carillon';
      const pin = ALARM_PINS[sound].find((p) => p.gong === gong)!;
      const swing = (seconds: number): number => alarmHammerSwing(gong, 0.05, { ...RESTING_ALARM, sound, seconds });
      const { blade, energy } = hammers[gong];
      const pull = (energy(HAMMER_LIFT) - energy(HAMMER_LIFT - 1e-4)) / 1e-4;
      expect(blade.length).toBeGreaterThan(0);
      let ratio = 0;
      for (let t = 0.02; t < 0.7; t += 0.01) {
        ratio = Math.max(ratio, (swing(pin.seconds - t) - swing(pin.seconds - t - 0.01)) / ((TWO_PI * 0.01) / ALARM_DRUM_SECONDS));
      }
      expect(ratio, `해머 ${gong}`).toBeGreaterThan(0.5);
      expect((torque / DRUM_TURNS_PER_BARREL) * atPin, `해머 ${gong}`).toBeGreaterThan(pull * ratio * 1.2);
    }
  });

  it('점점 세지는 알람은 가장 짧은 첫 핀도 해머를 와이어까지 보내고, 마지막 핀은 1.5배 넘는 빠르기로 친다', () => {
    const { J, energy } = hammers[5];
    const lifts = ALARM_PINS.plain.map((p) => p.contact.lift);
    // 받침 스프링이 되미는 구간에서도 운동 에너지가 남는다.
    const { check, touch } = movement.alarmHammer;
    const brake = check.geometry.userData.blade as Blade;
    const held = (q: number): number => bladeEnergy(brake, A.preload + (q * HAMMER_SPRING.contact) / brake.length);
    const cost = held(touch) - held(0) - (energy(0) - energy(-touch));
    const speeds = lifts.map((q) => Math.sqrt((2 * (energy(q) - energy(0) - cost)) / J));
    speeds.forEach((v, i) => {
      expect(v, `${i}번째 타`).toBeGreaterThan(speeds[i - 1] ?? 0);
      // 소리의 세기는 들린 각의 비로 어림한다. 머리가 와이어에 닿는 속도의 비와 0.15 안에서 맞는다.
      expect(Math.abs(ALARM_PINS.plain[i].strength - v / speeds[speeds.length - 1]), `${i}번째 타`).toBeLessThan(0.15);
    });
    expect(speeds[speeds.length - 1] / speeds[0]).toBeGreaterThan(1.5);
  });
});

describe('알람 켬/끔 점퍼', () => {
  const blade = (movement.alarm.onOffDetent.geometry as THREE.BufferGeometry).userData.blade as Blade;
  const bend = (lever: number): number => A.preload + onOffDetentAngle(lever) - ONOFF_DETENT.angle;
  const { true: on, false: off } = ALARM_ONOFF_ANGLES;

  it('S에서 레버를 제동 드럼에 눌러, 가득 감긴 알람 트레인을 마찰로 붙잡는다', () => {
    const radial = bladeTorque(blade, bend(off)) / blade.length;
    const lever = radial * Math.tan(ONOFF_FLANK.slope - Math.atan(A.polished)) * ONOFF_FLANK.radius;
    const governor: [number, number] = [ALARM_POS.governor.x, ALARM_POS.governor.y];
    const grip = lever / Math.sqrt(distance(ONOFF_POST, governor) ** 2 - (ONOFF_ARM.drum + ONOFF_ARM.width / 2) ** 2);
    const torque = (springTorque(movement.alarmBarrel.mainspring, 1) * A.coil) / ALARM_GOV_RATIO;
    expect(grip * A.friction * ONOFF_ARM.drum).toBeGreaterThan(torque * 1.2);
  });

  it('S와 R 사이를 넘어가는 동안에도 변형률 1% 아래다', () => {
    const most = Math.max(...Array.from({ length: 41 }, (_, i) => bend(on + ((off - on) * i) / 40)));
    expect(most).toBeGreaterThan(bend(off));
    expect(most).toBeGreaterThan(bend(on));
    expect(bladeStrain(blade, most)).toBeLessThan(0.01);
  });
});

describe('알람 릴리즈 레버와 알람음 링', () => {
  const blade = movement.alarmRelease.spring.geometry.userData.blade as Blade;
  const gain = Math.abs(ALARM_LEVER_SPRING.gain);
  const pull = (lever: number): number => bladeTorque(blade, A.preload + gain * lever) * gain;
  /** 가득 감긴 드럼이 턱을 누르는 힘이 레버에 내는 마찰 토크(N·mm). 미는 힘 자체는 레버의 축을 지난다. */
  const drag = (() => {
    const pin = alarmStopPinOutline(0);
    const face: [number, number] = [(pin[0][0] + pin[1][0]) / 2, (pin[0][1] + pin[1][1]) / 2];
    const push = (springTorque(movement.alarmBarrel.mainspring, 1) * A.coil) / DRUM_TURNS_PER_BARREL / distance(ALARM_DRUM, face);
    return push * (A.polished * distance(ALARM_RELEASE_POST, face) + A.friction * A.pivotRadius);
  })();

  it('릴리즈 스프링은 가득 감긴 드럼이 대기 턱을 누르는 마찰을 이기고 턱이 핀을 벗어날 때까지 레버를 끌어내린다', () => {
    const outer = Math.max(...alarmStopPinOutline(0).map((p) => distance(p, ALARM_DRUM)));
    let lever = ALARM_LEVER_TRAVEL;
    while (Math.min(...alarmPalletLoop('ready', lever).map((p) => distance(p, ALARM_DRUM))) < outer) lever -= 0.001;
    expect(lever).toBeGreaterThan(0);
    expect(pull(lever)).toBeGreaterThan(drag * 1.3);
    expect(bladeStrain(blade, A.preload + gain * ALARM_LEVER_TRAVEL)).toBeLessThan(0.01);
  });

  it('캠이 두 시간 반에 걸쳐 레버를 드는 일은 그 사이 동력의 5% 아래다', () => {
    const work = bladeEnergy(blade, A.preload + gain * ALARM_LEVER_TRAVEL) - bladeEnergy(blade, A.preload) + drag * ALARM_LEVER_TRAVEL;
    const power = (barrelTorque(0) * TWO_PI * 2.16) / HOURS_PER_BARREL;
    // 배럴에서 쿼터 아버까지 여섯, 거기서 태양 휠까지 이륜 셋의 물림 넷과 차동을 더 거친다.
    expect(work / (A.mesh ** 11 * A.sliding)).toBeLessThan(power * 0.05);
  });

  /** 캠이 레버를 들며 받는 가장 큰 반력(N·mm). */
  const camTorque = Math.max(...Array.from({ length: 400 }, (_, i) => {
    const [a, b] = [i, i + 1].map((k) => alarmLeverAngle((k / 400) * 0.11 * TWO_PI));
    return ((b - a) / ((0.11 * TWO_PI) / 400)) * (pull(a) + drag);
  })) / A.sliding;

  /** 다리 둘로 무는 집게가 관을 붙잡는 토크(N·mm). 붙잡는 쪽이라 마찰은 낮게 잡는다. */
  const brakeHold = (() => {
    const { reach, width, bottom, top, bend, drum } = ALARM_BRAKE;
    const push = (3 * A.young * (((top - bottom) * width ** 3) / 12) * bend) / reach ** 3;
    return 2 * push * drum * A.polished;
  })();

  it('마찰 집게는 캠의 반력에도, 태엽을 감을 때 톱니를 넘는 클릭에도 맞춰 둔 시각을 붙잡는다', () => {
    const fromCam = (1 - SUN_WEIGHT) * camTorque * (ALARM_SETTING_TEETH.crown / ALARM_SETTING_TEETH.ring);
    const click: Blade = { length: CLICK_LENGTH, width: CLICK_WIDTH.setting, thickness: CLICK_THICKNESS };
    // 클릭이 가장 높은 톱니 끝을 밀며 넘을 때: 들리는 일과 마찰.
    const lift = bladeTorque(click, A.preload + CLICK_TRAVEL);
    const fromClick = lift * (CLICK_TRAVEL / (0.64 * (TWO_PI / CLICK_TEETH))) + (lift / CLICK_LENGTH) * RATCHET_RADIUS * A.friction;
    expect(fromCam).toBeGreaterThan(0);
    expect(brakeHold).toBeGreaterThan((fromCam + fromClick) * 1.2);
    expect((1.5 * ALARM_BRAKE.width * ALARM_BRAKE.bend) / ALARM_BRAKE.reach ** 2).toBeLessThan(0.01);
    expect(bladeStrain(click, A.preload + CLICK_TRAVEL)).toBeLessThan(0.01);
  });

  it('감는 클릭은 가득 감긴 알람 태엽을, 맞추는 클릭은 집게를 밀어도 접히지 않는다', () => {
    const torque = (springTorque(movement.alarmBarrel.mainspring, 1) * T.alarmWindingWheelPinion) / T.alarmRatchetWheel / A.mesh;
    const push = torque / RATCHET_BASE;
    // 한쪽은 기둥에 박히고 한쪽은 골에 걸린 날의 좌굴 하중.
    const buckling = (which: CrownClick): number => (
      (2.05 * Math.PI ** 2 * A.young * ((CLICK_THICKNESS * CLICK_WIDTH[which] ** 3) / 12)) / CLICK_LENGTH ** 2);
    expect(buckling('winding')).toBeGreaterThan(push * 3);
    // 맞추는 클릭은 집게의 마찰과 캠의 반력을 함께 민다.
    expect(buckling('setting')).toBeGreaterThan(((brakeHold * 2 + camTorque) / RATCHET_BASE) * 1.5);
    expect(bladeStrain({ length: CLICK_LENGTH, width: CLICK_WIDTH.winding, thickness: CLICK_THICKNESS }, A.preload + CLICK_TRAVEL)).toBeLessThan(0.01);
  });

  it('누름 스프링은 드럼의 무게를 넉넉히 이기고, 두 판스프링 모두 변형률 1% 아래다', () => {
    const force = bladeTorque(ALARM_PRESS_SPRING, A.preload) / ALARM_PRESS_SPRING.length;
    const box = new THREE.Box3().setFromObject(movement.alarmDrum.drum).getSize(new THREE.Vector3());
    const weight = box.x * box.y * box.z * 8.5e-6 * 9.8;
    expect(force).toBeGreaterThan(weight * 3);
    expect(bladeStrain(ALARM_PRESS_SPRING, A.preload + ALARM_PRESS_SPRING.travel)).toBeLessThan(0.01);
    const detent = movement.alarmDrum.detent;
    const angles = Array.from({ length: 80 }, () => {
      rig.settle({ ...BASE, alarmSound: 'carillon' }, 1, 0.005);
      return detent.rotation.z;
    });
    rig.settle(BASE);
    const spread = Math.max(...angles) - Math.min(...angles);
    expect(spread).toBeGreaterThan(0.005);
    const found = (detent as THREE.Mesh).geometry.userData.blade as Blade;
    expect(bladeStrain(found, spread + A.preload)).toBeLessThan(0.01);
  });
});
