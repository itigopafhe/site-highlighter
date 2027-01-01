import {
  DEFAULT_META,
  DEFAULT_TEXT_COLOR_PRESETS,
  DEFAULT_PEN_QUICK_COLORS,
  DEFAULT_TEXT_QUICK_COLORS,
  JUMP_KEY,
  META_KEY,
  SCHEMA_VERSION,
  TEXT_FONTS,
  TEXT_SIZES
} from './constants.js';
import { deepClone, isValidHexColor, normalizeHexColor, noteHasHandwriting } from './utils.js';

const LEGACY_HIGHLIGHT_LABELS = {
  'hl-yellow': '重要',
  'hl-red': '最優先',
  'hl-blue': '用語・調べ物',
  'hl-green': '引用・メモ'
};

function sanitizeTextSettings(settings) {
  const src = settings && typeof settings === 'object' ? settings : {};
  const quick = Array.isArray(src.textQuickColors)
    ? src.textQuickColors.filter(isValidHexColor).map((c) => normalizeHexColor(c))
    : [];
  const presets = Array.isArray(src.textColorPresets)
    ? src.textColorPresets.filter(isValidHexColor).map((c) => normalizeHexColor(c))
    : [];
  const penQuick = Array.isArray(src.penQuickColors)
    ? src.penQuickColors.filter(isValidHexColor).map((c) => normalizeHexColor(c))
    : [];
  const penPresets = Array.isArray(src.penColorPresets)
    ? src.penColorPresets.filter(isValidHexColor).map((c) => normalizeHexColor(c))
    : [];
  return {
    ...DEFAULT_META.settings,
    ...src,
    defaultTextSize: TEXT_SIZES.some((s) => s.id === src.defaultTextSize)
      ? src.defaultTextSize
      : DEFAULT_META.settings.defaultTextSize,
    defaultTextFont: TEXT_FONTS.some((f) => f.id === src.defaultTextFont)
      ? src.defaultTextFont
      : DEFAULT_META.settings.defaultTextFont,
    defaultTextColor: normalizeHexColor(src.defaultTextColor, DEFAULT_META.settings.defaultTextColor),
    textQuickColors: quick.length >= 1 ? quick.slice(0, 6) : [...DEFAULT_TEXT_QUICK_COLORS],
    textColorPresets: presets.length >= 1 ? presets : [...DEFAULT_TEXT_COLOR_PRESETS],
    penQuickColors: penQuick.length >= 1 ? penQuick.slice(0, 6) : [...DEFAULT_PEN_QUICK_COLORS],
    penColorPresets: penPresets.length >= 1 ? penPresets : [...DEFAULT_TEXT_COLOR_PRESETS]
  };
}

// =========================================================
// ストレージ層（GM API ＋ localStorageフォールバック）
// =========================================================
export async function storageGet(key, fallback) {
  try {
    if (typeof GM !== 'undefined' && typeof GM.getValue === 'function') {
      const raw = await GM.getValue(key, null);
      if (raw === null || raw === undefined) return fallback;
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    }
    const ls = localStorage.getItem('__gn_' + key);
    return ls ? JSON.parse(ls) : fallback;
  } catch {
    return fallback;
  }
}

export async function storageSet(key, val) {
  const serialized = JSON.stringify(val);
  if (typeof GM !== 'undefined' && typeof GM.setValue === 'function') {
    await GM.setValue(key, serialized);
  } else {
    localStorage.setItem('__gn_' + key, serialized);
  }
}

export async function storageRemove(key) {
  if (typeof GM !== 'undefined' && typeof GM.deleteValue === 'function') {
    await GM.deleteValue(key);
  } else {
    localStorage.removeItem('__gn_' + key);
  }
}

export async function storageListKeys() {
  if (typeof GM !== 'undefined' && typeof GM.listValues === 'function') {
    const keys = await GM.listValues();
    return Array.isArray(keys) ? keys : [];
  }
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('__gn_')) {
      keys.push(k.slice(5));
    }
  }
  return keys;
}

