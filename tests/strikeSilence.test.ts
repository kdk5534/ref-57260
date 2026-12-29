// 케이스 셀렉터에서 선택 링을 거쳐 드럼을 붙잡는 침묵 레버, 쁘띠 훅, 모드 바늘까지 이어지는 길을 검증하는 테스트
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import type { SonnerieMode } from '../src/core/striking';
import {
  clearsRing, detentAngle, holdsDrum, MODE_ANGLES, modeLeverAngle, NIGHT_TRAVEL, nightLeverAngle, RING, selectorAngles, SILENCE_TRAVEL,
  silenceLeverAngle, DISC_RADIUS, NOTCH, type SelectorRing,
} from '../src/movement/modules/selectorLayout';
import { anchorAngle, anchorCatches, LOCK_POST, palletLoop, stopPinOutline } from '../src/movement/modules/strikeLocks';
import { distance } from '../src/movement/modules/planarContact';
import { QUARTER_ARBOR_PHASE } from '../src/movement/modules/repeater';
import { NIGHT_FOLLOWER, nightCamProfile } from '../src/movement/modules/sonnerie';
import { HOOK_FREE, HOOK_IDS, heldLift } from '../src/movement/modules/strikeHooks';
import { DRUM_SECONDS, DRUM_WARNING, drumSecondsBefore, drumSecondsFor, QUARTERS } from '../src/movement/modules/strikePlan';
import { readDrumHeld, SILENCE_IDS } from '../src/movement/modules/strikeSilence';
import { repeaterKnobAngle, SLIDE_TRAVEL } from '../src/movement/modules/repeaterTrigger';
import { CASE_CONTROLS } from '../src/movement/modules/caseExterior';
import { StrikingEngine } from '../src/core/striking';
import { BASE, PoseRig } from './interference/poses';

const TWO_PI = Math.PI * 2;
const SETTINGS = {
  G: selectorAngles('grande', true), C: selectorAngles('grande', false), P: selectorAngles('petite', false), S: selectorAngles('silence', false),
} as const;
/** 드럼이 쿼터 q 앞의 정지 자리에서 seconds만큼 더 돈 각. */
const drumAt = (q: (typeof QUARTERS)[number], seconds: number): number => (-TWO_PI * (drumSecondsBefore(q) + seconds)) / DRUM_SECONDS;

describe('선택 링', () => {
  it('셀렉터는 자리마다 점퍼의 골에 앉고, 자리 사이에서는 점퍼를 밀어 올린다', () => {
    const seats: Record<SelectorRing, number[]> = {
      silence: [SETTINGS.S.silence, SETTINGS.G.silence, SETTINGS.C.silence], strike: [SETTINGS.P.strike, SETTINGS.G.strike],
    };
    for (const ring of ['silence', 'strike'] as const) {
      const seated = seats[ring].map((a) => detentAngle(ring, a));
      for (const a of seated) expect(a).toBeCloseTo(seated[0], 9);
      for (let i = 1; i < seats[ring].length; i += 1) {
        // 안쪽으로 밀릴수록 각이 작아진다.
        expect(detentAngle(ring, (seats[ring][i - 1] + seats[ring][i]) / 2)).toBeLessThan(seated[0] - 0.02);
      }
    }
  });

  it('모드 레버는 두 링의 단을 함께 읽어 그랑·쁘띠·침묵에 선다', () => {
    for (const mode of ['grande', 'petite', 'silence'] as const) for (const night of [true, false]) {
      expect(modeLeverAngle(selectorAngles(mode, night)), `${mode} ${night}`).toBeCloseTo(MODE_ANGLES[mode], 3);
    }
  });

  it('S의 단은 캠이 낮은 낮에도 야간 레버를 캠이 드는 만큼 민다', () => {
    const low = (): number => nightCamProfile(0) < nightCamProfile(Math.PI) ? 0 : Math.PI;
    expect(NIGHT_FOLLOWER.armLength).toBeGreaterThan(0);
    expect(nightLeverAngle(nightCamProfile, low(), SETTINGS.S.silence)).toBeCloseTo(NIGHT_TRAVEL, 3);
    expect(clearsRing('silence', SETTINGS.G.silence, [0, RING.inner - 0.5], 0.15)).toBe(true);
  });
});

