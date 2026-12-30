// 각 기구 모듈이 자신의 회전축·레버 피벗 좌표에서 하드웨어(보석·아버·나사·핀·필러·스터드·와셔) 배치 스펙을 뽑아내는 공용 헬퍼.
import type { PartEntry } from '../assembly';
import { ARBOR_BODY_RATIO, ARBOR_FIT_CLEARANCE, JEWEL_PROPORTIONS, JEWEL_RADIUS_PER_SPAN, type ScrewSize } from '../../geometry/hardware';
import { SPRING_PIN_RADIUS } from '../../geometry/flatPart';
import type { WatchMaterials } from '../../scene/materials';

export type GroupId = PartEntry['groupId'];
export type Vec2Like = { x: number; y: number };
export type Axis = readonly [number, number, number];

interface SpecBase {
  /**
   * 이 하드웨어가 고정·지지하는 부품의 PartEntry id. 라벨에 그 부품 이름이 들어가고,
   * 분해 뷰에서 그 부품의 이동을 따라간다.
   */
  owner: string;
  /** 소속 기구 그룹(그룹 솔로 기준). 생략하면 owner 부품의 그룹을 따른다. */
  groupId?: GroupId;
  /** 재질 슬롯. 생략하면 종류별 기본값(나사 polishedSteel, 보석 ruby, 샤통 polishedGold, 그 외 pinion). */
  material?: keyof WatchMaterials;
}

/** 한 점에 놓이는 하드웨어의 방향. 생략하면 +Z(앞), back이면 −Z(뒤), axis를 주면 그 단위 벡터. */
interface Oriented {
  axis?: Axis;
  back?: boolean;
}

/** 일자 홈 나사. (x, y, z)는 나사가 박히는 표면 위의 점이고 머리가 방향 쪽으로 선다. */
export interface ScrewSpec extends SpecBase, Oriented {
  kind: 'screw';
  x: number; y: number; z: number;
  size: ScrewSize;
  /** true면 머리의 절반이 표면 아래 카운터보어에 묻힌다. 기본은 머리 밑면이 표면에 앉는다. */
  sunk?: boolean;
}

/**
 * 보석 세팅 방식. 생략하면 보석 크기로 정한다(movement/hardware.ts의 CHATON_MIN_RADIUS·CHATON_SCREW_MIN_RADIUS).
 * 샤통 나사는 샤통이 플레이트·브릿지 면에 앉을 때만 의미가 있으므로, 받쳐 줄 면이 없는 보석은 false로 끈다.
 */
export interface JewelSetting {
  /** 골드 샤통에 물릴지. */
  chaton?: boolean;
  /** 샤통을 나사 3개로 고정할지. */
  chatonScrews?: boolean;
  /**
   * 이 보석이 박혀 있는 플레이트·브릿지의 PartEntry id. 분해 뷰에서 보석(과 샤통·샤통 나사)이 owner가 아니라
   * 이 부품을 따라간다. 생략하면 owner에 박힌 것으로 본다.
   */
  mount?: string;
  /**
   * true면 보석 자리에서 판 반대쪽 면까지 뚫는 구멍을 아버 몸통에 틈 SLEEVE_GAP으로 맞춰 둘째 베어링으로 쓴다.
   * 받칠 판이 한쪽에만 있는 축은 이렇게 판 한 장 안에서 두 군데로 잡힌다.
   */
  sleeve?: boolean;
}

/**
 * 회전축 하나: 양 끝 보석 + 그 사이를 잇는 아버. zTop/zBottom은 두 보석의 중심 z다(순서 무관).
 * 같은 XY 축에서 구간이 겹치는 스펙은 아버 하나로 합쳐지고 보석은 합친 구간의 양 끝에만 남는다.
 */
