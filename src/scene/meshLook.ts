// 메시 하나의 겉보기(투명도·밝기·강조색)를 여러 조작부가 준 값에서 모아 정하고 재질을 갈아 끼우는 모듈
import * as THREE from 'three';

export type Drawable = THREE.Mesh | THREE.Points | THREE.Line;

export function isDrawable(obj: THREE.Object3D): obj is Drawable {
  const a = obj as unknown as { isMesh?: boolean; isPoints?: boolean; isLine?: boolean };
  return !!(a.isMesh || a.isPoints || a.isLine);
}

type Materials = THREE.Material | THREE.Material[];

interface Look {
  original: Materials;
  /** 흐리거나 물들일 때 쓰는 사본. 처음 필요할 때 만들어 다시 쓴다. */
  clone: Materials | null;
  /** 조작부마다 준 투명도(1이면 없앤다). 모두 곱한 값이 화면의 투명도다. */
  opacities: Map<object, number>;
  /** 조작부마다 준 밝기(1이면 없앤다). 모두 곱해 재질의 색을 어둡게 한다. */
  shades: Map<object, number>;
  /** 조작부마다 준 강조색. 나중에 준 것이 이긴다. */
  tints: Map<object, THREE.Color>;
}

const looks = new WeakMap<Drawable, Look>();

/** 이보다 투명하면 아예 그리지 않는다. */
const INVISIBLE = 0.004;
/** 안 보이는 메시가 함께 쓰는 재질. 사본을 만들지 않고, 그리는 목록에도 들지 않는다. */
const HIDDEN = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, visible: false });

const BLACK = new THREE.Color(0);
/** 골라서 보여 주는 강철 부품에 더하는 은은한 빛. 거울처럼 닦은 강철은 어두운 스튜디오를 비추면 검은 그림자로 보인다. */
const STEEL_GLOW = new THREE.Color(0x4c4e51);
/** 색의 가장 밝은 성분과 가장 어두운 성분이 이 비율 안에서 비슷하면 강철로 본다(금과 파란 강철을 가른다). */
const STEEL_GREY = 0.35;

/** 메시의 원래 재질을 기억한다. 재질을 바꾸는 조작부는 만들 때 자기 메시를 모두 등록해야 한다. */
export function registerLook(obj: Drawable): Look {
  let look = looks.get(obj);
  if (!look) {
    look = { original: obj.material, clone: null, opacities: new Map(), shades: new Map(), tints: new Map() };
    looks.set(obj, look);
  }
  return look;
}

/**
 * Material.clone()은 clippingPlanes 배열(과 그 안의 Plane들)을 깊은 복사한다. 단면이 나중에 켜지거나 평면이 움직여도
 * 따라오도록 원본이 물고 있는 배열 참조(scene/materials.ts의 CUTAWAY_PLANES)로 다시 이어붙인다.
 */
export function cloneMaterial<T extends THREE.Material>(m: T): T {
  const clone = m.clone() as T;
  clone.clippingPlanes = m.clippingPlanes;
  return clone;
}

const product = (values: Map<object, number>): number => [...values.values()].reduce((a, b) => a * b, 1);

/** 원래 재질에서 밝기만 다르면 그 밝기를, 투명도나 강조색도 다르면 null을 돌려준다. 묶어 그리는 쪽이 묶음을 풀지 정한다. */
export function shadeOnly(obj: Drawable): number | null {
  const look = looks.get(obj);
  if (!look || obj.material === look.original) return 1;
  return look.tints.size === 0 && obj.material !== HIDDEN && product(look.opacities) >= 0.999 ? product(look.shades) : null;
}

function applyLook(obj: Drawable, look: Look): void {
  const opacity = product(look.opacities);
  const shade = product(look.shades);
  const tint = [...look.tints.values()].at(-1);
  if (opacity >= 0.999 && shade === 1 && !tint) {
    obj.material = look.original;
    return;
  }
  if (opacity < INVISIBLE) {
    obj.material = HIDDEN;
    return;
  }
  look.clone ??= Array.isArray(look.original) ? look.original.map(cloneMaterial) : cloneMaterial(look.original);
  const originals = [look.original].flat();
  for (const [i, m] of [look.clone].flat().entries()) {
    const original = originals[i];
    const faded = opacity < 0.999;
    if (m.transparent !== (faded || original.transparent)) {
      m.transparent = faded || original.transparent;
      m.needsUpdate = true;
    }
    m.opacity = faded ? opacity : original.opacity;
    m.depthWrite = faded ? false : original.depthWrite;
    if ('color' in m) (m as THREE.MeshStandardMaterial).color.copy((original as THREE.MeshStandardMaterial).color).multiplyScalar(shade);
    if ('emissive' in m) (m as THREE.MeshStandardMaterial).emissive.copy(tint ?? (original as THREE.MeshStandardMaterial).emissive ?? BLACK);
  }
  obj.material = look.clone;
}

/** 이 메시들의 재질을 하나씩만 골라 흐린 사본을 입힌 견본. 셰이더를 미리 만드는 데 쓰며, 화면에는 넣지 않는다. */
export function fadedSamples(roots: readonly THREE.Object3D[]): THREE.Group {
  const samples = new THREE.Group();
  const seen = new Set<string>();
  for (const root of roots) {
    root.traverse((o) => {
      if (!isDrawable(o) || !(o as THREE.Mesh).isMesh || Array.isArray(o.material)) return;
      const instanced = !!(o as THREE.InstancedMesh).isInstancedMesh;
      const key = `${o.material.uuid}|${instanced}`;
      if (seen.has(key)) return;
      seen.add(key);
      const faded = cloneMaterial(o.material);
      faded.transparent = true;
      samples.add(instanced ? new THREE.InstancedMesh(o.geometry, faded, 1) : new THREE.Mesh(o.geometry, faded));
    });
  }
  return samples;
}

/** 조작부 key가 이 메시에 준 투명도를 바꾼다. */
export function setLookOpacity(obj: Drawable, key: object, opacity: number): void {
  const look = registerLook(obj);
  if (opacity >= 0.999) look.opacities.delete(key);
  else look.opacities.set(key, opacity);
  applyLook(obj, look);
}

/** 조작부 key가 이 메시에 준 밝기를 바꾼다. */
export function setLookShade(obj: Drawable, key: object, shade: number): void {
  const look = registerLook(obj);
  if (shade === 1) look.shades.delete(key);
  else look.shades.set(key, shade);
  applyLook(obj, look);
}

/** 조작부 key가 이 메시에 준 강조색을 바꾼다. null이면 거둔다. */
export function setLookTint(obj: Drawable, key: object, tint: THREE.Color | null): void {
  const look = registerLook(obj);
  look.tints.delete(key);
  if (tint) look.tints.set(key, tint);
  applyLook(obj, look);
}

/** 강철 메시면 level(0~1)만큼 은은한 빛을 더한다. 0이면 거둔다. */
export function setSteelGlow(obj: Drawable, key: object, level: number): void {
  const { color, metalness } = [registerLook(obj).original].flat()[0] as THREE.MeshStandardMaterial;
  if (!color || !metalness) return;
  const { r, g, b } = color;
  if (Math.max(r, g, b) - Math.min(r, g, b) > STEEL_GREY * Math.max(r, g, b)) return;
  setLookTint(obj, key, level > 0 ? STEEL_GLOW.clone().multiplyScalar(level) : null);
}
