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
import { BEAT_LEAD_KEY } from './modules/midnightWorks';
import { registerEquationWorks, readEquation } from './modules/equation';
import {
  registerRepeater, readRepeaterSnails, repeaterArmed, repeaterRun, RepeaterReading,
} from './modules/repeater';
import { registerSonnerie, sonnerieRun, strikeGraphState } from './modules/sonnerie';
import { registerStrikeWorks } from './modules/strikeWorks';
import { anchorReleases, readAnchor, registerStrikeLocks } from './modules/strikeLocks';
import { HOOK_FREE, HOOK_IDS, registerStrikeHooks } from './modules/strikeHooks';
import { registerRepeaterTrigger } from './modules/repeaterTrigger';
import { selectorAngles, selectorGraphState, type SelectorAngles } from './modules/selectorLayout';
import { readSonnerieMode, registerStrikeSelectors } from './modules/strikeSelectors';
import { readDrumHeld, readNightSilence, registerStrikeSilence } from './modules/strikeSilence';
import { drumSecondsFor, restingStrikeDrive, StrikeTrainDriver, type QuarterIndex, type TimedStrike } from './modules/strikePlan';
import { registerHammers } from './modules/hammers';
import { registerAlarm, ALARM_IDS } from './modules/alarm';
import { alarmGraphState, AlarmTrainDriver, RESTING_ALARM, type AlarmHold } from './modules/alarmPlan';
import { alarmSoundAngle, registerAlarmDrum } from './modules/alarmDrum';
import { registerAlarmHammer } from './modules/alarmHammer';
import { alarmSwitchAngle, brakesGovernor } from './modules/alarmSwitch';
import { registerAlarmCall } from './modules/alarmCall';
import {
  ALARM_HOURS_KEY, ALARM_SETTING_IDS, AlarmSettingDriver, readAlarmSettingAngle, registerAlarmSetting,
} from './modules/alarmSetting';
import { readAlarmLifted, registerAlarmRelease } from './modules/alarmRelease';
import {
  registerPowerReserve, readCarriers, readPowerReserve, CARRIER_SPAN, type BarrelAngles, type PowerReserveReadout,
} from './modules/powerReserve';
import { registerStrikingStop, rockerLimit, StopStarDriver, STOP_IDS, STOP_SEAT_KEY } from './modules/strikingStop';
import {
  registerHandWorks, readHandPipes, WORLD_SLIP_KEY, SIDEREAL_SLIP_KEY, STAR_SLIP_KEY, SUN_SLIP_KEY, SIDEREAL_MINUTE_SLIP_KEY, SECOND_ZONE_SLIP_KEY, type PipeKey,
} from './modules/handWorks';
import { registerYearWorks } from './modules/yearWorks';
import { registerZoneWorks, CITY_TURN_KEY, ZONE_IDS } from './modules/zoneWorks';
import { handTargets, type DrivenHands } from '../dials/dialBindings';
import { Chronograph } from '../core/chronograph';
import type { AlarmSound, SonnerieMode, StrikeSequence } from '../core/striking';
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
  /** 크라운으로 맞춰 둔 제2시간대 시침이 UTC보다 앞선 시간(ms)과, 도시 디스크가 넘어온 칸수. */
  secondZoneMs: number;
  cityTurn: number;
  /** 크라운 위치. 키리스 웍스 클러치 슬라이드를 결정한다. */
  crownPosition: CrownPosition;
  /** 소네리 모드와 야간 침묵 설정. 케이스의 두 셀렉터가 설 자리를 정하고, 나머지는 셀렉터에 이어진 링과 레버가 한다. */
  sonnerieMode: SonnerieMode;
  nightSilence: boolean;
  /** 알람 설정 시각(24시간제). 알람 크라운이 차동의 링을 여기까지 돌린다. */
  alarmHour: number;
  alarmMinute: number;
  /** 알람 켜짐 여부와 소리. 케이스의 켬/끔 셀렉터가 온/오프 레버로 거버너를 붙잡았다 놓고, 알람음 셀렉터가 드럼을 올리고 내린다. */
  alarmEnabled: boolean;
  alarmSound: AlarmSound;
}

/** 셀렉터를 옮기는 손의 빠르기(1/초). */
const SELECTOR_RATE = 12;
/** 태엽 지오메트리를 다시 쓰는 최소 변화량. */
const WIND_EPSILON = 0.0005;

