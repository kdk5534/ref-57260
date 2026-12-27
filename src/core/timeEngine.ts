// 시뮬레이션 시각과 3개 배럴(무브먼트·타격·알람) 파워리저브를 관리하는 코어 엔진

export type CrownPosition = 'winding' | 'setting';

/** 무브먼트 배럴 만충 시 지속 시간(시간). 칼리버 3750 실사양. */
export const MOVEMENT_MAX_HOURS = 60;
/** 타격 트레인 배럴 만충 표시 시간(시간). */
export const STRIKING_MAX_HOURS = 30;
/** 알람 배럴 만충 표시 시간(시간). */
export const ALARM_MAX_HOURS = 24;
/** 그랑 소네리 1시간 분량에 해당하는 타격 수(쿼터 40타 + 시각 약 26타). */
export const STRIKING_STRIKES_PER_HOUR = 66;
/** 알람 1시간 분량에 해당하는 타격 수. */
export const ALARM_STRIKES_PER_HOUR = 40;
/** 크라운 1턴이 채우는 파워리저브(시간). 세 배럴 모두 동일하게 취급한다. */
export const HOURS_PER_TURN = 1;

/** 직렬화 가능한 엔진 내부 상태. */
export interface TimeEngineState {
  /** 탈진기가 놓아준 만큼 트레인이 돈 시간(밀리초). 태엽이 있을 때만, 앞으로만 흐른다. */
  trainMs: number;
  /** 시각을 맞추느라 센터 아버를 트레인에서 미끄러뜨린 시간(밀리초). 시뮬레이션 시각 = trainMs + setMs. */
  setMs: number;
  speed: number;
  /** 남은 무브먼트 파워리저브(시간). */
  movementHours: number;
  /** 남은 타격 파워리저브(시간). */
  strikingHours: number;
  /** 남은 알람 파워리저브(시간). */
  alarmHours: number;
  crownPosition: CrownPosition;
  alarmHatchOpen: boolean;
}

const MINUTE_MS = 60000;
const HOUR_MS = 3600000;

