// 핸드 웍스 검증 — 물림 거리·층, 구동 축의 자리, 관의 각이 어느 시각·도시·크로노 상태에서도 눈금식과 같은지 확인하는 테스트
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { createAppState } from '../src/appState';
import { WORLD_CITIES } from '../src/core/cities';
import { SecondZone } from '../src/core/secondZone';
import type { AlarmSound, SonnerieMode } from '../src/core/striking';
import { zonedParts } from '../src/core/timezone';
import { handTargets } from '../src/dials/dialBindings';
import { handPipe } from '../src/dials/dialLayout';
import { DISPLAY_DISCS, markInWindow } from '../src/dials/displayDiscs';
import { HAND_MODULE, HAND_WHEEL_THICKNESS, SLEEVE_RADIUS, midZ } from '../src/geometry/handWheel';
import { BRIDGE_FACES } from '../src/movement/modules/hardware';
import { HAND_SHAFTS, PIPES, SEATS, TRAINS, type PipeKey } from '../src/movement/modules/handWorks';

const TWO_PI = Math.PI * 2;
const movement = createMovement(createMaterials());
const kinematics = new MovementKinematics(movement);
const app = createAppState();
let elapsed = 0;
/** 소네리 모드·야간 침묵·알람 스위치·알람음·태엽 비율. 태엽 비율은 배럴이 돈 각이 되어 차동으로 들어간다. */
const lever = { mode: 'grande' as SonnerieMode, night: true, alarm: false, sound: 'plain' as AlarmSound, striking: 0.6, alarmWind: 0.5 };

/** 지금 앱 상태로 기구를 몇 번 갱신해 레버와 클러치까지 자리를 잡힌다. */
function settle(steps = 12): void {
  for (let i = 0; i < steps; i++) {
    elapsed += 0.05;
    kinematics.update({
      trainMs: app.engine.trainMs, setMs: app.engine.setMs, running: true, movementWind: app.engine.movementReserve, strikingWind: lever.striking, alarmWind: lever.alarmWind,
      wound: app.engine.wound, chronograph: app.chrono, elapsedSeconds: elapsed, dtSeconds: 0.05,
      displayTimeZone: app.ownerCity.timeZone, secondZoneMs: app.secondZone.offsetMs, cityTurn: app.secondZone.cityTurn, crownPosition: 'winding', sonnerieMode: lever.mode,
      nightSilence: lever.night,
      alarmHour: app.alarm.hour, alarmMinute: app.alarm.minute, alarmEnabled: lever.alarm, alarmSound: lever.sound,
    });
  }
}

/** 기어 열이 낸 각이 눈금식과 0.01° 넘게 다른 바늘·디스크. */
function mismatches(label: string): string[] {
  const now = app.engine.now;
  // 이스케이프먼트가 기어를 0.2초씩 끊어 보내므로, 제2시간대의 분은 시계 분침이 벽시계보다 늦은 만큼 늦춰 견준다.
  const own = zonedParts(now, app.ownerCity.timeZone);
  const ms = now.getMilliseconds() / 1000;
  const late = (own.minute * 60 + own.second + ms + (kinematics.regulatorHands.minuteRad / TWO_PI) * 3600) % 3600;
  const target = handTargets({
    hands: kinematics.regulatorHands, chrono: kinematics.chronoReadout, astro: kinematics.astroReadout, hebrew: kinematics.hebrewReadout,
    calendar: kinematics.calendarReadout, alarmSettingRad: kinematics.alarmSettingRad,
    utcHours: (now.getTime() % 86400000) / 3600000, equationMinutes: kinematics.equationMinutes,
    secondZoneHours: ((now.getTime() + app.secondZone.offsetMs) % 86400000) / 3600000 - late / 3600, cityTurn: app.secondZone.cityTurn,
    powerReserve: kinematics.powerReserveReadout, sonnerieMode: lever.mode, nightSilence: lever.night, alarmEnabled: lever.alarm,
    alarmSound: lever.sound, chronoPresses: app.chrono.presses.crown,
  });
  const driven = kinematics.drivenHands;
  return (Object.keys(target) as PipeKey[]).flatMap((key) => {
    const gap = Math.abs(driven[key] - target[key]) % TWO_PI;
    const deg = (Math.min(gap, TWO_PI - gap) * 180) / Math.PI;
    return deg > 0.01 ? [`${label} ${key}: ${deg.toFixed(3)}°`] : [];
  });
}

