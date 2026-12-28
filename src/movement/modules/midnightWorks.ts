// 자정 캠(그룹 B): 24시간 휠이 하루 동안 스프링을 당겨 두었다가 자정에 놓아, 핑거 축을 한순간에 100° 돌린다
import { followerEnvelopeProfile, type CamProfile } from '../graph';
import { CAL_AXIS, FLICK, FLICK_START } from './calendarLayout';
import { polar, type Pt } from './planarContact';
import { sideSpring, type SideSpring } from './repeaterTrigger';

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;
const MS_PER_DAY = 86400000;

/** 캠이 스프링에 떠밀려 도는 시간(ms). 도는 동안 스타들이 넘어가고, 자정에 멈춘다. */
export const FLICK_MS = 300;

/** 그래프 state 키: 트레인이 박자에 붙들려 서 있는 동안 지나간 시간(ms). 박자보다 짧게 튕기는 캠은 이만큼을 더해 매끄럽게 돈다. */
export const BEAT_LEAD_KEY = 'beatLeadMs';

/** 하루의 진행 f(0~1)에서 자정 캠이 앞으로 돈 양(바퀴). 튕긴 뒤에는 24시간 휠이 따라올 때까지 기다린다. */
export function camTurn(f: number): number {
  const flick = FLICK / TWO_PI;
  const t = 1 - ((1 - f) * MS_PER_DAY) / FLICK_MS;
  return t > 0 ? 1 + flick * t * t : Math.max(f, flick);
}

/** 24시간 휠의 핀이 드는 캠의 홈: 반지름과 핀 반지름(mm). 홈은 캠이 앞서 나가는 각만큼 길다. */
export const DAY_PIN = { at: 1.7, radius: 0.15, slot: 0.17 } as const;

/** 자정 캠에서 본 레버 피벗의 방위(rad). 히브리 핑거 축의 휠을 비켜 있다. */
const FLICK_AZIMUTH = 30 * DEG;
/** 레버의 피벗, 롤러까지의 팔, 스프링이 미는 기둥의 자리(피벗에서의 거리)와 반지름(mm). */
export const FLICK_LEVER = { pivot: polar(7, FLICK_AZIMUTH, CAL_AXIS.midnight), arm: 5.8, width: 0.5, post: 4, postRadius: 0.2 } as const;
export const FLICK_GEOMETRY = {
  pivotDistance: 7, pivotAngle: FLICK_AZIMUTH, armLength: FLICK_LEVER.arm, rollerRadius: 0.4, orientation: 1,
} as const;
/** 캠의 가장 낮은 자리와 가장 높은 자리의 반지름(mm). */
export const FLICK_CAM = { low: 2.4, high: 4.2 } as const;

/** 양 끝을 둥글린 0 → 1 경사. 끝 ease만큼에서 기울기가 0이 된다. */
const ramp = (t: number, from: number, to: number): number => {
  const area = 1 - from / 2 - to / 2;
  if (t < from) return (t * t) / (2 * from) / area;
  if (t > 1 - to) return 1 - ((1 - t) * (1 - t)) / (2 * to) / area;
  return (t - from / 2) / area;
};
/** 캠이 자정에서 s만큼 돈 자리의 반지름(mm). 100° 동안 떨어지고 나머지 동안 천천히 오른다. */
export function flickRadius(s: number): number {
  const { low, high } = FLICK_CAM;
  const at = ((s % TWO_PI) + TWO_PI) % TWO_PI;
  return at < FLICK ? high - (high - low) * ramp(at / FLICK, 0, 0.15) : low + (high - low) * ramp((at - FLICK) / (TWO_PI - FLICK), 0.08, 0);
}
/** 캠의 운동 법칙. 캠은 시계 방향으로 돌므로 s만큼 돌았을 때 피벗 방향에 프로파일 각 pivotAngle + s가 온다. */
export const flickProfile: CamProfile = (phi) => flickRadius(phi - FLICK_GEOMETRY.pivotAngle);
export const flickOutline = (): CamProfile => followerEnvelopeProfile(flickProfile, FLICK_GEOMETRY);

/** 레버를 캠으로 누르는 판스프링의 고정단과 폭·두께(mm). */
const FLICK_SPRING = { root: [17.41, 0.14] as Pt, width: 0.2, thickness: 0.5, set: 0.09 } as const;
export const FLICK_SPRING_THICKNESS = FLICK_SPRING.thickness;
/** 스프링이 캠의 가장 낮은 자리에서 이미 휘어 있는 각(rad). */
export const FLICK_SPRING_SET = FLICK_SPRING.set;
/** 레버가 가장 낮은 자리에 있을 때를 기준으로 푼 스프링. lift는 레버가 캠의 꼭대기에서 들린 각이다. */
export const flickSpring = (low: number, high: number): SideSpring => (
  sideSpring(FLICK_LEVER.pivot, low, 2 * FLICK_LEVER.postRadius, FLICK_LEVER.post, FLICK_SPRING.root, FLICK_SPRING.width, high - low)
);

/** 구동 시간 0(1970-01-01 자정)에서의 날짜 핑거의 방위(rad). 하루에 반시계로 한 바퀴씩 더해진다. */
export const FINGER_ZERO = FLICK_START;
/** 핑거의 누적 방위에서 그날 자정의 튕김 진행(0~1, 그 밖은 범위 밖의 값)을 읽는다. */
export const flickPhase = (fingerAngle: number, day: number): number => (fingerAngle - FINGER_ZERO - TWO_PI * day) / FLICK;
