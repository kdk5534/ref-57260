// 캠 프로파일과 팔로워 레버 기하로 "캠 각도 → 레버 각도"를 굽는 노드(1024샘플 LUT).
import type * as THREE from 'three';
import { requireInput, type EvalContext, type MechanismNode, type OutputChannel } from './types';

const TWO_PI = Math.PI * 2;
/** LUT 샘플 수. 2π를 균등 분할한다. */
export const CAM_LUT_SAMPLES = 1024;

/**
 * 캠 극좌표 프로파일. 캠 로컬 각 phi(rad)에서의 반지름(mm).
 * 2π 주기 함수여야 한다. 지오메트리 생성기(P4+)도 같은 함수를 그대로 써서
 * 표시 형상과 키네마틱스가 어긋나지 않게 한다 — CamFollowerNode.profile로 노출된다.
 */
export type CamProfile = (phi: number) => number;

export interface FollowerGeometry {
  /** 캠 중심 → 레버 피벗 거리(mm). */
  pivotDistance: number;
  /** 캠 중심에서 본 레버 피벗의 방향각(rad). 접촉은 이 방향에서 일어난다. */
  pivotAngle: number;
  /** 피벗 → 롤러 중심 팔 길이(mm). */
  armLength: number;
  /** 롤러 반지름(mm). */
  rollerRadius: number;
  /** 레버가 접히는 쪽(+1/-1). */
  orientation?: 1 | -1;
}

/**
 * 캠 각도에서 팔로워 레버의 절대 방향각(rad)을 푼다.
 * 캠 중심 O, 피벗 P, 롤러 중심 R의 삼각형에서 |OP|=pivotDistance, |PR|=armLength,
 * |OR| = r(접촉각) + rollerRadius 이므로 코사인 법칙으로 ∠OPR이 정해진다.
 * 접촉각은 캠이 camAngle 돌았을 때 pivotAngle 방향에 오는 프로파일 각 = pivotAngle - camAngle.
 */
export function followerAngle(profile: CamProfile, geom: FollowerGeometry, camAngle: number): number {
  const rho = profile(geom.pivotAngle - camAngle) + geom.rollerRadius;
  const d = geom.pivotDistance;
  const l = geom.armLength;
  let cos = (d * d + l * l - rho * rho) / (2 * d * l);
  if (cos < -1) cos = -1;
  else if (cos > 1) cos = 1;
  // 피벗에서 캠 중심을 보는 방향각 + 팔이 벌어진 각.
  return geom.pivotAngle + Math.PI + (geom.orientation ?? 1) * Math.acos(cos);
}

/** 팔로워 레버 각도에서 캠 반지름(mm)을 정확히 역산한다. followerAngle의 역함수다. */
export function camRadiusFromFollower(geom: FollowerGeometry, leverAngle: number): number {
  const d = geom.pivotDistance;
  const l = geom.armLength;
  const c = Math.cos(leverAngle - geom.pivotAngle - Math.PI);
  const rho = Math.sqrt(Math.max(0, d * d + l * l - 2 * d * l * c));
  return rho - geom.rollerRadius;
}

/**
 * 롤러가 실제로 지나는 자리에서 깎은 캠 외형(롤러 원들의 안쪽 포락선). followerAngle은 접촉을 피벗 방향 반지름으로
 * 근사하므로 프로파일 그대로 깎으면 기울기가 큰 곳에서 롤러가 캠 살에 묻힌다(Q8a 감사 0.05). 캠 각을 촘촘히 돌려
 * 롤러 중심을 캠 좌표로 옮기고, 방향마다 가장 가까운 롤러 원까지를 외형 반지름으로 잡는다.
 * 표시값은 프로파일과 followerAngle에서 그대로 나오고, 롤러는 이 외형에 늘 접한다.
 */
