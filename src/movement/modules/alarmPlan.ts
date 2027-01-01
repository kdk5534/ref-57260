// 알람 배럴의 힘으로 한 바퀴 돌며 해머를 치는 알람 드럼의 자리·잇수·박자와, 드럼을 멈춤 턱까지 돌리는 구동기(그룹 H)
import { westminsterQuarter, type AlarmSound, type GongIndex } from '../../core/striking';
import { ALARM_BARREL_TURNS, ALARM_RUN_SECONDS } from '../../core/timeEngine';
import { circleMeet, polar, type Pt } from './planarContact';
import { HAMMER_LIFT, liftByPin, pinAzimuth, pinContact, strikeSwing, type PinContact } from './strikeContacts';
import { HAMMER_POS, governorSpin, type TimedStrike } from './strikePlan';

/** 그래프 노드 id. */
export const ALARM_DRUM_IDS = {
  first: 'alarmDrumFirst', second: 'alarmDrumSecond', third: 'alarmDrumThird', wheel: 'alarmDrumWheel', stop: 'alarmDrumStop', drum: 'alarmDrum',
  height: 'alarmDrumHeight', cam: 'alarmReleaseCam', lever: 'alarmReleaseLever', knob: 'alarmSoundKnob', ring: 'alarmSoundRing', call: 'alarmCallLever',
} as const;

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

// ────────────────────────────────────────────────────────────────────────────
// 1. 배럴에서 거버너까지
// ────────────────────────────────────────────────────────────────────────────

/** 대기어와 거기 물린 피니언의 모듈, 그 뒤 모든 단의 모듈(mm). */
export const ALARM_MODULE = { barrel: 0.28, train: 0.2 } as const;
export const ALARM_TEETH = {
  barrelWheel: 24, int1Pinion: 6, int1Wheel: 36, int2Pinion: 6, int2Wheel: 36, governorPinion: 6,
} as const;
/** 6잎 피니언의 잎 밑동이 상대 이끝에 닿지 않도록 축간거리를 벌리는 여유(mm). */
const LEAF_PLAY = 0.02;
const G = ALARM_TEETH;
const stage = (from: Pt, module: number, wheel: number, pinion: number): Pt => (
  polar((module * (wheel + pinion)) / 2 + LEAF_PLAY, -150 * DEG, from)
);
const BARREL: Pt = [25, -8];
const INT1 = stage(BARREL, ALARM_MODULE.barrel, G.barrelWheel, G.int1Pinion);
const INT2 = stage(INT1, ALARM_MODULE.train, G.int1Wheel, G.int2Pinion);
/** 알람 배럴(assembly.ts와 같은 값), 감속 기어 둘, 거버너의 축. */
export const ALARM_TRAIN = {
  barrel: BARREL, int1: INT1, int2: INT2, governor: stage(INT2, ALARM_MODULE.train, G.int2Wheel, G.governorPinion),
} as const;

// ────────────────────────────────────────────────────────────────────────────
// 2. 감속 기어 1의 아버에서 드럼까지 — 이륜 셋이 해머 1과 2의 아버 사이를 지난다
// ────────────────────────────────────────────────────────────────────────────

/** 감속 기어 1의 아버에 얹은 피니언, 이륜 셋, 드럼 휠의 잇수. 이륜 셋을 지나 드럼은 앞에서 볼 때 시계 방향으로 돈다. */
export const ALARM_DRUM_TEETH = { output: 10, first: 38, second: 38, third: 10, drum: 28 } as const;
const T = ALARM_DRUM_TEETH;
const mesh = (a: number, b: number): number => (ALARM_MODULE.train * (a + b)) / 2;

export const ALARM_DRUM: Pt = [16.755, -29.714];
const P_FIRST = polar(mesh(T.output, T.first), -88.66 * DEG, INT1);
const P_THIRD = polar(mesh(T.third, T.drum), 102.55 * DEG, ALARM_DRUM);
export const ALARM_IDLERS = {
  first: P_FIRST, second: circleMeet(P_FIRST, mesh(T.first, T.second), P_THIRD, mesh(T.second, T.third), 1), third: P_THIRD,
} as const;

