// 기구 그룹(A~I·case·base) 단위로 나머지를 고스트 처리하는 그룹 솔로 모드
import * as THREE from 'three';
import { PartEntry } from '../movement/assembly';
import type { HardwareRegistry } from '../movement/hardware';
import { OpacityFader } from './viewModes';

export type MechGroupId = PartEntry['groupId'];
/** 'all'이면 전체 표시, 그 외에는 A~I 중 하나만 정상 표시(솔로)한다. */
export type SoloSelection = 'all' | Exclude<MechGroupId, 'case' | 'base'>;

export interface SoloOptions {
  selection: SoloSelection;
  /** 솔로 중 base(플레이트·브릿지·나사·보석) 그룹도 정상 표시할지. */
  showBase: boolean;
}

/** 솔로 모드에서 이 부품 종류를 흐리게(고스트) 처리해야 하면 true를 돌려주는 순수 함수. */
export function isGhosted(groupId: MechGroupId, opts: SoloOptions): boolean {
  if (opts.selection === 'all') return false;
  if (groupId === 'case') return true; // 케이스 외장은 솔로 시 항상 고스트
  if (groupId === 'base') return !opts.showBase;
  return groupId !== opts.selection;
}

const GHOST_OPACITY = 0.05;

/**
 * 부품별로 OpacityFader를 하나씩 두어(패턴 재사용) 그룹 솔로 상태에 따라 고스트 처리한다.
 * 인스턴스 하드웨어는 배치(InstancedMesh)마다 페이더를 따로 두어 부품이 아니라 자기 그룹을 따른다.
 * X-ray(케이스/다이얼 투명도)와 같은 오브젝트를 건드리면 두 투명도가 곱해진다(meshLook.ts).
 */
export class GroupSoloController {
  private readonly faders: Array<{ groupId: MechGroupId; fader: OpacityFader }>;
  private selection: SoloSelection = 'all';
  private showBase = true;

  constructor(parts: PartEntry[], hardware: HardwareRegistry) {
    // 움직이는 부품에 붙은 로컬 세트의 배치가 부품 페이더와 이중으로 잡히지 않게 뺀다.
    const batchMeshes = hardware.batches.map((b) => b.mesh);
    const objects = new Set(parts.map((p) => p.object));
    // 부품 안에 든 부품은 제 페이더가 따로 맡는다.
    const nested = (part: PartEntry): Set<THREE.Object3D> => {
      const skip = new Set<THREE.Object3D>(batchMeshes);
      part.object.traverse((o) => { if (o !== part.object && objects.has(o)) o.traverse((c) => skip.add(c)); });
      return skip;
    };
    this.faders = [
      ...parts.map((p) => ({ groupId: p.groupId, fader: new OpacityFader(p.object, nested(p)) })),
      ...hardware.batches.map((b) => ({ groupId: b.groupId, fader: new OpacityFader(b.mesh) })),
    ];
  }

  setSelection(selection: SoloSelection): void {
    this.selection = selection;
    this.apply();
  }

  setShowBase(v: boolean): void {
    this.showBase = v;
    this.apply();
  }

  private apply(): void {
    const opts: SoloOptions = { selection: this.selection, showBase: this.showBase };
    for (const { groupId, fader } of this.faders) {
      fader.apply(isGhosted(groupId, opts) ? GHOST_OPACITY : 1);
    }
  }
}
