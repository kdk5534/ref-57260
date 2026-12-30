// 크라운의 가운데 자리(C)가 돌리는 제2시간대와 도시(그룹 A): 관통축과 이륜이 구동 휠을 돌리고, 기울어지는 요크가 도는 방향에 따라 시침의 관이나 도시 스타에 물린다
import * as THREE from 'three';
import type { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import { createFlatPartGeometry, starWheelGeometry, PIVOT_HOLE_RADIUS } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import { unionShape } from '../../geometry/outlineUnion';
import { handWheelGeometry, midZ, tube, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, STUD_BORE } from '../../geometry/handWheel';
import { handPipe } from '../../dials/dialLayout';
import { GearNode, LeverSpringNode, MechanismGraph, type EvalContext, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { ASTRO_BRIDGE_FACE_Z } from './astro';
import { PIPES, pipePin } from './handWorks';
import {
  arborBore, springPins, stopWashers, studAxles, studScrews, BACK_PLATE_INNER_Z, BRIDGE_FACES, DIAL_STUD_RADIUS, type HardwareSpec,
} from './hardware';
import { jumperLoops, jumperSpring, solveJumper, starPitch, StarJumperNode } from './indexWorks';
import { KEYLESS_TEETH, SETTING_WHEEL_THICKNESS, SETTING_Z } from './keyless';
import { polar, type Pt } from './planarContact';
import { SETTING_MODULE, SETTING_TEETH } from './settingLayout';
import { sideBlade } from './sideSpring';
import {
  driveThrough, zonePinionAngle, zonePinionAt, zoneRockerShape, zoneTrainAngles, CITY_STAR, ROCKER_PLATE, ZONE_AXES, ZONE_ROCKER, ZONE_SEAT, ZONE_STOP, ZONE_TEETH,
  type ZoneJob,
} from './zoneLayout';

const DEG = Math.PI / 180;
const HALF = HAND_WHEEL_THICKNESS / 2;

/** 층(뒤 다이얼 쪽으로): 도시 스타와 점퍼 / 요크의 피니언과 도시 휠 / 요크 판 / 시침 관의 휠 / 관통축에서 구동 휠까지의 열. */
const SLOT = { star: -16.5, pinion: -16.7, plate: -16.9, hour: -17.1, train: -17.3 } as const;
const Z = {
  star: midZ(SLOT.star, -1), pinion: midZ(SLOT.pinion, -1), plate: midZ(SLOT.plate, -1), hour: midZ(SLOT.hour, -1), train: midZ(SLOT.train, -1),
} as const;

/** 크라운이 C에 있을 때 크라운 한 바퀴에 구동 휠이 도는 바퀴와, 제2시간대 시침이 가는 시간·도시 디스크가 넘어가는 칸수. */
const DRIVE_PER_CROWN_TURN = (KEYLESS_TEETH.slidingClutch / SETTING_TEETH.zoneWheel) * (ZONE_TEETH.shaft / ZONE_TEETH.drive);
export const ZONE_HOURS_PER_CROWN_TURN = 12 * DRIVE_PER_CROWN_TURN * (ZONE_TEETH.drive / ZONE_TEETH.hour);
export const CITIES_PER_CROWN_TURN = CITY_STAR.teeth * DRIVE_PER_CROWN_TURN * (ZONE_TEETH.drive / ZONE_TEETH.city);

/** 도시 스타는 앞에서 볼 때 시계 방향으로 넘어간다. */
const CITY_SPIN = -1;
export const CITY_JUMPER = solveJumper(CITY_STAR, ZONE_AXES.city, polar(6.5, 258 * DEG, ZONE_AXES.city), -1, CITY_SPIN);

export const ZONE_IDS = {
  shaft: 'zoneShaft', train: 'zoneTrain', drive: 'zoneDriveWheel', rocker: 'zoneRocker', hourPinion: 'zoneHourPinion', cityPinion: 'zoneCityPinion',
  star: 'cityStar', jumper: 'cityJumper', jumperSpring: 'cityJumperSpring',
} as const;
/** 도시가 넘어온 칸수를 담는 ctx.state 키. */
export const CITY_TURN_KEY = 'cityTurn';

/** 요크가 한쪽 끝에서 다른 끝까지 기우는 시간과, 구동 휠이 새로 물릴 이를 찾아 이 하나를 도는 시간(초). */
const ROCKER_SECONDS = 0.16;
const SEEK_SECONDS = 0.1;

export interface ZoneInput {
  /** 제2시간대 시침 관과 도시 스타의 각(rad). */
  hourAngle: number;
  cityAngle: number;
  dtSeconds: number;
}

export interface ZoneWorksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  star: THREE.Object3D;
  jumper: THREE.Object3D;
  spring: THREE.Mesh;
  hardware: HardwareSpec[];
  /** 관통축의 각(rad). 크라운 쪽의 세팅 피니언이 이 축의 휠에 물린다. */
  readonly shaftAngle: number;
  /** 요크의 각(rad). */
  readonly rockerAngle: number;
  /** 이 일을 하는 피니언이 물려 있으면 true. 아니면 다음 update부터 요크를 그쪽으로 기울인다. true를 받은 쪽은 바로 크라운을 돌린다. */
  engage(job: ZoneJob): boolean;
  update(input: ZoneInput): void;
}

/** 제2시간대와 도시를 돌리는 부품을 만들어 배치한다. 도시 스타의 그래프 배선은 registerZoneWorks가 맡는다. */
export function buildZoneWorks(mats: WatchMaterials): ZoneWorksHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const A = ZONE_AXES;
  const T = ZONE_TEETH;
  const add = (id: string, object: THREE.Object3D, nameKo: string, description: string, ex: [number, number, number]): void => {
    group.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'A' });
  };
  const place = (geometry: THREE.BufferGeometry, [x, y]: Pt, z: number, mat: THREE.Material = mats.wheel): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    return mesh;
  };
  /** 천문 브릿지에 매달린 스터드 둘레를 도는 슬리브. 원점은 열의 휠 두께 가운데다. */
  const sleeve = tube(STUD_BORE, SLEEVE_RADIUS, ASTRO_BRIDGE_FACE_Z - 0.02 - Z.train, 0);

  const shaftBore = arborBore();
  const shaft = new THREE.Group();
  shaft.position.set(...A.shaft, 0);
  shaft.add(
    place(createGearGeometry({
      module: SETTING_MODULE, teeth: SETTING_TEETH.zoneWheel, thickness: SETTING_WHEEL_THICKNESS, boreRadius: shaftBore,
    }), [0, 0], SETTING_Z),
    place(handWheelGeometry(T.shaft, shaftBore), [0, 0], Z.train),
  );
  add(ZONE_IDS.shaft, shaft, '제2시간대 전달축',
    '크로노그래프 브릿지와 뒤 플레이트를 꿰는 축이다. 크라운을 한 번 당기면 앞쪽 끝의 휠이 세팅 피니언에 물려, 크라운의 회전을 뒷면으로 넘긴다.', [8, 18, -8]);

  const train = new THREE.Group();
  const idler1 = place(mergeSolids([handWheelGeometry(T.idler1, STUD_BORE), sleeve]), A.idler1, Z.train);
  const idler2 = place(mergeSolids([handWheelGeometry(T.idler2, STUD_BORE), sleeve]), A.idler2, Z.train);
  train.add(idler1, idler2);
  add(ZONE_IDS.train, train, '제2시간대 세팅 열', '관통축의 회전을 요크의 구동 휠까지 나르는 이륜 둘이다.', [14, 12, -32]);

  const drive = place(mergeSolids([
    handWheelGeometry(T.drive, STUD_BORE), handWheelGeometry(T.drive, STUD_BORE).clone().translate(0, 0, Z.pinion - Z.train), sleeve,
    tube(STUD_BORE, 0.9, Z.hour - HALF - Z.train, Z.hour + HALF - Z.train),
  ]), A.drive, Z.train);
  add(ZONE_IDS.drive, drive, '제2시간대 구동 휠',
    '휠 두 장이 한 슬리브에 앉아 있고, 그 사이에 요크 판이 끼여 돈다. 도는 방향으로 요크를 쓸어 두 피니언 가운데 하나를 물린다.', [18, 6, -30]);

  const rocker = place(mergeSolids([
    createFlatPartGeometry(zoneRockerShape(), HAND_WHEEL_THICKNESS, { bore: ROCKER_PLATE.bore, chamfer: 0.02 }),
    ...((): THREE.BufferGeometry[] => {
      const [x, y] = zonePinionAt('city', 0);
      const { post } = ROCKER_PLATE;
      const top = Z.star + HALF;
      return [
        tube(0, post, 0, Z.star - Z.plate), tube(0, post + 0.25, Z.star - HALF - Z.plate, top - Z.plate),
      ].map((g) => g.translate(x - A.drive[0], y - A.drive[1], 0));
    })(),
  ]), A.drive, Z.plate, mats.leverSteel);
  rocker.geometry.userData.boreRadius = ROCKER_PLATE.bore;
  add(ZONE_IDS.rocker, rocker, '제2시간대 요크',
    '구동 휠의 슬리브 둘레에서 기우는 판이다. 크라운을 한쪽으로 돌리면 시침 피니언을, 반대쪽으로 돌리면 도시 피니언을 물린다. 크라운을 놓아두면 나아가는 시침이 제 피니언을 밀어내 스스로 떨어진다.',
    [20, 4, -28]);

  /** 요크에 실려 자리를 옮기는 피니언. 부품의 원점은 요크가 도는 구동 휠의 축이다. */
  const onRocker = (pinion: THREE.Mesh): THREE.Group => {
    const at = new THREE.Group();
    at.position.set(...A.drive, 0);
    at.add(pinion);
    return at;
  };
  const hourPinion = place(mergeSolids([
    handWheelGeometry(T.hourPinion, 0).clone().translate(0, 0, Z.pinion - Z.plate), handWheelGeometry(T.hourPinion, 0).clone().translate(0, 0, Z.hour - Z.plate),
    tube(0, ROCKER_PLATE.journal, Z.hour - Z.plate, Z.pinion - Z.plate),
  ]), [0, 0], Z.plate, mats.pinion);
  add(ZONE_IDS.hourPinion, onRocker(hourPinion), '제2시간대 시침 피니언',
    '요크 판의 구멍에서 도는 두 겹 피니언이다. 위 겹은 늘 구동 휠에 물려 있고, 아래 겹이 제2시간대 시침 관의 휠에 물리면 마찰로 붙은 시침을 한 시간씩 밀어 준다.', [24, -2, -34]);
  const cityPinion = place(handWheelGeometry(T.cityPinion, ROCKER_PLATE.post + 0.01), [0, 0], Z.pinion, mats.pinion);
  add(ZONE_IDS.cityPinion, onRocker(cityPinion), '도시 피니언', '요크에 선 기둥에서 도는 피니언이다. 크라운을 반대쪽으로 돌릴 때 도시 스타의 휠에 물린다.', [16, 14, -26]);

  const pipe = PIPES.secondCity;
  const { inner, outer } = handPipe(pipe.level);
  const star = place(mergeSolids([
    starWheelGeometry(CITY_STAR.teeth, CITY_STAR.tip, CITY_STAR.root, HAND_WHEEL_THICKNESS, inner).rotateZ(CITY_JUMPER.seat),
    handWheelGeometry(T.city, inner).clone().translate(0, 0, Z.pinion - Z.star), tube(inner, outer, HALF, pipe.end - Z.star),
  ]), A.city, Z.star, mats.steelWheel);
  add(ZONE_IDS.star, star, '도시 스타',
    '스물네 도시가 한 칸씩인 스타와, 도시 피니언에 물리는 휠이 한 몸이다. 관이 도시 이름을 찍은 디스크를 싣는다.', [10, 20, -30]);

  const jumper = place(
    createFlatPartGeometry(unionShape(jumperLoops(CITY_JUMPER)), HAND_WHEEL_THICKNESS, { bore: PIVOT_HOLE_RADIUS }), CITY_JUMPER.pivot, Z.star, mats.leverSteel,
  );
  add(ZONE_IDS.jumper, jumper, '도시 점퍼', '도시 스타의 골에 눌려 있어, 크라운을 놓으면 도시 이름이 창 가운데에 선다.', [4, 22, -28]);
  const blade = jumperSpring(CITY_JUMPER, 2.8, 3.6);
  const spring = sideBlade(blade, mats.springSteel, HAND_WHEEL_THICKNESS);
  spring.userData.leverGain = blade.gain;
  spring.position.set(...blade.root, Z.star);
  add(ZONE_IDS.jumperSpring, spring, '도시 점퍼 스프링', '도시 점퍼를 스타의 골로 눌러 붙이는 판스프링이다.', [2, 24, -28]);

  const stud = (owner: string, [x, y]: Pt): HardwareSpec[] => {
    const end = Z.train - HALF - 0.01;
    return [
      ...studAxles({ [owner]: { x, y } }, ASTRO_BRIDGE_FACE_Z, end - 0.1, DIAL_STUD_RADIUS, false), ...stopWashers({ [owner]: { x, y } }, end, DIAL_STUD_RADIUS, true),
    ];
  };
  const [sx, sy] = A.shaft;
  const hardware: HardwareSpec[] = [
    { kind: 'arbor', owner: ZONE_IDS.shaft, x: sx, y: sy, zTop: SETTING_Z + SETTING_WHEEL_THICKNESS / 2 + 0.02, zBottom: Z.train - HALF - 0.02, r: 1, top: 'plain', bottom: 'plain' },
    // 크로노그래프 브릿지의 아랫면과 뒤 플레이트의 안쪽 면에 닿는 칼라 둘이 축이 앞뒤로 밀리지 않게 잡는다.
    ...[BRIDGE_FACES.chronoBridge[0] - 0.12, BACK_PLATE_INNER_Z + 0.02].map((z): HardwareSpec => (
      { kind: 'washer', owner: ZONE_IDS.shaft, x: sx, y: sy, z, rInner: ARBOR_BODY_RATIO, rOuter: 0.56, thickness: 0.1 })),
    ...stud(ZONE_IDS.train, A.idler1), ...stud(ZONE_IDS.train, A.idler2), ...stud(ZONE_IDS.drive, A.drive),
    ...studAxles({ [ZONE_IDS.rocker]: { x: ZONE_STOP[0], y: ZONE_STOP[1] } }, ASTRO_BRIDGE_FACE_Z, Z.plate - HALF, ZONE_ROCKER.stop.radius, false),
    ...pipePin({ owner: ZONE_IDS.star, innermost: 'secondCity', seat: 'astro', lowest: SLOT.star }),
    ...studScrews(parts, [ZONE_IDS.jumper], HALF, ASTRO_BRIDGE_FACE_Z),
    ...springPins(parts, [ZONE_IDS.jumperSpring], HALF, ASTRO_BRIDGE_FACE_Z),
  ];

  // ── 구동: 요크가 물려 있는 쪽의 휠과 구동 휠은 한 각을 나눠 갖는다 ──
  const pitch = (Math.PI * 2) / T.drive;
  const midway = (ZONE_SEAT.hour.clear + ZONE_SEAT.city.clear) / 2;
  let rockerAngle = midway;
  let driveAngle = 0;
  /** 지금 이가 물려 있는 쪽과, 그 물림이 구동 휠의 각에서 이 몇 개만큼 어긋나 있는지. */
  let meshed: { job: ZoneJob; teeth: number } | null = null;
  let wanted: ZoneJob | null = null;
  /** 다음 update까지 크라운이 돌고 있는지. */
  let turning = false;
  let trainAngles = zoneTrainAngles(0);

  const pose = (): void => {
    trainAngles = zoneTrainAngles(driveAngle);
    drive.rotation.z = driveAngle;
    idler2.rotation.z = trainAngles.idler2;
    idler1.rotation.z = trainAngles.idler1;
    shaft.rotation.z = trainAngles.shaft;
    rocker.rotation.z = rockerAngle;
    for (const [job, mesh] of [['hour', hourPinion], ['city', cityPinion]] as const) {
      const [x, y] = zonePinionAt(job, rockerAngle);
      mesh.position.set(x - A.drive[0], y - A.drive[1], mesh.position.z);
      mesh.rotation.z = zonePinionAngle(job, driveAngle, rockerAngle);
    }
  };
  pose();

  return {
    group, parts, star, jumper, spring, hardware,
    get shaftAngle(): number { return trainAngles.shaft; },
    get rockerAngle(): number { return rockerAngle; },
    engage(job): boolean {
      wanted = job;
      turning = meshed?.job === job && rockerAngle === ZONE_SEAT[job].home;
      return turning;
    },
    update({ hourAngle, cityAngle, dtSeconds }): void {
      /** 요크가 at에 있을 때 job 쪽 휠이 정하는 구동 휠의 각. */
      const through = (job: ZoneJob, at: number): number => driveThrough(job, job === 'hour' ? hourAngle : cityAngle, at);
      const swing = (goal: number): void => {
        const step = (dtSeconds * ZONE_ROCKER.swing) / ROCKER_SECONDS;
        rockerAngle = Math.abs(goal - rockerAngle) <= step ? goal : rockerAngle + Math.sign(goal - rockerAngle) * step;
      };
      const moving = wanted !== null && !turning;
      if (meshed) {
        const { job, teeth } = meshed;
        const { home, clear } = ZONE_SEAT[job];
        const tied = (at: number): number => through(job, at) + teeth * pitch;
        const inward = Math.sign(home - clear);
        // 물린 쪽으로 기울 때 구동 휠은 요크와 같은 쪽으로 돈다. 상대 휠이 앞서 나가 구동 휠이 모자라면 요크가 밀려난다.
        if (!turning && wanted !== job && moving) swing(clear);
        else if (moving && rockerAngle !== home) swing(home);
        else if (!turning) {
          if (inward * (tied(home) - driveAngle) <= 0) rockerAngle = home;
          else if (inward * (tied(clear) - driveAngle) >= 0) rockerAngle = clear;
          else {
            let [out, into] = [clear, home];
            for (let i = 0; i < 40; i += 1) {
              const mid = (out + into) / 2;
              if (inward * (tied(mid) - driveAngle) > 0) into = mid; else out = mid;
            }
            rockerAngle = (out + into) / 2;
          }
        }
        if (rockerAngle === clear) meshed = null;
        else driveAngle = tied(rockerAngle);
      } else if (wanted) {
        const goal = through(wanted, midway);
        const teeth = Math.round((driveAngle - goal) / pitch);
        const gap = goal + teeth * pitch - driveAngle;
        if (rockerAngle !== midway) swing(midway);
        else if (gap !== 0) {
          const step = (dtSeconds * pitch) / SEEK_SECONDS;
          driveAngle += Math.abs(gap) <= step ? gap : Math.sign(gap) * step;
          if (Math.abs(gap) <= step) meshed = { job: wanted, teeth };
        } else meshed = { job: wanted, teeth };
      }
      if (meshed && wanted === meshed.job && rockerAngle === ZONE_SEAT[wanted].home) wanted = null;
      turning = false;
      pose();
    },
  };
}

/** 크라운이 넘겨 놓은 도시 스타. */
class CityStarNode implements MechanismNode {
  readonly id = ZONE_IDS.star;
  readonly inputs: readonly string[] = [];

  constructor(readonly object: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number { return CITY_SPIN * starPitch(CITY_STAR) * (ctx.state[CITY_TURN_KEY] as number); }
}

/** 도시 스타와 점퍼를 그래프에 배선한다. */
export function registerZoneWorks(graph: MechanismGraph, handle: ZoneWorksHandle): void {
  graph.add(new CityStarNode(handle.star));
  graph.add(new GearNode({ id: 'handPipe:secondCity', driverId: ZONE_IDS.star, driverTeeth: 1, teeth: 1, coaxial: true }));
  graph.add(new StarJumperNode(ZONE_IDS.jumper, ZONE_IDS.star, CITY_JUMPER, handle.jumper));
  graph.add(new LeverSpringNode({
    id: ZONE_IDS.jumperSpring, leverId: ZONE_IDS.jumper, leverRest: 0, object: handle.spring, gain: handle.spring.userData.leverGain,
  }));
}
