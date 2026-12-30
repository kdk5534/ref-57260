// 3축 투르비용·탈진기의 지오메트리(워터타이트·면 방향), 잇수 비 운동, 탈진 접촉·위상, 케이지 간섭 검증
import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { setPartDetail } from '../src/geometry/flatPart';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import {
  createOuterCrossGeometry, createCageBridgeGeometry, createFixedWheelGeometry, createSecondFixedWheelGeometry,
  createMiddlePinionGeometry, createInnerPinionGeometry, createMiddleCageGeometry, createFixedFourthGeometry,
  createInnerFrameGeometry, createEscapementBridgeGeometry, createTourbillon, tourbillonAngles,
  TOURBILLON_GEARING, TOURBILLON_DIMENSIONS, TOURBILLON_SCALE,
} from '../src/geometry/tourbillon';
import {
  createEscapeWheelGeometry, createEscapeArborGeometry, createPalletForkGeometry, createPalletStoneGeometry,
  createPalletArborGeometry, createBalanceWheelGeometry, createBalanceStaffGeometry, createRollerGeometry,
  createImpulseJewelGeometry, createColletGeometry, createHairspringGeometry, createStudGeometry, hairspringPoint,
  escapementPose, escapeToePoint, palletStoneOutline, impulseJewelPoint,
  createEscapement, BEAT_HZ, BEAT_STEP, ESCAPE_TEETH, ESCAPE_PINION, FIXED_FOURTH_TEETH, ESCAPE_DISTANCE, ESCAPEMENT_ANGLES,
  ESCAPEMENT_LAYOUT, ESCAPEMENT_LEVELS, FORK_SLOT,
} from '../src/geometry/escapement';

/** 인덱스를 풀어 삼각형 꼭짓점 좌표를 차례로 돌려준다. */
function triangles(geo: THREE.BufferGeometry): THREE.Vector3[][] {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex()!;
  const out: THREE.Vector3[][] = [];
  for (let t = 0; t < index.count; t += 3) {
    out.push([0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, index.getX(t + k))));
  }
  return out;
}

/** 1e-4 단위로 양자화한 간선 키 (tests/solidParts.test.ts와 같은 기준). 한 번만 쓰인 간선 수를 센다. */
function boundaryEdgeCount(geo: THREE.BufferGeometry): number {
  const q = (v: number): number => Math.round(v / 1e-4);
  const key = (p: THREE.Vector3): string => `${q(p.x)},${q(p.y)},${q(p.z)}`;
  const counts = new Map<string, number>();
  for (const tri of triangles(geo)) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const ka = key(tri[a]);
      const kb = key(tri[b]);
      if (ka === kb) continue;
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  let boundary = 0;
  for (const c of counts.values()) if (c === 1) boundary += 1;
  return boundary;
}

/** 부호 있는 부피. 면이 전부 바깥을 향하면 양수다. */
function signedVolume(geo: THREE.BufferGeometry): number {
  let v = 0;
  for (const [a, b, c] of triangles(geo)) v += a.dot(b.clone().cross(c)) / 6;
  return v;
}

/** 법선이 면 방향과 반대로 뒤집힌 삼각형 꼭짓점 수(한 줄로 늘어선 점이 만든 바늘 삼각형은 뺀다). */
function flippedNormalCount(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const index = geo.getIndex()!;
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  const face = new THREE.Vector3();
  let flipped = 0;
  for (let t = 0; t < index.count; t += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, index.getX(t + k));
    face.copy(p[1]).sub(p[0]).cross(p[2].clone().sub(p[0]));
    const longest = Math.max(p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0]));
    if (face.length() < 1e-5 * longest * longest) continue;
    for (let k = 0; k < 3; k++) {
      n.fromBufferAttribute(nor, index.getX(t + k));
      if (n.dot(face) <= 0) flipped += 1;
    }
  }
  return flipped;
}

/** 닫힌 솔리드인지(경계 간선 0, 뒤집힌 법선 0, 부피 양수) 한 줄로 요약한다. 문제가 없으면 빈 문자열. */
function solidDefects(geo: THREE.BufferGeometry): string {
  const boundary = boundaryEdgeCount(geo);
  const flipped = flippedNormalCount(geo);
  const volume = signedVolume(geo);
  return boundary > 0 || flipped > 0 || !(volume > 0)
    ? `경계 간선 ${boundary}, 뒤집힌 법선 ${flipped}, 부피 ${volume.toFixed(4)}`
    : '';
}

