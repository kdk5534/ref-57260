// Q7 다이얼·바늘 — 표시 58개 전수 생존·기존 각도식 불변·눈금 정합·바늘 스윕 간섭·솔리드 무결성을 고정하는 테스트
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { setPartDetail } from '../src/geometry/flatPart';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { valueToAngleDeg } from '../src/geometry/hands';
import { createAppState } from '../src/appState';
import { WORLD_CITIES, cityTime } from '../src/core/cities';
import { initialChronoReadout, type ChronoReadout } from '../src/movement/modules/chronograph';
import { initialAstroReadout, type AstroReadout } from '../src/movement/modules/astro';
import { initialHebrewReadout, type HebrewReadout } from '../src/movement/modules/hebrewCalendar';
import { dayStateOf, initialCalendarReadout, type CalendarReadout } from '../src/movement/modules/perpetualCalendar';
import type { PowerReserveReadout } from '../src/movement/modules/powerReserve';
import { benchCenterArbor, type RegulatorAngles } from '../src/movement/modules/motionWorks';
import { EQUATION_RANGE_MIN } from '../src/movement/modules/equation';
import {
  DISPLAY_INVENTORY, DIAL_LAYOUTS, DIAL_TOP, HAND_CEILING, SAPPHIRE_INNER_Z, DIAL_Z, CHAPTER_RING, RETRO_SCALE,
  BACK_RINGS, FRONT_POCKETS, ROMAN_APPLIQUE, WORLD_ROSE, SUBDIAL_DEPTH, MOON_DISC, DIAL_THICKNESS, type DialSide,
} from '../src/dials/dialLayout';
import { buildDialStructures, type DialStructures } from '../src/dials/dialStructure';
import { createMoonDisc } from '../src/geometry/dialParts';
import { MOON_DISC_BORE } from '../src/movement/modules/handWorks';
import { MechanismGraph } from '../src/movement/graph';
import {
  registerAstroWorks, astroDriveMs, readAstro, ASTRO_ANCHOR_MS,
} from '../src/movement/modules/astro';
import { DEFAULT_OWNER_CITY } from '../src/core/cities';
import { SYNODIC_MONTH } from '../src/core/astronomy';
import {
  applyFrontHands, applyBackHands, frontLiveContent, backLiveContent, alarmHours12, handTargets, solarRaDec, starProject,
  SONNERIE_MODE_DEG, type DrivenHands,
} from '../src/dials/dialBindings';

import { DISPLAY_DISCS, markInWindow, ringCenter, type DisplayDisc } from '../src/dials/displayDiscs';
import { handPipe } from '../src/dials/dialLayout';
import { pivotHoleRadius, underSeats, windowLoop } from '../src/geometry/dialParts';
import type { SonnerieMode } from '../src/core/striking';

const D2R = Math.PI / 180;
/** 표시 key가 찍힌 디스크와 그 고리. */
const discRing = (key: string): { disc: DisplayDisc; ring: DisplayDisc['rings'][number] } | undefined => (
  DISPLAY_DISCS.flatMap((disc) => disc.rings.map((ring) => ({ disc, ring }))).find((x) => x.ring.key === key));

// ── 솔리드 검사(다른 형상 테스트와 같은 규칙) ──
function triangles(geo: THREE.BufferGeometry): THREE.Vector3[][] {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex()!;
  const out: THREE.Vector3[][] = [];
  for (let t = 0; t < index.count; t += 3) {
    out.push([0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, index.getX(t + k))));
  }
  return out;
}

function boundaryEdgeCount(geo: THREE.BufferGeometry): number {
  const q = (v: number): number => Math.round(v / 1e-4);
  const key = (p: THREE.Vector3): string => `${q(p.x)},${q(p.y)},${q(p.z)}`;
  const counts = new Map<string, number>();
  for (const tri of triangles(geo)) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const ka = key(tri[a]);
      const kb = key(tri[b]);
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  let boundary = 0;
  for (const c of counts.values()) if (c === 1) boundary += 1;
  return boundary;
}

function signedVolume(geo: THREE.BufferGeometry): number {
  let v = 0;
  for (const [a, b, c] of triangles(geo)) v += a.dot(b.clone().cross(c)) / 6;
  return v;
}

function flippedNormalCount(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const index = geo.getIndex()!;
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  const face = new THREE.Vector3();
  let flipped = 0;
  for (let t = 0; t < index.count; t += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, index.getX(t + k));
    face.copy(p[1]).sub(p[0]).cross(p[2].clone().sub(p[0]));
    const longest = Math.max(p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0]));
    if (face.length() < 1e-5 * longest * longest) continue;
    for (let k = 0; k < 3; k++) {
      n.fromBufferAttribute(nor, index.getX(t + k));
      if (n.dot(face) <= 0) flipped += 1;
    }
  }
  return flipped;
}

function solidDefects(geo: THREE.BufferGeometry): string {
  const boundary = boundaryEdgeCount(geo);
  const flipped = flippedNormalCount(geo);
  const volume = signedVolume(geo);
  return boundary > 0 || flipped > 0 || !(volume > 0)
    ? `경계 간선 ${boundary}, 뒤집힌 법선 ${flipped}, 부피 ${volume.toFixed(4)}`
    : '';
}

// ── 입력 묶음 ──
interface Inputs {
  app: ReturnType<typeof createAppState>;
  hands: RegulatorAngles;
  chrono: ChronoReadout;
  astro: AstroReadout;
  hebrew: HebrewReadout;
  calendar: CalendarReadout;
  powerReserve: PowerReserveReadout;
  alarmSettingRad: number;
  equationMinutes: number;
}

function baseInputs(): Inputs {
  const app = createAppState();
  app.engine.setTime(new Date('2026-12-14T03:17:42.250Z'));
  return {
    app,
    hands: { hourRad: -1.1, minuteRad: -2.3, secondRad: -4.4 },
    chrono: { ...initialChronoReadout(), minuteRad: -0.4, hourRad: -0.9 },
    astro: { ...initialAstroReadout(), moonAgeDays: 12.3, siderealDiscRad: -1.7, siderealMinuteRad: -4.1, sunriseHours: 7.6, sunsetHours: 17.3, dayLengthHours: 9.7 },
    hebrew: { ...initialHebrewReadout(), day: 23, goldenNumber: 12, kippurDay: 41 },
    calendar: { ...initialCalendarReadout(), day: 14, daysInMonth: 31, month: 12, dayOfWeek: 1, isoWeek: 51, year: 2026, leapCycleYear: 3 },
    powerReserve: { movement: 0.8, striking: 0.6, alarm: 0.4 },
    alarmSettingRad: -2.2,
    equationMinutes: 4.6,
  };
}

