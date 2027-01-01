// 우측 고정 한국어 컨트롤 패널 (뷰/시간/태엽/크로노그래프/소네리/알람/도시/사운드 8개 섹션)
import * as THREE from 'three';
import { AppState } from '../appState';
import { ViewController, ViewPreset } from '../interaction/viewModes';
import { PartPicker } from '../interaction/picking';
import type { WindJob } from '../interaction/crown';
import { ChimePlayer } from '../audio/westminster';
import { WORLD_CITIES } from '../core/cities';
import { SonnerieMode, AlarmSound } from '../core/striking';
import type { CrownPosition } from '../core/timeEngine';
import { zonedParts } from '../core/timezone';
import { QualityLevel } from '../core/quality';
import { getLang, storeLang, Lang } from '../core/i18n';
import { t } from '../i18n/ui';
import { CutawayController, AxisPreset } from '../interaction/cutaway';
import { GroupSoloController, SoloSelection } from '../interaction/groupSolo';
import { MovementKinematics } from '../movement/kinematics';

const PANEL_STYLE_ID = 'rc-panel-style';
/** 크라운이 선 자리의 이름. */
const CROWN_LABELS = { winding: 'crownWind', zone: 'crownSetZone', setting: 'crownSetTime' } as const satisfies Record<CrownPosition, string>;

export interface PanelDeps {
  app: AppState;
  /** 파워리저브 게이지 3개를 차동 캐리어 출력(kinematics.powerReserveReadout)에서 읽는다. */
  kinematics: MovementKinematics;
  view: ViewController;
  picker: PartPicker;
  chime: ChimePlayer;
  /** 미닛 리피터 재생 트리거 (striking/wiring.ts). */
  /** 크라운을 turns바퀴 감는다. */
  wind: (job: WindJob, turns: number) => void;
  /** 크라운을 다음 자리로 당기거나 밀어 넣는다. */
  pullCrown: () => void;
  /** 크라운으로 제2시간대의 도시와 시침을 맞춘다. */
  setSecondCity: (city: (typeof WORLD_CITIES)[number]) => void;
  triggerRepeater: () => void;
  /** 도시 변경처럼 재드로우 키에 반영되지 않는 변경 후 다이얼을 강제로 다시 그린다. */
  forceDialRedraw: () => void;
  /** 오너 도시 변경 훅. 천문 기구의 일출·일몰 캠을 도시별로 다시 깎는다. */
  onOwnerCityChange?: (city: (typeof WORLD_CITIES)[number]) => void;
  /** 히브리력 프로그램 휠(19년 창)을 벗어났는지. true면 시간 섹션에 재조정 경고를 띄운다. */
  hebrewOutOfWindow?: () => boolean;
  /** 현재 품질 레벨. 변경 시 저장 + location.reload()까지 처리하는 콜백을 호출한다. */
  qualityLevel: QualityLevel;
  onQualityChange: (level: QualityLevel) => void;
  cutaway: CutawayController;
  /** 단면 기즈모(PlaneHelper) — 체크박스로 표시 여부만 토글한다. */
  cutawayGizmo: THREE.Object3D;
  groupSolo: GroupSoloController;
  /** core/quality.ts의 panelThrottleMs. update() 스로틀 주기(ms)로 쓴다. */
  panelThrottleMs: number;
}

