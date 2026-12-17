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
import './admin.css';
import { artworks } from './data.js';
import {
  cloneText,
  normalizeText,
  pickText,
  loadAllOverrides,
  saveOverride,
  deleteOverride,
  clearOverrides,
  notifyArtworkUpdate,
  fitFrameToAspect,
} from './store.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const pad2 = (n) => String(n).padStart(2, '0');

const el = {
  storageChip: $('#storageChip'),
  draftState: $('#draftState'),
  saveBtn: $('#saveBtn'),

  moduleList: $('#moduleList'),
  resetAllBtn: $('#resetAllBtn'),

  previewBadge: $('#previewBadge'),
  previewScroll: $('#previewScroll'),
  previewCard: $('#previewCard'),
  previewWatermark: $('#previewWatermark'),
  previewStage: $('#previewStage'),
  previewFrame: $('#previewFrame'),
  previewWindow: $('#previewWindow'),
  previewImage: $('#previewImage'),
  previewReflection: $('#previewReflection'),
  previewStageNote: $('#previewStageNote'),
  previewNum: $('#previewNum'),
  previewTitleFr: $('#previewTitleFr'),
  previewTitleZh: $('#previewTitleZh'),
  previewArtist: $('#previewArtist'),
  previewArtistLife: $('#previewArtistLife'),
  previewTagline: $('#previewTagline'),
  previewLead: $('#previewLead'),
  previewBody: $('#previewBody'),
  previewQuote: $('#previewQuote'),
  previewDetails: $('#previewDetails'),
  previewMeta: $('#previewMeta'),
  previewCredit: $('#previewCredit'),

  editModuleName: $('#editModuleName'),
  editDirty: $('#editDirty'),
  editForm: $('#editForm'),
  imageDrop: $('#imageDrop'),
  imageInput: $('#imageInput'),
  imgThumb: $('#imgThumb'),
  imgMeta: $('#imgMeta'),
  imgFit: $('#imgFit'),
  resetImageBtn: $('#resetImageBtn'),
  editStatus: $('#editStatus'),
  undoBtn: $('#undoBtn'),
  resetBtn: $('#resetBtn'),

  toast: $('#admToast'),
  dialog: $('#admDialog'),
  dialogKicker: $('#admDialogKicker'),
  dialogTitle: $('#admDialogTitle'),
  dialogMsg: $('#admDialogMsg'),
  dialogActions: $('#admDialogActions'),
};

/* ------------------------------------------------------------------ */
/*  State                                                              */
/* ------------------------------------------------------------------ */
const state = {
  current: 0,
  /** Saved overrides by slug, kept in sync with IndexedDB. */
  records: {},
  /** Working copy of the editable fields of the selected artwork. */
  draftText: null,
  /** null = default artwork image; otherwise { full, thumb, fullUrl, thumbUrl, ... }. */
  draftImage: null,
  saving: false,
  processingImage: false,
  items: [],
};

/** Required fields, in DOM order, used by save validation. */
const REQUIRED_FIELDS = [
  ['titleZh', '中文标题'],
  ['title', '原文标题'],
  ['artist', '艺术家'],
  ['artistZh', '艺术家（中文）'],
  ['artistLife', '国籍 / 生卒'],
  ['date', '年代'],
  ['year', '年份'],
  ['medium', '材质（原文）'],
  ['mediumZh', '材质（中文）'],
  ['dimensions', '尺寸'],
  ['dimensionsShort', '尺寸（展签）'],
  ['tagline', '一句话导语'],
  ['lead', '导语'],
  ['body.0', '正文第一段'],
  ['body.1', '正文第二段'],
  ['quote', '引语'],
  ['details.0.k', '细节一 · 小标题'],
  ['details.0.v', '细节一 · 说明'],
  ['details.1.k', '细节二 · 小标题'],
  ['details.1.v', '细节二 · 说明'],
  ['details.2.k', '细节三 · 小标题'],
  ['details.2.v', '细节三 · 说明'],
  ['credit', '来源说明'],
];

