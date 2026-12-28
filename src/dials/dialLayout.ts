// 앞·뒤 다이얼 배치(서브다이얼·창·피벗·바늘 스택)와 57개 표시 전수 표를 한곳에 둔 상수 모듈
import { handReach, type HandStyle } from '../geometry/hands';

/**
 * 좌표는 다이얼 로컬 mm(+Y = 12시). 뒷면은 뒤에서 본 좌표다(로컬 X가 보는 사람의 오른쪽, main 조립이 Y축 180°로
 * 뒤집어 놓는다). z는 다이얼 두께 중심이 0이다(월드 |z| = DIAL_Z + z). 근거·가정은 context-notes.md Q7 절.
 */
export const DIAL_RADIUS = 40;
export const DIAL_THICKNESS = 0.7;
/** 다이얼 두께 중심의 월드 |z|. 케이스 다이얼 자리(CASE_DIMENSIONS.dialSeatZ = 17.65)에 밑면이 앉는다. */
export const DIAL_Z = 18;
/** 다이얼 윗면(로컬 z). */
export const DIAL_TOP = DIAL_THICKNESS / 2;
/** 판 둘레·창 테두리 모따기 폭(mm). */
export const DIAL_CHAMFER = 0.07;
/** 오목 서브다이얼 깊이와 창 바닥 깊이(mm). */
export const SUBDIAL_DEPTH = 0.15;
export const WINDOW_DEPTH = 0.25;
/** 사파이어 안쪽 면의 가장 낮은 월드 z(Q6 크리스털 플랜지). 바늘은 여기서 0.1mm 아래까지만 쓴다. */
export const SAPPHIRE_INNER_Z = 20.0;
export const HAND_CEILING = SAPPHIRE_INNER_Z - DIAL_Z - 0.1;
/** 캔버스가 담는 절반 폭(mm) — 다이얼 반지름보다 살짝 크다. */
export const CANVAS_HALF = 44;

/** 바늘 관 벽 두께와, 포개진 관·바늘 보어·다이얼 구멍 사이의 반지름 틈(mm). */
const PIPE = { innermost: 0.18, wall: 0.1, gap: 0.03, handFit: 0.01, dialGap: 0.08 } as const;
/** 관 속에 서서 맨 안쪽 관의 축이 되는 고정 핀의 반지름(mm). */
export const HAND_PIN_RADIUS = PIPE.innermost - PIPE.gap;

/**
 * 한 피벗에 포갠 바늘 관. level 0이 맨 안쪽(맨 위 바늘)이고, 한 겹 바깥으로 갈 때마다 한 칸 아래 바늘·디스크를 싣는다.
 * bore는 그 관에 끼우는 바늘·디스크의 보어, dialHole은 그 관까지 지나는 다이얼 구멍의 반지름이다.
 */
export function handPipe(level: number): { inner: number; outer: number; bore: number; dialHole: number } {
  const inner = PIPE.innermost + level * (PIPE.wall + PIPE.gap);
  const outer = inner + PIPE.wall;
  return { inner, outer, bore: outer + PIPE.handFit, dialHole: outer + PIPE.dialGap };
}

/** 앞면 챕터 링(분 트랙·아라비아 숫자를 얹은 고리). */
export const CHAPTER_RING = { inner: 36.3, outer: 39.75, thickness: 0.15 } as const;
/** 12시 서브다이얼의 어플라이드 로마 숫자: 숫자 중심 반지름, 글자 높이(지름 방향), 두께. */
export const ROMAN_APPLIQUE = { radius: 7.8, height: 1.5, thickness: 0.2 } as const;
/** 앞면 중앙 세계시 로즈: 회전 24시 디스크가 오목 자리에 앉고, 고정 도시 약자를 그 둘레에 찍는다. */
export const WORLD_ROSE = {
  pocketRadius: 7.7, pocketDepth: 0.2, discInner: handPipe(3).bore, discOuter: 7.5, discThickness: 0.17,
  cityRadius: 8.75,
} as const;
/** 뒷면 별자리 디스크: 판 밑면의 오목 자리(천장 z)에 들어앉고 위 반원 창으로 보인다. */
export const STAR_CHART = {
  radius: 10.7, hole: handPipe(3).bore, thickness: 0.16, z0: -0.27,
  pocketRadius: 11.0, pocketCeiling: -0.03,
  windowRadius: 10.2, windowChordY: 1.8,
  /** 지평선(적위 경계)까지를 디스크 반지름 안에 투영한다. */
  projectionRadius: 10.2,
} as const;
/**
 * 뒷면 투르비용 개구부. 바깥 케이지(적도 브릿지 바깥 r 8.52, 그 위 나사 머리 r 8.64)가 통째로 보이는 크기이고, 위쪽 별자리 디스크
 * 자리(r 11.0)와 살 0.3이 남는 한계다.
 */
export const TOURBILLON_APERTURE = { x: 0, y: -20, r: 8.7 } as const;
/**
 * 앞면 문페이즈 디스크: 12시 시 서브다이얼 밑, 판 밑면 오목 자리(천장 z)에 들어앉는 얇은 원판이다(별자리 디스크와
 * 같은 방식). 서브다이얼 바닥의 관통 창 2개(중심 반지름 moonOffset, 창 반지름 2.2)로 보인다. 금 달 2개(180°)는
 * 예전 돔과 같은 반지름 2.4·중심 반지름 4.4라 같은 시각에 같은 창에 같은 만큼 보인다. z는 다이얼 로컬이다.
 * 오목 자리 천장과 서브다이얼 바닥 사이 살은 0.32, 디스크 밑면은 판 밑면보다 0.02 위(무브먼트 쪽 기어와 떨어진다).
 */
