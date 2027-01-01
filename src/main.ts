// 앱 부트스트랩: 무브먼트를 조립해 씬에 올리고 렌더 루프에서 키네마틱스·인터랙션·오디오를 구동한다 (?showcase 진입 시 부품 쇼케이스)
import * as THREE from 'three';
import { createScene } from './scene/scene';
import { resolveQualityLevel, buildQualityConfig, storeQualityLevel, DeviceHint, QualityLevel } from './core/quality';
import { resolveLang, initLang } from './core/i18n';

const container = document.getElementById('app')!;

const deviceHint: DeviceHint = {
  devicePixelRatio: window.devicePixelRatio,
  hardwareConcurrency: navigator.hardwareConcurrency,
};
const qualityLevel = resolveQualityLevel(window.localStorage, deviceHint);
const quality = buildQualityConfig(qualityLevel, deviceHint);

const lang = resolveLang(window.localStorage, navigator.language);
initLang(lang);
document.title = lang === 'ko' ? 'Ref. 57260 — 3D 인터랙티브 시계' : 'Ref. 57260 — Interactive 3D Watch';

const handle = createScene(container, quality);

if (location.search.includes('showcase')) {
  const { buildShowcase } = await import('./dev/showcase');
  buildShowcase(handle, new URLSearchParams(location.search).get('showcase'));
} else {
  const {
    createMaterials, applyClippingPlanes, clippedMaterials, cappedMaterials, CUTAWAY_PLANES,
  } = await import('./scene/materials');
  const { createMovement } = await import('./movement/assembly');
  const { MovementKinematics } = await import('./movement/kinematics');
  const { createAppState } = await import('./appState');
  const { createFrontDial } = await import('./dials/frontDial');
  const { createBackDial } = await import('./dials/backDial');
  const { ViewController } = await import('./interaction/viewModes');
  const { PartPicker } = await import('./interaction/picking');
  const { CrownController } = await import('./interaction/crown');
  const { CutawayController } = await import('./interaction/cutaway');
  const { GroupSoloController } = await import('./interaction/groupSolo');
  const { FocusController } = await import('./interaction/focus');
  const { Disassembly } = await import('./interaction/disassembly');
  const { MechanismSpread } = await import('./interaction/mechanismSpread');
  const { fadedSamples } = await import('./scene/meshLook');
  const { StencilCapController, collectStencilCapTargets } = await import('./interaction/stencilCap');
  const { MeshBatcher } = await import('./scene/meshBatch');
  const { Panel } = await import('./ui/panel');
  const { ModeBar } = await import('./ui/modeBar');
  const { SettingsMenu } = await import('./ui/settings');
  const { ExplainPanel } = await import('./ui/explainPanel');
  const { ExplodePanel } = await import('./ui/explodePanel');
  const { t } = await import('./i18n/ui');
  const { StrikingWiring } = await import('./striking/wiring');
  const { ChimePlayer } = await import('./audio/westminster');
  const { paintCaseEngraving } = await import('./scene/engravingTexture');

  const mats = createMaterials({ surfaceFinish: quality.surfaceFinish });
  applyClippingPlanes(mats, CUTAWAY_PLANES);
  const movement = createMovement(mats, {
    hairspringSegments: quality.hairspringTubeSegments,
    gongSegments: quality.gongTubeSegments,
    hardwareSegments: quality.hardwareSegments,
    partDetail: quality.partDetail,
  });
  // 케이스 각인 아틀라스(캔버스)는 브라우저에서만 그린다 — 페이더가 재질을 복제하기 전에 맵을 단다.
  paintCaseEngraving(movement.caseExterior.engraving);
  const kinematics = new MovementKinematics(movement);
  const appState = createAppState();
  const { engine, chrono: chronograph } = appState;

  // 다이얼 구조(판·바늘)는 무브먼트 그룹 안에 있다 — 여기서는 인쇄 캔버스를 얹고 구동 핸들을 받는다.
  // 페이더가 재질을 복제하기 전에 맵을 달아야 하므로 ViewController보다 먼저 만든다.
  const frontDial = createFrontDial(movement.dials.front, quality.dialCanvasScale);
  const backDial = createBackDial(movement.dials.back, quality.dialCanvasScale);

  handle.scene.add(movement.group, movement.caseGroup);

  // 시계 전체(케이스 직경 98)가 들어오는 정면 45° 지점.
  handle.camera.position.set(95, 75, 130);
  handle.controls.target.set(0, 0, 0);
  handle.controls.update();

  const chime = new ChimePlayer();
  const view = new ViewController(handle, movement, { front: frontDial, back: backDial });
  const picker = new PartPicker(handle, movement, container);
  const crown = new CrownController(handle, movement, engine, appState.secondZone, container);
  const wiring = new StrikingWiring(appState, chime, kinematics);
  const groupSolo = new GroupSoloController(movement.parts, movement.hardware);
  const focus = new FocusController(movement);
  const disassembly = new Disassembly(movement);
  const mechanisms = new MechanismSpread(movement);

  // 재질이 같은 부품을 묶어 그린다. 재질·층만 바꾸므로 위의 조작부는 원본 씬 그래프를 그대로 다룬다.
  const batcher = new MeshBatcher([movement.group, movement.caseGroup]);
  handle.scene.add(batcher.group);

  // 단면 클리핑 대상(applyClippingPlanes와 같은 팔레트 파생 목록). 저품질 폴백에서 원래 side로
  // 복원하려면 켜기 전 값을 먼저 기억해 둬야 한다.
  const clipMats = [...clippedMaterials(mats), ...movement.dials.front.capMaterials, ...movement.dials.back.capMaterials];
  const originalSides = new Map<THREE.Material, THREE.Side>(clipMats.map((m) => [m, m.side]));

  let stencilCaps: InstanceType<typeof StencilCapController> | undefined;
  const cutaway = new CutawayController(CUTAWAY_PLANES, () => {
    // 생성자가 sync()로 이 콜백을 즉시 부르므로, cutaway(TDZ 상태)를 참조하지 않도록
    // 활성 여부는 공유 배열의 내용으로 판정한다.
    const cutawayOn = CUTAWAY_PLANES.length > 0;
    stencilCaps?.setEnabled(cutawayOn);
    stencilCaps?.sync();
    // 저품질(스텐실 캡 없음)에서는 단면 안쪽이 비어 보이지 않도록 DoubleSide로 대체한다.
    if (!quality.stencilCutawayCaps) {
      for (const m of clipMats) m.side = cutawayOn ? THREE.DoubleSide : originalSides.get(m)!;
    }
  });

  // 단면 기즈모(반투명 평면 헬퍼) — cutaway.plane을 매 프레임 그대로 따라간다.
  // 클리핑 대상 재질을 쓰지 않으므로 자동으로 클리핑에서 제외된다.
  const cutawayGizmo = new THREE.PlaneHelper(cutaway.plane, 90, 0xc9a227);
  cutawayGizmo.visible = false;
  handle.scene.add(cutawayGizmo);

  if (quality.stencilCutawayCaps) {
    const capMats = [...cappedMaterials(mats), ...movement.dials.front.capMaterials, ...movement.dials.back.capMaterials];
    const capRoots = [movement.group, movement.caseGroup];
    stencilCaps = new StencilCapController(
      handle.scene, cutaway.plane, collectStencilCapTargets(capRoots, capMats), batcher.batches,
    );
    // 화이트골드는 케이스만 쓴다(stencilCap.test) — 케이스를 흐리면 케이스 단면 캡도 같이 흐린다.
    const caps = stencilCaps;
    view.onCaseOpacityChange = (v) => caps.setMaterialOpacity(mats.whiteGold, v);
  }

  const forceDialRedraw = (): void => {
    frontDial.forceRedraw();
    backDial.forceRedraw();
  };
  const onQualityChange = (level: QualityLevel): void => {
    storeQualityLevel(window.localStorage, level);
    location.reload();
  };
  const panel = new Panel({
    app: appState,
    handle,
    kinematics,
    // 오너 도시가 바뀌면 실물처럼 도시별 일출·일몰 캠을 새로 깎아 끼운다.
    onOwnerCityChange: (city) => kinematics.setOwnerCity(city),
    view,
    picker,
    wind: (job, turns) => crown.wind(job, turns),
    pullCrown: () => crown.pull(),
    setSecondCity: (city) => crown.setSecondCity(city),
    triggerRepeater: () => wiring.triggerRepeater(),
    forceDialRedraw,
    // 프로그램 휠 19년 창 밖으로 시간을 점프하면 패널에 재조정 경고를 띄운다.
    hebrewOutOfWindow: () => kinematics.hebrewReadout.outOfWindow,
    cutaway,
    cutawayGizmo,
    groupSolo,
    panelThrottleMs: quality.panelThrottleMs,
  });

  const explode = new ExplodePanel({ handle, movement, view, disassembly, mechanisms });
  const explain = new ExplainPanel({
    app: appState, handle, movement, view, focus, chime, wiring,
    takeApart: (topic) => {
      modes.set('explode');
      explode.enter(topic);
    },
  });
  const modes = new ModeBar((to, from) => {
    if (from === 'explain') explain.leave();
    if (from === 'explode') explode.leave();
    if (from === 'operate') panel.leave();
    if (to === 'explain') explain.enter();
    else if (to === 'explode') explode.enter();
    else if (to === 'operate') panel.enter();
    else view.goTo('front');
  });
  new SettingsMenu(modes.root, { chime, qualityLevel, onQualityChange });
  picker.onPick = (id) => explain.pick(id) || explode.pick(id);
  picker.tooltipAction = (id) => {
    const topic = ExplainPanel.topicOf(id);
    if (!topic || modes.mode === 'explain') return null;
    return {
      label: t('explainOpen'),
      run: () => {
        modes.set('explain');
        explain.enter(topic);
      },
    };
  };

  handle.onFrame((dt, elapsed) => {
    const trainBefore = engine.trainMs;
    engine.tick(dt);
    // 크로노는 트레인에 물려 돈다. 배속을 따르고, 태엽이 다 풀리면 함께 선다.
    chronograph.tick((engine.trainMs - trainBefore) / 1000);
    wiring.poll(dt, elapsed);
    kinematics.update({
      trainMs: engine.trainMs,
      setMs: engine.setMs,
      running: engine.isRunning,
      movementWind: engine.movementReserve,
      strikingWind: engine.strikingReserve,
      alarmWind: engine.alarmReserve,
      wound: engine.wound,
      chronograph,
      elapsedSeconds: elapsed,
      dtSeconds: dt,
      displayTimeZone: appState.ownerCity.timeZone,
      secondZoneMs: appState.secondZone.offsetMs,
      cityTurn: appState.secondZone.cityTurn,
      crownPosition: engine.crownPosition,
      sonnerieMode: appState.striking.config.mode,
      nightSilence: appState.striking.config.nightSilence,
      alarmHour: appState.alarm.hour,
      alarmMinute: appState.alarm.minute,
      alarmEnabled: appState.alarm.enabled,
      alarmSound: appState.alarm.sound,
    });
    frontDial.update(appState, dt, kinematics.drivenHands);
    backDial.update(appState, dt, kinematics.drivenHands);
    // 케이스 조작부는 기존 상태만 따른다(알람 해치). 나머지 손잡이는 기구의 그래프와 키리스 웍스가 옮긴다.
    movement.caseExterior.setPose({ alarmHatchOpen: engine.alarmHatchOpen }, dt);
    view.update(dt);
    focus.update(dt);
    explain.update(dt);
    explode.update(dt);
    crown.update(dt, kinematics.alarmSettingBusy);
    picker.update();
    panel.update();
  });

  handle.onBeforeRender(() => {
    batcher.update();
    stencilCaps?.update();
  });

  // 부품을 처음 흐릴 때 셰이더를 만드느라 화면이 멈추지 않게 미리 만들어 둔다.
  void handle.precompile(fadedSamples([movement.group, movement.caseGroup]));

  // 콘솔에서 조작·검증할 수 있게 전역으로 노출한다.
  (window as unknown as Record<string, unknown>).__watch = {
    engine, chronograph, movement, kinematics, app: appState, frontDial, backDial,
    view, picker, crown, chime, panel, quality, cutaway, groupSolo, focus, explain, disassembly, mechanisms, explode, modes, stencilCaps, batcher,
    // 성능 측정용(P10) — renderer.info.render로 드로우콜 확인.
    renderer: handle.renderer,
  };
}

handle.start();
