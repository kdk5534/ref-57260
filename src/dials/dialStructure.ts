// 앞·뒤 다이얼의 실물 구조(판·챕터 링·아플리케·표시 디스크·바늘 31개)를 노드에서도 세우고 PartEntry로 등록하는 모듈
import * as THREE from 'three';
import type { WatchMaterials } from '../scene/materials';
import type { PartEntry } from '../movement/assembly';
import { createHandGeometry } from '../geometry/hands';
import {
  createDialPlateGeometry, createChapterRingGeometry, createWorldDiscGeometry, createStarDiscGeometry, createDisplayDiscGeometry,
  createSunArmGeometry, createSunBeadGeometry, createRomanGlyphGeometry, remapPlanarUV, romanGlyphPlacements, windowLoop, type RomanGlyph,
} from '../geometry/dialParts';
import { DISPLAY_DISCS, packDiscAtlas, type DiscAtlas, type DisplayDisc } from './displayDiscs';
import {
  DIAL_LAYOUTS, DIAL_Z, DISC_SEAT, FRONT_POCKETS, SUBDIAL_DEPTH, DIAL_TOP, computeHandStacks, handPipe,
  type DialSide, type HandSpec, type HandStack, type LivePrintRegion,
} from './dialLayout';

/** 라이브 인쇄(값 글자) 아틀라스 한 칸: 다이얼의 영역과 아틀라스 안 자리(mm). */
export interface LiveCell {
  region: LivePrintRegion;
  /** 아틀라스 안 왼쪽 위 모서리(mm, 아래로 +). */
  ax: number; ay: number;
}

export interface LiveAtlas {
  /** 아틀라스 전체 크기(mm). 화가(painter)가 mm당 픽셀 수를 곱해 캔버스 크기를 정한다. */
  width: number; height: number;
  cells: LiveCell[];
}

export interface DialHandRef {
  spec: HandSpec;
  stack: HandStack;
  /** PartEntry 객체 — 피벗 자리(x, y, 블레이드 밑면 z)에 놓인다. */
  pivot: THREE.Group;
  /** 고정 틀 회전(frameDeg)을 담은 그룹. */
  frame: THREE.Group;
  /** 기구 각도로 rotation.z를 받는 바늘 메시. */
  mesh: THREE.Mesh;
  /** 피벗에서 가장 먼 블레이드 점까지 거리(mm). */
  reach: number;
}

export interface DialDiscRef { spec: DisplayDisc; mesh: THREE.Mesh }

export interface DialStructure {
  side: DialSide;
  /** 씬에 놓는 바깥 그룹(z = ±DIAL_Z, 뒷면은 Y축 180° 회전). 다이얼 투명도 페이더가 이 그룹을 흐린다. */
  group: THREE.Group;
  /** 다이얼 로컬 틀(앞에서 본 것처럼 그린 좌표). */
  root: THREE.Group;
  plate: THREE.Mesh;
  /** 판·챕터 링이 함께 쓰는 정적 인쇄 재질(다이얼 템플릿 클론, 맵은 브라우저에서 단다). */
  printMaterial: THREE.MeshStandardMaterial;
  /** 값 글자 데칼(판의 자식, 시각 보조물). 값 글자가 있는 면에만 있다. */
  live?: { decal: THREE.Mesh; material: THREE.MeshStandardMaterial; atlas: LiveAtlas };
  hands: Record<string, DialHandRef>;
  /** 판 밑면 자리에 앉아 창으로 값을 보이는 디스크들. 인쇄는 캔버스 한 장(discAtlas)을 나눠 쓴다. */
  discs: Record<string, DialDiscRef>;
  discAtlas: DiscAtlas;
  discMaterial: THREE.MeshStandardMaterial;
  worldDisc?: THREE.Mesh;
  worldDiscMaterial?: THREE.MeshStandardMaterial;
  starDisc?: THREE.Mesh;
  starDiscMaterial?: THREE.MeshStandardMaterial;
  /** 별자리 디스크 앞의 태양 바늘과, 바늘의 홈과 황도 홈이 만나는 자리에 서는 태양 구슬. */
  sunArm?: THREE.Mesh;
  sunMarker?: THREE.Mesh;
  /** 스텐실 캡·저품질 양면 폴백에 더해야 하는 다이얼 전용 재질(팔레트 밖 클론). */
  capMaterials: THREE.Material[];
  parts: PartEntry[];
}

