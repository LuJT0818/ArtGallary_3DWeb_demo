import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/cormorant-garamond/600-italic.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/noto-serif-sc/chinese-simplified-500.css';
import '@fontsource/noto-serif-sc/chinese-simplified-600.css';
import '@fontsource/noto-sans-sc/chinese-simplified-400.css';
import '@fontsource/noto-sans-sc/chinese-simplified-500.css';

import './styles.css';
import { artworks } from './data.js';
import { applyStoredOverrides, subscribeArtworkUpdates } from './store.js';
import { GalleryScene } from './scene.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const pad2 = (n) => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const pageTitle = 'AURÉLIA — Musée des Beaux-Arts · Galerie Dorée';

/* ------------------------------------------------------------------ */
/*  Site modules (left navigation)                                     */
/* ------------------------------------------------------------------ */
/* Built in boot() after any locally saved artwork customisations are applied. */
let modules = [];

function buildModules() {
  modules = [
    {
      id: 'gallery',
      kind: 'gallery',
      num: '00',
      zh: '展厅总览',
      fr: 'Galerie Dorée',
      sub: 'Salle d’Honneur · I',
    },
    ...artworks.map((art, i) => ({
      id: `art-${i}`,
      kind: 'art',
      index: i,
      num: pad2(i + 1),
      zh: art.titleZh,
      fr: art.title.replace(/\s*\([^)]*\)\s*$/, ''),
      sub: `${art.artist} · ${art.date}`,
    })),
    {
      id: 'visit',
      kind: 'visit',
      num: pad2(artworks.length + 1),
      zh: '参观信息',
      fr: 'Votre visite',
      sub: 'Horaires · Accès · Tarifs',
    },
  ];
}

/* ------------------------------------------------------------------ */
/*  Element refs                                                       */
/* ------------------------------------------------------------------ */
const el = {
  loader: $('#loader'),
  loaderFill: $('#loaderFill'),
  loaderPct: $('#loaderPct'),
  loaderLabel: $('#loaderLabel'),

  stageWrap: $('#stageWrap'),
  app: $('#app'),
  siteHeader: $('#siteHeader'),

  navToggle: $('#navToggle'),
  navBackdrop: $('#navBackdrop'),
  moduleNav: $('#moduleNav'),
  navList: $('#navList'),
  navCurrentZh: $('#navCurrentZh'),
  navCurrentFr: $('#navCurrentFr'),
  hero: $('#heroCopy'),
  heroIndex: $('#heroIndex'),
  heroTitle: $('#heroTitle'),
  heroArtist: $('#heroArtist'),
  heroDate: $('#heroDate'),
  heroTagline: $('#heroTagline'),
  heroOpen: $('#heroOpen'),
  scrollCue: $('#scrollCue'),

  railFill: $('#railFill'),
  railPercent: $('#railPercent'),
  railDots: $('#railDots'),

  tooltip: $('#artTooltip'),
  tipNum: $('#tipNum'),
  tipTitle: $('#tipTitle'),
  tipTitleFr: $('#tipTitleFr'),
  tipMeta: $('#tipMeta'),

  cursor: $('#cursor'),
  brandLink: $('#brandLink'),
  detailBrand: $('#detailBrand'),
  visitBtn: $('#visitBtn'),

  detail: $('#detail'),
  detailScroll: $('#detailScroll'),
  detailBack: $('#detailBack'),
  detailCount: $('#detailCount'),
  detailWatermark: $('#detailWatermark'),
  detailImage: $('#detailImage'),
  detailReflection: $('#detailReflection'),
  detailNum: $('#detailNum'),
  detailTitleFr: $('#detailTitleFr'),
  detailTitleZh: $('#detailTitleZh'),
  detailArtist: $('#detailArtist'),
  detailArtistLife: $('#detailArtistLife'),
  detailTagline: $('#detailTagline'),
  detailLead: $('#detailLead'),
  detailBody: $('#detailBody'),
  detailQuote: $('#detailQuote'),
  detailDetails: $('#detailDetails'),
  detailMeta: $('#detailMeta'),
  detailPrev: $('#detailPrev'),
  detailNext: $('#detailNext'),
  detailPrevTitle: $('#detailPrevTitle'),
  detailNextTitle: $('#detailNextTitle'),
  detailCredit: $('#detailCredit'),
  detailMet: $('#detailMet'),
  detailStageNote: $('#detailStageNote'),
  artFrame: $('#artFrame'),
  detailStage: $('.detail__stage'),

  infoBackdrop: $('#infoBackdrop'),
  infoDrawer: $('#infoDrawer'),
  infoClose: $('#infoClose'),
  reserveBtn: $('#reserveBtn'),
  toast: $('#toast'),
};