const SOLIDS: Array<[string, () => THREE.BufferGeometry]> = [
  ['바깥 케이지 크로스', createOuterCrossGeometry],
  ['적도 브릿지(보석 구멍)', () => createCageBridgeGeometry(true)],
  ['적도 브릿지', () => createCageBridgeGeometry(false)],
  ['고정 크라운 휠 1', () => createFixedWheelGeometry(7.18)],
  ['고정 크라운 휠 2', createSecondFixedWheelGeometry],
  ['중간 케이지 피니언', createMiddlePinionGeometry],
  ['안쪽 케이지 피니언', createInnerPinionGeometry],
  ['중간 케이지 링', createMiddleCageGeometry],
  ['고정 4번 휠', createFixedFourthGeometry],
  ['안쪽 케이지 위 프레임', () => createInnerFrameGeometry('upper')],
  ['안쪽 케이지 아래 프레임', () => createInnerFrameGeometry('lower')],
  ['탈진기 브릿지', createEscapementBridgeGeometry],
  ['이스케이프 휠', createEscapeWheelGeometry],
  ['이스케이프 아버·피니언', createEscapeArborGeometry],
  ['팔레트 포크', createPalletForkGeometry],
  ['진입 팔레트석', () => createPalletStoneGeometry('entry')],
  ['탈출 팔레트석', () => createPalletStoneGeometry('exit')],
  ['팔레트 아버', createPalletArborGeometry],
  ['밸런스 휠', createBalanceWheelGeometry],
  ['밸런스 스태프', createBalanceStaffGeometry],
  ['더블 롤러', createRollerGeometry],
  ['임펄스 주얼', createImpulseJewelGeometry],
  ['콜릿', createColletGeometry],
  ['헤어스프링(220)', () => createHairspringGeometry(220)],
  ['헤어스프링(80)', () => createHairspringGeometry(80)],
  ['스터드', createStudGeometry],
];

describe('투르비용·탈진기 지오메트리 — 닫힌 솔리드', () => {
  afterEach(() => setPartDetail(1));

  for (const detail of [1, 0.5]) {
    it(`품질 배율 ${detail}에서 모든 부품이 워터타이트이고 법선이 면 방향과 맞는다`, () => {
      setPartDetail(detail);
      for (const [name, make] of SOLIDS) expect(solidDefects(make()), name).toBe('');
    });
  }
});

