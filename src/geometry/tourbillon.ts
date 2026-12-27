// 3축 아미러리(혼천의) 투르비용 — 말테 크로스 바깥 케이지·짐벌 중간 케이지·탈진기 캐리지와 축별 구동 기어
import * as THREE from 'three';
import {
  createEscapement, EscapementHandle, EscapementMaterials, balanceTimingScrews,
  BEAT_STEP, ESCAPE_TEETH, ESCAPE_PINION, FIXED_FOURTH_TEETH, ESCAPEMENT_LAYOUT, ESCAPEMENT_LEVELS, escapementPose,
} from './escapement';
import {
  SolidBuilder, pushPlate, pushRevolved, boreLoop, circlePoints, ringSteps, detailSteps, partDetail, type PlateLoop,
} from './flatPart';
import { createGearGeometry } from './involuteGear';
import {
  mergeSolids, refineGeometry, warpGeometry, sphereWrap, onSphereFlat, strokeOutline, sectorWindow,
  createCrownWheelGeometry, crownWheelInfo, taperGear, type CrownWheelParams,
} from './cageParts';

const DEG = Math.PI / 180;

/**
 * 축별 구동 기어의 잇수. 각 단은 "바깥쪽에 고정된 휠 위를 안쪽 케이지의 피니언이 구르는" 유성 구조라
 * 안쪽 축의 회전 = 바깥 축의 회전 × (고정 휠 잇수 ÷ 피니언 잇수)다.
 * - 바깥 케이지: 투르비용 피니언과 한 몸, 60초.
 * - 중간 케이지: 무브먼트에 고정된 크라운 휠(32) 위를 16날 피니언이 구른다 → 30초(가정값).
 * - 안쪽 케이지: 바깥 케이지에 고정된 크라운 휠(32) 위를 16날 피니언이 구른다 → 15초.
 * - 이스케이프 휠: 중간 케이지에 고정된 4번 휠(25) 위를 10날 피니언이 구른다 → 6초(15날 × 2박자 = 30박자).
 */
export const TOURBILLON_GEARING = {
  fixedWheel1: 32, middlePinion: 16,
  fixedWheel2: 32, innerPinion: 16,
  fixedFourth: FIXED_FOURTH_TEETH, escapePinion: ESCAPE_PINION.teeth,
  escapeTeeth: ESCAPE_TEETH,
} as const;

export interface TourbillonAngles {
  /** 바깥 케이지(무브먼트 기준, 무브먼트 Z 둘레). */
  outer: number;
  /** 중간 케이지(바깥 케이지 기준, 자기 축 둘레). */
  middle: number;
  /** 안쪽 케이지(중간 케이지 기준, 자기 축 둘레). */
  inner: number;
  /** 이스케이프 휠의 평균 회전(안쪽 케이지 기준). */
  escape: number;
  /** 박자 수(이스케이프 휠 평균 회전 ÷ 12°). */
  beat: number;
}

/** 바깥 케이지 각(rad)에서 안쪽 축들의 각과 박자 수를 잇수 비로 구한다. */
export function tourbillonAngles(outer: number): TourbillonAngles {
  const G = TOURBILLON_GEARING;
  const middle = (outer * G.fixedWheel1) / G.middlePinion;
  const inner = (middle * G.fixedWheel2) / G.innerPinion;
  const escape = (inner * G.fixedFourth) / G.escapePinion;
  return { outer, middle, inner, escape, beat: escape / BEAT_STEP };
}

/**
 * 고르게 도는 트레인 각(바깥 케이지 기준)을 탈진기 박자에 맞춘 걸음으로 바꾼다. 이스케이프 휠은 잠긴 동안 서 있다가
 * 박자마다 12°씩 뛰고, 그 피니언이 고정 4번 휠과 맞물려 있으므로 케이지(와 그 앞의 트레인 전체)도 같은 걸음으로만
 * 나아간다. 휠이 뛴 직후에는 고른 각보다 한 박자(바깥 케이지 1.2°)까지 앞서고 다음 박자 직전에 같아진다.
 */
export function steppedOuterAngle(outer: number): number {
  const smooth = tourbillonAngles(outer);
  return smooth.escape === 0 ? outer : (outer * escapementPose(smooth.beat).wheel) / smooth.escape;
}

/**
 * 조립체 전체에 거는 배율. 이 파일과 escapement.ts의 치수는 배율 1 기준(조립체 로컬 mm)이고, 무브먼트에서는
 * 전부 이 배율로 커진다 — 잇수·각도 규칙·치수 비는 그대로다. 바깥 케이지 반지름은 6.505 × 1.31 = 8.52mm가 된다.
 */
export const TOURBILLON_SCALE = 1.31;

