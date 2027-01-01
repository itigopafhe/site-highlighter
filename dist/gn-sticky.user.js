// ==UserScript==
// @name         Site Highlighter
// @namespace    gn-web-sticky
// @version      0.2.4
// @author       itigopafhe
// @description  Web記事にマーカーを引き、テキストや手書きの付箋メモを残せるツール
// @icon         https://itigopafhe.github.io/site-highlighter/apple-touch-icon.png
// @match        https://itigopafhe.github.io/*
// @match        https://*/*
// @match        http://*/*
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM.listValues
// @homepageURL  https://itigopafhe.github.io/site-highlighter/
// @supportURL   https://itigopafhe.github.io/site-highlighter/updates.html#feedback
// @updateURL    https://itigopafhe.github.io/site-highlighter/gn-sticky.user.js
// @downloadURL  https://itigopafhe.github.io/site-highlighter/gn-sticky.user.js
// @run-at       document-idle
// ==/UserScript==
(() => {
  'use strict';

  const __GN_VERSION__ = "0.2.4";
  const __GN_BUILD_TIME__ = "2027-01-01 18:57 JST";

  // --- src/constants.js ---
  // =========================================================
  // 定数・デフォルト定義
  // =========================================================
  const SCHEMA_VERSION = 1;
  const META_KEY = 'gn_meta_v1';
  const JUMP_KEY = 'gn_jump_intent';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  
  const SELECTION_CACHE_TTL_MS = 8000;
  const PEN_ONLY_HINT_COOLDOWN_MS = 2200;
  
  const BLOCK_ANCHOR_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, dd';
  const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6';
  
  const TRACKING_PARAMS = new Set([
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'fbclid', 'gclid', 'yclid', 'mc_cid', 'mc_eid'
  ]);
  
  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION'
  ]);
  
  const TEXT_SIZES = [
    { id: 'sm', label: '小', px: 12 },
    { id: 'md', label: '中', px: 14 },
    { id: 'lg', label: '大', px: 18 }
  ];
  
  const TEXT_FONTS = [
    {
      id: 'sans',
      label: 'ゴシック',
      css: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Yu Gothic", sans-serif'
    },
    {
      id: 'serif',
      label: '明朝',
      css: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif'
    },
    {
      id: 'round',
      label: '丸ゴシック',
      css: '"Hiragino Maru Gothic ProN", "Yu Gothic", "Rounded Mplus 1c", sans-serif'
    },
    {
      id: 'mono',
      label: '等幅',
      css: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    }
  ];
  
  const DEFAULT_TEXT_QUICK_COLORS = ['#DC2626', '#2563EB', '#1F2937'];
  const DEFAULT_PEN_QUICK_COLORS = ['#1F2937', '#DC2626', '#2563EB'];
  
  const DEFAULT_TEXT_COLOR_PRESETS = [
    '#1F2937', '#5F6368', '#9AA0A6', '#C6C9CE', '#7B1FA2',
    '#DC2626', '#F25C54', '#F4978E', '#F29900', '#2563EB',
    '#0D47A1', '#0B8043', '#7CB342', '#CA8A04', '#795548'
  ];
  
  const DEFAULT_META = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    settings: {
      defaultHighlightColorId: 'hl-yellow',
      defaultPaperColorId: 'paper-cream',
      defaultPaperTemplate: 'grid',
      penAutoHighlight: true,
      overlapPriority: 'shorterFirst',
      defaultTextSize: 'md',
      defaultTextFont: 'sans',
      defaultTextColor: '#1F2937',
      textQuickColors: [...DEFAULT_TEXT_QUICK_COLORS],
      textColorPresets: [...DEFAULT_TEXT_COLOR_PRESETS],
      penQuickColors: [...DEFAULT_PEN_QUICK_COLORS],
      penColorPresets: [...DEFAULT_TEXT_COLOR_PRESETS]
    },
    highlightPalette: [
      { id: 'hl-yellow', label: '黄', hex: '#FFF176', alpha: 0.48, order: 1 },
      { id: 'hl-red', label: '赤', hex: '#FF8A80', alpha: 0.52, order: 2 },
      { id: 'hl-blue', label: '青', hex: '#80D8FF', alpha: 0.45, order: 3 },
      { id: 'hl-green', label: '緑', hex: '#B9F6CA', alpha: 0.48, order: 4 }
    ],
    paperPalette: [
      { id: 'paper-cream', label: 'クリーム', bgHex: '#FFFDF0', lineHex: '#E6E0C8', order: 1 },
      { id: 'paper-blue', label: 'ペールブルー', bgHex: '#F0F7FF', lineHex: '#D2E3F5', order: 2 },
      { id: 'paper-pink', label: 'ペールピンク', bgHex: '#FFF2F5', lineHex: '#F2D5DC', order: 3 },
      { id: 'paper-white', label: 'ホワイト', bgHex: '#FFFFFF', lineHex: '#E2E8F0', order: 4 }
    ],
    pages: {}
  };
  
  const PAPER_TEMPLATES = [
    { id: 'grid', label: '方眼' },
    { id: 'dot', label: 'ドット' },
    { id: 'ruled', label: '横罫' },
    { id: 'plain', label: '無地' }
  ];

  // --- src/utils.js ---
  // =========================================================
  // ユーティリティ（URL正規化・ハッシュ・ID・色変換・ノート生成・文字装飾）
  // =========================================================
  function normalizeUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      u.hash = '';
      for (const key of Array.from(u.searchParams.keys())) {
        if (TRACKING_PARAMS.has(key.toLowerCase())) {
          u.searchParams.delete(key);
        }
      }
      u.searchParams.sort();
      return u.toString();
    } catch {
      return rawUrl.split('#')[0];
    }
  }
  
  function hashUrl(str) {
    let h1 = 5381;
    let h2 = 2166136261;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = (((h1 << 5) + h1) ^ c) >>> 0;
      h2 = (((h2 << 6) + (h2 << 16) - h2) + c) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }
  
  function genId(prefix) {
    const t = Date.now().toString(36);
    const r = Math.random().toString(36).slice(2, 8);
    return prefix + '-' + t + r;
  }
  
  function hexToRgba(hex, alpha) {
    const clean = (hex || '#FFF176').replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) || 255;
    const g = parseInt(clean.slice(2, 4), 16) || 241;
    const b = parseInt(clean.slice(4, 6), 16) || 118;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }
  
  function isValidHexColor(val) {
    return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
  }
  
  function normalizeHexColor(val, fallback = '#1F2937') {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim();
    const withHash = trimmed.startsWith('#') ? trimmed : '#' + trimmed;
    if (/^#[0-9a-fA-F]{6}$/.test(withHash)) {
      return withHash.toUpperCase();
    }
    return fallback;
  }
  
  function isDarkHexColor(hex) {
    const clean = normalizeHexColor(hex, '#1F2937').slice(1);
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b < 150;
  }
  
  function getTextSizePx(sizeId) {
    const found = TEXT_SIZES.find((s) => s.id === sizeId);
    if (found) return found.px;
    const num = Number(sizeId);
    if (Number.isFinite(num) && num >= 11 && num <= 24) return num;
    return 14;
  }
  
  function getTextFontCss(fontId) {
    const found = TEXT_FONTS.find((f) => f.id === fontId);
    return found ? found.css : TEXT_FONTS[0].css;
  }
  
  function parseInlineStyleAttrs(attrStr) {
    const result = {};
    const parts = String(attrStr || '').split(',');
    for (const part of parts) {
      const eqIdx = part.indexOf('=');
      if (eqIdx <= 0) continue;
      const k = part.slice(0, eqIdx).trim();
      const v = part.slice(eqIdx + 1).trim();
      if (k === 'c' && isValidHexColor(v)) {
        result.c = v.toUpperCase();
      } else if (k === 's' && TEXT_SIZES.some((sz) => sz.id === v)) {
        result.s = v;
      } else if (k === 'f' && TEXT_FONTS.some((fn) => fn.id === v)) {
        result.f = v;
      }
    }
    return result;
  }
  
  function formatInlineStyleToken(attrs, innerText) {
    const pairs = [];
    if (attrs.c && isValidHexColor(attrs.c)) pairs.push('c=' + attrs.c.toUpperCase());
    if (attrs.s && TEXT_SIZES.some((sz) => sz.id === attrs.s)) pairs.push('s=' + attrs.s);
    if (attrs.f && TEXT_FONTS.some((fn) => fn.id === attrs.f)) pairs.push('f=' + attrs.f);
    if (pairs.length === 0) return innerText;
    return '{style:' + pairs.join(',') + '|' + innerText + '}';
  }
  
  function applyInlineStyleToSelection(fullText, start, end, patch) {
    const safeStart = Math.max(0, Math.min(fullText.length, start));
    const safeEnd = Math.max(safeStart, Math.min(fullText.length, end));
    if (safeStart >= safeEnd) {
      return { text: fullText, start: safeStart, end: safeEnd };
    }
    const selected = fullText.slice(safeStart, safeEnd);
    const existingMatch = selected.match(/^\{style:([a-zA-Z0-9#,=_-]+)\|([^{}]+)\}$/);
    let nextAttrs = {};
    let inner = selected;
    if (existingMatch) {
      nextAttrs = parseInlineStyleAttrs(existingMatch[1]);
      inner = existingMatch[2];
    } else {
      inner = selected.replace(/\{style:[a-zA-Z0-9#,=_-]+\|([^{}]+)\}/g, '$1');
    }
    if (patch.c) nextAttrs.c = normalizeHexColor(patch.c, '#1F2937');
    if (patch.s) nextAttrs.s = patch.s;
    if (patch.f) nextAttrs.f = patch.f;
  
    const replacement = formatInlineStyleToken(nextAttrs, inner);
    const nextText = fullText.slice(0, safeStart) + replacement + fullText.slice(safeEnd);
    return {
      text: nextText,
      start: safeStart,
      end: safeStart + replacement.length
    };
  }
  
  function stripInlineStyleSyntax(bodyText) {
    if (!bodyText || typeof bodyText !== 'string') return '';
    return bodyText.replace(/\{style:[a-zA-Z0-9#,=_-]+\|([^{}]+)\}/g, '$1');
  }
  
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
  
  function createEmptyNote(meta, initialSide) {
    const settings = (meta && meta.settings) || {};
    return {
      hasContent: false,
      paperColorId: settings.defaultPaperColorId || 'paper-cream',
      template: settings.defaultPaperTemplate || 'grid',
      lastActiveSide: initialSide || 'text',
      text: {
        body: '',
        fontSize: TEXT_SIZES.some((s) => s.id === settings.defaultTextSize)
          ? settings.defaultTextSize
          : 'md',
        fontFamily: TEXT_FONTS.some((f) => f.id === settings.defaultTextFont)
          ? settings.defaultTextFont
          : 'sans',
        color: normalizeHexColor(settings.defaultTextColor, '#1F2937')
      },
      handwriting: { viewBox: [0, 0, 500, 500], strokes: [] }
    };
  }
  
  function noteHasText(note) {
    return Boolean(note && note.text && typeof note.text.body === 'string' && note.text.body.trim().length > 0);
  }
  
  function noteHasHandwriting(note) {
    return Boolean(
      note && note.handwriting && Array.isArray(note.handwriting.strokes) && note.handwriting.strokes.length > 0
    );
  }
  
  function noteHasContent(note) {
    return noteHasText(note) || noteHasHandwriting(note);
  }
  
  function normalizeInputUrl(rawInput) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) {
      return { ok: false, error: 'URLを入力してください' };
    }
  
    // https://https://... などの二重スキームを1つへ正規化
    let candidate = trimmed.replace(/^(https?:\/\/){2,}/i, (match) => {
      const schemes = match.match(/https?:\/\//ig);
      return schemes ? schemes[schemes.length - 1] : 'https://';
    });
  
    // スキーム省略時（他の危険スキーム javascript: / data: 等は除外）に https:// を補完
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      candidate = 'https://' + candidate;
    }
  
    let parsed;
    try {
      parsed = new URL(candidate);
    } catch {
      return { ok: false, error: '有効なURLの形式ではありません' };
    }
  
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'http:// または https:// のURLのみ挿入できます' };
    }
  
    // Markdownリンク記法 [表示名](URL) 崩れ防止のため ( ) をエスケープ
    const safeUrl = candidate.replace(/\(/g, '%28').replace(/\)/g, '%29');
    return { ok: true, url: safeUrl };
  }

  // --- src/state.js ---
  // =========================================================
  // 状態管理
  // =========================================================
  function createAppState() {
    const currentNormUrl = normalizeUrl(location.href);
    const currentUrlHash = hashUrl(currentNormUrl);
  
    return {
      currentNormUrl,
      currentUrlHash,
      meta: deepClone(DEFAULT_META),
      pageData: null,
      resolvedRanges: new Map(),
      resolvedBlocks: new Map(),
      unresolvedIds: new Set(),
      activeColorId: 'hl-yellow',
      isBarOpen: false,
      isTraceMode: false,
      isStickyPlaceMode: false,
      isTracing: false,
      traceStartCaret: null,
      tracePreviewRange: null,
      suppressNextClick: false,
      // 選択範囲キャッシュ（iOS Safariフォーカス移動対策）
      cachedSelectionRange: null,
      cachedSelectionAt: 0,
      // ミニポップオーバー状態
      popoverOpen: false,
      popoverAnnId: null,
      popoverOverlapIds: [],
      popoverAnchorPoint: { x: 0, y: 0 },
      popoverConfirmDelete: false,
      // 付箋カード状態
      openAnnId: null,
      overlapIds: [],
      activeTab: 'text',
      isTextEditing: false,
      cardWidth: null,
      cardPos: { x: null, y: null },
      // 手書き状態（指描き：可を初期値）
      hwTool: 'pen',
      hwColor: '#222222',
      hwWidth: 3,
      hwFingerDraw: true,
      hwLastPenOnlyHintAt: 0,
      hwUndoStack: [],
      hwRedoStack: [],
      hwActiveStroke: null,
      hwIsPointerDown: false,
      // 一覧モーダル状態
      isListOpen: false,
      listFilterTypes: [],
      listSearchQuery: ''
    };
  }
  
  function getHighlightColor(state, colorId) {
    return (
      state.meta.highlightPalette.find((c) => c.id === colorId) ||
      state.meta.highlightPalette[0]
    );
  }
  
  function getPaperColor(state, paperId) {
    return (
      state.meta.paperPalette.find((p) => p.id === paperId) ||
      state.meta.paperPalette[0]
    );
  }
  
  function getOpenAnnotation(state) {
    if (!state.openAnnId || !state.pageData) return null;
    return state.pageData.annotations.find((a) => a.id === state.openAnnId) || null;
  }

  // --- src/storage.js ---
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
  async function storageGet(key, fallback) {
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
  
  async function storageSet(key, val) {
    const serialized = JSON.stringify(val);
    if (typeof GM !== 'undefined' && typeof GM.setValue === 'function') {
      await GM.setValue(key, serialized);
    } else {
      localStorage.setItem('__gn_' + key, serialized);
    }
  }
  
  async function storageRemove(key) {
    if (typeof GM !== 'undefined' && typeof GM.deleteValue === 'function') {
      await GM.deleteValue(key);
    } else {
      localStorage.removeItem('__gn_' + key);
    }
  }
  
  async function storageListKeys() {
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
  
  function getStorageMode() {
    if (typeof GM !== 'undefined' && typeof GM.getValue === 'function') {
      return 'gm';
    }
    return 'localStorage';
  }
  
  async function loadMeta() {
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
  
  async function saveMeta(nextMeta) {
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
  
  async function loadPageData(urlHash, normUrl) {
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
  
  async function loadPageDataByHash(urlHash) {
    const saved = await storageGet('gn_page_' + urlHash, null);
    if (saved && Array.isArray(saved.annotations)) {
      if (!Object.prototype.hasOwnProperty.call(saved, 'pageNote')) {
        saved.pageNote = null;
      }
      return saved;
    }
    return null;
  }
  
  async function savePageAndSyncMeta(state, pageData) {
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
  
  async function deletePageAndSyncMeta(urlHash) {
    await storageRemove('gn_page_' + urlHash);
    const latestMeta = await loadMeta();
    delete latestMeta.pages[urlHash];
    latestMeta.updatedAt = new Date().toISOString();
    await storageSet(META_KEY, latestMeta);
    return latestMeta;
  }
  
  async function exportAllData() {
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
  
  async function importAllData(backup, mode) {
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
  
  async function rebuildMetaFromPages(baseMeta) {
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
  
  async function setJumpIntent(payload) {
    const intent = {
      targetUrlHash: (payload && payload.targetUrlHash) || null,
      annotationId: (payload && payload.annotationId) || null,
      createdAt: Date.now()
    };
    await storageSet(JUMP_KEY, intent);
    return intent;
  }

  // --- src/bridge.js ---
  const BRIDGE_CHANNEL = 'gn-sticky-bridge';
  
  // 許可オリジン：GitHub Pages および ローカル開発サーバーのみ
  function isAllowedBridgeOrigin(origin) {
    if (!origin || typeof origin !== 'string') return false;
    if (origin === 'https://itigopafhe.github.io') return true;
    try {
      const u = new URL(origin);
      if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }
  
  function isManagerPage() {
    if (document.querySelector('meta[name="gn-manager-app"]')) return true;
    const path = (location.pathname || '').toLowerCase();
    return path.endsWith('/manager.html') || path.endsWith('/manager');
  }
  
  function startBridgeListener(buildInfo) {
    if (window.__gnBridgeStarted) return;
    window.__gnBridgeStarted = true;
  
    window.addEventListener('message', async (event) => {
      // セキュリティ検証：同一ウィンドウかつ許可オリジンのみ応答
      if (event.source !== window) return;
      if (!isAllowedBridgeOrigin(event.origin)) return;
  
      const msg = event.data;
      if (
        !msg ||
        typeof msg !== 'object' ||
        msg.channel !== BRIDGE_CHANNEL ||
        msg.direction !== 'request' ||
        typeof msg.requestId !== 'string' ||
        typeof msg.type !== 'string'
      ) {
        return;
      }
  
      const reply = (ok, payload, errorMessage) => {
        window.postMessage(
          {
            channel: BRIDGE_CHANNEL,
            direction: 'response',
            requestId: msg.requestId,
            type: msg.type,
            ok,
            payload: ok ? payload : null,
            error: ok ? null : String(errorMessage || 'Unknown error')
          },
          event.origin
        );
      };
  
      try {
        const params = msg.payload || {};
        switch (msg.type) {
          case 'PING':
            reply(true, {
              version: buildInfo.version,
              buildTime: buildInfo.buildTime,
              storageMode: getStorageMode()
            });
            break;
          case 'GET_META':
            reply(true, await loadMeta());
            break;
          case 'SAVE_META':
            reply(true, await saveMeta(params.meta || params));
            break;
          case 'GET_PAGE': {
            if (!params.urlHash) throw new Error('urlHash が指定されていません');
            reply(true, await loadPageDataByHash(params.urlHash));
            break;
          }
          case 'SAVE_PAGE': {
            if (!params.pageData || !params.pageData.urlHash) {
              throw new Error('pageData.urlHash が指定されていません');
            }
            const meta = await savePageAndSyncMeta(null, params.pageData);
            reply(true, { pageData: params.pageData, meta });
            break;
          }
          case 'DELETE_PAGE': {
            if (!params.urlHash) throw new Error('urlHash が指定されていません');
            const meta = await deletePageAndSyncMeta(params.urlHash);
            reply(true, { meta });
            break;
          }
          case 'EXPORT_ALL':
            reply(true, await exportAllData());
            break;
          case 'IMPORT_ALL':
            reply(true, await importAllData(params.backup, params.mode));
            break;
          case 'REBUILD_META':
            reply(true, await rebuildMetaFromPages());
            break;
          case 'SET_JUMP_INTENT':
            reply(true, await setJumpIntent(params));
            break;
          default:
            reply(false, null, '未対応のリクエスト種別です: ' + msg.type);
        }
      } catch (err) {
        reply(false, null, err && err.message ? err.message : String(err));
      }
    });
  
    // 管理ページ側が先に読み込まれていた場合でも即時接続できるよう READY 通知を送る
    if (isManagerPage() && isAllowedBridgeOrigin(location.origin)) {
      window.postMessage(
        {
          channel: BRIDGE_CHANNEL,
          direction: 'event',
          type: 'READY',
          payload: {
            version: buildInfo.version,
            buildTime: buildInfo.buildTime,
            storageMode: getStorageMode()
          }
        },
        location.origin
      );
    }
  }

  // --- src/styles.js ---
  // =========================================================
  // Shadow DOM 用スタイル定義（v0.2）
  // =========================================================
  const UI_STYLES = `
    :where(div, span, button, textarea, input, svg, a, p, label, select) {
      box-sizing: border-box;
      font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Segoe UI", sans-serif;
    }
    .gn-badge-layer {
      position: absolute;
      top: 0;
      left: 0;
      width: 0;
      height: 0;
      pointer-events: none;
      z-index: 2147483000;
    }
    .gn-badge {
      position: absolute;
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 24px;
      height: 20px;
      padding: 0 5px;
      border-radius: 5px 5px 5px 1px;
      border: 1px solid rgba(0,0,0,0.22);
      box-shadow: 0 2px 5px rgba(0,0,0,0.18);
      font-size: 10.5px;
      font-weight: 700;
      color: #222;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      white-space: nowrap;
    }
    .gn-badge.gn-badge-block {
      border: 1.5px solid #64748b;
    }
    .gn-fab {
      position: fixed;
      right: 14px;
      top: 46%;
      z-index: 2147483100;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(24, 24, 27, 0.84);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: #f4f4f5;
      padding: 0;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.24), 0 1px 4px rgba(0, 0, 0, 0.16);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      transition: background 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
    }
    .gn-fab:hover {
      background: rgba(24, 24, 27, 0.96);
      transform: translateY(-1px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3), 0 2px 6px rgba(0, 0, 0, 0.18);
    }
    .gn-fab.open {
      background: rgba(39, 39, 42, 0.94);
    }
    .gn-fab.tracing {
      background: #dc2626;
      border-color: rgba(254, 202, 202, 0.4);
      box-shadow: 0 0 0 4px rgba(220, 38, 38, 0.28);
    }
    .gn-fab.placing {
      background: #2563eb;
      border-color: rgba(191, 219, 254, 0.4);
      box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.28);
    }
    /* 下部ツールバー：1行フローティング・ガラスドック */
    .gn-bottom-bar {
      position: fixed;
      left: 50%;
      bottom: 16px;
      transform: translateX(-50%);
      z-index: 2147483100;
      display: none;
      flex-wrap: nowrap;
      align-items: center;
      gap: 6px;
      max-width: calc(100vw - 16px);
      overflow-x: auto;
      scrollbar-width: none;
      padding: 6px 10px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(24, 24, 27, 0.86);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      color: #f4f4f5;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.34), 0 2px 8px rgba(0, 0, 0, 0.2);
    }
    .gn-bottom-bar::-webkit-scrollbar {
      display: none;
    }
    .gn-bottom-bar.open {
      display: flex;
    }
    .gn-bottom-bar.dragging {
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.44), 0 4px 12px rgba(0, 0, 0, 0.24);
    }
    .gn-bar-grip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 30px;
      padding: 0;
      margin-left: -2px;
      border: none;
      background: transparent;
      color: rgba(255, 255, 255, 0.42);
      border-radius: 999px;
      cursor: grab;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      flex-shrink: 0;
      transition: color 0.14s ease, background 0.14s ease;
    }
    .gn-bar-grip:hover {
      color: rgba(255, 255, 255, 0.85);
      background: rgba(255, 255, 255, 0.09);
    }
    .gn-bar-grip:active {
      cursor: grabbing;
      color: #ffffff;
    }
    .gn-bar-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .gn-bar-sep {
      width: 1px;
      height: 20px;
      background: rgba(255, 255, 255, 0.14);
      margin: 0 2px;
      flex-shrink: 0;
    }
    .gn-color-dot {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 1.5px solid rgba(255, 255, 255, 0.35);
      cursor: pointer;
      padding: 0;
      margin: 0 2px;
      flex-shrink: 0;
      transition: transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease;
    }
    .gn-color-dot:hover {
      transform: scale(1.12);
      border-color: rgba(255, 255, 255, 0.8);
    }
    .gn-color-dot.active {
      border-color: #fff;
      transform: scale(1.08);
      box-shadow: 0 0 0 2px rgba(24, 24, 27, 0.92), 0 0 0 3.5px #ffffff;
    }
    .gn-bar-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 32px;
      border: 1px solid transparent;
      background: transparent;
      color: #e4e4e7;
      border-radius: 999px;
      padding: 0 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }
    .gn-bar-btn:hover {
      background: rgba(255, 255, 255, 0.11);
      color: #ffffff;
    }
    .gn-bar-btn svg {
      flex-shrink: 0;
    }
    .gn-bar-btn.active {
      background: #dc2626;
      border-color: rgba(254, 202, 202, 0.35);
      color: #ffffff;
    }
    .gn-bar-btn.placing {
      background: #2563eb;
      border-color: rgba(191, 219, 254, 0.35);
      color: #ffffff;
    }
    .gn-bar-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.14);
      color: #fafafa;
      font-size: 11px;
      font-weight: 700;
      line-height: 1;
    }
    .gn-bar-close {
      width: 30px;
      height: 30px;
      padding: 0;
      color: #a1a1aa;
    }
    .gn-bar-close:hover {
      color: #ffffff;
    }
    /* マーカータップ時の1行ミニポップオーバー */
    .gn-popover {
      position: fixed;
      z-index: 2147483250;
      display: none;
      align-items: center;
      gap: 6px;
      max-width: calc(100vw - 16px);
      padding: 6px 8px;
      border-radius: 12px;
      background: rgba(24, 24, 27, 0.96);
      color: #fff;
      box-shadow: 0 10px 26px rgba(0,0,0,0.34);
      border: 1px solid rgba(255,255,255,0.14);
      flex-wrap: nowrap;
      overflow-x: auto;
      user-select: none;
      -webkit-user-select: none;
    }
    .gn-popover.open {
      display: flex;
    }
    .gn-pop-group {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .gn-pop-sep {
      width: 1px;
      height: 18px;
      background: rgba(255,255,255,0.22);
      flex-shrink: 0;
    }
    .gn-pop-overlap {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 2px solid rgba(255,255,255,0.4);
      cursor: pointer;
      padding: 0;
    }
    .gn-pop-overlap.active {
      border-color: #fff;
      transform: scale(1.16);
    }
    .gn-pop-dot {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 2px solid rgba(255,255,255,0.38);
      cursor: pointer;
      padding: 0;
    }
    .gn-pop-dot.active {
      border-color: #fff;
      box-shadow: 0 0 0 2px #3b82f6;
    }
    .gn-pop-btn {
      border: 1px solid rgba(255,255,255,0.26);
      background: rgba(255,255,255,0.14);
      color: #fff;
      border-radius: 7px;
      padding: 4px 8px;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .gn-pop-btn.primary {
      background: #2563eb;
      border-color: #60a5fa;
    }
    .gn-pop-btn.danger {
      background: rgba(220, 38, 38, 0.25);
      border-color: #f87171;
      color: #fecaca;
    }
    .gn-pop-warn {
      font-size: 11px;
      font-weight: 700;
      color: #fde68a;
      white-space: nowrap;
      flex-shrink: 0;
    }
    /* 付箋配置モードバナー */
    .gn-place-banner {
      position: fixed;
      left: 50%;
      top: 12px;
      transform: translateX(-50%);
      z-index: 2147483260;
      display: none;
      align-items: center;
      gap: 8px;
      padding: 7px 12px;
      border-radius: 999px;
      background: rgba(37, 99, 235, 0.95);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      box-shadow: 0 6px 18px rgba(37,99,235,0.34);
      max-width: calc(100vw - 24px);
    }
    .gn-place-banner.open {
      display: flex;
    }
    .gn-place-cancel {
      border: 1px solid rgba(255,255,255,0.45);
      background: rgba(255,255,255,0.18);
      color: #fff;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    /* 正方形フローティング付箋カード */
    .gn-card {
      position: fixed;
      z-index: 2147483200;
      display: none;
      flex-direction: column;
      width: 340px;
      max-width: calc(100vw - 16px);
      border-radius: 12px;
      border: 1px solid rgba(0,0,0,0.18);
      border-top: 5px solid #FFF176;
      box-shadow: 0 12px 32px rgba(0,0,0,0.26);
      overflow: hidden;
      background: #FFFDF0;
    }
    .gn-card.no-hl-band {
      border-top: 1px solid rgba(0,0,0,0.18);
    }
    .gn-card.open {
      display: flex;
    }
    .gn-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-height: 40px;
      padding: 6px 8px;
      background: rgba(0,0,0,0.06);
      border-bottom: 1px solid rgba(0,0,0,0.10);
      cursor: move;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
    }
    .gn-header-left {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
    }
    .gn-overlap-chip {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2px solid rgba(0,0,0,0.28);
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
    }
    .gn-overlap-chip.active {
      border-color: #111;
      transform: scale(1.12);
    }
    .gn-seg {
      display: inline-flex;
      background: rgba(0,0,0,0.10);
      border-radius: 8px;
      padding: 2px;
    }
    .gn-seg-btn {
      position: relative;
      border: none;
      background: transparent;
      color: #374151;
      font-size: 12px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 6px;
      cursor: pointer;
    }
    .gn-seg-btn.active {
      background: #fff;
      color: #111;
      box-shadow: 0 1px 3px rgba(0,0,0,0.15);
    }
    .gn-seg-dot {
      position: absolute;
      top: 3px;
      right: 3px;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #ef4444;
      display: none;
    }
    .gn-seg-dot.show {
      display: block;
    }
    .gn-header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .gn-icon-btn {
      border: none;
      background: rgba(255,255,255,0.65);
      color: #1f2937;
      border-radius: 6px;
      min-width: 26px;
      height: 26px;
      padding: 0 6px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .gn-icon-btn.active {
      background: #2563eb;
      color: #fff;
    }
    .gn-icon-btn.danger {
      color: #b91c1c;
      background: rgba(254, 226, 226, 0.82);
    }
    .gn-icon-btn.danger.active {
      background: #dc2626;
      color: #fff;
    }
    /* ヘッダー直下のインライン削除確認バー（1行コンパクト） */
    .gn-delete-bar {
      display: none;
      align-items: center;
      justify-content: flex-end;
      gap: 5px;
      padding: 6px 8px;
      background: #fef2f2;
      border-bottom: 1px solid #fecaca;
      flex-wrap: nowrap;
      overflow-x: auto;
    }
    .gn-delete-bar.open {
      display: flex;
    }
    .gn-del-bar-btn {
      border: 1px solid #d1d5db;
      background: #fff;
      color: #1f2937;
      border-radius: 6px;
      padding: 4px 7px;
      font-size: 10.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .gn-del-bar-btn.warn {
      border-color: #f59e0b;
      background: #fffbeb;
      color: #92400e;
    }
    .gn-del-bar-btn.danger {
      border-color: #dc2626;
      background: #dc2626;
      color: #fff;
    }
    .gn-card-menu {
      display: none;
      flex-direction: column;
      gap: 8px;
      padding: 10px;
      background: rgba(255,255,255,0.96);
      border-bottom: 1px solid rgba(0,0,0,0.12);
      font-size: 12px;
      color: #111;
    }
    .gn-card-menu.open {
      display: flex;
    }
    .gn-menu-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .gn-menu-row-paper {
      flex-wrap: nowrap;
    }
    .gn-menu-paper-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 4px;
      flex: 1;
      min-width: 0;
    }
    .gn-menu-paper-grid .gn-chip-btn {
      padding: 4px 2px;
      font-size: 10px;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .gn-menu-color-dot {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 2px solid rgba(0,0,0,0.18);
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
    }
    .gn-menu-color-dot.active {
      border-color: #2563eb;
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.28);
      transform: scale(1.08);
    }
    .gn-menu-divider {
      height: 1px;
      background: #e5e7eb;
      margin: 2px 0;
    }
    .gn-menu-label {
      font-weight: 700;
      font-size: 11px;
      color: #4b5563;
      min-width: 44px;
      flex-shrink: 0;
    }
    .gn-chip-btn {
      border: 1px solid #d1d5db;
      background: #fff;
      color: #111;
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 11px;
      cursor: pointer;
    }
    .gn-chip-btn.active {
      border-color: #2563eb;
      background: #eff6ff;
      color: #1d4ed8;
      font-weight: 700;
    }
    .gn-chip-btn.danger {
      border-color: #fca5a5;
      background: #fef2f2;
      color: #b91c1c;
      font-weight: 700;
    }
    /* 紙面コンテナ（テキスト面・手書きSVG面それぞれを1:1正方形に維持） */
    .gn-paper-body {
      position: relative;
      width: 100%;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .gn-pane {
      display: none;
      flex-direction: column;
      width: 100%;
    }
    .gn-pane.active {
      display: flex;
    }
    .gn-text-pane {
      aspect-ratio: 1 / 1;
    }
    /* テキスト面（パターンB） */
    .gn-text-toolbar {
      display: none;
      align-items: center;
      gap: 5px;
      padding: 5px 7px;
      background: rgba(255,255,255,0.92);
      border-bottom: 1px solid rgba(0,0,0,0.10);
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .gn-text-toolbar::-webkit-scrollbar {
      display: none;
    }
    .gn-text-toolbar.open {
      display: flex;
    }
    .gn-tb-size-group {
      display: inline-flex;
      align-items: center;
      background: rgba(0,0,0,0.07);
      border-radius: 7px;
      padding: 2px;
      gap: 1px;
      flex-shrink: 0;
    }
    .gn-tb-size-btn {
      border: none;
      background: transparent;
      color: #4b5563;
      width: 24px;
      height: 24px;
      border-radius: 5px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      line-height: 1;
    }
    .gn-tb-size-btn.active {
      background: #fff;
      color: #111827;
      box-shadow: 0 1px 2px rgba(0,0,0,0.15);
    }
    .gn-tb-font-btn {
      border: 1px solid #d1d5db;
      background: #fff;
      color: #111827;
      border-radius: 6px;
      height: 26px;
      padding: 0 7px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .gn-tb-div {
      width: 1px;
      height: 18px;
      background: rgba(0,0,0,0.12);
      flex-shrink: 0;
      margin: 0 1px;
    }
    .gn-tb-colors {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .gn-tb-color-btn {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid rgba(0,0,0,0.18);
      padding: 0;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .gn-tb-color-btn.active {
      box-shadow: 0 0 0 2.5px rgba(0,0,0,0.18);
    }
    .gn-tb-add-btn {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1.5px dashed #6b7280;
      background: transparent;
      color: #4b5563;
      padding: 0;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      line-height: 1;
      flex-shrink: 0;
    }
    .gn-tb-link-btn {
      border: 1px solid #d1d5db;
      background: #fff;
      color: #1f2937;
      border-radius: 6px;
      width: 28px;
      height: 26px;
      padding: 0;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-left: auto;
    }
    .gn-tb-link-btn.active {
      border-color: #2563eb;
      background: #eff6ff;
      color: #1d4ed8;
    }
    .gn-link-tabs {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px;
      padding: 3px;
      border-radius: 8px;
      background: #e2e8f0;
    }
    .gn-color-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 10px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      font-size: 12px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .gn-color-nav-btn {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 1px solid #d1d5db;
      background: #fff;
      color: #1f2937;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      font-size: 14px;
      line-height: 1;
    }
    .gn-preset-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 12px 8px;
      justify-items: center;
      padding: 8px 4px;
    }
    .gn-preset-dot {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 1px solid rgba(0,0,0,0.16);
      padding: 0;
      cursor: pointer;
    }
    .gn-preset-dot.active {
      outline: 2.5px solid #2563eb;
      outline-offset: 2px;
    }
    .gn-preset-add {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 1.5px dashed #6b7280;
      background: transparent;
      color: #4b5563;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      padding: 0;
    }
    .gn-matrix-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid #cbd5e1;
    }
    .gn-matrix-cell {
      aspect-ratio: 1 / 0.85;
      border: none;
      padding: 0;
      cursor: pointer;
    }
    .gn-matrix-cell.picked {
      outline: 2px solid #fff;
      outline-offset: -2px;
      position: relative;
      z-index: 2;
    }
    .gn-custom-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }
    .gn-hex-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      border-radius: 999px;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      font-size: 11px;
      font-weight: 700;
      color: #475569;
    }
    .gn-hex-input {
      width: 58px;
      border: none;
      background: transparent;
      color: #0f172a;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      font-weight: 600;
      outline: none;
    }
    .gn-wheel-input {
      width: 28px;
      height: 28px;
      border: 1px solid #cbd5e1;
      border-radius: 50%;
      padding: 0;
      background: transparent;
      cursor: pointer;
      overflow: hidden;
    }
    .gn-color-delete-btn {
      border: none;
      background: transparent;
      color: #dc2626;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      padding: 4px 8px;
      align-self: center;
    }
    .gn-text-view {
      flex: 1;
      overflow-y: auto;
      padding: 12px 12px 56px;
      font-size: 14px;
      line-height: 1.65;
      color: #1f2937;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .gn-text-view a.gn-ext-link {
      color: #1d4ed8;
      text-decoration: underline;
    }
    .gn-text-view a.gn-int-link {
      display: inline-block;
      padding: 0 5px;
      border-radius: 4px;
      background: rgba(37, 99, 235, 0.12);
      color: #1d4ed8;
      text-decoration: none;
      font-weight: 600;
      cursor: pointer;
    }
    .gn-text-view a.gn-int-link.broken {
      background: #f1f5f9;
      color: #94a3b8;
      text-decoration: line-through;
    }
    /* テキスト面インラインパネル（URL挿入 / メモリンク） */
    .gn-pane-overlay {
      position: relative;
    }
    .gn-inline-panel {
      position: absolute;
      inset: 0;
      z-index: 20;
      display: none;
      flex-direction: column;
      background: rgba(255, 255, 255, 0.98);
      color: #111827;
      overflow: hidden;
    }
    .gn-inline-panel.open {
      display: flex;
    }
    .gn-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 7px 10px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      font-size: 12px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .gn-panel-body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .gn-panel-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .gn-panel-label {
      font-size: 11px;
      font-weight: 700;
      color: #475569;
    }
    .gn-panel-input {
      width: 100%;
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      padding: 7px 9px;
      font-size: 13px;
      color: #0f172a;
      background: #fff;
      outline: none;
    }
    .gn-panel-input:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.16);
    }
    .gn-panel-error {
      font-size: 11px;
      color: #b91c1c;
      min-height: 14px;
    }
    .gn-panel-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      padding: 8px 10px;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      flex-shrink: 0;
    }
    .gn-picker-list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .gn-picker-scope-seg {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px;
      padding: 3px;
      border-radius: 9px;
      background: #e2e8f0;
    }
    .gn-picker-article-tag {
      font-size: 10.5px;
      font-weight: 700;
      color: #2563eb;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .gn-picker-item {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 7px 9px;
      background: #fff;
      text-align: left;
      cursor: pointer;
    }
    .gn-picker-item.selected {
      border-color: #2563eb;
      background: #eff6ff;
      box-shadow: 0 0 0 1px #2563eb;
    }
    .gn-placeholder {
      color: #9ca3af;
      font-size: 13px;
    }
    .gn-text-edit {
      display: none;
      flex: 1;
      width: 100%;
      border: none;
      outline: none;
      resize: none;
      background: transparent;
      padding: 12px 12px 52px;
      font-size: 14px;
      line-height: 1.65;
      color: #111;
    }
    .gn-text-edit.open {
      display: block;
    }
    .gn-edit-fab {
      position: absolute;
      right: 26px;
      bottom: 10px;
      z-index: 10;
      border: 1px solid rgba(0,0,0,0.18);
      background: rgba(255,255,255,0.92);
      color: #111;
      border-radius: 8px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 700;
      box-shadow: 0 2px 6px rgba(0,0,0,0.14);
      cursor: pointer;
    }
    .gn-edit-fab.done {
      border-color: #2563eb;
      background: #2563eb;
      color: #fff;
    }
    /* 手書き面（500x500 SVG・左右余白なしの完全1:1正方形） */
    .gn-svg-wrap {
      width: 100%;
      aspect-ratio: 1 / 1;
      position: relative;
      flex-shrink: 0;
    }
    .gn-hw-svg {
      width: 100%;
      height: 100%;
      display: block;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
    }
    .gn-hw-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      flex-wrap: wrap;
      padding: 5px 6px;
      background: rgba(255,255,255,0.88);
      border-top: 1px solid rgba(0,0,0,0.10);
    }
    .gn-hw-group {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .gn-hw-btn {
      border: 1px solid #d1d5db;
      background: #fff;
      color: #111;
      border-radius: 6px;
      padding: 3px 7px;
      height: 26px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .gn-hw-btn.active {
      background: #111827;
      color: #fff;
      border-color: #111827;
    }
    .gn-hw-icon-btn {
      border: 1px solid #d1d5db;
      background: #fff;
      color: #374151;
      border-radius: 6px;
      width: 28px;
      height: 26px;
      padding: 0;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .gn-hw-icon-btn.active {
      background: #111827;
      color: #fff;
      border-color: #111827;
    }
    .gn-hw-icon-btn:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .gn-card-resize-handle {
      position: absolute;
      right: 0;
      bottom: 0;
      width: 22px;
      height: 22px;
      z-index: 15;
      cursor: nwse-resize;
      touch-action: none;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 3px;
      color: rgba(17, 24, 39, 0.38);
      user-select: none;
      -webkit-user-select: none;
    }
    .gn-card-resize-handle:hover {
      color: rgba(17, 24, 39, 0.72);
    }
    /* 記事側軽量モーダル */
    .gn-list-modal {
      position: fixed;
      right: 12px;
      bottom: 76px;
      z-index: 2147483150;
      display: none;
      flex-direction: column;
      width: 340px;
      max-width: calc(100vw - 24px);
      max-height: 68vh;
      border-radius: 12px;
      background: #fff;
      border: 1px solid rgba(0,0,0,0.18);
      box-shadow: 0 12px 32px rgba(0,0,0,0.28);
      overflow: hidden;
      color: #111;
    }
    .gn-list-modal.open {
      display: flex;
    }
    .gn-list-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      background: #f9fafb;
      border-bottom: 1px solid #e5e7eb;
      font-size: 13px;
      font-weight: 700;
    }
    .gn-list-head-title {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .gn-list-head-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .gn-manager-link {
      display: inline-flex;
      align-items: center;
      padding: 4px 8px;
      border-radius: 7px;
      border: 1px solid #bfdbfe;
      background: #eff6ff;
      color: #1d4ed8;
      font-size: 11px;
      font-weight: 700;
      text-decoration: none;
      white-space: nowrap;
    }
    .gn-build-meta {
      font-size: 10px;
      font-weight: 500;
      color: #6b7280;
      letter-spacing: 0.01em;
    }
    .gn-list-controls {
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 8px 10px;
      border-bottom: 1px solid #e5e7eb;
      background: #fff;
    }
    .gn-list-search-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    .gn-list-search-input {
      width: 100%;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 6px 32px 6px 10px;
      font-size: 16px;
      line-height: 1.35;
      color: #0f172a;
      background: #f8fafc;
      outline: none;
    }
    .gn-list-search-input:focus {
      background: #fff;
      border-color: #2563eb;
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.16);
    }
    .gn-list-search-clear {
      position: absolute;
      right: 6px;
      display: none;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border: none;
      border-radius: 50%;
      background: #cbd5e1;
      color: #1e293b;
      font-size: 13px;
      font-weight: 700;
      line-height: 1;
      cursor: pointer;
      padding: 0;
    }
    .gn-list-search-clear.show {
      display: inline-flex;
    }
    .gn-list-filter-seg {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 4px;
      padding: 3px;
      border-radius: 9px;
      background: #f1f5f9;
    }
    .gn-list-filter-btn {
      border: none;
      background: transparent;
      color: #475569;
      border-radius: 7px;
      padding: 6px 2px;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      text-align: center;
    }
    .gn-list-filter-btn.active {
      background: #1f2937;
      color: #fff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
    }
    .gn-list-items {
      flex: 1;
      overflow-y: auto;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .gn-list-item {
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 8px 10px;
      cursor: pointer;
      background: #fff;
      text-align: left;
    }
    .gn-list-item-meta {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
      font-size: 11px;
      color: #6b7280;
      margin-bottom: 4px;
    }
    .gn-type-pill {
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 700;
    }
    .gn-type-pill.marker {
      background: #f3f4f6;
      color: #374151;
    }
    .gn-type-pill.sticky {
      background: #dbeafe;
      color: #1d4ed8;
    }
    .gn-type-pill.block {
      background: #ede9fe;
      color: #6d28d9;
    }
    .gn-type-pill.hw {
      background: #fef3c7;
      color: #92400e;
    }
    .gn-list-item-quote {
      font-size: 12px;
      font-weight: 600;
      color: #111;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .gn-list-del-btn {
      margin-left: auto;
      border: 1px solid #fecaca;
      background: #fef2f2;
      color: #dc2626;
      border-radius: 6px;
      padding: 2px 7px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      flex-shrink: 0;
    }
    .gn-list-confirm-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-top: 6px;
      padding: 6px 8px;
      border-radius: 7px;
      background: #fef2f2;
      border: 1px solid #fca5a5;
      color: #991b1b;
      font-size: 11.5px;
      font-weight: 700;
    }
    .gn-list-confirm-actions {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .gn-list-confirm-yes {
      border: none;
      background: #dc2626;
      color: #fff;
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .gn-list-confirm-no {
      border: 1px solid #d1d5db;
      background: #fff;
      color: #374151;
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .gn-list-item-body {
      font-size: 11px;
      color: #4b5563;
      margin-top: 2px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .gn-warn-pill {
      background: #fef3c7;
      color: #92400e;
      padding: 1px 5px;
      border-radius: 4px;
      font-weight: 700;
    }
    .gn-toast {
      position: fixed;
      left: 50%;
      top: 16px;
      transform: translateX(-50%);
      z-index: 2147483300;
      background: rgba(24, 24, 27, 0.9);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
      color: #f4f4f5;
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      display: none;
      align-items: center;
      gap: 10px;
      pointer-events: none;
      max-width: calc(100vw - 24px);
      text-align: center;
    }
    .gn-toast.show {
      display: inline-flex;
    }
    .gn-toast.has-action {
      pointer-events: auto;
      padding: 6px 8px 6px 14px;
    }
    .gn-toast-action {
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.14s ease;
    }
    .gn-toast-action:hover {
      background: rgba(255, 255, 255, 0.26);
    }
  `;

  // --- src/anchor.js ---
  // =========================================================
  // DOM無破壊アンカー（テキスト範囲 ＋ 段落ブロック）
  // =========================================================
  function buildTextIndex() {
    const nodes = [];
    let fullText = '';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.nodeValue.length === 0) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('#gn-sticky-host')) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let current = walker.nextNode();
    while (current) {
      const start = fullText.length;
      const text = current.nodeValue;
      fullText += text;
      nodes.push({ node: current, start, end: fullText.length });
      current = walker.nextNode();
    }
    return { nodes, fullText };
  }
  
  function findGlobalOffset(textIndex, targetNode, targetOffset) {
    for (const item of textIndex.nodes) {
      if (item.node === targetNode) {
        return item.start + targetOffset;
      }
    }
    return -1;
  }
  
  function offsetToNodePos(textIndex, globalOffset, isEnd) {
    for (const item of textIndex.nodes) {
      if (isEnd ? globalOffset <= item.end : globalOffset < item.end) {
        const local = Math.max(0, Math.min(item.node.nodeValue.length, globalOffset - item.start));
        return { node: item.node, offset: local };
      }
    }
    if (textIndex.nodes.length > 0) {
      const last = textIndex.nodes[textIndex.nodes.length - 1];
      return { node: last.node, offset: last.node.nodeValue.length };
    }
    return null;
  }
  
  function createAnchorFromRange(range) {
    const exact = range.toString();
    if (!exact || exact.trim().length === 0) return null;
    const textIndex = buildTextIndex();
    let startOffset = findGlobalOffset(textIndex, range.startContainer, range.startOffset);
    if (startOffset < 0) {
      startOffset = textIndex.fullText.indexOf(exact);
    }
    if (startOffset < 0) startOffset = 0;
    const prefixStart = Math.max(0, startOffset - 32);
    const suffixEnd = Math.min(textIndex.fullText.length, startOffset + exact.length + 32);
    return {
      exact,
      prefix: textIndex.fullText.slice(prefixStart, startOffset),
      suffix: textIndex.fullText.slice(startOffset + exact.length, suffixEnd),
      textOffset: startOffset,
      textLength: exact.length
    };
  }
  
  function resolveAnchorToRange(anchor, textIndex) {
    if (!anchor || !anchor.exact) return null;
    const full = textIndex.fullText;
    const exact = anchor.exact;
    const candidates = [];
    let pos = full.indexOf(exact, 0);
    while (pos !== -1) {
      candidates.push(pos);
      pos = full.indexOf(exact, pos + 1);
    }
    if (candidates.length === 0) return null;
  
    let bestPos = candidates[0];
    let bestScore = -1e9;
    const targetOffset = typeof anchor.textOffset === 'number' ? anchor.textOffset : 0;
  
    for (const cPos of candidates) {
      let score = 0;
      if (anchor.prefix) {
        const actualPre = full.slice(Math.max(0, cPos - anchor.prefix.length), cPos);
        if (actualPre === anchor.prefix) {
          score += 100;
        } else {
          let matchLen = 0;
          for (let i = 1; i <= Math.min(actualPre.length, anchor.prefix.length); i++) {
            if (actualPre[actualPre.length - i] === anchor.prefix[anchor.prefix.length - i]) {
              matchLen++;
            } else {
              break;
            }
          }
          score += matchLen;
        }
      }
      if (anchor.suffix) {
        const actualSuf = full.slice(cPos + exact.length, cPos + exact.length + anchor.suffix.length);
        if (actualSuf === anchor.suffix) {
          score += 100;
        } else {
          let matchLen = 0;
          for (let i = 0; i < Math.min(actualSuf.length, anchor.suffix.length); i++) {
            if (actualSuf[i] === anchor.suffix[i]) {
              matchLen++;
            } else {
              break;
            }
          }
          score += matchLen;
        }
      }
      score -= Math.abs(cPos - targetOffset) / 500;
      if (score > bestScore) {
        bestScore = score;
        bestPos = cPos;
      }
    }
  
    const startPos = offsetToNodePos(textIndex, bestPos, false);
    const endPos = offsetToNodePos(textIndex, bestPos + exact.length, true);
    if (!startPos || !endPos) return null;
  
    try {
      const r = document.createRange();
      r.setStart(startPos.node, startPos.offset);
      r.setEnd(endPos.node, endPos.offset);
      return r;
    } catch {
      return null;
    }
  }
  
  function normalizeBlockText(el) {
    return ((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  }
  
  function findClosestBlockElement(target) {
    if (!target) return null;
    const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
    if (!el || !el.closest) return null;
    if (el.closest('#gn-sticky-host')) return null;
    const block = el.closest(BLOCK_ANCHOR_SELECTOR);
    if (!block || block.closest('#gn-sticky-host')) return null;
    return block;
  }
  
  function findPreviousHeadingText(blockEl) {
    if (!blockEl) return '';
    const headings = Array.from(document.querySelectorAll(HEADING_SELECTOR)).filter(
      (h) => !h.closest('#gn-sticky-host')
    );
    let lastHeading = '';
    for (const h of headings) {
      if (h === blockEl) {
        return normalizeBlockText(h).slice(0, 48);
      }
      const rel = h.compareDocumentPosition(blockEl);
      if (rel & Node.DOCUMENT_POSITION_FOLLOWING) {
        lastHeading = normalizeBlockText(h).slice(0, 48);
      } else {
        break;
      }
    }
    return lastHeading;
  }
  
  function findBlockGlobalOffset(blockEl, textIndex) {
    for (const item of textIndex.nodes) {
      if (blockEl.contains(item.node)) {
        return item.start;
      }
    }
    const head = normalizeBlockText(blockEl).slice(0, 20);
    if (head) {
      const idx = textIndex.fullText.indexOf(head);
      if (idx >= 0) return idx;
    }
    return 0;
  }
  
  function createBlockAnchor(blockEl) {
    if (!blockEl) return null;
    const norm = normalizeBlockText(blockEl);
    const textIndex = buildTextIndex();
    const headText = norm.slice(0, 48);
    const tailText = norm.length > 24 ? norm.slice(-24) : norm;
    const textOffset = findBlockGlobalOffset(blockEl, textIndex);
    const headingText = findPreviousHeadingText(blockEl);
  
    return {
      blockTag: blockEl.tagName.toLowerCase(),
      headText,
      tailText,
      textOffset,
      headingText
    };
  }
  
  function resolveBlockAnchorToElement(anchor, textIndex) {
    if (!anchor) return null;
    const candidates = Array.from(document.querySelectorAll(BLOCK_ANCHOR_SELECTOR)).filter(
      (el) => !el.closest('#gn-sticky-host')
    );
    if (candidates.length === 0) return null;
  
    const targetHead = anchor.headText || '';
    const targetTail = anchor.tailText || '';
    const targetTag = (anchor.blockTag || '').toLowerCase();
    const targetHeading = anchor.headingText || '';
    const targetOffset = typeof anchor.textOffset === 'number' ? anchor.textOffset : 0;
  
    let bestEl = null;
    let bestScore = -1e9;
  
    for (const el of candidates) {
      const norm = normalizeBlockText(el);
      if (!norm) continue;
      const candHead = norm.slice(0, 48);
      const candTail = norm.length > 24 ? norm.slice(-24) : norm;
  
      let score = 0;
      if (targetHead) {
        if (candHead === targetHead) {
          score += 120;
        } else if (norm.startsWith(targetHead.slice(0, 16))) {
          score += 70;
        } else if (norm.includes(targetHead.slice(0, 16))) {
          score += 40;
        }
      }
      if (targetTail) {
        if (candTail === targetTail) {
          score += 80;
        } else if (norm.endsWith(targetTail.slice(-12))) {
          score += 45;
        }
      }
      if (targetTag && el.tagName.toLowerCase() === targetTag) {
        score += 25;
      }
      if (targetHeading) {
        const candHeading = findPreviousHeadingText(el);
        if (candHeading === targetHeading) {
          score += 30;
        }
      }
      const candOffset = findBlockGlobalOffset(el, textIndex);
      score -= Math.abs(candOffset - targetOffset) / 800;
  
      if (score > bestScore) {
        bestScore = score;
        bestEl = el;
      }
    }
  
    return bestScore >= 40 ? bestEl : null;
  }

  // --- src/highlight.js ---
  // =========================================================
  // CSS Custom Highlight API 描画・ヒットテスト・付箋バッジ配置
  // =========================================================
  function supportsCustomHighlights() {
    return (
      typeof CSS !== 'undefined' &&
      typeof CSS.highlights !== 'undefined' &&
      typeof Highlight !== 'undefined'
    );
  }
  
  function hitTestAnnotations(state, clientX, clientY) {
    const hits = [];
    for (const [annId, range] of state.resolvedRanges.entries()) {
      const rects = range.getClientRects();
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (
          clientX >= r.left - 3 &&
          clientX <= r.right + 3 &&
          clientY >= r.top - 3 &&
          clientY <= r.bottom + 3
        ) {
          const ann = state.pageData.annotations.find((a) => a.id === annId);
          if (ann) hits.push(ann);
          break;
        }
      }
    }
    // 短い範囲を前面にする順でソート（shorterFirst）
    hits.sort((a, b) => {
      const la = (a.anchor && a.anchor.textLength) || 0;
      const lb = (b.anchor && b.anchor.textLength) || 0;
      return la - lb;
    });
    return hits.map((a) => a.id);
  }
  
  function caretFromPoint(x, y) {
    if (typeof document.caretPositionFromPoint === 'function') {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos && pos.offsetNode && pos.offsetNode.nodeType === Node.TEXT_NODE) {
        return { node: pos.offsetNode, offset: pos.offset };
      }
    }
    if (typeof document.caretRangeFromPoint === 'function') {
      const r = document.caretRangeFromPoint(x, y);
      if (r && r.startContainer && r.startContainer.nodeType === Node.TEXT_NODE) {
        return { node: r.startContainer, offset: r.startOffset };
      }
    }
    return null;
  }
  
  function buildRangeBetweenCarets(a, b) {
    try {
      const r1 = document.createRange();
      r1.setStart(a.node, a.offset);
      r1.collapse(true);
      const r2 = document.createRange();
      r2.setStart(b.node, b.offset);
      r2.collapse(true);
      const cmp = r1.compareBoundaryPoints(Range.START_TO_START, r2);
      const out = document.createRange();
      if (cmp <= 0) {
        out.setStart(a.node, a.offset);
        out.setEnd(b.node, b.offset);
      } else {
        out.setStart(b.node, b.offset);
        out.setEnd(a.node, a.offset);
      }
      return out;
    } catch {
      return null;
    }
  }
  
  function createHighlightRenderer({ state, badgeLayer, onOpenCard }) {
    function renderStickyBadges() {
      badgeLayer.textContent = '';
      if (!state.pageData) return;
  
      const placed = [];
      const maxViewportX = Math.max(8, window.innerWidth - 34);
  
      for (const ann of state.pageData.annotations) {
        // 付箋（note）が存在する注釈のみバッジを表示する
        if (!ann.note) continue;
  
        let rawViewportX = null;
        let rawViewportY = null;
  
        if (ann.targetType === 'range') {
          const range = state.resolvedRanges.get(ann.id);
          if (!range) continue;
          const rects = range.getClientRects();
          if (rects.length === 0) continue;
          const lastRect = rects[rects.length - 1];
          rawViewportX = lastRect.right + 4;
          rawViewportY = lastRect.top - 4;
        } else if (ann.targetType === 'block') {
          const blockEl = state.resolvedBlocks.get(ann.id);
          if (!blockEl) continue;
          const rect = blockEl.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) continue;
          rawViewportX = rect.right + 4;
          rawViewportY = rect.top + 2;
        } else {
          continue;
        }
  
        // ビューポート右端へクランプして横はみ出しを防止
        const clampedViewportX = Math.max(4, Math.min(maxViewportX, rawViewportX));
        const docLeft = Math.round(clampedViewportX + window.scrollX);
        let docTop = Math.round(rawViewportY + window.scrollY);
  
        // 同一段落または近接座標に複数バッジがある場合は縦方向へ24pxずつずらす
        let guard = 0;
        while (
          guard < 20 &&
          placed.some((p) => Math.abs(p.left - docLeft) < 30 && Math.abs(p.top - docTop) < 22)
        ) {
          docTop += 24;
          guard++;
        }
        placed.push({ left: docLeft, top: docTop });
  
        const hasText = noteHasText(ann.note);
        const hasHw = noteHasHandwriting(ann.note);
  
        const badge = document.createElement('button');
        badge.className = 'gn-badge' + (ann.colorId ? '' : ' gn-badge-block');
        if (ann.colorId) {
          const col = getHighlightColor(state, ann.colorId);
          badge.style.backgroundColor = col.hex;
        } else {
          const paper = getPaperColor(state, ann.note.paperColorId);
          badge.style.backgroundColor = paper.bgHex;
        }
        badge.style.left = docLeft + 'px';
        badge.style.top = docTop + 'px';
        badge.textContent = hasText && hasHw ? '文+筆' : hasHw ? '筆' : hasText ? '文' : '付箋';
        badge.title = ann.colorId ? 'マーカー付箋を開く' : '箇所指定付箋を開く';
        badge.addEventListener('click', (e) => {
          e.stopPropagation();
          onOpenCard(ann.id, [ann.id]);
        });
        badgeLayer.appendChild(badge);
      }
    }
  
    function renderHighlightsAndBadges() {
      if (!state.pageData) return;
      const textIndex = buildTextIndex();
      state.resolvedRanges.clear();
      state.resolvedBlocks.clear();
      state.unresolvedIds.clear();
  
      const styleLines = [];
      const activeCol = getHighlightColor(state, state.activeColorId);
      styleLines.push(
        '::highlight(gn-hl-preview){background-color:' +
          hexToRgba(activeCol.hex, activeCol.alpha) +
          ';}'
      );
  
      if (supportsCustomHighlights()) {
        for (const key of Array.from(CSS.highlights.keys())) {
          if (key.startsWith('gn-ann-')) {
            CSS.highlights.delete(key);
          }
        }
      }
  
      for (const ann of state.pageData.annotations) {
        if (ann.targetType === 'range') {
          const range = resolveAnchorToRange(ann.anchor, textIndex);
          if (!range) {
            state.unresolvedIds.add(ann.id);
            continue;
          }
          state.resolvedRanges.set(ann.id, range);
  
          if (supportsCustomHighlights() && ann.colorId) {
            const hlName = 'gn-' + ann.id;
            const hl = new Highlight(range);
            const len = (ann.anchor && ann.anchor.textLength) || 1;
            // 短い範囲ほど高い優先度を与え、赤が黄色の下に埋もれないようにする
            hl.priority = 100000 - Math.min(len, 99999);
            CSS.highlights.set(hlName, hl);
            const col = getHighlightColor(state, ann.colorId);
            styleLines.push(
              '::highlight(' + hlName + '){background-color:' + hexToRgba(col.hex, col.alpha) + ';}'
            );
          }
        } else if (ann.targetType === 'block') {
          const blockEl = resolveBlockAnchorToElement(ann.anchor, textIndex);
          if (!blockEl) {
            state.unresolvedIds.add(ann.id);
            continue;
          }
          state.resolvedBlocks.set(ann.id, blockEl);
        }
      }
  
      let styleEl = document.getElementById('gn-highlight-palette-style');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'gn-highlight-palette-style';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = styleLines.join('\n');
  
      renderStickyBadges();
    }
  
    return {
      renderStickyBadges,
      renderHighlightsAndBadges
    };
  }

  // --- src/color-picker.js ---
  const MATRIX_HUES = [null, 0, 22, 42, 60, 105, 145, 185, 212, 240, 275, 320];
  const MATRIX_LIGHTS = [18, 30, 42, 52, 62, 74, 85];
  
  function hslToHex(h, s, l) {
    const sn = s / 100;
    const ln = l / 100;
    const k = (n) => (n + h / 30) % 12;
    const a = sn * Math.min(ln, 1 - ln);
    const f = (n) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return (
      '#' +
      [f(0), f(8), f(4)]
        .map((x) => Math.round(x * 255).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    );
  }
  
  function createChevronSvg(color, dir = 'right') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 10 10');
    svg.setAttribute('width', '10');
    svg.setAttribute('height', '10');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', color);
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
  
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', dir === 'left' ? 'M6.5 2 L3.5 5 L6.5 8' : 'M3.5 2 L6.5 5 L3.5 8');
    svg.appendChild(p);
    return svg;
  }
  
  // ステップ2：カラープリセット一覧パネル（テキスト・手書き共通）
  function renderColorPresetsOverlay({
    panelEl,
    title,
    activeHex,
    presets,
    onSelect,
    onOpenCustom,
    onClose
  }) {
    panelEl.textContent = '';
    const normActive = normalizeHexColor(activeHex, '#1F2937');
  
    const head = document.createElement('div');
    head.className = 'gn-color-head';
  
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gn-color-nav-btn';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', '閉じる');
    closeBtn.addEventListener('click', onClose);
  
    const titleEl = document.createElement('span');
    titleEl.textContent = title || 'カラー';
  
    const spacer = document.createElement('div');
    spacer.style.width = '26px';
    head.append(closeBtn, titleEl, spacer);
    panelEl.appendChild(head);
  
    const body = document.createElement('div');
    body.className = 'gn-panel-body';
  
    const grid = document.createElement('div');
    grid.className = 'gn-preset-grid';
  
    presets.forEach((hex) => {
      const norm = normalizeHexColor(hex);
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'gn-preset-dot' + (norm === normActive ? ' active' : '');
      dot.style.backgroundColor = norm;
      dot.title = norm;
      dot.addEventListener('click', () => onSelect(norm));
      grid.appendChild(dot);
    });
  
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'gn-preset-add';
    addBtn.textContent = '+';
    addBtn.title = 'カスタムカラーを作成';
    addBtn.addEventListener('click', onOpenCustom);
    grid.appendChild(addBtn);
  
    body.appendChild(grid);
    panelEl.appendChild(body);
    panelEl.classList.add('open');
  }
  
  // ステップ3：カスタムカラー（2Dグリッド・HEX・カラーホイール・追加/削除）
  function renderColorCustomOverlay({
    panelEl,
    initialHex,
    onPickColor,
    onAddPreset,
    onDeleteColor,
    onBack,
    onDone
  }) {
    panelEl.textContent = '';
    let workingHex = normalizeHexColor(initialHex, '#1F2937');
  
    const head = document.createElement('div');
    head.className = 'gn-color-head';
  
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'gn-color-nav-btn';
    backBtn.setAttribute('aria-label', 'プリセット一覧に戻る');
    backBtn.appendChild(createChevronSvg('#1f2937', 'left'));
    backBtn.addEventListener('click', onBack);
  
    const titleEl = document.createElement('span');
    titleEl.textContent = 'カスタムカラー';
  
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'gn-chip-btn active';
    doneBtn.textContent = '完了';
    doneBtn.addEventListener('click', onDone);
  
    head.append(backBtn, titleEl, doneBtn);
    panelEl.appendChild(head);
  
    const body = document.createElement('div');
    body.className = 'gn-panel-body';
  
    const matrix = document.createElement('div');
    matrix.className = 'gn-matrix-grid';
  
    const controls = document.createElement('div');
    controls.className = 'gn-custom-row';
  
    const addPresetBtn = document.createElement('button');
    addPresetBtn.type = 'button';
    addPresetBtn.className = 'gn-chip-btn';
    addPresetBtn.textContent = '＋ プリセットに追加';
  
    const hexPill = document.createElement('div');
    hexPill.className = 'gn-hex-pill';
    const hexLbl = document.createElement('span');
    hexLbl.textContent = 'HEX';
    const hexInput = document.createElement('input');
    hexInput.type = 'text';
    hexInput.className = 'gn-hex-input';
    hexInput.maxLength = 6;
    hexInput.value = workingHex.slice(1);
    hexPill.append(hexLbl, hexInput);
  
    const wheel = document.createElement('input');
    wheel.type = 'color';
    wheel.className = 'gn-wheel-input';
    wheel.value = workingHex;
    wheel.title = 'カラーホイールで選択';
  
    async function commitColor(nextHex) {
      workingHex = normalizeHexColor(nextHex, workingHex);
      hexInput.value = workingHex.slice(1);
      wheel.value = workingHex;
      matrix.querySelectorAll('.gn-matrix-cell').forEach((c) => {
        c.classList.toggle('picked', c.dataset.hex === workingHex);
      });
      await onPickColor(workingHex);
    }
  
    MATRIX_LIGHTS.forEach((light) => {
      MATRIX_HUES.forEach((hue) => {
        const hex =
          hue === null
            ? hslToHex(0, 0, Math.round((light - 18) * 1.45))
            : hslToHex(hue, 82, light);
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'gn-matrix-cell' + (hex === workingHex ? ' picked' : '');
        cell.dataset.hex = hex;
        cell.style.backgroundColor = hex;
        cell.setAttribute('aria-label', hex);
        cell.addEventListener('click', () => commitColor(hex));
        matrix.appendChild(cell);
      });
    });
  
    addPresetBtn.addEventListener('click', () => onAddPreset(workingHex));
  
    hexInput.addEventListener('change', () => {
      const clean = hexInput.value.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        commitColor('#' + clean);
      } else {
        hexInput.value = workingHex.slice(1);
      }
    });
  
    wheel.addEventListener('input', () => {
      commitColor(wheel.value);
    });
  
    controls.append(addPresetBtn, hexPill, wheel);
  
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'gn-color-delete-btn';
    delBtn.textContent = 'カラーを削除';
    delBtn.addEventListener('click', () => onDeleteColor(workingHex));
  
    body.append(matrix, controls, delBtn);
    panelEl.appendChild(body);
    panelEl.classList.add('open');
  }

  // --- src/handwriting.js ---
  function createHwIconSvg(kind) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
  
    const addPath = (d) => {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    };
  
    if (kind === 'pen') {
      addPath('M11.6 2.4a1.4 1.4 0 0 1 2 2L5.4 12.6 2.5 13.5l.9-2.9L11.6 2.4z');
      addPath('M10 4l2 2');
    } else if (kind === 'marker') {
      addPath('M9.6 2.6l3.8 3.8-6.4 6.4H3.2V9l6.4-6.4z');
      addPath('M2.5 14h11');
    } else if (kind === 'eraser') {
      addPath('M8.5 3.2l4.3 4.3-4.6 4.6a1.4 1.4 0 0 1-2 0L3.3 9.2a1.4 1.4 0 0 1 0-2l5.2-4z');
      addPath('M6 12.5h7');
    } else if (kind === 'undo') {
      addPath('M5.5 4.5L2.5 7.5l3 3');
      addPath('M3 7.5h6.5a3.5 3.5 0 0 1 0 7H7');
    } else if (kind === 'redo') {
      addPath('M10.5 4.5l3 3-3 3');
      addPath('M13 7.5H6.5a3.5 3.5 0 0 0 0 7H9');
    }
    return svg;
  }
  
  function createThicknessBarSvg(strokeWidth) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 12 16');
    svg.setAttribute('width', '12');
    svg.setAttribute('height', '14');
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', '6');
    line.setAttribute('y1', '3');
    line.setAttribute('x2', '6');
    line.setAttribute('y2', '13');
    line.setAttribute('stroke', 'currentColor');
    line.setAttribute('stroke-width', String(strokeWidth));
    line.setAttribute('stroke-linecap', 'round');
    svg.appendChild(line);
    return svg;
  }
  
  // =========================================================
  // SVG手書きパッド（500x500仮想座標・間引き・消しゴム・Undo/Redo）
  // GoodNotes風アイコンバー＋3段階カラーUI対応
  // =========================================================
  function createHandwritingController({
    state,
    hwSvg,
    hwToolbar,
    hwInlinePanel,
    onSave,
    onBadgesDirty,
    onListDirty,
    showToast
  }) {
    let activePathEl = null;
    let activeColorSlot = 0;
    let colorPanelMode = null; // null | 'presets' | 'custom'
  
    function getPenQuickColors() {
      const arr = state.meta && state.meta.settings && state.meta.settings.penQuickColors;
      return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_PEN_QUICK_COLORS];
    }
  
    function getPenColorPresets() {
      const arr = state.meta && state.meta.settings && state.meta.settings.penColorPresets;
      return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_TEXT_COLOR_PRESETS];
    }
  
    function syncActiveSlotToHwColor() {
      const quick = getPenQuickColors();
      const cur = normalizeHexColor(state.hwColor, quick[0]);
      const idx = quick.findIndex((c) => normalizeHexColor(c) === cur);
      if (idx >= 0) {
        activeColorSlot = idx;
      } else if (activeColorSlot >= quick.length) {
        activeColorSlot = 0;
      }
    }
  
    function closeColorPanel() {
      colorPanelMode = null;
      if (hwInlinePanel) {
        hwInlinePanel.classList.remove('open');
        hwInlinePanel.textContent = '';
      }
    }
  
    function openColorPresetsPanel() {
      if (!hwInlinePanel) return;
      colorPanelMode = 'presets';
      const quick = getPenQuickColors();
      const presets = getPenColorPresets();
      const activeHex = normalizeHexColor(quick[activeColorSlot], '#1F2937');
  
      renderColorPresetsOverlay({
        panelEl: hwInlinePanel,
        title: 'ペンのカラー',
        activeHex,
        presets,
        onSelect: async (normHex) => {
          const nextQuick = [...getPenQuickColors()];
          nextQuick[activeColorSlot] = normHex;
          state.meta.settings.penQuickColors = nextQuick;
          state.meta = await saveMeta(state.meta);
          state.hwTool = 'pen';
          state.hwColor = normHex;
          if (state.hwWidth > 8) state.hwWidth = 4;
          closeColorPanel();
          renderHwToolbar();
        },
        onOpenCustom: () => openColorCustomPanel(),
        onClose: closeColorPanel
      });
    }
  
    function openColorCustomPanel() {
      if (!hwInlinePanel) return;
      colorPanelMode = 'custom';
      const quick = getPenQuickColors();
      const initialHex = normalizeHexColor(quick[activeColorSlot], '#1F2937');
  
      renderColorCustomOverlay({
        panelEl: hwInlinePanel,
        initialHex,
        onPickColor: async (nextHex) => {
          const nextQuick = [...getPenQuickColors()];
          nextQuick[activeColorSlot] = nextHex;
          state.meta.settings.penQuickColors = nextQuick;
          state.meta = await saveMeta(state.meta);
          state.hwTool = 'pen';
          state.hwColor = nextHex;
          if (state.hwWidth > 8) state.hwWidth = 4;
          renderHwToolbar();
        },
        onAddPreset: async (hex) => {
          const nextPresets = [...getPenColorPresets()];
          if (!nextPresets.includes(hex)) {
            nextPresets.push(hex);
            state.meta.settings.penColorPresets = nextPresets;
            state.meta = await saveMeta(state.meta);
            showToast('ペンのプリセットに追加しました');
          } else {
            showToast('すでにプリセットに登録されています');
          }
          openColorPresetsPanel();
        },
        onDeleteColor: async (hex) => {
          const currentPresets = [...getPenColorPresets()];
          const idx = currentPresets.indexOf(hex);
          if (idx >= 0 && currentPresets.length > 1) {
            currentPresets.splice(idx, 1);
            state.meta.settings.penColorPresets = currentPresets;
            showToast('プリセットから削除しました');
          }
          const fallbackHex = DEFAULT_PEN_QUICK_COLORS[activeColorSlot] || '#1F2937';
          const nextQuick = [...getPenQuickColors()];
          nextQuick[activeColorSlot] = fallbackHex;
          state.meta.settings.penQuickColors = nextQuick;
          state.meta = await saveMeta(state.meta);
          state.hwTool = 'pen';
          state.hwColor = fallbackHex;
          renderHwToolbar();
          openColorPresetsPanel();
        },
        onBack: () => openColorPresetsPanel(),
        onDone: closeColorPanel
      });
    }
  
    function pointsToSvgPath(points) {
      if (!points || points.length < 2) return '';
      if (points.length === 2) {
        return 'M ' + points[0] + ' ' + points[1] + ' L ' + (points[0] + 0.5) + ' ' + points[1];
      }
      let d = 'M ' + points[0] + ' ' + points[1];
      for (let i = 2; i < points.length - 2; i += 2) {
        const mx = (points[i] + points[i + 2]) / 2;
        const my = (points[i + 1] + points[i + 3]) / 2;
        d += ' Q ' + points[i] + ' ' + points[i + 1] + ' ' + mx + ' ' + my;
      }
      d += ' L ' + points[points.length - 2] + ' ' + points[points.length - 1];
      return d;
    }
  
    function createStrokePathEl(stroke) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('data-stroke-id', stroke.id);
      path.setAttribute('d', pointsToSvgPath(stroke.points));
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', stroke.color);
      path.setAttribute('stroke-width', String(stroke.width));
      path.setAttribute('stroke-opacity', String(stroke.opacity));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      return path;
    }
  
    function renderHwStrokes(ann) {
      hwSvg.textContent = '';
      if (!ann) return;
      for (const st of ann.note.handwriting.strokes) {
        hwSvg.appendChild(createStrokePathEl(st));
      }
    }
  
    function clientToSvgPoint(clientX, clientY) {
      const ctm = typeof hwSvg.getScreenCTM === 'function' ? hwSvg.getScreenCTM() : null;
      if (ctm && typeof hwSvg.createSVGPoint === 'function') {
        try {
          const pt = hwSvg.createSVGPoint();
          pt.x = clientX;
          pt.y = clientY;
          const svgPt = pt.matrixTransform(ctm.inverse());
          return {
            x: Math.max(0, Math.min(500, Math.round(svgPt.x * 10) / 10)),
            y: Math.max(0, Math.min(500, Math.round(svgPt.y * 10) / 10))
          };
        } catch {
          // fallback below
        }
      }
      const rect = hwSvg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const scale = Math.min(rect.width / 500, rect.height / 500);
      const offsetX = (rect.width - 500 * scale) / 2;
      const offsetY = (rect.height - 500 * scale) / 2;
      const x = Math.round(((clientX - rect.left - offsetX) / scale) * 10) / 10;
      const y = Math.round(((clientY - rect.top - offsetY) / scale) * 10) / 10;
      return {
        x: Math.max(0, Math.min(500, x)),
        y: Math.max(0, Math.min(500, y))
      };
    }
  
    function isPointNearStroke(px, py, stroke, radius) {
      const pts = stroke.points;
      if (!pts || pts.length < 2) return false;
      if (pts.length === 2) {
        return Math.hypot(px - pts[0], py - pts[1]) <= radius;
      }
      for (let i = 0; i < pts.length - 2; i += 2) {
        const x1 = pts[i];
        const y1 = pts[i + 1];
        const x2 = pts[i + 2];
        const y2 = pts[i + 3];
        const segLen = Math.hypot(x2 - x1, y2 - y1);
        const steps = Math.max(1, Math.ceil(segLen / 8));
        const dxStep = (x2 - x1) / steps;
        const dyStep = (y2 - y1) / steps;
        let cx = x1;
        let cy = y1;
        for (let s = 0; s <= steps; s++) {
          if (Math.hypot(px - cx, py - cy) <= radius) return true;
          cx += dxStep;
          cy += dyStep;
        }
      }
      return false;
    }
  
    function pushHwUndo(ann) {
      state.hwUndoStack.push(deepClone(ann.note.handwriting.strokes));
      if (state.hwUndoStack.length > 30) state.hwUndoStack.shift();
      state.hwRedoStack = [];
    }
  
    async function hwUndo() {
      const ann = getOpenAnnotation(state);
      if (!ann || state.hwUndoStack.length === 0) return;
      state.hwRedoStack.push(deepClone(ann.note.handwriting.strokes));
      ann.note.handwriting.strokes = state.hwUndoStack.pop();
      ann.note.hasContent =
        ann.note.text.body.trim().length > 0 || ann.note.handwriting.strokes.length > 0;
      ann.updatedAt = new Date().toISOString();
      await onSave();
      renderHwStrokes(ann);
      renderHwToolbar();
      onBadgesDirty();
      if (state.isListOpen) onListDirty();
    }
  
    async function hwRedo() {
      const ann = getOpenAnnotation(state);
      if (!ann || state.hwRedoStack.length === 0) return;
      state.hwUndoStack.push(deepClone(ann.note.handwriting.strokes));
      ann.note.handwriting.strokes = state.hwRedoStack.pop();
      ann.note.hasContent =
        ann.note.text.body.trim().length > 0 || ann.note.handwriting.strokes.length > 0;
      ann.updatedAt = new Date().toISOString();
      await onSave();
      renderHwStrokes(ann);
      renderHwToolbar();
      onBadgesDirty();
      if (state.isListOpen) onListDirty();
    }
  
    function eraseStrokesAt(ann, x, y) {
      const before = ann.note.handwriting.strokes.length;
      const hitExists = ann.note.handwriting.strokes.some((st) => isPointNearStroke(x, y, st, 14));
      if (!hitExists) return;
      pushHwUndo(ann);
      ann.note.handwriting.strokes = ann.note.handwriting.strokes.filter(
        (st) => !isPointNearStroke(x, y, st, 14)
      );
      if (ann.note.handwriting.strokes.length !== before) {
        renderHwStrokes(ann);
      }
    }
  
    function renderHwToolbar() {
      hwToolbar.textContent = '';
      syncActiveSlotToHwColor();
      const quick = getPenQuickColors();
  
      // 左側：ペン・マーカー・消しゴム（モノクロSVGアイコン）＋ 太さ3枠
      const leftGrp = document.createElement('div');
      leftGrp.className = 'gn-hw-group';
  
      const tools = [
        { id: 'pen', label: 'ペン' },
        { id: 'marker', label: 'マーカー' },
        { id: 'eraser', label: '消しゴム' }
      ];
      for (const t of tools) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'gn-hw-icon-btn' + (state.hwTool === t.id ? ' active' : '');
        b.title = t.label;
        b.setAttribute('aria-label', t.label);
        b.appendChild(createHwIconSvg(t.id));
        b.addEventListener('click', () => {
          state.hwTool = t.id;
          if (t.id === 'marker') {
            state.hwColor = '#FFEB3B';
            state.hwWidth = 14;
            closeColorPanel();
          } else if (t.id === 'pen') {
            state.hwColor = normalizeHexColor(quick[activeColorSlot], '#1F2937');
            if (state.hwWidth > 8) state.hwWidth = 4;
          } else {
            closeColorPanel();
          }
          renderHwToolbar();
        });
        leftGrp.appendChild(b);
      }
  
      const widthGroup = document.createElement('div');
      widthGroup.className = 'gn-tb-size-group';
      const widths = [
        { w: 2, bar: 1.5, label: '細' },
        { w: 4, bar: 3, label: '中' },
        { w: 7, bar: 4.8, label: '太' }
      ];
      for (const item of widths) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className =
          'gn-tb-size-btn' + (state.hwTool === 'pen' && state.hwWidth === item.w ? ' active' : '');
        b.title = '太さ：' + item.label;
        b.setAttribute('aria-label', '太さ：' + item.label);
        b.appendChild(createThicknessBarSvg(item.bar));
        b.addEventListener('click', () => {
          state.hwTool = 'pen';
          state.hwWidth = item.w;
          renderHwToolbar();
        });
        widthGroup.appendChild(b);
      }
      leftGrp.appendChild(widthGroup);
  
      // 3段階カラーUIのクイック色枠
      const colorWrap = document.createElement('div');
      colorWrap.className = 'gn-tb-colors';
  
      quick.forEach((hex, idx) => {
        const norm = normalizeHexColor(hex);
        const isAct = state.hwTool === 'pen' && idx === activeColorSlot;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gn-tb-color-btn' + (isAct ? ' active' : '');
        btn.style.backgroundColor = norm;
        btn.title = isAct ? 'クリック／タップしてペンのカラープリセットを開く' : 'ペンの色を変更';
        if (isAct) {
          btn.appendChild(createChevronSvg(isDarkHexColor(norm) ? '#FFFFFF' : '#111827', 'right'));
        }
        btn.addEventListener('click', () => {
          if (state.hwTool === 'pen' && idx === activeColorSlot) {
            if (colorPanelMode === 'presets') {
              closeColorPanel();
            } else {
              openColorPresetsPanel();
            }
          } else {
            activeColorSlot = idx;
            state.hwTool = 'pen';
            state.hwColor = norm;
            if (state.hwWidth > 8) state.hwWidth = 4;
            closeColorPanel();
            renderHwToolbar();
          }
        });
        colorWrap.appendChild(btn);
      });
  
      const addColorBtn = document.createElement('button');
      addColorBtn.type = 'button';
      addColorBtn.className = 'gn-tb-add-btn';
      addColorBtn.textContent = '+';
      addColorBtn.title = 'カスタムカラーを選ぶ';
      addColorBtn.addEventListener('click', () => {
        if (colorPanelMode === 'custom') {
          closeColorPanel();
        } else {
          state.hwTool = 'pen';
          openColorCustomPanel();
          renderHwToolbar();
        }
      });
      colorWrap.appendChild(addColorBtn);
  
      leftGrp.appendChild(colorWrap);
      hwToolbar.appendChild(leftGrp);
  
      // 右側：戻す・進む矢印アイコン ＋ 指描き/ペン専用切替
      const rightGrp = document.createElement('div');
      rightGrp.className = 'gn-hw-group';
  
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'gn-hw-icon-btn';
      undoBtn.title = '戻す';
      undoBtn.setAttribute('aria-label', '戻す');
      undoBtn.disabled = state.hwUndoStack.length === 0;
      undoBtn.appendChild(createHwIconSvg('undo'));
      undoBtn.addEventListener('click', () => hwUndo());
      rightGrp.appendChild(undoBtn);
  
      const redoBtn = document.createElement('button');
      redoBtn.type = 'button';
      redoBtn.className = 'gn-hw-icon-btn';
      redoBtn.title = '進む';
      redoBtn.setAttribute('aria-label', '進む');
      redoBtn.disabled = state.hwRedoStack.length === 0;
      redoBtn.appendChild(createHwIconSvg('redo'));
      redoBtn.addEventListener('click', () => hwRedo());
      rightGrp.appendChild(redoBtn);
  
      const fingerBtn = document.createElement('button');
      fingerBtn.type = 'button';
      fingerBtn.className = 'gn-hw-btn' + (state.hwFingerDraw ? ' active' : '');
      fingerBtn.textContent = state.hwFingerDraw ? '指描き' : 'ペン専用';
      fingerBtn.addEventListener('click', () => {
        state.hwFingerDraw = !state.hwFingerDraw;
        renderHwToolbar();
        showToast(state.hwFingerDraw ? '指描き：可 に切り替えました' : 'ペン専用 に切り替えました');
      });
      rightGrp.appendChild(fingerBtn);
  
      hwToolbar.appendChild(rightGrp);
    }
  
    function preventSvgTouchScroll(e) {
      const hasStylus =
        e.touches && Array.from(e.touches).some((t) => t.touchType === 'stylus');
      if (hasStylus || state.hwFingerDraw) {
        e.preventDefault();
      }
    }
    hwSvg.addEventListener('touchstart', preventSvgTouchScroll, { passive: false });
    hwSvg.addEventListener('touchmove', preventSvgTouchScroll, { passive: false });
  
    hwSvg.addEventListener('pointerdown', (e) => {
      const ann = getOpenAnnotation(state);
      if (!ann) return;
  
      if (e.pointerType === 'pen' && state.hwFingerDraw) {
        state.hwFingerDraw = false;
        renderHwToolbar();
        showToast('Apple Pencilを検知：ペン専用に切り替えました');
      }
  
      if (e.pointerType === 'touch' && !state.hwFingerDraw) {
        const now = Date.now();
        if (now - state.hwLastPenOnlyHintAt >= PEN_ONLY_HINT_COOLDOWN_MS) {
          state.hwLastPenOnlyHintAt = now;
          showToast('ペン専用です。指で描くには「ペン専用」ボタンをタップしてください');
        }
        return;
      }
  
      e.preventDefault();
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      if (!pt) return;
  
      hwSvg.setPointerCapture(e.pointerId);
      state.hwIsPointerDown = true;
  
      if (state.hwTool === 'eraser') {
        eraseStrokesAt(ann, pt.x, pt.y);
        return;
      }
  
      pushHwUndo(ann);
      const stroke = {
        id: genId('st'),
        tool: state.hwTool,
        color: state.hwTool === 'marker' ? '#FFEB3B' : state.hwColor,
        width: state.hwTool === 'marker' ? 16 : state.hwWidth,
        opacity: state.hwTool === 'marker' ? 0.42 : 1.0,
        points: [pt.x, pt.y]
      };
      state.hwActiveStroke = stroke;
      ann.note.handwriting.strokes.push(stroke);
      activePathEl = createStrokePathEl(stroke);
      hwSvg.appendChild(activePathEl);
    });
  
    hwSvg.addEventListener('pointermove', (e) => {
      if (!state.hwIsPointerDown) return;
      e.preventDefault();
      const ann = getOpenAnnotation(state);
      if (!ann) return;
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      if (!pt) return;
  
      if (state.hwTool === 'eraser') {
        eraseStrokesAt(ann, pt.x, pt.y);
        return;
      }
  
      if (!state.hwActiveStroke || !activePathEl) return;
      const pts = state.hwActiveStroke.points;
      const lx = pts[pts.length - 2];
      const ly = pts[pts.length - 1];
      if (Math.hypot(pt.x - lx, pt.y - ly) < 3) return;
      pts.push(pt.x, pt.y);
      activePathEl.setAttribute('d', pointsToSvgPath(pts));
    });
  
    async function finishHwStroke(e) {
      if (!state.hwIsPointerDown) return;
      state.hwIsPointerDown = false;
      if (hwSvg.hasPointerCapture(e.pointerId)) {
        hwSvg.releasePointerCapture(e.pointerId);
      }
      state.hwActiveStroke = null;
      activePathEl = null;
  
      const ann = getOpenAnnotation(state);
      if (ann) {
        ann.note.hasContent =
          ann.note.text.body.trim().length > 0 || ann.note.handwriting.strokes.length > 0;
        ann.updatedAt = new Date().toISOString();
        await onSave();
        renderHwToolbar();
        onBadgesDirty();
        if (state.isListOpen) onListDirty();
      }
    }
    hwSvg.addEventListener('pointerup', finishHwStroke);
    hwSvg.addEventListener('pointercancel', finishHwStroke);
  
    return {
      renderHwToolbar,
      renderHwStrokes,
      closeColorPanel,
      hwUndo,
      hwRedo
    };
  }

  // --- src/popover.js ---
  // =========================================================
  // マーカータップ時の1行ミニポップオーバー（画面端クランプ・上下自動折り返し・削除ガード）
  // =========================================================
  function createPopoverController({
    state,
    shadow,
    onChangeColor,
    onOpenOrCreateSticky,
    onDeleteMarkerOnly,
    onDeleteAnnotation,
    onQuickMarkSelection
  }) {
    let pendingSelectionRange = null;
    const popover = document.createElement('div');
    popover.className = 'gn-popover';
    shadow.appendChild(popover);
  
    function getActiveAnnotation() {
      if (!state.popoverAnnId || !state.pageData) return null;
      return state.pageData.annotations.find((a) => a.id === state.popoverAnnId) || null;
    }
  
    function positionPopover() {
      const pad = 8;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rect = popover.getBoundingClientRect();
      const popW = rect.width || 260;
      const popH = rect.height || 42;
  
      const anchorX = state.popoverAnchorPoint.x;
      const anchorY = state.popoverAnchorPoint.y;
  
      let left = Math.round(anchorX - popW / 2);
      left = Math.max(pad, Math.min(vw - popW - pad, left));
  
      // 基本はタップ位置の上側に表示し、収まらない場合は下側へ自動折り返し
      let top = Math.round(anchorY - popH - 14);
      if (top < pad) {
        top = Math.round(anchorY + 18);
      }
      if (top + popH > vh - pad) {
        top = Math.max(pad, vh - popH - pad);
      }
  
      popover.style.left = left + 'px';
      popover.style.top = top + 'px';
    }
  
    function renderSelectionPopover() {
      if (!state.popoverOpen || !pendingSelectionRange) {
        popover.classList.remove('open');
        return;
      }
      popover.textContent = '';
  
      const colorGrp = document.createElement('div');
      colorGrp.className = 'gn-pop-group';
      for (const col of state.meta.highlightPalette) {
        const dot = document.createElement('button');
        dot.className = 'gn-pop-dot' + (state.activeColorId === col.id ? ' active' : '');
        dot.style.backgroundColor = col.hex;
        dot.title = col.label + 'でマーク';
        dot.setAttribute('aria-label', col.label + 'でマーク');
        dot.addEventListener('pointerdown', (e) => e.preventDefault());
        dot.addEventListener('click', async (e) => {
          e.stopPropagation();
          const range = pendingSelectionRange;
          closePopover();
          if (range && onQuickMarkSelection) {
            await onQuickMarkSelection(range, col.id, false);
          }
        });
        colorGrp.appendChild(dot);
      }
      popover.appendChild(colorGrp);
  
      const sep = document.createElement('span');
      sep.className = 'gn-pop-sep';
      popover.appendChild(sep);
  
      const stickyBtn = document.createElement('button');
      stickyBtn.className = 'gn-pop-btn primary';
      stickyBtn.textContent = '＋付箋';
      stickyBtn.title = 'マークして付箋を開く';
      stickyBtn.addEventListener('pointerdown', (e) => e.preventDefault());
      stickyBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const range = pendingSelectionRange;
        closePopover();
        if (range && onQuickMarkSelection) {
          await onQuickMarkSelection(range, state.activeColorId, true);
        }
      });
      popover.appendChild(stickyBtn);
  
      popover.classList.add('open');
      positionPopover();
    }
  
    function renderPopover() {
      if (pendingSelectionRange) {
        renderSelectionPopover();
        return;
      }
      const ann = getActiveAnnotation();
      if (!state.popoverOpen || !ann) {
        popover.classList.remove('open');
        return;
      }
  
      popover.textContent = '';
  
      if (state.popoverConfirmDelete) {
        const msg = document.createElement('span');
        msg.className = 'gn-pop-warn';
        msg.textContent = '付箋あり:';
        popover.appendChild(msg);
  
        const keepNoteBtn = document.createElement('button');
        keepNoteBtn.className = 'gn-pop-btn';
        keepNoteBtn.textContent = 'マーカーのみ削除';
        keepNoteBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await onDeleteMarkerOnly(ann.id);
        });
        popover.appendChild(keepNoteBtn);
  
        const bothBtn = document.createElement('button');
        bothBtn.className = 'gn-pop-btn danger';
        bothBtn.textContent = '両方削除';
        bothBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await onDeleteAnnotation(ann.id);
        });
        popover.appendChild(bothBtn);
  
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'gn-pop-btn';
        cancelBtn.textContent = '戻す';
        cancelBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          state.popoverConfirmDelete = false;
          renderPopover();
        });
        popover.appendChild(cancelBtn);
  
        popover.classList.add('open');
        positionPopover();
        return;
      }
  
      // 1. 重なり切替チップ（重なりがあるとき）
      if (state.popoverOverlapIds.length > 1) {
        const overlapGrp = document.createElement('div');
        overlapGrp.className = 'gn-pop-group';
        for (const oid of state.popoverOverlapIds) {
          const oAnn = state.pageData.annotations.find((a) => a.id === oid);
          if (!oAnn || !oAnn.colorId) continue;
          const col = getHighlightColor(state, oAnn.colorId);
          const chip = document.createElement('button');
          chip.className = 'gn-pop-overlap' + (oid === ann.id ? ' active' : '');
          chip.style.backgroundColor = col.hex;
          chip.title = '重なり切替：' + col.label;
          chip.addEventListener('click', (e) => {
            e.stopPropagation();
            state.popoverAnnId = oid;
            state.popoverConfirmDelete = false;
            renderPopover();
          });
          overlapGrp.appendChild(chip);
        }
        popover.appendChild(overlapGrp);
  
        const sep1 = document.createElement('span');
        sep1.className = 'gn-pop-sep';
        popover.appendChild(sep1);
      }
  
      // 2. 色変更ドット（文字なし色丸）
      const colorGrp = document.createElement('div');
      colorGrp.className = 'gn-pop-group';
      for (const col of state.meta.highlightPalette) {
        const dot = document.createElement('button');
        dot.className = 'gn-pop-dot' + (ann.colorId === col.id ? ' active' : '');
        dot.style.backgroundColor = col.hex;
        dot.title = col.label;
        dot.setAttribute('aria-label', '色を変更：' + col.label);
        dot.addEventListener('click', async (e) => {
          e.stopPropagation();
          await onChangeColor(ann.id, col.id);
          renderPopover();
        });
        colorGrp.appendChild(dot);
      }
      popover.appendChild(colorGrp);
  
      const sep2 = document.createElement('span');
      sep2.className = 'gn-pop-sep';
      popover.appendChild(sep2);
  
      // 3. 「＋付箋」または「付箋を開く」
      const stickyBtn = document.createElement('button');
      stickyBtn.className = 'gn-pop-btn primary';
      stickyBtn.textContent = ann.note ? '付箋を開く' : '＋付箋';
      stickyBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const targetId = ann.id;
        const overlaps = state.popoverOverlapIds.slice();
        closePopover();
        await onOpenOrCreateSticky(targetId, overlaps);
      });
      popover.appendChild(stickyBtn);
  
      // 4. 削除ボタン（付箋に中身がある場合は削除ガード）
      const delBtn = document.createElement('button');
      delBtn.className = 'gn-pop-btn danger';
      delBtn.textContent = '削除';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (ann.note && noteHasContent(ann.note)) {
          state.popoverConfirmDelete = true;
          renderPopover();
          return;
        }
        await onDeleteAnnotation(ann.id);
      });
      popover.appendChild(delBtn);
  
      popover.classList.add('open');
      positionPopover();
    }
  
    function openPopover(annId, overlapIds, clientX, clientY) {
      pendingSelectionRange = null;
      state.popoverOpen = true;
      state.popoverAnnId = annId;
      state.popoverOverlapIds =
        Array.isArray(overlapIds) && overlapIds.length > 0 ? overlapIds : [annId];
      state.popoverAnchorPoint = { x: clientX, y: clientY };
      state.popoverConfirmDelete = false;
      renderPopover();
    }
  
    function openSelectionPopover(range, clientX, clientY) {
      pendingSelectionRange = range;
      state.popoverOpen = true;
      state.popoverAnnId = null;
      state.popoverOverlapIds = [];
      state.popoverAnchorPoint = { x: clientX, y: clientY };
      state.popoverConfirmDelete = false;
      renderSelectionPopover();
    }
  
    function closePopover() {
      pendingSelectionRange = null;
      state.popoverOpen = false;
      state.popoverAnnId = null;
      state.popoverOverlapIds = [];
      state.popoverConfirmDelete = false;
      popover.classList.remove('open');
    }
  
    return {
      openPopover,
      openSelectionPopover,
      closePopover,
      renderPopover
    };
  }

  // --- src/card-ui.js ---
  const LINK_PICKER_FILTERS = [
    { id: 'all', label: 'すべて' },
    { id: 'marker', label: 'マーカー' },
    { id: 'sticky', label: '付箋' },
    { id: 'handwriting', label: '手書き' }
  ];
  
  
  
  function createLinkIconSvg() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
  
    const p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M6.8 9.2a3.1 3.1 0 0 0 4.4 0l1.8-1.8a3.1 3.1 0 0 0-4.4-4.4L7.6 4');
    const p2 = document.createElementNS(SVG_NS, 'path');
    p2.setAttribute('d', 'M9.2 6.8a3.1 3.1 0 0 0-4.4 0L3 8.6A3.1 3.1 0 0 0 7.4 13l1-1');
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
  }
  
  
  
  // [[note:annId|表示名]] および [[note:urlHash/annId|表示名]] を分解
  function parseNoteLinkTarget(rawTarget) {
    const cleaned = String(rawTarget || '').trim();
    const slashIdx = cleaned.indexOf('/');
    if (slashIdx > 0 && slashIdx < cleaned.length - 1) {
      return {
        urlHash: cleaned.slice(0, slashIdx),
        annId: cleaned.slice(slashIdx + 1)
      };
    }
    return {
      urlHash: null,
      annId: cleaned
    };
  }
  
  // =========================================================
  // フローティング付箋カード
  // ヘッダー右側：[ 削除 ] [ ⋯ ] [ × ] ＋ ヘッダー直下インライン削除確認バー
  // テキスト面：1行クイック装飾バー（サイズ・フォント・色3枠+追加・リンクアイコン）
  // =========================================================
  function createCardController({
    state,
    shadow,
    onSave,
    onHighlightsDirty,
    onBadgesDirty,
    onBottomBarDirty,
    onListDirty,
    onJumpToAnnotation,
    onCrossPageJump,
    showToast
  }) {
    let textSaveTimer = null;
    let isDeleteBarOpen = false;
    let savedSelection = { start: 0, end: 0, text: '' };
    let activePanelMode = null; // null | 'url' | 'note' | 'color-presets' | 'color-custom'
    let activeColorSlot = 2;
    let pickerFilterTypes = [];
    let pickerScope = 'current';
    let pickerSelectedAnnId = null;
    let pickerSelectedUrlHash = null;
    let otherPageCandidates = null;
    let otherPageLoading = false;
  
    const card = document.createElement('div');
    card.className = 'gn-card';
    shadow.appendChild(card);
  
    // ヘッダー
    const cardHeader = document.createElement('div');
    cardHeader.className = 'gn-card-header';
    card.appendChild(cardHeader);
  
    const headerLeft = document.createElement('div');
    headerLeft.className = 'gn-header-left';
    cardHeader.appendChild(headerLeft);
  
    const overlapBox = document.createElement('div');
    overlapBox.style.display = 'flex';
    overlapBox.style.gap = '4px';
    headerLeft.appendChild(overlapBox);
  
    const segBox = document.createElement('div');
    segBox.className = 'gn-seg';
    headerLeft.appendChild(segBox);
  
    const segTextBtn = document.createElement('button');
    segTextBtn.className = 'gn-seg-btn';
    segTextBtn.textContent = 'テキスト';
    const segTextDot = document.createElement('span');
    segTextDot.className = 'gn-seg-dot';
    segTextBtn.appendChild(segTextDot);
    segBox.appendChild(segTextBtn);
  
    const segHwBtn = document.createElement('button');
    segHwBtn.className = 'gn-seg-btn';
    segHwBtn.textContent = '手書き';
    const segHwDot = document.createElement('span');
    segHwDot.className = 'gn-seg-dot';
    segHwBtn.appendChild(segHwDot);
    segBox.appendChild(segHwBtn);
  
    // ヘッダー右側：[ 削除 ] [ ⋯ ] [ × ]
    const headerActions = document.createElement('div');
    headerActions.className = 'gn-header-actions';
    cardHeader.appendChild(headerActions);
  
    const deleteHeaderBtn = document.createElement('button');
    deleteHeaderBtn.className = 'gn-icon-btn danger';
    deleteHeaderBtn.textContent = '削除';
    deleteHeaderBtn.title = 'この付箋を削除';
    headerActions.appendChild(deleteHeaderBtn);
  
    const menuBtn = document.createElement('button');
    menuBtn.className = 'gn-icon-btn';
    menuBtn.textContent = '⋯';
    menuBtn.title = '設定・表示オプション';
    menuBtn.setAttribute('aria-label', '設定メニュー');
    headerActions.appendChild(menuBtn);
  
    const closeCardBtn = document.createElement('button');
    closeCardBtn.className = 'gn-icon-btn';
    closeCardBtn.textContent = '×';
    closeCardBtn.title = '閉じる';
    closeCardBtn.setAttribute('aria-label', '閉じる');
    headerActions.appendChild(closeCardBtn);
  
    // ヘッダー直下のインライン削除確認バー
    const deleteBar = document.createElement('div');
    deleteBar.className = 'gn-delete-bar';
    card.appendChild(deleteBar);
  
    // 設定ドロップダウン
    const cardMenu = document.createElement('div');
    cardMenu.className = 'gn-card-menu';
    card.appendChild(cardMenu);
  
    // 紙面エリア
    const paperBody = document.createElement('div');
    paperBody.className = 'gn-paper-body';
    card.appendChild(paperBody);
  
    // --- テキスト面 ---
    const textPane = document.createElement('div');
    textPane.className = 'gn-pane gn-pane-overlay gn-text-pane';
    paperBody.appendChild(textPane);
  
    // 1行クイック装飾バー（サイズ3枠・フォント・文字色3枠+追加・モノクロSVGリンクボタン）
    const textToolbar = document.createElement('div');
    textToolbar.className = 'gn-text-toolbar';
    textPane.appendChild(textToolbar);
  
    const sizeGroup = document.createElement('div');
    sizeGroup.className = 'gn-tb-size-group';
    textToolbar.appendChild(sizeGroup);
  
    const fontToggleBtn = document.createElement('button');
    fontToggleBtn.type = 'button';
    fontToggleBtn.className = 'gn-tb-font-btn';
    fontToggleBtn.title = 'フォントを切り替え';
    textToolbar.appendChild(fontToggleBtn);
  
    const tbDiv1 = document.createElement('div');
    tbDiv1.className = 'gn-tb-div';
    textToolbar.appendChild(tbDiv1);
  
    const quickColorGroup = document.createElement('div');
    quickColorGroup.className = 'gn-tb-colors';
    textToolbar.appendChild(quickColorGroup);
  
    const tbDiv2 = document.createElement('div');
    tbDiv2.className = 'gn-tb-div';
    textToolbar.appendChild(tbDiv2);
  
    const linkToggleBtn = document.createElement('button');
    linkToggleBtn.type = 'button';
    linkToggleBtn.className = 'gn-tb-link-btn';
    linkToggleBtn.title = 'URL・メモリンクを挿入';
    linkToggleBtn.setAttribute('aria-label', 'リンクを挿入');
    linkToggleBtn.appendChild(createLinkIconSvg());
    textToolbar.appendChild(linkToggleBtn);
  
    const textView = document.createElement('div');
    textView.className = 'gn-text-view';
    textPane.appendChild(textView);
  
    const textEdit = document.createElement('textarea');
    textEdit.className = 'gn-text-edit';
    textEdit.placeholder = 'メモを入力（文字選択で部分装飾・リンク挿入に対応）';
    textPane.appendChild(textEdit);
  
    // 右下FAB：閲覧時は「編集」、編集時は「完了」
    const editFab = document.createElement('button');
    editFab.type = 'button';
    editFab.className = 'gn-edit-fab';
    editFab.textContent = '編集';
    textPane.appendChild(editFab);
  
    // テキスト面内インラインパネル（リンク挿入 / カラープリセット / カスタムカラー）
    const inlinePanel = document.createElement('div');
    inlinePanel.className = 'gn-inline-panel';
    textPane.appendChild(inlinePanel);
  
    // --- 手書き面（500x500 SVGパッド） ---
    const hwPane = document.createElement('div');
    hwPane.className = 'gn-pane gn-pane-overlay';
    paperBody.appendChild(hwPane);
  
    const svgWrap = document.createElement('div');
    svgWrap.className = 'gn-svg-wrap';
    hwPane.appendChild(svgWrap);
  
    const hwSvg = document.createElementNS(SVG_NS, 'svg');
    hwSvg.setAttribute('viewBox', '0 0 500 500');
    hwSvg.setAttribute('class', 'gn-hw-svg');
    svgWrap.appendChild(hwSvg);
  
    const hwToolbar = document.createElement('div');
    hwToolbar.className = 'gn-hw-toolbar';
    hwPane.appendChild(hwToolbar);
  
    const hwInlinePanel = document.createElement('div');
    hwInlinePanel.className = 'gn-inline-panel';
    hwPane.appendChild(hwInlinePanel);
  
    const hwController = createHandwritingController({
      state,
      hwSvg,
      hwToolbar,
      hwInlinePanel,
      onSave,
      onBadgesDirty,
      onListDirty,
      showToast
    });
  
    // 右下コーナーのドラッグリサイズハンドル（モノクロSVG）
    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'gn-card-resize-handle';
    resizeHandle.title = 'ドラッグして付箋サイズを変更';
    resizeHandle.setAttribute('aria-label', '付箋サイズを変更');
    const gripSvg = document.createElementNS(SVG_NS, 'svg');
    gripSvg.setAttribute('viewBox', '0 0 12 12');
    gripSvg.setAttribute('width', '12');
    gripSvg.setAttribute('height', '12');
    gripSvg.setAttribute('fill', 'none');
    gripSvg.setAttribute('stroke', 'currentColor');
    gripSvg.setAttribute('stroke-width', '1.5');
    gripSvg.setAttribute('stroke-linecap', 'round');
    const gLine1 = document.createElementNS(SVG_NS, 'line');
    gLine1.setAttribute('x1', '10'); gLine1.setAttribute('y1', '3');
    gLine1.setAttribute('x2', '3');  gLine1.setAttribute('y2', '10');
    const gLine2 = document.createElementNS(SVG_NS, 'line');
    gLine2.setAttribute('x1', '10'); gLine2.setAttribute('y1', '7');
    gLine2.setAttribute('x2', '7');  gLine2.setAttribute('y2', '10');
    gripSvg.append(gLine1, gLine2);
    resizeHandle.appendChild(gripSvg);
    card.appendChild(resizeHandle);
  
    let resizeActive = false;
    let resizeStartX = 0;
    let resizeStartW = 340;
    resizeHandle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      resizeHandle.setPointerCapture(e.pointerId);
      resizeActive = true;
      resizeStartX = e.clientX;
      resizeStartW = card.getBoundingClientRect().width || 340;
    });
    resizeHandle.addEventListener('pointermove', (e) => {
      if (!resizeActive) return;
      e.preventDefault();
      const maxW = Math.max(280, Math.min(680, window.innerWidth - 16));
      const nextW = Math.round(Math.max(280, Math.min(maxW, resizeStartW + (e.clientX - resizeStartX))));
      state.cardWidth = nextW;
      card.style.width = nextW + 'px';
      const rect = card.getBoundingClientRect();
      if (rect.right > window.innerWidth - 8) {
        const clampedX = Math.max(8, window.innerWidth - nextW - 8);
        state.cardPos.x = clampedX;
        card.style.left = clampedX + 'px';
      }
    });
    const endResize = (e) => {
      if (!resizeActive) return;
      resizeActive = false;
      if (resizeHandle.hasPointerCapture && resizeHandle.hasPointerCapture(e.pointerId)) {
        resizeHandle.releasePointerCapture(e.pointerId);
      }
    };
    resizeHandle.addEventListener('pointerup', endResize);
    resizeHandle.addEventListener('pointercancel', endResize);
  
    // テキスト設定ヘルパー
    function getQuickColors() {
      const arr = state.meta && state.meta.settings && state.meta.settings.textQuickColors;
      return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_TEXT_QUICK_COLORS];
    }
  
    function getColorPresets() {
      const arr = state.meta && state.meta.settings && state.meta.settings.textColorPresets;
      return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_TEXT_COLOR_PRESETS];
    }
  
    function getNoteTextStyle(ann) {
      const settings = (state.meta && state.meta.settings) || {};
      const t = (ann && ann.note && ann.note.text) || {};
      return {
        fontSize: t.fontSize || settings.defaultTextSize || 'md',
        fontFamily: t.fontFamily || settings.defaultTextFont || 'sans',
        color: normalizeHexColor(t.color || settings.defaultTextColor, '#1F2937')
      };
    }
  
    function syncActiveColorSlotToNote(ann) {
      const quick = getQuickColors();
      const noteColor = getNoteTextStyle(ann).color.toUpperCase();
      const foundIdx = quick.findIndex((c) => normalizeHexColor(c) === noteColor);
      if (foundIdx >= 0) {
        activeColorSlot = foundIdx;
      } else if (activeColorSlot >= quick.length) {
        activeColorSlot = quick.length - 1;
      }
    }
  
    function applyTextareaBaseStyle(ann) {
      const style = getNoteTextStyle(ann);
      textEdit.style.fontSize = getTextSizePx(style.fontSize) + 'px';
      textEdit.style.fontFamily = getTextFontCss(style.fontFamily);
      textEdit.style.color = style.color;
    }
  
    async function applyTextStylePatch(patch, useSavedSelection = false) {
      const ann = getOpenAnnotation(state);
      if (!ann || !ann.note) return;
      if (!ann.note.text) ann.note.text = { body: '' };
  
      const selStart = useSavedSelection
        ? savedSelection.start
        : typeof textEdit.selectionStart === 'number'
        ? textEdit.selectionStart
        : 0;
      const selEnd = useSavedSelection
        ? savedSelection.end
        : typeof textEdit.selectionEnd === 'number'
        ? textEdit.selectionEnd
        : selStart;
  
      if (selEnd > selStart) {
        // 選択範囲へインライン記法を適用
        const updated = applyInlineStyleToSelection(textEdit.value, selStart, selEnd, patch);
        textEdit.value = updated.text;
        ann.note.text.body = updated.text;
        ann.note.hasContent = noteHasContent(ann.note);
        ann.updatedAt = new Date().toISOString();
        savedSelection = {
          start: updated.start,
          end: updated.end,
          text: updated.text.slice(updated.start, updated.end)
        };
        if (!activePanelMode) {
          textEdit.focus();
          textEdit.setSelectionRange(updated.start, updated.end);
        }
        await onSave();
        onBadgesDirty();
        renderTextToolbar(ann);
        return;
      }
  
      // 未選択時は付箋全体へ適用
      if (patch.s) ann.note.text.fontSize = patch.s;
      if (patch.f) ann.note.text.fontFamily = patch.f;
      if (patch.c) ann.note.text.color = normalizeHexColor(patch.c, '#1F2937');
      ann.updatedAt = new Date().toISOString();
      applyTextareaBaseStyle(ann);
      renderTextToolbar(ann);
      await onSave();
    }
  
    function renderTextToolbar(ann) {
      const style = getNoteTextStyle(ann);
      const quick = getQuickColors();
      if (activeColorSlot >= quick.length) activeColorSlot = quick.length - 1;
  
      // サイズ3枠（小・中・大）
      sizeGroup.textContent = '';
      const previewPx = [11, 13.5, 16];
      TEXT_SIZES.forEach((sz, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gn-tb-size-btn' + (style.fontSize === sz.id ? ' active' : '');
        btn.style.fontSize = previewPx[idx] + 'px';
        btn.textContent = 'A';
        btn.title = '文字サイズ：' + sz.label + '（' + sz.px + 'px）';
        btn.addEventListener('pointerdown', (e) => e.preventDefault());
        btn.addEventListener('click', () => applyTextStylePatch({ s: sz.id }));
        sizeGroup.appendChild(btn);
      });
  
      // フォント切替ボタン
      const currentFont = TEXT_FONTS.find((f) => f.id === style.fontFamily) || TEXT_FONTS[0];
      fontToggleBtn.textContent = currentFont.label;
  
      // クイックカラー枠 + 追加ボタン
      quickColorGroup.textContent = '';
      quick.forEach((hex, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isAct = idx === activeColorSlot;
        btn.className = 'gn-tb-color-btn' + (isAct ? ' active' : '');
        btn.style.backgroundColor = hex;
        btn.title = isAct ? 'クリック／タップしてプリセット一覧を開く' : '文字色を変更';
        if (isAct) {
          btn.appendChild(createChevronSvg(isDarkHexColor(hex) ? '#FFFFFF' : '#111827', 'right'));
        }
        btn.addEventListener('pointerdown', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
          if (idx === activeColorSlot) {
            if (activePanelMode === 'color-presets') {
              closeInlinePanel();
            } else {
              openInlinePanel('color-presets');
            }
          } else {
            activeColorSlot = idx;
            applyTextStylePatch({ c: hex });
          }
        });
        quickColorGroup.appendChild(btn);
      });
  
      const addColorBtn = document.createElement('button');
      addColorBtn.type = 'button';
      addColorBtn.className = 'gn-tb-add-btn';
      addColorBtn.textContent = '+';
      addColorBtn.title = 'カスタム色を選ぶ';
      addColorBtn.addEventListener('pointerdown', (e) => e.preventDefault());
      addColorBtn.addEventListener('click', () => {
        if (activePanelMode === 'color-custom') {
          closeInlinePanel();
        } else {
          openInlinePanel('color-custom');
        }
      });
      quickColorGroup.appendChild(addColorBtn);
  
      linkToggleBtn.classList.toggle(
        'active',
        activePanelMode === 'url' || activePanelMode === 'note'
      );
    }
  
    // カードドラッグ移動（ヘッダー余白）
    let cardDragActive = false;
    let cardDragOffsetX = 0;
    let cardDragOffsetY = 0;
    cardHeader.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      cardHeader.setPointerCapture(e.pointerId);
      cardDragActive = true;
      const rect = card.getBoundingClientRect();
      cardDragOffsetX = e.clientX - rect.left;
      cardDragOffsetY = e.clientY - rect.top;
    });
    cardHeader.addEventListener('pointermove', (e) => {
      if (!cardDragActive) return;
      const maxX = Math.max(8, window.innerWidth - card.offsetWidth - 8);
      const maxY = Math.max(8, window.innerHeight - 60);
      const nx = Math.max(8, Math.min(maxX, e.clientX - cardDragOffsetX));
      const ny = Math.max(8, Math.min(maxY, e.clientY - cardDragOffsetY));
      state.cardPos = { x: nx, y: ny };
      card.style.left = nx + 'px';
      card.style.top = ny + 'px';
    });
    cardHeader.addEventListener('pointerup', (e) => {
      if (cardDragActive) {
        cardDragActive = false;
        if (cardHeader.hasPointerCapture(e.pointerId)) {
          cardHeader.releasePointerCapture(e.pointerId);
        }
      }
    });
  
    // キーボード出現時のカード自動退避（visualViewport対応）
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        if (!state.openAnnId || !state.isTextEditing || activePanelMode) return;
        const vvHeight = window.visualViewport.height;
        const rect = card.getBoundingClientRect();
        if (rect.bottom > vvHeight - 8) {
          const nextTop = Math.max(8, vvHeight - rect.height - 8);
          card.style.top = nextTop + 'px';
        }
      });
    }
  
    function closeInlinePanel() {
      activePanelMode = null;
      pickerSelectedAnnId = null;
      inlinePanel.classList.remove('open');
      inlinePanel.textContent = '';
      const ann = getOpenAnnotation(state);
      if (ann && ann.note) renderTextToolbar(ann);
    }
  
    function captureTextareaSelection() {
      const start = typeof textEdit.selectionStart === 'number' ? textEdit.selectionStart : textEdit.value.length;
      const end = typeof textEdit.selectionEnd === 'number' ? textEdit.selectionEnd : start;
      savedSelection = {
        start,
        end,
        text: textEdit.value.slice(start, end)
      };
    }
  
    function insertSnippetAtSavedSelection(snippet) {
      const value = textEdit.value;
      const start = Math.max(0, Math.min(value.length, savedSelection.start));
      const end = Math.max(start, Math.min(value.length, savedSelection.end));
      textEdit.value = value.slice(0, start) + snippet + value.slice(end);
      const nextPos = start + snippet.length;
      closeInlinePanel();
      textEdit.focus();
      textEdit.setSelectionRange(nextPos, nextPos);
      textEdit.dispatchEvent(new Event('input'));
    }
  
    function getAnnotationShortTitle(ann) {
      if (ann.targetType === 'range' && ann.anchor && ann.anchor.exact) {
        return ann.anchor.exact.slice(0, 16);
      }
      if (ann.targetType === 'block' && ann.anchor) {
        return (ann.anchor.headingText || ann.anchor.headText || '付箋').slice(0, 16);
      }
      return 'メモ';
    }
  
    function buildLinkPanelTabs(activeTab) {
      const tabs = document.createElement('div');
      tabs.className = 'gn-link-tabs';
      for (const item of [
        { id: 'url', label: 'URLリンク' },
        { id: 'note', label: 'メモリンク' }
      ]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gn-list-filter-btn' + (activeTab === item.id ? ' active' : '');
        btn.textContent = item.label;
        btn.addEventListener('click', () => {
          if (activePanelMode === item.id) return;
          activePanelMode = item.id;
          if (item.id === 'url') {
            renderUrlInsertPanel();
          } else {
            pickerFilterTypes = [];
            pickerScope = 'current';
            pickerSelectedAnnId = null;
            pickerSelectedUrlHash = null;
            otherPageCandidates = null;
            otherPageLoading = false;
            renderNoteLinkPickerPanel();
          }
        });
        tabs.appendChild(btn);
      }
      return tabs;
    }
  
    function renderUrlInsertPanel() {
      inlinePanel.textContent = '';
  
      const head = document.createElement('div');
      head.className = 'gn-panel-head';
      const title = document.createElement('span');
      title.textContent = 'リンクを挿入';
      head.appendChild(title);
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'gn-icon-btn';
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', closeInlinePanel);
      head.appendChild(closeBtn);
      inlinePanel.appendChild(head);
  
      const body = document.createElement('div');
      body.className = 'gn-panel-body';
      body.appendChild(buildLinkPanelTabs('url'));
  
      const urlField = document.createElement('div');
      urlField.className = 'gn-panel-field';
      const urlLabel = document.createElement('label');
      urlLabel.className = 'gn-panel-label';
      urlLabel.textContent = 'URL（https:// または http://）';
      const urlInput = document.createElement('input');
      urlInput.type = 'url';
      urlInput.className = 'gn-panel-input';
      urlInput.placeholder = 'https://example.com';
      urlInput.value = /^https?:\/\//i.test(savedSelection.text.trim())
        ? savedSelection.text.trim()
        : '';
      urlField.appendChild(urlLabel);
      urlField.appendChild(urlInput);
      body.appendChild(urlField);
  
      const labelField = document.createElement('div');
      labelField.className = 'gn-panel-field';
      const labelLbl = document.createElement('label');
      labelLbl.className = 'gn-panel-label';
      labelLbl.textContent = '表示名';
      const labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.className = 'gn-panel-input';
      labelInput.placeholder = '参考リンク';
      labelInput.value = savedSelection.text.trim() || '';
      labelField.appendChild(labelLbl);
      labelField.appendChild(labelInput);
      body.appendChild(labelField);
  
      const errEl = document.createElement('div');
      errEl.className = 'gn-panel-error';
      body.appendChild(errEl);
  
      inlinePanel.appendChild(body);
  
      const actions = document.createElement('div');
      actions.className = 'gn-panel-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'gn-chip-btn';
      cancelBtn.textContent = 'キャンセル';
      cancelBtn.addEventListener('click', closeInlinePanel);
      actions.appendChild(cancelBtn);
  
      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'gn-chip-btn active';
      okBtn.textContent = '挿入';
      okBtn.addEventListener('click', () => {
        const normalized = normalizeInputUrl(urlInput.value);
        if (!normalized.ok) {
          errEl.textContent = normalized.error;
          return;
        }
        errEl.textContent = '';
        const disp = labelInput.value.trim() || '参考リンク';
        insertSnippetAtSavedSelection('[' + disp + '](' + normalized.url + ')');
      });
      actions.appendChild(okBtn);
      inlinePanel.appendChild(actions);
  
      inlinePanel.classList.add('open');
    }
  
    function renderNoteLinkPickerPanel() {
      inlinePanel.textContent = '';
  
      const head = document.createElement('div');
      head.className = 'gn-panel-head';
      const title = document.createElement('span');
      title.textContent = 'リンクを挿入';
      head.appendChild(title);
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'gn-icon-btn';
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', closeInlinePanel);
      head.appendChild(closeBtn);
      inlinePanel.appendChild(head);
  
      const body = document.createElement('div');
      body.className = 'gn-panel-body';
      body.appendChild(buildLinkPanelTabs('note'));
  
      // 対象範囲切替（このページ / 他の記事）
      const scopeSeg = document.createElement('div');
      scopeSeg.className = 'gn-picker-scope-seg';
      for (const sc of [
        { id: 'current', label: 'このページ' },
        { id: 'other', label: '他の記事' }
      ]) {
        const sb = document.createElement('button');
        sb.type = 'button';
        sb.className = 'gn-list-filter-btn' + (pickerScope === sc.id ? ' active' : '');
        sb.textContent = sc.label;
        sb.addEventListener('click', async () => {
          pickerScope = sc.id;
          pickerSelectedAnnId = null;
          pickerSelectedUrlHash = null;
          if (sc.id === 'other' && otherPageCandidates === null && !otherPageLoading) {
            otherPageLoading = true;
            renderNoteLinkPickerPanel();
            const pages = (state.meta && state.meta.pages) || {};
            const collected = [];
            for (const [hash, entry] of Object.entries(pages)) {
              if (hash === state.currentUrlHash) continue;
              const pd = await loadPageDataByHash(hash);
              if (!pd || !Array.isArray(pd.annotations)) continue;
              const pageTitle = pd.title || (entry && entry.title) || pd.url || hash;
              for (const ann of pd.annotations) {
                collected.push({ urlHash: hash, pageTitle, ann });
              }
            }
            otherPageCandidates = collected;
            otherPageLoading = false;
          }
          renderNoteLinkPickerPanel();
        });
        scopeSeg.appendChild(sb);
      }
      body.appendChild(scopeSeg);
  
      // 4択フィルタ（OR複数選択対応）
      const filterSeg = document.createElement('div');
      filterSeg.className = 'gn-list-filter-seg';
      for (const f of LINK_PICKER_FILTERS) {
        const isAct = f.id === 'all' ? pickerFilterTypes.length === 0 : pickerFilterTypes.includes(f.id);
        const fb = document.createElement('button');
        fb.type = 'button';
        fb.className = 'gn-list-filter-btn' + (isAct ? ' active' : '');
        fb.textContent = f.label;
        fb.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        fb.addEventListener('click', () => {
          if (f.id === 'all') {
            pickerFilterTypes = [];
          } else {
            const next = new Set(pickerFilterTypes);
            if (next.has(f.id)) next.delete(f.id);
            else next.add(f.id);
            pickerFilterTypes = Array.from(next);
          }
          renderNoteLinkPickerPanel();
        });
        filterSeg.appendChild(fb);
      }
      body.appendChild(filterSeg);
  
      const labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.className = 'gn-panel-input';
      labelInput.placeholder = '表示名（候補を選ぶと自動入力）';
      labelInput.value =
        inlinePanel._draftLabel !== undefined ? inlinePanel._draftLabel : savedSelection.text.trim();
      labelInput.addEventListener('input', () => {
        inlinePanel._draftLabel = labelInput.value;
      });
      body.appendChild(labelInput);
  
      const listEl = document.createElement('div');
      listEl.className = 'gn-picker-list';
  
      const baseCandidates =
        pickerScope === 'other'
          ? otherPageCandidates || []
          : (state.pageData ? state.pageData.annotations : [])
              .filter((ann) => ann.id !== state.openAnnId)
              .map((ann) => ({ urlHash: state.currentUrlHash, pageTitle: '', ann }));
  
      const candidates = baseCandidates.filter(({ ann }) => {
        if (pickerFilterTypes.length === 0) return true;
        return pickerFilterTypes.some((id) => {
          if (id === 'marker') return ann.targetType === 'range' && Boolean(ann.colorId);
          if (id === 'sticky') return Boolean(ann.note);
          if (id === 'handwriting') return noteHasHandwriting(ann.note);
          return true;
        });
      });
  
      if (pickerScope === 'other' && otherPageLoading) {
        const loading = document.createElement('div');
        loading.style.fontSize = '12px';
        loading.style.color = '#64748b';
        loading.style.padding = '10px 4px';
        loading.textContent = '他の記事を読み込み中...';
        listEl.appendChild(loading);
      } else if (candidates.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '12px';
        empty.style.color = '#64748b';
        empty.style.padding = '10px 4px';
        empty.textContent =
          pickerScope === 'other'
            ? '他の記事に該当する候補がありません。'
            : '該当するリンク先の候補がありません。';
        listEl.appendChild(empty);
      } else {
        for (const entry of candidates) {
          const { urlHash: candHash, pageTitle: candTitle, ann } = entry;
          const item = document.createElement('button');
          item.type = 'button';
          const isSelected =
            pickerSelectedAnnId === ann.id && pickerSelectedUrlHash === candHash;
          item.className = 'gn-picker-item' + (isSelected ? ' selected' : '');
          if (pickerScope === 'other' && candTitle) {
            const artTag = document.createElement('div');
            artTag.className = 'gn-picker-article-tag';
            artTag.textContent = candTitle;
            item.appendChild(artTag);
          }
  
          const metaRow = document.createElement('div');
          metaRow.className = 'gn-list-item-meta';
  
          const isMarker = ann.targetType === 'range' && Boolean(ann.colorId);
          const hasNote = Boolean(ann.note);
          const hasHw = noteHasHandwriting(ann.note);
  
          if (isMarker) {
            const col = getHighlightColor(state, ann.colorId);
            const dot = document.createElement('span');
            dot.style.width = '10px';
            dot.style.height = '10px';
            dot.style.borderRadius = '50%';
            dot.style.backgroundColor = col.hex;
            dot.style.display = 'inline-block';
            dot.style.flexShrink = '0';
            metaRow.appendChild(dot);
  
            const mPill = document.createElement('span');
            mPill.className = 'gn-type-pill marker';
            mPill.textContent = 'マーカー';
            metaRow.appendChild(mPill);
  
            if (hasNote) {
              const sPill = document.createElement('span');
              sPill.className = 'gn-type-pill sticky';
              sPill.textContent = '付箋';
              metaRow.appendChild(sPill);
            }
          } else {
            const bPill = document.createElement('span');
            bPill.className = 'gn-type-pill block';
            bPill.textContent = '付箋のみ';
            metaRow.appendChild(bPill);
          }
  
          if (hasHw) {
            const hwPill = document.createElement('span');
            hwPill.className = 'gn-type-pill hw';
            hwPill.textContent = '手書き';
            metaRow.appendChild(hwPill);
          }
          item.appendChild(metaRow);
  
          const quote = document.createElement('div');
          quote.className = 'gn-list-item-quote';
          if (ann.targetType === 'range' && ann.anchor && ann.anchor.exact) {
            quote.textContent = ann.anchor.exact;
          } else if (ann.targetType === 'block' && ann.anchor) {
            const prefix = ann.anchor.headingText ? '§ ' + ann.anchor.headingText + ' / ' : '';
            quote.textContent = prefix + (ann.anchor.headText || '（段落）');
          } else {
            quote.textContent = '（注釈）';
          }
          item.appendChild(quote);
  
          if (ann.note && ann.note.text && ann.note.text.body) {
            const notePreview = document.createElement('div');
            notePreview.className = 'gn-list-item-body';
            notePreview.textContent = stripInlineStyleSyntax(ann.note.text.body);
            item.appendChild(notePreview);
          }
  
          item.addEventListener('click', () => {
            pickerSelectedAnnId = ann.id;
            pickerSelectedUrlHash = candHash;
            if (!labelInput.value.trim()) {
              const autoLabel = getAnnotationShortTitle(ann);
              labelInput.value = autoLabel;
              inlinePanel._draftLabel = autoLabel;
            }
            renderNoteLinkPickerPanel();
          });
          listEl.appendChild(item);
        }
      }
      body.appendChild(listEl);
      inlinePanel.appendChild(body);
  
      const actions = document.createElement('div');
      actions.className = 'gn-panel-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'gn-chip-btn';
      cancelBtn.textContent = 'キャンセル';
      cancelBtn.addEventListener('click', closeInlinePanel);
      actions.appendChild(cancelBtn);
  
      const insertBtn = document.createElement('button');
      insertBtn.type = 'button';
      insertBtn.className = 'gn-chip-btn active';
      insertBtn.textContent = '挿入';
      insertBtn.disabled = !pickerSelectedAnnId;
      insertBtn.style.opacity = pickerSelectedAnnId ? '1' : '0.45';
      insertBtn.addEventListener('click', () => {
        if (!pickerSelectedAnnId) return;
        const isOther =
          pickerSelectedUrlHash && pickerSelectedUrlHash !== state.currentUrlHash;
        const targetEntry = isOther
          ? (otherPageCandidates || []).find(
              (c) => c.urlHash === pickerSelectedUrlHash && c.ann.id === pickerSelectedAnnId
            )
          : null;
        const target = isOther
          ? targetEntry && targetEntry.ann
          : state.pageData.annotations.find((a) => a.id === pickerSelectedAnnId);
        if (!target) {
          showToast('選択したメモが見つかりません');
          return;
        }
        const disp =
          (inlinePanel._draftLabel || labelInput.value || '').trim() ||
          getAnnotationShortTitle(target);
        const tokenTarget = isOther ? pickerSelectedUrlHash + '/' + target.id : target.id;
        insertSnippetAtSavedSelection('[[note:' + tokenTarget + '|' + disp + ']]');
      });
      actions.appendChild(insertBtn);
      inlinePanel.appendChild(actions);
  
      inlinePanel.classList.add('open');
    }
  
    // --- ステップ2：カラープリセット一覧パネル ---
    function renderColorPresetsPanel() {
      const quick = getQuickColors();
      const presets = getColorPresets();
      const activeHex = normalizeHexColor(quick[activeColorSlot], '#1F2937');
      renderColorPresetsOverlay({
        panelEl: inlinePanel,
        title: '文字のカラー',
        activeHex,
        presets,
        onSelect: async (norm) => {
          const nextQuick = [...getQuickColors()];
          nextQuick[activeColorSlot] = norm;
          state.meta.settings.textQuickColors = nextQuick;
          state.meta = await saveMeta(state.meta);
          await applyTextStylePatch({ c: norm }, true);
          closeInlinePanel();
        },
        onOpenCustom: () => {
          activePanelMode = 'color-custom';
          renderColorCustomPanel();
        },
        onClose: closeInlinePanel
      });
    }
  
    // --- ステップ3：カスタムカラー（2Dグリッド・HEX・カラーホイール） ---
    function renderColorCustomPanel() {
      const quick = getQuickColors();
      const initialHex = normalizeHexColor(quick[activeColorSlot], '#1F2937');
      renderColorCustomOverlay({
        panelEl: inlinePanel,
        initialHex,
        onPickColor: async (nextHex) => {
          const nextQuick = [...getQuickColors()];
          nextQuick[activeColorSlot] = nextHex;
          state.meta.settings.textQuickColors = nextQuick;
          state.meta = await saveMeta(state.meta);
          await applyTextStylePatch({ c: nextHex }, true);
        },
        onAddPreset: async (hex) => {
          const nextPresets = [...getColorPresets()];
          if (!nextPresets.includes(hex)) {
            nextPresets.push(hex);
            state.meta.settings.textColorPresets = nextPresets;
            state.meta = await saveMeta(state.meta);
            showToast('プリセットに追加しました');
          } else {
            showToast('すでにプリセットに登録されています');
          }
          activePanelMode = 'color-presets';
          renderColorPresetsPanel();
        },
        onDeleteColor: async (hex) => {
          const currentPresets = [...getColorPresets()];
          const idx = currentPresets.indexOf(hex);
          if (idx >= 0 && currentPresets.length > 1) {
            currentPresets.splice(idx, 1);
            state.meta.settings.textColorPresets = currentPresets;
            showToast('プリセットから削除しました');
          }
          const fallbackHex = DEFAULT_TEXT_QUICK_COLORS[activeColorSlot] || '#1F2937';
          const nextQuick = [...getQuickColors()];
          nextQuick[activeColorSlot] = fallbackHex;
          state.meta.settings.textQuickColors = nextQuick;
          state.meta = await saveMeta(state.meta);
          await applyTextStylePatch({ c: fallbackHex }, true);
          activePanelMode = 'color-presets';
          renderColorPresetsPanel();
        },
        onBack: () => {
          activePanelMode = 'color-presets';
          renderColorPresetsPanel();
        },
        onDone: closeInlinePanel
      });
    }
  
    function openInlinePanel(mode) {
      captureTextareaSelection();
      textEdit.blur();
      activePanelMode = mode;
      inlinePanel._draftLabel = undefined;
      if (mode === 'url') {
        renderUrlInsertPanel();
      } else if (mode === 'note') {
        pickerFilterTypes = [];
        pickerScope = 'current';
        pickerSelectedAnnId = null;
        pickerSelectedUrlHash = null;
        otherPageCandidates = null;
        otherPageLoading = false;
        renderNoteLinkPickerPanel();
      } else if (mode === 'color-presets') {
        renderColorPresetsPanel();
      } else if (mode === 'color-custom') {
        renderColorCustomPanel();
      }
      const ann = getOpenAnnotation(state);
      if (ann && ann.note) renderTextToolbar(ann);
    }
  
    function stopTextEditForDeletion() {
      clearTimeout(textSaveTimer);
      textSaveTimer = null;
      closeInlinePanel();
      if (state.isTextEditing) {
        textEdit.blur();
        state.isTextEditing = false;
      }
    }
  
    function setDeleteBarOpen(open) {
      isDeleteBarOpen = Boolean(open);
      if (isDeleteBarOpen) {
        cardMenu.classList.remove('open');
      }
      deleteHeaderBtn.classList.toggle('active', isDeleteBarOpen);
      deleteBar.classList.toggle('open', isDeleteBarOpen);
    }
  
    function hideCardImmediate() {
      closeInlinePanel();
      hwController.closeColorPanel();
      isDeleteBarOpen = false;
      deleteHeaderBtn.classList.remove('active');
      deleteBar.classList.remove('open');
      state.openAnnId = null;
      state.overlapIds = [];
      cardMenu.classList.remove('open');
      card.classList.remove('open');
    }
  
    function applyPaperStyle(ann) {
      const paper = getPaperColor(state, ann.note.paperColorId);
      const tpl = ann.note.template || 'grid';
      card.style.backgroundColor = paper.bgHex;
      paperBody.style.backgroundColor = paper.bgHex;
      const line = paper.lineHex;
  
      if (ann.targetType === 'range' && ann.colorId) {
        const hlCol = getHighlightColor(state, ann.colorId);
        card.classList.remove('no-hl-band');
        card.style.borderTopColor = hlCol.hex;
      } else {
        card.classList.add('no-hl-band');
        card.style.borderTopColor = '';
      }
  
      if (tpl === 'plain') {
        paperBody.style.backgroundImage = 'none';
        paperBody.style.backgroundSize = 'auto';
      } else if (tpl === 'grid') {
        paperBody.style.backgroundImage =
          'linear-gradient(to right, ' +
          line +
          ' 1px, transparent 1px), ' +
          'linear-gradient(to bottom, ' +
          line +
          ' 1px, transparent 1px)';
        paperBody.style.backgroundSize = '24px 24px';
      } else if (tpl === 'dot') {
        paperBody.style.backgroundImage = 'radial-gradient(' + line + ' 1.4px, transparent 1.4px)';
        paperBody.style.backgroundSize = '20px 20px';
      } else if (tpl === 'ruled') {
        paperBody.style.backgroundImage =
          'linear-gradient(to bottom, transparent 27px, ' + line + ' 28px)';
        paperBody.style.backgroundSize = '100% 28px';
      }
    }
  
    function appendLinksAndPlainText(parentEl, textChunk) {
      const tokenRegex = /(\[\[note:([^|\]]+)\|([^\]]+)\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
      let lastIndex = 0;
      let match = tokenRegex.exec(textChunk);
  
      while (match !== null) {
        if (match.index > lastIndex) {
          parentEl.appendChild(document.createTextNode(textChunk.slice(lastIndex, match.index)));
        }
        if (match[2] && match[3]) {
          const parsed = parseNoteLinkTarget(match[2]);
          const label = match[3];
          const isCrossPage = Boolean(parsed.urlHash && parsed.urlHash !== state.currentUrlHash);
          const crossExists =
            isCrossPage &&
            Boolean(state.meta && state.meta.pages && state.meta.pages[parsed.urlHash]);
          const localExists =
            !isCrossPage &&
            Boolean(state.pageData && state.pageData.annotations.some((a) => a.id === parsed.annId));
  
          const a = document.createElement('a');
          a.className =
            'gn-int-link' + ((isCrossPage ? !crossExists : !localExists) ? ' broken' : '');
          a.textContent = (isCrossPage ? '⇄ ' : '↗ ') + label;
          a.addEventListener('click', (e) => {
            e.preventDefault();
            if (isCrossPage) {
              if (onCrossPageJump) {
                onCrossPageJump(parsed.urlHash, parsed.annId);
              }
              return;
            }
            if (!state.pageData.annotations.some((item) => item.id === parsed.annId)) {
              showToast('リンク先のメモは削除されています');
              return;
            }
            onJumpToAnnotation(parsed.annId);
          });
          parentEl.appendChild(a);
        } else if (match[4] && match[5]) {
          const a = document.createElement('a');
          a.className = 'gn-ext-link';
          a.textContent = match[4];
          a.href = match[5];
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          parentEl.appendChild(a);
        }
        lastIndex = tokenRegex.lastIndex;
        match = tokenRegex.exec(textChunk);
      }
  
      if (lastIndex < textChunk.length) {
        parentEl.appendChild(document.createTextNode(textChunk.slice(lastIndex)));
      }
    }
  
    // 安全なDOM生成による閲覧レンダリング（innerHTML不使用・インライン装飾＆リンク対応）
    function renderSafeMarkdownText(ann) {
      const bodyText = (ann && ann.note && ann.note.text && ann.note.text.body) || '';
      const baseStyle = getNoteTextStyle(ann);
      textView.style.fontSize = getTextSizePx(baseStyle.fontSize) + 'px';
      textView.style.fontFamily = getTextFontCss(baseStyle.fontFamily);
      textView.style.color = baseStyle.color;
      textView.textContent = '';
  
      if (!bodyText || bodyText.trim().length === 0) {
        const ph = document.createElement('span');
        ph.className = 'gn-placeholder';
        ph.textContent = '右下の「編集」ボタンからメモやリンクを入力できます';
        textView.appendChild(ph);
        return;
      }
  
      const styleRegex = /\{style:([a-zA-Z0-9#,=_-]+)\|([^{}]+)\}/g;
      let lastIndex = 0;
      let match = styleRegex.exec(bodyText);
  
      while (match !== null) {
        if (match.index > lastIndex) {
          appendLinksAndPlainText(textView, bodyText.slice(lastIndex, match.index));
        }
        const attrs = parseInlineStyleAttrs(match[1]);
        const span = document.createElement('span');
        if (attrs.c) span.style.color = attrs.c;
        if (attrs.s) span.style.fontSize = getTextSizePx(attrs.s) + 'px';
        if (attrs.f) span.style.fontFamily = getTextFontCss(attrs.f);
        appendLinksAndPlainText(span, match[2]);
        textView.appendChild(span);
  
        lastIndex = styleRegex.lastIndex;
        match = styleRegex.exec(bodyText);
      }
  
      if (lastIndex < bodyText.length) {
        appendLinksAndPlainText(textView, bodyText.slice(lastIndex));
      }
    }
  
    // ヘッダー直下のインライン削除確認バー描画
    function renderDeleteBar(ann) {
      deleteBar.textContent = '';
      const isRangeWithMarker = ann.targetType === 'range' && Boolean(ann.colorId);
  
      if (isRangeWithMarker) {
        const delNoteOnlyBtn = document.createElement('button');
        delNoteOnlyBtn.className = 'gn-del-bar-btn warn';
        delNoteOnlyBtn.textContent = '付箋だけ削除（マーカー残す）';
        delNoteOnlyBtn.addEventListener('click', async () => {
          stopTextEditForDeletion();
          ann.note = null;
          ann.updatedAt = new Date().toISOString();
          await onSave();
          onHighlightsDirty();
          onBottomBarDirty();
          if (state.isListOpen) onListDirty();
          hideCardImmediate();
          showToast('付箋だけを削除しました（マーカーは保持）');
        });
        deleteBar.appendChild(delNoteOnlyBtn);
  
        const delAllBtn = document.createElement('button');
        delAllBtn.className = 'gn-del-bar-btn danger';
        delAllBtn.textContent = 'マーカーごと削除';
        delAllBtn.addEventListener('click', async () => {
          stopTextEditForDeletion();
          const targetId = ann.id;
          state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== targetId);
          await onSave();
          state.overlapIds = state.overlapIds.filter((id) => id !== targetId);
          onHighlightsDirty();
          onBottomBarDirty();
          if (state.isListOpen) onListDirty();
  
          const nextStickyId = state.overlapIds.find((id) => {
            const found = state.pageData.annotations.find((a) => a.id === id);
            return found && found.note;
          });
          if (nextStickyId) {
            openCardForAnnotation(nextStickyId, state.overlapIds);
            showToast('選択レイヤーを削除しました（下の層は保持）');
          } else {
            hideCardImmediate();
            showToast('マーカーごと削除しました');
          }
        });
        deleteBar.appendChild(delAllBtn);
      } else {
        const delBlockBtn = document.createElement('button');
        delBlockBtn.className = 'gn-del-bar-btn danger';
        delBlockBtn.textContent = '付箋を削除';
        delBlockBtn.addEventListener('click', async () => {
          stopTextEditForDeletion();
          const targetId = ann.id;
          state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== targetId);
          await onSave();
          onHighlightsDirty();
          onBottomBarDirty();
          if (state.isListOpen) onListDirty();
          hideCardImmediate();
          showToast('付箋を削除しました');
        });
        deleteBar.appendChild(delBlockBtn);
      }
  
      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'gn-del-bar-btn';
      cancelBtn.textContent = 'キャンセル';
      cancelBtn.addEventListener('click', () => {
        setDeleteBarOpen(false);
      });
      deleteBar.appendChild(cancelBtn);
  
      deleteHeaderBtn.classList.toggle('active', isDeleteBarOpen);
      deleteBar.classList.toggle('open', isDeleteBarOpen);
    }
  
    function renderCardMenu(ann) {
      cardMenu.textContent = '';
  
      if (ann.targetType === 'range' && ann.colorId) {
        const rowHl = document.createElement('div');
        rowHl.className = 'gn-menu-row';
        const lbl = document.createElement('span');
        lbl.className = 'gn-menu-label';
        lbl.textContent = '本文色';
        rowHl.appendChild(lbl);
        for (const col of state.meta.highlightPalette) {
          const b = document.createElement('button');
          b.className = 'gn-menu-color-dot' + (ann.colorId === col.id ? ' active' : '');
          b.style.backgroundColor = col.hex;
          b.title = col.label;
          b.setAttribute('aria-label', '本文色：' + col.label);
          b.addEventListener('click', async () => {
            ann.colorId = col.id;
            ann.updatedAt = new Date().toISOString();
            await onSave();
            onHighlightsDirty();
            renderCard();
          });
          rowHl.appendChild(b);
        }
        cardMenu.appendChild(rowHl);
  
        const divider = document.createElement('div');
        divider.className = 'gn-menu-divider';
        cardMenu.appendChild(divider);
      }
  
      const rowPaper = document.createElement('div');
      rowPaper.className = 'gn-menu-row gn-menu-row-paper';
      const lblP = document.createElement('span');
      lblP.className = 'gn-menu-label';
      lblP.textContent = '紙色';
      rowPaper.appendChild(lblP);
  
      const paperGrid = document.createElement('div');
      paperGrid.className = 'gn-menu-paper-grid';
      for (const p of state.meta.paperPalette) {
        const b = document.createElement('button');
        b.className = 'gn-chip-btn' + (ann.note.paperColorId === p.id ? ' active' : '');
        b.style.backgroundColor = p.bgHex;
        b.textContent = p.label;
        b.title = p.label;
        b.addEventListener('click', async () => {
          ann.note.paperColorId = p.id;
          ann.updatedAt = new Date().toISOString();
          await onSave();
          applyPaperStyle(ann);
          onBadgesDirty();
          renderCardMenu(ann);
        });
        paperGrid.appendChild(b);
      }
      rowPaper.appendChild(paperGrid);
      cardMenu.appendChild(rowPaper);
  
      const rowTpl = document.createElement('div');
      rowTpl.className = 'gn-menu-row';
      const lblT = document.createElement('span');
      lblT.className = 'gn-menu-label';
      lblT.textContent = '罫線';
      rowTpl.appendChild(lblT);
      for (const t of PAPER_TEMPLATES) {
        const b = document.createElement('button');
        b.className = 'gn-chip-btn' + (ann.note.template === t.id ? ' active' : '');
        b.textContent = t.label;
        b.addEventListener('click', async () => {
          ann.note.template = t.id;
          ann.updatedAt = new Date().toISOString();
          await onSave();
          applyPaperStyle(ann);
          renderCardMenu(ann);
        });
        rowTpl.appendChild(b);
      }
      cardMenu.appendChild(rowTpl);
  
  
    }
  
    function renderCard() {
      const ann = getOpenAnnotation(state);
      if (!ann || !ann.note) {
        card.classList.remove('open');
        return;
      }
      card.classList.add('open');
      if (typeof state.cardWidth === 'number') {
        const maxW = Math.max(280, Math.min(680, window.innerWidth - 16));
        card.style.width = Math.max(280, Math.min(maxW, state.cardWidth)) + 'px';
      }
      applyPaperStyle(ann);
  
      overlapBox.textContent = '';
      const stickyOverlaps = state.overlapIds.filter((oid) => {
        const oAnn = state.pageData.annotations.find((a) => a.id === oid);
        return oAnn && oAnn.note && oAnn.colorId;
      });
      if (stickyOverlaps.length > 1) {
        for (const oid of stickyOverlaps) {
          const oAnn = state.pageData.annotations.find((a) => a.id === oid);
          if (!oAnn) continue;
          const col = getHighlightColor(state, oAnn.colorId);
          const chip = document.createElement('button');
          chip.className = 'gn-overlap-chip' + (oid === ann.id ? ' active' : '');
          chip.style.backgroundColor = col.hex;
          chip.title = col.label;
          chip.addEventListener('click', async () => {
            await commitTextEditIfNeeded();
            openCardForAnnotation(oid, state.overlapIds);
          });
          overlapBox.appendChild(chip);
        }
      }
  
      const hasText = noteHasText(ann.note);
      const hasHw = noteHasHandwriting(ann.note);
      segTextBtn.classList.toggle('active', state.activeTab === 'text');
      segHwBtn.classList.toggle('active', state.activeTab === 'handwriting');
      segTextDot.classList.toggle('show', state.activeTab === 'handwriting' && hasText);
      segHwDot.classList.toggle('show', state.activeTab === 'text' && hasHw);
  
      textPane.classList.toggle('active', state.activeTab === 'text');
      hwPane.classList.toggle('active', state.activeTab === 'handwriting');
  
      // テキスト面
      textToolbar.classList.toggle('open', state.isTextEditing);
      textEdit.classList.toggle('open', state.isTextEditing);
      textView.style.display = state.isTextEditing ? 'none' : 'block';
      editFab.style.display = 'block';
      editFab.textContent = state.isTextEditing ? '完了' : '編集';
      editFab.classList.toggle('done', state.isTextEditing);
  
      if (state.isTextEditing) {
        textEdit.value = ann.note.text.body || '';
        applyTextareaBaseStyle(ann);
        renderTextToolbar(ann);
      } else {
        closeInlinePanel();
        renderSafeMarkdownText(ann);
      }
  
      // 手書き面
      hwController.renderHwToolbar();
      hwController.renderHwStrokes(ann);
      renderDeleteBar(ann);
      renderCardMenu(ann);
    }
  
    async function commitTextEditIfNeeded() {
      clearTimeout(textSaveTimer);
      textSaveTimer = null;
      closeInlinePanel();
      if (!state.isTextEditing) return;
      const ann = getOpenAnnotation(state);
      textEdit.blur();
      state.isTextEditing = false;
      if (ann && ann.note) {
        ann.note.text.body = textEdit.value;
        ann.note.hasContent = noteHasContent(ann.note);
        ann.updatedAt = new Date().toISOString();
        await onSave();
        onBadgesDirty();
        if (state.isListOpen) onListDirty();
      }
    }
  
    function openCardForAnnotation(annId, overlapIds, forcedTab) {
      const ann = state.pageData.annotations.find((a) => a.id === annId);
      if (!ann) return;
      if (!ann.note) {
        ann.note = createEmptyNote(state.meta, forcedTab || 'text');
      }
  
      state.openAnnId = annId;
      state.overlapIds = Array.isArray(overlapIds) && overlapIds.length > 0 ? overlapIds : [annId];
      state.isTextEditing = false;
      state.hwUndoStack = [];
      state.hwRedoStack = [];
      closeInlinePanel();
      hwController.closeColorPanel();
      setDeleteBarOpen(false);
      cardMenu.classList.remove('open');
      syncActiveColorSlotToNote(ann);
  
      if (forcedTab) {
        state.activeTab = forcedTab;
      } else {
        const hasText = noteHasText(ann.note);
        const hasHw = noteHasHandwriting(ann.note);
        if (!hasText && hasHw) {
          state.activeTab = 'handwriting';
        } else {
          state.activeTab = ann.note.lastActiveSide || 'text';
        }
      }
  
      if (state.cardPos.x === null || state.cardPos.y === null) {
        const isNarrow = window.innerWidth < 768;
        const cardW = isNarrow ? Math.min(340, window.innerWidth - 16) : 340;
        const initX = isNarrow
          ? Math.round((window.innerWidth - cardW) / 2)
          : window.innerWidth - cardW - 20;
        const initY = isNarrow ? Math.max(24, Math.round((window.innerHeight - cardW - 40) / 2)) : 72;
        state.cardPos = { x: initX, y: initY };
      }
      card.style.left = state.cardPos.x + 'px';
      card.style.top = state.cardPos.y + 'px';
      renderCard();
    }
  
    async function closeCard() {
      const closingAnn = getOpenAnnotation(state);
      await commitTextEditIfNeeded();
  
      if (closingAnn && closingAnn.targetType === 'block' && !noteHasContent(closingAnn.note)) {
        state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== closingAnn.id);
        await onSave();
        onHighlightsDirty();
        onBottomBarDirty();
        if (state.isListOpen) onListDirty();
        showToast('空の箇所指定付箋を破棄しました');
      }
  
      hideCardImmediate();
    }
  
    segTextBtn.addEventListener('click', async () => {
      if (state.activeTab === 'text') return;
      hwController.closeColorPanel();
      const ann = getOpenAnnotation(state);
      state.activeTab = 'text';
      if (ann && ann.note) {
        ann.note.lastActiveSide = 'text';
        await onSave();
      }
      renderCard();
    });
  
    segHwBtn.addEventListener('click', async () => {
      if (state.activeTab === 'handwriting') return;
      await commitTextEditIfNeeded();
      const ann = getOpenAnnotation(state);
      state.activeTab = 'handwriting';
      if (ann && ann.note) {
        ann.note.lastActiveSide = 'handwriting';
        await onSave();
      }
      renderCard();
    });
  
    deleteHeaderBtn.addEventListener('click', () => {
      setDeleteBarOpen(!isDeleteBarOpen);
    });
  
    menuBtn.addEventListener('click', () => {
      const nextOpen = !cardMenu.classList.contains('open');
      if (nextOpen) setDeleteBarOpen(false);
      cardMenu.classList.toggle('open', nextOpen);
    });
  
    closeCardBtn.addEventListener('click', () => closeCard());
  
    editFab.addEventListener('click', async () => {
      if (state.isTextEditing) {
        await commitTextEditIfNeeded();
        renderCard();
      } else {
        state.isTextEditing = true;
        renderCard();
        textEdit.focus();
      }
    });
  
    fontToggleBtn.addEventListener('pointerdown', (e) => e.preventDefault());
    fontToggleBtn.addEventListener('click', () => {
      const ann = getOpenAnnotation(state);
      if (!ann || !ann.note) return;
      const curFont = getNoteTextStyle(ann).fontFamily;
      const idx = TEXT_FONTS.findIndex((f) => f.id === curFont);
      const nextFont = TEXT_FONTS[(idx + 1) % TEXT_FONTS.length];
      applyTextStylePatch({ f: nextFont.id });
    });
  
    linkToggleBtn.addEventListener('pointerdown', (e) => e.preventDefault());
    linkToggleBtn.addEventListener('click', () => {
      if (activePanelMode === 'url' || activePanelMode === 'note') {
        closeInlinePanel();
      } else {
        openInlinePanel('url');
      }
    });
  
    async function finishTextEditing() {
      if (!state.isTextEditing) return;
      clearTimeout(textSaveTimer);
      const ann = getOpenAnnotation(state);
      if (ann && ann.note) {
        ann.note.text.body = textEdit.value;
        ann.note.hasContent = noteHasContent(ann.note);
        ann.updatedAt = new Date().toISOString();
        await onSave();
        onBadgesDirty();
        if (state.isListOpen) onListDirty();
      }
      state.isTextEditing = false;
      closeInlinePanel();
      renderCard();
    }
  
    textEdit.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        finishTextEditing();
      }
    });
  
    textEdit.addEventListener('input', () => {
      clearTimeout(textSaveTimer);
      textSaveTimer = setTimeout(async () => {
        const ann = getOpenAnnotation(state);
        if (!ann || !ann.note) return;
        ann.note.text.body = textEdit.value;
        ann.note.hasContent = noteHasContent(ann.note);
        ann.updatedAt = new Date().toISOString();
        await onSave();
        onBadgesDirty();
      }, 500);
    });
  
    return {
      openCardForAnnotation,
      closeCard,
      renderCard,
      finishTextEditing,
      hwUndo: () => hwController.hwUndo(),
      hwRedo: () => hwController.hwRedo()
    };
  }

  // --- src/list-modal.js ---
  const LIST_FILTERS = [
    { id: 'all', label: 'すべて' },
    { id: 'marker', label: 'マーカー' },
    { id: 'sticky', label: '付箋' },
    { id: 'handwriting', label: '手書き' }
  ];
  
  function normalizeSearchText(text) {
    return String(text || '').normalize('NFKC').toLowerCase();
  }
  
  function splitSearchTerms(query) {
    return normalizeSearchText(query)
      .split(/[\s\u3000]+/)
      .filter(Boolean);
  }
  
  function matchesSingleListFilter(ann, filterId) {
    if (filterId === 'marker') return ann.targetType === 'range' && Boolean(ann.colorId);
    if (filterId === 'sticky') return Boolean(ann.note);
    if (filterId === 'handwriting') return noteHasHandwriting(ann.note);
    return true;
  }
  
  function matchesListFilters(ann, filterIds) {
    if (!Array.isArray(filterIds) || filterIds.length === 0) return true;
    return filterIds.some((id) => matchesSingleListFilter(ann, id));
  }
  
  function toggleListFilter(currentIds, clickedId) {
    if (clickedId === 'all') return [];
    const next = new Set(Array.isArray(currentIds) ? currentIds : []);
    if (next.has(clickedId)) {
      next.delete(clickedId);
    } else {
      next.add(clickedId);
    }
    return Array.from(next);
  }
  
  function matchesAnnotationSearch(ann, terms) {
    if (!terms || terms.length === 0) return true;
    const noteBody = stripInlineStyleSyntax((ann && ann.note && ann.note.text && ann.note.text.body) || '');
    const anchorExact = (ann && ann.anchor && (ann.anchor.exact || ann.anchor.headText)) || '';
    const headingText = (ann && ann.anchor && ann.anchor.headingText) || '';
    const haystack = normalizeSearchText(noteBody + ' ' + anchorExact + ' ' + headingText);
    return terms.every((term) => haystack.includes(term));
  }
  
  // =========================================================
  // 記事側軽量一覧モーダル（キーワード検索 ＋ 排他4択フィルタ）
  // =========================================================
  function createListModalController({
    state,
    shadow,
    buildInfo,
    onJumpToAnnotation,
    onDeleteAnnotation
  }) {
    let confirmDeleteAnnId = null;
    const listModal = document.createElement('div');
    listModal.className = 'gn-list-modal';
    shadow.appendChild(listModal);
  
    // 入力フォーカス・IME変換を維持するため、骨格DOMは再利用して一覧・件数のみ差し替える
    const head = document.createElement('div');
    head.className = 'gn-list-head';
  
    const titleWrap = document.createElement('div');
    titleWrap.className = 'gn-list-head-title';
  
    const titleSpan = document.createElement('span');
    titleWrap.appendChild(titleSpan);
  
    const buildMeta = document.createElement('span');
    buildMeta.className = 'gn-build-meta';
    buildMeta.textContent = 'v' + buildInfo.version + ' · ' + buildInfo.buildTime;
    titleWrap.appendChild(buildMeta);
  
    head.appendChild(titleWrap);
  
    const headActions = document.createElement('div');
    headActions.className = 'gn-list-head-actions';
  
    const managerLink = document.createElement('a');
    managerLink.className = 'gn-manager-link';
    managerLink.href = 'https://itigopafhe.github.io/site-highlighter/manager.html';
    managerLink.target = '_blank';
    managerLink.rel = 'noopener noreferrer';
    managerLink.textContent = '管理サイトを開く';
    headActions.appendChild(managerLink);
  
    const closeBtn = document.createElement('button');
    closeBtn.className = 'gn-icon-btn';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', '閉じる');
    closeBtn.addEventListener('click', () => {
      state.isListOpen = false;
      listModal.classList.remove('open');
    });
    headActions.appendChild(closeBtn);
  
    head.appendChild(headActions);
    listModal.appendChild(head);
  
    const controls = document.createElement('div');
    controls.className = 'gn-list-controls';
  
    // キーワード検索欄（4択フィルタ直上・16px以上でiOS自動ズーム防止）
    const searchWrap = document.createElement('div');
    searchWrap.className = 'gn-list-search-wrap';
  
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'gn-list-search-input';
    searchInput.placeholder = 'このページの注釈を検索';
    searchInput.setAttribute('aria-label', 'このページの注釈を検索');
  
    const clearSearchBtn = document.createElement('button');
    clearSearchBtn.type = 'button';
    clearSearchBtn.className = 'gn-list-search-clear';
    clearSearchBtn.textContent = '×';
    clearSearchBtn.setAttribute('aria-label', '検索語をクリア');
  
    searchInput.addEventListener('input', () => {
      state.listSearchQuery = searchInput.value;
      renderListResults();
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        searchInput.blur();
      }
    });
    clearSearchBtn.addEventListener('click', () => {
      state.listSearchQuery = '';
      searchInput.value = '';
      renderListResults();
    });
  
    searchWrap.appendChild(searchInput);
    searchWrap.appendChild(clearSearchBtn);
    controls.appendChild(searchWrap);
  
    // 4択フィルタ（1行セグメント配置・OR複数選択対応）
    const filterSeg = document.createElement('div');
    filterSeg.className = 'gn-list-filter-seg';
    const filterBtns = new Map();
  
    for (const f of LIST_FILTERS) {
      const fb = document.createElement('button');
      fb.type = 'button';
      fb.className = 'gn-list-filter-btn';
      fb.textContent = f.label;
      fb.addEventListener('click', () => {
        state.listFilterTypes = toggleListFilter(state.listFilterTypes, f.id);
        renderListResults();
      });
      filterSeg.appendChild(fb);
      filterBtns.set(f.id, fb);
    }
    controls.appendChild(filterSeg);
    listModal.appendChild(controls);
  
    const itemsWrap = document.createElement('div');
    itemsWrap.className = 'gn-list-items';
    listModal.appendChild(itemsWrap);
  
    function renderListResults() {
      if (!state.pageData) return;
  
      const query = state.listSearchQuery || '';
      const terms = splitSearchTerms(query);
      const hasQuery = terms.length > 0;
  
      if (searchInput.value !== query) {
        searchInput.value = query;
      }
      clearSearchBtn.classList.toggle('show', query.length > 0);
      buildMeta.textContent = 'v' + buildInfo.version + ' · ' + buildInfo.buildTime;
  
      const selectedFilters = Array.isArray(state.listFilterTypes) ? state.listFilterTypes : [];
      for (const [id, btn] of filterBtns.entries()) {
        const isActive = id === 'all' ? selectedFilters.length === 0 : selectedFilters.includes(id);
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      }
  
      const totalCount = state.pageData.annotations.length;
      const filtered = state.pageData.annotations.filter((ann) => {
        if (!matchesListFilters(ann, selectedFilters)) return false;
        return matchesAnnotationSearch(ann, terms);
      });
  
      titleSpan.textContent = hasQuery
        ? 'このページの注釈 (' + filtered.length + ' / ' + totalCount + ')'
        : 'このページの注釈 (' + totalCount + ')';
  
      itemsWrap.textContent = '';
  
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '12px';
        empty.style.color = '#6b7280';
        empty.style.padding = '12px';
        if (totalCount === 0) {
          empty.textContent =
            '注釈はまだありません。下のツールバーの『マーカー』や『付箋』から追加できます。';
        } else if (hasQuery) {
          empty.textContent = '一致する注釈はありません';
        } else {
          empty.textContent = '選択中のフィルタに該当する注釈はありません。';
        }
        itemsWrap.appendChild(empty);
        return;
      }
  
      for (const ann of filtered) {
        const item = document.createElement('div');
        item.className = 'gn-list-item';
        item.setAttribute('role', 'button');
        item.tabIndex = 0;
  
        const metaRow = document.createElement('div');
        metaRow.className = 'gn-list-item-meta';
  
        const isMarker = ann.targetType === 'range' && Boolean(ann.colorId);
        const hasNote = Boolean(ann.note);
        const hasHw = noteHasHandwriting(ann.note);
  
        if (isMarker) {
          const col = getHighlightColor(state, ann.colorId);
          const dot = document.createElement('span');
          dot.style.width = '10px';
          dot.style.height = '10px';
          dot.style.borderRadius = '50%';
          dot.style.backgroundColor = col.hex;
          dot.style.display = 'inline-block';
          dot.style.flexShrink = '0';
          metaRow.appendChild(dot);
  
          const markerPill = document.createElement('span');
          markerPill.className = 'gn-type-pill marker';
          markerPill.textContent = 'マーカー';
          metaRow.appendChild(markerPill);
  
          if (hasNote) {
            const stickyPill = document.createElement('span');
            stickyPill.className = 'gn-type-pill sticky';
            stickyPill.textContent = '付箋';
            metaRow.appendChild(stickyPill);
          }
        } else {
          const stickyOnlyPill = document.createElement('span');
          stickyOnlyPill.className = 'gn-type-pill block';
          stickyOnlyPill.textContent = '付箋のみ';
          metaRow.appendChild(stickyOnlyPill);
        }
  
        if (hasHw) {
          const hwPill = document.createElement('span');
          hwPill.className = 'gn-type-pill hw';
          hwPill.textContent = '手書き';
          metaRow.appendChild(hwPill);
        }
  
        if (state.unresolvedIds.has(ann.id)) {
          const warn = document.createElement('span');
          warn.className = 'gn-warn-pill';
          warn.textContent = '位置未検出';
          metaRow.appendChild(warn);
        }
  
        if (onDeleteAnnotation) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'gn-list-del-btn';
          delBtn.textContent = '削除';
          delBtn.setAttribute('aria-label', 'この注釈を削除');
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            confirmDeleteAnnId = confirmDeleteAnnId === ann.id ? null : ann.id;
            renderListResults();
          });
          metaRow.appendChild(delBtn);
        }
        item.appendChild(metaRow);
  
        const quote = document.createElement('div');
        quote.className = 'gn-list-item-quote';
        if (ann.targetType === 'range' && ann.anchor && ann.anchor.exact) {
          quote.textContent = ann.anchor.exact;
        } else if (ann.targetType === 'block' && ann.anchor) {
          const prefix = ann.anchor.headingText ? '§ ' + ann.anchor.headingText + ' / ' : '';
          quote.textContent = prefix + (ann.anchor.headText || '（段落）');
        } else {
          quote.textContent = '（注釈）';
        }
        item.appendChild(quote);
  
        if (ann.note && ann.note.text && ann.note.text.body) {
          const body = document.createElement('div');
          body.className = 'gn-list-item-body';
          body.textContent = stripInlineStyleSyntax(ann.note.text.body);
          item.appendChild(body);
        }
  
        if (confirmDeleteAnnId === ann.id && onDeleteAnnotation) {
          const confirmBar = document.createElement('div');
          confirmBar.className = 'gn-list-confirm-bar';
          confirmBar.addEventListener('click', (e) => e.stopPropagation());
  
          const msg = document.createElement('span');
          msg.textContent = '削除しますか？';
          confirmBar.appendChild(msg);
  
          const actions = document.createElement('div');
          actions.className = 'gn-list-confirm-actions';
  
          const yesBtn = document.createElement('button');
          yesBtn.type = 'button';
          yesBtn.className = 'gn-list-confirm-yes';
          yesBtn.textContent = '削除する';
          yesBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            confirmDeleteAnnId = null;
            await onDeleteAnnotation(ann.id);
          });
  
          const noBtn = document.createElement('button');
          noBtn.type = 'button';
          noBtn.className = 'gn-list-confirm-no';
          noBtn.textContent = 'キャンセル';
          noBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            confirmDeleteAnnId = null;
            renderListResults();
          });
  
          actions.appendChild(yesBtn);
          actions.appendChild(noBtn);
          confirmBar.appendChild(actions);
          item.appendChild(confirmBar);
        }
  
        item.addEventListener('click', () => {
          onJumpToAnnotation(ann.id);
        });
        item.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onJumpToAnnotation(ann.id);
          }
        });
        itemsWrap.appendChild(item);
      }
    }
  
    function renderListModal() {
      renderListResults();
    }
  
    function toggleListModal() {
      state.isListOpen = !state.isListOpen;
      listModal.classList.toggle('open', state.isListOpen);
      if (state.isListOpen) renderListResults();
    }
  
    return {
      renderListModal,
      toggleListModal
    };
  }

  // --- src/main.js ---
  // =========================================================
  // エントリポイント（v0.2：マーカー/付箋UI分離・ミニポップオーバー・箇所指定付箋）
  // =========================================================
  function bootstrap() {
    if (window.__gnStickyLoaded) return;
    window.__gnStickyLoaded = true;
  
    const buildInfo = {
      version: typeof __GN_VERSION__ !== 'undefined' ? __GN_VERSION__ : '0.2.0-dev',
      buildTime: typeof __GN_BUILD_TIME__ !== 'undefined' ? __GN_BUILD_TIME__ : 'dev'
    };
  
    // 管理用サイトではブリッジ応答モードで起動し、記事用UIはマウントしない
    startBridgeListener(buildInfo);
    if (isManagerPage()) {
      return;
    }
  
    // デモページの同梱スクリプトと拡張機能の両方が動いた際の二重表示を防止
    if (document.getElementById('gn-sticky-host')) {
      return;
    }
  
    const state = createAppState();
  
    // Shadow DOM ホスト構築
    const host = document.createElement('div');
    host.id = 'gn-sticky-host';
    document.documentElement.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
  
    const uiStyle = document.createElement('style');
    uiStyle.textContent = UI_STYLES;
    shadow.appendChild(uiStyle);
  
    const badgeLayer = document.createElement('div');
    badgeLayer.className = 'gn-badge-layer';
    shadow.appendChild(badgeLayer);
  
    const toastEl = document.createElement('div');
    toastEl.className = 'gn-toast';
    shadow.appendChild(toastEl);
  
    let toastTimer = null;
    function showToast(msg, opts) {
      toastEl.textContent = '';
      const textSpan = document.createElement('span');
      textSpan.textContent = msg;
      toastEl.appendChild(textSpan);
  
      const hasAction = Boolean(opts && opts.actionLabel && typeof opts.onAction === 'function');
      toastEl.classList.toggle('has-action', hasAction);
      if (hasAction) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gn-toast-action';
        btn.textContent = opts.actionLabel;
        btn.addEventListener('pointerdown', (e) => e.preventDefault());
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          clearTimeout(toastTimer);
          toastEl.classList.remove('show', 'has-action');
          await opts.onAction();
        });
        toastEl.appendChild(btn);
      }
  
      toastEl.classList.add('show');
      positionToast();
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.classList.remove('show', 'has-action');
      }, hasAction ? 4500 : 2200);
    }
  
    function positionToast() {
      if (!toastEl.classList.contains('show')) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const tRect = toastEl.getBoundingClientRect();
      const tw = tRect.width || 200;
      const th = tRect.height || 34;
  
      if (typeof bottomBar !== 'undefined' && state.isBarOpen) {
        const bRect = bottomBar.getBoundingClientRect();
        if (bRect.width > 0 && bRect.height > 0) {
          const rawLeft = bRect.left + bRect.width / 2 - tw / 2;
          const left = Math.round(Math.max(10, Math.min(vw - tw - 10, rawLeft)));
          const barInLowerHalf = bRect.top + bRect.height / 2 > vh / 2;
          const top = barInLowerHalf
            ? Math.round(Math.max(10, bRect.top - th - 10))
            : Math.round(Math.min(vh - th - 10, bRect.bottom + 10));
          toastEl.style.left = left + 'px';
          toastEl.style.top = top + 'px';
          toastEl.style.bottom = 'auto';
          toastEl.style.transform = 'none';
          return;
        }
      }
      toastEl.style.left = '50%';
      toastEl.style.top = 'auto';
      toastEl.style.bottom = '24px';
      toastEl.style.transform = 'translateX(-50%)';
    }
  
    // マーカー追加・削除の取り消しスタック（最大20件、ページ内セッション限定）
    const undoStack = [];
    function pushUndo(entry) {
      undoStack.push(entry);
      if (undoStack.length > 20) undoStack.shift();
    }
    async function performLastUndo() {
      if (undoStack.length === 0) return false;
      const entry = undoStack.pop();
      try {
        await entry.undo();
        await saveCurrentPage();
        if (popoverController && state.popoverOpen) popoverController.closePopover();
        highlightRenderer.renderHighlightsAndBadges();
        renderBottomBar();
        if (state.isListOpen && listController) listController.renderListModal();
        showToast(entry.label);
        return true;
      } catch {
        showToast('元に戻せませんでした');
        return false;
      }
    }
  
    // 付箋配置モードバナー
    const placeBanner = document.createElement('div');
    placeBanner.className = 'gn-place-banner';
    const placeBannerText = document.createElement('span');
    placeBannerText.textContent = '付箋を貼りたい段落をクリック / タップ';
    placeBanner.appendChild(placeBannerText);
    const placeCancelBtn = document.createElement('button');
    placeCancelBtn.className = 'gn-place-cancel';
    placeCancelBtn.textContent = 'キャンセル';
    placeCancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setStickyPlaceMode(false);
    });
    placeBanner.appendChild(placeCancelBtn);
    shadow.appendChild(placeBanner);
  
    function isEventInsideHost(e) {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      return path.includes(host);
    }
  
    function isNodeInsideHost(node) {
      if (!node) return false;
      const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      return Boolean(el && el.closest && el.closest('#gn-sticky-host'));
    }
  
    async function saveCurrentPage() {
      if (!state.pageData) return;
      await savePageAndSyncMeta(state, state.pageData);
    }
  
    let cardController = null;
    let listController = null;
    let popoverController = null;
  
    const highlightRenderer = createHighlightRenderer({
      state,
      badgeLayer,
      onOpenCard: (annId, overlapIds) => {
        if (popoverController) popoverController.closePopover();
        if (cardController) cardController.openCardForAnnotation(annId, overlapIds);
      }
    });
  
    function setStickyPlaceMode(enabled) {
      state.isStickyPlaceMode = Boolean(enabled);
      if (state.isStickyPlaceMode) {
        state.isTraceMode = false;
        if (popoverController) popoverController.closePopover();
        showToast('貼りたい段落をクリックまたはタップしてください');
      }
      fab.classList.toggle('placing', state.isStickyPlaceMode);
      fab.classList.toggle('tracing', state.isTraceMode);
      placeBanner.classList.toggle('open', state.isStickyPlaceMode);
      renderBottomBar();
    }
  
    async function handleCrossPageJump(targetUrlHash, annId) {
      const pageEntry = state.meta && state.meta.pages && state.meta.pages[targetUrlHash];
      if (!pageEntry || !pageEntry.url) {
        showToast('リンク先の記事が見つかりません');
        return;
      }
      let safeUrl = '';
      try {
        const parsed = new URL(pageEntry.url);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          safeUrl = parsed.href;
        }
      } catch {
        safeUrl = '';
      }
      if (!safeUrl) {
        showToast('リンク先のURLが無効です');
        return;
      }
      await storageSet(JUMP_KEY, {
        targetUrlHash,
        annotationId: annId,
        createdAt: Date.now()
      });
      const opened = window.open(safeUrl, '_blank', 'noopener,noreferrer');
      if (opened) {
        showToast('リンク先の記事を新しいタブで開きました');
      } else {
        showToast('ポップアップがブロックされました。リンク先の記事を手動で開いてください');
      }
    }
  
    async function jumpToAnnotationInPage(annId) {
      const ann = state.pageData && state.pageData.annotations.find((a) => a.id === annId);
      if (!ann) {
        showToast('リンク先のメモは削除されています');
        return;
      }
  
      if (ann.targetType === 'range') {
        const range = state.resolvedRanges.get(annId);
        if (range) {
          const rect = range.getBoundingClientRect();
          window.scrollTo({
            top: Math.max(0, rect.top + window.scrollY - 120),
            behavior: 'smooth'
          });
          if (!ann.note && popoverController) {
            if (cardController && state.openAnnId) {
              await cardController.closeCard();
            }
            setTimeout(() => {
              const nextRect = range.getBoundingClientRect();
              popoverController.openPopover(
                annId,
                [annId],
                nextRect.left + nextRect.width / 2,
                nextRect.top
              );
            }, 260);
            return;
          }
        } else if (!ann.note) {
          showToast('リンク先のマーカー位置が未検出です');
          return;
        } else {
          showToast('位置が未検出のため付箋のみ開きました');
        }
      } else if (ann.targetType === 'block') {
        const blockEl = state.resolvedBlocks.get(annId);
        if (blockEl) {
          const rect = blockEl.getBoundingClientRect();
          window.scrollTo({
            top: Math.max(0, rect.top + window.scrollY - 120),
            behavior: 'smooth'
          });
        } else {
          showToast('位置が未検出のため付箋のみ開きました');
        }
      }
  
      if (cardController) {
        cardController.openCardForAnnotation(annId, [annId]);
      }
    }
  
    const SVG_NS = 'http://www.w3.org/2000/svg';
    function createBarIcon(type, size = 15) {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('width', String(size));
      svg.setAttribute('height', String(size));
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      const paths = {
        highlighter: [
          'm9 11-6 6v3h9l3-3',
          'm22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4'
        ],
        trace: [
          'M3 17c3.333-3.333 5-6 5-8 0-3-1-3-2-3s-2.032 1.085-2 3c.034 2.048 1.658 4.877 2.5 6 .842 1.123 1.5 2 3.5 2 2 0 2.5-2 4-2s2 2 4 2 2-1.5 3-3'
        ],
        sticky: [
          'M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z',
          'M15 3v4a2 2 0 0 0 2 2h4'
        ],
        list: [
          'M8 6h13',
          'M8 12h13',
          'M8 18h13',
          'M3 6h.01',
          'M3 12h.01',
          'M3 18h.01'
        ],
        close: [
          'M18 6 6 18',
          'M6 6 18 18'
        ],
        grip: [
          'M9 5h.01',
          'M9 12h.01',
          'M9 19h.01',
          'M15 5h.01',
          'M15 12h.01',
          'M15 19h.01'
        ]
      }[type] || [];
      for (const d of paths) {
        const p = document.createElementNS(SVG_NS, 'path');
        p.setAttribute('d', d);
        svg.appendChild(p);
      }
      return svg;
    }
  
    // フローティング起動ボタン（モノトーン蛍光ペンSVGアイコン、上下ドラッグ退避対応）
    const fab = document.createElement('button');
    fab.className = 'gn-fab';
    fab.title = 'Site Highlighter v' + buildInfo.version;
    function updateFabAppearance() {
      fab.textContent = '';
      fab.appendChild(createBarIcon(state.isBarOpen ? 'close' : 'highlighter', 19));
      fab.classList.toggle('open', state.isBarOpen);
      fab.setAttribute('aria-label', state.isBarOpen ? 'ツールバーを閉じる' : 'Site Highlighter を開く');
    }
    const BAR_POS_KEY = 'gn_v2_bar_pos';
    let savedBarPos = null;
    let lastGripTapAt = 0;
  
    function applySavedBarPosition() {
      if (!state.isBarOpen) return;
      if (!savedBarPos || typeof savedBarPos.xRatio !== 'number' || typeof savedBarPos.yRatio !== 'number') {
        bottomBar.style.left = '';
        bottomBar.style.top = '';
        bottomBar.style.bottom = '';
        bottomBar.style.transform = '';
        return;
      }
      const rect = bottomBar.getBoundingClientRect();
      const bw = rect.width || 360;
      const bh = rect.height || 44;
      const margin = 8;
      const availW = Math.max(0, window.innerWidth - bw - margin * 2);
      const availH = Math.max(0, window.innerHeight - bh - margin * 2);
      const left = Math.round(margin + Math.max(0, Math.min(1, savedBarPos.xRatio)) * availW);
      const top = Math.round(margin + Math.max(0, Math.min(1, savedBarPos.yRatio)) * availH);
      bottomBar.style.left = left + 'px';
      bottomBar.style.top = top + 'px';
      bottomBar.style.bottom = 'auto';
      bottomBar.style.transform = 'none';
    }
  
    function setBarOpen(open) {
      state.isBarOpen = !!open;
      bottomBar.classList.toggle('open', state.isBarOpen);
      if (state.isBarOpen) {
        applySavedBarPosition();
      }
      updateFabAppearance();
      positionToast();
    }
  
    window.addEventListener('resize', () => {
      if (state.isBarOpen) {
        applySavedBarPosition();
      }
      positionToast();
    });
    updateFabAppearance();
    shadow.appendChild(fab);
  
    let fabDragStartY = 0;
    let fabStartTop = 0;
    let fabMoved = false;
    fab.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      fab.setPointerCapture(e.pointerId);
      fabDragStartY = e.clientY;
      fabStartTop = fab.getBoundingClientRect().top;
      fabMoved = false;
    });
    fab.addEventListener('pointermove', (e) => {
      if (!fab.hasPointerCapture(e.pointerId)) return;
      const dy = e.clientY - fabDragStartY;
      if (Math.abs(dy) > 6) {
        fabMoved = true;
        const nextTop = Math.max(12, Math.min(window.innerHeight - 60, fabStartTop + dy));
        fab.style.top = nextTop + 'px';
      }
    });
    fab.addEventListener('pointerup', (e) => {
      if (fab.hasPointerCapture(e.pointerId)) {
        fab.releasePointerCapture(e.pointerId);
      }
      if (!fabMoved) {
        setBarOpen(!state.isBarOpen);
      }
    });
  
    // 画面下部バー（マーカー / 付箋 / 一覧 の3区画）
    const bottomBar = document.createElement('div');
    bottomBar.className = 'gn-bottom-bar';
    shadow.appendChild(bottomBar);
  
    // selectionchange で有効な Range を複製退避（空選択イベントは無視）
    document.addEventListener('selectionchange', () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
      const text = sel.toString();
      if (!text || text.trim().length === 0) return;
      const range = sel.getRangeAt(0);
      if (isNodeInsideHost(range.startContainer) || isNodeInsideHost(range.endContainer)) return;
      try {
        state.cachedSelectionRange = range.cloneRange();
        state.cachedSelectionAt = Date.now();
      } catch {
        // ignore clone errors
      }
    });
  
    function resolveSelectionRange() {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed && sel.toString().trim().length > 0) {
        const liveRange = sel.getRangeAt(0);
        if (!isNodeInsideHost(liveRange.startContainer) && !isNodeInsideHost(liveRange.endContainer)) {
          return { range: liveRange.cloneRange(), sel };
        }
      }
      if (
        state.cachedSelectionRange &&
        Date.now() - state.cachedSelectionAt <= SELECTION_CACHE_TTL_MS
      ) {
        try {
          if (state.cachedSelectionRange.toString().trim().length > 0) {
            return { range: state.cachedSelectionRange.cloneRange(), sel };
          }
        } catch {
          // stale range
        }
      }
      return { range: null, sel };
    }
  
    function clearSelectionCache() {
      state.cachedSelectionRange = null;
      state.cachedSelectionAt = 0;
    }
  
    function makeBarSep() {
      const sep = document.createElement('span');
      sep.className = 'gn-bar-sep';
      sep.setAttribute('aria-hidden', 'true');
      return sep;
    }
  
    function renderBottomBar() {
      bottomBar.textContent = '';
  
      // --- ドラッグハンドル（自由に位置移動・ダブルタップでリセット） ---
      const gripBtn = document.createElement('button');
      gripBtn.type = 'button';
      gripBtn.className = 'gn-bar-grip';
      gripBtn.title = 'ドラッグで位置を移動（ダブルタップで中央下へ戻す）';
      gripBtn.setAttribute('aria-label', 'ツールバーの位置を移動');
      gripBtn.appendChild(createBarIcon('grip', 15));
  
      let barDragStartX = 0;
      let barDragStartY = 0;
      let barStartLeft = 0;
      let barStartTop = 0;
      let barMoved = false;
  
      gripBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        gripBtn.setPointerCapture(e.pointerId);
        const rect = bottomBar.getBoundingClientRect();
        barDragStartX = e.clientX;
        barDragStartY = e.clientY;
        barStartLeft = rect.left;
        barStartTop = rect.top;
        barMoved = false;
        bottomBar.classList.add('dragging');
      });
      gripBtn.addEventListener('pointermove', (e) => {
        if (!gripBtn.hasPointerCapture(e.pointerId)) return;
        const dx = e.clientX - barDragStartX;
        const dy = e.clientY - barDragStartY;
        if (!barMoved && Math.hypot(dx, dy) > 4) {
          barMoved = true;
        }
        if (barMoved) {
          const rect = bottomBar.getBoundingClientRect();
          const margin = 8;
          const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
          const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
          const nextLeft = Math.round(Math.max(margin, Math.min(maxLeft, barStartLeft + dx)));
          const nextTop = Math.round(Math.max(margin, Math.min(maxTop, barStartTop + dy)));
          bottomBar.style.left = nextLeft + 'px';
          bottomBar.style.top = nextTop + 'px';
          bottomBar.style.bottom = 'auto';
          bottomBar.style.transform = 'none';
          positionToast();
        }
      });
      gripBtn.addEventListener('pointerup', async (e) => {
        if (gripBtn.hasPointerCapture(e.pointerId)) {
          gripBtn.releasePointerCapture(e.pointerId);
        }
        bottomBar.classList.remove('dragging');
        if (barMoved) {
          const rect = bottomBar.getBoundingClientRect();
          const margin = 8;
          const availW = Math.max(1, window.innerWidth - rect.width - margin * 2);
          const availH = Math.max(1, window.innerHeight - rect.height - margin * 2);
          savedBarPos = {
            xRatio: Math.max(0, Math.min(1, (rect.left - margin) / availW)),
            yRatio: Math.max(0, Math.min(1, (rect.top - margin) / availH))
          };
          await storageSet(BAR_POS_KEY, savedBarPos);
          positionToast();
        } else {
          const now = Date.now();
          if (now - lastGripTapAt < 350) {
            lastGripTapAt = 0;
            savedBarPos = null;
            await storageSet(BAR_POS_KEY, null);
            applySavedBarPosition();
            showToast('バーの位置を中央下へ戻しました');
          } else {
            lastGripTapAt = now;
          }
        }
      });
      gripBtn.addEventListener('pointercancel', () => {
        bottomBar.classList.remove('dragging');
      });
  
      bottomBar.appendChild(gripBtn);
  
      // --- グループ1：マーカー色 ---
      const colorGroup = document.createElement('div');
      colorGroup.className = 'gn-bar-group';
      for (const col of state.meta.highlightPalette) {
        const dot = document.createElement('button');
        dot.className = 'gn-color-dot' + (state.activeColorId === col.id ? ' active' : '');
        dot.style.backgroundColor = col.hex;
        dot.title = 'マーカー色：' + col.label;
        dot.setAttribute('aria-label', 'マーカー色：' + col.label);
        dot.addEventListener('pointerdown', (e) => e.preventDefault());
        dot.addEventListener('click', () => {
          state.activeColorId = col.id;
          renderBottomBar();
          highlightRenderer.renderHighlightsAndBadges();
          showToast('マーカー色：' + col.label);
        });
        colorGroup.appendChild(dot);
      }
      bottomBar.appendChild(colorGroup);
      bottomBar.appendChild(makeBarSep());
  
      // --- グループ2：なぞる / マーク / 付箋 ---
      const actionGroup = document.createElement('div');
      actionGroup.className = 'gn-bar-group';
  
      const traceBtn = document.createElement('button');
      traceBtn.className = 'gn-bar-btn' + (state.isTraceMode ? ' active' : '');
      traceBtn.title = '指やペンでなぞってマーカーを引く';
      traceBtn.appendChild(createBarIcon('trace', 15));
      const traceLbl = document.createElement('span');
      traceLbl.textContent = state.isTraceMode ? 'なぞり中' : 'なぞる';
      traceBtn.appendChild(traceLbl);
      traceBtn.addEventListener('pointerdown', (e) => e.preventDefault());
      traceBtn.addEventListener('click', () => {
        state.isTraceMode = !state.isTraceMode;
        if (state.isTraceMode && state.isStickyPlaceMode) {
          setStickyPlaceMode(false);
        }
        fab.classList.toggle('tracing', state.isTraceMode);
        renderBottomBar();
        showToast(state.isTraceMode ? 'なぞりモード ON' : 'なぞりモード OFF');
      });
      actionGroup.appendChild(traceBtn);
  
      const selBtn = document.createElement('button');
      selBtn.className = 'gn-bar-btn';
      selBtn.title = '選択中の文章をマーク (Alt + M)';
      selBtn.appendChild(createBarIcon('highlighter', 15));
      const selLbl = document.createElement('span');
      selLbl.textContent = 'マーク';
      selBtn.appendChild(selLbl);
      selBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
      });
      selBtn.addEventListener('click', async () => {
        const { range, sel } = resolveSelectionRange();
        if (!range) {
          showToast('先に本文の文字を選択してください');
          return;
        }
        await createHighlightAnnotation(range);
        clearSelectionCache();
        if (sel) sel.removeAllRanges();
      });
      actionGroup.appendChild(selBtn);
  
      const stickyBtn = document.createElement('button');
      stickyBtn.className = 'gn-bar-btn' + (state.isStickyPlaceMode ? ' placing' : '');
      stickyBtn.title = '段落を選んで付箋を貼る';
      stickyBtn.appendChild(createBarIcon('sticky', 15));
      const stickyLbl = document.createElement('span');
      stickyLbl.textContent = state.isStickyPlaceMode ? '配置中' : '付箋';
      stickyBtn.appendChild(stickyLbl);
      stickyBtn.addEventListener('pointerdown', (e) => e.preventDefault());
      stickyBtn.addEventListener('click', () => {
        setStickyPlaceMode(!state.isStickyPlaceMode);
      });
      actionGroup.appendChild(stickyBtn);
  
      bottomBar.appendChild(actionGroup);
      bottomBar.appendChild(makeBarSep());
  
      // --- グループ3：一覧（リストアイコン＋件数バッジ）＆ 閉じる ---
      const utilGroup = document.createElement('div');
      utilGroup.className = 'gn-bar-group';
  
      const listBtn = document.createElement('button');
      listBtn.className = 'gn-bar-btn';
      listBtn.title = 'このページのメモ一覧';
      listBtn.setAttribute('aria-label', 'このページのメモ一覧');
      listBtn.appendChild(createBarIcon('list', 15));
      const countBadge = document.createElement('span');
      countBadge.className = 'gn-bar-count';
      countBadge.textContent = String(state.pageData ? state.pageData.annotations.length : 0);
      listBtn.appendChild(countBadge);
      listBtn.addEventListener('pointerdown', (e) => e.preventDefault());
      listBtn.addEventListener('click', () => {
        if (popoverController) popoverController.closePopover();
        if (listController) listController.toggleListModal();
      });
      utilGroup.appendChild(listBtn);
  
      const closeBtn = document.createElement('button');
      closeBtn.className = 'gn-bar-btn gn-bar-close';
      closeBtn.title = 'ツールバーを閉じる';
      closeBtn.setAttribute('aria-label', 'ツールバーを閉じる');
      closeBtn.appendChild(createBarIcon('close', 14));
      closeBtn.addEventListener('pointerdown', (e) => e.preventDefault());
      closeBtn.addEventListener('click', () => {
        setBarOpen(false);
      });
      utilGroup.appendChild(closeBtn);
  
      bottomBar.appendChild(utilGroup);
    }
  
    // マーカー単体作成（note: null）
    async function createHighlightAnnotation(range) {
      const anchor = createAnchorFromRange(range);
      if (!anchor) return null;
      const now = new Date().toISOString();
      const ann = {
        id: genId('ann'),
        targetType: 'range',
        colorId: state.activeColorId,
        createdAt: now,
        updatedAt: now,
        anchor,
        note: null
      };
      state.pageData.annotations.push(ann);
      await saveCurrentPage();
      highlightRenderer.renderHighlightsAndBadges();
      renderBottomBar();
      if (state.isListOpen && listController) listController.renderListModal();
      const createdId = ann.id;
      pushUndo({
        label: '直前のマーカーを取り消しました',
        undo: async () => {
          state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== createdId);
          if (state.openAnnId === createdId && cardController) {
            await cardController.closeCard();
          }
        }
      });
      showToast('マーカーを追加しました', {
        actionLabel: '元に戻す',
        onAction: performLastUndo
      });
      return ann;
    }
  
    // 箇所指定付箋の作成（targetType: "block", colorId: null, note あり）
    async function createBlockSticky(blockEl) {
      const anchor = createBlockAnchor(blockEl);
      if (!anchor) return;
      const now = new Date().toISOString();
      const ann = {
        id: genId('ann'),
        targetType: 'block',
        colorId: null,
        createdAt: now,
        updatedAt: now,
        anchor,
        note: createEmptyNote(state.meta, 'text')
      };
      state.pageData.annotations.push(ann);
      await saveCurrentPage();
      setStickyPlaceMode(false);
      highlightRenderer.renderHighlightsAndBadges();
      renderBottomBar();
      if (state.isListOpen && listController) listController.renderListModal();
      if (cardController) cardController.openCardForAnnotation(ann.id, [ann.id], 'text');
      showToast('付箋を貼りました');
    }
  
    // カード・ポップオーバー・一覧コントローラ初期化
    cardController = createCardController({
      state,
      shadow,
      onSave: saveCurrentPage,
      onHighlightsDirty: () => highlightRenderer.renderHighlightsAndBadges(),
      onBadgesDirty: () => highlightRenderer.renderStickyBadges(),
      onBottomBarDirty: () => renderBottomBar(),
      onListDirty: () => {
        if (listController) listController.renderListModal();
      },
      onJumpToAnnotation: jumpToAnnotationInPage,
      onCrossPageJump: handleCrossPageJump,
      showToast
    });
  
    popoverController = createPopoverController({
      state,
      shadow,
      onChangeColor: async (annId, colorId) => {
        const ann = state.pageData.annotations.find((a) => a.id === annId);
        if (!ann) return;
        ann.colorId = colorId;
        ann.updatedAt = new Date().toISOString();
        await saveCurrentPage();
        highlightRenderer.renderHighlightsAndBadges();
        if (state.openAnnId === annId) cardController.renderCard();
        if (state.isListOpen && listController) listController.renderListModal();
      },
      onOpenOrCreateSticky: async (annId, overlapIds) => {
        const ann = state.pageData.annotations.find((a) => a.id === annId);
        if (!ann) return;
        if (!ann.note) {
          ann.note = createEmptyNote(state.meta, 'text');
          ann.updatedAt = new Date().toISOString();
          await saveCurrentPage();
          highlightRenderer.renderStickyBadges();
          if (state.isListOpen && listController) listController.renderListModal();
        }
        cardController.openCardForAnnotation(annId, overlapIds);
      },
      onDeleteMarkerOnly: async (annId) => {
        const ann = state.pageData.annotations.find((a) => a.id === annId);
        if (!ann) return;
        const prevSnapshot = JSON.parse(JSON.stringify(ann));
        const range = state.resolvedRanges.get(annId);
        const blockEl = range ? findClosestBlockElement(range.startContainer) : null;
        ann.targetType = 'block';
        ann.colorId = null;
        ann.anchor = blockEl
          ? createBlockAnchor(blockEl)
          : {
              blockTag: 'p',
              headText: (ann.anchor && ann.anchor.exact ? ann.anchor.exact : '').slice(0, 48),
              tailText: (ann.anchor && ann.anchor.exact ? ann.anchor.exact : '').slice(-24),
              textOffset: (ann.anchor && ann.anchor.textOffset) || 0,
              headingText: ''
            };
        ann.updatedAt = new Date().toISOString();
        await saveCurrentPage();
        popoverController.closePopover();
        highlightRenderer.renderHighlightsAndBadges();
        renderBottomBar();
        if (state.openAnnId === annId) cardController.renderCard();
        if (state.isListOpen && listController) listController.renderListModal();
        pushUndo({
          label: 'マーカー削除を取り消しました',
          undo: async () => {
            const idx = state.pageData.annotations.findIndex((a) => a.id === annId);
            if (idx >= 0) {
              state.pageData.annotations[idx] = prevSnapshot;
            } else {
              state.pageData.annotations.push(prevSnapshot);
            }
            if (state.openAnnId === annId && cardController) cardController.renderCard();
          }
        });
        showToast('マーカーのみ削除し、箇所指定付箋として残しました', {
          actionLabel: '元に戻す',
          onAction: performLastUndo
        });
      },
      onDeleteAnnotation: async (annId) => {
        const removedIdx = state.pageData.annotations.findIndex((a) => a.id === annId);
        const removedSnapshot = removedIdx >= 0 ? JSON.parse(JSON.stringify(state.pageData.annotations[removedIdx])) : null;
        state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== annId);
        await saveCurrentPage();
        if (state.openAnnId === annId) {
          await cardController.closeCard();
        }
        const remaining = state.popoverOverlapIds.filter((id) => id !== annId);
        highlightRenderer.renderHighlightsAndBadges();
        renderBottomBar();
        if (state.isListOpen && listController) listController.renderListModal();
  
        if (removedSnapshot) {
          pushUndo({
            label: '削除したマーカーを復元しました',
            undo: async () => {
              if (!state.pageData.annotations.some((a) => a.id === removedSnapshot.id)) {
                const insertAt = Math.min(Math.max(0, removedIdx), state.pageData.annotations.length);
                state.pageData.annotations.splice(insertAt, 0, removedSnapshot);
              }
            }
          });
        }
  
        if (remaining.length > 0) {
          popoverController.openPopover(
            remaining[0],
            remaining,
            state.popoverAnchorPoint.x,
            state.popoverAnchorPoint.y
          );
          showToast('選択レイヤーを削除しました（下の層は保持）', removedSnapshot ? {
            actionLabel: '元に戻す',
            onAction: performLastUndo
          } : undefined);
        } else {
          popoverController.closePopover();
          showToast('マーカーを削除しました', removedSnapshot ? {
            actionLabel: '元に戻す',
            onAction: performLastUndo
          } : undefined);
        }
      },
      onQuickMarkSelection: async (range, colorId, openSticky) => {
        if (colorId) {
          state.activeColorId = colorId;
        }
        const created = await createHighlightAnnotation(range);
        try {
          const sel = window.getSelection();
          if (sel) sel.removeAllRanges();
        } catch {}
        if (created && openSticky && cardController) {
          if (!created.note) {
            created.note = createEmptyNote(state.meta, 'text');
            await saveCurrentPage();
            highlightRenderer.renderHighlightsAndBadges();
            renderBottomBar();
          }
          cardController.openCardForAnnotation(created.id, [created.id]);
        }
      }
    });
  
    listController = createListModalController({
      state,
      shadow,
      buildInfo,
      onJumpToAnnotation: jumpToAnnotationInPage,
      onDeleteAnnotation: async (annId) => {
        const removedIdx = state.pageData.annotations.findIndex((a) => a.id === annId);
        const removedSnapshot = removedIdx >= 0 ? JSON.parse(JSON.stringify(state.pageData.annotations[removedIdx])) : null;
        state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== annId);
        await saveCurrentPage();
        if (state.openAnnId === annId && cardController) {
          await cardController.closeCard();
        }
        if (state.popoverOpen && state.popoverAnnId === annId && popoverController) {
          popoverController.closePopover();
        }
        highlightRenderer.renderHighlightsAndBadges();
        renderBottomBar();
        if (state.isListOpen && listController) listController.renderListModal();
        if (removedSnapshot) {
          pushUndo({
            label: '削除したメモを復元しました',
            undo: async () => {
              if (!state.pageData.annotations.some((a) => a.id === removedSnapshot.id)) {
                const insertAt = Math.min(Math.max(0, removedIdx), state.pageData.annotations.length);
                state.pageData.annotations.splice(insertAt, 0, removedSnapshot);
              }
            }
          });
        }
        showToast('注釈を削除しました', removedSnapshot ? {
          actionLabel: '元に戻す',
          onAction: performLastUndo
        } : undefined);
      }
    });
  
    // 付箋配置モード：キャプチャ段階でリンク遷移を抑止し、段落ブロックを取得して付箋作成
    document.addEventListener(
      'click',
      async (e) => {
        if (!state.isStickyPlaceMode) return;
        if (isEventInsideHost(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
  
        const blockEl = findClosestBlockElement(e.target);
        if (!blockEl) {
          showToast('本文の段落・見出し・箇条書きを選んでください');
          return;
        }
        await createBlockSticky(blockEl);
      },
      true
    );
  
    // ペン・指なぞりマーカー＆ハイライトタップ判定
    document.addEventListener('pointerdown', (e) => {
      if (isEventInsideHost(e)) return;
      if (state.isStickyPlaceMode) return;
  
      const isPenTrigger = e.pointerType === 'pen' && state.meta.settings.penAutoHighlight;
      if (!state.isTraceMode && !isPenTrigger) return;
  
      const caret = caretFromPoint(e.clientX, e.clientY);
      if (!caret) return;
  
      state.isTracing = true;
      state.traceStartCaret = caret;
      state.tracePreviewRange = null;
    });
  
    document.addEventListener('pointermove', (e) => {
      if (!state.isTracing || !state.traceStartCaret) return;
      const caret = caretFromPoint(e.clientX, e.clientY);
      if (!caret) return;
      const range = buildRangeBetweenCarets(state.traceStartCaret, caret);
      if (!range || range.toString().length === 0) return;
  
      state.tracePreviewRange = range;
      if (supportsCustomHighlights()) {
        const hl = new Highlight(range);
        hl.priority = 200000;
        CSS.highlights.set('gn-hl-preview', hl);
      }
    });
  
    document.addEventListener(
      'touchmove',
      (e) => {
        if (isEventInsideHost(e)) return;
        if (state.isTracing || state.isTraceMode) {
          e.preventDefault();
        }
      },
      { passive: false }
    );
  
    document.addEventListener('pointerup', async () => {
      if (!state.isTracing) return;
      state.isTracing = false;
      const finalRange = state.tracePreviewRange;
      state.traceStartCaret = null;
      state.tracePreviewRange = null;
  
      if (supportsCustomHighlights()) {
        CSS.highlights.delete('gn-hl-preview');
      }
  
      if (finalRange && finalRange.toString().trim().length > 0) {
        state.suppressNextClick = true;
        setTimeout(() => {
          state.suppressNextClick = false;
        }, 250);
        await createHighlightAnnotation(finalRange);
      }
    });
  
    // PCマウス選択時のクイックマーカーポップオーバー（タッチ/ペン時はOSメニューと競合しないよう発火しない）
    document.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (isEventInsideHost(e)) return;
      if (state.isStickyPlaceMode || state.isTracing) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) {
        return;
      }
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
        if (sel.toString().trim().length === 0) return;
        const range = sel.getRangeAt(0);
        if (isNodeInsideHost(range.commonAncestorContainer)) return;
        const rect = range.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) return;
        const anchorX = Math.round(rect.left + rect.width / 2);
        const anchorY = Math.round(rect.top);
        popoverController.openSelectionPopover(range.cloneRange(), anchorX, anchorY);
      }, 10);
    });
  
    // PC向けキーボードショートカット
    document.addEventListener('keydown', async (e) => {
      if (e.isComposing) return;
      const activeEl = document.activeElement;
      const shadowActiveEl = shadow.activeElement;
      const isEditableEl = (el) =>
        Boolean(
          el &&
            (el.tagName === 'INPUT' ||
              el.tagName === 'TEXTAREA' ||
              el.isContentEditable)
        );
      const inEditable = (activeEl !== host && isEditableEl(activeEl)) || isEditableEl(shadowActiveEl);
  
      if (e.key === 'Escape') {
        if (state.isStickyPlaceMode) {
          e.preventDefault();
          setStickyPlaceMode(false);
          return;
        }
        if (state.popoverOpen && popoverController) {
          e.preventDefault();
          popoverController.closePopover();
          return;
        }
        if (state.isListOpen && listController) {
          e.preventDefault();
          listController.toggleListModal(false);
          return;
        }
        if (state.openAnnId && cardController) {
          e.preventDefault();
          if (state.isTextEditing) {
            await cardController.finishTextEditing();
          } else {
            await cardController.closeCard();
          }
          return;
        }
      }
  
      // 手書きモード中の戻す / 進む（Cmd/Ctrl + Z, Cmd/Ctrl + Shift + Z, Ctrl + Y）
      if (!inEditable && state.openAnnId && state.activeTab === 'handwriting' && cardController) {
        const mod = e.metaKey || e.ctrlKey;
        if (mod && !e.altKey) {
          const k = e.key.toLowerCase();
          if (k === 'z' && !e.shiftKey) {
            e.preventDefault();
            cardController.hwUndo();
            return;
          }
          if ((k === 'z' && e.shiftKey) || (k === 'y' && e.ctrlKey && !e.metaKey)) {
            e.preventDefault();
            cardController.hwRedo();
            return;
          }
        }
      }
  
      // 記事閲覧中の Ctrl/Cmd + Z：入力欄以外かつ履歴があるときのみ直前のマーカー追加・削除を取り消す
      if (
        !inEditable &&
        !state.openAnnId &&
        undoStack.length > 0 &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'z'
      ) {
        e.preventDefault();
        await performLastUndo();
        return;
      }
  
      // Alt + M：選択中のテキストを即マーク
      if (!inEditable && e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'm') {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && !sel.isCollapsed && sel.toString().trim().length > 0) {
          const range = sel.getRangeAt(0);
          if (!isNodeInsideHost(range.commonAncestorContainer)) {
            e.preventDefault();
            if (popoverController) popoverController.closePopover();
            await createHighlightAnnotation(range.cloneRange());
          }
        }
      }
    });
  
    // 本文タップ時の重なりヒットテスト → ミニポップオーバー表示
    document.addEventListener('click', (e) => {
      if (state.suppressNextClick) return;
      if (state.isStickyPlaceMode) return;
      if (isEventInsideHost(e)) return;
  
      if (e.target && e.target.closest && e.target.closest('a, button, input, textarea, select')) {
        if (state.popoverOpen) popoverController.closePopover();
        return;
      }
  
      const sel = window.getSelection();
      if (sel && sel.toString().trim().length > 0) {
        if (state.popoverOpen) popoverController.closePopover();
        return;
      }
  
      const hitIds = hitTestAnnotations(state, e.clientX, e.clientY);
      if (hitIds.length === 0) {
        if (state.popoverOpen) popoverController.closePopover();
        return;
      }
  
      popoverController.openPopover(hitIds[0], hitIds, e.clientX, e.clientY);
    });
  
    // リサイズ時のみ付箋バッジ座標を再計算・スクロール時はポップオーバーを閉じる
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (state.popoverOpen && popoverController) popoverController.closePopover();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => highlightRenderer.renderStickyBadges(), 180);
    });
    window.addEventListener(
      'scroll',
      () => {
        if (state.popoverOpen && popoverController) popoverController.closePopover();
      },
      { passive: true }
    );
  
    // 初期化
    async function init() {
      state.meta = await loadMeta();
      savedBarPos = await storageGet(BAR_POS_KEY, null);
      state.activeColorId = state.meta.settings.defaultHighlightColorId || 'hl-yellow';
      state.pageData = await loadPageData(state.currentUrlHash, state.currentNormUrl);
  
      if (!supportsCustomHighlights()) {
        showToast('このブラウザはCSS Custom Highlight APIに未対応です');
      }
  
      renderBottomBar();
      highlightRenderer.renderHighlightsAndBadges();
  
      // 他ページ／管理サイトからの内部ジャンプ受け取り（60秒TTL）
      const intent = await storageGet(JUMP_KEY, null);
      if (
        intent &&
        intent.annotationId &&
        Date.now() - intent.createdAt < 60000 &&
        (!intent.targetUrlHash || intent.targetUrlHash === state.currentUrlHash)
      ) {
        const exists = state.pageData.annotations.some((a) => a.id === intent.annotationId);
        if (exists) {
          await storageSet(JUMP_KEY, null);
          jumpToAnnotationInPage(intent.annotationId);
        }
      }
    }
  
    init();
  }
  
  bootstrap();
})();
