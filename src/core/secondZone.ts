// 크라운의 가운데 자리로 맞춰 두는 제2시간대: 시침이 UTC보다 앞선 시간과, 도시 디스크가 넘어온 칸수
import { WORLD_CITIES, type WorldCity } from './cities';
import { timeZoneOffsetMs } from './timezone';

const HOUR_MS = 3600000;
const mod = (value: number, m: number): number => ((value % m) + m) % m;

/** 시침과 도시 디스크는 따로 돈다. 서머타임이 시작되거나 끝나도 손으로 옮기기 전에는 시침이 그대로다. */
export class SecondZone {
  /** 시침이 UTC보다 앞선 시간(ms). */
  offsetMs: number;
  /** 도시 디스크가 WORLD_CITIES의 첫 도시에서 넘어온 칸수. */
  cityTurn: number;

  /** at에 그 도시의 시각을 가리키도록 맞춰 둔 상태에서 시작한다. */
  constructor(city: WorldCity, at: Date) {
    this.offsetMs = timeZoneOffsetMs(at, city.timeZone);
    this.cityTurn = WORLD_CITIES.indexOf(city);
  }

  /** 창에 온 도시. */
  get city(): WorldCity {
    return WORLD_CITIES[mod(Math.round(this.cityTurn), WORLD_CITIES.length)];
  }

  /** at에 그 도시로 맞추려면 앞으로 넘길 칸수와 옮길 시간(h). 크라운은 두 쪽을 저마다 한 방향으로만 돌린다. */
  stepsTo(city: WorldCity, at: Date): { cities: number; hours: number } {
    return {
      // 돌린 양을 더하며 쌓인 소수 오차가 한 바퀴로 불어나지 않게 다듬는다.
      cities: mod(Math.round((WORLD_CITIES.indexOf(city) - this.cityTurn) * 1e6) / 1e6, WORLD_CITIES.length),
      hours: mod(Math.round(timeZoneOffsetMs(at, city.timeZone) - this.offsetMs), 24 * HOUR_MS) / HOUR_MS,
    };
  }
}
