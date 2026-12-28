// 크로노그래프를 시작·스플릿·정지·귀령하고 60초·60분을 넘기는 내내 부딪히는 부품이 없는지 확인하는 작동 간섭 테스트
import { describe, it, expect } from 'vitest';
import { Sweep } from './interference/sweep';
import { BASE, REFERENCE_TIME } from './interference/poses';

/** 트레인과 크로노를 같은 시간만큼 함께 흘리며 걸음마다 감사한다. */
class Bench {
  readonly sweep = new Sweep(['F']);
  readonly chrono = this.sweep.rig.app.chrono;
  private seconds = 0;
  private looks = 0;

  constructor() {
    this.run('준비', 2, 0.5);
  }

  run(label: string, steps: number, dt: number): void {
    for (let i = 0; i < steps; i += 1) {
      this.skip(dt);
      this.sweep.look(`${label} ${this.chrono.elapsedSeconds.toFixed(2)}초`, this.looks % 9 === 0);
      this.looks += 1;
    }
  }

  /** 감사하지 않고 시간만 흘린다. */
  skip(dt: number): void {
    this.seconds += dt;
    this.chrono.tick(dt);
    this.sweep.rig.settle({ ...BASE, now: new Date(REFERENCE_TIME.getTime() + this.seconds * 1000) }, 1, dt);
  }
}

describe('크로노그래프를 조작하는 내내 부딪히는 부품이 없다', () => {
  it('시작해서 60초를 넘기고 정지했다가 귀령한다', () => {
    const b = new Bench();
    b.chrono.start();
    b.run('시작', 8, 0.02);
    b.run('첫 바퀴', 20, 2.9);
    b.skip(59.4 - b.chrono.elapsedSeconds);
    b.run('60초', 24, 0.05);
    b.chrono.stop();
    b.run('정지', 8, 0.02);
    b.chrono.reset();
    b.run('귀령', 16, 0.02);
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);

  it('스플릿으로 세워 두었다가 풀어 따라잡고, 멈춘 채로 귀령한다', () => {
    const b = new Bench();
    b.chrono.start();
    b.skip(17.3);
    b.chrono.split();
    b.run('스플릿', 8, 0.02);
    b.run('스플릿 유지', 10, 4.7);
    b.chrono.split();
    b.run('따라잡기', 22, 0.02);
    b.chrono.split();
    b.skip(9);
    b.chrono.reset();
    b.run('스플릿 중 귀령', 24, 0.02);
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);

  it('60분을 넘기며 시 카운터를 한 칸 밀고, 도는 중에 귀령한다', () => {
    const b = new Bench();
    b.chrono.start();
    b.skip(58 * 60 + 40);
    b.run('59분으로', 8, 0.05);
    b.skip(3599.2 - b.chrono.elapsedSeconds);
    b.run('60분', 32, 0.05);
    b.run('60분 뒤', 12, 5.3);
    b.chrono.reset();
    b.run('작동 중 귀령', 20, 0.02);
    expect(b.sweep.collisions()).toEqual([]);
  }, 300_000);
});
