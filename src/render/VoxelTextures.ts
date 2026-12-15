import * as THREE from 'three';
import { mulberry32 } from '../core/rng.ts';

export type MaterialTexKey =
  | 'rock'
  | 'sand'
  | 'metal'
  | 'crystal'
  | 'city'
  | 'molten'
  | 'plasma'
  | 'denseGas'
  | 'fluid'
  | 'air'
  | 'exotic'
  | 'paper'
  | 'filament'
  | 'higgs'
  | 'clockwork';

export interface MaterialTexBundle {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export interface VoxelTextureSet {
  bundles: Record<MaterialTexKey, MaterialTexBundle>;
  cracks: THREE.CanvasTexture[];
  dispose(): void;
}

const SIZE = 128;

function makeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function toTex(
  canvas: HTMLCanvasElement,
  color = true,
  repeat = false,
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function drawTilePoint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  draw: (px: number, py: number) => void,
  margin = 32,
) {
  for (const ox of [-SIZE, 0, SIZE]) {
    for (const oy of [-SIZE, 0, SIZE]) {
      const px = x + ox;
      const py = y + oy;
      if (px < -margin || px > SIZE + margin || py < -margin || py > SIZE + margin) continue;
      draw(px, py);
    }
  }
}

function frameBevel(ctx: CanvasRenderingContext2D, bumpCtx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, SIZE - 4, SIZE - 4);
  ctx.strokeStyle = 'rgba(20,24,45,0.10)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, SIZE - 2, SIZE - 2);
  ctx.restore();

  bumpCtx.save();
  bumpCtx.strokeStyle = '#707070';
  bumpCtx.lineWidth = 3;
  bumpCtx.strokeRect(1.5, 1.5, SIZE - 3, SIZE - 3);
  bumpCtx.restore();
}

function buildRock(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  ctx.fillStyle = '#ececec';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#929292';
  bctx.fillRect(0, 0, SIZE, SIZE);

  for (let i = 0; i < 190; i++) {
    const x = rng() * SIZE;
    const y = rng() * SIZE;
    const r = 1.6 + rng() * 5.2;
    const bright = rng() > 0.48;
    const v = bright ? 242 + Math.floor(rng() * 13) : 186 + Math.floor(rng() * 34);
    const bv = bright ? 168 + Math.floor(rng() * 45) : 95 + Math.floor(rng() * 35);
    drawTilePoint(ctx, x, y, (px, py) => {
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    });
    drawTilePoint(bctx, x, y, (px, py) => {
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.beginPath();
      bctx.arc(px, py, r, 0, Math.PI * 2);
      bctx.fill();
    });
  }
  for (let i = 0; i < 16; i++) {
    const x = rng() * SIZE;
    const y = rng() * SIZE;
    const r = 4 + rng() * 8;
    drawTilePoint(ctx, x, y, (px, py) => {
      ctx.strokeStyle = 'rgba(70,70,85,0.20)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(px, py, r + 1.2, -2.5, -0.3);
      ctx.stroke();
    });
    drawTilePoint(bctx, x, y, (px, py) => {
      bctx.fillStyle = '#585858';
      bctx.beginPath();
      bctx.arc(px, py, r * 0.8, 0, Math.PI * 2);
      bctx.fill();
      bctx.strokeStyle = '#d4d4d4';
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.arc(px, py, r, 0, Math.PI * 2);
      bctx.stroke();
    });
  }
  frameBevel(ctx, bctx);
  return { map: toTex(c, true), bumpMap: toTex(b, false) };
}

