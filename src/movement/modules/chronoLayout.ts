// 라트라팡트 크로노그래프의 축 자리·접촉 윤곽과, 그 윤곽이 맞닿아 정하는 각(형상과 키네마틱스가 같은 값을 쓴다)
import { gearInfo } from '../../geometry/involuteGear';
import {
  circleMeet, convexGap, direction, distance, loopDistance, polar, settle, supportDistance, turn, turnLoop, type Loop, type Pt,
} from './planarContact';

const TWO_PI = Math.PI * 2;
export const DEG = Math.PI / 180;

export const wrap2pi = (a: number): number => ((a % TWO_PI) + TWO_PI) % TWO_PI;
/** 각도를 (−π, π]로 감는다. */
export function wrapPi(a: number): number {
  const w = wrap2pi(a);
  return w > Math.PI ? w - TWO_PI : w;
}

/** 맞닿는 두 면 사이에 남기는 틈(mm). 감사 허용 오차(0.01)보다 작다. */
export const CONTACT_GAP = 0.005;

// ── 층과 잇수 ───────────────────────────────────────────────────────────────

/**
 * 크로노그래프 층 z 슬라이스(mm). 크로노 휠 브릿지 밑면(−11.4)과 뒤 메인 플레이트 안쪽 면(−13.2) 사이를 두께 0.22 슬라이스 6장으로
 * 나눴다. s1 = 스플릿 역행 스네일·레버, s2 = 스플릿 휠·집게, s3 = 스플릿 결합부·아이솔레이터·시 카운터 스타와 그 핑거,
 * s4 = 메인 역행 스네일·레버·분 카운터 스타와 그 핑거, s5 = 하트캠 셋·해머·클러치 캐리어·구동 휠, s6 = 전달 휠·클러치·센터 휠·브레이크.
 * 같은 슬라이스에 있는 부품끼리만 맞닿고, 동축 부품은 다른 슬라이스로 나눈다.
 */
export const CHRONO_SLICE = {
  s1: -11.53, s2: -11.81, s3: -12.09, s4: -12.37, s5: -12.65, s6: -12.93,
} as const;
/** 슬라이스 두께(mm). */
export const CHRONO_THICKNESS = 0.22;

/** 전달·클러치·센터 휠과 역행 부채꼴의 모듈(mm). */
export const CHRONO_MODULE = 0.2;
/** 4번 휠 축의 구동 휠(30)–전달 피니언(10) 단의 모듈(mm). */
export const CHRONO_DRIVE_MODULE = 0.25;
/** 스플릿 휠 테의 이 모듈(mm). 집게가 무는 톱니라 아주 잘다. */
export const CHRONO_SPLIT_MODULE = 0.1;

/**
 * 잇수. 4번 휠은 시간당 20회전(3분/회전)이라 크로노 센터 휠(1분/회전)까지 3배 증속이 필요하다.
 * 구동 휠 30 → 전달 피니언 10이 그 3배이고, 뒤의 휠들은 잇수비가 서로 상쇄돼 전달 휠과 센터 휠이 같은 40날이면 1:1이다.
 */
export const CHRONO_TEETH = {
  driveWheel: 30, transmissionPinion: 10, transmission: 40, drivingWheel: 46, clutch: 24, chronoCenter: 40, minuteIdler: 40,
  splitWheel: 84, minuteStar: 60, hourStar: 12, retroSector: 60, retroPinion: 10,
} as const;
const T = CHRONO_TEETH;
const centers = (z1: number, z2: number, m: number = CHRONO_MODULE): number => ((z1 + z2) * m) / 2;
const tipOf = (teeth: number, module: number): number => gearInfo({ module, teeth, thickness: 1 }).tipRadius;

// ── 축 자리 ─────────────────────────────────────────────────────────────────

/** 크로노 센터 아버. 뒤 플레이트 컷아웃 안이라 뒤에서 기구가 그대로 보인다. */
const CENTER: Pt = [0, 16];
/** 분·시 카운터와 역행 피니언 둘의 아버. 위 끝에서 바늘로 가는 기어 열(핸드 웍스)이 시작되는 자리다. */
const MINUTE: Pt = [10.5, 16];
const HOUR: Pt = [18.96, 12.92];
const MAIN_PINION: Pt = [-10, 16];
const SPLIT_PINION: Pt = [0, 6];
/** 4번 휠 아버. 크로노 구동 휠이 여기에 동축으로 얹힌다. */
const FOURTH: Pt = [10.88, -11.84];
// 전달 휠 셋은 투르비용 축에서 13.4 넘게 떨어져 뒤 다이얼 개구부(반지름 8.7) 밖에 머문다.
const TRANSMISSION_D: Pt = [-6.3351, -1.2516];
const TRANSMISSION_A = polar(centers(T.driveWheel, T.transmissionPinion, CHRONO_DRIVE_MODULE), 133 * DEG, FOURTH);
const TRANSMISSION_C = circleMeet(TRANSMISSION_A, centers(T.transmission, T.transmission), TRANSMISSION_D, centers(T.transmission, T.transmission));
const DRIVING = polar(centers(T.transmission, T.drivingWheel), 88.233 * DEG, TRANSMISSION_D);
/** 물린 자리의 클러치 휠. 구동 휠과 센터 휠에 함께 물린다. */
const CLUTCH = circleMeet(DRIVING, centers(T.drivingWheel, T.clutch), CENTER, centers(T.clutch, T.chronoCenter));

/** assembly.ts의 컬럼 휠 좌표. [0] 시작/정지, [1] 스플릿, [2] 귀령. */
export const COLUMN_WHEEL_POS: readonly Pt[] = [[-14, 24], [0, 30], [14, 24]];
/** 시작/정지 컬럼 휠을 따라 도는 상태 디스크의 축과, 푸셔 한 번에 디스크가 도는 각(도). */
export const CHRONO_STATE = { shaft: [-18.65, 28.044], step: 60 } as const;

// ── 컬럼 휠을 타는 레버 여섯 ────────────────────────────────────────────────

