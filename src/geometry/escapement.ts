// 스위스 레버 탈진기(이스케이프 휠 + 팔레트 포크 + 밸런스 휠 + 구면 헤어스프링) 지오메트리와 박자 운동
import * as THREE from 'three';
import {
  SolidBuilder, pushPlate, pushRevolved, boreLoop, circlePoints, ringSteps, type PlateLoop,
} from './flatPart';
import { createGearGeometry, crossing } from './involuteGear';
import { mergeSolids } from './cageParts';

export interface EscapementMaterials {
  /** 밸런스 스태프·더블 롤러·콜릿·스터드·아버. */
  pinion: THREE.Material;
  /** 밸런스 림·암. */
  polishedGold: THREE.Material;
  /** 헤어스프링. */
  bluedSteel: THREE.Material;
  /** 임펄스 주얼. */
  ruby: THREE.Material;
  /** 이스케이프 휠·팔레트 포크 몸체. */
  silicon: THREE.Material;
  /** 팔레트석(진입·탈출). */
  diamond: THREE.Material;
}

const DEG = Math.PI / 180;

/** 진동수(Hz). 18,000vph = 초당 5박자 = 2.5Hz. */
export const BEAT_HZ = 2.5;
export const ESCAPE_TEETH = 15;
/** 한 박자에 이스케이프 휠이 나아가는 각(반 피치, 12°). 30박자에 한 바퀴다. */
export const BEAT_STEP = Math.PI / ESCAPE_TEETH;

/** 이스케이프 피니언과, 그것이 구르는 고정 4번 휠의 잇수. 두 축 사이 거리가 곧 이스케이프 휠 축의 자리다. */
export const ESCAPE_PINION = { teeth: 10, module: 0.13, thickness: 0.33 } as const;
export const FIXED_FOURTH_TEETH = 25;
/** 밸런스 축(케이지 축)에서 이스케이프 휠 축까지의 거리(mm). */
export const ESCAPE_DISTANCE = (ESCAPE_PINION.module * (FIXED_FOURTH_TEETH + ESCAPE_PINION.teeth)) / 2;

/** 이스케이프 휠 이끝(힐) 반지름과 잠금 모서리(토) 반지름. */
const WHEEL_TIP = 1.0;
const WHEEL_LOCK = 0.97;
/** 팔레트 축 ↔ 이스케이프 축 거리: 휠 원의 ±30° 접선이 만나는 자리(팔레트가 2.5피치를 품는다). */
const PALLET_DISTANCE = WHEEL_TIP / Math.cos(30 * DEG);
/** 팔레트 축 ↔ 밸런스 축 거리: 세 축이 팔레트 축에서 직각을 이룬다. */
const LEVER_DISTANCE = Math.sqrt(ESCAPE_DISTANCE ** 2 - PALLET_DISTANCE ** 2);

/** 레버가 중립에서 한쪽 뱅킹까지 도는 각과, 그동안 임펄스 주얼이 포크 안에서 도는 밸런스 각. */
const LEVER_ANGLE = 8 * DEG;
const LIFT_ANGLE = 26 * DEG;
/** 팔레트 축에서 포크 슬롯(주얼이 물리는 자리)까지, 밸런스 축에서 임펄스 주얼까지의 거리. */
const FORK_LENGTH = LEVER_DISTANCE / (Math.cos(LEVER_ANGLE) + Math.sin(LEVER_ANGLE) / Math.tan(LIFT_ANGLE));
const IMPULSE_RADIUS = (FORK_LENGTH * Math.sin(LEVER_ANGLE)) / Math.sin(LIFT_ANGLE);
/** 밸런스 진폭. */
const AMPLITUDE = 220 * DEG;

const SLOT_HALF = 0.085;
const SLOT_BOTTOM = 1.38;
const JEWEL_HALF = 0.07;
const SAFETY_RADIUS = 0.33;

/**
 * 케이지 좌표(원점 = 밸런스 축, z = 케이지 축)에서의 세 축 자리. 이스케이프 축은 +X에 있고, 팔레트 축은
 * 휠이 +Z에서 볼 때 반시계로 돌도록(케이지가 고정 4번 휠 둘레를 도는 방향) +Y 쪽에 둔다.
 */
const P_BALANCE = new THREE.Vector2(0, 0);
const P_ESCAPE = new THREE.Vector2(ESCAPE_DISTANCE, 0);
const P_PALLET = (() => {
  const x = (LEVER_DISTANCE ** 2 - PALLET_DISTANCE ** 2 + ESCAPE_DISTANCE ** 2) / (2 * ESCAPE_DISTANCE);
  return new THREE.Vector2(x, Math.sqrt(LEVER_DISTANCE ** 2 - x * x));
})();