describe('침묵 레버', () => {
  it('안쪽 턱에서 쿼터를 기다리는 자리에서만 홈에 끝까지 들어가고, 나머지 자리에서는 원판의 테를 탄다', () => {
    for (const q of QUARTERS) {
      expect(silenceLeverAngle(NIGHT_TRAVEL, SETTINGS.G.silence, drumAt(q, DRUM_WARNING)), `${q}쿼터`).toBeCloseTo(SILENCE_TRAVEL, 9);
      for (const t of [0, ...Array.from({ length: 400 }, (_, i) => DRUM_WARNING + 0.3 + i * 0.1).filter((s) => s < drumSecondsFor(q) - 0.3)]) {
        const riding = silenceLeverAngle(NIGHT_TRAVEL, SETTINGS.G.silence, drumAt(q, t));
        expect(holdsDrum(riding), `${q}쿼터 ${t.toFixed(1)}초`).toBe(false);
      }
    }
  });

  it('손가락에 기댄 드럼은 앵커가 들릴 때 안쪽 턱의 비탈에 되밀려 손가락에서 떨어진다', () => {
    // 손가락에 기대어 선 드럼의 핀은 턱의 면을 조금 지나 있지만, 비탈이 받아 낼 만큼만 지나 있다.
    const lean = (NOTCH.face / DISC_RADIUS / TWO_PI) * DRUM_SECONDS;
    const pin = Math.min(...stopPinOutline(2, drumAt(2, DRUM_WARNING + lean)).map((p) => distance(p, LOCK_POST)));
    const [tip, flat] = palletLoop('inner', 0).slice(2, 4).map((p) => distance(p, LOCK_POST));
    expect(pin).toBeLessThan(flat);
    expect(pin).toBeGreaterThan(tip);
    expect(anchorCatches(0)).toBe(false);
    // 쿼터가 지나고 6분이면 턱이 넘겨받고, 그대로 다음 쿼터까지 받치고 있다.
    const lever = (minute: number): number => anchorAngle(QUARTER_ARBOR_PHASE + (minute / 60) * TWO_PI);
    for (const q of [0, 15, 30, 45]) for (let m = 6; m < 14.9; m += 0.5) expect(anchorCatches(lever(q + m)), `${q + m}분`).toBe(true);
  });

  it('C의 단은 야간 레버가 넘어가 있어도 침묵 레버를 빼 둔다', () => {
    for (const q of QUARTERS) expect(silenceLeverAngle(NIGHT_TRAVEL, SETTINGS.C.silence, drumAt(q, 0))).toBeLessThan(SILENCE_TRAVEL * 0.02);
  });
});

describe('쁘띠 훅', () => {
  it('G에서는 링의 핀이 시 랙을 놓을 만큼 들어 두고, P에서는 닿지 않는다', () => {
    expect(heldLift(SETTINGS.G.strike)).toBeGreaterThan(HOOK_FREE.hour);
    expect(heldLift(SETTINGS.P.strike)).toBe(0);
  });
});

describe('리피터 손잡이', () => {
  it('손잡이는 밴드의 홈 안에서 슬라이드를 끝까지 민다', () => {
    const { rest, halfLength } = CASE_CONTROLS.repeater;
    const [from, to] = [repeaterKnobAngle(0), repeaterKnobAngle(SLIDE_TRAVEL)].map((a) => a * CASE_CONTROLS.knobRadius);
    expect(from).toBeCloseTo(rest, 1);
    expect(to - from).toBeGreaterThan(2);
    expect(Math.max(Math.abs(from), Math.abs(to)) + 1.3).toBeLessThan(halfLength);
  });
});