/* ------------------------------------------------------------------ */
/*  State                                                              */
/* ------------------------------------------------------------------ */
let gallery = null;
let activeIndex = 0;
let hoveredIndex = -1;
let currentDetail = null;
let infoOpen = false;
let navOpen = false;
let revealed = false;
let pausedTimer = null;
let enterTimer = null;
let toastTimer = null;
let cursorMode = 'default';
let detailTrigger = null;

/* ------------------------------------------------------------------ */
/*  Preloader                                                          */
/* ------------------------------------------------------------------ */
let loadShown = 0;
let loadTarget = 0;
let loadRaf = 0;
let loadFakeTimer = 0;

function animateLoader() {
  loadShown += (loadTarget - loadShown) * 0.16;
  if (loadTarget - loadShown < 0.25) loadShown = loadTarget;
  el.loaderFill.style.width = `${loadShown.toFixed(1)}%`;
  el.loaderPct.textContent = `${Math.round(loadShown)}%`;
  if (loadShown < 99.9) {
    loadRaf = requestAnimationFrame(animateLoader);
  } else {
    el.loaderPct.textContent = '100%';
  }
}

function setLoader(value, label) {
  loadTarget = value;
  if (label) el.loaderLabel.textContent = label;
  cancelAnimationFrame(loadRaf);
  animateLoader();
}

function startLoaderCreep() {
  clearInterval(loadFakeTimer);
  loadFakeTimer = setInterval(() => {
    if (loadTarget < 82) {
      loadTarget = Math.min(86, loadTarget + 1.5 + Math.random() * 4);
      el.loaderLabel.textContent = loadTarget < 55 ? 'Chargement des collections…' : 'Accrochage des chefs-d’œuvre…';
    }
  }, 260);
}

async function waitForFonts() {
  if (!document.fonts || !document.fonts.load) return;
  const jobs = [
    document.fonts.load('600 40px "Cormorant Garamond"', 'AURÉLIA'),
    document.fonts.load('500 30px "Cormorant Garamond"', 'Madame X'),
    document.fonts.load('italic 500 30px "Cormorant Garamond"', 'Madame X'),
    document.fonts.load('500 16px "Manrope"', 'N° 01'),
    document.fonts.load('600 16px "Manrope"', 'N° 01'),
    document.fonts.load('700 16px "Manrope"', 'N° 01'),
    document.fonts.load('500 30px "Noto Serif SC"', '美术馆'),
    document.fonts.load('600 30px "Noto Serif SC"', '美术馆'),
    document.fonts.load('400 16px "Noto Sans SC"', '美术馆'),
  ];
  await Promise.race([
    Promise.allSettled(jobs),
    new Promise((res) => setTimeout(res, 4500)),
  ]);
}

/* ------------------------------------------------------------------ */
/*  Cursor                                                             */
/* ------------------------------------------------------------------ */
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

function refreshCursor() {
  el.cursor.classList.toggle('is-link', cursorMode === 'link');
  el.cursor.classList.toggle('is-art', cursorMode === 'art');
}

function recalcCursorMode() {
  const onUi = infoOpen || currentDetail !== null || navOpen;
  let art = hoveredIndex >= 0 && !onUi;
  let link = false;
  if (!art) {
    const under = document.elementFromPoint(gallery?.clientX ?? -10, gallery?.clientY ?? -10);
    link = !!(under && under.closest && under.closest('a,button,.interactive'));
  }
  cursorMode = art ? 'art' : link ? 'link' : 'default';
  refreshCursor();
}

function initCursor() {
  if (!finePointer) return;
  window.addEventListener(
    'pointermove',
    (e) => {
      el.cursor.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      el.cursor.classList.add('is-visible');
      recalcCursorMode();
    },
    { passive: true }
  );
  window.addEventListener('pointerdown', () => el.cursor.classList.add('is-down'), { passive: true });
  window.addEventListener('pointerup', () => el.cursor.classList.remove('is-down'), { passive: true });
  document.documentElement.addEventListener('mouseleave', () => el.cursor.classList.remove('is-visible'));
}

