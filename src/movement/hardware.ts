// 인스턴스 하드웨어 레지스트리: 배치 스펙을 모아 종류·형상·재질·그룹별 InstancedMesh로 만들고 인스턴스별 메타데이터를 보관한다
import * as THREE from 'three';
import type { WatchMaterials } from '../scene/materials';
import type { PartEntry } from './assembly';
import {
  SCREW_SIZES, JEWEL_PROPORTIONS, CHATON_PROPORTIONS, ARBOR_BODY_RATIO, JEWEL_RADIUS_PER_SPAN, DEFAULT_HARDWARE_SEGMENTS,
  createScrewGeometry, createJewelGeometry, createChatonGeometry, createArborGeometry,
  createPinGeometry, createPillarGeometry, createStudGeometry, createWasherGeometry,
  type ScrewSize,
} from '../geometry/hardware';
import type { PlateSeat } from '../geometry/flatPart';
import { SLEEVE_GAP, type HardwareSpec, type ArborSpec, type JewelSetting, type GroupId, type Axis } from './modules/hardware';

export type HardwareKind = 'screw' | 'jewel' | 'chaton' | 'arbor' | 'steadyPin' | 'pillar' | 'stud' | 'washer';

/** 이 반지름(mm) 이상인 보석은 골드 샤통에 물린다. 그보다 작은 보석은 플레이트에 직접 압입한 것으로 본다. */
export const CHATON_MIN_RADIUS = 1.2;
/** 이 반지름(mm) 이상인 보석의 샤통은 샤통 나사 3개로 고정한다. */
export const CHATON_SCREW_MIN_RADIUS = 1.4;
/** 분해 뷰에서 나사가 자기 전체 길이의 몇 배만큼 축 방향으로 더 빠지는지. */
const SCREW_PULL_OUT = 1.5;
/** 좌표 비교 단위(mm). 이보다 가까운 좌표는 같은 자리로 본다. */
const COORD_STEP = 0.01;

/** 자리(카운터보어·관통 구멍)와 거기 앉는 하드웨어 사이의 반지름 틈(mm). 맞닿은 면이 겹쳐 보이지 않는 값. */
const SEAT_FIT_CLEARANCE = 0.02;
/** 보석 자리 바닥에 뚫는 관통 구멍의 반지름(보석 반지름 대비). 오일 싱크(0.58)가 구멍으로 다 보인다. */
const SEAT_HOLE_RATIO = 0.62;
/** 관통 구멍과 그 안을 지나는 아버 몸통 사이의 반지름 틈(mm). */
const SEAT_ARBOR_CLEARANCE = 0.1;

const q = (v: number): number => Math.round(v / COORD_STEP);

/** 스펙을 풀어 낸 하드웨어 인스턴스 1개(= 물리 부품 1개)의 배치와 메타데이터. */
export interface ResolvedHardware {
  kind: HardwareKind;
  /** 나사 크기 프리셋(나사만). */
  screwSize?: ScrewSize;
  /** 대표 지름(mm): 나사는 머리, 보석·샤통·와셔는 바깥, 아버·핀·필러·스터드는 몸통. */
  diameter: number;
  /** 축 방향 길이(mm). */
  length: number;
  /** 소속 기구 그룹. */
  groupId: GroupId;
  /** 이 하드웨어가 고정·지지하는 부품. */
  owner: PartEntry;
  /** 이 하드웨어가 박혀 있는 부품. 분해 뷰에서 이 부품의 이동을 따라간다(브릿지에 박힌 보석 말고는 owner와 같다). */
  mount: PartEntry;
  /** 합쳐진 아버가 함께 싣는 나머지 부품들(아버만, 그 외는 빈 배열). */
  coOwners: PartEntry[];
  material: keyof WatchMaterials;
  /** 같은 키끼리 지오메트리를 공유한다. */
  geometryKey: string;
  createGeometry: (segments: number) => THREE.BufferGeometry;
  /** 지오메트리 원점이 놓일 위치(세트 좌표). */
  position: THREE.Vector3;
  /** 지오메트리의 +Z가 향할 방향(단위 벡터). */
  axis: THREE.Vector3;
  /** 축 둘레 회전(rad). */
  spin: number;
  scale: number;
  /** 분해 뷰에서 축 방향으로 더 빠지는 거리(mm). 나사만 0이 아니다. */
  pullOut: number;
  /** 머리 절반이 owner 면 아래 자리에 묻히는 나사인지(나사만). */
  sunk?: boolean;
  /** 보석 자리의 관통 구멍을 아버 몸통에 꽉 맞춰 둘째 베어링으로 쓰는지(보석만). */
  sleeve?: boolean;
}