/** 케이지 구의 치수(조립체 로컬 mm, 구 중심이 원점). centerZ만 무브먼트 좌표다. */
export const TOURBILLON_DIMENSIONS = {
  /**
   * 구 중심의 무브먼트 z. 뒤 극(−12.52)이 뒤 플레이트 창 안에, 앞 극(3.72)이 4번 휠 평면(4.05~) 밑에 오고,
   * 중간 케이지 피니언이 쓸고 가는 띠(z −9.74~0.94)가 공 3번(윗면 −9.91) 위에 놓이는 자리다.
   */
  centerZ: -4.4,
  /** 바깥 케이지 크로스의 구면 껍질(안쪽 반지름·두께). */
  crossInner: 5.85, crossThickness: 0.35,
  /** 적도 브릿지의 구면 껍질(크로스 바로 바깥). */
  bridgeInner: 6.205, bridgeThickness: 0.3,
  /** 중간 케이지 피니언의 큰 끝 면이 놓이는 자리(바깥 케이지 +X 축 위)와 두께. */
  middlePinionEnd: 7.25, middlePinionThickness: 0.45,
  /** 안쪽 케이지 피니언의 큰 끝 면이 놓이는 자리(안쪽 축 위)와 두께. */
  innerPinionEnd: 4.85, innerPinionThickness: 0.4,
  /** 중간 케이지 링의 바깥 치수: 자기 축 방향 반길이, 안쪽 축 방향 반폭, 띠 폭, 두께. */
  ringHalfLength: 5.45, ringHalfWidth: 4.1, ringBand: 0.38, ringThickness: 0.9,
  /** 안쪽 케이지 프레임 반지름과 필러가 서는 반지름. */
  frameRadius: 3.3, pillarRadius: 3.05,
  /** 고정 4번 휠(중간 케이지 보스에 얹힌다)의 두께. */
  fixedFourthThickness: 0.28,
} as const;

const D = TOURBILLON_DIMENSIONS;
const L = ESCAPEMENT_LEVELS;
const CROSS_OUTER = D.crossInner + D.crossThickness;
const BRIDGE_OUTER = D.bridgeInner + D.bridgeThickness;
/** 중간 케이지 보스(안쪽 케이지 피벗 받침)의 안·바깥 면. */
const BOSS_INNER = 3.42;
const BOSS_OUTER = 4.3;
/** 보스에 뚫린 피벗 구멍의 반지름(안쪽 케이지 피벗 0.062에 틈 0.038). */
const BOSS_BORE = 0.1;
/**
 * 케이지 피벗의 반지름. 적도 브릿지·보스의 보석(반지름 0.6·0.5, 구멍은 그 0.14배)에 꽂히는 굵기다.
 * 피니언 쪽 피벗은 보석을 지나 밖으로 더 나가 피니언을 싣는다(연장 피벗).
 */
const MIDDLE_PIVOT = 0.075;
const INNER_PIVOT = 0.062;
/** 피니언 큰 끝의 모듈: 피치 반지름 = 끝 면 자리 ÷ (고정 휠 ÷ 피니언 잇수 비). */
const MIDDLE_PINION_MODULE = (2 * D.middlePinionEnd) / TOURBILLON_GEARING.fixedWheel1;
const INNER_PINION_MODULE = (2 * D.innerPinionEnd) / TOURBILLON_GEARING.fixedWheel2;

/** 무브먼트에 고정된 크라운 휠 1(중간 케이지 피니언이 구른다). 원점이 구 중심, 축이 Z다. */
const FIXED_WHEEL_1: CrownWheelParams = {
  teeth: TOURBILLON_GEARING.fixedWheel1, pitchRadius: D.middlePinionEnd,
  pitchHeight: (MIDDLE_PINION_MODULE * TOURBILLON_GEARING.middlePinion) / 2,
  innerRadius: 6.75, outerRadius: 7.4, body: 0.45,
};
/** 바깥 케이지에 고정된 크라운 휠 2(안쪽 케이지 피니언이 구른다). 만들 때는 축이 Z고, 케이지에는 +X로 눕혀 단다. */
const FIXED_WHEEL_2: CrownWheelParams = {
  teeth: TOURBILLON_GEARING.fixedWheel2, pitchRadius: D.innerPinionEnd,
  pitchHeight: (INNER_PINION_MODULE * TOURBILLON_GEARING.innerPinion) / 2,
  innerRadius: 4.4, outerRadius: 4.93, body: 0.3,
};

/** 로컬 Z를 부모의 +X로 눕히는 회전(로컬 X → 부모 −Z, 로컬 Y → 부모 Y). 축 받침 그룹과 눕혀 다는 부품이 같이 쓴다. */
const LAY_ALONG_X = new THREE.Matrix4().makeRotationY(Math.PI / 2);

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

/** 굽히기 전에 평판을 잘게 나누는 간선 길이의 상한(mm). 반지름 6mm 구면에서 현과 호의 틈이 0.013mm다. */
const WRAP_EDGE = 0.8;

/** 크로스 팔의 윤곽 치수(°): 허브 끝·팔 끝·홈 꼭짓점의 여위도, 허브·팔 끝에서의 반각, 홈 입구 반각. */
const CROSS = { hub: 15, tip: 88.5, notch: 50, rootHalf: 17, tipHalf: 23, notchHalf: 12.5 } as const;
/** 팔 끝 두 갈래에 적도 브릿지 나사가 박히는 자리(°): 적도에서 벗어난 각, 팔 중심선에서 벗어난 방위. */
const PRONG_SCREW = { latitude: 5.2, azimuth: 18 } as const;

/**
 * 바깥 케이지의 말테 크로스 한 장: 극의 허브에서 네 팔이 적도까지 벌어지며 내려가는 구면 판. 팔 끝은 V자 홈으로
 * 두 갈래가 된다. 평판 윤곽을 모따기 달린 판으로 세운 뒤 구면 껍질에 감는다. 극이 +Z, 팔은 ±X·±Y 자오선을 따른다.
 */
