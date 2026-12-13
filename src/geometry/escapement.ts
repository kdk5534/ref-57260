// 스위스 레버 탈진기(이스케이프 휠 + 팔레트 포크 + 밸런스 휠 + 헤어스프링) 지오메트리와 진동 애니메이션
import * as THREE from 'three';

export interface EscapementMaterials {
  /** 밸런스 스태프·롤러·가드핀. */
  pinion: THREE.Material;
  /** 밸런스 림·스포크·타이밍 스크류. */
  polishedGold: THREE.Material;
  /** 헤어스프링. */
  bluedSteel: THREE.Material;
  /** 임펄스 주얼. */
  ruby: THREE.Material;
  /** 이스케이프 휠·팔레트 포크 몸체. */
  silicon: THREE.Material;
  /** 팔레트석(진입·탈출). */
  diamond: THREE.Material;
}

export interface EscapementHandle {
  group: THREE.Group;
  escapeWheel: THREE.Mesh;
  palletFork: THREE.Group;
  balance: THREE.Group;
  hairspring: THREE.Mesh;
  /** 진동수(Hz)에 맞춰 밸런스/포크/이스케이프 휠을 구동. running=false면 정지 */
  update(timeSeconds: number, running: boolean): void;
}

const BEAT_HZ = 2.5; // 18,000vph = 2.5Hz
const ESCAPE_TEETH = 15;

/** 이스케이프 휠: 갈고리형(클럽) 이빨 15개 */
function createEscapeWheelGeometry(radius: number, thickness: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const rIn = radius * 0.62;
  for (let i = 0; i < ESCAPE_TEETH; i++) {
    const a = (i / ESCAPE_TEETH) * Math.PI * 2;
    const aTip = a + 0.06;
    const aBack = a + (0.55 / ESCAPE_TEETH) * Math.PI * 2;
    const aNext = ((i + 1) / ESCAPE_TEETH) * Math.PI * 2;
    if (i === 0) shape.moveTo(rIn * Math.cos(a), rIn * Math.sin(a));
    else shape.lineTo(rIn * Math.cos(a), rIn * Math.sin(a));
    // 갈고리 이빨: 뿌리 → 끝(약간 기울어짐) → 짧은 임펄스면 → 뿌리 원으로 복귀
    shape.lineTo(radius * Math.cos(aTip), radius * Math.sin(aTip));
    shape.lineTo(radius * 0.94 * Math.cos(aBack), radius * 0.94 * Math.sin(aBack));
    shape.lineTo(rIn * Math.cos(aNext), rIn * Math.sin(aNext));
  }
  shape.closePath();
  // 스포크 컷아웃 4개
  const hub = radius * 0.16;
  const rimIn = rIn * 0.85;
  for (let s = 0; s < 4; s++) {
    const a0 = (s / 4) * Math.PI * 2 + 0.22;
    const a1 = ((s + 1) / 4) * Math.PI * 2 - 0.22;
    const hole = new THREE.Path();
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const a2 = a0 + ((a1 - a0) * i) / steps;
      const x = hub * 1.6 * Math.cos(a2);
      const y = hub * 1.6 * Math.sin(a2);
      if (i === 0) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const a2 = a0 + ((a1 - a0) * i) / steps;
      hole.lineTo(rimIn * Math.cos(a2), rimIn * Math.sin(a2));
    }
    hole.closePath();
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 4 });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/** 팔레트 포크: 실리콘 레버 몸체 + 다이아몬드 팔레트 2개 + 가드핀 */
function createPalletFork(scale: number, mats: EscapementMaterials): THREE.Group {
  const g = new THREE.Group();
  const bodyShape = new THREE.Shape();
  const L = 2.2 * scale; // 피벗에서 포크 끝까지
  const W = 0.28 * scale;
  // 닻(anchor) 모양: 피벗 아래 두 팔 + 위로 긴 레버 + 포크 뿔
  bodyShape.moveTo(-1.1 * scale, -0.9 * scale);
  bodyShape.lineTo(-0.25 * scale, -0.15 * scale);
  bodyShape.lineTo(-W / 2, 0);
  bodyShape.lineTo(-W / 2, L * 0.82);
  bodyShape.lineTo(-W * 1.1, L);
  bodyShape.lineTo(-W * 0.4, L * 0.94);
  bodyShape.lineTo(0, L * 0.9);
  bodyShape.lineTo(W * 0.4, L * 0.94);
  bodyShape.lineTo(W * 1.1, L);
  bodyShape.lineTo(W / 2, L * 0.82);
  bodyShape.lineTo(W / 2, 0);
  bodyShape.lineTo(0.25 * scale, -0.15 * scale);
  bodyShape.lineTo(1.1 * scale, -0.9 * scale);
  bodyShape.lineTo(0.85 * scale, -1.05 * scale);
  bodyShape.lineTo(0.18 * scale, -0.5 * scale);
  bodyShape.lineTo(-0.18 * scale, -0.5 * scale);
  bodyShape.lineTo(-0.85 * scale, -1.05 * scale);
  bodyShape.closePath();
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bodyShape, { depth: 0.16 * scale, bevelEnabled: false }),
    mats.silicon,
  );
  body.position.z = -0.08 * scale;

  // 다이아몬드 팔레트 스톤 2개 (진입/탈출)
  const stoneGeo = new THREE.BoxGeometry(0.22 * scale, 0.5 * scale, 0.2 * scale);
  const stoneL = new THREE.Mesh(stoneGeo, mats.diamond);
  stoneL.position.set(-0.95 * scale, -1.05 * scale, 0);
  stoneL.rotation.z = 0.5;
  const stoneR = new THREE.Mesh(stoneGeo, mats.diamond);
  stoneR.position.set(0.95 * scale, -1.05 * scale, 0);
  stoneR.rotation.z = -0.5;

  // 가드핀
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * scale, 0.03 * scale, 0.5 * scale, 8), mats.pinion);
  pin.position.set(0, L * 0.96, 0);

  g.add(body, stoneL, stoneR, pin);
  return g;
}

