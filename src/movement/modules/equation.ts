// 연간 휠에 얹힌 키드니 캠으로 시간방정식(±16분)을 기계적으로 표시하는 기구 모듈(그룹 E).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { MechanismGraph, CamFollowerNode, GearNode, followerEnvelopeProfile } from '../graph';
import type { PartEntry } from '../assembly';
import { camGeometry } from '../../geometry/flatPart';
import {
  ASTRO_IDS, ASTRO_POS, ASTRO_SLICE_Z, ASTRO_THICKNESS, ASTRO_TEETH, ASTRO_ARBOR_BORE, ASTRO_JEWEL_RADIUS,
  EQUATION_FOLLOWER, EQUATION_CAM_SAMPLES, EQUATION_CAM_K, CAM_BASE_RADIUS,
  annualCamProfile, camRadiusFromFollower, makeFollower, makeReturnSpring, returnSpringNode,
} from './astro';
import { arborJewels, pivotScrews, type HardwareSpec } from './hardware';

/** 키드니 캠과 팔로워가 놓이는 천문 층 슬라이스 인덱스(0-based). 맨 아래 슬라이스로 천문 브릿지 바로 위다(Q8c). */
export const EQUATION_SLICE = 4;

/** 그래프 노드 id. */
export const EQUATION_IDS = {
  cam: 'equationKidneyCam',
  follower: 'equationFollower',
} as const;

/** 시간방정식 표시 범위(분). 뒷면 서브다이얼 눈금과 같다. */
export const EQUATION_RANGE_MIN = 16;

export interface EquationWorksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  kidneyCam: THREE.Mesh;
  follower: THREE.Group;
  spring: THREE.Mesh;
  /** 키드니 캠 축(연간 휠 아버와 합쳐진다)과 팔로워·리턴 스프링 피벗 고정 나사. */
  hardware: HardwareSpec[];
}

/**
 * 키드니 캠 프로파일. r = 기준 7.0mm + 0.08mm/분 × EoT(연위상).
 * 시간방정식이 1년에 극값 4개를 갖기 때문에 형상이 실물과 같은 신장(kidney)형이 된다.
 */
export const kidneyCamProfile = annualCamProfile(
  EQUATION_CAM_SAMPLES, EQUATION_FOLLOWER.pivotAngle,
);

/** 시간방정식 기구 부품을 만들어 배치한다. */
export function buildEquationWorks(mats: WatchMaterials): EquationWorksHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const z = ASTRO_SLICE_Z[EQUATION_SLICE];
  const th = ASTRO_THICKNESS;

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'E' });
  };

  const kidneyCam = new THREE.Mesh(
    camGeometry(followerEnvelopeProfile(kidneyCamProfile, EQUATION_FOLLOWER), th, ASTRO_ARBOR_BORE, 240), mats.polishedSteel,
  );
  kidneyCam.position.set(ASTRO_POS.annual.x, ASTRO_POS.annual.y, z);
  group.add(kidneyCam);
  add('equationKidneyCam', kidneyCam, '시간방정식 키드니 캠',
    '연간 휠에 고정된 신장형 캠이다. 반지름이 그 날의 시간방정식(진태양시−평균태양시)에 정확히 비례하도록 1년치를 깎아 넣었다.',
    [24, 0, -28]);

  const follower = makeFollower(ASTRO_POS.equationFollower, z, EQUATION_FOLLOWER, mats);
  group.add(follower);
  add('equationFollower', follower, '시간방정식 랙 팔로워',
    '루비 롤러로 키드니 캠 반지름을 읽어 ±16분 바늘을 돌리는 랙이다.', [30, 0, -28]);

  const spring = makeReturnSpring(EQUATION_FOLLOWER, ASTRO_POS.equationFollower, z, mats.springSteel, true);
  group.add(spring);
  add('equationReturnSpring', spring, '시간방정식 리턴 스프링',
    '팔로워 롤러를 키드니 캠 면에 항상 눌러 붙이는 판스프링이다. 캠이 물러날 때 랙을 되돌리는 힘을 낸다.',
    [32, 2, -28]);

  const hardware: HardwareSpec[] = [
    // 키드니 캠 축. 연간 휠과 동축이라 천문 층의 연간 휠 아버(뒤 플레이트 ~ 천문 브릿지)에 합쳐져 보석을 따로 두지 않는다.
    ...arborJewels({ equationKidneyCam: ASTRO_POS.annual }, z + th, z - th, { r: ASTRO_JEWEL_RADIUS }),
    // 팔로워·스프링 피벗 나사. 머리는 플레이트 쪽, 생크는 바로 밑 천문 브릿지에 박힌다.
    ...pivotScrews(parts, ['equationFollower', 'equationReturnSpring'], th / 2),
  ];

  return { group, parts, kidneyCam, follower, spring, hardware };
}

/** 시간방정식 기구를 천문 그래프에 배선한다. 캠은 연간 휠과 동축이다. */
export function registerEquationWorks(graph: MechanismGraph, handle: EquationWorksHandle): void {
  graph.add(new GearNode({
    id: EQUATION_IDS.cam,
    driverId: ASTRO_IDS.annual,
    driverTeeth: ASTRO_TEETH.annualWheel,
    teeth: ASTRO_TEETH.annualWheel,
    coaxial: true,
    object: handle.kidneyCam,
  }));
  graph.add(new CamFollowerNode({
    id: EQUATION_IDS.follower,
    driverId: EQUATION_IDS.cam,
    profile: kidneyCamProfile,
    geometry: EQUATION_FOLLOWER,
    object: handle.follower,
  }));
  graph.add(returnSpringNode('equationReturnSpring', EQUATION_IDS.follower, EQUATION_FOLLOWER, handle.spring));
}

/** 팔로워 각도에서 시간방정식(분)을 되읽는다. */
export function readEquation(out: ReadonlyMap<string, number>): number {
  const lever = out.get(EQUATION_IDS.follower);
  if (lever === undefined) throw new Error("equation: 그래프 출력에 팔로워 값이 없다");
  return (camRadiusFromFollower(EQUATION_FOLLOWER, lever) - CAM_BASE_RADIUS) / EQUATION_CAM_K;
}
