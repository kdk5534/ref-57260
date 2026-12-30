// 케이스 각인(밴드 라벨·크라운 위치 글자·홀마크) 아틀라스를 캔버스로 그려 각인 재질의 색·범프 맵으로 얹는다 (브라우저 전용)
import * as THREE from 'three';
import { ENGRAVING_ATLAS } from '../geometry/caseParts';

/** 글자 회색(배경 흰색 = 표면 높이). 색 맵으로는 글자를 0.55배쯤 어둡게, 범프 맵으로는 파인 홈으로 읽힌다. */
const GLYPH_GRAY = 196;

/**
 * 각인 아틀라스를 그려 material에 map(sRGB)과 bumpMap(선형)으로 단다. 글자 바깥은 흰색이라 화이트골드 표면과
 * 색·높이가 같다. 아틀라스 배치는 지오메트리 UV와 같은 표(ENGRAVING_ATLAS)를 쓴다.
 */
export function paintCaseEngraving(material: THREE.MeshStandardMaterial): void {
  const { width, height, regions } = ENGRAVING_ATLAS;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = `rgb(${GLYPH_GRAY}, ${GLYPH_GRAY}, ${GLYPH_GRAY})`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 손으로 판 각인처럼 획 가장자리를 살짝 무르게 해 범프 경사가 계단 없이 이어지게 한다.
  ctx.filter = 'blur(1.2px)';
  for (const region of Object.values(regions)) {
    ctx.font = `600 ${Math.round(region.h * 0.74)}px "Helvetica Neue", Arial, sans-serif`;
    for (const g of region.glyphs) ctx.fillText(g.text, region.x + g.a * region.w, region.y + region.h * 0.54);
  }

  const color = new THREE.CanvasTexture(canvas);
  color.colorSpace = THREE.SRGBColorSpace;
  color.anisotropy = 4;
  const bump = new THREE.CanvasTexture(canvas);
  bump.colorSpace = THREE.NoColorSpace;
  material.map = color;
  material.bumpMap = bump;
  material.bumpScale = 3;
  material.needsUpdate = true;
}