/** 컬럼 휠의 기둥이 선 고리의 바깥·안쪽 반지름(mm). */
const PILLAR = { outer: 2.555, inner: 1.75 } as const;
/** 푸셔 한 번에 컬럼 휠이 도는 각(rad). */
export const COLUMN_STEP = 30 * DEG;
/**
 * 컬럼 휠 셋의 기둥 수와 기둥의 반각(rad), 도는 방향. 기둥 i의 중심은 i × 360°/pillars다. 크라운 푸셔는 시작/정지 휠과 귀령 휠을 늘 함께
 * 밀어 세 번에 한 주기를 돈다. 시작/정지 휠은 작동 중에만 레버 밑에 기둥이 오고, 귀령 휠은 0점에서만 해머 밑에 골이 온다. 골이 넓은
 * 시작/정지 휠에는 레버 부리가 너무 깊이 떨어지지 않게 받치는 허브(hub, 반지름)가 있다.
 */
export const COLUMNS: readonly { pillars: number; half: number; spin: 1 | -1; hub?: number }[] = [
  { pillars: 4, half: 15 * DEG, spin: 1, hub: 1.22 }, { pillars: 6, half: 15 * DEG, spin: -1 }, { pillars: 4, half: 30 * DEG, spin: 1 },
];
/** 레버 부리가 기둥에 닿는 높이(mm). 기둥은 z −7.71 ~ −6.58에 있다. */
export const COLUMN_CONTACT_Z = -7.2;
/** 부리의 쐐기: 끝의 반폭, 가장 넓은 자리까지의 길이와 반폭, 몸통 반폭과 부리 전체 길이(mm). 반각은 25°다. */
export const BEAK = { tip: 0.05, wedge: 1.45, wide: 0.05 + 1.45 * Math.tan(25 * DEG), neck: 0.35, length: 2.3 } as const;

/**
 * 컬럼 휠을 타는 레버. 각 0은 부리가 기둥 위에 올라앉은 자세이고, 골이 오면 스프링이 bias 쪽으로 돌려 넣는다.
 * limit을 주면 골 바닥에 앉기 전에 레버의 다른 끝(브레이크 패드·집게·해머)이 먼저 닿아 그 각에서 선다.
 */
export interface ColumnLever {
  column: 0 | 1 | 2;
  pivot: Pt;
  /** 각 0에서 부리를 레버 판까지 이어 주는 발 기둥의 자리. */
  post: Pt;
  /** 컬럼 휠 축에서 부리가 닿는 방위(rad). */
  azimuth: number;
  bias: 1 | -1;
  limit?: number;
  /** 부리를 컬럼 휠의 반지름 방향에서 기울인 각(rad). 레버가 도는 방향에 맞춰 기둥이 부리를 곧게 밀게 한다. */
  tilt?: number;
}

/** 각 0에서의 부리 윤곽(무브먼트 좌표). */
export function beakLoop(l: ColumnLever): Pt[] {
  const axis = COLUMN_WHEEL_POS[l.column];
  const tip = PILLAR.outer + CONTACT_GAP;
  const at = (out: number, side: number): Pt => turn(turn([tip + out, side], l.tilt ?? 0, [tip, 0]), l.azimuth, [0, 0]);
  return [
    at(0, BEAK.tip), at(0, -BEAK.tip), at(BEAK.wedge, -BEAK.wide), at(BEAK.length, -BEAK.neck), at(BEAK.length, BEAK.neck), at(BEAK.wedge, BEAK.wide),
  ].map((p): Pt => [p[0] + axis[0], p[1] + axis[1]]);
}

/** 기둥 하나의 바깥 호(바퀴 좌표)와 허브. 넓은 기둥도 볼록하게, 안쪽은 곧은 변으로 닫는다. */
const pillarLoops = COLUMNS.map(({ half }): Pt[] => {
  const loop: Pt[] = [];
  for (let k = 0; k <= 24; k += 1) loop.push(polar(PILLAR.outer, -half + (k / 12) * half));
  loop.push(polar(PILLAR.inner, half), polar(PILLAR.inner, -half));
  return loop;
});

const beaks = new Map<ColumnLever, Pt[]>();
/** 레버마다 마지막으로 푼 자세. 컬럼 휠은 조작할 때만 돈다. */
const lastAngles = new Map<ColumnLever, { column: number; angle: number }>();
/** 컬럼 휠이 columnAngle(조립 위상 포함)에 섰을 때 레버의 각(rad, 부호 포함). */
export function columnLeverAngle(l: ColumnLever, columnAngle: number): number {
  const last = lastAngles.get(l);
  if (last?.column === columnAngle) return last.angle;
  let beak = beaks.get(l);
  if (!beak) beaks.set(l, beak = beakLoop(l));
  const loop = beak;
  const axis = COLUMN_WHEEL_POS[l.column];
  const { pillars: count, hub } = COLUMNS[l.column];
  // 부리 앞뒤의 기둥 셋만 본다.
  const pitch = TWO_PI / count;
  const near = Math.round((l.azimuth - columnAngle) / pitch);
  const pillars = [near - 1, near, near + 1].map((k) => (
    turnLoop(pillarLoops[l.column], columnAngle + k * pitch).map((p): Pt => [p[0] + axis[0], p[1] + axis[1]])));
  if (hub) pillars.push(Array.from({ length: 48 }, (_, k): Pt => polar(hub, (k / 48) * TWO_PI, axis)));
  const clear = (a: number): boolean => {
    const b = turnLoop(loop, a, l.pivot);
    return pillars.every((p) => convexGap(b, p) > 0);
  };
  const angle = settle(-l.bias * 0.002, l.bias * (l.limit ?? 0.35), clear);
  lastAngles.set(l, { column: columnAngle, angle });
  return angle;
}

/** 클러치 캐리어의 부리는 피벗에서 기둥 둘레에 그은 접선의 접점에 닿는다. 그래야 골로 곧장 들어가 클러치 이가 다 빠진다. */
const CLUTCH_AZIMUTH = direction(COLUMN_WHEEL_POS[0], DRIVING) + Math.acos(PILLAR.outer / distance(DRIVING, COLUMN_WHEEL_POS[0]));
/** 클러치 캐리어: 기둥이 발을 밀어 물리고, 골이 오면 스프링이 뺀다. */
export const CLUTCH_LEVER: ColumnLever = { column: 0, pivot: DRIVING, post: [-8.8, 24.6], azimuth: CLUTCH_AZIMUTH, bias: 1 };

