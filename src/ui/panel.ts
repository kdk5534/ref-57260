// 조작 모드의 제어판. 위의 단추로 시각·태엽·크로노그래프·종소리·알람·보기를 나눠 보인다
import * as THREE from 'three';
import type { AppState } from '../appState';
import type { ViewController, ViewPreset } from '../interaction/viewModes';
import type { PartPicker } from '../interaction/picking';
import type { WindJob } from '../interaction/crown';
import { WORLD_CITIES, type WorldCity } from '../core/cities';
import type { SonnerieMode, AlarmSound } from '../core/striking';
import type { CrownPosition } from '../core/timeEngine';
import { zonedParts } from '../core/timezone';
import { getLang } from '../core/i18n';
import { t, type UIKey } from '../i18n/ui';
import type { CutawayController, AxisPreset } from '../interaction/cutaway';
import type { GroupSoloController, SoloSelection } from '../interaction/groupSolo';
import type { MovementKinematics } from '../movement/kinematics';
import type { SceneHandle } from '../scene/scene';
import { button, choice, range, segment, setText, toggle, type Control } from './controls';
import { el, injectModeStyleOnce } from './modeStyle';
import { centerIn, freeArea } from './stage';

/** 감기 단추 한 번에 크라운을 돌리는 바퀴 수. */
const WIND_TURNS = 5;
/** 크라운이 선 자리의 이름과, 그 자리에서 크라운 위의 휠이 하는 일. */
const CROWN: ReadonlyArray<readonly [CrownPosition, UIKey, UIKey]> = [
  ['winding', 'crownWind', 'crownWindHint'], ['zone', 'crownSetZone', 'crownSetZoneHint'], ['setting', 'crownSetTime', 'crownSetTimeHint'],
];
const SPRINGS: ReadonlyArray<readonly [WindJob, UIKey, UIKey]> = [
  ['movement', 'springMovement', 'springMovementHint'], ['striking', 'springStriking', 'springStrikingHint'], ['alarm', 'alarm', 'springAlarmHint'],
];
const SONNERIE: ReadonlyArray<readonly [SonnerieMode, UIKey, UIKey]> = [
  ['grande', 'modeGrande', 'modeGrandeHint'], ['petite', 'modePetite', 'modePetiteHint'], ['silence', 'modeSilence', 'modeSilenceHint'],
];
const ALARM_SOUNDS: ReadonlyArray<readonly [AlarmSound, UIKey, UIKey]> = [
  ['plain', 'soundPlain', 'soundPlainHint'], ['carillon', 'soundCarillon', 'soundCarillonHint'],
];
const PRESETS: ReadonlyArray<readonly [ViewPreset, UIKey]> = [
  ['front', 'viewFront'], ['back', 'viewBack'], ['side', 'viewSide'], ['movement', 'movement'], ['tourbillon', 'viewTourbillon'],
];
const GROUPS: ReadonlyArray<readonly [SoloSelection, UIKey]> = [
  ['all', 'groupAll'], ['A', 'groupA'], ['B', 'groupB'], ['C', 'groupC'], ['D', 'groupD'], ['E', 'groupE'], ['F', 'groupF'], ['G', 'groupG'],
  ['H', 'groupH'], ['I', 'groupI'],
];
/** 자르는 방향과 그 법선의 방위각·고도각(도). 앞면·옆면 프리셋과 위에서 볼 때 속이 드러나게, 카메라 쪽을 잘라 낸다. */
const AXES: ReadonlyArray<readonly [AxisPreset, UIKey, number, number]> = [['-X', 'axisX', -90, 0], ['-Y', 'axisY', 0, -90], ['-Z', 'axisZ', 180, 0]];

