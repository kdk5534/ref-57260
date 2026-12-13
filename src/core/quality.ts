// 렌더 품질 프리셋(low/high)의 단일 소스 — localStorage 저장값 + 기기 성능 휴리스틱으로 부팅 시 결정한다
export type QualityLevel = 'low' | 'high';

export interface QualityConfig {
  level: QualityLevel;
  /** renderer.setPixelRatio에 넘길 값. */
  pixelRatio: number;
  /** WebGLRenderer antialias 옵션(캔버스 기본 프레임버퍼 MSAA). 후처리를 쓰면 컴포저 MSAA가 대신한다. */
  antialias: boolean;
  /** EffectComposer 후처리(MSAA 렌더타깃·GTAO·블룸·OutputPass) 사용 여부. false면 캔버스에 직접 그린다. */
  postProcessing: boolean;
  /** 후처리 렌더타깃 MSAA 샘플 수. */
  msaaSamples: number;
  /** 키 라이트 그림자 맵 한 변(px). 0이면 그림자를 끈다. */
  shadowMapSize: number;
  /** 헤어스프링 TubeGeometry 세그먼트 수 (escapement.ts). */
  hairspringTubeSegments: number;
  /** 차임 공(gong) TubeGeometry 세그먼트 수 (geometry/parts.ts). */
  gongTubeSegments: number;
  /** 인스턴스 하드웨어(나사·보석·아버 등) 둘레 세그먼트 수 (geometry/hardware.ts). */
  hardwareSegments: number;
  /** 기어·판재 부품의 곡선 분할 수 배율 — 치형 플랭크·필렛·호·보어 둘레 (geometry/flatPart.ts). 1이면 전체. */
  partDetail: number;
  /** 다이얼 캔버스 해상도 배율 (1이면 판 인쇄 4096·별자리 2048·세계시 디스크 1024px). */
  dialCanvasScale: number;
  /** ui/panel.ts Panel.update() 스로틀 주기(ms). */
  panelThrottleMs: number;
  /** 단면 뷰에서 스텐실 3패스 캡을 그릴지 여부. */
  stencilCutawayCaps: boolean;
  /** 프로시저럴 표면 마감(페를라주·코트 드 제네브·그레이닝·오팔린) 셰이더 사용 여부 (scene/materials.ts). */
  surfaceFinish: boolean;
}

/** localStorage 접근을 추상화한다 (테스트에서 인메모리 구현으로 대체 가능). */
export interface QualityStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 품질 결정에 쓰는 기기 성능 힌트. */
export interface DeviceHint {
  devicePixelRatio: number;
  hardwareConcurrency: number;
}

const STORAGE_KEY = 'rc-quality';

function isQualityLevel(v: string | null): v is QualityLevel {
  return v === 'low' || v === 'high';
}

/** localStorage에 저장된 품질 레벨을 읽는다. 없거나 접근 불가하면 null. */
export function readStoredQualityLevel(storage: QualityStorage): QualityLevel | null {
  try {
    const v = storage.getItem(STORAGE_KEY);
    return isQualityLevel(v) ? v : null;
  } catch {
    return null;
  }
}

/** 품질 레벨을 localStorage에 저장한다. 저장 불가 환경(프라이빗 모드 등)은 조용히 무시한다. */
export function storeQualityLevel(storage: QualityStorage, level: QualityLevel): void {
  try {
    storage.setItem(STORAGE_KEY, level);
  } catch {
    // 저장 불가 환경 무시
  }
}

/** 저장값이 없을 때 기본값: 고해상도 디스플레이(dpr>1.5)이거나 코어 8개 이상이면 high, 아니면 low. */
export function detectDefaultQualityLevel(hint: DeviceHint): QualityLevel {
  return hint.devicePixelRatio > 1.5 || hint.hardwareConcurrency >= 8 ? 'high' : 'low';
}

/** 저장값 우선, 없으면 기기 휴리스틱으로 품질 레벨을 결정한다. */
export function resolveQualityLevel(storage: QualityStorage, hint: DeviceHint): QualityLevel {
  return readStoredQualityLevel(storage) ?? detectDefaultQualityLevel(hint);
}

/** 품질 레벨로부터 전체 QualityConfig를 만든다. */
export function buildQualityConfig(level: QualityLevel, hint: DeviceHint): QualityConfig {
  if (level === 'low') {
    return {
      level,
      pixelRatio: 1,
      antialias: false,
      postProcessing: false,
      msaaSamples: 0,
      shadowMapSize: 0,
      hairspringTubeSegments: 80,
      gongTubeSegments: 60,
      hardwareSegments: 10,
      partDetail: 0.5,
      dialCanvasScale: 0.5,
      panelThrottleMs: 500,
      stencilCutawayCaps: false,
      surfaceFinish: false,
    };
  }
  return {
    level,
    pixelRatio: Math.min(hint.devicePixelRatio, 2),
    antialias: false,
    postProcessing: true,
    msaaSamples: 4,
    shadowMapSize: 2048,
    hairspringTubeSegments: 220,
    gongTubeSegments: 120,
    hardwareSegments: 24,
    partDetail: 1,
    dialCanvasScale: 1,
    panelThrottleMs: 100,
    stencilCutawayCaps: true,
    surfaceFinish: true,
  };
}
