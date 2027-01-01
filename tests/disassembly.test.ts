// 층별 분해가 부품을 빠짐없이 나누고, 축으로만 움직이며, 겹치지 않게 펼쳤다가 원래대로 조립하는지 검증
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createAppState } from '../src/appState';
import { LAYERS } from '../src/explode/layers';
import { gapOpening } from '../src/explode/stack';
import { Disassembly } from '../src/interaction/disassembly';
import { createMovement } from '../src/movement/assembly';
import { MovementKinematics } from '../src/movement/kinematics';
import { createMaterials } from '../src/scene/materials';

const movement = createMovement(createMaterials());
const roots = [movement.group, movement.caseGroup];
const settle = (): void => { for (const root of roots) root.updateMatrixWorld(true); };
const kinematics = new MovementKinematics(movement);
settle();
const home = new Map(movement.parts.map((p) => [p, p.object.matrixWorld.clone()]));
const hardwareHome = movement.hardware.items.map((item) => {
  const m = new THREE.Matrix4();
  item.mesh.getMatrixAt(item.index, m);
  return m;
});
const drawables: THREE.Mesh[] = [];
for (const root of roots) root.traverse((o) => { if ((o as THREE.Mesh).isMesh) drawables.push(o as THREE.Mesh); });
const disassembly = new Disassembly(movement);
const layerId = (id: string): string => LAYERS[disassembly.layerOf(movement.parts.find((p) => p.id === id)!)].id;

/** 부품만 잰 층의 앞뒤 끝이 서로 겹치는 이웃 층. */
function overlaps(): string[] {
  settle();
  const boxes = disassembly.layers.map((l) => {
    const box = new THREE.Box3();
    for (const p of l.parts) box.expandByObject(p.object);
    return box;
  });
  return boxes.flatMap((box, i) => (i > 0 && boxes[i - 1].min.z <= box.max.z ? [`${LAYERS[i - 1].id} / ${LAYERS[i].id}`] : []));
}

afterEach(() => disassembly.reset());

describe('층 나누기', () => {
  it('모든 부품이 한 층에 들고, 빈 층이 없다', () => {
    const listed = disassembly.layers.flatMap((l) => l.parts);
    expect(listed).toHaveLength(movement.parts.length);
    expect(new Set(listed).size).toBe(movement.parts.length);
    expect(disassembly.layers.filter((l) => l.parts.length === 0)).toEqual([]);
  });

  it('부품은 이름이 말하는 층에 든다', () => {
    expect(layerId('barrelA')).toBe('train');
    expect(layerId('hairspring')).toBe('tourbillon');
    expect(layerId('moonDisc')).toBe('frontDisplays');
    expect(layerId('grandeBascule')).toBe('calendar');
    expect(layerId('hebProgramWheel')).toBe('hebrew');
    expect(layerId('hammer0')).toBe('striking');
    expect(layerId('repeaterHourSnail')).toBe('repeater');
    expect(layerId('astroAnnualWheel')).toBe('astro');
    expect(layerId('starChartDisc')).toBe('backDisplays');
    expect(layerId('alarmHammer')).toBe('alarm');
    expect(layerId('barrelBridge')).toBe('bridges');
  });

  it('층의 이름과 설명이 한국어와 영어로 모두 있다', () => {
    for (const text of LAYERS.flatMap((l) => [l.name, l.body])) {
      expect(text.ko).toMatch(/[가-힣]/);
      expect(text.en).toMatch(/^[^가-힣]+$/);
    }
  });
});

