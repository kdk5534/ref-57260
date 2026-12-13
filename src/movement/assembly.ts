// 무브먼트 부품을 실제 치수·맞물림 조건에 맞춰 배치하고 분해 뷰 메타데이터를 제공하는 조립 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../scene/materials';
import { createGearGeometry } from '../geometry/involuteGear';
import { setPartDetail } from '../geometry/flatPart';
import { ARBOR_BODY_RATIO, ARBOR_FIT_CLEARANCE, type ScrewSize } from '../geometry/hardware';
import { createBarrel, BarrelAssembly } from '../geometry/mainspring';
import { createTourbillon, TourbillonHandle, TOURBILLON_DIMENSIONS, FIXED_WHEEL_SCREWS, type CageSites } from '../geometry/tourbillon';
import {
  createBridgeGeometry, bridgeFaceOffset, createMainPlateGeometry,
  createHammer, hammerEyeHalfThickness, createGongs, createColumnWheel, columnWheelSeatFloor,
  createCrown, createCaseBand, createBezel, createSapphire, createBow,
} from '../geometry/parts';
import { buildMotionWorks, MotionWorksHandle } from './modules/motionWorks';
import { buildKeylessWorks, KeylessHandle, ClickSpec } from './modules/keyless';
import { buildPerpetualCalendar, PerpetualCalendarHandle } from './modules/perpetualCalendar';
import { buildChronographWorks, ChronographHandle } from './modules/chronograph';
import { buildAstroWorks, AstroWorksHandle } from './modules/astro';
import { buildEquationWorks, EquationWorksHandle } from './modules/equation';
import { buildHebrewCalendar, HebrewCalendarHandle } from './modules/hebrewCalendar';
import { buildRepeater, RepeaterHandle } from './modules/repeater';
import { buildSonnerie, SonnerieHandle } from './modules/sonnerie';
import { buildAlarm, AlarmHandle } from './modules/alarm';
import { buildPowerReserve, PowerReserveHandle } from './modules/powerReserve';
import { DEFAULT_OWNER_CITY } from '../core/cities';
import { HardwareRegistry, jewelSeatZ } from './hardware';
import { arborBore, DISPLAY_JEWEL_RADIUS, type ScrewSpec, type JewelSpec, type PillarSpec } from './modules/hardware';

export interface PartEntry {
  id: string;
  object: THREE.Object3D;
  /** 부품 한국어 이름. */
  nameKo: string;
  /** 1~2문장 한국어 설명 (부품 라벨 UI용). */
  description: string;
  /** 분해 뷰에서 이동할 방향/거리 (mm). 원래 위치 기준 상대값. */
  explodeOffset: THREE.Vector3;
  /**
   * 기구 그룹 (그룹 솔로 모드용). A=시각/트레인, B=퍼페추얼 캘린더, C=히브리력, D=천문,
   * E=이퀘이션, F=크로노그래프, G=차임/소네리/리피터, H=알람, I=파워리저브/와인딩,
   * case=케이스 외장, base=플레이트/브릿지/나사/보석 등 공용 기반.
   */
  groupId: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'case' | 'base';
}

/** 기어 트레인 한 마디. 구동원과의 관계로 회전각을 유도하는 데 필요한 정보를 담는다. */
export interface TrainGear {
  id: string;
  mesh: THREE.Mesh;
  /** 잇수. */
  teeth: number;
  /** 구동 기어 id. null이면 시각에서 직접 각도를 구하는 기준 기어. */
  driverId: string | null;
  /** 구동 기어와 동축(같은 축에 압입)인지. 동축이면 회전각이 같다. */
  coaxial: boolean;
  /** 구동 기어 중심 → 이 기어 중심의 방향각(rad). 동축이면 무시한다. */
  theta: number;
}

export interface MovementHandle {
  /** 무브먼트 전체 (케이스 제외). */
  group: THREE.Group;
  /** 케이스(밴드/베젤/사파이어 앞뒤/보우/크라운). */
  caseGroup: THREE.Group;
  /** 분해/라벨 대상 전 부품. */
  parts: PartEntry[];
  tourbillon: TourbillonHandle;
  /** 5개, 공 옆에 부챗살로 배치. 인덱스가 곧 공 번호다. */
  hammers: THREE.Group[];
  gongs: THREE.Mesh[];
  /** 트윈 배럴 2개. */
  movementBarrels: BarrelAssembly[];
  strikingBarrel: BarrelAssembly;
  alarmBarrel: BarrelAssembly;
  /** 크로노그래프 컬럼 휠 3개. */
  columnWheels: THREE.Group[];
  crown: THREE.Group;
  /** 문페이즈 디스크 (달 돔 2개가 180°로 붙은 회전 원판). */
  moonDisc: THREE.Group;
  calendarWheels: {
    dateWheel: THREE.Object3D;
    dayWheel: THREE.Object3D;
    monthWheel: THREE.Object3D;
    hebrewWheel: THREE.Object3D;
  };
  /** 기어 트레인 정의 (배열 순서 = 구동 전파 순서). */
  train: TrainGear[];
  /** 모션 웍스(캐논 피니언 → 미닛 휠/피니언 → 아워 휠, 12:1). */
  motionWorks: MotionWorksHandle;
  /** 퍼페추얼 캘린더 기구(24시간 휠·스타 4종·12개월 스네일·48개월 윤년 캠·그랑 르비에). */
  perpetualCalendar: PerpetualCalendarHandle;
  /** 라트라팡트 크로노그래프 기구(수평 클러치·하트캠 3개·집게·아이솔레이터·역행 랙 2개). */
  chronoWorks: ChronographHandle;
  /** 천문 기구(항성시 트레인·정밀 문페이즈·연간 휠·일출/일몰 캠). */
  astroWorks: AstroWorksHandle;
  /** 시간방정식 기구(키드니 캠 + 랙 팔로워). */
  equationWorks: EquationWorksHandle;
  /** 히브리력 기구(235슬롯 메토닉 프로그램 휠·월 길이 레버·날짜/월/골든넘버 스타). */
  hebrewCalendar: HebrewCalendarHandle;
  /** 미닛 리피터 기구(시·쿼터·미닛 스네일, 랙 3개, 개더링 팔레트 3개, 올-오어-나씽 피스). */
  repeater: RepeaterHandle;
  /** 그랑/쁘띠 소네리 기구(웨스트민스터 핀 드럼, 리프팅 레버 5개, 원심 거버너, 모드·야간 침묵 캠). */
  sonnerie: SonnerieHandle;
  /** 알람 기구(세팅 디스크·릴리즈 레버·소형 해머 트레인·거버너·온오프 레버). */
  alarm: AlarmHandle;
  /** 파워리저브 유성 차동 3세트 + 크라운 위치 캠 + 인카블록 2개. */
  powerReserve: PowerReserveHandle;
  /** 키리스 웍스 + 라체·클릭. */
  keyless: KeylessHandle;
  /** keyless.update에 넘길 래칫 각도 순서와 같은 배럴 배열. */
  clickBarrels: BarrelAssembly[];
  /** 인스턴스 하드웨어(나사·보석·샤통·아버 등) 레지스트리. 인스턴스별 메타데이터와 분해 이동을 여기서 얻는다. */
  hardware: HardwareRegistry;
}

/** 품질 프리셋에 따라 조정하는 지오메트리 파라미터 (core/quality.ts 참고). */
export interface AssemblyQualityOptions {
  /** 투르비용 내부 헤어스프링 TubeGeometry 세그먼트 수. */
  hairspringSegments?: number;
  /** 차임 공 TubeGeometry 세그먼트 수. */
  gongSegments?: number;
  /** 인스턴스 하드웨어(나사·보석·아버 등) 둘레 세그먼트 수. */
  hardwareSegments?: number;
  /** 기어·판재 부품의 곡선 분할 수 배율(1 = 전체). 치형 플랭크·필렛·호·보어 둘레에 곱해진다. */
  partDetail?: number;
}