export const MOON_DISC = {
  x: 0, y: 25,
  radius: 7.0, thickness: 0.14, z0: -0.33,
  pocketRadius: 7.3, pocketCeiling: -0.12,
  moonRadius: 2.4, moonOffset: 4.4, moonThickness: 0.03,
  windowRadius: 2.2,
} as const;

export type DialSide = 'front' | 'back';
export type HandMaterialKey = 'bluedSteel' | 'polishedSteel' | 'polishedGold';
export type DisplayGroupId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I';

/** 둥근 오목 자리(서브다이얼). 바닥 가운데에 피벗 구멍이 난다. */
export interface RoundPocket {
  key: string;
  x: number; y: number; r: number;
  depth: number;
}

/** 창: 오목 바닥에 값을 찍는 막힌 창(blind) 또는 아래 부품을 보여 주는 관통 창(through). */
export interface DialWindow {
  key: string;
  shape: 'round' | 'rect';
  x: number; y: number;
  /** round면 반지름, rect면 가로·세로 전체 길이와 모서리 반지름. */
  r?: number; w?: number; h?: number; corner?: number;
  kind: 'blind' | 'through';
  /** 관통 창이 뚫리는 오목 서브다이얼(없으면 판 윗면에서 바로 뚫린다). */
  inPocket?: string;
}

/** 바늘 피벗. base는 그 자리 바닥 면 z, obstacleTop은 바늘 아래 지나가는 어플라이드 부품 윗면 z다. */
export interface Pivot {
  key: string;
  x: number; y: number;
  base: number;
  obstacleTop?: number;
  /** 바늘 판(블레이드) 두께. */
  bladeThickness: number;
}

export interface HandSpec {
  key: string;
  /** 전수 표의 표시 번호. */
  display: number;
  side: DialSide;
  pivot: string;
  style: HandStyle;
  length: number;
  width: number;
  tail: number;
  material: HandMaterialKey;
  group: DisplayGroupId;
  /**
   * 피벗 틀의 고정 회전(시계 방향 도). 기구 각도식(rotation.z)은 그대로 두고 눈금이 놓인 자리로 틀만 돌린다
   * (역행 크로노 바늘 2개는 시계 방향 90°, 뒷면 시간방정식은 180°).
   */
  frameDeg?: number;
  nameKo: string;
  description: string;
}

/** 값 글자를 찍는 자리(라이브 인쇄 영역). 창 바닥이면 window 키를 단다. */
export interface LivePrintRegion {
  key: string;
  x: number; y: number; w: number; h: number;
  /** 놓이는 면의 z. */
  z: number;
  window?: string;
  /** 고리 조각 모양(다이얼 중심 기준 반지름·시계 각도). x·y·w·h는 그 외접 사각형이다. */
  arc?: { r0: number; r1: number; a0: number; a1: number };
}

export interface DialLayout {
  side: DialSide;
  pockets: RoundPocket[];
  windows: DialWindow[];
  pivots: Pivot[];
  hands: HandSpec[];
  live: LivePrintRegion[];
}

const FLOOR = DIAL_TOP - SUBDIAL_DEPTH;
const WIN_FLOOR = DIAL_TOP - WINDOW_DEPTH;

// ── 앞면 ───────────────────────────────────────────────────────────────
export const FRONT_POCKETS = {
  hour: { key: 'hour', x: 0, y: 25, r: 10.2, depth: SUBDIAL_DEPTH },
  chronoHour: { key: 'chronoHour', x: 20, y: 0, r: 9.5, depth: SUBDIAL_DEPTH },
  chronoMinute: { key: 'chronoMinute', x: -20, y: 0, r: 9.5, depth: SUBDIAL_DEPTH },
  seconds: { key: 'seconds', x: 0, y: -20, r: 9.0, depth: SUBDIAL_DEPTH },
  worldRose: { key: 'worldRose', x: 0, y: 0, r: WORLD_ROSE.pocketRadius, depth: WORLD_ROSE.pocketDepth },
} as const satisfies Record<string, RoundPocket>;

/** 12시 쌍부채꼴(위 = 모드, 아래 = 파워리저브)과 7시 반 무브먼트 리저브 부채꼴의 피벗. */
export const FRONT_SECTORS = {
  flankL: { x: -16.5, y: 23 },
  flankR: { x: 16.5, y: 23 },
  movementReserve: { x: -23.5, y: -19.5 },
} as const;
/** 역행 크로노 스케일(중앙 피벗). 왼쪽 = 크로노 초(시계각 225~315°), 오른쪽 = 스플릿(45~135°). */
export const RETRO_SCALE = { inner: 32.0, outer: 35.6, frameDeg: 90 } as const;

