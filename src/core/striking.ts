// 그랑/쁘띠 소네리, 미닛 리피터, 알람의 타격 시퀀스를 만드는 상태 머신 모듈

import { zonedParts } from './timezone';

export type SonnerieMode = 'grande' | 'petite' | 'silence';
export type AlarmSound = 'plain' | 'carillon';

/** 공 번호. 0은 시각 타종용 최저음, 1~4는 웨스트민스터 멜로디 4음(1=G#, 2=F#, 3=E, 4=B). */
export type GongIndex = 0 | 1 | 2 | 3 | 4;

export interface StrikeEvent {
  /** 시퀀스 시작으로부터의 오프셋(밀리초). */
  atMs: number;
  gong: GongIndex;
  /** 타격 세기 [0,1]. */
  strength: number;
}

/** 멜로디 음 간격. */
const NOTE_INTERVAL_MS = 700;
/** 4음 한 세트가 끝난 뒤의 추가 여백. */
const SET_PAUSE_MS = 500;
/** 시각 타종 간격. */
const HOUR_INTERVAL_MS = 1100;
/** 멜로디가 끝나고 시각 타종이 시작되기까지의 여백. */
const MELODY_TO_HOUR_GAP_MS = 1400;
/** 리피터의 쿼터 2음(딩동) 간격. */
const REPEATER_DING_MS = 260;
const REPEATER_QUARTER_MS = 700;
const REPEATER_MINUTE_MS = 380;
const REPEATER_SECTION_GAP_MS = 900;

const QUARTER_MS = 900000;

// 웨스트민스터 쿼터의 5개 순열. 음 번호는 1=G#, 2=F#, 3=E, 4=B.
const SET1: GongIndex[] = [1, 2, 3, 4];
const SET2: GongIndex[] = [3, 1, 2, 4];
const SET3: GongIndex[] = [3, 2, 1, 3];
const SET4: GongIndex[] = [1, 3, 2, 4];
const SET5: GongIndex[] = [4, 2, 1, 3];

const QUARTER_SETS: Record<1 | 2 | 3 | 4, GongIndex[][]> = {
  1: [SET1],
  2: [SET2, SET3],
  3: [SET4, SET5, SET1],
  4: [SET2, SET3, SET4, SET5],
};

/** 시퀀스 전체를 지정 오프셋만큼 뒤로 민다. */
function shift(events: StrikeEvent[], offsetMs: number): StrikeEvent[] {
  return events.map((e) => ({ ...e, atMs: e.atMs + offsetMs }));
}

/** 시퀀스의 마지막 타격 시각. 비었으면 0. */
function endOf(events: StrikeEvent[]): number {
  return events.length === 0 ? 0 : events[events.length - 1].atMs;
}

/** 웨스트민스터 15분 멜로디. 1=4음, 2=8음, 3=12음, 4=16음. */
export function westminsterQuarter(quarter: 1 | 2 | 3 | 4): StrikeEvent[] {
  const events: StrikeEvent[] = [];
  let t = 0;
  for (const set of QUARTER_SETS[quarter]) {
    for (const gong of set) {
      events.push({ atMs: t, gong, strength: 1 });
      t += NOTE_INTERVAL_MS;
    }
    t += SET_PAUSE_MS;
  }
  return events;
}

/** 최저음 공으로 시각을 타종한다. 0과 12는 모두 12타. */
export function hourStrikes(hour12: number): StrikeEvent[] {
  const normalized = ((Math.round(hour12) % 12) + 12) % 12;
  const count = normalized === 0 ? 12 : normalized;
  const events: StrikeEvent[] = [];
  for (let i = 0; i < count; i += 1) {
    events.push({ atMs: i * HOUR_INTERVAL_MS, gong: 0, strength: 1 });
  }
  return events;
}

export interface StrikingConfig {
  mode: SonnerieMode;
  /** true이면 22:00~07:59 사이의 자동 타격을 억제한다. */
  nightSilence: boolean;
}

/** update()가 돌려주는 한 덩어리의 타격 시퀀스. */
export interface StrikeSequence {
  kind: 'grande' | 'petite' | 'hour';
  events: StrikeEvent[];
}

/** 자정을 기준으로 몇 번째 쿼터인지. 정각은 4. */
function quarterOfMinute(minute: number): 1 | 2 | 3 | 4 {
  if (minute === 0) return 4;
  return (minute / 15) as 1 | 2 | 3;
}

/**
 * (prev, curr] 구간에 포함된 마지막 쿼터 경계.
 * 경계는 에폭 기준 15분 배수로 잡는다(현대 IANA 시간대 오프셋은 모두 15분 단위).
 */
function lastQuarterBoundary(prevMs: number, currMs: number): number | null {
  if (currMs <= prevMs) return null;
  const first = Math.floor(prevMs / QUARTER_MS) * QUARTER_MS + QUARTER_MS;
  if (first > currMs) return null;
  return Math.floor(currMs / QUARTER_MS) * QUARTER_MS;
}

/**
 * 소네리 상태 머신.
 * 시각은 바늘과 스네일이 가리키는 시간대(오너 도시)로 읽는다. 랙이 떨어지는 깊이가 그 스네일에서 정해지기 때문이다.
 */
export class StrikingEngine {
  config: StrikingConfig = { mode: 'grande', nightSilence: true };