/** 트레인 공통 모듈 (mm). 잇수 × M / 2 = 피치 반지름. */
const M = 0.9;
/** 센터 아버 몸통 반지름(mm). 센터 휠·센터 피니언 보어가 여기에 맞는다. */
const CENTER_ARBOR_RADIUS = 0.9;
/** 3번·4번 휠 아버의 보석 반지름(mm). */
const TRAIN_JEWEL_RADIUS = 1.2;
/** 투르비용 피니언 아버의 보석 반지름(mm). 바깥 케이지 양 극의 구멍이 이 아버 몸통(× 0.42)에 맞는다. */
const TOURBILLON_JEWEL_RADIUS = 1.0;
/** 투르비용 코크에 박히는 케이지 앞쪽 피벗 보석의 반지름(mm). 코크가 가늘어 뒤쪽보다 작다. */
const TOURBILLON_COCK_JEWEL_RADIUS = 0.7;
/** 트윈 배럴 아버 위 끝을 받는 배럴 브릿지 보석의 반지름(mm). */
const BARREL_JEWEL_RADIUS = 1.6;
/** 타격 배럴 아버 위 끝을 받는 타격 브릿지 보석의 반지름(mm). */
const STRIKING_JEWEL_RADIUS = 1.5;
/** 알람 배럴 아버 위 끝 보석의 중심 z(mm). 받쳐 줄 브릿지가 아직 없다. */
const ALARM_JEWEL_Z = -3.4;

/** 무브먼트 반지름 (mm). */
const MOVEMENT_R = 36;
/** 타격 해머의 길이(피벗에서 머리 중심까지, mm). */
const HAMMER_LENGTH = 9;
/** 컬럼 휠의 반지름(래칫 이끝, mm). */
const COLUMN_WHEEL_RADIUS = 3.5;
/** 컬럼 휠 아버의 보석 반지름(mm). */
const COLUMN_JEWEL_RADIUS = 1.1;

/** 브릿지 나사 중심이 브릿지 외곽 변에서 떨어지는 거리(mm). 나사 머리 반지름 0.8 + 여유. */
const BRIDGE_SCREW_CLEARANCE = 1.25;

/** 플레이트 둘레 나사가 놓이는 반지름(mm). */
const PLATE_SCREW_RADIUS = 34;
/**
 * 플레이트 나사 중심이 스켈레톤 컷아웃 가장자리에서 떨어지는 거리(mm). 나사 머리 반지름 0.95에
 * 카운터싱크 모따기와 컷아웃 앙글라주(0.3)가 겹치지 않을 여유를 더했다.
 */
const PLATE_SCREW_CLEARANCE = 1.45;

// ── 주요 부품 중심 좌표 (XY, mm). 축간거리는 피치 반지름 합과 정확히 일치한다. ──
const P_CENTER = new THREE.Vector2(0, 0);
const P_THIRD = new THREE.Vector2(16.2, 0);
const P_FOURTH = new THREE.Vector2(13.99, -15.6);
const P_TOURBILLON = new THREE.Vector2(0, -19);
const P_BARREL_A = new THREE.Vector2(-12.4, 10.4);
const P_BARREL_B = new THREE.Vector2(12.4, 10.4);