export function createOuterCrossGeometry(): THREE.BufferGeometry {
  const ref = D.crossInner + D.crossThickness / 2;
  const C = CROSS;
  const edge = (theta: number): number => C.rootHalf + (C.tipHalf - C.rootHalf) * ((theta - C.hub) / (C.tip - C.hub)) ** 1.25;
  const notch = (theta: number): number => (C.notchHalf * (theta - C.notch)) / (C.tip - C.notch);
  const pts: THREE.Vector2[] = [];
  const at = (theta: number, azimuth: number): void => {
    pts.push(onSphereFlat(ref, theta * DEG, azimuth * DEG));
  };
  const N = detailSteps(16, 8);
  const M = detailSteps(7, 4);
  for (let k = 0; k < 4; k++) {
    const c = 90 * k;
    for (let i = 0; i <= N; i++) {
      const theta = C.hub + ((C.tip - C.hub) * i) / N;
      at(theta, c - edge(theta));
    }
    at(C.tip, c - (C.tipHalf + C.notchHalf) / 2);
    for (let i = 0; i <= M; i++) {
      const theta = C.tip - ((C.tip - C.notch) * i) / M;
      at(theta, c - notch(theta));
    }
    for (let i = 1; i <= M; i++) {
      const theta = C.notch + ((C.tip - C.notch) * i) / M;
      at(theta, c + notch(theta));
    }
    at(C.tip, c + (C.tipHalf + C.notchHalf) / 2);
    for (let i = N; i >= 0; i--) {
      const theta = C.hub + ((C.tip - C.hub) * i) / N;
      at(theta, c + edge(theta));
    }
    for (let i = 1; i < 5; i++) at(C.hub, c + C.rootHalf + ((90 - 2 * C.rootHalf) * i) / 5);
  }
  // 극의 구멍: 케이지 축(아버 몸통 ⌀0.84)이 꽂힌다.
  const flat = plate(pts, [{ points: boreLoop(0.44), chamfer: 0.03 }], 0, D.crossThickness, 0.06);
  const geo = refineGeometry(flat, WRAP_EDGE / partDetail());
  warpGeometry(geo, sphereWrap(D.crossInner, ref));
  return geo;
}

/** 적도 브릿지의 평판 치수: 자오선 방향 반높이, 적도 방향 반길이. */
const BRIDGE = { halfHeight: 0.9, halfLength: 2.35, corner: 0.45, jewelRadius: 0.6 } as const;

/**
 * 적도 브릿지: 앞·뒤 크로스의 팔 끝 네 갈래를 덮어 나사 4개로 잇는 구면 판. 판의 중심이 +X 축 위에 온다
 * (다른 자리는 Z 둘레로 돌려 단다). jewelHole이면 가운데에 중간 케이지 피벗의 보석이 앉을 구멍을 낸다.
 */
export function createCageBridgeGeometry(jewelHole: boolean): THREE.BufferGeometry {
  const B = BRIDGE;
  const pts: THREE.Vector2[] = [];
  const corners: Array<[number, number, number]> = [
    [B.halfHeight - B.corner, B.halfLength - B.corner, 0],
    [-(B.halfHeight - B.corner), B.halfLength - B.corner, 90],
    [-(B.halfHeight - B.corner), -(B.halfLength - B.corner), 180],
    [B.halfHeight - B.corner, -(B.halfLength - B.corner), 270],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= 5; i++) {
      const a = (a0 + 18 * i) * DEG;
      pts.push(new THREE.Vector2(cx + B.corner * Math.cos(a), cy + B.corner * Math.sin(a)));
    }
  }
  const holes: PlateLoop[] = jewelHole ? [{ points: boreLoop(B.jewelRadius + 0.02), chamfer: 0.03 }] : [];
  const flat = plate(pts, holes, 0, D.bridgeThickness, 0.05);
  const geo = refineGeometry(flat, WRAP_EDGE / partDetail());
  warpGeometry(geo, sphereWrap(D.bridgeInner, D.bridgeInner + D.bridgeThickness / 2));
  return geo.applyMatrix4(LAY_ALONG_X);
}

/** 고정 휠 1의 허브를 코크에 조이는 나사 자리(구 중심 기준 XY, 조립체 로컬). */
export const FIXED_WHEEL_SCREWS: ReadonlyArray<readonly [number, number]> = [[1.8, 0], [-1.8, 0]];
/** 허브에 뚫는 나사 구멍의 반지름(조립체 로컬). 배율을 곱하면 0.39라 브릿지 나사 축부(0.36)가 꼭 맞게 문다. */
const HUB_SCREW_HOLE = 0.3;

/**
 * 무브먼트에 고정된 크라운 휠 1: 이가 난 링과, 링을 투르비용 코크 밑면의 허브에 매다는 비스듬한 스포크 3개.
 * 원점이 구 중심이고 축이 Z다. hubTop은 허브 윗면(코크 밑면)의 z다. 스포크는 115°·215°·315° 쪽으로만 낸다 —
 * 37° 쪽에서는 4번 휠이 허브 밑의 투르비용 피니언까지 들어온다(4번 휠이 가리는 방위는 37° ± 62°).
 * 허브·스포크·링은 서로 묻히는 닫힌 솔리드다.
 */