export const FRONT_LAYOUT: DialLayout = {
  side: 'front',
  pockets: Object.values(FRONT_POCKETS),
  windows: [
    { key: 'moonL', shape: 'round', x: MOON_DISC.x - MOON_DISC.moonOffset, y: MOON_DISC.y, r: MOON_DISC.windowRadius, kind: 'through', inPocket: 'hour' },
    { key: 'moonR', shape: 'round', x: MOON_DISC.x + MOON_DISC.moonOffset, y: MOON_DISC.y, r: MOON_DISC.windowRadius, kind: 'through', inPocket: 'hour' },
    { key: 'hebrewMonth', shape: 'rect', x: 14.6, y: -20, w: 7.2, h: 2.6, corner: 0.5, kind: 'blind' },
    { key: 'hebrewMonthLength', shape: 'rect', x: -14.6, y: -20, w: 5.0, h: 2.6, corner: 0.5, kind: 'blind' },
    { key: 'hebrewYear', shape: 'rect', x: 0, y: -31.6, w: 7.6, h: 2.6, corner: 0.5, kind: 'blind' },
  ],
  pivots: [
    { key: 'center', x: 0, y: 0, base: DIAL_TOP, bladeThickness: 0.11 },
    { key: 'hour', x: 0, y: 25, base: FLOOR, obstacleTop: FLOOR + ROMAN_APPLIQUE.thickness, bladeThickness: 0.08 },
    { key: 'chronoHour', x: 20, y: 0, base: FLOOR, bladeThickness: 0.08 },
    { key: 'chronoMinute', x: -20, y: 0, base: FLOOR, bladeThickness: 0.08 },
    { key: 'seconds', x: 0, y: -20, base: FLOOR, bladeThickness: 0.08 },
    { key: 'flankL', ...FRONT_SECTORS.flankL, base: DIAL_TOP, bladeThickness: 0.08 },
    { key: 'flankR', ...FRONT_SECTORS.flankR, base: DIAL_TOP, bladeThickness: 0.08 },
    { key: 'movementReserve', ...FRONT_SECTORS.movementReserve, base: DIAL_TOP, bladeThickness: 0.08 },
  ],
  // 피벗마다 아래 → 위 순서. 마지막 바늘이 캡을 쓴다.
  hands: [
    { key: 'moonAge', display: 37, side: 'front', pivot: 'hour', style: 'arrow', length: 9.5, width: 0.55, tail: 1.6, material: 'polishedSteel', group: 'D', nameKo: '월령 바늘', description: '12시 서브다이얼 바깥 트랙(0~29.5일)을 가리킨다. 천문 기구의 문 전달 아버에서 이어진 기어 열이 29.5일에 한 바퀴 돌린다.' },
    { key: 'alarmMinute', display: 25, side: 'front', pivot: 'hour', style: 'baton', length: 8.5, width: 0.45, tail: 1.4, material: 'polishedGold', group: 'H', nameKo: '알람 분 바늘', description: '알람 세팅 디스크(12h 스네일 캠) 각도에서 분을 되읽는다. 실물에는 없는 모델 전용 분해능 바늘이다.' },
    { key: 'alarmHour', display: 24, side: 'front', pivot: 'hour', style: 'leaf', length: 5.0, width: 0.95, tail: 1.2, material: 'polishedGold', group: 'H', nameKo: '알람 시 바늘', description: '시침과 동축인 옐로 골드 알람 바늘. 알람 세팅 디스크 각도(alarmSettingRad)를 그대로 읽는다.' },
    { key: 'hour', display: 1, side: 'front', pivot: 'hour', style: 'leaf', length: 6.4, width: 1.15, tail: 1.4, material: 'bluedSteel', group: 'A', nameKo: '시침', description: '12시 레귤레이터 시 서브다이얼의 열처리 블루 스틸 리프 시침. 모션 웍스 아워 휠 각도를 그대로 받는다.' },

    { key: 'chronoSeconds', display: 18, side: 'front', pivot: 'center', style: 'retrograde', length: 34.8, width: 0.5, tail: 6.0, material: 'bluedSteel', group: 'F', frameDeg: RETRO_SCALE.frameDeg, nameKo: '크로노 역행 초침', description: '왼쪽 세로 스케일(0~60초)을 달리는 역행 크로노 초침. 역행 랙 각도(chrono.secondRad)를 그대로 받고, 60초에서 플라이백한다.' },
    { key: 'splitSeconds', display: 19, side: 'front', pivot: 'center', style: 'retrograde', length: 34.8, width: 0.5, tail: 6.0, material: 'polishedSteel', group: 'F', frameDeg: RETRO_SCALE.frameDeg, nameKo: '스플릿 역행 초침', description: '오른쪽 세로 스케일을 달리는 라트라팡트 역행 초침. 스플릿 랙 각도(chrono.splitRad)를 그대로 받는다.' },
    { key: 'minute', display: 2, side: 'front', pivot: 'center', style: 'leaf', length: 37.6, width: 1.6, tail: 5.0, material: 'bluedSteel', group: 'A', nameKo: '분침', description: '중앙 블루 스틸 리프 분침. 캐논 피니언 각도를 그대로 받는다.' },

    { key: 'goldenNumber', display: 14, side: 'front', pivot: 'chronoHour', style: 'needle', length: 5.0, width: 0.45, tail: 1.2, material: 'polishedGold', group: 'C', nameKo: '골든 넘버 바늘', description: '3시 서브다이얼 안쪽 동심 눈금(메톤 주기 1~19)을 가리킨다. 히브리력 골든 스타 출력(hebrew.goldenNumber)을 읽는다.' },
    { key: 'chronoHour', display: 17, side: 'front', pivot: 'chronoHour', style: 'needle', length: 8.2, width: 0.6, tail: 1.6, material: 'polishedSteel', group: 'F', nameKo: '크로노 12시간 바늘', description: '3시 크로노 12시간 레지스터의 폴리시드 스틸 바늘. 시 카운터 스타 각도(chrono.hourRad)를 그대로 받는다.' },
    { key: 'monthsInYear', display: 12, side: 'front', pivot: 'chronoMinute', style: 'needle', length: 5.0, width: 0.45, tail: 1.2, material: 'polishedGold', group: 'C', nameKo: '히브리 12/13개월 바늘', description: '9시 서브다이얼 안쪽 12/13 눈금을 가리킨다. 13칸은 윤년이다. 히브리력 기구의 monthsInYear·isLeapYear를 읽는다.' },
    { key: 'chronoMinute', display: 16, side: 'front', pivot: 'chronoMinute', style: 'needle', length: 8.2, width: 0.6, tail: 1.6, material: 'polishedSteel', group: 'F', nameKo: '크로노 60분 바늘', description: '9시 크로노 60분 레지스터 바늘. 분 카운터 스타 각도(chrono.minuteRad)를 그대로 받는다.' },
    { key: 'yomKippur', display: 15, side: 'front', pivot: 'seconds', style: 'retrograde', length: 4.3, width: 0.4, tail: 1.6, material: 'polishedGold', group: 'C', nameKo: '욤 키푸르 역행 바늘', description: '6시 서브다이얼 아래 부채꼴(0~390일)을 달리는 역행 바늘. 욤 키푸르까지 남은 날(hebrew.daysToYomKippur)을 읽는다.' },
    { key: 'hebrewDate', display: 8, side: 'front', pivot: 'seconds', style: 'needle', length: 6.2, width: 0.45, tail: 1.3, material: 'polishedGold', group: 'C', nameKo: '히브리 날짜 바늘', description: '6시 서브다이얼 가운데 고리의 1~30 눈금을 가리킨다. 히브리력 날짜 스타 출력(hebrew.day)을 읽는다.' },
    { key: 'seconds', display: 3, side: 'front', pivot: 'seconds', style: 'needle', length: 8.4, width: 0.5, tail: 1.8, material: 'bluedSteel', group: 'A', nameKo: '스몰 세컨드 바늘', description: '6시 스몰 세컨드 바늘. 오너 도시 시각의 초를 읽는다.' },
    { key: 'sonnerieMode', display: 31, side: 'front', pivot: 'flankL', style: 'sector', length: 3.6, width: 0.5, tail: 0.9, material: 'bluedSteel', group: 'G', nameKo: '소네리 모드 바늘', description: '12시 왼쪽 위 부채꼴(GS·PS·침묵)을 가리킨다. 소네리 셀렉터 상태를 읽는다.' },
    { key: 'strikingReserve', display: 32, side: 'front', pivot: 'flankL', style: 'sector', length: 3.6, width: 0.5, tail: 0.9, material: 'bluedSteel', group: 'I', nameKo: '타종 파워리저브 바늘', description: '12시 왼쪽 아래 부채꼴을 가리킨다. 타종 배럴 리저브 차동 출력(powerReserve.striking)을 읽는다.' },
    { key: 'alarmOn', display: 27, side: 'front', pivot: 'flankR', style: 'sector', length: 3.6, width: 0.5, tail: 0.9, material: 'polishedGold', group: 'H', nameKo: '알람 S/R 바늘', description: '12시 오른쪽 위 부채꼴(S = 꺼짐, R = 울림)을 가리킨다. 알람 켬/끔 상태를 읽는다(S/R 뜻은 가정).' },
    { key: 'alarmReserve', display: 26, side: 'front', pivot: 'flankR', style: 'sector', length: 3.6, width: 0.5, tail: 0.9, material: 'polishedGold', group: 'I', nameKo: '알람 파워리저브 바늘', description: '12시 오른쪽 아래 부채꼴을 가리킨다. 알람 배럴 리저브 차동 출력(powerReserve.alarm)을 읽는다.' },
    { key: 'movementReserve', display: 35, side: 'front', pivot: 'movementReserve', style: 'sector', length: 3.8, width: 0.5, tail: 0.9, material: 'bluedSteel', group: 'I', nameKo: '무브먼트 파워리저브 바늘', description: '7시 반 부채꼴을 가리킨다. 주행 배럴 리저브 차동 출력(powerReserve.movement)을 읽는다(자리는 가정).' },
  ],
  live: [
    { key: 'hebrewMonth', x: 14.6, y: -20, w: 7.2, h: 2.6, z: WIN_FLOOR, window: 'hebrewMonth' },
    { key: 'hebrewMonthLength', x: -14.6, y: -20, w: 5.0, h: 2.6, z: WIN_FLOOR, window: 'hebrewMonthLength' },
    { key: 'hebrewYear', x: 0, y: -31.6, w: 7.6, h: 2.6, z: WIN_FLOOR, window: 'hebrewYear' },
    { key: 'chronoState', x: 22.6, y: -16.2, w: 6.6, h: 2.4, z: DIAL_TOP },
    { key: 'crownPosition', x: 21.0, y: -19.8, w: 3.0, h: 2.2, z: DIAL_TOP },
    { key: 'alarmText', x: 16.5, y: 16.9, w: 7.6, h: 3.4, z: DIAL_TOP },
    { key: 'sonnerieText', x: -16.5, y: 16.9, w: 7.6, h: 3.4, z: DIAL_TOP },
  ],
};