export interface PanelDeps {
  app: AppState;
  handle: SceneHandle;
  /** 파워리저브 게이지 3개를 차동 캐리어 출력(kinematics.powerReserveReadout)에서 읽는다. */
  kinematics: MovementKinematics;
  view: ViewController;
  picker: PartPicker;
  /** 크라운을 turns바퀴 감는다. */
  wind: (job: WindJob, turns: number) => void;
  /** 크라운을 다음 자리로 당기거나 밀어 넣는다. */
  pullCrown: () => void;
  /** 크라운으로 제2시간대의 도시와 시침을 맞춘다. */
  setSecondCity: (city: WorldCity) => void;
  triggerRepeater: () => void;
  /** 도시 변경처럼 재드로우 키에 반영되지 않는 변경 후 다이얼을 강제로 다시 그린다. */
  forceDialRedraw: () => void;
  /** 오너 도시 변경 훅. 천문 기구의 일출·일몰 캠을 도시별로 다시 깎는다. */
  onOwnerCityChange: (city: WorldCity) => void;
  /** 히브리력 프로그램 휠(19년 창)을 벗어났는지. true면 시각 탭에 재조정 경고를 띄운다. */
  hebrewOutOfWindow: () => boolean;
  cutaway: CutawayController;
  /** 단면 기즈모(PlaneHelper). 스위치로 표시 여부만 바꾼다. */
  cutawayGizmo: THREE.Object3D;
  groupSolo: GroupSoloController;
  /** core/quality.ts의 panelThrottleMs. update() 스로틀 주기(ms)로 쓴다. */
  panelThrottleMs: number;
}

const pad2 = (n: number): string => String(Math.floor(n)).padStart(2, '0');

const fmtElapsed = (s: number): string => `${pad2(s / 3600)}:${pad2((s % 3600) / 60)}:${pad2(s % 60)}.${pad2((s % 1) * 100)}`;

const named = <T>(options: ReadonlyArray<readonly [T, UIKey, ...unknown[]]>): Array<readonly [T, string]> => options.map(([v, key]) => [v, t(key)]);

/** 고른 값의 뜻을 단추 아래에 풀어 쓴다. */
function explained<T>(label: string, options: ReadonlyArray<readonly [T, UIKey, UIKey]>, onPick: (value: T) => void): { nodes: HTMLElement[]; sync: (value: T) => void } {
  const seg = segment(label, named(options), onPick);
  const note = el('p', 'wx-note');
  return {
    nodes: [seg.root, note],
    sync: (value) => {
      seg.sync(value);
      setText(note, t(options.find(([v]) => v === value)![2]));
    },
  };
}

export class Panel {
  private readonly root = el('aside', 'wx wx-glass wx-explain wx-operate');
  private readonly tabs = el('div', 'wx-topics');
  private readonly scroll = el('div', 'wx-scroll');
  private readonly pages: Array<{ button: HTMLButtonElement; page: HTMLElement }> = [];
  /** 매번 지금 상태를 화면에 비추는 일들. */
  private readonly syncs: Array<() => void> = [];
  private readonly caseOpacity: Control<number>;
  private readonly dialOpacity: Control<number>;
  private readonly solo: Control<SoloSelection>;
  private showBase = true;
  private showGizmo = true;
  /** 마지막 update() 실행 시각(ms). */
  private lastUpdateAt = 0;

  constructor(private readonly deps: PanelDeps) {
    injectModeStyleOnce();
    const { view, groupSolo } = deps;
    this.caseOpacity = range(t('labelCase'), [0, 100], '%', (v) => view.setCaseOpacity(v / 100));
    this.dialOpacity = range(t('labelDial'), [0, 100], '%', (v) => view.setDialOpacity(v / 100));
    this.solo = choice(t('labelSolo'), named(GROUPS), (group) => groupSolo.setSelection(group));
    this.root.append(this.tabs, this.scroll);

    this.addPage('sectionTime', 'timeSummary', this.timePage());
    this.addPage('sectionMainsprings', 'springSummary', this.springPage());
    this.addPage('sectionChronograph', 'chronoSummary', this.chronoPage());
    this.addPage('sectionSonnerie', 'sonnerieSummary', this.sonneriePage());
    this.addPage('alarm', 'alarmSummary', this.alarmPage());
    this.addPage('sectionView', 'viewSummary', this.viewPage());
    this.selectPage(0);
    this.resetView();

    this.root.hidden = true;
    document.body.append(this.root);
    window.addEventListener('resize', () => { if (!this.root.hidden) this.shiftCamera(); });
  }