/** 브레이크: 골에서 스프링이 패드를 센터 휠 이끝에 붙이고, 기둥이 발을 밀면 뜬다. */
export const BRAKE_PIVOT: Pt = [-7.15, 21.35];
/** 패드(반지름 0.4)의 중심. 물렸을 때의 자리다. */
export const BRAKE_PAD_RADIUS = 0.4;
const BRAKE_AZIMUTH = CLUTCH_AZIMUTH + 270 * DEG;
/** 패드가 센터 휠에 닿을 때까지 기둥에서 내려오는 각(rad). 부리가 골에 0.8mm 들어간 자리다. */
const BRAKE_DROP = 0.8 / distance(BRAKE_PIVOT, polar(PILLAR.outer, BRAKE_AZIMUTH, COLUMN_WHEEL_POS[0]));
export const BRAKE_LEVER: ColumnLever = {
  column: 0, pivot: BRAKE_PIVOT, post: turn([-10.4, 22.2], BRAKE_DROP, BRAKE_PIVOT), azimuth: BRAKE_AZIMUTH, bias: -1, limit: BRAKE_DROP, tilt: -12 * DEG,
};
export const BRAKE_PAD: Pt = polar(tipOf(T.chronoCenter, CHRONO_MODULE) + CONTACT_GAP + BRAKE_PAD_RADIUS, 118 * DEG, CENTER);

/** 집게: 골에서 스프링이 두 팔의 안쪽 모서리를 스플릿 휠 이끝에 붙이고, 기둥이 발을 밀면 벌어진다. 부리가 0.4만 들어가도 문다. */
export const CLAMP_ARM = { x: 4.81, width: 0.8 } as const;
const splitTip = tipOf(T.splitWheel, CHRONO_SPLIT_MODULE);
function clampLever(pivot: Pt, post: Pt, azimuth: number, bias: 1 | -1): ColumnLever {
  // 곧은 안쪽 모서리에서 스플릿 휠 축까지의 거리가 이끝 반지름이 되는 각을 찾는다.
  const edge = CLAMP_ARM.x - CLAMP_ARM.width / 2;
  const side = -bias; // 왼 집게(bias −1)는 +x 쪽을 본다.
  const inner = side > 0 ? -edge : edge;
  const gap = (a: number): number => side * (turn(CENTER, -bias * a, pivot)[0] - inner);
  return { column: 1, pivot, post, azimuth, bias, limit: settle(0, 0.12, (a) => gap(a) > splitTip + CONTACT_GAP) };
}
export const CLAMP_LEFT_LEVER = clampLever([-7.2, 11.5], [-3.3, 26.5], Math.PI, -1);
export const CLAMP_RIGHT_LEVER = clampLever([3.5, 9.5], [3.9, 26.4], 0, 1);

/**
 * 아이솔레이터: 골에 떨어지면 멈춤쇠가 아이솔레이터 링의 이를 걸어 링을 돌리고, 기둥이 발을 밀면 링을 놓고 물러난다. 집게보다 골을
 * 5° 먼저 떠나므로, 롤러가 결합 캠에 다시 앉은 뒤에 집게가 열린다. 골의 가운데를 지날 때 더 깊이 떨어지지 않게 멈춤 핀(limit)이 받친다.
 */
export const ISOLATOR_PIVOT: Pt = [-1.4, 25.4];
export const ISOLATOR_LEVER: ColumnLever = { column: 1, pivot: ISOLATOR_PIVOT, post: [2.24, 24.98], azimuth: -56 * DEG, bias: 1, limit: 0.24 };

/** 리셋 해머: 골에 떨어지는 순간 스프링이 세 면을 하트캠 셋에 함께 붙인다. */
export const HAMMER_PIVOT: Pt = [9.6, 24.9];
export const HAMMER_LEVER: ColumnLever = { column: 2, pivot: HAMMER_PIVOT, post: [9.6, 23.9], azimuth: 210 * DEG, bias: 1, limit: 0.17 };

/**
 * 컬럼 휠의 조립 위상(rad). 0점에서 시작/정지 휠은 클러치 발에서 한 걸음 뒤에 기둥을, 스플릿 휠은 집게 발 앞에 기둥을, 귀령 휠은
 * 해머 발 앞에 골을 둔다.
 */
export const COLUMN_PHASE: readonly number[] = [CLUTCH_AZIMUTH - COLUMN_STEP, 0, HAMMER_LEVER.azimuth + 45 * DEG];

// ── 더블 역행 초침: 스네일 → 레버 → 부채꼴 → 피니언 ─────────────────────────

/** 더블 역행 스케일 시작각(시계 각도, 도). 앞면 다이얼의 두 부채꼴과 같은 값이다. */
export const RETRO_MAIN_START_DEG = 135;
export const RETRO_SPLIT_START_DEG = 315;
/** 부채꼴 폭(도). */
export const RETRO_SPAN_DEG = 90;

/** 스네일 한 바퀴에 역행 레버가 흔들리는 각(rad). 부채꼴 60날이 피니언 10날을 6배로 돌려 바늘 90°가 된다. */
export const RETRO_SWEEP = (RETRO_SPAN_DEG * DEG * T.retroPinion) / T.retroSector;
/** 역행 레버: 피벗~부리 팔 길이, 부리 끝의 둥근 반지름, 0초에서 부리 끝 중심의 캠 반지름(mm). */
export const RETRO = { arm: 8, tip: 0.05, low: 1.25 } as const;

/** 메인 역행 레버의 피벗(메인 피니언과 부채꼴의 축간거리 7.0). 스플릿 쪽은 같은 짜임을 센터 아버 둘레로 90° 돌린 것이다. */
const MAIN_RETRO_PIVOT = circleMeet(MAIN_PINION, centers(T.retroSector, T.retroPinion), CENTER, 8.28);
const SPLIT_RETRO_PIVOT = turn(MAIN_RETRO_PIVOT, Math.PI / 2, CENTER);
/** 0초에 부리 끝이 놓이는, 피벗에서 본 방향(rad). 아래 풀이는 모두 메인 레버의 좌표로 한다. */
const RETRO_LOW_DIR = direction(MAIN_RETRO_PIVOT, circleMeet(MAIN_RETRO_PIVOT, RETRO.arm, CENTER, RETRO.low, -1));