/* ------------------------------------------------------------------ */
/*  Gallery UI                                                         */
/* ------------------------------------------------------------------ */
function buildRail() {
  el.railDots.innerHTML = '';
  artworks.forEach((art, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rail-dot interactive';
    b.dataset.index = String(i);
    b.dataset.title = art.titleZh;
    b.setAttribute('aria-label', `前往第 ${i + 1} 幅作品：${art.titleZh}`);
    b.textContent = pad2(i + 1);
    b.addEventListener('click', () => {
      if (infoOpen) closeInfo();
      gallery?.goToArtwork(i);
    });
    el.railDots.appendChild(b);
  });
}

function setActive(i, force = false) {
  if (!force && i === activeIndex && el.hero.dataset.ready === '1') return;
  activeIndex = i;
  const art = artworks[i];
  if (!art) return;
  el.heroIndex.textContent = `N° ${pad2(i + 1)}`;
  el.heroTitle.textContent = art.titleZh;
  el.heroArtist.textContent = art.artist;
  el.heroDate.textContent = art.date;
  el.heroTagline.textContent = art.tagline;
  el.hero.dataset.ready = '1';

  $$('.rail-dot', el.railDots).forEach((dot, k) => {
    dot.classList.toggle('is-active', k === i);
    if (k === i) dot.setAttribute('aria-current', 'true');
    else dot.removeAttribute('aria-current');
  });

  if (revealed) {
    el.hero.classList.remove('is-swapping');
    void el.hero.offsetWidth;
    el.hero.classList.add('is-swapping');
  }
}

function setHover(i) {
  if (i === hoveredIndex) return;
  hoveredIndex = i;
  if (i < 0) {
    el.tooltip.classList.remove('is-visible');
    el.tooltip.setAttribute('aria-hidden', 'true');
  } else {
    const art = artworks[i];
    el.tipNum.textContent = `N° ${pad2(i + 1)}`;
    el.tipTitle.textContent = art.titleZh;
    el.tipTitleFr.textContent = art.title;
    el.tipMeta.textContent = `${art.artist} · ${art.date}`;
    el.tooltip.setAttribute('aria-hidden', 'false');
    el.tooltip.classList.add('is-visible');
  }
  recalcCursorMode();
}

function positionTooltip(anchor) {
  if (hoveredIndex < 0 || anchor.index !== hoveredIndex) return;
  const tip = el.tooltip;
  if (!anchor.visible) {
    tip.classList.remove('is-visible');
    return;
  }
  tip.classList.add('is-visible');
  const tw = tip.offsetWidth || 286;
  const th = tip.offsetHeight || 168;
  const pad = 14;
  const bottomLimit = window.innerWidth > 1120 ? 150 : 108;
  let x = clamp(anchor.x - tw / 2, pad, window.innerWidth - tw - pad);
  let y = anchor.y + 16;
  if (y + th > window.innerHeight - bottomLimit) {
    // Dock the label above the wayfinding rail rather than flipping it over the cursor.
    y = window.innerHeight - bottomLimit - th;
  }
  y = clamp(y, 84, window.innerHeight - th - 16);

  // Never let the floating label (or the pointer disc) sit on top of the other.
  const cx = gallery?.clientX ?? -1;
  const cy = gallery?.clientY ?? -1;
  const margin = 46;
  if (cx > x - margin && cx < x + tw + margin && cy > y - margin && cy < y + th + margin) {
    const toRight = cx + margin;
    const toLeft = cx - margin - tw;
    x = toRight + tw <= window.innerWidth - pad ? toRight : Math.max(pad, toLeft);
    if (cx > x - margin && cx < x + tw + margin) y = cy + margin + th < window.innerHeight - 12 ? cy + margin : Math.max(84, cy - margin - th);
  }
  tip.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
}

function onGalleryProgress({ percent }) {
  el.railFill.style.width = `${percent}%`;
  el.railPercent.textContent = pad2(percent);
  const hideCue = percent > 3 || currentDetail !== null || infoOpen || navOpen;
  el.scrollCue.classList.toggle('is-hidden', hideCue);
}

/* ------------------------------------------------------------------ */
/*  Toast                                                              */
/* ------------------------------------------------------------------ */
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('is-visible'), 3200);
}

