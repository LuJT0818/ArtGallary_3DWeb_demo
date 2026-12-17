/**
 * AURÉLIA regression bench
 *   node scripts/bench.mjs capture <label>   → .bench/<label>/ (5 stills + metrics.json)
 *   node scripts/bench.mjs compare <a> <b>   → PSNR / memory / draw-call / fps diff
 * Requires `npm run preview` on 127.0.0.1:4173 (override with BENCH_URL).
 */
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.env.BENCH_URL || 'http://127.0.0.1:4173/?bench=1';
const CHROME = process.env.BENCH_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = '.bench';
const STILL = { width: 1440, height: 900, dsf: 1 };
const CONFIGS = [
  { name: '1080p@100', width: 1920, height: 1080, dsf: 1 },
  { name: '1080p@150', width: 1920, height: 1080, dsf: 1.5 },
  { name: '1440p@100', width: 2560, height: 1440, dsf: 1 },
  { name: '4K@150', width: 2560, height: 1440, dsf: 1.5 },
];
const FPS_MS = 3200;

const launch = () =>
  chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--hide-scrollbars'],
  });

async function open(browser, width, height, dsf) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dsf });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.classList.contains('is-ready'), undefined, { timeout: 45000 });
  // Freeze the loop so stills and static metrics are deterministic; probeFps resumes it.
  await page.evaluate(() => window.__gallery && window.__gallery.setPaused(true));
  if (process.env.BENCH_LEGACY === '1') {
    // Reproduce the pre-optimisation resolution policy (unbounded DPR up to 1.5, no adaptive scale)
    await page.evaluate(() => {
      const g = window.__gallery;
      if (!g) return;
      g.maxBufferPixels = 1e12;
      g.pixelBudget = null;
      g.renderScale = 1;
      g.dprCap = 1.5;
      g._adaptQuality = () => {};
      g._applyRenderResolution(true);
    });
  }
  // Wait for the app reveal transition (#app opacity 0 → 1, 1.4s) to finish before any capture.
  await page.waitForFunction(
    () => {
      const a = document.querySelector('#app');
      return !!a && parseFloat(getComputedStyle(a).opacity) > 0.999;
    },
    undefined,
    { timeout: 8000 }
  );
  page._errors = errors;
  return page;
}

/* ---------- in-page probes (serialised into the browser) ---------- */
function probeStill(i) {
  const g = window.__gallery;
  const t = g.focusTimes[i];
  g.setPaused(true);
  g.intro = 0;
  g.zoom = 0;
  g.isDetail = false;
  g.hovered = -1;
  g.pointerSmooth.set(0, 0);
  g.progress = t;
  g.targetProgress = t;
  for (const e of g.artworks) {
    e.hover = 0;
    e.root.position.z = 0;
    e.root.scale.setScalar(1);
    e.spot.intensity = e.spotBase;
    e.artMat.emissiveIntensity = 0.065;
  }
  g.time = 12;
  g.dustMat.uniforms.uTime.value = 12;
  g._poseCamera(t, 0, 0, 0, 0, 0);
  g._frameCount = 0;
  if ('_reflectionDue' in g) g._reflectionDue = true;
  g.composer.render(0);
  return { t: +t.toFixed(4), pct: Math.round(t * 100) };
}

