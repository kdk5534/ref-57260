// 지오메트리 라이브러리 검증용 부품 쇼케이스 씬 (?showcase 로 진입)
import * as THREE from 'three';
import { SceneHandle } from '../scene/scene';
import { createMaterials } from '../scene/materials';
import { createGearGeometry, gearInfo } from '../geometry/involuteGear';
import { createBarrel } from '../geometry/mainspring';
import { createTourbillon } from '../geometry/tourbillon';
import { createEscapement, BEAT_HZ } from '../geometry/escapement';
import {
  createBridgeGeometry,
  createGongs, createColumnWheel,
} from '../geometry/parts';
import { createCrownGeometry } from '../geometry/caseParts';
import { buildCaseExterior } from '../movement/modules/caseExterior';
import { paintCaseEngraving } from '../scene/engravingTexture';
import {
  SCREW_SIZES, createScrewGeometry, createJewelGeometry, createChatonGeometry,
} from '../geometry/hardware';
import { createHand } from '../geometry/hands';
import { createMoonDisc } from '../geometry/dialParts';
import { DIAL_Z, MOON_DISC } from '../dials/dialLayout';
import {
  buildMotionWorks, buildMotionWorksGraph, benchCenterArbor, wallClockDriveMs,
} from '../movement/modules/motionWorks';
import { buildKeylessWorks, ClickSpec } from '../movement/modules/keyless';
import {
  buildPerpetualCalendar, buildPerpetualCalendarGraph, calendarDriveMs, CAL_POS,
} from '../movement/modules/perpetualCalendar';
import { FLICK_MS } from '../movement/modules/midnightWorks';
import { arborBore, DISPLAY_JEWEL_RADIUS } from '../movement/modules/hardware';
import { handWheelGeometry } from '../geometry/handWheel';
import {
  buildChronographWorks, buildChronographGraph, ChronoMechanismDriver, chronoGraphState,
} from '../movement/modules/chronograph';
import { COLUMNS } from '../movement/modules/chronoLayout';
import { COLUMN_WHEEL_SHAPES } from '../movement/modules/chronoPushers';
import {
  buildAstroWorks, registerAstroWorks, astroDriveMs, readAstro, ASTRO_ANCHOR_MS,
} from '../movement/modules/astro';
import { buildEquationWorks, registerEquationWorks, readEquation } from '../movement/modules/equation';
import { buildHebrewCalendar, buildHebrewCalendarGraph } from '../movement/modules/hebrewCalendar';
import { benchQuarterArbor, buildRepeater, registerRepeater, readRepeaterSnails, repeaterRun } from '../movement/modules/repeater';
import { buildRepeaterTrigger, registerRepeaterTrigger } from '../movement/modules/repeaterTrigger';
import { buildSonnerie, registerSonnerie, sonnerieRun, strikeGraphState } from '../movement/modules/sonnerie';
import { buildStrikeWorks, registerStrikeWorks } from '../movement/modules/strikeWorks';
import { buildStrikeHooks, registerStrikeHooks } from '../movement/modules/strikeHooks';
import { selectorAngles, selectorGraphState } from '../movement/modules/selectorLayout';
import { buildStrikeSelectors, registerStrikeSelectors } from '../movement/modules/strikeSelectors';
import { buildStrikeSilence, registerStrikeSilence } from '../movement/modules/strikeSilence';
import { anchorReleases, buildStrikeLocks, readAnchor, registerStrikeLocks } from '../movement/modules/strikeLocks';
import { BARREL_RATE, StrikeTrainDriver } from '../movement/modules/strikePlan';
import { buildAlarm, registerAlarm } from '../movement/modules/alarm';
import { ALARM_BARREL_RATE, alarmGraphState, AlarmTrainDriver } from '../movement/modules/alarmPlan';
import { alarmSoundAngle, buildAlarmDrum, registerAlarmDrum } from '../movement/modules/alarmDrum';
import { alarmSwitchAngle } from '../movement/modules/alarmSwitch';
import { ALARM_HOURS_KEY, buildAlarmSetting, registerAlarmSetting } from '../movement/modules/alarmSetting';
import { buildAlarmRelease, readAlarmLifted, registerAlarmRelease } from '../movement/modules/alarmRelease';
import {
  buildPowerReserve, registerPowerReserve, type BarrelAngles,
} from '../movement/modules/powerReserve';
import { MechanismGraph } from '../movement/graph';
import { HardwareRegistry } from '../movement/hardware';
import { BRIDGE_FACES, type HardwareSpec } from '../movement/modules/hardware';
import { MOON_DISC_BORE } from '../movement/modules/handWorks';
import { DEFAULT_OWNER_CITY } from '../core/cities';
import { Chronograph } from '../core/chronograph';
import { StrikingEngine } from '../core/striking';
import { MOVEMENT_BARREL_TURNS, STRIKING_BARREL_TURNS } from '../core/timeEngine';