/* ------------------------------------------------------------------ */
/*  Visitor information drawer                                         */
/* ------------------------------------------------------------------ */
function syncGalleryBlocked() {
  gallery?.setBlocked(infoOpen || navOpen);
}

function openInfo({ push = true } = {}) {
  if (infoOpen) return;
  infoOpen = true;
  el.infoBackdrop.classList.add('is-open');
  el.infoDrawer.classList.add('is-open');
  el.infoDrawer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('info-open');
  syncGalleryBlocked();
  el.scrollCue.classList.add('is-hidden');
  if (push && window.location.hash !== '#/visite') {
    window.history.pushState({ view: 'visit' }, '', '#/visite');
  }
  updateNavState();
  recalcCursorMode();
}

function closeInfo({ push = true } = {}) {
  if (!infoOpen) return;
  infoOpen = false;
  el.infoBackdrop.classList.remove('is-open');
  el.infoDrawer.classList.remove('is-open');
  el.infoDrawer.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('info-open');
  syncGalleryBlocked();
  if (currentDetail === null) {
    const pct = gallery?._lastPercent ?? 0;
    el.scrollCue.classList.toggle('is-hidden', pct > 3 || navOpen);
  }
  if (push && window.location.hash === '#/visite') {
    window.history.pushState({ view: 'gallery' }, '', '#/galerie');
  }
  updateNavState();
  recalcCursorMode();
}