function probeMetrics() {
  const g = window.__gallery;
  g.setPaused(true);
  const info = g.renderer.info;

  // ---- draw calls / triangles for one full frame at a representative pose
  g.progress = 0.5;
  g.targetProgress = 0.5;
  g.intro = 0;
  g.zoom = 0;
  g.pointerSmooth.set(0, 0);
  g._poseCamera(0.5, 0, 0, 0, 0, 0);
  g.dustMat.uniforms.uTime.value = 12;
  g._frameCount = 0;
  if ('_reflectionDue' in g) g._reflectionDue = true;
  info.autoReset = false;
  info.reset();
  g.composer.render(0);
  const calls = info.render.calls;
  const triangles = info.render.triangles;
  const points = info.render.points;
  // Resting frame (camera + hover settled): no mirror refresh should happen
  g._frameCount = 1;
  if ('_reflectionDue' in g) g._reflectionDue = false;
  info.reset();
  g.composer.render(0);
  const restCalls = info.render.calls;
  const restTriangles = info.render.triangles;
  g._frameCount = 0;
  info.autoReset = true;

  let meshes = 0,
    instanced = 0,
    instances = 0,
    lights = 0,
    shadowLights = 0;
  g.scene.traverse((o) => {
    if (o.isLight) {
      lights++;
      if (o.castShadow) shadowLights++;
    }
    if (o.isMesh) {
      meshes++;
      if (o.isInstancedMesh) {
        instanced++;
        instances += o.count;
      }
    }
  });

  // ---- VRAM estimate (bytes) ----
  const HALF = 1016;
  const rtBytes = (rt, opts = {}) => {
    if (!rt) return 0;
    const px = rt.width * rt.height;
    const samples = opts.samples != null ? opts.samples : rt.samples || 0;
    if (opts.depthOnly) return px * 4;
    const bpp = rt.texture && rt.texture.type === HALF ? 8 : 4;
    let bytes = bpp * px; // resolve / single-sample texture
    if (samples > 0) {
      bytes += bpp * samples * px; // multisampled colour renderbuffer
      if (rt.depthBuffer) bytes += 4 * samples * px;
    } else if (rt.depthBuffer) {
      bytes += 4 * px;
    }
    return bytes;
  };

  const categories = {
    composerMSAA: 0, // the MSAA scene target actually used by RenderPass
    composerExtra: 0, // any other composer ping-pong target still allocated
    bloom: 0,
    reflector: 0,
    shadows: 0,
    artTextures: 0,
    canvasTextures: 0,
    envTextures: 0,
    geometry: 0,
  };
  const targets = [];

  // composer buffers: only count a target if it has not been released
  const rt1 = g.composer.renderTarget1;
  const rt2 = g.composer.renderTarget2;
  // our pipeline writes into readBuffer (rt2); rt1 is disposed in _setupPost
  const rt1Live = rt1 && rt1 !== rt2 && !rt1.__benchDisposed;
  // heuristic: a disposed target is still an object; detect via userData? fall back to flag on gallery
  const rt1Released = g._releasedComposerRT || rt1 === rt2;
  if (!rt1Released) categories.composerExtra += rtBytes(rt1);
  const used = rtBytes(rt2);
  categories.composerMSAA += used;
  targets.push({ name: 'composer.rt2', w: rt2.width, h: rt2.height, samples: rt2.samples || 0, bytes: used });
  if (!rt1Released) targets.push({ name: 'composer.rt1', w: rt1.width, h: rt1.height, samples: rt1.samples || 0, bytes: rtBytes(rt1) });

  const bp = g.bloomPass;
  categories.bloom += rtBytes(bp.renderTargetBright, { samples: 0 });
  for (const rt of bp.renderTargetsHorizontal || []) categories.bloom += rtBytes(rt, { samples: 0 });
  for (const rt of bp.renderTargetsVertical || []) categories.bloom += rtBytes(rt, { samples: 0 });

  if (g.floorMirror && g.floorMirror.getRenderTarget) {
    const frt = g.floorMirror.getRenderTarget();
    const b = rtBytes(frt, { samples: 0 });
    categories.reflector += b;
    targets.push({ name: 'reflector', w: frt.width, h: frt.height, samples: frt.samples || 0, bytes: b });
  }

  g.scene.traverse((o) => {
    if (o.isLight && o.castShadow && o.shadow && o.shadow.map) {
      const sm = o.shadow.map;
      const b = rtBytes(sm, { depthOnly: true });
      categories.shadows += b;
      targets.push({ name: 'shadow', w: sm.width, h: sm.height, bytes: b });
    }
  });

  const seenTex = new Set();
  const texList = [];
  const countTex = (tex, label) => {
    if (!tex || seenTex.has(tex)) return;
    seenTex.add(tex);
    const img = tex.image;
    if (!img || !img.width || !img.height) return;
    const bpp = tex.type === HALF ? 8 : 4;
    const mips = tex.generateMipmaps === false ? 1 : 4 / 3;
    const bytes = Math.round(img.width * img.height * bpp * mips);
    texList.push({ label, w: img.width, h: img.height, bytes });
    if (label === 'env') categories.envTextures += bytes;
    else if (tex.isCanvasTexture) categories.canvasTextures += bytes;
    else categories.artTextures += bytes;
  };
  g.scene.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const k in m) {
        const v = m[k];
        if (v && v.isTexture) countTex(v, m.type + '.' + k);
      }
    }
  });
  countTex(g.scene.environment, 'env');

  const seenGeo = new Set();
  let uniqueGeo = 0;
  g.scene.traverse((o) => {
    if (o.isInstancedMesh && o.instanceMatrix) categories.geometry += o.count * 16 * 4;
    const geo = o.geometry;
    if (!geo || seenGeo.has(geo)) return;
    seenGeo.add(geo);
    uniqueGeo++;
    let b = geo.index ? geo.index.count * geo.index.array.BYTES_PER_ELEMENT : 0;
    for (const k in geo.attributes) {
      const a = geo.attributes[k];
      b += a.count * a.itemSize * a.array.BYTES_PER_ELEMENT;
    }
    categories.geometry += b;
  });

  const total = Object.values(categories).reduce((a, b) => a + b, 0);
  const toMB = (b) => +(b / 1048576).toFixed(1);
  const vram = { totalMB: toMB(total) };
  for (const k in categories) vram[k + 'MB'] = toMB(categories[k]);

  return {
    drawingBuffer: [g.renderer.domElement.width, g.renderer.domElement.height],
    bufferPixelsMP: +((g.renderer.domElement.width * g.renderer.domElement.height) / 1e6).toFixed(2),
    dpr: g.dpr,
    deviceDpr: window.devicePixelRatio,
    pixelBudget: g.pixelBudget ?? null,
    renderScale: g.renderScale ?? 1,
    calls,
    triangles,
    restCalls,
    restTriangles,
    points,
    meshes,
    instanced,
    instances,
    uniqueGeo,
    lights,
    shadowLights,
    vram,
    targets,
    texCount: texList.length,
    biggestTextures: texList.sort((a, b) => b.bytes - a.bytes).slice(0, 6).map((t) => ({ ...t, w: t.w + 'x' + t.h, bytes: undefined, mb: toMB(t.bytes) })),
  };
}

