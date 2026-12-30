// 크라운의 세 자리(R 감기 · C 제2시간대와 도시 · M 시각)를 가르는 세팅 레버·요크·위치 레버·세팅 로커의 자리와 움직임을 푸는 계산(그룹 I)
import * as THREE from 'three';
import { strokeOutline } from '../../geometry/cageParts';
import { capsuleLoop, discLoop, forkLoops, pathLoops, unionShape } from '../../geometry/outlineUnion';
import { circleMeet, direction, distance, loopDistance, orbitMeet, polar, settle, turn, type Pt } from './planarContact';

const DEG = Math.PI / 180;

export type CrownMode = 'winding' | 'zone' | 'setting';
/** 자리마다 스템이 나온 거리(mm). */
export const STEM_PULL: Readonly<Record<CrownMode, number>> = { winding: 0, zone: 1.2, setting: 2.0 };
/** 스템의 홈(스템 로컬 y, 감기 위치 = 케이스 좌표). 세팅 레버의 핀이 든다. */
export const STEM_GROOVE = [35.35, 36.05] as const;

/** 맞닿는 두 면 사이에 남기는 틈(mm). 간섭 감사 허용 오차(0.01)보다 작다. */
export const CONTACT_GAP = 0.005;

// ────────────────────────────────────────────────────────────────────────────
// 1. 클러치 · 세팅 레버 · 요크
// ────────────────────────────────────────────────────────────────────────────

/** 클러치 이 중심의 y. 첫 걸음에 세팅 중간 휠 위로 다 들어오고, 둘째 걸음에서는 그대로 물려 있다. */
export const CLUTCH_Y = { winding: 31.42, setting: 31.42 - STEM_PULL.zone } as const;
/** 클러치 이 중심에서 요크가 드는 홈의 가운데까지(mm). */
export const CLUTCH_GROOVE = 0.85;

/** 요크: 피벗에서 −X로 뻗은 팔(반폭 half) 끝의 손가락(반지름 tip)이 클러치 홈에 든다. */
export const YOKE = {
  pivot: [9.4, (CLUTCH_Y.winding + CLUTCH_Y.setting) / 2 + CLUTCH_GROOVE] as Pt, length: 8.2, half: 0.5, tip: 0.3, eye: 0.8,
} as const;
/**
 * 세팅 레버: 핀(로컬 pin)이 스템 홈에 들고, 반대쪽 부리가 요크 팔 윗변을 누른다. 로컬 좌표는 감기 위치 기준이다. 핀 쪽 팔은 다 당겼을 때
 * 케이스의 스템 구멍 가장자리를, 감기 위치에서 와인딩 피니언을 비켜 간다.
 */
export const SETTING_LEVER = {
  pivot: [4.6, 36.1] as Pt, pin: [-4.85, -0.4] as Pt, pinRadius: 0.25, pinEye: 0.4, eye: 0.8,
  arm: { from: [-4.5, -0.585] as Pt, width: 0.7 }, beak: { at: polar(4.15, -57 * DEG), radius: 0.35 },
} as const;

/** 스템이 pull만큼 나왔을 때 세팅 레버 회전각(rad). 핀이 스템 홈 가운데를 따라간다. 감기 위치에서 0이다. */
export function settingLeverAngle(pull: number): number {
  const [x, y] = SETTING_LEVER.pin;
  const length = Math.hypot(x, y);
  const lift = (STEM_GROOVE[0] + STEM_GROOVE[1]) / 2 + pull - SETTING_LEVER.pivot[1];
  return Math.asin(y / length) - Math.asin(lift / length);
}

