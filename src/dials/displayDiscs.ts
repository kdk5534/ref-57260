// 창 너머로 값을 보이는 표시 디스크(다이얼 판 밑면 자리에 앉는 원판)의 자리와 창, 찍힌 글자와 그 글자가 창에 오는 각의 표
import { WORLD_CITIES } from '../core/cities';
import type { Lang } from '../core/i18n';
import { soundDiscDeg } from '../movement/modules/alarmDrum';
import { CHRONO_STATE } from '../movement/modules/chronoLayout';
import type { PipeKey } from '../movement/modules/handWorks';
import { LENGTH_DISC, LENGTH_DISC_STEP } from '../movement/modules/hebrewGate';
import { MONTH_DISC } from '../movement/modules/hebrewLayout';
import { HEBREW_WINDOW_START_YEAR, monthNameAt, MONTH_NAME_KO } from '../movement/modules/hebrewProgram';
import { SILENCE_DISC_DEG } from '../movement/modules/selectorLayout';
import { YEAR_AXIS, YEAR_DISC_FIRST, YEAR_STAR } from '../movement/modules/yearLayout';
import { CITY_STAR, ZONE_AXES } from '../movement/modules/zoneLayout';
import type { DialSide, DialWindow, DisplayGroupId } from './dialLayout';

/** 디스크에 찍은 값 하나. turn은 이 값이 창 가운데에 오는 디스크의 각(시계 방향, 도)이다. */
export interface DiscMark {
  turn: number;
  text: string | Readonly<Record<Lang, string>>;
  /** 고리의 색과 다르게 찍는 값. */
  tone?: DiscRing['tone'];
}

/** 디스크의 한 고리와 그 고리를 보이는 창. 값은 창에 왔을 때 바로 읽히게 기울여 찍는다. */
export interface DiscRing {
  /** 창과 표시의 key. */
  key: string;
  /** 디스크 축에서 본 창 가운데의 시계 각(도)과 거리(mm). */
  at: number;
  rho: number;
  window: { r: number } | { w: number; h: number; corner: number };
  /** 창이 뚫리는 오목 서브다이얼(없으면 판 윗면에서 바로 뚫린다). */
  inPocket?: string;
  /** 글자 높이(mm). */
  size: number;
  tone: 'ink' | 'gold' | 'blue' | 'red';
  marks: readonly DiscMark[];
}

/** 관 둘레로 둥글게 연 창에 통째로 보이는 눈금. 같은 축의 바늘이 디스크의 눈금을 바로 가리키고, 눈금은 바늘이 넘어온 시간(0~24)만큼 떨어져 있다. */
export interface DiscScale {
  key: string;
  /** 창의 반지름(mm)과, 창이 뚫리는 오목 서브다이얼. */
  window: number;
  inPocket: string;
  /** 숫자의 고리들. 눈금 h시간 자리에 text(h)를 찍고, 바늘이 오지 않는 0 자리에는 이름을 찍는다. */
  bands: ReadonlyArray<{ key: string; name: Readonly<Record<Lang, string>>; rho: number; size: number; tone: DiscRing['tone']; text: (h: number) => string }>;
}

/** 표시 디스크 한 장. 좌표는 다이얼 로컬 mm다. */
export interface DisplayDisc {
  key: string;
  side: DialSide;
  x: number; y: number;
  radius: number;
  /** 디스크를 싣는 관과, 그 피벗에서 몇 겹째 관인지. */
  pipe: PipeKey;
  level: number;
  group: DisplayGroupId;
  nameKo: string;
  description: string;
  rings: readonly DiscRing[];
  scale?: DiscScale;
  /** 밤하늘 색으로 칠한 반쪽의 한가운데가 창에 오는 디스크의 각(시계 방향, 도). */
  nightHalf?: number;
}

/** step°마다 늘어선 값들. 첫 값은 디스크의 각이 0일 때 창에 온다. */
const evenly = (count: number, text: (i: number) => DiscMark['text']): DiscMark[] => (
  Array.from({ length: count }, (_, i) => ({ turn: (i * 360) / count, text: text(i) })));

