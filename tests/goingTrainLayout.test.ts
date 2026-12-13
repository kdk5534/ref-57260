// Q8b 배치 게이트 — 고잉 트레인·배럴·투르비용 묶음과 알람 배럴 묶음의 간섭이 0이고, 뒤 다이얼 개구부로 케이지와 그 뒤 코크만 보이는지 검증
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { TOURBILLON_DIMENSIONS } from '../src/geometry/tourbillon';
import { DIAL_Z, DIAL_THICKNESS, TOURBILLON_APERTURE } from '../src/dials/dialLayout';
import { collectSolids, updateSolids, type Solid } from './interference/audit';
import { runAudit } from './interference/run';

// 모든 자세로 보기(PowerShell): $env:INTERFERENCE_FULL=1; npx vitest run tests/goingTrainLayout.test.ts
const fullMode = import.meta.env.INTERFERENCE_FULL === '1';

/**
 * 고잉 묶음의 부품(context-notes.md Q8b "묶음을 가르는 기준"과 같은 정의). 쌍의 어느 한쪽이 이 부품이거나
 * 이 부품이 주인인 하드웨어면 고잉 묶음이다.
 */
const GOING = new RegExp(`^(${[
  'centerWheel', 'centerPinion', 'thirdWheel', 'thirdPinion', 'fourthWheel', 'fourthPinion',
  'barrelA', 'barrelB', 'barrelWheelA', 'barrelWheelB', 'tourbillon.*', 'balanceWheel', 'hairspring',
  'escapeWheel', 'palletFork', 'incabloc.*', 'clickBarrelA.*', 'clickBarrelB.*',
].join('|')})$`);

