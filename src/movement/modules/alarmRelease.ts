// 알람 시각에 드럼을 놓아주는 장치(릴리즈 캠·릴리즈 레버·멈춤 원판)의 자리와 윤곽, 맞닿는 각을 풀고 조립하는 모듈(그룹 H)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { createFlatPartGeometry, slabGeometry } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { tube } from '../../geometry/handWheel';
import { discLoop, loopShape, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { LeverSpringNode, SolvedLeverNode, type MechanismGraph } from '../graph';
import type { PartEntry } from '../assembly';
import { jewelSeatZ } from '../hardware';
import { ALARM_DRUM, ALARM_DRUM_IDS, ALARM_DRUM_SECONDS, ALARM_REST } from './alarmPlan';
import { cliffCam } from './cliffCam';
import { arborBore, springPins, studAxles, BRIDGE_FACES, FRONT_PLATE_INNER_Z, SLEEVE_GAP, type HardwareSpec } from './hardware';
import { circleMeet, direction, distance, turnLoop, type Loop, type Pt } from './planarContact';
import { LOCK_Z } from './strikeLocks';
import { sideBlade, sideSpring } from './repeaterTrigger';
import { REP_THICKNESS } from './repeater';

const TWO_PI = Math.PI * 2;

// ────────────────────────────────────────────────────────────────────────────
// 1. 자리와 층
// ────────────────────────────────────────────────────────────────────────────

/** 릴리즈 레버의 긴 아버와, 24시간에 한 바퀴 도는 릴리즈 캠의 축. */
export const ALARM_RELEASE_POST: Pt = [23.2, -22.8];
export const ALARM_CAM: Pt = [22.74, -5.42];
const POST = ALARM_RELEASE_POST;
const DRUM = ALARM_DRUM;

/** 멈춤 원판, 원판에 선 멈춤 핀의 위 끝, 두 턱의 아래 끝, 레버 아래 팔의 z(mm). 원판과 팔은 두께 가운데다. */
export const ALARM_STOP_Z = { disc: -0.785, pinTop: -0.53, pallet: -0.69, arm: -0.39 } as const;
const DISC_THICKNESS = 0.15;
const TH = 0.16;

/** 레버 아버와 드럼 아버의 보석 반지름(mm). */
export const RELEASE_JEWEL_RADIUS = 0.9;
export const ALARM_DRUM_JEWEL_RADIUS = 0.6;
/** 드럼을 돌리는 핀 둘(원판에서 드럼 바닥의 구멍으로 올라간다): 축에서의 거리와 반지름, 위 끝 z. */
export const DRIVE_PIN = { at: 0.9, radius: 0.13, top: 0.72 } as const;
/** 원판의 허브. 윗면이 낮은 자리에 있는 드럼의 바닥을 받친다. */
export const STOP_HUB = { radius: 1.1, top: -0.18 } as const;

// ────────────────────────────────────────────────────────────────────────────
// 2. 멈춤 핀과 레버의 두 턱
// ────────────────────────────────────────────────────────────────────────────

/** 멈춤 핀의 안팎 반지름과 반폭(mm). */
const STOP_PIN = { inner: 1.95, outer: 2.45, half: 0.12 } as const;
const STOP_RADIUS = (STOP_PIN.inner + STOP_PIN.outer) / 2;
/** 대기하는 핀의 앞면이 드럼 축에서 보이는 방위(rad). 여기서 핀이 미는 직선이 레버의 축을 지난다. */
const READY_AZIMUTH = direction(DRUM, POST) + Math.acos(STOP_RADIUS / distance(DRUM, POST));
/** 멈춤 핀의 방위(rad, 드럼이 대기 턱에 섰을 때). */
const PIN_AZIMUTH = READY_AZIMUTH + STOP_PIN.half / STOP_RADIUS;

/** 대기 턱을 떠나 seconds초 돈 핀이 차지하는 사각형(월드). 앞의 두 점이 도는 쪽 면이다. */
export function alarmStopPinOutline(seconds: number): Loop {
  const a = PIN_AZIMUTH - (TWO_PI * seconds) / ALARM_DRUM_SECONDS;
  const [cs, sn] = [Math.cos(a), Math.sin(a)];
  const at = (r: number, t: number): Pt => [DRUM[0] + r * cs - t * sn, DRUM[1] + r * sn + t * cs];
  const { half, inner, outer } = STOP_PIN;
  return [at(inner, -half), at(outer, -half), at(outer, half), at(inner, half)];
}

/** 턱과 핀 사이에 남기는 틈(mm). */
const STOP_GAP = 0.005;
/** 핀의 앞면이 레버의 축에 가장 다가선 거리(mm). */
const pinReach = (seconds: number): number => {
  const [a, b] = alarmStopPinOutline(seconds);
  return Math.min(...Array.from({ length: 13 }, (_, i) => distance(POST, [a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12])));
};
/**
 * 턱의 윤곽(레버가 떨어진 자세). 드럼 축에서 잰 안팎 반지름과 두께로 적는다. 핀을 받는 면은 레버의 축을 중심으로 한 호라서 레버가
 * 오르내리는 동안 드럼을 되밀지 않고, 핀이 미는 힘도 축을 지난다.
 */
const PALLETS = {
  ready: { seconds: 0, inner: 2.68, outer: 3.1, width: 0.34 },
  stop: { seconds: -ALARM_REST, inner: 2.02, outer: 2.4, width: 0.3 },
} as const;
export type AlarmPallet = keyof typeof PALLETS;
const palletFrom = (which: AlarmPallet): Loop => {
  const { seconds, inner, outer, width } = PALLETS[which];
  const face = pinReach(seconds) - STOP_GAP;
  const at = (r: number, d: number): Pt => circleMeet(DRUM, r, POST, d, 1);
  const steps = [0, 1, 2, 3, 4].map((i) => inner + ((outer - inner) * i) / 4);
  return [...steps.map((r) => at(r, face)), at(outer, face - width), at(inner, face - width)].reverse();
};
const PALLET_LOOPS = { ready: palletFrom('ready'), stop: palletFrom('stop') } as const;
/** 레버가 lever만큼 돌아갔을 때 턱의 윤곽(월드). 0이 떨어진 자세이고 들리면 양수다. */
export const alarmPalletLoop = (which: AlarmPallet, lever: number): Loop => turnLoop(PALLET_LOOPS[which], lever, POST);

// ────────────────────────────────────────────────────────────────────────────
// 3. 릴리즈 캠 — 24시간에 한 바퀴 돌고, 알람 시각에 벼랑이 온다
// ────────────────────────────────────────────────────────────────────────────

/** 낮은 자리와 꼭대기의 반지름(mm), 다시 오르는 구간(바퀴). 알람 시각부터 15분은 낮고, 2시간 반이면 다 오른다. */
const CAM = { base: 1.8, top: 3.2, rise: [0.01, 0.1] } as const;
/** 부리 끝의 반폭과, 부리가 매달린 팔이 캠 중심에서 떨어진 거리(mm). */
const BEAK = { half: 0.03, arm: 4.45 } as const;
const RELEASE_CAM = cliffCam({
  center: ALARM_CAM, post: POST, side: -1, spin: 1, phase: 0, base: CAM.base, half: BEAK.half, lobes: [{ at: 1, rise: CAM.rise, top: CAM.top }],
});
/** 레버가 가장 높이 들렸을 때의 각(rad). */
export const ALARM_LEVER_TRAVEL = RELEASE_CAM.travel;
/** 캠의 각(rad, 알람 시각이 0이고 시간이 가면 커진다)에서, 스프링에 밀린 부리가 캠에 얹혀 선 레버의 각(rad). */
export const alarmLeverAngle = RELEASE_CAM.leverAngle;
export const alarmCamOutline = RELEASE_CAM.outline;

/** 오르던 레버가 정지 턱에서 핀을 놓는 각(rad). 이보다 들려 있으면 대기 턱이 드럼을 막는다. */
export const ALARM_LEVER_LIFTED = (() => {
  let [lo, hi] = [0, ALARM_LEVER_TRAVEL];
  const held = (lever: number): boolean => Math.max(...alarmPalletLoop('stop', lever).map((p) => distance(DRUM, p))) > STOP_PIN.inner;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (held(mid)) lo = mid; else hi = mid;
  }
  return hi;
})();

