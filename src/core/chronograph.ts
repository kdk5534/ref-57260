// 더블 역행 라트라팡트 크로노그래프의 상태 머신 모듈

/** 컬럼 휠 한 칸의 회전각(도). 6열 컬럼 휠 기준이라 한 걸음마다 기둥과 골이 번갈아 온다. */
const COLUMN_STEP_DEG = 30;
/** 귀령 컬럼 휠의 한 칸(도). 기둥에서 다음 기둥까지 가는 도중에 골을 지나며 해머를 한 번 떨어뜨린다. */
const RESET_STEP_DEG = 60;

/**
 * 크로노그래프.
 * 초침 2개(메인·스플릿)는 [0,60) 역행 스케일, 분·시 카운터는 별도 계수기다.
 * 컬럼 휠 3개는 각각 start/stop, split, reset(시간기록계) 조작에 반응해 한 칸씩 전진한다.
 * reset()은 작동 중에도 허용하며, 이때 정지와 스플릿 해제까지 함께 하므로 세 컬럼 휠이 모두 제 칸으로 간다.
 */
export class Chronograph {
  private elapsed = 0;
  private splitElapsed = 0;
  private locked = false;
  private active = false;
  private readonly columns: [number, number, number] = [0, 0, 0];

  get running(): boolean {
    return this.active;
  }

  get splitLocked(): boolean {
    return this.locked;
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.columns[0] += COLUMN_STEP_DEG;
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.columns[0] += COLUMN_STEP_DEG;
  }

  reset(): void {
    this.stop();
    if (this.locked) this.split();
    this.elapsed = 0;
    this.splitElapsed = 0;
    this.columns[2] += RESET_STEP_DEG;
  }

  /** 스플릿 바늘을 정지시키거나, 이미 정지 중이면 메인 바늘을 추격해 복귀시킨다. */
  split(): void {
    // 정지시킬 때는 현재 값에서 멈추고, 해제할 때는 메인 바늘 값으로 즉시 따라붙는다.
    this.locked = !this.locked;
    this.splitElapsed = this.elapsed;
    this.columns[1] += COLUMN_STEP_DEG;
  }

  tick(dtSeconds: number): void {
    if (!this.active) return;
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    this.elapsed += dtSeconds;
    if (!this.locked) this.splitElapsed = this.elapsed;
  }

  get elapsedSeconds(): number {
    return this.elapsed;
  }

  get chronoSecond(): number {
    return this.elapsed % 60;
  }

  get splitSecond(): number {
    return this.splitElapsed % 60;
  }

  get minuteCounter(): number {
    return Math.floor(this.elapsed / 60) % 60;
  }

  get hourCounter(): number {
    return Math.floor(this.elapsed / 3600) % 12;
  }

  /** [start/stop 휠, split 휠, 시간기록계 휠]의 누적 회전각(도). */
  get columnWheelAngles(): [number, number, number] {
    return [this.columns[0], this.columns[1], this.columns[2]];
  }
}