/** 배치가 끝난 하드웨어 인스턴스. mesh의 index번째 인스턴스가 이 부품이다. */
export interface HardwareItem extends Readonly<Pick<ResolvedHardware,
  'kind' | 'screwSize' | 'diameter' | 'length' | 'groupId' | 'owner' | 'mount' | 'coOwners'>> {
  readonly mesh: THREE.InstancedMesh;
  readonly index: number;
}

/** 종류·형상·재질·그룹이 같은 인스턴스 묶음(드로우 콜 1개). */
export interface HardwareBatch {
  readonly mesh: THREE.InstancedMesh;
  readonly kind: HardwareKind;
  readonly groupId: GroupId;
}

/**
 * 플레이트·브릿지 면에 박는 보석의 중심 z. faceZ는 그 면의 z, side는 면이 향하는 방향(+1이면 +Z)이다.
 * 샤통 바깥 벽이 면 높이까지 묻히므로 플랜지·스톤·샤통 윗면은 면 위로 조금 올라온다.
 */
export function jewelSeatZ(faceZ: number, side: 1 | -1, r: number): number {
  return faceZ - side * CHATON_PROPORTIONS.seat * r;
}

function axisOf(spec: { axis?: Axis; back?: boolean }): THREE.Vector3 {
  if (spec.axis) return new THREE.Vector3(...spec.axis).normalize();
  return new THREE.Vector3(0, 0, spec.back ? -1 : 1);
}

interface ArborEnd {
  owner: string;
  groupId?: GroupId;
  setting: JewelSetting | 'plain';
}

interface MergedArbor {
  x: number; y: number; zTop: number; zBottom: number; r: number;
  arborRadius?: number;
  material?: keyof WatchMaterials;
  groupId?: GroupId;
  /** 합쳐진 스펙의 owner들(입력 순서, 중복 없음). 첫 번째가 대표다. */
  owners: string[];
  top: ArborEnd | null;
  bottom: ArborEnd | null;
}

/**
 * 같은 XY 축에서 z 구간이 겹치는 아버 스펙을 하나로 합친다. 합친 아버는 구간의 합집합을 잇고,
 * 양 끝 보석은 그 끝에 닿아 있던 스펙의 것을 쓴다(그 끝에 닿은 스펙이 전부 false일 때만 보석이 없다).
 */
