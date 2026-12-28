// 인벌류트 치형 기어를 파라메트릭으로 생성하는 지오메트리 모듈
import * as THREE from 'three';
import {
  SolidBuilder, pushPlate, pushRevolved, boreLoop, circlePoints, ringSteps, detailSteps, partDetail,
  CHAMFER_SLOPE, type PlateLoop,
} from './flatPart';

/**
 * 잎 5~8개짜리 피니언을 미는 휠의 이끝 라운드(이끝 랜드 반폭 대비). 이끝을 오지브 꼴로 끝까지 굴린다 — 작은 피니언은 기초원 아래
 * 플랭크가 방사선이라, 이끝 모서리가 선 휠은 물림 한 주기에 그 플랭크를 0.013~0.036 파고든다(굴리면 0.01 이하).
 * 실물 시계 휠의 이끝도 둥근 오지브다.
 */
export const WHEEL_TIP_ROUND = 1;

export interface GearParams {
  /** 모듈 (피치원 지름 / 잇수), mm */
  module: number;
  /** 잇수 */
  teeth: number;
  /** 두께, mm */
  thickness: number;
  /** 중심 구멍 반지름, mm (0이면 구멍 없음) */
  boreRadius?: number;
  /** 압력각, 도 (기본 20) */
  pressureAngleDeg?: number;
  /** 스포크 개수 (0이면 솔리드 원판) */
  spokes?: number;
  /** 스포크 굵기 비율 (0~1, 기본 0.22). 스포크 가운데 폭이 이 각도 비율에 맞고, 허브 쪽은 넓고 림 쪽은 좁다. */
  spokeWidthRatio?: number;
  /** 림(잇 안쪽 테두리) 두께 비율 (기본 0.18) */
  rimRatio?: number;
  /** 허브 반지름 비율 (기본 0.28) */
  hubRatio?: number;
  /** 플랭크 샘플 수 (기본 5, 품질 배율 적용) */
  flankSamples?: number;
  /** 이끝 모서리 라운드 크기(이끝 랜드 반폭 대비 0~1). 기본은 휠 0.35, 피니언 0.9(잎 모양). */
  tipRound?: number;
  /** 허브 보스(끝 면에서 솟은 칼라). 기본은 휠 true, 피니언 false. 보어가 없거나 링 기어면 생기지 않는다. */
  boss?: boolean;
}

export interface GearInfo {
  pitchRadius: number;
  tipRadius: number;
  rootRadius: number;
}

/** 스포크 없이 잇수가 이 값 이하면 피니언으로 본다: 이끝을 잎 모양으로 크게 굴리고 끝 면에 허브 보스를 두지 않는다. */
const PINION_MAX_TEETH = 12;
const isPinion = (params: GearParams): boolean => params.teeth <= PINION_MAX_TEETH && !params.spokes;
/** 이 모듈 미만의 기어는 이 모서리에 모따기를 내지 않는다. */
const SHARP_TOOTH_MODULE = 0.25;

/** 기어 치수 계산 (배치 시 축간거리 = 두 기어 pitchRadius 합) */
export function gearInfo(params: GearParams): GearInfo {
  const m = params.module;
  const z = params.teeth;
  const r = (m * z) / 2;
  return { pitchRadius: r, tipRadius: r + m, rootRadius: r - 1.25 * m };
}

function involuteFunc(alpha: number): number {
  return Math.tan(alpha) - alpha;
}

/** 모서리 corner를 2차 베지어로 굴린 점들(from → to, 양 끝 포함)을 out에 잇는다. */
function pushRound(out: THREE.Vector2[], from: THREE.Vector2, corner: THREE.Vector2, to: THREE.Vector2, steps: number): void {
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push(new THREE.Vector2(
      u * u * from.x + 2 * u * t * corner.x + t * t * to.x,
      u * u * from.y + 2 * u * t * corner.y + t * t * to.y,
    ));
  }
}

const polar = (r: number, a: number): THREE.Vector2 => new THREE.Vector2(r * Math.cos(a), r * Math.sin(a));

/**
 * 인벌류트 기어의 바깥 윤곽(반시계). 잇 k의 중심선은 k × 2π/z에 놓인다.
 * 이뿌리는 필렛으로, 이끝 모서리는 라운드로 굴린다(피치·이끝·이뿌리 반지름은 gearInfo 그대로).
 */