/* ------------------------------------------------------------------ */
/*  Artwork page                                                       */
/* ------------------------------------------------------------------ */
function parseRoute() {
  const h = window.location.hash || '';
  const m = h.match(/^#\/oeuvre\/([A-Za-z0-9-]+)/);
  if (m) {
    const idx = artworks.findIndex((a) => a.slug === m[1]);
    if (idx >= 0) return { view: 'detail', index: idx };
  }
  if (/^#\/visite\/?$/.test(h)) return { view: 'visit' };
  return { view: 'gallery' };
}

function renderDetail(index) {
  const art = artworks[index];
  const n = artworks.length;
  const prev = artworks[(index - 1 + n) % n];
  const next = artworks[(index + 1) % n];

  el.detail.style.setProperty('--detail-glow', art.glow);
  el.detailWatermark.textContent = pad2(index + 1);
  el.detailCount.innerHTML = `${pad2(index + 1)} <i>/</i> ${pad2(n)}`;
  el.detailNum.textContent = `N° ${pad2(index + 1)}`;
  el.detailTitleFr.textContent = art.title;
  el.detailTitleZh.textContent = art.titleZh;
  el.detailArtist.textContent = art.artist;
  el.detailArtistLife.textContent = art.artistLife;
  el.detailTagline.textContent = art.tagline;
  el.detailLead.textContent = art.lead;
  el.detailBody.innerHTML = art.body.map((p) => `<p>${p}</p>`).join('');
  el.detailQuote.textContent = art.quote;
  el.detailDetails.innerHTML = art.details
    .map(
      (d) =>
        `<div class="detail-detail"><div class="detail-detail__k">${d.k}</div><div class="detail-detail__v">${d.v}</div></div>`
    )
    .join('');

  const meta = [
    ['Artiste', `${art.artist}<br />${art.artistZh} · ${art.artistLife}`],
    ['Année', art.year],
    ['Technique', `${art.mediumZh}<br />${art.medium}`],
    ['Dimensions', art.dimensions],
    ['Salle', 'Salle d’Honneur · Galerie Dorée'],
    ['Collection', 'Aurélia · Images en open access (CC0)'],
  ];
  el.detailMeta.innerHTML = meta
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
    .join('');

  el.detailPrevTitle.textContent = `${prev.titleZh} · ${prev.artist}`;
  el.detailNextTitle.textContent = `${next.titleZh} · ${next.artist}`;
  el.detailPrev.setAttribute('aria-label', `上一幅：${prev.titleZh}`);
  el.detailNext.setAttribute('aria-label', `下一幅：${next.titleZh}`);

  el.detailCredit.textContent = `图像来源：${art.credit}. The Metropolitan Museum of Art, New York（开放获取 CC0）。`;
  el.detailMet.href = art.metUrl;
  el.detailStageNote.textContent = `${art.mediumZh} · ${art.dimensions}`;

  el.detailImage.alt = `${art.titleZh}，${art.artist}，${art.date}`;
  el.detailImage.src = art.image;
  el.detailReflection.src = art.thumb;

  el.artFrame.style.setProperty('--rx', '0deg');
  el.artFrame.style.setProperty('--ry', '0deg');
  el.artFrame.style.setProperty('--mx', '28%');
  el.artFrame.style.setProperty('--my', '18%');
}

function fitDetailFrame() {
  if (currentDetail === null) return;
  const art = artworks[currentDetail];
  const stage = el.detailStage;
  if (!stage) return;
  const stageW = stage.clientWidth;
  if (!stageW) return;
  const isNarrow = window.innerWidth <= 980;

  // Room left after frame mouldings and corner ornaments
  const frameSide = isNarrow ? 72 : 88;
  const availW = Math.max(150, stageW - frameSide);
  const maxH = Math.min(window.innerHeight * (isNarrow ? 0.56 : 0.5), 640);
  const h = Math.max(140, Math.min(maxH, availW / art.imageAspect));
  const w = h * art.imageAspect;
  el.detailImage.style.width = `${w.toFixed(1)}px`;
  el.detailImage.style.height = `${h.toFixed(1)}px`;
}

function triggerDetailAnimation() {
  el.detail.classList.remove('is-entering');
  void el.detail.offsetWidth;
  el.detail.classList.add('is-entering');
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => el.detail.classList.remove('is-entering'), 2100);
}

function openDetail(index, { push = true, initial = false } = {}) {
  const art = artworks[index];
  if (!art) return;
  if (infoOpen) closeInfo({ push: false });

  const alreadyOpen = currentDetail !== null;
  if (!alreadyOpen && !initial) detailTrigger = document.activeElement;

  currentDetail = index;
  renderDetail(index);

  el.detail.classList.add('is-open');
  el.detail.setAttribute('aria-hidden', 'false');
  document.body.classList.add('detail-open');
  el.detailScroll.scrollTop = 0;

  setHover(-1);
  el.tooltip.classList.remove('is-visible');
  el.scrollCue.classList.add('is-hidden');

  if (gallery) {
    if (!alreadyOpen) gallery.setPaused(false);
    gallery.setDetail(index, true);
  }

  requestAnimationFrame(() => {
    fitDetailFrame();
    triggerDetailAnimation();
  });
  setTimeout(fitDetailFrame, 120);

  clearTimeout(pausedTimer);
  pausedTimer = setTimeout(() => {
    if (currentDetail !== null) gallery?.setPaused(true);
  }, alreadyOpen ? 500 : 1500);

  if (push) {
    const url = `#/oeuvre/${art.slug}`;
    if (window.location.hash !== url) window.history.pushState({ view: 'detail', index }, '', url);
  }
  document.title = `${art.titleZh} · ${art.title} — AURÉLIA`;
  updateNavState();
  recalcCursorMode();
}

function closeDetail({ push = true } = {}) {
  if (currentDetail === null) return;
  const wasFromGallery = detailTrigger && typeof detailTrigger.focus === 'function';
  currentDetail = null;
  clearTimeout(pausedTimer);
  clearTimeout(enterTimer);
  el.detail.classList.remove('is-open', 'is-entering');
  el.detail.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('detail-open');

  gallery?.setPaused(false);
  gallery?.setDetail(null, false);

  if (push && window.location.hash !== '#/galerie') {
    window.history.pushState({ view: 'gallery' }, '', '#/galerie');
  }
  document.title = pageTitle;

  const pct = gallery?._lastPercent ?? 0;
  el.scrollCue.classList.toggle('is-hidden', pct > 3);
  window.setTimeout(() => {
    fitDetailFrame();
    if (wasFromGallery && document.contains(detailTrigger)) detailTrigger.focus({ preventScroll: true });
    detailTrigger = null;
  }, 60);
  updateNavState();
  recalcCursorMode();
}

function goPrevNext(dir) {
  if (currentDetail === null) return;
  const n = artworks.length;
  const nextIndex = (currentDetail + (dir > 0 ? 1 : -1) + n) % n;
  openDetail(nextIndex, { push: true });
}

function syncRouteFromLocation() {
  const route = parseRoute();
  if (route.view === 'detail') {
    if (infoOpen) closeInfo({ push: false });
    if (currentDetail !== route.index) openDetail(route.index, { push: false });
  } else if (route.view === 'visit') {
    if (currentDetail !== null) closeDetail({ push: false });
    if (!infoOpen) openInfo({ push: false });
  } else {
    if (currentDetail !== null) closeDetail({ push: false });
    if (infoOpen) closeInfo({ push: false });
  }
  updateNavState();
}

/* Detail frame tilt + glare following the pointer */
function initFrameTilt() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  el.detailStage.addEventListener(
    'pointermove',
    (e) => {
      if (currentDetail === null) return;
      const r = el.artFrame.getBoundingClientRect();
      if (!r.width) return;
      const px = clamp((e.clientX - r.left) / r.width, 0, 1);
      const py = clamp((e.clientY - r.top) / r.height, 0, 1);
      el.artFrame.style.setProperty('--ry', `${((px - 0.5) * 6).toFixed(2)}deg`);
      el.artFrame.style.setProperty('--rx', `${((0.5 - py) * 4.5).toFixed(2)}deg`);
      el.artFrame.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
      el.artFrame.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    },
    { passive: true }
  );
  el.detailStage.addEventListener('pointerleave', () => {
    el.artFrame.style.setProperty('--rx', '0deg');
    el.artFrame.style.setProperty('--ry', '0deg');
    el.artFrame.style.setProperty('--mx', '28%');
    el.artFrame.style.setProperty('--my', '18%');
  });
}