export function buildShowcase(handle: SceneHandle, variant?: string | null): void {
  if (variant === 'keyless') {
    buildKeylessShowcase(handle);
    return;
  }
  if (variant === 'calendar') {
    buildCalendarShowcase(handle);
    return;
  }
  if (variant === 'chrono') {
    buildChronoShowcase(handle);
    return;
  }
  if (variant === 'astro') {
    buildAstroShowcase(handle);
    return;
  }
  if (variant === 'hebrew') {
    buildHebrewShowcase(handle);
    return;
  }
  if (variant === 'repeater') {
    buildRepeaterShowcase(handle);
    return;
  }
  if (variant === 'sonnerie') {
    buildSonnerieShowcase(handle);
    return;
  }
  if (variant === 'alarm') {
    buildAlarmShowcase(handle);
    return;
  }
  const { scene } = handle;
  const mats = createMaterials();

  // 1) 맞물린 기어 쌍 (기어비 3:1 회전 검증)
  const gA = { module: 1.2, teeth: 36, thickness: 2.4, boreRadius: 2, spokes: 5 };
  const gB = { module: 1.2, teeth: 12, thickness: 3, boreRadius: 1.2, spokes: 0 };
  const gearA = new THREE.Mesh(createGearGeometry(gA), mats.wheel);
  const gearB = new THREE.Mesh(createGearGeometry(gB), mats.pinion);
  const dist = gearInfo(gA).pitchRadius + gearInfo(gB).pitchRadius;
  gearA.position.set(-60, 30, 0);
  gearB.position.set(-60 + dist, 30, 0);
  // 이빨 맞물림 초기 위상: 작은 기어를 반 피치 돌림
  gearB.rotation.z = Math.PI / gB.teeth;
  scene.add(gearA, gearB);

  // 2) 태엽 배럴 (감김 레벨 왕복 애니메이션)
  const barrel = createBarrel({
    outerRadius: 14, height: 7, stripThickness: 0.2, turns: 12, output: 'drum',
    material: mats.wheel, springMaterial: mats.mainspring,
    arborMaterial: mats.pinion, ratchetMaterial: mats.ratchet,
  });
  barrel.group.position.set(-20, 30, 0);
  scene.add(barrel.group);

  // 3) 3축 투르비용 (조립체 로컬 반지름은 6.5mm다 — 여기서는 1.8배로 키워 구 중심을 z = 0에 둔다)
  const tourbillon = createTourbillon({ materials: mats });
  tourbillon.group.scale.setScalar(1.8);
  tourbillon.group.position.set(20, 30, 6.05);
  scene.add(tourbillon.group);
  // 케이지의 나사·보석·필러는 조립과 같은 레지스트리로 놓는다(부품 목록은 케이지 하나).
  const cageHardware = new HardwareRegistry(mats);
  for (const sites of Object.values(tourbillon.sites)) {
    const size = sites === tourbillon.sites.balance ? 'timing' : 'cage';
    cageHardware.localSet(sites.parent).add(
      ...sites.screws.map((site): HardwareSpec => ({ kind: 'screw', owner: 'tourbillon', size, ...site })),
      ...sites.jewels.map((site): HardwareSpec => ({ kind: 'jewel', owner: 'tourbillon', ...site })),
      ...sites.pillars.map((site): HardwareSpec => ({ kind: 'pillar', owner: 'tourbillon', ...site })),
    );
  }
  cageHardware.build([{
    id: 'tourbillon', object: tourbillon.group, nameKo: '', description: '', explodeOffset: new THREE.Vector3(), groupId: 'A',
  }]);

  // 4) 탈진기 단독 (실치수는 밸런스 반지름 2.6mm다 — 2.3배로 키운다)
  const esc = createEscapement({ materials: mats });
  esc.group.scale.setScalar(2.3);
  esc.group.position.set(60, 36, 0);
  scene.add(esc.group);

  // 5) 브릿지 + 보석 + 나사
  const bridge = new THREE.Mesh(createBridgeGeometry({
    outline: [[-14, -4], [-6, -7], [4, -6], [13, -3], [15, 3], [7, 6], [-4, 7], [-13, 4]],
    holes: [{ x: -9, y: 0, r: 1.6 }, { x: 8, y: 1, r: 1.6 }],
    thickness: 2,
  }), mats.bridge);
  bridge.position.set(-60, -5, 0);
  const jewelGeo = createJewelGeometry();
  const chatonGeo = createChatonGeometry();
  for (const [x, y] of [[-69, -5], [-52, -4]]) {
    const stone = new THREE.Mesh(jewelGeo, mats.ruby);
    const chaton = new THREE.Mesh(chatonGeo, mats.polishedGold);
    for (const m of [stone, chaton]) {
      m.scale.setScalar(1.3);
      m.position.set(x, y, 1.2);
      scene.add(m);
    }
  }
  const screw = new THREE.Mesh(createScrewGeometry(SCREW_SIZES.plate), mats.polishedSteel);
  screw.position.set(-60, -1, 1.4);
  scene.add(bridge, screw);

  // 6) 공 5개
  const gongs = createGongs(5, 16, mats.gong);
  gongs.group.position.set(-15, -10, 0);
  scene.add(gongs.group);

  // 7) 컬럼 휠 + 크라운
  const colWheel = createColumnWheel(4, 8, mats.polishedSteel);
  colWheel.position.set(15, -10, 0);
  const crown = new THREE.Mesh(createCrownGeometry(), mats.whiteGold);
  crown.position.set(30, -13, 0);
  scene.add(colWheel, crown);

  // 8) 바늘 5종
  const styles = ['leaf', 'baton', 'needle', 'arrow', 'retrograde'] as const;
  styles.forEach((style, i) => {
    const hand = createHand({ style, length: 12 }, mats.bluedSteel);
    hand.position.set(45 + i * 8, -14, 0);
    scene.add(hand);
  });

  // 9) 케이스 외장 전체(실치수 직경 98mm를 0.2배로): 밴드·조작부·베젤·사파이어·펜던트·크라운·보우·각인
  const caseExterior = buildCaseExterior(mats);
  paintCaseEngraving(caseExterior.engraving);
  caseExterior.group.position.set(62, -32, 0);
  caseExterior.group.scale.setScalar(0.2);
  scene.add(caseExterior.group);

  // 애니메이션
  handle.onFrame((dt, elapsed) => {
    void dt;
    gearA.rotation.z = elapsed * 0.5;
    gearB.rotation.z = Math.PI / gB.teeth + Math.PI - (elapsed * 0.5) * (gA.teeth / gB.teeth);
    barrel.mainspring.setWindLevel(0.5 + 0.5 * Math.sin(elapsed * 0.6));
    tourbillon.update((elapsed / 60) * Math.PI * 2);
    esc.update(elapsed * 2 * BEAT_HZ);
    colWheel.rotation.z = Math.floor(elapsed) * (Math.PI / 8);
  });

  handle.camera.position.set(0, 10, 130);
}