/** 기어 열이 눈금식대로 바늘을 세운 상태. 실제 기어 열이 이 각을 내는지는 tests/handWorks.test.ts가 본다. */
function driven(inp: Inputs): Inputs & { driven: DrivenHands } {
  const now = inp.app.engine.now;
  const sec = cityTime(inp.app.secondCity, now);
  return {
    ...inp, driven: handTargets({
      ...inp, sonnerieMode: inp.app.striking.config.mode, nightSilence: inp.app.striking.config.nightSilence,
      alarmEnabled: inp.app.alarm.enabled, alarmSound: inp.app.alarm.sound,
      utcHours: now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600, secondZoneHours: sec.hour + sec.minute / 60,
    }),
  };
}

/** 창에 온 디스크의 글자. 글자가 창 가운데에서 어긋나 있으면 실패한다. 값이 하나뿐인 디스크는 글자가 창을 벗어나 있으면 빈 창이다. */
function textIn(s: DialStructures['front'], key: string): string {
  const { disc, ring } = discRing(key)!;
  const { mark, off } = markInWindow(ring, s.discs[disc.key].mesh.rotation.z);
  if (ring.marks.length === 1 && off > 45) return '';
  // 낮밤 디스크는 멈추지 않고 돈다.
  if (disc.nightHalf === undefined) expect(off, key).toBeLessThan(0.01);
  return typeof mark.text === 'string' ? mark.text : mark.text.en;
}

/** 디스크의 눈금에서 같은 축의 일몰 바늘이 가리키는 시간(h). */
const underSunsetHand = (s: DialStructures['back']): number => (
  (((s.discs.dayLength.mesh.rotation.z - s.hands.sunset.mesh.rotation.z) / (15 * D2R)) % 24 + 24) % 24);

/** 표시마다 관찰되는 값(바늘 각도·디스크 자세·값 글자)을 문자열로 뜬다. */
function snapshot(d: DialStructures, inp: Inputs): Map<string, string> {
  applyFrontHands(d.front, driven(inp));
  applyBackHands(d.back, driven(inp));
  const out = new Map<string, string>();
  for (const s of [d.front, d.back]) {
    for (const [k, h] of Object.entries(s.hands)) out.set(`${s.side}:hand:${k}`, h.mesh.rotation.z.toFixed(6));
  }
  out.set('front:disc:worldTimeDisc', d.front.worldDisc!.rotation.z.toFixed(6));
  out.set('back:disc:starChartDisc', d.back.starDisc!.rotation.z.toFixed(6));
  out.set('back:disc:starChartSun', `${d.back.sunMarker!.position.x.toFixed(5)},${d.back.sunMarker!.position.y.toFixed(5)}`);
  for (const disc of DISPLAY_DISCS) {
    for (const ring of disc.rings) out.set(`${disc.side}:disc:${ring.key}`, `${textIn(d[disc.side], ring.key)}`);
    for (const band of disc.scale?.bands ?? []) out.set(`${disc.side}:disc:${band.key}`, band.text(underSunsetHand(d.back)));
  }
  for (const [k, v] of Object.entries(frontLiveContent(inp, 'ko'))) out.set(`front:live:${k}`, v.join('|'));
  for (const [k, v] of Object.entries(backLiveContent(inp, 'ko'))) out.set(`back:live:${k}`, v.join('|'));
  return out;
}

const mats = createMaterials();
const movement = createMovement(mats);
const dials = movement.dials;

