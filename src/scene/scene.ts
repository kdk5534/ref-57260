// 렌더러/카메라/조명/OrbitControls를 구성하고 렌더 루프를 제공하는 씬 모듈
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { QualityConfig } from '../core/quality';
import { createStudioEnvironment, createBackdropTexture } from './studio';
import { createPostProcessing } from './postprocessing';

export interface SceneHandle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  /** 매 프레임 호출되는 콜백 등록 (dt: 초, elapsed: 초) */
  onFrame(cb: (dt: number, elapsed: number) => void): void;
  /** 그 프레임의 월드 행렬이 모두 갱신된 뒤, 그리기 직전에 부르는 콜백 등록 */
  onBeforeRender(cb: () => void): void;
  /** 이 물체들의 셰이더를 화면을 멈추지 않고 미리 만든다. */
  precompile(objects: THREE.Object3D): Promise<unknown>;
  start(): void;
}

/** PBR Neutral 톤매핑 노출(톤매핑 종류 선택 근거는 context-notes.md Q2 절). */
const TONE_MAPPING_EXPOSURE = 0.9;
/** 키 라이트 방향(카메라 공간): 좌상 전방. studio.ts의 키 소프트박스와 같은 쪽이다. */
const KEY_DIR_CAMERA_SPACE = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();
/** 키 라이트와 리그 중심(OrbitControls target) 사이 거리(mm). */
const KEY_DISTANCE = 160;
/** 그림자 카메라 반폭(mm): 케이스 반지름 49 + 보우(y≈69)까지 덮는다. */
const SHADOW_HALF_EXTENT = 75;

/**
 * 그림자 대상 플래그를 현재 재질 상태에 맞춘다. 매 프레임 호출해 씬 조립 이후 추가된 메시와
 * X-ray·솔로 고스트로 교체된 클론 재질까지 그대로 반영한다(메시 1,233개 순회 ≈ 0.1ms 실측).
 * - 투명 재질(사파이어·X-ray/고스트 클론·단면 기즈모)은 그림자를 드리우지 않는다.
 * - 스텐실 캡 3패스 메시(stencilWrite: 기록용 back/front + 캡 평면)는 그림자 대상에서 뺀다.
 * - 호버 하이라이트(picking.ts tintClone)는 같은 메시의 불투명 클론 재질이라 그림자가 그대로 유지된다.
 * - 단면 클리핑 재질은 clipShadows를 켜, 잘려 나간 부분이 그림자를 드리우지 않게 한다.
 */
function syncShadowFlags(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let stencil = false;
    let transparent = false;
    for (const m of list) {
      if (m.stencilWrite) stencil = true;
      if (m.transparent) transparent = true;
      if (m.clippingPlanes) m.clipShadows = true;
    }
    mesh.castShadow = !stencil && !transparent;
    mesh.receiveShadow = !stencil;
  });
}