/**
 * ?showcase=keyless — 모션 웍스 + 키리스 웍스만 근접 배치로 보여주는 검증 씬.
 * 좌표는 실제 조립과 같은 값을 쓰고(따로 옮기지 않는다) 카메라만 두 기구 사이로 당긴다.
 */
function buildKeylessShowcase(handle: SceneHandle): void {
  const { scene } = handle;
  const mats = createMaterials();

  const motion = buildMotionWorks(mats);
  const motionGraph = buildMotionWorksGraph(motion);
  scene.add(motion.group);

  // 쇼케이스에서는 클릭 2세트만 띄운다(배럴 없이 래칫 위치만 흉내).
  const clickSpecs: ClickSpec[] = [
    {
      id: 'showcaseClickA', nameKo: '클릭 A', description: '',
      center: new THREE.Vector2(-12.4, 10.4), radius: 6.05, z: 7.7, teeth: 24,
      bearing: 2.6, face: BRIDGE_FACES.barrelBridge[0], groupId: 'I',
    },
    {
      id: 'showcaseClickB', nameKo: '클릭 B', description: '',
      center: new THREE.Vector2(12.4, 10.4), radius: 6.05, z: 7.7, teeth: 24,
      bearing: 0.5, face: BRIDGE_FACES.barrelBridge[0], groupId: 'I',
    },
  ];
  const keyless = buildKeylessWorks(mats, clickSpecs);
  scene.add(keyless.group);

  handle.onFrame((dt, elapsed) => {
    // 60배속 벽시계로 모션 웍스를 돌린다(분침 1분/회전 대신 1초/회전).
    const fast = elapsed * 60;
    const hour = Math.floor(fast / 3600) % 24;
    const minute = Math.floor(fast / 60) % 60;
    const second = Math.floor(fast) % 60;
    motionGraph.evaluate(wallClockDriveMs(hour, minute, second));

    // 6초 주기로 감기 ↔ 세팅을 오가며 클러치 슬라이드를 보여준다.
    const mode = Math.floor(elapsed / 3) % 2 === 0 ? 'winding' : 'setting';
    keyless.update({
      movementWound: elapsed * 1.2,
      strikingWound: 0,
      strikingLimit: 1,
      alarmWound: 0,
      alarmSetting: 0,
      minuteWheelAngle: motion.minuteWheel.rotation.z,
      zoneWheelAngle: 0,
      mode,
      ratchetAngles: [elapsed * 1.2, elapsed * 1.2],
      dtSeconds: dt,
    });
  });

  handle.camera.position.set(0, 19, 78);
  handle.controls.target.set(0, 19, 6);
  handle.controls.update();
}

