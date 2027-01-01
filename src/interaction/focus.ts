// 고른 부품만 남기고 겉에서 속으로 케이스·다이얼·판·나머지 기구를 차례로 걷어 내는 컨트롤러('작동 원리' 모드)
import * as THREE from 'three';
import type { MovementHandle } from '../movement/assembly';
import { isDrawable, registerLook, setLookOpacity, setLookShade, setSteelGlow, type Drawable } from '../scene/meshLook';

export type Layer = 'case' | 'dial' | 'plate' | 'works';

/** 층마다 걷히기 시작하는 깊이와 다 걷히는 깊이, 다 걷힌 뒤에 남는 투명도. 케이스는 윤곽만 희미하게 남긴다. */
const LAYERS: Readonly<Record<Layer, readonly [from: number, to: number, rest: number]>> = {
  case: [0, 0.25, 0.045],
  dial: [0.2, 0.45, 0],
  plate: [0.45, 0.7, 0],
  works: [0.72, 1, 0],
};

/** 겉(0)에서 속(1)까지의 깊이에서 그 층의 투명도. */
export function layerOpacity(layer: Layer, depth: number): number {
  const [from, to, rest] = LAYERS[layer];
  return 1 - (1 - rest) * THREE.MathUtils.smoothstep(depth, from, to);
}

/** 단계 하나를 볼 때 나머지 단계의 부품에 남기는 밝기. */
const OTHER_STEP_SHADE = 0.22;
/** 다이얼이 걷히면서 고르지 않은 부품이 어두워지는 깊이와, 다 어두워진 밝기. */
const REST_SHADE = { from: 0.2, to: 0.45, value: 0.3 } as const;
/** 지금 단계의 부품을 가리는 겉 부품에 남기는 투명도. */
const THROUGH_OPACITY = 0.1;
/** 깊이가 목표를 따라가는 빠르기(1/s). */
const DEPTH_RATE = 3.5;

/** 한 부품(또는 어느 부품에도 속하지 않는 메시들)의 메시와 층. */
interface Piece {
  id: string | null;
  layer: Layer;
  meshes: Drawable[];
}

export class FocusController {
  private readonly pieces: Piece[] = [];
  /** 고른 부품의 축. 원본은 그룹마다 한 배치라 축만 따로 띄울 수 없어, 필요한 것만 겹쳐 그린다. */
  private readonly arbors = new THREE.Group();
  private lit: ReadonlySet<string> | null = null;
  /** 지금 단계의 부품. null이면 모든 단계를 함께 본다. */
  private stepParts: ReadonlySet<string> | null = null;
  private through: ReadonlySet<string> = new Set();
  private depth = 0;
  private targetDepth = 0;

  constructor(private readonly movement: MovementHandle) {
    this.arbors.name = 'focusArbors';
    movement.group.add(this.arbors);

    const idOf = new Map(movement.parts.map((p) => [p.object, p]));
    const batches = new Set<THREE.Object3D>(movement.hardware.staticSet.group.children);
    const dials = new Set<THREE.Object3D>([movement.dials.front.group, movement.dials.back.group]);
    const byKey = new Map<string, Piece>();
    const visit = (o: THREE.Object3D, id: string | null, layer: Layer): void => {
      const part = idOf.get(o);
      if (dials.has(o)) layer = 'dial';
      if (part) {
        id = part.id;
        // 다이얼 판은 그룹이 case라, 다이얼 안에 있으면 그룹을 따지지 않는다.
        if (layer !== 'dial') layer = part.groupId === 'case' ? 'case' : part.groupId === 'base' ? 'plate' : 'works';
      } else if (batches.has(o)) layer = 'plate';
      if (isDrawable(o)) {
        registerLook(o);
        const key = `${id}|${layer}`;
        let piece = byKey.get(key);
        if (!piece) {
          piece = { id, layer, meshes: [] };
          byKey.set(key, piece);
          this.pieces.push(piece);
        }
        piece.meshes.push(o);
      }
      for (const child of o.children) if (child !== this.arbors) visit(child, id, layer);
    };
    visit(movement.group, null, 'works');
    visit(movement.caseGroup, null, 'case');
  }