/** 밸런스 휠: 림 + 스포크 2개 + 타이밍 스크류 */
function createBalanceWheel(radius: number, mats: EscapementMaterials): THREE.Group {
  const g = new THREE.Group();
  const rimTube = radius * 0.1;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, rimTube, 12, 48), mats.polishedGold);
  const spokeGeo = new THREE.BoxGeometry(radius * 2, rimTube * 1.2, rimTube * 0.8);
  const spoke = new THREE.Mesh(spokeGeo, mats.polishedGold);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.06, radius * 0.06, radius * 1.0, 12), mats.pinion);
  staff.rotation.x = Math.PI / 2;
  // 타이밍 스크류 8개 (림 바깥 반경 방향)
  const screwGeo = new THREE.CylinderGeometry(rimTube * 0.55, rimTube * 0.55, rimTube * 1.6, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const s = new THREE.Mesh(screwGeo, mats.polishedGold);
    s.position.set((radius + rimTube * 0.9) * Math.cos(a), (radius + rimTube * 0.9) * Math.sin(a), 0);
    s.rotation.z = a + Math.PI / 2;
    g.add(s);
  }
  // 롤러 + 임펄스 주얼
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, radius * 0.12, 16), mats.pinion);
  roller.rotation.x = Math.PI / 2;
  roller.position.z = -radius * 0.28;
  const impulse = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.06, radius * 0.14, radius * 0.12), mats.ruby);
  impulse.position.set(0, -radius * 0.2, -radius * 0.28);
  g.add(rim, spoke, staff, roller, impulse);
  return g;
}

/**
 * 헤어스프링. spherical=true면 구면 나선(Ref. 57260의 구면 밸런스 스프링),
 * false면 평면 아르키메데스 나선.
 */