describe('축별 구동 — 잇수 비에서 나오는 주기와 구름 조건', () => {
  const material = new THREE.MeshStandardMaterial();
  const materials = {
    pinion: material, polishedGold: material, bluedSteel: material, ruby: material, silicon: material, diamond: material,
    cage: material, wheel: material,
  };
  /** 바깥 케이지 각(rad)을 초로: 바깥 케이지는 60초에 한 바퀴다. */
  const outerAt = (seconds: number): number => (seconds / 60) * Math.PI * 2;

  it('주기는 바깥 60초, 중간 30초(가정), 안쪽 15초, 이스케이프 휠 6초이고 박자는 18,000vph다', () => {
    const G = TOURBILLON_GEARING;
    expect([G.fixedWheel1, G.middlePinion, G.fixedWheel2, G.innerPinion, G.fixedFourth, G.escapePinion, G.escapeTeeth])
      .toEqual([32, 16, 32, 16, 25, 10, 15]);
    const turn = 2 * Math.PI;
    expect(tourbillonAngles(outerAt(60)).outer).toBeCloseTo(turn, 12);
    expect(tourbillonAngles(outerAt(30)).middle).toBeCloseTo(turn, 12);
    expect(tourbillonAngles(outerAt(15)).inner).toBeCloseTo(turn, 12);
    expect(tourbillonAngles(outerAt(6)).escape).toBeCloseTo(turn, 12);
    // 15날 × 2박자 = 30박자에 한 바퀴. 1초에 5박자 = 시간당 18,000박자 = 2.5Hz.
    expect(tourbillonAngles(outerAt(1)).beat).toBeCloseTo(5, 10);
    expect(tourbillonAngles(outerAt(3600)).beat).toBeCloseTo(18000, 6);
    expect(BEAT_HZ).toBe(2.5);
    expect(BEAT_STEP).toBeCloseTo(turn / (2 * ESCAPE_TEETH), 15);
    expect(ESCAPE_TEETH).toBe(G.escapeTeeth);
    expect(FIXED_FOURTH_TEETH).toBe(G.fixedFourth);
    expect(ESCAPE_PINION.teeth).toBe(G.escapePinion);
  });

  it('update(바깥 케이지 각)는 세 케이지를 잇수 비대로 놓고, 한 바퀴 더 돈 각에서도 같은 자세가 된다', () => {
    const t = createTourbillon({ materials });
    const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
    for (const phi of [0.3, 2.1, 1171.12, 4899.9]) {
      t.update(phi);
      expect(t.outerCage.rotation.z).toBe(phi);
      expect(t.middleCage.rotation.z).toBe(2 * phi);
      expect(t.innerCage.rotation.z).toBe(4 * phi);
      const pose = [t.escapement.balance.rotation.z, t.escapement.palletFork.rotation.z, t.escapement.escapeWheel.rotation.z];
      t.update(phi + 2 * Math.PI);
      const again = [t.escapement.balance.rotation.z, t.escapement.palletFork.rotation.z, t.escapement.escapeWheel.rotation.z];
      for (let k = 0; k < 3; k++) expect(wrap(again[k] - pose[k])).toBeCloseTo(0, 6);
    }
    // update는 회전만 쓴다(분해 뷰가 position을 쓴다). Q8b: 그룹이 TOURBILLON_SCALE로 커져 있어, 그룹 안 좌표는 월드 높이를 배율로 나눈 값이다.
    expect(t.outerCage.position.toArray()).toEqual([0, 0, TOURBILLON_DIMENSIONS.centerZ / TOURBILLON_SCALE]);
    expect(t.middleCage.position.length()).toBe(0);
    expect(t.innerCage.position.length()).toBe(0);
  });

  it('세 축은 구 중심에서 서로 직교한다', () => {
    const t = createTourbillon({ materials });
    for (const phi of [0, 0.7, 2.9]) {
      t.update(phi);
      t.group.updateMatrixWorld(true);
      const axis = (o: THREE.Object3D): THREE.Vector3 => new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld);
      const centre = (o: THREE.Object3D): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
      const [zo, zm, zi] = [axis(t.outerCage), axis(t.middleCage), axis(t.innerCage)];
      expect(zo.dot(zm)).toBeCloseTo(0, 12);
      expect(zm.dot(zi)).toBeCloseTo(0, 12);
      expect(centre(t.middleCage).distanceTo(centre(t.outerCage))).toBeCloseTo(0, 12);
      expect(centre(t.innerCage).distanceTo(centre(t.outerCage))).toBeCloseTo(0, 12);
    }
  });

  it('피니언은 고정 휠 위를 미끄러지지 않고 구른다(피치점의 순간 속도가 0)', () => {
    const t = createTourbillon({ materials });
    const D = TOURBILLON_DIMENSIONS;
    const G = TOURBILLON_GEARING;
    const find = (name: string): THREE.Object3D => {
      let hit: THREE.Object3D | null = null;
      t.group.traverse((o) => {
        if (o.name === name) hit = o;
      });
      return hit!;
    };
    /**
     * 피니언 위의 한 점(기준 프레임 fixedFrame에서 본 자리 pitchPoint)이 바깥 케이지가 dPhi 도는 동안 움직인 거리.
     * 구름 접촉이면 1차 항이 0이라 dPhi²에 비례하는 값만 남는다.
     */
    const slip = (pinion: THREE.Object3D, fixedFrame: THREE.Object3D, pitchPoint: THREE.Vector3, phi: number): number => {
      const dPhi = 1e-4;
      t.update(phi);
      t.group.updateMatrixWorld(true);
      const world = pitchPoint.clone().applyMatrix4(fixedFrame.matrixWorld);
      const onPinion = pinion.worldToLocal(world.clone());
      t.update(phi + dPhi);
      t.group.updateMatrixWorld(true);
      const moved = fixedFrame.worldToLocal(pinion.localToWorld(onPinion.clone()));
      return moved.distanceTo(pitchPoint) / dPhi;
    };
    for (const phi of [0, 0.4, 1.9]) {
      // 중간 케이지 피니언 ↔ 무브먼트에 고정된 크라운 휠 1. 피치점은 바깥 케이지의 +X 쪽, 피니언 피치 반지름만큼 앞(+Z)이다.
      const r1 = (D.middlePinionEnd * G.middlePinion) / G.fixedWheel1;
      t.update(phi);
      // Q8b: 피치점은 그룹 안 좌표로 준다 — 구 중심의 그룹 안 높이는 centerZ / TOURBILLON_SCALE이다.
      const p1 = new THREE.Vector3(D.middlePinionEnd * Math.cos(phi), D.middlePinionEnd * Math.sin(phi), D.centerZ / TOURBILLON_SCALE + r1);
      expect(slip(find('tourbillon:middlePinion'), t.group, p1, phi)).toBeLessThan(1e-2);
      // 안쪽 케이지 피니언 ↔ 바깥 케이지에 고정된 크라운 휠 2. 피치점은 안쪽 축 위 innerPinionEnd에서 바깥 케이지의 +X로 피치 반지름만큼.
      const r2 = (D.innerPinionEnd * G.innerPinion) / G.fixedWheel2;
      t.group.updateMatrixWorld(true);
      const innerAxis = new THREE.Vector3(0, 0, 1).transformDirection(t.innerCage.matrixWorld);
      const p2World = t.outerCage.localToWorld(new THREE.Vector3(0, 0, 0)).addScaledVector(innerAxis, D.innerPinionEnd)
        .add(new THREE.Vector3(1, 0, 0).transformDirection(t.outerCage.matrixWorld).multiplyScalar(r2));
      const p2 = t.outerCage.worldToLocal(p2World);
      expect(slip(find('tourbillon:innerPinion'), t.outerCage, p2, phi)).toBeLessThan(1e-2);
    }
    // 이스케이프 피니언 ↔ 중간 케이지에 고정된 4번 휠: 박자 운동이라 평균으로 본다. 두 박자(한 피치) 뒤에
    // 휠은 24°, 안쪽 케이지는 그 10/25만큼 돌아 있다.
    const pitch = (2 * Math.PI) / ESCAPE_TEETH;
    const dOuter = (pitch * G.escapePinion) / G.fixedFourth / 4;
    t.update(0.2);
    const [wheel0, inner0] = [t.escapement.escapeWheel.rotation.z, t.innerCage.rotation.z];
    t.update(0.2 + dOuter);
    expect(t.escapement.escapeWheel.rotation.z - wheel0).toBeCloseTo(pitch, 9);
    expect((t.innerCage.rotation.z - inner0) * (G.fixedFourth / G.escapePinion)).toBeCloseTo(pitch, 9);
    // 이스케이프 축은 케이지 축에서 두 기어의 중심 거리만큼 떨어져 있다.
    expect(ESCAPE_DISTANCE).toBeCloseTo((ESCAPE_PINION.module * (G.fixedFourth + G.escapePinion)) / 2, 12);
    expect(t.escapement.escapeWheel.position.length()).toBeCloseTo(ESCAPE_DISTANCE, 12);
  });
});