/** 월 스타의 칸(티슈레이부터 13칸)에 찍는 이름. 평년에는 아다르 1 칸을 건너뛰고 다음 칸이 아다르다. */
const hebrewMonthText = (step: number): DiscMark['text'] => {
  if (step === 5) return { ko: '아다르 1', en: 'ADAR I' };
  if (step === 6) return { ko: '아다르 (2)', en: 'ADAR (II)' };
  const name = monthNameAt(step, false);
  return { ko: MONTH_NAME_KO[name], en: name.toUpperCase() };
};
/** 월요일부터 일요일까지의 히브리 요일 이름. */
const HEBREW_WEEKDAYS: readonly DiscMark['text'][] = [
  { ko: '셰니', en: 'SHENI' }, { ko: '슐리시', en: 'SHLISHI' }, { ko: '레비이', en: 'REVI‘I' }, { ko: '하미시', en: 'HAMISHI' },
  { ko: '시시', en: 'SHISHI' }, { ko: '샤바트', en: 'SHABBAT' }, { ko: '리숀', en: 'RISHON' },
];

/** 크라운 푸셔를 누르는 차례(0점 → 작동 → 정지 → 0점)의 상태. */
const CHRONO_STATES: ReadonlyArray<Omit<DiscMark, 'turn'>> = [
  { text: { ko: '대기', en: 'READY' } }, { text: { ko: '작동', en: 'RUN' }, tone: 'red' }, { text: { ko: '정지', en: 'STOP' } },
];

/** 해마다 시계 반대 방향으로 한 칸 도는 연도 디스크의 값들. */
const yearly = (text: (year: number) => string): DiscMark[] => (
  evenly(YEAR_STAR.teeth, (i) => text(YEAR_DISC_FIRST + ((YEAR_STAR.teeth - i) % YEAR_STAR.teeth))));

