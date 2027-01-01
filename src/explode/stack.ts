// 한 축에 늘어선 조각들을 바깥에서 안쪽으로 한 겹씩 벌리는 계산(시계 전체의 층과 기구 하나의 부품이 함께 쓴다)
import * as THREE from 'three';

/** 한 틈이 열리는 동안 함께 움직이는 틈의 수. 클수록 물 흐르듯 이어지고, 작을수록 한 겹씩 끊어진다. */
const OVERLAP = 3;

/** 틈 count개가 차례로 열릴 때, rank번째 틈이 진행도 t에서 열린 정도(0~1). */
export function gapOpening(rank: number, count: number, t: number): number {
  return THREE.MathUtils.smoothstep(t * (count - 1 + OVERLAP) - rank, 0, OVERLAP);
}

export class Stack {
  /** 조각이 지금 앞뒤로 옮겨 간 거리(mm). */
  readonly offsets: number[];
  /** 조각 i와 i+1 사이를 벌리는 거리(mm)와, 그 틈이 열리는 차례. */
  private readonly gaps: Array<{ size: number; rank: number }>;
  private progress = 0;

  /**
   * @param rests 조립했을 때 조각이 차지하는 자리. 앞에서 뒤로 간다.
   * @param anchor 제자리에 남는 조각.
   * @param space 다 펼쳤을 때 이웃한 조각 사이에 두는 틈(mm).
   */
  constructor(readonly rests: readonly THREE.Box3[], private readonly anchor: number, space: number) {
    // 앞뒤의 바깥에서 안쪽으로, 앞과 뒤를 번갈아 연다.
    const front = Array.from({ length: anchor }, (_, i) => i);
    const back = Array.from({ length: rests.length - 1 - anchor }, (_, i) => rests.length - 2 - i);
    const order: number[] = [];
    for (let i = 0; i < Math.max(front.length, back.length); i += 1) order.push(...front.slice(i, i + 1), ...back.slice(i, i + 1));
    this.gaps = rests.slice(1).map((behind, i) => ({
      size: Math.max(space, behind.max.z - rests[i].min.z + space),
      rank: order.indexOf(i),
    }));
    this.offsets = rests.map(() => 0);
  }

  /** 조립(0)에서 분해(1)까지의 진행도. */
  get amount(): number {
    return this.progress;
  }

  set amount(t: number) {
    this.progress = THREE.MathUtils.clamp(t, 0, 1);
    for (const [i, z] of this.offsetsAt(this.progress).entries()) this.offsets[i] = z;
  }

  /** 조각이 지금 차지하는 자리. */
  boxOf(i: number): THREE.Box3 {
    return this.rests[i].clone().translate(new THREE.Vector3(0, 0, this.offsets[i]));
  }

  /** 진행도 t에서 모두가 차지하는 자리. */
  boundsAt(t: number): THREE.Box3 {
    const bounds = new THREE.Box3();
    const box = new THREE.Box3();
    const offsets = this.offsetsAt(t);
    for (const [i, rest] of this.rests.entries()) bounds.union(box.copy(rest).translate(new THREE.Vector3(0, 0, offsets[i])));
    return bounds;
  }

  /** 조각의 바깥쪽 틈이 열린 정도. 나사는 그 틈으로 빠진다. */
  openness(i: number): number {
    const gap = this.gaps[i < this.anchor ? i - 1 : i];
    return gap ? gapOpening(gap.rank, this.gaps.length, this.progress) : 0;
  }

  offsetsAt(t: number): number[] {
    const offsets = this.rests.map(() => 0);
    const open = (i: number): number => this.gaps[i].size * gapOpening(this.gaps[i].rank, this.gaps.length, t);
    for (let i = this.anchor - 1; i >= 0; i -= 1) offsets[i] = offsets[i + 1] + open(i);
    for (let i = this.anchor + 1; i < offsets.length; i += 1) offsets[i] = offsets[i - 1] - open(i - 1);
    return offsets;
  }
}

/** 펼쳐 보일 수 있는 것: 시계 전체의 층들이거나, 기구 하나의 부품들이다. */
export interface Spread {
  readonly stack: Stack;
  /** 골라서 보고 있는 것(전체에서는 층, 기구에서는 단계). */
  readonly selected: number | null;
  /** 고를 수 있는 것 i가 지금 차지하는 자리. */
  frameOf(i: number): THREE.Box3;
  setAmount(t: number): void;
  isolate(i: number | null): void;
}