describe('표시 58개 전수', () => {
  it('번호 1~58이 빠짐없이 한 번씩 있고, 모양에 맞는 부품·창·인쇄 자리가 새 배치에 있다', () => {
    expect(DISPLAY_INVENTORY.map((e) => e.no).sort((a, b) => a - b)).toEqual(Array.from({ length: 58 }, (_, i) => i + 1));
    const discs: Record<string, THREE.Object3D | undefined> = {
      worldTimeDisc: dials.front.worldDisc, starChartDisc: dials.back.starDisc, starChartSun: dials.back.sunMarker,
      crownPositionIndicator: movement.caseExterior.indicator,
    };
    const staticPrints = new Set(['zodiacRing', 'tourbillonRing', 'alarmLabel']);
    for (const e of DISPLAY_INVENTORY) {
      const s = dials[e.side];
      const where = `#${e.no} ${e.nameKo}`;
      if (e.form === 'hand') {
        expect(s.hands[e.key], where).toBeDefined();
        expect(movement.parts.some((p) => p.object === s.hands[e.key].pivot), where).toBe(true);
      } else if (e.form === 'disc') {
        const found = discRing(e.key);
        const scaled = DISPLAY_DISCS.find((disc) => disc.scale?.bands.some((band) => band.key === e.key));
        expect(discs[e.key] ?? (found && s.discs[found.disc.key].mesh) ?? (scaled && s.discs[scaled.key].mesh), where).toBeDefined();
      } else if (!staticPrints.has(e.key)) {
        expect(s.liveAtlas.cells.some((c) => c.region.key === e.key), where).toBe(true);
      }
    }
  });

  it('바늘은 앞 19개·뒤 12개이고 전부 표시 번호에 묶인다', () => {
    expect(Object.keys(dials.front.hands)).toHaveLength(19);
    expect(Object.keys(dials.back.hands)).toHaveLength(12);
    for (const side of ['front', 'back'] as DialSide[]) {
      for (const h of DIAL_LAYOUTS[side].hands) {
        expect(DISPLAY_INVENTORY.some((e) => e.side === side && e.form === 'hand' && e.key === h.key && e.no === h.display), h.key).toBe(true);
      }
    }
  });

  // 표시 번호마다 값 출처를 바꾸면 그 표시(바늘·디스크·값 글자)가 바뀌어야 한다 — 바인딩이 살아 있다.
  const perturb: Record<number, (i: Inputs) => void> = {
    1: (i) => { i.hands.hourRad += 0.3; },
    2: (i) => { i.hands.minuteRad += 0.3; },
    3: (i) => { i.hands.secondRad += 0.3; },
    4: (i) => { i.app.secondCity = WORLD_CITIES.find((c) => c.name === 'London')!; },
    5: (i) => { i.app.engine.setTime(new Date(i.app.engine.now.getTime() + 7 * 60000)); },
    6: (i) => { i.app.engine.setTime(new Date(i.app.engine.now.getTime() + 12 * 3600000)); },
    7: (i) => { i.app.engine.setTime(new Date(i.app.engine.now.getTime() + 3600000)); },
    8: (i) => { i.hebrew.day += 1; },
    9: (i) => { i.hebrew.monthStep += 1; },
    10: (i) => { i.hebrew.goldenNumber += 1; },
    11: (i) => { i.hebrew.monthLength = i.hebrew.monthLength === 30 ? 29 : 30; },
    12: (i) => { i.hebrew.monthsInYear = i.hebrew.monthsInYear === 13 ? 12 : 13; },
    13: (i) => { i.hebrew.isLeapYear = !i.hebrew.isLeapYear; i.hebrew.monthsInYear = i.hebrew.isLeapYear ? 13 : 12; },
    14: (i) => { i.hebrew.goldenNumber += 1; },
    15: (i) => { i.hebrew.kippurDay -= 10; },
    16: (i) => { i.chrono.minuteRad += 0.2; },
    17: (i) => { i.chrono.hourRad += 0.2; },
    18: (i) => { i.chrono.secondRad -= 0.2; },
    19: (i) => { i.chrono.splitRad -= 0.2; },
    20: (i) => { i.app.chrono.press(); },
    21: (i) => { i.app.chrono.press(); },
    22: (i) => { i.app.chrono.press(); i.app.chrono.split(); },
    23: (i) => { i.app.chrono.press(); },
    24: (i) => { i.alarmSettingRad -= 0.6; },
    25: (i) => { i.alarmSettingRad -= 0.05; },
    26: (i) => { i.powerReserve.alarm = 0.9; },
    27: (i) => { i.app.alarm.enabled = !i.app.alarm.enabled; },
    28: (i) => { i.app.alarm.sound = i.app.alarm.sound === 'carillon' ? 'plain' : 'carillon'; },
    30: (i) => { i.powerReserve.alarm = 0; },
    31: (i) => { i.app.striking.config.mode = 'petite'; },
    32: (i) => { i.powerReserve.striking = 0.1; },
    33: (i) => { i.app.striking.config.mode = 'silence'; },
    34: (i) => { i.app.striking.config.nightSilence = !i.app.striking.config.nightSilence; },
    35: (i) => { i.powerReserve.movement = 0.2; },
    37: (i) => { i.astro.moonAgeDays += 3; },
    38: (i) => { i.astro.siderealDiscRad += 0.3; },
    39: (i) => { i.astro.siderealDiscRad += 0.3; },
    40: (i) => { i.astro.siderealMinuteRad += 0.3; },
    41: (i) => { i.equationMinutes -= 3; },
    42: (i) => { i.astro.sunriseHours += 0.5; },
    43: (i) => { i.astro.sunsetHours += 0.5; },
    44: (i) => { i.astro.sunsetHours += 0.5; },
    45: (i) => { i.astro.sunriseHours += 0.5; },
    46: (i) => { i.calendar.day += 1; },
    47: (i) => { i.calendar.dayOfWeek += 1; },
    48: (i) => { i.calendar.month -= 1; },
    49: (i) => { i.calendar.year += 1; },
    50: (i) => { i.calendar.isoWeek -= 1; },
    51: (i) => { i.calendar.dayOfWeek += 1; },
    52: (i) => { i.astro.yearPhase += 0.1; },
    53: (i) => { i.astro.yearPhase += 0.25; },
    55: (i) => { i.astro.solarLongitudeDeg += 30; },
    56: (i) => { i.calendar.year += 1; },
    58: (i) => { i.calendar.dayOfWeek += 1; },
  };
  // 29(알람 라벨)·54(황도 경계 눈금)·57(투르비용 60초 링)은 값이 바뀌지 않는 고정 인쇄다. 36(크라운 위치)은 키리스 웍스가 케이스 창의
  // 표시판을 옮기므로 tests/keylessLayout.test.ts가 본다.
  const FIXED = new Set([29, 36, 54, 57]);

  it('값 출처를 바꾸면 그 표시가 바뀐다', () => {
    const d = buildDialStructures(mats);
    const dead: string[] = [];
    for (const e of DISPLAY_INVENTORY) {
      if (FIXED.has(e.no)) continue;
      const kind = e.form === 'hand' ? 'hand' : e.form === 'disc' ? 'disc' : 'live';
      const id = `${e.side}:${kind}:${e.key}`;
      const a = baseInputs();
      const before = snapshot(d, a).get(id);
      const b = baseInputs();
      perturb[e.no](b);
      const after = snapshot(d, b).get(id);
      if (before === undefined || before === after) dead.push(`#${e.no} ${e.nameKo} (${id})`);
    }
    expect(dead).toEqual([]);
  });

  it('영어 다이얼의 값 글자에는 한국어가 없다', () => {
    for (const running of [false, true]) {
      const i = baseInputs();
      if (running) i.app.chrono.press();
      const live = { ...frontLiveContent(i, 'en'), ...backLiveContent(i, 'en') };
      expect(Object.entries(live).filter(([, lines]) => /[가-힣]/.test(lines.join('')))).toEqual([]);
    }
  });
});

