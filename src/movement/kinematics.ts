// 시각·파워리저브·크로노그래프 상태를 무브먼트 부품의 회전/변형으로 옮기는 키네마틱스 모듈.
import * as THREE from 'three';
import { MovementHandle } from './assembly';
import { MechanismGraph, buildTrainGraph, TIME_SETTING_KEY } from './graph';
import { registerMotionWorks, handAnglesFrom, RegulatorAngles } from './modules/motionWorks';
import {
  registerPerpetualCalendar, calendarDriveMs, calendarPhaseAt, dayWheelDriveMs, readCalendar,
  initialCalendarReadout, CAL_DAY_CLOCK, CalendarReadout,
} from './modules/perpetualCalendar';
import {
  registerHebrewCalendar, readHebrew, initialHebrewReadout, HebrewReadout,
} from './modules/hebrewCalendar';
import {
  registerChronograph, ChronoMechanismDriver, chronoGraphState, readChronograph,
  initialChronoReadout, ChronoReadout,
} from './modules/chronograph';
import {
  registerAstroWorks, setAstroOwnerCity, readAstro, initialAstroReadout,
  siderealMount, ASTRO_ANCHOR_MS, ASTRO_SETTING_KEY, AstroReadout,
} from './modules/astro';
import { registerEquationWorks, readEquation } from './modules/equation';
import {
  registerRepeater, readRepeaterSnails, repeaterGraphState, RepeaterMechanismDriver,
  RepeaterReading,
} from './modules/repeater';
import {
  registerSonnerie, sonnerieGraphState, readNightSilence, SonnerieMechanismDriver,
} from './modules/sonnerie';
import {
  registerAlarm, AlarmMechanismDriver, AlarmSettingDriver, readAlarmReleased, readAlarmSettingAngle,
} from './modules/alarm';
import {
  registerPowerReserve, readCarriers, readPowerReserve, type BarrelAngles, type PowerReserveReadout,
} from './modules/powerReserve';
import {
  registerHandWorks, readHandPipes, WORLD_SLIP_KEY, SIDEREAL_SLIP_KEY, SIDEREAL_MINUTE_SLIP_KEY, SECOND_ZONE_SLIP_KEY, type PipeKey,
} from './modules/handWorks';
import { handTargets, type DrivenHands } from '../dials/dialBindings';
import { Chronograph } from '../core/chronograph';
import type { SonnerieMode, StrikeSequence, StrikeEvent } from '../core/striking';
import {
  ALARM_BARREL_TURNS, MOVEMENT_BARREL_TURNS, MOVEMENT_MAX_HOURS, STRIKING_BARREL_TURNS, type BarrelTurns, CrownPosition,
} from '../core/timeEngine';
import { WorldCity, DEFAULT_OWNER_CITY } from '../core/cities';
import { zonedParts } from '../core/timezone';
import { BarrelAssembly } from '../geometry/mainspring';
import { tourbillonAngles, steppedOuterAngle } from '../geometry/tourbillon';

export interface KinematicsInput {
  /** TimeEngine.trainMs. 태엽이 트레인을 돌린 시간이고, 기구가 받는 유일한 시간이다. */
  trainMs: number;
  /** TimeEngine.setMs. 시각을 맞추느라 센터 아버를 미끄러뜨린 시간. trainMs + setMs가 시뮬레이션 시각이다. */
  setMs: number;
  running: boolean;
  /** 0~1, 배럴 태엽 setWindLevel용. */
  movementWind: number;
  strikingWind: number;
  alarmWind: number;
  /** 시작부터 감긴 배럴 바퀴 수(TimeEngine.wound). 래칫과 감는 쪽 몸체가 이만큼 돈다. */
  wound: BarrelTurns;
  /** columnWheelAngles를 반영한다. */
  chronograph: Chronograph;
  /** 렌더 경과 시간 (탈진기/투르비용용). */
  elapsedSeconds: number;
  dtSeconds: number;
  /** 레귤레이터 바늘이 가리켜야 할 벽시계의 IANA 시간대(오너 도시). */
  displayTimeZone: string;
  /** 제2시간대 바늘이 가리켜야 할 도시의 IANA 시간대. */
  secondTimeZone: string;
  /** 크라운 위치. 키리스 웍스 클러치 슬라이드를 결정한다. */
  crownPosition: CrownPosition;
  /** 소네리 모드. 모드 셀렉터 레버·모드 캠의 3위치를 결정한다. */
  sonnerieMode: SonnerieMode;
  /** 알람 설정 시각(24시간제). 세팅 디스크 목표각과 릴리즈 위상 판정에 쓴다. */
  alarmHour: number;
  alarmMinute: number;
  /** 알람 켜짐 여부. 온/오프 레버 표시에 쓴다(실제 발동 억제는 core/striking.ts가 담당). */
  alarmEnabled: boolean;
}