export interface ArborSpec extends SpecBase {
  kind: 'arbor';
  x: number; y: number;
  zTop: number; zBottom: number;
  /** 보석 반지름(mm). 축이 짧으면 두 보석이 겹치지 않게 자동으로 줄어든다. */
  r: number;
  /** 아버 몸통 반지름(mm). 생략하면 보석 반지름 × 0.42. */
  arborRadius?: number;
  /**
   * 위(+Z)·아래 끝의 보석 세팅. false면 그 끝은 보석 없이 피벗만 남는다(플레이트에 직접 도는 플레인 베어링).
   * 'plain'이면 피벗도 없이 몸통 굵기 그대로 끝난다(판 구멍을 지나 나와 끝에 휠을 압입한 축).
   */
  top?: JewelSetting | false | 'plain';
  bottom?: JewelSetting | false | 'plain';
}

/**
 * 한쪽 피벗만 받치는 보석 하나. 오일 싱크가 방향 쪽을 향한다(받치는 부품의 반대쪽).
 * 부품이 자체 축 막대를 이미 갖고 있어 아버를 따로 두지 않는 축도 이것으로 놓는다.
 */
export interface JewelSpec extends SpecBase, Oriented, JewelSetting {
  kind: 'jewel';
  x: number; y: number; z: number;
  r: number;
}

/** 스테디 핀(브릿지·코크 위치 결정 핀). (x, y, z)가 밑면, 방향 쪽으로 length만큼 뻗는다. */
export interface SteadyPinSpec extends SpecBase, Oriented {
  kind: 'steadyPin';
  x: number; y: number; z: number;
  r: number;
  length: number;
}

/** 필러(플레이트·브릿지 사이 기둥). zTop~zBottom을 잇는다. */
export interface PillarSpec extends SpecBase {
  kind: 'pillar';
  x: number; y: number;
  zTop: number; zBottom: number;
  r: number;
}

/** 스터드(레버 피벗대). (x, y, z)가 플레이트에 닿는 밑면, 방향 쪽으로 height만큼 선다. */
export interface StudSpec extends SpecBase, Oriented {
  kind: 'stud';
  x: number; y: number; z: number;
  r: number;
  height: number;
  /** true면 받침 칼라 없이 판에 압입한 기둥이다(판 바로 위에서 도는 휠의 고정 축). */
  plain?: boolean;
}

/** 와셔. (x, y, z)가 밑면, 방향 쪽으로 thickness만큼 두껍다. */
export interface WasherSpec extends SpecBase, Oriented {
  kind: 'washer';
  x: number; y: number; z: number;
  rInner: number;
  rOuter: number;
  thickness: number;
}

export type HardwareSpec =
  | ScrewSpec | ArborSpec | JewelSpec | SteadyPinSpec | PillarSpec | StudSpec | WasherSpec;

/**
 * 회전축 목록(owner 부품 id → 축 XY)에서 "축마다 상하 보석 + 아버"를 뽑는다.
 * zA/zB는 그 모듈 z 슬라이스 띠의 양 끝(두 보석의 중심)이다.
 */
export function arborJewels(
  sites: Readonly<Record<string, Vec2Like>>,
  zA: number, zB: number,
  opts: { r?: number; arborRadius?: number } = {},
): ArborSpec[] {
  return Object.entries(sites).map(([owner, p]) => ({
    kind: 'arbor', owner, x: p.x, y: p.y, zTop: zA, zBottom: zB, r: opts.r ?? 1.0, arborRadius: opts.arborRadius,
  }));
}

/**
 * 배럴 브릿지 윗면 z(mm). 브릿지 위로 지나는 리피터 구동 휠(밑면 9.64) 바로 밑이다. 브릿지 정의(assembly.ts)와
 * 이 면에 보석을 박는 모듈(파워리저브 차동)이 함께 쓴다.
 */
export const BARREL_BRIDGE_FACE_Z = 9.55;
/** 알람 브릿지 윗면 z(mm). 브릿지 정의(assembly.ts)와, 이 면에 아버를 세우는 알람 해머 트레인이 함께 쓴다. */
export const ALARM_BRIDGE_FACE_Z = -3.156;

