// 단면(cutaway) 클리핑 평면의 방위/고도→법선 계산과 CutawayController 상태 전이 검증
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { azElToNormal, CutawayController } from '../src/interaction/cutaway';
import { OpacityFader } from '../src/interaction/viewModes';

function expectVec3(v: THREE.Vector3, x: number, y: number, z: number): void {
  expect(v.x).toBeCloseTo(x, 9);
  expect(v.y).toBeCloseTo(y, 9);
  expect(v.z).toBeCloseTo(z, 9);
}

describe('azElToNormal', () => {
  it('방위 0, 고도 0은 +Z다', () => {
    expectVec3(azElToNormal(0, 0), 0, 0, 1);
  });

  it('방위 90, 고도 0은 +X다', () => {
    expectVec3(azElToNormal(90, 0), 1, 0, 0);
  });

  it('방위 -90, 고도 0은 -X다', () => {
    expectVec3(azElToNormal(-90, 0), -1, 0, 0);
  });

  it('고도 90은 방위와 무관하게 +Y다', () => {
    expectVec3(azElToNormal(37, 90), 0, 1, 0);
  });

  it('고도 -90은 방위와 무관하게 -Y다', () => {
    expectVec3(azElToNormal(200, -90), 0, -1, 0);
  });

  it('방위 180, 고도 0은 -Z다', () => {
    expectVec3(azElToNormal(180, 0), 0, 0, -1);
  });

  it('항상 단위 벡터다', () => {
    for (const [az, el] of [[15, 25], [-40, 60], [123, -33]] as const) {
      expect(azElToNormal(az, el).length()).toBeCloseTo(1, 9);
    }
  });
});

describe('CutawayController', () => {
  it('초기 상태는 꺼져 있고 planesArray가 비어 있다', () => {
    const planes: THREE.Plane[] = [];
    const cutaway = new CutawayController(planes);
    expect(cutaway.enabled).toBe(false);
    expect(planes).toHaveLength(0);
  });

  it('setEnabled(true)면 같은 배열 참조에 평면 1개가 들어간다', () => {
    const planes: THREE.Plane[] = [];
    const cutaway = new CutawayController(planes);
    cutaway.setEnabled(true);
    expect(planes).toHaveLength(1);
    expect(planes[0]).toBe(cutaway.plane);
    cutaway.setEnabled(false);
    expect(planes).toHaveLength(0);
  });

  it('방향 프리셋이 azimuth/elevation을 갱신한다', () => {
    const cutaway = new CutawayController([]);
    cutaway.setDirectionPreset('+X');
    expect(cutaway.azimuth).toBe(90);
    expect(cutaway.elevation).toBe(0);
    expectVec3(cutaway.plane.normal, 1, 0, 0);
  });

  it('오프셋은 -50~50 범위로 클램프되고 plane.constant = -offset이다', () => {
    const cutaway = new CutawayController([]);
    cutaway.setOffset(10);
    expect(cutaway.offset).toBe(10);
    expect(cutaway.plane.constant).toBe(-10);
    expect(cutaway.plane.distanceToPoint(new THREE.Vector3(0, 0, 10))).toBeCloseTo(0, 9);

    cutaway.setOffset(999);
    expect(cutaway.offset).toBe(50);
    cutaway.setOffset(-999);
    expect(cutaway.offset).toBe(-50);
  });

  it('고도각은 -90~90 범위로 클램프된다', () => {
    const cutaway = new CutawayController([]);
    cutaway.setElevation(500);
    expect(cutaway.elevation).toBe(90);
    cutaway.setElevation(-500);
    expect(cutaway.elevation).toBe(-90);
  });

  it('법선 반전은 평면 법선 부호를 뒤집는다', () => {
    const cutaway = new CutawayController([]);
    cutaway.setDirectionPreset('+Z');
    expectVec3(cutaway.plane.normal, 0, 0, 1);
    cutaway.toggleInvert();
    expectVec3(cutaway.plane.normal, 0, 0, -1);
    cutaway.toggleInvert();
    expectVec3(cutaway.plane.normal, 0, 0, 1);
  });

  it('오프셋이 있을 때 반전해도 같은 기하 평면을 유지한다 (constant 부호도 함께 뒤집는다)', () => {
    const cutaway = new CutawayController([]);
    cutaway.setDirectionPreset('+Z');
    cutaway.setOffset(10);
    // 반전 전: 법선 (0,0,1)이 점 (0,0,10)을 지난다.
    expect(cutaway.plane.distanceToPoint(new THREE.Vector3(0, 0, 10))).toBeCloseTo(0, 9);

    cutaway.toggleInvert();
    // 반전 후에도 같은 점(같은 기하 평면)을 지나야 한다 — 법선만 반대일 뿐 위치는 그대로다.
    expectVec3(cutaway.plane.normal, 0, 0, -1);
    expect(cutaway.plane.distanceToPoint(new THREE.Vector3(0, 0, 10))).toBeCloseTo(0, 9);

    cutaway.toggleInvert();
    // 2회 토글하면 법선·constant 모두 원상복귀한다.
    expectVec3(cutaway.plane.normal, 0, 0, 1);
    expect(cutaway.plane.constant).toBe(-10);
    expect(cutaway.plane.distanceToPoint(new THREE.Vector3(0, 0, 10))).toBeCloseTo(0, 9);
  });

  it(
    '꺼져 있는 상태에서 OpacityFader가 만든 클론도 나중에 단면을 켜면 같은 배열 참조로 반영된다'
    + ' (Material.clone()의 clippingPlanes 깊은 복사를 OpacityFader가 다시 이어붙인다)',
    () => {
      const planes: THREE.Plane[] = [];
      const cutaway = new CutawayController(planes);
      const mat = new THREE.MeshStandardMaterial();
      mat.clippingPlanes = planes; // applyClippingPlanes와 동일한 패턴: 원본이 공유 배열 참조를 물고 있다
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
      const fader = new OpacityFader(mesh);

      fader.apply(0.5); // 단면이 꺼진(planes가 빈 배열인) 상태에서 클론이 만들어진다
      expect(mesh.material).not.toBe(mat);
      expect((mesh.material as THREE.Material).clippingPlanes).toBe(planes);

      cutaway.setEnabled(true); // 같은 배열 참조를 그대로 채운다
      expect((mesh.material as THREE.Material).clippingPlanes).toBe(planes);
      expect((mesh.material as THREE.Material).clippingPlanes).toHaveLength(1);
    },
  );

  it('onChange 콜백이 상태가 바뀔 때마다 호출된다', () => {
    let calls = 0;
    const cutaway = new CutawayController([], () => { calls += 1; });
    const afterConstruct = calls;
    cutaway.setEnabled(true);
    cutaway.setOffset(5);
    cutaway.setAzimuth(10);
    expect(calls).toBeGreaterThan(afterConstruct);
  });
});