function pad2(n: number): string {
  return n < 10 ? `0${Math.floor(n)}` : `${Math.floor(n)}`;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function fmtElapsed(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const cs = Math.floor((totalSeconds % 1) * 100);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${pad2(cs)}`;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function injectPanelStyleOnce(): void {
  if (document.getElementById(PANEL_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PANEL_STYLE_ID;
  style.textContent = `
    .rc-panel {
      position: fixed; top: 12px; right: 12px; width: 300px; max-width: 92vw;
      max-height: calc(100vh - 24px); overflow-y: auto;
      background: #0e1018f0; color: #e8e6df;
      border: 1px solid #2a2d3a; border-radius: 10px;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 12px;
      z-index: 1000; box-shadow: 0 8px 30px rgba(0,0,0,0.5);
    }
    .rc-panel-header {
      display: flex; align-items: center; justify-content: space-between;
      padding: 10px 12px; border-bottom: 1px solid #2a2d3a; cursor: pointer; user-select: none;
    }
    .rc-panel-title { color: #c9a227; font-weight: 600; font-size: 13px; letter-spacing: 0.02em; }
    .rc-panel-body { padding: 8px 12px 14px; }
    .rc-panel-body.rc-collapsed { display: none; }
    .rc-section { margin-bottom: 14px; }
    .rc-section:last-child { margin-bottom: 2px; }
    .rc-section-title {
      color: #c9a227; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em;
      margin: 0 0 6px; border-bottom: 1px solid #232633; padding-bottom: 3px;
    }
    .rc-row { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; flex-wrap: wrap; }
    .rc-btn {
      background: #1a1c26; color: #e8e6df; border: 1px solid #33384a; border-radius: 5px;
      padding: 4px 8px; font-size: 11px; cursor: pointer; flex: 1 1 auto;
    }
    .rc-btn:hover { border-color: #c9a227; }
    .rc-btn.active { background: #3a3320; border-color: #c9a227; color: #f0d888; }
    .rc-btn.small { flex: 0 0 auto; padding: 3px 7px; }
    .rc-label { color: #9aa0ad; font-size: 11px; min-width: 60px; }
    .rc-slider { flex: 1; accent-color: #c9a227; min-width: 60px; }
    .rc-select {
      flex: 1; background: #1a1c26; color: #e8e6df; border: 1px solid #33384a;
      border-radius: 5px; padding: 3px 4px; font-size: 11px;
    }
    .rc-value { color: #e8e6df; font-size: 11px; min-width: 32px; text-align: right; }
    .rc-gauge { flex: 1; height: 8px; background: #1a1c26; border-radius: 4px; overflow: hidden; border: 1px solid #262a38; }
    .rc-gauge-fill { height: 100%; background: #4a7a2e; }
    .rc-gauge-fill.empty { background: #8a1c1c; }
    .rc-badge { color: #e05c5c; font-size: 10px; }
    .rc-time { font-size: 17px; color: #f0e6c8; font-variant-numeric: tabular-nums; }
    .rc-disabled { opacity: 0.4; pointer-events: none; }
    .rc-hint { color: #6b7280; font-size: 10px; margin: -2px 0 6px; }
  `;
  document.head.appendChild(style);
}

interface GaugeRefs {
  fill: HTMLDivElement;
  pct: HTMLSpanElement;
  badge: HTMLSpanElement;
  /** 직전에 그린 퍼센트 텍스트 (변경 시에만 textContent 대입). */
  lastPctText: string;
}

interface ToggleBtnRef<T> {
  el: HTMLButtonElement;
  value: T;
}

export class Panel {
  readonly root: HTMLElement;
  private readonly deps: PanelDeps;

  private readonly timeText: HTMLSpanElement;
  private readonly crownLabel: HTMLSpanElement;
  private readonly secondSelect: HTMLSelectElement;
  /** 히브리력 프로그램 휠 유효 범위 경고. */
  private readonly hebrewWarning: HTMLDivElement;
  private readonly speedButtons: ToggleBtnRef<number>[] = [];

  private readonly movementGauge: GaugeRefs;
  private readonly strikingGauge: GaugeRefs;
  private readonly alarmGauge: GaugeRefs;

  private readonly chronoText: HTMLSpanElement;
  private readonly chronoCrownBtn: HTMLButtonElement;

  private readonly modeButtons: ToggleBtnRef<SonnerieMode>[] = [];
  private readonly nightSilenceBtn: HTMLButtonElement;

  private readonly alarmEnabledBtn: HTMLButtonElement;
  private readonly alarmSoundButtons: ToggleBtnRef<AlarmSound>[] = [];
  private readonly alarmFieldset: HTMLDivElement;
  private readonly hatchBtn: HTMLButtonElement;

  private readonly muteBtn: HTMLButtonElement;

  private readonly caseOpacitySlider: HTMLInputElement;
  private readonly dialOpacitySlider: HTMLInputElement;
  private readonly caseOpacityValue: HTMLSpanElement;
  private readonly dialOpacityValue: HTMLSpanElement;
  private readonly pickerBtn: HTMLButtonElement;
  private readonly explodeSlider: HTMLInputElement;
  private readonly explodeValue: HTMLSpanElement;

  private readonly cutawayEnabledBtn: HTMLButtonElement;
  private readonly cutawayAzimuthSlider: HTMLInputElement;
  private readonly cutawayElevationSlider: HTMLInputElement;
  private readonly cutawayOffsetSlider: HTMLInputElement;
  private readonly cutawayAzimuthValue: HTMLSpanElement;
  private readonly cutawayElevationValue: HTMLSpanElement;
  private readonly cutawayOffsetValue: HTMLSpanElement;
  private readonly cutawayGizmoCheckbox: HTMLInputElement;
  private readonly groupSelect: HTMLSelectElement;

  /** 마지막 update() 실행 시각(ms). core/quality.ts의 panelThrottleMs로 스로틀한다. */
  private lastUpdateAt = 0;
  private lastTimeText = '';
  private lastCrownLabel = '';
  private lastSecondCity: (typeof WORLD_CITIES)[number] | null = null;
  private lastChronoText = '';
  private lastChronoCrownLabel = '';
  private lastAlarmEnabledLabel = '';

  constructor(deps: PanelDeps) {
    this.deps = deps;
    injectPanelStyleOnce();

    this.root = h('div', 'rc-panel');
    const header = h('div', 'rc-panel-header');
    header.append(h('div', 'rc-panel-title', t('panelTitle')));
    const collapseBtn = h('button', 'rc-btn small', '▾');
    collapseBtn.type = 'button';
    header.appendChild(collapseBtn);
    const body = h('div', 'rc-panel-body');
    header.addEventListener('click', () => {
      const collapsed = body.classList.toggle('rc-collapsed');
      collapseBtn.textContent = collapsed ? '▸' : '▾';
    });
    this.root.append(header, body);

    // ── 1. 뷰 ──────────────────────────────────────────────────────────
    const viewSection = h('div', 'rc-section');
    viewSection.appendChild(h('div', 'rc-section-title', t('sectionView')));
    const presetRow = h('div', 'rc-row');
    const presets: Array<{ preset: ViewPreset; label: string }> = [
      { preset: 'front', label: t('viewFront') },
      { preset: 'back', label: t('viewBack') },
      { preset: 'side', label: t('viewSide') },
      { preset: 'movement', label: t('movement') },
      { preset: 'tourbillon', label: t('viewTourbillon') },
    ];
    for (const p of presets) {
      const btn = this.makeBtn(p.label, () => {
        deps.view.goTo(p.preset);
        this.syncOpacitySliders();
      });
      presetRow.appendChild(btn);
    }
    viewSection.appendChild(presetRow);

    const caseRow = h('div', 'rc-row');
    caseRow.appendChild(h('span', 'rc-label', t('labelCase')));
    this.caseOpacitySlider = document.createElement('input');
    this.caseOpacitySlider.type = 'range';
    this.caseOpacitySlider.min = '0';
    this.caseOpacitySlider.max = '100';
    this.caseOpacitySlider.value = '100';
    this.caseOpacitySlider.className = 'rc-slider';
    this.caseOpacityValue = h('span', 'rc-value', '100%');
    this.caseOpacitySlider.addEventListener('input', () => {
      const v = Number(this.caseOpacitySlider.value);
      deps.view.setCaseOpacity(v / 100);
      this.caseOpacityValue.textContent = `${v}%`;
    });
    caseRow.append(this.caseOpacitySlider, this.caseOpacityValue);
    viewSection.appendChild(caseRow);

    const dialRow = h('div', 'rc-row');
    dialRow.appendChild(h('span', 'rc-label', t('labelDial')));
    this.dialOpacitySlider = document.createElement('input');
    this.dialOpacitySlider.type = 'range';
    this.dialOpacitySlider.min = '0';
    this.dialOpacitySlider.max = '100';
    this.dialOpacitySlider.value = '100';
    this.dialOpacitySlider.className = 'rc-slider';
    this.dialOpacityValue = h('span', 'rc-value', '100%');
    this.dialOpacitySlider.addEventListener('input', () => {
      const v = Number(this.dialOpacitySlider.value);
      deps.view.setDialOpacity(v / 100);
      this.dialOpacityValue.textContent = `${v}%`;
    });
    dialRow.append(this.dialOpacitySlider, this.dialOpacityValue);
    viewSection.appendChild(dialRow);

    const explodeRow = h('div', 'rc-row');
    explodeRow.appendChild(h('span', 'rc-label', t('labelExploded')));
    this.explodeSlider = document.createElement('input');
    const explodeSlider = this.explodeSlider;
    explodeSlider.type = 'range';
    explodeSlider.min = '0';
    explodeSlider.max = '100';
    explodeSlider.value = '0';
    explodeSlider.className = 'rc-slider';
    this.explodeValue = h('span', 'rc-value', '0%');
    const explodeValue = this.explodeValue;
    explodeSlider.addEventListener('input', () => {
      const v = Number(explodeSlider.value);
      deps.view.setExplode(v / 100);
      // 분해 뷰와 단면은 상호 배타다 — 분해를 시작하면 단면을 끈다.
      if (v > 0 && deps.cutaway.enabled) {
        deps.cutaway.setEnabled(false);
        deps.cutawayGizmo.visible = false;
      }
      explodeValue.textContent = `${v}%`;
    });
    explodeRow.append(explodeSlider, explodeValue);
    viewSection.appendChild(explodeRow);

    const pickerRow = h('div', 'rc-row');
    this.pickerBtn = this.makeBtn(`${t('partInfo')} ${deps.picker.enabled ? 'ON' : 'OFF'}`, () => {
      deps.picker.enabled = !deps.picker.enabled;
      this.pickerBtn.textContent = `${t('partInfo')} ${deps.picker.enabled ? 'ON' : 'OFF'}`;
      this.pickerBtn.classList.toggle('active', deps.picker.enabled);
    });
    this.pickerBtn.classList.toggle('active', deps.picker.enabled);
    pickerRow.appendChild(this.pickerBtn);
    viewSection.appendChild(pickerRow);
    body.appendChild(viewSection);

    // ── 1-b. 단면 ──────────────────────────────────────────────────────
    const cutawaySection = h('div', 'rc-section');
    cutawaySection.appendChild(h('div', 'rc-section-title', t('sectionCutaway')));
    const cutawayToggleRow = h('div', 'rc-row');
    this.cutawayEnabledBtn = this.makeBtn(t('cutawayToggle'), () => {
      const next = !deps.cutaway.enabled;
      if (next) {
        // 단면과 분해 뷰는 상호 배타다 — 단면을 켜면 분해 뷰를 되돌린다.
        if (Number(this.explodeSlider.value) > 0) {
          this.explodeSlider.value = '0';
          this.explodeValue.textContent = '0%';
          deps.view.setExplode(0);
        }
      }
      deps.cutaway.setEnabled(next);
      deps.cutawayGizmo.visible = next && this.cutawayGizmoCheckbox.checked;
    });
    cutawayToggleRow.appendChild(this.cutawayEnabledBtn);
    cutawaySection.appendChild(cutawayToggleRow);

    const axisRow = h('div', 'rc-row');
    const axisPresets: AxisPreset[] = ['+X', '-X', '+Y', '-Y', '+Z', '-Z'];
    for (const axis of axisPresets) {
      axisRow.appendChild(this.makeBtn(axis, () => {
        deps.cutaway.setDirectionPreset(axis);
        this.syncCutawaySliders();
      }, 'small'));
    }
    cutawaySection.appendChild(axisRow);

    const azimuthRow = h('div', 'rc-row');
    azimuthRow.appendChild(h('span', 'rc-label', t('labelAzimuth')));
    this.cutawayAzimuthSlider = document.createElement('input');
    this.cutawayAzimuthSlider.type = 'range';
    this.cutawayAzimuthSlider.min = '-180';
    this.cutawayAzimuthSlider.max = '180';
    this.cutawayAzimuthSlider.value = '0';
    this.cutawayAzimuthSlider.className = 'rc-slider';
    this.cutawayAzimuthValue = h('span', 'rc-value', '0°');
    const azimuthValue = this.cutawayAzimuthValue;
    this.cutawayAzimuthSlider.addEventListener('input', () => {
      const v = Number(this.cutawayAzimuthSlider.value);
      deps.cutaway.setAzimuth(v);
      azimuthValue.textContent = `${v}°`;
    });
    azimuthRow.append(this.cutawayAzimuthSlider, azimuthValue);
    cutawaySection.appendChild(azimuthRow);

    const elevationRow = h('div', 'rc-row');
    elevationRow.appendChild(h('span', 'rc-label', t('labelElevation')));
    this.cutawayElevationSlider = document.createElement('input');
    this.cutawayElevationSlider.type = 'range';
    this.cutawayElevationSlider.min = '-90';
    this.cutawayElevationSlider.max = '90';
    this.cutawayElevationSlider.value = '0';
    this.cutawayElevationSlider.className = 'rc-slider';
    this.cutawayElevationValue = h('span', 'rc-value', '0°');
    const elevationValue = this.cutawayElevationValue;
    this.cutawayElevationSlider.addEventListener('input', () => {
      const v = Number(this.cutawayElevationSlider.value);
      deps.cutaway.setElevation(v);
      elevationValue.textContent = `${v}°`;
    });
    elevationRow.append(this.cutawayElevationSlider, elevationValue);
    cutawaySection.appendChild(elevationRow);

    const offsetRow = h('div', 'rc-row');
    offsetRow.appendChild(h('span', 'rc-label', t('labelOffset')));
    this.cutawayOffsetSlider = document.createElement('input');
    this.cutawayOffsetSlider.type = 'range';
    this.cutawayOffsetSlider.min = '-50';
    this.cutawayOffsetSlider.max = '50';
    this.cutawayOffsetSlider.value = '0';
    this.cutawayOffsetSlider.className = 'rc-slider';
    this.cutawayOffsetValue = h('span', 'rc-value', '0mm');
    const offsetValue = this.cutawayOffsetValue;
    this.cutawayOffsetSlider.addEventListener('input', () => {
      const v = Number(this.cutawayOffsetSlider.value);
      deps.cutaway.setOffset(v);
      offsetValue.textContent = `${v}mm`;
    });
    offsetRow.append(this.cutawayOffsetSlider, offsetValue);
    cutawaySection.appendChild(offsetRow);

    const invertRow = h('div', 'rc-row');
    invertRow.appendChild(this.makeBtn(t('flipNormal'), () => deps.cutaway.toggleInvert()));
    const gizmoLabel = h('label', 'rc-row');
    this.cutawayGizmoCheckbox = document.createElement('input');
    this.cutawayGizmoCheckbox.type = 'checkbox';
    this.cutawayGizmoCheckbox.checked = true;
    this.cutawayGizmoCheckbox.addEventListener('change', () => {
      deps.cutawayGizmo.visible = this.cutawayGizmoCheckbox.checked && deps.cutaway.enabled;
    });
    gizmoLabel.append(this.cutawayGizmoCheckbox, h('span', 'rc-label', t('showGizmo')));
    invertRow.appendChild(gizmoLabel);
    cutawaySection.appendChild(invertRow);
    body.appendChild(cutawaySection);

    // ── 1-c. 기구 그룹(솔로) ───────────────────────────────────────────
    const groupSection = h('div', 'rc-section');
    groupSection.appendChild(h('div', 'rc-section-title', t('sectionGroups')));
    const groupRow = h('div', 'rc-row');
    groupRow.appendChild(h('span', 'rc-label', t('labelSolo')));
    this.groupSelect = document.createElement('select');
    const { groupSelect } = this;
    groupSelect.className = 'rc-select';
    const groupOptions: Array<{ v: SoloSelection; label: string }> = [
      { v: 'all', label: t('groupAll') },
      { v: 'A', label: t('groupA') },
      { v: 'B', label: t('groupB') },
      { v: 'C', label: t('groupC') },
      { v: 'D', label: t('groupD') },
      { v: 'E', label: t('groupE') },
      { v: 'F', label: t('groupF') },
      { v: 'G', label: t('groupG') },
      { v: 'H', label: t('groupH') },
      { v: 'I', label: t('groupI') },
    ];
    for (const opt of groupOptions) {
      const el = document.createElement('option');
      el.value = opt.v;
      el.textContent = opt.label;
      groupSelect.appendChild(el);
    }
    groupSelect.addEventListener('change', () => {
      deps.groupSolo.setSelection(groupSelect.value as SoloSelection);
    });
    groupRow.appendChild(groupSelect);
    groupSection.appendChild(groupRow);

    const showBaseLabel = h('label', 'rc-row');
    const showBaseCheckbox = document.createElement('input');
    showBaseCheckbox.type = 'checkbox';
    showBaseCheckbox.checked = true;
    showBaseCheckbox.addEventListener('change', () => {
      deps.groupSolo.setShowBase(showBaseCheckbox.checked);
    });
    showBaseLabel.append(showBaseCheckbox, h('span', 'rc-label', t('showPlatesBridges')));
    groupSection.appendChild(showBaseLabel);
    body.appendChild(groupSection);

    // ── 1-d. 품질 ──────────────────────────────────────────────────────
    const qualitySection = h('div', 'rc-section');
    qualitySection.appendChild(h('div', 'rc-section-title', t('sectionQuality')));
    const qualityRow = h('div', 'rc-row');
    const qualitySelect = document.createElement('select');
    qualitySelect.className = 'rc-select';
    const qualityOptions: Array<{ v: QualityLevel; label: string }> = [
      { v: 'low', label: t('qualityLow') },
      { v: 'high', label: t('qualityHigh') },
    ];
    for (const opt of qualityOptions) {
      const el = document.createElement('option');
      el.value = opt.v;
      el.textContent = opt.label;
      qualitySelect.appendChild(el);
    }
    qualitySelect.value = deps.qualityLevel;
    qualitySelect.addEventListener('change', () => {
      deps.onQualityChange(qualitySelect.value as QualityLevel);
    });
    qualityRow.appendChild(qualitySelect);
    qualitySection.appendChild(qualityRow);
    qualitySection.appendChild(h('div', 'rc-hint', t('hintReload')));
    body.appendChild(qualitySection);

    // ── 1-e. 언어 ──────────────────────────────────────────────────────
    const languageSection = h('div', 'rc-section');
    languageSection.appendChild(h('div', 'rc-section-title', t('sectionLanguage')));
    const languageRow = h('div', 'rc-row');
    const languageSelect = document.createElement('select');
    languageSelect.className = 'rc-select';
    const languageOptions: Array<{ v: Lang; label: string }> = [
      { v: 'ko', label: t('langKo') },
      { v: 'en', label: t('langEn') },
    ];
    for (const opt of languageOptions) {
      const el = document.createElement('option');
      el.value = opt.v;
      el.textContent = opt.label;
      languageSelect.appendChild(el);
    }
    languageSelect.value = getLang();
    languageSelect.addEventListener('change', () => {
      storeLang(window.localStorage, languageSelect.value as Lang);
      location.reload();
    });
    languageRow.appendChild(languageSelect);
    languageSection.appendChild(languageRow);
    languageSection.appendChild(h('div', 'rc-hint', t('hintReload')));
    body.appendChild(languageSection);

    // ── 2. 시간 ────────────────────────────────────────────────────────
    const timeSection = h('div', 'rc-section');
    timeSection.appendChild(h('div', 'rc-section-title', t('sectionTime')));
    const timeRow = h('div', 'rc-row');
    this.timeText = h('span', 'rc-time', '--:--:--');
    timeRow.appendChild(this.timeText);
    timeSection.appendChild(timeRow);

    const speedRow = h('div', 'rc-row');
    for (const s of [1, 60, 3600]) {
      const btn = this.makeBtn(`${s}×`, () => {
        deps.app.engine.speed = s;
      });
      this.speedButtons.push({ el: btn, value: s });
      speedRow.appendChild(btn);
    }
    timeSection.appendChild(speedRow);

    const syncRow = h('div', 'rc-row');
    syncRow.appendChild(this.makeBtn(t('syncRealTime'), () => deps.app.engine.syncToRealTime()));
    timeSection.appendChild(syncRow);

    const crownRow = h('div', 'rc-row');
    crownRow.appendChild(h('span', 'rc-label', t('labelCrown')));
    this.crownLabel = h('span', 'rc-value', t('crownWind'));
    crownRow.appendChild(this.crownLabel);
    crownRow.appendChild(this.makeBtn(t('toggle'), () => deps.pullCrown(), 'small'));
    timeSection.appendChild(crownRow);

    const minuteRow = h('div', 'rc-row');
    minuteRow.appendChild(h('span', 'rc-label', t('labelMinutes')));
    for (const d of [-10, -1, 1, 10]) {
      minuteRow.appendChild(this.makeBtn(`${d > 0 ? '+' : ''}${d}`, () => deps.app.engine.adjustMinutes(d), 'small'));
    }
    timeSection.appendChild(minuteRow);

    this.hebrewWarning = h('div', 'rc-badge', t('hebrewWarning'));
    this.hebrewWarning.style.display = 'none';
    timeSection.appendChild(this.hebrewWarning);
    body.appendChild(timeSection);

    // ── 3. 태엽(파워리저브) ────────────────────────────────────────────
    const springSection = h('div', 'rc-section');
    springSection.appendChild(h('div', 'rc-section-title', t('sectionMainsprings')));
    this.movementGauge = this.makeGaugeRow(springSection, t('movement'), () => deps.wind('movement', 5));
    this.strikingGauge = this.makeGaugeRow(springSection, t('striking'), () => deps.wind('striking', 5));
    this.alarmGauge = this.makeGaugeRow(springSection, t('alarm'), () => deps.wind('alarm', 5));
    body.appendChild(springSection);

    // ── 4. 크로노그래프 ────────────────────────────────────────────────
    const chronoSection = h('div', 'rc-section');
    chronoSection.appendChild(h('div', 'rc-section-title', t('sectionChronograph')));
    const chronoBtnRow = h('div', 'rc-row');
    // 크라운 푸셔는 다음에 할 일을 이름으로 보인다. 크라운을 당긴 동안에는 대가 레버에 닿지 않아 듣지 않는다.
    this.chronoCrownBtn = this.makeBtn(t('start'), () => deps.app.chrono.press());
    chronoBtnRow.appendChild(this.chronoCrownBtn);
    chronoBtnRow.appendChild(this.makeBtn(t('split'), () => deps.app.chrono.split()));
    chronoSection.appendChild(chronoBtnRow);
    const chronoElapsedRow = h('div', 'rc-row');
    chronoElapsedRow.appendChild(h('span', 'rc-label', t('labelElapsed')));
    this.chronoText = h('span', 'rc-time', '00:00:00.00');
    chronoElapsedRow.appendChild(this.chronoText);
    chronoSection.appendChild(chronoElapsedRow);
    body.appendChild(chronoSection);

    // ── 5. 소네리 ──────────────────────────────────────────────────────
    const sonnerieSection = h('div', 'rc-section');
    sonnerieSection.appendChild(h('div', 'rc-section-title', t('sectionSonnerie')));
    const modeRow = h('div', 'rc-row');
    const modes: Array<{ v: SonnerieMode; label: string }> = [
      { v: 'grande', label: t('modeGrande') },
      { v: 'petite', label: t('modePetite') },
      { v: 'silence', label: t('modeSilence') },
    ];
    for (const m of modes) {
      const btn = this.makeBtn(m.label, () => {
        deps.app.striking.config.mode = m.v;
      });
      this.modeButtons.push({ el: btn, value: m.v });
      modeRow.appendChild(btn);
    }
    sonnerieSection.appendChild(modeRow);
    const nightRow = h('div', 'rc-row');
    this.nightSilenceBtn = this.makeBtn(t('nightSilence'), () => {
      const cfg = deps.app.striking.config;
      cfg.nightSilence = !cfg.nightSilence;
    });
    nightRow.appendChild(this.nightSilenceBtn);
    sonnerieSection.appendChild(nightRow);
    const repeaterRow = h('div', 'rc-row');
    repeaterRow.appendChild(this.makeBtn(t('playRepeater'), () => deps.triggerRepeater()));
    sonnerieSection.appendChild(repeaterRow);
    body.appendChild(sonnerieSection);

    // ── 6. 알람 ────────────────────────────────────────────────────────
    const alarmSection = h('div', 'rc-section');
    alarmSection.appendChild(h('div', 'rc-section-title', t('alarm')));
    const hatchRow = h('div', 'rc-row');
    this.hatchBtn = this.makeBtn(t('secretHatch'), () => {
      deps.app.engine.alarmHatchOpen = !deps.app.engine.alarmHatchOpen;
    });
    hatchRow.appendChild(this.hatchBtn);
    alarmSection.appendChild(hatchRow);
    alarmSection.appendChild(h('div', 'rc-hint', t('hintOpenHatch')));

    this.alarmFieldset = h('div');
    const enabledRow = h('div', 'rc-row');
    this.alarmEnabledBtn = this.makeBtn(t('alarmOn'), () => {
      deps.app.alarm.enabled = !deps.app.alarm.enabled;
    });
    enabledRow.appendChild(this.alarmEnabledBtn);
    this.alarmFieldset.appendChild(enabledRow);

    const timeInputRow = h('div', 'rc-row');
    timeInputRow.appendChild(h('span', 'rc-label', t('labelAlarmTime')));
    const hourInput = document.createElement('input');
    hourInput.type = 'number';
    hourInput.min = '0';
    hourInput.max = '23';
    hourInput.value = String(deps.app.alarm.hour);
    hourInput.className = 'rc-select';
    hourInput.style.width = '52px';
    hourInput.addEventListener('input', () => {
      const v = Math.max(0, Math.min(23, Math.round(Number(hourInput.value) || 0)));
      deps.app.alarm.hour = v;
    });
    const minuteInput = document.createElement('input');
    minuteInput.type = 'number';
    minuteInput.min = '0';
    minuteInput.max = '59';
    minuteInput.value = String(deps.app.alarm.minute);
    minuteInput.className = 'rc-select';
    minuteInput.style.width = '52px';
    minuteInput.addEventListener('input', () => {
      const v = Math.max(0, Math.min(59, Math.round(Number(minuteInput.value) || 0)));
      deps.app.alarm.minute = v;
    });
    timeInputRow.append(hourInput, h('span', undefined, ':'), minuteInput);
    this.alarmFieldset.appendChild(timeInputRow);

    const soundRow = h('div', 'rc-row');
    const sounds: Array<{ v: AlarmSound; label: string }> = [
      { v: 'plain', label: t('soundPlain') },
      { v: 'carillon', label: t('soundCarillon') },
    ];
    for (const s of sounds) {
      const btn = this.makeBtn(s.label, () => {
        deps.app.alarm.sound = s.v;
      });
      this.alarmSoundButtons.push({ el: btn, value: s.v });
      soundRow.appendChild(btn);
    }
    this.alarmFieldset.appendChild(soundRow);
    alarmSection.appendChild(this.alarmFieldset);
    body.appendChild(alarmSection);

    // ── 7. 도시 ────────────────────────────────────────────────────────
    const citySection = h('div', 'rc-section');
    citySection.appendChild(h('div', 'rc-section-title', t('sectionCities')));
    const ownerRow = h('div', 'rc-row');
    ownerRow.appendChild(h('span', 'rc-label', t('labelOwner')));
    const ownerSelect = this.makeCitySelect(deps.app.ownerCity, (city) => {
      deps.app.ownerCity = city;
      deps.onOwnerCityChange?.(city);
      deps.forceDialRedraw();
    });
    ownerRow.appendChild(ownerSelect);
    citySection.appendChild(ownerRow);
    const secondRow = h('div', 'rc-row');
    secondRow.appendChild(h('span', 'rc-label', t('labelSecondTimeZone')));
    this.secondSelect = this.makeCitySelect(deps.app.secondZone.city, (city) => deps.setSecondCity(city));
    secondRow.appendChild(this.secondSelect);
    citySection.appendChild(secondRow);
    body.appendChild(citySection);

    // ── 8. 사운드 ──────────────────────────────────────────────────────
    const soundSection = h('div', 'rc-section');
    soundSection.appendChild(h('div', 'rc-section-title', t('sectionSound')));
    const volumeRow = h('div', 'rc-row');
    volumeRow.appendChild(h('span', 'rc-label', t('labelVolume')));
    const volumeSlider = document.createElement('input');
    volumeSlider.type = 'range';
    volumeSlider.min = '0';
    volumeSlider.max = '100';
    volumeSlider.value = String(Math.round(deps.chime.volume * 100));
    volumeSlider.className = 'rc-slider';
    const volumeValue = h('span', 'rc-value', `${Math.round(deps.chime.volume * 100)}%`);
    volumeSlider.addEventListener('input', () => {
      const v = Number(volumeSlider.value);
      deps.chime.volume = v / 100;
      volumeValue.textContent = `${v}%`;
    });
    volumeRow.append(volumeSlider, volumeValue);
    soundSection.appendChild(volumeRow);
    const muteRow = h('div', 'rc-row');
    this.muteBtn = this.makeBtn(t('mute'), () => {
      deps.chime.muted = !deps.chime.muted;
    });
    muteRow.appendChild(this.muteBtn);
    soundSection.appendChild(muteRow);
    body.appendChild(soundSection);

    document.body.appendChild(this.root);
  }

  private makeBtn(label: string, onClick: () => void, extraClass = ''): HTMLButtonElement {
    const btn = h('button', `rc-btn ${extraClass}`.trim(), label);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    return btn;
  }

  private makeGaugeRow(parent: HTMLElement, label: string, onWind: () => void): GaugeRefs {
    const row = h('div', 'rc-row');
    row.appendChild(h('span', 'rc-label', label));
    const gauge = h('div', 'rc-gauge');
    const fill = h('div', 'rc-gauge-fill');
    gauge.appendChild(fill);
    const pct = h('span', 'rc-value', '0%');
    const badge = h('span', 'rc-badge', t('stopped'));
    badge.style.display = 'none';
    row.append(gauge, pct, badge, this.makeBtn(t('wind5Turns'), onWind, 'small'));
    parent.appendChild(row);
    return { fill, pct, badge, lastPctText: '' };
  }

  private makeCitySelect(initial: (typeof WORLD_CITIES)[number], onChange: (city: (typeof WORLD_CITIES)[number]) => void): HTMLSelectElement {
    const select = document.createElement('select');
    select.className = 'rc-select';
    WORLD_CITIES.forEach((city, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = getLang() === 'ko' ? city.nameKo : city.name;
      select.appendChild(opt);
    });
    const idx = WORLD_CITIES.indexOf(initial);
    select.value = String(idx >= 0 ? idx : 0);
    select.addEventListener('change', () => {
      const city = WORLD_CITIES[Number(select.value)];
      if (city) onChange(city);
    });
    return select;
  }

  /** 투명도·분해·단면·솔로를 모두 처음으로 되돌린다. 다른 모드로 넘어갈 때 부른다. */
  resetView(): void {
    const { view, cutaway, cutawayGizmo, groupSolo } = this.deps;
    view.setCaseOpacity(1);
    view.setDialOpacity(1);
    this.syncOpacitySliders();
    view.setExplode(0);
    this.explodeSlider.value = '0';
    this.explodeValue.textContent = '0%';
    cutaway.setEnabled(false);
    cutawayGizmo.visible = false;
    groupSolo.setSelection('all');
    this.groupSelect.value = 'all';
  }

  private syncOpacitySliders(): void {
    const casePct = Math.round(this.deps.view.caseOpacity * 100);
    const dialPct = Math.round(this.deps.view.dialOpacity * 100);
    this.caseOpacitySlider.value = String(casePct);
    this.caseOpacityValue.textContent = `${casePct}%`;
    this.dialOpacitySlider.value = String(dialPct);
    this.dialOpacityValue.textContent = `${dialPct}%`;
  }

  /** 방향 프리셋 버튼으로 방위각/고도각이 바뀐 뒤 슬라이더 표시값을 맞춘다. */
  private syncCutawaySliders(): void {
    const az = Math.round(this.deps.cutaway.azimuth);
    const el = Math.round(this.deps.cutaway.elevation);
    this.cutawayAzimuthSlider.value = String(az);
    this.cutawayAzimuthValue.textContent = `${az}°`;
    this.cutawayElevationSlider.value = String(el);
    this.cutawayElevationValue.textContent = `${el}°`;
  }

  private setGauge(g: GaugeRefs, value: number, showStoppedBadge: boolean): void {
    const pct = Math.round(clamp01(value) * 100);
    const pctText = `${pct}%`;
    g.fill.style.width = pctText;
    g.fill.classList.toggle('empty', pct <= 0);
    if (g.lastPctText !== pctText) {
      g.pct.textContent = pctText;
      g.lastPctText = pctText;
    }
    g.badge.style.display = showStoppedBadge && pct <= 0 ? 'inline' : 'none';
  }

  /** 매 프레임 호출해 실시간 표시(시각·게이지·경과 등)를 갱신한다. panelThrottleMs로 스로틀한다. */
  update(): void {
    const now = performance.now();
    if (now - this.lastUpdateAt < this.deps.panelThrottleMs) return;
    this.lastUpdateAt = now;

    const { app } = this.deps;
    const engine = app.engine;
    const engineNow = engine.now;
    const local = zonedParts(engineNow, app.ownerCity.timeZone);
    const timeText = `${pad2(local.hour)}:${pad2(local.minute)}:${pad2(local.second)}`;
    if (timeText !== this.lastTimeText) {
      this.timeText.textContent = timeText;
      this.lastTimeText = timeText;
    }

    const crownLabel = t(CROWN_LABELS[engine.crownPosition]);
    if (crownLabel !== this.lastCrownLabel) {
      this.crownLabel.textContent = crownLabel;
      this.lastCrownLabel = crownLabel;
    }
    const { city } = app.secondZone;
    if (city !== this.lastSecondCity) {
      this.secondSelect.value = String(WORLD_CITIES.indexOf(city));
      this.lastSecondCity = city;
    }
    for (const btn of this.speedButtons) {
      btn.el.classList.toggle('active', Math.abs(engine.speed - btn.value) < 1e-6);
    }

    this.hebrewWarning.style.display = this.deps.hebrewOutOfWindow?.() ? 'block' : 'none';

    // 파워리저브 표시는 timeEngine 값이 아니라 파워리저브 차동 캐리어 출력에서 나온다
    // (값 자체는 timeEngine.xxxReserve와 같다 — 차동이 그 값을 되돌려주도록 배선했다).
    const pr = this.deps.kinematics.powerReserveReadout;
    this.setGauge(this.movementGauge, pr.movement, true);
    this.setGauge(this.strikingGauge, pr.striking, false);
    this.setGauge(this.alarmGauge, pr.alarm, false);

    const chronoText = fmtElapsed(app.chrono.elapsedSeconds);
    if (chronoText !== this.lastChronoText) {
      this.chronoText.textContent = chronoText;
      this.lastChronoText = chronoText;
    }
    const chronoCrownLabel = t(app.chrono.next);
    if (chronoCrownLabel !== this.lastChronoCrownLabel) {
      this.chronoCrownBtn.textContent = chronoCrownLabel;
      this.lastChronoCrownLabel = chronoCrownLabel;
    }
    this.chronoCrownBtn.classList.toggle('rc-disabled', engine.crownPosition !== 'winding');

    for (const btn of this.modeButtons) {
      btn.el.classList.toggle('active', app.striking.config.mode === btn.value);
    }
    this.nightSilenceBtn.classList.toggle('active', app.striking.config.nightSilence);

    this.alarmEnabledBtn.classList.toggle('active', app.alarm.enabled);
    const alarmEnabledLabel = app.alarm.enabled ? t('alarmOn') : t('alarmOff');
    if (alarmEnabledLabel !== this.lastAlarmEnabledLabel) {
      this.alarmEnabledBtn.textContent = alarmEnabledLabel;
      this.lastAlarmEnabledLabel = alarmEnabledLabel;
    }
    for (const btn of this.alarmSoundButtons) btn.el.classList.toggle('active', app.alarm.sound === btn.value);
    this.hatchBtn.classList.toggle('active', engine.alarmHatchOpen);
    this.alarmFieldset.classList.toggle('rc-disabled', !engine.alarmHatchOpen);

    this.muteBtn.classList.toggle('active', this.deps.chime.muted);

    this.cutawayEnabledBtn.classList.toggle('active', this.deps.cutaway.enabled);
    this.cutawayGizmoCheckbox.disabled = !this.deps.cutaway.enabled;
  }
}
