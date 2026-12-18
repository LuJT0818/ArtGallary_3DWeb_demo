import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/*  Small deterministic random generator so the gallery never changes  */
/* ------------------------------------------------------------------ */
function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasOf(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  return c;
}

function toTexture(canvas, { repeat = [1, 1], srgb = true, aniso = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = aniso;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  Damask wall covering                                               */
/* ------------------------------------------------------------------ */
function drawPalmette(ctx, x, y, s, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = fill;
  for (const sign of [-1, 1]) {
    // Crown petals curling outwards
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.bezierCurveTo(sign * 34, -38, sign * 72, -84, sign * 54, -112);
    ctx.bezierCurveTo(sign * 38, -136, sign * 10, -106, sign * 27, -78);
    ctx.bezierCurveTo(sign * 20, -60, sign * 8, -44, 0, -12);
    ctx.fill();
    // Wide acanthus wings
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.bezierCurveTo(sign * 48, -12, sign * 98, -36, sign * 108, -72);
    ctx.bezierCurveTo(sign * 116, -34, sign * 82, 10, sign * 42, 22);
    ctx.bezierCurveTo(sign * 26, 27, sign * 10, 20, 0, 2);
    ctx.fill();
    // Drooping lower leaves
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.bezierCurveTo(sign * 30, 26, sign * 62, 62, sign * 48, 94);
    ctx.bezierCurveTo(sign * 28, 66, sign * 12, 46, 0, 16);
    ctx.fill();
    // Small rosette curls
    ctx.beginPath();
    ctx.arc(sign * 71, 45, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sign * 96, 28, 7.5, 0, Math.PI * 2);
    ctx.fill();
    // Our fleur-de-lis side buds
    ctx.beginPath();
    ctx.moveTo(sign * 16, 70);
    ctx.bezierCurveTo(sign * 40, 58, sign * 56, 76, sign * 44, 96);
    ctx.bezierCurveTo(sign * 38, 80, sign * 26, 78, sign * 16, 86);
    ctx.fill();
  }
  // Central flame
  ctx.beginPath();
  ctx.moveTo(0, -116);
  ctx.bezierCurveTo(34, -80, 34, -32, 0, 10);
  ctx.bezierCurveTo(-34, -32, -34, -80, 0, -116);
  ctx.fill();
  // Stem drops
  ctx.beginPath();
  ctx.ellipse(0, 58, 15, 27, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 102, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -154);
  ctx.lineTo(10, -136);
  ctx.lineTo(0, -122);
  ctx.lineTo(-10, -136);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDiamond(ctx, x, y, s, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, -46);
  ctx.bezierCurveTo(18, -22, 26, -8, 0, 14);
  ctx.bezierCurveTo(-26, -8, -18, -22, 0, -46);
  ctx.fill();
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.bezierCurveTo(sign * 26, -16, sign * 50, -10, sign * 52, 8);
    ctx.bezierCurveTo(sign * 38, 2, sign * 24, 6, 0, 22);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sign * 24, 34, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 46, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function makeDamaskTexture({ repeat = [1, 1], aniso = 8 } = {}) {
  const c = canvasOf(512, 512, (ctx) => {
    ctx.fillStyle = '#50131c';
    ctx.fillRect(0, 0, 512, 512);
    const rand = rng(11);
    // Woven ground
    for (let i = 0; i < 5200; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,205,180,0.022)' : 'rgba(10,0,0,0.035)';
      ctx.fillRect(x, y, 1.4, 1.4);
    }
    // Fine ogive trellis
    ctx.strokeStyle = 'rgba(255, 200, 170, 0.055)';
    ctx.lineWidth = 1.5;
    for (let k = -512; k < 1024; k += 128) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k + 512, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(k + 512, 0);
      ctx.lineTo(k, 512);
      ctx.stroke();
    }

    const drawTiled = (fn, cx, cy, s, col, shadow) => {
      for (const ox of [-512, 0, 512]) {
        for (const oy of [-512, 0, 512]) {
          if (shadow) fn(ctx, cx + ox + 5, cy + oy + 7, s, 'rgba(14, 0, 4, 0.34)');
          fn(ctx, cx + ox, cy + oy, s, col);
        }
      }
    };

    // Large palmette repeat
    for (const [x, y] of [
      [128, 128],
      [384, 384],
    ]) {
      drawTiled(drawPalmette, x, y, 1.0, 'rgba(126, 38, 52, 0.72)', true);
      drawTiled(drawPalmette, x, y, 1.0, 'rgba(155, 58, 68, 0.16)', false);
    }
    // Small diamonds woven between
    for (const [x, y] of [
      [384, 128],
      [128, 384],
    ]) {
      drawTiled(drawDiamond, x, y, 0.92, 'rgba(120, 36, 50, 0.58)', true);
    }

    // Soft tonal breathing, kept tile-safe with mirrored gradients
    const grd = ctx.createLinearGradient(0, 0, 512, 512);
    grd.addColorStop(0, 'rgba(255,170,140,0.035)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.03)');
    grd.addColorStop(1, 'rgba(255,170,140,0.035)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 512, 512);
  });
  return toTexture(c, { repeat, aniso });
}

/* ------------------------------------------------------------------ */
/*  Warm veined marble                                                 */
/* ------------------------------------------------------------------ */
export function makeMarbleTexture({ repeat = [1, 1], aniso = 8, tone = 'cream' } = {}) {
  const c = canvasOf(512, 512, (ctx) => {
    const rand = rng(tone === 'cream' ? 31 : 77);
    ctx.fillStyle = tone === 'cream' ? '#d3bd99' : '#43161b';
    ctx.fillRect(0, 0, 512, 512);

    // Cloudy mineral patches
    for (let i = 0; i < 34; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 40 + rand() * 120;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (tone === 'cream') {
        const light = rand() > 0.5;
        g.addColorStop(0, light ? 'rgba(255,247,229,0.12)' : 'rgba(120,92,56,0.10)');
      } else {
        const light = rand() > 0.5;
        g.addColorStop(0, light ? 'rgba(190,100,95,0.12)' : 'rgba(10,0,0,0.18)');
      }
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Veins
    const veinCount = tone === 'cream' ? 10 : 14;
    for (let i = 0; i < veinCount; i++) {
      let x = rand() * 512;
      let y = -30;
      const drift = rand() < 0.5 ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const pts = [];
      for (let k = 0; k < 8; k++) {
        const nx = x + drift * (12 + rand() * 54) + (rand() - 0.5) * 40;
        const ny = y + 55 + rand() * 28;
        ctx.quadraticCurveTo(x + (rand() - 0.5) * 46, (y + ny) / 2, nx, ny);
        pts.push([nx, ny]);
        x = nx;
        y = ny;
      }
      ctx.strokeStyle =
        tone === 'cream'
          ? `rgba(112, 86, 56, ${0.10 + rand() * 0.22})`
          : `rgba(232, 176, 130, ${0.10 + rand() * 0.16})`;
      ctx.lineWidth = 0.6 + rand() * 2.6;
      ctx.lineCap = 'round';
      ctx.stroke();
      // hairline companion
      ctx.strokeStyle =
        tone === 'cream' ? 'rgba(255, 249, 235, 0.22)' : 'rgba(255, 214, 170, 0.08)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // Pores
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(40,24,10,0.045)';
      ctx.fillRect(rand() * 512, rand() * 512, 1, 1);
    }
  });
  return toTexture(c, { repeat, aniso });
}

/* ------------------------------------------------------------------ */
/*  Versailles-style parquet                                           */
/* ------------------------------------------------------------------ */
export function makeParquetTexture({ size = 1024, cells = 8, aniso = 16 } = {}) {
  const palette = ['#6b3e21', '#774826', '#5c321b', '#81522c', '#653a20', '#724423'];
  const canvas = canvasOf(size, size, (ctx, w, h) => {
    const rand = rng(2024);
    ctx.fillStyle = '#241209';
    ctx.fillRect(0, 0, w, h);
    const cell = w / cells;
    const plankW = cell * 0.27;
    const gap = 2.2;

    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const x = i * cell;
        const y = j * cell;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, cell, cell);
        ctx.clip();
        ctx.translate(x + cell / 2, y + cell / 2);
        // Draw one set of slats and clip it to the square, so every block
        // shows the classic alternating chevron of a parquet de Versailles.
        ctx.rotate(((i + j) % 2 === 0 ? 1 : -1) * (Math.PI / 4));

        const span = cell * 1.65;
        for (let k = -5; k <= 5; k++) {
          const py = k * plankW - plankW / 2;
          if (py > span || py + plankW < -span) continue;
          const base = palette[Math.floor(rand() * palette.length)];
          ctx.fillStyle = base;
          ctx.fillRect(-span, py + gap / 2, span * 2, plankW - gap);

          // Long, soft wood grain
          const lines = 5;
          for (let g = 0; g < lines; g++) {
            const gy = py + gap / 2 + (plankW - gap) * ((g + 0.5) / lines);
            ctx.beginPath();
            const phase = rand() * Math.PI * 2;
            const amp = 1.2 + rand() * 2.4;
            const freq = 0.006 + rand() * 0.01;
            for (let px = -span; px <= span; px += 16) {
              const yy = gy + Math.sin(px * freq + phase) * amp + Math.sin(px * freq * 2.3 + phase) * amp * 0.35;
              if (px === -span) ctx.moveTo(px, yy);
              else ctx.lineTo(px, yy);
            }
            ctx.strokeStyle = rand() > 0.35 ? 'rgba(28, 11, 4, 0.22)' : 'rgba(255, 205, 140, 0.10)';
            ctx.lineWidth = 0.8 + rand() * 1.1;
            ctx.stroke();
          }

          // Edge highlight and shadow to give each slat a chamfer
          const hi = ctx.createLinearGradient(0, py + gap / 2, 0, py + plankW - gap / 2);
          hi.addColorStop(0, 'rgba(255, 218, 158, 0.16)');
          hi.addColorStop(0.12, 'rgba(255, 218, 158, 0.03)');
          hi.addColorStop(0.88, 'rgba(0,0,0,0.02)');
          hi.addColorStop(1, 'rgba(0,0,0,0.30)');
          ctx.fillStyle = hi;
          ctx.fillRect(-span, py + gap / 2, span * 2, plankW - gap);
        }
        ctx.restore();
      }
    }

    // Dark joints between the square blocks
    ctx.strokeStyle = 'rgba(18, 7, 3, 0.62)';
    ctx.lineWidth = 2.5;
    for (let k = 0; k <= cells; k++) {
      ctx.beginPath();
      ctx.moveTo(k * cell, 0);
      ctx.lineTo(k * cell, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, k * cell);
      ctx.lineTo(w, k * cell);
      ctx.stroke();
    }

    // Aged varnish variation
    const grd = ctx.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, 'rgba(255, 190, 110, 0.10)');
    grd.addColorStop(0.45, 'rgba(40, 15, 4, 0.04)');
    grd.addColorStop(1, 'rgba(255, 190, 110, 0.08)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);
  });

  return toTexture(canvas, { repeat: [1, 1], aniso });
}

