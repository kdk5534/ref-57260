// 다이얼 문자판을 그리는 CanvasTexture 유틸리티 모음 (좌표는 mm, 시계 각도 0=12시·시계방향)
import * as THREE from 'three';

export interface DialCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** 캔버스가 담는 절반 폭(mm). 다이얼 반지름(40)보다 살짝 크게 잡아 여백을 둔다. */
  halfMM: number;
  sizePx: number;
}

/** 새 오프스크린 캔버스를 만든다. */
export function createDialCanvas(sizePx: number, halfMM: number): DialCanvas {
  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D 캔버스 컨텍스트를 만들 수 없다.');
  return { canvas, ctx, halfMM, sizePx };
}

/** mm 좌표(Y-up)를 캔버스 픽셀 좌표(Y-down)로 변환한다. */
export function toPx(c: DialCanvas, xmm: number, ymm: number): [number, number] {
  const s = c.sizePx / (2 * c.halfMM);
  return [(xmm + c.halfMM) * s, (c.halfMM - ymm) * s];
}

/** mm 스칼라 길이를 픽셀 길이로 변환한다. */
export function mmPx(c: DialCanvas, mm: number): number {
  return (mm * c.sizePx) / (2 * c.halfMM);
}

/** 시계 각도(0=12시, 시계방향, deg)와 중심·반지름으로 mm 좌표를 구한다. */
export function polarMM(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + r * Math.sin(rad), cy + r * Math.cos(rad)];
}

/**
 * 지오메트리 position 속성을 기준으로 uv를 다시 계산한다.
 * ExtrudeGeometry/ShapeGeometry의 기본 uv는 정규화되지 않은 원좌표라 텍스처가 깨지므로
 * toPx와 같은 규약(mm → [0,1], Y 반전 없음)으로 다시 맞춘다.
 */
export function remapDiskUV(geo: THREE.BufferGeometry, halfMM: number): void {
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv[i * 2] = (x + halfMM) / (2 * halfMM);
    uv[i * 2 + 1] = (y + halfMM) / (2 * halfMM);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** 캔버스로 CanvasTexture를 만든다 (색공간·anisotropy 기본 설정 포함). */
export function makeTexture(c: DialCanvas): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export interface TickOptions {
  color?: string;
  lineWidth?: number;
  /** 이 배수마다 굵고 길게 그린다 (0이면 전부 동일). */
  majorEvery?: number;
  majorLineWidth?: number;
  majorROuter?: number;
}

/** 중심 (cx,cy) 둘레에 방사형 눈금을 그린다. count는 startDeg~endDeg 구간 안의 눈금 개수(끝 포함 여부는 inclusive로 조절). */
export function drawTicks(
  c: DialCanvas, cx: number, cy: number, rOuter: number, rInner: number,
  startDeg: number, endDeg: number, count: number, inclusive: boolean, opts: TickOptions = {},
): void {
  const { ctx } = c;
  const color = opts.color ?? '#2a2a2a';
  const lineWidth = opts.lineWidth ?? 2;
  const majorEvery = opts.majorEvery ?? 0;
  const majorLineWidth = opts.majorLineWidth ?? lineWidth * 2.2;
  const majorROuter = opts.majorROuter ?? rOuter;
  const steps = inclusive ? count : count;
  for (let i = 0; i <= steps; i += 1) {
    if (!inclusive && i === steps) break;
    const t = steps === 0 ? 0 : i / count;
    const deg = startDeg + (endDeg - startDeg) * t;
    const isMajor = majorEvery > 0 && i % majorEvery === 0;
    const [ox, oy] = polarMM(cx, cy, isMajor ? majorROuter : rOuter, deg);
    const [ix, iy] = polarMM(cx, cy, rInner, deg);
    const [px0, py0] = toPx(c, ix, iy);
    const [px1, py1] = toPx(c, ox, oy);
    ctx.strokeStyle = color;
    ctx.lineWidth = mmPx(c, isMajor ? majorLineWidth : lineWidth);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px0, py0);
    ctx.lineTo(px1, py1);
    ctx.stroke();
  }
}

export interface StrokeOptions {
  color?: string;
  lineWidth?: number;
  dash?: number[];
}

