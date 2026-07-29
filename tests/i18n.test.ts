// 언어 선택(resolveLang/storeLang) 및 UI 딕셔너리(KO/EN 키 집합 일치) 검증
import { describe, it, expect } from 'vitest';
import { readStoredLang, storeLang, detectDefaultLang, resolveLang, LangStorage } from '../src/core/i18n';

function memoryStorage(initial: Record<string, string> = {}): LangStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => { map.set(k, v); },
  };
}

describe('detectDefaultLang', () => {
  it("navigator.language가 'ko'로 시작하면 ko다", () => {
    expect(detectDefaultLang('ko-KR')).toBe('ko');
    expect(detectDefaultLang('ko')).toBe('ko');
  });

  it('그 외에는 en이다', () => {
    expect(detectDefaultLang('en-US')).toBe('en');
    expect(detectDefaultLang('ja-JP')).toBe('en');
  });
});

describe('readStoredLang / storeLang', () => {
  it('저장된 값이 없으면 null이다', () => {
    expect(readStoredLang(memoryStorage())).toBeNull();
  });

  it('저장 후 그대로 읽힌다', () => {
    const storage = memoryStorage();
    storeLang(storage, 'en');
    expect(readStoredLang(storage)).toBe('en');
    storeLang(storage, 'ko');
    expect(readStoredLang(storage)).toBe('ko');
  });

  it('유효하지 않은 저장값은 null로 취급한다', () => {
    expect(readStoredLang(memoryStorage({ 'rc-lang': 'fr' }))).toBeNull();
  });

  it('getItem이 예외를 던지면 null을 돌려준다', () => {
    const storage: LangStorage = {
      getItem: () => { throw new Error('접근 불가'); },
      setItem: () => { throw new Error('접근 불가'); },
    };
    expect(readStoredLang(storage)).toBeNull();
    expect(() => storeLang(storage, 'en')).not.toThrow();
  });
});

describe('resolveLang', () => {
  it('저장값이 있으면 브라우저 언어보다 우선한다', () => {
    const storage = memoryStorage({ 'rc-lang': 'en' });
    expect(resolveLang(storage, 'ko-KR')).toBe('en');
  });

  it('저장값이 없으면 브라우저 언어를 쓴다', () => {
    const storage = memoryStorage();
    expect(resolveLang(storage, 'ko-KR')).toBe('ko');
    expect(resolveLang(storage, 'en-US')).toBe('en');
  });
});

describe('UI 딕셔너리(KO/EN)', () => {
  it('KO/EN 키 집합이 정확히 일치한다', async () => {
    const { UI_KO, UI_EN, t } = await import('../src/i18n/ui');
    const { initLang } = await import('../src/core/i18n');

    const koKeys = Object.keys(UI_KO).sort();
    const enKeys = Object.keys(UI_EN).sort();
    expect(koKeys.length).toBeGreaterThan(0);
    expect(enKeys).toEqual(koKeys);

    // 각 키가 실제로 KO/EN 둘 다에서 빈 문자열이 아닌 값을 돌려주는지도 확인한다.
    for (const lang of ['ko', 'en'] as const) {
      initLang(lang);
      for (const key of koKeys) {
        expect(t(key as never)).toBeTruthy();
      }
    }
  });
});
