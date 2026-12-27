// 소네리·미닛 리피터·알람 상태 머신 테스트

import { describe, it, expect } from 'vitest';
import {
  westminsterQuarter,
  hourStrikes,
  StrikingEngine,
  AlarmEngine,
} from '../src/core/striking';

/** 오너 도시의 시간대. 엔진은 바늘이 가리키는 이 시간대의 벽시계를 본다. */
const ZONE = 'Asia/Seoul';

/** 오너 도시 벽시계로 Date를 만든다(서울은 UTC보다 9시간 앞선다). */
function local(y: number, mo: number, d: number, h: number, mi: number, s = 0): Date {
  return new Date(Date.UTC(y, mo - 1, d, h - 9, mi, s, 0));
}

describe('westminsterQuarter', () => {
  it('쿼터별 음 개수는 4/8/12/16이다', () => {
    expect(westminsterQuarter(1)).toHaveLength(4);
    expect(westminsterQuarter(2)).toHaveLength(8);
    expect(westminsterQuarter(3)).toHaveLength(12);
    expect(westminsterQuarter(4)).toHaveLength(16);
  });

  it('첫 쿼터는 표준 순열 G#-F#-E-B다', () => {
    expect(westminsterQuarter(1).map((e) => e.gong)).toEqual([1, 2, 3, 4]);
  });

  it('정각 16음은 2·3·4·5번 순열을 이어붙인 것이다', () => {
    expect(westminsterQuarter(4).map((e) => e.gong)).toEqual([
      3, 1, 2, 4, 3, 2, 1, 3, 1, 3, 2, 4, 4, 2, 1, 3,
    ]);
  });

  it('멜로디에는 시각 타종용 0번 공이 쓰이지 않는다', () => {
    for (const q of [1, 2, 3, 4] as const) {
      expect(westminsterQuarter(q).every((e) => e.gong >= 1)).toBe(true);
    }
  });

  it('타격 시각은 단조 증가한다', () => {
    const events = westminsterQuarter(4);
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i].atMs).toBeGreaterThan(events[i - 1].atMs);
    }
  });
});

describe('hourStrikes', () => {
  it('시각 횟수만큼 0번 공을 친다', () => {
    expect(hourStrikes(3)).toHaveLength(3);
    expect(hourStrikes(12)).toHaveLength(12);
    expect(hourStrikes(3).every((e) => e.gong === 0)).toBe(true);
  });

  it('0시는 12타로 친다', () => {
    expect(hourStrikes(0)).toHaveLength(12);
  });
});

describe('StrikingEngine.update', () => {
  it('경계를 지나지 않으면 아무것도 울리지 않는다', () => {
    const engine = new StrikingEngine();
    expect(engine.update(local(2026, 1, 1, 10, 1), local(2026, 1, 1, 10, 2), ZONE)).toEqual([]);
  });

  it('그랑 소네리는 매 쿼터에 멜로디와 시각 타종을 함께 낸다', () => {
    const engine = new StrikingEngine();
    engine.config = { mode: 'grande', nightSilence: false };
    const out = engine.update(local(2026, 1, 1, 10, 14, 59), local(2026, 1, 1, 10, 15, 0), ZONE);
    expect(out).toHaveLength(2);
    expect(out[0].kind).toBe('grande');
    expect(out[0].events).toHaveLength(4);
    expect(out[1].kind).toBe('hour');
    expect(out[1].events).toHaveLength(10);
    // 시각 타종은 멜로디가 끝난 뒤에 시작한다.
    expect(out[1].events[0].atMs).toBeGreaterThan(out[0].events[3].atMs);
  });

  it('쁘띠 소네리는 쿼터에는 멜로디만 낸다', () => {
    const engine = new StrikingEngine();
    engine.config = { mode: 'petite', nightSilence: false };
    const out = engine.update(local(2026, 1, 1, 10, 14, 59), local(2026, 1, 1, 10, 15, 0), ZONE);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('petite');
    expect(out[0].events).toHaveLength(4);
  });

  it('쁘띠 소네리도 정각에는 16음 뒤에 시각을 친다', () => {
    const engine = new StrikingEngine();
    engine.config = { mode: 'petite', nightSilence: false };
    const out = engine.update(local(2026, 1, 1, 10, 59, 59), local(2026, 1, 1, 11, 0, 0), ZONE);
    expect(out).toHaveLength(2);
    expect(out[0].events).toHaveLength(16);
    expect(out[1].kind).toBe('hour');
    expect(out[1].events).toHaveLength(11);
  });

  it('silence 모드는 언제나 빈 배열이다', () => {
    const engine = new StrikingEngine();
    engine.config = { mode: 'silence', nightSilence: false };
    expect(engine.update(local(2026, 1, 1, 10, 59, 59), local(2026, 1, 1, 11, 0, 0), ZONE)).toEqual([]);
  });

  it('야간 무음이면 23시 정각에 울리지 않는다', () => {
    const engine = new StrikingEngine();
    engine.config = { mode: 'grande', nightSilence: true };
    expect(engine.update(local(2026, 1, 1, 22, 59, 59), local(2026, 1, 1, 23, 0, 0), ZONE)).toEqual([]);
    expect(engine.update(local(2026, 1, 1, 6, 59, 59), local(2026, 1, 1, 7, 0, 0), ZONE)).toEqual([]);
    // 08:00부터는 다시 울린다.
    expect(engine.update(local(2026, 1, 1, 7, 59, 59), local(2026, 1, 1, 8, 0, 0), ZONE).length).toBe(2);
  });

  it('배속으로 여러 쿼터를 건너뛰어도 마지막 하나만 처리한다', () => {
    const engine = new StrikingEngine();
    engine.config = { mode: 'grande', nightSilence: false };
    const out = engine.update(local(2026, 1, 1, 10, 0, 0), local(2026, 1, 1, 12, 0, 0), ZONE);
    expect(out).toHaveLength(2);
    expect(out[0].events).toHaveLength(16); // 12:00 정각
    expect(out[1].events).toHaveLength(12);
  });
});