export function createScene(container: HTMLElement, quality: QualityConfig): SceneHandle {
  const scene = new THREE.Scene();
  // 패스마다 다시 갱신하지 않도록 루프에서 프레임당 한 번만 갱신한다.
  scene.matrixWorldAutoUpdate = false;
  scene.background = createBackdropTexture(quality.postProcessing ? TONE_MAPPING_EXPOSURE : undefined);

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
  // Khronos PBR Neutral: 금·은 기본색을 가장 덜 틀어지게 유지한다
  // (같은 조명에서 ACES는 플레이트가 옅은 노랑으로 뜨고 다이얼 대비가 줄었고, AgX는 금이 베이지로 탈색됐다).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = TONE_MAPPING_EXPOSURE;
  // 단면(cutaway) 뷰의 THREE.Plane 클리핑을 켠다 (interaction/cutaway.ts).
  renderer.localClippingEnabled = true;
  // 컴포저는 패스마다 renderer.render를 부르므로 info를 프레임 단위로 직접 리셋한다(드로우콜 실측용).
  renderer.info.autoReset = false;
  container.appendChild(renderer.domElement);

  // 금속 PBR 재질을 위한 프로시저럴 스튜디오 환경광(카메라 공간 배치 — 아래 syncStudioToCamera).
  scene.environment = createStudioEnvironment(renderer);
  scene.environmentIntensity = 1.0;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 5;
  controls.maxDistance = 600;

  // 조명 리그: 카메라 회전을 따라 도는 키 라이트 하나(그림자 담당). 채움광·림은 환경광 소프트박스가 맡는다.
  const lightRig = new THREE.Group();
  const key = new THREE.DirectionalLight(0xfff6ec, 2.0);
  key.position.copy(KEY_DIR_CAMERA_SPACE).multiplyScalar(KEY_DISTANCE);
  lightRig.add(key, key.target);
  scene.add(lightRig);

  const shadowsOn = quality.shadowMapSize > 0;
  if (shadowsOn) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // 컴포저의 GTAO G-버퍼 렌더가 그림자 맵을 다시 굽지 않도록 프레임당 한 번만 갱신한다.
    renderer.shadowMap.autoUpdate = false;
    key.castShadow = true;
    const sc = key.shadow.camera;
    sc.left = -SHADOW_HALF_EXTENT;
    sc.right = SHADOW_HALF_EXTENT;
    sc.top = SHADOW_HALF_EXTENT;
    sc.bottom = -SHADOW_HALF_EXTENT;
    // 깊이 방향은 분해 뷰(축 방향 최대 +92mm)까지 여유 있게 덮는다.
    sc.near = KEY_DISTANCE - 130;
    sc.far = KEY_DISTANCE + 130;
    key.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    // 텍셀 ≈ 150mm/2048 = 0.073mm. normalBias를 텍셀 1개 미만으로 둬 헤어스프링·바늘 같은
    // 서브밀리미터 부품의 피터패닝을 막고, 깊이 bias는 아크네만 지울 만큼 작게 준다.
    key.shadow.bias = -0.0002;
    key.shadow.normalBias = 0.035;
    key.shadow.radius = 2.5;
  }

  // 스튜디오(환경광 회전 + 키 라이트 리그)를 카메라 방향에 맞춘다. 리그 중심은 OrbitControls target —
  // 그림자 카메라가 사용자가 보고 있는 곳(투르비용 클로즈업, 쇼케이스 씬 등)을 덮는다.
  const syncStudioToCamera = (): void => {
    scene.environmentRotation.setFromQuaternion(camera.quaternion);
    lightRig.position.copy(controls.target);
    lightRig.quaternion.copy(camera.quaternion);
  };

  const post = quality.postProcessing ? createPostProcessing(renderer, scene, camera, quality.msaaSamples) : null;
  post?.setSize(container.clientWidth, container.clientHeight, quality.pixelRatio);

  window.addEventListener('resize', () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    post?.setSize(container.clientWidth, container.clientHeight, quality.pixelRatio);
  });

  const frameCallbacks: Array<(dt: number, elapsed: number) => void> = [];
  const renderCallbacks: Array<() => void> = [];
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
    onBeforeRender(cb) {
      renderCallbacks.push(cb);
    },
    async precompile(objects) {
      // 후처리를 켜면 씬을 렌더 타깃에 그려 셰이더의 출력 단계가 달라지므로, 같은 조건으로 만든다.
      const target = post ? new THREE.WebGLRenderTarget(1, 1) : null;
      renderer.setRenderTarget(target);
      const ready = renderer.compileAsync(objects, camera, scene);
      renderer.setRenderTarget(null);
      await ready;
      target?.dispose();
    },
    start() {
      renderer.setAnimationLoop(() => {
        const dt = Math.min(clock.getDelta(), 0.1);
        const elapsed = clock.elapsedTime;
        for (const cb of frameCallbacks) cb(dt, elapsed);
        controls.update();
        renderer.info.reset();
        syncStudioToCamera();
        scene.updateMatrixWorld();
        for (const cb of renderCallbacks) cb();
        if (shadowsOn) {
          syncShadowFlags(scene);
          renderer.shadowMap.needsUpdate = true;
        }
        if (post) post.render();
        else renderer.render(scene, camera);
      });
    },
  };
}