/**
 * 설계 기준 좌표: 원점이 팔레트 축, +x가 밸런스 축 쪽, +y가 이스케이프 축의 반대쪽이다. 여기서 이스케이프 휠은
 * 시계 방향으로 돌고 진입석이 −x, 탈출석이 +x에 온다(교과서 그림과 같은 배치). 케이지 좌표로는 거울상으로 옮겨진다.
 */
const EX = P_BALANCE.clone().sub(P_PALLET).divideScalar(LEVER_DISTANCE);
const EY = P_PALLET.clone().sub(P_ESCAPE).divideScalar(PALLET_DISTANCE);
/** 기준 좌표의 회전각에 곱해 케이지 좌표의 회전각으로 바꾸는 부호(거울상이면 −1). */
const MIRROR = Math.sign(EX.x * EY.y - EX.y * EY.x);
const toCage = (x: number, y: number): THREE.Vector2 => new THREE.Vector2(EX.x * x + EY.x * y, EX.y * x + EY.y * y);
/** 기준 좌표에서 이스케이프 축의 자리. */
const ESCAPE_REF = new THREE.Vector2(0, -PALLET_DISTANCE);

/** 축 방향 자리(케이지 중심 기준 z, mm). 안쪽 케이지의 프레임·브릿지 치수도 이 값을 쓴다. */
export const ESCAPEMENT_LEVELS = {
  /** 위·아래 프레임의 안쪽 면(±). */
  frameInner: 2.6,
  frameThickness: 0.35,
  /** 탈진기 브릿지(이스케이프·팔레트 위 보석을 잡는다). */
  bridgeBottom: -1.6,
  bridgeTop: -1.3,
  /** 이스케이프 휠 판. */
  wheelBottom: -2.25,
  wheelTop: -2.1,
  /** 팔레트 포크 판(휠 판 바로 위). 팔레트석은 두 판을 다 지난다. */
  forkBottom: -2.07,
  forkTop: -1.93,
  /** 임펄스 롤러(테이블). */
  tableBottom: -1.86,
  tableTop: -1.72,
  /** 안전 롤러와 가드 핀. */
  safetyBottom: -2.24,
  /** 밸런스 림. */
  rimBottom: -0.85,
  rimTop: -0.45,
  /** 이스케이프 피니언(아래 프레임 밑, 고정 4번 휠과 같은 높이). */
  pinionCenter: -3.265,
  /** 밸런스 스태프 양 끝(피벗 끝). 충격 방지 장치의 캡 주얼(±2.5에 놓인 반지름 0.2 구) 밑 극에 틈 0.01로 닿는다. */
  staffEnd: 2.29,
} as const;

const BALANCE_RADIUS = 2.6;
export const HAIRSPRING = {
  /** 구면의 반지름과 중심 높이. */
  radius: 1.3, centerZ: 0.95,
  /** 안쪽 끝(콜릿)·바깥 끝(스터드)이 축에서 떨어진 거리. */
  colletRadius: 0.32, studRadius: 0.62,
  turns: 7.5,
  /** 리본 단면: 구면 법선 방향 두께 × 구면을 따라 잰 폭. 두께는 밸런스의 관성과 함께 진동수(2.5Hz)를 정한다. */
  thickness: 0.012, width: 0.11,
  /** 스터드가 놓이는 방위. */
  studAzimuth: 200 * DEG,
} as const;

/** 케이지 좌표에서의 축·받침 자리. 안쪽 케이지의 프레임·브릿지·보석 배치가 이것을 읽는다. */
export const ESCAPEMENT_LAYOUT = {
  balance: P_BALANCE,
  escape: P_ESCAPE,
  pallet: P_PALLET,
  /** 탈진기 브릿지의 두 발(휠·포크가 지나지 않는 자리). */
  feet: [new THREE.Vector2(2.62, 1.55), new THREE.Vector2(2.75, -1.4)],
  balanceRadius: BALANCE_RADIUS,
  escapeJewelRadius: 0.35,
  palletJewelRadius: 0.3,
} as const;

export interface EscapementPose {
  /** 밸런스 각(rad, 기준 좌표에서 반시계 +). 0이면 임펄스 주얼이 팔레트 축을 향한다. */
  balance: number;
  /** 레버 각(rad, 기준 좌표에서 반시계 +). +면 진입석이, −면 탈출석이 휠에 들어가 있다. */
  fork: number;
  /** 이스케이프 휠이 나아간 각(rad, 기준 좌표에서 시계 방향). 박자마다 BEAT_STEP씩 는다. */
  wheel: number;
}

