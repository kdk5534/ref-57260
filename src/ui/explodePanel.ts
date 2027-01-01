// '분해' 화면: 시계 전체를 층층이, 또는 기구 하나를 부품마다 펼치고 이름을 띄우고, 고른 것만 남겨 설명한다
import * as THREE from 'three';
import { getLang } from '../core/i18n';
import { LAYERS } from '../explode/layers';
import { MECHANISMS, type Mechanism } from '../explode/mechanisms';
import type { Spread } from '../explode/stack';
import type { Topic } from '../explain/topics';
import { t } from '../i18n/ui';
import type { Disassembly } from '../interaction/disassembly';
import type { MechanismSpread } from '../interaction/mechanismSpread';
import type { ViewController } from '../interaction/viewModes';
import type { MovementHandle } from '../movement/assembly';
import type { SceneHandle } from '../scene/scene';
import { el, injectModeStyleOnce } from './modeStyle';
import { centerIn, frameBoxes, freeArea, sphereDistance, type FreeArea } from './stage';

/** 펼친 시계 전체와 기구 하나를 보는 쪽. 앞이 왼쪽, 뒤가 오른쪽에 온다. 기구는 조각이 적어 앞쪽으로 더 돌아 본다. */
const FROM = { whole: new THREE.Vector3(1, 0.32, 0.62).normalize(), mechanism: new THREE.Vector3(1, 0.34, 0.75).normalize() } as const;
/** 시계 전체와 기구 하나를 끝까지 펼치거나 조립하는 데 걸리는 시간(초). */
const PLAY_SECONDS = { whole: 7, mechanism: 5 } as const;
/** 다른 것을 고르면 펼친 것을 먼저 조립하는 시간(초). */
const SWITCH_SECONDS = 1.1;
/** 슬라이더를 손으로 옮길 때 따라가는 빠르기(1/s). */
const FOLLOW_RATE = 7;
/** 카메라가 시계 전체를 보는 자리로 날아가는 동안 펼치기를 미루는 시간(초). */
const START_DELAY = 0.9;
/** 층을 골랐을 때 화면에 여유를 두는 배율. */
const LAYER_MARGIN = 1.12;
/** 기구의 단계를 골랐을 때 화면에 담는 가장 작은 반지름(mm). 작은 부품도 이웃과 함께 보인다. */
const CLOSEST_RADIUS = 9;
/** 분해 화면에서 카메라가 물러설 수 있는 거리(mm). 좁은 화면에 펼친 시계 전체를 담으려면 보통 때의 한도보다 멀어야 한다. */
const FARTHEST = 1300;
/** 이웃한 이름표 사이의 가로 거리(px)와, 가장 높은 부품 위로 이름표를 띄우는 높이(mm). */
const LABEL_STEP = 27;
const LABEL_RISE = 6;
/** 이름표를 기울이는 각(도). */
const LABEL_TILT = 48;
/** 비스듬한 이름이 차지하는 높이(px). 시계 위에 비워 둔다. 좁은 화면에서는 글자가 작아 덜 비운다. */
const LABEL_ROOM = { wide: 125, narrow: 80 } as const;
const NARROW = 760;
/** 안내선이 지나는 자리(x, y mm): 가운데, 태엽통 둘, 투르비용. */
const GUIDES: ReadonlyArray<readonly [number, number]> = [[0, 0], [-14.28, 10.96], [14.28, 10.96], [0, -20]];
/** 동그라미 숫자 ①의 코드. */
const CIRCLED_ONE = 0x2460;
const SVG = 'http://www.w3.org/2000/svg';

export interface ExplodeDeps {
  handle: SceneHandle;
  movement: MovementHandle;
  view: ViewController;
  disassembly: Disassembly;
  mechanisms: MechanismSpread;
}

export class ExplodePanel {
  private readonly root = el('aside', 'wx wx-glass wx-explain wx-layers');
  private readonly chips = new Map<Mechanism | null, HTMLButtonElement>();
  private readonly title = el('h2', 'wx-title');
  private readonly summary = el('p', 'wx-summary');
  private readonly list = el('ol', 'wx-steps');
  private rows: HTMLButtonElement[] = [];
  private readonly playButton = el('button');
  private readonly allButton = el('button', '', t('explodeAll'));
  private readonly sliderRoot = el('div', 'wx wx-glass wx-depth');
  private readonly slider = el('input');
  private readonly overlay = el('div', 'wx wx-labels');
  private readonly lines = document.createElementNS(SVG, 'svg');
  /** 조각마다의 이름표와, 그 조각의 부품이 든 줄(층이나 단계)들. */
  private tags: Array<{ button: HTMLButtonElement; line: SVGLineElement; rows: readonly number[] }> = [];
  private readonly guides = new THREE.Group();
  /** 모두 볼 때 이름표가 늘어서는 높이(y mm). 시계의 축과 나란한 줄이라 화면에서도 한 직선이다. */
  private tagY = 0;