  /** 이 부품들만 남길 것으로 정한다. 깊이는 setDepth가 정한다. */
  show(ids: Iterable<string>): void {
    this.lit = new Set(ids);
    this.setStep(null);
  }

  /** 모두 원래대로 되돌린다. */
  clear(): void {
    this.lit = null;
    this.depth = 0;
    this.targetDepth = 0;
    this.setStep(null);
  }

  /** 겉(0)에서 속(1)까지 얼마나 들여다볼지. */
  setDepth(depth: number): void {
    this.targetDepth = THREE.MathUtils.clamp(depth, 0, 1);
  }

  /** 이 단계의 부품만 밝게 두고 나머지 단계는 어둡게 한다. through는 앞을 가려 비쳐 보이게 할 부품이다. null이면 모두 밝다. */
  setStep(ids: readonly string[] | null, through: readonly string[] = []): void {
    this.stepParts = ids && new Set(ids);
    this.through = new Set(through);
    this.buildArbors();
    this.applyDepth();
  }

  private shadeOf(id: string | null, layer: Layer): number {
    if (!this.lit) return 1;
    if (id === null || !this.lit.has(id)) {
      if (layer === 'case') return 1;
      return THREE.MathUtils.lerp(1, REST_SHADE.value, THREE.MathUtils.smoothstep(this.depth, REST_SHADE.from, REST_SHADE.to));
    }
    return !this.stepParts || this.stepParts.has(id) ? 1 : OTHER_STEP_SHADE;
  }

  /** 렌더 루프에서 매 프레임 부른다. */
  update(dt: number): void {
    if (this.depth === this.targetDepth) return;
    const left = (this.targetDepth - this.depth) * Math.exp(-DEPTH_RATE * dt);
    this.depth = Math.abs(left) < 0.002 ? this.targetDepth : this.targetDepth - left;
    this.applyDepth();
  }

  private applyDepth(): void {
    for (const { id, layer, meshes } of this.pieces) {
      let opacity = 1;
      if (id !== null && this.through.has(id)) opacity = THROUGH_OPACITY;
      else if (this.lit && !(id !== null && this.lit.has(id))) opacity = layerOpacity(layer, this.depth);
      const shade = this.shadeOf(id, layer);
      const glow = id !== null && this.lit?.has(id) ? shade * THREE.MathUtils.smoothstep(this.depth, REST_SHADE.from, REST_SHADE.to) : 0;
      for (const m of meshes) {
        setLookShade(m, this, shade);
        setSteelGlow(m, this, glow);
        setLookOpacity(m, this, opacity);
      }
    }
  }

  private buildArbors(): void {
    for (const mesh of this.arbors.children) (mesh as THREE.InstancedMesh).dispose();
    this.arbors.clear();
    if (!this.lit) return;
    const byShade = new Map<number, Map<THREE.InstancedMesh, number[]>>();
    for (const item of this.movement.hardware.items) {
      if (item.kind !== 'arbor' || !this.lit.has(item.owner.id) || this.through.has(item.owner.id)) continue;
      if (item.mesh.parent !== this.movement.hardware.staticSet.group) continue;
      const shade = this.shadeOf(item.owner.id, 'works');
      const bySource = byShade.get(shade) ?? new Map<THREE.InstancedMesh, number[]>();
      byShade.set(shade, bySource);
      bySource.set(item.mesh, [...(bySource.get(item.mesh) ?? []), item.index]);
    }
    const matrix = new THREE.Matrix4();
    for (const [shade, source, indices] of [...byShade].flatMap(([k, m]) => [...m].map(([src, list]) => [k, src, list] as const))) {
      const mesh = new THREE.InstancedMesh(source.geometry, registerLook(source).original, indices.length);
      indices.forEach((index, i) => {
        source.getMatrixAt(index, matrix);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      // 부품이 아닌 시각 보조 메시다(물리 부품 수 집계·단면 캡 대상에서 제외).
      mesh.userData.visualHelper = true;
      mesh.userData.noStencilCap = true;
      setLookShade(mesh, this, shade);
      setSteelGlow(mesh, this, shade);
      this.arbors.add(mesh);
    }
  }
}
