// 자정 캠이 튕기는 힘으로 넘어가는 히브리력 기구 모듈(그룹 C): 날짜·월·골든 넘버·욤 키푸르 스타와, 19년치 달을 새긴 프로그램 링
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  camGeometry, createFlatPartGeometry, detailSteps, slabGeometry, starWheelGeometry, PIVOT_HOLE_RADIUS,
} from '../../geometry/flatPart';
import { discLoop, loopShape, unionShape } from '../../geometry/outlineUnion';
import { mergeSolids } from '../../geometry/cageParts';
import { innerToothOutline, midZ, tube, HAND_MODULE, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, STUD_BORE } from '../../geometry/handWheel';
import { ARBOR_FIT_CLEARANCE } from '../../geometry/hardware';
import {
  MechanismGraph, SourceNode, GearNode, SolvedLeverNode, LeverSpringNode, followerAngle, meshedAngle, rational, requireInput,
  type EvalContext, type MechanismNode,
} from '../graph';
import {
  dayWheelDriveMs, readStarStep, rimLoop, springPawl, MidnightCamNode, CAL_ARBOR_BOTTOM_Z, CAL_DAY_CLOCK, CAL_IDS,
} from './perpetualCalendar';
import { CAL_LAYER, FLICK, placed } from './calendarLayout';
import type { PartEntry } from '../assembly';
import {
  arborBore, arborJewels, overhungArbors, springPins, stopWashers, studAxles, studScrews, DIAL_STUD_RADIUS, DISPLAY_JEWEL_RADIUS,
  FRONT_PLATE_INNER_Z, FRONT_PLATE_OUTER_Z, SLEEVE_GAP, type HardwareSpec,
} from './hardware';
import {
  HEBREW_CYCLE_YEARS, HEBREW_WINDOW_END_DAY, HEBREW_WINDOW_START_DAY, HEBREW_WINDOW_START_YEAR, hebrewDayStateOf, monthNameAt, MONTH_NAME_KO,
  YOM_KIPPUR_DAYS,
} from './hebrewProgram';
import {
  GOLDEN_ARBOR, HEB_AXIS, HEB_FINGER_MODULE, HEB_FLICK_START, HEB_JUMPER, HEB_JUMPER_SPRING, HEB_LAYER, HEB_MODULE, HEB_MONTH_FINGER_ANGLE, HEB_SPIN, HEB_STAR,
  HEB_STAR_LAYER, HEB_TEETH, HEB_THICKNESS, HEB_YEAR_FINGER, RING_CENTER, RING_SLOTS, RING_THICKNESS, hebDateFingerLoop, hebDatePitch,
  hebFingerAt, hebMonthFingerLoop, hebMonthPitch, hebYearFingerAngle, hebYearFingerLoop, type HebStar,
} from './hebrewLayout';
import {
  ADAR_ANGLE, ADAR_TOOTH, HEB_MONTH_END_ANGLE, HEB_MONTH_END_TOOTH, HEB_PAWL, HEB_PAWL_LEAD, LENGTH_LEVER_PIVOT, LENGTH_ROLLER, LEVER_OPEN, LEVER_SHUT,
  adarAt, adarLoop, hebBeakAt, hebBeakLoop, hebMonthEndAt, hebMonthEndLoop, hebPawlFold, hebPawlLoops, hebPinArmLoop, lengthLeverAt, lengthLeverLoops,
  lengthLeverSpring, lengthSectorLoops, ringPitch, ringSlotOutline, LENGTH_SECTOR,
} from './hebrewGate';
import {
  KIPPUR_FOLLOWER, KIPPUR_LEVER_PIVOT, KIPPUR_LEVER_REST, KIPPUR_PINION, KIPPUR_SECTOR, LEAP_FOLLOWER, LEAP_LEVER_ANGLE, LEAP_LEVER_PIVOT,
  kippurCamOutline, kippurCamProfile, kippurDayFromLever, kippurLeverLoops, kippurLeverSpring, leapLeverAt, leapLeverLoops, leapLeverSpring,
  leapSectorLoops, leapTrackOutline,
} from './hebrewYears';
import { clearOfTeeth, IndexStarNode, jumperLoops, jumperSpring, pushStar, readTable, StarJumperNode } from './indexWorks';
import { convexGap, direction, polar, type Loop, type Pt } from './planarContact';
import { sideBlade, type SideSpring } from './sideSpring';

const TWO_PI = Math.PI * 2;
const MS_PER_DAY = 86400000;

// ────────────────────────────────────────────────────────────────────────────
// 1. 스타가 넘어가는 표 — 자정에 핑거와 폴이 이를 미는 만큼을 접촉에서 푼다
// ────────────────────────────────────────────────────────────────────────────

/** 창 시작부터 스타마다 넘어온 칸수. 스타의 각은 이 값에서 곧장 나온다. */
const STAR_COUNT: Readonly<Record<HebStar, (dayIndex: number) => number>> = {
  date: (n) => { const s = hebrewDayStateOf(n); return s.monthsSinceStart * HEB_STAR.date.teeth + s.day - 1; },
  month: (n) => hebrewDayStateOf(n).monthCount,
  golden: (n) => hebrewDayStateOf(n).yearsSinceStart,
  kippur: (n) => hebrewDayStateOf(n).kippurYear,
};

const memo = new Map<string, readonly number[]>();
const once = (key: string, solve: () => readonly number[]): readonly number[] => {
  if (!memo.has(key)) memo.set(key, solve());
  return memo.get(key)!;
};

/** 핑거의 누적 방위에서 그날 자정의 튕김 진행(0~1, 그 밖은 범위 밖의 값)을 읽는다. */
export const hebFlickPhase = (fingerAngle: number, day: number): number => (fingerAngle - HEB_FLICK_START - TWO_PI * day) / FLICK;

/**
 * 자정의 튕김 동안 날짜 스타가 넘어가는 표(칸). 날짜 핑거가 마지막 한 칸을 밀고, 29일로 끝나는 달(advance 2)에는 레버가 놓아준 월말 폴이
 * 그 앞에서 30일 칸을 먼저 넘긴다.
 */