/** 첫 걸음에서 클러치가 들어간 비율(0~1). 앞 35%는 고르게, 그 뒤로는 천천히 멎어 둘째 걸음의 멈춤으로 매끄럽게 이어진다. */
function clutchFeed(pull: number): number {
  const u = pull / STEM_PULL.zone;
  const even = 0.35;
  const rate = 2 / (1 + even);
  if (u < even) return rate * u;
  if (u >= 1) return 1;
  return rate * (even + ((1 - even) / 2) * (1 - ((1 - u) / (1 - even)) ** 2));
}
/** 스템이 pull만큼 나왔을 때 클러치 이 중심의 y(mm). */
export const clutchAt = (pull: number): number => CLUTCH_Y.winding + (CLUTCH_Y.setting - CLUTCH_Y.winding) * clutchFeed(pull);

/** 클러치 이 중심 y가 주어졌을 때 요크 회전각(rad). 손가락 중심이 홈 가운데를 따라간다. */
export const yokeAngle = (clutch: number): number => Math.asin((YOKE.pivot[1] - (clutch + CLUTCH_GROOVE)) / YOKE.length);

/** 요크 로컬 좌표에서 본 부리 끝 원의 중심. */
function beakOnYoke(pull: number): Pt {
  const { pivot, beak } = SETTING_LEVER;
  const [x, y] = turn(beak.at, settingLeverAngle(pull));
  return turn([pivot[0] + x - YOKE.pivot[0], pivot[1] + y - YOKE.pivot[1]], -yokeAngle(clutchAt(pull)));
}

/**
 * 부리가 미는 요크 윗변(요크 로컬 좌표, 오른쪽에서 왼쪽으로). 부리의 궤적에서 부리 반지름만큼 물러난 켤레 윤곽이라, 첫 걸음에는
 * 클러치를 정한 만큼 밀고 둘째 걸음에는 레버 축과 동심인 호가 되어 요크가 멈춰 있다.
 */
export function yokeEdge(steps = 24): Pt[] {
  const r = SETTING_LEVER.beak.radius + CONTACT_GAP;
  return Array.from({ length: steps + 1 }, (_, i): Pt => {
    const pull = (STEM_PULL.setting * i) / steps;
    const at = beakOnYoke(pull);
    const along = direction(beakOnYoke(pull - 1e-4), beakOnYoke(pull + 1e-4));
    return polar(r, along + Math.PI / 2, at);
  });
}

// ────────────────────────────────────────────────────────────────────────────
// 2. 크라운 위치 레버와 표시판
// ────────────────────────────────────────────────────────────────────────────

/**
 * 크라운 위치 표시: 세팅 레버에 얹힌 슬리브의 팔(arm)이 핀으로 크라운 위치 레버를 돌리고, 그 레버의 갈래(fork)가 밴드 창(theta) 속
 * 표시판의 심에 선 핀(원점에서 orbit)을 민다. plate는 표시판 바깥면의 반지름, pitch는 창에서 R과 M까지의 거리, post는 위치 레버의 축이다(mm).
 */
export const CROWN_INDICATOR = {
  theta: 70 * DEG, plate: 48.25, pitch: 3, orbit: 36.6, pin: 0.25, post: polar(32, 70 * DEG),
  arm: { z: 2.8, thickness: 0.3, half: 0.35, sleeve: [0.44, 0.78] }, fork: { z: 3.2, thickness: 0.2, play: 0.02, prong: 0.3, eye: 0.75 },
} as const;
/** 크라운을 다 당겼을 때 세팅 레버의 각의 반과, 표시판이 끝에서 끝까지 갈 때 위치 레버가 한쪽으로 도는 각(rad). */
const SETTING_HALF = settingLeverAngle(STEM_PULL.setting) / 2;
const INDICATOR_SWING = direction(
  CROWN_INDICATOR.post, polar(CROWN_INDICATOR.orbit, CROWN_INDICATOR.theta + CROWN_INDICATOR.pitch / CROWN_INDICATOR.plate),
) - CROWN_INDICATOR.theta;
/** 팔 끝의 핀까지의 거리(mm)와 방향(세팅 레버의 로컬 좌표, rad). 두 끝의 가운데에서 핀이 위치 레버의 축을 향한다. */
const ARM_AZIMUTH = direction(SETTING_LEVER.pivot, CROWN_INDICATOR.post) - SETTING_HALF;
const ARM_LENGTH = (distance(SETTING_LEVER.pivot, CROWN_INDICATOR.post) * Math.tan(INDICATOR_SWING))
  / (Math.sin(-SETTING_HALF) + Math.cos(SETTING_HALF) * Math.tan(INDICATOR_SWING));