  enter(): void {
    this.root.hidden = false;
    this.lastUpdateAt = 0;
    this.shiftCamera();
    this.goTo('front');
  }

  /** 투명도·단면·솔로를 모두 처음으로 되돌리고 닫는다. */
  leave(): void {
    this.root.hidden = true;
    this.resetView();
    this.deps.handle.camera.clearViewOffset();
  }

  private resetView(): void {
    const { view, cutaway, cutawayGizmo, groupSolo } = this.deps;
    view.setCaseOpacity(1);
    view.setDialOpacity(1);
    this.syncOpacity();
    cutaway.setEnabled(false);
    cutawayGizmo.visible = false;
    groupSolo.setSelection('all');
    this.solo.sync('all');
  }

  private syncOpacity(): void {
    this.caseOpacity.sync(this.deps.view.caseOpacity * 100);
    this.dialOpacity.sync(this.deps.view.dialOpacity * 100);
  }

  private shiftCamera(): void {
    centerIn(this.deps.handle.camera, freeArea(this.root, null));
  }

  /** 프리셋의 자리에서, 제어판에 가리지 않은 좁은 쪽에 맞춰 물러선다. */
  private goTo(preset: ViewPreset): void {
    const { width, height } = freeArea(this.root, null);
    this.deps.view.goTo(preset, window.innerHeight / Math.min(width, height));
    this.syncOpacity();
  }

  private addPage(name: UIKey, summary: UIKey, nodes: HTMLElement[]): void {
    const i = this.pages.length;
    const tab = el('button', '', t(name));
    tab.addEventListener('click', () => this.selectPage(i));
    const page = el('div');
    page.append(el('h2', 'wx-title', t(name)), el('p', 'wx-summary', t(summary)), ...nodes);
    this.tabs.append(tab);
    this.scroll.append(page);
    this.pages.push({ button: tab, page });
  }

  private selectPage(at: number): void {
    for (const [i, { button: tab, page }] of this.pages.entries()) {
      tab.setAttribute('aria-pressed', String(i === at));
      page.hidden = i !== at;
    }
    this.scroll.scrollTop = 0;
  }

  private timePage(): HTMLElement[] {
    const { app, pullCrown, setSecondCity, onOwnerCityChange, forceDialRedraw, hebrewOutOfWindow } = this.deps;
    const { engine } = app;
    const clock = el('div', 'wx-big');
    const speed = segment(t('labelSpeed'), [1, 60, 3600].map((s) => [s, `${s}×`] as const), (s) => { engine.speed = s; });
    const crown = explained(t('labelCrown'), CROWN, (to) => {
      while (engine.crownPosition !== to) pullCrown();
    });
    const minutes = el('div', 'wx-buttons');
    for (const d of [-10, -1, 1, 10]) minutes.append(button(`${d > 0 ? '+' : '−'}${Math.abs(d)}${t('minuteUnit')}`, () => engine.adjustMinutes(d)));
    const cities = WORLD_CITIES.map((city) => [city, getLang() === 'ko' ? city.nameKo : city.name] as const);
    const owner = choice(t('labelOwner'), cities, (city) => {
      app.ownerCity = city;
      onOwnerCityChange(city);
      forceDialRedraw();
    });
    owner.sync(app.ownerCity);
    const second = choice(t('labelSecondTimeZone'), cities, setSecondCity);
    let secondCity: WorldCity | null = null;
    const warning = el('p', 'wx-warn', t('hebrewWarning'));

    this.syncs.push(() => {
      const at = zonedParts(engine.now, app.ownerCity.timeZone);
      setText(clock, `${pad2(at.hour)}:${pad2(at.minute)}:${pad2(at.second)}`);
      speed.sync(engine.speed);
      crown.sync(engine.crownPosition);
      // 펼쳐 둔 목록이 닫히지 않게, 바뀐 때만 고쳐 쓴다.
      if (secondCity !== app.secondZone.city) {
        secondCity = app.secondZone.city;
        second.sync(secondCity);
      }
      warning.hidden = !hebrewOutOfWindow();
    });
    return [
      clock, warning, speed.root, button(t('syncRealTime'), () => engine.syncToRealTime()),
      el('h3', 'wx-cap', t('labelMinutes')), minutes,
      el('h3', 'wx-cap', t('labelCrown')), ...crown.nodes,
      el('h3', 'wx-cap', t('sectionCities')), owner.root, second.root,
    ];
  }

