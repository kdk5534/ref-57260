// 크라운 스템의 세 자리 전환(와인딩 피니언·슬라이딩 클러치·요크·세팅 레버·세팅 로커)과 무브먼트·타격 배럴을 갈라 감는 트레인, 라체·클릭을 담당하는 키리스 웍스 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  bladeGeometry, createFlatPartGeometry, arcLineTo, detailSteps, slabGeometry, PIVOT_HOLE_RADIUS, PIVOT_EYE_RADIUS, SPRING_PIN_HOLE,
} from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { CASE_DIMENSIONS, PUSHER_COLLAR, PUSHER_ROD, revolveSolid } from '../../geometry/caseParts';
import { tube } from '../../geometry/handWheel';
import { capsuleLoop, discLoop, loopShape, unionShape } from '../../geometry/outlineUnion';
import { ARBOR_BODY_RATIO, ARBOR_FIT_CLEARANCE, SCREW_SIZES } from '../../geometry/hardware';
import { meshedAngle } from '../graph';
import type { PartEntry } from '../assembly';
import {
  clickFoot, clickGeometry, clickPostGeometry, CrownClickDriver, CLICK_Z, ratchetGeometry, type CrownClick,
} from './crownClicks';
import {
  arborBore, springPins, stopWashers, studAxles, studScrews, BRIDGE_FACES, DIAL_STUD_RADIUS, FRONT_PLATE_OUTER_Z, type HardwareSpec, type ScrewSpec,
} from './hardware';
import { MOTION_WORKS_TEETH, MOTION_WORKS_MODULE, MOTION_WORKS_MINUTE_ARBOR } from './motionWorks';
import {
  clutchAt, detentSector, detentSwing, indicatorAngle, positionLeverAngle, positionLeverShape, rockerPinionAt, settingLeverAngle, settingLeverShape,
  settingRockerAngle, settingRockerShape, yokeAngle, yokeShape,
  CAM_PIN, CLUTCH_Y, CONTACT_GAP, CROWN_INDICATOR, DETENT_BLADE, INDICATOR_ARM_TIP, ROCKER_FREE_PULL, SETTING_AXES, SETTING_DETENT, SETTING_LEVER,
  SETTING_MODULE, SETTING_ROCKER, SETTING_TEETH, STEM_GROOVE, STEM_PULL, YOKE, type CrownMode,
} from './settingLayout';

/** 감기 트레인과 다이얼 쪽 세팅 물림(세팅 휠 1 피니언 → 세팅 휠 2 → 미닛 휠)의 모듈(mm). */
export const KEYLESS_MODULE = 0.5;

/**
 * 스템 축의 z(mm). 크라운·펜던트·보우와 같은 축이고 케이스 두께의 한가운데다.
 * 스템(Y축)과 휠(Z축)은 직각으로 만나므로 같은 평면에 둘 수 없다(Q8e). 크라운 휠은 스템 밑(WINDING_Z), 세팅 중간 휠은
 * 스템 위(SETTING_Z)에 눕고, 이빨 띠만 와인딩 피니언·클러치의 이끝에 걸친다.
 */
export const KEYLESS_Z = 0;
/** 무브먼트 배럴을 감는 휠들(크라운 휠·전달 휠·라체 휠) 평면(mm). 배럴 대기어(z −0.9)와 센터 휠(−2.3) 밑이다. */
export const WINDING_Z = -2.8;
/** 타격 배럴을 감는 휠들의 평면(mm). 크로노그래프 브릿지 윗면(−4.55)과 라체 휠·타격 브릿지 밑면(−3.6) 사이다. */
export const STRIKING_WINDING_Z = -3.9;
/** 감기 전환 요크 판의 평면(mm). 크라운 휠 바로 위, 클러치 밑이다. */
const ROCKER_Z = -2.2;
/** 세팅 중간 휠과 세팅 휠 1의 아래 휠이 도는 평면(mm). */
export const SETTING_Z = 1.97;
/** 세팅 휠 2가 미닛 휠과 맞물리는 다이얼 쪽 평면(mm). motionWorks의 미닛 휠 z와 같다. */
export const SETTING_UPPER_Z = 16.05;
/** 요크·세팅 레버·요크 스프링이 놓이는 평면(두께 중심, mm). 스템 윗면(0.8)과 세팅 중간 휠 밑면(1.72) 사이다. */
const LEVER_Z = 1.05;

/** 스템 축의 x. 크라운이 12시 방향(+Y)이라 스템은 Y축을 따라 들어온다. */
export const STEM_X = 0;

/** 잇수. 감기 비(무브먼트 10 : 26, 타격 10 : 32, 알람 10 : 22 × 13 : 16)와 세팅 비(10 : 15, 12 : 32)는 중간 휠 잇수와 무관하다. */
export const KEYLESS_TEETH = {
  windingPinion: 10,
  slidingClutch: 10,
  crownWheel: 22,
  goingWindingPinion: 10,
  intermediateWheel: 32,
  ratchetWheel: 26,
  strikingWindingPinion: 18,
  strikingWindingWheel1: 41,
  strikingWindingWheel2: 10,
  strikingRatchetWheel: 32,
  alarmWindingPinion: 10,
  alarmWindingWheel: 22,
  alarmWindingWheelPinion: 13,
  alarmRatchetWheel: 16,
  settingIdler: SETTING_TEETH.idler,
  settingTimePinion: SETTING_TEETH.time,
  settingZonePinion: SETTING_TEETH.zone,
  settingWheel1: SETTING_TEETH.wheel,
  settingWheel1Pinion: 12,
  settingWheel2: 32,
} as const;

/** 세팅 위치에서 크라운 한 바퀴에 바늘이 도는 분. 클러치 → 세팅 휠 1 → 미닛 휠 → 캐논 피니언의 잇수비다. */
export const MINUTES_PER_CROWN_TURN = 60 * (KEYLESS_TEETH.slidingClutch / KEYLESS_TEETH.settingWheel1)
  * (KEYLESS_TEETH.settingWheel1Pinion / MOTION_WORKS_TEETH.cannonPinion);

const pitchRadius = (teeth: number, module = KEYLESS_MODULE): number => (teeth * module) / 2;

/** a에서 ra, b에서 rb 떨어진 점(두 휠에 함께 물리는 휠의 중심). side는 a → b를 볼 때 왼쪽(+1)·오른쪽(−1)이다. */
function meshPoint(a: THREE.Vector2, ra: number, b: THREE.Vector2, rb: number, side: 1 | -1): THREE.Vector2 {
  const d = a.distanceTo(b);
  const along = (ra * ra - rb * rb + d * d) / (2 * d);
  const off = side * Math.sqrt(ra * ra - along * along);
  const u = b.clone().sub(a).divideScalar(d);
  return new THREE.Vector2(a.x + u.x * along - u.y * off, a.y + u.y * along + u.x * off);
}

/**
 * 스템과 직각인 두 휠은 이 사이의 골이 이뿌리로 갈수록 좁다. 피니언·클러치 이의 안쪽 끝이 골이 넓은 이끝 쪽에만
 * 걸치도록 중심을 스템 안쪽 끝으로 내린 자리다(Q8e 스캔: 간섭 0, 반 피치 어긋나면 0.38 / 0.27 파고든다).
 */
const P_CROWN_WHEEL = new THREE.Vector2(STEM_X, 28.2);
/** 라체 휠 둘은 무브먼트 배럴 1·2의 아버와, 타격 감기 휠은 타격 배럴과 동축이다. */
const P_RATCHET_WHEEL_A = new THREE.Vector2(-14.28, 10.958);
const P_RATCHET_WHEEL = new THREE.Vector2(14.28, 10.958);
const P_STRIKING_RATCHET = new THREE.Vector2(-24, -10);
const P_ALARM_RATCHET = new THREE.Vector2(25, -8);
/** 두 라체 휠에 함께 물리는 전달 휠. 크라운 휠과는 이끝이 닿지 않는다(틈 0.23). */
const P_INTERMEDIATE_WHEEL = meshPoint(
  P_RATCHET_WHEEL_A, pitchRadius(KEYLESS_TEETH.ratchetWheel) + pitchRadius(KEYLESS_TEETH.intermediateWheel),
  P_RATCHET_WHEEL, pitchRadius(KEYLESS_TEETH.ratchetWheel) + pitchRadius(KEYLESS_TEETH.intermediateWheel), 1,
);
/**
 * 감기 전환 요크에 실린 두 피니언이 물려 있을 때의 자리. 둘 다 크라운 휠 둘레를 돌며 늘 크라운 휠에 물려 있고, 크라운 휠이
 * 시계 방향으로 돌면 요크가 끌려가 오른쪽 피니언이 전달 휠에, 반대로 돌면 왼쪽 피니언이 타격 감기 휠 1에 물린다.
 */
const P_GOING_PINION = meshPoint(
  P_CROWN_WHEEL, pitchRadius(KEYLESS_TEETH.crownWheel) + pitchRadius(KEYLESS_TEETH.goingWindingPinion),
  P_INTERMEDIATE_WHEEL, pitchRadius(KEYLESS_TEETH.goingWindingPinion) + pitchRadius(KEYLESS_TEETH.intermediateWheel), 1,
);
const P_STRIKING_PINION = meshPoint(
  P_CROWN_WHEEL, pitchRadius(KEYLESS_TEETH.crownWheel) + pitchRadius(KEYLESS_TEETH.strikingWindingPinion),
  P_RATCHET_WHEEL_A, pitchRadius(KEYLESS_TEETH.strikingWindingPinion) + pitchRadius(KEYLESS_TEETH.strikingWindingWheel1), -1,
);
/** 무브먼트 쪽에서 타격 쪽으로 요크가 도는 각(rad). 절반쯤 돌면 두 피니언이 모두 상대 이끝에서 벗어난다. */
export const ROCKER_SWING = (15 * Math.PI) / 180;
/** 알람 크라운 스템의 방향각(rad). 스템은 z 0에서 케이스 중심을 향한다(caseExterior.ts의 alarmCrown 자리). */
export const ALARM_STEM_THETA = (330 * Math.PI) / 180;
/** 알람 감기 휠은 스템 바로 위에 누워 있고, 그 축에 끼운 피니언이 배럴 래칫 위의 감기 휠에 물린다. */
const P_ALARM_WINDING = (() => {
  const u = new THREE.Vector2(Math.cos(ALARM_STEM_THETA), Math.sin(ALARM_STEM_THETA));
  const d = pitchRadius(KEYLESS_TEETH.alarmWindingWheelPinion) + pitchRadius(KEYLESS_TEETH.alarmRatchetWheel);
  return u.multiplyScalar(P_ALARM_RATCHET.dot(u) + Math.sqrt(d * d - P_ALARM_RATCHET.cross(u) ** 2));
})();
const P_SETTING_IDLER = new THREE.Vector2(...SETTING_AXES.idler);
const P_SETTING_WHEEL_1 = new THREE.Vector2(...SETTING_AXES.wheel);

/** XY 배치(mm). 평행축 물림의 축간거리는 모두 두 피치 반지름의 합이고, 스템과 직각인 두 휠은 중심이 스템 축 위에 있다. */
export const KEYLESS_POS = {
  windingPinionY: 34.4,
  /** 클러치 이(아래쪽 끝) 중심 y — 감기 위치. 이는 세팅 중간 휠 이끝(30.14) 밖에 있다. */
  clutchWindingY: CLUTCH_Y.winding,
  /** 클러치 이 중심 y — 당긴 두 자리. 이가 세팅 중간 휠의 이빨 띠 위로 들어온다. */
  clutchSettingY: CLUTCH_Y.setting,
  crownWheel: P_CROWN_WHEEL,
  goingWindingPinion: P_GOING_PINION,
  intermediateWheel: P_INTERMEDIATE_WHEEL,
  ratchetWheelA: P_RATCHET_WHEEL_A,
  ratchetWheel: P_RATCHET_WHEEL,
  strikingWindingPinion: P_STRIKING_PINION,
  /** 배럴 1 아버 둘레에서 헛도는 휠. 라체 휠 A 밑층이다. */
  strikingWindingWheel1: P_RATCHET_WHEEL_A,
  strikingWindingWheel2: meshPoint(
    P_RATCHET_WHEEL_A, pitchRadius(KEYLESS_TEETH.strikingWindingWheel1) + pitchRadius(KEYLESS_TEETH.strikingWindingWheel2),
    P_STRIKING_RATCHET, pitchRadius(KEYLESS_TEETH.strikingWindingWheel2) + pitchRadius(KEYLESS_TEETH.strikingRatchetWheel), 1,
  ),
  strikingRatchetWheel: P_STRIKING_RATCHET,
  alarmWindingWheel: P_ALARM_WINDING,
  alarmRatchetWheel: P_ALARM_RATCHET,
  settingIdler: P_SETTING_IDLER,
  settingWheel1: P_SETTING_WHEEL_1,
  settingWheel2: meshPoint(
    MOTION_WORKS_MINUTE_ARBOR,
    pitchRadius(MOTION_WORKS_TEETH.minuteWheel, MOTION_WORKS_MODULE) + pitchRadius(KEYLESS_TEETH.settingWheel2),
    P_SETTING_WHEEL_1, pitchRadius(KEYLESS_TEETH.settingWheel1Pinion) + pitchRadius(KEYLESS_TEETH.settingWheel2), 1,
  ),
  /** 세팅 휠 2가 물리는 미닛 휠 아버(motionWorks와 같은 값). */
  minuteArbor: MOTION_WORKS_MINUTE_ARBOR,
} as const;