export function toothOutline(params: GearParams): THREE.Vector2[] {
  const m = params.module;
  const z = params.teeth;
  const pa = ((params.pressureAngleDeg ?? 20) * Math.PI) / 180;
  const samples = params.flankSamples ?? detailSteps(5, 2);
  const cornerSteps = detailSteps(m >= 0.4 ? 3 : 2, 1);

  const r = (m * z) / 2; // 피치원
  const rb = r * Math.cos(pa); // 기초원
  const ra = r + m; // 이끝원
  const rf = Math.max(r - 1.25 * m, 0.2 * m); // 이뿌리원
  const toothPitch = (2 * Math.PI) / z;

  // 피치원에서의 잇 반각 + 인벌류트 보정: 반지름별 플랭크 각도 오프셋(기초원 아래는 방사선이다)
  const halfToothAtPitch = Math.PI / (2 * z);
  const flankOffsetAt = (rr: number): number => {
    const alpha = Math.acos(Math.min(rb / rr, 1));
    return halfToothAtPitch + involuteFunc(pa) - involuteFunc(alpha);
  };

  // 이뿌리 필렛: 이뿌리 랜드가 좁으면(피니언) 랜드 전체가 둥근 바닥이 된다.
  const rootOff = flankOffsetAt(Math.max(rf, rb));
  const rootGap = toothPitch / 2 - rootOff;
  const fillet = Math.min(0.3 * m, rootGap * rf * 0.95, (ra - rf) * 0.3);
  const rFilletTop = rf + fillet;
  const filletAngle = fillet / rf;

  // 이끝 라운드: 이끝 랜드와 플랭크를 같은 길이만큼 깎아 굴린다.
  const tipOff = flankOffsetAt(ra);
  const tipLand = (params.tipRound ?? (isPinion(params) ? 0.9 : 0.35)) * tipOff * ra;
  const rTipStart = ra - Math.min(tipLand, (ra - rFilletTop) * 0.5);
  const tipAngle = tipLand / ra;

  // 잇 하나(중심선 = +X축)의 리딩 쪽 절반: 이뿌리 → 이끝
  const half: THREE.Vector2[] = [];
  pushRound(half, polar(rf, -rootOff - filletAngle), polar(rf, -rootOff), polar(rFilletTop, -flankOffsetAt(rFilletTop)), cornerSteps);
  // 기초원 아래는 곧은 방사선이라 점을 두지 않고, 인벌류트 구간만 나눈다.
  const rInvolute = Math.max(rFilletTop, rb);
  for (let i = rInvolute > rFilletTop ? 0 : 1; i < samples; i++) {
    const rr = rInvolute + ((rTipStart - rInvolute) * i) / samples;
    half.push(polar(rr, -flankOffsetAt(rr)));
  }
  pushRound(half, polar(rTipStart, -flankOffsetAt(rTipStart)), polar(ra, -tipOff), polar(ra, -tipOff + tipAngle), cornerSteps);

  // 트레일링 쪽은 거울상, 그 뒤로 다음 잇까지의 이뿌리 랜드
  const tooth = [...half];
  for (let i = half.length - 1; i >= 0; i--) tooth.push(new THREE.Vector2(half[i].x, -half[i].y));
  const landStart = rootOff + filletAngle;
  const landSpan = toothPitch - 2 * landStart;
  const landSteps = Math.ceil(landSpan / (Math.PI / 18));
  for (let i = 1; i < landSteps; i++) tooth.push(polar(rf, landStart + (landSpan * i) / landSteps));

  const pts: THREE.Vector2[] = [];
  for (let k = 0; k < z; k++) {
    const c = Math.cos(k * toothPitch);
    const s = Math.sin(k * toothPitch);
    for (const p of tooth) pts.push(new THREE.Vector2(p.x * c - p.y * s, p.x * s + p.y * c));
  }
  return pts;
}

/**
 * 안쪽 이(내치)를 깎아 낸 구멍의 윤곽(반시계). 이 골 k의 중심선은 k × 2π/z에 놓인다.
 * addendum은 피치원에서 안으로 솟은 이끝 높이(모듈 배수), play는 골을 양옆으로 넓히는 여유(mm)다.
 */
export function internalToothOutline(module: number, teeth: number, addendum: number, play: number): THREE.Vector2[] {
  const pa = (20 * Math.PI) / 180;
  const r = (module * teeth) / 2;
  const rb = r * Math.cos(pa);
  const [tip, root] = [r - addendum * module, r + 1.25 * module];
  const steps = detailSteps(4, 2);
  const flank = Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const rr = tip + ((root - tip) * i) / steps;
    return [rr, Math.PI / (2 * teeth) + involuteFunc(pa) - involuteFunc(Math.acos(rb / rr)) + play / rr];
  });
  return Array.from({ length: teeth }, (_, k) => {
    const mid = (k * 2 * Math.PI) / teeth;
    return [...flank.map(([rr, a]) => polar(rr, mid - a)), ...[...flank].reverse().map(([rr, a]) => polar(rr, mid + a))];
  }).flat();
}