/** 하루를 2초에 흘리고 자정의 튕김 0.3초를 3초로 늘린 시각(ms). 쇼케이스가 흐른 초에서 얻는다. */
function slowedMidnights(elapsed: number): number {
  const DAY_MS = 86400000;
  const day = Math.floor(elapsed / 5);
  const t = elapsed - day * 5;
  return day * DAY_MS + (t < 2 ? (t / 2) * (DAY_MS - FLICK_MS) : DAY_MS - FLICK_MS * (1 - (t - 2) / 3));
}

/**
 * ?showcase=calendar — 퍼페추얼 캘린더 기구만 근접 배치로 보여주는 검증 씬.
 * 좌표는 실제 조립과 같은 값을 그대로 쓰고, 하루를 2초에 흘린 뒤 자정의 튕김 0.3초를 3초로 늘려
 * 2024-02-29 → 03-01에 월말 폴과 핑거가 차례로 미는 모습을 눈으로 확인할 수 있게 했다.
 */
function buildCalendarShowcase(handle: SceneHandle): void {
  const { scene } = handle;
  const mats = createMaterials();

  const calendar = buildPerpetualCalendar(mats);
  scene.add(calendar.group);

  // 동축 표시 휠 2개는 실제 조립(assembly.ts)과 같은 잇수와 자리로 세운다.
  const makeWheel = (teeth: number, at: THREE.Vector2, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(handWheelGeometry(teeth, arborBore({ r: DISPLAY_JEWEL_RADIUS })), mats.wheel);
    mesh.position.set(at.x, at.y, z);
    scene.add(mesh);
    return mesh;
  };
  const dayWheel = makeWheel(27, CAL_POS.dayStar, 10.3);
  const monthWheel = makeWheel(18, CAL_POS.monthStar, 10.7);

  const graph = buildPerpetualCalendarGraph(calendar, { dayWheel, monthWheel });

  // 2024-02-27 00:00부터. 윤년 2월과 월말의 여러 칸 이송이 차례로 지나간다.
  const startMs = calendarDriveMs(2024, 2, 27, 0, 0, 0);
  handle.onFrame((dt, elapsed) => {
    void dt;
    graph.evaluate(startMs + slowedMidnights(elapsed));
  });

  handle.camera.position.set(-2, 2, 96);
  handle.controls.target.set(-2, 2, 12);
  handle.controls.update();
}

/**
 * ?showcase=chrono — 라트라팡트 크로노그래프 기구만 근접 배치로 보여주는 검증 씬.
 * 좌표는 실제 조립과 같고, 6초 주기로 푸셔를 눌러 시작 → 스플릿 → 해제 → 정지 → 귀령을 돌려
 * 레버·폴·점퍼와 클러치 물림·집게·캐치업·해머 압착을 차례로 눈으로 확인할 수 있게 했다.
 */
