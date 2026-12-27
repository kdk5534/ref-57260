// 크라운 스템의 감기/세팅 전환(와인딩 피니언·슬라이딩 클러치·요크·세팅 레버)과 라체·클릭을 담당하는 키리스 웍스 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import {
  createFlatPartGeometry, arcLineTo, detailSteps, PIVOT_HOLE_RADIUS, PIVOT_EYE_RADIUS, SPRING_PIN_HOLE,
} from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { revolveSolid } from '../../geometry/caseParts';
import { ARBOR_BODY_RATIO, ARBOR_FIT_CLEARANCE } from '../../geometry/hardware';
import { meshedAngle } from '../graph';
import type { PartEntry } from '../assembly';
import {
  arborBore, springPins, studAxles, studScrews, BRIDGE_FACES, DIAL_STUD_RADIUS, FRONT_PLATE_OUTER_Z, type HardwareSpec,
} from './hardware';
import { MOTION_WORKS_TEETH, MOTION_WORKS_MODULE, MOTION_WORKS_MINUTE_ARBOR } from './motionWorks';

/** 감기 트레인과 다이얼 쪽 세팅 물림(세팅 휠 1 피니언 → 세팅 휠 2 → 미닛 휠)의 모듈(mm). */
export const KEYLESS_MODULE = 0.5;
/**
 * 클러치 → 세팅 중간 휠 → 세팅 휠 1 단의 모듈(mm). 클러치는 크라운 휠 바로 위를 오가므로 이끝(2.1)이 그 휠 윗면
 * (스템 축에서 2.45)에 닿지 않게 와인딩 피니언보다 작게 잡는다.
 */
export const SETTING_MODULE = 0.35;

/**
 * 스템 축의 z(mm). 크라운·펜던트·보우와 같은 축이고 케이스 두께의 한가운데다.
 * 스템(Y축)과 휠(Z축)은 직각으로 만나므로 같은 평면에 둘 수 없다(Q8e). 크라운 휠은 스템 밑(WINDING_Z), 세팅 중간 휠은
 * 스템 위(SETTING_Z)에 눕고, 이빨 띠만 와인딩 피니언·클러치의 이끝에 걸친다.
 */
export const KEYLESS_Z = 0;
/** 감기 트레인(크라운 휠·전달 휠·라체 휠) 평면(mm). 배럴 대기어(z −0.9)와 센터 휠(−2.3) 밑이다. */
export const WINDING_Z = -2.8;
/** 세팅 중간 휠과 세팅 휠 1의 아래 휠이 도는 평면(mm). */
export const SETTING_Z = 1.97;
/** 세팅 휠 2가 미닛 휠과 맞물리는 다이얼 쪽 평면(mm). motionWorks의 미닛 휠 z와 같다. */
export const SETTING_UPPER_Z = 16.05;
/** 요크·세팅 레버·요크 스프링이 놓이는 평면(두께 중심, mm). 스템 윗면(0.8)과 세팅 중간 휠 밑면(1.72) 사이다. */
const LEVER_Z = 1.05;

/** 스템 축의 x. 크라운이 12시 방향(+Y)이라 스템은 Y축을 따라 들어온다. */
export const STEM_X = 0;

/** 크라운을 당길 때 스템이 나오는 거리와 클러치가 안으로 미끄러지는 거리(mm). */
export const STEM_TRAVEL = 1.2;