const getPath = (obj, path) => path.split('.').reduce((cur, key) => (cur == null ? undefined : cur[key]), obj);
const setPath = (obj, path, value) => {
  const keys = path.split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) cur = cur[keys[i]];
  cur[keys[keys.length - 1]] = value;
};

const currentArt = () => artworks[state.current];

function hydrateRecord(rec) {
  if (!rec) return rec;
  const img = rec.image;
  if (img && typeof Blob !== 'undefined' && img.full instanceof Blob) {
    if (!img.fullUrl) img.fullUrl = URL.createObjectURL(img.full);
    if (!img.thumbUrl) img.thumbUrl = img.thumb instanceof Blob ? URL.createObjectURL(img.thumb) : img.fullUrl;
  }
  return rec;
}

function currentDirty() {
  if (!state.draftText) return false;
  const art = currentArt();
  const rec = state.records[art.slug];
  const baseText = rec && rec.text ? normalizeText(rec.text) : pickText(art);
  const textDirty = JSON.stringify(normalizeText(state.draftText)) !== JSON.stringify(baseText);
  const imageDirty = (state.draftImage || null) !== ((rec && rec.image) || null);
  return textDirty || imageDirty;
}

/* ------------------------------------------------------------------ */
/*  Toast & dialog                                                     */
/* ------------------------------------------------------------------ */
let toastTimer = 0;

function showToast(message, kind = 'ok') {
  el.toast.textContent = message;
  el.toast.classList.toggle('is-error', kind === 'error');
  el.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.toast.classList.remove('is-visible'), 3400);
}

function openDialog({ kicker = 'Confirmation', title, message, buttons, cancelKey = 'cancel' }) {
  return new Promise((resolve) => {
    let settled = false;
    el.dialogKicker.textContent = kicker;
    el.dialogTitle.textContent = title;
    el.dialogMsg.textContent = message || '';
    el.dialogMsg.hidden = !message;
    el.dialogActions.replaceChildren();

    const finish = (key) => {
      if (settled) return;
      settled = true;
      el.dialog.removeEventListener('cancel', onCancel);
      el.dialog.removeEventListener('click', onBackdrop);
      if (el.dialog.open) el.dialog.close();
      resolve(key);
    };
    const onCancel = (e) => {
      e.preventDefault();
      finish(cancelKey);
    };
    const onBackdrop = (e) => {
      if (e.target === el.dialog) finish(cancelKey);
    };
    el.dialog.addEventListener('cancel', onCancel);
    el.dialog.addEventListener('click', onBackdrop);

    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `adm-btn adm-btn--${b.kind || 'ghost'} adm-btn--small`;
      btn.textContent = b.label;
      btn.dataset.action = b.key;
      btn.addEventListener('click', () => finish(b.key));
      if (b.autofocus) btn.dataset.autofocus = 'true';
      el.dialogActions.appendChild(btn);
    }

    el.dialog.showModal();
    const auto = el.dialogActions.querySelector('[data-autofocus]') || el.dialogActions.querySelector('.adm-btn--ghost');
    if (auto) auto.focus();
  });
}

/* ------------------------------------------------------------------ */
/*  Draft lifecycle                                                    */
/* ------------------------------------------------------------------ */
function loadDraft(index) {
  state.current = index;
  const art = artworks[index];
  const saved = state.records[art.slug];
  if (saved) hydrateRecord(saved);
  state.draftText = saved && saved.text ? cloneText(saved.text) : pickText(art);
  state.draftImage = (saved && saved.image) || null;
  $$('.is-invalid', el.editForm).forEach((node) => {
    node.classList.remove('is-invalid');
    node.removeAttribute('aria-invalid');
  });
  // Keep the form in lockstep with the draft: every path that swaps the
  // draft (module switch, undo, reset) must also repaint the inputs.
  fillForm();
}

function revokePendingDraft() {
  const img = state.draftImage;
  if (img && img.pending) {
    URL.revokeObjectURL(img.fullUrl);
    URL.revokeObjectURL(img.thumbUrl);
  }
}