/** 알람 배럴이 한 바퀴 돌 때 드럼이 도는 바퀴 수. */
export const DRUM_TURNS_PER_BARREL = (G.barrelWheel / G.int1Pinion) * (T.output / T.drum);

// ────────────────────────────────────────────────────────────────────────────
// 3. 박자 — 한 번 울리면 드럼이 꼭 한 바퀴 돈다
// ────────────────────────────────────────────────────────────────────────────

/** 드럼이 한 바퀴 도는 시간(초). */
export const ALARM_DRUM_SECONDS = 14;
/** 대기 턱을 떠난 드럼이 첫 타를 치기까지와, 정지 턱에서 대기 턱까지 남겨 두는 시간(초). */
export const ALARM_LEAD = 1.1;
export const ALARM_REST = 0.9;
/** 정지 턱에 걸리는 자리(대기 턱에서 돈 초). */
export const ALARM_STOP_SECONDS = ALARM_DRUM_SECONDS - ALARM_REST;
/** 드럼이 1초 도는 동안 알람 배럴이 도는 각(rad). */
export const ALARM_BARREL_RATE = (TWO_PI * ALARM_BARREL_TURNS) / ALARM_RUN_SECONDS;

// ────────────────────────────────────────────────────────────────────────────
// 4. 핀이 해머 꼬리를 드는 접촉
// ────────────────────────────────────────────────────────────────────────────

/** 알람 드럼이 치는 공. 시각 타종 공(0)은 알람에 쓰지 않는다. */
export type AlarmGong = Exclude<GongIndex, 0>;
export const ALARM_GONGS: readonly AlarmGong[] = [1, 2, 3, 4, 5];
/** 드럼(mm): 통의 반지름, 가장 긴 핀 끝이 그리는 원, 핀의 반두께(도는 방향). */
export const ALARM_BARREL_SHAPE = { bodyRadius: 1.75, pinRadius: 2.55, pinHalf: 0.06 } as const;
/** 해머마다 꼬리가 지나는 z와, 꼬리의 두께(mm). */
export const ALARM_TRACK_Z: Readonly<Record<AlarmGong, number>> = { 5: 0.15, 1: 0.94, 2: 1.76, 3: 2.58, 4: 3.4 };
export const ALARM_TAIL_THICKNESS = 0.26;
/** 알람 전용 공을 치는 해머의 세로 아버. */
export const ALARM_HAMMER_POS: Pt = [12.9, -31.4];
/** 드럼에서 끝이 radius까지 나온 핀과 해머 꼬리의 접촉. */
const contactAt = (gong: AlarmGong, radius: number): PinContact => pinContact(
  { center: ALARM_DRUM, pinRadius: radius, pinHalf: ALARM_BARREL_SHAPE.pinHalf },
  gong === 5 ? ALARM_HAMMER_POS : HAMMER_POS[gong], ALARM_BARREL_SHAPE.pinRadius,
);
/** 해머마다 가장 긴 핀과의 접촉. 꼬리의 모양이 여기서 나온다. */
export const ALARM_CONTACTS: Readonly<Record<AlarmGong, PinContact>> = {
  1: contactAt(1, ALARM_BARREL_SHAPE.pinRadius), 2: contactAt(2, ALARM_BARREL_SHAPE.pinRadius), 3: contactAt(3, ALARM_BARREL_SHAPE.pinRadius),
  4: contactAt(4, ALARM_BARREL_SHAPE.pinRadius), 5: contactAt(5, ALARM_BARREL_SHAPE.pinRadius),
};

