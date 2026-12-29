// 레버를 옆에서 미는 판스프링의 자리와, 레버가 도는 동안 날이 휘는 각을 푸는 계산
import * as THREE from 'three';
import { bladeGeometry } from '../../geometry/flatPart';
import { direction, distance, polar, turn, type Pt } from './planarContact';

/** 레버를 옆에서 미는 판스프링: 고정단과 날의 방위·길이·폭. 날은 끝에서 레버의 변에 얹힌다. flip은 가운데가 레버에서 먼 쪽으로 휘게 날을 뒤집어 다는지다. */
export interface SideSpring { root: Pt; angle: number; length: number; width: number; gain: number; flip: boolean }
/**
 * from에서 azimuth로 뻗은 폭 arm인 팔의 along 자리를 옆 변(기본은 왼쪽)에서 미는 폭 width의 날을 푼다. gain은 레버가 post 둘레를 반시계로 1만큼
 * 돌 때 날이 도는 각이고, 레버가 가장 멀리 가는 lift에서 날 끝이 그 변에 꼭 얹히게 잡는다.
 */
export function sideSpring(
  from: Pt, azimuth: number, arm: number, along: number, root: Pt, width: number, lift: number, post = from, side: 1 | -1 = 1,
): SideSpring {
  const out = azimuth + (side * Math.PI) / 2;
  const tip = polar(arm / 2 + bladeOffset(width), out, polar(along, azimuth, from));
  const spring = { root, angle: direction(root, tip), length: distance(root, tip), width };
  return {
    ...spring, flip: Math.cos(spring.angle + Math.PI / 2 - out) > 0, gain: sideSpringSwing(spring, from, azimuth, arm, along, lift, post, side) / lift,
  };
}
/** 날의 가운데 선이 레버의 변에서 떨어진 거리(mm). */
const bladeOffset = (width: number): number => width * 0.3 + 0.005;
/** 레버가 lift만큼 돌 때 날 끝이 그 변에 얹힌 채 도는 각(rad). 나머지 인자는 sideSpring과 같다. */
export function sideSpringSwing(
  { root, angle, length, width }: Pick<SideSpring, 'root' | 'angle' | 'length' | 'width'>,
  from: Pt, azimuth: number, arm: number, along: number, lift: number, post = from, side: 1 | -1 = 1,
): number {
  // 들린 변의 법선 방향에서 날 끝까지의 높이가 쉬는 자세와 같아지는 각.
  const out = azimuth + (side * Math.PI) / 2;
  const normal = out + lift;
  const moved = turn(polar(arm / 2, out, polar(along, azimuth, from)), lift, post);
  const height = bladeOffset(width) + (moved[0] - root[0]) * Math.cos(normal) + (moved[1] - root[1]) * Math.sin(normal);
  const spread = Math.acos(height / length);
  const turned = [normal + spread, normal - spread].map((a) => Math.atan2(Math.sin(a - angle), Math.cos(a - angle)));
  return Math.abs(turned[0]) < Math.abs(turned[1]) ? turned[0] : turned[1];
}

/** 옆 스프링의 날. */
export function sideBlade({ length, width, angle, flip }: SideSpring, mat: THREE.Material, thickness: number): THREE.Mesh {
  const geometry = bladeGeometry(length, width, thickness);
  const blade = new THREE.Mesh(flip ? geometry.clone().rotateX(Math.PI) : geometry, mat);
  blade.rotation.z = angle;
  return blade;
}
