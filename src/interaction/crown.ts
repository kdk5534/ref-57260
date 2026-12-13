// 크라운(와인딩/세팅) 마우스 휠·클릭 인터랙션과 회전 스핀 애니메이션을 담당하는 모듈
import * as THREE from 'three';
import { SceneHandle } from '../scene/scene';
import { MovementHandle } from '../movement/assembly';
import { TimeEngine } from '../core/timeEngine';

/** 휠 한 노치당 감기 턴 수(winding 모드). */
const WIND_TURNS_PER_NOTCH = 0.5;
/** 휠 한 노치당 분 조정량(setting 모드). */
const SETTING_MINUTES_PER_NOTCH = 1;
/** 휠 입력 1회당 부여하는 스핀 각속도(rad/s). */
const SPIN_IMPULSE = 10;
/** 스핀 감쇠율(1/s). */
const SPIN_DECAY = 6;

/**
 * 크라운 인터랙션.
 * 실제 지오메트리(geometry/caseParts.ts createCrownGeometry)는 원통 축이 로컬 +Y라 회전은 Y축을 쓴다
 * (스펙 문구는 z축 스핀이었지만, Y축이어야 손으로 크라운을 돌리는 실제 동작처럼 보인다 —
 * context-notes.md 6단계 절 참고).
 */
export class CrownController {
  private readonly handle: SceneHandle;
  private readonly movement: MovementHandle;
  private readonly engine: TimeEngine;
  private readonly container: HTMLElement;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private spinVelocity = 0;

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
    if (this.engine.crownPosition === 'winding') {
      this.engine.windMovement(dir * WIND_TURNS_PER_NOTCH);
    } else {
      this.engine.adjustMinutes(dir * SETTING_MINUTES_PER_NOTCH);
    }
    this.spinVelocity += dir * SPIN_IMPULSE;
  };

  private onClick = (ev: MouseEvent): void => {
    if (!this.isOverCrown(ev.clientX, ev.clientY)) return;
    this.engine.crownPosition = this.engine.crownPosition === 'winding' ? 'setting' : 'winding';
  };

  /** 렌더 루프에서 매 프레임 호출. 스핀 각속도를 감쇠시키며 크라운을 회전시킨다. */
  update(dt: number): void {
    if (Math.abs(this.spinVelocity) < 0.001) {
      this.spinVelocity = 0;
      return;
    }
    this.movement.crown.rotation.y += this.spinVelocity * dt;
    this.spinVelocity *= Math.exp(-SPIN_DECAY * dt);
  }
}