describe('바인딩 — 기존 각도식 불변', () => {
  const d = buildDialStructures(mats);
  const i = baseInputs();
  applyFrontHands(d.front, driven(i));
  applyBackHands(d.back, driven(i));
  const rz = (deg: number): number => -deg * D2R;
  const f = d.front.hands;
  const b = d.back.hands;
  const now = i.app.engine.now;

  it('앞면: 시·분·초·크로노 4·알람 2·소네리·세계시 디스크', () => {
    expect(f.hour.mesh.rotation.z).toBe(i.hands.hourRad);
    expect(f.minute.mesh.rotation.z).toBe(i.hands.minuteRad);
    expect(f.seconds.mesh.rotation.z).toBe(i.hands.secondRad);
    expect(f.chronoMinute.mesh.rotation.z).toBe(i.chrono.minuteRad);
    expect(f.chronoHour.mesh.rotation.z).toBe(i.chrono.hourRad);
    expect(f.chronoSeconds.mesh.rotation.z).toBe(i.chrono.secondRad);
    expect(f.splitSeconds.mesh.rotation.z).toBe(i.chrono.splitRad);
    const h12 = (((-i.alarmSettingRad / (2 * Math.PI)) * 12) % 12 + 12) % 12;
    expect(alarmHours12(i.alarmSettingRad)).toBeCloseTo(h12, 12);
    expect(f.alarmHour.mesh.rotation.z).toBeCloseTo(rz(valueToAngleDeg(h12, 0, 12, 0, 360)), 9);
    expect(f.alarmMinute.mesh.rotation.z).toBeCloseTo(rz(valueToAngleDeg((h12 * 60) % 60, 0, 60, 0, 360)), 9);
    expect(f.sonnerieMode.mesh.rotation.z).toBeCloseTo(rz(SONNERIE_MODE_DEG.grande), 9);
    const utc = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
    expect(d.front.worldDisc!.rotation.z).toBeCloseTo(rz((11 - utc) * 15), 9);
  });

  it('뒷면: 제2시간대 2·항성시 2·시간방정식·일출·일몰·역행 날짜·연간 바늘·별자리 디스크·태양', () => {
    const sec = cityTime(i.app.secondCity, now);
    expect(b.secondZoneHour.mesh.rotation.z).toBeCloseTo(rz((sec.hour + sec.minute / 60) * 30), 9);
    expect(b.secondZoneMinute.mesh.rotation.z).toBeCloseTo(rz((sec.hour + sec.minute / 60) * 360), 9);
    expect(b.siderealHour.mesh.rotation.z).toBe(i.astro.siderealDiscRad);
    expect(b.siderealMinute.mesh.rotation.z).toBe(i.astro.siderealMinuteRad);
    expect(b.equation.mesh.rotation.z).toBeCloseTo(rz(valueToAngleDeg(i.equationMinutes, -EQUATION_RANGE_MIN, EQUATION_RANGE_MIN, -60, 60)), 9);
    expect(b.sunrise.mesh.rotation.z).toBeCloseTo(rz(valueToAngleDeg(i.astro.sunriseHours, 0, 24, 0, 360)), 9);
    expect(b.sunset.mesh.rotation.z).toBeCloseTo(rz(valueToAngleDeg(i.astro.sunsetHours, 0, 24, 0, 360)), 9);
    expect(b.gregorianDate.mesh.rotation.z).toBeCloseTo(rz(valueToAngleDeg(i.calendar.day, 1, 31, 270, 450)), 9);
    expect(b.annual.mesh.rotation.z).toBeCloseTo(rz(i.astro.yearPhase * 360), 9);
    expect(d.back.starDisc!.rotation.z).toBe(i.astro.siderealDiscRad);
    const { raHours, decDeg } = solarRaDec(i.astro.solarLongitudeDeg);
    const [x, y] = starProject(raHours, decDeg);
    expect(d.back.sunMarker!.position.x).toBeCloseTo(x, 9);
    expect(d.back.sunMarker!.position.y).toBeCloseTo(y, 9);
  });
});

describe('눈금 정합 — 바늘 끝이 인쇄 눈금 위를 달린다', () => {
  const d = buildDialStructures(mats);
  /** 바늘(틀 회전 포함)의 시계 각도(0~360). */
  const clockDeg = (h: { frame: THREE.Group; mesh: THREE.Mesh }): number => {
    const deg = -(h.frame.rotation.z + h.mesh.rotation.z) / D2R;
    return ((deg % 360) + 360) % 360;
  };

  it('역행 크로노 초침은 왼쪽 225~315°, 스플릿은 오른쪽 45~135°를 달리고 끝이 스케일 위다', () => {
    for (const rack of [0, 30, 60, 90]) {
      const i = baseInputs();
      i.chrono.secondRad = -(135 + rack) * D2R;
      i.chrono.splitRad = -(315 + rack) * D2R;
      applyFrontHands(d.front, driven(i));
      expect(clockDeg(d.front.hands.chronoSeconds)).toBeCloseTo(225 + rack, 6);
      expect(clockDeg(d.front.hands.splitSeconds)).toBeCloseTo((45 + rack) % 360, 6);
    }
    for (const k of ['chronoSeconds', 'splitSeconds']) {
      const len = d.front.hands[k].spec.length;
      expect(len).toBeGreaterThan(RETRO_SCALE.inner);
      expect(len).toBeLessThan(RETRO_SCALE.outer);
    }
  });

  it('시간방정식은 투르비용 위 부채꼴(120~240°), 역행 날짜는 9시→12시→3시, 연간 바늘은 월 링에 닿는다', () => {
    for (const eq of [-EQUATION_RANGE_MIN, 0, EQUATION_RANGE_MIN]) {
      const i = baseInputs();
      i.equationMinutes = eq;
      applyBackHands(d.back, driven(i));
      expect(clockDeg(d.back.hands.equation)).toBeCloseTo(180 + (eq / EQUATION_RANGE_MIN) * 60, 6);
    }
    const eqLen = d.back.hands.equation.spec.length;
    expect(eqLen).toBeGreaterThan(BACK_RINGS.equation.inner);
    expect(eqLen).toBeLessThan(BACK_RINGS.equation.outer);
    for (const [day, deg] of [[1, 270], [31, 90]] as const) {
      const i = baseInputs();
      i.calendar.day = day;
      applyBackHands(d.back, driven(i));
      expect(clockDeg(d.back.hands.gregorianDate)).toBeCloseTo(deg, 6);
    }
    const dateLen = d.back.hands.gregorianDate.spec.length;
    expect(dateLen).toBeGreaterThan(BACK_RINGS.date.inner);
    expect(dateLen).toBeLessThan(BACK_RINGS.date.outer);
    const annual = d.back.hands.annual.spec.length;
    expect(annual).toBeGreaterThan(BACK_RINGS.month.inner);
    expect(annual).toBeLessThan(BACK_RINGS.month.outer);
  });
});