function buildChronoShowcase(handle: SceneHandle): void {
  const { scene } = handle;
  const mats = createMaterials();

  const works = buildChronographWorks(mats);
  scene.add(works.group);

  // 컬럼 휠 3개는 실제 조립과 같은 좌표로 세워 레버 발이 닿는 위치를 확인한다.
  const columnWheels = ([[-14, 24], [0, 30], [14, 24]] as Array<[number, number]>).map(([x, y], i) => {
    const cw = createColumnWheel(3.5, COLUMNS[i].pillars, mats.bluedSteel, 0, COLUMN_WHEEL_SHAPES[i]);
    cw.position.set(x, y, -8.5);
    scene.add(cw);
    return cw;
  });

  const graph = buildChronographGraph(works);
  const driver = new ChronoMechanismDriver();
  const chrono = new Chronograph();

  let step = -1;
  handle.onFrame((dt, elapsed) => {
    // 6초마다 다음 조작: 시작 → 스플릿 → 해제 → 정지 → 귀령.
    const next = Math.floor(elapsed / 6) % 5;
    if (next !== step) {
      step = next;
      if (step === 1 || step === 2) chrono.split();
      else chrono.press();
    }
    // 10배속으로 흘려 역행 랙 플라이백과 분 카운터 이송을 짧은 시간에 보여준다.
    chrono.tick(dt * 10);
    graph.evaluate(elapsed * 10000, chronoGraphState(driver.sample(chrono, elapsed)));
    columnWheels.forEach((cw, i) => { cw.rotation.z = driver.current.columns[i]; });
  });

  handle.camera.position.set(2, 10, 92);
  handle.controls.target.set(2, 10, -12);
  handle.controls.update();
}

/**
 * ?showcase=astro — 뒷면 천문 기구 근접 씬.
 * 좌표는 실제 조립과 같고(축간거리 검증 의미를 유지), 하루를 1초로 압축해 흘려서
 * 항성시 트레인·연간 캠 팔로워·문페이즈 트레인이 도는 모습을 한 번에 보여준다.
 */
function buildAstroShowcase(handle: SceneHandle): void {
  const { scene } = handle;
  const mats = createMaterials();

  const astro = buildAstroWorks(mats, DEFAULT_OWNER_CITY);
  const equation = buildEquationWorks(mats);
  scene.add(astro.group, equation.group);

  // 문 디스크는 조립과 같은 형상·좌표(다이얼 판 밑면 자리)로 세우고, 문 전달 아버에서 되읽은 각으로 돌린다.
  const moonDisc = createMoonDisc(mats.bluedSteel, mats.polishedGold, MOON_DISC_BORE);
  moonDisc.position.set(MOON_DISC.x, MOON_DISC.y, DIAL_Z);
  scene.add(moonDisc);

  const graph = new MechanismGraph().add(benchCenterArbor());
  registerAstroWorks(graph, astro);
  registerEquationWorks(graph, equation);

  const DAY_MS = 86400000;
  handle.onFrame((dt, elapsed) => {
    void dt;
    // 1초 = 하루. 1분이면 두 달치 캠 회전을 볼 수 있다.
    const now = new Date(ASTRO_ANCHOR_MS + elapsed * DAY_MS);
    const out = graph.evaluate(astroDriveMs(now));
    moonDisc.rotation.z = readAstro(out, DEFAULT_OWNER_CITY).moonDiscRad;
    void readEquation(out);
  });

  handle.camera.position.set(0, 6, -76);
  handle.controls.target.set(0, 6, -14);
  handle.controls.update();
}

/**
 * ?showcase=hebrew — 히브리력 기구 근접 씬.
 * 좌표는 실제 조립과 같고, 5786년 엘룰 28일부터 하루를 5초로 흘려 월말 폴과 해마다의 이송, 프로그램 링의 걸음을 차례로 보여준다.
 */
function buildHebrewShowcase(handle: SceneHandle): void {
  const { scene } = handle;
  const mats = createMaterials();

  const hebrew = buildHebrewCalendar(mats);
  scene.add(hebrew.group);

  // 표시 휠은 실제 조립(assembly.ts)과 같은 잇수와 자리로 세운다.
  const hebrewWheel = new THREE.Mesh(handWheelGeometry(53, arborBore({ r: DISPLAY_JEWEL_RADIUS })), mats.wheel);
  hebrewWheel.position.set(CAL_POS.twentyFourHour.x, CAL_POS.twentyFourHour.y, 17.37);
  scene.add(hebrewWheel);

  const graph = buildHebrewCalendarGraph(hebrew, { hebrewWheel });

  const startMs = calendarDriveMs(2026, 9, 10, 0, 0, 0);
  handle.onFrame((dt, elapsed) => {
    void dt;
    graph.evaluate(startMs + slowedMidnights(elapsed));
  });

  handle.camera.position.set(7, -6, 118);
  handle.controls.target.set(7, -6, 15);
  handle.controls.update();
}