function buildSand(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, SIZE, SIZE);

  for (let row = 0; row < SIZE; row += 2) {
    const wave = Math.sin((row / SIZE) * Math.PI * 4) * 10;
    const shade = 234 + Math.round(14 * Math.sin((row / SIZE) * Math.PI * 6));
    const bShade = 140 + Math.round(55 * Math.sin((row / SIZE) * Math.PI * 6));
    ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = 0; x <= SIZE; x += 8) {
      const y = row + Math.sin((x / SIZE) * Math.PI * 2 + row * 0.1) * 4 + wave * 0.15;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    bctx.strokeStyle = `rgb(${bShade},${bShade},${bShade})`;
    bctx.lineWidth = 2.4;
    bctx.beginPath();
    for (let x = 0; x <= SIZE; x += 8) {
      const y = row + Math.sin((x / SIZE) * Math.PI * 2 + row * 0.1) * 4 + wave * 0.15;
      if (x === 0) bctx.moveTo(x, y);
      else bctx.lineTo(x, y);
    }
    bctx.stroke();
  }
  for (let i = 0; i < 420; i++) {
    const x = rng() * SIZE;
    const y = rng() * SIZE;
    const v = rng() > 0.5 ? 255 : 210;
    ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
    ctx.fillRect(x, y, 2, 2);
    const bv = rng() > 0.5 ? 190 : 105;
    bctx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bctx.fillRect(x, y, 2, 2);
  }
  frameBevel(ctx, bctx);
  return { map: toTex(c, true), bumpMap: toTex(b, false) };
}

function buildMetal(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  const grad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
  grad.addColorStop(0, '#eef2fa');
  grad.addColorStop(0.45, '#dadfeb');
  grad.addColorStop(0.55, '#ffffff');
  grad.addColorStop(1, '#dce2ee');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SIZE, SIZE);

  bctx.fillStyle = '#9c9c9c';
  bctx.fillRect(0, 0, SIZE, SIZE);

  // Widmanstatten / brushed diagonal micro-streaks
  for (let i = 0; i < 95; i++) {
    const x = rng() * SIZE;
    const y = rng() * SIZE;
    const len = 18 + rng() * 44;
    const dir = rng() > 0.35 ? 0.55 : -0.55;
    const dx = Math.cos(dir) * len;
    const dy = Math.sin(dir) * len;
    const bright = rng() > 0.4;
    ctx.strokeStyle = bright ? 'rgba(255,255,255,0.28)' : 'rgba(130,145,170,0.20)';
    ctx.lineWidth = 1 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();

    bctx.strokeStyle = bright ? 'rgba(220,220,220,0.42)' : 'rgba(95,95,95,0.38)';
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + dx, y + dy);
    bctx.stroke();
  }
  // Welded bevel plate frame & tiny rivets
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, SIZE - 8, SIZE - 8);
  bctx.strokeStyle = '#505050';
  bctx.lineWidth = 2;
  bctx.strokeRect(5, 5, SIZE - 10, SIZE - 10);
  for (const [rx, ry] of [
    [11, 11],
    [SIZE - 11, 11],
    [11, SIZE - 11],
    [SIZE - 11, SIZE - 11],
  ]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(rx, ry, 2.3, 0, Math.PI * 2);
    ctx.fill();
    bctx.fillStyle = '#e5e5e5';
    bctx.beginPath();
    bctx.arc(rx, ry, 2.6, 0, Math.PI * 2);
    bctx.fill();
  }
  return { map: toTex(c, true), bumpMap: toTex(b, false) };
}

function buildCrystal(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  ctx.fillStyle = '#eaf6ff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#989898';
  bctx.fillRect(0, 0, SIZE, SIZE);

  for (let i = 0; i < 34; i++) {
    const cx = rng() * SIZE;
    const cy = rng() * SIZE;
    const r = 10 + rng() * 24;
    const a0 = rng() * Math.PI * 2;
    const a1 = a0 + 0.7 + rng() * 0.9;
    const a2 = a1 + 0.7 + rng() * 0.9;
    const light = 224 + Math.floor(rng() * 31);
    const bl = 85 + Math.floor(rng() * 145);
    ctx.fillStyle = `rgba(${light},${Math.min(255, light + 8)},255,0.58)`;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
    ctx.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
    ctx.lineTo(cx + Math.cos(a2) * r, cy + Math.sin(a2) * r);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    bctx.fillStyle = `rgb(${bl},${bl},${bl})`;
    bctx.beginPath();
    bctx.moveTo(cx, cy);
    bctx.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
    bctx.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
    bctx.lineTo(cx + Math.cos(a2) * r, cy + Math.sin(a2) * r);
    bctx.closePath();
    bctx.fill();
    bctx.strokeStyle = '#ffffff';
    bctx.lineWidth = 1.2;
    bctx.stroke();
  }
  frameBevel(ctx, bctx);
  return { map: toTex(c, true), bumpMap: toTex(b, false) };
}