/** 해머 타격 애니메이션 총 길이(초). */
const STRIKE_DURATION = 0.15;
/** 백스윙 최대 각(rad). 해머 팔이 공에서 멀어지는 방향. */
const BACKSWING = 0.3;
/**
 * 타격 순간 해머가 공 와이어에 닿는 각(rad). 조립(assembly.ts)이 이 각에서 타격면 끝 모서리가 와이어 꼭대기에
 * 0.005 닿도록 해머 피벗 높이를 정하므로, 쉬는 자리(0)에서는 와이어 위로 약 0.38mm 떠 있다
 * (Q8d: 예전 −0.12는 와이어를 파고드는 각이었다).
 */
export const CONTACT = -0.04;
/** 태엽 지오메트리를 다시 쓰는 최소 변화량. */
const WIND_EPSILON = 0.0005;

const DEG2RAD = Math.PI / 180;
/** 센터 아버(1시간에 시계 방향 한 바퀴)가 1밀리초에 도는 각(rad). */
const CENTER_RAD_PER_MS = -(Math.PI * 2) / 3600000;
/** 바늘과 디스크를 관에 끼우는 시각(UTC, trainMs). 어느 표시도 넘어가는 중이 아닌 한낮이다. */
const HAND_MOUNT_MS = Date.UTC(2020, 0, 1, 12);

/** 배럴에서 힘을 내는 몸체가 돈 각(rad). 감긴 바퀴에서 아직 남은 바퀴를 뺀 만큼 풀렸다. */
function releasedAngle(woundTurns: number, turns: number, level: number): number {
  return (woundTurns + turns * (1 - THREE.MathUtils.clamp(level, 0, 1))) * Math.PI * 2;
}

interface HammerState {
  /** 남은 애니메이션 시간(초). 0이면 정지. */
  remaining: number;
}

export class MovementKinematics {
  private readonly movement: MovementHandle;
  private readonly hammerStates: HammerState[];
  /**
   * 무브먼트 전체의 노드 그래프. 시간을 받는 구동원은 무브먼트 배럴 하나이고, 트레인 → 센터 아버 → 모션 웍스 →
   * 캘린더·히브리력·천문·야간 캠이 전부 물림으로 이어진다. 나머지 구동원은 사용자 손과 타격·알람 태엽이 만드는 상태다.
   */
  readonly graph: MechanismGraph;
  /** 마지막으로 평가한 노드 각도. */
  private out: ReadonlyMap<string, number> = new Map();
  /** 투르비용 피니언. 바깥 케이지가 이 피니언과 한 몸이라 트레인이 정한 회전각을 그대로 케이지에 넘긴다. */
  private readonly tourbillonPinion: THREE.Object3D;
  /** 투르비용 피니언의 각속도(rad/ms, 부호 포함). 박자 걸음의 각도 차를 시각 차로 바꿀 때 쓴다. */
  private readonly tourbillonRate: number;
  /** 고르게 흐른 트레인 각에서 읽은 탈진기 박자(연속값). 밸런스·포크는 이 박자로 진동한다. */
  private escapementBeat = 0;
  /** 구동 시간 0에서의 투르비용 피니언 각(rad). 초침은 이 자리에서 12시를 가리키도록 끼운다. */
  private readonly tourbillonZero: number;
  private ownerCity: WorldCity = DEFAULT_OWNER_CITY;
  private astroValues: AstroReadout = initialAstroReadout();
  private equationValue = 0;
  private readonly chronoDriver = new ChronoMechanismDriver();
  private chronoValues: ChronoReadout = initialChronoReadout();
  private handAngles: RegulatorAngles = { minuteRad: 0, hourRad: 0, secondRad: 0 };
  private readonly repeaterDriver = new RepeaterMechanismDriver();
  private repeaterValues: RepeaterReading = { hour: 12, quarter: 0, minute: 0 };
  private readonly sonnerieDriver = new SonnerieMechanismDriver();
  private sonnerieModeValue: SonnerieMode = 'grande';
  private nightSilenceValue = false;
  private lastElapsed = 0;
  private calendarValues: CalendarReadout = initialCalendarReadout();
  private hebrewValues: HebrewReadout = initialHebrewReadout();
  private readonly windLevels = new Map<BarrelAssembly, number>();
  /** 알람 설정 시:분 → 세팅 디스크 이징 각도. 기본값(7:00)은 core/striking.ts AlarmEngine 초기값과 같다. */
  private readonly alarmSettingDriver = new AlarmSettingDriver(7, 0);
  private readonly alarmMechanismDriver = new AlarmMechanismDriver();
  /** 세 배럴이 가득 감겼을 때의 파워리저브 캐리어 각(rad). 조립할 때(생성자) 한 번 정한다. */
  private readonly carriersAtFull: ReturnType<typeof readCarriers> | null = null;
  private powerReserveValues: PowerReserveReadout = { movement: 1, striking: 1, alarm: 1 };
  private alarmReleasedValue = false;
  private alarmSettingAngleValue = 0;
  /** 관에 바늘을 끼운 각(rad). 생성할 때 한 번 눈금과 맞추고 바꾸지 않는다. */
  private readonly handMounts: DrivenHands;
  private pipeAngles: DrivenHands = readHandPipes(new Map());