/* ------------------------------------------------------------------ */
/*  Module navigation (left drawer)                                    */
/* ------------------------------------------------------------------ */
function currentModuleId() {
  if (infoOpen) return 'visit';
  if (currentDetail !== null) return `art-${currentDetail}`;
  return 'gallery';
}

function updateNavState() {
  if (!el.navList) return;
  const id = currentModuleId();
  const mod = modules.find((m) => m.id === id) || modules[0];
  el.navCurrentZh.textContent = mod.zh;
  el.navCurrentFr.textContent = mod.fr;
  $$('.module-item', el.navList).forEach((btn) => {
    const on = btn.dataset.module === id;
    btn.classList.toggle('is-current', on);
    if (on) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
}

function buildNav() {
  el.navList.innerHTML = '';
  const frag = document.createDocumentFragment();

  const addGroup = (fr, zh) => {
    const g = document.createElement('div');
    g.className = 'module-nav__group';
    g.setAttribute('aria-hidden', 'true');
    const span = document.createElement('span');
    span.textContent = zh;
    g.append(document.createTextNode(fr), span);
    frag.appendChild(g);
  };

  modules.forEach((mod, i) => {
    if (i === 1) addGroup('Chefs-d’œuvre', '馆藏杰作');
    if (mod.kind === 'visit') addGroup('Votre visite', '参观服务');

    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'module-item interactive';
    b.dataset.module = mod.id;

    const num = document.createElement('span');
    num.className = 'module-item__num';
    num.textContent = mod.num;

    const text = document.createElement('span');
    text.className = 'module-item__text';
    const zh = document.createElement('span');
    zh.className = 'module-item__zh';
    zh.textContent = mod.zh;
    const sub = document.createElement('span');
    sub.className = 'module-item__sub';
    sub.textContent = mod.sub;
    text.append(zh, sub);

    const mark = document.createElement('span');
    mark.className = 'module-item__mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>';

    b.append(num, text, mark);
    b.addEventListener('click', () => navigateToModule(mod));
    frag.appendChild(b);
  });

  el.navList.appendChild(frag);
  updateNavState();
}

function setBackgroundInert(v) {
  [el.app, el.detail, el.infoDrawer, el.infoBackdrop].forEach((node) => {
    if (node) node.inert = v;
  });
}

function openNav() {
  if (navOpen) return;
  navOpen = true;
  el.moduleNav.inert = false;
  el.moduleNav.classList.add('is-open');
  el.moduleNav.setAttribute('aria-hidden', 'false');
  el.navBackdrop.classList.add('is-open');
  el.navToggle.classList.add('is-open');
  el.navToggle.setAttribute('aria-expanded', 'true');
  el.navToggle.setAttribute('aria-label', '关闭模块导航');
  document.body.classList.add('nav-open');
  setBackgroundInert(true);
  syncGalleryBlocked();
  el.scrollCue.classList.add('is-hidden');
  updateNavState();
  recalcCursorMode();
  requestAnimationFrame(() => {
    const target = $('.module-item.is-current', el.navList) || $('.module-item', el.navList);
    if (target) target.focus({ preventScroll: true });
  });
}

function closeNav({ restoreFocus = true } = {}) {
  if (!navOpen) return;
  navOpen = false;
  el.moduleNav.classList.remove('is-open');
  el.moduleNav.setAttribute('aria-hidden', 'true');
  el.moduleNav.inert = true;
  el.navBackdrop.classList.remove('is-open');
  el.navToggle.classList.remove('is-open');
  el.navToggle.setAttribute('aria-expanded', 'false');
  el.navToggle.setAttribute('aria-label', '打开模块导航');
  document.body.classList.remove('nav-open');
  setBackgroundInert(false);
  syncGalleryBlocked();
  if (currentDetail === null) {
    const pct = gallery?._lastPercent ?? 0;
    el.scrollCue.classList.toggle('is-hidden', pct > 3 || infoOpen);
  } else {
    el.scrollCue.classList.add('is-hidden');
  }
  recalcCursorMode();
  if (restoreFocus) el.navToggle.focus({ preventScroll: true });
}

function toggleNav() {
  if (navOpen) closeNav();
  else openNav();
}

function navigateToModule(mod) {
  closeNav({ restoreFocus: false });
  const focused = document.activeElement;
  if (focused && typeof focused.blur === 'function' && focused !== document.body) focused.blur();

  if (mod.kind === 'gallery') {
    if (infoOpen) closeInfo({ push: false });
    if (currentDetail !== null) closeDetail({ push: false });
    if (gallery) gallery.jumpTo(0);
    if (window.location.hash !== '#/galerie') {
      window.history.pushState({ view: 'gallery' }, '', '#/galerie');
    }
    updateNavState();
  } else if (mod.kind === 'art') {
    if (infoOpen) closeInfo({ push: false });
    const hopFromDetail = currentDetail !== null && currentDetail !== mod.index;
    if (gallery) gallery.goToArtwork(mod.index);
    openDetail(mod.index, { push: true });
    if (hopFromDetail && gallery) {
      // Wake the camera briefly so it dollies to the chosen frame behind the new page, then rest.
      gallery.setPaused(false);
      clearTimeout(pausedTimer);
      pausedTimer = setTimeout(() => {
        if (currentDetail !== null) gallery?.setPaused(true);
      }, 1500);
    }
  } else if (mod.kind === 'visit') {
    if (currentDetail !== null) closeDetail({ push: false });
    openInfo({ push: true });
  }
}

/* ------------------------------------------------------------------ */
/*  Events                                                             */
/* ------------------------------------------------------------------ */
function initUIEvents() {
  el.heroOpen.addEventListener('click', () => openDetail(activeIndex, { push: true }));

  el.navToggle.addEventListener('click', toggleNav);
  el.navBackdrop.addEventListener('click', () => closeNav());

  el.visitBtn.addEventListener('click', () => openInfo());
  el.infoClose.addEventListener('click', () => closeInfo());
  el.infoBackdrop.addEventListener('click', () => closeInfo());
  el.reserveBtn.addEventListener('click', () => {
    showToast('演示模式：预约功能尚未接入真实票务系统。');
  });

  el.detailBack.addEventListener('click', () => closeDetail({ push: true }));
  el.detailPrev.addEventListener('click', () => goPrevNext(-1));
  el.detailNext.addEventListener('click', () => goPrevNext(1));

  const onBrand = (e) => {
    e.preventDefault();
    if (infoOpen) closeInfo();
    if (currentDetail !== null) {
      closeDetail({ push: true });
    } else if (gallery) {
      gallery.jumpTo(0);
    }
  };
  el.brandLink.addEventListener('click', onBrand);
  el.detailBrand.addEventListener('click', onBrand);

  el.detailImage.addEventListener('load', fitDetailFrame);

  window.addEventListener('resize', () => {
    fitDetailFrame();
  });

  window.addEventListener('popstate', syncRouteFromLocation);
  window.addEventListener('hashchange', syncRouteFromLocation);

  window.addEventListener('keydown', (e) => {
    if (navOpen) {
      if (e.key === 'Escape') {
        closeNav();
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (infoOpen) {
        closeInfo();
        e.preventDefault();
      } else if (currentDetail !== null) {
        closeDetail({ push: true });
        e.preventDefault();
      }
      return;
    }
    if (infoOpen) return;
    if (currentDetail !== null) {
      if (e.key === 'ArrowLeft') {
        goPrevNext(-1);
        e.preventDefault();
      } else if (e.key === 'ArrowRight') {
        goPrevNext(1);
        e.preventDefault();
      }
      return;
    }
    if (!gallery) return;
    const onControl = e.target && e.target.closest && e.target.closest('button,a');
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.key) {
      case 'ArrowDown':
      case 'PageDown':
        gallery.nudge(0.085);
        e.preventDefault();
        break;
      case 'ArrowUp':
      case 'PageUp':
        gallery.nudge(-0.085);
        e.preventDefault();
        break;
      case 'ArrowRight':
        gallery.nudge(0.05);
        e.preventDefault();
        break;
      case 'ArrowLeft':
        gallery.nudge(-0.05);
        e.preventDefault();
        break;
      case 'Home':
        gallery.goToArtwork(0);
        e.preventDefault();
        break;
      case 'End':
        gallery.goToArtwork(artworks.length - 1);
        e.preventDefault();
        break;
      case ' ':
        if (onControl) return;
        gallery.nudge(e.shiftKey ? -0.085 : 0.085);
        e.preventDefault();
        break;
      default:
        if (/^[1-5]$/.test(e.key)) {
          gallery.goToArtwork(Number(e.key) - 1);
          e.preventDefault();
        }
    }
  });
}

/* ------------------------------------------------------------------ */
/*  Local customisation sync (edits saved from the admin atelier)      */
/* ------------------------------------------------------------------ */
let syncReloading = false;

function initArtworkSync() {
  subscribeArtworkUpdates(() => {
    if (syncReloading) return;
    syncReloading = true;
    showToast('馆藏信息已更新，正在同步首页…');
    window.setTimeout(() => window.location.reload(), 900);
  });
}

/* ------------------------------------------------------------------ */
/*  Boot                                                               */
/* ------------------------------------------------------------------ */
async function boot() {
  // Apply any artwork text / image overrides saved in the admin atelier
  // before modules, rail, navigation and the 3D scene read the data.
  try {
    await applyStoredOverrides(artworks);
  } catch (err) {
    console.warn('[AURÉLIA] Lecture des personnalisations locales impossible :', err);
  }

  buildModules();
  buildRail();
  buildNav();
  initUIEvents();
  initCursor();
  initFrameTilt();
  initArtworkSync();

  startLoaderCreep();
  setLoader(8, 'Chargement des collections…');

  await waitForFonts();
  clearInterval(loadFakeTimer);
  setLoader(32, 'Accrochage des chefs-d’œuvre…');

  try {
    gallery = new GalleryScene(el.stageWrap, {
      onProgress: onGalleryProgress,
      onActive: (i) => setActive(i),
      onHover: (i) => setHover(i),
      onHoverAnchor: positionTooltip,
      onArtClick: (i) => openDetail(i, { push: true }),
    });
    await gallery.init();
  } catch (err) {
    console.error('[AURÉLIA] Impossible d’ouvrir la galerie 3D :', err);
    clearInterval(loadFakeTimer);
    el.loader.classList.add('is-error');
    el.loaderLabel.textContent =
      '无法启动 3D 展厅。请使用支持 WebGL 2 的桌面浏览器（Chrome / Edge / Firefox），并确认已启用硬件加速。';
    el.loaderPct.textContent = '';
    el.loaderFill.style.width = '0%';
    return;
  }

  // Opt-in diagnostic handle for the regression bench (?bench=1); inert otherwise
  if (new URLSearchParams(location.search).has('bench')) window.__gallery = gallery;

  // Deep-link straight into an artwork page if the URL asks for it
  const route = parseRoute();
  if (route.view === 'detail') {
    openDetail(route.index, { push: false, initial: true });
  } else if (route.view === 'visit') {
    openInfo({ push: false });
  }

  clearInterval(loadFakeTimer);
  setLoader(100, 'Les portes s’ouvrent…');
  await wait(620);

  // Lift the curtain
  el.loader.classList.add('is-done');
  document.body.classList.remove('is-loading');
  requestAnimationFrame(() => {
    revealed = true;
    document.body.classList.add('is-ready');
    if (finePointer) document.body.classList.add('has-cursor');
    fitDetailFrame();
    if (currentDetail === null) {
      setActive(activeIndex, true);
    }
  });
  window.setTimeout(() => {
    if (el.loader && el.loader.parentNode) el.loader.parentNode.removeChild(el.loader);
  }, 1600);
}

boot();