/** 드럼에 박힌 핀 하나: 대기 턱에서부터 그 음이 울릴 때까지 드럼이 도는 초가 자리를, 핀 끝의 반지름(mm)이 해머를 드는 높이를 정한다. */
/** strength는 가장 긴 핀에 견준 들린 각의 비로 어림한 타격의 세기다. */
export interface AlarmPin extends TimedStrike { gong: AlarmGong; radius: number; contact: PinContact; strength: number }
const alarmPin = (gong: AlarmGong, seconds: number, radius: number = ALARM_BARREL_SHAPE.pinRadius): AlarmPin => {
  const contact = contactAt(gong, radius);
  return { gong, seconds, radius, contact, strength: contact.lift / HAMMER_LIFT };
};
/**
 * 단일 공 알람의 타수와 간격(초), 첫 핀 끝의 반지름(mm). 놓인 해머가 와이어를 치고 돌아온 뒤에야 다음 핀이 꼬리에 닿는 간격이다.
 * 핀이 한 대마다 조금씩 길어져 해머를 더 높이 드니, 약하게 시작한 알람이 점점 세진다.
 */
const PLAIN = { strikes: 13, interval: 0.95, firstRadius: 2.4 } as const;
/** 소리마다 드럼에 박힌 핀. */
export const ALARM_PINS: Readonly<Record<AlarmSound, readonly AlarmPin[]>> = {
  plain: Array.from({ length: PLAIN.strikes }, (_, i) => alarmPin(
    5, ALARM_LEAD + i * PLAIN.interval, PLAIN.firstRadius + ((ALARM_BARREL_SHAPE.pinRadius - PLAIN.firstRadius) * i) / (PLAIN.strikes - 1),
  )),
  carillon: westminsterQuarter(4).map((e) => alarmPin(e.gong as AlarmGong, ALARM_LEAD + e.atMs / 1000)),
};

/** 대기 턱에 선 드럼에서 핀이 박힌 방위(월드 각, rad). */
export const alarmPinAngle = ({ contact, seconds }: AlarmPin): number => pinAzimuth(contact, seconds / ALARM_DRUM_SECONDS);

/** 알람 드럼이 해머를 든 각(rad, 드는 쪽 +). 와이어에 닿는 순간은 −touch다. */
export function alarmHammerSwing(gong: GongIndex, touch: number, { sound, seconds }: AlarmDrive): number {
  let lift = 0;
  for (const pin of ALARM_PINS[sound]) {
    if (pin.gong === gong) lift = Math.max(lift, liftByPin(pin.contact, ((seconds - pin.seconds) / ALARM_DRUM_SECONDS) * TWO_PI));
  }
  if (lift > 0) return lift;
  for (const pin of ALARM_PINS[sound]) {
    if (pin.gong !== gong) continue;
    const swing = strikeSwing(seconds - pin.seconds, touch, pin.contact.lift);
    if (swing !== null) return swing;
  }
  return 0;
}

/**
 * 차임의 멜로디가 끝나면 시 호출 레버(alarmCall.ts)의 꼬리를 미는, 드럼 위 테두리의 돌기. 끝의 반지름과 반폭, 드럼이 낮은 자리에 있을 때의 아래·위 z(mm)다.
 * post는 레버의 축, lift는 레버가 들리는 각(rad)이다. 꼬리가 돌기 끝에 다 올라앉는 opens에 훅이 열리고 closes에 떨어진다(대기 턱에서 돈 초).
 */
export const ALARM_CALL = (() => {
  const post: Pt = [21.7, -26.4];
  const lobe = { radius: 2.6, half: 0.13, bottom: 3.09, top: 3.23 } as const;
  const lift = 0.118;
  const contact = pinContact({ center: ALARM_DRUM, pinRadius: lobe.radius, pinHalf: lobe.half }, post, lobe.radius, lift);
  const closes = 13;
  return { post, lobe, lift, contact, closes, opens: closes - (contact.pinAngle / Math.PI) * ALARM_DRUM_SECONDS } as const;
})();