/** 감사 id(`부품`, `부품/메시`, `hw:종류@주인#순번`)에서 부품 id를 꺼낸다. */
const partIdOf = (id: string): string => /^hw:[^@]+@([^#]+)#/.exec(id)?.[1] ?? id.split('/')[0].split('#')[0];

function bundleOf(a: string, b: string): 'alarm' | 'going' | 'other' {
  // 알람 묶음: id에 alarmBarrel이 든 쌍과 알람 클릭끼리의 쌍.
  if (a.includes('alarmBarrel') || b.includes('alarmBarrel')) return 'alarm';
  const [pa, pb] = [partIdOf(a), partIdOf(b)];
  if (pa.startsWith('clickAlarm') && pb.startsWith('clickAlarm')) return 'alarm';
  return GOING.test(pa) || GOING.test(pb) ? 'going' : 'other';
}

describe('고잉 트레인·배럴·투르비용 묶음과 알람 배럴 묶음', () => {
  it(fullMode ? '모든 자세에서 두 묶음의 간섭 쌍이 0이다' : 'P0에서 두 묶음의 간섭 쌍이 0이다', () => {
    const run = runAudit({ auditPoses: fullMode });
    // 묶음 정의가 실제 부품을 가리키는지(id가 바뀌어 빈 검사가 되지 않는지) 먼저 본다. 실측 고잉 147개, 알람 16개.
    const going = run.solids.filter((s) => GOING.test(partIdOf(s.id)));
    const alarm = run.solids.filter((s) => s.id.includes('alarmBarrel') || partIdOf(s.id).startsWith('clickAlarm'));
    expect(going.length).toBeGreaterThan(100);
    expect(alarm.length).toBeGreaterThan(10);
    const pairs = run.findings
      .filter((f) => f.rule === null && bundleOf(f.a, f.b) !== 'other')
      .map((f) => `${bundleOf(f.a, f.b)}: ${f.a} | ${f.b} 깊이 ${f.depth.toFixed(3)} (${f.pose})`);
    expect(pairs).toEqual([]);
  }, 600_000);
});

describe('뒤 다이얼 투르비용 개구부', () => {
  const movement = createMovement(createMaterials());
  const solids = collectSolids(movement);
  updateSolids([movement.group, movement.caseGroup], solids);
  const D = TOURBILLON_DIMENSIONS;
  const A = TOURBILLON_APERTURE;
  /** 케이지 구의 중심(월드). */
  const centre = new THREE.Vector3(A.x, A.y, D.centerZ);
  const cage = movement.tourbillon.outerCage;
  const under = (o: THREE.Object3D | null, root: THREE.Object3D): boolean => {
    for (; o; o = o.parent) if (o === root) return true;
    return false;
  };

  /** 구 중심에서 고른 물리 부품들의 가장 먼 정점까지(mm). */
  const reachOf = (pick: (s: Solid) => boolean): number => {
    const p = new Float64Array(3);
    let reach = 0;
    for (const s of solids) {
      if (!pick(s)) continue;
      for (let v = 0; v < s.index.vertexCount; v++) {
        s.worldVertex(v, p);
        reach = Math.max(reach, Math.hypot(p[0] - centre.x, p[1] - centre.y, p[2] - centre.z));
      }
    }
    return reach;
  };
  /** 바깥 케이지 프레임(말테 크로스·적도 브릿지·크라운 휠 2)의 구 반지름. 중간·안쪽 케이지는 이 구 안에서 돈다. */
  const frameRadius = reachOf((s) => s.meta.kind === 'mesh' && s.meta.part.id === 'tourbillon');

  it('바깥 케이지는 반지름 목표(8.5~9.5mm) 안이고, 프레임과 거기 박힌 나사·보석까지 개구부 원 안에 든다', () => {
    // 실측 8.522(적도 브릿지 바깥 면).
    expect(frameRadius).toBeGreaterThanOrEqual(8.5);
    expect(frameRadius).toBeLessThanOrEqual(9.5);
    // 프레임에 박힌 하드웨어(브릿지 나사 머리 실측 8.656)까지 개구부보다 작다 — 케이지가 어느 각도로 돌아도 원 안이다.
    const withHardware = reachOf((s) => under(s.meta.mesh, cage) && s.meta.part.id === 'tourbillon');
    expect(withHardware).toBeGreaterThanOrEqual(frameRadius);
    expect(withHardware).toBeLessThan(A.r);
    // 남긴 한계: 적도 브릿지 밖에 달린 중간 케이지 피니언(구 중심에서 바깥 끝까지 실측 10.87)과 그것이 구르는 고정 크라운 휠 1(9.69)은
    // 개구부 가장자리 밖이라 정면에서는 다이얼에 가린다(Q8b 전에도 개구부 7.4에 고정 휠 7.40·피니언 궤도 8.30이었다).
    // 별자리 디스크 자리 때문에 개구부를 8.7보다 키울 수 없다.
  });

  it('개구부 안쪽 시야에는 케이지 구의 깊이까지 투르비용 부품과 뒤 코크 말고 아무것도 없다', () => {
    /** 맞은 물리 부품이 투르비용(케이지·고정 휠과 그 하드웨어, 앞뒤 아버)이나 뒤 코크(와 거기 박힌 보석·나사)인지. */
    const allowed = (s: Solid): boolean => (
      under(s.meta.mesh, movement.tourbillon.group)
      || s.meta.part.id.startsWith('tourbillon')
      || s.meta.hardware?.mount.id === 'tourbillonRearCock'
    );
    const onRearCock = (s: Solid): boolean => (
      s.meta.part.id === 'tourbillonRearCock' || s.meta.hardware?.mount.id === 'tourbillonRearCock'
    );
    // 뒤 다이얼 판 밑면(무브먼트 쪽) 바로 안에서 +Z(무브먼트 안쪽)로 본다.
    const z0 = -(DIAL_Z - DIAL_THICKNESS / 2) + 0.01;
    // 시선이 지나는 기둥(개구부 원 × 다이얼 밑면~케이지 구 앞 끝)에 상자가 걸치는 부품만 본다.
    const zTop = centre.z + frameRadius;
    const column = solids.filter((s) => (
      s.box[0] < A.x + A.r && s.box[3] > A.x - A.r && s.box[1] < A.y + A.r && s.box[4] > A.y - A.r
      && s.box[2] < zTop && s.box[5] > z0
    ));
    const tri = new Float64Array(9);
    /** 월드 Z축과 나란한 시선 (x, y)가 z0 → zFar 사이에서 이 부품에 처음 닿는 높이(안 닿으면 Infinity). */
    const firstHitZ = (s: Solid, x: number, y: number, zFar: number): number => {
      const e = s.matrix.elements;
      let best = Infinity;
      for (const t of s.trianglesIn([x - 1e-6, y - 1e-6, z0, x + 1e-6, y + 1e-6, zFar])) {
        s.index.triangle(t, tri);
        for (let k = 0; k < 9; k += 3) {
          const [lx, ly, lz] = [tri[k], tri[k + 1], tri[k + 2]];
          tri[k] = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
          tri[k + 1] = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
          tri[k + 2] = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        }
        // xy 투영에서 (x, y)의 무게중심 좌표로 삼각형 안인지와 그 자리의 z를 구한다.
        const det = (tri[4] - tri[7]) * (tri[0] - tri[6]) + (tri[6] - tri[3]) * (tri[1] - tri[7]);
        if (Math.abs(det) < 1e-12) continue;
        const u = ((tri[4] - tri[7]) * (x - tri[6]) + (tri[6] - tri[3]) * (y - tri[7])) / det;
        const v = ((tri[7] - tri[1]) * (x - tri[6]) + (tri[0] - tri[6]) * (y - tri[7])) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = u * tri[2] + v * tri[5] + (1 - u - v) * tri[8];
        if (z >= z0 && z <= zFar && z < best) best = z;
      }
      return best;
    };
    const STEP = 0.25;
    const offenders = new Map<string, number>();
    let rays = 0;
    let onTourbillon = 0;
    let onCock = 0;
    for (let dx = -A.r; dx <= A.r; dx += STEP) {
      for (let dy = -A.r; dy <= A.r; dy += STEP) {
        const d = Math.hypot(dx, dy);
        if (d > A.r - 0.05) continue;
        rays++;
        const [x, y] = [A.x + dx, A.y + dy];
        // 이 시선이 케이지 구를 빠져나가는 높이까지만 본다(구 밖 시선은 구 중심 높이까지).
        const zFar = D.centerZ + Math.sqrt(Math.max(0, frameRadius * frameRadius - d * d));
        let first: Solid | null = null;
        let firstZ = Infinity;
        for (const s of column) {
          if (s.box[0] > x || s.box[3] < x || s.box[1] > y || s.box[4] < y || s.box[2] > zFar) continue;
          const z = firstHitZ(s, x, y, zFar);
          if (z < firstZ) {
            firstZ = z;
            first = s;
          }
        }
        if (!first) continue;
        if (!allowed(first)) offenders.set(first.id, (offenders.get(first.id) ?? 0) + 1);
        else if (onRearCock(first)) onCock++;
        else onTourbillon++;
      }
    }
    expect([...offenders].map(([id, n]) => `${id} × ${n}`)).toEqual([]);
    // 표본 3,757개 실측: 뒤 코크(막대·보스·보석)가 가리는 몫 14.8%, 투르비용 부품이 맞는 몫 46.0%(나머지는 케이지 틈으로 구 너머가 보인다).
    expect(rays).toBeGreaterThan(3000);
    expect(onCock / rays).toBeLessThan(0.2);
    expect(onTourbillon / rays).toBeGreaterThan(0.4);
  });

  it('뒤 코크는 케이지 뒤 피벗 보석을 축 위에 물고, 두 발의 나사는 개구부 밖 다이얼 밑에 숨는다', () => {
    const items = movement.hardware.items;
    const position = (item: (typeof items)[number]): THREE.Vector3 => {
      const m = new THREE.Matrix4();
      item.mesh.getMatrixAt(item.index, m);
      return new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(item.mesh.matrixWorld);
    };
    const jewels = items.filter((i) => i.kind === 'jewel' && i.mount.id === 'tourbillonRearCock');
    expect(jewels.map((i) => i.owner.id)).toEqual(['tourbillon']);
    const j = position(jewels[0]);
    expect(Math.hypot(j.x - A.x, j.y - A.y)).toBeLessThan(1e-6);
    // 보석은 케이지 뒤 극보다 뒤(−Z), 다이얼 판 밑면보다 앞에 있다.
    expect(j.z).toBeLessThan(D.centerZ - frameRadius);
    expect(j.z).toBeGreaterThan(-(DIAL_Z - DIAL_THICKNESS / 2));
    const screws = items.filter((i) => i.kind === 'screw' && i.owner.id === 'tourbillonRearCock');
    expect(screws).toHaveLength(2);
    for (const s of screws) {
      const p = position(s);
      // 머리 가장자리까지 개구부 밖이다.
      expect(Math.hypot(p.x - A.x, p.y - A.y) - s.diameter / 2).toBeGreaterThan(A.r);
    }
  });
});