  private springPage(): HTMLElement[] {
    return SPRINGS.map(([job, name, hint]) => {
      const reading = el('span', 'wx-reading');
      const head = el('div', 'wx-line');
      head.append(el('strong', '', t(name)), reading);
      const fill = el('div');
      const gauge = el('div', 'wx-gauge');
      gauge.append(fill);
      this.syncs.push(() => {
        // timeEngine 값이 아니라 파워리저브 차동 캐리어의 출력에서 읽는다.
        const percent = Math.round(THREE.MathUtils.clamp(this.deps.kinematics.powerReserveReadout[job], 0, 1) * 100);
        fill.style.width = `${percent}%`;
        setText(reading, percent === 0 ? t('springEmpty') : `${percent}%`);
      });
      const spring = el('section', 'wx-spring');
      spring.append(head, gauge, el('p', 'wx-note', t(hint)), button(t('windTurns'), () => this.deps.wind(job, WIND_TURNS)));
      return spring;
    });
  }

  private chronoPage(): HTMLElement[] {
    const { engine, chrono } = this.deps.app;
    const elapsed = el('div', 'wx-big');
    // 크라운 푸셔는 다음에 할 일을 이름으로 보인다. 크라운을 당긴 동안에는 대가 레버에 닿지 않아 듣지 않는다.
    const press = button(t('start'), () => chrono.press());
    const split = button(t('split'), () => chrono.split());
    const buttons = el('div', 'wx-buttons');
    buttons.append(press, split);
    const pulled = el('p', 'wx-note', t('crownPulledHint'));
    this.syncs.push(() => {
      setText(elapsed, fmtElapsed(chrono.elapsedSeconds));
      setText(press, t(chrono.next));
      pulled.hidden = engine.crownPosition === 'winding';
      press.disabled = !pulled.hidden;
      split.setAttribute('aria-pressed', String(chrono.splitLocked));
    });
    return [elapsed, buttons, pulled];
  }

  private sonneriePage(): HTMLElement[] {
    const { app, triggerRepeater } = this.deps;
    const mode = explained(t('sectionSonnerie'), SONNERIE, (v) => { app.striking.config.mode = v; });
    const night = toggle(t('nightSilence'), () => { app.striking.config.nightSilence = !app.striking.config.nightSilence; });
    this.syncs.push(() => {
      mode.sync(app.striking.config.mode);
      night.sync(app.striking.config.nightSilence);
    });
    return [...mode.nodes, night.root, button(t('playRepeater'), triggerRepeater)];
  }

  private alarmPage(): HTMLElement[] {
    const { engine, alarm } = this.deps.app;
    const hatch = toggle(t('secretHatch'), () => { engine.alarmHatchOpen = !engine.alarmHatchOpen; });
    const enabled = toggle(t('alarmOn'), () => { alarm.enabled = !alarm.enabled; });
    const time = el('input');
    time.type = 'time';
    time.value = `${pad2(alarm.hour)}:${pad2(alarm.minute)}`;
    time.addEventListener('input', () => {
      if (!time.value) return;
      const [hour, minute] = time.value.split(':').map(Number);
      Object.assign(alarm, { hour, minute });
    });
    const at = el('label', 'wx-line');
    at.append(el('span', '', t('labelAlarmTime')), time);
    const sound = explained(t('labelAlarmSound'), ALARM_SOUNDS, (v) => { alarm.sound = v; });
    const closed = el('p', 'wx-note', t('hintOpenHatch'));
    const controls = el('fieldset');
    controls.append(enabled.root, at, el('h3', 'wx-cap', t('labelAlarmSound')), ...sound.nodes);
    this.syncs.push(() => {
      hatch.sync(engine.alarmHatchOpen);
      closed.hidden = engine.alarmHatchOpen;
      controls.disabled = !engine.alarmHatchOpen;
      enabled.sync(alarm.enabled);
      sound.sync(alarm.sound);
    });
    return [hatch.root, closed, controls];
  }