// ── 뒷면 ───────────────────────────────────────────────────────────────
export const BACK_POCKETS = {
  sidereal: { key: 'sidereal', x: 0, y: 24, r: 6.5, depth: SUBDIAL_DEPTH },
  right: { key: 'right', x: 24, y: 4, r: 6.5, depth: SUBDIAL_DEPTH },
  left: { key: 'left', x: -24, y: 4, r: 6.5, depth: SUBDIAL_DEPTH },
  sunrise: { key: 'sunrise', x: -18.5, y: -19, r: 5.6, depth: SUBDIAL_DEPTH },
  sunset: { key: 'sunset', x: 18.5, y: -19, r: 5.6, depth: SUBDIAL_DEPTH },
} as const satisfies Record<string, RoundPocket>;

/** 뒷면 가장자리 3중 링(바깥부터 월·일수, 황도, 계절)과 그레고리 역행 날짜 호, 중앙 시간방정식 부채꼴. */
export const BACK_RINGS = {
  month: { inner: 37.0, outer: 39.6 },
  zodiac: { inner: 35.0, outer: 37.0 },
  season: { inner: 33.6, outer: 35.0 },
  date: { inner: 10.9, outer: 12.0, numbers: 12.9 },
  equation: { inner: 8.4, outer: 9.4, frameDeg: 180 },
} as const;