/** 레버가 a(0 ~ −RETRO_SWEEP)일 때 부리 끝 중심. */
const retroTip = (a: number): Pt => polar(RETRO.arm, RETRO_LOW_DIR + a, MAIN_RETRO_PIVOT);
/** 스네일이 u바퀴(시계 방향) 돌았을 때, 무브먼트 좌표의 점을 스네일에 붙은 좌표로 옮긴다. */
const intoSnail = (p: Pt, u: number): Pt => {
  const q = turn(p, TWO_PI * u, CENTER);
  return [q[0] - CENTER[0], q[1] - CENTER[1]];
};
/** 레버 각이 바퀴 수에 비례하도록 깎은 나선: 부리 끝 중심이 지나는 길에서 끝 반지름만큼 안쪽. */
function retroSpiral(u: number): Pt {
  const h = 1e-5;
  const p = intoSnail(retroTip(-RETRO_SWEEP * u), u);
  const a = intoSnail(retroTip(-RETRO_SWEEP * (u - h)), u - h);
  const b = intoSnail(retroTip(-RETRO_SWEEP * (u + h)), u + h);
  const len = distance(a, b);
  return [p[0] - (RETRO.tip * (b[1] - a[1])) / len, p[1] + (RETRO.tip * (b[0] - a[0])) / len];
}
const cornerInWorld = (k: Pt, u: number): Pt => turn([k[0] + CENTER[0], k[1] + CENTER[1]], -TWO_PI * u, CENTER);
/** 나선이 끝나는 바퀴 수. 부리가 그 모서리를 굴러 넘어 정확히 60초에 떨어진다. */
export const RETRO_EDGE = settle(0.95, 1, (u) => (
  distance(cornerInWorld(retroSpiral(u), 1), MAIN_RETRO_PIVOT) < RETRO.arm - RETRO.tip), 50);
const RETRO_CORNER = retroSpiral(RETRO_EDGE);

/** 스네일이 turns바퀴 돌았을 때 역행 레버의 각(rad, 0 ~ −RETRO_SWEEP). 정수 바퀴마다 벽에서 떨어져 0으로 돌아온다. */
export function retroLeverAngle(turns: number): number {
  const u = turns - Math.floor(turns + 1e-9);
  if (u <= RETRO_EDGE) return -RETRO_SWEEP * Math.max(0, u);
  const p = circleMeet(MAIN_RETRO_PIVOT, RETRO.arm, cornerInWorld(RETRO_CORNER, u), RETRO.tip, -1);
  const q = circleMeet(MAIN_RETRO_PIVOT, RETRO.arm, cornerInWorld(RETRO_CORNER, u), RETRO.tip, 1);
  const top = distance(p, CENTER) > distance(q, CENTER) ? p : q;
  return wrapPi(direction(MAIN_RETRO_PIVOT, top) - RETRO_LOW_DIR);
}

/** 역행 스네일의 윤곽(반시계, 축이 원점, 0초 자세의 메인 스네일). */
export function retroSnailLoop(samples: number): Pt[] {
  const loop: Pt[] = [];
  for (let i = 0; i <= samples; i += 1) loop.push(retroSpiral((RETRO_EDGE * i) / samples));
  // 벽: 부리가 떨어지는 길에서 끝 반지름보다 0.02 더 물러난 호.
  const wall = (a: number): Pt => {
    const p = polar(RETRO.arm - RETRO.tip - 0.02, RETRO_LOW_DIR + a, MAIN_RETRO_PIVOT);
    return [p[0] - CENTER[0], p[1] - CENTER[1]];
  };
  for (let i = 1; i <= 8; i += 1) loop.push(wall(-RETRO_SWEEP * (1 - i / 8) + (0.075 / RETRO.arm) * (i / 8)));
  return loop;
}

export const RETRO_LOW = RETRO_LOW_DIR;

// ── 하트캠과 해머 ───────────────────────────────────────────────────────────

/** 하트캠의 0점(노치)과 그 반대편 반지름(mm). 비탈이 이만큼 가팔라야 해머가 마찰을 이기고 어디서든 0점으로 민다. */
export const HEART_MIN_R = 1;
export const HEART_MAX_R = 2.5;
/**
 * 하트캠 극좌표 프로파일. φ=0에서 최소, φ=±π에서 최대인 나선 두 가닥이라 평평한 해머 면이 누르면 접선력이 늘 0점을 향한다.
 */
export const heartCamProfile = (phi: number): number => HEART_MIN_R + (HEART_MAX_R - HEART_MIN_R) * (Math.abs(wrapPi(phi)) / Math.PI);
const heartLoop: Pt[] = Array.from({ length: 360 }, (_, i) => polar(heartCamProfile((i / 360) * TWO_PI), (i / 360) * TWO_PI));
/** 0점에서 해머 면이 앉는 거리(mm): 노치 양옆의 두 배가 함께 닿는다. */
export const HEART_SEAT = supportDistance(heartLoop, 0);

export type CounterKey = 'center' | 'minute' | 'hour';
const COUNTERS: Readonly<Record<CounterKey, Pt>> = { center: CENTER, minute: MINUTE, hour: HOUR };

/** 해머 면 하나: 다 눌렀을 때 면이 서는 점과 바깥 법선(캠 축 → 면)의 방향. */
export function hammerFace(key: CounterKey): { point: Pt; normal: number } {
  const c = COUNTERS[key];
  // 해머가 +로 돌 때 이 자리의 면은 피벗~축 선에 수직으로 나아가 캠을 민다. 법선은 그 반대다.
  const normal = direction(HAMMER_PIVOT, c) - Math.PI / 2;
  return { point: polar(HEART_SEAT + CONTACT_GAP, normal, c), normal };
}

/** 하트캠을 아버에 끼우는 각(rad). 아버가 0점일 때 노치가 다 눌린 해머 면을 본다. */
export const heartKeying = (key: CounterKey): number => hammerFace(key).normal;

/** 해머가 hammer(rad)만큼 내려왔을 때, 0점에서 arbor(rad)만큼 돌아 있던 카운터 아버가 밀려나 서는 각. */
export function heartPushed(key: CounterKey, arbor: number, hammer: number): number {
  const face = hammerFace(key);
  const back = hammer - HAMMER_LEVER.limit!;
  const point = turn(face.point, back, HAMMER_PIVOT);
  const normal = face.normal + back;
  const c = COUNTERS[key];
  const reach = (point[0] - c[0]) * Math.cos(normal) + (point[1] - c[1]) * Math.sin(normal);
  if (reach > HEART_MAX_R) return arbor;
  // 노치가 면을 똑바로 보는 아버 각은 back이고, 다 눌리면 0이다.
  const off = wrapPi(arbor - back);
  const clear = (a: number): boolean => supportDistance(heartLoop, -a) <= reach - CONTACT_GAP + 1e-9;
  if (clear(off)) return arbor;
  return arbor + (settle(0, off, clear, 1) - off);
}