function angleBetween(from: THREE.Vector2, to: THREE.Vector2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/**
 * 외곽 꼭짓점 i에서 안쪽으로 물러난 나사 자리. 꼭짓점의 내각 이등분선을 따라,
 * 두 변에서 모두 clearance만큼 떨어지는 지점까지 들어간다.
 */
function insetVertex(outline: Array<[number, number]>, i: number, clearance: number): THREE.Vector2 {
  const n = outline.length;
  let area = 0;
  for (let k = 0; k < n; k++) {
    const [x0, y0] = outline[k];
    const [x1, y1] = outline[(k + 1) % n];
    area += x0 * y1 - x1 * y0;
  }
  // 폴리곤이 도는 방향에 맞춰 안쪽 법선을 고른다.
  const inward = area > 0 ? 1 : -1;
  const v = new THREE.Vector2(...outline[i]);
  const e1 = v.clone().sub(new THREE.Vector2(...outline[(i + n - 1) % n])).normalize();
  const e2 = new THREE.Vector2(...outline[(i + 1) % n]).sub(v).normalize();
  const n1 = new THREE.Vector2(-e1.y, e1.x).multiplyScalar(inward);
  const n2 = new THREE.Vector2(-e2.y, e2.x).multiplyScalar(inward);
  const bisector = n1.clone().add(n2).normalize();
  return v.addScaledVector(bisector, clearance / bisector.dot(n1));
}

/**
 * 플레이트 둘레 나사의 각도. angle에서 출발해, 나사 머리가 스켈레톤 컷아웃에 걸리면 가장 가까운 살 위로 민다
 * (컷아웃 바깥 끝이 나사 반지름까지 닿아 등간격으로는 전부 살 위에 놓을 수 없다).
 */
function plateScrewAngle(angle: number, cutouts: ReadonlyArray<{ x: number; y: number; r: number }>): number {
  const clear = (a: number): boolean => cutouts.every((c) => Math.hypot(
    PLATE_SCREW_RADIUS * Math.cos(a) - c.x, PLATE_SCREW_RADIUS * Math.sin(a) - c.y,
  ) >= c.r + PLATE_SCREW_CLEARANCE);
  const step = Math.PI / 180;
  for (let k = 0; ; k++) {
    if (clear(angle + k * step)) return angle + k * step;
    if (clear(angle - k * step)) return angle - k * step;
  }
}

function makeGear(
  teeth: number,
  thickness: number,
  mat: THREE.Material,
  opts: { module?: number; spokes?: number; bore?: number } = {},
): THREE.Mesh {
  const geo = createGearGeometry({
    module: opts.module ?? M,
    teeth,
    thickness,
    boreRadius: opts.bore ?? 0,
    spokes: opts.spokes ?? 0,
  });
  return new THREE.Mesh(geo, mat);
}

export function createMovement(mats: WatchMaterials, quality: AssemblyQualityOptions = {}): MovementHandle {
  const group = new THREE.Group();
  const caseGroup = new THREE.Group();
  const parts: PartEntry[] = [];
  const hardware = new HardwareRegistry(mats, quality.hardwareSegments);
  setPartDetail(quality.partDetail ?? 1);

  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number], groupId: PartEntry['groupId'],
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId });
  };

  // ── 1. 메인 플레이트 2장 ──────────────────────────────────────────────
  // 컷아웃 원들은 서로 겹치지 않게 잡았다 (캡 삼각분할이 겹침을 허용하지 않는다).
  const frontCutouts = [
    { x: 0, y: 0, r: 15 }, { x: 0, y: 25, r: 9 },
    { x: -24, y: 14, r: 7 }, { x: 24, y: 14, r: 7 },
    { x: -22, y: -14, r: 9 }, { x: 22, y: -14, r: 9 },
    { x: 0, y: -25, r: 8 },
  ];
  const backCutouts = [
    { x: 0, y: -19, r: 13 }, { x: 0, y: 8, r: 13 },
    { x: -24, y: 13, r: 7 }, { x: 24, y: 13, r: 7 },
    { x: -25, y: -8, r: 7 }, { x: 25, y: -8, r: 7 },
    { x: 0, y: 28, r: 6.5 },
  ];
  // 플레이트·브릿지 형상은 자기에게 박힌 하드웨어(보석·샤통·묻힌 나사)의 자리를 파야 하므로,
  // 하드웨어가 풀리는 맨 끝(hardware.build 뒤)에서 만들어 넣는다.
  const frontPlate = new THREE.Mesh(undefined, mats.plate);
  frontPlate.position.z = 14;
  const backPlate = new THREE.Mesh(undefined, mats.plate);
  backPlate.position.z = -14;
  group.add(frontPlate, backPlate);
  add('frontPlate', frontPlate, '앞 메인 플레이트',
    '무브먼트 앞쪽 지지 플레이트다. 기어와 배럴이 보이도록 스켈레톤 컷아웃을 크게 냈다.', [0, 0, 26], 'base');
  add('backPlate', backPlate, '뒤 메인 플레이트',
    '무브먼트 뒤쪽 지지 플레이트다. 아래쪽 큰 개구부로 3축 투르비용이 노출된다.', [0, 0, -26], 'base');

  // 플레이트 고정 나사: 둘레 8개씩, 머리가 플레이트 바깥면(z ±14.8)에 반쯤 묻힌다.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const front = plateScrewAngle(a, frontCutouts);
    const back = plateScrewAngle(a + 0.4, backCutouts);
    hardware.add(
      {
        kind: 'screw', owner: 'frontPlate', size: 'plate',
        x: PLATE_SCREW_RADIUS * Math.cos(front), y: PLATE_SCREW_RADIUS * Math.sin(front), z: 14.8, sunk: true,
      },
      {
        kind: 'screw', owner: 'backPlate', size: 'plate',
        x: PLATE_SCREW_RADIUS * Math.cos(back), y: PLATE_SCREW_RADIUS * Math.sin(back), z: -14.8, back: true, sunk: true,
      },
    );
  }

  // ── 브릿지 정의 ───────────────────────────────────────────────────────
  // 배럴 아버가 브릿지 보석 높이까지 올라가므로 브릿지 치수를 배럴보다 먼저 정한다(메시는 4절에서 만든다).
  interface BridgeDef {
    id: string; nameKo: string; description: string; z: number; thickness: number;
    outline: Array<[number, number]>;
    explode: [number, number, number];
    /** 자유면(받치는 부품의 반대쪽 면) 방향. 나사를 이 면에서 조이고 보석 샤통도 이 면에 보인다. */
    side: 1 | -1;
    /** 고정 나사를 박을 외곽 꼭짓점 번호. 생략하면 꼭짓점 셋마다 하나씩 박는다. */
    screws?: number[];
  }
  const bridgeFace = (def: BridgeDef): number => def.z + def.side * bridgeFaceOffset(def.thickness);
  const bridgeDefs: BridgeDef[] = [
    {
      id: 'barrelBridge', nameKo: '배럴 브릿지',
      description: '트윈 배럴의 아버 상단을 눌러 잡는 브릿지다. 곡선 외곽과 앙글라주 베벨로 마감했다.',
      z: 9, thickness: 1.6, explode: [0, 8, 20], side: 1,
      // 꼭대기 꼭짓점(0, 28) 바로 밑에는 문 디스크 보석(0, 25)이 박혀 나사 자리를 낼 수 없다 — 그 옆 꼭짓점에 박는다.
      screws: [0, 4, 6, 9],
      outline: [[-27, 6], [-25, 17], [-16, 25], [0, 28], [16, 25], [25, 17], [27, 6], [20, 1], [8, -2], [-8, -2], [-20, 1]],
    },
    {
      id: 'trainBridge', nameKo: '트레인 브릿지',
      description: '센터·3번·4번 휠과 투르비용 피니언의 뒤쪽 피벗을 한 번에 잡는 브릿지다. 보석 4개가 박혀 있다.',
      z: -9.5, thickness: 1.6, explode: [8, -6, -20], side: -1,
      // 투르비용 자리(0, −19) 둘레는 반지름 8쯤 비우고, 피니언 보석을 받치는 손가락 하나만 뻗는다 — 뒷면 개구부로 케이지가 보여야 한다.
      // 예전에 나사를 박던 꼭짓점(2, −24)이 없어져 4번 휠 밑 꼭짓점(14, −22)에 박는다.
      screws: [0, 3, 5],
      outline: [
        [-8, 6], [6, 9], [18, 7], [24, -2], [22, -14], [14, -22], [8, -21.3], [1, -21], [-2.1, -19], [1, -17],
        [7.5, -16.3], [6.2, -13.2], [2.5, -11], [-3, -10], [-7, -4],
      ],
    },
    {
      id: 'tourbillonCock', nameKo: '투르비용 브릿지',
      description: '3축 투르비용 케이지의 앞쪽 피벗을 보석으로 받치는 코크다. 밑면에는 중간 케이지를 돌리는 고정 크라운 휠이 매달려 있다.',
      z: 12.5, thickness: 1.2, explode: [0, -10, 22], side: 1,
      // 초승달이 가늘어 셋마다 박으면 나사 자리끼리 겹친다 — 양 끝 발에 하나씩만 박는다.
      screws: [0, 4],
      outline: [[-17, -10], [-9, -15], [0, -17], [9, -15], [17, -10], [15, -14], [8, -19], [0, -21], [-8, -19], [-15, -14]],
    },
    {
      id: 'strikingBridge', nameKo: '타격 브릿지',
      description: '타격 배럴과 소네리 랙 레버를 덮는 브릿지다. 공으로 이어지는 타격 트레인의 기점이다.',
      z: -3.5, thickness: 1.4, explode: [-14, -6, -14], side: 1,
      outline: [[-33, -3], [-26, -1], [-17, -5], [-14, -13], [-19, -20], [-28, -21], [-33, -13]],
    },
    {
      id: 'chronoBridge', nameKo: '크로노그래프 브릿지',
      description: '컬럼 휠 3개와 라트라팡트 레버를 잡는 브릿지다. 더블 역행 크로노그래프의 조작을 분배한다.',
      z: -5.5, thickness: 1.4, explode: [0, 12, -14], side: 1,
      outline: [[-20, 20], [-11, 28], [0, 32], [11, 28], [20, 20], [15, 17], [6, 24], [0, 26], [-6, 24], [-15, 17]],
    },
  ];
  /** 브릿지 bridgeId의 자유면에 박는 반지름 r짜리 보석의 중심 z. */
  const seat = (bridgeId: string, r: number): number => {
    const def = bridgeDefs.find((d) => d.id === bridgeId)!;
    return jewelSeatZ(bridgeFace(def), def.side, r);
  };

  // ── 2. 트윈 무브먼트 배럴 + 타격/알람 배럴 ────────────────────────────
  // jewelZ는 아버 위 끝 피벗이 꽂히는 보석의 중심 z(무브먼트 좌표)다 — 보석 스펙(4-b)과 같은 값을 준다.
  const makeBarrel = (
    id: string, outerRadius: number, height: number, pos: THREE.Vector2, z: number, coils: number, jewelZ: number,
  ): BarrelAssembly => {
    const b = createBarrel({
      outerRadius, height, coils, arborTop: jewelZ - z,
      material: mats.wheel, springMaterial: mats.mainspring,
      arborMaterial: mats.pinion, ratchetMaterial: mats.ratchet,
    });
    b.group.position.set(pos.x, pos.y, z);
    group.add(b.group);
    // 래칫 나사는 래칫 휠과 함께 돈다 — 래칫에 붙는 로컬 세트에 넣는다.
    hardware.localSet(b.ratchet).add(...b.ratchetScrews.map((s): ScrewSpec => (
      { kind: 'screw', owner: id, size: 'ratchet', ...s }
    )));
    return b;
  };

  const barrelA = makeBarrel('barrelA', 11, 6, P_BARREL_A, 4, 11, seat('barrelBridge', BARREL_JEWEL_RADIUS));
  const barrelB = makeBarrel('barrelB', 11, 6, P_BARREL_B, 4, 11, seat('barrelBridge', BARREL_JEWEL_RADIUS));
  const strikingBarrel = makeBarrel(
    'strikingBarrel', 9, 5, new THREE.Vector2(-24, -10), -7, 10, seat('strikingBridge', STRIKING_JEWEL_RADIUS),
  );
  const alarmBarrel = makeBarrel('alarmBarrel', 7, 4, new THREE.Vector2(25, -8), -7, 9, ALARM_JEWEL_Z);

  add('barrelA', barrelA.group, '무브먼트 배럴 1',
    '트윈 배럴 중 왼쪽. 오픈워크 덮개의 창으로 태엽이 감기고 풀리는 모습이 보인다. 만충 60시간이다.', [-12, 10, 16], 'A');
  add('barrelB', barrelB.group, '무브먼트 배럴 2',
    '트윈 배럴 중 오른쪽. 두 배럴이 병렬로 센터 피니언을 밀어 토크를 고르게 공급한다.', [12, 10, 16], 'A');
  add('strikingBarrel', strikingBarrel.group, '타격 배럴',
    '소네리·리피터 타격 트레인 전용 배럴이다. 만충 30시간 분량의 차임 동력을 담는다.', [-22, -9, -18], 'G');
  add('alarmBarrel', alarmBarrel.group, '알람 배럴',
    '알람 트레인 전용 배럴이다. 만충 24시간 분량으로 세 배럴 중 가장 작다.', [22, -7, -18], 'H');

  // ── 3. 기어 트레인 ────────────────────────────────────────────────────
  // 감속비: 센터(30) → 3번 피니언(6) ×5 → 3번 휠(28) → 4번 피니언(7) ×4
  //         → 4번 휠(24) → 투르비용 피니언(8) ×3.  총 60배 = 1시간/회전 → 1분/회전.
  const train: TrainGear[] = [];

  // 휠·피니언 보어는 그 축 아버 몸통에 끼워 맞춘다(아버 스펙은 아래 hardware.add 참고).
  const centerBore = arborBore({ arborRadius: CENTER_ARBOR_RADIUS });
  const trainBore = arborBore({ r: TRAIN_JEWEL_RADIUS });
  const centerWheel = makeGear(30, 1.6, mats.wheel, { spokes: 5, bore: centerBore });
  centerWheel.position.set(P_CENTER.x, P_CENTER.y, -1);
  const centerPinion = makeGear(10, 8, mats.pinion, { bore: centerBore });
  centerPinion.position.set(P_CENTER.x, P_CENTER.y, 0.3);

  const thirdPinion = makeGear(6, 3, mats.pinion, { bore: trainBore });
  thirdPinion.position.set(P_THIRD.x, P_THIRD.y, -1);
  const thirdWheel = makeGear(28, 1.6, mats.wheel, { spokes: 4, bore: trainBore });
  thirdWheel.position.set(P_THIRD.x, P_THIRD.y, -4.2);

  const fourthPinion = makeGear(7, 3, mats.pinion, { bore: trainBore });
  fourthPinion.position.set(P_FOURTH.x, P_FOURTH.y, -4.2);
  const fourthWheel = makeGear(24, 1.6, mats.wheel, { spokes: 6, bore: trainBore });
  fourthWheel.position.set(P_FOURTH.x, P_FOURTH.y, -7.4);

  // 투르비용 피니언은 4번 휠 평면에서 물리고, 그 아버가 앞으로 올라가 바깥 케이지의 뒤쪽 극에 꽂힌다.
  const tourbillonPinion = makeGear(8, 1.6, mats.pinion, { bore: arborBore({ r: TOURBILLON_JEWEL_RADIUS }) });
  tourbillonPinion.position.set(P_TOURBILLON.x, P_TOURBILLON.y, -7.4);

  // 배럴 휠은 레지스트리 아버가 아니라 배럴 자체의 아버 몸통에 끼운다.
  const barrelBore = barrelA.arborRadius + ARBOR_FIT_CLEARANCE;
  const barrelWheelA = makeGear(26, 1.4, mats.wheel, { spokes: 6, bore: barrelBore });
  barrelWheelA.position.set(P_BARREL_A.x, P_BARREL_A.y, 0.6);
  const barrelWheelB = makeGear(26, 1.4, mats.wheel, { spokes: 6, bore: barrelBore });
  barrelWheelB.position.set(P_BARREL_B.x, P_BARREL_B.y, 0.6);

  group.add(centerWheel, centerPinion, thirdPinion, thirdWheel, fourthPinion, fourthWheel,
    tourbillonPinion, barrelWheelA, barrelWheelB);

  train.push(
    { id: 'centerWheel', mesh: centerWheel, teeth: 30, driverId: null, coaxial: false, theta: 0 },
    { id: 'centerPinion', mesh: centerPinion, teeth: 10, driverId: 'centerWheel', coaxial: true, theta: 0 },
    { id: 'barrelWheelA', mesh: barrelWheelA, teeth: 26, driverId: 'centerPinion', coaxial: false, theta: angleBetween(P_CENTER, P_BARREL_A) },
    { id: 'barrelWheelB', mesh: barrelWheelB, teeth: 26, driverId: 'centerPinion', coaxial: false, theta: angleBetween(P_CENTER, P_BARREL_B) },
    { id: 'thirdPinion', mesh: thirdPinion, teeth: 6, driverId: 'centerWheel', coaxial: false, theta: angleBetween(P_CENTER, P_THIRD) },
    { id: 'thirdWheel', mesh: thirdWheel, teeth: 28, driverId: 'thirdPinion', coaxial: true, theta: 0 },
    { id: 'fourthPinion', mesh: fourthPinion, teeth: 7, driverId: 'thirdWheel', coaxial: false, theta: angleBetween(P_THIRD, P_FOURTH) },
    { id: 'fourthWheel', mesh: fourthWheel, teeth: 24, driverId: 'fourthPinion', coaxial: true, theta: 0 },
    { id: 'tourbillonPinion', mesh: tourbillonPinion, teeth: 8, driverId: 'fourthWheel', coaxial: false, theta: angleBetween(P_FOURTH, P_TOURBILLON) },
  );

  add('centerWheel', centerWheel, '센터 휠',
    '1시간에 정확히 한 바퀴 도는 기준 기어다. 트윈 배럴의 토크를 받아 트레인 전체의 시간 기준이 된다.', [0, 0, 8], 'A');
  add('centerPinion', centerPinion, '센터 피니언',
    '센터 휠과 동축인 10날 피니언이다. 두 배럴 대기어와 동시에 맞물린다.', [0, -3, 10], 'A');
  add('barrelWheelA', barrelWheelA, '배럴 대기어 1',
    '왼쪽 배럴 바닥의 26날 대기어다. 센터 피니언을 밀어 트레인에 동력을 넘긴다.', [-14, 12, 10], 'A');
  add('barrelWheelB', barrelWheelB, '배럴 대기어 2',
    '오른쪽 배럴 바닥의 26날 대기어다. 배럴은 약 2.6시간에 한 바퀴 돈다.', [14, 12, 10], 'A');
  add('thirdPinion', thirdPinion, '3번 피니언',
    '센터 휠에 맞물리는 6날 피니언이다. 여기서 5배로 증속된다.', [17, 2, 8], 'A');
  add('thirdWheel', thirdWheel, '3번 휠',
    '3번 피니언과 동축인 28날 휠이다. 시간당 5회전하며 4번 피니언을 구동한다.', [19, 2, -8], 'A');
  add('fourthPinion', fourthPinion, '4번 피니언',
    '3번 휠에 맞물리는 7날 피니언이다. 다시 4배 증속된다.', [14, -17, 8], 'A');
  add('fourthWheel', fourthWheel, '4번 휠',
    '4번 피니언과 동축인 24날 휠이다. 시간당 20회전하며 투르비용 피니언으로 이어진다.', [16, -19, -8], 'A');
  add('tourbillonPinion', tourbillonPinion, '투르비용 피니언',
    '트레인 마지막 8날 피니언이다. 정확히 1분에 한 바퀴 돌고, 아버가 바깥 케이지의 뒤쪽 극에 꽂혀 케이지를 함께 돌린다.', [0, -22, -12], 'A');

  // ── 4. 브릿지 5개 ─────────────────────────────────────────────────────
  const bridgeMeshes: THREE.Mesh[] = [];
  for (const def of bridgeDefs) {
    const mesh = new THREE.Mesh(undefined, mats.bridge);
    mesh.position.z = def.z;
    group.add(mesh);
    bridgeMeshes.push(mesh);
    add(def.id, mesh, def.nameKo, def.description, def.explode, 'base');
    // 브릿지 고정 나사: 외곽 꼭짓점 셋마다 하나씩, 머리가 브릿지 면 안에 다 들어오도록 안쪽으로 물려 박는다.
    for (const i of def.screws ?? def.outline.map((_, k) => k).filter((k) => k % 3 === 0)) {
      const p = insetVertex(def.outline, i, BRIDGE_SCREW_CLEARANCE);
      hardware.add({
        kind: 'screw', owner: def.id, size: 'bridge', x: p.x, y: p.y, z: bridgeFace(def),
        back: def.side < 0, sunk: true,
      });
    }
  }

  // ── 4-b. 트레인·배럴 회전축 하드웨어 ───────────────────────────────────
  // 브릿지에 박히는 보석은 그 브릿지 자유면에 샤통 가장자리가 오도록 묻고, 그 브릿지에 박힌 것으로 둔다(mount).
  // 보석이 앉는 카운터보어와 피벗 구멍은 브릿지 형상을 만들 때 이 mount에서 유도해 판다.
  hardware.add(
    // 센터·3번·4번 아버: 아래 끝은 트레인 브릿지에 박힌다. 센터 위 끝 보석은 받쳐 줄 면이 없어 샤통 나사를 달지 않는다.
    {
      kind: 'arbor', owner: 'centerWheel', x: P_CENTER.x, y: P_CENTER.y, zTop: 5, zBottom: seat('trainBridge', 1.4),
      r: 1.4, arborRadius: CENTER_ARBOR_RADIUS, top: { chatonScrews: false }, bottom: { mount: 'trainBridge' },
    },
    {
      kind: 'arbor', owner: 'thirdWheel', x: P_THIRD.x, y: P_THIRD.y, zTop: 0.8, zBottom: seat('trainBridge', TRAIN_JEWEL_RADIUS),
      r: TRAIN_JEWEL_RADIUS, bottom: { mount: 'trainBridge' },
    },
    {
      kind: 'arbor', owner: 'fourthWheel', x: P_FOURTH.x, y: P_FOURTH.y, zTop: -2.4, zBottom: seat('trainBridge', TRAIN_JEWEL_RADIUS),
      r: TRAIN_JEWEL_RADIUS, bottom: { mount: 'trainBridge' },
    },
    // 배럴은 자체 아버가 있어 브릿지 쪽 보석만 놓는다(브릿지 구멍 자리).
    {
      kind: 'jewel', owner: 'barrelA', x: P_BARREL_A.x, y: P_BARREL_A.y,
      z: seat('barrelBridge', BARREL_JEWEL_RADIUS), r: BARREL_JEWEL_RADIUS, mount: 'barrelBridge',
    },
    {
      kind: 'jewel', owner: 'barrelB', x: P_BARREL_B.x, y: P_BARREL_B.y,
      z: seat('barrelBridge', BARREL_JEWEL_RADIUS), r: BARREL_JEWEL_RADIUS, mount: 'barrelBridge',
    },
    {
      kind: 'jewel', owner: 'strikingBarrel', x: -24, y: -10,
      z: seat('strikingBridge', STRIKING_JEWEL_RADIUS), r: STRIKING_JEWEL_RADIUS, mount: 'strikingBridge',
    },
    // 알람 배럴 보석은 받쳐 줄 브릿지가 없어 기존 자리에 둔다.
    { kind: 'jewel', owner: 'alarmBarrel', x: 25, y: -8, z: ALARM_JEWEL_Z, r: 1.3 },
    // 투르비용 축: 뒤쪽은 피니언 아버가 트레인 브릿지의 보석에서 바깥 케이지 뒤쪽 극의 구멍까지 올라가고,
    // 앞쪽은 케이지 앞쪽 극에 꽂힌 축이 투르비용 코크의 보석에 앉는다. 케이지 쪽 끝은 크로스 허브에 꽂힌다(보석 없음).
    {
      kind: 'arbor', owner: 'tourbillonPinion', x: P_TOURBILLON.x, y: P_TOURBILLON.y,
      zTop: TOURBILLON_DIMENSIONS.centerZ - TOURBILLON_DIMENSIONS.crossInner + 0.05,
      zBottom: seat('trainBridge', TOURBILLON_JEWEL_RADIUS),
      r: TOURBILLON_JEWEL_RADIUS, top: false, bottom: { mount: 'trainBridge' },
    },
    {
      kind: 'arbor', owner: 'tourbillon', x: P_TOURBILLON.x, y: P_TOURBILLON.y,
      zTop: seat('tourbillonCock', TOURBILLON_COCK_JEWEL_RADIUS),
      zBottom: TOURBILLON_DIMENSIONS.centerZ + TOURBILLON_DIMENSIONS.crossInner - 0.05,
      r: TOURBILLON_COCK_JEWEL_RADIUS, arborRadius: TOURBILLON_JEWEL_RADIUS * ARBOR_BODY_RATIO,
      top: { mount: 'tourbillonCock' }, bottom: false,
    },
  );

  // ── 5. 캘린더 휠 4개 + 문페이즈 디스크 ────────────────────────────────
  const CAL_Z = 11;
  const dateWheel = makeGear(56, 1.2, mats.calendarDisc, { bore: 21 });
  dateWheel.position.set(0, 0, 12.5);
  const displayBore = arborBore({ r: DISPLAY_JEWEL_RADIUS });
  const dayWheel = makeGear(14, 1.2, mats.wheel, { module: 1.0, spokes: 3, bore: displayBore });
  dayWheel.position.set(0, 10, CAL_Z);
  const monthWheel = makeGear(12, 1.2, mats.wheel, { module: 1.1, spokes: 3, bore: displayBore });
  monthWheel.position.set(-15, 6, CAL_Z);
  const hebrewWheel = makeGear(15, 1.2, mats.wheel, { module: 1.0, spokes: 5, bore: displayBore });
  hebrewWheel.position.set(15, 6, CAL_Z);
  group.add(dateWheel, dayWheel, monthWheel, hebrewWheel);

  add('dateWheel', dateWheel, '날짜 휠',
    '다이얼 바로 뒤에서 도는 링 기어다. 31치 날짜 스타와 동축이라 자정마다 한 칸씩 점프한다.', [0, 0, 34], 'B');
  add('dayWheel', dayWheel, '요일 휠',
    '7치 요일 스타와 동축인 표시 휠이다. 날짜 핑거가 자정에 함께 밀어 하루 한 칸씩 넘어간다.', [-6, 14, 32], 'B');
  add('monthWheel', monthWheel, '월 휠',
    '12스텝 월 스타와 동축인 표시 휠이다. 같은 아버에 12개월 스네일 캠과 48개월 캠 이송 핑거가 붙어 있다.', [-20, 8, 32], 'B');
  add('hebrewWheel', hebrewWheel, '히브리 캘린더 휠',
    '유대력 월 길이(29/30일)에 맞춰 도는 휠이다. Ref. 57260의 히브리 만세력 표시를 구동한다.', [20, 8, 32], 'C');
  // 표시 휠 아버: 아래 끝은 배럴 브릿지 윗면에 박힌다. 요일·월 휠은 같은 축의 스타(퍼페추얼 캘린더 모듈)와
  // 아버 하나로 합쳐진다.
  for (const [owner, wheel] of [['dayWheel', dayWheel], ['monthWheel', monthWheel], ['hebrewWheel', hebrewWheel]] as const) {
    hardware.add({
      kind: 'arbor', owner, x: wheel.position.x, y: wheel.position.y,
      zTop: 11.9, zBottom: seat('barrelBridge', DISPLAY_JEWEL_RADIUS), r: DISPLAY_JEWEL_RADIUS, bottom: { mount: 'barrelBridge' },
    });
  }

  const moonDisc = new THREE.Group();
  const moonPlate = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 1, 48), mats.bluedSteel);
  moonPlate.rotation.x = Math.PI / 2;
  moonDisc.add(moonPlate);
  for (const sign of [1, -1]) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.polishedGold);
    // 바닥이 열린 반구라 단면 스텐실 캡 대상에서 제외한다.
    dome.userData.noStencilCap = true;
    dome.rotation.x = Math.PI / 2;
    dome.position.set(0, sign * 4.4, 0.5);
    moonDisc.add(dome);
  }
  moonDisc.position.set(0, 25, CAL_Z);
  group.add(moonDisc);
  add('moonDisc', moonDisc, '문페이즈 디스크',
    '달 두 개가 180°로 붙은 회전 원판이다. 삭망월 29.53일에 반 바퀴를 돌아 한 주기를 만든다.', [0, 12, 34], 'D');
  // 문 디스크 아버: 배럴 브릿지 윗면에서 문 링(천문 모듈) 위까지. 문 링의 축 스펙과 하나로 합쳐진다.
  hardware.add({
    kind: 'arbor', owner: 'moonDisc', x: moonDisc.position.x, y: moonDisc.position.y,
    zTop: 11.9, zBottom: seat('barrelBridge', 1.0), r: 1.0, bottom: { mount: 'barrelBridge' },
  });

  // ── 6. 투르비용 ───────────────────────────────────────────────────────
  const cockDef = bridgeDefs.find((d) => d.id === 'tourbillonCock')!;
  const tourbillon = createTourbillon({
    materials: {
      pinion: mats.pinion, polishedGold: mats.polishedGold, bluedSteel: mats.bluedSteel,
      ruby: mats.ruby, silicon: mats.silicon, diamond: mats.diamond, cage: mats.cage, wheel: mats.wheel,
    },
    hairspringSegments: quality.hairspringSegments,
    cockUndersideZ: cockDef.z - bridgeFaceOffset(cockDef.thickness),
  });
  tourbillon.group.position.set(P_TOURBILLON.x, P_TOURBILLON.y, 0);
  group.add(tourbillon.group);
  // 바깥 케이지부터 안쪽 순서로 등록한다(안쪽 부품이 피킹에서 바깥 케이지를 덮어쓴다). 분해 오프셋은 각 오브젝트의
  // 부모 좌표다: 중간 케이지는 바깥 케이지의 축 방향(무브먼트 −Z, 회전해도 변하지 않는다), 안쪽 케이지와 탈진기
  // 부품은 자기 축(밸런스 축) 방향과 그 직각 평면으로 벌어진다.
  add('tourbillon', tourbillon.outerCage, '투르비용 바깥 케이지',
    '아미러리(혼천의) 3축 투르비용의 바깥 케이지다. 말테 크로스 두 장을 적도 브릿지 네 장으로 이은 구면 틀로, 투르비용 피니언과 한 몸이 되어 60초에 한 바퀴 돈다.',
    [0, -24, -20], 'A');
  add('tourbillonFixedWheel', tourbillon.fixedWheel, '고정 크라운 휠',
    '투르비용 코크 밑면에 매달려 돌지 않는 32날 크라운 휠이다. 바깥 케이지가 돌면 중간 케이지의 16날 피니언이 이 위를 굴러 중간 케이지를 30초에 한 바퀴 돌린다(30초는 가정값).',
    [0, -10, 15], 'A');
  add('tourbillonMiddleCage', tourbillon.middleCage, '투르비용 중간 케이지',
    '바깥 케이지의 적도 브릿지 보석 두 개에 걸린 짐벌 링이다. 바깥 케이지와 직교하는 축으로 30초에 한 바퀴 돌고(가정값), 안쪽 케이지의 피벗과 고정 4번 휠을 싣는다.',
    [16, 0, 0], 'A');
  add('tourbillonInnerCage', tourbillon.innerCage, '투르비용 안쪽 케이지',
    '탈진기를 싣는 캐리지다. 위아래 프레임을 필러 3개로 이었고, 16날 피니언이 바깥 케이지의 32날 크라운 휠 위를 굴러 15초에 한 바퀴 돈다.',
    [0, 0, 10], 'A');
  add('balanceWheel', tourbillon.escapement.balance, '밸런스 휠',
    '림에 금 타이밍 나사 6개를 단 가변 관성 밸런스다. 시간당 18,000회(2.5Hz) 진동하며, 스태프 아래 롤러 테이블에 박힌 임펄스 주얼이 팔레트 포크와 힘을 주고받는다.',
    [0, 0, 5], 'A');
  add('hairspring', tourbillon.escapement.hairspring, '구면 헤어스프링',
    '공 모양으로 감긴 헤어스프링이다. 안쪽 끝은 스태프의 콜릿에, 바깥 끝은 케이지 프레임의 스터드에 물려 있고, 어느 자세에서도 중심이 치우치지 않은 채 수축하고 팽창한다.',
    [0, 0, 9], 'A');
  add('escapeWheel', tourbillon.escapement.escapeWheel, '이스케이프 휠',
    '클럽 이 15개짜리 이스케이프 휠이다. 같은 축의 10날 피니언이 중간 케이지에 고정된 25날 4번 휠 위를 굴러 6초에 한 바퀴 돌고, 한 박자마다 12°씩 나아간다.',
    [4.5, -2.5, 0], 'A');
  add('palletFork', tourbillon.escapement.palletFork, '팔레트 포크',
    '다이아몬드 팔레트석 두 개로 이스케이프 휠을 번갈아 잠그고 풀어 주는 스위스 레버다. 포크의 뿔이 임펄스 주얼을 받아 밸런스에 충격을 전하고, 가드 핀이 안전 롤러와 함께 오작동을 막는다.',
    [2.5, 5, 0], 'A');
  // 케이지와 함께 도는 나사·보석·필러는 케이지별 로컬 세트에 넣는다. 보석의 owner는 그 보석이 받치는 부품이다.
  const cageHardware = (
    sites: CageSites, owner: string, jewelOwners: string[], screw: ScrewSize = 'cage', material?: keyof WatchMaterials,
  ): void => {
    hardware.localSet(sites.parent).add(
      ...sites.screws.map((site): ScrewSpec => ({ kind: 'screw', owner, size: screw, material, ...site })),
      ...sites.jewels.map((site, i): JewelSpec => ({ kind: 'jewel', owner: jewelOwners[i], ...site })),
      ...sites.pillars.map((site): PillarSpec => ({ kind: 'pillar', owner, ...site })),
    );
  };
  cageHardware(tourbillon.sites.outer, 'tourbillon', ['tourbillonMiddleCage', 'tourbillonMiddleCage']);
  cageHardware(tourbillon.sites.middle, 'tourbillonMiddleCage', ['tourbillonInnerCage', 'tourbillonInnerCage']);
  cageHardware(tourbillon.sites.inner, 'tourbillonInnerCage', ['escapeWheel', 'escapeWheel', 'palletFork', 'palletFork']);
  cageHardware(tourbillon.sites.balance, 'balanceWheel', [], 'timing', 'polishedGold');
  // 고정 크라운 휠의 허브는 코크 자유면에서 조이는 나사 둘로 코크 밑면에 매단다.
  hardware.add(...FIXED_WHEEL_SCREWS.map(([x, y]): ScrewSpec => ({
    kind: 'screw', owner: 'tourbillonCock', size: 'bridge', x: P_TOURBILLON.x + x, y: P_TOURBILLON.y + y,
    z: bridgeFace(cockDef), sunk: true,
  })));

  // ── 7. 차임 공 5개 + 해머 5개 ─────────────────────────────────────────
  const gongSet = createGongs(5, 33, mats.gong, quality.gongSegments);
  gongSet.group.position.z = -12;
  group.add(gongSet.group);
  add('gongs', gongSet.group, '차임 공 5개',
    '무브먼트 둘레를 도는 원형 공 5개다. 웨스트민스터 차임의 5음을 낸다.', [0, 0, -32], 'G');
  // 공 블록(힐) 고정 나사 2개: 블록 윗면에서 뒤 플레이트 쪽으로 조인다.
  hardware.add(...gongSet.blockScrews.map((p): ScrewSpec => (
    { kind: 'screw', owner: 'gongs', size: 'gongBlock', x: p.x, y: p.y, z: p.z + gongSet.group.position.z }
  )));

  const hammers: THREE.Group[] = [];
  const hammerRoot = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const deg = 18 + i * 9;
    const a = (deg * Math.PI) / 180;
    const mount = new THREE.Group();
    mount.position.set(21 * Math.cos(a), 21 * Math.sin(a), -11);
    mount.rotation.z = a - Math.PI / 2;
    const hammer = createHammer(HAMMER_LENGTH, mats.polishedSteel);
    mount.add(hammer);
    hammerRoot.add(mount);
    hammers.push(hammer);
    // 피벗 나사: 해머는 로컬 X축(무브먼트에서는 접선 방향)으로 흔들린다 — 그 축을 따라 눈 옆면에 박는다.
    const axis = [Math.sin(a), -Math.cos(a), 0] as const;
    const flank = hammerEyeHalfThickness(HAMMER_LENGTH);
    hardware.add({
      kind: 'screw', owner: 'hammers', size: 'pivot', axis,
      x: mount.position.x + axis[0] * flank, y: mount.position.y + axis[1] * flank, z: mount.position.z,
    });
  }
  group.add(hammerRoot);
  add('hammers', hammerRoot, '해머 5개',
    '공을 때리는 해머 세트다. 부챗살로 배치되어 각자 담당 공을 타격한다.', [6, 4, -28], 'G');

  // ── 8. 컬럼 휠 3개 ────────────────────────────────────────────────────
  const columnPositions: Array<[number, number]> = [[-14, 24], [0, 30], [14, 24]];
  const columnNames = ['시작/정지 컬럼 휠', '스플릿 컬럼 휠', '귀령 컬럼 휠'];
  const columnDescs = [
    '크로노그래프 시작·정지를 분배하는 6열 컬럼 휠이다. 조작할 때마다 한 칸(30°)씩 전진한다.',
    '라트라팡트(스플릿) 바늘 고정·해제를 담당하는 컬럼 휠이다.',
    '크로노그래프 귀령(리셋)을 담당하는 컬럼 휠이다. 시간기록계까지 한 번에 0으로 되돌린다.',
  ];
  const columnWheels: THREE.Group[] = [];
  columnPositions.forEach(([x, y], i) => {
    const cw = createColumnWheel(COLUMN_WHEEL_RADIUS, 6, mats.polishedSteel, arborBore({ r: COLUMN_JEWEL_RADIUS }));
    cw.position.set(x, y, -8.5);
    group.add(cw);
    columnWheels.push(cw);
    add(`columnWheel${i}`, cw, columnNames[i], columnDescs[i], [x * 0.4, y * 0.4, -24], 'F');
    // 컬럼 휠 축: 크로노그래프 브릿지의 보석에서 휠 밑동에 파인 자리까지. 아래 끝은 보석 없이 밑동 안에서 끝나고,
    // 밑에서 숄더 나사가 받친다(휠은 이 나사의 어깨 위에서 돈다).
    hardware.add(
      {
        kind: 'arbor', owner: `columnWheel${i}`, x, y,
        zTop: seat('chronoBridge', COLUMN_JEWEL_RADIUS), zBottom: -8.5 + columnWheelSeatFloor(COLUMN_WHEEL_RADIUS),
        r: COLUMN_JEWEL_RADIUS, top: { mount: 'chronoBridge' }, bottom: false,
      },
      { kind: 'screw', owner: `columnWheel${i}`, size: 'pivot', x, y, z: -8.5, back: true },
    );
  });

  // ── 8-b. 모션 웍스 (앞 플레이트와 앞 다이얼 사이의 다이얼 쪽 층) ───────
  const motionWorks = buildMotionWorks(mats);
  group.add(motionWorks.group);
  parts.push(...motionWorks.parts);
  hardware.add(...motionWorks.hardware);

  // ── 8-c. 키리스 웍스 + 라체·클릭 ──────────────────────────────────────
  // 클릭은 각 배럴의 기존 래칫 휠(24날) 옆에 붙는다. 래칫 z는 createBarrel의 배치 규칙과 같다.
  const clickBarrels: BarrelAssembly[] = [barrelA, barrelB, strikingBarrel, alarmBarrel];
  const clickSpecs: ClickSpec[] = [
    {
      id: 'clickBarrelA', nameKo: '배럴 1 클릭',
      description: '무브먼트 배럴 1의 래칫 톱니를 무는 클릭(폴)이다. 감을 때만 톱니를 타 넘고 반대로는 걸려 태엽이 풀리지 않는다.',
      center: P_BARREL_A, radius: 6.05, z: barrelA.ratchet.position.z + 4, teeth: 24,
      bearing: 2.6, groupId: 'I',
    },
    {
      id: 'clickBarrelB', nameKo: '배럴 2 클릭',
      description: '무브먼트 배럴 2의 래칫을 무는 클릭이다. 라체 휠과 같은 아버 위에서 역회전을 막는다.',
      center: P_BARREL_B, radius: 6.05, z: barrelB.ratchet.position.z + 4, teeth: 24,
      bearing: 0.5, groupId: 'I',
    },
    {
      id: 'clickStriking', nameKo: '타격 배럴 클릭',
      description: '타격 배럴의 래칫을 무는 클릭이다. 차임 동력이 역류하지 않게 잡는다.',
      center: new THREE.Vector2(-24, -10), radius: 4.95, z: strikingBarrel.ratchet.position.z - 7, teeth: 24,
      bearing: 3.6, groupId: 'G',
    },
    {
      id: 'clickAlarm', nameKo: '알람 배럴 클릭',
      description: '알람 배럴의 래칫을 무는 클릭이다. 알람 배럴은 크라운이 아닌 별도 감기지만 클릭 기구는 같다.',
      center: new THREE.Vector2(25, -8), radius: 3.85, z: alarmBarrel.ratchet.position.z - 7, teeth: 24,
      bearing: -0.4, groupId: 'H',
    },
  ];
  const keyless = buildKeylessWorks(mats, clickSpecs);
  group.add(keyless.group);
  parts.push(...keyless.parts);
  hardware.add(...keyless.hardware);

  // ── 8-d. 퍼페추얼 캘린더 기구 (앞 플레이트와 캘린더 디스크 사이 z 11.7~13.2 층) ──
  const perpetualCalendar = buildPerpetualCalendar(mats);
  group.add(perpetualCalendar.group);
  parts.push(...perpetualCalendar.parts);
  hardware.add(...perpetualCalendar.hardware);

  // ── 8-e. 라트라팡트 크로노그래프 기구 (트레인 브릿지와 뒤 플레이트 사이 z -11.5~-13.2 층) ──
  const chronoWorks = buildChronographWorks(mats);
  group.add(chronoWorks.group);
  parts.push(...chronoWorks.parts);
  hardware.add(...chronoWorks.hardware);

  // ── 8-f. 천문 기구 (뒤 플레이트와 뒤 다이얼 사이 z -15.0 ~ -16.43 층) ──
  const astroWorks = buildAstroWorks(mats, DEFAULT_OWNER_CITY);
  group.add(astroWorks.group);
  parts.push(...astroWorks.parts);
  hardware.add(...astroWorks.hardware);

  // ── 8-g. 시간방정식 기구 (같은 층 최하단 슬라이스) ────────────────────
  const equationWorks = buildEquationWorks(mats);
  group.add(equationWorks.group);
  parts.push(...equationWorks.parts);
  hardware.add(...equationWorks.hardware);

  // ── 8-h. 히브리력 기구 (앞 플레이트와 앞 다이얼 사이 z 15.5 ~ 16.55 층) ──
  const hebrewCalendar = buildHebrewCalendar(mats);
  group.add(hebrewCalendar.group);
  parts.push(...hebrewCalendar.parts);
  hardware.add(...hebrewCalendar.hardware);

  // ── 8-i. 미닛 리피터 기구 (배럴 브릿지와 캘린더 디스크 사이 앞쪽 타격 층 z 9.9 ~ 11.48) ──
  const repeater = buildRepeater(mats);
  group.add(repeater.group);
  parts.push(...repeater.parts);
  hardware.add(...repeater.hardware);

  // ── 8-j. 그랑/쁘띠 소네리 기구 (같은 타격 층의 좌측 반원 + 시 타격 계열) ──
  const sonnerie = buildSonnerie(mats);
  group.add(sonnerie.group);
  parts.push(...sonnerie.parts);
  hardware.add(...sonnerie.hardware);

  // ── 8-k. 알람 기구 (같은 타격 층, 알람 배럴(25,-8) 인근 + 우상단 세팅/릴리즈 클러스터) ──
  const alarm = buildAlarm(mats);
  group.add(alarm.group);
  parts.push(...alarm.parts);
  hardware.add(...alarm.hardware);

  // ── 8-l. 파워리저브 유성 차동 3세트 + 크라운 위치 캠 + 인카블록 2개 ──
  const powerReserve = buildPowerReserve(mats, tourbillon.incablocMount);
  group.add(powerReserve.group);
  parts.push(...powerReserve.parts);
  hardware.add(...powerReserve.hardware);

  // ── 9. 인스턴스 하드웨어(나사·보석·샤통·아버) ──────────────────────────
  // 스펙은 위 구역과 각 모듈에서 모았다. 인스턴스는 부품 목록이 확정되는 맨 끝에서 만든다(hardware.build).
  group.add(hardware.staticSet.group);

  // ── 10. 케이스 ────────────────────────────────────────────────────────
  const band = createCaseBand(49, 30, mats.whiteGold);
  caseGroup.add(band);
  add('caseBand', band, '케이스 밴드',
    '직경 98mm 화이트골드 회중시계 케이스 밴드다. 무브먼트 전체를 감싼다.', [0, 0, -46], 'case');

  const frontBezel = createBezel(49, 40, 4, mats.whiteGold);
  frontBezel.position.z = 17;
  const backBezel = createBezel(49, 40, 4, mats.whiteGold);
  backBezel.position.z = -17;
  caseGroup.add(frontBezel, backBezel);
  add('frontBezel', frontBezel, '앞 베젤', '앞면 사파이어 글라스를 물어 잡는 베젤 링이다.', [0, 0, 54], 'case');
  add('backBezel', backBezel, '뒤 베젤', '뒷면 사파이어 글라스를 물어 잡는 베젤 링이다.', [0, 0, -74], 'case');

  const frontSapphire = createSapphire(40, mats.glass);
  frontSapphire.position.z = 19.5;
  frontSapphire.renderOrder = 10;
  const backSapphire = createSapphire(40, mats.glass);
  backSapphire.position.z = -19.5;
  backSapphire.rotation.x = Math.PI;
  backSapphire.renderOrder = 10;
  caseGroup.add(frontSapphire, backSapphire);
  add('frontSapphire', frontSapphire, '앞 사파이어 글라스',
    '앞면 다이얼을 덮는 돔형 사파이어 글라스다.', [0, 0, 72], 'case');
  add('backSapphire', backSapphire, '뒤 사파이어 글라스',
    '뒷면 다이얼과 투르비용 개구부를 덮는 돔형 사파이어 글라스다.', [0, 0, -92], 'case');

  const pendant = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.5, 8, 24), mats.whiteGold);
  pendant.position.y = 51;
  const crown = createCrown(6, 8, mats.whiteGold);
  crown.position.y = 52;
  const bow = createBow(9, 1.8, mats.whiteGold);
  bow.position.y = 58;
  caseGroup.add(pendant, crown, bow);
  add('pendant', pendant, '펜던트', '크라운과 케이스를 잇는 목 부분이다.', [0, 10, 0], 'case');
  add('crown', crown, '와인딩 크라운',
    '12시 방향 크라운이다. 감기 위치에서 세 배럴을 감고, 당기면 시각 세팅으로 바뀐다.', [0, 26, 0], 'I');
  add('bow', bow, '보우', '체인을 거는 고리다. 12시 방향 크라운 위에 붙는다.', [0, 34, 0], 'case');

  // 하드웨어 owner는 부품 id로 찾으므로 부품 목록이 다 찬 뒤에 인스턴스를 만든다.
  hardware.build(parts);

  // 플레이트·브릿지: 박힌 보석·샤통과 묻힌 나사가 앉을 자리를 레지스트리에서 받아 판다.
  frontPlate.geometry = createMainPlateGeometry(
    MOVEMENT_R, 1.6, frontCutouts, hardware.seatsOf('frontPlate', frontPlate.position.z),
  );
  backPlate.geometry = createMainPlateGeometry(
    MOVEMENT_R, 1.6, backCutouts, hardware.seatsOf('backPlate', backPlate.position.z),
  );
  bridgeDefs.forEach((def, i) => {
    bridgeMeshes[i].geometry = createBridgeGeometry({
      outline: def.outline, thickness: def.thickness, seats: hardware.seatsOf(def.id, def.z),
    });
  });

  return {
    group,
    caseGroup,
    parts,
    tourbillon,
    hammers,
    gongs: gongSet.gongs,
    movementBarrels: [barrelA, barrelB],
    strikingBarrel,
    alarmBarrel,
    columnWheels,
    crown,
    moonDisc,
    calendarWheels: { dateWheel, dayWheel, monthWheel, hebrewWheel },
    train,
    motionWorks,
    perpetualCalendar,
    chronoWorks,
    astroWorks,
    equationWorks,
    hebrewCalendar,
    repeater,
    sonnerie,
    alarm,
    powerReserve,
    keyless,
    clickBarrels,
    hardware,
  };
}
