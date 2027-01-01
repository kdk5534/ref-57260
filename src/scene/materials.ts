// 시계 전반에서 공유하는 재질 팔레트 — 부품 역할·표면 마감(페를라주·코트 드 제네브·그레이닝 등) 기준 슬롯
import * as THREE from 'three';

/**
 * 프로시저럴 표면 마감 종류. 무늬는 텍스처·UV 없이 셰이더에서 오브젝트 공간 XY(부품 로컬 평면,
 * 1 = 1mm)로 계산한다. 그래서 Extrude/Cylinder/Lathe/Torus 어느 지오메트리든 UV 범위와 무관하게
 * mm 단위 무늬가 나오고, 휠의 원형 그레이닝은 각 휠 로컬 원점이 중심이 되며, 무브먼트 좌표로
 * 외곽을 정의한 브릿지끼리는 줄무늬가 이어진다. 무늬는 로컬 ±Z를 향한 면에만 들어가고 옆면은
 * wallRoughness의 무늬 없는 폴리시로 처리한다.
 * - perlage: 겹친 원형 점(각 점 안은 원형 그레인), 플레이트
 * - cotes: 코트 드 제네브(평행 띠 + 연마 휠 자국 호), 브릿지·코크
 * - circular: 로컬 원점 중심 원형 그레이닝(방사상 선레이 하이라이트), 휠
 * - snailing: 원점을 지나는 호 그레인(소용돌이 하이라이트), 래칫 휠
 * - radialBrush: 피벗(로컬 원점)에서 팔 방향으로 뻗는 직선 그레인, 레버류
 * - opaline: 미세 입자 무광(이방성 없음), 다이얼
 * - glass: 무늬가 아니라 출력 단계 셰이딩. 투과율은 alpha로 고정하고 반사광은 가산한다(아래 설명).
 */
export type FinishKind = 'perlage' | 'cotes' | 'circular' | 'snailing' | 'radialBrush' | 'opaline' | 'glass';

export interface FinishSpec {
  kind: FinishKind;
  /** 무늬면의 이방성 세기 0~1(0이면 이방성 셰이딩을 켜지 않는다). */
  anisotropy: number;
  /** 무늬 없는 옆면(측벽·모따기)의 거칠기. */
  wallRoughness: number;
  /** 미세 그레인 선 간격(mm). 한 선이 화면 픽셀 1개 남짓으로 작아지면 자동으로 사라진다. */
  linePitch: number;
  /** perlage: 점 간격, cotes: 띠 폭, snailing: 공구 호 반지름(mm). */
  period?: number;
  /** cotes 띠 방향(rad, 로컬 +X 기준). */
  angle?: number;
  /** glass: 가려진 뒤쪽을 덮는 비율(틴트·헤이즈). */
  alpha?: number;
}

/** GLSL float 리터럴(항상 소수점 포함). */
function glf(x: number): string {
  return x.toFixed(6);
}

const VERT_PARS = /* glsl */ `
varying vec3 vFinPos;
varying vec3 vFinNrm;
varying vec3 vFinAxX;
varying vec3 vFinAxY;
`;

const FRAG_PARS = /* glsl */ `
varying vec3 vFinPos;
varying vec3 vFinNrm;
varying vec3 vFinAxX;
varying vec3 vFinAxY;
float finHash11( float p ) { p = fract( p * 0.1031 ); p *= p + 33.33; p *= p + p; return fract( p ); }
float finHash21( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float finNoise1( float x ) { float i = floor( x ); float f = fract( x ); f = f * f * ( 3.0 - 2.0 * f ); return mix( finHash11( i ), finHash11( i + 1.0 ), f ); }
float finNoise2( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( finHash21( i ), finHash21( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( finHash21( i + vec2( 0.0, 1.0 ) ), finHash21( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
// 1차원 그레인 선 잡음 [-1, 1]. px는 x 단위로 잰 화면 픽셀 크기 — 선이 픽셀보다 작아지면 옥타브별로 사라져
// 멀리서 무아레·반짝임이 생기지 않는다.
float finLines( float x, float pitch, float px ) {
  float v1 = 1.0 - smoothstep( 0.35, 0.9, px / pitch );
  float v2 = 1.0 - smoothstep( 0.35, 0.9, px / ( pitch * 0.37 ) );
  return ( finNoise1( x / pitch ) - 0.5 ) * 1.3 * v1 + ( finNoise1( x / ( pitch * 0.37 ) + 7.13 ) - 0.5 ) * 0.7 * v2;
}
// 무늬 한 칸이 한두 픽셀보다 작아지는 먼 거리에서 그레인을 없앤다. 남겨 두면 칸마다 다른 반사가 격자로 어른거린다.
float finFar( float cell ) { return 1.0 - smoothstep( 0.15, 0.4, cell ); }
`;