describe('펼치기', () => {
  it('부품은 제 축을 벗어나지 않고 앞뒤로만 움직인다', () => {
    disassembly.setAmount(1);
    settle();
    for (const part of movement.parts) {
      const [a, b] = [home.get(part)!.elements, part.object.matrixWorld.elements];
      const travel = disassembly.layers[disassembly.layerOf(part)].travel;
      for (let k = 0; k < 16; k += 1) expect(b[k] - a[k], part.id).toBeCloseTo(k === 14 ? travel : 0, 6);
    }
  });

  it('다 펼치면 앞 층일수록 앞에 있고, 어느 두 층도 겹치지 않는다', () => {
    disassembly.setAmount(1);
    expect(overlaps()).toEqual([]);
  });

  it('바깥 층부터 한 겹씩 열리고, 도중에 되돌아가지 않는다', () => {
    let last = disassembly.layers.map((_, i) => disassembly.stack.boxOf(i).min.z);
    const anchor = LAYERS.findIndex((l) => l.id === 'train');
    const started: number[] = [];
    for (let t = 0; t <= 1.0001; t += 0.01) {
      disassembly.setAmount(t);
      const now = disassembly.layers.map((_, i) => disassembly.stack.boxOf(i).min.z);
      for (const [i, z] of now.entries()) {
        if (i < anchor) expect(z).toBeGreaterThanOrEqual(last[i] - 1e-9);
        if (i > anchor) expect(z).toBeLessThanOrEqual(last[i] + 1e-9);
        if (Math.abs(z - disassembly.layers[i].rest.min.z) > 1e-6 && !started.includes(i)) started.push(i);
      }
      last = now;
    }
    expect(started[0]).toBe(0);
    expect(started.filter((i) => i < anchor)).toEqual(Array.from({ length: anchor }, (_, i) => i));
    expect(started.filter((i) => i > anchor)).toEqual(Array.from({ length: LAYERS.length - 1 - anchor }, (_, i) => LAYERS.length - 1 - i));
  });

  it('틈은 처음에 모두 닫혀 있고 끝에 모두 열린다', () => {
    for (let rank = 0; rank < 23; rank += 1) {
      expect(gapOpening(rank, 23, 0)).toBe(0);
      expect(gapOpening(rank, 23, 1)).toBe(1);
    }
  });

  it('펼친 채로 기구가 돌아도 층끼리 겹치지 않고, 조립하면 원래대로 돌아온다', () => {
    disassembly.setAmount(1);
    const app = createAppState();
    app.engine.setTime(new Date('2026-06-15T10:08:00Z'));
    const turn = (): number => movement.parts.find((p) => p.id === 'centerWheel')!.object.rotation.z;
    const before = turn();
    // 투르비용은 세 축으로 돌며 안쪽 부품이 앞뒤로 몇 mm 움직인다. 여러 자세에서 본다.
    for (let i = 1; i <= 60; i += 1) {
      kinematics.update({
        trainMs: app.engine.trainMs + i * 7000, setMs: app.engine.setMs, running: true, movementWind: 1, strikingWind: 1, alarmWind: 1,
        wound: app.engine.wound, chronograph: app.chrono, elapsedSeconds: i * 0.05, dtSeconds: 0.05,
        displayTimeZone: app.ownerCity.timeZone, secondZoneMs: app.secondZone.offsetMs, cityTurn: app.secondZone.cityTurn,
        crownPosition: 'winding', sonnerieMode: 'grande', nightSilence: true, alarmHour: 7, alarmMinute: 0, alarmEnabled: true, alarmSound: 'carillon',
      });
      expect(overlaps(), `자세 ${i}`).toEqual([]);
    }
    expect(turn()).not.toBeCloseTo(before, 3);
    disassembly.setAmount(0);
    const m = new THREE.Matrix4();
    for (const [i, item] of movement.hardware.items.entries()) {
      item.mesh.getMatrixAt(item.index, m);
      expect(m.equals(hardwareHome[i]), item.owner.id).toBe(true);
    }
  });
});

describe('층 하나만 보기', () => {
  it('고른 층의 부품과 나사만 남고, 풀면 모두 원래 재질로 돌아온다', () => {
    const originals = new Map(drawables.map((m) => [m, m.material]));
    const chosen = LAYERS.findIndex((l) => l.id === 'astro');
    disassembly.setAmount(1);
    disassembly.isolate(chosen);
    for (let i = 0; i < 120; i += 1) disassembly.update(1 / 60);
    const m = new THREE.Matrix4();
    for (const part of movement.parts) {
      const kept = disassembly.layerOf(part) === chosen;
      part.object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) expect((mesh.material as THREE.Material).visible, part.id).toBe(kept);
      });
    }
    for (const item of movement.hardware.items) {
      if (item.mesh.parent !== movement.hardware.staticSet.group) continue;
      item.mesh.getMatrixAt(item.index, m);
      expect(Math.abs(m.determinant()) > 0).toBe(disassembly.layerOf(item.mount) === chosen);
    }
    disassembly.reset();
    for (const [mesh, material] of originals) expect(mesh.material).toBe(material);
  });
});
