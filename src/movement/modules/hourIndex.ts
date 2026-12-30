// 매 정각 시 스타를 넘기는 이송 핑거와 점퍼, 스타가 튀며 앞으로 밀어 내는 서프라이즈 피스의 자리·윤곽·접촉(순수 함수)
import { capsuleLoop, discLoop } from '../../geometry/outlineUnion';
import {
  clearOfTeeth, fingerLoop, jumperSpring, readTable, solveJumper, starPitch, type IndexStar,
} from './indexWorks';
import { direction, polar, type Loop, type Pt } from './planarContact';
import { placed } from './calendarLayout';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

// ────────────────────────────────────────────────────────────────────────────
// 1. 자리
// ────────────────────────────────────────────────────────────────────────────

/** 시 이송 피니언·휠의 모듈(mm). */
export const REP_MODULE = 0.5;
/** 구동 휠 ↔ 쿼터 아버 휠의 모듈(mm). 쿼터 아버를 센터에 가까이 두어 바깥쪽에 랙과 팔레트가 설 자리를 낸다. */
export const REP_DRIVE_MODULE = 0.35;

/** 잇수. 구동 휠 ↔ 쿼터 아버, 시 이송 피니언 ↔ 이송 휠은 모두 1:1이다. */
export const REP_TEETH = {
  drive: 34,
  quarterArbor: 34,
  hourIndexPinion: 16,
  hourIndexWheel: 16,
  hourStar: 12,
} as const;

// 아래 방향각(°)은 부품 25개를 층별 원·캡슐로 놓고 서로의 틈이 가장 넓은 배치를 탐색해 얻은 값이다(Q8f).
/** 축간거리 11.9 = (34 + 34) × 0.35 / 2. */
const QUARTER = polar(((REP_TEETH.drive + REP_TEETH.quarterArbor) * REP_DRIVE_MODULE) / 2, -47 * DEG);
/** 축간거리 8.0 = (16 + 16) × 0.5 / 2. */
const INDEX = polar(((REP_TEETH.hourIndexPinion + REP_TEETH.hourIndexWheel) * REP_MODULE) / 2, -132 * DEG, QUARTER);
const STAR = polar(8.6, -102 * DEG, INDEX);
/** 쿼터 아버, 이송 휠, 시 스타의 축. */
export const HOUR_AXIS = { quarter: QUARTER, index: INDEX, star: STAR } as const;

/** 시 스타. 이송 핑거의 끝과 이끝이 0.75 겹쳐 돌아, 튀어 들어온 뒤의 이가 핑거의 등을 민다. */
export const HOUR_STAR: IndexStar = { teeth: REP_TEETH.hourStar, tip: 4.0, root: 2.9 };
export const HOUR_FINGER = { reach: 5.35, root: 0.9, half: 0.35, tip: 0.06 } as const;
/** 점퍼. 핑거가 스타의 한가운데를 막 지날 때 이끝을 넘기도록 골의 방위를 잡았다. */
export const HOUR_JUMPER = solveJumper(HOUR_STAR, STAR, polar(8.3, -132 * DEG, STAR), 1, 1);
export const HOUR_JUMPER_SPRING = jumperSpring(HOUR_JUMPER, 4.2, 4.7);

// ────────────────────────────────────────────────────────────────────────────
// 2. 접촉 — 각은 핑거가 스타 쪽을 똑바로 본 때부터 더 돈 만큼(rad, 시계 방향)이다
// ────────────────────────────────────────────────────────────────────────────

const PITCH = starPitch(HOUR_STAR);
const TOWARD_INDEX = direction(STAR, INDEX);
/** 핑거가 past만큼 지났을 때의 방향(rad). */
const fingerAngle = (past: number): number => direction(INDEX, STAR) - past;
export const hourFingerLoop = (): Pt[] => fingerLoop(HOUR_FINGER.reach, HOUR_FINGER.root, HOUR_FINGER.half, HOUR_FINGER.tip);
/** 핑거와 스타의 이가 떨어져 있는지. step은 스타가 앉은 자리에서 나아간 칸이다. */
const clear = (past: number, step: number): boolean => (
  clearOfTeeth(HOUR_STAR, STAR, TOWARD_INDEX, HOUR_JUMPER.seat + step * PITCH, [placed(hourFingerLoop(), fingerAngle(past), INDEX)])
);