// ────────────────────────────────────────────────────────────────────────────
// 4. 레버와 스프링의 윤곽
// ────────────────────────────────────────────────────────────────────────────

const HUB_RADIUS = 0.85;
const ARM_WIDTH = { lower: 0.56, upper: 0.6 } as const;
/** 아래 팔은 해머 0과 1의 아버 북쪽을 돌아 드럼의 왼쪽 위로 내려온다. */
const LOWER_PATH: readonly Pt[] = [[20.9, -24.8], [17.5, -24.65], [16, -25.85]];
/** 위 팔은 리피터 트리거의 기둥을 왼쪽으로 비켜 꺾인다. */
const UPPER_KNEE: Pt = [21.35, -21.4];
const fromPost = (loop: Loop): Pt[] => loop.map(([x, y]) => [x - POST[0], y - POST[1]]);

/** 드럼 축에서 r만큼 나가고 대기 턱에서 도는 쪽의 반대로 t만큼 간 점. */
const beside = (r: number, t: number): Pt => {
  const [cs, sn] = [Math.cos(READY_AZIMUTH), Math.sin(READY_AZIMUTH)];
  return [DRUM[0] + r * cs - t * sn, DRUM[1] + r * sn + t * cs];
};
/** 아래 팔(축이 원점, 떨어진 자세): 핀 위를 지나는 판이고, 두 턱은 이 판에서 핀의 층으로 내려온다. */
export function alarmLowerArmLoops(): Loop[] {
  const head = beside(2.8, -0.12);
  const heel = beside(2.35, 0.72);
  return [
    discLoop(POST, HUB_RADIUS), ...pathLoops([POST, ...LOWER_PATH, head], ARM_WIDTH.lower), ...pathLoops([head, heel], 0.6),
  ].map(fromPost);
}
/** 위 팔(축이 원점, 떨어진 자세). 끝의 부리가 캠을 읽는다. */
export function alarmUpperArmLoops(): Loop[] {
  const { beakPoint, mid } = RELEASE_CAM;
  const beak: Loop = [beakPoint(mid, BEAK.half), beakPoint(BEAK.arm, 0.65), beakPoint(BEAK.arm, 0.25), beakPoint(mid, -BEAK.half)];
  const turned = beak.reduce((sum, [x, y], i) => {
    const [u, v] = beak[(i + 1) % beak.length];
    return sum + x * v - u * y;
  }, 0) > 0 ? beak : [...beak].reverse();
  return [discLoop(POST, HUB_RADIUS), ...pathLoops([POST, UPPER_KNEE, beakPoint(BEAK.arm, 0.2)], ARM_WIDTH.upper), turned].map(fromPost);
}