describe('무브먼트에 얹은 셀렉터', () => {
  const movement = createMovement(createMaterials());
  const engine = new StrikingEngine();
  const setting = (mode: SonnerieMode, nightSilence: boolean, now: string) => ({ ...BASE, sonnerieMode: mode, nightSilence, now: new Date(now) });
  // 드럼이 안쪽 턱에 나서 있는 쿼터 직전이다.
  const NOON = '2026-12-14T03:28:42Z';
  const NIGHT = '2026-12-14T14:28:42Z';

  it.each([
    ['낮 G·N', 'grande', true, NOON, false], ['밤 G·N', 'grande', true, NIGHT, true], ['밤 G·C', 'grande', false, NIGHT, false],
    ['낮 S', 'silence', true, NOON, true], ['밤 P·N', 'petite', true, NIGHT, true], ['낮 P·C', 'petite', false, NOON, false],
  ] as const)('%s에서 침묵 레버가 드럼을 %#', (label, mode, night, now, held) => {
    const rig = new PoseRig(movement);
    rig.settle(setting(mode, night, now), 20);
    expect(readDrumHeld(rig.kinematics.angles), label).toBe(held);
    expect(rig.kinematics.sonnerieModeLever).toBe(mode);
    expect(rig.kinematics.angles.get(HOOK_IDS.petite)! > HOOK_FREE.hour).toBe(mode !== 'petite');
  });

  it('셀렉터를 S로 옮기면 손가락은 치던 멜로디가 끝난 뒤에 드럼을 붙잡는다', () => {
    const rig = new PoseRig(movement);
    const now = new Date('2026-12-14T05:30:00Z');
    rig.kinematics.mountStrikingDrum(2);
    rig.settle(setting('grande', false, new Date(now.getTime() - 30_000).toISOString()), 20);
    const after = setting('grande', false, new Date(now.getTime() + 300).toISOString());
    rig.settle(after, 1);
    engine.config = { mode: 'grande', nightSilence: false };
    expect(rig.kinematics.triggerSonnerie(engine.update(new Date(now.getTime() - 1000), now, 'Asia/Seoul'))).toBe(true);
    rig.settle(after, 20);
    const silent = { ...after, sonnerieMode: 'silence' as const };
    for (let t = 1.05; t < drumSecondsFor(2) - 0.5; t += 0.05) {
      rig.settle(silent, 1);
      expect(readDrumHeld(rig.kinematics.angles), `${t.toFixed(2)}초`).toBe(false);
    }
    // 드럼이 다음 쿼터를 기다리는 자리에 나설 때까지는 테 위에서 기다린다.
    rig.settle(silent, 30);
    expect(readDrumHeld(rig.kinematics.angles)).toBe(false);
    rig.settle({ ...silent, now: new Date(now.getTime() + 11 * 60_000) }, 30);
    expect(rig.kinematics.angles.get(SILENCE_IDS.silence)).toBeCloseTo(SILENCE_TRAVEL, 6);
  });

  it('쿼터에 놓인 드럼이 기대고 있는 손가락은 N으로 옮겨도 앵커가 드럼을 넘겨받은 뒤에 빠지고, C의 단은 바로 밀어낸다', () => {
    const quarter = new Date('2026-12-14T05:45:00Z').getTime();
    const held = (selector: 'N' | 'C', minutes: readonly number[]): boolean[] => {
      const rig = new PoseRig(movement);
      const at = (mode: SonnerieMode, minute: number): void => (
        rig.settle(setting(mode, selector === 'N', new Date(quarter + minute * 60_000).toISOString()), 30));
      rig.kinematics.mountStrikingDrum(3);
      at('silence', -1);
      at('silence', 0.5);
      expect(readDrumHeld(rig.kinematics.angles)).toBe(true);
      return minutes.map((m) => {
        at('grande', m);
        return readDrumHeld(rig.kinematics.angles);
      });
    };
    expect(held('N', [0.6, 3, 6, 10])).toEqual([true, true, false, false]);
    expect(held('C', [0.6])).toEqual([false]);
  });

  it('아침 8시의 멜로디는 손가락이 먼저 빠져 제때 나온다', () => {
    const rig = new PoseRig(movement);
    const now = new Date('2026-12-14T23:00:00Z');
    rig.kinematics.mountStrikingDrum(4);
    rig.settle(setting('grande', true, new Date(now.getTime() - 30_000).toISOString()), 20);
    expect(readDrumHeld(rig.kinematics.angles)).toBe(true);
    for (let s = 6; s >= 0.5; s -= 0.5) rig.settle(setting('grande', true, new Date(now.getTime() - s * 1000).toISOString()), 10);
    expect(readDrumHeld(rig.kinematics.angles)).toBe(false);
    engine.config = { mode: 'grande', nightSilence: true };
    rig.settle(setting('grande', true, new Date(now.getTime() + 300).toISOString()), 1);
    expect(rig.kinematics.triggerSonnerie(engine.update(new Date(now.getTime() - 1000), now, 'Asia/Seoul'))).toBe(true);
  });
});
