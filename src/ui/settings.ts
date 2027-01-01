// 모드 막대 끝의 톱니바퀴를 누르면 열리는 설정 메뉴(소리, 언어, 화질)
import type { ChimePlayer } from '../audio/westminster';
import { getLang, storeLang, type Lang } from '../core/i18n';
import type { QualityLevel } from '../core/quality';
import { t } from '../i18n/ui';
import { range, segment, toggle } from './controls';
import { el } from './modeStyle';

const GEAR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">'
  + '<circle cx="12" cy="12" r="3.1"/><path d="M10.3 2.8h3.4l.5 2.7 1.9.8 2.3-1.6 2.4 2.4-1.6 2.3.8 1.9 2.7.5v3.4l-2.7.5-.8 1.9 1.6 2.3-2.4 2.4-2.3-1.6-1.9.8-.5 2.7h-3.4l-.5-2.7-1.9-.8-2.3 1.6-2.4-2.4 1.6-2.3-.8-1.9-2.7-.5v-3.4l2.7-.5.8-1.9-1.6-2.3 2.4-2.4 2.3 1.6 1.9-.8z" transform="translate(1.2 1.2) scale(.9)"/></svg>';

export interface SettingsDeps {
  chime: ChimePlayer;
  qualityLevel: QualityLevel;
  /** 저장하고 새로 고친다. */
  onQualityChange: (level: QualityLevel) => void;
}

export class SettingsMenu {
  private readonly root = el('div', 'wx wx-glass wx-settings');
  private readonly gear = el('button', 'wx-gear');
  private readonly mute;

  /** @param bar 톱니바퀴를 붙일 모드 막대. */
  constructor(bar: HTMLElement, private readonly deps: SettingsDeps) {
    const { chime } = deps;
    this.gear.innerHTML = GEAR;
    this.gear.setAttribute('aria-label', t('settings'));
    this.gear.title = t('settings');
    this.gear.addEventListener('click', () => this.show(Boolean(this.root.hidden)));
    bar.append(this.gear);

    const volume = range(t('labelVolume'), [0, 100], '%', (v) => { chime.volume = v / 100; });
    volume.sync(chime.volume * 100);
    this.mute = toggle(t('mute'), () => {
      chime.muted = !chime.muted;
      this.mute.sync(chime.muted);
    });
    const language = segment<Lang>(t('sectionLanguage'), [['ko', t('langKo')], ['en', t('langEn')]], (lang) => {
      if (lang === getLang()) return;
      storeLang(window.localStorage, lang);
      location.reload();
    });
    language.sync(getLang());
    const quality = segment<QualityLevel>(t('sectionQuality'), [['low', t('qualityLow')], ['high', t('qualityHigh')]], (level) => {
      if (level !== deps.qualityLevel) deps.onQualityChange(level);
    });
    quality.sync(deps.qualityLevel);

    this.root.append(
      volume.root, this.mute.root,
      el('h3', 'wx-cap', t('sectionLanguage')), language.root,
      el('h3', 'wx-cap', t('sectionQuality')), quality.root,
      el('p', 'wx-note', t('hintReload')),
    );
    this.show(false);
    document.body.append(this.root);
    document.addEventListener('pointerdown', (ev) => {
      const at = ev.target as Node;
      if (!this.root.contains(at) && !this.gear.contains(at)) this.show(false);
    }, true);
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') this.show(false); });
  }

  private show(open: boolean): void {
    this.root.hidden = !open;
    this.gear.setAttribute('aria-expanded', String(open));
    // 돌려 보기가 잠시 소리를 끄기도 한다.
    this.mute.sync(this.deps.chime.muted);
  }
}
