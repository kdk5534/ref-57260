// 크라운 스템의 감기/세팅 전환(와인딩 피니언·슬라이딩 클러치·요크·세팅 레버)과 라체·클릭을 담당하는 키리스 웍스 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createGearGeometry } from '../../geometry/involuteGear';
import { createFlatPartGeometry, arcLineTo, defaultChamfer, PIVOT_HOLE_RADIUS } from '../../geometry/flatPart';
import { ARBOR_FIT_CLEARANCE } from '../../geometry/hardware';
import { meshedAngle } from '../graph';
import type { PartEntry } from '../assembly';
import { arborJewels, arborBore, pivotScrews, type HardwareSpec } from './hardware';

/** 키리스 웍스 공통 모듈(mm). */
export const KEYLESS_MODULE = 0.5;

/**
 * 스템·와인딩 트레인이 놓이는 z(mm).
 * 크라운/펜던트가 케이스 두께 중앙(z=0)에 있으므로 스템도 그 근처여야 크라운과 이어진다.
 * 배럴 대기어(z=0.6)와 센터 휠(z=-1)을 피해 -2.6으로 내렸다.
 */
export const KEYLESS_Z = -2.6;
/** 세팅 휠 2가 미닛 휠과 맞물리는 다이얼 쪽 평면(mm). motionWorks의 미닛 휠 z와 같다. */
export const SETTING_UPPER_Z = 16.05;

/** 스템 축의 x. 크라운이 12시 방향(+Y)이라 스템은 Y축을 따라 들어온다. */
export const STEM_X = 0;

/** 잇수. 모든 물림이 모듈 0.5로 통일돼 축간거리가 피치 반지름 합과 정확히 일치한다. */
export const KEYLESS_TEETH = {
  windingPinion: 10,
  slidingClutch: 10,
  crownWheel: 18,
  intermediateWheel: 26,
  ratchetWheel: 24,
  settingWheel1: 20,
  settingWheel1Pinion: 12,
  settingWheel2: 32,
} as const;

/** XY 배치(mm). 모든 축간거리는 두 피치 반지름의 합과 일치하도록 잡았다. */
export const KEYLESS_POS = {
  windingPinionY: 36.0,
  /** 슬라이딩 클러치 중심 y — 감기 위치(와인딩 피니언과 맞물림). */
  clutchWindingY: 34.6,
  /** 슬라이딩 클러치 중심 y — 세팅 위치(세팅 휠 1과 맞물림). */
  clutchSettingY: 33.4,
  crownWheel: new THREE.Vector2(4.5, 30.638),
  intermediateWheel: new THREE.Vector2(3.993, 19.649),
  /** 라체 휠은 무브먼트 배럴 2의 아버와 동축이다. */
  ratchetWheel: new THREE.Vector2(12.4, 10.4),
  settingWheel1: new THREE.Vector2(-6.8, 30.24),
  settingWheel2: new THREE.Vector2(-11.562, 20.324),
  /** 세팅 휠 2가 물리는 미닛 휠 아버(motionWorks와 같은 값). */
  minuteArbor: new THREE.Vector2(0, 10),
} as const;

/** 클러치 슬라이드 애니메이션 길이(초). */
export const CLUTCH_SLIDE_SECONDS = 0.15;

/** 요크·세팅 레버가 감기/세팅 위치에서 갖는 회전각(rad). */
const YOKE_ANGLE = { winding: 0, setting: -0.16 } as const;
const SETTING_LEVER_ANGLE = { winding: 0, setting: 0.2 } as const;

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
  groupId: PartEntry['groupId'];
}

export interface KeylessInput {
  /** 크라운 스핀 각도(rad). movement.crown.rotation.y를 그대로 넘긴다. */
  stemAngle: number;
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
  /** 회전 아버(크라운 휠·전달 휠·라체 휠·세팅 휠 1/2)와 상하 보석, 요크·세팅 레버·클릭 4세트 피벗 고정 나사. */
  hardware: HardwareSpec[];
}

function makeGear(
  teeth: number, thickness: number, mat: THREE.Material,
  opts: { spokes?: number; bore?: number } = {},
): THREE.Mesh {
  return new THREE.Mesh(createGearGeometry({
    module: KEYLESS_MODULE,
    teeth,
    thickness,
    boreRadius: opts.bore ?? 0,
    spokes: opts.spokes ?? 0,
  }), mat);
}

