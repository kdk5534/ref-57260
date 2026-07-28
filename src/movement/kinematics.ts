// 시각·파워리저브·크로노그래프 상태를 무브먼트 부품의 회전/변형으로 옮기는 키네마틱스 모듈.
import * as THREE from 'three';
import { MovementHandle } from './assembly';
import { MechanismGraph, buildTrainGraph } from './graph';
import {
  buildMotionWorksGraph, handAnglesFrom, wallClockDriveMs, HandAngles,
} from './modules/motionWorks';
import {
  buildPerpetualCalendarGraph, calendarDriveMs, calendarPhaseAt, readCalendar,
  initialCalendarReadout, CalendarReadout,
} from './modules/perpetualCalendar';
import {
  registerHebrewCalendar, readHebrew, initialHebrewReadout, HebrewReadout,
} from './modules/hebrewCalendar';
import {
  buildChronographGraph, ChronoMechanismDriver, chronoGraphState, readChronograph,
  initialChronoReadout, ChronoReadout,
} from './modules/chronograph';
import {
  registerAstroWorks, setAstroOwnerCity, readAstro, initialAstroReadout,
  astroDriveMs, AstroReadout,
} from './modules/astro';
import { registerEquationWorks, readEquation } from './modules/equation';
import {
  registerRepeater, readRepeaterSnails, repeaterGraphState, RepeaterMechanismDriver,
  RepeaterReading,
} from './modules/repeater';
import {
  registerSonnerie, sonnerieGraphState, readNightSilence, SonnerieMechanismDriver,
} from './modules/sonnerie';
import { Chronograph } from '../core/chronograph';
import type { SonnerieMode, StrikeSequence } from '../core/striking';
import { CrownPosition } from '../core/timeEngine';
import { WorldCity, DEFAULT_OWNER_CITY } from '../core/cities';
import { zonedParts } from '../core/timezone';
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
  /** 레귤레이터 바늘이 가리켜야 할 벽시계의 IANA 시간대(오너 도시). */
  displayTimeZone: string;
  /** 크라운 위치. 키리스 웍스 클러치 슬라이드를 결정한다. */
  crownPosition: CrownPosition;
  /** 소네리 모드. 모드 셀렉터 레버·표시 캠의 3위치를 결정한다. */
  sonnerieMode: SonnerieMode;
}

/** 해머 타격 애니메이션 총 길이(초). */
const STRIKE_DURATION = 0.15;
/** 백스윙 최대 각(rad). 해머 팔이 공에서 멀어지는 방향. */
const BACKSWING = 0.3;
/** 타격 순간 공을 파고드는 각(rad). */
const CONTACT = -0.12;
/** 태엽 지오메트리를 다시 쓰는 최소 변화량. */
const WIND_EPSILON = 0.005;

const DEG2RAD = Math.PI / 180;

interface HammerState {
  /** 남은 애니메이션 시간(초). 0이면 정지. */
  remaining: number;
}

