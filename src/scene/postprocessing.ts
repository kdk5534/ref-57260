// EffectComposer 후처리 체인(MSAA 씬 렌더 → GTAO → 블룸 → 톤매핑/sRGB 출력)을 구성하는 모듈 (품질 high 전용)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * GTAO 파라미터(월드 단위 = mm). 플레이트·브릿지·휠 층 사이(1~4mm)에 접촉 음영이 생기는 크기.
 * radius 2.2/thickness 1.6은 무브먼트 뷰에서 차이가 거의 안 보였고, 4/3에서 휠 겹침부 깊이가 읽혔다.
 */
const AO_PARAMS = {
  radius: 4,
  distanceExponent: 1.6,
  thickness: 3,
  distanceFallOff: 1,
  scale: 1.2,
  samples: 16,
};
const AO_DENOISE = { radius: 6, lumaPhi: 10, depthPhi: 2, normalPhi: 3 };
const AO_BLEND_INTENSITY = 1;

/** 블룸: 톤매핑 전 선형 HDR에서 종이 흰색을 넘는 금속 하이라이트만 살짝 번지게 한다. */
const BLOOM_STRENGTH = 0.08;
const BLOOM_RADIUS = 0.15;
const BLOOM_THRESHOLD = 2.0;

type MaterialSlot = THREE.Material | THREE.Material[];

/**
 * G-버퍼 법선을 화면 미분으로 구한 기하 법선(항상 카메라를 향함) 쪽으로 뒤집는다.
 * 감김 방향과 법선이 어긋난 DoubleSide 메시(예: 태엽 스트립)는 뒷면 플립 후 법선이 카메라 반대를
 * 향해 GTAO가 완전 차폐(검은 얼룩)로 계산한다. 정상 메시는 두 법선이 같은 반구라 바뀌지 않는다.
 */
function orientNormalsToViewer(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', 'varying vec3 vGViewPosition;\nvoid main() {')
    .replace('#include <project_vertex>', '#include <project_vertex>\n\tvGViewPosition = - mvPosition.xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', 'varying vec3 vGViewPosition;\nvoid main() {')
    .replace(
      'gl_FragColor = vec4( normalize( normal ) * 0.5 + 0.5, diffuseColor.a );',
      'vec3 gGeoNormal = normalize( cross( dFdx( vGViewPosition ), dFdy( vGViewPosition ) ) );\n'
        + '\tnormal = dot( normal, gGeoNormal ) < 0.0 ? - normal : normal;\n'
        + '\tgl_FragColor = vec4( normalize( normal ) * 0.5 + 0.5, diffuseColor.a );',
    );
}

/**
 * 법선·깊이 G-버퍼를 원본 재질 상태대로 그리는 GTAOPass.
 *
 * 기본 GTAOPass는 scene.overrideMaterial(MeshNormalMaterial 하나)로 G-버퍼를 그려
 * (1) 재질별 clippingPlanes가 무시돼 단면으로 잘린 부품이 AO 유령으로 남고,
 * (2) 투명한 유리·X-ray 클론·스텐실 캡 평면까지 깊이에 들어간다.
 * 그래서 G-버퍼 렌더(three 0.185 내부 메서드 `_renderOverride`)만 바꿔, 메시마다 원본 재질의
 * side·클리핑·스텐실·깊이 상태를 그대로 옮긴 MeshNormalMaterial 변형으로 그린다.
 * - 투명 재질 메시(사파이어·배럴 투시벽·X-ray/고스트 클론·기즈모)는 G-버퍼에서 숨긴다.
 * - colorWrite=false 스텐실 기록 메시는 원본 재질 그대로 그려 스텐실을 쌓고, 캡 평면은
 *   스텐실 테스트를 복사한 변형으로 그려 단면 채움면도 AO를 받는다.
 * (공개 API setGBuffer로 외부 G-버퍼를 주는 경로는 0.185에서 normalRenderTarget 미생성으로 예외가 난다.)
 */
class WatchGTAOPass extends GTAOPass {
  /** G-버퍼 해상도 배율(composer 해상도 대비). */
  aoScale = 1;

  private readonly variants = new WeakMap<THREE.Material, THREE.MeshNormalMaterial>();
  private readonly swapped: Array<[THREE.Mesh, MaterialSlot]> = [];
  private readonly hidden: THREE.Object3D[] = [];
  private readonly savedClearColor = new THREE.Color();

  override setSize(width: number, height: number): void {
    super.setSize(Math.max(1, Math.round(width * this.aoScale)), Math.max(1, Math.round(height * this.aoScale)));
  }

  private variantOf(src: THREE.Material): THREE.MeshNormalMaterial {
    let v = this.variants.get(src);
    if (!v) {
      v = new THREE.MeshNormalMaterial();
      v.blending = THREE.NoBlending;
      v.onBeforeCompile = orientNormalsToViewer;
      this.variants.set(src, v);
    }
    if (v.side !== src.side) {
      v.side = src.side;
      v.needsUpdate = true;
    }
    v.visible = src.visible;
    // 공유 배열 참조(CUTAWAY_PLANES)를 그대로 물려 단면 토글·이동을 따라간다.
    v.clippingPlanes = src.clippingPlanes;
    v.clipIntersection = src.clipIntersection;
    v.depthTest = src.depthTest;
    v.depthWrite = src.depthWrite;
    v.stencilWrite = src.stencilWrite;
    v.stencilFunc = src.stencilFunc;
    v.stencilRef = src.stencilRef;
    v.stencilFuncMask = src.stencilFuncMask;
    v.stencilWriteMask = src.stencilWriteMask;
    v.stencilFail = src.stencilFail;
    v.stencilZFail = src.stencilZFail;
    v.stencilZPass = src.stencilZPass;
    return v;
  }

  /** GTAOPass.render()가 G-버퍼를 그릴 때 호출하는 내부 메서드를 대체한다. */
  _renderOverride(
    renderer: THREE.WebGLRenderer,
    _overrideMaterial: THREE.Material,
    renderTarget: THREE.WebGLRenderTarget | null,
    clearColor: THREE.ColorRepresentation,
    clearAlpha: number,
  ): void {
    renderer.getClearColor(this.savedClearColor);
    const savedClearAlpha = renderer.getClearAlpha();
    const savedAutoClear = renderer.autoClear;
    const savedBackground = this.scene.background;

    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = false;
    renderer.setClearColor(clearColor);
    renderer.setClearAlpha(clearAlpha);
    renderer.clear();

    this.scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as MaterialSlot;
      const list = Array.isArray(mat) ? mat : [mat];
      if (list.some((m) => m.transparent)) {
        mesh.visible = false;
        this.hidden.push(mesh);
        return;
      }
      if (list.every((m) => !m.colorWrite)) return; // 스텐실 기록 전용 메시는 원본 그대로
      this.swapped.push([mesh, mat]);
      mesh.material = Array.isArray(mat) ? mat.map((m) => this.variantOf(m)) : this.variantOf(mat);
    });
    this.scene.background = null;

    renderer.render(this.scene, this.camera);

    this.scene.background = savedBackground;
    for (const [mesh, mat] of this.swapped) mesh.material = mat;
    for (const o of this.hidden) o.visible = true;
    this.swapped.length = 0;
    this.hidden.length = 0;

    renderer.autoClear = savedAutoClear;
    renderer.setClearColor(this.savedClearColor);
    renderer.setClearAlpha(savedClearAlpha);
  }
}