/** 종류별 무늬 계산. finQ(로컬 XY mm)·finPx(픽셀당 mm)를 읽고 finGroove·finAniso·finRough·finTone을 쓴다. */
function patternGlsl(f: FinishSpec): string {
  const A = glf(f.anisotropy);
  const L = glf(f.linePitch);
  switch (f.kind) {
    case 'circular':
      return /* glsl */ `
  float r = length( finQ );
  finGroove = r > 1e-5 ? vec2( - finQ.y, finQ.x ) / r : vec2( 1.0, 0.0 );
  finAniso = ${A} * smoothstep( 0.05, 0.5, r );
  float ln = finLines( r, ${L}, finPx );
  finRough = 1.0 + ln * 0.35;
  finTone = 1.0 + ln * 0.05;`;
    case 'snailing': {
      // 원점을 지나는 반지름 rho의 호 묶음. 그레인 방향 = 반지름 방향을 asin(r/2rho)만큼 돌린 것,
      // 같은 호 위에서 일정한 값 = theta - asin(r/2rho).
      const rho = glf(f.period ?? 4);
      return /* glsl */ `
  float r = length( finQ );
  vec2 rad = r > 1e-5 ? finQ / r : vec2( 1.0, 0.0 );
  float al = asin( clamp( r / ( 2.0 * ${rho} ), 0.0, 1.0 ) );
  float ca = cos( al ); float sa = sin( al );
  finGroove = vec2( rad.x * ca - rad.y * sa, rad.x * sa + rad.y * ca );
  finAniso = ${A} * smoothstep( 0.05, 0.4, r );
  float ln = finLines( ( atan( finQ.y, finQ.x ) - al ) * ${rho}, ${L}, finPx * ${rho} / max( r, 0.05 ) );
  finRough = 1.0 + ln * 0.35;
  finTone = 1.0 + ln * 0.05;`;
    }
    case 'radialBrush':
      // 레버·랙·점퍼는 모두 피벗이 로컬 원점이고 팔이 반지름 방향으로 뻗는다 — 반지름 방향 그레인이 곧
      // 팔 길이 방향 스트레이트 그레인이다. 허브(r < 1mm)는 방향이 모여 선레이처럼 보이지 않게 이방성을 뺀다.
      return /* glsl */ `
  float r = length( finQ );
  finGroove = r > 1e-5 ? finQ / r : vec2( 1.0, 0.0 );
  finAniso = ${A} * smoothstep( 0.4, 1.2, r );
  float ln = finLines( atan( finQ.y, finQ.x ) * 3.0, ${L}, finPx * 3.0 / max( r, 0.05 ) );
  finRough = 1.0 + ln * 0.35;
  finTone = 1.0 + ln * 0.05;`;
    case 'cotes': {
      // 띠 폭 W마다 연마 휠(반지름 0.95W)을 띠 방향으로 pitch씩 옮기며 눌러 간 자국. 한 점은 자신을 덮는
      // 마지막 자국의 원형 그레인을 보이므로, 띠 안에 호 경계가 반복되고 띠 경계에서 방향이 끊긴다.
      const W = glf(f.period ?? 3);
      const ang = f.angle ?? 0;
      return /* glsl */ `
  vec2 ax = vec2( ${glf(Math.cos(ang))}, ${glf(Math.sin(ang))} );
  vec2 lat = vec2( - ax.y, ax.x );
  float s = dot( finQ, lat ) / ${W};
  float band = floor( s + 0.5 );
  float l = ( s - band ) * ${W};
  float pitch = ${W} * 0.42;
  float arcR = ${W} * 0.95;
  float a = dot( finQ, ax ) + fract( band * 0.618 ) * pitch;
  float h = sqrt( max( arcR * arcR - l * l, 0.0 ) );
  float k = floor( ( a + h ) / pitch );
  vec2 rel = vec2( a - k * pitch, l );
  float rl = length( rel );
  vec2 g = rl > 1e-5 ? vec2( - rel.y, rel.x ) / rl : vec2( 0.0, 1.0 );
  finGroove = ax * g.x + lat * g.y;
  finAniso = ${A} * ( 1.0 - 0.6 * smoothstep( 0.08 * pitch, 0.3 * pitch, finPx ) ) * finFar( finPx / pitch );
  float ln = finLines( rl + k * 0.731, ${L}, finPx );
  finRough = 1.0 + ln * 0.35;
  finTone = 1.0 + ln * 0.05 + ( finHash11( band + 0.5 ) - 0.5 ) * 0.03;`;
    }
    case 'perlage': {
      // 격자 간격 P마다 반지름 0.8P의 원형 점. 나중에 찍은 점(위 행, 같은 행이면 오른쪽)이 앞 점을 덮는다.
      const P = glf(f.period ?? 1.2);
      return /* glsl */ `
  vec2 g0 = finQ / ${P};
  vec2 c0 = floor( g0 );
  vec2 rel = vec2( 0.0 );
  float sid = 0.0;
  bool hit = false;
  for ( int j = 1; j >= -1; j -- ) {
    for ( int i = 1; i >= -1; i -- ) {
      if ( ! hit ) {
        vec2 c = c0 + vec2( float( i ), float( j ) );
        vec2 jit = vec2( finHash21( c ), finHash21( c + 17.3 ) ) - 0.5;
        vec2 d = g0 - ( c + 0.5 + jit * 0.1 );
        if ( dot( d, d ) < 0.64 ) { rel = d; sid = finHash21( c + 3.1 ); hit = true; }
      }
    }
  }
  float rr = length( rel );
  finGroove = rr > 1e-5 ? vec2( - rel.y, rel.x ) / rr : vec2( 1.0, 0.0 );
  finAniso = ${A} * smoothstep( 0.02, 0.2, rr ) * ( 1.0 - 0.7 * smoothstep( 0.06 * ${P}, 0.25 * ${P}, finPx ) ) * finFar( finPx / ${P} );
  float ln = finLines( rr * ${P} + sid * 3.0, ${L}, finPx );
  finRough = 1.0 + ln * 0.35;
  finTone = 1.0 + ln * 0.05 + ( sid - 0.5 ) * 0.04;`;
    }
    case 'opaline':
      return /* glsl */ `
  float vis = 1.0 - smoothstep( 0.35, 0.9, finPx / ${L} );
  float n = ( finNoise2( finQ / ${L} ) - 0.5 ) * 0.7 + ( finNoise2( finQ / ( ${L} * 0.43 ) + 11.0 ) - 0.5 ) * 0.3;
  finTone = 1.0 + n * 0.08 * vis;
  finRough = 1.0 + n * 0.4 * vis;`;
    case 'glass':
      return '';
  }
}