  /**
   * 시뮬레이션 시각이 prev→curr로 전진했을 때 울려야 할 시퀀스를 돌려준다.
   * 배속 때문에 여러 쿼터가 한 번에 지나가도 가장 최근 쿼터 하나만 처리해 폭주를 막는다.
   */
  update(prev: Date, curr: Date, timeZone: string): StrikeSequence[] {
    const mode = this.config.mode;
    if (mode === 'silence') return [];
    const boundary = lastQuarterBoundary(prev.getTime(), curr.getTime());
    if (boundary === null) return [];

    const at = zonedParts(new Date(boundary), timeZone);
    const hour = at.hour;
    if (this.config.nightSilence && (hour >= 22 || hour < 8)) return [];

    const quarter = quarterOfMinute(at.minute);
    const melody = westminsterQuarter(quarter);
    const kind: 'grande' | 'petite' = mode;
    const result: StrikeSequence[] = [{ kind, events: melody }];

    const strikesHour = kind === 'grande' || quarter === 4;
    if (strikesHour) {
      const offset = endOf(melody) + MELODY_TO_HOUR_GAP_MS;
      result.push({ kind: 'hour', events: shift(hourStrikes(hour), offset) });
    }
    return result;
  }

  /**
   * 미닛 리피터. 스네일이 가리키는 시각의 시(최저음) → 쿼터(딩동 2음) → 분(고음) 순으로 타격한다.
   * 야간 무음이나 소네리 모드의 영향을 받지 않는다.
   */
  repeater(hour: number, minute: number): StrikeEvent[] {
    const events: StrikeEvent[] = [];
    let t = 0;

    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    for (let i = 0; i < hour12; i += 1) {
      events.push({ atMs: t, gong: 0, strength: 1 });
      t += HOUR_INTERVAL_MS;
    }
    t += REPEATER_SECTION_GAP_MS;

    const quarters = Math.floor(minute / 15);
    for (let i = 0; i < quarters; i += 1) {
      events.push({ atMs: t, gong: 3, strength: 1 });
      events.push({ atMs: t + REPEATER_DING_MS, gong: 1, strength: 1 });
      t += REPEATER_QUARTER_MS;
    }
    if (quarters > 0) t += REPEATER_SECTION_GAP_MS;

    const minutes = minute % 15;
    for (let i = 0; i < minutes; i += 1) {
      events.push({ atMs: t, gong: 1, strength: 1 });
      t += REPEATER_MINUTE_MS;
    }
    return events;
  }
}

/** plain 알람의 총 타격 수. */
const ALARM_PLAIN_STRIKES = 24;
const ALARM_PLAIN_START_MS = 420;
const ALARM_PLAIN_END_MS = 150;
/** carillon 알람이 반복하는 정각 멜로디 횟수. */
const ALARM_CARILLON_REPEATS = 3;
const ALARM_CARILLON_GAP_MS = 1600;

const DAY_MS = 86400000;

/** 지정 시간대의 벽시계를 UTC처럼 다룬 밀리초. */
function wallMs(at: Date, timeZone: string): number {
  const p = zonedParts(at, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, at.getUTCMilliseconds());
}

/** 알람 상태 머신. hour/minute는 바늘이 가리키는 시간대(오너 도시)의 24시간제 시각. */
export class AlarmEngine {
  enabled = false;
  sound: AlarmSound = 'plain';
  hour = 7;
  minute = 0;

  /** 설정 시각을 지나갔으면 타격 시퀀스를, 아니면 null을 돌려준다. 한 번의 update에서 최대 1회만 울린다. */
  update(prev: Date, curr: Date, timeZone: string): StrikeEvent[] | null {
    if (!this.enabled) return null;
    if (curr.getTime() <= prev.getTime()) return null;
    const prevMs = wallMs(prev, timeZone);
    const currMs = wallMs(curr, timeZone);
    const candidates = [this.instantOn(prevMs), this.instantOn(currMs)];
    const fired = candidates.some((ms) => ms > prevMs && ms <= currMs);
    if (!fired) return null;
    return this.sequence();
  }

  /** 벽시계 밀리초가 속한 날의 알람 시각(벽시계 밀리초). */
  private instantOn(ms: number): number {
    return Math.floor(ms / DAY_MS) * DAY_MS + (this.hour * 60 + this.minute) * 60000;
  }

  /** 설정된 소리 종류에 맞는 타격 시퀀스. */
  sequence(): StrikeEvent[] {
    if (this.sound === 'carillon') {
      const events: StrikeEvent[] = [];
      let offset = 0;
      for (let i = 0; i < ALARM_CARILLON_REPEATS; i += 1) {
        const melody = westminsterQuarter(4);
        events.push(...shift(melody, offset));
        offset += endOf(melody) + ALARM_CARILLON_GAP_MS;
      }
      return events;
    }

    // plain: 최저음 연타를 점진적으로 가속한다.
    const events: StrikeEvent[] = [];
    let t = 0;
    for (let i = 0; i < ALARM_PLAIN_STRIKES; i += 1) {
      const ratio = i / (ALARM_PLAIN_STRIKES - 1);
      events.push({ atMs: t, gong: 0, strength: 0.6 + 0.4 * ratio });
      t += ALARM_PLAIN_START_MS + (ALARM_PLAIN_END_MS - ALARM_PLAIN_START_MS) * ratio;
    }
    return events;
  }
}