export const hebDateTable = (advance: number, day = 31 - advance): readonly number[] => once(`date${advance}/${day}`, () => {
  const jumper = HEB_JUMPER.date;
  return pushStar({
    jumper, spin: HEB_SPIN.date,
    clear: (x, angle) => {
      const hub = hebFingerAt(x) + HEB_PAWL_LEAD;
      return clearOfTeeth(HEB_STAR.date, HEB_AXIS.date, direction(HEB_AXIS.date, HEB_AXIS.finger), angle, [
        placed(hebDateFingerLoop(), hebFingerAt(x), HEB_AXIS.finger),
      ]) && convexGap(
        hebMonthEndAt(angle - jumper.seat - (day - 1) * hebDatePitch), hebBeakAt(hub, hebPawlFold(hub, advance > 1 ? LEVER_OPEN : LEVER_SHUT)),
      ) > 0;
    },
  });
});
/** 날짜 스타가 30일 자리에서 1일로 넘어가는 동안 월 스타가 넘어가는 표. */
export const hebMonthTable = (): readonly number[] => once('month', () => pushStar({
  jumper: HEB_JUMPER.month, spin: HEB_SPIN.month,
  clear: (x, angle) => clearOfTeeth(HEB_STAR.month, HEB_AXIS.month, direction(HEB_AXIS.month, HEB_AXIS.date), angle, [
    placed(hebMonthFingerLoop(), HEB_MONTH_FINGER_ANGLE + (1 - x) * hebDatePitch, HEB_AXIS.date),
  ]),
}));
/** 평년의 슈바트가 끝나는 자정, 아다르 1 칸(5)에 온 월 스타를 폴이 짝 축의 이를 밀어 한 칸 더 넘기는 표. 진행은 튕김의 진행이다. */
export const hebSkipTable = (): readonly number[] => once('skip', () => {
  const jumper = HEB_JUMPER.month;
  return pushStar({
    jumper, spin: HEB_SPIN.month,
    clear: (x, angle) => {
      const hub = hebFingerAt(x) + HEB_PAWL_LEAD;
      return convexGap(adarAt(-(angle - jumper.seat + 5 * hebMonthPitch)), hebBeakAt(hub, hebPawlFold(hub, LEVER_OPEN))) > 0;
    },
  });
});
/** 짝 축이 한 칸 도는 동안 골든 넘버 축의 스타가 넘어가는 표. */
export const hebYearTable = (key: keyof typeof HEB_YEAR_FINGER): readonly number[] => once(key, () => pushStar({
  jumper: HEB_JUMPER[key], spin: HEB_SPIN[key],
  clear: (x, angle) => clearOfTeeth(HEB_STAR[key], HEB_AXIS.golden, direction(HEB_AXIS.golden, HEB_AXIS.twin), angle, [
    placed(hebYearFingerLoop(key), hebYearFingerAngle(key) - (HEB_YEAR_FINGER[key].step + x) * hebMonthPitch, HEB_AXIS.twin),
  ]),
}));

/** 월 스타: 날짜 축의 핑거가 한 칸을 밀고, 평년의 슈바트 끝에는 핑거 축의 폴이 짝 축을 밀어 한 칸을 더 넘긴다. */
class MonthStarNode implements MechanismNode {
  readonly id = HEB_IDS.monthStar;
  readonly inputs = [HEB_IDS.monthFinger, HEB_IDS.dayFinger, CAL_DAY_CLOCK.id];

  constructor(readonly object: THREE.Object3D) {}