/** 축이 +Y인 기어(스템 위 부품). 피벗 그룹을 눕히고 자식의 rotation.z로 자전시킨다. */
function makeStemGear(teeth: number, thickness: number, mat: THREE.Material): {
  pivot: THREE.Group; gear: THREE.Mesh;
} {
  const pivot = new THREE.Group();
  pivot.rotation.x = -Math.PI / 2;
  // 스템(반지름 0.8)에 끼운다.
  const gear = makeGear(teeth, thickness, mat, { bore: 0.8 + ARBOR_FIT_CLEARANCE });
  pivot.add(gear);
  return { pivot, gear };
}

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** 요크(바스큘): 클러치 목을 감싸는 두 갈래 포크. 피벗이 원점이고, 밑동이 피벗 눈으로 원점을 감싼다. */
function yokeShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.9, 0);
  s.lineTo(-1.1, 4.2);
  s.lineTo(-3.4, 5.4);
  s.lineTo(-3.4, 6.4);
  s.lineTo(-0.4, 5.6);
  s.lineTo(0.4, 5.6);
  s.lineTo(3.4, 6.4);
  s.lineTo(3.4, 5.4);
  s.lineTo(1.1, 4.2);
  s.lineTo(0.9, 0);
  arcLineTo(s, 0, 0, 0.9, 0, -Math.PI);
  s.closePath();
  return s;
}

/** 세팅 레버: 크라운을 당길 때 요크를 밀어 젖히는 레버. */
function settingLeverShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.8, -1.2);
  s.lineTo(-0.8, 5.0);
  s.lineTo(-2.6, 6.6);
  s.lineTo(-1.4, 7.4);
  s.lineTo(0.8, 5.4);
  s.lineTo(0.8, -1.2);
  s.lineTo(3.6, -2.6);
  s.lineTo(3.0, -3.8);
  s.closePath();
  return s;
}

/** 요크 스프링·클릭 스프링에 쓰는 얇은 블레이드. */
function bladeGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -width / 2);
  s.quadraticCurveTo(length * 0.5, -width * 1.6, length, -width * 0.3);
  s.lineTo(length, width * 0.3);
  s.quadraticCurveTo(length * 0.5, -width * 0.6, 0, width / 2);
  s.closePath();
  // 끝이 가는 스프링이라 모따기를 폭에 맞춰 줄인다.
  return createFlatPartGeometry(s, thickness, { chamfer: Math.min(defaultChamfer(thickness), width * 0.1), curveSegments: 6 });
}

