// 배럴·태엽·래칫과 공·컬럼 휠 지오메트리의 워터타이트성·면 방향·치수 계약 검증
import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { createBarrel, SPRING_EYE } from '../src/geometry/mainspring';
import { createGongs, createColumnWheel, columnWheelSeatFloor, GONG_START } from '../src/geometry/parts';
import { setPartDetail, PIVOT_HOLE_RADIUS } from '../src/geometry/flatPart';
import { SCREW_SIZES } from '../src/geometry/hardware';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';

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

/** 1e-4 단위로 양자화한 간선 키 (tests/flatPart.test.ts와 같은 기준). 한 번만 쓰인 간선 수를 센다. */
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

/** (x, y)에서 축(±Z)을 따라 쏜 광선이 메시에 처음 닿는 z(메시 로컬 좌표, 없으면 null). */
function hitZ(mesh: THREE.Mesh, x: number, y: number, fromAbove = true): number | null {
  const far = 100;
  const raycaster = new THREE.Raycaster(
    new THREE.Vector3(x, y, fromAbove ? far : -far), new THREE.Vector3(0, 0, fromAbove ? -1 : 1),
  );
  const probe = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial());
  const hit = raycaster.intersectObject(probe)[0];
  return hit ? hit.point.z : null;
}

const material = new THREE.MeshStandardMaterial();