  evaluate(ctx: EvalContext): number {
    const [date, finger, clock] = this.inputs.map((id) => requireInput(ctx, id, this.id));
    const day = Math.floor(dayWheelDriveMs(clock, CAL_DAY_CLOCK) / MS_PER_DAY);
    const from = STAR_COUNT.month(day);
    const advance = STAR_COUNT.month(day + 1) - from;
    let progress = from;
    if (advance > 0) progress += readTable(hebMonthTable(), -date / hebDatePitch - (STAR_COUNT.date(day + 1) - 1));
    if (advance > 1) progress += readTable(hebSkipTable(), hebFlickPhase(finger, day));
    return progress * hebMonthPitch;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 물림의 위상 — 월 스타가 티슈레이에 앉은 자세에서 이웃한 이가 골에 들도록 휠을 돌려 끼운다
// ────────────────────────────────────────────────────────────────────────────

const A = HEB_AXIS;
const T = HEB_TEETH;
const toTwin = direction(A.month, A.twin);
const toIdler = direction(A.twin, A.golden);
const toReduction = direction(A.golden, A.reduction);
/** 프로그램 링의 각이 0일 때 안쪽 이 골 하나가 선 방위(rad). 감속 축의 피니언 이가 이 골에 든다. */
export const RING_TOOTH_GAP = direction(RING_CENTER, A.reduction);
const MOUNT = (() => {
  const twin = meshedAngle(0, T.month, T.twin, toTwin);
  const idler = meshedAngle(twin, T.twin, T.idler, toIdler);
  return { twin, idler, reduction: meshedAngle(idler, T.idler, T.reduction, toReduction) } as const;
})();
/** 핑거 축에 휠을 끼우는 각(rad). 자정 캠이 튕기기 시작할 때 날짜 핑거가 HEB_FLICK_START를 향하게 한다. */
const FINGER_MOUNT = HEB_FLICK_START - TWO_PI - meshedAngle(0, T.finger, T.finger, direction(A.date, A.finger));

// ────────────────────────────────────────────────────────────────────────────
// 3. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

/** 그래프 노드 id. */
export const HEB_IDS = {
  dayFinger: 'hebDayFinger',
  monthEndPawl: 'hebMonthEndPawl',
  monthEndBeak: 'hebMonthEndBeak',
  dateStar: 'hebDateStar',
  dateDisc: 'hebrewDisc',
  dateJumper: 'hebDateJumper',
  monthFinger: 'hebMonthFinger',
  monthStar: 'hebMonthStar',
  monthJumper: 'hebMonthJumper',
  twinWheel: 'hebTwinWheel',
  ringIdler: 'hebRingIdler',
  ringPinion: 'hebRingPinion',
  programWheel: 'hebProgramWheel',
  lengthLever: 'hebMonthLengthLever',
  goldenStar: 'hebGoldenStar',
  goldenJumper: 'hebGoldenJumper',
  yearCounter: 'hebYearCounter',
  kippurStar: 'hebYomKippurCam',
  kippurJumper: 'hebYomKippurJumper',
  kippurLever: 'hebYomKippurLever',
  kippurPinion: 'hebYomKippurPinion',
  leapLever: 'hebLeapLever',
} as const;

export interface HebrewCalendarHandle {
  group: THREE.Group;
  parts: PartEntry[];
  /** 그래프 노드가 돌리는 부품들(노드 id → 메시). */
  objects: Readonly<Record<string, THREE.Object3D>>;
  /** 점퍼와 레버를 누르는 판스프링. */
  springs: Readonly<Record<HebStar | 'lengthLever' | 'kippurLever' | 'leapLever', THREE.Mesh>>;
  hardware: HardwareSpec[];
}

const LAP = 0.03;
const HALF = HEB_THICKNESS / 2;
/** 핸드 웍스의 첫 휠(z 17.1)까지 싣는 골든 넘버 아버와 욤 키푸르 스터드의 끝 z(mm). */
const GOLDEN_ARBOR_TOP_Z = 17.26;
const KIPPUR_STUD_TOP_Z = 17.35;
/** 히브리 날짜 아버의 끝 z(mm). 다이얼 밑에서 히브리 캘린더 휠을 싣는다. */
const DATE_ARBOR_TOP_Z = 17.46;
/** 골든 넘버 아버를 감싼 관의 바깥 반지름과, 그 관에서 도는 욤 키푸르 스타의 관의 안팎 반지름(mm). */
const GOLDEN_TUBE = 0.6;
const KIPPUR_TUBE = { inner: GOLDEN_TUBE + SLEEVE_GAP, outer: 0.85 } as const;
/** 윤년 레버의 부채꼴 층 z(두께 가운데). 12시 오른쪽 바늘 관의 12날과 같은 층이다. */
const LEAP_SECTOR_Z = midZ(16.8, 1);
/** 월 길이 레버의 부채꼴 층 z(두께 가운데). 링과 감속 축 바로 위에서 달 길이 디스크의 관을 돌린다. */
const LENGTH_SECTOR_Z = midZ(LENGTH_SECTOR.slot, 1);
/** 프로그램 링의 바깥 테 반지름(mm). */
const RING_OUTER = 24.6;
/** 링을 바깥에서 붙드는 안내 롤러 셋의 방위(도, 링 중심 기준)와 치수(mm). 플랜지가 링을 위아래에서 받친다. */
const RING_GUIDE_DEG = [30, 170, 265] as const;
const RING_GUIDE = { roller: 1.0, gap: 0.03, flange: 1.45, stud: 0.35 } as const;

/** 히브리력 기구 부품을 만들어 배치한다. 그래프 배선은 registerHebrewCalendar가 맡는다. */
export function buildHebrewCalendar(mats: WatchMaterials): HebrewCalendarHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const objects: Record<string, THREE.Object3D> = {};
  const L = HEB_LAYER;
  const bore = arborBore();
  // 날짜 축은 표시 휠 아버(assembly.ts)와 하나로 합쳐지므로 그 굵기를 따른다.
  const dateBore = arborBore({ r: DISPLAY_JEWEL_RADIUS });
  const goldenBore = arborBore({ r: GOLDEN_ARBOR });

  const add = (
    id: string, object: THREE.Object3D, [x, y]: Pt, z: number, nameKo: string, description: string, ex: [number, number, number],
  ): void => {
    object.position.set(x, y, z);
    group.add(object);
    objects[id] = object;
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'C' });
  };
  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => new THREE.Mesh(geometry, mat);
  /** 층 layer에 놓인 판. 부품의 원점은 층 origin이다. */
  const plate = (loops: readonly Loop[], hole: number, layer: number, origin: number, thickness: number = HEB_THICKNESS): THREE.BufferGeometry => (
    createFlatPartGeometry(unionShape(loops), thickness, { bore: hole }).translate(0, 0, layer - origin));
  const gear = (teeth: number, hole: number, layer: number, origin: number, mount = 0, module: number = HEB_MODULE): THREE.BufferGeometry => createGearGeometry({
    module, teeth, thickness: HEB_THICKNESS, boreRadius: hole, spokes: teeth >= 30 ? 4 : 0, boss: false,
  }).clone().rotateZ(mount).translate(0, 0, layer - origin);
  const star = (key: HebStar, hole: number): THREE.BufferGeometry => {
    const { teeth, tip, root } = HEB_STAR[key];
    return starWheelGeometry(teeth, tip, root, HEB_THICKNESS, hole).rotateZ(HEB_JUMPER[key].seat);
  };
  const roller = (radius: number, arm: number, thickness: number): THREE.Object3D => {
    const ruby = mesh(new THREE.CylinderGeometry(radius, radius, thickness, 12).rotateX(Math.PI / 2), mats.ruby);
    ruby.position.set(arm, 0, 0);
    return ruby;
  };
  const blade = (id: string, spec: SideSpring, z: number, nameKo: string, description: string, ex: [number, number, number], thickness: number = HEB_THICKNESS): THREE.Mesh => {
    const spring = sideBlade(spec, mats.springSteel, thickness);
    spring.userData.leverGain = spec.gain;
    add(id, spring, spec.root, z, nameKo, description, ex);
    return spring;
  };
  const jumper = (key: HebStar, id: string, nameKo: string, starKo: string, ex: [number, number, number]): THREE.Mesh => {
    const z = L[HEB_STAR_LAYER[key]];
    add(id, mesh(plate(jumperLoops(HEB_JUMPER[key]), PIVOT_HOLE_RADIUS, z, z), mats.leverSteel), HEB_JUMPER[key].pivot, z, `${nameKo} 점퍼`,
      `${starKo}의 톱니 골에 눌려 있는 점퍼다. 미는 쪽이 이끝을 넘기면 나머지를 끌어당겨 어중간하게 서지 않게 한다.`, ex);
    return blade(`${id}Spring`, jumperSpring(HEB_JUMPER[key], ...HEB_JUMPER_SPRING[key]), z, `${nameKo} 점퍼 스프링`,
      `${nameKo} 점퍼를 톱니 골로 눌러 붙이는 판스프링이다.`, [ex[0] + 2, ex[1] - 2, ex[2]]);
  };

  // ── 핑거 축: 날짜 핑거와 월말 폴 ─────────────────────────────────────────
  add('hebDayFinger', mesh(mergeSolids([
    plate([discLoop([0, 0], 0.95), hebDateFingerLoop()], bore, L.d2, L.d2),
    gear(T.finger, bore, CAL_LAYER.l2, L.d2, -FINGER_MOUNT, HEB_FINGER_MODULE),
  ]), mats.leverSteel), A.finger, L.d2, '히브리 날짜 핑거',
  '자정 캠과 1:1로 물려 함께 튕기는 축의 이송 핑거다. 자정에 100°를 돌며 30치 히브리 날짜 스타를 한 칸 민다. 히브리력은 일몰에 날짜가 바뀌지만 실물 시계 관행대로 자정에 넘긴다.',
  [14, 2, 16]);
  const beak = mesh(springPawl(HEB_PAWL, [hebBeakLoop(), hebPinArmLoop()], L.d4 + RING_THICKNESS / 2 - L.d3, HEB_THICKNESS), mats.springSteel);
  beak.position.set(HEB_PAWL.root[0], HEB_PAWL.root[1], 0);
  objects[HEB_IDS.monthEndBeak] = beak;
  const pawl = new THREE.Group();
  pawl.add(mesh(plate(hebPawlLoops(), bore, L.d3, L.d3), mats.leverSteel), beak);
  add('hebMonthEndPawl', pawl, A.finger, L.d3, '히브리 월말 폴',
    '날짜 핑거보다 26° 앞서 도는 탄성 폴이다. 월 길이 레버의 벽이 핀을 누르면 접힌 채 지나가고, 벽이 물러난 밤에는 펴져서 29일 달의 30일 칸을, 평년에는 아다르 1 칸까지 밀어 넘긴다.',
    [16, 3, 21]);

  // ── 날짜 스타와 월 핑거 ─────────────────────────────────────────────────
  add('hebDateStar', mesh(mergeSolids([
    star('date', dateBore),
    slabGeometry(loopShape(discLoop([0, 0], 1.4)), HALF - LAP, L.d3 - HALF + LAP - L.d2, { bore: dateBore }),
    plate([rimLoop(HEB_MONTH_END_TOOTH.base + 0.05), hebMonthEndLoop()], dateBore, L.d3, L.d2).rotateZ(HEB_MONTH_END_ANGLE),
  ]), mats.steelWheel), A.date, L.d2, '30치 히브리 날짜 스타',
  '히브리 캘린더 휠과 동축인 30날 스타다. 위에 겹친 원판의 이 하나가 29일에 월말 폴 앞에 와서, 29일 달에는 30일 칸을 건너뛰고 1일로 간다.',
  [20, 8, 30]);
  add('hebMonthFinger', mesh(plate([discLoop([0, 0], 1.4), hebMonthFingerLoop()], dateBore, L.d1, L.d1).rotateZ(HEB_MONTH_FINGER_ANGLE), mats.leverSteel),
    A.date, L.d1, '히브리 월 이송 핑거', '히브리 날짜 스타의 아버에 붙은 긴 핑거다. 날짜가 30일 자리에서 1일로 넘어가는 밤에 월 스타를 한 칸 민다.', [18, 6, 22]);

  // ── 월 스타와 짝 휠 ─────────────────────────────────────────────────────
  add('hebMonthStar', mesh(mergeSolids([
    star('month', bore), slabGeometry(loopShape(discLoop([0, 0], 1.2)), HALF - LAP, L.d2 - HALF + LAP - L.d1, { bore }), gear(T.month, bore, L.d2, L.d1),
  ]), mats.steelWheel), A.month, L.d1, '13칸 히브리 월 스타',
  '티슈레이부터 엘룰까지 13칸을 가진 월 스타다. 위에 붙은 20날 휠이 짝 휠을 돌려 해마다의 이송과 프로그램 링까지 끌고 간다.', [12, -4, 22]);
  add('hebTwinWheel', mesh(mergeSolids([
    gear(T.twin, bore, L.d2, L.d2, MOUNT.twin),
    plate([discLoop([0, 0], 0.95), hebYearFingerLoop('kippur')], bore, L.a3, L.d2).rotateZ(hebYearFingerAngle('kippur')),
    plate([discLoop([0, 0], 0.95), hebYearFingerLoop('golden')], bore, L.a4, L.d2).rotateZ(hebYearFingerAngle('golden')),
    tube(bore, 0.8, L.a3 - L.d2, L.d3 - L.d2),
    plate([rimLoop(ADAR_TOOTH.base + 0.05), adarLoop()], bore, L.d3, L.d2).rotateZ(ADAR_ANGLE),
  ]), mats.steelWheel), A.twin, L.d2, '히브리 짝 휠',
  '월 스타와 1:1로 물려 거꾸로 도는 휠이다. 한 해에 한 바퀴 돌며 밑의 핑거 둘이 골든 넘버와 욤 키푸르 스타를 한 번씩 밀고, 위의 이 하나는 평년의 아다르 1 칸을 폴에 내준다.',
  [16, -6, 20]);

  // ── 19년 프로그램 링 ────────────────────────────────────────────────────
  add('hebRingIdler', mesh(mergeSolids([
    gear(T.idler, goldenBore, L.d2, L.d2, MOUNT.idler), tube(goldenBore, 0.8, L.a4 + HALF + 0.02 - L.d2, 0),
  ]), mats.wheel), A.golden, L.d2, '히브리 링 이륜',
  '골든 넘버 아버 위에서 따로 도는 40날 이륜이다. 짝 휠의 회전을 링 감속 휠로 넘긴다.', [22, -12, 20]);
  add('hebRingPinion', mesh(mergeSolids([
    gear(T.reduction, bore, L.d2, L.d2, MOUNT.reduction), tube(bore, 0.8, 0, L.d5 - L.d2),
    createGearGeometry({
      module: HAND_MODULE, teeth: T.ringPinion, thickness: RING_THICKNESS, boreRadius: bore, boss: false,
    }).clone().rotateZ(RING_TOOTH_GAP).translate(0, 0, L.d5 - L.d2),
  ]), mats.pinion), A.reduction, L.d2, '히브리 링 감속 휠',
  '30날 휠과 21날 피니언이 한 몸인 감속 축이다. 피니언이 프로그램 링의 안쪽 266날을 돌려, 월 스타가 19바퀴 도는 동안 링이 한 바퀴 돈다.', [26, -16, 22]);
  add('hebProgramWheel', mesh(programRingGeometry(), mats.wheel), RING_CENTER, L.d5, '히브리 프로그램 링',
    '19년을 해마다 13칸, 모두 247칸으로 나눈 큰 링이다. 월 스타와 기어로 늘 물려 달마다 한 칸 돈다. 아래층 안쪽 테의 홈은 29일 달과 평년에 없는 아다르 1을, 바깥 테의 둔덕은 13달짜리 윤년을 새긴다. 창(5777~5795년)을 벗어나면 실물처럼 재조정이 필요하다.',
    [0, 0, 26]);
  const lengthLever = new THREE.Group();
  lengthLever.add(mesh(mergeSolids([
    plate(lengthLeverLoops(), STUD_BORE, L.d4, L.d4, RING_THICKNESS),
    plate(lengthSectorLoops(), STUD_BORE, LENGTH_SECTOR_Z, L.d4, HAND_WHEEL_THICKNESS),
    tube(STUD_BORE, SLEEVE_RADIUS, FRONT_PLATE_OUTER_Z + 0.02 - L.d4, LENGTH_SECTOR_Z - L.d4),
  ]), mats.leverSteel), roller(LENGTH_ROLLER.radius, LENGTH_ROLLER.arm, RING_THICKNESS));
  add('hebMonthLengthLever', lengthLever, LENGTH_LEVER_PIVOT, L.d4, '월 길이 레버',
    '프로그램 링의 안쪽 트랙을 루비 롤러로 읽는 레버다. 30일 달에는 반대쪽 끝의 둥근 벽이 월말 폴을 접어 두고, 홈을 만나면 벽이 물러나 폴을 놓아준다. 한 몸으로 붙은 부채꼴 이는 29와 30을 보이는 달 길이 디스크를 돌린다.', [26, -6, 24]);

  // ── 골든 넘버와 연도 카운터 ─────────────────────────────────────────────
  add('hebGoldenStar', mesh(mergeSolids([
    star('golden', goldenBore), tube(goldenBore, GOLDEN_TUBE, L.a1 - L.a4, 0), gear(T.golden, goldenBore, L.a1, L.a4, 0, HAND_MODULE),
  ]), mats.steelWheel), A.golden, L.a4, '19칸 골든 넘버 스타',
  '메토닉 19년 주기 안의 위치를 세는 19날 스타다. 로쉬 하샤나(티슈레이 1일)마다 짝 휠의 핑거가 한 칸 민다. 밑의 38날 휠은 연도 카운터를, 아버 끝의 휠은 3시 골든 넘버 바늘을 돌린다.',
  [28, 8, 18]);
  add('hebYearCounter', mesh(gear(
    T.year, STUD_BORE, L.a1, L.a1, meshedAngle(0, T.golden, T.year, direction(A.golden, A.year)), HAND_MODULE,
  ), mats.calendarDisc), A.year, L.a1, '히브리 연도 카운터',
  '골든 넘버 축의 38날 휠에 물려 로쉬 하샤나마다 36°씩 도는 20날 휠이다. 다이얼의 5786년 같은 숫자 표시는 이 카운터의 누적 회전에서 나온다.', [30, -12, 16]);

  // ── 욤 키푸르의 날짜 ────────────────────────────────────────────────────
  add('hebYomKippurCam', mesh(mergeSolids([
    star('kippur', KIPPUR_TUBE.inner), tube(KIPPUR_TUBE.inner, KIPPUR_TUBE.outer, L.a1 + HALF + 0.02 - L.a3, L.a4 - HALF - 0.02 - L.a3),
    camGeometry(kippurCamOutline(), HEB_THICKNESS, KIPPUR_TUBE.inner, 480).translate(0, 0, L.a2 - L.a3),
  ]), mats.polishedSteel), A.golden, L.a3, '욤 키푸르 캠',
  '골든 넘버 축을 감싼 관에서 따로 도는 19칸 스타와 캠이다. 해마다 헤슈반 1일에 한 칸 넘어가 다음 욤 키푸르가 9월·10월 며칠인지를 반지름으로 내놓는다. 히브리력 조정일(dechiyot) 편차도 이 반지름에 새겨져 있다.',
  [24, 2, 16]);
  const kippurLever = new THREE.Group();
  kippurLever.add(mesh(mergeSolids([
    plate(kippurLeverLoops(), STUD_BORE, L.a2, L.a2), tube(STUD_BORE, SLEEVE_RADIUS, FRONT_PLATE_OUTER_Z + 0.02 - L.a2, 0),
  ]), mats.leverSteel), roller(KIPPUR_FOLLOWER.rollerRadius, KIPPUR_FOLLOWER.armLength, HEB_THICKNESS));
  add('hebYomKippurLever', kippurLever, KIPPUR_LEVER_PIVOT, L.a2, '욤 키푸르 레버',
    '욤 키푸르 캠의 높낮이를 루비 롤러로 읽는 레버다. 반대쪽 부채꼴 이가 피니언을 돌려 6시 바늘을 그해의 날짜로 보낸다.', [16, -18, 14]);
  add('hebYomKippurPinion', mesh(mergeSolids([
    gear(KIPPUR_SECTOR.pinion, STUD_BORE, L.a2, L.a2, 0, HAND_MODULE), tube(STUD_BORE, SLEEVE_RADIUS - 0.03, FRONT_PLATE_OUTER_Z + 0.02 - L.a2, HALF),
  ]), mats.pinion), KIPPUR_PINION, L.a2, '욤 키푸르 피니언',
  '욤 키푸르 레버의 부채꼴에 물린 10날 피니언이다. 슬리브로 이어진 휠이 6시 바늘로 가는 기어 열을 돌린다.', [10, -20, 14]);

  // ── 12달·13달 ───────────────────────────────────────────────────────────
  const leapLever = new THREE.Group();
  leapLever.add(mesh(mergeSolids([
    plate(leapLeverLoops(), STUD_BORE, L.d4, L.d4, RING_THICKNESS),
    plate(leapSectorLoops(), STUD_BORE, LEAP_SECTOR_Z, L.d4, HAND_WHEEL_THICKNESS),
    tube(STUD_BORE, SLEEVE_RADIUS, FRONT_PLATE_OUTER_Z + 0.02 - L.d4, LEAP_SECTOR_Z - L.d4),
  ]), mats.leverSteel), roller(LEAP_FOLLOWER.rollerRadius, LEAP_FOLLOWER.armLength, RING_THICKNESS));
  leapLever.rotation.z = LEAP_LEVER_ANGLE.common;
  add('hebLeapLever', leapLever, LEAP_LEVER_PIVOT, L.d4, '히브리 윤년 레버',
    '루비 롤러로 프로그램 링의 바깥 테를 읽는 레버다. 한 몸으로 붙은 부채꼴 이가 바늘 관을 6배로 돌려 12와 13을 가리키게 한다.', [24, 10, 26]);

  const springs = {
    date: jumper('date', 'hebDateJumper', '히브리 날짜', '히브리 날짜 스타', [22, 14, 26]),
    month: jumper('month', 'hebMonthJumper', '히브리 월', '히브리 월 스타', [6, -10, 22]),
    golden: jumper('golden', 'hebGoldenJumper', '골든 넘버', '골든 넘버 스타', [32, -8, 18]),
    kippur: jumper('kippur', 'hebYomKippurJumper', '욤 키푸르', '욤 키푸르 스타', [14, -12, 17]),
    lengthLever: blade('hebMonthLengthLeverSpring', lengthLeverSpring(), L.d4, '월 길이 레버 스프링',
      '월 길이 레버의 팔을 밀어 롤러를 프로그램 링에 붙이는 판스프링이다. 홈을 만나면 이 힘이 벽을 물린다.', [28, -2, 24], RING_THICKNESS),
    kippurLever: blade('hebYomKippurLeverSpring', kippurLeverSpring(), L.a2, '욤 키푸르 레버 스프링',
      '욤 키푸르 레버의 팔을 떠받쳐 롤러를 캠에 붙이는 판스프링이다.', [18, -20, 14]),
    leapLever: blade('hebLeapLeverSpring', leapLeverSpring(), L.d4, '히브리 윤년 레버 스프링',
      '윤년 레버의 롤러를 프로그램 링에 붙여 두는 판스프링이다.', [26, 14, 26], RING_THICKNESS),
  };

  const levers = { hebMonthLengthLever: vec(LENGTH_LEVER_PIVOT) };
  const hardware: HardwareSpec[] = [
    // 핑거 축은 배럴 브릿지의 보석에서 앞 플레이트의 베어링 구멍을 지나 폴까지 올라간다.
    ...arborJewels({ hebDayFinger: vec(A.finger) }, L.d3 + HALF + 0.02, CAL_ARBOR_BOTTOM_Z)
      .map((s) => ({ ...s, top: 'plain' as const, bottom: { mount: 'barrelBridge' } })),
    // 날짜 축은 배럴 브릿지에서 플레이트를 지나 올라온 아버(hebrewWheel)와 하나로 합쳐지고, 다이얼 밑 끝에 히브리 캘린더 휠을 싣는다.
    { kind: 'arbor', owner: 'hebDateStar', x: A.date[0], y: A.date[1], zTop: DATE_ARBOR_TOP_Z, zBottom: FRONT_PLATE_OUTER_Z, r: 1.0, top: 'plain' },
    // 월·짝·감속 축은 앞 플레이트의 보석과 구멍이, 골든 넘버 축은 구멍이 잡는다. 골든 넘버 아버는 다이얼 밑까지 뻗어 바늘로 가는 휠을 싣는다.
    ...overhungArbors({ hebMonthStar: vec(A.month) }, 'frontPlate', FRONT_PLATE_INNER_Z, L.d2 + HALF + 0.02, 1.0),
    ...overhungArbors({ hebTwinWheel: vec(A.twin) }, 'frontPlate', FRONT_PLATE_INNER_Z, L.d3 + HALF, 1.0),
    ...overhungArbors({ hebRingPinion: vec(A.reduction) }, 'frontPlate', FRONT_PLATE_INNER_Z, L.d5 + RING_THICKNESS / 2 + 0.02, 1.0),
    ...['hebGoldenStar', 'handGoldenTrain'].map((owner): HardwareSpec => ({
      kind: 'arbor', owner, ...vec(A.golden), zTop: GOLDEN_ARBOR_TOP_Z, zBottom: FRONT_PLATE_INNER_Z + 0.1, r: GOLDEN_ARBOR, top: 'plain', bottom: 'plain',
    })),
    ...stopWashers({ hebRingIdler: vec(A.golden) }, L.d2 + HALF + 0.01, goldenBore - ARBOR_FIT_CLEARANCE),
    // 연도 카운터는 짧은 스터드에서 돌고, 바로 위의 욤 키푸르 캠이 덮어 빠지지 않는다.
    ...studAxles({ hebYearCounter: vec(A.year) }, FRONT_PLATE_OUTER_Z, L.a1 + HALF + 0.03, DIAL_STUD_RADIUS, false),
    // 레버 셋은 슬리브로 스터드를 감싸고 돌고, 끝의 와셔가 빠지지 않게 막는다. 욤 키푸르 피니언의 스터드는 바늘로 가는 첫 휠도 함께 싣는다.
    ...studAxles(levers, FRONT_PLATE_OUTER_Z, LENGTH_SECTOR_Z + HAND_WHEEL_THICKNESS / 2 + 0.11, DIAL_STUD_RADIUS, false),
    ...stopWashers(levers, LENGTH_SECTOR_Z + HAND_WHEEL_THICKNESS / 2 + 0.01),
    ...studAxles({ hebYomKippurLever: vec(KIPPUR_LEVER_PIVOT) }, FRONT_PLATE_OUTER_Z, L.a2 + HALF + 0.11, DIAL_STUD_RADIUS, false),
    ...stopWashers({ hebYomKippurLever: vec(KIPPUR_LEVER_PIVOT) }, L.a2 + HALF + 0.01),
    ...studAxles({ hebYomKippurPinion: vec(KIPPUR_PINION) }, FRONT_PLATE_OUTER_Z, KIPPUR_STUD_TOP_Z, DIAL_STUD_RADIUS, false),
    ...studAxles({ hebLeapLever: vec(LEAP_LEVER_PIVOT) }, FRONT_PLATE_OUTER_Z, LEAP_SECTOR_Z + HAND_WHEEL_THICKNESS / 2 + 0.11, DIAL_STUD_RADIUS, false),
    ...stopWashers({ hebLeapLever: vec(LEAP_LEVER_PIVOT) }, LEAP_SECTOR_Z + HAND_WHEEL_THICKNESS / 2 + 0.01),
    // 점퍼 넷은 앞 플레이트에 세운 피벗 기둥에 나사로 걸고, 스프링 고정단의 핀도 같은 판에 박는다.
    ...studScrews(parts, ['hebDateJumper', 'hebMonthJumper', 'hebGoldenJumper', 'hebYomKippurJumper'], HALF, FRONT_PLATE_OUTER_Z),
    ...springPins(
      parts, ['hebDateJumperSpring', 'hebMonthJumperSpring', 'hebGoldenJumperSpring', 'hebYomKippurJumperSpring', 'hebYomKippurLeverSpring'],
      HALF, FRONT_PLATE_OUTER_Z,
    ),
    ...springPins(parts, ['hebMonthLengthLeverSpring', 'hebLeapLeverSpring'], RING_THICKNESS / 2, FRONT_PLATE_OUTER_Z),
    // 프로그램 링: 플레이트에 세운 스터드 셋에 안내 롤러와, 링을 위아래에서 붙드는 플랜지를 끼운다.
    ...RING_GUIDE_DEG.flatMap((deg): HardwareSpec[] => {
      const G = RING_GUIDE;
      const [x, y] = polar(RING_OUTER + G.roller + G.gap, (deg * Math.PI) / 180, RING_CENTER);
      const bottom = L.d4 - RING_THICKNESS / 2;
      const at = { owner: 'hebProgramWheel', x, y, rInner: G.stud + 0.02 };
      return [
        { kind: 'stud', owner: 'hebProgramWheel', x, y, z: FRONT_PLATE_OUTER_Z, r: G.stud, height: bottom + 2 * RING_THICKNESS + 0.12 - FRONT_PLATE_OUTER_Z },
        { kind: 'washer', ...at, z: bottom - 0.1, rOuter: G.flange, thickness: 0.085 },
        { kind: 'washer', ...at, z: bottom, rOuter: G.roller, thickness: 2 * RING_THICKNESS },
        { kind: 'washer', ...at, z: bottom + 2 * RING_THICKNESS + 0.015, rOuter: G.flange, thickness: 0.085 },
      ];
    }),
  ];

  return { group, parts, objects, springs, hardware };
}