function mergeArbors(specs: readonly ArborSpec[]): MergedArbor[] {
  const byAxis = new Map<string, Array<{ spec: ArborSpec; order: number }>>();
  specs.forEach((spec, order) => {
    const key = `${q(spec.x)},${q(spec.y)}`;
    const list = byAxis.get(key) ?? [];
    list.push({ spec, order });
    byAxis.set(key, list);
  });

  const merged: Array<{ arbor: MergedArbor; order: number }> = [];
  for (const list of byAxis.values()) {
    const lo = (s: ArborSpec): number => Math.min(s.zTop, s.zBottom);
    const hi = (s: ArborSpec): number => Math.max(s.zTop, s.zBottom);
    list.sort((a, b) => lo(a.spec) - lo(b.spec));
    let cluster: typeof list = [];
    let clusterHi = -Infinity;
    const flush = (): void => {
      if (cluster.length === 0) return;
      const inOrder = [...cluster].sort((a, b) => a.order - b.order).map((c) => c.spec);
      const zTop = Math.max(...inOrder.map(hi));
      const zBottom = Math.min(...inOrder.map(lo));
      const endOf = (atEnd: (s: ArborSpec) => boolean, pick: (s: ArborSpec) => ArborSpec['top']): ArborEnd | null => {
        const s = inOrder.find((c) => atEnd(c) && pick(c) !== false);
        return s ? { owner: s.owner, groupId: s.groupId, setting: (pick(s) || {}) } : null;
      };
      // 스펙의 top/bottom은 z가 큰 쪽/작은 쪽 끝을 가리킨다(zTop·zBottom을 뒤집어 넘겨도 같다).
      const explicitRadii = inOrder.filter((s) => s.arborRadius !== undefined).map((s) => s.arborRadius!);
      merged.push({
        order: Math.min(...cluster.map((c) => c.order)),
        arbor: {
          x: inOrder[0].x, y: inOrder[0].y, zTop, zBottom,
          r: Math.max(...inOrder.map((s) => s.r)),
          arborRadius: explicitRadii.length > 0 ? Math.max(...explicitRadii) : undefined,
          material: inOrder[0].material,
          groupId: inOrder[0].groupId,
          owners: [...new Set(inOrder.map((s) => s.owner))],
          top: endOf((s) => q(hi(s)) === q(zTop), (s) => s.top),
          bottom: endOf((s) => q(lo(s)) === q(zBottom), (s) => s.bottom),
        },
      });
      cluster = [];
      clusterHi = -Infinity;
    };
    for (const entry of list) {
      if (cluster.length > 0 && q(lo(entry.spec)) > q(clusterHi)) flush();
      cluster.push(entry);
      clusterHi = Math.max(clusterHi, hi(entry.spec));
    }
    flush();
  }
  return merged.sort((a, b) => a.order - b.order).map((m) => m.arbor);
}

/** 축 둘레 홈 방향을 좌표에서 뽑은 고정 난수로 흩는다(나사 홈이 전부 같은 방향이면 부자연스럽다). */
function slotSpin(x: number, y: number, z: number): number {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return (h - Math.floor(h)) * Math.PI;
}

/**
 * 배치 스펙 목록을 물리 부품 단위 인스턴스 목록으로 푼다. 규칙은 다음과 같다.
 * - 같은 축에서 구간이 겹치는 아버는 하나로 합친다(mergeArbors).
 * - 합쳐진 아버의 구간 안에 놓인 단독 보석은 그 아버의 끝 보석이 대신하므로 뺀다.
 * - 같은 좌표의 보석, 같은 좌표·방향의 나사는 하나만 남긴다(여러 모듈이 공유 축에 겹쳐 넣는 경우).
 * - 보석은 크기에 따라 샤통·샤통 나사가 따라붙는다.
 */
