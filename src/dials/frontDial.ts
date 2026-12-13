// 앞면 다이얼 — 레귤레이터 시/분/초, 세계시 링, 히브리력, 더블 역행 크로노그래프, 알람/소네리, 문페이즈
import * as THREE from 'three';
import { WatchMaterials, CUTAWAY_PLANES } from '../scene/materials';
import { AppState } from '../appState';
import { createHand, valueToAngleDeg, HandStyle } from '../geometry/hands';
import { getLang } from '../core/i18n';
import { HandAngles } from '../movement/modules/motionWorks';
import type { CalendarReadout } from '../movement/modules/perpetualCalendar';
import {
  RETRO_MAIN_START_DEG, RETRO_SPLIT_START_DEG, RETRO_SPAN_DEG,
  type ChronoReadout,
} from '../movement/modules/chronograph';
import { initialAstroReadout, type AstroReadout } from '../movement/modules/astro';
import {
  initialHebrewReadout, type HebrewReadout,
} from '../movement/modules/hebrewCalendar';
import type { PowerReserveReadout } from '../movement/modules/powerReserve';
import { zonedParts } from '../core/timezone';
import { cityTime } from '../core/cities';
import { WORLD_CITIES } from '../core/cities';
import {
  createDialCanvas, createDiscGeometry, makeTexture, drawTicks, drawCircle, fillCircle,
  drawText, drawMultilineText, drawGaugeArc, toRoman, polarMM, remapDiskUV, DialCanvas,
} from './dialTextures';

export interface DialHandle {
  group: THREE.Group;
  /**
   * 매 프레임 호출. 값이 바뀐 때만 캔버스를 다시 그린다.
   * hands는 모션 웍스가 만든 레귤레이터 시/분침 회전각(rad)이다 — 뒷면 다이얼은 쓰지 않는다.
   * calendar는 퍼페추얼 캘린더 스타 휠 각도에서 되읽은 표시값이다 — 앞면 다이얼은 쓰지 않는다.
   * chrono는 크로노그래프 기구(역행 랙·카운터 스타)가 만든 바늘 각도다 — 뒷면 다이얼은 쓰지 않는다.
   * astro/equationMinutes는 천문·시간방정식 기구 출력이다 — 앞면 다이얼은 쓰지 않는다.
   * hebrew는 235슬롯 메토닉 프로그램 휠이 만든 히브리력 표시값이다 — 뒷면 다이얼은 쓰지 않는다.
   * powerReserve는 파워리저브 유성 차동 3세트의 링 기어 출력이다(값 자체는 timeEngine.xxxReserve와 같다).
   * alarmSettingRad는 알람 세팅 디스크(12h 스네일 캠) 각도(rad)다 — 알람 설정 바늘 2개가 여기서 읽는다.
   */
  update(
    app: AppState, dtSeconds: number, hands: HandAngles, calendar: CalendarReadout,
    chrono: ChronoReadout, astro: AstroReadout, equationMinutes: number,
    hebrew: HebrewReadout, powerReserve: PowerReserveReadout, alarmSettingRad: number,
  ): void;
  /** 도시 변경 등 재드로우 키에 반영되지 않는 상태 변경 후 강제로 캔버스를 다시 그린다. */
  forceRedraw(): void;
}

const HALF = 44; // 캔버스 절반 폭(mm), 다이얼 반지름 40보다 여유
const CANVAS_PX = 2048;
const RING_PX = 1024;