const REACH = { from: -20 * DEG, to: 40 * DEG, steps: 1200 } as const;
const pastAt = (i: number): number => REACH.from + ((REACH.to - REACH.from) * i) / REACH.steps;
/** 앉아 있던 스타를 핑거가 밀어 놓는 자리(칸). */
const PUSHED = Array.from({ length: REACH.steps + 1 }, (_, i) => {
  let step = 0;
  while (step < 1 && !clear(pastAt(i), step)) step += 0.0005;
  return step;
});
/** 점퍼의 부리가 이끝을 넘는 때의 핑거와 스타. */
const JUMP_INDEX = PUSHED.findIndex((s) => s > HOUR_JUMPER.peak);
const JUMP_AT = pastAt(JUMP_INDEX);
const JUMP_FROM = PUSHED[JUMP_INDEX];
/** 튀는 스타가 step까지 왔을 때, 뒤따라온 이가 핑거의 등을 밀어 놓는 자리(rad). */
const KICKS = Array.from({ length: 61 }, (_, i) => JUMP_FROM + ((1 - JUMP_FROM) * i) / 60)
  .reduce<number[]>((out, step) => {
    let past = out[out.length - 1] ?? JUMP_AT;
    while (!clear(past, step)) past += 0.0002;
    return [...out, past];
  }, []);
const KICKED = KICKS[KICKS.length - 1];
/** 밀려난 핑거가 빠져나가며 새로 앉은 스타를 조금 더 밀었다 놓는 만큼(칸). */
const LEFT = Array.from({ length: REACH.steps + 1 }, (_, i) => {
  let step = 0;
  while (pastAt(i) > KICKED + 1e-6 && step < 1 && !clear(pastAt(i), 1 + step)) step += 0.0005;
  return step;
});
const read = (table: readonly number[], past: number): number => readTable(table, (past - REACH.from) / (REACH.to - REACH.from));

/** 스타가 튀는 때는 정각의 이만큼 앞이다(초). 바늘 열의 유격과 박자를 덮을 만큼 두고, 그 사이의 값은 서프라이즈 피스가 지킨다. */
export const HOUR_JUMP_LEAD = 6;
/** 점퍼가 이끝에서 다음 골까지 스타를 당기는 시간(초). */
export const HOUR_SNAP = 0.03;
/** 핑거가 정각에 와 있는 자리(rad). */
const ON_THE_HOUR = JUMP_AT + (HOUR_JUMP_LEAD / 3600) * TWO_PI;
/** 정각에 핑거가 서야 하는 방향(rad). 이송 휠에 이 각으로 박는다. */
export const HOUR_FINGER_ANGLE = fingerAngle(ON_THE_HOUR);
/** 스타가 튀며 핑거를 앞으로 밀어 내는 각(rad). 서프라이즈 피스도 그만큼 앞선다. */
export const SURPRISE_KICK = KICKED - JUMP_AT;

export interface HourIndex {
  /** 0시부터 스타가 넘어온 칸수. 소수부는 밀리거나 튀는 중이라는 뜻이다. */
  steps: number;
  /** 쿼터 아버보다 앞서 있는 서프라이즈 피스의 각(rad). 아버가 따라잡으면 0이다. */
  kick: number;
}

/** 스네일의 계단 모서리가 부리를 지나는 스타의 자리(칸). */
export const HOUR_EDGE = 0.87;
/** 떨어져 있는 랙에 막혀 기다리는 스타가 가장 멀리 가 있는 자리(칸). 스네일의 벽이 시 랙의 부리에 닿기 전이다. */
const HELD_AT = HOUR_EDGE - 0.06;

/**
 * 쿼터 아버가 0시부터 turns바퀴 돌았을 때의 시 스타와 서프라이즈 피스. held면 아직 떨어져 있는 랙의 부리가 서프라이즈 피스의 턱을 막아,
 * 뒤따라온 이가 핑거의 등에 기댄 채 스타가 기다린다.
 */
