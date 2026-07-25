// 시각·파워리저브·크로노그래프 상태를 무브먼트 부품의 회전/변형으로 옮기는 키네마틱스 모듈.
import * as THREE from 'three';
import { MovementHandle, TrainGear } from './assembly';
import { Chronograph } from '../core/chronograph';
import { gregorianInfo } from '../core/gregorian';
import { hebrewInfo } from '../core/hebrew';
import { moonAge, SYNODIC_MONTH } from '../core/astronomy';
import { BarrelAssembly } from '../geometry/mainspring';

export interface KinematicsInput {
  /** TimeEngine.now. */
  now: Date;
  running: boolean;
  /** 0~1, 배럴 태엽 setWindLevel용. */
  movementWind: number;
  strikingWind: number;
  alarmWind: number;
  /** columnWheelAngles를 반영한다. */
  chronograph: Chronograph;
  /** 렌더 경과 시간 (탈진기/투르비용용). */
  elapsedSeconds: number;
  dtSeconds: number;
}

/** 해머 타격 애니메이션 총 길이(초). */
const STRIKE_DURATION = 0.15;
/** 백스윙 최대 각(rad). 해머 팔이 공에서 멀어지는 방향. */
const BACKSWING = 0.3;
/** 타격 순간 공을 파고드는 각(rad). */
const CONTACT = -0.12;
/** 태엽 지오메트리를 다시 쓰는 최소 변화량. */
const WIND_EPSILON = 0.005;
/**
 * 트레인 위상이 정확히 되풀이되는 주기(시간).
 * 시간당 회전수는 배럴 5/13, 센터 1, 3번 5, 4번 20, 투르비용 피니언 60이라
 * 13시간마다 모든 기어가 정수 바퀴를 돌아 제자리로 온다.
 */
const TRAIN_PERIOD_HOURS = 13;

const DEG2RAD = Math.PI / 180;

/**
 * 맞물린 기어의 각도.
 * 구동 기어(z1, 각도 phi1)와 중심선 방향각 theta에 대해
 * phi2 = theta - (z1/z2)(phi1 - theta) + pi(z2-1)/z2 이면
 * 구동 쪽 잇 중심이 중심선을 향할 때 피동 쪽 잇 골이 마주보게 된다.
 */
function meshedAngle(driverAngle: number, z1: number, z2: number, theta: number): number {
  return theta - (z1 / z2) * (driverAngle - theta) + (Math.PI * (z2 - 1)) / z2;
}

interface HammerState {
  /** 남은 애니메이션 시간(초). 0이면 정지. */
  remaining: number;
}

interface CalendarValues {
  day: number;
  dayOfWeek: number;
  month: number;
  hebrewDay: number;
}

export class MovementKinematics {
  private readonly movement: MovementHandle;
  private readonly timeZone: string;
  private readonly hammerStates: HammerState[];
  private readonly windLevels = new Map<BarrelAssembly, number>();
  private readonly ratchetAngles = new Map<BarrelAssembly, number>();
  private calendarKey = '';
  private calendar: CalendarValues = { day: 1, dayOfWeek: 1, month: 1, hebrewDay: 1 };
  private moonAgeDays = 0;

  constructor(movement: MovementHandle) {
    this.movement = movement;
    this.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    this.hammerStates = movement.hammers.map(() => ({ remaining: 0 }));
    for (const b of this.allBarrels()) {
      this.windLevels.set(b, Number.NaN);
      this.ratchetAngles.set(b, 0);
    }
  }

  private allBarrels(): BarrelAssembly[] {
    const m = this.movement;
    return [...m.movementBarrels, m.strikingBarrel, m.alarmBarrel];
  }

  update(input: KinematicsInput): void {
    this.updateTrain(input.now);
    this.updateCalendar(input.now);
    this.updateBarrels(input);
    this.updateTourbillon(input);
    this.updateColumnWheels(input.chronograph);
    this.updateHammers(input.dtSeconds);
  }

  /** 해머 타격 트리거: 뒤로 젖혔다 공을 때리고 복귀하는 0.15초 애니메이션 시작. */
  strikeHammer(gong: 0 | 1 | 2 | 3 | 4): void {
    const state = this.hammerStates[gong];
    if (state) state.remaining = STRIKE_DURATION;
  }