// ── 서브다이얼 중심·반지름 ──────────────────────────────────────────────
// 주의: 스펙 원안 좌표(예: 시 서브다이얼 0,+18 r11)는 문페이즈 창(0,+25 r8, 무브먼트가 고정)과
// 세계시 링(반지름 33~40) 둘 다와 겹쳐 렌더가 깨진다. 겹치지 않도록 자리를 좁히고 옮겼다
// (자세한 근거는 context-notes.md 5단계 절 참고).
const HOUR_C = { x: 13, y: 23, r: 5 };
const SEC_C = { x: 0, y: -22, r: 8 };
const SECOND_CITY_C = { x: -21, y: 12, r: 8 };
const CHRONO_MIN_C = { x: -24, y: -9, r: 6 };
const CHRONO_HR_C = { x: 24, y: -9, r: 6 };
const RETRO_PIVOT = { x: 0, y: -8 };
const ALARM_C = { x: 14, y: -22, r: 5.5 };
const SONNERIE_C = { x: -14, y: -22, r: 5.5 };
const MOON_WINDOW = { x: 0, y: 25, r: 7 };
const MOVEMENT_PR_C = { x: -29, y: 2 };
const DECORATIVE_WINDOWS = [
  { x: 0, y: 10, r: 7 },
  { x: 15, y: 6, r: 7.5 },
];
// 세계시 링 반지름 구간: 바깥 절반은 고정 도시명, 안쪽 절반은 회전하는 24시간 눈금.
const WORLD_FIXED_R = 36.6;
const WORLD_RING_OUTER = 35.8;
const WORLD_RING_INNER = 33.2;
const MINUTE_RING_OUTER = 39.6;
const MINUTE_RING_INNER = 38.2;

function pivotHand(
  parent: THREE.Object3D, cx: number, cy: number, z: number,
  style: HandStyle, length: number, material: THREE.Material, width?: number,
): THREE.Mesh {
  const pivot = new THREE.Group();
  pivot.position.set(cx, cy, z);
  const hand = createHand({ style, length, width }, material);
  pivot.add(hand);
  parent.add(pivot);
  return hand;
}

function setHandAngle(hand: THREE.Mesh, deg: number): void {
  hand.rotation.z = -THREE.MathUtils.degToRad(deg);
}

function crescentGeometry(rOuter: number, rInner: number, offset: number, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOuter, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(offset, 0, rInner, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 32 });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

interface DynamicKeyData {
  hebrewKey: string;
  moonAgeRounded: number;
  chronoRunning: boolean;
  splitLocked: boolean;
  alarmEnabled: boolean;
  alarmSound: string;
  alarmReserveR: number;
  sonnerieMode: string;
  nightSilence: boolean;
  strikingReserveR: number;
  movementReserveR: number;
  crownPosition: string;
  yomKippurDays: number;
}

function keysEqual(a: DynamicKeyData | null, b: DynamicKeyData): boolean {
  if (!a) return false;
  return (
    a.hebrewKey === b.hebrewKey &&
    a.moonAgeRounded === b.moonAgeRounded &&
    a.chronoRunning === b.chronoRunning &&
    a.splitLocked === b.splitLocked &&
    a.alarmEnabled === b.alarmEnabled &&
    a.alarmSound === b.alarmSound &&
    a.alarmReserveR === b.alarmReserveR &&
    a.sonnerieMode === b.sonnerieMode &&
    a.nightSilence === b.nightSilence &&
    a.strikingReserveR === b.strikingReserveR &&
    a.movementReserveR === b.movementReserveR &&
    a.crownPosition === b.crownPosition &&
    a.yomKippurDays === b.yomKippurDays
  );
}

