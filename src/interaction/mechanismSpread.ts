// 기구 하나의 부품만 남기고 축을 따라 펼치는 컨트롤러('분해' 모드에서 기구를 골랐을 때)
import * as THREE from 'three';
import { MECHANISMS, SOURCES, type Mechanism } from '../explode/mechanisms';
import { Stack, type Spread } from '../explode/stack';
import type { MovementHandle, PartEntry } from '../movement/assembly';
import { isDrawable, registerLook, setLookOpacity, setLookShade, setSteelGlow, type Drawable } from '../scene/meshLook';
import { FADE_RATE, HANDS_SHADE, SCREW_PULL } from './disassembly';

/** 다 펼쳤을 때 이웃한 조각 사이에 두는 틈(mm). 조각이 적어 시계 전체보다 넓게 벌린다. */
const GAP = 10;

/** 색의 가장 밝은 성분이 이보다 어두운 바늘(파란 바늘)만 밝힌다. 은빛 바늘은 그대로도 보인다. */
const DARK_HAND = 0.5;
/** 강철 부품에 더하는 빛의 세기. 더 밝히면 빛을 정면으로 받는 캠이 하얗게 번진다. */
const GLOW = 0.4;

/** 함께 움직이고 함께 보이는 메시들. 기구의 부품이거나, 어느 기구에도 들지 않는 부품이다. */
interface Piece {
  part: PartEntry | null;
  meshes: Drawable[];
  opacity: number;
}

/** 기구에 드는 부품. */
interface Member {
  /** 부품과 그 부모 사이에 끼운 그룹. */
  group: THREE.Group;
  /** 이 부품을 품은 부품(투르비용의 틀). */
  outer: PartEntry | null;
  /** 조립했을 때의 자리. 바늘과, 투르비용의 틀 안에서 도는 부품은 돌면서 지나는 자리를 모두 담는다. */
  rest: THREE.Box3;
}

export class MechanismSpread implements Spread {
  private readonly pieces: Piece[] = [];
  /** 바깥 부품이 안쪽 부품보다 먼저 온다. */
  private readonly members = new Map<PartEntry, Member>();
  /** 부품의 메시가 든 묶음. */
  private readonly pieceOf = new Map<PartEntry, Piece>();
  private readonly stacks: readonly Stack[];
  private current: number | null = null;
  private step: number | null = null;
  /** 지금 기구에서 부품이 드는 차례와, 부품이 드는 단계. */
  private sliceOf = new Map<PartEntry, number>();
  private stepOf = new Map<PartEntry, number>();

  constructor(private readonly movement: MovementHandle) {
    const { parts, group, caseGroup } = movement;
    group.updateMatrixWorld(true);
    caseGroup.updateMatrixWorld(true);
    const listed = new Set(MECHANISMS.flatMap((m) => m.slices.flatMap((s) => s.parts)));
    const byObject = new Map(parts.map((p) => [p.object, p]));
    const batches = new Set<THREE.Object3D>(movement.hardware.staticSet.group.children);
    const visit = (o: THREE.Object3D, piece: Piece, outer: PartEntry | null): void => {
      // 배치의 인스턴스는 부품마다 placeHardware가 옮기고 감춘다.
      if (batches.has(o)) return;
      const part = byObject.get(o);
      if (part) {
        if (listed.has(part.id)) {
          piece = { part, meshes: [], opacity: 1 };
          this.pieces.push(piece);
          this.members.set(part, { group: new THREE.Group(), outer, rest: new THREE.Box3() });
          outer = part;
        }
        this.pieceOf.set(part, piece);
      }
      if (isDrawable(o)) {
        registerLook(o);
        piece.meshes.push(o);
      }
      for (const child of o.children) visit(child, piece, outer);
    };
    for (const root of [group, caseGroup]) {
      const rest: Piece = { part: null, meshes: [], opacity: 1 };
      this.pieces.push(rest);
      visit(root, rest, null);
    }

    for (const { part, meshes } of this.pieces) {
      if (!part) continue;
      const member = this.members.get(part)!;
      for (const mesh of meshes) member.rest.union(ownBox(mesh));
      const outermost = this.outermostOf(part);
      if (outermost.id === 'tourbillon' && outermost !== part) member.rest = sphereBox(outermost.object, meshes);
      else if (part.id.endsWith('Hand')) {
        const round = sphereBox(part.object, meshes);
        member.rest.min.setX(round.min.x).setY(round.min.y);
        member.rest.max.setX(round.max.x).setY(round.max.y);
      }
    }
    for (const [part, { group: mover }] of this.members) {
      part.object.parent!.add(mover);
      // add()는 부품의 로컬 자리를 그대로 둔다. 기구가 부품을 돌리고 옮기는 데는 영향이 없다.
      mover.add(part.object);
    }

    const byId = new Map(parts.map((p) => [p.id, p]));
    this.stacks = MECHANISMS.map(({ slices }) => new Stack(
      slices.map((s) => s.parts.reduce((box, id) => box.union(this.members.get(byId.get(id)!)!.rest), new THREE.Box3())),
      slices.findIndex((s) => s.parts.some((id) => SOURCES.includes(id))),
      GAP,
    ));
  }