describe('탈진기 — 접촉과 위상', () => {
  const DEG = Math.PI / 180;
  /** 점 p에서 선분 ab까지의 거리와, 수선의 발이 선분 위 어디인지(0 = a, 1 = b). */
  const toSegment = (p: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2): { distance: number; along: number } => {
    const ab = b.clone().sub(a);
    const along = p.clone().sub(a).dot(ab) / ab.lengthSq();
    return { distance: p.distanceTo(a.clone().addScaledVector(ab, along)), along };
  };
  /** 이스케이프 축(기준 좌표). 팔레트 축에서 휠 원의 ±30° 접선이 만나는 거리만큼 떨어져 있다. */
  const escapeAxis = new THREE.Vector2(0, -1 / Math.cos(30 * DEG));

  it('잠긴 동안에는 맞물린 팔레트석의 잠금 면에 이의 토가 얹혀 있고, 반대쪽 돌은 휠 밖에 있다', () => {
    for (let j = -3; j <= 34; j++) {
      for (const offset of [-0.45, -0.3, -0.12, 0.12, 0.3, 0.45]) {
        const pose = escapementPose(j + offset);
        expect(Math.abs(pose.balance)).toBeGreaterThan(ESCAPEMENT_ANGLES.lift);
        // 짝수 박자 전과 홀수 박자 뒤에는 진입석이, 그 반대에는 탈출석이 물려 있다.
        const entry = (j % 2 === 0) === (offset < 0);
        expect(pose.fork).toBeCloseTo(entry ? ESCAPEMENT_ANGLES.lever : -ESCAPEMENT_ANGLES.lever, 12);
        const beatsDone = offset < 0 ? j : j + 1;
        expect(pose.wheel).toBeCloseTo(BEAT_STEP * beatsDone, 12);
        const stone = palletStoneOutline(entry ? 'entry' : 'exit', pose.fork);
        const tooth = entry ? beatsDone / 2 : (beatsDone - 5) / 2;
        expect(Number.isInteger(tooth)).toBe(true);
        const contact = toSegment(escapeToePoint(tooth, pose.wheel), stone[0], stone[3]);
        expect(contact.distance).toBeLessThan(1e-9);
        expect(contact.along).toBeGreaterThan(0.02);
        expect(contact.along).toBeLessThan(0.5);
        // 반대쪽 돌은 이끝 원(반지름 1.0) 밖으로 빠져 있다.
        const other = palletStoneOutline(entry ? 'exit' : 'entry', pose.fork);
        for (const corner of other) expect(corner.distanceTo(escapeAxis)).toBeGreaterThan(1.0);
      }
    }
  });

  it('임펄스 주얼은 리프트 각 안에서 포크 슬롯 중심선 위, 바닥과 입구 사이에 있다', () => {
    for (let j = 0; j < 4; j++) {
      for (let k = -40; k <= 40; k++) {
        const beat = j + k * 0.001;
        const pose = escapementPose(beat);
        if (Math.abs(pose.balance) >= ESCAPEMENT_ANGLES.lift) continue;
        const jewel = impulseJewelPoint(pose.balance);
        // 레버 중심선은 팔레트 축에서 fork 각 방향이다.
        expect(Math.atan2(jewel.y, jewel.x)).toBeCloseTo(pose.fork, 12);
        expect(jewel.length() - FORK_SLOT.jewelHalf).toBeGreaterThan(FORK_SLOT.bottom);
        expect(jewel.length()).toBeLessThan(FORK_SLOT.mouth);
        expect(FORK_SLOT.jewelHalf).toBeLessThan(FORK_SLOT.halfWidth);
        expect(Math.abs(pose.fork)).toBeLessThanOrEqual(ESCAPEMENT_ANGLES.lever + 1e-12);
      }
    }
  });

  it('자세는 박자를 따라 끊김 없이 이어지고 휠은 뒤로 돌지 않는다', () => {
    let prev = escapementPose(-1);
    const step = 1e-4;
    // 한 걸음(박자의 1만분의 1)에 움직일 수 있는 최대치: 밸런스는 사인 진동의 최대 속도, 레버는 0.5°, 휠은 반 피치의 5%.
    const worst = { balance: 0, fork: 0, back: 0, wheel: 0 };
    for (let beat = -1 + step; beat <= 5; beat += step) {
      const pose = escapementPose(beat);
      worst.balance = Math.max(worst.balance, Math.abs(pose.balance - prev.balance));
      worst.fork = Math.max(worst.fork, Math.abs(pose.fork - prev.fork));
      worst.back = Math.max(worst.back, prev.wheel - pose.wheel);
      worst.wheel = Math.max(worst.wheel, pose.wheel - prev.wheel);
      prev = pose;
    }
    expect(worst.balance).toBeLessThan(ESCAPEMENT_ANGLES.amplitude * Math.PI * step * 1.01);
    expect(worst.fork).toBeLessThan(0.5 * DEG);
    expect(worst.back).toBeLessThan(1e-12);
    expect(worst.wheel).toBeLessThan(BEAT_STEP * 0.05);
  });

  it('메시가 접촉 계산과 같은 자리에 놓인다 — 주얼·팔레트석·이의 토', () => {
    const material = new THREE.MeshStandardMaterial();
    const esc = createEscapement({
      materials: { pinion: material, polishedGold: material, bluedSteel: material, ruby: material, silicon: material, diamond: material },
    });
    const { balance, escape, pallet } = ESCAPEMENT_LAYOUT;
    // 기준 좌표(원점 = 팔레트 축, +x = 밸런스 축 쪽, +y = 이스케이프 축 반대쪽) → 케이지 좌표.
    const ex = balance.clone().sub(pallet).normalize();
    const ey = pallet.clone().sub(escape).normalize();
    const toCage = (p: THREE.Vector2): THREE.Vector2 => (
      new THREE.Vector2(ex.x * p.x + ey.x * p.y, ex.y * p.x + ey.y * p.y).add(pallet)
    );
    /** 메시 정점을 탈진기 그룹 좌표의 XY로 옮긴 목록. */
    const outline = (mesh: THREE.Object3D): THREE.Vector2[] => {
      const pos = (mesh as THREE.Mesh).geometry.getAttribute('position');
      const out: THREE.Vector2[] = [];
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        out.push(new THREE.Vector2(v.x, v.y));
      }
      return out;
    };
    const nearest = (points: THREE.Vector2[], target: THREE.Vector2): number => Math.min(...points.map((p) => p.distanceTo(target)));
    for (const beat of [-0.3, 0, 0.004, 0.3, 0.7, 1, 1.3, 7.62]) {
      esc.update(beat);
      esc.group.updateMatrixWorld(true);
      const pose = escapementPose(beat);
      // 임펄스 주얼(밸런스 그룹의 네 번째 메시): D자 단면이라 정점 평균이 중심에서 조금 치우친다 — 반폭의 절반 안이면 된다.
      const jewel = outline(esc.balance.children[3]);
      const centre = jewel.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(jewel.length);
      expect(centre.distanceTo(toCage(impulseJewelPoint(pose.balance)))).toBeLessThan(FORK_SLOT.jewelHalf / 2);
      // 팔레트석(포크 그룹의 둘째·셋째 메시)의 네 모서리
      for (const [index, which] of [[1, 'entry'], [2, 'exit']] as const) {
        const stone = outline(esc.palletFork.children[index]);
        for (const corner of palletStoneOutline(which, pose.fork)) expect(nearest(stone, toCage(corner))).toBeLessThan(0.012);
      }
      // 이스케이프 휠(휠 그룹의 첫 메시)의 토 15개
      const wheel = outline(esc.escapeWheel.children[0]);
      for (let i = 0; i < ESCAPE_TEETH; i++) expect(nearest(wheel, toCage(escapeToePoint(i, pose.wheel)))).toBeLessThan(0.012);
    }
  });

  it('헤어스프링의 양 끝이 콜릿과 스터드에 물린다', () => {
    const inner = hairspringPoint(0);
    const outer = hairspringPoint(1);
    const box = (geo: THREE.BufferGeometry): THREE.Box3 => {
      geo.computeBoundingBox();
      return geo.boundingBox!.clone().expandByScalar(0.03);
    };
    expect(box(createColletGeometry()).containsPoint(inner)).toBe(true);
    expect(box(createStudGeometry()).containsPoint(outer)).toBe(true);
    // 스터드는 위 프레임 안쪽 면까지 올라가 붙는다.
    expect(box(createStudGeometry()).max.z).toBeGreaterThan(ESCAPEMENT_LEVELS.frameInner);
  });
});