/** 센터 아버(1시간에 시계 방향 한 바퀴)가 1밀리초에 도는 각(rad). */
const CENTER_RAD_PER_MS = -(Math.PI * 2) / 3600000;
/** 바늘과 디스크를 관에 끼우는 시각(UTC, trainMs). 어느 표시도 넘어가는 중이 아닌 한낮이다. */
const HAND_MOUNT_MS = Date.UTC(2020, 0, 1, 12);

/** 배럴에서 힘을 내는 몸체가 돈 각(rad). 감긴 바퀴에서 아직 남은 바퀴를 뺀 만큼 풀렸다. */
function releasedAngle(woundTurns: number, turns: number, level: number): number {
  return (woundTurns + turns * (1 - THREE.MathUtils.clamp(level, 0, 1))) * Math.PI * 2;
}

export class MovementKinematics {
  private readonly movement: MovementHandle;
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
  /** 소네리와 리피터가 함께 쓰는 타격 트레인. 타격 배럴이 풀린 만큼만 돈다. */
  private readonly strikeDriver = new StrikeTrainDriver();
  private repeaterValues: RepeaterReading = { hour: 12, quarter: 0, minute: 0 };
  /** 케이스 셀렉터 둘이 지금 서 있는 각. 첫 프레임에 설정에 맞춰 세운다. */
  private selectors: SelectorAngles | null = null;
  /** 앞 프레임에 침묵이 드럼을 붙잡고 있었는지. */
  private drumSilenced = false;
  private lastElapsed = 0;
  private calendarValues: CalendarReadout = initialCalendarReadout();
  private hebrewValues: HebrewReadout = initialHebrewReadout();
  private readonly windLevels = new Map<BarrelAssembly, number>();
  /** 알람 크라운이 맞춰 놓은 시각. 기본값(7:00)은 core/striking.ts AlarmEngine 초기값과 같다. */
  private readonly alarmSettingDriver = new AlarmSettingDriver(7, 0);
  /** 알람 드럼. 알람 배럴이 풀린 만큼만 돈다. */
  private readonly alarmDriver = new AlarmTrainDriver();
  /** 릴리즈 레버와 온/오프 레버가 지금 드럼을 붙잡고 있는 모양. */
  private alarmHold: AlarmHold = { lifted: true, enabled: false };
  /** 알람음 셀렉터와 켬/끔 셀렉터가 지금 서 있는 각. 첫 프레임에 설정에 맞춰 세운다. */
  private alarmKnobs: { sound: number; onOff: number } | null = null;
  /** 세 배럴이 가득 감겼을 때의 파워리저브 캐리어 각(rad). 조립할 때(생성자) 한 번 정한다. */
  private readonly carriersAtFull: ReturnType<typeof readCarriers> | null = null;
  private powerReserveValues: PowerReserveReadout = { movement: 1, striking: 1, alarm: 1 };
  private readonly stopStarDriver = new StopStarDriver();
  private alarmSettingAngleValue = 0;
  /** 관에 바늘을 끼운 각(rad). 생성할 때 한 번 눈금과 맞추고 바꾸지 않는다. */
  private readonly handMounts: DrivenHands;
  private pipeAngles: DrivenHands = readHandPipes(new Map());