/** 데칼이 바닥 면에서 뜨는 높이(mm). */
const DECAL_LIFT = 0.004;
const ATLAS_WIDTH = 28;
const ATLAS_PAD = 0.4;

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** 다이얼 템플릿 재질을 클론하고 클리핑 배열을 원본 참조로 다시 잇는다(Material.clone은 깊은 복사한다). */
function cloneMaterial<T extends THREE.Material>(src: T): T {
  const m = src.clone() as T;
  m.clippingPlanes = src.clippingPlanes;
  return m;
}

/** 라이브 영역들을 선반식으로 아틀라스에 배치한다. */
export function packLiveAtlas(regions: readonly LivePrintRegion[]): LiveAtlas {
  const cells: LiveCell[] = [];
  let x = ATLAS_PAD;
  let y = ATLAS_PAD;
  let row = 0;
  for (const r of regions) {
    if (x + r.w + ATLAS_PAD > ATLAS_WIDTH) {
      x = ATLAS_PAD;
      y += row + ATLAS_PAD;
      row = 0;
    }
    cells.push({ region: r, ax: x, ay: y });
    x += r.w + ATLAS_PAD;
    row = Math.max(row, r.h);
  }
  return { width: ATLAS_WIDTH, height: y + row + ATLAS_PAD, cells };
}

