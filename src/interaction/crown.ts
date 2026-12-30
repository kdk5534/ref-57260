// 크라운(와인딩/세팅) 마우스 휠·클릭 인터랙션을 담당하는 모듈. 돌린 만큼 태엽이 감기거나 바늘이 돌고, 크라운의 각은 기구가 되돌려 준다
import * as THREE from 'three';
import { SceneHandle } from '../scene/scene';
import { MovementHandle } from '../movement/assembly';
import { TimeEngine } from '../core/timeEngine';
import { KEYLESS_TEETH, MINUTES_PER_CROWN_TURN } from '../movement/modules/keyless';
import { BATCHED_LAYER } from '../scene/meshBatch';

/** 휠 한 노치당 감기 턴 수(winding 모드). */
const WIND_TURNS_PER_NOTCH = 0.5;
/** 휠 한 노치당 분 조정량(setting 모드). */
const SETTING_MINUTES_PER_NOTCH = 1;
/** 알람 크라운 한 바퀴에 감기 휠이 도는 각(rad). */
const ALARM_WHEEL_PER_TURN = (Math.PI * 2 * KEYLESS_TEETH.alarmWindingPinion) / KEYLESS_TEETH.alarmWindingWheel;
/** 한 노치 분량을 돌리는 빠르기의 감쇠율(1/s). */
const SPIN_DECAY = 6;
/** 손이 크라운을 돌리는 가장 빠른 속도(턴/s). */
const SPIN_MAX = 4;
/** 남은 회전이 이보다 작으면 마저 돌리고 손을 놓는다(턴). */
const SPIN_REST = 0.002;

/** 크라운으로 하는 일. 앞의 셋은 큰 크라운이, alarm은 알람 크라운이 한다. */
type CrownJob = 'setting' | 'movement' | 'striking' | 'alarm';
export type WindJob = Exclude<CrownJob, 'setting'>;
const JOBS: readonly CrownJob[] = ['setting', 'movement', 'striking', 'alarm'];

/**
 * 크라운 인터랙션. 휠을 굴리거나 감기 버튼을 누른 만큼을 남은 회전으로 쌓아 두고, 한 손으로 하듯 한 가지씩 매 프레임 조금씩 돌린다.
 * 감기 위치에서는 위로 굴리면 무브먼트 배럴이, 아래로 굴리면 타격 배럴이 감긴다. 크라운이 도는 모습은 감긴 태엽과 돈
 * 바늘에서 키리스 웍스가 정하므로(kinematics), 다 감기면 크라운도 멈춘다.
 */
export class CrownController {
  private readonly handle: SceneHandle;
  private readonly movement: MovementHandle;
  private readonly engine: TimeEngine;
  private readonly container: HTMLElement;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  /** 아직 돌리지 않은 회전(턴). setting만 음수가 될 수 있다. */
  private readonly pending: Record<CrownJob, number> = { setting: 0, movement: 0, striking: 0, alarm: 0 };

  constructor(handle: SceneHandle, movement: MovementHandle, engine: TimeEngine, container: HTMLElement) {
    this.handle = handle;
    this.movement = movement;
    this.engine = engine;
    this.container = container;
    this.raycaster.layers.enable(BATCHED_LAYER);

    // 캡처 단계에서 컨테이너(캔버스의 조상)에 걸어 OrbitControls의 휠 줌보다 먼저 가로챈다.
    container.addEventListener('wheel', this.onWheel, { capture: true, passive: false });
    container.addEventListener('click', this.onClick);
  }

  private isOverCrown(clientX: number, clientY: number): boolean {
    const rect = this.container.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.handle.camera);
    return this.raycaster.intersectObject(this.movement.crown, true).length > 0;
  }

  private onWheel = (ev: WheelEvent): void => {
    if (!this.isOverCrown(ev.clientX, ev.clientY)) return;
    ev.preventDefault();
    ev.stopPropagation();

    const dir = ev.deltaY < 0 ? 1 : -1;
    if (this.engine.crownPosition === 'winding') this.wind(dir > 0 ? 'movement' : 'striking', WIND_TURNS_PER_NOTCH);
    else this.pending.setting += (dir * SETTING_MINUTES_PER_NOTCH) / MINUTES_PER_CROWN_TURN;
  };

  private onClick = (ev: MouseEvent): void => {
    if (!this.isOverCrown(ev.clientX, ev.clientY)) return;
    this.engine.crownPosition = this.engine.crownPosition === 'winding' ? 'setting' : 'winding';
  };

  /** 크라운을 turns바퀴 감는다. 큰 크라운이 당겨져 있으면 먼저 밀어 넣는다. */
  wind(job: WindJob, turns: number): void {
    if (job !== 'alarm') this.engine.crownPosition = 'winding';
    this.pending[job] += turns;
  }

  /** 렌더 루프에서 매 프레임 호출. 남은 회전을 감쇠시키며 돌린다. 알람 크라운은 시각을 맞추는 동안(alarmSetting) 기다린다. */
  update(dt: number, alarmSetting: boolean): void {
    const { pending, engine } = this;
    // 크라운을 당기거나 밀면 하던 일은 거기서 끝난다. 맞추던 바늘은 정한 분까지 마저 돌린다.
    const cut: CrownJob[] = engine.crownPosition === 'winding' ? ['setting'] : ['movement', 'striking'];
    if (cut.some((k) => pending[k] !== 0)) {
      this.turn('setting', engine.crownPosition === 'winding' ? pending.setting : 0);
      for (const k of cut) pending[k] = 0;
      engine.releaseCrown();
    }
    const job = JOBS.find((k) => pending[k] !== 0);
    if (!job || dt <= 0) return;
    const left = pending[job];
    const eased = Math.min(Math.abs(left) * (1 - Math.exp(-SPIN_DECAY * dt)), SPIN_MAX * dt);
    if (job === 'alarm') {
      if (alarmSetting || !this.movement.keyless.engageAlarm('winding', eased * ALARM_WHEEL_PER_TURN)) return;
    } else if (!this.movement.keyless.engage(job)) return;
    this.turn(job, Math.abs(left) < SPIN_REST ? left : Math.sign(left) * eased);
    if (pending[job] === 0) engine.releaseCrown();
  }

  private turn(job: CrownJob, turns: number): void {
    this.pending[job] -= turns;
    if (job === 'setting') this.engine.adjustMinutes(turns * MINUTES_PER_CROWN_TURN);
    else if (job === 'movement') this.engine.windMovement(turns);
    else if (job === 'striking') {
      if (this.movement.keyless.strikingReleased) this.movement.keyless.spinFree(turns);
      else this.engine.windStriking(turns);
    }
    else this.engine.windAlarm(turns);
  }
}