export const DISPLAY_DISCS: readonly DisplayDisc[] = [
  {
    key: 'hebrewYear', side: 'front', x: 20, y: 0, radius: 6.9, pipe: 'goldenNumber', level: 1, group: 'C',
    nameKo: '히브리 연도 디스크',
    description: '골든 넘버 바늘과 같은 관에 끼워 해마다 한 칸 도는 디스크다. 19년 프로그램 링과 같은 5777~5795년이 둘레에 찍혀, 3시 서브다이얼 아래쪽 창에 올해가 온다.',
    rings: [{
      key: 'hebrewYear', at: 180, rho: 5.95, window: { w: 1.8, h: 1.05, corner: 0.2 }, inPocket: 'chronoHour', size: 0.8, tone: 'ink',
      marks: evenly(19, (i) => `${HEBREW_WINDOW_START_YEAR + i}`),
    }],
  },
  {
    key: 'hebrewMonth', side: 'front', x: MONTH_DISC[0], y: MONTH_DISC[1], radius: 6.6, pipe: 'hebrewMonth', level: 1, group: 'C',
    nameKo: '히브리 월 디스크',
    description: '히브리 프로그램 링이 달마다 1/13바퀴 돌리는 디스크다. 티슈레이부터 엘룰까지의 이름이 찍혀 있고, 평년에는 링이 한 칸 더 가 아다르 1을 건너뛴다.',
    rings: [{
      key: 'hebrewMonth', at: 255, rho: 4.4, window: { w: 3.9, h: 1.15, corner: 0.2 }, size: 0.8, tone: 'ink', marks: evenly(13, hebrewMonthText),
    }],
  },
  {
    key: 'hebrewWeekday', side: 'front', x: 24.5, y: 14, radius: 5.2, pipe: 'hebrewWeekday', level: 1, group: 'C',
    nameKo: '히브리 요일 디스크',
    description: '요일 휠이 자정마다 1/7바퀴 돌리는 디스크다. 리숀(일요일)부터 샤바트(토요일)까지 히브리 요일의 이름을 창에 내놓는다.',
    rings: [{
      key: 'hebrewWeekday', at: 270, rho: 3.2, window: { w: 3.3, h: 1.05, corner: 0.2 }, size: 0.75, tone: 'ink', marks: evenly(7, (i) => HEBREW_WEEKDAYS[(7 - i) % 7]),
    }],
  },
  {
    key: 'hebrewLength', side: 'front', x: LENGTH_DISC[0], y: LENGTH_DISC[1], radius: 3.3, pipe: 'hebrewLength', level: 1, group: 'C',
    nameKo: '히브리 달 길이 디스크',
    description: '월 길이 레버의 부채꼴 이가 돌리는 디스크다. 레버가 프로그램 링의 홈에 떨어지는 달에는 29를, 나머지 달에는 30을 창에 내놓는다.',
    rings: [{
      key: 'hebrewLength', at: 270, rho: 2.2, window: { w: 1.2, h: 0.95, corner: 0.2 }, size: 0.8, tone: 'ink',
      marks: [{ turn: 0, text: '30' }, { turn: LENGTH_DISC_STEP, text: '29' }],
    }],
  },
  {
    key: 'alarmEmpty', side: 'front', x: 20.3887, y: -16.3887, radius: 3.1, pipe: 'alarmEmpty', level: 1, group: 'I',
    nameKo: '알람 정지 디스크',
    description: '알람 리저브 바늘의 관에 물려 도는 디스크다. 알람 태엽이 바닥나면 빨간 글자가 창에 들어와, 다시 감기 전에는 알람이 울리지 않음을 알린다.',
    rings: [{
      key: 'alarmEmpty', at: 0, rho: 2.3, window: { w: 1.7, h: 0.8, corner: 0.2 }, size: 0.62, tone: 'red', marks: [{ turn: 0, text: { ko: '정지', en: 'STOP' } }],
    }],
  },
  {
    key: 'alarmSound', side: 'front', x: 12.5, y: -25, radius: 3.8, pipe: 'alarmSound', level: 1, group: 'H',
    nameKo: '알람음 디스크',
    description: '케이스의 알람음 셀렉터가 기어 열로 돌리는 디스크다. 단일 공의 PLAIN과 웨스트민스터 차임의 CARILLON 가운데 고른 쪽이 창에 온다.',
    rings: [{
      key: 'alarmSound', at: 0, rho: 2.9, window: { w: 2.5, h: 0.85, corner: 0.2 }, size: 0.6, tone: 'ink',
      marks: [{ turn: soundDiscDeg('plain'), text: 'PLAIN' }, { turn: soundDiscDeg('carillon'), text: 'CARILLON' }],
    }],
  },
  {
    key: 'nightSilence', side: 'front', x: -13.2108, y: -25.192, radius: 4.2, pipe: 'nightSilence', level: 1, group: 'G',
    nameKo: '야간 침묵 디스크',
    description: '케이스의 S·N·C 셀렉터가 기어 열로 돌리는 디스크다. 늘 침묵(SILENCE), 밤에만 침묵(NIGHT), 늘 울림(CHIME) 가운데 고른 자리가 창에 온다.',
    rings: [{
      key: 'nightSilence', at: 0, rho: 3.1, window: { w: 2.5, h: 0.85, corner: 0.2 }, size: 0.6, tone: 'ink',
      marks: [
        { turn: SILENCE_DISC_DEG.silence, text: 'SILENCE' }, { turn: SILENCE_DISC_DEG.night, text: 'NIGHT' }, { turn: SILENCE_DISC_DEG.chime, text: 'CHIME' },
      ],
    }],
  },
  {
    key: 'sonnerieText', side: 'front', x: -23.5, y: -19.5, radius: 6.35, pipe: 'sonnerieMode', level: 1, group: 'G',
    nameKo: '소네리 모드 디스크',
    description: '소네리 모드 바늘과 같은 관에 끼운 디스크다. 모드 레버가 바늘을 옮기면 함께 돌아 SILENCE·PETITE·GRANDE를 창에 내놓는다.',
    rings: [{
      key: 'sonnerieText', at: 0, rho: 5.6, window: { w: 2.5, h: 0.85, corner: 0.2 }, size: 0.6, tone: 'ink',
      marks: [{ turn: 305, text: 'SILENCE' }, { turn: 305 + 28.8, text: 'PETITE' }, { turn: 305 + 57.6, text: 'GRANDE' }],
    }],
  },
  {
    key: 'chronoState', side: 'front', x: CHRONO_STATE.shaft[0], y: CHRONO_STATE.shaft[1], radius: 2.85, pipe: 'chronoState', level: 2, group: 'F',
    nameKo: '크로노 상태 디스크',
    description: '시작/정지 컬럼 휠이 돌리는 관통축의 끝에 끼운 디스크다. 크라운 푸셔를 누를 때마다 한 칸 돌아 대기·작동·정지를 차례로 창에 내놓는다.',
    rings: [{
      key: 'chronoState', at: 180, rho: 1.95, window: { w: 1.75, h: 0.9, corner: 0.2 }, size: 0.7, tone: 'ink',
      marks: Array.from({ length: 6 }, (_, i) => ({ turn: i * CHRONO_STATE.step, ...CHRONO_STATES[(6 - i) % 3] })),
    }],
  },
  {
    key: 'isoDay', side: 'back', x: -24, y: 4, radius: 8.7, pipe: 'weekday', level: 2, group: 'B',
    nameKo: 'ISO 요일 디스크',
    description: '요일 바늘과 같은 관에 끼워 자정마다 1/7바퀴 도는 디스크다. ISO 요일 번호(월요일 1~일요일 7)를 서브다이얼 아래쪽 창에 내놓는다.',
    rings: [{ key: 'isoDay', at: 180, rho: 7.65, window: { r: 0.8 }, size: 1.15, tone: 'ink', marks: evenly(7, (i) => `${i + 1}`) }],
  },
  {
    key: 'year', side: 'back', x: -YEAR_AXIS.star[0], y: YEAR_AXIS.star[1], radius: 7.0, pipe: 'year', level: 1, group: 'B',
    nameKo: '연도 디스크',
    description: '연도 스타의 관에 끼워 해마다 1월 1일 0시에 한 칸 도는 디스크다. 2016~2035년의 네 자리 연도가 왼쪽 창에, 윤년을 4로 세는 4년 주기가 오른쪽 창에 온다.',
    rings: [
      { key: 'year', at: 270, rho: 4.1, window: { w: 2.6, h: 1.1, corner: 0.2 }, size: 1.0, tone: 'ink', marks: yearly((year) => `${year}`) },
      { key: 'leapYear', at: 90, rho: 6.1, window: { r: 0.75 }, size: 1.0, tone: 'ink', marks: yearly((year) => `${year % 4 || 4}`) },
    ],
  },
  {
    key: 'secondZoneDay', side: 'back', x: -30, y: -7.5, radius: 3.2, pipe: 'secondZoneDay', level: 1, group: 'A',
    nameKo: '제2시간대 낮밤 디스크',
    description: '제2시간대 시침의 관에서 반으로 줄여 하루 한 바퀴 도는 디스크다. 오전 6시부터 오후 6시까지는 해가 그려진 반쪽이, 나머지 시간에는 달과 밤하늘이 창에 온다.',
    rings: [{
      key: 'dayNight', at: 45, rho: 1.85, window: { r: 1.2 }, size: 1.5, tone: 'gold', marks: [{ turn: 0, text: '☾\uFE0E' }, { turn: 180, text: '☀\uFE0E' }],
    }],
    nightHalf: 0,
  },
  {
    key: 'secondCity', side: 'back', x: -ZONE_AXES.city[0], y: ZONE_AXES.city[1], radius: 7.0, pipe: 'secondCity', level: 1, group: 'A',
    nameKo: '제2시간대 도시 디스크',
    description: '도시 스타의 관에 끼운 디스크다. 크라운을 한 번 당겨 한쪽으로 돌리면 한 칸씩 돌아, 세계시 디스크와 같은 스물네 도시의 이름을 차례로 창에 내놓는다.',
    rings: [{
      key: 'city', at: 270, rho: 4.5, window: { w: 4.3, h: 0.7, corner: 0.2 }, size: 0.55, tone: 'ink',
      marks: evenly(CITY_STAR.teeth, (i) => {
        const { nameKo, name } = WORLD_CITIES[(CITY_STAR.teeth - i) % CITY_STAR.teeth];
        return { ko: nameKo, en: name };
      }),
    }],
  },
  {
    key: 'dayLength', side: 'back', x: 18.5, y: -19, radius: 3.75, pipe: 'dayLength', level: 1, group: 'D',
    nameKo: '낮·밤 길이 디스크',
    description: '일몰 바늘 밑에서 일출 바늘과 똑같이 도는 디스크다. 일몰 바늘이 이 눈금 위에서 일몰과 일출의 차이를 가리켜, 바깥 숫자로 낮의 길이를, 안쪽 숫자로 밤의 길이를 읽는다.',
    rings: [],
    scale: {
      key: 'dayLength', window: 3.5, inPocket: 'sunset',
      bands: [
        { key: 'dayHours', name: { ko: '낮', en: 'DAY' }, rho: 2.75, size: 0.56, tone: 'gold', text: (h) => `${h}` },
        { key: 'nightHours', name: { ko: '밤', en: 'NIGHT' }, rho: 1.75, size: 0.44, tone: 'blue', text: (h) => `${24 - h}` },
      ],
    },
  },
];