/**
 * 박자 수(연속값)에서 탈진기 자세를 낸다. 정수 박자에 밸런스가 중심선을 지나며 임펄스가 일어난다.
 * - 밸런스는 진폭 220°의 사인 진동이다.
 * - 레버는 주얼이 포크 안에 있는 동안(|밸런스 각| < 26°) 주얼을 따라 돌고, 그 밖에서는 뱅킹(±8°)에 머문다.
 * - 이스케이프 휠은 레버가 넘어가는 동안 반 피치를 나아가고 나머지 시간에는 팔레트석에 잠겨 있다.
 */
export function escapementPose(beat: number): EscapementPose {
  const balance = AMPLITUDE * Math.sin(Math.PI * beat);
  const fork = Math.abs(balance) >= LIFT_ANGLE
    ? -Math.sign(balance) * LEVER_ANGLE
    : -Math.atan2(IMPULSE_RADIUS * Math.sin(balance), LEVER_DISTANCE - IMPULSE_RADIUS * Math.cos(balance));
  const j = Math.round(beat);
  const dir = Math.abs(j % 2) === 0 ? 1 : -1;
  // 이 박자에서 레버가 넘어간 정도(0 → 1). 잠금이 풀리는 첫 구간에는 휠이 아직 서 있다.
  const p = (1 - (dir * fork) / LEVER_ANGLE) / 2;
  const t = Math.min(Math.max((p - 0.12) / 0.88, 0), 1);
  return { balance, fork, wheel: BEAT_STEP * (j + t * t * (3 - 2 * t)) };
}

/** 기준 좌표(원점 = 팔레트 축)에서 임펄스 주얼 중심의 자리. */
export function impulseJewelPoint(balance: number): THREE.Vector2 {
  return new THREE.Vector2(
    LEVER_DISTANCE - IMPULSE_RADIUS * Math.cos(balance), -IMPULSE_RADIUS * Math.sin(balance),
  );
}

/** 기준 좌표(원점 = 팔레트 축)에서 이스케이프 휠 잇 i의 잠금 모서리(토) 자리. wheel은 escapementPose의 값이다. */
export function escapeToePoint(i: number, wheel: number): THREE.Vector2 {
  const a = 120 * DEG + (i * 2 * Math.PI) / ESCAPE_TEETH - wheel;
  return new THREE.Vector2(WHEEL_LOCK * Math.cos(a), WHEEL_LOCK * Math.sin(a)).add(ESCAPE_REF);
}

/**
 * 기준 좌표(원점 = 팔레트 축)에서 팔레트석의 네 모서리: [잠금 모서리, 렛오프 모서리, 뒤 바깥, 잠금 면 바깥 끝].
 * 첫 점과 끝 점을 잇는 변이 잠금 면이다. fork는 레버 각이다 — 진입석은 +8°, 탈출석은 −8°에서 잇의 토가
 * 잠금 면에 얹힌다.
 */
export function palletStoneOutline(which: 'entry' | 'exit', fork = 0): THREE.Vector2[] {
  const base = which === 'entry' ? 120 : 60;
  const polar = (r: number, deg: number): THREE.Vector2 => (
    new THREE.Vector2(r * Math.cos(deg * DEG), r * Math.sin(deg * DEG)).add(ESCAPE_REF)
  );
  const engaged = [polar(WHEEL_LOCK - 0.04, base), polar(0.9, base - 12), polar(1.31, base - 11), polar(1.34, base)];
  const turn = fork - (which === 'entry' ? LEVER_ANGLE : -LEVER_ANGLE);
  const origin = new THREE.Vector2(0, 0);
  return engaged.map((p) => p.rotateAround(origin, turn));
}

/** 포크 슬롯의 치수(기준 좌표, 레버 중심선 기준). 주얼 중심이 바닥과 입구 사이, 중심선 위에 있어야 물린 것이다. */
export const FORK_SLOT = { bottom: SLOT_BOTTOM, mouth: 1.6, halfWidth: SLOT_HALF, jewelHalf: JEWEL_HALF } as const;
export const ESCAPEMENT_ANGLES = { lever: LEVER_ANGLE, lift: LIFT_ANGLE, amplitude: AMPLITUDE } as const;

function plate(outer: readonly THREE.Vector2[], holes: readonly PlateLoop[], z0: number, z1: number, chamfer: number): THREE.BufferGeometry {
  const b = new SolidBuilder();
  pushPlate(b, { points: outer, chamfer }, holes, z0, z1);
  return b.build();
}

function revolved(profile: ReadonlyArray<readonly [number, number]>, radius: number): THREE.BufferGeometry {
  const b = new SolidBuilder();
  pushRevolved(b, profile, ringSteps(radius));
  return b.build();
}

