// 핀 드럼의 잠금 — 릴리즈 캠이 앵커를 들었다 놓는 때, 두 턱이 핀을 잡고 넘기는 순서, 드럼이 나서도 해머가 자유로운지 검증하는 테스트
import { describe, it, expect } from 'vitest';
import { convexGap } from '../src/movement/modules/planarContact';
import { QUARTER_ARBOR_PHASE } from '../src/movement/modules/repeater';
import { drumLift } from '../src/movement/modules/strikeContacts';
import {
  anchorAngle, anchorReleases, ANCHOR_TRAVEL, palletLoop, stopPinOutline,
} from '../src/movement/modules/strikeLocks';
import { DRUM_SECONDS, DRUM_WARNING, drumSecondsBefore, QUARTERS } from '../src/movement/modules/strikePlan';

const TWO_PI = Math.PI * 2;
/** 정시에서 minutes분 지난 때의 앵커 각. */
const anchorAt = (minutes: number): number => anchorAngle(QUARTER_ARBOR_PHASE + (TWO_PI * minutes) / 60);
const drumAngle = (seconds: number): number => (-TWO_PI * seconds) / DRUM_SECONDS;
/** 드럼이 seconds만큼 돈 자리에서 핀 넷이 턱과 남긴 틈. */
const clearance = (which: 'outer' | 'inner', lever: number, seconds: number): number => (
  Math.min(...QUARTERS.map((q) => convexGap(palletLoop(which, lever), stopPinOutline(q, drumAngle(seconds)))))
);
/** 쿼터 q를 앞두고 바깥 턱이 핀을 놓는 순간의 앵커 각. */
const releaseLever = (q: (typeof QUARTERS)[number]): number => {
  for (let m = 45; m < 60; m += 0.02) if (anchorReleases(anchorAt(m), q)) return anchorAt(m);
  throw new Error('앵커가 핀을 놓지 않는다');
};

describe('릴리즈 캠과 앵커', () => {
  it('쿼터마다 그 순간에 떨어진다', () => {
    for (const minutes of [15, 30, 45, 60]) {
      expect(anchorAt(minutes - 0.2 / 60), `${minutes}분 직전`).toBeLessThan(-0.05);
      expect(anchorAt(minutes + 0.02 / 60), `${minutes}분`).toBeGreaterThan(-1e-6);
    }
  });

  it('쿼터 사이에는 벼랑 없이 천천히 오른다', () => {
    let last = anchorAt(0.01);
    for (let m = 0.05; m < 60; m += 0.05) {
      const now = anchorAt(m);
      if (Math.abs(m % 15) > 0.04 && 15 - (m % 15) > 0.04) {
        expect(now, `${m.toFixed(2)}분`).toBeLessThan(last + 1e-3);
        expect(last - now, `${m.toFixed(2)}분`).toBeLessThan(2e-3);
      }
      last = now;
    }
    expect(anchorAt(59.9)).toBeCloseTo(ANCHOR_TRAVEL, 3);
  });

  it('1~3쿼터 앞의 핀은 어느 쿼터에나, 4쿼터 앞의 긴 핀은 정시에만 풀린다', () => {
    for (const q of [1, 2, 3] as const) for (const minutes of [14, 29, 44, 59]) expect(anchorReleases(anchorAt(minutes), q)).toBe(true);
    for (const minutes of [14.99, 29.99, 44.99]) expect(anchorReleases(anchorAt(minutes), 4)).toBe(false);
    expect(anchorReleases(anchorAt(59), 4)).toBe(true);
    for (const q of QUARTERS) expect(anchorReleases(0, q)).toBe(false);
  });
});

describe('두 턱과 핀', () => {
  it('멈춘 드럼은 바깥 턱에, 나선 드럼은 안쪽 턱에 닿아 선다', () => {
    for (const q of QUARTERS) {
      const stop = drumSecondsBefore(q);
      expect(clearance('outer', 0, stop)).toBeGreaterThan(0);
      expect(clearance('outer', 0, stop)).toBeLessThan(0.02);
      const top = q === 4 ? ANCHOR_TRAVEL : anchorAt(14.9);
      expect(clearance('inner', top, stop + DRUM_WARNING)).toBeGreaterThan(0);
      expect(clearance('inner', top, stop + DRUM_WARNING)).toBeLessThan(0.03);
    }
  });

  it('바깥 턱이 핀을 놓을 때 안쪽 턱은 이미 핀의 길을 0.1mm 넘게 막고 있다', () => {
    for (const q of QUARTERS) {
      const lever = releaseLever(q);
      const stop = drumSecondsBefore(q);
      expect(clearance('inner', lever, stop + DRUM_WARNING)).toBeGreaterThan(0);
      // 막는 턱이 없다고 치고 더 돌리면 0.1mm 넘게 겹친다.
      expect(clearance('inner', lever, stop + DRUM_WARNING + 0.3), `${q}쿼터`).toBeLessThan(-0.1);
    }
  });

  it('들리고 나서고 떨어지고 도는 동안 턱과 핀이 서로 파고들지 않는다', () => {
    for (const q of QUARTERS) {
      const stop = drumSecondsBefore(q);
      const release = releaseLever(q);
      for (let k = 0; k <= 40; k += 1) {
        const lever = (release * k) / 40;
        expect(clearance('outer', lever, stop), `${q} 들림`).toBeGreaterThan(-1e-3);
        expect(clearance('inner', lever, stop), `${q} 들림`).toBeGreaterThan(0.05);
      }
      for (let t = 0; t <= DRUM_WARNING; t += 0.01) for (const which of ['outer', 'inner'] as const) {
        expect(clearance(which, release, stop + t), `${q} 나섬`).toBeGreaterThan(-1e-3);
      }
      const top = q === 4 ? ANCHOR_TRAVEL : anchorAt(14.99);
      for (let k = 0; k <= 40; k += 1) for (const which of ['outer', 'inner'] as const) {
        expect(clearance(which, (top * k) / 40, stop + DRUM_WARNING), `${q} 떨어짐`).toBeGreaterThan(-1e-3);
      }
      const next = q === 4 ? DRUM_SECONDS : drumSecondsBefore((q + 1) as 2 | 3 | 4);
      for (let t = stop + DRUM_WARNING; t <= next; t += 0.02) for (const which of ['outer', 'inner'] as const) {
        expect(clearance(which, 0, t), `${q} 운행 ${t.toFixed(2)}`).toBeGreaterThan(0);
      }
    }
  });

  it('안쪽 턱에서 기다리는 드럼도 해머를 들고 있지 않아 리피터가 자유롭다', () => {
    for (const q of QUARTERS) for (const gong of [1, 2, 3, 4] as const) {
      for (const t of [0, DRUM_WARNING / 2, DRUM_WARNING]) expect(drumLift(gong, drumSecondsBefore(q) + t), `${q}쿼터 ${gong}번`).toBe(0);
    }
  });
});