export function hourIndexAt(turns: number, held = false): HourIndex {
  const hour = Math.round(turns);
  const past = ON_THE_HOUR + (turns - hour) * TWO_PI;
  const since = ((past - JUMP_AT) / TWO_PI) * 3600;
  if (since < 0) return { steps: hour - 1 + read(PUSHED, past), kick: 0 };
  if (held) return { steps: hour - 1 + Math.min(HELD_AT, JUMP_FROM + (1 - JUMP_FROM) * (KICKS.filter((k) => k <= past).length - 1) / (KICKS.length - 1)), kick: 0 };
  const flown = Math.min(1, since / HOUR_SNAP) ** 2;
  const kick = Math.max(0, readTable(KICKS, flown) - past);
  return {
    steps: hour - 1 + JUMP_FROM + (1 - JUMP_FROM) * flown + (flown < 1 ? 0 : read(LEFT, past + kick)), kick,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 서프라이즈 피스 — 이송 피니언과 핀 둘로 한 몸이고, 쿼터 아버에는 헐겁게 끼워져 스네일의 홈이 핀을 민다
// ────────────────────────────────────────────────────────────────────────────

/** 핀의 자리(쿼터 아버에서 mm)와 반지름, 홈과의 틈, 홈이 앞쪽으로 더 남기는 각(rad). */
export const SURPRISE_PIN = { at: 2.15, radius: 0.22, play: 0.01, spare: 1.5 * DEG } as const;
/** 핀 둘의 방위(쿼터 아버의 정각 자세, rad). */
export const SURPRISE_PINS = [70 * DEG, 250 * DEG] as const;

/** 스네일에 뚫는 홈(정각 자세, 반시계). 뒤 끝이 핀을 밀고, 스타가 튀면 핀이 앞 끝 쪽으로 간다. */
export function surpriseSlot(azimuth: number): Pt[] {
  const { at, radius, play, spare } = SURPRISE_PIN;
  const half = radius + play;
  const ends = [azimuth, azimuth + SURPRISE_KICK + spare];
  const cap = (a: number, side: 1 | -1): Pt[] => (
    Array.from({ length: 9 }, (_, i) => polar(half, a + (side > 0 ? 0 : Math.PI) + (Math.PI * i) / 8, polar(at, a)))
  );
  const inner = Array.from({ length: 3 }, (_, i) => polar(at - half, ends[1] + ((ends[0] - ends[1]) * (i + 1)) / 4));
  const outer = Array.from({ length: 3 }, (_, i) => polar(at + half, ends[0] + ((ends[1] - ends[0]) * (i + 1)) / 4));
  return [...cap(ends[0], -1), ...outer, ...cap(ends[1], 1), ...inner];
}

/** 정각의 계단 하나를 앞당겨 덮는 턱의 너비와 깊이, 턱을 허브에 잇는 팔의 폭과 팔이 턱의 앞쪽 끝에서 물러난 거리(mm). */
const LOBE = { width: 0.56, depth: 0.7, arm: 0.5, back: 0.06, hub: 2.55 } as const;

/** 서프라이즈 피스의 판 하나: 핀 둘을 싣는 허브와, 방위 edge에서 끝나는 반지름 radius의 턱(정각 자세). */
export function surpriseLoops(edge: number, radius: number): Loop[] {
  const span = LOBE.width / radius;
  const arc = (r: number, from: number, to: number): Pt[] => Array.from({ length: 5 }, (_, i) => polar(r, from + ((to - from) * i) / 4));
  // 깊이 떨어진 부리가 턱 앞으로 지나므로 팔은 어느 반지름에서도 턱의 앞쪽 끝보다 뒤에 있다.
  const behind = (r: number): Pt => polar(r, edge - Math.asin((LOBE.arm / 2 + LOBE.back) / r));
  return [
    discLoop([0, 0], LOBE.hub), capsuleLoop(behind(LOBE.hub - 0.3), behind(radius - LOBE.depth + 0.05), LOBE.arm),
    [...arc(radius, edge - span, edge), ...arc(radius - LOBE.depth, edge, edge - span)],
  ];
}
/** 앞선 서프라이즈 피스의 턱이, 정각의 계단 모서리보다 turns(rad)만큼 앞에 있는 자리까지 덮는지. */
export const surpriseCovers = (kick: number, ahead: number): boolean => ahead > 0 && ahead < kick;