export function createFixedWheelGeometry(hubTop: number): THREE.BufferGeometry {
  const crown = createCrownWheelGeometry(FIXED_WHEEL_1);
  const back = crownWheelInfo(FIXED_WHEEL_1).backZ;
  const thickness = 0.55;
  const hubRadius = 2.5;
  const reach = 7.1;
  const half = 0.45;
  // 가운데는 케이지 앞 축이 지나는 구멍, 양옆은 코크에서 내려오는 고정 나사의 구멍이다.
  const holes: PlateLoop[] = [{ points: boreLoop(0.6), chamfer: 0.04 }];
  for (const [x, y] of FIXED_WHEEL_SCREWS) holes.push({ points: circlePoints(HUB_SCREW_HOLE, ringSteps(HUB_SCREW_HOLE), x, y), chamfer: 0.02 });
  const hub = plate(circlePoints(hubRadius, ringSteps(hubRadius)), holes, hubTop - thickness, hubTop, 0.07);
  // 스포크는 윗면이 허브 테두리의 윗모서리에서 시작해 곧게 내려가는 납작한 막대다. 링 안쪽 가장자리에서
  // 밑면이 링 뒷면보다 0.1 낮도록 기울기를 잡는다(막대의 수직 두께가 기울기에 따라 달라져 몇 번 되풀이해 맞춘다).
  const run = FIXED_WHEEL_1.innerRadius - hubRadius;
  let tilt = 0;
  for (let i = 0; i < 6; i++) tilt = Math.atan2(hubTop - thickness / Math.cos(tilt) - (back - 0.1), run);
  const length = (reach - hubRadius) / Math.cos(tilt);
  const bar = plate(
    [new THREE.Vector2(0, -half), new THREE.Vector2(length, -half), new THREE.Vector2(length, half), new THREE.Vector2(0, half)],
    [], -thickness, 0, 0.07,
  );
  const spokes = [115, 215, 315].map((azimuth) => bar.clone().applyMatrix4(
    new THREE.Matrix4().makeRotationZ(azimuth * DEG)
      .multiply(new THREE.Matrix4().makeTranslation(hubRadius, 0, hubTop))
      .multiply(new THREE.Matrix4().makeRotationY(tilt)),
  ));
  return mergeSolids([crown, hub, ...spokes]);
}

/** 바깥 케이지에 고정된 크라운 휠 2. 축이 +X고 이가 구 중심 쪽(−X)을 향한다. */
export function createSecondFixedWheelGeometry(): THREE.BufferGeometry {
  return createCrownWheelGeometry(FIXED_WHEEL_2).applyMatrix4(LAY_ALONG_X);
}

function taperedPinion(module: number, teeth: number, thickness: number, bore: number, apexDistance: number): THREE.BufferGeometry {
  const gear = createGearGeometry({ module, teeth, thickness, boreRadius: bore, spokes: 4, boss: false });
  return taperGear(gear, thickness, apexDistance);
}

/** 중간 케이지 피니언(16날 테이퍼). 축이 Z, 두께 중심이 z = 0, 큰 끝이 +Z다. */
export function createMiddlePinionGeometry(): THREE.BufferGeometry {
  return taperedPinion(
    MIDDLE_PINION_MODULE, TOURBILLON_GEARING.middlePinion, D.middlePinionThickness, MIDDLE_PIVOT + 0.02, D.middlePinionEnd,
  );
}

/** 안쪽 케이지 피니언(16날 테이퍼). 축이 Z, 두께 중심이 z = 0, 큰 끝이 +Z다. */
export function createInnerPinionGeometry(): THREE.BufferGeometry {
  return taperedPinion(
    INNER_PINION_MODULE, TOURBILLON_GEARING.innerPinion, D.innerPinionThickness, INNER_PIVOT + 0.02, D.innerPinionEnd,
  );
}

/**
 * 중간 케이지: 짐벌 링 한 장과 양 끝 피벗 축. 로컬 Z가 자기 회전축(바깥 케이지의 X)이고 로컬 X가 안쪽 케이지의 축이다.
 * 링은 로컬 XZ 평면에 놓인 띠로, Z 양 끝에 자기 축이 박히고 X 양 끝 보스가 안쪽 케이지 피벗을 받는다.
 * 축은 적도 브릿지 바로 안쪽에서 피벗으로 가늘어져 보석에 꽂히고, +Z 피벗은 보석을 지나 피니언이 끼는 자리까지 나간다.
 * 보스에는 안쪽 케이지의 피벗이 지나는 구멍(반지름 BOSS_BORE)이 링 평면 방향으로 뚫려 있다 — 링을 보스 가운데에서
 * 두 쪽으로 나눠 만들고, 구멍 뚫린 통으로 그 틈을 메운다.
 */