/** 모션 웍스·리피터·소네리·타격 트레인을 실제 조립과 같은 좌표에 올린 그래프와, 배럴이 푼 각으로 도는 구동기. */
function strikingBench(scene: THREE.Scene): {
  graph: MechanismGraph; driver: StrikeTrainDriver;
  state: (dt: number, elapsed: number) => Record<string, unknown>;
} {
  const mats = createMaterials();
  const motion = buildMotionWorks(mats);
  const repeater = buildRepeater(mats);
  const sonnerie = buildSonnerie(mats);
  const strikeWorks = buildStrikeWorks(mats);
  const trigger = buildRepeaterTrigger(mats);
  const hooks = buildStrikeHooks(mats);
  const locks = buildStrikeLocks(mats);
  const selectors = buildStrikeSelectors(mats);
  const silence = buildStrikeSilence(mats);
  scene.add(
    motion.group, repeater.group, sonnerie.group, strikeWorks.group, trigger.group, hooks.group, locks.group, selectors.group, silence.group,
  );

  const graph = buildMotionWorksGraph(motion);
  registerRepeater(graph, repeater);
  registerSonnerie(graph, sonnerie);
  registerStrikeWorks(graph, strikeWorks);
  registerRepeaterTrigger(graph, trigger);
  registerStrikeHooks(graph, hooks);
  registerStrikeLocks(graph, locks);
  registerStrikeSelectors(graph, selectors);
  registerStrikeSilence(graph, silence);
  const driver = new StrikeTrainDriver();
  let released = 0;
  return {
    graph, driver,
    state: (dt, elapsed) => {
      released += driver.demand(dt, elapsed) * BARREL_RATE;
      return { ...strikeGraphState(driver.sample(released, elapsed)), ...selectorGraphState(selectorAngles('grande', false)) };
    },
  };
}

/**
 * 미닛 리피터 기구 근접 씬(?showcase=repeater).
 * 120배속 벽시계로 굴리면서 앞 타종이 끝날 때마다 리피터를 발동해 랙 낙하 → 개더링 회수 → 완전 복귀를 보여준다.
 */
function buildRepeaterShowcase(handle: SceneHandle): void {
  const { graph, driver, state } = strikingBench(handle.scene);
  let nextTrigger = 1;
  handle.onFrame((dt, elapsed) => {
    const wall = 8 * 3600 + elapsed * 120;
    const h = Math.floor(wall / 3600) % 12;
    const m = Math.floor((wall % 3600) / 60);
    const sec = Math.floor(wall % 60);
    const out = graph.evaluate(wallClockDriveMs(h, m, sec), state(dt, elapsed));
    if (driver.busy) nextTrigger = elapsed + 1;
    if (elapsed >= nextTrigger) driver.trigger(repeaterRun(readRepeaterSnails(out)), null, elapsed);
  });

  handle.camera.position.set(14, -12, 96);
  handle.controls.target.set(14, -12, 10);
  handle.controls.update();
}

/**
 * 그랑 소네리 기구 근접 씬(?showcase=sonnerie).
 * 쿼터 1분 전에 앵커가 들려 드럼이 나서고, 쿼터가 되면 풀려 드럼 회전 → 시 축의 시각 타종과 랙 회수를 차례로 보여준다.
 */
