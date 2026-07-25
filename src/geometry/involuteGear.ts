// 인벌류트 치형 기어를 파라메트릭으로 생성하는 지오메트리 모듈
import * as THREE from 'three';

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
  /** 스포크 굵기 비율 (0~1, 기본 0.22) */
  spokeWidthRatio?: number;
  /** 림(잇 안쪽 테두리) 두께 비율 (기본 0.18) */
  rimRatio?: number;
  /** 허브 반지름 비율 (기본 0.28) */
  hubRatio?: number;
  /** 플랭크 샘플 수 (기본 6) */
  flankSamples?: number;
}

export interface GearInfo {
  pitchRadius: number;
  tipRadius: number;
  rootRadius: number;
}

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

/**
 * 인벌류트 기어의 2D 외곽 Shape를 생성한다.
 * 잇 중심선 기준 대칭 플랭크를 잇수만큼 반복한다.
 */
export function gearShape(params: GearParams): THREE.Shape {
  const m = params.module;
  const z = params.teeth;
  const pa = ((params.pressureAngleDeg ?? 20) * Math.PI) / 180;
  const samples = params.flankSamples ?? 6;

  const r = (m * z) / 2; // 피치원
  const rb = r * Math.cos(pa); // 기초원
  const ra = r + m; // 이끝원
  const rf = Math.max(r - 1.25 * m, 0.2 * m); // 이뿌리원
  const rFlankStart = Math.max(rf, rb);

  // 피치원에서의 잇 반각 + 인벌류트 보정: 반지름별 플랭크 각도 오프셋
  const halfToothAtPitch = Math.PI / (2 * z);
  const flankOffsetAt = (rr: number): number => {
    const alpha = Math.acos(Math.min(rb / rr, 1));
    return halfToothAtPitch + involuteFunc(pa) - involuteFunc(alpha);
  };

  const pts: Array<[number, number]> = [];
  const toothPitch = (2 * Math.PI) / z;

  for (let k = 0; k < z; k++) {
    const center = k * toothPitch;

    // 이뿌리 원호: 이전 잇 트레일링 끝 → 이번 잇 리딩 시작
    const rootHalfGap = toothPitch / 2 - flankOffsetAt(rFlankStart);
    const rootStart = center - rootHalfGap;
    const rootEnd = center - flankOffsetAt(rFlankStart);
    const rootArcSteps = 3;
    for (let i = 0; i <= rootArcSteps; i++) {
      const a = rootStart + ((rootEnd - rootStart) * i) / rootArcSteps;
      pts.push([rf * Math.cos(a), rf * Math.sin(a)]);
    }

    // 리딩 플랭크 (rFlankStart → ra)
    for (let i = 0; i <= samples; i++) {
      const rr = rFlankStart + ((ra - rFlankStart) * i) / samples;
      const off = flankOffsetAt(rr);
      const a = center - off;
      pts.push([rr * Math.cos(a), rr * Math.sin(a)]);
    }

    // 이끝 원호
    const tipOff = flankOffsetAt(ra);
    const tipSteps = 2;
    for (let i = 1; i < tipSteps; i++) {
      const a = center - tipOff + ((2 * tipOff) * i) / tipSteps;
      pts.push([ra * Math.cos(a), ra * Math.sin(a)]);
    }

    // 트레일링 플랭크 (ra → rFlankStart)
    for (let i = samples; i >= 0; i--) {
      const rr = rFlankStart + ((ra - rFlankStart) * i) / samples;
      const off = flankOffsetAt(rr);
      const a = center + off;
      pts.push([rr * Math.cos(a), rr * Math.sin(a)]);
    }
  }

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  // 중심 구멍 / 스포크 컷아웃
  const bore = params.boreRadius ?? 0;
  const spokes = params.spokes ?? 0;
  if (spokes > 0) {
    const rimInner = rf * (1 - (params.rimRatio ?? 0.18));
    const hubOuter = Math.max(rf * (params.hubRatio ?? 0.28), bore + 0.3 * m);
    if (rimInner > hubOuter + 0.2 * m) {
      const spokeHalf = ((params.spokeWidthRatio ?? 0.22) * Math.PI) / spokes;
      for (let s = 0; s < spokes; s++) {
        const a0 = (s * 2 * Math.PI) / spokes + spokeHalf;
        const a1 = ((s + 1) * 2 * Math.PI) / spokes - spokeHalf;
        const hole = new THREE.Path();
        const steps = 8;
        for (let i = 0; i <= steps; i++) {
          const a = a0 + ((a1 - a0) * i) / steps;
          const x = hubOuter * Math.cos(a);
          const y = hubOuter * Math.sin(a);
          if (i === 0) hole.moveTo(x, y);
          else hole.lineTo(x, y);
        }
        for (let i = steps; i >= 0; i--) {
          const a = a0 + ((a1 - a0) * i) / steps;
          hole.lineTo(rimInner * Math.cos(a), rimInner * Math.sin(a));
        }
        hole.closePath();
        shape.holes.push(hole);
      }
    }
    if (bore > 0) {
      const boreHole = new THREE.Path();
      boreHole.absarc(0, 0, bore, 0, Math.PI * 2, true);
      shape.holes.push(boreHole);
    }
  } else if (bore > 0) {
    const boreHole = new THREE.Path();
    boreHole.absarc(0, 0, bore, 0, Math.PI * 2, true);
    shape.holes.push(boreHole);
  }

  return shape;
}

/** 인벌류트 기어 3D 지오메트리 (XY 평면 프로파일을 +Z로 압출, 중심이 원점) */
export function createGearGeometry(params: GearParams): THREE.ExtrudeGeometry {
  const shape = gearShape(params);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: params.thickness,
    bevelEnabled: true,
    bevelThickness: params.thickness * 0.08,
    bevelSize: params.module * 0.06,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.translate(0, 0, -params.thickness / 2);
  return geo;
}

/**
 * 피니언(작은 구동 기어)용 간단 프리셋. 스포크 없이 솔리드.
 */
export function createPinionGeometry(module: number, teeth: number, thickness: number, boreRadius = 0): THREE.ExtrudeGeometry {
  return createGearGeometry({ module, teeth, thickness, boreRadius, spokes: 0 });
}
