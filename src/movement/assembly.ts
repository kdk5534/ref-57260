// 무브먼트 부품을 실제 치수·맞물림 조건에 맞춰 배치하고 분해 뷰 메타데이터를 제공하는 조립 모듈.
import * as THREE from 'three';
import { WatchMaterials } from '../scene/materials';
import { createGearGeometry, WHEEL_TIP_ROUND } from '../geometry/involuteGear';
import { setPartDetail, type PlateSeat } from '../geometry/flatPart';
import { ARBOR_BODY_RATIO, ARBOR_FIT_CLEARANCE, CHATON_PROPORTIONS, createCenterTubeGeometry, type ScrewSize } from '../geometry/hardware';
import { createBarrel, barrelJournalRadius, BarrelAssembly, BarrelParams } from '../geometry/mainspring';
import {
  createTourbillon, TourbillonHandle, TOURBILLON_DIMENSIONS, TOURBILLON_SCALE, FIXED_WHEEL_SCREWS, type CageSites,
} from '../geometry/tourbillon';
import {
  createBridgeGeometry, bridgeFaceOffset, createMainPlateGeometry,
  createGongs, createColumnWheel, columnWheelSeatFloor,
} from '../geometry/parts';
import { buildMotionWorks, MotionWorksHandle, MOTION_WORKS_Z_BAND } from './modules/motionWorks';
import { ALARM_WINDING_ARBOR, buildKeylessWorks, KEYLESS_POS, KeylessHandle, ClickSpec, WINDING_STUD_RADIUS } from './modules/keyless';
import { buildPerpetualCalendar, PerpetualCalendarHandle, CAL_POS } from './modules/perpetualCalendar';
import { buildChronographWorks, ChronographHandle, CHRONO_POS, CROWN_ARBOR_RADIUS } from './modules/chronograph';
import { COLUMNS } from './modules/chronoLayout';
import { COLUMN_WHEEL_SHAPES, PUSHER_LEVERS } from './modules/chronoPushers';
import {
  buildAstroWorks, AstroWorksHandle, ASTRO_POS, ASTRO_JEWEL_RADIUS, ASTRO_BRIDGE_ID, ASTRO_BRIDGE_Z, ASTRO_BRIDGE_THICKNESS,
} from './modules/astro';
import { buildEquationWorks, EquationWorksHandle } from './modules/equation';
import { buildHebrewCalendar, HebrewCalendarHandle } from './modules/hebrewCalendar';
import { GOLDEN_ARBOR, HEB_AXIS } from './modules/hebrewLayout';
import {
  buildRepeater, RepeaterHandle,
} from './modules/repeater';
import { buildSonnerie, SonnerieHandle, SON_JEWEL_RADIUS, SON_POS } from './modules/sonnerie';
import { buildStrikeWorks, StrikeWorksHandle, STRIKE_SHAFT_BORE } from './modules/strikeWorks';
import { buildStrikeLocks, StrikeLocksHandle } from './modules/strikeLocks';
import { buildStrikeHooks, StrikeHooksHandle } from './modules/strikeHooks';
import { buildRepeaterTrigger, RepeaterTriggerHandle } from './modules/repeaterTrigger';
import { buildStrikeSelectors, StrikeSelectorsHandle } from './modules/strikeSelectors';
import { buildStrikeSilence, StrikeSilenceHandle } from './modules/strikeSilence';
import { buildHammers, HammersHandle } from './modules/hammers';
import { HAMMER_POS, STRIKE_POS } from './modules/strikePlan';
import { buildAlarmDrum, AlarmDrumHandle } from './modules/alarmDrum';
import { buildAlarmCall, AlarmCallHandle, ALARM_CALL_JEWEL_RADIUS } from './modules/alarmCall';
import { ALARM_CALL } from './modules/alarmPlan';
import { buildAlarmHammer, AlarmHammerHandle } from './modules/alarmHammer';
import { buildAlarmSetting, AlarmSettingHandle, ALARM_PIPE_BORE } from './modules/alarmSetting';
import { ALARM_DRUM } from './modules/alarmPlan';
import { buildAlarmRelease, AlarmReleaseHandle, ALARM_DRUM_JEWEL_RADIUS, ALARM_RELEASE_POST, RELEASE_JEWEL_RADIUS } from './modules/alarmRelease';
import { buildAlarm, AlarmHandle, ALARM_JEWEL_RADIUS as ALARM_TRAIN_JEWEL_RADIUS, ALARM_POS } from './modules/alarm';
import { buildPowerReserve, PowerReserveHandle } from './modules/powerReserve';
import { buildStrikingStop, type StrikingStopHandle } from './modules/strikingStop';
import {
  buildHandWorks, HandWorksHandle, HAND_SHAFTS, MOON_DISC_BORE, SECONDS_ARBOR,
} from './modules/handWorks';
import { buildYearWorks, type YearWorksHandle } from './modules/yearWorks';
import { ZONE_AXES } from './modules/zoneLayout';
import { buildZoneWorks, type ZoneWorksHandle } from './modules/zoneWorks';
import { buildCaseExterior, CaseExteriorHandle } from './modules/caseExterior';
import { buildDialStructures, type DialStructures } from '../dials/dialStructure';
import { DIAL_Z, MOON_DISC } from '../dials/dialLayout';
import { createMoonDisc } from '../geometry/dialParts';
import { handWheelGeometry } from '../geometry/handWheel';
import { DEFAULT_OWNER_CITY } from '../core/cities';
import { ALARM_BARREL_TURNS, MOVEMENT_BARREL_TURNS, RATCHET_TEETH, STRIKING_BARREL_TURNS } from '../core/timeEngine';
import { HardwareRegistry, jewelSeatZ } from './hardware';
import {
  arborBore, studAxles, ALARM_BRIDGE_FACE_Z, BACK_PLATE_INNER_Z, BARREL_BRIDGE_FACE_Z, BARREL_JOINT_Z, BRIDGE_FACES, CENTER_ARBOR_RADIUS,
  CENTER_JEWEL_RADIUS, CENTER_TUBE, DISPLAY_JEWEL_RADIUS, FRONT_PLATE_INNER_Z, FRONT_PLATE_OUTER_Z,
  type HardwareSpec, type ScrewSpec, type JewelSpec, type PillarSpec,
} from './modules/hardware';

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
  /** 케이스(밴드/베젤/사파이어 앞뒤/펜던트/크라운/보우/밴드 조작부). */
  caseGroup: THREE.Group;
  /** 분해/라벨 대상 전 부품. */
  parts: PartEntry[];
  tourbillon: TourbillonHandle;
  /** 세로 아버 해머 5개와 그 스프링. 인덱스가 곧 공 번호다. */
  hammerWorks: HammersHandle;
  gongs: THREE.Mesh[];
  /** 트윈 배럴 2개. */
  movementBarrels: BarrelAssembly[];
  strikingBarrel: BarrelAssembly;
  alarmBarrel: BarrelAssembly;
  /** 크로노그래프 컬럼 휠 3개. */
  columnWheels: THREE.Group[];
  /** 크라운 스핀·당김 그룹. 로컬 Y 회전이 스템 각이다(CrownController·키네마틱스). */
  crown: THREE.Group;
  /** 알람 크라운. 로컬 X 회전 = 스템 각. */
  alarmCrown: THREE.Object3D;
  /** 케이스 외장(조작부 자세·각인 재질). */
  caseExterior: CaseExteriorHandle;
  /** 앞·뒤 다이얼 구조(판·바늘 등). frontDial/backDial이 인쇄를 얹고 바늘을 돌린다. */
  dials: DialStructures;
  /** 문페이즈 디스크 (앞 다이얼 판 밑면 자리의 얇은 원판, 금 달 2개가 180°). */
  moonDisc: THREE.Group;
  calendarWheels: {
    dayWheel: THREE.Object3D;
    monthWheel: THREE.Object3D;
    hebrewWheel: THREE.Object3D;
  };
  /** 기어 트레인 정의 (배열 순서 = 구동 전파 순서). */
  train: TrainGear[];
  /** 모션 웍스(캐논 피니언 → 미닛 휠/피니언 → 아워 휠, 12:1). */
  motionWorks: MotionWorksHandle;
  /** 퍼페추얼 캘린더 기구(자정 캠·스타 4종·열두 달 캠과 2월 위성 캠·그랑 르비에·주차 폴). */
  perpetualCalendar: PerpetualCalendarHandle;
  /** 라트라팡트 크로노그래프 기구(수평 클러치·하트캠 3개·집게·아이솔레이터·역행 랙 2개). */
  chronoWorks: ChronographHandle;
  /** 천문 기구(항성시 트레인·정밀 문페이즈·연간 휠·일출/일몰 캠). */
  astroWorks: AstroWorksHandle;
  /** 시간방정식 기구(키드니 캠 + 랙 팔로워). */
  equationWorks: EquationWorksHandle;
  /** 히브리력 기구(19년 프로그램 링·월 길이 레버·날짜/월/골든 넘버/욤 키푸르 스타). */
  hebrewCalendar: HebrewCalendarHandle;
  /** 미닛 리피터 기구(시·쿼터·미닛 스네일, 랙 3개, 개더링 팔레트 3개, 올-오어-나씽 피스). */
  repeater: RepeaterHandle;
  /** 그랑/쁘띠 소네리 기구(타격 배럴 대기어, 원심 거버너, 야간 침묵 캠). */
  sonnerie: SonnerieHandle;
  /** 타격 트레인(핀 드럼, 차동 셋, 시·쿼터·분 축의 해머 캠). */
  strikeWorks: StrikeWorksHandle;
  strikeLocks: StrikeLocksHandle;
  /** 랙 훅 셋과 드럼 캠, 리피터 슬라이드·올오어나씽·트리거. */
  strikeHooks: StrikeHooksHandle;
  repeaterTrigger: RepeaterTriggerHandle;
  /** 케이스 셀렉터와 함께 도는 선택 링 둘과 모드 레버, 드럼을 붙잡는 침묵 레버. */
  strikeSelectors: StrikeSelectorsHandle;
  strikeSilence: StrikeSilenceHandle;
  /** 알람 기구(배럴에서 거버너까지의 트레인·온오프 레버). */
  alarm: AlarmHandle;
  alarmRelease: AlarmReleaseHandle;
  alarmDrum: AlarmDrumHandle;
  alarmCall: AlarmCallHandle;
  alarmHammer: AlarmHammerHandle;
  /** 시각과 알람 설정의 차동, 크라운에서 차동까지의 이륜. */
  alarmSetting: AlarmSettingHandle;
  /** 파워리저브 유성 차동 3세트 + 인카블록 2개. */
  powerReserve: PowerReserveHandle;
  strikingStop: StrikingStopHandle;
  /** 기구 축에서 바늘 관까지 가는 기어 열(핸드 웍스). */
  handWorks: HandWorksHandle;
  /** 연도 이송(월 바늘 열에서 갈라진 핑거, 20칸 스타와 점퍼). */
  yearWorks: YearWorksHandle;
  zoneWorks: ZoneWorksHandle;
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

/**
 * 고잉 트레인의 단별 모듈(mm). 맞물린 두 휠은 같은 모듈이고 중심거리는 (잇수 합) × 모듈 ÷ 2다.
 * 배럴 대기어(26)–센터 피니언(10) 18.0, 센터 휠(30)–3번 피니언(6) 9.9, 3번 휠(28)–4번 피니언(7) 8.75,
 * 4번 휠(24)–투르비용 피니언(8) 13.6. 뒤로 갈수록 토크가 줄어 이가 잘아지고, 마지막 단은 4번 축이
 * 투르비용이 쓸고 가는 원통(반지름 11) 밖에 서도록 다시 키웠다.
 */
const TRAIN_MODULE = { barrel: 1.0, center: 0.55, third: 0.5, fourth: 0.85 } as const;
/** 3번·4번 휠 아버의 보석 반지름(mm). */
const TRAIN_JEWEL_RADIUS = 1.2;
/** 바깥 케이지 양 극에 꽂히는 축의 몸통 반지름(mm). 크로스 극의 구멍(0.44 × 배율)에 맞는다. */
const TOURBILLON_ARBOR_RADIUS = 0.42 * TOURBILLON_SCALE;
/** 투르비용 앞 브릿지·뒤 코크에 박히는 케이지 피벗 보석의 반지름(mm). */
const TOURBILLON_COCK_JEWEL_RADIUS = 0.9;
/** 트윈 배럴 아버 위 끝을 받는 배럴 브릿지 보석의 반지름(mm). */
const BARREL_JEWEL_RADIUS = 1.6;
/** 이보다 두꺼운(mm) 브릿지는 긴 나사로 조인다 — 보통 브릿지 나사(1.9)로는 필러를 0.4도 못 문다. */
const THICK_BRIDGE = 1.7;
/** 트윈 배럴 아버의 아래쪽 연장이 배럴 아버 밑 끝(z −0.5) 속으로 물려 들어간 끝 z(mm). */
const BARREL_ARBOR_FOOT_Z = -0.3;
/** 타격·알람 배럴의 바깥 반지름(mm). */
const STRIKING_BARREL_RADIUS = 9;
const ALARM_BARREL_RADIUS = 7;

