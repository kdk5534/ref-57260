// 매 프레임 소네리/알람 상태 머신을 폴링해 타격 트레인을 풀고 해머가 떨어지는 때에 소리를 맞추는 배선 모듈
import { AppState } from '../appState';
import { ChimePlayer } from '../audio/westminster';
import { MovementKinematics } from '../movement/kinematics';
import type { QuarterIndex, TimedStrike } from '../movement/modules/strikePlan';
import { ALARM_RUN_SECONDS, STRIKING_RUN_SECONDS } from '../core/timeEngine';
import { zonedParts } from '../core/timezone';

/** 이 배속을 초과하면 오디오 재생을 생략한다. */
const HIGH_SPEED_THRESHOLD = 60;
const QUARTER_MS = 15 * 60 * 1000;
/** 해머가 떨어지기 이만큼 전에 소리를 예약한다(초). 프레임 간격이 들쭉날쭉해도 박자가 흔들리지 않는다. */
const STRIKE_HORIZON = 0.1;

/**
 * 소네리/알람/미닛 리피터를 타격 태엽과 소리에 연결하는 배선.
 * 매 프레임 poll()을 호출하면 지난 시각과 비교해 발동하고, 트레인이 도는 만큼 태엽을 풀며, 곧 떨어질 해머의 소리를 예약한다.
 */
export class StrikingWiring {
  private readonly app: AppState;
  private readonly chime: ChimePlayer;
  private readonly kinematics: MovementKinematics;
  private prevNow: Date;

  constructor(app: AppState, chime: ChimePlayer, kinematics: MovementKinematics) {
    this.app = app;
    this.chime = chime;
    this.kinematics = kinematics;
    this.prevNow = app.engine.now;
    kinematics.mountStrikingDrum(this.nextQuarter());
  }

  /**
   * 보여 주려고 시각을 옮겼거나 되돌렸다. 그 사이의 종은 울리지 않고, 울리던 종도 그친다. 알람 드럼은 alarmDrum 자리에 세운다.
   */
  settle(alarmDrum: number): void {
    this.prevNow = this.app.engine.now;
    this.kinematics.settleStriking(this.nextQuarter());
    this.kinematics.settleAlarm(alarmDrum);
  }

  /** 알람 드럼이 지금 선 자리. settle로 되돌릴 때 준다. */
  get alarmDrum(): number {
    return this.kinematics.alarmDrumPosition;
  }

  private nextQuarter(): QuarterIndex {
    const { minute } = zonedParts(this.prevNow, this.app.ownerCity.timeZone);
    return (Math.floor(minute / 15) + 1) as QuarterIndex;
  }

  poll(dtSeconds: number, elapsedSeconds: number): void {
    const prev = this.prevNow;
    const curr = this.app.engine.now;
    this.prevNow = curr;

    this.pollStriking(prev, curr);
    if (this.app.alarm.update(prev, curr, this.app.ownerCity.timeZone)) this.kinematics.releaseAlarm();
    this.runStrikingTrain(dtSeconds, elapsedSeconds);
    this.runAlarmTrain(dtSeconds);
  }

  /** 미닛 리피터 트리거. panel의 버튼에서 호출한다. 랙이 떨어지는 깊이와 타격 수는 세 스네일이 정한다. */
  triggerRepeater(): void {
    if (this.app.engine.strikingReserve > 0) this.kinematics.triggerRepeater();
  }

  private isHighSpeed(): boolean {
    return this.app.engine.speed > HIGH_SPEED_THRESHOLD;
  }

  private pollStriking(prev: Date, curr: Date): void {
    const sequences = this.app.striking.update(prev, curr, this.app.ownerCity.timeZone);
    if (sequences.length === 0) return;
    if (this.app.engine.strikingReserve <= 0) return;

    // 쿼터를 여럿 건너뛰었으면 그동안의 멜로디를 울리지 않은 채 드럼만 돌려 세운다.
    if (Math.floor(curr.getTime() / QUARTER_MS) - Math.floor(prev.getTime() / QUARTER_MS) > 1) this.kinematics.skipStrikes(sequences);
    this.kinematics.triggerSonnerie(sequences);
  }

  /** 타격 트레인이 이번 프레임에 도는 만큼 태엽을 풀고, 곧 떨어질 해머의 소리를 예약한다. */
  private runStrikingTrain(dtSeconds: number, elapsedSeconds: number): void {
    const { engine } = this.app;
    this.playStrikes(this.kinematics.takeStrikes(STRIKE_HORIZON, engine.strikingReserve * STRIKING_RUN_SECONDS));
    engine.runStriking(this.kinematics.strikingDemand(dtSeconds, elapsedSeconds));
  }

  /** 릴리즈 레버가 놓은 알람 드럼이 이번 프레임에 도는 만큼 알람 태엽을 풀고, 곧 떨어질 해머의 소리를 예약한다. */
  private runAlarmTrain(dtSeconds: number): void {
    const { engine } = this.app;
    this.playStrikes(this.kinematics.takeAlarmStrikes(STRIKE_HORIZON, engine.alarmReserve * ALARM_RUN_SECONDS));
    engine.runAlarm(this.kinematics.alarmDemand(dtSeconds));
  }

  private playStrikes(strikes: readonly TimedStrike[]): void {
    if (this.isHighSpeed()) return;
    this.chime.playSequence(strikes.map(({ seconds, gong, strength = 1 }) => ({ atMs: seconds * 1000, gong, strength })));
  }
}
