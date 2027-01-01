// 모드 막대와 그 아래 모든 패널·설명 창의 스타일(어두운 반투명 바탕, 금색은 지금 힘이 지나는 곳에만)
const STYLE_ID = 'wx-style';

export function injectModeStyleOnce(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .wx {
      --wx-bg: rgba(20, 21, 24, 0.78); --wx-line: rgba(255, 255, 255, 0.09); --wx-fill: rgba(255, 255, 255, 0.08);
      --wx-text: #f4f2ec; --wx-dim: #b3b0a7; --wx-gold: #e2ae52;
      position: fixed; z-index: 1100; color: var(--wx-text);
      font-family: "Pretendard Variable", Pretendard, "Segoe UI Variable Text", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif;
      font-size: 14px; line-height: 1.55; word-break: keep-all;
    }
    .wx-glass { background: var(--wx-bg); backdrop-filter: blur(22px) saturate(1.2); -webkit-backdrop-filter: blur(22px) saturate(1.2); border: 1px solid var(--wx-line); }
    .wx button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; text-align: inherit; }
    .wx button:focus-visible, .wx input:focus-visible { outline: 2px solid var(--wx-gold); outline-offset: 2px; }
    .wx[hidden], .wx [hidden] { display: none !important; }

    .wx-modes { top: 18px; left: 50%; transform: translateX(-50%); display: flex; padding: 4px; border-radius: 999px; }
    .wx-modes button { padding: 8px 20px; border-radius: 999px; color: var(--wx-dim); white-space: nowrap; transition: background 0.15s, color 0.15s; }
    .wx-modes button:hover { color: var(--wx-text); }
    .wx-modes button[aria-pressed="true"] { background: var(--wx-text); color: #17181b; font-weight: 600; }

    .wx-explain { top: 18px; right: 18px; bottom: 18px; width: 348px; border-radius: 20px; display: flex; flex-direction: column; overflow: hidden; }
    .wx-scroll { flex: 1; overflow-y: auto; padding: 0 22px 8px; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.2) transparent; }
    .wx-topics { display: flex; flex-wrap: wrap; gap: 6px; padding: 22px 22px 18px; }
    .wx-topics button { padding: 6px 14px; border-radius: 999px; background: var(--wx-fill); color: var(--wx-dim); }
    .wx-topics button:hover { color: var(--wx-text); }
    .wx-topics button[aria-pressed="true"] { background: var(--wx-text); color: #17181b; font-weight: 600; }
    .wx-title { margin: 0 0 6px; font-size: 24px; line-height: 1.3; font-weight: 650; letter-spacing: -0.01em; }
    .wx-summary { margin: 0 0 20px; color: var(--wx-dim); font-size: 15px; }

    .wx-steps { list-style: none; margin: 0; padding: 0; position: relative; }
    .wx-steps::before { content: ""; position: absolute; left: 14px; top: 22px; bottom: 22px; width: 1px; background: rgba(255,255,255,0.18); }
    .wx-step { display: grid; grid-template-columns: 29px 1fr; gap: 0 12px; width: 100%; padding: 9px 0; }
    .wx-num, .wx-label {
      display: grid; place-items: center; box-sizing: border-box; width: 29px; height: 29px; border-radius: 50%;
      background: #2a2b2f; border: 1px solid rgba(255,255,255,0.22); font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums;
    }
    .wx-num { position: relative; }
    .wx-step-title { padding-top: 3px; font-size: 15px; font-weight: 550; color: var(--wx-dim); }
    .wx-step:hover .wx-step-title { color: var(--wx-text); }
    .wx-step-body { grid-column: 2; margin: 4px 0 2px; color: var(--wx-text); }
    .wx-step[aria-pressed="true"] .wx-step-title { color: var(--wx-gold); font-weight: 650; }

    .wx-foot { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 14px 22px 20px; border-top: 1px solid var(--wx-line); }
    .wx-foot button { padding: 11px 8px; border-radius: 12px; background: var(--wx-fill); text-align: center; font-weight: 550; }
    .wx-foot button:hover { background: rgba(255,255,255,0.14); }
    .wx-foot button[aria-pressed="true"] { background: var(--wx-text); color: #17181b; }
    .wx-foot .wx-wide { grid-column: 1 / -1; }
    .wx-note { grid-column: 1 / -1; margin: 2px 0 0; color: var(--wx-dim); font-size: 13px; }

    .wx-depth { left: calc((100vw - 366px) / 2); bottom: 22px; transform: translateX(-50%); width: min(460px, calc(100vw - 420px)); padding: 14px 24px 12px; border-radius: 18px; box-sizing: border-box; }
    .wx-depth input { display: block; width: 100%; margin: 0; accent-color: var(--wx-text); cursor: pointer; }
    .wx-depth-marks { display: flex; justify-content: space-between; margin: 6px -12px 0; }
    .wx-depth-marks button { flex: 0 0 auto; padding: 2px 0; font-size: 13px; color: var(--wx-dim); }
    .wx-depth-marks button:hover, .wx-depth-marks button[aria-pressed="true"] { color: var(--wx-text); }

    .wx-labels { inset: 0; z-index: 900; pointer-events: none; overflow: hidden; }
    .wx .wx-label { position: absolute; left: -15px; top: -15px; padding: 0; pointer-events: auto; background: rgba(28,29,33,0.9); box-shadow: 0 2px 8px rgba(0,0,0,0.45); text-align: center; }
    .wx-step[aria-pressed="true"] .wx-num, .wx .wx-label.wx-on { background: var(--wx-gold); border-color: var(--wx-gold); color: #1b1406; }
    .wx-label.wx-on { z-index: 1; }

    .wx-layers .wx-summary { margin-bottom: 14px; font-size: 14px; }
    .wx-layers .wx-step { padding: 4px 0; }
    .wx-layers .wx-num { width: 25px; height: 25px; font-size: 12px; }
    .wx-layers .wx-step { grid-template-columns: 25px 1fr; }
    .wx-layers .wx-steps::before { left: 12px; }
    .wx-layers .wx-step-title { padding-top: 1px; font-size: 14px; }
    .wx-foot button:disabled { opacity: 0.35; cursor: default; }
    .wx-foot button:disabled:hover { background: var(--wx-fill); }
    .wx-labels svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .wx-labels line { stroke: rgba(255,255,255,0.32); stroke-width: 1; }
    .wx-labels.wx-hide { visibility: hidden; }
    .wx .wx-tag { position: absolute; left: 0; top: -22px; padding: 0 6px; transform-origin: 0 100%; pointer-events: auto; color: var(--wx-dim); font-size: 13px; line-height: 22px; white-space: nowrap; text-shadow: 0 1px 4px #000; }
    .wx-labels.wx-hide .wx-tag { pointer-events: none; }
    .wx .wx-tag:hover, .wx .wx-tag.wx-on { color: var(--wx-gold); }

    .wx-settings, .wx-tip { --wx-bg: rgba(20, 21, 24, 0.93); }
    .wx-gear { display: grid; place-items: center; }
    .wx-gear[aria-expanded="true"] { color: var(--wx-text); }
    .wx-settings { top: 72px; left: 50%; transform: translateX(-50%); z-index: 1200; box-sizing: border-box; width: min(320px, calc(100vw - 24px)); padding: 16px 22px; border-radius: 18px; }

    .wx-operate .wx-scroll { padding-bottom: 22px; }
    .wx-operate .wx-summary { font-size: 14px; }
    .wx-big { margin: -6px 0 12px; font-size: 40px; line-height: 1.2; font-weight: 300; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; }
    .wx-cap { margin: 24px 0 8px; font-size: 13px; font-weight: 600; color: var(--wx-dim); }
    .wx-seg { display: flex; gap: 2px; padding: 3px; border-radius: 12px; background: var(--wx-fill); }
    .wx-seg button { flex: 1; padding: 7px 4px; border-radius: 9px; text-align: center; color: var(--wx-dim); }
    .wx-seg button:hover { color: var(--wx-text); }
    .wx-seg button[aria-pressed="true"] { background: var(--wx-text); color: #17181b; font-weight: 600; }
    .wx .wx-btn { display: block; width: 100%; margin: 10px 0 0; padding: 10px 8px; border-radius: 12px; background: var(--wx-fill); text-align: center; font-weight: 550; }
    .wx .wx-btn:hover { background: rgba(255,255,255,0.14); }
    .wx .wx-btn[aria-pressed="true"] { background: var(--wx-text); color: #17181b; }
    .wx .wx-btn:disabled { opacity: 0.35; cursor: default; }
    .wx-buttons { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px; }
    .wx-buttons.wx-wrap { grid-auto-flow: row; grid-template-columns: repeat(3, 1fr); }
    .wx .wx-buttons .wx-btn { margin: 0; }
    .wx-operate .wx-note { margin-top: 8px; }
    .wx-warn { margin: 0 0 12px; color: #f0a08c; font-size: 13px; }
    .wx-line { display: flex; align-items: center; justify-content: space-between; gap: 14px; width: 100%; min-height: 44px; }
    .wx .wx-switch { padding: 0; }
    .wx-note + .wx-switch { margin-top: 10px; }
    .wx-line select, .wx-line input { box-sizing: border-box; max-width: 170px; padding: 7px 10px; border: 0; border-radius: 10px; background: #2f3035; color: var(--wx-text); font: inherit; color-scheme: dark; }
    .wx select:focus-visible { outline: 2px solid var(--wx-gold); outline-offset: 2px; }
    .wx-track { flex: none; position: relative; width: 42px; height: 25px; border-radius: 999px; background: rgba(255,255,255,0.18); transition: background 0.15s; }
    .wx-track::after { content: ""; position: absolute; left: 3px; top: 3px; width: 19px; height: 19px; border-radius: 50%; background: var(--wx-text); transition: transform 0.15s, background 0.15s; }
    .wx-switch[aria-checked="true"] .wx-track { background: var(--wx-text); }
    .wx-switch[aria-checked="true"] .wx-track::after { transform: translateX(17px); background: #17181b; }
    .wx-range { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; padding: 8px 0; }
    .wx-range input { grid-column: 1 / -1; width: 100%; margin: 0; accent-color: var(--wx-text); cursor: pointer; }
    .wx-reading { color: var(--wx-dim); font-variant-numeric: tabular-nums; }
    .wx-spring + .wx-spring { margin-top: 18px; padding-top: 12px; border-top: 1px solid var(--wx-line); }
    .wx-spring strong { font-size: 15px; font-weight: 600; }
    .wx-gauge { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.12); overflow: hidden; }
    .wx-gauge div { height: 100%; border-radius: 3px; background: var(--wx-gold); }
    .wx fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    .wx fieldset:disabled { opacity: 0.35; }
    .wx fieldset:disabled button { cursor: default; }
    .wx details { margin-top: 12px; }
    .wx summary { padding: 8px 0; color: var(--wx-dim); cursor: pointer; }
    .wx summary:hover { color: var(--wx-text); }

    .wx-tip { box-sizing: border-box; z-index: 2000; width: max-content; max-width: min(300px, calc(100vw - 24px)); padding: 16px 18px; border-radius: 16px; pointer-events: none; }
    .wx-tip h3 { margin: 0 0 4px; font-size: 16px; line-height: 1.35; font-weight: 650; }
    .wx-tip p { margin: 0; color: var(--wx-dim); }
    .wx-tip button { margin-top: 12px; padding: 7px 14px; border-radius: 999px; background: var(--wx-text); color: #17181b; font-weight: 600; pointer-events: auto; }

    @media (max-width: 760px) {
      .wx-modes { top: 10px; }
      .wx-modes button { padding: 7px 9px; }
      .wx-settings { top: 62px; }
      .wx .wx-tag { font-size: 11px; }
      .wx-explain { top: auto; left: 0; right: 0; bottom: 0; width: auto; height: 46vh; border-radius: 20px 20px 0 0; }
      .wx-scroll { padding: 0 18px 4px; }
      .wx-topics { padding: 14px 18px 12px; }
      .wx-title { font-size: 20px; }
      .wx-foot { padding: 10px 18px 14px; }
      .wx-depth { left: 50%; bottom: calc(46vh + 10px); width: calc(100vw - 24px); padding: 10px 20px 8px; }
    }
  `;
  document.head.appendChild(style);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  if (node instanceof HTMLButtonElement) node.type = 'button';
  return node;
}
