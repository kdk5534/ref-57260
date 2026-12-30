// 해마다 한 칸 넘어가는 연도 이송(그룹 B): 월 바늘로 가는 열에서 갈라진 핑거가 12월에서 1월로 넘어갈 때만 20치 스타를 밀고, 스타의 관이 연도 디스크를 싣는다
import * as THREE from 'three';
import type { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry, starWheelGeometry, PIVOT_HOLE_RADIUS } from '../../geometry/flatPart';
import { discLoop, unionShape } from '../../geometry/outlineUnion';
import { mergeSolids } from '../../geometry/cageParts';
import { handWheelGeometry, midZ, tube, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, STUD_BORE } from '../../geometry/handWheel';
import { handPipe } from '../../dials/dialLayout';
import { GearNode, LeverSpringNode, MechanismGraph, meshedAngle } from '../graph';
import type { PartEntry } from '../assembly';
import { ASTRO_BRIDGE_FACE_Z } from './astro';
import { CAL_SPIN, CAL_STAR, placed } from './calendarLayout';
import { PIPES, TRAINS, pipePin } from './handWorks';
import { springPins, stopWashers, studAxles, studScrews, DIAL_STUD_RADIUS, type HardwareSpec } from './hardware';
import { clearOfTeeth, IndexStarNode, jumperLoops, jumperSpring, pushStar, StarJumperNode, fingerLoop, solveJumper, starPitch } from './indexWorks';
import { CAL_DAY_CLOCK, dayStateOf, dayWheelDriveMs, monthsSince } from './perpetualCalendar';
import { direction, polar, type Loop, type Pt } from './planarContact';
import { sideBlade } from './sideSpring';
import { YEAR_AXIS, YEAR_DISC_FIRST, YEAR_STAR } from './yearLayout';

const DEG = Math.PI / 180;
const MS_PER_DAY = 86400000;
const HALF = HAND_WHEEL_THICKNESS / 2;

/** 층: 월 아이들러와 같은 층의 휠들과, 그보다 다이얼 쪽에 있는 핑거와 스타. */
const WHEEL_SLOT = -16.6;
const WHEEL_Z = midZ(WHEEL_SLOT, -1);
const STAR_SLOT = -17.1;
const STAR_Z = midZ(STAR_SLOT, -1);

interface Stop { x: number; y: number; teeth: number }
/** 월 아이들러(30날)에서 핑거 축까지의 이륜. 핑거 축의 휠은 월 바늘의 휠과 잇수가 같아 한 해에 한 바퀴 돈다. */
export const YEAR_IDLERS: readonly Stop[] = [
  { x: -29.1097, y: 6.0484, teeth: 12 }, { x: -28.1497, y: 7.7112, teeth: 12 }, { x: -24.8892, y: 10.0284, teeth: 38 },
];
export const YEAR_FINGER_WHEEL: Stop = { x: YEAR_AXIS.finger[0], y: YEAR_AXIS.finger[1], teeth: 14 };

const run = (key: string) => TRAINS.flatMap((t) => t.runs).find((r) => r.key === key)!;
const monthInner = run('monthInner');
const monthRear = run('monthRear');
/** 핑거가 갈라져 나오는 월 바늘 열의 첫 아이들러. */
export const YEAR_SOURCE = { id: 'hand:monthRear:1', stop: { ...monthRear.idlers[0], teeth: monthRear.idlers[0].wheels[0][0] } } as const;

/** 물린 휠들을 따라가며 첫 휠의 각에서 끝 휠의 각을 푼다. */
const along = (angle: number, stops: readonly Stop[]): number => stops.slice(1).reduce((a, s, i) => (
  meshedAngle(a, stops[i].teeth, s.teeth, Math.atan2(s.y - stops[i].y, s.x - stops[i].x))), angle);
const monthPitch = starPitch(CAL_STAR.month);
/** 1973년 1월부터 센 달수(소수부는 넘어가는 중)에서 핑거 휠이 선 각(rad). */
const wheelAt = (months: number): number => along(
  along(CAL_SPIN.month * monthPitch * months, [
    { ...monthInner.from, teeth: monthInner.from.wheel[0] }, ...monthInner.idlers.map((a) => ({ ...a, teeth: a.wheels[0][0] })),
    { ...monthInner.to, teeth: monthInner.to.wheel[0] },
  ]),
  [{ ...monthRear.from, teeth: monthRear.from.wheel[0] }, YEAR_SOURCE.stop, ...YEAR_IDLERS, YEAR_FINGER_WHEEL],
);
/** 핑거가 도는 방향(앞에서 볼 때 반시계 +)과, 그와 반대로 도는 스타의 방향. */
const FINGER_SPIN = Math.sign(wheelAt(1) - wheelAt(0)) as 1 | -1;
export const YEAR_SPIN = -FINGER_SPIN as 1 | -1;