/** 날짜 호 데칼의 고리 조각(별자리 창 r 10.2 바깥, 9시 → 12시 → 3시). */
export const BACK_DATE_ARC = { r0: 10.55, r1: 13.7, a0: 270, a1: 450 } as const;

export const BACK_LAYOUT: DialLayout = {
  side: 'back',
  pockets: Object.values(BACK_POCKETS),
  windows: [
    { key: 'starChart', shape: 'round', x: 0, y: 0, r: STAR_CHART.windowRadius, kind: 'through' },
    { key: 'tourbillon', shape: 'round', x: TOURBILLON_APERTURE.x, y: TOURBILLON_APERTURE.y, r: TOURBILLON_APERTURE.r, kind: 'through' },
    { key: 'leapYear', shape: 'round', x: 20.5, y: 13.2, r: 1.4, kind: 'blind' },
    { key: 'isoDay', shape: 'round', x: 27.0, y: 13.2, r: 1.4, kind: 'blind' },
    { key: 'city', shape: 'rect', x: -24.5, y: 13.4, w: 7.4, h: 2.4, corner: 0.5, kind: 'blind' },
    { key: 'dayNight', shape: 'round', x: -17.5, y: 16.0, r: 1.2, kind: 'blind' },
    { key: 'year', shape: 'rect', x: 0, y: -31.4, w: 7.6, h: 2.4, corner: 0.5, kind: 'blind' },
  ],
  pivots: [
    { key: 'center', x: 0, y: 0, base: DIAL_TOP, bladeThickness: 0.11 },
    { key: 'sidereal', x: 0, y: 24, base: FLOOR, bladeThickness: 0.08 },
    { key: 'right', x: 24, y: 4, base: FLOOR, bladeThickness: 0.08 },
    { key: 'left', x: -24, y: 4, base: FLOOR, bladeThickness: 0.08 },
    { key: 'sunrise', x: -18.5, y: -19, base: FLOOR, bladeThickness: 0.08 },
    { key: 'sunset', x: 18.5, y: -19, base: FLOOR, bladeThickness: 0.08 },
  ],
  hands: [
    { key: 'equation', display: 41, side: 'back', pivot: 'center', style: 'needle', length: 9.3, width: 0.5, tail: 1.8, material: 'polishedGold', group: 'E', frameDeg: BACK_RINGS.equation.frameDeg, nameKo: '시간방정식 바늘', description: '투르비용 바로 위 부채꼴(−16~+16분)을 가리킨다. 키드니 캠 팔로워 출력(equationMinutes)을 읽는다.' },
    { key: 'gregorianDate', display: 46, side: 'back', pivot: 'center', style: 'retrograde', length: 11.9, width: 0.55, tail: 3.2, material: 'bluedSteel', group: 'B', nameKo: '그레고리 역행 날짜 바늘', description: '별자리 창 테두리의 날짜 호(9시→12시→3시)를 달리고 월말에 되돌아간다. 퍼페추얼 캘린더 날짜 스타 출력을 읽는다.' },
    { key: 'annual', display: 52, side: 'back', pivot: 'center', style: 'sun', length: 39.0, width: 0.6, tail: 7.0, material: 'polishedGold', group: 'D', nameKo: '연간(황도) 바늘', description: '작은 태양 평형추가 달린 옐로 골드 중앙 바늘. 가장자리 월·황도·계절 링을 가리키며 연간 휠 위상(yearPhase)을 그대로 받는다.' },
    { key: 'siderealHour', display: 39, side: 'back', pivot: 'sidereal', style: 'baton', length: 3.9, width: 0.5, tail: 1.0, material: 'polishedGold', group: 'D', nameKo: '항성시 시 바늘', description: '12시 항성시 서브다이얼(24시간)의 시 바늘. 항성일 휠 각도(siderealDiscRad)를 그대로 받는다.' },
    { key: 'siderealMinute', display: 40, side: 'back', pivot: 'sidereal', style: 'needle', length: 5.6, width: 0.4, tail: 1.2, material: 'polishedGold', group: 'D', nameKo: '항성시 분 바늘', description: '항성시 분 바늘. 항성시 휠 각도(siderealMinuteRad)를 그대로 받는다.' },
    { key: 'isoWeek', display: 50, side: 'back', pivot: 'right', style: 'needle', length: 3.9, width: 0.4, tail: 1.0, material: 'bluedSteel', group: 'B', nameKo: 'ISO 주 바늘', description: '오른쪽 서브다이얼 안쪽 1~53주 눈금을 가리킨다. 캘린더 기구의 ISO 주(isoWeek)를 읽는다.' },
    { key: 'month', display: 48, side: 'back', pivot: 'right', style: 'needle', length: 5.6, width: 0.45, tail: 1.2, material: 'bluedSteel', group: 'B', nameKo: '월 바늘', description: '오른쪽 서브다이얼 바깥 12개월 눈금을 가리킨다. 월 스타 출력(calendar.month)을 읽는다.' },
    { key: 'weekday', display: 47, side: 'back', pivot: 'left', style: 'needle', length: 5.6, width: 0.4, tail: 1.2, material: 'bluedSteel', group: 'B', nameKo: '요일 바늘', description: '왼쪽 서브다이얼 바깥 7요일 눈금을 가리킨다. 요일 스타 출력(calendar.dayOfWeek)을 읽는다.' },
    { key: 'secondZoneHour', display: 4, side: 'back', pivot: 'left', style: 'leaf', length: 3.0, width: 0.75, tail: 0.9, material: 'polishedGold', group: 'A', nameKo: '제2시간대 시침', description: '왼쪽 서브다이얼 안쪽 12시간 눈금의 시침. 제2시간대 도시의 현지 시각을 읽는다.' },
    { key: 'secondZoneMinute', display: 5, side: 'back', pivot: 'left', style: 'baton', length: 4.3, width: 0.4, tail: 1.0, material: 'polishedGold', group: 'A', nameKo: '제2시간대 분침', description: '제2시간대 분침. 위 창에 도시 이름, 옆 창에 낮/밤이 나온다.' },
    { key: 'sunrise', display: 42, side: 'back', pivot: 'sunrise', style: 'needle', length: 4.8, width: 0.45, tail: 1.1, material: 'polishedGold', group: 'D', nameKo: '일출 바늘', description: '왼쪽 아래 24시간 서브다이얼에서 오늘 일출 시각을 가리킨다. 연간 캠 랙 팔로워 출력(sunriseHours)을 읽는다.' },
    { key: 'sunset', display: 43, side: 'back', pivot: 'sunset', style: 'needle', length: 4.8, width: 0.45, tail: 1.1, material: 'polishedGold', group: 'D', nameKo: '일몰 바늘', description: '오른쪽 아래 24시간 서브다이얼에서 오늘 일몰 시각을 가리킨다. 연간 캠 랙 팔로워 출력(sunsetHours)을 읽는다.' },
  ],
  live: [
    { key: 'leapYear', x: 20.5, y: 13.2, w: 2.8, h: 2.8, z: WIN_FLOOR, window: 'leapYear' },
    { key: 'isoDay', x: 27.0, y: 13.2, w: 2.8, h: 2.8, z: WIN_FLOOR, window: 'isoDay' },
    { key: 'city', x: -24.5, y: 13.4, w: 7.4, h: 2.4, z: WIN_FLOOR, window: 'city' },
    { key: 'dayNight', x: -17.5, y: 16.0, w: 2.4, h: 2.4, z: WIN_FLOOR, window: 'dayNight' },
    { key: 'year', x: 0, y: -31.4, w: 7.6, h: 2.4, z: WIN_FLOOR, window: 'year' },
    { key: 'sunriseText', x: -18.5, y: -21.4, w: 5.6, h: 2.4, z: FLOOR },
    { key: 'sunsetText', x: 18.5, y: -21.4, w: 5.6, h: 2.4, z: FLOOR },
    { key: 'season', x: -10.0, y: -29.2, w: 5.6, h: 2.0, z: DIAL_TOP },
    // [46] 그레고리 날짜 호: 눈금 수가 그달 길이(daysInMonth)를 따르므로 값 글자처럼 아틀라스에 그린다.
    {
      key: 'dateArc', x: 0, y: BACK_DATE_ARC.r1 / 2, w: 2 * BACK_DATE_ARC.r1, h: BACK_DATE_ARC.r1, z: DIAL_TOP,
      arc: BACK_DATE_ARC,
    },
  ],
};