/** 잇수. 감기 비(10 : 24)와 세팅 비(10 : 20, 12 : 32)는 중간 휠 잇수와 무관하다. */
export const KEYLESS_TEETH = {
  windingPinion: 10,
  slidingClutch: 10,
  crownWheel: 22,
  intermediateWheel: 26,
  ratchetWheel: 24,
  settingIdler: 28,
  settingWheel1: 20,
  settingWheel1Pinion: 12,
  settingWheel2: 32,
} as const;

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
/** 라체 휠은 무브먼트 배럴 2의 아버와 동축이다. */
const P_RATCHET_WHEEL = new THREE.Vector2(14.28, 10.958);
const P_SETTING_IDLER = new THREE.Vector2(STEM_X, 24.89);
/** 세팅 휠 1의 긴 아버는 앞 플레이트 12시 창(중심 (0, 25), 반지름 9) 안, 문 링(이끝 7.75) 밖을 지난다. */
const P_SETTING_WHEEL_1 = (() => {
  const d = pitchRadius(KEYLESS_TEETH.settingIdler, SETTING_MODULE) + pitchRadius(KEYLESS_TEETH.settingWheel1, SETTING_MODULE);
  const a = (148.7 * Math.PI) / 180;
  return new THREE.Vector2(P_SETTING_IDLER.x + d * Math.cos(a), P_SETTING_IDLER.y + d * Math.sin(a));
})();

