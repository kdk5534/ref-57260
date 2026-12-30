// 케이스 외장(밴드·베젤·사파이어·펜던트·크라운·보우·밴드 조작부·각인)을 조립해 부품으로 등록하고 기존 상태로 자세를 맞추는 모듈
import * as THREE from 'three';
import type { WatchMaterials } from '../../scene/materials';
import type { PartEntry } from '../assembly';
import { detailSteps } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { tube } from '../../geometry/handWheel';
import {
  CASE_DIMENSIONS, bandOuterRadius, createCaseBandGeometry, createBezelGeometry, createCrystalGeometry,
  createCrownGeometry, createMonopusherGeometry, createCrownTubeGeometry, createPendantGeometry, createBowGeometry,
  createPusherGeometry, createAlarmCrownGeometry, createCurvedBlockGeometry, createSlideKnobGeometry,
  createBandEngravingPatch, createBezelHallmarkPatch, ENGRAVING_ATLAS, atlasUV, type BandFeature, type BandSlotFeature,
} from '../../geometry/caseParts';
import { PUSHER_LAYER, PUSHER_LEVERS, PUSHER_ROD_END, type PusherKey } from './chronoPushers';
import { SWITCH, SWITCH_POSITIONS } from './alarmSwitch';
import { ALARM_STEM_THETA, KEYLESS_Z } from './keyless';
import { CROWN_INDICATOR } from './settingLayout';

const deg = (d: number): number => (d * Math.PI) / 180;

/**
 * 밴드 조작부 자리(θ는 +X에서 반시계, 12시 = 90°). 실물 자리는 확인하지 못해 회중시계 관례로 정한 **가정**이다
 * (context-notes.md Q6 절 표). positions는 셀렉터 손잡이가 서는 둘레 위치(mm, 홈 중심 기준)다. 6시 줄 바로 위는
 * 비워 둔다 — 손잡이가 밴드 밖으로 솟아 보우 포함 높이 131.7을 넘지 않게 한다.
 */
export const CASE_CONTROLS = {
  /** 손잡이가 미끄러지는 둘레의 반지름. 손잡이의 각은 positions를 이 값으로 나눈 것이다. */
  knobRadius: bandOuterRadius(0),
  /** 손잡이에서 밴드의 틈을 지나 무브먼트 가장자리까지 뻗는 심: 안쪽 끝의 반지름과 둘레·z 방향 반폭. */
  stem: { inner: 36.55, halfWidth: 0.25, halfHeight: 0.35 },
  /** 펜던트 밑동이 앉는 자리(seat)와 크라운 튜브가 지나는 관통 구멍(radius). */
  stemHole: { theta: deg(90), z: KEYLESS_Z, seat: 5.7, seatDepth: 3.0, radius: 1.55 },
  /** pocket은 창(1.6 × 1.25)보다 긴 표시판(반길이 4.6)이 ±3.0 미끄러지는 밴드 속 자리다. 틈으로는 표시판의 심이 지난다. */
  crownWindow: {
    theta: CROWN_INDICATOR.theta, z: 0, halfLength: 1.6, halfHeight: 1.25, corner: 0.35, depth: 1.2,
    pocket: { halfLength: 7.8, halfHeight: 1.5, lid: 0.7 }, through: { halfLength: 3.65, halfHeight: 0.45 },
  },
  /**
   * foot는 밴드 안에서 축 끝을 레버의 높이까지 내리는 기둥(안팎 반지름, 둘레 반폭)이고, 밴드 보어에 걸려 푸셔가 빠지지 않는다. 기둥
   * 밑의 발가락이 레버의 뒤꿈치를 민다.
   */
  rattrapante: { theta: deg(120), z: 0, seat: 2.5, seatDepth: 2.2, hole: 1.3, foot: { inner: 36.4, outer: 37.55, half: 0.6 } },
  /** 쉬는 자리(rest)에서 반시계로 민다. toe는 심에서 앞으로 올라가 리피터 슬라이드의 끝을 미는 발가락이다(face는 미는 면의 방향각). */
  repeater: {
    theta: deg(311.57), z: 0, halfLength: 2.93, halfHeight: 1.1, corner: 0.5, depth: 1.6, rest: -1.28,
    through: { halfLength: 1.75, halfHeight: 0.45 },
    toe: { face: deg(318.99), inner: 35.7, z: [11.18, 11.36] },
  },
  sonnerie: { theta: deg(240), z: 0, halfLength: 3.2, halfHeight: 0.85, depth: 1.1, positions: [-2, 0, 2], through: { halfLength: 2.6, halfHeight: 0.45 } },
  strikeMode: { theta: deg(256), z: 0, halfLength: 2.2, halfHeight: 0.85, depth: 1.1, positions: [1, -1], through: { halfLength: 1.6, halfHeight: 0.45 } },
  alarmSound: { theta: deg(284), z: 0, halfLength: 2.2, halfHeight: 0.85, depth: 1.1, positions: [-1, 1], through: { halfLength: 1.6, halfHeight: 0.45 } },
  /**
   * arm은 심에서 밴드 안쪽을 돌아가 온/오프 레버 꼬리의 갈래에 핀을 세우는 판이다(안팎 반지름과 높이). 알람 드럼의 핀이 36.64까지 나와
   * 심도 판의 안쪽 반지름에서 끝난다.
   */
  alarmSwitch: {
    theta: SWITCH.theta, z: 0, halfLength: 2.3, halfHeight: 0.85, depth: 1.1, positions: SWITCH_POSITIONS, through: { halfLength: 1.7, halfHeight: 0.45 },
    arm: { inner: 36.75, outer: 37.35, z: [-1.2, -0.88], pinTop: -0.6 },
  },
  alarmCrown: { theta: ALARM_STEM_THETA, z: KEYLESS_Z, seat: 3.4, seatDepth: 3.0, hole: 1.0 },
} as const;