export function createMiddleCageGeometry(): THREE.BufferGeometry {
  const a = D.ringHalfLength;
  const w = D.ringHalfWidth;
  const band = D.ringBand;
  // 윤곽 좌표 (자기 축 방향, 안쪽 축 방향).
  // 비스듬한 변을 띠 폭만큼 안으로 들인 선 위의 점
  const slant = new THREE.Vector2(3.5 - a, w - 0.65).normalize();
  const inward = new THREE.Vector2(-slant.y, slant.x);
  const p0 = new THREE.Vector2(a, 0.65).addScaledVector(inward, band);
  const onSlant = (y: number): number => p0.x + ((y - p0.y) * slant.x) / slant.y;
  const wi = w - band;
  const ai = a - 0.6;
  // 링의 +x 쪽 절반: 바깥 윤곽을 따라 올라갔다가 안쪽 윤곽을 따라 내려온다(반시계). 양 끝은 보스의 반쪽이다.
  const g = BOSS_BORE;
  const yi = p0.y + ((ai - p0.x) * slant.y) / slant.x;
  const half: Array<[number, number]> = [
    [g, -BOSS_OUTER], [0.65, -BOSS_OUTER], [0.65, -w], [3.5, -w], [a, -0.65], [a, 0.65], [3.5, w], [0.65, w],
    [0.65, BOSS_OUTER], [g, BOSS_OUTER], [g, BOSS_INNER], [0.65, BOSS_INNER], [0.65, wi], [onSlant(wi), wi], [ai, yi],
    [ai, -yi], [onSlant(wi), -wi], [0.65, -wi], [0.65, -BOSS_INNER], [g, -BOSS_INNER],
  ];
  const t = D.ringThickness / 2;
  // 보스의 통: 안쪽 축(판의 y) 둘레 회전체. 만들 때는 축이 Z라 판의 y로 눕힌다.
  const sleeve = (y0: number, y1: number): THREE.BufferGeometry => revolved(
    [[g, y0], [t, y0], [t, y1], [g, y1], [g, y0]], t,
  ).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
  const ring = mergeSolids([
    plate(half.map(([x, y]) => new THREE.Vector2(x, y)), [], -t, t, 0.07),
    plate(half.map(([x, y]) => new THREE.Vector2(-x, -y)), [], -t, t, 0.07),
    sleeve(BOSS_INNER, BOSS_OUTER), sleeve(-BOSS_OUTER, -BOSS_INNER),
  ]);
  // 판 좌표 (x, y, z) → 케이지 좌표 (Z, X, Y)
  ring.applyMatrix4(new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  const base = ai + 0.15;
  const shoulder = D.bridgeInner - 0.08;
  const seat = D.middlePinionEnd + 0.08;
  const far = D.bridgeInner + D.bridgeThickness / 2 + 0.08;
  const P = MIDDLE_PIVOT;
  const shafts = new SolidBuilder();
  pushRevolved(shafts, [[0, base], [0.2, base], [0.2, shoulder - 0.06], [P, shoulder], [P, seat], [0, seat]], ringSteps(0.2));
  pushRevolved(shafts, [[0, -far], [P, -far], [P, -shoulder], [0.2, -shoulder + 0.06], [0.2, -base], [0, -base]], ringSteps(0.2));
  return mergeSolids([ring, shafts.build()]);
}

/** 고정 4번 휠(25날). 축이 Z고 두께 중심이 z = 0이다. 이스케이프 피니언이 둘레를 구른다. */
export function createFixedFourthGeometry(): THREE.BufferGeometry {
  return createGearGeometry({
    module: ESCAPE_PINION.module, teeth: FIXED_FOURTH_TEETH, thickness: D.fixedFourthThickness, boreRadius: 0.2, boss: false,
  });
}

/** 안쪽 케이지 필러 3개가 서는 방위(°). 탈진기 쪽(0°)을 비운다. */
const PILLAR_ANGLES = [60, 180, 300] as const;

/**
 * 안쪽 케이지의 프레임 한 장과 그 바깥으로 나가는 케이지 피벗 축. 로컬 Z가 케이지 축(= 밸런스 축)이다.
 * 아래 프레임은 탈진기 쪽 부채꼴을 막힌 판으로 남겨 이스케이프·팔레트 아래 보석과 브릿지 발을 받고,
 * 위 프레임은 스포크 3개짜리 살이다. 축은 중간 케이지 보스 바로 앞에서 피벗으로 가늘어져 보스의 보석에 꽂힌다.
 * 위 피벗은 보석을 지나 피니언이 끼는 자리까지 나가고, 아래 축은 고정 4번 휠의 보어를 지난다.
 */
export function createInnerFrameGeometry(which: 'upper' | 'lower'): THREE.BufferGeometry {
  const R = D.frameRadius;
  const z0 = L.frameInner;
  const z1 = L.frameInner + L.frameThickness;
  const outline = circlePoints(R, ringSteps(R));
  if (which === 'upper') {
    const windows = PILLAR_ANGLES.map((c) => sectorWindow(0.85, R - 0.5, (c + 10) * DEG, (c + 110) * DEG));
    const frame = plate(outline, windows.map((points) => ({ points, chamfer: 0.06 })), z0, z1, 0.06);
    const end = D.innerPinionEnd + 0.05;
    const shoulder = BOSS_INNER - 0.06;
    return mergeSolids([frame, revolved([
      [0, z1 - 0.05], [0.16, z1 - 0.05], [0.16, shoulder - 0.04], [INNER_PIVOT, shoulder], [INNER_PIVOT, end], [0, end],
    ], 0.16)]);
  }
  const { escape, pallet, escapeJewelRadius, palletJewelRadius } = ESCAPEMENT_LAYOUT;
  const holes: PlateLoop[] = [
    { points: sectorWindow(0.95, R - 0.5, 75 * DEG, 165 * DEG), chamfer: 0.06 },
    { points: sectorWindow(0.95, R - 0.5, 195 * DEG, 285 * DEG), chamfer: 0.06 },
    { points: circlePoints(escapeJewelRadius + 0.01, ringSteps(escapeJewelRadius), escape.x, escape.y), chamfer: 0.02 },
    { points: circlePoints(palletJewelRadius + 0.01, ringSteps(palletJewelRadius), pallet.x, pallet.y), chamfer: 0.02 },
  ];
  const frame = plate(outline, holes, -z1, -z0, 0.06);
  const end = BOSS_OUTER - 0.04;
  const shoulder = BOSS_INNER - 0.02;
  return mergeSolids([frame, revolved([
    [0, -end], [INNER_PIVOT, -end], [INNER_PIVOT, -shoulder], [0.16, -shoulder + 0.04], [0.16, -z1 + 0.05], [0, -z1 + 0.05],
  ], 0.16)]);
}

/** 탈진기 브릿지: 두 발 위에 얹혀 이스케이프 휠과 팔레트 포크의 위 보석을 잡는 판(밸런스 림 밑). */
export function createEscapementBridgeGeometry(): THREE.BufferGeometry {
  const { escape, pallet, feet, escapeJewelRadius, palletJewelRadius } = ESCAPEMENT_LAYOUT;
  const outline = strokeOutline([feet[0], pallet, escape, feet[1]], 0.5);
  return plate(outline, [
    { points: circlePoints(escapeJewelRadius + 0.01, ringSteps(escapeJewelRadius), escape.x, escape.y), chamfer: 0.02 },
    { points: circlePoints(palletJewelRadius + 0.01, ringSteps(palletJewelRadius), pallet.x, pallet.y), chamfer: 0.02 },
  ], L.bridgeBottom, L.bridgeTop, 0.05);
}

/** 케이지 하드웨어가 놓이는 자리(그 세트가 붙는 그룹의 로컬 좌표). */
export interface CageScrewSite { x: number; y: number; z: number; axis?: [number, number, number]; back?: boolean }
export interface CageJewelSite extends CageScrewSite { r: number }
export interface CagePillarSite { x: number; y: number; zTop: number; zBottom: number; r: number }
export interface CageSites {
  /** 이 자리들의 좌표계가 되는 그룹(하드웨어 로컬 세트의 부모). */
  parent: THREE.Object3D;
  screws: CageScrewSite[];
  jewels: CageJewelSite[];
  pillars: CagePillarSite[];
}

export interface TourbillonParams {
  materials: EscapementMaterials & {
    /** 케이지 프레임(크로스·브릿지·링·프레임). */
    cage: THREE.Material;
    /** 고정 휠 3개. */
    wheel: THREE.Material;
  };
  /** 헤어스프링 리본의 길이 방향 분할 수(품질 프리셋용, 기본 220). */
  hairspringSegments?: number;
  /** 투르비용 코크 밑면의 무브먼트 z. 고정 휠 1의 허브가 여기에 붙는다. */
  cockUndersideZ?: number;
}

export interface TourbillonHandle {
  /** 전체(무브먼트에 고정). 원점이 케이지 축 위의 무브먼트 z = 0이다. */
  group: THREE.Group;
  /** 무브먼트에 고정된 크라운 휠 1. */
  fixedWheel: THREE.Mesh;
  /** 바깥 케이지(로컬 Z 둘레로 돈다). 원점이 구 중심이다. */
  outerCage: THREE.Group;
  /** 중간 케이지(로컬 Z = 바깥 케이지의 X 둘레로 돈다). */
  middleCage: THREE.Group;
  /** 안쪽 케이지(로컬 Z = 중간 케이지의 X 둘레로 돈다). 로컬 Z가 밸런스 축이다. */
  innerCage: THREE.Group;
  escapement: EscapementHandle;
  /**
   * 밸런스 축 양 끝의 충격 방지 장치가 붙는 그룹(안쪽 케이지의 자식, 배율 0.5). 이 그룹의 로컬 z = ±5가
   * 위·아래 프레임 안쪽 면 바로 밑, 스태프 피벗 끝이 닿는 자리다.
   */
  incablocMount: THREE.Group;
  /** 케이지별 나사·보석·필러 자리. 조립 쪽이 하드웨어 로컬 세트로 옮긴다. */
  sites: { outer: CageSites; middle: CageSites; inner: CageSites; balance: CageSites };
  /**
   * 바깥 케이지 각(rad)으로 세 케이지와 탈진기를 놓는다. 바깥 케이지는 투르비용 피니언과 한 몸이라
   * 피니언의 회전각을 그대로 넘긴다 — 안쪽 축과 박자는 전부 잇수 비에서 나온다.
   * beat를 주면 밸런스·포크는 그 박자(연속값)의 자세를 쓴다: 케이지를 박자 걸음(steppedOuterAngle)으로
   * 놓을 때, 걸음 사이에도 밸런스가 계속 진동하도록 걸음 전의 박자를 넘긴다.
   */
  update(outerAngle: number, beat?: number): void;
}

/**
 * 3축 투르비용. 계층은 바깥 케이지(무브먼트 Z, 60초) ⊃ 중간 케이지(바깥 케이지의 X, 30초) ⊃
 * 안쪽 케이지(중간 케이지의 X, 15초) ⊃ 탈진기다. 세 축은 구 중심에서 서로 직교한다.
 */
export function createTourbillon(params: TourbillonParams): TourbillonHandle {
  const mats = params.materials;
  const group = new THREE.Group();
  const named = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  };

  // 조립체 전체를 배율로 키운다. 아래 좌표는 모두 조립체 로컬(배율 1)이라 구 중심 높이도 배율로 나눠 둔다.
  group.scale.setScalar(TOURBILLON_SCALE);
  const centerZ = D.centerZ / TOURBILLON_SCALE;

  // ── 무브먼트에 고정: 크라운 휠 1 ─────────────────────────────────────
  const hubTop = ((params.cockUndersideZ ?? 7.48) - D.centerZ) / TOURBILLON_SCALE - 0.004;
  const fixedWheel = named('tourbillon:fixedWheel1', createFixedWheelGeometry(hubTop), mats.wheel);
  fixedWheel.position.z = centerZ;
  group.add(fixedWheel);

  // ── 바깥 케이지 ──────────────────────────────────────────────────────
  const outerCage = new THREE.Group();
  outerCage.position.z = centerZ;
  group.add(outerCage);
  const crossGeometry = createOuterCrossGeometry();
  const frontCross = named('tourbillon:outerCross', crossGeometry, mats.cage);
  const backCross = named('tourbillon:outerCross', crossGeometry, mats.cage);
  backCross.rotation.x = Math.PI;
  outerCage.add(frontCross, backCross);
  // 중간 케이지 피벗을 받는 ±X 브릿지에만 보석 구멍이 있다.
  const bridgeGeometries = [createCageBridgeGeometry(true), createCageBridgeGeometry(false)];
  const outerSites: CageSites = { parent: outerCage, screws: [], jewels: [], pillars: [] };
  for (let k = 0; k < 4; k++) {
    const bridge = named('tourbillon:cageBridge', bridgeGeometries[k % 2], mats.cage);
    bridge.rotation.z = (k * Math.PI) / 2;
    outerCage.add(bridge);
    // 팔 끝 네 갈래에 하나씩: 머리가 브릿지 바깥 면에 앉는다.
    for (const lat of [PRONG_SCREW.latitude, -PRONG_SCREW.latitude]) {
      for (const az of [PRONG_SCREW.azimuth, -PRONG_SCREW.azimuth]) {
        const a = (90 * k + az) * DEG;
        const axis: [number, number, number] = [
          Math.cos(lat * DEG) * Math.cos(a), Math.cos(lat * DEG) * Math.sin(a), Math.sin(lat * DEG),
        ];
        outerSites.screws.push({ x: axis[0] * BRIDGE_OUTER, y: axis[1] * BRIDGE_OUTER, z: axis[2] * BRIDGE_OUTER, axis });
      }
    }
  }
  // 중간 케이지 피벗 보석: ±X 브릿지의 구멍에, 오일 싱크가 바깥을 향하게.
  const bridgeMid = D.bridgeInner + D.bridgeThickness / 2;
  outerSites.jewels.push(
    { x: bridgeMid, y: 0, z: 0, r: BRIDGE.jewelRadius, axis: [1, 0, 0] },
    { x: -bridgeMid, y: 0, z: 0, r: BRIDGE.jewelRadius, axis: [-1, 0, 0] },
  );
  const secondWheel = named('tourbillon:fixedWheel2', createSecondFixedWheelGeometry(), mats.wheel);
  outerCage.add(secondWheel);
  // 크라운 휠 2는 +X 팔 두 장 밑에 닿아 있다 — 팔을 지나 링 몸통에 박히는 나사 둘로 고정한다.
  const w2 = crownWheelInfo(FIXED_WHEEL_2);
  for (const sign of [1, -1]) {
    const v = new THREE.Vector3((w2.rootZ + w2.backZ) / 2, 0, (sign * (FIXED_WHEEL_2.innerRadius + FIXED_WHEEL_2.outerRadius)) / 2)
      .normalize();
    outerSites.screws.push({ x: v.x * CROSS_OUTER, y: 0, z: v.z * CROSS_OUTER, axis: [v.x, 0, v.z] });
  }

  // ── 중간 케이지 ──────────────────────────────────────────────────────
  const middleMount = new THREE.Group();
  middleMount.applyMatrix4(LAY_ALONG_X);
  outerCage.add(middleMount);
  const middleCage = new THREE.Group();
  middleMount.add(middleCage);
  middleCage.add(named('tourbillon:middleRing', createMiddleCageGeometry(), mats.cage));
  const middlePinion = named('tourbillon:middlePinion', createMiddlePinionGeometry(), mats.pinion);
  middlePinion.position.z = D.middlePinionEnd - D.middlePinionThickness / 2;
  // 케이지 각 0에서 고정 휠의 잇 0이 피니언의 골에 들어오도록 반 피치 돌려 둔다.
  middlePinion.rotation.z = Math.PI / TOURBILLON_GEARING.middlePinion;
  middleCage.add(middlePinion);

  // 안쪽 축 받침: 로컬 Z가 안쪽 케이지의 축(중간 케이지의 X)이다. 중간 케이지에 고정된 것들이 여기에 놓인다.
  const innerMount = new THREE.Group();
  innerMount.applyMatrix4(LAY_ALONG_X);
  middleCage.add(innerMount);
  // 보스 안쪽 면에 얹힌다(안쪽 케이지의 아래 프레임 바로 밑).
  const fourthTop = -BOSS_INNER + 0.005 + D.fixedFourthThickness;
  const fixedFourth = named('tourbillon:fixedFourth', createFixedFourthGeometry(), mats.wheel);
  fixedFourth.position.z = fourthTop - D.fixedFourthThickness / 2;
  // 이스케이프 피니언(박자 0에서 잇 하나가 케이지 축 반대쪽을 향한다)의 골과 맞도록 반 피치 돌려 둔다.
  fixedFourth.rotation.z = Math.PI / FIXED_FOURTH_TEETH;
  innerMount.add(fixedFourth);
  const middleSites: CageSites = {
    parent: innerMount,
    // 고정 4번 휠을 보스에 조이는 나사 둘(머리가 안쪽 케이지 쪽).
    screws: [{ x: 0.42, y: 0, z: fourthTop }, { x: -0.42, y: 0, z: fourthTop }],
    // 안쪽 케이지 피벗 보석: 보스 바깥 면에 조금 솟게 묻는다.
    jewels: [
      { x: 0, y: 0, z: BOSS_OUTER - 0.08, r: 0.5 },
      { x: 0, y: 0, z: -(BOSS_OUTER - 0.08), r: 0.5, back: true },
    ],
    pillars: [],
  };

  // ── 안쪽 케이지 ──────────────────────────────────────────────────────
  const innerCage = new THREE.Group();
  innerMount.add(innerCage);
  innerCage.add(
    named('tourbillon:innerFrame', createInnerFrameGeometry('upper'), mats.cage),
    named('tourbillon:innerFrame', createInnerFrameGeometry('lower'), mats.cage),
    named('tourbillon:escapementBridge', createEscapementBridgeGeometry(), mats.cage),
  );
  const innerPinion = named('tourbillon:innerPinion', createInnerPinionGeometry(), mats.pinion);
  innerPinion.position.z = D.innerPinionEnd - D.innerPinionThickness / 2;
  innerPinion.rotation.z = Math.PI / TOURBILLON_GEARING.innerPinion;
  innerCage.add(innerPinion);

  const escapement = createEscapement({ materials: mats, hairspringSegments: params.hairspringSegments });
  innerCage.add(escapement.group);

  const incablocMount = new THREE.Group();
  incablocMount.scale.setScalar(0.5);
  innerCage.add(incablocMount);

  const frameOuter = L.frameInner + L.frameThickness;
  const { escape, pallet, feet, escapeJewelRadius, palletJewelRadius } = ESCAPEMENT_LAYOUT;
  const innerSites: CageSites = { parent: innerCage, screws: [], jewels: [], pillars: [] };
  for (const deg of PILLAR_ANGLES) {
    const x = D.pillarRadius * Math.cos(deg * DEG);
    const y = D.pillarRadius * Math.sin(deg * DEG);
    innerSites.pillars.push({ x, y, zTop: L.frameInner, zBottom: -L.frameInner, r: 0.17 });
    innerSites.screws.push({ x, y, z: frameOuter }, { x, y, z: -frameOuter, back: true });
  }
  for (const foot of feet) {
    innerSites.pillars.push({ x: foot.x, y: foot.y, zTop: L.bridgeBottom, zBottom: -L.frameInner, r: 0.15 });
    innerSites.screws.push({ x: foot.x, y: foot.y, z: L.bridgeTop });
  }
  // 이스케이프·팔레트 축 보석: 아래는 프레임 바깥 면, 위는 브릿지 윗면에 조금 솟게 묻는다.
  const flush = (r: number): number => 0.2 * r - 0.01;
  innerSites.jewels.push(
    { x: escape.x, y: escape.y, z: -frameOuter + flush(escapeJewelRadius), r: escapeJewelRadius, back: true },
    { x: escape.x, y: escape.y, z: L.bridgeTop - flush(escapeJewelRadius), r: escapeJewelRadius },
    { x: pallet.x, y: pallet.y, z: -frameOuter + flush(palletJewelRadius), r: palletJewelRadius, back: true },
    { x: pallet.x, y: pallet.y, z: L.bridgeTop - flush(palletJewelRadius), r: palletJewelRadius },
  );
  const balanceSites: CageSites = { parent: escapement.balance, screws: balanceTimingScrews(), jewels: [], pillars: [] };

  const update = (outerAngle: number, beat?: number): void => {
    const a = tourbillonAngles(outerAngle);
    outerCage.rotation.z = a.outer;
    middleCage.rotation.z = a.middle;
    innerCage.rotation.z = a.inner;
    escapement.update(beat ?? a.beat);
  };
  update(0);

  return {
    group, fixedWheel, outerCage, middleCage, innerCage, escapement, incablocMount,
    sites: { outer: outerSites, middle: middleSites, inner: innerSites, balance: balanceSites },
    update,
  };
}