describe('배럴 — 드럼·덮개·아버·래칫', () => {
  afterEach(() => setPartDetail(1));

  const R = 11;
  const H = 6;
  const wall = R * 0.07;
  const make = (): ReturnType<typeof createBarrel> => createBarrel({
    outerRadius: R, height: H, stripThickness: 0.2, turns: 10, output: 'drum', material, springMaterial: material, arborTop: 5.9,
  });

  for (const detail of [1, 0.5]) {
    it(`드럼·덮개·아버·래칫·태엽이 모두 닫힌 솔리드이고 면이 바깥을 향한다 (품질 배율 ${detail})`, () => {
      setPartDetail(detail);
      const barrel = make();
      const meshes: THREE.Mesh[] = [];
      barrel.group.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
      expect(meshes).toHaveLength(5);
      for (const mesh of meshes) {
        expect(solidDefects(mesh.geometry)).toBe('');
        expect(mesh.userData.noStencilCap).toBeUndefined();
      }
    });
  }

  it('아버의 훅은 태엽 안쪽 끝의 눈으로 솟아, 태엽이 당기는 쪽에서 눈의 가장자리를 붙든다', () => {
    for (const output of ['drum', 'arbor'] as const) {
      const strip = 0.2;
      const { arbor, mainspring } = createBarrel({
        outerRadius: R, height: H, stripThickness: strip, turns: 10, output, material, springMaterial: material, arborTop: 5.9,
      });
      const spring = arbor.parent!.children.find((o) => (o as THREE.Mesh).geometry === mainspring.geometry)!;
      spring.updateMatrix();
      /** 태엽을 따라 안쪽 끝에서 angle만큼 간 자리의 방위(아버 좌표). */
      const azimuth = (angle: number): number => {
        const p = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0).applyMatrix4(spring.matrix);
        return Math.atan2(p.y, p.x);
      };
      const outward = Math.sign(azimuth(SPRING_EYE.tab) - azimuth(0));
      const pos = arbor.geometry.getAttribute('position');
      const hook = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i))
        .filter((p) => Math.abs(p.z) < H * 0.2 && Math.hypot(p.x, p.y) > R * 0.16 + strip * 0.5);
      expect(hook.length, output).toBeGreaterThan(0);
      for (const p of hook) {
        const lead = outward * (Math.atan2(p.y, p.x) - azimuth(SPRING_EYE.tab));
        expect(lead, output).toBeGreaterThan(0);
        expect(lead, output).toBeLessThan(0.05);
        expect(Math.abs(p.z), output).toBeLessThan(H * 0.8 * SPRING_EYE.half);
        expect(Math.hypot(p.x, p.y), output).toBeLessThan(R * 0.16 + strip);
      }
    }
  });

  it('드럼은 두께 있는 측벽과 바닥이 있는 통이다: 바깥 반지름·높이가 그대로이고 안은 비어 있다', () => {
    const { drum } = make();
    drum.geometry.computeBoundingBox();
    const box = drum.geometry.boundingBox!;
    expect(box.max.x).toBeCloseTo(R, 5);
    expect(box.max.z).toBeCloseTo(H / 2, 5);
    // 벽 한가운데 반지름에서 내려다보면 윗면에, 안쪽 공간에서 내려다보면 바닥(−H/2)에 닿는다.
    expect(hitZ(drum, R - wall / 2, 0)).toBeCloseTo(H / 2, 5);
    expect(hitZ(drum, R * 0.5, 0)).toBeCloseTo(-H / 2, 5);
    // 바닥은 벽의 0.6배 두께로 남는다.
    expect(hitZ(drum, R * 0.5, 0, false)).toBeCloseTo(-H / 2 - wall * 0.6, 5);
    // 아버가 지나는 가운데는 뚫려 있다.
    expect(hitZ(drum, 0, 0)).toBeNull();
  });

  it('덮개는 드럼 윗면과 한 평면에 앉고, 스포크 사이 창 5개로 안(태엽)이 들여다보인다', () => {
    const { cover, drum, mainspring } = make();
    let open = 0;
    let wasOpen = hitZ(cover, R * 0.55 * Math.cos(-0.01), R * 0.55 * Math.sin(-0.01)) === null;
    for (let k = 0; k < 360; k++) {
      const a = (k / 360) * Math.PI * 2;
      const isOpen = hitZ(cover, R * 0.55 * Math.cos(a), R * 0.55 * Math.sin(a)) === null;
      if (isOpen && !wasOpen) open += 1;
      wasOpen = isOpen;
    }
    expect(open).toBe(5);
    // 스포크 위(창과 창 사이)는 덮개 윗면 = 드럼 윗면 높이다.
    const spokeAngle = Math.PI / 5;
    const onSpoke = [0, spokeAngle].map((a) => hitZ(cover, R * 0.55 * Math.cos(a), R * 0.55 * Math.sin(a)));
    expect(onSpoke.some((z) => z !== null && Math.abs(z - H / 2) < 1e-5)).toBe(true);
    // 덮개는 드럼 턱 안에 들어간다(드럼 안벽보다 크고 바깥벽보다 작다).
    cover.geometry.computeBoundingBox();
    const coverR = cover.geometry.boundingBox!.max.x;
    expect(coverR).toBeGreaterThan(R - wall);
    expect(coverR).toBeLessThan(R);
    expect(hitZ(drum, coverR - 0.05, 0)).toBeCloseTo(H / 2 - wall * 0.5, 5);
    // 창 아래에 태엽이 있다.
    mainspring.geometry.computeBoundingBox();
    expect(mainspring.geometry.boundingBox!.max.z).toBeLessThan(H / 2 - wall * 0.5);
    expect(mainspring.geometry.boundingBox!.max.z).toBeGreaterThan(H * 0.3);
  });

  it('래칫 휠: 톱니 24날, 이끝 반지름 0.55R, 두께 중심이 드럼 윗면 + 벽 × 0.4에 놓인다(클릭 계약)', () => {
    const { ratchet } = make();
    expect(ratchet.position.z).toBeCloseTo(H / 2 + wall * 0.4, 9);
    const pos = ratchet.geometry.getAttribute('position');
    let tip = 0;
    for (let i = 0; i < pos.count; i++) tip = Math.max(tip, Math.hypot(pos.getX(i), pos.getY(i)));
    expect(tip).toBeCloseTo(R * 0.55, 4);
    const tips = new Set<number>();
    for (let i = 0; i < pos.count; i++) {
      if (Math.hypot(pos.getX(i), pos.getY(i)) > tip - 1e-4) {
        tips.add(Math.round((Math.atan2(pos.getY(i), pos.getX(i)) / (Math.PI * 2)) * 24 * 100) / 100);
      }
    }
    expect(tips.size).toBe(24);
  });

  it('래칫 나사 2개: 자리는 래칫 윗면이고, 축부 구멍이 뚫려 있으며 머리 밑에는 래칫의 살이, 그 밑에는 아버 보스가 있다', () => {
    const { ratchet, arbor, ratchetScrews } = make();
    expect(ratchetScrews).toHaveLength(2);
    const dims = SCREW_SIZES.ratchet;
    ratchet.geometry.computeBoundingBox();
    const top = ratchet.geometry.boundingBox!.max.z;
    for (const s of ratchetScrews) {
      expect(s.z).toBeCloseTo(top, 9);
      // 가운데는 축부가 지나는 구멍이다.
      expect(hitZ(ratchet, s.x, s.y)).toBeNull();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const r = (dims.shankRadius + dims.headRadius) / 2 + 0.03;
        expect(hitZ(ratchet, s.x + r * Math.cos(a), s.y + r * Math.sin(a))).toBeCloseTo(top, 5);
      }
      // 나사 끝은 보스 속에서 끝난다: 보스 좌면이 래칫 밑면 높이에 있고 나사 길이보다 두껍다.
      const seat = hitZ(arbor, s.x, s.y)!;
      expect(seat).toBeCloseTo(ratchet.position.z - top, 5);
    }
  });

  it('아버: 몸통 반지름이 arborRadius이고 위 끝 피벗이 arborTop(보석 중심)을 지나며, 태엽을 거는 훅이 몸통 밖으로 솟는다', () => {
    const { arbor, arborRadius } = make();
    expect(arborRadius).toBeCloseTo(R * 0.16, 9);
    arbor.geometry.computeBoundingBox();
    const box = arbor.geometry.boundingBox!;
    const pivotR = arborRadius * 0.1;
    expect(box.max.z).toBeGreaterThan(5.9);
    expect(box.max.z).toBeLessThan(5.9 + pivotR);
    // 피벗은 가늘다: 어깨(보석 중심 − 2.6 × pivotR) 위로는 아버의 반지름이 pivotR이다.
    const pos = arbor.geometry.getAttribute('position');
    let atJewel = 0;
    let hook = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      if (pos.getZ(i) > 5.9 - pivotR * 2.5) atJewel = Math.max(atJewel, r);
      if (Math.abs(pos.getZ(i)) < H * 0.2) hook = Math.max(hook, r);
    }
    expect(atJewel).toBeCloseTo(pivotR, 4);
    expect(hook).toBeCloseTo(arborRadius + 0.2 * 0.95, 4);
  });
});