// ────────────────────────────────────────────────────────────────────────────
// 5. 구동기
// ────────────────────────────────────────────────────────────────────────────

/** 알람 거버너의 회전이 붙고 잦아드는 데 걸리는 시간(초). */
export const ALARM_GOV_SPINUP = 0.25;

/** 그래프 노드가 읽는 알람 드럼의 상태. */
export interface AlarmDrive {
  sound: AlarmSound;
  /** 지금까지 드럼이 돈 시간(초). 배럴에서 드럼까지의 휠이 이만큼 돌아 있다. */
  turned: number;
  /** 대기 턱을 떠난 뒤로 드럼이 돈 초(0 이상, 한 바퀴 미만). */
  seconds: number;
  /** 거버너에 붙은 회전 0~1. */
  spin: number;
}

/** 드럼을 붙잡는 것들: 릴리즈 레버가 캠에 들려 있는지(대기 턱이 막는다)와 온오프 레버가 거버너를 놓았는지. */
export interface AlarmHold { lifted: boolean; enabled: boolean }

const EPSILON = 1e-6;

/**
 * 알람 드럼 구동기. 알람 배럴이 풀린 만큼만 드럼을 돌리고, 릴리즈 레버의 두 턱 가운데 막고 있는 쪽에서 세운다.
 * 레버가 떨어지면 대기 턱이 비켜 거의 한 바퀴를 돌고 정지 턱에 서며, 캠이 레버를 다시 들면 정지 턱에서 대기 턱으로 건너가 다음 날을 기다린다.
 */
export class AlarmTrainDriver {
  private seconds = 0;
  /** 다 돈 바퀴 수. */
  private rounds = 0;
  private spin = 0;
  private sound: AlarmSound = 'plain';
  private released: number | null = null;
  /** 빨리 감은 시간이 레버가 떨어진 동안을 통째로 건너뛰었을 때, 드럼이 대기 턱을 한 번 지나게 한다. */
  private slipped = false;
  /** 이번 바퀴에서 이미 알린 타격 수. */
  private announced = 0;
  /** 차임 자리에 선 드럼의 돌기가 시 호출 레버를 끝까지 들었는데 아직 알리지 않았는지. */
  private called = false;
  /** 울리지 않고 건너뛴 만큼 배럴이 더 풀어야 할 시간(초). */
  private owed = 0;

  /** 대기 턱을 떠난 뒤로 드럼이 돈 초. */
  get position(): number { return this.seconds; }

  /** 시계를 다른 시각으로 옮겼을 때, 울리던 드럼을 더 울리지 않은 채 position 자리까지 돌려 세운다. */
  settle(position: number): void {
    const ahead = position - this.seconds;
    if (ahead < 0) this.rounds += 1;
    this.owed += ahead < 0 ? ahead + ALARM_DRUM_SECONDS : ahead;
    this.seconds = position;
    this.announced = ALARM_PINS[this.sound].filter((pin) => pin.seconds <= position).length;
    this.slipped = false;
    this.called = false;
  }

  /** 막고 있는 턱까지 남은 시간(초). */
  private toStop({ lifted, enabled }: AlarmHold): number {
    if (!enabled) return 0;
    const full = ALARM_DRUM_SECONDS;
    if (lifted) return this.seconds > EPSILON || this.slipped ? full - this.seconds : 0;
    const left = ALARM_STOP_SECONDS - this.seconds;
    return left >= -EPSILON ? Math.max(0, left) : left + full;
  }

  /** 알람 시각을 지나갔다. 레버가 떨어져 있는 동안 화면이 그려지지 않아도 드럼은 풀린다. */
  release(): void {
    this.slipped = this.seconds < EPSILON;
  }

  /** 셀렉터를 돌린다. 드럼이 두 턱 사이에 있으면 핀이 꼬리에 걸려 드럼이 오르내리지 못하므로 손잡이도 서 있다. 드럼이 울릴 소리를 돌려준다. */
  select(sound: AlarmSound): AlarmSound {
    if (this.seconds < EPSILON || Math.abs(this.seconds - ALARM_STOP_SECONDS) < EPSILON) this.sound = sound;
    return this.sound;
  }