/** 음수에도 0 이상을 돌려주는 나머지. */
function mod(value: number, m: number): number {
  return ((value % m) + m) % m;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * 시뮬레이션 시계.
 * crownPosition과 alarmHatchOpen은 표시·인터랙션용 상태이며 시각 조작 자체를 막지는 않는다.
 * 배속(speed)은 음수를 허용하지 않고 0으로 클램프한다.
 */
export class TimeEngine {
  private readonly state: TimeEngineState;

  constructor(initial?: Date) {
    const startMs = (initial ?? new Date()).getTime();
    // 초침은 케이지에 물려 있으므로 트레인 시간의 초가 시각의 초와 같은 자리에서 시작한다.
    const trainMs = mod(startMs, MINUTE_MS);
    this.state = {
      trainMs,
      setMs: startMs - trainMs,
      speed: 1,
      movementHours: MOVEMENT_MAX_HOURS,
      strikingHours: STRIKING_MAX_HOURS,
      alarmHours: ALARM_MAX_HOURS,
      crownPosition: 'winding',
      alarmHatchOpen: false,
    };
  }

  get now(): Date {
    return new Date(this.state.trainMs + this.state.setMs);
  }

  get trainMs(): number {
    return this.state.trainMs;
  }

  get setMs(): number {
    return this.state.setMs;
  }

  get speed(): number {
    return this.state.speed;
  }

  set speed(value: number) {
    this.state.speed = Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  get isRunning(): boolean {
    return this.state.movementHours > 0;
  }

  get movementReserve(): number {
    return this.state.movementHours / MOVEMENT_MAX_HOURS;
  }

  get strikingReserve(): number {
    return this.state.strikingHours / STRIKING_MAX_HOURS;
  }

  get alarmReserve(): number {
    return this.state.alarmHours / ALARM_MAX_HOURS;
  }

  get crownPosition(): CrownPosition {
    return this.state.crownPosition;
  }

  set crownPosition(value: CrownPosition) {
    this.state.crownPosition = value;
  }

  get alarmHatchOpen(): boolean {
    return this.state.alarmHatchOpen;
  }

  set alarmHatchOpen(value: boolean) {
    this.state.alarmHatchOpen = value;
  }

  /**
   * 렌더 루프에서 실제 경과 시간을 넣어 호출한다.
   * 시뮬레이션 시간과 무브먼트 파워리저브는 1:1로 소모되므로 배속을 올리면 그만큼 빨리 멈춘다.
   */
  tick(realDtSeconds: number): void {
    if (!Number.isFinite(realDtSeconds) || realDtSeconds <= 0) return;
    if (!this.isRunning) return;
    const requestedSeconds = realDtSeconds * this.state.speed;
    if (requestedSeconds <= 0) return;
    this.runTrain(requestedSeconds * 1000);
  }

  /** 태엽이 남은 만큼만 트레인을 돌리고, 실제로 돈 시간(밀리초)을 돌려준다. */
  private runTrain(ms: number): number {
    const used = Math.min(ms, this.state.movementHours * HOUR_MS);
    this.state.trainMs += used;
    this.state.movementHours = Math.max(0, this.state.movementHours - used / HOUR_MS);
    return used;
  }

  /** 크라운을 감아 무브먼트 배럴을 채운다. 1턴당 1시간. */
  windMovement(turns: number): void {
    if (!Number.isFinite(turns) || turns <= 0) return;
    this.state.movementHours = clamp(
      this.state.movementHours + turns * HOURS_PER_TURN,
      0,
      MOVEMENT_MAX_HOURS,
    );
  }

  windStriking(turns: number): void {
    if (!Number.isFinite(turns) || turns <= 0) return;
    this.state.strikingHours = clamp(
      this.state.strikingHours + turns * HOURS_PER_TURN,
      0,
      STRIKING_MAX_HOURS,
    );
  }

  windAlarm(turns: number): void {
    if (!Number.isFinite(turns) || turns <= 0) return;
    this.state.alarmHours = clamp(
      this.state.alarmHours + turns * HOURS_PER_TURN,
      0,
      ALARM_MAX_HOURS,
    );
  }

  /** 타격 횟수만큼 타격 배럴을 소모한다. 잔량이 0이면 외부에서 타격 불가로 판단한다. */
  consumeStriking(strikeCount: number): void {
    if (!Number.isFinite(strikeCount) || strikeCount <= 0) return;
    this.state.strikingHours = Math.max(
      0,
      this.state.strikingHours - strikeCount / STRIKING_STRIKES_PER_HOUR,
    );
  }

  consumeAlarm(strikeCount: number): void {
    if (!Number.isFinite(strikeCount) || strikeCount <= 0) return;
    this.state.alarmHours = Math.max(
      0,
      this.state.alarmHours - strikeCount / ALARM_STRIKES_PER_HOUR,
    );
  }

  /**
   * 크라운 세팅. 과거·미래 양방향 모두 허용한다.
   * 크라운은 센터 아버를 분 단위로만 미끄러뜨린다. 초침은 케이지에 물려 있어 트레인이 돌아야 움직이므로, 맞는 초가 올
   * 때까지 트레인을 최대 1분 더 돌린다(기다리는 시간은 건너뛰지만 태엽은 그만큼 풀린다). 태엽이 모자라면 초침이 선
   * 자리의 초에 맞춰진다.
   */
  setTime(target: Date): void {
    const targetMs = target.getTime();
    const wait = mod(targetMs - this.state.setMs - this.state.trainMs, MINUTE_MS);
    const missing = wait - this.runTrain(wait);
    this.state.setMs = Math.round(targetMs - missing - this.state.trainMs);
  }

  adjustMinutes(deltaMinutes: number): void {
    if (!Number.isFinite(deltaMinutes)) return;
    this.state.setMs += deltaMinutes * MINUTE_MS;
  }

  syncToRealTime(): void {
    this.setTime(new Date());
  }
}