export function createHairspringGeometry(radius: number, spherical: boolean, tubeSegments = 220): THREE.TubeGeometry {
  const turns = spherical ? 5 : 7;
  class SpiralCurve extends THREE.Curve<THREE.Vector3> {
    constructor() {
      super();
    }
    override getPoint(t: number): THREE.Vector3 {
      const theta = t * turns * Math.PI * 2;
      if (spherical) {
        // 구면 나선: 극각이 위(0.25π)에서 적도(0.5π)로 내려오며 감김
        const phi = THREE.MathUtils.lerp(Math.PI * 0.18, Math.PI * 0.52, t);
        const R = radius;
        return new THREE.Vector3(
          R * Math.sin(phi) * Math.cos(theta),
          R * Math.sin(phi) * Math.sin(theta),
          R * Math.cos(phi),
        );
      }
      const r = THREE.MathUtils.lerp(radius * 0.18, radius, t);
      return new THREE.Vector3(r * Math.cos(theta), r * Math.sin(theta), 0);
    }
  }
  return new THREE.TubeGeometry(new SpiralCurve(), tubeSegments, radius * 0.016, 6, false);
}

export interface EscapementParams {
  /** 밸런스 휠 반지름, mm */
  balanceRadius: number;
  /** 구면 헤어스프링 사용 여부 */
  sphericalHairspring?: boolean;
  /** 헤어스프링 TubeGeometry 세그먼트 수 (품질 프리셋용, 기본 220). */
  hairspringSegments?: number;
  materials: EscapementMaterials;
}

/**
 * 탈진기 조립체. 좌표계: XY 평면에 부품이 놓이고 +Z가 관찰 방향.
 * 밸런스가 원점, 이스케이프 휠은 -Y 방향 아래에 배치.
 */
export function createEscapement(params: EscapementParams): EscapementHandle {
  const { materials: mats } = params;
  const R = params.balanceRadius;
  const group = new THREE.Group();

  const balance = createBalanceWheel(R, mats);
  const hairspring = new THREE.Mesh(
    createHairspringGeometry(R * 0.8, params.sphericalHairspring ?? true, params.hairspringSegments ?? 220),
    mats.bluedSteel,
  );
  // 열린 튜브(closed=false)라 단면 스텐실 캡 대상에서 제외한다.
  hairspring.userData.noStencilCap = true;
  hairspring.position.z = R * 0.25;
  const balanceAssembly = new THREE.Group();
  balanceAssembly.add(balance, hairspring);

  const forkScale = R * 0.42;
  const palletFork = createPalletFork(forkScale, mats);
  palletFork.position.set(0, -R * 1.75, 0);

  const escapeR = R * 0.62;
  const escapeWheel = new THREE.Mesh(createEscapeWheelGeometry(escapeR, R * 0.08), mats.silicon);
  escapeWheel.position.set(0, -R * 1.75 - forkScale * 1.5 - escapeR * 0.85, 0);

  group.add(balanceAssembly, palletFork, escapeWheel);

  const toothStep = (Math.PI * 2) / ESCAPE_TEETH / 2; // 비트당 반 피치 전진

  return {
    group,
    escapeWheel,
    palletFork,
    balance: balanceAssembly,
    hairspring,
    update(timeSeconds: number, running: boolean) {
      if (!running) return;
      const phase = timeSeconds * BEAT_HZ * Math.PI * 2;
      // 밸런스: ±220° 진폭 진동
      const amp = THREE.MathUtils.degToRad(220);
      balanceAssembly.rotation.z = amp * Math.sin(phase);
      // 헤어스프링 호흡: 반경 방향 수축/팽창
      const breathe = 1 + 0.05 * Math.sin(phase);
      hairspring.scale.set(breathe, breathe, 1);
      // 팔레트 포크: 비트마다 좌우 토글 (탄젠트 급전환으로 스냅 느낌)
      const beat = timeSeconds * BEAT_HZ * 2;
      const forkDir = Math.tanh(Math.sin(beat * Math.PI) * 6);
      palletFork.rotation.z = THREE.MathUtils.degToRad(9) * forkDir;
      // 이스케이프 휠: 비트당 반 피치씩 스텝 전진 (임펄스 구간에 빠르게 이동)
      const beatIndex = Math.floor(beat);
      const beatFrac = beat - beatIndex;
      const impulse = THREE.MathUtils.smoothstep(beatFrac, 0.05, 0.25);
      escapeWheel.rotation.z = -(beatIndex + impulse) * toothStep;
    },
  };
}