  constructor(movement: MovementHandle) {
    this.movement = movement;
    this.hammerStates = movement.hammers.map(() => ({ remaining: 0 }));
    this.graph = buildTrainGraph(movement.train);
    this.tourbillonPinion = movement.train.find((g) => g.id === 'tourbillonPinion')!.mesh;
    this.graph.evaluate(0);
    this.tourbillonZero = this.tourbillonPinion.rotation.z;
    this.graph.evaluate(1000);
    this.tourbillonRate = (this.tourbillonPinion.rotation.z - this.tourbillonZero) / 1000;
    registerMotionWorks(this.graph, movement.motionWorks);
    registerRepeater(this.graph, movement.repeater);
    // 소네리는 시각 스네일과 시 랙을 리피터와 공유하므로 반드시 리피터 뒤에 얹는다.
    registerSonnerie(this.graph, movement.sonnerie, movement.repeater);
    registerPerpetualCalendar(this.graph, movement.perpetualCalendar, {
      dayWheel: movement.calendarWheels.dayWheel,
      monthWheel: movement.calendarWheels.monthWheel,
    });
    registerHebrewCalendar(this.graph, movement.hebrewCalendar, {
      hebrewWheel: movement.calendarWheels.hebrewWheel,
    });
    registerAstroWorks(this.graph, movement.astroWorks);
    registerEquationWorks(this.graph, movement.equationWorks);
    registerChronograph(this.graph, movement.chronoWorks);
    registerAlarm(this.graph, movement.alarm);
    registerPowerReserve(this.graph, movement.powerReserve);
    registerHandWorks(this.graph, movement.handWorks);

    // 바늘은 세 배럴을 가득 감아 두고 끼운다. 트레인이 HAND_MOUNT_MS까지 풀어낸 만큼 무브먼트 태엽도 감겨 있는 자세다.
    this.evaluateGraph(HAND_MOUNT_MS, 0, 0, 0, {
      ...repeaterGraphState(new RepeaterMechanismDriver().sample(0)),
      ...sonnerieGraphState(new SonnerieMechanismDriver().sample(0), 'grande'),
      ...chronoGraphState(new ChronoMechanismDriver().sample(new Chronograph(), 0)),
      ...this.auxState({
        dtSeconds: 0, elapsedSeconds: 0, strikingWind: 1, alarmWind: 1,
        wound: { movement: (HAND_MOUNT_MS / 3600000) * (MOVEMENT_BARREL_TURNS / MOVEMENT_MAX_HOURS), striking: 0, alarm: 0 },
        alarmHour: 7, alarmMinute: 0, alarmEnabled: false, crownPosition: 'winding',
      }),
    });
    this.carriersAtFull = readCarriers(this.out);
    this.powerReserveValues = readPowerReserve(this.out, this.carriersAtFull);
    const targets = handTargets({
      hands: this.handAngles, chrono: this.chronoValues, astro: this.astroValues, hebrew: this.hebrewValues,
      calendar: this.calendarValues, alarmSettingRad: this.alarmSettingAngleValue, utcHours: 12,
      equationMinutes: this.equationValue, secondZoneHours: 12,
      powerReserve: this.powerReserveValues, sonnerieMode: 'grande', alarmEnabled: false,
    });
    this.handMounts = this.mapPipes((key) => targets[key] - this.pipeAngles[key]);
  }