const vec = ([x, y]: Pt): { x: number; y: number } => ({ x, y });

/** 프로그램 링: 아래층에 두 트랙이, 위층에 감속 축이 돌리는 안쪽 이와 안내 롤러가 닿는 둥근 바깥 테가 있다. 원점은 위층의 가운데다. */
function programRingGeometry(): THREE.BufferGeometry {
  const half = RING_THICKNESS / 2;
  const rim = detailSteps(240, 120);
  const toothed = loopShape(Array.from({ length: rim }, (_, i) => polar(RING_OUTER, (i / rim) * TWO_PI)));
  const c = Math.cos(RING_TOOTH_GAP);
  const s = Math.sin(RING_TOOTH_GAP);
  toothed.holes.push(new THREE.Path(
    innerToothOutline(T.ring).map(({ x, y }) => new THREE.Vector2(x * c - y * s, x * s + y * c)),
  ));
  const outline = leapTrackOutline();
  // 해가 바뀌는 칸에서만 촘촘히 나눈다.
  const phis = Array.from({ length: RING_SLOTS }, (_, k) => {
    const n = Math.abs(((k + 3) % 13) - 3) <= 6 ? 6 : 1;
    return Array.from({ length: n }, (__, i) => (k + i / n) * ringPitch);
  }).flat();
  const tracks = loopShape(phis.map((phi) => polar(outline(phi), phi)));
  tracks.holes.push(new THREE.Path(Array.from({ length: RING_SLOTS }, (_, k) => ringSlotOutline(k).slice(0, -1)).flat()
    .map(([a, r]) => new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)))));
  return mergeSolids([slabGeometry(toothed, -half, half, { chamfer: 0 }), slabGeometry(tracks, -3 * half, -half + LAP, { chamfer: 0 })]);
}