  constructor(movement: MovementHandle) {
    this.movement = movement;
    this.graph = buildTrainGraph(movement.train);
    this.tourbillonPinion = movement.train.find((g) => g.id === 'tourbillonPinion')!.mesh;
    this.graph.evaluate(0);
    this.tourbillonZero = this.tourbillonPinion.rotation.z;
    this.graph.evaluate(1000);
    this.tourbillonRate = (this.tourbillonPinion.rotation.z - this.tourbillonZero) / 1000;
    registerMotionWorks(this.graph, movement.motionWorks);
    registerRepeater(this.graph, movement.repeater);
    registerSonnerie(this.graph, movement.sonnerie);
    registerStrikeWorks(this.graph, movement.strikeWorks);
    registerStrikeLocks(this.graph, movement.strikeLocks);
    registerRepeaterTrigger(this.graph, movement.repeaterTrigger, movement.caseExterior.knobs.repeater);
    registerStrikeSelectors(this.graph, movement.strikeSelectors, movement.caseExterior.knobs);
    registerStrikeSilence(this.graph, movement.strikeSilence);
    registerStrikeHooks(this.graph, movement.strikeHooks);
    registerHammers(this.graph, movement.hammerWorks);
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
    registerAlarm(this.graph, movement.alarm, movement.caseExterior.knobs.alarmSwitch);
    registerAlarmSetting(this.graph, movement.alarmSetting);
    registerAlarmRelease(this.graph, movement.alarmRelease);
    registerAlarmDrum(this.graph, movement.alarmDrum, movement.alarmRelease, movement.caseExterior.knobs.alarmSound);
    registerAlarmCall(this.graph, movement.alarmCall);
    registerAlarmHammer(this.graph, movement.alarmHammer);
    registerPowerReserve(this.graph, movement.powerReserve);
    registerStrikingStop(this.graph, movement.strikingStop);
    registerHandWorks(this.graph, movement.handWorks);
    registerYearWorks(this.graph, movement.yearWorks);
    registerZoneWorks(this.graph, movement.zoneWorks);

    // 바늘은 세 배럴을 가득 감아 두고 끼운다. 트레인이 HAND_MOUNT_MS까지 풀어낸 만큼 무브먼트 태엽도 감겨 있는 자세다.
    this.evaluateGraph(HAND_MOUNT_MS, 0, 0, 0, {
      ...strikeGraphState(restingStrikeDrive()),
      ...selectorGraphState(selectorAngles('grande', true)),
      ...alarmGraphState(RESTING_ALARM, alarmSoundAngle('plain'), alarmSwitchAngle(false)),
      ...chronoGraphState(new ChronoMechanismDriver().sample(new Chronograph(), 0)),
      ...this.auxState({
        dtSeconds: 0, elapsedSeconds: 0, strikingWind: 1, alarmWind: 1,
        wound: { movement: (HAND_MOUNT_MS / 3600000) * (MOVEMENT_BARREL_TURNS / MOVEMENT_MAX_HOURS), striking: 0, alarm: 0 },
        alarmHour: 7, alarmMinute: 0,
      }),
      [CITY_TURN_KEY]: 0,
    });
    this.carriersAtFull = readCarriers(this.out);
    this.powerReserveValues = readPowerReserve(this.out, this.carriersAtFull);
    const targets = handTargets({
      hands: this.handAngles, chrono: this.chronoValues, astro: this.astroValues, hebrew: this.hebrewValues,
      calendar: this.calendarValues, alarmSettingRad: this.alarmSettingAngleValue, utcHours: 12,
      equationMinutes: this.equationValue, secondZoneHours: 12, cityTurn: 0,
      powerReserve: this.powerReserveValues, sonnerieMode: 'grande', nightSilence: true, alarmEnabled: false, alarmSound: 'plain', chronoPresses: 0,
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
    this.updateColumnWheels();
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
   * 전부 스타와 19년 프로그램 링을 읽는 레버의 각도에서 되읽은 값이라 hebrewInfo를 거치지 않는다.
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
   * 미닛 리피터 기구를 발동한다. 랙 3개가 그 순간 스네일에 떨어지고, 팔레트가 타격 트레인에 돌려져 한 톱니씩 거둔다.
   * 슬라이드 조작이 불완전하면 올-오어-나씽 피스가 막고, 트레인이 이미 돌고 있으면 잠금이 걸려 있어 false를 돌려준다.
   */
  triggerRepeater(slidePush = 1): boolean {
    return repeaterArmed(slidePush) && this.strikeDriver.trigger(repeaterRun(this.repeaterValues), null, this.lastElapsed);
  }

  /**
   * 그랑/쁘띠 소네리 기구를 발동한다. 쿼터가 된 것과 시각 타종의 수는 StrikingEngine.update()가 만든 시퀀스가 알리고, 드럼은
   * 자기 차례의 멜로디를 친 뒤 배럴이 풀리는 만큼 시 축에 힘을 넘긴다. 앞의 타종이 남아 있으면 끝까지 돈 것으로 치고 이어서 건다.
   */
  triggerSonnerie(sequences: readonly StrikeSequence[], elapsedSeconds = this.lastElapsed): boolean {
    const plan = sonnerieRun(sequences, this.strikeDriver.waitingQuarter);
    if (!plan) return false;
    this.strikeDriver.finish();
    return this.strikeDriver.trigger(plan.run, plan.quarter, elapsedSeconds);
  }

  /** 쿼터를 여럿 건너뛰었을 때 그동안 울렸을 멜로디만큼 드럼을 돌려, 시퀀스가 치는 쿼터 앞에 세운다. */
  skipStrikes(sequences: readonly StrikeSequence[]): void {
    const plan = sonnerieRun(sequences);
    if (plan) this.strikeDriver.skipTo(plan.quarter);
  }

  /** 시계를 다른 시각으로 옮겼을 때, 울리던 종을 그치고 핀 드럼을 다음에 칠 쿼터 앞에 세운다. */
  settleStriking(quarter: QuarterIndex): void {
    this.strikeDriver.settle(quarter);
  }

  /** 알람 드럼이 대기 턱을 떠난 뒤로 돈 초. */
  get alarmDrumPosition(): number {
    return this.alarmDriver.position;
  }

  /** 시계를 다른 시각으로 옮겼을 때, 울리던 알람을 그치고 드럼을 position 자리에 세운다. */
  settleAlarm(position: number): void {
    this.alarmDriver.settle(position);
    // 레버가 옮긴 시각에 맞춰 서는 것은 다음 프레임이다. 그때까지 드럼을 붙잡아 둔다.
    this.alarmHold = { lifted: true, enabled: false };
  }

  /** 핀 드럼을 다음에 칠 쿼터 앞에 맞춰 끼운다. 시계를 처음 맞출 때 한 번 부른다. */
  mountStrikingDrum(quarter: QuarterIndex): void {
    this.strikeDriver.mountDrum(quarter);
  }

  /** 렌더 시간 dt초 동안 타격 트레인이 돌려는 시간(초). 타격 태엽이 이만큼 풀려야 해머가 움직인다. */
  strikingDemand(dtSeconds: number, elapsedSeconds: number): number {
    return this.strikeDriver.demand(dtSeconds, elapsedSeconds);
  }

  /** horizon초 안에 떨어질 해머. 태엽이 available초치밖에 없으면 그 뒤의 타격은 나오지 않는다. */
  takeStrikes(horizon: number, available: number): TimedStrike[] {
    return this.strikeDriver.takeStrikes(horizon, available);
  }

  /** 야간 침묵 캠 감지 레버가 가리키는 상태(22:00~08:00에 true). */
  get nightSilenceDetected(): boolean {
    return readNightSilence(this.out);
  }

  /** 모드 레버가 서 있는 위치. */
  get sonnerieModeLever(): SonnerieMode {
    return readSonnerieMode(this.out);
  }

  /** 알람 시각을 지나갔다. 배속이 빨라 레버가 떨어져 있는 동안을 건너뛰어도 드럼은 풀린다. */
  releaseAlarm(): void {
    this.alarmDriver.release();
  }

  /** 렌더 시간 dt초 동안 알람 드럼이 돌려는 시간(초). 알람 태엽이 이만큼 풀려야 해머가 움직인다. */
  alarmDemand(dtSeconds: number): number {
    return this.alarmDriver.demand(dtSeconds, this.alarmHold);
  }

  /** horizon초 안에 알람 드럼이 떨어뜨릴 해머. 태엽이 available초치밖에 없으면 그 뒤의 타격은 나오지 않는다. */
  takeAlarmStrikes(horizon: number, available: number): TimedStrike[] {
    return this.alarmDriver.takeStrikes(horizon, available, this.alarmHold);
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
    const strike = this.strikeDriver.sample(
      releasedAngle(input.wound.striking, STRIKING_BARREL_TURNS, input.strikingWind), input.elapsedSeconds,
    );
    this.moveSelectors(input);
    this.evaluateGraph(releasedMs, input.setMs, zoneMs, input.secondZoneMs, {
      ...strikeGraphState(strike),
      ...selectorGraphState(this.selectors!),
      ...this.moveAlarm(input),
      ...chronoGraphState(this.chronoDriver.sample(input.chronograph, input.elapsedSeconds, (input.trainMs - releasedMs) / 1000)),
      ...this.auxState(input),
      [BEAT_LEAD_KEY]: input.trainMs - releasedMs,
      [CITY_TURN_KEY]: input.cityTurn,
    });
    this.lockDrum(input);
    // 차임 알람의 드럼이 소네리 훅을 열었을 때, 쁘띠 훅까지 들려 있으면(그랑) 시 랙이 떨어진다.
    if (this.alarmDriver.takeCall() && this.out.get(HOOK_IDS.petite)! >= HOOK_FREE.hour) {
      this.strikeDriver.call(this.repeaterValues.hour, input.elapsedSeconds);
    }
    this.alarmHold = { lifted: readAlarmLifted(this.out), enabled: !brakesGovernor(this.out.get(ALARM_IDS.onOff)!) };
    this.movement.moonDisc.rotation.z = this.pipeAngles.moonDisc + this.handMounts.moonDisc;
  }

  /** 케이스 셀렉터 둘을 설정한 자리로 옮긴다. */
  private moveSelectors(input: KinematicsInput): void {
    const target = selectorAngles(input.sonnerieMode, input.nightSilence);
    const from = this.selectors ?? target;
    const k = 1 - Math.exp(-Math.max(0, input.dtSeconds) * SELECTOR_RATE);
    this.selectors = {
      silence: from.silence + (target.silence - from.silence) * k, strike: from.strike + (target.strike - from.strike) * k,
    };
  }

  /**
   * 알람 드럼을 배럴이 풀린 만큼 돌리고, 케이스의 켬/끔 셀렉터와(드럼이 서 있으면) 알람음 셀렉터를 설정한 자리로 옮긴다. 알람 크라운으로
   * 시각을 맞추는 동안에는 켬/끔 셀렉터를 S에 둔다.
   */
  private moveAlarm(input: KinematicsInput): Record<string, unknown> {
    const target = {
      sound: alarmSoundAngle(this.alarmDriver.select(input.alarmSound)),
      onOff: alarmSwitchAngle(input.alarmEnabled && !this.alarmSettingDriver.busy),
    };
    const from = this.alarmKnobs ?? target;
    const k = 1 - Math.exp(-Math.max(0, input.dtSeconds) * SELECTOR_RATE);
    this.alarmKnobs = { sound: from.sound + (target.sound - from.sound) * k, onOff: from.onOff + (target.onOff - from.onOff) * k };
    const released = releasedAngle(input.wound.alarm, ALARM_BARREL_TURNS, input.alarmWind);
    return alarmGraphState(this.alarmDriver.sample(released, this.alarmHold, input.dtSeconds), this.alarmKnobs.sound, this.alarmKnobs.onOff);
  }

  /**
   * 앵커가 드럼을 놓는지 읽어 구동기에 알린다. 침묵 레버가 붙잡고 있던 드럼을 C의 단이 억지로 놓게 하면, 앵커가 내려와 있는 한 밀린
   * 멜로디를 바로 친다.
   */
  private lockDrum(input: KinematicsInput): void {
    const driver = this.strikeDriver;
    const silent = readDrumHeld(this.out);
    const lifted = anchorReleases(readAnchor(this.out), driver.waitingQuarter);
    driver.anchor(lifted);
    if (this.drumSilenced && !silent && !lifted && driver.drumReady) {
      const quarter = driver.waitingQuarter;
      const hour = quarter === 4 || input.sonnerieMode === 'grande' ? this.repeaterValues.hour : 0;
      driver.trigger({ drum: drumSecondsFor(quarter), hour, quarter: 0, minute: 0 }, quarter, input.elapsedSeconds);
    }
    this.drumSilenced = silent;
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
      // 별자리 디스크는 항성시 바늘과 반대쪽으로 돌고, 태양 바늘은 지방 평균 태양시로 돈다.
      [STAR_SLIP_KEY]: mount,
      [SUN_SLIP_KEY]: -THREE.MathUtils.degToRad(this.ownerCity.longitudeDeg),
      // 제2시간대 시침 관은 UTC로 도는 끝 휠에서 크라운으로 옮긴 만큼 미끄러져 있다(뒷면 바늘이라 도는 방향이 반대다).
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
    const phase = calendarPhaseAt(dayWheelDriveMs(out.get(CAL_DAY_CLOCK.id)!, CAL_DAY_CLOCK));
    this.calendarValues = readCalendar(out, phase.day.year);
    this.hebrewValues = readHebrew(out, phase.day.dayIndex);
    this.astroValues = readAstro(out, this.ownerCity);
    this.equationValue = readEquation(out);
    this.chronoValues = readChronograph(out);
    if (this.carriersAtFull) this.powerReserveValues = readPowerReserve(out, this.carriersAtFull);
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
    const { zoneWorks } = this.movement;
    zoneWorks.update({ hourAngle: this.out.get('hand:secondZoneMinute:0')!, cityAngle: this.out.get(ZONE_IDS.star)!, dtSeconds: input.dtSeconds });
    this.movement.keyless.update({
      movementWound: input.wound.movement * Math.PI * 2,
      strikingWound: input.wound.striking * Math.PI * 2,
      strikingLimit: rockerLimit(this.out.get(STOP_IDS.lever)!),
      alarmWound: input.wound.alarm * Math.PI * 2,
      alarmSetting: this.out.get(ALARM_SETTING_IDS.crown)!,
      minuteWheelAngle: this.movement.motionWorks.minuteWheel.rotation.z,
      zoneWheelAngle: zoneWorks.shaftAngle,
      mode: input.crownPosition,
      ratchetAngles: this.movement.clickBarrels.map((b) => b.wound.rotation.z),
      dtSeconds: input.dtSeconds,
    });
    this.movement.crown.rotation.y = this.movement.keyless.stemAngle;
    this.movement.crown.position.y = this.movement.keyless.stemTravel;
    this.movement.caseExterior.indicator.rotation.z = this.movement.keyless.indicatorAngle;
    this.movement.alarmCrown.rotation.x = this.movement.keyless.alarmStemAngle;
  }

  /**
   * 알람(그룹 H) + 파워리저브 차동(그룹 I)이 읽는 상태.
   * 파워리저브 3세트에는 배럴의 감는 몸체와 내는 몸체가 돈 각을 준다. 무브먼트의 내는 쪽은 그래프의 대기어가 이미 돌고 있다.
   */
  private auxState(input: Pick<
    KinematicsInput,
    'dtSeconds' | 'elapsedSeconds' | 'wound' | 'strikingWind' | 'alarmWind' | 'alarmHour' | 'alarmMinute'
  >): Record<string, unknown> {
    const alarmHours = this.alarmSettingDriver.sample(
      input.dtSeconds, input.alarmHour, input.alarmMinute, (step) => this.movement.keyless.engageAlarm('setting', step),
    );
    const { wound } = input;
    const barrels: BarrelAngles = {
      movementWound: wound.movement * Math.PI * 2,
      strikingWound: wound.striking * Math.PI * 2, strikingOut: releasedAngle(wound.striking, STRIKING_BARREL_TURNS, input.strikingWind),
      alarmWound: wound.alarm * Math.PI * 2, alarmOut: releasedAngle(wound.alarm, ALARM_BARREL_TURNS, input.alarmWind),
    };
    return {
      [ALARM_HOURS_KEY]: alarmHours,
      barrels,
      [STOP_SEAT_KEY]: this.stopStarDriver.update((input.strikingWind - 1) * CARRIER_SPAN.striking),
    };
  }

  /**
   * 파워리저브 차동의 캐리어 각에서 되읽은 무브먼트·타격·알람 리저브 비율(0~1). timeEngine.xxxReserve와 같은 값이 나와야 한다.
   */
  get powerReserveReadout(): PowerReserveReadout {
    return this.powerReserveValues;
  }

  /** 알람 크라운이 맞춰 놓은 시각의 12시간 각도(rad, 시계 방향이 −). 앞면 알람 설정 바늘 2개가 여기서 읽는다(P10). */
  get alarmSettingBusy(): boolean {
    return this.alarmSettingDriver.busy;
  }

  get alarmSettingRad(): number {
    return this.alarmSettingAngleValue;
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

  private updateColumnWheels(): void {
    const { columns, pushers } = this.chronoDriver.current;
    this.movement.columnWheels.forEach((wheel, i) => { wheel.rotation.z = columns[i]; });
    this.movement.caseExterior.pushers.crown.position.y = -pushers.crown;
    this.movement.caseExterior.pushers.split.position.x = -pushers.split;
  }
}