  private mapPipes(angle: (key: PipeKey) => number): Record<PipeKey, number> {
    const keys = Object.keys(this.pipeAngles) as PipeKey[];
    return Object.fromEntries(keys.map((key) => [key, angle(key)])) as Record<PipeKey, number>;
  }

  update(input: KinematicsInput): void {
    this.lastElapsed = input.elapsedSeconds;
    this.updateGraph(input);
    this.updateBarrels(input);
    this.updateTourbillon();
    this.updateColumnWheels(input.chronograph);
    this.updateHammers(input.dtSeconds);
    this.updateKeyless(input);
  }

  /** 노드별 회전각(rad). 다음 update에서 덮어써진다. */
  get angles(): ReadonlyMap<string, number> {
    return this.out;
  }

  /** 기어 열이 관째로 돌린 바늘·디스크의 회전각(rad). 관의 각에 끼울 때 맞춘 각을 더한 값이라 눈금식을 거치지 않는다. */
  get drivenHands(): DrivenHands {
    return this.mapPipes((key) => this.pipeAngles[key] + this.handMounts[key]);
  }

  /**
   * 레귤레이터 시·분·초침 회전각(rad). 시·분침은 모션 웍스가, 초침은 투르비용 케이지가 정한다.
   */
  get regulatorHands(): RegulatorAngles {
    return this.handAngles;
  }

  /**
   * 퍼페추얼 캘린더 기구가 만든 표시값(날짜·요일·월·윤년 칸·ISO 주차·월 길이).
   * 전부 스타 휠 각도에서 되읽은 값이라 다이얼은 gregorianInfo를 거치지 않는다.
   */
  get calendarReadout(): CalendarReadout {
    return this.calendarValues;
  }

  /**
   * 히브리력 기구가 만든 표시값(날짜·월·연도·골든 넘버·욤 키푸르).
   * 전부 235슬롯 메토닉 프로그램 휠이 정한 각도에서 되읽은 값이라 hebrewInfo를 거치지 않는다.
   */
  get hebrewReadout(): HebrewReadout {
    return this.hebrewValues;
  }

  /**
   * 크로노그래프 기구가 만든 앞면 다이얼 바늘 각도.
   * 역행 랙·카운터 스타 각도에서 되읽은 값이라 다이얼은 경과초를 직접 쓰지 않는다.
   */
  get chronoReadout(): ChronoReadout {
    return this.chronoValues;
  }

  /**
   * 천문 기구가 만든 뒷면 표시값(항성시·문페이즈·일출일몰·황도).
   * 전부 기어·캠 각도에서 되읽은 값이라 다이얼은 astronomy.ts를 직접 쓰지 않는다.
   */
  get astroReadout(): AstroReadout {
    return this.astroValues;
  }

  /** 시간방정식 키드니 캠 팔로워가 가리키는 값(분). */
  get equationMinutes(): number {
    return this.equationValue;
  }

  /**
   * 오너 도시 변경. 실물에서 도시별 맞춤 일출·일몰 캠을 깎아 끼우는 것에 해당한다 —
   * 캠 프로파일과 지오메트리를 다시 만들고 팔로워 노드를 교체한다.
   */
  setOwnerCity(city: WorldCity): void {
    if (city.name === this.ownerCity.name) return;
    this.ownerCity = city;
    setAstroOwnerCity(this.movement.astroWorks, this.graph, city);
  }

  /**
   * 미닛 리피터 기구가 읽고 있는 시·쿼터·분. 세 스네일 각도에서 되읽은 값이라
   * striking.ts가 같은 시각에 만드는 타격 수와 정확히 일치한다.
   */
  get repeaterReading(): RepeaterReading {
    return this.repeaterValues;
  }