export function getStorageMode() {
  if (typeof GM !== 'undefined' && typeof GM.getValue === 'function') {
    return 'gm';
  }
  return 'localStorage';
}

export async function loadMeta() {
  const saved = await storageGet(META_KEY, null);
  if (!saved || typeof saved !== 'object') {
    const fresh = deepClone(DEFAULT_META);
    await storageSet(META_KEY, fresh);
    return fresh;
  }
  const merged = {
    ...deepClone(DEFAULT_META),
    ...saved,
    settings: sanitizeTextSettings(saved.settings),
    highlightPalette: Array.isArray(saved.highlightPalette)
      ? saved.highlightPalette
      : deepClone(DEFAULT_META.highlightPalette),
    paperPalette: Array.isArray(saved.paperPalette)
      ? saved.paperPalette
      : deepClone(DEFAULT_META.paperPalette),
    pages: saved.pages && typeof saved.pages === 'object' ? saved.pages : {}
  };

  // 旧デフォルトの用途ラベルがそのまま残っていれば色名ラベル（黄/赤/青/緑）へ移行
  if (Array.isArray(merged.highlightPalette)) {
    let migrated = false;
    merged.highlightPalette = merged.highlightPalette.map((col) => {
      if (LEGACY_HIGHLIGHT_LABELS[col.id] && col.label === LEGACY_HIGHLIGHT_LABELS[col.id]) {
        const nextDef = DEFAULT_META.highlightPalette.find((d) => d.id === col.id);
        if (nextDef) {
          migrated = true;
          return { ...col, label: nextDef.label };
        }
      }
      return col;
    });
    if (migrated) {
      await storageSet(META_KEY, merged);
    }
  }

  return merged;
}

export async function saveMeta(nextMeta) {
  const base = deepClone(DEFAULT_META);
  const safe = {
    ...base,
    ...(nextMeta && typeof nextMeta === 'object' ? nextMeta : {}),
    schemaVersion: SCHEMA_VERSION,
    settings: sanitizeTextSettings(nextMeta && nextMeta.settings),
    highlightPalette:
      nextMeta && Array.isArray(nextMeta.highlightPalette) && nextMeta.highlightPalette.length > 0
        ? nextMeta.highlightPalette
        : base.highlightPalette,
    paperPalette:
      nextMeta && Array.isArray(nextMeta.paperPalette) && nextMeta.paperPalette.length > 0
        ? nextMeta.paperPalette
        : base.paperPalette,
    pages: nextMeta && nextMeta.pages && typeof nextMeta.pages === 'object' ? nextMeta.pages : {},
    updatedAt: new Date().toISOString()
  };
  await storageSet(META_KEY, safe);
  return safe;
}

export async function loadPageData(urlHash, normUrl) {
  const key = 'gn_page_' + urlHash;
  const saved = await storageGet(key, null);
  if (saved && Array.isArray(saved.annotations)) {
    if (!Object.prototype.hasOwnProperty.call(saved, 'pageNote')) {
      saved.pageNote = null;
    }
    return saved;
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    urlHash,
    url: normUrl || '',
    title: (normUrl && normUrl !== '' ? normUrl : document.title) || '',
    pageNote: null,
    annotations: []
  };
}

export async function loadPageDataByHash(urlHash) {
  const saved = await storageGet('gn_page_' + urlHash, null);
  if (saved && Array.isArray(saved.annotations)) {
    if (!Object.prototype.hasOwnProperty.call(saved, 'pageNote')) {
      saved.pageNote = null;
    }
    return saved;
  }
  return null;
}

