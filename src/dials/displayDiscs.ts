// 창 너머로 값을 보이는 표시 디스크(다이얼 판 밑면 자리에 앉는 원판)의 자리와 창, 찍힌 글자와 그 글자가 창에 오는 각의 표
import type { Lang } from '../core/i18n';
import type { PipeKey } from '../movement/modules/handWorks';
import { HEBREW_WINDOW_START_YEAR } from '../movement/modules/hebrewProgram';
import type { DialSide, DialWindow, DisplayGroupId } from './dialLayout';

/** 디스크에 찍은 값 하나. turn은 이 값이 창 가운데에 오는 디스크의 각(시계 방향, 도)이다. */
export interface DiscMark {
  turn: number;
  text: string | Readonly<Record<Lang, string>>;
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
}

/** step°마다 늘어선 값들. 첫 값은 디스크의 각이 0일 때 창에 온다. */
const evenly = (count: number, text: (i: number) => DiscMark['text']): DiscMark[] => (
  Array.from({ length: count }, (_, i) => ({ turn: (i * 360) / count, text: text(i) })));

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
    key: 'sonnerieText', side: 'front', x: -23.5, y: -19.5, radius: 6.35, pipe: 'sonnerieMode', level: 1, group: 'G',
    nameKo: '소네리 모드 디스크',
    description: '소네리 모드 바늘과 같은 관에 끼운 디스크다. 모드 레버가 바늘을 옮기면 함께 돌아 SILENCE·PETITE·GRANDE를 창에 내놓는다.',
    rings: [{
      key: 'sonnerieText', at: 0, rho: 5.6, window: { w: 2.5, h: 0.85, corner: 0.2 }, size: 0.6, tone: 'ink',
      marks: [{ turn: 305, text: 'SILENCE' }, { turn: 305 + 28.8, text: 'PETITE' }, { turn: 305 + 57.6, text: 'GRANDE' }],
    }],
  },
  {
    key: 'isoDay', side: 'back', x: -24, y: 4, radius: 8.7, pipe: 'weekday', level: 2, group: 'B',
    nameKo: 'ISO 요일 디스크',
    description: '요일 바늘과 같은 관에 끼워 자정마다 1/7바퀴 도는 디스크다. ISO 요일 번호(월요일 1~일요일 7)를 서브다이얼 아래쪽 창에 내놓는다.',
    rings: [{ key: 'isoDay', at: 180, rho: 7.65, window: { r: 0.8 }, size: 1.15, tone: 'ink', marks: evenly(7, (i) => `${i + 1}`) }],
  },
];

const rad = (deg: number): number => (deg * Math.PI) / 180;
/** 디스크의 축에서 시계 각 at, 거리 rho인 다이얼 좌표. */
export const ringCenter = (d: DisplayDisc, r: DiscRing): { x: number; y: number } => (
  { x: d.x + r.rho * Math.sin(rad(r.at)), y: d.y + r.rho * Math.cos(rad(r.at)) });

/** 디스크마다 다이얼에 뚫는 창. */
export const discWindows = (side: DialSide): DialWindow[] => DISPLAY_DISCS.filter((d) => d.side === side).flatMap((d) => (
  d.rings.map((r): DialWindow => ({
    key: r.key, ...ringCenter(d, r), ...r.window, shape: 'r' in r.window ? 'round' : 'rect', kind: 'through',
    ...(r.inPocket && { inPocket: r.inPocket }),
  }))));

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