export function resolveHardware(
  specs: readonly HardwareSpec[], partOf: (id: string) => PartEntry,
): ResolvedHardware[] {
  const out: ResolvedHardware[] = [];
  const groupOf = (s: { owner: string; groupId?: GroupId }): GroupId => s.groupId ?? partOf(s.owner).groupId;

  const jewelSeen = new Set<string>();
  const pushJewel = (
    j: { x: number; y: number; z: number; r: number; axis: THREE.Vector3; owner: string; groupId?: GroupId },
    setting: JewelSetting,
  ): void => {
    const key = `${q(j.x)},${q(j.y)},${q(j.z)}`;
    if (jewelSeen.has(key)) return;
    jewelSeen.add(key);
    const owner = partOf(j.owner);
    const mount = setting.mount ? partOf(setting.mount) : owner;
    const groupId = groupOf(j);
    const position = new THREE.Vector3(j.x, j.y, j.z);
    const common = { groupId, owner, mount, coOwners: [], position, axis: j.axis, spin: 0, scale: j.r, pullOut: 0 };
    out.push({
      ...common, kind: 'jewel', material: 'ruby', sleeve: setting.sleeve,
      diameter: 2 * j.r, length: 2 * JEWEL_PROPORTIONS.halfThickness * j.r,
      geometryKey: 'jewel', createGeometry: createJewelGeometry,
    });
    const chaton = setting.chaton ?? j.r >= CHATON_MIN_RADIUS;
    if (!chaton) return;
    out.push({
      ...common, kind: 'chaton', material: 'polishedGold',
      diameter: 2 * CHATON_PROPORTIONS.outerRadius * j.r,
      length: (JEWEL_PROPORTIONS.halfThickness + CHATON_PROPORTIONS.top) * j.r,
      geometryKey: 'chaton', createGeometry: createChatonGeometry,
    });
    if (!(setting.chatonScrews ?? j.r >= CHATON_SCREW_MIN_RADIUS)) return;
    // 샤통 나사 3개: 머리가 샤통 가장자리를 눌러 잡도록 샤통 바깥 지름 바로 밖에 120° 간격으로 박는다.
    const dims = SCREW_SIZES.chaton;
    const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), j.axis);
    const ringR = CHATON_PROPORTIONS.outerRadius * j.r + dims.shankRadius;
    for (let k = 0; k < 3; k++) {
      const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
      const p = new THREE.Vector3(ringR * Math.cos(a), ringR * Math.sin(a), CHATON_PROPORTIONS.rimTop * j.r)
        .applyQuaternion(rot).add(position);
      out.push(screwAt(p, j.axis, 'chaton', owner, mount, groupId, 'polishedSteel'));
    }
  };

  // 1) 아버와 그 양 끝 보석
  const arbors = mergeArbors(specs.filter((s): s is ArborSpec => s.kind === 'arbor'));
  for (const a of arbors) {
    const span = a.zTop - a.zBottom;
    const r = Math.min(a.r, span * JEWEL_RADIUS_PER_SPAN);
    const bodyRadius = a.arborRadius ?? r * ARBOR_BODY_RATIO;
    const [owner, ...coOwners] = a.owners.map(partOf);
    const plainTop = a.top?.setting === 'plain';
    const plainBottom = a.bottom?.setting === 'plain';
    const dims = { length: span, jewelRadius: r, bodyRadius, plainTop, plainBottom };
    out.push({
      kind: 'arbor', diameter: 2 * bodyRadius, length: span,
      groupId: a.groupId ?? owner.groupId, owner, mount: owner, coOwners,
      material: a.material ?? 'pinion',
      geometryKey: `arbor:${span.toFixed(3)}:${r.toFixed(3)}:${bodyRadius.toFixed(3)}:${plainTop}:${plainBottom}`,
      createGeometry: (segments) => createArborGeometry(dims, segments),
      position: new THREE.Vector3(a.x, a.y, (a.zTop + a.zBottom) / 2),
      axis: new THREE.Vector3(0, 0, 1), spin: 0, scale: 1, pullOut: 0,
    });
    if (a.top && a.top.setting !== 'plain') {
      pushJewel({ x: a.x, y: a.y, z: a.zTop, r, axis: new THREE.Vector3(0, 0, 1), owner: a.top.owner, groupId: a.top.groupId },
        a.top.setting);
    }
    if (a.bottom && a.bottom.setting !== 'plain') {
      pushJewel({ x: a.x, y: a.y, z: a.zBottom, r, axis: new THREE.Vector3(0, 0, -1), owner: a.bottom.owner, groupId: a.bottom.groupId },
        a.bottom.setting);
    }
  }

  // 2) 나머지 스펙
  const screwSeen = new Set<string>();
  for (const s of specs) {
    switch (s.kind) {
      case 'arbor':
        break;
      case 'jewel': {
        const absorbed = arbors.some((a) => q(a.x) === q(s.x) && q(a.y) === q(s.y)
          && q(s.z) >= q(a.zBottom) && q(s.z) <= q(a.zTop));
        if (!absorbed) pushJewel({ ...s, axis: axisOf(s) }, s);
        break;
      }
      case 'screw': {
        const axis = axisOf(s);
        const key = `${q(s.x)},${q(s.y)},${q(s.z)},${q(axis.x)},${q(axis.y)},${q(axis.z)}`;
        if (screwSeen.has(key)) break;
        screwSeen.add(key);
        const dims = SCREW_SIZES[s.size];
        // 묻힌 나사는 머리 높이의 절반만 표면 위로 남긴다(홈 바닥이 표면보다 위에 있어야 홈이 그대로 보인다).
        const seat = new THREE.Vector3(s.x, s.y, s.z).addScaledVector(axis, s.sunk ? -dims.headHeight / 2 : 0);
        const owner = partOf(s.owner);
        out.push({ ...screwAt(seat, axis, s.size, owner, owner, groupOf(s), s.material ?? 'polishedSteel'), sunk: s.sunk });
        break;
      }
      case 'steadyPin':
        out.push({
          kind: 'steadyPin', diameter: 2 * s.r, length: s.length,
          groupId: groupOf(s), owner: partOf(s.owner), mount: partOf(s.owner), coOwners: [], material: s.material ?? 'pinion',
          geometryKey: `pin:${s.r}:${s.length}`,
          createGeometry: (segments) => createPinGeometry(s.r, s.length, segments),
          position: new THREE.Vector3(s.x, s.y, s.z), axis: axisOf(s), spin: 0, scale: 1, pullOut: 0,
        });
        break;
      case 'pillar': {
        const length = Math.abs(s.zTop - s.zBottom);
        out.push({
          kind: 'pillar', diameter: 2 * s.r, length,
          groupId: groupOf(s), owner: partOf(s.owner), mount: partOf(s.owner), coOwners: [], material: s.material ?? 'pinion',
          geometryKey: `pillar:${s.r}:${length.toFixed(3)}`,
          createGeometry: (segments) => createPillarGeometry(s.r, length, segments),
          position: new THREE.Vector3(s.x, s.y, (s.zTop + s.zBottom) / 2),
          axis: new THREE.Vector3(0, 0, 1), spin: 0, scale: 1, pullOut: 0,
        });
        break;
      }
      case 'stud':
        out.push({
          kind: 'stud', diameter: 2 * s.r, length: s.height,
          groupId: groupOf(s), owner: partOf(s.owner), mount: partOf(s.owner), coOwners: [], material: s.material ?? 'pinion',
          geometryKey: `stud:${s.r.toFixed(3)}:${s.height.toFixed(3)}:${s.plain ?? false}`,
          createGeometry: (segments) => createStudGeometry(s.r, s.height, segments, s.plain),
          position: new THREE.Vector3(s.x, s.y, s.z), axis: axisOf(s), spin: 0, scale: 1, pullOut: 0,
        });
        break;
      case 'washer':
        out.push({
          kind: 'washer', diameter: 2 * s.rOuter, length: s.thickness,
          groupId: groupOf(s), owner: partOf(s.owner), mount: partOf(s.owner), coOwners: [], material: s.material ?? 'polishedSteel',
          geometryKey: `washer:${s.rInner}:${s.rOuter}:${s.thickness}`,
          createGeometry: (segments) => createWasherGeometry(s.rInner, s.rOuter, s.thickness, segments),
          position: new THREE.Vector3(s.x, s.y, s.z), axis: axisOf(s), spin: 0, scale: 1, pullOut: 0,
        });
        break;
    }
  }
  return out;
}