/* ------------------------------------------------------------------ */
/*  Fine hammered-metal / canvas micro texture (used as bump map)      */
/* ------------------------------------------------------------------ */
export function makeGrainTexture({ size = 256, seed = 7 } = {}) {
  const c = canvasOf(size, size, (ctx, w, h) => {
    const rand = rng(seed);
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 112 + Math.floor(rand() * 44);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
  return toTexture(c, { repeat: [3, 3], srgb: false, aniso: 4 });
}

/* ------------------------------------------------------------------ */
/*  Museum label (canvas for 3D plaque)                                */
/* ------------------------------------------------------------------ */
/** Wrap text for canvas: Latin words stay whole, CJK characters may break anywhere. */
function wrapLines(ctx, text, maxWidth, maxLines = 2) {
  const raw = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return [];

  const tokens = [];
  let word = '';
  const flushWord = () => {
    if (word) {
      tokens.push(word);
      word = '';
    }
  };
  for (const ch of raw) {
    if (ch === ' ') {
      flushWord();
      tokens.push(' ');
    } else if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/.test(ch)) {
      flushWord();
      tokens.push(ch);
    } else {
      word += ch;
    }
  }
  flushWord();

  const lines = [];
  let line = '';
  for (const token of tokens) {
    if (token === ' ') {
      if (line) line += ' ';
      continue;
    }
    const test = line + token;
    if (line.trim() && ctx.measureText(test).width > maxWidth) {
      lines.push(line.trim());
      line = token;
    } else {
      line = test;
    }
  }
  if (line.trim()) lines.push(line.trim());

  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.replace(/[\s,.;:，。；：、]+$/, '')}…`;
    return kept;
  }
  return lines;
}

export function makePlaqueTexture(art) {
  // Drawn in 720×340 logical units, rasterised at 512×242 (the label is < 200 CSS px wide)
  const W = 720;
  const H = 340;
  const OUT_W = 512;
  const OUT_H = 242;
  const title = String(art.title || '').trim();
  const tagline = String(art.tagline || '').trim();

  const c = canvasOf(OUT_W, OUT_H, (ctx) => {
    ctx.setTransform(OUT_W / W, 0, 0, OUT_H / H, 0, 0);
    // Deep aubergine enamel card
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#2c191a');
    g.addColorStop(0.55, '#1d1012');
    g.addColorStop(1, '#261417');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle paper/enamel grain
    const rand = rng(art.index + 41);
    for (let i = 0; i < 1100; i++) {
      ctx.fillStyle = `rgba(255,225,190,${0.012 + rand() * 0.018})`;
      ctx.fillRect(rand() * W, rand() * H, 1.4, 1.4);
    }

    // Gilt double rule
    ctx.strokeStyle = 'rgba(210, 170, 104, 0.86)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, W - 36, H - 36);
    ctx.strokeStyle = 'rgba(210, 170, 104, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(29, 29, W - 58, H - 58);

    ctx.textBaseline = 'alphabetic';
    // Number + room
    ctx.fillStyle = 'rgba(214, 177, 112, 0.95)';
    ctx.font = '600 24px Manrope, Arial, sans-serif';
    ctx.fillText(`N° ${String(art.index + 1).padStart(2, '0')}  ·  SALLE D’HONNEUR`, 54, 78);

    // Title — Latin glyphs render in Cormorant Garamond, CJK glyphs in Noto Serif SC
    ctx.fillStyle = '#f3e7d2';
    const titleFont = (size) => `600 ${size}px "Cormorant Garamond", "Noto Serif SC", Georgia, serif`;
    let size = 46;
    ctx.font = titleFont(size);
    let lines = wrapLines(ctx, title, W - 108, 2);
    while (lines.length > 2 && size > 32) {
      size -= 4;
      ctx.font = titleFont(size);
      lines = wrapLines(ctx, title, W - 108, 2);
    }
    let y = 140;
    for (const line of lines) {
      ctx.fillText(line, 54, y);
      y += size * 1.12;
    }
    const lastBaseline = lines.length ? 140 + (lines.length - 1) * size * 1.12 : 140;

    // Thin gold flourish
    const flourishY = Math.min(lastBaseline + 36, 252);
    ctx.strokeStyle = 'rgba(214, 177, 112, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(54, flourishY);
    ctx.lineTo(126, flourishY);
    ctx.stroke();
    ctx.fillStyle = 'rgba(214, 177, 112, 0.85)';
    ctx.beginPath();
    ctx.arc(136, flourishY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // One-line tagline
    if (tagline) {
      ctx.fillStyle = 'rgba(229, 209, 180, 0.86)';
      const tagFont = (s) => `500 ${s}px "Noto Serif SC", "Cormorant Garamond", Georgia, serif`;
      let tSize = 25;
      ctx.font = tagFont(tSize);
      let tLines = wrapLines(ctx, tagline, W - 108, 2);
      while (tLines.length > 2 && tSize > 19) {
        tSize -= 2;
        ctx.font = tagFont(tSize);
        tLines = wrapLines(ctx, tagline, W - 108, 2);
      }
      let ty = Math.min(flourishY + 38, 286);
      for (const line of tLines) {
        ctx.fillText(line, 54, ty);
        ty += tSize * 1.34;
      }
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  Soft grain / speckle map for large flat surfaces                   */
/* ------------------------------------------------------------------ */
export function makeSpeckleTexture({ size = 256, base = '#d6c2a2', seed = 91 } = {}) {
  const c = canvasOf(size, size, (ctx, w, h) => {
    const rand = rng(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(60,32,12,0.06)';
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
    }
  });
  return toTexture(c, { repeat: [6, 6], aniso: 8 });
}

export { rng };
