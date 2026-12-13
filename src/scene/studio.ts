// 외부 HDR 없이 코드로 만든 스튜디오 환경광(소프트박스·스트립 라이트)과 비네트 배경 텍스처를 생성하는 모듈
import * as THREE from 'three';

/**
 * 스튜디오 배치는 "카메라 공간" 기준이다 — 카메라가 -Z를 보고, +Z가 촬영자 쪽, +Y가 위.
 * scene.ts가 매 프레임 scene.environmentRotation을 카메라 회전과 맞추므로, 어느 각도에서
 * 보든 같은 조명 세팅 아래 시계를 손에 들고 돌려 보는 것처럼 하이라이트가 미끄러진다.
 */
interface PanelSpec {
  /** 원점(피사체)에서 본 패널 중심 방향(카메라 공간, 정규화 전). */
  dir: [number, number, number];
  /** 패널 크기(가로, 세로). 거리 PANEL_DISTANCE 기준. */
  size: [number, number];
  /** 선형 HDR 밝기 배율. */
  intensity: number;
  color: number;
  /** 가장자리 감쇠 폭(0~1, 반폭 대비). 클수록 그라디언트가 넓어 반사 상이 부드럽다. */
  softness: [number, number];
}

const PANEL_DISTANCE = 20;

const PANELS: PanelSpec[] = [
  // 천장 대형 소프트박스: 베젤·케이스 윗면에 넓은 그라디언트 하이라이트.
  { dir: [0, 1, 0.35], size: [30, 16], intensity: 2.6, color: 0xfff8f0, softness: [0.7, 0.8] },
  // 키 소프트박스(좌상 전방): 주 하이라이트. 그림자 키 라이트(scene.ts)와 같은 쪽.
  { dir: [-0.75, 0.4, 0.55], size: [12, 18], intensity: 3.4, color: 0xfff4e8, softness: [0.75, 0.6] },
  // 필 소프트박스(우측 전방, 약하게·약간 차갑게).
  { dir: [0.85, 0.05, 0.5], size: [12, 18], intensity: 1.0, color: 0xeef3ff, softness: [0.8, 0.7] },
  // 좌우 후방 스트립 라이트: 케이스 밴드·러그 모서리의 가는 엣지 하이라이트.
  { dir: [-1, 0.15, -0.45], size: [2.2, 30], intensity: 6.0, color: 0xffffff, softness: [0.9, 0.35] },
  { dir: [1, 0.15, -0.45], size: [2.2, 30], intensity: 4.5, color: 0xffffff, softness: [0.9, 0.35] },
  // 후방 상단 헤어 라이트 스트립: 윗면 모서리를 배경에서 분리.
  { dir: [0, 0.75, -0.65], size: [24, 2.2], intensity: 3.0, color: 0xffffff, softness: [0.4, 0.9] },
  // 촬영자 쪽 대형 디퓨저(렌즈 위쪽 중심): 평평한 베젤 윗면이 이 그라디언트를 비춰 밝은 은색으로 읽힌다.
  // 다이얼(roughness 0.55)·유리(F0 0.04)에는 흐릿한 은은한 반사만 남는다.
  { dir: [0, 0.3, 1], size: [40, 30], intensity: 0.8, color: 0xffffff, softness: [0.95, 0.95] },
  // 바닥 반사(테이블 바운스): 아랫면이 완전히 꺼지지 않게.
  { dir: [0, -1, 0.25], size: [36, 26], intensity: 0.18, color: 0xf3ece2, softness: [0.9, 0.9] },
];