// ────────────────────────────────────────────────────────────────────────────
// 4. 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 기존 히브리 표시 휠. 날짜 스타와 동축으로 묶는다. */
export interface HebrewDiscs {
  hebrewWheel: THREE.Object3D;
}

/** 연도 카운터 한 칸의 각도(rad). */
export const YEAR_STEP_ANGLE = (TWO_PI / HEBREW_CYCLE_YEARS) * (HEB_TEETH.golden / HEB_TEETH.year);

/**
 * 히브리력 기구를 그래프에 배선한다. 퍼페추얼 캘린더의 자정 캠이 핑거 축을 튕기면, 스타들은 핑거와 폴이 이를 미는 만큼 넘어가고 링까지 기어로
 * 따라 돈다. 지난 날수는 같은 24시간 휠이 센다.
 */
export function registerHebrewCalendar(graph: MechanismGraph, handle: HebrewCalendarHandle, discs: HebrewDiscs): void {
  const ids = HEB_IDS;
  const O = handle.objects;
  const coaxial = (id: string, driverId: string, object: THREE.Object3D, keying = 0): void => {
    graph.add(new GearNode({ id, driverId, driverTeeth: 1, teeth: 1, coaxial: true, keying, object }));
  };
  /** 물린 휠. 위상은 형상을 돌려 끼워 맞췄으므로 각은 잇수 비만큼 거꾸로 돈다. */
  const geared = (id: string, driverId: string, driverTeeth: number, teeth: number, theta: number): void => {
    graph.add(new GearNode({ id, driverId, driverTeeth, teeth, theta, keying: -meshedAngle(0, driverTeeth, teeth, theta), object: O[id] }));
  };
  const follow = (id: string, inputs: string[], solve: (...inputs: number[]) => number): void => {
    graph.add(new SolvedLeverNode(id, inputs, O[id], solve));
  };
  const spring = (leverId: string, leverRest: number, object: THREE.Mesh): void => {
    graph.add(new LeverSpringNode({ id: `${leverId}Spring`, leverId, leverRest, object, gain: object.userData.leverGain }));
  };
  const dayAt = (angle: number): number => Math.floor(dayWheelDriveMs(angle, CAL_DAY_CLOCK) / MS_PER_DAY);
  const starNode = (
    key: Exclude<HebStar, 'month'>, driverId: string, phase: (driverAngle: number, day: number) => number, table: (day: number, advance: number) => readonly number[],
  ): void => {
    const id = ids[`${key}Star`];
    graph.add(new IndexStarNode({
      id, driverId, clockId: CAL_DAY_CLOCK.id, dayAt, star: HEB_STAR[key], spin: HEB_SPIN[key], count: STAR_COUNT[key], phase, table, object: O[id],
    }));
  };
  const jumper = (key: HebStar): void => {
    const id = ids[`${key}Jumper`];
    graph.add(new StarJumperNode(id, ids[`${key}Star`], HEB_JUMPER[key], O[id]));
    spring(id, 0, handle.springs[key]);
  };

  // ── 핑거 축과 날짜 스타 ─────────────────────────────────────────────────
  graph.add(new GearNode({
    id: ids.dayFinger, driverId: CAL_IDS.midnightCam, driverTeeth: T.finger, teeth: T.finger, theta: direction(A.date, A.finger), keying: FINGER_MOUNT,
    object: O[ids.dayFinger],
  }));
  starNode('date', ids.dayFinger, hebFlickPhase, (_, advance) => (advance === 1 ? hebDateTable(1, 15) : hebDateTable(advance)));
  jumper('date');
  coaxial(ids.dateDisc, ids.dateStar, discs.hebrewWheel);
  coaxial(ids.monthFinger, ids.dateStar, O[ids.monthFinger]);

  // ── 월 스타에서 프로그램 링까지 ─────────────────────────────────────────
  graph.add(new MonthStarNode(O[ids.monthStar]));
  jumper('month');
  geared(ids.twinWheel, ids.monthStar, T.month, T.twin, toTwin);
  geared(ids.ringIdler, ids.twinWheel, T.twin, T.idler, toIdler);
  geared(ids.ringPinion, ids.ringIdler, T.idler, T.reduction, toReduction);
  follow(ids.programWheel, [ids.ringPinion], (pinion) => (pinion * T.ringPinion) / T.ring);
  follow(ids.lengthLever, [ids.programWheel], (ring) => lengthLeverAt(-ring / ringPitch));
  spring(ids.lengthLever, LEVER_OPEN, handle.springs.lengthLever);
  follow(ids.leapLever, [ids.programWheel], leapLeverAt);
  spring(ids.leapLever, LEAP_LEVER_ANGLE.common, handle.springs.leapLever);
  coaxial(ids.monthEndPawl, ids.dayFinger, O[ids.monthEndPawl], HEB_PAWL_LEAD);
  follow(ids.monthEndBeak, [ids.monthEndPawl, ids.lengthLever], hebPawlFold);

  // ── 해마다 한 칸: 골든 넘버와 욤 키푸르 ─────────────────────────────────
  const twinPhase = (angle: number, day: number): number => -angle / hebMonthPitch - STAR_COUNT.month(day);
  starNode('golden', ids.twinWheel, twinPhase, () => hebYearTable('golden'));
  jumper('golden');
  geared(ids.yearCounter, ids.goldenStar, T.golden, T.year, direction(A.golden, A.year));
  starNode('kippur', ids.twinWheel, twinPhase, () => hebYearTable('kippur'));
  jumper('kippur');
  follow(ids.kippurLever, [ids.kippurStar], (cam) => followerAngle(kippurCamProfile, KIPPUR_FOLLOWER, cam));
  spring(ids.kippurLever, KIPPUR_LEVER_REST, handle.springs.kippurLever);
  graph.add(new GearNode({
    id: ids.kippurPinion, driverId: ids.kippurLever, driverTeeth: KIPPUR_SECTOR.teeth, teeth: KIPPUR_SECTOR.pinion,
    theta: direction(KIPPUR_LEVER_PIVOT, KIPPUR_PINION), object: O[ids.kippurPinion],
  }));
}