/** XY 배치(mm). 평행축 물림의 축간거리는 모두 두 피치 반지름의 합이고, 스템과 직각인 두 휠은 중심이 스템 축 위에 있다. */
export const KEYLESS_POS = {
  windingPinionY: 34.4,
  /** 클러치 이(아래쪽 끝) 중심 y — 감기 위치. 이는 세팅 중간 휠 이끝(30.14) 밖에 있다. */
  clutchWindingY: 31.42,
  /** 클러치 이 중심 y — 세팅 위치. 이가 세팅 중간 휠의 이빨 띠 위로 들어온다. */
  clutchSettingY: 31.42 - STEM_TRAVEL,
  crownWheel: P_CROWN_WHEEL,
  intermediateWheel: meshPoint(
    P_CROWN_WHEEL, pitchRadius(KEYLESS_TEETH.crownWheel) + pitchRadius(KEYLESS_TEETH.intermediateWheel),
    P_RATCHET_WHEEL, pitchRadius(KEYLESS_TEETH.intermediateWheel) + pitchRadius(KEYLESS_TEETH.ratchetWheel), -1,
  ),
  ratchetWheel: P_RATCHET_WHEEL,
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

/** 스템 반지름과 단(스템 로컬 y, 감기 위치 = 케이스 좌표). 세팅 레버 핀이 드는 홈과 안쪽 끝 파일럿이 있다. */
const STEM = {
  radius: 0.8, pilotRadius: 0.4, grooveRadius: 0.5,
  innerEnd: 27.2, shoulder: 28.0, groove: [35.35, 36.05],
  /** 크라운 보어 바닥(61.1)에 0.01 못 미치는 바깥 끝. */
  outerEnd: 61.09,
} as const;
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
/** 맞닿는 두 면 사이에 남기는 틈(mm). 간섭 감사 허용 오차(0.01)보다 작다. */
const CONTACT_GAP = 0.005;

/** 요크: 피벗에서 −X로 뻗은 팔(반폭 half) 끝의 손가락(반지름 tip)이 클러치 홈에 든다. */
const YOKE = {
  pivot: new THREE.Vector2(9.4, (31.42 + 0.85) - STEM_TRAVEL / 2), length: 8.2, half: 0.5, tip: 0.3, eye: 0.8,
} as const;
/** 세팅 레버: 핀(로컬 pin)이 스템 홈에 들고, 반대쪽 부리가 요크 팔 윗변을 누른다. 로컬 좌표는 감기 위치 기준이다. */
const SETTING_LEVER = {
  pivot: new THREE.Vector2(4.6, 34.4), pin: new THREE.Vector2(-4.85, 1.3), pinRadius: 0.25, half: 0.4, eye: 0.8, beak: 0.35,
} as const;
/** 요크 스프링: 발(고정단)에서 뻗은 판 끝이 요크 팔 아랫변을 받친다. */
const YOKE_SPRING = { foot: new THREE.Vector2(8.6, 28.9), length: 5.0, footRadius: 0.45, tip: 0.1 } as const;

/** 클러치 이 중심 y가 주어졌을 때 요크 회전각(rad). 손가락 중심이 홈 가운데(이 중심 + 0.85)를 따라간다. */
function yokeAngle(clutch: number): number {
  return Math.asin((YOKE.pivot.y - (clutch + (CLUTCH.spur / 2 + CLUTCH.neckEnd) / 2)) / YOKE.length);
}

/** 스템이 pull만큼 나왔을 때 세팅 레버 회전각(rad). 핀이 스템 홈 가운데를 따라간다. 감기 위치에서 0이다. */
function settingLeverAngle(pull: number): number {
  const pin = SETTING_LEVER.pin;
  const y = (STEM.groove[0] + STEM.groove[1]) / 2 + pull - SETTING_LEVER.pivot.y;
  return Math.PI - Math.asin(y / pin.length()) - Math.atan2(pin.y, pin.x);
}

/** 요크 각이 주어졌을 때 요크 스프링의 방향각(rad). 판 끝이 요크 팔 아랫변에 CONTACT_GAP만큼 떨어져 붙는다. */
function yokeSpringAngle(yoke: number): number {
  const n = new THREE.Vector2(Math.sin(yoke), -Math.cos(yoke));
  const reach = YOKE.half + YOKE_SPRING.tip + CONTACT_GAP - YOKE_SPRING.foot.clone().sub(YOKE.pivot).dot(n);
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
export function clutchMeshAngle(idlerAngle: number): number {
  const t = KEYLESS_TEETH;
  return Math.PI * 1.5 - (t.settingIdler / t.slidingClutch) * (idlerAngle + Math.PI / t.settingIdler - Math.PI / 2);
}

/** 클러치 슬라이드 애니메이션 길이(초). */
export const CLUTCH_SLIDE_SECONDS = 0.15;

/** 클릭(폴)이 톱니 하나를 타 넘을 때의 최대 젖힘각(rad). */
export const CLICK_LIFT = 0.22;

export type CrownMode = 'winding' | 'setting';

function smoothStep(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/**
 * 클러치 슬라이드 진행도(0=감기, 1=세팅)를 스템 축 방향 위치(mm)로 바꾼다.
 * 순수 함수라 테스트에서 상태 매핑을 그대로 검증할 수 있다.
 */
export function clutchY(progress: number): number {
  const e = smoothStep(progress);
  return KEYLESS_POS.clutchWindingY + (KEYLESS_POS.clutchSettingY - KEYLESS_POS.clutchWindingY) * e;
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
  /** 크라운 스핀 각도(rad). movement.crown.rotation.y를 그대로 넘긴다. */
  stemAngle: number;
  /** 모션 웍스 미닛 휠의 각도(rad). 세팅 트레인은 늘 이 휠에 물려 함께 돈다. */
  minuteWheelAngle: number;
  mode: CrownMode;
  /** ClickSpec 순서와 같은 길이의 래칫 각도 배열(rad). */
  ratchetAngles: readonly number[];
  dtSeconds: number;
}

export interface KeylessHandle {
  group: THREE.Group;
  parts: PartEntry[];
  /** 0=감기, 1=세팅. 테스트/디버그용. */
  readonly clutchProgress: number;
  update(input: KeylessInput): void;
  /** 회전 아버(크라운 휠·전달 휠·라체 휠·세팅 중간 휠·세팅 휠 1/2)와 보석, 요크·세팅 레버·클릭 4세트 피벗 고정 나사. */
  hardware: HardwareSpec[];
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

/** 크라운 휠·전달 휠·세팅 중간 휠이 도는 스터드의 반지름과 휠 두께(mm). */
const WINDING_STUD_RADIUS = 0.8 * ARBOR_BODY_RATIO;
const WINDING_WHEEL_THICKNESS = 0.7;
const SETTING_WHEEL_THICKNESS = 0.5;
/** 보석 없이 끝나는 다이얼 쪽 피벗 자리 z(motionWorks·hebrewCalendar와 같은 값). */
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

/**
 * 요크(바스큘): 피벗 눈(원점)에서 −X로 뻗은 곧은 팔. 윗변(+Y)을 세팅 레버 부리가 누르고 아랫변을 스프링이 받치며,
 * 끝의 가는 손가락이 클러치의 칼라와 이 사이 홈에 옆에서 든다.
 */
function yokeShape(): THREE.Shape {
  const { length, half, tip, eye } = YOKE;
  const a = Math.asin(half / eye);
  const s = new THREE.Shape();
  s.moveTo(-eye * Math.cos(a), -half);
  arcLineTo(s, 0, 0, eye, Math.PI + a, Math.PI * 3 - a);
  s.lineTo(-length + 1.6, half);
  s.lineTo(-length + 1.2, tip);
  s.lineTo(-length, tip);
  arcLineTo(s, -length, 0, tip, Math.PI / 2, Math.PI * 1.5);
  s.lineTo(-length + 1.2, -tip);
  s.lineTo(-length + 1.6, -half);
  s.closePath();
  return s;
}

/** 세팅 위치에서 요크 팔 윗변에 닿는 부리 끝 원의 중심(세팅 레버 로컬 좌표, 감기 위치 기준). */
function settingLeverBeak(): THREE.Vector2 {
  const origin = new THREE.Vector2();
  return new THREE.Vector2(-2.9, YOKE.half + SETTING_LEVER.beak + CONTACT_GAP)
    .rotateAround(origin, yokeAngle(KEYLESS_POS.clutchSettingY))
    .add(YOKE.pivot).sub(SETTING_LEVER.pivot)
    .rotateAround(origin, -settingLeverAngle(STEM_TRAVEL));
}

/**
 * 세팅 레버: 와인딩 피니언 바깥을 돌아 스템 위로 뻗은 팔(끝에 핀) + 피벗 눈 + 요크를 누르는 부리.
 * 크라운을 당기면 핀이 끌려 나가며 시계 방향으로 돌고, 부리가 요크를 안쪽으로 민다.
 */
function settingLeverShape(): THREE.Shape {
  const { pin, half, eye, beak } = SETTING_LEVER;
  const b = settingLeverBeak();
  const dir = Math.atan2(b.y, b.x) + Math.PI * 2;
  const root = Math.asin(beak / eye);
  const s = new THREE.Shape();
  s.moveTo(pin.x, pin.y - half);
  s.lineTo(-1.3, pin.y - half);
  s.lineTo(-eye, 0);
  arcLineTo(s, 0, 0, eye, Math.PI, dir - root);
  s.lineTo(b.x + beak * Math.sin(dir), b.y - beak * Math.cos(dir));
  arcLineTo(s, b.x, b.y, beak, dir - Math.PI / 2, dir + Math.PI / 2);
  s.lineTo(eye * Math.cos(dir + root), eye * Math.sin(dir + root));
  s.lineTo(eye, 0);
  s.lineTo(eye, pin.y - 0.1);
  s.lineTo(eye - 0.5, pin.y + half);
  s.lineTo(pin.x, pin.y + half);
  arcLineTo(s, pin.x, pin.y, half, Math.PI / 2, Math.PI * 1.5);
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
 */
export function buildKeylessWorks(mats: WatchMaterials, clickSpecs: readonly ClickSpec[]): KeylessHandle {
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
    [0, STEM.innerEnd], [STEM.pilotRadius, STEM.innerEnd], [STEM.pilotRadius, STEM.shoulder], [STEM.radius, STEM.shoulder],
    [STEM.radius, STEM.groove[0]], [STEM.grooveRadius, STEM.groove[0]], [STEM.grooveRadius, STEM.groove[1]],
    [STEM.radius, STEM.groove[1]], [STEM.radius, STEM.outerEnd], [0, STEM.outerEnd],
  ], { segments: detailSteps(32, 16) }).rotateX(-Math.PI / 2), mats.pinion);
  const stemGroup = new THREE.Group();
  stemGroup.position.set(STEM_X, 0, KEYLESS_Z);
  stemGroup.add(stem);
  group.add(stemGroup);
  add('windingStem', stemGroup, '와인딩 스템',
    '크라운에서 크라운 튜브를 지나 무브먼트로 들어오는 스템이다. 크라운을 돌리면 이 축이 돌고, 당기면 축 방향으로 끌려 나가며 세팅 레버를 돌린다.',
    [0, 14, 0]);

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
  yokePivot.position.set(YOKE.pivot.x, YOKE.pivot.y, KEYLESS_Z + LEVER_Z);
  yokePivot.add(yoke);
  group.add(yokePivot);
  add('yoke', yokePivot, '요크(바스큘)',
    '손가락 끝을 클러치 홈에 걸고 있는 레버다. 세팅 레버에 밀려 회전하며 클러치를 스템 축 방향으로 옮긴다.', [10, 4, 4]);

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
      .rotateX(Math.PI / 2).translate(SETTING_LEVER.pin.x, SETTING_LEVER.pin.y, (pinTop + pinBottom) / 2),
    mats.pinion,
  );
  const settingLeverPivot = new THREE.Group();
  settingLeverPivot.position.set(SETTING_LEVER.pivot.x, SETTING_LEVER.pivot.y, KEYLESS_Z + LEVER_Z);
  settingLeverPivot.add(settingLever, settingLeverPin);
  group.add(settingLeverPivot);
  add('settingLever', settingLeverPivot, '세팅 레버',
    '핀으로 스템 목의 홈을 물고 있는 레버다. 크라운을 당기면 먼저 이 레버가 돌고 반대쪽 부리가 요크를 민다.', [10, 8, 4]);

  // ── 4. 감기 트레인: 크라운 휠 → 전달 휠 → 라체 휠 ─────────────────────
  // 크라운 휠·전달 휠은 크로노그래프 브릿지의 스터드에서 돌고, 라체 휠은 배럴 2 아버의 연장(assembly.ts)에 끼워 맞춘다.
  const windingBore = arborBore({ arborRadius: WINDING_STUD_RADIUS });
  const crownWheel = makeGear(t.crownWheel, WINDING_WHEEL_THICKNESS, mats.ratchet, { spokes: 4, bore: windingBore });
  crownWheel.position.set(P.crownWheel.x, P.crownWheel.y, WINDING_Z);
  group.add(crownWheel);
  add('crownWheel', crownWheel, '크라운 휠',
    '스템 밑에 누워 와인딩 피니언과 직각으로 맞물리는 휠이다. 크라운을 한 방향으로 돌릴 때만 배럴 쪽으로 힘이 간다.', [6, 10, -6]);

  const intermediateWheel = makeGear(t.intermediateWheel, WINDING_WHEEL_THICKNESS, mats.wheel, { spokes: 5, bore: windingBore });
  intermediateWheel.position.set(P.intermediateWheel.x, P.intermediateWheel.y, WINDING_Z);
  group.add(intermediateWheel);
  add('intermediateWindingWheel', intermediateWheel, '감기 전달 휠',
    '크라운 휠과 라체 휠 사이를 잇는 전달 휠이다. 크라운이 12시 쪽에 있어 배럴까지 거리가 멀어 한 단을 더 두었다.',
    [4, 6, -8]);

  const ratchetWheel = makeGear(t.ratchetWheel, WINDING_WHEEL_THICKNESS, mats.ratchet, { spokes: 4, bore: arborBore() });
  ratchetWheel.position.set(P.ratchetWheel.x, P.ratchetWheel.y, WINDING_Z);
  group.add(ratchetWheel);
  add('ratchetWheel', ratchetWheel, '라체 휠',
    '무브먼트 배럴 2의 아버에 고정된 라체 휠이다. 배럴 위 래칫·클릭과 같은 축이라 감은 만큼 태엽이 조여진다.',
    [10, 4, -8]);

  // ── 5. 세팅 트레인: 세팅 중간 휠 → 세팅 휠 1(층간 전달) → 세팅 휠 2 → 미닛 휠 ──
  const idler = makeGear(t.settingIdler, SETTING_WHEEL_THICKNESS, mats.steelWheel, {
    module: SETTING_MODULE, spokes: 4, bore: windingBore,
  });
  idler.position.set(P.settingIdler.x, P.settingIdler.y, SETTING_Z);
  group.add(idler);
  add('settingIdler', idler, '세팅 중간 휠',
    '스템 위에 누워 있는 휠이다. 클러치가 세팅 위치로 내려오면 직각으로 맞물려, 옆에 있는 세팅 휠 1을 돌린다.', [-6, 6, 4]);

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
    '세팅 중간 휠과 맞물리는 세팅 휠이다. 스템 옆 층과 다이얼 쪽 모션 웍스 층을 긴 아버로 잇는다.', [-10, 8, 4]);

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
  poseClicks([]);

  // ── 7. 구동 상태 ──────────────────────────────────────────────────────
  const thetaCrownToInter = angleBetween(P.crownWheel, P.intermediateWheel);
  const thetaInterToRatchet = angleBetween(P.intermediateWheel, P.ratchetWheel);
  const thetaMinuteToSw2 = angleBetween(P.minuteArbor, P.settingWheel2);
  const thetaSw2ToSw1 = angleBetween(P.settingWheel2, P.settingWheel1);
  const thetaSw1ToIdler = angleBetween(P.settingWheel1, P.settingIdler);

  let progress = 0;
  let prevStemAngle = 0;
  /** 감기 모드에서만 누적되는 스템 각도. 세팅 중에는 감기 트레인이 멈춘다. */
  let windingStem = 0;
  let initialized = false;

  const applyWinding = (): void => {
    wp.rotation.z = windingStem;
    crownWheel.rotation.z = crownWheelAngle(windingStem);
    intermediateWheel.rotation.z = meshedAngle(
      crownWheel.rotation.z, t.crownWheel, t.intermediateWheel, thetaCrownToInter,
    );
    ratchetWheel.rotation.z = meshedAngle(
      intermediateWheel.rotation.z, t.intermediateWheel, t.ratchetWheel, thetaInterToRatchet,
    );
  };

  /** 세팅 트레인은 늘 미닛 휠에 물려 있다. 감기 위치에서는 클러치가 떨어져 있어 휠들만 헛돈다. */
  const applySetting = (minuteWheelAngle: number): void => {
    sw2.rotation.z = meshedAngle(minuteWheelAngle, MOTION_WORKS_TEETH.minuteWheel, t.settingWheel2, thetaMinuteToSw2);
    sw1.rotation.z = meshedAngle(sw2.rotation.z, t.settingWheel2, t.settingWheel1Pinion, thetaSw2ToSw1);
    idler.rotation.z = meshedAngle(sw1.rotation.z, t.settingWheel1, t.settingIdler, thetaSw1ToIdler);
  };

  const applyClutch = (): void => {
    const e = smoothStep(progress);
    const y = clutchY(progress);
    stem.position.y = STEM_TRAVEL * e;
    clutchSlide.position.y = y;
    yokePivot.rotation.z = yokeAngle(y);
    settingLeverPivot.rotation.z = settingLeverAngle(STEM_TRAVEL * e);
    yokeSpring.rotation.z = yokeSpringAngle(yokePivot.rotation.z);
    // 감기 위치에서는 피니언과, 세팅 위치에서는 세팅 중간 휠과 이가 맞는 각이다. 그 사이는 가까운 이까지 돌려 잇는다.
    const seek = smoothStep((P.clutchWindingY - y - CLUTCH_SEEK[0]) / (CLUTCH_SEEK[1] - CLUTCH_SEEK[0]));
    const pitch = (Math.PI * 2) / t.slidingClutch;
    const offset = clutchMeshAngle(idler.rotation.z) - windingStem;
    clutch.rotation.z = windingStem + (offset - pitch * Math.round(offset / pitch)) * seek;
  };

  applyWinding();
  applySetting(0);
  applyClutch();

  const hardware: HardwareSpec[] = [
    // 크라운 휠·전달 휠: 크로노그래프 브릿지 윗면에 선 스터드에서 돌고, 끝의 캡 나사가 잡는다.
    // 스템·와인딩 피니언은 Y축으로 도는 축이라 케이스의 스템 구멍이 받친다.
    ...studAxles(
      { crownWheel: P.crownWheel, intermediateWindingWheel: P.intermediateWheel },
      BRIDGE_FACES.chronoBridge[1], WINDING_Z + WINDING_WHEEL_THICKNESS / 2 + 0.05, WINDING_STUD_RADIUS,
    ),
    // 세팅 중간 휠은 키리스 브릿지 밑면에 매달린 스터드에서 돈다.
    ...studAxles(
      { settingIdler: P.settingIdler }, BRIDGE_FACES.keylessBridge[0], SETTING_Z - SETTING_WHEEL_THICKNESS / 2 - 0.05, WINDING_STUD_RADIUS,
    ),
    // 세팅 휠 1의 긴 아버는 키리스 브릿지와 앞 플레이트의 구멍 둘이 잡고, 세팅 휠 2는 앞 플레이트 바깥 면의 스터드에서 돈다.
    {
      kind: 'arbor', owner: 'settingWheel1', x: P.settingWheel1.x, y: P.settingWheel1.y,
      zTop: DIAL_PIVOT_Z, zBottom: SETTING_Z - 0.6, r: 1.0, top: false, bottom: false,
    },
    ...studAxles({ settingWheel2: P.settingWheel2 }, FRONT_PLATE_OUTER_Z, DIAL_PIVOT_Z, DIAL_STUD_RADIUS, false),
    // 요크는 크로노그래프 브릿지에 선 스터드에, 세팅 레버는 키리스 브릿지에 매달린 스터드에 건다.
    ...studScrews(parts, ['yoke'], LEVER_THICKNESS / 2, BRIDGE_FACES.chronoBridge[1]),
    ...studScrews(parts, ['settingLever'], LEVER_THICKNESS / 2, BRIDGE_FACES.keylessBridge[0]),
    ...springPins(parts, ['yokeSpring'], YOKE_SPRING_THICKNESS / 2, BRIDGE_FACES.keylessBridge[0]),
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
    get clutchProgress(): number {
      return progress;
    },
    update(input: KeylessInput): void {
      const target = input.mode === 'setting' ? 1 : 0;
      const step = CLUTCH_SLIDE_SECONDS > 0 ? Math.max(input.dtSeconds, 0) / CLUTCH_SLIDE_SECONDS : 1;
      progress = target > progress
        ? Math.min(target, progress + step)
        : Math.max(target, progress - step);

      // 스템 회전은 크라운에서 오는 절대 각도다. 감기 모드에서 돈 만큼만 감기 트레인에 쌓는다(끊긴 트레인은 멈춘다).
      const delta = initialized ? input.stemAngle - prevStemAngle : 0;
      prevStemAngle = input.stemAngle;
      initialized = true;
      stem.rotation.y = input.stemAngle;
      if (input.mode === 'winding') {
        windingStem += delta;
        applyWinding();
      }
      applySetting(input.minuteWheelAngle);
      applyClutch();

      poseClicks(input.ratchetAngles);
    },
  };
  return handle;
}
