// '작동 원리' 모드의 부품 걷어 내기: 고른 부품만 남는지, 층이 차례로 걷히는지, 끄면 원래대로 돌아오는지 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FocusController, layerOpacity } from '../src/interaction/focus';
import { TOPICS } from '../src/explain/topics';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';

const movement = createMovement(createMaterials());
const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
for (const root of [movement.group, movement.caseGroup]) {
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) originals.set(o as THREE.Mesh, (o as THREE.Mesh).material); });
}
const focus = new FocusController(movement);
const settle = (): void => { for (let i = 0; i < 200; i += 1) focus.update(0.1); };

const owner = new Map<THREE.Object3D, string>();
for (const p of movement.parts) p.object.traverse((o) => owner.set(o, p.id));
/** 또렷하게 보이는 부품들. */
function solidParts(): Set<string> {
  const ids = new Set<string>();
  for (const [mesh, material] of originals) {
    const id = owner.get(mesh);
    if (id && (mesh.material === material || [mesh.material].flat().some((m) => m.opacity > 0.5 && !m.transparent))) ids.add(id);
  }
  return ids;
}

describe('layerOpacity', () => {
  it('케이스, 다이얼, 판, 나머지 기구의 차례로 걷힌다', () => {
    const at = (depth: number): number[] => (['case', 'dial', 'plate', 'works'] as const).map((l) => layerOpacity(l, depth));
    expect(at(0)).toEqual([1, 1, 1, 1]);
    expect(at(0.45)).toEqual([0.045, 0, 1, 1].map((v) => expect.closeTo(v, 9)));
    expect(at(0.7)).toEqual([0.045, 0, 0, 1].map((v) => expect.closeTo(v, 9)));
    expect(at(1)).toEqual([0.045, 0, 0, 0].map((v) => expect.closeTo(v, 9)));
  });
});

describe('FocusController', () => {
  it.each(TOPICS.map((t) => [t.id, t] as const))('끝까지 들여다보면 %s의 부품만 남는다', (_, topic) => {
    const ids = topic.steps.flatMap((s) => s.parts);
    focus.show(ids);
    focus.setDepth(1);
    settle();
    expect([...solidParts()].sort()).toEqual([...ids].sort());
  });

  it('다이얼 뒤까지 들여다보면 다이얼 판은 자국도 남지 않고 케이스는 윤곽이 남는다', () => {
    focus.show(['centerWheel']);
    focus.setDepth(0.45);
    settle();
    const opacity = (id: string): number => [[...originals.keys()].find((m) => owner.get(m) === id)!.material].flat()[0].opacity;
    expect(opacity('frontDialPlate')).toBe(0);
    expect(opacity('backDialPlate')).toBe(0);
    expect(opacity('caseBand')).toBeCloseTo(0.045, 9);
    expect(opacity('frontPlate')).toBe(1);
  });

  it('다이얼 뒤로 들어가면 고르지 않은 부품은 어두워지고 고른 부품은 제 빛을 지킨다', () => {
    focus.show(['centerWheel']);
    focus.setDepth(0.45);
    settle();
    const mesh = (id: string): THREE.Mesh => [...originals.keys()].find((m) => owner.get(m) === id) as THREE.Mesh;
    const red = (m: unknown): number => (m as THREE.MeshStandardMaterial).color.r;
    expect(mesh('centerWheel').material).toBe(originals.get(mesh('centerWheel')));
    expect(red(mesh('minuteWheel').material)).toBeCloseTo(red(originals.get(mesh('minuteWheel'))) * 0.3, 9);
  });

  it('겉에서는 아무것도 감추지 않는다', () => {
    focus.show(['centerWheel']);
    focus.setDepth(0);
    settle();
    expect(solidParts().size).toBe(new Set([...originals.keys()].map((m) => owner.get(m)).filter(Boolean)).size);
  });

  it('단계를 고르면 그 부품은 그대로 두고 나머지 단계만 어둡게 한다', () => {
    focus.show(['centerWheel', 'minuteWheel']);
    focus.setStep(['centerWheel']);
    const material = (id: string): THREE.Material => {
      const mesh = [...originals.keys()].find((m) => owner.get(m) === id)!;
      return mesh.material as THREE.Material;
    };
    const original = (id: string): THREE.MeshStandardMaterial => originals.get([...originals.keys()].find((m) => owner.get(m) === id)!) as THREE.MeshStandardMaterial;
    expect(material('centerWheel')).toBe(original('centerWheel'));
    expect((material('minuteWheel') as THREE.MeshStandardMaterial).color.r).toBeCloseTo(original('minuteWheel').color.r * 0.22, 9);
    focus.setStep(null);
    expect(material('minuteWheel')).toBe(original('minuteWheel'));
  });

  it('끄면 모든 메시가 원래 재질로 돌아온다', () => {
    focus.show(['centerWheel']);
    focus.setStep(['centerWheel']);
    focus.setDepth(1);
    settle();
    focus.clear();
    expect([...originals].filter(([mesh, material]) => mesh.material !== material)).toHaveLength(0);
  });
});