function buildCity(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  const [e, ectx] = makeCanvas();

  ctx.fillStyle = '#ede8ee';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#c8c8c8';
  bctx.fillRect(0, 0, SIZE, SIZE);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, SIZE, SIZE);

  // Horizontal story bands & cornice
  ctx.fillStyle = '#dcd4de';
  ctx.fillRect(0, 0, SIZE, 12);
  bctx.fillStyle = '#ececec';
  bctx.fillRect(0, 0, SIZE, 12);

  const cols = 4;
  const rows = 4;
  const cellW = SIZE / cols;
  const cellH = (SIZE - 14) / rows;
  for (let r = 0; r < rows; r++) {
    const sy = 14 + r * cellH;
    ctx.fillStyle = 'rgba(90,85,110,0.16)';
    ctx.fillRect(0, sy, SIZE, 2);
    bctx.fillStyle = '#858585';
    bctx.fillRect(0, sy, SIZE, 2);
    for (let col = 0; col < cols; col++) {
      const wx = col * cellW + 6;
      const wy = sy + 6;
      const ww = cellW - 12;
      const wh = cellH - 11;
      const lit = rng() > 0.34;
      ctx.fillStyle = lit ? '#fff4d2' : '#96a5bd';
      ctx.fillRect(wx, wy, ww, wh);
      bctx.fillStyle = '#484848';
      bctx.fillRect(wx, wy, ww, wh);
      if (lit) {
        ectx.fillStyle = rng() > 0.5 ? '#ffcf70' : '#ffe39d';
        ectx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
      }
    }
  }
  return {
    map: toTex(c, true),
    bumpMap: toTex(b, false),
    emissiveMap: toTex(e, true),
  };
}