/** 알람 크라운이 튀어나오는 거리(mm). */
export const ALARM_CROWN_POP = 2.6;
/** 크라운 위치 표시판의 바깥면 반지름(mm). */
const INDICATOR_OUTER = CROWN_INDICATOR.plate;

/** 케이스 조작부 자세를 정하는 기존 상태(새 상태·입력은 없다). 크라운과 위치 표시판은 키리스 웍스가 옮긴다. */
export interface CasePoseInput {
  alarmHatchOpen: boolean;
}

export interface CaseExteriorHandle {
  /** 케이스 외장 전체(caseGroup 아래에 붙는다). */
  group: THREE.Group;
  parts: PartEntry[];
  /** 크라운 스핀·당김 그룹(movement.crown). 로컬 Y 회전 = 스템 각, 로컬 Y 이동 = 당김. */
  crown: THREE.Group;
  /** 크라운 위치 표시판. 로컬 Z 회전 = 창의 가운데에서 간 각. */
  indicator: THREE.Object3D;
  /** 알람 크라운(movement.alarmCrown). 로컬 X 회전 = 스템 각. */
  alarmCrown: THREE.Object3D;
  /** 무브먼트의 기구와 맞물려, 그래프가 돌리는 손잡이. 로컬 Z 회전 = 홈 가운데에서 간 각. */
  knobs: Readonly<Record<'silence' | 'strike' | 'repeater' | 'alarmSound' | 'alarmSwitch', THREE.Object3D>>;
  /** 크로노 푸셔 둘. crown은 크라운 그룹 안에서 로컬 −Y로, split은 밴드 자리에서 로컬 −X로 들어간다. */
  pushers: Readonly<Record<PusherKey, THREE.Object3D>>;
  /** 각인 재질(화이트골드 클론). 브라우저에서 캔버스 맵을 얹는다(scene/engravingTexture.ts). */
  engraving: THREE.MeshPhysicalMaterial;
  /** 조작부 자세를 상태에 맞춘다. dt(초)만큼 부드럽게 따라가고, Infinity면 바로 맞춘다. */
  setPose(input: CasePoseInput, dt: number): void;
}