/** 머리 밑면 중심이 seat에 놓이는 나사 인스턴스. */
function screwAt(
  seat: THREE.Vector3, axis: THREE.Vector3, size: ScrewSize, owner: PartEntry, mount: PartEntry, groupId: GroupId,
  material: keyof WatchMaterials,
): ResolvedHardware {
  const dims = SCREW_SIZES[size];
  const total = dims.headHeight + dims.length;
  return {
    kind: 'screw', screwSize: size, diameter: 2 * dims.headRadius, length: total,
    groupId, owner, mount, coOwners: [], material,
    geometryKey: `screw:${size}`,
    createGeometry: (segments) => createScrewGeometry(dims, segments),
    position: seat, axis, spin: slotSpin(seat.x, seat.y, seat.z), scale: 1,
    pullOut: total * SCREW_PULL_OUT,
  };
}

/**
 * 판(플레이트·브릿지) partId에 박힌 하드웨어가 앉을 자리를 판 로컬 좌표로 뽑는다. zCenter는 판 두께 중심의 z다.
 * - 그 판에 mount된 보석: 샤통이 있으면 샤통, 없으면 스톤 지름의 카운터보어. 바닥은 스톤 밑면이고, 바닥 가운데를
 *   피벗 구멍(그 축의 아버 몸통이 지나면 그 굵기에 맞춘다)으로 뚫는다. 판 중심면에서 보석이 놓인 쪽 면으로 연다.
 * - 그 판이 owner인 묻힌(sunk) 나사: 머리 지름의 카운터싱크. 바닥은 머리 밑면이고 축부 구멍이 판을 관통한다.
 */
