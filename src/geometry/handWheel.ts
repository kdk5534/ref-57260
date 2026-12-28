// 핸드 웍스와 파워리저브 차동이 함께 쓰는 얇은 기어의 규격(모듈·두께·층)과 휠·슬리브 생성 함수
import type * as THREE from 'three';
import { createGearGeometry } from './involuteGear';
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