describe('태엽 — 두께 있는 리본 솔리드', () => {
  const R = 11;
  const H = 6;
  const innerR = R - R * 0.07;
  const make = (): ReturnType<typeof createBarrel> => createBarrel({
    outerRadius: R, height: H, stripThickness: 0.2, turns: 10, output: 'drum', material, springMaterial: material,
  });

  it('어느 감김 상태에서도 닫힌 솔리드이고 삼각형 감김 방향이 법선과 같다(양면 재질·법선 보정이 필요 없다)', () => {
    const { mainspring } = make();
    for (const level of [0, 0.25, 0.5, 0.75, 1]) {
      mainspring.setWindLevel(level);
      expect(solidDefects(mainspring.geometry), `감김 ${level}`).toBe('');
    }
  });

  it('안쪽 끝은 아버에, 바깥 끝은 드럼 안벽에 붙어 있고 코일은 아버와 안벽 사이를 벗어나지 않는다', () => {
    const { mainspring, arborRadius } = make();
    const pos = mainspring.geometry.getAttribute('position');
    for (const level of [0, 0.5, 1]) {
      mainspring.setWindLevel(level);
      let min = Infinity;
      let max = 0;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getY(i));
        min = Math.min(min, r);
        max = Math.max(max, r);
      }
      expect(min, `감김 ${level}`).toBeCloseTo(arborRadius, 4);
      expect(max, `감김 ${level}`).toBeCloseTo(innerR, 4);
      // 경계 구는 고정값이다 — 모든 점을 담아야 컬링·피킹이 어긋나지 않는다.
      const sphere = mainspring.geometry.boundingSphere!;
      for (let i = 0; i < pos.count; i += 7) {
        expect(new THREE.Vector3().fromBufferAttribute(pos, i).length()).toBeLessThanOrEqual(sphere.radius + 1e-5);
      }
    }
  });

  it('감으면 코일이 아버 쪽으로 모이고 풀면 벽 쪽으로 붙는다', () => {
    const { mainspring } = make();
    const pos = mainspring.geometry.getAttribute('position');
    const meanRadius = (): number => {
      let sum = 0;
      for (let i = 0; i < pos.count; i++) sum += Math.hypot(pos.getX(i), pos.getY(i));
      return sum / pos.count;
    };
    mainspring.setWindLevel(1);
    const wound = meanRadius();
    mainspring.setWindLevel(0);
    const unwound = meanRadius();
    expect(unwound).toBeGreaterThan(wound + 2);
    expect(mainspring.level).toBe(0);
  });
});