describe('간섭 — 케이지를 한 바퀴 돌려도 서로, 둘레 부품과 부딪히지 않는다', () => {
  /** 격자 칸 크기와 표면을 찍는 간격(mm). 칸보다 촘촘히 찍어 면에 구멍이 나지 않게 한다. */
  const CELL = 0.06;
  const STEP = 0.045;
  const SPAN = 12;
  const NA = Math.ceil((2 * SPAN) / CELL);
  const NR = Math.ceil(SPAN / CELL);

  /**
   * 회전축 둘레의 (축 방향 a, 축에서의 거리 r) 격자. 축 둘레로 도는 물체가 쓸고 지나가는 자리는 이 격자에서
   * 변하지 않으므로, 도는 쪽(child)이 찬 칸에 서 있는 쪽(parent)의 표면이 들어오면 어느 각에선가 부딪힌다.
   */
  class SweepGrid {
    readonly any = new Uint8Array(NA * NR);
    readonly byName = new Map<string, Uint8Array>();

    cell(a: number, r: number): number {
      const ia = Math.floor((a + SPAN) / CELL);
      const ir = Math.floor(r / CELL);
      return ia < 0 || ia >= NA || ir >= NR ? -1 : ia * NR + ir;
    }

    mark(name: string, a: number, r: number): void {
      const c = this.cell(a, r);
      if (c < 0) return;
      let grid = this.byName.get(name);
      if (!grid) {
        grid = new Uint8Array(NA * NR);
        this.byName.set(name, grid);
      }
      grid[c] = 1;
      this.any[c] = 1;
    }

    /** 이 격자의 칸들을, 자기 축과 직교하는 바깥 축 둘레로 한 바퀴 돌린 자리를 out에 찍는다. */
    sweepInto(out: SweepGrid, only?: (name: string) => boolean): void {
      for (const [name, grid] of this.byName) {
        if (only && !only(name)) continue;
        for (let c = 0; c < grid.length; c++) {
          if (!grid[c]) continue;
          for (const da of [0.25, 0.75]) {
            for (const dr of [0.25, 0.75]) {
              const a = (Math.floor(c / NR) + da) * CELL - SPAN;
              const r = ((c % NR) + dr) * CELL;
              // 안쪽 축은 바깥 축과 직교한다: 안쪽 축 방향 a는 바깥 축에서 잰 거리의 한 성분이 된다.
              const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.03));
              for (let k = 0; k < n; k++) {
                const t = (k / n) * 2 * Math.PI;
                out.mark(name, r * Math.sin(t), Math.hypot(a, r * Math.cos(t)));
              }
            }
          }
        }
      }
    }
  }

  const mats = createMaterials();
  const movement = createMovement(mats);
  const t = movement.tourbillon;
  movement.group.updateMatrixWorld(true);

  const partOf = new Map<THREE.Object3D, string>(movement.parts.map((p) => [p.object, p.id]));
  const batchKind = new Map<THREE.Object3D, string>(movement.hardware.batches.map((b) => [b.mesh, b.kind]));
  const escapementNames = new Map<THREE.Object3D, string>([
    [t.escapement.escapeWheel.children[0], 'esc:wheel'], [t.escapement.escapeWheel.children[1], 'esc:escapeArbor'],
    [t.escapement.palletFork.children[0], 'esc:fork'], [t.escapement.palletFork.children[3], 'esc:palletArbor'],
    [t.escapement.balance.children[0], 'esc:balanceWheel'], [t.escapement.balance.children[1], 'esc:staff'],
  ]);
  const label = (mesh: THREE.Object3D): string => {
    if (mesh.name.startsWith('tourbillon:')) return mesh.name;
    const kind = batchKind.get(mesh);
    if (kind) return `hw:${kind}`;
    const esc = escapementNames.get(mesh);
    if (esc) return esc;
    for (let a: THREE.Object3D | null = mesh; a; a = a.parent) {
      const id = partOf.get(a);
      if (id) return id;
    }
    return '?';
  };

  /** root 아래(skip 아래는 빼고)의 메시 목록. */
  const meshesUnder = (root: THREE.Object3D, skip?: THREE.Object3D): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    const walk = (o: THREE.Object3D): void => {
      if (o === skip) return;
      if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
      o.children.forEach(walk);
    };
    walk(root);
    return out;
  };

  /**
   * 메시 표면을 STEP 간격으로 찍어 frame 로컬 좌표로 넘긴다(인스턴스 메시는 인스턴스마다).
   * near를 주면 그 점에서 reach보다 먼 삼각형은 건너뛴다. 가늘고 긴 삼각형을 헛되이 촘촘히 찍지 않도록,
   * 가장 짧은 변을 따라 STEP마다 줄을 긋고 줄마다 제 길이만큼만 찍는다.
   */
  const surface = (
    mesh: THREE.Mesh, frame: THREE.Object3D, visit: (p: THREE.Vector3) => void, near?: THREE.Vector3, reach = Infinity,
  ): void => {
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : pos.count;
    const toFrame = new THREE.Matrix4().copy(frame.matrixWorld).invert();
    const instanced = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
    const m = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const [a, b, c, p] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const [from, to] = [new THREE.Vector3(), new THREE.Vector3()];
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const bound = mesh.geometry.boundingSphere!;
    for (let inst = 0; inst < (instanced ? instanced.count : 1); inst++) {
      m.multiplyMatrices(toFrame, mesh.matrixWorld);
      if (instanced) {
        instanced.getMatrixAt(inst, local);
        m.multiply(local);
      }
      if (near && p.copy(bound.center).applyMatrix4(m).distanceTo(near) > reach + bound.radius * m.getMaxScaleOnAxis()) continue;
      for (let i = 0; i < count; i += 3) {
        const at = (k: number): number => (index ? index.getX(i + k) : i + k);
        a.fromBufferAttribute(pos, at(0)).applyMatrix4(m);
        b.fromBufferAttribute(pos, at(1)).applyMatrix4(m);
        c.fromBufferAttribute(pos, at(2)).applyMatrix4(m);
        const [ab, bc, ca] = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)];
        if (near && a.distanceTo(near) > reach + Math.max(ab, bc, ca)) continue;
        // s–e가 가장 짧은 변, o가 맞은편 꼭짓점이다.
        const [s, e, o] = ab <= bc && ab <= ca ? [a, b, c] : bc <= ca ? [b, c, a] : [c, a, b];
        const rows = Math.max(1, Math.ceil(s.distanceTo(e) / STEP));
        for (let u = 0; u <= rows; u++) {
          from.lerpVectors(s, e, u / rows);
          to.lerpVectors(o, e, u / rows);
          const n = Math.max(1, Math.ceil(from.distanceTo(to) / STEP));
          for (let v = 0; v <= n; v++) visit(p.lerpVectors(from, to, v / n));
        }
      }
    }
  };

  /** parent 메시들의 표면이 child 격자의 찬 칸에 들어온 (child ↔ parent) 쌍. allowed가 참인 접촉은 뺀다. */
  const clashes = (
    child: SweepGrid, parents: THREE.Mesh[], frame: THREE.Object3D, centre: THREE.Vector3,
    allowed: (childName: string, parentName: string, r: number) => boolean,
  ): string[] => {
    const found = new Map<string, number>();
    for (const mesh of parents) {
      const parentName = label(mesh);
      surface(mesh, frame, (p) => {
        const r = Math.hypot(p.x - centre.x, p.y - centre.y);
        const cell = child.cell(p.z - centre.z, r);
        if (cell < 0 || !child.any[cell]) return;
        for (const [childName, grid] of child.byName) {
          if (!grid[cell] || allowed(childName, parentName, r)) continue;
          const key = `${childName} ↔ ${parentName}`;
          found.set(key, (found.get(key) ?? 0) + 1);
        }
      }, centre, SPAN);
    }
    return [...found.keys()].sort();
  };

  const origin = new THREE.Vector3();
  const innerMount = t.innerCage.parent!;
  const middleMount = t.middleCage.parent!;

  // 안쪽 케이지(자기 축 둘레): 프레임·필러·브릿지·피니언은 한 번, 탈진기의 움직이는 부품은 두 박자에 걸쳐 찍는다.
  const inner = new SweepGrid();
  const innerMeshes = meshesUnder(t.innerCage);
  const moving = new Set<THREE.Mesh>(meshesUnder(t.escapement.group));
  const markInner = (mesh: THREE.Mesh): void => surface(mesh, t.innerCage, (p) => inner.mark(label(mesh), p.z, Math.hypot(p.x, p.y)));
  innerMeshes.filter((mesh) => !moving.has(mesh)).forEach(markInner);
  for (let beat = 0; beat < 2; beat += 0.125) {
    t.escapement.update(beat);
    t.innerCage.updateMatrixWorld(true);
    moving.forEach(markInner);
  }
  // 중간 케이지(자기 축 둘레)와, 그 안에서 한 바퀴 도는 안쪽 케이지.
  const middleOnly = new SweepGrid();
  const middleMeshes = meshesUnder(t.middleCage, t.innerCage);
  for (const mesh of middleMeshes) surface(mesh, t.middleCage, (p) => middleOnly.mark(label(mesh), p.z, Math.hypot(p.x, p.y)));

  it('안쪽 케이지 ↔ 중간 케이지', () => {
    const allowed = (child: string, parent: string, r: number): boolean => (
      // 축 자리: 안쪽 케이지의 축·피벗이 보스와 보석, 고정 4번 휠의 보어를 지난다.
      r < 0.26
      // 기어 물림: 이스케이프 피니언이 고정 4번 휠 둘레를 구른다.
      || (child === 'esc:escapeArbor' && parent === 'tourbillon:fixedFourth')
    );
    expect(clashes(inner, middleMeshes, innerMount, origin, allowed)).toEqual([]);
  });

  it('중간 케이지·안쪽 케이지 ↔ 바깥 케이지', () => {
    const swept = new SweepGrid();
    inner.sweepInto(swept);
    for (const [name, grid] of middleOnly.byName) {
      grid.forEach((on, c) => {
        if (on) swept.mark(name, (Math.floor(c / NR) + 0.5) * CELL - SPAN, ((c % NR) + 0.5) * CELL);
      });
    }
    const allowed = (child: string, parent: string, r: number): boolean => (
      // 축 자리: 중간 케이지의 피벗이 적도 브릿지의 보석을 지난다.
      r < 0.26
      // 기어 물림: 안쪽 케이지 피니언이 바깥 케이지의 크라운 휠 2 위를 구른다.
      || (child === 'tourbillon:innerPinion' && parent === 'tourbillon:fixedWheel2')
    );
    expect(clashes(swept, meshesUnder(t.outerCage, middleMount), middleMount, origin, allowed)).toEqual([]);
  });

  it('바깥 케이지 ↔ 무브먼트(플레이트·브릿지·휠·고정 크라운 휠), 구는 앞뒤 플레이트 사이에 든다', () => {
    const D = TOURBILLON_DIMENSIONS;
    // 안쪽 케이지가 쓸고 지나가는 구는 바깥 케이지 껍질 안에 있다 — 무브먼트와는 바깥 껍질과 그 밖으로 나온 부품만 따지면 된다.
    let innerReach = 0;
    inner.any.forEach((on, c) => {
      if (on) innerReach = Math.max(innerReach, Math.hypot((Math.floor(c / NR) + 1) * CELL - SPAN, ((c % NR) + 1) * CELL));
    });
    expect(innerReach).toBeLessThan(D.crossInner - 0.1);

    const swept = new SweepGrid();
    const outerMeshes = meshesUnder(t.outerCage, middleMount);
    // Q8b: 격자는 그룹 안 좌표(케이지 실치수)로 잰다. 구 중심의 그룹 안 높이는 centerZ / TOURBILLON_SCALE이다.
    const centre = new THREE.Vector3(0, 0, D.centerZ / TOURBILLON_SCALE);
    let zMin = Infinity;
    let zMax = -Infinity;
    for (const mesh of outerMeshes) {
      surface(mesh, t.group, (p) => {
        swept.mark(label(mesh), p.z - centre.z, Math.hypot(p.x, p.y));
        zMin = Math.min(zMin, p.z);
        zMax = Math.max(zMax, p.z);
      });
    }
    middleOnly.sweepInto(swept);
    const allowed = (child: string, parent: string, r: number): boolean => (
      // 축 자리: 케이지 양 극의 구멍에 앞뒤 아버가 꽂힌다.
      (r < 0.5 && parent === 'hw:arbor')
      // 기어 물림: 중간 케이지 피니언이 고정 크라운 휠 1 위를 구른다.
      || (child === 'tourbillon:middlePinion' && parent === 'tourbillon:fixedWheel1')
    );
    const world = meshesUnder(movement.group, t.outerCage);
    expect(clashes(swept, world, t.group, centre, allowed)).toEqual([]);
    // 앞뒤 플레이트의 안쪽 면(z = ±14 ∓ 0.8) 사이. zMin·zMax는 그룹 안 좌표라 배율을 곱해 월드 높이로 본다.
    expect(zMin * TOURBILLON_SCALE).toBeGreaterThan(-13.2);
    expect(zMax * TOURBILLON_SCALE).toBeLessThan(13.2);
  });

  it('고정 크라운 휠은 코크·고정 나사 말고는 어떤 부품과도 겹치지 않는다', () => {
    // 휠을 감싸는 상자를 0.08mm 칸으로 나눠 휠 표면이 지나는 칸을 채운다.
    const VOXEL = 0.08;
    const centre = new THREE.Vector3().setFromMatrixPosition(t.fixedWheel.matrixWorld);
    const HALF = 8;
    const N = Math.ceil((2 * HALF) / VOXEL);
    const occupied = new Uint8Array(N * N * N);
    const voxel = (p: THREE.Vector3): number => {
      const i = Math.floor((p.x - centre.x + HALF) / VOXEL);
      const j = Math.floor((p.y - centre.y + HALF) / VOXEL);
      const k = Math.floor((p.z - centre.z + HALF) / VOXEL);
      return i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N ? -1 : (i * N + j) * N + k;
    };
    surface(t.fixedWheel, movement.group, (p) => {
      occupied[voxel(p)] = 1;
    });
    const found = new Set<string>();
    for (const mesh of meshesUnder(movement.group, t.outerCage)) {
      if (mesh === t.fixedWheel) continue;
      const name = label(mesh);
      // 허브 윗면은 코크 밑면에 붙고, 고정 나사 2개가 코크를 지나 허브 구멍에 박힌다.
      if (name === 'tourbillonCock' || name === 'hw:screw') continue;
      surface(mesh, movement.group, (p) => {
        const v = voxel(p);
        if (v >= 0 && occupied[v]) found.add(name);
      }, centre, HALF);
    }
    expect([...found].sort()).toEqual([]);
  });
});
