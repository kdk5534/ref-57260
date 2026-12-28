// 크라운(와인딩/세팅) 마우스 휠·클릭 인터랙션을 담당하는 모듈. 돌린 만큼 태엽이 감기거나 바늘이 돌고, 크라운의 각은 기구가 되돌려 준다
import * as THREE from 'three';
import { SceneHandle } from '../scene/scene';
import { MovementHandle } from '../movement/assembly';
import { TimeEngine } from '../core/timeEngine';
import { MINUTES_PER_CROWN_TURN } from '../movement/modules/keyless';

/** 휠 한 노치당 감기 턴 수(winding 모드). */
const WIND_TURNS_PER_NOTCH = 0.5;
/** 휠 한 노치당 분 조정량(setting 모드). */
const SETTING_MINUTES_PER_NOTCH = 1;
/** 한 노치 분량을 돌리는 빠르기의 감쇠율(1/s). */
const SPIN_DECAY = 6;
/** 남은 회전이 이보다 작으면 마저 돌리고 손을 놓는다(턴). */
const SPIN_REST = 0.002;

/**
 * 크라운 인터랙션. 휠을 굴린 만큼을 남은 회전으로 쌓아 두고 매 프레임 조금씩 돌린다.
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
  /** 아직 돌리지 않은 회전(턴). */
  private pending = 0;

  constructor(handle: SceneHandle, movement: MovementHandle, engine: TimeEngine, container: HTMLElement) {
    this.handle = handle;
    this.movement = movement;
    this.engine = engine;
    this.container = container;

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
    this.pending += dir * (this.engine.crownPosition === 'winding'
      ? WIND_TURNS_PER_NOTCH : SETTING_MINUTES_PER_NOTCH / MINUTES_PER_CROWN_TURN);
  };

  private onClick = (ev: MouseEvent): void => {
    if (!this.isOverCrown(ev.clientX, ev.clientY)) return;
    this.finish();
    this.engine.crownPosition = this.engine.crownPosition === 'winding' ? 'setting' : 'winding';
  };

  /** 렌더 루프에서 매 프레임 호출. 남은 회전을 감쇠시키며 돌린다. */
  update(dt: number): void {
    if (this.pending === 0) return;
    if (this.engine.crownPosition === 'winding' && !this.movement.keyless.engage(this.pending > 0 ? 'movement' : 'striking')) return;
    if (Math.abs(this.pending) < SPIN_REST) {
      this.finish();
      return;
    }
    const turns = this.pending * (1 - Math.exp(-SPIN_DECAY * dt));
    this.pending -= turns;
    this.turn(turns);
  }

  /** 남은 회전을 마저 돌리고 손을 놓는다. */
  private finish(): void {
    this.turn(this.pending);
    this.pending = 0;
    this.engine.releaseCrown();
  }

  private turn(turns: number): void {
    if (this.engine.crownPosition === 'setting') this.engine.adjustMinutes(turns * MINUTES_PER_CROWN_TURN);
    else if (turns > 0) this.engine.windMovement(turns);
    else this.engine.windStriking(-turns);
  }
}