/** 원 외곽선. */
export function drawCircle(c: DialCanvas, cx: number, cy: number, r: number, opts: StrokeOptions = {}): void {
  const { ctx } = c;
  const [px, py] = toPx(c, cx, cy);
  ctx.beginPath();
  ctx.arc(px, py, mmPx(c, r), 0, Math.PI * 2);
  ctx.setLineDash(opts.dash ? opts.dash.map((d) => mmPx(c, d)) : []);
  ctx.strokeStyle = opts.color ?? '#2a2a2a';
  ctx.lineWidth = mmPx(c, opts.lineWidth ?? 0.3);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** 채워진 원. */
export function fillCircle(c: DialCanvas, cx: number, cy: number, r: number, color: string): void {
  const { ctx } = c;
  const [px, py] = toPx(c, cx, cy);
  ctx.beginPath();
  ctx.arc(px, py, mmPx(c, r), 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** 호(둥근 선) 하나를 시계 각도 규약으로 그린다. */
export function strokeArc(
  c: DialCanvas, cx: number, cy: number, r: number, startDeg: number, endDeg: number, opts: StrokeOptions = {},
): void {
  const { ctx } = c;
  const segs = Math.max(4, Math.round(Math.abs(endDeg - startDeg) / 4));
  ctx.beginPath();
  for (let i = 0; i <= segs; i += 1) {
    const deg = startDeg + ((endDeg - startDeg) * i) / segs;
    const [mx, my] = polarMM(cx, cy, r, deg);
    const [px, py] = toPx(c, mx, my);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = opts.color ?? '#2a2a2a';
  ctx.lineWidth = mmPx(c, opts.lineWidth ?? 0.4);
  ctx.stroke();
}

/** 부채꼴(파이) 게이지. frac 0~1 만큼 startDeg→endDeg 사이를 채운다. */
export function drawGaugeArc(
  c: DialCanvas, cx: number, cy: number, rOuter: number, rInner: number,
  startDeg: number, endDeg: number, frac: number,
  opts: { trackColor?: string; fillColor?: string } = {},
): void {
  const { ctx } = c;
  const clamped = Math.max(0, Math.min(1, frac));
  const drawBand = (from: number, to: number, color: string): void => {
    if (to <= from) return;
    ctx.beginPath();
    const segs = Math.max(2, Math.round(Math.abs(to - from) / 4));
    for (let i = 0; i <= segs; i += 1) {
      const deg = from + ((to - from) * i) / segs;
      const [mx, my] = polarMM(cx, cy, rOuter, deg);
      const [px, py] = toPx(c, mx, my);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    for (let i = segs; i >= 0; i -= 1) {
      const deg = from + ((to - from) * i) / segs;
      const [mx, my] = polarMM(cx, cy, rInner, deg);
      const [px, py] = toPx(c, mx, my);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  drawBand(startDeg, endDeg, opts.trackColor ?? 'rgba(0,0,0,0.12)');
  drawBand(startDeg, startDeg + (endDeg - startDeg) * clamped, opts.fillColor ?? '#b08a2e');
}

export interface TextOptions {
  font?: string;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  /** 텍스트 자체를 시계 각도로 회전(deg). */
  rotateDeg?: number;
}

/** mm 좌표에 텍스트를 찍는다. */
export function drawText(c: DialCanvas, xmm: number, ymm: number, text: string, opts: TextOptions = {}): void {
  const { ctx } = c;
  const [px, py] = toPx(c, xmm, ymm);
  ctx.save();
  ctx.translate(px, py);
  if (opts.rotateDeg) ctx.rotate((opts.rotateDeg * Math.PI) / 180);
  ctx.font = opts.font ?? `${Math.round(mmPx(c, 2.2))}px 'Times New Roman', serif`;
  ctx.fillStyle = opts.color ?? '#1c1c1c';
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = opts.baseline ?? 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** 여러 줄 텍스트 (줄 간격 mm). */
export function drawMultilineText(
  c: DialCanvas, xmm: number, ymm: number, lines: string[], lineGapMM: number, opts: TextOptions = {},
): void {
  lines.forEach((line, i) => {
    drawText(c, xmm, ymm - i * lineGapMM, line, opts);
  });
}

/** 1~12 로마 숫자. */
export function toRoman(n: number): string {
  const table: Array<[number, string]> = [
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let x = n;
  let s = '';
  for (const [v, sym] of table) {
    while (x >= v) { s += sym; x -= v; }
  }
  return s;
}

export interface DiscHole { x: number; y: number; r: number }

/**
 * 원판(구멍 포함) 지오메트리. 텍스처 uv는 remapDiskUV로 이미 맞춰 반환한다.
 * z=0이 캔버스 평면이 되도록 얇게 압출한다.
 */
export function createDiscGeometry(radius: number, thickness: number, holes: DiscHole[], halfMM: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  for (const h of holes) {
    const hole = new THREE.Path();
    hole.absarc(h.x, h.y, h.r, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 64 });
  geo.translate(0, 0, -thickness / 2);
  remapDiskUV(geo, halfMM);
  return geo;
}

export function pad2(n: number): string {
  return n < 10 ? `0${Math.floor(n)}` : `${Math.floor(n)}`;
}

/** 시:분 형태 문자열. */
export function formatHM(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

/** 시간(소수)을 h:mm 형태로. */
export function formatHoursLength(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h}h${pad2(m)}m`;
}
