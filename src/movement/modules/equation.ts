// 연간 휠에 얹힌 키드니 캠으로 시간방정식(±16분)을 기계적으로 표시하는 기구 모듈(그룹 E).
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { MechanismGraph, CamFollowerNode, GearNode, followerEnvelopeProfile } from '../graph';
import type { PartEntry } from '../assembly';
import { camGeometry } from '../../geometry/flatPart';
import {
  ASTRO_IDS, ASTRO_POS, ASTRO_SLICE_Z, ASTRO_THICKNESS, ASTRO_TEETH, ASTRO_ARBOR_BORE, ASTRO_JEWEL_RADIUS, ASTRO_TOP_JEWEL_Z,
  EQUATION_FOLLOWER, ANNUAL_SAMPLES, annualSampleDate,
  annualCamProfile, linearCamRadius, followerHandRad, makeFollower, makeReturnSpring, returnSpringNode,
} from './astro';
import { arborJewels, springPins, BACK_PLATE_OUTER_Z, type HardwareSpec } from './hardware';
import { equationOfTime } from '../../core/astronomy';

/** 키드니 캠과 팔로워가 놓이는 천문 층 슬라이스 인덱스(0-based). 뒤 플레이트 바로 밑 첫 장이다(Q9d). */
export const EQUATION_SLICE = 0;

/** 그래프 노드 id. */
export const EQUATION_IDS = {
  cam: 'equationKidneyCam',
  follower: 'equationFollower',
} as const;

/** 시간방정식 표시 범위(분). 뒷면 서브다이얼 눈금과 같다. */
export const EQUATION_RANGE_MIN = 16;
/** 눈금 끝(16분)이 가운데에서 벌어진 각(도). */
export const EQUATION_RANGE_DEG = 60;
/** 시간방정식 1분에 바늘이 도는 각(rad). */
const HAND_RAD_PER_MIN = (EQUATION_RANGE_DEG * Math.PI) / 180 / EQUATION_RANGE_MIN;

export interface EquationWorksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  kidneyCam: THREE.Mesh;
  follower: THREE.Group;
  spring: THREE.Mesh;
  /** 키드니 캠 축(연간 휠 아버와 합쳐진다)과 팔로워 아버, 리턴 스프링 핀. */
  hardware: HardwareSpec[];
}

/**
 * 키드니 캠 프로파일. 기준 7.0mm에서 시간방정식(연위상)만큼 팔로워 각이 고르게 벌어지도록 깎는다.
 * 시간방정식이 1년에 극값 4개를 갖기 때문에 형상이 실물과 같은 신장(kidney)형이 된다.
 */
export const kidneyCamProfile = annualCamProfile(
  Array.from({ length: ANNUAL_SAMPLES }, (_, i) => linearCamRadius(EQUATION_FOLLOWER, equationOfTime(annualSampleDate(i)) * HAND_RAD_PER_MIN)),
  EQUATION_FOLLOWER.pivotAngle,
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
    '연간 휠에 고정된 신장형 캠이다. 팔로워 레버의 각이 그 날의 시간방정식(진태양시−평균태양시)에 정확히 비례하도록 1년치를 깎아 넣었다.',
    [24, 0, -28]);

  const follower = makeFollower(ASTRO_POS.equationFollower, z, EQUATION_FOLLOWER, mats);
  group.add(follower);
  add('equationFollower', follower, '시간방정식 팔로워 레버',
    '루비 롤러로 키드니 캠 반지름을 읽는 레버다. 레버의 ±10°를 기어 열이 6배로 키워 ±16분 바늘을 돌린다.', [30, 0, -28]);

  const spring = makeReturnSpring(EQUATION_FOLLOWER, ASTRO_POS.equationFollower, z, mats.springSteel);
  group.add(spring);
  add('equationReturnSpring', spring, '시간방정식 리턴 스프링',
    '팔로워 롤러를 키드니 캠 면에 항상 눌러 붙이는 판스프링이다. 캠이 물러날 때 레버를 되돌리는 힘을 낸다.',
    [32, 2, -28]);

  const hardware: HardwareSpec[] = [
    // 키드니 캠 축. 연간 휠과 동축이라 천문 층의 연간 휠 아버(뒤 플레이트 ~ 천문 브릿지)에 합쳐져 보석을 따로 두지 않는다.
    ...arborJewels({ equationKidneyCam: ASTRO_POS.annual }, z + th, z - th, { r: ASTRO_JEWEL_RADIUS }),
    // 팔로워 아버: 뒤 플레이트 보석에서 천문 브릿지의 구멍을 지나 나와, 바늘로 가는 첫 휠(핸드 웍스)을 싣는다.
    {
      kind: 'arbor', owner: 'equationFollower', x: ASTRO_POS.equationFollower.x, y: ASTRO_POS.equationFollower.y,
      zTop: ASTRO_TOP_JEWEL_Z, zBottom: -16.49, r: ASTRO_JEWEL_RADIUS, top: { mount: 'backPlate' }, bottom: 'plain',
    },
    ...springPins(parts, ['equationReturnSpring'], th / 2, BACK_PLATE_OUTER_Z),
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
  return followerHandRad(EQUATION_FOLLOWER, lever) / HAND_RAD_PER_MIN;
}
