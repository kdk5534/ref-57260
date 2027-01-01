// 제어판과 설정 메뉴가 함께 쓰는 조작 부품(나란한 단추, 스위치, 슬라이더, 목록)
import { el } from './modeStyle';

/** 화면에 그리는 조작 부품. sync로 지금 값을 비춘다. */
export interface Control<T> {
  root: HTMLElement;
  sync: (value: T) => void;
}

export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function button(label: string, onClick: () => void): HTMLButtonElement {
  const node = el('button', 'wx-btn', label);
  node.addEventListener('click', onClick);
  return node;
}

/** 여럿 가운데 하나를 고르는 나란한 단추. */
export function segment<T>(label: string, options: ReadonlyArray<readonly [T, string]>, onPick: (value: T) => void): Control<T | null> {
  const root = el('div', 'wx-seg');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', label);
  const buttons = options.map(([value, text]) => {
    const node = el('button', '', text);
    node.addEventListener('click', () => onPick(value));
    root.append(node);
    return [value, node] as const;
  });
  return { root, sync: (value) => { for (const [v, node] of buttons) node.setAttribute('aria-pressed', String(v === value)); } };
}

export function toggle(label: string, onClick: () => void): Control<boolean> {
  const root = el('button', 'wx-line wx-switch');
  root.setAttribute('role', 'switch');
  root.append(el('span', '', label), el('span', 'wx-track'));
  root.addEventListener('click', onClick);
  return { root, sync: (on) => root.setAttribute('aria-checked', String(on)) };
}

export function range(label: string, [min, max]: readonly [number, number], unit: string, onInput: (value: number) => void): Control<number> {
  const root = el('label', 'wx-range');
  const input = el('input');
  Object.assign(input, { type: 'range', min: String(min), max: String(max) });
  const reading = el('span', 'wx-reading');
  const show = (): void => setText(reading, `${input.value}${unit}`);
  input.addEventListener('input', () => {
    show();
    onInput(Number(input.value));
  });
  root.append(el('span', '', label), reading, input);
  return {
    root,
    sync: (value) => {
      input.value = String(Math.round(value));
      show();
    },
  };
}

export function choice<T>(label: string, options: ReadonlyArray<readonly [T, string]>, onPick: (value: T) => void): Control<T> {
  const root = el('label', 'wx-line');
  const select = el('select');
  for (const [i, [, text]] of options.entries()) select.append(new Option(text, String(i)));
  select.addEventListener('change', () => onPick(options[Number(select.value)][0]));
  root.append(el('span', '', label), select);
  return { root, sync: (value) => { select.value = String(options.findIndex(([v]) => v === value)); } };
}
