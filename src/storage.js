import { DEFAULT_META, META_KEY, SCHEMA_VERSION } from './constants.js';
import { deepClone } from './utils.js';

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
  return {
    ...deepClone(DEFAULT_META),
    ...saved,
    settings: { ...DEFAULT_META.settings, ...(saved.settings || {}) },
    pages: saved.pages || {}
  };
}

export async function loadPageData(urlHash, normUrl) {
  const key = 'gn_page_' + urlHash;
  const saved = await storageGet(key, null);
  if (saved && Array.isArray(saved.annotations)) {
    return saved;
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    urlHash,
    url: normUrl,
    title: document.title || normUrl,
    annotations: []
  };
}

export async function savePageAndSyncMeta(state, pageData) {
  const pageKey = 'gn_page_' + pageData.urlHash;
  pageData.title = document.title || pageData.url;
  await storageSet(pageKey, pageData);

  const latestMeta = await loadMeta();
  const count = pageData.annotations.length;
  if (count === 0) {
    delete latestMeta.pages[pageData.urlHash];
  } else {
    const hasHw = pageData.annotations.some(
      (a) => a.note && a.note.handwriting && a.note.handwriting.strokes.length > 0
    );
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
