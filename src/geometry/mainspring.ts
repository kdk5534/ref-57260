// 감김 정도(windLevel)에 따라 형태가 변하는 파라메트릭 태엽(메인스프링) 지오메트리
import * as THREE from 'three';

export interface MainspringParams {
  /** 아버(중심축) 반지름, mm */
  arborRadius: number;
  /** 배럴 내벽 반지름, mm */
  barrelInnerRadius: number;
  /** 스프링 판 두께, mm */
  stripThickness: number;
  /** 스프링 판 높이(배럴 축 방향), mm */
  stripHeight: number;
  /** 감긴 바퀴 수 */
  coils: number;
  /** 한 바퀴당 샘플 수 (기본 48) */
  samplesPerTurn?: number;
}

/**
 * 태엽 지오메트리. setWindLevel(0~1)로 감김 상태를 실시간 변형한다.
 * 1 = 완전히 감김(코일이 아버에 밀착), 0 = 완전히 풀림(코일이 배럴 벽에 밀착).
 * 배럴 축은 +Z, 중심은 원점.
 */
export class MainspringGeometry {
  readonly geometry: THREE.BufferGeometry;
  private readonly params: Required<MainspringParams>;
  private readonly sampleCount: number;
  private windLevel = 1;

  constructor(params: MainspringParams) {
    this.params = { samplesPerTurn: 48, ...params };
    this.sampleCount = Math.floor(this.params.coils * this.params.samplesPerTurn) + 1;
    this.geometry = new THREE.BufferGeometry();

    // 4개 면(외측/내측/상면/하면) × 샘플당 2정점
    const vertsPerFace = this.sampleCount * 2;
    const positions = new Float32Array(vertsPerFace * 4 * 3);
    const normals = new Float32Array(vertsPerFace * 4 * 3);
    const indices: number[] = [];
    for (let f = 0; f < 4; f++) {
      const base = f * vertsPerFace;
      for (let j = 0; j < this.sampleCount - 1; j++) {
        const a = base + j * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    this.geometry.setIndex(indices);
    this.setWindLevel(1);
  }

  /** 현재 감김 수준 [0,1] */
  get level(): number {
    return this.windLevel;
  }

  /** 코일 반지름 분포: 감김/풀림 두 상태의 팩킹 위치를 보간 */
  private radiusAt(u: number, w: number): number {
    const p = this.params;
    const spacing = p.stripThickness * 1.35; // 코일 간 최소 간격
    const gap = p.stripThickness;
    const wound = p.arborRadius + gap + u * spacing;
    const unwound = p.barrelInnerRadius - gap - (p.coils - u) * spacing;
    return THREE.MathUtils.lerp(unwound, wound, w);
  }

  setWindLevel(w: number): void {
    this.windLevel = THREE.MathUtils.clamp(w, 0, 1);
    const p = this.params;
    const pos = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const nor = this.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const n = this.sampleCount;
    const halfT = p.stripThickness / 2;
    const halfH = p.stripHeight / 2;
    const vertsPerFace = n * 2;

    for (let j = 0; j < n; j++) {
      const u = (j / (n - 1)) * p.coils; // 바퀴 단위 파라미터
      const theta = u * Math.PI * 2;
      const r = this.radiusAt(u, this.windLevel);
      const cx = Math.cos(theta);
      const cy = Math.sin(theta);
      const px = r * cx;
      const py = r * cy;

      // 면 0: 외측 (법선 +radial), 면 1: 내측 (-radial), 면 2: 상면 (+Z), 면 3: 하면 (-Z)
      const setV = (face: number, k: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
        const idx = face * vertsPerFace + j * 2 + k;
        pos.setXYZ(idx, x, y, z);
        nor.setXYZ(idx, nx, ny, nz);
      };
      const ox = px + cx * halfT;
      const oy = py + cy * halfT;
      const ix = px - cx * halfT;
      const iy = py - cy * halfT;
      setV(0, 0, ox, oy, -halfH, cx, cy, 0);
      setV(0, 1, ox, oy, +halfH, cx, cy, 0);
      setV(1, 0, ix, iy, +halfH, -cx, -cy, 0);
      setV(1, 1, ix, iy, -halfH, -cx, -cy, 0);
      setV(2, 0, ox, oy, +halfH, 0, 0, 1);
      setV(2, 1, ix, iy, +halfH, 0, 0, 1);
      setV(3, 0, ix, iy, -halfH, 0, 0, -1);
      setV(3, 1, ox, oy, -halfH, 0, 0, -1);
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }
}

export interface BarrelAssembly {
  group: THREE.Group;
  mainspring: MainspringGeometry;
  /** 배럴 드럼(외벽) — 투명도 조절 대상 */
  drum: THREE.Mesh;
  /** 래칫 휠 (감을 때 회전 연출용) */
  ratchet: THREE.Mesh;
  arbor: THREE.Mesh;
}

export interface BarrelParams {
  outerRadius: number;
  height: number;
  wallThickness?: number;
  coils?: number;
  material: THREE.Material;
  springMaterial: THREE.Material;
  /** 드럼용 반투명 재질 (내부 태엽 관찰용) */
  drumMaterial: THREE.Material;
  /** 배럴 아버 재질 (기본: material). */
  arborMaterial?: THREE.Material;
  /** 래칫 휠 재질 (기본: material). */
  ratchetMaterial?: THREE.Material;
}

/** 태엽이 든 배럴(드럼+아버+래칫 휠) 조립체 생성 */
export function createBarrel(params: BarrelParams): BarrelAssembly {
  const group = new THREE.Group();
  const wall = params.wallThickness ?? params.outerRadius * 0.07;
  const innerR = params.outerRadius - wall;
  const arborR = params.outerRadius * 0.16;

  // 드럼: 측벽 + 바닥판 (윗면은 열어 태엽 노출)
  const drumGeo = new THREE.CylinderGeometry(
    params.outerRadius, params.outerRadius, params.height, 64, 1, true,
  );
  drumGeo.rotateX(Math.PI / 2);
  const drum = new THREE.Mesh(drumGeo, params.drumMaterial);
  const bottomGeo = new THREE.CylinderGeometry(params.outerRadius, params.outerRadius, wall * 0.6, 64);
  bottomGeo.rotateX(Math.PI / 2);
  const bottom = new THREE.Mesh(bottomGeo, params.material);
  bottom.position.z = -params.height / 2 - wall * 0.3;

  const mainspring = new MainspringGeometry({
    arborRadius: arborR,
    barrelInnerRadius: innerR,
    stripThickness: Math.max(params.outerRadius * 0.018, 0.15),
    stripHeight: params.height * 0.8,
    coils: params.coils ?? 11,
  });
  const springMesh = new THREE.Mesh(mainspring.geometry, params.springMaterial);
  // 양 끝이 열린 스트립이라 단면 스텐실 캡 대상에서 제외한다.
  springMesh.userData.noStencilCap = true;

  const arborGeo = new THREE.CylinderGeometry(arborR, arborR, params.height * 1.5, 24);
  arborGeo.rotateX(Math.PI / 2);
  const arbor = new THREE.Mesh(arborGeo, params.arborMaterial ?? params.material);

  // 래칫 휠: 톱니형 원판 (드럼 위)
  const ratchetShape = new THREE.Shape();
  const rr = params.outerRadius * 0.55;
  const teeth = 24;
  for (let i = 0; i <= teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.7) / teeth) * Math.PI * 2;
    const x0 = rr * Math.cos(a0);
    const y0 = rr * Math.sin(a0);
    if (i === 0) ratchetShape.moveTo(x0, y0);
    else ratchetShape.lineTo(x0, y0);
    ratchetShape.lineTo(rr * 0.88 * Math.cos(a1), rr * 0.88 * Math.sin(a1));
  }
  ratchetShape.closePath();
  const ratchetHole = new THREE.Path();
  ratchetHole.absarc(0, 0, arborR * 0.8, 0, Math.PI * 2, true);
  ratchetShape.holes.push(ratchetHole);
  const ratchetGeo = new THREE.ExtrudeGeometry(ratchetShape, { depth: params.height * 0.12, bevelEnabled: false });
  const ratchet = new THREE.Mesh(ratchetGeo, params.ratchetMaterial ?? params.material);
  ratchet.position.z = params.height / 2 + wall * 0.4;

  group.add(drum, bottom, springMesh, arbor, ratchet);
  return { group, mainspring, drum, ratchet, arbor };
}
