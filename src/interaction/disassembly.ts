// 시계를 층층이 펼치는 컨트롤러('분해' 모드): 바깥 층부터 한 겹씩 축을 따라 떨어지고, 되돌리면 그대로 조립된다
import * as THREE from 'three';
import { ANCHOR, LAYERS, layerOf } from '../explode/layers';
import { Stack, type Spread } from '../explode/stack';
import type { MovementHandle, PartEntry } from '../movement/assembly';
import { isDrawable, registerLook, setLookOpacity, setLookShade, type Drawable } from '../scene/meshLook';

/** 다 펼쳤을 때 이웃한 층 사이에 두는 틈(mm). */
const GAP = 7;
/** 나사가 부품에서 빠지는 거리(mm). 층 사이의 틈보다 작아 옆 층에 닿지 않는다. */
export const SCREW_PULL = 5;
/** 층을 고를 때 나머지가 사라지고 나타나는 빠르기(1/s). */
export const FADE_RATE = 8;
/** 바늘 층만 남겼을 때의 밝기. 짙은 파란 바늘은 다이얼 없이 어두운 배경에 묻힌다. */
export const HANDS_SHADE = 8;

export interface LayerState {
  parts: PartEntry[];
  /** 조립된 시계에서 층의 부품들이 차지하는 자리. 여러 층을 꿰는 가는 축은 넣지 않는다. */
  rest: THREE.Box3;
  /** 다 펼쳤을 때 축 방향으로 옮긴 거리(mm). */
  travel: number;
}

export class Disassembly implements Spread {
  readonly layers: LayerState[];
  readonly stack: Stack;
  private readonly indexOf = new Map<PartEntry, number>();
  private readonly meshes: Drawable[][];
  /** 층마다, 부품의 부모 아래에 끼운 그룹과 그 부모의 좌표로 본 시계의 축(1mm). */
  private readonly movers: Array<{ group: THREE.Group; axis: THREE.Vector3; layer: number }> = [];
  private readonly shown: number[];
  private isolated: number | null = null;

  constructor(private readonly movement: MovementHandle) {
    const { parts, group, caseGroup } = movement;
    group.updateMatrixWorld(true);
    caseGroup.updateMatrixWorld(true);
    this.layers = LAYERS.map(() => ({ parts: [], rest: new THREE.Box3(), travel: 0 }));
    this.meshes = LAYERS.map(() => []);

    const isPart = new Set(parts.map((p) => p.object));
    const nested = (o: THREE.Object3D): boolean => {
      for (let q = o.parent; q; q = q.parent) if (isPart.has(q)) return true;
      return false;
    };
    const tops = parts.filter((p) => !nested(p.object));
    const byObject = new Map(parts.map((p) => [p.object, p]));
    const movers = new Map<THREE.Object3D, Map<number, THREE.Group>>();
    for (const part of tops) {
      const box = new THREE.Box3().setFromObject(part.object);
      const layer = LAYERS.findIndex((l) => l.id === layerOf(part, box.min.z, box.max.z));
      this.layers[layer].rest.union(box);
      // 부품 안에 든 부품은 겉의 부품과 함께 움직인다.
      part.object.traverse((o) => {
        const inner = byObject.get(o);
        if (inner) {
          this.layers[layer].parts.push(inner);
          this.indexOf.set(inner, layer);
        }
        if (isDrawable(o)) {
          registerLook(o);
          this.meshes[layer].push(o);
        }
      });
      const parent = part.object.parent!;
      const byLayer = movers.get(parent) ?? new Map<number, THREE.Group>();
      movers.set(parent, byLayer);
      let mover = byLayer.get(layer);
      if (!mover) {
        mover = new THREE.Group();
        byLayer.set(layer, mover);
        parent.add(mover);
        const axis = new THREE.Vector3(0, 0, 1).applyMatrix3(new THREE.Matrix3().setFromMatrix4(parent.matrixWorld).invert());
        this.movers.push({ group: mover, axis, layer });
      }
      // add()는 부품의 로컬 자리를 그대로 둔다. 기구가 부품을 돌리고 옮기는 데는 영향이 없다.
      mover.add(part.object);
    }

    this.stack = new Stack(this.layers.map((l) => l.rest), LAYERS.findIndex((l) => l.id === ANCHOR), GAP);
    for (const [i, travel] of this.stack.offsetsAt(1).entries()) this.layers[i].travel = travel;
    this.shown = LAYERS.map(() => 1);
  }

  layerOf(part: PartEntry): number {
    return this.indexOf.get(part)!;
  }

  get selected(): number | null {
    return this.isolated;
  }

  frameOf(i: number): THREE.Box3 {
    return this.stack.boxOf(i);
  }

  /** 조립(0)에서 분해(1)까지 펼친다. */
  setAmount(t: number): void {
    this.stack.amount = t;
    for (const { group, axis, layer } of this.movers) group.position.copy(axis).multiplyScalar(this.stack.offsets[layer]);
    this.placeHardware();
  }

  /** 이 층만 남긴다. null이면 모두 보인다. */
  isolate(i: number | null): void {
    this.isolated = i;
    for (const [k, { id }] of LAYERS.entries()) {
      if (id.endsWith('Hands')) for (const mesh of this.meshes[k]) setLookShade(mesh, this, k === i ? HANDS_SHADE : 1);
    }
  }

  /** 모두 조립하고 원래대로 되돌린다. */
  reset(): void {
    this.isolate(null);
    for (const i of this.shown.keys()) this.show(i, 1);
    this.setAmount(0);
  }

  /** 렌더 루프에서 매 프레임 부른다. */
  update(dt: number): void {
    let changed = false;
    for (const [i, now] of this.shown.entries()) {
      const to = this.isolated === null || this.isolated === i ? 1 : 0;
      if (now === to) continue;
      const next = THREE.MathUtils.lerp(to, now, Math.exp(-FADE_RATE * dt));
      this.show(i, Math.abs(next - to) < 0.02 ? to : next);
      changed = true;
    }
    if (changed) this.placeHardware();
  }

  private show(i: number, opacity: number): void {
    this.shown[i] = opacity;
    for (const mesh of this.meshes[i]) setLookOpacity(mesh, this, opacity);
  }

  private placeHardware(): void {
    this.movement.hardware.setLayers((mount) => {
      const i = this.indexOf.get(mount)!;
      return this.shown[i] < 0.5 ? null : { z: this.stack.offsets[i], pull: SCREW_PULL * this.stack.openness(i) };
    });
  }
}