  /** 지금 고른 기구. */
  get mechanism(): Mechanism | null {
    return this.current === null ? null : MECHANISMS[this.current];
  }

  get stack(): Stack {
    return this.stacks[this.current!];
  }

  get selected(): number | null {
    return this.step;
  }

  /** 이 부품이 드는 단계. 지금 기구의 부품이 아니면 undefined. */
  stepOfPart(part: PartEntry): number | undefined {
    const owner = this.pieceOf.get(part)!.part;
    return owner ? this.stepOf.get(owner) : undefined;
  }

  /** 단계의 부품들이 지금 차지하는 자리. */
  frameOf(step: number): THREE.Box3 {
    const box = new THREE.Box3();
    for (const [part, i] of this.stepOf) {
      if (i === step) box.union(this.members.get(part)!.rest.clone().translate(new THREE.Vector3(0, 0, this.offsetOf(part))));
    }
    return box;
  }

  /** 이 기구의 부품만 남긴다. null이면 시계 전체를 되돌린다. instant면 서서히 바뀌지 않고 바로 바뀐다. */
  show(mechanism: Mechanism | null, instant = false): void {
    if (this.current !== null) this.setAmount(0);
    this.current = mechanism && MECHANISMS.indexOf(mechanism);
    const byId = new Map(this.movement.parts.map((p) => [p.id, p]));
    this.sliceOf = new Map(mechanism?.slices.flatMap((s, i) => s.parts.map((id) => [byId.get(id)!, i] as const)));
    this.stepOf = new Map(mechanism?.topic.steps.flatMap((s, i) => s.parts.map((id) => [byId.get(id)!, i] as const)));
    this.step = null;
    for (const { part, meshes } of this.pieces) {
      const glow = part && this.stepOf.has(part) ? GLOW : 0;
      for (const mesh of meshes) setSteelGlow(mesh, this, glow);
      if (!part?.id.endsWith('Hand')) continue;
      for (const mesh of meshes) {
        const { r, g, b } = (registerLook(mesh).original as THREE.MeshStandardMaterial).color;
        setLookShade(mesh, this, mechanism && Math.max(r, g, b) < DARK_HAND ? HANDS_SHADE : 1);
      }
    }
    if (instant) {
      for (const piece of this.pieces) this.setOpacity(piece, this.keeps(piece) ? 1 : 0);
      this.placeHardware();
    }
  }

  setAmount(t: number): void {
    this.stack.amount = t;
    this.placeParts();
    this.placeHardware();
  }

  /** 이 단계의 부품만 남긴다. null이면 기구의 부품이 모두 보인다. */
  isolate(step: number | null): void {
    this.step = step;
  }