  /**
   * 기어 트레인 각도를 시각에서 유도한다.
   * 센터 휠은 1시간에 시계 방향 1회전, 이후는 각 마디의 잇수비와 중심선 각도로 연쇄한다.
   */
  private updateTrain(now: Date): void {
    // 에폭 절대 시간을 그대로 쓰면 각도가 1e8 rad까지 커진다.
    // 트레인의 모든 기어는 시간당 회전수 k에 대해 13k가 정수라 13시간마다 위상이 정확히 반복된다.
    const hours = (now.getTime() / 3600000) % TRAIN_PERIOD_HOURS;
    const angles = new Map<string, number>();
    for (const g of this.movement.train) {
      let angle: number;
      if (g.driverId === null) {
        // 센터 휠: 1시간/1회전, +Z에서 볼 때 시계 방향이므로 음수 회전.
        angle = -2 * Math.PI * hours;
      } else {
        const driver = angles.get(g.driverId);
        const driverGear = this.findGear(g.driverId);
        if (driver === undefined || driverGear === undefined) continue;
        angle = g.coaxial ? driver : meshedAngle(driver, driverGear.teeth, g.teeth, g.theta);
      }
      angles.set(g.id, angle);
      g.mesh.rotation.z = angle;
    }
  }

  private findGear(id: string): TrainGear | undefined {
    return this.movement.train.find((g) => g.id === id);
  }

  private updateCalendar(now: Date): void {
    const key = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    if (key !== this.calendarKey) {
      this.calendarKey = key;
      const g = gregorianInfo(now, this.timeZone);
      const h = hebrewInfo(now, this.timeZone);
      this.calendar = { day: g.day, dayOfWeek: g.dayOfWeek, month: g.month, hebrewDay: h.day };
      this.moonAgeDays = moonAge(now);
    }
    const c = this.calendar;
    const w = this.movement.calendarWheels;
    w.dateWheel.rotation.z = -2 * Math.PI * ((c.day - 1) / 31);
    w.dayWheel.rotation.z = -2 * Math.PI * ((c.dayOfWeek - 1) / 7);
    w.monthWheel.rotation.z = -2 * Math.PI * ((c.month - 1) / 12);
    w.hebrewWheel.rotation.z = -2 * Math.PI * ((c.hebrewDay - 1) / 30);
    // 달이 2개라 반 바퀴가 삭망월 한 주기다.
    this.movement.moonDisc.rotation.z = -Math.PI * (this.moonAgeDays / SYNODIC_MONTH);
  }

  /**
   * 배럴 태엽 감김도 반영.
   * setWindLevel은 정점 전체를 다시 쓰므로 0.005 이상 변할 때만 호출한다.
   */
  private updateBarrels(input: KinematicsInput): void {
    const targets: Array<[BarrelAssembly, number]> = [
      [this.movement.movementBarrels[0], input.movementWind],
      [this.movement.movementBarrels[1], input.movementWind],
      [this.movement.strikingBarrel, input.strikingWind],
      [this.movement.alarmBarrel, input.alarmWind],
    ];
    for (const [barrel, raw] of targets) {
      const level = THREE.MathUtils.clamp(raw, 0, 1);
      const prev = this.windLevels.get(barrel);
      if (prev === undefined || Number.isNaN(prev) || Math.abs(level - prev) >= WIND_EPSILON) {
        barrel.mainspring.setWindLevel(level);
        // 감을 때(레벨 상승)만 래칫이 눈에 띄게 돈다. 한 바퀴당 0.2 수준.
        if (prev !== undefined && !Number.isNaN(prev)) {
          const delta = level - prev;
          const angle = (this.ratchetAngles.get(barrel) ?? 0) + delta * Math.PI * 12;
          this.ratchetAngles.set(barrel, angle);
          barrel.ratchet.rotation.z = angle;
        }
        this.windLevels.set(barrel, level);
      }
    }
  }

  private updateTourbillon(input: KinematicsInput): void {
    this.movement.tourbillon.update(input.elapsedSeconds, input.running);
  }

  private updateColumnWheels(chrono: Chronograph): void {
    const angles = chrono.columnWheelAngles;
    for (let i = 0; i < this.movement.columnWheels.length; i++) {
      this.movement.columnWheels[i].rotation.z = angles[i] * DEG2RAD;
    }
  }

  /** 백스윙(0~0.4) → 타격(0.4~0.6) → 복귀(0.6~1.0)를 progress로 보간한다. */
  private updateHammers(dt: number): void {
    for (let i = 0; i < this.hammerStates.length; i++) {
      const state = this.hammerStates[i];
      const hammer = this.movement.hammers[i];
      if (state.remaining <= 0) {
        hammer.rotation.x = 0;
        continue;
      }
      state.remaining = Math.max(0, state.remaining - Math.max(dt, 0));
      const p = 1 - state.remaining / STRIKE_DURATION;
      let angle: number;
      if (p < 0.4) {
        angle = BACKSWING * (p / 0.4);
      } else if (p < 0.6) {
        angle = THREE.MathUtils.lerp(BACKSWING, CONTACT, (p - 0.4) / 0.2);
      } else {
        angle = THREE.MathUtils.lerp(CONTACT, 0, (p - 0.6) / 0.4);
      }
      hammer.rotation.x = angle;
    }
  }
}