export const DIAL_LAYOUTS: Record<DialSide, DialLayout> = { front: FRONT_LAYOUT, back: BACK_LAYOUT };

// ── 바늘 스택 ──────────────────────────────────────────────────────────

/** 바늘 하나의 높이 배정(다이얼 로컬 z). 블레이드 밑면이 피벗 틀의 원점이다. */
export interface HandStack {
  /** 파이프(캐넌) 밑끝. */
  pipeBottom: number;
  /** 블레이드 밑면·윗면. */
  bladeBottom: number;
  bladeTop: number;
  /** 허브(보스·캡) 꼭대기. */
  top: number;
  /** 이 바늘을 싣는 관의 번호(handPipe). */
  level: number;
  hubRadius: number;
  /** 맨 위 바늘이면 캡을 씌운다. */
  cap: boolean;
}

const HUB_HEIGHT = 0.03;
/** 보어 둘레의 허브 보스 폭. */
const HUB_WALL = 0.2;
const CAP_HEIGHT = 0.1;
const STACK_GAP = 0.03;
const MIN_PIPE = 0.03;
const OBSTACLE_CLEARANCE = 0.05;
const BASE_CLEARANCE = 0.02;
/** 중앙 바늘은 모든 서브다이얼 바늘 위를 지난다 — 그 꼭대기와의 간격. */
const CENTER_CLEARANCE = 0.05;

export function capHeight(): number {
  return CAP_HEIGHT;
}