export class MovementKinematics {
  private readonly movement: MovementHandle;
  private readonly hammerStates: HammerState[];
  /** 기어 트레인 노드 그래프. 반복 주기는 잇수비에서 자동 산출된다(현 구성 13시간). */
  private readonly trainGraph: MechanismGraph;
  /**
   * 모션 웍스 노드 그래프(주기 12시간).
   * 트레인과 분리한 이유는 시간 기준이 달라서다 — 트레인은 에폭 UTC(위상이 표시와 무관),
   * 모션 웍스는 바늘이 가리키는 오너 도시 벽시계다.
   */
  private readonly motionGraph: MechanismGraph;
  /**
   * 퍼페추얼 캘린더 그래프. 시간 기준은 오너 도시 벽시계를 UTC처럼 다룬 "캘린더 구동 밀리초"라
   * 로컬 자정이 곧 스타 점프 경계가 된다.
   */
  private readonly calendarGraph: MechanismGraph;
  /**
   * 크로노그래프 기구 그래프. 시간 기준은 렌더 경과초이고 구동 입력은
   * core/chronograph.ts 상태에서 만든 ChronoDriveState 하나뿐이다.
   */
  private readonly chronoGraph: MechanismGraph;
  /**
   * 천문 + 시간방정식 그래프. 시간 기준은 앵커(2020-01-01T00:00Z) 상대 UTC다 —
   * 항성시·월령·태양 위치는 모두 UTC의 함수라 벽시계 기준을 쓸 수 없다.
   */
  private readonly astroGraph: MechanismGraph;
  private ownerCity: WorldCity = DEFAULT_OWNER_CITY;
  private astroValues: AstroReadout = initialAstroReadout();
  private equationValue = 0;
  private readonly chronoDriver = new ChronoMechanismDriver();
  private chronoValues: ChronoReadout = initialChronoReadout();
  private handAngles: HandAngles = { minuteRad: 0, hourRad: 0 };
  private readonly repeaterDriver = new RepeaterMechanismDriver();
  private repeaterValues: RepeaterReading = { hour: 12, quarter: 0, minute: 0 };
  private readonly sonnerieDriver = new SonnerieMechanismDriver();
  private sonnerieModeValue: SonnerieMode = 'grande';
  private nightSilenceValue = false;
  private lastElapsed = 0;
  private calendarValues: CalendarReadout = initialCalendarReadout();
  private hebrewValues: HebrewReadout = initialHebrewReadout();
  private readonly windLevels = new Map<BarrelAssembly, number>();
  private readonly ratchetAngles = new Map<BarrelAssembly, number>();

  constructor(movement: MovementHandle) {
    this.movement = movement;
    this.hammerStates = movement.hammers.map(() => ({ remaining: 0 }));
    this.trainGraph = buildTrainGraph(movement.train).graph;
    this.motionGraph = buildMotionWorksGraph(movement.motionWorks);
    // 미닛 리피터 스네일은 바늘과 같은 벽시계 시:분:초를 읽어야 하므로 모션 웍스 그래프에 얹는다.
    registerRepeater(this.motionGraph, movement.repeater);
    // 소네리는 시각 스네일과 시 랙을 리피터와 공유하므로 같은 그래프에 얹는다(반드시 리피터 뒤).
    registerSonnerie(this.motionGraph, movement.sonnerie, movement.repeater);
    this.calendarGraph = buildPerpetualCalendarGraph(movement.perpetualCalendar, {
      dateWheel: movement.calendarWheels.dateWheel,
      dayWheel: movement.calendarWheels.dayWheel,
      monthWheel: movement.calendarWheels.monthWheel,
    });
    // 히브리력 기구는 시간 기준(오너 도시 벽시계 자정)이 같아 캘린더 그래프에 함께 얹는다.
    registerHebrewCalendar(this.calendarGraph, movement.hebrewCalendar, {
      hebrewWheel: movement.calendarWheels.hebrewWheel,
    });
    this.chronoGraph = buildChronographGraph(movement.chronoWorks);
    this.astroGraph = new MechanismGraph();
    registerAstroWorks(this.astroGraph, movement.astroWorks, { moonDisc: movement.moonDisc });
    registerEquationWorks(this.astroGraph, movement.equationWorks);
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
    this.lastElapsed = input.elapsedSeconds;
    this.updateTrain(input.now);
    this.updateMotionWorks(input);
    this.updateCalendar(input.now, input.displayTimeZone);
    this.updateAstro(input.now);
    this.updateBarrels(input);
    this.updateTourbillon(input);
    this.updateColumnWheels(input.chronograph);
    this.updateChronograph(input);
    this.updateHammers(input.dtSeconds);
    this.updateKeyless(input);
  }

