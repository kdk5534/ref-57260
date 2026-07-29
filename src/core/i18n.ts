// UI 언어(한국어/English) 선택 — localStorage 저장값 + navigator.language로 부팅 시 결정한다
export type Lang = 'ko' | 'en';

/** localStorage 접근을 추상화한다 (테스트에서 인메모리 구현으로 대체 가능). */
export interface LangStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const STORAGE_KEY = 'rc-lang';

function isLang(v: string | null): v is Lang {
  return v === 'ko' || v === 'en';
}

/** localStorage에 저장된 언어를 읽는다. 없거나 접근 불가하면 null. */
export function readStoredLang(storage: LangStorage): Lang | null {
  try {
    const v = storage.getItem(STORAGE_KEY);
    return isLang(v) ? v : null;
  } catch {
    return null;
  }
}

/** 언어를 localStorage에 저장한다. 저장 불가 환경(프라이빗 모드 등)은 조용히 무시한다. */
export function storeLang(storage: LangStorage, lang: Lang): void {
  try {
    storage.setItem(STORAGE_KEY, lang);
  } catch {
    // 저장 불가 환경 무시
  }
}

/** 저장값이 없을 때 기본값: navigator.language가 'ko'로 시작하면 ko, 아니면 en. */
export function detectDefaultLang(navigatorLanguage: string): Lang {
  return navigatorLanguage.startsWith('ko') ? 'ko' : 'en';
}

/** 저장값 우선, 없으면 브라우저 언어로 언어를 결정한다. */
export function resolveLang(storage: LangStorage, navigatorLanguage: string): Lang {
  return readStoredLang(storage) ?? detectDefaultLang(navigatorLanguage);
}

let currentLang: Lang = 'ko';

/** 부트스트랩에서 한 번 호출해 현재 언어를 모듈 상태로 고정한다. */
export function initLang(lang: Lang): void {
  currentLang = lang;
}

/** 현재 언어를 반환한다. */
export function getLang(): Lang {
  return currentLang;
}