/**
 * 이스케이프 휠: 클럽 이 15개. 원점이 축이고 두께 중심이 z = 0이다. 이마다 잠금 면(언더컷), 토에서 힐로 올라가는
 * 임펄스 면, 뒤로 흘러내리는 등이 있고, 림과 허브를 스포크 5개가 잇는다. 박자 0에서 잇 0의 토가 진입석 잠금 면에 온다.
 */
export function createEscapeWheelGeometry(): THREE.BufferGeometry {
  // 잇 하나의 윤곽(반지름, 토 기준 각도°): 앞 이뿌리 → 토 → 힐 → 등 → 뒤 이뿌리 → 이뿌리 호
  const tooth: Array<[number, number]> = [
    [0.74, 5.5], [WHEEL_LOCK, 0], [WHEEL_TIP, 5], [0.86, 9.5], [0.745, 13], [0.735, 18], [0.735, 23.5],
  ];
  const outline: THREE.Vector2[] = [];
  for (let i = 0; i < ESCAPE_TEETH; i++) {
    for (const [r, deg] of tooth) {
      const a = (120 + (360 / ESCAPE_TEETH) * i + deg) * DEG;
      outline.push(toCage(r * Math.cos(a), r * Math.sin(a)));
    }
  }
  const { windows } = crossing({ spokes: 5, spokeWidthRatio: 0.2 }, 0.2, 0.6);
  const holes: PlateLoop[] = windows.map((points) => ({ points, chamfer: 0.015 }));
  holes.push({ points: boreLoop(0.06), chamfer: 0.01 });
  return plate(outline, holes, -0.075, 0.075, 0.015);
}

/** 이스케이프 아버와 피니언(한 몸). 원점이 축이고 z는 케이지 좌표 그대로다. */
export function createEscapeArborGeometry(): THREE.BufferGeometry {
  const L = ESCAPEMENT_LEVELS;
  const pinion = createGearGeometry({
    module: ESCAPE_PINION.module, teeth: ESCAPE_PINION.teeth, thickness: ESCAPE_PINION.thickness, tipRound: 0.9, boss: false,
  }).clone().translate(0, 0, L.pinionCenter);
  const top = L.bridgeTop - 0.04;
  const bottom = L.pinionCenter - ESCAPE_PINION.thickness / 2 - 0.04;
  // 아래 피벗은 프레임의 보석을 지나 피니언까지 내려가는 가는 연장 피벗이고, 위 피벗은 브릿지의 보석에 꽂힌다.
  const arbor = revolved([
    [0, bottom], [0.045, bottom], [0.045, -L.frameInner + 0.02], [0.06, -L.frameInner + 0.04],
    [0.06, L.wheelBottom - 0.12], [0.13, L.wheelBottom - 0.12], [0.13, L.wheelBottom], [0.06, L.wheelBottom],
    [0.06, L.bridgeBottom - 0.03], [0.045, L.bridgeBottom - 0.01], [0.045, top], [0, top],
  ], 0.13);
  return mergeSolids([pinion, arbor]);
}