export interface PostProcessing {
  render(): void;
  /** CSS 픽셀 크기와 픽셀비로 컴포저·모든 패스의 렌더타깃을 다시 맞춘다. */
  setSize(width: number, height: number, pixelRatio: number): void;
}

export function createPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  msaaSamples: number,
): PostProcessing {
  // 스텐실 캡(interaction/stencilCap.ts)이 씬 렌더 타깃의 스텐실 버퍼를 쓴다 — stencilBuffer 필수.
  // HalfFloat: 톤매핑 전 HDR 값을 블룸·OutputPass까지 보존한다.
  // resolveDepth/StencilBuffer=false: 후속 패스는 색만 읽으므로 MSAA 깊이·스텐실 resolve를 건너뛴다.
  // (D3D 백엔드에서 이 resolve가 매우 느리다 — Arc iGPU 3000×1900 실측 프레임 GPU 125ms → 17ms.)
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: msaaSamples,
    stencilBuffer: true,
    resolveDepthBuffer: false,
    resolveStencilBuffer: false,
  });
  const composer = new EffectComposer(renderer, target);

  composer.addPass(new RenderPass(scene, camera));

  const ao = new WatchGTAOPass(scene, camera, 1, 1);
  ao.updateGtaoMaterial(AO_PARAMS);
  ao.updatePdMaterial(AO_DENOISE);
  ao.blendIntensity = AO_BLEND_INTENSITY;
  composer.addPass(ao);

  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD));
  composer.addPass(new OutputPass());

  return {
    render() {
      composer.render();
    },
    setSize(width, height, pixelRatio) {
      // AO는 CSS 픽셀 해상도로 계산한다(고DPI에서 G-버퍼·GTAO 비용 1/4, 디노이즈 후 차이 미미).
      ao.aoScale = 1 / pixelRatio;
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    },
  };
}