function buildSonnerieShowcase(handle: SceneHandle): void {
  const { graph, driver, state } = strikingBench(handle.scene);
  const engine = new StrikingEngine();
  driver.mountDrum(4);

  // 09:00부터 15분씩 앞으로 밀며 그랑 소네리 시퀀스를 만들어 먹인다.
  let step = 0;
  let nextTrigger = 1;
  handle.onFrame((dt, elapsed) => {
    if (driver.busy) nextTrigger = elapsed + 1;
    else if (elapsed >= nextTrigger) {
      const at = Date.UTC(2026, 0, 1, 9, step * 15);
      const plan = sonnerieRun(engine.update(new Date(at - 1000), new Date(at + 1000), 'UTC'));
      if (plan) driver.trigger(plan.run, plan.quarter, elapsed);
      step += 1;
      nextTrigger = elapsed + 1;
    }
    // 치는 동안에는 그 쿼터의 1초 뒤, 쉬는 동안에는 다음 쿼터의 1분 전에 시계를 세워 둔다.
    const seconds = (9 * 60 + step * 15) * 60 + (driver.busy ? 1 - 15 * 60 : -60);
    const out = graph.evaluate(
      wallClockDriveMs(Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60), state(dt, elapsed),
    );
    driver.anchor(anchorReleases(readAnchor(out), driver.waitingQuarter));
  });

  handle.camera.position.set(0, -14, 95);
  handle.controls.target.set(0, -14, 10);
  handle.controls.update();
}

/** 알람 기구 + 파워리저브 차동 근접 씬. 08:30부터 정오까지를 빨리 돌리며 09:00 알람을 반복 재현하고 리저브를 사인파로 오간다. */
function buildAlarmShowcase(handle: SceneHandle): void {
  const { scene } = handle;
  const mats = createMaterials();

  const dummyTourbillon = new THREE.Group();
  scene.add(dummyTourbillon);
  const alarm = buildAlarm(mats);
  const powerReserve = buildPowerReserve(mats, dummyTourbillon);
  const release = buildAlarmRelease(mats);
  const drum = buildAlarmDrum(mats);
  const setting = buildAlarmSetting(mats);
  scene.add(alarm.group, release.group, drum.group, setting.group, powerReserve.group);

  const graph = new MechanismGraph().add(benchQuarterArbor());
  registerAlarm(graph, alarm);
  registerAlarmSetting(graph, setting);
  registerAlarmRelease(graph, release);
  registerAlarmDrum(graph, drum, release);
  graph.add({ id: 'barrelWheelB', inputs: [], evaluate: () => movementOut });
  registerPowerReserve(graph, powerReserve);

  const alarmDriver = new AlarmTrainDriver();
  let hold = { lifted: true, enabled: true };
  // 배럴마다 감긴 바퀴와 풀린 바퀴를 따로 쌓는다.
  const barrels: BarrelAngles = { movementWound: 0, strikingWound: 0, strikingOut: 0, alarmWound: 0, alarmOut: 0 };
  let movementOut = 0;
  let level = 1;

  let simMinutes = 8 * 60 + 30;

  handle.onFrame((dt, elapsed) => {
    // 울리는 동안에는 시계를 제 빠르기로, 쉬는 동안에는 1초에 8분씩 돌린다.
    const ringing = alarmDriver.demand(dt, hold);
    simMinutes += ringing > 0 ? dt / 60 : dt * 8;
    if (simMinutes > 12 * 60) simMinutes = 8 * 60 + 30;

    // 리저브를 사인파로 오가게 해 세 차동이 감기↔풀림을 번갈아 보여주게 한다.
    const next = 0.5 + 0.5 * Math.cos(elapsed * 0.3);
    const wind = Math.max(next - level, 0) * Math.PI * 2;
    const unwind = Math.max(level - next, 0) * Math.PI * 2;
    level = next;
    barrels.movementWound += wind * MOVEMENT_BARREL_TURNS;
    movementOut += unwind * MOVEMENT_BARREL_TURNS;
    barrels.strikingWound += wind * STRIKING_BARREL_TURNS;
    barrels.strikingOut += unwind * STRIKING_BARREL_TURNS;
    barrels.alarmOut += ringing * ALARM_BARREL_RATE;
    if (ringing === 0) barrels.alarmWound = Math.min(barrels.alarmOut, barrels.alarmWound + dt * Math.PI);

    const out = graph.evaluate(wallClockDriveMs(Math.floor(simMinutes / 60), Math.floor(simMinutes % 60), (simMinutes * 60) % 60), {
      [ALARM_HOURS_KEY]: 9,
      ...alarmGraphState(alarmDriver.sample(barrels.alarmOut, hold, dt), alarmSoundAngle('plain'), alarmSwitchAngle(true)),
      barrels,
    });
    hold = { lifted: readAlarmLifted(out), enabled: true };
  });

  handle.camera.position.set(20, -20, 60);
  handle.controls.target.set(20, -18, 0);
  handle.controls.update();
}