/** 레버 스프링: 위 팔의 왼쪽 옆을 밀어 부리를 캠에 붙인다. 드럼이 대기 턱을 누르는 마찰을 이기고 레버를 떨어뜨리는 세기다. */
export const ALARM_LEVER_SPRING = sideSpring(
  UPPER_KNEE, direction(UPPER_KNEE, RELEASE_CAM.beakPoint(BEAK.arm, 0.2)), ARM_WIDTH.upper, 12.5, [17.4, -18.8], 0.28, ALARM_LEVER_TRAVEL, POST,
);

// ────────────────────────────────────────────────────────────────────────────
// 5. 부품 조립
// ────────────────────────────────────────────────────────────────────────────

const CAM_POST_RADIUS = 0.4;
/** 위 팔·캠의 층은 타격 앵커와 같다(앞 플레이트 바로 밑). */
const UPPER_Z = LOCK_Z.anchor;
const TOP_TH = REP_THICKNESS;
/** 드럼 아버에 끼우는 휠·원판의 보어. */
export const ALARM_DRUM_BORE = arborBore({ r: ALARM_DRUM_JEWEL_RADIUS });

export interface AlarmReleaseHandle {
  group: THREE.Group;
  parts: PartEntry[];
  cam: THREE.Object3D;
  lever: THREE.Object3D;
  spring: THREE.Mesh;
  /** 드럼 아버에 끼운 멈춤 원판. */
  stop: THREE.Object3D;
  hardware: HardwareSpec[];
}