describe('차임 공', () => {
  afterEach(() => setPartDetail(1));

  for (const [detail, segments] of [[1, 120], [0.5, 60]] as const) {
    it(`와이어 5줄과 공 블록이 모두 닫힌 솔리드다 (품질 배율 ${detail}, 세그먼트 ${segments})`, () => {
      setPartDetail(detail);
      const { group, gongs } = createGongs(5, 33, material, segments);
      expect(gongs).toHaveLength(5);
      expect(group.children).toHaveLength(6);
      for (const mesh of group.children as THREE.Mesh[]) {
        expect(solidDefects(mesh.geometry)).toBe('');
        expect(mesh.userData.noStencilCap).toBeUndefined();
      }
    });
  }

  it('와이어는 원형 단면이다: 단면 둘레 분할이 8각 이상이고 반지름·원호 반지름이 예전과 같다', () => {
    const { gongs } = createGongs(5, 33, material, 120);
    const wireRadius = 33 * 0.008 + 0.06;
    gongs.forEach((mesh, i) => {
      const r = 33 - i * 33 * 0.035;
      const pos = mesh.geometry.getAttribute('position');
      let min = Infinity;
      let max = 0;
      let top = 0;
      for (let k = 0; k < pos.count; k++) {
        const d = Math.hypot(pos.getX(k), pos.getY(k));
        min = Math.min(min, d);
        max = Math.max(max, d);
        top = Math.max(top, pos.getZ(k));
      }
      expect(min).toBeCloseTo(r - wireRadius, 4);
      expect(max).toBeCloseTo(r + wireRadius, 4);
      expect(top).toBeGreaterThan(wireRadius * 0.9);
      // Q8d: 계단을 뒤집어 바깥 공일수록 높다(해머 팔이 안쪽의 낮은 공 위를 지나 제 공을 친다).
      expect(mesh.position.z).toBeCloseTo((4 - i) * 33 * 0.018, 9);
    });
    // 단면 고리 하나의 정점 수 = (전체 − 마개 2개의 중심·테) ÷ (세그먼트 + 1)
    const count = gongs[0].geometry.getAttribute('position').count;
    const radial = Math.round(count / (120 + 3) - 2 / (120 + 3));
    expect(radial).toBeGreaterThanOrEqual(8);
  });

  it('공 블록은 와이어 뿌리 전부를 물고, 나사 자리 2개는 바깥쪽 낮은 귀 윗면에 나란히 있다', () => {
    const { group, gongs, blockScrews, blockBottom } = createGongs(5, 33, material, 120);
    const block = group.children[5] as THREE.Mesh;
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(block);
    // 밑면이 blockBottom이다(조립이 이 면을 뒤 플레이트 안쪽 면에 앉힌다).
    expect(box.min.z).toBeCloseTo(blockBottom, 5);
    // 와이어 시작점(각도 GONG_START) 바로 다음이 블록 안에 있다.
    gongs.forEach((mesh, i) => {
      const r = 33 - i * 33 * 0.035;
      const root = new THREE.Vector3(r * Math.cos(GONG_START + 0.01), r * Math.sin(GONG_START + 0.01), mesh.position.z);
      const raycaster = new THREE.Raycaster(root.clone().setZ(50), new THREE.Vector3(0, 0, -1));
      const hits = raycaster.intersectObject(block);
      expect(hits.length, `공 ${i}`).toBeGreaterThan(0);
      expect(hits[0].point.z).toBeGreaterThan(root.z);
      expect(box.min.z).toBeLessThan(root.z);
    });
    expect(blockScrews).toHaveLength(2);
    const dims = SCREW_SIZES.gongBlock;
    // 안쪽은 해머의 팔이 지나는 길이라 나사가 모두 와이어 열 바깥에 있다.
    for (const s of blockScrews) expect(Math.hypot(s.x, s.y)).toBeGreaterThan(33 + dims.headRadius);
    expect(Math.hypot(blockScrews[0].x - blockScrews[1].x, blockScrews[0].y - blockScrews[1].y)).toBeGreaterThan(dims.headRadius * 2);
    for (const s of blockScrews) {
      // Q8d: 나사는 블록 꼭대기가 아니라 귀 윗면에 앉아, 축부(2.4)가 귀를 지나 밑면 밖(플레이트)으로 나온다.
      // 예전에는 꼭대기에 앉아 축부 끝이 블록 안에서 끝났다.
      expect(s.z).toBeLessThan(box.max.z);
      expect(dims.length).toBeGreaterThan(s.z - box.min.z + 0.5);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const origin = new THREE.Vector3(s.x + dims.headRadius * Math.cos(a), s.y + dims.headRadius * Math.sin(a), 50);
        const hit = new THREE.Raycaster(origin, new THREE.Vector3(0, 0, -1)).intersectObject(block)[0];
        expect(hit?.point.z).toBeCloseTo(s.z, 5);
      }
      // 나사 축부는 와이어를 건드리지 않는다.
      for (const mesh of gongs) {
        const origin = new THREE.Vector3(s.x, s.y, 50);
        expect(new THREE.Raycaster(origin, new THREE.Vector3(0, 0, -1)).intersectObject(mesh)).toHaveLength(0);
      }
    }
  });
});

