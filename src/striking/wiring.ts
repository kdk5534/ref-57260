// 매 프레임 소네리/알람 상태 머신을 폴링해 타격 트레인을 풀고 해머가 떨어지는 때에 소리를 맞추는 배선 모듈
import { AppState } from '../appState';
import { ChimePlayer } from '../audio/westminster';
import { MovementKinematics } from '../movement/kinematics';
import type { QuarterIndex } from '../movement/modules/strikePlan';
import { STRIKING_RUN_SECONDS } from '../core/timeEngine';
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
    const { minute } = zonedParts(this.prevNow, app.ownerCity.timeZone);
    kinematics.mountStrikingDrum((Math.floor(minute / 15) + 1) as QuarterIndex);
  }

  poll(dtSeconds: number, elapsedSeconds: number): void {
    const prev = this.prevNow;
    const curr = this.app.engine.now;
    this.prevNow = curr;

    this.pollStriking(prev, curr);
    this.pollAlarm(prev, curr);
    this.runStrikingTrain(dtSeconds, elapsedSeconds);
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
    const strikes = this.kinematics.takeStrikes(STRIKE_HORIZON, engine.strikingReserve * STRIKING_RUN_SECONDS);
    if (!this.isHighSpeed()) {
      this.chime.playSequence(strikes.map(({ seconds, gong }) => ({ atMs: seconds * 1000, gong, strength: 1 })));
    }
    engine.runStriking(this.kinematics.strikingDemand(dtSeconds, elapsedSeconds));
  }

  private pollAlarm(prev: Date, curr: Date): void {
    const events = this.app.alarm.update(prev, curr, this.app.ownerCity.timeZone);
    if (!events || events.length === 0) return;
    if (this.app.engine.alarmReserve <= 0) return;

    // 같은 시퀀스로 알람 해머 트레인·소형 거버너 기구도 함께 돌린다.
    this.kinematics.triggerAlarm(events);

    if (this.isHighSpeed()) {
      this.kinematics.strikeHammer(events[0].gong);
      console.log(`[alarm] 배속 ${this.app.engine.speed}x — 오디오 생략, 해머만 재생`);
    } else {
      this.chime.playSequence(events, { onStrike: (gong) => this.kinematics.strikeHammer(gong) });
    }
    this.app.engine.consumeAlarm(events.length);
  }
}