/** 스템 반지름과 단(스템 로컬 y, 감기 위치 = 케이스 좌표). 세팅 레버 핀이 드는 홈이 있고, 속은 크로노 푸셔의 대가 지난다. */
const STEM = {
  radius: 0.8, grooveRadius: 0.5,
  innerEnd: 27.2, groove: STEM_GROOVE,
  /** 크라운 보어 바닥(61.1)에 0.01 못 미치는 바깥 끝. */
  outerEnd: 61.09,
} as const;
/**
 * 스템 코크: 스템 안쪽 끝을 잡는 고리(y 구간, 안팎 반지름)와, 고리에서 옆으로 나가 키리스 브릿지까지 올라가는 기둥(mm). 크라운을 다
 * 당겨도 스템의 끝이 고리 안에 1mm 남는다.
 */
const STEM_COCK = { y: [28.2, 29.6], bore: 0.83, outer: 1.3, half: 0.35, post: new THREE.Vector2(-2.85, 31.2), head: 0.6 } as const;
/** 와인딩 피니언 이 길이(mm). */
const PINION_LENGTH = 1.4;
/** 클러치의 축 방향 단(이 중심 기준, +가 크라운 쪽, mm): 이 → 요크 홈 → 칼라 → 캐슬 이빨. */
const CLUTCH = { spur: 0.9, neckEnd: 1.25, collarEnd: 1.75, castleEnd: 2.25, neckRadius: 1.2, collarRadius: 1.9 } as const;
/** 캐슬 이빨(클러치와 와인딩 피니언이 마주 보는 끝 면의 이). 클러치 이와 잇수가 같아 한 피치를 돌려도 모양이 같다. */
const CASTLE = { teeth: 10, inner: 1.05, outer: 1.65, halfAngle: (8.6 * Math.PI) / 180, height: 0.5 } as const;

/**
 * 당길 때 클러치가 세팅 중간 휠의 골을 찾아 도는 구간(미끄러진 거리, mm). 캐슬 이빨이 피니언에서 빠진 뒤(0.47)부터
 * 클러치 이가 중간 휠 이끝에 닿기 전(0.83)까지다.
 */
const CLUTCH_SEEK = [0.5, 0.8] as const;

/** 요크·세팅 레버·요크 스프링의 두께(mm). */
const LEVER_THICKNESS = 0.4;
const YOKE_SPRING_THICKNESS = 0.3;
/** 요크 스프링: 발(고정단)에서 뻗은 판 끝이 요크 팔 아랫변을 받친다. */
const YOKE_SPRING = { foot: new THREE.Vector2(8.6, 28.9), length: 5.0, footRadius: 0.45, tip: 0.1 } as const;
/** 요크 스프링의 핀을 싣는 기둥의 반지름(mm). */
const YOKE_SPRING_POST = 0.4;

/** 요크 각이 주어졌을 때 요크 스프링의 방향각(rad). 판 끝이 요크 팔 아랫변에 CONTACT_GAP만큼 떨어져 붙는다. */
function yokeSpringAngle(yoke: number): number {
  const n = new THREE.Vector2(Math.sin(yoke), -Math.cos(yoke));
  const reach = YOKE.half + YOKE_SPRING.tip + CONTACT_GAP - YOKE_SPRING.foot.clone().sub(new THREE.Vector2(...YOKE.pivot)).dot(n);
  return Math.atan2(n.y, n.x) - Math.acos(reach / YOKE_SPRING.length);
}

/**
 * 스템 위에서 직각으로 만나는 두 물림의 위상. 크라운 휠은 피니언 밑(−Z)에서, 세팅 중간 휠은 클러치 위(+Z)에서 만나고,
 * 스템 쪽 이가 x = 0을 지날 때 휠의 골이 x = 0에 온다. 두 이는 접점에서 같은 x 방향으로 움직인다.
 */
export function crownWheelAngle(pinionAngle: number): number {
  const t = KEYLESS_TEETH;
  return (pinionAngle - Math.PI / 2) * (t.windingPinion / t.crownWheel) + Math.PI / 2 - Math.PI / t.crownWheel;
}
/** crownWheelAngle의 역함수. */
function windingPinionAngle(crownWheel: number): number {
  const t = KEYLESS_TEETH;
  return (crownWheel - Math.PI / 2 + Math.PI / t.crownWheel) * (t.crownWheel / t.windingPinion) + Math.PI / 2;
}
/** 스템 위(+Z)에 누운 휠이 정하는 스템 피니언의 각. 각은 스템이 +Y인 좌표에서 잰다. */
function pinionUnder(wheelAngle: number, wheelTeeth: number, pinionTeeth: number): number {
  return Math.PI * 1.5 - (wheelTeeth / pinionTeeth) * (wheelAngle + Math.PI / wheelTeeth - Math.PI / 2);
}
export function clutchMeshAngle(idlerAngle: number): number {
  return pinionUnder(idlerAngle, KEYLESS_TEETH.settingIdler, KEYLESS_TEETH.slidingClutch);
}

/** 크라운을 한 자리 당기거나 미는 시간(초). */
export const CLUTCH_SLIDE_SECONDS = 0.15;
/** 감는 방향을 바꿨을 때 전환 요크가 건너가는 시간(초). */
export const ROCKER_SWING_SECONDS = 0.12;

/**
 * 두 물림 a·b 사이를 e(0~1)로 옮겨 가는 이빨 한 줄의 각. 양 끝에서는 그쪽 물림을 그대로 따르고, 그동안 반대쪽은 가장
 * 가까운 이를 골라 둔다 — 옮겨 갈 때 반 피치보다 많이 돌지 않고, 어느 쪽에서도 각이 튀지 않는다.
 */
function toothSwitch(teeth: number): (a: number, b: number, e: number) => number {
  const pitch = (Math.PI * 2) / teeth;
  let ka = 0;
  let kb = 0;
  return (a, b, e) => {
    if (e <= 0) kb = Math.round((a + pitch * ka - b) / pitch);
    else if (e >= 1) ka = Math.round((b + pitch * kb - a) / pitch);
    return (a + pitch * ka) * (1 - e) + (b + pitch * kb) * e;
  };
}

/**
 * 요크가 건너가는 진행도(0~1)를 도는 몫과, 크라운 휠이 새로 물릴 이에 맞춰 도는 몫으로 가른다. 요크는 두 피니언이 다 빠진
 * 가운데에서 잠깐 머물고, 이는 그동안에만 맞춘다 — 물린 채로 이가 미끄러지지 않는다.
 */
function rockerPhases(progress: number): { swing: number; seek: number } {
  return {
    swing: (smoothStep(progress / 0.4) + smoothStep((progress - 0.6) / 0.4)) / 2,
    seek: smoothStep((progress - 0.4) / 0.2),
  };
}

/**
 * 요크가 swing(0.5~1)까지만 갈 수 있을 때의 진행도. 가운데에서는 크라운 휠이 타격 쪽 이에 맞춰 선 채로 머문다. 0.55 아래에서는 이끝이
 * 서로 닿지 않으므로 가운데에 선 것과 같다.
 */
function rockerReach(swing: number): number {
  let [lo, hi] = [0.6, 1];
  if (swing >= 1) return hi;
  if (swing < 0.55) return lo;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (rockerPhases(mid).swing > swing) hi = mid; else lo = mid;
  }
  return lo;
}

/** 클릭(폴)이 톱니 하나를 타 넘을 때의 최대 젖힘각(rad). */
export const CLICK_LIFT = 0.22;