  private viewPage(): HTMLElement[] {
    const { picker, groupSolo } = this.deps;
    const presets = el('div', 'wx-buttons wx-wrap');
    for (const [preset, label] of PRESETS) presets.append(button(t(label), () => this.goTo(preset)));
    const info = toggle(t('partInfo'), () => { picker.enabled = !picker.enabled; });
    const base = toggle(t('showPlatesBridges'), () => {
      this.showBase = !this.showBase;
      groupSolo.setShowBase(this.showBase);
    });
    this.syncs.push(() => {
      info.sync(picker.enabled);
      base.sync(this.showBase);
    });
    return [
      presets, info.root,
      el('h3', 'wx-cap', t('labelOpacity')), this.caseOpacity.root, this.dialOpacity.root,
      el('h3', 'wx-cap', t('sectionGroups')), this.solo.root, base.root,
      el('h3', 'wx-cap', t('sectionCutaway')), ...this.cutawayControls(),
    ];
  }

  private cutawayControls(): HTMLElement[] {
    const { cutaway, cutawayGizmo } = this.deps;
    const enabled = toggle(t('cutawayToggle'), () => {
      cutaway.setEnabled(!cutaway.enabled);
      cutawayGizmo.visible = cutaway.enabled && this.showGizmo;
      controls.hidden = !cutaway.enabled;
      controls.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    const axis = segment(t('labelAxis'), named(AXES), (v) => {
      cutaway.setDirectionPreset(v);
      syncAngles();
    });
    const offset = range(t('labelOffset'), [-50, 50], 'mm', (v) => cutaway.setOffset(v));
    offset.sync(cutaway.offset);
    cutaway.setDirectionPreset('-Z');
    const azimuth = range(t('labelAzimuth'), [-180, 180], '°', (v) => cutaway.setAzimuth(v));
    const elevation = range(t('labelElevation'), [-90, 90], '°', (v) => cutaway.setElevation(v));
    const syncAngles = (): void => {
      azimuth.sync(cutaway.azimuth);
      elevation.sync(cutaway.elevation);
    };
    syncAngles();
    const gizmo = toggle(t('showGizmo'), () => {
      this.showGizmo = !this.showGizmo;
      cutawayGizmo.visible = this.showGizmo;
    });
    const fine = el('details');
    fine.append(el('summary', '', t('cutawayFine')), azimuth.root, elevation.root, gizmo.root);
    const controls = el('div');
    controls.append(axis.root, offset.root, button(t('flipNormal'), () => cutaway.toggleInvert()), fine);
    this.syncs.push(() => {
      enabled.sync(cutaway.enabled);
      controls.hidden = !cutaway.enabled;
      axis.sync(AXES.find(([, , az, elev]) => az === cutaway.azimuth && elev === cutaway.elevation)?.[0] ?? null);
      gizmo.sync(this.showGizmo);
    });
    return [enabled.root, controls];
  }

  /** 매 프레임 호출해 실시간 표시(시각·게이지·경과 등)를 갱신한다. panelThrottleMs로 스로틀한다. */
  update(): void {
    const now = performance.now();
    if (this.root.hidden || now - this.lastUpdateAt < this.deps.panelThrottleMs) return;
    this.lastUpdateAt = now;
    for (const sync of this.syncs) sync();
  }
}