/** 멈춤 원판: 핀이 하나 선 판과, 드럼의 바닥을 받치는 허브, 드럼을 돌리는 핀 둘. 원점은 판의 가운데 높이다. */
function stopGeometry(): THREE.BufferGeometry {
  const at = (z: number): number => z - ALARM_STOP_Z.disc;
  const half = DISC_THICKNESS / 2;
  const { inner, outer, half: width } = STOP_PIN;
  const top = at(ALARM_STOP_Z.pinTop);
  return mergeSolids([
    slabGeometry(loopShape(discLoop([0, 0], outer + 0.05)), -half, half, { bore: ALARM_DRUM_BORE, chamfer: 0.015 }),
    tube(ALARM_DRUM_BORE, STOP_HUB.radius, half - 0.03, at(STOP_HUB.top)),
    new THREE.BoxGeometry(outer - inner, 2 * width, top - half + 0.04)
      .translate((outer + inner) / 2, 0, (top + half - 0.04) / 2).rotateZ(PIN_AZIMUTH),
    ...[0, Math.PI].map((a) => tube(0, DRIVE_PIN.radius, at(STOP_HUB.top) - 0.1, at(DRIVE_PIN.top))
      .translate(DRIVE_PIN.at * Math.cos(a), DRIVE_PIN.at * Math.sin(a), 0)),
  ]);
}

