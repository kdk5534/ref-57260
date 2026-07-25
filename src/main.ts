// 앱 부트스트랩: 무브먼트를 조립해 씬에 올리고 렌더 루프에서 키네마틱스를 구동한다 (?showcase 진입 시 부품 쇼케이스)
import { createScene } from './scene/scene';

const app = document.getElementById('app')!;
const handle = createScene(app);

if (location.search.includes('showcase')) {
  const { buildShowcase } = await import('./dev/showcase');
  buildShowcase(handle);
} else {
  const { createMaterials } = await import('./scene/materials');
  const { createMovement } = await import('./movement/assembly');
  const { MovementKinematics } = await import('./movement/kinematics');
  const { createAppState } = await import('./appState');
  const { createFrontDial } = await import('./dials/frontDial');
  const { createBackDial } = await import('./dials/backDial');

  const mats = createMaterials();
  const movement = createMovement(mats);
  const kinematics = new MovementKinematics(movement);
  const app = createAppState();
  const { engine, chrono: chronograph } = app;

  const frontDial = createFrontDial(mats, app);
  const backDial = createBackDial(mats, app);
  frontDial.group.position.z = 17;
  backDial.group.position.z = -17;

  handle.scene.add(movement.group, movement.caseGroup, frontDial.group, backDial.group);

  // 시계 전체(케이스 직경 98)가 들어오는 정면 45° 지점.
  handle.camera.position.set(95, 75, 130);
  handle.controls.target.set(0, 0, 0);
  handle.controls.update();

  handle.onFrame((dt, elapsed) => {
    engine.tick(dt);
    chronograph.tick(dt);
    kinematics.update({
      now: engine.now,
      running: engine.isRunning,
      movementWind: engine.movementReserve,
      strikingWind: engine.strikingReserve,
      alarmWind: engine.alarmReserve,
      chronograph,
      elapsedSeconds: elapsed,
      dtSeconds: dt,
    });
    frontDial.update(app, dt);
    backDial.update(app, dt);
  });

  // 6단계 UI가 붙기 전까지 콘솔에서 조작할 수 있게 전역으로 노출한다.
  (window as unknown as Record<string, unknown>).__watch = {
    engine, chronograph, movement, kinematics, app, frontDial, backDial,
  };
}

handle.start();