const rad = (deg: number): number => (deg * Math.PI) / 180;
/** 디스크의 축에서 시계 각 at, 거리 rho인 다이얼 좌표. */
export const ringCenter = (d: DisplayDisc, r: DiscRing): { x: number; y: number } => (
  { x: d.x + r.rho * Math.sin(rad(r.at)), y: d.y + r.rho * Math.cos(rad(r.at)) });

/** 디스크마다 다이얼에 뚫는 창. */
export const discWindows = (side: DialSide): DialWindow[] => DISPLAY_DISCS.filter((d) => d.side === side).flatMap((d) => [
  ...d.rings.map((r): DialWindow => ({
    key: r.key, ...ringCenter(d, r), ...r.window, shape: 'r' in r.window ? 'round' : 'rect',
    ...(r.inPocket && { inPocket: r.inPocket }),
  })),
  ...(d.scale ? [{ key: d.scale.key, x: d.x, y: d.y, r: d.scale.window, shape: 'round', inPocket: d.scale.inPocket } as const] : []),
]);

/** 디스크가 rotation(rotation.z, rad)만큼 돌았을 때 창에 가장 가까운 값과, 창 가운데에서 어긋난 각(도). */
export function markInWindow(ring: DiscRing, rotation: number): { mark: DiscMark; off: number } {
  const turn = (-rotation * 180) / Math.PI;
  const off = (m: DiscMark): number => Math.abs(((((turn - m.turn) % 360) + 540) % 360) - 180);
  const mark = ring.marks.reduce((a, b) => (off(b) < off(a) ? b : a));
  return { mark, off: off(mark) };
}