/** 핑거의 길이(mm)와, 12월에서 1월로 넘어가는 한가운데에서 스타를 똑바로 보게 휠에 붙이는 각(rad). */
const FINGER_REACH = 3.01;
const FINGER_AIM = direction(YEAR_AXIS.finger, YEAR_AXIS.star);
const FINGER_MOUNT = FINGER_AIM - wheelAt(11.5);
const yearFingerLoop = (): Pt[] => fingerLoop(FINGER_REACH, 0.6, 0.3, 0.08);
/** 달수 months에서 핑거의 윤곽(월드 좌표). 1월 1일의 달수는 12의 배수다. */
export const yearFingerAt = (months: number): Pt[] => placed(yearFingerLoop(), FINGER_AIM + FINGER_SPIN * (months - 11.5) * monthPitch, YEAR_AXIS.finger);

export const YEAR_JUMPER = solveJumper(YEAR_STAR, YEAR_AXIS.star, polar(5.6, 60 * DEG, YEAR_AXIS.star), 1, YEAR_SPIN);
/** 스타의 각에서 핑거가 이에 닿지 않는지. */
export const yearFingerClear = (months: number, starAngle: number): boolean => (
  clearOfTeeth(YEAR_STAR, YEAR_AXIS.star, direction(YEAR_AXIS.star, YEAR_AXIS.finger), starAngle, [yearFingerAt(months)]));
let table: readonly number[] | undefined;
/** 12월에서 1월로 넘어가는 동안 스타가 넘어가는 표(칸). */
export const yearTable = (): readonly number[] => {
  table ??= pushStar({ jumper: YEAR_JUMPER, spin: YEAR_SPIN, clear: (x, angle) => yearFingerClear(11 + x, angle) });
  return table;
};

export const YEAR_IDS = {
  finger: 'yearFinger',
  star: 'yearStar',
  jumper: 'yearJumper',
  jumperSpring: 'yearJumperSpring',
} as const;
const idlerId = (i: number): string => `yearIdler${i}`;

export interface YearWorksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  /** 그래프 노드 id → 그 각으로 도는 메시. */
  objects: Record<string, THREE.Object3D>;
  spring: THREE.Mesh;
  hardware: HardwareSpec[];
}