describe('컬럼 휠', () => {
  afterEach(() => setPartDetail(1));
  const R = 3.5;
  const BORE = 0.6;

  for (const detail of [1, 0.5]) {
    it(`래칫 밑동과 기둥이 한 몸인 닫힌 솔리드다 (품질 배율 ${detail})`, () => {
      setPartDetail(detail);
      for (const bore of [0, BORE]) {
        const wheel = createColumnWheel(R, 6, material, bore);
        expect(wheel.children).toHaveLength(1);
        expect(solidDefects((wheel.children[0] as THREE.Mesh).geometry), `보어 ${bore}`).toBe('');
      }
    });
  }

  it('밑동은 래칫 톱니 12날(기둥 수의 두 배)이고 이끝 반지름이 radius다', () => {
    const mesh = createColumnWheel(R, 6, material, BORE).children[0] as THREE.Mesh;
    const pos = mesh.geometry.getAttribute('position');
    const tips = new Set<number>();
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      expect(r).toBeLessThanOrEqual(R + 1e-5);
      if (r > R - 1e-4) tips.add(Math.round((Math.atan2(pos.getY(i), pos.getX(i)) / (Math.PI * 2)) * 12 * 100) / 100);
    }
    expect(tips.size).toBe(12);
  });

  it('기둥 6개가 밑동 위로 0.55r까지 솟고, 기둥 사이는 밑동 윗면(0.16r)까지 비어 있다', () => {
    const mesh = createColumnWheel(R, 6, material, BORE).children[0] as THREE.Mesh;
    const probe = R * 0.62;
    for (let i = 0; i < 6; i++) {
      const on = (i / 6) * Math.PI * 2;
      const off = ((i + 0.5) / 6) * Math.PI * 2;
      expect(hitZ(mesh, probe * Math.cos(on), probe * Math.sin(on))).toBeCloseTo(R * 0.55, 5);
      expect(hitZ(mesh, probe * Math.cos(off), probe * Math.sin(off))).toBeCloseTo(R * 0.16, 5);
    }
    // 레버 부리가 닿는 기둥 바깥면은 0.73r이다(크로노그래프 모듈의 COLUMN_BEAK_R 2.6 바로 안쪽).
    expect(hitZ(mesh, R * 0.73 - 0.08, 0)).toBeCloseTo(R * 0.55, 5);
    expect(hitZ(mesh, R * 0.73 + 0.02, 0)).toBeCloseTo(R * 0.16, 5);
  });

  it('아버 자리는 위에서만 파이고 바닥이 남으며, 바닥 가운데는 숄더 나사 축부 구멍으로 뚫려 있다', () => {
    const mesh = createColumnWheel(R, 6, material, BORE).children[0] as THREE.Mesh;
    expect(mesh.geometry.userData.boreRadius).toBe(BORE);
    expect(hitZ(mesh, 0, 0)).toBeNull();
    const mid = (PIVOT_HOLE_RADIUS + BORE) / 2;
    expect(hitZ(mesh, mid, 0)).toBeCloseTo(columnWheelSeatFloor(R), 5);
    expect(hitZ(mesh, mid, 0, false)).toBeCloseTo(0, 5);
    expect(columnWheelSeatFloor(R)).toBeGreaterThan(0.2);
    expect(columnWheelSeatFloor(R)).toBeLessThan(R * 0.16);
  });
});