describe('기어 열의 물림', () => {
  const runs = TRAINS.flatMap((t) => t.runs);

  it('이웃한 두 휠은 같은 층에서 피치 반지름의 합(안쪽 이의 링에서는 차)만큼 떨어져 물린다', () => {
    const bad: string[] = [];
    for (const run of runs) {
      let prev = { x: run.from.x, y: run.from.y, wheel: run.from.wheel, inner: run.from.innerGap !== undefined };
      const mesh = (x: number, y: number, wheel: readonly [number, number], label: string): void => {
        const gap = Math.hypot(x - prev.x, y - prev.y) - ((prev.wheel[0] + (prev.inner ? -1 : 1) * wheel[0]) * HAND_MODULE) / 2;
        if (Math.abs(gap) > 0.003) bad.push(`${label} 축간거리 ${gap.toFixed(4)}`);
        if (wheel[1] !== prev.wheel[1]) bad.push(`${label} 층 ${prev.wheel[1]} → ${wheel[1]}`);
      };
      run.idlers.forEach((a, i) => {
        mesh(a.x, a.y, a.wheels[0], `${run.key}/${i + 1}`);
        prev = { x: a.x, y: a.y, wheel: a.wheels[1] ?? a.wheels[0], inner: false };
      });
      mesh(run.to.x, run.to.y, run.to.wheel, `${run.key}/끝`);
    }
    expect(bad).toEqual([]);
  });

  it('첫 휠은 구동 부품의 축 위에 있다', () => {
    const nodes = new Map(kinematics.graph.sorted().map((n) => [n.id, n as { object?: THREE.Object3D }]));
    movement.group.updateMatrixWorld(true);
    const bad: string[] = [];
    let seen = 0;
    for (const run of runs) {
      const object = nodes.get(run.driver)?.object;
      if (!object) continue;
      seen += 1;
      const p = object.getWorldPosition(new THREE.Vector3());
      const off = Math.hypot(p.x - run.from.x, p.y - run.from.y);
      if (off > 0.006) bad.push(`${run.key} ← ${run.driver}: ${off.toFixed(3)}`);
    }
    expect(bad).toEqual([]);
    expect(seen).toBeGreaterThan(20);
  });

  it('바늘·디스크 46개의 관이 모두 배럴이나 사람이 맞춘 부품(도시 스타·알람 세팅·온오프 레버·소네리와 알람음 셀렉터·크로노 랙과 컬럼 휠)까지 거슬러 올라간다', () => {
    const nodes = new Map(kinematics.graph.sorted().map((n) => [n.id, n]));
    const pipes = [...nodes.keys()].filter((id) => id.startsWith('handPipe:'));
    expect(pipes).toHaveLength(46);
    for (const id of pipes) {
      const chain: string[] = [];
      for (let at: string | undefined = id; at !== undefined; at = nodes.get(at)?.inputs[0]) chain.push(at);
      expect(chain.length, id).toBeGreaterThan(1);
    }
  });
});