  /** 렌더 루프에서 기구가 돈 뒤에 매 프레임 부른다. */
  update(dt: number): void {
    let changed = false;
    for (const piece of this.pieces) {
      const to = this.keeps(piece) ? 1 : 0;
      if (piece.opacity === to) continue;
      const next = THREE.MathUtils.lerp(to, piece.opacity, Math.exp(-FADE_RATE * dt));
      this.setOpacity(piece, Math.abs(next - to) < 0.02 ? to : next);
      changed = true;
    }
    if (changed) this.placeHardware();
    if (this.current !== null) this.placeParts();
  }

  private keeps({ part }: Piece): boolean {
    if (this.current === null) return true;
    const step = part ? this.stepOf.get(part) : undefined;
    return step !== undefined && (this.step === null || this.step === step);
  }

  private setOpacity(piece: Piece, opacity: number): void {
    piece.opacity = opacity;
    for (const mesh of piece.meshes) setLookOpacity(mesh, this, opacity);
  }

  private offsetOf(part: PartEntry): number {
    const slice = this.sliceOf.get(part);
    return slice === undefined ? 0 : this.stack.offsets[slice];
  }

  /** 틀 안의 부품은 틀이 도는 동안에도 시계의 축을 따라 나와 있도록, 부모의 지금 자세에서 거꾸로 구한다. */
  private placeParts(): void {
    const inverse = new THREE.Matrix3();
    for (const [part, { group, outer }] of this.members) {
      const z = this.offsetOf(part) - (outer ? this.offsetOf(outer) : 0);
      if (z === 0) {
        group.position.set(0, 0, 0);
        continue;
      }
      const parent = group.parent!;
      parent.updateWorldMatrix(true, false);
      group.position.set(0, 0, z).applyMatrix3(inverse.setFromMatrix4(parent.matrixWorld).invert());
    }
  }

  private placeHardware(): void {
    this.movement.hardware.setLayers((mount) => {
      const { part, opacity } = this.pieceOf.get(mount)!;
      if (opacity < 0.5) return null;
      const slice = part ? this.sliceOf.get(part) : undefined;
      return slice === undefined ? { z: 0, pull: 0 } : { z: this.stack.offsets[slice], pull: SCREW_PULL * this.stack.openness(slice) };
    });
  }

  /** 이 부품을 품은 부품 가운데 가장 바깥 것. 투르비용 안의 부품은 바깥 틀의 가운데에서 만나는 세 축으로 돈다. */
  private outermostOf(part: PartEntry): PartEntry {
    let outermost = part;
    for (let next = this.members.get(part)!.outer; next; next = this.members.get(next)!.outer) outermost = next;
    return outermost;
  }
}

/** 자식을 빼고 메시 하나가 차지하는 자리. */
function ownBox(mesh: Drawable): THREE.Box3 {
  const source = mesh instanceof THREE.InstancedMesh ? mesh : mesh.geometry;
  if (!source.boundingBox) source.computeBoundingBox();
  return source.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
}

/** 메시들이 pivot의 원점 둘레로 어떻게 돌아도 벗어나지 않는 상자. */
function sphereBox(pivot: THREE.Object3D, meshes: readonly Drawable[]): THREE.Box3 {
  const center = pivot.getWorldPosition(new THREE.Vector3());
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  let reach = 0;
  for (const mesh of meshes) {
    const at = mesh.geometry.getAttribute('position');
    const instances = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
    for (let k = 0; k < instances; k += 1) {
      if (mesh instanceof THREE.InstancedMesh) {
        mesh.getMatrixAt(k, m);
        m.premultiply(mesh.matrixWorld);
      } else m.copy(mesh.matrixWorld);
      for (let i = 0; i < at.count; i += 1) reach = Math.max(reach, v.fromBufferAttribute(at, i).applyMatrix4(m).distanceTo(center));
    }
  }
  return new THREE.Box3().setFromCenterAndSize(center, new THREE.Vector3(2 * reach, 2 * reach, 2 * reach));
}