  /**
   * 미닛 리피터 기구를 발동한다. 랙 3개가 그 순간 스네일 값을 기억하고,
   * 개더링 팔레트가 타격 시각에 맞춰 한 스텝씩 회수한다.
   * 슬라이드 조작이 불완전하면 올-오어-나씽 피스가 막아 false를 돌려준다.
   */
  triggerRepeater(slidePush = 1): boolean {
    return this.repeaterDriver.trigger(this.repeaterValues, this.lastElapsed, slidePush);
  }

  /**
   * 그랑/쁘띠 소네리 기구를 발동한다.
   * 타격 시각·타격 수의 단일 출처는 StrikingEngine.update()가 만든 시퀀스이고,
   * 핀 드럼·거버너·리프팅 레버·시 랙은 전부 그 시퀀스의 순수 함수로 움직인다.
   */
  triggerSonnerie(sequences: readonly StrikeSequence[], elapsedSeconds = this.lastElapsed): boolean {
    return this.sonnerieDriver.trigger(sequences, elapsedSeconds);
  }

  /** 야간 침묵 캠 감지 레버가 가리키는 상태(22:00~08:00에 true). */
  get nightSilenceDetected(): boolean {
    return this.nightSilenceValue;
  }

  /** 모드 셀렉터 레버가 서 있는 위치. */
  get sonnerieModeLever(): SonnerieMode {
    return this.sonnerieModeValue;
  }

  /** 해머 타격 트리거: 뒤로 젖혔다 공을 때리고 복귀하는 0.15초 애니메이션 시작. */
  strikeHammer(gong: 0 | 1 | 2 | 3 | 4): void {
    const state = this.hammerStates[gong];
    if (state) state.remaining = STRIKE_DURATION;
  }

  /**
   * 무브먼트 그래프를 한 번 평가하고 표시값을 되읽는다.
   *
   * 트레인은 탈진기가 박자마다 놓아주는 만큼만 나아간다. 먼저 고르게 흐른 각에서 박자를 읽고, 이스케이프 휠이
   * 실제로 가 있는 걸음(steppedOuterAngle)에 해당하는 시간으로 배럴을 놓는다 — 한 박자(0.2초, 바깥 케이지 1.2°)
   * 안의 걸음이라 주기와 평균 속도는 그대로다.
   *
   * 오너 도시 시각과 트레인 시간의 차이는 센터 아버가 센터 휠에서 미끄러진 각이다. 사용자가 시각을 맞추거나 도시를
   * 바꿀 때(또는 서머타임이 바뀔 때)만 변하고, 달리는 동안에는 일정하다. 천문 표시는 UTC를 따르므로 그중 시간대만큼을
   * 천문 센터 피니언에서 되돌린다.
   */
  private updateGraph(input: KinematicsInput): void {
    const smooth = this.tourbillonZero + this.tourbillonRate * input.trainMs;
    this.escapementBeat = tourbillonAngles(smooth).beat;
    const releasedMs = input.trainMs + (steppedOuterAngle(smooth) - smooth) / this.tourbillonRate;

    const zoneMs = this.zoneOffsetMs(input, input.displayTimeZone);
    const secondZoneMs = this.zoneOffsetMs(input, input.secondTimeZone);
    const sonnerie = this.sonnerieDriver.sample(input.elapsedSeconds);
    this.sonnerieModeValue = input.sonnerieMode;
    this.evaluateGraph(releasedMs, input.setMs, zoneMs, secondZoneMs, {
      ...repeaterGraphState(this.repeaterDriver.sample(input.elapsedSeconds)),
      ...sonnerieGraphState(sonnerie, input.sonnerieMode),
      ...chronoGraphState(this.chronoDriver.sample(input.chronograph, input.elapsedSeconds)),
      ...this.auxState(input),
    });
    this.movement.moonDisc.rotation.z = this.pipeAngles.moonDisc + this.handMounts.moonDisc;
  }

