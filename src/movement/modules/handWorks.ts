// 기구 축의 회전을 다이얼 피벗의 바늘 관까지 나르는 가는 기어 열(핸드 웍스)과 관·받침 축을 만드는 모듈
import * as THREE from 'three';
import type { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import { SolidBuilder, pushRevolved, ringSteps } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { ARBOR_BODY_RATIO } from '../../geometry/hardware';
import { handWheelGeometry, midZ, tube, HAND_MODULE, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, STUD_BORE } from '../../geometry/handWheel';
import {
  BACK_LAYOUT, DISC_SEAT, FRONT_LAYOUT, DIAL_THICKNESS, DIAL_Z, HAND_PIN_RADIUS, MOON_DISC, STAR_CHART, STAR_SUN, WORLD_ROSE, computeHandStacks, handPipe,
} from '../../dials/dialLayout';
import { DISPLAY_DISCS } from '../../dials/displayDiscs';
import { MechanismGraph, GearNode, SlipNode } from '../graph';
import type { PartEntry } from '../assembly';
import { ALARM_IDS, ALARM_POS } from './alarm';
import { SOUND_RACK } from './alarmDrum';
import { ALARM_DRUM_IDS } from './alarmPlan';
import { ALARM_ON_SHAFT, ONOFF_TEETH } from './alarmSwitch';
import { ALARM_SETTING_IDS, ALARM_SETTING_POS, ALARM_SETTING_SLOTS, ALARM_SETTING_TEETH } from './alarmSetting';
import { ASTRO_BRIDGE_FACE_Z, ASTRO_IDS, ASTRO_JEWEL_RADIUS, ASTRO_POS } from './astro';
import { CHRONO_IDS, CHRONO_POS, START_COLUMN_NODE } from './chronograph';
import { CHRONO_STATE, COLUMN_WHEEL_POS } from './chronoLayout';
import { EQUATION_IDS } from './equation';
import { HEB_IDS, RING_TOOTH_GAP } from './hebrewCalendar';
import { LENGTH_DISC, LENGTH_LEVER_PIVOT, LENGTH_SECTOR } from './hebrewGate';
import { GOLDEN_ARBOR, GOLDEN_HAND_TEETH, HEB_AXIS, HEB_LAYER, HEB_TEETH, MONTH_DISC, RING_CENTER } from './hebrewLayout';
import { KIPPUR_PINION, KIPPUR_PINION_TOP_Z, LEAP_LEVER_PIVOT, LEAP_SECTOR } from './hebrewYears';
import { MOTION_WORKS_IDS } from './motionWorks';
import { CAL_THICKNESS } from './calendarLayout';
import { CAL_IDS, CAL_POS, DATE_SNAIL_Z } from './perpetualCalendar';
import { polar, type Pt } from './planarContact';
import { PR_IDS, RESERVE_SETS } from './powerReserve';
import { RING_Z, SELECTOR_IDS, SILENCE_RACK } from './selectorLayout';
import { SON_JEWEL_RADIUS, SON_POS } from './sonnerie';
import {
  arborBore, stopWashers, BRIDGE_FACES, BACK_PLATE_INNER_Z, BACK_PLATE_OUTER_Z, FRONT_PLATE_INNER_Z, FRONT_PLATE_OUTER_Z,
  CENTER_ARBOR_RADIUS, DIAL_STUD_RADIUS, type HardwareSpec,
} from './hardware';

/** 축이 서는(또는 매달리는) 판 면과 그 면에서 뻗는 방향. */
export const SEATS = {
  front: { face: FRONT_PLATE_OUTER_Z, dir: 1 },
  frontInner: { face: FRONT_PLATE_INNER_Z, dir: -1 },
  backInner: { face: BACK_PLATE_INNER_Z, dir: 1 },
  backOuter: { face: BACK_PLATE_OUTER_Z, dir: -1 },
  chronoWheelBridge: { face: BRIDGE_FACES.chronoWheelBridge[1], dir: 1 },
  chronoBridge: { face: BRIDGE_FACES.chronoBridge[0], dir: -1 },
  chronoBridgeTop: { face: BRIDGE_FACES.chronoBridge[1], dir: 1 },
  strikingBridge: { face: BRIDGE_FACES.strikingBridge[1], dir: 1 },
  alarmTrainBridge: { face: BRIDGE_FACES.alarmTrainBridge[1], dir: 1 },
  astro: { face: ASTRO_BRIDGE_FACE_Z, dir: -1 },
  cock: { face: BRIDGE_FACES.handCock[1], dir: 1 },
} as const;
type Seat = keyof typeof SEATS;

/** 휠 한 장: [잇수, 층의 아래 z]. */
type Wheel = readonly [teeth: number, z: number];

/** 고정 스터드에서 도는 아이들러. wheels[0]이 앞 축의 휠에, wheels[1](없으면 [0])이 다음 축의 휠에 물리고, 그 뒤의 휠은 다른 줄이 받아 간다. */
interface Axle {
  x: number; y: number;
  seat: Seat;
  wheels: readonly Wheel[];
  /** 이웃 부품이 가까워 슬리브를 두르지 못하는 축. 휠은 스터드의 칼라 위에서 돈다. */
  bare?: true;
  /** 여러 줄이 스터드 하나를 층층이 나눠 쓸 때 맨 아래·가운데·맨 위 가운데 어디서 도는지. */
  shared?: 'lower' | 'middle' | 'upper';
}

/** 바늘이나 다이얼 디스크를 싣는 관. */
export type PipeKey =
  | 'hour' | 'minute' | 'seconds' | 'alarmHour' | 'alarmMinute' | 'moonAge' | 'goldenNumber' | 'hebrewDate' | 'yomKippur'
  | 'chronoHour' | 'chronoMinute' | 'chronoSeconds' | 'splitSeconds' | 'worldDisc' | 'moonDisc'
  | 'annual' | 'starDisc' | 'starSun' | 'siderealHour' | 'siderealMinute' | 'weekday' | 'month' | 'isoWeek'
  | 'equation' | 'sunrise' | 'sunset' | 'gregorianDate' | 'secondZoneHour' | 'secondZoneMinute'
  | 'movementReserve' | 'strikingReserve' | 'alarmReserve' | 'sonnerieMode' | 'alarmOn' | 'monthsInYear'
  | 'hebrewMonth' | 'hebrewWeekday' | 'hebrewLength' | 'alarmEmpty' | 'alarmSound' | 'nightSilence'
  | 'year' | 'dayLength' | 'secondZoneDay' | 'chronoState' | 'secondCity';

/** 관통축의 자리. foot이 있으면 뒤 플레이트까지 가지 않고 그 브릿지의 구멍에 발을 딛고, hung이면 앞 플레이트의 구멍 하나에 매달린다. */
interface HandShaft { x: number; y: number; foot?: keyof typeof BRIDGE_FACES; hung?: true }

/** 구동 축에서 끝 축까지 한 줄로 물린 기어 열. */
interface Run {
  key: string;
  /** 구동 축의 그래프 노드. */
  driver: string;
  from: {
    x: number; y: number; wheel: Wheel;
    /** 구동 축에 새로 끼우는 휠의 보어. 없으면 이미 그 축에 있는 휠을 쓴다. */
    bore?: number;
    /** 구동 축이 고정 스터드일 때 구동 부품과 이 휠을 한 몸으로 잇는 슬리브의 구동 부품 쪽 끝 z. */
    sleeveFrom?: number;
    /** 구동 부품을 받치는 나사의 머리 둘레로 슬리브를 내려 그 밑에 휠을 매달 때 슬리브의 바깥 반지름. */
    sleeveOuter?: number;
    /** 구동 휠이 안쪽에 이를 낸 링이면, 링의 각이 0일 때 이 골 하나가 선 방위(rad). */
    innerGap?: number;
  };
  idlers: readonly Axle[];
  to: HandShaft & { wheel: Wheel };
  /** 끝 휠이 싣는 관. 없으면 끝 휠은 관통축에 박힌다. */
  pipe?: PipeKey;
  /** 관통축의 다이얼 쪽 끝에 바로 박혀 디스크를 싣는 관. */
  tip?: PipeKey;
}

/** 부품(PartEntry) 하나가 되는 기어 열 묶음. */
interface Train {
  id: string;
  nameKo: string;
  description: string;
  groupId: PartEntry['groupId'];
  explode: [number, number, number];
  runs: readonly Run[];
}

const axle = (x: number, y: number, seat: Seat, ...wheels: Wheel[]): Axle => ({ x, y, seat, wheels });
const at = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
/** 안쪽 이의 링(가운데가 원점)에 물린 피니언의 자리. */
const inRack = ({ teeth, pinion, azimuth }: { teeth: number; pinion: number; azimuth: number }): { x: number; y: number } => (
  at(polar(((teeth - pinion) * HAND_MODULE) / 2, azimuth)));
const onShaft = (key: string): string => `handShaft:${key}`;

/** 달리는 도중 손으로 미끄러뜨린 각이 들어 있는 ctx.state 키. 관과 끝 휠 사이의 마찰 결합이 이만큼 어긋난다. */
export const WORLD_SLIP_KEY = 'handWorldSlip';
export const SIDEREAL_SLIP_KEY = 'handSiderealSlip';
export const SIDEREAL_MINUTE_SLIP_KEY = 'handSiderealMinuteSlip';
export const STAR_SLIP_KEY = 'handStarSlip';
export const SUN_SLIP_KEY = 'handSunSlip';
export const SECOND_ZONE_SLIP_KEY = 'handSecondZoneSlip';
const SLIPS: Partial<Record<PipeKey, string>> = {
  worldDisc: WORLD_SLIP_KEY, starDisc: STAR_SLIP_KEY, starSun: SUN_SLIP_KEY, siderealHour: SIDEREAL_SLIP_KEY, siderealMinute: SIDEREAL_MINUTE_SLIP_KEY,
  secondZoneHour: SECOND_ZONE_SLIP_KEY,
};

/** 앞 플레이트와 뒤 플레이트(또는 발 브릿지)를 꿰는 관통축의 자리. 판의 베어링 구멍도 이 자리에 뚫는다. */
export const HAND_SHAFTS = {
  weekday: { x: 29.6, y: 18.3 }, date: { x: -18.6, y: -29.2 }, month: { x: -34.3, y: 3.4 }, week: { x: -32.7, y: 11.8 },
  chronoHour: { x: 26, y: 23 }, split: { x: -29.9084, y: 16.6503 }, chronoSeconds: { x: -22, y: 26.9 }, chronoMinute: { x: -9.6, y: 33.4 },
  movementReserve: { x: 20.9819, y: 24.2009, foot: 'chronoBridge' }, strikingReserve: { x: -20.6523, y: -21.569, foot: 'strikingBridge' },
  alarmSetting: { x: 2, y: 20, foot: 'barrelBridge' }, alarmReserve: { x: 19.7413, y: -19.4016, foot: 'alarmTrainBridge' }, alarmOn: { x: ALARM_ON_SHAFT[0], y: ALARM_ON_SHAFT[1], foot: 'alarmTrainBridge' },
  chronoState: { x: CHRONO_STATE.shaft[0], y: CHRONO_STATE.shaft[1], foot: 'chronoBridge' },
  alarmSound: inRack(SOUND_RACK), nightSilence: { ...inRack(SILENCE_RACK), hung: true },
} as const satisfies Record<string, HandShaft>;
/**
 * 4번 휠에서 초침을 끌어내는 6날 피니언의 축. 축이 한 달에 한 번 도는 월 이송 핑거(가운데에서 9.42)의 밖에 서야 하고, 피니언은
 * 투르비용 고정 휠의 비스듬한 이를 비켜 4번 휠 두께의 앞쪽 절반만 문다.
 */
export const SECONDS_ARBOR = { x: -1.7723, y: -9.8361, teeth: 6, module: 0.85, z: 4.73, thickness: 0.44 } as const;

const SECONDS_PINION_NODE = 'handSecondsPinion';

const PLATE_ARBOR_BORE = arborBore();
const ASTRO_BORE = arborBore({ r: ASTRO_JEWEL_RADIUS });

/**
 * 기어 열 표. 축 자리와 잇수는 전 부품의 복셀 지도 위에서 찾은 값이다(이웃 부품과 0.15 이상 떨어지고, 축이 판에 바로 서거나 매달린다).
 * 끝 바늘은 구동 축과 회전수가 같거나(1:1) 표시에 필요한 비로만 다르고, 물림 수의 짝홀이 바늘의 도는 방향을 정한다.
 */
export const TRAINS: readonly Train[] = [
  {
    id: 'handHourTrain', nameKo: '시침 전달 열', groupId: 'A', explode: [6, 10, 26],
    description: '24시간에 3.2회전하는 캘린더 전달 아버에서 갈라져 12시 시침의 관까지 가는 기어 열이다. 아이들러 여섯을 지나 하루 두 바퀴로 맞춘다.',
    runs: [{
      key: 'hour', driver: CAL_IDS.transfer, from: { x: 12.48, y: 3.64, wheel: [15, 16.9], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(11.5918, 10.4624, 'front', [71, 16.9]),
        axle(11.1975, 18.6129, 'front', [31, 16.9]),
        axle(9.8851, 22.4761, 'front', [20, 16.9], [20, 15]),
        axle(7.4105, 23.7861, 'front', [15, 15]),
        axle(5.0555, 23.3236, 'front', [15, 15]),
        axle(3.4055, 25.486, 'front', [19, 15]),
      ],
      to: { x: 0, y: 25, wheel: [24, 15] }, pipe: 'hour',
    }],
  },
  {
    id: 'handWorldTrain', nameKo: '세계시 전달 열', groupId: 'A', explode: [4, -4, 25],
    description: '캘린더 전달 아버에서 중앙 세계시 디스크의 관까지 하루 한 바퀴를 나르는 기어 열이다. 끝 휠과 관은 마찰로 물려, 오너 도시를 바꾸면 디스크는 UTC에 남고 휠만 미끄러진다.',
    runs: [{
      key: 'world', driver: CAL_IDS.transfer, from: { x: 12.48, y: 3.64, wheel: [15, 17.1], bore: PLATE_ARBOR_BORE },
      idlers: [{ ...axle(9.4112, -2.8732, 'front', [75, 17.1]), shared: 'lower' }],
      to: { x: 0, y: 0, wheel: [48, 17.1] }, pipe: 'worldDisc',
    }],
  },
  {
    id: 'handSecondsTrain', nameKo: '초침 전달 열', groupId: 'A', explode: [-2, -12, 24],
    description: '4번 휠이 투르비용 피니언과 나란히 돌리는 6날 피니언의 축이 앞 플레이트까지 올라와, 1분 한 바퀴를 6시 스몰 세컨드의 관으로 넘기는 기어 열이다.',
    runs: [{
      key: 'seconds', driver: SECONDS_PINION_NODE, from: { x: SECONDS_ARBOR.x, y: SECONDS_ARBOR.y, wheel: [15, 16.6], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(-1.3207, -14.1324, 'front', [39, 16.6]),
        axle(-5.0199, -19.55, 'front', [43, 16.6]),
      ],
      to: { x: 0, y: -20, wheel: [20, 16.6] }, pipe: 'seconds',
    }],
  },
  {
    id: 'handAlarmTrain', nameKo: '알람 설정 바늘 전달 열', groupId: 'H', explode: [2, 14, 27],
    description: '알람 차동의 링이 돈 각을 관통축으로 다이얼까지 올려 12시 알람 시 바늘을 돌리고, 거기서 12배로 증속해 알람 분 바늘을 돌리는 기어 열이다. 크라운으로 맞춘 시각을 두 바늘이 그대로 읽어 준다.',
    runs: [
      {
        key: 'alarmSetting', driver: ALARM_SETTING_IDS.ring,
        from: { x: ALARM_SETTING_POS.cam[0], y: ALARM_SETTING_POS.cam[1], wheel: [ALARM_SETTING_TEETH.ring, ALARM_SETTING_SLOTS.ring] },
        idlers: [
          axle(22.1445, 1.5948, 'frontInner', [46, 12.2]),
          axle(21.546, 8.2881, 'frontInner', [38, 12.2]),
          axle(18.8583, 13.5628, 'frontInner', [36, 12.2]),
          axle(15.7491, 17.8303, 'frontInner', [30, 12.2]),
          axle(8.7843, 18.8565, 'frontInner', [58, 12.2]),
        ],
        to: { ...HAND_SHAFTS.alarmSetting, wheel: [28, 12.2] },
      },
      {
        key: 'alarmHour', driver: onShaft('alarmSetting'), from: { ...HAND_SHAFTS.alarmSetting, wheel: [30, 15.1], bore: PLATE_ARBOR_BORE },
        idlers: [
          axle(-1.5195, 19.9434, 'front', [14, 15.1], [21, 15.4]),
        ],
        to: { x: 0, y: 25, wheel: [45, 15.4] }, pipe: 'alarmHour',
      },
      {
        key: 'alarmMinute', driver: 'handPipe:alarmHour', from: { x: 0, y: 25, wheel: [45, 15.4] },
        idlers: [axle(2.4, 29.1569, 'front', [15, 15.4], [48, 15.7])],
        to: { x: 0, y: 25, wheel: [12, 15.7] }, pipe: 'alarmMinute',
      },
    ],
  },
  {
    id: 'handMoonTrain', nameKo: '문페이즈 전달 열', groupId: 'D', explode: [-12, 12, 26],
    description: '뒷면 천문 층에서 올라온 문 전달 아버의 회전을 12시로 나르는 기어 열이다. 끝에서 둘로 갈라져 59일 한 바퀴의 문 디스크와 29.5일 한 바퀴의 월령 바늘을 함께 돌린다.',
    runs: [
      {
        key: 'moon', driver: ASTRO_IDS.moonArbor, from: { x: -27, y: 0, wheel: [23, 15], bore: PLATE_ARBOR_BORE },
        idlers: [
          axle(-25.6543, 8.6155, 'front', [86, 15]),
          axle(-17.2315, 16.4748, 'front', [58, 15]),
          axle(-13.6302, 21.9578, 'front', [24, 15]),
          axle(-8.3534, 22.1422, 'front', [42, 15]),
          axle(-4.8, 25, 'front', [15, 15], [30, 17.1], [20, 17.3]),
        ],
        to: { x: 0, y: 25, wheel: [30, 17.1] }, pipe: 'moonAge',
      },
      {
        key: 'moonDisc', driver: 'hand:moon:5', from: { x: -4.8, y: 25, wheel: [20, 17.3] },
        idlers: [],
        to: { x: 0, y: 25, wheel: [40, 17.3] }, pipe: 'moonDisc',
      },
    ],
  },
  {
    id: 'handGoldenTrain', nameKo: '골든 넘버 전달 열', groupId: 'C', explode: [16, 6, 25],
    description: '19년에 한 바퀴 도는 골든 넘버 스타의 아버 끝에서 3시 서브다이얼의 안쪽 관으로 1:1로 바로 물리는 휠 한 쌍이다.',
    runs: [{
      key: 'golden', driver: HEB_IDS.goldenStar, from: { ...at(HEB_AXIS.golden), wheel: [GOLDEN_HAND_TEETH, 17.1], bore: arborBore({ r: GOLDEN_ARBOR }) },
      idlers: [], to: { x: 20, y: 0, wheel: [GOLDEN_HAND_TEETH, 17.1] }, pipe: 'goldenNumber',
    }],
  },
  {
    id: 'handHebrewDateTrain', nameKo: '히브리 날짜 전달 열', groupId: 'C', explode: [6, -10, 27],
    description: '히브리 캘린더 휠(날짜 스타의 아버)에서 6시 히브리 날짜 바늘까지 1:1로 이어지는 기어 열이다. 첫 아이들러는 세계시 열의 스터드 위쪽에서 따로 돈다.',
    runs: [{
      key: 'hebrewDate', driver: HEB_IDS.dateStar, from: { x: 17.5, y: 7.15, wheel: [53, 17.3] },
      idlers: [
        { ...axle(9.4112, -2.8732, 'front', [108, 17.3]), shared: 'upper' },
        axle(4.5818, -12.6227, 'front', [28, 17.3]),
        axle(3.1463, -15.6606, 'front', [14, 17.3], [14, 16.9]),
      ],
      to: { x: 0, y: -20, wheel: [53, 16.9] }, pipe: 'hebrewDate',
    }],
  },
  {
    id: 'handYomKippurTrain', nameKo: '욤 키푸르 전달 열', groupId: 'C', explode: [10, -16, 25],
    description: '욤 키푸르 레버가 돌린 피니언의 각을 6시 역행 바늘까지 나르는 기어 열이다. 레버의 각을 일곱 배로 키워 하루를 2.5°로 벌린다.',
    runs: [{
      key: 'yomKippur', driver: HEB_IDS.kippurPinion, from: { ...at(KIPPUR_PINION), wheel: [32, 17.1], bore: STUD_BORE, sleeveFrom: KIPPUR_PINION_TOP_Z + 0.01 },
      idlers: [
        axle(8.8119, -15.981, 'front', [23, 17.1]),
        axle(5.11, -19.0365, 'front', [37, 17.1]),
      ],
      to: { x: 0, y: -20, wheel: [28, 17.1] }, pipe: 'yomKippur',
    }],
  },
  {
    id: 'handChronoHourTransfer', nameKo: '크로노 시 전달 열(뒤)', groupId: 'F', explode: [14, 14, -16],
    description: '크로노 12시간 카운터의 축에서 가장자리 관통축까지 가는 뒤쪽 기어 열이다. 거꾸로 도는 카운터의 방향을 되돌리고, 관통축이 두 플레이트를 꿰어 회전을 앞면으로 넘긴다.',
    runs: [{
      key: 'chronoHourRear', driver: CHRONO_IDS.hourHeart, from: { x: 18.96, y: 12.92, wheel: [12, -8.9], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(21.2081, 15.4171, 'chronoBridge', [30, -8.9]),
        axle(22.2622, 20.9985, 'chronoBridge', [41, -8.9]),
      ],
      to: { ...HAND_SHAFTS.chronoHour, wheel: [12, -8.9] },
    }],
  },
  {
    id: 'handChronoHourTrain', nameKo: '크로노 시 전달 열(앞)', groupId: 'F', explode: [18, 8, 26],
    description: '관통축으로 올라온 12시간 카운터의 회전을 3시 크로노 바늘의 관까지 옮기는 앞쪽 기어 열이다.',
    runs: [{
      key: 'chronoHourFront', driver: onShaft('chronoHourRear'), from: { ...HAND_SHAFTS.chronoHour, wheel: [21, 16.9], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(27.5924, 17.9658, 'front', [45, 16.9]),
        axle(28.7973, 9.3295, 'front', [64, 16.9]),
        { ...axle(27.2339, -1.3567, 'front', [71, 16.9]), bare: true },
      ],
      to: { x: 20, y: 0, wheel: [21, 16.9] }, pipe: 'chronoHour',
    }],
  },
  {
    id: 'handSplitTransfer', nameKo: '스플릿 초 전달 열(뒤)', groupId: 'F', explode: [-10, 18, -15],
    description: '스플릿 역행 랙 피니언의 축에서 가장자리 관통축까지 가는 뒤쪽 기어 열이다.',
    runs: [{
      key: 'splitRear', driver: CHRONO_IDS.splitRackPinion, from: { x: 0, y: 6, wheel: [27, -7.3], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(-2.6327, 8.5713, 'chronoWheelBridge', [19, -7.3]),
        axle(-5.9595, 10.7922, 'chronoWheelBridge', [31, -7.3]),
        axle(-10.7884, 11.9247, 'backInner', [31, -7.3]),
        axle(-13.9972, 14.313, 'chronoWheelBridge', [19, -7.3]),
        axle(-16.9335, 16.7876, 'backInner', [29, -7.3]),
        axle(-23.4767, 13.5963, 'backInner', [62, -7.3]),
      ],
      to: { ...HAND_SHAFTS.split, wheel: [27, -7.3] },
    }],
  },
  {
    id: 'handSplitTrain', nameKo: '스플릿 초 전달 열(앞)', groupId: 'F', explode: [-14, 6, 24],
    description: '관통축에서 중앙 스플릿 역행 초침의 관까지 피니언의 각을 1:1로 옮기는 앞쪽 기어 열이다. 크로노 초 열과 스터드 셋을 나눠 쓰며 그 아래층에서 돈다.',
    runs: [{
      key: 'splitFront', driver: onShaft('splitRear'), from: { ...HAND_SHAFTS.split, wheel: [22, 16.7], bore: PLATE_ARBOR_BORE },
      idlers: [
        { ...axle(-22.4521, 19.073, 'front', [76, 16.7]), shared: 'lower' },
        { ...axle(-17.0852, 10.7302, 'front', [48, 16.7]), shared: 'lower' },
        { ...axle(-8.2959, 3.7885, 'front', [92, 16.7]), shared: 'lower' },
      ],
      to: { x: 0, y: 0, wheel: [22, 16.7] }, pipe: 'splitSeconds',
    }],
  },
  {
    id: 'handChronoSecondsTransfer', nameKo: '크로노 초 전달 열(뒤)', groupId: 'F', explode: [-12, 14, -17],
    description: '크로노 역행 초 랙 피니언의 축에서 가장자리 관통축까지 가는 뒤쪽 기어 열이다.',
    runs: [{
      key: 'chronoSecondsRear', driver: CHRONO_IDS.mainRackPinion, from: { x: -10, y: 16, wheel: [20, -9.6], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(-13.6681, 18.282, 'chronoBridge', [34, -9.6]),
        { ...axle(-18.0247, 23.1864, 'chronoBridge', [48, -9.6]), bare: true },
      ],
      to: { ...HAND_SHAFTS.chronoSeconds, wheel: [20, -9.6] },
    }],
  },
  {
    id: 'handChronoSecondsTrain', nameKo: '크로노 초 전달 열(앞)', groupId: 'F', explode: [-12, 10, 25],
    description: '관통축에서 중앙 크로노 역행 초침의 관까지 피니언의 각을 1:1로 옮기는 앞쪽 기어 열이다.',
    runs: [{
      key: 'chronoSecondsFront', driver: onShaft('chronoSecondsRear'), from: { ...HAND_SHAFTS.chronoSeconds, wheel: [22, 16.9], bore: PLATE_ARBOR_BORE },
      idlers: [
        { ...axle(-22.4521, 19.073, 'front', [76, 16.9]), shared: 'middle' },
        { ...axle(-17.0852, 10.7302, 'front', [48, 16.9]), shared: 'middle' },
        { ...axle(-8.2959, 3.7885, 'front', [92, 16.9]), shared: 'upper' },
      ],
      to: { x: 0, y: 0, wheel: [22, 16.9] }, pipe: 'chronoSeconds',
    }],
  },
  {
    id: 'handChronoMinuteTransfer', nameKo: '크로노 분 전달 열(뒤)', groupId: 'F', explode: [-4, 20, -18],
    description: '크로노 60분 카운터의 축에서 가장자리 관통축까지 가는 뒤쪽 기어 열이다.',
    runs: [{
      key: 'chronoMinuteRear', driver: CHRONO_IDS.minuteHeart, from: { x: 10.5, y: 16, wheel: [21, -8.4], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(7.5683, 14.9326, 'chronoWheelBridge', [18, -8.4], [18, -10]),
        axle(4.5005, 14.0223, 'chronoWheelBridge', [22, -10]),
        axle(2.3581, 17.1123, 'chronoWheelBridge', [25, -10]),
        axle(-3.8198, 20.6518, 'chronoWheelBridge', [64, -10]),
        axle(-7.3011, 28.6467, 'chronoBridge', [45, -10]),
      ],
      to: { ...HAND_SHAFTS.chronoMinute, wheel: [21, -10] },
    }],
  },
  {
    id: 'handChronoMinuteTrain', nameKo: '크로노 분 전달 열(앞)', groupId: 'F', explode: [-18, 10, 27],
    description: '관통축으로 올라온 60분 카운터의 회전을 9시 크로노 바늘의 관까지 옮기는 앞쪽 기어 열이다. 가운데 아이들러 둘은 크로노 초 열의 스터드 맨 위에서 돈다.',
    runs: [{
      key: 'chronoMinuteFront', driver: onShaft('chronoMinuteRear'), from: { ...HAND_SHAFTS.chronoMinute, wheel: [19, 17.1], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(-11.3726, 31.3369, 'front', [15, 17.1]),
        axle(-14.3219, 30.3192, 'front', [24, 17.1]),
        axle(-16.4825, 27.6424, 'front', [19, 17.1]),
        axle(-19.3555, 25.2167, 'front', [28, 17.1]),
        { ...axle(-22.4521, 19.073, 'front', [58, 17.1]), shared: 'upper' },
        { ...axle(-17.0852, 10.7302, 'front', [66, 17.1]), shared: 'upper' },
        axle(-18.9694, 3.5328, 'front', [27, 17.1]),
      ],
      to: { x: -20, y: 0, wheel: [19, 17.1] }, pipe: 'chronoMinute',
    }],
  },
  {
    id: 'handWeekdayTransfer', nameKo: '요일 전달 열(앞)', groupId: 'B', explode: [14, 10, 20],
    description: '앞면 캘린더 층의 요일 휠에서 가장자리 관통축까지 가는 기어 열이다. 관통축이 회전을 뒷면으로 넘긴다.',
    runs: [{
      key: 'weekdayInner', driver: CAL_IDS.dayStar, from: { x: 0, y: 10, wheel: [27, 10.2] },
      idlers: [
        axle(3.8712, 14.3726, 'frontInner', [46, 10.2]),
        axle(14.351, 14.3089, 'frontInner', [85, 10.2]),
        axle(23.7876, 18.8674, 'frontInner', [46, 10.2], [46, 12.8]),
      ],
      to: { ...HAND_SHAFTS.weekday, wheel: [27, 12.8] },
    }],
  },
  {
    id: 'handWeekdayTrain', nameKo: '요일 전달 열(뒤)', groupId: 'B', explode: [12, 6, -26],
    description: '관통축에서 뒷면 요일 바늘의 관까지 스타의 걸음을 1:1로 옮기는 기어 열이다. 같은 피벗의 제2시간대 관 둘을 감싸고 돈다.',
    runs: [{
      key: 'weekdayRear', driver: onShaft('weekdayInner'), from: { ...HAND_SHAFTS.weekday, wheel: [20, -17.5], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(28.0084, 13.8564, 'astro', [39, -17.5]),
        axle(24.224, 8.7948, 'astro', [40, -17.5]),
      ],
      to: { x: 24, y: 4, wheel: [20, -17.5] }, pipe: 'weekday',
    }],
  },
  {
    id: 'handDateTransfer', nameKo: '날짜 전달 열(앞)', groupId: 'B', explode: [-10, -14, 21],
    description: '날짜 스네일을 읽는 레버의 각을 세 배로 키워 가장자리 관통축까지 나르는 기어 열이다.',
    runs: [{
      key: 'dateInner', driver: CAL_IDS.dateLever,
      from: { x: CAL_POS.dateLever.x, y: CAL_POS.dateLever.y, wheel: [36, 12.2], bore: STUD_BORE, sleeveFrom: DATE_SNAIL_Z + CAL_THICKNESS / 2 + 0.01 },
      idlers: [
        axle(-12.4290, -10.3125, 'frontInner', [35, 12.2]),
        axle(-15.0596, -16.1468, 'frontInner', [45, 12.2]),
        axle(-15.6419, -21.7969, 'frontInner', [26, 12.2]),
        axle(-16.4339, -24.9799, 'frontInner', [15, 12.2]),
        axle(-17.0643, -27.4610, 'frontInner', [17, 12.2]),
      ],
      to: { ...HAND_SHAFTS.date, wheel: [12, 12.2] },
    }],
  },
  {
    id: 'handDateTrain', nameKo: '날짜 전달 열(뒤)', groupId: 'B', explode: [-6, -10, -27],
    description: '관통축에서 뒷면 중앙 역행 날짜 바늘의 관까지 가는 기어 열이다. 앞쪽 열과 합쳐 레버의 36°를 바늘의 180°로 키운다.',
    runs: [{
      key: 'dateRear', driver: onShaft('dateInner'), from: { ...HAND_SHAFTS.date, wheel: [20, -16.9], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(-20.3898, -25.7124, 'backOuter', [29, -16.9]),
        axle(-15.2847, -22.7151, 'backOuter', [45, -16.9]),
        axle(-14.1798, -14.4687, 'backOuter', [59, -16.9]),
        axle(-11.2318, -8.2524, 'astro', [27, -16.9]),
        axle(-10.0521, -4.2631, 'astro', [25, -16.9]),
        axle(-5.9885, -2.797, 'astro', [29, -16.9]),
        axle(-2.9475, 0.2714, 'astro', [25, -16.9]),
      ],
      to: { x: 0, y: 0, wheel: [12, -16.9] }, pipe: 'gregorianDate',
    }],
  },
  {
    id: 'handMonthTransfer', nameKo: '월 전달 열(앞)', groupId: 'B', explode: [-14, 2, 21],
    description: '앞면 캘린더 층의 월 휠에서 가장자리 관통축까지 가는 기어 열이다.',
    runs: [{
      key: 'monthInner', driver: CAL_IDS.monthStar, from: { x: CAL_POS.monthStar.x, y: CAL_POS.monthStar.y, wheel: [18, 10.6] },
      idlers: [
        axle(-20.1279, 6.5114, 'frontInner', [72, 10.6]),
        axle(-29.2072, 3.9267, 'frontInner', [46, 10.6]),
      ],
      to: { ...HAND_SHAFTS.month, wheel: [18, 10.6] },
    }],
  },
  {
    id: 'handMonthTrain', nameKo: '월 전달 열(뒤)', groupId: 'B', explode: [-14, 0, -25],
    description: '관통축에서 뒷면 월 바늘의 관까지 스타의 걸음을 1:1로 옮기는 기어 열이다.',
    runs: [{
      key: 'monthRear', driver: onShaft('monthInner'), from: { ...HAND_SHAFTS.month, wheel: [14, -16.6], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(-30.7897, 3.1386, 'astro', [30, -16.6]),
        axle(-26.6398, 2.8486, 'astro', [22, -16.6]),
      ],
      to: { x: -24, y: 4, wheel: [14, -16.6] }, pipe: 'month',
    }],
  },
  {
    id: 'handWeekTransfer', nameKo: 'ISO 주 전달 열(앞)', groupId: 'B', explode: [-14, 10, 22],
    description: '앞면 캘린더 층의 53치 주차 스타 아버에서 가장자리 관통축까지 가는 기어 열이다.',
    runs: [{
      key: 'weekInner', driver: CAL_IDS.weekStar, from: { x: -9, y: 12, wheel: [26, 11.3], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(-15.9796, 11.0800, 'frontInner', [62, 11.3]),
        axle(-25.7529, 12.2237, 'frontInner', [61, 11.3]),
      ],
      to: { ...HAND_SHAFTS.week, wheel: [26, 11.3] },
    }],
  },
  {
    id: 'handWeekTrain', nameKo: 'ISO 주 전달 열(뒤)', groupId: 'B', explode: [-12, 8, -27],
    description: '관통축에서 뒷면 ISO 주 바늘의 관까지 스타의 걸음을 1:1로 옮기는 기어 열이다.',
    runs: [{
      key: 'weekRear', driver: onShaft('weekInner'), from: { ...HAND_SHAFTS.week, wheel: [16, -16.9], bore: PLATE_ARBOR_BORE },
      idlers: [
        axle(-30.2435, 9.1683, 'backOuter', [29, -16.9]),
        axle(-27.184, 5.6799, 'astro', [29, -16.9]),
      ],
      to: { x: -24, y: 4, wheel: [16, -16.9] }, pipe: 'isoWeek',
    }],
  },
  {
    id: 'handAnnualTrain', nameKo: '연간 바늘 전달 열', groupId: 'D', explode: [2, 8, -29],
    description: '회귀년에 한 바퀴 도는 연간 휠의 아버에서 뒷면 중앙 연간 바늘의 관까지 1:1로 이어지는 기어 열이다.',
    runs: [{
      key: 'annual', driver: ASTRO_IDS.annual, from: { x: 6.32, y: 19.89, wheel: [18, -16.7], bore: ASTRO_BORE },
      idlers: [
        axle(5.0191, 16.2771, 'astro', [30, -16.7]),
        axle(3.8766, 10.3868, 'astro', [45, -16.7]),
        axle(1.1644, 4.326, 'astro', [38, -16.7]),
      ],
      to: { x: 0, y: 0, wheel: [18, -16.7] }, pipe: 'annual',
    }],
  },
  {
    id: 'handStarTrain', nameKo: '별자리 디스크 전달 열', groupId: 'D', explode: [2, -4, -28],
    description: '항성일 휠의 아버에서 이륜 하나를 거쳐 뒷면 중앙 별자리 디스크의 관까지 가는 기어 열이다. 디스크는 하늘처럼 시계 반대 방향으로 돈다. 끝 휠과 관은 마찰로 물려, 오너 도시의 경도를 맞출 때 디스크만 미끄러진다.',
    runs: [{
      key: 'star', driver: ASTRO_IDS.siderealDay, from: { x: 6.74, y: 1.33, wheel: [15, -17.5], bore: ASTRO_BORE },
      idlers: [axle(3.4059, 0.4828, 'astro', [28, -17.5])],
      to: { x: 0, y: 0, wheel: [15, -17.5] }, pipe: 'starDisc',
    }],
  },
  {
    id: 'handSunTrain', nameKo: '별자리 태양 전달 열', groupId: 'D', explode: [-6, -8, -29],
    description: '제2시간대 열의 세 번째 이륜에서 갈라져 별자리 차트의 태양 바늘까지 가는 기어 열이다. 바늘은 평균 태양일에 한 바퀴 돌아, 별자리 디스크보다 하루에 4분쯤 늦고 한 해에 꼭 한 바퀴 뒤처진다. 끝 휠과 관은 마찰로 물린다.',
    runs: [{
      key: 'sun', driver: 'hand:secondZoneHour:3', from: { x: -5.0798, y: -6.5857, wheel: [14, -17.3], bore: SLEEVE_RADIUS + 0.005 },
      idlers: [axle(-2.8697, -3.5438, 'astro', [33, -17.3])],
      to: { x: 0, y: 0, wheel: [24, -17.3] }, pipe: 'starSun',
    }],
  },
  {
    id: 'handSiderealMinuteTrain', nameKo: '항성시 분 전달 열', groupId: 'D', explode: [8, 12, -30],
    description: '항성시 한 시간에 한 바퀴 도는 휠의 아버에서 뒷면 12시 항성시 분 바늘의 관까지 이어지는 기어 열이다.',
    runs: [{
      key: 'siderealMinute', driver: ASTRO_IDS.siderealHour, from: { x: 14.89, y: 9.91, wheel: [16, -17.5], bore: ASTRO_BORE },
      idlers: [
        axle(11.5356, 12.8796, 'astro', [40, -17.5]),
        axle(8.21, 18.2539, 'astro', [39, -17.5]),
        axle(3.9107, 20.5626, 'astro', [22, -17.5]),
        axle(1.4843, 22.1141, 'astro', [14, -17.5], [14, -16.7]),
      ],
      to: { x: 0, y: 24, wheel: [16, -16.7] }, pipe: 'siderealMinute',
    }],
  },
  {
    id: 'handSiderealHourTrain', nameKo: '항성시 시 전달 열', groupId: 'D', explode: [-2, 10, -27],
    description: '항성일 휠의 아버에서 뒷면 12시 항성시 시 바늘의 관까지 1항성일 한 바퀴를 옮기는 기어 열이다.',
    runs: [{
      key: 'siderealHour', driver: ASTRO_IDS.siderealDay, from: { x: 6.74, y: 1.33, wheel: [19, -17.1], bore: ASTRO_BORE },
      idlers: [
        axle(5.4402, 5.3658, 'astro', [34, -17.1]),
        axle(-0.2951, 8.712, 'astro', [49, -17.1]),
        axle(-0.8841, 16.6101, 'astro', [50, -17.1]),
        axle(-1.0118, 21.6484, 'astro', [13, -17.1], [13, -16.9]),
      ],
      to: { x: 0, y: 24, wheel: [19, -16.9] }, pipe: 'siderealHour',
    }],
  },
  {
    id: 'handSecondZoneTrain', nameKo: '제2시간대 전달 열', groupId: 'A', explode: [6, -6, -31],
    description: '하루 네 바퀴 도는 천문 감속 휠의 아버에서 제2시간대 시침의 관까지 반으로 줄여 가고, 거기서 12배로 증속해 분침을 돌리는 기어 열이다. 끝 휠과 시침 관은 마찰로 물려, 크라운으로 시침을 옮기면 두 바늘만 함께 미끄러진다.',
    runs: [
      {
        key: 'secondZoneHour', driver: ASTRO_IDS.dayRed1, from: { x: -5.5685, y: 5.5685, wheel: [15, -17.5], bore: ASTRO_BORE },
        idlers: [
          axle(-6.1766, 2.9995, 'astro', [18, -17.5]),
          axle(-8.8886, -1.3433, 'astro', [46, -17.5]),
          axle(-5.0798, -6.5857, 'astro', [35, -17.5]),
          axle(0.0791, -7.7103, 'astro', [31, -17.5]),
          axle(5.1175, -7.8357, 'astro', [32, -17.5]),
          axle(10.313, -3.963, 'astro', [49, -17.5]),
          axle(20.7853, -4.3635, 'astro', [82, -17.5], [82, -16.9]),
        ],
        to: { x: 24, y: 4, wheel: [30, -16.9] }, pipe: 'secondZoneHour',
      },
      {
        key: 'secondZoneMinute', driver: 'handPipe:secondZoneHour',
        from: { x: 24, y: 4, wheel: [48, -17.1], bore: handPipe(1).outer + 0.005 },
        idlers: [axle(28.1569, 6.4, 'astro', [12, -17.1], [45, -16.7])],
        to: { x: 24, y: 4, wheel: [15, -16.7] }, pipe: 'secondZoneMinute',
      },
    ],
  },
  {
    id: 'handEquationTrain', nameKo: '시간방정식 전달 열', groupId: 'E', explode: [10, 2, -29],
    description: '키드니 캠 팔로워의 아버에서 뒷면 중앙 시간방정식 바늘의 관까지 레버의 ±10°를 ±60°로 키워 옮기는 기어 열이다.',
    runs: [{
      key: 'equation', driver: EQUATION_IDS.follower, from: { ...ASTRO_POS.equationFollower, wheel: [21, -16.5], bore: ASTRO_BORE },
      idlers: [
        axle(11.7711, 6.0339, 'astro', [14, -16.5], [48, -16.9]),
        axle(9.6675, 1.2784, 'astro', [17, -16.9]),
        axle(7.7568, -1.0861, 'astro', [21, -16.9]),
        axle(4.4088, -2.6137, 'astro', [25, -16.9], [25, -17.1]),
        axle(0.571, -2.7412, 'astro', [23, -17.1]),
      ],
      to: { x: 0, y: 0, wheel: [12, -17.1] }, pipe: 'equation',
    }],
  },
  {
    id: 'handSunriseTrain', nameKo: '일출 전달 열', groupId: 'D', explode: [16, -6, -28],
    description: '일출 팔로워의 아버에서 아래쪽 일출 바늘의 관까지 레버의 각을 6배로 키워 옮기는 기어 열이다. 레버 1°가 24분이다.',
    runs: [{
      key: 'sunrise', driver: ASTRO_IDS.sunriseFollower, from: { ...ASTRO_POS.sunriseFollower, wheel: [45, -17.1], bore: ASTRO_BORE },
      idlers: [
        axle(17.7375, 8.5929, 'astro', [15, -17.1], [24, -17.3]),
        axle(15.6333, 1.5401, 'astro', [68, -17.3]),
        axle(14.183, -7.7068, 'astro', [49, -17.3]),
        axle(14.9511, -13.4154, 'backOuter', [23, -17.3]),
        axle(17.1941, -16.4331, 'backOuter', [24, -17.3]),
      ],
      to: { x: 18.5, y: -19, wheel: [12, -17.3] }, pipe: 'sunrise',
    }],
  },
  {
    id: 'handSunsetTrain', nameKo: '일몰 전달 열', groupId: 'D', explode: [-12, -4, -28],
    description: '일몰 팔로워의 아버에서 아래쪽 일몰 바늘의 관까지 레버의 각을 6배로 키워 옮기는 기어 열이다.',
    runs: [{
      key: 'sunset', driver: ASTRO_IDS.sunsetFollower, from: { ...ASTRO_POS.sunsetFollower, wheel: [24, -16.9], bore: ASTRO_BORE },
      idlers: [
        axle(-5.3255, 9.1790, 'astro', [12, -16.9], [36, -17.3]),
        axle(-11.4432, 6.0313, 'astro', [50, -17.3]),
        axle(-14.248, -0.4258, 'astro', [38, -17.3]),
        axle(-15.1462, -7.3277, 'astro', [49, -17.3]),
        axle(-20.3823, -13.896, 'backOuter', [56, -17.3]),
      ],
      to: { x: -18.5, y: -19, wheel: [12, -17.3] }, pipe: 'sunset',
    }],
  },
  {
    id: 'handDayLengthTrain', nameKo: '낮 길이 전달 열', groupId: 'D', explode: [-2, -18, -29],
    description: '일출 바늘로 가는 열에서 갈라져 투르비용 창의 아래쪽을 돌아 일몰 서브다이얼까지 가는 기어 열이다. 일몰 바늘과 같은 축의 디스크를 일출 바늘과 똑같이 돌려, 두 시각의 차이가 디스크 눈금에 나온다.',
    runs: [{
      key: 'dayLength', driver: 'hand:sunrise:5', from: { x: 17.1941, y: -16.4331, wheel: [24, -17.3] },
      idlers: [
        axle(14.4122, -17.1785, 'backOuter', [12, -17.3], [12, -17.5]),
        axle(14.7881, -20.0339, 'backOuter', [24, -17.5]),
        axle(12.8832, -27.1431, 'backOuter', [68, -17.5]),
        axle(6.5364, -32.0132, 'backOuter', [32, -17.5]),
        axle(0.5877, -32.7963, 'backOuter', [43, -17.5]),
        axle(-5.5942, -31.1399, 'backOuter', [37, -17.5]),
        axle(-12.8688, -26.9399, 'backOuter', [68, -17.5]),
        axle(-19.8229, -22.5196, 'backOuter', [35, -17.5]),
      ],
      to: { x: -18.5, y: -19, wheel: [12, -17.5] }, pipe: 'dayLength',
    }],
  },
  {
    id: 'handSecondZoneDayTrain', nameKo: '제2시간대 낮밤 전달 열', groupId: 'A', explode: [14, -10, -28],
    description: '제2시간대 시침의 관에서 회전을 받아 반으로 줄여, 낮과 밤이 반씩 그려진 디스크를 하루 한 바퀴 돌리는 기어 열이다.',
    runs: [{
      key: 'secondZoneDay', driver: 'hand:secondZoneMinute:0', from: { x: 24, y: 4, wheel: [48, -17.1] },
      idlers: [
        axle(27.9484, -1.4377, 'astro', [36, -17.1], [12, -16.7]),
        axle(29.3716, -3.4687, 'backOuter', [19, -16.7]),
      ],
      to: { x: 30, y: -7.5, wheel: [32, -16.7] }, pipe: 'secondZoneDay',
    }],
  },
  {
    id: 'handMovementReserveTrain', nameKo: '무브먼트 리저브 전달 열', groupId: 'I', explode: [14, 12, 8],
    description: '무브먼트 차동의 캐리어가 남은 태엽만큼 돈 각을 관통축으로 다이얼까지 올려 12시 오른쪽 부채꼴의 바늘을 돌리는 기어 열이다.',
    runs: [
      {
        key: 'movementReserveInner', driver: PR_IDS.movementCarrier, from: { ...RESERVE_SETS.movement.center, wheel: [28, -2.4] },
        idlers: [axle(21.3788, 20.3815, 'chronoBridgeTop', [21, -2.4], [13, -2.6])],
        to: { ...HAND_SHAFTS.movementReserve, wheel: [35, -2.6] },
      },
      {
        key: 'movementReserveFront', driver: onShaft('movementReserveInner'), from: { ...HAND_SHAFTS.movementReserve, wheel: [14, 16.3], bore: PLATE_ARBOR_BORE },
        idlers: [], to: { x: 16.5, y: 23, wheel: [44, 16.3] }, pipe: 'movementReserve',
      },
    ],
  },
  {
    id: 'handStrikingReserveTrain', nameKo: '타종 리저브 전달 열', groupId: 'I', explode: [-14, -10, 8],
    description: '타격 차동의 캐리어가 남은 태엽만큼 돈 각을 이륜 둘로 줄이고 관통축으로 올려 8시 부채꼴의 바늘을 돌리는 기어 열이다.',
    runs: [
      {
        key: 'strikingReserveInner', driver: PR_IDS.strikingCarrier, from: { ...RESERVE_SETS.striking.center, wheel: [36, -0.8] },
        idlers: [
          axle(-19.002, -12.581, 'strikingBridge', [39, -0.8], [27, 0.6]),
          axle(-21.0872, -17.4318, 'strikingBridge', [39, 0.6], [15, 1.9]),
        ],
        to: { ...HAND_SHAFTS.strikingReserve, wheel: [37, 1.9] },
      },
      {
        key: 'strikingReserveFront', driver: onShaft('strikingReserveInner'), from: { ...HAND_SHAFTS.strikingReserve, wheel: [12, 15], bore: PLATE_ARBOR_BORE },
        idlers: [], to: { x: -23.5, y: -19.5, wheel: [32, 15] }, pipe: 'strikingReserve',
      },
    ],
  },
  {
    id: 'handAlarmReserveTrain', nameKo: '알람 리저브 전달 열', groupId: 'I', explode: [14, -12, 8],
    description: '알람 차동의 캐리어가 남은 태엽만큼 돈 각을 관통축으로 다이얼까지 올려 4시 부채꼴의 바늘을 돌리는 기어 열이다. 바늘 관의 휠은 다 풀렸음을 알리는 디스크도 함께 돌린다.',
    runs: [
      {
        key: 'alarmReserveInner', driver: PR_IDS.alarmCarrier, from: { ...RESERVE_SETS.alarm.center, wheel: [28, -0.6] },
        idlers: [axle(20.1057, -15.2576, 'alarmTrainBridge', [25, -0.6], [14, 1.2])],
        to: { ...HAND_SHAFTS.alarmReserve, wheel: [38, 1.2] },
      },
      {
        key: 'alarmReserveFront', driver: onShaft('alarmReserveInner'), from: { ...HAND_SHAFTS.alarmReserve, wheel: [12, 15], bore: PLATE_ARBOR_BORE },
        idlers: [], to: { x: 23.5, y: -19.5, wheel: [35, 15] }, pipe: 'alarmReserve',
      },
      {
        key: 'alarmEmpty', driver: 'handPipe:alarmReserve', from: { x: 23.5, y: -19.5, wheel: [35, 15] },
        idlers: [], to: { x: 20.3887, y: -16.3887, wheel: [20, 15] }, pipe: 'alarmEmpty',
      },
    ],
  },
  {
    id: 'handSonnerieModeTrain', nameKo: '소네리 모드 전달 열', groupId: 'G', explode: [-12, -6, 25],
    description: '모드 레버에 물린 피니언의 축이 앞 플레이트 위로 올라와, 침묵·프티트·그랑드의 자리를 8시 모드 바늘로 옮기는 기어 열이다.',
    runs: [{
      key: 'sonnerieMode', driver: SELECTOR_IDS.modePinion, from: { ...SON_POS.modePinion, wheel: [12, 15.5], bore: arborBore({ r: SON_JEWEL_RADIUS }) },
      idlers: [axle(-23.4901, -9.0816, 'front', [36, 15.5]), axle(-22.9302, -14.7339, 'front', [35, 15.5])],
      to: { x: -23.5, y: -19.5, wheel: [25, 15.5] }, pipe: 'sonnerieMode',
    }],
  },
  {
    id: 'handAlarmOnTrain', nameKo: '알람 S/R 전달 열', groupId: 'H', explode: [10, -16, 8],
    description: '온/오프 레버의 부채꼴 이가 관통축의 피니언을 바로 돌려, 레버의 7°를 60°로 키워 4시 S/R 바늘까지 올리는 기어 열이다.',
    runs: [
      {
        key: 'alarmOnInner', driver: ALARM_IDS.onOff, from: { ...ALARM_POS.onOff, wheel: [ONOFF_TEETH.sector, 0.4] },
        idlers: [], to: { ...HAND_SHAFTS.alarmOn, wheel: [ONOFF_TEETH.pinion, 0.4] },
      },
      {
        key: 'alarmOnFront', driver: onShaft('alarmOnInner'), from: { ...HAND_SHAFTS.alarmOn, wheel: [ONOFF_TEETH.front[0], 15.6], bore: PLATE_ARBOR_BORE },
        idlers: [], to: { x: 23.5, y: -19.5, wheel: [ONOFF_TEETH.front[1], 15.6] }, pipe: 'alarmOn',
      },
    ],
  },
  {
    id: 'handMonthsInYearTrain', nameKo: '히브리 12/13개월 전달 열', groupId: 'C', explode: [14, 10, 28],
    description: '히브리 프로그램 링의 바깥 테를 읽는 윤년 레버의 부채꼴 이에 물려 레버의 각을 6배로 키우는 바늘 관이다. 12시 오른쪽 위에서 올해가 12달인지 13달인지 가리킨다.',
    runs: [{
      key: 'monthsInYear', driver: HEB_IDS.leapLever, from: { ...at(LEAP_LEVER_PIVOT), wheel: [LEAP_SECTOR.teeth, 16.8] },
      idlers: [], to: { x: 16.5, y: 23, wheel: [LEAP_SECTOR.pinion, 16.8] }, pipe: 'monthsInYear',
    }],
  },
  {
    id: 'handHebrewMonthTrain', nameKo: '히브리 월 전달 열', groupId: 'C', explode: [-10, -10, 27],
    description: '히브리 프로그램 링의 안쪽 이에 물린 14날 피니언이다. 링이 한 칸 돌 때마다 1/13바퀴 돌아, 같은 관에 끼운 월 이름 디스크를 다음 달로 넘긴다.',
    runs: [{
      key: 'hebrewMonth', driver: HEB_IDS.programWheel,
      from: { ...at(RING_CENTER), wheel: [HEB_TEETH.ring, HEB_LAYER.d5 - HAND_WHEEL_THICKNESS / 2], innerGap: RING_TOOTH_GAP },
      idlers: [],
      to: { ...at(MONTH_DISC), wheel: [HEB_TEETH.monthDisc, HEB_LAYER.d5 - HAND_WHEEL_THICKNESS / 2] },
      pipe: 'hebrewMonth',
    }],
  },
  {
    id: 'handHebrewWeekdayTrain', nameKo: '히브리 요일 전달 열', groupId: 'C', explode: [18, 10, 26],
    description: '요일 휠의 회전을 뒷면으로 넘기는 관통축이 다이얼 쪽 끝에서 갈라져, 히브리 요일 이름 디스크를 자정마다 1/7바퀴 돌리는 기어 열이다.',
    runs: [{
      key: 'hebrewWeekday', driver: onShaft('weekdayInner'), from: { ...HAND_SHAFTS.weekday, wheel: [12, 15.9], bore: PLATE_ARBOR_BORE },
      idlers: [axle(29.0838, 16.3678, 'front', [13, 15.9]), axle(26.9053, 14.8766, 'front', [20, 15.9])],
      to: { x: 24.5, y: 14, wheel: [12, 15.9] }, pipe: 'hebrewWeekday',
    }],
  },
  {
    id: 'handHebrewLengthTrain', nameKo: '히브리 달 길이 전달 열', groupId: 'C', explode: [18, -8, 27],
    description: '월 길이 레버의 부채꼴 이에 물린 14날 피니언이다. 레버의 4.1°를 30.6°로 키워 29와 30이 찍힌 디스크를 옮긴다.',
    runs: [{
      key: 'hebrewLength', driver: HEB_IDS.lengthLever, from: { ...at(LENGTH_LEVER_PIVOT), wheel: [LENGTH_SECTOR.teeth, LENGTH_SECTOR.slot] },
      idlers: [], to: { ...at(LENGTH_DISC), wheel: [LENGTH_SECTOR.pinion, LENGTH_SECTOR.slot] }, pipe: 'hebrewLength',
    }],
  },
  {
    id: 'handNightSilenceTrain', nameKo: '야간 침묵 전달 열', groupId: 'G', explode: [-10, -14, 25],
    description: '침묵 선택 링의 안쪽 이에 물린 피니언의 축이 앞 플레이트 위로 올라와, S·N·C 셀렉터의 자리를 휠 한 쌍으로 디스크의 글자에 옮기는 기어 열이다.',
    runs: [
      {
        key: 'nightInner', driver: SELECTOR_IDS.silenceRing,
        from: { x: 0, y: 0, wheel: [SILENCE_RACK.teeth, RING_Z.silence - HAND_WHEEL_THICKNESS / 2], innerGap: 0 },
        idlers: [], to: { ...HAND_SHAFTS.nightSilence, wheel: [SILENCE_RACK.pinion, RING_Z.silence - HAND_WHEEL_THICKNESS / 2] },
      },
      {
        key: 'nightFront', driver: onShaft('nightInner'), from: { ...HAND_SHAFTS.nightSilence, wheel: [28, 15.4], bore: PLATE_ARBOR_BORE },
        idlers: [], to: { x: -13.2108, y: -25.192, wheel: [28, 15.4] }, pipe: 'nightSilence',
      },
    ],
  },
  {
    id: 'handAlarmSoundTrain', nameKo: '알람음 전달 열', groupId: 'H', explode: [6, -18, 24],
    description: '알람음 선택 링의 안쪽 이에 물린 피니언이 관통축으로 올라와, 고른 소리의 이름을 디스크의 창에 내놓는 기어 열이다.',
    runs: [
      {
        key: 'soundInner', driver: ALARM_DRUM_IDS.ring, from: { x: 0, y: 0, wheel: [SOUND_RACK.teeth, SOUND_RACK.slot], innerGap: 0 },
        idlers: [], to: { ...HAND_SHAFTS.alarmSound, wheel: [SOUND_RACK.pinion, SOUND_RACK.slot] },
      },
      {
        key: 'soundFront', driver: onShaft('soundInner'), from: { ...HAND_SHAFTS.alarmSound, wheel: [15, 15.5], bore: PLATE_ARBOR_BORE },
        idlers: [
          axle(2.8831, -32.3165, 'front', [32, 15.5]),
          axle(6.3622, -28.7813, 'front', [30, 15.5]),
          axle(10.209, -26.9983, 'front', [23, 15.5]),
        ],
        to: { x: 12.5, y: -25, wheel: [15, 15.5] }, pipe: 'alarmSound',
      },
    ],
  },
  {
    id: 'handChronoStateTrain', nameKo: '크로노 상태 전달 열', groupId: 'F', explode: [-12, 18, 25],
    description: '시작/정지 컬럼 휠 밑에 매단 휠이 이륜 하나를 거쳐 관통축을 돌리는 기어 열이다. 푸셔를 누를 때마다 컬럼 휠의 30°를 60°로 키워 축 끝의 디스크를 한 칸 옮긴다.',
    runs: [{
      key: 'chronoState', driver: START_COLUMN_NODE,
      from: { ...at(COLUMN_WHEEL_POS[0]), wheel: [32, -9.2], bore: 0.55, sleeveFrom: -8.51, sleeveOuter: 0.75 },
      idlers: [{ ...axle(-17.846, 25.3619, 'chronoBridge', [19, -9.2]), bare: true }],
      to: { ...HAND_SHAFTS.chronoState, wheel: [16, -9.2] }, tip: 'chronoState',
    }],
  },
];

// ────────────────────────────────────────────────────────────────────────────
// 관의 자리와 길이 — 다이얼의 바늘 쌓기에서 정해진다
// ────────────────────────────────────────────────────────────────────────────

export interface Pipe { x: number; y: number; dir: 1 | -1; level: number; /** 바늘·디스크 속에서 끝나는 끝(월드 z). */ end: number }

/** 관 끝이 맨 위 바늘의 막힌 보어 바닥과, 열린 허브 윗면에서 떨어지는 틈(mm). */
const PIPE_END_GAP = 0.01;

export const PIPES: Readonly<Record<PipeKey, Pipe>> = (() => {
  const out: Partial<Record<string, Pipe>> = {};
  for (const [layout, dir] of [[FRONT_LAYOUT, 1], [BACK_LAYOUT, -1]] as const) {
    for (const [key, s] of computeHandStacks(layout)) {
      const pivot = layout.pivots.find((p) => p.key === layout.hands.find((h) => h.key === key)!.pivot)!;
      const end = (s.cap ? (s.bladeBottom + s.bladeTop) / 2 : s.top) - PIPE_END_GAP;
      out[key] = { x: dir * pivot.x, y: pivot.y, dir, level: s.level, end: dir * (DIAL_Z + end) };
    }
  }
  const worldTop = DIAL_THICKNESS / 2 - WORLD_ROSE.pocketDepth + 0.01 + WORLD_ROSE.discThickness;
  out.worldDisc = { x: 0, y: 0, dir: 1, level: 3, end: DIAL_Z + worldTop };
  out.moonDisc = { x: MOON_DISC.x, y: MOON_DISC.y, dir: 1, level: 4, end: DIAL_Z + MOON_DISC.z0 + MOON_DISC.thickness };
  out.starDisc = { x: 0, y: 0, dir: -1, level: 4, end: -(DIAL_Z + STAR_CHART.z0 + STAR_CHART.thickness) };
  out.starSun = { x: 0, y: 0, dir: -1, level: 3, end: -(DIAL_Z + STAR_SUN.hub.top - PIPE_END_GAP) };
  // 바늘 없이 표시 디스크만 싣는 관은 디스크의 윗면에서 끝난다.
  for (const d of DISPLAY_DISCS) {
    const dir = d.side === 'front' ? 1 : -1;
    out[d.pipe] ??= { x: dir * d.x, y: d.y, dir, level: d.level, end: dir * (DIAL_Z + DISC_SEAT.z0 + DISC_SEAT.thickness) };
  }
  return out as Record<PipeKey, Pipe>;
})();

/** 관통축의 끝에 바로 박히는 관의 길이(mm). 다이얼 판 밑의 휠들 위에서 디스크 윗면까지다. */
const TIP_PIPE_LENGTH = 0.4;

interface Pin { owner: string; innermost: PipeKey; seat: Seat; lowest: number }
/**
 * 관들이 도는 고정 핀: 판 면에 박혀 맨 안쪽 관 속으로 올라가고, 밑동의 칼라가 맨 아래 휠을 받친다.
 * 앞면 중앙은 캐논 피니언에서 솟은 분침 축이 핀을 대신하고, 연도 스타와 도시 스타의 핀은 yearWorks와 zoneWorks가 세운다.
 */
const PINS: readonly Pin[] = [
  { owner: 'handHourTrain', innermost: 'hour', seat: 'front', lowest: 15 },
  { owner: 'handChronoHourTrain', innermost: 'chronoHour', seat: 'cock', lowest: 16.9 },
  { owner: 'handChronoMinuteTrain', innermost: 'chronoMinute', seat: 'front', lowest: 17.1 },
  { owner: 'handSecondsTrain', innermost: 'seconds', seat: 'front', lowest: 16.6 },
  { owner: 'handAnnualTrain', innermost: 'annual', seat: 'astro', lowest: -16.7 },
  { owner: 'handSiderealMinuteTrain', innermost: 'siderealMinute', seat: 'astro', lowest: -16.7 },
  { owner: 'handMonthTrain', innermost: 'month', seat: 'astro', lowest: -16.6 },
  { owner: 'handSecondZoneTrain', innermost: 'secondZoneMinute', seat: 'astro', lowest: -16.7 },
  { owner: 'handSunriseTrain', innermost: 'sunrise', seat: 'backOuter', lowest: -17.3 },
  { owner: 'handSunsetTrain', innermost: 'sunset', seat: 'backOuter', lowest: -17.3 },
  { owner: 'handMovementReserveTrain', innermost: 'movementReserve', seat: 'front', lowest: 16.3 },
  { owner: 'handStrikingReserveTrain', innermost: 'strikingReserve', seat: 'front', lowest: 15 },
  { owner: 'handAlarmReserveTrain', innermost: 'alarmReserve', seat: 'front', lowest: 15 },
  { owner: 'handAlarmReserveTrain', innermost: 'alarmEmpty', seat: 'front', lowest: 15 },
  { owner: 'handHebrewMonthTrain', innermost: 'hebrewMonth', seat: 'front', lowest: HEB_LAYER.d5 - HAND_WHEEL_THICKNESS / 2 },
  { owner: 'handHebrewWeekdayTrain', innermost: 'hebrewWeekday', seat: 'front', lowest: 15.9 },
  { owner: 'handHebrewLengthTrain', innermost: 'hebrewLength', seat: 'front', lowest: LENGTH_SECTOR.slot },
  { owner: 'handNightSilenceTrain', innermost: 'nightSilence', seat: 'front', lowest: 15.4 },
  { owner: 'handAlarmSoundTrain', innermost: 'alarmSound', seat: 'front', lowest: 15.5 },
  { owner: 'handSecondZoneDayTrain', innermost: 'secondZoneDay', seat: 'backOuter', lowest: -16.7 },
];

/** 핀과, 맨 아래 휠을 받치는 밑동의 칼라. */
export function pipePin({ owner, innermost, seat, lowest }: Pin): HardwareSpec[] {
  const { face, dir } = SEATS[seat];
  const p = PIPES[innermost];
  // 안쪽 관이 아직 비어 있는 피벗은 핀을 그만큼 굵게 세워 맨 안쪽에 있는 관을 받친다.
  const r = p.level === 0 ? HAND_PIN_RADIUS : handPipe(p.level).inner - (handPipe(0).inner - HAND_PIN_RADIUS);
  const root = face + dir * 0.005;
  const wheelFace = midZ(lowest, dir) - dir * (HAND_WHEEL_THICKNESS / 2 + 0.02);
  return [
    { kind: 'stud', owner, x: p.x, y: p.y, z: root, r, height: Math.abs(p.end - dir * 0.03 - root), plain: true, back: dir < 0 },
    { kind: 'washer', owner, x: p.x, y: p.y, z: root, rInner: r, rOuter: Math.max(DIAL_STUD_RADIUS, r + 0.15), thickness: Math.abs(wheelFace - root), back: dir < 0 },
  ];
}

/** 분침 축: 센터 아버 끝에 씌우듯 압입한 컵(바깥 반지름·아래 끝·윗면·속바닥 z)에서 막대가 솟아 분침 허브까지 간다. */
const MINUTE_POST = { cup: 1.2, bottom: 16.51, top: 16.67, floor: 16.58 } as const;
/** 문 디스크를 문 디스크 관에 끼우는 보어. */
export const MOON_DISC_BORE = handPipe(PIPES.moonDisc.level).bore;

// ────────────────────────────────────────────────────────────────────────────
// 조립
// ────────────────────────────────────────────────────────────────────────────

export interface HandWorksHandle {
  group: THREE.Group;
  parts: PartEntry[];
  hardware: HardwareSpec[];
  /** 그래프 노드 id → 그 각으로 도는 메시. */
  objects: ReadonlyMap<string, THREE.Object3D>;
}

const SECONDS_PINION_THETA = Math.atan2(SECONDS_ARBOR.y - CHRONO_POS.fourthArbor[1], SECONDS_ARBOR.x - CHRONO_POS.fourthArbor[0]);

/** 줄의 첫 아이들러가 선 방향. 구동 축·끝 축의 휠은 물리는 상대와 같은 높이에 놓는다. */
const firstDir = (r: Run): 1 | -1 => (r.idlers.length > 0 ? SEATS[r.idlers[0].seat].dir : 1);
const lastDir = (r: Run): 1 | -1 => (r.idlers.length > 0 ? SEATS[r.idlers[r.idlers.length - 1].seat].dir : 1);
const endNode = (r: Run): string => (
  r.pipe === undefined ? onShaft(r.key) : SLIPS[r.pipe] ? `hand:${r.key}:end` : `handPipe:${r.pipe}`
);

/** 핸드 웍스 부품을 만들어 배치한다. 그래프 배선은 registerHandWorks가 맡는다. */
export function buildHandWorks(mats: WatchMaterials): HandWorksHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const hardware: HardwareSpec[] = [];
  const objects = new Map<string, THREE.Object3D>();

  for (const train of TRAINS) {
    const owner = train.id;
    const body = new THREE.Group();
    group.add(body);
    parts.push({
      id: owner, object: body, nameKo: train.nameKo, description: train.description,
      explodeOffset: new THREE.Vector3(...train.explode), groupId: train.groupId,
    });
    const place = (node: string, geometry: THREE.BufferGeometry, x: number, y: number, z: number, mat: THREE.Material = mats.wheel): void => {
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.position.set(x - body.position.x, y - body.position.y, z);
      body.add(mesh);
      objects.set(node, mesh);
    };
    // 이륜 없이 관 하나뿐인 열은 그 관의 축이 부품의 원점이다.
    const [first] = train.runs;
    if (train.runs.length === 1 && first.idlers.length === 0 && first.from.bore === undefined) body.position.set(first.to.x, first.to.y, 0);

    for (const run of train.runs) {
      // 구동 축의 휠. 스터드에 선 구동 부품에는 슬리브로 이어 한 몸으로 돈다.
      const { from, to } = run;
      if (from.bore !== undefined) {
        const [teeth, slot] = from.wheel;
        const z = midZ(slot, firstDir(run));
        let geometry = handWheelGeometry(teeth, from.bore);
        if (from.sleeveFrom !== undefined) {
          // 위로 선 스터드에서는 와셔가 휠을 덮고, 매달린 스터드에서는 슬리브가 판까지 닿아 휠이 밀리지 않는다.
          const { face, dir } = SEATS[run.idlers[0].seat];
          const end = dir > 0 || from.sleeveOuter ? 0 : face + dir * 0.02 - z;
          geometry = mergeSolids([geometry, tube(from.bore, from.sleeveOuter ?? SLEEVE_RADIUS, from.sleeveFrom - z, end)]);
          if (dir > 0) hardware.push(...stopWashers({ [owner]: from }, slot + HAND_WHEEL_THICKNESS + 0.01));
        }
        place(`hand:${run.key}:0`, geometry, from.x, from.y, z);
      }
      // 아이들러: 판에 압입한 스터드 둘레를 슬리브째 돈다. 끝의 와셔가 빠지지 않게 막는다.
      run.idlers.forEach((a, i) => {
        const { face, dir } = SEATS[a.seat];
        const zs = a.wheels.map(([, slot]) => midZ(slot, dir));
        const z = zs[0];
        const far = dir > 0 ? Math.max(...zs) : Math.min(...zs);
        const solids = a.wheels.map(([teeth], k) => handWheelGeometry(teeth, STUD_BORE).clone().translate(0, 0, zs[k] - z));
        if ((!a.shared || a.shared === 'lower') && !a.bare) solids.push(tube(STUD_BORE, SLEEVE_RADIUS, face + dir * 0.02 - z, far - z));
        place(`hand:${run.key}:${i + 1}`, solids.length > 1 ? mergeSolids(solids) : solids[0], a.x, a.y, z);
        if (a.bare) hardware.push(...stopWashers({ [owner]: a }, z - dir * (HAND_WHEEL_THICKNESS / 2 + 0.09), DIAL_STUD_RADIUS, dir < 0));
        if (a.shared === 'lower' || a.shared === 'middle') return;
        const end = far + dir * (HAND_WHEEL_THICKNESS / 2 + 0.01);
        const root = face + dir * 0.005;
        hardware.push(
          { kind: 'stud', owner, x: a.x, y: a.y, z: root, r: DIAL_STUD_RADIUS, height: Math.abs(end + dir * 0.1 - root), plain: true, back: dir < 0 },
          ...stopWashers({ [owner]: a }, end, DIAL_STUD_RADIUS, dir < 0),
        );
      });
      // 끝 휠: 바늘 관이나 관통축에 박힌다.
      const [teeth, slot] = to.wheel;
      const z = midZ(slot, lastDir(run));
      if (run.pipe === undefined) {
        place(endNode(run), handWheelGeometry(teeth, PLATE_ARBOR_BORE), to.x, to.y, z);
        if (run.tip) {
          const { level, end } = PIPES[run.tip];
          place(`handPipe:${run.tip}`, tube(PLATE_ARBOR_BORE, handPipe(level).outer, -TIP_PIPE_LENGTH, 0), to.x, to.y, end, mats.polishedSteel);
        }
        continue;
      }
      const p = PIPES[run.pipe];
      const { inner, outer } = handPipe(p.level);
      // 관은 바로 안쪽 관에 박힌 휠(그 관이 다른 열을 돌리는 휠까지)의 바로 위로 내려가 얹힌다. 맨 안쪽 관은 핀의 칼라가 받친다.
      const inward = Object.keys(PIPES).find((key) => {
        const q = PIPES[key as PipeKey];
        return q.x === p.x && q.y === p.y && q.dir === p.dir && q.level === p.level - 1;
      });
      const under = TRAINS.flatMap((t) => t.runs).flatMap((r) => [
        ...(r.pipe === inward ? [p.dir * r.to.wheel[1]] : []), ...(r.driver === `handPipe:${inward}` ? [p.dir * r.from.wheel[1]] : []),
      ]);
      const foot = inward && under.length > 0
        ? midZ(p.dir * Math.max(...under), p.dir) + p.dir * (HAND_WHEEL_THICKNESS / 2 + 0.05) - z : -p.dir * (HAND_WHEEL_THICKNESS / 2);
      const pipe = tube(inner, outer, foot, p.end - z);
      if (SLIPS[run.pipe]) {
        place(endNode(run), handWheelGeometry(teeth, outer + 0.005), to.x, to.y, z);
        place(`handPipe:${run.pipe}`, pipe, to.x, to.y, z, mats.polishedSteel);
      } else {
        place(endNode(run), mergeSolids([handWheelGeometry(teeth, inner), pipe]), to.x, to.y, z);
      }
    }
  }

  // 분침 축: 센터 아버(캐논 피니언과 한 몸)의 끝에서 분침까지.
  {
    const { cup, bottom, top, floor } = MINUTE_POST;
    const bore = arborBore({ arborRadius: CENTER_ARBOR_RADIUS });
    const { outer } = handPipe(0);
    const { x, y, end } = PIPES.minute;
    const b = new SolidBuilder();
    pushRevolved(b, [
      [0, floor - bottom], [bore, floor - bottom], [bore, 0], [cup, 0], [cup, top - bottom], [outer, top - bottom], [outer, end - bottom], [0, end - bottom],
    ], ringSteps(cup));
    const post = new THREE.Mesh(b.build(), mats.polishedSteel);
    post.position.set(x, y, bottom);
    group.add(post);
    parts.push({
      id: 'handMinutePost', object: post, nameKo: '분침 축', groupId: 'A', explodeOffset: new THREE.Vector3(0, 0, 25),
      description: '센터 아버 끝에 압입된 가는 축이다. 중앙에 겹쳐 도는 관들 한가운데를 지나 맨 위의 분침을 캐논 피니언과 함께 돌린다.',
    });
    objects.set('handPipe:minute', post);
  }

  // 초침 피니언과 그 축: 리피터 플레이트와 앞 플레이트의 구멍이 잡는다.
  const S = SECONDS_ARBOR;
  const pinion = new THREE.Mesh(createGearGeometry({
    module: S.module, teeth: S.teeth, thickness: S.thickness, boreRadius: PLATE_ARBOR_BORE,
  }), mats.pinion);
  pinion.position.set(S.x, S.y, S.z);
  parts.find((p) => p.id === 'handSecondsTrain')!.object.add(pinion);
  objects.set(SECONDS_PINION_NODE, pinion);
  const shaft = (owner: string, at: { x: number; y: number }, zTop: number, zBottom: number, collars: readonly number[]): void => {
    hardware.push(
      { kind: 'arbor', owner, x: at.x, y: at.y, zTop, zBottom, r: 1, top: 'plain', bottom: 'plain' },
      ...collars.map((z): HardwareSpec => (
        { kind: 'washer', owner, x: at.x, y: at.y, z, rInner: ARBOR_BODY_RATIO, rOuter: 0.56, thickness: 0.1 }
      )),
    );
  };
  shaft('handSecondsTrain', S, 16.76, S.z - S.thickness / 2 - 0.02, [BRIDGE_FACES.repeaterPlate[0] - 0.12, FRONT_PLATE_INNER_Z - 0.12]);

  // 관통축: 앞 플레이트와 뒤 플레이트(또는 발 브릿지)의 구멍에서 돌고, 두 판이 마주 보는 면의 칼라 둘이 앞뒤로 밀리지 않게 잡는다.
  // 앞 플레이트에만 매달린 축은 그 판의 양면에 칼라를 둔다. 축의 끝은 다음 열의 첫 휠을 싣는 데까지 뻗는다.
  for (const train of TRAINS) {
    for (const run of train.runs) {
      if (run.pipe !== undefined) continue;
      const tips = new Map(TRAINS.flatMap((t) => t.runs).filter((r) => r.driver === onShaft(run.key)).map((r) => {
        const dir = firstDir(r);
        return [dir, midZ(r.from.wheel[1], dir) + dir * (HAND_WHEEL_THICKNESS / 2 + 0.02)];
      }));
      const top = run.tip ? PIPES[run.tip].end - 0.03 : tips.get(1) ?? FRONT_PLATE_OUTER_Z - 0.02;
      const collar = FRONT_PLATE_INNER_Z - 0.12;
      if (run.to.hung) {
        shaft(train.id, run.to, top, run.to.wheel[1] - 0.02, [collar, FRONT_PLATE_OUTER_Z + 0.02]);
        continue;
      }
      const [bottom, seat] = run.to.foot ? BRIDGE_FACES[run.to.foot] : [BACK_PLATE_OUTER_Z, BACK_PLATE_INNER_Z];
      shaft(train.id, run.to, top, tips.get(-1) ?? Math.min(bottom, run.to.wheel[1]) + 0.02, [collar, seat + 0.02]);
    }
  }

  hardware.push(...PINS.flatMap(pipePin));

  return { group, parts, hardware, objects };
}