const PANEL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 사각 소프트박스: 가장자리로 갈수록 smoothstep으로 꺼지고 중심이 살짝 밝다(디퓨저 핫스팟).
const PANEL_FRAG = /* glsl */ `
  uniform vec3 color;
  uniform float intensity;
  uniform vec2 softness;
  varying vec2 vUv;
  void main() {
    vec2 d = abs(vUv - 0.5) * 2.0;
    float fx = 1.0 - smoothstep(1.0 - softness.x, 1.0, d.x);
    float fy = 1.0 - smoothstep(1.0 - softness.y, 1.0, d.y);
    float core = 0.8 + 0.2 * (1.0 - dot(d, d) * 0.5);
    gl_FragColor = vec4(color * intensity * fx * fy * core, 1.0);
  }
`;

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 주변부(돔): 거의 검정. 위쪽은 아주 약하게 밝고 아래·뒤는 더 어둡다 — 금속 대비용.
const DOME_FRAG = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float up = smoothstep(-0.2, 1.0, d.y);
    vec3 col = mix(vec3(0.010, 0.010, 0.012), vec3(0.045, 0.045, 0.050), up);
    col *= mix(0.6, 1.0, smoothstep(-1.0, 0.3, d.z));
    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildStudioScene(): THREE.Scene {
  const scene = new THREE.Scene();

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(60, 64, 32),
    new THREE.ShaderMaterial({ vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, side: THREE.BackSide, depthWrite: false }),
  );
  dome.renderOrder = -1;
  scene.add(dome);

  const geo = new THREE.PlaneGeometry(1, 1);
  for (const p of PANELS) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: PANEL_VERT,
      fragmentShader: PANEL_FRAG,
      uniforms: {
        color: { value: new THREE.Color(p.color) },
        intensity: { value: p.intensity },
        softness: { value: new THREE.Vector2(p.softness[0], p.softness[1]) },
      },
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(p.size[0], p.size[1], 1);
    mesh.position.set(...p.dir).normalize().multiplyScalar(PANEL_DISTANCE);
    // Object3D.lookAt은 +Z축을 대상 쪽으로 돌린다 → 평면 앞면이 피사체를 향한다.
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  }
  return scene;
}

/**
 * 스튜디오 씬을 PMREM으로 구워 scene.environment용 텍스처를 돌려준다.
 * size 512: 유광 케이스(roughness ~0.2) 반사 상이 256보다 덜 뭉개진다. sigma는 패널 자체가
 * 이미 부드러운 그라디언트라 최소한(이음매 정리용)만 준다.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = buildStudioScene();
  const rt = pmrem.fromScene(studio, 0.015, 0.1, 100, { size: 512 });
  studio.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  pmrem.dispose();
  return rt.texture;
}

/**
 * 화면 공간 배경: 중앙 위쪽이 은은히 밝고 가장자리로 어두워지는 비네트 그라디언트.
 * 어두운 8비트 그라디언트의 밴딩을 막기 위해 ±1 LSB 노이즈로 디더링한다.
 *
 * 색은 화면에 보일 최종값이다. three는 sRGB 배경 텍스처를 직접 렌더(low)에서는 톤매핑하지 않지만,
 * 후처리(high)에서는 OutputPass가 배경까지 톤매핑한다 — PBR Neutral의 토(x<0.08에서 x-6.25x²를
 * 빼기)가 어두운 배경을 거의 검정으로 누르고 채널 차이만 남겨 푸르게 만든다. 그래서 후처리 경로면
 * `neutralExposure`(renderer.toneMappingExposure)를 받아 토 구간의 역변환을 미리 걸어 둔다.
 */
export function createBackdropTexture(neutralExposure?: number): THREE.Texture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size * 0.5, size * 0.42, 0, size * 0.5, size * 0.5, size * 0.75);
  g.addColorStop(0, '#26272b');
  g.addColorStop(0.45, '#17181b');
  g.addColorStop(1, '#070708');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  // 그라디언트의 실제 색 종류는 수십 개뿐이라 역변환 결과를 색별로 캐시한다(100만 픽셀 직접 계산 시 ~150ms).
  const inverse = new Map<number, THREE.Color>();
  const inverseOf = (r: number, g: number, b: number, exposure: number): THREE.Color => {
    const key = (r << 16) | (g << 8) | b;
    let c = inverse.get(key);
    if (!c) {
      // 화면 선형값 y → 톤매핑 입력 x: 최소 채널 ym = 6.25m² → m = √(ym/6.25), x = (y + m − ym) / 노출.
      c = new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
      const ym = Math.min(c.r, c.g, c.b);
      const offset = Math.sqrt(ym / 6.25) - ym;
      c.setRGB((c.r + offset) / exposure, (c.g + offset) / exposure, (c.b + offset) / exposure);
      c.getRGB(c, THREE.SRGBColorSpace);
      inverse.set(key, c);
    }
    return c;
  };
  for (let i = 0; i < data.length; i += 4) {
    if (neutralExposure !== undefined) {
      const c = inverseOf(data[i], data[i + 1], data[i + 2], neutralExposure);
      data[i] = c.r * 255;
      data[i + 1] = c.g * 255;
      data[i + 2] = c.b * 255;
    }
    const n = Math.random() - Math.random();
    data[i] += n;
    data[i + 1] += n;
    data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
