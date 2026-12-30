// 세운 무브먼트에서 축(아버)별 xy와 그 축에 실린 부품의 반지름·z 구간, 판·브릿지의 z 구간을 뽑는 배치 지도 추출기(테스트 전용)
import * as THREE from 'three';
import type { MovementHandle } from '../../src/movement/assembly';
import { collectSolids, updateSolids, type Solid } from './audit';

/** 축 하나에 실린 물리 부품 한 개. */
export interface AxisRider {
  id: string;
  group: string;
  /** 축에서 가장 먼 정점까지의 거리(휠이면 이끝 반지름, mm). */
  radius: number;
  z0: number;
  z1: number;
}

/** 축 하나(레지스트리 아버 또는 원점이 같은 xy에 놓인 부품 묶음). */
export interface AxisRow {
  x: number;
  y: number;
  /** 레지스트리 아버 id(없으면 빈 문자열)와 그 z 구간. */
  arbor: string;
  arborZ0: number;
  arborZ1: number;
  riders: AxisRider[];
}

/** 판·브릿지 한 장의 z 구간과 xy 상자. */
export interface PlateRow {
  id: string;
  z0: number;
  z1: number;
  box: [number, number, number, number];
}

export interface LayoutMap {
  axes: AxisRow[];
  plates: PlateRow[];
}

/** 같은 축으로 보는 xy 거리(mm). */
const SAME_AXIS = 0.02;

function radialExtent(s: Solid, x: number, y: number): number {
  const out = new Float64Array(3);
  let r2 = 0;
  for (let v = 0; v < s.index.vertexCount; v++) {
    s.worldVertex(v, out);
    r2 = Math.max(r2, (out[0] - x) ** 2 + (out[1] - y) ** 2);
  }
  return Math.sqrt(r2);
}

/**
 * 지금 자세의 배치 지도. 축은 레지스트리 아버의 xy와, 아버 없이 원점이 그 xy에 놓인 메시(배럴처럼 자체 아버를 가진 부품)에서
 * 모은다. 축에 실린 부품은 "메시 원점이 축 위(0.02mm 안)에 있고 Z로 서 있는" 물리 부품이다(레버는 피벗 나사 축에 잡힌다).
 */
export function extractLayout(movement: MovementHandle, given?: Solid[]): LayoutMap {
  const solids = given ?? collectSolids(movement);
  if (!given) updateSolids([movement.group, movement.caseGroup], solids);
  const axes: AxisRow[] = [];
  const find = (x: number, y: number): AxisRow | undefined => axes.find((a) => Math.hypot(a.x - x, a.y - y) <= SAME_AXIS);
  const axisAt = (x: number, y: number): AxisRow => {
    let row = find(x, y);
    if (!row) {
      row = { x, y, arbor: '', arborZ0: NaN, arborZ1: NaN, riders: [] };
      axes.push(row);
    }
    return row;
  };
  const origin = new THREE.Vector3();
  const zAxis = new THREE.Vector3();
  for (const s of solids) {
    if (s.meta.kind !== 'arbor') continue;
    origin.setFromMatrixPosition(s.placement);
    zAxis.setFromMatrixColumn(s.placement, 2).normalize();
    if (Math.abs(zAxis.z) < 0.999) continue;
    const row = axisAt(origin.x, origin.y);
    row.arbor = row.arbor ? `${row.arbor}+${s.id}` : s.id;
    row.arborZ0 = Math.min(Number.isNaN(row.arborZ0) ? Infinity : row.arborZ0, s.box[2]);
    row.arborZ1 = Math.max(Number.isNaN(row.arborZ1) ? -Infinity : row.arborZ1, s.box[5]);
  }
  const plates: PlateRow[] = [];
  for (const s of solids) {
    if (s.meta.kind !== 'mesh') continue;
    if (s.meta.group === 'base' || /DialPlate$/.test(s.id)) {
      plates.push({ id: s.id, z0: s.box[2], z1: s.box[5], box: [s.box[0], s.box[1], s.box[3], s.box[4]] });
      continue;
    }
    if (s.meta.group === 'case') continue;
    origin.setFromMatrixPosition(s.placement);
    zAxis.setFromMatrixColumn(s.placement, 2).normalize();
    if (Math.abs(zAxis.z) < 0.999) continue;
    // 아버 축이 아니면 배럴(자체 아버)만 새 축으로 세운다. 레버·스프링 같은 고정 부품은 축 목록을 흐리지 않게 뺀다.
    if (!find(origin.x, origin.y) && !/^(barrel|strikingBarrel|alarmBarrel)/.test(s.meta.part.id)) continue;
    const row = axisAt(origin.x, origin.y);
    row.riders.push({ id: s.id, group: s.meta.group, radius: radialExtent(s, row.x, row.y), z0: s.box[2], z1: s.box[5] });
  }
  const list = axes.sort((p, q) => p.x - q.x || p.y - q.y);
  for (const row of list) row.riders.sort((p, q) => p.z0 - q.z0 || (p.id < q.id ? -1 : 1));
  plates.sort((p, q) => p.z0 - q.z0);
  return { axes: list, plates };
}

const f = (v: number): string => (Number.isNaN(v) ? '-' : v.toFixed(2));

/** 지도를 TSV 글로 적는다(축 줄 다음에 그 축의 부품 줄이 들여 적힌다). */
export function formatLayout(map: LayoutMap): string {
  const lines: string[] = ['# 판·브릿지\tz0\tz1\tx0\ty0\tx1\ty1'];
  for (const p of map.plates) lines.push([p.id, f(p.z0), f(p.z1), ...p.box.map(f)].join('\t'));
  lines.push('# 축 x\ty\t아버\t아버 z0\t아버 z1 / 부품\t그룹\t반지름\tz0\tz1');
  for (const a of map.axes) {
    lines.push([f(a.x), f(a.y), a.arbor || '(자체 아버)', f(a.arborZ0), f(a.arborZ1)].join('\t'));
    for (const r of a.riders) lines.push(['', '', r.id, r.group, f(r.radius), f(r.z0), f(r.z1)].join('\t'));
  }
  return lines.join('\n');
}
