// 렌더러/카메라/조명/OrbitControls를 구성하고 렌더 루프를 제공하는 씬 모듈
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { QualityConfig } from '../core/quality';

export interface SceneHandle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  /** 매 프레임 호출되는 콜백 등록 (dt: 초, elapsed: 초) */
  onFrame(cb: (dt: number, elapsed: number) => void): void;
  start(): void;
}

export function createScene(container: HTMLElement, quality: QualityConfig): SceneHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0a0f);

  const camera = new THREE.PerspectiveCamera(
    45,
    container.clientWidth / container.clientHeight,
    0.1,
    2000,
  );
  camera.position.set(0, 60, 160);

  // stencil: three.js는 기본 stencil 버퍼를 만들지 않는다 — 단면 뷰의 스텐실 캡(interaction/stencilCap.ts)에 필요하다.
  const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, stencil: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  // 단면(cutaway) 뷰의 THREE.Plane 클리핑을 켠다 (interaction/cutaway.ts).
  renderer.localClippingEnabled = true;
  container.appendChild(renderer.domElement);

  // 금속 PBR 재질을 위한 환경 조명 (스튜디오 룸 환경)
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 5;
  controls.maxDistance = 600;

  // 조명: 키/필/림 3점 + 은은한 환경광
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(80, 120, 100);
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.8);
  fill.position.set(-100, 40, -60);
  const rim = new THREE.DirectionalLight(0xfff2d9, 1.0);
  rim.position.set(0, -80, -120);
  const ambient = new THREE.AmbientLight(0x404050, 1.2);
  scene.add(key, fill, rim, ambient);

  window.addEventListener('resize', () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
  });

  const frameCallbacks: Array<(dt: number, elapsed: number) => void> = [];
  const clock = new THREE.Clock();

  // 탭이 백그라운드에 있는 동안 쌓인 경과 시간을 버려, 복귀 시 다음 프레임에 몰리지 않게 한다
  // (3600배속에서 탭 복귀 시 파워리저브가 급감하는 현상 — context-notes.md 참고).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      clock.getDelta();
    }
  });

  return {
    scene,
    camera,
    renderer,
    controls,
    onFrame(cb) {
      frameCallbacks.push(cb);
    },
    start() {
      renderer.setAnimationLoop(() => {
        const dt = Math.min(clock.getDelta(), 0.1);
        const elapsed = clock.elapsedTime;
        for (const cb of frameCallbacks) cb(dt, elapsed);
        controls.update();
        renderer.render(scene, camera);
      });
    },
  };
}
