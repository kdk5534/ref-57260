// '작동 원리' 화면: 주제를 고르면 태엽에서 표시까지의 부품만 남기고 단계마다 쉬운 말로 설명한다
import * as THREE from 'three';
import type { AppState } from '../appState';
import type { ChimePlayer } from '../audio/westminster';
import { getLang } from '../core/i18n';
import { zonedParts } from '../core/timezone';
import { momentBefore, paceSpeed, TOPICS, type Action, type Direction, type Text, type Topic } from '../explain/topics';
import { t, type UIKey } from '../i18n/ui';
import type { FocusController } from '../interaction/focus';
import type { ViewController } from '../interaction/viewModes';
import type { MovementHandle } from '../movement/assembly';
import type { SceneHandle } from '../scene/scene';
import type { StrikingWiring } from '../striking/wiring';
import { el, injectModeStyleOnce } from './modeStyle';
import { centerIn, freeArea, sphereDistance } from './stage';

/** 깊이 슬라이더의 눈금: 이름과, 그 눈금에서 focus.ts의 깊이. 눈금 사이는 고르게 나눈다. */
const DEPTH_MARKS: ReadonlyArray<readonly [UIKey, number]> = [['depthOutside', 0], ['depthDial', 0.45], ['depthPlate', 0.7], ['depthPath', 1]];
const LAST_MARK = DEPTH_MARKS.length - 1;
/** 차례로 보기에서 한 단계에 머무는 시간(초). */
const STEP_SECONDS = 5;
/** 단계로 다가갈 때 화면에 담는 가장 작은 반지름(mm). 작은 부품도 이웃과 함께 보인다. */
const CLOSEST_RADIUS = 9;
/** 번호표끼리 띄우는 거리(px). */
const LABEL_GAP = 32;
/** 남은 태엽이 이보다 적으면 돌려 보는 동안 다시 감는다. */
const REWIND_BELOW = 0.3;
const FULL_WIND_TURNS = 60;

/** 켜 두는 동안 시각을 바꿔 놓는 것. */
type Run = Extract<Action, { kind: 'pace' | 'before' }>;

export interface ExplainDeps {
  app: AppState;
  handle: SceneHandle;
  movement: MovementHandle;
  view: ViewController;
  focus: FocusController;
  chime: ChimePlayer;
  wiring: StrikingWiring;
  /** 이 주제의 기구만 분해해 보인다. */
  takeApart: (topic: Topic) => void;
}

const say = (text: Text): string => text[getLang()];

export class ExplainPanel {
  private readonly root = el('aside', 'wx wx-glass wx-explain');
  private readonly title = el('h2', 'wx-title');
  private readonly summary = el('p', 'wx-summary');
  private readonly steps = el('ol', 'wx-steps');
  private readonly topicButtons = new Map<Topic, HTMLButtonElement>();
  private readonly playButton = el('button', '', t('explainPlay'));
  private readonly runNote = el('p', 'wx-note');
  private readonly apartButton = el('button', '', t('explainTakeApart'));
  private readonly foot = el('div', 'wx-foot');
  private readonly depthRoot = el('div', 'wx wx-glass wx-depth');
  private readonly depthSlider = el('input');
  private readonly depthButtons: HTMLButtonElement[] = [];
  private readonly labels = el('div', 'wx wx-labels');

  private topic: Topic = TOPICS[0];
  /** 고른 단계. null이면 전체를 본다. */
  private step: number | null = null;
  private stepButtons: HTMLButtonElement[] = [];
  private actionButtons: Array<{ action: Action; button: HTMLButtonElement }> = [];
  private stepLabels: Array<{ button: HTMLButtonElement; anchor: THREE.Vector3 }> = [];
  /** 차례로 보기에서 지금 단계에 머문 시간. null이면 멈춰 있다. */
  private playing: number | null = null;
  /** 켜 둔 것과 켠 때의 시계. 끄면 그동안 흐른 시간을 더해 되돌린다. */
  private run: {
    action: Run; now: number; at: number; speed: number; muted: boolean;
    striking: AppState['striking']['config']; alarm: Pick<AppState['alarm'], 'enabled' | 'sound'>; alarmDrum: number;
  } | null = null;
  private open = false;