/** 디스크들의 인쇄를 캔버스 한 장(가운데 원점, 절반 폭 half mm)에 늘어놓은 자리. */
export interface DiscAtlas { half: number; cells: ReadonlyMap<string, { x: number; y: number }> }

const ATLAS_PAD = 0.3;
/** 큰 디스크부터 줄을 채우며 정사각형 한 장에 담는다. */
export function packDiscAtlas(side: DialSide): DiscAtlas {
  const discs = DISPLAY_DISCS.filter((d) => d.side === side).sort((a, b) => b.radius - a.radius);
  const size = (d: DisplayDisc): number => 2 * (d.radius + ATLAS_PAD);
  const place = (width: number): { height: number; at: Map<string, { x: number; y: number }> } => {
    const at = new Map<string, { x: number; y: number }>();
    let [x, y, row] = [0, 0, 0];
    for (const d of discs) {
      const s = size(d);
      if (x > 0 && x + s > width) [x, y, row] = [0, y + row, 0];
      at.set(d.key, { x: x + s / 2, y: y + s / 2 });
      x += s;
      row = Math.max(row, s);
    }
    return { height: y + row, at };
  };
  let width = size(discs[0]);
  while (place(width).height > width) width += 0.5;
  const half = width / 2;
  return { half, cells: new Map([...place(width).at].map(([key, p]) => [key, { x: p.x - half, y: half - p.y }])) };
}