describe('도는 부품이 쓸고 지나는 자리', () => {
  /** 한 바퀴를 다 돌지 않는 부품(레버·랙·점퍼·해머)의 노드. 이들의 자리는 자세별 간섭 감사가 본다. */
  const SWINGS = /HebrewIndex|Lever|Follower|Jumper|Rack|Hammer|Pallet|Spring|Slide|Value|Weight|Anchor|Hook|Trigger|AllOrNothing/;
  /** 크로노그래프의 레버·스프링. 이들이 오가는 자리는 motionSweepChrono가 훑는다. */
  const CHRONO_SWINGS = /^chrono(ClutchCarrier|Brake|Clamp\w+|CrownLever|SplitLever|StartHook|SplitPawl|ResetPawl|Isolator|ResetHammer|MainRack|SplitRack|SplitRoller|\w+Jumper|\w+Spring)$/;

  /** 무브먼트 중심을 몇 도만 도는 선택 링과 케이스 손잡이. 이들이 오가는 자리는 motionSweepSelectors가 훑는다. */
  const SELECTORS = /^(son(Silence|Strike)|alarmSound)(Ring|Knob)$/;

  /** 다각형이 축 (0,0)에서 떨어진 거리의 최솟값과 최댓값. */
  function radii(poly: ReadonlyArray<readonly [number, number]>): [number, number] {
    let min = Infinity;
    let max = 0;
    let inside = 0;
    poly.forEach(([x0, y0], i) => {
      const [x1, y1] = poly[(i + 1) % poly.length];
      const [dx, dy] = [x1 - x0, y1 - y0];
      const len = dx * dx + dy * dy;
      const u = len > 0 ? Math.min(1, Math.max(0, -(x0 * dx + y0 * dy) / len)) : 0;
      min = Math.min(min, Math.hypot(x0 + u * dx, y0 + u * dy));
      max = Math.max(max, Math.hypot(x0, y0));
      inside += Math.sign(x0 * y1 - x1 * y0);
    });
    return [Math.abs(inside) === poly.length ? 0 : min, max];
  }

  /** 삼각형을 z0~z1 층으로 자른다. */
  function clip(tri: THREE.Vector3[], z0: number, z1: number): Array<[number, number]> {
    let poly = tri;
    for (const [z, keep] of [[z0, 1], [z1, -1]] as const) {
      const next: THREE.Vector3[] = [];
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length];
        const [da, db] = [(a.z - z) * keep, (b.z - z) * keep];
        if (da >= 0) next.push(a);
        if (da * db < 0) next.push(a.clone().lerp(b, da / (da - db)));
      });
      poly = next;
    }
    return poly.map((p) => [p.x, p.y]);
  }

  it('살·핑거·이빨이 한 바퀴 도는 동안 핸드 웍스의 축과 휠을 치지 않는다', () => {
    // 핸드 웍스의 몸체: 축과 휠마다 자리·반지름·높이. 구동 부품에 이미 있는 휠(bore 없음)과의 물림, 핸드 웍스의 휠에서 힘을 받는 부품과의 물림은 뺀다.
    const bodies: Array<{ label: string; node?: string; x: number; y: number; r: number; z0: number; z1: number; mate?: { x: number; y: number } }> = [];
    for (const run of TRAINS.flatMap((t) => t.runs)) {
      const disc = (label: string, x: number, y: number, [teeth, z]: readonly [number, number], mate?: { x: number; y: number }): void => {
        bodies.push({ label, node: `hand:${label.replace('/', ':')}`, x, y, r: HAND_MODULE * (teeth / 2 + 1), z0: z, z1: z + HAND_WHEEL_THICKNESS + 0.03, mate });
      };
      run.idlers.forEach((a, i) => {
        const label = `${run.key}/${i + 1}`;
        const { face, dir } = SEATS[a.seat];
        const zs = a.wheels.map(([, z]) => z);
        const [z0, z1] = dir > 0 ? [face + 0.01, Math.max(...zs) + 0.27] : [Math.min(...zs) - 0.1, face - 0.01];
        bodies.push({ label: `${label} 축`, x: a.x, y: a.y, r: a.bare ? 0.53 : 0.6, z0, z1 });
        for (const wheel of a.wheels) disc(label, a.x, a.y, wheel, i === 0 && run.from.bore === undefined ? run.from : undefined);
      });
      disc(`${run.key}/끝`, run.to.x, run.to.y, run.to.wheel);
    }
    for (const [key, { x, y, foot, hung }] of Object.entries(HAND_SHAFTS as Record<string, { x: number; y: number; foot?: keyof typeof BRIDGE_FACES; hung?: true }>)) {
      const rear = ['weekday', 'date', 'month', 'week'].includes(key);
      // 매달린 축은 제 피니언 바로 밑에서 끝난다.
      const end = hung && TRAINS.flatMap((t) => t.runs).find((r) => r.to.x === x && r.to.y === y)!.to.wheel[1] - 0.02;
      bodies.push({ label: `관통축 ${key}`, x, y, r: 0.35, z0: end || (foot ? BRIDGE_FACES[foot][0] : rear ? -16 : -14), z1: rear ? 14 : 16 });
    }

    movement.group.updateMatrixWorld(true);
    const bad = new Set<string>();
    let rotors = 0;
    for (const node of kinematics.graph.sorted()) {
      const { object } = node as { object?: THREE.Object3D };
      if (!object || node.id.startsWith('hand') || SWINGS.test(node.constructor.name) || CHRONO_SWINGS.test(node.id) || SELECTORS.test(node.id)) continue;
      rotors += 1;
      const axis = object.getWorldPosition(new THREE.Vector3());
      const near = bodies.map((b) => ({ ...b, d: Math.hypot(b.x - axis.x, b.y - axis.y) })).filter((b) => b.d > 0.01 && !(b.node && node.inputs.includes(b.node)));
      object.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const pos = o.geometry.getAttribute('position');
        const index = o.geometry.getIndex();
        const v = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).sub(new THREE.Vector3(axis.x, axis.y, 0)));
        let [reach, lo, hi] = [0, Infinity, -Infinity];
        for (const p of v) { reach = Math.max(reach, Math.hypot(p.x, p.y)); lo = Math.min(lo, p.z); hi = Math.max(hi, p.z); }
        for (const b of near) {
          if (b.d - b.r > reach || b.z0 > hi || b.z1 < lo || (b.mate && Math.hypot(b.mate.x - axis.x, b.mate.y - axis.y) < 0.01)) continue;
          const count = index ? index.count : pos.count;
          for (let i = 0; i < count; i += 3) {
            const tri = [0, 1, 2].map((k) => v[index ? index.getX(i + k) : i + k]);
            if (Math.max(tri[0].z, tri[1].z, tri[2].z) < b.z0 || Math.min(tri[0].z, tri[1].z, tri[2].z) > b.z1) continue;
            const poly = clip(tri, b.z0, b.z1);
            if (poly.length < 2) continue;
            const [min, max] = radii(poly);
            if (min < b.d + b.r && max > b.d - b.r) { bad.add(`${b.label} | ${node.id}`); break; }
          }
        }
      });
    }
    expect(rotors).toBeGreaterThan(80);
    expect([...bad]).toEqual([]);
  });

  it('핸드 웍스의 휠은 어느 각에 서 있어도 다른 열의 휠·축·관을 치지 않는다(살 사이로 지나는 축도 없다)', () => {
    interface Body { label: string; x: number; y: number; r: number; z0: number; z1: number; teeth?: number }
    const wheels: Body[] = [];
    const axes: Body[] = [];
    const wheel = (label: string, { x, y }: { x: number; y: number }, [teeth, slot]: readonly [number, number], dir: 1 | -1): void => {
      const z = midZ(slot, dir);
      wheels.push({ label, x, y, r: HAND_MODULE * (teeth / 2 + 1), z0: z - HAND_WHEEL_THICKNESS / 2, z1: z + HAND_WHEEL_THICKNESS / 2, teeth });
    };
    for (const run of TRAINS.flatMap((t) => t.runs)) {
      const dirs = run.idlers.map((a) => SEATS[a.seat].dir);
      if (run.from.bore !== undefined) wheel(`${run.key}/0`, run.from, run.from.wheel, dirs[0] ?? 1);
      wheel(`${run.key}/끝`, run.to, run.to.wheel, dirs.at(-1) ?? 1);
      run.idlers.forEach((a, i) => {
        const { face, dir } = SEATS[a.seat];
        for (const w of a.wheels) wheel(`${run.key}/${i + 1}`, a, w, dir);
        const far = Math.max(...a.wheels.map(([, z]) => dir * midZ(z, dir))) + HAND_WHEEL_THICKNESS / 2 + 0.1;
        const [z0, z1] = [face, dir * far].sort((p, q) => p - q);
        axes.push({ label: `${run.key}/${i + 1} 축`, x: a.x, y: a.y, r: a.bare ? 0.3 : SLEEVE_RADIUS, z0, z1 });
      });
    }
    for (const [key, p] of Object.entries(PIPES)) {
      // 관은 제 휠에서 다이얼까지, 그 속의 핀은 판에서 다이얼까지 뻗는다.
      const foot = TRAINS.flatMap((t) => t.runs).find((r) => r.pipe === key)?.to.wheel[1] ?? p.end;
      const face = p.dir > 0 ? SEATS.front.face : SEATS.astro.face;
      for (const [label, r, from] of [['관', handPipe(p.level).outer, foot], ['핀', 0.3, face]] as const) {
        axes.push({ label: `${label} ${key}`, x: p.x, y: p.y, r, z0: Math.min(from, p.end), z1: Math.max(from, p.end) });
      }
    }
    const bad = new Set<string>();
    wheels.forEach((a, i) => {
      for (const b of [...wheels.slice(i + 1), ...axes]) {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 1e-3 || a.z0 > b.z1 - 1e-3 || a.z1 < b.z0 + 1e-3) continue;
        const pitch = b.teeth === undefined ? 0 : (HAND_MODULE * (a.teeth! + b.teeth)) / 2;
        if (d < a.r + b.r && Math.abs(d - pitch) > 0.01) bad.add(`${a.label} | ${b.label}: ${(a.r + b.r - d).toFixed(2)}`);
      }
    });
    expect([...bad]).toEqual([]);
  });
});