export const INDICATOR_ARM_TIP: Pt = polar(ARM_LENGTH, ARM_AZIMUTH);
/** 위치 레버의 축에서 세팅 레버 쪽 핀을 본 방향(두 끝의 가운데, rad). */
const FOLLOW_AZIMUTH = direction(CROWN_INDICATOR.post, SETTING_LEVER.pivot);

/** 스템이 pull만큼 나왔을 때 크라운 위치 레버의 각(rad). */
export function positionLeverAngle(pull: number): number {
  const a = direction(CROWN_INDICATOR.post, polar(ARM_LENGTH, ARM_AZIMUTH + settingLeverAngle(pull), SETTING_LEVER.pivot)) - FOLLOW_AZIMUTH;
  return Math.atan2(Math.sin(a), Math.cos(a));
}
/** 위치 레버가 lever만큼 돌았을 때 표시판이 창의 가운데에서 간 각(rad). */
export function indicatorAngle(lever: number): number {
  const { theta, orbit, post } = CROWN_INDICATOR;
  return direction([0, 0], orbitMeet(post, theta + lever, orbit)) - theta;
}

// ────────────────────────────────────────────────────────────────────────────
// 3. 세팅 로커 — 세팅 중간 휠을 시각 쪽(세팅 휠 1)이나 제2시간대 쪽(전달 휠)에 잇는 두 피니언
// ────────────────────────────────────────────────────────────────────────────

/**
 * 클러치 → 세팅 중간 휠 → 로커의 피니언 → 세팅 휠 1·제2시간대 전달 휠 단의 모듈(mm). 클러치는 크라운 휠 바로 위를 오가므로
 * 이끝(2.1)이 그 휠 윗면(스템 축에서 2.45)에 닿지 않게 와인딩 피니언보다 작게 잡는다.
 */
export const SETTING_MODULE = 0.35;
export const SETTING_TEETH = { idler: 28, wheel: 15, time: 10, zone: 18, zoneWheel: 12 } as const;
const reach = (a: number, b: number): number => ((a + b) * SETTING_MODULE) / 2;

/** 세팅 중간 휠(로커의 축), 세팅 휠 1, 제2시간대 전달 휠의 자리. 세팅 휠 1의 긴 아버는 앞 플레이트 12시 창(중심 (0, 25), 반지름 9) 안을 지난다. */
const IDLER: Pt = [0, 24.89];
export const SETTING_AXES = { idler: IDLER, wheel: polar(8.4, 148.7 * DEG, IDLER), zoneWheel: [8.3, 33.3] as Pt } as const;

/** 로커의 판(z는 두께 가운데)과 두 피니언의 기둥, C에서 M으로 도는 각(rad). 가운데에서는 두 피니언이 모두 상대 이끝에서 벗어난다. */
export const SETTING_ROCKER = { z: 2.445, thickness: 0.25, swing: 12.6 * DEG, hub: 0.8, arm: 0.45, eye: 0.65, post: 0.35, flange: 0.65 } as const;
/** 두 피니언의 축까지의 거리와, 저마다 물린 자리의 방위(rad). */
const orbits = { time: reach(SETTING_TEETH.idler, SETTING_TEETH.time), zone: reach(SETTING_TEETH.idler, SETTING_TEETH.zone) } as const;
const meshed = {
  time: direction(IDLER, circleMeet(IDLER, orbits.time, SETTING_AXES.wheel, reach(SETTING_TEETH.time, SETTING_TEETH.wheel), 1)),
  zone: direction(IDLER, circleMeet(IDLER, orbits.zone, SETTING_AXES.zoneWheel, reach(SETTING_TEETH.zone, SETTING_TEETH.zoneWheel), -1)),
} as const;
/** 로커가 rocker만큼(C에서 0, M에서 −swing) 돌았을 때 피니언의 자리. */
export const rockerPinionAt = (which: 'time' | 'zone', rocker: number): Pt => (
  polar(orbits[which], meshed[which] + rocker + (which === 'time' ? SETTING_ROCKER.swing : 0), IDLER));