export function plateSeats(resolved: readonly ResolvedHardware[], partId: string, zCenter: number): PlateSeat[] {
  const seats = new Map<string, PlateSeat>();
  for (const h of resolved) {
    if ((h.kind === 'jewel' || h.kind === 'chaton') && h.mount.id === partId) {
      const { x, y, z } = h.position;
      const side = z >= zCenter ? 1 : -1;
      const arbor = resolved.find((a) => a.kind === 'arbor' && q(a.position.x) === q(x) && q(a.position.y) === q(y)
        && Math.abs(a.position.z - z) <= a.length / 2 + COORD_STEP);
      const key = `${q(x)},${q(y)},${q(z)}`;
      const radius = h.diameter / 2 + SEAT_FIT_CLEARANCE;
      const prev = seats.get(key);
      // 보석과 샤통이 같은 자리에 앉는다 — 큰 쪽(샤통) 지름으로 판다.
      if (prev) prev.radius = Math.max(prev.radius, radius);
      else {
        seats.set(key, {
          x, y, side, radius,
          floor: z - zCenter - side * JEWEL_PROPORTIONS.halfThickness * h.scale,
          holeRadius: h.sleeve && arbor ? arbor.diameter / 2 + SLEEVE_GAP
            : Math.max(SEAT_HOLE_RATIO * h.scale, arbor ? arbor.diameter / 2 + SEAT_ARBOR_CLEARANCE : 0),
        });
      }
    } else if (h.kind === 'screw' && h.sunk && h.owner.id === partId) {
      const dims = SCREW_SIZES[h.screwSize!];
      seats.set(`${q(h.position.x)},${q(h.position.y)},${q(h.position.z)}`, {
        x: h.position.x, y: h.position.y, side: h.axis.z > 0 ? 1 : -1,
        radius: dims.headRadius + SEAT_FIT_CLEARANCE,
        floor: h.position.z - zCenter,
        holeRadius: dims.shankRadius + SEAT_FIT_CLEARANCE,
      });
    }
  }
  // 판 반대쪽 면의 같은 자리에 다른 보석이나 스터드가 박히면(앞 플레이트의 요일 축과 미닛 휠 스터드) 관통 구멍 없이 막힌 자리로 판다.
  const list = [...seats.values()];
  const studs = resolved.filter((h) => h.kind === 'stud' && Math.abs(h.position.z - zCenter) < 1).map((h) => ({
    x: h.position.x, y: h.position.y, side: h.position.z >= zCenter ? 1 : -1, radius: h.diameter / 2,
  }));
  for (const a of list) {
    if ([...list, ...studs].some((b) => b.side !== a.side && Math.hypot(b.x - a.x, b.y - a.y) < a.radius + b.radius)) a.holeRadius = 0;
  }
  return list;
}

/**
 * 하드웨어 배치 세트 하나. 스펙의 좌표는 group의 로컬 좌표다.
 * 정적 세트의 group은 무브먼트 그룹에, 로컬 세트의 group은 움직이는 부모 오브젝트에 붙는다.
 */
export class HardwareSet {
  /** 이 세트의 InstancedMesh 배치들이 들어가는 그룹. */
  readonly group = new THREE.Group();
  readonly specs: HardwareSpec[] = [];

  /** @param local 움직이는 부모에 붙는 로컬 세트인지. */
  constructor(readonly local: boolean) {}

  add(...specs: HardwareSpec[]): void {
    this.specs.push(...specs);
  }
}