export async function savePageAndSyncMeta(state, pageData) {
  const pageKey = 'gn_page_' + pageData.urlHash;
  if (!pageData.title) {
    pageData.title = document.title || pageData.url;
  }
  if (!Object.prototype.hasOwnProperty.call(pageData, 'pageNote')) {
    pageData.pageNote = null;
  }
  await storageSet(pageKey, pageData);

  const latestMeta = await loadMeta();
  const count = pageData.annotations.length;
  if (count === 0 && !pageData.pageNote) {
    delete latestMeta.pages[pageData.urlHash];
  } else {
    const hasHw = pageData.annotations.some((a) => noteHasHandwriting(a.note));
    const prevTags =
      (latestMeta.pages[pageData.urlHash] && latestMeta.pages[pageData.urlHash].tags) || [];
    latestMeta.pages[pageData.urlHash] = {
      url: pageData.url,
      title: pageData.title,
      tags: prevTags,
      annotationCount: count,
      hasHandwriting: hasHw,
      updatedAt: new Date().toISOString()
    };
  }
  latestMeta.updatedAt = new Date().toISOString();
  await storageSet(META_KEY, latestMeta);
  if (state) state.meta = latestMeta;
  return latestMeta;
}

export async function deletePageAndSyncMeta(urlHash) {
  await storageRemove('gn_page_' + urlHash);
  const latestMeta = await loadMeta();
  delete latestMeta.pages[urlHash];
  latestMeta.updatedAt = new Date().toISOString();
  await storageSet(META_KEY, latestMeta);
  return latestMeta;
}

