// 표시 디스크의 값 글자를 캔버스 한 장에 찍고, 디스크가 보이는 창의 테두리를 다이얼 판에 긋는 인쇄 함수
import { getLang, type Lang } from '../core/i18n';
import type { DialSide } from './dialLayout';
import type { DialStructure } from './dialStructure';
import { createDialCanvas, fitText, makeTexture, mmPx, polarMM, toPx, type DialCanvas } from './dialTextures';
import { DISPLAY_DISCS, discWindows, type DiscRing } from './displayDiscs';

export type DiscColors = Readonly<Record<'ground' | DiscRing['tone'], string>>;

const DISC_PX_PER_MM = 46;
const SERIF = "'Times New Roman', serif";

/** 창 테두리를 창에서 조금 띄워 긋는다. */
export function strokeWindows(c: DialCanvas, side: DialSide, color: string): void {
  const { ctx } = c;
  const gap = 0.12;
  ctx.strokeStyle = color;
  ctx.lineWidth = mmPx(c, 0.08);
  for (const w of discWindows(side)) {
    ctx.beginPath();
    if (w.shape === 'round') ctx.arc(...toPx(c, w.x, w.y), mmPx(c, w.r! + gap), 0, Math.PI * 2);
    else {
      const [width, height] = [w.w! + 2 * gap, w.h! + 2 * gap];
      ctx.roundRect(...toPx(c, w.x - width / 2, w.y + height / 2), mmPx(c, width), mmPx(c, height), mmPx(c, w.corner! + gap));
    }
    ctx.stroke();
  }
}

function paintAtlas(c: DialCanvas, dial: DialStructure, colors: DiscColors, lang: Lang): void {
  const { ctx } = c;
  ctx.fillStyle = colors.ground;
  ctx.fillRect(0, 0, c.sizePx, c.sizePx);
  for (const d of DISPLAY_DISCS.filter((x) => x.side === dial.side)) {
    const { x, y } = dial.discAtlas.cells.get(d.key)!;
    for (const r of d.rings) {
      for (const { turn, text } of r.marks) {
        // 디스크가 turn만큼 시계 방향으로 돌면 바로 서도록, 그만큼 반대로 기울여 찍는다.
        const [mx, my] = polarMM(x, y, r.rho, r.at - turn);
        fitText(c, mx, my, typeof text === 'string' ? text : text[lang], r.size, 'r' in r.window ? 2 * r.window.r : r.window.w - 0.1, {
          color: colors[r.tone], family: SERIF, rotateDeg: -turn,
        });
      }
    }
  }
}

/** 디스크 인쇄 텍스처를 붙이고, 언어가 바뀌었을 때만 다시 찍는 함수를 돌려준다. */
export function createDiscPainter(dial: DialStructure, colors: DiscColors, canvasScale: number): () => void {
  const { half } = dial.discAtlas;
  const canvas = createDialCanvas(Math.round(2 * half * DISC_PX_PER_MM * canvasScale), half);
  const texture = makeTexture(canvas);
  dial.discMaterial.map = texture;
  let painted: Lang | null = null;
  const paint = (): void => {
    const lang = getLang();
    if (lang === painted) return;
    painted = lang;
    paintAtlas(canvas, dial, colors, lang);
    texture.needsUpdate = true;
  };
  paint();
  return paint;
}