async function requestSelect(index) {
  if (index === state.current || state.saving || state.processingImage) return;
  if (currentDirty()) {
    const name = (state.draftText.titleZh || artworks[state.current].titleZh || '').trim();
    const choice = await openDialog({
      kicker: 'Modifications non enregistrées',
      title: '切换作品前要保存吗？',
      message: `「${name}」还有尚未保存的修改，切换后这些修改将丢失。`,
      buttons: [
        { key: 'cancel', label: '取消', kind: 'ghost' },
        { key: 'discard', label: '放弃并切换', kind: 'danger' },
        { key: 'save', label: '保存并切换', kind: 'gold', autofocus: true },
      ],
      cancelKey: 'cancel',
    });
    if (choice === 'cancel') return;
    if (choice === 'save') {
      const ok = await saveCurrent();
      if (!ok) return;
    } else {
      revokePendingDraft();
    }
  }
  loadDraft(index);
  renderAll();
  el.previewScroll.scrollTop = 0;
}

function undoChanges() {
  if (!currentDirty() || state.saving) return;
  revokePendingDraft();
  loadDraft(state.current);
  renderAll();
  showToast('已撤销未保存的修改');
}

/* ------------------------------------------------------------------ */
/*  Validation                                                         */
/* ------------------------------------------------------------------ */
function validateText(text) {
  const errors = [];
  for (const [field, label] of REQUIRED_FIELDS) {
    if (!String(getPath(text, field) ?? '').trim()) errors.push({ field, label });
  }
  const link = String(text.metUrl ?? '').trim();
  if (link) {
    let ok = false;
    try {
      const url = new URL(link);
      ok = url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      ok = false;
    }
    if (!ok) errors.push({ field: 'metUrl', label: '馆藏链接（需以 http:// 或 https:// 开头）' });
  }
  return errors;
}

