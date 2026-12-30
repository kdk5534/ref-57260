// 웨스트민스터 차임 5음 공(gong) 사운드 합성과 타격 시퀀스 스케줄러 (WebAudio)
import type { StrikeEvent, GongIndex } from '../core/striking';

/**
 * 공 6개의 기본 주파수 (Hz). E장조 웨스트민스터 차임과 알람 전용 공.
 * 0 = 최저음 (시각 타종, E3), 1~4 = 멜로디 4음 (B3, E4, F#4, G#4), 5 = 알람 (B4).
 */
const GONG_FREQUENCIES: Record<GongIndex, number> = {
  0: 164.81,
  1: 246.94,
  2: 329.63,
  3: 369.99,
  4: 415.3,
  5: 493.88,
};

/** 와이어 공 특유의 밝은 금속성 배음 구성 (배음비, 상대 세기, 감쇠 배율) */
const PARTIALS: Array<[number, number, number]> = [
  [1.0, 1.0, 1.0],
  [2.76, 0.45, 1.6],
  [5.4, 0.18, 2.4],
  [8.93, 0.08, 3.2],
];

export interface PlayingSequence {
  cancel(): void;
  readonly durationMs: number;
}

export interface PlayOptions {
  /** 각 타격 순간 호출 (해머 애니메이션 동기화용) */
  onStrike?: (gong: GongIndex, strength: number) => void;
  /** 재생 속도 배율 (기본 1) */
  rate?: number;
}

/**
 * 차임 플레이어. AudioContext는 첫 재생 시 생성한다 (브라우저 자동재생 정책 대응).
 * 배속 시뮬레이션과 무관하게 실제 시간으로 재생한다.
 */
export class ChimePlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private _volume = 0.6;
  muted = false;

  get volume(): number {
    return this._volume;
  }

  set volume(v: number) {
    this._volume = Math.min(Math.max(v, 0), 1);
    if (this.master && this.ctx) this.master.gain.setValueAtTime(this._volume, this.ctx.currentTime);
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this._volume;
      // 과도한 동시 타격에 대비한 소프트 리미터
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 6;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** 공 1회 타격 사운드를 when(초, AudioContext 시간)에 예약 */
  private scheduleGong(gong: GongIndex, when: number, strength: number): void {
    const ctx = this.ensureContext();
    const base = GONG_FREQUENCIES[gong];
    // 저음일수록 길게 울린다
    const baseDecay = gong === 0 ? 3.2 : 2.2 - (gong - 1) * 0.25;
    for (const [ratio, amp, decayMul] of PARTIALS) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = base * ratio;
      // 미세 디튠으로 금속 특유의 비팅(맥놀이) 연출
      osc.detune.value = (ratio - 1) * 3;
      const gain = ctx.createGain();
      const peak = 0.5 * amp * strength;
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(peak, when + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + baseDecay / decayMul);
      osc.connect(gain);
      gain.connect(this.master!);
      osc.start(when);
      osc.stop(when + baseDecay / decayMul + 0.1);
    }
  }

  /**
   * StrikeEvent 시퀀스를 재생한다. 반환 핸들로 취소 가능.
   * onStrike는 각 타격 시각에 실제 시간 기준으로 호출된다.
   */
  playSequence(events: StrikeEvent[], opts: PlayOptions = {}): PlayingSequence {
    if (this.muted || events.length === 0) {
      return { cancel() {}, durationMs: 0 };
    }
    const ctx = this.ensureContext();
    const rate = opts.rate ?? 1;
    const t0 = ctx.currentTime + 0.03;
    const timers: number[] = [];
    let maxMs = 0;
    for (const ev of events) {
      const atMs = ev.atMs / rate;
      maxMs = Math.max(maxMs, atMs);
      this.scheduleGong(ev.gong, t0 + atMs / 1000, ev.strength);
      if (opts.onStrike) {
        const timer = window.setTimeout(() => opts.onStrike!(ev.gong, ev.strength), atMs + 30);
        timers.push(timer);
      }
    }
    return {
      durationMs: maxMs,
      cancel() {
        for (const t of timers) window.clearTimeout(t);
      },
    };
  }
}