export function followerEnvelopeProfile(profile: CamProfile, geom: FollowerGeometry, samples = 4096): CamProfile {
  const px = geom.pivotDistance * Math.cos(geom.pivotAngle);
  const py = geom.pivotDistance * Math.sin(geom.pivotAngle);
  const centers: Array<[number, number]> = [];
  for (let k = 0; k < samples; k++) {
    const cam = (k / samples) * TWO_PI;
    const a = followerAngle(profile, geom, cam);
    const wx = px + geom.armLength * Math.cos(a);
    const wy = py + geom.armLength * Math.sin(a);
    const c = Math.cos(cam);
    const s = Math.sin(cam);
    centers.push([wx * c + wy * s, -wx * s + wy * c]);
  }
  const rho = geom.rollerRadius;
  return (phi) => {
    const ux = Math.cos(phi);
    const uy = Math.sin(phi);
    let best = Infinity;
    for (const [cx, cy] of centers) {
      const t = cx * ux + cy * uy;
      const d2 = cx * cx + cy * cy - t * t;
      if (t <= 0 || d2 >= rho * rho) continue;
      best = Math.min(best, t - Math.sqrt(rho * rho - d2));
    }
    return Number.isFinite(best) ? best : profile(phi);
  };
}

/**
 * 칸마다 반지름이 정해진 계단 캠의 운동 법칙. phase부터 steps칸이 이어지고, 칸 가운데서는 그 칸의 반지름을 그대로 주고
 * 칸 경계 둘레의 ramp(칸 폭에 대한 비율)에서 코사인으로 오르내린다. 벽이 곧추선 계단은 롤러가 타 넘을 수 없다.
 * 캠 외형은 이 법칙을 followerEnvelopeProfile에 넣어 깎는다.
 */
export function steppedCamProfile(
  radiusAt: (step: number) => number, steps: number, phase: number, ramp: number,
): CamProfile {
  return (phi) => {
    const t = ((((phi - phase) % TWO_PI) + TWO_PI) % TWO_PI) / (TWO_PI / steps);
    const step = Math.min(Math.floor(t), steps - 1);
    const off = t - step - 0.5;
    const r = radiusAt(step);
    const into = Math.abs(off) - (1 - ramp) / 2;
    if (into <= 0) return r;
    const next = radiusAt((step + (off > 0 ? 1 : steps - 1)) % steps);
    return r + ((next - r) * (1 - Math.cos((Math.PI * into) / ramp))) / 2;
  };
}

export interface CamFollowerOptions {
  id: string;
  /** 캠 각도를 주는 노드 id. */
  driverId: string;
  profile: CamProfile;
  geometry: FollowerGeometry;
  /** 캠 각도에 더할 위상(rad). */
  phase?: number;
  object?: THREE.Object3D;
  channel?: OutputChannel;
}

export class CamFollowerNode implements MechanismNode {
  readonly id: string;
  readonly inputs: readonly string[];
  readonly object?: THREE.Object3D;
  readonly channel?: OutputChannel;
  readonly driverId: string;
  /** 지오메트리 생성기가 같은 형상을 만들 수 있도록 프로파일 함수를 그대로 보관한다. */
  readonly profile: CamProfile;
  readonly geometry: FollowerGeometry;
  private readonly phase: number;
  /** 길이 CAM_LUT_SAMPLES+1. 마지막 칸은 첫 칸과 같아 랩어라운드 보간을 단순화한다. */
  private readonly lut: Float64Array;

  constructor(o: CamFollowerOptions) {
    this.id = o.id;
    this.driverId = o.driverId;
    this.inputs = [o.driverId];
    this.profile = o.profile;
    this.geometry = o.geometry;
    this.phase = o.phase ?? 0;
    this.object = o.object;
    this.channel = o.channel;
    this.lut = new Float64Array(CAM_LUT_SAMPLES + 1);
    for (let i = 0; i < CAM_LUT_SAMPLES; i++) {
      this.lut[i] = followerAngle(this.profile, this.geometry, (TWO_PI * i) / CAM_LUT_SAMPLES);
    }
    this.lut[CAM_LUT_SAMPLES] = this.lut[0];
  }

  /** LUT 없이 해석적으로 푼 값. 테스트/검증용. */
  exact(camAngle: number): number {
    return followerAngle(this.profile, this.geometry, camAngle + this.phase);
  }

  evaluate(ctx: EvalContext): number {
    const cam = requireInput(ctx, this.driverId, this.id) + this.phase;
    let t = ((cam % TWO_PI) + TWO_PI) % TWO_PI;
    t = (t / TWO_PI) * CAM_LUT_SAMPLES;
    // 부동소수 반올림으로 t가 정확히 SAMPLES가 되는 경우를 막는다.
    const i = Math.min(Math.floor(t), CAM_LUT_SAMPLES - 1);
    const f = t - i;
    const a = this.lut[i];
    return a + (this.lut[i + 1] - a) * f;
  }
}