// ── 분·시 카운터: 핑거 → 스타 → 점퍼 ───────────────────────────────────────

/** 분 이송 아이들러의 축. 센터 휠과 1:1로 물려 반대로 돌고, 그 핑거가 분 스타에 닿는다. */
const MINUTE_IDLER = circleMeet(CENTER, centers(T.chronoCenter, T.minuteIdler), MINUTE, 5.95, -1);

export interface StarDrive {
  /** 핑거가 도는 축과 스타의 축. */
  finger: Pt;
  star: Pt;
  teeth: number;
  tip: number;
  root: number;
  /** 핑거 끝이 닿는 반지름, 끝의 반폭, 밑동 반폭(mm). */
  reach: number;
  point: number;
  base: number;
  /** 핑거가 도는 방향. 스타는 반대로 돈다. */
  sense: 1 | -1;
  /** 핑거 축에서 스타 축을 보는 방향에서 잰, 핑거가 스타를 다 넘긴 뒤 0점에 서는 각(rad, 진행 방향이 양수). */
  parked: number;
  /**
   * 점퍼: 끝이 앉는 방위(스타 축에서, rad), 고정단이 놓이는 쪽, 날의 길이와 폭, 끝 반지름, 날에서 끝까지의 턱 높이(mm). 날은 초 트레인이
   * 가볍게 넘길 만큼 가늘고, 해머가 아버를 미끄러뜨리는 동안 스타를 붙들 만큼 굵다.
   */
  jumper: { azimuth: number; side: 1 | -1; length: number; width: number; radius: number; head: number };
}

/** 60분 카운터 스타. 분 이송 아이들러의 핑거가 1분에 한 칸 넘긴다. */
export const MINUTE_DRIVE: StarDrive = {
  finger: MINUTE_IDLER, star: MINUTE, teeth: T.minuteStar, tip: 4.5, root: 4.2, reach: 1.5, point: 0.05, base: 0.3, sense: 1, parked: 8.5 * DEG,
  jumper: { azimuth: 4 * DEG, side: -1, length: 7, width: 0.05, radius: 0.08, head: 0.4 },
};
/** 12시간 카운터 스타. 분 아버의 핑거가 1시간에 한 칸 넘긴다. */
export const HOUR_DRIVE: StarDrive = {
  finger: MINUTE, star: HOUR, teeth: T.hourStar, tip: 3, root: 2.5, reach: 6.4, point: 0.08, base: 0.45, sense: -1, parked: 4.5 * DEG,
  jumper: { azimuth: 24 * DEG, side: -1, length: 7, width: 0.035, radius: 0.12, head: 0.7 },
};

/** 핑거의 윤곽(축이 원점, +X로 뻗는다). 밑동은 허브 안에 있다. */
export const fingerLoop = (d: StarDrive): Pt[] => [
  [0, -d.base], [d.reach - 0.02, -d.point], [d.reach, -d.point * 0.6], [d.reach, d.point * 0.6], [d.reach - 0.02, d.point], [0, d.base],
];
const starPitch = (d: StarDrive): number => TWO_PI / d.teeth;
/** 스타 윤곽(축이 원점, 골 i는 i × 피치 방위). starWheelGeometry와 같은 모양이다. */
export function starLoop(d: StarDrive): Pt[] {
  const loop: Pt[] = [];
  for (let i = 0; i < d.teeth; i += 1) loop.push(polar(d.root, i * starPitch(d)), polar(d.tip, (i + 0.5) * starPitch(d)));
  return loop;
}

/** 점퍼 끝 원이 골에 앉았을 때 그 중심의 스타 반지름. */
export function jumperSeat(d: StarDrive): number {
  const valley = Math.atan2(d.tip * Math.sin(starPitch(d) / 2), d.tip * Math.cos(starPitch(d) / 2) - d.root);
  return d.root + (d.jumper.radius + CONTACT_GAP) / Math.sin(valley);
}
/** 점퍼 날의 고정단과, 앉은 자세에서 날이 뻗는 방향(rad). 끝의 턱은 날의 스타 쪽으로 head만큼 나온다. */
export function jumperMount(d: StarDrive): { foot: Pt; angle: number } {
  const { azimuth, side, length, head } = d.jumper;
  const tip = polar(jumperSeat(d) + head, azimuth, d.star);
  const angle = azimuth - side * (Math.PI / 2);
  return { foot: polar(-length, angle, tip), angle };
}
/** 스타가 골에 앉은 자리에서 off(rad)만큼 돌아가 있을 때 점퍼 날이 고정단에서 젖혀지는 각(rad, 앉은 자세가 0). */
export function jumperLift(d: StarDrive, off: number): number {
  const { foot } = jumperMount(d);
  const seat = polar(jumperSeat(d), d.jumper.azimuth, d.star);
  const p = starPitch(d);
  const local: Loop = [-1, 0, 1, 2].flatMap((i): Pt[] => [polar(d.root, (i - 0.5 - 0.5) * p), polar(d.tip, (i - 0.5) * p)]);
  const star = [d.star, ...turnLoop(local, d.jumper.azimuth + off - Math.round(off / p) * p).map((q): Pt => [q[0] + d.star[0], q[1] + d.star[1]])];
  // 날을 스타에서 떼는 쪽. 고정단에서 끝을 보는 팔이 바깥으로 물러난다.
  const out = d.jumper.side;
  const clear = (a: number): boolean => loopDistance(turn(seat, a, foot), star) >= d.jumper.radius;
  return settle(out * 0.2, 0, clear);
}

/** 핑거가 스타를 한 칸 넘기는 길: lead(핑거가 두 축을 잇는 선을 지난 각, 진행 방향이 양수) 간격 STEP마다 스타가 간 칸 수(0~1). */
interface StarPath { from: number; steps: readonly number[]; snap: number }
const PATH_STEP = 0.05 * DEG;
const paths = new Map<StarDrive, StarPath>();
/**
 * 핑거를 조금씩 돌리며 스타를 따라간다. 스타는 핑거가 든 이 사이에 갇힌 채 점퍼에 밀려, 반 칸까지는 뒤의 골로 버티고 넘어서면 앞의
 * 골로 나아가다 다음 이가 핑거 등에 닿아 멈춘다.
 */