/**
 * 피벗마다 아래에서 위로 바늘을 쌓는다. 같은 피벗의 바늘은 z 구간이 겹치지 않고(위 바늘 파이프는 아래 바늘
 * 허브 위에서 시작한다), 중앙 바늘은 다른 모든 피벗 바늘의 꼭대기보다 위에서 블레이드가 지난다.
 */
export function computeHandStacks(layout: DialLayout): Map<string, HandStack> {
  const out = new Map<string, HandStack>();
  const stackPivot = (pivot: Pivot, start: number): number => {
    const hands = layout.hands.filter((h) => h.pivot === pivot.key);
    let cursor = pivot.base + BASE_CLEARANCE;
    let top = cursor;
    hands.forEach((h, i) => {
      const cap = i === hands.length - 1;
      const level = hands.length - 1 - i;
      const bladeBottom = Math.max(
        cursor + MIN_PIPE,
        (pivot.obstacleTop ?? -Infinity) + OBSTACLE_CLEARANCE,
        start,
      );
      const bladeTop = bladeBottom + pivot.bladeThickness;
      top = bladeTop + HUB_HEIGHT + (cap ? CAP_HEIGHT : 0);
      out.set(h.key, { pipeBottom: cursor, bladeBottom, bladeTop, top, level, hubRadius: handPipe(level).bore + HUB_WALL, cap });
      cursor = top + STACK_GAP;
    });
    return top;
  };
  let highest = -Infinity;
  for (const p of layout.pivots) {
    if (p.key === 'center') continue;
    highest = Math.max(highest, stackPivot(p, -Infinity));
  }
  const center = layout.pivots.find((p) => p.key === 'center');
  if (center) stackPivot(center, highest + CENTER_CLEARANCE);
  return out;
}

/** 바늘이 돌며 쓸고 지나가는 원의 반지름(피벗 중심). */
export function handSweepRadius(h: HandSpec): number {
  return handReach({ style: h.style, length: h.length, width: h.width, tailLength: h.tail });
}

// ── 57개 표시 전수 표 ─────────────────────────────────────────────────

export type DisplayForm = 'hand' | 'window' | 'print' | 'disc';

export interface DisplayEntry {
  /** 기존 다이얼 코드 주석의 번호. 20~23은 크로노 상태 글자 묶음이다. */
  no: number;
  side: DialSide;
  nameKo: string;
  /** 값 출처(기구 readout·상태 필드). */
  source: string;
  form: DisplayForm;
  /** form에 따라 바늘 key, 창 key, 라이브 인쇄 영역 key, 디스크·고정 인쇄 이름. */
  key: string;
}