/** 라이브 영역마다 판 면 위에 얇게 뜬 평면(창은 창 윤곽, 나머지는 사각형)을 만들고 UV를 아틀라스 칸에 맞춘다. */
function createLiveDecalGeometry(side: DialSide, atlas: LiveAtlas): THREE.BufferGeometry {
  const layout = DIAL_LAYOUTS[side];
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const cell of atlas.cells) {
    const r = cell.region;
    const win = r.window ? layout.windows.find((w) => w.key === r.window) : undefined;
    const loop = win ? windowLoop(win) : [
      new THREE.Vector2(r.x - r.w / 2, r.y - r.h / 2), new THREE.Vector2(r.x + r.w / 2, r.y - r.h / 2),
      new THREE.Vector2(r.x + r.w / 2, r.y + r.h / 2), new THREE.Vector2(r.x - r.w / 2, r.y + r.h / 2),
    ];
    const base = pos.length / 3;
    for (const p of loop) {
      pos.push(p.x, p.y, r.z + DECAL_LIFT);
      const cx = cell.ax + (p.x - (r.x - r.w / 2));
      const cy = cell.ay + ((r.y + r.h / 2) - p.y);
      uv.push(cx / atlas.width, 1 - cy / atlas.height);
    }
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(loop, [])) {
      const a = loop[i];
      const b = loop[j];
      const c = loop[k];
      const ccw = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
      if (ccw) index.push(base + i, base + j, base + k);
      else index.push(base + i, base + k, base + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function buildDial(side: DialSide, mats: WatchMaterials): DialStructure {
  const layout = DIAL_LAYOUTS[side];
  const group = new THREE.Group();
  group.name = side === 'front' ? 'frontDial' : 'backDial';
  group.position.z = side === 'front' ? DIAL_Z : -DIAL_Z;
  // 뒷면은 앞에서 본 것처럼 그린 좌표를 Y축으로 뒤집어 놓는다(보는 사람 오른쪽 = 로컬 +X).
  if (side === 'back') group.rotation.y = Math.PI;
  const root = new THREE.Group();
  group.add(root);
  const parts: PartEntry[] = [];
  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string, ez: number, groupId: PartEntry['groupId'],
  ): void => {
    object.name = id;
    // 분해 오프셋은 다이얼 로컬 +Z(바깥쪽) — 뒷면은 틀이 뒤집혀 있어 월드에서도 바깥(−Z)으로 벌어진다.
    // 완전 분해 때 무브먼트 앞뒤 부품은 |z| 46.5까지, 베젤은 71.6부터 오므로 다이얼 층은 그 사이(|z| 47~65)에 놓는다.
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(0, 0, ez), groupId });
  };
  const capMaterials: THREE.Material[] = [];

  // ── 판 ──
  const printMaterial = cloneMaterial(mats.dial) as unknown as THREE.MeshStandardMaterial;
  capMaterials.push(printMaterial);
  const plate = new THREE.Mesh(createDialPlateGeometry(layout), printMaterial);
  root.add(plate);
  add(
    `${side}DialPlate`, plate,
    side === 'front' ? '앞 다이얼 판' : '뒤 다이얼 판',
    side === 'front'
      ? '두께 0.7mm 솔리드 실버 다이얼. 12·3·9·6시 서브다이얼이 한 단 오목하게 파이고, 히브리력 창 3개는 테두리를 모따기한 막힌 창, 12시 문페이즈 창 2개는 판 밑면 오목 자리에 들어앉은 문 디스크까지 뚫린 관통 창이다. 인쇄는 고해상도 캔버스다.'
      : '두께 0.7mm 솔리드 실버 뒷면 다이얼. 위 반원 별자리 창 밑으로 판 밑면에 별자리 디스크 자리를 파고, 6시에 투르비용 개구부, 항성시·월/ISO 주·요일/제2시간대·일출·일몰 서브다이얼과 값 창 5개가 있다.',
    32, 'case',
  );

  // ── 값 글자 데칼(아틀라스 캔버스는 브라우저에서 그린다) ──
  let live: DialStructure['live'];
  if (layout.live.length > 0) {
    const atlas = packLiveAtlas(layout.live);
    const material = cloneMaterial(mats.dial) as unknown as THREE.MeshStandardMaterial;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -1;
    const decal = new THREE.Mesh(createLiveDecalGeometry(side, atlas), material);
    decal.name = `${side}DialLivePrint`;
    decal.userData.visualHelper = true;
    decal.userData.noStencilCap = true;
    plate.add(decal);
    live = { decal, material, atlas };
  }

  let worldDisc: THREE.Mesh | undefined;
  let worldDiscMaterial: THREE.MeshStandardMaterial | undefined;
  let starDisc: THREE.Mesh | undefined;
  let starDiscMaterial: THREE.MeshStandardMaterial | undefined;
  let sunArm: THREE.Mesh | undefined;
  let sunMarker: THREE.Mesh | undefined;

  if (side === 'front') {
    const ring = new THREE.Mesh(createChapterRingGeometry(), printMaterial);
    root.add(ring);
    add('frontChapterRing', ring, '챕터 링', '다이얼 가장자리에 얹은 분 트랙 고리. 분 눈금·아라비아 숫자가 찍혀 있고 안쪽 모서리 모따기가 비스듬한 빛에 층을 드러낸다.', 34.5, 'case');

    // 어플라이드 로마 숫자: 글자(I·V·X)마다 하나씩 다이얼에 박는 금 아플리케 — 같은 글자는 인스턴스로 그린다.
    const applique = cloneMaterial(mats.polishedGold);
    capMaterials.push(applique);
    const numerals = new THREE.Group();
    const c = FRONT_POCKETS.hour;
    const placements = romanGlyphPlacements(c.x, c.y);
    const floor = DIAL_TOP - SUBDIAL_DEPTH;
    for (const glyph of ['I', 'V', 'X'] as RomanGlyph[]) {
      const list = placements.filter((p) => p.glyph === glyph);
      const inst = new THREE.InstancedMesh(createRomanGlyphGeometry(glyph), applique, list.length);
      inst.name = `romanGlyph${glyph}`;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      list.forEach((p, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), p.rotation);
        m.compose(new THREE.Vector3(p.x, p.y, floor), q, new THREE.Vector3(1, 1, 1));
        inst.setMatrixAt(i, m);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      numerals.add(inst);
    }
    root.add(numerals);
    add('frontRomanNumerals', numerals, '어플라이드 로마 숫자', '12시 시 서브다이얼 바닥에 박은 18K 금 아플리케. 숫자 12개를 I·V·X 글자 26개로 따로 세운다(글자 하나 = 부품 하나).', 33.5, 'case');

    worldDiscMaterial = cloneMaterial(mats.dial) as unknown as THREE.MeshStandardMaterial;
    capMaterials.push(worldDiscMaterial);
    worldDisc = new THREE.Mesh(createWorldDiscGeometry(), worldDiscMaterial);
    root.add(worldDisc);
    add('worldTimeDisc', worldDisc, '세계시 24시 디스크', '다이얼 중앙 오목 자리에서 하루 1회전하는 24시간 디스크. 둘레에 찍힌 24개 도시 약자와 맞춰 세계 시각을 읽는다(모델 전용 표시).', 33, 'A');
  } else {
    starDiscMaterial = cloneMaterial(mats.dial) as unknown as THREE.MeshStandardMaterial;
    capMaterials.push(starDiscMaterial);
    starDisc = new THREE.Mesh(createStarDiscGeometry(), starDiscMaterial);
    root.add(starDisc);
    add('starChartDisc', starDisc, '별자리 디스크', '뒷면 판 밑면 자리에 들어앉아 항성일마다 시계 반대 방향으로 한 바퀴 도는 하늘 지도. 위 반원 창으로 보이고, 윗면에 태양이 지나는 길인 황도가 홈으로 파여 있다.', 30, 'D');

    const place = (mesh: THREE.Mesh): THREE.Group => {
      const seat = new THREE.Group().add(mesh);
      root.add(seat);
      return seat;
    };
    sunArm = new THREE.Mesh(createSunArmGeometry(handPipe(3).bore), mats.bluedSteel);
    add('starChartSunHand', place(sunArm), '별자리 태양 바늘', '별자리 디스크 바로 앞에서 평균 태양일에 한 바퀴 도는 가는 바늘. 팔에 난 긴 홈으로 태양 구슬을 끌고 간다.', 32, 'D');
    sunMarker = new THREE.Mesh(createSunBeadGeometry(), mats.polishedGold);
    add('starChartSun', place(sunMarker), '별자리 태양', '태양 바늘의 홈에 끼워진 금 원판. 밑의 핀이 별자리 디스크의 황도 홈을 따라 미끄러져, 바늘이 적경을 정하고 홈이 적위를 정한다. 한 해에 황도를 한 바퀴 돈다.', 34, 'D');
  }

  // ── 표시 디스크 ──
  const discAtlas = packDiscAtlas(side);
  const discMaterial = cloneMaterial(mats.dial) as unknown as THREE.MeshStandardMaterial;
  capMaterials.push(discMaterial);
  const discs: Record<string, DialDiscRef> = {};
  for (const spec of DISPLAY_DISCS.filter((d) => d.side === side)) {
    const geometry = createDisplayDiscGeometry(spec.radius, handPipe(spec.level).bore, DISC_SEAT.z0, DISC_SEAT.z0 + DISC_SEAT.thickness);
    geometry.userData.boreRadius = handPipe(spec.level).bore;
    const cell = discAtlas.cells.get(spec.key)!;
    remapPlanarUV(geometry, discAtlas.half, -cell.x, -cell.y);
    const mesh = new THREE.Mesh(geometry, discMaterial);
    mesh.position.set(spec.x, spec.y, 0);
    root.add(mesh);
    add(`${side}${cap(spec.key)}Disc`, mesh, spec.nameKo, spec.description, 30, spec.group);
    discs[spec.key] = { spec, mesh };
  }

  // ── 바늘 ──
  const stacks = computeHandStacks(layout);
  const hands: Record<string, DialHandRef> = {};
  const levelOf = new Map<string, number>();
  for (const spec of layout.hands) {
    const stack = stacks.get(spec.key)!;
    const pv = layout.pivots.find((p) => p.key === spec.pivot)!;
    const level = levelOf.get(spec.pivot) ?? 0;
    levelOf.set(spec.pivot, level + 1);
    const params = {
      style: spec.style, length: spec.length, width: spec.width, tailLength: spec.tail,
      thickness: stack.bladeTop - stack.bladeBottom, hubRadius: stack.hubRadius,
      boreRadius: handPipe(stack.level).bore, pipeDepth: stack.bladeBottom - stack.pipeBottom, cap: stack.cap,
    };
    const mesh = new THREE.Mesh(createHandGeometry(params), mats[spec.material]);
    mesh.name = `${spec.key}Hand`;
    const frame = new THREE.Group();
    frame.rotation.z = -THREE.MathUtils.degToRad(spec.frameDeg ?? 0);
    frame.add(mesh);
    const pivot = new THREE.Group();
    pivot.position.set(pv.x, pv.y, stack.bladeBottom);
    pivot.add(frame);
    root.add(pivot);
    const id = `${side}${cap(spec.key)}Hand`;
    add(id, pivot, spec.nameKo, spec.description, 38 + level * 2.5, spec.group);
    hands[spec.key] = { spec, stack, pivot, frame, mesh, reach: handReachOf(mesh.geometry) };
  }

  return {
    side, group, root, plate, printMaterial, live, hands, discs, discAtlas, discMaterial,
    worldDisc, worldDiscMaterial, starDisc, starDiscMaterial, sunArm, sunMarker, capMaterials, parts,
  };
}

/** 지오메트리에서 피벗(원점)으로부터 가장 먼 XY 거리. */
function handReachOf(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  let r = 0;
  for (let i = 0; i < pos.count; i++) r = Math.max(r, Math.hypot(pos.getX(i), pos.getY(i)));
  return r;
}

export interface DialStructures {
  front: DialStructure;
  back: DialStructure;
  parts: PartEntry[];
}

/** 앞·뒤 다이얼 구조를 세운다(노드 안전 — 캔버스 맵은 frontDial/backDial이 브라우저에서 단다). */
export function buildDialStructures(mats: WatchMaterials): DialStructures {
  const front = buildDial('front', mats);
  const back = buildDial('back', mats);
  return { front, back, parts: [...front.parts, ...back.parts] };
}
