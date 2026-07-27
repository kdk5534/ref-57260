// 앱 부트스트랩: 무브먼트를 조립해 씬에 올리고 렌더 루프에서 키네마틱스·인터랙션·오디오를 구동한다 (?showcase 진입 시 부품 쇼케이스)
import { createScene } from './scene/scene';

const container = document.getElementById('app')!;
const handle = createScene(container);

if (location.search.includes('showcase')) {
  const { buildShowcase } = await import('./dev/showcase');
  buildShowcase(handle, new URLSearchParams(location.search).get('showcase'));
} else {
  const { createMaterials } = await import('./scene/materials');
  const { createMovement } = await import('./movement/assembly');
  const { MovementKinematics } = await import('./movement/kinematics');
  const { createAppState } = await import('./appState');
  const { createFrontDial } = await import('./dials/frontDial');
  const { createBackDial } = await import('./dials/backDial');
  const { ViewController } = await import('./interaction/viewModes');
  const { PartPicker } = await import('./interaction/picking');
  const { CrownController } = await import('./interaction/crown');
  const { Panel } = await import('./ui/panel');
  const { StrikingWiring } = await import('./striking/wiring');
  const { ChimePlayer } = await import('./audio/westminster');

  const mats = createMaterials();
  const movement = createMovement(mats);
  const kinematics = new MovementKinematics(movement);
  const appState = createAppState();
  const { engine, chrono: chronograph } = appState;

  const frontDial = createFrontDial(mats, appState);
  const backDial = createBackDial(mats, appState);
  frontDial.group.position.z = 17;
  backDial.group.position.z = -17;

  handle.scene.add(movement.group, movement.caseGroup, frontDial.group, backDial.group);

  // 시계 전체(케이스 직경 98)가 들어오는 정면 45° 지점.
  handle.camera.position.set(95, 75, 130);
  handle.controls.target.set(0, 0, 0);
  handle.controls.update();

  const chime = new ChimePlayer();
  const view = new ViewController(handle, movement, { front: frontDial, back: backDial });
  const picker = new PartPicker(handle, movement, container);
  const crown = new CrownController(handle, movement, engine, container);
  const wiring = new StrikingWiring(appState, chime, kinematics);
  const forceDialRedraw = (): void => {
    frontDial.forceRedraw();
    backDial.forceRedraw();
  };
  const panel = new Panel({
    app: appState,
    view,
    picker,
    chime,
    triggerRepeater: () => wiring.triggerRepeater(),
    forceDialRedraw,
  });

  handle.onFrame((dt, elapsed) => {
    engine.tick(dt);
    chronograph.tick(dt);
    wiring.poll();
    kinematics.update({
      now: engine.now,
      running: engine.isRunning,
      movementWind: engine.movementReserve,
      strikingWind: engine.strikingReserve,
      alarmWind: engine.alarmReserve,
      chronograph,
      elapsedSeconds: elapsed,
      dtSeconds: dt,
      displayTimeZone: appState.ownerCity.timeZone,
      crownPosition: engine.crownPosition,
    });
    frontDial.update(appState, dt, kinematics.regulatorHands);
    backDial.update(appState, dt, kinematics.regulatorHands);
    view.update(dt);
    crown.update(dt);
    picker.update();
    panel.update();
  });

  // 콘솔에서 조작·검증할 수 있게 전역으로 노출한다.
  (window as unknown as Record<string, unknown>).__watch = {
    engine, chronograph, movement, kinematics, app: appState, frontDial, backDial,
    view, picker, crown, chime, panel,
  };
}

handle.start();
