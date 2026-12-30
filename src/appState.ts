// 다이얼·인터랙션이 공유하는 앱 전역 상태 컨테이너 (엔진 인스턴스 + 오너 도시·제2시간대)
import { TimeEngine } from './core/timeEngine';
import { Chronograph } from './core/chronograph';
import { StrikingEngine, AlarmEngine } from './core/striking';
import { WorldCity, WORLD_CITIES, DEFAULT_OWNER_CITY } from './core/cities';
import { SecondZone } from './core/secondZone';

export interface AppState {
  engine: TimeEngine;
  chrono: Chronograph;
  striking: StrikingEngine;
  alarm: AlarmEngine;
  /** 오너 도시. 기본 서울 — 일출/일몰·별자리·항성시 등 천문 표시의 기준이다. */
  ownerCity: WorldCity;
  /** 크라운으로 맞춰 둔 제2시간대. 기본 뉴욕. */
  secondZone: SecondZone;
}

export function createAppState(): AppState {
  const secondCity = WORLD_CITIES.find((c) => c.name === 'New York') ?? WORLD_CITIES[6];
  const engine = new TimeEngine();
  return {
    engine,
    chrono: new Chronograph(),
    striking: new StrikingEngine(),
    alarm: new AlarmEngine(),
    ownerCity: DEFAULT_OWNER_CITY,
    secondZone: new SecondZone(secondCity, engine.now),
  };
}