function smoothStep(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/** 자리마다의 진행도. */
const CROWN_STEP: Readonly<Record<CrownMode, number>> = { winding: 0, zone: 1, setting: 2 };
/**
 * 진행도(0 = 감기, 1 = 제2시간대, 2 = 시각)에서 스템이 나온 거리(mm)와, 세팅 중간 휠이 새로 물릴 이에 맞춰 돈 비율(0~1). 둘째 걸음은
 * 로커의 두 피니언이 다 빠지는 데에서 잠깐 머물고, 이는 그동안에만 맞춘다.
 */
export function crownPull(progress: number): { pull: number; seek: number } {
  const p = progress - 1;
  if (p <= 0) return { pull: STEM_PULL.zone * smoothStep(progress), seek: 0 };
  const { pull: free } = ROCKER_FREE_PULL;
  return {
    pull: STEM_PULL.zone + (free - STEM_PULL.zone) * smoothStep(p / 0.4) + (STEM_PULL.setting - free) * smoothStep((p - 0.6) / 0.4),
    seek: smoothStep((p - 0.4) / 0.2),
  };
}

/**
 * 래칫 휠 각도에서 클릭(폴)의 젖힘각을 유도하는 순수 함수.
 * 톱니 주기의 sawtooth — 앞 70%에서 톱니 등을 타고 올라가고 나머지에서 골로 떨어진다.
 */
export function clickAngle(ratchetAngle: number, teeth: number, lift = CLICK_LIFT): number {
  const pitch = (Math.PI * 2) / teeth;
  const phase = ((ratchetAngle % pitch) + pitch) % pitch;
  const t = phase / pitch;
  return t < 0.7 ? lift * (t / 0.7) : lift * (1 - (t - 0.7) / 0.3);
}

/** 래칫 톱니의 골 반지름과 래칫 반지름의 드럼 반지름에 대한 비(createBarrel의 래칫과 같은 값). */
const RATCHET_ROOT_RATIO = 0.88;
const RATCHET_PER_DRUM = 0.55;
/** 클릭과 클릭 스프링의 두께(mm). 래칫 두께 안에 들어 드럼 덮개와 브릿지 밑면 사이에서 돈다. */
const CLICK_THICKNESS = 0.36;
const CLICK_SPRING_THICKNESS = 0.3;
/** 클릭 팔 끝쪽의 폭과, 팔 안쪽 변이 래칫 이끝원 밖으로 물러난 여유(mm). */
const CLICK_ARM_WIDTH = 0.7;
const CLICK_ARM_CLEARANCE = 0.25;
/** 클릭 스프링의 발이 피벗에서 바깥(클릭 로컬 +X)으로 떨어진 거리(mm). */
const CLICK_SPRING_OFFSET = 1.9;

/**
 * 클릭 한 세트의 배치. 클릭은 래칫과 같은 평면에 놓이고, 드럼 밖(나사 머리가 드럼 옆에 서는 자리)의 피벗에서
 * 래칫의 접선 방향으로 뻗어 부리 끝이 톱니 골에 든다 — 풀리려는 래칫이 톱니의 가파른 면으로 부리를 피벗 쪽으로 민다.
 * 클릭 로컬 좌표는 원점이 피벗, +Y가 부리 끝 방향, +X가 래칫 바깥 방향이다.
 */
export function clickLayout(spec: ClickSpec): {
  pivot: THREE.Vector2; length: number; depth: number; tipAngle: number; lift: number; phase: number;
} {
  const depth = spec.radius * (1 - RATCHET_ROOT_RATIO);
  // 부리 끝은 골 바닥에서 0.035 떠 있다(겹친 면을 만들지 않는다).
  const tipRadius = spec.radius * RATCHET_ROOT_RATIO + 0.035;
  const pivotRadius = spec.radius / RATCHET_PER_DRUM + 0.75;
  const tipAngle = spec.bearing + Math.acos(tipRadius / pivotRadius);
  const length = Math.sqrt(pivotRadius * pivotRadius - tipRadius * tipRadius);
  return {
    pivot: new THREE.Vector2(
      spec.center.x + pivotRadius * Math.cos(spec.bearing), spec.center.y + pivotRadius * Math.sin(spec.bearing),
    ),
    length,
    depth,
    tipAngle,
    // 톱니 하나를 넘을 때 부리 끝이 톱니 높이만큼 바깥으로 나가는 젖힘각.
    lift: depth / length,
    // 부리 끝이 골에 드는 래칫 각: 골은 이끝에서 0.7피치 뒤에 있다.
    phase: tipAngle - 0.7 * ((Math.PI * 2) / spec.teeth),
  };
}

/** 클릭 1세트가 붙는 래칫(배럴)의 제원. */
export interface ClickSpec {
  id: string;
  nameKo: string;
  description: string;
  /** 배럴 중심 (mm). */
  center: THREE.Vector2;
  /** 래칫 휠 반지름 (mm). */
  radius: number;
  /** 래칫 휠 z (mm). */
  z: number;
  /** 래칫 톱니 수. */
  teeth: number;
  /** 배럴 중심에서 본 클릭 피벗 방향각(rad). */
  bearing: number;
  /** 클릭과 그 스프링을 매다는 브릿지 밑면 z(mm). */
  face: number;
  groupId: PartEntry['groupId'];
}

export interface KeylessInput {
  /** 배럴이 시작부터 감긴 각(rad). 감기 트레인은 이 각에서 크라운까지 거슬러 정해진다. */
  movementWound: number;
  strikingWound: number;
  /** 전환 요크가 타격 쪽으로 갈 수 있는 끝(0.5 = 두 피니언이 다 빠진 가운데, 1 = 막지 않는다). 타격 감기 정지 지레가 정한다. */
  strikingLimit: number;
  alarmWound: number;
  /** 알람 크라운이 돌려 놓은 설정 관의 각(rad). */
  alarmSetting: number;
  /** 모션 웍스 미닛 휠의 각도(rad). 세팅 휠 1까지는 늘 이 휠에 물려 함께 돈다. */
  minuteWheelAngle: number;
  /** 제2시간대 전달 휠의 각도(rad). 크라운을 다 당기지 않은 동안 세팅 중간 휠이 여기에 이어져 있다. */
  zoneWheelAngle: number;
  mode: CrownMode;
  /** ClickSpec 순서와 같은 길이의 래칫 각도 배열(rad). 배럴을 감은 만큼 늘어난다. */
  ratchetAngles: readonly number[];
  dtSeconds: number;
}

export interface KeylessHandle {
  group: THREE.Group;
  parts: PartEntry[];
  /** 크라운이 선 자리. 0 = 감기, 1 = 제2시간대, 2 = 시각. */
  readonly crownProgress: number;
  /**
   * 스템과 크라운의 자전각(rad). 감기 위치에서는 감긴 배럴의 라체 휠에서, 당긴 자리에서는 제2시간대 전달 휠이나 미닛 휠에서 물림을
   * 거슬러 정해진다 — 크라운이 돈 만큼과 태엽이 감기거나 바늘이 돈 만큼이 늘 맞는다.
   */
  readonly stemAngle: number;
  /** 스템이 나온 거리(mm)와, 그만큼 옮겨진 크라운 위치 표시판이 창의 가운데에서 간 각(rad). */
  readonly stemTravel: number;
  readonly indicatorAngle: number;
  /** 알람 크라운의 자전각(rad). 알람 배럴의 감긴 각과 알람 설정 관의 각에서 정해진다. */
  readonly alarmStemAngle: number;
  /** ClickSpec 순서로, 클릭 부리가 톱니 골에 드는 래칫 각(rad). 감기 전 래칫이 서는 자리다. */
  readonly ratchetSeats: readonly number[];
  /**
   * 크라운을 돌리기 시작한다. 클러치가 그 자리에 미끄러져 들고, 감을 때는 전환 요크까지 그쪽으로 건너가 피니언이 물리면 true —
   * 그때까지 크라운은 요크만 끌고 태엽은 감기지 않는다.
   */
  engage(job: 'movement' | 'striking' | 'zone' | 'setting'): boolean;
  /** 타격 배럴이 가득 감겨 정지 지레가 타격 감기 피니언을 떼어 놓았는지. 이때 크라운을 더 돌리면 spinFree만큼 헛돈다. */
  readonly strikingReleased: boolean;
  /** 피니언이 빠진 채 크라운을 타격 쪽으로 turns바퀴 돌린다. 크라운 휠과 두 피니언만 돈다. */
  spinFree(turns: number): void;
  /** 알람 크라운을 감는 쪽이나 맞추는 쪽으로 돌리기 시작한다. 감기 휠을 step(rad)까지 돌려 클릭이 제 래칫에 걸리면 true. */
  engageAlarm(which: CrownClick, step: number): boolean;
  update(input: KeylessInput): void;
  /** 휠이 도는 스터드·아버, 요크·세팅 레버·클릭 4세트 피벗 고정 나사, 전환 요크의 멈춤 핀. */
  hardware: HardwareSpec[];
  /** 타격·알람 배럴의 감기 휠을 래칫에 조이는 나사. 휠과 함께 돌므로 자리는 휠 로컬 좌표다. */
  ratchetScrews: Array<{ parent: THREE.Object3D; specs: ScrewSpec[] }>;
}

function makeGear(
  teeth: number, thickness: number, mat: THREE.Material,
  opts: { module?: number; spokes?: number; bore?: number } = {},
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module: opts.module ?? KEYLESS_MODULE,
    teeth,
    thickness,
    boreRadius: opts.bore ?? 0,
    spokes: opts.spokes ?? 0,
  }), mat);
}

/** 타격 감기 휠 2의 아버 위 끝 z. 파워리저브의 타격 감기 피니언(윗면 −1.26) 바로 위다. */
const STRIKING_WINDING_ARBOR_TOP_Z = -1.24;
/** 크라운 휠·전달 휠·세팅 중간 휠이 도는 스터드의 반지름과 휠 두께(mm). */
export const WINDING_STUD_RADIUS = 0.8 * ARBOR_BODY_RATIO;
const WINDING_WHEEL_THICKNESS = 0.7;
export const SETTING_WHEEL_THICKNESS = 0.5;
const STRIKING_WINDING_THICKNESS = 0.4;
/**
 * 배럴 래칫 위에 붙는 감기 휠: 휠 두께와, 래칫에 앉아 나사 둘로 조이는 플랜지의 치수(mm). 휠이 플랜지보다 높아 나사
 * 머리가 휠 윗면 아래에 묻힌다. inner는 래칫 나사 머리를 비켜 두른다.
 */
const RATCHET_WHEEL_THICKNESS = 0.3;
const RATCHET_FLANGE = 0.32;
interface RatchetFlange { inner: number; screw: number; step: number; outer: number; spokes: number }
const STRIKING_FLANGE: RatchetFlange = { inner: 2.0, screw: 2.5, step: 3.0, outer: 3.3, spokes: 5 };
const ALARM_FLANGE: RatchetFlange = { inner: 1.6, screw: 2.05, step: 2.5, outer: 2.75, spokes: 0 };
const STRIKING_RATCHET_Z = STRIKING_WINDING_Z - (STRIKING_WINDING_THICKNESS - RATCHET_WHEEL_THICKNESS) / 2;
/** 알람 감기 휠과 그 피니언의 평면(mm). 휠은 스템 위, 피니언은 알람 브릿지와 배럴 사이다. */
export const ALARM_WINDING_Z = 2.8;
const ALARM_RATCHET_Z = -4.47;
/** 알람 감기 휠 아버의 보석 반지름 자리 값(mm). 보석 없이 알람 브릿지 둘의 구멍에서 돈다. */
export const ALARM_WINDING_ARBOR = 0.8;
/** 감기 아버의 위 끝 z. 설정 관의 피니언(알람 차동의 링 층) 바로 위다. */
const ALARM_ARBOR_TOP_Z = 12.5;
/** 알람 감기 피니언이 물리는 자리(케이스 중심에서, mm)와, 밴드 구멍에 드는 관의 바깥 끝·바깥 반지름. */
const ALARM_PINION = { radius: P_ALARM_WINDING.length() + 6.2, sleeveEnd: 40.2, sleeve: 0.97 } as const;
/** 타격 감기 휠 1의 허브가 내려앉는 z(mm). 배럴 1 아버의 밑 보석 바로 위다. */
const STRIKING_WHEEL_FOOT_Z = -4.44;
const GOING_PINION_THICKNESS = 0.5;

/**
 * 감기 전환 요크(mm, rad). 크라운 휠 스터드에서 도는 판에 피니언 기둥 둘과 꼬리가 뻗고, 꼬리가 브릿지에 박힌 핀 둘
 * 사이에서만 움직인다. 각은 무브먼트 쪽에 물린 자세 기준이다.
 */
const ROCKER = {
  thickness: 0.25, hub: 1.3, arm: 0.45, eye: 0.8, post: 0.4, flange: 0.75,
  tail: { angle: 0, length: 7.7, half: 0.35 },
  pin: { radius: 0.3, distance: 7.2 },
} as const;
/** 타격 감기 피니언의 기둥이 요크 위로 올라온 핀의 반지름과 위 끝의 z(mm). 배럴이 가득 감기면 정지 지레가 이 핀을 민다. */
export const ROCKER_PIN = { radius: 0.35, top: -1.05 } as const;
/** 보석 없이 끝나는 다이얼 쪽 축 끝의 z(motionWorks·hebrewCalendar와 같은 값). */
const DIAL_PIVOT_Z = 16.57;

/** 스템에 끼우는 부품의 보어 반지름(mm). */
const STEM_BORE = STEM.radius + ARBOR_FIT_CLEARANCE;

/** z0~z1에 선 캐슬 이빨 한 벌. 이 k의 중심선은 (k + phase) × 36°에 놓인다. */
function castleTeeth(z0: number, z1: number, phase: number): THREE.BufferGeometry[] {
  const { teeth, inner, outer, halfAngle } = CASTLE;
  return Array.from({ length: teeth }, (_, k) => {
    const a = ((k + phase) / teeth) * Math.PI * 2;
    const s = new THREE.Shape();
    s.moveTo(outer * Math.cos(a - halfAngle), outer * Math.sin(a - halfAngle));
    arcLineTo(s, 0, 0, outer, a - halfAngle, a + halfAngle);
    s.lineTo(inner * Math.cos(a + halfAngle), inner * Math.sin(a + halfAngle));
    arcLineTo(s, 0, 0, inner, a + halfAngle, a - halfAngle);
    s.closePath();
    return createFlatPartGeometry(s, z1 - z0, { chamfer: 0.03 }).translate(0, 0, (z0 + z1) / 2);
  });
}

/** 축이 스템(+Y)과 같은 부품: 로컬 Z로 세운 메시를 눕힌 그룹. 자식의 rotation.z가 스템 둘레 자전이다. */
function onStem(mesh: THREE.Mesh): THREE.Group {
  const pivot = new THREE.Group();
  pivot.rotation.x = -Math.PI / 2;
  pivot.add(mesh);
  return pivot;
}

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** 래칫 위에 붙는 감기 휠의 형상과 나사 자리. 원점은 휠 두께 중심이고 seat는 래칫 윗면의 z다. */
function ratchetTopWheel(teeth: number, flange: RatchetFlange, seat: number): { geometry: THREE.BufferGeometry; screws: Array<{ x: number; y: number; z: number }> } {
  const shape = new THREE.Shape().absarc(0, 0, flange.outer, 0, Math.PI * 2, false);
  const screws = [1, -1].map((s) => ({ x: s * flange.screw, y: 0, z: seat + RATCHET_FLANGE }));
  for (const s of screws) shape.holes.push(new THREE.Path().absarc(s.x, s.y, SCREW_SIZES.ratchet.shankRadius + 0.02, 0, Math.PI * 2, true));
  return {
    geometry: mergeSolids([
      createGearGeometry({ module: KEYLESS_MODULE, teeth, thickness: RATCHET_WHEEL_THICKNESS, boreRadius: flange.step, spokes: flange.spokes }),
      createFlatPartGeometry(shape, RATCHET_FLANGE, { bore: flange.inner, chamfer: 0.03, curveSegments: 48 })
        .translate(0, 0, seat + RATCHET_FLANGE / 2),
    ]),
    screws,
  };
}

/** 전환 요크의 팔 셋: 크라운 휠 축에서 본 끝점과 끝 반지름. 요크가 무브먼트 쪽에 있을 때의 자세다. */
function rockerArms(): Array<{ x: number; y: number; end: number; half: number }> {
  const { tail, eye, arm } = ROCKER;
  const going = P_GOING_PINION.clone().sub(P_CROWN_WHEEL);
  const striking = P_STRIKING_PINION.clone().sub(P_CROWN_WHEEL).rotateAround(new THREE.Vector2(), -ROCKER_SWING);
  const tip = tail.length - tail.half;
  return [
    { x: tip * Math.cos(tail.angle), y: tip * Math.sin(tail.angle), end: tail.half, half: tail.half },
    { x: striking.x, y: striking.y, end: eye, half: arm },
    { x: going.x, y: going.y, end: eye, half: arm },
  ];
}