function arcPoints(cx: number, cy: number, r: number, a0: number, a1: number, steps: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/**
 * 팔레트 포크. 원점이 팔레트 축이고 z는 케이지 좌표 그대로다. 피벗 눈에서 진입 팔과 레버가 반대로 뻗고, 레버 끝에
 * 임펄스 주얼을 받는 슬롯과 두 뿔이 있다. 레버 밑에는 안전 롤러를 향한 가드 핀이 붙는다.
 */
export function createPalletForkGeometry(): THREE.BufferGeometry {
  const L = ESCAPEMENT_LEVELS;
  const eye = 0.19;
  const hw = 0.085;
  const a = Math.asin(hw / eye);
  const pts: Array<[number, number]> = [
    [-0.84, -0.04], [-0.8, -hw],
    ...arcPoints(0, 0, eye, Math.PI + a, 2 * Math.PI - a, 6),
    // 탈출석을 무는 턱
    [0.52, -hw], [0.7, -0.22], [0.93, -0.22], [1.0, -0.08], [1.22, -0.075],
    // 포크 머리: 아래 뿔 → 슬롯 → 위 뿔
    [1.34, -0.2], [1.62, -0.27], [1.74, -0.25], [1.74, -0.17], [FORK_SLOT.mouth, -SLOT_HALF], [SLOT_BOTTOM, -SLOT_HALF],
    [SLOT_BOTTOM, SLOT_HALF], [FORK_SLOT.mouth, SLOT_HALF], [1.74, 0.17], [1.74, 0.25], [1.62, 0.27], [1.34, 0.2],
    [1.22, 0.075],
    ...arcPoints(0, 0, eye, a, Math.PI - a, 6),
    [-0.8, hw], [-0.84, 0.04],
  ];
  const fork = plate(
    pts.map(([x, y]) => toCage(x, y)), [{ points: boreLoop(0.055), chamfer: 0.01 }], L.forkBottom, L.forkTop, 0.015,
  );
  const guard = plate(
    [[1.3, -0.035], [LEVER_DISTANCE - SAFETY_RADIUS - 0.03, -0.035], [LEVER_DISTANCE - SAFETY_RADIUS - 0.03, 0.035], [1.3, 0.035]]
      .map(([x, y]) => toCage(x, y)),
    [], L.safetyBottom + 0.02, L.forkBottom, 0.008,
  );
  return mergeSolids([fork, guard]);
}

/** 팔레트석(다이아몬드). 원점이 팔레트 축이고, 레버 중립 자세의 자리다. 휠 판과 포크 판을 다 지나는 높이다. */
export function createPalletStoneGeometry(which: 'entry' | 'exit'): THREE.BufferGeometry {
  const L = ESCAPEMENT_LEVELS;
  return plate(palletStoneOutline(which).map((p) => toCage(p.x, p.y)), [], L.wheelBottom, L.forkTop, 0.012);
}

/** 팔레트 아버. 원점이 축이고 z는 케이지 좌표 그대로다. 아래 프레임과 탈진기 브릿지의 보석 사이를 잇는다. */
export function createPalletArborGeometry(): THREE.BufferGeometry {
  const L = ESCAPEMENT_LEVELS;
  const top = L.bridgeTop - 0.04;
  const bottom = -L.frameInner - L.frameThickness + 0.02;
  return revolved([
    [0, bottom], [0.04, bottom], [0.04, -L.frameInner + 0.02], [0.05, -L.frameInner + 0.04],
    [0.05, L.forkBottom - 0.1], [0.11, L.forkBottom - 0.1], [0.11, L.forkBottom], [0.05, L.forkBottom],
    [0.05, L.bridgeBottom - 0.03], [0.04, L.bridgeBottom - 0.01], [0.04, top], [0, top],
  ], 0.11);
}

/** 밸런스 휠: 림과 암 3개, 허브. 원점이 축이고 두께 중심이 z = 0이다. */
export function createBalanceWheelGeometry(): THREE.BufferGeometry {
  const L = ESCAPEMENT_LEVELS;
  const half = (L.rimTop - L.rimBottom) / 2;
  const { windows } = crossing({ spokes: 3, spokeWidthRatio: 0.16 }, 0.42, BALANCE_RADIUS - 0.35);
  const holes: PlateLoop[] = windows.map((points) => ({ points, chamfer: 0.05 }));
  holes.push({ points: boreLoop(0.12), chamfer: 0.02 });
  return plate(circlePoints(BALANCE_RADIUS, ringSteps(BALANCE_RADIUS)), holes, -half, half, 0.05);
}

/** 밸런스 림 둘레의 타이밍 나사 자리(밸런스 로컬 좌표, 머리가 바깥을 향한다). 암 사이마다 둘씩이다. */
export function balanceTimingScrews(): Array<{ x: number; y: number; z: number; axis: [number, number, number] }> {
  const L = ESCAPEMENT_LEVELS;
  const out: Array<{ x: number; y: number; z: number; axis: [number, number, number] }> = [];
  for (let k = 0; k < 6; k++) {
    const a = (30 + 60 * k) * DEG;
    out.push({
      x: BALANCE_RADIUS * Math.cos(a), y: BALANCE_RADIUS * Math.sin(a), z: (L.rimTop + L.rimBottom) / 2,
      axis: [Math.cos(a), Math.sin(a), 0],
    });
  }
  return out;
}

/** 밸런스 스태프: 양 끝 피벗, 원추 어깨, 밸런스 휠이 앉는 칼라. 원점이 축이고 z는 케이지 좌표 그대로다. */
export function createBalanceStaffGeometry(): THREE.BufferGeometry {
  const L = ESCAPEMENT_LEVELS;
  const e = L.staffEnd;
  return revolved([
    [0, -e], [0.035, -e], [0.035, -e + 0.12], [0.11, -e + 0.22], [0.11, L.rimBottom - 0.12], [0.24, L.rimBottom - 0.12],
    [0.24, L.rimBottom], [0.11, L.rimBottom], [0.11, e - 0.22], [0.035, e - 0.12], [0.035, e], [0, e],
  ], 0.24);
}

/**
 * 더블 롤러: 임펄스 주얼을 든 테이블, 그 밑의 슬리브, 가드 핀이 지나가는 초승달 홈이 난 안전 롤러.
 * 원점이 축이고 z는 케이지 좌표 그대로다. 밸런스 각 0에서 홈과 주얼이 팔레트 축을 향한다.
 */
export function createRollerGeometry(): THREE.BufferGeometry {
  const L = ESCAPEMENT_LEVELS;
  const bore: PlateLoop = { points: boreLoop(0.11), chamfer: 0.01 };
  const table = plate(circlePoints(IMPULSE_RADIUS + 0.13, ringSteps(0.62)), [bore], L.tableBottom, L.tableTop, 0.02);
  // 초승달 홈: 안전 롤러 원을 팔레트 축 쪽(기준 −x)에서 작은 원으로 베어 낸다.
  const biteCenter = SAFETY_RADIUS + 0.03;
  const biteRadius = 0.13;
  const cx = (SAFETY_RADIUS ** 2 - biteRadius ** 2 + biteCenter ** 2) / (2 * biteCenter);
  const open = Math.acos(cx / SAFETY_RADIUS);
  const half = Math.atan2(Math.sqrt(SAFETY_RADIUS ** 2 - cx * cx), biteCenter - cx);
  const safety: Array<[number, number]> = [
    ...arcPoints(0, 0, SAFETY_RADIUS, Math.PI + open, 3 * Math.PI - open, 28),
    ...arcPoints(-biteCenter, 0, biteRadius, half, -half, 8).slice(1, -1),
  ];
  const lower = plate(safety.map(([x, y]) => toCage(x, y)), [bore], L.safetyBottom, L.forkBottom, 0.015);
  const b = new SolidBuilder();
  pushRevolved(b, [[0.11, L.forkBottom], [0.2, L.forkBottom], [0.2, L.tableBottom], [0.11, L.tableBottom], [0.11, L.forkBottom]], ringSteps(0.2));
  return mergeSolids([table, lower, b.build()]);
}

/** 임펄스 주얼(D자 루비 핀). 원점이 밸런스 축이고, 테이블 밑으로 포크 판까지 내려온다. */
export function createImpulseJewelGeometry(): THREE.BufferGeometry {
  const L = ESCAPEMENT_LEVELS;
  const c = -IMPULSE_RADIUS;
  // 둥근 쪽이 팔레트 축(기준 −x)을 향하고 평평한 쪽이 스태프를 향한다.
  const pts: Array<[number, number]> = arcPoints(c, 0, JEWEL_HALF, 0.38 * Math.PI, 1.62 * Math.PI, 10);
  return plate(pts.map(([x, y]) => toCage(x, y)), [], L.forkBottom, L.tableBottom + 0.07, 0.008);
}

/**
 * 콜릿: 스태프에 끼우는 통과 그 밑의 턱. 헤어스프링 안쪽 끝이 통 바깥(틈 0.02)에서 턱 위(틈 0.01)에 얹혀 물린다 —
 * 리본이 숨 쉬며 3.5% 조여도 통에 닿지 않는다. 원점이 축이고 z는 케이지 좌표 그대로다.
 */
export function createColletGeometry(): THREE.BufferGeometry {
  const H = HAIRSPRING;
  const end = hairspringPoint(0);
  // 안쪽 끝에서 리본 단면이 차지하는 반지름 방향 반폭과 축 방향 반높이(넓은 면이 구면에 누워 있다).
  const tilt = Math.asin(H.colletRadius / H.radius);
  const halfRadial = (H.width / 2) * Math.cos(tilt) + (H.thickness / 2) * Math.sin(tilt);
  const halfAxial = (H.width / 2) * Math.sin(tilt) + (H.thickness / 2) * Math.cos(tilt);
  const hub = (H.colletRadius - halfRadial) * 0.965 - 0.012;
  const ledge = H.colletRadius + halfRadial + 0.03;
  const z0 = end.z - 0.09;
  const zLedge = end.z - halfAxial - 0.01;
  return revolved([[0.11, z0], [ledge, z0], [ledge, zLedge], [hub, zLedge], [hub, z0 + 0.18], [0.11, z0 + 0.18], [0.11, z0]], ledge);
}

/** 헤어스프링 중심선의 점(케이지 좌표). s = 0이 콜릿 쪽 끝, 1이 스터드 쪽 끝이다. */
export function hairspringPoint(s: number): THREE.Vector3 {
  const H = HAIRSPRING;
  const thetaA = Math.asin(H.colletRadius / H.radius);
  const thetaB = Math.PI - Math.asin(H.studRadius / H.radius);
  const theta = thetaA + (thetaB - thetaA) * s;
  const phi = H.studAzimuth - 2 * Math.PI * H.turns * (1 - s);
  return new THREE.Vector3(
    H.radius * Math.sin(theta) * Math.cos(phi), H.radius * Math.sin(theta) * Math.sin(phi),
    H.centerZ - H.radius * Math.cos(theta),
  );
}

/**
 * 구면 헤어스프링: 구면 위를 감아 오르는 사각 단면 리본. 넓은 면이 구면에 눕고 양 끝은 막혀 있다(닫힌 솔리드).
 * 원점이 밸런스 축이고 z는 케이지 좌표 그대로다. 안쪽 끝은 콜릿 바깥 면에, 바깥 끝은 스터드에 닿는다.
 */
export function createHairspringGeometry(segments: number): THREE.BufferGeometry {
  const H = HAIRSPRING;
  const center = new THREE.Vector3(0, 0, H.centerZ);
  const b = new SolidBuilder();
  // 단면 네 모서리: (법선, 종법선) 부호. 접선 방향에서 볼 때 반시계 순서다.
  const corners: Array<[number, number]> = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const rings: THREE.Vector3[][] = [];
  const frames: Array<{ n: THREE.Vector3; bn: THREE.Vector3; t: THREE.Vector3 }> = [];
  for (let i = 0; i <= segments; i++) {
    const s = i / segments;
    const p = hairspringPoint(s);
    const t = hairspringPoint(Math.min(s + 1e-4, 1)).sub(hairspringPoint(Math.max(s - 1e-4, 0))).normalize();
    const n = p.clone().sub(center).normalize();
    const bn = new THREE.Vector3().crossVectors(t, n).normalize();
    frames.push({ n, bn, t });
    rings.push(corners.map(([cn, cb]) => (
      p.clone().addScaledVector(n, (cn * H.thickness) / 2).addScaledVector(bn, (cb * H.width) / 2)
    )));
  }
  // 옆면 넷: 면마다 정점 띠를 따로 둬 모서리가 날이 선다.
  for (let k = 0; k < 4; k++) {
    const k1 = (k + 1) % 4;
    const strip: Array<[number, number]> = [];
    for (let i = 0; i <= segments; i++) {
      const { n, bn } = frames[i];
      const normal = k === 0 ? bn : k === 1 ? n.clone().negate() : k === 2 ? bn.clone().negate() : n;
      const a = rings[i][k];
      const c = rings[i][k1];
      strip.push([b.vertex(a.x, a.y, a.z, normal.x, normal.y, normal.z), b.vertex(c.x, c.y, c.z, normal.x, normal.y, normal.z)]);
    }
    for (let i = 0; i < segments; i++) {
      b.triangle(strip[i][0], strip[i][1], strip[i + 1][1]);
      b.triangle(strip[i][0], strip[i + 1][1], strip[i + 1][0]);
    }
  }
  // 양 끝 마개
  const cap = (ring: THREE.Vector3[], normal: THREE.Vector3, flip: boolean): void => {
    const v = ring.map((q) => b.vertex(q.x, q.y, q.z, normal.x, normal.y, normal.z));
    if (flip) {
      b.triangle(v[0], v[3], v[2]);
      b.triangle(v[0], v[2], v[1]);
    } else {
      b.triangle(v[0], v[1], v[2]);
      b.triangle(v[0], v[2], v[3]);
    }
  };
  cap(rings[0], frames[0].t.clone().negate(), true);
  cap(rings[segments], frames[segments].t, false);
  return b.build();
}

/**
 * 스터드: 위 프레임에서 내려와 헤어스프링 바깥 끝을 무는 블록. 리본이 들어오는 쪽으로 홈이 나 있고 리본 끝이
 * 그 홈 안에 든다(홈 폭은 리본 단면에 숨 쉬는 폭 ±3.5%와 틈을 더한 값, 홈 바닥과 리본 끝 사이 0.02).
 * z는 케이지 좌표 그대로다.
 */
export function createStudGeometry(): THREE.BufferGeometry {
  const H = HAIRSPRING;
  const end = hairspringPoint(1);
  const a = H.studAzimuth;
  const radial = new THREE.Vector2(Math.cos(a), Math.sin(a));
  const tangent = new THREE.Vector2(-Math.sin(a), Math.cos(a));
  const corner = (r: number, t: number): THREE.Vector2 => (
    new THREE.Vector2(end.x, end.y).addScaledVector(radial, r).addScaledVector(tangent, t)
  );
  // 바깥 끝에서 리본 단면이 차지하는 반지름 방향 반폭.
  const tilt = Math.asin(H.studRadius / H.radius);
  const slot = (H.width / 2) * Math.cos(tilt) + (H.thickness / 2) * Math.sin(tilt) + H.studRadius * 0.035 + 0.015;
  const half = slot + 0.045;
  return plate(
    [
      corner(-half, -0.1), corner(-slot, -0.1), corner(-slot, 0.02), corner(slot, 0.02), corner(slot, -0.1),
      corner(half, -0.1), corner(half, 0.1), corner(-half, 0.1),
    ], [],
    end.z - 0.1, ESCAPEMENT_LEVELS.frameInner, 0.015,
  );
}

export interface EscapementParams {
  materials: EscapementMaterials;
  /** 헤어스프링 리본의 길이 방향 분할 수. */
  hairspringSegments?: number;
}

export interface EscapementHandle {
  /** 탈진기 전체. 원점이 밸런스 축이고 z = 0이 케이지 중심이다(안쪽 케이지 좌표 그대로). */
  group: THREE.Group;
  /** 이스케이프 휠 + 아버·피니언(축 둘레로 돈다). */
  escapeWheel: THREE.Group;
  /** 포크 + 팔레트석 2개 + 아버(축 둘레로 흔들린다). */
  palletFork: THREE.Group;
  /** 밸런스 휠 + 스태프 + 더블 롤러 + 임펄스 주얼 + 콜릿(축 둘레로 진동한다). */
  balance: THREE.Group;
  /** 헤어스프링 + 스터드(케이지에 고정). */
  hairspring: THREE.Group;
  /**
   * 박자 수(연속값)로 밸런스·포크·이스케이프 휠을 놓는다. 박자 수는 이스케이프 휠의 평균 회전각 ÷ 12°라
   * 기어 열에서 그대로 나온다 — 시간에서 직접 구할 때는 초 × 2 × BEAT_HZ다.
   */
  update(beat: number): void;
}

/**
 * 탈진기 조립체. 치수는 안쪽 케이지에 맞춘 실제 값(mm) 그대로이고, 세 회전 부품은 각자 자기 축에 원점을 둔
 * 그룹이라 update가 회전각만 바꾼다(지오메트리는 다시 만들지 않는다).
 */
export function createEscapement(params: EscapementParams): EscapementHandle {
  const m = params.materials;
  const L = ESCAPEMENT_LEVELS;
  const group = new THREE.Group();

  const escapeWheel = new THREE.Group();
  escapeWheel.position.set(P_ESCAPE.x, P_ESCAPE.y, 0);
  const wheel = new THREE.Mesh(createEscapeWheelGeometry(), m.silicon);
  wheel.position.z = (L.wheelBottom + L.wheelTop) / 2;
  escapeWheel.add(wheel, new THREE.Mesh(createEscapeArborGeometry(), m.pinion));
  group.add(escapeWheel);

  const palletFork = new THREE.Group();
  palletFork.position.set(P_PALLET.x, P_PALLET.y, 0);
  palletFork.add(
    new THREE.Mesh(createPalletForkGeometry(), m.silicon),
    new THREE.Mesh(createPalletStoneGeometry('entry'), m.diamond),
    new THREE.Mesh(createPalletStoneGeometry('exit'), m.diamond),
    new THREE.Mesh(createPalletArborGeometry(), m.pinion),
  );
  group.add(palletFork);

  const balance = new THREE.Group();
  const balanceWheel = new THREE.Mesh(createBalanceWheelGeometry(), m.polishedGold);
  balanceWheel.position.z = (L.rimBottom + L.rimTop) / 2;
  balance.add(
    balanceWheel,
    new THREE.Mesh(createBalanceStaffGeometry(), m.pinion),
    new THREE.Mesh(createRollerGeometry(), m.pinion),
    new THREE.Mesh(createImpulseJewelGeometry(), m.ruby),
    new THREE.Mesh(createColletGeometry(), m.pinion),
  );
  group.add(balance);

  const hairspring = new THREE.Group();
  const spring = new THREE.Mesh(createHairspringGeometry(params.hairspringSegments ?? 220), m.bluedSteel);
  hairspring.add(spring, new THREE.Mesh(createStudGeometry(), m.pinion));
  group.add(hairspring);

  const update = (beat: number): void => {
    const pose = escapementPose(beat);
    balance.rotation.z = MIRROR * pose.balance;
    palletFork.rotation.z = MIRROR * pose.fork;
    escapeWheel.rotation.z = -MIRROR * pose.wheel;
    // 호흡: 밸런스가 감는 쪽으로 돌면 코일이 조이고, 푸는 쪽으로 돌면 벌어진다(축 둘레 배율만 바꾼다).
    const breathe = 1 + 0.035 * (pose.balance / AMPLITUDE);
    spring.scale.set(breathe, breathe, 1);
  };
  update(0);

  return { group, escapeWheel, palletFork, balance, hairspring, update };
}