export function buildCaseExterior(mats: WatchMaterials): CaseExteriorHandle {
  const D = CASE_DIMENSIONS;
  const C = CASE_CONTROLS;
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const add = (
    id: string, object: THREE.Object3D, nameKo: string, description: string,
    ex: [number, number, number], groupId: PartEntry['groupId'] = 'case',
  ): void => {
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId });
  };
  const radialOffset = (theta: number, d: number): [number, number, number] =>
    [d * Math.cos(theta), d * Math.sin(theta), 0];

  const segments = detailSteps(160, 128);
  const small = detailSteps(48, 24);

  // 각인 재질: 화이트골드와 같은 금속 위에 글자만 맵으로 얹는다. 클론은 클리핑 배열을 깊은 복사하므로 원본 참조로 다시 잇는다.
  const engraving = mats.whiteGold.clone();
  engraving.clippingPlanes = mats.whiteGold.clippingPlanes;
  engraving.polygonOffset = true;
  engraving.polygonOffsetFactor = -1;
  engraving.polygonOffsetUnits = -1;

  // ── 밴드 ──
  const slot = (c: Omit<BandSlotFeature, 'kind' | 'corner'>, corner = c.halfHeight): BandFeature => ({
    kind: 'slot', theta: c.theta, z: c.z, halfLength: c.halfLength, halfHeight: c.halfHeight, corner, depth: c.depth, pocket: c.pocket,
    through: c.through,
  });
  const features: BandFeature[] = [
    {
      kind: 'round', theta: C.stemHole.theta, z: C.stemHole.z,
      steps: [{ radius: C.stemHole.seat, depth: C.stemHole.seatDepth }, { radius: C.stemHole.radius, depth: 'through' }],
    },
    slot(C.crownWindow, C.crownWindow.corner),
    {
      kind: 'round', theta: C.rattrapante.theta, z: C.rattrapante.z,
      steps: [{ radius: C.rattrapante.seat, depth: C.rattrapante.seatDepth }, { radius: C.rattrapante.hole, depth: 'through' }],
    },
    slot(C.repeater, C.repeater.corner),
    slot(C.sonnerie),
    slot(C.strikeMode),
    slot(C.alarmSound),
    slot(C.alarmSwitch),
    {
      kind: 'round', theta: C.alarmCrown.theta, z: C.alarmCrown.z,
      steps: [{ radius: C.alarmCrown.seat, depth: C.alarmCrown.seatDepth }, { radius: C.alarmCrown.hole, depth: 'through' }],
    },
  ];
  const band = new THREE.Mesh(createCaseBandGeometry(features, segments), mats.whiteGold);
  group.add(band);
  add('caseBand', band, '케이스 밴드',
    '직경 98mm 화이트골드 회중시계 케이스 밴드다. 단면이 둥근 페블 곡면이고, 안쪽 턱에 무브먼트와 다이얼이 앉으며 '
    + '조작부 홈·구멍이 파여 있다.', [0, 0, -46]);

  // 밴드 라벨 각인(셀렉터 위). 밴드의 자식이라 투명도·분해·피킹을 그대로 따라가고, 부품 수에는 세지 않는다.
  const R = ENGRAVING_ATLAS.regions;
  const bandEngraving = new THREE.Mesh(mergeSolids([
    createBandEngravingPatch(C.sonnerie.theta, 3.0, 1.75, 3.15, R.sonnerie),
    createBandEngravingPatch(C.strikeMode.theta, 2.0, 1.75, 3.15, R.strikeMode),
    createBandEngravingPatch(C.alarmSound.theta, 2.0, 1.75, 3.15, R.alarmSound),
    createBandEngravingPatch(C.alarmSwitch.theta, 2.0, 1.75, 3.15, R.alarmSwitch),
  ]), engraving);
  bandEngraving.userData.visualHelper = true;
  band.add(bandEngraving);

  // ── 베젤·사파이어 ──
  const bezelGeo = createBezelGeometry(segments);
  const frontBezel = new THREE.Mesh(bezelGeo, mats.whiteGold);
  const backBezel = new THREE.Mesh(bezelGeo, mats.whiteGold);
  backBezel.rotation.x = Math.PI;
  group.add(frontBezel, backBezel);
  add('frontBezel', frontBezel, '앞 베젤',
    '앞면 사파이어 글라스의 플랜지를 안쪽 홈으로 물어 잡는 베젤이다. 스커트가 밴드 스냅 홈에 끼워진다.', [0, 0, 54]);
  add('backBezel', backBezel, '뒤 베젤',
    '뒷면 사파이어 글라스를 물어 잡는 베젤이다. 안쪽 보어 6시 쪽에 홀마크(750 · 18K)가 새겨져 있다.', [0, 0, -74]);
  const hallmark = new THREE.Mesh(createBezelHallmarkPatch(deg(90), 7.5, 17.75, 18.85, R.hallmark), engraving);
  hallmark.userData.visualHelper = true;
  backBezel.add(hallmark);

  const crystalGeo = createCrystalGeometry(detailSteps(128, 80));
  const frontSapphire = new THREE.Mesh(crystalGeo, mats.glass);
  frontSapphire.renderOrder = 10;
  const backSapphire = new THREE.Mesh(crystalGeo, mats.glass);
  backSapphire.rotation.x = Math.PI;
  backSapphire.renderOrder = 10;
  group.add(frontSapphire, backSapphire);
  add('frontSapphire', frontSapphire, '앞 사파이어 글라스',
    '앞면 다이얼을 덮는 두께 1mm 박스·돔형 사파이어 글라스다. 가장자리 플랜지가 베젤 홈에 앉는다.', [0, 0, 72]);
  add('backSapphire', backSapphire, '뒤 사파이어 글라스',
    '뒷면 다이얼과 투르비용 개구부를 덮는 박스·돔형 사파이어 글라스다.', [0, 0, -92]);

  // ── 펜던트·크라운 튜브·크라운·모노푸셔·보우 (축은 키리스 스템과 같은 z) ──
  const pendant = new THREE.Mesh(createPendantGeometry(small), mats.whiteGold);
  pendant.position.z = KEYLESS_Z;
  const crownTube = new THREE.Mesh(createCrownTubeGeometry(detailSteps(24, 16)), mats.whiteGold);
  crownTube.position.z = KEYLESS_Z;
  const crownMount = new THREE.Group();
  crownMount.position.set(0, D.crownBaseY, KEYLESS_Z);
  const crown = new THREE.Group();
  crownMount.add(crown);
  crown.add(new THREE.Mesh(createCrownGeometry(), mats.whiteGold));
  const monopusher = new THREE.Mesh(createMonopusherGeometry(small, PUSHER_ROD_END - D.crownBaseY), mats.whiteGold);
  crown.add(monopusher);
  const bow = new THREE.Mesh(createBowGeometry(detailSteps(96, 48), detailSteps(20, 12)), mats.whiteGold);
  bow.position.z = KEYLESS_Z;
  group.add(pendant, crownTube, crownMount, bow);
  add('pendant', pendant, '펜던트',
    '밴드에서 솟아 크라운 튜브를 감싸는 목이다. 양옆 귀에 보우 피벗이 들어간다.', [0, 10, 0]);
  add('crownTube', crownTube, '크라운 튜브',
    '밴드 구멍과 펜던트 보어에 박힌 관이다. 스템이 그 속을 지나고 크라운이 그 위를 미끄러지며 감기·제2시간대·시각 세 자리를 오간다.',
    [0, 18, 0]);
  add('crown', crownMount, '와인딩 크라운',
    '12시 방향 플루트 크라운이다. 감기 위치에서 한쪽으로 돌리면 무브먼트 배럴 둘을, 반대쪽으로 돌리면 타격 배럴을 감는다. 한 번 당기면 한쪽으로는 제2시간대 시침을, 반대쪽으로는 도시 디스크를 옮기고, 두 번 당기면 시각을 맞춘다.', [0, 26, 0], 'I');
  add('monopusher', monopusher, '모노푸셔',
    '크라운 중앙의 동축 푸셔다. 가는 대가 크라운과 스템 속을 지나 무브먼트 안의 크라운 레버를 누르고, 누를 때마다 크로노그래프를 시작 → 정지 → 귀령시킨다. 크라운을 당긴 동안에는 대가 레버에 닿지 않는다.', [0, 6, 0]);
  add('bow', bow, '보우',
    '체인을 거는 고리다. 양 끝 핀이 펜던트 귀에 들어가 피벗된다.', [0, 34, 0]);

  // ── 밴드 조작부 (밴드의 자식: 밴드와 함께 분해되고, 바깥 그룹이 그 자리의 반지름 방향을 +X로 둔다) ──
  const mount = (theta: number, z: number): THREE.Group => {
    const g = new THREE.Group();
    g.rotation.z = theta;
    g.position.z = z;
    band.add(g);
    return g;
  };
  const rc = bandOuterRadius(0);

  const windowMount = mount(C.crownWindow.theta, C.crownWindow.z);
  const indicator = new THREE.Mesh(mergeSolids([
    createCurvedBlockGeometry(
      rc - C.crownWindow.depth + 0.02, INDICATOR_OUTER, 4.6 / INDICATOR_OUTER, -1.1, 1.1, detailSteps(16, 8),
      (a, b) => atlasUV(R.crownPosition, a, b),
    ), ...indicatorPost(rc - C.crownWindow.depth + 0.2),
  ]), engraving);
  windowMount.add(indicator);
  add('crownPositionIndicator', windowMount, '크라운 위치 표시판',
    '밴드 창 속 R·C·M 글자판이다. 심이 밴드를 지나 크라운 위치 레버의 갈래에 물려 있어, 크라운을 당기고 밀 때 홈을 따라 미끄러지며 지금 위치(R 감기, C 제2시간대, M 시각)를 보여 준다.',
    radialOffset(C.crownWindow.theta, 10));

  const pusherMount = mount(C.rattrapante.theta, C.rattrapante.z);
  const splitPusher = new THREE.Mesh(mergeSolids([createPusherGeometry(small, C.rattrapante.foot.inner + 0.1), ...splitPusherFoot()]), mats.whiteGold);
  pusherMount.add(splitPusher);
  add('rattrapantePusher', pusherMount, '라트라팡트 푸셔',
    '11시 방향 밴드 푸셔다. 밴드 안쪽에서 뒤로 내려간 발이 스플릿 레버를 밀어, 스플릿 초침을 멈추고 다시 누르면 크로노 초침을 따라잡게 한다.', radialOffset(C.rattrapante.theta, 12));

  const knob = (
    floorDepth: number, halfLength: number, halfHeight: number, ridges: number, inside: THREE.BufferGeometry[] = [],
  ): THREE.Mesh => new THREE.Mesh(mergeSolids([
    createSlideKnobGeometry(rc - floorDepth + 0.03, rc + 0.5, halfLength, halfHeight, ridges), ...inside,
  ]), mats.whiteGold);
  /** 밴드의 틈을 지나는 심. */
  const stem = (floorDepth: number, inner: number = C.stem.inner): THREE.BufferGeometry => {
    const outer = rc - floorDepth + 0.3;
    return new THREE.BoxGeometry(outer - inner, 2 * C.stem.halfWidth, 2 * C.stem.halfHeight).translate((outer + inner) / 2, 0, 0);
  };
  const repeaterMount = mount(C.repeater.theta, C.repeater.z);
  const repeaterKnob = knob(C.repeater.depth, 1.3, 1.0, 3, [stem(C.repeater.depth), ...repeaterCarrier()]);
  repeaterKnob.rotation.z = C.repeater.rest / rc;
  repeaterMount.add(repeaterKnob);
  add('repeaterBandSlide', repeaterMount, '리피터 밴드 슬라이드',
    '4~5시 방향 밴드 홈의 슬라이드 손잡이다. 심이 밴드를 지나 무브먼트 가장자리에서 앞으로 올라가고, 끝까지 밀면 그 끝이 리피터 슬라이드를 밀어 시·쿼터·분을 치게 한다.',
    radialOffset(C.repeater.theta, 10));

  const sonnerieMount = mount(C.sonnerie.theta, C.sonnerie.z);
  const sonnerieKnob = knob(C.sonnerie.depth, 0.6, 0.72, 1, [stem(C.sonnerie.depth)]);
  sonnerieMount.add(sonnerieKnob);
  add('sonnerieSelector', sonnerieMount, '소네리 셀렉터',
    '7시 방향 3단 셀렉터다. S 침묵, N 야간 침묵, C 차임을 고른다. 심이 밴드를 지나 침묵 선택 링을 돌린다.', radialOffset(C.sonnerie.theta, 10));

  const strikeMount = mount(C.strikeMode.theta, C.strikeMode.z);
  const strikeKnob = knob(C.strikeMode.depth, 0.6, 0.72, 1, [stem(C.strikeMode.depth)]);
  strikeMount.add(strikeKnob);
  add('strikeModeSelector', strikeMount, '그랑/쁘띠 소네리 셀렉터',
    '6~7시 사이 2단 셀렉터다. G 그랑 소네리(쿼터마다 시도 친다), P 쁘띠 소네리(시는 정시에만 친다)를 고른다. 심이 밴드를 지나 그랑/쁘띠 선택 링을 돌린다.',
    radialOffset(C.strikeMode.theta, 10));

  const alarmSoundMount = mount(C.alarmSound.theta, C.alarmSound.z);
  const alarmSoundKnob = knob(C.alarmSound.depth, 0.6, 0.72, 1, [stem(C.alarmSound.depth)]);
  alarmSoundMount.add(alarmSoundKnob);
  add('alarmSoundSelector', alarmSoundMount, '알람음 셀렉터',
    '5~6시 사이 2단 셀렉터다. N 단일 공, C 웨스트민스터 차임 가운데 알람 소리를 고른다. 심이 밴드를 지나 알람음 선택 링을 돌린다.', radialOffset(C.alarmSound.theta, 10));

  const alarmSwitchMount = mount(C.alarmSwitch.theta, C.alarmSwitch.z);
  const alarmSwitchKnob = knob(C.alarmSwitch.depth, 0.6, 0.72, 1, [stem(C.alarmSwitch.depth, C.alarmSwitch.arm.inner), ...alarmSwitchArm()]);
  alarmSwitchMount.add(alarmSwitchKnob);
  add('alarmSwitch', alarmSwitchMount, '알람 켬/끔 셀렉터',
    '5시 방향 2단 셀렉터다. S 침묵, R 울림을 고른다. 심이 밴드 안쪽을 돌아가 끝의 핀으로 온/오프 레버를 돌린다.', radialOffset(C.alarmSwitch.theta, 10));

  const alarmCrownMount = mount(C.alarmCrown.theta, C.alarmCrown.z);
  const alarmCrown = new THREE.Mesh(createAlarmCrownGeometry(), mats.whiteGold);
  alarmCrownMount.add(alarmCrown);
  add('alarmCrown', alarmCrownMount, '알람 와인딩 크라운',
    '4시 방향 밴드 속에 숨은 크라운이다. 알람 해치를 열면 튀어나와 알람 배럴을 감고 알람 시각을 맞춘다.',
    radialOffset(C.alarmCrown.theta, 12));

  const ease = (dt: number): number => 1 - Math.exp(-Math.max(0, dt) * 12);
  const toward = (cur: number, target: number, k: number): number => cur + (target - cur) * k;
  const setPose = (input: CasePoseInput, dt: number): void => {
    const k = ease(dt);
    alarmCrown.position.x = toward(alarmCrown.position.x, input.alarmHatchOpen ? ALARM_CROWN_POP : 0, k);
  };
  setPose({ alarmHatchOpen: false }, Infinity);

  const knobs = { silence: sonnerieKnob, strike: strikeKnob, repeater: repeaterKnob, alarmSound: alarmSoundKnob, alarmSwitch: alarmSwitchKnob };
  const pushers = { crown: monopusher, split: splitPusher };
  return { group, parts, crown, indicator, alarmCrown, knobs, pushers, engraving, setPose };
}