/** 무브먼트 반지름 (mm). */
const MOVEMENT_R = 36;
/** 컬럼 휠의 반지름(래칫 이끝, mm). */
const COLUMN_WHEEL_RADIUS = 3.5;
/** 컬럼 휠 아버의 보석 반지름(mm). */
const COLUMN_JEWEL_RADIUS = 1.1;

/** 브릿지 나사 중심이 브릿지 외곽 변에서 떨어지는 거리(mm). 나사 머리 반지름 0.8 + 여유. */
const BRIDGE_SCREW_CLEARANCE = 1.25;
/** 판에서 떨어진 브릿지를 받치는 필러 반지름(mm). 브릿지 나사 생크(0.36)가 속을 지난다. */
const BRIDGE_STANDOFF_RADIUS = 0.7;

/**
 * 앞뒤 플레이트를 잇는 둘레 기둥(mm): 중심이 놓이는 반지름과 기둥 반지름. 공 와이어(바깥 33.0) 밖에 서고, 나사 머리(0.95)가
 * 케이스 밴드 안쪽 면(35.4)에 닿지 않는다. 플레이트 나사 생크(0.42)가 양 끝 속에 박힌다.
 */
const PLATE_PILLAR = { ring: 34.25, r: 0.85 } as const;

// ── 주요 부품 중심 좌표 (XY, mm). 축간거리는 TRAIN_MODULE의 중심거리와 0.001 안에서 일치한다. ──
// 투르비용은 앞 다이얼 6시 초침 피벗과 같은 축이다. 4번 축은 투르비용에서 13.6(3:4:5 삼각형), 3번 축은
// 센터에서 9.9·4번 축에서 8.75인 두 원의 교점, 배럴은 센터에서 18인 원 위 ±37.5°(위쪽)다.
const P_CENTER = new THREE.Vector2(0, 0);
const P_THIRD = new THREE.Vector2(9.361, -3.223);
const P_FOURTH = new THREE.Vector2(10.88, -11.84);
const P_TOURBILLON = new THREE.Vector2(0, -20);
const P_BARREL_A = new THREE.Vector2(-14.28, 10.958);
const P_BARREL_B = new THREE.Vector2(14.28, 10.958);
const P_STRIKING_BARREL = new THREE.Vector2(-24, -10);
const P_ALARM_BARREL = new THREE.Vector2(25, -8);
/** 타격·알람 배럴의 z(mm). 래칫 위 감기 휠이 배럴 브릿지 밑에 들 만큼 낮고, 타격 배럴 바닥(−9.88)은 공 위에 있다. */
const STRIKING_BARREL_Z = -7.15;
const ALARM_BARREL_Z = -7.15;

/**
 * 배럴마다의 태엽. turns는 만충에서 소진까지 도는 바퀴 수로, 지속 시간과 기어비가 정한다(core/timeEngine.ts).
 * 판 두께는 토크가 정한다(세제곱에 비례한다). 무브먼트는 밸런스 진폭이 만충에서 넘치지 않고 소진 직전에도 200°쯤 남는 값,
 * 타격·알람은 판이 탄성 한계 안에서 휘면서 해머를 끝까지 들 수 있는 값이다(tests/energyBudget.test.ts).
 */
const MOVEMENT_SPRING = { stripThickness: 0.075, turns: MOVEMENT_BARREL_TURNS, output: 'drum' } as const;
const STRIKING_SPRING = { stripThickness: 0.1, turns: STRIKING_BARREL_TURNS, output: 'arbor' } as const;
const ALARM_SPRING = { stripThickness: 0.075, turns: ALARM_BARREL_TURNS, output: 'arbor' } as const;

/**
 * 투르비용 뒤 코크의 외곽(시계 방향): 가운데 보석 보스와 양 끝 나사 발을 가는 막대로 이은 꼴. 뒤 개구부를
 * 가로지르므로 케이지를 가리는 면적을 줄이려고 막대 폭을 보석 지름보다 좁게 잡았다.
 */
const REAR_COCK = { reach: 11.9, boss: 1.7, foot: 1.5, bar: 0.75 } as const;
function rearCockOutline(center: THREE.Vector2): Array<[number, number]> {
  const { reach, boss, foot, bar } = REAR_COCK;
  const footEnd = Math.asin(bar / foot);
  const bossEnd = Math.asin(bar / boss);
  const arc = (cx: number, r: number, from: number, to: number, steps: number): Array<[number, number]> => (
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = from + ((to - from) * i) / steps;
      return [center.x + cx + r * Math.cos(a), center.y + r * Math.sin(a)] as [number, number];
    })
  );
  // 막대의 곧은 구간: 스플라인이 부풀지 않도록 중간점을 둔다.
  const run = (x0: number, x1: number, y: number): Array<[number, number]> => (
    [0.25, 0.5, 0.75].map((t) => [center.x + x0 + (x1 - x0) * t, center.y + y] as [number, number])
  );
  const footX = reach - foot * Math.cos(footEnd);
  const bossX = boss * Math.cos(bossEnd);
  return [
    ...arc(-reach, foot, Math.PI, footEnd, 5),
    ...run(-footX, -bossX, bar),
    ...arc(0, boss, Math.PI - bossEnd, bossEnd, 4),
    ...run(bossX, footX, bar),
    ...arc(reach, foot, Math.PI - footEnd, footEnd - Math.PI, 10),
    ...run(footX, bossX, -bar),
    ...arc(0, boss, -bossEnd, bossEnd - Math.PI, 4),
    ...run(-bossX, -footX, -bar),
    ...arc(-reach, foot, -footEnd, -Math.PI, 5).slice(0, -1),
  ];
}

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