export function buildAlarmRelease(mats: WatchMaterials): AlarmReleaseHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const add = <O extends THREE.Object3D>(
    id: string, object: O, [x, y]: Pt, z: number, nameKo: string, description: string, ex: [number, number, number],
  ): O => {
    object.position.set(x, y, z);
    group.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'H' });
    return object;
  };

  const cam = add('alarmReleaseCam', new THREE.Mesh(
    createFlatPartGeometry(loopShape(alarmCamOutline()), TOP_TH, { bore: CAM_POST_RADIUS + SLEEVE_GAP, chamfer: 0.015 }), mats.polishedSteel,
  ), ALARM_CAM, UPPER_Z, '알람 릴리즈 캠',
  '24시간에 한 바퀴 도는 캠이다. 알람 시각에 벼랑이 릴리즈 레버의 부리 밑을 지나며 레버를 떨어뜨리고, 두 시간 반에 걸쳐 다시 들어 올린다.', [26, -4, 30]);

  const bore = arborBore({ r: RELEASE_JEWEL_RADIUS });
  const lever = new THREE.Group();
  const pallet = (which: AlarmPallet): THREE.BufferGeometry => (
    slabGeometry(loopShape(fromPost(PALLET_LOOPS[which])), ALARM_STOP_Z.pallet, ALARM_STOP_Z.arm, { chamfer: 0.01 })
  );
  const floor = BRIDGE_FACES.alarmTrainBridge[1] + 0.02;
  lever.add(new THREE.Mesh(mergeSolids([
    createFlatPartGeometry(unionShape(alarmLowerArmLoops()), TH, { bore, chamfer: 0.015 }).translate(0, 0, ALARM_STOP_Z.arm),
    pallet('ready'), pallet('stop'), tube(bore, HUB_RADIUS - 0.1, floor, ALARM_STOP_Z.arm),
  ]), mats.leverSteel));
  const upper = new THREE.Mesh(createFlatPartGeometry(unionShape(alarmUpperArmLoops()), TOP_TH, { bore, chamfer: 0.012 }), mats.leverSteel);
  upper.position.z = UPPER_Z;
  lever.add(upper);
  add('alarmReleaseLever', lever, POST, 0, '알람 릴리즈 레버',
    '긴 아버의 위 끝에서 캠을 읽고 아래 끝에서 알람 드럼을 붙잡는 레버다. 알람 시각에 떨어지면 대기 턱이 비켜 드럼이 한 바퀴 돌고, 다시 들리면 정지 턱이 핀을 놓아 다음 날의 대기 자리로 보낸다.',
    [22, -18, 24]);

  const spring = add('alarmReleaseSpring', sideBlade(ALARM_LEVER_SPRING, mats.springSteel), ALARM_LEVER_SPRING.root, UPPER_Z, '알람 릴리즈 스프링',
    '레버의 부리를 캠에 붙여 두고, 벼랑에서 대기 턱을 재빨리 빼는 판스프링이다. 드럼이 턱을 누르는 마찰을 이긴다.', [16, -12, 30]);
  spring.rotation.z = ALARM_LEVER_SPRING.angle;

  const stop = add('alarmDrumStop', new THREE.Mesh(stopGeometry(), mats.steelWheel), DRUM, ALARM_STOP_Z.disc, '알람 드럼 멈춤 원판',
    '드럼의 축에 끼운 원판이다. 위로 선 핀 하나가 릴리즈 레버의 두 턱에 걸려 드럼을 세우고, 허브의 핀 둘이 오르내리는 드럼을 물고 돌린다.', [16, -26, -6]);

  const vec = ([x, y]: Pt): { x: number; y: number } => ({ x, y });
  const hardware: HardwareSpec[] = [
    ...studAxles({ alarmReleaseCam: vec(ALARM_CAM) }, FRONT_PLATE_INNER_Z, UPPER_Z - TOP_TH / 2 - 0.02, CAM_POST_RADIUS),
    {
      kind: 'washer', owner: 'alarmReleaseCam', ...vec(ALARM_CAM), z: UPPER_Z + TOP_TH / 2 + 0.02, rInner: CAM_POST_RADIUS, rOuter: 0.7,
      thickness: FRONT_PLATE_INNER_Z - 0.005 - UPPER_Z - TOP_TH / 2 - 0.02,
    },
    // 레버의 아버는 알람 트레인 브릿지의 구멍에서 앞 플레이트의 보석까지 무브먼트를 가로지른다.
    {
      kind: 'arbor', owner: 'alarmReleaseLever', ...vec(POST), r: RELEASE_JEWEL_RADIUS, zBottom: BRIDGE_FACES.alarmTrainBridge[0], bottom: 'plain',
      zTop: jewelSeatZ(FRONT_PLATE_INNER_Z, -1, RELEASE_JEWEL_RADIUS), top: { mount: 'frontPlate' },
    },
    ...springPins(parts, ['alarmReleaseSpring'], TOP_TH / 2, FRONT_PLATE_INNER_Z),
  ];
  return { group, parts, cam, lever, spring, stop, hardware };
}

/** 릴리즈 캠의 각을 읽어 레버와 스프링을 세운다. 멈춤 원판은 드럼과 함께 돈다(registerAlarmDrum). */
export function registerAlarmRelease(graph: MechanismGraph, handle: AlarmReleaseHandle): void {
  const ids = ALARM_DRUM_IDS;
  graph.add(new SolvedLeverNode(ids.lever, [ids.cam], handle.lever, alarmLeverAngle));
  graph.add(new LeverSpringNode({
    id: `${ids.lever}Spring`, leverId: ids.lever, leverRest: 0, object: handle.spring, gain: ALARM_LEVER_SPRING.gain,
  }));
}

/** 릴리즈 레버가 드럼을 대기 턱으로 막고 있는지(캠에 들려 있는지) 그래프 출력에서 읽는다. */
export function readAlarmLifted(out: ReadonlyMap<string, number>): boolean {
  const a = out.get(ALARM_DRUM_IDS.lever);
  if (a === undefined) throw new Error('alarmRelease: 그래프 출력에 릴리즈 레버 값이 없다');
  return a > ALARM_LEVER_LIFTED;
}