/** 감춘 인스턴스의 크기. 한 점으로 줄여 그려지지도 눌리지도 않게 한다. */
const HIDDEN_SCALE = new THREE.Vector3(0, 0, 0);

interface Placement {
  item: HardwareItem;
  /** 분해 0일 때의 인스턴스 행렬. */
  base: THREE.Matrix4;
  /** 분해 1일 때의 추가 이동(세트 좌표). */
  travel: THREE.Vector3;
  /** 부품에서 빠지는 방향과 거리(나사만 0이 아니다). */
  pull: THREE.Vector3;
}

/**
 * 무브먼트의 모든 인스턴스 하드웨어를 관리한다.
 * 조립 중에 add()/localSet()으로 스펙을 모으고, 부품 목록이 확정된 뒤 build()를 한 번 호출한다.
 * 불변식: InstancedMesh 인스턴스 1개 = 물리 부품 1개.
 */
export class HardwareRegistry {
  /** 무브먼트 좌표에 고정된 정적 세트. group을 무브먼트 그룹에 붙여 쓴다. */
  readonly staticSet = new HardwareSet(false);
  /** build() 이후 채워지는 전 인스턴스 목록. */
  readonly items: HardwareItem[] = [];
  /** build() 이후 채워지는 전 배치 목록. */
  readonly batches: HardwareBatch[] = [];

  private readonly sets: HardwareSet[] = [this.staticSet];
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly placements: Placement[] = [];
  private readonly itemsByMesh = new Map<THREE.Object3D, HardwareItem[]>();
  /** build()가 풀어 낸 정적 세트의 인스턴스 목록(자리 유도용). */
  private staticResolved: ResolvedHardware[] = [];

  constructor(
    private readonly mats: WatchMaterials,
    private readonly segments: number = DEFAULT_HARDWARE_SEGMENTS,
  ) {}

  /** 정적 세트에 스펙을 추가한다(무브먼트 좌표). */
  add(...specs: HardwareSpec[]): void {
    this.staticSet.add(...specs);
  }

  /**
   * 움직이는 부모(투르비용 케이지 등)에 붙는 로컬 세트를 만든다. 스펙 좌표는 부모의 로컬 좌표이고,
   * 인스턴스는 부모의 회전·이동을 그대로 따라간다.
   */
  localSet(parent: THREE.Object3D): HardwareSet {
    const set = new HardwareSet(true);
    parent.add(set.group);
    this.sets.push(set);
    return set;
  }

  /** 모은 스펙을 풀어 InstancedMesh 배치를 만든다. owner id는 parts에서 찾는다. */
  build(parts: readonly PartEntry[]): void {
    const byId = new Map(parts.map((p) => [p.id, p]));
    const partOf = (id: string): PartEntry => {
      const part = byId.get(id);
      if (!part) throw new Error(`하드웨어 owner '${id}'에 해당하는 부품이 없다`);
      return part;
    };
    const rot = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    const zAxis = new THREE.Vector3(0, 0, 1);

    for (const set of this.sets) {
      const groups = new Map<string, ResolvedHardware[]>();
      const resolved = resolveHardware(set.specs, partOf);
      if (set === this.staticSet) this.staticResolved = resolved;
      for (const r of resolved) {
        const key = `${r.kind}|${r.geometryKey}|${r.material}|${r.groupId}`;
        const list = groups.get(key) ?? [];
        list.push(r);
        groups.set(key, list);
      }
      for (const list of groups.values()) {
        const first = list[0];
        let geometry = this.geometries.get(first.geometryKey);
        if (!geometry) {
          geometry = first.createGeometry(this.segments);
          this.geometries.set(first.geometryKey, geometry);
        }
        const mesh = new THREE.InstancedMesh(geometry, this.mats[first.material], list.length);
        mesh.name = `hardware:${first.kind}:${first.groupId}`;
        // 단면 뷰에서 인스턴스 일부만 클리핑돼도 전체 InstancedMesh가 컬링되지 않도록 한다.
        mesh.frustumCulled = false;
        const items: HardwareItem[] = [];
        list.forEach((r, index) => {
          rot.setFromUnitVectors(zAxis, r.axis).multiply(spin.setFromAxisAngle(zAxis, r.spin));
          const base = new THREE.Matrix4().compose(r.position, rot, new THREE.Vector3(r.scale, r.scale, r.scale));
          mesh.setMatrixAt(index, base);
          const item: HardwareItem = {
            kind: r.kind, screwSize: r.screwSize, diameter: r.diameter, length: r.length,
            groupId: r.groupId, owner: r.owner, mount: r.mount, coOwners: r.coOwners, mesh, index,
          };
          items.push(item);
          // 정적 세트는 박힌 부품의 분해 이동을 따라가고, 로컬 세트는 부모와 함께 움직이므로 나사 빠짐만 더한다.
          const pull = r.axis.clone().multiplyScalar(r.pullOut);
          const travel = pull.clone();
          if (!set.local) travel.add(r.mount.explodeOffset);
          this.placements.push({ item, base, travel, pull });
        });
        mesh.instanceMatrix.needsUpdate = true;
        set.group.add(mesh);
        this.items.push(...items);
        this.itemsByMesh.set(mesh, items);
        this.batches.push({ mesh, kind: first.kind, groupId: first.groupId });
      }
    }
  }