/** 클릭(폴): 피벗 눈(원점)에서 뻗어 래칫 톱니를 무는 갈고리 팔. */
function clickShape(armLength: number): THREE.Shape {
  const s = new THREE.Shape();
  const w = 0.55;
  const eye = 0.7;
  s.moveTo(-eye, 0);
  s.lineTo(-w * 0.7, armLength);
  s.lineTo(w * 1.4, armLength + 0.9);
  s.lineTo(w * 1.6, armLength - 0.2);
  s.lineTo(eye, 0);
  arcLineTo(s, 0, 0, eye, 0, -Math.PI);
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
  const stemGeo = new THREE.CylinderGeometry(0.8, 0.8, 16, 12);
  const stem = new THREE.Mesh(stemGeo, mats.pinion);
  stem.position.set(STEM_X, 38, KEYLESS_Z);
  group.add(stem);
  add('windingStem', stem, '와인딩 스템',
    '크라운에서 무브먼트로 들어오는 각축 스템이다. 크라운을 돌리면 이 축이 돌고, 당기면 축 방향으로 밀려 세팅 모드가 된다.',
    [0, 14, 0]);

  // ── 2. 와인딩 피니언 + 슬라이딩 클러치(캐슬 휠) ────────────────────────
  const wp = makeStemGear(t.windingPinion, 1.4, mats.pinion);
  wp.pivot.position.set(STEM_X, P.windingPinionY, KEYLESS_Z);
  group.add(wp.pivot);
  add('windingPinion', wp.pivot, '와인딩 피니언',
    '스템 위에서 헛도는 피니언이다. 감기 위치에서만 클러치와 물려 크라운 휠로 힘을 넘긴다.', [0, 12, 0]);

  const clutchGroup = new THREE.Group();
  const cl = makeStemGear(t.slidingClutch, 1.8, mats.pinion);
  // 캐슬(성곽) 이빨: 원통 끝면에 세운 사각 이빨.
  const castleGeo = new THREE.BoxGeometry(0.5, 0.6, 0.55);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tooth = new THREE.Mesh(castleGeo, mats.pinion);
    tooth.position.set(1.6 * Math.cos(a), 1.6 * Math.sin(a), 1.2);
    tooth.rotation.z = a;
    cl.gear.add(tooth);
  }
  clutchGroup.add(cl.pivot);
  clutchGroup.position.set(STEM_X, P.clutchWindingY, KEYLESS_Z);
  group.add(clutchGroup);
  add('slidingClutch', clutchGroup, '슬라이딩 클러치(캐슬 휠)',
    '스템 각축에 물려 함께 도는 클러치다. 크라운을 당기면 요크가 밀어 세팅 휠 쪽으로 미끄러진다.', [-8, 10, 0]);

  // ── 3. 요크(바스큘) + 요크 스프링 + 세팅 레버 ─────────────────────────
  // 요크·세팅 레버는 밑면이 피벗 z에 놓인다(두께 0.5).
  const yoke = new THREE.Mesh(
    createFlatPartGeometry(yokeShape(), 0.5, { bore: PIVOT_HOLE_RADIUS }).translate(0, 0, 0.25), mats.leverSteel,
  );
  const yokePivot = new THREE.Group();
  yokePivot.position.set(-2.6, 29.2, KEYLESS_Z - 1.1);
  yokePivot.add(yoke);
  group.add(yokePivot);
  add('yoke', yokePivot, '요크(바스큘)',
    '클러치 목을 감싸는 두 갈래 포크다. 세팅 레버에 밀려 회전하며 클러치를 스템 축 방향으로 옮긴다.', [-10, 6, -4]);

  const yokeSpring = new THREE.Mesh(bladeGeometry(7, 0.7, 0.35), mats.springSteel);
  yokeSpring.position.set(-5.6, 26.6, KEYLESS_Z - 1.1);
  yokeSpring.rotation.z = 1.1;
  group.add(yokeSpring);
  add('yokeSpring', yokeSpring, '요크 스프링',
    '요크를 감기 위치로 밀어 붙이는 판스프링이다. 크라운을 밀어 넣으면 이 스프링이 클러치를 되돌린다.', [-12, 4, -4]);

  const settingLever = new THREE.Mesh(
    createFlatPartGeometry(settingLeverShape(), 0.5, { bore: PIVOT_HOLE_RADIUS }).translate(0, 0, 0.25), mats.leverSteel,
  );
  const settingLeverPivot = new THREE.Group();
  settingLeverPivot.position.set(2.6, 29.6, KEYLESS_Z - 1.1);
  settingLeverPivot.add(settingLever);
  group.add(settingLeverPivot);
  add('settingLever', settingLeverPivot, '세팅 레버',
    '스템 목의 홈을 물고 있는 레버다. 크라운을 당기면 먼저 이 레버가 돌고 그 힘이 요크로 전달된다.', [10, 6, -4]);

  // ── 4. 감기 트레인: 크라운 휠 → 전달 휠 → 라체 휠 ─────────────────────
  // 감기 트레인 휠 보어는 아버(아래 arborJewels, 축 길이 2.0)에 끼워 맞춘다.
  const windingBore = arborBore({ span: 2.0 });
  const crownWheel = makeGear(t.crownWheel, 0.7, mats.ratchet, { spokes: 4, bore: windingBore });
  crownWheel.position.set(P.crownWheel.x, P.crownWheel.y, KEYLESS_Z);
  group.add(crownWheel);
  add('crownWheel', crownWheel, '크라운 휠',
    '와인딩 피니언과 직각으로 맞물리는 휠이다. 크라운을 한 방향으로 돌릴 때만 배럴 쪽으로 힘이 간다.', [6, 10, -6]);

  const intermediateWheel = makeGear(t.intermediateWheel, 0.7, mats.wheel, { spokes: 5, bore: windingBore });
  intermediateWheel.position.set(P.intermediateWheel.x, P.intermediateWheel.y, KEYLESS_Z);
  group.add(intermediateWheel);
  add('intermediateWindingWheel', intermediateWheel, '감기 전달 휠',
    '크라운 휠과 라체 휠 사이를 잇는 전달 휠이다. 크라운이 12시 쪽에 있어 배럴까지 거리가 멀어 한 단을 더 두었다.',
    [4, 6, -8]);

  const ratchetWheel = makeGear(t.ratchetWheel, 0.7, mats.ratchet, { spokes: 4, bore: windingBore });
  ratchetWheel.position.set(P.ratchetWheel.x, P.ratchetWheel.y, KEYLESS_Z);
  group.add(ratchetWheel);
  add('ratchetWheel', ratchetWheel, '라체 휠',
    '무브먼트 배럴 2의 아버에 고정된 라체 휠이다. 배럴 위 래칫·클릭과 같은 축이라 감은 만큼 태엽이 조여진다.',
    [10, 4, -8]);

  // ── 5. 세팅 트레인: 세팅 휠 1(층간 전달) → 세팅 휠 2 → 미닛 휠 ────────
  const sw1 = new THREE.Group();
  // 세팅 휠 1의 휠·피니언은 자체 아버 막대(반지름 0.5)에 끼운다.
  const sw1Bore = 0.5 + ARBOR_FIT_CLEARANCE;
  const sw1Wheel = makeGear(t.settingWheel1, 0.7, mats.steelWheel, { spokes: 4, bore: sw1Bore });
  const sw1Pinion = makeGear(t.settingWheel1Pinion, 0.7, mats.pinion, { bore: sw1Bore });
  sw1Pinion.position.z = SETTING_UPPER_Z - KEYLESS_Z;
  const sw1Arbor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, SETTING_UPPER_Z - KEYLESS_Z, 10), mats.pinion,
  );
  sw1Arbor.rotation.x = Math.PI / 2;
  sw1Arbor.position.z = (SETTING_UPPER_Z - KEYLESS_Z) / 2;
  sw1.add(sw1Wheel, sw1Pinion, sw1Arbor);
  sw1.position.set(P.settingWheel1.x, P.settingWheel1.y, KEYLESS_Z);
  group.add(sw1);
  add('settingWheel1', sw1, '세팅 휠 1',
    '클러치와 맞물리는 세팅 휠이다. 스템이 있는 z층과 다이얼 쪽 모션 웍스 층을 긴 아버로 잇는다.', [-10, 8, 4]);

  const sw2 = makeGear(t.settingWheel2, 0.55, mats.steelWheel, { spokes: 5, bore: arborBore({ span: 0.8 }) });
  sw2.position.set(P.settingWheel2.x, P.settingWheel2.y, SETTING_UPPER_Z);
  group.add(sw2);
  add('settingWheel2', sw2, '세팅 휠 2',
    '세팅 휠 1과 미닛 휠 사이를 잇는 휠이다. 세팅 모드에서 크라운을 돌리면 모션 웍스를 역구동한다.', [-14, 4, 8]);

  // ── 6. 클릭(폴) + 클릭 스프링 ─────────────────────────────────────────
  interface ClickRig { pivot: THREE.Group; teeth: number }
  const clickRigs: ClickRig[] = [];
  for (const spec of clickSpecs) {
    const armLength = spec.radius * 0.55 + 1.4;
    const pivotX = spec.center.x + (spec.radius + armLength * 0.72) * Math.cos(spec.bearing);
    const pivotY = spec.center.y + (spec.radius + armLength * 0.72) * Math.sin(spec.bearing);

    const pivot = new THREE.Group();
    pivot.position.set(pivotX, pivotY, spec.z);
    // 팔의 로컬 +Y가 래칫 중심을 향하게 세운다.
    pivot.rotation.z = Math.atan2(spec.center.y - pivotY, spec.center.x - pivotX) - Math.PI / 2;
    const click = new THREE.Mesh(
      createFlatPartGeometry(clickShape(armLength), 0.5, { bore: PIVOT_HOLE_RADIUS }), mats.leverSteel,
    );
    pivot.add(click);
    group.add(pivot);
    add(spec.id, pivot, spec.nameKo, spec.description,
      [pivotX * 0.3, pivotY * 0.3, spec.z > 0 ? 8 : -8], spec.groupId);

    const spring = new THREE.Mesh(bladeGeometry(armLength * 0.9, 0.6, 0.3), mats.springSteel);
    spring.position.set(pivotX, pivotY, spec.z - 0.6);
    spring.rotation.z = pivot.rotation.z + 1.9;
    group.add(spring);
    add(`${spec.id}Spring`, spring, `${spec.nameKo} 스프링`,
      '클릭을 래칫 톱니에 눌러 붙이는 판스프링이다. 톱니를 타 넘을 때마다 튕겨 되돌린다.',
      [pivotX * 0.35, pivotY * 0.35, spec.z > 0 ? 10 : -10], spec.groupId);

    clickRigs.push({ pivot, teeth: spec.teeth });
  }

  // ── 7. 구동 상태 ──────────────────────────────────────────────────────
  const thetaCrownToInter = angleBetween(P.crownWheel, P.intermediateWheel);
  const thetaInterToRatchet = angleBetween(P.intermediateWheel, P.ratchetWheel);
  const thetaSw1ToSw2 = angleBetween(P.settingWheel1, P.settingWheel2);

  let progress = 0;
  let prevStemAngle = 0;
  /** 감기 모드에서만 누적되는 스템 각도. 세팅 중에는 감기 트레인이 멈춘다. */
  let windingStem = 0;
  /** 세팅 모드에서만 누적되는 스템 각도. */
  let settingStem = 0;
  let initialized = false;

  const applyWinding = (): void => {
    wp.gear.rotation.z = windingStem;
    // 직각(베벨) 물림이라 위상 항 없이 잇수비만 쓴다.
    crownWheel.rotation.z = -windingStem * (t.windingPinion / t.crownWheel);
    intermediateWheel.rotation.z = meshedAngle(
      crownWheel.rotation.z, t.crownWheel, t.intermediateWheel, thetaCrownToInter,
    );
    ratchetWheel.rotation.z = meshedAngle(
      intermediateWheel.rotation.z, t.intermediateWheel, t.ratchetWheel, thetaInterToRatchet,
    );
  };

  const applySetting = (): void => {
    cl.gear.rotation.z = settingStem;
    sw1.rotation.z = -settingStem * (t.slidingClutch / t.settingWheel1);
    sw2.rotation.z = meshedAngle(
      sw1.rotation.z, t.settingWheel1Pinion, t.settingWheel2, thetaSw1ToSw2,
    );
  };

  const applyClutch = (): void => {
    const e = smoothStep(progress);
    clutchGroup.position.y = clutchY(progress);
    yokePivot.rotation.z = YOKE_ANGLE.winding + (YOKE_ANGLE.setting - YOKE_ANGLE.winding) * e;
    settingLeverPivot.rotation.z = SETTING_LEVER_ANGLE.winding
      + (SETTING_LEVER_ANGLE.setting - SETTING_LEVER_ANGLE.winding) * e;
  };

  applyClutch();
  applyWinding();
  applySetting();

  const hardware: HardwareSpec[] = [
    // 회전 아버(크라운 휠·전달 휠·라체 휠)와 상하 보석 — KEYLESS_Z 평면 위아래.
    // 스템·와인딩 피니언은 Y축으로 도는 축이라 Z 방향 보석 쌍으로 받칠 수 없어 넣지 않는다.
    ...arborJewels(
      { crownWheel: P.crownWheel, intermediateWindingWheel: P.intermediateWheel, ratchetWheel: P.ratchetWheel },
      KEYLESS_Z + 1.0, KEYLESS_Z - 1.0,
    ),
    // 세팅 휠 1은 KEYLESS_Z~SETTING_UPPER_Z를 잇는 자체 아버 막대가 있어 양 끝 보석만 놓는다.
    { kind: 'jewel', owner: 'settingWheel1', x: P.settingWheel1.x, y: P.settingWheel1.y, z: SETTING_UPPER_Z + 0.3, r: 1.0 },
    { kind: 'jewel', owner: 'settingWheel1', x: P.settingWheel1.x, y: P.settingWheel1.y, z: KEYLESS_Z - 1.0, r: 1.0, back: true },
    // 세팅 휠 2는 다이얼 쪽 평면에 얹는다.
    ...arborJewels({ settingWheel2: P.settingWheel2 }, SETTING_UPPER_Z + 0.4, SETTING_UPPER_Z - 0.4),
    // 요크·세팅 레버 피벗 나사: 레버(두께 0.5, 밑면이 피벗 z) 밑면에서 조인다.
    { kind: 'screw', owner: 'yoke', size: 'pivot', x: -2.6, y: 29.2, z: KEYLESS_Z - 1.1, back: true },
    { kind: 'screw', owner: 'settingLever', size: 'pivot', x: 2.6, y: 29.6, z: KEYLESS_Z - 1.1, back: true },
    // 클릭 4세트 피벗 나사: 클릭(두께 0.5, 피벗 z 중심)의 바깥면에 앉는다.
    ...pivotScrews(parts, clickSpecs.filter((s) => s.z > 0).map((s) => s.id), 0.25),
    ...pivotScrews(parts, clickSpecs.filter((s) => s.z <= 0).map((s) => s.id), 0.25, true),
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
      applyClutch();

      // 스템 회전은 크라운에서 오는 절대 각도라 모드별 누적으로 나눈다(끊긴 트레인은 멈춘다).
      const delta = initialized ? input.stemAngle - prevStemAngle : 0;
      prevStemAngle = input.stemAngle;
      initialized = true;
      stem.rotation.y = input.stemAngle;
      if (input.mode === 'winding') {
        windingStem += delta;
        applyWinding();
        cl.gear.rotation.z = windingStem;
      } else {
        settingStem += delta;
        applySetting();
      }

      for (let i = 0; i < clickRigs.length; i++) {
        const rig = clickRigs[i];
        rig.pivot.children[0].rotation.z = clickAngle(input.ratchetAngles[i] ?? 0, rig.teeth);
      }
    },
  };
  return handle;
}