describe('바늘의 각은 눈금식과 같다', () => {
  const TIMES = [
    '2020-02-29T23:59:30.000Z', '2026-12-14T03:17:42.250Z', '2027-03-30T13:48:13.400Z', '2028-10-01T05:00:00.000Z', '2031-07-09T18:33:07.700Z',
  ];

  it('시각과 오너 도시를 어떻게 바꿔도 46개 모두 0.01° 안에서 맞는다', () => {
    const bad: string[] = [];
    app.alarm.hour = 5;
    app.alarm.minute = 37;
    for (const name of ['Seoul', 'New York', 'Dhaka', 'Sydney']) {
      const city = WORLD_CITIES.find((c) => c.name === name)!;
      app.secondZone = new SecondZone(app.ownerCity, new Date(TIMES[0]));
      app.ownerCity = city;
      kinematics.setOwnerCity(city);
      for (const t of TIMES) {
        app.engine.setTime(new Date(t));
        settle();
        bad.push(...mismatches(`${city.name} ${t}`));
      }
    }
    expect(bad).toEqual([]);
  });

  it('태엽이 얼마나 남았든, 케이스의 셀렉터 넷을 어디에 두든 맞는다', () => {
    const bad: string[] = [];
    for (const [mode, night, alarm, sound, striking, alarmWind] of [
      ['silence', true, true, 'plain', 1, 0], ['petite', false, false, 'carillon', 0, 1], ['grande', true, true, 'carillon', 0.33, 0.71],
    ] as const) {
      Object.assign(lever, { mode, night, alarm, sound, striking, alarmWind });
      settle(24);
      expect(kinematics.powerReserveReadout.striking).toBeCloseTo(striking, 9);
      expect(kinematics.powerReserveReadout.alarm).toBeCloseTo(alarmWind, 9);
      bad.push(...mismatches(`${mode} ${striking}·${alarmWind}`));
    }
    expect(bad).toEqual([]);
  });

  it('크로노가 돌고, 갈리고, 멈추고, 돌아가는 동안에도 맞는다', () => {
    const bad: string[] = [];
    const chrono = app.chrono;
    const { rings: [ring] } = DISPLAY_DISCS.find((d) => d.key === 'chronoState')!;
    /** 눈금식과 견주고, 상태 디스크의 창에 온 글자가 지금 상태인지 본다. */
    const look = (label: string, state: string): void => {
      settle();
      bad.push(...mismatches(label));
      const { mark, off } = markInWindow(ring, kinematics.drivenHands.chronoState);
      expect(off, label).toBeLessThan(0.01);
      expect(mark.text, label).toMatchObject({ ko: state });
    };
    look('0점', '대기');
    chrono.press();
    chrono.tick(1897.3);
    look('작동', '작동');
    chrono.split();
    chrono.tick(47.9);
    look('스플릿', '작동');
    chrono.tick(8 * 3600 + 11);
    chrono.press();
    look('정지', '정지');
    chrono.press();
    look('스플릿을 세운 채 귀령', '대기');
    chrono.split();
    look('스플릿 해제', '대기');
    expect(bad).toEqual([]);
  });
});