export async function exportAllData() {
  const meta = await loadMeta();
  const keys = await storageListKeys();
  const pages = {};
  for (const key of keys) {
    if (!key.startsWith('gn_page_')) continue;
    const urlHash = key.slice('gn_page_'.length);
    const pageData = await storageGet(key, null);
    if (pageData && typeof pageData === 'object') {
      if (!Object.prototype.hasOwnProperty.call(pageData, 'pageNote')) {
        pageData.pageNote = null;
      }
      pages[urlHash] = pageData;
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    meta,
    pages
  };
}

function isNewerIso(a, b) {
  const ta = Date.parse(a || '') || 0;
  const tb = Date.parse(b || '') || 0;
  return ta > tb;
}

export async function importAllData(backup, mode) {
  if (!backup || typeof backup !== 'object' || !backup.pages || typeof backup.pages !== 'object') {
    throw new Error('バックアップJSONの形式が不正です');
  }
  const importMode = mode === 'overwrite' ? 'overwrite' : 'merge';

  if (importMode === 'overwrite') {
    const existingKeys = await storageListKeys();
    for (const key of existingKeys) {
      if (key.startsWith('gn_page_')) {
        await storageRemove(key);
      }
    }
    const nextMeta = await saveMeta(backup.meta || deepClone(DEFAULT_META));
    for (const [urlHash, pageData] of Object.entries(backup.pages)) {
      if (!pageData || !Array.isArray(pageData.annotations)) continue;
      const safePage = {
        schemaVersion: SCHEMA_VERSION,
        urlHash,
        url: pageData.url || '',
        title: pageData.title || pageData.url || urlHash,
        pageNote: Object.prototype.hasOwnProperty.call(pageData, 'pageNote') ? pageData.pageNote : null,
        annotations: pageData.annotations
      };
      await storageSet('gn_page_' + urlHash, safePage);
    }
    await rebuildMetaFromPages(nextMeta);
    return { mode: 'overwrite', pageCount: Object.keys(backup.pages).length };
  }

  // merge モード：ID単位で updatedAt が新しい方を採用
  const currentMeta = await loadMeta();
  const inMeta = backup.meta && typeof backup.meta === 'object' ? backup.meta : {};

  if (Array.isArray(inMeta.highlightPalette)) {
    const existingHlIds = new Set(currentMeta.highlightPalette.map((c) => c.id));
    for (const col of inMeta.highlightPalette) {
      if (col && col.id && !existingHlIds.has(col.id)) {
        currentMeta.highlightPalette.push(col);
      }
    }
  }
  if (Array.isArray(inMeta.paperPalette)) {
    const existingPaperIds = new Set(currentMeta.paperPalette.map((p) => p.id));
    for (const p of inMeta.paperPalette) {
      if (p && p.id && !existingPaperIds.has(p.id)) {
        currentMeta.paperPalette.push(p);
      }
    }
  }

  let mergedCount = 0;
  for (const [urlHash, incomingPage] of Object.entries(backup.pages)) {
    if (!incomingPage || !Array.isArray(incomingPage.annotations)) continue;
    const existingPage = await loadPageDataByHash(urlHash);
    if (!existingPage) {
      const freshPage = {
        schemaVersion: SCHEMA_VERSION,
        urlHash,
        url: incomingPage.url || '',
        title: incomingPage.title || incomingPage.url || urlHash,
        pageNote: Object.prototype.hasOwnProperty.call(incomingPage, 'pageNote')
          ? incomingPage.pageNote
          : null,
        annotations: incomingPage.annotations
      };
      await storageSet('gn_page_' + urlHash, freshPage);
      mergedCount++;
      continue;
    }

    const annMap = new Map();
    for (const ann of existingPage.annotations) {
      if (ann && ann.id) annMap.set(ann.id, ann);
    }
    for (const ann of incomingPage.annotations) {
      if (!ann || !ann.id) continue;
      const cur = annMap.get(ann.id);
      if (!cur || isNewerIso(ann.updatedAt, cur.updatedAt)) {
        annMap.set(ann.id, ann);
      }
    }
    existingPage.annotations = Array.from(annMap.values());
    if (!existingPage.url && incomingPage.url) existingPage.url = incomingPage.url;
    if (!existingPage.title && incomingPage.title) existingPage.title = incomingPage.title;
    if (!Object.prototype.hasOwnProperty.call(existingPage, 'pageNote')) {
      existingPage.pageNote = Object.prototype.hasOwnProperty.call(incomingPage, 'pageNote')
        ? incomingPage.pageNote
        : null;
    }
    await storageSet('gn_page_' + urlHash, existingPage);

    const prevTags = (currentMeta.pages[urlHash] && currentMeta.pages[urlHash].tags) || [];
    const inTags = (inMeta.pages && inMeta.pages[urlHash] && inMeta.pages[urlHash].tags) || [];
    currentMeta.pages[urlHash] = {
      ...(currentMeta.pages[urlHash] || {}),
      tags: Array.from(new Set([...prevTags, ...inTags]))
    };
    mergedCount++;
  }

  await saveMeta(currentMeta);
  await rebuildMetaFromPages(currentMeta);
  return { mode: 'merge', pageCount: mergedCount };
}

export async function rebuildMetaFromPages(baseMeta) {
  const meta = baseMeta ? deepClone(baseMeta) : await loadMeta();
  const prevPages = meta.pages && typeof meta.pages === 'object' ? meta.pages : {};
  const nextPages = {};
  const keys = await storageListKeys();

  for (const key of keys) {
    if (!key.startsWith('gn_page_')) continue;
    const urlHash = key.slice('gn_page_'.length);
    const pageData = await storageGet(key, null);
    if (!pageData || !Array.isArray(pageData.annotations)) continue;
    if (pageData.annotations.length === 0 && !pageData.pageNote) continue;

    const prevEntry = prevPages[urlHash] || {};
    let latestUpdated = prevEntry.updatedAt || '';
    for (const ann of pageData.annotations) {
      if (ann && ann.updatedAt && isNewerIso(ann.updatedAt, latestUpdated)) {
        latestUpdated = ann.updatedAt;
      }
    }
    nextPages[urlHash] = {
      url: pageData.url || prevEntry.url || '',
      title: pageData.title || prevEntry.title || pageData.url || urlHash,
      tags: Array.isArray(prevEntry.tags) ? prevEntry.tags : [],
      annotationCount: pageData.annotations.length,
      hasHandwriting: pageData.annotations.some((a) => noteHasHandwriting(a.note)),
      updatedAt: latestUpdated || new Date().toISOString()
    };
  }

  meta.pages = nextPages;
  meta.updatedAt = new Date().toISOString();
  await storageSet(META_KEY, meta);
  return meta;
}

export async function setJumpIntent(payload) {
  const intent = {
    targetUrlHash: (payload && payload.targetUrlHash) || null,
    annotationId: (payload && payload.annotationId) || null,
    createdAt: Date.now()
  };
  await storageSet(JUMP_KEY, intent);
  return intent;
}
