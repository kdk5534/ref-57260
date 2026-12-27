// 매 프레임 소네리/알람 상태 머신을 폴링해 오디오 재생과 해머 애니메이션을 동기화하는 배선 모듈
import { AppState } from '../appState';
import { ChimePlayer } from '../audio/westminster';
import { MovementKinematics } from '../movement/kinematics';

/** 이 배속을 초과하면 오디오 재생을 생략하고 해머만 1회 재생한다. */
const HIGH_SPEED_THRESHOLD = 60;

/**
 * 소네리/알람/미닛 리피터를 실제 오디오·해머 애니메이션에 연결하는 배선.
 * 매 프레임 poll()을 호출하면 내부에 저장한 이전 시각과 현재 시각을 비교해 이벤트를 재생한다.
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
  }

  poll(): void {
    const prev = this.prevNow;
    const curr = this.app.engine.now;
    this.prevNow = curr;

    this.pollStriking(prev, curr);
    this.pollAlarm(prev, curr);
  }

  /**
   * 미닛 리피터 트리거. panel의 버튼에서 호출한다.
   * 실제로 울렸는지를 돌려준다 — 기구(랙·개더링 팔레트) 애니메이션을 같은 조건에서만 돌리기 위해서다.
   */
  triggerRepeater(): boolean {
    // 랙이 떨어지는 깊이는 세 스네일이 정하므로 소리도 기구가 읽은 값을 그대로 친다.
    const { hour, quarter, minute } = this.kinematics.repeaterReading;
    const events = this.app.striking.repeater(hour, quarter * 15 + minute);
    if (events.length === 0) return false;
    if (this.app.engine.strikingReserve <= 0) return false;

    if (this.isHighSpeed()) {
      this.kinematics.strikeHammer(events[0].gong);
      console.log('[repeater] 고배속 — 오디오 생략, 해머만 재생');
    } else {
      this.chime.playSequence(events, { onStrike: (gong) => this.kinematics.strikeHammer(gong) });
    }
    this.app.engine.consumeStriking(events.length);
    return true;
  }

  private isHighSpeed(): boolean {
    return this.app.engine.speed > HIGH_SPEED_THRESHOLD;
  }

  private pollStriking(prev: Date, curr: Date): void {
    const sequences = this.app.striking.update(prev, curr, this.app.ownerCity.timeZone);
    if (sequences.length === 0) return;
    if (this.app.engine.strikingReserve <= 0) return;

    // 같은 시퀀스로 핀 드럼·거버너·리프팅 레버·시 랙 기구도 함께 돌린다.
    this.kinematics.triggerSonnerie(sequences);

    const highSpeed = this.isHighSpeed();
    let totalStrikes = 0;
    for (const seq of sequences) {
      totalStrikes += seq.events.length;
      if (seq.events.length === 0) continue;
      if (highSpeed) {
        this.kinematics.strikeHammer(seq.events[0].gong);
        console.log(`[striking] 배속 ${this.app.engine.speed}x — 오디오 생략, ${seq.kind} 해머만 재생`);
      } else {
        this.chime.playSequence(seq.events, { onStrike: (gong) => this.kinematics.strikeHammer(gong) });
      }
    }
    this.app.engine.consumeStriking(totalStrikes);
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