/** 라트라팡트 푸셔의 축 끝에서 무브먼트와 밴드 사이를 뒤로 내려가는 기둥과, 스플릿 레버의 뒤꿈치를 미는 발가락(푸셔 방향이 로컬 +X). */
function splitPusherFoot(): THREE.BufferGeometry[] {
  const { theta, foot } = CASE_CONTROLS.rattrapante;
  const { heel, radius } = PUSHER_LEVERS.split;
  const box = (x0: number, x1: number, z0: number, z1: number): THREE.BufferGeometry => (
    new THREE.BoxGeometry(x1 - x0, 2 * foot.half, z1 - z0).translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
  );
  /** 쉬는 뒤꿈치의 가장 바깥 자리(푸셔 축 방향의 거리). */
  const face = heel[0] * Math.cos(theta) + heel[1] * Math.sin(theta) + radius + 0.005;
  const { lever, thickness } = PUSHER_LAYER;
  const bottom = lever - thickness / 2 - 0.05;
  return [
    box(foot.inner, foot.outer, bottom, 0.9), box(face, foot.inner + 0.1, bottom, lever + thickness / 2 + 0.05),
  ];
}

/** 표시판의 기둥이 제2시간대 전달축의 앞 휠을 비켜 바깥쪽으로 가늘어지는 층(mm). */
const POST_NECK = { bottom: 1.55, top: 2.4 } as const;