  /** 고른 기구. null이면 시계 전체다. */
  private mechanism: Mechanism | null = null;
  /** 고른 것으로 바꾸기 전에, 펼쳐 둔 것을 조립하는 중인지. */
  private switching = false;
  private open = false;
  /** 보통 때 카메라가 물러설 수 있는 거리(mm). */
  private readonly usualFarthest: number;
  /** 슬라이더가 가리키는 진행도. 화면은 이것을 따라간다. */
  private target = 0;
  /** 저절로 펼치거나 조립하는 중인지. */
  private playing = false;
  private delay = 0;

  constructor(private readonly deps: ExplodeDeps) {
    injectModeStyleOnce();
    this.usualFarthest = deps.handle.controls.maxDistance;
    const lang = getLang();
    this.overlay.append(this.lines);
    const chips = el('div', 'wx-topics');
    for (const mechanism of [null, ...MECHANISMS]) {
      const button = el('button', '', mechanism ? mechanism.topic.name[lang] : t('explodeWhole'));
      button.addEventListener('click', () => this.choose(mechanism));
      this.chips.set(mechanism, button);
      chips.append(button);
    }
    const scroll = el('div', 'wx-scroll');
    scroll.append(this.title, this.summary, this.list);
    const foot = el('div', 'wx-foot');
    foot.append(this.playButton, this.allButton);
    this.root.append(chips, scroll, foot);
    this.playButton.addEventListener('click', () => this.play(this.target < 0.5 ? 1 : 0));
    this.allButton.addEventListener('click', () => this.select(null));

    Object.assign(this.slider, { type: 'range', min: '0', max: '1', step: '0.001' });
    this.slider.setAttribute('aria-label', t('modeExplode'));
    this.slider.addEventListener('input', () => {
      if (this.switching) this.start();
      this.showAll();
      this.playing = false;
      this.target = Number(this.slider.value);
      this.sync();
    });
    const marks = el('div', 'wx-depth-marks');
    for (const [key, to] of [['explodeClosed', 0], ['explodeOpen', 1]] as const) {
      const button = el('button', '', t(key));
      button.addEventListener('click', () => this.play(to));
      marks.append(button);
    }
    this.sliderRoot.append(this.slider, marks);

    const material = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false });
    const axis = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -0.5), new THREE.Vector3(0, 0, 0.5)]);
    for (const [x, y] of GUIDES) {
      const line = new THREE.Line(axis, material);
      line.position.set(x, y, 0);
      this.guides.add(line);
    }
    this.guides.visible = false;
    deps.handle.scene.add(this.guides);

    for (const node of [this.root, this.sliderRoot, this.overlay]) node.hidden = true;
    document.body.append(this.overlay, this.root, this.sliderRoot);
    window.addEventListener('resize', () => { if (this.open) this.fit(); });
  }

  /** 화면을 연다. 주제를 주면 그 기구만 바로 남기고, 주지 않으면 마지막에 보던 것을 연다. */
  enter(topic?: Topic): void {
    this.open = true;
    for (const node of [this.root, this.sliderRoot, this.overlay]) node.hidden = false;
    this.deps.handle.controls.maxDistance = FARTHEST;
    centerIn(this.deps.handle.camera, this.area());
    if (topic) this.mechanism = MECHANISMS.find((m) => m.topic === topic)!;
    this.fillList();
    this.start(topic !== undefined);
  }

  leave(): void {
    this.open = false;
    this.playing = false;
    this.switching = false;
    this.target = 0;
    this.slider.value = '0';
    this.deps.mechanisms.show(null, true);
    this.deps.disassembly.reset();
    this.guides.visible = false;
    for (const node of [this.root, this.sliderRoot, this.overlay]) node.hidden = true;
    this.deps.handle.camera.clearViewOffset();
    this.deps.handle.controls.maxDistance = this.usualFarthest;
  }

  /** 화면의 부품을 눌렀을 때. 그 부품이 든 층이나 단계를 고르고 true를 돌려준다. 이미 고른 것이면 부품 설명에 맡긴다. */
  pick(partId: string): boolean {
    if (!this.open) return false;
    const { disassembly, mechanisms, movement } = this.deps;
    const part = movement.parts.find((p) => p.id === partId)!;
    const row = this.mechanism ? mechanisms.stepOfPart(part) : disassembly.layerOf(part);
    if (row === undefined || row === this.spread.selected) return false;
    this.select(row);
    return true;
  }

  /** 지금 화면에 펼치는 것. */
  private get spread(): Spread {
    const { disassembly, mechanisms } = this.deps;
    return mechanisms.mechanism ? mechanisms : disassembly;
  }

  /** 다른 기구나 시계 전체를 고른다. 펼쳐 둔 것이 있으면 먼저 조립한다. */
  private choose(mechanism: Mechanism | null): void {
    if (mechanism === this.mechanism) return;
    this.mechanism = mechanism;
    this.showAll();
    this.fillList();
    this.switching = true;
    this.playing = true;
    this.target = 0;
    this.sync();
  }

  /** 고른 것만 남기고 펼치기 시작한다. */
  private start(instant = false): void {
    this.switching = false;
    this.spread.setAmount(0);
    this.deps.mechanisms.show(this.mechanism, instant);
    this.fillTags();
    this.flyToAll();
    this.delay = START_DELAY;
    this.play(1);
  }

  /** 오른쪽 목록: 시계 전체면 층마다, 기구면 힘이 지나는 단계마다 한 줄이다. */
  private fillList(): void {
    const lang = getLang();
    const { layers } = this.deps.disassembly;
    const topic = this.mechanism?.topic;
    this.title.textContent = topic ? topic.name[lang] : t('modeExplode');
    this.summary.textContent = t(topic ? 'explodeMechanismSummary' : 'explodeSummary');
    const entries = topic
      ? topic.steps.map((s) => [s.title[lang], s.body[lang]])
      : LAYERS.map((l, i) => [l.name[lang], `${l.body[lang]} ${t('explodeCount').replace('{n}', String(layers[i].parts.length))}`]);
    this.rows = entries.map(([title, body], i) => {
      const row = el('button', 'wx-step');
      row.append(el('span', 'wx-num', String(i + 1)), el('span', 'wx-step-title', title), el('span', 'wx-step-body', body));
      row.addEventListener('click', () => this.toggle(i));
      return row;
    });
    this.list.replaceChildren(...this.rows.map((row) => {
      const item = el('li');
      item.append(row);
      return item;
    }));
    for (const [mechanism, chip] of this.chips) chip.setAttribute('aria-pressed', String(mechanism === this.mechanism));
    this.title.scrollIntoView({ block: 'nearest' });
  }

  /** 시계 위의 이름표: 층이나 조각마다 하나다. 기구에서는 앞에 단계 번호를 붙인다. */
  private fillTags(): void {
    const lang = getLang();
    const steps = this.mechanism?.topic.steps ?? [];
    const entries = this.mechanism?.slices.map(({ name, parts }) => {
      const rows = steps.flatMap((s, i) => (s.parts.some((p) => parts.includes(p)) ? [i] : []));
      return { text: `${rows.map((i) => String.fromCodePoint(CIRCLED_ONE + i)).join('')} ${name[lang]}`, rows };
    }) ?? LAYERS.map((l, i) => ({ text: l.name[lang], rows: [i] }));
    for (const { button } of this.tags) button.remove();
    this.lines.replaceChildren();
    this.tags = entries.map(({ text, rows }) => {
      const button = el('button', 'wx-tag', text);
      button.addEventListener('click', () => this.toggle(rows[0]));
      const line = document.createElementNS(SVG, 'line');
      this.lines.append(line);
      this.overlay.append(button);
      return { button, line, rows };
    });
    this.tagY = Math.max(...this.spread.stack.rests.map((box) => box.max.y)) + LABEL_RISE;
    // 투르비용의 축은 투르비용이 있을 때만 긋는다.
    this.guides.children[GUIDES.length - 1].visible = !this.mechanism || this.mechanism.topic.id === 'tourbillon';
  }

  private toggle(i: number): void {
    this.select(this.spread.selected === i ? null : i);
  }

  private area(): FreeArea {
    return freeArea(this.root, this.sliderRoot, LABEL_ROOM[window.innerWidth > NARROW ? 'wide' : 'narrow']);
  }

  private play(to: number): void {
    if (this.switching) this.start();
    this.showAll();
    this.target = to;
    this.playing = true;
    this.sync();
  }

  /** 층 하나만 보던 중이면 전체로 돌아간 뒤 펼친다. */
  private showAll(): void {
    if (this.spread.selected === null) return;
    this.select(null);
    this.delay = START_DELAY;
  }

  private select(i: number | null): void {
    // 조립하는 사이에 새 목록을 누르면 기다리지 않고 바로 바꾼다.
    if (this.switching) this.start();
    const { view, handle } = this.deps;
    const { spread } = this;
    spread.isolate(i);
    this.sync();
    if (i === null) {
      this.flyToAll();
      return;
    }
    // 펼치는 도중에 골라도 카메라는 다 펼친 자리로 간다.
    const now = spread.stack.amount;
    spread.stack.amount = this.target;
    const box = spread.frameOf(i);
    if (this.mechanism) {
      // 기구의 단계는 펼친 줄이 보이게 옆에서 본다.
      const center = box.getCenter(new THREE.Vector3());
      const near = new THREE.Vector3(CLOSEST_RADIUS, CLOSEST_RADIUS, CLOSEST_RADIUS);
      box.expandByPoint(center.clone().add(near)).expandByPoint(center.sub(near));
      const { camera, target } = frameBoxes(handle.camera, this.area(), this.withTag(box), FROM.mechanism);
      view.flyTo(camera, target);
    } else {
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      // 앞에서 비스듬히 본다. 뒷면의 층과, 앞이 브릿지에 가린 크로노그래프는 뒤에서 본다.
      const from = new THREE.Vector3(0.55, 0.28, /^(back|chronograph)/.test(LAYERS[i].id) ? -1 : 1).normalize();
      const distance = sphereDistance(handle.camera, this.area(), sphere.radius) * LAYER_MARGIN;
      view.flyTo(from.multiplyScalar(distance).add(sphere.center), sphere.center);
    }
    spread.stack.amount = now;
    this.rows[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** 이름표가 지금 늘어서는 줄의 자리(x, y mm). 기구의 단계를 고르면 그 부품 바로 위로 내려온다. */
  private tagLine(): THREE.Vector2 {
    const { selected } = this.spread;
    if (!this.mechanism || selected === null) return new THREE.Vector2(0, this.tagY);
    const { min, max } = this.spread.frameOf(selected);
    return new THREE.Vector2((min.x + max.x) / 2, max.y + LABEL_RISE);
  }

  /** 상자와, 그 위에 이름표가 붙는 점. */
  private withTag(box: THREE.Box3): THREE.Box3[] {
    const { x, y } = this.tagLine();
    const tag = new THREE.Vector3(x, y, (box.min.z + box.max.z) / 2);
    return [box, new THREE.Box3(tag, tag)];
  }

  /** 카메라가 지금 보는 곳에서 카메라로 가는 방향. */
  private direction(): THREE.Vector3 {
    const { camera, controls } = this.deps.handle;
    return new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
  }

  private overall(direction: THREE.Vector3): { camera: THREE.Vector3; target: THREE.Vector3 } {
    const { handle } = this.deps;
    const { stack } = this.spread;
    const boxes = stack.rests.flatMap((_, i) => this.withTag(stack.boxOf(i)));
    return frameBoxes(handle.camera, this.area(), boxes, direction);
  }

  private flyToAll(): void {
    const { camera, target } = this.overall(FROM[this.mechanism ? 'mechanism' : 'whole']);
    this.deps.view.flyTo(camera, target);
  }

  /** 보던 방향을 지키며 펼친 시계 전체가 들어오게 물러선다. */
  private fit(): void {
    const { handle } = this.deps;
    centerIn(handle.camera, this.area());
    if (this.spread.selected !== null) return;
    const { camera, target } = this.overall(this.direction());
    handle.camera.position.copy(camera);
    handle.controls.target.copy(target);
  }

  private sync(): void {
    const { selected } = this.spread;
    for (const [i, row] of this.rows.entries()) {
      row.setAttribute('aria-pressed', String(i === selected));
      (row.lastElementChild as HTMLElement).hidden = i !== selected;
    }
    for (const { button, rows } of this.tags) button.classList.toggle('wx-on', selected !== null && rows.includes(selected));
    this.playButton.textContent = t(this.target < 0.5 ? 'explodeOpenAll' : 'explodeCloseAll');
    this.allButton.disabled = selected === null;
  }

  /** 렌더 루프에서 매 프레임 부른다. */
  update(dt: number): void {
    if (!this.open) return;
    const { disassembly, mechanisms } = this.deps;
    disassembly.update(dt);
    this.delay = Math.max(0, this.delay - dt);
    const { amount } = this.spread.stack;
    const left = this.target - amount;
    if (left !== 0 && this.delay === 0) {
      const seconds = this.switching ? SWITCH_SECONDS : PLAY_SECONDS[mechanisms.mechanism ? 'mechanism' : 'whole'];
      const step = this.playing ? Math.sign(left) * (dt / seconds) : left * (1 - Math.exp(-FOLLOW_RATE * dt));
      this.spread.setAmount(Math.abs(left) <= Math.max(Math.abs(step), 0.0005) ? this.target : amount + step);
      if (this.playing) this.slider.value = String(this.spread.stack.amount);
      this.fit();
    }
    if (this.switching && this.spread.stack.amount === 0) this.start();
    mechanisms.update(dt);
    this.placeGuides();
    this.placeTags();
  }

  private placeGuides(): void {
    const { stack, selected } = this.spread;
    this.guides.visible = selected === null && stack.amount > 0;
    if (!this.guides.visible) return;
    const { min, max } = stack.boundsAt(stack.amount);
    this.guides.position.z = (min.z + max.z) / 2;
    this.guides.scale.z = max.z - min.z;
  }

  /** 층 위에 이름을 비스듬히 띄운다. 한 줄로 늘어세우고 가는 선으로 제 층에 잇는다. */
  private placeTags(): void {
    const { camera } = this.deps.handle;
    const { stack, selected } = this.spread;
    const at = this.tagLine();
    camera.updateMatrixWorld();
    // 기구의 단계를 고르면 그 부품의 이름만 남긴다. 나머지 가운데에는 카메라 뒤로 간 것도 있다.
    const named = this.tags.flatMap(({ button, line, rows }, i) => {
      const shown = selected === null || rows.includes(selected);
      button.hidden = !shown;
      line.style.display = shown ? '' : 'none';
      if (!shown) return [];
      const box = stack.boxOf(i);
      const z = (box.min.z + box.max.z) / 2;
      const toScreen = (y: number): THREE.Vector2 => {
        const p = new THREE.Vector3(at.x, y, z).project(camera);
        return new THREE.Vector2(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight);
      };
      return [{ button, line, top: toScreen(box.max.y), tag: toScreen(at.y) }];
    });
    const first = named[0].tag.clone();
    const last = named[named.length - 1].tag;
    const span = Math.abs(last.x - first.x);
    const slope = named.length > 1 ? (last.y - first.y) / (last.x - first.x) : 0;
    const { width } = this.area();
    if (last.x < first.x) named.reverse();
    const reach = named[named.length - 1].button.offsetWidth * Math.cos(THREE.MathUtils.degToRad(LABEL_TILT));
    const row = LABEL_STEP * (named.length - 1);
    // 앞이나 뒤에서 보면 층이 한자리에 포개지고, 휴대폰에서는 폭이 모자라 이름을 나란히 놓을 수 없다.
    const visible = (this.mechanism || selected === null) && !this.switching && span >= row * 0.7 && row + reach <= width;
    this.overlay.classList.toggle('wx-hide', !visible);
    if (!visible) return;
    const x = named.map((n) => n.tag.x);
    for (let round = 0; round < 40; round += 1) {
      for (let k = 1; k < x.length; k += 1) {
        const push = (LABEL_STEP - (x[k] - x[k - 1])) / 2;
        if (push <= 0) continue;
        x[k] += push;
        x[k - 1] -= push;
      }
      // 마지막 이름이 오른쪽으로 잘리지 않게 묶는다. 이웃은 다음 바퀴에 밀려난다. 펼친 줄이 화면보다 길게 다가가 있으면 그대로 둔다.
      if (span <= width) x[x.length - 1] = Math.min(x[x.length - 1], width - reach);
    }
    for (const [k, { button, line, top }] of named.entries()) {
      const y = first.y + (x[k] - first.x) * slope;
      button.style.transform = `translate(${x[k].toFixed(1)}px, ${y.toFixed(1)}px) rotate(-${LABEL_TILT}deg)`;
      line.setAttribute('x1', top.x.toFixed(1));
      line.setAttribute('y1', top.y.toFixed(1));
      line.setAttribute('x2', x[k].toFixed(1));
      line.setAttribute('y2', y.toFixed(1));
    }
  }
}