function probeFps(ms) {
  return new Promise((resolve) => {
    const g = window.__gallery;
    g.setPaused(false);
    g.progress = 0.35;
    g.targetProgress = 0.35;
    g.intro = 0;
    const WARM = 1800; // let the adaptive scaler settle before measuring
    const startAll = performance.now();
    let measureStart = 0;
    let scaleBefore = g.renderScale ?? 1;
    let times = [];
    let last = startAll;
    let n = 0;
    const timer = setInterval(() => {
      const d = n++ % 2 ? 90 : -90;
      window.dispatchEvent(new WheelEvent('wheel', { deltaY: d, bubbles: true, cancelable: true }));
    }, 90);
    function loop(now) {
      const dt = now - last;
      last = now;
      if (!measureStart) {
        if (now - startAll >= WARM) {
          measureStart = now;
          times = [];
          scaleBefore = g.renderScale ?? 1;
        }
      } else {
        times.push(dt);
        if (now - measureStart >= ms) {
          clearInterval(timer);
          const s = times.slice(2).sort((a, b) => a - b);
          const avg = s.reduce((a, b) => a + b, 0) / s.length;
          resolve({
            avgFps: +(1000 / avg).toFixed(1),
            p50: +s[Math.floor(s.length * 0.5)].toFixed(1),
            p95: +s[Math.floor(s.length * 0.95)].toFixed(1),
            maxMs: +s[s.length - 1].toFixed(1),
            frames: s.length,
            scaleBefore,
            scaleAfter: g.renderScale ?? 1,
            buffer: [g.renderer.domElement.width, g.renderer.domElement.height],
          });
          return;
        }
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  });
}

/* ---------- commands ---------- */
async function capture(label) {
  const dir = path.join(OUT, label);
  fs.mkdirSync(dir, { recursive: true });
  const browser = await launch();
  const result = { label, when: new Date().toISOString(), still: {}, configs: {}, errors: [] };

  // 1) deterministic stills (canvas only)
  const page = await open(browser, STILL.width, STILL.height, STILL.dsf);
  await page.addStyleTag({
    content: 'body *{visibility:hidden !important} #stageWrap, #stageWrap canvas{visibility:visible !important}',
  });
  for (let i = 0; i < 5; i++) {
    const cam = await page.evaluate(probeStill, i);
    await page.waitForTimeout(140);
    await page.screenshot({ path: path.join(dir, `still-${i}.png`), type: 'png' });
    result.still[i] = cam;
  }
  result.errors.push(...page._errors);
  await page.context().close();

  // 2) per-resolution metrics + fps
  for (const cfg of CONFIGS) {
    const p = await open(browser, cfg.width, cfg.height, cfg.dsf);
    const metrics = await p.evaluate(probeMetrics);
    const fps = await p.evaluate(probeFps, FPS_MS);
    result.configs[cfg.name] = { ...metrics, fps };
    result.errors.push(...p._errors);
    await p.context().close();
    console.log(`${label} · ${cfg.name}: buffer ${metrics.drawingBuffer.join('×')} (${metrics.bufferPixelsMP} MP, scale ${metrics.renderScale}) | vram ~${metrics.vram.totalMB} MB | calls ${metrics.calls} | tris ${metrics.triangles.toLocaleString()} | fps ${fps.avgFps} (p95 ${fps.p95}ms, buffer ${fps.buffer.join('×')}, scale ${fps.scaleBefore}→${fps.scaleAfter})`);
  }

  fs.writeFileSync(path.join(dir, 'metrics.json'), JSON.stringify(result, null, 1));
  await browser.close();
  if (result.errors.length) console.warn('console errors:', result.errors);
  else console.log('console errors: none');
}

async function readPng(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

async function compare(a, b) {
  const A = JSON.parse(fs.readFileSync(path.join(OUT, a, 'metrics.json'), 'utf8'));
  const B = JSON.parse(fs.readFileSync(path.join(OUT, b, 'metrics.json'), 'utf8'));

  console.log(`\n== stills: ${a} vs ${b} (1440×900, canvas only) ==`);
  let worst = Infinity;
  for (let i = 0; i < 5; i++) {
    const ia = await readPng(path.join(OUT, a, `still-${i}.png`));
    const ib = await readPng(path.join(OUT, b, `still-${i}.png`));
    if (ia.w !== ib.w || ia.h !== ib.h) {
      console.log(`still ${i}: size mismatch ${ia.w}×${ia.h} vs ${ib.w}×${ib.h}`);
      continue;
    }
    let se = 0,
      sae = 0,
      n = ia.data.length;
    let maxD = 0;
    for (let k = 0; k < n; k++) {
      const d = ia.data[k] - ib.data[k];
      se += d * d;
      sae += Math.abs(d);
      if (Math.abs(d) > maxD) maxD = Math.abs(d);
    }
    const mse = se / n;
    const psnr = mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
    worst = Math.min(worst, psnr);
    console.log(`still ${i}: PSNR ${psnr === Infinity ? '∞ (identical)' : psnr.toFixed(2) + ' dB'} | MAE ${(sae / n).toFixed(3)} | maxΔ ${maxD}`);
  }
  console.log(`worst PSNR: ${worst === Infinity ? '∞' : worst.toFixed(2) + ' dB'}`);

  console.log(`\n== metrics: ${a} → ${b} ==`);
  for (const name of Object.keys(B.configs)) {
    const x = A.configs[name];
    const y = B.configs[name];
    if (!x) continue;
    console.log(`\n[${name}]`);
    console.log(`  drawing buffer : ${x.drawingBuffer.join('×')} → ${y.drawingBuffer.join('×')} (dpr ${x.dpr.toFixed(3)} → ${y.dpr.toFixed(3)}, scale ${x.renderScale} → ${y.renderScale}, budget ${y.pixelBudget ?? 'n/a'})`);
    console.log(`  VRAM estimate  : ${x.vram.totalMB} → ${y.vram.totalMB} MB (${(((y.vram.totalMB - x.vram.totalMB) / x.vram.totalMB) * 100).toFixed(1)}%)`);
    const keys = ['composerMSAA', 'composerExtra', 'bloom', 'reflector', 'shadows', 'artTextures', 'canvasTextures', 'envTextures', 'geometry'];
    const changed = keys.filter((k) => Math.abs((x.vram[k + 'MB'] || 0) - (y.vram[k + 'MB'] || 0)) > 0.05);
    console.log('  vram parts     : ' + (changed.length ? changed.map((k) => `${k} ${x.vram[k + 'MB']}→${y.vram[k + 'MB']}`).join(', ') : 'unchanged'));
    console.log(`  draw calls     : ${x.calls} → ${y.calls} (forced mirror refresh; resting frame ${x.restCalls ?? 'n/a'} → ${y.restCalls})`);
    console.log(`  triangles      : ${x.triangles.toLocaleString()} → ${y.triangles.toLocaleString()} (resting ${x.restTriangles ? x.restTriangles.toLocaleString() : 'n/a'} → ${y.restTriangles ? y.restTriangles.toLocaleString() : 'n/a'})`);
    console.log(`  meshes/inst    : ${x.meshes} (${x.instanced} instanced, ${x.instances} instances) → ${y.meshes} (${y.instanced}, ${y.instances})`);
    console.log(`  fps (avg/p95)  : ${x.fps.avgFps} / ${x.fps.p95}ms @${x.fps.buffer.join('×')} → ${y.fps.avgFps} / ${y.fps.p95}ms @${y.fps.buffer.join('×')} (scale ${x.fps.scaleBefore ?? '-'}→${x.fps.scaleAfter ?? '-'} ⇒ ${y.fps.scaleBefore ?? '-'}→${y.fps.scaleAfter ?? '-'})`);
  }
  console.log(`\nconsole errors: ${a}=${A.errors.length}, ${b}=${B.errors.length}`);
}

const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'capture' && a) await capture(a);
else if (cmd === 'compare' && a && b) await compare(a, b);
else {
  console.log('usage: node scripts/bench.mjs capture <label> | compare <a> <b>');
  process.exit(1);
}