describe('바늘 스택 — 어느 각도에서도 부딪치지 않는다', () => {
  /** 바늘 하나의 점유 공간: 피벗 둘레 기둥(허브 반지름, 파이프 밑~꼭대기)과 블레이드 스윕 원판(reach, 블레이드 밑~꼭대기). */
  interface Envelope { side: DialSide; key: string; pivot: string; x: number; y: number; reach: number; hub: number; pipeBottom: number; bladeBottom: number; top: number }
  const envelopes = (s: DialStructures['front']): Envelope[] => Object.values(s.hands).map((h) => {
    h.mesh.geometry.computeBoundingBox();
    const box = h.mesh.geometry.boundingBox!;
    return {
      side: s.side, key: h.spec.key, pivot: h.spec.pivot, x: h.pivot.position.x, y: h.pivot.position.y, reach: h.reach, hub: h.stack.hubRadius,
      pipeBottom: h.pivot.position.z + box.min.z, bladeBottom: h.pivot.position.z, top: h.pivot.position.z + box.max.z,
    };
  });

  for (const s of [dials.front, dials.back]) {
    const env = envelopes(s);
    const layout = DIAL_LAYOUTS[s.side];

    it(`${s.side}: 같은 피벗의 바늘은 z 구간이 겹치지 않고, 스윕 원이 겹치는 다른 피벗 바늘끼리도 z가 갈린다`, () => {
      const clashes: string[] = [];
      for (let a = 0; a < env.length; a++) {
        for (let b = a + 1; b < env.length; b++) {
          const A = env[a];
          const B = env[b];
          const overlap = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 && b0 < a1;
          if (A.pivot === B.pivot) {
            if (overlap(A.pipeBottom, A.top, B.pipeBottom, B.top)) clashes.push(`${A.key}↔${B.key}(같은 피벗)`);
            continue;
          }
          const dist = Math.hypot(A.x - B.x, A.y - B.y);
          // 블레이드끼리, 블레이드와 상대 기둥(파이프·허브)끼리를 본다.
          if (dist < A.reach + B.reach && overlap(A.bladeBottom, A.top, B.bladeBottom, B.top)) clashes.push(`${A.key}↔${B.key}`);
          if (dist < A.reach + B.hub && overlap(A.bladeBottom, A.top, B.pipeBottom, B.top)) clashes.push(`${A.key}→${B.key} 기둥`);
          if (dist < B.reach + A.hub && overlap(B.bladeBottom, B.top, A.pipeBottom, A.top)) clashes.push(`${B.key}→${A.key} 기둥`);
        }
      }
      expect(clashes).toEqual([]);
    });

    it(`${s.side}: 바늘은 다이얼 면·오목 자리 테두리·아플리케·챕터 링 위를 지나고 사파이어 아래(z ${SAPPHIRE_INNER_Z} − 0.1)에 머문다`, () => {
      const bad: string[] = [];
      for (const e of env) {
        const pv = layout.pivots.find((p) => p.key === e.pivot)!;
        const pocket = layout.pockets.find((p) => Math.hypot(p.x - pv.x, p.y - pv.y) < 1e-6);
        if (e.pipeBottom < pv.base) bad.push(`${e.key}: 파이프가 바닥 아래`);
        if (e.bladeBottom < pv.base + 0.04) bad.push(`${e.key}: 블레이드가 바닥에 닿음`);
        if (pocket && pv.key !== 'center' && e.reach > pocket.r - 0.1 && e.bladeBottom < DIAL_TOP + 0.04) bad.push(`${e.key}: 오목 자리 밖으로 나가며 판 윗면에 닿음`);
        if (pv.obstacleTop !== undefined && e.reach > ROMAN_APPLIQUE.radius - ROMAN_APPLIQUE.height / 2 && e.bladeBottom < pv.obstacleTop + 0.04) bad.push(`${e.key}: 아플리케에 닿음`);
        if (s.side === 'front' && e.reach > CHAPTER_RING.inner && e.bladeBottom < DIAL_TOP + CHAPTER_RING.thickness + 0.04) bad.push(`${e.key}: 챕터 링에 닿음`);
        if (e.top > HAND_CEILING) bad.push(`${e.key}: 꼭대기 ${e.top.toFixed(3)} > ${HAND_CEILING}`);
      }
      expect(bad).toEqual([]);
    });
  }

  it('중앙 바늘 파이프는 세계시 디스크 구멍 안으로 지나고 디스크 위에서 시작한다', () => {
    for (const h of Object.values(dials.front.hands).filter((x) => x.spec.pivot === 'center')) {
      expect(h.stack.hubRadius * 0.72).toBeLessThan(WORLD_ROSE.discInner);
      expect(h.stack.pipeBottom).toBeGreaterThan(DIAL_TOP - WORLD_ROSE.pocketDepth + WORLD_ROSE.discThickness);
    }
  });

  it('실제 앞 사파이어 안쪽 면은 다이얼 개구부 안에서 z 20.0 아래로 내려오지 않는다', () => {
    const glass = movement.parts.find((p) => p.id === 'frontSapphire')!.object as THREE.Mesh;
    glass.updateMatrixWorld(true);
    const pos = glass.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    let minZ = Infinity;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(glass.matrixWorld);
      if (Math.hypot(v.x, v.y) < 39.8) minZ = Math.min(minZ, v.z);
    }
    expect(minZ).toBeGreaterThanOrEqual(SAPPHIRE_INNER_Z - 1e-3);
    expect(DIAL_Z + HAND_CEILING).toBeLessThan(SAPPHIRE_INNER_Z);
  });

  it('어플라이드 로마 숫자는 12시 오목 바닥에 앉아 아플리케 높이를 넘지 않는다', () => {
    const glyphs = dials.front.root.getObjectByName('frontRomanNumerals')!;
    const box = new THREE.Box3().setFromObject(glyphs);
    expect(box.min.z).toBeCloseTo(DIAL_TOP - SUBDIAL_DEPTH, 6);
    expect(box.max.z).toBeCloseTo(DIAL_TOP - SUBDIAL_DEPTH + ROMAN_APPLIQUE.thickness, 6);
    const c = FRONT_POCKETS.hour;
    for (const p of [box.min, box.max]) expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeLessThan(c.r * 1.42);
  });
});