describe('StrikingEngine.repeater', () => {
  it('3시 47분은 시 3타 + 쿼터 3회(6음) + 분 2타다', () => {
    const engine = new StrikingEngine();
    const events = engine.repeater(3, 47);
    expect(events).toHaveLength(11);
    expect(events.filter((e) => e.gong === 0)).toHaveLength(3);
    expect(events.filter((e) => e.gong === 3)).toHaveLength(3);
    expect(events.filter((e) => e.gong === 1)).toHaveLength(5);
    // 마지막 두 타격은 분 타격(고음)이다.
    expect(events.slice(-2).every((e) => e.gong === 1)).toBe(true);
  });

  it('정각에는 시각만 친다', () => {
    const engine = new StrikingEngine();
    const events = engine.repeater(5, 0);
    expect(events).toHaveLength(5);
    expect(events.every((e) => e.gong === 0)).toBe(true);
  });

  it('12시 59분은 12 + 3쿼터(6음) + 14분이다', () => {
    const engine = new StrikingEngine();
    const events = engine.repeater(12, 59);
    expect(events).toHaveLength(12 + 6 + 14);
  });

  it('야간 무음 설정과 무관하게 동작한다', () => {
    const engine = new StrikingEngine();
    engine.config = { mode: 'silence', nightSilence: true };
    expect(engine.repeater(23, 30).length).toBeGreaterThan(0);
  });
});

describe('AlarmEngine', () => {
  it('비활성 상태에서는 null이다', () => {
    const alarm = new AlarmEngine();
    alarm.hour = 7;
    alarm.minute = 0;
    expect(alarm.update(local(2026, 1, 1, 6, 59, 59), local(2026, 1, 1, 7, 0, 0), ZONE)).toBeNull();
  });

  it('설정 시각을 지나면 plain 시퀀스를 낸다', () => {
    const alarm = new AlarmEngine();
    alarm.enabled = true;
    alarm.hour = 7;
    alarm.minute = 0;
    const seq = alarm.update(local(2026, 1, 1, 6, 59, 59), local(2026, 1, 1, 7, 0, 0), ZONE);
    expect(seq).not.toBeNull();
    expect(seq!.every((e) => e.gong === 0)).toBe(true);
    expect(seq!.length).toBeGreaterThan(10);
    // 점진적으로 가속한다.
    const first = seq![1].atMs - seq![0].atMs;
    const last = seq![seq!.length - 1].atMs - seq![seq!.length - 2].atMs;
    expect(last).toBeLessThan(first);
  });

  it('carillon은 웨스트민스터 멜로디를 반복한다', () => {
    const alarm = new AlarmEngine();
    alarm.enabled = true;
    alarm.sound = 'carillon';
    alarm.hour = 7;
    alarm.minute = 30;
    const seq = alarm.update(local(2026, 1, 1, 7, 29, 59), local(2026, 1, 1, 7, 30, 0), ZONE);
    expect(seq).not.toBeNull();
    expect(seq!).toHaveLength(48);
    expect(seq!.every((e) => e.gong >= 1)).toBe(true);
  });

  it('설정 시각을 지나지 않으면 null이다', () => {
    const alarm = new AlarmEngine();
    alarm.enabled = true;
    alarm.hour = 7;
    alarm.minute = 0;
    expect(alarm.update(local(2026, 1, 1, 7, 0, 1), local(2026, 1, 1, 7, 5, 0), ZONE)).toBeNull();
  });
});