export function createFrontDial(mats: WatchMaterials, app: AppState, canvasScale = 1): DialHandle {
  const group = new THREE.Group();
  group.name = 'frontDial';

  // ── 1. 다이얼 원판 + 캔버스 텍스처 ──────────────────────────────────
  const mainCanvas = createDialCanvas(Math.round(CANVAS_PX * canvasScale), HALF);
  const diskGeo = createDiscGeometry(40, 0.7, [MOON_WINDOW, ...DECORATIVE_WINDOWS], HALF);
  const dialTexture = makeTexture(mainCanvas);
  // 은색 오팔린 템플릿(scene/materials.ts)을 클론해 캔버스를 얹는다.
  const dialMat = mats.dial.clone();
  dialMat.map = dialTexture;
  dialMat.clippingPlanes = CUTAWAY_PLANES;
  const dialMesh = new THREE.Mesh(diskGeo, dialMat);
  group.add(dialMesh);

  // ── 2. 세계시 링: 바깥 고정 도시명(메인 캔버스) + 안쪽 회전 24시간 눈금(별도 텍스처) ──
  const ringCanvas = createDialCanvas(Math.round(RING_PX * canvasScale), 40);
  drawWorldHourRing(ringCanvas);
  const ringTexture = makeTexture(ringCanvas);
  const ringGeo = new THREE.RingGeometry(WORLD_RING_INNER, WORLD_RING_OUTER, 128);
  remapDiskUV(ringGeo, 40);
  // 링 바탕이 거의 불투명(0.92)이라 반투명 블렌딩 대신 알파 컷아웃으로 그린다 — 투명 재질은 그림자·AO에서 빠진다.
  const ringMat = new THREE.MeshStandardMaterial({ map: ringTexture, alphaTest: 0.5, metalness: 0.1, roughness: 0.5 });
  ringMat.clippingPlanes = CUTAWAY_PLANES;
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.z = 0.42;
  group.add(ringMesh);

  // ── 3. 바늘 ──────────────────────────────────────────────────────────
  const steel = mats.bluedSteel;
  const gold = mats.polishedGold;
  const hourHand = pivotHand(group, HOUR_C.x, HOUR_C.y, 0.9, 'leaf', 3.3, steel);
  const minuteHand = pivotHand(group, 0, 0, 1.3, 'leaf', 34, steel);
  const secondHand = pivotHand(group, SEC_C.x, SEC_C.y, 0.9, 'needle', 6, steel);
  const secondCityHourHand = pivotHand(group, SECOND_CITY_C.x, SECOND_CITY_C.y, 0.9, 'leaf', 4.8, gold);
  const secondCityMinuteHand = pivotHand(group, SECOND_CITY_C.x, SECOND_CITY_C.y, 1.0, 'baton', 6.6, gold);
  const chronoMinHand = pivotHand(group, CHRONO_MIN_C.x, CHRONO_MIN_C.y, 0.9, 'needle', 4.8, gold);
  const chronoHrHand = pivotHand(group, CHRONO_HR_C.x, CHRONO_HR_C.y, 0.9, 'needle', 4.8, gold);
  const chronoSecLeft = pivotHand(group, RETRO_PIVOT.x, RETRO_PIVOT.y, 1.1, 'retrograde', 7, steel);
  const splitSecRight = pivotHand(group, RETRO_PIVOT.x, RETRO_PIVOT.y, 1.2, 'retrograde', 6.4, mats.polishedSteel);
  const alarmHourHand = pivotHand(group, ALARM_C.x, ALARM_C.y, 0.9, 'leaf', 3.4, gold);
  const alarmMinuteHand = pivotHand(group, ALARM_C.x, ALARM_C.y, 1.0, 'baton', 4.6, gold);
  const sonnerieHand = pivotHand(group, SONNERIE_C.x, SONNERIE_C.y, 0.9, 'needle', 4.4, gold);

  // 낮/밤 인디케이터 (제2시간대) — 캔버스가 아닌 색상 토글 메시.
  const dayNightMat = new THREE.MeshStandardMaterial({ color: 0x1c2440, metalness: 0.4, roughness: 0.4 });
  dayNightMat.clippingPlanes = CUTAWAY_PLANES;
  const dayNightDot = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), dayNightMat);
  dayNightDot.position.set(SECOND_CITY_C.x, SECOND_CITY_C.y - 4.8, 0.9);
  group.add(dayNightDot);

  // 문페이즈 초승달 가림판 (다이얼과 같은 톤의 불투명 재질).
  const maskMat = new THREE.MeshStandardMaterial({ color: 0xefece2, metalness: 0.1, roughness: 0.6 });
  maskMat.clippingPlanes = CUTAWAY_PLANES;
  const maskGeo = crescentGeometry(3.7, 3.35, 1.5, 0.5);
  const moonMask = new THREE.Mesh(maskGeo, maskMat);
  moonMask.position.set(MOON_WINDOW.x, MOON_WINDOW.y - 3.9, 0.6);
  moonMask.rotation.z = Math.PI;
  group.add(moonMask);

  let lastKeyData: DynamicKeyData | null = null;
  // 히브리력 표시는 기구(235슬롯 프로그램 휠) 출력이다. redraw()가 클로저로 읽는다.
  let hebrewValues: HebrewReadout = initialHebrewReadout();
  // 파워리저브 게이지 3개는 차동 링 기어 출력이다(값은 timeEngine.xxxReserve와 같다).
  let powerReserveValues: PowerReserveReadout = { movement: 1, striking: 1, alarm: 1 };
  // 월령 숫자는 천문 기구(연간 문 링 기어) 출력이다. redraw()가 클로저로 읽는다.
  let astroValues: AstroReadout = initialAstroReadout();

  function redraw(): void {
    const c = mainCanvas;
    const ctx = c.ctx;
    const lang = getLang();
    ctx.clearRect(0, 0, c.sizePx, c.sizePx);
    ctx.fillStyle = '#efece2';
    ctx.fillRect(0, 0, c.sizePx, c.sizePx);

    drawCircle(c, 0, 0, 40, { color: '#8a8478', lineWidth: 0.25 });

    // 분 눈금 (외곽) + [7] 세계시 고정 도시명 링.
    drawTicks(c, 0, 0, MINUTE_RING_OUTER, MINUTE_RING_INNER, 0, 354, 59, true, {
      color: '#3a3a3a', lineWidth: 0.22, majorEvery: 5, majorLineWidth: 0.5, majorROuter: MINUTE_RING_OUTER,
    });
    for (let i = 0; i < 24; i += 1) {
      const deg = i * 15;
      const [rx, ry] = polarMM(0, 0, WORLD_FIXED_R, deg);
      const cityName = lang === 'en' ? WORLD_CITIES[i].name.slice(0, 3).toUpperCase() : WORLD_CITIES[i].nameKo.slice(0, 2);
      drawText(c, rx, ry, cityName, {
        font: `${Math.round(c.sizePx * 0.0095)}px sans-serif`, color: '#5a4a1c',
      });
    }

    // [1] 시 서브다이얼 — 로마 숫자.
    drawCircle(c, HOUR_C.x, HOUR_C.y, HOUR_C.r, { color: '#5a5a5a', lineWidth: 0.25 });
    drawTicks(c, HOUR_C.x, HOUR_C.y, HOUR_C.r * 0.94, HOUR_C.r * 0.8, 0, 330, 11, true, { color: '#3a3a3a', lineWidth: 0.15 });
    for (let h = 1; h <= 12; h += 1) {
      const deg = (h / 12) * 360;
      const rad = (deg * Math.PI) / 180;
      const rx = HOUR_C.x + HOUR_C.r * 0.55 * Math.sin(rad);
      const ry = HOUR_C.y + HOUR_C.r * 0.55 * Math.cos(rad);
      drawText(c, rx, ry, toRoman(h), { font: `${Math.round(c.sizePx * 0.008)}px 'Times New Roman', serif`, color: '#1c1c1c' });
    }

    // [3] 초 서브다이얼.
    drawCircle(c, SEC_C.x, SEC_C.y, SEC_C.r, { color: '#5a5a5a', lineWidth: 0.3 });
    drawTicks(c, SEC_C.x, SEC_C.y, SEC_C.r - 0.5, SEC_C.r - 1.6, 0, 354, 59, true, { color: '#3a3a3a', lineWidth: 0.18, majorEvery: 10, majorLineWidth: 0.45 });
    drawText(c, SEC_C.x, SEC_C.y - SEC_C.r - 1.6, 'SECONDES', { font: `${Math.round(c.sizePx * 0.009)}px sans-serif`, color: '#6a6a6a' });

    // [4][5] 제2시간대 서브다이얼.
    drawCircle(c, SECOND_CITY_C.x, SECOND_CITY_C.y, SECOND_CITY_C.r, { color: '#5a5a5a', lineWidth: 0.3 });
    drawTicks(c, SECOND_CITY_C.x, SECOND_CITY_C.y, SECOND_CITY_C.r - 0.5, SECOND_CITY_C.r - 1.7, 0, 330, 11, true, { color: '#3a3a3a', lineWidth: 0.2 });
    const secondCityName = lang === 'en' ? app.secondCity.name : app.secondCity.nameKo;
    drawText(c, SECOND_CITY_C.x, SECOND_CITY_C.y + SECOND_CITY_C.r + 1.6, secondCityName, { font: `${Math.round(c.sizePx * 0.011)}px sans-serif`, color: '#4a4a4a' });
    drawCircle(c, SECOND_CITY_C.x, SECOND_CITY_C.y - 5.5, 1.3, { color: '#8a8478', lineWidth: 0.2 });

    // [16-19] 크로노그래프.
    drawCircle(c, CHRONO_MIN_C.x, CHRONO_MIN_C.y, CHRONO_MIN_C.r, { color: '#5a5a5a', lineWidth: 0.3 });
    drawTicks(c, CHRONO_MIN_C.x, CHRONO_MIN_C.y, CHRONO_MIN_C.r - 0.5, CHRONO_MIN_C.r - 1.5, 0, 354, 59, true, { color: '#3a3a3a', lineWidth: 0.18, majorEvery: 5, majorLineWidth: 0.4 });
    drawText(c, CHRONO_MIN_C.x, CHRONO_MIN_C.y - CHRONO_MIN_C.r - 1.4, '60 MIN', { font: `${Math.round(c.sizePx * 0.009)}px sans-serif`, color: '#6a6a6a' });
    drawCircle(c, CHRONO_HR_C.x, CHRONO_HR_C.y, CHRONO_HR_C.r, { color: '#5a5a5a', lineWidth: 0.3 });
    drawTicks(c, CHRONO_HR_C.x, CHRONO_HR_C.y, CHRONO_HR_C.r - 0.5, CHRONO_HR_C.r - 1.5, 0, 330, 11, true, { color: '#3a3a3a', lineWidth: 0.2 });
    drawText(c, CHRONO_HR_C.x, CHRONO_HR_C.y - CHRONO_HR_C.r - 1.4, '12 H', { font: `${Math.round(c.sizePx * 0.009)}px sans-serif`, color: '#6a6a6a' });
    // 더블 역행 스케일. 시작각·폭은 역행 랙 기구(movement/modules/chronograph.ts)와 같은 상수를 쓴다.
    drawTicks(c, RETRO_PIVOT.x, RETRO_PIVOT.y, 8.6, 7.4, RETRO_MAIN_START_DEG, RETRO_MAIN_START_DEG + RETRO_SPAN_DEG, 12, true, { color: '#7a1c1c', lineWidth: 0.22, majorEvery: 6, majorLineWidth: 0.4 });
    drawTicks(c, RETRO_PIVOT.x, RETRO_PIVOT.y, 8.6, 7.4, RETRO_SPLIT_START_DEG, RETRO_SPLIT_START_DEG + RETRO_SPAN_DEG, 12, true, { color: '#1c3a7a', lineWidth: 0.22, majorEvery: 6, majorLineWidth: 0.4 });

    // [20-23] 크로노 상태.
    const stateText = app.chrono.running ? '작동' : '대기';
    drawText(c, 0, -14.6, stateText, { font: `${Math.round(c.sizePx * 0.011)}px sans-serif`, color: app.chrono.running ? '#8a1c1c' : '#4a4a4a' });
    if (app.chrono.splitLocked) {
      drawText(c, 4.4, -14.6, '● SPLIT', { font: `${Math.round(c.sizePx * 0.009)}px sans-serif`, color: '#8a1c1c' });
    }

    // [8-15] 히브리력 패널. 값은 전부 히브리력 기구(프로그램 휠·스타·레버) 출력이다.
    const hb = hebrewValues;
    drawText(c, 24, 22.5, 'HEBREW', { font: `${Math.round(c.sizePx * 0.008)}px sans-serif`, color: '#6a6a6a' });
    const hebrewLines = lang === 'en' ? [
      `${hb.monthName} ${hb.day}`,
      `${hb.year}`,
      `${hb.monthLength}d · ${hb.monthsInYear}mo${hb.isLeapYear ? ' (leap)' : ''}`,
      `GN ${hb.goldenNumber}/19`,
      `Yom Kippur D-${hb.daysToYomKippur}`,
    ] : [
      `${hb.day}일 ${hb.monthNameKo}`,
      `${hb.year}년`,
      `${hb.monthLength}일 · ${hb.monthsInYear}개월${hb.isLeapYear ? '(윤)' : ''}`,
      `GN ${hb.goldenNumber}/19`,
      `욤키푸르 D-${hb.daysToYomKippur}`,
    ];
    drawMultilineText(c, 24, 19.2, hebrewLines, 3.0, { font: `${Math.round(c.sizePx * 0.0105)}px sans-serif`, color: '#1c1c1c' });

    // [24-30] 알람.
    drawCircle(c, ALARM_C.x, ALARM_C.y, ALARM_C.r, { color: '#5a5a5a', lineWidth: 0.3 });
    drawTicks(c, ALARM_C.x, ALARM_C.y, ALARM_C.r - 0.5, ALARM_C.r - 1.4, 0, 330, 11, true, { color: '#3a3a3a', lineWidth: 0.18 });
    drawGaugeArc(c, ALARM_C.x, ALARM_C.y, 2.6, 1.4, 200, 340, powerReserveValues.alarm, { fillColor: '#b08a2e' });
    fillCircle(c, ALARM_C.x + ALARM_C.r * 0.55, ALARM_C.y + ALARM_C.r * 0.55, 0.35, app.alarm.enabled ? '#8a1c1c' : '#b8b3a4');
    drawText(c, ALARM_C.x, ALARM_C.y - ALARM_C.r - 1.4, app.alarm.sound === 'carillon' ? 'CARILLON' : 'PLAIN', { font: `${Math.round(c.sizePx * 0.0075)}px sans-serif`, color: '#4a4a4a' });
    drawText(c, ALARM_C.x, ALARM_C.y + ALARM_C.r + 1.4, 'ALARME', { font: `${Math.round(c.sizePx * 0.0075)}px sans-serif`, color: '#6a6a6a' });
    if (powerReserveValues.alarm <= 0) {
      const stopText = lang === 'en' ? 'STOP' : '정지';
      drawText(c, ALARM_C.x, ALARM_C.y, stopText, { font: `${Math.round(c.sizePx * 0.009)}px sans-serif`, color: '#8a1c1c' });
    }

    // [31-34] 소네리.
    drawCircle(c, SONNERIE_C.x, SONNERIE_C.y, SONNERIE_C.r, { color: '#5a5a5a', lineWidth: 0.3 });
    drawText(c, SONNERIE_C.x - 3.4, SONNERIE_C.y + 3.2, 'GS', { font: `${Math.round(c.sizePx * 0.008)}px sans-serif`, color: '#4a4a4a' });
    drawText(c, SONNERIE_C.x, SONNERIE_C.y + 4.4, 'PS', { font: `${Math.round(c.sizePx * 0.008)}px sans-serif`, color: '#4a4a4a' });
    drawText(c, SONNERIE_C.x + 3.4, SONNERIE_C.y + 3.2, '0', { font: `${Math.round(c.sizePx * 0.008)}px sans-serif`, color: '#4a4a4a' });
    drawGaugeArc(c, SONNERIE_C.x, SONNERIE_C.y, 2.6, 1.4, 200, 340, powerReserveValues.striking, { fillColor: '#b08a2e' });
    drawText(c, SONNERIE_C.x, SONNERIE_C.y - SONNERIE_C.r - 1.4, app.striking.config.mode.toUpperCase(), { font: `${Math.round(c.sizePx * 0.0075)}px sans-serif`, color: '#4a4a4a' });
    drawText(c, SONNERIE_C.x, SONNERIE_C.y + SONNERIE_C.r + 1.4, 'SONNERIE', { font: `${Math.round(c.sizePx * 0.0075)}px sans-serif`, color: '#6a6a6a' });
    if (app.striking.config.nightSilence) {
      fillCircle(c, SONNERIE_C.x - SONNERIE_C.r * 0.55, SONNERIE_C.y + SONNERIE_C.r * 0.55, 0.35, '#1c3a7a');
    }

    // [35] 무브먼트 파워리저브.
    drawGaugeArc(c, MOVEMENT_PR_C.x, MOVEMENT_PR_C.y, 3.0, 1.8, -60, 60, powerReserveValues.movement, { fillColor: '#4a7a2e' });
    drawText(c, MOVEMENT_PR_C.x, MOVEMENT_PR_C.y - 4.4, 'RÉSERVE', { font: `${Math.round(c.sizePx * 0.0068)}px sans-serif`, color: '#6a6a6a' });

    // [36] 크라운 위치 — 다이얼 하단, 초 서브다이얼 아래 여백.
    drawText(c, 0, -33.4, app.engine.crownPosition === 'winding' ? 'W' : 'S', { font: `${Math.round(c.sizePx * 0.009)}px sans-serif`, color: '#4a4a4a' });

    // 창 테두리(장식) — 문페이즈 + 무브먼트 창.
    drawCircle(c, MOON_WINDOW.x, MOON_WINDOW.y, MOON_WINDOW.r, { color: '#8a6a1c', lineWidth: 0.35 });
    for (const w of DECORATIVE_WINDOWS) drawCircle(c, w.x, w.y, w.r, { color: '#8a8478', lineWidth: 0.25 });

    // [37] 월령 숫자 — 천문 기구(연간 문 링 기어) 각도에서 되읽은 값.
    const age = astroValues.moonAgeDays;
    drawText(c, MOON_WINDOW.x, MOON_WINDOW.y - MOON_WINDOW.r - 1.6, `${age.toFixed(1)}d`, { font: `${Math.round(c.sizePx * 0.009)}px sans-serif`, color: '#4a4a4a' });

    dialTexture.needsUpdate = true;
  }

  redraw();

  function update(
    appState: AppState, _dt: number, hands: HandAngles,
    _calendar: CalendarReadout, chrono: ChronoReadout,
    astro: AstroReadout, _equationMinutes: number, hebrew: HebrewReadout,
    powerReserve: PowerReserveReadout, alarmSettingRad: number,
  ): void {
    hebrewValues = hebrew;
    powerReserveValues = powerReserve;
    astroValues = astro;
    const engine = appState.engine;
    const now = engine.now;
    const localHour = zonedParts(now, appState.ownerCity.timeZone);
    const secCity = cityTime(appState.secondCity, now);

    // 레귤레이터 시/분침은 모션 웍스(캐논 피니언·아워 휠) 출력이 직접 돌린다.
    hourHand.rotation.z = hands.hourRad;
    minuteHand.rotation.z = hands.minuteRad;

    // 나머지 바늘 — 매 프레임 갱신 (저렴).
    const secVal = localHour.second + now.getMilliseconds() / 1000;
    setHandAngle(secondHand, valueToAngleDeg(secVal, 0, 60, 0, 360));

    const sh12 = (secCity.hour % 12) + secCity.minute / 60;
    setHandAngle(secondCityHourHand, valueToAngleDeg(sh12, 0, 12, 0, 360));
    setHandAngle(secondCityMinuteHand, valueToAngleDeg(secCity.minute, 0, 60, 0, 360));
    dayNightMat.color.set(secCity.isDay ? 0xd8b03a : 0x1c2440);

    // 크로노 바늘 4개는 기구 출력(역행 랙 각도·카운터 스타 각도)이 직접 돌린다.
    chronoMinHand.rotation.z = chrono.minuteRad;
    chronoHrHand.rotation.z = chrono.hourRad;
    chronoSecLeft.rotation.z = chrono.secondRad;
    splitSecRight.rotation.z = chrono.splitRad;

    // 알람 설정 바늘 2개는 알람 세팅 디스크(12h 스네일 캠) 각도에서 되읽는다.
    const alarmH12 = (((-alarmSettingRad / (2 * Math.PI)) * 12) % 12 + 12) % 12;
    setHandAngle(alarmHourHand, valueToAngleDeg(alarmH12, 0, 12, 0, 360));
    setHandAngle(alarmMinuteHand, valueToAngleDeg((alarmH12 * 60) % 60, 0, 60, 0, 360));

    const modeIndex = appState.striking.config.mode === 'grande' ? 0 : appState.striking.config.mode === 'petite' ? 1 : 2;
    setHandAngle(sonnerieHand, -55 + modeIndex * 55);

    // 문페이즈 가림판은 고정.

    // 캔버스 — 값 변화 시에만.
    const keyData: DynamicKeyData = {
      hebrewKey: `${hebrew.year}-${hebrew.monthName}-${hebrew.day}`,
      moonAgeRounded: Math.round(astro.moonAgeDays * 20) / 20,
      chronoRunning: appState.chrono.running,
      splitLocked: appState.chrono.splitLocked,
      alarmEnabled: appState.alarm.enabled,
      alarmSound: appState.alarm.sound,
      alarmReserveR: Math.round(powerReserveValues.alarm * 50) / 50,
      sonnerieMode: appState.striking.config.mode,
      nightSilence: appState.striking.config.nightSilence,
      strikingReserveR: Math.round(powerReserveValues.striking * 50) / 50,
      movementReserveR: Math.round(powerReserveValues.movement * 50) / 50,
      crownPosition: engine.crownPosition,
      yomKippurDays: hebrew.daysToYomKippur,
    };
    if (!keysEqual(lastKeyData, keyData)) {
      lastKeyData = keyData;
      redraw();
    }

    // 세계시 링 회전 — 매 프레임(저렴), 재드로우 없음.
    const utcDecimal = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
    const ringDeg = (11 - utcDecimal) * 15;
    ringMesh.rotation.z = -THREE.MathUtils.degToRad(ringDeg);
  }

  return { group, update, forceRedraw: redraw };
}