describe('문페이즈 창 — 창 너머에는 문 디스크만 보인다', () => {
  const partOf = new Map<THREE.Object3D, string>();
  for (const p of movement.parts) p.object.traverse((o) => { if (!partOf.has(o)) partOf.set(o, p.id); });
  const windows = DIAL_LAYOUTS.front.windows.filter((w) => w.key === 'moonL' || w.key === 'moonR');
  /** 창마다 61점(중심 + 반지름 0.5·1.0·1.5·2.0 고리에 6·12·18·24점), 월드 XY. */
  const samples = windows.flatMap((w) => {
    const pts = [new THREE.Vector2(w.x, w.y)];
    [0.5, 1.0, 1.5, 2.0].forEach((r, k) => {
      const n = 6 * (k + 1);
      for (let i = 0; i < n; i++) pts.push(new THREE.Vector2(w.x + r * Math.cos((i / n) * 2 * Math.PI), w.y + r * Math.sin((i / n) * 2 * Math.PI)));
    });
    return pts.map((p) => ({ window: w.key, p }));
  });
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, 0, -1);
  /** 위(+Z)에서 내려다봤을 때 바늘을 빼고 처음 만나는 면. */
  const firstHit = (p: THREE.Vector2): THREE.Intersection | undefined => {
    raycaster.set(new THREE.Vector3(p.x, p.y, 40), down);
    return raycaster.intersectObject(movement.group, true).find((h) => {
      if (h.object.userData.visualHelper) return false;
      return !(partOf.get(h.object) ?? '').endsWith('Hand');
    });
  };
  const angles = [0, 0.4, 1.1, Math.PI / 2, 2.3, Math.PI, 4.0, 5.5];
  const withDiscAt = <T>(rad: number, fn: () => T): T => {
    const prev = movement.moonDisc.rotation.z;
    movement.moonDisc.rotation.z = rad;
    movement.group.updateMatrixWorld(true);
    try {
      return fn();
    } finally {
      movement.moonDisc.rotation.z = prev;
      movement.group.updateMatrixWorld(true);
    }
  };

  it('창 2개의 표본 122점에서 처음 만나는 면이 디스크 각도와 상관없이 문 디스크이고, 서브다이얼 바닥보다 내려앉아 있다', () => {
    expect(samples).toHaveLength(122);
    const floorZ = DIAL_Z + DIAL_TOP - SUBDIAL_DEPTH;
    const bad: string[] = [];
    for (const a of angles) {
      withDiscAt(a, () => {
        for (const s of samples) {
          const hit = firstHit(s.p);
          const id = hit ? partOf.get(hit.object) : undefined;
          if (id !== 'moonDisc') bad.push(`${a.toFixed(2)} ${s.window} (${s.p.x.toFixed(2)},${s.p.y.toFixed(2)}): ${id ?? '없음'}`);
          else if (hit!.point.z > floorZ - 0.3) bad.push(`${s.window}: 디스크 면 z ${hit!.point.z.toFixed(3)}이 바닥과 너무 가깝다`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it('창에 보이는 금 달은 예전 돔과 같은 크기(반지름 2.4, 중심 반지름 4.4)의 원 윤곽과 점마다 같다', () => {
    const c = new THREE.Vector2(MOON_DISC.x, MOON_DISC.y);
    let gold = 0;
    let blue = 0;
    const bad: string[] = [];
    for (const a of angles) {
      withDiscAt(a, () => {
        // 그룹 각도 a에서 달 중심(디스크 로컬 (0, ±4.4)).
        const moons = [1, -1].map((s) => new THREE.Vector2(-Math.sin(a) * s * 4.4, Math.cos(a) * s * 4.4).add(c));
        for (const s of samples) {
          const d = Math.min(...moons.map((m) => m.distanceTo(s.p)));
          if (Math.abs(d - 2.4) < 0.08) continue; // 윤곽 다각형 근사·모따기 폭 안은 건너뛴다.
          const expected = d < 2.4;
          const seen = firstHit(s.p)?.object.name === 'moonDiscMoon';
          if (seen) gold++;
          else blue++;
          if (seen !== expected) bad.push(`${a.toFixed(2)} ${s.window} (${s.p.x.toFixed(2)},${s.p.y.toFixed(2)})`);
        }
      });
    }
    expect(bad).toEqual([]);
    expect(gold).toBeGreaterThan(50);
    expect(blue).toBeGreaterThan(50);
    expect(MOON_DISC.moonRadius).toBe(2.4);
    expect(MOON_DISC.moonOffset).toBe(4.4);
  });

  it('기구가 도는 대로 그믐에는 창에 달이 없고 보름에는 두 창이 달로 가득 찬다(월령 바늘 readout과 같은 위상)', () => {
    const graph = new MechanismGraph().add(benchCenterArbor());
    registerAstroWorks(graph, movement.astroWorks);
    const prev = movement.moonDisc.rotation.z;
    const astroAt = (ms: number): AstroReadout => readAstro(graph.evaluate(astroDriveMs(new Date(ms))), DEFAULT_OWNER_CITY);
    const ageAt = (ms: number): number => astroAt(ms).moonAgeDays;
    // 앵커에서 한 삭망월을 6시간 간격으로 훑어 그믐·보름에 가장 가까운 시각을 찾는다.
    const steps = Array.from({ length: 125 }, (_, k) => ASTRO_ANCHOR_MS + k * 6 * 3600000);
    const nearest = (target: number): number => steps.reduce((best, ms) => {
      const d = (x: number): number => Math.min(Math.abs(x - target), SYNODIC_MONTH - Math.abs(x - target));
      return d(ageAt(ms)) < d(ageAt(best)) ? ms : best;
    });
    const goldShare = (ms: number): number => {
      movement.moonDisc.rotation.z = astroAt(ms).moonDiscRad;
      movement.group.updateMatrixWorld(true);
      return samples.filter((s) => firstHit(s.p)?.object.name === 'moonDiscMoon').length / samples.length;
    };
    try {
      expect(goldShare(nearest(0))).toBe(0);
      expect(goldShare(nearest(SYNODIC_MONTH / 2))).toBe(1);
      const quarter = goldShare(nearest(SYNODIC_MONTH / 4));
      expect(quarter).toBeGreaterThan(0.1);
      expect(quarter).toBeLessThan(0.9);
    } finally {
      movement.moonDisc.rotation.z = prev;
      movement.group.updateMatrixWorld(true);
    }
  });

  it('디스크는 판 밑면 자리 안(다이얼 두께 안)에 앉고, 서브다이얼 바닥과 자리 천장 사이에 살이 남는다', () => {
    const m = MOON_DISC;
    const discTop = m.z0 + m.thickness;
    expect(m.z0).toBeGreaterThan(-DIAL_THICKNESS / 2);
    expect(discTop + m.moonThickness).toBeLessThan(m.pocketCeiling);
    expect(DIAL_TOP - SUBDIAL_DEPTH - m.pocketCeiling).toBeGreaterThanOrEqual(0.3);
    expect(m.radius).toBeLessThan(m.pocketRadius);
    expect(m.moonOffset + m.windowRadius).toBeLessThan(m.radius);
    // 달이 창보다 커서 보름에 창을 가득 채운다.
    expect(m.moonRadius).toBeGreaterThan(m.windowRadius);
    // 실제 판: 디스크 바깥~자리 벽 사이에서 밑에서 올려다보면 자리 천장이 먼저 보인다.
    const plate = dials.front.plate;
    raycaster.set(new THREE.Vector3(m.x + (m.radius + m.pocketRadius) / 2, m.y, 0), new THREE.Vector3(0, 0, 1));
    const ceiling = raycaster.intersectObject(plate, false)[0];
    expect(ceiling.point.z).toBeCloseTo(DIAL_Z + m.pocketCeiling, 5);
    // 무브먼트 쪽 부품은 디스크 밑면보다 아래다(디스크 자리 원기둥 안에서).
    const discBottom = DIAL_Z + m.z0;
    for (const id of ['hebProgramWheel', 'minuteWheel', 'settingWheel1', 'settingWheel2']) {
      const box = new THREE.Box3().setFromObject(movement.parts.find((p) => p.id === id)!.object);
      expect(box.max.z, id).toBeLessThan(discBottom);
    }
  });

  it('문 디스크는 제 축 없이 문 열의 관에 끼워지고, 관은 디스크 윗면까지 온다', () => {
    expect(movement.hardware.items.filter((i) => i.owner.id === 'moonDisc')).toEqual([]);
    const pipe = movement.handWorks.objects.get('handPipe:moonDisc') as THREE.Mesh;
    pipe.geometry.computeBoundingBox();
    expect([pipe.position.x, pipe.position.y]).toEqual([MOON_DISC.x, MOON_DISC.y]);
    const top = DIAL_Z + MOON_DISC.z0 + MOON_DISC.thickness;
    expect(pipe.position.z + pipe.geometry.boundingBox!.max.z).toBeCloseTo(top, 6);
    // 디스크 윗면 바로 밑에서 관 바깥과 디스크 보어 사이 틈.
    const pos = pipe.geometry.getAttribute('position');
    let outer = 0;
    for (let k = 0; k < pos.count; k++) if (pipe.position.z + pos.getZ(k) > top - 1e-4) outer = Math.max(outer, Math.hypot(pos.getX(k), pos.getY(k)));
    expect(MOON_DISC_BORE - outer).toBeGreaterThan(0);
    expect(MOON_DISC_BORE - outer).toBeLessThan(0.03);
  });
});

describe('표시 디스크 — 창에 온 글자가 기구의 값이다', () => {
  const shown = (key: string, set: (i: Inputs) => void): string => {
    const i = baseInputs();
    set(i);
    applyFrontHands(dials.front, driven(i));
    applyBackHands(dials.back, driven(i));
    return textIn(dials[discRing(key)!.disc.side], key);
  };
  const range = (n: number): number[] => Array.from({ length: n }, (_, k) => k + 1);

  it('히브리 연도는 골든 넘버 1~19에 5777~5795년, ISO 요일은 월요일부터 1~7이다', () => {
    expect(range(19).map((g) => shown('hebrewYear', (i) => { i.hebrew.goldenNumber = g; }))).toEqual(range(19).map((g) => `${5776 + g}`));
    expect(range(7).map((d) => shown('isoDay', (i) => { i.calendar.dayOfWeek = d; }))).toEqual(range(7).map(String));
  });

  it('소네리 모드는 침묵·쁘띠·그랑이다', () => {
    const at = (mode: SonnerieMode): string => shown('sonnerieText', (i) => { i.app.striking.config.mode = mode; });
    expect([at('silence'), at('petite'), at('grande')]).toEqual(['SILENCE', 'PETITE', 'GRANDE']);
  });

  it('히브리 월은 티슈레이부터 13칸이고, 요일은 토요일이 샤바트, 달 길이는 29·30이다', () => {
    expect(range(13).map((m) => shown('hebrewMonth', (i) => { i.hebrew.monthStep = m - 1; }))).toEqual([
      'TISHRI', 'HESHVAN', 'KISLEV', 'TEVET', 'SHEVAT', 'ADAR I', 'ADAR (II)', 'NISAN', 'IYAR', 'SIVAN', 'TAMUZ', 'AV', 'ELUL',
    ]);
    expect(range(7).map((d) => shown('hebrewWeekday', (i) => { i.calendar.dayOfWeek = d; }))).toEqual([
      'SHENI', 'SHLISHI', 'REVI‘I', 'HAMISHI', 'SHISHI', 'SHABBAT', 'RISHON',
    ]);
    expect(([29, 30] as const).map((n) => shown('hebrewLength', (i) => { i.hebrew.monthLength = n; }))).toEqual(['29', '30']);
  });

  it('연도는 2016~2035년이고 윤년 창은 윤년에 4다', () => {
    const years = Array.from({ length: 20 }, (_, k) => 2016 + k);
    expect(years.map((y) => shown('year', (i) => { i.calendar.year = y; }))).toEqual(years.map(String));
    expect(years.map((y) => shown('leapYear', (i) => { i.calendar.year = y; }))).toEqual(years.map((y) => `${dayStateOf(Date.UTC(y, 0, 1) / 86400000).leapCycleYear}`));
  });

  it('일몰 바늘은 디스크의 눈금에서 일몰과 일출의 차이를 가리키고, 두 숫자의 합은 24다', () => {
    for (const [sunrise, sunset] of [[5.2, 19.95], [7.75, 17.3], [6.5, 18.7]]) {
      const i = baseInputs();
      Object.assign(i.astro, { sunriseHours: sunrise, sunsetHours: sunset });
      applyBackHands(dials.back, driven(i));
      expect(underSunsetHand(dials.back)).toBeCloseTo(sunset - sunrise, 9);
    }
    const [day, night] = DISPLAY_DISCS.find((d) => d.key === 'dayLength')!.scale!.bands;
    for (let h = 0; h < 24; h += 2) expect(Number(day.text(h)) + Number(night.text(h))).toBe(24);
  });

  it('제2시간대의 오전 6시와 오후 6시 사이에는 해가, 나머지에는 밤하늘이 창에 온다', () => {
    const { disc, ring } = discRing('dayNight')!;
    expect(ring.marks.find((m) => m.text === '☾\uFE0E')!.turn).toBe(disc.nightHalf);
    const { engine, secondCity } = baseInputs().app;
    const start = cityTime(secondCity, engine.now);
    for (let k = 0; k < 24; k += 1) {
      const i = baseInputs();
      i.app.engine.setTime(new Date(engine.now.getTime() + (k * 60 + 30 - start.minute) * 60000));
      const { hour } = cityTime(secondCity, i.app.engine.now);
      const turn = -driven(i).driven.secondZoneDay / D2R;
      expect(Math.cos((turn - disc.nightHalf!) * D2R) > 0, `${hour}시`).toBe(hour < 6 || hour >= 18);
    }
  });

  it('알람음과 야간 침묵은 셀렉터의 자리를, 알람 정지는 태엽이 바닥났을 때만 글자를 보인다', () => {
    expect((['plain', 'carillon'] as const).map((s) => shown('alarmSound', (i) => { i.app.alarm.sound = s; }))).toEqual(['PLAIN', 'CARILLON']);
    expect(([['silence', true], ['grande', true], ['petite', false]] as const).map(([mode, nightSilence]) => (
      shown('nightSilence', (i) => { Object.assign(i.app.striking.config, { mode, nightSilence }); })))).toEqual(['SILENCE', 'NIGHT', 'CHIME']);
    expect([0, 0.3, 1].map((level) => shown('alarmEmpty', (i) => { i.powerReserve.alarm = level; }))).toEqual(['STOP', '', '']);
  });

  it('밑면 자리는 서로 0.2 넘게 떨어지고, 제 피벗이 아닌 관이 지나는 구멍을 품지 않는다', () => {
    const bad: string[] = [];
    for (const side of ['front', 'back'] as DialSide[]) {
      const layout = DIAL_LAYOUTS[side];
      const seats = underSeats(layout);
      seats.forEach((a, i) => {
        if (Math.hypot(a.x, a.y) + a.r > 37.3) bad.push(`${side} 자리 ${i}: 다이얼 받침 밖`);
        for (const b of seats.slice(i + 1)) {
          const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
          if (gap < 0.2) bad.push(`${side} (${a.x},${a.y})↔(${b.x},${b.y}): ${gap.toFixed(2)}`);
        }
        for (const p of layout.pivots) {
          const d = Math.hypot(a.x - p.x, a.y - p.y);
          if (d > 1e-6 && d < a.r + pivotHoleRadius(layout, p.key) + 0.2) bad.push(`${side} (${a.x},${a.y}): 피벗 ${p.key}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it('창은 통째로 디스크 위에 있고, 이웃 글자가 창에 걸리지 않는다', () => {
    const bad: string[] = [];
    for (const d of DISPLAY_DISCS) {
      for (const r of d.rings) {
        const w = DIAL_LAYOUTS[d.side].windows.find((x) => x.key === r.key)!;
        const reach = windowLoop(w).map((p) => Math.hypot(p.x - d.x, p.y - d.y));
        if (Math.max(...reach) > d.radius - 0.1 || Math.min(...reach) < handPipe(d.level).outer + 0.2) bad.push(`${r.key}: 창이 디스크를 벗어난다`);
        const c = ringCenter(d, r);
        const [hw, hh] = 'r' in r.window ? [r.window.r, r.window.r] : [r.window.w / 2, r.window.h / 2];
        const half = (text: string): number => Math.min(hw - 0.05, 0.28 * r.size * text.length);
        for (const shownMark of r.marks) {
          for (const m of r.marks) {
            if (m === shownMark) continue;
            // 이웃 글자의 네 귀와 가운데가 창 밖에 있는지 본다.
            const t = (shownMark.turn - m.turn) * D2R;
            const len = typeof m.text === 'string' ? m.text : m.text.en;
            for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
              const [lx, ly] = [c.x - d.x + u * half(len), c.y - d.y + v * 0.36 * r.size];
              const [x, y] = [lx * Math.cos(t) + ly * Math.sin(t) + d.x - c.x, -lx * Math.sin(t) + ly * Math.cos(t) + d.y - c.y];
              if (Math.abs(x) < hw && Math.abs(y) < hh) bad.push(`${r.key}: ${len}이 창에 걸린다`);
            }
          }
        }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('창 너머로는 디스크만 보인다', () => {
    movement.group.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    const bad: string[] = [];
    for (const d of DISPLAY_DISCS) {
      const s = dials[d.side];
      for (const r of d.rings) {
        const w = DIAL_LAYOUTS[d.side].windows.find((x) => x.key === r.key)!;
        const c = new THREE.Vector2(w.x, w.y);
        for (const p of [c, ...windowLoop(w).map((q) => q.lerp(c, 0.06))]) {
          const from = s.group.localToWorld(new THREE.Vector3(p.x, p.y, 1.9));
          raycaster.set(from, new THREE.Vector3(0, 0, d.side === 'front' ? -1 : 1));
          const hit = raycaster.intersectObjects([s.plate, ...Object.values(s.discs).map((x) => x.mesh)], false)[0];
          if (hit?.object !== s.discs[d.key].mesh) bad.push(`${r.key} (${p.x.toFixed(2)},${p.y.toFixed(2)})`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('다이얼 부품 등록과 솔리드 무결성', () => {
  it('판·챕터 링·로마 숫자는 case, 디스크와 바늘은 표시의 기능 그룹이다', () => {
    const byId = new Map(movement.parts.map((p) => [p.id, p]));
    for (const id of ['frontDialPlate', 'backDialPlate', 'frontChapterRing', 'frontRomanNumerals']) expect(byId.get(id)?.groupId, id).toBe('case');
    expect(byId.get('worldTimeDisc')?.groupId).toBe('A');
    expect(byId.get('starChartDisc')?.groupId).toBe('D');
    for (const s of [dials.front, dials.back]) {
      for (const h of Object.values(s.hands)) {
        const entry = movement.parts.find((p) => p.object === h.pivot)!;
        expect(entry.groupId, h.spec.key).toBe(h.spec.group);
        // 분해하면 바늘은 다이얼 바깥쪽(로컬 +Z)으로 벌어진다.
        expect(entry.explodeOffset.z, h.spec.key).toBeGreaterThan(0);
      }
    }
  });

  it('스텐실 캡 재질 목록에 판·아플리케·표시 디스크 클론이 들어 있고, 값 글자 데칼은 시각 보조물이다', () => {
    for (const s of [dials.front, dials.back]) {
      expect(s.capMaterials).toContain(s.printMaterial);
      expect(s.liveDecal.userData.visualHelper).toBe(true);
      expect(s.liveDecal.userData.noStencilCap).toBe(true);
      expect(s.capMaterials).not.toContain(s.liveMaterial);
    }
    expect(dials.front.capMaterials).toContain(dials.front.worldDiscMaterial);
    expect(dials.back.capMaterials).toContain(dials.back.starDiscMaterial);
  });

  for (const detail of [1, 0.5]) {
    it(`품질 ${detail}: 다이얼 판·링·디스크·글자·바늘 31개가 닫힌 솔리드이고 법선이 바깥을 향한다`, () => {
      setPartDetail(detail);
      const d = buildDialStructures(mats);
      setPartDetail(1);
      const bad: string[] = [];
      for (const s of [d.front, d.back]) {
        s.group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh || mesh.userData.visualHelper) return;
          const defect = solidDefects(mesh.geometry);
          if (defect) bad.push(`${s.side}/${mesh.name}: ${defect}`);
        });
      }
      // 판 밑면 자리에 앉는 문 디스크(원판 + 금 달 2개).
      setPartDetail(detail);
      const moon = createMoonDisc(mats.bluedSteel, mats.polishedGold, MOON_DISC_BORE);
      setPartDetail(1);
      moon.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const defect = solidDefects(mesh.geometry);
        if (defect) bad.push(`moonDisc/${mesh.name}: ${defect}`);
      });
      expect(bad).toEqual([]);
    });
  }
});