  constructor(private readonly deps: ExplainDeps) {
    injectModeStyleOnce();
    const topics = el('div', 'wx-topics');
    for (const topic of TOPICS) {
      const button = el('button', '', say(topic.name));
      button.addEventListener('click', () => this.selectTopic(topic));
      this.topicButtons.set(topic, button);
      topics.append(button);
    }
    const scroll = el('div', 'wx-scroll');
    scroll.append(this.title, this.summary, this.steps);
    this.playButton.addEventListener('click', () => this.togglePlay());
    this.apartButton.addEventListener('click', () => this.deps.takeApart(this.topic));
    this.root.append(topics, scroll, this.foot);

    Object.assign(this.depthSlider, { type: 'range', min: '0', max: String(LAST_MARK), step: '0.01' });
    this.depthSlider.setAttribute('aria-label', t('depthLabel'));
    this.depthSlider.addEventListener('input', () => this.syncDepth());
    const marks = el('div', 'wx-depth-marks');
    for (const [i, [key]] of DEPTH_MARKS.entries()) {
      const button = el('button', '', t(key));
      button.addEventListener('click', () => this.setDepth(i));
      this.depthButtons.push(button);
      marks.append(button);
    }
    this.depthRoot.append(this.depthSlider, marks);

    for (const node of [this.root, this.depthRoot, this.labels]) node.hidden = true;
    document.body.append(this.labels, this.root, this.depthRoot);
    window.addEventListener('resize', () => { if (this.open) this.shiftCamera(); });
  }

  /** 화면을 연다. 주제를 주지 않으면 마지막에 보던 것을 연다. */
  enter(topic = this.topic): void {
    this.open = true;
    for (const node of [this.root, this.depthRoot, this.labels]) node.hidden = false;
    this.shiftCamera();
    this.selectTopic(topic);
  }

  leave(): void {
    this.open = false;
    this.playing = null;
    this.stopRun();
    this.deps.focus.clear();
    for (const node of [this.root, this.depthRoot, this.labels]) node.hidden = true;
    this.deps.handle.camera.clearViewOffset();
  }

  /** 이 부품이 어떻게 움직이는지 설명하는 주제. 표시(마지막 단계)로 나오는 주제를 먼저 고른다. */
  static topicOf(partId: string): Topic | undefined {
    return TOPICS.find((topic) => topic.steps.at(-1)!.parts.includes(partId))
      ?? TOPICS.find((topic) => topic.steps.slice(1).some((s) => s.parts.includes(partId)));
  }

  /** 화면의 부품을 눌렀을 때. 지금 주제의 부품이면 그 단계를 열고 true를 돌려준다. */
  pick(partId: string): boolean {
    if (!this.open) return false;
    const i = this.topic.steps.findIndex((s) => s.parts.includes(partId));
    if (i < 0) return false;
    this.playing = null;
    this.selectStep(i);
    return true;
  }

  private selectTopic(topic: Topic): void {
    this.stopRun();
    this.playing = null;
    this.topic = topic;
    this.title.textContent = say(topic.name);
    this.summary.textContent = say(topic.summary);
    this.fillFoot();

    this.steps.replaceChildren();
    this.labels.replaceChildren();
    this.stepButtons = [];
    this.stepLabels = [];
    for (const [i, step] of topic.steps.entries()) {
      const choose = (): void => {
        this.playing = null;
        this.selectStep(this.step === i ? null : i);
      };
      const button = el('button', 'wx-step');
      button.append(el('span', 'wx-num', String(i + 1)), el('span', 'wx-step-title', say(step.title)), el('span', 'wx-step-body', say(step.body)));
      button.addEventListener('click', choose);
      const item = el('li');
      item.append(button);
      this.steps.append(item);
      this.stepButtons.push(button);

      const label = el('button', 'wx-label', String(i + 1));
      label.title = say(step.title);
      label.addEventListener('click', choose);
      this.labels.append(label);
      this.stepLabels.push({ button: label, anchor: this.boundsOf([step.parts[0]]).getCenter(new THREE.Vector3()) });
    }
    this.deps.focus.show(topic.steps.flatMap((s) => s.parts));
    this.setDepth(LAST_MARK);
    this.selectStep(null);
  }