// ────────────────────────────────────────────────────────────────────────────
// 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 핸드 웍스를 그래프에 배선한다. 구동 축들이 모두 등록된 뒤에 부른다. */
export function registerHandWorks(graph: MechanismGraph, handle: HandWorksHandle): void {
  const at = (id: string): THREE.Object3D | undefined => handle.objects.get(id);
  graph.add(new GearNode({
    id: SECONDS_PINION_NODE, driverId: 'fourthWheel', driverTeeth: 24, teeth: SECONDS_ARBOR.teeth,
    theta: SECONDS_PINION_THETA, object: at(SECONDS_PINION_NODE),
  }));
  graph.add(new GearNode({
    id: 'handPipe:minute', driverId: MOTION_WORKS_IDS.cannonPinion, driverTeeth: 1, teeth: 1, coaxial: true, object: at('handPipe:minute'),
  }));
  for (const run of TRAINS.flatMap((t) => t.runs)) {
    let driverId = run.driver;
    if (run.from.bore !== undefined) {
      const id = `hand:${run.key}:0`;
      graph.add(new GearNode({ id, driverId, driverTeeth: run.from.wheel[0], teeth: run.from.wheel[0], coaxial: true, object: at(id) }));
      driverId = id;
    }
    let from: { x: number; y: number } = run.from;
    let driverTeeth = run.from.wheel[0];
    let { innerGap } = run.from;
    const mesh = (id: string, to: { x: number; y: number }, teeth: number): void => {
      graph.add(new GearNode({
        id, driverId, driverTeeth, teeth, theta: Math.atan2(to.y - from.y, to.x - from.x), innerGap, object: at(id),
      }));
      innerGap = undefined;
      driverId = id;
      from = to;
    };
    run.idlers.forEach((a, i) => {
      mesh(`hand:${run.key}:${i + 1}`, a, a.wheels[0][0]);
      driverTeeth = (a.wheels[1] ?? a.wheels[0])[0];
    });
    mesh(endNode(run), run.to, run.to.wheel[0]);
    if (run.tip) {
      const id = `handPipe:${run.tip}`;
      graph.add(new GearNode({ id, driverId, driverTeeth: 1, teeth: 1, coaxial: true, object: at(id) }));
    }
    const slip = run.pipe && SLIPS[run.pipe];
    if (slip) graph.add(new SlipNode({ id: `handPipe:${run.pipe}`, driverId, key: slip, object: at(`handPipe:${run.pipe}`) }));
  }
}

/** 관마다의 각(rad, 그 관이 뚫고 나가는 다이얼 쪽에서 볼 때 반시계 +). */
export function readHandPipes(out: ReadonlyMap<string, number>): Record<PipeKey, number> {
  const entries = Object.entries(PIPES).map(([key, p]) => [key, p.dir * (out.get(`handPipe:${key}`) ?? 0)]);
  return Object.fromEntries(entries) as Record<PipeKey, number>;
}