/** 표시판의 심과, 무브먼트 가장자리를 올라가 캠의 갈래에 드는 기둥(표시판 방향이 로컬 +X). 각인이 없는 자리라 UV는 빈 칸을 가리킨다. */
function indicatorPost(outer: number): THREE.BufferGeometry[] {
  const { halfWidth, halfHeight } = CASE_CONTROLS.stem;
  const { orbit, pin, fork } = CROWN_INDICATOR;
  const inner = orbit - 0.4;
  const solids = [
    createCurvedBlockGeometry(inner, outer, halfWidth / outer, -halfHeight, halfHeight, 2),
    createCurvedBlockGeometry(inner, orbit + 0.6, 0.4 / orbit, -halfHeight, POST_NECK.bottom, 2),
    createCurvedBlockGeometry(orbit + 0.05, orbit + 0.6, 0.3 / orbit, POST_NECK.bottom - 0.05, POST_NECK.top + 0.05, 2),
    createCurvedBlockGeometry(inner, orbit + 0.6, 0.4 / orbit, POST_NECK.top, fork.z - 0.14, 2),
    tube(0, pin, fork.z - 0.24, fork.z + 0.12).translate(orbit, 0, 0),
  ];
  for (const s of solids) {
    const uv = new Float32Array(s.getAttribute('position').count * 2);
    for (let i = 0; i < uv.length; i += 1) uv[i] = ENGRAVING_ATLAS.blank[i % 2];
    s.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return solids;
}

/** 켬/끔 손잡이의 심에서 밴드 안쪽을 따라 온/오프 레버의 꼬리 밑까지 돌아간 판과, 갈래에 드는 핀(손잡이 방향이 로컬 +X). */
function alarmSwitchArm(): THREE.BufferGeometry[] {
  const { theta, stem, arm } = { ...CASE_CONTROLS.alarmSwitch, stem: CASE_CONTROLS.stem };
  const [bottom, top] = arm.z;
  const pin = SWITCH.pin - theta;
  const edge = 0.45 / arm.outer;
  const piece = (a0: number, a1: number, z1: number): THREE.BufferGeometry => (
    createCurvedBlockGeometry(arm.inner, arm.outer, (a1 - a0) / 2, bottom, z1, 6).rotateZ((a0 + a1) / 2)
  );
  return [
    piece(-edge, edge, stem.halfHeight), piece(-edge, pin + edge, top),
    tube(0, SWITCH.radius, top - 0.1, arm.pinTop).translate(SWITCH.orbit * Math.cos(pin), SWITCH.orbit * Math.sin(pin), 0),
  ];
}

/** 리피터 손잡이의 심에서 무브먼트와 밴드 사이를 돌아 슬라이드의 높이까지 올라가는 팔과 발가락(손잡이 방향이 로컬 +X). */
function repeaterCarrier(): THREE.BufferGeometry[] {
  const { theta, toe } = CASE_CONTROLS.repeater;
  const [inner, outer] = [36.45, 37.35];
  const face = toe.face - theta;
  /** 반지름 r0~r1, 둘레각 a0~a1, 높이 z0~z1의 휜 조각. */
  const piece = (r0: number, r1: number, a0: number, a1: number, z0: number, z1: number): THREE.BufferGeometry => (
    createCurvedBlockGeometry(r0, r1, (a1 - a0) / 2, z0, z1, 6).rotateZ((a0 + a1) / 2)
  );
  const [near, far] = [face - 1.25 / outer, face - 0.05 / outer];
  return [
    piece(inner, outer, -0.6 / outer, far, -CASE_CONTROLS.stem.halfHeight, 0.9), piece(inner, outer, near, far, 0, toe.z[1]),
    piece(toe.inner, inner + 0.2, near + 0.1 / outer, face, toe.z[0], toe.z[1]),
  ];
}