describe('무브먼트에 조립된 배럴·타종부·컬럼 휠', () => {
  afterEach(() => setPartDetail(1));

  for (const detail of [1, 0.5]) {
    it(`배럴 4개·해머 6개·공·컬럼 휠 3개의 메시가 전부 닫힌 솔리드다 (품질 배율 ${detail})`, () => {
      const movement = createMovement(createMaterials(), { partDetail: detail, gongSegments: detail === 1 ? 120 : 60 });
      const ids = [
        'barrelA', 'barrelB', 'strikingBarrel', 'alarmBarrel', 'gongs', ...[0, 1, 2, 3, 4].map((i) => `hammer${i}`),
        'alarmGong', 'alarmHammer', 'columnWheel0', 'columnWheel1', 'columnWheel2',
      ];
      const batchMeshes = new Set<THREE.Object3D>(movement.hardware.batches.map((b) => b.mesh));
      const offenders: string[] = [];
      let checked = 0;
      for (const id of ids) {
        movement.parts.find((p) => p.id === id)!.object.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh || batchMeshes.has(mesh)) return;
          checked += 1;
          const defects = solidDefects(mesh.geometry);
          if (defects) offenders.push(`${id}: ${defects}`);
        });
      }
      expect(offenders).toEqual([]);
      // 해머는 몸과, 핀 드럼·캠이 드는 꼬리들이다. 알람 전용 공은 와이어와 블록, 그 해머는 몸·꼬리·뒤꿈치다.
      expect(checked).toBe(4 * 5 + (2 + 5 + 3 + 4 + 3) + 6 + (2 + 3) + 3);
    });
  }

  it('아버로 힘을 내는 배럴의 굵은 저널은 대기어의 아버에 맞닿아 이어진다', () => {
    const movement = createMovement(createMaterials());
    movement.group.updateMatrixWorld(true);
    const m = new THREE.Matrix4();
    for (const [barrel, wheel, id] of [
      [movement.strikingBarrel, 'sonnerieBarrelWheel', '타격'], [movement.alarmBarrel, 'alarmBarrelWheel', '알람'],
    ] as const) {
      const arbor = movement.hardware.items.find((item) => item.kind === 'arbor' && item.owner.id === wheel)!;
      arbor.mesh.getMatrixAt(arbor.index, m);
      const box = arbor.mesh.geometry.clone().applyMatrix4(m.premultiply(arbor.mesh.matrixWorld));
      box.computeBoundingBox();
      const { min, max } = box.boundingBox!;
      expect(new THREE.Box3().setFromObject(barrel.arbor).max.z, id).toBeCloseTo(min.z, 5);
      expect((min.x + max.x) / 2, id).toBeCloseTo(barrel.group.position.x, 5);
      expect((min.y + max.y) / 2, id).toBeCloseTo(barrel.group.position.y, 5);
    }
  });

  it('배럴 아버의 위 끝 피벗은 그 배럴의 보석 속에서 끝난다', () => {
    const movement = createMovement(createMaterials());
    movement.group.updateMatrixWorld(true);
    const ids = ['barrelA', 'barrelB'];
    const m = new THREE.Matrix4();
    movement.movementBarrels.forEach((barrel, i) => {
      // Q8h: 무브먼트 배럴은 아래 끝에도 보석(크로노그래프 브릿지)이 있으니 위쪽 브릿지의 것을 고른다.
      const jewel = movement.hardware.items.find((item) => item.kind === 'jewel' && item.owner.id === ids[i] && item.mount.id !== 'chronoBridge')!;
      jewel.mesh.getMatrixAt(jewel.index, m);
      const center = new THREE.Vector3().setFromMatrixPosition(m.premultiply(jewel.mesh.matrixWorld));
      const box = new THREE.Box3().setFromObject(barrel.arbor);
      const halfThickness = (jewel.diameter / 2) * 0.2;
      expect(box.max.z, ids[i]).toBeGreaterThan(center.z);
      expect(box.max.z, ids[i]).toBeLessThanOrEqual(center.z + halfThickness + 1e-6);
      expect(Math.hypot(center.x - barrel.group.position.x, center.y - barrel.group.position.y)).toBeLessThan(1e-6);
    });
  });

  it('래칫 나사는 래칫 휠에 붙은 로컬 세트에 들어 있어 래칫과 함께 돈다', () => {
    const movement = createMovement(createMaterials());
    const screws = movement.hardware.items.filter((item) => item.screwSize === 'ratchet');
    // 배럴 넷의 래칫에 둘씩, 타격·알람 배럴의 래칫 위 감기 휠에 둘씩.
    expect(screws).toHaveLength(12);
    const ratchets = new Set<THREE.Object3D>([
      ...[...movement.movementBarrels, movement.strikingBarrel, movement.alarmBarrel].map((b) => b.ratchet),
      ...['strikingRatchetWheel', 'alarmRatchetWheel'].map((id) => movement.parts.find((p) => p.id === id)!.object),
    ]);
    for (const item of screws) {
      let under = false;
      for (let a: THREE.Object3D | null = item.mesh; a; a = a.parent) if (ratchets.has(a)) under = true;
      expect(under).toBe(true);
    }
  });
});
