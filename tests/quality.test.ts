// 품질 프리셋 결정 로직(localStorage 저장값/기기 휴리스틱/설정값 산출) 검증
import { describe, it, expect } from 'vitest';
import {
  readStoredQualityLevel, storeQualityLevel, detectDefaultQualityLevel,
  resolveQualityLevel, buildQualityConfig, QualityStorage,
} from '../src/core/quality';

function memoryStorage(initial: Record<string, string> = {}): QualityStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => { map.set(k, v); },
  };
}

describe('detectDefaultQualityLevel', () => {
  it('고해상도 디스플레이(dpr>1.5)면 high다', () => {
    expect(detectDefaultQualityLevel({ devicePixelRatio: 2, hardwareConcurrency: 2 })).toBe('high');
  });

  it('코어 8개 이상이면 high다', () => {
    expect(detectDefaultQualityLevel({ devicePixelRatio: 1, hardwareConcurrency: 8 })).toBe('high');
  });

  it('저해상도·저코어면 low다', () => {
    expect(detectDefaultQualityLevel({ devicePixelRatio: 1, hardwareConcurrency: 4 })).toBe('low');
  });

  it('경계값 dpr=1.5는 초과가 아니므로 low다', () => {
    expect(detectDefaultQualityLevel({ devicePixelRatio: 1.5, hardwareConcurrency: 4 })).toBe('low');
  });
});

describe('readStoredQualityLevel / storeQualityLevel', () => {
  it('저장된 값이 없으면 null이다', () => {
    expect(readStoredQualityLevel(memoryStorage())).toBeNull();
  });

  it('저장 후 그대로 읽힌다', () => {
    const storage = memoryStorage();
    storeQualityLevel(storage, 'low');
    expect(readStoredQualityLevel(storage)).toBe('low');
    storeQualityLevel(storage, 'high');
    expect(readStoredQualityLevel(storage)).toBe('high');
  });

  it('유효하지 않은 저장값은 null로 취급한다', () => {
    expect(readStoredQualityLevel(memoryStorage({ 'rc-quality': 'ultra' }))).toBeNull();
  });

  it('getItem이 예외를 던지면 null을 돌려준다', () => {
    const storage: QualityStorage = {
      getItem: () => { throw new Error('접근 불가'); },
      setItem: () => { throw new Error('접근 불가'); },
    };
    expect(readStoredQualityLevel(storage)).toBeNull();
    expect(() => storeQualityLevel(storage, 'high')).not.toThrow();
  });
});

describe('resolveQualityLevel', () => {
  it('저장값이 있으면 휴리스틱보다 우선한다', () => {
    const storage = memoryStorage({ 'rc-quality': 'low' });
    expect(resolveQualityLevel(storage, { devicePixelRatio: 3, hardwareConcurrency: 16 })).toBe('low');
  });

  it('저장값이 없으면 휴리스틱을 쓴다', () => {
    const storage = memoryStorage();
    expect(resolveQualityLevel(storage, { devicePixelRatio: 1, hardwareConcurrency: 2 })).toBe('low');
    expect(resolveQualityLevel(storage, { devicePixelRatio: 2, hardwareConcurrency: 2 })).toBe('high');
  });
});

describe('buildQualityConfig', () => {
  it('low는 escapement/gong 세그먼트를 줄이고 캔버스를 절반으로 낮추며 후처리·그림자를 끈다', () => {
    const cfg = buildQualityConfig('low', { devicePixelRatio: 2, hardwareConcurrency: 16 });
    expect(cfg.pixelRatio).toBe(1);
    expect(cfg.antialias).toBe(false);
    expect(cfg.postProcessing).toBe(false);
    expect(cfg.msaaSamples).toBe(0);
    expect(cfg.shadowMapSize).toBe(0);
    expect(cfg.hairspringTubeSegments).toBe(80);
    expect(cfg.gongTubeSegments).toBe(60);
    expect(cfg.hardwareSegments).toBe(10);
    expect(cfg.partDetail).toBe(0.5);
    expect(cfg.dialCanvasScale).toBe(0.5);
    expect(cfg.panelThrottleMs).toBe(500);
    expect(cfg.stencilCutawayCaps).toBe(false);
  });

  it('표면 마감 셰이더는 high에서만 켠다', () => {
    expect(buildQualityConfig('low', { devicePixelRatio: 2, hardwareConcurrency: 16 }).surfaceFinish).toBe(false);
    expect(buildQualityConfig('high', { devicePixelRatio: 1, hardwareConcurrency: 16 }).surfaceFinish).toBe(true);
  });

  it('high는 현행 값(220/120/1x/100ms/캡on)을 유지하고 pixelRatio를 dpr과 2 중 작은 값으로 잡는다', () => {
    const cfg = buildQualityConfig('high', { devicePixelRatio: 3, hardwareConcurrency: 16 });
    expect(cfg.pixelRatio).toBe(2);
    expect(cfg.hairspringTubeSegments).toBe(220);
    expect(cfg.gongTubeSegments).toBe(120);
    expect(cfg.hardwareSegments).toBe(24);
    expect(cfg.partDetail).toBe(1);
    expect(cfg.dialCanvasScale).toBe(1);
    expect(cfg.panelThrottleMs).toBe(100);
    expect(cfg.stencilCutawayCaps).toBe(true);
  });

  it('high는 후처리(MSAA 4x)와 2048 그림자를 켜고, 캔버스 자체 MSAA는 컴포저가 대신하므로 끈다', () => {
    const cfg = buildQualityConfig('high', { devicePixelRatio: 1, hardwareConcurrency: 16 });
    expect(cfg.postProcessing).toBe(true);
    expect(cfg.msaaSamples).toBe(4);
    expect(cfg.shadowMapSize).toBe(2048);
    expect(cfg.antialias).toBe(false);
  });

  it('high에서 dpr이 2 미만이면 그 값을 그대로 쓴다', () => {
    const cfg = buildQualityConfig('high', { devicePixelRatio: 1.25, hardwareConcurrency: 16 });
    expect(cfg.pixelRatio).toBe(1.25);
  });
});