function starPath(d: StarDrive): StarPath {
  const known = paths.get(d);
  if (known) return known;
  const line = direction(d.finger, d.star);
  const p = starPitch(d);
  // 스타가 핑거를 보는 쪽의 이만 본다.
  const back = Math.round((line + Math.PI - d.jumper.azimuth) / p);
  const teeth = Array.from({ length: 9 }, (_, i) => back - 5 + i).map((i): Pt[] => [
    polar(d.root * 0.9, (i + 0.5) * p + d.jumper.azimuth), polar(d.root, i * p + d.jumper.azimuth),
    polar(d.tip, (i + 0.5) * p + d.jumper.azimuth), polar(d.root, (i + 1) * p + d.jumper.azimuth),
  ]);
  const clearAt = (lead: number) => {
    const finger = turnLoop(fingerLoop(d), line + d.sense * lead).map((q): Pt => [q[0] + d.finger[0], q[1] + d.finger[1]]);
    return (s: number): boolean => teeth.every((t) => (
      convexGap(finger, turnLoop(t, -d.sense * s * p).map((q): Pt => [q[0] + d.star[0], q[1] + d.star[1]])) > CONTACT_GAP));
  };
  const from = -12 * DEG;
  const steps: number[] = [];
  let s = 0;
  let snap = d.parked;
  for (let lead = from; lead <= d.parked + 1e-9; lead += PATH_STEP) {
    const clear = clearAt(lead);
    if (!clear(s)) {
      let push = 0;
      do push += 0.005; while (!clear(s + push) && push < 1);
      s = settle(s + push, s + push - 0.005, clear, 1);
    }
    const valley = s > 0.5 ? 1 : 0;
    if (valley === 1 && snap === d.parked) snap = lead;
    s = settle(s, valley, clear, 200);
    steps.push(s);
  }
  const path = { from, steps, snap };
  paths.set(d, path);
  return path;
}

/** 핑거가 스타를 반 칸 넘겨 점퍼가 앞으로 채 가기 시작하는 순간의 lead(rad). 뒤이어 0점(parked)에 선다. */
export const snapLead = (d: StarDrive): number => starPath(d).snap;
/** 핑거가 0점에서 turns바퀴(진행 방향이 양수) 돌았을 때 스타가 넘어간 칸 수. 넘어가는 도중은 소수다. */
export function starSteps(d: StarDrive, turns: number): number {
  const n = Math.floor(turns + 0.5);
  /** 가장 가까운 0점에서 잰 lead. */
  const lead = d.parked + (turns - n) * TWO_PI;
  if (lead >= d.parked - 1e-9) return n;
  const { from, steps } = starPath(d);
  const at = (lead - from) / PATH_STEP;
  if (at <= 0) return n - 1;
  const i = Math.min(Math.floor(at), steps.length - 2);
  return n - 1 + steps[i] + (steps[i + 1] - steps[i]) * Math.min(1, at - i);
}

// ── 스플릿 결합부: 결합 캠 → 롤러 레버 ← 아이솔레이터 링 ────────────────────

/**
 * 스플릿 휠에 실린 결합부(mm, 스플릿 휠 축이 원점, 홈에 앉은 롤러가 +X에 있다). 메인 아버의 결합 캠은 한 방향으로만 커지는 나선이라,
 * 집게를 풀면 롤러가 나선을 타고 내려가며 스플릿 휠을 늘 앞으로 돌려 메인 바늘을 따라잡고, 끝에서 홈에 떨어져 함께 돈다.
 */
export const COUPLING = {
  /** 홈 바닥, 홈을 나오자마자, 나선 끝의 캠 반지름과 롤러 반지름. */
  notch: 0.78, low: 0.95, high: 1.85, roller: 0.25,
  /** 롤러 레버의 피벗과 꼬리 끝(링의 턱이 미는 자리), 그 둥근 반지름. */
  pivot: [1.9, 2.1] as Pt, tail: [0.95, 2.98] as Pt, tailRadius: 0.15,
  /** 아이솔레이터 링의 잇수와 이끝·이뿌리·안쪽 반지름. */
  ringTeeth: 90, ringTip: 4, ringRoot: 3.72, ringInner: 3.35,
  /**
   * 링 안쪽으로 솟은 턱(방위 rad, 높이 mm): 가파른 비탈을 다 오르면 롤러가 나선 끝보다 높이 들리고, 그 뒤로도 완만하게 솟아 멈춤쇠가
   * 물러나면 꼬리가 링을 되돌린다.
   */
  ramp: [[77, 0], [90, 0.7], [102, 0.8], [116, 0]] as const,
} as const;
const ROLLER_SEAT_X = COUPLING.notch + COUPLING.roller + CONTACT_GAP;
/** 홈에 앉은 롤러의 중심. */
export const ROLLER_SEAT: Pt = [ROLLER_SEAT_X, 0];

/** 결합 캠의 윤곽(메인 아버 축이 원점, 홈이 +X). */
export function couplingLoop(samples: number): Pt[] {
  const { roller, low, high, pivot } = COUPLING;
  const loop: Pt[] = [];
  const pocket = roller + CONTACT_GAP;
  const swing = distance(pivot, ROLLER_SEAT);
  // 벽: 롤러가 레버 피벗 둘레로 오르내리는 길에서 롤러 반지름만큼 물러난 호.
  const wallDir = direction(pivot, ROLLER_SEAT);
  const wall = (a: number): Pt => polar(swing + pocket, wallDir + a, pivot);
  // 홈: 벽이 끝나는 자리에서 롤러를 감싸고 돌아 나선이 시작하는 모서리까지.
  const lip = Math.acos((low * low - ROLLER_SEAT_X ** 2 - pocket ** 2) / (2 * ROLLER_SEAT_X * pocket));
  for (let i = 0; i <= 12; i += 1) loop.push(polar(pocket, wallDir - ((wallDir + TWO_PI - lip) * i) / 12, ROLLER_SEAT));
  const start = direction([0, 0], loop[loop.length - 1]);
  let top = 0;
  while (Math.hypot(...wall(top)) < high) top += 0.002;
  const end = TWO_PI + direction([0, 0], wall(top));
  for (let i = 1; i <= samples; i += 1) {
    const phi = start + ((end - start) * i) / samples;
    loop.push(polar(low + ((high - low) * (phi - start)) / (end - start), phi));
  }
  for (let i = 1; i < 8; i += 1) loop.push(wall(top * (1 - i / 8)));
  return loop;
}
const couplingCam = couplingLoop(120);

