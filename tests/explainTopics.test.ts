// '작동 원리' 주제의 단계가 실제 기어 열을 빠짐없이, 힘이 가는 차례대로 담는지 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { TOPICS, momentBefore, paceSpeed } from '../src/explain/topics';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { createAppState } from '../src/appState';
import type { ChimePlayer } from '../src/audio/westminster';
import { StrikingWiring } from '../src/striking/wiring';

const movement = createMovement(createMaterials());
const kinematics = new MovementKinematics(movement);
const { graph } = kinematics;
const partOf = new Map<THREE.Object3D, string>();
for (const p of movement.parts) p.object.traverse((o) => partOf.set(o, p.id));

const nodePart = (id: string): string | undefined => {
  const object = graph.node(id)!.object;
  return object && partOf.get(object);
};
/** id까지 거슬러 올라간 노드들. */
function upstream(id: string, seen = new Set<string>()): Set<string> {
  if (seen.has(id)) return seen;
  seen.add(id);
  for (const dep of graph.node(id)!.inputs) upstream(dep, seen);
  return seen;
}

describe.each(TOPICS.map((t) => [t.id, t] as const))('주제 %s', (_, topic) => {
  const stepOf = new Map(topic.steps.flatMap((s, i) => s.parts.map((p) => [p, i] as const)));

  it('단계의 부품이 모두 있고, 한 부품은 한 단계에만 나온다', () => {
    const ids = new Set(movement.parts.map((p) => p.id));
    const listed = topic.steps.flatMap((s) => s.parts);
    expect(listed.filter((p) => !ids.has(p))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('태엽에서 표시까지 힘이 지나는 부품을 빠뜨리지 않는다', () => {
    const path = new Set(topic.ends.flatMap((e) => [...upstream(e)]).map(nodePart).filter((p) => p !== undefined));
    expect([...path].filter((p) => !stepOf.has(p))).toEqual([]);
  });

  it('단계의 차례가 힘이 가는 차례와 같다', () => {
    for (const id of new Set(topic.ends.flatMap((e) => [...upstream(e)]))) {
      const to = stepOf.get(nodePart(id)!);
      for (const dep of graph.node(id)!.inputs) {
        const from = stepOf.get(nodePart(dep)!);
        if (from !== undefined && to !== undefined) expect(from, `${dep} → ${id}`).toBeLessThanOrEqual(to);
      }
    }
  });

  it('한국어와 영어 설명이 모두 있다', () => {
    const texts = [topic.name, topic.summary, ...topic.actions.flatMap((a) => (a.kind === 'push' ? [] : [a.label])), ...topic.steps.flatMap((s) => [s.title, s.body])];
    for (const text of texts) {
      expect(text.ko).toMatch(/[가-힣]/);
      expect(text.en).toMatch(/^[^가-힣]+$/);
    }
  });
});

describe('paceSpeed', () => {
  it('자정에 가까울수록 느려지고, 자정 앞뒤에서 가장 느리다', () => {
    expect(paceSpeed('midnight', 43200)).toBe(7200);
    expect(paceSpeed('midnight', 86400 - 60)).toBe(60);
    expect(paceSpeed('midnight', 86400 - 1)).toBe(0.3);
    expect(paceSpeed('midnight', 1)).toBe(0.3);
    expect(paceSpeed('midnight', 60)).toBe(60);
    expect(paceSpeed(300, 5)).toBe(300);
  });
});

describe('momentBefore', () => {
  const at = (iso: string): number => new Date(iso).getTime();
  const wait = (event: 'quarter' | 'alarm', now: string, alarm = { hour: 7, minute: 0 }, zone = 'Asia/Seoul'): string => (
    new Date(momentBefore(event, new Date(now), alarm, zone).getTime() + 3500).toISOString()
  );

  it('다음 쿼터 조금 전으로 간다. 너무 가까운 쿼터는 건너뛴다', () => {
    expect(wait('quarter', '2026-06-15T10:08:12.345Z')).toBe('2026-06-15T10:15:00.000Z');
    expect(wait('quarter', '2026-06-15T10:14:58Z')).toBe('2026-06-15T10:30:00.000Z');
  });

  it('오너 도시의 벽시계로 다음 알람 시각 조금 전으로 간다', () => {
    expect(wait('alarm', '2026-06-15T10:08:12.345Z')).toBe('2026-06-15T22:00:00.000Z');
    expect(wait('alarm', '2026-06-15T21:59:59Z')).toBe('2026-06-16T22:00:00.000Z');
    expect(wait('alarm', '2026-06-15T10:08:12Z', { hour: 0, minute: 0 })).toBe('2026-06-15T15:00:00.000Z');
    expect(momentBefore('alarm', new Date('2026-06-15T10:08:12Z'), { hour: 7, minute: 0 }, 'Asia/Seoul').getTime()).toBeGreaterThan(at('2026-06-15T10:08:12Z'));
  });

  it('그 사이에 서머타임이 바뀌어도 벽시계가 알람 시각을 가리킨다', () => {
    expect(wait('alarm', '2026-03-08T03:00:00Z', { hour: 7, minute: 0 }, 'America/New_York')).toBe('2026-03-08T11:00:00.000Z');
    expect(wait('alarm', '2026-11-01T03:00:00Z', { hour: 7, minute: 0 }, 'America/New_York')).toBe('2026-11-01T12:00:00.000Z');
  });
});

describe('알람을 울려 보고 되돌리기', () => {
  it('울리다 말고 되돌리면 드럼이 있던 자리에 서고, 다시 켜도 저절로 울리지 않는다', () => {
    const app = createAppState();
    const { engine, alarm } = app;
    const now = new Date('2026-12-14T03:17:42.250Z');
    engine.setTime(now);
    alarm.enabled = false;
    let struck = 0;
    const chime = { playSequence: (strikes: readonly unknown[]) => { struck += strikes.length; } } as unknown as ChimePlayer;
    const wiring = new StrikingWiring(app, chime, kinematics);
    let elapsed = 0;
    const run = (seconds: number): void => {
      const dt = 0.05;
      for (let i = 0; i < Math.round(seconds / dt); i += 1) {
        elapsed += dt;
        engine.tick(dt);
        wiring.poll(dt, elapsed);
        kinematics.update({
          trainMs: engine.trainMs, setMs: engine.setMs, running: engine.isRunning, movementWind: engine.movementReserve,
          strikingWind: engine.strikingReserve, alarmWind: engine.alarmReserve, wound: engine.wound, chronograph: app.chrono,
          elapsedSeconds: elapsed, dtSeconds: dt, displayTimeZone: app.ownerCity.timeZone, secondZoneMs: app.secondZone.offsetMs,
          cityTurn: app.secondZone.cityTurn, crownPosition: engine.crownPosition, sonnerieMode: 'silence', nightSilence: false,
          alarmHour: alarm.hour, alarmMinute: alarm.minute, alarmEnabled: alarm.enabled, alarmSound: alarm.sound,
        });
      }
    };
    app.striking.config = { mode: 'silence', nightSilence: false };
    run(1);
    const rest = wiring.alarmDrum;

    alarm.enabled = true;
    engine.setTime(momentBefore('alarm', now, alarm, app.ownerCity.timeZone));
    wiring.settle(rest);
    run(8);
    expect(struck).toBeGreaterThan(5);
    expect(wiring.alarmDrum).toBeGreaterThan(rest + 2);

    engine.setTime(now);
    wiring.settle(rest);
    struck = 0;
    run(3);
    expect(wiring.alarmDrum).toBeCloseTo(rest, 9);
    expect(struck).toBe(0);
  });
});