  /** 트레인 시간 releasedMs에서 그래프를 평가하고 기구의 표시값과 바늘 관의 각을 되읽는다. */
  private evaluateGraph(
    releasedMs: number, setMs: number, zoneMs: number, secondZoneMs: number, state: Record<string, unknown>,
  ): void {
    const mount = siderealMount(this.ownerCity);
    this.out = this.graph.evaluate(releasedMs, {
      [TIME_SETTING_KEY]: CENTER_RAD_PER_MS * (setMs + zoneMs),
      [ASTRO_SETTING_KEY]: -CENTER_RAD_PER_MS * (zoneMs + ASTRO_ANCHOR_MS),
      // 세계시 디스크는 UTC에, 항성시 표시는 오너 도시의 경도에 맞춰 관이 끝 휠에서 미끄러져 있다.
      [WORLD_SLIP_KEY]: (CENTER_RAD_PER_MS / 24) * zoneMs,
      [SIDEREAL_SLIP_KEY]: -mount,
      [SIDEREAL_MINUTE_SLIP_KEY]: -mount * 24,
      // 제2시간대 시침 관은 UTC로 도는 끝 휠에서 그 도시의 시차만큼 미끄러져 있다(뒷면 바늘이라 도는 방향이 반대다).
      [SECOND_ZONE_SLIP_KEY]: -(CENTER_RAD_PER_MS / 12) * secondZoneMs,
      ...state,
    });

    const out = this.out;
    this.handAngles = {
      ...handAnglesFrom(out),
      // 케이지는 앞에서 볼 때 시계 반대 방향으로 돌고, 초침은 그 회전을 뒤집어 받는다.
      secondRad: this.tourbillonZero - this.tourbillonPinion.rotation.z,
    };
    this.repeaterValues = readRepeaterSnails(out);
    this.nightSilenceValue = readNightSilence(out);
    const phase = calendarPhaseAt(dayWheelDriveMs(out.get(CAL_DAY_CLOCK.id)!, CAL_DAY_CLOCK));
    this.calendarValues = readCalendar(out, phase.day.year);
    this.hebrewValues = readHebrew(out, phase.day.dayIndex);
    this.astroValues = readAstro(out, this.ownerCity);
    this.equationValue = readEquation(out);
    this.chronoValues = readChronograph(out);
    if (this.carriersAtFull) this.powerReserveValues = readPowerReserve(out, this.carriersAtFull);
    this.alarmReleasedValue = readAlarmReleased(out);
    this.alarmSettingAngleValue = readAlarmSettingAngle(out);
    this.pipeAngles = readHandPipes(out);
  }

  /** 시간대 timeZone의 벽시계가 UTC보다 앞선 시간(ms). */
  private zoneOffsetMs(input: KinematicsInput, timeZone: string): number {
    const nowMs = Math.floor((input.trainMs + input.setMs) / 1000) * 1000;
    const p = zonedParts(new Date(nowMs), timeZone);
    return calendarDriveMs(p.year, p.month, p.day, p.hour, p.minute, p.second) - nowMs;
  }

  private updateKeyless(input: KinematicsInput): void {
    this.movement.keyless.update({
      movementWound: input.wound.movement * Math.PI * 2,
      strikingWound: input.wound.striking * Math.PI * 2,
      alarmWound: input.wound.alarm * Math.PI * 2,
      minuteWheelAngle: this.movement.motionWorks.minuteWheel.rotation.z,
      mode: input.crownPosition,
      ratchetAngles: this.movement.clickBarrels.map((b) => b.wound.rotation.z),
      dtSeconds: input.dtSeconds,
    });
    this.movement.crown.rotation.y = this.movement.keyless.stemAngle;
    this.movement.alarmCrown.rotation.x = this.movement.keyless.alarmStemAngle;
  }