  private selectStep(i: number | null): void {
    this.step = i;
    const step = i === null ? null : this.topic.steps[i];
    const others = this.topic.crowded ? this.topic.steps.filter((s) => s !== step).flatMap((s) => s.parts) : undefined;
    this.deps.focus.setStep(step?.parts ?? null, step ? step.through ?? others : undefined);
    this.frame(step?.near ?? step?.parts ?? this.topic.steps.flatMap((s) => s.parts), step?.from ?? this.topic.from);
    this.sync();
    (i === null ? this.title : this.stepButtons[i]).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  private togglePlay(): void {
    if (this.playing !== null) {
      this.playing = null;
      this.sync();
      return;
    }
    this.selectStep(0);
    this.playing = 0;
    this.sync();
  }

  /** 아래쪽 단추. 눌러 볼 것이 둘이면 둘을 나란히 윗줄에 둔다. */
  private fillFoot(): void {
    this.actionButtons = this.topic.actions.map((action) => {
      const button = el('button');
      button.addEventListener('click', () => this.act(action));
      return { action, button };
    });
    const buttons = this.actionButtons.map(({ button }) => button);
    const pair = buttons.length > 1;
    this.apartButton.classList.toggle('wx-wide', !pair);
    if (pair) this.foot.replaceChildren(...buttons, this.runNote, this.playButton, this.apartButton);
    else this.foot.replaceChildren(this.playButton, ...buttons, this.runNote, this.apartButton);
  }

  private act(action: Action): void {
    const { app, wiring } = this.deps;
    if (action.kind === 'push') {
      if (action.pusher === 'crown') app.chrono.press();
      else app.chrono.split();
    } else if (action.kind === 'repeater') {
      this.keepWound();
      wiring.triggerRepeater();
    } else if (this.run) this.stopRun();
    else this.startRun(action);
  }

  private startRun(action: Run): void {
    const { app, chime, wiring } = this.deps;
    const { engine, alarm, striking } = app;
    this.run = {
      action, now: engine.now.getTime(), at: performance.now(), speed: engine.speed, muted: chime.muted,
      striking: striking.config, alarm: { enabled: alarm.enabled, sound: alarm.sound }, alarmDrum: wiring.alarmDrum,
    };
    if (action.kind === 'pace') chime.muted = true;
    else {
      // 꺼 두었어도 이 기구는 울려야 하니, 보는 동안만 켠다.
      if (action.event === 'alarm') {
        Object.assign(alarm, { enabled: true, sound: 'plain' });
        // 정각의 종소리에 알람이 묻히지 않게 한다.
        striking.config = { mode: 'silence', nightSilence: false };
      } else striking.config = { mode: striking.config.mode === 'silence' ? 'grande' : striking.config.mode, nightSilence: false };
      this.keepWound();
      engine.speed = 1;
      engine.setTime(momentBefore(action.event, engine.now, alarm, app.ownerCity.timeZone));
      wiring.settle(wiring.alarmDrum);
    }
    this.sync();
  }

  private stopRun(): void {
    if (!this.run) return;
    const { app, chime, wiring } = this.deps;
    const { engine, alarm, striking } = app;
    const before = this.run;
    this.run = null;
    engine.speed = before.speed;
    engine.setTime(new Date(before.now + (performance.now() - before.at) * before.speed));
    striking.config = before.striking;
    Object.assign(alarm, before.alarm);
    wiring.settle(before.alarmDrum);
    if (before.action.kind === 'pace') chime.muted = before.muted;
    this.sync();
  }

  /** 보는 동안 태엽이 떨어지지 않게 한다. */
  private keepWound(): void {
    const { engine } = this.deps.app;
    if (engine.movementReserve < REWIND_BELOW) engine.windMovement(FULL_WIND_TURNS);
    if (engine.strikingReserve < REWIND_BELOW) engine.windStriking(FULL_WIND_TURNS);
    if (engine.alarmReserve < REWIND_BELOW) engine.windAlarm(FULL_WIND_TURNS);
  }

  private setDepth(mark: number): void {
    this.depthSlider.value = String(mark);
    this.syncDepth();
  }

  private syncDepth(): void {
    const mark = Number(this.depthSlider.value);
    const i = Math.min(Math.floor(mark), LAST_MARK - 1);
    this.deps.focus.setDepth(THREE.MathUtils.lerp(DEPTH_MARKS[i][1], DEPTH_MARKS[i + 1][1], mark - i));
    for (const [k, button] of this.depthButtons.entries()) button.setAttribute('aria-pressed', String(Math.round(mark) === k));
    // 겉모습에서는 번호표가 가리키는 부품이 보이지 않는다.
    this.labels.hidden = mark < 0.5;
  }

  private sync(): void {
    for (const [topic, button] of this.topicButtons) button.setAttribute('aria-pressed', String(topic === this.topic));
    for (const [i, button] of this.stepButtons.entries()) {
      const on = i === this.step;
      button.setAttribute('aria-pressed', String(on));
      (button.lastElementChild as HTMLElement).hidden = !on;
      this.stepLabels[i].button.classList.toggle('wx-on', on);
    }
    this.playButton.textContent = t(this.playing === null ? 'explainPlay' : 'explainPause');
    this.playButton.setAttribute('aria-pressed', String(this.playing !== null));
    for (const { action, button } of this.actionButtons) {
      if (action.kind === 'push') continue;
      const on = this.run?.action === action;
      button.textContent = on ? t('explainRunStop') : say(action.label);
      button.setAttribute('aria-pressed', String(on));
    }
    this.runNote.hidden = this.run === null;
    this.runNote.textContent = t(this.run?.action.kind === 'before' ? 'explainEventNote' : 'explainRunNote');
    this.syncPushers();
  }

  /** 크로노그래프의 버튼은 실물처럼 다음에 일어날 일이 정해져 있다. 크라운을 당긴 동안에는 가운데 버튼이 듣지 않는다. */
  private syncPushers(): void {
    const { chrono, engine } = this.deps.app;
    for (const { action, button } of this.actionButtons) {
      if (action.kind !== 'push') continue;
      const crown = action.pusher === 'crown';
      const label = t(crown ? chrono.next : 'split');
      if (button.textContent !== label) button.textContent = label;
      button.setAttribute('aria-pressed', String(!crown && chrono.splitLocked));
      button.disabled = crown && engine.crownPosition !== 'winding';
    }
  }

  private boundsOf(ids: readonly string[]): THREE.Box3 {
    const box = new THREE.Box3();
    for (const p of this.deps.movement.parts) if (ids.includes(p.id)) box.expandByObject(p.object);
    return box;
  }

  /** 그 부품들이 화면에 들어오게 카메라를 옮긴다. */
  private frame(ids: readonly string[], direction: Direction): void {
    const { camera } = this.deps.handle;
    const sphere = this.boundsOf(ids).getBoundingSphere(new THREE.Sphere());
    const distance = sphereDistance(camera, freeArea(this.root, this.depthRoot), Math.max(sphere.radius, CLOSEST_RADIUS));
    const from = new THREE.Vector3(...direction).normalize().multiplyScalar(distance);
    this.deps.view.flyTo(from.add(sphere.center), sphere.center);
  }

  private shiftCamera(): void {
    centerIn(this.deps.handle.camera, freeArea(this.root, this.depthRoot));
  }

  /** 렌더 루프에서 매 프레임 부른다. */
  update(dt: number): void {
    if (!this.open) return;
    if (this.playing !== null) {
      this.playing += dt;
      if (this.playing > STEP_SECONDS) {
        const next = this.step! + 1;
        const done = next >= this.topic.steps.length;
        this.playing = done ? null : 0;
        this.selectStep(done ? null : next);
      }
    }
    if (this.run) {
      const { action } = this.run;
      if (action.kind === 'pace') {
        const { engine, ownerCity } = this.deps.app;
        const { hour, minute, second } = zonedParts(engine.now, ownerCity.timeZone);
        engine.speed = paceSpeed(action.pace, hour * 3600 + minute * 60 + second);
      }
      this.keepWound();
    }
    this.syncPushers();
    this.placeLabels();
  }

  private placeLabels(): void {
    const { camera } = this.deps.handle;
    const at = this.stepLabels.map(({ anchor }) => {
      const p = anchor.clone().project(camera);
      return new THREE.Vector2(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight);
    });
    // 같은 축에 겹친 부품들의 번호표를 서로 밀어낸다.
    const push = new THREE.Vector2();
    for (let round = 0; round < 6; round += 1) {
      for (let i = 0; i < at.length; i += 1) {
        for (let k = i + 1; k < at.length; k += 1) {
          push.subVectors(at[k], at[i]);
          const gap = push.length();
          if (gap >= LABEL_GAP) continue;
          if (gap < 0.5) push.set(1, 0.4);
          push.setLength((LABEL_GAP - gap) / 2);
          at[k].add(push);
          at[i].sub(push);
        }
      }
    }
    for (const [i, { button }] of this.stepLabels.entries()) button.style.transform = `translate(${at[i].x.toFixed(1)}px, ${at[i].y.toFixed(1)}px)`;
  }
}