/** 위치 레버에서 로커로 뻗은 팔의 길이와, C에서 그 팔이 로커의 축 방향에서 벗어난 각. 핀의 반지름과 홈의 유격(mm). */
const CAM = { length: 7.0, lead: 24 * DEG, pin: 0.25, play: 0.02, rim: 0.4 } as const;
const CAM_AZIMUTH = direction(CROWN_INDICATOR.post, IDLER) + CAM.lead - positionLeverAngle(STEM_PULL.zone);
/** 로커가 돌기 시작하고 멈추는 위치 레버의 각. 양 끝에서는 홈이 핀의 원호라 로커가 잠겨 있다. */
const CAM_FROM = positionLeverAngle(STEM_PULL.zone) + 1.0 * DEG;
const CAM_TO = positionLeverAngle(STEM_PULL.setting) - 2.5 * DEG;
/** 위치 레버의 각에서 세팅 로커의 각(rad). 두 끝 15%는 부드럽게 떼고 멎으며 가운데는 고르게 돈다. */
export function settingRockerAngle(lever: number): number {
  const ease = 0.15;
  const u = Math.min(1, Math.max(0, (lever - CAM_FROM) / (CAM_TO - CAM_FROM)));
  const rate = 1 / (1 - ease);
  const e = u < ease ? (rate * u * u) / (2 * ease) : u > 1 - ease ? 1 - (rate * (1 - u) ** 2) / (2 * ease) : rate * (u - ease / 2);
  return -SETTING_ROCKER.swing * e;
}
/** 위치 레버의 팔 끝 핀의 자리(위치 레버 로컬 좌표와, 로커의 축이 원점인 로커 로컬 좌표). */
export const CAM_PIN: Pt = polar(CAM.length, CAM_AZIMUTH);
const pinOnRocker = (lever: number): Pt => {
  const [x, y] = turn(CAM_PIN, lever);
  const { post } = CROWN_INDICATOR;
  return turn([post[0] + x - IDLER[0], post[1] + y - IDLER[1]], -settingRockerAngle(lever));
};
/** 핀이 지나는 홈의 가운데 선(로커 로컬 좌표). 양 끝에서 핀이 바닥에 닿지 않게 조금 더 뻗는다. */
export function rockerTrack(steps = 48): Pt[] {
  const from = positionLeverAngle(0) - 0.6 * DEG;
  const to = positionLeverAngle(STEM_PULL.setting) + 0.6 * DEG;
  return Array.from({ length: steps + 1 }, (_, i) => pinOnRocker(from + ((to - from) * i) / steps));
}

/** 두 피니언이 모두 빠지는 로커의 각에 오는 스템의 거리(mm). 이 근처에서 중간 휠이 새로 물릴 이에 맞춰 돈다. */
export const ROCKER_FREE_PULL = (() => {
  /** 이끝이 서로 닿지 않게 되는 방위의 차. */
  const clear = (orbit: number, axis: Pt, pinion: number, wheel: number): number => {
    const d = distance(IDLER, axis);
    const at = (gap: number): number => Math.acos((orbit * orbit + d * d - gap * gap) / (2 * orbit * d));
    return at(reach(pinion, wheel) + 2 * SETTING_MODULE) - at(reach(pinion, wheel));
  };
  const zone = clear(orbits.zone, SETTING_AXES.zoneWheel, SETTING_TEETH.zone, SETTING_TEETH.zoneWheel);
  const time = clear(orbits.time, SETTING_AXES.wheel, SETTING_TEETH.time, SETTING_TEETH.wheel);
  const goal = -(zone + SETTING_ROCKER.swing - time) / 2;
  let [lo, hi] = [STEM_PULL.zone, STEM_PULL.setting] as [number, number];
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (settingRockerAngle(positionLeverAngle(mid)) > goal) lo = mid; else hi = mid;
  }
  return { pull: lo, slack: SETTING_ROCKER.swing - zone - time };
})();

