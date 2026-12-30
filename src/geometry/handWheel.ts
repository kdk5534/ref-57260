// 핸드 웍스와 파워리저브 차동이 함께 쓰는 얇은 기어의 규격(모듈·두께·층)과 휠·슬리브 생성 함수
import type * as THREE from 'three';
import { createGearGeometry, internalToothOutline, toothOutline } from './involuteGear';
import { SolidBuilder, pushRevolved, ringSteps } from './flatPart';
import { ARBOR_BODY_RATIO } from './hardware';

/** 얇은 기어의 모듈과 두께(mm). 층 하나(0.2) 안에 휠 한 장이 들어간다. */
export const HAND_MODULE = 0.16;
export const HAND_WHEEL_THICKNESS = 0.14;

/** 고정 스터드에서 도는 휠의 보어와 슬리브 바깥 반지름(mm). */
export const STUD_BORE = ARBOR_BODY_RATIO + 0.03;
export const SLEEVE_RADIUS = 0.6;

/** 층의 아래 z → 휠 두께 가운데 z. 매달린 축에서는 와셔가 들어갈 만큼 층 위쪽에 놓는다. */
export const midZ = (z: number, dir: 1 | -1): number => z + (dir > 0 ? 0 : 0.03) + HAND_WHEEL_THICKNESS / 2;

/** 얇은 휠(두께 가운데가 z 0). 큰 휠은 살을 낸다. */
export function handWheelGeometry(teeth: number, bore: number): THREE.BufferGeometry {
  return createGearGeometry({
    module: HAND_MODULE, teeth, thickness: HAND_WHEEL_THICKNESS, boreRadius: bore,
    spokes: teeth >= 60 ? 5 : teeth >= 36 ? 4 : 0, flankSamples: 3, boss: false,
  });
}

/** 안팎 반지름이 inner·outer이고 z0에서 z1까지 뻗는 관. */
export function tube(inner: number, outer: number, z0: number, z1: number): THREE.BufferGeometry {
  const b = new SolidBuilder();
  const [lo, hi] = [Math.min(z0, z1), Math.max(z0, z1)];
  pushRevolved(b, [[inner, lo], [outer, lo], [outer, hi], [inner, hi], [inner, lo]], ringSteps(outer));
  return b.build();
}

/** 링 안쪽에 낸 이의 이끝 높이(모듈 배수)와 여유(mm). */
export const INNER_TOOTH = { addendum: 0.8, play: 0.02 } as const;
/** 안쪽에 teeth개의 이를 낸 링의 이 윤곽(가운데가 원점). k번째 이 골이 방위 k × 2π/teeth에 온다. */
export const innerToothOutline = (teeth: number): THREE.Vector2[] => internalToothOutline(HAND_MODULE, teeth, INNER_TOOTH.addendum, INNER_TOOTH.play);
/** 링의 한 구간에만 낸 안쪽 이(링의 가운데가 원점): 방위 azimuth의 이 골에서 양옆으로 half개까지, 바깥은 반지름 outer인 원호다. */
export function innerRackLoop(teeth: number, azimuth: number, half: number, outer: number): Array<[number, number]> {
  const pitch = (2 * Math.PI) / teeth;
  const k = Math.round(azimuth / pitch);
  const outline = innerToothOutline(teeth);
  const per = outline.length / teeth;
  const rim = Array.from({ length: (2 * half + 1) * per }, (_, i): [number, number] => {
    const p = outline[(((k - half) * per + i) % outline.length + outline.length) % outline.length];
    return [p.x, p.y];
  });
  const back = Array.from({ length: 2 * half + 2 }, (_, i): [number, number] => {
    const a = (k - half - 0.5 + i) * pitch;
    return [outer * Math.cos(a), outer * Math.sin(a)];
  });
  return [...back, ...rim.reverse()];
}

/** 부채꼴 이(피벗이 원점)의 둘레: 방위 k번째 이를 가운데 두고 양옆으로 half개씩 두른 이와, 이뿌리에서 눈으로 모이는 두 옆변. */
export function sectorLoop(teeth: number, k: number, half: number): Array<[number, number]> {
  const outline = toothOutline({ module: HAND_MODULE, teeth, thickness: 1, flankSamples: 3 });
  const per = outline.length / teeth;
  const gap = (i: number): [number, number] => {
    const a = ((k + i) * 2 * Math.PI) / teeth;
    return [outline[0].length() * Math.cos(a), outline[0].length() * Math.sin(a)];
  };
  const rim = Array.from({ length: (2 * half + 1) * per }, (_, i): [number, number] => {
    const p = outline[(((k - half) * per + i) % outline.length + outline.length) % outline.length];
    return [p.x, p.y];
  });
  return [[0, 0], gap(-half - 0.5), ...rim, gap(half + 0.5)];
}