  /**
   * 알람(그룹 H) + 파워리저브 차동/크라운 캠(그룹 I)이 읽는 상태.
   * 파워리저브 3세트에는 배럴의 감는 몸체와 내는 몸체가 돈 각을 준다. 무브먼트의 내는 쪽은 그래프의 대기어가 이미 돌고 있다.
   */
  private auxState(input: Pick<
    KinematicsInput,
    'dtSeconds' | 'elapsedSeconds' | 'wound' | 'strikingWind' | 'alarmWind' | 'alarmHour' | 'alarmMinute' | 'alarmEnabled' | 'crownPosition'
  >): Record<string, unknown> {
    const settingAngle = this.alarmSettingDriver.sample(input.dtSeconds, input.alarmHour, input.alarmMinute);
    const alarmDrive = this.alarmMechanismDriver.sample(input.elapsedSeconds);
    const { wound } = input;
    const barrels: BarrelAngles = {
      movementWound: wound.movement * Math.PI * 2,
      strikingWound: wound.striking * Math.PI * 2, strikingOut: releasedAngle(wound.striking, STRIKING_BARREL_TURNS, input.strikingWind),
      alarmWound: wound.alarm * Math.PI * 2, alarmOut: releasedAngle(wound.alarm, ALARM_BARREL_TURNS, input.alarmWind),
    };
    return {
      alarmSet: { hour: input.alarmHour, minute: input.alarmMinute },
      alarmSettingAngle: settingAngle,
      alarmEnabled: input.alarmEnabled,
      alarmDrive,
      crownPosition: input.crownPosition,
      barrels,
    };
  }

  /**
   * 파워리저브 차동의 캐리어 각에서 되읽은 무브먼트·타격·알람 리저브 비율(0~1). timeEngine.xxxReserve와 같은 값이 나와야 한다.
   */
  get powerReserveReadout(): PowerReserveReadout {
    return this.powerReserveValues;
  }

  /** 알람 릴리즈 레버가 지금 노치에 낙하해 있는지. */
  get alarmReleased(): boolean {
    return this.alarmReleasedValue;
  }

  /** 알람 세팅 디스크(12h 스네일 캠) 각도(rad). 앞면 알람 설정 바늘 2개가 여기서 읽는다(P10). */
  get alarmSettingRad(): number {
    return this.alarmSettingAngleValue;
  }

  /**
   * 알람 해머 트레인 + 소형 거버너를 발동한다.
   * 타격 시각·수의 단일 출처는 core/striking.ts AlarmEngine.sequence()이고, 여기서는 그 시퀀스의
   * 총 길이만 받아 경과 시간의 순수 함수로 거버너·감속 기어를 돌린다(P8b 소네리와 같은 패턴).
   */
  triggerAlarm(events: readonly StrikeEvent[], elapsedSeconds = this.lastElapsed): boolean {
    return this.alarmMechanismDriver.trigger(events, elapsedSeconds);
  }

  /**
   * 배럴의 두 몸체와 태엽. 감는 쪽(래칫)은 감긴 바퀴만큼, 내는 쪽은 풀린 바퀴만큼 돌고 그 차이가 태엽의 감김이다.
   * 무브먼트 배럴의 드럼은 대기어와 한 몸이므로 트레인이 정한 각을 그대로 따른다.
   * setWindLevel은 정점 전체를 다시 쓰므로 WIND_EPSILON 이상 변할 때만 호출한다.
   */
  private updateBarrels(input: KinematicsInput): void {
    const m = this.movement;
    const [phaseA, phaseB, phaseStriking, phaseAlarm] = m.keyless.ratchetSeats;
    const greatWheel = (id: string): number => this.out.get(id) ?? 0;
    const targets: Array<[BarrelAssembly, number, number, number, number | null]> = [
      [m.movementBarrels[0], input.movementWind, input.wound.movement, phaseA, greatWheel('barrelWheelA')],
      [m.movementBarrels[1], input.movementWind, input.wound.movement, phaseB, greatWheel('barrelWheelB')],
      [m.strikingBarrel, input.strikingWind, input.wound.striking, phaseStriking, null],
      [m.alarmBarrel, input.alarmWind, input.wound.alarm, phaseAlarm, null],
    ];
    for (const [barrel, raw, woundTurns, phase, driven] of targets) {
      const level = THREE.MathUtils.clamp(raw, 0, 1);
      barrel.wound.rotation.z = phase + woundTurns * Math.PI * 2;
      barrel.output.rotation.z = driven ?? releasedAngle(woundTurns, barrel.turns, level);
      const prev = this.windLevels.get(barrel) ?? Number.NaN;
      if (!(Math.abs(level - prev) < WIND_EPSILON)) {
        barrel.mainspring.setWindLevel(level);
        this.windLevels.set(barrel, level);
      }
    }
  }

  private updateTourbillon(): void {
    this.movement.tourbillon.update(this.tourbillonPinion.rotation.z, this.escapementBeat);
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