function buildMolten(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  // Bright glowing lava veins underneath dark cooled basalt crust plates
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 24; i++) {
    const cx = rng() * SIZE;
    const cy = rng() * SIZE;
    const rx = 10 + rng() * 14;
    const ry = 8 + rng() * 12;
    const rot = rng() * Math.PI;
    drawTilePoint(ctx, cx, cy, (px, py) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = rng() > 0.45 ? '#6d5866' : '#856b76';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.6;
  for (let i = 0; i < 10; i++) {
    let x = rng() * SIZE;
    let y = rng() * SIZE;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 34;
      y += (rng() - 0.5) * 34;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return { map: toTex(c, true, true) };
}

function buildPlasma(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  ctx.fillStyle = '#e5e5e5';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 48; i++) {
    const x = rng() * SIZE;
    const y = rng() * SIZE;
    const r = 8 + rng() * 18;
    drawTilePoint(ctx, x, y, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 1, px, py, r);
      g.addColorStop(0, 'rgba(255,255,255,0.92)');
      g.addColorStop(0.55, 'rgba(246,246,246,0.35)');
      g.addColorStop(1, 'rgba(185,185,185,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  return { map: toTex(c, true, true) };
}

function buildDenseGas(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  ctx.fillStyle = '#ececec';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, SIZE, SIZE);

  for (let y = 0; y < SIZE; y += 6) {
    const tone = 222 + Math.round(28 * Math.sin((y / SIZE) * Math.PI * 6 + rng() * 0.4));
    const btone = 128 + Math.round(40 * Math.sin((y / SIZE) * Math.PI * 6));
    ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
    ctx.fillRect(0, y, SIZE, 7);
    bctx.fillStyle = `rgb(${btone},${btone},${btone})`;
    bctx.fillRect(0, y, SIZE, 7);
  }
  // Soft oval storm swirls
  for (let i = 0; i < 8; i++) {
    const cx = rng() * SIZE;
    const cy = rng() * SIZE;
    const rx = 14 + rng() * 18;
    const ry = 5 + rng() * 6;
    drawTilePoint(ctx, cx, cy, (px, py) => {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  return { map: toTex(c, true, true), bumpMap: toTex(b, false, true) };
}

function buildFluid(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  ctx.fillStyle = '#e8f4ff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, SIZE, SIZE);

  for (let i = 0; i < 24; i++) {
    const cx = rng() * SIZE;
    const cy = rng() * SIZE;
    const r = 10 + rng() * 18;
    drawTilePoint(ctx, cx, cy, (px, py) => {
      ctx.strokeStyle = 'rgba(255,255,255,0.52)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    drawTilePoint(bctx, cx, cy, (px, py) => {
      bctx.strokeStyle = '#d4d4d4';
      bctx.lineWidth = 2.6;
      bctx.beginPath();
      bctx.arc(px, py, r, 0, Math.PI * 2);
      bctx.stroke();
    });
  }
  return { map: toTex(c, true, true), bumpMap: toTex(b, false, true) };
}

function buildAir(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 18; i++) {
    const x = rng() * SIZE;
    const y = rng() * SIZE;
    const r = 18 + rng() * 24;
    drawTilePoint(ctx, x, y, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 2, px, py, r);
      g.addColorStop(0, 'rgba(255,255,255,0.92)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }, 44);
  }
  return { map: toTex(c, true, true) };
}

function buildExotic(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  ctx.fillStyle = '#c4c0dc';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, SIZE, SIZE);

  for (let r = 10; r < 60; r += 9) {
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, r, 0, Math.PI * 2);
    ctx.stroke();

    bctx.strokeStyle = '#cecece';
    bctx.lineWidth = 2;
    bctx.beginPath();
    bctx.arc(SIZE / 2, SIZE / 2, r, 0, Math.PI * 2);
    bctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(rng() * SIZE, rng() * SIZE, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  return { map: toTex(c, true), bumpMap: toTex(b, false) };
}

function buildPaper(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  ctx.fillStyle = '#f8f0dc';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#a0a0a0';
  bctx.fillRect(0, 0, SIZE, SIZE);

  // Ledger horizontal rules and pink margin column
  ctx.strokeStyle = 'rgba(110,145,190,0.34)';
  ctx.lineWidth = 1.2;
  for (let y = 14; y < SIZE; y += 14) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(SIZE, y);
    ctx.stroke();
    bctx.fillStyle = '#8b8b8b';
    bctx.fillRect(0, y, SIZE, 1.5);
  }
  ctx.fillStyle = 'rgba(215,92,98,0.42)';
  ctx.fillRect(20, 0, 2, SIZE);

  // Typed ledger dashes & bureaucratic red approval stamp mark
  ctx.fillStyle = 'rgba(48,54,78,0.36)';
  for (let row = 0; row < 7; row++) {
    const y = 19 + row * 14;
    if (rng() > 0.22) ctx.fillRect(28, y, 36 + rng() * 54, 2.5);
  }
  ctx.save();
  ctx.translate(SIZE * 0.72, SIZE * 0.68);
  ctx.rotate(-0.24);
  ctx.strokeStyle = 'rgba(214,68,74,0.58)';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(-18, -10, 36, 20);
  ctx.fillStyle = 'rgba(214,68,74,0.32)';
  ctx.fillRect(-12, -2, 24, 4);
  ctx.restore();
  frameBevel(ctx, bctx);
  return { map: toTex(c, true), bumpMap: toTex(b, false) };
}

function buildFilament(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  const [e, ectx] = makeCanvas();
  ctx.fillStyle = '#d4d0e8';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, SIZE, SIZE);
  ectx.fillStyle = '#14141e';
  ectx.fillRect(0, 0, SIZE, SIZE);

  const nodes = Array.from({ length: 9 }, () => ({ x: rng() * SIZE, y: rng() * SIZE }));
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const n1 = nodes[i],
        n2 = nodes[j];
      if (Math.hypot(n1.x - n2.x, n1.y - n2.y) > 76) continue;
      for (const targetCtx of [ctx, ectx]) {
        targetCtx.strokeStyle = targetCtx === ectx ? 'rgba(220,240,255,0.75)' : 'rgba(255,255,255,0.72)';
        targetCtx.lineWidth = targetCtx === ectx ? 2.2 : 3.2;
        targetCtx.beginPath();
        targetCtx.moveTo(n1.x, n1.y);
        targetCtx.lineTo(n2.x, n2.y);
        targetCtx.stroke();
      }
      bctx.strokeStyle = '#d8d8d8';
      bctx.lineWidth = 3;
      bctx.beginPath();
      bctx.moveTo(n1.x, n1.y);
      bctx.lineTo(n2.x, n2.y);
      bctx.stroke();
    }
  }
  for (const n of nodes) {
    drawTilePoint(ctx, n.x, n.y, (px, py) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
    drawTilePoint(ectx, n.x, n.y, (px, py) => {
      ectx.fillStyle = '#ffffff';
      ectx.beginPath();
      ectx.arc(px, py, 5, 0, Math.PI * 2);
      ectx.fill();
    });
  }
  return { map: toTex(c, true, true), bumpMap: toTex(b, false, true), emissiveMap: toTex(e, true, true) };
}

function buildHiggs(rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  const grad = ctx.createRadialGradient(SIZE / 2, SIZE / 2, 6, SIZE / 2, SIZE / 2, SIZE * 0.7);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.5, '#dff6ff');
  grad.addColorStop(1, '#c9ccf2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#929292';
  bctx.fillRect(0, 0, SIZE, SIZE);

  for (let i = 0; i < 6; i++) {
    const cx = SIZE * (0.28 + rng() * 0.44);
    const cy = SIZE * (0.28 + rng() * 0.44);
    for (let r = 10; r < 52; r += 11) {
      ctx.strokeStyle = 'rgba(255,255,255,0.46)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      bctx.strokeStyle = '#cecece';
      bctx.lineWidth = 1.8;
      bctx.beginPath();
      bctx.arc(cx, cy, r, 0, Math.PI * 2);
      bctx.stroke();
    }
  }
  frameBevel(ctx, bctx);
  return { map: toTex(c, true), bumpMap: toTex(b, false) };
}

function buildClockwork(_rng: () => number): MaterialTexBundle {
  const [c, ctx] = makeCanvas();
  const [b, bctx] = makeCanvas();
  ctx.fillStyle = '#eae6de';
  ctx.fillRect(0, 0, SIZE, SIZE);
  bctx.fillStyle = '#969696';
  bctx.fillRect(0, 0, SIZE, SIZE);

  const cx = SIZE / 2;
  const cy = SIZE / 2;
  for (const r of [18, 36, 52]) {
    ctx.strokeStyle = 'rgba(95,105,130,0.34)';
    ctx.lineWidth = r === 52 ? 3 : 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    bctx.strokeStyle = '#dcdcdc';
    bctx.lineWidth = 2.5;
    bctx.beginPath();
    bctx.arc(cx, cy, r, 0, Math.PI * 2);
    bctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(50,60,90,0.45)';
    ctx.lineWidth = i % 3 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42);
    ctx.lineTo(cx + Math.cos(a) * 51, cy + Math.sin(a) * 51);
    ctx.stroke();
  }
  frameBevel(ctx, bctx);
  return { map: toTex(c, true), bumpMap: toTex(b, false) };
}

function buildCrackStage(stage: number, rng: () => number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas();
  ctx.clearRect(0, 0, SIZE, SIZE);

  const branches = 2 + stage * 2;
  const segments = 3 + stage;
  const coreWidth = 2.4 + stage * 0.7;

  // Impact pocket at center once damage progresses
  if (stage >= 1) {
    ctx.fillStyle = `rgba(255,255,255,${0.32 + stage * 0.14})`;
    ctx.beginPath();
    const r = 3.5 + stage * 2.4;
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + rng() * 0.3;
      const rad = r * (0.65 + rng() * 0.55);
      const px = SIZE / 2 + Math.cos(a) * rad;
      const py = SIZE / 2 + Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  for (let b = 0; b < branches; b++) {
    let angle = (b / branches) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    let x = SIZE / 2 + (rng() - 0.5) * 8;
    let y = SIZE / 2 + (rng() - 0.5) * 8;
    const pts: Array<[number, number]> = [[x, y]];
    const stepLen = (40 + stage * 6) / segments;
    for (let s = 0; s < segments; s++) {
      angle += (rng() - 0.5) * 0.85;
      x = Math.max(2, Math.min(SIZE - 2, x + Math.cos(angle) * stepLen));
      y = Math.max(2, Math.min(SIZE - 2, y + Math.sin(angle) * stepLen));
      pts.push([x, y]);

      // Secondary fracture fork
      if (stage >= 1 && s > 0 && rng() > 0.35) {
        const subAngle = angle + (rng() > 0.5 ? 0.75 : -0.75);
        const sx = Math.max(2, Math.min(SIZE - 2, x + Math.cos(subAngle) * (10 + stage * 4)));
        const sy = Math.max(2, Math.min(SIZE - 2, y + Math.sin(subAngle) * (10 + stage * 4)));
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.lineWidth = coreWidth * 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(sx, sy);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = Math.max(1.3, coreWidth * 0.65);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }
    }

    // Soft recess halo + crisp fracture line
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = coreWidth * 2.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.98)';
    ctx.lineWidth = coreWidth;
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
  }

  // Missing edge chip notches on heavily damaged blocks (stages 3-4)
  if (stage >= 3) {
    const chips = stage === 3 ? 3 : 6;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    for (let i = 0; i < chips; i++) {
      const edge = Math.floor(rng() * 4);
      const t = 14 + rng() * (SIZE - 28);
      const ex = edge === 0 ? 0 : edge === 1 ? SIZE : t;
      const ey = edge === 2 ? 0 : edge === 3 ? SIZE : t;
      const d = 6 + rng() * 7;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + (edge < 2 ? (edge === 0 ? d : -d) : d * 0.8), ey + (edge >= 2 ? (edge === 2 ? d : -d) : d * 0.8));
      ctx.lineTo(ex + (edge < 2 ? (edge === 0 ? d * 0.7 : -d * 0.7) : -d * 0.7), ey + (edge >= 2 ? (edge === 2 ? d * 0.7 : -d * 0.7) : -d * 0.7));
      ctx.closePath();
      ctx.fill();
    }
  }

  return toTex(c, true);
}