// ────────────────────────────────────────────────────────────────────────────
// 4. 세팅 레버의 멈춤 스프링
// ────────────────────────────────────────────────────────────────────────────

/** 세팅 레버 슬리브의 부채꼴 판(골이 셋)과, 그 골에 코를 떨어뜨려 크라운을 세 자리에 붙잡는 판스프링(mm). */
export const SETTING_DETENT = {
  z: 2.425, thickness: 0.25, radius: 2.1, dent: { depth: 0.1, half: 0.15 }, azimuth: 186 * DEG, nose: 0.12, root: [2.75, 32.1] as Pt, width: 0.28,
} as const;
/** 골의 방위(세팅 레버 로컬 좌표). 레버가 자리마다 선 각에서 코 앞에 온다. */
const DENTS = Object.values(STEM_PULL).map((pull) => SETTING_DETENT.azimuth - settingLeverAngle(pull));
/** 부채꼴 판의 윤곽(세팅 레버 로컬 좌표). */
export const detentSector = ((): Pt[] => {
  const { radius, dent } = SETTING_DETENT;
  const half = dent.half / radius;
  const [from, to] = [Math.min(...DENTS) - 2.2 * half, Math.max(...DENTS) + 2.2 * half];
  const corners = DENTS.flatMap((a) => [a - half, a, a + half]);
  const azimuths = [...Array.from({ length: 13 }, (_, i) => from + ((to - from) * i) / 12), ...corners].sort((a, b) => a - b);
  const edge = (a: number): number => radius - Math.max(0, ...DENTS.map((d) => dent.depth * (1 - Math.abs(a - d) / half)));
  return [...azimuths.map((a) => polar(edge(a), a)), polar(0.6, to), polar(0.6, from)];
})();
/** 코가 골 바닥보다 조금 더 들어간 자리. 날은 여기서 밖으로 밀려난 만큼 휘어 있다. */
const DETENT_NOSE = polar(SETTING_DETENT.radius - 0.12, SETTING_DETENT.azimuth, SETTING_LEVER.pivot);
export const DETENT_BLADE = { length: distance(SETTING_DETENT.root, DETENT_NOSE), angle: direction(SETTING_DETENT.root, DETENT_NOSE) } as const;
/** 세팅 레버의 각에서 멈춤 스프링의 날이 고정단에서 도는 각(rad). 밖으로 밀리면 양수다. */
export function detentSwing(setting: number): number {
  const { pivot } = SETTING_LEVER;
  const { nose, root } = SETTING_DETENT;
  return settle(0.2, 0, (a) => {
    const [x, y] = turn(DETENT_NOSE, a, root);
    return loopDistance(turn([x - pivot[0], y - pivot[1]], -setting), detentSector) > nose + CONTACT_GAP;
  });
}

// ────────────────────────────────────────────────────────────────────────────
// 5. 판의 윤곽(저마다 축이 원점)
// ────────────────────────────────────────────────────────────────────────────

/** 세팅 레버: 와인딩 피니언 바깥을 돌아 스템 위로 뻗은 팔(끝에 핀) + 피벗 눈 + 요크를 누르는 부리. */
export function settingLeverShape(): THREE.Shape {
  const { pin, pinEye, eye, arm, beak } = SETTING_LEVER;
  return unionShape([discLoop([0, 0], eye), discLoop(pin, pinEye), capsuleLoop(arm.from, [0, 0], arm.width), capsuleLoop(beak.at, [0, 0], 2 * beak.radius)]);
}