/** 전환 요크 판: 허브(원점)에서 팔 셋이 뻗는다. 팔 끝은 피니언 기둥이 서는 둥근 눈이고 꼬리는 곧은 막대다. */
function rockerShape(): THREE.Shape {
  const { hub } = ROCKER;
  const s = new THREE.Shape();
  const arms = rockerArms().map((a) => ({ ...a, dir: (Math.atan2(a.y, a.x) + Math.PI * 2) % (Math.PI * 2) }));
  arms.forEach((a, i) => {
    const root = Math.asin(a.half / hub);
    const neck = Math.asin(a.half / a.end);
    if (i === 0) s.moveTo(hub * Math.cos(a.dir - root), hub * Math.sin(a.dir - root));
    arcLineTo(s, a.x, a.y, a.end, a.dir + Math.PI + neck, a.dir + Math.PI * 3 - neck);
    const next = i + 1 < arms.length ? arms[i + 1].dir - Math.asin(arms[i + 1].half / hub) : arms[0].dir + Math.PI * 2 - Math.asin(arms[0].half / hub);
    s.lineTo(hub * Math.cos(a.dir + root), hub * Math.sin(a.dir + root));
    arcLineTo(s, 0, 0, hub, a.dir + root, next);
  });
  s.closePath();
  return s;
}

/** 요크 스프링: 둥근 발(원점)에서 +X로 가늘어지며 뻗는 곧은 판. 끝이 반지름 tip으로 둥글다. */
function yokeSpringShape(): THREE.Shape {
  const { length, footRadius, tip } = YOKE_SPRING;
  const rootHalf = 0.17;
  const a = Math.asin(rootHalf / footRadius);
  const s = new THREE.Shape();
  s.moveTo(footRadius * Math.cos(a), rootHalf);
  arcLineTo(s, 0, 0, footRadius, a, Math.PI * 2 - a);
  s.lineTo(length, -tip);
  arcLineTo(s, length, 0, tip, -Math.PI / 2, Math.PI / 2);
  s.closePath();
  return s;
}

/**
 * 클릭(폴): 피벗 눈(원점)에서 +Y로 뻗은 팔과, 팔 끝에서 래칫 쪽(−X)으로 내민 부리. 부리 끝은 (0, length)다.
 * 팔 안쪽 변은 래칫 이끝원 밖으로 물러나 있고, 부리의 거는 면(+Y 쪽)은 반지름 방향에서 15°, 등(−Y 쪽)은 40° 기울어
 * 톱니의 가파른 면(33°)·완만한 면(57°)보다 가파르다 — 부리 끝만 톱니에 닿는다.
 */
function clickShape(length: number, depth: number): THREE.Shape {
  const s = new THREE.Shape();
  const eye = PIVOT_EYE_RADIUS;
  const arm = depth + CLICK_ARM_CLEARANCE;
  const face = arm * Math.tan((15 * Math.PI) / 180);
  s.moveTo(-eye, 0);
  s.lineTo(arm, length - arm * Math.tan((40 * Math.PI) / 180));
  s.lineTo(0, length);
  s.lineTo(arm, length + face);
  s.lineTo(arm + CLICK_ARM_WIDTH * 0.4, length + face + 0.35);
  s.lineTo(arm + CLICK_ARM_WIDTH, length + face);
  s.lineTo(eye, 0);
  arcLineTo(s, 0, 0, eye, 0, -Math.PI);
  s.closePath();
  return s;
}

/**
 * 클릭 스프링: 둥근 발(원점)에서 뻗은 곧은 판. 끝이 클릭 팔의 바깥 변에 0.04 떨어져 닿는다.
 * 좌표축은 클릭 로컬과 같고 원점만 발 중심(클릭 로컬 (CLICK_SPRING_OFFSET, 0))이다.
 */
function clickSpringShape(length: number, depth: number): THREE.Shape {
  const arm = depth + CLICK_ARM_CLEARANCE;
  // 클릭 팔 바깥 변(눈 → 팔 끝)의 방향과 바깥쪽 법선.
  const edge = new THREE.Vector2(arm + CLICK_ARM_WIDTH - PIVOT_EYE_RADIUS, length + arm * Math.tan((15 * Math.PI) / 180));
  const along = edge.clone().normalize();
  const out = new THREE.Vector2(along.y, -along.x);
  const tipHalf = 0.1;
  // 판 끝의 중심: 팔 바깥 변의 72% 지점에서 틈 0.04와 판 반폭만큼 바깥.
  const tip = new THREE.Vector2(PIVOT_EYE_RADIUS - CLICK_SPRING_OFFSET, 0)
    .addScaledVector(edge, 0.72).addScaledVector(out, 0.04 + tipHalf);
  const u = tip.clone().normalize();
  const n = new THREE.Vector2(-u.y, u.x);
  const foot = 0.45;
  const rootHalf = 0.17;
  const rootAngle = Math.asin(rootHalf / foot);
  const base = Math.atan2(u.y, u.x);
  const s = new THREE.Shape();
  s.moveTo(foot * Math.cos(base + rootAngle), foot * Math.sin(base + rootAngle));
  arcLineTo(s, 0, 0, foot, base + rootAngle, base + Math.PI * 2 - rootAngle);
  s.lineTo(tip.x - n.x * tipHalf, tip.y - n.y * tipHalf);
  s.lineTo(tip.x + n.x * tipHalf, tip.y + n.y * tipHalf);
  s.closePath();
  return s;
}

/**
 * 키리스 웍스 + 라체·클릭 부품을 만든다.
 * 반환 handle.update()를 렌더 루프에서 호출하면 클러치 슬라이드/요크 회전/기어 회전이 갱신된다.
 * ratchetTops는 타격·알람 배럴 래칫 윗면의 z다 — 두 배럴의 감기 휠이 여기에 앉는다.
 */
