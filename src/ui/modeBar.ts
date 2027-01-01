// 화면 위 가운데의 모드 막대(감상 / 작동 원리 / 분해 / 조작)
import { t, type UIKey } from '../i18n/ui';
import { el, injectModeStyleOnce } from './modeStyle';

export type Mode = 'look' | 'explain' | 'explode' | 'operate';
const MODES: ReadonlyArray<readonly [Mode, UIKey]> = [['look', 'modeLook'], ['explain', 'modeExplain'], ['explode', 'modeExplode'], ['operate', 'modeOperate']];

export class ModeBar {
  private readonly buttons = new Map<Mode, HTMLButtonElement>();
  private current: Mode = 'look';
  readonly root = el('nav', 'wx wx-glass wx-modes');

  /** @param onChange 모드가 바뀌면 떠나는 모드와 새 모드로 부른다. */
  constructor(private readonly onChange: (to: Mode, from: Mode) => void) {
    injectModeStyleOnce();
    for (const [mode, label] of MODES) {
      const button = el('button', '', t(label));
      button.addEventListener('click', () => this.set(mode));
      this.buttons.set(mode, button);
      this.root.append(button);
    }
    document.body.append(this.root);
    this.sync();
  }

  get mode(): Mode {
    return this.current;
  }

  set(mode: Mode): void {
    if (mode === this.current) return;
    const from = this.current;
    this.current = mode;
    this.sync();
    this.onChange(mode, from);
  }

  private sync(): void {
    for (const [mode, button] of this.buttons) button.setAttribute('aria-pressed', String(mode === this.current));
  }
}