/** 요크(바스큘): 피벗 눈에서 −X로 뻗은 팔. 윗변을 세팅 레버의 부리가 누르고 아랫변을 스프링이 받치며, 끝의 가는 손가락이 클러치 홈에 든다. */
export function yokeShape(): THREE.Shape {
  const { length, half, tip, eye } = YOKE;
  const edge = yokeEdge();
  const [first, last] = [edge[0], edge[edge.length - 1]];
  const arm: Pt[] = [
    [0, -half], [0, half], [first[0] + 0.75, half], [first[0] + 0.3, first[1]], ...edge, [last[0] - 0.4, last[1]],
    [-length + 1.2, tip - 0.03], [-length + 1.2, 0.03 - tip], [-length + 1.6, -half],
  ];
  return unionShape([discLoop([0, 0], eye), arm, capsuleLoop([-length, 0], [-length + 1.9, 0], 2 * tip)]);
}

/** 크라운 위치 레버: 세팅 레버의 핀을 무는 짧은 갈래, 표시판의 핀을 무는 긴 갈래, 끝의 핀으로 세팅 로커를 돌리는 팔. */
export function positionLeverShape(): THREE.Shape {
  const { post, orbit, theta, pin, fork } = CROWN_INDICATOR;
  const half = pin + fork.play;
  /** 핀이 가장 깊이 드는 거리 near에서 far까지 핀을 무는 갈래. */
  const arm = (a: number, near: number, far: number): Pt[][] => (
    forkLoops([0, 0], a, [0, 0], { width: 0.6, floor: near - half, tip: far, half, prong: fork.prong })
  );
  const follow = distance(post, SETTING_LEVER.pivot) - ARM_LENGTH;
  const reachOut = orbit - distance([0, 0], post);
  return unionShape([
    discLoop([0, 0], fork.eye), ...arm(FOLLOW_AZIMUTH, follow, follow + 0.55), ...arm(theta, reachOut, reachOut + 0.75),
    capsuleLoop([0, 0], CAM_PIN, 0.7), discLoop(CAM_PIN, 0.42),
  ]);
}

/** 세팅 로커의 판: 허브에서 두 피니언의 기둥으로 뻗은 팔과, 위치 레버의 핀이 지나는 홈의 테. */
export function settingRockerShape(): THREE.Shape {
  const { hub, arm, eye } = SETTING_ROCKER;
  const local = (p: Pt): Pt => [p[0] - IDLER[0], p[1] - IDLER[1]];
  const [time, zone] = (['time', 'zone'] as const).map((w) => local(rockerPinionAt(w, 0)));
  const track = rockerTrack();
  const half = CAM.pin + CAM.play;
  const [first, last] = [track[0], track[track.length - 1]];
  const shape = unionShape([
    discLoop([0, 0], hub), discLoop(time, eye), capsuleLoop(time, [0, 0], 2 * arm), discLoop(zone, eye), capsuleLoop(zone, [0, 0], 2 * arm),
    // 홈의 테: 홈과 피니언의 기둥 사이를 통째로 채우고, 홈의 바깥쪽을 막대로 두른다.
    [...track, zone], ...pathLoops(track.filter((_, i) => i % 8 === 0), 2 * (half + CAM.rim)),
    capsuleLoop(first, zone, 1.1), capsuleLoop(last, zone, 0.9), capsuleLoop([0, 0], track[Math.round(track.length * 0.6)], 2 * arm),
  ]);
  const slot = strokeOutline(track.map(([x, y]) => new THREE.Vector2(x, y)), half);
  shape.holes.push(new THREE.Path(slot.reverse()));
  return shape;
}