export interface Crossing {
  /** 스포크 사이 창 윤곽들. */
  windows: THREE.Vector2[][];
  /** 림 쪽 스포크 반폭. */
  rimHalf: number;
}

/**
 * 스포크 사이 창(크로싱). 스포크는 허브 쪽이 넓고 림 쪽이 좁은 곧은 팔이고, 창의 네 모서리는 필렛으로 굴린다.
 * 스포크 s의 중심선은 s × 2π/spokes에 놓인다.
 */
export function crossing(
  params: Pick<GearParams, 'spokes' | 'spokeWidthRatio'>, hubOuter: number, rimInner: number,
): Crossing {
  const spokes = params.spokes!;
  const sector = (2 * Math.PI) / spokes;
  const spokeHalfAngle = ((params.spokeWidthRatio ?? 0.22) * Math.PI) / spokes;
  const midHalf = ((hubOuter + rimInner) / 2) * Math.sin(spokeHalfAngle);
  const hubHalf = Math.min(midHalf * 1.25, hubOuter * Math.sin(sector / 2) * 0.7);
  const rimHalf = Math.min(midHalf * 0.75, hubHalf);
  const aHub = Math.asin(hubHalf / hubOuter);
  const aRim = Math.asin(rimHalf / rimInner);

  // 창 하나(스포크 0과 스포크 1 사이)의 네 모서리
  const h1 = polar(hubOuter, aHub);
  const r1 = polar(rimInner, aRim);
  const r2 = polar(rimInner, sector - aRim);
  const h2 = polar(hubOuter, sector - aHub);
  const out1 = r1.clone().sub(h1);
  const spokeLength = out1.length();
  out1.normalize();
  const in2 = h2.clone().sub(r2).normalize();

  const hubFillet = Math.min(1.2 * midHalf, 0.3 * spokeLength, 0.4 * hubOuter * (sector - 2 * aHub));
  const rimFillet = Math.min(0.9 * midHalf, 0.3 * spokeLength, 0.3 * rimInner * (sector - 2 * aRim));
  const hubTrim = hubFillet / hubOuter;
  const rimTrim = rimFillet / rimInner;
  const filletSteps = detailSteps(4, 2);

  const one: THREE.Vector2[] = [];
  pushRound(one, polar(hubOuter, aHub + hubTrim), h1, h1.clone().addScaledVector(out1, hubFillet), filletSteps);
  pushRound(one, r1.clone().addScaledVector(out1, -rimFillet), r1, polar(rimInner, aRim + rimTrim), filletSteps);
  const rimSpan = sector - 2 * (aRim + rimTrim);
  const rimSteps = detailSteps(Math.ceil(rimSpan / (Math.PI / 36)), 2);
  for (let i = 1; i < rimSteps; i++) one.push(polar(rimInner, aRim + rimTrim + (rimSpan * i) / rimSteps));
  pushRound(one, polar(rimInner, sector - aRim - rimTrim), r2, r2.clone().addScaledVector(in2, rimFillet), filletSteps);
  pushRound(one, h2.clone().addScaledVector(in2, -hubFillet), h2, polar(hubOuter, sector - aHub - hubTrim), filletSteps);
  const hubSpan = sector - 2 * (aHub + hubTrim);
  const hubSteps = detailSteps(Math.ceil(hubSpan / (Math.PI / 18)), 2);
  for (let i = 1; i < hubSteps; i++) one.push(polar(hubOuter, sector - aHub - hubTrim - (hubSpan * i) / hubSteps));

  const windows: THREE.Vector2[][] = [];
  for (let s = 0; s < spokes; s++) {
    const c = Math.cos(s * sector);
    const sn = Math.sin(s * sector);
    windows.push(one.map((p) => new THREE.Vector2(p.x * c - p.y * sn, p.x * sn + p.y * c)));
  }
  return { windows, rimHalf };
}