  /** 렌더 시간 dt초 동안 드럼이 돌 시간(초). 엔진이 이만큼 알람 태엽을 푼다. */
  demand(dt: number, hold: AlarmHold): number {
    return this.owed + Math.max(0, Math.min(dt, this.toStop(hold)));
  }

  /** 앞으로 horizon초 안에 떨어질 해머를 한 번씩만 알려 준다. 태엽이 available초치밖에 없으면 그 뒤의 타격은 울리지 않는다. */
  takeStrikes(horizon: number, available: number, hold: AlarmHold): TimedStrike[] {
    const pins = ALARM_PINS[this.sound];
    const reach = Math.min(horizon, available, this.toStop(hold));
    const out: TimedStrike[] = [];
    while (this.announced < pins.length && reach > 0) {
      const { seconds, gong, strength } = pins[this.announced];
      const wait = seconds - this.seconds;
      if (wait > reach) break;
      if (wait > -horizon) out.push({ seconds: Math.max(0, wait), gong, strength });
      this.announced += 1;
    }
    return out;
  }

  /** 드럼의 돌기가 소네리 훅을 열었는지 한 번만 알려 준다. */
  takeCall(): boolean {
    const { called } = this;
    this.called = false;
    return called;
  }

  /** 알람 배럴의 힘을 내는 축이 돈 각에서 드럼의 자리를 읽는다. 턱에 걸린 드럼은 배럴이 어디에 있든 서 있다. */
  sample(releasedAngle: number, hold: AlarmHold, dt: number): AlarmDrive {
    const turned = Math.max(0, releasedAngle - (this.released ?? releasedAngle)) / ALARM_BARREL_RATE;
    this.released = releasedAngle;
    const left = this.toStop(hold);
    const paid = Math.min(this.owed, turned);
    this.owed -= paid;
    let step = Math.min(left, turned - paid);
    // 배럴의 각에서 되읽은 시간이 소수점 끝에서 모자라 턱에 덜 닿지 않게 한다.
    if (left - step < EPSILON) step = left;
    if (this.sound === 'carillon' && this.seconds < ALARM_CALL.opens && this.seconds + step >= ALARM_CALL.opens) this.called = true;
    this.seconds += step;
    this.spin = governorSpin(this.spin, step, dt, ALARM_GOV_SPINUP);
    if (step > 0) this.slipped = false;
    if (this.seconds > ALARM_DRUM_SECONDS - EPSILON) {
      this.seconds = Math.max(0, this.seconds - ALARM_DRUM_SECONDS);
      this.rounds += 1;
      this.announced = 0;
    }
    return {
      sound: this.sound, turned: this.rounds * ALARM_DRUM_SECONDS + this.seconds, seconds: this.seconds, spin: this.spin,
    };
  }
}

/** 그래프 상태에서 알람 드럼(AlarmDrive)과 케이스의 알람음 셀렉터·켬/끔 손잡이의 각(rad)을 담는 키, 그 상태 조각. */
export const ALARM_DRIVE_KEY = 'alarmDrive';
export const ALARM_SOUND_KEY = 'alarmSoundKnob';
export const ALARM_SWITCH_KEY = 'alarmSwitchKnob';
export const alarmGraphState = (drive: AlarmDrive, sound: number, onOff: number): Record<string, unknown> => (
  { [ALARM_DRIVE_KEY]: drive, [ALARM_SOUND_KEY]: sound, [ALARM_SWITCH_KEY]: onOff }
);
/** 움직이기 전의 상태(드럼은 대기 턱에 서 있다). */
export const RESTING_ALARM: AlarmDrive = { sound: 'plain', turned: 0, seconds: 0, spin: 0 };