function makeGear(
  teeth: number,
  thickness: number,
  mat: THREE.Material,
  opts: { module: number; spokes?: number; bore?: number; tipRound?: number },
): THREE.Mesh {
  const geo = createGearGeometry({
    module: opts.module,
    teeth,
    thickness,
    boreRadius: opts.bore ?? 0,
    spokes: opts.spokes ?? 0,
    tipRound: opts.tipRound,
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
  // 가운데 창(r15)과 오른쪽 위 창은 Q8g에서 막았다: 그 자리 안쪽 면에 캘린더 축 위 보석이, 바깥 면에 모션 웍스·히브리 축
  // 아래 보석이 박힌다. 대신 캘린더 축들 사이에 작은 창 둘을 두고, 센터 튜브·전달 아버·히브리 날짜 아버가 지나는 구멍만 뚫는다.
  /** 관통축이 도는 구멍. 앞 플레이트에는 모두, 뒤 플레이트에는 브릿지에 발을 딛지 않는 축만 뚫는다. */
  const shaftHole = ({ x, y }: { x: number; y: number }): { x: number; y: number; r: number } => ({ x, y, r: ARBOR_BODY_RATIO + 0.03 });
  const handShafts = Object.values(HAND_SHAFTS);
  /** 크라운의 회전을 뒷면으로 넘기는 축은 크로노그래프 브릿지와 뒤 플레이트의 구멍에서 돈다. */
  const ZONE_SHAFT = { x: ZONE_AXES.shaft[0], y: ZONE_AXES.shaft[1] };
  const frontCutouts = [
    // 12시·왼쪽 위 창은 막고 아래 창 셋은 줄였다(Q9d): 양쪽 면에 바늘로 가는 기어 열(핸드 웍스)의 스터드와 바늘 관의 핀이 선다.
    // 아래 양쪽 창은 8시·4시 쌍부채꼴의 바늘 핀과 관통축이 설 살을 남기려고 바깥으로 옮겨 좁혔다. 오른쪽과 6시 창은 표시 디스크로 가는
    // 열의 스터드와 핀이 서면서 더 줄었다(Q12b).
    { x: -27.5, y: -12, r: 3 }, { x: 24.6, y: -14.9, r: 2.5 },
    { x: 0, y: -27, r: 4.9 },
    { x: 6.6, y: 1.7, r: 2.9 }, { x: 8.2, y: -8, r: 3.6 },
    { x: 0, y: 0, r: CENTER_TUBE.outer },
    // 오른쪽 아래 창은 욤 키푸르 포인터 스터드(17, −12)와 골든 넘버 점퍼의 스터드가 설 살을 남기려고 좁혔다(Q8h, Q9f).
    // 앞 플레이트를 지나는 아버의 구멍은 틈 0.03으로 좁혀 위쪽 베어링으로 쓴다(Q8h).
    { x: CAL_POS.transfer.x, y: CAL_POS.transfer.y, r: ARBOR_BODY_RATIO + 0.03 },
    { x: HEB_AXIS.date[0], y: HEB_AXIS.date[1], r: DISPLAY_JEWEL_RADIUS * ARBOR_BODY_RATIO + 0.03 },
    { x: ASTRO_POS.moonArbor.x, y: ASTRO_POS.moonArbor.y, r: ARBOR_BODY_RATIO + 0.03 },
    { x: SECONDS_ARBOR.x, y: SECONDS_ARBOR.y, r: ARBOR_BODY_RATIO + 0.03 },
    ...handShafts.map(shaftHole),
    shaftHole({ x: HEB_AXIS.finger[0], y: HEB_AXIS.finger[1] }),
    { x: HEB_AXIS.golden[0], y: HEB_AXIS.golden[1], r: GOLDEN_ARBOR * ARBOR_BODY_RATIO + 0.03 },
    { x: SON_POS.modePinion.x, y: SON_POS.modePinion.y, r: SON_JEWEL_RADIUS * ARBOR_BODY_RATIO + 0.03 },
    { x: KEYLESS_POS.settingWheel1.x, y: KEYLESS_POS.settingWheel1.y, r: ARBOR_BODY_RATIO + 0.03 },
  ];
  // 투르비용 창은 케이지 축 둘레로 반지름 10 — 뒤 다이얼 개구부(9.1)보다 조금 크고, 뒤 코크의 발(11.9)이 살 위에 앉는다.
  // 가운데 창(0, 8) r13은 Q8c에서 막았다: 그 자리 바깥 면에 천문 축 위 보석이, 안쪽 면에 크로노 축 아래 보석이 박힌다.
  // 대신 센터 아버 긴 피벗(반지름 0.15)과 문 전달 아버(몸통 0.42)가 지나는 구멍만 뚫는다.
  // 오른쪽 위 창은 (24, 13) r7 → (27.5, 13.5) r4.5로 줄였다(Q8d): 크로노 시 카운터 축(18.96, 12.92)의 밑 보석 자리가
  // 창 안에 떨어졌고, 해머 0번 피벗 스터드(21.5, 9.5)도 이 살 위에 선다.
  // 왼쪽 위 창은 (−24, 13) r7 → (−25.6, 9.9) r3.2로, 왼쪽 가운데 창은 r7 → r6.5로 줄였다(Q9d): 스플릿 초 관통축의 구멍과
  // 뒤쪽 기어 열들의 스터드가 이 살에 선다.
  const backCutouts = [
    { x: P_TOURBILLON.x, y: P_TOURBILLON.y, r: 10 },
    { x: -25.6, y: 9.9, r: 3.2 }, { x: 27.5, y: 13.5, r: 4.5 },
    { x: -25.3, y: -7.7, r: 6.5 }, { x: 23.5, y: -9, r: 5 },
    { x: 0, y: 28, r: 6.5 },
    { x: 0, y: 0, r: 0.19 }, { x: -27, y: 0, r: 0.6 },
    ...handShafts.filter((s) => !('foot' in s) && !('hung' in s)).map(shaftHole),
    shaftHole(ZONE_SHAFT),
  ];
  // 플레이트·브릿지 형상은 자기에게 박힌 하드웨어(보석·샤통·묻힌 나사)의 자리를 파야 하므로,
  // 하드웨어가 풀리는 맨 끝(hardware.build 뒤)에서 만들어 넣는다.
  const frontPlate = new THREE.Mesh(undefined, mats.plate);
  frontPlate.position.z = 14;
  const backPlate = new THREE.Mesh(undefined, mats.plate);
  backPlate.position.z = -14;
  // 센터 튜브: 앞 플레이트 한가운데 압입된 고정 관. 속으로 센터 아버가 지나가고 겉에서 날짜 스타와 월 이송 핑거가 돈다.
  const centerTube = new THREE.Mesh(createCenterTubeGeometry(CENTER_TUBE, FRONT_PLATE_OUTER_Z), mats.polishedSteel);
  group.add(frontPlate, backPlate, centerTube);
  add('frontPlate', frontPlate, '앞 메인 플레이트',
    '무브먼트 앞쪽 지지 플레이트다. 기어와 배럴이 보이도록 스켈레톤 컷아웃을 크게 냈다.', [0, 0, 26], 'base');
  add('backPlate', backPlate, '뒤 메인 플레이트',
    '무브먼트 뒤쪽 지지 플레이트다. 아래쪽 큰 개구부로 3축 투르비용이 노출된다.', [0, 0, -26], 'base');
  add('centerTube', centerTube, '센터 튜브',
    '앞 플레이트 한가운데 박힌 고정 관이다. 속으로 센터 아버가 지나 분침까지 회전을 나르고, 겉에서는 날짜 스타와 월 이송 핑거가 따로 돈다.', [0, 0, 26], 'base');

  // 앞뒤 플레이트를 잇는 둘레 기둥 8개: 각도(°)는 공(바깥 33) 밖에서 두 플레이트의 컷아웃을 모두 비켜 고른 것이다.
  // 양 끝을 플레이트 바깥 면(z ±14.8)에서 조이는 나사가 기둥 속에 박힌다. 머리는 반쯤 묻힌다.
  for (const deg of [10, 58, 134, 170, 234, 266, 314, 348]) {
    const x = PLATE_PILLAR.ring * Math.cos((deg * Math.PI) / 180);
    const y = PLATE_PILLAR.ring * Math.sin((deg * Math.PI) / 180);
    hardware.add(
      { kind: 'pillar', owner: 'backPlate', x, y, zTop: FRONT_PLATE_INNER_Z, zBottom: BACK_PLATE_INNER_Z, r: PLATE_PILLAR.r },
      { kind: 'screw', owner: 'frontPlate', size: 'plate', x, y, z: FRONT_PLATE_OUTER_Z, sunk: true },
      { kind: 'screw', owner: 'backPlate', size: 'plate', x, y, z: -14.8, back: true, sunk: true },
    );
  }

  // ── 브릿지 정의 ───────────────────────────────────────────────────────
  // 배럴 아버가 브릿지 보석 높이까지 올라가므로 브릿지 치수를 배럴보다 먼저 정한다(메시는 4절에서 만든다).
  /** 센터 아버가 센터 휠 브릿지와 배럴 브릿지를 지나는 구멍. 틈 0.03이라 긴 아버를 가운데에서 잡는 베어링이 된다(Q8h). */
  const CENTER_ARBOR_BORE: [number, number, number] = [P_CENTER.x, P_CENTER.y, CENTER_ARBOR_RADIUS + 0.03];
  const ALARM_WINDING_BORE: [number, number, number] = [
    KEYLESS_POS.alarmWindingWheel.x, KEYLESS_POS.alarmWindingWheel.y, ALARM_WINDING_ARBOR * ARBOR_BODY_RATIO + 0.03,
  ];
  /** 배럴의 저널이 도는 구멍. */
  const journalBore = ({ x, y }: THREE.Vector2, outerRadius: number): [number, number, number] => [x, y, barrelJournalRadius(outerRadius) + 0.03];
  const shaftBore = ({ x, y }: { x: number; y: number }): [number, number, number] => [x, y, ARBOR_BODY_RATIO + 0.03];
  const RELEASE_BORE: [number, number, number] = [...ALARM_RELEASE_POST, RELEASE_JEWEL_RADIUS * ARBOR_BODY_RATIO + 0.03];
  /** 시 호출 레버의 아버가 도는 구멍. 해머 브릿지와 리피터 플레이트가 위아래에서 잡는다. */
  const CALL_BORE: [number, number, number] = [...ALARM_CALL.post, ALARM_CALL_JEWEL_RADIUS * ARBOR_BODY_RATIO + 0.03];
  const strikeBore = ([x, y]: readonly [number, number]): [number, number, number] => [x, y, STRIKE_SHAFT_BORE];
  interface BridgeDef {
    id: string; nameKo: string; description: string; z: number; thickness: number;
    outline: Array<[number, number]>;
    /** 이웃 브릿지의 보석·나사 머리·필러가 지나는 관통 구멍(x, y, 반지름). */
    holes?: Array<[number, number, number]>;
    explode: [number, number, number];
    /** 자유면(받치는 부품의 반대쪽 면) 방향. 나사를 이 면에서 조이고 보석 샤통도 이 면에 보인다. */
    side: 1 | -1;
    /** 고정 나사 자리: 외곽 꼭짓점 번호(안쪽으로 물려 박는다) 또는 좌표. */
    screws: Array<number | [number, number]>;
    /** 아버가 보석 없이 지나는 구멍(x, y, 반지름). */
    bores?: Array<[number, number, number]>;
    /** 나사마다 세우는 필러가 닿는 판 면의 z. 필러는 그 판에 압입돼 있고, 나사는 브릿지 반대쪽 면에서 필러에 박힌다. */
    standoff?: number;
  }
  /** BRIDGE_FACES의 두 면에서 브릿지 중심 z와 두께를 얻는다. */
  const slab = (id: keyof typeof BRIDGE_FACES): { z: number; thickness: number } => {
    const [bottom, top] = BRIDGE_FACES[id];
    return { z: (bottom + top) / 2, thickness: (top - bottom) / (2 * bridgeFaceOffset(1)) };
  };
  const bridgeFace = (def: BridgeDef): number => def.z + def.side * bridgeFaceOffset(def.thickness);
  const bridgeDefs: BridgeDef[] = [
    {
      id: 'barrelBridge', nameKo: '배럴 브릿지',
      description: '트윈 배럴의 아버 상단을 눌러 잡는 브릿지다. 곡선 외곽과 앙글라주 베벨로 마감했다.',
      // 윗면은 브릿지 위로 지나는 리피터 구동 휠·PR 차동 밑이다(Q8f). 아랫면(7.92)은 래칫 나사 머리(7.74) 위다.
      z: BARREL_BRIDGE_FACE_Z - bridgeFaceOffset(1.2), thickness: 1.2, explode: [0, 8, 20], side: 1,
      bores: [CENTER_ARBOR_BORE, shaftBore(HAND_SHAFTS.alarmSetting), shaftBore(HAND_SHAFTS.chronoState)],
      // 앞 플레이트 안쪽 면에서 내려온 필러 다섯에 밑면에서 나사로 매단다(Q8h). 캘린더 층(z 9.7~13)이 비는 자리만 골랐고,
      // 왼쪽은 문 아이들러·주차 스타가 자리를 다 차지해 귀 두 개를 바깥으로 뻗는다.
      // 왼쪽 아래 귀(−12.3, −2.6)~(−6, −3.4)는 윤년 축의 아래 보석이 박히는 자리다(Q8g).
      screws: [[24.3, 14.1], [15.9, 23.5], [10.5, -0.1], [-17.4, 27.6], [-30.6, 8.6]],
      standoff: FRONT_PLATE_INNER_Z,
      outline: [
        [-28.6, 5], [-32.4, 7], [-32.2, 10.4], [-27.4, 12], [-25, 17], [-19.8, 24.4], [-19.2, 29], [-16, 29.4],
        [-14.4, 25.4], [0, 28], [16, 25], [25, 17], [27, 6], [20, 1], [8, -2], [-6, -3.4], [-9, -5.2], [-11.4, -4.6],
        [-12.3, -2.6], [-20, 1],
      ],
    },
    {
      id: 'trainBridge', nameKo: '트레인 브릿지',
      description: '센터·3번·4번 휠의 뒤쪽 피벗을 한 번에 잡는 브릿지다. 그 보석 3개와, 뒤쪽 크로노 전달 휠 셋의 위 끝 보석이 박혀 있다.',
      z: -9.5, thickness: 1.6, explode: [8, -6, -20], side: -1,
      // 투르비용 축에서 10.9 밖에만 살을 둔다 — 중간 케이지 피니언이 이 높이에서 반지름 10.2까지 쓸고 가고,
      // 뒷면 개구부로 케이지가 통째로 보여야 한다. 알람 배럴 드럼(25, −8, 반지름 7)에서도 떨어진다.
      // 아래쪽 변은 크로노 전달 휠 1·2의 축(7.67, −8.01)·(−0.16, −6.33)을, 왼쪽 변은 전달 휠 3의 축(−6.34, −1.25)을 품는다.
      // 발 셋(오른쪽 위·오른쪽 아래·왼쪽 아래)을 크로노 층의 빈 자리로 뻗어 뒤 플레이트에 선 필러에 조인다(Q8h).
      screws: [[13.3, 5.3], [17.6, -14.9], [-7.4, -8.8]],
      standoff: BACK_PLATE_INNER_Z,
      outline: [
        [-8.4, 3], [-3, 3.7], [1.5, 4], [9.5, 3.4], [11.8, 6.6], [14.4, 6.8], [14.8, 4], [13.6, -1.6], [14.6, -8.5],
        [16.4, -13.2], [19, -13.6], [19.1, -16.2], [16.6, -16.6], [13.6, -14.4], [10.16, -15.38], [7.28, -11.54],
        [4.6, -8.6], [0, -8.9], [-5.2, -9.4], [-7.8, -10.3], [-9, -8.2], [-8.4, -3],
      ],
    },
    {
      id: 'tourbillonCock', nameKo: '투르비용 브릿지',
      description: '3축 투르비용 케이지의 앞쪽 피벗과 4번 휠의 앞쪽 피벗을 보석으로 받치는 브릿지다. 밑면에는 중간 케이지를 돌리는 고정 크라운 휠이 매달려 있다.',
      // 4번 휠·투르비용 피니언 평면(z 3.95~4.95)과 앞쪽 타격 층(z 9.6~) 사이에 놓인다.
      z: 8.16, thickness: 1.0, explode: [0, -10, 22], side: 1,
      // 네 발을 앞 플레이트 안쪽 면에서 내려온 필러에 밑면에서 조인다(Q8h). 가운데 보스에는 고정 휠 허브의 나사 둘이 따로 들어간다.
      screws: [[-5.5, -13.5], [16.2, -3.2], [-8.5, -28.4], [11.5, -15.8]],
      standoff: FRONT_PLATE_INNER_Z,
      outline: [
        [-14, -18.9], [-7, -16.4], [-7.4, -13.8], [-6.2, -11.8], [-4.2, -12.2], [-3.6, -15.8], [2.6, -16.6], [8.4, -10.2],
        [14.2, -5], [14.8, -2.2], [17.2, -1.6], [17.8, -4], [16, -8], [13.6, -13.4], [13, -16.6], [10.8, -17.6],
        [5.6, -20.6], [1.2, -23.6], [-3.6, -23.4], [-6.4, -26.6], [-7, -29.2], [-9, -30.2], [-10.2, -28.4], [-9, -24.6],
        [-8, -22],
      ],
    },
    {
      id: 'tourbillonRearCock', nameKo: '투르비용 뒤 코크',
      description: '뒤 플레이트의 투르비용 창을 가로질러 케이지의 뒤쪽 피벗을 보석으로 받치는 가는 코크다. 양 끝 발을 나사로 플레이트 바깥 면에 조인다.',
      // 윗면(+Z)이 뒤 플레이트 바깥 면(−14.8)에 닿고, 자유면은 뒤 다이얼 쪽이다.
      z: -14.8 - bridgeFaceOffset(0.9), thickness: 0.9, explode: [0, -6, -32], side: -1,
      screws: [],
      outline: rearCockOutline(P_TOURBILLON),
    },
    {
      id: 'centerBridge', nameKo: '센터 휠 브릿지',
      description: '3번 휠의 앞쪽 피벗을 보석으로 잡고, 앞쪽 타격 층까지 올라가는 센터 아버를 구멍으로 지나 보내는 브릿지다. 두 배럴 드럼 사이, 대기어 바로 위에 놓인다.',
      // 대기어·센터 피니언 윗면(0.6)과 4번 휠 밑면(4.05) 사이다. 드럼(반지름 11)에서 1.3 넘게 떨어진다.
      z: 1.58, thickness: 1.0, explode: [0, -6, 14], side: 1,
      bores: [CENTER_ARBOR_BORE],
      // 양 끝 발은 드럼과 케이지 사이를 지나 뒤 플레이트까지 내려가는 긴 필러에 조인다(Q8h).
      screws: [[18, -3.5], [-10.4, -9.1]],
      standoff: BACK_PLATE_INNER_Z,
      outline: [
        [-10.6, -3.6], [-3.2, 3], [2.6, 3.2], [8, 0.4], [13.2, -2], [18, -1.9], [19.5, -3.4], [18.4, -5.2], [16.6, -7],
        [9.4, -6.9], [3, -3.6], [-3, -3.6], [-8.4, -6.4], [-8.9, -9.6], [-10.6, -10.6], [-12, -9.2], [-11.6, -6],
      ],
    },
    {
      id: 'strikingBridge', nameKo: '타격 브릿지',
      description: '타격 배럴을 덮는 브릿지다. 배럴 아버가 이 구멍을 지나, 공으로 이어지는 타격 트레인의 기점인 위쪽 대기어로 올라간다.',
      // 밑면(−3.6) 밑으로 래칫·클릭과 타격 배럴 감기 휠(윗면 −3.8)이 돈다.
      z: -2.65, thickness: 1.4, explode: [-14, -6, -14], side: 1,
      // 드럼(반지름 9) 밖 네 귀를 뒤 플레이트에 선 필러에 조인다(Q8h).
      screws: [[-22.7, 2.2], [-14.2, -2.9], [-14.4, -20.6], [-25.2, -23.2]],
      standoff: BACK_PLATE_INNER_Z,
      // 타격 감기 휠 2의 아버와 타종 리저브 관통축의 발이 도는 구멍이다. 관통축 자리만큼 아래 변을 내렸다. 왼쪽 위 귀에는 감기 정지
      // 지레가 서고, 문페이즈로 가는 아버가 그 귀의 구멍을 지난다.
      bores: [
        [KEYLESS_POS.strikingWindingWheel2.x, KEYLESS_POS.strikingWindingWheel2.y, WINDING_STUD_RADIUS + 0.03], shaftBore(HAND_SHAFTS.strikingReserve),
        journalBore(P_STRIKING_BARREL, STRIKING_BARREL_RADIUS), shaftBore(ASTRO_POS.moonArbor),
      ],
      outline: [
        [-33, -3], [-31.6, 1.2], [-30.4, 2.6], [-28.4, 4], [-24.4, 3.6], [-21, 3.6], [-19.6, 0.4], [-17.4, 0.2], [-15.2, -1], [-12.7, -1.6], [-12.8, -4.4], [-15.6, -7],
        [-14, -13], [-15.6, -17.6], [-12.8, -19.4], [-13.2, -22], [-16.2, -22], [-18.6, -22.3], [-20.4, -23.2], [-22, -23.2], [-23.6, -24.4], [-25.9, -24.6],
        [-27, -22], [-33, -13],
      ],
    },
    {
      id: 'chronoBridge', nameKo: '크로노그래프 브릿지',
      description: '컬럼 휠 3개와 라트라팡트 레버를 잡는 브릿지다. 더블 역행 크로노그래프의 조작을 분배한다.',
      z: -5.5, thickness: 1.4, explode: [0, 12, -14], side: 1,
      // 위쪽 귀 둘은 공 밖 둘레에서, 아래로 뻗은 다리 둘은 크로노 랙 바깥에서 뒤 플레이트에 선 필러에 조인다(Q8h).
      screws: [[-14.5, 31.6], [14.5, 31.6], [14.2, 8.5], [-17.4, 8.8]],
      standoff: BACK_PLATE_INNER_Z,
      // 오른쪽 변은 무브먼트 리저브 차동과 이륜의 스터드, 관통축의 발이 서도록 바깥으로 넓혔다. 왼쪽 위와 위쪽 변은 컬럼 휠의 점퍼와
      // 푸셔 레버의 스프링이 매달리게 넓혔고, 크라운 푸셔 레버의 축이 구멍에서 돈다.
      bores: [
        shaftBore(HAND_SHAFTS.movementReserve), shaftBore(HAND_SHAFTS.chronoState), shaftBore(ZONE_SHAFT),
        [PUSHER_LEVERS.crown.pivot[0], PUSHER_LEVERS.crown.pivot[1], CROWN_ARBOR_RADIUS + 0.03],
      ],
      outline: [
        [-20.4, 20], [-20.9, 24.4], [-20.4, 26.6], [-19.6, 28.4], [-18.4, 28.9], [-16.8, 28.6], [-16.1, 29.6], [-15.9, 31.8], [-13.2, 33],
        [-11.2, 31], [-9.6, 31], [-8.2, 32.2], [-7.9, 34.2], [-6.6, 35], [-4.4, 34.9], [0, 35.4], [2.4, 35.9], [3.3, 34.8], [4.6, 33.8], [6.6, 33.8], [10, 34],
        [13.2, 34.3], [14.8, 33.4], [15.9, 31.8], [17.2, 27.8], [20.4, 25.8], [22.4, 24.6], [22.9, 20.8], [22.8, 16.4], [23.6, 12.6], [22.8, 10.4], [20.6, 10], [18.4, 8.4], [16.6, 7.2], [13.6, 7], [12.4, 9.4], [12.4, 12.6],
        [12.4, 18.4], [7.2, 22.6], [5, 20], [3.4, 16.4], [1.8, 13.2], [0, 11.8], [-1.8, 13.2], [-0.6, 20], [-0.6, 25.4], [-6, 24],
        [-12.4, 18.4], [-12.4, 12.6], [-12.8, 9], [-16, 7.4], [-19, 7.2], [-19.6, 13],
      ],
    },
    {
      id: 'alarmBridge', nameKo: '알람 브릿지',
      description: '알람 배럴의 아버를 구멍으로 받치고 알람 배럴 클릭을 매다는 브릿지다. 윗면에는 알람 해머 트레인의 아버 셋이 선다. 드럼 밖 양 끝 발을 나사로 조인다.',
      // 밑면(−4.24) 밑으로 래칫 위 감기 휠(윗면 −4.32)이 돈다. 3번 휠(이끝이 배럴 축에서 8.85)과 4번 피니언을 피해 그린다.
      // 왼쪽 아래 끝은 알람 거버너 축(14.09, −14.3)의 보석 자리다. 드럼 밖 네 귀를 뒤 플레이트에 선 필러에 조인다(Q8h).
      z: ALARM_BRIDGE_FACE_Z - bridgeFaceOffset(0.8), thickness: 0.8, explode: [16, -6, -12], side: 1,
      screws: [[34.26, -3.15], [25.3, -22.9], [15, -19.3], [20.5, -0.6]],
      standoff: BACK_PLATE_INNER_Z,
      bores: [ALARM_WINDING_BORE, journalBore(P_ALARM_BARREL, ALARM_BARREL_RADIUS)],
      outline: [
        [14.4, -10.4], [19, -8.4], [20.6, -5], [18.4, -1.4], [20, 0.9], [22.6, 0.4], [24.4, -1.6], [26.5, 0.6], [32, -0.6],
        [35.4, -1.9], [35.5, -4.3], [31.3, -4.6], [28.4, -5.8], [27.9, -10.2], [28.4, -17], [27.6, -20.6], [26.7, -23.2], [25.4, -24.2],
        [24.1, -23.2], [24.1, -20.2], [24.2, -11.8], [19.5, -13.6], [17, -15.6], [16.6, -20.4], [14.4, -20.8], [13.4, -18.6], [13.4, -15.7], [12.6, -14.4],
        [13.6, -12.7],
      ],
    },
    {
      id: 'chronoWheelBridge', nameKo: '크로노 휠 브릿지',
      description: '크로노 센터의 위쪽 피벗은 보석으로, 분·시 카운터와 역행 피니언 둘의 축은 구멍으로 받치는 브릿지다. 역행 랙 둘과 스플릿 집게, 아이솔레이터 레버도 이 밑면에 매달린다.',
      // 크로노 축들의 위 끝이 허공에 떠 있던 것을 받친다(Q8h). 크로노그래프 브릿지 밑면에서 내려온 필러 셋에 매단다.
      // 역행 피니언·카운터 축 넷은 보석 대신 구멍에서 돌며 위로 나와 바늘로 가는 휠을 싣는다(Q9d).
      ...slab('chronoWheelBridge'), explode: [0, 10, -19], side: -1,
      bores: [CHRONO_POS.mainPinion, CHRONO_POS.splitPinion, CHRONO_POS.minuteCounter, CHRONO_POS.hourCounter]
        .map(([x, y]): [number, number, number] => [x, y, ARBOR_BODY_RATIO + 0.03]),
      screws: [[-17.1, 12.6], [16.2, 13], [2.25, 21.2]],
      standoff: BRIDGE_FACES.chronoBridge[0],
      outline: [
        [-18.9, 13.6], [-18.4, 11.2], [-15.8, 10.8], [-12.6, 13.4], [-9.6, 13.2], [-8.3, 11.5], [-7.6, 10.3], [-6.6, 9], [-5, 8.7],
        [-3.5, 6.6], [-2.95, 2.5], [-2.2, 1.9], [-1.35, 2.3], [-0.7, 4.6], [0.9, 4.8], [1.6, 7.2], [3.6, 8.6], [4.5, 9.4], [4.8, 12.4],
        [10.5, 13.8], [14.4, 11.4], [18.8, 10.9], [21, 12.6], [20, 15], [17.4, 14.8], [13.4, 17.4], [9, 20.4], [7, 21.4], [4.6, 21.8],
        [2.6, 22.7], [0.4, 23.5], [-0.5, 24.6], [-0.6, 25.8], [-1.4, 26.3], [-2.2, 25.8], [-2.5, 24.6], [-3.6, 23.6], [-6.9, 23],
        [-8.25, 21.9], [-8.5, 20.6], [-9.2, 19.2], [-12.2, 18.4], [-16.6, 14.6],
      ],
    },
    {
      id: 'alarmTrainBridge', nameKo: '알람 트레인 브릿지',
      description: '알람 트레인 네 축의 앞쪽 끝을 받치는 브릿지다. 알람 브릿지 위에 필러 셋을 세워 얹었고, 윗면에 알람 파워리저브 차동과 온/오프 레버가 선다. 해머 아버 둘 사이를 지나 6시 쪽으로 뻗은 팔이 드럼 이륜 셋과 알람 핀 드럼의 축을 잡는다.',
      // 배럴 2 대기어(이끝이 배럴 축에서 14)와 케이지 사이를 지나 알람 브릿지 위에 선다(Q8h).
      ...slab('alarmTrainBridge'), explode: [18, -8, -4], side: 1,
      screws: [[21.6, -4], [15.2, -17.4], [26.1, -12.3]],
      standoff: ALARM_BRIDGE_FACE_Z,
      bores: [
        ALARM_WINDING_BORE, shaftBore(HAND_SHAFTS.alarmReserve), shaftBore(HAND_SHAFTS.alarmOn),
        ...[ALARM_POS.governor, ALARM_POS.barrel]
          .map(({ x, y }): [number, number, number] => [x, y, ALARM_TRAIN_JEWEL_RADIUS * ARBOR_BODY_RATIO + 0.03]),
        ...[HAMMER_POS[1], HAMMER_POS[2]].map(strikeBore), RELEASE_BORE, [...ALARM_DRUM, ALARM_DRUM_JEWEL_RADIUS * ARBOR_BODY_RATIO + 0.03],
      ],
      outline: [
        [26.4, -7.2], [24.8, -5.6], [23.3, -4.4], [22.8, -2.7], [20.6, -2.6], [20.2, -4.6], [20.4, -7], [18.6, -9.6],
        [13.6, -12.4], [12.4, -14.6], [13.8, -16], [14, -18.4], [15.6, -19.4], [16.5, -21], [16.3, -23.2], [15.2, -24.6], [14.5, -25.7],
        [13.7, -26.4], [13.6, -27.6], [13.9, -28.8], [13.4, -30], [12.5, -30.5], [12.05, -31.2], [12, -31.9], [11.2, -32.1], [9.4, -31.5], [8.1, -31.8], [7.9, -33],
        [8.6, -34.6], [10.4, -34.5], [13, -33.6], [15.6, -32.5], [17.6, -31.4], [18.7, -30.2], [18.6, -28.6], [18.9, -27.2], [19.3, -25.7],
        [20.2, -24.9], [21.6, -24.4], [22.9, -23.8], [23.9, -23.3], [24.2, -22.4], [23.6, -21.8], [22.4, -21.6], [21.6, -20.2], [22.4, -18], [24.6, -16.8], [26.2, -16.5], [27.5, -15.8], [27.6, -12.2], [26.9, -10],
      ],
    },
    {
      id: 'sonnerieBridge', nameKo: '소네리 브릿지',
      description: '타격 배럴에서 올라온 대기어 아버를 구멍으로 잡고 중간 휠의 축을 세우는 브릿지다. 타격 브릿지 위에 필러 넷을 세워 얹었고, 투르비용 아래로 뻗은 팔에 이륜 둘이 선다.',
      // 나사 자리는 바로 위 대기어(이끝이 배럴 축에서 7.5) 밖이다(Q8h).
      ...slab('sonnerieBridge'), explode: [-20, -8, 0], side: 1,
      bores: [[P_STRIKING_BARREL.x, P_STRIKING_BARREL.y, 0.8 * ARBOR_BODY_RATIO + 0.03]],
      screws: [[-31.9, -5.1], [-15.2, -4.6], [-17, -19.9], [-25.2, -19.6]],
      standoff: BRIDGE_FACES.strikingBridge[1],
      outline: [
        [-33.5, -5.4], [-32.4, -3.5], [-30, -4], [-24.5, -7.8], [-19.5, -8.6], [-16.8, -6.6], [-16.6, -3.6], [-14.6, -3],
        [-13.6, -4.8], [-13.2, -9], [-12.8, -12.4], [-15, -15.2], [-14.6, -18.6], [-12.6, -21.2], [-10.2, -22.6], [-8.6, -24.2],
        [-6.2, -26.6], [-3.6, -27.9], [-2.1, -28.5], [-1.9, -29.4], [-3.2, -30.1], [-5.2, -29.8], [-8.4, -28], [-11, -25.2], [-13.4, -24.2],
        [-16, -22.6], [-18.2, -21.4],
        [-18.8, -18.6], [-18.4, -14.4], [-21.4, -12.6], [-23.6, -15], [-23.6, -19.4], [-25, -21.2], [-26.9, -20.2],
        [-26.8, -16], [-26.6, -12], [-30, -7.6], [-32.4, -6.8],
      ],
    },
    {
      id: 'keylessBridge', nameKo: '키리스 브릿지',
      description: '시각 조정 중간 휠과 크라운 위치 레버, 세팅 레버의 축을 매다는 브릿지다. 스템 앞쪽에서 앞 플레이트에 필러 셋으로 걸린다.',
      // 세팅 휠 1의 긴 아버도 이 브릿지의 구멍이 잡는다(Q8h).
      ...slab('keylessBridge'), explode: [0, 16, 8], side: -1,
      bores: [[KEYLESS_POS.settingWheel1.x, KEYLESS_POS.settingWheel1.y, ARBOR_BODY_RATIO + 0.03]],
      screws: [[-10.7, 31.4], [14, 30], [0.6, 34.2]],
      standoff: FRONT_PLATE_INNER_Z,
      outline: [
        [-12.4, 31.2], [-11.4, 33], [-9, 32.4], [-7, 31], [-5, 29.6], [-4, 30.2], [-3.95, 31.8], [-2.9, 32.4], [-2, 32.9], [-2, 34], [-0.4, 35.6], [2.4, 35.8],
        [3.7, 36.7], [5.3, 36.8], [6, 35.6], [6.8, 33.6], [9, 32], [13.8, 32.2], [15.6, 31], [15, 28.4], [11.6, 28.2], [6, 28], [2.6, 24], [0, 23.2],
        [-2.6, 24], [-6.4, 27.4], [-10, 29.2],
      ],
    },
    {
      id: 'sonnerieLeverBridge', nameKo: '거버너 브릿지',
      description: '플라이 구동 휠 둘레를 따라 휜 띠 모양 브릿지다. 타격 속도를 잡는 거버너의 축이 윗면에 선다.',
      // 플라이 구동 휠(이끝이 축에서 7.4)과 플라이 피니언을 비켜 안쪽 변을 그 축에서 9.2 밖에 둔다(Q8h).
      ...slab('sonnerieLeverBridge'), explode: [-24, -10, 14], side: -1,
      screws: [[-32, -8], [-20, -1.5], [-9.1, -13.6]],
      standoff: BRIDGE_FACES.sonnerieTopBridge[0],
      outline: [
        [-33.9, -8.6], [-31.9, -5.5], [-29.3, -2.9], [-25.8, -1.7], [-21.7, -0.2], [-19.4, -0.3], [-17.2, -2], [-14.8, -4.5],
        [-12.8, -7], [-10, -8.7], [-9.1, -11], [-7.8, -13.2], [-8.6, -15], [-10.7, -14.2], [-13.6, -13.1], [-14, -10.7],
        [-15.9, -6.9], [-18.9, -4.6], [-23, -3.8], [-27.6, -5], [-30.4, -7.6], [-31.4, -9.6],
      ],
    },
    {
      id: 'repeaterPlate', nameKo: '리피터 플레이트',
      description: '리피터의 스네일·랙·팔레트가 올라앉는 판이다. 휠이 도는 고정 축과 레버 피벗 기둥이 모두 이 판에 박혀 있고, 앞 플레이트에 필러 다섯으로 매달린다.',
      // 투르비용 브릿지 바로 위에 놓이므로 그 보석·나사 머리·필러가 솟은 자리를 구멍으로 비운다(Q8h).
      // 왼쪽 위 귀는 초침 피니언 축의 아래 구멍이 설 살이다(Q9d).
      ...slab('repeaterPlate'), explode: [14, -16, 16], side: 1,
      bores: [
        shaftBore(SECONDS_ARBOR), shaftBore(HAND_SHAFTS.alarmReserve), shaftBore(HAND_SHAFTS.alarmOn),
        ...[STRIKE_POS.drum, STRIKE_POS.hour, STRIKE_POS.quarter, STRIKE_POS.minute].map(strikeBore), RELEASE_BORE, CALL_BORE,
        [KEYLESS_POS.alarmWindingWheel.x, KEYLESS_POS.alarmWindingWheel.y, ALARM_PIPE_BORE],
      ],
      holes: [
        [P_FOURTH.x, P_FOURTH.y, 1.75], [P_TOURBILLON.x, P_TOURBILLON.y, 1.1], [-2.36, -20, 0.92], [2.36, -20, 0.92], [11.5, -15.8, 0.8],
      ],
      screws: [[30.9, -2.5], [-6, -32], [19.5, -26.9], [6.3, -32.5], [-3.4, -11.4]],
      standoff: FRONT_PLATE_INNER_Z,
      outline: [
        [-3.2, -13.4], [-4.2, -12.4], [-4.6, -11.4], [-4.2, -10.4], [-3.4, -9.9], [-2.6, -8.7], [-1.2, -8.3], [0.2, -8.4], [4, -6], [9, -5], [14, -5.6], [18.6, -5.4], [24, -4.6], [29.4, -0.6],
        [32.4, -1.4], [32.6, -5], [31, -13.4], [29, -16.2], [24.6, -19.6], [24.2, -21.4], [24, -22.9], [22.9, -23.7], [22.4, -25.4], [23.2, -25.75],
        [24.1, -26.2], [24.3, -27], [23.9, -27.8], [23.1, -28.1], [21.6, -28], [17.4, -31.9], [9, -34.2], [5, -33.7], [1.4, -32.8], [-3.6, -32.8], [-6, -33.5], [-7.6, -32.2], [-6.6, -30],
        [-4.6, -26], [-4, -20],
      ],
    },
    {
      id: 'hammerBridge', nameKo: '해머 브릿지',
      description: '해머 다섯의 세로 아버 위쪽을 한꺼번에 잡고, 시·쿼터·분 타격 축의 아래 끝을 보석으로 받치는 브릿지다. 알람 해머의 위쪽과 알람 공의 뿌리도 밑면에서 잡는다. 리피터 플레이트 밑면에 필러 셋으로 매달린다.',
      // 핸드 웍스의 관통축 둘((19.7, −19.4)·(21, −23.7))과 앞 플레이트 필러를 비켜 그린다.
      ...slab('hammerBridge'), explode: [12, -20, 4], side: -1,
      bores: [...[HAMMER_POS[0], HAMMER_POS[1], HAMMER_POS[3]].map(strikeBore), CALL_BORE],
      screws: [[8.7, -23.7], [25, -17.2], [23.1, -26.7]],
      standoff: BRIDGE_FACES.repeaterPlate[0],
      outline: [
        [7.3, -23.6], [8.2, -22.5], [10.6, -22], [12.6, -20.6], [13.4, -19.6], [15.4, -19.3], [16.7, -20], [18.2, -20.3], [20.2, -20.6],
        [21.4, -19.4], [22.8, -17.6], [23.8, -16.2], [25.2, -15.8], [26.3, -17], [25.9, -18.3], [24.4, -19], [22.8, -20.6], [21.4, -22],
        [20.1, -22.8], [19.7, -23.7], [20, -24.5], [21, -24.7], [22, -25.4], [23, -25.65], [24.2, -26.2], [24.4, -27.2], [23.3, -27.9], [21.6, -27.5], [19.9, -28.2],
        [18.4, -29.4], [17.9, -30.8], [16.6, -31.5], [15.2, -31.2], [14.2, -31.4], [13.7, -32.1], [12.9, -32.35], [12.2, -32.05], [12.05, -31.3],
        [12.1, -30.3], [11.5, -29.5], [9.1, -30.35], [7.9, -27.4], [7.3, -25.2],
      ],
    },
    {
      id: 'sonnerieTopBridge', nameKo: '소네리 앞 브릿지',
      description: '플라이의 고정 축이 매달리고 모드 피니언의 아버가 도는 브릿지다. 월 점퍼의 피벗도 여기에 걸린다.',
      ...slab('sonnerieTopBridge'), explode: [-20, -12, 24], side: -1,
      bores: [[SON_POS.modePinion.x, SON_POS.modePinion.y, SON_JEWEL_RADIUS * ARBOR_BODY_RATIO + 0.03]],
      screws: [[-31.2, -6.2], [-11.3, -28.9], [-19.4, -23.6], [-18, -3.6], [-9.4, -15.6]],
      standoff: FRONT_PLATE_INNER_Z,
      outline: [
        [-32, -10], [-33.6, -8], [-32.6, -5], [-30, -3.4], [-27.4, -4.4], [-24.6, -3.4], [-21.4, -0.2], [-18.8, -0.4],
        [-16, -2], [-13.4, -1.9], [-11.4, -2.2], [-10.9, -4], [-10.4, -6], [-9, -8.4], [-8.6, -11.4], [-7.6, -14.6],
        [-9.2, -17.2], [-11, -19.4], [-11, -24], [-10.4, -27.4], [-9.9, -30], [-13.6, -30.6], [-15.6, -27], [-18.6, -25.4],
        [-20.9, -24.2], [-20.2, -22.8], [-18.8, -21.8], [-16.4, -20], [-15.2, -16.4], [-17.6, -12], [-21, -14.8], [-24, -15.2], [-25.4, -12.6],
        [-24.4, -9.4], [-27.6, -9.8],
      ],
    },
    {
      id: ASTRO_BRIDGE_ID, nameKo: '천문 브릿지',
      description: '뒷면 천문 층(슬라이스 5장) 밑을 덮어 천문 축 10개와 문 전달 아버의 다이얼 쪽 피벗을 보석으로 받치는 브릿지다. 위 피벗은 뒤 플레이트에 박혀 있다. 기어가 비는 다섯 자리에 필러를 세워 뒤 플레이트에 나사로 매단다.',
      // 윗면 −15.55(슬라이스 4 밑면 −15.52 아래), 바깥 면 −16.23 — 그 아래로 보석·나사 머리와 핸드 웍스 휠 층(−16.6 ~ −17.5)이 들어간다.
      // 분해 뷰에서 천문 휠·캠(−20 ~ −28)보다 멀리, 뒤 다이얼(−32)보다 덜 빠져 둘 사이에 선다.
      z: ASTRO_BRIDGE_Z, thickness: ASTRO_BRIDGE_THICKNESS, explode: [0, 6, -30], side: -1,
      // 투르비용 개구부(0, −20) r 8.7에서 1 이상, 뒤 코크(y < −18)와 떨어지게 아래 가장자리를 y −9.6에서 꺾는다.
      // 나사 자리(꼭짓점을 1.25 안으로 물린 점)는 모든 천문 기어 이끝·팔로워에서 1.0 이상, 뒤 플레이트 창에서 0.9 이상 떨어진다.
      outline: [
        [-16.5, -11.2], [-6, -9.6], [6, -9.6], [10.5, -11.2], [31.5, -0.5], [31.5, 8.5], [21.5, 25.5], [-12, 30],
        [-22, 24], [-30.5, 6], [-30.5, -5], [-21, -8.5],
      ],
      screws: [0, 3, 4, 6, 7],
      standoff: -14.8,
      // 연간·항성일·항성시·24시간 감속 축과 캠 팔로워 셋의 축은 이 구멍을 지나 나와 바늘로 가는 휠을 싣는다(Q9d).
      bores: [
        ASTRO_POS.annual, ASTRO_POS.siderealDay, ASTRO_POS.siderealHour, ASTRO_POS.dayRed1,
        ASTRO_POS.equationFollower, ASTRO_POS.sunriseFollower, ASTRO_POS.sunsetFollower,
      ]
        .map(({ x, y }): [number, number, number] => [x, y, ASTRO_JEWEL_RADIUS * ARBOR_BODY_RATIO + 0.03]),
    },
    {
      id: 'handCock', nameKo: '3시 바늘 코크',
      description: '히브리 월 스타와 짝 휠 위를 건너는 작은 코크다. 3시 서브다이얼의 두 바늘 관이 도는 고정 핀이 이 위에 선다.',
      ...slab('handCock'), explode: [16, 0, 25], side: 1,
      screws: [[16.4, -4.8]],
      standoff: FRONT_PLATE_OUTER_Z,
      outline: [
        [15.64, -4.23], [15.47, -4.62], [15.48, -5.04], [15.68, -5.41], [16.01, -5.67], [16.43, -5.75], [16.84, -5.64], [17.16, -5.37],
        [20.64, -0.48], [20.78, -0.15], [20.77, 0.20], [20.61, 0.52], [20.33, 0.73], [19.98, 0.80], [19.63, 0.71], [19.36, 0.48],
      ],
    },
  ];
  /** 브릿지 bridgeId의 자유면에 박는 반지름 r짜리 보석의 중심 z. */
  const seat = (bridgeId: string, r: number): number => {
    const def = bridgeDefs.find((d) => d.id === bridgeId)!;
    return jewelSeatZ(bridgeFace(def), def.side, r);
  };

  // ── 2. 트윈 무브먼트 배럴 + 타격/알람 배럴 ────────────────────────────
  // arborTop은 아버 위 끝의 z(무브먼트 좌표)다. 트윈 배럴은 피벗이 꽂히는 보석 스펙(4-b)과 같은 값을 준다.
  const makeBarrel = (
    id: string, outerRadius: number, height: number, pos: THREE.Vector2, z: number, arborTop: number,
    spring: Pick<BarrelParams, 'stripThickness' | 'turns' | 'output'>,
  ): BarrelAssembly => {
    const b = createBarrel({
      outerRadius, height, ...spring, arborTop: arborTop - z,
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

  // 트윈 배럴의 보석은 샤통 윗면이 배럴 브릿지 윗면보다 0.2 낮게 깊이 묻는다 — 브릿지 위로는 앞쪽 타격 층의 휠과
  // PR 차동(밑면 z 9.64)이 지나가 솟을 자리가 없다(샤통 나사도 달지 않는다).
  const barrelJewelZ = bridgeFace(bridgeDefs.find((d) => d.id === 'barrelBridge')!)
    - (CHATON_PROPORTIONS.top * BARREL_JEWEL_RADIUS + 0.2);
  const barrelA = makeBarrel('barrelA', 11, 6, P_BARREL_A, 4, barrelJewelZ, MOVEMENT_SPRING);
  const barrelB = makeBarrel('barrelB', 11, 6, P_BARREL_B, 4, barrelJewelZ, MOVEMENT_SPRING);
  const strikingBarrel = makeBarrel(
    'strikingBarrel', STRIKING_BARREL_RADIUS, 4.7, P_STRIKING_BARREL, STRIKING_BARREL_Z, BARREL_JOINT_Z.striking, STRIKING_SPRING,
  );
  const alarmBarrel = makeBarrel('alarmBarrel', ALARM_BARREL_RADIUS, 3.7, P_ALARM_BARREL, ALARM_BARREL_Z, BARREL_JOINT_Z.alarm, ALARM_SPRING);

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
  // 층(z): 3번 휠·4번 피니언 −4.2, 센터 휠·3번 피니언 −1.7, 대기어·센터 피니언 −0.2(드럼 바닥 0.54 바로 밑),
  // 4번 휠·투르비용 피니언 4.45(케이지 앞 극 3.72 위). 4번 축만 케이지 옆을 지나 뒤에서 앞으로 올라간다.
  const TM = TRAIN_MODULE;
  const centerWheel = makeGear(30, 1.2, mats.wheel, { module: TM.center, spokes: 5, bore: centerBore, tipRound: WHEEL_TIP_ROUND });
  centerWheel.position.set(P_CENTER.x, P_CENTER.y, -1.7);
  const centerPinion = makeGear(10, 1.6, mats.pinion, { module: TM.barrel, bore: centerBore });
  centerPinion.position.set(P_CENTER.x, P_CENTER.y, -0.2);

  const thirdPinion = makeGear(6, 1.5, mats.pinion, { module: TM.center, bore: trainBore });
  thirdPinion.position.set(P_THIRD.x, P_THIRD.y, -1.75);
  const thirdWheel = makeGear(28, 1, mats.wheel, { module: TM.third, spokes: 4, bore: trainBore, tipRound: WHEEL_TIP_ROUND });
  thirdWheel.position.set(P_THIRD.x, P_THIRD.y, -4.2);

  const fourthPinion = makeGear(7, 1.4, mats.pinion, { module: TM.third, bore: trainBore });
  fourthPinion.position.set(P_FOURTH.x, P_FOURTH.y, -4.2);
  const fourthWheel = makeGear(24, 0.8, mats.wheel, { module: TM.fourth, spokes: 6, bore: trainBore, tipRound: WHEEL_TIP_ROUND });
  fourthWheel.position.set(P_FOURTH.x, P_FOURTH.y, 4.45);

  // 투르비용 피니언은 케이지 앞 극 바로 위, 4번 휠 평면에서 물린다. 케이지 앞 극에 꽂힌 축에 끼워져 케이지와 한 몸으로 돈다.
  const tourbillonPinion = makeGear(8, 1, mats.pinion, {
    module: TM.fourth, bore: arborBore({ arborRadius: TOURBILLON_ARBOR_RADIUS }),
  });
  tourbillonPinion.position.set(P_TOURBILLON.x, P_TOURBILLON.y, 4.45);

  // 배럴 휠은 레지스트리 아버가 아니라 배럴 자체의 아버 몸통에 끼운다.
  const barrelBore = barrelA.arborRadius + ARBOR_FIT_CLEARANCE;
  const barrelWheelA = makeGear(26, 1.4, mats.wheel, { module: TM.barrel, spokes: 6, bore: barrelBore });
  barrelWheelA.position.set(P_BARREL_A.x, P_BARREL_A.y, -0.2);
  const barrelWheelB = makeGear(26, 1.4, mats.wheel, { module: TM.barrel, spokes: 6, bore: barrelBore });
  barrelWheelB.position.set(P_BARREL_B.x, P_BARREL_B.y, -0.2);

  group.add(centerWheel, centerPinion, thirdPinion, thirdWheel, fourthPinion, fourthWheel,
    tourbillonPinion, barrelWheelA, barrelWheelB);

  train.push(
    { id: 'barrelWheelA', mesh: barrelWheelA, teeth: 26, driverId: null, coaxial: false, theta: 0 },
    { id: 'centerPinion', mesh: centerPinion, teeth: 10, driverId: 'barrelWheelA', coaxial: false, theta: angleBetween(P_BARREL_A, P_CENTER) },
    { id: 'centerWheel', mesh: centerWheel, teeth: 30, driverId: 'centerPinion', coaxial: true, theta: 0 },
    // 두 배럴이 센터 피니언을 양쪽에서 함께 민다. 그래프에서는 물림이 정한 각을 따른다.
    { id: 'barrelWheelB', mesh: barrelWheelB, teeth: 26, driverId: 'centerPinion', coaxial: false, theta: angleBetween(P_CENTER, P_BARREL_B) },
    { id: 'thirdPinion', mesh: thirdPinion, teeth: 6, driverId: 'centerWheel', coaxial: false, theta: angleBetween(P_CENTER, P_THIRD) },
    { id: 'thirdWheel', mesh: thirdWheel, teeth: 28, driverId: 'thirdPinion', coaxial: true, theta: 0 },
    { id: 'fourthPinion', mesh: fourthPinion, teeth: 7, driverId: 'thirdWheel', coaxial: false, theta: angleBetween(P_THIRD, P_FOURTH) },
    { id: 'fourthWheel', mesh: fourthWheel, teeth: 24, driverId: 'fourthPinion', coaxial: true, theta: 0 },
    { id: 'tourbillonPinion', mesh: tourbillonPinion, teeth: 8, driverId: 'fourthWheel', coaxial: false, theta: angleBetween(P_FOURTH, P_TOURBILLON) },
  );

  add('centerWheel', centerWheel, '센터 휠',
    '1시간에 정확히 한 바퀴 도는 기준 기어다. 트윈 배럴의 토크를 3번 휠로 넘기고 센터 아버를 마찰로 물어, 시각을 맞출 때는 아버만 미끄러진다.', [0, 0, 8], 'A');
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
    '3번 휠에 맞물리는 7날 피니언이다. 다시 4배 증속된다.', [14, -17, -6], 'A');
  add('fourthWheel', fourthWheel, '4번 휠',
    '4번 피니언과 동축인 24날 휠이다. 긴 아버로 투르비용 케이지 앞까지 올라와 시간당 20회전하며 투르비용 피니언을 돌린다.', [16, -14, 12], 'A');
  add('tourbillonPinion', tourbillonPinion, '투르비용 피니언',
    '트레인 마지막 8날 피니언이다. 정확히 1분에 한 바퀴 돌고, 바깥 케이지의 앞쪽 극에 꽂힌 축에 끼워져 케이지를 함께 돌린다.', [0, -24, 14], 'A');

  // ── 4. 브릿지 5개 ─────────────────────────────────────────────────────
  const bridgeMeshes: THREE.Mesh[] = [];
  for (const def of bridgeDefs) {
    const mesh = new THREE.Mesh(undefined, mats.bridge);
    mesh.position.z = def.z;
    group.add(mesh);
    bridgeMeshes.push(mesh);
    add(def.id, mesh, def.nameKo, def.description, def.explode, 'base');
    // 브릿지 고정 나사와 필러: 필러는 standoff 판에서 브릿지의 가까운 면까지 서고, 나사는 반대쪽 면에서 필러 속으로 박힌다.
    if (def.standoff === undefined) continue;
    const toward = def.standoff > def.z ? 1 : -1;
    const face = bridgeFaceOffset(def.thickness);
    for (const s of def.screws) {
      const [x, y] = typeof s === 'number' ? insetVertex(def.outline, s, BRIDGE_SCREW_CLEARANCE).toArray() : s;
      hardware.add(
        {
          kind: 'screw', owner: def.id, size: 2 * face > THICK_BRIDGE ? 'thickBridge' : 'bridge',
          x, y, z: def.z - toward * face, back: toward > 0, sunk: true,
        },
        { kind: 'pillar', owner: def.id, x, y, zTop: def.standoff, zBottom: def.z + toward * face, r: BRIDGE_STANDOFF_RADIUS },
      );
    }
  }

  // ── 4-b. 트레인·배럴 회전축 하드웨어 ───────────────────────────────────
  const rearCockDef = bridgeDefs.find((d) => d.id === 'tourbillonRearCock')!;
  // 브릿지에 박히는 보석은 그 브릿지 자유면에 샤통 가장자리가 오도록 묻고, 그 브릿지에 박힌 것으로 둔다(mount).
  // 보석이 앉는 카운터보어와 피벗 구멍은 브릿지 형상을 만들 때 이 mount에서 유도해 판다.
  hardware.add(
    // 센터·3번·4번 아버: 아래 끝은 트레인 브릿지에, 위 끝은 3번이 센터 휠 브릿지에, 4번이 투르비용 브릿지에 박힌다.
    // 센터 아버는 센터 휠 브릿지·배럴 브릿지·앞 플레이트의 센터 튜브를 지나 다이얼 밑까지 올라가는 한 축이다.
    // 센터 휠의 회전이 이 축으로 리피터 구동 휠과 캐논 피니언(→ 분침·시침)에 그대로 전해진다.
    {
      kind: 'arbor', owner: 'centerWheel', x: P_CENTER.x, y: P_CENTER.y,
      zTop: MOTION_WORKS_Z_BAND.top, zBottom: seat('trainBridge', CENTER_JEWEL_RADIUS),
      r: CENTER_JEWEL_RADIUS, arborRadius: CENTER_ARBOR_RADIUS, top: 'plain', bottom: { mount: 'trainBridge' },
    },
    {
      kind: 'arbor', owner: 'thirdWheel', x: P_THIRD.x, y: P_THIRD.y,
      zTop: seat('centerBridge', TRAIN_JEWEL_RADIUS), zBottom: seat('trainBridge', TRAIN_JEWEL_RADIUS),
      r: TRAIN_JEWEL_RADIUS, top: { mount: 'centerBridge' }, bottom: { mount: 'trainBridge' },
    },
    {
      kind: 'arbor', owner: 'fourthWheel', x: P_FOURTH.x, y: P_FOURTH.y,
      zTop: seat('tourbillonCock', TRAIN_JEWEL_RADIUS), zBottom: seat('trainBridge', TRAIN_JEWEL_RADIUS),
      r: TRAIN_JEWEL_RADIUS, top: { mount: 'tourbillonCock' }, bottom: { mount: 'trainBridge' },
    },
    // 배럴 아버의 아래쪽 연장: 드럼 밑으로 내려가 크로노그래프 브릿지 윗면의 보석에 선다(Q8h). 위 끝은 배럴 아버에 물려 보석이 없다.
    // 연장에는 라체 휠(keyless)이 끼워져 와인딩이 그대로 배럴 아버로 간다.
    ...([['barrelA', P_BARREL_A], ['barrelB', P_BARREL_B]] as const).map(([owner, p]): HardwareSpec => ({
      kind: 'arbor', owner, x: p.x, y: p.y,
      zTop: BARREL_ARBOR_FOOT_Z, zBottom: seat('chronoBridge', 1.0), r: 1.0, top: 'plain', bottom: { mount: 'chronoBridge' },
    })),
    // 배럴은 자체 아버가 있어 브릿지 쪽 보석만 놓는다(브릿지 구멍 자리).
    {
      kind: 'jewel', owner: 'barrelA', x: P_BARREL_A.x, y: P_BARREL_A.y,
      z: barrelJewelZ, r: BARREL_JEWEL_RADIUS, mount: 'barrelBridge', chatonScrews: false,
    },
    {
      kind: 'jewel', owner: 'barrelB', x: P_BARREL_B.x, y: P_BARREL_B.y,
      z: barrelJewelZ, r: BARREL_JEWEL_RADIUS, mount: 'barrelBridge', chatonScrews: false,
    },
    // 투르비용 축: 바깥 케이지 양 극의 구멍에 꽂힌 짧은 축 둘이다(케이지 쪽 끝은 크로스 허브에 꽂혀 보석이 없다).
    // 뒤쪽 축은 뒤 플레이트 창을 가로지르는 뒤 코크의 보석에, 앞쪽 축은 투르비용 피니언과 고정 휠 허브의 구멍을 지나
    // 투르비용 브릿지의 보석에 앉는다.
    {
      kind: 'arbor', owner: 'tourbillon', x: P_TOURBILLON.x, y: P_TOURBILLON.y,
      zTop: TOURBILLON_DIMENSIONS.centerZ - TOURBILLON_SCALE * TOURBILLON_DIMENSIONS.crossInner + 0.05,
      zBottom: seat('tourbillonRearCock', TOURBILLON_COCK_JEWEL_RADIUS),
      r: TOURBILLON_COCK_JEWEL_RADIUS, arborRadius: TOURBILLON_ARBOR_RADIUS,
      top: false, bottom: { mount: 'tourbillonRearCock' },
    },
    {
      kind: 'arbor', owner: 'tourbillonPinion', x: P_TOURBILLON.x, y: P_TOURBILLON.y,
      zTop: seat('tourbillonCock', TOURBILLON_COCK_JEWEL_RADIUS),
      zBottom: TOURBILLON_DIMENSIONS.centerZ + TOURBILLON_SCALE * TOURBILLON_DIMENSIONS.crossInner - 0.05,
      r: TOURBILLON_COCK_JEWEL_RADIUS, arborRadius: TOURBILLON_ARBOR_RADIUS,
      top: { mount: 'tourbillonCock' }, bottom: false,
    },
    // 뒤 코크의 발 나사: 자유면(뒤 다이얼 쪽)에서 코크를 지나 뒤 플레이트에 박힌다.
    ...[-1, 1].map((sign): ScrewSpec => ({
      kind: 'screw', owner: 'tourbillonRearCock', size: 'bridge',
      x: P_TOURBILLON.x + sign * REAR_COCK.reach, y: P_TOURBILLON.y, z: bridgeFace(rearCockDef), back: true, sunk: true,
    })),
  );

  // ── 5. 캘린더 휠 3개 + 문페이즈 디스크 ────────────────────────────────
  // 요일·월·히브리 캘린더 휠은 스타의 걸음을 바늘까지 나르는 기어 열(핸드 웍스)의 첫 휠이다(Q9d). 요일·월 휠은 스타 층
  // 밑에서, 히브리 휠은 다이얼 밑에서 다음 휠과 물린다.
  const displayBore = arborBore({ r: DISPLAY_JEWEL_RADIUS });
  const dayWheel = new THREE.Mesh(handWheelGeometry(27, displayBore), mats.wheel);
  dayWheel.position.set(CAL_POS.dayStar.x, CAL_POS.dayStar.y, 10.3);
  const monthWheel = new THREE.Mesh(handWheelGeometry(18, displayBore), mats.wheel);
  monthWheel.position.set(CAL_POS.monthStar.x, CAL_POS.monthStar.y, 10.7);
  const hebrewWheel = new THREE.Mesh(handWheelGeometry(53, displayBore), mats.wheel);
  hebrewWheel.position.set(HEB_AXIS.date[0], HEB_AXIS.date[1], 17.37);
  group.add(dayWheel, monthWheel, hebrewWheel);

  add('dayWheel', dayWheel, '요일 휠',
    '7치 요일 스타와 동축인 27날 휠이다. 날짜 핑거가 자정에 미는 하루 한 칸을 기어 열로 넘겨 뒷면 요일 바늘을 돌린다.', [-6, 14, 32], 'B');
  add('monthWheel', monthWheel, '월 휠',
    '12스텝 월 스타와 동축인 18날 휠이다. 뒷면 월 바늘로 가는 기어 열을 돌리고, 같은 아버에 열두 달 캠이 붙어 있다.', [-20, 8, 32], 'B');
  add('hebrewWheel', hebrewWheel, '히브리 캘린더 휠',
    '히브리 날짜 스타의 아버 끝에 박혀 유대력 월 길이(29/30일)에 맞춰 도는 53날 휠이다. 6시 히브리 날짜 바늘로 가는 기어 열을 돌린다.', [20, 8, 32], 'C');
  // 표시 휠 아버: 아래 끝은 배럴 브릿지 윗면에 박힌다. 같은 축의 스타(요일·월은 퍼페추얼 캘린더, 히브리 휠은 앞 플레이트를
  // 지나 히브리 날짜 스타)와 아버 하나로 합쳐진다.
  for (const [owner, wheel, zTop] of [
    ['dayWheel', dayWheel, FRONT_PLATE_INNER_Z - 0.4], ['monthWheel', monthWheel, FRONT_PLATE_INNER_Z - 0.4],
    ['hebrewWheel', hebrewWheel, FRONT_PLATE_OUTER_Z],
  ] as const) {
    hardware.add({
      kind: 'arbor', owner, x: wheel.position.x, y: wheel.position.y,
      zTop, zBottom: seat('barrelBridge', DISPLAY_JEWEL_RADIUS), r: DISPLAY_JEWEL_RADIUS, bottom: { mount: 'barrelBridge' },
    });
  }

  // 문페이즈 디스크: 앞 다이얼 판 밑면 오목 자리(12시 서브다이얼 밑)에 들어앉아 서브다이얼 바닥의 관통 창 2개로만
  // 보인다(창 너머에 다른 기어가 없다). 원판·달의 z는 다이얼 로컬이라 그룹을 다이얼 두께 중심에 놓는다.
  // 12시에 겹친 바늘 관 중 맨 바깥 관(핸드 웍스)이 디스크를 돌린다.
  const moonDisc = createMoonDisc(mats.bluedSteel, mats.polishedGold, MOON_DISC_BORE);
  moonDisc.position.set(MOON_DISC.x, MOON_DISC.y, DIAL_Z);
  group.add(moonDisc);
  // 분해하면 무브먼트 앞 부품(최대 z 47.1)과 다이얼 판(48.65~) 사이로 나온다.
  add('moonDisc', moonDisc, '문페이즈 디스크',
    '앞 다이얼 판 밑면 오목 자리에 들어앉은 두께 0.14mm 블루 스틸 원판이다. 180° 간격으로 박은 금 달 2개가 12시 서브다이얼의 관통 창 2개로 보이고, 삭망월 29.53일에 반 바퀴를 돌아 한 주기를 만든다.',
    [0, 0, 31], 'D');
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
    '투르비용 브릿지 밑면에 매달려 돌지 않는 32날 크라운 휠이다. 바깥 케이지가 돌면 중간 케이지의 16날 피니언이 이 위를 굴러 중간 케이지를 30초에 한 바퀴 돌린다(30초는 가정값).',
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
  // 고정 크라운 휠의 허브는 브릿지 자유면에서 조이는 나사 둘로 브릿지 밑면에 매단다.
  hardware.add(...FIXED_WHEEL_SCREWS.map(([x, y]): ScrewSpec => ({
    kind: 'screw', owner: 'tourbillonCock', size: 'bridge',
    x: P_TOURBILLON.x + x * TOURBILLON_SCALE, y: P_TOURBILLON.y + y * TOURBILLON_SCALE,
    z: bridgeFace(cockDef), sunk: true,
  })));

  // ── 7. 차임 공 5개 + 해머 5개 ─────────────────────────────────────────
  // 공 블록 밑면이 뒤 플레이트 안쪽 면에 앉는다. 바깥 공일수록 높은 계단이다(createGongs).
  // 가장 안쪽 공 4번은 233°(타격 배럴 밑)에서 끝난다 — 끝까지 두르면 투르비용 뒤 개구부(270°) 안을 지난다.
  const backPlateFace = backPlate.position.z + 1.6 / 2;
  const gongSet = createGongs(5, 33, mats.gong, quality.gongSegments, [0.89, 0.89, 0.89, 0.89, 0.754]);
  gongSet.group.position.z = backPlateFace - gongSet.blockBottom;
  group.add(gongSet.group);
  add('gongs', gongSet.group, '차임 공 5개',
    '무브먼트 둘레를 도는 원형 공 5개다. 웨스트민스터 차임의 5음을 낸다.', [0, 0, -32], 'G');
  // 공 블록(힐) 고정 나사 2개: 블록 바깥쪽 귀 윗면에서 블록을 지나 뒤 플레이트에 박힌다.
  hardware.add(...gongSet.blockScrews.map((p): ScrewSpec => (
    { kind: 'screw', owner: 'gongs', size: 'gongBlock', x: p.x, y: p.y, z: p.z + gongSet.group.position.z }
  )));

  // 해머 i가 공 i를 친다. 세로 아버에서 뻗은 팔이 제 공의 높이에 누워 와이어를 안쪽에서 바깥으로 때린다.
  const hammerWorks = buildHammers(mats, gongSet.radii.map((radius, i) => (
    { radius, z: gongSet.group.position.z + gongSet.gongs[i].position.z, wire: gongSet.wireRadius }
  )));
  group.add(hammerWorks.group);
  parts.push(...hammerWorks.parts);
  hardware.add(...hammerWorks.hardware);

  // ── 8. 컬럼 휠 3개 ────────────────────────────────────────────────────
  const columnPositions: Array<[number, number]> = [[-14, 24], [0, 30], [14, 24]];
  const columnNames = ['시작/정지 컬럼 휠', '스플릿 컬럼 휠', '귀령 컬럼 휠'];
  const columnDescs = [
    '크로노그래프 시작·정지를 분배하는 4열 컬럼 휠이다. 크라운 푸셔를 누를 때마다 갈고리가 래칫을 한 칸(30°)씩 당기고, 세 칸 가운데 작동 중인 칸에서만 기둥이 레버 밑에 온다. 밑에 매단 휠이 앞면의 상태 디스크를 함께 돌린다.',
    '라트라팡트(스플릿) 바늘 고정·해제를 담당하는 6열 컬럼 휠이다. 11시 푸셔를 누를 때마다 폴이 한 칸(30°)씩 밀어 기둥과 골이 번갈아 온다.',
    '크로노그래프 귀령(리셋)을 담당하는 4열 컬럼 휠이다. 시작/정지 휠과 늘 함께 한 칸씩 돌고, 세 칸 가운데 0점인 칸에서만 골이 와서 해머를 하트캠에 떨어뜨려 붙들어 둔다.',
  ];
  const columnWheels: THREE.Group[] = [];
  columnPositions.forEach(([x, y], i) => {
    const cw = createColumnWheel(
      COLUMN_WHEEL_RADIUS, COLUMNS[i].pillars, mats.polishedSteel, arborBore({ r: COLUMN_JEWEL_RADIUS }), COLUMN_WHEEL_SHAPES[i],
    );
    cw.position.set(x, y, -8.5);
    group.add(cw);
    columnWheels.push(cw);
    add(`columnWheel${i}`, cw, columnNames[i], columnDescs[i], [x * 0.4, y * 0.4, -24], 'F');
    // 컬럼 휠 축: 크로노그래프 브릿지 밑면에 압입한 스터드가 휠 밑동에 파인 자리까지 내려오고, 밑에서 숄더 나사가
    // 스터드에 박혀 휠을 받친다(휠은 이 나사의 어깨 위에서 돈다).
    hardware.add(
      ...studAxles(
        { [`columnWheel${i}`]: { x, y } }, BRIDGE_FACES.chronoBridge[0], -8.5 + columnWheelSeatFloor(COLUMN_WHEEL_RADIUS),
        COLUMN_JEWEL_RADIUS * ARBOR_BODY_RATIO, false,
      ),
      { kind: 'screw', owner: `columnWheel${i}`, size: 'pivot', x, y, z: -8.5, back: true },
    );
  });

  // ── 8-b. 모션 웍스 (앞 플레이트와 앞 다이얼 사이의 다이얼 쪽 층) ───────
  const motionWorks = buildMotionWorks(mats);
  group.add(motionWorks.group);
  parts.push(...motionWorks.parts);
  hardware.add(...motionWorks.hardware);

  // ── 8-c. 키리스 웍스 + 라체·클릭 ──────────────────────────────────────
  // 클릭은 각 배럴의 래칫 휠(24날)과 같은 평면에 놓이고, 드럼 밖에 선 피벗에서 접선 방향으로 뻗어 톱니를 문다.
  // bearing은 피벗이 그 배럴 위의 브릿지(배럴·타격·알람 브릿지) 살 밑에 오는 방위로 골랐다.
  const clickBarrels: BarrelAssembly[] = [barrelA, barrelB, strikingBarrel, alarmBarrel];
  const clickSpecs: ClickSpec[] = [
    {
      id: 'clickBarrelA', nameKo: '배럴 1 클릭',
      description: '무브먼트 배럴 1의 래칫 톱니를 무는 클릭(폴)이다. 감을 때만 톱니를 타 넘고 반대로는 걸려 태엽이 풀리지 않는다.',
      center: P_BARREL_A, radius: 6.05, z: barrelA.ratchet.position.z + 4, teeth: RATCHET_TEETH,
      bearing: 1.31, face: BRIDGE_FACES.barrelBridge[0], groupId: 'I',
    },
    {
      id: 'clickBarrelB', nameKo: '배럴 2 클릭',
      description: '무브먼트 배럴 2의 래칫을 무는 클릭이다. 라체 휠과 같은 아버 위에서 역회전을 막는다.',
      center: P_BARREL_B, radius: 6.05, z: barrelB.ratchet.position.z + 4, teeth: RATCHET_TEETH,
      bearing: 1.75, face: BRIDGE_FACES.barrelBridge[0], groupId: 'I',
    },
    {
      id: 'clickStriking', nameKo: '타격 배럴 클릭',
      description: '타격 배럴의 래칫을 무는 클릭이다. 차임 동력이 역류하지 않게 잡는다.',
      center: P_STRIKING_BARREL, radius: 4.95, z: strikingBarrel.ratchet.position.z + STRIKING_BARREL_Z, teeth: RATCHET_TEETH,
      bearing: 4.36, face: BRIDGE_FACES.strikingBridge[0], groupId: 'G',
    },
    {
      id: 'clickAlarm', nameKo: '알람 배럴 클릭',
      description: '알람 배럴의 래칫을 무는 클릭이다. 알람 배럴은 4시의 알람 크라운으로 따로 감지만 클릭 기구는 같다.',
      center: P_ALARM_BARREL, radius: 3.85, z: alarmBarrel.ratchet.position.z + ALARM_BARREL_Z, teeth: RATCHET_TEETH,
      bearing: 3.55, face: BRIDGE_FACES.alarmBridge[0], groupId: 'H',
    },
  ];
  const ratchetTop = (b: BarrelAssembly): number => {
    b.ratchet.updateWorldMatrix(true, false);
    return new THREE.Box3().setFromObject(b.ratchet, true).max.z;
  };
  const keyless = buildKeylessWorks(mats, clickSpecs, { striking: ratchetTop(strikingBarrel), alarm: ratchetTop(alarmBarrel) });
  group.add(keyless.group);
  parts.push(...keyless.parts);
  hardware.add(...keyless.hardware);
  for (const { parent, specs } of keyless.ratchetScrews) hardware.localSet(parent).add(...specs);

  // ── 8-d. 퍼페추얼 캘린더 기구 (앞 플레이트와 캘린더 디스크 사이 z 11.7~13.2 층) ──
  const perpetualCalendar = buildPerpetualCalendar(mats);
  group.add(perpetualCalendar.group);
  parts.push(...perpetualCalendar.parts);
  hardware.add(...perpetualCalendar.hardware);
  hardware.localSet(perpetualCalendar.satellitePost.parent).add(...perpetualCalendar.satellitePost.specs);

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

  // ── 8-h. 히브리력 기구 (앞 플레이트와 앞 다이얼 사이 z 14.86 ~ 16.55 층) ──
  const hebrewCalendar = buildHebrewCalendar(mats);
  group.add(hebrewCalendar.group);
  parts.push(...hebrewCalendar.parts);
  hardware.add(...hebrewCalendar.hardware);

  // ── 8-i. 미닛 리피터 기구 (배럴 브릿지와 캘린더 디스크 사이 앞쪽 타격 층 z 9.9 ~ 11.48) ──
  const repeater = buildRepeater(mats);
  group.add(repeater.group);
  parts.push(...repeater.parts);
  hardware.add(...repeater.hardware);

  // ── 8-j. 그랑/쁘띠 소네리 기구 (같은 타격 층의 좌측 반원) ──
  const sonnerie = buildSonnerie(mats);
  group.add(sonnerie.group);
  parts.push(...sonnerie.parts);
  hardware.add(...sonnerie.hardware);

  // ── 8-j2. 타격 트레인 (배럴에서 투르비용 아래를 돌아 핀 드럼과 시·쿼터·분 축까지) ──
  const strikeWorks = buildStrikeWorks(mats);
  group.add(strikeWorks.group);
  parts.push(...strikeWorks.parts);
  hardware.add(...strikeWorks.hardware);
  const strikeLocks = buildStrikeLocks(mats);
  group.add(strikeLocks.group);
  parts.push(...strikeLocks.parts);
  hardware.add(...strikeLocks.hardware);
  const strikeHooks = buildStrikeHooks(mats);
  const repeaterTrigger = buildRepeaterTrigger(mats);
  const strikeSelectors = buildStrikeSelectors(mats);
  const strikeSilence = buildStrikeSilence(mats);
  for (const m of [strikeHooks, repeaterTrigger, strikeSelectors, strikeSilence]) {
    group.add(m.group);
    parts.push(...m.parts);
    hardware.add(...m.hardware);
  }

  // ── 8-k. 알람 기구 (알람 배럴(25,-8) 인근의 트레인, 해머 남쪽의 핀 드럼, 드럼에서 앞 플레이트까지 선 릴리즈 레버) ──
  const alarm = buildAlarm(mats);
  const alarmRelease = buildAlarmRelease(mats);
  const alarmDrum = buildAlarmDrum(mats);
  const alarmCall = buildAlarmCall(mats);
  const alarmHammer = buildAlarmHammer(mats, quality.gongSegments);
  const alarmSetting = buildAlarmSetting(mats);
  for (const m of [alarm, alarmRelease, alarmDrum, alarmCall, alarmHammer, alarmSetting]) {
    group.add(m.group);
    parts.push(...m.parts);
    hardware.add(...m.hardware);
  }

  // ── 8-l. 파워리저브 유성 차동 3세트 + 인카블록 2개 ──
  const powerReserve = buildPowerReserve(mats, tourbillon.incablocMount);
  group.add(powerReserve.group);
  parts.push(...powerReserve.parts);
  hardware.add(...powerReserve.hardware);
  const strikingStop = buildStrikingStop(mats, powerReserve.sets.striking.carrier);
  group.add(strikingStop.group);
  parts.push(...strikingStop.parts);
  hardware.add(...strikingStop.hardware);

  // ── 8-m. 핸드 웍스 (기구 축에서 바늘 관까지 가는 기어 열) ──────────────
  const handWorks = buildHandWorks(mats);
  group.add(handWorks.group);
  parts.push(...handWorks.parts);
  hardware.add(...handWorks.hardware);
  const yearWorks = buildYearWorks(mats);
  group.add(yearWorks.group);
  parts.push(...yearWorks.parts);
  hardware.add(...yearWorks.hardware);
  const zoneWorks = buildZoneWorks(mats);
  group.add(zoneWorks.group);
  parts.push(...zoneWorks.parts);
  hardware.add(...zoneWorks.hardware);

  // ── 9. 인스턴스 하드웨어(나사·보석·샤통·아버) ──────────────────────────
  // 스펙은 위 구역과 각 모듈에서 모았다. 인스턴스는 부품 목록이 확정되는 맨 끝에서 만든다(hardware.build).
  group.add(hardware.staticSet.group);

  // ── 10. 케이스 외장(밴드·베젤·사파이어·펜던트·크라운·보우·밴드 조작부·각인) ──
  const caseExterior = buildCaseExterior(mats);
  caseGroup.add(caseExterior.group);
  parts.push(...caseExterior.parts);

  // ── 11. 앞·뒤 다이얼(판·챕터 링·아플리케·표시 디스크·바늘 31개). 캔버스 인쇄는 브라우저에서 단다. ──
  const dials = buildDialStructures(mats);
  group.add(dials.front.group, dials.back.group);
  parts.push(...dials.parts);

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
      outline: def.outline, thickness: def.thickness, holes: def.holes?.map(([x, y, r]) => ({ x, y, r })),
      seats: [
        ...hardware.seatsOf(def.id, def.z),
        // 아버가 지나는 구멍은 자유면 가장자리를 얕게(0.15) 돌려 판다.
        ...(def.bores ?? []).map(([x, y, r]): PlateSeat => ({
          x, y, side: def.side, radius: r + 0.2, floor: def.side * (bridgeFaceOffset(def.thickness) - 0.15), holeRadius: r,
        })),
      ],
    });
  });

  return {
    group,
    caseGroup,
    parts,
    tourbillon,
    hammerWorks,
    gongs: gongSet.gongs,
    movementBarrels: [barrelA, barrelB],
    strikingBarrel,
    alarmBarrel,
    columnWheels,
    crown: caseExterior.crown,
    alarmCrown: caseExterior.alarmCrown,
    caseExterior,
    dials,
    moonDisc,
    calendarWheels: { dayWheel, monthWheel, hebrewWheel },
    train,
    motionWorks,
    perpetualCalendar,
    chronoWorks,
    astroWorks,
    equationWorks,
    hebrewCalendar,
    repeater,
    sonnerie,
    strikeWorks,
    strikeLocks, strikeHooks, repeaterTrigger, strikeSelectors, strikeSilence,
    alarm, alarmRelease, alarmDrum, alarmCall, alarmHammer, alarmSetting,
    powerReserve,
    strikingStop,
    handWorks,
    yearWorks,
    zoneWorks,
    keyless,
    clickBarrels,
    hardware,
  };
}