  /**
   * 레귤레이터 분침·시침 회전각(rad). 모션 웍스 출력에서 유도된 값이라
   * 시침 각도는 항상 분침 각도의 정확히 12분의 1로 움직인다.
   */
  get regulatorHands(): HandAngles {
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
    setAstroOwnerCity(this.movement.astroWorks, this.astroGraph, city);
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
   * 기어 트레인 각도를 시각에서 유도한다.
   * 센터 휠은 1시간에 시계 방향 1회전, 이후는 각 마디의 잇수비와 중심선 각도로 연쇄한다.
   * 각 노드가 mesh.rotation.z에 직접 기록하므로 여기서는 평가만 돌린다.
   */
  private updateTrain(now: Date): void {
    this.trainGraph.evaluate(now.getTime());
  }

  /**
   * 모션 웍스를 오너 도시 벽시계로 구동한다.
   * 캐논 피니언은 1시간에 1회전, 아워 휠은 잇수비 12:1로 12시간에 1회전이다.
   * 밀리초를 버리는 것은 기존 분침이 초 단위로만 움직였던 표시를 그대로 유지하기 위해서다.
   */
  private updateMotionWorks(input: KinematicsInput): void {
    const p = zonedParts(input.now, input.displayTimeZone);
    const drive = this.repeaterDriver.sample(input.elapsedSeconds);
    const sonnerie = this.sonnerieDriver.sample(input.elapsedSeconds);
    this.sonnerieModeValue = input.sonnerieMode;
    const out = this.motionGraph.evaluate(wallClockDriveMs(p.hour, p.minute, p.second), {
      ...repeaterGraphState(drive),
      ...sonnerieGraphState(sonnerie, input.sonnerieMode),
    });
    this.handAngles = handAnglesFrom(out);
    this.repeaterValues = readRepeaterSnails(out);
    this.nightSilenceValue = readNightSilence(out);
  }

  private updateKeyless(input: KinematicsInput): void {
    this.movement.keyless.update({
      stemAngle: this.movement.crown.rotation.y,
      mode: input.crownPosition,
      ratchetAngles: this.movement.clickBarrels.map((b) => this.ratchetAngles.get(b) ?? 0),
      dtSeconds: input.dtSeconds,
    });
  }

  /**
   * 퍼페추얼 캘린더 + 히브리력 기구를 구동한다.
   * 날짜·요일·월·히브리 디스크는 전부 스타 휠과 동축 노드라 그래프가 직접 회전을 기록한다.
   */
  private updateCalendar(now: Date, timeZone: string): void {
    const p = zonedParts(now, timeZone);
    const driveMs = calendarDriveMs(p.year, p.month, p.day, p.hour, p.minute, p.second);
    const out = this.calendarGraph.evaluate(driveMs);
    const phase = calendarPhaseAt(driveMs);
    this.calendarValues = readCalendar(out, phase.day.year);
    this.hebrewValues = readHebrew(out, phase.day.dayIndex);
  }

  /**
   * 천문 기구를 구동한다.
   * 문페이즈 디스크는 이제 4단 기어 트레인(59.0611562일/회전)이 직접 돌리고,
   * 항성시·연간 캠·시간방정식 값도 전부 그래프 각도에서 되읽는다.
   */
  private updateAstro(now: Date): void {
    const out = this.astroGraph.evaluate(astroDriveMs(now));
    this.astroValues = readAstro(out, this.movement.astroWorks, this.ownerCity);
    this.equationValue = readEquation(out);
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

  /**
   * 크로노그래프 기구를 구동한다.
   * 상태(시작/스플릿/정지/귀령)와 전환 시각을 관찰해 만든 ChronoDriveState 하나로
   * 클러치·브레이크·집게·해머·하트캠·역행 랙이 전부 결정된다.
   */
  private updateChronograph(input: KinematicsInput): void {
    const state = this.chronoDriver.sample(input.chronograph, input.elapsedSeconds);
    const out = this.chronoGraph.evaluate(0, chronoGraphState(state));
    this.chronoValues = readChronograph(out);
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