/** 연도 이송의 부품을 만들어 배치한다. 그래프 배선은 registerYearWorks가 맡는다. */
export function buildYearWorks(mats: WatchMaterials): YearWorksHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const objects: Record<string, THREE.Object3D> = {};
  const add = (id: string, object: THREE.Object3D, nameKo: string, description: string, ex: [number, number, number]): void => {
    group.add(object);
    objects[id] = object;
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'B' });
  };
  /** 천문 브릿지에 매달린 스터드 둘레를 도는 휠과 그 슬리브. 원점은 휠 두께의 가운데다. */
  const wheel = (teeth: number): THREE.BufferGeometry => mergeSolids([
    handWheelGeometry(teeth, STUD_BORE), tube(STUD_BORE, SLEEVE_RADIUS, ASTRO_BRIDGE_FACE_Z - 0.02 - WHEEL_Z, 0),
  ]);

  const idlers = new THREE.Group();
  YEAR_IDLERS.forEach(({ x, y, teeth }, i) => {
    const mesh = new THREE.Mesh(wheel(teeth), mats.wheel);
    mesh.position.set(x, y, WHEEL_Z);
    idlers.add(mesh);
    objects[idlerId(i)] = mesh;
  });
  add('yearTrain', idlers, '연도 전달 열',
    '월 바늘로 가는 열의 첫 아이들러에서 갈라져, 한 해에 한 바퀴 도는 연도 핑거까지 회전을 나르는 이륜 셋이다.', [-16, 6, -24]);

  const plate = (loops: readonly Loop[], hole: number, z: number): THREE.BufferGeometry => (
    createFlatPartGeometry(unionShape(loops), HAND_WHEEL_THICKNESS, { bore: hole }).translate(0, 0, z));
  const finger = new THREE.Mesh(mergeSolids([
    wheel(YEAR_FINGER_WHEEL.teeth), tube(STUD_BORE, SLEEVE_RADIUS, STAR_Z - WHEEL_Z, 0),
    plate([discLoop([0, 0], 0.8), yearFingerLoop()], STUD_BORE, STAR_Z - WHEEL_Z).rotateZ(FINGER_MOUNT),
  ]), mats.leverSteel);
  finger.position.set(YEAR_FINGER_WHEEL.x, YEAR_FINGER_WHEEL.y, WHEEL_Z);
  add(YEAR_IDS.finger, finger, '연도 핑거',
    '월 바늘과 함께 한 해에 한 바퀴 도는 축의 핑거다. 달마다 30°씩 돌다가 12월에서 1월로 넘어가는 밤에만 연도 스타의 이를 밀어 한 칸 넘긴다.', [-20, 8, -26]);

  const pipe = PIPES.year;
  const { inner, outer } = handPipe(pipe.level);
  const star = new THREE.Mesh(mergeSolids([
    starWheelGeometry(YEAR_STAR.teeth, YEAR_STAR.tip, YEAR_STAR.root, HAND_WHEEL_THICKNESS, inner).rotateZ(YEAR_JUMPER.seat),
    tube(inner, outer, HALF, pipe.end - STAR_Z),
  ]), mats.steelWheel);
  star.position.set(...YEAR_AXIS.star, STAR_Z);
  add(YEAR_IDS.star, star, '20칸 연도 스타',
    '해마다 1월 1일 0시에 한 칸 넘어가는 20날 스타다. 한 몸인 관이 연도와 윤년이 찍힌 디스크를 싣는다.', [-14, 14, -27]);

  const jumper = new THREE.Mesh(plate(jumperLoops(YEAR_JUMPER), PIVOT_HOLE_RADIUS, 0), mats.leverSteel);
  jumper.position.set(...YEAR_JUMPER.pivot, STAR_Z);
  add(YEAR_IDS.jumper, jumper, '연도 점퍼',
    '연도 스타의 톱니 골에 눌려 있는 점퍼다. 핑거가 이끝을 넘기면 나머지를 끌어당겨 연도가 창 가운데에 선다.', [-10, 18, -25]);

  const blade = jumperSpring(YEAR_JUMPER, 3.0, 3.4);
  const spring = sideBlade(blade, mats.springSteel, HAND_WHEEL_THICKNESS);
  spring.userData.leverGain = blade.gain;
  spring.position.set(...blade.root, STAR_Z);
  add(YEAR_IDS.jumperSpring, spring, '연도 점퍼 스프링', '연도 점퍼를 톱니 골로 눌러 붙이는 판스프링이다.', [-8, 20, -25]);

  const stud = (owner: string, at: Stop, z: number): HardwareSpec[] => {
    const end = z - HALF - 0.01;
    return [
      ...studAxles({ [owner]: at }, ASTRO_BRIDGE_FACE_Z, end - 0.1, DIAL_STUD_RADIUS, false), ...stopWashers({ [owner]: at }, end, DIAL_STUD_RADIUS, true),
    ];
  };
  const hardware: HardwareSpec[] = [
    ...YEAR_IDLERS.flatMap((at) => stud('yearTrain', at, WHEEL_Z)),
    ...stud(YEAR_IDS.finger, YEAR_FINGER_WHEEL, STAR_Z),
    ...pipePin({ owner: YEAR_IDS.star, innermost: 'year', seat: 'astro', lowest: STAR_SLOT }),
    ...studScrews(parts, [YEAR_IDS.jumper], HALF, ASTRO_BRIDGE_FACE_Z),
    ...springPins(parts, [YEAR_IDS.jumperSpring], HALF, ASTRO_BRIDGE_FACE_Z),
  ];
  return { group, parts, objects, spring, hardware };
}

/** 연도 이송을 그래프에 배선한다. 핸드 웍스가 등록된 뒤에 부른다. */
export function registerYearWorks(graph: MechanismGraph, handle: YearWorksHandle): void {
  const O = handle.objects;
  const stops: ReadonlyArray<Stop & { id: string }> = [
    { ...YEAR_SOURCE.stop, id: YEAR_SOURCE.id }, ...YEAR_IDLERS.map((s, i) => ({ ...s, id: idlerId(i) })), { ...YEAR_FINGER_WHEEL, id: YEAR_IDS.finger },
  ];
  stops.slice(1).forEach((s, i) => {
    const from = stops[i];
    graph.add(new GearNode({
      id: s.id, driverId: from.id, driverTeeth: from.teeth, teeth: s.teeth, theta: Math.atan2(s.y - from.y, s.x - from.x), object: O[s.id],
    }));
  });
  graph.add(new IndexStarNode({
    id: YEAR_IDS.star, driverId: YEAR_IDS.finger, clockId: CAL_DAY_CLOCK.id,
    dayAt: (angle) => Math.floor(dayWheelDriveMs(angle, CAL_DAY_CLOCK) / MS_PER_DAY),
    star: YEAR_STAR, spin: YEAR_SPIN, count: (day) => dayStateOf(day).year - YEAR_DISC_FIRST,
    phase: (angle, day) => (FINGER_SPIN * (angle - wheelAt(0))) / monthPitch - monthsSince(dayStateOf(day)), table: yearTable, object: O[YEAR_IDS.star],
  }));
  graph.add(new GearNode({ id: 'handPipe:year', driverId: YEAR_IDS.star, driverTeeth: 1, teeth: 1, coaxial: true }));
  graph.add(new StarJumperNode(YEAR_IDS.jumper, YEAR_IDS.star, YEAR_JUMPER, O[YEAR_IDS.jumper]));
  graph.add(new LeverSpringNode({
    id: YEAR_IDS.jumperSpring, leverId: YEAR_IDS.jumper, leverRest: 0, object: handle.spring, gain: handle.spring.userData.leverGain,
  }));
}
