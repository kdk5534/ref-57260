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

/** 캔버스로 CanvasTexture를 만든다 (색공간·anisotropy 기본 설정 포함). */
export function makeTexture(c: DialCanvas): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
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

/** mm 글자 높이로 캔버스 폰트 문자열을 만든다. */
export function fontMM(c: DialCanvas, mm: number, family = 'sans-serif', weight = ''): string {
  return `${weight ? `${weight} ` : ''}${Math.max(1, Math.round(mmPx(c, mm)))}px ${family}`;
}

/** 중심 (cx,cy) 둘레 시계 각도 deg 자리에 원주 방향으로 글자를 찍는다(아래 반원은 뒤집어 바로 읽히게). */
export function ringText(
  c: DialCanvas, cx: number, cy: number, r: number, deg: number, text: string, opts: TextOptions = {},
): void {
  const [x, y] = polarMM(cx, cy, r, deg);
  const a = ((deg % 360) + 360) % 360;
  drawText(c, x, y, text, { ...opts, rotateDeg: a > 90 && a < 270 ? a - 180 : a });
}

/** 폭 maxW(mm)에 들어가도록 글자 크기를 줄여 찍는다. */
export function fitText(
  c: DialCanvas, x: number, y: number, text: string, sizeMM: number, maxW: number, opts: TextOptions & { family?: string } = {},
): void {
  const family = opts.family ?? 'sans-serif';
  c.ctx.font = fontMM(c, sizeMM, family);
  const w = c.ctx.measureText(text).width;
  const limit = mmPx(c, maxW);
  const size = w > limit ? (sizeMM * limit) / w : sizeMM;
  drawText(c, x, y, text, { ...opts, font: fontMM(c, size, family) });
}

/** 다이얼 좌표 영역을 바탕색으로 칠한다(아틀라스 여백 번짐 몫 0.2mm를 더 칠한다). */
export function fillRegion(c: DialCanvas, r: { x: number; y: number; w: number; h: number }, color: string): void {
  const pad = 0.2;
  const [px, py] = toPx(c, r.x - r.w / 2 - pad, r.y + r.h / 2 + pad);
  c.ctx.fillStyle = color;
  c.ctx.fillRect(px, py, mmPx(c, r.w + 2 * pad), mmPx(c, r.h + 2 * pad));
}

/** 아틀라스 칸 하나(다이얼 좌표의 영역과 아틀라스 안 자리, mm). */
export interface AtlasCell {
  region: { key: string; x: number; y: number; w: number; h: number };
  ax: number; ay: number;
}

/**
 * 값 글자 아틀라스. 칸마다 내용 키를 기억해 바뀐 칸만 다시 그리고, 바뀐 칸이 있을 때만 텍스처를 올린다.
 * 칸 안에서는 다이얼 mm 좌표 그대로 그린다(그리기 함수가 정적 인쇄와 같은 helper를 쓴다).
 */
export interface LiveAtlasPainter {
  texture: THREE.CanvasTexture;
  /** 바뀐 칸만 그리고 그 수를 돌려준다. force면 전부 그린다. */
  paint(content: Record<string, string[]>, force?: boolean): number;
}

export function createLiveAtlasPainter(
  atlas: { width: number; height: number; cells: readonly AtlasCell[] },
  pxPerMM: number,
  /** 칸을 그린다. 바탕은 영역보다 0.2mm 넓게 칠해야 한다(fillRegion). */
  paintCell: (c: DialCanvas, region: AtlasCell['region'], lines: string[]) => void,
): LiveAtlasPainter {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(atlas.width * pxPerMM);
  canvas.height = Math.ceil(atlas.height * pxPerMM);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D 캔버스 컨텍스트를 만들 수 없다.');
  // 다이얼 좌표용 가상 캔버스: toPx가 (x + H)·s, (H − y)·s를 내므로 칸마다 평행 이동만 더한다.
  const H = 50;
  const view: DialCanvas = { canvas, ctx, halfMM: H, sizePx: 2 * H * pxPerMM };
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  const last = new Map<string, string>();
  return {
    texture,
    paint(content, force = false): number {
      let changed = 0;
      for (const cell of atlas.cells) {
        const r = cell.region;
        const lines = content[r.key] ?? [];
        const key = lines.join('|');
        if (!force && last.get(r.key) === key) continue;
        last.set(r.key, key);
        changed += 1;
        const x0 = r.x - r.w / 2;
        const y1 = r.y + r.h / 2;
        ctx.save();
        ctx.beginPath();
        // 칸 사이 여백의 절반까지 바탕을 넓혀 칠한다 — 밉맵이 투명한 여백을 섞어 테두리가 어두워지지 않게.
        const bleed = 0.2;
        ctx.rect((cell.ax - bleed) * pxPerMM, (cell.ay - bleed) * pxPerMM, (r.w + 2 * bleed) * pxPerMM, (r.h + 2 * bleed) * pxPerMM);
        ctx.clip();
        ctx.translate((cell.ax - x0 - H) * pxPerMM, (cell.ay + y1 - H) * pxPerMM);
        paintCell(view, r, lines);
        ctx.restore();
      }
      if (changed > 0) texture.needsUpdate = true;
      return changed;
    },
  };
}
