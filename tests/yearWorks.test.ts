// 연도 이송(yearWorks) 검증 — 핑거가 12월에서 1월로 넘어갈 때만 스타를 한 칸 넘기는지, 창에 온 해가 스무 해 내내 맞는지
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { YEAR_IDS, YEAR_JUMPER, YEAR_SPIN, yearFingerAt, yearFingerClear, yearTable } from '../src/movement/modules/yearWorks';
import { YEAR_AXIS, YEAR_DISC_FIRST, YEAR_STAR } from '../src/movement/modules/yearLayout';
import { FLICK_MS } from '../src/movement/modules/midnightWorks';
import { convexGap } from '../src/movement/modules/planarContact';
import { starPitch, teethNear } from '../src/movement/modules/indexWorks';
import { DISPLAY_DISCS, markInWindow } from '../src/dials/displayDiscs';
import { PoseRig, BASE } from './interference/poses';

const pitch = starPitch(YEAR_STAR);
const seatAt = (count: number): number => YEAR_JUMPER.seat + YEAR_SPIN * count * pitch;

describe('핑거와 스타', () => {
  it('12월에서 1월로 넘어가는 동안 스타를 딱 한 칸 밀고, 되돌리지 않는다', () => {
    const table = yearTable();
    expect(table.at(-1)).toBe(1);
    table.slice(1).forEach((s, i) => expect(s).toBeGreaterThanOrEqual(table[i]));
  });

  it('나머지 열한 달에는 넘어가는 동안에도 이에 닿지 않는다', () => {
    const bad: string[] = [];
    for (let k = 0; k <= 11 * 40; k += 1) {
      const months = k / 40;
      if (!yearFingerClear(months, seatAt(0))) bad.push(months.toFixed(2));
    }
    expect(bad).toEqual([]);
    // 핑거가 가장 가까이 서는 1월과 12월에도 이에서 0.05mm 넘게 떨어져 있다.
    const teeth = teethNear(YEAR_STAR, YEAR_AXIS.star, seatAt(0), YEAR_JUMPER.azimuth + Math.PI, 9);
    for (const months of [0, 11]) expect(Math.min(...teeth.map((t) => convexGap(t, yearFingerAt(months))))).toBeGreaterThan(0.05);
  });
});

describe('연도 디스크', () => {
  const movement = createMovement(createMaterials());
  const rig = new PoseRig(movement);
  const disc = DISPLAY_DISCS.find((d) => d.key === 'year')!;
  const read = (now: Date): string[] => {
    rig.settle({ ...BASE, now }, 2);
    return disc.rings.map((ring) => {
      const { mark, off } = markInWindow(ring, movement.dials.back.discs.year.mesh.rotation.z);
      expect(off, `${now.toISOString()} ${ring.key}`).toBeLessThan(0.01);
      return mark.text as string;
    });
  };

  it('스무 해의 첫날과 마지막 날 모두 그해와 윤년 주기의 햇수가 창 가운데에 온다', () => {
    for (let y = YEAR_DISC_FIRST; y < YEAR_DISC_FIRST + YEAR_STAR.teeth; y += 1) {
      const shown = [`${y}`, `${y % 4 || 4}`];
      expect(read(new Date(Date.UTC(y, 0, 1, 3)))).toEqual(shown);
      expect(read(new Date(Date.UTC(y, 11, 31, 3)))).toEqual(shown);
    }
  });

  it('섣달그믐 자정에 튕기는 동안에만 넘어간다', () => {
    const midnight = Date.UTC(2027, 11, 31, 15);
    expect(read(new Date(midnight - FLICK_MS - 1))).toEqual(['2027', '3']);
    const id = YEAR_IDS.star;
    const angles = Array.from({ length: 31 }, (_, k) => {
      rig.settle({ ...BASE, now: new Date(midnight - FLICK_MS * (1 - k / 30)) }, 1);
      return movement.yearWorks.objects[id].rotation.z * YEAR_SPIN;
    });
    angles.slice(1).forEach((a, i) => expect(a).toBeGreaterThanOrEqual(angles[i] - 1e-9));
    expect((angles[30] - angles[0]) / pitch).toBeCloseTo(1, 6);
    expect(read(new Date(midnight + 1000))).toEqual(['2028', '4']);
  });
});