function buildGear(params: GearParams): THREE.BufferGeometry {
  const m = params.module;
  const z = params.teeth;
  const t = params.thickness;
  const bore = params.boreRadius ?? 0;
  const rf = Math.max((m * z) / 2 - 1.25 * m, 0.2 * m);
  const z0 = -t / 2;
  const z1 = t / 2;

  // 이는 모듈에 맞춘 가는 모따기, 림·스포크·창은 앙글라주로 읽히는 굵은 모따기.
  // 모듈 0.25 미만의 잔 이는 모따기 폭이 0.02mm에 못 미쳐 읽히지 않으므로 날모서리로 두고 측벽 삼각형을 아낀다.
  const toothChamfer = m < SHARP_TOOTH_MODULE ? 0 : Math.min(0.2 * t, 0.08 * m);
  const holes: PlateLoop[] = [];
  let seat = rf; // 보스가 앉을 원판의 바깥 반지름
  if ((params.spokes ?? 0) > 0) {
    const rimInner = rf * (1 - (params.rimRatio ?? 0.18));
    const hubOuter = Math.max(rf * (params.hubRatio ?? 0.28), bore + 0.3 * m);
    if (rimInner > hubOuter + 0.2 * m) {
      const { windows, rimHalf } = crossing(params, hubOuter, rimInner);
      // 허브 벽(창 안쪽 ~ 보어)이 얇으면 창과 보어의 모따기가 서로 넘지 않게 벽 두께로 묶는다.
      const chamfer = Math.min(0.2 * t, 0.14, 0.6 * rimHalf, 0.3 * (rf - rimInner), 0.3 * (hubOuter - bore));
      for (const points of windows) holes.push({ points, chamfer });
      seat = hubOuter;
    }
  }

  const b = new SolidBuilder();
  const outer: PlateLoop = { points: toothOutline(params), chamfer: toothChamfer };
  const bossWall = Math.min(0.5 * (seat - bore), Math.max(bore, 0.6 * m));
  const wantBoss = params.boss ?? !isPinion(params);
  if (wantBoss && bore > 0 && bore < 0.5 * seat && bossWall >= 0.1) {
    // 허브 보스: 양 끝 면에서 솟은 칼라와 그 가운데 보어를 한 단면으로 돌려 판의 캡 구멍(소켓)에 잇는다.
    const bossR = bore + bossWall;
    const n = ringSteps(bossR);
    const h = 0.08 * t;
    const cv = 0.45 * h;
    const ch = cv / CHAMFER_SLOPE;
    const rb = bore / Math.cos(Math.PI / n); // 외접 다각형: 변의 가운데가 보어 반지름에 닿는다
    pushPlate(b, outer, holes, z0, z1, [circlePoints(bossR, n)]);
    pushRevolved(b, [
      [bossR, z1], [bossR, z1 + h - cv], [bossR - ch, z1 + h], [rb + ch, z1 + h], [rb, z1 + h - cv],
      [rb, z0 - h + cv], [rb + ch, z0 - h], [bossR - ch, z0 - h], [bossR, z0 - h + cv], [bossR, z0],
    ], n);
  } else {
    if (bore > 0) holes.push({ points: boreLoop(bore), chamfer: Math.min(toothChamfer, bore * 0.25, 0.3 * (seat - bore)) });
    pushPlate(b, outer, holes, z0, z1);
  }
  const geo = b.build();
  geo.userData.boreRadius = bore;
  return geo;
}

const cache = new Map<string, THREE.BufferGeometry>();

/**
 * 인벌류트 기어 3D 지오메트리. 원점이 축이고 두께 중심이 z = 0, 끝 면은 평평한 ±Z 평면이다.
 * 같은 파라미터·같은 품질 배율이면 같은 지오메트리 인스턴스를 돌려준다(여러 메시가 공유한다) —
 * 받은 지오메트리를 제자리에서 변형하거나 dispose하지 말 것. 보어 반지름은 userData.boreRadius에 남는다.
 */
export function createGearGeometry(params: GearParams): THREE.BufferGeometry {
  const key = [
    params.module, params.teeth, params.thickness, params.boreRadius, params.pressureAngleDeg, params.spokes,
    params.spokeWidthRatio, params.rimRatio, params.hubRatio, params.flankSamples, params.tipRound, params.boss,
    partDetail(),
  ].join('|');
  let geo = cache.get(key);
  if (!geo) {
    geo = buildGear(params);
    cache.set(key, geo);
  }
  return geo;
}

/**
 * 피니언(작은 구동 기어)용 프리셋. 스포크·보스 없이 솔리드이고 이끝이 잎 모양이다.
 */
export function createPinionGeometry(module: number, teeth: number, thickness: number, boreRadius = 0): THREE.BufferGeometry {
  return createGearGeometry({ module, teeth, thickness, boreRadius, spokes: 0, tipRound: 0.9, boss: false });
}
