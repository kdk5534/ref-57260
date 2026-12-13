// 배치 지도 추출기 검증 — 고잉 트레인 축이 Q8b에서 정한 자리에 있고 물린 축 사이가 모듈 × 잇수 합 ÷ 2인지 보고, LAYOUT_DUMP=<파일>이면 지도를 TSV로 쓴다
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { TOURBILLON_APERTURE } from '../src/dials/dialLayout';
import { extractLayout, formatLayout, type AxisRow } from './interference/layoutMap';

// 지도 뽑기(PowerShell): $env:LAYOUT_DUMP='layout.tsv'; npx vitest run tests/layoutMap.test.ts
const dumpPath = import.meta.env.LAYOUT_DUMP as string | undefined;

describe('배치 지도', () => {
  const movement = createMovement(createMaterials());
  const map = extractLayout(movement);
  /** 그 부품이 실린 축. */
  const axisOf = (id: string): AxisRow => {
    const row = map.axes.find((a) => a.riders.some((r) => r.id === id));
    if (!row) throw new Error(`축을 찾지 못했다: ${id}`);
    return row;
  };

  it('고잉 트레인 축이 Q8b에서 정한 자리에 있고, 투르비용 축은 뒤 다이얼 개구부 중심과 같다', () => {
    // Q8b에서 옮긴 자리(context-notes.md Q8b 2부의 전후 좌표표). 센터 축은 옮기지 않았다.
    const planned: Array<[string, number, number]> = [
      ['centerWheel', 0, 0], ['thirdWheel', 9.361, -3.223], ['fourthWheel', 10.88, -11.84], ['tourbillonPinion', 0, -20],
      ['barrelWheelA', -14.28, 10.958], ['barrelWheelB', 14.28, 10.958],
    ];
    for (const [id, x, y] of planned) {
      const row = axisOf(id);
      expect(Math.hypot(row.x - x, row.y - y), id).toBeLessThan(1e-6);
    }
    const tourbillon = axisOf('tourbillonPinion');
    expect([tourbillon.x, tourbillon.y]).toEqual([TOURBILLON_APERTURE.x, TOURBILLON_APERTURE.y]);
    // 같은 축에 실린 짝은 같은 줄에 모인다.
    expect(axisOf('centerPinion')).toBe(axisOf('centerWheel'));
    expect(axisOf('thirdPinion')).toBe(axisOf('thirdWheel'));
    expect(axisOf('fourthPinion')).toBe(axisOf('fourthWheel'));
  });

  it('고잉 트레인의 물린 축 사이는 모듈 × 잇수 합 ÷ 2다', () => {
    // [구동, 종동, 모듈]. 잇수는 movement.train에서 읽고, 모듈은 Q8b에서 정한 값(assembly.ts의 TRAIN_MODULE)이다.
    const meshes: Array<[string, string, number]> = [
      ['barrelWheelA', 'centerPinion', 1.0], ['barrelWheelB', 'centerPinion', 1.0],
      ['centerWheel', 'thirdPinion', 0.55], ['thirdWheel', 'fourthPinion', 0.5], ['fourthWheel', 'tourbillonPinion', 0.85],
    ];
    const teeth = new Map(movement.train.map((g) => [g.id, g.teeth]));
    for (const [a, b, module] of meshes) {
      const [pa, pb] = [axisOf(a), axisOf(b)];
      // 좌표를 0.001mm로 끊어 적어서 0.005 안에서 본다.
      expect(Math.hypot(pa.x - pb.x, pa.y - pb.y), `${a} ↔ ${b}`).toBeCloseTo((module * (teeth.get(a)! + teeth.get(b)!)) / 2, 2);
    }
  });

  it.runIf(Boolean(dumpPath))('LAYOUT_DUMP 경로에 지도를 TSV로 쓴다', async () => {
    // @types/node 없이 쓰려고 지정자를 문자열 변수로 넘긴다(Vitest는 Node에서 돈다).
    const fsModule = 'node:fs';
    const fs = await import(/* @vite-ignore */ fsModule);
    fs.writeFileSync(dumpPath!, formatLayout(map));
  });
});
