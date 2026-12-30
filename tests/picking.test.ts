// 피킹이 눈에 보이는 면만 고르는 규칙(유리·흐려진 면·단면으로 잘린 면은 통과) 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { OpacityFader } from '../src/interaction/viewModes';
import { resolvePick } from '../src/interaction/picking';

const mats = createMaterials();
const box = new THREE.BoxGeometry(1, 1, 1);

interface Hit { object: THREE.Mesh; point: THREE.Vector3 }

function hit(material: THREE.Material, point = new THREE.Vector3()): Hit {
  return { object: new THREE.Mesh(box, material), point };
}

/** 케이스·다이얼 투명도 슬라이더나 그룹 솔로가 하는 것과 같은 방식으로 흐린다. */
function faded(h: Hit, opacity: number): Hit {
  new OpacityFader(h.object).apply(opacity);
  return h;
}

describe('resolvePick', () => {
  const always = (): boolean => true;

  it('교차가 없으면 null이다', () => {
    expect(resolvePick([], always)).toBeNull();
  });

  it('맨 앞이 불투명한 부품이면 그 부품을 고른다', () => {
    const plate = hit(mats.plate);
    expect(resolvePick([plate, hit(mats.wheel)], always)).toBe(plate);
  });

  it('사파이어 글라스 너머의 부품을 고른다', () => {
    const wheel = hit(mats.wheel);
    expect(resolvePick([hit(mats.glass), wheel], always)).toBe(wheel);
  });

  it('투명도 슬라이더로 숨긴 케이스·다이얼은 건너뛴다', () => {
    const wheel = hit(mats.wheel);
    const hits = [faded(hit(mats.glass), 0.05), faded(hit(mats.whiteGold), 0.05), faded(hit(mats.dial), 0), wheel];
    expect(resolvePick(hits, always)).toBe(wheel);
  });

  it('숨긴 면만 맞으면 아무것도 고르지 않는다', () => {
    expect(resolvePick([faded(hit(mats.glass), 0.05), faded(hit(mats.whiteGold), 0.05)], always)).toBeNull();
  });

  it('절반 이상 보이는 면은 흐려져 있어도 고른다', () => {
    const band = faded(hit(mats.whiteGold), 0.6);
    expect(resolvePick([band, hit(mats.wheel)], always)).toBe(band);
  });

  it('불투명한 다이얼(부품 아님)에 가리면 뒤의 부품이 아니라 앞의 글라스를 고른다', () => {
    const glass = hit(mats.glass);
    const dial = hit(mats.dial);
    const hidden = hit(mats.wheel);
    expect(resolvePick([glass, dial, hidden], (h) => h !== dial)).toBe(glass);
  });

  it('부품 아닌 면에 가렸고 앞에 고를 글라스도 없으면 null이다', () => {
    const dial = hit(mats.dial);
    expect(resolvePick([dial, hit(mats.wheel)], (h) => h !== dial)).toBeNull();
  });

  it('뒤에 아무것도 없으면 보이는 글라스를 고른다', () => {
    const glass = hit(mats.glass);
    expect(resolvePick([glass], always)).toBe(glass);
  });

  it('단면으로 잘려 나간 쪽의 교차는 건너뛴다', () => {
    const plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0); // x < 0 쪽이 잘린다
    const cutMat = mats.plate.clone();
    cutMat.clippingPlanes = [plane];
    const cut = hit(cutMat, new THREE.Vector3(-5, 0, 0));
    const kept = hit(cutMat, new THREE.Vector3(5, 0, 0));
    expect(resolvePick([cut, kept], always)).toBe(kept);
  });

  it('단면이 꺼져 있으면(평면 배열이 비면) 잘린 것으로 보지 않는다', () => {
    const mat = mats.plate.clone();
    mat.clippingPlanes = [];
    const first = hit(mat, new THREE.Vector3(-5, 0, 0));
    expect(resolvePick([first, hit(mat, new THREE.Vector3(5, 0, 0))], always)).toBe(first);
  });
});