/**
 * 유리 출력. transmission(불투명 씬 전체를 한 번 더 그리는 패스) 없이, 뒤쪽은 alpha만큼만 덮고
 * 반사광(정반사)은 덮는 비율과 무관하게 그대로 더한다(블렌딩 ONE, ONE_MINUS_SRC_ALPHA).
 * material.opacity는 '보이는 정도'로 해석한다 — 1이면 기본 유리, X-ray·고스트 클론이 낮추면
 * 틴트와 반사가 함께 줄어든다.
 */
function glassOutputGlsl(alpha: number): string {
  return /* glsl */ `
#include <opaque_fragment>
{
  float glassVis = clamp( diffuseColor.a, 0.0, 1.0 );
  float glassA = ${glf(alpha)} * glassVis;
  gl_FragColor = vec4( ( totalDiffuse + totalEmissiveRadiance ) * glassA + totalSpecular * glassVis, glassA );
}`;
}

function injectFinish(shader: THREE.WebGLProgramParametersWithUniforms, f: FinishSpec): void {
  if (f.kind === 'glass') {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', glassOutputGlsl(f.alpha ?? 0.05));
    return;
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tvFinNrm = objectNormal;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvFinPos = transformed;')
    .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
  {
    // 로컬 X·Y축의 뷰 공간 방향(배치·인스턴스 행렬 포함) — 그레인 방향을 셰이딩 공간으로 옮길 때 쓴다.
    mat3 finM = mat3( modelViewMatrix );
    #ifdef USE_BATCHING
      finM = finM * mat3( batchingMatrix );
    #endif
    #ifdef USE_INSTANCING
      finM = finM * mat3( instanceMatrix );
    #endif
    vFinAxX = finM[ 0 ];
    vFinAxY = finM[ 1 ];
  }`);

  const surface = /* glsl */ `#include <metalnessmap_fragment>
  vec2 finQ = vFinPos.xy;
  float finPx = max( length( dFdx( vFinPos ) ), length( dFdy( vFinPos ) ) );
  float finFace = smoothstep( 0.55, 0.85, abs( normalize( vFinNrm ).z ) );
  vec2 finGroove = vec2( 1.0, 0.0 );
  float finAniso = 0.0;
  float finRough = 1.0;
  float finTone = 1.0;
  {${patternGlsl(f)}
  }
  roughnessFactor = mix( ${glf(f.wallRoughness)}, clamp( roughnessFactor * finRough, 0.03, 1.0 ), finFace );
  diffuseColor.rgb *= mix( 1.0, finTone, finFace );
  finAniso *= finFace;`;

  // 이방성: three의 USE_ANISOTROPY 경로(GGX 이방성 BRDF + 굽힌 법선 IBL)를 그대로 쓰고, 방향만
  // UV 탄젠트 대신 위에서 구한 그레인 방향으로 바꾼다. anisotropyB = 그레인(홈) 방향, 하이라이트는
  // 그와 수직(anisotropyT)으로 늘어난다 — 원형 그레인이면 방사상 선레이가 된다.
  const aniso = f.anisotropy > 0 ? /* glsl */ `#include <lights_physical_fragment>
  {
    vec3 finB = vFinAxX * finGroove.x + vFinAxY * finGroove.y;
    finB -= normal * dot( normal, finB );
    float finBL = length( finB );
    if ( finBL < 1e-5 ) {
      // 결이 법선과 나란한 벽: 이방성 없이, 0으로 나누지 않게 접평면의 아무 방향이나 쓴다.
      finB = cross( normal, abs( normal.x ) < 0.5 ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 ) );
      finBL = length( finB );
      finAniso = 0.0;
    }
    finB /= finBL;
    material.anisotropy = clamp( finAniso, 0.0, 1.0 );
    material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
    material.anisotropyB = finB;
    material.anisotropyT = cross( finB, normal );
  }` : '#include <lights_physical_fragment>';

  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
    .replace('#include <metalnessmap_fragment>', surface)
    .replace('#include <lights_physical_fragment>', aniso);
}

/**
 * 표면 마감을 셰이더 주입으로 입히는 MeshPhysicalMaterial.
 * onBeforeCompile·customProgramCacheKey를 인스턴스 속성이 아닌 프로토타입 메서드로 두고 copy()가
 * finish를 넘기므로, Material.clone()으로 만든 X-ray·고스트·호버 클론도 같은 마감을 유지한다.
 * 주입은 프래그먼트 셰이딩(거칠기·색·이방성 방향)만 바꾸고 정점 위치·깊이는 그대로라 그림자 맵과
 * GTAO G-버퍼(메시별 법선 재질, postprocessing.ts)와 어긋나지 않는다.
 */
export class FinishedMaterial extends THREE.MeshPhysicalMaterial {
  /** 표면 마감. null이면 마감 없는 단색 PBR이다. */
  finish: FinishSpec | null = null;

  constructor(params?: THREE.MeshPhysicalMaterialParameters, finish: FinishSpec | null = null) {
    super(params);
    this.finish = finish;
  }

  override copy(source: FinishedMaterial): this {
    super.copy(source);
    this.finish = source.finish;
    return this;
  }

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    if (this.finish) injectFinish(shader, this.finish);
  }

  override customProgramCacheKey(): string {
    const f = this.finish;
    if (!f) return 'plain';
    return [f.kind, f.anisotropy, f.wallRoughness, f.linePitch, f.period, f.angle, f.alpha].join('|');
  }
}

export interface WatchMaterials {
  // ── 무브먼트 구조 ──
  plate: FinishedMaterial;          // 메인 플레이트: 로듐 + 페를라주
  bridge: FinishedMaterial;         // 브릿지·코크: 로듐 + 코트 드 제네브
  // ── 휠·피니언 ──
  wheel: FinishedMaterial;          // 휠(스포크 기어·큰 휠): 금도금 황동 + 원형 그레이닝
  steelWheel: FinishedMaterial;     // 스틸 휠(스타 휠·세팅 휠 등): 스틸 + 원형 그레이닝
  ratchet: FinishedMaterial;        // 래칫 휠: 스틸 + 스네일링
  pinion: FinishedMaterial;         // 피니언·아버·스템·핀: 경화 스틸 폴리시
  // ── 스틸 부품 ──
  leverSteel: FinishedMaterial;     // 레버·랙·요크·점퍼·핑거·해머 팔: 스틸 스트레이트 그레인
  polishedSteel: FinishedMaterial;  // 캠·스네일·컬럼 휠·나사 머리: 미러(블랙) 폴리시
  springSteel: FinishedMaterial;    // 판스프링·리턴 스프링
  mainspring: FinishedMaterial;     // 태엽
  gong: FinishedMaterial;           // 차임 공: 폴리시드 스틸 와이어
  bluedSteel: FinishedMaterial;     // 열처리 블루 스틸: 바늘·헤어스프링 등 실물이 파란 부품
  // ── 보석·귀금속 ──
  ruby: FinishedMaterial;           // 루비 보석
  polishedGold: FinishedMaterial;   // 샤통·밸런스 림·금 바늘: 폴리시드 옐로 골드
  // ── 표시·특수 ──
  calendarDisc: FinishedMaterial;   // 캘린더 디스크·카운터: 은색 알루미늄
  cage: FinishedMaterial;           // 투르비용 케이지: 폴리시드 알루미늄
  silicon: FinishedMaterial;        // 이스케이프 휠·팔레트 포크: 실리콘(어두운 청보라 회색)
  diamond: FinishedMaterial;        // 팔레트석: 다이아몬드(투명)
  // ── 케이스·다이얼 ──
  whiteGold: FinishedMaterial;      // 케이스: 폴리시드 화이트골드
  dial: FinishedMaterial;           // 다이얼 원판 템플릿: 은색 오팔린(다이얼이 클론해 캔버스 맵을 얹는다)
  glass: FinishedMaterial;          // 사파이어 글라스
}

export interface MaterialOptions {
  /** 프로시저럴 표면 마감(페를라주·그레이닝 등) 사용 여부. false면 같은 색·거칠기의 단색 PBR이다. */
  surfaceFinish?: boolean;
}

// 색은 sRGB 헥스(three가 선형으로 변환한다). 금속 F0 참고값을 Neutral 톤매핑(노출 0.9)에서 눈으로 맞췄다.
const RHODIUM = 0xd3d6da;
const GILT = 0xd6b26c;
const STEEL = 0xc2c6cc;
const POLISHED_STEEL = 0xcdd1d6;
const YELLOW_GOLD = 0xe0bd72;

export function createMaterials(options: MaterialOptions = {}): WatchMaterials {
  const finishOn = options.surfaceFinish ?? true;
  /** 마감을 끄면(low) 마감 셰이더와 이방성을 함께 끈다 — 색·기본 거칠기는 그대로다. */
  const finished = (params: THREE.MeshPhysicalMaterialParameters, finish: FinishSpec): FinishedMaterial =>
    finishOn
      ? new FinishedMaterial({ ...params, anisotropy: finish.anisotropy }, finish)
      : new FinishedMaterial(params);
  const plain = (params: THREE.MeshPhysicalMaterialParameters): FinishedMaterial => new FinishedMaterial(params);

  return {
    plate: finished(
      { color: RHODIUM, metalness: 1, roughness: 0.34 },
      { kind: 'perlage', anisotropy: 0.7, wallRoughness: 0.16, linePitch: 0.012, period: 1.1 },
    ),
    bridge: finished(
      { color: RHODIUM, metalness: 1, roughness: 0.3 },
      { kind: 'cotes', anisotropy: 0.75, wallRoughness: 0.1, linePitch: 0.012, period: 3.2, angle: Math.PI / 2 },
    ),
    wheel: finished(
      { color: GILT, metalness: 1, roughness: 0.3 },
      { kind: 'circular', anisotropy: 0.65, wallRoughness: 0.2, linePitch: 0.01 },
    ),
    steelWheel: finished(
      { color: STEEL, metalness: 1, roughness: 0.28 },
      { kind: 'circular', anisotropy: 0.6, wallRoughness: 0.14, linePitch: 0.01 },
    ),
    ratchet: finished(
      { color: STEEL, metalness: 1, roughness: 0.26 },
      { kind: 'snailing', anisotropy: 0.7, wallRoughness: 0.14, linePitch: 0.012, period: 3.5 },
    ),
    pinion: plain({ color: POLISHED_STEEL, metalness: 1, roughness: 0.18 }),
    leverSteel: finished(
      { color: STEEL, metalness: 1, roughness: 0.3 },
      { kind: 'radialBrush', anisotropy: 0.75, wallRoughness: 0.09, linePitch: 0.012 },
    ),
    // 미러 폴리시지만 0.1 아래로 내리면 스튜디오 환경광의 어두운 쪽만 비쳐 검은 플라스틱처럼 읽힌다.
    polishedSteel: plain({ color: POLISHED_STEEL, metalness: 1, roughness: 0.14 }),
    springSteel: plain({ color: 0xa3aab4, metalness: 1, roughness: 0.3 }),
    mainspring: plain({ color: 0x8f96a3, metalness: 0.95, roughness: 0.36 }),
    gong: plain({ color: POLISHED_STEEL, metalness: 1, roughness: 0.1 }),
    bluedSteel: plain({ color: 0x2541a6, metalness: 1, roughness: 0.16 }),
    ruby: plain({
      color: 0x9c0c26, metalness: 0, roughness: 0.04, ior: 1.77, emissive: 0x2c040c,
    }),
    polishedGold: plain({ color: YELLOW_GOLD, metalness: 1, roughness: 0.1 }),
    calendarDisc: finished(
      { color: 0xcdd0d4, metalness: 0.9, roughness: 0.4 },
      { kind: 'circular', anisotropy: 0.35, wallRoughness: 0.2, linePitch: 0.01 },
    ),
    cage: plain({ color: 0xe3e6ea, metalness: 1, roughness: 0.12 }),
    silicon: plain({ color: 0x4a4a6c, metalness: 0.8, roughness: 0.12 }),
    diamond: new FinishedMaterial({
      color: 0xffffff, metalness: 0, roughness: 0.0, ior: 2.42,
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }, { kind: 'glass', anisotropy: 0, wallRoughness: 0, linePitch: 0, alpha: 0.15 }),
    // 0.12 이하는 키 라이트 정반사가 블룸 임계를 크게 넘어 측면에서 번진다.
    whiteGold: plain({ color: 0xdfe2e6, metalness: 1, roughness: 0.16 }),
    dial: finished(
      { color: 0xffffff, metalness: 0.3, roughness: 0.45 },
      { kind: 'opaline', anisotropy: 0, wallRoughness: 0.45, linePitch: 0.02 },
    ),
    // 사파이어(ior 1.77) + 무반사 코팅: 정반사를 절반으로 줄이고(specularIntensity) 덮는 비율은 4%만 둔다.
    glass: new FinishedMaterial({
      color: 0xffffff, metalness: 0, roughness: 0.03, ior: 1.77, specularIntensity: 0.5,
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }, { kind: 'glass', anisotropy: 0, wallRoughness: 0, linePitch: 0, alpha: 0.04 }),
  };
}

/** 단면으로 자르지 않는 슬롯 — 잘린 사파이어는 부자연스럽다. */
const UNCLIPPED_SLOTS: ReadonlySet<keyof WatchMaterials> = new Set(['glass']);

/** 단면 클리핑 대상 재질. 팔레트에서 파생하므로 슬롯이 늘어도 빠지지 않는다. */
export function clippedMaterials(mats: WatchMaterials): THREE.Material[] {
  return (Object.keys(mats) as Array<keyof WatchMaterials>)
    .filter((k) => !UNCLIPPED_SLOTS.has(k))
    .map((k) => mats[k]);
}

/** 스텐실 캡 대상 재질: 클리핑 대상 중 불투명한 것(투명한 다이아몬드 단면은 캡으로 막지 않는다). */
export function cappedMaterials(mats: WatchMaterials): THREE.Material[] {
  return clippedMaterials(mats).filter((m) => !m.transparent);
}

/**
 * 단면(cutaway) 클리핑에 쓰는 전역 평면 배열. 재질에는 항상 이 배열 참조 자체를 물려 두고
 * 내용(길이·값)만 바꿔 켜고 끈다 — 배열을 통째로 교체하지 않으므로, 클리핑이 꺼져 있던
 * 시점에 클론된 재질(OpacityFader 등)도 같은 참조를 공유해 나중의 토글·이동을 그대로 따라온다.
 */
export const CUTAWAY_PLANES: THREE.Plane[] = [];

/** 클리핑 대상 재질 전체(clippedMaterials)에 클리핑 평면 배열을 연결한다. */
export function applyClippingPlanes(mats: WatchMaterials, planes: THREE.Plane[]): void {
  for (const m of clippedMaterials(mats)) m.clippingPlanes = planes;
}
