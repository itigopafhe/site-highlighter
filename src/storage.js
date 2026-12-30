import { DEFAULT_META, META_KEY, SCHEMA_VERSION } from './constants.js';
import { deepClone, noteHasHandwriting } from './utils.js';

const LEGACY_HIGHLIGHT_LABELS = {
  'hl-yellow': '重要',
  'hl-red': '最優先',
  'hl-blue': '用語・調べ物',
  'hl-green': '引用・メモ'
};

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
    settings: { ...DEFAULT_META.settings, ...(saved.settings || {}) },
    pages: saved.pages || {}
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

export async function loadPageData(urlHash, normUrl) {
  const key = 'gn_page_' + urlHash;
  const saved = await storageGet(key, null);
  if (saved && Array.isArray(saved.annotations)) {
    // 将来の記事全体ノート予約枠（pageNote: null）を旧データ読み込み時も安全に補完
    if (!Object.prototype.hasOwnProperty.call(saved, 'pageNote')) {
      saved.pageNote = null;
    }
    return saved;
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    urlHash,
    url: normUrl,
    title: document.title || normUrl,
    pageNote: null,
    annotations: []
  };
}

export async function savePageAndSyncMeta(state, pageData) {
  const pageKey = 'gn_page_' + pageData.urlHash;
  pageData.title = document.title || pageData.url;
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
  state.meta = latestMeta;
}
