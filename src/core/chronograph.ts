// 더블 역행 라트라팡트 크로노그래프의 상태 머신 모듈

/** 크라운 푸셔를 한 번 누를 때 일어나는 일. 이 순서로만 돈다. */
const PRESS_CYCLE = ['start', 'stop', 'reset'] as const;
export type CrownPress = (typeof PRESS_CYCLE)[number];

/**
 * 크로노그래프.
 * 초침 2개(메인·스플릿)는 [0,60) 역행 스케일, 분·시 카운터는 별도 계수기다.
 * 조작은 실물처럼 푸셔 둘뿐이다. 크라운 푸셔는 누를 때마다 시작 → 정지 → 귀령으로만 돌고(정지한 뒤 이어서 재거나 작동 중에 귀령할 수
 * 없다), 라트라팡트 푸셔는 스플릿 바늘을 세웠다 놓았다 한다. 귀령해도 세워 둔 스플릿 바늘은 푸셔를 다시 누를 때까지 그 자리에 있다.
 */
export class Chronograph {
  private elapsed = 0;
  private splitElapsed = 0;
  private crownPresses = 0;
  private splitPresses = 0;

  get running(): boolean {
    return this.crownPresses % 3 === 1;
  }

  get splitLocked(): boolean {
    return this.splitPresses % 2 === 1;
  }

  /** 크라운 푸셔를 다음에 누르면 일어날 일. */
  get next(): CrownPress {
    return PRESS_CYCLE[this.crownPresses % 3];
  }

  /** 크라운 푸셔를 한 번 누른다. */
  press(): void {
    if (this.next === 'reset') {
      this.elapsed = 0;
      if (!this.splitLocked) this.splitElapsed = 0;
    }
    this.crownPresses += 1;
  }

  /** 라트라팡트 푸셔를 한 번 누른다. 스플릿 바늘을 현재 값에서 세우거나, 이미 서 있으면 메인 바늘을 따라잡게 놓는다. */
  split(): void {
    this.splitPresses += 1;
    this.splitElapsed = this.elapsed;
  }

  tick(dtSeconds: number): void {
    if (!this.running) return;
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    this.elapsed += dtSeconds;
    if (!this.splitLocked) this.splitElapsed = this.elapsed;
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

  /** 두 푸셔를 지금까지 누른 횟수. 기구의 컬럼 휠이 이만큼 넘어간다. */
  get presses(): Readonly<Record<'crown' | 'split', number>> {
    return { crown: this.crownPresses, split: this.splitPresses };
  }
}
