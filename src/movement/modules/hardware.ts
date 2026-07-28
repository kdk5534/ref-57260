// 각 기구 모듈이 자신의 회전 아버·레버 피벗 좌표에서 보석(루비)·나사 위치를 뽑아내는 공용 헬퍼.
import * as THREE from 'three';

/** InstancedMesh로 그리는 루비 보석 하나의 배치(mm). r은 보석 반지름. */
export interface JewelPlacement { x: number; y: number; z: number; r: number }

/** InstancedMesh로 그리는 고정 나사 하나의 배치(mm). back이면 뒤쪽(−Z 방향) 나사 지오메트리를 쓴다. */
export interface ScrewPlacement { x: number; y: number; z: number; back?: boolean }

/**
 * 회전 아버 목록에서 "아버마다 상하 보석 1개씩"을 뽑는다(실물 관행).
 * zTop/zBottom은 그 모듈의 z 슬라이스 띠 양 끝(다음 부품과 부딪히지 않는 바깥쪽)이다.
 */
export function arborJewels(
  positions: ReadonlyArray<{ x: number; y: number }>,
  zTop: number, zBottom: number, r = 1.0,
): JewelPlacement[] {
  const out: JewelPlacement[] = [];
  for (const p of positions) {
    out.push({ x: p.x, y: p.y, z: zTop, r });
    out.push({ x: p.x, y: p.y, z: zBottom, r });
  }
  return out;
}

/** 레버·점퍼·스프링 피벗 목록에서 고정 나사 1개씩을 뽑는다(실물 관행: 피벗대 하나에 나사 하나). */
export function pivotScrews(
  positions: ReadonlyArray<{ x: number; y: number }>,
  z: number, back = false,
): ScrewPlacement[] {
  return positions.map((p) => ({ x: p.x, y: p.y, z, back }));
}

function keyOf(j: JewelPlacement): string {
  return `${Math.round(j.x * 100)}:${Math.round(j.y * 100)}:${Math.round(j.z * 100)}`;
}

/** 좌표를 0.01mm 단위로 반올림해 중복 좌표를 제거한다(여러 모듈이 같은 아버를 공유할 때 발생). */
export function dedupeJewels(list: readonly JewelPlacement[]): JewelPlacement[] {
  const seen = new Set<string>();
  const out: JewelPlacement[] = [];
  for (const j of list) {
    const k = keyOf(j);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(j);
  }
  return out;
}

function screwKeyOf(s: ScrewPlacement): string {
  return `${Math.round(s.x * 100)}:${Math.round(s.y * 100)}:${Math.round(s.z * 100)}:${s.back ? 1 : 0}`;
}

export function dedupeScrews(list: readonly ScrewPlacement[]): ScrewPlacement[] {
  const seen = new Set<string>();
  const out: ScrewPlacement[] = [];
  for (const s of list) {
    const k = screwKeyOf(s);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

export type Vec2Like = THREE.Vector2 | { x: number; y: number };