/** 아이솔레이터 링 안쪽 윤곽(축이 원점, 링 각 0). */
export function isolatorRingHole(): Pt[] {
  const { ringInner, ramp } = COUPLING;
  const rise = (deg: number): number => {
    const k = ramp.findIndex(([a]) => a > deg);
    if (k <= 0) return 0;
    const [a0, h0] = ramp[k - 1];
    const [a1, h1] = ramp[k];
    return h0 + ((h1 - h0) * (deg - a0)) / (a1 - a0);
  };
  return Array.from({ length: 180 }, (_, i) => polar(ringInner - rise(i * 2), i * 2 * DEG));
}
const ringHole = isolatorRingHole();
const RING_PITCH = TWO_PI / COUPLING.ringTeeth;
/** 아이솔레이터 링 바깥 윤곽(골 i가 i × 피치 방위). */
export function isolatorRingTeeth(): Pt[] {
  const { ringTeeth, ringTip, ringRoot } = COUPLING;
  return Array.from({ length: ringTeeth }, (_, i) => [polar(ringRoot, i * RING_PITCH), polar(ringTip, (i + 0.5) * RING_PITCH)]).flat();
}

/** 마지막으로 푼 롤러 레버의 자세. 스플릿이 함께 도는 동안에는 바뀌지 않는다. */
let lastRoller = { lag: Number.NaN, ring: 0, angle: 0 };
/** 롤러 레버의 각(rad, 홈에 앉으면 0, 들리면 +). lag은 메인이 스플릿을 앞선 각, ring은 스플릿 휠에서 본 링의 각이다. */
export function rollerLeverAngle(lag: number, ring: number): number {
  if (lastRoller.lag === lag && lastRoller.ring === ring) return lastRoller.angle;
  const { pivot, tail, roller, tailRadius } = COUPLING;
  const clear = (a: number): boolean => (
    loopDistance(turn(turn(ROLLER_SEAT, a, pivot), lag), couplingCam) >= roller
    && loopDistance(turn(turn(tail, a, pivot), -ring), ringHole) <= -tailRadius);
  lastRoller = { lag, ring, angle: settle(0.7, 0, clear) };
  return lastRoller.angle;
}

/** 스플릿 상태에서 컬럼 휠이 멈춘 자리의 아이솔레이터 각(rad). */
export const ISOLATOR_SEAT = columnLeverAngle(ISOLATOR_LEVER, COLUMN_PHASE[1] - COLUMN_STEP);
/** 멈춤쇠: 끝이 피벗에서 떨어진 거리, 끝 반폭, 쐐기 길이와 그 자리 반폭(mm). */
export const PAWL = {
  reach: distance(ISOLATOR_PIVOT, CENTER) - 3.8, tip: 0.025, wedge: 0.6, wide: 0.22,
} as const;
/** 아이솔레이터 각 0에서 멈춤쇠가 뻗는 방향(rad). 다 떨어지기 2° 앞에서 두 축을 잇는 선을 지난다. */
export const PAWL_ANGLE = direction(ISOLATOR_PIVOT, CENTER) - ISOLATOR_SEAT + 2 * DEG;
/** 멈춤쇠 팔의 폭(mm)과, 다 떨어진 팔의 옆변을 받치는 멈춤 핀의 반지름·자리. */
export const PAWL_ARM = 0.6;
export const ISOLATOR_STOP_RADIUS = 0.15;
export const ISOLATOR_STOP: Pt = polar(
  PAWL_ARM / 2 + ISOLATOR_STOP_RADIUS + CONTACT_GAP, PAWL_ANGLE + ISOLATOR_LEVER.limit! + Math.PI / 2,
  polar(3, PAWL_ANGLE + ISOLATOR_LEVER.limit!, ISOLATOR_PIVOT),
);
/** 멈춤쇠 끝의 윤곽(아이솔레이터 각 0, 무브먼트 좌표). */
export const pawlLoop = (): Pt[] => ([
  [PAWL.reach - PAWL.wedge, -PAWL.wide], [PAWL.reach, -PAWL.tip], [PAWL.reach, PAWL.tip], [PAWL.reach - PAWL.wedge, PAWL.wide],
] as Pt[]).map((p) => turn([p[0] + ISOLATOR_PIVOT[0], p[1] + ISOLATOR_PIVOT[1]], PAWL_ANGLE, ISOLATOR_PIVOT));
const pawl = pawlLoop();
/** 멈춤쇠 끝이 이끝 원에 닿기 시작하는 아이솔레이터 각(rad). */
const PAWL_ENTRY = settle(0, ISOLATOR_SEAT, (a) => (
  turnLoop(pawl, a, ISOLATOR_PIVOT).every((p) => distance(p, CENTER) > COUPLING.ringTip + CONTACT_GAP)));

/** 아이솔레이터가 isolator만큼 떨어졌을 때, split에 선 스플릿 휠에서 본 링의 각(rad, 0 이하). 멈춤쇠 바로 앞의 이를 민 만큼이다. */
export function ringAngle(isolator: number, split: number): number {
  if (isolator <= PAWL_ENTRY) return 0;
  const { ringTip, ringRoot } = COUPLING;
  const entry = direction(CENTER, turn(pawl[1], PAWL_ENTRY, ISOLATOR_PIVOT));
  // 링은 시계 방향으로 밀리므로 바로 앞의 이는 들어온 자리보다 방위가 작은 첫 이다.
  const tooth = split + (Math.ceil((entry - split) / RING_PITCH - 0.5) - 0.5) * RING_PITCH;
  const local = turnLoop([
    polar(ringRoot, tooth - RING_PITCH / 2, CENTER), polar(ringTip, tooth, CENTER), polar(ringRoot, tooth + RING_PITCH / 2, CENTER),
  ], 0);
  const finger = turnLoop(pawl, isolator, ISOLATOR_PIVOT);
  return settle(-30 * DEG, 0, (a) => convexGap(finger, turnLoop(local, a, CENTER)) > CONTACT_GAP, 60);
}