function markInvalid(errors) {
  $$('.is-invalid', el.editForm).forEach((node) => {
    node.classList.remove('is-invalid');
    node.removeAttribute('aria-invalid');
  });
  for (const err of errors) {
    const input = el.editForm.querySelector(`[data-field="${err.field}"]`);
    if (input) {
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Save / reset                                                       */
/* ------------------------------------------------------------------ */
async function saveCurrent() {
  if (state.saving || state.processingImage) return false;
  if (!currentDirty()) {
    showToast('没有需要保存的修改');
    return true;
  }

  const art = currentArt();
  const text = normalizeText(state.draftText);
  const errors = validateText(text);
  if (errors.length) {
    markInvalid(errors);
    const head = errors.slice(0, 2).map((e) => e.label).join('、');
    showToast(`请先补全必填项：${head}${errors.length > 2 ? ` 等 ${errors.length} 项` : ''}`, 'error');
    const first = el.editForm.querySelector('.is-invalid');
    if (first) {
      first.focus({ preventScroll: false });
      if (typeof first.scrollIntoView === 'function') first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    return false;
  }

  state.saving = true;
  syncChrome();
  try {
    const defaults = pickText(art);
    const textChanged = JSON.stringify(text) !== JSON.stringify(defaults);
    const record = { slug: art.slug, updatedAt: Date.now() };
    if (textChanged) record.text = text;
    if (state.draftImage) {
      const img = state.draftImage;
      record.image = {
        full: img.full,
        thumb: img.thumb,
        width: img.width,
        height: img.height,
        size: img.size,
        name: img.name,
      };
    }

    if (!record.text && !record.image) {
      await deleteOverride(art.slug);
      delete state.records[art.slug];
      state.draftImage = null;
    } else {
      await saveOverride(record);
      if (record.image && state.draftImage) {
        record.image.fullUrl = state.draftImage.fullUrl;
        record.image.thumbUrl = state.draftImage.thumbUrl;
        state.draftImage = record.image;
        state.draftImage.pending = false;
      } else if (!record.image) {
        state.draftImage = null;
      }
      state.records[art.slug] = record;
    }

    state.draftText = textChanged ? cloneText(text) : pickText(art);
    fillForm();
    renderPreviewText();
    renderPreviewImage();
    state.saving = false;
    syncChrome();
    notifyArtworkUpdate();
    showToast('已保存，首页内容已同步更新');
    return true;
  } catch (err) {
    console.error('[AURÉLIA admin] Enregistrement impossible :', err);
    state.saving = false;
    syncChrome();
    showToast('保存失败：浏览器本地存储不可用或空间不足', 'error');
    return false;
  }
}

async function resetCurrent() {
  if (state.saving || state.processingImage) return;
  const art = currentArt();
  const hadSaved = !!state.records[art.slug];
  if (!hadSaved && !currentDirty()) {
    showToast('当前已是默认信息');
    return;
  }
  const name = (state.draftText.titleZh || art.titleZh || '').trim();
  const choice = await openDialog({
    kicker: 'Réinitialiser',
    title: '恢复为默认信息？',
    message: `将清除「${name}」已保存的自定义文字与图像并恢复原始内容${currentDirty() ? '，尚未保存的修改也会一并放弃' : ''}。`,
    buttons: [
      { key: 'cancel', label: '取消', kind: 'ghost', autofocus: true },
      { key: 'reset', label: '恢复默认', kind: 'danger' },
    ],
    cancelKey: 'cancel',
  });
  if (choice !== 'reset') return;

  try {
    revokePendingDraft();
    if (hadSaved) {
      await deleteOverride(art.slug);
      delete state.records[art.slug];
    }
    loadDraft(state.current);
    renderAll();
    if (hadSaved) notifyArtworkUpdate();
    showToast(hadSaved ? '已恢复默认信息，首页已同步更新' : '已恢复默认信息');
  } catch (err) {
    console.error('[AURÉLIA admin] Réinitialisation impossible :', err);
    showToast('恢复失败：浏览器本地存储不可用', 'error');
  }
}

async function resetAll() {
  if (state.saving || state.processingImage) return;
  const savedSlugs = Object.keys(state.records);
  if (!savedSlugs.length && !currentDirty()) {
    showToast('所有作品当前均为默认信息');
    return;
  }
  const choice = await openDialog({
    kicker: 'Réinitialiser',
    title: '恢复全部默认信息？',
    message: `将清除所有作品已保存的自定义文字与图像${savedSlugs.length ? `（共 ${savedSlugs.length} 幅）` : ''}，全部模块恢复为原始内容。`,
    buttons: [
      { key: 'cancel', label: '取消', kind: 'ghost', autofocus: true },
      { key: 'reset', label: '全部恢复默认', kind: 'danger' },
    ],
    cancelKey: 'cancel',
  });
  if (choice !== 'reset') return;

  try {
    revokePendingDraft();
    if (savedSlugs.length) {
      await clearOverrides();
      notifyArtworkUpdate();
    }
    state.records = {};
    loadDraft(state.current);
    renderAll();
    showToast(savedSlugs.length ? '已清除全部自定义信息，首页已恢复默认' : '已恢复默认信息');
  } catch (err) {
    console.error('[AURÉLIA admin] Réinitialisation globale impossible :', err);
    showToast('恢复失败：浏览器本地存储不可用', 'error');
  }
}

/* ------------------------------------------------------------------ */
/*  Sidebar (module list)                                              */
/* ------------------------------------------------------------------ */
function buildModuleList() {
  el.moduleList.replaceChildren();
  state.items = artworks.map((art, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'adm-mod interactive';
    btn.id = `adm-mod-${i}`;
    btn.dataset.index = String(i);
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-controls', 'editForm');

    const num = document.createElement('span');
    num.className = 'adm-mod__num';
    num.textContent = pad2(i + 1);

    const thumbWrap = document.createElement('span');
    thumbWrap.className = 'adm-mod__thumb';
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    thumbWrap.appendChild(img);

    const text = document.createElement('span');
    text.className = 'adm-mod__text';
    const zh = document.createElement('span');
    zh.className = 'adm-mod__zh';
    const sub = document.createElement('span');
    sub.className = 'adm-mod__sub';
    const meta = document.createElement('span');
    meta.className = 'adm-mod__meta';
    const dot = document.createElement('span');
    dot.className = 'adm-mod__dot';
    dot.setAttribute('aria-hidden', 'true');
    const badge = document.createElement('span');
    badge.className = 'adm-mod__badge';
    badge.textContent = '已自定义';
    meta.append(dot, badge);
    text.append(zh, sub, meta);

    btn.append(num, thumbWrap, text);
    btn.addEventListener('click', () => requestSelect(i));
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const next = (i + (e.key === 'ArrowDown' ? 1 : -1) + artworks.length) % artworks.length;
      const target = state.items[next] && state.items[next].btn;
      if (target) {
        target.focus();
        target.click();
      }
    });

    el.moduleList.appendChild(btn);
    return { btn, img, zh, sub, badge };
  });
}

function refreshSidebar() {
  artworks.forEach((art, i) => {
    const item = state.items[i];
    if (!item) return;
    const isCurrent = i === state.current;
    const rec = state.records[art.slug];
    if (rec) hydrateRecord(rec);

    const live = isCurrent ? state.draftText : rec && rec.text ? rec.text : art;
    const title = (live.titleZh || '').trim() || '未命名作品';
    const artist = (live.artist || '').trim();
    const date = (live.date || '').trim();
    const sub = [artist, date].filter(Boolean).join(' · ');

    item.zh.textContent = title;
    item.zh.title = title;
    item.sub.textContent = sub || '—';
    item.btn.classList.toggle('is-active', isCurrent);
    item.btn.classList.toggle('has-custom', !!rec);
    item.btn.classList.toggle('is-dirty', isCurrent && currentDirty());
    item.btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
    item.btn.tabIndex = isCurrent ? 0 : -1;

    const thumbSrc = isCurrent
      ? state.draftImage
        ? state.draftImage.thumbUrl
        : art.thumb
      : rec && rec.image && rec.image.thumbUrl
        ? rec.image.thumbUrl
        : art.thumb;
    if (item.img.getAttribute('src') !== thumbSrc) item.img.src = thumbSrc;
  });

  const liveTitle = (state.draftText.titleZh || artworks[state.current].titleZh || '').trim();
  el.editModuleName.textContent = `N° ${pad2(state.current + 1)} · ${liveTitle || '未命名作品'}`;
}

/* ------------------------------------------------------------------ */
/*  Preview (mirrors the artwork page information layout)              */
/* ------------------------------------------------------------------ */
function appendMetaEntry(dl, label, value) {
  const wrap = document.createElement('div');
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  String(value ?? '')
    .split('\n')
    .forEach((line, i) => {
      if (i > 0) dd.appendChild(document.createElement('br'));
      dd.appendChild(document.createTextNode(line));
    });
  wrap.append(dt, dd);
  dl.appendChild(wrap);
}

function renderPreviewText() {
  const art = currentArt();
  const t = state.draftText;
  const idx = state.current;
  const n = artworks.length;

  el.previewCard.style.setProperty('--detail-glow', art.glow);
  el.previewWatermark.textContent = pad2(idx + 1);
  el.previewNum.textContent = `N° ${pad2(idx + 1)}`;
  el.previewBadge.textContent = `N° ${pad2(idx + 1)} / ${pad2(n)}`;

  el.previewTitleFr.textContent = t.title;
  el.previewTitleFr.hidden = !t.title.trim();
  el.previewTitleZh.textContent = t.titleZh;
  el.previewTitleZh.hidden = !t.titleZh.trim();
  el.previewArtist.textContent = t.artist;
  el.previewArtistLife.textContent = t.artistLife;
  el.previewArtistLife.hidden = !t.artistLife.trim();
  el.previewTagline.textContent = t.tagline;
  el.previewTagline.hidden = !t.tagline.trim();
  el.previewLead.textContent = t.lead;
  el.previewLead.hidden = !t.lead.trim();
  el.previewQuote.textContent = t.quote;
  el.previewQuote.hidden = !t.quote.trim();

  el.previewBody.replaceChildren();
  for (const paragraph of t.body) {
    if (!paragraph.trim()) continue;
    const p = document.createElement('p');
    p.textContent = paragraph;
    el.previewBody.appendChild(p);
  }

  el.previewDetails.replaceChildren();
  for (const detail of t.details) {
    const card = document.createElement('div');
    card.className = 'detail-detail';
    const k = document.createElement('div');
    k.className = 'detail-detail__k';
    k.textContent = detail.k || '—';
    const v = document.createElement('div');
    v.className = 'detail-detail__v';
    v.textContent = detail.v;
    card.append(k, v);
    el.previewDetails.appendChild(card);
  }

  el.previewMeta.replaceChildren();
  const artistLines = [t.artist, [t.artistZh, t.artistLife].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
  const techniqueLines = [t.mediumZh, t.medium].filter(Boolean).join('\n');
  appendMetaEntry(el.previewMeta, 'Artiste', artistLines || '—');
  appendMetaEntry(el.previewMeta, 'Année', t.year || '—');
  appendMetaEntry(el.previewMeta, 'Technique', techniqueLines || '—');
  appendMetaEntry(el.previewMeta, 'Dimensions', t.dimensions || '—');
  appendMetaEntry(el.previewMeta, 'Salle', 'Salle d’Honneur · Galerie Dorée');
  appendMetaEntry(el.previewMeta, 'Collection', 'Aurélia · Images en open access (CC0)');

  const credit = t.credit.trim();
  el.previewCredit.textContent = `图像来源：${credit ? `${credit}. ` : ''}The Metropolitan Museum of Art, New York（开放获取 CC0）。`;

  el.previewStageNote.textContent = [t.mediumZh, t.dimensions].filter(Boolean).join(' · ') || '—';
}

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Aspect ratio (width / height) the frame should take for the current draft. */
function currentAspect() {
  const img = state.draftImage;
  const art = currentArt();
  return img && img.width > 0 && img.height > 0 ? img.width / img.height : art.imageAspect;
}

const COMMON_RATIOS = [
  [1, 1], [5, 4], [4, 3], [3, 2], [16, 10], [16, 9], [21, 9], [2, 1], [3, 1],
  [4, 5], [3, 4], [2, 3], [10, 16], [9, 16], [9, 21], [1, 2], [1, 3],
];

function formatRatio(aspect) {
  for (const [rw, rh] of COMMON_RATIOS) {
    const target = rw / rh;
    if (Math.abs(aspect - target) / target < 0.004) return `${rw} : ${rh}`;
  }
  return aspect >= 1 ? `${aspect.toFixed(2)} : 1` : `1 : ${(1 / aspect).toFixed(2)}`;
}

function updateImageMeta() {
  const img = state.draftImage;
  const art = currentArt();
  const aspect = currentAspect();
  const fit = fitFrameToAspect(art, aspect);
  const fitNote = `画框自适应 ${formatRatio(aspect)} · 展厅尺寸约 ${fit.w.toFixed(2)} × ${fit.h.toFixed(2)} m`;
  if (img) {
    const name = img.name ? ` · ${img.name}` : '';
    el.imgMeta.textContent = `自定义图像 · ${img.width} × ${img.height} px · ${formatBytes(img.size)}${name}`;
    el.imgFit.textContent = fitNote;
    el.imgFit.hidden = false;
    return;
  }
  const w = el.previewImage.naturalWidth;
  const h = el.previewImage.naturalHeight;
  el.imgMeta.textContent = w && h ? `默认图像 · ${w} × ${h} px` : '默认图像';
  el.imgFit.textContent = fitNote;
  el.imgFit.hidden = false;
}

function renderPreviewImage() {
  const art = currentArt();
  const img = state.draftImage;
  const fullUrl = img ? img.fullUrl : art.image;
  const thumbUrl = img ? img.thumbUrl : art.thumb;

  if (el.previewImage.getAttribute('src') !== fullUrl) el.previewImage.src = fullUrl;
  if (el.previewReflection.getAttribute('src') !== thumbUrl) el.previewReflection.src = thumbUrl;
  if (el.imgThumb.getAttribute('src') !== thumbUrl) el.imgThumb.src = thumbUrl;

  const title = (state.draftText.titleZh || art.titleZh || '').trim();
  el.previewImage.alt = title ? `${title}，${state.draftText.artist || art.artist}` : '';
  el.imgThumb.alt = title ? `${title} 缩略图` : '';
  el.resetImageBtn.disabled = !img;
  el.imageDrop.classList.toggle('has-custom', !!img);
  updateImageMeta();
  requestAnimationFrame(fitPreviewFrame);
}

function fitPreviewFrame() {
  const art = currentArt();
  const stageW = el.previewStage.clientWidth;
  if (!stageW || !art) return;
  const aspect = currentAspect();
  const availW = Math.max(150, stageW - 92);
  const maxH = Math.min(430, Math.max(228, window.innerHeight * 0.42));
  const h = Math.min(maxH, availW / aspect);
  const w = h * aspect;
  el.previewWindow.style.width = `${Math.round(w)}px`;
  el.previewWindow.style.height = `${Math.round(h)}px`;
}

/* ------------------------------------------------------------------ */
/*  Form + chrome sync                                                 */
/* ------------------------------------------------------------------ */
function fillForm() {
  $$('[data-field]', el.editForm).forEach((input) => {
    input.value = getPath(state.draftText, input.dataset.field) ?? '';
    input.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
  });
  el.editForm.scrollTop = 0;
}

function syncChrome() {
  if (!state.draftText) return;
  const dirty = currentDirty();
  const art = currentArt();
  const saved = !!state.records[art.slug];

  refreshSidebar();

  el.draftState.textContent = state.saving ? '正在保存…' : dirty ? '有未保存的修改' : saved ? '已保存 · 已同步' : '已保存';
  el.draftState.classList.toggle('is-dirty', dirty);
  el.saveBtn.disabled = !dirty || state.saving || state.processingImage;
  el.undoBtn.disabled = !dirty || state.saving;
  el.resetBtn.disabled = state.saving;
  el.editDirty.hidden = !dirty;
  el.editStatus.textContent = state.saving
    ? '正在写入本地存储…'
    : dirty
      ? '修改尚未保存 · 保存后同步首页'
      : saved
        ? '已保存到本地，首页已同步'
        : '当前为默认信息';
  el.editForm.classList.toggle('is-saving', state.saving);
}

function renderAll() {
  renderPreviewText();
  renderPreviewImage();
  syncChrome();
  requestAnimationFrame(fitPreviewFrame);
}

function onDraftChanged() {
  renderPreviewText();
  syncChrome();
}

/* ------------------------------------------------------------------ */
/*  Image upload & normalisation                                       */
/* ------------------------------------------------------------------ */
async function loadDrawable(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* try without options */
    }
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  await new Promise((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Unable to decode the image'));
    img.src = url;
  });
  img._objectUrl = url;
  return img;
}

/**
 * Keep the uploaded picture whole: no cropping to the stock ratio, only a
 * proportional downscale so the long edge is at most 1440 px (full) and
 * 640 px (reflection thumbnail). The frame follows the resulting aspect.
 */
async function normalizeImageFile(file) {
  const src = await loadDrawable(file);
  const sw = src.width || src.naturalWidth;
  const sh = src.height || src.naturalHeight;
  if (!sw || !sh) throw new Error('Image has no dimensions');

  const exportAt = async (maxLong) => {
    const scale = Math.min(1, maxLong / Math.max(sw, sh));
    const w = Math.max(2, Math.round(sw * scale));
    const h = Math.max(2, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#0b0504';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, sw, sh, 0, 0, w, h);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))), 'image/jpeg', 0.88);
    });
    return { blob, width: w, height: h };
  };

  const full = await exportAt(1440);
  const thumb = await exportAt(640);
  if (typeof src.close === 'function') src.close();
  if (src._objectUrl) URL.revokeObjectURL(src._objectUrl);

  return { full: full.blob, thumb: thumb.blob, width: full.width, height: full.height };
}

async function handleImageFile(file) {
  if (state.processingImage) return;
  if (!file || !/^image\//.test(file.type)) {
    showToast('请选择 JPG、PNG 或 WebP 图片文件', 'error');
    return;
  }
  if (file.size > 30 * 1024 * 1024) {
    showToast('图片超过 30 MB，请压缩后再上传', 'error');
    return;
  }

  state.processingImage = true;
  el.imageDrop.classList.add('is-busy');
  el.imageDrop.setAttribute('aria-busy', 'true');
  syncChrome();
  try {
    const result = await normalizeImageFile(file);
    const previous = state.draftImage;
    state.draftImage = {
      ...result,
      name: file.name || 'image',
      size: file.size,
      fullUrl: URL.createObjectURL(result.full),
      thumbUrl: URL.createObjectURL(result.thumb),
      pending: true,
    };
    if (previous && previous.pending) {
      URL.revokeObjectURL(previous.fullUrl);
      URL.revokeObjectURL(previous.thumbUrl);
    }
    renderPreviewImage();
    syncChrome();
    showToast(`图像已更新，画框按 ${formatRatio(result.width / result.height)} 自适应，保存后同步到首页`);
  } catch (err) {
    console.error('[AURÉLIA admin] Traitement de l’image impossible :', err);
    showToast('无法读取该图片，请更换文件后重试', 'error');
  } finally {
    state.processingImage = false;
    el.imageDrop.classList.remove('is-busy');
    el.imageDrop.removeAttribute('aria-busy');
    syncChrome();
  }
}

function resetDraftImage() {
  if (!state.draftImage || state.processingImage) return;
  revokePendingDraft();
  state.draftImage = null;
  renderPreviewImage();
  syncChrome();
  showToast('已恢复默认图像（保存后生效）');
}

/* ------------------------------------------------------------------ */
/*  Event wiring                                                       */
/* ------------------------------------------------------------------ */
function bindForm() {
  el.editForm.addEventListener('input', (e) => {
    const field = e.target && e.target.dataset ? e.target.dataset.field : null;
    if (!field || !state.draftText) return;
    setPath(state.draftText, field, e.target.value);
    e.target.classList.remove('is-invalid');
    e.target.removeAttribute('aria-invalid');
    onDraftChanged();
  });
  el.editForm.addEventListener('submit', (e) => e.preventDefault());
}

function bindImage() {
  el.imageDrop.addEventListener('click', () => {
    if (!state.processingImage) el.imageInput.click();
  });
  el.imageInput.addEventListener('change', () => {
    const file = el.imageInput.files && el.imageInput.files[0];
    el.imageInput.value = '';
    if (file) handleImageFile(file);
  });

  ['dragenter', 'dragover'].forEach((type) =>
    el.imageDrop.addEventListener(type, (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      if (!state.processingImage) el.imageDrop.classList.add('is-drag');
    })
  );
  ['dragleave', 'dragend'].forEach((type) => el.imageDrop.addEventListener(type, () => el.imageDrop.classList.remove('is-drag')));
  el.imageDrop.addEventListener('drop', (e) => {
    e.preventDefault();
    el.imageDrop.classList.remove('is-drag');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleImageFile(file);
  });

  // Dropping a file anywhere else must not navigate away from the editor.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  el.resetImageBtn.addEventListener('click', resetDraftImage);

  el.previewImage.addEventListener('load', () => {
    fitPreviewFrame();
    updateImageMeta();
  });
}

function bindActions() {
  el.saveBtn.addEventListener('click', () => saveCurrent());
  el.undoBtn.addEventListener('click', undoChanges);
  el.resetBtn.addEventListener('click', resetCurrent);
  el.resetAllBtn.addEventListener('click', resetAll);

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!el.dialog.open) saveCurrent();
    }
  });

  window.addEventListener('resize', fitPreviewFrame);
  window.addEventListener('beforeunload', (e) => {
    if (currentDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

/* ------------------------------------------------------------------ */
/*  Boot                                                               */
/* ------------------------------------------------------------------ */
async function init() {
  try {
    const records = await loadAllOverrides();
    for (const slug of Object.keys(records)) hydrateRecord(records[slug]);
    state.records = records;
  } catch (err) {
    console.warn('[AURÉLIA admin] Stockage local indisponible :', err);
    state.records = {};
    el.storageChip.classList.add('is-error');
    el.storageChip.querySelector('span').textContent = '本地存储不可用 · Stockage indisponible';
  }

  buildModuleList();
  bindForm();
  bindImage();
  bindActions();

  loadDraft(0);
  renderAll();
  document.body.classList.add('is-ready');
}

init();
