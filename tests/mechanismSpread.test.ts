// 기구 하나만 분해할 때 그 부품만 남고, 도는 투르비용에서도 축을 따라 겹치지 않게 펼쳤다가 원래대로 조립하는지 검증
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createAppState } from '../src/appState';
import { MECHANISMS } from '../src/explode/mechanisms';
import { Disassembly } from '../src/interaction/disassembly';
import { MechanismSpread } from '../src/interaction/mechanismSpread';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { createMaterials } from '../src/scene/materials';

const movement = createMovement(createMaterials());
const roots = [movement.group, movement.caseGroup];
const settle = (): void => { for (const root of roots) root.updateMatrixWorld(true); };
const kinematics = new MovementKinematics(movement);
settle();
/** 조립했을 때 부품의 앞뒤 가운데. */
const depth = new Map(movement.parts.map((p) => [p.id, new THREE.Box3().setFromObject(p.object).getCenter(new THREE.Vector3()).z]));
const instance = (i: number): THREE.Matrix4 => {
  const { mesh, index } = movement.hardware.items[i];
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(index, m);
  return m;
};
const hardwareHome = movement.hardware.items.map((_, i) => instance(i));
const drawables: THREE.Mesh[] = [];
for (const root of roots) root.traverse((o) => { if ((o as THREE.Mesh).isMesh) drawables.push(o as THREE.Mesh); });
const originals = new Map(drawables.map((m) => [m, m.material]));
new Disassembly(movement);
const spread = new MechanismSpread(movement);
const partOf = new Map(movement.parts.map((p) => [p.object, p.id]));
const byId = new Map(movement.parts.map((p) => [p.id, p]));
/** 이 메시를 품은 부품들. 안쪽부터. */
const owners = (o: THREE.Object3D): string[] => {
  const ids: string[] = [];
  for (let q: THREE.Object3D | null = o; q; q = q.parent) if (partOf.has(q)) ids.push(partOf.get(q)!);
  return ids;
};

const app = createAppState();
app.engine.setTime(new Date('2026-06-15T10:08:00Z'));
/** 기구를 i번째 자세로 돌리고, 렌더 루프처럼 그 뒤에 부품을 놓는다. */
function pose(i: number): void {
  kinematics.update({
    trainMs: app.engine.trainMs + i * 7000, setMs: app.engine.setMs, running: true, movementWind: 1, strikingWind: 1, alarmWind: 1,
    wound: app.engine.wound, chronograph: app.chrono, elapsedSeconds: i * 0.05, dtSeconds: 0.05,
    displayTimeZone: app.ownerCity.timeZone, secondZoneMs: app.secondZone.offsetMs, cityTurn: app.secondZone.cityTurn,
    crownPosition: 'winding', sonnerieMode: 'grande', nightSilence: true, alarmHour: 7, alarmMinute: 0, alarmEnabled: true, alarmSound: 'carillon',
  });
  spread.update(1 / 60);
  settle();
}

afterEach(() => spread.show(null, true));