// ── 레버 스프링 ─────────────────────────────────────────────────────────────

/** 메인 역행 레버에서 부채꼴로 가는 팔 둘의 방향(rad)과 길이(mm). 앞의 팔 옆변을 리턴 스프링이 민다. */
export const RETRO_ARMS = { length: 5.3, angles: [1.5 * DEG, 14.5 * DEG].map((a) => direction(MAIN_RETRO_PIVOT, MAIN_PINION) + a) } as const;

/** 고정단에서 뻗어 끝이 레버 팔의 옆변을 미는 판스프링. 좌표는 모두 레버 각 0의 것이다. */
export interface LeverSpring {
  foot: Pt;
  length: number;
  width: number;
  /** 미는 팔의 중심선과 폭, 그 레버의 피벗. */
  arm: readonly [Pt, Pt];
  armWidth: number;
  pivot: Pt;
  /** 끝이 닿는 자리. 고정단에서 팔에 닿는 두 각 가운데 이쪽을 고른다. */
  tip: Pt;
}
const mainRetroSpring: LeverSpring = {
  foot: [-13.33, 18.14], length: 7, width: 0.06, armWidth: 0.8, pivot: MAIN_RETRO_PIVOT, tip: [-6.99, 21.09],
  arm: [MAIN_RETRO_PIVOT, polar(RETRO_ARMS.length, RETRO_ARMS.angles[0], MAIN_RETRO_PIVOT)],
};
const quarter = (p: Pt): Pt => turn(p, Math.PI / 2, CENTER);
export const LEVER_SPRINGS = {
  clutch: { foot: [-1.46, 3.86], length: 7, width: 0.08, arm: [DRIVING, CLUTCH], armWidth: 0.9, pivot: DRIVING, tip: [-5.6, 9.5] },
  brake: { foot: [-14.69, 16.64], length: 7, width: 0.08, arm: [BRAKE_PIVOT, BRAKE_LEVER.post], armWidth: 0.8, pivot: BRAKE_PIVOT, tip: [-9.4, 21.4] },
  clampLeft: {
    foot: [-7.66, 21.08], length: 7, width: 0.08, arm: [[-CLAMP_ARM.x, 14.2], [-CLAMP_ARM.x, 17.5]], armWidth: CLAMP_ARM.width,
    pivot: CLAMP_LEFT_LEVER.pivot, tip: [-5.27, 14.5],
  },
  clampRight: {
    foot: [8.31, 16.13], length: 7, width: 0.08, arm: [CLAMP_RIGHT_LEVER.pivot, [CLAMP_ARM.x, 14.2]], armWidth: CLAMP_ARM.width,
    pivot: CLAMP_RIGHT_LEVER.pivot, tip: [4.24, 10.44],
  },
  isolator: { foot: [3.7, 20.8], length: 5.5, width: 0.18, arm: [ISOLATOR_PIVOT, ISOLATOR_LEVER.post], armWidth: 0.8, pivot: ISOLATOR_PIVOT, tip: [-0.1, 24.8] },
  hammer: { foot: [13.6, 16.27], length: 7, width: 0.3, arm: [[13.9, 20.5], HAMMER_PIVOT], armWidth: 0.9, pivot: HAMMER_PIVOT, tip: [11.09, 22.65] },
  mainRack: mainRetroSpring,
  splitRack: {
    ...mainRetroSpring, foot: quarter(mainRetroSpring.foot), tip: quarter(mainRetroSpring.tip), pivot: SPLIT_RETRO_PIVOT,
    arm: [quarter(mainRetroSpring.arm[0]), quarter(mainRetroSpring.arm[1])],
  },
} satisfies Record<string, LeverSpring>;
export type SpringKey = keyof typeof LEVER_SPRINGS;

/** 레버가 lever만큼 돌았을 때 스프링이 고정단에서 뻗는 방향(rad). 끝은 팔의 옆변을 따라 미끄러진다. */
export const leverSpringAngle = (s: LeverSpring, lever: number): number => (
  bladeOnArm(s, turn(s.arm[0], lever, s.pivot), turn(s.arm[1], lever, s.pivot)));
/** 팔의 중심선이 a → b에 놓였을 때 스프링이 고정단에서 뻗는 방향(rad). */
export function bladeOnArm(s: LeverSpring, a: Pt, b: Pt): number {
  const along = direction(a, b);
  const height = (n: number): number => (s.foot[0] - a[0]) * Math.cos(n) + (s.foot[1] - a[1]) * Math.sin(n);
  /** 팔에서 스프링 쪽을 보는 법선. */
  const normal = height(along + Math.PI / 2) > 0 ? along + Math.PI / 2 : along - Math.PI / 2;
  const reach = Math.acos((s.armWidth / 2 + s.width * 0.3 + CONTACT_GAP - height(normal)) / s.length);
  const near = direction(s.foot, s.tip);
  return Math.abs(wrapPi(normal + reach - near)) < Math.abs(wrapPi(normal - reach - near)) ? normal + reach : normal - reach;
}

/** 롤러 스프링(스플릿 휠 좌표). 끝이 롤러 레버 꼬리의 안쪽 옆변을 바깥으로 밀어 롤러를 결합 캠에 붙인다. */
export const ROLLER_SPRING: LeverSpring = {
  foot: [-1.9, 2.25], length: 2.95, width: 0.055, arm: [COUPLING.tail, COUPLING.pivot], armWidth: COUPLING.tailRadius * 2,
  pivot: COUPLING.pivot, tip: [1.02, 2.69],
};

/** 부품 중심 좌표(mm). */
export const CHRONO_POS = {
  fourthArbor: FOURTH, transmissionA: TRANSMISSION_A, transmissionC: TRANSMISSION_C, transmissionD: TRANSMISSION_D,
  drivingWheel: DRIVING, clutchWheel: CLUTCH, chronoCenter: CENTER, minuteIdler: MINUTE_IDLER, minuteCounter: MINUTE, hourCounter: HOUR,
  mainPinion: MAIN_PINION, splitPinion: SPLIT_PINION, mainRack: MAIN_RETRO_PIVOT, splitRack: SPLIT_RETRO_PIVOT,
} as const;
