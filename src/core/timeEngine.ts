// 시뮬레이션 시각과 3개 배럴(무브먼트·타격·알람) 파워리저브를 관리하는 코어 엔진

/** 크라운의 자리: 감기(R), 제2시간대와 도시(C), 시각(M). */
export type CrownPosition = 'winding' | 'zone' | 'setting';
/** 크라운을 한 번씩 당길 때의 다음 자리. 끝까지 당긴 다음에는 밀어 넣는다. */
export const NEXT_CROWN_POSITION: Readonly<Record<CrownPosition, CrownPosition>> = { winding: 'zone', zone: 'setting', setting: 'winding' };

/** 무브먼트 배럴 만충 시 지속 시간(시간). 칼리버 3750 실사양. */
export const MOVEMENT_MAX_HOURS = 60;
/** 타격 트레인 배럴 만충 표시 시간(시간). */
export const STRIKING_MAX_HOURS = 30;
/** 알람 배럴 만충 표시 시간(시간). */
export const ALARM_MAX_HOURS = 24;
/** 크라운 1턴이 채우는 파워리저브(시간). 세 배럴 모두 감기 잇수비와 아래 배럴 바퀴 수에서 같은 값이 나온다. */
export const HOURS_PER_TURN = 1;
/**
 * 만충에서 소진까지 배럴이 도는 바퀴 수. 무브먼트 배럴은 대기어 26날이 센터 피니언 10날을 물어 2.6시간에 한 바퀴 돈다.
 * 타격·알람 배럴은 크라운 한 바퀴(감기 비 10 : 32, 10 : 22 × 13 : 16)가 한 시간치가 되는 값이다.
 */
export const MOVEMENT_BARREL_TURNS = MOVEMENT_MAX_HOURS * (10 / 26);
export const STRIKING_BARREL_TURNS = STRIKING_MAX_HOURS * (10 / 32);
export const ALARM_BARREL_TURNS = ALARM_MAX_HOURS * (10 / 22) * (13 / 16);
/**
 * 가득 감긴 타격 배럴이 타격 트레인을 돌리는 시간(초). 배럴 한 바퀴에 트레인이 216초 돈다(잇수는 strikePlan.ts). 그랑 소네리 한
 * 시간분(멜로디 열 벌 36초 + 시각 타종 평균 26타 31.2초)으로 나누면 30시간이다.
 */
export const STRIKING_RUN_SECONDS = STRIKING_BARREL_TURNS * 216;
/** 가득 감긴 알람 배럴이 알람 드럼을 돌리는 시간(초). 배럴 한 바퀴에 14초짜리 드럼이 10/7바퀴 돈다(잇수는 alarmPlan.ts). */
export const ALARM_RUN_SECONDS = ALARM_BARREL_TURNS * 20;
/** 배럴 래칫의 톱니 수. 감기를 멈추면 클릭이 걸리는 톱니까지 되돌아온다. */
export const RATCHET_TEETH = 24;

/** 배럴 셋이 시작부터 감긴 바퀴 수. */
export interface BarrelTurns {
  movement: number;
  striking: number;
  alarm: number;
}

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
  /** 시작부터 감긴 배럴 바퀴 수. 래칫이 이만큼 돌아 있다. */
  wound: BarrelTurns;
  crownPosition: CrownPosition;
  alarmHatchOpen: boolean;
}

const MINUTE_MS = 60000;
const HOUR_MS = 3600000;

/** 음수에도 0 이상을 돌려주는 나머지. */
function mod(value: number, m: number): number {
  return ((value % m) + m) % m;
}

/** 크라운을 turns바퀴 감을 때 실제로 채워지는 시간. 다 감기면 크라운이 더 돌지 않는다. */
function windable(turns: number, hours: number, max: number): number {
  if (!Number.isFinite(turns) || turns <= 0) return 0;
  return Math.min(turns * HOURS_PER_TURN, max - hours);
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
      wound: { movement: 0, striking: 0, alarm: 0 },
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

  get wound(): Readonly<BarrelTurns> {
    return this.state.wound;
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
    const hours = windable(turns, this.state.movementHours, MOVEMENT_MAX_HOURS);
    this.state.movementHours += hours;
    this.state.wound.movement += hours * (MOVEMENT_BARREL_TURNS / MOVEMENT_MAX_HOURS);
  }

  /** 크라운을 거꾸로 돌려 타격 배럴을 채운다. */
  windStriking(turns: number): void {
    const hours = windable(turns, this.state.strikingHours, STRIKING_MAX_HOURS);
    this.state.strikingHours += hours;
    this.state.wound.striking += hours * (STRIKING_BARREL_TURNS / STRIKING_MAX_HOURS);
  }

  /** 알람 크라운을 감는다. */
  windAlarm(turns: number): void {
    const hours = windable(turns, this.state.alarmHours, ALARM_MAX_HOURS);
    this.state.alarmHours += hours;
    this.state.wound.alarm += hours * (ALARM_BARREL_TURNS / ALARM_MAX_HOURS);
  }

  /** 감던 손을 놓는다. 래칫이 클릭에 걸린 톱니까지 되돌아오므로 마지막 톱니에 못 미친 만큼은 풀린다. */
  releaseCrown(): void {
    const { state } = this;
    const recoil = (key: keyof BarrelTurns, hoursPerTurn: number): number => {
      const teeth = state.wound[key] * RATCHET_TEETH;
      const seated = Math.floor(teeth + 1e-6);
      state.wound[key] = seated / RATCHET_TEETH;
      return (Math.max(0, teeth - seated) / RATCHET_TEETH) * hoursPerTurn;
    };
    state.movementHours = Math.max(0, state.movementHours - recoil('movement', MOVEMENT_MAX_HOURS / MOVEMENT_BARREL_TURNS));
    state.strikingHours = Math.max(0, state.strikingHours - recoil('striking', STRIKING_MAX_HOURS / STRIKING_BARREL_TURNS));
    state.alarmHours = Math.max(0, state.alarmHours - recoil('alarm', ALARM_MAX_HOURS / ALARM_BARREL_TURNS));
    // 바늘을 나눠 돌리는 동안 쌓인 소수점 오차를 턴다.
    state.setMs = Math.round(state.setMs);
  }

  /** 타격 트레인이 seconds초 도는 만큼 타격 배럴을 푼다. 태엽이 모자라면 남은 만큼만 돈다. 실제로 돈 시간(초)을 돌려준다. */
  runStriking(seconds: number): number {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    const perSecond = STRIKING_MAX_HOURS / STRIKING_RUN_SECONDS;
    const run = Math.min(seconds, this.state.strikingHours / perSecond);
    this.state.strikingHours = run < seconds ? 0 : this.state.strikingHours - run * perSecond;
    return run;
  }

  /** 알람 드럼이 seconds초 도는 만큼 알람 배럴을 푼다. 태엽이 모자라면 남은 만큼만 돈다. 실제로 돈 시간(초)을 돌려준다. */
  runAlarm(seconds: number): number {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    const perSecond = ALARM_MAX_HOURS / ALARM_RUN_SECONDS;
    const run = Math.min(seconds, this.state.alarmHours / perSecond);
    this.state.alarmHours = run < seconds ? 0 : this.state.alarmHours - run * perSecond;
    return run;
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