/** 히브리력만 시험대에 올린 그래프(쇼케이스·테스트용). 구동 시간은 캘린더 구동 밀리초(로컬 벽시계)다. */
export function buildHebrewCalendarGraph(handle: HebrewCalendarHandle, discs: HebrewDiscs): MechanismGraph {
  const graph = new MechanismGraph()
    .add(new SourceNode({ id: CAL_DAY_CLOCK.id, turnsPerHour: rational(-1, 24), phase: CAL_DAY_CLOCK.zero }))
    .add(new MidnightCamNode(new THREE.Group()));
  registerHebrewCalendar(graph, handle, discs);
  return graph;
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 다이얼이 읽는 기구 출력
// ────────────────────────────────────────────────────────────────────────────

/** 기구 각도에서만 유도한 히브리력 표시값. */
export interface HebrewReadout {
  /** 1~30. 날짜 스타 각도. */
  day: number;
  /** 0~12. 월 스타 각도. */
  monthStep: number;
  monthName: string;
  monthNameKo: string;
  /** 연도 카운터 누적 회전. */
  year: number;
  /** 1~19. 골든 넘버 스타 각도. */
  goldenNumber: number;
  /** 윤년 레버가 13달 자세에 있는지. */
  isLeapYear: boolean;
  monthsInYear: 12 | 13;
  /** 29/30. 월 길이 레버 각도. */
  monthLength: 29 | 30;
  /** 욤 키푸르의 날짜(9월 1일이 1, 10월 1일이 31). 욤 키푸르 레버 각도. */
  kippurDay: number;
  /** 프로그램 링의 칸(0~246). */
  programSlot: number;
  /**
   * 19년 프로그램 링의 창을 벗어났는지. 기구는 이를 알 수 없으므로(모듈로로 계속 읽는다)
   * 구동 시각의 일련번호에서 판정해 넘긴다 — P4의 연도 창과 같은 예외다.
   */
  outOfWindow: boolean;
}

/** 그래프 출력(스타·레버 각도)에서 다이얼 표시값을 되읽는다. hebrewInfo를 거치지 않는다. */
export function readHebrew(out: ReadonlyMap<string, number>, driveDayIndex: number): HebrewReadout {
  const angle = (id: string): number => {
    const v = out.get(id);
    if (v === undefined) throw new Error(`hebrewCalendar: 그래프 출력에 '${id}'가 없다`);
    return v;
  };
  const step = (key: HebStar): number => readStarStep(-HEB_SPIN[key] * angle(HEB_IDS[`${key}Star`]), HEB_STAR[key].teeth);
  const nearer = (id: string, a: number, b: number): boolean => Math.abs(angle(id) - a) < Math.abs(angle(id) - b);
  const monthStep = step('month');
  const isLeapYear = nearer(HEB_IDS.leapLever, LEAP_LEVER_ANGLE.leap, LEAP_LEVER_ANGLE.common);
  const monthName = monthNameAt(monthStep, isLeapYear);
  return {
    day: step('date') + 1,
    monthStep,
    monthName,
    monthNameKo: MONTH_NAME_KO[monthName] ?? monthName,
    year: HEBREW_WINDOW_START_YEAR + Math.round(-angle(HEB_IDS.yearCounter) / YEAR_STEP_ANGLE),
    goldenNumber: step('golden') + 1,
    isLeapYear,
    monthsInYear: isLeapYear ? 13 : 12,
    monthLength: nearer(HEB_IDS.lengthLever, LEVER_OPEN, LEVER_SHUT) ? 29 : 30,
    kippurDay: kippurDayFromLever(angle(HEB_IDS.kippurLever)),
    programSlot: readStarStep(angle(HEB_IDS.programWheel), RING_SLOTS),
    outOfWindow: driveDayIndex < HEBREW_WINDOW_START_DAY || driveDayIndex > HEBREW_WINDOW_END_DAY,
  };
}

/** 초기값(그래프가 아직 한 번도 평가되지 않았을 때). */
export function initialHebrewReadout(): HebrewReadout {
  return {
    day: 1,
    monthStep: 0,
    monthName: 'Tishri',
    monthNameKo: '티슈레이',
    year: HEBREW_WINDOW_START_YEAR,
    goldenNumber: 1,
    isLeapYear: false,
    monthsInYear: 12,
    monthLength: 30,
    kippurDay: YOM_KIPPUR_DAYS[0],
    programSlot: 0,
    outOfWindow: false,
  };
}