/**
 * 브릿지마다의 아래·위 면 z(mm). 브릿지 정의(assembly.ts)와, 이 면에 보석·스터드를 세우는 모듈이 함께 쓴다.
 * - chronoWheelBridge: 스플릿 랙 윗면(−11.45)과 트레인 브릿지 밑면(−10.59) 높이 사이. 크로노 축들의 위 피벗을 받친다.
 * - alarmTrainBridge: 알람 거버너 윗면(−1.86) 위. 알람 해머 트레인의 위 피벗을 받친다.
 * - sonnerieBridge: 타격 대기어 밑면(4.65) 아래. sonnerieLeverBridge: 리프팅 레버 4(윗면 8.29)와 플라이 휠(밑면 9.11) 사이.
 *   sonnerieTopBridge: 문 전달 기어 윗면(10.55)과 캘린더 층 사이.
 * - keylessBridge: 크라운 위치 레버(윗면 3.3)와 배럴 브릿지 밑면 사이.
 * - repeaterPlate: 투르비용 브릿지 윗면(8.84)과 리피터 맨 아래 슬라이스(밑면 9.64) 사이.
 * - handCock: 히브리 24시간 휠 윗면(16.28)과 3시 바늘의 맨 아래 휠(16.9) 사이. 3시 바늘 핀이 여기에 선다.
 */
export const BRIDGE_FACES = {
  chronoWheelBridge: [-11.4, -10.62],
  chronoBridge: [-6.452, -4.548],
  strikingBridge: [-3.602, -1.698],
  alarmBridge: [-4.244, ALARM_BRIDGE_FACE_Z],
  alarmTrainBridge: [-1.7, -0.9],
  sonnerieBridge: [3.55, 4.45],
  keylessBridge: [4.45, 5.25],
  hammerBridge: [5.05, 5.65],
  barrelBridge: [7.918, BARREL_BRIDGE_FACE_Z],
  sonnerieLeverBridge: [8.56, 9.01],
  repeaterPlate: [8.88, 9.5],
  sonnerieTopBridge: [10.7, 11.6],
  handCock: [16.35, 16.65],
} as const;

/** 타격·알람 배럴의 아버가 브릿지 위로 나와 대기어의 아버로 이어지는 자리의 z(mm). */
export const BARREL_JOINT_Z = { striking: BRIDGE_FACES.strikingBridge[1] + 0.05, alarm: BRIDGE_FACES.alarmBridge[1] + 0.05 } as const;

/** 앞 메인 플레이트의 안쪽 면(캘린더 층 쪽)과 바깥 면(다이얼 쪽) z(mm). */
export const FRONT_PLATE_INNER_Z = 13.2;
export const FRONT_PLATE_OUTER_Z = 14.8;
/** 뒤 메인 플레이트의 안쪽 면 z(mm). 브릿지 필러와 크로노 축의 밑 보석이 여기에 선다. */
export const BACK_PLATE_INNER_Z = -13.2;
/** 뒤 메인 플레이트의 바깥 면 z. */
export const BACK_PLATE_OUTER_Z = -14.8;

/** 센터 아버(트레인 브릿지 → 캐논 피니언)의 몸통 반지름과 보석 반지름(mm). 센터 휠·리피터 구동 휠·캐논 피니언이 여기에 끼워진다. */
export const CENTER_ARBOR_RADIUS = 0.9;
export const CENTER_JEWEL_RADIUS = 1.4;

/**
 * 앞 플레이트 한가운데 박힌 센터 튜브(mm). 센터 아버가 속을 지나 캐논 피니언까지 올라가고,
 * 날짜 스타와 월 이송 핑거가 겉을 돈다. 아래 끝 턱이 날짜 스타를 받친다.
 */