export const DISPLAY_INVENTORY: readonly DisplayEntry[] = [
  { no: 1, side: 'front', nameKo: '시', source: 'hands.hourRad', form: 'hand', key: 'hour' },
  { no: 2, side: 'front', nameKo: '분', source: 'hands.minuteRad', form: 'hand', key: 'minute' },
  { no: 3, side: 'front', nameKo: '초', source: 'zonedParts(now).second', form: 'hand', key: 'seconds' },
  { no: 4, side: 'back', nameKo: '제2시간대 시', source: 'cityTime(secondCity)', form: 'hand', key: 'secondZoneHour' },
  { no: 5, side: 'back', nameKo: '제2시간대 분·도시명', source: 'cityTime(secondCity)', form: 'hand', key: 'secondZoneMinute' },
  { no: 6, side: 'back', nameKo: '낮/밤', source: 'cityTime(secondCity).isDay', form: 'window', key: 'dayNight' },
  { no: 7, side: 'front', nameKo: '세계시 24도시', source: 'UTC + WORLD_CITIES', form: 'disc', key: 'worldTimeDisc' },
  { no: 8, side: 'front', nameKo: '히브리 날짜', source: 'hebrew.day', form: 'hand', key: 'hebrewDate' },
  { no: 9, side: 'front', nameKo: '히브리 월 이름', source: 'hebrew.monthName', form: 'window', key: 'hebrewMonth' },
  { no: 10, side: 'front', nameKo: '히브리 연도', source: 'hebrew.year', form: 'window', key: 'hebrewYear' },
  { no: 11, side: 'front', nameKo: '히브리 달 길이', source: 'hebrew.monthLength', form: 'window', key: 'hebrewMonthLength' },
  { no: 12, side: 'front', nameKo: '1년 달 수', source: 'hebrew.monthsInYear', form: 'hand', key: 'monthsInYear' },
  { no: 13, side: 'front', nameKo: '히브리 윤년', source: 'hebrew.isLeapYear', form: 'hand', key: 'monthsInYear' },
  { no: 14, side: 'front', nameKo: '골든 넘버', source: 'hebrew.goldenNumber', form: 'hand', key: 'goldenNumber' },
  { no: 15, side: 'front', nameKo: '욤 키푸르까지', source: 'hebrew.daysToYomKippur', form: 'hand', key: 'yomKippur' },
  { no: 16, side: 'front', nameKo: '크로노 60분', source: 'chrono.minuteRad', form: 'hand', key: 'chronoMinute' },
  { no: 17, side: 'front', nameKo: '크로노 12시간', source: 'chrono.hourRad', form: 'hand', key: 'chronoHour' },
  { no: 18, side: 'front', nameKo: '크로노 역행 초', source: 'chrono.secondRad', form: 'hand', key: 'chronoSeconds' },
  { no: 19, side: 'front', nameKo: '스플릿 역행 초', source: 'chrono.splitRad', form: 'hand', key: 'splitSeconds' },
  { no: 20, side: 'front', nameKo: '크로노 작동', source: 'app.chrono.running', form: 'print', key: 'chronoState' },
  { no: 21, side: 'front', nameKo: '크로노 대기', source: 'app.chrono.running', form: 'print', key: 'chronoState' },
  { no: 22, side: 'front', nameKo: '스플릿 고정', source: 'app.chrono.splitLocked', form: 'print', key: 'chronoState' },
  { no: 23, side: 'front', nameKo: '크로노 상태 색', source: 'app.chrono.running', form: 'print', key: 'chronoState' },
  { no: 24, side: 'front', nameKo: '알람 시', source: 'alarmSettingRad', form: 'hand', key: 'alarmHour' },
  { no: 25, side: 'front', nameKo: '알람 분', source: 'alarmSettingRad', form: 'hand', key: 'alarmMinute' },
  { no: 26, side: 'front', nameKo: '알람 파워리저브', source: 'powerReserve.alarm', form: 'hand', key: 'alarmReserve' },
  { no: 27, side: 'front', nameKo: '알람 켬/끔', source: 'app.alarm.enabled', form: 'hand', key: 'alarmOn' },
  { no: 28, side: 'front', nameKo: '알람음', source: 'app.alarm.sound', form: 'print', key: 'alarmText' },
  { no: 29, side: 'front', nameKo: '알람 라벨', source: '고정', form: 'print', key: 'alarmText' },
  { no: 30, side: 'front', nameKo: '알람 정지', source: 'powerReserve.alarm <= 0', form: 'print', key: 'alarmText' },
  { no: 31, side: 'front', nameKo: '소네리 모드', source: 'striking.config.mode', form: 'hand', key: 'sonnerieMode' },
  { no: 32, side: 'front', nameKo: '타종 파워리저브', source: 'powerReserve.striking', form: 'hand', key: 'strikingReserve' },
  { no: 33, side: 'front', nameKo: '소네리 모드 글자', source: 'striking.config.mode', form: 'print', key: 'sonnerieText' },
  { no: 34, side: 'front', nameKo: '야간 침묵', source: 'striking.config.nightSilence', form: 'print', key: 'sonnerieText' },
  { no: 35, side: 'front', nameKo: '무브먼트 파워리저브', source: 'powerReserve.movement', form: 'hand', key: 'movementReserve' },
  { no: 36, side: 'front', nameKo: '크라운 위치', source: 'engine.crownPosition', form: 'print', key: 'crownPosition' },
  { no: 37, side: 'front', nameKo: '월령·문페이즈', source: 'astro.moonAgeDays + 문 원판', form: 'hand', key: 'moonAge' },
  { no: 38, side: 'back', nameKo: '별자리 차트', source: 'astro.siderealDiscRad', form: 'disc', key: 'starChartDisc' },
  { no: 39, side: 'back', nameKo: '항성시 시', source: 'astro.siderealDiscRad', form: 'hand', key: 'siderealHour' },
  { no: 40, side: 'back', nameKo: '항성시 분', source: 'astro.siderealMinuteRad', form: 'hand', key: 'siderealMinute' },
  { no: 41, side: 'back', nameKo: '시간방정식', source: 'equationMinutes', form: 'hand', key: 'equation' },
  { no: 42, side: 'back', nameKo: '일출', source: 'astro.sunriseHours', form: 'hand', key: 'sunrise' },
  { no: 43, side: 'back', nameKo: '일몰', source: 'astro.sunsetHours', form: 'hand', key: 'sunset' },
  { no: 44, side: 'back', nameKo: '낮 길이', source: 'astro.dayLengthHours', form: 'print', key: 'sunriseText' },
  { no: 45, side: 'back', nameKo: '밤 길이', source: '24 - astro.dayLengthHours', form: 'print', key: 'sunsetText' },
  { no: 46, side: 'back', nameKo: '그레고리 날짜', source: 'calendar.day', form: 'hand', key: 'gregorianDate' },
  { no: 47, side: 'back', nameKo: '요일', source: 'calendar.dayOfWeek', form: 'hand', key: 'weekday' },
  { no: 48, side: 'back', nameKo: '월', source: 'calendar.month', form: 'hand', key: 'month' },
  { no: 49, side: 'back', nameKo: '윤년 주기', source: 'calendar.leapCycleYear', form: 'window', key: 'leapYear' },
  { no: 50, side: 'back', nameKo: 'ISO 주', source: 'calendar.isoWeek', form: 'hand', key: 'isoWeek' },
  { no: 51, side: 'back', nameKo: 'ISO 요일 번호', source: 'calendar.dayOfWeek', form: 'window', key: 'isoDay' },
  { no: 52, side: 'back', nameKo: '황도(연간 바늘)', source: 'astro.yearPhase', form: 'hand', key: 'annual' },
  { no: 53, side: 'back', nameKo: '계절', source: 'astro.seasonIndex', form: 'print', key: 'season' },
  { no: 54, side: 'back', nameKo: '분점·지점 경계', source: 'ZODIAC_BOUNDARY_PHASES', form: 'print', key: 'zodiacRing' },
  { no: 55, side: 'back', nameKo: '별자리 위 태양', source: 'astro.solarLongitudeDeg', form: 'disc', key: 'starChartSun' },
  { no: 56, side: 'back', nameKo: '연도', source: 'calendar.year', form: 'window', key: 'year' },
  { no: 57, side: 'back', nameKo: '투르비용 60초 링', source: '고정 눈금', form: 'print', key: 'tourbillonRing' },
];