  /**
   * build() 이후: 판(플레이트·브릿지) partId에 박힌 하드웨어가 앉을 자리(판 로컬 좌표). zCenter는 판 두께 중심의 z다.
   * 판 형상은 이 자리를 파야 하므로 build() 뒤에 만든다.
   */
  seatsOf(partId: string, zCenter: number): PlateSeat[] {
    return plateSeats(this.staticResolved, partId, zCenter);
  }

  /** 레이캐스트 결과(object, instanceId)에 해당하는 하드웨어 인스턴스. 하드웨어가 아니면 undefined. */
  itemAt(object: THREE.Object3D, instanceId: number | undefined): HardwareItem | undefined {
    if (instanceId === undefined) return undefined;
    return this.itemsByMesh.get(object)?.[instanceId];
  }

  /**
   * 분해 뷰 진행도(0~1, 이징 적용된 값)를 반영한다. 정적 세트의 하드웨어는 자기가 박힌 부품(대개 owner)의
   * 분해 이동을 따라가고, 나사는 자기 축 방향으로 조금 더 빠진다.
   */
  setExplode(e: number): void {
    const m = new THREE.Matrix4();
    for (const { item, base, travel } of this.placements) {
      m.copy(base);
      m.elements[12] += travel.x * e;
      m.elements[13] += travel.y * e;
      m.elements[14] += travel.z * e;
      item.mesh.setMatrixAt(item.index, m);
    }
    this.touchBatches();
  }

  /**
   * 층별 분해를 반영한다. 정적 세트의 하드웨어는 박힌 부품이 드는 층을 따라 시계의 축 방향으로만 움직인다.
   * place는 부품마다 옮길 거리(mm)와 나사가 빠진 거리(mm)를 주고, 감출 부품이면 null을 준다.
   */
  setLayers(place: (mount: PartEntry) => { z: number; pull: number } | null): void {
    const m = new THREE.Matrix4();
    for (const { item, base, pull } of this.placements) {
      if (item.mesh.parent !== this.staticSet.group) continue;
      const at = place(item.mount);
      m.copy(base);
      if (at) {
        const out = Math.min(1, at.pull / Math.max(pull.length(), 1e-6));
        m.elements[12] += pull.x * out;
        m.elements[13] += pull.y * out;
        m.elements[14] += pull.z * out + at.z;
      } else m.scale(HIDDEN_SCALE);
      item.mesh.setMatrixAt(item.index, m);
    }
    this.touchBatches();
  }

  private touchBatches(): void {
    for (const { mesh } of this.batches) {
      mesh.instanceMatrix.needsUpdate = true;
      // 레이캐스트(피킹)가 옮겨진 인스턴스를 놓치지 않게 캐시된 경계를 버린다.
      mesh.boundingSphere = null;
      mesh.boundingBox = null;
    }
  }
}