export const CENTER_TUBE = { inner: 0.93, outer: 1.35, collar: 1.9, bottom: 11.28, collarTop: 11.46 } as const;

/** 표시 휠(요일·월·히브리) 아버의 보석 반지름(mm). 같은 축에 얹히는 캘린더 모듈 부품의 보어도 이 아버에 맞춘다. */
export const DISPLAY_JEWEL_RADIUS = 1.1;

/**
 * 아버에 끼울 휠·피니언·캠의 보어 반지름(그 아버의 몸통 반지름 + 틈). 인자는 그 축의 아버 스펙과 같게 준다:
 * r은 보석 반지름(arborJewels 기본 1.0), span은 두 보석 중심 거리(|zA − zB|), arborRadius는 명시한 몸통 반지름.
 * 축이 보석 반지름보다 충분히 길면 span은 생략해도 된다. 같은 축에서 다른 모듈의 아버와 합쳐지는 자리는
 * 합쳐진 아버의 값(전체 길이, 큰 쪽 보석 반지름)을 줘야 한다 — 어긋나면 tests/hardware.test.ts의 보어 맞춤 테스트가 잡는다.
 */
export function arborBore(spec: { r?: number; span?: number; arborRadius?: number } = {}): number {
  const r = Math.min(spec.r ?? 1.0, (spec.span ?? Infinity) * JEWEL_RADIUS_PER_SPAN);
  return (spec.arborRadius ?? r * ARBOR_BODY_RATIO) + ARBOR_FIT_CLEARANCE;
}

/**
 * 레버·점퍼·스프링의 피벗 고정 나사를 부품마다 1개씩 뽑는다(실물 관행: 피벗대 하나에 나사 하나).
 * 부품 오브젝트의 원점이 피벗이고 두께 중심이 원점 z라는 모듈 공통 규칙을 그대로 쓴다 — 나사 머리는
 * 부품 바깥면(원점 z ± halfThickness)에 앉는다. back이면 뒤(−Z)에서 조인다.
 */
export function pivotScrews(
  parts: readonly PartEntry[], ids: readonly string[], halfThickness: number, back = false,
): ScrewSpec[] {
  return ids.map((id) => {
    const part = parts.find((p) => p.id === id);
    if (!part) throw new Error(`pivotScrews: 부품 '${id}'가 없다`);
    const { x, y, z } = part.object.position;
    return { kind: 'screw', owner: id, size: 'pivot', x, y, z: z + (back ? -halfThickness : halfThickness), back };
  });
}

/** 스터드 뿌리와 판 면 사이의 틈(mm). 두 면이 한 평면에 겹쳐 어른거리지 않는 값이다. */
const STUD_ROOT_GAP = 0.005;

/**
 * 받칠 판이 한쪽에만 있는 휠의 고정 축: 판 면 face에 압입한 기둥이 end까지 서고(또는 매달리고) 그 둘레를 휠이 돈다.
 * 끝의 캡 나사가 휠이 빠지지 않게 잡는다. r은 기둥 반지름(그 축 부품의 보어 − 틈)이다. 다이얼이나 이웃 부품이 바로 위를
 * 덮어 빠질 수 없는 축은 cap을 끈다.
 */
export function studAxles(
  sites: Readonly<Record<string, Vec2Like>>, face: number, end: number, r: number, cap = true,
): HardwareSpec[] {
  const back = end < face;
  const root = face + (back ? -STUD_ROOT_GAP : STUD_ROOT_GAP);
  return Object.entries(sites).flatMap(([owner, p]): HardwareSpec[] => [
    { kind: 'stud', owner, x: p.x, y: p.y, z: root, r, height: Math.abs(end - root), plain: true, back },
    ...(cap ? [{ kind: 'screw', owner, size: 'pivot', x: p.x, y: p.y, z: end, back } as const] : []),
  ]);
}