/**
 * [7] 세계시 24시간 눈금 (회전 링, 별도 텍스처). 도시명은 메인 캔버스에 고정으로 그리고
 * 여기서는 숫자만 그려 회전해도 "도시명이 함께 돌아 읽기 어려운" 문제를 피한다.
 */
function drawWorldHourRing(c: DialCanvas): void {
  const ctx = c.ctx;
  ctx.clearRect(0, 0, c.sizePx, c.sizePx);
  ctx.fillStyle = 'rgba(20,18,14,0.92)';
  ctx.beginPath();
  ctx.arc(c.sizePx / 2, c.sizePx / 2, (WORLD_RING_OUTER / 40) * (c.sizePx / 2), 0, Math.PI * 2);
  ctx.arc(c.sizePx / 2, c.sizePx / 2, (WORLD_RING_INNER / 40) * (c.sizePx / 2), 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  const midR = (WORLD_RING_OUTER + WORLD_RING_INNER) / 2;
  for (let i = 0; i < 24; i += 1) {
    const deg = i * 15;
    const [rx, ry] = polarMM(0, 0, midR, deg);
    const [px, py] = [((rx + 40) / 80) * c.sizePx, ((40 - ry) / 80) * c.sizePx];
    ctx.save();
    ctx.translate(px, py);
    ctx.font = `${Math.round(c.sizePx * 0.015)}px sans-serif`;
    ctx.fillStyle = '#efe6c8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${i}`, 0, 0);
    ctx.restore();
  }
}
