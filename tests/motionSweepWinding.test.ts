// 타격 태엽을 가득 감아 감기 열이 떨어지고, 크라운이 헛돌고, 울린 뒤 다시 물리는 내내 부딪히는 부품이 없는지 확인하는 작동 간섭 테스트
import { describe, it, expect } from 'vitest';
import { Sweep } from './interference/sweep';
import { BASE } from './interference/poses';
import { STRIKING_BARREL_TURNS } from '../src/core/timeEngine';
import { ROCKER_SWING_SECONDS } from '../src/movement/modules/keyless';
import { CARRIER_SPAN } from '../src/movement/modules/powerReserve';

describe('타격 배럴이 가득 감기는 내내 부딪히는 부품이 없다', () => {
  it('마지막 0.22바퀴를 감고, 크라운을 헛돌리고, 울린 뒤 다시 감는다', () => {
    const s = new Sweep(['I']);
    const { keyless } = s.rig.kinematics['movement'];
    let wound = 0;
    let level = 1 - 0.22 / STRIKING_BARREL_TURNS;
    const pose = (label: string, dt = 0): void => {
      s.rig.settle({ ...BASE, strikingWind: level, wound: { ...BASE.wound, striking: wound } }, 1, dt);
      s.look(label, true);
    };
    const wind = (turns: number): void => { wound += turns; level = Math.min(1, level + turns / STRIKING_BARREL_TURNS); };
    pose('준비');
    wind(1e-6);
    pose('전환', ROCKER_SWING_SECONDS);
    for (let i = 1; i <= 22; i += 1) wind(0.01), pose(`감기 ${i}/22`);
    expect(keyless.strikingReleased).toBe(true);
    for (let i = 1; i <= 6; i += 1) keyless.spinFree(0.027), pose(`헛돌기 ${i}/6`);
    for (let i = 1; i <= 12; i += 1) level -= 0.0022, pose(`울림 ${i}/12`);
    expect(keyless.strikingReleased).toBe(false);
    for (let i = 1; i <= 8; i += 1) wind(1e-6), pose(`다시 물림 ${i}/8`, ROCKER_SWING_SECONDS / 6);
    expect(s.collisions()).toEqual([]);
  }, 300_000);

  it('스타를 넘긴 핑거가 차동 둘레를 한 바퀴 도는 동안', () => {
    const s = new Sweep(['I']);
    const from = 0.97;
    const turn = (2 * Math.PI) / CARRIER_SPAN.striking;
    for (let i = 0; i <= 40; i += 1) {
      s.rig.settle({ ...BASE, strikingWind: from - (turn * i) / 40 }, 1, 0);
      s.look(`풀림 ${i}/40`, true);
    }
    expect(s.collisions()).toEqual([]);
  }, 300_000);
});