describe.each(MECHANISMS.map((m) => [m.topic.id, m] as const))('기구 %s', (id, mechanism) => {
  const listed = mechanism.slices.flatMap((s) => s.parts);

  it('작동 원리의 부품이 모두 한 조각에 들고, 앞에서 뒤로 늘어선다', () => {
    expect([...listed].sort()).toEqual(mechanism.topic.steps.flatMap((s) => s.parts).sort());
    expect(new Set(listed).size).toBe(listed.length);
    // 투르비용의 틀 안에 든 것은 모두 한 점의 둘레를 돌아 깊이가 따로 없다.
    const order = mechanism.slices.map((slice) => slice.parts[0]).filter((part) => owners(byId.get(part)!.object).at(-1) !== 'tourbillon');
    for (let i = 1; i < order.length; i += 1) expect(depth.get(order[i])!, order[i]).toBeLessThan(depth.get(order[i - 1])!);
  });

  it('이름이 한국어와 영어로 모두 있다', () => {
    for (const { name } of mechanism.slices) {
      expect(name.ko).toMatch(/[가-힣]/);
      expect(name.en).toMatch(/^[^가-힣]+$/);
    }
  });

  it('이 기구의 부품과 그 축만 보인다', () => {
    spread.show(mechanism, true);
    for (const mesh of drawables) {
      if (mesh.parent === movement.hardware.staticSet.group) continue;
      const kept = owners(mesh).some((o) => listed.includes(o));
      expect((mesh.material as THREE.Material).visible, owners(mesh)[0]).toBe(kept);
    }
    for (const [i, item] of movement.hardware.items.entries()) {
      if (item.mesh.parent !== movement.hardware.staticSet.group) continue;
      expect(Math.abs(instance(i).determinant()) > 0, item.mount.id).toBe(listed.includes(item.mount.id));
    }
  });

  it('다 펼치면 기구가 어떤 자세로 돌아도 조각끼리 겹치지 않고, 제 축을 벗어나지 않는다', () => {
    spread.show(mechanism, true);
    spread.setAmount(1);
    const box = new THREE.Box3();
    const at = new THREE.Vector3();
    const apart = new THREE.Vector3();
    for (let i = 1; i <= 40; i += 1) {
      pose(i);
      const ends = mechanism.slices.map(({ parts }) => {
        const range = new THREE.Box3();
        for (const mesh of drawables) {
          const owner = owners(mesh).find((o) => listed.includes(o));
          if (!owner || !parts.includes(owner) || mesh.parent === movement.hardware.staticSet.group) continue;
          const geometry = mesh.geometry;
          geometry.boundingBox ?? geometry.computeBoundingBox();
          if (!(mesh instanceof THREE.InstancedMesh)) range.union(box.copy(geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
        }
        return range;
      });
      for (let k = 1; k < ends.length; k += 1) expect(ends[k].max.z, `자세 ${i} ${mechanism.slices[k].name.ko}`).toBeLessThan(ends[k - 1].min.z);
      if (id !== 'tourbillon') continue;
      // 세 틀의 가운데는 조립했을 때 한 점이다. 펼친 뒤에도 앞뒤로만 떨어져 있어야 한다.
      byId.get('tourbillon')!.object.getWorldPosition(apart);
      for (const inner of ['tourbillonMiddleCage', 'tourbillonInnerCage']) {
        byId.get(inner)!.object.getWorldPosition(at);
        expect(Math.hypot(at.x - apart.x, at.y - apart.y), inner).toBeLessThan(1e-6);
        expect(at.z - apart.z).toBeGreaterThan(10);
      }
    }
  });

  it('단계를 고르면 그 부품만 남고, 화면에 담을 자리를 준다', () => {
    spread.show(mechanism, true);
    spread.setAmount(1);
    for (const [i, { parts }] of mechanism.topic.steps.entries()) {
      spread.isolate(i);
      for (let k = 0; k < 60; k += 1) spread.update(1 / 60);
      for (const mesh of drawables) {
        if (mesh.parent === movement.hardware.staticSet.group) continue;
        const owner = owners(mesh).find((o) => listed.includes(o));
        expect((mesh.material as THREE.Material).visible, owners(mesh)[0]).toBe(owner !== undefined && parts.includes(owner));
      }
      const frame = spread.frameOf(i);
      for (const part of parts) {
        expect(spread.stepOfPart(byId.get(part)!)).toBe(i);
        const slice = mechanism.slices.findIndex((s) => s.parts.includes(part));
        expect(frame.intersectsBox(spread.stack.boxOf(slice)), part).toBe(true);
      }
    }
  });
});

it('기구를 바꿔 가며 펼치고 단계를 골랐다가 조립하면 자리와 재질과 나사가 모두 원래대로 돌아온다', () => {
  for (const mechanism of MECHANISMS) {
    spread.show(mechanism);
    spread.setAmount(1);
    for (let i = 0; i < 60; i += 1) spread.update(1 / 60);
    spread.isolate(1);
  }
  spread.show(null);
  for (let i = 0; i < 120; i += 1) spread.update(1 / 60);
  for (const [mesh, material] of originals) expect(mesh.material).toBe(material);
  for (const [i, before] of hardwareHome.entries()) expect(instance(i).equals(before), movement.hardware.items[i].owner.id).toBe(true);
  // 기구가 돌리는 부품 대신, 부품을 옮기려고 끼운 그룹이 제자리인지 본다.
  for (const id of MECHANISMS.flatMap((m) => m.slices.flatMap((slice) => slice.parts))) {
    expect(byId.get(id)!.object.parent!.position.length(), id).toBe(0);
  }
});
