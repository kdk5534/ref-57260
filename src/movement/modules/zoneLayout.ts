// 크라운의 가운데 자리(C)에서 제2시간대 시침과 도시 디스크로 가는 열의 축 자리·잇수와, 기울어지는 요크가 두 피니언을 번갈아 물리는 계산(그룹 A)
import * as THREE from 'three';
import { strokeOutline } from '../../geometry/cageParts';
import { HAND_MODULE, SLEEVE_RADIUS } from '../../geometry/handWheel';
import { capsuleLoop, discLoop, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { meshedAngle } from '../graph';
import type { IndexStar } from './indexWorks';
import { circleMeet, direction, distance, polar, type Pt } from './planarContact';
import { SETTING_AXES } from './settingLayout';

const DEG = Math.PI / 180;
/** 물린 두 휠의 축간 거리(mm). */
const reach = (a: number, b: number): number => ((a + b) * HAND_MODULE) / 2;

/** 도시 하나가 한 칸인 스타. 관에 도시 디스크가 앉는다. */
export const CITY_STAR = { teeth: 24, tip: 3.2, root: 2.75 } as const satisfies IndexStar;

/**
 * 잇수: 관통축의 아래 휠(shaft), 이륜 둘, 구동 휠, 시침 쪽 피니언과 시침 관에 이미 있는 휠, 도시 쪽 피니언과 도시 휠. 크라운 한 바퀴에
 * 시침이 네 시간 남짓, 도시가 여섯 칸 가까이 간다.
 */
export const ZONE_TEETH = { shaft: 20, idler1: 78, idler2: 64, drive: 42, hourPinion: 16, hour: 48, cityPinion: 14, city: 68 } as const;
const T = ZONE_TEETH;

const SHAFT = SETTING_AXES.zoneWheel;
/** 요크가 끝에서 끝까지 기우는 동안 두 피니언이 일출 바늘로 가는 열의 휠과 축을 모두 비켜 가는 자리다. */
const DRIVE: Pt = [23.7, 13];
/** 제2시간대 두 바늘의 축과, 도시 디스크의 축. */
const HOUR: Pt = [24, 4];
const CITY: Pt = [16.5, 20.5];
const IDLER1 = polar(reach(T.shaft, T.idler1), -54 * DEG, SHAFT);
/** 축의 자리(mm, 앞에서 본 좌표). */
export const ZONE_AXES = {
  shaft: SHAFT, idler1: IDLER1, idler2: circleMeet(IDLER1, reach(T.idler1, T.idler2), DRIVE, reach(T.idler2, T.drive), 1), drive: DRIVE, hour: HOUR, city: CITY,
} as const satisfies Record<string, Pt>;

export type ZoneJob = 'hour' | 'city';
const PINIONS = {
  hour: { teeth: T.hourPinion, wheel: T.hour, axis: HOUR, side: -1 }, city: { teeth: T.cityPinion, wheel: T.city, axis: CITY, side: 1 },
} as const;

/**
 * 구동 휠의 슬리브 둘레에서 기우는 요크. 각은 시침 쪽이 물린 자리에서 0, 도시 쪽이 물린 자리에서 −swing이고, 가운데에서는 두 피니언이 모두
 * 상대의 이끝에서 벗어난다. 천문 브릿지에 박힌 멈춤 핀이 판의 호 홈 양 끝에서 요크를 세운다.
 */
export const ZONE_ROCKER = { swing: 12.95 * DEG, stop: { orbit: 4.2, azimuth: 105 * DEG, radius: 0.25, play: 0.02 } } as const;
/** 두 피니언이 물린 자리의 방위(구동 휠의 축에서 본 각, rad)와 축까지의 거리(mm). */
const seat = (job: ZoneJob): { orbit: number; azimuth: number } => {
  const { teeth, wheel, axis, side } = PINIONS[job];
  const orbit = reach(T.drive, teeth);
  return { orbit, azimuth: direction(DRIVE, circleMeet(DRIVE, orbit, axis, reach(teeth, wheel), side)) };
};
const SEATS: Readonly<Record<ZoneJob, { orbit: number; azimuth: number }>> = { hour: seat('hour'), city: seat('city') };
/** 요크의 각이 0일 때 피니언이 선 방위. */
const mountOf = (job: ZoneJob): number => SEATS[job].azimuth + (job === 'city' ? ZONE_ROCKER.swing : 0);
/** 요크가 rocker만큼 기울었을 때 피니언의 자리. */
export const zonePinionAt = (job: ZoneJob, rocker: number): Pt => polar(SEATS[job].orbit, mountOf(job) + rocker, DRIVE);

/** 요크가 이보다 멀어지면 피니언의 이가 상대 휠의 이끝에서 벗어나는 각(rad). */
const clearOf = (job: ZoneJob): number => {
  const { teeth, wheel, axis } = PINIONS[job];
  const { orbit } = SEATS[job];
  const d = distance(DRIVE, axis);
  const at = (gap: number): number => Math.acos((orbit * orbit + d * d - gap * gap) / (2 * orbit * d));
  return at(reach(teeth, wheel) + 2 * HAND_MODULE) - at(reach(teeth, wheel));
};
/** 물린 자리, 이가 벗어나는 자리(rad). 두 자리 사이에서는 피니언이 멈춘 휠을 타고 구르며 드나든다. */
export const ZONE_SEAT: Readonly<Record<ZoneJob, { home: number; clear: number }>> = {
  hour: { home: 0, clear: -clearOf('hour') }, city: { home: -ZONE_ROCKER.swing, clear: -ZONE_ROCKER.swing + clearOf('city') },
};

/** 구동 휠이 drive, 요크가 rocker만큼 돌았을 때 피니언의 각(rad). */
export const zonePinionAngle = (job: ZoneJob, drive: number, rocker: number): number => (
  meshedAngle(drive, T.drive, PINIONS[job].teeth, mountOf(job) + rocker));
/** 요크가 rocker에 있을 때, 시침 관의 휠이나 도시 휠의 각 wheel이 피니언을 거쳐 정하는 구동 휠의 각(rad). */
export function driveThrough(job: ZoneJob, wheel: number, rocker: number): number {
  const { teeth, wheel: z, axis } = PINIONS[job];
  const pinion = meshedAngle(wheel, z, teeth, direction(axis, zonePinionAt(job, rocker)));
  return meshedAngle(pinion, teeth, T.drive, mountOf(job) + rocker + Math.PI);
}

/** 구동 휠의 각에서 거슬러 푼 이륜 둘과 관통축의 각(rad). */
export function zoneTrainAngles(drive: number): { idler2: number; idler1: number; shaft: number } {
  const { shaft, idler1, idler2 } = ZONE_AXES;
  const second = meshedAngle(drive, T.drive, T.idler2, direction(DRIVE, idler2));
  const first = meshedAngle(second, T.idler2, T.idler1, direction(idler2, idler1));
  return { idler2: second, idler1: first, shaft: meshedAngle(first, T.idler1, T.shaft, direction(idler1, shaft)) };
}

/** 요크 판의 치수(mm): 허브, 피니언의 눈, 팔의 폭, 멈춤 홈의 테. 시침 쪽 피니언은 허브(journal)째 판의 구멍에서 돌고, 도시 쪽은 판에 선 기둥(post)에서 돈다. */
export const ROCKER_PLATE = { bore: SLEEVE_RADIUS + 0.01, hub: 1.05, eye: 0.95, arm: 1.1, rim: 0.45, journal: 0.6, post: 0.3 } as const;
/** 요크 판의 윤곽(구동 휠의 축이 원점). */
export function zoneRockerShape(): THREE.Shape {
  const { hub, eye, arm, rim, journal } = ROCKER_PLATE;
  const { swing, stop } = ZONE_ROCKER;
  const at = (job: ZoneJob): Pt => polar(SEATS[job].orbit, mountOf(job));
  // 핀은 서 있고 판이 도므로 홈은 반대쪽으로 뻗는다. 양 끝에서 핀이 바닥에 0.005만 남기고 닿는다.
  const over = (stop.play - 0.005) / stop.orbit;
  const track = Array.from({ length: 13 }, (_, i): Pt => polar(stop.orbit, stop.azimuth + over + ((swing - 2 * over) * i) / 12));
  const half = stop.radius + stop.play;
  const shape = unionShape([
    discLoop([0, 0], hub), discLoop(at('hour'), eye), capsuleLoop(at('hour'), [0, 0], arm), discLoop(at('city'), eye - 0.2), capsuleLoop(at('city'), [0, 0], arm),
    ...pathLoops(track.filter((_, i) => i % 4 === 0), 2 * (half + rim)), capsuleLoop(track[6], [0, 0], arm),
  ]);
  shape.holes.push(new THREE.Path(discLoop(at('hour'), journal + 0.01).map(([x, y]) => new THREE.Vector2(x, y)).reverse()));
  shape.holes.push(new THREE.Path(strokeOutline(track.map(([x, y]) => new THREE.Vector2(x, y)), half).reverse()));
  return shape;
}
/** 멈춤 핀의 자리. */
export const ZONE_STOP: Pt = polar(ZONE_ROCKER.stop.orbit, ZONE_ROCKER.stop.azimuth, DRIVE);