export function createVoxelTextures(): VoxelTextureSet {
  const rng = mulberry32(0x706c65);
  const bundles: Record<MaterialTexKey, MaterialTexBundle> = {
    rock: buildRock(rng),
    sand: buildSand(rng),
    metal: buildMetal(rng),
    crystal: buildCrystal(rng),
    city: buildCity(rng),
    molten: buildMolten(rng),
    plasma: buildPlasma(rng),
    denseGas: buildDenseGas(rng),
    fluid: buildFluid(rng),
    air: buildAir(rng),
    exotic: buildExotic(rng),
    paper: buildPaper(rng),
    filament: buildFilament(rng),
    higgs: buildHiggs(rng),
    clockwork: buildClockwork(rng),
  };
  const cracks = Array.from({ length: 5 }, (_, stage) => buildCrackStage(stage, rng));
  return {
    bundles,
    cracks,
    dispose() {
      for (const b of Object.values(bundles)) {
        b.map.dispose();
        b.bumpMap?.dispose();
        b.emissiveMap?.dispose();
      }
      for (const c of cracks) c.dispose();
    },
  };
}

/** Synthesizes a cozy studio light-probe environment map for PBR metal/crystal reflections. */
export function createStudioEnvMap(gpu: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(gpu);
  pmrem.compileEquirectangularShader();
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x282d52);

  const geo = new THREE.PlaneGeometry(18, 18);
  const keyMat = new THREE.MeshBasicMaterial({ color: 0xffebc6, side: THREE.DoubleSide });
  const rimMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, side: THREE.DoubleSide });
  const floorMat = new THREE.MeshBasicMaterial({ color: 0x3b355c, side: THREE.DoubleSide });

  const keyPanel = new THREE.Mesh(geo, keyMat);
  keyPanel.position.set(-7, 10, 6);
  keyPanel.lookAt(0, 0, 0);

  const rimPanel = new THREE.Mesh(geo, rimMat);
  rimPanel.position.set(8, 3, -8);
  rimPanel.lookAt(0, 0, 0);

  const floorPanel = new THREE.Mesh(geo, floorMat);
  floorPanel.position.set(0, -10, 0);
  floorPanel.lookAt(0, 0, 0);

  room.add(keyPanel, rimPanel, floorPanel);
  const envRT = pmrem.fromScene(room, 0.04);

  geo.dispose();
  keyMat.dispose();
  rimMat.dispose();
  floorMat.dispose();
  pmrem.dispose();
  return envRT.texture;
}
