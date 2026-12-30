// ==UserScript==
// @name         GoodNotes風 Webマーカー＆正方形付箋
// @namespace    gn-web-sticky
// @version      0.1.1
// @description  独立レイヤーハイライトと回転なし即時切替の正方形フローティング付箋 (build: 2026-12-30 20:42 JST)
// @match        https://*/*
// @match        http://*/*
// @grant        GM.getValue
// @grant        GM.setValue
// @run-at       document-idle
// ==/UserScript==
(() => {
  'use strict';

  const __GN_VERSION__ = "0.1.1";
  const __GN_BUILD_TIME__ = "2026-12-30 20:42 JST";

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
  
  const TRACKING_PARAMS = new Set([
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'fbclid', 'gclid', 'yclid', 'mc_cid', 'mc_eid'
  ]);
  
  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION'
  ]);
  
  const DEFAULT_META = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    settings: {
      defaultHighlightColorId: 'hl-yellow',
      defaultPaperColorId: 'paper-cream',
      defaultPaperTemplate: 'grid',
      penAutoHighlight: true,
      overlapPriority: 'shorterFirst'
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
  // ユーティリティ（URL正規化・ハッシュ・ID・色変換）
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
  
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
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
      unresolvedIds: new Set(),
      activeColorId: 'hl-yellow',
      isBarOpen: false,
      isTraceMode: false,
      isTracing: false,
      traceStartCaret: null,
      tracePreviewRange: null,
      suppressNextClick: false,
      // 選択範囲キャッシュ（iOS Safariフォーカス移動対策）
      cachedSelectionRange: null,
      cachedSelectionAt: 0,
      // 付箋カード状態
      openAnnId: null,
      overlapIds: [],
      activeTab: 'text',
      isTextEditing: false,
      isCardExpanded: false,
      isCardPinned: false,
      cardPos: { x: null, y: null },
      // 手書き状態（v0.1.1: 初期状態は指描き：可）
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
      listFilterColor: 'all',
      listOnlyHw: false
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
  
  async function loadPageData(urlHash, normUrl) {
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
  
  async function savePageAndSyncMeta(state, pageData) {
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

  // --- src/styles.js ---
  // =========================================================
  // Shadow DOM 用スタイル定義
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
      min-width: 22px;
      height: 20px;
      padding: 0 5px;
      border-radius: 5px 5px 5px 1px;
      border: 1px solid rgba(0,0,0,0.22);
      box-shadow: 0 2px 5px rgba(0,0,0,0.18);
      font-size: 11px;
      font-weight: 700;
      color: #222;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
    }
    .gn-fab {
      position: fixed;
      right: 12px;
      top: 46%;
      z-index: 2147483100;
      width: 46px;
      height: 46px;
      border-radius: 50%;
      border: 1px solid rgba(0,0,0,0.18);
      background: #1f2937;
      color: #fff;
      font-size: 13px;
      font-weight: 700;
      box-shadow: 0 4px 12px rgba(0,0,0,0.28);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
    }
    .gn-fab.tracing {
      background: #dc2626;
      box-shadow: 0 0 0 4px rgba(220,38,38,0.28);
    }
    .gn-bottom-bar {
      position: fixed;
      left: 50%;
      bottom: 14px;
      transform: translateX(-50%);
      z-index: 2147483100;
      display: none;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      max-width: calc(100vw - 20px);
      padding: 8px 12px;
      border-radius: 14px;
      background: rgba(24, 24, 27, 0.94);
      color: #fff;
      box-shadow: 0 8px 24px rgba(0,0,0,0.32);
    }
    .gn-bottom-bar.open {
      display: flex;
    }
    .gn-color-dot {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 2px solid rgba(255,255,255,0.45);
      cursor: pointer;
      padding: 0;
    }
    .gn-color-dot.active {
      border-color: #fff;
      box-shadow: 0 0 0 2px #3b82f6;
    }
    .gn-bar-btn {
      border: 1px solid rgba(255,255,255,0.25);
      background: rgba(255,255,255,0.12);
      color: #fff;
      border-radius: 8px;
      padding: 6px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
    }
    .gn-bar-btn.active {
      background: #dc2626;
      border-color: #f87171;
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
    .gn-card.open {
      display: flex;
    }
    .gn-card.expanded {
      width: 480px;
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
    /* 正方形の紙面コンテナ */
    .gn-paper-body {
      position: relative;
      width: 100%;
      aspect-ratio: 1 / 1;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .gn-pane {
      display: none;
      flex-direction: column;
      width: 100%;
      height: 100%;
    }
    .gn-pane.active {
      display: flex;
    }
    /* テキスト面（パターンB） */
    .gn-text-toolbar {
      display: none;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      background: rgba(255,255,255,0.85);
      border-bottom: 1px solid rgba(0,0,0,0.10);
    }
    .gn-text-toolbar.open {
      display: flex;
    }
    .gn-text-view {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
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
      padding: 12px;
      font-size: 14px;
      line-height: 1.65;
      color: #111;
    }
    .gn-text-edit.open {
      display: block;
    }
    .gn-edit-fab {
      position: absolute;
      right: 10px;
      bottom: 10px;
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
    /* 手書き面（500x500 SVG） */
    .gn-svg-wrap {
      flex: 1;
      width: 100%;
      min-height: 0;
      position: relative;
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
      padding: 3px 6px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .gn-hw-btn.active {
      background: #111827;
      color: #fff;
      border-color: #111827;
    }
    .gn-hw-swatch {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2px solid #d1d5db;
      cursor: pointer;
      padding: 0;
    }
    .gn-hw-swatch.active {
      border-color: #2563eb;
      transform: scale(1.12);
    }
    /* 記事側軽量モーダル */
    .gn-list-modal {
      position: fixed;
      right: 12px;
      bottom: 72px;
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
    .gn-build-meta {
      font-size: 10px;
      font-weight: 500;
      color: #6b7280;
      letter-spacing: 0.01em;
    }
    .gn-list-controls {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      padding: 8px 10px;
      border-bottom: 1px solid #e5e7eb;
      background: #fff;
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
      gap: 6px;
      font-size: 11px;
      color: #6b7280;
      margin-bottom: 4px;
    }
    .gn-list-item-quote {
      font-size: 12px;
      font-weight: 600;
      color: #111;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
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
      background: rgba(17,24,39,0.92);
      color: #fff;
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      display: none;
      pointer-events: none;
      max-width: calc(100vw - 32px);
      text-align: center;
    }
    .gn-toast.show {
      display: block;
    }
  `;

  // --- src/highlight.js ---
  // =========================================================
  // DOM無破壊アンカー＆CSS Custom Highlight API描画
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
      for (const ann of state.pageData.annotations) {
        if (ann.targetType !== 'range') continue;
        const hasText = Boolean(ann.note && ann.note.text && ann.note.text.body.trim().length > 0);
        const hasHw = Boolean(
          ann.note && ann.note.handwriting && ann.note.handwriting.strokes.length > 0
        );
        if (!hasText && !hasHw) continue;
  
        const range = state.resolvedRanges.get(ann.id);
        if (!range) continue;
        const rects = range.getClientRects();
        if (rects.length === 0) continue;
  
        const lastRect = rects[rects.length - 1];
        const col = getHighlightColor(state, ann.colorId);
        const badge = document.createElement('button');
        badge.className = 'gn-badge';
        badge.style.backgroundColor = col.hex;
        badge.style.left = Math.round(lastRect.right + window.scrollX + 2) + 'px';
        badge.style.top = Math.round(lastRect.top + window.scrollY - 6) + 'px';
        badge.textContent = hasText && hasHw ? '文+筆' : hasHw ? '筆' : '文';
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
        if (ann.targetType !== 'range') continue;
        const range = resolveAnchorToRange(ann.anchor, textIndex);
        if (!range) {
          state.unresolvedIds.add(ann.id);
          continue;
        }
        state.resolvedRanges.set(ann.id, range);
  
        if (supportsCustomHighlights()) {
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

  // --- src/handwriting.js ---
  // =========================================================
  // SVG手書きパッド（500x500仮想座標・間引き・消しゴム・Undo/Redo）
  // v0.1.1: 指描き初期ON・Apple Pencil自動検知・表記改善・案内トースト
  // =========================================================
  function createHandwritingController({
    state,
    hwSvg,
    hwToolbar,
    onSave,
    onBadgesDirty,
    onListDirty,
    showToast
  }) {
    let activePathEl = null;
  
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
      const rect = hwSvg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const x = Math.round((clientX - rect.left) / (rect.width / 500));
      const y = Math.round((clientY - rect.top) / (rect.height / 500));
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
  
      const leftGrp = document.createElement('div');
      leftGrp.className = 'gn-hw-group';
  
      const tools = [
        { id: 'pen', label: 'ペン' },
        { id: 'marker', label: '蛍光' },
        { id: 'eraser', label: '消す' }
      ];
      for (const t of tools) {
        const b = document.createElement('button');
        b.className = 'gn-hw-btn' + (state.hwTool === t.id ? ' active' : '');
        b.textContent = t.label;
        b.addEventListener('click', () => {
          state.hwTool = t.id;
          if (t.id === 'marker') {
            state.hwColor = '#FFEB3B';
            state.hwWidth = 14;
          } else if (t.id === 'pen' && state.hwColor === '#FFEB3B') {
            state.hwColor = '#222222';
            state.hwWidth = 3;
          }
          renderHwToolbar();
        });
        leftGrp.appendChild(b);
      }
  
      const swatches = ['#222222', '#DC2626', '#2563EB'];
      for (const hex of swatches) {
        const sw = document.createElement('button');
        sw.className =
          'gn-hw-swatch' + (state.hwTool === 'pen' && state.hwColor === hex ? ' active' : '');
        sw.style.backgroundColor = hex;
        sw.addEventListener('click', () => {
          state.hwTool = 'pen';
          state.hwColor = hex;
          if (state.hwWidth > 8) state.hwWidth = 3;
          renderHwToolbar();
        });
        leftGrp.appendChild(sw);
      }
      hwToolbar.appendChild(leftGrp);
  
      const rightGrp = document.createElement('div');
      rightGrp.className = 'gn-hw-group';
  
      const widths = [
        { w: 2, label: '細' },
        { w: 4, label: '中' },
        { w: 7, label: '太' }
      ];
      for (const item of widths) {
        const b = document.createElement('button');
        b.className =
          'gn-hw-btn' + (state.hwTool === 'pen' && state.hwWidth === item.w ? ' active' : '');
        b.textContent = item.label;
        b.addEventListener('click', () => {
          state.hwTool = 'pen';
          state.hwWidth = item.w;
          renderHwToolbar();
        });
        rightGrp.appendChild(b);
      }
  
      const undoBtn = document.createElement('button');
      undoBtn.className = 'gn-hw-btn';
      undoBtn.textContent = '戻す';
      undoBtn.addEventListener('click', () => hwUndo());
      rightGrp.appendChild(undoBtn);
  
      const redoBtn = document.createElement('button');
      redoBtn.className = 'gn-hw-btn';
      redoBtn.textContent = '進む';
      redoBtn.addEventListener('click', () => hwRedo());
      rightGrp.appendChild(redoBtn);
  
      const fingerBtn = document.createElement('button');
      fingerBtn.className = 'gn-hw-btn' + (state.hwFingerDraw ? ' active' : '');
      fingerBtn.textContent = state.hwFingerDraw ? '指描き：可' : 'ペン専用';
      fingerBtn.addEventListener('click', () => {
        state.hwFingerDraw = !state.hwFingerDraw;
        renderHwToolbar();
        showToast(state.hwFingerDraw ? '指描き：可 に切り替えました' : 'ペン専用 に切り替えました');
      });
      rightGrp.appendChild(fingerBtn);
  
      hwToolbar.appendChild(rightGrp);
    }
  
    // SVG手書きエリア限定のスクロール抑止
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
  
      // Apple Pencil（pen）を検知したら自動で「ペン専用」へ切り替え
      if (e.pointerType === 'pen' && state.hwFingerDraw) {
        state.hwFingerDraw = false;
        renderHwToolbar();
        showToast('Apple Pencilを検知：ペン専用に切り替えました');
      }
  
      // ペン専用状態で指タッチされた場合は案内トーストを表示して描画をスキップ
      if (e.pointerType === 'touch' && !state.hwFingerDraw) {
        const now = Date.now();
        if (now - state.hwLastPenOnlyHintAt >= PEN_ONLY_HINT_COOLDOWN_MS) {
          state.hwLastPenOnlyHintAt = now;
          showToast('ペン専用です。指で描くには「ペン専用」ボタンをタップしてください');
        }
        return;
      }
  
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
      // 座標の間引き（仮想距離3未満は記録しない）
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
        onBadgesDirty();
        if (state.isListOpen) onListDirty();
      }
    }
    hwSvg.addEventListener('pointerup', finishHwStroke);
    hwSvg.addEventListener('pointercancel', finishHwStroke);
  
    return {
      renderHwToolbar,
      renderHwStrokes
    };
  }

  // --- src/card-ui.js ---
  // =========================================================
  // 正方形フローティング付箋カード（回転なし即時切替・パターンB）
  // v0.1.1: 本文色ラベル分離・上端5pxカラー帯連動・紙色1行レイアウト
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
    showToast
  }) {
    let textSaveTimer = null;
  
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
  
    const headerActions = document.createElement('div');
    headerActions.className = 'gn-header-actions';
    cardHeader.appendChild(headerActions);
  
    const menuBtn = document.createElement('button');
    menuBtn.className = 'gn-icon-btn';
    menuBtn.textContent = '設定';
    headerActions.appendChild(menuBtn);
  
    const expandBtn = document.createElement('button');
    expandBtn.className = 'gn-icon-btn';
    expandBtn.textContent = '拡大';
    headerActions.appendChild(expandBtn);
  
    const pinBtn = document.createElement('button');
    pinBtn.className = 'gn-icon-btn';
    pinBtn.textContent = '固定';
    headerActions.appendChild(pinBtn);
  
    const closeCardBtn = document.createElement('button');
    closeCardBtn.className = 'gn-icon-btn';
    closeCardBtn.textContent = '×';
    headerActions.appendChild(closeCardBtn);
  
    // 設定ドロップダウン（本文色・区切り線・紙色1行・罫線・このレイヤーのみ削除）
    const cardMenu = document.createElement('div');
    cardMenu.className = 'gn-card-menu';
    card.appendChild(cardMenu);
  
    // 正方形の紙面エリア
    const paperBody = document.createElement('div');
    paperBody.className = 'gn-paper-body';
    card.appendChild(paperBody);
  
    // --- テキスト面（パターンB） ---
    const textPane = document.createElement('div');
    textPane.className = 'gn-pane';
    paperBody.appendChild(textPane);
  
    const textToolbar = document.createElement('div');
    textToolbar.className = 'gn-text-toolbar';
    textPane.appendChild(textToolbar);
  
    const insertUrlBtn = document.createElement('button');
    insertUrlBtn.className = 'gn-chip-btn';
    insertUrlBtn.textContent = 'URL挿入';
    textToolbar.appendChild(insertUrlBtn);
  
    const insertNoteBtn = document.createElement('button');
    insertNoteBtn.className = 'gn-chip-btn';
    insertNoteBtn.textContent = 'メモリンク';
    textToolbar.appendChild(insertNoteBtn);
  
    const doneEditBtn = document.createElement('button');
    doneEditBtn.className = 'gn-chip-btn active';
    doneEditBtn.style.marginLeft = 'auto';
    doneEditBtn.textContent = '完了';
    textToolbar.appendChild(doneEditBtn);
  
    const textView = document.createElement('div');
    textView.className = 'gn-text-view';
    textPane.appendChild(textView);
  
    const textEdit = document.createElement('textarea');
    textEdit.className = 'gn-text-edit';
    textEdit.placeholder = 'メモを入力（[表示名](https://...) や メモリンクに対応）';
    textPane.appendChild(textEdit);
  
    const editFab = document.createElement('button');
    editFab.className = 'gn-edit-fab';
    editFab.textContent = '編集';
    textPane.appendChild(editFab);
  
    // --- 手書き面（500x500 SVGパッド） ---
    const hwPane = document.createElement('div');
    hwPane.className = 'gn-pane';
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
  
    const hwController = createHandwritingController({
      state,
      hwSvg,
      hwToolbar,
      onSave,
      onBadgesDirty,
      onListDirty,
      showToast
    });
  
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
        if (!state.openAnnId || !state.isTextEditing) return;
        const vvHeight = window.visualViewport.height;
        const rect = card.getBoundingClientRect();
        if (rect.bottom > vvHeight - 8) {
          const nextTop = Math.max(8, vvHeight - rect.height - 8);
          card.style.top = nextTop + 'px';
        }
      });
    }
  
    function applyPaperStyle(ann) {
      const paper = getPaperColor(state, ann.note.paperColorId);
      const tpl = ann.note.template || 'grid';
      card.style.backgroundColor = paper.bgHex;
      paperBody.style.backgroundColor = paper.bgHex;
      const line = paper.lineHex;
  
      // 紐づく本文ハイライト色と連動する上端5pxカラー帯を常時表示
      if (ann.targetType === 'range') {
        const hlCol = getHighlightColor(state, ann.colorId);
        card.style.borderTopColor = hlCol.hex;
      } else {
        card.style.borderTopColor = '#94a3b8';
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
  
    // 安全なDOM生成によるパターンB閲覧レンダリング（innerHTML不使用）
    function renderSafeMarkdownText(bodyText) {
      textView.textContent = '';
      if (!bodyText || bodyText.trim().length === 0) {
        const ph = document.createElement('span');
        ph.className = 'gn-placeholder';
        ph.textContent = '右下の「編集」ボタンからメモやリンクを入力できます';
        textView.appendChild(ph);
        return;
      }
  
      const tokenRegex = /(\[\[note:([^|\]]+)\|([^\]]+)\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
      let lastIndex = 0;
      let match = tokenRegex.exec(bodyText);
  
      while (match !== null) {
        if (match.index > lastIndex) {
          textView.appendChild(document.createTextNode(bodyText.slice(lastIndex, match.index)));
        }
        if (match[2] && match[3]) {
          const targetId = match[2];
          const label = match[3];
          const a = document.createElement('a');
          a.className = 'gn-int-link';
          a.textContent = '↗ ' + label;
          a.addEventListener('click', (e) => {
            e.preventDefault();
            onJumpToAnnotation(targetId);
          });
          textView.appendChild(a);
        } else if (match[4] && match[5]) {
          const a = document.createElement('a');
          a.className = 'gn-ext-link';
          a.textContent = match[4];
          a.href = match[5];
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          textView.appendChild(a);
        }
        lastIndex = tokenRegex.lastIndex;
        match = tokenRegex.exec(bodyText);
      }
  
      if (lastIndex < bodyText.length) {
        textView.appendChild(document.createTextNode(bodyText.slice(lastIndex)));
      }
    }
  
    function renderCardMenu(ann) {
      cardMenu.textContent = '';
  
      // 本文色変更（range注釈のみ）＋紙色・罫線との区切り線
      if (ann.targetType === 'range') {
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
  
      // 紙色（4色を1行に綺麗に収めるグリッドレイアウト）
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
          renderCardMenu(ann);
        });
        paperGrid.appendChild(b);
      }
      rowPaper.appendChild(paperGrid);
      cardMenu.appendChild(rowPaper);
  
      // 罫線テンプレート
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
  
      // このレイヤーのみ削除
      const rowDel = document.createElement('div');
      rowDel.className = 'gn-menu-row';
      const delBtn = document.createElement('button');
      delBtn.className = 'gn-chip-btn danger';
      delBtn.textContent = 'このマーカー・付箋だけを削除';
      delBtn.addEventListener('click', async () => {
        const targetId = ann.id;
        state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== targetId);
        await onSave();
        state.overlapIds = state.overlapIds.filter((id) => id !== targetId);
        onHighlightsDirty();
        onBottomBarDirty();
        if (state.isListOpen) onListDirty();
  
        if (state.overlapIds.length > 0) {
          openCardForAnnotation(state.overlapIds[0], state.overlapIds);
          showToast('選択レイヤーを削除しました（下の層は保持）');
        } else {
          closeCard();
          showToast('削除しました');
        }
      });
      rowDel.appendChild(delBtn);
      cardMenu.appendChild(rowDel);
    }
  
    function renderCard() {
      const ann = getOpenAnnotation(state);
      if (!ann) {
        card.classList.remove('open');
        return;
      }
      card.classList.add('open');
      card.classList.toggle('expanded', state.isCardExpanded);
      pinBtn.classList.toggle('active', state.isCardPinned);
      applyPaperStyle(ann);
  
      // 重なり切替チップ
      overlapBox.textContent = '';
      if (state.overlapIds.length > 1) {
        for (const oid of state.overlapIds) {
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
  
      // タブ状態＆反対側の中身ドット
      const hasText = Boolean(ann.note.text.body && ann.note.text.body.trim().length > 0);
      const hasHw = ann.note.handwriting.strokes.length > 0;
      segTextBtn.classList.toggle('active', state.activeTab === 'text');
      segHwBtn.classList.toggle('active', state.activeTab === 'handwriting');
      segTextDot.classList.toggle('show', state.activeTab === 'handwriting' && hasText);
      segHwDot.classList.toggle('show', state.activeTab === 'text' && hasHw);
  
      textPane.classList.toggle('active', state.activeTab === 'text');
      hwPane.classList.toggle('active', state.activeTab === 'handwriting');
  
      // テキスト面（パターンB）
      textToolbar.classList.toggle('open', state.isTextEditing);
      textEdit.classList.toggle('open', state.isTextEditing);
      textView.style.display = state.isTextEditing ? 'none' : 'block';
      editFab.style.display = state.isTextEditing ? 'none' : 'block';
      if (state.isTextEditing) {
        textEdit.value = ann.note.text.body || '';
      } else {
        renderSafeMarkdownText(ann.note.text.body || '');
      }
  
      // 手書き面
      hwController.renderHwToolbar();
      hwController.renderHwStrokes(ann);
      renderCardMenu(ann);
    }
  
    async function commitTextEditIfNeeded() {
      clearTimeout(textSaveTimer);
      if (!state.isTextEditing) return;
      const ann = getOpenAnnotation(state);
      textEdit.blur();
      state.isTextEditing = false;
      if (ann) {
        ann.note.text.body = textEdit.value;
        ann.note.hasContent =
          ann.note.text.body.trim().length > 0 || ann.note.handwriting.strokes.length > 0;
        ann.updatedAt = new Date().toISOString();
        await onSave();
        onBadgesDirty();
        if (state.isListOpen) onListDirty();
      }
    }
  
    function openCardForAnnotation(annId, overlapIds, forcedTab) {
      const ann = state.pageData.annotations.find((a) => a.id === annId);
      if (!ann) return;
  
      state.openAnnId = annId;
      state.overlapIds = Array.isArray(overlapIds) && overlapIds.length > 0 ? overlapIds : [annId];
      state.isTextEditing = false;
      state.hwUndoStack = [];
      state.hwRedoStack = [];
      cardMenu.classList.remove('open');
  
      if (forcedTab) {
        state.activeTab = forcedTab;
      } else {
        const hasText = Boolean(ann.note.text.body && ann.note.text.body.trim().length > 0);
        const hasHw = ann.note.handwriting.strokes.length > 0;
        if (!hasText && hasHw) {
          state.activeTab = 'handwriting';
        } else {
          state.activeTab = ann.note.lastActiveSide || 'text';
        }
      }
  
      // 初回位置決め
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
      await commitTextEditIfNeeded();
      state.openAnnId = null;
      state.overlapIds = [];
      cardMenu.classList.remove('open');
      card.classList.remove('open');
    }
  
    // タブ切替（回転なし即時切替 ＋ キーボード解除＆保存確定）
    segTextBtn.addEventListener('click', async () => {
      if (state.activeTab === 'text') return;
      const ann = getOpenAnnotation(state);
      state.activeTab = 'text';
      if (ann) {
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
      if (ann) {
        ann.note.lastActiveSide = 'handwriting';
        await onSave();
      }
      renderCard();
    });
  
    menuBtn.addEventListener('click', () => cardMenu.classList.toggle('open'));
    expandBtn.addEventListener('click', () => {
      state.isCardExpanded = !state.isCardExpanded;
      expandBtn.textContent = state.isCardExpanded ? '標準' : '拡大';
      renderCard();
    });
    pinBtn.addEventListener('click', () => {
      state.isCardPinned = !state.isCardPinned;
      renderCard();
      showToast(state.isCardPinned ? '付箋を画面に固定' : '固定を解除');
    });
    closeCardBtn.addEventListener('click', () => closeCard());
  
    // パターンB テキスト編集操作
    editFab.addEventListener('click', () => {
      state.isTextEditing = true;
      renderCard();
      textEdit.focus();
    });
  
    doneEditBtn.addEventListener('click', async () => {
      await commitTextEditIfNeeded();
      renderCard();
    });
  
    textEdit.addEventListener('input', () => {
      clearTimeout(textSaveTimer);
      textSaveTimer = setTimeout(async () => {
        const ann = getOpenAnnotation(state);
        if (!ann) return;
        ann.note.text.body = textEdit.value;
        ann.note.hasContent =
          ann.note.text.body.trim().length > 0 || ann.note.handwriting.strokes.length > 0;
        ann.updatedAt = new Date().toISOString();
        await onSave();
        onBadgesDirty();
      }, 500);
    });
  
    function insertAtCursor(snippet) {
      const start = textEdit.selectionStart || 0;
      const end = textEdit.selectionEnd || 0;
      const before = textEdit.value.slice(0, start);
      const after = textEdit.value.slice(end);
      textEdit.value = before + snippet + after;
      const nextPos = start + snippet.length;
      textEdit.setSelectionRange(nextPos, nextPos);
      textEdit.focus();
      textEdit.dispatchEvent(new Event('input'));
    }
  
    insertUrlBtn.addEventListener('click', () => {
      const url = window.prompt('リンク先のURLを入力してください（https://...）', 'https://');
      if (!url || !/^https?:\/\//.test(url.trim())) return;
      const label = window.prompt('表示するリンク名を入力してください', '参考リンク') || '参考リンク';
      insertAtCursor('[' + label.trim() + '](' + url.trim() + ')');
    });
  
    insertNoteBtn.addEventListener('click', () => {
      const others = state.pageData.annotations.filter((a) => a.id !== state.openAnnId);
      if (others.length === 0) {
        showToast('リンク先となる他のメモがまだありません');
        return;
      }
      const listText = others
        .map((a, idx) => {
          const title = a.anchor
            ? a.anchor.exact.slice(0, 18)
            : a.note.text.body.slice(0, 18) || '独立付箋';
          return idx + 1 + ': ' + title;
        })
        .join('\n');
      const picked = window.prompt('ジャンプ先の番号を選んでください\n' + listText, '1');
      const index = parseInt(picked, 10) - 1;
      if (isNaN(index) || index < 0 || index >= others.length) return;
      const target = others[index];
      const defaultName = target.anchor ? target.anchor.exact.slice(0, 14) : '関連メモ';
      const label = window.prompt('表示名を入力してください', defaultName) || defaultName;
      insertAtCursor('[[note:' + target.id + '|' + label.trim() + ']]');
    });
  
    return {
      openCardForAnnotation,
      closeCard,
      renderCard
    };
  }

  // --- src/list-modal.js ---
  // =========================================================
  // 記事側軽量一覧モーダル（ヘッダーにバージョン・ビルド時刻を表示）
  // =========================================================
  function createListModalController({
    state,
    shadow,
    buildInfo,
    onCreatePageSticky,
    onJumpToAnnotation
  }) {
    const listModal = document.createElement('div');
    listModal.className = 'gn-list-modal';
    shadow.appendChild(listModal);
  
    function renderListModal() {
      if (!state.pageData) return;
      listModal.textContent = '';
  
      const head = document.createElement('div');
      head.className = 'gn-list-head';
  
      const titleWrap = document.createElement('div');
      titleWrap.className = 'gn-list-head-title';
  
      const titleSpan = document.createElement('span');
      titleSpan.textContent = 'このページの注釈 (' + state.pageData.annotations.length + ')';
      titleWrap.appendChild(titleSpan);
  
      const buildMeta = document.createElement('span');
      buildMeta.className = 'gn-build-meta';
      buildMeta.textContent = 'v' + buildInfo.version + ' · ' + buildInfo.buildTime;
      titleWrap.appendChild(buildMeta);
  
      head.appendChild(titleWrap);
  
      const closeBtn = document.createElement('button');
      closeBtn.className = 'gn-icon-btn';
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', () => {
        state.isListOpen = false;
        listModal.classList.remove('open');
      });
      head.appendChild(closeBtn);
      listModal.appendChild(head);
  
      const controls = document.createElement('div');
      controls.className = 'gn-list-controls';
  
      const addTextPageBtn = document.createElement('button');
      addTextPageBtn.className = 'gn-chip-btn active';
      addTextPageBtn.textContent = '＋テキスト付箋';
      addTextPageBtn.addEventListener('click', () => onCreatePageSticky('text'));
      controls.appendChild(addTextPageBtn);
  
      const addHwPageBtn = document.createElement('button');
      addHwPageBtn.className = 'gn-chip-btn active';
      addHwPageBtn.textContent = '＋手書き付箋';
      addHwPageBtn.addEventListener('click', () => onCreatePageSticky('handwriting'));
      controls.appendChild(addHwPageBtn);
  
      const hwFilterBtn = document.createElement('button');
      hwFilterBtn.className = 'gn-chip-btn' + (state.listOnlyHw ? ' active' : '');
      hwFilterBtn.textContent = '手書きあり';
      hwFilterBtn.addEventListener('click', () => {
        state.listOnlyHw = !state.listOnlyHw;
        renderListModal();
      });
      controls.appendChild(hwFilterBtn);
  
      listModal.appendChild(controls);
  
      const itemsWrap = document.createElement('div');
      itemsWrap.className = 'gn-list-items';
  
      const filtered = state.pageData.annotations.filter((ann) => {
        if (state.listOnlyHw && ann.note.handwriting.strokes.length === 0) return false;
        return true;
      });
  
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '12px';
        empty.style.color = '#6b7280';
        empty.style.padding = '12px';
        empty.textContent =
          '注釈はまだありません。ペンで本文をなぞるか、上のボタンから独立付箋を追加できます。';
        itemsWrap.appendChild(empty);
      }
  
      for (const ann of filtered) {
        const item = document.createElement('button');
        item.className = 'gn-list-item';
  
        const metaRow = document.createElement('div');
        metaRow.className = 'gn-list-item-meta';
  
        const col = getHighlightColor(state, ann.colorId);
        const dot = document.createElement('span');
        dot.style.width = '10px';
        dot.style.height = '10px';
        dot.style.borderRadius = '50%';
        dot.style.backgroundColor = col.hex;
        dot.style.display = 'inline-block';
        metaRow.appendChild(dot);
  
        const typeLbl = document.createElement('span');
        typeLbl.textContent = ann.targetType === 'page' ? '独立付箋' : col.label;
        metaRow.appendChild(typeLbl);
  
        if (ann.note.handwriting.strokes.length > 0) {
          const hwLbl = document.createElement('span');
          hwLbl.textContent = '[手書きあり]';
          metaRow.appendChild(hwLbl);
        }
  
        if (state.unresolvedIds.has(ann.id)) {
          const warn = document.createElement('span');
          warn.className = 'gn-warn-pill';
          warn.textContent = '位置未検出';
          metaRow.appendChild(warn);
        }
        item.appendChild(metaRow);
  
        const quote = document.createElement('div');
        quote.className = 'gn-list-item-quote';
        quote.textContent = ann.anchor ? ann.anchor.exact : '（ページ全体への独立付箋）';
        item.appendChild(quote);
  
        if (ann.note.text.body) {
          const body = document.createElement('div');
          body.className = 'gn-list-item-body';
          body.textContent = ann.note.text.body;
          item.appendChild(body);
        }
  
        item.addEventListener('click', () => {
          onJumpToAnnotation(ann.id);
        });
        itemsWrap.appendChild(item);
      }
  
      listModal.appendChild(itemsWrap);
    }
  
    function toggleListModal() {
      state.isListOpen = !state.isListOpen;
      listModal.classList.toggle('open', state.isListOpen);
      if (state.isListOpen) renderListModal();
    }
  
    return {
      renderListModal,
      toggleListModal
    };
  }

  // --- src/main.js ---
  // =========================================================
  // エントリポイント（Shadow DOM構築・選択退避・イベント結線・初期化）
  // =========================================================
  function bootstrap() {
    if (window.__gnStickyLoaded) return;
    window.__gnStickyLoaded = true;
  
    const buildInfo = {
      version: typeof __GN_VERSION__ !== 'undefined' ? __GN_VERSION__ : '0.1.1-dev',
      buildTime: typeof __GN_BUILD_TIME__ !== 'undefined' ? __GN_BUILD_TIME__ : 'dev'
    };
  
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
    function showToast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2000);
    }
  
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
  
    const highlightRenderer = createHighlightRenderer({
      state,
      badgeLayer,
      onOpenCard: (annId, overlapIds) => {
        if (cardController) cardController.openCardForAnnotation(annId, overlapIds);
      }
    });
  
    function jumpToAnnotationInPage(annId) {
      const range = state.resolvedRanges.get(annId);
      if (range) {
        const rect = range.getBoundingClientRect();
        window.scrollTo({
          top: Math.max(0, rect.top + window.scrollY - 120),
          behavior: 'smooth'
        });
      }
      if (cardController) {
        cardController.openCardForAnnotation(annId, [annId]);
      }
    }
  
    // フローティング起動ボタン（上下ドラッグ退避対応 ＋ 選択解除抑止）
    const fab = document.createElement('button');
    fab.className = 'gn-fab';
    fab.textContent = '付箋';
    fab.title = 'GoodNotes風付箋 v' + buildInfo.version;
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
        const nextTop = Math.max(12, Math.min(window.innerHeight - 58, fabStartTop + dy));
        fab.style.top = nextTop + 'px';
      }
    });
    fab.addEventListener('pointerup', (e) => {
      if (fab.hasPointerCapture(e.pointerId)) {
        fab.releasePointerCapture(e.pointerId);
      }
      if (!fabMoved) {
        state.isBarOpen = !state.isBarOpen;
        bottomBar.classList.toggle('open', state.isBarOpen);
      }
    });
  
    // 画面下部バー
    const bottomBar = document.createElement('div');
    bottomBar.className = 'gn-bottom-bar';
    shadow.appendChild(bottomBar);
  
    // v0.1.1: selectionchange で有効な Range を複製退避（空選択イベントは無視）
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
  
    function renderBottomBar() {
      bottomBar.textContent = '';
  
      // 色パレット
      for (const col of state.meta.highlightPalette) {
        const dot = document.createElement('button');
        dot.className = 'gn-color-dot' + (state.activeColorId === col.id ? ' active' : '');
        dot.style.backgroundColor = col.hex;
        dot.title = col.label;
        dot.addEventListener('pointerdown', (e) => e.preventDefault());
        dot.addEventListener('click', () => {
          state.activeColorId = col.id;
          renderBottomBar();
          highlightRenderer.renderHighlightsAndBadges();
          showToast('マーカー色：' + col.label);
        });
        bottomBar.appendChild(dot);
      }
  
      // なぞりモードトグル（主にiPhone指操作用）
      const traceBtn = document.createElement('button');
      traceBtn.className = 'gn-bar-btn' + (state.isTraceMode ? ' active' : '');
      traceBtn.textContent = state.isTraceMode ? 'なぞり中' : '指なぞり';
      traceBtn.addEventListener('pointerdown', (e) => e.preventDefault());
      traceBtn.addEventListener('click', () => {
        state.isTraceMode = !state.isTraceMode;
        fab.classList.toggle('tracing', state.isTraceMode);
        renderBottomBar();
        showToast(state.isTraceMode ? '指なぞりモード ON' : '指なぞりモード OFF');
      });
      bottomBar.appendChild(traceBtn);
  
      // 選択中の文字をマーク（v0.1.1: pointerdown preventDefault ＋ 8秒キャッシュ復元）
      const selBtn = document.createElement('button');
      selBtn.className = 'gn-bar-btn';
      selBtn.textContent = '選択をマーク';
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
      bottomBar.appendChild(selBtn);
  
      // ページ一覧モーダル開閉
      const listBtn = document.createElement('button');
      listBtn.className = 'gn-bar-btn';
      listBtn.textContent = '一覧(' + (state.pageData ? state.pageData.annotations.length : 0) + ')';
      listBtn.addEventListener('pointerdown', (e) => e.preventDefault());
      listBtn.addEventListener('click', () => {
        if (listController) listController.toggleListModal();
      });
      bottomBar.appendChild(listBtn);
    }
  
    async function createHighlightAnnotation(range) {
      const anchor = createAnchorFromRange(range);
      if (!anchor) return;
      const now = new Date().toISOString();
      const ann = {
        id: genId('ann'),
        targetType: 'range',
        colorId: state.activeColorId,
        createdAt: now,
        updatedAt: now,
        anchor,
        note: {
          hasContent: false,
          paperColorId: state.meta.settings.defaultPaperColorId,
          template: state.meta.settings.defaultPaperTemplate,
          lastActiveSide: 'text',
          text: { body: '' },
          handwriting: { viewBox: [0, 0, 500, 500], strokes: [] }
        }
      };
      state.pageData.annotations.push(ann);
      await saveCurrentPage();
      highlightRenderer.renderHighlightsAndBadges();
      renderBottomBar();
      if (state.isListOpen && listController) listController.renderListModal();
      showToast('マーカーを追加しました');
    }
  
    async function createPageSticky(initialSide) {
      const now = new Date().toISOString();
      const ann = {
        id: genId('ann'),
        targetType: 'page',
        colorId: state.activeColorId,
        createdAt: now,
        updatedAt: now,
        anchor: null,
        note: {
          hasContent: false,
          paperColorId: state.meta.settings.defaultPaperColorId,
          template: state.meta.settings.defaultPaperTemplate,
          lastActiveSide: initialSide,
          text: { body: '' },
          handwriting: { viewBox: [0, 0, 500, 500], strokes: [] }
        }
      };
      state.pageData.annotations.push(ann);
      await saveCurrentPage();
      renderBottomBar();
      if (state.isListOpen && listController) listController.renderListModal();
      if (cardController) cardController.openCardForAnnotation(ann.id, [ann.id], initialSide);
    }
  
    // カード・一覧コントローラ初期化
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
      showToast
    });
  
    listController = createListModalController({
      state,
      shadow,
      buildInfo,
      onCreatePageSticky: createPageSticky,
      onJumpToAnnotation: jumpToAnnotationInPage
    });
  
    // ペン・指なぞりマーカー＆ハイライトタップ判定
    document.addEventListener('pointerdown', (e) => {
      if (isEventInsideHost(e)) return;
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
  
    // 本文タップ時の重なりヒットテスト
    document.addEventListener('click', (e) => {
      if (state.suppressNextClick) return;
      if (isEventInsideHost(e)) return;
      if (e.target && e.target.closest && e.target.closest('a, button, input, textarea, select')) {
        return;
      }
  
      const sel = window.getSelection();
      if (sel && sel.toString().trim().length > 0) return;
  
      const hitIds = hitTestAnnotations(state, e.clientX, e.clientY);
      if (hitIds.length === 0) return;
  
      cardController.openCardForAnnotation(hitIds[0], hitIds);
    });
  
    // リサイズ時のみ付箋バッジ座標を再計算
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => highlightRenderer.renderStickyBadges(), 180);
    });
  
    // 初期化
    async function init() {
      state.meta = await loadMeta();
      state.activeColorId = state.meta.settings.defaultHighlightColorId || 'hl-yellow';
      state.pageData = await loadPageData(state.currentUrlHash, state.currentNormUrl);
  
      if (!supportsCustomHighlights()) {
        showToast('このブラウザはCSS Custom Highlight APIに未対応です');
      }
  
      renderBottomBar();
      highlightRenderer.renderHighlightsAndBadges();
  
      // 他ページからの内部ジャンプ受け取り（将来拡張用フック）
      const intent = await storageGet(JUMP_KEY, null);
      if (intent && intent.annotationId && Date.now() - intent.createdAt < 30000) {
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