/** 슬리브 구멍과 아버 몸통 사이의 반지름 틈(mm). */
export const SLEEVE_GAP = 0.03;

/**
 * 받칠 판이 한쪽에만 있는 회전 아버: 판 mount의 먼 쪽 면(farFace)에 보석을 면과 같은 높이로 묻고, 몸통이 판을 꽉 맞게 지나
 * end까지 뻗어 휠·피니언을 싣는다. 여러 부품이 한 축에 묶여 도는 자리에 쓴다(따로 도는 휠 하나는 studAxles).
 */
export function overhungArbors(
  sites: Readonly<Record<string, Vec2Like>>, mount: string, farFace: number, end: number, r: number,
): ArborSpec[] {
  const up = end > farFace;
  const seat = farFace + (up ? 1 : -1) * JEWEL_PROPORTIONS.halfThickness * r;
  const bearing: JewelSetting = { mount, sleeve: true, chaton: false };
  return Object.entries(sites).map(([owner, p]) => ({
    kind: 'arbor', owner, x: p.x, y: p.y, zTop: Math.max(seat, end), zBottom: Math.min(seat, end), r,
    top: up ? 'plain' : bearing, bottom: up ? bearing : 'plain',
  }));
}

/** 판스프링 고정단의 핀: 판 면 face에 압입해 스프링 발(부품 원점)의 구멍을 지나 반대쪽 면 바로 너머까지 선다. */
export function springPins(
  parts: readonly PartEntry[], ids: readonly string[], halfThickness: number, face: number,
): SteadyPinSpec[] {
  return pivotScrews(parts, ids, 0).map(({ owner, x, y, z }) => {
    const back = z < face;
    const root = face + (back ? -STUD_ROOT_GAP : STUD_ROOT_GAP);
    return { kind: 'steadyPin', owner, x, y, z: root, r: SPRING_PIN_RADIUS, length: Math.abs(z - root) + halfThickness + 0.04, back };
  });
}

/** 앞 플레이트 바깥 면에 박혀 다이얼 밑 휠을 싣는 스터드의 반지름(mm). */
export const DIAL_STUD_RADIUS = ARBOR_BODY_RATIO;

/** 스터드 끝에 압입해 휠이 빠지지 않게 막는 와셔. z는 휠 쪽 면이다. */
export function stopWashers(
  sites: Readonly<Record<string, Vec2Like>>, z: number, r = DIAL_STUD_RADIUS, back = false,
): HardwareSpec[] {
  return Object.entries(sites).map(([owner, p]) => (
    { kind: 'washer', owner, x: p.x, y: p.y, z, rInner: r, rOuter: r + 0.18, thickness: 0.08, back }
  ));
}

/** 레버 피벗 스터드 반지름(mm). 피벗 나사 생크(0.22)가 속에 박히고 나사 머리(0.5)보다 가늘다. */
const LEVER_STUD_RADIUS = 0.4;
/** 스터드 끝과 레버 면 사이의 틈(mm). */
const LEVER_STUD_GAP = 0.01;

/** 레버 피벗: 판 면 face에 스터드를 세워 레버를 얹고, 레버의 반대쪽 면에서 나사를 스터드에 박는다. */
export function studScrews(
  parts: readonly PartEntry[], ids: readonly string[], halfThickness: number, face: number,
): HardwareSpec[] {
  return ids.flatMap((id): HardwareSpec[] => {
    const back = parts.find((p) => p.id === id)!.object.position.z < face;
    const [screw] = pivotScrews(parts, [id], halfThickness, back);
    return [screw, {
      kind: 'stud', owner: id, x: screw.x, y: screw.y, z: face + (back ? -STUD_ROOT_GAP : STUD_ROOT_GAP), r: LEVER_STUD_RADIUS, back,
      height: Math.abs(face - screw.z) - 2 * halfThickness - LEVER_STUD_GAP - STUD_ROOT_GAP,
    }];
  });
}