export function buildKeylessWorks(
  mats: WatchMaterials, clickSpecs: readonly ClickSpec[],
  ratchetTops = { striking: STRIKING_RATCHET_Z - 0.35, alarm: ALARM_RATCHET_Z - 0.45 },
): KeylessHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const t = KEYLESS_TEETH;
  const P = KEYLESS_POS;

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number], groupId: PartEntry['groupId'] = 'I',
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId });
  };

  // ── 1. 스템 ───────────────────────────────────────────────────────────
  // 크라운과 함께 당겨지므로 부품 오브젝트(고정 그룹) 안의 메시가 축 방향으로 움직인다.
  const stem = new THREE.Mesh(revolveSolid([
    [PUSHER_ROD.bore, STEM.innerEnd], [STEM.radius, STEM.innerEnd],
    [STEM.radius, STEM.groove[0]], [STEM.grooveRadius, STEM.groove[0]], [STEM.grooveRadius, STEM.groove[1]],
    [STEM.radius, STEM.groove[1]], [STEM.radius, STEM.outerEnd], [PUSHER_COLLAR.bore, STEM.outerEnd],
    [PUSHER_COLLAR.bore, CASE_DIMENSIONS.crownBaseY + PUSHER_COLLAR.floor], [PUSHER_ROD.bore, CASE_DIMENSIONS.crownBaseY + PUSHER_COLLAR.floor],
  ], { segments: detailSteps(32, 16) }).rotateX(-Math.PI / 2), mats.pinion);
  const stemGroup = new THREE.Group();
  stemGroup.position.set(STEM_X, 0, KEYLESS_Z);
  stemGroup.add(stem);
  group.add(stemGroup);
  add('windingStem', stemGroup, '와인딩 스템',
    '크라운에서 크라운 튜브를 지나 무브먼트로 들어오는 스템이다. 크라운을 돌리면 이 축이 돌고, 당기면 축 방향으로 두 걸음 끌려 나가며 세팅 레버를 돌린다.',
    [0, 14, 0]);

  const { y: cockY, bore: cockBore, outer: cockOuter, half: cockHalf, post: cockPost, head: cockHead } = STEM_COCK;
  const cockMid = (cockY[0] + cockY[1]) / 2;
  const cockTop = BRIDGE_FACES.keylessBridge[0] - CONTACT_GAP;
  const stemCock = new THREE.Mesh(mergeSolids([
    tube(cockBore, cockOuter, -cockY[1], -cockY[0]).rotateX(Math.PI / 2),
    createFlatPartGeometry(unionShape([
      capsuleLoop([-(cockBore + cockHalf + 0.05), cockMid], [cockPost.x, cockMid], 2 * cockHalf), capsuleLoop([cockPost.x, cockMid], [cockPost.x, cockPost.y], 2 * cockHalf),
    ]), 2 * cockHalf, { chamfer: 0.03 }),
    new THREE.CylinderGeometry(cockHalf, cockHalf, 2.7, 20).rotateX(Math.PI / 2).translate(cockPost.x, cockPost.y, 1.35),
    // 세팅 휠 1을 비켜 올라간 뒤 나사가 물 만큼 굵어진다.
    new THREE.CylinderGeometry(cockHead, cockHead, cockTop - 2.6, 24).rotateX(Math.PI / 2).translate(cockPost.x, cockPost.y, (cockTop + 2.6) / 2),
  ]), mats.pinion);
  stemCock.position.set(STEM_X, 0, KEYLESS_Z);
  group.add(stemCock);
  add('stemCock', stemCock, '스템 코크',
    '키리스 브릿지에 매달려 스템의 안쪽 끝을 고리로 잡는 받침이다. 바깥쪽은 크라운 튜브가 잡아, 스템이 두 곳에서 흔들림 없이 돈다.', [-6, 10, -4], 'base');

  // ── 2. 와인딩 피니언 + 슬라이딩 클러치(캐슬 휠) ────────────────────────
  // 피니언 안쪽 끝 면과 클러치 바깥 끝 면에 캐슬 이빨이 서로 엇갈려 서고, 감기 위치에서 맞물린다.
  const wp = new THREE.Mesh(mergeSolids([
    makeGear(t.windingPinion, PINION_LENGTH, mats.pinion, { bore: STEM_BORE }).geometry,
    ...castleTeeth(-PINION_LENGTH / 2 - CASTLE.height, -PINION_LENGTH / 2 + 0.05, 0.5),
  ]), mats.pinion);
  const wpGroup = onStem(wp);
  wpGroup.position.set(STEM_X, P.windingPinionY, KEYLESS_Z);
  group.add(wpGroup);
  add('windingPinion', wpGroup, '와인딩 피니언',
    '스템 위에서 헛도는 피니언이다. 감기 위치에서만 끝 면의 이가 클러치와 물려 크라운 휠로 힘을 넘긴다.', [0, 12, 0]);

  const clutch = new THREE.Mesh(mergeSolids([
    makeGear(t.slidingClutch, CLUTCH.spur, mats.pinion, { module: SETTING_MODULE, bore: STEM_BORE }).geometry,
    revolveSolid([
      [STEM_BORE, CLUTCH.spur / 2 - 0.05], [CLUTCH.neckRadius, CLUTCH.spur / 2 - 0.05], [CLUTCH.neckRadius, CLUTCH.neckEnd],
      [CLUTCH.collarRadius, CLUTCH.neckEnd], [CLUTCH.collarRadius, CLUTCH.collarEnd], [STEM_BORE, CLUTCH.collarEnd],
    ], { segments: detailSteps(40, 20) }),
    ...castleTeeth(CLUTCH.collarEnd - 0.05, CLUTCH.castleEnd, 0),
  ]), mats.pinion);
  const clutchSlide = onStem(clutch);
  const clutchGroup = new THREE.Group();
  clutchGroup.position.set(STEM_X, 0, KEYLESS_Z);
  clutchGroup.add(clutchSlide);
  group.add(clutchGroup);
  add('slidingClutch', clutchGroup, '슬라이딩 클러치(캐슬 휠)',
    '스템 각축에 물려 함께 도는 클러치다. 크라운을 당기면 요크가 홈을 밀어, 와인딩 피니언에서 빠져 세팅 중간 휠 위로 미끄러진다.',
    [-8, 10, 0]);

  // ── 3. 요크(바스큘) + 요크 스프링 + 세팅 레버 ─────────────────────────
  // 셋이 한 평면(LEVER_Z)에 놓인다. 부품 원점은 피벗(스프링은 발)이고 두께 중심이 원점 z다.
  const yoke = new THREE.Mesh(
    createFlatPartGeometry(yokeShape(), LEVER_THICKNESS, { bore: PIVOT_HOLE_RADIUS }), mats.leverSteel,
  );
  const yokePivot = new THREE.Group();
  yokePivot.position.set(...YOKE.pivot, KEYLESS_Z + LEVER_Z);
  yokePivot.add(yoke);
  group.add(yokePivot);
  add('yoke', yokePivot, '요크(바스큘)',
    '손가락 끝을 클러치 홈에 걸고 있는 레버다. 크라운을 한 걸음 당기는 동안 세팅 레버에 밀려 클러치를 스템 축 방향으로 옮기고, 윗변이 레버의 축과 동심인 호라 둘째 걸음에서는 그대로 머문다.', [10, 4, 4]);

  const yokeSpring = new THREE.Mesh(
    createFlatPartGeometry(yokeSpringShape(), YOKE_SPRING_THICKNESS, { bore: SPRING_PIN_HOLE, chamfer: 0.02 }), mats.springSteel,
  );
  yokeSpring.position.set(YOKE_SPRING.foot.x, YOKE_SPRING.foot.y, KEYLESS_Z + LEVER_Z);
  group.add(yokeSpring);
  add('yokeSpring', yokeSpring, '요크 스프링',
    '요크를 감기 위치로 밀어 붙이는 판스프링이다. 크라운을 밀어 넣으면 이 스프링이 클러치를 되돌린다.', [12, 1, 4]);

  const settingLever = new THREE.Mesh(
    createFlatPartGeometry(settingLeverShape(), LEVER_THICKNESS, { bore: PIVOT_HOLE_RADIUS }), mats.leverSteel,
  );
  // 핀은 레버 밑면에서 스템 홈 속(홈 바닥 위 0.05)까지 내려간다.
  const pinTop = 0;
  const pinBottom = STEM.grooveRadius + 0.05 - LEVER_Z;
  const settingLeverPin = new THREE.Mesh(
    new THREE.CylinderGeometry(SETTING_LEVER.pinRadius, SETTING_LEVER.pinRadius, pinTop - pinBottom, 16)
      .rotateX(Math.PI / 2).translate(...SETTING_LEVER.pin, (pinTop + pinBottom) / 2),
    mats.pinion,
  );
  const settingLeverPivot = new THREE.Group();
  settingLeverPivot.position.set(...SETTING_LEVER.pivot, KEYLESS_Z + LEVER_Z);
  // 스터드를 두른 슬리브가 세팅 중간 휠 위로 올라가 멈춤 골의 부채꼴과 팔을 싣고, 팔 끝의 핀이 크라운 위치 레버를 돌린다.
  const { arm, fork, pin: indicatorPin, post: leverPost } = CROWN_INDICATOR;
  const detentZ = SETTING_DETENT.z - LEVER_Z;
  const indicatorArm = new THREE.Mesh(mergeSolids([
    tube(arm.sleeve[0], arm.sleeve[1], LEVER_THICKNESS / 2 - 0.02, arm.z - LEVER_Z),
    createFlatPartGeometry(
      unionShape([discLoop([0, 0], arm.sleeve[1]), capsuleLoop([0, 0], INDICATOR_ARM_TIP, arm.half * 2)]), arm.thickness, { bore: arm.sleeve[0] },
    ).translate(0, 0, arm.z - LEVER_Z),
    tube(0, indicatorPin, arm.z - LEVER_Z, fork.z + fork.thickness / 2 + 0.05 - LEVER_Z).translate(...INDICATOR_ARM_TIP, 0),
    slabGeometry(loopShape(detentSector), detentZ - SETTING_DETENT.thickness / 2, detentZ + SETTING_DETENT.thickness / 2, { chamfer: 0.012 }),
  ]), mats.leverSteel);
  settingLeverPivot.add(settingLever, settingLeverPin, indicatorArm);
  group.add(settingLeverPivot);
  add('settingLever', settingLeverPivot, '세팅 레버',
    '핀으로 스템 목의 홈을 물고 있는 레버다. 크라운을 당기면 먼저 이 레버가 돌고 반대쪽 부리가 요크를 민다. 위로 뻗은 팔은 크라운 위치 레버를 함께 돌리고, 부채꼴의 골 셋은 크라운을 세 자리에 세운다.', [10, 8, 4]);

  const detent = new THREE.Mesh(mergeSolids([
    // 날의 가운데는 레버에서 먼 쪽으로 휜다.
    bladeGeometry(DETENT_BLADE.length, SETTING_DETENT.width, SETTING_DETENT.thickness).rotateX(Math.PI),
    slabGeometry(
      loopShape(discLoop([DETENT_BLADE.length, 0], SETTING_DETENT.nose)), -SETTING_DETENT.thickness / 2, SETTING_DETENT.thickness / 2, { chamfer: 0.012 },
    ),
  ]), mats.springSteel);
  detent.geometry.userData.blade = { length: DETENT_BLADE.length, width: SETTING_DETENT.width, thickness: SETTING_DETENT.thickness };
  detent.position.set(...SETTING_DETENT.root, SETTING_DETENT.z);
  group.add(detent);
  add('settingLeverSpring', detent, '크라운 멈춤 스프링',
    '코를 세팅 레버의 골 셋 가운데 하나에 떨어뜨리고 있는 판스프링이다. 크라운이 감기·제2시간대·시각 자리에 딸깍 서고, 저절로 밀려 들어가지 않는다.', [6, 13, 4]);

  const leverBore = arborBore({ arborRadius: ARBOR_BODY_RATIO });
  const positionLever = new THREE.Mesh(
    mergeSolids([
      createFlatPartGeometry(positionLeverShape(), fork.thickness, { bore: leverBore, chamfer: 0.02 }),
      tube(0, indicatorPin, SETTING_ROCKER.z - SETTING_ROCKER.thickness / 2 - 0.02 - fork.z, 0).translate(...CAM_PIN, 0),
    ]),
    mats.bluedSteel,
  );
  positionLever.geometry.userData.boreRadius = leverBore;
  positionLever.position.set(leverPost[0], leverPost[1], fork.z);
  group.add(positionLever);
  add('crownPositionLever', positionLever, '크라운 위치 레버',
    '세팅 레버의 핀이 짧은 갈래를 밀면 긴 갈래가 밴드 속 표시판의 심을 밀어 창에 R·C·M을 바꿔 보여 준다. 셋째 팔 끝의 핀은 세팅 로커의 홈을 지나며, 크라운을 두 번째로 당길 때 로커를 돌린다.', [14, 12, 4]);

  // ── 4. 감기 트레인: 크라운 휠 → 전환 요크 → (무브먼트) 전달 휠 → 라체 휠 A·B, (타격) 감기 휠 1 → 2 → 타격 배럴 ──
  // 크라운 휠·전달 휠은 크로노그래프 브릿지의 스터드에서 돌고, 라체 휠은 배럴 아버의 연장(assembly.ts)에 끼워 맞춘다.
  const windingBore = arborBore({ arborRadius: WINDING_STUD_RADIUS });
  const HALF = WINDING_WHEEL_THICKNESS / 2;
  const HALF_S = STRIKING_WINDING_THICKNESS / 2;
  /** 타격 감기 층의 z를 무브먼트 감기 층 기준으로 본 값. */
  const lower = STRIKING_WINDING_Z - WINDING_Z;
  // 크라운 휠은 이빨 띠가 두 층이다. 위층은 와인딩 피니언과 오른쪽 피니언이, 아래층은 왼쪽 피니언이 문다.
  const crownWheel = new THREE.Mesh(mergeSolids([
    makeGear(t.crownWheel, WINDING_WHEEL_THICKNESS, mats.ratchet, { spokes: 4, bore: windingBore }).geometry,
    makeGear(t.crownWheel, STRIKING_WINDING_THICKNESS, mats.ratchet, { spokes: 4, bore: windingBore }).geometry.clone().translate(0, 0, lower),
    revolveSolid([
      [windingBore, lower + HALF_S - 0.05], [1.2, lower + HALF_S - 0.05], [1.2, 0.05 - HALF], [windingBore, 0.05 - HALF],
    ], { segments: detailSteps(32, 16) }),
  ]), mats.ratchet);
  crownWheel.geometry.userData.boreRadius = windingBore;
  crownWheel.position.set(P.crownWheel.x, P.crownWheel.y, WINDING_Z);
  group.add(crownWheel);
  add('crownWheel', crownWheel, '크라운 휠',
    '스템 밑에 누워 와인딩 피니언과 직각으로 맞물리는 휠이다. 이빨 띠가 두 층이라 무브먼트 쪽과 타격 쪽 피니언을 함께 돌린다.', [6, 10, -6]);

  // 전환 요크와 두 피니언은 크라운 휠 축 둘레를 함께 돈다. 세 부품 모두 원점이 크라운 휠 축이다.
  const rockerArm = rockerArms();
  const post = (at: { x: number; y: number }, z: number, half: number): THREE.BufferGeometry => {
    const foot = z - half - 0.03 - ROCKER_Z;
    return revolveSolid([
      [0, foot - 0.12], [ROCKER.flange, foot - 0.12], [ROCKER.flange, foot], [ROCKER.post, foot],
      [ROCKER.post, -ROCKER.thickness / 2 + 0.05], [0, -ROCKER.thickness / 2 + 0.05],
    ], { segments: detailSteps(28, 14) }).translate(at.x, at.y, 0);
  };
  const rocker = new THREE.Mesh(mergeSolids([
    createFlatPartGeometry(rockerShape(), ROCKER.thickness, { bore: WINDING_STUD_RADIUS + ARBOR_FIT_CLEARANCE }),
    post(rockerArm[1], STRIKING_WINDING_Z, HALF_S),
    post(rockerArm[2], WINDING_Z, GOING_PINION_THICKNESS / 2),
    tube(0, ROCKER_PIN.radius, 0, ROCKER_PIN.top - ROCKER_Z).translate(rockerArm[1].x, rockerArm[1].y, 0),
  ]), mats.leverSteel);
  rocker.position.set(P.crownWheel.x, P.crownWheel.y, ROCKER_Z);
  group.add(rocker);
  add('windingRocker', rocker, '감기 전환 요크',
    '크라운 휠 축에서 흔들리는 요크다. 크라운을 돌리는 방향으로 끌려가, 한쪽에서는 무브먼트 배럴을, 반대쪽에서는 타격 배럴을 감는 피니언을 물린다. 타격 배럴이 가득 감기면 정지 지레가 그 핀을 밀어 가운데로 돌려 놓는다.',
    [2, 14, 2]);
  const onRocker = (teeth: number, thickness: number, z: number): THREE.Mesh => {
    const pinion = makeGear(teeth, thickness, mats.pinion, { bore: ROCKER.post + ARBOR_FIT_CLEARANCE });
    const pivot = new THREE.Group().add(pinion);
    pivot.position.set(P.crownWheel.x, P.crownWheel.y, z);
    group.add(pivot);
    return pinion;
  };
  const goingPinion = onRocker(t.goingWindingPinion, GOING_PINION_THICKNESS, WINDING_Z);
  add('goingWindingPinion', goingPinion.parent!, '무브먼트 감기 피니언',
    '전환 요크 오른쪽 팔의 피니언이다. 무브먼트 배럴을 감는 방향일 때만 전달 휠에 물린다.', [10, 12, -4]);
  const strikingPinion = onRocker(t.strikingWindingPinion, STRIKING_WINDING_THICKNESS, STRIKING_WINDING_Z);
  add('strikingWindingPinion', strikingPinion.parent!, '타격 감기 피니언',
    '전환 요크 왼쪽 팔의 피니언이다. 크라운을 거꾸로 돌릴 때만 타격 감기 휠에 물려 타격 배럴 쪽으로 힘을 넘긴다.', [-10, 12, -6]);

  const intermediateWheel = makeGear(t.intermediateWheel, WINDING_WHEEL_THICKNESS, mats.wheel, { spokes: 5, bore: windingBore });
  intermediateWheel.position.set(P.intermediateWheel.x, P.intermediateWheel.y, WINDING_Z);
  group.add(intermediateWheel);
  add('intermediateWindingWheel', intermediateWheel, '감기 전달 휠',
    '두 무브먼트 배럴의 라체 휠에 함께 물린 큰 휠이다. 크라운 하나로 두 배럴이 같은 만큼 감긴다.',
    [0, 6, -8]);

  // 라체 휠의 허브는 아래로 내려가 타격 감기 휠 1의 자리를 위에서 잡는다(배럴 1). 배럴 2도 같은 부품이다.
  const ratchetBore = arborBore();
  const makeRatchetWheel = (at: THREE.Vector2): THREE.Mesh => {
    const hubEnd = lower + HALF_S + 0.03;
    const wheel = new THREE.Mesh(mergeSolids([
      makeGear(t.ratchetWheel, WINDING_WHEEL_THICKNESS, mats.ratchet, { spokes: 4, bore: ratchetBore }).geometry,
      revolveSolid([[ratchetBore, hubEnd], [1, hubEnd], [1, 0.05 - HALF], [ratchetBore, 0.05 - HALF]], { segments: detailSteps(28, 14) }),
    ]), mats.ratchet);
    wheel.position.set(at.x, at.y, WINDING_Z);
    group.add(wheel);
    return wheel;
  };
  const ratchetWheelA = makeRatchetWheel(P.ratchetWheelA);
  add('ratchetWheelA', ratchetWheelA, '라체 휠 1',
    '무브먼트 배럴 1의 아버에 고정된 라체 휠이다. 전달 휠이 돌리는 만큼 배럴 1의 태엽이 조여진다.', [-10, 4, -8]);
  const ratchetWheel = makeRatchetWheel(P.ratchetWheel);
  add('ratchetWheel', ratchetWheel, '라체 휠 2',
    '무브먼트 배럴 2의 아버에 고정된 라체 휠이다. 배럴 위 래칫·클릭과 같은 축이라 감은 만큼 태엽이 조여진다.',
    [10, 4, -8]);

  // 타격 쪽: 감기 휠 1은 배럴 1 아버 둘레에서 헛돌고(아버보다 0.03 넓다), 2는 타격 브릿지 밑면의 스터드에서 돈다.
  const freeBore = ratchetBore + 0.03;
  const strikingWheel1 = new THREE.Mesh(mergeSolids([
    makeGear(t.strikingWindingWheel1, STRIKING_WINDING_THICKNESS, mats.wheel, { spokes: 6, bore: freeBore }).geometry,
    revolveSolid([
      [freeBore, STRIKING_WHEEL_FOOT_Z - STRIKING_WINDING_Z], [0.9, STRIKING_WHEEL_FOOT_Z - STRIKING_WINDING_Z],
      [0.9, 0.05 - HALF_S], [freeBore, 0.05 - HALF_S],
    ], { segments: detailSteps(28, 14) }),
  ]), mats.wheel);
  strikingWheel1.position.set(P.strikingWindingWheel1.x, P.strikingWindingWheel1.y, STRIKING_WINDING_Z);
  group.add(strikingWheel1);
  add('strikingWindingWheel1', strikingWheel1, '타격 감기 휠 1',
    '배럴 1의 아버를 축으로 빌려 헛도는 큰 휠이다. 12시의 크라운에서 8시의 타격 배럴까지 먼 거리를 건넌다.', [-12, 2, -12]);
  const strikingWheel2 = makeGear(t.strikingWindingWheel2, STRIKING_WINDING_THICKNESS, mats.pinion, { bore: windingBore });
  strikingWheel2.position.set(P.strikingWindingWheel2.x, P.strikingWindingWheel2.y, STRIKING_WINDING_Z);
  group.add(strikingWheel2);
  add('strikingWindingWheel2', strikingWheel2, '타격 감기 휠 2',
    '타격 브릿지의 구멍에서 도는 아버에 박힌 작은 휠이다. 타격 배럴이 감기는 방향을 맞추고, 아버 위 끝의 피니언으로 감긴 만큼을 파워리저브 차동에 알린다.', [-14, -2, -12]);
  const strikingTop = ratchetTopWheel(t.strikingRatchetWheel, STRIKING_FLANGE, ratchetTops.striking - STRIKING_RATCHET_Z);
  const strikingRatchet = new THREE.Mesh(strikingTop.geometry, mats.ratchet);
  strikingRatchet.position.set(P.strikingRatchetWheel.x, P.strikingRatchetWheel.y, STRIKING_RATCHET_Z);
  group.add(strikingRatchet);
  add('strikingRatchetWheel', strikingRatchet, '타격 배럴 감기 휠',
    '타격 배럴의 래칫 위에 나사 둘로 붙은 휠이다. 이 배럴은 드럼을 감고 아버가 타격 트레인을 돌리므로, 울리는 중에 감아도 동력이 끊기지 않는다.',
    [-16, -6, -12]);

  // 알람 배럴은 밴드에 숨은 전용 크라운으로 감는다: 스템 피니언 → 스템 위에 누운 감기 휠 → 같은 아버의 피니언 → 래칫 위 감기 휠.
  // 피니언은 관이 밴드 구멍에 들어 돌고, 크라운의 스템이 그 속을 미끄러진다.
  const alarmPinion = new THREE.Mesh(mergeSolids([
    makeGear(t.alarmWindingPinion, PINION_LENGTH, mats.pinion, { bore: STEM_BORE }).geometry,
    revolveSolid([
      [STEM_BORE, PINION_LENGTH / 2 - 0.05], [ALARM_PINION.sleeve, PINION_LENGTH / 2 - 0.05],
      [ALARM_PINION.sleeve, ALARM_PINION.sleeveEnd - ALARM_PINION.radius], [STEM_BORE, ALARM_PINION.sleeveEnd - ALARM_PINION.radius],
    ], { segments: detailSteps(32, 16) }),
  ]), mats.pinion);
  const alarmPinionSeat = onStem(alarmPinion);
  alarmPinionSeat.position.y = ALARM_PINION.radius;
  const alarmPinionGroup = new THREE.Group().add(alarmPinionSeat);
  alarmPinionGroup.rotation.z = ALARM_STEM_THETA - Math.PI / 2;
  group.add(alarmPinionGroup);
  add('alarmWindingPinion', alarmPinionGroup, '알람 감기 피니언',
    '알람 크라운의 스템에 끼워진 피니언이다. 크라운이 튀어나와도 스템이 속에서 미끄러질 뿐 물림은 그대로다.', [14, -8, 0], 'H');

  const alarmBore = arborBore({ r: ALARM_WINDING_ARBOR });
  // 감기 휠은 아버에서 헛돌고, 위에 선 클릭 둘이 정방향이면 아버의 래칫을, 역방향이면 알람 설정 관의 래칫을 민다.
  const alarmWheel = new THREE.Group();
  const alarmWheelBody = makeGear(t.alarmWindingWheel, WINDING_WHEEL_THICKNESS, mats.ratchet, { spokes: 4, bore: alarmBore });
  const alarmClickPosts = new THREE.Mesh(clickPostGeometry(WINDING_WHEEL_THICKNESS / 2), mats.pinion);
  const alarmClick = (which: CrownClick): THREE.Mesh => {
    const click = new THREE.Mesh(clickGeometry(which), mats.springSteel);
    click.position.set(...clickFoot(which), CLICK_Z[which]);
    return click;
  };
  const alarmClicks = { winding: alarmClick('winding'), setting: alarmClick('setting') };
  alarmWheel.add(alarmWheelBody, alarmClickPosts, alarmClicks.winding, alarmClicks.setting);
  alarmWheel.position.set(P.alarmWindingWheel.x, P.alarmWindingWheel.y, ALARM_WINDING_Z);
  group.add(alarmWheel);
  add('alarmWindingWheel', alarmWheel, '알람 감기 휠',
    '스템 위에 누워 피니언과 직각으로 물리는 휠이다. 테에 선 판스프링 클릭 둘이 크라운을 감는 쪽으로 돌리면 감기 아버를, 거꾸로 돌리면 알람 설정 관을 민다.', [12, -12, 6], 'H');
  const alarmArbor = new THREE.Mesh(mergeSolids([
    makeGear(t.alarmWindingWheelPinion, RATCHET_WHEEL_THICKNESS, mats.pinion, { bore: alarmBore }).geometry,
    ratchetGeometry('winding', alarmBore).translate(0, 0, ALARM_WINDING_Z + CLICK_Z.winding - ALARM_RATCHET_Z),
  ]), mats.pinion);
  alarmArbor.position.set(P.alarmWindingWheel.x, P.alarmWindingWheel.y, ALARM_RATCHET_Z);
  group.add(alarmArbor);
  add('alarmWindingArbor', alarmArbor, '알람 감기 아버',
    '위쪽 래칫을 감기 휠의 클릭이 밀면 알람 브릿지 둘을 지나 아래 끝의 피니언으로 배럴 쪽 휠을 돌리는 긴 아버다. 크라운을 거꾸로 돌려도 돌지 않는다.', [12, -12, 0], 'H');

  const alarmTop = ratchetTopWheel(t.alarmRatchetWheel, ALARM_FLANGE, ratchetTops.alarm - ALARM_RATCHET_Z);
  const alarmRatchet = new THREE.Mesh(alarmTop.geometry, mats.ratchet);
  alarmRatchet.position.set(P.alarmRatchetWheel.x, P.alarmRatchetWheel.y, ALARM_RATCHET_Z);
  group.add(alarmRatchet);
  add('alarmRatchetWheel', alarmRatchet, '알람 배럴 감기 휠',
    '알람 배럴의 래칫 위에 나사 둘로 붙은 휠이다. 크라운을 돌린 만큼 드럼이 돌며 알람 태엽이 조여진다.', [14, -6, -10], 'H');

  // ── 5. 세팅 트레인: 세팅 중간 휠 → 세팅 휠 1(층간 전달) → 세팅 휠 2 → 미닛 휠 ──
  const idler = makeGear(t.settingIdler, SETTING_WHEEL_THICKNESS, mats.steelWheel, {
    module: SETTING_MODULE, spokes: 4, bore: windingBore,
  });
  idler.position.set(P.settingIdler.x, P.settingIdler.y, SETTING_Z);
  group.add(idler);
  add('settingIdler', idler, '세팅 중간 휠',
    '스템 위에 누워 있는 휠이다. 크라운을 당겨 클러치가 내려오면 직각으로 맞물려, 세팅 로커에 실린 두 피니언을 함께 돌린다.', [-6, 6, 4]);

  // 세팅 로커와 두 피니언은 세팅 중간 휠 축 둘레를 함께 돈다. 세 부품 모두 원점이 그 축이다.
  const { post: postRadius, flange } = SETTING_ROCKER;
  const rockerFoot = SETTING_Z - SETTING_WHEEL_THICKNESS / 2 - 0.03 - SETTING_ROCKER.z;
  const pinionPost = (which: 'time' | 'zone'): THREE.BufferGeometry => {
    const [x, y] = rockerPinionAt(which, 0);
    return revolveSolid([
      [0, rockerFoot - 0.12], [flange, rockerFoot - 0.12], [flange, rockerFoot], [postRadius, rockerFoot], [postRadius, 0], [0, 0],
    ], { segments: detailSteps(28, 14) }).translate(x - P.settingIdler.x, y - P.settingIdler.y, 0);
  };
  const settingRocker = new THREE.Mesh(mergeSolids([
    createFlatPartGeometry(settingRockerShape(), SETTING_ROCKER.thickness, { bore: windingBore, chamfer: 0.02 }),
    tube(windingBore, SETTING_ROCKER.hub - 0.05, 0, BRIDGE_FACES.keylessBridge[0] - 0.03 - SETTING_ROCKER.z),
    pinionPost('time'), pinionPost('zone'),
  ]), mats.leverSteel);
  settingRocker.geometry.userData.boreRadius = windingBore;
  settingRocker.position.set(P.settingIdler.x, P.settingIdler.y, SETTING_ROCKER.z);
  group.add(settingRocker);
  add('settingRocker', settingRocker, '세팅 로커',
    '세팅 중간 휠의 축에서 흔들리는 판이다. 크라운을 한 번 당긴 자리에서는 제2시간대로 가는 피니언을, 두 번 당긴 자리에서는 시각을 맞추는 피니언을 물린다. 홈이 양 끝에서 핀의 원호라, 자리마다 저절로 밀려나지 않게 잠긴다.',
    [-2, 10, 5]);
  const onSettingRocker = (teeth: number): THREE.Mesh => {
    const pinion = makeGear(teeth, SETTING_WHEEL_THICKNESS, mats.pinion, { module: SETTING_MODULE, bore: postRadius + ARBOR_FIT_CLEARANCE });
    const pivot = new THREE.Group().add(pinion);
    pivot.position.set(P.settingIdler.x, P.settingIdler.y, SETTING_Z);
    group.add(pivot);
    return pinion;
  };
  const timePinion = onSettingRocker(t.settingTimePinion);
  add('settingTimePinion', timePinion.parent!, '시각 세팅 피니언',
    '세팅 로커 왼쪽 팔의 피니언이다. 크라운을 두 번 당겼을 때만 세팅 휠 1에 물려 바늘을 돌린다.', [-12, 10, 4]);
  const zonePinion = onSettingRocker(t.settingZonePinion);
  add('settingZonePinion', zonePinion.parent!, '제2시간대 세팅 피니언',
    '세팅 로커 오른쪽 팔의 피니언이다. 크라운을 한 번 당긴 자리에서 제2시간대 전달축의 휠에 물린다.', [10, 10, 4]);

  const sw1 = new THREE.Group();
  // 세팅 휠 1의 휠·피니언은 긴 아버(아래 hardware) 하나에 끼운다.
  const sw1Bore = arborBore();
  const sw1Wheel = makeGear(t.settingWheel1, SETTING_WHEEL_THICKNESS, mats.steelWheel, { module: SETTING_MODULE, spokes: 4, bore: sw1Bore });
  const sw1Pinion = makeGear(t.settingWheel1Pinion, 0.7, mats.pinion, { bore: sw1Bore });
  sw1Pinion.position.z = SETTING_UPPER_Z - SETTING_Z;
  sw1.add(sw1Wheel, sw1Pinion);
  sw1.position.set(P.settingWheel1.x, P.settingWheel1.y, SETTING_Z);
  group.add(sw1);
  add('settingWheel1', sw1, '세팅 휠 1',
    '시각 세팅 피니언이 물리는 휠이다. 스템 옆 층과 다이얼 쪽 모션 웍스 층을 긴 아버로 잇는다.', [-10, 8, 4]);

  const sw2 = makeGear(t.settingWheel2, 0.55, mats.steelWheel, { spokes: 5, bore: arborBore({ arborRadius: DIAL_STUD_RADIUS }) });
  sw2.position.set(P.settingWheel2.x, P.settingWheel2.y, SETTING_UPPER_Z);
  group.add(sw2);
  add('settingWheel2', sw2, '세팅 휠 2',
    '세팅 휠 1과 미닛 휠 사이를 잇는 휠이다. 세팅 모드에서 크라운을 돌리면 모션 웍스를 역구동한다.', [-14, 4, 8]);

  // ── 6. 클릭(폴) + 클릭 스프링 ─────────────────────────────────────────
  interface ClickRig {
    click: THREE.Mesh; spring: THREE.Mesh; teeth: number; rest: number; phase: number; lift: number;
  }
  const clickRigs: ClickRig[] = [];
  for (const spec of clickSpecs) {
    const lay = clickLayout(spec);
    const pivotX = lay.pivot.x;
    const pivotY = lay.pivot.y;

    const pivot = new THREE.Group();
    pivot.position.set(pivotX, pivotY, spec.z);
    // 로컬 +Y가 부리 끝(래칫의 반시계 접선), 로컬 +X가 래칫 바깥을 향하게 세운다.
    pivot.rotation.z = lay.tipAngle;
    const click = new THREE.Mesh(
      createFlatPartGeometry(clickShape(lay.length, lay.depth), CLICK_THICKNESS, { bore: PIVOT_HOLE_RADIUS }),
      mats.leverSteel,
    );
    pivot.add(click);
    group.add(pivot);
    add(spec.id, pivot, spec.nameKo, spec.description,
      [pivotX * 0.3, pivotY * 0.3, spec.z > 0 ? 8 : -8], spec.groupId);

    // 스프링은 클릭과 같은 평면에서 팔 바깥쪽에 서고, 발을 축으로 클릭과 같은 각만큼 휘어 팔을 따라간다.
    const spring = new THREE.Mesh(
      createFlatPartGeometry(clickSpringShape(lay.length, lay.depth), CLICK_SPRING_THICKNESS, { bore: SPRING_PIN_HOLE, chamfer: 0.03 }),
      mats.springSteel,
    );
    spring.position.set(
      pivotX + CLICK_SPRING_OFFSET * Math.cos(lay.tipAngle), pivotY + CLICK_SPRING_OFFSET * Math.sin(lay.tipAngle), spec.z,
    );
    group.add(spring);
    add(`${spec.id}Spring`, spring, `${spec.nameKo} 스프링`,
      '클릭을 래칫 톱니에 눌러 붙이는 판스프링이다. 톱니를 타 넘을 때마다 튕겨 되돌린다.',
      [pivotX * 0.35, pivotY * 0.35, spec.z > 0 ? 10 : -10], spec.groupId);

    clickRigs.push({ click, spring, teeth: spec.teeth, rest: lay.tipAngle, phase: lay.phase, lift: lay.lift });
  }
  /** 래칫 각에 맞춰 클릭을 젖힌다(부리 끝이 바깥으로 나가는 쪽이 음의 회전). 스프링은 발을 축으로 같은 각만큼 따라간다. */
  const poseClicks = (ratchetAngles: readonly number[]): void => {
    for (let i = 0; i < clickRigs.length; i++) {
      const rig = clickRigs[i];
      const angle = -clickAngle((ratchetAngles[i] ?? 0) - rig.phase, rig.teeth, rig.lift);
      rig.click.rotation.z = angle;
      rig.spring.rotation.z = rig.rest + angle;
    }
  };
  poseClicks(clickRigs.map((r) => r.phase));

  // ── 7. 구동 상태 ──────────────────────────────────────────────────────
  const thetaRatchetToInter = angleBetween(P.ratchetWheel, P.intermediateWheel);
  const thetaInterToRatchetA = angleBetween(P.intermediateWheel, P.ratchetWheelA);
  const thetaStrikingTo2 = angleBetween(P.strikingRatchetWheel, P.strikingWindingWheel2);
  const thetaStriking2To1 = angleBetween(P.strikingWindingWheel2, P.strikingWindingWheel1);
  const thetaAlarmRatchetToWheel = angleBetween(P.alarmRatchetWheel, P.alarmWindingWheel);
  const thetaMinuteToSw2 = angleBetween(P.minuteArbor, P.settingWheel2);
  const thetaSw2ToSw1 = angleBetween(P.settingWheel2, P.settingWheel1);
  const goingDir = angleBetween(P.crownWheel, P.goingWindingPinion);
  const strikingDir = angleBetween(P.crownWheel, P.strikingWindingPinion);
  const goingReach = P.crownWheel.distanceTo(P.goingWindingPinion);
  const strikingReach = P.crownWheel.distanceTo(P.strikingWindingPinion);

  let progress = 0;
  /** 전환 요크의 자리(0 = 무브먼트, 1 = 타격)와, 마지막으로 감은 쪽. */
  let rockerProgress = 0;
  let rockerTarget = 0;
  /** 정지 지레가 막는 요크의 끝(진행도)과, 피니언이 빠진 동안 크라운 휠이 헛돈 각(rad). */
  let rockerEnd = 1;
  let freeSpin = 0;
  let prevGoing = Number.NaN;
  let prevStriking = Number.NaN;
  let stemAngle = 0;
  const crownTeeth = toothSwitch(t.crownWheel);
  const stemTeeth = toothSwitch(t.slidingClutch);
  const idlerTeeth = toothSwitch(t.settingIdler);

  /**
   * 감기 트레인은 라체 휠에서 크라운 쪽으로 거슬러 정한다. 물린 쪽 배럴의 라체 휠이 크라운 휠의 각을 정하고, 떨어진 쪽
   * 피니언은 크라운 휠에 물린 채 헛돈다.
   */
  const applyWinding = (going: number, striking: number): void => {
    ratchetWheel.rotation.z = going;
    intermediateWheel.rotation.z = meshedAngle(going, t.ratchetWheel, t.intermediateWheel, thetaRatchetToInter);
    ratchetWheelA.rotation.z = meshedAngle(
      intermediateWheel.rotation.z, t.intermediateWheel, t.ratchetWheel, thetaInterToRatchetA,
    );
    strikingRatchet.rotation.z = striking;
    strikingWheel2.rotation.z = meshedAngle(striking, t.strikingRatchetWheel, t.strikingWindingWheel2, thetaStrikingTo2);
    strikingWheel1.rotation.z = meshedAngle(
      strikingWheel2.rotation.z, t.strikingWindingWheel2, t.strikingWindingWheel1, thetaStriking2To1,
    );
    const { swing, seek } = rockerPhases(rockerProgress);
    rocker.rotation.z = ROCKER_SWING * swing;
    const goingAt = goingDir + ROCKER_SWING * swing;
    goingPinion.position.set(goingReach * Math.cos(goingAt), goingReach * Math.sin(goingAt), 0);
    const strikingAt = strikingDir - ROCKER_SWING * (1 - swing);
    strikingPinion.position.set(strikingReach * Math.cos(strikingAt), strikingReach * Math.sin(strikingAt), 0);
    /** 지금 자리의 요크 피니언을 거쳐, 배럴 쪽 휠의 각이 정하는 크라운 휠의 각. */
    const throughPinion = (wheel: THREE.Mesh, wheelTeeth: number, pinion: THREE.Mesh, teeth: number, dir: number): number => {
      const at = pinion.position.clone().add(crownWheel.position);
      const pinionAngle = meshedAngle(wheel.rotation.z, wheelTeeth, teeth, Math.atan2(at.y - wheel.position.y, at.x - wheel.position.x));
      return meshedAngle(pinionAngle, teeth, t.crownWheel, dir + Math.PI);
    };
    crownWheel.rotation.z = crownTeeth(
      throughPinion(intermediateWheel, t.intermediateWheel, goingPinion, t.goingWindingPinion, goingAt),
      throughPinion(strikingWheel1, t.strikingWindingWheel1, strikingPinion, t.strikingWindingPinion, strikingAt) + freeSpin,
      seek,
    );
    wp.rotation.z = windingPinionAngle(crownWheel.rotation.z);
    goingPinion.rotation.z = meshedAngle(crownWheel.rotation.z, t.crownWheel, t.goingWindingPinion, goingAt);
    strikingPinion.rotation.z = meshedAngle(crownWheel.rotation.z, t.crownWheel, t.strikingWindingPinion, strikingAt);
  };

  const alarmClickDriver = new CrownClickDriver();
  /** 배럴이 감긴 각과 알람 설정 관의 각에서 크라운까지 거슬러 정한다. */
  const applyAlarmWinding = (wound: number, setting: number): void => {
    alarmRatchet.rotation.z = wound;
    alarmArbor.rotation.z = meshedAngle(wound, t.alarmRatchetWheel, t.alarmWindingWheelPinion, thetaAlarmRatchetToWheel);
    const { wheel, lifts } = alarmClickDriver.update({ winding: alarmArbor.rotation.z, setting });
    alarmWheel.rotation.z = wheel;
    alarmClicks.winding.rotation.z = lifts.winding;
    alarmClicks.setting.rotation.z = lifts.setting;
    alarmPinion.rotation.z = pinionUnder(
      alarmWheel.rotation.z - alarmPinionGroup.rotation.z, t.alarmWindingWheel, t.alarmWindingPinion,
    );
  };

  /**
   * 세팅 휠 1까지는 늘 미닛 휠에 물려 있다. 세팅 중간 휠은 로커에서 물린 피니언을 거쳐 제2시간대 전달 휠이나 세팅 휠 1의 각을 따르고, 떨어진
   * 쪽 피니언은 중간 휠에 물린 채 헛돈다.
   */
  const applySetting = (minuteWheelAngle: number, zoneWheelAngle: number): void => {
    sw2.rotation.z = meshedAngle(minuteWheelAngle, MOTION_WORKS_TEETH.minuteWheel, t.settingWheel2, thetaMinuteToSw2);
    sw1.rotation.z = meshedAngle(sw2.rotation.z, t.settingWheel2, t.settingWheel1Pinion, thetaSw2ToSw1);
    const { pull, seek } = crownPull(progress);
    positionLever.rotation.z = positionLeverAngle(pull);
    settingRocker.rotation.z = settingRockerAngle(positionLever.rotation.z);
    const at = { time: new THREE.Vector2(...rockerPinionAt('time', settingRocker.rotation.z)), zone: new THREE.Vector2(...rockerPinionAt('zone', settingRocker.rotation.z)) };
    /** 지금 자리의 피니언을 거쳐, 바깥 휠의 각이 정하는 중간 휠의 각. */
    const throughPinion = (wheel: number, wheelTeeth: number, axis: THREE.Vector2, pinion: THREE.Vector2, teeth: number): number => (
      meshedAngle(meshedAngle(wheel, wheelTeeth, teeth, angleBetween(axis, pinion)), teeth, t.settingIdler, angleBetween(pinion, P.settingIdler)));
    idler.rotation.z = idlerTeeth(
      throughPinion(zoneWheelAngle, SETTING_TEETH.zoneWheel, new THREE.Vector2(...SETTING_AXES.zoneWheel), at.zone, t.settingZonePinion),
      throughPinion(sw1.rotation.z, t.settingWheel1, P.settingWheel1, at.time, t.settingTimePinion),
      seek,
    );
    for (const [pinion, teeth, p] of [[timePinion, t.settingTimePinion, at.time], [zonePinion, t.settingZonePinion, at.zone]] as const) {
      pinion.position.set(p.x - P.settingIdler.x, p.y - P.settingIdler.y, 0);
      pinion.rotation.z = meshedAngle(idler.rotation.z, t.settingIdler, teeth, angleBetween(P.settingIdler, p));
    }
  };

  const applyClutch = (): void => {
    const { pull } = crownPull(progress);
    const y = clutchAt(pull);
    stem.position.y = pull;
    clutchSlide.position.y = y;
    yokePivot.rotation.z = yokeAngle(y);
    settingLeverPivot.rotation.z = settingLeverAngle(pull);
    detent.rotation.z = DETENT_BLADE.angle + detentSwing(settingLeverPivot.rotation.z);
    yokeSpring.rotation.z = yokeSpringAngle(yokePivot.rotation.z);
    // 감기 위치에서는 피니언과, 당긴 자리에서는 세팅 중간 휠과 이가 맞는 각이다. 클러치는 스템 각축에 물려 스템과 함께 돈다.
    const seek = smoothStep((P.clutchWindingY - y - CLUTCH_SEEK[0]) / (CLUTCH_SEEK[1] - CLUTCH_SEEK[0]));
    stemAngle = stemTeeth(wp.rotation.z, clutchMeshAngle(idler.rotation.z), seek);
    clutch.rotation.z = stemAngle;
    stem.rotation.y = stemAngle;
  };

  applyWinding(0, 0);
  applySetting(0, 0);
  applyClutch();

  const hardware: HardwareSpec[] = [
    // 크라운 휠·전달 휠: 크로노그래프 브릿지 윗면에 선 스터드에서 돌고, 끝의 캡 나사가 잡는다. 크라운 휠 스터드에는 전환 요크도 얹힌다.
    // 스템·와인딩 피니언은 Y축으로 도는 축이라 케이스의 스템 구멍이 받친다.
    ...studAxles(
      { crownWheel: P.crownWheel }, BRIDGE_FACES.chronoBridge[1], ROCKER_Z + ROCKER.thickness / 2 + 0.05, WINDING_STUD_RADIUS,
    ),
    ...studAxles(
      { intermediateWindingWheel: P.intermediateWheel },
      BRIDGE_FACES.chronoBridge[1], WINDING_Z + WINDING_WHEEL_THICKNESS / 2 + 0.05, WINDING_STUD_RADIUS,
    ),
    // 전환 요크의 꼬리를 양쪽에서 멈추는 핀. 물린 자리에서 꼬리 옆면이 핀에 닿는다.
    ...[-1, 1].map((side): HardwareSpec => {
      const { tail, pin } = ROCKER;
      const a = tail.angle + (side > 0 ? ROCKER_SWING : 0) + side * Math.asin((tail.half + pin.radius + CONTACT_GAP) / pin.distance);
      const root = BRIDGE_FACES.chronoBridge[1] + 0.005;
      return {
        kind: 'steadyPin', owner: 'windingRocker', x: P.crownWheel.x + pin.distance * Math.cos(a), y: P.crownWheel.y + pin.distance * Math.sin(a),
        z: root, r: pin.radius, length: ROCKER_Z + ROCKER.thickness / 2 + 0.1 - root,
      };
    }),
    // 타격 감기 휠 2의 아버는 타격 브릿지의 구멍에서 돈다. 위 끝에 박힌 파워리저브 피니언(슬리브가 브릿지에 얹힌다)과 밑의 휠이
    // 브릿지를 사이에 두어 위아래로 밀리지 않는다.
    {
      kind: 'arbor', owner: 'strikingWindingWheel2', x: P.strikingWindingWheel2.x, y: P.strikingWindingWheel2.y,
      zTop: STRIKING_WINDING_ARBOR_TOP_Z, zBottom: STRIKING_WINDING_Z - STRIKING_WINDING_THICKNESS / 2 - 0.05,
      r: 0.8, top: 'plain', bottom: 'plain',
    },
    // 알람 감기 아버는 알람 브릿지와 알람 트레인 브릿지의 구멍 둘이 잡고, 위쪽 반은 리피터 플레이트의 구멍에서 도는 설정 관의 심이 된다.
    // 칼라 둘이 헛도는 감기 휠과 관이 위아래로 밀리지 않게 막는다.
    {
      kind: 'arbor', owner: 'alarmWindingArbor', x: P.alarmWindingWheel.x, y: P.alarmWindingWheel.y,
      zTop: ALARM_ARBOR_TOP_Z, zBottom: ALARM_RATCHET_Z - RATCHET_WHEEL_THICKNESS / 2 - 0.05, r: ALARM_WINDING_ARBOR, top: 'plain', bottom: 'plain',
    },
    ...[ALARM_WINDING_Z - WINDING_WHEEL_THICKNESS / 2 - 0.16, ALARM_ARBOR_TOP_Z - 0.1].map((z): HardwareSpec => ({
      kind: 'washer', owner: 'alarmWindingArbor', x: P.alarmWindingWheel.x, y: P.alarmWindingWheel.y, z,
      rInner: ALARM_WINDING_ARBOR * ARBOR_BODY_RATIO, rOuter: 0.56, thickness: 0.08,
    })),
    // 세팅 중간 휠과 세팅 로커는 키리스 브릿지 밑면에 매달린 스터드에서 돈다.
    ...studAxles(
      { settingIdler: P.settingIdler }, BRIDGE_FACES.keylessBridge[0], SETTING_Z - SETTING_WHEEL_THICKNESS / 2 - 0.05, WINDING_STUD_RADIUS,
    ),
    // 세팅 휠 1의 긴 아버는 키리스 브릿지와 앞 플레이트의 구멍 둘이 잡고, 앞 플레이트 위의 칼라가 밑으로 빠지지 않게 막는다.
    // 세팅 휠 2는 앞 플레이트 바깥 면의 스터드에서 돌고, 끝의 와셔가 막는다.
    {
      kind: 'arbor', owner: 'settingWheel1', x: P.settingWheel1.x, y: P.settingWheel1.y,
      zTop: DIAL_PIVOT_Z, zBottom: SETTING_Z - 0.6, r: 1.0, top: false, bottom: false,
    },
    ...stopWashers({ settingWheel1: P.settingWheel1 }, FRONT_PLATE_OUTER_Z + 0.02),
    ...studAxles({ settingWheel2: P.settingWheel2 }, FRONT_PLATE_OUTER_Z, DIAL_PIVOT_Z, DIAL_STUD_RADIUS, false),
    ...stopWashers({ settingWheel2: P.settingWheel2 }, SETTING_UPPER_Z + 0.33),
    // 요크는 크로노그래프 브릿지에 선 스터드에, 세팅 레버는 키리스 브릿지에 매달린 스터드에 건다.
    ...studScrews(parts, ['yoke'], LEVER_THICKNESS / 2, BRIDGE_FACES.chronoBridge[1]),
    ...studAxles({ crownPositionLever: { x: leverPost[0], y: leverPost[1] } }, BRIDGE_FACES.keylessBridge[0], fork.z - fork.thickness / 2 - 0.02, ARBOR_BODY_RATIO),
    ...studScrews(parts, ['settingLever'], LEVER_THICKNESS / 2, BRIDGE_FACES.keylessBridge[0]),
    // 요크 스프링의 핀은 크로노그래프 브릿지에 박혀 올라오고, 기둥이 그 둘레를 감싸 스프링 밑까지 받친다.
    ...studAxles({ yokeSpring: YOKE_SPRING.foot }, BRIDGE_FACES.chronoBridge[1], LEVER_Z - YOKE_SPRING_THICKNESS / 2 - 0.01, YOKE_SPRING_POST, false),
    ...springPins(parts, ['yokeSpring'], YOKE_SPRING_THICKNESS / 2, BRIDGE_FACES.chronoBridge[1]),
    ...springPins(parts, ['settingLeverSpring'], SETTING_DETENT.thickness / 2, BRIDGE_FACES.keylessBridge[0]),
    // 스템 코크는 브릿지 윗면에서 나사로 기둥을 당겨 맨다.
    { kind: 'screw', owner: 'keylessBridge', size: 'bridge', x: STEM_COCK.post.x, y: STEM_COCK.post.y, z: BRIDGE_FACES.keylessBridge[1], sunk: true },
    // 클릭은 그 배럴 위 브릿지의 밑면에 매달린 스터드에 걸고, 스프링 고정단의 핀도 같은 면에 박는다.
    ...clickSpecs.flatMap((c) => [
      ...studScrews(parts, [c.id], CLICK_THICKNESS / 2, c.face),
      ...springPins(parts, [`${c.id}Spring`], CLICK_SPRING_THICKNESS / 2, c.face),
    ]),
  ];

  const handle: KeylessHandle = {
    group,
    parts,
    hardware,
    get crownProgress(): number {
      return progress;
    },
    get stemAngle(): number {
      return stemAngle;
    },
    get stemTravel(): number {
      return stem.position.y;
    },
    get indicatorAngle(): number {
      return indicatorAngle(positionLever.rotation.z);
    },
    get alarmStemAngle(): number {
      return alarmPinion.rotation.z;
    },
    ratchetScrews: ([
      ['strikingRatchetWheel', strikingRatchet, strikingTop.screws], ['alarmRatchetWheel', alarmRatchet, alarmTop.screws],
    ] as const).map(([owner, parent, screws]) => ({
      parent, specs: screws.map((s): ScrewSpec => ({ kind: 'screw', owner, size: 'ratchet', ...s })),
    })),
    ratchetSeats: clickRigs.map((r) => r.phase),
    engage(job): boolean {
      if (job === 'setting' || job === 'zone') return progress === CROWN_STEP[job];
      rockerTarget = job === 'striking' ? 1 : 0;
      return progress === 0 && rockerProgress === Math.min(rockerTarget, rockerEnd);
    },
    get strikingReleased(): boolean {
      return rockerEnd === 0.6;
    },
    spinFree(turns): void {
      freeSpin += turns * Math.PI * 2 * (t.windingPinion / t.crownWheel);
    },
    engageAlarm: (which, step) => alarmClickDriver.engage(which, step),
    update(input: KeylessInput): void {
      const target = CROWN_STEP[input.mode];
      const step = CLUTCH_SLIDE_SECONDS > 0 ? Math.max(input.dtSeconds, 0) / CLUTCH_SLIDE_SECONDS : 1;
      progress = target > progress
        ? Math.min(target, progress + step)
        : Math.max(target, progress - step);

      // 감긴(라체가 앞으로 간) 쪽으로 전환 요크가 끌려간다.
      const { movementWound, strikingWound } = input;
      if (movementWound > prevGoing + 1e-9) rockerTarget = 0;
      else if (strikingWound > prevStriking + 1e-9) rockerTarget = 1;
      prevGoing = movementWound;
      prevStriking = strikingWound;
      const swing = Math.max(input.dtSeconds, 0) / ROCKER_SWING_SECONDS;
      rockerEnd = rockerReach(input.strikingLimit);
      let end = Math.min(rockerTarget, rockerEnd);
      // 정지 지레가 내려가 다시 물리러 갈 때는 헛돈 크라운 휠이 가까운 이에 맞을 때까지 요크가 가운데에서 기다린다.
      if (rockerProgress <= 0.4) freeSpin = 0;
      else if (end > 0.6 && rockerProgress <= 0.6) {
        const pitch = (Math.PI * 2) / t.crownWheel;
        const seat = Math.round(freeSpin / pitch) * pitch;
        freeSpin = THREE.MathUtils.clamp(seat, freeSpin - swing * pitch, freeSpin + swing * pitch);
        if (freeSpin !== seat) end = rockerProgress;
      }
      rockerProgress = Math.min(THREE.MathUtils.clamp(end, rockerProgress - swing, rockerProgress + swing), rockerEnd);
      applyWinding(movementWound, strikingWound);
      applyAlarmWinding(input.alarmWound, input.alarmSetting);
      applySetting(input.minuteWheelAngle, input.zoneWheelAngle);
      applyClutch();

      poseClicks(input.ratchetAngles);
    },
  };
  return handle;
}
